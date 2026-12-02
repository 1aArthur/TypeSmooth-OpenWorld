use chrono::Utc;
use typesmooth_openworld_backend::{
    modules::{
        economy::COSMETIC_CATALOG,
        race_ws::redact_event_for_recipient,
        security::{constant_time_eq, hash_session_token},
    },
    state::EphemeralBroadcastEvent,
};
use uuid::Uuid;

#[test]
fn adult_message_to_under18_is_redacted_server_side() {
    let ev = EphemeralBroadcastEvent {
        id: "msg-1".to_string(),
        room_id: "priv-123".to_string(),
        sender_id: Uuid::new_v4(),
        sender_pseudonym: "AdultoReal".to_string(),
        sender_age_tier: "adult".to_string(),
        slot_number: 2,
        text: "Boa corrida!".to_string(),
        sent_at_ms: Utc::now().timestamp_millis(),
    };

    let for_minor = redact_event_for_recipient(&ev, "under18");
    assert!(for_minor.redacted);
    assert_eq!(for_minor.sender_display, "Jogador #2");
    assert!(for_minor.text.is_none());
    assert!(for_minor.sender_id.is_none());
    assert!(for_minor.sender_pseudonym.is_none());

    let for_adult = redact_event_for_recipient(&ev, "adult");
    assert!(!for_adult.redacted);
    assert_eq!(for_adult.sender_display, "AdultoReal");
    assert_eq!(for_adult.text.as_deref(), Some("Boa corrida!"));
}

#[test]
fn session_token_hashing_is_deterministic_and_constant_time() {
    let secret = "teste-segredo-minimo-32-caracteres-001";
    let h1 = hash_session_token(secret, "raw-session-token").unwrap();
    let h2 = hash_session_token(secret, "raw-session-token").unwrap();
    let h3 = hash_session_token(secret, "other-session-token").unwrap();
    assert!(constant_time_eq(&h1, &h2));
    assert!(!constant_time_eq(&h1, &h3));
}

#[test]
fn catalog_is_deterministic_and_contains_no_random_rewards() {
    assert!(COSMETIC_CATALOG.iter().any(|c| c.id == "chassis-brisa" && c.cost_crystals == 0));
    assert!(COSMETIC_CATALOG.iter().all(|c| !c.id.contains("loot")));
}

