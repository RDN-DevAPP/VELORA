pub mod schema;

use rusqlite::{params, Connection, Result as SqlResult};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

#[derive(Clone)]
pub struct DbState {
    pub conn: Arc<Mutex<Connection>>,
    pub db_path: PathBuf,
}

impl DbState {
    pub fn new(conn: Connection, db_path: PathBuf) -> Self {
        Self {
            conn: Arc::new(Mutex::new(conn)),
            db_path,
        }
    }
}

/// Menginisialisasi SQLite database dengan mode WAL, foreign keys, dan migrasi skema terpadu.
pub fn init_db(db_path: &Path) -> SqlResult<Connection> {
    let conn = Connection::open(db_path)?;

    // Aktifkan WAL mode untuk konkurensi aman (Hub-and-Spoke) & batasi penggunaan RAM/disk OS
    conn.pragma_update(None, "journal_mode", "WAL")?;
    conn.pragma_update(None, "synchronous", "NORMAL")?;
    conn.pragma_update(None, "foreign_keys", "ON")?;
    conn.pragma_update(None, "busy_timeout", 5000)?;
    conn.pragma_update(None, "cache_size", -2000)?;
    conn.pragma_update(None, "temp_store", "MEMORY")?;
    conn.pragma_update(None, "wal_autocheckpoint", 500)?;
    conn.pragma_update(None, "journal_size_limit", 4194304)?;

    // Jalankan migrasi tabel terpadu V1..V6
    conn.execute_batch(schema::MIGRATION_V1_SQL)?;
    conn.execute_batch(schema::MIGRATION_V2_SQL)?;
    conn.execute_batch(schema::MIGRATION_V3_SQL)?;
    conn.execute_batch(schema::MIGRATION_V4_SQL)?;
    conn.execute_batch(schema::MIGRATION_V5_SQL)?;
    conn.execute_batch(schema::MIGRATION_V6_SQL)?;

    // Tambah kolom pos_mode pada tabel outlets secara aman jika belum ada
    let has_pos_mode: bool = conn
        .prepare("PRAGMA table_info(outlets)")
        .and_then(|mut stmt| {
            let cols = stmt.query_map([], |r| r.get::<_, String>(1))?;
            Ok(cols.filter_map(Result::ok).any(|c| c == "pos_mode"))
        })
        .unwrap_or(false);
    if !has_pos_mode {
        conn.execute(
            "ALTER TABLE outlets ADD COLUMN pos_mode TEXT NOT NULL DEFAULT 'fnb'",
            [],
        )?;
    }

    let current_ver: i64 = conn
        .pragma_query_value(None, "user_version", |r| r.get(0))
        .unwrap_or(0);

    // Seed nilai default app_config jika belum ada
    for (key, default_val) in schema::DEFAULT_APP_CONFIG {
        conn.execute(
            "INSERT OR IGNORE INTO app_config (key, value) VALUES (?1, ?2)",
            params![key, default_val],
        )?;
    }

    // Migrasi V7: harga produk sudah termasuk PBJT (inclusive) sebagai standar
    if current_ver < 7 {
        let _ = conn.execute(
            "UPDATE app_config SET value = 'inclusive' WHERE key = 'pbjt_mode' AND value = 'exclusive'",
            [],
        );
    }

    conn.pragma_update(None, "user_version", 7)?;

    Ok(conn)
}

pub fn get_all_config(conn: &Connection) -> SqlResult<HashMap<String, String>> {
    let mut stmt = conn.prepare("SELECT key, value FROM app_config")?;
    let rows = stmt.query_map([], |row| {
        Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
    })?;

    let mut map = HashMap::new();
    for row in rows {
        let (k, v) = row?;
        map.insert(k, v);
    }
    Ok(map)
}

pub fn set_config(conn: &Connection, key: &str, value: &str) -> SqlResult<()> {
    conn.execute(
        "INSERT INTO app_config (key, value) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![key, value],
    )?;
    Ok(())
}

pub fn insert_audit_log(
    conn: &Connection,
    user_id: Option<&str>,
    action: &str,
    details_json: &str,
) -> SqlResult<()> {
    let id = uuid::Uuid::new_v4().to_string();
    let now = chrono::Utc::now().to_rfc3339();
    conn.execute(
        "INSERT INTO audit_logs (id, user_id, action, details_json, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5)",
        params![id, user_id, action, details_json, now],
    )?;
    Ok(())
}

