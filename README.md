# VELORA — *Smart Transactions, Smarter Regions.*

**VELORA v1.0.0** adalah ekosistem transaksi **POS offline-first**, **Manajemen Bisnis (Lite & Pro)**, dan **Pemantauan PBJT Pemerintah Daerah** berarsitektur **3-Lapis Hub-and-Spoke**.

---

## Arsitektur 3-Lapis VELORA

1. **Lapisan 1 — Terminal Kasir Client (*Spoke*, Mobile/Tablet Tauri v2):**
   - Smart Checkout cepat, manajemen Shift & Kas Kecil, Open Bill, Split Bill, QRIS Dinamis EMVCo offline (injeksi Tag `01`, Tag `54`, dan CRC16-CCITT), cetak thermal 58mm/80mm, kirim struk WhatsApp, dan antrean sinkronisasi lokal (`client_sync_queue`).
2. **Lapisan 2 — Owner Hub (*Local Server*, Desktop & Mobile Tauri v2):**
   - Database SQLite lokal (`WAL` mode), Embedded Axum LAN Server (`0.0.0.0:8420`) + mDNS `_velora-hub._tcp.local.`, QR Pairing & Revoke perangkat kasir.
   - **Mode Bisnis Lite (UMKM):** Dashboard Ringkas, Produk & Stok, Buku Kas Harian Privat, Rekap Shift & Penjualan, Akun Kasir Dasar.
   - **Mode Bisnis Pro (Berkembang/Multi-Cabang):** Multi-Outlet + Outlet Switcher Konsolidasi, Bahan Baku & Resep (HPP otomatis), Stock Opname, Supplier & Purchase Order, Laporan Laba Rugi (P&L) & Arus Kas, Utang & Piutang, Karyawan & Akses Granular.
   - **VELORA TAX & Selective Sync:** Tax Wallet PBJT, pencatatan SPTPD & Kode Billing, dan *Outbox Worker* dengan **Strict Payload Sanitizer** (0% data privat Owner dikirim ke Pemda).
3. **Lapisan 3 — Server Utama Pemerintah Daerah (`velora-gov-server` + `velora-gov-web`):**
   - Backend Rust Axum + PostgreSQL (`sqlx`) dengan JWT + RBAC, deteksi anomali kepatuhan, *Immutable Audit Trail*, dan Command Center **VELORA GOV & INSIGHT** (Recharts + Ekspor CSV).

---

## Instalasi Cepat (Development)

### 1. Aplikasi Client & Owner Hub (Tauri v2)
```powershell
npm install
npm run tauri dev
```

### 2. Server Utama Pemerintah Daerah (`velora-gov-server` & `velora-gov-web`)
```powershell
cd velora-gov-server
docker compose up -d
copy .env.example .env
cargo run
```
Di terminal terpisah:
```powershell
cd velora-gov-web
npm install
npm run dev
```

Untuk panduan rilis produksi, Docker Compose produksi, build installer Multi-OS, dan SOP lapangan, lihat [DEPLOYMENT_GUIDE.md](./DEPLOYMENT_GUIDE.md) dan [SECURITY_AUDIT.md](./SECURITY_AUDIT.md).
