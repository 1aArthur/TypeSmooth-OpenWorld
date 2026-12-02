use axum::{
    extract::State,
    http::{HeaderMap, StatusCode},
    Json,
};
use chrono::{DateTime, Duration, Utc};
use serde::{Deserialize, Serialize};
use sqlx::{Postgres, Transaction};
use uuid::Uuid;

use crate::{
    error::AppError,
    modules::security::{
        enforce_rate_limit, extract_idempotency_key_hash, json_with_status,
        lookup_idempotent_response, save_idempotent_response, verify_csrf, AuthUser,
    },
    state::AppState,
};

pub const MAX_ENERGY: i32 = 20;
pub const ENERGY_REGEN_SECONDS: i64 = 3600;
pub const MANUAL_BOOST_DURATION_SECONDS: i64 = 1800;
pub const MANUAL_BOOST_TICK_SECONDS: i64 = 720;
pub const MANUAL_BOOST_MAX_GAIN: i32 = 2;

const APPROVED_XP_MULTIPLIERS: &[f64] = &[1.05, 1.10, 1.15, 1.20];
const APPROVED_CRYSTAL_MULTIPLIERS: &[f64] = &[1.05, 1.10, 1.15, 1.20, 1.25];

#[cfg(test)]
mod booster_multiplier_tests {
    use super::{APPROVED_CRYSTAL_MULTIPLIERS, APPROVED_XP_MULTIPLIERS};

    #[test]
    fn only_explicitly_approved_factors_are_allowlisted() {
        assert_eq!(APPROVED_XP_MULTIPLIERS, &[1.05, 1.10, 1.15, 1.20]);
        assert_eq!(
            APPROVED_CRYSTAL_MULTIPLIERS,
            &[1.05, 1.10, 1.15, 1.20, 1.25]
        );

        for unapproved in [1.0, 1.5, 2.0, 3.0] {
            assert!(!APPROVED_XP_MULTIPLIERS.contains(&unapproved));
            assert!(!APPROVED_CRYSTAL_MULTIPLIERS.contains(&unapproved));
        }
        assert!(!APPROVED_XP_MULTIPLIERS.contains(&1.25));
        assert!(APPROVED_CRYSTAL_MULTIPLIERS.contains(&1.25));
    }
}

#[derive(Clone, Copy)]
pub struct CatalogItem {
    pub id: &'static str,
    pub slot: &'static str,
    pub cost_crystals: i64,
}

