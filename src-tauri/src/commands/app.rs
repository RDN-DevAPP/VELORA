use crate::db::{get_all_config, insert_audit_log, set_config, DbState};
use crate::hub_server::HubManagerState;
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tauri::State;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppConfigDto {
    pub is_onboarded: bool,
    pub device_role: String,
    pub business_tier: String,
    pub business_name: String,
    pub npwpd: String,
    pub pbjt_rate: f64,
    pub pbjt_mode: String,
    pub gov_server_url: String,
    pub gov_paired: bool,
    pub hub_ip: String,
    pub hub_port: u16,
    pub device_id: String,
    pub device_name: String,
    pub pos_mode: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppStateResponse {
    pub config: AppConfigDto,
    pub is_onboarded: bool,
    pub device_role: String,
    pub business_tier: String,
    pub platform: String,
    pub is_dev_mode: bool,
    pub is_paired_with_hub: bool,
    pub outlet_name: Option<String>,
    pub owner_name: Option<String>,
    pub db_path: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OwnerOnboardingPayload {
    pub business_name: String,
    pub outlet_name: String,
    pub outlet_address: Option<String>,
    pub outlet_phone: Option<String>,
    pub npwpd: Option<String>,
    pub pbjt_rate: f64,
    pub pbjt_mode: Option<String>,
    pub owner_name: String,
    pub owner_pin: String,
    pub business_tier: String,
    pub pos_mode: Option<String>,
}

fn detect_platform() -> &'static str {
    if cfg!(any(target_os = "android", target_os = "ios")) {
        "mobile"
    } else {
        "desktop"
    }
}

fn is_dev_build() -> bool {
    cfg!(debug_assertions)
}

fn hash_pin(pin: &str) -> String {
    let salt = uuid::Uuid::new_v4().to_string();
    let mut hasher = Sha256::new();
    hasher.update(format!("{}:{}", salt, pin).as_bytes());
    let digest = hex::encode(hasher.finalize());
    format!("{}:{}", salt, digest)
}

fn build_app_state(conn: &Connection, db_path: &str) -> Result<AppStateResponse, String> {
    let cfg_map = get_all_config(conn).map_err(|e| format!("Gagal membaca konfigurasi: {}", e))?;

    let is_onboarded = cfg_map
        .get("is_onboarded")
        .map(|v| v == "true" || v == "1")
        .unwrap_or(false);
    let device_role = cfg_map.get("device_role").cloned().unwrap_or_default();
    let business_tier = cfg_map
        .get("business_tier")
        .cloned()
        .unwrap_or_else(|| "lite".to_string());
    let business_name = cfg_map.get("business_name").cloned().unwrap_or_default();
    let npwpd = cfg_map.get("npwpd").cloned().unwrap_or_default();
    let pbjt_rate = cfg_map
        .get("pbjt_rate")
        .and_then(|v| v.parse::<f64>().ok())
        .unwrap_or(10.0);
    let pbjt_mode = cfg_map
        .get("pbjt_mode")
        .cloned()
        .unwrap_or_else(|| "inclusive".to_string());
    let gov_server_url = cfg_map.get("gov_server_url").cloned().unwrap_or_default();
    let gov_paired = cfg_map
        .get("gov_paired")
        .map(|v| v == "1" || v == "true")
        .unwrap_or(false);
    let hub_ip = cfg_map.get("hub_ip").cloned().unwrap_or_default();
    let hub_port = cfg_map
        .get("hub_port")
        .and_then(|v| v.parse::<u16>().ok())
        .unwrap_or(8420);
    let device_id = cfg_map.get("device_id").cloned().unwrap_or_default();
    let device_token = cfg_map.get("device_token").cloned().unwrap_or_default();
    let device_name = cfg_map.get("device_name").cloned().unwrap_or_default();
    let is_paired_with_hub = !hub_ip.is_empty() && !device_token.is_empty();

    let outlet_name: Option<String> = conn
        .query_row(
            "SELECT name FROM outlets WHERE is_active = 1 ORDER BY created_at ASC LIMIT 1",
            [],
            |r| r.get(0),
        )
        .ok()
        .or_else(|| {
            cfg_map
                .get("paired_outlet_name")
                .cloned()
                .filter(|s| !s.is_empty())
        });

    let owner_name: Option<String> = conn
        .query_row(
            "SELECT name FROM users WHERE role = 'owner' AND is_active = 1 ORDER BY created_at ASC LIMIT 1",
            [],
            |r| r.get(0),
        )
        .ok();

    let outlet_pos_mode: String = conn
        .query_row(
            "SELECT COALESCE(pos_mode, 'fnb') FROM outlets WHERE is_active = 1 ORDER BY created_at ASC LIMIT 1",
            [],
            |r| r.get(0),
        )
        .ok()
        .or_else(|| cfg_map.get("pos_mode").cloned().filter(|s| !s.is_empty()))
        .unwrap_or_else(|| "fnb".to_string());

    let config = AppConfigDto {
        is_onboarded,
        device_role: device_role.clone(),
        business_tier: business_tier.clone(),
        business_name,
        npwpd,
        pbjt_rate,
        pbjt_mode,
        gov_server_url,
        gov_paired,
        hub_ip,
        hub_port,
        device_id,
        device_name,
        pos_mode: outlet_pos_mode,
    };

    Ok(AppStateResponse {
        config,
        is_onboarded,
        device_role,
        business_tier,
        platform: detect_platform().to_string(),
        is_dev_mode: is_dev_build(),
        is_paired_with_hub,
        outlet_name,
        owner_name,
        db_path: db_path.to_string(),
    })
}

#[tauri::command]
pub fn get_app_state(state: State<'_, DbState>) -> Result<AppStateResponse, String> {
    let conn = state
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;
    build_app_state(&conn, &state.db_path.to_string_lossy())
}

#[tauri::command]
pub fn complete_onboarding_owner(
    state: State<'_, DbState>,
    hub: State<'_, HubManagerState>,
    payload: OwnerOnboardingPayload,
) -> Result<AppStateResponse, String> {
    let business_name = payload.business_name.trim();
    let outlet_name = payload.outlet_name.trim();
    let owner_name = payload.owner_name.trim();
    let pin = payload.owner_pin.trim();
    let tier = payload.business_tier.trim().to_lowercase();

    if business_name.is_empty() {
        return Err("Nama usaha wajib diisi.".to_string());
    }
    if outlet_name.is_empty() {
        return Err("Nama outlet pertama wajib diisi.".to_string());
    }
    if owner_name.is_empty() {
        return Err("Nama Owner wajib diisi.".to_string());
    }
    if pin.len() != 6 || !pin.chars().all(|c| c.is_ascii_digit()) {
        return Err("PIN Owner harus terdiri dari tepat 6 digit angka.".to_string());
    }
    if tier != "lite" && tier != "pro" {
        return Err("Mode bisnis harus 'lite' atau 'pro'.".to_string());
    }
    if !(0.0..=100.0).contains(&payload.pbjt_rate) {
        return Err("Tarif PBJT harus berada di antara 0% hingga 100%.".to_string());
    }

    let pbjt_mode = payload
        .pbjt_mode
        .as_deref()
        .map(|s| s.trim().to_lowercase())
        .filter(|s| s == "exclusive" || s == "inclusive")
        .unwrap_or_else(|| "inclusive".to_string());

    let pos_mode = crate::commands::pos_modes::normalize_pos_mode(
        payload.pos_mode.as_deref().unwrap_or("fnb"),
    );
    let default_sector = match pos_mode.as_str() {
        "hotel" => "Perhotelan",
        "entertainment" => "Hiburan",
        "parking" => "Parkir",
        _ => "Makanan & Minuman",
    };

    let mut conn = state
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;

    let tx = conn
        .transaction()
        .map_err(|e| format!("Gagal memulai transaksi database: {}", e))?;

    let now = chrono::Utc::now().to_rfc3339();
    let outlet_id = uuid::Uuid::new_v4().to_string();
    let owner_id = uuid::Uuid::new_v4().to_string();
    let pin_hash = hash_pin(pin);

    let owner_permissions = serde_json::json!({
        "can_void": true,
        "can_refund": true,
        "max_discount_percent": 100,
        "can_manage_outlets": true,
        "can_view_private_cashbook": true,
        "can_manage_tax": true
    })
    .to_string();

    tx.execute(
        "INSERT INTO outlets (id, name, address, phone, pos_mode, is_active, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, 1, ?6)",
        params![
            outlet_id,
            outlet_name,
            payload.outlet_address.unwrap_or_default().trim(),
            payload.outlet_phone.unwrap_or_default().trim(),
            pos_mode,
            now
        ],
    )
    .map_err(|e| format!("Gagal menyimpan outlet pertama: {}", e))?;

    tx.execute(
        "INSERT INTO users (id, outlet_id, name, role, pin_hash, permissions_json, is_active, created_at)
         VALUES (?1, ?2, ?3, 'owner', ?4, ?5, 1, ?6)",
        params![owner_id, outlet_id, owner_name, pin_hash, owner_permissions, now],
    )
    .map_err(|e| format!("Gagal menyimpan akun Owner: {}", e))?;

    set_config(&tx, "is_onboarded", "true").map_err(|e| e.to_string())?;
    set_config(&tx, "device_role", "owner_hub").map_err(|e| e.to_string())?;
    set_config(&tx, "business_tier", &tier).map_err(|e| e.to_string())?;
    set_config(&tx, "business_name", business_name).map_err(|e| e.to_string())?;
    set_config(
        &tx,
        "npwpd",
        payload.npwpd.as_deref().unwrap_or("").trim(),
    )
    .map_err(|e| e.to_string())?;
    set_config(&tx, "pbjt_rate", &format!("{:.2}", payload.pbjt_rate))
        .map_err(|e| e.to_string())?;
    set_config(&tx, "pbjt_mode", &pbjt_mode).map_err(|e| e.to_string())?;
    set_config(&tx, "pos_mode", &pos_mode).map_err(|e| e.to_string())?;
    set_config(&tx, "pbjt_sector", default_sector).map_err(|e| e.to_string())?;

    let details = serde_json::json!({
        "business_name": business_name,
        "outlet_name": outlet_name,
        "business_tier": tier,
        "pbjt_rate": payload.pbjt_rate,
        "pbjt_mode": pbjt_mode,
        "device_role": "owner_hub"
    })
    .to_string();

    insert_audit_log(&tx, Some(&owner_id), "ONBOARDING_OWNER_COMPLETED", &details)
        .map_err(|e| format!("Gagal mencatat audit log: {}", e))?;

    tx.commit()
        .map_err(|e| format!("Gagal menyelesaikan transaksi onboarding: {}", e))?;

    let app_state_resp = build_app_state(&conn, &state.db_path.to_string_lossy())?;
    drop(conn);

    // Otomatis nyalakan Embedded Local Hub Server begitu Owner Hub selesai onboarding
    if let Err(e) = hub.start(state.inner().clone()) {
        eprintln!("[VELORA Hub] Peringatan auto-start setelah onboarding: {}", e);
    }

    Ok(app_state_resp)
}

#[tauri::command]
pub fn complete_onboarding_cashier_init(
    state: State<'_, DbState>,
    dev_bypass: Option<bool>,
) -> Result<AppStateResponse, String> {
    let platform = detect_platform();
    let allow_bypass = dev_bypass.unwrap_or(false) && is_dev_build();

    if platform != "mobile" && !allow_bypass {
        return Err(
            "Peran Kasir (Client) hanya diizinkan pada perangkat Mobile/Tablet. Gunakan perangkat mobile atau aktifkan simulasi mode DEV."
                .to_string(),
        );
    }

    let mut conn = state
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;

    let tx = conn
        .transaction()
        .map_err(|e| format!("Gagal memulai transaksi database: {}", e))?;

    set_config(&tx, "is_onboarded", "true").map_err(|e| e.to_string())?;
    set_config(&tx, "device_role", "cashier_client").map_err(|e| e.to_string())?;

    let details = serde_json::json!({
        "device_role": "cashier_client",
        "platform": platform,
        "dev_bypass": allow_bypass
    })
    .to_string();

    insert_audit_log(&tx, None, "ONBOARDING_CASHIER_INIT", &details)
        .map_err(|e| format!("Gagal mencatat audit log: {}", e))?;

    tx.commit()
        .map_err(|e| format!("Gagal menyelesaikan transaksi onboarding kasir: {}", e))?;

    build_app_state(&conn, &state.db_path.to_string_lossy())
}

#[tauri::command]
pub fn toggle_business_tier(
    state: State<'_, DbState>,
    tier: String,
) -> Result<AppStateResponse, String> {
    let normalized = tier.trim().to_lowercase();
    if normalized != "lite" && normalized != "pro" {
        return Err("Tier bisnis tidak valid. Pilih 'lite' atau 'pro'.".to_string());
    }

    let mut conn = state
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;

    let old_tier: String = conn
        .query_row(
            "SELECT value FROM app_config WHERE key = 'business_tier'",
            [],
            |r| r.get(0),
        )
        .unwrap_or_else(|_| "lite".to_string());

    let owner_id: Option<String> = conn
        .query_row(
            "SELECT id FROM users WHERE role = 'owner' ORDER BY created_at ASC LIMIT 1",
            [],
            |r| r.get(0),
        )
        .ok();

    let tx = conn
        .transaction()
        .map_err(|e| format!("Gagal memulai transaksi database: {}", e))?;

    set_config(&tx, "business_tier", &normalized).map_err(|e| e.to_string())?;

    let details = serde_json::json!({
        "from_tier": old_tier,
        "to_tier": normalized
    })
    .to_string();

    insert_audit_log(&tx, owner_id.as_deref(), "BUSINESS_TIER_CHANGED", &details)
        .map_err(|e| format!("Gagal mencatat audit log perubahan tier: {}", e))?;

    tx.commit()
        .map_err(|e| format!("Gagal menyimpan perubahan tier: {}", e))?;

    build_app_state(&conn, &state.db_path.to_string_lossy())
}

#[tauri::command]
pub fn open_external_url(url: String) -> Result<(), String> {
    let trimmed = url.trim();
    if !(trimmed.starts_with("https://") || trimmed.starts_with("http://")) {
        return Err("Hanya URL http:// atau https:// yang diizinkan.".to_string());
    }

    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("cmd")
            .args(["/C", "start", "", trimmed])
            .spawn()
            .map_err(|e| format!("Gagal membuka tautan: {}", e))?;
    }

    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(trimmed)
            .spawn()
            .map_err(|e| format!("Gagal membuka tautan: {}", e))?;
    }

    #[cfg(all(unix, not(target_os = "macos"), not(target_os = "android")))]
    {
        std::process::Command::new("xdg-open")
            .arg(trimmed)
            .spawn()
            .map_err(|e| format!("Gagal membuka tautan: {}", e))?;
    }

    Ok(())
}
