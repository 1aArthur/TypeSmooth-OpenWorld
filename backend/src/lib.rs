pub mod config;
pub mod error;
pub mod modules;
pub mod state;

use axum::{
    http::{header, HeaderValue, Method},
    routing::{delete, get, patch, post, put},
    Router,
};
use tower_http::{cors::CorsLayer, trace::TraceLayer};

use crate::{
    modules::{
        auth, daily_missions, economy, profile_icon, progress, race_ws, social, social_graph,
    },
    state::AppState,
};

pub fn build_router(state: AppState) -> Router {
    let allowed: Vec<HeaderValue> = state
        .config
        .allowed_origins
        .iter()
        .filter_map(|origin| HeaderValue::from_str(origin).ok())
        .collect();

    let cors = CorsLayer::new()
        .allow_origin(allowed)
        .allow_credentials(true)
        .allow_methods([
            Method::GET,
            Method::POST,
            Method::PATCH,
            Method::PUT,
            Method::DELETE,
        ])
        .allow_headers([
            header::CONTENT_TYPE,
            header::ACCEPT,
            header::HeaderName::from_static("x-csrf-token"),
            header::HeaderName::from_static("x-idempotency-key"),
        ]);

    let api_routes = Router::new()
        .route("/health", get(auth::health))
        .route("/auth/google/start", get(auth::google_oauth_start))
        .route("/auth/google/callback", get(auth::google_oauth_callback))
        .route("/auth/session", get(auth::get_session))
        .route("/auth/logout", post(auth::logout))
        .route("/economy/boost", post(economy::activate_manual_boost))
        .route("/economy/purchase", post(economy::purchase_cosmetic))
        .route("/economy/equip", post(economy::equip_cosmetic))
        .route("/garden/sessions", post(economy::start_garden_session))
        .route("/missions/daily", get(daily_missions::get_daily_missions))
        .route(
            "/missions/daily-goal",
            put(daily_missions::update_daily_goal_target),
        )
        .route(
            "/missions/playtime-goal",
            put(daily_missions::update_daily_game_playtime_target),
        )
        .route(
            "/missions/daily-completions",
            post(daily_missions::sync_daily_journey_completions),
        )
        .route(
            "/missions/playtime",
            put(daily_missions::update_daily_game_playtime),
        )
        .route(
            "/journey/completions",
            post(progress::complete_journey_level),
        )
        .route(
            "/books/:book_id/progress",
            put(progress::upsert_book_progress),
        )
        .route("/speed/results", post(progress::record_speed_metric))
        .route("/games/sessions", post(progress::record_game_session))
        .route(
            "/rpg/progress",
            get(progress::get_rpg_progress).put(progress::upsert_rpg_progress),
        )
        .route(
            "/studio/projects/:id",
            get(progress::get_studio_project).put(progress::upsert_studio_project),
        )
        .route("/profile", patch(social::update_profile))
        .route(
            "/profile/icon",
            get(profile_icon::get_profile_icon).put(profile_icon::update_profile_icon),
        )
        .route("/social/users", get(social_graph::search_users))
        .route(
            "/social/relationships",
            get(social_graph::list_relationships),
        )
        .route(
            "/social/blocks",
            get(social_graph::list_blocks).post(social_graph::block_user),
        )
        .route(
            "/social/blocks/:peer_id",
            delete(social_graph::unblock_user),
        )
        .route(
            "/social/friend-requests",
            post(social_graph::create_friend_request),
        )
        .route(
            "/social/friend-requests/:peer_id/accept",
            post(social_graph::accept_friend_request),
        )
        .route(
            "/social/friend-requests/:peer_id/decline",
            post(social_graph::decline_friend_request),
        )
        .route(
            "/social/friend-requests/:peer_id",
            delete(social_graph::cancel_friend_request),
        )
        .route(
            "/social/friends/:peer_id",
            delete(social_graph::remove_friend),
        )
        .route("/social/follows", post(social_graph::follow_user))
        .route(
            "/social/follows/:peer_id",
            delete(social_graph::unfollow_user),
        )
        .route("/social/emoji-chat", post(social_graph::send_emoji_chat))
        .route("/social/reports", post(social::submit_report))
        .route("/race/rankings/:map_id", get(race_ws::get_map_rankings))
        .route("/race/rankings", post(race_ws::submit_race_ranking));

    Router::new()
        .nest("/api", api_routes)
        .route("/ws/race/:room_id", get(race_ws::race_room_ws))
        .route("/ws/social/emoji-chat", get(social_graph::emoji_chat_ws))
        .layer(cors)
        .layer(TraceLayer::new_for_http())
        .with_state(state)
}
