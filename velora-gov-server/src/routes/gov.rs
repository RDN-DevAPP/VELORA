use crate::auth::{parse_uuid, sha256_hex, JwtClaims};
use crate::state::AppState;
use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    response::{IntoResponse, Response},
    Extension, Json,
};
use chrono::{DateTime, Utc};
use rand::Rng;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use uuid::Uuid;

#[derive(Debug, Deserialize)]
pub struct MerchantsQuery {
    pub sector: Option<String>,
    pub district: Option<String>,
    pub sync_status: Option<String>, // online | idle | offline
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MerchantListItemDto {
    pub id: String,
    pub npwpd: String,
    pub business_name: String,
    pub owner_name: String,
    pub pbjt_sector: String,
    pub district: String,
    pub address: String,
    pub status: String,
    pub last_sync_at: Option<String>,
    pub sync_health: String, // online | idle | offline
    pub month_pbjt: f64,
    pub month_tx_count: i64,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateMerchantRequest {
    pub npwpd: String,
    pub business_name: String,
    pub owner_name: String,
    pub pbjt_sector: String,
    pub district: String,
    pub address: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateMerchantResponse {
    pub id: String,
    pub npwpd: String,
    pub business_name: String,
    pub pbjt_sector: String,
    pub api_token: String,
    pub server_url: String,
}

#[derive(Debug, Deserialize)]
pub struct UpdateMerchantStatusRequest {
    pub status: String, // active | suspended
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ComplianceAlertDto {
    pub id: String,
    pub merchant_id: String,
    pub merchant_name: String,
    pub npwpd: String,
    pub alert_type: String,
    pub severity: String,
    pub message: String,
    pub is_resolved: bool,
    pub created_at: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PbjtSectorDto {
    pub id: String,
    pub name: String,
    pub default_rate: f64,
    pub updated_at: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SectorsConfigResponse {
    pub region_name: String,
    pub target_pad_yearly: f64,
    pub sectors: Vec<PbjtSectorDto>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateSectorRateRequest {
    pub default_rate: f64,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateTargetPadRequest {
    pub target_pad_yearly: f64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AuditLogDto {
    pub id: String,
    pub actor_name: String,
    pub actor_role: String,
    pub action: String,
    pub target_entity: String,
    pub details_json: Value,
    pub created_at: String,
}

fn generate_merchant_api_token() -> String {
    let mut bytes = [0u8; 24];
    rand::thread_rng().fill(&mut bytes);
    format!("vlr_gov_{}", hex::encode(bytes))
}

async fn write_audit(
    state: &AppState,
    claims: &JwtClaims,
    action: &str,
    target_entity: &str,
    details: Value,
) {
    let actor_uuid = parse_uuid(&claims.sub).ok();
    let _ = sqlx::query(
        "INSERT INTO gov_audit_logs (actor_id, actor_role, action, target_entity, details_json)
         VALUES ($1, $2, $3, $4, $5)",
    )
    .bind(actor_uuid)
    .bind(&claims.role)
    .bind(action)
    .bind(target_entity)
    .bind(details)
    .execute(&state.db)
    .await;
}

/// GET /api/v1/gov/merchants
pub async fn list_merchants(
    State(state): State<AppState>,
    Extension(claims): Extension<JwtClaims>,
    Query(q): Query<MerchantsQuery>,
) -> Response {
    let region_id = match parse_uuid(&claims.region_id) {
        Ok(u) => u,
        Err(e) => return (StatusCode::BAD_REQUEST, Json(serde_json::json!({ "error": e }))).into_response(),
    };

    let rows: Vec<(
        Uuid,
        String,
        String,
        String,
        String,
        String,
        String,
        String,
        Option<DateTime<Utc>>,
        f64,
        i64,
    )> = sqlx::query_as(
        "SELECT m.id, m.npwpd, m.business_name, m.owner_name, m.pbjt_sector, m.district, m.address,
                m.status, m.last_sync_at,
                COALESCE(SUM(CASE WHEN t.status = 'paid' AND t.transaction_at >= date_trunc('month', NOW()) THEN t.pbjt_amount::float8 ELSE 0 END), 0),
                COALESCE(SUM(CASE WHEN t.status = 'paid' AND t.transaction_at >= date_trunc('month', NOW()) THEN 1 ELSE 0 END), 0)
         FROM merchants m
         LEFT JOIN ingested_transactions t ON t.merchant_id = m.id
         WHERE m.region_id = $1
         GROUP BY m.id
         ORDER BY m.created_at DESC",
    )
    .bind(region_id)
    .fetch_all(&state.db)
    .await
    .unwrap_or_default();

    let now = Utc::now();
    let sector_filter = q.sector.unwrap_or_default().trim().to_lowercase();
    let district_filter = q.district.unwrap_or_default().trim().to_lowercase();
    let sync_filter = q.sync_status.unwrap_or_default().trim().to_lowercase();

    let items: Vec<MerchantListItemDto> = rows
        .into_iter()
        .map(
            |(id, npwpd, business_name, owner_name, pbjt_sector, district, address, status, last_sync, month_pbjt, month_tx_count)| {
                let sync_health = match last_sync {
                    None => "offline".to_string(),
                    Some(ts) => {
                        let hours = (now - ts).num_hours();
                        if hours <= 24 {
                            "online".to_string()
                        } else if hours <= 72 {
                            "idle".to_string()
                        } else {
                            "offline".to_string()
                        }
                    }
                };
                MerchantListItemDto {
                    id: id.to_string(),
                    npwpd,
                    business_name,
                    owner_name,
                    pbjt_sector,
                    district,
                    address,
                    status,
                    last_sync_at: last_sync.map(|d| d.to_rfc3339()),
                    sync_health,
                    month_pbjt,
                    month_tx_count,
                }
            },
        )
        .filter(|m| {
            let match_sec = sector_filter.is_empty()
                || sector_filter == "all"
                || m.pbjt_sector.to_lowercase() == sector_filter;
            let match_dist = district_filter.is_empty()
                || district_filter == "all"
                || m.district.to_lowercase().contains(&district_filter);
            let match_sync = sync_filter.is_empty()
                || sync_filter == "all"
                || m.sync_health == sync_filter;
            match_sec && match_dist && match_sync
        })
        .collect();

    (StatusCode::OK, Json(items)).into_response()
}

/// POST /api/v1/gov/merchants — Daftarkan Wajib Pajak baru & hasilkan API Token sekali tampil.
pub async fn create_merchant(
    State(state): State<AppState>,
    Extension(claims): Extension<JwtClaims>,
    Json(req): Json<CreateMerchantRequest>,
) -> Response {
    if !matches!(claims.role.as_str(), "super_admin" | "analis") {
        return (
            StatusCode::FORBIDDEN,
            Json(serde_json::json!({ "error": "FORBIDDEN", "message": "Hanya Super Admin atau Analis yang dapat mendaftarkan Wajib Pajak." })),
        )
            .into_response();
    }

    let region_id = match parse_uuid(&claims.region_id) {
        Ok(u) => u,
        Err(e) => return (StatusCode::BAD_REQUEST, Json(serde_json::json!({ "error": e }))).into_response(),
    };

    let clean_npwpd = req.npwpd.trim();
    let clean_name = req.business_name.trim();
    if clean_npwpd.is_empty() || clean_name.is_empty() {
        return (
            StatusCode::BAD_REQUEST,
            Json(serde_json::json!({ "error": "INVALID_INPUT", "message": "NPWPD dan Nama Usaha wajib diisi." })),
        )
            .into_response();
    }

    let api_token = generate_merchant_api_token();
    let api_token_hash = sha256_hex(&api_token);

    let inserted: Result<Uuid, sqlx::Error> = sqlx::query_scalar(
        "INSERT INTO merchants (region_id, npwpd, business_name, owner_name, pbjt_sector, district, address, api_token_hash, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'active')
         RETURNING id",
    )
    .bind(region_id)
    .bind(clean_npwpd)
    .bind(clean_name)
    .bind(req.owner_name.trim())
    .bind(req.pbjt_sector.trim())
    .bind(req.district.trim())
    .bind(req.address.as_deref().unwrap_or("").trim())
    .bind(&api_token_hash)
    .fetch_one(&state.db)
    .await;

    match inserted {
        Ok(id) => {
            write_audit(
                &state,
                &claims,
                "MERCHANT_REGISTERED",
                &id.to_string(),
                serde_json::json!({ "npwpd": clean_npwpd, "business_name": clean_name }),
            )
            .await;

            (
                StatusCode::CREATED,
                Json(CreateMerchantResponse {
                    id: id.to_string(),
                    npwpd: clean_npwpd.to_string(),
                    business_name: clean_name.to_string(),
                    pbjt_sector: req.pbjt_sector.trim().to_string(),
                    api_token,
                    server_url: state.public_base_url.clone(),
                }),
            )
                .into_response()
        }
        Err(e) => (
            StatusCode::CONFLICT,
            Json(serde_json::json!({ "error": "CREATE_FAILED", "message": format!("Gagal mendaftarkan Wajib Pajak (NPWPD mungkin sudah terdaftar): {}", e) })),
        )
            .into_response(),
    }
}

/// PATCH /api/v1/gov/merchants/:id/status
pub async fn update_merchant_status(
    State(state): State<AppState>,
    Extension(claims): Extension<JwtClaims>,
    Path(id_str): Path<String>,
    Json(req): Json<UpdateMerchantStatusRequest>,
) -> Response {
    if !matches!(claims.role.as_str(), "super_admin" | "auditor") {
        return (
            StatusCode::FORBIDDEN,
            Json(serde_json::json!({ "error": "FORBIDDEN", "message": "Izin tidak mencukupi untuk mengubah status Wajib Pajak." })),
        )
            .into_response();
    }

    let status = req.status.trim().to_lowercase();
    if status != "active" && status != "suspended" {
        return (
            StatusCode::BAD_REQUEST,
            Json(serde_json::json!({ "error": "INVALID_STATUS", "message": "Status harus 'active' atau 'suspended'." })),
        )
            .into_response();
    }

    let id = match parse_uuid(&id_str) {
        Ok(u) => u,
        Err(e) => return (StatusCode::BAD_REQUEST, Json(serde_json::json!({ "error": e }))).into_response(),
    };

    let _ = sqlx::query("UPDATE merchants SET status = $1 WHERE id = $2")
        .bind(&status)
        .bind(id)
        .execute(&state.db)
        .await;

    write_audit(
        &state,
        &claims,
        "MERCHANT_STATUS_CHANGED",
        &id_str,
        serde_json::json!({ "new_status": status }),
    )
    .await;

    (StatusCode::OK, Json(serde_json::json!({ "status": status }))).into_response()
}

/// GET /api/v1/gov/alerts
pub async fn list_alerts(
    State(state): State<AppState>,
    Extension(claims): Extension<JwtClaims>,
) -> Response {
    let region_id = match parse_uuid(&claims.region_id) {
        Ok(u) => u,
        Err(e) => return (StatusCode::BAD_REQUEST, Json(serde_json::json!({ "error": e }))).into_response(),
    };

    let rows: Vec<(Uuid, Uuid, String, String, String, String, String, bool, DateTime<Utc>)> =
        sqlx::query_as(
            "SELECT a.id, a.merchant_id, m.business_name, m.npwpd, a.alert_type, a.severity,
                    a.message, a.is_resolved, a.created_at
             FROM compliance_alerts a
             INNER JOIN merchants m ON m.id = a.merchant_id
             WHERE m.region_id = $1
             ORDER BY a.is_resolved ASC, a.created_at DESC
             LIMIT 100",
        )
        .bind(region_id)
        .fetch_all(&state.db)
        .await
        .unwrap_or_default();

    let list: Vec<ComplianceAlertDto> = rows
        .into_iter()
        .map(
            |(id, merchant_id, merchant_name, npwpd, alert_type, severity, message, is_resolved, created_at)| {
                ComplianceAlertDto {
                    id: id.to_string(),
                    merchant_id: merchant_id.to_string(),
                    merchant_name,
                    npwpd,
                    alert_type,
                    severity,
                    message,
                    is_resolved,
                    created_at: created_at.to_rfc3339(),
                }
            },
        )
        .collect();

    (StatusCode::OK, Json(list)).into_response()
}

/// PATCH /api/v1/gov/alerts/:id/resolve
pub async fn resolve_alert(
    State(state): State<AppState>,
    Extension(claims): Extension<JwtClaims>,
    Path(id_str): Path<String>,
) -> Response {
    let id = match parse_uuid(&id_str) {
        Ok(u) => u,
        Err(e) => return (StatusCode::BAD_REQUEST, Json(serde_json::json!({ "error": e }))).into_response(),
    };

    let _ = sqlx::query("UPDATE compliance_alerts SET is_resolved = TRUE WHERE id = $1")
        .bind(id)
        .execute(&state.db)
        .await;

    write_audit(
        &state,
        &claims,
        "COMPLIANCE_ALERT_RESOLVED",
        &id_str,
        serde_json::json!({ "resolved": true }),
    )
    .await;

    (StatusCode::OK, Json(serde_json::json!({ "isResolved": true }))).into_response()
}

/// GET /api/v1/gov/sectors
pub async fn list_sectors(
    State(state): State<AppState>,
    Extension(claims): Extension<JwtClaims>,
) -> Response {
    let region_id = match parse_uuid(&claims.region_id) {
        Ok(u) => u,
        Err(e) => return (StatusCode::BAD_REQUEST, Json(serde_json::json!({ "error": e }))).into_response(),
    };

    let (region_name, target_pad_yearly): (String, f64) = sqlx::query_as(
        "SELECT name, target_pad_yearly::float8 FROM regions WHERE id = $1",
    )
    .bind(region_id)
    .fetch_optional(&state.db)
    .await
    .ok()
    .flatten()
    .unwrap_or_else(|| ("Pemerintah Daerah".to_string(), 0.0));

    let rows: Vec<(Uuid, String, f64, DateTime<Utc>)> = sqlx::query_as(
        "SELECT id, name, default_rate::float8, updated_at
         FROM pbjt_sectors WHERE region_id = $1 ORDER BY name ASC",
    )
    .bind(region_id)
    .fetch_all(&state.db)
    .await
    .unwrap_or_default();

    let sectors = rows
        .into_iter()
        .map(|(id, name, default_rate, updated_at)| PbjtSectorDto {
            id: id.to_string(),
            name,
            default_rate,
            updated_at: updated_at.to_rfc3339(),
        })
        .collect();

    (
        StatusCode::OK,
        Json(SectorsConfigResponse {
            region_name,
            target_pad_yearly,
            sectors,
        }),
    )
        .into_response()
}

/// PUT /api/v1/gov/sectors/:id (Khusus super_admin)
pub async fn update_sector_rate(
    State(state): State<AppState>,
    Extension(claims): Extension<JwtClaims>,
    Path(id_str): Path<String>,
    Json(req): Json<UpdateSectorRateRequest>,
) -> Response {
    if claims.role != "super_admin" {
        return (
            StatusCode::FORBIDDEN,
            Json(serde_json::json!({ "error": "FORBIDDEN", "message": "Hanya Super Admin yang dapat mengubah tarif PBJT Perda." })),
        )
            .into_response();
    }
    if !(0.0..=75.0).contains(&req.default_rate) {
        return (
            StatusCode::BAD_REQUEST,
            Json(serde_json::json!({ "error": "INVALID_RATE", "message": "Tarif PBJT harus berada antara 0% hingga 75%." })),
        )
            .into_response();
    }

    let id = match parse_uuid(&id_str) {
        Ok(u) => u,
        Err(e) => return (StatusCode::BAD_REQUEST, Json(serde_json::json!({ "error": e }))).into_response(),
    };

    let _ = sqlx::query(
        "UPDATE pbjt_sectors SET default_rate = $1, updated_at = NOW() WHERE id = $2",
    )
    .bind(req.default_rate)
    .bind(id)
    .execute(&state.db)
    .await;

    write_audit(
        &state,
        &claims,
        "PBJT_SECTOR_RATE_UPDATED",
        &id_str,
        serde_json::json!({ "default_rate": req.default_rate }),
    )
    .await;

    (StatusCode::OK, Json(serde_json::json!({ "defaultRate": req.default_rate }))).into_response()
}

/// PUT /api/v1/gov/region/target (Khusus super_admin)
pub async fn update_target_pad(
    State(state): State<AppState>,
    Extension(claims): Extension<JwtClaims>,
    Json(req): Json<UpdateTargetPadRequest>,
) -> Response {
    if claims.role != "super_admin" {
        return (
            StatusCode::FORBIDDEN,
            Json(serde_json::json!({ "error": "FORBIDDEN", "message": "Hanya Super Admin yang dapat mengubah target PAD." })),
        )
            .into_response();
    }

    let region_id = match parse_uuid(&claims.region_id) {
        Ok(u) => u,
        Err(e) => return (StatusCode::BAD_REQUEST, Json(serde_json::json!({ "error": e }))).into_response(),
    };

    let _ = sqlx::query("UPDATE regions SET target_pad_yearly = $1 WHERE id = $2")
        .bind(req.target_pad_yearly.max(0.0))
        .bind(region_id)
        .execute(&state.db)
        .await;

    write_audit(
        &state,
        &claims,
        "REGION_TARGET_PAD_UPDATED",
        &claims.region_id,
        serde_json::json!({ "target_pad_yearly": req.target_pad_yearly }),
    )
    .await;

    (
        StatusCode::OK,
        Json(serde_json::json!({ "targetPadYearly": req.target_pad_yearly })),
    )
        .into_response()
}

/// GET /api/v1/gov/audit-logs
pub async fn list_audit_logs(
    State(state): State<AppState>,
    Extension(_claims): Extension<JwtClaims>,
) -> Response {
    let rows: Vec<(Uuid, String, String, String, String, Value, DateTime<Utc>)> = sqlx::query_as(
        "SELECT a.id, COALESCE(u.name, 'System'), a.actor_role, a.action, a.target_entity,
                a.details_json, a.created_at
         FROM gov_audit_logs a
         LEFT JOIN gov_users u ON u.id = a.actor_id
         ORDER BY a.created_at DESC
         LIMIT 150",
    )
    .fetch_all(&state.db)
    .await
    .unwrap_or_default();

    let list: Vec<AuditLogDto> = rows
        .into_iter()
        .map(
            |(id, actor_name, actor_role, action, target_entity, details_json, created_at)| {
                AuditLogDto {
                    id: id.to_string(),
                    actor_name,
                    actor_role,
                    action,
                    target_entity,
                    details_json,
                    created_at: created_at.to_rfc3339(),
                }
            },
        )
        .collect();

    (StatusCode::OK, Json(list)).into_response()
}
