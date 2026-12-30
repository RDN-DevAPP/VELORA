import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Download,
  FileCheck2,
  Landmark,
  ReceiptText,
} from 'lucide-react';
import { Badge, Button, Card, Input, Modal } from '@/components/ui';
import { formatIDR, formatPercent } from '@/lib/format';
import { triggerCsvDownload } from '@/lib/ownerLiteTauri';
import {
  ipcExportPbjtReportCsv,
  ipcGetTaxWalletSummary,
  ipcListPbjtFilings,
  ipcUpsertPbjtFiling,
} from '@/lib/taxSyncTauri';
import { useAppStore } from '@/store/useAppStore';
import type { PbjtFilingDto, PbjtFilingStatus, TaxWalletSummaryDto } from '@/types/taxSync';

function statusBadgeMeta(status: string): { label: string; variant: 'neutral' | 'blue' | 'teal' } {
  if (status === 'paid') return { label: 'Lunas', variant: 'teal' };
  if (status === 'reported') return { label: 'Sudah Lapor', variant: 'blue' };
  return { label: 'Belum Lapor', variant: 'neutral' };
}

export const VeloraTaxPage: React.FC = () => {
  const { selectedOutletId } = useAppStore();
  const outletOpt = selectedOutletId === 'all' ? null : selectedOutletId;

  const currentMonthDefault = new Date().toISOString().slice(0, 7);
  const [periodMonth, setPeriodMonth] = useState(currentMonthDefault);
  const [summary, setSummary] = useState<TaxWalletSummaryDto | null>(null);
  const [filings, setFilings] = useState<PbjtFilingDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Modal Catat Kode Billing / Tandai Lunas
  const [filingModalOpen, setFilingModalOpen] = useState(false);
  const [targetPeriod, setTargetPeriod] = useState(currentMonthDefault);
  const [billingCode, setBillingCode] = useState('');
  const [filingStatus, setFilingStatus] = useState<PbjtFilingStatus>('reported');
  const [filingNote, setFilingNote] = useState('');
  const [recordCashbook, setRecordCashbook] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [sum, list] = await Promise.all([
        ipcGetTaxWalletSummary({ outletId: outletOpt, periodMonth }),
        ipcListPbjtFilings(outletOpt),
      ]);
      setSummary(sum);
      setFilings(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [outletOpt, periodMonth]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openFilingModal = (period: string, existing?: PbjtFilingDto | null) => {
    setTargetPeriod(period);
    setBillingCode(existing?.billingCode ?? '');
    setFilingStatus((existing?.status as PbjtFilingStatus) || 'reported');
    setFilingNote(existing?.note ?? '');
    setRecordCashbook(true);
    setFilingModalOpen(true);
  };

  const handleSaveFiling = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await ipcUpsertPbjtFiling({
        outletId: outletOpt ?? undefined,
        periodMonth: targetPeriod,
        billingCode: billingCode.trim(),
        status: filingStatus,
        note: filingNote.trim(),
        recordCashbook: filingStatus === 'paid' ? recordCashbook : false,
      });
      setFilingModalOpen(false);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleExportCsv = async () => {
    try {
      const csv = await ipcExportPbjtReportCsv({ outletId: outletOpt, periodMonth });
      triggerCsvDownload(csv, `velora-pbjt-sptpd-${periodMonth}.csv`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const currentStatus = summary?.currentFiling?.status ?? 'draft';
  const currentMeta = statusBadgeMeta(currentStatus);

  return (
    <div className="space-y-6">
      {error && (
        <div className="p-3.5 rounded-[12px] bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Hero Card: Tax Wallet PBJT (Digital Blue #3977D5) */}
      <Card
        elevated
        padding="lg"
        className="bg-gradient-to-br from-[#3977D5] via-[#2F68BF] to-[#142B4A] text-white border-0"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="navy" size="sm" className="bg-white/15 text-white ring-0">
                <Landmark className="h-3 w-3" /> VELORA TAX WALLET
              </Badge>
              <Badge variant="navy" size="sm" className="bg-white/15 text-white ring-0">
                Sektor: {summary?.pbjtSector || 'Makanan & Minuman'}
              </Badge>
              <Badge variant="navy" size="sm" className="bg-white/15 text-white ring-0 tabular-nums-velora">
                Tarif {formatPercent(summary?.pbjtRate ?? 10)} ({summary?.pbjtMode || 'exclusive'})
              </Badge>
            </div>
            <p className="text-xs text-white/80 font-medium pt-1">
              Dana Titipan PBJT Siap Setor ({summary?.outletLabel || 'Outlet'})
            </p>
            <p className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight tabular-nums-velora">
              {formatIDR(summary?.activeTaxWalletBalance ?? 0)}
            </p>
            <p className="text-xs text-white/75 tabular-nums-velora">
              NPWPD: <strong>{summary?.npwpd || 'Belum diisi (atur di Koneksi Server Pemda)'}</strong>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <div className="flex items-center gap-2 px-3 h-10 rounded-[10px] bg-white/15 border border-white/25">
              <Calendar className="h-4 w-4 text-white/80" />
              <input
                type="month"
                value={periodMonth}
                onChange={(e) => setPeriodMonth(e.target.value)}
                className="bg-transparent text-xs font-bold text-white focus:outline-none tabular-nums-velora"
              />
            </div>
            <Button
              variant="outline"
              className="bg-white/15 border-white/30 text-white hover:bg-white/25"
              leftIcon={<Download className="h-4 w-4" />}
              onClick={() => void handleExportCsv()}
            >
              Ekspor Lampiran CSV
            </Button>
          </div>
        </div>
      </Card>

      {/* Ringkasan Bulan Terpilih */}
      <Card elevated padding="lg">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-velora-border">
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 rounded-xl bg-velora-blue-soft text-velora-blue flex items-center justify-center shrink-0">
              <ReceiptText className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-display text-base font-extrabold text-velora-navy">
                  Rekap PBJT Periode {periodMonth}
                </h2>
                <Badge variant={currentMeta.variant} size="sm">
                  {currentMeta.label}
                </Badge>
              </div>
              <p className="text-xs text-velora-muted mt-0.5 tabular-nums-velora">
                {summary?.transactionCount ?? 0} transaksi lunas tercatat pada periode ini
              </p>
            </div>
          </div>

          <Button
            variant="primary"
            leftIcon={<FileCheck2 className="h-4 w-4" />}
            onClick={() => openFilingModal(periodMonth, summary?.currentFiling)}
          >
            Catat Kode Billing / Tandai Lunas
          </Button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-5 tabular-nums-velora">
          <div className="p-4 rounded-[12px] bg-velora-cloud border border-velora-border">
            <span className="text-xs text-velora-muted block mb-1">
              DPP (Omzet Kena Pajak)
            </span>
            <p className="font-display text-xl font-extrabold text-velora-navy">
              {formatIDR(summary?.totalTaxableSales ?? 0)}
            </p>
          </div>
          <div className="p-4 rounded-[12px] bg-velora-blue-soft/60 border border-velora-blue/25">
            <span className="text-xs text-velora-blue font-semibold block mb-1">
              Estimasi PBJT Terutang
            </span>
            <p className="font-display text-xl font-extrabold text-velora-navy">
              {formatIDR(summary?.pbjtDue ?? 0)}
            </p>
          </div>
          <div className="p-4 rounded-[12px] bg-velora-cloud border border-velora-border">
            <span className="text-xs text-velora-muted block mb-1">ID Billing Bapenda</span>
            <p className="font-display text-base font-bold text-velora-navy truncate">
              {summary?.currentFiling?.billingCode || 'Belum dicatat'}
            </p>
          </div>
        </div>
      </Card>

      {/* Tabel Riwayat PBJT Bulanan */}
      <Card elevated padding="none" className="overflow-hidden">
        <div className="px-5 py-4 border-b border-velora-border">
          <h3 className="font-display text-sm font-extrabold text-velora-navy">
            Riwayat Pelaporan & Setoran PBJT Bulanan
          </h3>
        </div>

        {loading ? (
          <div className="py-12 text-center text-xs text-velora-muted">Memuat riwayat PBJT...</div>
        ) : filings.length === 0 ? (
          <div className="py-12 text-center text-xs text-velora-muted">
            Belum ada riwayat PBJT bulanan. Transaksi POS otomatis membentuk rekap PBJT per bulan.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-velora-cloud/80 border-b border-velora-border text-[11px] font-bold uppercase tracking-wider text-velora-muted">
                  <th className="py-3.5 px-4">Periode</th>
                  <th className="py-3.5 px-4">Outlet</th>
                  <th className="py-3.5 px-4 text-right">DPP (Omzet)</th>
                  <th className="py-3.5 px-4 text-right">PBJT Terutang</th>
                  <th className="py-3.5 px-4">Kode Billing</th>
                  <th className="py-3.5 px-4 text-center">Status</th>
                  <th className="py-3.5 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-velora-border/70 text-xs tabular-nums-velora">
                {filings.map((f) => {
                  const meta = statusBadgeMeta(f.status);
                  return (
                    <tr key={f.id} className="hover:bg-velora-cloud/40">
                      <td className="py-3.5 px-4 font-display font-bold text-velora-navy">
                        {f.periodMonth}
                      </td>
                      <td className="py-3.5 px-4 text-velora-slate">{f.outletName}</td>
                      <td className="py-3.5 px-4 text-right">{formatIDR(f.totalTaxableSales)}</td>
                      <td className="py-3.5 px-4 text-right font-bold text-velora-blue">
                        {formatIDR(f.pbjtDue)}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-[11px] text-velora-slate">
                        {f.billingCode || '-'}
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <Badge variant={meta.variant} size="sm">
                          {meta.label}
                        </Badge>
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => openFilingModal(f.periodMonth, f)}
                        >
                          Perbarui
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Modal Catat Kode Billing / Tandai Lunas */}
      <Modal
        open={filingModalOpen}
        onClose={() => setFilingModalOpen(false)}
        title={`Pelaporan & Setoran PBJT — ${targetPeriod}`}
        description="Catat ID Billing dari Bapenda dan perbarui status penyetoran SPTPD bulanan."
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSaveFiling} className="space-y-4">
          <Input
            label="ID Billing / Kode Bayar Bapenda"
            placeholder="Contoh: 3273202612000189"
            value={billingCode}
            onChange={(e) => setBillingCode(e.target.value)}
            className="font-mono tabular-nums-velora"
          />

          <div>
            <label className="block text-xs font-semibold text-velora-navy mb-1.5">
              Status Pelaporan SPTPD
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'draft', label: 'Belum Lapor' },
                  { id: 'reported', label: 'Sudah Lapor' },
                  { id: 'paid', label: 'Lunas' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setFilingStatus(opt.id)}
                  className={`py-2.5 rounded-[10px] border-2 text-xs font-bold ${
                    filingStatus === opt.id
                      ? 'border-velora-teal bg-velora-teal-soft text-velora-navy'
                      : 'border-velora-border bg-white text-velora-slate'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {filingStatus === 'paid' && (
            <label className="flex items-start gap-2.5 p-3 rounded-[10px] bg-velora-cloud border border-velora-border text-xs text-velora-navy cursor-pointer">
              <input
                type="checkbox"
                checked={recordCashbook}
                onChange={(e) => setRecordCashbook(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded text-velora-teal"
              />
              <span>
                Catat otomatis pengeluaran <strong>Setoran PBJT</strong> di Buku Kas Harian lokal
                agar saldo kas Owner tetap akurat.
              </span>
            </label>
          )}

          <Input
            label="Catatan (Opsional)"
            placeholder="Misal: Dibayar via Bank Daerah / QRIS Bapenda"
            value={filingNote}
            onChange={(e) => setFilingNote(e.target.value)}
          />

          <div className="pt-2 flex justify-end gap-2.5">
            <Button variant="outline" onClick={() => setFilingModalOpen(false)}>
              Batal
            </Button>
            <Button
              type="submit"
              variant="primary"
              isLoading={saving}
              leftIcon={<CheckCircle2 className="h-4 w-4" />}
            >
              Simpan Status PBJT
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
