import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  Link2,
  QrCode,
  Radio,
  RefreshCw,
  Search,
  ShieldAlert,
  Smartphone,
  Store,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { VeloraLogo } from '@/components/brand/VeloraLogo';
import { Badge, Button, Card, Input, QrScannerModal, StatusIndicator, ThemeToggle } from '@/components/ui';
import {
  ipcCheckHubConnection,
  ipcDiscoverLocalHubs,
  ipcPairWithHub,
} from '@/lib/tauri';
import { useAppStore } from '@/store/useAppStore';
import { PosApp } from '@/features/pos/PosApp';
import type {
  DiscoveredHubDto,
  HubConnectionCheckDto,
  PairWithHubResultDto,
} from '@/types/app';

export const CashierPairingShell: React.FC = () => {
  const { appState, hydrate } = useAppStore();
  const isDesktopDevBypass = appState?.platform === 'desktop';
  const isPaired = appState?.isPairedWithHub ?? false;
  const [enteredPos, setEnteredPos] = useState(false);

  // Discovery mDNS
  const [discovering, setDiscovering] = useState(false);
  const [discoveredHubs, setDiscoveredHubs] = useState<DiscoveredHubDto[]>([]);
  const [discoveryDone, setDiscoveryDone] = useState(false);

  // Form Pairing
  const [hubIp, setHubIp] = useState(appState?.config.hubIp || '');
  const [hubPort, setHubPort] = useState(String(appState?.config.hubPort || 8420));
  const [pairingCode, setPairingCode] = useState('');
  const [deviceName, setDeviceName] = useState(
    appState?.config.deviceName || (isDesktopDevBypass ? 'Kasir DEV Desktop' : 'Tablet Kasir 1')
  );
  const [pairing, setPairing] = useState(false);
  const [pairError, setPairError] = useState<string | null>(null);
  const [lastSyncResult, setLastSyncResult] = useState<PairWithHubResultDto | null>(null);

  // Modal Scan QR Kamera / Foto / Manual
  const [qrModalOpen, setQrModalOpen] = useState(false);

  // Cek koneksi Hub setelah paired
  const [checkingConn, setCheckingConn] = useState(false);
  const [connStatus, setConnStatus] = useState<HubConnectionCheckDto | null>(null);

  const runConnectionCheck = useCallback(async () => {
    setCheckingConn(true);
    try {
      const res = await ipcCheckHubConnection();
      setConnStatus(res);
    } catch {
      setConnStatus(null);
    } finally {
      setCheckingConn(false);
    }
  }, []);

  useEffect(() => {
    if (isPaired) {
      void runConnectionCheck();
    }
  }, [isPaired, runConnectionCheck]);

  const handleDiscoverHubs = async () => {
    setDiscovering(true);
    setDiscoveryDone(false);
    setPairError(null);
    try {
      const hubs = await ipcDiscoverLocalHubs();
      setDiscoveredHubs(hubs);
      setDiscoveryDone(true);
      if (hubs.length === 1) {
        setHubIp(hubs[0].ip);
        setHubPort(String(hubs[0].port));
      }
    } catch (err) {
      setPairError(err instanceof Error ? err.message : String(err));
    } finally {
      setDiscovering(false);
    }
  };

  const handleQrDecoded = (rawText: string): string | null => {
    try {
      // Mendukung JSON QR standar Owner Hub maupun format URL velora://pair?ip=...&port=...&code=...
      if (rawText.startsWith('http://') || rawText.startsWith('https://') || rawText.startsWith('velora://')) {
        const u = new URL(rawText);
        const ip = u.searchParams.get('ip') || u.hostname;
        const port = u.searchParams.get('port') || u.port || '8420';
        const code = u.searchParams.get('code') || u.searchParams.get('pairing_code') || '';
        if (!ip || !code) {
          return 'QR URL tidak mengandung parameter ip dan code pairing.';
        }
        setHubIp(ip);
        setHubPort(port);
        setPairingCode(code.toUpperCase().slice(0, 6));
        return null;
      }

      const parsed = JSON.parse(rawText) as {
        ip?: string;
        port?: number | string;
        code?: string;
        pairingCode?: string;
        pairing_code?: string;
      };
      const code = parsed.code || parsed.pairingCode || parsed.pairing_code || '';
      if (!parsed.ip || !code) {
        return 'Payload QR tidak lengkap (membutuhkan ip dan code pairing).';
      }
      setHubIp(parsed.ip);
      setHubPort(String(parsed.port ?? 8420));
      setPairingCode(code.toUpperCase().slice(0, 6));
      return null;
    } catch {
      return 'Format QR tidak dikenali. Scan QR Pairing dari menu Monitoring Kasir di Owner Hub.';
    }
  };

  const handlePairSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPairError(null);

    const parsedPort = Number.parseInt(hubPort, 10);
    if (!hubIp.trim()) {
      setPairError('Alamat IP Owner Hub wajib diisi.');
      return;
    }
    if (Number.isNaN(parsedPort) || parsedPort <= 0 || parsedPort > 65535) {
      setPairError('Port tidak valid (default 8420).');
      return;
    }
    if (pairingCode.trim().length !== 6) {
      setPairError('Kode pairing harus terdiri dari 6 karakter.');
      return;
    }
    if (!deviceName.trim()) {
      setPairError('Nama perangkat kasir wajib diisi.');
      return;
    }

    setPairing(true);
    try {
      const res = await ipcPairWithHub({
        ip: hubIp.trim(),
        port: parsedPort,
        pairingCode: pairingCode.trim().toUpperCase(),
        deviceName: deviceName.trim(),
      });
      setLastSyncResult(res);
      await hydrate();
    } catch (err) {
      setPairError(err instanceof Error ? err.message : String(err));
    } finally {
      setPairing(false);
    }
  };

  if (isPaired && enteredPos) {
    return <PosApp />;
  }

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-hidden bg-velora-cloud text-velora-navy flex flex-col">
      {/* Top Bar */}
      <header className="bg-white border-b border-velora-border shadow-sm px-4 sm:px-5 py-3.5 sm:py-4 flex items-center justify-between gap-2 safe-pt">
        <VeloraLogo variant="dark" size="sm" />
        <div className="flex items-center gap-2 shrink-0">
          <Badge variant="blue" size="sm">
            <Smartphone className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Kasir Client</span>
            <span className="sm:hidden">Kasir</span>
          </Badge>
          <ThemeToggle variant="surface" />
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-lg space-y-4">
          {isDesktopDevBypass && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-start gap-2.5">
              <ShieldAlert className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                <strong>Mode Simulasi DEV Desktop:</strong> Diizinkan untuk menguji alur pairing LAN
                dengan Owner Hub lokal.
              </span>
            </div>
          )}

          {isPaired ? (
            /* Layar Siap Bertransaksi (Setelah Pairing & Bootstrap Selesai) */
            <Card elevated padding="lg" className="space-y-5">
              <div className="flex items-center justify-between gap-3">
                <StatusIndicator
                  status={connStatus?.online ? 'hub_active' : 'offline_local'}
                  label={connStatus?.online ? 'Online ke Owner Hub' : 'Hub Tidak Terjangkau'}
                />
                <Button
                  variant="ghost"
                  size="sm"
                  leftIcon={
                    <RefreshCw className={`h-3.5 w-3.5 ${checkingConn ? 'animate-spin' : ''}`} />
                  }
                  onClick={() => void runConnectionCheck()}
                >
                  Cek Hub
                </Button>
              </div>

              <div className="text-center space-y-2 py-2">
                <div className="mx-auto h-16 w-16 rounded-2xl bg-velora-teal-soft text-velora-teal flex items-center justify-center">
                  <CheckCircle2 className="h-9 w-9" />
                </div>
                <h1 className="font-display text-xl font-extrabold text-velora-navy">
                  Siap Bertransaksi
                </h1>
                <p className="text-xs font-semibold text-velora-blue">
                  Menunggu Login PIN Kasir — Fase 3
                </p>
              </div>

              <div className="p-4 rounded-[12px] bg-velora-cloud border border-velora-border space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-velora-muted">Nama Bisnis</span>
                  <span className="font-bold text-velora-navy">
                    {appState?.config.businessName || lastSyncResult?.businessName || '-'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-velora-muted">Outlet</span>
                  <span className="font-bold text-velora-navy inline-flex items-center gap-1">
                    <Store className="h-3.5 w-3.5 text-velora-teal" />
                    {appState?.outletName || lastSyncResult?.outletName || '-'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-velora-muted">Nama Perangkat</span>
                  <span className="font-semibold text-velora-navy">
                    {appState?.config.deviceName || lastSyncResult?.deviceName || '-'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-velora-muted">Owner Hub LAN</span>
                  <code className="font-bold text-velora-navy tabular-nums-velora">
                    {appState?.config.hubIp}:{appState?.config.hubPort}
                  </code>
                </div>
              </div>

              {lastSyncResult && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                  <div className="p-2.5 rounded-[10px] bg-velora-teal-soft/60">
                    <p className="font-display text-base font-extrabold text-velora-navy tabular-nums-velora">
                      {lastSyncResult.syncedCategories}
                    </p>
                    <p className="text-[10px] text-velora-slate font-semibold">Kategori</p>
                  </div>
                  <div className="p-2.5 rounded-[10px] bg-velora-teal-soft/60">
                    <p className="font-display text-base font-extrabold text-velora-navy tabular-nums-velora">
                      {lastSyncResult.syncedProducts}
                    </p>
                    <p className="text-[10px] text-velora-slate font-semibold">Produk</p>
                  </div>
                  <div className="p-2.5 rounded-[10px] bg-velora-blue-soft/70">
                    <p className="font-display text-base font-extrabold text-velora-navy tabular-nums-velora">
                      {lastSyncResult.syncedUsers}
                    </p>
                    <p className="text-[10px] text-velora-slate font-semibold">Akun Staf</p>
                  </div>
                  <div className="p-2.5 rounded-[10px] bg-velora-blue-soft/70">
                    <p className="font-display text-base font-extrabold text-velora-navy tabular-nums-velora">
                      {lastSyncResult.syncedQrisConfigs}
                    </p>
                    <p className="text-[10px] text-velora-slate font-semibold">QRIS</p>
                  </div>
                </div>
              )}

              {connStatus && !connStatus.online && (
                <div className="p-3 rounded-[10px] bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-center gap-2">
                  <WifiOff className="h-4 w-4 shrink-0" />
                  <span>{connStatus.error || 'Owner Hub sedang offline.'}</span>
                </div>
              )}

              <Button
                variant="primary"
                size="lg"
                fullWidth
                leftIcon={<KeyRound className="h-4 w-4" />}
                onClick={() => setEnteredPos(true)}
              >
                Masuk VELORA POS (Login PIN Kasir)
              </Button>
            </Card>
          ) : (
            /* Layar Pairing Kasir Client */
            <Card elevated padding="lg" className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="min-w-0">
                  <Badge variant="teal" size="sm" className="mb-1.5">
                    Pairing LAN Offline-First
                  </Badge>
                  <h1 className="font-display text-xl font-extrabold text-velora-navy">
                    Hubungkan ke Owner Hub
                  </h1>
                  <p className="text-xs text-velora-muted mt-0.5">
                    Cari Hub otomatis di jaringan Wi-Fi yang sama atau masukkan kode pairing 6 digit.
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="md"
                  className="w-full sm:w-auto shrink-0"
                  leftIcon={<QrCode className="h-4 w-4 text-velora-teal" />}
                  onClick={() => setQrModalOpen(true)}
                >
                  Scan QR
                </Button>
              </div>

              {/* Tombol Cari Owner Hub Otomatis (mDNS) */}
              <div className="space-y-2.5">
                <Button
                  variant="secondary"
                  size="md"
                  fullWidth
                  isLoading={discovering}
                  leftIcon={<Search className="h-4 w-4" />}
                  onClick={handleDiscoverHubs}
                >
                  {discovering ? 'Mencari Owner Hub di LAN (3 dtk)...' : 'Cari Owner Hub Otomatis'}
                </Button>

                {discoveredHubs.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-bold text-velora-muted uppercase tracking-wider">
                      Owner Hub Ditemukan ({discoveredHubs.length})
                    </p>
                    {discoveredHubs.map((hub) => (
                      <button
                        key={`${hub.ip}:${hub.port}`}
                        type="button"
                        onClick={() => {
                          setHubIp(hub.ip);
                          setHubPort(String(hub.port));
                        }}
                        className="w-full p-3 rounded-[10px] border border-velora-teal/40 bg-velora-teal-soft/50 hover:bg-velora-teal-soft flex items-center justify-between text-left transition-colors"
                      >
                        <div className="flex items-center gap-2.5">
                          <Radio className="h-4 w-4 text-velora-teal shrink-0" />
                          <div>
                            <p className="text-xs font-bold text-velora-navy">{hub.businessName}</p>
                            <p className="text-[11px] text-velora-slate tabular-nums-velora">
                              {hub.ip}:{hub.port}
                            </p>
                          </div>
                        </div>
                        <Badge variant="teal" size="sm">
                          Pilih
                        </Badge>
                      </button>
                    ))}
                  </div>
                )}

                {discoveryDone && discoveredHubs.length === 0 && (
                  <p className="text-[11px] text-velora-muted text-center">
                    Tidak ada Owner Hub terdeteksi via mDNS. Masukkan IP & Port secara manual di
                    bawah.
                  </p>
                )}
              </div>

              <div className="relative flex items-center">
                <div className="flex-1 border-t border-velora-border" />
                <span className="px-3 text-[11px] font-semibold text-velora-muted">
                  Detail Koneksi & Kode Pairing
                </span>
                <div className="flex-1 border-t border-velora-border" />
              </div>

              {pairError && (
                <div className="p-3 rounded-[10px] bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700 flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{pairError}</span>
                </div>
              )}

              <form onSubmit={handlePairSubmit} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <Input
                      label="IP Owner Hub *"
                      placeholder="192.168.1.10"
                      value={hubIp}
                      onChange={(e) => setHubIp(e.target.value)}
                      leftAdornment={<Wifi className="h-4 w-4" />}
                      className="tabular-nums-velora"
                      required
                    />
                  </div>
                  <Input
                    label="Port *"
                    type="number"
                    value={hubPort}
                    onChange={(e) => setHubPort(e.target.value)}
                    className="tabular-nums-velora"
                    required
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Input
                    label="Kode Pairing (6 Karakter) *"
                    placeholder="ABC234"
                    maxLength={6}
                    value={pairingCode}
                    onChange={(e) =>
                      setPairingCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))
                    }
                    className="font-display font-bold tracking-[0.2em] uppercase tabular-nums-velora"
                    required
                  />
                  <Input
                    label="Nama Perangkat Kasir *"
                    placeholder="Tablet Kasir 1"
                    value={deviceName}
                    onChange={(e) => setDeviceName(e.target.value)}
                    leftAdornment={<Smartphone className="h-4 w-4" />}
                    required
                  />
                </div>

                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  fullWidth
                  isLoading={pairing}
                  leftIcon={<Link2 className="h-4 w-4" />}
                >
                  {pairing
                    ? 'Menghubungkan & Sinkronisasi Master Data...'
                    : 'Hubungkan & Sinkronkan'}
                </Button>
              </form>
            </Card>
          )}
        </div>
      </main>

      {/* Modal Scan QR Kamera / Foto / Manual */}
      <QrScannerModal
        open={qrModalOpen}
        onClose={() => setQrModalOpen(false)}
        title="Scan QR Hubungkan ke Owner Hub"
        description="Arahkan kamera ke QR Pairing pada menu Monitoring Kasir di perangkat Owner Hub."
        manualPlaceholder='{"ip":"192.168.1.10","port":8420,"code":"ABC234"}'
        onDecoded={handleQrDecoded}
      />
    </div>
  );
};
