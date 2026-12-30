use crate::db::{get_all_config, insert_audit_log, set_config, DbState};
use crate::sync_gov::worker::{run_gov_sync_cycle, GovSyncCycleResult};
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::BTreeMap;
use std::time::Duration;
use tauri::State;

// ===== DTOs =====

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PbjtFilingDto {
    pub id: String,
    pub outlet_id: String,
    pub outlet_name: String,
    pub period_month: String,
    pub total_taxable_sales: f64,
    pub pbjt_rate: f64,
    pub pbjt_due: f64,
    pub billing_code: String,
    pub status: String, // "draft" | "reported" | "paid"
    pub paid_at: Option<String>,
    pub note: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TaxWalletSummaryDto {
    pub outlet_label: String,
    pub period_month: String,
    pub npwpd: String,
    pub pbjt_sector: String,
    pub pbjt_rate: f64,
    pub pbjt_mode: String,
    pub total_taxable_sales: f64,
    pub pbjt_due: f64,
    pub transaction_count: i64,
    pub active_tax_wallet_balance: f64,
    pub current_filing: Option<PbjtFilingDto>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpsertPbjtFilingPayload {
    pub outlet_id: Option<String>,
    pub period_month: String,
    pub billing_code: String,
    pub status: String, // "draft" | "reported" | "paid"
    pub paid_at: Option<String>,
    pub note: Option<String>,
    pub record_cashbook: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GovSyncStatusDto {
    pub gov_paired: bool,
    pub gov_server_url: String,
    pub gov_region_name: String,
    pub gov_last_sync_at: String,
    pub npwpd: String,
    pub pbjt_sector: String,
    pub pending_count: i64,
    pub synced_count: i64,
    pub failed_count: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncOutboxLogDto {
    pub id: String,
    pub entity_type: String,
    pub entity_id: String,
    pub payload_json: String,
    pub status: String,
    pub retry_count: i64,
    pub created_at: String,
    pub synced_at: Option<String>,
}

// ===== HELPERS =====

fn normalize_optional_outlet(outlet_id: Option<String>) -> Option<String> {
    outlet_id
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty() && s != "all")
}

fn resolve_default_outlet(conn: &Connection, outlet_id: Option<&str>) -> Result<String, String> {
    if let Some(oid) = outlet_id.map(str::trim).filter(|s| !s.is_empty() && *s != "all") {
        return Ok(oid.to_string());
    }
    conn.query_row(
        "SELECT id FROM outlets WHERE is_active = 1 ORDER BY created_at ASC LIMIT 1",
        [],
        |r| r.get(0),
    )
    .map_err(|_| "Belum ada outlet aktif.".to_string())
}

fn csv_escape(value: &str) -> String {
    if value.contains(',') || value.contains('"') || value.contains('\n') || value.contains('\r') {
        format!("\"{}\"", value.replace('"', "\"\""))
    } else {
        value.to_string()
    }
}

fn verify_owner_pin_for_tax(conn: &Connection, pin: &str) -> Result<(String, String), String> {
    let trimmed = pin.trim();
    if trimmed.len() < 4 || trimmed.len() > 6 || !trimmed.chars().all(|c| c.is_ascii_digit()) {
        return Err("PIN Owner harus terdiri dari 4 hingga 6 digit angka.".to_string());
    }

    let mut stmt = conn
        .prepare("SELECT id, name, pin_hash FROM users WHERE role = 'owner' AND is_active = 1")
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
            ))
        })
        .map_err(|e| e.to_string())?;

    for row in rows.flatten() {
        let (id, name, stored_hash) = row;
        let mut parts = stored_hash.splitn(2, ':');
        if let (Some(salt), Some(expected)) = (parts.next(), parts.next()) {
            let mut hasher = Sha256::new();
            hasher.update(format!("{}:{}", salt, trimmed).as_bytes());
            let computed = hex::encode(hasher.finalize());
            if computed.eq_ignore_ascii_case(expected) {
                return Ok((id, name));
            }
        }
    }

    Err("PIN Owner tidak valid.".to_string())
}

