pub mod routes;

use crate::db::{get_all_config, DbState};
use mdns_sd::{ServiceDaemon, ServiceInfo};
use std::collections::HashMap;
use std::net::SocketAddr;
use std::sync::{Arc, Mutex};
use tokio::net::TcpListener;
use tokio::sync::oneshot;

pub const DEFAULT_HUB_PORT: u16 = 8420;
pub const MDNS_SERVICE_TYPE: &str = "_velora-hub._tcp.local.";

pub struct ActiveHubHandle {
    pub local_ip: String,
    pub port: u16,
    pub mdns_name: String,
    shutdown_tx: Option<oneshot::Sender<()>>,
    mdns_daemon: Option<ServiceDaemon>,
}

impl Drop for ActiveHubHandle {
    fn drop(&mut self) {
        if let Some(tx) = self.shutdown_tx.take() {
            let _ = tx.send(());
        }
        if let Some(daemon) = self.mdns_daemon.take() {
            let _ = daemon.shutdown();
        }
    }
}

#[derive(Clone)]
pub struct HubManagerState {
    inner: Arc<Mutex<Option<ActiveHubHandle>>>,
}

impl Default for HubManagerState {
    fn default() -> Self {
        Self::new()
    }
}

impl HubManagerState {
    pub fn new() -> Self {
        Self {
            inner: Arc::new(Mutex::new(None)),
        }
    }

    pub fn is_running(&self) -> bool {
        self.inner.lock().map(|g| g.is_some()).unwrap_or(false)
    }

    pub fn current_info(&self) -> (bool, String, u16, String) {
        if let Ok(guard) = self.inner.lock() {
            if let Some(ref handle) = *guard {
                return (
                    true,
                    handle.local_ip.clone(),
                    handle.port,
                    handle.mdns_name.clone(),
                );
            }
        }
        (false, detect_local_ip(), DEFAULT_HUB_PORT, String::new())
    }

    pub fn stop(&self) {
        if let Ok(mut guard) = self.inner.lock() {
            // Dropping ActiveHubHandle mengirim shutdown signal ke Axum & mDNS daemon
            *guard = None;
        }
    }

    /// Menyalakan embedded HTTP server di background thread Tokio (idempotent).
    pub fn start(&self, db: DbState) -> Result<(String, u16, String), String> {
        if let Ok(guard) = self.inner.lock() {
            if let Some(ref handle) = *guard {
                return Ok((
                    handle.local_ip.clone(),
                    handle.port,
                    handle.mdns_name.clone(),
                ));
            }
        }

        let local_ip = detect_local_ip();
        let business_name = {
            let conn = db.conn.lock().map_err(|_| "Gagal mengunci DB".to_string())?;
            let cfg = get_all_config(&conn).unwrap_or_default();
            cfg.get("business_name")
                .cloned()
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| "VELORA Hub".to_string())
        };

        // Bind socket sinkronus dulu agar port aktif langsung diketahui
        let std_listener = bind_preferred_port(DEFAULT_HUB_PORT)?;
        let bound_port = std_listener
            .local_addr()
            .map_err(|e| format!("Gagal membaca local_addr: {}", e))?
            .port();
        std_listener
            .set_nonblocking(true)
            .map_err(|e| format!("Gagal set_nonblocking: {}", e))?;

        let (shutdown_tx, shutdown_rx) = oneshot::channel::<()>();
        let router = routes::build_router(db);

