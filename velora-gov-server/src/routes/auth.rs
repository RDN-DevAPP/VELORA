use crate::auth::{create_jwt, parse_uuid, verify_password, JwtClaims};
use crate::state::AppState;
use axum::{
    extract::State,
    http::StatusCode,
    response::{IntoResponse, Response},
    Extension, Json,
};
use chrono::{Duration, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

#[derive(Debug, Deserialize)]
pub struct LoginRequest {
    pub email: String,
    pub password: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GovUserProfileDto {
    pub id: String,
    pub region_id: String,
    pub region_name: String,
    pub name: String,
    pub email: String,
    pub role: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LoginResponse {
    pub token: String,
    pub user: GovUserProfileDto,
}

pub async fn login(
    State(state): State<AppState>,
    Json(req): Json<LoginRequest>,
) -> Response {
    let email = req.email.trim().to_lowercase();
    if email.is_empty() || req.password.is_empty() {
        return (
            StatusCode::BAD_REQUEST,
            Json(serde_json::json!({ "error": "INVALID_INPUT", "message": "Email dan password wajib diisi." })),
        )
            .into_response();
    }

    let row: Option<(Uuid, Uuid, String, String, String, String, String, bool)> = sqlx::query_as(
        "SELECT u.id, u.region_id, r.name, u.name, u.email, u.password_hash, u.role, u.is_active
         FROM gov_users u
         INNER JOIN regions r ON r.id = u.region_id
         WHERE LOWER(u.email) = $1",
    )
    .bind(&email)
    .fetch_optional(&state.db)
    .await
    .unwrap_or(None);

    let (id, region_id, region_name, name, user_email, password_hash, role, is_active) = match row {
        Some(r) => r,
        None => {
            return (
                StatusCode::UNAUTHORIZED,
                Json(serde_json::json!({ "error": "INVALID_CREDENTIALS", "message": "Email atau password salah." })),
            )
                .into_response();
        }
    };

    if !is_active {
        return (
            StatusCode::FORBIDDEN,
            Json(serde_json::json!({ "error": "ACCOUNT_INACTIVE", "message": "Akun operator tidak aktif." })),
        )
            .into_response();
    }

    if !verify_password(&req.password, &password_hash) {
        return (
            StatusCode::UNAUTHORIZED,
            Json(serde_json::json!({ "error": "INVALID_CREDENTIALS", "message": "Email atau password salah." })),
        )
            .into_response();
    }

    let exp = (Utc::now() + Duration::hours(24)).timestamp() as usize;
    let claims = JwtClaims {
        sub: id.to_string(),
        region_id: region_id.to_string(),
        email: user_email.clone(),
        name: name.clone(),
        role: role.clone(),
        exp,
    };

    let token = match create_jwt(&claims, &state.jwt_secret) {
        Ok(t) => t,
        Err(e) => {
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(serde_json::json!({ "error": "JWT_ERROR", "message": e })),
            )
                .into_response();
        }
    };

    let _ = sqlx::query(
        "INSERT INTO gov_audit_logs (actor_id, actor_role, action, target_entity, details_json)
         VALUES ($1, $2, 'GOV_USER_LOGIN', 'gov_users', $3)",
    )
    .bind(id)
    .bind(&role)
    .bind(serde_json::json!({ "email": user_email }))
    .execute(&state.db)
    .await;

    (
        StatusCode::OK,
        Json(LoginResponse {
            token,
            user: GovUserProfileDto {
                id: id.to_string(),
                region_id: region_id.to_string(),
                region_name,
                name,
                email: user_email,
                role,
            },
        }),
    )
        .into_response()
}

pub async fn me(
    State(state): State<AppState>,
    Extension(claims): Extension<JwtClaims>,
) -> Response {
    let region_uuid = match parse_uuid(&claims.region_id) {
        Ok(u) => u,
        Err(_) => {
            return (
                StatusCode::UNAUTHORIZED,
                Json(serde_json::json!({ "error": "INVALID_TOKEN", "message": "Region ID tidak valid." })),
            )
                .into_response();
        }
    };

    let region_name: String = sqlx::query_scalar("SELECT name FROM regions WHERE id = $1")
        .bind(region_uuid)
        .fetch_optional(&state.db)
        .await
        .ok()
        .flatten()
        .unwrap_or_else(|| "Pemerintah Daerah".to_string());

    (
        StatusCode::OK,
        Json(GovUserProfileDto {
            id: claims.sub,
            region_id: claims.region_id,
            region_name,
            name: claims.name,
            email: claims.email,
            role: claims.role,
        }),
    )
        .into_response()
}