fn month_like_pattern(period_month: &str) -> String {
    format!("{}%", period_month.trim())
}

// ===== A. VELORA TAX (TAX WALLET & REKAP PBJT) =====

#[tauri::command]
pub fn get_tax_wallet_summary(
    db: State<'_, DbState>,
    outlet_id: Option<String>,
    period_month: Option<String>,
) -> Result<TaxWalletSummaryDto, String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;

    let opt_outlet = normalize_optional_outlet(outlet_id);
    let period = period_month
        .map(|s| s.trim().to_string())
        .filter(|s| s.len() >= 7)
        .unwrap_or_else(|| chrono::Utc::now().format("%Y-%m").to_string());
    let like_pat = month_like_pattern(&period);

    let cfg = get_all_config(&conn).unwrap_or_default();
    let npwpd = cfg.get("npwpd").cloned().unwrap_or_default();
    let pbjt_sector = cfg
        .get("pbjt_sector")
        .cloned()
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "Makanan & Minuman".to_string());
    let pbjt_rate = cfg
        .get("pbjt_rate")
        .and_then(|v| v.parse::<f64>().ok())
        .unwrap_or(10.0);
    let pbjt_mode = cfg
        .get("pbjt_mode")
        .cloned()
        .unwrap_or_else(|| "exclusive".to_string());

    let outlet_label = match &opt_outlet {
        Some(oid) => conn
            .query_row("SELECT name FROM outlets WHERE id = ?1", params![oid], |r| r.get(0))
            .unwrap_or_else(|_| "Outlet".to_string()),
        None => "Semua Outlet (Konsolidasi)".to_string(),
    };

    // Hitung DPP & PBJT bulan berjalan dari transaksi 'paid'
    let (total_taxable_sales, pbjt_due, transaction_count): (f64, f64, i64) = match &opt_outlet {
        Some(oid) => conn
            .query_row(
                "SELECT COALESCE(SUM(subtotal - discount_amount), 0), COALESCE(SUM(pbjt_amount), 0), COUNT(*)
                 FROM transactions
                 WHERE outlet_id = ?1 AND status = 'paid' AND created_at LIKE ?2",
                params![oid, like_pat],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )
            .unwrap_or((0.0, 0.0, 0)),
        None => conn
            .query_row(
                "SELECT COALESCE(SUM(subtotal - discount_amount), 0), COALESCE(SUM(pbjt_amount), 0), COUNT(*)
                 FROM transactions
                 WHERE status = 'paid' AND created_at LIKE ?1",
                params![like_pat],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )
            .unwrap_or((0.0, 0.0, 0)),
    };

    // Saldo Tax Wallet Aktif = Total PBJT terkumpul sepanjang waktu dikurangi PBJT yang sudah 'paid' di pbjt_filings
    let total_all_pbjt: f64 = match &opt_outlet {
        Some(oid) => conn
            .query_row(
                "SELECT COALESCE(SUM(pbjt_amount), 0) FROM transactions WHERE outlet_id = ?1 AND status = 'paid'",
                params![oid],
                |r| r.get(0),
            )
            .unwrap_or(0.0),
        None => conn
            .query_row(
                "SELECT COALESCE(SUM(pbjt_amount), 0) FROM transactions WHERE status = 'paid'",
                [],
                |r| r.get(0),
            )
            .unwrap_or(0.0),
    };

    let total_paid_pbjt: f64 = match &opt_outlet {
        Some(oid) => conn
            .query_row(
                "SELECT COALESCE(SUM(pbjt_due), 0) FROM pbjt_filings WHERE outlet_id = ?1 AND status = 'paid'",
                params![oid],
                |r| r.get(0),
            )
            .unwrap_or(0.0),
        None => conn
            .query_row(
                "SELECT COALESCE(SUM(pbjt_due), 0) FROM pbjt_filings WHERE status = 'paid'",
                [],
                |r| r.get(0),
            )
            .unwrap_or(0.0),
    };

    let active_tax_wallet_balance = (total_all_pbjt - total_paid_pbjt).max(0.0).round();

    let filing_outlet_id = match &opt_outlet {
        Some(oid) => Some(oid.clone()),
        None => resolve_default_outlet(&conn, None).ok(),
    };

    let current_filing: Option<PbjtFilingDto> = filing_outlet_id.and_then(|oid| {
        conn.query_row(
            "SELECT f.id, f.outlet_id, COALESCE(o.name, 'Outlet'), f.period_month,
                    f.total_taxable_sales, f.pbjt_rate, f.pbjt_due, f.billing_code,
                    f.status, f.paid_at, f.note, f.updated_at
             FROM pbjt_filings f
             LEFT JOIN outlets o ON o.id = f.outlet_id
             WHERE f.outlet_id = ?1 AND f.period_month = ?2",
            params![oid, period],
            |r| {
                Ok(PbjtFilingDto {
                    id: r.get(0)?,
                    outlet_id: r.get(1)?,
                    outlet_name: r.get(2)?,
                    period_month: r.get(3)?,
                    total_taxable_sales: r.get(4)?,
                    pbjt_rate: r.get(5)?,
                    pbjt_due: r.get(6)?,
                    billing_code: r.get(7)?,
                    status: r.get(8)?,
                    paid_at: r.get(9)?,
                    note: r.get(10)?,
                    updated_at: r.get(11)?,
                })
            },
        )
        .ok()
    });

    Ok(TaxWalletSummaryDto {
        outlet_label,
        period_month: period,
        npwpd,
        pbjt_sector,
        pbjt_rate,
        pbjt_mode,
        total_taxable_sales,
        pbjt_due,
        transaction_count,
        active_tax_wallet_balance,
        current_filing,
    })
}

