use crate::auth::{parse_uuid, JwtClaims};
use crate::state::AppState;
use axum::{
    extract::{Query, State},
    http::{header, StatusCode},
    response::{IntoResponse, Response},
    Extension, Json,
};
use chrono::{Duration, NaiveDate, Utc};
use serde::{Deserialize, Serialize};

#[derive(Debug, Deserialize)]
pub struct InsightFilterQuery {
    pub from: Option<String>,
    pub to: Option<String>,
    pub sector: Option<String>,
    pub district: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InsightOverviewDto {
    pub total_pbjt_realization: f64,
    pub total_taxable_revenue: f64,
    pub total_transactions: i64,
    pub target_pad_yearly: f64,
    pub pad_achievement_percent: f64,
    pub active_merchants_count: i64,
    pub online_merchants_count: i64,
    pub idle_merchants_count: i64,
    pub unresolved_alerts_count: i64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TrendPointDto {
    pub date: String,
    pub pbjt_amount: f64,
    pub taxable_revenue: f64,
    pub tx_count: i64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ContributionRowDto {
    pub name: String,
    pub pbjt_amount: f64,
    pub taxable_revenue: f64,
    pub tx_count: i64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SectorDistrictInsightDto {
    pub by_sector: Vec<ContributionRowDto>,
    pub by_district: Vec<ContributionRowDto>,
}

fn resolve_date_range(from: Option<&str>, to: Option<&str>) -> (NaiveDate, NaiveDate) {
    let today = Utc::now().date_naive();
    let end = to
        .and_then(|s| NaiveDate::parse_from_str(s.trim(), "%Y-%m-%d").ok())
        .unwrap_or(today);
    let start = from
        .and_then(|s| NaiveDate::parse_from_str(s.trim(), "%Y-%m-%d").ok())
        .unwrap_or_else(|| end - Duration::days(29));
    (start, end)
}

/// GET /api/v1/insight/overview
pub async fn overview(
    State(state): State<AppState>,
    Extension(claims): Extension<JwtClaims>,
    Query(q): Query<InsightFilterQuery>,
) -> Response {
    let region_id = match parse_uuid(&claims.region_id) {
        Ok(u) => u,
        Err(e) => return (StatusCode::BAD_REQUEST, Json(serde_json::json!({ "error": e }))).into_response(),
    };

    let (start_d, end_d) = resolve_date_range(q.from.as_deref(), q.to.as_deref());
    let sector = q.sector.unwrap_or_default().trim().to_string();
    let district = q.district.unwrap_or_default().trim().to_string();

    let (total_pbjt, total_taxable, total_tx): (f64, f64, i64) = sqlx::query_as(
        "SELECT
            COALESCE(SUM(t.pbjt_amount::float8), 0),
            COALESCE(SUM((t.subtotal - t.discount_amount)::float8), 0),
            COUNT(*)
         FROM ingested_transactions t
         INNER JOIN merchants m ON m.id = t.merchant_id
         WHERE m.region_id = $1
           AND t.status = 'paid'
           AND t.transaction_at::date >= $2
           AND t.transaction_at::date <= $3
           AND ($4 = '' OR $4 = 'all' OR t.pbjt_sector = $4)
           AND ($5 = '' OR $5 = 'all' OR m.district = $5)",
    )
    .bind(region_id)
    .bind(start_d)
    .bind(end_d)
    .bind(&sector)
    .bind(&district)
    .fetch_one(&state.db)
    .await
    .unwrap_or((0.0, 0.0, 0));

    let target_pad_yearly: f64 =
        sqlx::query_scalar("SELECT target_pad_yearly::float8 FROM regions WHERE id = $1")
            .bind(region_id)
            .fetch_optional(&state.db)
            .await
            .ok()
            .flatten()
            .unwrap_or(0.0);

    let pad_achievement_percent = if target_pad_yearly > 0.0 {
        (total_pbjt / target_pad_yearly) * 100.0
    } else {
        0.0
    };

    let (active_merchants, online_merchants, idle_merchants): (i64, i64, i64) = sqlx::query_as(
        "SELECT
            COUNT(*) FILTER (WHERE status = 'active'),
            COUNT(*) FILTER (WHERE status = 'active' AND last_sync_at >= NOW() - INTERVAL '24 hours'),
            COUNT(*) FILTER (WHERE status = 'active' AND (last_sync_at IS NULL OR last_sync_at < NOW() - INTERVAL '24 hours'))
         FROM merchants
         WHERE region_id = $1",
    )
    .bind(region_id)
    .fetch_one(&state.db)
    .await
    .unwrap_or((0, 0, 0));

    let unresolved_alerts: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM compliance_alerts a
         INNER JOIN merchants m ON m.id = a.merchant_id
         WHERE m.region_id = $1 AND a.is_resolved = FALSE",
    )
    .bind(region_id)
    .fetch_one(&state.db)
    .await
    .unwrap_or(0);

    (
        StatusCode::OK,
        Json(InsightOverviewDto {
            total_pbjt_realization: total_pbjt,
            total_taxable_revenue: total_taxable,
            total_transactions: total_tx,
            target_pad_yearly,
            pad_achievement_percent,
            active_merchants_count: active_merchants,
            online_merchants_count: online_merchants,
            idle_merchants_count: idle_merchants,
            unresolved_alerts_count: unresolved_alerts,
        }),
    )
        .into_response()
}

/// GET /api/v1/insight/trends
pub async fn trends(
    State(state): State<AppState>,
    Extension(claims): Extension<JwtClaims>,
    Query(q): Query<InsightFilterQuery>,
) -> Response {
    let region_id = match parse_uuid(&claims.region_id) {
        Ok(u) => u,
        Err(e) => return (StatusCode::BAD_REQUEST, Json(serde_json::json!({ "error": e }))).into_response(),
    };

    let (start_d, end_d) = resolve_date_range(q.from.as_deref(), q.to.as_deref());

    let rows: Vec<(NaiveDate, f64, f64, i64)> = sqlx::query_as(
        "SELECT
            t.transaction_at::date AS day,
            COALESCE(SUM(t.pbjt_amount::float8), 0),
            COALESCE(SUM((t.subtotal - t.discount_amount)::float8), 0),
            COUNT(*)
         FROM ingested_transactions t
         INNER JOIN merchants m ON m.id = t.merchant_id
         WHERE m.region_id = $1
           AND t.status = 'paid'
           AND t.transaction_at::date >= $2
           AND t.transaction_at::date <= $3
         GROUP BY day
         ORDER BY day ASC",
    )
    .bind(region_id)
    .bind(start_d)
    .bind(end_d)
    .fetch_all(&state.db)
    .await
    .unwrap_or_default();

    let points: Vec<TrendPointDto> = rows
        .into_iter()
        .map(|(d, pbjt_amount, taxable_revenue, tx_count)| TrendPointDto {
            date: d.format("%Y-%m-%d").to_string(),
            pbjt_amount,
            taxable_revenue,
            tx_count,
        })
        .collect();

    (StatusCode::OK, Json(points)).into_response()
}

/// GET /api/v1/insight/sectors
pub async fn sectors_and_districts(
    State(state): State<AppState>,
    Extension(claims): Extension<JwtClaims>,
    Query(q): Query<InsightFilterQuery>,
) -> Response {
    let region_id = match parse_uuid(&claims.region_id) {
        Ok(u) => u,
        Err(e) => return (StatusCode::BAD_REQUEST, Json(serde_json::json!({ "error": e }))).into_response(),
    };
    let (start_d, end_d) = resolve_date_range(q.from.as_deref(), q.to.as_deref());

    let by_sector_rows: Vec<(String, f64, f64, i64)> = sqlx::query_as(
        "SELECT t.pbjt_sector,
                COALESCE(SUM(t.pbjt_amount::float8), 0),
                COALESCE(SUM((t.subtotal - t.discount_amount)::float8), 0),
                COUNT(*)
         FROM ingested_transactions t
         INNER JOIN merchants m ON m.id = t.merchant_id
         WHERE m.region_id = $1 AND t.status = 'paid'
           AND t.transaction_at::date >= $2 AND t.transaction_at::date <= $3
         GROUP BY t.pbjt_sector
         ORDER BY SUM(t.pbjt_amount) DESC",
    )
    .bind(region_id)
    .bind(start_d)
    .bind(end_d)
    .fetch_all(&state.db)
    .await
    .unwrap_or_default();

    let by_district_rows: Vec<(String, f64, f64, i64)> = sqlx::query_as(
        "SELECT COALESCE(NULLIF(m.district, ''), 'Lainnya'),
                COALESCE(SUM(t.pbjt_amount::float8), 0),
                COALESCE(SUM((t.subtotal - t.discount_amount)::float8), 0),
                COUNT(*)
         FROM ingested_transactions t
         INNER JOIN merchants m ON m.id = t.merchant_id
         WHERE m.region_id = $1 AND t.status = 'paid'
           AND t.transaction_at::date >= $2 AND t.transaction_at::date <= $3
         GROUP BY COALESCE(NULLIF(m.district, ''), 'Lainnya')
         ORDER BY SUM(t.pbjt_amount) DESC",
    )
    .bind(region_id)
    .bind(start_d)
    .bind(end_d)
    .fetch_all(&state.db)
    .await
    .unwrap_or_default();

    let map_row = |(name, pbjt_amount, taxable_revenue, tx_count)| ContributionRowDto {
        name,
        pbjt_amount,
        taxable_revenue,
        tx_count,
    };

    (
        StatusCode::OK,
        Json(SectorDistrictInsightDto {
            by_sector: by_sector_rows.into_iter().map(map_row).collect(),
            by_district: by_district_rows.into_iter().map(map_row).collect(),
        }),
    )
        .into_response()
}

/// GET /api/v1/insight/export.csv
pub async fn export_csv(
    State(state): State<AppState>,
    Extension(claims): Extension<JwtClaims>,
    Query(q): Query<InsightFilterQuery>,
) -> Response {
    let region_id = match parse_uuid(&claims.region_id) {
        Ok(u) => u,
        Err(e) => return (StatusCode::BAD_REQUEST, Json(serde_json::json!({ "error": e }))).into_response(),
    };
    let (start_d, end_d) = resolve_date_range(q.from.as_deref(), q.to.as_deref());
    let sector = q.sector.unwrap_or_default().trim().to_string();
    let district = q.district.unwrap_or_default().trim().to_string();

    let rows: Vec<(String, String, String, String, String, f64, f64, f64, String)> = sqlx::query_as(
        "SELECT t.transaction_at::text, m.npwpd, m.business_name, t.pbjt_sector, m.district,
                (t.subtotal - t.discount_amount)::float8, t.pbjt_amount::float8, t.total_amount::float8, t.receipt_no
         FROM ingested_transactions t
         INNER JOIN merchants m ON m.id = t.merchant_id
         WHERE m.region_id = $1 AND t.status = 'paid'
           AND t.transaction_at::date >= $2 AND t.transaction_at::date <= $3
           AND ($4 = '' OR $4 = 'all' OR t.pbjt_sector = $4)
           AND ($5 = '' OR $5 = 'all' OR m.district = $5)
         ORDER BY t.transaction_at DESC",
    )
    .bind(region_id)
    .bind(start_d)
    .bind(end_d)
    .bind(&sector)
    .bind(&district)
    .fetch_all(&state.db)
    .await
    .unwrap_or_default();

    let mut lines = vec![
        "Waktu Transaksi,NPWPD,Nama Usaha,Sektor PBJT,Kecamatan,No Struk,DPP (Omzet Kena Pajak),PBJT,Total Bayar".to_string(),
    ];
    for (ts, npwpd, bname, sec, dist, dpp, pbjt, total, rno) in rows {
        lines.push(format!(
            "\"{}\",\"{}\",\"{}\",\"{}\",\"{}\",\"{}\",{:.0},{:.0},{:.0}",
            ts,
            npwpd,
            bname.replace('"', "\"\""),
            sec,
            dist,
            rno,
            dpp,
            pbjt,
            total
        ));
    }

    let body = format!("\u{FEFF}{}", lines.join("\n"));
    (
        StatusCode::OK,
        [
            (header::CONTENT_TYPE, "text/csv; charset=utf-8"),
            (
                header::CONTENT_DISPOSITION,
                "attachment; filename=\"velora-insight-pbjt.csv\"",
            ),
        ],
        body,
    )
        .into_response()
}
