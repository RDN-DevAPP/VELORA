import React, { useState } from 'react';
import {
  CheckCircle2,
  Crown,
  Database,
  Eye,
  EyeOff,
  Moon,
  Percent,
  ShieldCheck,
  Sun,
  Zap,
} from 'lucide-react';
import { PosModeSelector, getPosModeMeta } from '@/components/pos/PosModeSelector';
import {
  Badge,
  Button,
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
  StatusIndicator,
} from '@/components/ui';
import { formatPercent } from '@/lib/format';
import { ipcUpdateOutletPosMode } from '@/lib/posModesTauri';
import { useAppStore } from '@/store/useAppStore';
import type { BusinessTier, PosMode } from '@/types/app';

export const BusinessSettingsPage: React.FC = () => {
  const {
    appState,
    isMutating,
    hideLockedProMenus,
    setHideLockedProMenus,
    setBusinessTier,
    theme,
    setTheme,
    hydrate,
  } = useAppStore();

  const currentTier: BusinessTier = appState?.businessTier ?? 'lite';
  const currentPosMode: PosMode = appState?.config.posMode ?? 'fnb';
  const [savingPosMode, setSavingPosMode] = useState(false);

  const handleChangePosMode = async (mode: PosMode) => {
    if (mode === currentPosMode || savingPosMode) return;
    setSavingPosMode(true);
    try {
      await ipcUpdateOutletPosMode(mode);
      await hydrate();
    } finally {
      setSavingPosMode(false);
    }
  };

  const handleSwitchTier = async (target: BusinessTier) => {
    if (target === currentTier) return;
    await setBusinessTier(target);
  };

  return (
    <div className="space-y-6">
      {/* Tier Switcher Lite <-> Pro */}
      <Card elevated padding="lg">
        <CardHeader>
          <div>
            <CardTitle>Mode Bisnis (Lite ↔ Pro)</CardTitle>
            <CardDescription>
              Aktifkan atau nonaktifkan fitur Manajemen Pro secara instan. Seluruh data tetap utuh
              dalam satu skema SQLite terpadu dan perubahan dicatat di audit log.
            </CardDescription>
          </div>
          <Badge variant={currentTier === 'pro' ? 'blue' : 'teal'}>
            Aktif: {currentTier === 'pro' ? 'Bisnis Pro' : 'Bisnis Lite'}
          </Badge>
        </CardHeader>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Lite Option */}
          <div
            className={`p-5 rounded-[14px] border-2 transition-all flex flex-col justify-between ${
              currentTier === 'lite'
                ? 'border-velora-teal bg-velora-teal-soft/40'
                : 'border-velora-border bg-white'
            }`}
          >
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="inline-flex items-center gap-2 font-display text-base font-bold text-velora-navy">
                  <Zap className="h-5 w-5 text-velora-teal" />
                  Bisnis Lite
                </span>
                {currentTier === 'lite' && (
                  <Badge variant="teal" size="sm">
                    Aktif
                  </Badge>
                )}
              </div>
              <p className="text-xs text-velora-slate leading-relaxed">
                Antarmuka ringkas untuk UMKM & operasional cepat: Produk & Stok Ringkas, Buku Kas
                Harian, Rekap Shift, dan VELORA TAX (PBJT).
              </p>
            </div>
            <div className="mt-4 pt-3 border-t border-velora-border/70">
              <Button
                variant={currentTier === 'lite' ? 'outline' : 'primary'}
                size="sm"
                fullWidth
                disabled={currentTier === 'lite'}
                isLoading={isMutating && currentTier !== 'lite'}
                onClick={() => handleSwitchTier('lite')}
              >
                {currentTier === 'lite' ? 'Sedang Digunakan' : 'Beralih ke Mode Lite'}
              </Button>
            </div>
          </div>

          {/* Pro Option */}
          <div
            className={`p-5 rounded-[14px] border-2 transition-all flex flex-col justify-between ${
              currentTier === 'pro'
                ? 'border-velora-blue bg-velora-blue-soft/50'
                : 'border-velora-border bg-white'
            }`}
          >
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="inline-flex items-center gap-2 font-display text-base font-bold text-velora-navy">
                  <Crown className="h-5 w-5 text-velora-blue" />
                  Bisnis Pro
                </span>
                {currentTier === 'pro' && (
                  <Badge variant="blue" size="sm">
                    Aktif
                  </Badge>
                )}
              </div>
              <p className="text-xs text-velora-slate leading-relaxed">
                Kontrol penuh untuk usaha berkembang & multi-cabang: Multi-Outlet, Resep & HPP,
                Supplier/PO, Laba Rugi, Utang-Piutang, dan Hak Akses Staf.
              </p>
            </div>
            <div className="mt-4 pt-3 border-t border-velora-border/70">
              <Button
                variant={currentTier === 'pro' ? 'outline' : 'secondary'}
                size="sm"
                fullWidth
                disabled={currentTier === 'pro'}
                isLoading={isMutating && currentTier !== 'pro'}
                onClick={() => handleSwitchTier('pro')}
              >
                {currentTier === 'pro' ? 'Sedang Digunakan' : 'Aktifkan Mode Pro'}
              </Button>
            </div>
          </div>
        </div>

        {/* Toggle visibility menu terkunci saat mode Lite */}
        {currentTier === 'lite' && (
          <div className="mt-4 p-3.5 rounded-[12px] bg-velora-cloud border border-velora-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              {hideLockedProMenus ? (
                <EyeOff className="h-4 w-4 text-velora-muted shrink-0" />
              ) : (
                <Eye className="h-4 w-4 text-velora-blue shrink-0" />
              )}
              <div>
                <p className="text-xs font-bold text-velora-navy">
                  Tampilan Menu Manajemen Pro di Sidebar
                </p>
                <p className="text-[11px] text-velora-muted">
                  {hideLockedProMenus
                    ? 'Menu Pro disembunyikan agar sidebar lebih ringkas.'
                    : 'Menu Pro ditampilkan dengan ikon gembok agar mudah ditemukan.'}
                </p>
              </div>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setHideLockedProMenus(!hideLockedProMenus)}
            >
              {hideLockedProMenus ? 'Tampilkan Menu Pro' : 'Sembunyikan Menu Pro'}
            </Button>
          </div>
        )}
      </Card>

      {/* Mode Sektor Kasir PBJT */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Mode Kasir Adaptif (5 Sektor PBJT)</CardTitle>
            <CardDescription>
              Antarmuka Kasir (Mobile/Tablet) otomatis menyesuaikan sektor usaha outlet utama ini.
            </CardDescription>
          </div>
          <Badge variant="teal">{getPosModeMeta(currentPosMode).label}</Badge>
        </CardHeader>
        <PosModeSelector value={currentPosMode} onChange={handleChangePosMode} />
      </Card>

      {/* Tampilan & Tema (Light / Dark Mode) */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Tampilan &amp; Tema Aplikasi</CardTitle>
            <CardDescription>
              Pilih mode terang (Light Mode) atau mode gelap (Dark Mode) sesuai kenyamanan mata.
            </CardDescription>
          </div>
          <Badge variant={theme === 'dark' ? 'blue' : 'teal'}>
            {theme === 'dark' ? 'Dark Mode' : 'Light Mode'}
          </Badge>
        </CardHeader>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setTheme('light')}
            className={`p-4 rounded-[12px] border-2 text-left transition-all flex items-center gap-3 ${
              theme === 'light'
                ? 'border-velora-teal bg-velora-teal-soft/50'
                : 'border-velora-border hover:border-velora-blue/40'
            }`}
          >
            <div className="h-10 w-10 rounded-[10px] bg-amber-100 text-amber-600 flex items-center justify-center shrink-0">
              <Sun className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-velora-navy">Light Mode</p>
              <p className="text-xs text-velora-muted">Latar terang Cloud White (#F5F7FA)</p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setTheme('dark')}
            className={`p-4 rounded-[12px] border-2 text-left transition-all flex items-center gap-3 ${
              theme === 'dark'
                ? 'border-velora-blue bg-velora-blue-soft/60'
                : 'border-velora-border hover:border-velora-blue/40'
            }`}
          >
            <div className="h-10 w-10 rounded-[10px] bg-velora-navy text-velora-teal flex items-center justify-center shrink-0">
              <Moon className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-velora-navy">Dark Mode</p>
              <p className="text-xs text-velora-muted">Latar gelap Midnight Slate — nyaman di ruangan redup</p>
            </div>
          </button>
        </div>
      </Card>

      {/* Profil & Konfigurasi Saat Ini */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Profil Usaha & PBJT</CardTitle>
              <CardDescription>Konfigurasi aktif dari tabel app_config</CardDescription>
            </div>
            <Percent className="h-5 w-5 text-velora-teal" />
          </CardHeader>
          <dl className="divide-y divide-velora-border/70 text-xs">
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-velora-muted">Nama Usaha</dt>
              <dd className="font-semibold text-velora-navy">
                {appState?.config.businessName || '-'}
              </dd>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-velora-muted">Outlet Utama</dt>
              <dd className="font-semibold text-velora-navy">{appState?.outletName || '-'}</dd>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-velora-muted">Owner</dt>
              <dd className="font-semibold text-velora-navy">{appState?.ownerName || '-'}</dd>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-velora-muted">Tarif PBJT Default</dt>
              <dd className="font-semibold text-velora-navy tabular-nums-velora">
                {formatPercent(appState?.config.pbjtRate ?? 10)} (
                {appState?.config.pbjtMode === 'inclusive' ? 'Inclusive' : 'Exclusive'})
              </dd>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-velora-muted">NPWPD</dt>
              <dd className="font-semibold text-velora-navy tabular-nums-velora">
                {appState?.config.npwpd || 'Belum diisi'}
              </dd>
            </div>
          </dl>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Informasi Perangkat & Database</CardTitle>
              <CardDescription>Status runtime lokal VELORA</CardDescription>
            </div>
            <Database className="h-5 w-5 text-velora-blue" />
          </CardHeader>
          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between py-2 border-b border-velora-border/70">
              <span className="text-velora-muted">Peran Perangkat</span>
              <Badge variant="navy" size="sm">
                Owner Hub (Server Kasir)
              </Badge>
            </div>
            <div className="flex items-center justify-between py-2 border-b border-velora-border/70">
              <span className="text-velora-muted">Platform Terdeteksi</span>
              <span className="font-semibold text-velora-navy capitalize">
                {appState?.platform}
              </span>
            </div>
            <div className="flex items-center justify-between py-2 border-b border-velora-border/70">
              <span className="text-velora-muted">Status Server Pemda</span>
              <StatusIndicator
                status={appState?.config.govPaired ? 'synced' : 'offline_local'}
                label={appState?.config.govPaired ? 'Terhubung' : 'Offline / Belum Terhubung'}
                compact
              />
            </div>
            <div className="pt-1">
              <span className="text-velora-muted flex items-center gap-1.5 mb-1">
                <ShieldCheck className="h-3.5 w-3.5 text-velora-teal" />
                Audit Trail Aktif
              </span>
              <p className="text-[11px] text-velora-slate flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-velora-teal shrink-0" />
                Setiap perubahan mode Lite ↔ Pro dicatat otomatis ke tabel <code>audit_logs</code>.
              </p>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
};
