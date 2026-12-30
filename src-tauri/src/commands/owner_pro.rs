use crate::db::{insert_audit_log, DbState};
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tauri::State;

// ===== FEATURE FLAG GUARD =====

pub fn ensure_pro_tier(conn: &Connection) -> Result<(), String> {
    let tier: String = conn
        .query_row(
            "SELECT value FROM app_config WHERE key = 'business_tier'",
            [],
            |r| r.get(0),
        )
        .unwrap_or_else(|_| "lite".to_string());

    if tier != "pro" {
        return Err(
            "PRO_TIER_REQUIRED: Fitur Manajemen Pro hanya tersedia saat Mode Bisnis Pro aktif."
                .to_string(),
        );
    }
    Ok(())
}

fn resolve_outlet_id(conn: &Connection, outlet_id: Option<&str>) -> Result<String, String> {
    if let Some(oid) = outlet_id
        .map(str::trim)
        .filter(|s| !s.is_empty() && *s != "all")
    {
        return Ok(oid.to_string());
    }
    conn.query_row(
        "SELECT id FROM outlets WHERE is_active = 1 ORDER BY created_at ASC LIMIT 1",
        [],
        |r| r.get(0),
    )
    .map_err(|_| "Belum ada outlet aktif.".to_string())
}

fn normalize_optional_outlet(outlet_id: Option<String>) -> Option<String> {
    outlet_id
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty() && s != "all")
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

