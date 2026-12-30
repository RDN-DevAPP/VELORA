import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Download,
  FileBarChart2,
  Info,
  Wallet,
} from 'lucide-react';
import { Badge, Button, Card } from '@/components/ui';
import { formatIDR, formatPercent } from '@/lib/format';
import { getPresetDateBounds, triggerCsvDownload } from '@/lib/ownerLiteTauri';
import {
  ipcExportProFinancialCsv,
  ipcGetCashflowReport,
  ipcGetProfitLossReport,
} from '@/lib/ownerProTauri';
import { useAppStore } from '@/store/useAppStore';
import type { DateRangePreset } from '@/types/ownerLite';
import type { CashflowReportDto, ProfitLossReportDto } from '@/types/ownerPro';

export const ProFinancePage: React.FC = () => {
  const { selectedOutletId } = useAppStore();
  const outletOpt = selectedOutletId === 'all' ? null : selectedOutletId;

  const [activeTab, setActiveTab] = useState<'pnl' | 'cashflow'>('pnl');
  const [preset, setPreset] = useState<DateRangePreset>('month');
  const [pnl, setPnl] = useState<ProfitLossReportDto | null>(null);
  const [cashflow, setCashflow] = useState<CashflowReportDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const bounds = getPresetDateBounds(preset);
      const [pnlRes, cfRes] = await Promise.all([
        ipcGetProfitLossReport({ outletId: outletOpt, ...bounds }),
        ipcGetCashflowReport({ outletId: outletOpt, ...bounds }),
      ]);
      setPnl(pnlRes);
      setCashflow(cfRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [outletOpt, preset]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  const handleExportCsv = async () => {
    try {
      const bounds = getPresetDateBounds(preset);
      const csv = await ipcExportProFinancialCsv({
        reportType: activeTab,
        outletId: outletOpt,
        ...bounds,
      });
      triggerCsvDownload(csv, `velora-${activeTab}-${bounds.dateFrom}_${bounds.dateTo}.csv`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-[12px] bg-white border border-velora-border">
          <button
            type="button"
            onClick={() => setActiveTab('pnl')}
            className={`px-4 py-2 rounded-[9px] text-xs font-bold inline-flex items-center gap-1.5 ${
              activeTab === 'pnl'
                ? 'bg-velora-navy text-white'
                : 'text-velora-slate hover:bg-velora-cloud'
            }`}
          >
            <FileBarChart2 className="h-4 w-4" />
            Laba Rugi (P&L)
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('cashflow')}
            className={`px-4 py-2 rounded-[9px] text-xs font-bold inline-flex items-center gap-1.5 ${
              activeTab === 'cashflow'
                ? 'bg-velora-navy text-white'
                : 'text-velora-slate hover:bg-velora-cloud'
            }`}
          >
            <Wallet className="h-4 w-4" />
            Arus Kas (Cashflow)
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 p-1 rounded-[12px] bg-white border border-velora-border">
            {(
              [
                { id: 'today', label: 'Hari Ini' },
                { id: 'last7', label: '7 Hari' },
                { id: 'month', label: 'Bulan Ini' },
              ] as const
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPreset(p.id)}
                className={`px-3 py-1.5 rounded-[8px] text-xs font-bold ${
                  preset === p.id
                    ? 'bg-velora-teal text-velora-navy'
                    : 'text-velora-slate hover:bg-velora-cloud'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <Button
            variant="outline"
            size="sm"
            leftIcon={<Download className="h-4 w-4" />}
            onClick={() => void handleExportCsv()}
          >
            Ekspor CSV
          </Button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-[12px] bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <Card className="py-12 text-center text-xs text-velora-muted">
          Menghitung laporan keuangan...
        </Card>
      ) : activeTab === 'pnl' && pnl ? (
        /* TAB 1: LAPORAN LABA RUGI (P&L) */
        <div className="space-y-4">
          <div className="p-3.5 rounded-[12px] bg-velora-blue-soft/70 border border-velora-blue/25 text-xs text-velora-navy flex items-start gap-2.5">
            <Info className="h-4 w-4 text-velora-blue shrink-0 mt-0.5" />
            <span>
              <strong>Catatan Transparansi Pajak:</strong> Dana Titipan PBJT (
              <strong className="tabular-nums-velora">{formatIDR(pnl.pbjtCollected)}</strong>) tidak
              dihitung sebagai pendapatan usaha. Laporan ini bersifat 100% privat di perangkat Owner.
            </span>
          </div>

          <Card elevated padding="lg" className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-velora-border">
              <div>
                <h2 className="font-display text-lg font-extrabold text-velora-navy">
                  Laporan Laba Rugi (Profit & Loss)
                </h2>
                <p className="text-xs text-velora-muted">
                  Cakupan: <strong>{pnl.outletLabel}</strong>
                </p>
              </div>
              <Badge
                variant={pnl.netProfit >= 0 ? 'teal' : 'danger'}
                className="tabular-nums-velora"
              >
                Net Margin: {formatPercent(pnl.netProfitMarginPercent)}
              </Badge>
            </div>

            <div className="space-y-3 text-sm tabular-nums-velora">
              <div className="flex justify-between items-center py-2">
                <span className="font-bold text-velora-navy">Pendapatan Bersih (Net Revenue)</span>
                <span className="font-display font-extrabold text-velora-navy">
                  {formatIDR(pnl.netRevenue)}
                </span>
              </div>

              <div className="flex justify-between items-center py-2 text-velora-slate pl-4 border-l-2 border-amber-300">
                <span>Harga Pokok Penjualan (HPP / COGS)</span>
                <span className="text-rose-600 font-semibold">-{formatIDR(pnl.cogs)}</span>
              </div>

              <div className="flex justify-between items-center py-3 px-4 rounded-[10px] bg-velora-cloud font-bold text-velora-navy">
                <span>Laba Kotor (Gross Profit)</span>
                <span className="font-display text-base font-extrabold">
                  {formatIDR(pnl.grossProfit)}
                </span>
              </div>

              {/* Rincian Beban Operasional */}
              <div className="pt-2 space-y-1.5">
                <p className="text-xs font-bold uppercase tracking-wider text-velora-muted">
                  Beban Operasional (OpEx)
                </p>
                {pnl.opexBreakdown.length === 0 ? (
                  <p className="text-xs text-velora-muted pl-4">
                    Tidak ada beban operasional tercatat pada periode ini.
                  </p>
                ) : (
                  pnl.opexBreakdown.map((op) => (
                    <div
                      key={op.category}
                      className="flex justify-between items-center py-1.5 pl-4 text-xs text-velora-slate border-l-2 border-slate-200"
                    >
                      <span>{op.category}</span>
                      <span className="text-rose-600 font-semibold">-{formatIDR(op.amount)}</span>
                    </div>
                  ))
                )}
                <div className="flex justify-between items-center py-2 text-xs font-bold text-velora-slate border-t border-velora-border/70">
                  <span>Total Beban Operasional</span>
                  <span className="text-rose-600">-{formatIDR(pnl.totalOpex)}</span>
                </div>
              </div>

              {/* Laba Bersih */}
              <div
                className={`flex justify-between items-center p-4 rounded-[12px] ${
                  pnl.netProfit >= 0
                    ? 'bg-velora-navy text-white'
                    : 'bg-rose-600 text-white'
                }`}
              >
                <div>
                  <span className="font-display text-base font-extrabold block">
                    Laba Bersih (Net Profit)
                  </span>
                  <span className="text-[11px] text-white/75">
                    Margin: {formatPercent(pnl.netProfitMarginPercent)}
                  </span>
                </div>
                <span className="font-display text-2xl font-extrabold text-velora-teal">
                  {formatIDR(pnl.netProfit)}
                </span>
              </div>
            </div>
          </Card>
        </div>
      ) : cashflow ? (
        /* TAB 2: ARUS KAS (CASHFLOW) */
        <div className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Card elevated className="border-velora-teal/30">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-velora-muted">Total Arus Kas Masuk</span>
                <ArrowDownLeft className="h-4 w-4 text-velora-teal" />
              </div>
              <p className="font-display text-2xl font-extrabold text-velora-navy tabular-nums-velora">
                {formatIDR(cashflow.totalIn)}
              </p>
            </Card>
            <Card elevated>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-velora-muted">Total Arus Kas Keluar</span>
                <ArrowUpRight className="h-4 w-4 text-rose-600" />
              </div>
              <p className="font-display text-2xl font-extrabold text-velora-navy tabular-nums-velora">
                {formatIDR(cashflow.totalOut)}
              </p>
            </Card>
            <Card elevated className="bg-velora-navy text-white border-0">
              <span className="text-xs font-semibold text-white/75 block mb-2">
                Arus Kas Bersih ({cashflow.outletLabel})
              </span>
              <p className="font-display text-2xl font-extrabold text-velora-teal tabular-nums-velora">
                {formatIDR(cashflow.netCashflow)}
              </p>
            </Card>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card elevated padding="lg" className="space-y-3">
              <h3 className="font-display text-sm font-extrabold text-velora-navy">
                Rincian Kas Masuk
              </h3>
              {cashflow.inflows.map((line) => (
                <div
                  key={line.label}
                  className="flex justify-between py-2.5 border-b border-velora-border/70 text-xs tabular-nums-velora"
                >
                  <span className="text-velora-slate">{line.label}</span>
                  <strong className="text-velora-teal">+{formatIDR(line.amount)}</strong>
                </div>
              ))}
            </Card>

            <Card elevated padding="lg" className="space-y-3">
              <h3 className="font-display text-sm font-extrabold text-velora-navy">
                Rincian Kas Keluar
              </h3>
              {cashflow.outflows.map((line) => (
                <div
                  key={line.label}
                  className="flex justify-between py-2.5 border-b border-velora-border/70 text-xs tabular-nums-velora"
                >
                  <span className="text-velora-slate">{line.label}</span>
                  <strong className="text-rose-600">-{formatIDR(line.amount)}</strong>
                </div>
              ))}
            </Card>
          </div>
        </div>
      ) : null}
    </div>
  );
};
