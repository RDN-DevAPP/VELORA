import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  CloudOff,
  Code2,
  KeyRound,
  Landmark,
  Link2,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Unlink,
} from 'lucide-react';
import { Badge, Button, Card, Input, Modal, QrScannerModal } from '@/components/ui';
import {
  ipcGetGovSyncStatus,
  ipcListSyncOutboxLogs,
  ipcPairWithGovServer,
  ipcTriggerManualGovSync,
  ipcUnpairGovServer,
} from '@/lib/taxSyncTauri';
import { useAppStore } from '@/store/useAppStore';
import type { GovSyncStatusDto, SyncOutboxLogDto } from '@/types/taxSync';

const PBJT_SECTORS = [
  'Makanan & Minuman',
  'Perhotelan',
  'Hiburan',
  'Parkir',
  'Tenaga Listrik',
];

export const GovServerSyncPage: React.FC = () => {
  const { hydrate } = useAppStore();

  const [status, setStatus] = useState<GovSyncStatusDto | null>(null);
  const [logs, setLogs] = useState<SyncOutboxLogDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  // Form Pairing
  const [serverUrl, setServerUrl] = useState('mock://pemda-test');
  const [apiToken, setApiToken] = useState('');
  const [npwpd, setNpwpd] = useState('');
  const [pbjtSector, setPbjtSector] = useState('Makanan & Minuman');
  const [pairing, setPairing] = useState(false);

  // Manual Sync & Unpair
  const [syncing, setSyncing] = useState(false);
  const [unpairModalOpen, setUnpairModalOpen] = useState(false);
  const [ownerPin, setOwnerPin] = useState('');
  const [unpairing, setUnpairing] = useState(false);

  // Data Inspector Modal
  const [inspectItem, setInspectItem] = useState<SyncOutboxLogDto | null>(null);

  // Modal Scan QR Server Pemda
  const [qrScannerOpen, setQrScannerOpen] = useState(false);

  const handleGovQrDecoded = (rawText: string): string | null => {
    try {
      if (rawText.startsWith('http://') || rawText.startsWith('https://') || rawText.startsWith('mock://')) {
        try {
          const u = new URL(rawText);
          const tokenParam = u.searchParams.get('token') || u.searchParams.get('api_token') || '';
          const npwpdParam = u.searchParams.get('npwpd') || '';
          const sectorParam = u.searchParams.get('sector') || u.searchParams.get('pbjt_sector') || '';
          const cleanUrl = `${u.origin}${u.pathname === '/' ? '' : u.pathname}`;
          setServerUrl(rawText.startsWith('mock://') ? rawText : cleanUrl);
          if (tokenParam) setApiToken(tokenParam);
          if (npwpdParam) setNpwpd(npwpdParam);
          if (sectorParam && PBJT_SECTORS.includes(sectorParam)) setPbjtSector(sectorParam);
        } catch {
          setServerUrl(rawText);
        }
        setInfoMsg('Data koneksi Server Pemda berhasil diisi dari QR Code. Periksa lalu klik Hubungkan.');
        return null;
      }

      const parsed = JSON.parse(rawText) as {
        serverUrl?: string;
        server_url?: string;
        url?: string;
        apiToken?: string;
        api_token?: string;
        token?: string;
        npwpd?: string;
        pbjtSector?: string;
        pbjt_sector?: string;
        sector?: string;
      };

      const url = parsed.serverUrl || parsed.server_url || parsed.url || '';
      if (!url) {
        return 'Payload QR Server Pemda tidak memiliki field url / serverUrl.';
      }
      setServerUrl(url);
      const token = parsed.apiToken || parsed.api_token || parsed.token || '';
      if (token) setApiToken(token);
      if (parsed.npwpd) setNpwpd(parsed.npwpd);
      const sector = parsed.pbjtSector || parsed.pbjt_sector || parsed.sector || '';
      if (sector && PBJT_SECTORS.includes(sector)) {
        setPbjtSector(sector);
      }
      setInfoMsg('Data koneksi Server Pemda berhasil diisi dari QR Code. Periksa lalu klik Hubungkan.');
      return null;
    } catch {
      return 'Format QR tidak valid. Gunakan QR JSON konfigurasi atau URL Server Pemda.';
    }
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [st, outbox] = await Promise.all([
        ipcGetGovSyncStatus(),
        ipcListSyncOutboxLogs({ limit: 50 }),
      ]);
      setStatus(st);
      setLogs(outbox);
      if (st.govServerUrl) setServerUrl(st.govServerUrl);
      if (st.npwpd) setNpwpd(st.npwpd);
      if (st.pbjtSector) setPbjtSector(st.pbjtSector);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handlePair = async (e: React.FormEvent) => {
    e.preventDefault();
    setPairing(true);
    setError(null);
    setInfoMsg(null);
    try {
      const res = await ipcPairWithGovServer({
        serverUrl: serverUrl.trim(),
        apiToken: apiToken.trim(),
        npwpd: npwpd.trim(),
        pbjtSector,
      });
      setStatus(res);
      setInfoMsg(`Berhasil terhubung ke ${res.govRegionName}!`);
      await hydrate();
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setPairing(false);
    }
  };

  const handleUnpair = async (e: React.FormEvent) => {
    e.preventDefault();
    setUnpairing(true);
    setError(null);
    try {
      await ipcUnpairGovServer(ownerPin.trim());
      setUnpairModalOpen(false);
      setOwnerPin('');
      setInfoMsg('Koneksi Server Pemda berhasil diputus. Aplikasi kembali ke Mode Lokal.');
      await hydrate();
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setUnpairing(false);
    }
  };

  const handleManualSync = async () => {
    setSyncing(true);
    setError(null);
    setInfoMsg(null);
    try {
      const res = await ipcTriggerManualGovSync();
      setInfoMsg(res.message);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSyncing(false);
    }
  };

  const formatPrettyJson = (raw: string): string => {
    try {
      return JSON.stringify(JSON.parse(raw), null, 2);
    } catch {
      return raw;
    }
  };

  const isPaired = status?.govPaired ?? false;

  return (
    <div className="space-y-6">
      {/* Banner Status Koneksi */}
      <Card
        elevated
        padding="lg"
        className={
          isPaired
            ? 'border-velora-teal/40 bg-velora-teal-soft/50'
            : 'border-velora-border bg-white'
        }
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 min-w-0">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <div
              className={`h-11 w-11 sm:h-12 sm:w-12 rounded-xl flex items-center justify-center shrink-0 ${
                isPaired
                  ? 'bg-velora-teal text-white'
                  : 'bg-slate-100 text-velora-slate'
              }`}
            >
              {isPaired ? <Cloud className="h-5 w-5 sm:h-6 sm:w-6" /> : <CloudOff className="h-5 w-5 sm:h-6 sm:w-6" />}
            </div>
            <div className="min-w-0 flex-1">
              {isPaired ? (
                <>
                  <Badge variant="teal" size="sm" className="mb-1.5">
                    Terhubung ke {status?.govRegionName || 'Server Pemda'}
                  </Badge>
                  <h2 className="font-display text-base sm:text-lg font-extrabold text-velora-navy break-words">
                    Selective Sync Aktif
                  </h2>
                  <p className="text-xs text-velora-slate mt-0.5 tabular-nums-velora break-all sm:break-words">
                    Endpoint: <code>{status?.govServerUrl}</code> • Terakhir Sync:{' '}
                    {status?.govLastSyncAt
                      ? new Date(status.govLastSyncAt).toLocaleString('id-ID')
                      : 'Belum pernah sync'}
                  </p>
                </>
              ) : (
                <>
                  <Badge variant="neutral" size="sm" className="mb-1.5">
                    Mode Lokal / Standalone — Belum Terhubung
                  </Badge>
                  <h2 className="font-display text-base sm:text-lg font-extrabold text-velora-navy break-words">
                    Koneksi Server Pemerintah Daerah
                  </h2>
                  <p className="text-xs text-velora-slate mt-0.5 break-words">
                    Hubungkan ke server Bapenda/Pemda atau gunakan <code>mock://pemda-test</code>{' '}
                    untuk pengujian simulasi Selective Sync di Fase 6.
                  </p>
                </>
              )}
            </div>
          </div>

          {isPaired && (
            <Button
              variant="outline"
              size="sm"
              className="text-rose-600 border-rose-200 hover:bg-rose-50 shrink-0"
              leftIcon={<Unlink className="h-4 w-4" />}
              onClick={() => setUnpairModalOpen(true)}
            >
              Putuskan Koneksi
            </Button>
          )}
        </div>
      </Card>

      {error && (
        <div className="p-3.5 rounded-[12px] bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {infoMsg && (
        <div className="p-3.5 rounded-[12px] bg-velora-teal-soft border border-velora-teal/30 text-xs text-[#0B806B] font-semibold flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{infoMsg}</span>
        </div>
      )}

      {/* Form Pairing Server Pemda */}
      <Card elevated padding="lg">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 mb-4">
          <div className="flex items-center gap-2 min-w-0">
            <Landmark className="h-5 w-5 text-velora-blue shrink-0" />
            <h3 className="font-display text-base font-extrabold text-velora-navy">
              Konfigurasi Pairing Server Pemda
            </h3>
          </div>
          <Button
            type="button"
            variant="outline"
            size="md"
            className="w-full sm:w-auto"
            leftIcon={<QrCode className="h-4 w-4 text-velora-teal" />}
            onClick={() => setQrScannerOpen(true)}
          >
            Scan QR Server
          </Button>
        </div>

        <form onSubmit={handlePair} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Input
              label="URL Server Pemda *"
              placeholder="https://api-velora.pemda.go.id atau mock://pemda-test"
              value={serverUrl}
              onChange={(e) => setServerUrl(e.target.value)}
              hint="Gunakan mock://pemda-test untuk simulasi dry-run Fase 6"
              required
            />
            <Input
              label="API Token / Kode Registrasi Pemda"
              type="password"
              placeholder="Token dari Bapenda (opsional untuk mock://)"
              value={apiToken}
              onChange={(e) => setApiToken(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Input
              label="NPWPD Usaha *"
              placeholder="Contoh: P.1.0001234.01.02"
              value={npwpd}
              onChange={(e) => setNpwpd(e.target.value)}
              className="tabular-nums-velora"
              required
            />
            <div>
              <label className="block text-xs font-semibold text-velora-navy mb-1.5">
                Sektor PBJT *
              </label>
              <select
                value={pbjtSector}
                onChange={(e) => setPbjtSector(e.target.value)}
                className="w-full h-11 px-3.5 rounded-[10px] border border-velora-border bg-white text-sm text-velora-navy"
              >
                {PBJT_SECTORS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <Button
              type="submit"
              variant="primary"
              size="lg"
              fullWidth
              isLoading={pairing}
              leftIcon={<Link2 className="h-4 w-4" />}
            >
              {isPaired ? 'Perbarui Koneksi Server Pemda' : 'Hubungkan ke Server Pemda'}
            </Button>
          </div>
        </form>
      </Card>

      {/* Monitor Antrean Selective Sync */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 items-stretch">
        <Card elevated className="text-center">
          <span className="text-xs font-semibold text-velora-muted">Menunggu Sync</span>
          <p className="font-display text-2xl font-extrabold text-amber-600 tabular-nums-velora mt-1">
            {status?.pendingCount ?? 0}
          </p>
        </Card>
        <Card elevated className="text-center">
          <span className="text-xs font-semibold text-velora-muted">Tersinkronisasi</span>
          <p className="font-display text-2xl font-extrabold text-velora-teal tabular-nums-velora mt-1">
            {status?.syncedCount ?? 0}
          </p>
        </Card>
        <Card elevated className="text-center">
          <span className="text-xs font-semibold text-velora-muted">Gagal</span>
          <p className="font-display text-2xl font-extrabold text-rose-600 tabular-nums-velora mt-1">
            {status?.failedCount ?? 0}
          </p>
        </Card>
        <Card elevated className="flex flex-col justify-center">
          <Button
            variant="secondary"
            size="lg"
            fullWidth
            disabled={!isPaired}
            isLoading={syncing}
            leftIcon={<RefreshCw className="h-4 w-4" />}
            onClick={() => void handleManualSync()}
          >
            Sinkronkan Sekarang
          </Button>
        </Card>
      </div>

      {/* Panel Transparansi Privasi (Data Inspector) */}
      <Card elevated padding="none" className="overflow-hidden">
        <div className="p-5 bg-velora-navy text-white flex items-start gap-3">
          <ShieldCheck className="h-5 w-5 text-velora-teal shrink-0 mt-0.5" />
          <div className="text-xs leading-relaxed">
            <p className="font-display text-sm font-bold text-white mb-0.5">
              Panel Transparansi Privasi — Selective Sync Data Inspector
            </p>
            <p className="text-white/80">
              Hanya data <strong>transaksi & PBJT</strong> yang dikirim. <strong>Buku Kas</strong>,{' '}
              <strong>HPP</strong>, <strong>Resep</strong>, <strong>Supplier</strong>, dan{' '}
              <strong>Laba Rugi</strong> tetap 100% lokal di perangkat Anda. Klik baris di bawah
              untuk menginspeksi payload JSON aktual.
            </p>
          </div>
        </div>

        {loading ? (
          <div className="py-10 text-center text-xs text-velora-muted">Memuat log outbox...</div>
        ) : logs.length === 0 ? (
          <div className="py-10 text-center text-xs text-velora-muted">
            Belum ada antrean pada <code>sync_outbox</code>. Lakukan transaksi POS untuk melihat
            log Selective Sync di sini.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-velora-cloud/80 border-b border-velora-border text-[11px] font-bold uppercase tracking-wider text-velora-muted">
                  <th className="py-3 px-4">Waktu</th>
                  <th className="py-3 px-4">Tipe Event</th>
                  <th className="py-3 px-4">Entity ID</th>
                  <th className="py-3 px-4 text-center">Status</th>
                  <th className="py-3 px-4 text-right">Inspeksi JSON</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-velora-border/70 text-xs">
                {logs.map((log) => (
                  <tr
                    key={log.id}
                    onClick={() => setInspectItem(log)}
                    className="hover:bg-velora-cloud/50 cursor-pointer"
                  >
                    <td className="py-3 px-4 text-velora-slate tabular-nums-velora whitespace-nowrap">
                      {new Date(log.createdAt).toLocaleString('id-ID', {
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="py-3 px-4">
                      <Badge variant={log.entityType === 'transaction' ? 'blue' : 'amber'} size="sm">
                        {log.entityType}
                      </Badge>
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-velora-slate">
                      {log.entityId.slice(0, 12)}…
                    </td>
                    <td className="py-3 px-4 text-center">
                      <Badge
                        variant={
                          log.status === 'synced'
                            ? 'teal'
                            : log.status === 'failed'
                            ? 'danger'
                            : 'amber'
                        }
                        size="sm"
                      >
                        {log.status.toUpperCase()}
                      </Badge>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        leftIcon={<Code2 className="h-3.5 w-3.5" />}
                        onClick={(e) => {
                          e.stopPropagation();
                          setInspectItem(log);
                        }}
                      >
                        Lihat JSON
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Modal Data Inspector Raw JSON */}
      <Modal
        open={Boolean(inspectItem)}
        onClose={() => setInspectItem(null)}
        title="Inspeksi Payload JSON Tersanitasi"
        description={`Event: ${inspectItem?.entityType ?? ''} • Status: ${inspectItem?.status.toUpperCase() ?? ''}`}
        maxWidthClass="max-w-xl"
      >
        {inspectItem && (
          <div className="space-y-3">
            <pre className="p-4 rounded-[12px] bg-velora-navy text-velora-teal text-[11px] font-mono overflow-x-auto max-h-96 leading-relaxed">
              {formatPrettyJson(inspectItem.payloadJson)}
            </pre>
            <p className="text-[11px] text-velora-muted">
              Terverifikasi bebas dari field privat (<code>cost_price</code>, <code>cashbook</code>,{' '}
              <code>profit</code>, <code>supplier</code>, <code>ingredients</code>).
            </p>
          </div>
        )}
      </Modal>

      {/* Modal Putuskan Koneksi (Wajib PIN Owner) */}
      <Modal
        open={unpairModalOpen}
        onClose={() => setUnpairModalOpen(false)}
        title="Putuskan Koneksi Server Pemda?"
        description="Membutuhkan konfirmasi PIN Owner. Token API akan dihapus dari perangkat."
        maxWidthClass="max-w-sm"
      >
        <form onSubmit={handleUnpair} className="space-y-4">
          <Input
            label="PIN Owner *"
            type="password"
            inputMode="numeric"
            maxLength={6}
            placeholder="••••••"
            value={ownerPin}
            onChange={(e) => setOwnerPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
            leftAdornment={<KeyRound className="h-4 w-4" />}
            className="tracking-[0.25em] tabular-nums-velora"
            required
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setUnpairModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit" variant="danger" isLoading={unpairing}>
              Putuskan Koneksi
            </Button>
          </div>
        </form>
      </Modal>
      {/* Modal Scan QR Server Pemda */}
      <QrScannerModal
        open={qrScannerOpen}
        onClose={() => setQrScannerOpen(false)}
        title="Scan QR Koneksi Server Pemda"
        description="Pindai QR konfigurasi dari Bapenda/Pemda (JSON atau URL) untuk mengisi form secara otomatis."
        manualPlaceholder='{"serverUrl":"https://api-velora.pemda.go.id","apiToken":"...","npwpd":"P.1.0001234.01.02","pbjtSector":"Makanan & Minuman"}'
        onDecoded={handleGovQrDecoded}
      />
    </div>
  );
};
