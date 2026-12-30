import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Layers } from 'lucide-react';
import { Badge, Button, Card, StatusIndicator } from '@/components/ui';
import type { NavItemConfig } from '../navigation';

interface ModulePlaceholderPageProps {
  item: NavItemConfig;
}

export const ModulePlaceholderPage: React.FC<ModulePlaceholderPageProps> = ({ item }) => {
  const navigate = useNavigate();
  const Icon = item.icon;

  return (
    <div className="max-w-3xl space-y-5">
      <Card elevated padding="lg">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-velora-border">
          <div className="flex items-start gap-4">
            <div className="h-12 w-12 rounded-xl bg-velora-navy text-velora-teal flex items-center justify-center shrink-0">
              <Icon className="h-6 w-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2 mb-1.5">
                <Badge variant={item.requiresPro ? 'blue' : 'teal'} size="sm">
                  {item.requiresPro ? 'Manajemen Pro' : item.phaseHint}
                </Badge>
                {item.id === 'server-pemda' && (
                  <StatusIndicator
                    status="offline_local"
                    label="Status: Offline / Belum Terhubung"
                    compact
                  />
                )}
              </div>
              <h2 className="font-display text-xl font-extrabold text-velora-navy">
                {item.label}
              </h2>
              <p className="text-sm text-velora-slate mt-1 leading-relaxed">{item.description}</p>
            </div>
          </div>
        </div>

        <div className="pt-5 space-y-4">
          <div className="flex items-center gap-2 text-xs font-bold text-velora-navy uppercase tracking-wider">
            <Layers className="h-4 w-4 text-velora-blue" />
            <span>Rencana Implementasi ({item.phaseHint})</span>
          </div>

          <ul className="space-y-2.5">
            {item.highlights.map((point) => (
              <li
                key={point}
                className="flex items-start gap-2.5 p-3 rounded-[10px] bg-velora-cloud text-xs text-velora-slate"
              >
                <CheckCircle2 className="h-4 w-4 text-velora-teal shrink-0 mt-0.5" />
                <span>{point}</span>
              </li>
            ))}
          </ul>

          <div className="pt-3 flex items-center justify-between gap-3 border-t border-velora-border">
            <p className="text-xs text-velora-muted">
              Skema tabel SQLite pendukung modul ini telah tersedia sejak Fase 1.
            </p>
            <Button
              variant="outline"
              size="sm"
              leftIcon={<ArrowLeft className="h-4 w-4" />}
              onClick={() => navigate('/')}
            >
              Kembali ke Dashboard
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
};
