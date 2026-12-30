import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Plus,
  WalletCards,
} from 'lucide-react';
import { Badge, Button, Card, Input, Modal } from '@/components/ui';
import { formatIDR } from '@/lib/format';
import {
  ipcCreateDebtReceivable,
  ipcListDebtsReceivables,
  ipcRecordDebtPayment,
} from '@/lib/ownerProTauri';
import { useAppStore } from '@/store/useAppStore';
import type { DebtReceivableDto } from '@/types/ownerPro';

export const ProDebtsPage: React.FC = () => {
  const { selectedOutletId } = useAppStore();
  const outletOpt = selectedOutletId === 'all' ? null : selectedOutletId;

  const [activeTab, setActiveTab] = useState<'payable' | 'receivable'>('payable');
  const [debts, setDebts] = useState<DebtReceivableDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Modal Catat Baru
  const [createOpen, setCreateOpen] = useState(false);
  const [partyName, setPartyName] = useState('');
  const [amount, setAmount] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [saving, setSaving] = useState(false);

  // Modal Pembayaran / Cicilan
  const [payTarget, setPayTarget] = useState<DebtReceivableDto | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('transfer');
  const [payNote, setPayNote] = useState('');
  const [paying, setPaying] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await ipcListDebtsReceivables({
        outletId: outletOpt,
        debtType: activeTab,
      });
      setDebts(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [outletOpt, activeTab]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await ipcCreateDebtReceivable({
        outletId: outletOpt ?? undefined,
        type: activeTab,
        partyName: partyName.trim(),
        amount: Number.parseFloat(amount || '0') || 0,
        dueDate: dueDate || undefined,
      });
      setCreateOpen(false);
      setPartyName('');
      setAmount('');
      setDueDate('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget) return;
    setPaying(true);
    setError(null);
    try {
      await ipcRecordDebtPayment({
        debtId: payTarget.id,
        amount: Number.parseFloat(payAmount || '0') || 0,
        paymentMethod: payMethod,
        note: payNote.trim(),
      });
      setPayTarget(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setPaying(false);
    }
  };

  const totalUnpaid = debts
    .filter((d) => d.status === 'unpaid')
    .reduce((sum, d) => sum + d.remainingAmount, 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-[12px] bg-white border border-velora-border">
          <button
            type="button"
            onClick={() => setActiveTab('payable')}
            className={`px-4 py-2 rounded-[9px] text-xs font-bold inline-flex items-center gap-1.5 ${
              activeTab === 'payable'
                ? 'bg-velora-navy text-white'
                : 'text-velora-slate hover:bg-velora-cloud'
            }`}
          >
            <WalletCards className="h-4 w-4" />
            Utang Usaha (Payable)
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('receivable')}
            className={`px-4 py-2 rounded-[9px] text-xs font-bold inline-flex items-center gap-1.5 ${
              activeTab === 'receivable'
                ? 'bg-velora-navy text-white'
                : 'text-velora-slate hover:bg-velora-cloud'
            }`}
          >
            <CalendarClock className="h-4 w-4" />
            Piutang (Receivable)
          </button>
        </div>

        <Button
          variant="primary"
          leftIcon={<Plus className="h-4 w-4" />}
          onClick={() => setCreateOpen(true)}
        >
          + Catat {activeTab === 'payable' ? 'Utang' : 'Piutang'} Baru
        </Button>
      </div>

      {/* Summary Strip */}
      <Card elevated className="flex items-center justify-between bg-velora-navy text-white border-0">
        <div>
          <p className="text-xs text-white/70">
            Total Sisa {activeTab === 'payable' ? 'Utang Usaha' : 'Piutang'} Belum Lunas
          </p>
          <p className="font-display text-2xl font-extrabold text-velora-teal tabular-nums-velora mt-0.5">
            {formatIDR(totalUnpaid)}
          </p>
        </div>
        <Badge variant="navy" className="bg-white/10 text-white ring-0">
          {debts.filter((d) => d.isOverdue).length} Jatuh Tempo
        </Badge>
      </Card>

      {error && (
        <div className="p-3.5 rounded-[12px] bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <Card className="py-12 text-center text-xs text-velora-muted">Memuat data...</Card>
      ) : debts.length === 0 ? (
        <Card className="py-12 text-center text-xs text-velora-muted">
          Belum ada catatan {activeTab === 'payable' ? 'utang usaha' : 'piutang'}.
        </Card>
      ) : (
        <div className="space-y-3">
          {debts.map((d) => (
            <Card
              elevated
              key={d.id}
              className={`space-y-3 ${d.isOverdue ? 'border-rose-300 bg-rose-50/40' : ''}`}
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-display text-sm font-extrabold text-velora-navy">
                      {d.partyName}
                    </span>
                    <Badge variant={d.status === 'paid' ? 'teal' : d.isOverdue ? 'danger' : 'amber'} size="sm">
                      {d.status === 'paid'
                        ? 'LUNAS'
                        : d.isOverdue
                        ? 'JATUH TEMPO (OVERDUE)'
                        : 'BELUM LUNAS'}
                    </Badge>
                  </div>
                  <p className="text-[11px] text-velora-muted mt-0.5 tabular-nums-velora">
                    {d.outletName} • Jatuh Tempo: {d.dueDate || 'Tidak ditentukan'} • Total:{' '}
                    {formatIDR(d.amount)} (Terbayar: {formatIDR(d.paidAmount)})
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <div className="text-right tabular-nums-velora">
                    <span className="text-[10px] text-velora-muted block">Sisa Tagihan</span>
                    <strong className="font-display text-base font-extrabold text-velora-navy">
                      {formatIDR(d.remainingAmount)}
                    </strong>
                  </div>
                  {d.status === 'unpaid' && (
                    <Button
                      variant="primary"
                      size="sm"
                      leftIcon={<CheckCircle2 className="h-4 w-4" />}
                      onClick={() => {
                        setPayTarget(d);
                        setPayAmount(String(d.remainingAmount));
                        setPayMethod('transfer');
                        setPayNote('');
                      }}
                    >
                      Bayar / Cicil
                    </Button>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Modal Catat Utang/Piutang Baru */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={`Catat ${activeTab === 'payable' ? 'Utang Usaha' : 'Piutang'} Baru`}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <Input
            label={activeTab === 'payable' ? 'Nama Supplier / Kreditur *' : 'Nama Pelanggan / Debitur *'}
            placeholder="Misal: PT Kopi Sejahtera"
            value={partyName}
            onChange={(e) => setPartyName(e.target.value)}
            required
          />
          <Input
            label="Nominal (Rp) *"
            type="number"
            min="1"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="tabular-nums-velora font-bold"
            required
          />
          <Input
            label="Tanggal Jatuh Tempo"
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
          />
          <div className="pt-2 flex justify-end gap-2.5">
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              Batal
            </Button>
            <Button type="submit" variant="primary" isLoading={saving}>
              Simpan
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Catat Pembayaran / Cicilan */}
      <Modal
        open={Boolean(payTarget)}
        onClose={() => setPayTarget(null)}
        title={`Catat Pembayaran — ${payTarget?.partyName ?? ''}`}
        description={`Sisa tagihan: ${formatIDR(payTarget?.remainingAmount ?? 0)}. Otomatis tercatat di Buku Kas.`}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleRecordPayment} className="space-y-4">
          <Input
            label="Nominal Pembayaran / Cicilan (Rp) *"
            type="number"
            min="1"
            value={payAmount}
            onChange={(e) => setPayAmount(e.target.value)}
            className="text-lg font-bold tabular-nums-velora"
            required
          />
          <div>
            <label className="block text-xs font-semibold text-velora-navy mb-1.5">
              Metode Pembayaran
            </label>
            <select
              value={payMethod}
              onChange={(e) => setPayMethod(e.target.value)}
              className="w-full h-11 px-3 rounded-[10px] border border-velora-border bg-white text-sm text-velora-navy"
            >
              <option value="transfer">Transfer Bank</option>
              <option value="cash">Tunai</option>
              <option value="qris">QRIS / E-Wallet</option>
            </select>
          </div>
          <Input
            label="Catatan"
            placeholder="Misal: Pelunasan invoice PO #1"
            value={payNote}
            onChange={(e) => setPayNote(e.target.value)}
          />
          <div className="pt-2 flex justify-end gap-2.5">
            <Button variant="outline" onClick={() => setPayTarget(null)}>
              Batal
            </Button>
            <Button type="submit" variant="primary" isLoading={paying}>
              Simpan Pembayaran
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