// ===== DTOs =====

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OutletProDto {
    pub id: String,
    pub name: String,
    pub address: String,
    pub phone: String,
    pub pos_mode: String,
    pub is_active: bool,
    pub active_devices_count: i64,
    pub created_at: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpsertOutletPayload {
    pub id: Option<String>,
    pub name: String,
    pub address: String,
    pub phone: String,
    pub pos_mode: Option<String>,
    pub is_active: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IngredientDto {
    pub id: String,
    pub outlet_id: String,
    pub name: String,
    pub unit: String,
    pub stock: f64,
    pub cost_per_unit: f64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpsertIngredientPayload {
    pub id: Option<String>,
    pub outlet_id: Option<String>,
    pub name: String,
    pub unit: String,
    pub stock: f64,
    pub cost_per_unit: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecipeItemDto {
    pub id: String,
    pub product_id: String,
    pub ingredient_id: String,
    pub ingredient_name: String,
    pub unit: String,
    pub qty_used: f64,
    pub cost_per_unit: f64,
    pub line_cost: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProductRecipeDto {
    pub product_id: String,
    pub product_name: String,
    pub selling_price: f64,
    pub computed_hpp: f64,
    pub margin_amount: f64,
    pub margin_percent: f64,
    pub items: Vec<RecipeItemDto>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveRecipeItemInput {
    pub ingredient_id: String,
    pub qty_used: f64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StockOpnamePayload {
    pub outlet_id: Option<String>,
    pub item_type: String, // "ingredient" | "product"
    pub item_id: String,
    pub actual_stock: f64,
    pub note: String,
    pub created_by: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StockOpnameResultDto {
    pub id: String,
    pub system_stock: f64,
    pub actual_stock: f64,
    pub variance: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SupplierDto {
    pub id: String,
    pub name: String,
    pub phone: String,
    pub address: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpsertSupplierPayload {
    pub id: Option<String>,
    pub name: String,
    pub phone: String,
    pub address: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PurchaseOrderItemDto {
    pub id: String,
    pub po_id: String,
    pub item_type: String,
    pub item_id: String,
    pub item_name: String,
    pub qty: f64,
    pub unit_cost: f64,
    pub subtotal: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PurchaseOrderDto {
    pub id: String,
    pub outlet_id: String,
    pub outlet_name: String,
    pub supplier_id: String,
    pub supplier_name: String,
    pub total_amount: f64,
    pub status: String,
    pub created_at: String,
    pub items: Vec<PurchaseOrderItemDto>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreatePoItemInput {
    pub item_type: String, // "ingredient" | "product"
    pub item_id: String,
    pub item_name: String,
    pub qty: f64,
    pub unit_cost: f64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreatePurchaseOrderPayload {
    pub outlet_id: Option<String>,
    pub supplier_id: String,
    pub status: Option<String>, // "draft" | "ordered"
    pub items: Vec<CreatePoItemInput>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OpexCategoryDto {
    pub category: String,
    pub amount: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProfitLossReportDto {
    pub outlet_label: String,
    pub date_from: String,
    pub date_to: String,
    pub net_revenue: f64,
    pub pbjt_collected: f64,
    pub cogs: f64,
    pub gross_profit: f64,
    pub total_opex: f64,
    pub opex_breakdown: Vec<OpexCategoryDto>,
    pub net_profit: f64,
    pub net_profit_margin_percent: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CashflowLineDto {
    pub label: String,
    pub amount: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CashflowReportDto {
    pub outlet_label: String,
    pub date_from: String,
    pub date_to: String,
    pub total_in: f64,
    pub total_out: f64,
    pub net_cashflow: f64,
    pub inflows: Vec<CashflowLineDto>,
    pub outflows: Vec<CashflowLineDto>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DebtPaymentDto {
    pub id: String,
    pub debt_id: String,
    pub amount: f64,
    pub payment_method: String,
    pub note: String,
    pub paid_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DebtReceivableDto {
    pub id: String,
    pub outlet_id: String,
    pub outlet_name: String,
    #[serde(rename = "type")]
    pub debt_type: String, // "payable" | "receivable"
    pub party_name: String,
    pub amount: f64,
    pub paid_amount: f64,
    pub remaining_amount: f64,
    pub due_date: Option<String>,
    pub status: String, // "unpaid" | "paid"
    pub is_overdue: bool,
    pub payments: Vec<DebtPaymentDto>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateDebtPayload {
    pub outlet_id: Option<String>,
    #[serde(rename = "type")]
    pub debt_type: String, // "payable" | "receivable"
    pub party_name: String,
    pub amount: f64,
    pub due_date: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GranularPermissionsDto {
    pub max_discount_percent: f64,
    pub allow_void_without_owner_pin: bool,
    pub allow_shift_petty_cash: bool,
    pub allow_reprint: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StaffProDto {
    pub id: String,
    pub outlet_id: String,
    pub outlet_name: String,
    pub name: String,
    pub role: String,
    pub is_active: bool,
    pub permissions: GranularPermissionsDto,
    pub created_at: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpsertStaffProPayload {
    pub id: Option<String>,
    pub outlet_id: String,
    pub name: String,
    pub pin: Option<String>,
    pub is_active: bool,
    pub permissions: GranularPermissionsDto,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StaffPerformanceDto {
    pub cashier_id: String,
    pub cashier_name: String,
    pub outlet_name: String,
    pub tx_count: i64,
    pub total_net_sales: f64,
    pub void_count: i64,
}

// ===== A. MULTI-OUTLET =====

#[tauri::command]
pub fn list_outlets(db: State<'_, DbState>) -> Result<Vec<OutletProDto>, String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;
    ensure_pro_tier(&conn)?;

    let mut stmt = conn
        .prepare(
            "SELECT o.id, o.name, o.address, o.phone, COALESCE(o.pos_mode, 'fnb'), o.is_active, o.created_at,
                    (SELECT COUNT(*) FROM paired_devices pd WHERE pd.outlet_id = o.id AND pd.is_revoked = 0)
             FROM outlets o
             ORDER BY o.created_at ASC",
        )
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map([], |r| {
            let active_int: i64 = r.get(5)?;
            Ok(OutletProDto {
                id: r.get(0)?,
                name: r.get(1)?,
                address: r.get(2)?,
                phone: r.get(3)?,
                pos_mode: r.get(4)?,
                is_active: active_int != 0,
                created_at: r.get(6)?,
                active_devices_count: r.get(7)?,
            })
        })
        .map_err(|e| e.to_string())?;

    Ok(rows.filter_map(Result::ok).collect())
}

#[tauri::command]
pub fn upsert_outlet(
    db: State<'_, DbState>,
    payload: UpsertOutletPayload,
) -> Result<OutletProDto, String> {
    let clean_name = payload.name.trim();
    if clean_name.is_empty() {
        return Err("Nama outlet wajib diisi.".to_string());
    }

    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;
    ensure_pro_tier(&conn)?;

    let now = chrono::Utc::now().to_rfc3339();
    let is_active = payload.is_active.unwrap_or(true);
    let is_active_int = if is_active { 1 } else { 0 };
    let pos_mode = crate::commands::pos_modes::normalize_pos_mode(
        payload.pos_mode.as_deref().unwrap_or("fnb"),
    );
    let id = payload
        .id
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| uuid::Uuid::new_v4().to_string());

    conn.execute(
        "INSERT INTO outlets (id, name, address, phone, pos_mode, is_active, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
         ON CONFLICT(id) DO UPDATE SET
            name = excluded.name,
            address = excluded.address,
            phone = excluded.phone,
            pos_mode = excluded.pos_mode,
            is_active = excluded.is_active",
        params![
            id,
            clean_name,
            payload.address.trim(),
            payload.phone.trim(),
            pos_mode,
            is_active_int,
            now
        ],
    )
    .map_err(|e| format!("Gagal menyimpan outlet: {}", e))?;

    let active_devices_count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM paired_devices WHERE outlet_id = ?1 AND is_revoked = 0",
            params![id],
            |r| r.get(0),
        )
        .unwrap_or(0);

    Ok(OutletProDto {
        id,
        name: clean_name.to_string(),
        address: payload.address.trim().to_string(),
        phone: payload.phone.trim().to_string(),
        pos_mode,
        is_active,
        active_devices_count,
        created_at: now,
    })
}

#[tauri::command]
pub fn toggle_outlet_active(db: State<'_, DbState>, id: String) -> Result<bool, String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;
    ensure_pro_tier(&conn)?;

    let current: i64 = conn
        .query_row("SELECT is_active FROM outlets WHERE id = ?1", params![id], |r| r.get(0))
        .map_err(|_| "Outlet tidak ditemukan.".to_string())?;

    let next = if current != 0 { 0 } else { 1 };
    if next == 0 {
        let active_count: i64 = conn
            .query_row("SELECT COUNT(*) FROM outlets WHERE is_active = 1", [], |r| r.get(0))
            .unwrap_or(0);
        if active_count <= 1 {
            return Err("Minimal harus ada 1 outlet yang aktif.".to_string());
        }
    }

    conn.execute("UPDATE outlets SET is_active = ?1 WHERE id = ?2", params![next, id])
        .map_err(|e| e.to_string())?;

    Ok(next != 0)
}

// ===== B. BAHAN BAKU, RESEP (BOM) & STOCK OPNAME =====

#[tauri::command]
pub fn list_ingredients(
    db: State<'_, DbState>,
    outlet_id: Option<String>,
) -> Result<Vec<IngredientDto>, String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;
    ensure_pro_tier(&conn)?;
    let resolved_outlet = resolve_outlet_id(&conn, outlet_id.as_deref())?;

    let mut stmt = conn
        .prepare(
            "SELECT id, outlet_id, name, unit, stock, cost_per_unit
             FROM ingredients WHERE outlet_id = ?1 ORDER BY name ASC",
        )
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map(params![resolved_outlet], |r| {
            Ok(IngredientDto {
                id: r.get(0)?,
                outlet_id: r.get(1)?,
                name: r.get(2)?,
                unit: r.get(3)?,
                stock: r.get(4)?,
                cost_per_unit: r.get(5)?,
            })
        })
        .map_err(|e| e.to_string())?;

    Ok(rows.filter_map(Result::ok).collect())
}

#[tauri::command]
pub fn upsert_ingredient(
    db: State<'_, DbState>,
    payload: UpsertIngredientPayload,
) -> Result<IngredientDto, String> {
    let clean_name = payload.name.trim();
    let clean_unit = payload.unit.trim();
    if clean_name.is_empty() || clean_unit.is_empty() {
        return Err("Nama bahan baku dan satuan (gram/ml/pcs) wajib diisi.".to_string());
    }
    if payload.stock < 0.0 || payload.cost_per_unit < 0.0 {
        return Err("Stok dan harga satuan tidak boleh negatif.".to_string());
    }

    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;
    ensure_pro_tier(&conn)?;
    let resolved_outlet = resolve_outlet_id(&conn, payload.outlet_id.as_deref())?;
    let id = payload
        .id
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| uuid::Uuid::new_v4().to_string());

    conn.execute(
        "INSERT INTO ingredients (id, outlet_id, name, unit, stock, cost_per_unit)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)
         ON CONFLICT(id) DO UPDATE SET
            name = excluded.name,
            unit = excluded.unit,
            stock = excluded.stock,
            cost_per_unit = excluded.cost_per_unit",
        params![
            id,
            resolved_outlet,
            clean_name,
            clean_unit,
            payload.stock,
            payload.cost_per_unit
        ],
    )
    .map_err(|e| format!("Gagal menyimpan bahan baku: {}", e))?;

    Ok(IngredientDto {
        id,
        outlet_id: resolved_outlet,
        name: clean_name.to_string(),
        unit: clean_unit.to_string(),
        stock: payload.stock,
        cost_per_unit: payload.cost_per_unit,
    })
}

fn build_product_recipe_dto(conn: &Connection, product_id: &str) -> Result<ProductRecipeDto, String> {
    let (product_name, selling_price): (String, f64) = conn
        .query_row(
            "SELECT name, price FROM products WHERE id = ?1",
            params![product_id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .map_err(|_| "Produk tidak ditemukan.".to_string())?;

    let mut stmt = conn
        .prepare(
            "SELECT pr.id, pr.product_id, pr.ingredient_id, i.name, i.unit, pr.qty_used, i.cost_per_unit
             FROM product_recipes pr
             INNER JOIN ingredients i ON i.id = pr.ingredient_id
             WHERE pr.product_id = ?1
             ORDER BY i.name ASC",
        )
        .map_err(|e| e.to_string())?;

    let items: Vec<RecipeItemDto> = stmt
        .query_map(params![product_id], |r| {
            let qty_used: f64 = r.get(5)?;
            let cost_per_unit: f64 = r.get(6)?;
            Ok(RecipeItemDto {
                id: r.get(0)?,
                product_id: r.get(1)?,
                ingredient_id: r.get(2)?,
                ingredient_name: r.get(3)?,
                unit: r.get(4)?,
                qty_used,
                cost_per_unit,
                line_cost: (qty_used * cost_per_unit).round(),
            })
        })
        .map_err(|e| e.to_string())?
        .filter_map(Result::ok)
        .collect();

    let computed_hpp: f64 = items.iter().map(|i| i.qty_used * i.cost_per_unit).sum::<f64>().round();
    let margin_amount = (selling_price - computed_hpp).round();
    let margin_percent = if selling_price > 0.0 {
        (margin_amount / selling_price) * 100.0
    } else {
        0.0
    };

    Ok(ProductRecipeDto {
        product_id: product_id.to_string(),
        product_name,
        selling_price,
        computed_hpp,
        margin_amount,
        margin_percent,
        items,
    })
}

#[tauri::command]
pub fn get_product_recipe(
    db: State<'_, DbState>,
    product_id: String,
) -> Result<ProductRecipeDto, String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;
    ensure_pro_tier(&conn)?;
    build_product_recipe_dto(&conn, &product_id)
}

#[tauri::command]
pub fn save_product_recipe(
    db: State<'_, DbState>,
    product_id: String,
    items: Vec<SaveRecipeItemInput>,
) -> Result<ProductRecipeDto, String> {
    let mut conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;
    ensure_pro_tier(&conn)?;

    let tx = conn
        .transaction()
        .map_err(|e| format!("Gagal memulai transaksi resep: {}", e))?;

    tx.execute(
        "DELETE FROM product_recipes WHERE product_id = ?1",
        params![product_id],
    )
    .map_err(|e| e.to_string())?;

    for item in &items {
        if item.qty_used <= 0.0 {
            continue;
        }
        let id = uuid::Uuid::new_v4().to_string();
        tx.execute(
            "INSERT INTO product_recipes (id, product_id, ingredient_id, qty_used)
             VALUES (?1, ?2, ?3, ?4)",
            params![id, product_id, item.ingredient_id, item.qty_used],
        )
        .map_err(|e| format!("Gagal menyimpan bahan resep: {}", e))?;
    }

    // Hitung ulang HPP otomatis dari komposisi resep & update products.cost_price
    let computed_hpp: f64 = tx
        .query_row(
            "SELECT COALESCE(SUM(pr.qty_used * i.cost_per_unit), 0)
             FROM product_recipes pr
             INNER JOIN ingredients i ON i.id = pr.ingredient_id
             WHERE pr.product_id = ?1",
            params![product_id],
            |r| r.get(0),
        )
        .unwrap_or(0.0);

    let now = chrono::Utc::now().to_rfc3339();
    tx.execute(
        "UPDATE products SET cost_price = ?1, updated_at = ?2 WHERE id = ?3",
        params![computed_hpp.round(), now, product_id],
    )
    .map_err(|e| format!("Gagal memperbarui HPP produk: {}", e))?;

    tx.commit().map_err(|e| e.to_string())?;
    build_product_recipe_dto(&conn, &product_id)
}

#[tauri::command]
pub fn record_stock_opname(
    db: State<'_, DbState>,
    payload: StockOpnamePayload,
) -> Result<StockOpnameResultDto, String> {
    let item_type = payload.item_type.trim().to_lowercase();
    if item_type != "ingredient" && item_type != "product" {
        return Err("Tipe stock opname harus 'ingredient' atau 'product'.".to_string());
    }
    if payload.actual_stock < 0.0 {
        return Err("Stok fisik tidak boleh negatif.".to_string());
    }

    let mut conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;
    ensure_pro_tier(&conn)?;
    let resolved_outlet = resolve_outlet_id(&conn, payload.outlet_id.as_deref())?;

    let system_stock: f64 = if item_type == "ingredient" {
        conn.query_row(
            "SELECT stock FROM ingredients WHERE id = ?1",
            params![payload.item_id],
            |r| r.get(0),
        )
        .map_err(|_| "Bahan baku tidak ditemukan.".to_string())?
    } else {
        conn.query_row(
            "SELECT stock FROM products WHERE id = ?1",
            params![payload.item_id],
            |r| r.get(0),
        )
        .map_err(|_| "Produk tidak ditemukan.".to_string())?
    };

    let variance = payload.actual_stock - system_stock;
    let id = uuid::Uuid::new_v4().to_string();
    let now = chrono::Utc::now().to_rfc3339();

    let tx = conn
        .transaction()
        .map_err(|e| format!("Gagal memulai transaksi stock opname: {}", e))?;

    if item_type == "ingredient" {
        tx.execute(
            "UPDATE ingredients SET stock = ?1 WHERE id = ?2",
            params![payload.actual_stock, payload.item_id],
        )
        .map_err(|e| e.to_string())?;
    } else {
        tx.execute(
            "UPDATE products SET stock = ?1, updated_at = ?2 WHERE id = ?3",
            params![payload.actual_stock, now, payload.item_id],
        )
        .map_err(|e| e.to_string())?;
    }

    tx.execute(
        "INSERT INTO stock_opnames (id, outlet_id, item_type, item_id, system_stock, actual_stock, variance, note, created_by, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
        params![
            id,
            resolved_outlet,
            item_type,
            payload.item_id,
            system_stock,
            payload.actual_stock,
            variance,
            payload.note.trim(),
            payload.created_by,
            now
        ],
    )
    .map_err(|e| format!("Gagal mencatat stock opname: {}", e))?;

    let details = serde_json::json!({
        "opname_id": id,
        "item_type": item_type,
        "item_id": payload.item_id,
        "system_stock": system_stock,
        "actual_stock": payload.actual_stock,
        "variance": variance,
        "note": payload.note.trim()
    })
    .to_string();
    insert_audit_log(&tx, payload.created_by.as_deref(), "STOCK_OPNAME_RECORDED", &details)
        .map_err(|e| e.to_string())?;

    tx.commit().map_err(|e| e.to_string())?;

    Ok(StockOpnameResultDto {
        id,
        system_stock,
        actual_stock: payload.actual_stock,
        variance,
    })
}

// ===== C. SUPPLIER & PURCHASE ORDER (PO) =====

#[tauri::command]
pub fn list_suppliers(db: State<'_, DbState>) -> Result<Vec<SupplierDto>, String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;
    ensure_pro_tier(&conn)?;

    let mut stmt = conn
        .prepare("SELECT id, name, phone, address FROM suppliers ORDER BY name ASC")
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map([], |r| {
            Ok(SupplierDto {
                id: r.get(0)?,
                name: r.get(1)?,
                phone: r.get(2)?,
                address: r.get(3)?,
            })
        })
        .map_err(|e| e.to_string())?;

    Ok(rows.filter_map(Result::ok).collect())
}

#[tauri::command]
pub fn upsert_supplier(
    db: State<'_, DbState>,
    payload: UpsertSupplierPayload,
) -> Result<SupplierDto, String> {
    let clean_name = payload.name.trim();
    if clean_name.is_empty() {
        return Err("Nama supplier wajib diisi.".to_string());
    }

    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;
    ensure_pro_tier(&conn)?;

    let id = payload
        .id
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| uuid::Uuid::new_v4().to_string());

    conn.execute(
        "INSERT INTO suppliers (id, name, phone, address)
         VALUES (?1, ?2, ?3, ?4)
         ON CONFLICT(id) DO UPDATE SET
            name = excluded.name,
            phone = excluded.phone,
            address = excluded.address",
        params![id, clean_name, payload.phone.trim(), payload.address.trim()],
    )
    .map_err(|e| format!("Gagal menyimpan supplier: {}", e))?;

    Ok(SupplierDto {
        id,
        name: clean_name.to_string(),
        phone: payload.phone.trim().to_string(),
        address: payload.address.trim().to_string(),
    })
}

#[tauri::command]
pub fn list_purchase_orders(
    db: State<'_, DbState>,
    outlet_id: Option<String>,
    status: Option<String>,
) -> Result<Vec<PurchaseOrderDto>, String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;
    ensure_pro_tier(&conn)?;

    let opt_outlet = normalize_optional_outlet(outlet_id);
    let st_filter = status.unwrap_or_default().trim().to_lowercase();

    let mut stmt = conn
        .prepare(
            "SELECT po.id, po.outlet_id, COALESCE(o.name, 'Outlet'), po.supplier_id, COALESCE(s.name, 'Supplier'),
                    po.total_amount, po.status, po.created_at
             FROM purchase_orders po
             LEFT JOIN outlets o ON o.id = po.outlet_id
             LEFT JOIN suppliers s ON s.id = po.supplier_id
             ORDER BY po.created_at DESC",
        )
        .map_err(|e| e.to_string())?;

    let pos: Vec<PurchaseOrderDto> = stmt
        .query_map([], |r| {
            Ok(PurchaseOrderDto {
                id: r.get(0)?,
                outlet_id: r.get(1)?,
                outlet_name: r.get(2)?,
                supplier_id: r.get(3)?,
                supplier_name: r.get(4)?,
                total_amount: r.get(5)?,
                status: r.get(6)?,
                created_at: r.get(7)?,
                items: vec![],
            })
        })
        .map_err(|e| e.to_string())?
        .filter_map(Result::ok)
        .filter(|po| {
            let match_outlet = opt_outlet.as_deref().map(|o| o == po.outlet_id).unwrap_or(true);
            let match_st = st_filter.is_empty() || st_filter == "all" || po.status == st_filter;
            match_outlet && match_st
        })
        .collect();

    let mut result = Vec::with_capacity(pos.len());
    for mut po in pos {
        let items: Vec<PurchaseOrderItemDto> = conn
            .prepare(
                "SELECT id, po_id, item_type, item_id, item_name, qty, unit_cost, subtotal
                 FROM purchase_order_items WHERE po_id = ?1",
            )
            .and_then(|mut s| {
                let rows = s.query_map(params![po.id], |r| {
                    Ok(PurchaseOrderItemDto {
                        id: r.get(0)?,
                        po_id: r.get(1)?,
                        item_type: r.get(2)?,
                        item_id: r.get(3)?,
                        item_name: r.get(4)?,
                        qty: r.get(5)?,
                        unit_cost: r.get(6)?,
                        subtotal: r.get(7)?,
                    })
                })?;
                Ok(rows.filter_map(Result::ok).collect())
            })
            .unwrap_or_default();
        po.items = items;
        result.push(po);
    }

    Ok(result)
}

#[tauri::command]
pub fn create_purchase_order(
    db: State<'_, DbState>,
    payload: CreatePurchaseOrderPayload,
) -> Result<PurchaseOrderDto, String> {
    if payload.items.is_empty() {
        return Err("Daftar item Purchase Order tidak boleh kosong.".to_string());
    }

    let mut conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;
    ensure_pro_tier(&conn)?;
    let resolved_outlet = resolve_outlet_id(&conn, payload.outlet_id.as_deref())?;

    let status = payload
        .status
        .as_deref()
        .map(|s| s.trim().to_lowercase())
        .filter(|s| s == "draft" || s == "ordered")
        .unwrap_or_else(|| "ordered".to_string());

    let total_amount: f64 = payload
        .items
        .iter()
        .map(|i| (i.qty.max(0.0) * i.unit_cost.max(0.0)).round())
        .sum();

    let po_id = uuid::Uuid::new_v4().to_string();
    let now = chrono::Utc::now().to_rfc3339();

    let tx = conn
        .transaction()
        .map_err(|e| format!("Gagal memulai transaksi PO: {}", e))?;

    tx.execute(
        "INSERT INTO purchase_orders (id, outlet_id, supplier_id, total_amount, status, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![po_id, resolved_outlet, payload.supplier_id, total_amount, status, now],
    )
    .map_err(|e| format!("Gagal membuat Purchase Order: {}", e))?;

    let mut saved_items = Vec::with_capacity(payload.items.len());
    for item in &payload.items {
        let item_row_id = uuid::Uuid::new_v4().to_string();
        let subtotal = (item.qty.max(0.0) * item.unit_cost.max(0.0)).round();
        tx.execute(
            "INSERT INTO purchase_order_items (id, po_id, item_type, item_id, item_name, qty, unit_cost, subtotal)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![
                item_row_id,
                po_id,
                item.item_type,
                item.item_id,
                item.item_name,
                item.qty,
                item.unit_cost,
                subtotal
            ],
        )
        .map_err(|e| format!("Gagal menyimpan item PO: {}", e))?;

        saved_items.push(PurchaseOrderItemDto {
            id: item_row_id,
            po_id: po_id.clone(),
            item_type: item.item_type.clone(),
            item_id: item.item_id.clone(),
            item_name: item.item_name.clone(),
            qty: item.qty,
            unit_cost: item.unit_cost,
            subtotal,
        });
    }

    tx.commit().map_err(|e| e.to_string())?;

    let outlet_name: String = conn
        .query_row("SELECT name FROM outlets WHERE id = ?1", params![resolved_outlet], |r| r.get(0))
        .unwrap_or_else(|_| "Outlet".to_string());
    let supplier_name: String = conn
        .query_row("SELECT name FROM suppliers WHERE id = ?1", params![payload.supplier_id], |r| r.get(0))
        .unwrap_or_else(|_| "Supplier".to_string());

    Ok(PurchaseOrderDto {
        id: po_id,
        outlet_id: resolved_outlet,
        outlet_name,
        supplier_id: payload.supplier_id,
        supplier_name,
        total_amount,
        status,
        created_at: now,
        items: saved_items,
    })
}

#[tauri::command]
pub fn receive_purchase_order(
    db: State<'_, DbState>,
    po_id: String,
    payment_type: String,
    due_date: Option<String>,
    user_id: Option<String>,
) -> Result<String, String> {
    let pay_type = payment_type.trim().to_lowercase();
    if pay_type != "cash" && pay_type != "credit" {
        return Err("Metode pembayaran PO harus 'cash' (Tunai) atau 'credit' (Tempo/Utang).".to_string());
    }

    let mut conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;
    ensure_pro_tier(&conn)?;

    let (outlet_id, supplier_id, total_amount, status): (String, String, f64, String) = conn
        .query_row(
            "SELECT outlet_id, supplier_id, total_amount, status FROM purchase_orders WHERE id = ?1",
            params![po_id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
        )
        .map_err(|_| "Purchase Order tidak ditemukan.".to_string())?;

    if status == "received" {
        return Err("Purchase Order ini sudah diterima sebelumnya.".to_string());
    }

    let supplier_name: String = conn
        .query_row("SELECT name FROM suppliers WHERE id = ?1", params![supplier_id], |r| r.get(0))
        .unwrap_or_else(|_| "Supplier".to_string());

    let items: Vec<(String, String, f64, f64)> = conn
        .prepare("SELECT item_type, item_id, qty, unit_cost FROM purchase_order_items WHERE po_id = ?1")
        .and_then(|mut s| {
            let rows = s.query_map(params![po_id], |r| {
                Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?))
            })?;
            Ok(rows.filter_map(Result::ok).collect())
        })
        .unwrap_or_default();

    let now = chrono::Utc::now().to_rfc3339();
    let tx = conn
        .transaction()
        .map_err(|e| format!("Gagal memulai transaksi terima PO: {}", e))?;

    // 1. Update status PO menjadi received
    tx.execute(
        "UPDATE purchase_orders SET status = 'received' WHERE id = ?1",
        params![po_id],
    )
    .map_err(|e| e.to_string())?;

    // 2. Tambah stok & update cost_per_unit / cost_price (Weighted Average)
    for (item_type, item_id, qty, unit_cost) in &items {
        if item_type == "ingredient" {
            if let Ok((cur_stock, cur_cost)) = tx.query_row(
                "SELECT stock, cost_per_unit FROM ingredients WHERE id = ?1",
                params![item_id],
                |r| Ok((r.get::<_, f64>(0)?, r.get::<_, f64>(1)?)),
            ) {
                let new_stock = cur_stock + qty;
                let new_cost = if new_stock > 0.0 {
                    ((cur_stock * cur_cost) + (qty * unit_cost)) / new_stock
                } else {
                    *unit_cost
                };
                let _ = tx.execute(
                    "UPDATE ingredients SET stock = ?1, cost_per_unit = ?2 WHERE id = ?3",
                    params![new_stock, new_cost, item_id],
                );
            }
        } else if item_type == "product" {
            if let Ok((cur_stock, cur_cost)) = tx.query_row(
                "SELECT stock, cost_price FROM products WHERE id = ?1",
                params![item_id],
                |r| Ok((r.get::<_, f64>(0)?, r.get::<_, f64>(1)?)),
            ) {
                let new_stock = cur_stock + qty;
                let new_cost = if new_stock > 0.0 {
                    (((cur_stock * cur_cost) + (qty * unit_cost)) / new_stock).round()
                } else {
                    unit_cost.round()
                };
                let _ = tx.execute(
                    "UPDATE products SET stock = ?1, cost_price = ?2, updated_at = ?3 WHERE id = ?4",
                    params![new_stock, new_cost, now, item_id],
                );
            }
        }
    }

    // 3. Catat ke Buku Kas (jika Tunai) atau Utang Usaha (jika Tempo/Kredit) — 100% PRIVAT
    if pay_type == "cash" {
        let cb_id = uuid::Uuid::new_v4().to_string();
        tx.execute(
            "INSERT INTO cashbook_entries (id, outlet_id, type, category, amount, note, ref_transaction_id, created_at)
             VALUES (?1, ?2, 'out', 'Pembelian PO', ?3, ?4, NULL, ?5)",
            params![
                cb_id,
                outlet_id,
                total_amount,
                format!("Pelunasan PO Tunai ke {}", supplier_name),
                now
            ],
        )
        .map_err(|e| e.to_string())?;
    } else {
        let debt_id = uuid::Uuid::new_v4().to_string();
        let resolved_due = due_date
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| (chrono::Utc::now() + chrono::Duration::days(14)).format("%Y-%m-%d").to_string());
        tx.execute(
            "INSERT INTO debts_receivables (id, outlet_id, type, party_name, amount, due_date, status)
             VALUES (?1, ?2, 'payable', ?3, ?4, ?5, 'unpaid')",
            params![debt_id, outlet_id, supplier_name, total_amount, resolved_due],
        )
        .map_err(|e| e.to_string())?;
    }

    let details = serde_json::json!({
        "po_id": po_id,
        "supplier_name": supplier_name,
        "total_amount": total_amount,
        "payment_type": pay_type
    })
    .to_string();
    insert_audit_log(&tx, user_id.as_deref(), "PO_RECEIVED", &details).map_err(|e| e.to_string())?;

    tx.commit().map_err(|e| e.to_string())?;
    Ok("received".to_string())
}

// ===== D. LAPORAN KEUANGAN (LABA RUGI & ARUS KAS) =====

fn compute_pnl_internal(
    conn: &Connection,
    outlet_opt: Option<&str>,
    date_from: Option<&str>,
    date_to: Option<&str>,
) -> Result<ProfitLossReportDto, String> {
    let (from_iso, to_iso) = normalize_date_bounds(date_from, date_to);

    let outlet_label = match outlet_opt {
        Some(oid) => conn
            .query_row("SELECT name FROM outlets WHERE id = ?1", params![oid], |r| r.get(0))
            .unwrap_or_else(|_| "Outlet".to_string()),
        None => "Semua Outlet (Konsolidasi)".to_string(),
    };

    let (net_revenue, pbjt_collected): (f64, f64) = match outlet_opt {
        Some(oid) => conn
            .query_row(
                "SELECT COALESCE(SUM(subtotal - discount_amount), 0), COALESCE(SUM(pbjt_amount), 0)
                 FROM transactions
                 WHERE outlet_id = ?1 AND status = 'paid' AND created_at >= ?2 AND created_at <= ?3",
                params![oid, from_iso, to_iso],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .unwrap_or((0.0, 0.0)),
        None => conn
            .query_row(
                "SELECT COALESCE(SUM(subtotal - discount_amount), 0), COALESCE(SUM(pbjt_amount), 0)
                 FROM transactions
                 WHERE status = 'paid' AND created_at >= ?1 AND created_at <= ?2",
                params![from_iso, to_iso],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .unwrap_or((0.0, 0.0)),
    };

    let cogs: f64 = match outlet_opt {
        Some(oid) => conn
            .query_row(
                "SELECT COALESCE(SUM(ti.qty * COALESCE(p.cost_price, 0)), 0)
                 FROM transaction_items ti
                 INNER JOIN transactions t ON t.id = ti.transaction_id
                 LEFT JOIN products p ON p.id = ti.product_id
                 WHERE t.outlet_id = ?1 AND t.status = 'paid' AND t.created_at >= ?2 AND t.created_at <= ?3",
                params![oid, from_iso, to_iso],
                |r| r.get(0),
            )
            .unwrap_or(0.0),
        None => conn
            .query_row(
                "SELECT COALESCE(SUM(ti.qty * COALESCE(p.cost_price, 0)), 0)
                 FROM transaction_items ti
                 INNER JOIN transactions t ON t.id = ti.transaction_id
                 LEFT JOIN products p ON p.id = ti.product_id
                 WHERE t.status = 'paid' AND t.created_at >= ?1 AND t.created_at <= ?2",
                params![from_iso, to_iso],
                |r| r.get(0),
            )
            .unwrap_or(0.0),
    };

    // Beban Operasional (OpEx) — tidak memasukkan Pembelian PO / Pelunasan Utang agar tidak double-count HPP
    let opex_breakdown: Vec<OpexCategoryDto> = match outlet_opt {
        Some(oid) => conn
            .prepare(
                "SELECT category, COALESCE(SUM(amount), 0)
                 FROM cashbook_entries
                 WHERE outlet_id = ?1 AND type = 'out'
                   AND category NOT IN ('Pembelian PO', 'Pelunasan Utang')
                   AND created_at >= ?2 AND created_at <= ?3
                 GROUP BY category
                 ORDER BY SUM(amount) DESC",
            )
            .and_then(|mut s| {
                let rows = s.query_map(params![oid, from_iso, to_iso], |r| {
                    Ok(OpexCategoryDto {
                        category: r.get(0)?,
                        amount: r.get(1)?,
                    })
                })?;
                Ok(rows.filter_map(Result::ok).collect())
            })
            .unwrap_or_default(),
        None => conn
            .prepare(
                "SELECT category, COALESCE(SUM(amount), 0)
                 FROM cashbook_entries
                 WHERE type = 'out'
                   AND category NOT IN ('Pembelian PO', 'Pelunasan Utang')
                   AND created_at >= ?1 AND created_at <= ?2
                 GROUP BY category
                 ORDER BY SUM(amount) DESC",
            )
            .and_then(|mut s| {
                let rows = s.query_map(params![from_iso, to_iso], |r| {
                    Ok(OpexCategoryDto {
                        category: r.get(0)?,
                        amount: r.get(1)?,
                    })
                })?;
                Ok(rows.filter_map(Result::ok).collect())
            })
            .unwrap_or_default(),
    };

    let gross_profit = (net_revenue - cogs).round();
    let total_opex: f64 = opex_breakdown.iter().map(|o| o.amount).sum();
    let net_profit = (gross_profit - total_opex).round();
    let net_profit_margin_percent = if net_revenue > 0.0 {
        (net_profit / net_revenue) * 100.0
    } else {
        0.0
    };

    Ok(ProfitLossReportDto {
        outlet_label,
        date_from: date_from.unwrap_or("").to_string(),
        date_to: date_to.unwrap_or("").to_string(),
        net_revenue,
        pbjt_collected,
        cogs: cogs.round(),
        gross_profit,
        total_opex,
        opex_breakdown,
        net_profit,
        net_profit_margin_percent,
    })
}

#[tauri::command]
pub fn get_profit_loss_report(
    db: State<'_, DbState>,
    outlet_id: Option<String>,
    date_from: Option<String>,
    date_to: Option<String>,
) -> Result<ProfitLossReportDto, String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;
    ensure_pro_tier(&conn)?;
    let opt_outlet = normalize_optional_outlet(outlet_id);
    compute_pnl_internal(&conn, opt_outlet.as_deref(), date_from.as_deref(), date_to.as_deref())
}

fn compute_cashflow_internal(
    conn: &Connection,
    outlet_opt: Option<&str>,
    date_from: Option<&str>,
    date_to: Option<&str>,
) -> Result<CashflowReportDto, String> {
    let (from_iso, to_iso) = normalize_date_bounds(date_from, date_to);

    let outlet_label = match outlet_opt {
        Some(oid) => conn
            .query_row("SELECT name FROM outlets WHERE id = ?1", params![oid], |r| r.get(0))
            .unwrap_or_else(|_| "Outlet".to_string()),
        None => "Semua Outlet (Konsolidasi)".to_string(),
    };

    let pos_in: f64 = match outlet_opt {
        Some(oid) => conn
            .query_row(
                "SELECT COALESCE(SUM(subtotal - discount_amount), 0) FROM transactions
                 WHERE outlet_id = ?1 AND status = 'paid' AND created_at >= ?2 AND created_at <= ?3",
                params![oid, from_iso, to_iso],
                |r| r.get(0),
            )
            .unwrap_or(0.0),
        None => conn
            .query_row(
                "SELECT COALESCE(SUM(subtotal - discount_amount), 0) FROM transactions
                 WHERE status = 'paid' AND created_at >= ?1 AND created_at <= ?2",
                params![from_iso, to_iso],
                |r| r.get(0),
            )
            .unwrap_or(0.0),
    };

    let query_cb_sum = |entry_type: &str, cat_cond: &str| -> f64 {
        match outlet_opt {
            Some(oid) => conn
                .query_row(
                    &format!(
                        "SELECT COALESCE(SUM(amount), 0) FROM cashbook_entries
                         WHERE outlet_id = ?1 AND type = ?2 AND {} AND created_at >= ?3 AND created_at <= ?4",
                        cat_cond
                    ),
                    params![oid, entry_type, from_iso, to_iso],
                    |r| r.get(0),
                )
                .unwrap_or(0.0),
            None => conn
                .query_row(
                    &format!(
                        "SELECT COALESCE(SUM(amount), 0) FROM cashbook_entries
                         WHERE type = ?1 AND {} AND created_at >= ?2 AND created_at <= ?3",
                        cat_cond
                    ),
                    params![entry_type, from_iso, to_iso],
                    |r| r.get(0),
                )
                .unwrap_or(0.0),
        }
    };

    let receivable_in = query_cb_sum("in", "category = 'Pelunasan Piutang'");
    let other_in = query_cb_sum("in", "category != 'Pelunasan Piutang'");

    let po_cash_out = query_cb_sum("out", "category = 'Pembelian PO'");
    let payable_out = query_cb_sum("out", "category = 'Pelunasan Utang'");
    let opex_out = query_cb_sum("out", "category NOT IN ('Pembelian PO', 'Pelunasan Utang')");

    let inflows = vec![
        CashflowLineDto {
            label: "Penjualan POS (Omzet Bersih)".to_string(),
            amount: pos_in,
        },
        CashflowLineDto {
            label: "Pelunasan Piutang".to_string(),
            amount: receivable_in,
        },
        CashflowLineDto {
            label: "Pemasukan Lainnya".to_string(),
            amount: other_in,
        },
    ];

    let outflows = vec![
        CashflowLineDto {
            label: "Pembelian PO (Tunai)".to_string(),
            amount: po_cash_out,
        },
        CashflowLineDto {
            label: "Pelunasan Utang Usaha".to_string(),
            amount: payable_out,
        },
        CashflowLineDto {
            label: "Beban Operasional Harian".to_string(),
            amount: opex_out,
        },
    ];

    let total_in = pos_in + receivable_in + other_in;
    let total_out = po_cash_out + payable_out + opex_out;

    Ok(CashflowReportDto {
        outlet_label,
        date_from: date_from.unwrap_or("").to_string(),
        date_to: date_to.unwrap_or("").to_string(),
        total_in,
        total_out,
        net_cashflow: total_in - total_out,
        inflows,
        outflows,
    })
}

#[tauri::command]
pub fn get_cashflow_report(
    db: State<'_, DbState>,
    outlet_id: Option<String>,
    date_from: Option<String>,
    date_to: Option<String>,
) -> Result<CashflowReportDto, String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;
    ensure_pro_tier(&conn)?;
    let opt_outlet = normalize_optional_outlet(outlet_id);
    compute_cashflow_internal(&conn, opt_outlet.as_deref(), date_from.as_deref(), date_to.as_deref())
}

#[tauri::command]
pub fn export_pro_financial_csv(
    db: State<'_, DbState>,
    report_type: String,
    outlet_id: Option<String>,
    date_from: Option<String>,
    date_to: Option<String>,
) -> Result<String, String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;
    ensure_pro_tier(&conn)?;
    let opt_outlet = normalize_optional_outlet(outlet_id);
    let kind = report_type.trim().to_lowercase();

    if kind == "pnl" {
        let pnl = compute_pnl_internal(&conn, opt_outlet.as_deref(), date_from.as_deref(), date_to.as_deref())?;
        let mut lines = vec![
            format!("Laporan Laba Rugi (P&L),{}", csv_escape(&pnl.outlet_label)),
            "Komponen,Nominal (Rp)".to_string(),
            format!("Pendapatan Bersih (Net Revenue),{:.0}", pnl.net_revenue),
            format!("Harga Pokok Penjualan (HPP / COGS),{:.0}", -pnl.cogs),
            format!("Laba Kotor (Gross Profit),{:.0}", pnl.gross_profit),
        ];
        for op in &pnl.opex_breakdown {
            lines.push(format!("Beban: {},{:.0}", csv_escape(&op.category), -op.amount));
        }
        lines.push(format!("Total Beban Operasional (OpEx),{:.0}", -pnl.total_opex));
        lines.push(format!("Laba Bersih (Net Profit),{:.0}", pnl.net_profit));
        lines.push(format!("Net Profit Margin (%),{:.2}%", pnl.net_profit_margin_percent));
        lines.push(format!(
            "Catatan: Dana Titipan PBJT (bukan pendapatan),{:.0}",
            pnl.pbjt_collected
        ));
        Ok(lines.join("\n"))
    } else if kind == "cashflow" {
        let cf = compute_cashflow_internal(&conn, opt_outlet.as_deref(), date_from.as_deref(), date_to.as_deref())?;
        let mut lines = vec![
            format!("Laporan Arus Kas (Cashflow),{}", csv_escape(&cf.outlet_label)),
            "Arus Kas,Nominal (Rp)".to_string(),
        ];
        for item in &cf.inflows {
            lines.push(format!("MASUK: {},{:.0}", csv_escape(&item.label), item.amount));
        }
        lines.push(format!("Total Kas Masuk,{:.0}", cf.total_in));
        for item in &cf.outflows {
            lines.push(format!("KELUAR: {},{:.0}", csv_escape(&item.label), -item.amount));
        }
        lines.push(format!("Total Kas Keluar,{:.0}", -cf.total_out));
        lines.push(format!("Arus Kas Bersih (Net Cashflow),{:.0}", cf.net_cashflow));
        Ok(lines.join("\n"))
    } else {
        Err("Tipe laporan harus 'pnl' atau 'cashflow'.".to_string())
    }
}

// ===== E. UTANG & PIUTANG =====

#[tauri::command]
pub fn list_debts_receivables(
    db: State<'_, DbState>,
    outlet_id: Option<String>,
    debt_type: Option<String>,
    status: Option<String>,
) -> Result<Vec<DebtReceivableDto>, String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;
    ensure_pro_tier(&conn)?;

    let opt_outlet = normalize_optional_outlet(outlet_id);
    let type_filter = debt_type.unwrap_or_default().trim().to_lowercase();
    let status_filter = status.unwrap_or_default().trim().to_lowercase();
    let today_ymd = chrono::Utc::now().format("%Y-%m-%d").to_string();

    let mut stmt = conn
        .prepare(
            "SELECT d.id, d.outlet_id, COALESCE(o.name, 'Outlet'), d.type, d.party_name, d.amount, d.due_date, d.status
             FROM debts_receivables d
             LEFT JOIN outlets o ON o.id = d.outlet_id
             ORDER BY CASE WHEN d.status = 'unpaid' THEN 0 ELSE 1 END, d.due_date ASC",
        )
        .map_err(|e| e.to_string())?;

    let rows: Vec<(String, String, String, String, String, f64, Option<String>, String)> = stmt
        .query_map([], |r| {
            Ok((
                r.get(0)?,
                r.get(1)?,
                r.get(2)?,
                r.get(3)?,
                r.get(4)?,
                r.get(5)?,
                r.get(6)?,
                r.get(7)?,
            ))
        })
        .map_err(|e| e.to_string())?
        .filter_map(Result::ok)
        .filter(|row| {
            let match_outlet = opt_outlet.as_deref().map(|o| o == row.1).unwrap_or(true);
            let match_type = type_filter.is_empty() || type_filter == "all" || row.3 == type_filter;
            let match_status = status_filter.is_empty() || status_filter == "all" || row.7 == status_filter;
            match_outlet && match_type && match_status
        })
        .collect();

    let mut result = Vec::with_capacity(rows.len());
    for (id, oid, oname, dtype, party, amount, due_date, st) in rows {
        let payments: Vec<DebtPaymentDto> = conn
            .prepare(
                "SELECT id, debt_id, amount, payment_method, note, paid_at
                 FROM debt_payments WHERE debt_id = ?1 ORDER BY paid_at DESC",
            )
            .and_then(|mut s| {
                let p_rows = s.query_map(params![id], |r| {
                    Ok(DebtPaymentDto {
                        id: r.get(0)?,
                        debt_id: r.get(1)?,
                        amount: r.get(2)?,
                        payment_method: r.get(3)?,
                        note: r.get(4)?,
                        paid_at: r.get(5)?,
                    })
                })?;
                Ok(p_rows.filter_map(Result::ok).collect())
            })
            .unwrap_or_default();

        let paid_amount: f64 = payments.iter().map(|p| p.amount).sum();
        let remaining_amount = (amount - paid_amount).max(0.0);
        let is_overdue = st == "unpaid"
            && due_date
                .as_deref()
                .map(|d| !d.is_empty() && d < today_ymd.as_str())
                .unwrap_or(false);

        result.push(DebtReceivableDto {
            id,
            outlet_id: oid,
            outlet_name: oname,
            debt_type: dtype,
            party_name: party,
            amount,
            paid_amount,
            remaining_amount,
            due_date,
            status: st,
            is_overdue,
            payments,
        });
    }

    Ok(result)
}

#[tauri::command]
pub fn create_debt_receivable(
    db: State<'_, DbState>,
    payload: CreateDebtPayload,
) -> Result<String, String> {
    let dtype = payload.debt_type.trim().to_lowercase();
    if dtype != "payable" && dtype != "receivable" {
        return Err("Tipe harus 'payable' (Utang) atau 'receivable' (Piutang).".to_string());
    }
    if payload.party_name.trim().is_empty() || payload.amount <= 0.0 {
        return Err("Nama pihak dan nominal (> 0) wajib diisi.".to_string());
    }

    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;
    ensure_pro_tier(&conn)?;
    let resolved_outlet = resolve_outlet_id(&conn, payload.outlet_id.as_deref())?;
    let id = uuid::Uuid::new_v4().to_string();

    conn.execute(
        "INSERT INTO debts_receivables (id, outlet_id, type, party_name, amount, due_date, status)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'unpaid')",
        params![
            id,
            resolved_outlet,
            dtype,
            payload.party_name.trim(),
            payload.amount.round(),
            payload.due_date.filter(|s| !s.trim().is_empty())
        ],
    )
    .map_err(|e| format!("Gagal mencatat utang/piutang: {}", e))?;

    Ok(id)
}

#[tauri::command]
pub fn record_debt_payment(
    db: State<'_, DbState>,
    debt_id: String,
    amount: f64,
    payment_method: String,
    note: String,
    user_id: Option<String>,
) -> Result<String, String> {
    if amount <= 0.0 {
        return Err("Nominal pembayaran harus lebih besar dari 0.".to_string());
    }

    let mut conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;
    ensure_pro_tier(&conn)?;

    let (outlet_id, debt_type, party_name, total_debt, current_status): (
        String,
        String,
        String,
        f64,
        String,
    ) = conn
        .query_row(
            "SELECT outlet_id, type, party_name, amount, status FROM debts_receivables WHERE id = ?1",
            params![debt_id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
        )
        .map_err(|_| "Data utang/piutang tidak ditemukan.".to_string())?;

    if current_status == "paid" {
        return Err("Tagihan ini sudah berstatus lunas.".to_string());
    }

    let already_paid: f64 = conn
        .query_row(
            "SELECT COALESCE(SUM(amount), 0) FROM debt_payments WHERE debt_id = ?1",
            params![debt_id],
            |r| r.get(0),
        )
        .unwrap_or(0.0);

    let pay_amount = amount.round();
    let new_total_paid = already_paid + pay_amount;
    let next_status = if new_total_paid >= total_debt {
        "paid"
    } else {
        "unpaid"
    };

    let now = chrono::Utc::now().to_rfc3339();
    let payment_id = uuid::Uuid::new_v4().to_string();

    let tx = conn
        .transaction()
        .map_err(|e| format!("Gagal memulai transaksi pelunasan: {}", e))?;

    tx.execute(
        "INSERT INTO debt_payments (id, debt_id, amount, payment_method, note, paid_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![
            payment_id,
            debt_id,
            pay_amount,
            payment_method.trim(),
            note.trim(),
            now
        ],
    )
    .map_err(|e| e.to_string())?;

    if next_status == "paid" {
        tx.execute(
            "UPDATE debts_receivables SET status = 'paid' WHERE id = ?1",
            params![debt_id],
        )
        .map_err(|e| e.to_string())?;
    }

    // Otomatis catat arus kas ke cashbook_entries (100% PRIVAT — tidak ke sync_outbox)
    let cb_id = uuid::Uuid::new_v4().to_string();
    let (cb_type, cb_cat) = if debt_type == "payable" {
        ("out", "Pelunasan Utang")
    } else {
        ("in", "Pelunasan Piutang")
    };
    let cb_note = if note.trim().is_empty() {
        format!("{} — {} ({})", cb_cat, party_name, payment_method.trim().to_uppercase())
    } else {
        format!("{} — {}: {}", cb_cat, party_name, note.trim())
    };

    tx.execute(
        "INSERT INTO cashbook_entries (id, outlet_id, type, category, amount, note, ref_transaction_id, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, NULL, ?7)",
        params![cb_id, outlet_id, cb_type, cb_cat, pay_amount, cb_note, now],
    )
    .map_err(|e| e.to_string())?;

    let details = serde_json::json!({
        "debt_id": debt_id,
        "payment_id": payment_id,
        "amount": pay_amount,
        "new_status": next_status
    })
    .to_string();
    insert_audit_log(&tx, user_id.as_deref(), "DEBT_PAYMENT_RECORDED", &details)
        .map_err(|e| e.to_string())?;

    tx.commit().map_err(|e| e.to_string())?;
    Ok(next_status.to_string())
}

// ===== F. KARYAWAN & HAK AKSES GRANULAR =====

fn parse_granular_permissions(raw: &str, is_owner: bool) -> GranularPermissionsDto {
    let val = serde_json::from_str::<serde_json::Value>(raw).unwrap_or_default();
    GranularPermissionsDto {
        max_discount_percent: val
            .get("max_discount_percent")
            .and_then(|v| v.as_f64())
            .unwrap_or(if is_owner { 100.0 } else { 10.0 }),
        allow_void_without_owner_pin: val
            .get("allow_void_without_owner_pin")
            .and_then(|v| v.as_bool())
            .unwrap_or(is_owner),
        allow_shift_petty_cash: val
            .get("allow_shift_petty_cash")
            .and_then(|v| v.as_bool())
            .unwrap_or(true),
        allow_reprint: val
            .get("allow_reprint")
            .and_then(|v| v.as_bool())
            .unwrap_or(true),
    }
}

#[tauri::command]
pub fn list_staff_pro(
    db: State<'_, DbState>,
    outlet_id: Option<String>,
) -> Result<Vec<StaffProDto>, String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;
    ensure_pro_tier(&conn)?;
    let opt_outlet = normalize_optional_outlet(outlet_id);

    let mut stmt = conn
        .prepare(
            "SELECT u.id, u.outlet_id, COALESCE(o.name, 'Outlet'), u.name, u.role, u.is_active, u.permissions_json, u.created_at
             FROM users u
             LEFT JOIN outlets o ON o.id = u.outlet_id
             ORDER BY CASE WHEN u.role = 'owner' THEN 0 ELSE 1 END, u.created_at ASC",
        )
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map([], |r| {
            let role: String = r.get(4)?;
            let active_int: i64 = r.get(5)?;
            let perm_raw: String = r.get(6)?;
            let permissions = parse_granular_permissions(&perm_raw, role == "owner");
            Ok(StaffProDto {
                id: r.get(0)?,
                outlet_id: r.get(1)?,
                outlet_name: r.get(2)?,
                name: r.get(3)?,
                role,
                is_active: active_int != 0,
                permissions,
                created_at: r.get(7)?,
            })
        })
        .map_err(|e| e.to_string())?;

    Ok(rows
        .filter_map(Result::ok)
        .filter(|s| opt_outlet.as_deref().map(|o| o == s.outlet_id).unwrap_or(true))
        .collect())
}

#[tauri::command]
pub fn upsert_staff_pro(
    db: State<'_, DbState>,
    payload: UpsertStaffProPayload,
) -> Result<StaffProDto, String> {
    let clean_name = payload.name.trim();
    if clean_name.is_empty() {
        return Err("Nama karyawan wajib diisi.".to_string());
    }

    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;
    ensure_pro_tier(&conn)?;

    let permissions = GranularPermissionsDto {
        max_discount_percent: payload.permissions.max_discount_percent.clamp(0.0, 100.0),
        allow_void_without_owner_pin: payload.permissions.allow_void_without_owner_pin,
        allow_shift_petty_cash: payload.permissions.allow_shift_petty_cash,
        allow_reprint: payload.permissions.allow_reprint,
    };

    let perm_json = serde_json::json!({
        "max_discount_percent": permissions.max_discount_percent,
        "allow_void_without_owner_pin": permissions.allow_void_without_owner_pin,
        "allow_shift_petty_cash": permissions.allow_shift_petty_cash,
        "allow_reprint": permissions.allow_reprint
    })
    .to_string();

    let is_active_int = if payload.is_active { 1 } else { 0 };
    let now = chrono::Utc::now().to_rfc3339();

    let staff_id = if let Some(existing_id) = payload.id.filter(|s| !s.trim().is_empty()) {
        if let Some(new_pin) = payload.pin.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            if new_pin.len() < 4 || new_pin.len() > 6 || !new_pin.chars().all(|c| c.is_ascii_digit()) {
                return Err("PIN harus terdiri dari 4 hingga 6 digit angka.".to_string());
            }
            let pin_hash = hash_pin_salted(new_pin);
            conn.execute(
                "UPDATE users SET outlet_id = ?1, name = ?2, pin_hash = ?3, permissions_json = ?4, is_active = ?5 WHERE id = ?6 AND role = 'cashier'",
                params![payload.outlet_id, clean_name, pin_hash, perm_json, is_active_int, existing_id],
            )
            .map_err(|e| e.to_string())?;
        } else {
            conn.execute(
                "UPDATE users SET outlet_id = ?1, name = ?2, permissions_json = ?3, is_active = ?4 WHERE id = ?5 AND role = 'cashier'",
                params![payload.outlet_id, clean_name, perm_json, is_active_int, existing_id],
            )
            .map_err(|e| e.to_string())?;
        }
        existing_id
    } else {
        let raw_pin = payload.pin.as_deref().map(str::trim).unwrap_or("");
        if raw_pin.len() < 4 || raw_pin.len() > 6 || !raw_pin.chars().all(|c| c.is_ascii_digit()) {
            return Err("PIN karyawan baru wajib 4 hingga 6 digit angka.".to_string());
        }
        let pin_hash = hash_pin_salted(raw_pin);
        let new_id = uuid::Uuid::new_v4().to_string();
        conn.execute(
            "INSERT INTO users (id, outlet_id, name, role, pin_hash, permissions_json, is_active, created_at)
             VALUES (?1, ?2, ?3, 'cashier', ?4, ?5, ?6, ?7)",
            params![new_id, payload.outlet_id, clean_name, pin_hash, perm_json, is_active_int, now],
        )
        .map_err(|e| e.to_string())?;
        new_id
    };

    let outlet_name: String = conn
        .query_row("SELECT name FROM outlets WHERE id = ?1", params![payload.outlet_id], |r| r.get(0))
        .unwrap_or_else(|_| "Outlet".to_string());

    Ok(StaffProDto {
        id: staff_id,
        outlet_id: payload.outlet_id,
        outlet_name,
        name: clean_name.to_string(),
        role: "cashier".to_string(),
        is_active: payload.is_active,
        permissions,
        created_at: now,
    })
}

#[tauri::command]
pub fn get_staff_performance(
    db: State<'_, DbState>,
    outlet_id: Option<String>,
    date_from: Option<String>,
    date_to: Option<String>,
) -> Result<Vec<StaffPerformanceDto>, String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;
    ensure_pro_tier(&conn)?;
    let opt_outlet = normalize_optional_outlet(outlet_id);
    let (from_iso, to_iso) = normalize_date_bounds(date_from.as_deref(), date_to.as_deref());

    let mut stmt = conn
        .prepare(
            "SELECT u.id, u.name, COALESCE(o.name, 'Outlet'), u.outlet_id,
                    COALESCE(SUM(CASE WHEN t.status = 'paid' THEN 1 ELSE 0 END), 0) AS paid_cnt,
                    COALESCE(SUM(CASE WHEN t.status = 'paid' THEN (t.subtotal - t.discount_amount) ELSE 0 END), 0) AS net_sum,
                    COALESCE(SUM(CASE WHEN t.status IN ('void', 'refund') THEN 1 ELSE 0 END), 0) AS void_cnt
             FROM users u
             LEFT JOIN outlets o ON o.id = u.outlet_id
             LEFT JOIN transactions t ON t.cashier_id = u.id AND t.created_at >= ?1 AND t.created_at <= ?2
             GROUP BY u.id
             ORDER BY net_sum DESC, u.name ASC",
        )
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map(params![from_iso, to_iso], |r| {
            Ok((
                StaffPerformanceDto {
                    cashier_id: r.get(0)?,
                    cashier_name: r.get(1)?,
                    outlet_name: r.get(2)?,
                    tx_count: r.get(4)?,
                    total_net_sales: r.get(5)?,
                    void_count: r.get(6)?,
                },
                r.get::<_, String>(3)?,
            ))
        })
        .map_err(|e| e.to_string())?;

    Ok(rows
        .filter_map(Result::ok)
        .filter(|(_, oid)| opt_outlet.as_deref().map(|o| o == oid).unwrap_or(true))
        .map(|(dto, _)| dto)
        .collect())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::{deduct_pro_recipe_ingredients, init_db, set_config};
    use std::fs;

    #[test]
    fn test_pro_tier_guard_rejects_lite_mode() {
        let tmp_dir = std::env::temp_dir().join(format!("velora_pro_guard_{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&tmp_dir).unwrap();
        let db_file = tmp_dir.join("velora_pro.db");

        let conn = init_db(&db_file).expect("init_db gagal");

        // Default business_tier adalah 'lite' -> HARUS ditolak dengan PRO_TIER_REQUIRED
        let err = ensure_pro_tier(&conn).expect_err("Harus menolak saat tier == lite");
        assert!(
            err.contains("PRO_TIER_REQUIRED"),
            "Error harus mengandung PRO_TIER_REQUIRED, dapat: {}",
            err
        );

        // Setelah ubah ke 'pro' -> HARUS diizinkan
        set_config(&conn, "business_tier", "pro").unwrap();
        assert!(ensure_pro_tier(&conn).is_ok());

        drop(conn);
        let _ = fs::remove_dir_all(&tmp_dir);
    }

    #[test]
    fn test_pro_recipe_deducts_ingredients_and_computes_pnl() {
        let tmp_dir = std::env::temp_dir().join(format!("velora_pro_recipe_{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&tmp_dir).unwrap();
        let db_file = tmp_dir.join("velora_pro_recipe.db");

        let conn = init_db(&db_file).expect("init_db gagal");
        set_config(&conn, "business_tier", "pro").unwrap();

        let now = chrono::Utc::now().to_rfc3339();
        let outlet_id = uuid::Uuid::new_v4().to_string();
        let prod_id = uuid::Uuid::new_v4().to_string();
        let ing_id = uuid::Uuid::new_v4().to_string();

        conn.execute(
            "INSERT INTO outlets (id, name, address, phone, is_active, created_at) VALUES (?1, 'Cabang Pro', '', '', 1, ?2)",
            params![outlet_id, now],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO products (id, outlet_id, category_id, sku, name, price, cost_price, stock, is_active, updated_at)
             VALUES (?1, ?2, NULL, 'KP-1', 'Kopi Susu', 25000, 0, 20, 1, ?3)",
            params![prod_id, outlet_id, now],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO ingredients (id, outlet_id, name, unit, stock, cost_per_unit)
             VALUES (?1, ?2, 'Susu UHT', 'ml', 1000, 20)",
            params![ing_id, outlet_id],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO product_recipes (id, product_id, ingredient_id, qty_used)
             VALUES ('rec-1', ?1, ?2, 150)",
            params![prod_id, ing_id],
        )
        .unwrap();

        // Terjual 2 cup -> stok Susu UHT berkurang 300ml (1000 -> 700), HPP otomatis 3000
        deduct_pro_recipe_ingredients(&conn, &prod_id, 2.0);

        let remaining_ing: f64 = conn
            .query_row("SELECT stock FROM ingredients WHERE id = ?1", params![ing_id], |r| r.get(0))
            .unwrap();
        assert_eq!(remaining_ing, 700.0);

        let auto_cost: f64 = conn
            .query_row("SELECT cost_price FROM products WHERE id = ?1", params![prod_id], |r| r.get(0))
            .unwrap();
        assert_eq!(auto_cost, 3000.0);

        // Pastikan sync_outbox tetap 0 (data Pro 100% privat)
        let outbox_cnt: i64 = conn
            .query_row("SELECT COUNT(*) FROM sync_outbox", [], |r| r.get(0))
            .unwrap();
        assert_eq!(outbox_cnt, 0);

        drop(conn);
        let _ = fs::remove_dir_all(&tmp_dir);
    }
}
