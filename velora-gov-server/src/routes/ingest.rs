use crate::auth::sha256_hex;
use crate::state::AppState;
use axum::{
    extract::State,
    http::{header, HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    Json,
};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use uuid::Uuid;

#[derive(Debug, Deserialize)]
pub struct VerifyMerchantRequest {
    pub npwpd: String,
    pub pbjt_sector: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct VerifyMerchantResponse {
    pub verified: bool,
    pub region_name: String,
    pub merchant_name: String,
    pub npwpd: String,
}

#[derive(Debug, Deserialize)]
pub struct GovTransactionItemIn {
    pub product_name: String,
    pub qty: f64,
    pub unit_price: f64,
    pub subtotal: f64,
}

#[derive(Debug, Deserialize)]
pub struct GovTransactionIn {
    pub idempotency_key: String,
    #[serde(default)]
    pub npwpd: String,
    pub outlet_id: String,
    #[serde(default)]
    pub outlet_name: String,
    #[serde(default)]
    pub pbjt_sector: String,
    pub receipt_no: String,
    pub created_at: String,
    pub subtotal: f64,
    pub discount_amount: f64,
    pub pbjt_rate: f64,
    pub pbjt_amount: f64,
    pub total_amount: f64,
    pub payment_method: String,
    pub status: String,
    #[serde(default)]
    pub items: Vec<GovTransactionItemIn>,
}

#[derive(Debug, Deserialize)]
pub struct GovVoidIn {
    pub idempotency_key: String,
    #[serde(default)]
    #[allow(dead_code)]
    pub npwpd: String,
    #[serde(default)]
    #[allow(dead_code)]
    pub outlet_id: String,
    pub transaction_id: String,
    pub receipt_no: String,
    pub action: String,
    #[serde(default)]
    pub reason: String,
    pub timestamp: String,
}

#[derive(Debug, Deserialize)]
#[serde(tag = "entity_type", content = "data")]
pub enum IngestEvent {
    #[serde(rename = "transaction")]
    Transaction(GovTransactionIn),
    #[serde(rename = "void_log")]
    VoidLog(GovVoidIn),
}

#[derive(Debug, Deserialize)]
pub struct IngestBatchRequest {
    #[serde(default)]
    pub npwpd: String,
    #[serde(default)]
    pub events: Vec<IngestEvent>,
    #[serde(default)]
    pub items: Vec<IngestEvent>,
}

#[derive(Debug, Serialize)]
pub struct IngestBatchResponse {
    pub status: String,
    pub ingested_transactions: usize,
    pub ingested_voids: usize,
}

fn extract_bearer(headers: &HeaderMap) -> Option<String> {
    headers
        .get(header::AUTHORIZATION)
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.strip_prefix("Bearer "))
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
}

fn err_resp(status: StatusCode, code: &str, message: impl Into<String>) -> Response {
    (
        status,
        Json(serde_json::json!({ "error": code, "message": message.into() })),
    )
        .into_response()
}

/// POST /api/v1/merchants/verify — Dipanggil oleh Owner Hub Fase 6 saat Pairing Server Pemda.
pub async fn verify_merchant(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(req): Json<VerifyMerchantRequest>,
) -> Response {
    let token = match extract_bearer(&headers) {
        Some(t) => t,
        None => {
            return err_resp(
                StatusCode::UNAUTHORIZED,
                "MISSING_TOKEN",
                "Header Authorization Bearer API token wajib disertakan.",
            );
        }
    };

    let token_hash = sha256_hex(&token);
    let clean_npwpd = req.npwpd.trim();

    let row: Option<(Uuid, String, String, String, String)> = sqlx::query_as(
        "SELECT m.id, m.business_name, m.npwpd, m.status, r.name
         FROM merchants m
         INNER JOIN regions r ON r.id = m.region_id
         WHERE m.npwpd = $1 AND m.api_token_hash = $2",
    )
    .bind(clean_npwpd)
    .bind(&token_hash)
    .fetch_optional(&state.db)
    .await
    .unwrap_or(None);

    let (merchant_id, merchant_name, npwpd, status, region_name) = match row {
        Some(r) => r,
        None => {
            return err_resp(
                StatusCode::UNAUTHORIZED,
                "INVALID_MERCHANT_CREDENTIALS",
                "NPWPD atau API Token tidak cocok dengan data Wajib Pajak terdaftar.",
            );
        }
    };

    if status != "active" {
        return err_resp(
            StatusCode::FORBIDDEN,
            "MERCHANT_SUSPENDED",
            "Status Wajib Pajak sedang ditangguhkan (suspended). Hubungi Bapenda.",
        );
    }

    if let Some(sector) = req.pbjt_sector.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        let _ = sqlx::query("UPDATE merchants SET pbjt_sector = $1 WHERE id = $2")
            .bind(sector)
            .bind(merchant_id)
            .execute(&state.db)
            .await;
    }

    (
        StatusCode::OK,
        Json(VerifyMerchantResponse {
            verified: true,
            region_name,
            merchant_name,
            npwpd,
        }),
    )
        .into_response()
}

