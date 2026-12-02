use axum::{
    extract::State,
    http::{HeaderMap, StatusCode},
    Json,
};
use serde::{Deserialize, Serialize};
use sqlx::types::Json as SqlJson;

use crate::{
    error::AppError,
    modules::security::{enforce_rate_limit, verify_csrf, AuthUser},
    state::AppState,
};

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ProfileIcon {
    pub shape: IconShape,
    pub color: IconColor,
    pub symbol: IconSymbol,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum IconShape {
    Circle,
    RoundedSquare,
    Diamond,
    Hexagon,
    Triangle,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum IconColor {
    Violet,
    Blue,
    Teal,
    Mint,
    Amber,
    Rose,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum IconSymbol {
    None,
    Fire,
    Star,
    Moon,
}

pub async fn get_profile_icon(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<Json<ProfileIcon>, AppError> {
    enforce_rate_limit(
        &state,
        "profile-icon-read",
        &auth.user_id.to_string(),
        60,
        60,
    )
    .await?;
    let stored = sqlx::query_scalar::<_, SqlJson<ProfileIcon>>(
        "SELECT profile_icon FROM users WHERE id = $1",
    )
    .bind(auth.user_id)
    .fetch_optional(&state.db)
    .await?
    .ok_or(AppError::NotFound)?;
    Ok(Json(stored.0))
}

pub async fn update_profile_icon(
    State(state): State<AppState>,
    headers: HeaderMap,
    auth: AuthUser,
    Json(appearance): Json<ProfileIcon>,
) -> Result<(StatusCode, Json<ProfileIcon>), AppError> {
    verify_csrf(&headers, &auth, &state.config.allowed_origins)?;
    enforce_rate_limit(
        &state,
        "profile-icon-write",
        &auth.user_id.to_string(),
        30,
        60,
    )
    .await?;

    let result =
        sqlx::query("UPDATE users SET profile_icon = $2, updated_at = NOW() WHERE id = $1")
            .bind(auth.user_id)
            .bind(SqlJson(appearance.clone()))
            .execute(&state.db)
            .await?;
    if result.rows_affected() != 1 {
        return Err(AppError::NotFound);
    }
    Ok((StatusCode::OK, Json(appearance)))
}
