import React, { useCallback, useEffect, useState } from 'react';
import {
  BedDouble,
  CheckCircle2,
  CreditCard,
  Plus,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { Badge, Button, Card, Input, Modal } from '@/components/ui';
import { formatIDR } from '@/lib/format';
import {
  ipcHotelAddExtra,
  ipcHotelCheckIn,
  ipcHotelCheckoutToCart,
  ipcHotelListActive,
  type HotelCheckoutCartDto,
  type HotelStayDto,
} from '@/lib/posModesTauri';

const DEFAULT_ROOMS = [
  '101', '102', '103', '104', '105', '106',
  '201', '202', '203', '204', '205', '206',
];

const QUICK_EXTRAS = [
  { name: 'Laundry Express', unitPrice: 35000 },
  { name: 'Extra Bed', unitPrice: 150000 },
  { name: 'Mini Bar', unitPrice: 45000 },
  { name: 'Sarapan Tambahan', unitPrice: 65000 },
];

interface HotelPosViewProps {
  outletId: string;
  onCheckoutToPayment: (checkout: HotelCheckoutCartDto) => void;
  onToast: (msg: string) => void;
  refreshSignal: number;
}

export const HotelPosView: React.FC<HotelPosViewProps> = ({
  outletId,
  onCheckoutToPayment,
  onToast,
  refreshSignal,
}) => {
  const [stays, setStays] = useState<HotelStayDto[]>([]);
  const [loading, setLoading] = useState(true);

  // Modal Check-In
  const [checkInRoom, setCheckInRoom] = useState<string | null>(null);
  const [guestName, setGuestName] = useState('');
  const [nights, setNights] = useState('1');
  const [ratePerNight, setRatePerNight] = useState('350000');
  const [depositAmount, setDepositAmount] = useState('0');
  const [saving, setSaving] = useState(false);

  // Modal Kamar Terisi (Detail + Extra + Checkout)
  const [selectedStay, setSelectedStay] = useState<HotelStayDto | null>(null);
  const [extraName, setExtraName] = useState('');
  const [extraQty, setExtraQty] = useState('1');
  const [extraPrice, setExtraPrice] = useState('');
  const [addingExtra, setAddingExtra] = useState(false);

  const loadStays = useCallback(async () => {
    try {
      const list = await ipcHotelListActive(outletId);
      setStays(list);
      setSelectedStay((prev) =>
        prev ? list.find((s) => s.id === prev.id) ?? null : null
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [outletId, onToast]);

  useEffect(() => {
    void loadStays();
  }, [loadStays, refreshSignal]);

  const stayByRoom = new Map(stays.map((s) => [s.roomNumber, s]));
  const allRooms = Array.from(
    new Set([...DEFAULT_ROOMS, ...stays.map((s) => s.roomNumber)])
  ).sort();

  const openCheckIn = (room: string) => {
    setCheckInRoom(room);
    setGuestName('');
    setNights('1');
    setRatePerNight('350000');
    setDepositAmount('0');
  };

  const handleCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkInRoom) return;
    setSaving(true);
    try {
      await ipcHotelCheckIn({
        outletId,
        roomNumber: checkInRoom,
        guestName: guestName.trim(),
        nights: Math.max(1, Number.parseInt(nights, 10) || 1),
        ratePerNight: Math.max(0, Number.parseFloat(ratePerNight) || 0),
        depositAmount: Math.max(0, Number.parseFloat(depositAmount) || 0),
      });
      onToast(`Check-In Kamar ${checkInRoom} berhasil dicatat.`);
      setCheckInRoom(null);
      await loadStays();
    } catch (err) {
      onToast(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleAddExtra = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStay) return;
    setAddingExtra(true);
    try {
      const updated = await ipcHotelAddExtra({
        stayId: selectedStay.id,
        name: extraName.trim(),
        qty: Math.max(1, Number.parseFloat(extraQty) || 1),
        unitPrice: Math.max(0, Number.parseFloat(extraPrice) || 0),
      });
      setSelectedStay(updated);
      setExtraName('');
      setExtraQty('1');
      setExtraPrice('');
      onToast('Layanan extra ditambahkan ke tagihan kamar.');
      await loadStays();
    } catch (err) {
      onToast(err instanceof Error ? err.message : String(err));
    } finally {
      setAddingExtra(false);
    }
  };

  const handleCheckout = async (stay: HotelStayDto) => {
    try {
      const cartData = await ipcHotelCheckoutToCart(stay.id);
      setSelectedStay(null);
      onCheckoutToPayment(cartData);
    } catch (err) {
      onToast(err instanceof Error ? err.message : String(err));
    }
  };

  const occupiedCount = stays.length;
  const availableCount = Math.max(0, allRooms.length - occupiedCount);

  return (
    <div className="space-y-5">
      {/* Header Legend */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-extrabold text-velora-navy flex items-center gap-2">
            <BedDouble className="h-5 w-5 text-velora-teal" />
            Grid Kamar Perhotelan (PBJT Perhotelan)
          </h2>
          <p className="text-xs text-velora-muted">
            Klik kamar hijau untuk Check-In tamu baru, atau kamar biru untuk Extra Service &amp; Check-Out.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Badge variant="teal" className="tabular-nums-velora">
            Tersedia: {availableCount}
          </Badge>
          <Badge variant="blue" className="tabular-nums-velora">
            Terisi: {occupiedCount}
          </Badge>
          <Button
            variant="outline"
            size="sm"
            leftIcon={<Plus className="h-3.5 w-3.5" />}
            onClick={() => openCheckIn(`30${stays.length + 1}`)}
          >
            Kamar Kustom
          </Button>
        </div>
      </div>

      {loading ? (
        <Card className="text-center py-12 text-xs text-velora-muted">Memuat status kamar...</Card>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3.5">
          {allRooms.map((room) => {
            const stay = stayByRoom.get(room);
            const isOccupied = Boolean(stay);
            const extrasTotal = stay
              ? stay.extras.reduce((acc, ex) => acc + ex.qty * ex.unitPrice, 0)
              : 0;
            const estTotal = stay
              ? stay.nights * stay.ratePerNight + extrasTotal
              : 0;

            return (
              <button
                key={room}
                type="button"
                onClick={() => (stay ? setSelectedStay(stay) : openCheckIn(room))}
                className={`p-4 rounded-[14px] border-2 text-left transition-all flex flex-col justify-between min-h-[132px] ${
                  isOccupied
                    ? 'border-velora-blue bg-velora-blue-soft/60 hover:border-velora-blue'
                    : 'border-velora-teal/60 bg-velora-teal-soft/50 hover:border-velora-teal'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-display text-lg font-extrabold text-velora-navy tabular-nums-velora">
                    {room}
                  </span>
                  <Badge variant={isOccupied ? 'blue' : 'teal'} size="sm">
                    {isOccupied ? 'Terisi' : 'Tersedia'}
                  </Badge>
                </div>

                {stay ? (
                  <div className="mt-3 space-y-0.5">
                    <p className="text-xs font-bold text-velora-navy truncate">{stay.guestName}</p>
                    <p className="text-[11px] text-velora-muted tabular-nums-velora">
                      {stay.nights} malam • {stay.extras.length} extra
                    </p>
                    <p className="text-xs font-extrabold text-velora-blue tabular-nums-velora">
                      {formatIDR(estTotal)}
                    </p>
                  </div>
                ) : (
                  <div className="mt-3 text-[11px] font-semibold text-velora-teal flex items-center gap-1">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Ketuk untuk Check-In
                  </div>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Modal Check-In */}
      <Modal
        open={Boolean(checkInRoom)}
        onClose={() => setCheckInRoom(null)}
        title={`Check-In Kamar ${checkInRoom ?? ''}`}
        description="Catat data tamu, jumlah malam, tarif kamar, dan uang deposit (opsional)."
      >
        <form onSubmit={handleCheckIn} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Nomor Kamar *"
              value={checkInRoom ?? ''}
              onChange={(e) => setCheckInRoom(e.target.value)}
              required
            />
            <Input
              label="Nama Tamu *"
              placeholder="Contoh: Budi Santoso"
              value={guestName}
              onChange={(e) => setGuestName(e.target.value)}
              leftAdornment={<UserCheck className="h-4 w-4" />}
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input
              label="Jumlah Malam *"
              type="number"
              min="1"
              value={nights}
              onChange={(e) => setNights(e.target.value)}
              className="tabular-nums-velora"
              required
            />
            <Input
              label="Tarif / Malam (Rp) *"
              type="number"
              min="1000"
              step="1000"
              value={ratePerNight}
              onChange={(e) => setRatePerNight(e.target.value)}
              className="tabular-nums-velora"
              required
            />
            <Input
              label="Deposit (Rp)"
              type="number"
              min="0"
              step="1000"
              value={depositAmount}
              onChange={(e) => setDepositAmount(e.target.value)}
              className="tabular-nums-velora"
            />
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setCheckInRoom(null)}>
              Batal
            </Button>
            <Button type="submit" variant="primary" isLoading={saving}>
              Simpan Check-In
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Detail Kamar Terisi */}
      <Modal
        open={Boolean(selectedStay)}
        onClose={() => setSelectedStay(null)}
        title={`Kamar ${selectedStay?.roomNumber ?? ''} — ${selectedStay?.guestName ?? ''}`}
        description="Tambahkan layanan ekstra atau lanjutkan ke Check-Out & Pembayaran PBJT."
        maxWidthClass="max-w-xl"
      >
        {selectedStay && (
          <div className="space-y-4">
            <div className="p-3.5 rounded-[12px] bg-velora-cloud border border-velora-border text-xs space-y-1.5">
              <div className="flex justify-between">
                <span className="text-velora-muted">Sewa Kamar ({selectedStay.nights} malam)</span>
                <span className="font-bold text-velora-navy tabular-nums-velora">
                  {formatIDR(selectedStay.nights * selectedStay.ratePerNight)}
                </span>
              </div>
              {selectedStay.extras.map((ex) => (
                <div key={ex.id} className="flex justify-between">
                  <span className="text-velora-muted">
                    Extra: {ex.name} × {ex.qty}
                  </span>
                  <span className="font-semibold text-velora-navy tabular-nums-velora">
                    {formatIDR(ex.qty * ex.unitPrice)}
                  </span>
                </div>
              ))}
              {selectedStay.depositAmount > 0 && (
                <div className="flex justify-between text-velora-teal pt-1 border-t border-velora-border">
                  <span>Deposit Tercatat</span>
                  <span className="font-bold tabular-nums-velora">
                    - {formatIDR(selectedStay.depositAmount)}
                  </span>
                </div>
              )}
            </div>

            {/* Quick Extra Buttons */}
            <div>
              <p className="text-xs font-bold text-velora-navy mb-2 flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-velora-blue" />
                Tambah Extra Service Cepat
              </p>
              <div className="flex flex-wrap gap-1.5 mb-3">
                {QUICK_EXTRAS.map((q) => (
                  <button
                    key={q.name}
                    type="button"
                    onClick={() => {
                      setExtraName(q.name);
                      setExtraPrice(String(q.unitPrice));
                      setExtraQty('1');
                    }}
                    className="px-2.5 py-1.5 rounded-[8px] border border-velora-border bg-velora-cloud hover:border-velora-blue text-[11px] font-semibold text-velora-navy"
                  >
                    + {q.name} ({formatIDR(q.unitPrice)})
                  </button>
                ))}
              </div>

              <form onSubmit={handleAddExtra} className="grid grid-cols-12 gap-2 items-end">
                <div className="col-span-5">
                  <Input
                    label="Layanan"
                    placeholder="Nama extra..."
                    value={extraName}
                    onChange={(e) => setExtraName(e.target.value)}
                    required
                  />
                </div>
                <div className="col-span-2">
                  <Input
                    label="Qty"
                    type="number"
                    min="1"
                    value={extraQty}
                    onChange={(e) => setExtraQty(e.target.value)}
                    className="tabular-nums-velora"
                    required
                  />
                </div>
                <div className="col-span-3">
                  <Input
                    label="Harga (Rp)"
                    type="number"
                    min="1000"
                    value={extraPrice}
                    onChange={(e) => setExtraPrice(e.target.value)}
                    className="tabular-nums-velora"
                    required
                  />
                </div>
                <div className="col-span-2">
                  <Button type="submit" variant="secondary" fullWidth isLoading={addingExtra}>
                    +
                  </Button>
                </div>
              </form>
            </div>

            <div className="pt-3 border-t border-velora-border flex justify-end gap-2.5">
              <Button variant="outline" onClick={() => setSelectedStay(null)}>
                Tutup
              </Button>
              <Button
                variant="primary"
                leftIcon={<CreditCard className="h-4 w-4" />}
                onClick={() => void handleCheckout(selectedStay)}
              >
                Check-Out &amp; Bayar
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
