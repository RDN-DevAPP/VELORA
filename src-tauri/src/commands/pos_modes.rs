use crate::commands::pos::{
    create_transaction_with_conn, CartItemInput, CreateTransactionPayload, TransactionReceiptDto,
};
use crate::db::{insert_audit_log, set_config, DbState};
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use tauri::State;

pub const VALID_POS_MODES: &[&str] = &["fnb", "retail_fast", "hotel", "entertainment", "parking"];

pub fn normalize_pos_mode(raw: &str) -> String {
    let cleaned = raw.trim().to_lowercase();
    if VALID_POS_MODES.contains(&cleaned.as_str()) {
        cleaned
    } else {
        "fnb".to_string()
    }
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

// ===== SHARED MODE SWITCHER (Owner Lite & Pro) =====

#[tauri::command]
pub fn update_outlet_pos_mode(
    db: State<'_, DbState>,
    outlet_id: Option<String>,
    pos_mode: String,
) -> Result<String, String> {
    let normalized = normalize_pos_mode(&pos_mode);
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;
    let oid = resolve_outlet_id(&conn, outlet_id.as_deref())?;

    conn.execute(
        "UPDATE outlets SET pos_mode = ?1 WHERE id = ?2",
        params![normalized, oid],
    )
    .map_err(|e| format!("Gagal memperbarui mode kasir outlet: {}", e))?;

    let _ = set_config(&conn, "pos_mode", &normalized);
    let _ = insert_audit_log(
        &conn,
        None,
        "UPDATE_OUTLET_POS_MODE",
        &serde_json::json!({ "outlet_id": oid, "pos_mode": normalized }).to_string(),
    );

    Ok(normalized)
}

// ===== 1. MODE HOTEL (PBJT JASA PERHOTELAN) =====

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HotelExtraItemDto {
    pub id: String,
    pub name: String,
    pub qty: f64,
    pub unit_price: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HotelStayDto {
    pub id: String,
    pub outlet_id: String,
    pub room_number: String,
    pub guest_name: String,
    pub check_in_at: String,
    pub check_out_at: Option<String>,
    pub nights: i64,
    pub rate_per_night: f64,
    pub deposit_amount: f64,
    pub extras: Vec<HotelExtraItemDto>,
    pub status: String,
    pub transaction_id: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HotelCheckInPayload {
    pub outlet_id: Option<String>,
    pub room_number: String,
    pub guest_name: String,
    pub nights: i64,
    pub rate_per_night: f64,
    pub deposit_amount: Option<f64>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HotelAddExtraPayload {
    pub stay_id: String,
    pub name: String,
    pub qty: f64,
    pub unit_price: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SectorCartItemDto {
    pub product_name: String,
    pub qty: f64,
    pub unit_price: f64,
    pub note: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HotelCheckoutCartDto {
    pub stay_id: String,
    pub room_number: String,
    pub guest_name: String,
    pub deposit_amount: f64,
    pub items: Vec<SectorCartItemDto>,
}

fn parse_extras(raw: &str) -> Vec<HotelExtraItemDto> {
    serde_json::from_str(raw).unwrap_or_default()
}

#[tauri::command]
pub fn hotel_check_in(
    db: State<'_, DbState>,
    payload: HotelCheckInPayload,
) -> Result<HotelStayDto, String> {
    let room = payload.room_number.trim();
    let guest = payload.guest_name.trim();
    if room.is_empty() {
        return Err("Nomor kamar wajib diisi.".to_string());
    }
    if guest.is_empty() {
        return Err("Nama tamu wajib diisi.".to_string());
    }
    if payload.nights < 1 {
        return Err("Jumlah malam minimal 1.".to_string());
    }
    if payload.rate_per_night <= 0.0 {
        return Err("Tarif per malam harus lebih dari 0.".to_string());
    }

    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;
    let outlet_id = resolve_outlet_id(&conn, payload.outlet_id.as_deref())?;

    let occupied: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM hotel_stays WHERE outlet_id = ?1 AND room_number = ?2 AND status = 'checked_in'",
            params![outlet_id, room],
            |r| r.get(0),
        )
        .unwrap_or(0);
    if occupied > 0 {
        return Err(format!("Kamar {} sedang terisi.", room));
    }

    let id = uuid::Uuid::new_v4().to_string();
    let now = chrono::Utc::now().to_rfc3339();
    let deposit = payload.deposit_amount.unwrap_or(0.0).max(0.0);

    conn.execute(
        "INSERT INTO hotel_stays
         (id, outlet_id, room_number, guest_name, check_in_at, nights, rate_per_night, deposit_amount, extras_json, status)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, '[]', 'checked_in')",
        params![
            id,
            outlet_id,
            room,
            guest,
            now,
            payload.nights,
            payload.rate_per_night,
            deposit
        ],
    )
    .map_err(|e| format!("Gagal mencatat check-in kamar: {}", e))?;

    Ok(HotelStayDto {
        id,
        outlet_id,
        room_number: room.to_string(),
        guest_name: guest.to_string(),
        check_in_at: now,
        check_out_at: None,
        nights: payload.nights,
        rate_per_night: payload.rate_per_night,
        deposit_amount: deposit,
        extras: Vec::new(),
        status: "checked_in".to_string(),
        transaction_id: None,
    })
}

#[tauri::command]
pub fn hotel_add_extra(
    db: State<'_, DbState>,
    payload: HotelAddExtraPayload,
) -> Result<HotelStayDto, String> {
    let clean_name = payload.name.trim();
    if clean_name.is_empty() {
        return Err("Nama layanan extra wajib diisi.".to_string());
    }
    if payload.qty <= 0.0 || payload.unit_price <= 0.0 {
        return Err("Qty dan harga layanan extra harus lebih dari 0.".to_string());
    }

    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;

    let mut stay: HotelStayDto = conn
        .query_row(
            "SELECT id, outlet_id, room_number, guest_name, check_in_at, check_out_at, nights, rate_per_night, deposit_amount, extras_json, status, transaction_id
             FROM hotel_stays WHERE id = ?1",
            params![payload.stay_id],
            |r| {
                let raw_extras: String = r.get(9)?;
                Ok(HotelStayDto {
                    id: r.get(0)?,
                    outlet_id: r.get(1)?,
                    room_number: r.get(2)?,
                    guest_name: r.get(3)?,
                    check_in_at: r.get(4)?,
                    check_out_at: r.get(5)?,
                    nights: r.get(6)?,
                    rate_per_night: r.get(7)?,
                    deposit_amount: r.get(8)?,
                    extras: parse_extras(&raw_extras),
                    status: r.get(10)?,
                    transaction_id: r.get(11)?,
                })
            },
        )
        .map_err(|_| "Data menginap tidak ditemukan.".to_string())?;

    if stay.status != "checked_in" {
        return Err("Tamu sudah check-out.".to_string());
    }

    stay.extras.push(HotelExtraItemDto {
        id: uuid::Uuid::new_v4().to_string(),
        name: clean_name.to_string(),
        qty: payload.qty,
        unit_price: payload.unit_price,
    });

    let extras_json = serde_json::to_string(&stay.extras).unwrap_or_else(|_| "[]".to_string());
    conn.execute(
        "UPDATE hotel_stays SET extras_json = ?1 WHERE id = ?2",
        params![extras_json, stay.id],
    )
    .map_err(|e| format!("Gagal menambahkan extra service: {}", e))?;

    Ok(stay)
}

#[tauri::command]
pub fn hotel_list_active(
    db: State<'_, DbState>,
    outlet_id: Option<String>,
) -> Result<Vec<HotelStayDto>, String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;
    let oid = resolve_outlet_id(&conn, outlet_id.as_deref())?;

    let mut stmt = conn
        .prepare(
            "SELECT id, outlet_id, room_number, guest_name, check_in_at, check_out_at, nights, rate_per_night, deposit_amount, extras_json, status, transaction_id
             FROM hotel_stays
             WHERE outlet_id = ?1 AND status = 'checked_in'
             ORDER BY room_number ASC",
        )
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map(params![oid], |r| {
            let raw_extras: String = r.get(9)?;
            Ok(HotelStayDto {
                id: r.get(0)?,
                outlet_id: r.get(1)?,
                room_number: r.get(2)?,
                guest_name: r.get(3)?,
                check_in_at: r.get(4)?,
                check_out_at: r.get(5)?,
                nights: r.get(6)?,
                rate_per_night: r.get(7)?,
                deposit_amount: r.get(8)?,
                extras: parse_extras(&raw_extras),
                status: r.get(10)?,
                transaction_id: r.get(11)?,
            })
        })
        .map_err(|e| e.to_string())?;

    Ok(rows.filter_map(Result::ok).collect())
}

#[tauri::command]
pub fn hotel_checkout_to_cart(
    db: State<'_, DbState>,
    stay_id: String,
) -> Result<HotelCheckoutCartDto, String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;

    let (room_number, guest_name, nights, rate_per_night, deposit_amount, extras_raw, status): (
        String,
        String,
        i64,
        f64,
        f64,
        String,
        String,
    ) = conn
        .query_row(
            "SELECT room_number, guest_name, nights, rate_per_night, deposit_amount, extras_json, status
             FROM hotel_stays WHERE id = ?1",
            params![stay_id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?, r.get(6)?)),
        )
        .map_err(|_| "Data menginap tidak ditemukan.".to_string())?;

    if status != "checked_in" {
        return Err("Kamar ini sudah di-checkout sebelumnya.".to_string());
    }

    let mut items = vec![SectorCartItemDto {
        product_name: format!("Sewa Kamar {} ({})", room_number, guest_name),
        qty: nights.max(1) as f64,
        unit_price: rate_per_night,
        note: Some(format!("{} malam", nights.max(1))),
    }];

    for ex in parse_extras(&extras_raw) {
        items.push(SectorCartItemDto {
            product_name: format!("Extra Kamar {}: {}", room_number, ex.name),
            qty: ex.qty,
            unit_price: ex.unit_price,
            note: None,
        });
    }

    Ok(HotelCheckoutCartDto {
        stay_id,
        room_number,
        guest_name,
        deposit_amount,
        items,
    })
}

#[tauri::command]
pub fn hotel_complete_checkout(
    db: State<'_, DbState>,
    stay_id: String,
    transaction_id: String,
) -> Result<(), String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;
    let now = chrono::Utc::now().to_rfc3339();
    conn.execute(
        "UPDATE hotel_stays SET status = 'checked_out', check_out_at = ?1, transaction_id = ?2 WHERE id = ?3",
        params![now, transaction_id, stay_id],
    )
    .map_err(|e| format!("Gagal menyelesaikan checkout kamar: {}", e))?;
    Ok(())
}