#[tauri::command]
pub fn list_pbjt_filings(
    db: State<'_, DbState>,
    outlet_id: Option<String>,
) -> Result<Vec<PbjtFilingDto>, String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;

    let opt_outlet = normalize_optional_outlet(outlet_id);
    let cfg = get_all_config(&conn).unwrap_or_default();
    let default_rate = cfg
        .get("pbjt_rate")
        .and_then(|v| v.parse::<f64>().ok())
        .unwrap_or(10.0);

    // Ambil seluruh filing tersimpan
    let mut map: BTreeMap<(String, String), PbjtFilingDto> = BTreeMap::new();

    {
        let mut stmt = conn
            .prepare(
                "SELECT f.id, f.outlet_id, COALESCE(o.name, 'Outlet'), f.period_month,
                        f.total_taxable_sales, f.pbjt_rate, f.pbjt_due, f.billing_code,
                        f.status, f.paid_at, f.note, f.updated_at
                 FROM pbjt_filings f
                 LEFT JOIN outlets o ON o.id = f.outlet_id",
            )
            .map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map([], |r| {
                Ok(PbjtFilingDto {
                    id: r.get(0)?,
                    outlet_id: r.get(1)?,
                    outlet_name: r.get(2)?,
                    period_month: r.get(3)?,
                    total_taxable_sales: r.get(4)?,
                    pbjt_rate: r.get(5)?,
                    pbjt_due: r.get(6)?,
                    billing_code: r.get(7)?,
                    status: r.get(8)?,
                    paid_at: r.get(9)?,
                    note: r.get(10)?,
                    updated_at: r.get(11)?,
                })
            })
            .map_err(|e| e.to_string())?;

        for row in rows.flatten() {
            if opt_outlet.as_deref().map(|o| o == row.outlet_id).unwrap_or(true) {
                map.insert((row.period_month.clone(), row.outlet_id.clone()), row);
            }
        }
    }

    // Gabungkan bulan-bulan yang punya transaksi 'paid' meski belum dibuatkan record pbjt_filings
    {
        let mut stmt = conn
            .prepare(
                "SELECT substr(t.created_at, 1, 7) AS ym, t.outlet_id, COALESCE(o.name, 'Outlet'),
                        COALESCE(SUM(t.subtotal - t.discount_amount), 0),
                        COALESCE(SUM(t.pbjt_amount), 0)
                 FROM transactions t
                 LEFT JOIN outlets o ON o.id = t.outlet_id
                 WHERE t.status = 'paid'
                 GROUP BY ym, t.outlet_id",
            )
            .map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map([], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, f64>(3)?,
                    r.get::<_, f64>(4)?,
                ))
            })
            .map_err(|e| e.to_string())?;

        for (ym, oid, oname, dpp, pbjt) in rows.flatten() {
            if !opt_outlet.as_deref().map(|o| o == oid).unwrap_or(true) {
                continue;
            }
            let key = (ym.clone(), oid.clone());
            map.entry(key)
                .and_modify(|existing| {
                    if existing.status == "draft" {
                        existing.total_taxable_sales = dpp;
                        existing.pbjt_due = pbjt;
                    }
                })
                .or_insert_with(|| PbjtFilingDto {
                    id: format!("virtual-{}-{}", ym, oid),
                    outlet_id: oid,
                    outlet_name: oname,
                    period_month: ym,
                    total_taxable_sales: dpp,
                    pbjt_rate: default_rate,
                    pbjt_due: pbjt,
                    billing_code: String::new(),
                    status: "draft".to_string(),
                    paid_at: None,
                    note: String::new(),
                    updated_at: String::new(),
                });
        }
    }

    let mut list: Vec<PbjtFilingDto> = map.into_values().collect();
    list.sort_by(|a, b| b.period_month.cmp(&a.period_month));
    Ok(list)
}

