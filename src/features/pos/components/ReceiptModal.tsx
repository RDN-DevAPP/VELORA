import React, { useState } from 'react';
import { Check, Copy, MessageCircle, Printer } from 'lucide-react';
import { Button, Input, Modal } from '@/components/ui';
import { formatIDR, formatPercent } from '@/lib/format';
import { ipcOpenExternalUrl } from '@/lib/tauri';
import type { TransactionReceiptDto } from '@/types/pos';

interface VeloraAndroidBridge {
  openUrl?: (url: string) => boolean;
  shareText?: (text: string, title: string) => boolean;
  printHtml?: (html: string, jobName: string) => boolean;
}

declare global {
  interface Window {
    VeloraAndroid?: VeloraAndroidBridge;
  }
}

interface ReceiptModalProps {
  receipt: TransactionReceiptDto | null;
  isReprint?: boolean;
  onClose: () => void;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function normalizeIndonesianPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('8')) return `62${digits}`;
  return digits;
}

export const ReceiptModal: React.FC<ReceiptModalProps> = ({
  receipt,
  isReprint = false,
  onClose,
}) => {
  const [waPhone, setWaPhone] = useState('');
  const [copied, setCopied] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  if (!receipt) return null;

  const formattedDate = new Date(receipt.createdAt).toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const pbjtLabel =
    receipt.pbjtMode === 'exclusive'
      ? `PBJT (${formatPercent(receipt.pbjtRate)} Excl)`
      : `Termasuk PBJT (${formatPercent(receipt.pbjtRate)})`;

  const buildPlainTextReceipt = () => {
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
      `${pbjtLabel}: ${formatIDR(receipt.pbjtAmount)}`,
      `*TOTAL: ${formatIDR(receipt.totalAmount)}*`,
      `Bayar (${receipt.paymentMethod.toUpperCase()}): ${formatIDR(receipt.cashReceived ?? receipt.totalAmount)}`,
      receipt.changeAmount !== null && receipt.changeAmount > 0
        ? `Kembali: ${formatIDR(receipt.changeAmount)}`
        : '',
      '------------------------',
      'Terima kasih atas transaksi Anda!',
    ].filter(Boolean);
    return lines.join('\n');
  };

  const buildPrintableHtml = () => {
    const itemsHtml = receipt.items
      .map(
        (item) => `
          <div style="margin-bottom:6px;">
            <div style="font-weight:700;">${escapeHtml(item.productName)}</div>
            <div style="display:flex;justify-content:space-between;font-size:11px;">
              <span>${item.qty} x ${escapeHtml(formatIDR(item.unitPrice))}</span>
              <span style="font-weight:700;">${escapeHtml(formatIDR(item.subtotal))}</span>
            </div>
          </div>`
      )
      .join('');

    return `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Struk ${escapeHtml(receipt.receiptNo)}</title>
  <style>
    @page { margin: 4mm; }
    body {
      font-family: 'Courier New', Courier, monospace;
      color: #000;
      background: #fff;
      margin: 0 auto;
      padding: 6px;
      max-width: 72mm;
      font-size: 12px;
      line-height: 1.35;
    }
    .center { text-align: center; }
    .row { display: flex; justify-content: space-between; gap: 8px; }
    .sep { border-top: 1px dashed #333; margin: 8px 0; padding-top: 6px; }
    .bold { font-weight: 700; }
  </style>
</head>
<body>
  ${
    isReprint
      ? '<div class="center bold" style="border-top:1px dashed #333;border-bottom:1px dashed #333;padding:4px 0;margin-bottom:6px;">*** COPY / SALINAN ***</div>'
      : ''
  }
  <div class="center">
    <div class="bold" style="font-size:14px;text-transform:uppercase;">${escapeHtml(receipt.businessName)}</div>
    <div style="font-size:11px;">${escapeHtml(receipt.outletName)}</div>
    <div style="font-size:10px;">${escapeHtml(formattedDate)}</div>
  </div>
  <div class="sep" style="font-size:11px;">
    <div class="row"><span>No Struk</span><span class="bold">${escapeHtml(receipt.receiptNo)}</span></div>
    <div class="row"><span>Kasir</span><span>${escapeHtml(receipt.cashierName)}</span></div>
    <div class="row"><span>Status</span><span class="bold" style="text-transform:uppercase;">${escapeHtml(receipt.status)}</span></div>
  </div>
  <div class="sep">${itemsHtml}</div>
  <div class="sep" style="font-size:11px;">
    <div class="row"><span>Subtotal</span><span>${escapeHtml(formatIDR(receipt.subtotal))}</span></div>
    ${
      receipt.discountAmount > 0
        ? `<div class="row"><span>Diskon</span><span>-${escapeHtml(formatIDR(receipt.discountAmount))}</span></div>`
        : ''
    }
    <div class="row bold"><span>${escapeHtml(pbjtLabel)}</span><span>${escapeHtml(formatIDR(receipt.pbjtAmount))}</span></div>
    <div class="row bold" style="font-size:14px;border-top:1px dashed #333;margin-top:6px;padding-top:6px;">
      <span>TOTAL</span><span>${escapeHtml(formatIDR(receipt.totalAmount))}</span>
    </div>
    <div class="row" style="margin-top:4px;">
      <span>Bayar (${escapeHtml(receipt.paymentMethod.toUpperCase())})</span>
      <span>${escapeHtml(formatIDR(receipt.cashReceived ?? receipt.totalAmount))}</span>
    </div>
    ${
      receipt.changeAmount !== null && receipt.changeAmount > 0
        ? `<div class="row"><span>Kembali</span><span>${escapeHtml(formatIDR(receipt.changeAmount))}</span></div>`
        : ''
    }
  </div>
  <div class="sep center" style="font-size:10px;">
    <div>Terima kasih atas transaksi Anda.</div>
    <div>VELORA — Smart Transactions, Smarter Regions.</div>
  </div>
</body>
</html>`;
  };

  const handlePrint = () => {
    setFeedback(null);
    const html = buildPrintableHtml();
    const jobName = `VELORA-${receipt.receiptNo}`;

    // 1. Android Native PrintManager Bridge (mendukung printer Bluetooth/Wi-Fi & Simpan PDF)
    if (window.VeloraAndroid?.printHtml) {
      const ok = window.VeloraAndroid.printHtml(html, jobName);
      if (ok) {
        setFeedback('Membuka dialog cetak Android...');
        return;
      }
    }

    // 2. Desktop / Web: cetak bersih via hidden iframe agar tidak blank/terpotong modal
    try {
      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      document.body.appendChild(iframe);

      const doc = iframe.contentWindow?.document;
      if (doc && iframe.contentWindow) {
        doc.open();
        doc.write(html);
        doc.close();
        iframe.contentWindow.focus();
        iframe.contentWindow.print();
        window.setTimeout(() => {
          document.body.removeChild(iframe);
        }, 1500);
        return;
      }
      document.body.removeChild(iframe);
    } catch {
      // fallback ke window.print()
    }

    window.print();
  };

  const handleSendWhatsApp = async () => {
    setFeedback(null);
    const text = buildPlainTextReceipt();
    const phone = normalizeIndonesianPhone(waPhone);
    const waUrl = phone
      ? `https://wa.me/${phone}?text=${encodeURIComponent(text)}`
      : `https://wa.me/?text=${encodeURIComponent(text)}`;

    // 1. Android Native Intent (langsung buka aplikasi WhatsApp)
    if (window.VeloraAndroid?.openUrl) {
      const opened = window.VeloraAndroid.openUrl(waUrl);
      if (opened) {
        setFeedback('Membuka WhatsApp...');
        return;
      }
      if (window.VeloraAndroid.shareText) {
        window.VeloraAndroid.shareText(text, `Struk ${receipt.receiptNo}`);
        return;
      }
    }

    // 2. Web Share API (jika tersedia di mobile browser)
    if (!phone && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `Struk ${receipt.receiptNo}`,
          text,
        });
        return;
      } catch {
        // lanjut buka URL WA
      }
    }

    // 3. Desktop Tauri native opener / Browser
    try {
      await ipcOpenExternalUrl(waUrl);
      setFeedback('Membuka WhatsApp...');
    } catch {
      window.open(waUrl, '_blank', 'noopener,noreferrer');
    }
  };

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(buildPlainTextReceipt());
      setCopied(true);
      setFeedback('Teks struk berhasil disalin.');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setFeedback('Gagal menyalin otomatis.');
    }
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
          <Button variant="outline" size="sm" onClick={onClose}>
            Tutup
          </Button>
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<MessageCircle className="h-4 w-4" />}
            onClick={() => void handleSendWhatsApp()}
          >
            Kirim WA
          </Button>
          <Button
            variant="primary"
            size="sm"
            leftIcon={<Printer className="h-4 w-4" />}
            onClick={handlePrint}
          >
            Cetak
          </Button>
        </>
      }
    >
      <div className="space-y-3.5">
        {/* Input Opsional No. WA Pelanggan + Salin Struk */}
        <div className="flex items-end gap-2">
          <div className="flex-1 min-w-0">
            <Input
              label="No. WhatsApp Pelanggan (Opsional)"
              type="tel"
              placeholder="0812xxxx (kosongkan untuk pilih kontak)"
              value={waPhone}
              onChange={(e) => setWaPhone(e.target.value)}
            />
          </div>
          <Button
            variant="outline"
            size="md"
            className="h-11 px-3 shrink-0"
            leftIcon={copied ? <Check className="h-4 w-4 text-velora-teal" /> : <Copy className="h-4 w-4" />}
            onClick={() => void handleCopyText()}
            title="Salin teks struk"
          >
            {copied ? 'Disalin' : 'Salin'}
          </Button>
        </div>

        {feedback && (
          <p className="text-[11px] font-semibold text-velora-teal text-center">{feedback}</p>
        )}

        {/* Thermal 58mm/80mm Printable Area */}
        <div
          id="velora-thermal-receipt"
          className="mx-auto max-w-[300px] bg-white keep-light border border-dashed border-slate-300 rounded-xl p-4 font-mono text-xs text-slate-900 space-y-2.5"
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
              <span>{pbjtLabel}</span>
              <span>{formatIDR(receipt.pbjtAmount)}</span>
            </div>
            <div className="flex justify-between text-sm font-bold border-t border-dashed border-slate-300 pt-1.5">
              <span>TOTAL</span>
              <span>{formatIDR(receipt.totalAmount)}</span>
            </div>
            <div className="flex justify-between pt-1">
              <span>Bayar ({receipt.paymentMethod.toUpperCase()})</span>
              <span>{formatIDR(receipt.cashReceived ?? receipt.totalAmount)}</span>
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
      </div>
    </Modal>
  );
};