#[tokio::test]
#[ignore = "Requer DATABASE_URL, REDIS_URL e ambiente de teste local"]
async fn rpg_progress_claims_do_not_credit_on_distinct_idempotency_keys() {
    use axum::{
        extract::State,
        http::{HeaderMap, HeaderValue, StatusCode},
        Json,
    };
    use std::{collections::HashMap, sync::Arc};
    use tokio::sync::{broadcast, RwLock};
    use typesmooth_openworld_backend::{
        config::AppConfig,
        modules::{
            progress::{upsert_rpg_progress, RpgProgressUpsertRequest},
            security::AuthUser,
        },
        state::AppState,
    };

    let config = Arc::new(AppConfig::from_env().expect("env configurado"));
    let db = sqlx::postgres::PgPoolOptions::new()
        .max_connections(4)
        .connect(&config.database_url)
        .await
        .expect("pg connect");
    sqlx::migrate!("./migrations")
        .run(&db)
        .await
        .expect("migrations");

    let redis_client = redis::Client::open(config.redis_url.as_str()).expect("redis client");
    let redis = redis::aio::ConnectionManager::new(redis_client)
        .await
        .expect("redis connect");
    let (revoke_tx, _) = broadcast::channel(1);
    let state = AppState {
        config: config.clone(),
        db: db.clone(),
        redis,
        http_client: reqwest::Client::new(),
        room_channels: Arc::new(RwLock::new(HashMap::new())),
        revoke_tx,
    };

    let google_sub = format!("rpg-claim-test-{}", Uuid::new_v4());
    let user_id: Uuid = sqlx::query_scalar(
        "INSERT INTO users (google_sub, display_name, age_tier) VALUES ($1, 'RPG Claim Test', 'adult') RETURNING id",
    )
    .bind(google_sub)
    .fetch_one(&db)
    .await
    .expect("insert test user");
    sqlx::query("INSERT INTO player_economy (user_id) VALUES ($1)")
        .bind(user_id)
        .execute(&db)
        .await
        .expect("insert test economy");

    let auth = AuthUser {
        user_id,
        display_name: "RPG Claim Test".to_string(),
        age_tier: "adult".to_string(),
        session_id: Uuid::new_v4(),
        csrf_token: "test-csrf-token".to_string(),
    };

    for (key, expected_revision) in [("claim-attempt-one", 0), ("claim-attempt-two", 1)] {
        let mut headers = HeaderMap::new();
        headers.insert("x-csrf-token", HeaderValue::from_static("test-csrf-token"));
        headers.insert("x-idempotency-key", HeaderValue::from_static(key));

        let (status, _) = upsert_rpg_progress(
            State(state.clone()),
            headers,
            auth.clone(),
            Json(RpgProgressUpsertRequest {
                selected_class: "guerreiro".to_string(),
                difficulty: "aventura".to_string(),
                chapter_index: 0,
                area_index: 0,
                xp_total: 0,
                unlocked_skills: vec![],
                completed_quests: vec![],
                defeated_bosses: vec![],
                best_wpm: 0,
                best_accuracy: 0,
                reward_claim_xp: 150,
                reward_claim_crystals: 40,
                expected_revision,
            }),
        )
        .await
        .expect("progress save");
        assert_eq!(status, StatusCode::OK);

        let balance: (i64, i64) =
            sqlx::query_as("SELECT xp, crystals FROM player_economy WHERE user_id = $1")
                .bind(user_id)
                .fetch_one(&db)
                .await
                .expect("read official economy");
        assert_eq!(balance, (0, 100), "client claims must not grant rewards");
    }

    sqlx::query("DELETE FROM users WHERE id = $1")
        .bind(user_id)
        .execute(&db)
        .await
        .expect("cleanup test user");
}

/// Testes HTTP/SQLx completos contra PostgreSQL e Redis locais.
/// Execute com: `DATABASE_URL=... REDIS_URL=... cargo test -- --ignored`
#[tokio::test]
#[ignore = "Requer DATABASE_URL e REDIS_URL ativos em execução local"]
async fn http_security_privacy_idempotency_integration() {
    use axum::{body::Body, http::{Request, StatusCode}};
    use http_body_util::BodyExt;
    use std::{collections::HashMap, sync::Arc};
    use tokio::sync::{broadcast, RwLock};
    use tower::ServiceExt;
    use typesmooth_openworld_backend::{build_router, config::AppConfig, state::AppState};

    let config = Arc::new(AppConfig::from_env().expect("env configurado"));
    let db = sqlx::postgres::PgPoolOptions::new()
        .max_connections(4)
        .connect(&config.database_url)
        .await
        .expect("pg connect");
    sqlx::migrate!("./migrations").run(&db).await.expect("migrations");

    let redis_client = redis::Client::open(config.redis_url.as_str()).expect("redis client");
    let redis = redis::aio::ConnectionManager::new(redis_client)
        .await
        .expect("redis connect");
    let (revoke_tx, _) = broadcast::channel(16);

    let app = build_router(AppState {
        config,
        db,
        redis,
        http_client: reqwest::Client::new(),
        room_channels: Arc::new(RwLock::new(HashMap::new())),
        revoke_tx,
    });

    // 1. Sem cookie de sessão -> 401 sem vazar stack trace
    let res = app
        .clone()
        .oneshot(Request::builder().uri("/api/auth/session").body(Body::empty()).unwrap())
        .await
        .unwrap();
    assert_eq!(res.status(), StatusCode::UNAUTHORIZED);
    let bytes = res.into_body().collect().await.unwrap().to_bytes();
    let body_str = String::from_utf8_lossy(&bytes);
    assert!(!body_str.contains("sqlx"));
    assert!(!body_str.contains("password"));

    // 2. Health check OK quando Postgres + Redis ativos
    let health = app
        .oneshot(Request::builder().uri("/api/health").body(Body::empty()).unwrap())
        .await
        .unwrap();
    assert_eq!(health.status(), StatusCode::OK);
}
