use crate::db::{get_all_config, insert_audit_log, set_config, DbState};
use crate::hub_server::routes::{BootstrapResponse, ErrorBody, HealthResponse, PairResponse};
use crate::hub_server::{HubManagerState, MDNS_SERVICE_TYPE};
use mdns_sd::{ServiceDaemon, ServiceEvent};
use rand::Rng;
use rusqlite::params;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::time::{Duration, Instant};
use tauri::State;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HubStatusDto {
    pub status: String,
    pub local_ip: String,
    pub port: u16,
    pub mdns_name: String,
    pub active_devices_count: i64,
    pub total_devices_count: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PairingSessionDto {
    pub ip: String,
    pub port: u16,
    pub code: String,
    pub outlet_id: String,
    pub outlet_name: String,
    pub business_name: String,
    pub expires_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PairedDeviceDto {
    pub id: String,
    pub outlet_id: String,
    pub outlet_name: String,
    pub device_name: String,
    pub device_os: String,
    pub last_seen_at: Option<String>,
    pub is_revoked: bool,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscoveredHubDto {
    pub name: String,
    pub ip: String,
    pub port: u16,
    pub business_name: String,
    pub mdns_fullname: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PairWithHubResultDto {
    pub device_id: String,
    pub device_name: String,
    pub business_name: String,
    pub outlet_id: String,
    pub outlet_name: String,
    pub hub_ip: String,
    pub hub_port: u16,
    pub synced_categories: usize,
    pub synced_products: usize,
    pub synced_users: usize,
    pub synced_qris_configs: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HubConnectionCheckDto {
    pub online: bool,
    pub hub_ip: String,
    pub hub_port: u16,
    pub business_name: Option<String>,
    pub hub_version: Option<String>,
    pub error: Option<String>,
}

fn generate_pairing_code() -> String {
    // Karakter tanpa O/0/I/1 agar mudah dibaca & diketik manual
    const CHARSET: &[u8] = b"ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let mut rng = rand::thread_rng();
    (0..6)
        .map(|_| {
            let idx = rng.gen_range(0..CHARSET.len());
            CHARSET[idx] as char
        })
        .collect()
}

fn detect_client_os() -> &'static str {
    if cfg!(target_os = "android") {
        "android"
    } else if cfg!(target_os = "ios") {
        "ios"
    } else {
        "dev_desktop"
    }
}

fn build_hub_status(db: &DbState, hub: &HubManagerState) -> Result<HubStatusDto, String> {
    let (is_running, local_ip, port, mdns_name) = hub.current_info();
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;

    let active_devices_count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM paired_devices WHERE is_revoked = 0",
            [],
            |r| r.get(0),
        )
        .unwrap_or(0);

    let total_devices_count: i64 = conn
        .query_row("SELECT COUNT(*) FROM paired_devices", [], |r| r.get(0))
        .unwrap_or(0);

    Ok(HubStatusDto {
        status: if is_running {
            "running".to_string()
        } else {
            "stopped".to_string()
        },
        local_ip,
        port,
        mdns_name,
        active_devices_count,
        total_devices_count,
    })
}

#[tauri::command]
pub fn get_hub_status(
    db: State<'_, DbState>,
    hub: State<'_, HubManagerState>,
) -> Result<HubStatusDto, String> {
    build_hub_status(&db, &hub)
}

#[tauri::command]
pub fn restart_hub_server(
    db: State<'_, DbState>,
    hub: State<'_, HubManagerState>,
) -> Result<HubStatusDto, String> {
    hub.restart(db.inner().clone())?;
    build_hub_status(&db, &hub)
}

#[tauri::command]
pub fn generate_pairing_session(
    db: State<'_, DbState>,
    hub: State<'_, HubManagerState>,
    outlet_id: Option<String>,
) -> Result<PairingSessionDto, String> {
    // Pastikan Hub server berjalan saat Owner membuat sesi pairing
    if !hub.is_running() {
        hub.start(db.inner().clone())?;
    }
    let (_, local_ip, port, _) = hub.current_info();

    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;

    let (resolved_outlet_id, outlet_name): (String, String) = match outlet_id
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        Some(oid) => conn
            .query_row(
                "SELECT id, name FROM outlets WHERE id = ?1",
                params![oid],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .map_err(|_| "Outlet tidak ditemukan.".to_string())?,
        None => conn
            .query_row(
                "SELECT id, name FROM outlets WHERE is_active = 1 ORDER BY created_at ASC LIMIT 1",
                [],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .map_err(|_| "Belum ada outlet aktif untuk pairing.".to_string())?,
    };

    let cfg = get_all_config(&conn).unwrap_or_default();
    let business_name = cfg.get("business_name").cloned().unwrap_or_default();

    let code = generate_pairing_code();
    let expires_at = (chrono::Utc::now() + chrono::Duration::minutes(10)).to_rfc3339();

    conn.execute(
        "INSERT OR REPLACE INTO pairing_codes (code, outlet_id, expires_at, is_used)
         VALUES (?1, ?2, ?3, 0)",
        params![code, resolved_outlet_id, expires_at],
    )
    .map_err(|e| format!("Gagal menyimpan kode pairing: {}", e))?;

    Ok(PairingSessionDto {
        ip: local_ip,
        port,
        code,
        outlet_id: resolved_outlet_id,
        outlet_name,
        business_name,
        expires_at,
    })
}

#[tauri::command]
pub fn list_paired_devices(db: State<'_, DbState>) -> Result<Vec<PairedDeviceDto>, String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;

    let mut stmt = conn
        .prepare(
            "SELECT pd.id, pd.outlet_id, COALESCE(o.name, 'Outlet'), pd.device_name, pd.device_os,
                    pd.last_seen_at, pd.is_revoked, pd.created_at
             FROM paired_devices pd
             LEFT JOIN outlets o ON o.id = pd.outlet_id
             ORDER BY pd.created_at DESC",
        )
        .map_err(|e| format!("Gagal query paired_devices: {}", e))?;

    let rows = stmt
        .query_map([], |r| {
            let is_revoked_int: i64 = r.get(6)?;
            Ok(PairedDeviceDto {
                id: r.get(0)?,
                outlet_id: r.get(1)?,
                outlet_name: r.get(2)?,
                device_name: r.get(3)?,
                device_os: r.get(4)?,
                last_seen_at: r.get(5)?,
                is_revoked: is_revoked_int != 0,
                created_at: r.get(7)?,
            })
        })
        .map_err(|e| format!("Gagal membaca paired_devices: {}", e))?;

    Ok(rows.filter_map(Result::ok).collect())
}

#[tauri::command]
pub fn revoke_paired_device(
    db: State<'_, DbState>,
    device_id: String,
) -> Result<Vec<PairedDeviceDto>, String> {
    let trimmed = device_id.trim();
    if trimmed.is_empty() {
        return Err("ID perangkat tidak valid.".to_string());
    }

    {
        let mut conn = db
            .conn
            .lock()
            .map_err(|_| "Gagal mengunci koneksi database".to_string())?;

        let device_name: String = conn
            .query_row(
                "SELECT device_name FROM paired_devices WHERE id = ?1",
                params![trimmed],
                |r| r.get(0),
            )
            .map_err(|_| "Perangkat tidak ditemukan.".to_string())?;

        let owner_id: Option<String> = conn
            .query_row(
                "SELECT id FROM users WHERE role = 'owner' ORDER BY created_at ASC LIMIT 1",
                [],
                |r| r.get(0),
            )
            .ok();

        let tx = conn
            .transaction()
            .map_err(|e| format!("Gagal memulai transaksi revoke: {}", e))?;

        tx.execute(
            "UPDATE paired_devices SET is_revoked = 1 WHERE id = ?1",
            params![trimmed],
        )
        .map_err(|e| format!("Gagal mencabut akses perangkat: {}", e))?;

        let details = serde_json::json!({
            "device_id": trimmed,
            "device_name": device_name
        })
        .to_string();
        insert_audit_log(&tx, owner_id.as_deref(), "DEVICE_REVOKED", &details)
            .map_err(|e| format!("Gagal mencatat audit log revoke: {}", e))?;

        tx.commit()
            .map_err(|e| format!("Gagal commit revoke perangkat: {}", e))?;
    }

    list_paired_devices(db)
}

#[tauri::command]
pub async fn discover_local_hubs() -> Result<Vec<DiscoveredHubDto>, String> {
    tokio::task::spawn_blocking(move || {
        let daemon = match ServiceDaemon::new() {
            Ok(d) => d,
            Err(_) => return Ok(Vec::new()),
        };

        let receiver = match daemon.browse(MDNS_SERVICE_TYPE) {
            Ok(r) => r,
            Err(_) => {
                let _ = daemon.shutdown();
                return Ok(Vec::new());
            }
        };

        let deadline = Instant::now() + Duration::from_secs(3);
        let mut found: HashMap<String, DiscoveredHubDto> = HashMap::new();

        while Instant::now() < deadline {
            let remaining = deadline.saturating_duration_since(Instant::now());
            let wait = remaining.min(Duration::from_millis(250));
            match receiver.recv_timeout(wait) {
                Ok(ServiceEvent::ServiceResolved(info)) => {
                    let ip_opt = info
                        .get_addresses_v4()
                        .into_iter()
                        .next()
                        .map(|ip| ip.to_string())
                        .or_else(|| {
                            info.get_addresses()
                                .iter()
                                .next()
                                .map(|ip| ip.to_string())
                        });

                    if let Some(ip) = ip_opt {
                        let port = info.get_port();
                        let business_name = info
                            .get_property_val_str("business_name")
                            .unwrap_or("VELORA Owner Hub")
                            .to_string();
                        let fullname = info.get_fullname().to_string();
                        let key = format!("{}:{}", ip, port);
                        found.insert(
                            key,
                            DiscoveredHubDto {
                                name: info
                                    .get_hostname()
                                    .trim_end_matches('.')
                                    .to_string(),
                                ip,
                                port,
                                business_name,
                                mdns_fullname: fullname,
                            },
                        );
                    }
                }
                Ok(_) => {}
                Err(_) => {}
            }
        }

        let _ = daemon.stop_browse(MDNS_SERVICE_TYPE);
        let _ = daemon.shutdown();

        Ok(found.into_values().collect())
    })
    .await
    .map_err(|e| format!("Gagal menjalankan discovery mDNS: {}", e))?
}

#[tauri::command]
pub async fn pair_with_hub(
    db: State<'_, DbState>,
    ip: String,
    port: u16,
    pairing_code: String,
    device_name: String,
) -> Result<PairWithHubResultDto, String> {
    let clean_ip = ip.trim().to_string();
    let clean_code = pairing_code.trim().to_uppercase();
    let clean_device_name = device_name.trim().to_string();

    if clean_ip.is_empty() {
        return Err("Alamat IP Owner Hub wajib diisi.".to_string());
    }
    if clean_code.len() != 6 {
        return Err("Kode pairing harus terdiri dari 6 karakter.".to_string());
    }
    if clean_device_name.is_empty() {
        return Err("Nama perangkat kasir wajib diisi.".to_string());
    }

    let client = reqwest::Client::builder()
        .no_proxy()
        .timeout(Duration::from_secs(8))
        .build()
        .map_err(|e| format!("Gagal membuat HTTP client: {}", e))?;

    let device_os = detect_client_os();
    let pair_url = format!("http://{}:{}/api/local/pair", clean_ip, port);

    let pair_http = client
        .post(&pair_url)
        .json(&serde_json::json!({
            "pairing_code": clean_code,
            "device_name": clean_device_name,
            "device_os": device_os,
            "allow_dev_desktop": cfg!(debug_assertions)
        }))
        .send()
        .await
        .map_err(|e| {
            format!(
                "Tidak dapat menghubungi Owner Hub di {}:{}. Pastikan berada di Wi-Fi/LAN yang sama ({})",
                clean_ip, port, e
            )
        })?;

    if !pair_http.status().is_success() {
        let status = pair_http.status();
        let err_msg = pair_http
            .json::<ErrorBody>()
            .await
            .map(|b| format!("{} ({})", b.message, b.error))
            .unwrap_or_else(|_| format!("Owner Hub menolak pairing (HTTP {}).", status));
        return Err(err_msg);
    }

    let pair_data: PairResponse = pair_http
        .json()
        .await
        .map_err(|e| format!("Format respons pairing tidak valid: {}", e))?;

    // Langsung tarik master data awal (bootstrap) menggunakan device_token
    let boot_url = format!("http://{}:{}/api/local/sync/bootstrap", clean_ip, port);
    let boot_http = client
        .get(&boot_url)
        .bearer_auth(&pair_data.device_token)
        .send()
        .await
        .map_err(|e| format!("Pairing berhasil, tetapi gagal sinkronisasi awal: {}", e))?;

    if !boot_http.status().is_success() {
        let status = boot_http.status();
        let err_msg = boot_http
            .json::<ErrorBody>()
            .await
            .map(|b| format!("{} ({})", b.message, b.error))
            .unwrap_or_else(|_| format!("Gagal bootstrap master data (HTTP {}).", status));
        return Err(err_msg);
    }

    let boot_data: BootstrapResponse = boot_http
        .json()
        .await
        .map_err(|e| format!("Format respons bootstrap tidak valid: {}", e))?;

    // Simpan konfigurasi pairing + seluruh master data ke SQLite lokal Kasir dalam 1 transaksi
    let mut conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci database lokal kasir".to_string())?;

    let tx = conn
        .transaction()
        .map_err(|e| format!("Gagal memulai transaksi simpan bootstrap: {}", e))?;

    let now = chrono::Utc::now().to_rfc3339();

    set_config(&tx, "hub_ip", &clean_ip).map_err(|e| e.to_string())?;
    set_config(&tx, "hub_port", &port.to_string()).map_err(|e| e.to_string())?;
    set_config(&tx, "device_id", &pair_data.device_id).map_err(|e| e.to_string())?;
    set_config(&tx, "device_token", &pair_data.device_token).map_err(|e| e.to_string())?;
    set_config(&tx, "device_name", &clean_device_name).map_err(|e| e.to_string())?;
    set_config(&tx, "business_name", &boot_data.business_name).map_err(|e| e.to_string())?;
    set_config(&tx, "pbjt_rate", &format!("{:.2}", boot_data.pbjt_rate))
        .map_err(|e| e.to_string())?;
    set_config(&tx, "pbjt_mode", &boot_data.pbjt_mode).map_err(|e| e.to_string())?;
    set_config(&tx, "paired_outlet_id", &boot_data.outlet.id).map_err(|e| e.to_string())?;
    set_config(&tx, "paired_outlet_name", &boot_data.outlet.name).map_err(|e| e.to_string())?;
    set_config(&tx, "pos_mode", &boot_data.outlet.pos_mode).map_err(|e| e.to_string())?;

    // Upsert Outlet
    tx.execute(
        "INSERT INTO outlets (id, name, address, phone, pos_mode, is_active, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, 1, ?6)
         ON CONFLICT(id) DO UPDATE SET
            name = excluded.name,
            address = excluded.address,
            phone = excluded.phone,
            pos_mode = excluded.pos_mode,
            is_active = 1",
        params![
            boot_data.outlet.id,
            boot_data.outlet.name,
            boot_data.outlet.address,
            boot_data.outlet.phone,
            boot_data.outlet.pos_mode,
            now
        ],
    )
    .map_err(|e| format!("Gagal menyimpan outlet lokal: {}", e))?;

    // Upsert Categories
    for cat in &boot_data.categories {
        tx.execute(
            "INSERT INTO categories (id, outlet_id, name, sort_order, is_active, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)
             ON CONFLICT(id) DO UPDATE SET
                name = excluded.name,
                sort_order = excluded.sort_order,
                is_active = excluded.is_active",
            params![
                cat.id,
                cat.outlet_id,
                cat.name,
                cat.sort_order,
                cat.is_active,
                cat.created_at
            ],
        )
        .map_err(|e| format!("Gagal menyimpan kategori lokal: {}", e))?;
    }

    // Upsert Products
    for prod in &boot_data.products {
        tx.execute(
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
                prod.id,
                prod.outlet_id,
                prod.category_id,
                prod.sku,
                prod.name,
                prod.price,
                prod.cost_price,
                prod.stock,
                prod.is_active,
                prod.updated_at
            ],
        )
        .map_err(|e| format!("Gagal menyimpan produk lokal: {}", e))?;
    }

    // Upsert Users (Kasir & Owner untuk verifikasi PIN lokal offline)
    for usr in &boot_data.users {
        tx.execute(
            "INSERT INTO users (id, outlet_id, name, role, pin_hash, permissions_json, is_active, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
             ON CONFLICT(id) DO UPDATE SET
                name = excluded.name,
                role = excluded.role,
                pin_hash = excluded.pin_hash,
                permissions_json = excluded.permissions_json,
                is_active = excluded.is_active",
            params![
                usr.id,
                usr.outlet_id,
                usr.name,
                usr.role,
                usr.pin_hash,
                usr.permissions_json,
                usr.is_active,
                usr.created_at
            ],
        )
        .map_err(|e| format!("Gagal menyimpan user lokal: {}", e))?;
    }

    // Upsert QRIS Configs
    for qris in &boot_data.qris_configs {
        tx.execute(
            "INSERT INTO qris_configs (id, outlet_id, mode, raw_emvco_payload, merchant_name, api_config_json, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
             ON CONFLICT(id) DO UPDATE SET
                mode = excluded.mode,
                raw_emvco_payload = excluded.raw_emvco_payload,
                merchant_name = excluded.merchant_name,
                api_config_json = excluded.api_config_json,
                updated_at = excluded.updated_at",
            params![
                qris.id,
                qris.outlet_id,
                qris.mode,
                qris.raw_emvco_payload,
                qris.merchant_name,
                qris.api_config_json,
                qris.updated_at
            ],
        )
        .map_err(|e| format!("Gagal menyimpan konfigurasi QRIS lokal: {}", e))?;
    }

    let details = serde_json::json!({
        "hub_ip": clean_ip,
        "hub_port": port,
        "device_id": pair_data.device_id,
        "outlet_id": boot_data.outlet.id
    })
    .to_string();
    let _ = insert_audit_log(&tx, None, "CASHIER_PAIRED_TO_HUB", &details);

    tx.commit()
        .map_err(|e| format!("Gagal commit data bootstrap kasir: {}", e))?;

    Ok(PairWithHubResultDto {
        device_id: pair_data.device_id,
        device_name: clean_device_name,
        business_name: boot_data.business_name,
        outlet_id: boot_data.outlet.id,
        outlet_name: boot_data.outlet.name,
        hub_ip: clean_ip,
        hub_port: port,
        synced_categories: boot_data.categories.len(),
        synced_products: boot_data.products.len(),
        synced_users: boot_data.users.len(),
        synced_qris_configs: boot_data.qris_configs.len(),
    })
}

#[tauri::command]
pub async fn check_hub_connection(db: State<'_, DbState>) -> Result<HubConnectionCheckDto, String> {
    let (hub_ip, hub_port) = {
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
        (ip, port)
    };

    if hub_ip.is_empty() {
        return Ok(HubConnectionCheckDto {
            online: false,
            hub_ip,
            hub_port,
            business_name: None,
            hub_version: None,
            error: Some("Belum terhubung ke Owner Hub.".to_string()),
        });
    }

    let client = reqwest::Client::builder()
        .no_proxy()
        .timeout(Duration::from_secs(3))
        .build()
        .map_err(|e| e.to_string())?;

    let url = format!("http://{}:{}/api/local/health", hub_ip, hub_port);
    match client.get(&url).send().await {
        Ok(resp) if resp.status().is_success() => match resp.json::<HealthResponse>().await {
            Ok(data) if data.status == "ok" => Ok(HubConnectionCheckDto {
                online: true,
                hub_ip,
                hub_port,
                business_name: Some(data.business_name),
                hub_version: Some(data.hub_version),
                error: None,
            }),
            _ => Ok(HubConnectionCheckDto {
                online: false,
                hub_ip,
                hub_port,
                business_name: None,
                hub_version: None,
                error: Some("Respons Owner Hub tidak valid.".to_string()),
            }),
        },
        Ok(resp) => Ok(HubConnectionCheckDto {
            online: false,
            hub_ip,
            hub_port,
            business_name: None,
            hub_version: None,
            error: Some(format!("Owner Hub merespons HTTP {}", resp.status())),
        }),
        Err(_) => Ok(HubConnectionCheckDto {
            online: false,
            hub_ip,
            hub_port,
            business_name: None,
            hub_version: None,
            error: Some("Owner Hub tidak terjangkau di jaringan lokal.".to_string()),
        }),
    }
}
