import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bike,
  Car,
  CheckCircle2,
  Clock,
  CreditCard,
  LogIn,
  LogOut,
  QrCode,
  Search,
  Truck,
} from 'lucide-react';
import { Badge, Button, Card, Input } from '@/components/ui';
import { formatIDR } from '@/lib/format';
import {
  ipcParkingCheckIn,
  ipcParkingCheckout,
  ipcParkingListActive,
  type ParkingTicketDto,
} from '@/lib/posModesTauri';
import type { TransactionReceiptDto } from '@/types/pos';

interface ParkingPosViewProps {
  outletId: string;
  shiftId: string;
  cashierId: string;
  pbjtRate: number;
  onReceiptIssued: (receipt: TransactionReceiptDto) => void;
  onToast: (msg: string) => void;
}

const VEHICLE_OPTIONS = [
  { id: 'motor' as const, label: 'Motor (R2)', rate: 2000, Icon: Bike },
  { id: 'mobil' as const, label: 'Mobil (R4)', rate: 5000, Icon: Car },
  { id: 'bus_truk' as const, label: 'Bus / Truk', rate: 10000, Icon: Truck },
];

export const ParkingPosView: React.FC<ParkingPosViewProps> = ({
  outletId,
  shiftId,
  cashierId,
  pbjtRate,
  onReceiptIssued,
  onToast,
}) => {
  const [tickets, setTickets] = useState<ParkingTicketDto[]>([]);
  const [vehicleType, setVehicleType] = useState<'motor' | 'mobil' | 'bus_truk'>('motor');
  const [pricingMode, setPricingMode] = useState<'flat' | 'hourly'>('hourly');
  const [plateInput, setPlateInput] = useState('');
  const [checkingIn, setCheckingIn] = useState(false);

  const [exitSearch, setExitSearch] = useState('');
  const [checkingOutId, setCheckingOutId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const loadTickets = useCallback(async () => {
    try {
      const list = await ipcParkingListActive(outletId);
      setTickets(list);
    } catch (err) {
      onToast(err instanceof Error ? err.message : String(err));
    }
  }, [outletId, onToast]);

  useEffect(() => {
    void loadTickets();
    const timer = window.setInterval(() => setNowMs(Date.now()), 15000);
    return () => window.clearInterval(timer);
  }, [loadTickets]);

  const handleCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setCheckingIn(true);
    try {
      const opt = VEHICLE_OPTIONS.find((v) => v.id === vehicleType) ?? VEHICLE_OPTIONS[0];
      const ticket = await ipcParkingCheckIn({
        outletId,
        plateNumber: plateInput.trim().toUpperCase(),
        vehicleType,
        pricingMode,
        rateAmount: opt.rate,
      });
      setPlateInput('');
      onToast(`Karcis masuk ${ticket.ticketNo} tercetak.`);
      await loadTickets();
    } catch (err) {
      onToast(err instanceof Error ? err.message : String(err));
    } finally {
      setCheckingIn(false);
    }
  };

  const handleExitCheckout = async (
    ticket: ParkingTicketDto,
    method: 'cash' | 'qris'
  ) => {
    setCheckingOutId(ticket.id);
    try {
      const receipt = await ipcParkingCheckout({
        ticketId: ticket.id,
        shiftId,
        cashierId,
        paymentMethod: method,
      });
      onReceiptIssued(receipt);
      onToast(`Kendaraan keluar (${ticket.ticketNo}) — PBJT tercatat.`);
      await loadTickets();
    } catch (err) {
      onToast(err instanceof Error ? err.message : String(err));
    } finally {
      setCheckingOutId(null);
    }
  };

  const filteredTickets = useMemo(() => {
    const q = exitSearch.trim().toUpperCase();
    if (!q) return tickets;
    return tickets.filter(
      (t) => t.ticketNo.toUpperCase().includes(q) || t.plateNumber.toUpperCase().includes(q)
    );
  }, [tickets, exitSearch]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* PANEL KIRI: KENDARAAN MASUK */}
      <Card elevated className="lg:col-span-5 space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg font-extrabold text-velora-navy flex items-center gap-2">
              <LogIn className="h-5 w-5 text-velora-teal" />
              Kendaraan Masuk
            </h2>
            <p className="text-xs text-velora-muted">
              Pilih jenis kendaraan &amp; ketik plat nomor (opsional) untuk cetak karcis instan.
            </p>
          </div>
          <Badge variant="teal">PBJT {pbjtRate}%</Badge>
        </div>

        <form onSubmit={handleCheckIn} className="space-y-4">
          <div className="grid grid-cols-3 gap-2.5">
            {VEHICLE_OPTIONS.map(({ id, label, rate, Icon }) => {
              const selected = vehicleType === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setVehicleType(id)}
                  className={`p-3.5 rounded-[12px] border-2 text-center transition-all flex flex-col items-center gap-1.5 ${
                    selected
                      ? 'border-velora-teal bg-velora-teal-soft/70'
                      : 'border-velora-border bg-white hover:border-velora-blue/40'
                  }`}
                >
                  <Icon
                    className={`h-6 w-6 ${
                      selected ? 'text-velora-teal' : 'text-velora-navy'
                    }`}
                  />
                  <span className="text-xs font-bold text-velora-navy">{label}</span>
                  <span className="text-[11px] font-semibold text-velora-blue tabular-nums-velora">
                    {formatIDR(rate)}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            {(['hourly', 'flat'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setPricingMode(m)}
                className={`flex-1 py-2 rounded-[10px] text-xs font-bold border transition-all ${
                  pricingMode === m
                    ? 'bg-velora-navy text-white border-velora-navy'
                    : 'bg-velora-cloud text-velora-slate border-velora-border'
                }`}
              >
                {m === 'hourly' ? 'Tarif Progresif (Per Jam)' : 'Tarif Flat (Sekali Masuk)'}
              </button>
            ))}
          </div>

          <Input
            label="Nomor Polisi / Plat (Opsional)"
            placeholder="Contoh: DA 1234 AB"
            value={plateInput}
            onChange={(e) => setPlateInput(e.target.value.toUpperCase())}
            className="uppercase font-bold tracking-wider"
          />

          <Button
            type="submit"
            variant="primary"
            size="lg"
            fullWidth
            isLoading={checkingIn}
            leftIcon={<CheckCircle2 className="h-5 w-5" />}
          >
            Cetak Karcis Masuk Instan
          </Button>
        </form>
      </Card>

      {/* PANEL KANAN: KENDARAAN KELUAR */}
      <Card elevated className="lg:col-span-7 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-extrabold text-velora-navy flex items-center gap-2">
              <LogOut className="h-5 w-5 text-velora-blue" />
              Kendaraan Keluar ({tickets.length} Terparkir)
            </h2>
            <p className="text-xs text-velora-muted">
              Cari plat nomor atau scan nomor karcis lalu proses bayar 1-klik.
            </p>
          </div>
        </div>

        <Input
          placeholder="Cari nomor plat (DA 1234) atau nomor karcis (PKR-...)..."
          value={exitSearch}
          onChange={(e) => setExitSearch(e.target.value)}
          leftAdornment={<Search className="h-4 w-4" />}
        />

        {filteredTickets.length === 0 ? (
          <div className="py-12 text-center text-xs text-velora-muted">
            Belum ada kendaraan yang sedang terparkir.
          </div>
        ) : (
          <div className="space-y-2.5 max-h-[460px] overflow-y-auto pr-1">
            {filteredTickets.map((t) => {
              const elapsedMin = Math.max(
                1,
                Math.ceil((nowMs - new Date(t.entryAt).getTime()) / 60000)
              );
              const hours = t.pricingMode === 'flat' ? 1 : Math.max(1, Math.ceil(elapsedMin / 60));
              const subtotal = hours * t.rateAmount;
              const estPbjt = Math.round((subtotal * pbjtRate) / 100);
              const estTotal = subtotal + estPbjt;

              return (
                <div
                  key={t.id}
                  className="p-3.5 rounded-[12px] border border-velora-border bg-velora-cloud/50 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-display text-sm font-extrabold text-velora-navy tabular-nums-velora">
                        {t.plateNumber || t.ticketNo}
                      </span>
                      <Badge variant="blue" size="sm">
                        {t.vehicleType === 'motor'
                          ? 'Motor'
                          : t.vehicleType === 'mobil'
                          ? 'Mobil'
                          : 'Bus/Truk'}
                      </Badge>
                      <Badge variant="neutral" size="sm">
                        {t.pricingMode === 'flat' ? 'Flat' : `${hours} jam`}
                      </Badge>
                    </div>
                    <p className="text-[11px] text-velora-muted flex items-center gap-1.5 tabular-nums-velora">
                      <Clock className="h-3 w-3" />
                      {t.ticketNo} • {elapsedMin} menit • Est. Total{' '}
                      <strong className="text-velora-navy">{formatIDR(estTotal)}</strong> (incl. PBJT{' '}
                      {formatIDR(estPbjt)})
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      variant="primary"
                      size="sm"
                      isLoading={checkingOutId === t.id}
                      leftIcon={<CreditCard className="h-3.5 w-3.5" />}
                      onClick={() => void handleExitCheckout(t, 'cash')}
                    >
                      Tunai
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      isLoading={checkingOutId === t.id}
                      leftIcon={<QrCode className="h-3.5 w-3.5" />}
                      onClick={() => void handleExitCheckout(t, 'qris')}
                    >
                      QRIS
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
};
