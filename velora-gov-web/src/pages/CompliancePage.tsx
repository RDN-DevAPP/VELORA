import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, ShieldAlert } from 'lucide-react';
import { apiFetch, type ComplianceAlert } from '../lib/api';

export const CompliancePage: React.FC = () => {
  const [alerts, setAlerts] = useState<ComplianceAlert[]>([]);
  const [loading, setLoading] = useState(true);

  const loadAlerts = useCallback(async () => {
    setLoading(true);
    try {
      const list = await apiFetch<ComplianceAlert[]>('/api/v1/gov/alerts');
      setAlerts(list);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAlerts();
  }, [loadAlerts]);

  const handleResolve = async (id: string) => {
    await apiFetch(`/api/v1/gov/alerts/${id}/resolve`, { method: 'PATCH' });
    await loadAlerts();
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-extrabold text-velora-navy">
          VELORA GOV — Kepatuhan & Deteksi Anomali
        </h1>
        <p className="text-xs text-velora-muted">
          Peringatan otomatis atas rasio void tinggi (&gt; 15%), penurunan omzet drastis, atau perangkat tidak sinkron.
        </p>
      </div>

      {loading ? (
        <div className="bg-white rounded-[14px] border border-velora-border py-12 text-center text-xs text-velora-muted">
          Memuat peringatan kepatuhan...
        </div>
      ) : alerts.length === 0 ? (
        <div className="bg-white rounded-[14px] border border-velora-border py-12 text-center text-xs text-velora-muted">
          Tidak ada anomali kepatuhan yang tercatat saat ini.
        </div>
      ) : (
        <div className="space-y-3">
          {alerts.map((a) => (
            <div
              key={a.id}
              className={`bg-white rounded-[14px] border p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                a.isResolved
                  ? 'border-velora-border opacity-70'
                  : a.severity === 'high'
                  ? 'border-rose-300 bg-rose-50/40'
                  : 'border-amber-300 bg-amber-50/40'
              }`}
            >
              <div className="flex items-start gap-3">
                <ShieldAlert
                  className={`h-5 w-5 shrink-0 mt-0.5 ${
                    a.isResolved
                      ? 'text-velora-teal'
                      : a.severity === 'high'
                      ? 'text-rose-600'
                      : 'text-amber-600'
                  }`}
                />
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-display font-bold text-sm text-velora-navy">
                      {a.merchantName}
                    </span>
                    <span className="text-[11px] font-mono text-velora-muted">{a.npwpd}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                        a.severity === 'high'
                          ? 'bg-rose-100 text-rose-700'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {a.severity} • {a.alertType}
                    </span>
                  </div>
                  <p className="text-xs text-velora-slate">{a.message}</p>
                </div>
              </div>

              {a.isResolved ? (
                <span className="inline-flex items-center gap-1 text-xs font-bold text-velora-teal shrink-0">
                  <CheckCircle2 className="h-4 w-4" /> Ditindaklanjuti
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleResolve(a.id)}
                  className="h-9 px-3.5 rounded-[8px] bg-velora-navy text-white text-xs font-bold shrink-0 hover:bg-velora-navy-light"
                >
                  Tandai Ditindaklanjuti
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