// ===== 2. MODE ENTERTAINMENT / HIBURAN & SEWA (PBJT HIBURAN) =====

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RentalSessionDto {
    pub id: String,
    pub outlet_id: String,
    pub resource_name: String,
    pub customer_name: String,
    pub started_at: String,
    pub ended_at: Option<String>,
    pub hourly_rate: f64,
    pub status: String,
    pub transaction_id: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StartRentalPayload {
    pub outlet_id: Option<String>,
    pub resource_name: String,
    pub customer_name: Option<String>,
    pub hourly_rate: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RentalCheckoutCartDto {
    pub session_id: String,
    pub resource_name: String,
    pub billed_hours: i64,
    pub elapsed_minutes: i64,
    pub item: SectorCartItemDto,
}

#[tauri::command]
pub fn rental_start_session(
    db: State<'_, DbState>,
    payload: StartRentalPayload,
) -> Result<RentalSessionDto, String> {
    let resource = payload.resource_name.trim();
    if resource.is_empty() {
        return Err("Nama ruangan / meja / lapangan wajib diisi.".to_string());
    }
    if payload.hourly_rate <= 0.0 {
        return Err("Tarif per jam harus lebih dari 0.".to_string());
    }

    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;
    let outlet_id = resolve_outlet_id(&conn, payload.outlet_id.as_deref())?;

    let active_count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM rental_sessions WHERE outlet_id = ?1 AND resource_name = ?2 AND status = 'active'",
            params![outlet_id, resource],
            |r| r.get(0),
        )
        .unwrap_or(0);
    if active_count > 0 {
        return Err(format!("'{}' sedang memiliki sesi aktif.", resource));
    }

    let id = uuid::Uuid::new_v4().to_string();
    let now = chrono::Utc::now().to_rfc3339();
    let customer = payload.customer_name.unwrap_or_default().trim().to_string();

    conn.execute(
        "INSERT INTO rental_sessions (id, outlet_id, resource_name, customer_name, started_at, hourly_rate, status)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'active')",
        params![id, outlet_id, resource, customer, now, payload.hourly_rate],
    )
    .map_err(|e| format!("Gagal memulai sesi hiburan: {}", e))?;

    Ok(RentalSessionDto {
        id,
        outlet_id,
        resource_name: resource.to_string(),
        customer_name: customer,
        started_at: now,
        ended_at: None,
        hourly_rate: payload.hourly_rate,
        status: "active".to_string(),
        transaction_id: None,
    })
}

#[tauri::command]
pub fn rental_list_active(
    db: State<'_, DbState>,
    outlet_id: Option<String>,
) -> Result<Vec<RentalSessionDto>, String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;
    let oid = resolve_outlet_id(&conn, outlet_id.as_deref())?;

    let mut stmt = conn
        .prepare(
            "SELECT id, outlet_id, resource_name, customer_name, started_at, ended_at, hourly_rate, status, transaction_id
             FROM rental_sessions
             WHERE outlet_id = ?1 AND status = 'active'
             ORDER BY started_at ASC",
        )
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map(params![oid], |r| {
            Ok(RentalSessionDto {
                id: r.get(0)?,
                outlet_id: r.get(1)?,
                resource_name: r.get(2)?,
                customer_name: r.get(3)?,
                started_at: r.get(4)?,
                ended_at: r.get(5)?,
                hourly_rate: r.get(6)?,
                status: r.get(7)?,
                transaction_id: r.get(8)?,
            })
        })
        .map_err(|e| e.to_string())?;

    Ok(rows.filter_map(Result::ok).collect())
}

