import React, { useCallback, useEffect, useState } from 'react';
import {
  Clock,
  CreditCard,
  Gamepad2,
  Play,
  Square,
  Ticket,
} from 'lucide-react';
import { Badge, Button, Card, Input, Modal } from '@/components/ui';
import { formatIDR } from '@/lib/format';
import {
  ipcRentalListActive,
  ipcRentalStartSession,
  ipcRentalStopToCart,
  type RentalCheckoutCartDto,
  type RentalSessionDto,
} from '@/lib/posModesTauri';

const QUICK_TICKETS = [
  { id: 'tkt-dewasa', name: 'Tiket Masuk Dewasa', price: 35000, desc: 'Akses reguler 1 orang' },
  { id: 'tkt-anak', name: 'Tiket Masuk Anak', price: 20000, desc: 'Usia di bawah 12 tahun' },
  { id: 'tkt-vip', name: 'Tiket VIP / Fast Track', price: 75000, desc: 'Prioritas + lounge' },
  { id: 'tkt-terusan', name: 'Tiket Terusan All-In', price: 120000, desc: 'Semua wahana & area' },
];

const DEFAULT_RESOURCES = [
  { name: 'Room VIP 1', rate: 120000 },
  { name: 'Room VIP 2', rate: 120000 },
  { name: 'Meja Biliar 1', rate: 50000 },
  { name: 'Meja Biliar 2', rate: 50000 },
  { name: 'Lapangan Futsal A', rate: 150000 },
  { name: 'Lapangan Badminton 1', rate: 60000 },
];

