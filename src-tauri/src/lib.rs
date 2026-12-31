pub mod commands;
pub mod db;
pub mod hub_server;
pub mod qris;
pub mod sync_gov;

use db::{get_all_config, DbState};
use hub_server::HubManagerState;
use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let app_data_dir = app
                .path()
                .app_data_dir()
                .expect("Gagal mendapatkan direktori app_data_dir");

            std::fs::create_dir_all(&app_data_dir)
                .expect("Gagal membuat direktori data aplikasi VELORA");

            let db_path = app_data_dir.join("velora.db");
            let conn = db::init_db(&db_path).expect("Gagal menginisialisasi database SQLite VELORA");

            let should_auto_start_hub = get_all_config(&conn)
                .ok()
                .map(|cfg| {
                    cfg.get("device_role").map(String::as_str) == Some("owner_hub")
                        && cfg
                            .get("is_onboarded")
                            .map(|v| v == "true" || v == "1")
                            .unwrap_or(false)
                })
                .unwrap_or(false);

            let db_state = DbState::new(conn, db_path);
            let hub_manager = HubManagerState::new();

            if should_auto_start_hub {
                if let Err(e) = hub_manager.start(db_state.clone()) {
                    eprintln!("[VELORA Hub] Gagal auto-start saat startup: {}", e);
                }
            }

            // Nyalakan Background Outbox Worker (interval 60 detik, aktif hanya saat Owner Hub + gov_paired == 1)
            sync_gov::worker::start_gov_sync_background_worker(db_state.clone());

            app.manage(db_state);
            app.manage(hub_manager);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            // Fase 1
            commands::app::get_app_state,
            commands::app::complete_onboarding_owner,
            commands::app::complete_onboarding_cashier_init,
            commands::app::toggle_business_tier,
            commands::app::open_external_url,
            // Fase 2
            commands::hub::get_hub_status,
            commands::hub::restart_hub_server,
            commands::hub::generate_pairing_session,
            commands::hub::list_paired_devices,
            commands::hub::revoke_paired_device,
            commands::hub::discover_local_hubs,
            commands::hub::pair_with_hub,
            commands::hub::check_hub_connection,
            // Fase 3 (VELORA POS, QRIS & Sync)
            commands::pos::login_cashier_pin,
            commands::pos::verify_owner_pin,
            commands::pos::get_pos_catalog,
            commands::pos::seed_demo_pos_products,
            commands::pos::open_shift,
            commands::pos::record_shift_cash,
            commands::pos::get_shift_summary,
            commands::pos::close_shift,
            commands::pos::calculate_cart_totals,
            commands::pos::create_transaction,
            commands::pos::list_today_transactions,
            commands::pos::void_or_refund_transaction,
            commands::pos::save_held_order,
            commands::pos::list_held_orders,
            commands::pos::delete_held_order,
            commands::pos::get_qris_config,
            commands::pos::save_qris_config,
            commands::pos::build_qris_payment_string,
            commands::pos::sync_pending_queue_to_hub,
            // Add-On: 5 Mode Kasir Berbasis Sektor PBJT
            commands::pos_modes::update_outlet_pos_mode,
            commands::pos_modes::hotel_check_in,
            commands::pos_modes::hotel_add_extra,
            commands::pos_modes::hotel_list_active,
            commands::pos_modes::hotel_checkout_to_cart,
            commands::pos_modes::hotel_complete_checkout,
            commands::pos_modes::rental_start_session,
            commands::pos_modes::rental_list_active,
            commands::pos_modes::rental_stop_to_cart,
            commands::pos_modes::rental_complete_checkout,
            commands::pos_modes::parking_check_in,
            commands::pos_modes::parking_list_active,
            commands::pos_modes::parking_checkout,
            // Fase 4 (Owner Manajemen Lite)
            commands::owner_lite::get_lite_dashboard_summary,
            commands::owner_lite::list_categories,
            commands::owner_lite::create_category,
            commands::owner_lite::delete_category,
            commands::owner_lite::list_products,
            commands::owner_lite::upsert_product,
            commands::owner_lite::adjust_product_stock,
            commands::owner_lite::list_cashbook_entries,
            commands::owner_lite::create_cashbook_entry,
            commands::owner_lite::delete_cashbook_entry,
            commands::owner_lite::list_shifts_history,
            commands::owner_lite::list_sales_history,
            commands::owner_lite::export_lite_report_csv,
            commands::owner_lite::list_cashiers_lite,
            commands::owner_lite::upsert_cashier_lite,
            // Fase 5 (Owner Manajemen Pro)
            commands::owner_pro::list_outlets,
            commands::owner_pro::upsert_outlet,
            commands::owner_pro::toggle_outlet_active,
            commands::owner_pro::list_ingredients,
            commands::owner_pro::upsert_ingredient,
            commands::owner_pro::get_product_recipe,
            commands::owner_pro::save_product_recipe,
            commands::owner_pro::record_stock_opname,
            commands::owner_pro::list_suppliers,
            commands::owner_pro::upsert_supplier,
            commands::owner_pro::list_purchase_orders,
            commands::owner_pro::create_purchase_order,
            commands::owner_pro::receive_purchase_order,
            commands::owner_pro::get_profit_loss_report,
            commands::owner_pro::get_cashflow_report,
            commands::owner_pro::export_pro_financial_csv,
            commands::owner_pro::list_debts_receivables,
            commands::owner_pro::create_debt_receivable,
            commands::owner_pro::record_debt_payment,
            commands::owner_pro::list_staff_pro,
            commands::owner_pro::upsert_staff_pro,
            commands::owner_pro::get_staff_performance,
            // Fase 6 (VELORA TAX & Selective Sync ke Server Pemda)
            commands::tax_sync::get_tax_wallet_summary,
            commands::tax_sync::list_pbjt_filings,
            commands::tax_sync::upsert_pbjt_filing,
            commands::tax_sync::export_pbjt_report_csv,
            commands::tax_sync::get_gov_sync_status,
            commands::tax_sync::pair_with_gov_server,
            commands::tax_sync::unpair_gov_server,
            commands::tax_sync::trigger_manual_gov_sync,
            commands::tax_sync::list_sync_outbox_logs,
        ])
        .run(tauri::generate_context!())
        .expect("Error saat menjalankan aplikasi VELORA");
}