#[tauri::command]
pub fn rental_stop_to_cart(
    db: State<'_, DbState>,
    session_id: String,
) -> Result<RentalCheckoutCartDto, String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;

    let (resource_name, customer_name, started_at, hourly_rate, status): (
        String,
        String,
        String,
        f64,
        String,
    ) = conn
        .query_row(
            "SELECT resource_name, customer_name, started_at, hourly_rate, status
             FROM rental_sessions WHERE id = ?1",
            params![session_id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
        )
        .map_err(|_| "Sesi hiburan tidak ditemukan.".to_string())?;

    if status != "active" {
        return Err("Sesi ini sudah diselesaikan.".to_string());
    }

    let now = chrono::Utc::now();
    let started = chrono::DateTime::parse_from_rfc3339(&started_at)
        .map(|dt| dt.with_timezone(&chrono::Utc))
        .unwrap_or(now);
    let elapsed_secs = (now - started).num_seconds().max(60);
    let elapsed_minutes = (elapsed_secs + 59) / 60;
    let billed_hours = ((elapsed_minutes + 59) / 60).max(1);

    let note = if customer_name.is_empty() {
        Some(format!("{} menit ({} jam)", elapsed_minutes, billed_hours))
    } else {
        Some(format!("{} • {} menit", customer_name, elapsed_minutes))
    };

    Ok(RentalCheckoutCartDto {
        session_id,
        resource_name: resource_name.clone(),
        billed_hours,
        elapsed_minutes,
        item: SectorCartItemDto {
            product_name: format!("Sewa {}", resource_name),
            qty: billed_hours as f64,
            unit_price: hourly_rate,
            note,
        },
    })
}

