import React from 'react';
import { Cloud, HardDrive, Radio } from 'lucide-react';

export type ConnectionStatus = 'offline_local' | 'hub_active' | 'synced';

export interface StatusIndicatorProps {
  status: ConnectionStatus;
  label?: string;
  compact?: boolean;
}

const statusMeta: Record<
  ConnectionStatus,
  {
    defaultLabel: string;
    dotClass: string;
    containerClass: string;
    Icon: React.ComponentType<{ className?: string }>;
  }
> = {
  offline_local: {
    defaultLabel: 'Offline / Lokal',
    dotClass: 'bg-slate-400',
    containerClass: 'bg-slate-100 text-velora-slate ring-1 ring-slate-200',
    Icon: HardDrive,
  },
  hub_active: {
    defaultLabel: 'Hub Aktif',
    dotClass: 'bg-velora-teal animate-pulse',
    containerClass: 'bg-velora-teal-soft text-[#0B806B] ring-1 ring-velora-teal/30',
    Icon: Radio,
  },
  synced: {
    defaultLabel: 'Tersinkronisasi',
    dotClass: 'bg-velora-blue',
    containerClass: 'bg-velora-blue-soft text-velora-blue ring-1 ring-velora-blue/25',
    Icon: Cloud,
  },
};

export const StatusIndicator: React.FC<StatusIndicatorProps> = ({
  status,
  label,
  compact = false,
}) => {
  const meta = statusMeta[status];
  const Icon = meta.Icon;

  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full font-semibold whitespace-nowrap ${
        compact ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-1.5 text-xs'
      } ${meta.containerClass}`}
    >
      <span className={`h-2 w-2 rounded-full shrink-0 ${meta.dotClass}`} />
      <Icon className="h-3.5 w-3.5 shrink-0" />
      <span>{label ?? meta.defaultLabel}</span>
    </span>
  );
};
