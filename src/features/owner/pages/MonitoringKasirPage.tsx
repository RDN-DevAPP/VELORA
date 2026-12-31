import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  AlertTriangle,
  Check,
  Clock,
  Copy,
  Laptop,
  Plus,
  QrCode,
  Radio,
  RefreshCw,
  ShieldOff,
  Smartphone,
  Wifi,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
  Modal,
  StatusIndicator,
} from '@/components/ui';
import {
  ipcGeneratePairingSession,
  ipcListPairedDevices,
  ipcRevokePairedDevice,
} from '@/lib/tauri';
import { useAppStore } from '@/store/useAppStore';
import { CashierAccountsLiteSection } from '../components/CashierAccountsLiteSection';
import type { PairedDeviceDto, PairingSessionDto } from '@/types/app';

function formatRelativeTime(iso: string | null): string {
  if (!iso) return 'Belum pernah';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatCountdown(secondsLeft: number): string {
  const clamped = Math.max(0, secondsLeft);
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const MonitoringKasirPage: React.FC = () => {
  const { hubStatus, refreshHubStatus, restartHub, isMutating } = useAppStore();

  const [devices, setDevices] = useState<PairedDeviceDto[]>([]);
  const [loadingDevices, setLoadingDevices] = useState(true);
  const [pageError, setPageError] = useState<string | null>(null);

  // Modal Pairing QR
  const [pairingModalOpen, setPairingModalOpen] = useState(false);
  const [pairingSession, setPairingSession] = useState<PairingSessionDto | null>(null);
  const [generatingCode, setGeneratingCode] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [copiedField, setCopiedField] = useState<'code' | 'addr' | 'json' | null>(null);

  // Modal Konfirmasi Revoke
  const [revokeTarget, setRevokeTarget] = useState<PairedDeviceDto | null>(null);
  const [revoking, setRevoking] = useState(false);

  const loadData = useCallback(async () => {
    setLoadingDevices(true);
    setPageError(null);
    try {
      const [list] = await Promise.all([ipcListPairedDevices(), refreshHubStatus()]);
      setDevices(list);
    } catch (err) {
      setPageError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingDevices(false);
    }
  }, [refreshHubStatus]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Countdown masa berlaku kode pairing 10 menit
  useEffect(() => {
    if (!pairingModalOpen || !pairingSession) return;
    const calcRemaining = () => {
      const diff = Math.floor(
        (new Date(pairingSession.expiresAt).getTime() - Date.now()) / 1000
      );
      setSecondsLeft(Math.max(0, diff));
    };
    calcRemaining();
    const timer = window.setInterval(calcRemaining, 1000);
    return () => window.clearInterval(timer);
  }, [pairingModalOpen, pairingSession]);

  const handleOpenPairingModal = async () => {
    setPairingModalOpen(true);
    await handleGenerateCode();
  };

  const handleGenerateCode = async () => {
    setGeneratingCode(true);
    setPageError(null);
    try {
      const session = await ipcGeneratePairingSession();
      setPairingSession(session);
      await refreshHubStatus();
    } catch (err) {
      setPageError(err instanceof Error ? err.message : String(err));
    } finally {
      setGeneratingCode(false);
    }
  };

  const qrPayloadJson = useMemo(() => {
    if (!pairingSession) return '';
    return JSON.stringify({
      ip: pairingSession.ip,
      port: pairingSession.port,
      code: pairingSession.code,
      outlet_id: pairingSession.outletId,
      business_name: pairingSession.businessName,
    });
  }, [pairingSession]);

  const handleCopy = async (text: string, field: 'code' | 'addr' | 'json') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      window.setTimeout(() => setCopiedField(null), 1800);
    } catch {
      // Abaikan bila clipboard tidak tersedia
    }
  };

  const handleConfirmRevoke = async () => {
    if (!revokeTarget) return;
    setRevoking(true);
    setPageError(null);
    try {
      const updated = await ipcRevokePairedDevice(revokeTarget.id);
      setDevices(updated);
      setRevokeTarget(null);
      await refreshHubStatus();
    } catch (err) {
      setPageError(err instanceof Error ? err.message : String(err));
    } finally {
      setRevoking(false);
    }
  };

  const handleRestartHub = async () => {
    setPageError(null);
    try {
      await restartHub();
    } catch (err) {
      setPageError(err instanceof Error ? err.message : String(err));
    }
  };

  const isRunning = hubStatus?.status === 'running';

  return (
    <div className="space-y-6">
      {pageError && (
        <div className="p-3.5 rounded-[12px] bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{pageError}</span>
        </div>
      )}

      {/* Hub Server Status Card */}
      <Card elevated padding="lg">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-velora-border">
          <div className="flex items-start gap-3.5">
            <div className="h-12 w-12 rounded-xl bg-velora-navy text-velora-teal flex items-center justify-center shrink-0">
              <Radio className="h-6 w-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2 mb-1">
                <h2 className="font-display text-lg font-extrabold text-velora-navy">
                  Embedded Local Hub Server
                </h2>
                <StatusIndicator
                  status={isRunning ? 'hub_active' : 'offline_local'}
                  label={
                    isRunning
                      ? `Hub Aktif • ${hubStatus.localIp}:${hubStatus.port}`
                      : 'Hub Tidak Aktif'
                  }
                  compact
                />
              </div>
              <p className="text-xs text-velora-slate">
                Melayani koneksi LAN perangkat Kasir Client secara offline-first tanpa internet.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 w-full lg:w-auto">
            <Button
              variant="outline"
              size="md"
              fullWidth
              className="px-2.5"
              isLoading={isMutating}
              leftIcon={<RefreshCw className="h-4 w-4" />}
              onClick={handleRestartHub}
            >
              <span className="truncate">Restart Hub</span>
            </Button>
            <Button
              variant="primary"
              size="md"
              fullWidth
              className="px-2.5"
              leftIcon={<Plus className="h-4 w-4" />}
              onClick={handleOpenPairingModal}
            >
              <span className="truncate sm:hidden">Tambah Kasir</span>
              <span className="hidden sm:inline">Tambah Perangkat Kasir (QR Pairing)</span>
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-5 text-xs">
          <div className="p-3.5 rounded-[12px] bg-velora-cloud border border-velora-border/80">
            <span className="text-velora-muted block mb-1">Alamat IP LAN & Port</span>
            <p className="font-display text-base font-bold text-velora-navy tabular-nums-velora">
              {hubStatus ? `${hubStatus.localIp}:${hubStatus.port}` : '-'}
            </p>
          </div>
          <div className="p-3.5 rounded-[12px] bg-velora-cloud border border-velora-border/80">
            <span className="text-velora-muted block mb-1">Auto-Discovery mDNS</span>
            <p className="font-semibold text-velora-navy truncate">
              {hubStatus?.mdnsName || 'Fallback IP Manual'}
            </p>
            <span className="text-[11px] text-velora-muted">_velora-hub._tcp.local.</span>
          </div>
          <div className="p-3.5 rounded-[12px] bg-velora-cloud border border-velora-border/80">
            <span className="text-velora-muted block mb-1">Perangkat Kasir Aktif</span>
            <p className="font-display text-base font-bold text-velora-navy tabular-nums-velora">
              {hubStatus?.activeDevicesCount ?? 0} Aktif{' '}
              <span className="text-xs font-normal text-velora-muted">
                / {hubStatus?.totalDevicesCount ?? 0} Total
              </span>
            </p>
          </div>
        </div>
      </Card>

      {/* Daftar Perangkat Terhubung */}
      <Card elevated padding="lg">
        <CardHeader>
          <div>
            <CardTitle>Perangkat Kasir Terhubung</CardTitle>
            <CardDescription>
              Kelola izin akses terminal Kasir Client. Mencabut akses langsung memblokir sinkronisasi
              dengan kode <code>DEVICE_REVOKED</code>.
            </CardDescription>
          </div>
          <Button
            variant="ghost"
            size="sm"
            leftIcon={<RefreshCw className={`h-4 w-4 ${loadingDevices ? 'animate-spin' : ''}`} />}
            onClick={() => void loadData()}
          >
            Muat Ulang
          </Button>
        </CardHeader>

        {loadingDevices ? (
          <div className="py-12 text-center text-xs text-velora-muted">
            Memuat daftar perangkat terhubung...
          </div>
        ) : devices.length === 0 ? (
          <div className="py-12 px-4 text-center rounded-[12px] border border-dashed border-velora-border bg-velora-cloud/50 space-y-3">
            <div className="mx-auto h-12 w-12 rounded-xl bg-white border border-velora-border flex items-center justify-center text-velora-muted">
              <QrCode className="h-6 w-6" />
            </div>
            <div>
              <p className="font-display text-sm font-bold text-velora-navy">
                Belum Ada Perangkat Kasir Terhubung
              </p>
              <p className="text-xs text-velora-muted mt-1 max-w-md mx-auto">
                Klik tombol <strong>Tambah Perangkat Kasir (QR Pairing)</strong> di atas untuk
                menghubungkan tablet atau smartphone kasir ke Owner Hub ini.
              </p>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-velora-border text-[11px] font-bold uppercase tracking-wider text-velora-muted">
                  <th className="py-3 pr-4">Perangkat</th>
                  <th className="py-3 px-4">OS</th>
                  <th className="py-3 px-4">Outlet</th>
                  <th className="py-3 px-4">Terakhir Aktif</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 pl-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-velora-border/70 text-xs">
                {devices.map((dev) => {
                  const isDevDesktop = dev.deviceOs === 'dev_desktop';
                  return (
                    <tr key={dev.id} className="hover:bg-velora-cloud/40 transition-colors">
                      <td className="py-3.5 pr-4">
                        <div className="flex items-center gap-2.5">
                          <div className="h-8 w-8 rounded-lg bg-velora-navy/5 text-velora-navy flex items-center justify-center shrink-0">
                            {isDevDesktop ? (
                              <Laptop className="h-4 w-4" />
                            ) : (
                              <Smartphone className="h-4 w-4" />
                            )}
                          </div>
                          <div>
                            <p className="font-bold text-velora-navy">{dev.deviceName}</p>
                            <p className="text-[11px] text-velora-muted font-mono">
                              {dev.id.slice(0, 8)}…
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <Badge variant={isDevDesktop ? 'amber' : 'blue'} size="sm">
                          {dev.deviceOs.toUpperCase()}
                        </Badge>
                      </td>
                      <td className="py-3.5 px-4 font-medium text-velora-slate">
                        {dev.outletName}
                      </td>
                      <td className="py-3.5 px-4 text-velora-slate tabular-nums-velora">
                        {formatRelativeTime(dev.lastSeenAt)}
                      </td>
                      <td className="py-3.5 px-4">
                        {dev.isRevoked ? (
                          <Badge variant="danger" size="sm">
                            Dicabut
                          </Badge>
                        ) : (
                          <Badge variant="teal" size="sm">
                            Aktif
                          </Badge>
                        )}
                      </td>
                      <td className="py-3.5 pl-4 text-right">
                        {dev.isRevoked ? (
                          <span className="text-[11px] text-velora-muted italic">Akses dicabut</span>
                        ) : (
                          <Button
                            variant="outline"
                            size="sm"
                            className="text-rose-600 border-rose-200 hover:bg-rose-50 hover:border-rose-300"
                            leftIcon={<ShieldOff className="h-3.5 w-3.5" />}
                            onClick={() => setRevokeTarget(dev)}
                          >
                            Cabut Akses (Revoke)
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Akun Kasir Dasar (Mode Lite) */}
      <CashierAccountsLiteSection />

      {/* Modal QR Pairing */}
      <Modal
        open={pairingModalOpen}
        onClose={() => {
          setPairingModalOpen(false);
          void loadData();
        }}
        title="Tambah Perangkat Kasir (QR Pairing)"
        description="Pindai QR Code ini dari aplikasi VELORA Kasir Client pada jaringan Wi-Fi / LAN yang sama."
        maxWidthClass="max-w-xl"
        footer={
          <>
            <Button
              variant="outline"
              isLoading={generatingCode}
              leftIcon={<RefreshCw className="h-4 w-4" />}
              onClick={handleGenerateCode}
            >
              Buat Kode Baru
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                setPairingModalOpen(false);
                void loadData();
              }}
            >
              Selesai
            </Button>
          </>
        }
      >
        {generatingCode || !pairingSession ? (
          <div className="py-12 text-center text-xs text-velora-muted">
            Menyiapkan sesi pairing & QR Code...
          </div>
        ) : (
          <div className="space-y-5">
            {/* Countdown & Status */}
            <div className="flex items-center justify-between gap-3 p-3 rounded-[10px] bg-velora-cloud border border-velora-border text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-velora-navy">
                <Wifi className="h-4 w-4 text-velora-teal" />
                {pairingSession.businessName} — {pairingSession.outletName}
              </span>
              <Badge variant={secondsLeft > 60 ? 'teal' : 'danger'} size="sm">
                <Clock className="h-3 w-3" />
                <span className="tabular-nums-velora">
                  {secondsLeft > 0 ? `Berlaku ${formatCountdown(secondsLeft)}` : 'Kadaluwarsa'}
                </span>
              </Badge>
            </div>

            {/* QR Code + Manual Fallback */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 items-center">
              <div className="flex flex-col items-center justify-center p-4 rounded-[14px] bg-white keep-light border-2 border-velora-border shadow-velora-sm">
                <QRCodeSVG
                  value={qrPayloadJson}
                  size={196}
                  bgColor="#FFFFFF"
                  fgColor="#142B4A"
                  level="M"
                />
                <button
                  type="button"
                  onClick={() => void handleCopy(qrPayloadJson, 'json')}
                  className="mt-3 inline-flex items-center gap-1.5 text-[11px] font-semibold text-velora-blue hover:underline"
                >
                  {copiedField === 'json' ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-velora-teal" /> Payload QR Tersalin
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" /> Salin Payload JSON QR
                    </>
                  )}
                </button>
              </div>

              <div className="space-y-3.5">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-velora-muted block mb-1">
                    Kode Pairing (6 Karakter)
                  </span>
                  <div className="flex items-center justify-between gap-2 p-3 rounded-[10px] bg-velora-navy text-white">
                    <span className="font-display text-2xl font-extrabold tracking-[0.22em] tabular-nums-velora">
                      {pairingSession.code}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopy(pairingSession.code, 'code')}
                      className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white"
                      title="Salin kode pairing"
                    >
                      {copiedField === 'code' ? (
                        <Check className="h-4 w-4 text-velora-teal" />
                      ) : (
                        <Copy className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-velora-muted block mb-1">
                    Alamat IP : Port (Input Manual)
                  </span>
                  <div className="flex items-center justify-between gap-2 p-2.5 rounded-[10px] bg-velora-cloud border border-velora-border">
                    <code className="text-xs font-bold text-velora-navy tabular-nums-velora">
                      {pairingSession.ip}:{pairingSession.port}
                    </code>
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopy(`${pairingSession.ip}:${pairingSession.port}`, 'addr')
                      }
                      className="p-1 rounded-md hover:bg-slate-200/70 text-velora-slate"
                      title="Salin alamat IP:Port"
                    >
                      {copiedField === 'addr' ? (
                        <Check className="h-3.5 w-3.5 text-velora-teal" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                <p className="text-[11px] text-velora-muted leading-relaxed">
                  Kode hanya berlaku untuk <strong>1 perangkat</strong> dan otomatis hangus setelah
                  10 menit atau setelah digunakan.
                </p>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal Konfirmasi Revoke Perangkat */}
      <Modal
        open={Boolean(revokeTarget)}
        onClose={() => setRevokeTarget(null)}
        title="Cabut Akses Perangkat Kasir?"
        description="Tindakan ini segera memutus hak sinkronisasi perangkat dari Owner Hub."
        footer={
          <>
            <Button variant="outline" onClick={() => setRevokeTarget(null)}>
              Batal
            </Button>
            <Button
              variant="danger"
              isLoading={revoking}
              leftIcon={<ShieldOff className="h-4 w-4" />}
              onClick={handleConfirmRevoke}
            >
              Ya, Cabut Akses
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-sm text-velora-slate">
          <p>
            Anda akan mencabut akses perangkat{' '}
            <strong className="text-velora-navy">{revokeTarget?.deviceName}</strong> (
            {revokeTarget?.deviceOs.toUpperCase()}).
          </p>
          <p className="text-xs text-velora-muted">
            Setiap permintaan sinkronisasi dari perangkat ini akan ditolak dengan{' '}
            <code>401 DEVICE_REVOKED</code> dan peristiwa ini dicatat pada <code>audit_logs</code>.
          </p>
        </div>
      </Modal>
    </div>
  );
};
