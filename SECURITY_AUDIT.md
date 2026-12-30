# SECURITY AUDIT — VELORA v1.0.0

Dokumen ini merangkum hasil audit keamanan, privasi data (*Selective Sync*), kontrol akses (RBAC), dan *hardening* infrastruktur pada rilis produksi **VELORA v1.0.0**.

---

## 1. Audit Privasi Mutlak (*Selective Sync* Owner Hub $\rightarrow$ Server Pemda)

| Area Audit | Lokasi Kode | Status | Verifikasi |
| :--- | :--- | :--- | :--- |
| Strict Payload Sanitizer | `src-tauri/src/sync_gov/sanitizer.rs` | **LULUS** | Struct eksplisit `GovTransactionPayload` & `GovVoidPayload` hanya membaca kolom publik transaksi & PBJT. |
| Isolasi Tabel Privat Owner | `src-tauri/src/commands/owner_lite.rs`, `owner_pro.rs`, `tax_sync.rs` | **LULUS** | 0 penulisan ke `sync_outbox` dari `cashbook_entries`, `ingredients`, `product_recipes`, `suppliers`, `purchase_orders`, `debts_receivables`, dan laporan P&L. |
| Automated Privacy Tests | `cargo test` (`src-tauri`) | **LULUS** | Unit test `test_selective_sync_payload_sanitizer_excludes_all_private_fields` & `test_cashbook_entry_is_strictly_private_never_in_sync_outbox` membuktikan **0% kebocoran** field `cost_price`, `cashbook`, `profit`, `supplier`, `ingredient`, `recipe`, `debt`. |
| Transparansi Owner | `src/features/owner/pages/tax/GovServerSyncPage.tsx` | **LULUS** | *Data Inspector* menampilkan *raw JSON* aktual yang dikirim ke Server Pemda. |

---

## 2. Audit RBAC, Otorisasi PIN & Device-Type Enforcement

| Kontrol Keamanan | Lokasi Kode | Status | Detail Implementasi |
| :--- | :--- | :--- | :--- |
| Device-Type Enforcement (Release) | `src-tauri/src/commands/app.rs`, `hub_server/routes.rs`, `commands/hub.rs` | **LULUS** | *Dev bypass* untuk Kasir di Desktop dikunci dengan `cfg!(debug_assertions)` — **otomatis nonaktif** pada *release build* (`#[cfg(not(debug_assertions))]`). |
| Pro Tier Feature Flag Guard | `src-tauri/src/commands/owner_pro.rs` | **LULUS** | Seluruh 22 command Pro memanggil `ensure_pro_tier(&conn)?` di baris awal dan menolak dengan `PRO_TIER_REQUIRED` bila `business_tier != 'pro'`. Terverifikasi lewat `test_pro_tier_guard_rejects_lite_mode`. |
| Otorisasi PIN Owner di Rust | `src-tauri/src/commands/pos.rs`, `tax_sync.rs` | **LULUS** | `void_or_refund_transaction`, `save_qris_config`, dan `unpair_gov_server` memverifikasi hash SHA-256 salted PIN milik `role = 'owner'` langsung di backend Rust (tidak mengandalkan validasi UI). |
| Revoke Perangkat Kasir LAN | `src-tauri/src/hub_server/routes.rs` | **LULUS** | Middleware `require_device_auth` menolak token yang dicabut dengan HTTP `401` (`DEVICE_REVOKED`). Terverifikasi oleh integration test. |

---

## 3. Hardening Server Utama Pemda (`velora-gov-server`)

| Kontrol Hardening | Lokasi Kode | Status | Detail Implementasi |
| :--- | :--- | :--- | :--- |
| Rate Limiting | `velora-gov-server/src/rate_limit.rs`, `main.rs` | **DITERAPKAN** | Sliding-window rate limiter pada `/api/v1/auth/login` (10 req/menit) dan `/api/v1/ingest/batch` (120 req/menit) $\rightarrow$ HTTP `429 RATE_LIMITED`. |
| Enforcement Rahasia Produksi | `velora-gov-server/src/main.rs` | **DITERAPKAN** | `validate_production_secrets()` menolak *startup* di mode produksi (`APP_ENV=production` / release build) jika `DATABASE_URL` atau `JWT_SECRET` kosong, $< 32$ karakter, atau masih memakai nilai default. |
| Strict CORS Policy | `velora-gov-server/src/main.rs` | **DITERAPKAN** | Hanya mengizinkan origin resmi dari `CORS_ALLOWED_ORIGINS` di `.env` (tidak lagi menggunakan wildcard `Any`). |
| Anti SQL Injection | Seluruh `velora-gov-server/src/routes/*.rs` | **LULUS** | 100% query PostgreSQL menggunakan `sqlx` parameterized bindings (`$1`, `$2`, ...). |
| Password & Token Hashing | `velora-gov-server/src/auth.rs` | **LULUS** | Password operator menggunakan **Argon2id**, API Token Wajib Pajak disimpan sebagai **SHA-256** hash dan hanya ditampilkan sekali saat registrasi. |
| Container Hardening | `velora-gov-server/Dockerfile`, `velora-gov-web/nginx.conf` | **DITERAPKAN** | Runtime container menggunakan *non-root user* (`velora`), `HEALTHCHECK` aktif, serta header `X-Frame-Options`, `X-Content-Type-Options`, dan `Referrer-Policy` pada Nginx. |
