use crate::db::get_all_config;
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};

/// Item transaksi tersanitasi — HANYA nama produk, qty, harga jual, subtotal.
/// DILARANG KERAS menyertakan cost_price (HPP), ingredients, atau margin.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GovTransactionItemPayload {
    pub product_name: String,
    pub qty: f64,
    pub unit_price: f64,
    pub subtotal: f64,
}

/// Payload transaksi tersanitasi untuk Selective Sync ke Server Pemda.
/// Hanya berisi data penjualan & PBJT, 0% data keuangan privat Owner.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GovTransactionPayload {
    pub idempotency_key: String,
    pub npwpd: String,
    pub outlet_id: String,
    pub outlet_name: String,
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
    pub items: Vec<GovTransactionItemPayload>,
}

/// Payload void/refund tersanitasi untuk transparansi koreksi PBJT ke Server Pemda.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GovVoidPayload {
    pub idempotency_key: String,
    pub npwpd: String,
    pub outlet_id: String,
    pub transaction_id: String,
    pub receipt_no: String,
    pub action: String, // "void" | "refund"
    pub reason: String,
    pub timestamp: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "entity_type", content = "data")]
pub enum GovBatchEvent {
    #[serde(rename = "transaction")]
    Transaction(GovTransactionPayload),
    #[serde(rename = "void_log")]
    VoidLog(GovVoidPayload),
}

/// Membentuk payload transaksi tersanitasi langsung dari tabel transaksi (tanpa menyentuh tabel privat).
pub fn build_sanitized_transaction_payload(
    conn: &Connection,
    outbox_id: &str,
    transaction_id: &str,
) -> Result<GovTransactionPayload, String> {
    let cfg = get_all_config(conn).unwrap_or_default();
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

    let (
        outlet_id,
        outlet_name,
        receipt_no,
        created_at,
        subtotal,
        discount_amount,
        pbjt_amount,
        total_amount,
        payment_method,
        status,
    ): (String, String, String, String, f64, f64, f64, f64, String, String) = conn
        .query_row(
            "SELECT t.outlet_id, COALESCE(o.name, 'Outlet'), t.receipt_no, t.created_at,
                    t.subtotal, t.discount_amount, t.pbjt_amount, t.total_amount, t.payment_method, t.status
             FROM transactions t
             LEFT JOIN outlets o ON o.id = t.outlet_id
             WHERE t.id = ?1",
            params![transaction_id],
            |r| {
                Ok((
                    r.get(0)?,
                    r.get(1)?,
                    r.get(2)?,
                    r.get(3)?,
                    r.get(4)?,
                    r.get(5)?,
                    r.get(6)?,
                    r.get(7)?,
                    r.get(8)?,
                    r.get(9)?,
                ))
            },
        )
        .map_err(|_| format!("Transaksi {} tidak ditemukan untuk sanitasi.", transaction_id))?;

    let items: Vec<GovTransactionItemPayload> = conn
        .prepare(
            "SELECT product_name, qty, unit_price, subtotal
             FROM transaction_items WHERE transaction_id = ?1",
        )
        .and_then(|mut stmt| {
            let rows = stmt.query_map(params![transaction_id], |r| {
                Ok(GovTransactionItemPayload {
                    product_name: r.get(0)?,
                    qty: r.get(1)?,
                    unit_price: r.get(2)?,
                    subtotal: r.get(3)?,
                })
            })?;
            Ok(rows.filter_map(Result::ok).collect())
        })
        .unwrap_or_default();

    Ok(GovTransactionPayload {
        idempotency_key: format!("tx-{}", outbox_id),
        npwpd,
        outlet_id,
        outlet_name,
        pbjt_sector,
        receipt_no,
        created_at,
        subtotal,
        discount_amount,
        pbjt_rate,
        pbjt_amount,
        total_amount,
        payment_method,
        status,
        items,
    })
}