#[tauri::command]
pub fn upsert_pbjt_filing(
    db: State<'_, DbState>,
    payload: UpsertPbjtFilingPayload,
) -> Result<PbjtFilingDto, String> {
    let status = payload.status.trim().to_lowercase();
    if !matches!(status.as_str(), "draft" | "reported" | "paid") {
        return Err("Status SPTPD harus 'draft', 'reported', atau 'paid'.".to_string());
    }
    let period = payload.period_month.trim().to_string();
    if period.len() != 7 {
        return Err("Format periode harus YYYY-MM (contoh: 2026-12).".to_string());
    }

    let mut conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;
    let outlet_id = resolve_default_outlet(&conn, payload.outlet_id.as_deref())?;
    let outlet_name: String = conn
        .query_row("SELECT name FROM outlets WHERE id = ?1", params![outlet_id], |r| r.get(0))
        .unwrap_or_else(|_| "Outlet".to_string());

    let cfg = get_all_config(&conn).unwrap_or_default();
    let pbjt_rate = cfg
        .get("pbjt_rate")
        .and_then(|v| v.parse::<f64>().ok())
        .unwrap_or(10.0);

    let like_pat = month_like_pattern(&period);
    let (dpp, pbjt_due): (f64, f64) = conn
        .query_row(
            "SELECT COALESCE(SUM(subtotal - discount_amount), 0), COALESCE(SUM(pbjt_amount), 0)
             FROM transactions
             WHERE outlet_id = ?1 AND status = 'paid' AND created_at LIKE ?2",
            params![outlet_id, like_pat],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .unwrap_or((0.0, 0.0));

    let existing_row: Option<(String, String)> = conn
        .query_row(
            "SELECT id, status FROM pbjt_filings WHERE outlet_id = ?1 AND period_month = ?2",
            params![outlet_id, period],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .ok();

    let already_paid = existing_row
        .as_ref()
        .map(|(_, st)| st == "paid")
        .unwrap_or(false);
    let id = existing_row
        .map(|(eid, _)| eid)
        .unwrap_or_else(|| uuid::Uuid::new_v4().to_string());

    let now = chrono::Utc::now().to_rfc3339();
    let paid_at = if status == "paid" {
        payload
            .paid_at
            .filter(|s| !s.trim().is_empty())
            .or_else(|| Some(now.clone()))
    } else {
        None
    };

    let tx = conn
        .transaction()
        .map_err(|e| format!("Gagal memulai transaksi SPTPD: {}", e))?;

    tx.execute(
        "INSERT INTO pbjt_filings
         (id, outlet_id, period_month, total_taxable_sales, pbjt_rate, pbjt_due, billing_code, status, paid_at, note, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?11)
         ON CONFLICT(outlet_id, period_month) DO UPDATE SET
            total_taxable_sales = excluded.total_taxable_sales,
            pbjt_rate = excluded.pbjt_rate,
            pbjt_due = excluded.pbjt_due,
            billing_code = excluded.billing_code,
            status = excluded.status,
            paid_at = excluded.paid_at,
            note = excluded.note,
            updated_at = excluded.updated_at",
        params![
            id,
            outlet_id,
            period,
            dpp,
            pbjt_rate,
            pbjt_due,
            payload.billing_code.trim(),
            status,
            paid_at,
            payload.note.as_deref().unwrap_or("").trim(),
            now
        ],
    )
    .map_err(|e| format!("Gagal menyimpan pelaporan PBJT: {}", e))?;

    // Jika baru ditandai 'paid' dan Owner mencentang catat ke Buku Kas (100% privat, tidak ke sync_outbox)
    if status == "paid" && !already_paid && payload.record_cashbook.unwrap_or(false) && pbjt_due > 0.0 {
        let cb_id = uuid::Uuid::new_v4().to_string();
        let cb_note = format!(
            "Setoran PBJT periode {} (Billing: {})",
            period,
            if payload.billing_code.trim().is_empty() {
                "-"
            } else {
                payload.billing_code.trim()
            }
        );
        tx.execute(
            "INSERT INTO cashbook_entries (id, outlet_id, type, category, amount, note, ref_transaction_id, created_at)
             VALUES (?1, ?2, 'out', 'Setoran PBJT', ?3, ?4, NULL, ?5)",
            params![cb_id, outlet_id, pbjt_due.round(), cb_note, now],
        )
        .map_err(|e| e.to_string())?;
    }

    let details = serde_json::json!({
        "period_month": period,
        "status": status,
        "billing_code": payload.billing_code.trim(),
        "pbjt_due": pbjt_due
    })
    .to_string();
    insert_audit_log(&tx, None, "PBJT_FILING_UPDATED", &details).map_err(|e| e.to_string())?;

    tx.commit().map_err(|e| e.to_string())?;

    Ok(PbjtFilingDto {
        id,
        outlet_id,
        outlet_name,
        period_month: period,
        total_taxable_sales: dpp,
        pbjt_rate,
        pbjt_due,
        billing_code: payload.billing_code.trim().to_string(),
        status,
        paid_at,
        note: payload.note.unwrap_or_default().trim().to_string(),
        updated_at: now,
    })
}

#[tauri::command]
pub fn export_pbjt_report_csv(
    db: State<'_, DbState>,
    outlet_id: Option<String>,
    period_month: String,
) -> Result<String, String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;
    let opt_outlet = normalize_optional_outlet(outlet_id);
    let like_pat = month_like_pattern(&period_month);

    let mut stmt = conn
        .prepare(
            "SELECT t.created_at, t.receipt_no, COALESCE(o.name, 'Outlet'),
                    (t.subtotal - t.discount_amount) AS dpp, t.pbjt_amount, t.total_amount, t.payment_method, t.outlet_id
             FROM transactions t
             LEFT JOIN outlets o ON o.id = t.outlet_id
             WHERE t.status = 'paid' AND t.created_at LIKE ?1
             ORDER BY t.created_at ASC",
        )
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map(params![like_pat], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, f64>(3)?,
                r.get::<_, f64>(4)?,
                r.get::<_, f64>(5)?,
                r.get::<_, String>(6)?,
                r.get::<_, String>(7)?,
            ))
        })
        .map_err(|e| e.to_string())?;

    let mut lines = vec![
        "Tanggal,No Struk,Outlet,DPP (Omzet Kena Pajak),PBJT,Total Bayar,Metode Bayar".to_string(),
    ];

    for (dt, receipt, oname, dpp, pbjt, total, pm, oid) in rows.flatten() {
        if !opt_outlet.as_deref().map(|o| o == oid).unwrap_or(true) {
            continue;
        }
        lines.push(format!(
            "{},{},{},{:.0},{:.0},{:.0},{}",
            csv_escape(&dt),
            csv_escape(&receipt),
            csv_escape(&oname),
            dpp,
            pbjt,
            total,
            csv_escape(&pm.to_uppercase())
        ));
    }

    Ok(lines.join("\n"))
}

