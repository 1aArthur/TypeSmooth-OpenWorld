use axum::{
    extract::{
        ws::{Message, WebSocket, WebSocketUpgrade},
        Path, Query, State,
    },
    http::{header, HeaderMap, StatusCode},
    response::Response,
    Json,
};
use chrono::Utc;
use futures_util::StreamExt;
use serde::{de::DeserializeOwned, Deserialize, Serialize};
use sqlx::{Postgres, Transaction};
use std::time::Duration;
use tokio::time::{interval_at, timeout, Instant};
use unicode_segmentation::UnicodeSegmentation;
use uuid::Uuid;

use crate::{
    error::AppError,
    modules::security::{
        extract_idempotency_key_hash, json_with_status, lookup_idempotent_response,
        save_idempotent_response, verify_csrf, verify_origin, AuthUser,
    },
    state::{AppState, EmojiChatReceivedEvent, EmojiChatSender},
};

const MAX_PAGE_SIZE: i64 = 25;
const DEFAULT_PAGE_SIZE: i64 = 20;
pub const SOCIAL_EMOJI_PUBSUB_CHANNEL: &str = "typesmooth:social:emoji_chat";

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PeerRequest {
    pub peer_id: Uuid,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct BlockRequest {
    pub target_user_id: Uuid,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct EmojiChatRequest {
    pub recipient_id: Uuid,
    pub emoji: String,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FriendRequestResponse {
    pub peer_id: Uuid,
    pub status: String,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FollowResponse {
    pub peer_id: Uuid,
    pub following: bool,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BlockResponse {
    pub blocked: bool,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EmojiChatAck {
    pub message_id: Uuid,
    pub accepted: bool,
    pub sent_at_ms: i64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SocialUserItem {
    pub user_id: Uuid,
    pub display_name: String,
    pub friendship_status: String,
    pub follow_status: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SocialUserPage {
    pub items: Vec<SocialUserItem>,
    pub next_cursor: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SocialBlockItem {
    pub user_id: Uuid,
    pub display_name: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SocialBlockPage {
    pub items: Vec<SocialBlockItem>,
    pub next_cursor: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchUsersQuery {
    pub q: String,
    pub limit: Option<i64>,
    pub cursor: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RelationshipsQuery {
    pub view: String,
    pub limit: Option<i64>,
    pub cursor: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BlocksQuery {
    pub limit: Option<i64>,
    pub cursor: Option<String>,
}

#[derive(Clone, Debug)]
struct PageCursor {
    display_name: String,
    user_id: Uuid,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SocialEmojiPubSubMessage {
    recipient_id: Uuid,
    event: EmojiChatReceivedEvent,
}

/// Consome fan-out efêmero compartilhado pelo Redis e entrega somente a sockets locais online.
/// O stream é reconectado automaticamente; nenhum conteúdo é persistido em fila ou histórico.
pub async fn run_social_emoji_pubsub(
    state: AppState,
    redis_client: redis::Client,
    initial_pubsub: redis::aio::PubSub,
) {
    let mut next_pubsub = Some(initial_pubsub);
    loop {
        let pubsub = if let Some(pubsub) = next_pubsub.take() {
            pubsub
        } else {
            loop {
                let mut pubsub = match redis_client.get_async_pubsub().await {
                    Ok(pubsub) => pubsub,
                    Err(_) => {
                        tokio::time::sleep(Duration::from_secs(1)).await;
                        continue;
                    }
                };
                if pubsub.subscribe(SOCIAL_EMOJI_PUBSUB_CHANNEL).await.is_ok() {
                    break pubsub;
                }
                tokio::time::sleep(Duration::from_secs(1)).await;
            }
        };
        let mut messages = pubsub.into_on_message();
        while let Some(message) = messages.next().await {
            let Ok(payload) = message.get_payload::<String>() else {
                continue;
            };
            let Ok(envelope) = serde_json::from_str::<SocialEmojiPubSubMessage>(&payload) else {
                continue;
            };
            if let Some(channel) = state.emoji_channel_if_online(envelope.recipient_id).await {
                if channel.send(envelope.event).is_err() {
                    state
                        .remove_emoji_channel_if_idle(envelope.recipient_id, &channel)
                        .await;
                }
            }
        }
        tokio::time::sleep(Duration::from_secs(1)).await;
    }
}

fn page_size(value: Option<i64>) -> Result<i64, AppError> {
    match value {
        Some(n) if n <= 0 => Err(AppError::BadRequest(
            "O limite da página deve ser positivo.",
        )),
        Some(n) => Ok(n.clamp(1, MAX_PAGE_SIZE)),
        None => Ok(DEFAULT_PAGE_SIZE),
    }
}

fn encode_cursor(display_name: &str, user_id: Uuid) -> String {
    let name_bytes = display_name.as_bytes();
    let mut payload = Vec::with_capacity(4 + name_bytes.len() + 16);
    payload.extend_from_slice(&(name_bytes.len() as u32).to_be_bytes());
    payload.extend_from_slice(name_bytes);
    payload.extend_from_slice(user_id.as_bytes());
    hex::encode(payload)
}

fn decode_cursor(cursor: Option<&str>) -> Result<Option<PageCursor>, AppError> {
    let Some(cursor) = cursor else {
        return Ok(None);
    };
    if cursor.is_empty() || cursor.len() > 512 {
        return Err(AppError::BadRequest("Cursor inválido."));
    }
    let decoded = hex::decode(cursor).map_err(|_| AppError::BadRequest("Cursor inválido."))?;
    if decoded.len() < 20 {
        return Err(AppError::BadRequest("Cursor inválido."));
    }
    let name_len = u32::from_be_bytes(
        decoded[..4]
            .try_into()
            .map_err(|_| AppError::BadRequest("Cursor inválido."))?,
    ) as usize;
    let name_end = 4usize
        .checked_add(name_len)
        .ok_or(AppError::BadRequest("Cursor inválido."))?;
    if name_len == 0 || name_len > 128 || decoded.len() != name_end + 16 {
        return Err(AppError::BadRequest("Cursor inválido."));
    }
    let display_name = String::from_utf8(decoded[4..name_end].to_vec())
        .map_err(|_| AppError::BadRequest("Cursor inválido."))?;
    if display_name.chars().count() > 32 {
        return Err(AppError::BadRequest("Cursor inválido."));
    }
    let user_id = Uuid::from_slice(&decoded[name_end..])
        .map_err(|_| AppError::BadRequest("Cursor inválido."))?;
    Ok(Some(PageCursor {
        display_name,
        user_id,
    }))
}

fn finish_user_page(
    mut rows: Vec<(Uuid, String, String, String)>,
    page_size: i64,
) -> SocialUserPage {
    let has_more = rows.len() as i64 > page_size;
    rows.truncate(page_size as usize);
    let next_cursor = if has_more {
        rows.last().map(|row| encode_cursor(&row.1, row.0))
    } else {
        None
    };
    SocialUserPage {
        items: rows
            .into_iter()
            .map(
                |(user_id, display_name, friendship_status, follow_status)| SocialUserItem {
                    user_id,
                    display_name,
                    friendship_status,
                    follow_status,
                },
            )
            .collect(),
        next_cursor,
    }
}

fn finish_block_page(mut rows: Vec<(Uuid, String)>, page_size: i64) -> SocialBlockPage {
    let has_more = rows.len() as i64 > page_size;
    rows.truncate(page_size as usize);
    let next_cursor = if has_more {
        rows.last().map(|row| encode_cursor(&row.1, row.0))
    } else {
        None
    };
    SocialBlockPage {
        items: rows
            .into_iter()
            .map(|(user_id, display_name)| SocialBlockItem {
                user_id,
                display_name,
            })
            .collect(),
        next_cursor,
    }
}

pub async fn search_users(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(query): Query<SearchUsersQuery>,
) -> Result<Json<SocialUserPage>, AppError> {
    let prefix = query.q.trim();
    if prefix.chars().count() < 2 || prefix.chars().count() > 64 {
        return Err(AppError::BadRequest(
            "A busca exige um prefixo entre 2 e 64 caracteres.",
        ));
    }
    let size = page_size(query.limit)?;
    let cursor = decode_cursor(query.cursor.as_deref())?;
    let escaped_prefix = prefix
        .replace('\\', "\\\\")
        .replace('%', "\\%")
        .replace('_', "\\_");
    let pattern = format!("{escaped_prefix}%");
    let rows = sqlx::query_as::<_, (Uuid, String, String, String)>(
        r#"
        SELECT
            u.id,
            u.display_name,
            CASE
                WHEN EXISTS (
                    SELECT 1 FROM friendships f
                    WHERE f.user_id = $1 AND f.peer_id = u.id AND f.status = 'accepted'
                ) AND EXISTS (
                    SELECT 1 FROM friendships f
                    WHERE f.user_id = u.id AND f.peer_id = $1 AND f.status = 'accepted'
                ) THEN 'accepted'
                WHEN EXISTS (
                    SELECT 1 FROM friendships f
                    WHERE f.user_id = $1 AND f.peer_id = u.id AND f.status = 'pending'
                ) THEN 'outgoingPending'
                WHEN EXISTS (
                    SELECT 1 FROM friendships f
                    WHERE f.user_id = u.id AND f.peer_id = $1 AND f.status = 'pending'
                ) THEN 'incomingPending'
                ELSE 'none'
            END AS friendship_status,
            CASE
                WHEN EXISTS (
                    SELECT 1 FROM follows f WHERE f.follower_id = $1 AND f.followed_id = u.id
                ) AND EXISTS (
                    SELECT 1 FROM follows f WHERE f.follower_id = u.id AND f.followed_id = $1
                ) THEN 'mutual'
                WHEN EXISTS (
                    SELECT 1 FROM follows f WHERE f.follower_id = $1 AND f.followed_id = u.id
                ) THEN 'following'
                WHEN EXISTS (
                    SELECT 1 FROM follows f WHERE f.follower_id = u.id AND f.followed_id = $1
                ) THEN 'follower'
                ELSE 'none'
            END AS follow_status
        FROM users u
        WHERE u.id <> $1
          AND u.age_tier IS NOT NULL
          AND u.age_tier = 'adult'
          AND lower(u.display_name) LIKE lower($2)
          AND NOT EXISTS (
              SELECT 1 FROM user_blocks b
              WHERE (b.blocker_id = $1 AND b.blocked_id = u.id)
                 OR (b.blocker_id = u.id AND b.blocked_id = $1)
          )
          AND ($3::text IS NULL OR u.display_name > $3 OR (u.display_name = $3 AND u.id > $4))
        ORDER BY u.display_name, u.id
        LIMIT $5
        "#,
    )
    .bind(auth.user_id)
    .bind(pattern)
    .bind(cursor.as_ref().map(|c| c.display_name.as_str()))
    .bind(cursor.as_ref().map(|c| c.user_id))
    .bind(size + 1)
    .fetch_all(&state.db)
    .await?;
    Ok(Json(finish_user_page(rows, size)))
}

pub async fn list_relationships(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(query): Query<RelationshipsQuery>,
) -> Result<Json<SocialUserPage>, AppError> {
    let filter = match query.view.as_str() {
        "friends" => "EXISTS (SELECT 1 FROM friendships f WHERE f.user_id = $1 AND f.peer_id = peer.id AND f.status = 'accepted') AND EXISTS (SELECT 1 FROM friendships f WHERE f.user_id = peer.id AND f.peer_id = $1 AND f.status = 'accepted')",
        "incomingRequests" => "EXISTS (SELECT 1 FROM friendships f WHERE f.user_id = peer.id AND f.peer_id = $1 AND f.status = 'pending')",
        "outgoingRequests" => "EXISTS (SELECT 1 FROM friendships f WHERE f.user_id = $1 AND f.peer_id = peer.id AND f.status = 'pending')",
        "following" => "EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = $1 AND f.followed_id = peer.id)",
        "followers" => "EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = peer.id AND f.followed_id = $1)",
        _ => return Err(AppError::BadRequest("Visualização de relações inválida.")),
    };
    let size = page_size(query.limit)?;
    let cursor = decode_cursor(query.cursor.as_deref())?;
    let sql = format!(
        r#"
        SELECT
            peer.id,
            peer.display_name,
            CASE
                WHEN EXISTS (
                    SELECT 1 FROM friendships f
                    WHERE f.user_id = $1 AND f.peer_id = peer.id AND f.status = 'accepted'
                ) AND EXISTS (
                    SELECT 1 FROM friendships f
                    WHERE f.user_id = peer.id AND f.peer_id = $1 AND f.status = 'accepted'
                ) THEN 'accepted'
                WHEN EXISTS (
                    SELECT 1 FROM friendships f
                    WHERE f.user_id = $1 AND f.peer_id = peer.id AND f.status = 'pending'
                ) THEN 'outgoingPending'
                WHEN EXISTS (
                    SELECT 1 FROM friendships f
                    WHERE f.user_id = peer.id AND f.peer_id = $1 AND f.status = 'pending'
                ) THEN 'incomingPending'
                ELSE 'none'
            END AS friendship_status,
            CASE
                WHEN EXISTS (
                    SELECT 1 FROM follows f WHERE f.follower_id = $1 AND f.followed_id = peer.id
                ) AND EXISTS (
                    SELECT 1 FROM follows f WHERE f.follower_id = peer.id AND f.followed_id = $1
                ) THEN 'mutual'
                WHEN EXISTS (
                    SELECT 1 FROM follows f WHERE f.follower_id = $1 AND f.followed_id = peer.id
                ) THEN 'following'
                WHEN EXISTS (
                    SELECT 1 FROM follows f WHERE f.follower_id = peer.id AND f.followed_id = $1
                ) THEN 'follower'
                ELSE 'none'
            END AS follow_status
        FROM users peer
        WHERE peer.id <> $1
          AND ({filter})
          AND NOT EXISTS (
              SELECT 1 FROM user_blocks b
              WHERE (b.blocker_id = $1 AND b.blocked_id = peer.id)
                 OR (b.blocker_id = peer.id AND b.blocked_id = $1)
          )
          AND ($2::text IS NULL OR peer.display_name > $2 OR (peer.display_name = $2 AND peer.id > $3))
        ORDER BY peer.display_name, peer.id
        LIMIT $4
        "#
    );
    let rows = sqlx::query_as::<_, (Uuid, String, String, String)>(&sql)
        .bind(auth.user_id)
        .bind(cursor.as_ref().map(|c| c.display_name.as_str()))
        .bind(cursor.as_ref().map(|c| c.user_id))
        .bind(size + 1)
        .fetch_all(&state.db)
        .await?;
    Ok(Json(finish_user_page(rows, size)))
}

pub async fn list_blocks(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(query): Query<BlocksQuery>,
) -> Result<Json<SocialBlockPage>, AppError> {
    let size = page_size(query.limit)?;
    let cursor = decode_cursor(query.cursor.as_deref())?;
    let rows = sqlx::query_as::<_, (Uuid, String)>(
        r#"
        SELECT peer.id, peer.display_name
        FROM user_blocks b
        JOIN users peer ON peer.id = b.blocked_id
        WHERE b.blocker_id = $1
          AND ($2::text IS NULL OR peer.display_name > $2 OR (peer.display_name = $2 AND peer.id > $3))
        ORDER BY peer.display_name, peer.id
        LIMIT $4
        "#,
    )
    .bind(auth.user_id)
    .bind(cursor.as_ref().map(|c| c.display_name.as_str()))
    .bind(cursor.as_ref().map(|c| c.user_id))
    .bind(size + 1)
    .fetch_all(&state.db)
    .await?;
    Ok(Json(finish_block_page(rows, size)))
}

async fn lock_social_pair(
    tx: &mut Transaction<'_, Postgres>,
    user_id: Uuid,
    peer_id: Uuid,
) -> Result<(), AppError> {
    if user_id == peer_id {
        return Err(AppError::BadRequest(
            "Não é possível interagir consigo mesmo.",
        ));
    }
    let ids = sqlx::query_scalar::<_, Uuid>(
        "SELECT id FROM users WHERE id IN ($1, $2) ORDER BY id FOR UPDATE",
    )
    .bind(user_id)
    .bind(peer_id)
    .fetch_all(&mut **tx)
    .await?;
    if ids.len() != 2 {
        return Err(AppError::NotFound);
    }
    Ok(())
}

async fn is_pair_blocked(
    tx: &mut Transaction<'_, Postgres>,
    user_id: Uuid,
    peer_id: Uuid,
) -> Result<bool, AppError> {
    Ok(sqlx::query_scalar(
        r#"
        SELECT EXISTS(
            SELECT 1 FROM user_blocks
            WHERE (blocker_id = $1 AND blocked_id = $2)
               OR (blocker_id = $2 AND blocked_id = $1)
        )
        "#,
    )
    .bind(user_id)
    .bind(peer_id)
    .fetch_one(&mut **tx)
    .await?)
}

async fn reject_blocked_pair(
    tx: &mut Transaction<'_, Postgres>,
    user_id: Uuid,
    peer_id: Uuid,
) -> Result<(), AppError> {
    if is_pair_blocked(tx, user_id, peer_id).await? {
        return Err(AppError::Forbidden(
            "Interação bloqueada entre estes participantes.",
        ));
    }
    Ok(())
}

async fn accepted_friendship(
    tx: &mut Transaction<'_, Postgres>,
    user_id: Uuid,
    peer_id: Uuid,
) -> Result<bool, AppError> {
    Ok(sqlx::query_scalar(
        r#"
        SELECT EXISTS(
            SELECT 1 FROM friendships
            WHERE user_id = $1 AND peer_id = $2 AND status = 'accepted'
        ) AND EXISTS(
            SELECT 1 FROM friendships
            WHERE user_id = $2 AND peer_id = $1 AND status = 'accepted'
        )
        "#,
    )
    .bind(user_id)
    .bind(peer_id)
    .fetch_one(&mut **tx)
    .await?)
}

async fn store_idempotent<T: Serialize>(
    tx: &mut Transaction<'_, Postgres>,
    user_id: Uuid,
    endpoint: &str,
    key_hash: &[u8],
    status: StatusCode,
    response: &T,
) -> Result<(), AppError> {
    save_idempotent_response(tx, user_id, endpoint, key_hash, status, response).await
}

async fn cached_idempotent<T: DeserializeOwned>(
    tx: &mut Transaction<'_, Postgres>,
    user_id: Uuid,
    endpoint: &str,
    key_hash: &[u8],
) -> Result<Option<(StatusCode, T)>, AppError> {
    lookup_idempotent_response(tx, user_id, endpoint, key_hash).await
}

pub async fn create_friend_request(
    State(state): State<AppState>,
    headers: HeaderMap,
    auth: AuthUser,
    Json(body): Json<PeerRequest>,
) -> Result<(StatusCode, Json<FriendRequestResponse>), AppError> {
    verify_csrf(&headers, &auth, &state.config.allowed_origins)?;
    let key_hash = extract_idempotency_key_hash(&headers)?;
    let peer_id = body.peer_id;
    let endpoint = format!("/social/friend-requests/{peer_id}");
    let mut tx = state.db.begin().await?;
    lock_social_pair(&mut tx, auth.user_id, peer_id).await?;
    reject_blocked_pair(&mut tx, auth.user_id, peer_id).await?;
    if let Some((status, cached)) =
        cached_idempotent(&mut tx, auth.user_id, &endpoint, &key_hash).await?
    {
        tx.commit().await?;
        return Ok(json_with_status(status, cached));
    }
    if accepted_friendship(&mut tx, auth.user_id, peer_id).await? {
        return Err(AppError::Conflict);
    }
    let any_accepted_row: bool = sqlx::query_scalar(
        "SELECT EXISTS(SELECT 1 FROM friendships WHERE (user_id = $1 AND peer_id = $2 OR user_id = $2 AND peer_id = $1) AND status = 'accepted')",
    )
    .bind(auth.user_id)
    .bind(peer_id)
    .fetch_one(&mut *tx)
    .await?;
    if any_accepted_row {
        return Err(AppError::Conflict);
    }
    let outgoing_pending: bool = sqlx::query_scalar(
        "SELECT EXISTS(SELECT 1 FROM friendships WHERE user_id = $1 AND peer_id = $2 AND status = 'pending')",
    )
    .bind(auth.user_id)
    .bind(peer_id)
    .fetch_one(&mut *tx)
    .await?;
    let incoming_pending: bool = sqlx::query_scalar(
        "SELECT EXISTS(SELECT 1 FROM friendships WHERE user_id = $1 AND peer_id = $2 AND status = 'pending')",
    )
    .bind(peer_id)
    .bind(auth.user_id)
    .fetch_one(&mut *tx)
    .await?;
    if incoming_pending && !outgoing_pending {
        return Err(AppError::Conflict);
    }
    if !outgoing_pending {
        sqlx::query(
            "INSERT INTO friendships (user_id, peer_id, status) VALUES ($1, $2, 'pending') ON CONFLICT (user_id, peer_id) DO NOTHING",
        )
        .bind(auth.user_id)
        .bind(peer_id)
        .execute(&mut *tx)
        .await?;
    }
    let response = FriendRequestResponse {
        peer_id,
        status: "pending".to_string(),
    };
    store_idempotent(
        &mut tx,
        auth.user_id,
        &endpoint,
        &key_hash,
        StatusCode::CREATED,
        &response,
    )
    .await?;
    tx.commit().await?;
    Ok(json_with_status(StatusCode::CREATED, response))
}

pub async fn accept_friend_request(
    State(state): State<AppState>,
    Path(peer_id): Path<Uuid>,
    headers: HeaderMap,
    auth: AuthUser,
) -> Result<(StatusCode, Json<FriendRequestResponse>), AppError> {
    update_friend_request(state, headers, auth, peer_id, FriendRequestAction::Accept).await
}

pub async fn decline_friend_request(
    State(state): State<AppState>,
    Path(peer_id): Path<Uuid>,
    headers: HeaderMap,
    auth: AuthUser,
) -> Result<(StatusCode, Json<FriendRequestResponse>), AppError> {
    update_friend_request(state, headers, auth, peer_id, FriendRequestAction::Decline).await
}

pub async fn cancel_friend_request(
    State(state): State<AppState>,
    Path(peer_id): Path<Uuid>,
    headers: HeaderMap,
    auth: AuthUser,
) -> Result<(StatusCode, Json<FriendRequestResponse>), AppError> {
    update_friend_request(state, headers, auth, peer_id, FriendRequestAction::Cancel).await
}

#[derive(Clone, Copy)]
enum FriendRequestAction {
    Accept,
    Decline,
    Cancel,
}

async fn update_friend_request(
    state: AppState,
    headers: HeaderMap,
    auth: AuthUser,
    peer_id: Uuid,
    action: FriendRequestAction,
) -> Result<(StatusCode, Json<FriendRequestResponse>), AppError> {
    verify_csrf(&headers, &auth, &state.config.allowed_origins)?;
    let key_hash = extract_idempotency_key_hash(&headers)?;
    let (endpoint, response_status, response_value) = match action {
        FriendRequestAction::Accept => (
            format!("/social/friend-requests/{peer_id}/accept"),
            StatusCode::OK,
            "accepted",
        ),
        FriendRequestAction::Decline => (
            format!("/social/friend-requests/{peer_id}/decline"),
            StatusCode::OK,
            "declined",
        ),
        FriendRequestAction::Cancel => (
            format!("/social/friend-requests/{peer_id}"),
            StatusCode::OK,
            "cancelled",
        ),
    };
    let mut tx = state.db.begin().await?;
    lock_social_pair(&mut tx, auth.user_id, peer_id).await?;
    reject_blocked_pair(&mut tx, auth.user_id, peer_id).await?;
    if let Some((status, cached)) =
        cached_idempotent(&mut tx, auth.user_id, &endpoint, &key_hash).await?
    {
        tx.commit().await?;
        return Ok(json_with_status(status, cached));
    }
    match action {
        FriendRequestAction::Accept => {
            let received: bool = sqlx::query_scalar(
                "SELECT EXISTS(SELECT 1 FROM friendships WHERE user_id = $1 AND peer_id = $2 AND status = 'pending')",
            )
            .bind(peer_id)
            .bind(auth.user_id)
            .fetch_one(&mut *tx)
            .await?;
            if !received {
                return Err(AppError::Conflict);
            }
            sqlx::query(
                r#"
                INSERT INTO friendships (user_id, peer_id, status)
                VALUES ($1, $2, 'accepted')
                ON CONFLICT (user_id, peer_id) DO UPDATE
                SET status = 'accepted', updated_at = NOW()
                "#,
            )
            .bind(auth.user_id)
            .bind(peer_id)
            .execute(&mut *tx)
            .await?;
            sqlx::query(
                r#"
                INSERT INTO friendships (user_id, peer_id, status)
                VALUES ($1, $2, 'accepted')
                ON CONFLICT (user_id, peer_id) DO UPDATE
                SET status = 'accepted', updated_at = NOW()
                "#,
            )
            .bind(peer_id)
            .bind(auth.user_id)
            .execute(&mut *tx)
            .await?;
        }
        FriendRequestAction::Decline => {
            let result = sqlx::query(
                "DELETE FROM friendships WHERE user_id = $1 AND peer_id = $2 AND status = 'pending'",
            )
            .bind(peer_id)
            .bind(auth.user_id)
            .execute(&mut *tx)
            .await?;
            if result.rows_affected() != 1 {
                return Err(AppError::Conflict);
            }
        }
        FriendRequestAction::Cancel => {
            let result = sqlx::query(
                "DELETE FROM friendships WHERE user_id = $1 AND peer_id = $2 AND status = 'pending'",
            )
            .bind(auth.user_id)
            .bind(peer_id)
            .execute(&mut *tx)
            .await?;
            if result.rows_affected() != 1 {
                return Err(AppError::Conflict);
            }
        }
    }
    let response = FriendRequestResponse {
        peer_id,
        status: response_value.to_string(),
    };
    store_idempotent(
        &mut tx,
        auth.user_id,
        &endpoint,
        &key_hash,
        response_status,
        &response,
    )
    .await?;
    tx.commit().await?;
    Ok(json_with_status(response_status, response))
}

pub async fn remove_friend(
    State(state): State<AppState>,
    Path(peer_id): Path<Uuid>,
    headers: HeaderMap,
    auth: AuthUser,
) -> Result<(StatusCode, Json<FriendRequestResponse>), AppError> {
    verify_csrf(&headers, &auth, &state.config.allowed_origins)?;
    let key_hash = extract_idempotency_key_hash(&headers)?;
    let endpoint = format!("/social/friends/{peer_id}");
    let mut tx = state.db.begin().await?;
    lock_social_pair(&mut tx, auth.user_id, peer_id).await?;
    reject_blocked_pair(&mut tx, auth.user_id, peer_id).await?;
    if let Some((status, cached)) =
        cached_idempotent(&mut tx, auth.user_id, &endpoint, &key_hash).await?
    {
        tx.commit().await?;
        return Ok(json_with_status(status, cached));
    }
    if !accepted_friendship(&mut tx, auth.user_id, peer_id).await? {
        return Err(AppError::Conflict);
    }
    sqlx::query(
        "DELETE FROM friendships WHERE status = 'accepted' AND ((user_id = $1 AND peer_id = $2) OR (user_id = $2 AND peer_id = $1))",
    )
    .bind(auth.user_id)
    .bind(peer_id)
    .execute(&mut *tx)
    .await?;
    let response = FriendRequestResponse {
        peer_id,
        status: "removed".to_string(),
    };
    store_idempotent(
        &mut tx,
        auth.user_id,
        &endpoint,
        &key_hash,
        StatusCode::OK,
        &response,
    )
    .await?;
    tx.commit().await?;
    let _ = state.social_revoke_tx.send((auth.user_id, peer_id));
    Ok(json_with_status(StatusCode::OK, response))
}

pub async fn follow_user(
    State(state): State<AppState>,
    headers: HeaderMap,
    auth: AuthUser,
    Json(body): Json<PeerRequest>,
) -> Result<(StatusCode, Json<FollowResponse>), AppError> {
    update_follow(state, headers, auth, body.peer_id, true).await
}

pub async fn unfollow_user(
    State(state): State<AppState>,
    Path(peer_id): Path<Uuid>,
    headers: HeaderMap,
    auth: AuthUser,
) -> Result<(StatusCode, Json<FollowResponse>), AppError> {
    update_follow(state, headers, auth, peer_id, false).await
}

async fn update_follow(
    state: AppState,
    headers: HeaderMap,
    auth: AuthUser,
    peer_id: Uuid,
    following: bool,
) -> Result<(StatusCode, Json<FollowResponse>), AppError> {
    verify_csrf(&headers, &auth, &state.config.allowed_origins)?;
    let key_hash = extract_idempotency_key_hash(&headers)?;
    let endpoint = if following {
        format!("/social/follows/{peer_id}")
    } else {
        format!("/social/follows/{peer_id}/delete")
    };
    let mut tx = state.db.begin().await?;
    lock_social_pair(&mut tx, auth.user_id, peer_id).await?;
    reject_blocked_pair(&mut tx, auth.user_id, peer_id).await?;
    if let Some((status, cached)) =
        cached_idempotent(&mut tx, auth.user_id, &endpoint, &key_hash).await?
    {
        tx.commit().await?;
        return Ok(json_with_status(status, cached));
    }
    if following {
        sqlx::query(
            "INSERT INTO follows (follower_id, followed_id) VALUES ($1, $2) ON CONFLICT (follower_id, followed_id) DO NOTHING",
        )
        .bind(auth.user_id)
        .bind(peer_id)
        .execute(&mut *tx)
        .await?;
    } else {
        sqlx::query("DELETE FROM follows WHERE follower_id = $1 AND followed_id = $2")
            .bind(auth.user_id)
            .bind(peer_id)
            .execute(&mut *tx)
            .await?;
    }
    let response = FollowResponse { peer_id, following };
    store_idempotent(
        &mut tx,
        auth.user_id,
        &endpoint,
        &key_hash,
        StatusCode::OK,
        &response,
    )
    .await?;
    tx.commit().await?;
    Ok(json_with_status(StatusCode::OK, response))
}

pub async fn block_user(
    State(state): State<AppState>,
    headers: HeaderMap,
    auth: AuthUser,
    Json(body): Json<BlockRequest>,
) -> Result<(StatusCode, Json<BlockResponse>), AppError> {
    verify_csrf(&headers, &auth, &state.config.allowed_origins)?;
    let key_hash = extract_idempotency_key_hash(&headers)?;
    let peer_id = body.target_user_id;
    let endpoint = format!("/social/blocks/{peer_id}");
    let mut tx = state.db.begin().await?;
    lock_social_pair(&mut tx, auth.user_id, peer_id).await?;
    if let Some((status, cached)) =
        cached_idempotent(&mut tx, auth.user_id, &endpoint, &key_hash).await?
    {
        tx.commit().await?;
        let _ = state.revoke_tx.send((auth.user_id, peer_id));
        let _ = state.social_revoke_tx.send((auth.user_id, peer_id));
        return Ok(json_with_status(status, cached));
    }
    sqlx::query(
        "INSERT INTO user_blocks (blocker_id, blocked_id) VALUES ($1, $2) ON CONFLICT (blocker_id, blocked_id) DO NOTHING",
    )
    .bind(auth.user_id)
    .bind(peer_id)
    .execute(&mut *tx)
    .await?;
    sqlx::query(
        "DELETE FROM friendships WHERE (user_id = $1 AND peer_id = $2) OR (user_id = $2 AND peer_id = $1)",
    )
    .bind(auth.user_id)
    .bind(peer_id)
    .execute(&mut *tx)
    .await?;
    sqlx::query(
        "DELETE FROM follows WHERE (follower_id = $1 AND followed_id = $2) OR (follower_id = $2 AND followed_id = $1)",
    )
    .bind(auth.user_id)
    .bind(peer_id)
    .execute(&mut *tx)
    .await?;
    let response = BlockResponse { blocked: true };
    store_idempotent(
        &mut tx,
        auth.user_id,
        &endpoint,
        &key_hash,
        StatusCode::OK,
        &response,
    )
    .await?;
    tx.commit().await?;
    let _ = state.revoke_tx.send((auth.user_id, peer_id));
    let _ = state.social_revoke_tx.send((auth.user_id, peer_id));
    Ok(json_with_status(StatusCode::OK, response))
}

pub async fn unblock_user(
    State(state): State<AppState>,
    Path(peer_id): Path<Uuid>,
    headers: HeaderMap,
    auth: AuthUser,
) -> Result<(StatusCode, Json<BlockResponse>), AppError> {
    verify_csrf(&headers, &auth, &state.config.allowed_origins)?;
    let key_hash = extract_idempotency_key_hash(&headers)?;
    let endpoint = format!("/social/blocks/{peer_id}/delete");
    let mut tx = state.db.begin().await?;
    lock_social_pair(&mut tx, auth.user_id, peer_id).await?;
    if let Some((status, cached)) =
        cached_idempotent(&mut tx, auth.user_id, &endpoint, &key_hash).await?
    {
        tx.commit().await?;
        return Ok(json_with_status(status, cached));
    }
    sqlx::query("DELETE FROM user_blocks WHERE blocker_id = $1 AND blocked_id = $2")
        .bind(auth.user_id)
        .bind(peer_id)
        .execute(&mut *tx)
        .await?;
    let response = BlockResponse { blocked: false };
    store_idempotent(
        &mut tx,
        auth.user_id,
        &endpoint,
        &key_hash,
        StatusCode::OK,
        &response,
    )
    .await?;
    tx.commit().await?;
    Ok(json_with_status(StatusCode::OK, response))
}

pub fn is_valid_emoji_grapheme(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 64
        && UnicodeSegmentation::graphemes(value, true).count() == 1
        && emojis::get(value).is_some()
}

async fn ensure_chat_allowed_in_tx(
    tx: &mut Transaction<'_, Postgres>,
    sender_id: Uuid,
    recipient_id: Uuid,
) -> Result<String, AppError> {
    let row = sqlx::query_as::<_, (Option<String>, Option<String>, bool, bool, bool, bool)>(
        r#"
        SELECT
            sender.age_tier,
            recipient.age_tier,
            sender.age_tier_self_declared,
            recipient.age_tier_self_declared,
            EXISTS (
                SELECT 1 FROM friendships f
                WHERE f.user_id = sender.id AND f.peer_id = recipient.id AND f.status = 'accepted'
            ) AND EXISTS (
                SELECT 1 FROM friendships f
                WHERE f.user_id = recipient.id AND f.peer_id = sender.id AND f.status = 'accepted'
            ),
            EXISTS (
                SELECT 1 FROM user_blocks b
                WHERE (b.blocker_id = sender.id AND b.blocked_id = recipient.id)
                   OR (b.blocker_id = recipient.id AND b.blocked_id = sender.id)
            )
        FROM users sender
        JOIN users recipient ON recipient.id = $2
        WHERE sender.id = $1
        "#,
    )
    .bind(sender_id)
    .bind(recipient_id)
    .fetch_optional(&mut **tx)
    .await?
    .ok_or(AppError::NotFound)?;
    if row.0.as_deref() != Some("adult") || row.1.as_deref() != Some("adult") {
        return Err(AppError::Forbidden(
            "Chat privado 1:1 está disponível somente entre adultos.",
        ));
    }
    if !row.2 || !row.3 {
        return Err(AppError::Forbidden(
            "Chat privado exige confirmação explícita da faixa etária adulta.",
        ));
    }
    if row.5 {
        return Err(AppError::Forbidden("Usuário bloqueado."));
    }
    if !row.4 {
        return Err(AppError::Forbidden(
            "Chat privado 1:1 exige amizade aceita entre as duas contas.",
        ));
    }
    sqlx::query_scalar("SELECT display_name FROM users WHERE id = $1")
        .bind(sender_id)
        .fetch_one(&mut **tx)
        .await
        .map_err(Into::into)
}

async fn deliver_chat_event(
    state: &AppState,
    socket: &mut WebSocket,
    event: &EmojiChatReceivedEvent,
    recipient_id: Uuid,
) -> Result<(), AppError> {
    let mut tx = state.db.begin().await?;
    lock_social_pair(&mut tx, event.sender.user_id, recipient_id).await?;
    ensure_chat_allowed_in_tx(&mut tx, event.sender.user_id, recipient_id).await?;
    let json = serde_json::to_string(event).map_err(|e| {
        AppError::Internal(anyhow::anyhow!("emoji event serialization failed: {e}"))
    })?;
    match timeout(
        Duration::from_secs(2),
        socket.send(Message::Text(json.into())),
    )
    .await
    {
        Ok(Ok(())) => tx.commit().await?,
        Ok(Err(_)) | Err(_) => {
            let _ = tx.rollback().await;
            return Err(AppError::Forbidden("A entrega do chat foi encerrada."));
        }
    }
    Ok(())
}

async fn enforce_emoji_rate_limit(state: &AppState, user_id: Uuid) -> Result<(), AppError> {
    // Só timestamps e UUIDs são mantidos temporariamente no Redis; o emoji nunca é enviado ao Redis.
    const SCRIPT: &str = r#"
        local now = tonumber(ARGV[1])
        local member = ARGV[2]
        redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now - 10000)
        local latest = redis.call('ZREVRANGE', KEYS[1], 0, 0, 'WITHSCORES')
        if #latest > 0 and (now - tonumber(latest[2])) < 1000 then
            return 1
        end
        if redis.call('ZCARD', KEYS[1]) >= 5 then
            return 1
        end
        redis.call('ZADD', KEYS[1], now, member)
        redis.call('PEXPIRE', KEYS[1], 11000)
        return 0
    "#;
    let now = Utc::now().timestamp_millis();
    let key = format!("rl:emoji_chat:{user_id}");
    let mut conn = state.redis.clone();
    let rejected: i64 = redis::cmd("EVAL")
        .arg(SCRIPT)
        .arg(1)
        .arg(key)
        .arg(now)
        .arg(Uuid::new_v4().to_string())
        .query_async(&mut conn)
        .await
        .map_err(|e| AppError::Internal(anyhow::anyhow!("emoji rate limit failed: {e}")))?;
    if rejected != 0 {
        return Err(AppError::RateLimited);
    }
    Ok(())
}

async fn publish_emoji_chat_event(
    state: &AppState,
    recipient_id: Uuid,
    event: EmojiChatReceivedEvent,
) -> Result<(), AppError> {
    let payload = serde_json::to_string(&SocialEmojiPubSubMessage {
        recipient_id,
        event,
    })
    .map_err(|_| {
        AppError::Internal(anyhow::anyhow!("social emoji publish serialization failed"))
    })?;
    let mut conn = state.redis.clone();
    let subscribers: i64 = timeout(
        Duration::from_secs(2),
        redis::cmd("PUBLISH")
            .arg(SOCIAL_EMOJI_PUBSUB_CHANNEL)
            .arg(payload)
            .query_async(&mut conn),
    )
    .await
    .map_err(|_| AppError::Internal(anyhow::anyhow!("social emoji pubsub timed out")))?
    .map_err(|_| AppError::Internal(anyhow::anyhow!("social emoji pubsub publish failed")))?;
    if subscribers == 0 {
        return Err(AppError::Internal(anyhow::anyhow!(
            "social emoji pubsub has no active subscribers"
        )));
    }
    Ok(())
}

pub async fn send_emoji_chat(
    State(state): State<AppState>,
    headers: HeaderMap,
    auth: AuthUser,
    Json(body): Json<EmojiChatRequest>,
) -> Result<(StatusCode, Json<EmojiChatAck>), AppError> {
    verify_csrf(&headers, &auth, &state.config.allowed_origins)?;
    if body.recipient_id == auth.user_id {
        return Err(AppError::BadRequest(
            "Não é possível enviar emoji para si mesmo.",
        ));
    }
    if !is_valid_emoji_grapheme(&body.emoji) {
        return Err(AppError::BadRequest(
            "Envie exatamente um emoji Unicode (máximo de 64 bytes).",
        ));
    }
    let key_hash = extract_idempotency_key_hash(&headers)?;
    let endpoint = format!("/social/emoji-chat/{}", body.recipient_id);
    let mut tx = state.db.begin().await?;
    lock_social_pair(&mut tx, auth.user_id, body.recipient_id).await?;
    let sender_display_name =
        ensure_chat_allowed_in_tx(&mut tx, auth.user_id, body.recipient_id).await?;
    if let Some((status, cached)) =
        cached_idempotent(&mut tx, auth.user_id, &endpoint, &key_hash).await?
    {
        tx.commit().await?;
        return Ok(json_with_status(status, cached));
    }
    enforce_emoji_rate_limit(&state, auth.user_id).await?;
    let ack = EmojiChatAck {
        message_id: Uuid::new_v4(),
        accepted: true,
        sent_at_ms: Utc::now().timestamp_millis(),
    };
    // Idempotency stores only the delivery acknowledgement/ID, never the emoji payload.
    store_idempotent(
        &mut tx,
        auth.user_id,
        &endpoint,
        &key_hash,
        StatusCode::ACCEPTED,
        &ack,
    )
    .await?;
    let event = EmojiChatReceivedEvent {
        event_type: "emoji.received".to_string(),
        message_id: ack.message_id,
        sender: EmojiChatSender {
            user_id: auth.user_id,
            display_name: sender_display_name,
        },
        emoji: body.emoji,
        sent_at_ms: ack.sent_at_ms,
    };
    publish_emoji_chat_event(&state, body.recipient_id, event).await?;
    tx.commit().await?;
    // `accepted` confirma a aceitação para envio, não leitura. Sem socket ativo, o evento é descartado.
    Ok(json_with_status(StatusCode::ACCEPTED, ack))
}

fn verify_websocket_origin(
    headers: &HeaderMap,
    allowed_origins: &[String],
) -> Result<(), AppError> {
    let origin = headers
        .get(header::ORIGIN)
        .and_then(|value| value.to_str().ok())
        .ok_or(AppError::Forbidden("Origem do WebSocket ausente."))?;
    if !allowed_origins.iter().any(|allowed| allowed == origin) {
        return Err(AppError::Forbidden("Origem não autorizada."));
    }
    verify_origin(headers, allowed_origins)
}

pub async fn emoji_chat_ws(
    State(state): State<AppState>,
    auth: AuthUser,
    headers: HeaderMap,
    ws: WebSocketUpgrade,
) -> Result<Response, AppError> {
    verify_websocket_origin(&headers, &state.config.allowed_origins)?;
    if auth.age_tier != "adult" {
        return Err(AppError::Forbidden(
            "Chat privado 1:1 está disponível somente para adultos.",
        ));
    }
    let explicitly_declared_adult: bool = sqlx::query_scalar(
        "SELECT EXISTS(SELECT 1 FROM users WHERE id = $1 AND age_tier = 'adult' AND age_tier_self_declared = TRUE)",
    )
    .bind(auth.user_id)
    .fetch_one(&state.db)
    .await?;
    if !explicitly_declared_adult {
        return Err(AppError::Forbidden(
            "Chat privado exige confirmação explícita da faixa etária adulta.",
        ));
    }
    let (channel, receiver) = state.subscribe_emoji_channel(auth.user_id).await;
    Ok(ws.on_upgrade(move |socket| handle_emoji_socket(socket, state, auth, channel, receiver)))
}

async fn handle_emoji_socket(
    mut socket: WebSocket,
    state: AppState,
    auth: AuthUser,
    channel: tokio::sync::broadcast::Sender<EmojiChatReceivedEvent>,
    mut receiver: tokio::sync::broadcast::Receiver<EmojiChatReceivedEvent>,
) {
    let mut revoke_rx = state.social_revoke_tx.subscribe();
    let mut check_session = interval_at(
        Instant::now() + Duration::from_secs(30),
        Duration::from_secs(30),
    );
    loop {
        tokio::select! {
            incoming = socket.recv() => {
                match incoming {
                    Some(Ok(Message::Close(_))) | None => break,
                    Some(Ok(Message::Ping(payload))) => {
                        if socket.send(Message::Pong(payload)).await.is_err() {
                            break;
                        }
                    }
                    Some(Ok(Message::Text(_))) | Some(Ok(Message::Binary(_))) => {
                        let _ = socket.close().await;
                        break;
                    }
                    Some(Ok(Message::Pong(_))) => {}
                    Some(Err(_)) => break,
                }
            }
            incoming = receiver.recv() => {
                match incoming {
                    Ok(event) => {
                        if deliver_chat_event(&state, &mut socket, &event, auth.user_id).await.is_err() {
                            let _ = socket.close().await;
                            break;
                        }
                    }
                    Err(tokio::sync::broadcast::error::RecvError::Lagged(_)) => continue,
                    Err(tokio::sync::broadcast::error::RecvError::Closed) => break,
                }
            }
            revoked = revoke_rx.recv() => {
                match revoked {
                    Ok((a, b)) if a == auth.user_id || b == auth.user_id => {
                        let _ = socket.close().await;
                        break;
                    }
                    Ok(_) | Err(tokio::sync::broadcast::error::RecvError::Lagged(_)) => {}
                    Err(tokio::sync::broadcast::error::RecvError::Closed) => break,
                }
            }
            _ = check_session.tick() => {
                let still_authorized: bool = sqlx::query_scalar(
                    r#"
                    SELECT EXISTS(
                        SELECT 1 FROM users u
                        JOIN sessions s ON s.user_id = u.id
                        WHERE u.id = $1 AND u.age_tier = 'adult'
                          AND u.age_tier_self_declared = TRUE
                          AND s.id = $2 AND s.revoked_at IS NULL AND s.expires_at > NOW()
                    )
                    "#,
                )
                .bind(auth.user_id)
                .bind(auth.session_id)
                .fetch_one(&state.db)
                .await
                .unwrap_or(false);
                if !still_authorized {
                    let _ = socket.close().await;
                    break;
                }
            }
        }
    }
    state
        .remove_emoji_channel_if_idle(auth.user_id, &channel)
        .await;
}

#[cfg(test)]
mod tests {
    use super::{decode_cursor, encode_cursor, is_valid_emoji_grapheme, page_size};
    use crate::state::{EmojiChatReceivedEvent, EmojiChatSender};
    use uuid::Uuid;

    #[test]
    fn accepts_single_unicode_emoji_graphemes_from_native_keyboards() {
        for emoji in ["😀", "❤️", "👍🏽", "👨‍👩‍👧‍👦", "🏳️‍🌈", "🇧🇷", "1️⃣"]
        {
            assert!(is_valid_emoji_grapheme(emoji), "{emoji:?}");
        }
    }

    #[test]
    fn rejects_text_multiple_graphemes_and_oversized_emoji() {
        assert!(!is_valid_emoji_grapheme(""));
        assert!(!is_valid_emoji_grapheme("hello"));
        assert!(!is_valid_emoji_grapheme("😀a"));
        assert!(!is_valid_emoji_grapheme("😀😀"));
        assert!(!is_valid_emoji_grapheme(&format!("{}😀", "x".repeat(64))));
    }

    #[test]
    fn cursor_round_trip_and_validation() {
        let id = Uuid::new_v4();
        let encoded = encode_cursor("Árthur\nSmith", id);
        let decoded = decode_cursor(Some(&encoded)).unwrap().unwrap();
        assert_eq!(decoded.display_name, "Árthur\nSmith");
        assert_eq!(decoded.user_id, id);
        assert!(decode_cursor(Some("not-hex")).is_err());
    }

    #[test]
    fn websocket_event_matches_the_public_contract_without_private_fields() {
        let event = EmojiChatReceivedEvent {
            event_type: "emoji.received".to_string(),
            message_id: Uuid::new_v4(),
            sender: EmojiChatSender {
                user_id: Uuid::new_v4(),
                display_name: "Pessoa Pública".to_string(),
            },
            emoji: "👨‍👩‍👧‍👦".to_string(),
            sent_at_ms: 1_800_000_000_000,
        };
        let value = serde_json::to_value(event).unwrap();
        assert_eq!(value["type"], "emoji.received");
        assert_eq!(value.as_object().unwrap().len(), 5);
        assert_eq!(value["sender"].as_object().unwrap().len(), 2);
        assert!(value.get("ageTier").is_none());
        assert!(value.get("email").is_none());
    }

    #[test]
    fn page_size_is_bounded() {
        assert_eq!(page_size(None).unwrap(), 20);
        assert_eq!(page_size(Some(20)).unwrap(), 20);
        assert_eq!(page_size(Some(200)).unwrap(), 25);
        assert!(page_size(Some(0)).is_err());
        assert!(page_size(Some(-1)).is_err());
    }
}