/// Jika Mode Pro aktif dan produk memiliki resep di `product_recipes`,
/// kurangi stok bahan baku (`ingredients`) secara otomatis dan sinkronkan HPP jika cost_price == 0.
pub fn deduct_pro_recipe_ingredients(conn: &Connection, product_id: &str, qty_sold: f64) {
    if qty_sold <= 0.0 {
        return;
    }

    let tier: String = conn
        .query_row(
            "SELECT value FROM app_config WHERE key = 'business_tier'",
            [],
            |r| r.get(0),
        )
        .unwrap_or_else(|_| "lite".to_string());

    if tier != "pro" {
        return;
    }

    let recipe_rows: Vec<(String, f64, f64)> = conn
        .prepare(
            "SELECT pr.ingredient_id, pr.qty_used, COALESCE(i.cost_per_unit, 0)
             FROM product_recipes pr
             INNER JOIN ingredients i ON i.id = pr.ingredient_id
             WHERE pr.product_id = ?1",
        )
        .and_then(|mut stmt| {
            let rows = stmt.query_map(params![product_id], |r| {
                Ok((r.get(0)?, r.get(1)?, r.get(2)?))
            })?;
            Ok(rows.filter_map(Result::ok).collect())
        })
        .unwrap_or_default();

    if recipe_rows.is_empty() {
        return;
    }

    let mut computed_hpp = 0.0_f64;
    for (ingredient_id, qty_used, cost_per_unit) in &recipe_rows {
        let deduct_qty = qty_used * qty_sold;
        let _ = conn.execute(
            "UPDATE ingredients SET stock = MAX(0, stock - ?1) WHERE id = ?2",
            params![deduct_qty, ingredient_id],
        );
        computed_hpp += qty_used * cost_per_unit;
    }

    // Perbarui cost_price produk otomatis dari resep bila cost_price belum disetel manual (> 0)
    let current_cost: f64 = conn
        .query_row(
            "SELECT COALESCE(cost_price, 0) FROM products WHERE id = ?1",
            params![product_id],
            |r| r.get(0),
        )
        .unwrap_or(0.0);
    if current_cost <= 0.0 && computed_hpp > 0.0 {
        let _ = conn.execute(
            "UPDATE products SET cost_price = ?1 WHERE id = ?2",
            params![computed_hpp.round(), product_id],
        );
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn test_init_db_creates_all_tables_and_wal_mode() {
        let tmp_dir = std::env::temp_dir().join(format!("velora_test_{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&tmp_dir).unwrap();
        let db_file = tmp_dir.join("velora_test.db");

        let conn = init_db(&db_file).expect("init_db harus berhasil");

        // Verifikasi WAL mode aktif
        let journal_mode: String = conn
            .query_row("PRAGMA journal_mode;", [], |r| r.get(0))
            .unwrap();
        assert_eq!(journal_mode.to_lowercase(), "wal");

        // Verifikasi seluruh 18 tabel dari 12 grup terbentuk
        let expected_tables = [
            "app_config",
            "outlets",
            "users",
            "categories",
            "products",
            "ingredients",
            "product_recipes",
            "suppliers",
            "purchase_orders",
            "shifts",
            "transactions",
            "transaction_items",
            "qris_configs",
            "cashbook_entries",
            "debts_receivables",
            "sync_outbox",
            "audit_logs",
            "paired_devices",
            "pairing_codes",
            "held_orders",
            "shift_cash_movements",
            "client_sync_queue",
            "purchase_order_items",
            "stock_opnames",
            "debt_payments",
            "pbjt_filings",
            "hotel_stays",
            "rental_sessions",
            "parking_tickets",
        ];

        for table in expected_tables {
            let count: i64 = conn
                .query_row(
                    "SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name=?1",
                    params![table],
                    |r| r.get(0),
                )
                .unwrap();
            assert_eq!(count, 1, "Tabel '{}' harus ada di database", table);
        }

        // Verifikasi default config ter-seed
        let cfg = get_all_config(&conn).unwrap();
        assert_eq!(cfg.get("is_onboarded").map(String::as_str), Some("false"));
        assert_eq!(cfg.get("business_tier").map(String::as_str), Some("lite"));
        assert_eq!(cfg.get("pbjt_rate").map(String::as_str), Some("10.0"));
        assert_eq!(cfg.get("pbjt_mode").map(String::as_str), Some("inclusive"));
        assert_eq!(cfg.get("gov_paired").map(String::as_str), Some("0"));

        drop(conn);
        let _ = fs::remove_dir_all(&tmp_dir);
    }
}
