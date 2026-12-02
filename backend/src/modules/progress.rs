use axum::{
    extract::{Path, State},
    http::{HeaderMap, StatusCode},
    Json,
};
use chrono::{NaiveDate, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::{
    error::AppError,
    modules::{
        economy::{
            apply_validated_reward_in_tx, load_economy_snapshot, settle_energy_in_tx,
            EconomySnapshot,
        },
        security::{
            enforce_rate_limit, extract_idempotency_key_hash, json_with_status,
            lookup_idempotent_response, save_idempotent_response, verify_csrf, AuthUser,
        },
    },
    state::AppState,
};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct JourneyCompletionRequest {
    pub level_id: String,
    pub content_version: String,
    pub wpm: i32,
    pub accuracy: i32,
    pub expected_revision: i64,
    #[serde(default)]
    pub local_date: Option<String>,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct JourneyCompletionResponse {
    pub level_id: String,
    pub content_version: String,
    pub stars: i16,
    pub granted_xp: i64,
    pub granted_crystals: i64,
    pub economy: EconomySnapshot,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct BookProgressRequest {
    pub chapter_index: i32,
    pub char_offset: i32,
    pub best_wpm: i32,
    pub best_accuracy: i32,
    pub completed_chapters: Vec<String>,
    pub expected_revision: i64,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BookProgressResponse {
    pub book_id: String,
    pub chapter_index: i32,
    pub char_offset: i32,
    pub best_wpm: i32,
    pub best_accuracy: i32,
    pub revision: i64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SpeedMetricRequest {
    pub duration_sec: i32,
    pub difficulty: String,
    pub wpm: i32,
    pub accuracy: i32,
    pub error_count: i32,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SpeedMetricResponse {
    pub id: Uuid,
    pub duration_sec: i32,
    pub wpm: i32,
    pub accuracy: i32,
    pub error_count: i32,
}

const SUPPORTED_SPEED_DURATIONS_SEC: [i32; 6] = [15, 30, 60, 120, 180, 300];

fn is_supported_speed_duration(duration_sec: i32) -> bool {
    SUPPORTED_SPEED_DURATIONS_SEC.contains(&duration_sec)
}

#[cfg(test)]
mod speed_duration_tests {
    use super::is_supported_speed_duration;

    #[test]
    fn matches_all_supported_speed_test_durations() {
        for duration_sec in [15, 30, 60, 120, 180, 300] {
            assert!(is_supported_speed_duration(duration_sec));
        }
        assert!(!is_supported_speed_duration(90));
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct StudioProjectUpsertRequest {
    pub title: String,
    pub visibility: String,
    pub active_mode: String,
    pub scene_json: serde_json::Value,
    pub expected_revision: i64,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StudioProjectDto {
    pub id: Uuid,
    pub title: String,
    pub visibility: String,
    pub active_mode: String,
    pub scene_json: serde_json::Value,
    pub revision: i64,
}

fn is_valid_level_id(level_id: &str) -> bool {
    let parts: Vec<&str> = level_id.split('-').collect();
    if parts.len() != 4 || parts[0] != "trilha" || parts[2] != "nivel" {
        return false;
    }
    let track: u32 = match parts[1].parse() {
        Ok(n) => n,
        Err(_) => return false,
    };
    let level: u32 = match parts[3].parse() {
        Ok(n) => n,
        Err(_) => return false,
    };
    (1..=11).contains(&track) && (1..=5).contains(&level)
}

pub async fn complete_journey_level(
    State(state): State<AppState>,
    headers: HeaderMap,
    auth: AuthUser,
    Json(body): Json<JourneyCompletionRequest>,
) -> Result<(StatusCode, Json<JourneyCompletionResponse>), AppError> {
    verify_csrf(&headers, &auth, &state.config.allowed_origins)?;
    enforce_rate_limit(&state, "journey", &auth.user_id.to_string(), 30, 60).await?;
    let key_hash = extract_idempotency_key_hash(&headers)?;

    if !is_valid_level_id(&body.level_id) || body.content_version != "1.0.0" {
        return Err(AppError::BadRequest(
            "Identificador de nível ou contentVersion inválido.",
        ));
    }
    if !(0..=300).contains(&body.wpm) || !(0..=100).contains(&body.accuracy) {
        return Err(AppError::BadRequest(
            "Métricas fora dos limites permitidos.",
        ));
    }
    let local_date = match body.local_date.as_deref() {
        Some(value) => NaiveDate::parse_from_str(value, "%Y-%m-%d")
            .ok()
            .filter(|date| date.format("%Y-%m-%d").to_string() == value)
            .ok_or(AppError::BadRequest("Data local da missão inválida."))?,
        None => Utc::now().date_naive(),
    };

    let mut tx = state.db.begin().await?;
    if let Some((status, cached)) = lookup_idempotent_response::<JourneyCompletionResponse>(
        &mut tx,
        auth.user_id,
        "/journey/completions",
        &key_hash,
    )
    .await?
    {
        tx.commit().await?;
        return Ok(json_with_status(status, cached));
    }

    settle_energy_in_tx(&mut tx, auth.user_id).await?;
    let current_rev: i64 =
        sqlx::query_scalar("SELECT revision FROM player_economy WHERE user_id = $1 FOR UPDATE")
            .bind(auth.user_id)
            .fetch_one(&mut *tx)
            .await?;

    if current_rev != body.expected_revision {
        return Err(AppError::Conflict);
    }

    let existing_stars: Option<i16> = sqlx::query_scalar(
        "SELECT stars FROM journey_completions WHERE user_id = $1 AND level_id = $2",
    )
    .bind(auth.user_id)
    .bind(&body.level_id)
    .fetch_optional(&mut *tx)
    .await?;

    let stars: i16 = if body.wpm >= 42 && body.accuracy >= 96 {
        3
    } else if body.wpm >= 28 && body.accuracy >= 92 {
        2
    } else {
        1
    };

    let (granted_xp, granted_crystals) = if existing_stars.is_none() {
        apply_validated_reward_in_tx(&mut tx, auth.user_id, 45, 14).await?
    } else {
        sqlx::query(
            "UPDATE player_economy SET revision = revision + 1, updated_at = NOW() WHERE user_id = $1",
        )
        .bind(auth.user_id)
        .execute(&mut *tx)
        .await?;
        (0, 0)
    };

    sqlx::query(
        r#"
        INSERT INTO journey_completions (user_id, level_id, content_version, best_wpm, best_accuracy, stars)
        VALUES ($1, $2, $3, $4, $5, $6)
        ON CONFLICT (user_id, level_id) DO UPDATE
        SET best_wpm = GREATEST(journey_completions.best_wpm, EXCLUDED.best_wpm),
            best_accuracy = GREATEST(journey_completions.best_accuracy, EXCLUDED.best_accuracy),
            stars = GREATEST(journey_completions.stars, EXCLUDED.stars),
            completed_at = NOW()
        "#,
    )
    .bind(auth.user_id)
    .bind(&body.level_id)
    .bind(&body.content_version)
    .bind(body.wpm)
    .bind(body.accuracy)
    .bind(stars)
    .execute(&mut *tx)
    .await?;

    sqlx::query(
        r#"
        INSERT INTO journey_daily_completions (user_id, local_date, level_id)
        VALUES ($1, $2, $3)
        ON CONFLICT (user_id, local_date, level_id)
        DO UPDATE SET completed_at = NOW()
        "#,
    )
    .bind(auth.user_id)
    .bind(local_date)
    .bind(&body.level_id)
    .execute(&mut *tx)
    .await?;

    let economy = load_economy_snapshot(&mut tx, auth.user_id).await?;
    let response = JourneyCompletionResponse {
        level_id: body.level_id,
        content_version: body.content_version,
        stars: existing_stars.map(|s| s.max(stars)).unwrap_or(stars),
        granted_xp,
        granted_crystals,
        economy,
    };

    save_idempotent_response(
        &mut tx,
        auth.user_id,
        "/journey/completions",
        &key_hash,
        StatusCode::OK,
        &response,
    )
    .await?;
    tx.commit().await?;

    Ok(json_with_status(StatusCode::OK, response))
}

pub async fn upsert_book_progress(
    State(state): State<AppState>,
    headers: HeaderMap,
    auth: AuthUser,
    Path(book_id): Path<String>,
    Json(body): Json<BookProgressRequest>,
) -> Result<(StatusCode, Json<BookProgressResponse>), AppError> {
    verify_csrf(&headers, &auth, &state.config.allowed_origins)?;
    let key_hash = extract_idempotency_key_hash(&headers)?;

    if book_id.is_empty() || book_id.len() > 64 || body.chapter_index < 0 || body.char_offset < 0 {
        return Err(AppError::BadRequest(
            "Parâmetros de progresso do livro inválidos.",
        ));
    }
    if !(0..=300).contains(&body.best_wpm) || !(0..=100).contains(&body.best_accuracy) {
        return Err(AppError::BadRequest("Métricas de leitura inválidas."));
    }

    let endpoint = format!("/books/{book_id}/progress");
    let mut tx = state.db.begin().await?;
    if let Some((status, cached)) = lookup_idempotent_response::<BookProgressResponse>(
        &mut tx,
        auth.user_id,
        &endpoint,
        &key_hash,
    )
    .await?
    {
        tx.commit().await?;
        return Ok(json_with_status(status, cached));
    }

    let existing_rev: Option<i64> = sqlx::query_scalar(
        "SELECT revision FROM book_progress WHERE user_id = $1 AND book_id = $2 FOR UPDATE",
    )
    .bind(auth.user_id)
    .bind(&book_id)
    .fetch_optional(&mut *tx)
    .await?;

    if let Some(rev) = existing_rev {
        if rev != body.expected_revision {
            return Err(AppError::Conflict);
        }
    }

    let next_rev: i64 = sqlx::query_scalar(
        r#"
        INSERT INTO book_progress (user_id, book_id, chapter_index, char_offset, best_wpm, best_accuracy, completed_chapters)
        VALUES ($1, $2, $3, $4, $5, $6, $7)
        ON CONFLICT (user_id, book_id) DO UPDATE
        SET chapter_index = EXCLUDED.chapter_index,
            char_offset = EXCLUDED.char_offset,
            best_wpm = GREATEST(book_progress.best_wpm, EXCLUDED.best_wpm),
            best_accuracy = GREATEST(book_progress.best_accuracy, EXCLUDED.best_accuracy),
            completed_chapters = EXCLUDED.completed_chapters,
            revision = book_progress.revision + 1,
            updated_at = NOW()
        RETURNING revision
        "#,
    )
    .bind(auth.user_id)
    .bind(&book_id)
    .bind(body.chapter_index)
    .bind(body.char_offset)
    .bind(body.best_wpm)
    .bind(body.best_accuracy)
    .bind(&body.completed_chapters)
    .fetch_one(&mut *tx)
    .await?;

    let response = BookProgressResponse {
        book_id,
        chapter_index: body.chapter_index,
        char_offset: body.char_offset,
        best_wpm: body.best_wpm,
        best_accuracy: body.best_accuracy,
        revision: next_rev,
    };

    save_idempotent_response(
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

pub async fn record_speed_metric(
    State(state): State<AppState>,
    headers: HeaderMap,
    auth: AuthUser,
    Json(body): Json<SpeedMetricRequest>,
) -> Result<(StatusCode, Json<SpeedMetricResponse>), AppError> {
    verify_csrf(&headers, &auth, &state.config.allowed_origins)?;
    let key_hash = extract_idempotency_key_hash(&headers)?;

    if !is_supported_speed_duration(body.duration_sec) {
        return Err(AppError::BadRequest("Duração de teste inválida."));
    }
    if !matches!(
        body.difficulty.as_str(),
        "iniciante" | "intermediario" | "avancado" | "codigo"
    ) {
        return Err(AppError::BadRequest("Dificuldade inválida."));
    }
    if !(0..=300).contains(&body.wpm) || !(0..=100).contains(&body.accuracy) || body.error_count < 0
    {
        return Err(AppError::BadRequest("Métricas agregadas inválidas."));
    }

    let mut tx = state.db.begin().await?;
    if let Some((status, cached)) = lookup_idempotent_response::<SpeedMetricResponse>(
        &mut tx,
        auth.user_id,
        "/speed/results",
        &key_hash,
    )
    .await?
    {
        tx.commit().await?;
        return Ok(json_with_status(status, cached));
    }

    let id: Uuid = sqlx::query_scalar(
        r#"
        INSERT INTO speed_metrics (user_id, duration_sec, difficulty, wpm, accuracy, error_count)
        VALUES ($1, $2, $3, $4, $5, $6)
        RETURNING id
        "#,
    )
    .bind(auth.user_id)
    .bind(body.duration_sec)
    .bind(&body.difficulty)
    .bind(body.wpm)
    .bind(body.accuracy)
    .bind(body.error_count)
    .fetch_one(&mut *tx)
    .await?;

    let response = SpeedMetricResponse {
        id,
        duration_sec: body.duration_sec,
        wpm: body.wpm,
        accuracy: body.accuracy,
        error_count: body.error_count,
    };

    save_idempotent_response(
        &mut tx,
        auth.user_id,
        "/speed/results",
        &key_hash,
        StatusCode::CREATED,
        &response,
    )
    .await?;
    tx.commit().await?;

    Ok(json_with_status(StatusCode::CREATED, response))
}

pub async fn get_studio_project(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(project_id): Path<Uuid>,
) -> Result<Json<StudioProjectDto>, AppError> {
    let row = sqlx::query_as::<_, (Uuid, Uuid, String, String, String, serde_json::Value, i64)>(
        r#"
        SELECT id, owner_id, title, visibility, active_mode, scene_json, revision
        FROM studio_projects
        WHERE id = $1
        "#,
    )
    .bind(project_id)
    .fetch_optional(&state.db)
    .await?
    .ok_or(AppError::NotFound)?;

    if row.1 != auth.user_id {
        return Err(AppError::Forbidden(
            "Projetos do Estúdio são privados por padrão.",
        ));
    }

    Ok(Json(StudioProjectDto {
        id: row.0,
        title: row.2,
        visibility: row.3,
        active_mode: row.4,
        scene_json: row.5,
        revision: row.6,
    }))
}

pub async fn upsert_studio_project(
    State(state): State<AppState>,
    headers: HeaderMap,
    auth: AuthUser,
    Path(project_id): Path<Uuid>,
    Json(body): Json<StudioProjectUpsertRequest>,
) -> Result<(StatusCode, Json<StudioProjectDto>), AppError> {
    verify_csrf(&headers, &auth, &state.config.allowed_origins)?;
    let key_hash = extract_idempotency_key_hash(&headers)?;

    if body.visibility != "private" {
        return Err(AppError::Forbidden(
            "Publicação pública não é permitida; projetos do Estúdio devem permanecer privados.",
        ));
    }
    if !matches!(body.active_mode.as_str(), "2d" | "2.5d" | "3d") {
        return Err(AppError::BadRequest("Modo de visualização inválido."));
    }
    let title = body.title.trim();
    if title.is_empty() || title.chars().count() > 80 {
        return Err(AppError::BadRequest(
            "Título deve ter entre 1 e 80 caracteres.",
        ));
    }

    let endpoint = format!("/studio/projects/{project_id}");
    let mut tx = state.db.begin().await?;
    if let Some((status, cached)) =
        lookup_idempotent_response::<StudioProjectDto>(&mut tx, auth.user_id, &endpoint, &key_hash)
            .await?
    {
        tx.commit().await?;
        return Ok(json_with_status(status, cached));
    }

    let existing = sqlx::query_as::<_, (Uuid, i64)>(
        "SELECT owner_id, revision FROM studio_projects WHERE id = $1 FOR UPDATE",
    )
    .bind(project_id)
    .fetch_optional(&mut *tx)
    .await?;

    if let Some((owner_id, rev)) = existing {
        if owner_id != auth.user_id {
            return Err(AppError::Forbidden(
                "Acesso negado ao projeto de outro usuário.",
            ));
        }
        if rev != body.expected_revision {
            return Err(AppError::Conflict);
        }
    }

    let next_rev: i64 = sqlx::query_scalar(
        r#"
        INSERT INTO studio_projects (id, owner_id, title, visibility, active_mode, scene_json)
        VALUES ($1, $2, $3, 'private', $4, $5)
        ON CONFLICT (id) DO UPDATE
        SET title = EXCLUDED.title,
            visibility = 'private',
            active_mode = EXCLUDED.active_mode,
            scene_json = EXCLUDED.scene_json,
            revision = studio_projects.revision + 1,
            updated_at = NOW()
        RETURNING revision
        "#,
    )
    .bind(project_id)
    .bind(auth.user_id)
    .bind(title)
    .bind(&body.active_mode)
    .bind(&body.scene_json)
    .fetch_one(&mut *tx)
    .await?;

    let dto = StudioProjectDto {
        id: project_id,
        title: title.to_string(),
        visibility: "private".to_string(),
        active_mode: body.active_mode,
        scene_json: body.scene_json,
        revision: next_rev,
    };

    save_idempotent_response(
        &mut tx,
        auth.user_id,
        &endpoint,
        &key_hash,
        StatusCode::OK,
        &dto,
    )
    .await?;
    tx.commit().await?;

    Ok(json_with_status(StatusCode::OK, dto))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RpgProgressUpsertRequest {
    pub selected_class: String,
    pub difficulty: String,
    pub chapter_index: i32,
    pub area_index: i32,
    pub xp_total: i32,
    pub unlocked_skills: Vec<String>,
    pub completed_quests: Vec<String>,
    pub defeated_bosses: Vec<String>,
    pub best_wpm: i32,
    pub best_accuracy: i32,
    pub reward_claim_xp: i64,
    pub reward_claim_crystals: i64,
    pub expected_revision: i64,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RpgProgressDto {
    pub selected_class: String,
    pub difficulty: String,
    pub chapter_index: i32,
    pub area_index: i32,
    pub xp_total: i32,
    pub unlocked_skills: Vec<String>,
    pub completed_quests: Vec<String>,
    pub defeated_bosses: Vec<String>,
    pub best_wpm: i32,
    pub best_accuracy: i32,
    pub revision: i64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct GameSessionRequest {
    pub game_key: String,
    pub stage_or_chapter_id: String,
    pub difficulty: String,
    pub outcome: String,
    pub score: i32,
    pub wpm: i32,
    pub accuracy: i32,
    pub errors: i32,
    pub expected_revision: i64,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameSessionResponse {
    pub id: Uuid,
    pub game_key: String,
    pub outcome: String,
    pub granted_xp: i64,
    pub granted_crystals: i64,
    pub economy: EconomySnapshot,
}

pub async fn get_rpg_progress(
    State(state): State<AppState>,
    auth: AuthUser,
) -> Result<Json<RpgProgressDto>, AppError> {
    let row = sqlx::query_as::<
        _,
        (
            String,
            String,
            i32,
            i32,
            i32,
            Vec<String>,
            Vec<String>,
            Vec<String>,
            i32,
            i32,
            i64,
        ),
    >(
        r#"
        SELECT selected_class, difficulty, chapter_index, area_index, xp_total,
               unlocked_skills, completed_quests, defeated_bosses, best_wpm, best_accuracy, revision
        FROM rpg_progress
        WHERE user_id = $1
        "#,
    )
    .bind(auth.user_id)
    .fetch_optional(&state.db)
    .await?;

    let dto = match row {
        Some(r) => RpgProgressDto {
            selected_class: r.0,
            difficulty: r.1,
            chapter_index: r.2,
            area_index: r.3,
            xp_total: r.4,
            unlocked_skills: r.5,
            completed_quests: r.6,
            defeated_bosses: r.7,
            best_wpm: r.8,
            best_accuracy: r.9,
            revision: r.10,
        },
        None => RpgProgressDto {
            selected_class: "guerreiro".to_string(),
            difficulty: "aventura".to_string(),
            chapter_index: 0,
            area_index: 0,
            xp_total: 0,
            unlocked_skills: vec![
                "guerreiro-corte".to_string(),
                "guerreiro-escudo".to_string(),
            ],
            completed_quests: vec![],
            defeated_bosses: vec![],
            best_wpm: 0,
            best_accuracy: 0,
            revision: 1,
        },
    };

    Ok(Json(dto))
}

pub async fn upsert_rpg_progress(
    State(state): State<AppState>,
    headers: HeaderMap,
    auth: AuthUser,
    Json(body): Json<RpgProgressUpsertRequest>,
) -> Result<(StatusCode, Json<RpgProgressDto>), AppError> {
    verify_csrf(&headers, &auth, &state.config.allowed_origins)?;
    enforce_rate_limit(&state, "rpg", &auth.user_id.to_string(), 40, 60).await?;
    let key_hash = extract_idempotency_key_hash(&headers)?;

    if !matches!(
        body.selected_class.as_str(),
        "guerreiro" | "mago" | "arqueiro"
    ) {
        return Err(AppError::BadRequest("Classe de RPG inválida."));
    }
    if !matches!(
        body.difficulty.as_str(),
        "acessivel" | "aventura" | "heroico"
    ) {
        return Err(AppError::BadRequest("Dificuldade de RPG inválida."));
    }
    if !(0..=10).contains(&body.chapter_index)
        || !(0..=10).contains(&body.area_index)
        || !(0..=300).contains(&body.best_wpm)
        || !(0..=100).contains(&body.best_accuracy)
        || body.xp_total < 0
    {
        return Err(AppError::BadRequest(
            "Parâmetros de progresso do RPG inválidos.",
        ));
    }

    let endpoint = "/rpg/progress";
    let mut tx = state.db.begin().await?;
    if let Some((status, cached)) =
        lookup_idempotent_response::<RpgProgressDto>(&mut tx, auth.user_id, endpoint, &key_hash)
            .await?
    {
        tx.commit().await?;
        return Ok(json_with_status(status, cached));
    }

    let existing_rev: Option<i64> =
        sqlx::query_scalar("SELECT revision FROM rpg_progress WHERE user_id = $1 FOR UPDATE")
            .bind(auth.user_id)
            .fetch_optional(&mut *tx)
            .await?;

    if let Some(rev) = existing_rev {
        if rev != body.expected_revision {
            return Err(AppError::Conflict);
        }
    }

    // Keep accepting the legacy fields for wire compatibility, but never credit
    // authoritative XP/crystals from client-claimed values. There is no server-side
    // RPG completion ledger to validate these claims yet.

    let next_rev: i64 = sqlx::query_scalar(
        r#"
        INSERT INTO rpg_progress (
            user_id, selected_class, difficulty, chapter_index, area_index,
            xp_total, unlocked_skills, completed_quests, defeated_bosses, best_wpm, best_accuracy
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
        ON CONFLICT (user_id) DO UPDATE
        SET selected_class = EXCLUDED.selected_class,
            difficulty = EXCLUDED.difficulty,
            chapter_index = EXCLUDED.chapter_index,
            area_index = EXCLUDED.area_index,
            xp_total = GREATEST(rpg_progress.xp_total, EXCLUDED.xp_total),
            unlocked_skills = EXCLUDED.unlocked_skills,
            completed_quests = EXCLUDED.completed_quests,
            defeated_bosses = EXCLUDED.defeated_bosses,
            best_wpm = GREATEST(rpg_progress.best_wpm, EXCLUDED.best_wpm),
            best_accuracy = GREATEST(rpg_progress.best_accuracy, EXCLUDED.best_accuracy),
            revision = rpg_progress.revision + 1,
            updated_at = NOW()
        RETURNING revision
        "#,
    )
    .bind(auth.user_id)
    .bind(&body.selected_class)
    .bind(&body.difficulty)
    .bind(body.chapter_index)
    .bind(body.area_index)
    .bind(body.xp_total)
    .bind(&body.unlocked_skills)
    .bind(&body.completed_quests)
    .bind(&body.defeated_bosses)
    .bind(body.best_wpm)
    .bind(body.best_accuracy)
    .fetch_one(&mut *tx)
    .await?;

    let dto = RpgProgressDto {
        selected_class: body.selected_class,
        difficulty: body.difficulty,
        chapter_index: body.chapter_index,
        area_index: body.area_index,
        xp_total: body.xp_total,
        unlocked_skills: body.unlocked_skills,
        completed_quests: body.completed_quests,
        defeated_bosses: body.defeated_bosses,
        best_wpm: body.best_wpm,
        best_accuracy: body.best_accuracy,
        revision: next_rev,
    };

    save_idempotent_response(
        &mut tx,
        auth.user_id,
        endpoint,
        &key_hash,
        StatusCode::OK,
        &dto,
    )
    .await?;
    tx.commit().await?;

    Ok(json_with_status(StatusCode::OK, dto))
}

pub async fn record_game_session(
    State(state): State<AppState>,
    headers: HeaderMap,
    auth: AuthUser,
    Json(body): Json<GameSessionRequest>,
) -> Result<(StatusCode, Json<GameSessionResponse>), AppError> {
    verify_csrf(&headers, &auth, &state.config.allowed_origins)?;
    enforce_rate_limit(&state, "games", &auth.user_id.to_string(), 30, 60).await?;
    let key_hash = extract_idempotency_key_hash(&headers)?;

    if !matches!(body.game_key.as_str(), "nursery" | "rpg" | "garden") {
        return Err(AppError::BadRequest("Identificador de jogo inválido."));
    }
    if !matches!(body.outcome.as_str(), "victory" | "gameover") {
        return Err(AppError::BadRequest("Resultado de partida inválido."));
    }
    if body.stage_or_chapter_id.trim().is_empty()
        || body.stage_or_chapter_id.len() > 64
        || !(0..=300).contains(&body.wpm)
        || !(0..=100).contains(&body.accuracy)
        || body.errors < 0
        || body.score < 0
    {
        return Err(AppError::BadRequest("Métricas de sessão inválidas."));
    }

    let endpoint = "/games/sessions";
    let mut tx = state.db.begin().await?;
    if let Some((status, cached)) = lookup_idempotent_response::<GameSessionResponse>(
        &mut tx,
        auth.user_id,
        endpoint,
        &key_hash,
    )
    .await?
    {
        tx.commit().await?;
        return Ok(json_with_status(status, cached));
    }

    settle_energy_in_tx(&mut tx, auth.user_id).await?;
    let current_rev: i64 =
        sqlx::query_scalar("SELECT revision FROM player_economy WHERE user_id = $1 FOR UPDATE")
            .bind(auth.user_id)
            .fetch_one(&mut *tx)
            .await?;

    if current_rev != body.expected_revision {
        return Err(AppError::Conflict);
    }

    let (base_xp, base_crystals) = if body.outcome == "victory" && body.game_key == "nursery" {
        (65, 16)
    } else if body.outcome == "victory" && body.game_key == "garden" {
        (45, 12)
    } else {
        (0, 0)
    };

    let (granted_xp, granted_crystals) = if base_xp > 0 || base_crystals > 0 {
        apply_validated_reward_in_tx(&mut tx, auth.user_id, base_xp, base_crystals).await?
    } else {
        sqlx::query(
            "UPDATE player_economy SET revision = revision + 1, updated_at = NOW() WHERE user_id = $1",
        )
        .bind(auth.user_id)
        .execute(&mut *tx)
        .await?;
        (0, 0)
    };

    let id: Uuid = sqlx::query_scalar(
        r#"
        INSERT INTO game_session_metrics (
            user_id, game_key, stage_or_chapter_id, difficulty, outcome,
            score, wpm, accuracy, errors, granted_xp, granted_crystals
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
        RETURNING id
        "#,
    )
    .bind(auth.user_id)
    .bind(&body.game_key)
    .bind(&body.stage_or_chapter_id)
    .bind(&body.difficulty)
    .bind(&body.outcome)
    .bind(body.score)
    .bind(body.wpm)
    .bind(body.accuracy)
    .bind(body.errors)
    .bind(granted_xp)
    .bind(granted_crystals)
    .fetch_one(&mut *tx)
    .await?;

    let economy = load_economy_snapshot(&mut tx, auth.user_id).await?;
    let response = GameSessionResponse {
        id,
        game_key: body.game_key,
        outcome: body.outcome,
        granted_xp,
        granted_crystals,
        economy,
    };

    save_idempotent_response(
        &mut tx,
        auth.user_id,
        endpoint,
        &key_hash,
        StatusCode::CREATED,
        &response,
    )
    .await?;
    tx.commit().await?;

    Ok(json_with_status(StatusCode::CREATED, response))
}
