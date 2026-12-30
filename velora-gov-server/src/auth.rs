use crate::state::AppState;
use argon2::{
    password_hash::{rand_core::OsRng, PasswordHash, PasswordHasher, PasswordVerifier, SaltString},
    Argon2,
};
use axum::{
    extract::{Request, State},
    http::{header, StatusCode},
    middleware::Next,
    response::{IntoResponse, Response},
    Json,
};
use jsonwebtoken::{decode, encode, DecodingKey, EncodingKey, Header, Validation};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct JwtClaims {
    pub sub: String,       // gov_users.id
    pub region_id: String, // regions.id
    pub email: String,
    pub name: String,
    pub role: String, // super_admin | pimpinan | analis | auditor
    pub exp: usize,
}

#[derive(Debug, Serialize)]
pub struct AuthErrorBody {
    pub error: String,
    pub message: String,
}

pub fn hash_password(password: &str) -> Result<String, String> {
    let salt = SaltString::generate(&mut OsRng);
    Argon2::default()
        .hash_password(password.as_bytes(), &salt)
        .map(|h| h.to_string())
        .map_err(|e| format!("Gagal hash password: {}", e))
}

pub fn verify_password(password: &str, hash: &str) -> bool {
    PasswordHash::new(hash)
        .ok()
        .map(|parsed| {
            Argon2::default()
                .verify_password(password.as_bytes(), &parsed)
                .is_ok()
        })
        .unwrap_or(false)
}

pub fn sha256_hex(input: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(input.as_bytes());
    hex::encode(hasher.finalize())
}

pub fn create_jwt(claims: &JwtClaims, secret: &str) -> Result<String, String> {
    encode(
        &Header::default(),
        claims,
        &EncodingKey::from_secret(secret.as_bytes()),
    )
    .map_err(|e| format!("Gagal membuat JWT: {}", e))
}

pub fn decode_jwt(token: &str, secret: &str) -> Result<JwtClaims, String> {
    decode::<JwtClaims>(
        token,
        &DecodingKey::from_secret(secret.as_bytes()),
        &Validation::default(),
    )
    .map(|data| data.claims)
    .map_err(|_| "Token JWT tidak valid atau sudah kadaluwarsa.".to_string())
}

pub async fn require_gov_jwt(
    State(state): State<AppState>,
    mut req: Request,
    next: Next,
) -> Response {
    let auth = req
        .headers()
        .get(header::AUTHORIZATION)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("");

    let token = match auth.strip_prefix("Bearer ") {
        Some(t) if !t.trim().is_empty() => t.trim(),
        _ => {
            return (
                StatusCode::UNAUTHORIZED,
                Json(AuthErrorBody {
                    error: "UNAUTHORIZED".to_string(),
                    message: "Header Authorization Bearer JWT wajib disertakan.".to_string(),
                }),
            )
                .into_response();
        }
    };

    match decode_jwt(token, &state.jwt_secret) {
        Ok(claims) => {
            req.extensions_mut().insert(claims);
            next.run(req).await
        }
        Err(msg) => (
            StatusCode::UNAUTHORIZED,
            Json(AuthErrorBody {
                error: "INVALID_JWT".to_string(),
                message: msg,
            }),
        )
            .into_response(),
    }
}

pub fn parse_uuid(raw: &str) -> Result<Uuid, String> {
    Uuid::parse_str(raw).map_err(|_| format!("UUID tidak valid: {}", raw))
}