// ===== B. KONEKSI SERVER PEMDA & MONITOR OUTBOX =====

#[tauri::command]
pub fn get_gov_sync_status(db: State<'_, DbState>) -> Result<GovSyncStatusDto, String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;
    let cfg = get_all_config(&conn).unwrap_or_default();

    let gov_paired = cfg
        .get("gov_paired")
        .map(|v| v == "1" || v == "true")
        .unwrap_or(false);

    let pending_count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM sync_outbox WHERE status = 'pending'",
            [],
            |r| r.get(0),
        )
        .unwrap_or(0);
    let synced_count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM sync_outbox WHERE status = 'synced'",
            [],
            |r| r.get(0),
        )
        .unwrap_or(0);
    let failed_count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM sync_outbox WHERE status = 'failed'",
            [],
            |r| r.get(0),
        )
        .unwrap_or(0);

    Ok(GovSyncStatusDto {
        gov_paired,
        gov_server_url: cfg.get("gov_server_url").cloned().unwrap_or_default(),
        gov_region_name: cfg.get("gov_region_name").cloned().unwrap_or_default(),
        gov_last_sync_at: cfg.get("gov_last_sync_at").cloned().unwrap_or_default(),
        npwpd: cfg.get("npwpd").cloned().unwrap_or_default(),
        pbjt_sector: cfg
            .get("pbjt_sector")
            .cloned()
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| "Makanan & Minuman".to_string()),
        pending_count,
        synced_count,
        failed_count,
    })
}

