# CHANGELOG — VELORA

## [1.0.8] — 2026-12-31
- Perbaikan **Cetak Struk** pada Android (menggunakan Android native `PrintManager` lewat `VeloraAndroidBridge` — mendukung printer thermal Bluetooth/Wi-Fi & PDF) dan Desktop (hidden iframe print).
- Perbaikan **Kirim WhatsApp** pada Android (`Intent.ACTION_VIEW` / Share Sheet) dan Desktop (command Rust `open_external_url`), ditambah input opsional nomor WA pelanggan & tombol Salin Struk.
- Penambahan pemindai kamera langsung pada modal **Scan / Input Barcode SKU** (`BarcodeScannerModal` — mendukung Barcode 1D via `BarcodeDetector` & QR SKU via `jsQR`) serta *safe-area* modal bawah.
- Perbaikan header POS mobile (tombol Light/Dark & Keluar di kanan atas, tab Kasir/Riwayat/QRIS + Shift sejajar 1 baris) dan perbaikan *wrapping* `Badge` / teks banner *Koneksi Server Pemda* agar tidak keluar ke kanan.

## [1.0.7] — 2026-12-31
- Penataan tombol aksi & footer modal bersampingan simetris dalam 1 baris di mobile (Dashboard, Produk, Buku Kas, Monitoring Kasir, dan Modal).
- Filter rentang waktu (`Hari Ini | 7 Hari | Bulan Ini`) dan tombol `Perbarui` digabung menjadi 1 baris penuh mepet kiri-kanan.
- Perbaikan bug kontras pada komponen `Card` agar kartu KPI gelap (`bg-velora-navy text-white`) tidak tertimpa latar putih.

## [1.0.6] — 2026-12-31
- Standar harga menu/produk kini **sudah termasuk PBJT (`inclusive`)** (termasuk migrasi otomatis V7 untuk database yang sudah terpasang).
- Perbaikan izin kamera Android (`android.permission.CAMERA` di `AndroidManifest.xml` + permintaan izin runtime di `MainActivity.kt`) agar fitur Scan QR langsung berjalan.
- Penambahan ikon otomatis sesuai nama menu & kategori (`ProductIconBadge`) di layar Kasir POS dan Manajemen Produk.
- Perbaikan tombol aksi & footer modal menjadi rata kiri-kanan penuh (`full-width`) dan simetris, serta penguncian `overflow-x: hidden` agar tampilan mobile tidak bergeser ke kanan.

## [1.0.5] — 2026-12-30
- Redesain antarmuka **VELORA (Owner Hub & Kasir POS)** ke gaya **minimalis modern bertema terang** (Cloud White `#F5F7FA`, permukaan Pure White `#FFFFFF`, sidebar Owner putih bersih dengan pill aktif `#E6F7F4`, radius `rounded-2xl` / `rounded-xl`, serta tanpa gradien berat).
- Penamaan seluruh file installer rilis kini menyertakan nomor versi (`VELORA-v1.0.5-...`).

## [1.0.4] — 2026-12-30
- Perbaikan tata letak mobile (kunci *viewport* anti-geser horizontal, *safe-area*, drawer & keranjang anti tumpang tindih, modal *scrollable*).
- Perbaikan kontras warna Light & Dark Mode pada tombol, badge, indikator status, dan dropdown.
- Penambahan pemindai QR (`QrScannerModal` — kamera langsung, unggah foto QR, dan manual) untuk koneksi Kasir → Owner Hub serta Owner Hub → Server Pemda.
- Penambahan fitur **Import Data Menu / Produk (CSV)** lengkap dengan tombol **Unduh Template CSV** ramah Excel/Google Sheets, pratinjau validasi, dan pembuatan kategori otomatis.

## [1.0.3] — 2026-12-30
- Optimasi ukuran installer Multi-OS secara signifikan (`VELORA-Android.apk` turun dari 717 MB menjadi ~8,1 MB Release APK terkompresi & bertanda tangan `apksigner`; Windows/macOS/Linux `.deb` ~2,7–3,6 MB).
- Penambahan `[profile.release]` (`opt-level = "z"`, `lto = true`, `strip = true`, `panic = "abort"`), kompresi NSIS LZMA, dan batas ringan memori/WAL SQLite.

## [1.0.2] — 2026-12-30
- Penambahan 5 mode kasir adaptif berbasis sektor PBJT (`fnb`, `retail_fast`, `hotel`, `entertainment`, `parking`).

