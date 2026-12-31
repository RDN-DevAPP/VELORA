import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Crown,
  Package,
  ReceiptText,
  RefreshCw,
  ShoppingBag,
  TrendingDown,
  TrendingUp,
  Wallet,
  Zap,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui';
import { formatIDR, formatPercent } from '@/lib/format';
import {
  getPresetDateBounds,
  ipcGetLiteDashboardSummary,
} from '@/lib/ownerLiteTauri';
import { useAppStore } from '@/store/useAppStore';
import type { DateRangePreset, LiteDashboardSummaryDto } from '@/types/ownerLite';

const PRESETS: Array<{ id: DateRangePreset; label: string }> = [
  { id: 'today', label: 'Hari Ini' },
  { id: 'last7', label: '7 Hari Terakhir' },
  { id: 'month', label: 'Bulan Ini' },
];

export const DashboardPage: React.FC = () => {
  const { appState, hubStatus } = useAppStore();
  const navigate = useNavigate();

  const [preset, setPreset] = useState<DateRangePreset>('last7');
  const [summary, setSummary] = useState<LiteDashboardSummaryDto | null>(null);
  const [loading, setLoading] = useState(true);

  const tier = appState?.businessTier ?? 'lite';
  const isPro = tier === 'pro';
  const pbjtRate = appState?.config.pbjtRate ?? 10;

  const loadSummary = useCallback(async (selectedPreset: DateRangePreset) => {
    setLoading(true);
    try {
      const bounds = getPresetDateBounds(selectedPreset);
      const data = await ipcGetLiteDashboardSummary(bounds);
      setSummary(data);
    } catch {
      // Abaikan pada browser preview tanpa Tauri
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSummary(preset);
  }, [preset, loadSummary]);

  const maxTrendValue = Math.max(
    1,
    ...(summary?.dailyTrend.map((d) => d.netSales + d.pbjtAmount) ?? [1])
  );

  return (
    <div className="space-y-6">
      {/* Header Banner + Quick Actions */}
      <Card elevated padding="lg">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-2.5">
              <Badge variant={isPro ? 'blue' : 'teal'} size="sm">
                {isPro ? (
                  <>
                    <Crown className="h-3 w-3" /> MODE BISNIS PRO
                  </>
                ) : (
                  <>
                    <Zap className="h-3 w-3" /> MODE BISNIS LITE
                  </>
                )}
              </Badge>
              {hubStatus?.status === 'running' && (
                <Badge variant="neutral" size="sm" className="tabular-nums-velora">
                  Hub {hubStatus.localIp}:{hubStatus.port} • {hubStatus.activeDevicesCount} Kasir
                </Badge>
              )}
            </div>
            <h2 className="font-display text-2xl font-extrabold text-velora-navy tracking-tight">
              Halo, {appState?.ownerName || 'Owner'}
            </h2>
            <p className="text-xs sm:text-sm text-velora-slate mt-1">
              Ringkasan performa <strong className="text-velora-navy">{appState?.config.businessName}</strong> (
              {appState?.outletName || 'Outlet Pusat'}) — pemisahan otomatis omzet bersih usaha dan
              dana titipan PBJT.
            </p>
          </div>
          <div className="grid grid-cols-2 md:flex md:items-center gap-2 w-full md:w-auto shrink-0">
            <Button
              variant="outline"
              size="md"
              className="w-full md:w-auto px-3"
              leftIcon={<ShoppingBag className="h-4 w-4 text-velora-teal" />}
              onClick={() => navigate('/pos')}
            >
              <span className="truncate">VELORA POS</span>
            </Button>
            <Button
              variant="primary"
              size="md"
              className="w-full md:w-auto px-3"
              onClick={() => navigate('/pengaturan')}
              rightIcon={<ArrowUpRight className="h-4 w-4" />}
            >
              <span className="truncate">Pengaturan</span>
            </Button>
          </div>
        </div>
      </Card>

      {/* Filter Cepat Rentang Waktu + Perbarui Data (1 Baris Mepet Kiri-Kanan) */}
      <div className="w-full flex items-center gap-1.5 sm:gap-2">
        <div className="flex-1 grid grid-cols-3 gap-1 p-1 rounded-xl bg-white border border-velora-border shadow-sm min-w-0">
          {PRESETS.map((p) => {
            const shortLabel = p.label.startsWith('7 Hari') ? '7 Hari' : p.label;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setPreset(p.id)}
                className={`h-9 px-1.5 sm:px-3 rounded-lg text-[11px] sm:text-xs font-bold transition-all truncate ${
                  preset === p.id
                    ? 'bg-velora-navy text-white shadow-sm'
                    : 'text-velora-slate hover:text-velora-navy hover:bg-velora-cloud'
                }`}
              >
                <span className="sm:hidden">{shortLabel}</span>
                <span className="hidden sm:inline">{p.label}</span>
              </button>
            );
          })}
        </div>

        <Button
          variant="outline"
          size="sm"
          className="h-[46px] px-2.5 sm:px-3.5 shrink-0"
          leftIcon={<RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />}
          onClick={() => void loadSummary(preset)}
        >
          <span className="sm:hidden text-[11px]">Perbarui</span>
          <span className="hidden sm:inline">Perbarui Data</span>
        </Button>
      </div>

      {/* Banner Peringatan Stok Menipis */}
      {(summary?.lowStockCount ?? 0) > 0 && (
        <div className="p-4 rounded-[14px] bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="h-9 w-9 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-bold text-amber-900">
                Peringatan Stok Menipis ({summary?.lowStockCount} Produk)
              </p>
              <p className="text-xs text-amber-800 mt-0.5">
                Terdapat produk aktif dengan stok tersisa ≤ 5 unit. Segera lakukan penyesuaian stok
                agar kasir tidak kehabisan.
              </p>
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            className="border-amber-300 text-amber-900 hover:bg-amber-100 shrink-0"
            rightIcon={<ArrowRight className="h-3.5 w-3.5" />}
            onClick={() => navigate('/lite/products')}
          >
            Kelola Produk
          </Button>
        </div>
      )}

      {/* 4 Kartu KPI Utama (Bento-Grid) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* 1. Omzet Bersih Usaha (Midnight Navy) */}
        <Card elevated className="bg-velora-navy text-white border-0">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-white/75">Omzet Bersih Usaha</span>
            <div className="h-9 w-9 rounded-lg bg-white/10 text-velora-teal flex items-center justify-center">
              <TrendingUp className="h-4 w-4" />
            </div>
          </div>
          <p className="font-display text-2xl font-extrabold tabular-nums-velora">
            {formatIDR(summary?.netSales ?? 0)}
          </p>
          <p className="text-[11px] text-white/65 mt-1.5 tabular-nums-velora">
            {summary?.transactionCount ?? 0} transaksi lunas
            {(summary?.voidCount ?? 0) > 0 ? ` • ${summary?.voidCount} void/refund` : ''}
          </p>
        </Card>

        {/* 2. Dana Titipan PBJT (Digital Blue #3977D5) */}
        <Card elevated className="border-velora-blue/30 bg-velora-blue-soft/50">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-velora-blue">
              Dana Titipan PBJT ({formatPercent(pbjtRate)})
            </span>
            <div className="h-9 w-9 rounded-lg bg-velora-blue text-white flex items-center justify-center">
              <ReceiptText className="h-4 w-4" />
            </div>
          </div>
          <p className="font-display text-2xl font-extrabold text-velora-navy tabular-nums-velora">
            {formatIDR(summary?.pbjtCollected ?? 0)}
          </p>
          <p className="text-[11px] text-velora-slate mt-1.5">
            Dipisah dari omzet usaha (hak pajak daerah)
          </p>
        </Card>

        {/* 3. Pengeluaran Kas Harian (Amber/Neutral) */}
        <Card elevated>
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-velora-muted">Pengeluaran Kas Harian</span>
            <div className="h-9 w-9 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
              <TrendingDown className="h-4 w-4" />
            </div>
          </div>
          <p className="font-display text-2xl font-extrabold text-velora-navy tabular-nums-velora">
            {formatIDR(summary?.totalCashOut ?? 0)}
          </p>
          <p className="text-[11px] text-velora-muted mt-1.5">
            Dari Buku Kas Harian (100% privat lokal)
          </p>
        </Card>

        {/* 4. Estimasi Saldo Bersih (Fintech Teal #13B89A) */}
        <Card elevated className="border-velora-teal/35 bg-velora-teal-soft/50">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-[#0B806B]">Estimasi Saldo Bersih</span>
            <div className="h-9 w-9 rounded-lg bg-velora-teal text-white flex items-center justify-center">
              <Wallet className="h-4 w-4" />
            </div>
          </div>
          <p className="font-display text-2xl font-extrabold text-velora-navy tabular-nums-velora">
            {formatIDR(summary?.estimatedGrossProfit ?? 0)}
          </p>
          <p className="text-[11px] text-velora-slate mt-1.5">
            Omzet bersih dikurangi pengeluaran kas
          </p>
        </Card>
      </div>

      {/* Grafik Tren 7 Hari & 5 Produk Terlaris */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Grafik Bar Responsif 7 Hari Terakhir */}
        <Card elevated padding="lg" className="lg:col-span-7">
          <CardHeader>
            <div>
              <CardTitle>Tren Penjualan 7 Hari Terakhir</CardTitle>
              <CardDescription>
                Perbandingan Omzet Bersih Usaha (Teal) dan Titipan PBJT (Blue)
              </CardDescription>
            </div>
            <BarChart3 className="h-5 w-5 text-velora-blue shrink-0" />
          </CardHeader>

          <div className="flex items-center gap-4 text-[11px] font-semibold text-velora-slate mb-4">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-velora-teal" />
              Omzet Bersih
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-velora-blue" />
              Titipan PBJT
            </span>
          </div>

          <div className="h-56 flex items-end justify-between gap-2 sm:gap-3 pt-4 border-t border-velora-border/60">
            {(summary?.dailyTrend ?? []).map((day) => {
              const total = day.netSales + day.pbjtAmount;
              const netHeightPct = Math.round((day.netSales / maxTrendValue) * 100);
              const pbjtHeightPct = Math.round((day.pbjtAmount / maxTrendValue) * 100);
              return (
                <div
                  key={day.date}
                  className="flex-1 h-full flex flex-col items-center justify-end gap-2 group"
                  title={`${day.date}\nOmzet Bersih: ${formatIDR(day.netSales)}\nPBJT: ${formatIDR(day.pbjtAmount)}`}
                >
                  <span className="text-[10px] font-bold text-velora-muted tabular-nums-velora opacity-0 group-hover:opacity-100 transition-opacity truncate max-w-full">
                    {total > 0 ? `${Math.round(total / 1000)}rb` : '0'}
                  </span>
                  <div className="w-full max-w-[38px] h-40 bg-velora-cloud rounded-t-lg flex flex-col justify-end overflow-hidden border border-velora-border/50">
                    {day.pbjtAmount > 0 && (
                      <div
                        className="w-full bg-velora-blue transition-all duration-300"
                        style={{ height: `${Math.max(4, pbjtHeightPct)}%` }}
                      />
                    )}
                    {day.netSales > 0 && (
                      <div
                        className="w-full bg-velora-teal transition-all duration-300"
                        style={{ height: `${Math.max(4, netHeightPct)}%` }}
                      />
                    )}
                  </div>
                  <span className="text-[11px] font-semibold text-velora-slate tabular-nums-velora">
                    {day.label}
                  </span>
                </div>
              );
            })}
          </div>
        </Card>

        {/* 5 Produk Terlaris */}
        <Card elevated padding="lg" className="lg:col-span-5">
          <CardHeader>
            <div>
              <CardTitle>5 Produk Terlaris</CardTitle>
              <CardDescription>Berdasarkan kuantitas & omzet periode terpilih</CardDescription>
            </div>
            <Package className="h-5 w-5 text-velora-teal shrink-0" />
          </CardHeader>

          {!summary || summary.topProducts.length === 0 ? (
            <div className="py-12 text-center text-xs text-velora-muted">
              Belum ada data penjualan pada rentang waktu ini.
            </div>
          ) : (
            <ul className="space-y-3">
              {summary.topProducts.map((prod, idx) => (
                <li
                  key={prod.productName}
                  className="p-3 rounded-[12px] bg-velora-cloud border border-velora-border/70 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="h-7 w-7 rounded-lg bg-velora-navy text-white text-xs font-extrabold flex items-center justify-center shrink-0 tabular-nums-velora">
                      #{idx + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-velora-navy truncate">
                        {prod.productName}
                      </p>
                      <p className="text-[11px] text-velora-muted tabular-nums-velora">
                        Terjual {prod.totalQty} unit
                      </p>
                    </div>
                  </div>
                  <span className="font-display text-xs font-extrabold text-velora-navy tabular-nums-velora shrink-0">
                    {formatIDR(prod.totalRevenue)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
};