#[tauri::command]
pub async fn pair_with_gov_server(
    db: State<'_, DbState>,
    server_url: String,
    api_token: String,
    npwpd: String,
    pbjt_sector: String,
) -> Result<GovSyncStatusDto, String> {
    let clean_url = server_url.trim().trim_end_matches('/').to_string();
    let clean_token = api_token.trim().to_string();
    let clean_npwpd = npwpd.trim().to_string();
    let clean_sector = pbjt_sector.trim().to_string();

    if clean_url.is_empty() {
        return Err("URL Server Pemda wajib diisi.".to_string());
    }
    if clean_npwpd.is_empty() {
        return Err("NPWPD wajib diisi untuk pairing ke Server Pemda.".to_string());
    }

    let region_name = if clean_url.starts_with("mock://") {
        let slug = clean_url.trim_start_matches("mock://");
        let nice = if slug.is_empty() {
            "Pemda Simulasi"
        } else {
            slug
        };
        format!("Bapenda {} (Mock Mode)", nice)
    } else {
        if clean_token.is_empty() {
            return Err("API Token / Kode Registrasi Pemda wajib diisi.".to_string());
        }
        let client = reqwest::Client::builder()
            .timeout(Duration::from_secs(10))
            .build()
            .map_err(|e| format!("Gagal membuat HTTP client: {}", e))?;

        let verify_url = format!("{}/api/v1/merchants/verify", clean_url);
        let resp = client
            .post(&verify_url)
            .bearer_auth(&clean_token)
            .json(&serde_json::json!({
                "npwpd": clean_npwpd,
                "pbjt_sector": clean_sector
            }))
            .send()
            .await
            .map_err(|e| format!("Gagal menghubungi Server Pemda di {}: {}", clean_url, e))?;

        if !resp.status().is_success() {
            return Err(format!(
                "Server Pemda menolak verifikasi merchant (HTTP {}). Periksa Token & NPWPD.",
                resp.status()
            ));
        }

        let body = resp.json::<serde_json::Value>().await.unwrap_or_default();
        body.get("region_name")
            .or_else(|| body.get("regionName"))
            .and_then(|v| v.as_str())
            .unwrap_or("Bapenda Pemerintah Daerah")
            .to_string()
    };

    {
        let mut conn = db
            .conn
            .lock()
            .map_err(|_| "Gagal mengunci koneksi database".to_string())?;
        let tx = conn
            .transaction()
            .map_err(|e| format!("Gagal memulai transaksi pairing Pemda: {}", e))?;

        set_config(&tx, "gov_server_url", &clean_url).map_err(|e| e.to_string())?;
        set_config(&tx, "gov_api_token", &clean_token).map_err(|e| e.to_string())?;
        set_config(&tx, "gov_region_name", &region_name).map_err(|e| e.to_string())?;
        set_config(&tx, "npwpd", &clean_npwpd).map_err(|e| e.to_string())?;
        set_config(&tx, "pbjt_sector", &clean_sector).map_err(|e| e.to_string())?;
        set_config(&tx, "gov_paired", "1").map_err(|e| e.to_string())?;

        let details = serde_json::json!({
            "gov_server_url": clean_url,
            "gov_region_name": region_name,
            "npwpd": clean_npwpd,
            "pbjt_sector": clean_sector
        })
        .to_string();
        insert_audit_log(&tx, None, "GOV_SERVER_PAIRED", &details).map_err(|e| e.to_string())?;

        tx.commit().map_err(|e| e.to_string())?;
    }

    get_gov_sync_status(db)
}

