import React, { useEffect, useState } from 'react';
import { apiFetch, type AuditLogItem } from '../lib/api';

export const AuditTrailPage: React.FC = () => {
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<AuditLogItem[]>('/api/v1/gov/audit-logs')
      .then(setLogs)
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-extrabold text-velora-navy">
          Immutable Audit Trail Pemda
        </h1>
        <p className="text-xs text-velora-muted">
          Catatan permanen seluruh aktivitas operator, registrasi Wajib Pajak, perubahan tarif, dan resolusi anomali.
        </p>
      </div>

      <div className="bg-white rounded-[14px] border border-velora-border overflow-hidden">
        {loading ? (
          <div className="py-12 text-center text-xs text-velora-muted">Memuat audit log...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-velora-cloud border-b border-velora-border text-[11px] font-bold uppercase tracking-wider text-velora-muted">
                  <th className="py-3 px-4">Waktu</th>
                  <th className="py-3 px-4">Operator</th>
                  <th className="py-3 px-4">Aksi</th>
                  <th className="py-3 px-4">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-velora-border/70 text-xs">
                {logs.map((log) => (
                  <tr key={log.id} className="hover:bg-velora-cloud/40">
                    <td className="py-3 px-4 text-velora-slate tabular-nums-velora whitespace-nowrap">
                      {new Date(log.createdAt).toLocaleString('id-ID')}
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-bold text-velora-navy">{log.actorName}</p>
                      <p className="text-[10px] uppercase text-velora-blue font-semibold">
                        {log.actorRole}
                      </p>
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] font-bold text-velora-navy">
                      {log.action}
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-velora-slate">
                      {JSON.stringify(log.detailsJson)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
