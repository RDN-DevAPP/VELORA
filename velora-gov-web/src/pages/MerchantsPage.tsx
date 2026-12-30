import React, { useCallback, useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { AlertTriangle, Check, Copy, Plus, Power, X } from 'lucide-react';
import {
  apiFetch,
  formatIDR,
  type CreateMerchantResponse,
  type MerchantItem,
} from '../lib/api';

const SECTORS = [
  'Makanan & Minuman',
  'Perhotelan',
  'Hiburan',
  'Parkir',
  'Tenaga Listrik',
];

export const MerchantsPage: React.FC = () => {
  const [merchants, setMerchants] = useState<MerchantItem[]>([]);
  const [sectorFilter, setSectorFilter] = useState('all');
  const [syncFilter, setSyncFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Modal Registrasi Wajib Pajak Baru
  const [registerOpen, setRegisterOpen] = useState(false);
  const [npwpd, setNpwpd] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [pbjtSector, setPbjtSector] = useState('Makanan & Minuman');
  const [district, setDistrict] = useState('');
  const [address, setAddress] = useState('');
  const [saving, setSaving] = useState(false);

  // Modal Hasil Token Sekali Tampil
  const [createdResult, setCreatedResult] = useState<CreateMerchantResponse | null>(null);
  const [copied, setCopied] = useState(false);

  const loadMerchants = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const p = new URLSearchParams();
      if (sectorFilter !== 'all') p.set('sector', sectorFilter);
      if (syncFilter !== 'all') p.set('sync_status', syncFilter);
      const list = await apiFetch<MerchantItem[]>(`/api/v1/gov/merchants?${p.toString()}`);
      setMerchants(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [sectorFilter, syncFilter]);

  useEffect(() => {
    void loadMerchants();
  }, [loadMerchants]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await apiFetch<CreateMerchantResponse>('/api/v1/gov/merchants', {
        method: 'POST',
        body: JSON.stringify({
          npwpd: npwpd.trim(),
          businessName: businessName.trim(),
          ownerName: ownerName.trim(),
          pbjtSector,
          district: district.trim(),
          address: address.trim(),
        }),
      });
      setRegisterOpen(false);
      setCreatedResult(res);
      setNpwpd('');
      setBusinessName('');
      setOwnerName('');
      setDistrict('');
      setAddress('');
      await loadMerchants();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (m: MerchantItem) => {
    const next = m.status === 'active' ? 'suspended' : 'active';
    try {
      await apiFetch(`/api/v1/gov/merchants/${m.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: next }),
      });
      await loadMerchants();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const copyToken = async (text: string) => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-velora-navy">
            VELORA GOV — Monitoring Wajib Pajak
          </h1>
          <p className="text-xs text-velora-muted">
            Daftarkan Wajib Pajak baru untuk menerbitkan API Token pairing ke aplikasi Owner Hub.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setRegisterOpen(true)}
          className="h-10 px-4 rounded-[10px] bg-velora-teal hover:bg-[#0FA388] text-white text-xs font-bold inline-flex items-center gap-2"
        >
          <Plus className="h-4 w-4" />
          + Daftarkan Wajib Pajak
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3">
        <select
          value={sectorFilter}
          onChange={(e) => setSectorFilter(e.target.value)}
          className="h-10 px-3 rounded-[10px] border border-velora-border bg-white text-xs font-semibold"
        >
          <option value="all">Semua Sektor</option>
          {SECTORS.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <select
          value={syncFilter}
          onChange={(e) => setSyncFilter(e.target.value)}
          className="h-10 px-3 rounded-[10px] border border-velora-border bg-white text-xs font-semibold"
        >
          <option value="all">Semua Status Perangkat</option>
          <option value="online">Aktif (&lt; 24 jam)</option>
          <option value="idle">Idle (1–3 hari)</option>
          <option value="offline">Offline / Belum Sync</option>
        </select>
      </div>

      {error && (
        <div className="p-3.5 rounded-[12px] bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Tabel Wajib Pajak */}
      <div className="bg-white rounded-[14px] border border-velora-border overflow-hidden">
        {loading ? (
          <div className="py-12 text-center text-xs text-velora-muted">Memuat Wajib Pajak...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-velora-cloud border-b border-velora-border text-[11px] font-bold uppercase tracking-wider text-velora-muted">
                  <th className="py-3.5 px-4">NPWPD & Usaha</th>
                  <th className="py-3.5 px-4">Sektor & Kecamatan</th>
                  <th className="py-3.5 px-4">Status Perangkat</th>
                  <th className="py-3.5 px-4 text-right">PBJT Bulan Ini</th>
                  <th className="py-3.5 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-velora-border/70 text-xs">
                {merchants.map((m) => (
                  <tr key={m.id} className="hover:bg-velora-cloud/50">
                    <td className="py-3.5 px-4">
                      <p className="font-bold text-velora-navy">{m.businessName}</p>
                      <p className="text-[11px] font-mono text-velora-muted">{m.npwpd}</p>
                    </td>
                    <td className="py-3.5 px-4">
                      <p className="font-semibold text-velora-slate">{m.pbjtSector}</p>
                      <p className="text-[11px] text-velora-muted">{m.district || '-'}</p>
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`inline-flex px-2.5 py-1 rounded-full text-[11px] font-bold ${
                          m.syncHealth === 'online'
                            ? 'bg-velora-teal-soft text-[#0B806B]'
                            : m.syncHealth === 'idle'
                            ? 'bg-amber-50 text-amber-700'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {m.syncHealth === 'online'
                          ? 'Aktif < 24 jam'
                          : m.syncHealth === 'idle'
                          ? 'Idle > 1 hari'
                          : m.lastSyncAt
                          ? 'Offline > 3 hari'
                          : 'Belum Sync'}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right font-display font-extrabold text-velora-blue tabular-nums-velora">
                      {formatIDR(m.monthPbjt)}
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => void handleToggleStatus(m)}
                        className={`px-3 py-1.5 rounded-[8px] border text-[11px] font-bold inline-flex items-center gap-1 ${
                          m.status === 'active'
                            ? 'border-rose-200 text-rose-600 hover:bg-rose-50'
                            : 'border-velora-teal text-velora-teal hover:bg-velora-teal-soft'
                        }`}
                      >
                        <Power className="h-3 w-3" />
                        {m.status === 'active' ? 'Suspend' : 'Aktifkan'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal Daftarkan Wajib Pajak */}
      {registerOpen && (
        <div className="fixed inset-0 z-50 bg-velora-navy/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-[16px] max-w-lg w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-extrabold text-velora-navy">
                Daftarkan Wajib Pajak Baru
              </h2>
              <button type="button" onClick={() => setRegisterOpen(false)}>
                <X className="h-4 w-4 text-velora-muted" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold block mb-1">NPWPD *</label>
                  <input
                    required
                    value={npwpd}
                    onChange={(e) => setNpwpd(e.target.value)}
                    placeholder="P.1.0001234.01.02"
                    className="w-full h-10 px-3 rounded-[8px] border border-velora-border"
                  />
                </div>
                <div>
                  <label className="font-bold block mb-1">Sektor PBJT *</label>
                  <select
                    value={pbjtSector}
                    onChange={(e) => setPbjtSector(e.target.value)}
                    className="w-full h-10 px-3 rounded-[8px] border border-velora-border bg-white"
                  >
                    {SECTORS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold block mb-1">Nama Usaha *</label>
                  <input
                    required
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    className="w-full h-10 px-3 rounded-[8px] border border-velora-border"
                  />
                </div>
                <div>
                  <label className="font-bold block mb-1">Nama Pemilik *</label>
                  <input
                    required
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                    className="w-full h-10 px-3 rounded-[8px] border border-velora-border"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold block mb-1">Kecamatan *</label>
                  <input
                    required
                    value={district}
                    onChange={(e) => setDistrict(e.target.value)}
                    placeholder="Marabahan"
                    className="w-full h-10 px-3 rounded-[8px] border border-velora-border"
                  />
                </div>
                <div>
                  <label className="font-bold block mb-1">Alamat</label>
                  <input
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="w-full h-10 px-3 rounded-[8px] border border-velora-border"
                  />
                </div>
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRegisterOpen(false)}
                  className="h-10 px-4 rounded-[8px] border border-velora-border font-bold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="h-10 px-4 rounded-[8px] bg-velora-teal text-white font-bold"
                >
                  {saving ? 'Menyimpan...' : 'Daftarkan & Buat Token'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Token Pairing Sekali Tampil + QR Code */}
      {createdResult && (
        <div className="fixed inset-0 z-50 bg-velora-navy/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-[16px] max-w-md w-full p-6 space-y-4 shadow-2xl text-center">
            <h2 className="font-display text-lg font-extrabold text-velora-navy">
              Kredensial Pairing Owner Hub
            </h2>
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 p-2.5 rounded-[8px]">
              Simpan API Token ini sekarang! Token hanya ditampilkan satu kali untuk keamanan.
            </p>
            <div className="flex justify-center">
              <div className="p-3 rounded-[12px] border border-velora-border bg-white keep-light">
                <QRCodeSVG
                  value={JSON.stringify({
                    server_url: createdResult.serverUrl,
                    api_token: createdResult.apiToken,
                    npwpd: createdResult.npwpd,
                    pbjt_sector: createdResult.pbjtSector,
                  })}
                  size={170}
                  fgColor="#142B4A"
                />
              </div>
            </div>
            <div className="text-left space-y-2 text-xs bg-velora-cloud p-3.5 rounded-[10px]">
              <p>
                <span className="text-velora-muted block">URL Server Pemda</span>
                <code className="font-bold text-velora-navy">{createdResult.serverUrl}</code>
              </p>
              <p>
                <span className="text-velora-muted block">NPWPD</span>
                <code className="font-bold text-velora-navy">{createdResult.npwpd}</code>
              </p>
              <div>
                <span className="text-velora-muted block">API Token</span>
                <div className="flex items-center justify-between gap-2 mt-0.5">
                  <code className="font-bold text-velora-teal break-all text-[11px]">
                    {createdResult.apiToken}
                  </code>
                  <button
                    type="button"
                    onClick={() => void copyToken(createdResult.apiToken)}
                    className="p-1.5 rounded bg-white border border-velora-border shrink-0"
                  >
                    {copied ? (
                      <Check className="h-3.5 w-3.5 text-velora-teal" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setCreatedResult(null)}
              className="w-full h-10 rounded-[10px] bg-velora-navy text-white text-xs font-bold"
            >
              Selesai
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