        std::thread::Builder::new()
            .name("velora-hub-server".to_string())
            .spawn(move || {
                let rt = match tokio::runtime::Builder::new_multi_thread()
                    .worker_threads(2)
                    .enable_all()
                    .build()
                {
                    Ok(r) => r,
                    Err(e) => {
                        eprintln!("[VELORA Hub] Gagal membuat Tokio runtime: {}", e);
                        return;
                    }
                };

                rt.block_on(async move {
                    let listener = match TcpListener::from_std(std_listener) {
                        Ok(l) => l,
                        Err(e) => {
                            eprintln!("[VELORA Hub] Gagal konversi TcpListener: {}", e);
                            return;
                        }
                    };

                    let server = axum::serve(listener, router).with_graceful_shutdown(async {
                        let _ = shutdown_rx.await;
                    });

                    if let Err(e) = server.await {
                        eprintln!("[VELORA Hub] Server berhenti dengan error: {}", e);
                    }
                });
            })
            .map_err(|e| format!("Gagal spawn thread Hub server: {}", e))?;

        // Registrasi mDNS secara graceful (fallback aman bila OS/firewall memblokir multicast)
        let (mdns_daemon, mdns_name) = register_mdns_service(&local_ip, bound_port, &business_name);

        let handle = ActiveHubHandle {
            local_ip: local_ip.clone(),
            port: bound_port,
            mdns_name: mdns_name.clone(),
            shutdown_tx: Some(shutdown_tx),
            mdns_daemon,
        };

        if let Ok(mut guard) = self.inner.lock() {
            *guard = Some(handle);
        }

        Ok((local_ip, bound_port, mdns_name))
    }

    pub fn restart(&self, db: DbState) -> Result<(String, u16, String), String> {
        self.stop();
        // Beri jeda singkat agar port dilepas oleh OS
        std::thread::sleep(std::time::Duration::from_millis(120));
        self.start(db)
    }
}

pub fn detect_local_ip() -> String {
    local_ip_address::local_ip()
        .map(|ip| ip.to_string())
        .unwrap_or_else(|_| "127.0.0.1".to_string())
}

fn bind_preferred_port(preferred: u16) -> Result<std::net::TcpListener, String> {
    for port in preferred..=(preferred + 15) {
        let addr = SocketAddr::from(([0, 0, 0, 0], port));
        if let Ok(listener) = std::net::TcpListener::bind(addr) {
            return Ok(listener);
        }
    }
    let fallback = SocketAddr::from(([0, 0, 0, 0], 0));
    std::net::TcpListener::bind(fallback)
        .map_err(|e| format!("Gagal bind port Hub server lokal: {}", e))
}

