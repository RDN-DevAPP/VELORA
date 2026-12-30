pub const MIGRATION_V1_SQL: &str = r#"
-- 1. Konfigurasi Aplikasi (Key-Value)
CREATE TABLE IF NOT EXISTS app_config (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

-- 2. Outlet / Cabang Usaha
CREATE TABLE IF NOT EXISTS outlets (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    address TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL DEFAULT '',
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
);

-- 3. Pengguna (Owner & Kasir)
CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    outlet_id TEXT NOT NULL,
    name TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('owner', 'cashier')),
    pin_hash TEXT NOT NULL,
    permissions_json TEXT NOT NULL DEFAULT '{}',
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    FOREIGN KEY (outlet_id) REFERENCES outlets(id) ON DELETE RESTRICT
);

-- 4. Kategori & Produk
CREATE TABLE IF NOT EXISTS categories (
    id TEXT PRIMARY KEY,
    outlet_id TEXT NOT NULL,
    name TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    FOREIGN KEY (outlet_id) REFERENCES outlets(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS products (
    id TEXT PRIMARY KEY,
    outlet_id TEXT NOT NULL,
    category_id TEXT,
    sku TEXT NOT NULL DEFAULT '',
    name TEXT NOT NULL,
    price REAL NOT NULL DEFAULT 0,
    cost_price REAL NOT NULL DEFAULT 0,
    stock REAL NOT NULL DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (outlet_id) REFERENCES outlets(id) ON DELETE CASCADE,
    FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL
);

-- 5. Bahan Baku & Resep Produk (Manajemen Pro)
CREATE TABLE IF NOT EXISTS ingredients (
    id TEXT PRIMARY KEY,
    outlet_id TEXT NOT NULL,
    name TEXT NOT NULL,
    unit TEXT NOT NULL,
    stock REAL NOT NULL DEFAULT 0,
    cost_per_unit REAL NOT NULL DEFAULT 0,
    FOREIGN KEY (outlet_id) REFERENCES outlets(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS product_recipes (
    id TEXT PRIMARY KEY,
    product_id TEXT NOT NULL,
    ingredient_id TEXT NOT NULL,
    qty_used REAL NOT NULL DEFAULT 0,
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
    FOREIGN KEY (ingredient_id) REFERENCES ingredients(id) ON DELETE CASCADE
);

-- 6. Supplier & Purchase Orders (Manajemen Pro)
CREATE TABLE IF NOT EXISTS suppliers (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    phone TEXT NOT NULL DEFAULT '',
    address TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS purchase_orders (
    id TEXT PRIMARY KEY,
    outlet_id TEXT NOT NULL,
    supplier_id TEXT NOT NULL,
    total_amount REAL NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'draft',
    created_at TEXT NOT NULL,
    FOREIGN KEY (outlet_id) REFERENCES outlets(id) ON DELETE CASCADE,
    FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE RESTRICT
);

-- 7. Shift Kasir
CREATE TABLE IF NOT EXISTS shifts (
    id TEXT PRIMARY KEY,
    outlet_id TEXT NOT NULL,
    cashier_id TEXT NOT NULL,
    opened_at TEXT NOT NULL,
    closed_at TEXT,
    opening_cash REAL NOT NULL DEFAULT 0,
    expected_cash REAL NOT NULL DEFAULT 0,
    actual_cash REAL,
    status TEXT NOT NULL CHECK (status IN ('open', 'closed')),
    FOREIGN KEY (outlet_id) REFERENCES outlets(id) ON DELETE CASCADE,
    FOREIGN KEY (cashier_id) REFERENCES users(id) ON DELETE RESTRICT
);

-- 8. Transaksi & Item Transaksi
CREATE TABLE IF NOT EXISTS transactions (
    id TEXT PRIMARY KEY,
    outlet_id TEXT NOT NULL,
    shift_id TEXT,
    cashier_id TEXT NOT NULL,
    receipt_no TEXT NOT NULL,
    subtotal REAL NOT NULL DEFAULT 0,
    discount_amount REAL NOT NULL DEFAULT 0,
    pbjt_amount REAL NOT NULL DEFAULT 0,
    total_amount REAL NOT NULL DEFAULT 0,
    payment_method TEXT NOT NULL CHECK (payment_method IN ('cash', 'qris', 'transfer', 'split')),
    status TEXT NOT NULL CHECK (status IN ('paid', 'void', 'refund')),
    created_at TEXT NOT NULL,
    FOREIGN KEY (outlet_id) REFERENCES outlets(id) ON DELETE RESTRICT,
    FOREIGN KEY (shift_id) REFERENCES shifts(id) ON DELETE SET NULL,
    FOREIGN KEY (cashier_id) REFERENCES users(id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS transaction_items (
    id TEXT PRIMARY KEY,
    transaction_id TEXT NOT NULL,
    product_id TEXT,
    product_name TEXT NOT NULL,
    qty REAL NOT NULL DEFAULT 1,
    unit_price REAL NOT NULL DEFAULT 0,
    subtotal REAL NOT NULL DEFAULT 0,
    FOREIGN KEY (transaction_id) REFERENCES transactions(id) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL
);

-- 9. Konfigurasi QRIS
CREATE TABLE IF NOT EXISTS qris_configs (
    id TEXT PRIMARY KEY,
    outlet_id TEXT NOT NULL,
    mode TEXT NOT NULL CHECK (mode IN ('static', 'static_to_dynamic', 'api_dynamic')),
    raw_emvco_payload TEXT NOT NULL DEFAULT '',
    merchant_name TEXT NOT NULL DEFAULT '',
    api_config_json TEXT NOT NULL DEFAULT '{}',
    updated_at TEXT NOT NULL,
    FOREIGN KEY (outlet_id) REFERENCES outlets(id) ON DELETE CASCADE
);

-- 10. Keuangan Privat Owner (TIDAK PERNAH disinkronkan ke server Pemda)
CREATE TABLE IF NOT EXISTS cashbook_entries (
    id TEXT PRIMARY KEY,
    outlet_id TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('in', 'out')),
    category TEXT NOT NULL DEFAULT '',
    amount REAL NOT NULL DEFAULT 0,
    note TEXT NOT NULL DEFAULT '',
    ref_transaction_id TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY (outlet_id) REFERENCES outlets(id) ON DELETE CASCADE,
    FOREIGN KEY (ref_transaction_id) REFERENCES transactions(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS debts_receivables (
    id TEXT PRIMARY KEY,
    outlet_id TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('payable', 'receivable')),
    party_name TEXT NOT NULL,
    amount REAL NOT NULL DEFAULT 0,
    due_date TEXT,
    status TEXT NOT NULL CHECK (status IN ('unpaid', 'paid')),
    FOREIGN KEY (outlet_id) REFERENCES outlets(id) ON DELETE CASCADE
);

-- 11. Selective Sync Outbox (HANYA data transaksi & PBJT ke Server Pemda)
CREATE TABLE IF NOT EXISTS sync_outbox (
    id TEXT PRIMARY KEY,
    entity_type TEXT NOT NULL CHECK (entity_type IN ('transaction', 'void_log')),
    entity_id TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('pending', 'synced', 'failed')),
    retry_count INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    synced_at TEXT
);

-- 12. Audit Logs
CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    user_id TEXT,
    action TEXT NOT NULL,
    details_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL
);

-- Indeks untuk performa query
CREATE INDEX IF NOT EXISTS idx_users_outlet ON users(outlet_id);
CREATE INDEX IF NOT EXISTS idx_products_outlet ON products(outlet_id);
CREATE INDEX IF NOT EXISTS idx_transactions_outlet_created ON transactions(outlet_id, created_at);
CREATE INDEX IF NOT EXISTS idx_transaction_items_tx ON transaction_items(transaction_id);
CREATE INDEX IF NOT EXISTS idx_sync_outbox_status ON sync_outbox(status, created_at);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at);
"#;

pub const MIGRATION_V2_SQL: &str = r#"
-- 13. Perangkat Kasir Terhubung (Owner Hub — Fase 2)
CREATE TABLE IF NOT EXISTS paired_devices (
    id TEXT PRIMARY KEY,
    outlet_id TEXT NOT NULL,
    device_name TEXT NOT NULL,
    device_os TEXT NOT NULL,
    device_token_hash TEXT NOT NULL,
    last_seen_at TEXT,
    is_revoked INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (outlet_id) REFERENCES outlets(id) ON DELETE CASCADE
);

-- 14. Kode Pairing Sementara (Owner Hub — berlaku 10 menit)
CREATE TABLE IF NOT EXISTS pairing_codes (
    code TEXT PRIMARY KEY,
    outlet_id TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    is_used INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (outlet_id) REFERENCES outlets(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_paired_devices_token ON paired_devices(device_token_hash);
CREATE INDEX IF NOT EXISTS idx_paired_devices_outlet ON paired_devices(outlet_id);
"#;

pub const MIGRATION_V3_SQL: &str = r#"
-- 15. Held Orders / Open Bill (Kasir POS — Fase 3)
CREATE TABLE IF NOT EXISTS held_orders (
    id TEXT PRIMARY KEY,
    outlet_id TEXT NOT NULL,
    cashier_id TEXT NOT NULL,
    label TEXT NOT NULL,
    items_json TEXT NOT NULL,
    discount_amount REAL NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (outlet_id) REFERENCES outlets(id) ON DELETE CASCADE
);

-- 16. Mutasi Kas Kecil Shift (Fase 3)
CREATE TABLE IF NOT EXISTS shift_cash_movements (
    id TEXT PRIMARY KEY,
    shift_id TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('in', 'out')),
    amount REAL NOT NULL DEFAULT 0,
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    FOREIGN KEY (shift_id) REFERENCES shifts(id) ON DELETE CASCADE
);

-- 17. Antrean Sinkronisasi Lokal Kasir ke Owner Hub (Fase 3)
CREATE TABLE IF NOT EXISTS client_sync_queue (
    id TEXT PRIMARY KEY,
    entity_type TEXT NOT NULL CHECK (entity_type IN ('transaction', 'shift', 'void_refund', 'qris_config')),
    entity_id TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('pending', 'synced', 'failed')),
    retry_count INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    synced_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_held_orders_outlet ON held_orders(outlet_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_shift_cash_movements_shift ON shift_cash_movements(shift_id);
CREATE INDEX IF NOT EXISTS idx_client_sync_queue_status ON client_sync_queue(status, created_at);
"#;

pub const MIGRATION_V4_SQL: &str = r#"
-- 18. Item Purchase Order (Manajemen Pro — Fase 5)
CREATE TABLE IF NOT EXISTS purchase_order_items (
    id TEXT PRIMARY KEY,
    po_id TEXT NOT NULL,
    item_type TEXT NOT NULL CHECK (item_type IN ('ingredient', 'product')),
    item_id TEXT NOT NULL,
    item_name TEXT NOT NULL,
    qty REAL NOT NULL DEFAULT 0,
    unit_cost REAL NOT NULL DEFAULT 0,
    subtotal REAL NOT NULL DEFAULT 0,
    FOREIGN KEY (po_id) REFERENCES purchase_orders(id) ON DELETE CASCADE
);

-- 19. Stock Opname Bahan Baku & Produk (Manajemen Pro — Fase 5)
CREATE TABLE IF NOT EXISTS stock_opnames (
    id TEXT PRIMARY KEY,
    outlet_id TEXT NOT NULL,
    item_type TEXT NOT NULL CHECK (item_type IN ('ingredient', 'product')),
    item_id TEXT NOT NULL,
    system_stock REAL NOT NULL DEFAULT 0,
    actual_stock REAL NOT NULL DEFAULT 0,
    variance REAL NOT NULL DEFAULT 0,
    note TEXT NOT NULL DEFAULT '',
    created_by TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY (outlet_id) REFERENCES outlets(id) ON DELETE CASCADE
);

-- 20. Riwayat Cicilan / Pelunasan Utang & Piutang (Manajemen Pro — Fase 5)
CREATE TABLE IF NOT EXISTS debt_payments (
    id TEXT PRIMARY KEY,
    debt_id TEXT NOT NULL,
    amount REAL NOT NULL DEFAULT 0,
    payment_method TEXT NOT NULL DEFAULT 'cash',
    note TEXT NOT NULL DEFAULT '',
    paid_at TEXT NOT NULL,
    FOREIGN KEY (debt_id) REFERENCES debts_receivables(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_po_items_po ON purchase_order_items(po_id);
CREATE INDEX IF NOT EXISTS idx_stock_opnames_outlet ON stock_opnames(outlet_id, created_at);
CREATE INDEX IF NOT EXISTS idx_debt_payments_debt ON debt_payments(debt_id, paid_at);
"#;

pub const MIGRATION_V5_SQL: &str = r#"
-- 21. Pelaporan SPTPD & Penyetoran PBJT Bulanan (VELORA TAX — Fase 6)
CREATE TABLE IF NOT EXISTS pbjt_filings (
    id TEXT PRIMARY KEY,
    outlet_id TEXT NOT NULL,
    period_month TEXT NOT NULL,
    total_taxable_sales REAL NOT NULL DEFAULT 0,
    pbjt_rate REAL NOT NULL DEFAULT 10.0,
    pbjt_due REAL NOT NULL DEFAULT 0,
    billing_code TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL CHECK (status IN ('draft', 'reported', 'paid')),
    paid_at TEXT,
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (outlet_id) REFERENCES outlets(id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_pbjt_filings_outlet_period
    ON pbjt_filings(outlet_id, period_month);
"#;

pub const MIGRATION_V6_SQL: &str = r#"
-- 22. Operasional Perhotelan (Mode Kasir 'hotel' — PBJT Jasa Perhotelan)
CREATE TABLE IF NOT EXISTS hotel_stays (
    id TEXT PRIMARY KEY,
    outlet_id TEXT NOT NULL,
    room_number TEXT NOT NULL,
    guest_name TEXT NOT NULL,
    check_in_at TEXT NOT NULL,
    check_out_at TEXT,
    nights INTEGER NOT NULL DEFAULT 1,
    rate_per_night REAL NOT NULL DEFAULT 0,
    deposit_amount REAL NOT NULL DEFAULT 0,
    extras_json TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL CHECK (status IN ('checked_in', 'checked_out')),
    transaction_id TEXT,
    FOREIGN KEY (outlet_id) REFERENCES outlets(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_hotel_stays_outlet_status
    ON hotel_stays(outlet_id, status);

-- 23. Sesi Timer Ruangan / Lapangan / Hiburan (Mode Kasir 'entertainment' — PBJT Hiburan)
CREATE TABLE IF NOT EXISTS rental_sessions (
    id TEXT PRIMARY KEY,
    outlet_id TEXT NOT NULL,
    resource_name TEXT NOT NULL,
    customer_name TEXT NOT NULL DEFAULT '',
    started_at TEXT NOT NULL,
    ended_at TEXT,
    hourly_rate REAL NOT NULL DEFAULT 0,
    status TEXT NOT NULL CHECK (status IN ('active', 'completed')),
    transaction_id TEXT,
    FOREIGN KEY (outlet_id) REFERENCES outlets(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_rental_sessions_outlet_status
    ON rental_sessions(outlet_id, status);

-- 24. Karcis Parkir (Mode Kasir 'parking' — PBJT Jasa Parkir)
CREATE TABLE IF NOT EXISTS parking_tickets (
    id TEXT PRIMARY KEY,
    outlet_id TEXT NOT NULL,
    ticket_no TEXT NOT NULL UNIQUE,
    plate_number TEXT NOT NULL DEFAULT '',
    vehicle_type TEXT NOT NULL CHECK (vehicle_type IN ('motor', 'mobil', 'bus_truk')),
    entry_at TEXT NOT NULL,
    exit_at TEXT,
    pricing_mode TEXT NOT NULL CHECK (pricing_mode IN ('flat', 'hourly')),
    rate_amount REAL NOT NULL DEFAULT 0,
    status TEXT NOT NULL CHECK (status IN ('parked', 'exited')),
    transaction_id TEXT,
    FOREIGN KEY (outlet_id) REFERENCES outlets(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_parking_tickets_outlet_status
    ON parking_tickets(outlet_id, status);
"#;

pub const DEFAULT_APP_CONFIG: &[(&str, &str)] = &[
    ("is_onboarded", "false"),
    ("device_role", ""),
    ("business_tier", "lite"),
    ("business_name", ""),
    ("npwpd", ""),
    ("pbjt_rate", "10.0"),
    ("pbjt_mode", "exclusive"),
    ("gov_server_url", ""),
    ("gov_api_token", ""),
    ("gov_region_name", ""),
    ("gov_paired", "0"),
    ("gov_last_sync_at", ""),
    ("pbjt_sector", "Makanan & Minuman"),
    ("pos_mode", "fnb"),
    // Konfigurasi Kasir Client (Fase 2)
    ("hub_ip", ""),
    ("hub_port", "8420"),
    ("hub_mdns", ""),
    ("device_id", ""),
    ("device_token", ""),
    ("device_name", ""),
    ("paired_outlet_id", ""),
    ("paired_outlet_name", ""),
];
