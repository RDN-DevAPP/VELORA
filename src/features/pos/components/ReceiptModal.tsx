import React from 'react';
import { MessageCircle, Printer } from 'lucide-react';
import { Button, Modal } from '@/components/ui';
import { formatIDR, formatPercent } from '@/lib/format';
import type { TransactionReceiptDto } from '@/types/pos';

interface ReceiptModalProps {
  receipt: TransactionReceiptDto | null;
  isReprint?: boolean;
  onClose: () => void;
}

export const ReceiptModal: React.FC<ReceiptModalProps> = ({
  receipt,
  isReprint = false,
  onClose,
}) => {
  if (!receipt) return null;

  const formattedDate = new Date(receipt.createdAt).toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const handlePrint = () => {
    window.print();
  };

  const handleSendWhatsApp = () => {
    const lines = [
      isReprint ? '*** COPY / SALINAN STRUK ***' : '',
      `*${receipt.businessName}*`,
      receipt.outletName,
      `No: ${receipt.receiptNo}`,
      `Tanggal: ${formattedDate}`,
      `Kasir: ${receipt.cashierName}`,
      '------------------------',
      ...receipt.items.map(
        (i) => `${i.productName} (${i.qty}x) = ${formatIDR(i.subtotal)}`
      ),
      '------------------------',
      `Subtotal: ${formatIDR(receipt.subtotal)}`,
      receipt.discountAmount > 0 ? `Diskon: -${formatIDR(receipt.discountAmount)}` : '',
      `PBJT (${formatPercent(receipt.pbjtRate)} ${receipt.pbjtMode}): ${formatIDR(receipt.pbjtAmount)}`,
      `*TOTAL: ${formatIDR(receipt.totalAmount)}*`,
      `Metode: ${receipt.paymentMethod.toUpperCase()}`,
      'Terima kasih atas kunjungan Anda!',
    ].filter(Boolean);

    const url = `https://wa.me/?text=${encodeURIComponent(lines.join('\n'))}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <Modal
      open={Boolean(receipt)}
      onClose={onClose}
      title={isReprint ? 'Cetak Ulang Struk' : 'Transaksi Berhasil'}
      description={`No. Struk: ${receipt.receiptNo}`}
      maxWidthClass="max-w-md"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Tutup
          </Button>
          <Button
            variant="secondary"
            leftIcon={<MessageCircle className="h-4 w-4" />}
            onClick={handleSendWhatsApp}
          >
            Kirim WA
          </Button>
          <Button
            variant="primary"
            leftIcon={<Printer className="h-4 w-4" />}
            onClick={handlePrint}
          >
            Cetak Struk
          </Button>
        </>
      }
    >
      {/* Thermal 58mm/80mm Printable Area */}
      <div
        id="velora-thermal-receipt"
        className="mx-auto max-w-[300px] bg-white border border-dashed border-slate-300 rounded-[10px] p-4 font-mono text-xs text-slate-900 space-y-2.5"
      >
        {isReprint && (
          <div className="text-center font-bold py-1 border-y border-dashed border-slate-400 tracking-wider">
            *** COPY / SALINAN ***
          </div>
        )}

        <div className="text-center space-y-0.5">
          <p className="font-bold text-sm uppercase">{receipt.businessName}</p>
          <p className="text-[11px] text-slate-600">{receipt.outletName}</p>
          <p className="text-[10px] text-slate-500">{formattedDate}</p>
        </div>

        <div className="border-t border-dashed border-slate-300 pt-2 text-[11px] space-y-0.5">
          <div className="flex justify-between">
            <span>No Struk</span>
            <span className="font-bold tabular-nums-velora">{receipt.receiptNo}</span>
          </div>
          <div className="flex justify-between">
            <span>Kasir</span>
            <span>{receipt.cashierName}</span>
          </div>
          <div className="flex justify-between">
            <span>Status</span>
            <span className="uppercase font-bold">{receipt.status}</span>
          </div>
        </div>

        <div className="border-t border-dashed border-slate-300 pt-2 space-y-1.5">
          {receipt.items.map((item) => (
            <div key={item.id}>
              <p className="font-semibold">{item.productName}</p>
              <div className="flex justify-between text-[11px] text-slate-600 tabular-nums-velora">
                <span>
                  {item.qty} x {formatIDR(item.unitPrice)}
                </span>
                <span className="text-slate-900 font-semibold">{formatIDR(item.subtotal)}</span>
              </div>
            </div>
          ))}
        </div>

        <div className="border-t border-dashed border-slate-300 pt-2 space-y-1 text-[11px] tabular-nums-velora">
          <div className="flex justify-between">
            <span>Subtotal</span>
            <span>{formatIDR(receipt.subtotal)}</span>
          </div>
          {receipt.discountAmount > 0 && (
            <div className="flex justify-between">
              <span>Diskon</span>
              <span>-{formatIDR(receipt.discountAmount)}</span>
            </div>
          )}
          <div className="flex justify-between font-semibold">
            <span>
              PBJT ({formatPercent(receipt.pbjtRate)}{' '}
              {receipt.pbjtMode === 'inclusive' ? 'Incl' : 'Excl'})
            </span>
            <span>{formatIDR(receipt.pbjtAmount)}</span>
          </div>
          <div className="flex justify-between text-sm font-bold border-t border-dashed border-slate-300 pt-1.5">
            <span>TOTAL</span>
            <span>{formatIDR(receipt.totalAmount)}</span>
          </div>
          <div className="flex justify-between pt-1">
            <span>Bayar ({receipt.paymentMethod.toUpperCase()})</span>
            <span>
              {formatIDR(receipt.cashReceived ?? receipt.totalAmount)}
            </span>
          </div>
          {receipt.changeAmount !== null && receipt.changeAmount > 0 && (
            <div className="flex justify-between">
              <span>Kembali</span>
              <span>{formatIDR(receipt.changeAmount)}</span>
            </div>
          )}
        </div>

        <div className="border-t border-dashed border-slate-300 pt-2 text-center text-[10px] text-slate-500">
          <p>Terima kasih atas transaksi Anda.</p>
          <p>VELORA — Smart Transactions, Smarter Regions.</p>
        </div>
      </div>
    </Modal>
  );
};
