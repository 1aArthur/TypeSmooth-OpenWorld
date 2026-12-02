use async_trait::async_trait;
use axum::{
    extract::FromRequestParts,
    http::{header, request::Parts, HeaderMap, StatusCode},
    Json,
};
use axum_extra::extract::cookie::CookieJar;
use hmac::{Hmac, Mac};
use serde::{de::DeserializeOwned, Serialize};
use sha2::{Digest, Sha256};
use sqlx::{Postgres, Transaction};
use uuid::Uuid;

use crate::{error::AppError, state::AppState};

type HmacSha256 = Hmac<Sha256>;

pub const SESSION_COOKIE_NAME: &str = "tsow_session";
pub const CSRF_COOKIE_NAME: &str = "tsow_csrf";

#[derive(Clone, Debug)]
pub struct AuthUser {
    pub user_id: Uuid,
    pub display_name: String,
    pub age_tier: String,
    pub session_id: Uuid,
    pub csrf_token: String,
}

#[async_trait]
impl FromRequestParts<AppState> for AuthUser {
    type Rejection = AppError;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        let jar = CookieJar::from_headers(&parts.headers);
        let raw_token = jar
            .get(SESSION_COOKIE_NAME)
            .map(|c| c.value().to_string())
            .ok_or(AppError::Unauthorized)?;

        let token_hash = hash_session_token(&state.config.session_hmac_secret, &raw_token)?;

        let row = sqlx::query_as::<_, (Uuid, Uuid, String, String, String)>(
            r#"
            SELECT s.id, u.id, u.display_name, u.age_tier, s.csrf_token
            FROM sessions s
            JOIN users u ON u.id = s.user_id
            WHERE s.token_hash = $1
              AND s.revoked_at IS NULL
              AND s.expires_at > NOW()
            "#,
        )
        .bind(token_hash)
        .fetch_optional(&state.db)
        .await?
        .ok_or(AppError::Unauthorized)?;

        Ok(AuthUser {
            session_id: row.0,
            user_id: row.1,
            display_name: row.2,
            age_tier: row.3,
            csrf_token: row.4,
        })
    }
}

pub fn hash_session_token(secret: &str, raw_token: &str) -> Result<Vec<u8>, AppError> {
    let mut mac = HmacSha256::new_from_slice(secret.as_bytes())
        .map_err(|_| AppError::Internal(anyhow::anyhow!("invalid hmac key")))?;
    mac.update(raw_token.as_bytes());
    Ok(mac.finalize().into_bytes().to_vec())
}

pub fn verify_origin(headers: &HeaderMap, allowed_origins: &[String]) -> Result<(), AppError> {
    if let Some(origin) = headers.get(header::ORIGIN).and_then(|v| v.to_str().ok()) {
        if !allowed_origins.iter().any(|allowed| allowed == origin) {
            return Err(AppError::Forbidden("Origem não autorizada."));
        }
    }
    Ok(())
}

pub fn verify_csrf(
    headers: &HeaderMap,
    auth: &AuthUser,
    allowed_origins: &[String],
) -> Result<(), AppError> {
    verify_origin(headers, allowed_origins)?;

    let header_csrf = headers
        .get("X-CSRF-Token")
        .and_then(|v| v.to_str().ok())
        .ok_or(AppError::Forbidden("Token CSRF ausente."))?;

    if !constant_time_eq(header_csrf.as_bytes(), auth.csrf_token.as_bytes()) {
        return Err(AppError::Forbidden("Token CSRF inválido."));
    }

    Ok(())
}

pub fn constant_time_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut diff = 0u8;
    for (&x, &y) in a.iter().zip(b.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

pub async fn enforce_rate_limit(
    state: &AppState,
    bucket: &str,
    subject: &str,
    max_requests: u64,
    window_seconds: i64,
) -> Result<(), AppError> {
    let key = format!("rl:{bucket}:{subject}");
    let mut conn = state.redis.clone();

    let count: u64 = redis::cmd("INCR")
        .arg(&key)
        .query_async(&mut conn)
        .await
        .map_err(|e| AppError::Internal(anyhow::anyhow!("redis incr failed: {e}")))?;

    if count == 1 {
        let _: () = redis::cmd("EXPIRE")
            .arg(&key)
            .arg(window_seconds)
            .query_async(&mut conn)
            .await
            .map_err(|e| AppError::Internal(anyhow::anyhow!("redis expire failed: {e}")))?;
    }

    if count > max_requests {
        return Err(AppError::RateLimited);
    }

    Ok(())
}

pub fn extract_idempotency_key_hash(headers: &HeaderMap) -> Result<Vec<u8>, AppError> {
    let raw = headers
        .get("X-Idempotency-Key")
        .and_then(|v| v.to_str().ok())
        .map(str::trim)
        .filter(|s| !s.is_empty() && s.len() <= 128)
        .ok_or(AppError::BadRequest("Cabeçalho X-Idempotency-Key obrigatório."))?;

    let mut hasher = Sha256::new();
    hasher.update(raw.as_bytes());
    Ok(hasher.finalize().to_vec())
}

pub async fn lookup_idempotent_response<T: DeserializeOwned>(
    tx: &mut Transaction<'_, Postgres>,
    user_id: Uuid,
    endpoint: &str,
    key_hash: &[u8],
) -> Result<Option<(StatusCode, T)>, AppError> {
    let row = sqlx::query_as::<_, (i16, serde_json::Value)>(
        r#"
        SELECT response_status, response_body
        FROM idempotency_keys
        WHERE user_id = $1 AND endpoint = $2 AND key_hash = $3
        "#,
    )
    .bind(user_id)
    .bind(endpoint)
    .bind(key_hash)
    .fetch_optional(&mut **tx)
    .await?;

    if let Some((status_code, body)) = row {
        let parsed: T = serde_json::from_value(body)
            .map_err(|e| AppError::Internal(anyhow::anyhow!("invalid idempotency cache: {e}")))?;
        let status = StatusCode::from_u16(status_code as u16).unwrap_or(StatusCode::OK);
        return Ok(Some((status, parsed)));
    }
    Ok(None)
}

pub async fn save_idempotent_response<T: Serialize>(
    tx: &mut Transaction<'_, Postgres>,
    user_id: Uuid,
    endpoint: &str,
    key_hash: &[u8],
    status: StatusCode,
    payload: &T,
) -> Result<(), AppError> {
    let json_value = serde_json::to_value(payload)
        .map_err(|e| AppError::Internal(anyhow::anyhow!("serialize idempotency: {e}")))?;

    sqlx::query(
        r#"
        INSERT INTO idempotency_keys (user_id, endpoint, key_hash, response_status, response_body)
        VALUES ($1, $2, $3, $4, $5)
        ON CONFLICT (user_id, endpoint, key_hash) DO NOTHING
        "#,
    )
    .bind(user_id)
    .bind(endpoint)
    .bind(key_hash)
    .bind(status.as_u16() as i16)
    .bind(json_value)
    .execute(&mut **tx)
    .await?;

    Ok(())
}

pub fn json_with_status<T: Serialize>(status: StatusCode, payload: T) -> (StatusCode, Json<T>) {
    (status, Json(payload))
}
