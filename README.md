<p align="center">
  <img src="./public/velora-logo.png" alt="VELORA — Smart Transactions, Smarter Regions." width="340" />
</p>

<h3 align="center">Offline-First POS, Manajemen Bisnis (Lite &amp; Pro) &amp; Pemantauan PBJT Pemerintah Daerah</h3>

<p align="center">
  <img src="https://img.shields.io/badge/Version-1.0.5-13B89A?style=for-the-badge" alt="Version 1.0.5" />
  <img src="https://img.shields.io/badge/Security-SHA--256%20Signed-142B4A?style=for-the-badge" alt="SHA-256 Signed" />
  <img src="https://img.shields.io/badge/Tauri-v2-3977D5?style=for-the-badge" alt="Tauri v2" />
  <img src="https://img.shields.io/badge/Rust-Axum%20%2B%20SQLite%20%2B%20PostgreSQL-142B4A?style=for-the-badge" alt="Rust" />
</p>

---

## Unduh Installer 1-Klik Langsung dari GitHub

Klik tombol di bawah sesuai perangkat Anda — file installer akan **langsung terunduh dalam 1 klik** dari GitHub Releases terbaru (**v1.0.5**):

| Platform | Unduh Langsung (1-Klik) | Peran yang Didukung |
| :--- | :--- | :--- |
| **Windows (x64 .exe)** | [![Download Windows EXE](https://img.shields.io/badge/Download-VELORA--v1.0.5--Windows--Setup.exe-13B89A?style=for-the-badge&logo=windows)](https://github.com/RDN-DevAPP/VELORA/releases/download/v1.0.5/VELORA-v1.0.5-Windows-Setup.exe) | Owner Hub (Server Kasir + POS) |
| **Windows (x64 .msi)** | [![Download Windows MSI](https://img.shields.io/badge/Download-VELORA--v1.0.5--Windows.msi-142B4A?style=for-the-badge&logo=windows)](https://github.com/RDN-DevAPP/VELORA/releases/download/v1.0.5/VELORA-v1.0.5-Windows.msi) | Owner Hub (Server Kasir + POS) |
| **Android (.apk)** | [![Download Android APK](https://img.shields.io/badge/Download-VELORA--v1.0.5--Android.apk-13B89A?style=for-the-badge&logo=android)](https://github.com/RDN-DevAPP/VELORA/releases/download/v1.0.5/VELORA-v1.0.5-Android.apk) | **Kasir (Client)** & **Owner Hub Mobile** |
| **macOS (.dmg)** | [![Download macOS DMG](https://img.shields.io/badge/Download-VELORA--v1.0.5--macOS.dmg-3977D5?style=for-the-badge&logo=apple)](https://github.com/RDN-DevAPP/VELORA/releases/download/v1.0.5/VELORA-v1.0.5-macOS.dmg) | Owner Hub (Server Kasir + POS) |
| **Linux (.deb)** | [![Download Linux DEB](https://img.shields.io/badge/Download-VELORA--v1.0.5--Linux.deb-142B4A?style=for-the-badge&logo=ubuntu)](https://github.com/RDN-DevAPP/VELORA/releases/download/v1.0.5/VELORA-v1.0.5-Linux.deb) | Owner Hub (Server Kasir + POS) |
| **Linux (.AppImage)** | [![Download Linux AppImage](https://img.shields.io/badge/Download-VELORA--v1.0.5--Linux.AppImage-142B4A?style=for-the-badge&logo=linux)](https://github.com/RDN-DevAPP/VELORA/releases/download/v1.0.5/VELORA-v1.0.5-Linux.AppImage) | Owner Hub (Server Kasir + POS) |

> Lihat semua rilis & catatan versi: [GitHub Releases](https://github.com/RDN-DevAPP/VELORA/releases)

---

## Arsitektur Koneksi Offline-First & Enkripsi SHA-256

**VELORA** dirancang **100% *offline-first*** (kasir tidak membutuhkan koneksi internet untuk bertransaksi). Seluruh pertukaran data antar-lapisan dilindungi autentikasi token & **tanda tangan integritas payload SHA-256 (`X-Velora-Signature-SHA256`)**:

```
┌─────────────────────────┐   Offline-First + SHA-256    ┌─────────────────────────┐
│   KASIR CLIENT (POS)    │ ───────────────────────────► │   OWNER HUB (Lokal)     │
│   Android / iOS Tablet  │  Token Hash & Payload Sig    │   Desktop / Mobile      │
│   (Tanpa Internet)      │  SHA256(token:ts:payload)    │   • SQLite WAL + POS    │
└─────────────────────────┘                              │   • Manajemen Lite & Pro│
                                                         │   • Buku Kas (Privat)   │
                                                         └───────────┬─────────────┘
                                                                     │ Selective Sync + SHA-256
                                                                     │ X-Velora-Signature-SHA256
                                                                     │ (HANYA Transaksi & PBJT)
                                                                     ▼
                                                         ┌─────────────────────────┐
                                                         │  SERVER UTAMA PEMDA     │
                                                         │  VELORA GOV & INSIGHT   │
                                                         └─────────────────────────┘
```

### Pilihan Mode Koneksi:
1. **Mode Hub-and-Spoke (Multi-Kasir Tanpa Internet):**
   - Kasir bertransaksi secara lokal tanpa internet, lalu menyinkronkan ke **Owner Hub** dengan verifikasi **SHA-256** (`device_token_hash` + `X-Velora-Signature-SHA256`).
   - **Owner Hub** menyinkronkan **hanya data transaksi & PBJT** (*Selective Sync*) ke **Server Utama Pemda** dengan verifikasi **SHA-256** (`api_token_hash` + `X-Velora-Signature-SHA256`).
2. **Mode Langsung / Standalone (1 Perangkat):**
   - Satu perangkat **Owner Hub** dapat langsung membuka **VELORA POS** (`/pos`) untuk bertransaksi kasir dan langsung terhubung ke **Server Utama Pemda** (`/server-sync`) dengan proteksi **SHA-256** yang sama.

---

## Cara Install dari Source Code (Developer)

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

#### Produksi (Docker Compose)
```bash
cp .env.prod.example .env
# Edit .env (POSTGRES_PASSWORD, JWT_SECRET, PUBLIC_BASE_URL, CORS_ALLOWED_ORIGINS)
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
- [SECURITY_AUDIT.md](./SECURITY_AUDIT.md) — Audit keamanan, privasi *Selective Sync*, enkripsi SHA-256, RBAC, dan hardening backend.
- [CHANGELOG.md](./CHANGELOG.md) — Catatan rilis lengkap Fase 1–8 (`v1.0.0` – `v1.0.5`).
