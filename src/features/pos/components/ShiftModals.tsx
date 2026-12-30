import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  Banknote,
  Lock,
  PlusCircle,
} from 'lucide-react';
import { Badge, Button, Input, Modal } from '@/components/ui';
import { formatIDR } from '@/lib/format';
import {
  ipcCloseShift,
  ipcGetShiftSummary,
  ipcOpenShift,
  ipcRecordShiftCash,
} from '@/lib/posTauri';
import type { ShiftDto, ShiftSummaryDto } from '@/types/pos';

interface OpenShiftModalProps {
  open: boolean;
  cashierId: string;
  cashierName: string;
  onShiftOpened: (shift: ShiftDto) => void;
  onLogout: () => void;
}

export const OpenShiftModal: React.FC<OpenShiftModalProps> = ({
  open,
  cashierId,
  cashierName,
  onShiftOpened,
  onLogout,
}) => {
  const [openingCash, setOpeningCash] = useState('200000');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleOpen = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number.parseFloat(openingCash || '0');
    if (Number.isNaN(amount) || amount < 0) {
      setError('Masukkan nominal modal awal kas yang valid.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const shift = await ipcOpenShift(cashierId, amount);
      onShiftOpened(shift);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onLogout}
      title="Buka Shift Kasir"
      description={`Kasir: ${cashierName} — Wajib isi modal awal kas laci sebelum bertransaksi.`}
      maxWidthClass="max-w-md"
    >
      <form onSubmit={handleOpen} className="space-y-4">
        {error && (
          <div className="p-3 rounded-[10px] bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <Input
          label="Modal Awal Kas Laci (Rp) *"
          type="number"
          min="0"
          step="1000"
          value={openingCash}
          onChange={(e) => setOpeningCash(e.target.value)}
          leftAdornment={<Banknote className="h-4 w-4" />}
          className="text-lg font-bold tabular-nums-velora"
          required
        />

        <div className="grid grid-cols-3 gap-2">
          {[100000, 200000, 500000].map((val) => (
            <button
              key={val}
              type="button"
              onClick={() => setOpeningCash(String(val))}
              className="py-2 rounded-[8px] border border-velora-border bg-velora-cloud hover:bg-slate-200/70 text-xs font-bold text-velora-navy tabular-nums-velora"
            >
              {formatIDR(val)}
            </button>
          ))}
        </div>

        <div className="pt-2 flex items-center justify-end gap-2.5">
          <Button variant="outline" onClick={onLogout}>
            Ganti Kasir
          </Button>
          <Button type="submit" variant="primary" isLoading={loading}>
            Mulai Shift & Buka Kasir
          </Button>
        </div>
      </form>
    </Modal>
  );
};

interface CloseShiftModalProps {
  open: boolean;
  shiftId: string | null;
  onClose: () => void;
  onShiftClosed: (summary: ShiftSummaryDto) => void;
}

export const CloseShiftModal: React.FC<CloseShiftModalProps> = ({
  open,
  shiftId,
  onClose,
  onShiftClosed,
}) => {
  const [summary, setSummary] = useState<ShiftSummaryDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [actualCash, setActualCash] = useState('');
  const [closing, setClosing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Form Kas Kecil
  const [mvType, setMvType] = useState<'in' | 'out'>('out');
  const [mvAmount, setMvAmount] = useState('');
  const [mvNote, setMvNote] = useState('');
  const [savingMv, setSavingMv] = useState(false);

  useEffect(() => {
    if (!open || !shiftId) return;
    setLoading(true);
    setError(null);
    ipcGetShiftSummary(shiftId)
      .then((res) => {
        setSummary(res);
        setActualCash(String(res.expectedCash));
      })
      .catch((err) => setError(err instanceof Error ? err.message : String(err)))
      .finally(() => setLoading(false));
  }, [open, shiftId]);

  const handleRecordMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shiftId) return;
    const amt = Number.parseFloat(mvAmount);
    if (Number.isNaN(amt) || amt <= 0) {
      setError('Nominal kas kecil harus lebih besar dari 0.');
      return;
    }
    setSavingMv(true);
    setError(null);
    try {
      const updated = await ipcRecordShiftCash(
        shiftId,
        mvType,
        amt,
        mvNote.trim() || (mvType === 'in' ? 'Kas Masuk' : 'Kas Keluar')
      );
      setSummary(updated);
      setActualCash(String(updated.expectedCash));
      setMvAmount('');
      setMvNote('');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingMv(false);
    }
  };

  const handleCloseShift = async () => {
    if (!shiftId) return;
    const actual = Number.parseFloat(actualCash || '0');
    if (Number.isNaN(actual) || actual < 0) {
      setError('Masukkan nominal uang fisik yang valid.');
      return;
    }
    setClosing(true);
    setError(null);
    try {
      const closed = await ipcCloseShift(shiftId, actual);
      onShiftClosed(closed);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setClosing(false);
    }
  };

  const parsedActual = Number.parseFloat(actualCash || '0') || 0;
  const variance = summary ? parsedActual - summary.expectedCash : 0;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Kas Kecil & Tutup Shift"
      description="Rekonsiliasi kas laci fisik vs. catatan sistem sebelum mengakhiri shift."
      maxWidthClass="max-w-2xl"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Kembali ke Kasir
          </Button>
          <Button
            variant="danger"
            isLoading={closing}
            disabled={!summary}
            leftIcon={<Lock className="h-4 w-4" />}
            onClick={() => void handleCloseShift()}
          >
            Tutup Shift Sekarang
          </Button>
        </>
      }
    >
      {loading || !summary ? (
        <div className="py-10 text-center text-xs text-velora-muted">Memuat ringkasan shift...</div>
      ) : (
        <div className="space-y-5 max-h-[70vh] overflow-y-auto pr-1">
          {error && (
            <div className="p-3 rounded-[10px] bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Ringkasan Sistem */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="p-3 rounded-[10px] bg-velora-cloud border border-velora-border">
              <span className="text-velora-muted block">Modal Awal</span>
              <strong className="font-display text-sm text-velora-navy tabular-nums-velora">
                {formatIDR(summary.shift.openingCash)}
              </strong>
            </div>
            <div className="p-3 rounded-[10px] bg-velora-teal-soft/60 border border-velora-teal/20">
              <span className="text-velora-muted block">Penjualan Tunai</span>
              <strong className="font-display text-sm text-velora-navy tabular-nums-velora">
                {formatIDR(summary.cashSales)}
              </strong>
            </div>
            <div className="p-3 rounded-[10px] bg-velora-blue-soft/60 border border-velora-blue/20">
              <span className="text-velora-muted block">Non-Tunai (QRIS/Trf)</span>
              <strong className="font-display text-sm text-velora-navy tabular-nums-velora">
                {formatIDR(summary.nonCashSales)}
              </strong>
            </div>
            <div className="p-3 rounded-[10px] bg-slate-100 border border-slate-200">
              <span className="text-velora-muted block">PBJT Shift ({summary.totalTransactions} trx)</span>
              <strong className="font-display text-sm text-velora-navy tabular-nums-velora">
                {formatIDR(summary.totalPbjt)}
              </strong>
            </div>
          </div>

          {/* Form Kas Kecil Masuk / Keluar */}
          <div className="p-4 rounded-[12px] bg-velora-cloud border border-velora-border space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-velora-navy">Catat Kas Kecil Shift</span>
              <div className="flex items-center gap-2 text-[11px] tabular-nums-velora">
                <Badge variant="teal" size="sm">
                  Masuk: {formatIDR(summary.cashIn)}
                </Badge>
                <Badge variant="amber" size="sm">
                  Keluar: {formatIDR(summary.cashOut)}
                </Badge>
              </div>
            </div>

            <form onSubmit={handleRecordMovement} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <div className="sm:col-span-3 flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setMvType('in')}
                  className={`flex-1 h-11 rounded-[10px] text-xs font-bold inline-flex items-center justify-center gap-1 border ${
                    mvType === 'in'
                      ? 'bg-velora-teal text-white border-velora-teal'
                      : 'bg-white text-velora-slate border-velora-border'
                  }`}
                >
                  <ArrowDownCircle className="h-3.5 w-3.5" /> Masuk
                </button>
                <button
                  type="button"
                  onClick={() => setMvType('out')}
                  className={`flex-1 h-11 rounded-[10px] text-xs font-bold inline-flex items-center justify-center gap-1 border ${
                    mvType === 'out'
                      ? 'bg-amber-600 text-white border-amber-600'
                      : 'bg-white text-velora-slate border-velora-border'
                  }`}
                >
                  <ArrowUpCircle className="h-3.5 w-3.5" /> Keluar
                </button>
              </div>
              <div className="sm:col-span-3">
                <Input
                  type="number"
                  min="1"
                  placeholder="Nominal (Rp)"
                  value={mvAmount}
                  onChange={(e) => setMvAmount(e.target.value)}
                  className="tabular-nums-velora"
                />
              </div>
              <div className="sm:col-span-4">
                <Input
                  placeholder="Catatan (misal Beli es batu)"
                  value={mvNote}
                  onChange={(e) => setMvNote(e.target.value)}
                />
              </div>
              <div className="sm:col-span-2">
                <Button
                  type="submit"
                  variant="secondary"
                  fullWidth
                  className="h-11"
                  isLoading={savingMv}
                  leftIcon={<PlusCircle className="h-4 w-4" />}
                >
                  Catat
                </Button>
              </div>
            </form>
          </div>

          {/* Perhitungan Kas Fisik vs Sistem */}
          <div className="p-4 rounded-[12px] bg-white border-2 border-velora-navy/15 space-y-3">
            <div className="flex items-center justify-between text-sm">
              <span className="font-semibold text-velora-slate">Kas Seharusnya (Expected Cash)</span>
              <span className="font-display text-lg font-extrabold text-velora-navy tabular-nums-velora">
                {formatIDR(summary.expectedCash)}
              </span>
            </div>

            <Input
              label="Uang Fisik di Laci Saat Ini (Actual Cash) *"
              type="number"
              min="0"
              value={actualCash}
              onChange={(e) => setActualCash(e.target.value)}
              leftAdornment={<Banknote className="h-4 w-4" />}
              className="text-lg font-bold tabular-nums-velora"
            />

            <div className="flex items-center justify-between pt-2 border-t border-velora-border text-xs">
              <span className="font-semibold text-velora-muted">Selisih Kas (Variance)</span>
              <span
                className={`font-display text-base font-extrabold tabular-nums-velora ${
                  variance === 0
                    ? 'text-velora-teal'
                    : variance > 0
                    ? 'text-velora-blue'
                    : 'text-rose-600'
                }`}
              >
                {variance > 0 ? '+' : ''}
                {formatIDR(variance)} {variance === 0 ? '(Sesuai)' : variance > 0 ? '(Lebih)' : '(Kurang)'}
              </span>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
};