#[tauri::command]
pub fn rental_complete_checkout(
    db: State<'_, DbState>,
    session_id: String,
    transaction_id: String,
) -> Result<(), String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;
    let now = chrono::Utc::now().to_rfc3339();
    conn.execute(
        "UPDATE rental_sessions SET status = 'completed', ended_at = ?1, transaction_id = ?2 WHERE id = ?3",
        params![now, transaction_id, session_id],
    )
    .map_err(|e| format!("Gagal menutup sesi hiburan: {}", e))?;
    Ok(())
}

// ===== 3. MODE PARKING (PBJT JASA PARKIR) =====

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ParkingTicketDto {
    pub id: String,
    pub outlet_id: String,
    pub ticket_no: String,
    pub plate_number: String,
    pub vehicle_type: String,
    pub entry_at: String,
    pub exit_at: Option<String>,
    pub pricing_mode: String,
    pub rate_amount: f64,
    pub status: String,
    pub transaction_id: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ParkingCheckInPayload {
    pub outlet_id: Option<String>,
    pub plate_number: String,
    pub vehicle_type: String, // "motor" | "mobil" | "bus_truk"
    pub pricing_mode: Option<String>, // "flat" | "hourly"
    pub rate_amount: Option<f64>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ParkingCheckoutPayload {
    pub ticket_id: String,
    pub shift_id: String,
    pub cashier_id: String,
    pub payment_method: String,
    pub cash_received: Option<f64>,
}

fn default_parking_rate(vehicle_type: &str) -> f64 {
    match vehicle_type {
        "motor" => 2000.0,
        "mobil" => 5000.0,
        "bus_truk" => 10000.0,
        _ => 3000.0,
    }
}

#[tauri::command]
pub fn parking_check_in(
    db: State<'_, DbState>,
    payload: ParkingCheckInPayload,
) -> Result<ParkingTicketDto, String> {
    let vehicle = payload.vehicle_type.trim().to_lowercase();
    if !matches!(vehicle.as_str(), "motor" | "mobil" | "bus_truk") {
        return Err("Jenis kendaraan harus 'motor', 'mobil', atau 'bus_truk'.".to_string());
    }

    let pricing = payload
        .pricing_mode
        .as_deref()
        .map(|s| s.trim().to_lowercase())
        .filter(|s| s == "flat" || s == "hourly")
        .unwrap_or_else(|| "hourly".to_string());

    let rate = payload
        .rate_amount
        .filter(|r| *r > 0.0)
        .unwrap_or_else(|| default_parking_rate(&vehicle));

    let plate = payload.plate_number.trim().to_uppercase();

    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;
    let outlet_id = resolve_outlet_id(&conn, payload.outlet_id.as_deref())?;

    let now = chrono::Utc::now();
    let now_str = now.to_rfc3339();
    let date_prefix = now.format("%Y%m%d").to_string();
    let count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM parking_tickets WHERE ticket_no LIKE ?1",
            params![format!("PKR-{}-%", date_prefix)],
            |r| r.get(0),
        )
        .unwrap_or(0);
    let ticket_no = format!("PKR-{}-{:04}", date_prefix, count + 1);
    let id = uuid::Uuid::new_v4().to_string();

    conn.execute(
        "INSERT INTO parking_tickets
         (id, outlet_id, ticket_no, plate_number, vehicle_type, entry_at, pricing_mode, rate_amount, status)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'parked')",
        params![id, outlet_id, ticket_no, plate, vehicle, now_str, pricing, rate],
    )
    .map_err(|e| format!("Gagal mencetak karcis parkir: {}", e))?;

    Ok(ParkingTicketDto {
        id,
        outlet_id,
        ticket_no,
        plate_number: plate,
        vehicle_type: vehicle,
        entry_at: now_str,
        exit_at: None,
        pricing_mode: pricing,
        rate_amount: rate,
        status: "parked".to_string(),
        transaction_id: None,
    })
}

