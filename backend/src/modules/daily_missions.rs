use axum::{
    extract::{Query, State},
    http::{HeaderMap, StatusCode},
    Json,
};
use chrono::NaiveDate;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::{
    error::AppError,
    modules::security::{enforce_rate_limit, verify_csrf, AuthUser},
    state::AppState,
};

const DAILY_GOAL_TARGETS: [i16; 4] = [1, 2, 3, 5];
const DAILY_GAME_PLAYTIME_TARGETS_MINUTES: [i16; 5] = [0, 5, 10, 15, 30];
const DEFAULT_DAILY_GAME_PLAYTIME_TARGET_MINUTES: i16 = 30;
const MAX_GAME_PLAY_SECONDS: i32 = 28_800;
const MAX_JOURNEY_DAILY_COMPLETIONS: usize = 55;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DailyMissionQuery {
    pub local_date: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DailyMissionSnapshot {
    pub local_date: String,
    pub daily_goal_target: i16,
    pub daily_goal_target_configured: bool,
    pub game_playtime_target_minutes: i16,
    pub game_playtime_target_configured: bool,
    pub completed_journey_level_ids: Vec<String>,
    pub game_play_seconds: i32,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DailyGoalTargetRequest {
    pub target: i16,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DailyGamePlaytimeTargetRequest {
    pub target_minutes: i16,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DailyJourneyCompletionsRequest {
    pub local_date: String,
    pub level_ids: Vec<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct DailyGamePlaytimeRequest {
    pub local_date: String,
    pub device_id: Uuid,
    pub seconds: i32,
}

fn parse_local_date(value: &str) -> Result<NaiveDate, AppError> {
    NaiveDate::parse_from_str(value, "%Y-%m-%d")
        .ok()
        .filter(|date| date.format("%Y-%m-%d").to_string() == value)
        .ok_or(AppError::BadRequest("Data local da missão inválida."))
}

fn normalize_level_ids(level_ids: Vec<String>) -> Result<Vec<String>, AppError> {
    if level_ids.len() > MAX_JOURNEY_DAILY_COMPLETIONS
        || level_ids
            .iter()
            .any(|id| id.trim().is_empty() || id.chars().count() > 64)
    {
        return Err(AppError::BadRequest(
            "Conclusões diárias da Jornada inválidas.",
        ));
    }
    Ok(level_ids
        .into_iter()
        .collect::<std::collections::BTreeSet<_>>()
        .into_iter()
        .collect())
}

pub async fn get_daily_missions(
    State(state): State<AppState>,
    auth: AuthUser,
    Query(query): Query<DailyMissionQuery>,
) -> Result<Json<DailyMissionSnapshot>, AppError> {
    enforce_rate_limit(
        &state,
        "daily_missions_read",
        &auth.user_id.to_string(),
        60,
        60,
    )
    .await?;
    let date = parse_local_date(&query.local_date)?;
    let target: Option<i16> =
        sqlx::query_scalar("SELECT target FROM user_daily_goal_settings WHERE user_id = $1")
            .bind(auth.user_id)
            .fetch_optional(&state.db)
            .await?;
    let game_playtime_target_minutes: Option<i16> = sqlx::query_scalar(
        "SELECT target_minutes FROM user_daily_game_playtime_settings WHERE user_id = $1",
    )
    .bind(auth.user_id)
    .fetch_optional(&state.db)
    .await?;
    let completed_journey_level_ids: Vec<String> = sqlx::query_scalar(
        "SELECT level_id FROM journey_daily_completions WHERE user_id = $1 AND local_date = $2 ORDER BY level_id",
    )
    .bind(auth.user_id)
    .bind(date)
    .fetch_all(&state.db)
    .await?;
    let game_play_seconds: i64 = sqlx::query_scalar(
        "SELECT COALESCE(SUM(seconds), 0)::BIGINT FROM daily_game_playtime WHERE user_id = $1 AND local_date = $2",
    )
    .bind(auth.user_id)
    .bind(date)
    .fetch_one(&state.db)
    .await?;
    Ok(Json(DailyMissionSnapshot {
        local_date: query.local_date,
        daily_goal_target: target.unwrap_or(1),
        daily_goal_target_configured: target.is_some(),
        game_playtime_target_minutes: game_playtime_target_minutes
            .unwrap_or(DEFAULT_DAILY_GAME_PLAYTIME_TARGET_MINUTES),
        game_playtime_target_configured: game_playtime_target_minutes.is_some(),
        completed_journey_level_ids,
        game_play_seconds: game_play_seconds.min(i64::from(MAX_GAME_PLAY_SECONDS)) as i32,
    }))
}

pub async fn update_daily_goal_target(
    State(state): State<AppState>,
    headers: HeaderMap,
    auth: AuthUser,
    Json(body): Json<DailyGoalTargetRequest>,
) -> Result<StatusCode, AppError> {
    verify_csrf(&headers, &auth, &state.config.allowed_origins)?;
    enforce_rate_limit(
        &state,
        "daily_goal_update",
        &auth.user_id.to_string(),
        20,
        60,
    )
    .await?;
    if !DAILY_GOAL_TARGETS.contains(&body.target) {
        return Err(AppError::BadRequest("Meta diária inválida."));
    }
    sqlx::query(
        r#"
        INSERT INTO user_daily_goal_settings (user_id, target)
        VALUES ($1, $2)
        ON CONFLICT (user_id) DO UPDATE SET target = EXCLUDED.target, updated_at = NOW()
        "#,
    )
    .bind(auth.user_id)
    .bind(body.target)
    .execute(&state.db)
    .await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn sync_daily_journey_completions(
    State(state): State<AppState>,
    headers: HeaderMap,
    auth: AuthUser,
    Json(body): Json<DailyJourneyCompletionsRequest>,
) -> Result<StatusCode, AppError> {
    verify_csrf(&headers, &auth, &state.config.allowed_origins)?;
    enforce_rate_limit(
        &state,
        "daily_journey_completions_sync",
        &auth.user_id.to_string(),
        20,
        60,
    )
    .await?;
    let date = parse_local_date(&body.local_date)?;
    let level_ids = normalize_level_ids(body.level_ids)?;
    if level_ids.is_empty() {
        return Ok(StatusCode::NO_CONTENT);
    }
    sqlx::query(
        r#"
        INSERT INTO journey_daily_completions (user_id, local_date, level_id)
        SELECT $1, $2, incoming.level_id
        FROM UNNEST($3::TEXT[]) AS incoming(level_id)
        ON CONFLICT (user_id, local_date, level_id) DO NOTHING
        "#,
    )
    .bind(auth.user_id)
    .bind(date)
    .bind(level_ids)
    .execute(&state.db)
    .await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn update_daily_game_playtime(
    State(state): State<AppState>,
    headers: HeaderMap,
    auth: AuthUser,
    Json(body): Json<DailyGamePlaytimeRequest>,
) -> Result<StatusCode, AppError> {
    verify_csrf(&headers, &auth, &state.config.allowed_origins)?;
    enforce_rate_limit(
        &state,
        "daily_game_playtime",
        &auth.user_id.to_string(),
        60,
        60,
    )
    .await?;
    let date = parse_local_date(&body.local_date)?;
    if !(0..=MAX_GAME_PLAY_SECONDS).contains(&body.seconds) {
        return Err(AppError::BadRequest("Tempo de jogo diário inválido."));
    }
    sqlx::query(
        r#"
        INSERT INTO daily_game_playtime (user_id, local_date, device_id, seconds)
        VALUES ($1, $2, $3, $4)
        ON CONFLICT (user_id, local_date, device_id)
        DO UPDATE SET seconds = GREATEST(daily_game_playtime.seconds, EXCLUDED.seconds), updated_at = NOW()
        "#,
    )
    .bind(auth.user_id)
    .bind(date)
    .bind(body.device_id)
    .bind(body.seconds)
    .execute(&state.db)
    .await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn update_daily_game_playtime_target(
    State(state): State<AppState>,
    headers: HeaderMap,
    auth: AuthUser,
    Json(body): Json<DailyGamePlaytimeTargetRequest>,
) -> Result<StatusCode, AppError> {
    verify_csrf(&headers, &auth, &state.config.allowed_origins)?;
    enforce_rate_limit(
        &state,
        "daily_game_playtime_goal_update",
        &auth.user_id.to_string(),
        20,
        60,
    )
    .await?;
    if !DAILY_GAME_PLAYTIME_TARGETS_MINUTES.contains(&body.target_minutes) {
        return Err(AppError::BadRequest("Meta de tempo ativo inválida."));
    }
    sqlx::query(
        r#"
        INSERT INTO user_daily_game_playtime_settings (user_id, target_minutes)
        VALUES ($1, $2)
        ON CONFLICT (user_id) DO UPDATE
        SET target_minutes = EXCLUDED.target_minutes, updated_at = NOW()
        "#,
    )
    .bind(auth.user_id)
    .bind(body.target_minutes)
    .execute(&state.db)
    .await?;
    Ok(StatusCode::NO_CONTENT)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_iso_local_dates_and_rejects_invalid_or_noncanonical_dates() {
        assert_eq!(
            parse_local_date("2026-12-02").unwrap().to_string(),
            "2026-12-02"
        );
        assert!(parse_local_date("2026-02-30").is_err());
        assert!(parse_local_date("2026-2-02").is_err());
        assert!(parse_local_date("").is_err());
    }

    #[test]
    fn allowed_daily_goal_targets_are_fixed_and_bounded() {
        assert!(DAILY_GOAL_TARGETS.contains(&1));
        assert!(DAILY_GOAL_TARGETS.contains(&5));
        assert!(!DAILY_GOAL_TARGETS.contains(&4));
    }

    #[test]
    fn allowed_game_playtime_targets_include_shorter_and_disabled_options() {
        assert_eq!(DEFAULT_DAILY_GAME_PLAYTIME_TARGET_MINUTES, 30);
        for target in [0, 5, 10, 15, 30] {
            assert!(DAILY_GAME_PLAYTIME_TARGETS_MINUTES.contains(&target));
        }
        for target in [1, 4, 20, 31] {
            assert!(!DAILY_GAME_PLAYTIME_TARGETS_MINUTES.contains(&target));
        }
    }

    #[test]
    fn daily_completion_sync_deduplicates_and_rejects_invalid_values() {
        assert_eq!(
            normalize_level_ids(vec!["1-1".into(), "1-1".into()]).unwrap(),
            vec!["1-1".to_owned()]
        );
        assert!(normalize_level_ids(vec![" ".into()]).is_err());
        assert!(normalize_level_ids(vec!["x".repeat(65)]).is_err());
        assert!(normalize_level_ids((0..56).map(|n| n.to_string()).collect()).is_err());
    }
}
