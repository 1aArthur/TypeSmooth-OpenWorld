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
}