## [1.0.1] — 2026-12-30
- Penambahan toggle Dark Mode & Light Mode pada VELORA App dan VELORA GOV Web.
- Perbaikan pipeline CI Android APK menggunakan preinstalled Android SDK/NDK.

## [1.0.0] — 2026-12-30

Rilis produksi pertama (**v1.0.0**) seluruh ekosistem **VELORA** mencakup Fase 1 hingga Fase 8:

### Fase 1 — Fondasi, UI Kit, Database Lokal & Onboarding
- Inisialisasi Tauri v2 (Rust) + React 18 + TypeScript strict + Tailwind CSS + Zustand + SQLite (`rusqlite` `bundled` + `WAL` mode).
- Design Tokens resmi VELORA (`#142B4A`, `#13B89A`, `#3977D5`, `#F5F7FA`, Manrope, Plus Jakarta Sans, `.tabular-nums-velora`).
- Skema database terpadu Lite & Pro + alur Onboarding (Owner Hub & Kasir Client dengan *Device-Type Enforcement*).

### Fase 2 — Local Hub Server & Pairing Perangkat
- Embedded Axum HTTP Server (`0.0.0.0:8420`) di perangkat Owner Hub dengan mDNS `_velora-hub._tcp.local.` (*graceful fallback*).
- QR Pairing 6 digit (berlaku 10 menit), bootstrap master data, dan fitur **Cabut Akses (Revoke)** (`401 DEVICE_REVOKED`).

### Fase 3 — VELORA POS, QRIS Engine & Sync Transaksi ke Hub
- Modul Rust murni **QRIS EMVCo Engine** (konversi QRIS Statis ke Dinamis dengan Tag `01=12`, Tag `54=nominal`, dan CRC16-CCITT Tag `63`).
- Smart Checkout, Login PIN Kasir, Buka/Tutup Shift & Kas Kecil, Hold/Open Bill, Split Bill, Multi-Metode Bayar, Struk Thermal 58mm/80mm & WhatsApp, Guardrail Void/Refund dengan PIN Owner, upload gambar QRIS (`jsqr`), dan sinkronisasi antrean ke Owner Hub.

### Fase 4 — Owner Manajemen Lite (MVP UMKM)
- Dashboard Ringkas (Bento-Grid KPI, pemisahan Omzet Bersih vs Dana Titipan PBJT, tren 7 hari, 5 produk terlaris, peringatan stok menipis).
- Manajemen Kategori, Produk & Stok Cepat, Buku Kas Harian Privat, Rekap Shift & Penjualan + Ekspor CSV, serta Akun Kasir Dasar.

### Fase 5 — Owner Manajemen Pro
- Feature Flag Guard `PRO_TIER_REQUIRED` di seluruh command Pro.
- Multi-Outlet + Outlet Switcher Konsolidasi, Bahan Baku & Resep (HPP & pemotongan stok bahan baku otomatis), Stock Opname, Supplier & Purchase Order (Tunai/Tempo), Laporan Laba Rugi (P&L) & Arus Kas, Utang & Piutang, dan Karyawan dengan Hak Akses Granular.

### Fase 6 — VELORA TAX & Selective Sync ke Server Pemda
- Tax Wallet PBJT, rekap & pencatatan Kode Billing / Status SPTPD (`pbjt_filings`), dan ekspor lampiran CSV.
- *Strict Payload Sanitizer* (0% kebocoran data privat Owner), Background Outbox Worker (interval 60 detik + dukungan `mock://`), dan **Panel Transparansi Privasi (Data Inspector)**.

### Fase 7 — VELORA GOV & VELORA INSIGHT (Server Utama Pemda)
- Backend Rust Axum + PostgreSQL (`velora-gov-server`) kompatibel 100% dengan Selective Sync Fase 6.
- Command Center Web (`velora-gov-web`) dengan RBAC JWT, analitik Recharts, registrasi Wajib Pajak + QR Token sekali tampil, Compliance Alerts, Master Tarif Perda, dan Immutable Audit Trail.

### Fase 8 — Audit Keamanan, Mobile Hub & Rilis Multi-OS v1.0.0
- Rate limiting (`/api/v1/auth/login`, `/api/v1/ingest/batch`), strict CORS, dan validasi rahasia produksi.
- Android Foreground Service (`HubForegroundService.kt`), manifest Mobile Hub Android & iOS, dan UX guardrail Mobile Hub.
- Konfigurasi installer Multi-OS (`v1.0.0`, `id.velora.app`), ikon Connected Nodes, GitHub Actions release pipeline, multi-stage Dockerfile & `docker-compose.prod.yml`, serta dokumentasi rilis lengkap.