pub const COSMETIC_CATALOG: &[CatalogItem] = &[
    CatalogItem { id: "chassis-brisa", slot: "chassis", cost_crystals: 0 },
    CatalogItem { id: "chassis-cometa", slot: "chassis", cost_crystals: 120 },
    CatalogItem { id: "chassis-titaneo", slot: "chassis", cost_crystals: 240 },
    CatalogItem { id: "paint-cobalto", slot: "paint", cost_crystals: 0 },
    CatalogItem { id: "paint-ambar", slot: "paint", cost_crystals: 80 },
    CatalogItem { id: "paint-esmeralda", slot: "paint", cost_crystals: 110 },
    CatalogItem { id: "wheels-padrao", slot: "wheels", cost_crystals: 0 },
    CatalogItem { id: "wheels-turbina", slot: "wheels", cost_crystals: 95 },
    CatalogItem { id: "wheels-runa", slot: "wheels", cost_crystals: 160 },
];

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EquippedCosmetics {
    pub chassis_id: String,
    pub paint_id: String,
    pub wheels_id: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EconomySnapshot {
    pub crystals: i64,
    pub xp: i64,
    pub energy: i32,
    pub max_energy: i32,
    pub manual_boost_active_until_ms: Option<i64>,
    pub manual_boost_generated_count: i32,
    pub owned_cosmetic_ids: Vec<String>,
    pub equipped_cosmetics: EquippedCosmetics,
    pub revision: i64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct BoostRequest {
    pub expected_revision: i64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PurchaseRequest {
    pub item_id: String,
    pub expected_revision: i64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct EquipRequest {
    pub item_id: String,
    pub expected_revision: i64,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GardenSessionAck {
    pub energy_debited: i32,
    pub economy: EconomySnapshot,
}

pub async fn settle_energy_in_tx(
    tx: &mut Transaction<'_, Postgres>,
    user_id: Uuid,
) -> Result<(), AppError> {
    let row = sqlx::query_as::<_, (i32, DateTime<Utc>, Option<DateTime<Utc>>, i32, Option<DateTime<Utc>>)>(
        r#"
        SELECT energy, last_energy_regen_at, manual_boost_active_until,
               manual_boost_generated_count, manual_boost_last_tick_at
        FROM player_economy
        WHERE user_id = $1
        FOR UPDATE
        "#,
    )
    .bind(user_id)
    .fetch_one(&mut **tx)
    .await?;

    let (mut energy, mut last_regen, mut boost_until, mut boost_count, mut boost_last_tick) = row;
    let now = Utc::now();

    // 1. Regeneração passiva: 1 energia por hora até o teto 20
    if energy < MAX_ENERGY {
        let elapsed_secs = (now - last_regen).num_seconds().max(0);
        let passive_ticks = (elapsed_secs / ENERGY_REGEN_SECONDS) as i32;
        if passive_ticks > 0 {
            energy = (energy + passive_ticks).min(MAX_ENERGY);
            last_regen = if energy >= MAX_ENERGY {
                now
            } else {
                last_regen + Duration::seconds(passive_ticks as i64 * ENERGY_REGEN_SECONDS)
            };
        }
    } else {
        last_regen = now;
    }

    // 2. Boost manual 5×: dura 30m, gera 1 energia a cada 12m, no máximo +2, sem exceder 20
    if let (Some(until), Some(last_tick)) = (boost_until, boost_last_tick) {
        let effective_now = if now < until { now } else { until };
        if energy < MAX_ENERGY && boost_count < MANUAL_BOOST_MAX_GAIN && effective_now > last_tick {
            let tick_elapsed = (effective_now - last_tick).num_seconds().max(0);
            let available_slots = MANUAL_BOOST_MAX_GAIN - boost_count;
            let raw_ticks = (tick_elapsed / MANUAL_BOOST_TICK_SECONDS) as i32;
            let ticks_to_grant = raw_ticks.min(available_slots).min(MAX_ENERGY - energy);
            if ticks_to_grant > 0 {
                energy += ticks_to_grant;
                boost_count += ticks_to_grant;
                boost_last_tick = Some(
                    last_tick + Duration::seconds(ticks_to_grant as i64 * MANUAL_BOOST_TICK_SECONDS),
                );
            }
        }
        if now >= until {
            boost_until = None;
            boost_count = 0;
            boost_last_tick = None;
        }
    }

    sqlx::query(
        r#"
        UPDATE player_economy
        SET energy = $2,
            last_energy_regen_at = $3,
            manual_boost_active_until = $4,
            manual_boost_generated_count = $5,
            manual_boost_last_tick_at = $6,
            updated_at = NOW()
        WHERE user_id = $1
        "#,
    )
    .bind(user_id)
    .bind(energy)
    .bind(last_regen)
    .bind(boost_until)
    .bind(boost_count)
    .bind(boost_last_tick)
    .execute(&mut **tx)
    .await?;

    Ok(())
}

pub async fn load_economy_snapshot(
    tx: &mut Transaction<'_, Postgres>,
    user_id: Uuid,
) -> Result<EconomySnapshot, AppError> {
    let row = sqlx::query_as::<
        _,
        (
            i64,
            i64,
            i32,
            Option<DateTime<Utc>>,
            i32,
            String,
            String,
            String,
            i64,
        ),
    >(
        r#"
        SELECT crystals, xp, energy, manual_boost_active_until, manual_boost_generated_count,
               equipped_chassis, equipped_paint, equipped_wheels, revision
        FROM player_economy
        WHERE user_id = $1
        "#,
    )
    .bind(user_id)
    .fetch_one(&mut **tx)
    .await?;

    let owned = sqlx::query_scalar::<_, String>(
        "SELECT cosmetic_id FROM owned_cosmetics WHERE user_id = $1 ORDER BY cosmetic_id ASC",
    )
    .bind(user_id)
    .fetch_all(&mut **tx)
    .await?;

    Ok(EconomySnapshot {
        crystals: row.0,
        xp: row.1,
        energy: row.2,
        max_energy: MAX_ENERGY,
        manual_boost_active_until_ms: row.3.map(|dt| dt.timestamp_millis()),
        manual_boost_generated_count: row.4,
        owned_cosmetic_ids: owned,
        equipped_cosmetics: EquippedCosmetics {
            chassis_id: row.5,
            paint_id: row.6,
            wheels_id: row.7,
        },
        revision: row.8,
    })
}

/// Aplica ganho positivo validado consumindo no máximo o multiplicador da cabeça da fila FIFO.
pub async fn apply_validated_reward_in_tx(
    tx: &mut Transaction<'_, Postgres>,
    user_id: Uuid,
    base_xp: i64,
    base_crystals: i64,
) -> Result<(i64, i64), AppError> {
    let mut granted_xp = 0i64;
    if base_xp > 0 {
        let head = sqlx::query_as::<_, (Uuid, f64, i32)>(
            r#"
            SELECT id, multiplier, remaining_seconds
            FROM booster_queue
            WHERE user_id = $1 AND kind = 'xp' AND remaining_seconds > 0
              AND multiplier = ANY($2)
            ORDER BY seq_order ASC
            LIMIT 1
            FOR UPDATE
            "#,
        )
        .bind(user_id)
        .bind(APPROVED_XP_MULTIPLIERS.to_vec())
        .fetch_optional(&mut **tx)
        .await?;

        if let Some((booster_id, mult, rem)) = head {
            granted_xp = ((base_xp as f64) * mult).round() as i64;
            let next_rem = (rem - 60).max(0);
            if next_rem == 0 {
                sqlx::query("DELETE FROM booster_queue WHERE id = $1")
                    .bind(booster_id)
                    .execute(&mut **tx)
                    .await?;
            } else {
                sqlx::query("UPDATE booster_queue SET remaining_seconds = $2 WHERE id = $1")
                    .bind(booster_id)
                    .bind(next_rem)
                    .execute(&mut **tx)
                    .await?;
            }
        } else {
            granted_xp = base_xp;
        }
    }

    let mut granted_crystals = 0i64;
    if base_crystals > 0 {
        let head = sqlx::query_as::<_, (Uuid, f64, i32)>(
            r#"
            SELECT id, multiplier, remaining_seconds
            FROM booster_queue
            WHERE user_id = $1 AND kind = 'crystals' AND remaining_seconds > 0
              AND multiplier = ANY($2)
            ORDER BY seq_order ASC
            LIMIT 1
            FOR UPDATE
            "#,
        )
        .bind(user_id)
        .bind(APPROVED_CRYSTAL_MULTIPLIERS.to_vec())
        .fetch_optional(&mut **tx)
        .await?;

        if let Some((booster_id, mult, rem)) = head {
            granted_crystals = ((base_crystals as f64) * mult).round() as i64;
            let next_rem = (rem - 60).max(0);
            if next_rem == 0 {
                sqlx::query("DELETE FROM booster_queue WHERE id = $1")
                    .bind(booster_id)
                    .execute(&mut **tx)
                    .await?;
            } else {
                sqlx::query("UPDATE booster_queue SET remaining_seconds = $2 WHERE id = $1")
                    .bind(booster_id)
                    .bind(next_rem)
                    .execute(&mut **tx)
                    .await?;
            }
        } else {
            granted_crystals = base_crystals;
        }
    }

    sqlx::query(
        r#"
        UPDATE player_economy
        SET xp = xp + $2,
            crystals = crystals + $3,
            revision = revision + 1,
            updated_at = NOW()
        WHERE user_id = $1
        "#,
    )
    .bind(user_id)
    .bind(granted_xp)
    .bind(granted_crystals)
    .execute(&mut **tx)
    .await?;

    Ok((granted_xp, granted_crystals))
}

pub async fn activate_manual_boost(
    State(state): State<AppState>,
    headers: HeaderMap,
    auth: AuthUser,
    Json(body): Json<BoostRequest>,
) -> Result<(StatusCode, Json<EconomySnapshot>), AppError> {
    verify_csrf(&headers, &auth, &state.config.allowed_origins)?;
    enforce_rate_limit(&state, "boost", &auth.user_id.to_string(), 15, 60).await?;
    let key_hash = extract_idempotency_key_hash(&headers)?;

    let mut tx = state.db.begin().await?;
    if let Some((status, cached)) =
        lookup_idempotent_response::<EconomySnapshot>(&mut tx, auth.user_id, "/economy/boost", &key_hash)
            .await?
    {
        tx.commit().await?;
        return Ok(json_with_status(status, cached));
    }

    settle_energy_in_tx(&mut tx, auth.user_id).await?;

    let row = sqlx::query_as::<_, (i32, Option<DateTime<Utc>>, i64)>(
        r#"
        SELECT energy, manual_boost_active_until, revision
        FROM player_economy
        WHERE user_id = $1
        FOR UPDATE
        "#,
    )
    .bind(auth.user_id)
    .fetch_one(&mut *tx)
    .await?;

    if row.2 != body.expected_revision {
        return Err(AppError::Conflict);
    }
    if row.0 >= MAX_ENERGY {
        return Err(AppError::BadRequest(
            "Energia já está no máximo (20/20); boost não pode estender quando cheio.",
        ));
    }
    let now = Utc::now();
    if row.1.is_some_and(|until| until > now) {
        return Err(AppError::BadRequest(
            "Boost manual 5× já está ativo; não acumula.",
        ));
    }

    let until = now + Duration::seconds(MANUAL_BOOST_DURATION_SECONDS);
    sqlx::query(
        r#"
        UPDATE player_economy
        SET manual_boost_active_until = $2,
            manual_boost_generated_count = 0,
            manual_boost_last_tick_at = $3,
            revision = revision + 1,
            updated_at = NOW()
        WHERE user_id = $1
        "#,
    )
    .bind(auth.user_id)
    .bind(until)
    .bind(now)
    .execute(&mut *tx)
    .await?;

    let snapshot = load_economy_snapshot(&mut tx, auth.user_id).await?;
    save_idempotent_response(
        &mut tx,
        auth.user_id,
        "/economy/boost",
        &key_hash,
        StatusCode::OK,
        &snapshot,
    )
    .await?;
    tx.commit().await?;

    Ok(json_with_status(StatusCode::OK, snapshot))
}

pub async fn purchase_cosmetic(
    State(state): State<AppState>,
    headers: HeaderMap,
    auth: AuthUser,
    Json(body): Json<PurchaseRequest>,
) -> Result<(StatusCode, Json<EconomySnapshot>), AppError> {
    verify_csrf(&headers, &auth, &state.config.allowed_origins)?;
    enforce_rate_limit(&state, "purchase", &auth.user_id.to_string(), 20, 60).await?;
    let key_hash = extract_idempotency_key_hash(&headers)?;

    if auth.age_tier == "under18" {
        return Err(AppError::Forbidden(
            "Compras com cristais estão desabilitadas para contas declaradas como menores de 18 anos.",
        ));
    }

    let item = COSMETIC_CATALOG
        .iter()
        .find(|c| c.id == body.item_id)
        .ok_or(AppError::BadRequest("Item cosmético inexistente no catálogo oficial."))?;

    let mut tx = state.db.begin().await?;
    if let Some((status, cached)) = lookup_idempotent_response::<EconomySnapshot>(
        &mut tx,
        auth.user_id,
        "/economy/purchase",
        &key_hash,
    )
    .await?
    {
        tx.commit().await?;
        return Ok(json_with_status(status, cached));
    }

    settle_energy_in_tx(&mut tx, auth.user_id).await?;

    let row = sqlx::query_as::<_, (i64, i64)>(
        "SELECT crystals, revision FROM player_economy WHERE user_id = $1 FOR UPDATE",
    )
    .bind(auth.user_id)
    .fetch_one(&mut *tx)
    .await?;

    if row.1 != body.expected_revision {
        return Err(AppError::Conflict);
    }

    let already_owned: Option<String> = sqlx::query_scalar(
        "SELECT cosmetic_id FROM owned_cosmetics WHERE user_id = $1 AND cosmetic_id = $2",
    )
    .bind(auth.user_id)
    .bind(item.id)
    .fetch_optional(&mut *tx)
    .await?;

    if already_owned.is_some() {
        return Err(AppError::BadRequest("Cosmético já adquirido."));
    }
    if row.0 < item.cost_crystals {
        return Err(AppError::BadRequest("Cristais insuficientes."));
    }

    sqlx::query("INSERT INTO owned_cosmetics (user_id, cosmetic_id) VALUES ($1, $2)")
        .bind(auth.user_id)
        .bind(item.id)
        .execute(&mut *tx)
        .await?;

    let equip_col = match item.slot {
        "chassis" => "equipped_chassis",
        "paint" => "equipped_paint",
        _ => "equipped_wheels",
    };

    let sql = format!(
        "UPDATE player_economy SET crystals = crystals - $2, {equip_col} = $3, revision = revision + 1, updated_at = NOW() WHERE user_id = $1"
    );
    sqlx::query(&sql)
        .bind(auth.user_id)
        .bind(item.cost_crystals)
        .bind(item.id)
        .execute(&mut *tx)
        .await?;

    let snapshot = load_economy_snapshot(&mut tx, auth.user_id).await?;
    save_idempotent_response(
        &mut tx,
        auth.user_id,
        "/economy/purchase",
        &key_hash,
        StatusCode::OK,
        &snapshot,
    )
    .await?;
    tx.commit().await?;

    Ok(json_with_status(StatusCode::OK, snapshot))
}

pub async fn equip_cosmetic(
    State(state): State<AppState>,
    headers: HeaderMap,
    auth: AuthUser,
    Json(body): Json<EquipRequest>,
) -> Result<(StatusCode, Json<EconomySnapshot>), AppError> {
    verify_csrf(&headers, &auth, &state.config.allowed_origins)?;
    let key_hash = extract_idempotency_key_hash(&headers)?;

    let item = COSMETIC_CATALOG
        .iter()
        .find(|c| c.id == body.item_id)
        .ok_or(AppError::BadRequest("Cosmético desconhecido."))?;

    let mut tx = state.db.begin().await?;
    if let Some((status, cached)) =
        lookup_idempotent_response::<EconomySnapshot>(&mut tx, auth.user_id, "/economy/equip", &key_hash)
            .await?
    {
        tx.commit().await?;
        return Ok(json_with_status(status, cached));
    }

    let rev: i64 = sqlx::query_scalar(
        "SELECT revision FROM player_economy WHERE user_id = $1 FOR UPDATE",
    )
    .bind(auth.user_id)
    .fetch_one(&mut *tx)
    .await?;

    if rev != body.expected_revision {
        return Err(AppError::Conflict);
    }

    let owned: Option<String> = sqlx::query_scalar(
        "SELECT cosmetic_id FROM owned_cosmetics WHERE user_id = $1 AND cosmetic_id = $2",
    )
    .bind(auth.user_id)
    .bind(item.id)
    .fetch_optional(&mut *tx)
    .await?;

    if owned.is_none() {
        return Err(AppError::Forbidden("Você não possui este cosmético."));
    }

    let equip_col = match item.slot {
        "chassis" => "equipped_chassis",
        "paint" => "equipped_paint",
        _ => "equipped_wheels",
    };
    let sql = format!(
        "UPDATE player_economy SET {equip_col} = $2, revision = revision + 1, updated_at = NOW() WHERE user_id = $1"
    );
    sqlx::query(&sql)
        .bind(auth.user_id)
        .bind(item.id)
        .execute(&mut *tx)
        .await?;

    let snapshot = load_economy_snapshot(&mut tx, auth.user_id).await?;
    save_idempotent_response(
        &mut tx,
        auth.user_id,
        "/economy/equip",
        &key_hash,
        StatusCode::OK,
        &snapshot,
    )
    .await?;
    tx.commit().await?;

    Ok(json_with_status(StatusCode::OK, snapshot))
}

/// Contrato idempotente do Jardim de Glifos: explicitamente sem débito de energia (0).
pub async fn start_garden_session(
    State(state): State<AppState>,
    headers: HeaderMap,
    auth: AuthUser,
) -> Result<(StatusCode, Json<GardenSessionAck>), AppError> {
    verify_csrf(&headers, &auth, &state.config.allowed_origins)?;
    let key_hash = extract_idempotency_key_hash(&headers)?;

    let mut tx = state.db.begin().await?;
    if let Some((status, cached)) = lookup_idempotent_response::<GardenSessionAck>(
        &mut tx,
        auth.user_id,
        "/garden/sessions",
        &key_hash,
    )
    .await?
    {
        tx.commit().await?;
        return Ok(json_with_status(status, cached));
    }

    settle_energy_in_tx(&mut tx, auth.user_id).await?;
    let economy = load_economy_snapshot(&mut tx, auth.user_id).await?;
    let ack = GardenSessionAck {
        energy_debited: 0,
        economy,
    };

    save_idempotent_response(
        &mut tx,
        auth.user_id,
        "/garden/sessions",
        &key_hash,
        StatusCode::OK,
        &ack,
    )
    .await?;
    tx.commit().await?;

    Ok(json_with_status(StatusCode::OK, ack))
}
