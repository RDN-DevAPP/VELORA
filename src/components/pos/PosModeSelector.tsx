import React from 'react';
import { BedDouble, Car, Gamepad2, ShoppingBag, UtensilsCrossed } from 'lucide-react';
import type { PosMode } from '@/types/app';

export interface PosModeMeta {
  id: PosMode;
  label: string;
  sector: string;
  desc: string;
  Icon: React.FC<{ className?: string }>;
}

export const POS_MODES: PosModeMeta[] = [
  {
    id: 'fnb',
    label: 'F&B / Restoran',
    sector: 'PBJT Makanan & Minuman',
    desc: 'Meja/Hold, Split Bill, Catatan Item & Kitchen Checker',
    Icon: UtensilsCrossed,
  },
  {
    id: 'retail_fast',
    label: 'Cepat Saji / Ritel',
    sector: 'PBJT Take-Away / Bakery',
    desc: 'Auto-focus Barcode, SKU Instan & Bayar Cepat 1-Klik',
    Icon: ShoppingBag,
  },
  {
    id: 'hotel',
    label: 'Perhotelan',
    sector: 'PBJT Jasa Perhotelan',
    desc: 'Grid Kamar, Check-In/Out, Deposit & Extra Service',
    Icon: BedDouble,
  },
  {
    id: 'entertainment',
    label: 'Hiburan & Sewa',
    sector: 'PBJT Kesenian & Hiburan',
    desc: 'Tiket Masuk Cepat & Live Timer Ruangan / Lapangan',
    Icon: Gamepad2,
  },
  {
    id: 'parking',
    label: 'Parkir',
    sector: 'PBJT Jasa Parkir',
    desc: 'Karcis Masuk R2/R4 & Keluar Hitung Durasi Instan',
    Icon: Car,
  },
];

export function getPosModeMeta(mode?: string): PosModeMeta {
  return POS_MODES.find((m) => m.id === mode) ?? POS_MODES[0];
}

interface PosModeSelectorProps {
  value: PosMode;
  onChange: (mode: PosMode) => void;
  compact?: boolean;
}

export const PosModeSelector: React.FC<PosModeSelectorProps> = ({
  value,
  onChange,
  compact = false,
}) => {
  return (
    <div
      className={`grid grid-cols-1 ${
        compact ? 'sm:grid-cols-2' : 'sm:grid-cols-2 lg:grid-cols-5'
      } gap-2.5`}
    >
      {POS_MODES.map(({ id, label, sector, desc, Icon }) => {
        const selected = value === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => onChange(id)}
            className={`text-left p-3.5 rounded-[12px] border-2 transition-all flex flex-col justify-between gap-2 ${
              selected
                ? 'border-velora-teal bg-velora-teal-soft/60 shadow-velora-sm'
                : 'border-velora-border bg-white hover:border-velora-blue/40'
            }`}
          >
            <div className="flex items-center gap-2">
              <div
                className={`h-8 w-8 rounded-[8px] flex items-center justify-center shrink-0 ${
                  selected
                    ? 'bg-velora-teal text-white'
                    : 'bg-velora-cloud text-velora-navy'
                }`}
              >
                <Icon className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-velora-navy leading-tight truncate">{label}</p>
                <p className="text-[10px] text-velora-blue font-semibold truncate">{sector}</p>
              </div>
            </div>
            <p className="text-[11px] text-velora-muted leading-snug">{desc}</p>
          </button>
        );
      })}
    </div>
  );
};
