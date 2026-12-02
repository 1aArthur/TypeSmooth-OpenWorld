use axum::{
    http::StatusCode,
    response::{IntoResponse, Response},
    Json,
};
use serde::Serialize;

#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error("Não autenticado")]
    Unauthorized,
    #[error("Acesso negado: {0}")]
    Forbidden(&'static str),
    #[error("Requisição inválida: {0}")]
    BadRequest(&'static str),
    #[error("Conflito de revisão ou idempotência")]
    Conflict,
    #[error("Limite de requisições excedido")]
    RateLimited,
    #[error("Recurso não encontrado")]
    NotFound,
    #[error("Erro interno")]
    Internal(#[from] anyhow::Error),
}

#[derive(Serialize)]
struct ErrorBody {
    code: &'static str,
    message: &'static str,
}

impl IntoResponse for AppError {
    fn into_response(self) -> Response {
        let (status, code, message) = match self {
            AppError::Unauthorized => (
                StatusCode::UNAUTHORIZED,
                "UNAUTHORIZED",
                "Sessão ausente ou expirada.",
            ),
            AppError::Forbidden(msg) => (StatusCode::FORBIDDEN, "FORBIDDEN", msg),
            AppError::BadRequest(msg) => (StatusCode::BAD_REQUEST, "BAD_REQUEST", msg),
            AppError::Conflict => (
                StatusCode::CONFLICT,
                "REVISION_CONFLICT",
                "Conflito de revisão; recarregue o snapshot mais recente.",
            ),
            AppError::RateLimited => (
                StatusCode::TOO_MANY_REQUESTS,
                "RATE_LIMITED",
                "Muitas requisições em sequência; aguarde alguns segundos.",
            ),
            AppError::NotFound => (
                StatusCode::NOT_FOUND,
                "NOT_FOUND",
                "Recurso não encontrado.",
            ),
            AppError::Internal(err) => {
                // Loga erro internamente sem vazar detalhes ou PII para o cliente HTTP
                tracing::error!(error = ?err, "internal server error");
                (
                    StatusCode::INTERNAL_SERVER_ERROR,
                    "INTERNAL_ERROR",
                    "Erro interno inesperado.",
                )
            }
        };

        (status, Json(ErrorBody { code, message })).into_response()
    }
}

impl From<sqlx::Error> for AppError {
    fn from(err: sqlx::Error) -> Self {
        tracing::error!(error = ?err, "database query failure");
        AppError::Internal(anyhow::Error::msg("db_error"))
    }
}
