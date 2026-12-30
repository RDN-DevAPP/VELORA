import React from 'react';
import { HotelPosView } from '@/features/pos/components/HotelPosView';
import { EntertainmentPosView } from '@/features/pos/components/EntertainmentPosView';
import { ParkingPosView } from '@/features/pos/components/ParkingPosView';
import type { PosMode } from '@/types/app';
import type {
  HotelCheckoutCartDto,
  RentalCheckoutCartDto,
} from '@/lib/posModesTauri';
import type { TransactionReceiptDto } from '@/types/pos';

export interface PosModeRouterProps {
  posMode: PosMode;
  outletId: string;
  shiftId: string;
  cashierId: string;
  pbjtRate: number;
  sectorRefreshSignal: number;
  renderStandardCheckout: (options: { isRetailFast: boolean }) => React.ReactNode;
  onHotelCheckoutToPayment: (checkout: HotelCheckoutCartDto) => void;
  onEntertainmentQuickTicketPay: (ticketName: string, qty: number, unitPrice: number) => void;
  onEntertainmentStopToPayment: (checkout: RentalCheckoutCartDto) => void;
  onParkingReceiptIssued: (receipt: TransactionReceiptDto) => void;
  onToast: (msg: string) => void;
}

/**
 * Dynamic POS Router — merender antarmuka kasir adaptif sesuai `outlet.pos_mode`:
 * 1. `fnb`: Restoran & Kafe (Hold/Open Bill, Split Bill, Catatan Item, Kitchen Checker)
 * 2. `retail_fast`: Cepat Saji / Ritel (Auto-focus Barcode/SKU, tanpa Meja/Split, Bayar Cepat)
 * 3. `hotel`: Perhotelan (Grid Kamar, Check-In/Out, Deposit & Extra Service)
 * 4. `entertainment`: Hiburan & Sewa (Tiket Cepat & Live Timer Ruangan/Lapangan)
 * 5. `parking`: Parkir (Kendaraan Masuk & Keluar 1-Klik)
 */
export const PosModeRouter: React.FC<PosModeRouterProps> = ({
  posMode,
  outletId,
  shiftId,
  cashierId,
  pbjtRate,
  sectorRefreshSignal,
  renderStandardCheckout,
  onHotelCheckoutToPayment,
  onEntertainmentQuickTicketPay,
  onEntertainmentStopToPayment,
  onParkingReceiptIssued,
  onToast,
}) => {
  switch (posMode) {
    case 'retail_fast':
      return <>{renderStandardCheckout({ isRetailFast: true })}</>;

    case 'hotel':
      return (
        <div className="flex-1 p-4 sm:p-6 max-w-6xl w-full mx-auto">
          <HotelPosView
            outletId={outletId}
            onCheckoutToPayment={onHotelCheckoutToPayment}
            onToast={onToast}
            refreshSignal={sectorRefreshSignal}
          />
        </div>
      );

    case 'entertainment':
      return (
        <div className="flex-1 p-4 sm:p-6 max-w-6xl w-full mx-auto">
          <EntertainmentPosView
            outletId={outletId}
            onQuickTicketPay={onEntertainmentQuickTicketPay}
            onStopSessionToPayment={onEntertainmentStopToPayment}
            onToast={onToast}
            refreshSignal={sectorRefreshSignal}
          />
        </div>
      );

    case 'parking':
      return (
        <div className="flex-1 p-4 sm:p-6 max-w-6xl w-full mx-auto">
          <ParkingPosView
            outletId={outletId}
            shiftId={shiftId}
            cashierId={cashierId}
            pbjtRate={pbjtRate}
            onReceiptIssued={onParkingReceiptIssued}
            onToast={onToast}
          />
        </div>
      );

    case 'fnb':
    default:
      return <>{renderStandardCheckout({ isRetailFast: false })}</>;
  }
};
