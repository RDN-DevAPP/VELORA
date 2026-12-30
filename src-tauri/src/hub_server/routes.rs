use crate::db::{get_all_config, insert_audit_log, DbState};
use axum::{
    extract::{Request, State},
    http::{header, StatusCode},
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::{get, post},
    Extension, Json, Router,
};
use rand::Rng;
use rusqlite::params;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tower_http::cors::{Any, CorsLayer};
use tower_http::trace::TraceLayer;

pub const HUB_VERSION: &str = "0.1.0";

#[derive(Clone, Debug)]
pub struct AuthenticatedDevice {
    pub device_id: String,
    pub outlet_id: String,
    pub token_hash: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct HealthResponse {
    pub status: String,
    pub business_name: String,
    pub hub_version: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct ErrorBody {
    pub error: String,
    pub message: String,
}

#[derive(Debug, Deserialize)]
pub struct PairRequest {
    pub pairing_code: String,
    pub device_name: String,
    pub device_os: String,
    #[serde(default)]
    pub allow_dev_desktop: bool,
}

fn default_pos_mode() -> String {
    "fnb".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OutletInfoDto {
    pub id: String,
    pub name: String,
    pub address: String,
    pub phone: String,
    #[serde(default = "default_pos_mode")]
    pub pos_mode: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct PairResponse {
    pub device_id: String,
    pub device_token: String,
    pub outlet: OutletInfoDto,
    pub business_name: String,
    pub pbjt_rate: f64,
    pub pbjt_mode: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CategorySyncDto {
    pub id: String,
    pub outlet_id: String,
    pub name: String,
    pub sort_order: i64,
    pub is_active: i64,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProductSyncDto {
    pub id: String,
    pub outlet_id: String,
    pub category_id: Option<String>,
    pub sku: String,
    pub name: String,
    pub price: f64,
    pub cost_price: f64,
    pub stock: f64,
    pub is_active: i64,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UserSyncDto {
    pub id: String,
    pub outlet_id: String,
    pub name: String,
    pub role: String,
    pub pin_hash: String,
    pub permissions_json: String,
    pub is_active: i64,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct QrisConfigSyncDto {
    pub id: String,
    pub outlet_id: String,
    pub mode: String,
    pub raw_emvco_payload: String,
    pub merchant_name: String,
    pub api_config_json: String,
    pub updated_at: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct BootstrapResponse {
    pub business_name: String,
    pub pbjt_rate: f64,
    pub pbjt_mode: String,
    pub outlet: OutletInfoDto,
    pub categories: Vec<CategorySyncDto>,
    pub products: Vec<ProductSyncDto>,
    pub users: Vec<UserSyncDto>,
    pub qris_configs: Vec<QrisConfigSyncDto>,
}

pub fn sha256_hex(input: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(input.as_bytes());
    hex::encode(hasher.finalize())
}

/// Menghitung tanda tangan integritas SHA-256 atas payload JSON:
/// `SHA256("{token_hash}:{timestamp}:{body}")`
pub fn sign_payload_sha256(token_hash: &str, timestamp: &str, raw_body: &str) -> String {
    sha256_hex(&format!("{}:{}:{}", token_hash, timestamp, raw_body))
}

pub fn verify_payload_sha256(
    token_hash: &str,
    timestamp: &str,
    raw_body: &str,
    provided_sig: &str,
) -> bool {
    let expected = sign_payload_sha256(token_hash, timestamp, raw_body);
    expected.eq_ignore_ascii_case(provided_sig.trim())
}

fn generate_device_token() -> String {
    let mut bytes = [0u8; 32];
    rand::thread_rng().fill(&mut bytes);
    hex::encode(bytes)
}

fn json_error(status: StatusCode, code: &str, message: impl Into<String>) -> Response {
    (
        status,
        Json(ErrorBody {
            error: code.to_string(),
            message: message.into(),
        }),
    )
        .into_response()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TransactionItemSyncDto {
    pub id: String,
    pub transaction_id: String,
    pub product_id: Option<String>,
    pub product_name: String,
    pub qty: f64,
    pub unit_price: f64,
    pub subtotal: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TransactionSyncDto {
    pub id: String,
    pub outlet_id: String,
    pub shift_id: Option<String>,
    pub cashier_id: String,
    pub receipt_no: String,
    pub subtotal: f64,
    pub discount_amount: f64,
    pub pbjt_amount: f64,
    pub total_amount: f64,
    pub payment_method: String,
    pub status: String,
    pub created_at: String,
    pub items: Vec<TransactionItemSyncDto>,
}

#[derive(Debug, Deserialize)]
pub struct SyncTransactionsRequest {
    pub transactions: Vec<TransactionSyncDto>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ShiftCashMovementSyncDto {
    pub id: String,
    pub shift_id: String,
    #[serde(rename = "type")]
    pub movement_type: String,
    pub amount: f64,
    pub note: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ShiftSyncDto {
    pub id: String,
    pub outlet_id: String,
    pub cashier_id: String,
    pub opened_at: String,
    pub closed_at: Option<String>,
    pub opening_cash: f64,
    pub expected_cash: f64,
    pub actual_cash: Option<f64>,
    pub status: String,
    #[serde(default)]
    pub cash_movements: Vec<ShiftCashMovementSyncDto>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VoidSyncRequest {
    pub transaction_id: String,
    pub status: String,
    pub reason: String,
    pub owner_id: Option<String>,
    pub audit_log_id: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct SyncAckResponse {
    pub status: String,
    pub synced_count: usize,
}

pub fn build_router(db: DbState) -> Router {
    let sync_routes = Router::new()
        .route("/bootstrap", get(sync_bootstrap_handler))
        .route("/transactions", post(sync_transactions_handler))
        .route("/shifts", post(sync_shifts_handler))
        .route("/void", post(sync_void_handler))
        .route_layer(middleware::from_fn_with_state(
            db.clone(),
            require_device_auth,
        ));

    let cors = CorsLayer::new()
        .allow_origin(Any)
        .allow_methods(Any)
        .allow_headers(Any);

    Router::new()
        .route("/api/local/health", get(health_handler))
        .route("/api/local/pair", post(pair_handler))
        .nest("/api/local/sync", sync_routes)
        .layer(cors)
        .layer(TraceLayer::new_for_http())
        .with_state(db)
}

async fn health_handler(State(db): State<DbState>) -> Response {
    let conn = match db.conn.lock() {
        Ok(c) => c,
        Err(_) => return json_error(StatusCode::INTERNAL_SERVER_ERROR, "DB_LOCK", "Database lock error"),
    };

    let cfg = get_all_config(&conn).unwrap_or_default();
    let business_name = cfg.get("business_name").cloned().unwrap_or_default();

    (
        StatusCode::OK,
        Json(HealthResponse {
            status: "ok".to_string(),
            business_name,
            hub_version: HUB_VERSION.to_string(),
        }),
    )
        .into_response()
}

async fn pair_handler(State(db): State<DbState>, Json(req): Json<PairRequest>) -> Response {
    let code = req.pairing_code.trim().to_uppercase();
    let device_name = req.device_name.trim();
    let device_os = req.device_os.trim().to_lowercase();

    if code.len() != 6 {
        return json_error(
            StatusCode::BAD_REQUEST,
            "INVALID_CODE_FORMAT",
            "Kode pairing harus 6 karakter.",
        );
    }
    if device_name.is_empty() {
        return json_error(
            StatusCode::BAD_REQUEST,
            "INVALID_DEVICE_NAME",
            "Nama perangkat wajib diisi.",
        );
    }

    // Device-Type Enforcement: hanya android/ios, kecuali allow_dev_desktop pada mode debug
    let is_mobile_os = device_os == "android" || device_os == "ios";
    let dev_desktop_allowed =
        device_os == "dev_desktop" && req.allow_dev_desktop && cfg!(debug_assertions);

    if !is_mobile_os && !dev_desktop_allowed {
        return json_error(
            StatusCode::FORBIDDEN,
            "DEVICE_TYPE_NOT_ALLOWED",
            "Device-Type Enforcement: Hanya perangkat Mobile/Tablet (Android/iOS) yang diizinkan melakukan pairing sebagai Kasir Client.",
        );
    }

    let mut conn = match db.conn.lock() {
        Ok(c) => c,
        Err(_) => return json_error(StatusCode::INTERNAL_SERVER_ERROR, "DB_LOCK", "Database lock error"),
    };

    let code_row: Result<(String, String, i64), rusqlite::Error> = conn.query_row(
        "SELECT outlet_id, expires_at, is_used FROM pairing_codes WHERE code = ?1",
        params![code],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
    );

    let (outlet_id, expires_at_str, is_used) = match code_row {
        Ok(row) => row,
        Err(_) => {
            return json_error(
                StatusCode::BAD_REQUEST,
                "PAIRING_CODE_NOT_FOUND",
                "Kode pairing tidak ditemukan.",
            );
        }
    };

    if is_used != 0 {
        return json_error(
            StatusCode::BAD_REQUEST,
            "PAIRING_CODE_USED",
            "Kode pairing sudah pernah digunakan. Buat kode baru di Owner Hub.",
        );
    }

    let now = chrono::Utc::now();
    let expires_at = chrono::DateTime::parse_from_rfc3339(&expires_at_str)
        .map(|dt| dt.with_timezone(&chrono::Utc))
        .unwrap_or_else(|_| now - chrono::Duration::seconds(1));

    if now > expires_at {
        return json_error(
            StatusCode::BAD_REQUEST,
            "PAIRING_CODE_EXPIRED",
            "Kode pairing sudah kadaluwarsa (lebih dari 10 menit). Buat kode baru di Owner Hub.",
        );
    }

    let outlet: OutletInfoDto = match conn.query_row(
        "SELECT id, name, address, phone, COALESCE(pos_mode, 'fnb') FROM outlets WHERE id = ?1",
        params![outlet_id],
        |r| {
            Ok(OutletInfoDto {
                id: r.get(0)?,
                name: r.get(1)?,
                address: r.get(2)?,
                phone: r.get(3)?,
                pos_mode: r.get(4)?,
            })
        },
    ) {
        Ok(o) => o,
        Err(_) => {
            return json_error(
                StatusCode::INTERNAL_SERVER_ERROR,
                "OUTLET_NOT_FOUND",
                "Outlet tujuan pairing tidak ditemukan.",
            );
        }
    };

    let cfg = get_all_config(&conn).unwrap_or_default();
    let business_name = cfg.get("business_name").cloned().unwrap_or_default();
    let pbjt_rate = cfg
        .get("pbjt_rate")
        .and_then(|v| v.parse::<f64>().ok())
        .unwrap_or(10.0);
    let pbjt_mode = cfg
        .get("pbjt_mode")
        .cloned()
        .unwrap_or_else(|| "exclusive".to_string());

    let device_id = uuid::Uuid::new_v4().to_string();
    let device_token = generate_device_token();
    let device_token_hash = sha256_hex(&device_token);
    let now_str = now.to_rfc3339();

    let tx = match conn.transaction() {
        Ok(t) => t,
        Err(e) => {
            return json_error(
                StatusCode::INTERNAL_SERVER_ERROR,
                "DB_TX_ERROR",
                format!("Gagal memulai transaksi database: {}", e),
            );
        }
    };

    if let Err(e) = tx.execute(
        "INSERT INTO paired_devices (id, outlet_id, device_name, device_os, device_token_hash, last_seen_at, is_revoked, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, 0, ?7)",
        params![
            device_id,
            outlet.id,
            device_name,
            device_os,
            device_token_hash,
            now_str,
            now_str
        ],
    ) {
        return json_error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "DB_INSERT_ERROR",
            format!("Gagal menyimpan perangkat: {}", e),
        );
    }

    if let Err(e) = tx.execute(
        "UPDATE pairing_codes SET is_used = 1 WHERE code = ?1",
        params![code],
    ) {
        return json_error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "DB_UPDATE_ERROR",
            format!("Gagal memperbarui status kode pairing: {}", e),
        );
    }

    let details = serde_json::json!({
        "device_id": device_id,
        "device_name": device_name,
        "device_os": device_os,
        "outlet_id": outlet.id
    })
    .to_string();
    let _ = insert_audit_log(&tx, None, "DEVICE_PAIRED", &details);

    if let Err(e) = tx.commit() {
        return json_error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "DB_COMMIT_ERROR",
            format!("Gagal commit transaksi pairing: {}", e),
        );
    }

    (
        StatusCode::OK,
        Json(PairResponse {
            device_id,
            device_token,
            outlet,
            business_name,
            pbjt_rate,
            pbjt_mode,
        }),
    )
        .into_response()
}

async fn require_device_auth(
    State(db): State<DbState>,
    mut req: Request,
    next: Next,
) -> Response {
    let auth_header = req
        .headers()
        .get(header::AUTHORIZATION)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("");

    let token = match auth_header.strip_prefix("Bearer ") {
        Some(t) if !t.trim().is_empty() => t.trim(),
        _ => {
            return json_error(
                StatusCode::UNAUTHORIZED,
                "MISSING_TOKEN",
                "Header Authorization Bearer token wajib disertakan.",
            );
        }
    };

    let token_hash = sha256_hex(token);

    let lookup_result: Option<(String, String, i64)> = {
        let conn = match db.conn.lock() {
            Ok(c) => c,
            Err(_) => {
                return json_error(
                    StatusCode::INTERNAL_SERVER_ERROR,
                    "DB_LOCK",
                    "Database lock error",
                );
            }
        };

        conn.query_row(
            "SELECT id, outlet_id, is_revoked FROM paired_devices WHERE device_token_hash = ?1",
            params![token_hash],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .ok()
    };

    match lookup_result {
        None => json_error(
            StatusCode::UNAUTHORIZED,
            "INVALID_TOKEN",
            "Token perangkat tidak dikenali.",
        ),
        Some((_, _, is_revoked)) if is_revoked != 0 => json_error(
            StatusCode::UNAUTHORIZED,
            "DEVICE_REVOKED",
            "Akses perangkat ini telah dicabut oleh Owner Hub.",
        ),
        Some((device_id, outlet_id, _)) => {
            // Verifikasi tanda tangan integritas SHA-256 bila header X-Velora-Signature-SHA256 dikirim
            let sig_opt = req
                .headers()
                .get("x-velora-signature-sha256")
                .and_then(|v| v.to_str().ok())
                .map(str::to_string);
            let ts_opt = req
                .headers()
                .get("x-velora-timestamp")
                .and_then(|v| v.to_str().ok())
                .map(str::to_string);

            if let Some(sig) = sig_opt {
                let ts = ts_opt.unwrap_or_default();
                let (parts, body) = req.into_parts();
                let bytes = match axum::body::to_bytes(body, 10 * 1024 * 1024).await {
                    Ok(b) => b,
                    Err(_) => {
                        return json_error(
                            StatusCode::BAD_REQUEST,
                            "BODY_READ_ERROR",
                            "Gagal membaca payload request.",
                        );
                    }
                };
                let raw_str = String::from_utf8_lossy(&bytes);
                if !verify_payload_sha256(&token_hash, &ts, &raw_str, &sig) {
                    return json_error(
                        StatusCode::UNAUTHORIZED,
                        "INVALID_SHA256_SIGNATURE",
                        "Tanda tangan integritas SHA-256 payload tidak valid.",
                    );
                }
                req = Request::from_parts(parts, axum::body::Body::from(bytes));
            }

            req.extensions_mut().insert(AuthenticatedDevice {
                device_id,
                outlet_id,
                token_hash,
            });
            next.run(req).await
        }
    }
}

async fn sync_bootstrap_handler(
    State(db): State<DbState>,
    Extension(auth): Extension<AuthenticatedDevice>,
) -> Response {
    let conn = match db.conn.lock() {
        Ok(c) => c,
        Err(_) => return json_error(StatusCode::INTERNAL_SERVER_ERROR, "DB_LOCK", "Database lock error"),
    };

    let now_str = chrono::Utc::now().to_rfc3339();
    let _ = conn.execute(
        "UPDATE paired_devices SET last_seen_at = ?1 WHERE id = ?2",
        params![now_str, auth.device_id],
    );

    let cfg = get_all_config(&conn).unwrap_or_default();
    let business_name = cfg.get("business_name").cloned().unwrap_or_default();
    let pbjt_rate = cfg
        .get("pbjt_rate")
        .and_then(|v| v.parse::<f64>().ok())
        .unwrap_or(10.0);
    let pbjt_mode = cfg
        .get("pbjt_mode")
        .cloned()
        .unwrap_or_else(|| "exclusive".to_string());

    let outlet = match conn.query_row(
        "SELECT id, name, address, phone, COALESCE(pos_mode, 'fnb') FROM outlets WHERE id = ?1",
        params![auth.outlet_id],
        |r| {
            Ok(OutletInfoDto {
                id: r.get(0)?,
                name: r.get(1)?,
                address: r.get(2)?,
                phone: r.get(3)?,
                pos_mode: r.get(4)?,
            })
        },
    ) {
        Ok(o) => o,
        Err(_) => {
            return json_error(
                StatusCode::NOT_FOUND,
                "OUTLET_NOT_FOUND",
                "Data outlet tidak ditemukan.",
            );
        }
    };

    let categories: Vec<CategorySyncDto> = conn
        .prepare(
            "SELECT id, outlet_id, name, sort_order, is_active, created_at
             FROM categories WHERE outlet_id = ?1 AND is_active = 1 ORDER BY sort_order ASC, name ASC",
        )
        .and_then(|mut stmt| {
            let rows = stmt.query_map(params![auth.outlet_id], |r| {
                Ok(CategorySyncDto {
                    id: r.get(0)?,
                    outlet_id: r.get(1)?,
                    name: r.get(2)?,
                    sort_order: r.get(3)?,
                    is_active: r.get(4)?,
                    created_at: r.get(5)?,
                })
            })?;
            Ok(rows.filter_map(Result::ok).collect())
        })
        .unwrap_or_default();

    let products: Vec<ProductSyncDto> = conn
        .prepare(
            "SELECT id, outlet_id, category_id, sku, name, price, cost_price, stock, is_active, updated_at
             FROM products WHERE outlet_id = ?1 AND is_active = 1 ORDER BY name ASC",
        )
        .and_then(|mut stmt| {
            let rows = stmt.query_map(params![auth.outlet_id], |r| {
                Ok(ProductSyncDto {
                    id: r.get(0)?,
                    outlet_id: r.get(1)?,
                    category_id: r.get(2)?,
                    sku: r.get(3)?,
                    name: r.get(4)?,
                    price: r.get(5)?,
                    cost_price: r.get(6)?,
                    stock: r.get(7)?,
                    is_active: r.get(8)?,
                    updated_at: r.get(9)?,
                })
            })?;
            Ok(rows.filter_map(Result::ok).collect())
        })
        .unwrap_or_default();

    let users: Vec<UserSyncDto> = conn
        .prepare(
            "SELECT id, outlet_id, name, role, pin_hash, permissions_json, is_active, created_at
             FROM users WHERE outlet_id = ?1 AND is_active = 1",
        )
        .and_then(|mut stmt| {
            let rows = stmt.query_map(params![auth.outlet_id], |r| {
                Ok(UserSyncDto {
                    id: r.get(0)?,
                    outlet_id: r.get(1)?,
                    name: r.get(2)?,
                    role: r.get(3)?,
                    pin_hash: r.get(4)?,
                    permissions_json: r.get(5)?,
                    is_active: r.get(6)?,
                    created_at: r.get(7)?,
                })
            })?;
            Ok(rows.filter_map(Result::ok).collect())
        })
        .unwrap_or_default();

    let qris_configs: Vec<QrisConfigSyncDto> = conn
        .prepare(
            "SELECT id, outlet_id, mode, raw_emvco_payload, merchant_name, api_config_json, updated_at
             FROM qris_configs WHERE outlet_id = ?1",
        )
        .and_then(|mut stmt| {
            let rows = stmt.query_map(params![auth.outlet_id], |r| {
                Ok(QrisConfigSyncDto {
                    id: r.get(0)?,
                    outlet_id: r.get(1)?,
                    mode: r.get(2)?,
                    raw_emvco_payload: r.get(3)?,
                    merchant_name: r.get(4)?,
                    api_config_json: r.get(5)?,
                    updated_at: r.get(6)?,
                })
            })?;
            Ok(rows.filter_map(Result::ok).collect())
        })
        .unwrap_or_default();

    (
        StatusCode::OK,
        Json(BootstrapResponse {
            business_name,
            pbjt_rate,
            pbjt_mode,
            outlet,
            categories,
            products,
            users,
            qris_configs,
        }),
    )
        .into_response()
}

async fn sync_transactions_handler(
    State(db): State<DbState>,
    Extension(auth): Extension<AuthenticatedDevice>,
    Json(req): Json<SyncTransactionsRequest>,
) -> Response {
    let mut conn = match db.conn.lock() {
        Ok(c) => c,
        Err(_) => {
            return json_error(
                StatusCode::INTERNAL_SERVER_ERROR,
                "DB_LOCK",
                "Database lock error",
            );
        }
    };

    let now_str = chrono::Utc::now().to_rfc3339();
    let _ = conn.execute(
        "UPDATE paired_devices SET last_seen_at = ?1 WHERE id = ?2",
        params![now_str, auth.device_id],
    );

    let tx = match conn.transaction() {
        Ok(t) => t,
        Err(e) => {
            return json_error(
                StatusCode::INTERNAL_SERVER_ERROR,
                "DB_TX_ERROR",
                format!("Gagal memulai transaksi sync: {}", e),
            );
        }
    };

    let mut synced_count = 0usize;

    for t in &req.transactions {
        let outlet_id = if t.outlet_id.is_empty() {
            auth.outlet_id.as_str()
        } else {
            t.outlet_id.as_str()
        };

        let inserted = tx
            .execute(
                "INSERT OR IGNORE INTO transactions
                 (id, outlet_id, shift_id, cashier_id, receipt_no, subtotal, discount_amount, pbjt_amount, total_amount, payment_method, status, created_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
                params![
                    t.id,
                    outlet_id,
                    t.shift_id,
                    t.cashier_id,
                    t.receipt_no,
                    t.subtotal,
                    t.discount_amount,
                    t.pbjt_amount,
                    t.total_amount,
                    t.payment_method,
                    t.status,
                    t.created_at
                ],
            )
            .unwrap_or(0);

        for item in &t.items {
            let _ = tx.execute(
                "INSERT OR IGNORE INTO transaction_items
                 (id, transaction_id, product_id, product_name, qty, unit_price, subtotal)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                params![
                    item.id,
                    t.id,
                    item.product_id,
                    item.product_name,
                    item.qty,
                    item.unit_price,
                    item.subtotal
                ],
            );

            // Kurangi stok produk & bahan baku resep (Mode Pro) di Owner Hub hanya jika transaksi baru masuk (idempoten)
            if inserted > 0 {
                if let Some(ref pid) = item.product_id {
                    let _ = tx.execute(
                        "UPDATE products SET stock = MAX(0, stock - ?1), updated_at = ?2 WHERE id = ?3",
                        params![item.qty, now_str, pid],
                    );
                    crate::db::deduct_pro_recipe_ingredients(&tx, pid, item.qty);
                }
            }
        }

        // Masukkan ke sync_outbox secara idempoten (persiapan Selective Sync Pemda Fase 6)
        let already_in_outbox: i64 = tx
            .query_row(
                "SELECT COUNT(*) FROM sync_outbox WHERE entity_type = 'transaction' AND entity_id = ?1",
                params![t.id],
                |r| r.get(0),
            )
            .unwrap_or(0);

        if already_in_outbox == 0 {
            let outbox_id = uuid::Uuid::new_v4().to_string();
            let outbox_payload = serde_json::json!({
                "transaction_id": t.id,
                "outlet_id": outlet_id,
                "receipt_no": t.receipt_no,
                "subtotal": t.subtotal,
                "discount_amount": t.discount_amount,
                "pbjt_amount": t.pbjt_amount,
                "total_amount": t.total_amount,
                "payment_method": t.payment_method,
                "status": t.status,
                "created_at": t.created_at
            })
            .to_string();

            let _ = tx.execute(
                "INSERT INTO sync_outbox (id, entity_type, entity_id, payload_json, status, retry_count, created_at)
                 VALUES (?1, 'transaction', ?2, ?3, 'pending', 0, ?4)",
                params![outbox_id, t.id, outbox_payload, now_str],
            );
        }

        synced_count += 1;
    }

    if let Err(e) = tx.commit() {
        return json_error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "DB_COMMIT_ERROR",
            format!("Gagal commit sync transaksi: {}", e),
        );
    }

    (
        StatusCode::OK,
        Json(SyncAckResponse {
            status: "ok".to_string(),
            synced_count,
        }),
    )
        .into_response()
}

async fn sync_shifts_handler(
    State(db): State<DbState>,
    Extension(auth): Extension<AuthenticatedDevice>,
    Json(shift): Json<ShiftSyncDto>,
) -> Response {
    let mut conn = match db.conn.lock() {
        Ok(c) => c,
        Err(_) => {
            return json_error(
                StatusCode::INTERNAL_SERVER_ERROR,
                "DB_LOCK",
                "Database lock error",
            );
        }
    };

    let now_str = chrono::Utc::now().to_rfc3339();
    let _ = conn.execute(
        "UPDATE paired_devices SET last_seen_at = ?1 WHERE id = ?2",
        params![now_str, auth.device_id],
    );

    let tx = match conn.transaction() {
        Ok(t) => t,
        Err(e) => {
            return json_error(
                StatusCode::INTERNAL_SERVER_ERROR,
                "DB_TX_ERROR",
                format!("Gagal memulai transaksi sync shift: {}", e),
            );
        }
    };

    let outlet_id = if shift.outlet_id.is_empty() {
        auth.outlet_id.as_str()
    } else {
        shift.outlet_id.as_str()
    };

    if let Err(e) = tx.execute(
        "INSERT INTO shifts (id, outlet_id, cashier_id, opened_at, closed_at, opening_cash, expected_cash, actual_cash, status)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
         ON CONFLICT(id) DO UPDATE SET
            closed_at = excluded.closed_at,
            expected_cash = excluded.expected_cash,
            actual_cash = excluded.actual_cash,
            status = excluded.status",
        params![
            shift.id,
            outlet_id,
            shift.cashier_id,
            shift.opened_at,
            shift.closed_at,
            shift.opening_cash,
            shift.expected_cash,
            shift.actual_cash,
            shift.status
        ],
    ) {
        return json_error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "DB_SHIFT_ERROR",
            format!("Gagal menyimpan shift: {}", e),
        );
    }

    for mv in &shift.cash_movements {
        let _ = tx.execute(
            "INSERT OR IGNORE INTO shift_cash_movements (id, shift_id, type, amount, note, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![mv.id, shift.id, mv.movement_type, mv.amount, mv.note, mv.created_at],
        );
    }

    if let Err(e) = tx.commit() {
        return json_error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "DB_COMMIT_ERROR",
            format!("Gagal commit sync shift: {}", e),
        );
    }

    (
        StatusCode::OK,
        Json(SyncAckResponse {
            status: "ok".to_string(),
            synced_count: 1,
        }),
    )
        .into_response()
}

async fn sync_void_handler(
    State(db): State<DbState>,
    Extension(auth): Extension<AuthenticatedDevice>,
    Json(req): Json<VoidSyncRequest>,
) -> Response {
    let status_norm = req.status.trim().to_lowercase();
    if status_norm != "void" && status_norm != "refund" {
        return json_error(
            StatusCode::BAD_REQUEST,
            "INVALID_VOID_STATUS",
            "Status harus 'void' atau 'refund'.",
        );
    }

    let mut conn = match db.conn.lock() {
        Ok(c) => c,
        Err(_) => {
            return json_error(
                StatusCode::INTERNAL_SERVER_ERROR,
                "DB_LOCK",
                "Database lock error",
            );
        }
    };

    let now_str = chrono::Utc::now().to_rfc3339();
    let _ = conn.execute(
        "UPDATE paired_devices SET last_seen_at = ?1 WHERE id = ?2",
        params![now_str, auth.device_id],
    );

    let tx = match conn.transaction() {
        Ok(t) => t,
        Err(e) => {
            return json_error(
                StatusCode::INTERNAL_SERVER_ERROR,
                "DB_TX_ERROR",
                format!("Gagal memulai transaksi sync void: {}", e),
            );
        }
    };

    let _ = tx.execute(
        "UPDATE transactions SET status = ?1 WHERE id = ?2",
        params![status_norm, req.transaction_id],
    );

    let audit_id = req
        .audit_log_id
        .clone()
        .unwrap_or_else(|| uuid::Uuid::new_v4().to_string());
    let details = serde_json::json!({
        "transaction_id": req.transaction_id,
        "action": status_norm,
        "reason": req.reason,
        "source_device_id": auth.device_id
    })
    .to_string();

    let _ = tx.execute(
        "INSERT OR IGNORE INTO audit_logs (id, user_id, action, details_json, created_at)
         VALUES (?1, ?2, 'TRANSACTION_VOID_REFUND', ?3, ?4)",
        params![audit_id, req.owner_id, details, req.created_at],
    );

    // Catat void_log ke sync_outbox secara idempoten (untuk PBJT Selective Sync)
    let already_outbox: i64 = tx
        .query_row(
            "SELECT COUNT(*) FROM sync_outbox WHERE entity_type = 'void_log' AND entity_id = ?1",
            params![req.transaction_id],
            |r| r.get(0),
        )
        .unwrap_or(0);

    if already_outbox == 0 {
        let outbox_id = uuid::Uuid::new_v4().to_string();
        let outbox_payload = serde_json::json!({
            "transaction_id": req.transaction_id,
            "status": status_norm,
            "reason": req.reason,
            "created_at": req.created_at
        })
        .to_string();
        let _ = tx.execute(
            "INSERT INTO sync_outbox (id, entity_type, entity_id, payload_json, status, retry_count, created_at)
             VALUES (?1, 'void_log', ?2, ?3, 'pending', 0, ?4)",
            params![outbox_id, req.transaction_id, outbox_payload, now_str],
        );
    }

    if let Err(e) = tx.commit() {
        return json_error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "DB_COMMIT_ERROR",
            format!("Gagal commit sync void: {}", e),
        );
    }

    (
        StatusCode::OK,
        Json(SyncAckResponse {
            status: "ok".to_string(),
            synced_count: 1,
        }),
    )
        .into_response()
}
