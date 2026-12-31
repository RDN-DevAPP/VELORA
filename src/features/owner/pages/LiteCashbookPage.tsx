import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Download,
  Lock,
  Plus,
  Trash2,
  Wallet,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  Input,
  Modal,
} from '@/components/ui';
import { formatIDR } from '@/lib/format';
import {
  getPresetDateBounds,
  ipcCreateCashbookEntry,
  ipcDeleteCashbookEntry,
  ipcExportLiteReportCsv,
  ipcListCashbookEntries,
  triggerCsvDownload,
} from '@/lib/ownerLiteTauri';
import type { CashbookListDto, DateRangePreset } from '@/types/ownerLite';

const EXPENSE_CATEGORIES = [
  'Belanja Bahan',
  'Listrik / Air / Internet',
  'Kemasan & Perlengkapan',
  'Gaji / Uang Makan',
  'Sewa & Operasional',
  'Lainnya',
];

const INCOME_CATEGORIES = ['Setoran Modal', 'Pendapatan Non-POS', 'Pengembalian Kas', 'Lainnya'];

export const LiteCashbookPage: React.FC = () => {
  const [preset, setPreset] = useState<DateRangePreset>('last7');
  const [typeFilter, setTypeFilter] = useState<'all' | 'in' | 'out'>('all');
  const [data, setData] = useState<CashbookListDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Modal Tambah Entri Kas
  const [modalType, setModalType] = useState<'in' | 'out' | null>(null);
  const [category, setCategory] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const loadCashbook = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const bounds = getPresetDateBounds(preset);
      const res = await ipcListCashbookEntries({
        ...bounds,
        entryType: typeFilter === 'all' ? undefined : typeFilter,
      });
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [preset, typeFilter]);

  useEffect(() => {
    void loadCashbook();
  }, [loadCashbook]);

  const openModal = (entryType: 'in' | 'out') => {
    setModalType(entryType);
    setCategory(entryType === 'out' ? EXPENSE_CATEGORIES[0] : INCOME_CATEGORIES[0]);
    setAmount('');
    setNote('');
  };

  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalType) return;
    const numAmount = Number.parseFloat(amount || '0');
    if (Number.isNaN(numAmount) || numAmount <= 0) {
      setError('Nominal harus lebih besar dari 0.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await ipcCreateCashbookEntry({
        entryType: modalType,
        category,
        amount: numAmount,
        note: note.trim(),
      });
      setModalType(null);
      await loadCashbook();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteEntry = async (id: string) => {
    try {
      await ipcDeleteCashbookEntry(id);
      await loadCashbook();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleExportCsv = async () => {
    try {
      const bounds = getPresetDateBounds(preset);
      const csv = await ipcExportLiteReportCsv({ reportType: 'cashbook', ...bounds });
      triggerCsvDownload(csv, `velora-buku-kas-${bounds.dateFrom}_${bounds.dateTo}.csv`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="space-y-5">
      {/* Privacy Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-velora-teal-soft border border-velora-teal/25 text-xs font-semibold text-[#0B806B]">
          <Lock className="h-3.5 w-3.5" />
          <span>Data Keuangan Privat (Tersimpan Lokal — Tidak Pernah Dikirim ke Server Pemda)</span>
        </div>

        <div className="grid grid-cols-3 gap-1.5 sm:gap-2 w-full lg:w-auto">
          <Button
            variant="outline"
            size="sm"
            fullWidth
            className="h-10 px-2 sm:px-3.5"
            leftIcon={<Download className="h-3.5 w-3.5" />}
            onClick={() => void handleExportCsv()}
          >
            <span className="truncate">CSV</span>
          </Button>
          <Button
            variant="secondary"
            size="sm"
            fullWidth
            className="h-10 px-2 sm:px-3.5"
            leftIcon={<Plus className="h-3.5 w-3.5" />}
            onClick={() => openModal('in')}
          >
            <span className="truncate">Masuk</span>
          </Button>
          <Button
            variant="primary"
            size="sm"
            fullWidth
            className="h-10 px-2 sm:px-3.5"
            leftIcon={<Plus className="h-3.5 w-3.5" />}
            onClick={() => openModal('out')}
          >
            <span className="truncate">Keluar</span>
          </Button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-[12px] bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* 3 Kartu Ringkasan */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card elevated className="border-velora-teal/30">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-velora-muted">Total Kas Masuk</span>
            <ArrowDownLeft className="h-4 w-4 text-velora-teal" />
          </div>
          <p className="font-display text-2xl font-extrabold text-velora-navy tabular-nums-velora">
            {formatIDR(data?.totalIn ?? 0)}
          </p>
          <p className="text-[11px] text-velora-muted mt-1">Gabungan POS + pemasukan manual</p>
        </Card>

        <Card elevated>
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-velora-muted">Total Kas Keluar</span>
            <ArrowUpRight className="h-4 w-4 text-amber-600" />
          </div>
          <p className="font-display text-2xl font-extrabold text-velora-navy tabular-nums-velora">
            {formatIDR(data?.totalOut ?? 0)}
          </p>
          <p className="text-[11px] text-velora-muted mt-1">Belanja bahan & biaya operasional</p>
        </Card>

        <Card elevated className="bg-velora-navy text-white border-0">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-white/75">Saldo Kas Periode Ini</span>
            <Wallet className="h-4 w-4 text-velora-teal" />
          </div>
          <p className="font-display text-2xl font-extrabold tabular-nums-velora">
            {formatIDR(data?.netBalance ?? 0)}
          </p>
          <p className="text-[11px] text-white/65 mt-1">Kas Masuk dikurangi Kas Keluar</p>
        </Card>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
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
                preset === p.id ? 'bg-velora-navy text-white' : 'text-velora-slate hover:bg-velora-cloud'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="inline-flex items-center gap-1 p-1 rounded-[12px] bg-white border border-velora-border">
          {(
            [
              { id: 'all', label: 'Semua' },
              { id: 'in', label: 'Kas Masuk' },
              { id: 'out', label: 'Kas Keluar' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setTypeFilter(f.id)}
              className={`px-3 py-1.5 rounded-[8px] text-xs font-bold ${
                typeFilter === f.id
                  ? 'bg-velora-teal text-velora-navy'
                  : 'text-velora-slate hover:bg-velora-cloud'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Tabel Mutasi Kas */}
      <Card elevated padding="none" className="overflow-hidden">
        {loading ? (
          <div className="py-12 text-center text-xs text-velora-muted">Memuat buku kas...</div>
        ) : !data || data.entries.length === 0 ? (
          <div className="py-12 text-center text-xs text-velora-muted">
            Belum ada mutasi kas pada periode ini.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-velora-cloud/80 border-b border-velora-border text-[11px] font-bold uppercase tracking-wider text-velora-muted">
                  <th className="py-3.5 px-4">Waktu</th>
                  <th className="py-3.5 px-4">Sumber</th>
                  <th className="py-3.5 px-4">Kategori & Catatan</th>
                  <th className="py-3.5 px-4 text-right">Nominal</th>
                  <th className="py-3.5 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-velora-border/70 text-xs">
                {data.entries.map((entry) => {
                  const isIn = entry.entryType === 'in';
                  return (
                    <tr key={entry.id} className="hover:bg-velora-cloud/40">
                      <td className="py-3.5 px-4 text-velora-slate tabular-nums-velora whitespace-nowrap">
                        {new Date(entry.createdAt).toLocaleString('id-ID', {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>
                      <td className="py-3.5 px-4">
                        <Badge variant={entry.source === 'pos' ? 'blue' : 'neutral'} size="sm">
                          {entry.source === 'pos' ? 'POS' : 'Manual'}
                        </Badge>
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="font-bold text-velora-navy">{entry.category}</p>
                        {entry.note && <p className="text-[11px] text-velora-muted">{entry.note}</p>}
                      </td>
                      <td
                        className={`py-3.5 px-4 text-right font-display font-extrabold tabular-nums-velora whitespace-nowrap ${
                          isIn ? 'text-velora-teal' : 'text-rose-600'
                        }`}
                      >
                        {isIn ? '+' : '-'}
                        {formatIDR(entry.amount)}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        {entry.isDeletable ? (
                          <button
                            type="button"
                            onClick={() => void handleDeleteEntry(entry.id)}
                            className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50"
                            title="Hapus entri manual"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        ) : (
                          <span className="text-[11px] text-velora-muted italic">Otomatis</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Modal Tambah Pengeluaran / Pemasukan */}
      <Modal
        open={Boolean(modalType)}
        onClose={() => setModalType(null)}
        title={modalType === 'out' ? 'Catat Pengeluaran Operasional' : 'Catat Pemasukan Non-POS'}
        description="Tersimpan 100% privat lokal di perangkat Owner dan tidak pernah dikirim ke Server Pemda."
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSaveEntry} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-velora-navy mb-1.5">Kategori</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full h-11 px-3.5 rounded-[10px] border border-velora-border bg-white text-sm text-velora-navy focus:outline-none focus:border-velora-blue"
            >
              {(modalType === 'out' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES).map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <Input
            label="Nominal (Rp) *"
            type="number"
            min="1"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="text-lg font-bold tabular-nums-velora"
            required
          />

          <Input
            label="Catatan"
            placeholder="Misal: Beli susu UHT 10 liter & es batu"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />

          <div className="pt-2 grid grid-cols-2 gap-2.5 w-full">
            <Button variant="outline" fullWidth onClick={() => setModalType(null)}>
              Batal
            </Button>
            <Button type="submit" variant="primary" fullWidth isLoading={saving}>
              Simpan ke Buku Kas
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