fn register_mdns_service(
    local_ip: &str,
    port: u16,
    business_name: &str,
) -> (Option<ServiceDaemon>, String) {
    let instance_name = format!(
        "VELORA-{}",
        &uuid::Uuid::new_v4().to_string()[..6].to_uppercase()
    );
    let host_name = format!("{}.local.", instance_name.to_lowercase());

    let daemon = match ServiceDaemon::new() {
        Ok(d) => d,
        Err(e) => {
            eprintln!("[VELORA mDNS] Fallback IP manual (daemon error: {})", e);
            return (None, String::new());
        }
    };

    let mut properties = HashMap::new();
    properties.insert("business_name".to_string(), business_name.to_string());
    properties.insert("version".to_string(), routes::HUB_VERSION.to_string());

    let service_info = match ServiceInfo::new(
        MDNS_SERVICE_TYPE,
        &instance_name,
        &host_name,
        local_ip,
        port,
        Some(properties),
    ) {
        Ok(info) => info,
        Err(e) => {
            eprintln!("[VELORA mDNS] Fallback IP manual (ServiceInfo error: {})", e);
            let _ = daemon.shutdown();
            return (None, String::new());
        }
    };

    if let Err(e) = daemon.register(service_info) {
        eprintln!("[VELORA mDNS] Fallback IP manual (register error: {})", e);
        let _ = daemon.shutdown();
        return (None, String::new());
    }

    (Some(daemon), format!("{}.{}", instance_name, MDNS_SERVICE_TYPE))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::{init_db, set_config};
    use rusqlite::params;
    use std::fs;

    #[tokio::test]
    async fn test_hub_health_pair_bootstrap_and_revoke_flow() {
        let tmp_dir = std::env::temp_dir().join(format!("velora_hub_test_{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&tmp_dir).unwrap();
        let db_file = tmp_dir.join("velora_hub.db");

        let conn = init_db(&db_file).expect("init_db gagal");
        let now = chrono::Utc::now().to_rfc3339();
        let outlet_id = uuid::Uuid::new_v4().to_string();

        conn.execute(
            "INSERT INTO outlets (id, name, address, phone, is_active, created_at) VALUES (?1, 'Outlet Uji', 'Jl. Merdeka', '0812', 1, ?2)",
            params![outlet_id, now],
        )
        .unwrap();
        set_config(&conn, "business_name", "Kopi Velora").unwrap();
        set_config(&conn, "pbjt_rate", "10.0").unwrap();
        set_config(&conn, "pbjt_mode", "exclusive").unwrap();

        let expires = (chrono::Utc::now() + chrono::Duration::minutes(10)).to_rfc3339();
        conn.execute(
            "INSERT INTO pairing_codes (code, outlet_id, expires_at, is_used) VALUES ('ABC234', ?1, ?2, 0)",
            params![outlet_id, expires],
        )
        .unwrap();

        let db_state = DbState::new(conn, db_file);
        let hub_manager = HubManagerState::new();
        let (_ip, port, _mdns) = hub_manager.start(db_state.clone()).expect("Hub server harus menyala");
        assert_eq!(port, DEFAULT_HUB_PORT);

        // Beri jeda singkat agar thread Tokio mulai melayani
        tokio::time::sleep(std::time::Duration::from_millis(120)).await;

        let client = reqwest::Client::builder().no_proxy().build().unwrap();
        let base = format!("http://127.0.0.1:{}", port);

        // 1. Uji GET http://127.0.0.1:8420/api/local/health
        let health_res: routes::HealthResponse = client
            .get(format!("{}/api/local/health", base))
            .send()
            .await
            .unwrap()
            .json()
            .await
            .unwrap();
        assert_eq!(health_res.status, "ok");
        assert_eq!(health_res.business_name, "Kopi Velora");

        // 2. Uji POST /api/local/pair dengan OS android
        let pair_res: routes::PairResponse = client
            .post(format!("{}/api/local/pair", base))
            .json(&serde_json::json!({
                "pairing_code": "ABC234",
                "device_name": "Tablet Kasir 1",
                "device_os": "android"
            }))
            .send()
            .await
            .unwrap()
            .json()
            .await
            .unwrap();
        assert_eq!(pair_res.business_name, "Kopi Velora");
        assert!(!pair_res.device_token.is_empty());

        // 3. Uji GET /api/local/sync/bootstrap dengan Bearer token
        let boot_resp = client
            .get(format!("{}/api/local/sync/bootstrap", base))
            .bearer_auth(&pair_res.device_token)
            .send()
            .await
            .unwrap();
        assert_eq!(boot_resp.status(), 200);
        let boot_data: routes::BootstrapResponse = boot_resp.json().await.unwrap();
        assert_eq!(boot_data.outlet.name, "Outlet Uji");

        // 4. Revoke perangkat lalu pastikan 401 DEVICE_REVOKED
        {
            let c = db_state.conn.lock().unwrap();
            c.execute(
                "UPDATE paired_devices SET is_revoked = 1 WHERE id = ?1",
                params![pair_res.device_id],
            )
            .unwrap();
        }
        let revoked_resp = client
            .get(format!("{}/api/local/sync/bootstrap", base))
            .bearer_auth(&pair_res.device_token)
            .send()
            .await
            .unwrap();
        assert_eq!(revoked_resp.status(), 401);
        let err_body: routes::ErrorBody = revoked_resp.json().await.unwrap();
        assert_eq!(err_body.error, "DEVICE_REVOKED");

        hub_manager.stop();
        drop(db_state);
        let _ = fs::remove_dir_all(&tmp_dir);
    }
}
