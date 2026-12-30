use crate::db::{get_all_config, set_config, DbState};
use crate::sync_gov::sanitizer::{
    build_sanitized_transaction_payload, build_sanitized_void_payload, GovBatchEvent,
};
use rusqlite::params;
use serde::{Deserialize, Serialize};
use std::time::Duration;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GovSyncCycleResult {
    pub synced_count: usize,
    pub failed_count: usize,
    pub remaining_pending: i64,
    pub last_sync_at: Option<String>,
    pub message: String,
}

/// Menjalankan 1 siklus pengiriman batch Selective Sync Outbox (maks 50 item) ke Server Pemda.
/// Mendukung `mock://` URL untuk dry-run / pengujian penuh sebelum Server Pemda Fase 7 aktif.
pub async fn run_gov_sync_cycle(
    db: &DbState,
    include_max_retried_failed: bool,
) -> Result<GovSyncCycleResult, String> {
    let (gov_paired, server_url, api_token, npwpd, batch_rows): (
        bool,
        String,
        String,
        String,
        Vec<(String, String, String, String)>,
    ) = {
        let conn = db
            .conn
            .lock()
            .map_err(|_| "Gagal mengunci koneksi database".to_string())?;
        let cfg = get_all_config(&conn).unwrap_or_default();
        let paired = cfg
            .get("gov_paired")
            .map(|v| v == "1" || v == "true")
            .unwrap_or(false);
        let url = cfg.get("gov_server_url").cloned().unwrap_or_default();
        let token = cfg.get("gov_api_token").cloned().unwrap_or_default();
        let npwpd = cfg.get("npwpd").cloned().unwrap_or_default();

        if !paired || url.trim().is_empty() {
            return Ok(GovSyncCycleResult {
                synced_count: 0,
                failed_count: 0,
                remaining_pending: 0,
                last_sync_at: cfg.get("gov_last_sync_at").cloned().filter(|s| !s.is_empty()),
                message: "Server Pemda belum terhubung (Mode Lokal / Standalone).".to_string(),
            });
        }

        let sql = if include_max_retried_failed {
            "SELECT id, entity_type, entity_id, payload_json
             FROM sync_outbox
             WHERE status IN ('pending', 'failed')
             ORDER BY created_at ASC LIMIT 50"
        } else {
            "SELECT id, entity_type, entity_id, payload_json
             FROM sync_outbox
             WHERE status = 'pending' OR (status = 'failed' AND retry_count < 5)
             ORDER BY created_at ASC LIMIT 50"
        };

        let mut stmt = conn.prepare(sql).map_err(|e| e.to_string())?;
        let rows: Vec<(String, String, String, String)> = stmt
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))
            .map_err(|e| e.to_string())?
            .filter_map(Result::ok)
            .collect();

        (paired, url, token, npwpd, rows)
    };

    if !gov_paired || batch_rows.is_empty() {
        let remaining: i64 = db
            .conn
            .lock()
            .ok()
            .and_then(|c| {
                c.query_row(
                    "SELECT COUNT(*) FROM sync_outbox WHERE status IN ('pending', 'failed')",
                    [],
                    |r| r.get(0),
                )
                .ok()
            })
            .unwrap_or(0);
        return Ok(GovSyncCycleResult {
            synced_count: 0,
            failed_count: 0,
            remaining_pending: remaining,
            last_sync_at: None,
            message: "Tidak ada antrean transaksi/PBJT yang perlu disinkronkan.".to_string(),
        });
    }

    // Sanitasi ketat setiap baris melalui sanitizer.rs sebelum dikirim keluar
    let mut sanitized_events: Vec<(String, GovBatchEvent, String)> = Vec::new();
    {
        let conn = db
            .conn
            .lock()
            .map_err(|_| "Gagal mengunci koneksi database".to_string())?;

        for (outbox_id, entity_type, entity_id, raw_json) in &batch_rows {
            let built: Result<GovBatchEvent, String> = match entity_type.as_str() {
                "transaction" => build_sanitized_transaction_payload(&conn, outbox_id, entity_id)
                    .map(GovBatchEvent::Transaction),
                "void_log" => build_sanitized_void_payload(&conn, outbox_id, entity_id, raw_json)
                    .map(GovBatchEvent::VoidLog),
                _ => continue,
            };

            if let Ok(ev) = built {
                let clean_json = serde_json::to_string(&ev).unwrap_or_default();
                // Perbarui payload_json pada sync_outbox agar Data Inspector menampilkan JSON tersanitasi eksak
                let _ = conn.execute(
                    "UPDATE sync_outbox SET payload_json = ?1 WHERE id = ?2",
                    params![clean_json, outbox_id],
                );
                sanitized_events.push((outbox_id.clone(), ev, clean_json));
            }
        }
    }

    if sanitized_events.is_empty() {
        return Ok(GovSyncCycleResult {
            synced_count: 0,
            failed_count: 0,
            remaining_pending: 0,
            last_sync_at: None,
            message: "Tidak ada payload valid untuk dikirim.".to_string(),
        });
    }

    let is_mock_mode = server_url.trim().starts_with("mock://");
    let send_ok: Result<(), String> = if is_mock_mode {
        // Simulasi dry-run sukses untuk pengujian Fase 6 tanpa Server Pemda
        Ok(())
    } else {
        let client = reqwest::Client::builder()
            .timeout(Duration::from_secs(15))
            .build()
            .map_err(|e| format!("Gagal membuat HTTP client sync Pemda: {}", e))?;

        let endpoint = format!("{}/api/v1/ingest/batch", server_url.trim_end_matches('/'));
        let events_only: Vec<&GovBatchEvent> =
            sanitized_events.iter().map(|(_, ev, _)| ev).collect();

        let raw_body = serde_json::json!({
            "npwpd": npwpd,
            "events": events_only
        })
        .to_string();
        let ts = chrono::Utc::now().timestamp().to_string();
        let api_token_hash = crate::hub_server::routes::sha256_hex(&api_token);
        let sig = crate::hub_server::routes::sign_payload_sha256(&api_token_hash, &ts, &raw_body);

        match client
            .post(&endpoint)
            .bearer_auth(&api_token)
            .header("Content-Type", "application/json")
            .header("X-Velora-NPWPD", &npwpd)
            .header("X-Velora-Timestamp", &ts)
            .header("X-Velora-Signature-SHA256", &sig)
            .body(raw_body)
            .send()
            .await
        {
            Ok(resp) if resp.status().is_success() => Ok(()),
            Ok(resp) => Err(format!("Server Pemda merespons HTTP {}", resp.status())),
            Err(e) => Err(format!("Gagal menghubungi Server Pemda: {}", e)),
        }
    };

    let now = chrono::Utc::now().to_rfc3339();
    let count = sanitized_events.len();

    match send_ok {
        Ok(()) => {
            if let Ok(conn) = db.conn.lock() {
                for (outbox_id, _, _) in &sanitized_events {
                    let _ = conn.execute(
                        "UPDATE sync_outbox SET status = 'synced', synced_at = ?1 WHERE id = ?2",
                        params![now, outbox_id],
                    );
                }
                let _ = set_config(&conn, "gov_last_sync_at", &now);
            }

            let remaining: i64 = db
                .conn
                .lock()
                .ok()
                .and_then(|c| {
                    c.query_row(
                        "SELECT COUNT(*) FROM sync_outbox WHERE status IN ('pending', 'failed')",
                        [],
                        |r| r.get(0),
                    )
                    .ok()
                })
                .unwrap_or(0);

            Ok(GovSyncCycleResult {
                synced_count: count,
                failed_count: 0,
                remaining_pending: remaining,
                last_sync_at: Some(now),
                message: if is_mock_mode {
                    format!(
                        "[Mock Mode] {} event transaksi/PBJT tersanitasi berhasil disinkronkan.",
                        count
                    )
                } else {
                    format!("{} event transaksi/PBJT berhasil disinkronkan ke Server Pemda.", count)
                },
            })
        }
        Err(err_msg) => {
            if let Ok(conn) = db.conn.lock() {
                for (outbox_id, _, _) in &sanitized_events {
                    let _ = conn.execute(
                        "UPDATE sync_outbox
                         SET retry_count = retry_count + 1,
                             status = CASE WHEN retry_count + 1 >= 5 THEN 'failed' ELSE 'pending' END
                         WHERE id = ?1",
                        params![outbox_id],
                    );
                }
            }

            let remaining: i64 = db
                .conn
                .lock()
                .ok()
                .and_then(|c| {
                    c.query_row(
                        "SELECT COUNT(*) FROM sync_outbox WHERE status IN ('pending', 'failed')",
                        [],
                        |r| r.get(0),
                    )
                    .ok()
                })
                .unwrap_or(0);

            Ok(GovSyncCycleResult {
                synced_count: 0,
                failed_count: count,
                remaining_pending: remaining,
                last_sync_at: None,
                message: format!("Sinkronisasi tertunda (akan dicoba ulang): {}", err_msg),
            })
        }
    }
}

/// Menyalakan Background Outbox Worker (interval 60 detik) di thread Tokio terpisah untuk Owner Hub.
pub fn start_gov_sync_background_worker(db: DbState) {
    let _ = std::thread::Builder::new()
        .name("velora-gov-sync-worker".to_string())
        .spawn(move || {
            let rt = match tokio::runtime::Builder::new_current_thread()
                .enable_all()
                .build()
            {
                Ok(r) => r,
                Err(_) => return,
            };

            rt.block_on(async move {
                let mut ticker = tokio::time::interval(Duration::from_secs(60));
                // Lewati tick instan pertama agar startup ringan
                ticker.tick().await;
                loop {
                    ticker.tick().await;
                    let should_run = db
                        .conn
                        .lock()
                        .ok()
                        .and_then(|conn| get_all_config(&conn).ok())
                        .map(|cfg| {
                            cfg.get("device_role").map(String::as_str) == Some("owner_hub")
                                && cfg
                                    .get("gov_paired")
                                    .map(|v| v == "1" || v == "true")
                                    .unwrap_or(false)
                        })
                        .unwrap_or(false);

                    if should_run {
                        let _ = run_gov_sync_cycle(&db, false).await;
                    }
                }
            });
        });
}
