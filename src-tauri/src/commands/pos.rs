use crate::db::{get_all_config, insert_audit_log, DbState};
use crate::hub_server::routes::{
    ErrorBody, ShiftCashMovementSyncDto, ShiftSyncDto, TransactionItemSyncDto, TransactionSyncDto,
    VoidSyncRequest,
};
use crate::qris::{generate_dynamic_qris, parse_and_validate_qris};
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::time::Duration;
use tauri::State;

// ===== DTOs =====

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CashierSessionUserDto {
    pub id: String,
    pub outlet_id: String,
    pub name: String,
    pub role: String,
    pub permissions_json: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OwnerVerifyDto {
    pub verified: bool,
    pub owner_id: String,
    pub owner_name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PosCategoryDto {
    pub id: String,
    pub name: String,
    pub sort_order: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PosProductDto {
    pub id: String,
    pub category_id: Option<String>,
    pub sku: String,
    pub name: String,
    pub price: f64,
    pub stock: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ShiftDto {
    pub id: String,
    pub outlet_id: String,
    pub cashier_id: String,
    pub opened_at: String,
    pub closed_at: Option<String>,
    pub opening_cash: f64,
    pub expected_cash: f64,
    pub actual_cash: Option<f64>,
    pub status: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ShiftCashMovementDto {
    pub id: String,
    pub shift_id: String,
    #[serde(rename = "type")]
    pub movement_type: String,
    pub amount: f64,
    pub note: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ShiftSummaryDto {
    pub shift: ShiftDto,
    pub cash_sales: f64,
    pub non_cash_sales: f64,
    pub total_transactions: i64,
    pub total_pbjt: f64,
    pub cash_in: f64,
    pub cash_out: f64,
    pub expected_cash: f64,
    pub movements: Vec<ShiftCashMovementDto>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QrisConfigDto {
    pub id: String,
    pub outlet_id: String,
    pub mode: String,
    pub raw_emvco_payload: String,
    pub merchant_name: String,
    pub api_config_json: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PosCatalogDto {
    pub outlet_id: String,
    pub outlet_name: String,
    pub pos_mode: String,
    pub business_name: String,
    pub pbjt_rate: f64,
    pub pbjt_mode: String,
    pub categories: Vec<PosCategoryDto>,
    pub products: Vec<PosProductDto>,
    pub active_shift: Option<ShiftDto>,
    pub qris_config: Option<QrisConfigDto>,
    pub pending_sync_count: i64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CartItemInput {
    pub product_id: Option<String>,
    pub product_name: String,
    pub qty: f64,
    pub unit_price: f64,
    pub note: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CartTotalsDto {
    pub subtotal: f64,
    pub discount_amount: f64,
    pub net_amount: f64,
    pub pbjt_rate: f64,
    pub pbjt_mode: String,
    pub pbjt_amount: f64,
    pub grand_total: f64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateTransactionPayload {
    pub outlet_id: Option<String>,
    pub shift_id: Option<String>,
    pub cashier_id: String,
    pub items: Vec<CartItemInput>,
    pub discount_amount: f64,
    pub payment_method: String,
    pub cash_received: Option<f64>,
    pub split_cash_amount: Option<f64>,
    pub split_non_cash_amount: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReceiptItemDto {
    pub id: String,
    pub product_id: Option<String>,
    pub product_name: String,
    pub qty: f64,
    pub unit_price: f64,
    pub subtotal: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TransactionReceiptDto {
    pub id: String,
    pub outlet_id: String,
    pub outlet_name: String,
    pub business_name: String,
    pub shift_id: Option<String>,
    pub cashier_id: String,
    pub cashier_name: String,
    pub receipt_no: String,
    pub subtotal: f64,
    pub discount_amount: f64,
    pub pbjt_rate: f64,
    pub pbjt_mode: String,
    pub pbjt_amount: f64,
    pub total_amount: f64,
    pub payment_method: String,
    pub status: String,
    pub created_at: String,
    pub cash_received: Option<f64>,
    pub change_amount: Option<f64>,
    pub items: Vec<ReceiptItemDto>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HeldOrderDto {
    pub id: String,
    pub outlet_id: String,
    pub cashier_id: String,
    pub label: String,
    pub items_json: String,
    pub discount_amount: f64,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveHeldOrderPayload {
    pub id: Option<String>,
    pub outlet_id: Option<String>,
    pub cashier_id: String,
    pub label: String,
    pub items_json: String,
    pub discount_amount: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QrisPaymentStringDto {
    pub mode: String,
    pub qr_string: String,
    pub merchant_name: String,
    pub amount: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncQueueResultDto {
    pub synced_count: usize,
    pub failed_count: usize,
    pub remaining_pending: i64,
    pub revoked: bool,
    pub message: String,
}

// ===== HELPERS =====

fn verify_salted_pin(pin: &str, stored_hash: &str) -> bool {
    let mut parts = stored_hash.splitn(2, ':');
    let salt = match parts.next() {
        Some(s) if !s.is_empty() => s,
        _ => return false,
    };
    let expected_hex = match parts.next() {
        Some(h) if !h.is_empty() => h,
        _ => return false,
    };

    let mut hasher = Sha256::new();
    hasher.update(format!("{}:{}", salt, pin).as_bytes());
    let computed = hex::encode(hasher.finalize());
    computed.eq_ignore_ascii_case(expected_hex)
}

fn verify_owner_pin_internal(conn: &Connection, pin: &str) -> Result<OwnerVerifyDto, String> {
    let trimmed = pin.trim();
    if trimmed.len() < 4 || trimmed.len() > 6 || !trimmed.chars().all(|c| c.is_ascii_digit()) {
        return Err("PIN Owner harus berupa 4 hingga 6 digit angka.".to_string());
    }

    let mut stmt = conn
        .prepare("SELECT id, name, pin_hash FROM users WHERE role = 'owner' AND is_active = 1")
        .map_err(|e| format!("Gagal query akun Owner: {}", e))?;

    let rows = stmt
        .query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
            ))
        })
        .map_err(|e| format!("Gagal membaca akun Owner: {}", e))?;

    for row in rows.flatten() {
        let (id, name, pin_hash) = row;
        if verify_salted_pin(trimmed, &pin_hash) {
            return Ok(OwnerVerifyDto {
                verified: true,
                owner_id: id,
                owner_name: name,
            });
        }
    }

    Err("PIN Owner tidak valid.".to_string())
}

fn resolve_default_outlet(conn: &Connection, outlet_id: Option<&str>) -> Result<(String, String), String> {
    if let Some(oid) = outlet_id.map(str::trim).filter(|s| !s.is_empty()) {
        return conn
            .query_row(
                "SELECT id, name FROM outlets WHERE id = ?1",
                params![oid],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .map_err(|_| "Outlet tidak ditemukan.".to_string());
    }

    conn.query_row(
        "SELECT id, name FROM outlets WHERE is_active = 1 ORDER BY created_at ASC LIMIT 1",
        [],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )
    .map_err(|_| "Belum ada outlet aktif di database lokal.".to_string())
}

fn compute_totals_internal(
    items: &[CartItemInput],
    discount_amount: f64,
    pbjt_rate: f64,
    pbjt_mode: &str,
) -> CartTotalsDto {
    let subtotal: f64 = items
        .iter()
        .map(|i| (i.qty.max(0.0) * i.unit_price.max(0.0)).round())
        .sum();

    let clamped_discount = discount_amount.max(0.0).min(subtotal).round();
    let net_amount = (subtotal - clamped_discount).max(0.0);

    let (pbjt_amount, grand_total) = if pbjt_rate <= 0.0 || net_amount <= 0.0 {
        (0.0, net_amount)
    } else if pbjt_mode.eq_ignore_ascii_case("inclusive") {
        let base = net_amount / (1.0 + pbjt_rate / 100.0);
        let pbjt = (net_amount - base).round();
        (pbjt, net_amount)
    } else {
        let pbjt = (net_amount * (pbjt_rate / 100.0)).round();
        (pbjt, net_amount + pbjt)
    };

    CartTotalsDto {
        subtotal,
        discount_amount: clamped_discount,
        net_amount,
        pbjt_rate,
        pbjt_mode: pbjt_mode.to_string(),
        pbjt_amount,
        grand_total,
    }
}

fn compute_shift_summary_internal(conn: &Connection, shift_id: &str) -> Result<ShiftSummaryDto, String> {
    let shift: ShiftDto = conn
        .query_row(
            "SELECT id, outlet_id, cashier_id, opened_at, closed_at, opening_cash, expected_cash, actual_cash, status
             FROM shifts WHERE id = ?1",
            params![shift_id],
            |r| {
                Ok(ShiftDto {
                    id: r.get(0)?,
                    outlet_id: r.get(1)?,
                    cashier_id: r.get(2)?,
                    opened_at: r.get(3)?,
                    closed_at: r.get(4)?,
                    opening_cash: r.get(5)?,
                    expected_cash: r.get(6)?,
                    actual_cash: r.get(7)?,
                    status: r.get(8)?,
                })
            },
        )
        .map_err(|_| "Data shift tidak ditemukan.".to_string())?;

    let cash_sales: f64 = conn
        .query_row(
            "SELECT COALESCE(SUM(total_amount), 0) FROM transactions
             WHERE shift_id = ?1 AND status = 'paid' AND payment_method = 'cash'",
            params![shift_id],
            |r| r.get(0),
        )
        .unwrap_or(0.0);

    let non_cash_sales: f64 = conn
        .query_row(
            "SELECT COALESCE(SUM(total_amount), 0) FROM transactions
             WHERE shift_id = ?1 AND status = 'paid' AND payment_method != 'cash'",
            params![shift_id],
            |r| r.get(0),
        )
        .unwrap_or(0.0);

    let (total_transactions, total_pbjt): (i64, f64) = conn
        .query_row(
            "SELECT COUNT(*), COALESCE(SUM(pbjt_amount), 0) FROM transactions
             WHERE shift_id = ?1 AND status = 'paid'",
            params![shift_id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .unwrap_or((0, 0.0));

    let cash_in: f64 = conn
        .query_row(
            "SELECT COALESCE(SUM(amount), 0) FROM shift_cash_movements WHERE shift_id = ?1 AND type = 'in'",
            params![shift_id],
            |r| r.get(0),
        )
        .unwrap_or(0.0);

    let cash_out: f64 = conn
        .query_row(
            "SELECT COALESCE(SUM(amount), 0) FROM shift_cash_movements WHERE shift_id = ?1 AND type = 'out'",
            params![shift_id],
            |r| r.get(0),
        )
        .unwrap_or(0.0);

    let movements: Vec<ShiftCashMovementDto> = conn
        .prepare(
            "SELECT id, shift_id, type, amount, note, created_at
             FROM shift_cash_movements WHERE shift_id = ?1 ORDER BY created_at DESC",
        )
        .and_then(|mut stmt| {
            let rows = stmt.query_map(params![shift_id], |r| {
                Ok(ShiftCashMovementDto {
                    id: r.get(0)?,
                    shift_id: r.get(1)?,
                    movement_type: r.get(2)?,
                    amount: r.get(3)?,
                    note: r.get(4)?,
                    created_at: r.get(5)?,
                })
            })?;
            Ok(rows.filter_map(Result::ok).collect())
        })
        .unwrap_or_default();

    let expected_cash = (shift.opening_cash + cash_sales + cash_in - cash_out).round();

    Ok(ShiftSummaryDto {
        shift,
        cash_sales,
        non_cash_sales,
        total_transactions,
        total_pbjt,
        cash_in,
        cash_out,
        expected_cash,
        movements,
    })
}

fn enqueue_client_sync(
    conn: &Connection,
    entity_type: &str,
    entity_id: &str,
    payload_json: &str,
) -> Result<(), String> {
    let id = uuid::Uuid::new_v4().to_string();
    let now = chrono::Utc::now().to_rfc3339();
    conn.execute(
        "INSERT INTO client_sync_queue (id, entity_type, entity_id, payload_json, status, retry_count, created_at)
         VALUES (?1, ?2, ?3, ?4, 'pending', 0, ?5)",
        params![id, entity_type, entity_id, payload_json, now],
    )
    .map_err(|e| format!("Gagal menulis antrean sync client: {}", e))?;
    Ok(())
}

// ===== TAURI COMMANDS =====

#[tauri::command]
pub fn login_cashier_pin(db: State<'_, DbState>, pin: String) -> Result<CashierSessionUserDto, String> {
    let trimmed = pin.trim();
    if trimmed.len() < 4 || trimmed.len() > 6 || !trimmed.chars().all(|c| c.is_ascii_digit()) {
        return Err("PIN harus terdiri dari 4 hingga 6 digit angka.".to_string());
    }

    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;

    let mut stmt = conn
        .prepare("SELECT id, outlet_id, name, role, pin_hash, permissions_json FROM users WHERE is_active = 1")
        .map_err(|e| format!("Gagal query users: {}", e))?;

    let rows = stmt
        .query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, String>(4)?,
                r.get::<_, String>(5)?,
            ))
        })
        .map_err(|e| format!("Gagal membaca users: {}", e))?;

    for row in rows.flatten() {
        let (id, outlet_id, name, role, pin_hash, permissions_json) = row;
        if verify_salted_pin(trimmed, &pin_hash) {
            return Ok(CashierSessionUserDto {
                id,
                outlet_id,
                name,
                role,
                permissions_json,
            });
        }
    }

    Err("PIN tidak valid. Periksa kembali PIN Anda.".to_string())
}

#[tauri::command]
pub fn verify_owner_pin(db: State<'_, DbState>, pin: String) -> Result<OwnerVerifyDto, String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;
    verify_owner_pin_internal(&conn, &pin)
}

#[tauri::command]
pub fn get_pos_catalog(
    db: State<'_, DbState>,
    outlet_id: Option<String>,
) -> Result<PosCatalogDto, String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;

    let (resolved_outlet_id, outlet_name) = resolve_default_outlet(&conn, outlet_id.as_deref())?;
    let cfg = get_all_config(&conn).unwrap_or_default();
    let business_name = cfg.get("business_name").cloned().unwrap_or_default();
    let pbjt_rate = cfg
        .get("pbjt_rate")
        .and_then(|v| v.parse::<f64>().ok())
        .unwrap_or(10.0);
    let pbjt_mode = cfg
        .get("pbjt_mode")
        .cloned()
        .unwrap_or_else(|| "inclusive".to_string());

    let categories: Vec<PosCategoryDto> = conn
        .prepare(
            "SELECT id, name, sort_order FROM categories
             WHERE outlet_id = ?1 AND is_active = 1 ORDER BY sort_order ASC, name ASC",
        )
        .and_then(|mut stmt| {
            let rows = stmt.query_map(params![resolved_outlet_id], |r| {
                Ok(PosCategoryDto {
                    id: r.get(0)?,
                    name: r.get(1)?,
                    sort_order: r.get(2)?,
                })
            })?;
            Ok(rows.filter_map(Result::ok).collect())
        })
        .unwrap_or_default();

    let products: Vec<PosProductDto> = conn
        .prepare(
            "SELECT id, category_id, sku, name, price, stock FROM products
             WHERE outlet_id = ?1 AND is_active = 1 ORDER BY name ASC",
        )
        .and_then(|mut stmt| {
            let rows = stmt.query_map(params![resolved_outlet_id], |r| {
                Ok(PosProductDto {
                    id: r.get(0)?,
                    category_id: r.get(1)?,
                    sku: r.get(2)?,
                    name: r.get(3)?,
                    price: r.get(4)?,
                    stock: r.get(5)?,
                })
            })?;
            Ok(rows.filter_map(Result::ok).collect())
        })
        .unwrap_or_default();

    let active_shift: Option<ShiftDto> = conn
        .query_row(
            "SELECT id, outlet_id, cashier_id, opened_at, closed_at, opening_cash, expected_cash, actual_cash, status
             FROM shifts WHERE outlet_id = ?1 AND status = 'open' ORDER BY opened_at DESC LIMIT 1",
            params![resolved_outlet_id],
            |r| {
                Ok(ShiftDto {
                    id: r.get(0)?,
                    outlet_id: r.get(1)?,
                    cashier_id: r.get(2)?,
                    opened_at: r.get(3)?,
                    closed_at: r.get(4)?,
                    opening_cash: r.get(5)?,
                    expected_cash: r.get(6)?,
                    actual_cash: r.get(7)?,
                    status: r.get(8)?,
                })
            },
        )
        .ok();

    let qris_config: Option<QrisConfigDto> = conn
        .query_row(
            "SELECT id, outlet_id, mode, raw_emvco_payload, merchant_name, api_config_json, updated_at
             FROM qris_configs WHERE outlet_id = ?1 ORDER BY updated_at DESC LIMIT 1",
            params![resolved_outlet_id],
            |r| {
                Ok(QrisConfigDto {
                    id: r.get(0)?,
                    outlet_id: r.get(1)?,
                    mode: r.get(2)?,
                    raw_emvco_payload: r.get(3)?,
                    merchant_name: r.get(4)?,
                    api_config_json: r.get(5)?,
                    updated_at: r.get(6)?,
                })
            },
        )
        .ok();

    let pending_sync_count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM client_sync_queue WHERE status IN ('pending', 'failed')",
            [],
            |r| r.get(0),
        )
        .unwrap_or(0);

    let pos_mode: String = conn
        .query_row(
            "SELECT COALESCE(pos_mode, 'fnb') FROM outlets WHERE id = ?1",
            params![resolved_outlet_id],
            |r| r.get(0),
        )
        .ok()
        .or_else(|| cfg.get("pos_mode").cloned().filter(|s| !s.is_empty()))
        .unwrap_or_else(|| "fnb".to_string());

    Ok(PosCatalogDto {
        outlet_id: resolved_outlet_id,
        outlet_name,
        pos_mode,
        business_name,
        pbjt_rate,
        pbjt_mode,
        categories,
        products,
        active_shift,
        qris_config,
        pending_sync_count,
    })
}

#[tauri::command]
pub fn seed_demo_pos_products(db: State<'_, DbState>) -> Result<PosCatalogDto, String> {
    {
        let mut conn = db
            .conn
            .lock()
            .map_err(|_| "Gagal mengunci koneksi database".to_string())?;
        let (outlet_id, _) = resolve_default_outlet(&conn, None)?;
        let now = chrono::Utc::now().to_rfc3339();

        let tx = conn
            .transaction()
            .map_err(|e| format!("Gagal memulai transaksi seed demo: {}", e))?;

        let cat_kopi = uuid::Uuid::new_v4().to_string();
        let cat_makan = uuid::Uuid::new_v4().to_string();
        let cat_snack = uuid::Uuid::new_v4().to_string();

        for (cid, name, order) in [
            (&cat_kopi, "Minuman & Kopi", 1),
            (&cat_makan, "Makanan Utama", 2),
            (&cat_snack, "Camilan", 3),
        ] {
            tx.execute(
                "INSERT INTO categories (id, outlet_id, name, sort_order, is_active, created_at)
                 VALUES (?1, ?2, ?3, ?4, 1, ?5)",
                params![cid, outlet_id, name, order, now],
            )
            .map_err(|e| e.to_string())?;
        }

        let demo_products = [
            (&cat_kopi, "KP-001", "Es Kopi Susu Gula Aren", 22000.0, 9000.0, 50.0),
            (&cat_kopi, "KP-002", "Americano Iced", 18000.0, 6500.0, 50.0),
            (&cat_kopi, "KP-003", "Matcha Latte", 26000.0, 11000.0, 40.0),
            (&cat_makan, "MK-001", "Nasi Goreng Nusantara", 32000.0, 14000.0, 30.0),
            (&cat_makan, "MK-002", "Rice Bowl Ayam Sambal Matah", 29000.0, 13000.0, 35.0),
            (&cat_snack, "SN-001", "Kentang Goreng Truffle", 20000.0, 8000.0, 45.0),
        ];

        for (cat_id, sku, name, price, cost, stock) in demo_products {
            let pid = uuid::Uuid::new_v4().to_string();
            tx.execute(
                "INSERT INTO products (id, outlet_id, category_id, sku, name, price, cost_price, stock, is_active, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 1, ?9)",
                params![pid, outlet_id, cat_id, sku, name, price, cost, stock, now],
            )
            .map_err(|e| e.to_string())?;
        }

        tx.commit().map_err(|e| e.to_string())?;
    }

    get_pos_catalog(db, None)
}

#[tauri::command]
pub fn open_shift(
    db: State<'_, DbState>,
    cashier_id: String,
    opening_cash: f64,
) -> Result<ShiftDto, String> {
    if opening_cash < 0.0 {
        return Err("Modal awal kas tidak boleh negatif.".to_string());
    }

    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;

    let (outlet_id, _) = resolve_default_outlet(&conn, None)?;
    let cfg = get_all_config(&conn).unwrap_or_default();
    let device_role = cfg.get("device_role").map(String::as_str).unwrap_or("");

    let id = uuid::Uuid::new_v4().to_string();
    let opened_at = chrono::Utc::now().to_rfc3339();
    let rounded_opening = opening_cash.round();

    conn.execute(
        "INSERT INTO shifts (id, outlet_id, cashier_id, opened_at, closed_at, opening_cash, expected_cash, actual_cash, status)
         VALUES (?1, ?2, ?3, ?4, NULL, ?5, ?5, NULL, 'open')",
        params![id, outlet_id, cashier_id, opened_at, rounded_opening],
    )
    .map_err(|e| format!("Gagal membuka shift: {}", e))?;

    let shift = ShiftDto {
        id: id.clone(),
        outlet_id: outlet_id.clone(),
        cashier_id: cashier_id.clone(),
        opened_at: opened_at.clone(),
        closed_at: None,
        opening_cash: rounded_opening,
        expected_cash: rounded_opening,
        actual_cash: None,
        status: "open".to_string(),
    };

    if device_role == "cashier_client" {
        let payload = serde_json::to_string(&ShiftSyncDto {
            id: shift.id.clone(),
            outlet_id: shift.outlet_id.clone(),
            cashier_id: shift.cashier_id.clone(),
            opened_at: shift.opened_at.clone(),
            closed_at: None,
            opening_cash: shift.opening_cash,
            expected_cash: shift.expected_cash,
            actual_cash: None,
            status: "open".to_string(),
            cash_movements: vec![],
        })
        .unwrap_or_default();
        enqueue_client_sync(&conn, "shift", &id, &payload)?;
    }

    Ok(shift)
}

#[tauri::command]
pub fn record_shift_cash(
    db: State<'_, DbState>,
    shift_id: String,
    movement_type: String,
    amount: f64,
    note: String,
) -> Result<ShiftSummaryDto, String> {
    let mv_type = movement_type.trim().to_lowercase();
    if mv_type != "in" && mv_type != "out" {
        return Err("Tipe mutasi kas harus 'in' atau 'out'.".to_string());
    }
    if amount <= 0.0 {
        return Err("Nominal kas kecil harus lebih besar dari 0.".to_string());
    }

    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;

    let id = uuid::Uuid::new_v4().to_string();
    let now = chrono::Utc::now().to_rfc3339();
    conn.execute(
        "INSERT INTO shift_cash_movements (id, shift_id, type, amount, note, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![id, shift_id, mv_type, amount.round(), note.trim(), now],
    )
    .map_err(|e| format!("Gagal mencatat kas kecil: {}", e))?;

    let summary = compute_shift_summary_internal(&conn, &shift_id)?;
    let _ = conn.execute(
        "UPDATE shifts SET expected_cash = ?1 WHERE id = ?2",
        params![summary.expected_cash, shift_id],
    );

    Ok(summary)
}

#[tauri::command]
pub fn get_shift_summary(db: State<'_, DbState>, shift_id: String) -> Result<ShiftSummaryDto, String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;
    compute_shift_summary_internal(&conn, &shift_id)
}

#[tauri::command]
pub fn close_shift(
    db: State<'_, DbState>,
    shift_id: String,
    actual_cash: f64,
) -> Result<ShiftSummaryDto, String> {
    if actual_cash < 0.0 {
        return Err("Nominal kas fisik tidak boleh negatif.".to_string());
    }

    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;

    let summary = compute_shift_summary_internal(&conn, &shift_id)?;
    let closed_at = chrono::Utc::now().to_rfc3339();
    let rounded_actual = actual_cash.round();

    conn.execute(
        "UPDATE shifts SET closed_at = ?1, expected_cash = ?2, actual_cash = ?3, status = 'closed' WHERE id = ?4",
        params![closed_at, summary.expected_cash, rounded_actual, shift_id],
    )
    .map_err(|e| format!("Gagal menutup shift: {}", e))?;

    let updated = compute_shift_summary_internal(&conn, &shift_id)?;

    let cfg = get_all_config(&conn).unwrap_or_default();
    if cfg.get("device_role").map(String::as_str) == Some("cashier_client") {
        let payload = serde_json::to_string(&ShiftSyncDto {
            id: updated.shift.id.clone(),
            outlet_id: updated.shift.outlet_id.clone(),
            cashier_id: updated.shift.cashier_id.clone(),
            opened_at: updated.shift.opened_at.clone(),
            closed_at: updated.shift.closed_at.clone(),
            opening_cash: updated.shift.opening_cash,
            expected_cash: updated.expected_cash,
            actual_cash: updated.shift.actual_cash,
            status: "closed".to_string(),
            cash_movements: updated
                .movements
                .iter()
                .map(|m| ShiftCashMovementSyncDto {
                    id: m.id.clone(),
                    shift_id: m.shift_id.clone(),
                    movement_type: m.movement_type.clone(),
                    amount: m.amount,
                    note: m.note.clone(),
                    created_at: m.created_at.clone(),
                })
                .collect(),
        })
        .unwrap_or_default();
        enqueue_client_sync(&conn, "shift", &shift_id, &payload)?;
    }

    Ok(updated)
}

#[tauri::command]
pub fn calculate_cart_totals(
    db: State<'_, DbState>,
    items: Vec<CartItemInput>,
    discount_amount: f64,
) -> Result<CartTotalsDto, String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;
    let cfg = get_all_config(&conn).unwrap_or_default();
    let pbjt_rate = cfg
        .get("pbjt_rate")
        .and_then(|v| v.parse::<f64>().ok())
        .unwrap_or(10.0);
    let pbjt_mode = cfg
        .get("pbjt_mode")
        .cloned()
        .unwrap_or_else(|| "inclusive".to_string());

    Ok(compute_totals_internal(&items, discount_amount, pbjt_rate, &pbjt_mode))
}

#[tauri::command]
pub fn create_transaction(
    db: State<'_, DbState>,
    payload: CreateTransactionPayload,
) -> Result<TransactionReceiptDto, String> {
    let mut conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;
    create_transaction_with_conn(&mut conn, payload)
}

pub(crate) fn create_transaction_with_conn(
    conn: &mut Connection,
    payload: CreateTransactionPayload,
) -> Result<TransactionReceiptDto, String> {
    if payload.items.is_empty() {
        return Err("Keranjang belanja masih kosong.".to_string());
    }

    let method = payload.payment_method.trim().to_lowercase();
    if !matches!(method.as_str(), "cash" | "qris" | "transfer" | "split") {
        return Err("Metode pembayaran tidak valid.".to_string());
    }

    let (outlet_id, outlet_name) = resolve_default_outlet(conn, payload.outlet_id.as_deref())?;
    let cfg = get_all_config(conn).unwrap_or_default();
    let business_name = cfg.get("business_name").cloned().unwrap_or_default();
    let device_role = cfg.get("device_role").cloned().unwrap_or_default();
    let pbjt_rate = cfg
        .get("pbjt_rate")
        .and_then(|v| v.parse::<f64>().ok())
        .unwrap_or(10.0);
    let pbjt_mode = cfg
        .get("pbjt_mode")
        .cloned()
        .unwrap_or_else(|| "inclusive".to_string());

    let totals = compute_totals_internal(&payload.items, payload.discount_amount, pbjt_rate, &pbjt_mode);

    let cashier_name: String = conn
        .query_row(
            "SELECT name FROM users WHERE id = ?1",
            params![payload.cashier_id],
            |r| r.get(0),
        )
        .unwrap_or_else(|_| "Kasir".to_string());

    let now = chrono::Utc::now();
    let now_str = now.to_rfc3339();
    let date_prefix = now.format("%Y%m%d").to_string();
    let today_count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM transactions WHERE receipt_no LIKE ?1",
            params![format!("VLR-{}-%", date_prefix)],
            |r| r.get(0),
        )
        .unwrap_or(0);
    let receipt_no = format!("VLR-{}-{:04}", date_prefix, today_count + 1);
    let tx_id = uuid::Uuid::new_v4().to_string();

    let change_amount = if method == "cash" {
        payload.cash_received.map(|c| (c - totals.grand_total).max(0.0))
    } else {
        None
    };

    let db_tx = conn
        .transaction()
        .map_err(|e| format!("Gagal memulai transaksi database: {}", e))?;

    db_tx
        .execute(
            "INSERT INTO transactions
             (id, outlet_id, shift_id, cashier_id, receipt_no, subtotal, discount_amount, pbjt_amount, total_amount, payment_method, status, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, 'paid', ?11)",
            params![
                tx_id,
                outlet_id,
                payload.shift_id,
                payload.cashier_id,
                receipt_no,
                totals.subtotal,
                totals.discount_amount,
                totals.pbjt_amount,
                totals.grand_total,
                method,
                now_str
            ],
        )
        .map_err(|e| format!("Gagal menyimpan transaksi: {}", e))?;

    let mut receipt_items = Vec::with_capacity(payload.items.len());
    let mut sync_items = Vec::with_capacity(payload.items.len());

    for item in &payload.items {
        let item_id = uuid::Uuid::new_v4().to_string();
        let line_subtotal = (item.qty.max(0.0) * item.unit_price.max(0.0)).round();
        let display_name = match item.note.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            Some(n) => format!("{} ({})", item.product_name, n),
            None => item.product_name.clone(),
        };

        db_tx
            .execute(
                "INSERT INTO transaction_items
                 (id, transaction_id, product_id, product_name, qty, unit_price, subtotal)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                params![
                    item_id,
                    tx_id,
                    item.product_id,
                    display_name,
                    item.qty,
                    item.unit_price,
                    line_subtotal
                ],
            )
            .map_err(|e| format!("Gagal menyimpan item transaksi: {}", e))?;

        // Kurangi stok lokal sementara + potong stok bahan baku resep jika Mode Pro
        if let Some(ref pid) = item.product_id {
            let _ = db_tx.execute(
                "UPDATE products SET stock = MAX(0, stock - ?1), updated_at = ?2 WHERE id = ?3",
                params![item.qty, now_str, pid],
            );
            crate::db::deduct_pro_recipe_ingredients(&db_tx, pid, item.qty);
        }

        receipt_items.push(ReceiptItemDto {
            id: item_id.clone(),
            product_id: item.product_id.clone(),
            product_name: display_name.clone(),
            qty: item.qty,
            unit_price: item.unit_price,
            subtotal: line_subtotal,
        });

        sync_items.push(TransactionItemSyncDto {
            id: item_id,
            transaction_id: tx_id.clone(),
            product_id: item.product_id.clone(),
            product_name: display_name,
            qty: item.qty,
            unit_price: item.unit_price,
            subtotal: line_subtotal,
        });
    }

    // Jika berjalan di Kasir Client -> masukkan ke client_sync_queue untuk dikirim ke Owner Hub
    // Jika berjalan langsung di Owner Hub -> masukkan langsung ke sync_outbox (persiapan Pemda Fase 6)
    if device_role == "cashier_client" {
        let sync_payload = serde_json::to_string(&TransactionSyncDto {
            id: tx_id.clone(),
            outlet_id: outlet_id.clone(),
            shift_id: payload.shift_id.clone(),
            cashier_id: payload.cashier_id.clone(),
            receipt_no: receipt_no.clone(),
            subtotal: totals.subtotal,
            discount_amount: totals.discount_amount,
            pbjt_amount: totals.pbjt_amount,
            total_amount: totals.grand_total,
            payment_method: method.clone(),
            status: "paid".to_string(),
            created_at: now_str.clone(),
            items: sync_items,
        })
        .unwrap_or_default();

        enqueue_client_sync(&db_tx, "transaction", &tx_id, &sync_payload)?;
    } else {
        let outbox_id = uuid::Uuid::new_v4().to_string();
        let outbox_payload = serde_json::json!({
            "transaction_id": tx_id,
            "outlet_id": outlet_id,
            "receipt_no": receipt_no,
            "subtotal": totals.subtotal,
            "discount_amount": totals.discount_amount,
            "pbjt_amount": totals.pbjt_amount,
            "total_amount": totals.grand_total,
            "payment_method": method,
            "status": "paid",
            "created_at": now_str
        })
        .to_string();
        db_tx
            .execute(
                "INSERT INTO sync_outbox (id, entity_type, entity_id, payload_json, status, retry_count, created_at)
                 VALUES (?1, 'transaction', ?2, ?3, 'pending', 0, ?4)",
                params![outbox_id, tx_id, outbox_payload, now_str],
            )
            .map_err(|e| format!("Gagal mencatat sync_outbox: {}", e))?;
    }

    db_tx
        .commit()
        .map_err(|e| format!("Gagal commit transaksi: {}", e))?;

    Ok(TransactionReceiptDto {
        id: tx_id,
        outlet_id,
        outlet_name,
        business_name,
        shift_id: payload.shift_id,
        cashier_id: payload.cashier_id,
        cashier_name,
        receipt_no,
        subtotal: totals.subtotal,
        discount_amount: totals.discount_amount,
        pbjt_rate,
        pbjt_mode,
        pbjt_amount: totals.pbjt_amount,
        total_amount: totals.grand_total,
        payment_method: method,
        status: "paid".to_string(),
        created_at: now_str,
        cash_received: payload.cash_received,
        change_amount,
        items: receipt_items,
    })
}

#[tauri::command]
pub fn list_today_transactions(
    db: State<'_, DbState>,
    shift_id: Option<String>,
) -> Result<Vec<TransactionReceiptDto>, String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;

    let cfg = get_all_config(&conn).unwrap_or_default();
    let business_name = cfg.get("business_name").cloned().unwrap_or_default();
    let pbjt_rate = cfg
        .get("pbjt_rate")
        .and_then(|v| v.parse::<f64>().ok())
        .unwrap_or(10.0);
    let pbjt_mode = cfg
        .get("pbjt_mode")
        .cloned()
        .unwrap_or_else(|| "inclusive".to_string());

    let today_prefix = format!("VLR-{}-%", chrono::Utc::now().format("%Y%m%d"));

    let mut stmt = if shift_id.as_deref().map(|s| !s.is_empty()).unwrap_or(false) {
        conn.prepare(
            "SELECT t.id, t.outlet_id, COALESCE(o.name, 'Outlet'), t.shift_id, t.cashier_id, COALESCE(u.name, 'Kasir'),
                    t.receipt_no, t.subtotal, t.discount_amount, t.pbjt_amount, t.total_amount, t.payment_method, t.status, t.created_at
             FROM transactions t
             LEFT JOIN outlets o ON o.id = t.outlet_id
             LEFT JOIN users u ON u.id = t.cashier_id
             WHERE t.shift_id = ?1
             ORDER BY t.created_at DESC",
        )
        .map_err(|e| e.to_string())?
    } else {
        conn.prepare(
            "SELECT t.id, t.outlet_id, COALESCE(o.name, 'Outlet'), t.shift_id, t.cashier_id, COALESCE(u.name, 'Kasir'),
                    t.receipt_no, t.subtotal, t.discount_amount, t.pbjt_amount, t.total_amount, t.payment_method, t.status, t.created_at
             FROM transactions t
             LEFT JOIN outlets o ON o.id = t.outlet_id
             LEFT JOIN users u ON u.id = t.cashier_id
             WHERE t.receipt_no LIKE ?1
             ORDER BY t.created_at DESC",
        )
        .map_err(|e| e.to_string())?
    };

    let param_val = shift_id
        .filter(|s| !s.is_empty())
        .unwrap_or(today_prefix);

    let tx_rows: Vec<TransactionReceiptDto> = stmt
        .query_map(params![param_val], |r| {
            Ok(TransactionReceiptDto {
                id: r.get(0)?,
                outlet_id: r.get(1)?,
                outlet_name: r.get(2)?,
                business_name: business_name.clone(),
                shift_id: r.get(3)?,
                cashier_id: r.get(4)?,
                cashier_name: r.get(5)?,
                receipt_no: r.get(6)?,
                subtotal: r.get(7)?,
                discount_amount: r.get(8)?,
                pbjt_rate,
                pbjt_mode: pbjt_mode.clone(),
                pbjt_amount: r.get(9)?,
                total_amount: r.get(10)?,
                payment_method: r.get(11)?,
                status: r.get(12)?,
                created_at: r.get(13)?,
                cash_received: None,
                change_amount: None,
                items: vec![],
            })
        })
        .map_err(|e| e.to_string())?
        .filter_map(Result::ok)
        .collect();

    let mut result = Vec::with_capacity(tx_rows.len());
    for mut tx_dto in tx_rows {
        let items: Vec<ReceiptItemDto> = conn
            .prepare(
                "SELECT id, product_id, product_name, qty, unit_price, subtotal
                 FROM transaction_items WHERE transaction_id = ?1",
            )
            .and_then(|mut s| {
                let rows = s.query_map(params![tx_dto.id], |r| {
                    Ok(ReceiptItemDto {
                        id: r.get(0)?,
                        product_id: r.get(1)?,
                        product_name: r.get(2)?,
                        qty: r.get(3)?,
                        unit_price: r.get(4)?,
                        subtotal: r.get(5)?,
                    })
                })?;
                Ok(rows.filter_map(Result::ok).collect())
            })
            .unwrap_or_default();
        tx_dto.items = items;
        result.push(tx_dto);
    }

    Ok(result)
}

#[tauri::command]
pub fn void_or_refund_transaction(
    db: State<'_, DbState>,
    transaction_id: String,
    action: String,
    reason: String,
    owner_pin: String,
) -> Result<String, String> {
    let normalized = action.trim().to_lowercase();
    if normalized != "void" && normalized != "refund" {
        return Err("Aksi harus 'void' atau 'refund'.".to_string());
    }
    let clean_reason = reason.trim();
    if clean_reason.is_empty() {
        return Err("Alasan Void/Refund wajib diisi.".to_string());
    }

    let mut conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;

    // Wajib validasi PIN Owner
    let owner = verify_owner_pin_internal(&conn, &owner_pin)?;
    let cfg = get_all_config(&conn).unwrap_or_default();
    let device_role = cfg.get("device_role").cloned().unwrap_or_default();

    let current_status: String = conn
        .query_row(
            "SELECT status FROM transactions WHERE id = ?1",
            params![transaction_id],
            |r| r.get(0),
        )
        .map_err(|_| "Transaksi tidak ditemukan.".to_string())?;

    if current_status != "paid" {
        return Err(format!(
            "Transaksi sudah berstatus '{}' dan tidak dapat diubah lagi.",
            current_status
        ));
    }

    let now_str = chrono::Utc::now().to_rfc3339();
    let audit_id = uuid::Uuid::new_v4().to_string();

    let db_tx = conn
        .transaction()
        .map_err(|e| format!("Gagal memulai transaksi void/refund: {}", e))?;

    // Ubah status — TIDAK PERNAH menghapus baris transaksi
    db_tx
        .execute(
            "UPDATE transactions SET status = ?1 WHERE id = ?2",
            params![normalized, transaction_id],
        )
        .map_err(|e| format!("Gagal memperbarui status transaksi: {}", e))?;

    let details = serde_json::json!({
        "transaction_id": transaction_id,
        "action": normalized,
        "reason": clean_reason,
        "authorized_by_owner": owner.owner_name
    })
    .to_string();

    db_tx
        .execute(
            "INSERT INTO audit_logs (id, user_id, action, details_json, created_at)
             VALUES (?1, ?2, 'TRANSACTION_VOID_REFUND', ?3, ?4)",
            params![audit_id, owner.owner_id, details, now_str],
        )
        .map_err(|e| format!("Gagal mencatat audit log: {}", e))?;

    if device_role == "cashier_client" {
        let sync_payload = serde_json::to_string(&VoidSyncRequest {
            transaction_id: transaction_id.clone(),
            status: normalized.clone(),
            reason: clean_reason.to_string(),
            owner_id: Some(owner.owner_id),
            audit_log_id: Some(audit_id),
            created_at: now_str,
        })
        .unwrap_or_default();
        enqueue_client_sync(&db_tx, "void_refund", &transaction_id, &sync_payload)?;
    } else {
        let outbox_id = uuid::Uuid::new_v4().to_string();
        let outbox_payload = serde_json::json!({
            "transaction_id": transaction_id,
            "status": normalized,
            "reason": clean_reason,
            "created_at": now_str
        })
        .to_string();
        db_tx
            .execute(
                "INSERT INTO sync_outbox (id, entity_type, entity_id, payload_json, status, retry_count, created_at)
                 VALUES (?1, 'void_log', ?2, ?3, 'pending', 0, ?4)",
                params![outbox_id, transaction_id, outbox_payload, now_str],
            )
            .map_err(|e| format!("Gagal mencatat sync_outbox void_log: {}", e))?;
    }

    db_tx
        .commit()
        .map_err(|e| format!("Gagal commit void/refund: {}", e))?;

    Ok(normalized)
}

#[tauri::command]
pub fn save_held_order(
    db: State<'_, DbState>,
    payload: SaveHeldOrderPayload,
) -> Result<HeldOrderDto, String> {
    let label = payload.label.trim();
    if label.is_empty() {
        return Err("Label Open Bill (misal Meja 04 / Nama Pelanggan) wajib diisi.".to_string());
    }

    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;
    let (outlet_id, _) = resolve_default_outlet(&conn, payload.outlet_id.as_deref())?;
    let now = chrono::Utc::now().to_rfc3339();
    let id = payload
        .id
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| uuid::Uuid::new_v4().to_string());

    conn.execute(
        "INSERT INTO held_orders (id, outlet_id, cashier_id, label, items_json, discount_amount, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)
         ON CONFLICT(id) DO UPDATE SET
            label = excluded.label,
            items_json = excluded.items_json,
            discount_amount = excluded.discount_amount,
            updated_at = excluded.updated_at",
        params![
            id,
            outlet_id,
            payload.cashier_id,
            label,
            payload.items_json,
            payload.discount_amount.max(0.0),
            now
        ],
    )
    .map_err(|e| format!("Gagal menyimpan Open Bill: {}", e))?;

    Ok(HeldOrderDto {
        id,
        outlet_id,
        cashier_id: payload.cashier_id,
        label: label.to_string(),
        items_json: payload.items_json,
        discount_amount: payload.discount_amount.max(0.0),
        created_at: now.clone(),
        updated_at: now,
    })
}

#[tauri::command]
pub fn list_held_orders(
    db: State<'_, DbState>,
    outlet_id: Option<String>,
) -> Result<Vec<HeldOrderDto>, String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;
    let (resolved_outlet, _) = resolve_default_outlet(&conn, outlet_id.as_deref())?;

    let mut stmt = conn
        .prepare(
            "SELECT id, outlet_id, cashier_id, label, items_json, discount_amount, created_at, updated_at
             FROM held_orders WHERE outlet_id = ?1 ORDER BY updated_at DESC",
        )
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map(params![resolved_outlet], |r| {
            Ok(HeldOrderDto {
                id: r.get(0)?,
                outlet_id: r.get(1)?,
                cashier_id: r.get(2)?,
                label: r.get(3)?,
                items_json: r.get(4)?,
                discount_amount: r.get(5)?,
                created_at: r.get(6)?,
                updated_at: r.get(7)?,
            })
        })
        .map_err(|e| e.to_string())?;

    Ok(rows.filter_map(Result::ok).collect())
}

#[tauri::command]
pub fn delete_held_order(db: State<'_, DbState>, order_id: String) -> Result<(), String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;
    conn.execute("DELETE FROM held_orders WHERE id = ?1", params![order_id])
        .map_err(|e| format!("Gagal menghapus Open Bill: {}", e))?;
    Ok(())
}

#[tauri::command]
pub fn get_qris_config(
    db: State<'_, DbState>,
    outlet_id: Option<String>,
) -> Result<Option<QrisConfigDto>, String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;
    let (resolved_outlet, _) = resolve_default_outlet(&conn, outlet_id.as_deref())?;

    let config = conn
        .query_row(
            "SELECT id, outlet_id, mode, raw_emvco_payload, merchant_name, api_config_json, updated_at
             FROM qris_configs WHERE outlet_id = ?1 ORDER BY updated_at DESC LIMIT 1",
            params![resolved_outlet],
            |r| {
                Ok(QrisConfigDto {
                    id: r.get(0)?,
                    outlet_id: r.get(1)?,
                    mode: r.get(2)?,
                    raw_emvco_payload: r.get(3)?,
                    merchant_name: r.get(4)?,
                    api_config_json: r.get(5)?,
                    updated_at: r.get(6)?,
                })
            },
        )
        .ok();

    Ok(config)
}

#[tauri::command]
pub fn save_qris_config(
    db: State<'_, DbState>,
    mode: String,
    raw_payload: String,
    api_config_json: String,
    owner_pin: String,
) -> Result<QrisConfigDto, String> {
    let mode_norm = mode.trim().to_lowercase();
    if !matches!(mode_norm.as_str(), "static" | "static_to_dynamic" | "api_dynamic") {
        return Err("Mode QRIS harus 'static', 'static_to_dynamic', atau 'api_dynamic'.".to_string());
    }

    let mut conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;

    // Wajib validasi PIN Owner
    let owner = verify_owner_pin_internal(&conn, &owner_pin)?;
    let (outlet_id, _) = resolve_default_outlet(&conn, None)?;

    let clean_payload = raw_payload.trim().to_string();
    let merchant_name = if mode_norm == "api_dynamic" {
        let cfg = get_all_config(&conn).unwrap_or_default();
        cfg.get("business_name")
            .cloned()
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| "VELORA MERCHANT".to_string())
    } else {
        let parsed = parse_and_validate_qris(&clean_payload)?;
        parsed.merchant_name
    };

    let now = chrono::Utc::now().to_rfc3339();
    let existing_id: Option<String> = conn
        .query_row(
            "SELECT id FROM qris_configs WHERE outlet_id = ?1 LIMIT 1",
            params![outlet_id],
            |r| r.get(0),
        )
        .ok();
    let id = existing_id.unwrap_or_else(|| uuid::Uuid::new_v4().to_string());

    let db_tx = conn
        .transaction()
        .map_err(|e| format!("Gagal memulai transaksi simpan QRIS: {}", e))?;

    db_tx
        .execute(
            "INSERT INTO qris_configs (id, outlet_id, mode, raw_emvco_payload, merchant_name, api_config_json, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
             ON CONFLICT(id) DO UPDATE SET
                mode = excluded.mode,
                raw_emvco_payload = excluded.raw_emvco_payload,
                merchant_name = excluded.merchant_name,
                api_config_json = excluded.api_config_json,
                updated_at = excluded.updated_at",
            params![
                id,
                outlet_id,
                mode_norm,
                clean_payload,
                merchant_name,
                if api_config_json.trim().is_empty() {
                    "{}"
                } else {
                    api_config_json.trim()
                },
                now
            ],
        )
        .map_err(|e| format!("Gagal menyimpan konfigurasi QRIS: {}", e))?;

    let details = serde_json::json!({
        "outlet_id": outlet_id,
        "mode": mode_norm,
        "merchant_name": merchant_name
    })
    .to_string();
    insert_audit_log(&db_tx, Some(&owner.owner_id), "QRIS_CONFIG_UPDATED", &details)
        .map_err(|e| format!("Gagal mencatat audit log QRIS: {}", e))?;

    db_tx
        .commit()
        .map_err(|e| format!("Gagal commit konfigurasi QRIS: {}", e))?;

    Ok(QrisConfigDto {
        id,
        outlet_id,
        mode: mode_norm,
        raw_emvco_payload: clean_payload,
        merchant_name,
        api_config_json,
        updated_at: now,
    })
}

#[tauri::command]
pub fn build_qris_payment_string(
    db: State<'_, DbState>,
    outlet_id: Option<String>,
    amount: u64,
) -> Result<QrisPaymentStringDto, String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;
    let (resolved_outlet, _) = resolve_default_outlet(&conn, outlet_id.as_deref())?;

    let cfg: QrisConfigDto = conn
        .query_row(
            "SELECT id, outlet_id, mode, raw_emvco_payload, merchant_name, api_config_json, updated_at
             FROM qris_configs WHERE outlet_id = ?1 ORDER BY updated_at DESC LIMIT 1",
            params![resolved_outlet],
            |r| {
                Ok(QrisConfigDto {
                    id: r.get(0)?,
                    outlet_id: r.get(1)?,
                    mode: r.get(2)?,
                    raw_emvco_payload: r.get(3)?,
                    merchant_name: r.get(4)?,
                    api_config_json: r.get(5)?,
                    updated_at: r.get(6)?,
                })
            },
        )
        .map_err(|_| {
            "Konfigurasi QRIS belum diatur. Silakan buka menu Pengaturan QRIS terlebih dahulu."
                .to_string()
        })?;

    let qr_string = match cfg.mode.as_str() {
        "static_to_dynamic" => generate_dynamic_qris(&cfg.raw_emvco_payload, amount)?,
        "static" => cfg.raw_emvco_payload.clone(),
        "api_dynamic" => format!(
            "VELORA-QRIS-API-PLACEHOLDER|MERCHANT={}|AMOUNT={}",
            cfg.merchant_name, amount
        ),
        other => return Err(format!("Mode QRIS tidak dikenali: {}", other)),
    };

    Ok(QrisPaymentStringDto {
        mode: cfg.mode,
        qr_string,
        merchant_name: cfg.merchant_name,
        amount,
    })
}

#[tauri::command]
pub async fn sync_pending_queue_to_hub(db: State<'_, DbState>) -> Result<SyncQueueResultDto, String> {
    let (hub_ip, hub_port, device_token, pending_rows): (
        String,
        u16,
        String,
        Vec<(String, String, String)>,
    ) = {
        let conn = db
            .conn
            .lock()
            .map_err(|_| "Gagal mengunci koneksi database".to_string())?;
        let cfg = get_all_config(&conn).unwrap_or_default();
        let ip = cfg.get("hub_ip").cloned().unwrap_or_default();
        let port = cfg
            .get("hub_port")
            .and_then(|v| v.parse::<u16>().ok())
            .unwrap_or(8420);
        let token = cfg.get("device_token").cloned().unwrap_or_default();

        let mut stmt = conn
            .prepare(
                "SELECT id, entity_type, payload_json FROM client_sync_queue
                 WHERE status IN ('pending', 'failed') ORDER BY created_at ASC",
            )
            .map_err(|e| e.to_string())?;
        let rows: Vec<(String, String, String)> = stmt
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
            .map_err(|e| e.to_string())?
            .filter_map(Result::ok)
            .collect();

        (ip, port, token, rows)
    };

    if pending_rows.is_empty() {
        return Ok(SyncQueueResultDto {
            synced_count: 0,
            failed_count: 0,
            remaining_pending: 0,
            revoked: false,
            message: "Semua data sudah tersinkronisasi.".to_string(),
        });
    }

    if hub_ip.is_empty() || device_token.is_empty() {
        return Err("Perangkat belum terhubung ke Owner Hub.".to_string());
    }

    let client = reqwest::Client::builder()
        .no_proxy()
        .timeout(Duration::from_secs(8))
        .build()
        .map_err(|e| e.to_string())?;

    let mut synced_count = 0usize;
    let mut failed_count = 0usize;
    let mut revoked = false;
    let base = format!("http://{}:{}", hub_ip, hub_port);
    let token_hash = crate::hub_server::routes::sha256_hex(&device_token);

    for (queue_id, entity_type, payload_json) in pending_rows {
        let ts = chrono::Utc::now().timestamp().to_string();
        let resp_res = match entity_type.as_str() {
            "transaction" => {
                let tx_dto: Result<TransactionSyncDto, _> = serde_json::from_str(&payload_json);
                match tx_dto {
                    Ok(t) => {
                        let raw_body = serde_json::json!({ "transactions": [t] }).to_string();
                        let sig = crate::hub_server::routes::sign_payload_sha256(
                            &token_hash,
                            &ts,
                            &raw_body,
                        );
                        client
                            .post(format!("{}/api/local/sync/transactions", base))
                            .bearer_auth(&device_token)
                            .header("Content-Type", "application/json")
                            .header("X-Velora-Timestamp", &ts)
                            .header("X-Velora-Signature-SHA256", &sig)
                            .body(raw_body)
                            .send()
                            .await
                    }
                    Err(_) => {
                        failed_count += 1;
                        continue;
                    }
                }
            }
            "shift" => {
                let sh_dto: Result<ShiftSyncDto, _> = serde_json::from_str(&payload_json);
                match sh_dto {
                    Ok(s) => {
                        let raw_body = serde_json::to_string(&s).unwrap_or_default();
                        let sig = crate::hub_server::routes::sign_payload_sha256(
                            &token_hash,
                            &ts,
                            &raw_body,
                        );
                        client
                            .post(format!("{}/api/local/sync/shifts", base))
                            .bearer_auth(&device_token)
                            .header("Content-Type", "application/json")
                            .header("X-Velora-Timestamp", &ts)
                            .header("X-Velora-Signature-SHA256", &sig)
                            .body(raw_body)
                            .send()
                            .await
                    }
                    Err(_) => {
                        failed_count += 1;
                        continue;
                    }
                }
            }
            "void_refund" => {
                let v_dto: Result<VoidSyncRequest, _> = serde_json::from_str(&payload_json);
                match v_dto {
                    Ok(v) => {
                        let raw_body = serde_json::to_string(&v).unwrap_or_default();
                        let sig = crate::hub_server::routes::sign_payload_sha256(
                            &token_hash,
                            &ts,
                            &raw_body,
                        );
                        client
                            .post(format!("{}/api/local/sync/void", base))
                            .bearer_auth(&device_token)
                            .header("Content-Type", "application/json")
                            .header("X-Velora-Timestamp", &ts)
                            .header("X-Velora-Signature-SHA256", &sig)
                            .body(raw_body)
                            .send()
                            .await
                    }
                    Err(_) => {
                        failed_count += 1;
                        continue;
                    }
                }
            }
            _ => continue,
        };

        let now = chrono::Utc::now().to_rfc3339();
        match resp_res {
            Ok(resp) if resp.status().is_success() => {
                if let Ok(conn) = db.conn.lock() {
                    let _ = conn.execute(
                        "UPDATE client_sync_queue SET status = 'synced', synced_at = ?1 WHERE id = ?2",
                        params![now, queue_id],
                    );
                }
                synced_count += 1;
            }
            Ok(resp) if resp.status().as_u16() == 401 => {
                let is_revoked = resp
                    .json::<ErrorBody>()
                    .await
                    .map(|b| b.error == "DEVICE_REVOKED")
                    .unwrap_or(false);
                if is_revoked {
                    revoked = true;
                }
                failed_count += 1;
                if let Ok(conn) = db.conn.lock() {
                    let _ = conn.execute(
                        "UPDATE client_sync_queue SET status = 'failed', retry_count = retry_count + 1 WHERE id = ?1",
                        params![queue_id],
                    );
                }
                if revoked {
                    break;
                }
            }
            _ => {
                failed_count += 1;
                if let Ok(conn) = db.conn.lock() {
                    let _ = conn.execute(
                        "UPDATE client_sync_queue SET status = 'failed', retry_count = retry_count + 1 WHERE id = ?1",
                        params![queue_id],
                    );
                }
            }
        }
    }

    let remaining_pending: i64 = db
        .conn
        .lock()
        .ok()
        .and_then(|conn| {
            conn.query_row(
                "SELECT COUNT(*) FROM client_sync_queue WHERE status IN ('pending', 'failed')",
                [],
                |r| r.get(0),
            )
            .ok()
        })
        .unwrap_or(0);

    let message = if revoked {
        "Akses perangkat telah dicabut oleh Owner Hub (DEVICE_REVOKED).".to_string()
    } else if failed_count == 0 {
        format!("{} data berhasil disinkronkan ke Owner Hub.", synced_count)
    } else {
        format!(
            "{} berhasil disinkronkan, {} tertunda (Hub mungkin sedang offline).",
            synced_count, failed_count
        )
    };

    Ok(SyncQueueResultDto {
        synced_count,
        failed_count,
        remaining_pending,
        revoked,
        message,
    })
}