function formatStopwatch(startedAtIso: string, nowMs: number): string {
  const startedMs = new Date(startedAtIso).getTime();
  const diffSec = Math.max(0, Math.floor((nowMs - startedMs) / 1000));
  const hrs = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

interface EntertainmentPosViewProps {
  outletId: string;
  onQuickTicketPay: (ticketName: string, qty: number, unitPrice: number) => void;
  onStopSessionToPayment: (checkout: RentalCheckoutCartDto) => void;
  onToast: (msg: string) => void;
  refreshSignal: number;
}

export const EntertainmentPosView: React.FC<EntertainmentPosViewProps> = ({
  outletId,
  onQuickTicketPay,
  onStopSessionToPayment,
  onToast,
  refreshSignal,
}) => {
  const [subTab, setSubTab] = useState<'tickets' | 'timer'>('tickets');
  const [sessions, setSessions] = useState<RentalSessionDto[]>([]);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [ticketQty, setTicketQty] = useState<Record<string, number>>({});

  // Modal Mulai Sesi
  const [startModal, setStartModal] = useState<{ name: string; rate: number } | null>(null);
  const [customerName, setCustomerName] = useState('');
  const [customRate, setCustomRate] = useState('');
  const [starting, setStarting] = useState(false);

  const loadSessions = useCallback(async () => {
    try {
      const list = await ipcRentalListActive(outletId);
      setSessions(list);
    } catch (err) {
      onToast(err instanceof Error ? err.message : String(err));
    }
  }, [outletId, onToast]);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions, refreshSignal]);

  // Live stopwatch setiap 1 detik
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const activeByResource = new Map(sessions.map((s) => [s.resourceName, s]));

  const openStartModal = (name: string, rate: number) => {
    setStartModal({ name, rate });
    setCustomerName('');
    setCustomRate(String(rate));
  };

  const handleStartSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!startModal) return;
    setStarting(true);
    try {
      await ipcRentalStartSession({
        outletId,
        resourceName: startModal.name,
        customerName: customerName.trim(),
        hourlyRate: Math.max(1000, Number.parseFloat(customRate) || startModal.rate),
      });
      onToast(`Sesi ${startModal.name} dimulai.`);
      setStartModal(null);
      await loadSessions();
    } catch (err) {
      onToast(err instanceof Error ? err.message : String(err));
    } finally {
      setStarting(false);
    }
  };

  const handleStopAndPay = async (session: RentalSessionDto) => {
    try {
      const checkout = await ipcRentalStopToCart(session.id);
      onStopSessionToPayment(checkout);
    } catch (err) {
      onToast(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-extrabold text-velora-navy flex items-center gap-2">
            <Gamepad2 className="h-5 w-5 text-velora-teal" />
            Hiburan, Wisata &amp; Sewa Ruangan (PBJT Hiburan)
          </h2>
          <p className="text-xs text-velora-muted">
            Pilih penjualan tiket cepat atau kelola timer sewa ruangan/lapangan secara real-time.
          </p>
        </div>

        <div className="inline-flex bg-velora-surface border border-velora-border rounded-[12px] p-1 gap-1">
          <button
            type="button"
            onClick={() => setSubTab('tickets')}
            className={`px-3.5 py-2 rounded-[9px] text-xs font-bold inline-flex items-center gap-1.5 transition-all ${
              subTab === 'tickets'
                ? 'bg-velora-teal text-white'
                : 'text-velora-slate hover:bg-velora-cloud'
            }`}
          >
            <Ticket className="h-3.5 w-3.5" />
            Tiket Cepat
          </button>
          <button
            type="button"
            onClick={() => setSubTab('timer')}
            className={`px-3.5 py-2 rounded-[9px] text-xs font-bold inline-flex items-center gap-1.5 transition-all ${
              subTab === 'timer'
                ? 'bg-velora-blue text-white'
                : 'text-velora-slate hover:bg-velora-cloud'
            }`}
          >
            <Clock className="h-3.5 w-3.5" />
            Timer Ruangan ({sessions.length} Aktif)
          </button>
        </div>
      </div>

      {subTab === 'tickets' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {QUICK_TICKETS.map((t) => {
            const qty = ticketQty[t.id] ?? 1;
            return (
              <Card key={t.id} elevated className="flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <div className="h-10 w-10 rounded-[10px] bg-velora-teal-soft text-velora-teal flex items-center justify-center">
                      <Ticket className="h-5 w-5" />
                    </div>
                    <Badge variant="blue" size="sm">
                      PBJT Hiburan
                    </Badge>
                  </div>
                  <h3 className="font-display text-base font-bold text-velora-navy">{t.name}</h3>
                  <p className="text-xs text-velora-muted mt-0.5">{t.desc}</p>
                  <p className="font-display text-xl font-extrabold text-velora-teal mt-3 tabular-nums-velora">
                    {formatIDR(t.price)}
                  </p>
                </div>

                <div className="space-y-2.5 pt-3 border-t border-velora-border">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-velora-muted">Jumlah Tiket</span>
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setTicketQty((prev) => ({ ...prev, [t.id]: Math.max(1, qty - 1) }))
                        }
                        className="h-7 w-7 rounded-lg border border-velora-border font-bold text-sm"
                      >
                        -
                      </button>
                      <span className="w-6 text-center text-sm font-bold tabular-nums-velora">
                        {qty}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setTicketQty((prev) => ({ ...prev, [t.id]: qty + 1 }))
                        }
                        className="h-7 w-7 rounded-lg border border-velora-border font-bold text-sm"
                      >
                        +
                      </button>
                    </div>
                  </div>
                  <Button
                    variant="primary"
                    fullWidth
                    leftIcon={<CreditCard className="h-4 w-4" />}
                    onClick={() => onQuickTicketPay(t.name, qty, t.price)}
                  >
                    Bayar {formatIDR(t.price * qty)}
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {DEFAULT_RESOURCES.map((res) => {
            const active = activeByResource.get(res.name);
            return (
              <Card
                key={res.name}
                elevated
                className={`border-2 flex flex-col justify-between gap-4 ${
                  active ? 'border-velora-blue bg-velora-blue-soft/30' : 'border-velora-border'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-display text-base font-bold text-velora-navy">
                      {res.name}
                    </h3>
                    <p className="text-xs text-velora-muted tabular-nums-velora">
                      Tarif: {formatIDR(active ? active.hourlyRate : res.rate)} / jam
                    </p>
                  </div>
                  <Badge variant={active ? 'blue' : 'teal'} size="sm">
                    {active ? 'Sedang Main' : 'Kosong'}
                  </Badge>
                </div>

                {active ? (
                  <div className="space-y-3">
                    <div className="p-3 rounded-[10px] bg-velora-navy text-white text-center">
                      <p className="text-[10px] uppercase tracking-wider text-white/60">
                        Durasi Berjalan {active.customerName ? `• ${active.customerName}` : ''}
                      </p>
                      <p className="font-display text-2xl font-extrabold text-velora-teal tabular-nums-velora mt-0.5">
                        {formatStopwatch(active.startedAt, nowMs)}
                      </p>
                    </div>
                    <Button
                      variant="primary"
                      fullWidth
                      leftIcon={<Square className="h-4 w-4" />}
                      onClick={() => void handleStopAndPay(active)}
                    >
                      Selesai &amp; Bayar
                    </Button>
                  </div>
                ) : (
                  <Button
                    variant="secondary"
                    fullWidth
                    leftIcon={<Play className="h-4 w-4" />}
                    onClick={() => openStartModal(res.name, res.rate)}
                  >
                    Mulai Sesi
                  </Button>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {/* Modal Mulai Sesi */}
      <Modal
        open={Boolean(startModal)}
        onClose={() => setStartModal(null)}
        title={`Mulai Sesi — ${startModal?.name ?? ''}`}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleStartSession} className="space-y-4">
          <Input
            label="Nama Pelanggan / Grup (Opsional)"
            placeholder="Contoh: Pak Andi"
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
          />
          <Input
            label="Tarif per Jam (Rp) *"
            type="number"
            min="1000"
            step="1000"
            value={customRate}
            onChange={(e) => setCustomRate(e.target.value)}
            className="tabular-nums-velora"
            required
          />
          <div className="pt-2 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setStartModal(null)}>
              Batal
            </Button>
            <Button type="submit" variant="primary" isLoading={starting}>
              Mulai Timer
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
