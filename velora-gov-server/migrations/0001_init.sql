-- VELORA GOV & INSIGHT — Skema PostgreSQL Utama Pemerintah Daerah (Fase 7)
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Pemerintah Daerah / Region
CREATE TABLE IF NOT EXISTS regions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    code TEXT NOT NULL UNIQUE,
    target_pad_yearly NUMERIC(18, 2) NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Operator & Pejabat Pemda (RBAC)
CREATE TABLE IF NOT EXISTS gov_users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    region_id UUID NOT NULL REFERENCES regions(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('super_admin', 'pimpinan', 'analis', 'auditor')),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Master Sektor & Tarif PBJT sesuai Perda
CREATE TABLE IF NOT EXISTS pbjt_sectors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    region_id UUID NOT NULL REFERENCES regions(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    default_rate NUMERIC(5, 2) NOT NULL DEFAULT 10.00,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (region_id, name)
);

-- 4. Daftar Wajib Pajak Terdaftar (Merchants)
CREATE TABLE IF NOT EXISTS merchants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    region_id UUID NOT NULL REFERENCES regions(id) ON DELETE CASCADE,
    npwpd TEXT NOT NULL UNIQUE,
    business_name TEXT NOT NULL,
    owner_name TEXT NOT NULL,
    pbjt_sector TEXT NOT NULL,
    district TEXT NOT NULL DEFAULT '',
    address TEXT NOT NULL DEFAULT '',
    api_token_hash TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
    last_sync_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Transaksi Hasil Selective Sync dari Owner Hub (0% data privat Owner)
CREATE TABLE IF NOT EXISTS ingested_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    idempotency_key TEXT NOT NULL UNIQUE,
    merchant_id UUID NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
    npwpd TEXT NOT NULL,
    outlet_id TEXT NOT NULL,
    outlet_name TEXT NOT NULL DEFAULT '',
    pbjt_sector TEXT NOT NULL,
    receipt_no TEXT NOT NULL,
    transaction_at TIMESTAMPTZ NOT NULL,
    subtotal NUMERIC(18, 2) NOT NULL DEFAULT 0,
    discount_amount NUMERIC(18, 2) NOT NULL DEFAULT 0,
    pbjt_rate NUMERIC(5, 2) NOT NULL DEFAULT 10.00,
    pbjt_amount NUMERIC(18, 2) NOT NULL DEFAULT 0,
    total_amount NUMERIC(18, 2) NOT NULL DEFAULT 0,
    payment_method TEXT NOT NULL DEFAULT 'cash',
    status TEXT NOT NULL DEFAULT 'paid' CHECK (status IN ('paid', 'void', 'refund')),
    items_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    ingested_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Log Void / Refund Hasil Selective Sync
CREATE TABLE IF NOT EXISTS ingested_void_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    idempotency_key TEXT NOT NULL UNIQUE,
    merchant_id UUID NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
    transaction_id TEXT NOT NULL,
    receipt_no TEXT NOT NULL,
    action TEXT NOT NULL CHECK (action IN ('void', 'refund')),
    reason TEXT NOT NULL DEFAULT '',
    occurred_at TIMESTAMPTZ NOT NULL,
    ingested_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Peringatan Kepatuhan & Deteksi Anomali Otomatis
CREATE TABLE IF NOT EXISTS compliance_alerts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    merchant_id UUID NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
    alert_type TEXT NOT NULL CHECK (alert_type IN ('no_sync_7_days', 'revenue_drop_50_percent', 'high_void_rate')),
    severity TEXT NOT NULL CHECK (severity IN ('medium', 'high')),
    message TEXT NOT NULL,
    is_resolved BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Immutable Audit Trail Operator Pemerintah Daerah
CREATE TABLE IF NOT EXISTS gov_audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id UUID REFERENCES gov_users(id) ON DELETE SET NULL,
    actor_role TEXT NOT NULL,
    action TEXT NOT NULL,
    target_entity TEXT NOT NULL DEFAULT '',
    details_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    ip_address TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indeks performa analitik & ingest
CREATE INDEX IF NOT EXISTS idx_merchants_region_sector ON merchants(region_id, pbjt_sector, district);
CREATE INDEX IF NOT EXISTS idx_ingested_tx_merchant_date ON ingested_transactions(merchant_id, transaction_at);
CREATE INDEX IF NOT EXISTS idx_ingested_tx_sector_date ON ingested_transactions(pbjt_sector, transaction_at);
CREATE INDEX IF NOT EXISTS idx_compliance_alerts_resolved ON compliance_alerts(is_resolved, created_at);
CREATE INDEX IF NOT EXISTS idx_gov_audit_created ON gov_audit_logs(created_at DESC);
