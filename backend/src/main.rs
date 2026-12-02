use std::collections::HashMap;
use std::sync::Arc;

use sqlx::postgres::PgPoolOptions;
use tokio::sync::{broadcast, RwLock};
use tracing_subscriber::{layer::SubscriberExt, util::SubscriberInitExt};
use typesmooth_openworld_backend::{
    build_router,
    config::AppConfig,
    modules::social_graph::{run_social_emoji_pubsub, SOCIAL_EMOJI_PUBSUB_CHANNEL},
    state::AppState,
};

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    tracing_subscriber::registry()
        .with(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "typesmooth_openworld_backend=info,tower_http=info".into()),
        )
        .with(tracing_subscriber::fmt::layer())
        .init();

    let config = Arc::new(AppConfig::from_env()?);

    let db = PgPoolOptions::new()
        .max_connections(config.database_max_connections)
        .connect(&config.database_url)
        .await?;

    sqlx::migrate!("./migrations").run(&db).await?;

    let redis_client = redis::Client::open(config.redis_url.as_str())?;
    let redis = redis::aio::ConnectionManager::new(redis_client.clone()).await?;
    let mut emoji_pubsub = redis_client.get_async_pubsub().await?;
    emoji_pubsub.subscribe(SOCIAL_EMOJI_PUBSUB_CHANNEL).await?;

    let (revoke_tx, _) = broadcast::channel(64);
    let (social_revoke_tx, _) = broadcast::channel(128);
    let state = AppState {
        config: config.clone(),
        db,
        redis,
        http_client: reqwest::Client::new(),
        room_channels: Arc::new(RwLock::new(HashMap::new())),
        revoke_tx,
        emoji_channels: Arc::new(RwLock::new(HashMap::new())),
        social_revoke_tx,
    };
    tokio::spawn(run_social_emoji_pubsub(
        state.clone(),
        redis_client,
        emoji_pubsub,
    ));

    let app = build_router(state);
    let listener = tokio::net::TcpListener::bind(config.server_addr).await?;
    tracing::info!(addr = %config.server_addr, "TypeSmooth-OpenWorld backend ouvindo");
    axum::serve(listener, app).await?;

    Ok(())
}