/// POST /api/v1/ingest/batch — Menerima batch Selective Sync transaksi & void_log dari Owner Hub Fase 6.
/// Memverifikasi integritas payload menggunakan SHA-256 (`X-Velora-Signature-SHA256`).
pub async fn ingest_batch(
    State(state): State<AppState>,
    headers: HeaderMap,
    body_bytes: axum::body::Bytes,
) -> Response {
    let token = match extract_bearer(&headers) {
        Some(t) => t,
        None => {
            return err_resp(
                StatusCode::UNAUTHORIZED,
                "MISSING_TOKEN",
                "Header Authorization Bearer API token wajib disertakan.",
            );
        }
    };

    let raw_body = String::from_utf8_lossy(&body_bytes);
    let req: IngestBatchRequest = match serde_json::from_str(&raw_body) {
        Ok(r) => r,
        Err(e) => {
            return err_resp(
                StatusCode::BAD_REQUEST,
                "INVALID_JSON",
                format!("Payload JSON tidak valid: {}", e),
            );
        }
    };

    let header_npwpd = headers
        .get("X-Velora-NPWPD")
        .and_then(|v| v.to_str().ok())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| req.npwpd.trim().to_string());

    if header_npwpd.is_empty() {
        return err_resp(
            StatusCode::BAD_REQUEST,
            "MISSING_NPWPD",
            "Header X-Velora-NPWPD wajib disertakan.",
        );
    }

    let token_hash = sha256_hex(&token);

    // Verifikasi tanda tangan SHA-256 payload bila disertakan oleh Owner Hub
    if let Some(provided_sig) = headers
        .get("X-Velora-Signature-SHA256")
        .and_then(|v| v.to_str().ok())
    {
        let ts = headers
            .get("X-Velora-Timestamp")
            .and_then(|v| v.to_str().ok())
            .unwrap_or("");
        let expected_sig = sha256_hex(&format!("{}:{}:{}", token_hash, ts, raw_body));
        if !expected_sig.eq_ignore_ascii_case(provided_sig.trim()) {
            return err_resp(
                StatusCode::UNAUTHORIZED,
                "INVALID_SHA256_SIGNATURE",
                "Verifikasi integritas SHA-256 payload gagal.",
            );
        }
    }

    let merchant_row: Option<(Uuid, String, String, String)> = sqlx::query_as(
        "SELECT id, business_name, pbjt_sector, status
         FROM merchants WHERE npwpd = $1 AND api_token_hash = $2",
    )
    .bind(&header_npwpd)
    .bind(&token_hash)
    .fetch_optional(&state.db)
    .await
    .unwrap_or(None);

    let (merchant_id, business_name, default_sector, status) = match merchant_row {
        Some(r) => r,
        None => {
            return err_resp(
                StatusCode::UNAUTHORIZED,
                "INVALID_MERCHANT_TOKEN",
                "Autentikasi merchant gagal.",
            );
        }
    };

    if status != "active" {
        return err_resp(
            StatusCode::FORBIDDEN,
            "MERCHANT_SUSPENDED",
            "Akun Wajib Pajak sedang ditangguhkan.",
        );
    }

    let all_events: Vec<IngestEvent> = if !req.events.is_empty() {
        req.events
    } else {
        req.items
    };

    let mut tx_count = 0usize;
    let mut void_count = 0usize;

    for ev in all_events {
        match ev {
            IngestEvent::Transaction(t) => {
                // Pastikan payload NPWPD (jika diisi) cocok dengan NPWPD terautentikasi
                if !t.npwpd.trim().is_empty() && t.npwpd.trim() != header_npwpd {
                    continue;
                }
                let tx_time = DateTime::parse_from_rfc3339(&t.created_at)
                    .map(|dt| dt.with_timezone(&Utc))
                    .unwrap_or_else(|_| Utc::now());
                let sector = if t.pbjt_sector.trim().is_empty() {
                    default_sector.clone()
                } else {
                    t.pbjt_sector
                };
                let items_json: Value = serde_json::to_value(
                    t.items
                        .iter()
                        .map(|i| {
                            serde_json::json!({
                                "product_name": i.product_name,
                                "qty": i.qty,
                                "unit_price": i.unit_price,
                                "subtotal": i.subtotal
                            })
                        })
                        .collect::<Vec<_>>(),
                )
                .unwrap_or_else(|_| serde_json::json!([]));

                let res = sqlx::query(
                    "INSERT INTO ingested_transactions
                     (idempotency_key, merchant_id, npwpd, outlet_id, outlet_name, pbjt_sector, receipt_no,
                      transaction_at, subtotal, discount_amount, pbjt_rate, pbjt_amount, total_amount,
                      payment_method, status, items_json)
                     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
                     ON CONFLICT (idempotency_key) DO NOTHING",
                )
                .bind(&t.idempotency_key)
                .bind(merchant_id)
                .bind(&header_npwpd)
                .bind(&t.outlet_id)
                .bind(&t.outlet_name)
                .bind(&sector)
                .bind(&t.receipt_no)
                .bind(tx_time)
                .bind(t.subtotal)
                .bind(t.discount_amount)
                .bind(t.pbjt_rate)
                .bind(t.pbjt_amount)
                .bind(t.total_amount)
                .bind(&t.payment_method)
                .bind(&t.status)
                .bind(items_json)
                .execute(&state.db)
                .await;

                if res.is_ok() {
                    tx_count += 1;
                }
            }
            IngestEvent::VoidLog(v) => {
                let occurred_at = DateTime::parse_from_rfc3339(&v.timestamp)
                    .map(|dt| dt.with_timezone(&Utc))
                    .unwrap_or_else(|_| Utc::now());

                let res = sqlx::query(
                    "INSERT INTO ingested_void_logs
                     (idempotency_key, merchant_id, transaction_id, receipt_no, action, reason, occurred_at)
                     VALUES ($1, $2, $3, $4, $5, $6, $7)
                     ON CONFLICT (idempotency_key) DO NOTHING",
                )
                .bind(&v.idempotency_key)
                .bind(merchant_id)
                .bind(&v.transaction_id)
                .bind(&v.receipt_no)
                .bind(&v.action)
                .bind(&v.reason)
                .bind(occurred_at)
                .execute(&state.db)
                .await;

                // Perbarui status transaksi terkait di ingested_transactions bila ada
                let _ = sqlx::query(
                    "UPDATE ingested_transactions SET status = $1
                     WHERE merchant_id = $2 AND receipt_no = $3",
                )
                .bind(&v.action)
                .bind(merchant_id)
                .bind(&v.receipt_no)
                .execute(&state.db)
                .await;

                if res.is_ok() {
                    void_count += 1;
                }
            }
        }
    }

    // Perbarui last_sync_at Wajib Pajak
    let _ = sqlx::query("UPDATE merchants SET last_sync_at = NOW() WHERE id = $1")
        .bind(merchant_id)
        .execute(&state.db)
        .await;

    // Deteksi anomali ringan: rasio void hari ini > 15% (minimal 5 transaksi)
    if let Ok((total_today, void_today)) = sqlx::query_as::<_, (i64, i64)>(
        "SELECT
            COUNT(*),
            COALESCE(SUM(CASE WHEN status IN ('void', 'refund') THEN 1 ELSE 0 END), 0)
         FROM ingested_transactions
         WHERE merchant_id = $1 AND transaction_at >= CURRENT_DATE",
    )
    .bind(merchant_id)
    .fetch_one(&state.db)
    .await
    {
        if total_today >= 5 && (void_today as f64 / total_today as f64) > 0.15 {
            let pct = (void_today as f64 / total_today as f64) * 100.0;
            let already_alerted: i64 = sqlx::query_scalar(
                "SELECT COUNT(*) FROM compliance_alerts
                 WHERE merchant_id = $1 AND alert_type = 'high_void_rate'
                   AND is_resolved = FALSE AND created_at >= CURRENT_DATE",
            )
            .bind(merchant_id)
            .fetch_one(&state.db)
            .await
            .unwrap_or(0);

            if already_alerted == 0 {
                let msg = format!(
                    "Rasio Void/Refund tinggi pada {} hari ini: {}/{} transaksi ({:.1}%).",
                    business_name, void_today, total_today, pct
                );
                let _ = sqlx::query(
                    "INSERT INTO compliance_alerts (merchant_id, alert_type, severity, message)
                     VALUES ($1, 'high_void_rate', 'high', $2)",
                )
                .bind(merchant_id)
                .bind(msg)
                .execute(&state.db)
                .await;
            }
        }
    }

    (
        StatusCode::OK,
        Json(IngestBatchResponse {
            status: "ok".to_string(),
            ingested_transactions: tx_count,
            ingested_voids: void_count,
        }),
    )
        .into_response()
}
