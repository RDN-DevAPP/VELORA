mod auth;
mod rate_limit;
mod routes;
mod state;

use axum::{
    http::{header, HeaderValue, Method},
    middleware,
    routing::{get, patch, post, put},
    Json, Router,
};
use rate_limit::{rate_limit_middleware, RateLimiter};
use sqlx::postgres::PgPoolOptions;
use state::AppState;
use std::net::SocketAddr;
use tower_http::cors::CorsLayer;
use tower_http::trace::TraceLayer;
use uuid::Uuid;

const DEFAULT_DEV_JWT_SECRET: &str = "velora-gov-dev-secret-change-in-production-2026";

fn validate_production_secrets(
    is_prod: bool,
    database_url: &str,
    jwt_secret: &str,
) -> Result<(), String> {
    if !is_prod {
        return Ok(());
    }
    if database_url.trim().is_empty() || database_url.contains("velora_gov_dev_password") {
        return Err(
            "SECURITY ERROR: DATABASE_URL produksi wajib diisi melalui environment variable dan tidak boleh menggunakan password default!"
                .to_string(),
        );
    }
    if jwt_secret.trim().len() < 32
        || jwt_secret == DEFAULT_DEV_JWT_SECRET
        || jwt_secret.contains("ganti-dengan-rahasia")
    {
        return Err(
            "SECURITY ERROR: JWT_SECRET produksi wajib minimal 32 karakter acak melalui environment variable!"
                .to_string(),
        );
    }
    Ok(())
}

async fn ensure_default_super_admin(pool: &sqlx::PgPool) {
    let user_count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM gov_users")
        .fetch_one(pool)
        .await
        .unwrap_or(1);

    if user_count > 0 {
        return;
    }

    let region_id: Option<Uuid> = sqlx::query_scalar("SELECT id FROM regions LIMIT 1")
        .fetch_optional(pool)
        .await
        .ok()
        .flatten();

    let Some(rid) = region_id else {
        return;
    };

    let initial_email =
        std::env::var("INITIAL_ADMIN_EMAIL").unwrap_or_else(|_| "admin@pemda.go.id".to_string());
    let initial_pass =
        std::env::var("INITIAL_ADMIN_PASSWORD").unwrap_or_else(|_| "velora2026".to_string());

    if let Ok(hash) = auth::hash_password(&initial_pass) {
        let _ = sqlx::query(
            "INSERT INTO gov_users (region_id, name, email, password_hash, role, is_active)
             VALUES ($1, 'Super Admin Bapenda', $2, $3, 'super_admin', TRUE)
             ON CONFLICT (email) DO NOTHING",
        )
        .bind(rid)
        .bind(&initial_email)
        .bind(hash)
        .execute(pool)
        .await;
        tracing::info!("Default Super Admin seeded: {}", initial_email);
    }
}

