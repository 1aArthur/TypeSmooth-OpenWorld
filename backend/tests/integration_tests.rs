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
    assert!(COSMETIC_CATALOG
        .iter()
        .any(|c| c.id == "chassis-brisa" && c.cost_crystals == 0));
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
    let (social_revoke_tx, _) = broadcast::channel(16);
    let state = AppState {
        config: config.clone(),
        db: db.clone(),
        redis,
        http_client: reqwest::Client::new(),
        room_channels: Arc::new(RwLock::new(HashMap::new())),
        revoke_tx,
        emoji_channels: Arc::new(RwLock::new(HashMap::new())),
        social_revoke_tx,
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
    use axum::{
        body::Body,
        http::{Request, StatusCode},
    };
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
    sqlx::migrate!("./migrations")
        .run(&db)
        .await
        .expect("migrations");

    let redis_client = redis::Client::open(config.redis_url.as_str()).expect("redis client");
    let redis = redis::aio::ConnectionManager::new(redis_client)
        .await
        .expect("redis connect");
    let (revoke_tx, _) = broadcast::channel(16);
    let (social_revoke_tx, _) = broadcast::channel(16);

    let app = build_router(AppState {
        config,
        db,
        redis,
        http_client: reqwest::Client::new(),
        room_channels: Arc::new(RwLock::new(HashMap::new())),
        revoke_tx,
        emoji_channels: Arc::new(RwLock::new(HashMap::new())),
        social_revoke_tx,
    });

    // 1. Sem cookie de sessão -> 401 sem vazar stack trace
    let res = app
        .clone()
        .oneshot(
            Request::builder()
                .uri("/api/auth/session")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(res.status(), StatusCode::UNAUTHORIZED);
    let bytes = res.into_body().collect().await.unwrap().to_bytes();
    let body_str = String::from_utf8_lossy(&bytes);
    assert!(!body_str.contains("sqlx"));
    assert!(!body_str.contains("password"));

    // 2. Health check OK quando Postgres + Redis ativos
    let health = app
        .oneshot(
            Request::builder()
                .uri("/api/health")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(health.status(), StatusCode::OK);
}

/// Verifica contratos sociais no PostgreSQL/Redis descartáveis, sem fixtures de contas reais.
#[tokio::test]
#[ignore = "Requer DATABASE_URL e REDIS_URL de teste isolados"]
async fn social_contracts_and_emoji_chat_integration() {
    use axum::{
        extract::{Path, Query, State},
        http::{HeaderMap, HeaderValue, StatusCode},
        Json,
    };
    use std::{collections::HashMap, sync::Arc};
    use tokio::sync::{broadcast, RwLock};
    use typesmooth_openworld_backend::{
        config::AppConfig,
        modules::{
            security::AuthUser,
            social_graph::{
                block_user, create_friend_request, follow_user, list_blocks, list_relationships,
                run_social_emoji_pubsub, search_users, send_emoji_chat, unblock_user, BlockRequest,
                BlocksQuery, EmojiChatRequest, PeerRequest, RelationshipsQuery, SearchUsersQuery,
                SOCIAL_EMOJI_PUBSUB_CHANNEL,
            },
        },
        state::AppState,
    };

    fn headers(csrf: &str, key: &str) -> HeaderMap {
        let mut headers = HeaderMap::new();
        headers.insert("x-csrf-token", HeaderValue::from_str(csrf).unwrap());
        headers.insert("x-idempotency-key", HeaderValue::from_str(key).unwrap());
        headers
    }

    let config = Arc::new(AppConfig::from_env().expect("env configurado"));
    let db = sqlx::postgres::PgPoolOptions::new()
        .max_connections(6)
        .connect(&config.database_url)
        .await
        .expect("pg connect");
    sqlx::migrate!("./migrations")
        .run(&db)
        .await
        .expect("migrations");
    let redis_client = redis::Client::open(config.redis_url.as_str()).expect("redis client");
    let redis = redis::aio::ConnectionManager::new(redis_client.clone())
        .await
        .expect("redis connect");
    let (revoke_tx, _) = broadcast::channel(32);
    let (social_revoke_tx, _) = broadcast::channel(32);
    let state = AppState {
        config,
        db: db.clone(),
        redis,
        http_client: reqwest::Client::new(),
        room_channels: Arc::new(RwLock::new(HashMap::new())),
        revoke_tx,
        emoji_channels: Arc::new(RwLock::new(HashMap::new())),
        social_revoke_tx,
    };
    let (remote_revoke_tx, _) = broadcast::channel(32);
    let (remote_social_revoke_tx, _) = broadcast::channel(32);
    let remote_state = AppState {
        config: state.config.clone(),
        db: db.clone(),
        redis: state.redis.clone(),
        http_client: reqwest::Client::new(),
        room_channels: Arc::new(RwLock::new(HashMap::new())),
        revoke_tx: remote_revoke_tx,
        emoji_channels: Arc::new(RwLock::new(HashMap::new())),
        social_revoke_tx: remote_social_revoke_tx,
    };
    let mut emoji_pubsub = redis_client
        .get_async_pubsub()
        .await
        .expect("remote pubsub connection");
    emoji_pubsub
        .subscribe(SOCIAL_EMOJI_PUBSUB_CHANNEL)
        .await
        .expect("subscribe remote instance");
    let pubsub_task = tokio::spawn(run_social_emoji_pubsub(
        remote_state.clone(),
        redis_client.clone(),
        emoji_pubsub,
    ));

    let suffix = Uuid::new_v4();
    let mut ids = Vec::new();
    for (label, tier) in [("Alice", "adult"), ("Bob", "adult"), ("Minor", "under18")] {
        let google_sub = format!("social-contract-{label}-{suffix}");
        let display_name = format!("Social Test {label}");
        let id: Uuid = sqlx::query_scalar(
            "INSERT INTO users (google_sub, display_name, age_tier, age_tier_self_declared) VALUES ($1, $2, $3, TRUE) RETURNING id",
        )
        .bind(google_sub)
        .bind(display_name)
        .bind(tier)
        .fetch_one(&db)
        .await
        .expect("insert fixture account");
        ids.push(id);
    }
    let unconfirmed_adult_id: Uuid = sqlx::query_scalar(
        "INSERT INTO users (google_sub, display_name, age_tier) VALUES ($1, 'Default Adult', 'adult') RETURNING id",
    )
    .bind(format!("social-contract-default-adult-{suffix}"))
    .fetch_one(&db)
    .await
    .expect("insert adult with unconfirmed default tier");
    ids.push(unconfirmed_adult_id);
    let (alice_id, bob_id, minor_id) = (ids[0], ids[1], ids[2]);
    let alice = AuthUser {
        user_id: alice_id,
        display_name: "Social Test Alice".to_string(),
        age_tier: "adult".to_string(),
        session_id: Uuid::new_v4(),
        csrf_token: "csrf-alice-test".to_string(),
    };
    let bob = AuthUser {
        user_id: bob_id,
        display_name: "Social Test Bob".to_string(),
        age_tier: "adult".to_string(),
        session_id: Uuid::new_v4(),
        csrf_token: "csrf-bob-test".to_string(),
    };
    let minor = AuthUser {
        user_id: minor_id,
        display_name: "Social Test Minor".to_string(),
        age_tier: "under18".to_string(),
        session_id: Uuid::new_v4(),
        csrf_token: "csrf-minor-test".to_string(),
    };
    let unconfirmed_adult = AuthUser {
        user_id: unconfirmed_adult_id,
        display_name: "Default Adult".to_string(),
        age_tier: "adult".to_string(),
        session_id: Uuid::new_v4(),
        csrf_token: "csrf-default-adult-test".to_string(),
    };

    for (user_id, peer_id) in [
        (alice_id, unconfirmed_adult_id),
        (unconfirmed_adult_id, alice_id),
    ] {
        sqlx::query(
            "INSERT INTO friendships (user_id, peer_id, status) VALUES ($1, $2, 'accepted')",
        )
        .bind(user_id)
        .bind(peer_id)
        .execute(&db)
        .await
        .expect("seed accepted friendship for default-tier check");
    }
    assert!(send_emoji_chat(
        State(state.clone()),
        headers(
            &alice.csrf_token,
            &format!("social-default-adult-chat-{suffix}")
        ),
        alice.clone(),
        Json(EmojiChatRequest {
            recipient_id: unconfirmed_adult_id,
            emoji: "👋".to_string(),
        }),
    )
    .await
    .is_err());
    assert!(send_emoji_chat(
        State(state.clone()),
        headers(
            &unconfirmed_adult.csrf_token,
            &format!("social-unconfirmed-sender-{suffix}")
        ),
        unconfirmed_adult.clone(),
        Json(EmojiChatRequest {
            recipient_id: alice_id,
            emoji: "👋".to_string(),
        }),
    )
    .await
    .is_err());

    let Json(search_page) = search_users(
        State(state.clone()),
        alice.clone(),
        Query(SearchUsersQuery {
            q: "Social Test".to_string(),
            limit: Some(20),
            cursor: None,
        }),
    )
    .await
    .expect("adult prefix search");
    assert_eq!(search_page.items.len(), 1);
    assert_eq!(search_page.items[0].user_id, bob_id);
    assert_eq!(search_page.items[0].friendship_status, "none");

    let request_key = format!("social-request-{suffix}");
    let (request_status, Json(request)) = create_friend_request(
        State(state.clone()),
        headers(&alice.csrf_token, &request_key),
        alice.clone(),
        Json(PeerRequest { peer_id: bob_id }),
    )
    .await
    .expect("create outgoing friend request");
    assert_eq!(request_status, StatusCode::CREATED);
    assert_eq!(request.status, "pending");
    let (retry_status, Json(retried)) = create_friend_request(
        State(state.clone()),
        headers(&alice.csrf_token, &request_key),
        alice.clone(),
        Json(PeerRequest { peer_id: bob_id }),
    )
    .await
    .expect("idempotent friend request retry");
    assert_eq!(retry_status, request_status);
    assert_eq!(retried.peer_id, bob_id);

    let (accept_status, Json(accepted)) =
        typesmooth_openworld_backend::modules::social_graph::accept_friend_request(
            State(state.clone()),
            Path(alice_id),
            headers(&bob.csrf_token, &format!("social-accept-{suffix}")),
            bob.clone(),
        )
        .await
        .expect("accept only received request");
    assert_eq!(accept_status, StatusCode::OK);
    assert_eq!(accepted.status, "accepted");

    let (_, Json(follow)) = follow_user(
        State(state.clone()),
        headers(&alice.csrf_token, &format!("social-follow-{suffix}")),
        alice.clone(),
        Json(PeerRequest { peer_id: bob_id }),
    )
    .await
    .expect("follow without overwriting friendship");
    assert!(follow.following);
    let Json(friends) = list_relationships(
        State(state.clone()),
        alice.clone(),
        Query(RelationshipsQuery {
            view: "friends".to_string(),
            limit: Some(20),
            cursor: None,
        }),
    )
    .await
    .expect("list accepted friends");
    assert_eq!(friends.items.len(), 2);
    let bob_friend = friends
        .items
        .iter()
        .find(|item| item.user_id == bob_id)
        .expect("Bob appears in accepted friends");
    assert_eq!(bob_friend.friendship_status, "accepted");
    assert_eq!(bob_friend.follow_status, "following");

    let (_, Json(minor_request)) = create_friend_request(
        State(state.clone()),
        headers(&alice.csrf_token, &format!("social-minor-request-{suffix}")),
        alice.clone(),
        Json(PeerRequest { peer_id: minor_id }),
    )
    .await
    .expect("shared-invite ID can form a friendship");
    assert_eq!(minor_request.status, "pending");
    let _ = typesmooth_openworld_backend::modules::social_graph::accept_friend_request(
        State(state.clone()),
        Path(alice_id),
        headers(&minor.csrf_token, &format!("social-minor-accept-{suffix}")),
        minor.clone(),
    )
    .await
    .expect("minor accepts relationship without enabling private chat");
    assert!(send_emoji_chat(
        State(state.clone()),
        headers(&alice.csrf_token, &format!("social-minor-chat-{suffix}")),
        alice.clone(),
        Json(EmojiChatRequest {
            recipient_id: minor_id,
            emoji: "👋".to_string(),
        }),
    )
    .await
    .is_err());

    let (channel, mut receiver) = remote_state.subscribe_emoji_channel(bob_id).await;
    let (chat_status, Json(chat_ack)) = send_emoji_chat(
        State(state.clone()),
        headers(&alice.csrf_token, &format!("social-chat-online-{suffix}")),
        alice.clone(),
        Json(EmojiChatRequest {
            recipient_id: bob_id,
            emoji: "👨‍👩‍👧‍👦".to_string(),
        }),
    )
    .await
    .expect("send emoji to online accepted adult friend");
    assert_eq!(chat_status, StatusCode::ACCEPTED);
    assert!(chat_ack.accepted);
    let event = tokio::time::timeout(std::time::Duration::from_secs(2), receiver.recv())
        .await
        .expect("remote instance fan-out arrives")
        .expect("online recipient receives event");
    assert_eq!(event.event_type, "emoji.received");
    assert_eq!(event.sender.user_id, alice_id);
    assert_eq!(event.emoji, "👨‍👩‍👧‍👦");
    drop(receiver);
    remote_state
        .remove_emoji_channel_if_idle(bob_id, &channel)
        .await;

    tokio::time::sleep(std::time::Duration::from_millis(1050)).await;
    let (offline_status, Json(offline_ack)) = send_emoji_chat(
        State(state.clone()),
        headers(&alice.csrf_token, &format!("social-chat-offline-{suffix}")),
        alice.clone(),
        Json(EmojiChatRequest {
            recipient_id: bob_id,
            emoji: "📱".to_string(),
        }),
    )
    .await
    .expect("offline send is accepted for send but not queued");
    assert_eq!(offline_status, StatusCode::ACCEPTED);
    assert!(offline_ack.accepted);
    assert!(!remote_state
        .emoji_channels
        .read()
        .await
        .contains_key(&bob_id));
    let ack_body: String = sqlx::query_scalar(
        "SELECT response_body::text FROM idempotency_keys WHERE user_id = $1 AND endpoint = $2 ORDER BY created_at DESC LIMIT 1",
    )
    .bind(alice_id)
    .bind(format!("/social/emoji-chat/{bob_id}"))
    .fetch_one(&db)
    .await
    .expect("idempotency ack only");
    assert!(!ack_body.contains("📱"));

    let (_, Json(block_response)) = block_user(
        State(state.clone()),
        headers(&alice.csrf_token, &format!("social-block-{suffix}")),
        alice.clone(),
        Json(BlockRequest {
            target_user_id: bob_id,
        }),
    )
    .await
    .expect("block removes relations");
    assert!(block_response.blocked);
    let blocked_counts: (i64, i64) = sqlx::query_as(
        r#"
        SELECT
            (SELECT COUNT(*) FROM friendships WHERE (user_id = $1 AND peer_id = $2) OR (user_id = $2 AND peer_id = $1)),
            (SELECT COUNT(*) FROM follows WHERE (follower_id = $1 AND followed_id = $2) OR (follower_id = $2 AND followed_id = $1))
        "#,
    )
    .bind(alice_id)
    .bind(bob_id)
    .fetch_one(&db)
    .await
    .expect("relations removed by block");
    assert_eq!(blocked_counts, (0, 0));
    assert!(send_emoji_chat(
        State(state.clone()),
        headers(&alice.csrf_token, &format!("social-blocked-chat-{suffix}")),
        alice.clone(),
        Json(EmojiChatRequest {
            recipient_id: bob_id,
            emoji: "✨".to_string(),
        }),
    )
    .await
    .is_err());
    let Json(block_page) = list_blocks(
        State(state.clone()),
        alice.clone(),
        Query(BlocksQuery {
            limit: Some(20),
            cursor: None,
        }),
    )
    .await
    .expect("list blocked without private fields");
    assert_eq!(block_page.items.len(), 1);
    assert_eq!(block_page.items[0].user_id, bob_id);

    let _ = unblock_user(
        State(state.clone()),
        Path(bob_id),
        headers(&alice.csrf_token, &format!("social-unblock-{suffix}")),
        alice.clone(),
    )
    .await
    .expect("unblock does not restore relationships");
    let remaining_relations: (i64, i64) = sqlx::query_as(
        r#"
        SELECT
            (SELECT COUNT(*) FROM friendships WHERE (user_id = $1 AND peer_id = $2) OR (user_id = $2 AND peer_id = $1)),
            (SELECT COUNT(*) FROM follows WHERE (follower_id = $1 AND followed_id = $2) OR (follower_id = $2 AND followed_id = $1))
        "#,
    )
    .bind(alice_id)
    .bind(bob_id)
    .fetch_one(&db)
    .await
    .expect("unblock leaves relations removed");
    assert_eq!(remaining_relations, (0, 0));

    pubsub_task.abort();
    for id in ids {
        sqlx::query("DELETE FROM users WHERE id = $1")
            .bind(id)
            .execute(&db)
            .await
            .expect("cleanup social test account");
    }
}
