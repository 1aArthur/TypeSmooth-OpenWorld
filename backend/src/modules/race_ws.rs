use axum::{
    extract::{
        ws::{Message, WebSocket, WebSocketUpgrade},
        Path, Query, State,
    },
    http::{HeaderMap, StatusCode},
    response::Response,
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
    state::{AppState, EphemeralBroadcastEvent},
};

#[derive(Deserialize)]
pub struct RaceRoomQuery {
    pub room_type: Option<String>,
    pub participants: Option<String>,
    pub slot: Option<i32>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct SubmitRankingRequest {
    pub map_id: String,
    pub wpm: i32,
    pub duration_ms: i32,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RankingEntry {
    pub id: Uuid,
    pub map_id: String,
    pub display_name: String,
    pub wpm: i32,
    pub duration_ms: i32,
    pub rank_position: i32,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct IncomingWsChat {
    text: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OutgoingRaceChatPayload {
    pub id: String,
    pub room_id: String,
    pub slot_number: i32,
    pub sender_display: String,
    pub redacted: bool,
    pub text: Option<String>,
    pub sender_id: Option<Uuid>,
    pub sender_pseudonym: Option<String>,
    pub sent_at_ms: i64,
}

/// Redação autoritativa no servidor: mensagens de adultos para menores saem apenas como `Jogador #N`,
/// sem texto, sem `sender_id` e sem pseudônimo real.
pub fn redact_event_for_recipient(
    ev: &EphemeralBroadcastEvent,
    recipient_age_tier: &str,
) -> OutgoingRaceChatPayload {
    if recipient_age_tier == "under18" && ev.sender_age_tier == "adult" {
        OutgoingRaceChatPayload {
            id: ev.id.clone(),
            room_id: ev.room_id.clone(),
            slot_number: ev.slot_number,
            sender_display: format!("Jogador #{}", ev.slot_number),
            redacted: true,
            text: None,
            sender_id: None,
            sender_pseudonym: None,
            sent_at_ms: ev.sent_at_ms,
        }
    } else {
        OutgoingRaceChatPayload {
            id: ev.id.clone(),
            room_id: ev.room_id.clone(),
            slot_number: ev.slot_number,
            sender_display: ev.sender_pseudonym.clone(),
            redacted: false,
            text: Some(ev.text.clone()),
            sender_id: Some(ev.sender_id),
            sender_pseudonym: Some(ev.sender_pseudonym.clone()),
            sent_at_ms: ev.sent_at_ms,
        }
    }
}

pub async fn check_room_access(
    state: &AppState,
    auth: &AuthUser,
    room_type: &str,
    participant_ids: &[Uuid],
) -> Result<(), AppError> {
    if room_type == "public" {
        if auth.age_tier == "under18" {
            return Err(AppError::Forbidden(
                "Contas declaradas como menores de 18 anos só podem entrar em salas privadas entre amizades aceitas.",
            ));
        }
        return Ok(());
    }

    if room_type != "private" {
        return Err(AppError::BadRequest("Tipo de sala inválido."));
    }

    for &peer_id in participant_ids {
        if peer_id == auth.user_id {
            continue;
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
        .bind(peer_id)
        .fetch_one(&state.db)
        .await?;

        if blocked {
            return Err(AppError::Forbidden(
                "Entrada impedida devido a bloqueio ativo entre participantes.",
            ));
        }

        let is_accepted_friend: bool = sqlx::query_scalar(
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
        .bind(auth.user_id)
        .bind(peer_id)
        .fetch_one(&state.db)
        .await?;

        if !is_accepted_friend {
            return Err(AppError::Forbidden(
                "Sala privada exige amizade mútua aceita entre todos os participantes.",
            ));
        }
    }

    Ok(())
}

pub async fn get_map_rankings(
    State(state): State<AppState>,
    Path(map_id): Path<String>,
) -> Result<Json<Vec<RankingEntry>>, AppError> {
    let rows = sqlx::query_as::<_, (Uuid, String, String, i32, i32, i32)>(
        r#"
        SELECT r.id, r.map_id, u.display_name, r.wpm, r.duration_ms, r.rank_position
        FROM race_rankings r
        JOIN users u ON u.id = r.user_id
        WHERE r.map_id = $1
        ORDER BY r.duration_ms ASC, r.wpm DESC
        LIMIT 25
        "#,
    )
    .bind(&map_id)
    .fetch_all(&state.db)
    .await?;

    Ok(Json(
        rows.into_iter()
            .map(|r| RankingEntry {
                id: r.0,
                map_id: r.1,
                display_name: r.2,
                wpm: r.3,
                duration_ms: r.4,
                rank_position: r.5,
            })
            .collect(),
    ))
}

pub async fn submit_race_ranking(
    State(state): State<AppState>,
    headers: HeaderMap,
    auth: AuthUser,
    Json(body): Json<SubmitRankingRequest>,
) -> Result<(StatusCode, Json<RankingEntry>), AppError> {
    verify_csrf(&headers, &auth, &state.config.allowed_origins)?;
    enforce_rate_limit(&state, "race_rank", &auth.user_id.to_string(), 20, 60).await?;
    let key_hash = extract_idempotency_key_hash(&headers)?;

    if !matches!(
        body.map_id.as_str(),
        "mapa-1-orla" | "mapa-2-serra" | "mapa-3-dunas" | "mapa-4-estacao" | "mapa-5-observatorio"
    ) {
        return Err(AppError::BadRequest("Mapa de corrida inválido."));
    }
    if !(1..=300).contains(&body.wpm) || !(1000..=1_800_000).contains(&body.duration_ms) {
        return Err(AppError::BadRequest("Tempo ou WPM fora da faixa válida."));
    }

    let mut tx = state.db.begin().await?;
    if let Some((status, cached)) = lookup_idempotent_response::<RankingEntry>(
        &mut tx,
        auth.user_id,
        "/race/rankings",
        &key_hash,
    )
    .await?
    {
        tx.commit().await?;
        return Ok(json_with_status(status, cached));
    }

    let better_count: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM race_rankings WHERE map_id = $1 AND duration_ms < $2",
    )
    .bind(&body.map_id)
    .bind(body.duration_ms)
    .fetch_one(&mut **tx)
    .await?;

    let rank_position = (better_count + 1) as i32;
    let id: Uuid = sqlx::query_scalar(
        r#"
        INSERT INTO race_rankings (map_id, user_id, wpm, duration_ms, rank_position)
        VALUES ($1, $2, $3, $4, $5)
        RETURNING id
        "#,
    )
    .bind(&body.map_id)
    .bind(auth.user_id)
    .bind(body.wpm)
    .bind(body.duration_ms)
    .bind(rank_position)
    .fetch_one(&mut **tx)
    .await?;

    let entry = RankingEntry {
        id,
        map_id: body.map_id,
        display_name: auth.display_name,
        wpm: body.wpm,
        duration_ms: body.duration_ms,
        rank_position,
    };

    save_idempotent_response(
        &mut tx,
        auth.user_id,
        "/race/rankings",
        &key_hash,
        StatusCode::CREATED,
        &entry,
    )
    .await?;
    tx.commit().await?;

    Ok(json_with_status(StatusCode::CREATED, entry))
}

pub async fn race_room_ws(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(room_id): Path<String>,
    Query(query): Query<RaceRoomQuery>,
    ws: WebSocketUpgrade,
) -> Result<Response, AppError> {
    let room_type = query.room_type.as_deref().unwrap_or("private");
    let participant_ids: Vec<Uuid> = query
        .participants
        .as_deref()
        .unwrap_or("")
        .split(',')
        .filter_map(|s| Uuid::parse_str(s.trim()).ok())
        .collect();

    check_room_access(&state, &auth, room_type, &participant_ids).await?;
    let slot_number = query.slot.unwrap_or(1).clamp(1, 8);

    Ok(ws.on_upgrade(move |socket| {
        handle_race_socket(socket, state, auth, room_id, slot_number)
    }))
}

async fn handle_race_socket(
    mut socket: WebSocket,
    state: AppState,
    auth: AuthUser,
    room_id: String,
    slot_number: i32,
) {
    let room_tx = state.get_or_create_room_channel(&room_id).await;
    let mut room_rx = room_tx.subscribe();
    let mut revoke_rx = state.revoke_tx.subscribe();

    loop {
        tokio::select! {
            incoming = socket.recv() => {
                match incoming {
                    Some(Ok(Message::Text(raw_text))) => {
                        if let Ok(parsed) = serde_json::from_str::<IncomingWsChat>(&raw_text) {
                            let clean = parsed.text.trim();
                            if clean.is_empty() || clean.chars().count() > 160 {
                                continue;
                            }
                            if enforce_rate_limit(&state, "race_ws", &auth.user_id.to_string(), 15, 30).await.is_err() {
                                continue;
                            }
                            let ev = EphemeralBroadcastEvent {
                                id: Uuid::new_v4().to_string(),
                                room_id: room_id.clone(),
                                sender_id: auth.user_id,
                                sender_pseudonym: auth.display_name.clone(),
                                sender_age_tier: auth.age_tier.clone(),
                                slot_number,
                                text: clean.to_string(),
                                sent_at_ms: Utc::now().timestamp_millis(),
                            };
                            // Apenas fan-out efêmero em memória — nunca gravar texto de chat
                            let _ = room_tx.send(ev);
                        }
                    }
                    Some(Ok(Message::Close(_))) | None => break,
                    _ => {}
                }
            }
            broadcast = room_rx.recv() => {
                if let Ok(ev) = broadcast {
                    let payload = redact_event_for_recipient(&ev, &auth.age_tier);
                    if let Ok(json) = serde_json::to_string(&payload) {
                        if socket.send(Message::Text(json.into())).await.is_err() {
                            break;
                        }
                    }
                }
            }
            revoked = revoke_rx.recv() => {
                if let Ok((a, b)) = revoked {
                    if a == auth.user_id || b == auth.user_id {
                        let _ = socket.close().await;
                        break;
                    }
                }
            }
        }
    }
}
