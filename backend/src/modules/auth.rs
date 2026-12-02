use axum::{
    extract::{Query, State},
    http::{header, HeaderMap, StatusCode},
    response::{IntoResponse, Redirect, Response},
    Json,
};
use axum_extra::extract::cookie::{Cookie, CookieJar, SameSite};
use chrono::{Duration, Utc};
use rand::RngCore;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::{
    error::AppError,
    modules::{
        economy::{load_economy_snapshot, settle_energy_in_tx},
        security::{
            enforce_rate_limit, hash_session_token, verify_csrf, AuthUser, CSRF_COOKIE_NAME,
            SESSION_COOKIE_NAME,
        },
    },
    state::AppState,
};

const OAUTH_STATE_COOKIE: &str = "tsow_oauth_state";

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HealthResponse {
    pub ok: bool,
    pub service: &'static str,
    pub database: &'static str,
    pub redis: &'static str,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProfileSnapshot {
    pub user_id: Uuid,
    pub display_name: String,
    pub age_tier: String,
    pub age_tier_self_declared: bool,
    pub age_tier_verified: bool,
    pub revision: i64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionSnapshotResponse {
    pub profile: ProfileSnapshot,
    pub economy: crate::modules::economy::EconomySnapshot,
}

#[derive(Deserialize)]
pub struct GoogleCallbackQuery {
    pub code: String,
    pub state: String,
}

#[derive(Deserialize)]
struct GoogleTokenResponse {
    access_token: String,
}

#[derive(Deserialize)]
struct GoogleUserInfo {
    sub: String,
    name: Option<String>,
}

pub async fn health(State(state): State<AppState>) -> Result<Json<HealthResponse>, AppError> {
    sqlx::query_scalar::<_, i32>("SELECT 1")
        .fetch_one(&state.db)
        .await?;

    let mut conn = state.redis.clone();
    let _: String = redis::cmd("PING")
        .query_async(&mut conn)
        .await
        .map_err(|e| AppError::Internal(anyhow::anyhow!("redis ping failed: {e}")))?;

    Ok(Json(HealthResponse {
        ok: true,
        service: "typesmooth-openworld-backend",
        database: "ok",
        redis: "ok",
    }))
}

pub async fn google_oauth_start(
    State(state): State<AppState>,
    jar: CookieJar,
) -> Result<Response, AppError> {
    if state.config.google_client_id.is_empty() || state.config.google_redirect_uri.is_empty() {
        return Err(AppError::BadRequest(
            "Credenciais Google OAuth não configuradas no ambiente.",
        ));
    }

    let oauth_state = random_urlsafe_token(24);
    let pkce_verifier = random_urlsafe_token(32);
    let pkce_challenge = base64_url_sha256(pkce_verifier.as_bytes());

    let packed_cookie = format!("{oauth_state}.{pkce_verifier}");
    let state_cookie = Cookie::build((OAUTH_STATE_COOKIE, packed_cookie))
        .path("/")
        .http_only(true)
        .secure(state.config.cookie_secure)
        .same_site(SameSite::Lax)
        .max_age(time::Duration::minutes(10))
        .build();

    let auth_url = format!(
        "https://accounts.google.com/o/oauth2/v2/auth?client_id={}&redirect_uri={}&response_type=code&scope=openid%20profile&state={}&code_challenge={}&code_challenge_method=S256",
        url_encode(&state.config.google_client_id),
        url_encode(&state.config.google_redirect_uri),
        url_encode(&oauth_state),
        url_encode(&pkce_challenge),
    );

    Ok((jar.add(state_cookie), Redirect::temporary(&auth_url)).into_response())
}

pub async fn google_oauth_callback(
    State(state): State<AppState>,
    jar: CookieJar,
    Query(query): Query<GoogleCallbackQuery>,
) -> Result<Response, AppError> {
    if state.config.google_client_id.is_empty() || state.config.google_client_secret.is_empty() {
        return Err(AppError::BadRequest(
            "Credenciais Google OAuth não configuradas no ambiente.",
        ));
    }

    let packed = jar
        .get(OAUTH_STATE_COOKIE)
        .map(|c| c.value().to_string())
        .ok_or(AppError::Forbidden("Estado OAuth ausente ou expirado."))?;

    let (expected_state, pkce_verifier) = packed
        .split_once('.')
        .ok_or(AppError::Forbidden("Estado OAuth inválido."))?;

    if expected_state != query.state {
        return Err(AppError::Forbidden("Estado OAuth divergente."));
    }

    let token_res = state
        .http_client
        .post("https://oauth2.googleapis.com/token")
        .form(&[
            ("code", query.code.as_str()),
            ("client_id", state.config.google_client_id.as_str()),
            ("client_secret", state.config.google_client_secret.as_str()),
            ("redirect_uri", state.config.google_redirect_uri.as_str()),
            ("grant_type", "authorization_code"),
            ("code_verifier", pkce_verifier),
        ])
        .send()
        .await
        .map_err(|e| AppError::Internal(anyhow::anyhow!("oauth token request failed: {e}")))?;

    if !token_res.status().is_success() {
        return Err(AppError::Unauthorized);
    }

    let token_json: GoogleTokenResponse = token_res
        .json()
        .await
        .map_err(|e| AppError::Internal(anyhow::anyhow!("oauth token decode failed: {e}")))?;

    let userinfo_res = state
        .http_client
        .get("https://openidconnect.googleapis.com/v1/userinfo")
        .bearer_auth(&token_json.access_token)
        .send()
        .await
        .map_err(|e| AppError::Internal(anyhow::anyhow!("oauth userinfo failed: {e}")))?;

    if !userinfo_res.status().is_success() {
        return Err(AppError::Unauthorized);
    }

    let userinfo: GoogleUserInfo = userinfo_res
        .json()
        .await
        .map_err(|e| AppError::Internal(anyhow::anyhow!("oauth userinfo decode failed: {e}")))?;

    // Rotaciona qualquer sessão anterior ao trocar ou iniciar conta
    if let Some(prev_cookie) = jar.get(SESSION_COOKIE_NAME) {
        if let Ok(prev_hash) =
            hash_session_token(&state.config.session_hmac_secret, prev_cookie.value())
        {
            let _ = sqlx::query("UPDATE sessions SET revoked_at = NOW() WHERE token_hash = $1 AND revoked_at IS NULL")
                .bind(prev_hash)
                .execute(&state.db)
                .await;
        }
    }

    let default_name =
        sanitize_display_name(userinfo.name.as_deref().unwrap_or("Piloto TypeSmooth"));

    let mut tx = state.db.begin().await?;

    let user_id: Uuid = sqlx::query_scalar(
        r#"
        INSERT INTO users (google_sub, display_name, age_tier, age_tier_self_declared, age_tier_verified)
        VALUES ($1, $2, 'adult', FALSE, FALSE)
        ON CONFLICT (google_sub) DO UPDATE SET updated_at = NOW()
        RETURNING id
        "#,
    )
    .bind(&userinfo.sub)
    .bind(&default_name)
    .fetch_one(&mut *tx)
    .await?;

    sqlx::query(
        r#"
        INSERT INTO player_economy (user_id)
        VALUES ($1)
        ON CONFLICT (user_id) DO NOTHING
        "#,
    )
    .bind(user_id)
    .execute(&mut *tx)
    .await?;

    for starter in [
        "chassis-brisa",
        "paint-cobalto",
        "wheels-padrao",
        "avatar-frame-classic",
        "name-effect-none",
        "typing-title-none",
    ] {
        sqlx::query(
            r#"
            INSERT INTO owned_cosmetics (user_id, cosmetic_id)
            VALUES ($1, $2)
            ON CONFLICT (user_id, cosmetic_id) DO NOTHING
            "#,
        )
        .bind(user_id)
        .bind(starter)
        .execute(&mut *tx)
        .await?;
    }

    let raw_session = random_urlsafe_token(32);
    let token_hash = hash_session_token(&state.config.session_hmac_secret, &raw_session)?;
    let csrf_token = random_urlsafe_token(24);
    let expires_at = Utc::now() + Duration::days(7);

    sqlx::query(
        r#"
        INSERT INTO sessions (user_id, token_hash, csrf_token, expires_at)
        VALUES ($1, $2, $3, $4)
        "#,
    )
    .bind(user_id)
    .bind(token_hash)
    .bind(&csrf_token)
    .bind(expires_at)
    .execute(&mut *tx)
    .await?;

    tx.commit().await?;

    let session_cookie = Cookie::build((SESSION_COOKIE_NAME, raw_session))
        .path("/")
        .http_only(true)
        .secure(state.config.cookie_secure)
        .same_site(SameSite::Lax)
        .max_age(time::Duration::days(7))
        .build();

    let csrf_cookie = Cookie::build((CSRF_COOKIE_NAME, csrf_token))
        .path("/")
        .http_only(false)
        .secure(state.config.cookie_secure)
        .same_site(SameSite::Lax)
        .max_age(time::Duration::days(7))
        .build();

    let cleared_oauth = Cookie::build((OAUTH_STATE_COOKIE, ""))
        .path("/")
        .http_only(true)
        .max_age(time::Duration::ZERO)
        .build();

    let redirect_target = format!(
        "{}/social",
        state.config.frontend_origin.trim_end_matches('/')
    );
    Ok((
        jar.add(session_cookie).add(csrf_cookie).add(cleared_oauth),
        Redirect::temporary(&redirect_target),
    )
        .into_response())
}

pub async fn get_session(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<Json<SessionSnapshotResponse>, AppError> {
    enforce_rate_limit(&state, "session", &auth.user_id.to_string(), 60, 60).await?;

    let mut tx = state.db.begin().await?;
    settle_energy_in_tx(&mut tx, auth.user_id).await?;

    let user_row = sqlx::query_as::<_, (Uuid, String, String, bool, bool, i64)>(
        r#"
        SELECT id, display_name, age_tier, age_tier_self_declared, age_tier_verified, revision
        FROM users
        WHERE id = $1
        "#,
    )
    .bind(auth.user_id)
    .fetch_one(&mut *tx)
    .await?;

    let economy = load_economy_snapshot(&mut tx, auth.user_id).await?;
    tx.commit().await?;

    Ok(Json(SessionSnapshotResponse {
        profile: ProfileSnapshot {
            user_id: user_row.0,
            display_name: user_row.1,
            age_tier: user_row.2,
            age_tier_self_declared: user_row.3,
            age_tier_verified: user_row.4,
            revision: user_row.5,
        },
        economy,
    }))
}

pub async fn logout(
    State(state): State<AppState>,
    headers: HeaderMap,
    jar: CookieJar,
    auth: AuthUser,
) -> Result<Response, AppError> {
    verify_csrf(&headers, &auth, &state.config.allowed_origins)?;

    sqlx::query("UPDATE sessions SET revoked_at = NOW() WHERE id = $1")
        .bind(auth.session_id)
        .execute(&state.db)
        .await?;

    let cleared_session = Cookie::build((SESSION_COOKIE_NAME, ""))
        .path("/")
        .http_only(true)
        .secure(state.config.cookie_secure)
        .same_site(SameSite::Lax)
        .max_age(time::Duration::ZERO)
        .build();

    let cleared_csrf = Cookie::build((CSRF_COOKIE_NAME, ""))
        .path("/")
        .http_only(false)
        .secure(state.config.cookie_secure)
        .same_site(SameSite::Lax)
        .max_age(time::Duration::ZERO)
        .build();

    Ok((
        StatusCode::NO_CONTENT,
        [(header::CACHE_CONTROL, "no-store")],
        jar.add(cleared_session).add(cleared_csrf),
    )
        .into_response())
}

fn sanitize_display_name(raw: &str) -> String {
    let trimmed = raw.trim();
    let chars: String = trimmed.chars().take(32).collect();
    if chars.chars().count() < 2 {
        "Piloto TypeSmooth".to_string()
    } else {
        chars
    }
}

fn random_urlsafe_token(num_bytes: usize) -> String {
    let mut buf = vec![0u8; num_bytes];
    rand::thread_rng().fill_bytes(&mut buf);
    hex::encode(buf)
}

fn base64_url_sha256(input: &[u8]) -> String {
    let digest = Sha256::digest(input);
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    let mut out = String::with_capacity(43);
    for chunk in digest.chunks(3) {
        let b0 = chunk[0] as usize;
        let b1 = *chunk.get(1).unwrap_or(&0) as usize;
        let b2 = *chunk.get(2).unwrap_or(&0) as usize;
        let triple = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[(triple >> 18) & 0x3F] as char);
        out.push(TABLE[(triple >> 12) & 0x3F] as char);
        if chunk.len() > 1 {
            out.push(TABLE[(triple >> 6) & 0x3F] as char);
        }
        if chunk.len() > 2 {
            out.push(TABLE[triple & 0x3F] as char);
        }
    }
    out
}

fn url_encode(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for b in input.bytes() {
        if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~') {
            out.push(b as char);
        } else {
            out.push_str(&format!("%{:02X}", b));
        }
    }
    out
}
