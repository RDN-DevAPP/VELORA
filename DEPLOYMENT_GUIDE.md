# DEPLOYMENT GUIDE — VELORA v1.0.0

Panduan lengkap instalasi produksi **Server Utama Pemerintah Daerah**, pembangunan installer **Multi-OS**, serta **SOP Onboarding Lapangan**.

---

## 1. Menjalankan Server Utama Pemerintah Daerah (Produksi)

### Prasyarat Server
- Linux VPS / Server Pemda (minimal 2 vCPU, 4 GB RAM, 40 GB SSD) dengan **Docker** dan **Docker Compose v2**.
- Domain resmi (misal `gov.velora.pemda.go.id`) diarahkan ke IP server (disarankan memasang TLS/HTTPS via Caddy, Traefik, atau Certbot di depan port 80).

### Langkah Deployment
1. Salin template konfigurasi produksi di root repository:
   ```bash
   cp .env.prod.example .env
   ```
2. Edit `.env` dan isi seluruh nilai wajib:
   - `POSTGRES_USER`, `POSTGRES_PASSWORD` (kuat, bukan default).
   - `JWT_SECRET` (minimal 32 karakter acak, generate dengan `openssl rand -hex 32`).
   - `PUBLIC_BASE_URL` & `CORS_ALLOWED_ORIGINS` (domain resmi `velora-gov-web`).
   - `INITIAL_ADMIN_EMAIL` & `INITIAL_ADMIN_PASSWORD`.
3. Bangun dan jalankan seluruh layanan (`postgres`, `velora-gov-server`, `velora-gov-web`):
   ```bash
   docker compose -f docker-compose.prod.yml up -d --build
   ```
4. Verifikasi kesehatan layanan:
   ```bash
   docker compose -f docker-compose.prod.yml ps
   curl http://localhost/healthz
   ```
5. Jadwalkan backup PostgreSQL harian via `crontab -e`:
   ```cron
   0 2 * * * cd /path/to/VELORA && sh ./scripts/backup-postgres.sh >> /var/log/velora-backup.log 2>&1
   ```

---

## 2. Membangun Installer Lokal Multi-OS (Tauri v2)

### A. Windows (`.exe` NSIS & `.msi`)
Pastikan Visual Studio Build Tools (C++ workload), Rust, dan Node.js 22 terpasang:
```powershell
npm ci
npm run tauri build
```
Hasil installer berada di:
- `src-tauri/target/release/bundle/nsis/VELORA_1.0.0_x64-setup.exe`
- `src-tauri/target/release/bundle/msi/VELORA_1.0.0_x64_en-US.msi`

### B. Android (`.apk` / `.aab`)
Pastikan Android SDK, Android NDK r26+, JDK 17, dan Rust Android targets terpasang:
```bash
npx tauri android init
npx tauri android build --apk
# atau untuk Google Play Store:
npx tauri android build --aab
```

### C. macOS & Linux (Otomatis via GitHub Actions)
Push tag versi `v1.0.0` untuk memicu pipeline `.github/workflows/release.yml` yang menjalankan `cargo test`, membangun installer Windows/macOS/Linux & Android APK, dan mengunggahnya ke GitHub Releases:
```bash
git tag v1.0.0
git push origin v1.0.0
```

---

## 3. SOP Onboarding Lapangan (Wajib Pajak & Bapenda)

1. **Setup Owner Hub (Perangkat Pemilik / Komputer Kasir Utama):**
   - Instal aplikasi **VELORA v1.0.0**, pilih peran **Owner Hub (Server Kasir)**.
   - Isi Nama Usaha, Nama Outlet Pertama, Tarif PBJT Perda (misal 10%), Nama Owner, PIN 6 digit, dan Mode Awal (**Lite** / **Pro**).
   - Pastikan indikator header menampilkan `Hub Aktif • 192.168.x.x:8420`.
   - Input katalog produk di **Produk & Stok Ringkas** dan buat akun kasir di **Monitoring Kasir & Perangkat**.
2. **Pairing Perangkat Kasir Client (Tablet/HP Android atau iOS):**
   - Sambungkan Tablet/HP Kasir ke jaringan Wi-Fi yang sama dengan Owner Hub.
   - Di Owner Hub, buka **Monitoring Kasir & Perangkat** $\rightarrow$ **Tambah Perangkat Kasir (QR Pairing)**.
   - Di Tablet Kasir, pilih peran **Kasir (Client)**, tekan **Cari Owner Hub Otomatis** atau pindai/masukkan Kode 6 digit $\rightarrow$ **Hubungkan & Sinkronkan**.
   - Login dengan PIN Kasir, buka shift dengan modal awal, dan mulai bertransaksi.
3. **Pairing ke Server Utama Pemda (Opsional / Program PBJT Bapenda):**
   - Petugas Bapenda login ke **VELORA GOV** (`/gov/merchants`) $\rightarrow$ **+ Daftarkan Wajib Pajak** $\rightarrow$ berikan **URL Server + API Token** kepada Owner.
   - Di aplikasi Owner Hub, buka **Koneksi Server Pemda** (`/server-sync`), masukkan URL Server, API Token, NPWPD, dan Sektor PBJT $\rightarrow$ klik **Hubungkan**.
   - Selective Sync berjalan otomatis setiap 60 detik (hanya mengirim transaksi & PBJT; data keuangan privat tetap 100% di perangkat Owner).
