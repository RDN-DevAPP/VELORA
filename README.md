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

## Unduh Installer Langsung (GitHub Releases)

Tidak perlu build dari kode sumber jika hanya ingin langsung memasang aplikasi. Unduh installer resmi terbaru langsung dari halaman **GitHub Releases**:

👉 **[Unduh VELORA v1.0.0 di GitHub Releases](https://github.com/RDN-DevAPP/VELORA/releases/latest)**

| Platform | Format Installer | Peran yang Didukung |
| :--- | :--- | :--- |
| **Windows (x64)** | `.exe` (NSIS) / `.msi` | Owner Hub (Server Kasir + POS) |
| **macOS** | `.dmg` | Owner Hub (Server Kasir + POS) |
| **Linux** | `.deb` / `.AppImage` | Owner Hub (Server Kasir + POS) |
| **Android (Tablet & HP)** | `.apk` | **Kasir (Client)** & **Owner Hub Mobile** |

*(Installer dibangun & dipublikasikan otomatis oleh GitHub Actions saat rilis tag `v*` di-push.)*

---

## Arsitektur Koneksi (Offline-First & Fleksibel)

Aplikasi **VELORA** dirancang **tidak bergantung pada internet** agar kasir tetap lancar bertransaksi saat jaringan mati:

```
┌─────────────────────────┐        Wi-Fi / LAN Lokal        ┌─────────────────────────┐
│   KASIR CLIENT (POS)    │ ──────────────────────────────► │   OWNER HUB (Lokal)     │
│   Android / iOS Tablet  │  QR Pairing & Sync Offline-First│   Desktop / Mobile      │
└─────────────────────────┘                                 │   • SQLite WAL + POS    │
                                                            │   • Manajemen Lite & Pro│
                                                            │   • Buku Kas (Privat)   │
                                                            └───────────┬─────────────┘
                                                                        │ Selective Sync (Internet)
                                                                        │ HANYA Transaksi & PBJT
                                                                        ▼
                                                            ┌─────────────────────────┐
                                                            │  SERVER UTAMA PEMDA     │
                                                            │  VELORA GOV & INSIGHT   │
                                                            └─────────────────────────┘
```

### Pilihan Mode Koneksi Kasir & Owner:
1. **Mode Hub-and-Spoke (Rekomendasi Multi-Kasir):**
   - Perangkat **Kasir Client** terhubung ke **Owner Hub** melalui Wi-Fi / LAN lokal (atau IP/domain Owner Hub).
   - **Owner Hub** menyimpan seluruh data lokal dan secara berkala mengirim **hanya data transaksi & PBJT** (*Selective Sync*) ke **Server Utama Pemda** (jika ditautkan).
2. **Mode Langsung / Standalone (1 Perangkat):**
   - Satu perangkat **Owner Hub** dapat langsung membuka layar **VELORA POS** (`/pos`) untuk melayani kasir sekaligus terhubung langsung ke **Server Utama Pemda** (`/server-sync`) tanpa perlu perangkat perantara tambahan.

---

## Cara Install dari Source Code (Developer)

### Prasyarat
- **Git**, **Node.js v20+/v22+**, **Rust Toolchain** ([rustup.rs](https://rustup.rs/))
- **Windows:** Visual Studio Build Tools 2022 (*Desktop development with C++*)
- **Docker & Docker Compose v2** *(untuk menjalankan PostgreSQL & Server Pemda)*

### 1. Clone Repository
```bash
git clone https://github.com/RDN-DevAPP/VELORA.git
cd VELORA
```

### 2. Jalankan Aplikasi VELORA (Owner Hub & Kasir POS)
```bash
npm install
npm run tauri dev
```

### 3. Build Installer Lokal
```bash
# Desktop (Windows .exe/.msi, macOS .dmg, Linux .deb/.AppImage)
npm run tauri build

# Android (.apk)
npx tauri android init
npx tauri android build --apk
```

### 4. Jalankan Server Utama Pemda (`velora-gov-server` & `velora-gov-web`)

#### Produksi (1 Perintah via Docker Compose)
```bash
cp .env.prod.example .env
# Edit .env (isi POSTGRES_PASSWORD, JWT_SECRET, PUBLIC_BASE_URL, CORS_ALLOWED_ORIGINS)
docker compose -f docker-compose.prod.yml up -d --build
```

#### Development Lokal
```bash
# Terminal 1 — PostgreSQL & Backend API (:8080)
cd velora-gov-server
docker compose up -d
cp .env.example .env
cargo run

# Terminal 2 — Command Center Web (:5175)
cd velora-gov-web
npm install
npm run dev
```
Login default Super Admin di `http://localhost:5175`: **`admin@pemda.go.id`** / **`velora2026`**.

---

## Dokumentasi Lengkap
- [DEPLOYMENT_GUIDE.md](./DEPLOYMENT_GUIDE.md) — Panduan deployment server Pemda, backup PostgreSQL, build Multi-OS, dan SOP lapangan.
- [SECURITY_AUDIT.md](./SECURITY_AUDIT.md) — Audit keamanan, privasi *Selective Sync*, RBAC, dan hardening backend.
- [CHANGELOG.md](./CHANGELOG.md) — Catatan rilis lengkap Fase 1–8 (`v1.0.0`).
