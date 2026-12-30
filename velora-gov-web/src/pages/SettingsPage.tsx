import React, { useCallback, useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { apiFetch, formatIDR, type GovUser, type SectorsConfig } from '../lib/api';

interface SettingsPageProps {
  user: GovUser;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({ user }) => {
  const isSuperAdmin = user.role === 'super_admin';
  const [config, setConfig] = useState<SectorsConfig | null>(null);
  const [targetPad, setTargetPad] = useState('');
  const [rates, setRates] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);

  const loadConfig = useCallback(async () => {
    const data = await apiFetch<SectorsConfig>('/api/v1/gov/sectors');
    setConfig(data);
    setTargetPad(String(data.targetPadYearly));
    const map: Record<string, string> = {};
    data.sectors.forEach((s) => {
      map[s.id] = String(s.defaultRate);
    });
    setRates(map);
  }, []);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  const handleSaveTarget = async () => {
    await apiFetch('/api/v1/gov/region/target', {
      method: 'PUT',
      body: JSON.stringify({ targetPadYearly: Number.parseFloat(targetPad || '0') || 0 }),
    });
    setMsg('Target PAD tahunan diperbarui dan dicatat di Audit Trail.');
    await loadConfig();
  };

  const handleSaveSector = async (id: string) => {
    await apiFetch(`/api/v1/gov/sectors/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ defaultRate: Number.parseFloat(rates[id] || '10') || 10 }),
    });
    setMsg('Tarif PBJT sektor diperbarui dan dicatat di Audit Trail.');
    await loadConfig();
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="font-display text-2xl font-extrabold text-velora-navy">
          Master Tarif PBJT & Target PAD
        </h1>
        <p className="text-xs text-velora-muted">
          {isSuperAdmin
            ? 'Konfigurasi tarif sesuai Perda dan target penerimaan PAD tahunan.'
            : 'Mode Baca-Saja (hanya Super Admin yang dapat mengubah tarif & target PAD).'}
        </p>
      </div>

      {msg && (
        <div className="p-3 rounded-[10px] bg-velora-teal-soft text-[#0B806B] text-xs font-semibold">
          {msg}
        </div>
      )}

      {/* Target PAD Tahunan */}
      <div className="bg-white rounded-[14px] border border-velora-border p-5 space-y-3">
        <h2 className="font-display text-base font-extrabold text-velora-navy">
          Target PAD Tahunan — {config?.regionName}
        </h2>
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="number"
            disabled={!isSuperAdmin}
            value={targetPad}
            onChange={(e) => setTargetPad(e.target.value)}
            className="flex-1 min-w-[220px] h-11 px-3.5 rounded-[10px] border border-velora-border text-sm font-bold tabular-nums-velora disabled:bg-slate-50"
          />
          {isSuperAdmin && (
            <button
              type="button"
              onClick={() => void handleSaveTarget()}
              className="h-11 px-4 rounded-[10px] bg-velora-teal text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Save className="h-4 w-4" /> Simpan Target
            </button>
          )}
        </div>
        <p className="text-xs text-velora-muted tabular-nums-velora">
          Format Rupiah: <strong>{formatIDR(Number.parseFloat(targetPad || '0') || 0)}</strong>
        </p>
      </div>

      {/* Master Tarif Sektor PBJT */}
      <div className="bg-white rounded-[14px] border border-velora-border overflow-hidden">
        <div className="px-5 py-4 border-b border-velora-border font-display text-sm font-extrabold text-velora-navy">
          Master Tarif PBJT per Sektor (Perda)
        </div>
        <div className="divide-y divide-velora-border/70">
          {(config?.sectors ?? []).map((s) => (
            <div key={s.id} className="p-4 flex items-center justify-between gap-4 text-xs">
              <span className="font-bold text-velora-navy">{s.name}</span>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  max="75"
                  disabled={!isSuperAdmin}
                  value={rates[s.id] ?? ''}
                  onChange={(e) => setRates((prev) => ({ ...prev, [s.id]: e.target.value }))}
                  className="w-24 h-9 px-2.5 rounded-[8px] border border-velora-border text-right font-bold tabular-nums-velora disabled:bg-slate-50"
                />
                <span className="font-bold text-velora-muted">%</span>
                {isSuperAdmin && (
                  <button
                    type="button"
                    onClick={() => void handleSaveSector(s.id)}
                    className="h-9 px-3 rounded-[8px] bg-velora-navy text-white font-bold"
                  >
                    Simpan
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
