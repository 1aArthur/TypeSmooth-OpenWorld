use axum::{
    extract::State,
    http::{HeaderMap, StatusCode},
    Json,
};
use chrono::Utc;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::{
    error::AppError,
    modules::security::{
        enforce_rate_limit, extract_idempotency_key_hash, json_with_status,
        lookup_idempotent_response, save_idempotent_response, verify_csrf, AuthUser,
    },
    state::AppState,
};

const ALLOWED_EMOJIS: &[&str] = &["👋", "🚀", "✨", "🎯", "🔥", "👏", "🌿", "⚡", "🏆", "📚"];

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct UpdateProfileRequest {
    pub display_name: String,
    pub age_tier: String,
    pub expected_revision: i64,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProfileUpdateResponse {
    pub user_id: Uuid,
    pub display_name: String,
    pub age_tier: String,
    pub age_tier_self_declared: bool,
    pub age_tier_verified: bool,
    pub revision: i64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct FriendActionRequest {
    pub peer_id: Uuid,
    pub action: String, // "request" | "accept" | "follow"
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FriendActionResponse {
    pub peer_id: Uuid,
    pub status: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct EmojiChatRequest {
    pub recipient_id: Uuid,
    pub emoji: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EmojiChatAck {
    pub delivered: bool,
    pub sent_at_ms: i64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct BlockRequest {
    pub target_user_id: Uuid,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BlockResponse {
    pub blocked: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ReportRequest {
    pub target_user_id: Option<Uuid>,
    pub target_slot_number: Option<i32>,
    pub room_id: Option<String>,
    pub category: String,
    pub context: String,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReportResponse {
    pub report_id: Uuid,
    pub recorded_at: String,
}

pub async fn update_profile(
    State(state): State<AppState>,
    headers: HeaderMap,
    auth: AuthUser,
    Json(body): Json<UpdateProfileRequest>,
) -> Result<(StatusCode, Json<ProfileUpdateResponse>), AppError> {
    verify_csrf(&headers, &auth, &state.config.allowed_origins)?;
    let key_hash = extract_idempotency_key_hash(&headers)?;

    let clean_name = body.display_name.trim();
    let name_len = clean_name.chars().count();
    if !(2..=32).contains(&name_len) {
        return Err(AppError::BadRequest(
            "Nome público deve ter entre 2 e 32 caracteres.",
        ));
    }
    if !matches!(body.age_tier.as_str(), "under18" | "adult") {
        return Err(AppError::BadRequest(
            "Faixa etária deve ser somente 'under18' ou 'adult'.",
        ));
    }

    let mut tx = state.db.begin().await?;
    if let Some((status, cached)) =
        lookup_idempotent_response::<ProfileUpdateResponse>(&mut tx, auth.user_id, "/profile", &key_hash)
            .await?
    {
        tx.commit().await?;
        return Ok(json_with_status(status, cached));
    }

    let current_rev: i64 =
        sqlx::query_scalar("SELECT revision FROM users WHERE id = $1 FOR UPDATE")
            .bind(auth.user_id)
            .fetch_one(&mut **tx)
            .await?;

    if current_rev != body.expected_revision {
        return Err(AppError::Conflict);
    }

    let next_rev: i64 = sqlx::query_scalar(
        r#"
        UPDATE users
        SET display_name = $2,
            age_tier = $3,
            age_tier_self_declared = TRUE,
            age_tier_verified = FALSE,
            revision = revision + 1,
            updated_at = NOW()
        WHERE id = $1
        RETURNING revision
        "#,
    )
    .bind(auth.user_id)
    .bind(clean_name)
    .bind(&body.age_tier)
    .fetch_one(&mut **tx)
    .await?;

    let response = ProfileUpdateResponse {
        user_id: auth.user_id,
        display_name: clean_name.to_string(),
        age_tier: body.age_tier,
        age_tier_self_declared: true,
        age_tier_verified: false,
        revision: next_rev,
    };

    save_idempotent_response(
        &mut tx,
        auth.user_id,
        "/profile",
        &key_hash,
        StatusCode::OK,
        &response,
    )
    .await?;
    tx.commit().await?;

    Ok(json_with_status(StatusCode::OK, response))
}

pub async fn manage_friend_relation(
    State(state): State<AppState>,
    headers: HeaderMap,
    auth: AuthUser,
    Json(body): Json<FriendActionRequest>,
) -> Result<(StatusCode, Json<FriendActionResponse>), AppError> {
    verify_csrf(&headers, &auth, &state.config.allowed_origins)?;
    let key_hash = extract_idempotency_key_hash(&headers)?;

    if body.peer_id == auth.user_id {
        return Err(AppError::BadRequest("Não é possível adicionar a si mesmo."));
    }

    let target_status = match body.action.as_str() {
        "request" => "pending",
        "accept" => "accepted",
        "follow" => "following",
        _ => return Err(AppError::BadRequest("Ação social inválida.")),
    };

    let mut tx = state.db.begin().await?;
    if let Some((status, cached)) = lookup_idempotent_response::<FriendActionResponse>(
        &mut tx,
        auth.user_id,
        "/social/friends",
        &key_hash,
    )
    .await?
    {
        tx.commit().await?;
        return Ok(json_with_status(status, cached));
    }

    let is_blocked: bool = sqlx::query_scalar(
        r#"
        SELECT EXISTS(
            SELECT 1 FROM user_blocks
            WHERE (blocker_id = $1 AND blocked_id = $2)
               OR (blocker_id = $2 AND blocked_id = $1)
        )
        "#,
    )
    .bind(auth.user_id)
    .bind(body.peer_id)
    .fetch_one(&mut **tx)
    .await?;

    if is_blocked {
        return Err(AppError::Forbidden(
            "Interação bloqueada entre estes participantes.",
        ));
    }

    sqlx::query(
        r#"
        INSERT INTO friendships (user_id, peer_id, status)
        VALUES ($1, $2, $3)
        ON CONFLICT (user_id, peer_id) DO UPDATE
        SET status = EXCLUDED.status, updated_at = NOW()
        "#,
    )
    .bind(auth.user_id)
    .bind(body.peer_id)
    .bind(target_status)
    .execute(&mut **tx)
    .await?;

    if target_status == "accepted" {
        sqlx::query(
            r#"
            INSERT INTO friendships (user_id, peer_id, status)
            VALUES ($1, $2, 'accepted')
            ON CONFLICT (user_id, peer_id) DO UPDATE
            SET status = 'accepted', updated_at = NOW()
            "#,
        )
        .bind(body.peer_id)
        .bind(auth.user_id)
        .execute(&mut **tx)
        .await?;
    }

    let response = FriendActionResponse {
        peer_id: body.peer_id,
        status: target_status.to_string(),
    };

    save_idempotent_response(
        &mut tx,
        auth.user_id,
        "/social/friends",
        &key_hash,
        StatusCode::OK,
        &response,
    )
    .await?;
    tx.commit().await?;

    Ok(json_with_status(StatusCode::OK, response))
}

pub async fn send_emoji_chat(
    State(state): State<AppState>,
    headers: HeaderMap,
    auth: AuthUser,
    Json(body): Json<EmojiChatRequest>,
) -> Result<Json<EmojiChatAck>, AppError> {
    verify_csrf(&headers, &auth, &state.config.allowed_origins)?;
    enforce_rate_limit(&state, "emoji_chat", &auth.user_id.to_string(), 20, 60).await?;

    if auth.age_tier == "under18" {
        return Err(AppError::Forbidden(
            "Chat privado 1:1 fica bloqueado para contas declaradas como menores de 18 anos.",
        ));
    }
    if !ALLOWED_EMOJIS.contains(&body.emoji.as_str()) {
        return Err(AppError::BadRequest("Apenas emojis permitidos são aceitos neste canal."));
    }

    let recipient_tier: Option<String> =
        sqlx::query_scalar("SELECT age_tier FROM users WHERE id = $1")
            .bind(body.recipient_id)
            .fetch_optional(&state.db)
            .await?;

    let recipient_tier = recipient_tier.ok_or(AppError::NotFound)?;
    if recipient_tier == "under18" {
        return Err(AppError::Forbidden(
            "Chat privado 1:1 não pode ser entregue a contas menores de 18 anos.",
        ));
    }

    let blocked: bool = sqlx::query_scalar(
        r#"
        SELECT EXISTS(
            SELECT 1 FROM user_blocks
            WHERE (blocker_id = $1 AND blocked_id = $2)
               OR (blocker_id = $2 AND blocked_id = $1)
        )
        "#,
    )
    .bind(auth.user_id)
    .bind(body.recipient_id)
    .fetch_one(&state.db)
    .await?;

    if blocked {
        return Err(AppError::Forbidden("Usuário bloqueado."));
    }

    // Sem histórico persistido em PostgreSQL; apenas confirmação efêmera em tempo real
    Ok(Json(EmojiChatAck {
        delivered: true,
        sent_at_ms: Utc::now().timestamp_millis(),
    }))
}

pub async fn block_user(
    State(state): State<AppState>,
    headers: HeaderMap,
    auth: AuthUser,
    Json(body): Json<BlockRequest>,
) -> Result<(StatusCode, Json<BlockResponse>), AppError> {
    verify_csrf(&headers, &auth, &state.config.allowed_origins)?;
    let key_hash = extract_idempotency_key_hash(&headers)?;

    if body.target_user_id == auth.user_id {
        return Err(AppError::BadRequest("Não é possível bloquear a própria conta."));
    }

    let mut tx = state.db.begin().await?;
    if let Some((status, cached)) =
        lookup_idempotent_response::<BlockResponse>(&mut tx, auth.user_id, "/social/blocks", &key_hash)
            .await?
    {
        tx.commit().await?;
        return Ok(json_with_status(status, cached));
    }

    sqlx::query(
        r#"
        INSERT INTO user_blocks (blocker_id, blocked_id)
        VALUES ($1, $2)
        ON CONFLICT (blocker_id, blocked_id) DO NOTHING
        "#,
    )
    .bind(auth.user_id)
    .bind(body.target_user_id)
    .execute(&mut **tx)
    .await?;

    sqlx::query(
        "DELETE FROM friendships WHERE (user_id = $1 AND peer_id = $2) OR (user_id = $2 AND peer_id = $1)",
    )
    .bind(auth.user_id)
    .bind(body.target_user_id)
    .execute(&mut **tx)
    .await?;

    let response = BlockResponse { blocked: true };
    save_idempotent_response(
        &mut tx,
        auth.user_id,
        "/social/blocks",
        &key_hash,
        StatusCode::OK,
        &response,
    )
    .await?;
    tx.commit().await?;

    // Interrompe imediatamente conexões em salas compartilhadas e impede reentrada
    let _ = state.revoke_tx.send((auth.user_id, body.target_user_id));

    Ok(json_with_status(StatusCode::OK, response))
}

pub async fn submit_report(
    State(state): State<AppState>,
    headers: HeaderMap,
    auth: AuthUser,
    Json(body): Json<ReportRequest>,
) -> Result<(StatusCode, Json<ReportResponse>), AppError> {
    verify_csrf(&headers, &auth, &state.config.allowed_origins)?;
    enforce_rate_limit(&state, "reports", &auth.user_id.to_string(), 10, 300).await?;
    let key_hash = extract_idempotency_key_hash(&headers)?;

    if !matches!(
        body.category.as_str(),
        "linguagem_impropria" | "assedio" | "trapaca" | "privacidade_menor"
    ) {
        return Err(AppError::BadRequest("Categoria de denúncia inválida."));
    }
    let clean_ctx = body.context.trim();
    if !(4..=280).contains(&clean_ctx.chars().count()) {
        return Err(AppError::BadRequest(
            "Contexto da denúncia deve ter entre 4 e 280 caracteres.",
        ));
    }

    let mut tx = state.db.begin().await?;
    if let Some((status, cached)) = lookup_idempotent_response::<ReportResponse>(
        &mut tx,
        auth.user_id,
        "/social/reports",
        &key_hash,
    )
    .await?
    {
        tx.commit().await?;
        return Ok(json_with_status(status, cached));
    }

    let report_id: Uuid = sqlx::query_scalar(
        r#"
        INSERT INTO safety_reports (reporter_id, target_user_id, target_slot_number, room_id, category, context_note)
        VALUES ($1, $2, $3, $4, $5, $6)
        RETURNING id
        "#,
    )
    .bind(auth.user_id)
    .bind(body.target_user_id)
    .bind(body.target_slot_number)
    .bind(body.room_id.as_deref())
    .bind(&body.category)
    .bind(clean_ctx)
    .fetch_one(&mut **tx)
    .await?;

    let response = ReportResponse {
        report_id,
        recorded_at: Utc::now().to_rfc3339(),
    };

    save_idempotent_response(
        &mut tx,
        auth.user_id,
        "/social/reports",
        &key_hash,
        StatusCode::CREATED,
        &response,
    )
    .await?;
    tx.commit().await?;

    Ok(json_with_status(StatusCode::CREATED, response))
}
