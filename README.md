<p align="center">
  <img src="./public/velora-logo.png" alt="VELORA — Smart Transactions, Smarter Regions." width="340" />
</p>

<h3 align="center">Offline-First POS, Manajemen Bisnis (Lite &amp; Pro) &amp; Pemantauan PBJT Pemerintah Daerah</h3>

<p align="center">
  <img src="https://img.shields.io/badge/Version-1.0.0-13B89A?style=for-the-badge" alt="Version 1.0.0" />
  <img src="https://img.shields.io/badge/Tauri-v2-142B4A?style=for-the-badge" alt="Tauri v2" />
  <img src="https://img.shields.io/badge/Rust-Axum%20%2B%20SQLite%20%2B%20PostgreSQL-3977D5?style=for-the-badge" alt="Rust" />
  <img src="https://img.shields.io/badge/React-18%20%2B%20TypeScript-142B4A?style=for-the-badge" alt="React 18" />
</p>

---

## Ringkasan Ekosistem VELORA

**VELORA** adalah ekosistem transaksi **POS *offline-first***, manajemen bisnis (**Lite** untuk UMKM & **Pro** untuk multi-outlet/manufaktur ringan), serta pemantauan **PBJT (Pajak Barang dan Jasa Tertentu)** dengan arsitektur **3-Lapis Hub-and-Spoke**:

1. **VELORA POS (Kasir Client — Mobile/Tablet):** Smart Checkout, Shift & Kas Kecil, Open Bill, Split Bill, **QRIS Dinamis EMVCo offline** (CRC16-CCITT), cetak struk thermal 58mm/80mm & WhatsApp, Guardrail Void/Refund dengan PIN Owner, serta antrean sinkronisasi lokal.
2. **VELORA Owner Hub (Server Kasir Lokal — Desktop & Mobile):** Database SQLite lokal (`WAL` mode), Embedded Axum LAN Server (`:8420`) + mDNS auto-discovery, QR Pairing & Revoke kasir, Manajemen **Lite** & **Pro**, serta **VELORA TAX** (Tax Wallet PBJT & *Selective Sync* dengan **0% kebocoran data privat Owner**).
3. **VELORA GOV & INSIGHT (Server Utama Pemerintah Daerah):** Backend Rust Axum + PostgreSQL (`velora-gov-server`) dan Command Center Web (`velora-gov-web`) dengan RBAC JWT, analitik realisasi PBJT *real-time*, deteksi anomali kepatuhan, dan *Immutable Audit Trail*.

---

## Prasyarat Instalasi

Pastikan perangkat Anda sudah terpasang:
- **Git**
- **Node.js v20+ / v22+** (`npm`)
- **Rust Toolchain** (`rustc` & `cargo` — install via [rustup.rs](https://rustup.rs/))
- **Windows:** Visual Studio Build Tools 2022 (workload *Desktop development with C++*)
- **Docker & Docker Compose v2** *(opsional — diperlukan jika ingin menjalankan PostgreSQL / Server Pemda)*

---

## Cara Install & Menjalankan Langsung

### 1. Clone Repository
```bash
git clone https://github.com/RDN-DevAPP/VELORA.git
cd VELORA
```

### 2. Install & Jalankan Aplikasi VELORA (Owner Hub & Kasir POS)
```bash
# Install dependensi frontend
npm install

# Jalankan aplikasi desktop Tauri v2 (mode development)
npm run tauri dev
```

### 3. Build Installer Siap Pasang (Windows / macOS / Linux / Android)
```bash
# Build installer Desktop (.exe/.msi di Windows, .dmg di macOS, .deb/.AppImage di Linux)
npm run tauri build
```
> Hasil installer Windows berada di `src-tauri/target/release/bundle/nsis/` (`.exe`) dan `src-tauri/target/release/bundle/msi/` (`.msi`).

Untuk build **Android APK**:
```bash
npx tauri android init
npx tauri android build --apk
```

---

### 4. Install & Jalankan Server Utama Pemda (`velora-gov-server` & `velora-gov-web`)

#### Opsi A — Langsung 1 Perintah untuk Produksi (Docker Compose)
```bash
# 1. Salin dan sesuaikan variabel produksi (password DB, JWT_SECRET, domain)
cp .env.prod.example .env

# 2. Jalankan PostgreSQL + Backend API + Command Center Web (Nginx)
docker compose -f docker-compose.prod.yml up -d --build
```
Akses Command Center **VELORA GOV & INSIGHT** di `http://localhost` (atau domain Anda).

#### Opsi B — Mode Development Lokal
**Terminal 1 — PostgreSQL & Backend API (`velora-gov-server`):**
```bash
cd velora-gov-server
docker compose up -d
cp .env.example .env
cargo run
```
**Terminal 2 — Dashboard Web Pemda (`velora-gov-web`):**
```bash
cd velora-gov-web
npm install
npm run dev
```
Buka **`http://localhost:5175`** dan login dengan akun Super Admin default:
- **Email:** `admin@pemda.go.id`
- **Password:** `velora2026`

---

## Dokumentasi Lengkap
- [DEPLOYMENT_GUIDE.md](./DEPLOYMENT_GUIDE.md) — Panduan deployment server Pemda, backup otomatis PostgreSQL, build Multi-OS, dan SOP Onboarding lapangan.
- [SECURITY_AUDIT.md](./SECURITY_AUDIT.md) — Audit keamanan, privasi *Selective Sync*, RBAC, dan hardening backend.
- [CHANGELOG.md](./CHANGELOG.md) — Catatan rilis lengkap Fase 1–8 (`v1.0.0`).