#[tauri::command]
pub fn unpair_gov_server(
    db: State<'_, DbState>,
    owner_pin: String,
) -> Result<GovSyncStatusDto, String> {
    {
        let mut conn = db
            .conn
            .lock()
            .map_err(|_| "Gagal mengunci koneksi database".to_string())?;

        let (owner_id, owner_name) = verify_owner_pin_for_tax(&conn, &owner_pin)?;
        let tx = conn
            .transaction()
            .map_err(|e| format!("Gagal memulai transaksi unpair Pemda: {}", e))?;

        set_config(&tx, "gov_paired", "0").map_err(|e| e.to_string())?;
        set_config(&tx, "gov_api_token", "").map_err(|e| e.to_string())?;
        set_config(&tx, "gov_region_name", "").map_err(|e| e.to_string())?;

        let details = serde_json::json!({
            "authorized_by_owner": owner_name
        })
        .to_string();
        insert_audit_log(&tx, Some(&owner_id), "GOV_SERVER_UNPAIRED", &details)
            .map_err(|e| e.to_string())?;

        tx.commit().map_err(|e| e.to_string())?;
    }

    get_gov_sync_status(db)
}

#[tauri::command]
pub async fn trigger_manual_gov_sync(
    db: State<'_, DbState>,
) -> Result<GovSyncCycleResult, String> {
    run_gov_sync_cycle(db.inner(), true).await
}

#[tauri::command]
pub fn list_sync_outbox_logs(
    db: State<'_, DbState>,
    status: Option<String>,
    limit: Option<i64>,
) -> Result<Vec<SyncOutboxLogDto>, String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;

    let st_filter = status.unwrap_or_default().trim().to_lowercase();
    let max_rows = limit.unwrap_or(50).clamp(1, 200);

    let mut stmt = conn
        .prepare(
            "SELECT id, entity_type, entity_id, payload_json, status, retry_count, created_at, synced_at
             FROM sync_outbox
             ORDER BY created_at DESC
             LIMIT ?1",
        )
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map(params![max_rows], |r| {
            Ok(SyncOutboxLogDto {
                id: r.get(0)?,
                entity_type: r.get(1)?,
                entity_id: r.get(2)?,
                payload_json: r.get(3)?,
                status: r.get(4)?,
                retry_count: r.get(5)?,
                created_at: r.get(6)?,
                synced_at: r.get(7)?,
            })
        })
        .map_err(|e| e.to_string())?;

    Ok(rows
        .filter_map(Result::ok)
        .filter(|item| st_filter.is_empty() || st_filter == "all" || item.status == st_filter)
        .collect())
}