/// Membentuk payload void/refund tersanitasi.
pub fn build_sanitized_void_payload(
    conn: &Connection,
    outbox_id: &str,
    transaction_id: &str,
    raw_outbox_json: &str,
) -> Result<GovVoidPayload, String> {
    let cfg = get_all_config(conn).unwrap_or_default();
    let npwpd = cfg.get("npwpd").cloned().unwrap_or_default();

    let (outlet_id, receipt_no, tx_status): (String, String, String) = conn
        .query_row(
            "SELECT outlet_id, receipt_no, status FROM transactions WHERE id = ?1",
            params![transaction_id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .map_err(|_| format!("Transaksi void {} tidak ditemukan.", transaction_id))?;

    let raw_val = serde_json::from_str::<serde_json::Value>(raw_outbox_json).unwrap_or_default();
    let action = raw_val
        .get("status")
        .or_else(|| raw_val.get("action"))
        .and_then(|v| v.as_str())
        .unwrap_or(&tx_status)
        .to_string();
    let reason = raw_val
        .get("reason")
        .and_then(|v| v.as_str())
        .unwrap_or("Koreksi transaksi")
        .to_string();
    let timestamp = raw_val
        .get("created_at")
        .or_else(|| raw_val.get("timestamp"))
        .and_then(|v| v.as_str())
        .map(String::from)
        .unwrap_or_else(|| chrono::Utc::now().to_rfc3339());

    Ok(GovVoidPayload {
        idempotency_key: format!("void-{}", outbox_id),
        npwpd,
        outlet_id,
        transaction_id: transaction_id.to_string(),
        receipt_no,
        action,
        reason,
        timestamp,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_selective_sync_payload_sanitizer_excludes_all_private_fields() {
        let tx_payload = GovTransactionPayload {
            idempotency_key: "tx-001".to_string(),
            npwpd: "P.1.0001234.01.02".to_string(),
            outlet_id: "outlet-1".to_string(),
            outlet_name: "Outlet Pusat".to_string(),
            pbjt_sector: "Makanan & Minuman".to_string(),
            receipt_no: "VLR-20261230-0001".to_string(),
            created_at: "2026-12-30T10:00:00Z".to_string(),
            subtotal: 50000.0,
            discount_amount: 0.0,
            pbjt_rate: 10.0,
            pbjt_amount: 5000.0,
            total_amount: 55000.0,
            payment_method: "qris".to_string(),
            status: "paid".to_string(),
            items: vec![GovTransactionItemPayload {
                product_name: "Es Kopi Susu".to_string(),
                qty: 2.0,
                unit_price: 25000.0,
                subtotal: 50000.0,
            }],
        };

        let tx_json = serde_json::to_string(&tx_payload).expect("Serialisasi transaksi harus sukses");

        // Verifikasi field pajak wajib hadir
        assert!(tx_json.contains("\"npwpd\""));
        assert!(tx_json.contains("\"pbjt_amount\":5000.0"));
        assert!(tx_json.contains("\"receipt_no\":\"VLR-20261230-0001\""));

        // Verifikasi 0% kebocoran data privat Owner
        let forbidden_keys = [
            "cost_price",
            "cashbook",
            "profit",
            "supplier",
            "ingredient",
            "recipe",
            "debt",
            "purchase_order",
            "salary",
        ];
        for key in forbidden_keys {
            assert!(
                !tx_json.to_lowercase().contains(key),
                "PELANGGARAN PRIVASI: Payload Pemda mengandung kata terlarang '{}'!",
                key
            );
        }

        let void_payload = GovVoidPayload {
            idempotency_key: "void-001".to_string(),
            npwpd: "P.1.0001234.01.02".to_string(),
            outlet_id: "outlet-1".to_string(),
            transaction_id: "tx-id-1".to_string(),
            receipt_no: "VLR-20261230-0001".to_string(),
            action: "void".to_string(),
            reason: "Salah input".to_string(),
            timestamp: "2026-12-30T10:05:00Z".to_string(),
        };
        let void_json = serde_json::to_string(&void_payload).expect("Serialisasi void harus sukses");
        for key in forbidden_keys {
            assert!(
                !void_json.to_lowercase().contains(key),
                "PELANGGARAN PRIVASI: Payload Void Pemda mengandung '{}'!",
                key
            );
        }
    }
}
