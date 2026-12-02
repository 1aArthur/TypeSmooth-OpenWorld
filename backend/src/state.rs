use std::collections::HashMap;
use std::sync::Arc;
use tokio::sync::{broadcast, RwLock};
use uuid::Uuid;

use crate::config::AppConfig;

#[derive(Clone, Debug, serde::Serialize, serde::Deserialize)]
pub struct EphemeralBroadcastEvent {
    pub id: String,
    pub room_id: String,
    pub sender_id: Uuid,
    pub sender_pseudonym: String,
    pub sender_age_tier: String,
    pub slot_number: i32,
    pub text: String,
    pub sent_at_ms: i64,
}

#[derive(Clone, Debug, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EmojiChatSender {
    pub user_id: Uuid,
    pub display_name: String,
}

#[derive(Clone, Debug, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EmojiChatReceivedEvent {
    #[serde(rename = "type")]
    pub event_type: String,
    pub message_id: Uuid,
    pub sender: EmojiChatSender,
    pub emoji: String,
    pub sent_at_ms: i64,
}

#[derive(Clone)]
pub struct AppState {
    pub config: Arc<AppConfig>,
    pub db: sqlx::PgPool,
    pub redis: redis::aio::ConnectionManager,
    pub http_client: reqwest::Client,
    /// Canais efêmeros por sala de Corrida (somente memória/fan-out; zero histórico persistido)
    pub room_channels: Arc<RwLock<HashMap<String, broadcast::Sender<EphemeralBroadcastEvent>>>>,
    /// Sinal de desconexão imediata ao bloquear/revogar acesso
    pub revoke_tx: broadcast::Sender<(Uuid, Uuid)>,
    /// Presença e fan-out efêmero do chat social, indexados por conta e sem fila offline
    pub emoji_channels: Arc<RwLock<HashMap<Uuid, broadcast::Sender<EmojiChatReceivedEvent>>>>,
    /// Revogação separada para que remoções sociais não alterem salas de outros jogos
    pub social_revoke_tx: broadcast::Sender<(Uuid, Uuid)>,
}

impl AppState {
    pub async fn get_or_create_room_channel(
        &self,
        room_id: &str,
    ) -> broadcast::Sender<EphemeralBroadcastEvent> {
        {
            let guard = self.room_channels.read().await;
            if let Some(tx) = guard.get(room_id) {
                return tx.clone();
            }
        }
        let mut guard = self.room_channels.write().await;
        guard
            .entry(room_id.to_string())
            .or_insert_with(|| broadcast::channel(64).0)
            .clone()
    }

    pub async fn subscribe_emoji_channel(
        &self,
        user_id: Uuid,
    ) -> (
        broadcast::Sender<EmojiChatReceivedEvent>,
        broadcast::Receiver<EmojiChatReceivedEvent>,
    ) {
        let mut guard = self.emoji_channels.write().await;
        let tx = guard
            .entry(user_id)
            .or_insert_with(|| broadcast::channel(32).0)
            .clone();
        let receiver = tx.subscribe();
        (tx, receiver)
    }

    pub async fn emoji_channel_if_online(
        &self,
        user_id: Uuid,
    ) -> Option<broadcast::Sender<EmojiChatReceivedEvent>> {
        self.emoji_channels
            .read()
            .await
            .get(&user_id)
            .filter(|channel| channel.receiver_count() > 0)
            .cloned()
    }

    pub async fn remove_emoji_channel_if_idle(
        &self,
        user_id: Uuid,
        channel: &broadcast::Sender<EmojiChatReceivedEvent>,
    ) {
        let mut guard = self.emoji_channels.write().await;
        let is_same_channel = guard
            .get(&user_id)
            .is_some_and(|current| current.same_channel(channel));
        if is_same_channel && channel.receiver_count() == 0 {
            guard.remove(&user_id);
        }
    }
}
