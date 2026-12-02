use std::net::SocketAddr;

#[derive(Clone, Debug)]
pub struct AppConfig {
    pub server_addr: SocketAddr,
    pub frontend_origin: String,
    pub allowed_origins: Vec<String>,
    pub database_url: String,
    pub database_max_connections: u32,
    pub redis_url: String,
    pub session_hmac_secret: String,
    pub cookie_secure: bool,
    pub google_client_id: String,
    pub google_client_secret: String,
    pub google_redirect_uri: String,
}

impl AppConfig {
    pub fn from_env() -> Result<Self, String> {
        let server_addr: SocketAddr = std::env::var("SERVER_ADDR")
            .unwrap_or_else(|_| "0.0.0.0:8080".to_string())
            .parse()
            .map_err(|e| format!("SERVER_ADDR inválido: {e}"))?;

        let frontend_origin = std::env::var("FRONTEND_ORIGIN")
            .unwrap_or_else(|_| "http://localhost:3000".to_string());
        let allowed_origins = std::env::var("ALLOWED_ORIGINS")
            .unwrap_or_else(|_| frontend_origin.clone())
            .split(',')
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .collect();

        let database_url = std::env::var("DATABASE_URL")
            .map_err(|_| "DATABASE_URL obrigatório".to_string())?;
        let database_max_connections = std::env::var("DATABASE_MAX_CONNECTIONS")
            .ok()
            .and_then(|v| v.parse::<u32>().ok())
            .unwrap_or(16);

        let redis_url = std::env::var("REDIS_URL")
            .map_err(|_| "REDIS_URL obrigatório".to_string())?;
        let session_hmac_secret = std::env::var("SESSION_HMAC_SECRET")
            .map_err(|_| "SESSION_HMAC_SECRET obrigatório".to_string())?;
        if session_hmac_secret.len() < 32 {
            return Err("SESSION_HMAC_SECRET deve ter pelo menos 32 caracteres".to_string());
        }

        let cookie_secure = std::env::var("COOKIE_SECURE")
            .map(|v| v == "true")
            .unwrap_or(true);

        Ok(Self {
            server_addr,
            frontend_origin,
            allowed_origins,
            database_url,
            database_max_connections,
            redis_url,
            session_hmac_secret,
            cookie_secure,
            google_client_id: std::env::var("GOOGLE_OAUTH_CLIENT_ID").unwrap_or_default(),
            google_client_secret: std::env::var("GOOGLE_OAUTH_CLIENT_SECRET").unwrap_or_default(),
            google_redirect_uri: std::env::var("GOOGLE_OAUTH_REDIRECT_URI").unwrap_or_default(),
        })
    }
}
