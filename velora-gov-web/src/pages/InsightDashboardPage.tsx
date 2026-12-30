import React, { useCallback, useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  Building2,
  Download,
  RefreshCw,
  ShieldAlert,
  Target,
  TrendingUp,
} from 'lucide-react';
import {
  apiFetch,
  downloadInsightCsv,
  formatIDR,
  type InsightOverview,
  type SectorDistrictInsight,
  type TrendPoint,
} from '../lib/api';

const SECTORS = [
  'Makanan & Minuman',
  'Perhotelan',
  'Hiburan',
  'Parkir',
  'Tenaga Listrik',
];

export const InsightDashboardPage: React.FC = () => {
  const todayStr = new Date().toISOString().slice(0, 10);
  const thirtyDaysAgo = new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10);

  const [fromDate, setFromDate] = useState(thirtyDaysAgo);
  const [toDate, setToDate] = useState(todayStr);
  const [sector, setSector] = useState('all');
  const [district, setDistrict] = useState('');

  const [overview, setOverview] = useState<InsightOverview | null>(null);
  const [trends, setTrends] = useState<TrendPoint[]>([]);
  const [contrib, setContrib] = useState<SectorDistrictInsight | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const buildQuery = useCallback(() => {
    const p = new URLSearchParams();
    p.set('from', fromDate);
    p.set('to', toDate);
    if (sector !== 'all') p.set('sector', sector);
    if (district.trim()) p.set('district', district.trim());
    return p.toString();
  }, [fromDate, toDate, sector, district]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = buildQuery();
      const [ov, tr, sc] = await Promise.all([
        apiFetch<InsightOverview>(`/api/v1/insight/overview?${qs}`),
        apiFetch<TrendPoint[]>(`/api/v1/insight/trends?${qs}`),
        apiFetch<SectorDistrictInsight>(`/api/v1/insight/sectors?${qs}`),
      ]);
      setOverview(ov);
      setTrends(tr);
      setContrib(sc);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [buildQuery]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-velora-navy">
            VELORA INSIGHT — Dashboard Eksekutif PBJT
          </h1>
          <p className="text-xs text-velora-muted">
            Pemantauan real-time realisasi Pajak Barang & Jasa Tertentu hasil Selective Sync Wajib Pajak.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void downloadInsightCsv(buildQuery())}
          className="h-10 px-4 rounded-[10px] bg-velora-navy hover:bg-velora-navy-light text-white text-xs font-bold inline-flex items-center gap-2"
        >
          <Download className="h-4 w-4 text-velora-teal" />
          Ekspor Laporan CSV
        </button>
      </div>

      {/* Report Builder Filter Bar */}
      <div className="bg-white rounded-[14px] border border-velora-border p-4 flex flex-wrap items-end gap-3">
        <div>
          <label className="block text-[11px] font-bold text-velora-muted mb-1">Dari Tanggal</label>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="h-10 px-3 rounded-[8px] border border-velora-border text-xs font-semibold tabular-nums-velora"
          />
        </div>
        <div>
          <label className="block text-[11px] font-bold text-velora-muted mb-1">Sampai Tanggal</label>
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="h-10 px-3 rounded-[8px] border border-velora-border text-xs font-semibold tabular-nums-velora"
          />
        </div>
        <div>
          <label className="block text-[11px] font-bold text-velora-muted mb-1">Sektor PBJT</label>
          <select
            value={sector}
            onChange={(e) => setSector(e.target.value)}
            className="h-10 px-3 rounded-[8px] border border-velora-border text-xs font-semibold bg-white"
          >
            <option value="all">Semua Sektor</option>
            {SECTORS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-bold text-velora-muted mb-1">Kecamatan</label>
          <input
            placeholder="Semua Kecamatan"
            value={district}
            onChange={(e) => setDistrict(e.target.value)}
            className="h-10 px-3 rounded-[8px] border border-velora-border text-xs font-semibold"
          />
        </div>
        <button
          type="button"
          onClick={() => void loadData()}
          className="h-10 px-4 rounded-[8px] bg-velora-teal hover:bg-[#0FA388] text-white text-xs font-bold inline-flex items-center gap-1.5"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Terapkan
        </button>
      </div>

      {error && (
        <div className="p-3.5 rounded-[12px] bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* 4 Kartu KPI Makro */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-[14px] p-5 bg-velora-teal text-white shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-white/85">Realisasi PBJT Periode Ini</span>
            <TrendingUp className="h-4 w-4" />
          </div>
          <p className="font-display text-2xl font-extrabold tabular-nums-velora">
            {formatIDR(overview?.totalPbjtRealization ?? 0)}
          </p>
          <p className="text-[11px] text-white/85 mt-1 tabular-nums-velora">
            Dari {overview?.totalTransactions ?? 0} transaksi (DPP {formatIDR(overview?.totalTaxableRevenue ?? 0)})
          </p>
        </div>

        <div className="rounded-[14px] p-5 bg-white border border-velora-border shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-velora-muted">Capaian Target PAD</span>
            <Target className="h-4 w-4 text-velora-blue" />
          </div>
          <p className="font-display text-2xl font-extrabold text-velora-navy tabular-nums-velora">
            {(overview?.padAchievementPercent ?? 0).toFixed(2)}%
          </p>
          <p className="text-[11px] text-velora-muted mt-1 tabular-nums-velora">
            Target Tahunan: {formatIDR(overview?.targetPadYearly ?? 0)}
          </p>
        </div>

        <div className="rounded-[14px] p-5 bg-white border border-velora-border shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-velora-muted">Wajib Pajak Terhubung</span>
            <Building2 className="h-4 w-4 text-velora-teal" />
          </div>
          <p className="font-display text-2xl font-extrabold text-velora-navy tabular-nums-velora">
            {overview?.onlineMerchantsCount ?? 0} Online{' '}
            <span className="text-xs font-normal text-velora-muted">
              / {overview?.activeMerchantsCount ?? 0} Aktif
            </span>
          </p>
          <p className="text-[11px] text-velora-muted mt-1 tabular-nums-velora">
            {overview?.idleMerchantsCount ?? 0} perangkat idle / belum sync
          </p>
        </div>

        <div className="rounded-[14px] p-5 bg-white border border-velora-border shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-velora-muted">Peringatan Anomali Aktif</span>
            <ShieldAlert className="h-4 w-4 text-rose-600" />
          </div>
          <p className="font-display text-2xl font-extrabold text-rose-600 tabular-nums-velora">
            {overview?.unresolvedAlertsCount ?? 0} Alert
          </p>
          <p className="text-[11px] text-velora-muted mt-1">
            Perlu tindak lanjut auditor Bapenda
          </p>
        </div>
      </div>

      {/* Grafik Tren Realisasi PBJT (Recharts AreaChart) */}
      <div className="bg-white rounded-[14px] border border-velora-border p-5">
        <h2 className="font-display text-base font-extrabold text-velora-navy mb-1">
          Tren Harian Realisasi PBJT
        </h2>
        <p className="text-xs text-velora-muted mb-4">
          Visualisasi penerimaan PBJT (Teal) dan Omzet Kena Pajak / DPP (Blue)
        </p>
        <div className="h-72 w-full">
          {trends.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-velora-muted">
              Belum ada data transaksi masuk pada periode terpilih.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trends}>
                <defs>
                  <linearGradient id="pbjtFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#13B89A" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#13B89A" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="dppFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#3977D5" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#3977D5" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip formatter={(val: number) => formatIDR(val)} />
                <Area
                  type="monotone"
                  dataKey="taxableRevenue"
                  name="Omzet Kena Pajak (DPP)"
                  stroke="#3977D5"
                  fill="url(#dppFill)"
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="pbjtAmount"
                  name="Realisasi PBJT"
                  stroke="#13B89A"
                  fill="url(#pbjtFill)"
                  strokeWidth={2.5}
                />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Kontribusi per Sektor & per Kecamatan */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white rounded-[14px] border border-velora-border p-5">
          <h3 className="font-display text-sm font-extrabold text-velora-navy mb-4">
            Kontribusi PBJT per Sektor Usaha
          </h3>
          <div className="h-64">
            {!contrib || contrib.bySector.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-velora-muted">
                Belum ada data sektor.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={contrib.bySector}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(val: number) => formatIDR(val)} />
                  <Bar dataKey="pbjtAmount" name="PBJT" fill="#13B89A" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="bg-white rounded-[14px] border border-velora-border p-5">
          <h3 className="font-display text-sm font-extrabold text-velora-navy mb-4">
            Kontribusi PBJT per Kecamatan
          </h3>
          <div className="h-64">
            {!contrib || contrib.byDistrict.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-velora-muted">
                Belum ada data kecamatan.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={contrib.byDistrict}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(val: number) => formatIDR(val)} />
                  <Bar dataKey="pbjtAmount" name="PBJT" fill="#3977D5" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