#[tauri::command]
pub fn parking_list_active(
    db: State<'_, DbState>,
    outlet_id: Option<String>,
) -> Result<Vec<ParkingTicketDto>, String> {
    let conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;
    let oid = resolve_outlet_id(&conn, outlet_id.as_deref())?;

    let mut stmt = conn
        .prepare(
            "SELECT id, outlet_id, ticket_no, plate_number, vehicle_type, entry_at, exit_at, pricing_mode, rate_amount, status, transaction_id
             FROM parking_tickets
             WHERE outlet_id = ?1 AND status = 'parked'
             ORDER BY entry_at DESC",
        )
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map(params![oid], |r| {
            Ok(ParkingTicketDto {
                id: r.get(0)?,
                outlet_id: r.get(1)?,
                ticket_no: r.get(2)?,
                plate_number: r.get(3)?,
                vehicle_type: r.get(4)?,
                entry_at: r.get(5)?,
                exit_at: r.get(6)?,
                pricing_mode: r.get(7)?,
                rate_amount: r.get(8)?,
                status: r.get(9)?,
                transaction_id: r.get(10)?,
            })
        })
        .map_err(|e| e.to_string())?;

    Ok(rows.filter_map(Result::ok).collect())
}

#[tauri::command]
pub fn parking_checkout(
    db: State<'_, DbState>,
    payload: ParkingCheckoutPayload,
) -> Result<TransactionReceiptDto, String> {
    let mut conn = db
        .conn
        .lock()
        .map_err(|_| "Gagal mengunci koneksi database".to_string())?;

    let (outlet_id, ticket_no, plate_number, vehicle_type, entry_at, pricing_mode, rate_amount, status): (
        String,
        String,
        String,
        String,
        String,
        String,
        f64,
        String,
    ) = conn
        .query_row(
            "SELECT outlet_id, ticket_no, plate_number, vehicle_type, entry_at, pricing_mode, rate_amount, status
             FROM parking_tickets WHERE id = ?1",
            params![payload.ticket_id],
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
                ))
            },
        )
        .map_err(|_| "Karcis parkir tidak ditemukan.".to_string())?;

    if status != "parked" {
        return Err("Kendaraan pada karcis ini sudah keluar.".to_string());
    }

    let now = chrono::Utc::now();
    let entry_dt = chrono::DateTime::parse_from_rfc3339(&entry_at)
        .map(|dt| dt.with_timezone(&chrono::Utc))
        .unwrap_or(now);
    let elapsed_minutes = ((now - entry_dt).num_seconds().max(60) + 59) / 60;
    let billed_units: f64 = if pricing_mode == "flat" {
        1.0
    } else {
        (((elapsed_minutes + 59) / 60).max(1)) as f64
    };

    let vehicle_label = match vehicle_type.as_str() {
        "motor" => "Motor (R2)",
        "mobil" => "Mobil (R4)",
        "bus_truk" => "Bus / Truk",
        _ => "Kendaraan",
    };

    let item_name = if plate_number.is_empty() {
        format!("Parkir {} ({})", vehicle_label, ticket_no)
    } else {
        format!("Parkir {} — {}", vehicle_label, plate_number)
    };

    let note = if pricing_mode == "flat" {
        Some(format!("Tarif Flat • {}", ticket_no))
    } else {
        Some(format!("{} jam ({} mnt) • {}", billed_units as i64, elapsed_minutes, ticket_no))
    };

    let receipt = create_transaction_with_conn(
        &mut conn,
        CreateTransactionPayload {
            outlet_id: Some(outlet_id),
            shift_id: Some(payload.shift_id),
            cashier_id: payload.cashier_id,
            items: vec![CartItemInput {
                product_id: None,
                product_name: item_name,
                qty: billed_units,
                unit_price: rate_amount,
                note,
            }],
            discount_amount: 0.0,
            payment_method: payload.payment_method,
            cash_received: payload.cash_received,
            split_cash_amount: None,
            split_non_cash_amount: None,
        },
    )?;

    let exit_str = now.to_rfc3339();
    conn.execute(
        "UPDATE parking_tickets SET status = 'exited', exit_at = ?1, transaction_id = ?2 WHERE id = ?3",
        params![exit_str, receipt.id, payload.ticket_id],
    )
    .map_err(|e| format!("Gagal memperbarui status karcis parkir: {}", e))?;

    Ok(receipt)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::init_db;
    use std::fs;

    #[test]
    fn all_five_pos_modes_record_transactions_and_pbjt_outbox() {
        let tmp_dir = std::env::temp_dir().join(format!("velora_modes_{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&tmp_dir).unwrap();
        let db_path = tmp_dir.join("velora_modes_test.db");
        let mut conn = init_db(&db_path).unwrap();

        let now = chrono::Utc::now().to_rfc3339();
        conn.execute(
            "INSERT INTO outlets (id, name, address, phone, pos_mode, is_active, created_at)
             VALUES ('out-1', 'Outlet Uji', '', '', 'fnb', 1, ?1)",
            params![now],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO users (id, outlet_id, name, role, pin_hash, permissions_json, is_active, created_at)
             VALUES ('usr-1', 'out-1', 'Kasir Uji', 'cashier', 'hash', '{}', 1, ?1)",
            params![now],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO shifts (id, outlet_id, cashier_id, opened_at, opening_cash, expected_cash, status)
             VALUES ('shf-1', 'out-1', 'usr-1', ?1, 100000, 100000, 'open')",
            params![now],
        )
        .unwrap();
        set_config(&conn, "device_role", "owner_hub").unwrap();
        set_config(&conn, "pbjt_rate", "10.0").unwrap();
        set_config(&conn, "pbjt_mode", "exclusive").unwrap();

        let sample_cases = [
            ("fnb", "Nasi Goreng Spesial", 1.0, 35000.0, 3500.0),
            ("retail_fast", "Roti Cokelat Takeaway", 2.0, 15000.0, 3000.0),
            ("hotel", "Sewa Kamar 101 (Budi)", 2.0, 400000.0, 80000.0),
            ("entertainment", "Sewa Room VIP 1", 2.0, 100000.0, 20000.0),
            ("parking", "Parkir Mobil (R4) — DA 1234 AB", 1.0, 5000.0, 500.0),
        ];

        for (mode, label, qty, unit_price, expected_pbjt) in sample_cases {
            conn.execute(
                "UPDATE outlets SET pos_mode = ?1 WHERE id = 'out-1'",
                params![mode],
            )
            .unwrap();
            let receipt = create_transaction_with_conn(
                &mut conn,
                CreateTransactionPayload {
                    outlet_id: Some("out-1".to_string()),
                    shift_id: Some("shf-1".to_string()),
                    cashier_id: "usr-1".to_string(),
                    items: vec![CartItemInput {
                        product_id: None,
                        product_name: label.to_string(),
                        qty,
                        unit_price,
                        note: Some(format!("mode:{}", mode)),
                    }],
                    discount_amount: 0.0,
                    payment_method: "qris".to_string(),
                    cash_received: None,
                    split_cash_amount: None,
                    split_non_cash_amount: None,
                },
            )
            .unwrap();

            assert!(
                (receipt.pbjt_amount - expected_pbjt).abs() < 0.01,
                "Mode {} harus menghitung PBJT {} (dapat {})",
                mode,
                expected_pbjt,
                receipt.pbjt_amount
            );
        }

        let tx_count: i64 = conn
            .query_row("SELECT COUNT(*) FROM transactions", [], |r| r.get(0))
            .unwrap();
        let outbox_count: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM sync_outbox WHERE entity_type = 'transaction' AND status = 'pending'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(tx_count, 5);
        assert_eq!(outbox_count, 5);

        drop(conn);
        let _ = fs::remove_dir_all(&tmp_dir);
    }
}
