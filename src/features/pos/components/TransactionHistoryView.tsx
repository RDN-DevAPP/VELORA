import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  KeyRound,
  Printer,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
} from 'lucide-react';
import { Badge, Button, Card, Input, Modal } from '@/components/ui';
import { formatIDR } from '@/lib/format';
import { ipcListTodayTransactions, ipcVoidOrRefundTransaction } from '@/lib/posTauri';
import type { TransactionReceiptDto } from '@/types/pos';

interface TransactionHistoryViewProps {
  shiftId?: string;
  onReprintReceipt: (tx: TransactionReceiptDto) => void;
  onVoidCompleted: () => void;
}

export const TransactionHistoryView: React.FC<TransactionHistoryViewProps> = ({
  shiftId,
  onReprintReceipt,
  onVoidCompleted,
}) => {
  const [transactions, setTransactions] = useState<TransactionReceiptDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Modal Void/Refund dengan PIN Owner
  const [voidTarget, setVoidTarget] = useState<TransactionReceiptDto | null>(null);
  const [voidAction, setVoidAction] = useState<'void' | 'refund'>('void');
  const [voidReason, setVoidReason] = useState('');
  const [ownerPin, setOwnerPin] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [voidError, setVoidError] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await ipcListTodayTransactions(shiftId);
      setTransactions(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [shiftId]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const handleOpenVoid = (tx: TransactionReceiptDto) => {
    setVoidTarget(tx);
    setVoidAction('void');
    setVoidReason('');
    setOwnerPin('');
    setVoidError(null);
  };

  const handleSubmitVoid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!voidTarget) return;
    if (!voidReason.trim()) {
      setVoidError('Alasan Void/Refund wajib diisi.');
      return;
    }
    if (ownerPin.trim().length < 4) {
      setVoidError('Masukkan PIN Owner untuk otorisasi.');
      return;
    }
    setSubmitting(true);
    setVoidError(null);
    try {
      await ipcVoidOrRefundTransaction({
        transactionId: voidTarget.id,
        action: voidAction,
        reason: voidReason.trim(),
        ownerPin: ownerPin.trim(),
      });
      setVoidTarget(null);
      await loadHistory();
      onVoidCompleted();
    } catch (err) {
      setVoidError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-extrabold text-velora-navy">
            Riwayat Transaksi Hari Ini
          </h2>
          <p className="text-xs text-velora-muted">
            Cetak ulang struk bertanda salinan atau lakukan Void/Refund dengan otorisasi PIN Owner.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          leftIcon={<RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />}
          onClick={() => void loadHistory()}
        >
          Muat Ulang
        </Button>
      </div>

      {error && (
        <div className="p-3 rounded-[10px] bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <Card className="py-10 text-center text-xs text-velora-muted">
          Memuat riwayat transaksi...
        </Card>
      ) : transactions.length === 0 ? (
        <Card className="py-10 text-center text-xs text-velora-muted">
          Belum ada transaksi pada shift / hari ini.
        </Card>
      ) : (
        <div className="space-y-3">
          {transactions.map((tx) => {
            const time = new Date(tx.createdAt).toLocaleTimeString('id-ID', {
              hour: '2-digit',
              minute: '2-digit',
            });
            const isPaid = tx.status === 'paid';
            return (
              <Card key={tx.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-display font-bold text-sm text-velora-navy tabular-nums-velora">
                      {tx.receiptNo}
                    </span>
                    <Badge
                      variant={isPaid ? 'teal' : 'danger'}
                      size="sm"
                    >
                      {tx.status.toUpperCase()}
                    </Badge>
                    <Badge variant="neutral" size="sm">
                      {tx.paymentMethod.toUpperCase()}
                    </Badge>
                    <span className="text-[11px] text-velora-muted tabular-nums-velora">{time}</span>
                  </div>
                  <p className="text-xs text-velora-slate">
                    {tx.items.map((i) => `${i.productName} (${i.qty}x)`).join(', ')}
                  </p>
                  <p className="text-[11px] text-velora-muted tabular-nums-velora">
                    PBJT: {formatIDR(tx.pbjtAmount)} • Kasir: {tx.cashierName}
                  </p>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                  <span className="font-display text-base font-extrabold text-velora-navy tabular-nums-velora">
                    {formatIDR(tx.totalAmount)}
                  </span>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      leftIcon={<Printer className="h-3.5 w-3.5" />}
                      onClick={() => onReprintReceipt(tx)}
                    >
                      Cetak Ulang
                    </Button>
                    {isPaid && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="text-rose-600 border-rose-200 hover:bg-rose-50"
                        leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                        onClick={() => handleOpenVoid(tx)}
                      >
                        Void / Refund
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Modal Otorisasi Void / Refund dengan PIN Owner */}
      <Modal
        open={Boolean(voidTarget)}
        onClose={() => setVoidTarget(null)}
        title="Otorisasi Void / Refund Transaksi"
        description={`No. Struk: ${voidTarget?.receiptNo ?? ''} — Data transaksi TIDAK dihapus, status dicatat di audit_logs.`}
      >
        <form onSubmit={handleSubmitVoid} className="space-y-4">
          {voidError && (
            <div className="p-3 rounded-[10px] bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{voidError}</span>
            </div>
          )}

          <div className="p-3 rounded-[10px] bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
            <ShieldAlert className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
            <span>
              Guardrail Anti-Fraud: Membutuhkan <strong>PIN Owner</strong>. Seluruh aksi Void/Refund
              dicatat ke <code>audit_logs</code> dan antrean PBJT.
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            {(['void', 'refund'] as const).map((act) => (
              <button
                key={act}
                type="button"
                onClick={() => setVoidAction(act)}
                className={`py-2.5 rounded-[10px] border-2 text-xs font-bold uppercase ${
                  voidAction === act
                    ? 'border-rose-600 bg-rose-50 text-rose-700'
                    : 'border-velora-border bg-white text-velora-slate'
                }`}
              >
                {act}
              </button>
            ))}
          </div>

          <Input
            label="Alasan Void / Refund *"
            placeholder="Misal: Salah input menu / pelanggan batal"
            value={voidReason}
            onChange={(e) => setVoidReason(e.target.value)}
            required
          />

          <Input
            label="PIN Owner (Otorisasi) *"
            type="password"
            inputMode="numeric"
            maxLength={6}
            placeholder="••••••"
            value={ownerPin}
            onChange={(e) => setOwnerPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
            leftAdornment={<KeyRound className="h-4 w-4" />}
            className="tracking-[0.25em] tabular-nums-velora"
            required
          />

          <div className="pt-2 flex justify-end gap-2.5">
            <Button variant="outline" onClick={() => setVoidTarget(null)}>
              Batal
            </Button>
            <Button type="submit" variant="danger" isLoading={submitting}>
              Konfirmasi {voidAction.toUpperCase()}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
