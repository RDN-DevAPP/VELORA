import React, { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  CreditCard,
  QrCode,
  Split,
} from 'lucide-react';
import { Badge, Button, Input, Modal } from '@/components/ui';
import { formatIDR } from '@/lib/format';
import { ipcBuildQrisPaymentString } from '@/lib/posTauri';
import type { PaymentMethod, QrisPaymentStringDto } from '@/types/pos';

interface PaymentModalProps {
  open: boolean;
  outletId: string;
  grandTotal: number;
  submitting: boolean;
  onClose: () => void;
  onConfirmPayment: (params: {
    paymentMethod: PaymentMethod;
    cashReceived?: number;
    splitCashAmount?: number;
    splitNonCashAmount?: number;
  }) => void;
}

const QUICK_DENOMINATIONS = [10000, 20000, 50000, 100000];

export const PaymentModal: React.FC<PaymentModalProps> = ({
  open,
  outletId,
  grandTotal,
  submitting,
  onClose,
  onConfirmPayment,
}) => {
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [cashInput, setCashInput] = useState('');
  const [splitCash, setSplitCash] = useState('');
  const [qrisData, setQrisData] = useState<QrisPaymentStringDto | null>(null);
  const [qrisLoading, setQrisLoading] = useState(false);
  const [qrisError, setQrisError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setMethod('cash');
    setCashInput(String(Math.round(grandTotal)));
    setSplitCash(String(Math.round(grandTotal / 2)));
    setQrisData(null);
    setQrisError(null);
  }, [open, grandTotal]);

  useEffect(() => {
    if (!open || method !== 'qris') return;
    setQrisLoading(true);
    setQrisError(null);
    ipcBuildQrisPaymentString(grandTotal, outletId)
      .then((res) => setQrisData(res))
      .catch((err) => {
        setQrisData(null);
        setQrisError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => setQrisLoading(false));
  }, [open, method, grandTotal, outletId]);

  const parsedCash = Number.parseFloat(cashInput || '0') || 0;
  const changeAmount = parsedCash - grandTotal;

  const parsedSplitCash = Number.parseFloat(splitCash || '0') || 0;
  const splitNonCash = Math.max(0, grandTotal - parsedSplitCash);

  const canConfirm =
    method === 'cash'
      ? parsedCash >= grandTotal
      : method === 'qris'
      ? Boolean(qrisData && !qrisError)
      : method === 'transfer'
      ? true
      : parsedSplitCash > 0 && parsedSplitCash < grandTotal;

  const handleConfirm = () => {
    if (!canConfirm) return;
    onConfirmPayment({
      paymentMethod: method,
      cashReceived: method === 'cash' ? parsedCash : undefined,
      splitCashAmount: method === 'split' ? parsedSplitCash : undefined,
      splitNonCashAmount: method === 'split' ? splitNonCash : undefined,
    });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Pembayaran Transaksi"
      description="Pilih metode pembayaran dan konfirmasi penerimaan dana."
      maxWidthClass="max-w-xl"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button
            variant="primary"
            size="lg"
            isLoading={submitting}
            disabled={!canConfirm}
            leftIcon={<CheckCircle2 className="h-4 w-4" />}
            onClick={handleConfirm}
          >
            {method === 'qris' ? 'Konfirmasi Sudah Bayar' : 'Selesaikan Pembayaran'}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        {/* Total Tagihan */}
        <div className="p-4 rounded-[12px] bg-velora-navy text-white flex items-center justify-between">
          <span className="text-xs font-semibold text-white/75">Total Tagihan (termasuk PBJT)</span>
          <span className="font-display text-2xl font-extrabold tabular-nums-velora text-velora-teal">
            {formatIDR(grandTotal)}
          </span>
        </div>

        {/* Pilihan Metode */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {(
            [
              { id: 'cash', label: 'Tunai', Icon: Banknote },
              { id: 'qris', label: 'QRIS', Icon: QrCode },
              { id: 'transfer', label: 'Transfer', Icon: CreditCard },
              { id: 'split', label: 'Split', Icon: Split },
            ] as const
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setMethod(id)}
              className={`min-h-[68px] py-3 px-2 rounded-xl border-2 flex flex-col items-center justify-center gap-1.5 text-xs font-bold transition-all ${
                method === id
                  ? 'border-velora-teal bg-velora-teal-soft text-velora-navy'
                  : 'border-velora-border bg-white text-velora-slate hover:border-slate-300'
              }`}
            >
              <Icon className="h-5 w-5 shrink-0" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* Panel Tunai */}
        {method === 'cash' && (
          <div className="space-y-3.5">
            <Input
              label="Uang Diterima (Rp)"
              type="number"
              min="0"
              value={cashInput}
              onChange={(e) => setCashInput(e.target.value)}
              className="text-xl font-extrabold tabular-nums-velora h-12"
            />

            <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
              <button
                type="button"
                onClick={() => setCashInput(String(Math.round(grandTotal)))}
                className="min-h-[42px] px-2 py-2 rounded-xl bg-velora-teal text-white text-xs font-bold flex items-center justify-center text-center hover:bg-velora-teal-hover"
              >
                Uang Pas
              </button>
              {QUICK_DENOMINATIONS.map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => setCashInput(String(amt))}
                  className="min-h-[42px] px-2 py-2 rounded-xl border border-velora-border bg-velora-cloud hover:bg-slate-200/70 text-xs font-bold text-velora-navy flex items-center justify-center text-center tabular-nums-velora"
                >
                  {(amt / 1000).toFixed(0)}rb
                </button>
              ))}
            </div>

            <div className="p-3.5 rounded-[10px] bg-velora-cloud border border-velora-border flex items-center justify-between">
              <span className="text-xs font-semibold text-velora-muted">Kembalian</span>
              <span
                className={`font-display text-lg font-extrabold tabular-nums-velora ${
                  changeAmount < 0 ? 'text-rose-600' : 'text-velora-teal'
                }`}
              >
                {changeAmount < 0 ? `Kurang ${formatIDR(Math.abs(changeAmount))}` : formatIDR(changeAmount)}
              </span>
            </div>
          </div>
        )}

        {/* Panel QRIS Dinamis */}
        {method === 'qris' && (
          <div className="space-y-3">
            {qrisLoading ? (
              <div className="py-10 text-center text-xs text-velora-muted">
                Menghasilkan QRIS Dinamis EMVCo...
              </div>
            ) : qrisError ? (
              <div className="p-4 rounded-[12px] bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-start gap-2.5">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{qrisError}</span>
              </div>
            ) : qrisData ? (
              <div className="flex flex-col items-center text-center p-5 rounded-[14px] bg-velora-cloud border border-velora-border space-y-3">
                <div className="flex items-center gap-2">
                  <Badge variant="teal" size="sm">
                    {qrisData.mode === 'static_to_dynamic'
                      ? 'QRIS Dinamis (EMVCo)'
                      : qrisData.mode === 'static'
                      ? 'QRIS Statis'
                      : 'QRIS API Dinamis'}
                  </Badge>
                </div>
                <p className="font-display text-base font-extrabold text-velora-navy">
                  {qrisData.merchantName}
                </p>
                <div className="p-3.5 rounded-[14px] bg-white keep-light border border-velora-border shadow-velora-sm">
                  <QRCodeSVG
                    value={qrisData.qrString}
                    size={210}
                    bgColor="#FFFFFF"
                    fgColor="#142B4A"
                    level="M"
                  />
                </div>
                <div>
                  <span className="text-[11px] text-velora-muted block">Nominal Pembayaran</span>
                  <span className="font-display text-2xl font-extrabold text-velora-navy tabular-nums-velora">
                    {formatIDR(qrisData.amount)}
                  </span>
                </div>
                <p className="text-[11px] text-velora-muted">
                  Tunjukkan QR kepada pelanggan, lalu klik <strong>Konfirmasi Sudah Bayar</strong>{' '}
                  setelah notifikasi masuk.
                </p>
              </div>
            ) : null}
          </div>
        )}

        {/* Panel Transfer / E-Wallet */}
        {method === 'transfer' && (
          <div className="p-4 rounded-[12px] bg-velora-blue-soft/60 border border-velora-blue/25 text-xs text-velora-navy space-y-1.5">
            <p className="font-bold">Pembayaran Transfer Bank / E-Wallet</p>
            <p className="text-velora-slate">
              Pastikan pelanggan telah mentransfer nominal tepat sebesar{' '}
              <strong className="tabular-nums-velora">{formatIDR(grandTotal)}</strong> sebelum
              menekan tombol konfirmasi.
            </p>
          </div>
        )}

        {/* Panel Split Payment */}
        {method === 'split' && (
          <div className="space-y-3">
            <Input
              label="Nominal Dibayar Tunai (Rp)"
              type="number"
              min="1"
              max={grandTotal - 1}
              value={splitCash}
              onChange={(e) => setSplitCash(e.target.value)}
              className="text-lg font-bold tabular-nums-velora"
            />
            <div className="p-3.5 rounded-[10px] bg-velora-cloud border border-velora-border flex items-center justify-between text-xs">
              <span className="font-semibold text-velora-muted">Sisa Non-Tunai (QRIS / Transfer)</span>
              <span className="font-display text-base font-extrabold text-velora-blue tabular-nums-velora">
                {formatIDR(splitNonCash)}
              </span>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};
