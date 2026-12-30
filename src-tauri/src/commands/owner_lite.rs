use crate::db::{insert_audit_log, DbState};
use crate::commands::pos::{ReceiptItemDto, ShiftCashMovementDto};
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tauri::State;

// ===== DTOs =====

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DailyTrendPointDto {
    pub date: String,
    pub label: String,
    pub net_sales: f64,
    pub pbjt_amount: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TopProductDto {
    pub product_name: String,
    pub total_qty: f64,
    pub total_revenue: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LiteDashboardSummaryDto {
    pub outlet_id: String,
    pub gross_sales: f64,
    pub net_sales: f64,
    pub pbjt_collected: f64,
    pub transaction_count: i64,
    pub void_count: i64,
    pub total_cash_out: f64,
    pub estimated_gross_profit: f64,
    pub low_stock_count: i64,
    pub daily_trend: Vec<DailyTrendPointDto>,
    pub top_products: Vec<TopProductDto>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CategoryLiteDto {
    pub id: String,
    pub outlet_id: String,
    pub name: String,
    pub sort_order: i64,
    pub product_count: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProductLiteDto {
    pub id: String,
    pub outlet_id: String,
    pub category_id: Option<String>,
    pub category_name: String,
    pub sku: String,
    pub name: String,
    pub price: f64,
    pub cost_price: f64,
    pub stock: f64,
    pub is_active: bool,
    pub is_low_stock: bool,
    pub updated_at: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpsertProductPayload {
    pub id: Option<String>,
    pub outlet_id: Option<String>,
    pub category_id: Option<String>,
    pub sku: String,
    pub name: String,
    pub price: f64,
    pub cost_price: f64,
    pub stock: f64,
    pub is_active: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CashbookItemDto {
    pub id: String,
    pub source: String, // "pos" | "manual"
    pub entry_type: String, // "in" | "out"
    pub category: String,
    pub amount: f64,
    pub note: String,
    pub ref_transaction_id: Option<String>,
    pub is_deletable: bool,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CashbookListDto {
    pub entries: Vec<CashbookItemDto>,
    pub total_in: f64,
    pub total_out: f64,
    pub net_balance: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ShiftHistoryDto {
    pub id: String,
    pub outlet_id: String,
    pub cashier_id: String,
    pub cashier_name: String,
    pub opened_at: String,
    pub closed_at: Option<String>,
    pub opening_cash: f64,
    pub expected_cash: f64,
    pub actual_cash: Option<f64>,
    pub variance: Option<f64>,
    pub status: String,
    pub cash_movements: Vec<ShiftCashMovementDto>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaleHistoryItemDto {
    pub id: String,
    pub outlet_id: String,
    pub outlet_name: String,
    pub shift_id: Option<String>,
    pub cashier_id: String,
    pub cashier_name: String,
    pub receipt_no: String,
    pub subtotal: f64,
    pub discount_amount: f64,
    pub pbjt_amount: f64,
    pub total_amount: f64,
    pub payment_method: String,
    pub status: String,
    pub created_at: String,
    pub items: Vec<ReceiptItemDto>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CashierAccountLiteDto {
    pub id: String,
    pub outlet_id: String,
    pub name: String,
    pub role: String,
    pub is_active: bool,
    pub max_discount_percent: f64,
    pub created_at: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpsertCashierLitePayload {
    pub id: Option<String>,
    pub outlet_id: Option<String>,
    pub name: String,
    pub pin: Option<String>,
    pub is_active: bool,
    pub max_discount_percent: f64,
}

// ===== HELPERS =====

fn resolve_outlet_id(conn: &Connection, outlet_id: Option<&str>) -> Result<String, String> {
    if let Some(oid) = outlet_id.map(str::trim).filter(|s| !s.is_empty()) {
        return Ok(oid.to_string());
    }
    conn.query_row(
        "SELECT id FROM outlets WHERE is_active = 1 ORDER BY created_at ASC LIMIT 1",
        [],
        |r| r.get(0),
    )
    .map_err(|_| "Belum ada outlet aktif.".to_string())
}

fn normalize_date_bounds(date_from: Option<&str>, date_to: Option<&str>) -> (String, String) {
    let today = chrono::Utc::now().format("%Y-%m-%d").to_string();
    let from = date_from
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| {
            if s.len() == 10 {
                format!("{}T00:00:00", s)
            } else {
                s.to_string()
            }
        })
        .unwrap_or_else(|| format!("{}T00:00:00", today));

    let to = date_to
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| {
            if s.len() == 10 {
                format!("{}T23:59:59.999Z", s)
            } else {
                s.to_string()
            }
        })
        .unwrap_or_else(|| format!("{}T23:59:59.999Z", today));

    (from, to)
}

fn hash_pin_salted(pin: &str) -> String {
    let salt = uuid::Uuid::new_v4().to_string();
    let mut hasher = Sha256::new();
    hasher.update(format!("{}:{}", salt, pin).as_bytes());
    let digest = hex::encode(hasher.finalize());
    format!("{}:{}", salt, digest)
}

fn csv_escape(value: &str) -> String {
    if value.contains(',') || value.contains('"') || value.contains('\n') || value.contains('\r') {
        format!("\"{}\"", value.replace('"', "\"\""))
    } else {
        value.to_string()
    }
}

fn create_cashbook_entry_internal(
    conn: &mut Connection,
    outlet_id: &str,
    entry_type: &str,
    category: &str,
    amount: f64,
    note: &str,
    user_id: Option<&str>,
) -> Result<CashbookItemDto, String> {
    let clean_type = entry_type.trim().to_lowercase();
    if clean_type != "in" && clean_type != "out" {
        return Err("Tipe entri kas harus 'in' atau 'out'.".to_string());
    }
    if amount <= 0.0 {
        return Err("Nominal kas harus lebih besar dari 0.".to_string());
    }
    let clean_cat = category.trim();
    if clean_cat.is_empty() {
        return Err("Kategori kas wajib diisi.".to_string());
    }

    let id = uuid::Uuid::new_v4().to_string();
    let now = chrono::Utc::now().to_rfc3339();
    let rounded_amount = amount.round();

    let tx = conn
        .transaction()
        .map_err(|e| format!("Gagal memulai transaksi buku kas: {}", e))?;

    // PRIVASI: Hanya menulis ke cashbook_entries & audit_logs — TIDAK PERNAH ke sync_outbox!
    tx.execute(
        "INSERT INTO cashbook_entries (id, outlet_id, type, category, amount, note, ref_transaction_id, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, NULL, ?7)",
        params![id, outlet_id, clean_type, clean_cat, rounded_amount, note.trim(), now],
    )
    .map_err(|e| format!("Gagal menyimpan entri buku kas: {}", e))?;

    let details = serde_json::json!({
        "cashbook_id": id,
        "type": clean_type,
        "category": clean_cat,
        "amount": rounded_amount,
        "note": note.trim()
    })
    .to_string();
    insert_audit_log(&tx, user_id, "CASHBOOK_ENTRY_CREATED", &details)
        .map_err(|e| format!("Gagal mencatat audit log buku kas: {}", e))?;

    tx.commit()
        .map_err(|e| format!("Gagal commit buku kas: {}", e))?;

    Ok(CashbookItemDto {
        id,
        source: "manual".to_string(),
        entry_type: clean_type,
        category: clean_cat.to_string(),
        amount: rounded_amount,
        note: note.trim().to_string(),
        ref_transaction_id: None,
        is_deletable: true,
        created_at: now,
    })
}

// ===== A. DASHBOARD RINGKAS =====

#[tauri::command]
pub fn get_lite_dashboard_summary(
    db: State<'_, DbState>,
    outlet_id: Option<String>,
    date_from: Option<String>,
    date_to: Option<String>,
) -> Result<LiteDashboardSummaryDto, String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;

    let resolved_outlet = resolve_outlet_id(&conn, outlet_id.as_deref())?;
    let (from_iso, to_iso) = normalize_date_bounds(date_from.as_deref(), date_to.as_deref());

    let (gross_sales, net_sales, pbjt_collected, transaction_count): (f64, f64, f64, i64) = conn
        .query_row(
            "SELECT
                COALESCE(SUM(total_amount), 0),
                COALESCE(SUM(subtotal - discount_amount), 0),
                COALESCE(SUM(pbjt_amount), 0),
                COUNT(*)
             FROM transactions
             WHERE outlet_id = ?1 AND status = 'paid' AND created_at >= ?2 AND created_at <= ?3",
            params![resolved_outlet, from_iso, to_iso],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
        )
        .unwrap_or((0.0, 0.0, 0.0, 0));

    let void_count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM transactions
             WHERE outlet_id = ?1 AND status IN ('void', 'refund') AND created_at >= ?2 AND created_at <= ?3",
            params![resolved_outlet, from_iso, to_iso],
            |r| r.get(0),
        )
        .unwrap_or(0);

    let total_cash_out: f64 = conn
        .query_row(
            "SELECT COALESCE(SUM(amount), 0) FROM cashbook_entries
             WHERE outlet_id = ?1 AND type = 'out' AND created_at >= ?2 AND created_at <= ?3",
            params![resolved_outlet, from_iso, to_iso],
            |r| r.get(0),
        )
        .unwrap_or(0.0);

    let estimated_gross_profit = (net_sales - total_cash_out).round();

    let low_stock_count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM products WHERE outlet_id = ?1 AND is_active = 1 AND stock <= 5",
            params![resolved_outlet],
            |r| r.get(0),
        )
        .unwrap_or(0);

    // Tren 7 hari terakhir (selalu 7 titik tanggal lengkap)
    let today_date = chrono::Utc::now().date_naive();
    let mut daily_trend = Vec::with_capacity(7);
    for offset in (0..7).rev() {
        let day = today_date - chrono::Duration::days(offset);
        let date_str = day.format("%Y-%m-%d").to_string();
        let label = day.format("%d/%m").to_string();
        let day_start = format!("{}T00:00:00", date_str);
        let day_end = format!("{}T23:59:59.999Z", date_str);

        let (day_net, day_pbjt): (f64, f64) = conn
            .query_row(
                "SELECT
                    COALESCE(SUM(subtotal - discount_amount), 0),
                    COALESCE(SUM(pbjt_amount), 0)
                 FROM transactions
                 WHERE outlet_id = ?1 AND status = 'paid' AND created_at >= ?2 AND created_at <= ?3",
                params![resolved_outlet, day_start, day_end],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .unwrap_or((0.0, 0.0));

        daily_trend.push(DailyTrendPointDto {
            date: date_str,
            label,
            net_sales: day_net,
            pbjt_amount: day_pbjt,
        });
    }

    // 5 Produk Terlaris pada rentang waktu terpilih
    let top_products: Vec<TopProductDto> = conn
        .prepare(
            "SELECT ti.product_name, COALESCE(SUM(ti.qty), 0) AS qty_sum, COALESCE(SUM(ti.subtotal), 0) AS rev_sum
             FROM transaction_items ti
             INNER JOIN transactions t ON t.id = ti.transaction_id
             WHERE t.outlet_id = ?1 AND t.status = 'paid' AND t.created_at >= ?2 AND t.created_at <= ?3
             GROUP BY ti.product_name
             ORDER BY qty_sum DESC, rev_sum DESC
             LIMIT 5",
        )
        .and_then(|mut stmt| {
            let rows = stmt.query_map(params![resolved_outlet, from_iso, to_iso], |r| {
                Ok(TopProductDto {
                    product_name: r.get(0)?,
                    total_qty: r.get(1)?,
                    total_revenue: r.get(2)?,
                })
            })?;
            Ok(rows.filter_map(Result::ok).collect())
        })
        .unwrap_or_default();

    Ok(LiteDashboardSummaryDto {
        outlet_id: resolved_outlet,
        gross_sales,
        net_sales,
        pbjt_collected,
        transaction_count,
        void_count,
        total_cash_out,
        estimated_gross_profit,
        low_stock_count,
        daily_trend,
        top_products,
    })
}

// ===== B. MANAJEMEN KATEGORI, PRODUK & STOK RINGKAS =====

#[tauri::command]
pub fn list_categories(
    db: State<'_, DbState>,
    outlet_id: Option<String>,
) -> Result<Vec<CategoryLiteDto>, String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;
    let resolved_outlet = resolve_outlet_id(&conn, outlet_id.as_deref())?;

    let mut stmt = conn
        .prepare(
            "SELECT c.id, c.outlet_id, c.name, c.sort_order,
                    (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id) AS prod_count
             FROM categories c
             WHERE c.outlet_id = ?1 AND c.is_active = 1
             ORDER BY c.sort_order ASC, c.name ASC",
        )
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map(params![resolved_outlet], |r| {
            Ok(CategoryLiteDto {
                id: r.get(0)?,
                outlet_id: r.get(1)?,
                name: r.get(2)?,
                sort_order: r.get(3)?,
                product_count: r.get(4)?,
            })
        })
        .map_err(|e| e.to_string())?;

    Ok(rows.filter_map(Result::ok).collect())
}

#[tauri::command]
pub fn create_category(
    db: State<'_, DbState>,
    outlet_id: Option<String>,
    name: String,
) -> Result<CategoryLiteDto, String> {
    let clean_name = name.trim();
    if clean_name.is_empty() {
        return Err("Nama kategori wajib diisi.".to_string());
    }

    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;
    let resolved_outlet = resolve_outlet_id(&conn, outlet_id.as_deref())?;

    let max_order: i64 = conn
        .query_row(
            "SELECT COALESCE(MAX(sort_order), 0) FROM categories WHERE outlet_id = ?1",
            params![resolved_outlet],
            |r| r.get(0),
        )
        .unwrap_or(0);

    let id = uuid::Uuid::new_v4().to_string();
    let now = chrono::Utc::now().to_rfc3339();
    conn.execute(
        "INSERT INTO categories (id, outlet_id, name, sort_order, is_active, created_at)
         VALUES (?1, ?2, ?3, ?4, 1, ?5)",
        params![id, resolved_outlet, clean_name, max_order + 1, now],
    )
    .map_err(|e| format!("Gagal membuat kategori: {}", e))?;

    Ok(CategoryLiteDto {
        id,
        outlet_id: resolved_outlet,
        name: clean_name.to_string(),
        sort_order: max_order + 1,
        product_count: 0,
    })
}

#[tauri::command]
pub fn delete_category(db: State<'_, DbState>, id: String) -> Result<(), String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;

    conn.execute("DELETE FROM categories WHERE id = ?1", params![id])
        .map_err(|e| format!("Gagal menghapus kategori: {}", e))?;
    Ok(())
}

#[tauri::command]
pub fn list_products(
    db: State<'_, DbState>,
    outlet_id: Option<String>,
    search: Option<String>,
    category_id: Option<String>,
) -> Result<Vec<ProductLiteDto>, String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;
    let resolved_outlet = resolve_outlet_id(&conn, outlet_id.as_deref())?;
    let q = search.unwrap_or_default().trim().to_lowercase();
    let cat_filter = category_id.unwrap_or_default().trim().to_string();

    let mut stmt = conn
        .prepare(
            "SELECT p.id, p.outlet_id, p.category_id, COALESCE(c.name, 'Tanpa Kategori'),
                    p.sku, p.name, p.price, p.cost_price, p.stock, p.is_active, p.updated_at
             FROM products p
             LEFT JOIN categories c ON c.id = p.category_id
             WHERE p.outlet_id = ?1
             ORDER BY p.is_active DESC, p.name ASC",
        )
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map(params![resolved_outlet], |r| {
            let is_active_int: i64 = r.get(9)?;
            let stock: f64 = r.get(8)?;
            let is_active = is_active_int != 0;
            Ok(ProductLiteDto {
                id: r.get(0)?,
                outlet_id: r.get(1)?,
                category_id: r.get(2)?,
                category_name: r.get(3)?,
                sku: r.get(4)?,
                name: r.get(5)?,
                price: r.get(6)?,
                cost_price: r.get(7)?,
                stock,
                is_active,
                is_low_stock: is_active && stock <= 5.0,
                updated_at: r.get(10)?,
            })
        })
        .map_err(|e| e.to_string())?;

    let filtered = rows
        .filter_map(Result::ok)
        .filter(|p| {
            let match_cat =
                cat_filter.is_empty() || cat_filter == "all" || p.category_id.as_deref() == Some(cat_filter.as_str());
            let match_q = q.is_empty()
                || p.name.to_lowercase().contains(&q)
                || p.sku.to_lowercase().contains(&q)
                || p.category_name.to_lowercase().contains(&q);
            match_cat && match_q
        })
        .collect();

    Ok(filtered)
}

#[tauri::command]
pub fn upsert_product(
    db: State<'_, DbState>,
    payload: UpsertProductPayload,
) -> Result<ProductLiteDto, String> {
    let clean_name = payload.name.trim();
    if clean_name.is_empty() {
        return Err("Nama produk wajib diisi.".to_string());
    }
    if payload.price < 0.0 || payload.cost_price < 0.0 {
        return Err("Harga jual dan HPP tidak boleh negatif.".to_string());
    }
    if payload.stock < 0.0 {
        return Err("Stok awal tidak boleh negatif.".to_string());
    }

    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;
    let resolved_outlet = resolve_outlet_id(&conn, payload.outlet_id.as_deref())?;
    let now = chrono::Utc::now().to_rfc3339();
    let id = payload
        .id
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| uuid::Uuid::new_v4().to_string());
    let category_id = payload.category_id.filter(|s| !s.trim().is_empty());
    let is_active_int = if payload.is_active { 1 } else { 0 };

    conn.execute(
        "INSERT INTO products (id, outlet_id, category_id, sku, name, price, cost_price, stock, is_active, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)
         ON CONFLICT(id) DO UPDATE SET
            category_id = excluded.category_id,
            sku = excluded.sku,
            name = excluded.name,
            price = excluded.price,
            cost_price = excluded.cost_price,
            stock = excluded.stock,
            is_active = excluded.is_active,
            updated_at = excluded.updated_at",
        params![
            id,
            resolved_outlet,
            category_id,
            payload.sku.trim(),
            clean_name,
            payload.price.round(),
            payload.cost_price.round(),
            payload.stock,
            is_active_int,
            now
        ],
    )
    .map_err(|e| format!("Gagal menyimpan produk: {}", e))?;

    let category_name: String = match &category_id {
        Some(cid) => conn
            .query_row("SELECT name FROM categories WHERE id = ?1", params![cid], |r| r.get(0))
            .unwrap_or_else(|_| "Tanpa Kategori".to_string()),
        None => "Tanpa Kategori".to_string(),
    };

    Ok(ProductLiteDto {
        id,
        outlet_id: resolved_outlet,
        category_id,
        category_name,
        sku: payload.sku.trim().to_string(),
        name: clean_name.to_string(),
        price: payload.price.round(),
        cost_price: payload.cost_price.round(),
        stock: payload.stock,
        is_active: payload.is_active,
        is_low_stock: payload.is_active && payload.stock <= 5.0,
        updated_at: now,
    })
}

#[tauri::command]
pub fn adjust_product_stock(
    db: State<'_, DbState>,
    product_id: String,
    delta: f64,
    note: String,
    user_id: Option<String>,
) -> Result<f64, String> {
    if delta == 0.0 {
        return Err("Nilai penyesuaian stok tidak boleh 0.".to_string());
    }

    let mut conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;

    let (product_name, current_stock): (String, f64) = conn
        .query_row(
            "SELECT name, stock FROM products WHERE id = ?1",
            params![product_id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .map_err(|_| "Produk tidak ditemukan.".to_string())?;

    let new_stock = current_stock + delta;
    if new_stock < 0.0 {
        return Err(format!(
            "Stok tidak mencukupi (stok saat ini: {}, pengurangan: {}).",
            current_stock,
            delta.abs()
        ));
    }

    let now = chrono::Utc::now().to_rfc3339();
    let tx = conn
        .transaction()
        .map_err(|e| format!("Gagal memulai transaksi stok: {}", e))?;

    tx.execute(
        "UPDATE products SET stock = ?1, updated_at = ?2 WHERE id = ?3",
        params![new_stock, now, product_id],
    )
    .map_err(|e| format!("Gagal memperbarui stok: {}", e))?;

    let details = serde_json::json!({
        "product_id": product_id,
        "product_name": product_name,
        "old_stock": current_stock,
        "delta": delta,
        "new_stock": new_stock,
        "note": note.trim()
    })
    .to_string();
    insert_audit_log(&tx, user_id.as_deref(), "PRODUCT_STOCK_ADJUSTED", &details)
        .map_err(|e| format!("Gagal mencatat audit log stok: {}", e))?;

    tx.commit()
        .map_err(|e| format!("Gagal commit penyesuaian stok: {}", e))?;

    Ok(new_stock)
}

// ===== C. BUKU KAS HARIAN (PRIVAT OWNER) =====

#[tauri::command]
pub fn list_cashbook_entries(
    db: State<'_, DbState>,
    outlet_id: Option<String>,
    date_from: Option<String>,
    date_to: Option<String>,
    entry_type: Option<String>,
) -> Result<CashbookListDto, String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;
    let resolved_outlet = resolve_outlet_id(&conn, outlet_id.as_deref())?;
    let (from_iso, to_iso) = normalize_date_bounds(date_from.as_deref(), date_to.as_deref());
    let type_filter = entry_type.unwrap_or_default().trim().to_lowercase();

    let mut entries: Vec<CashbookItemDto> = Vec::new();

    // 1. Pemasukan otomatis dari Transaksi POS (paid)
    if type_filter.is_empty() || type_filter == "all" || type_filter == "in" {
        let mut stmt = conn
            .prepare(
                "SELECT id, receipt_no, subtotal - discount_amount, payment_method, created_at
                 FROM transactions
                 WHERE outlet_id = ?1 AND status = 'paid' AND created_at >= ?2 AND created_at <= ?3",
            )
            .map_err(|e| e.to_string())?;

        let pos_rows = stmt
            .query_map(params![resolved_outlet, from_iso, to_iso], |r| {
                let tx_id: String = r.get(0)?;
                let receipt_no: String = r.get(1)?;
                let net_amount: f64 = r.get(2)?;
                let method: String = r.get(3)?;
                let created_at: String = r.get(4)?;
                Ok(CashbookItemDto {
                    id: format!("pos-{}", tx_id),
                    source: "pos".to_string(),
                    entry_type: "in".to_string(),
                    category: "Penjualan POS".to_string(),
                    amount: net_amount,
                    note: format!("Struk {} ({})", receipt_no, method.to_uppercase()),
                    ref_transaction_id: Some(tx_id),
                    is_deletable: false,
                    created_at,
                })
            })
            .map_err(|e| e.to_string())?;

        entries.extend(pos_rows.filter_map(Result::ok));
    }

    // 2. Entri manual dari cashbook_entries
    let mut stmt = conn
        .prepare(
            "SELECT id, type, category, amount, note, ref_transaction_id, created_at
             FROM cashbook_entries
             WHERE outlet_id = ?1 AND created_at >= ?2 AND created_at <= ?3",
        )
        .map_err(|e| e.to_string())?;

    let manual_rows = stmt
        .query_map(params![resolved_outlet, from_iso, to_iso], |r| {
            let ref_tx: Option<String> = r.get(5)?;
            Ok(CashbookItemDto {
                id: r.get(0)?,
                source: "manual".to_string(),
                entry_type: r.get(1)?,
                category: r.get(2)?,
                amount: r.get(3)?,
                note: r.get(4)?,
                is_deletable: ref_tx.is_none(),
                ref_transaction_id: ref_tx,
                created_at: r.get(6)?,
            })
        })
        .map_err(|e| e.to_string())?;

    for item in manual_rows.filter_map(Result::ok) {
        if type_filter.is_empty() || type_filter == "all" || item.entry_type == type_filter {
            entries.push(item);
        }
    }

    entries.sort_by(|a, b| b.created_at.cmp(&a.created_at));

    let total_in: f64 = entries
        .iter()
        .filter(|e| e.entry_type == "in")
        .map(|e| e.amount)
        .sum();
    let total_out: f64 = entries
        .iter()
        .filter(|e| e.entry_type == "out")
        .map(|e| e.amount)
        .sum();

    Ok(CashbookListDto {
        entries,
        total_in,
        total_out,
        net_balance: total_in - total_out,
    })
}

#[tauri::command]
pub fn create_cashbook_entry(
    db: State<'_, DbState>,
    outlet_id: Option<String>,
    entry_type: String,
    category: String,
    amount: f64,
    note: String,
    user_id: Option<String>,
) -> Result<CashbookItemDto, String> {
    let mut conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;
    let resolved_outlet = resolve_outlet_id(&conn, outlet_id.as_deref())?;
    create_cashbook_entry_internal(
        &mut conn,
        &resolved_outlet,
        &entry_type,
        &category,
        amount,
        &note,
        user_id.as_deref(),
    )
}

#[tauri::command]
pub fn delete_cashbook_entry(
    db: State<'_, DbState>,
    id: String,
    user_id: Option<String>,
) -> Result<(), String> {
    let mut conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;

    let (category, amount, ref_tx): (String, f64, Option<String>) = conn
        .query_row(
            "SELECT category, amount, ref_transaction_id FROM cashbook_entries WHERE id = ?1",
            params![id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .map_err(|_| "Entri buku kas manual tidak ditemukan.".to_string())?;

    if ref_tx.is_some() {
        return Err("Entri yang berasal dari transaksi POS tidak dapat dihapus dari Buku Kas.".to_string());
    }

    let tx = conn
        .transaction()
        .map_err(|e| format!("Gagal memulai transaksi hapus kas: {}", e))?;

    tx.execute("DELETE FROM cashbook_entries WHERE id = ?1", params![id])
        .map_err(|e| format!("Gagal menghapus entri buku kas: {}", e))?;

    let details = serde_json::json!({
        "cashbook_id": id,
        "category": category,
        "amount": amount
    })
    .to_string();
    insert_audit_log(&tx, user_id.as_deref(), "CASHBOOK_ENTRY_DELETED", &details)
        .map_err(|e| format!("Gagal mencatat audit log hapus kas: {}", e))?;

    tx.commit()
        .map_err(|e| format!("Gagal commit hapus buku kas: {}", e))?;
    Ok(())
}

// ===== D. REKAP SHIFT, RIWAYAT PENJUALAN, CSV & KASIR DASAR =====

#[tauri::command]
pub fn list_shifts_history(
    db: State<'_, DbState>,
    outlet_id: Option<String>,
    date_from: Option<String>,
    date_to: Option<String>,
) -> Result<Vec<ShiftHistoryDto>, String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;
    let resolved_outlet = resolve_outlet_id(&conn, outlet_id.as_deref())?;
    let (from_iso, to_iso) = normalize_date_bounds(date_from.as_deref(), date_to.as_deref());

    let mut stmt = conn
        .prepare(
            "SELECT s.id, s.outlet_id, s.cashier_id, COALESCE(u.name, 'Kasir'),
                    s.opened_at, s.closed_at, s.opening_cash, s.expected_cash, s.actual_cash, s.status
             FROM shifts s
             LEFT JOIN users u ON u.id = s.cashier_id
             WHERE s.outlet_id = ?1 AND s.opened_at >= ?2 AND s.opened_at <= ?3
             ORDER BY s.opened_at DESC",
        )
        .map_err(|e| e.to_string())?;

    let shifts: Vec<ShiftHistoryDto> = stmt
        .query_map(params![resolved_outlet, from_iso, to_iso], |r| {
            let expected: f64 = r.get(7)?;
            let actual: Option<f64> = r.get(8)?;
            let variance = actual.map(|a| (a - expected).round());
            Ok(ShiftHistoryDto {
                id: r.get(0)?,
                outlet_id: r.get(1)?,
                cashier_id: r.get(2)?,
                cashier_name: r.get(3)?,
                opened_at: r.get(4)?,
                closed_at: r.get(5)?,
                opening_cash: r.get(6)?,
                expected_cash: expected,
                actual_cash: actual,
                variance,
                status: r.get(9)?,
                cash_movements: vec![],
            })
        })
        .map_err(|e| e.to_string())?
        .filter_map(Result::ok)
        .collect();

    let mut result = Vec::with_capacity(shifts.len());
    for mut sh in shifts {
        let mvs: Vec<ShiftCashMovementDto> = conn
            .prepare(
                "SELECT id, shift_id, type, amount, note, created_at
                 FROM shift_cash_movements WHERE shift_id = ?1 ORDER BY created_at DESC",
            )
            .and_then(|mut s| {
                let rows = s.query_map(params![sh.id], |r| {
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
        sh.cash_movements = mvs;
        result.push(sh);
    }

    Ok(result)
}

#[tauri::command]
pub fn list_sales_history(
    db: State<'_, DbState>,
    outlet_id: Option<String>,
    date_from: Option<String>,
    date_to: Option<String>,
    payment_method: Option<String>,
    status: Option<String>,
) -> Result<Vec<SaleHistoryItemDto>, String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;
    let resolved_outlet = resolve_outlet_id(&conn, outlet_id.as_deref())?;
    let (from_iso, to_iso) = normalize_date_bounds(date_from.as_deref(), date_to.as_deref());
    let pm_filter = payment_method.unwrap_or_default().trim().to_lowercase();
    let st_filter = status.unwrap_or_default().trim().to_lowercase();

    let mut stmt = conn
        .prepare(
            "SELECT t.id, t.outlet_id, COALESCE(o.name, 'Outlet'), t.shift_id, t.cashier_id, COALESCE(u.name, 'Kasir'),
                    t.receipt_no, t.subtotal, t.discount_amount, t.pbjt_amount, t.total_amount,
                    t.payment_method, t.status, t.created_at
             FROM transactions t
             LEFT JOIN outlets o ON o.id = t.outlet_id
             LEFT JOIN users u ON u.id = t.cashier_id
             WHERE t.outlet_id = ?1 AND t.created_at >= ?2 AND t.created_at <= ?3
             ORDER BY t.created_at DESC",
        )
        .map_err(|e| e.to_string())?;

    let rows: Vec<SaleHistoryItemDto> = stmt
        .query_map(params![resolved_outlet, from_iso, to_iso], |r| {
            Ok(SaleHistoryItemDto {
                id: r.get(0)?,
                outlet_id: r.get(1)?,
                outlet_name: r.get(2)?,
                shift_id: r.get(3)?,
                cashier_id: r.get(4)?,
                cashier_name: r.get(5)?,
                receipt_no: r.get(6)?,
                subtotal: r.get(7)?,
                discount_amount: r.get(8)?,
                pbjt_amount: r.get(9)?,
                total_amount: r.get(10)?,
                payment_method: r.get(11)?,
                status: r.get(12)?,
                created_at: r.get(13)?,
                items: vec![],
            })
        })
        .map_err(|e| e.to_string())?
        .filter_map(Result::ok)
        .filter(|t| {
            let match_pm = pm_filter.is_empty() || pm_filter == "all" || t.payment_method == pm_filter;
            let match_st = st_filter.is_empty() || st_filter == "all" || t.status == st_filter;
            match_pm && match_st
        })
        .collect();

    let mut result = Vec::with_capacity(rows.len());
    for mut sale in rows {
        let items: Vec<ReceiptItemDto> = conn
            .prepare(
                "SELECT id, product_id, product_name, qty, unit_price, subtotal
                 FROM transaction_items WHERE transaction_id = ?1",
            )
            .and_then(|mut s| {
                let item_rows = s.query_map(params![sale.id], |r| {
                    Ok(ReceiptItemDto {
                        id: r.get(0)?,
                        product_id: r.get(1)?,
                        product_name: r.get(2)?,
                        qty: r.get(3)?,
                        unit_price: r.get(4)?,
                        subtotal: r.get(5)?,
                    })
                })?;
                Ok(item_rows.filter_map(Result::ok).collect())
            })
            .unwrap_or_default();
        sale.items = items;
        result.push(sale);
    }

    Ok(result)
}

#[tauri::command]
pub fn export_lite_report_csv(
    db: State<'_, DbState>,
    report_type: String,
    outlet_id: Option<String>,
    date_from: Option<String>,
    date_to: Option<String>,
) -> Result<String, String> {
    let kind = report_type.trim().to_lowercase();
    if kind == "sales" {
        let sales = list_sales_history(db, outlet_id, date_from, date_to, None, None)?;
        let mut lines = vec![
            "No Struk,Waktu,Kasir,Metode Bayar,Status,Subtotal,Diskon,PBJT,Total Bayar".to_string(),
        ];
        for s in sales {
            lines.push(format!(
                "{},{},{},{},{},{:.0},{:.0},{:.0},{:.0}",
                csv_escape(&s.receipt_no),
                csv_escape(&s.created_at),
                csv_escape(&s.cashier_name),
                csv_escape(&s.payment_method.to_uppercase()),
                csv_escape(&s.status.to_uppercase()),
                s.subtotal,
                s.discount_amount,
                s.pbjt_amount,
                s.total_amount
            ));
        }
        Ok(lines.join("\n"))
    } else if kind == "cashbook" {
        let cb = list_cashbook_entries(db, outlet_id, date_from, date_to, None)?;
        let mut lines = vec![
            "Waktu,Sumber,Tipe,Kategori,Nominal,Catatan".to_string(),
        ];
        for e in cb.entries {
            lines.push(format!(
                "{},{},{},{},{:.0},{}",
                csv_escape(&e.created_at),
                csv_escape(&e.source.to_uppercase()),
                csv_escape(if e.entry_type == "in" { "MASUK" } else { "KELUAR" }),
                csv_escape(&e.category),
                e.amount,
                csv_escape(&e.note)
            ));
        }
        Ok(lines.join("\n"))
    } else {
        Err("Tipe laporan CSV harus 'sales' atau 'cashbook'.".to_string())
    }
}

#[tauri::command]
pub fn list_cashiers_lite(
    db: State<'_, DbState>,
    outlet_id: Option<String>,
) -> Result<Vec<CashierAccountLiteDto>, String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;
    let resolved_outlet = resolve_outlet_id(&conn, outlet_id.as_deref())?;

    let mut stmt = conn
        .prepare(
            "SELECT id, outlet_id, name, role, is_active, permissions_json, created_at
             FROM users
             WHERE outlet_id = ?1
             ORDER BY CASE WHEN role = 'owner' THEN 0 ELSE 1 END, created_at ASC",
        )
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map(params![resolved_outlet], |r| {
            let is_active_int: i64 = r.get(4)?;
            let perm_str: String = r.get(5)?;
            let max_disc = serde_json::from_str::<serde_json::Value>(&perm_str)
                .ok()
                .and_then(|v| v.get("max_discount_percent").and_then(|x| x.as_f64()))
                .unwrap_or(10.0);
            Ok(CashierAccountLiteDto {
                id: r.get(0)?,
                outlet_id: r.get(1)?,
                name: r.get(2)?,
                role: r.get(3)?,
                is_active: is_active_int != 0,
                max_discount_percent: max_disc,
                created_at: r.get(6)?,
            })
        })
        .map_err(|e| e.to_string())?;

    Ok(rows.filter_map(Result::ok).collect())
}

#[tauri::command]
pub fn upsert_cashier_lite(
    db: State<'_, DbState>,
    payload: UpsertCashierLitePayload,
) -> Result<CashierAccountLiteDto, String> {
    let clean_name = payload.name.trim();
    if clean_name.is_empty() {
        return Err("Nama kasir wajib diisi.".to_string());
    }
    let clamped_disc = payload.max_discount_percent.clamp(0.0, 100.0);

    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;
    let resolved_outlet = resolve_outlet_id(&conn, payload.outlet_id.as_deref())?;
    let now = chrono::Utc::now().to_rfc3339();
    let is_active_int = if payload.is_active { 1 } else { 0 };

    let permissions_json = serde_json::json!({
        "can_void": false,
        "can_refund": false,
        "max_discount_percent": clamped_disc
    })
    .to_string();

    if let Some(existing_id) = payload.id.filter(|s| !s.trim().is_empty()) {
        // Update kasir eksisting (PIN opsional saat edit)
        if let Some(new_pin) = payload.pin.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            if new_pin.len() < 4 || new_pin.len() > 6 || !new_pin.chars().all(|c| c.is_ascii_digit()) {
                return Err("PIN kasir harus terdiri dari 4 hingga 6 digit angka.".to_string());
            }
            let pin_hash = hash_pin_salted(new_pin);
            conn.execute(
                "UPDATE users SET name = ?1, pin_hash = ?2, permissions_json = ?3, is_active = ?4 WHERE id = ?5 AND role = 'cashier'",
                params![clean_name, pin_hash, permissions_json, is_active_int, existing_id],
            )
            .map_err(|e| format!("Gagal memperbarui akun kasir: {}", e))?;
        } else {
            conn.execute(
                "UPDATE users SET name = ?1, permissions_json = ?2, is_active = ?3 WHERE id = ?4 AND role = 'cashier'",
                params![clean_name, permissions_json, is_active_int, existing_id],
            )
            .map_err(|e| format!("Gagal memperbarui akun kasir: {}", e))?;
        }

        let created_at: String = conn
            .query_row("SELECT created_at FROM users WHERE id = ?1", params![existing_id], |r| r.get(0))
            .unwrap_or(now);

        Ok(CashierAccountLiteDto {
            id: existing_id,
            outlet_id: resolved_outlet,
            name: clean_name.to_string(),
            role: "cashier".to_string(),
            is_active: payload.is_active,
            max_discount_percent: clamped_disc,
            created_at,
        })
    } else {
        // Tambah kasir baru -> PIN wajib 4-6 digit
        let raw_pin = payload
            .pin
            .as_deref()
            .map(str::trim)
            .unwrap_or("");
        if raw_pin.len() < 4 || raw_pin.len() > 6 || !raw_pin.chars().all(|c| c.is_ascii_digit()) {
            return Err("PIN kasir baru wajib 4 hingga 6 digit angka.".to_string());
        }
        let pin_hash = hash_pin_salted(raw_pin);
        let id = uuid::Uuid::new_v4().to_string();

        conn.execute(
            "INSERT INTO users (id, outlet_id, name, role, pin_hash, permissions_json, is_active, created_at)
             VALUES (?1, ?2, ?3, 'cashier', ?4, ?5, ?6, ?7)",
            params![
                id,
                resolved_outlet,
                clean_name,
                pin_hash,
                permissions_json,
                is_active_int,
                now
            ],
        )
        .map_err(|e| format!("Gagal membuat akun kasir baru: {}", e))?;

        let details = serde_json::json!({
            "cashier_id": id,
            "name": clean_name,
            "max_discount_percent": clamped_disc
        })
        .to_string();
        let _ = insert_audit_log(&conn, None, "CASHIER_CREATED_LITE", &details);

        Ok(CashierAccountLiteDto {
            id,
            outlet_id: resolved_outlet,
            name: clean_name.to_string(),
            role: "cashier".to_string(),
            is_active: payload.is_active,
            max_discount_percent: clamped_disc,
            created_at: now,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::init_db;
    use std::fs;

    #[test]
    fn test_cashbook_entry_is_strictly_private_never_in_sync_outbox() {
        let tmp_dir = std::env::temp_dir().join(format!("velora_cb_test_{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&tmp_dir).unwrap();
        let db_file = tmp_dir.join("velora_cb.db");

        let mut conn = init_db(&db_file).expect("init_db gagal");
        let outlet_id = uuid::Uuid::new_v4().to_string();
        let now = chrono::Utc::now().to_rfc3339();
        conn.execute(
            "INSERT INTO outlets (id, name, address, phone, is_active, created_at) VALUES (?1, 'Outlet Lite', '', '', 1, ?2)",
            params![outlet_id, now],
        )
        .unwrap();

        let created = create_cashbook_entry_internal(
            &mut conn,
            &outlet_id,
            "out",
            "Belanja Bahan",
            150000.0,
            "Beli biji kopi & susu",
            None,
        )
        .expect("create_cashbook_entry harus berhasil");
        assert_eq!(created.amount, 150000.0);

        // Pastikan cashbook_entries terisi
        let cb_count: i64 = conn
            .query_row("SELECT COUNT(*) FROM cashbook_entries", [], |r| r.get(0))
            .unwrap();
        assert_eq!(cb_count, 1);

        // ATURAN PRIVASI: sync_outbox HARUS 0 (tidak pernah menerima data cashbook_entries)
        let outbox_count: i64 = conn
            .query_row("SELECT COUNT(*) FROM sync_outbox", [], |r| r.get(0))
            .unwrap();
        assert_eq!(outbox_count, 0, "Data cashbook_entries TIDAK BOLEH masuk ke sync_outbox!");

        drop(conn);
        let _ = fs::remove_dir_all(&tmp_dir);
    }
}
