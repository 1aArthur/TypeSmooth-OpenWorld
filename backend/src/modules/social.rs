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
        extract_idempotency_key_hash, json_with_status, lookup_idempotent_response,
        save_idempotent_response, verify_csrf, AuthUser,
    },
    state::AppState,
};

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
    if let Some((status, cached)) = lookup_idempotent_response::<ProfileUpdateResponse>(
        &mut tx,
        auth.user_id,
        "/profile",
        &key_hash,
    )
    .await?
    {
        tx.commit().await?;
        return Ok(json_with_status(status, cached));
    }
    let (current_rev, current_age_tier): (i64, String) =
        sqlx::query_as("SELECT revision, age_tier FROM users WHERE id = $1 FOR UPDATE")
            .bind(auth.user_id)
            .fetch_one(&mut *tx)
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
    .fetch_one(&mut *tx)
    .await?;
    let age_tier_changed = current_age_tier != body.age_tier;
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
    if age_tier_changed {
        let _ = state.social_revoke_tx.send((auth.user_id, auth.user_id));
    }
    Ok(json_with_status(StatusCode::OK, response))
}

pub async fn submit_report(
    State(state): State<AppState>,
    headers: HeaderMap,
    auth: AuthUser,
    Json(body): Json<ReportRequest>,
) -> Result<(StatusCode, Json<ReportResponse>), AppError> {
    verify_csrf(&headers, &auth, &state.config.allowed_origins)?;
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
    crate::modules::security::enforce_rate_limit(
        &state,
        "reports",
        &auth.user_id.to_string(),
        10,
        300,
    )
    .await?;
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
    .fetch_one(&mut *tx)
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
