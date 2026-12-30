-- Seed Data Awal VELORA GOV & INSIGHT (Development / Demo Pemda)
-- Region Default: Pemerintah Kabupaten Barito Kuala
INSERT INTO regions (id, name, code, target_pad_yearly)
VALUES (
    '11111111-1111-1111-1111-111111111111',
    'Pemerintah Kabupaten Barito Kuala',
    '6304',
    12000000000.00
)
ON CONFLICT (code) DO NOTHING;

-- 5 Sektor PBJT Standar (UU HKPD)
INSERT INTO pbjt_sectors (region_id, name, default_rate)
VALUES
    ('11111111-1111-1111-1111-111111111111', 'Makanan & Minuman', 10.00),
    ('11111111-1111-1111-1111-111111111111', 'Perhotelan', 10.00),
    ('11111111-1111-1111-1111-111111111111', 'Hiburan', 10.00),
    ('11111111-1111-1111-1111-111111111111', 'Parkir', 10.00),
    ('11111111-1111-1111-1111-111111111111', 'Tenaga Listrik', 10.00)
ON CONFLICT (region_id, name) DO NOTHING;

-- 3 Merchant Dummy (API Token SHA-256 placeholder — gunakan tombol "+ Daftarkan Wajib Pajak" untuk token baru)
-- Token demo untuk Kopi Nusantara: "vlr_demo_token_kopi_nusantara_2026"
INSERT INTO merchants (id, region_id, npwpd, business_name, owner_name, pbjt_sector, district, address, api_token_hash, status, last_sync_at)
VALUES
    (
        '22222222-2222-2222-2222-222222222201',
        '11111111-1111-1111-1111-111111111111',
        'P.1.0001001.01.01',
        'Kopi Nusantara Marabahan',
        'Hendra Wijaya',
        'Makanan & Minuman',
        'Marabahan',
        'Jl. Jend. Sudirman No. 18',
        'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
        'active',
        NOW() - INTERVAL '2 hours'
    ),
    (
        '22222222-2222-2222-2222-222222222202',
        '11111111-1111-1111-1111-111111111111',
        'P.1.0001002.02.01',
        'Hotel Barito Permai',
        'Siti Rahmah',
        'Perhotelan',
        'Alalak',
        'Jl. Trans Kalimantan KM 4',
        'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
        'active',
        NOW() - INTERVAL '4 days'
    ),
    (
        '22222222-2222-2222-2222-222222222203',
        '11111111-1111-1111-1111-111111111111',
        'P.1.0001003.01.03',
        'Warung Soto Banjar Barito',
        'Ahmad Fauzi',
        'Makanan & Minuman',
        'Mandastana',
        'Jl. Raya Mandastana No. 7',
        'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
        'active',
        NULL
    )
ON CONFLICT (npwpd) DO NOTHING;

-- Catatan: Akun Super Admin default (admin@pemda.go.id / velora2026) otomatis di-seed dengan Argon2 hash
-- saat velora-gov-server pertama kali dijalankan apabila tabel gov_users masih kosong.
