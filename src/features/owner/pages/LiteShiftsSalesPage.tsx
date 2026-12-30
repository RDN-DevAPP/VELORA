import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ClipboardList,
  Download,
  ReceiptText,
} from 'lucide-react';
import { Badge, Button, Card, Modal } from '@/components/ui';
import { formatIDR } from '@/lib/format';
import {
  getPresetDateBounds,
  ipcExportLiteReportCsv,
  ipcListSalesHistory,
  ipcListShiftsHistory,
  triggerCsvDownload,
} from '@/lib/ownerLiteTauri';
import type {
  DateRangePreset,
  SaleHistoryItemDto,
  ShiftHistoryDto,
} from '@/types/ownerLite';

export const LiteShiftsSalesPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'shifts' | 'sales'>('shifts');
  const [preset, setPreset] = useState<DateRangePreset>('last7');
  const [paymentFilter, setPaymentFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  const [shifts, setShifts] = useState<ShiftHistoryDto[]>([]);
  const [sales, setSales] = useState<SaleHistoryItemDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedShift, setSelectedShift] = useState<ShiftHistoryDto | null>(null);
  const [selectedSale, setSelectedSale] = useState<SaleHistoryItemDto | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const bounds = getPresetDateBounds(preset);
      const [sh, sl] = await Promise.all([
        ipcListShiftsHistory(bounds),
        ipcListSalesHistory({
          ...bounds,
          paymentMethod: paymentFilter === 'all' ? undefined : paymentFilter,
          status: statusFilter === 'all' ? undefined : statusFilter,
        }),
      ]);
      setShifts(sh);
      setSales(sl);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [preset, paymentFilter, statusFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleExportSalesCsv = async () => {
    try {
      const bounds = getPresetDateBounds(preset);
      const csv = await ipcExportLiteReportCsv({ reportType: 'sales', ...bounds });
      triggerCsvDownload(csv, `velora-penjualan-${bounds.dateFrom}_${bounds.dateTo}.csv`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="space-y-5">
      {error && (
        <div className="p-3.5 rounded-[12px] bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Tabs & Period Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-[12px] bg-white border border-velora-border">
          <button
            type="button"
            onClick={() => setActiveTab('shifts')}
            className={`px-4 py-2 rounded-[9px] text-xs font-bold inline-flex items-center gap-1.5 ${
              activeTab === 'shifts'
                ? 'bg-velora-navy text-white'
                : 'text-velora-slate hover:bg-velora-cloud'
            }`}
          >
            <ClipboardList className="h-4 w-4" />
            Rekap Shift ({shifts.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('sales')}
            className={`px-4 py-2 rounded-[9px] text-xs font-bold inline-flex items-center gap-1.5 ${
              activeTab === 'sales'
                ? 'bg-velora-navy text-white'
                : 'text-velora-slate hover:bg-velora-cloud'
            }`}
          >
            <ReceiptText className="h-4 w-4" />
            Riwayat Penjualan ({sales.length})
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

          {activeTab === 'sales' && (
            <Button
              variant="outline"
              size="sm"
              leftIcon={<Download className="h-4 w-4" />}
              onClick={() => void handleExportSalesCsv()}
            >
              Ekspor CSV
            </Button>
          )}
        </div>
      </div>

      {/* TAB 1: REKAP SHIFT */}
      {activeTab === 'shifts' ? (
        <Card elevated padding="none" className="overflow-hidden">
          {loading ? (
            <div className="py-12 text-center text-xs text-velora-muted">Memuat rekap shift...</div>
          ) : shifts.length === 0 ? (
            <div className="py-12 text-center text-xs text-velora-muted">
              Belum ada riwayat shift kasir pada periode ini.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-velora-cloud/80 border-b border-velora-border text-[11px] font-bold uppercase tracking-wider text-velora-muted">
                    <th className="py-3.5 px-4">Kasir & Waktu</th>
                    <th className="py-3.5 px-4 text-right">Modal Awal</th>
                    <th className="py-3.5 px-4 text-right">Kas Sistem</th>
                    <th className="py-3.5 px-4 text-right">Kas Fisik</th>
                    <th className="py-3.5 px-4 text-right">Selisih (Variance)</th>
                    <th className="py-3.5 px-4 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-velora-border/70 text-xs">
                  {shifts.map((sh) => {
                    const variance = sh.variance;
                    return (
                      <tr
                        key={sh.id}
                        onClick={() => setSelectedShift(sh)}
                        className="hover:bg-velora-cloud/60 cursor-pointer transition-colors"
                      >
                        <td className="py-3.5 px-4">
                          <p className="font-bold text-velora-navy">{sh.cashierName}</p>
                          <p className="text-[11px] text-velora-muted tabular-nums-velora">
                            Buka:{' '}
                            {new Date(sh.openedAt).toLocaleString('id-ID', {
                              day: '2-digit',
                              month: 'short',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 text-right tabular-nums-velora">
                          {formatIDR(sh.openingCash)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-semibold text-velora-navy tabular-nums-velora">
                          {formatIDR(sh.expectedCash)}
                        </td>
                        <td className="py-3.5 px-4 text-right tabular-nums-velora">
                          {sh.actualCash !== null ? formatIDR(sh.actualCash) : '-'}
                        </td>
                        <td className="py-3.5 px-4 text-right font-display font-extrabold tabular-nums-velora">
                          {variance === null ? (
                            <span className="text-velora-muted">-</span>
                          ) : (
                            <span className={variance < 0 ? 'text-rose-600' : 'text-[#13B89A]'}>
                              {variance > 0 ? '+' : ''}
                              {formatIDR(variance)}
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          <Badge variant={sh.status === 'open' ? 'blue' : 'teal'} size="sm">
                            {sh.status === 'open' ? 'Aktif' : 'Selesai'}
                          </Badge>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : (
        /* TAB 2: RIWAYAT PENJUALAN */
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={paymentFilter}
              onChange={(e) => setPaymentFilter(e.target.value)}
              className="h-10 px-3 rounded-[10px] border border-velora-border bg-white text-xs font-semibold text-velora-navy"
            >
              <option value="all">Semua Metode Bayar</option>
              <option value="cash">Tunai</option>
              <option value="qris">QRIS</option>
              <option value="transfer">Transfer</option>
              <option value="split">Split</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-10 px-3 rounded-[10px] border border-velora-border bg-white text-xs font-semibold text-velora-navy"
            >
              <option value="all">Semua Status</option>
              <option value="paid">Paid (Lunas)</option>
              <option value="void">Void</option>
              <option value="refund">Refund</option>
            </select>
          </div>

          <Card elevated padding="none" className="overflow-hidden">
            {loading ? (
              <div className="py-12 text-center text-xs text-velora-muted">
                Memuat riwayat penjualan...
              </div>
            ) : sales.length === 0 ? (
              <div className="py-12 text-center text-xs text-velora-muted">
                Belum ada transaksi penjualan yang sesuai filter.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-velora-cloud/80 border-b border-velora-border text-[11px] font-bold uppercase tracking-wider text-velora-muted">
                      <th className="py-3.5 px-4">No. Struk & Waktu</th>
                      <th className="py-3.5 px-4">Kasir</th>
                      <th className="py-3.5 px-4">Metode</th>
                      <th className="py-3.5 px-4 text-right">PBJT</th>
                      <th className="py-3.5 px-4 text-right">Total Bayar</th>
                      <th className="py-3.5 px-4 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-velora-border/70 text-xs">
                    {sales.map((s) => (
                      <tr
                        key={s.id}
                        onClick={() => setSelectedSale(s)}
                        className="hover:bg-velora-cloud/60 cursor-pointer transition-colors"
                      >
                        <td className="py-3.5 px-4">
                          <p className="font-display font-bold text-velora-navy tabular-nums-velora">
                            {s.receiptNo}
                          </p>
                          <p className="text-[11px] text-velora-muted tabular-nums-velora">
                            {new Date(s.createdAt).toLocaleString('id-ID', {
                              day: '2-digit',
                              month: 'short',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 text-velora-slate">{s.cashierName}</td>
                        <td className="py-3.5 px-4">
                          <Badge variant="neutral" size="sm">
                            {s.paymentMethod.toUpperCase()}
                          </Badge>
                        </td>
                        <td className="py-3.5 px-4 text-right font-semibold text-velora-blue tabular-nums-velora">
                          {formatIDR(s.pbjtAmount)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-display font-extrabold text-velora-navy tabular-nums-velora">
                          {formatIDR(s.totalAmount)}
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          <Badge variant={s.status === 'paid' ? 'teal' : 'danger'} size="sm">
                            {s.status.toUpperCase()}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}

      {/* Modal Detail Shift & Kas Kecil */}
      <Modal
        open={Boolean(selectedShift)}
        onClose={() => setSelectedShift(null)}
        title={`Detail Shift — ${selectedShift?.cashierName ?? ''}`}
        description="Rincian kas laci dan mutasi kas kecil selama shift."
      >
        {selectedShift && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 tabular-nums-velora">
              <div className="p-3 rounded-[10px] bg-velora-cloud">
                <span className="text-velora-muted block">Modal Awal</span>
                <strong className="text-sm text-velora-navy">
                  {formatIDR(selectedShift.openingCash)}
                </strong>
              </div>
              <div className="p-3 rounded-[10px] bg-velora-cloud">
                <span className="text-velora-muted block">Kas Seharusnya</span>
                <strong className="text-sm text-velora-navy">
                  {formatIDR(selectedShift.expectedCash)}
                </strong>
              </div>
            </div>

            <div>
              <p className="font-bold text-velora-navy mb-2">
                Mutasi Kas Kecil ({selectedShift.cashMovements.length})
              </p>
              {selectedShift.cashMovements.length === 0 ? (
                <p className="text-velora-muted italic">Tidak ada mutasi kas kecil pada shift ini.</p>
              ) : (
                <ul className="space-y-2 max-h-48 overflow-y-auto">
                  {selectedShift.cashMovements.map((m) => (
                    <li
                      key={m.id}
                      className="p-2.5 rounded-[8px] bg-velora-cloud flex items-center justify-between"
                    >
                      <span>{m.note || (m.type === 'in' ? 'Kas Masuk' : 'Kas Keluar')}</span>
                      <strong
                        className={`tabular-nums-velora ${
                          m.type === 'in' ? 'text-velora-teal' : 'text-rose-600'
                        }`}
                      >
                        {m.type === 'in' ? '+' : '-'}
                        {formatIDR(m.amount)}
                      </strong>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Modal Detail Struk Penjualan */}
      <Modal
        open={Boolean(selectedSale)}
        onClose={() => setSelectedSale(null)}
        title={`Detail Struk ${selectedSale?.receiptNo ?? ''}`}
        description={`Kasir: ${selectedSale?.cashierName ?? ''} • Metode: ${selectedSale?.paymentMethod.toUpperCase() ?? ''}`}
      >
        {selectedSale && (
          <div className="space-y-4 text-xs">
            <div className="divide-y divide-velora-border border-y border-velora-border">
              {selectedSale.items.map((item) => (
                <div key={item.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <p className="font-bold text-velora-navy">{item.productName}</p>
                    <p className="text-[11px] text-velora-muted tabular-nums-velora">
                      {item.qty} x {formatIDR(item.unitPrice)}
                    </p>
                  </div>
                  <span className="font-bold text-velora-navy tabular-nums-velora">
                    {formatIDR(item.subtotal)}
                  </span>
                </div>
              ))}
            </div>

            <div className="space-y-1.5 tabular-nums-velora">
              <div className="flex justify-between text-velora-slate">
                <span>Subtotal</span>
                <span>{formatIDR(selectedSale.subtotal)}</span>
              </div>
              {selectedSale.discountAmount > 0 && (
                <div className="flex justify-between text-rose-600">
                  <span>Diskon</span>
                  <span>-{formatIDR(selectedSale.discountAmount)}</span>
                </div>
              )}
              <div className="flex justify-between text-velora-blue font-semibold">
                <span>PBJT</span>
                <span>{formatIDR(selectedSale.pbjtAmount)}</span>
              </div>
              <div className="flex justify-between font-display text-base font-extrabold text-velora-navy pt-2 border-t border-velora-border">
                <span>Total Bayar</span>
                <span>{formatIDR(selectedSale.totalAmount)}</span>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