#[tokio::main]
async fn main() {
    let _ = dotenvy::dotenv();
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "velora_gov_server=info,tower_http=info".into()),
        )
        .init();

    let is_prod = !cfg!(debug_assertions)
        || std::env::var("APP_ENV")
            .map(|v| v.eq_ignore_ascii_case("production"))
            .unwrap_or(false);

    let database_url = std::env::var("DATABASE_URL").unwrap_or_else(|_| {
        if is_prod {
            String::new()
        } else {
            "postgres://velora_gov:velora_gov_dev_password@localhost:5432/velora_gov".to_string()
        }
    });
    let jwt_secret = std::env::var("JWT_SECRET").unwrap_or_else(|_| {
        if is_prod {
            String::new()
        } else {
            DEFAULT_DEV_JWT_SECRET.to_string()
        }
    });

    if let Err(msg) = validate_production_secrets(is_prod, &database_url, &jwt_secret) {
        eprintln!("{}", msg);
        std::process::exit(1);
    }

    let host = std::env::var("SERVER_HOST").unwrap_or_else(|_| "0.0.0.0".to_string());
    let port: u16 = std::env::var("SERVER_PORT")
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(8080);
    let public_base_url =
        std::env::var("PUBLIC_BASE_URL").unwrap_or_else(|_| format!("http://localhost:{}", port));

    let db = PgPoolOptions::new()
        .max_connections(20)
        .connect(&database_url)
        .await
        .expect("Gagal terhubung ke database PostgreSQL VELORA GOV");

    ensure_default_super_admin(&db).await;

    let app_state = AppState {
        db,
        jwt_secret,
        public_base_url,
    };

    // Rate limiters terpisah untuk endpoint sensitif
    let login_limiter = RateLimiter::new(10, 60); // 10 req / menit
    let ingest_limiter = RateLimiter::new(120, 60); // 120 batch / menit

    let login_route = Router::new()
        .route("/api/v1/auth/login", post(routes::auth::login))
        .route_layer(middleware::from_fn_with_state(
            login_limiter,
            rate_limit_middleware,
        ));

    let ingest_routes = Router::new()
        .route(
            "/api/v1/merchants/verify",
            post(routes::ingest::verify_merchant),
        )
        .route("/api/v1/ingest/batch", post(routes::ingest::ingest_batch))
        .route_layer(middleware::from_fn_with_state(
            ingest_limiter,
            rate_limit_middleware,
        ));

    let protected_routes = Router::new()
        .route("/api/v1/auth/me", get(routes::auth::me))
        .route(
            "/api/v1/gov/merchants",
            get(routes::gov::list_merchants).post(routes::gov::create_merchant),
        )
        .route(
            "/api/v1/gov/merchants/:id/status",
            patch(routes::gov::update_merchant_status),
        )
        .route("/api/v1/gov/alerts", get(routes::gov::list_alerts))
        .route(
            "/api/v1/gov/alerts/:id/resolve",
            patch(routes::gov::resolve_alert),
        )
        .route("/api/v1/gov/sectors", get(routes::gov::list_sectors))
        .route(
            "/api/v1/gov/sectors/:id",
            put(routes::gov::update_sector_rate),
        )
        .route(
            "/api/v1/gov/region/target",
            put(routes::gov::update_target_pad),
        )
        .route("/api/v1/gov/audit-logs", get(routes::gov::list_audit_logs))
        .route("/api/v1/insight/overview", get(routes::insight::overview))
        .route("/api/v1/insight/trends", get(routes::insight::trends))
        .route(
            "/api/v1/insight/sectors",
            get(routes::insight::sectors_and_districts),
        )
        .route(
            "/api/v1/insight/export.csv",
            get(routes::insight::export_csv),
        )
        .route_layer(middleware::from_fn_with_state(
            app_state.clone(),
            auth::require_gov_jwt,
        ));

    // CORS ketat hanya mengizinkan domain resmi velora-gov-web dari .env
    let cors_origins_raw = std::env::var("CORS_ALLOWED_ORIGINS")
        .unwrap_or_else(|_| "http://localhost:5175,http://localhost:8088".to_string());
    let allowed_origins: Vec<HeaderValue> = cors_origins_raw
        .split(',')
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .filter_map(|s| HeaderValue::from_str(s).ok())
        .collect();

    let cors = CorsLayer::new()
        .allow_origin(allowed_origins)
        .allow_methods([Method::GET, Method::POST, Method::PUT, Method::PATCH, Method::OPTIONS])
        .allow_headers([
            header::AUTHORIZATION,
            header::CONTENT_TYPE,
            header::HeaderName::from_static("x-velora-npwpd"),
            header::HeaderName::from_static("x-velora-timestamp"),
            header::HeaderName::from_static("x-velora-signature-sha256"),
        ]);

    let app = Router::new()
        .route(
            "/health",
            get(|| async {
                Json(serde_json::json!({
                    "status": "ok",
                    "service": "velora-gov-server",
                    "version": env!("CARGO_PKG_VERSION")
                }))
            }),
        )
        .merge(login_route)
        .merge(ingest_routes)
        .merge(protected_routes)
        .layer(cors)
        .layer(TraceLayer::new_for_http())
        .with_state(app_state);

    let addr: SocketAddr = format!("{}:{}", host, port)
        .parse()
        .expect("SERVER_HOST/SERVER_PORT tidak valid");

    tracing::info!("VELORA GOV & INSIGHT Server v{} berjalan di http://{}", env!("CARGO_PKG_VERSION"), addr);
    let listener = tokio::net::TcpListener::bind(addr)
        .await
        .expect("Gagal bind TCP listener velora-gov-server");
    axum::serve(listener, app).await.expect("Server error");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_production_secret_validation_rejects_defaults() {
        assert!(validate_production_secrets(
            true,
            "postgres://velora_gov:velora_gov_dev_password@localhost:5432/velora_gov",
            "a_very_strong_random_jwt_secret_key_for_prod_123456"
        )
        .is_err());

        assert!(validate_production_secrets(
            true,
            "postgres://prod_user:super_secret@pg:5432/velora_gov",
            DEFAULT_DEV_JWT_SECRET
        )
        .is_err());

        assert!(validate_production_secrets(
            true,
            "postgres://prod_user:super_secret@pg:5432/velora_gov",
            "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08"
        )
        .is_ok());
    }

    #[test]
    fn test_argon2_password_hash_and_jwt_roundtrip() {
        let hash = auth::hash_password("RahasiaPemda#2026").expect("hash sukses");
        assert!(auth::verify_password("RahasiaPemda#2026", &hash));
        assert!(!auth::verify_password("salah", &hash));

        let claims = auth::JwtClaims {
            sub: Uuid::new_v4().to_string(),
            region_id: Uuid::new_v4().to_string(),
            email: "admin@pemda.go.id".to_string(),
            name: "Admin".to_string(),
            role: "super_admin".to_string(),
            exp: (chrono::Utc::now() + chrono::Duration::hours(1)).timestamp() as usize,
        };
        let secret = "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08";
        let token = auth::create_jwt(&claims, secret).expect("jwt encode sukses");
        let decoded = auth::decode_jwt(&token, secret).expect("jwt decode sukses");
        assert_eq!(decoded.email, "admin@pemda.go.id");
        assert_eq!(decoded.role, "super_admin");
    }
}
