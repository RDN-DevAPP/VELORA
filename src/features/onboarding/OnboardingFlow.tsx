import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  Crown,
  KeyRound,
  Percent,
  Server,
  ShieldAlert,
  Smartphone,
  Sparkles,
  Store,
  UserCheck,
  Zap,
} from 'lucide-react';
import { VeloraLogo } from '@/components/brand/VeloraLogo';
import { PosModeSelector } from '@/components/pos/PosModeSelector';
import { Badge, Button, Card, Input, Modal, StatusIndicator, ThemeToggle } from '@/components/ui';
import { useAppStore } from '@/store/useAppStore';
import type { BusinessTier, PosMode } from '@/types/app';

export const OnboardingFlow: React.FC = () => {
  const { appState, isMutating, error, clearError, completeOwnerOnboarding, completeCashierOnboarding } =
    useAppStore();

  const [step, setStep] = useState<1 | 2>(1);
  const [showDevBypassModal, setShowDevBypassModal] = useState(false);
  const [devBypassChecked, setDevBypassChecked] = useState(false);

  // Form Owner Hub (Langkah 2)
  const [businessName, setBusinessName] = useState('');
  const [outletName, setOutletName] = useState('Outlet Pusat');
  const [pbjtRate, setPbjtRate] = useState('10');
  const [ownerName, setOwnerName] = useState('');
  const [ownerPin, setOwnerPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [businessTier, setBusinessTier] = useState<BusinessTier>('lite');
  const [posMode, setPosMode] = useState<PosMode>('fnb');
  const [formError, setFormError] = useState<string | null>(null);

  const platform = appState?.platform ?? 'desktop';
  const isDevMode = appState?.isDevMode ?? import.meta.env.DEV;
  const isMobile = platform === 'mobile';

  const handleSelectCashier = async () => {
    clearError();
    if (isMobile) {
      await completeCashierOnboarding(false);
    } else {
      setDevBypassChecked(false);
      setShowDevBypassModal(true);
    }
  };

  const handleConfirmDevCashierBypass = async () => {
    try {
      await completeCashierOnboarding(true);
      setShowDevBypassModal(false);
    } catch {
      // error ditangani store
    }
  };

  const handleOwnerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    clearError();

    if (!businessName.trim()) {
      setFormError('Nama usaha wajib diisi.');
      return;
    }
    if (!outletName.trim()) {
      setFormError('Nama outlet pertama wajib diisi.');
      return;
    }
    const parsedRate = Number.parseFloat(pbjtRate);
    if (Number.isNaN(parsedRate) || parsedRate < 0 || parsedRate > 100) {
      setFormError('Tarif PBJT harus berupa angka antara 0 hingga 100%.');
      return;
    }
    if (!ownerName.trim()) {
      setFormError('Nama Owner wajib diisi.');
      return;
    }
    if (!/^\d{6}$/.test(ownerPin)) {
      setFormError('PIN Owner harus terdiri dari tepat 6 digit angka.');
      return;
    }
    if (ownerPin !== confirmPin) {
      setFormError('Konfirmasi PIN tidak cocok.');
      return;
    }

    try {
      await completeOwnerOnboarding({
        businessName: businessName.trim(),
        outletName: outletName.trim(),
        pbjtRate: parsedRate,
        pbjtMode: 'exclusive',
        ownerName: ownerName.trim(),
        ownerPin,
        businessTier,
        posMode,
      });
    } catch {
      // error ditampilkan dari store
    }
  };

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-hidden bg-velora-cloud flex flex-col">
      {/* Header Bar */}
      <header className="bg-velora-navy text-white border-b border-white/10 safe-pt">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-3.5 sm:py-4 flex items-center justify-between gap-2 sm:gap-4">
          <div className="min-w-0">
            <VeloraLogo variant="light" showTagline size="sm" />
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Badge
              variant="navy"
              size="sm"
              className="hidden sm:inline-flex bg-white/10 text-white/90 border border-white/15"
            >
              Platform: {isMobile ? 'Mobile / Tablet' : 'Desktop'}
            </Badge>
            <ThemeToggle variant="navy" />
            <div className="hidden md:block">
              <StatusIndicator status="offline_local" compact />
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-4xl min-w-0">
          {/* Stepper Indicator */}
          <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3 mb-6 sm:mb-8">
            <div className="flex items-center gap-2">
              <span
                className={`h-7 w-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                  step >= 1
                    ? 'bg-velora-teal text-white'
                    : 'bg-slate-200 dark:bg-slate-700 text-velora-muted'
                }`}
              >
                1
              </span>
              <span className="text-xs font-semibold text-velora-navy">
                Pilih Peran Perangkat
              </span>
            </div>
            <div className="w-8 sm:w-12 h-0.5 bg-velora-border rounded-full overflow-hidden">
              <div
                className={`h-full bg-velora-teal transition-all duration-300 ${
                  step === 2 ? 'w-full' : 'w-0'
                }`}
              />
            </div>
            <div className="flex items-center gap-2">
              <span
                className={`h-7 w-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                  step === 2
                    ? 'bg-velora-teal text-white'
                    : 'bg-slate-200 dark:bg-slate-700 text-velora-muted'
                }`}
              >
                2
              </span>
              <span
                className={`text-xs font-semibold ${
                  step === 2 ? 'text-velora-navy' : 'text-velora-muted'
                }`}
              >
                Profil Usaha & Mode
              </span>
            </div>
          </div>

          {step === 1 ? (
            <div>
              <div className="text-center max-w-xl mx-auto mb-8">
                <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-velora-navy">
                  Selamat Datang di VELORA
                </h1>
                <p className="text-sm text-velora-slate mt-2 leading-relaxed">
                  Tentukan peran perangkat ini dalam arsitektur{' '}
                  <span className="font-semibold text-velora-navy">Hub-and-Spoke</span> offline-first
                  bisnis Anda.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {/* Card 1: Owner Hub */}
                <Card
                  elevated
                  padding="lg"
                  className="relative flex flex-col justify-between border-2 border-transparent hover:border-velora-teal/60 transition-all"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3 mb-4">
                      <div className="h-12 w-12 rounded-xl bg-velora-navy text-velora-teal flex items-center justify-center">
                        <Server className="h-6 w-6" />
                      </div>
                      <Badge variant="teal">Desktop & Mobile</Badge>
                    </div>
                    <h2 className="font-display text-xl font-bold text-velora-navy">
                      Owner Hub (Server Kasir)
                    </h2>
                    <p className="text-sm text-velora-slate mt-2 leading-relaxed">
                      Menjadi pusat data SQLite lokal, mengelola produk, buku kas privat, laporan
                      PBJT, dan menerima koneksi perangkat kasir di jaringan lokal.
                    </p>
                    <ul className="mt-4 space-y-2 text-xs text-velora-slate">
                      <li className="flex items-center gap-2">
                        <CheckCircle2 className="h-4 w-4 text-velora-teal shrink-0" />
                        <span>Database SQLite terenkapsulasi lokal (mode WAL)</span>
                      </li>
                      <li className="flex items-center gap-2">
                        <CheckCircle2 className="h-4 w-4 text-velora-teal shrink-0" />
                        <span>Bebas beralih antara Mode Bisnis Lite & Pro kapan saja</span>
                      </li>
                      <li className="flex items-center gap-2">
                        <CheckCircle2 className="h-4 w-4 text-velora-teal shrink-0" />
                        <span>Selective Sync PBJT terpisah dari buku kas privat</span>
                      </li>
                    </ul>
                  </div>

                  <div className="mt-6 pt-4 border-t border-velora-border">
                    <Button
                      variant="primary"
                      size="lg"
                      fullWidth
                      rightIcon={<ArrowRight className="h-4 w-4" />}
                      onClick={() => {
                        clearError();
                        setStep(2);
                      }}
                    >
                      Pilih Owner Hub
                    </Button>
                  </div>
                </Card>

                {/* Card 2: Kasir Client */}
                <Card
                  elevated
                  padding="lg"
                  className={`relative flex flex-col justify-between border-2 transition-all ${
                    isMobile
                      ? 'border-transparent hover:border-velora-blue/60'
                      : 'border-dashed border-slate-300 bg-white/80'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-3 mb-4">
                      <div
                        className={`h-12 w-12 rounded-xl flex items-center justify-center ${
                          isMobile
                            ? 'bg-velora-blue-soft text-velora-blue'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        <Smartphone className="h-6 w-6" />
                      </div>
                      <Badge variant={isMobile ? 'blue' : 'amber'}>
                        Khusus Mobile & Tablet
                      </Badge>
                    </div>
                    <h2 className="font-display text-xl font-bold text-velora-navy">
                      Kasir (Client)
                    </h2>
                    <p className="text-sm text-velora-slate mt-2 leading-relaxed">
                      Terminal transaksi kasir cepat yang terhubung ke Owner Hub melalui jaringan
                      lokal (LAN/Wi-Fi) tanpa memerlukan koneksi internet.
                    </p>

                    {!isMobile && (
                      <div className="mt-4 p-3.5 rounded-[12px] bg-amber-50 border border-amber-200/90 flex items-start gap-2.5">
                        <ShieldAlert className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                        <div className="text-xs text-amber-900 leading-relaxed">
                          <span className="font-bold block">Device-Type Enforcement Aktif</span>
                          Perangkat ini terdeteksi sebagai <strong>Desktop</strong>. Mode Kasir
                          Client hanya diperuntukkan bagi Android/iOS Tablet & Smartphone.
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="mt-6 pt-4 border-t border-velora-border">
                    <Button
                      variant={isMobile ? 'secondary' : 'outline'}
                      size="lg"
                      fullWidth
                      isLoading={isMutating}
                      onClick={handleSelectCashier}
                    >
                      {isMobile
                        ? 'Pilih Kasir (Client)'
                        : isDevMode
                        ? 'Simulasi Kasir (Khusus Mode DEV)'
                        : 'Tidak Tersedia di Desktop'}
                    </Button>
                  </div>
                </Card>
              </div>
            </div>
          ) : (
            /* Step 2: Setup Owner Hub */
            <Card elevated padding="lg" className="max-w-2xl mx-auto">
              <div className="flex items-center justify-between gap-4 pb-5 border-b border-velora-border">
                <div>
                  <Badge variant="teal" size="sm" className="mb-2">
                    Owner Hub Setup
                  </Badge>
                  <h1 className="font-display text-xl font-extrabold text-velora-navy">
                    Konfigurasi Awal Bisnis Anda
                  </h1>
                  <p className="text-xs text-velora-muted mt-1">
                    Data ini disimpan di database SQLite lokal perangkat Anda.
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  leftIcon={<ArrowLeft className="h-4 w-4" />}
                  onClick={() => setStep(1)}
                >
                  Kembali
                </Button>
              </div>

              <form onSubmit={handleOwnerSubmit} className="mt-5 space-y-5">
                {(formError || error) && (
                  <div className="p-3.5 rounded-[10px] bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700 flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <span>{formError || error}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Input
                    label="Nama Usaha *"
                    placeholder="Contoh: Kopi Nusantara"
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    leftAdornment={<Building2 className="h-4 w-4" />}
                    required
                  />
                  <Input
                    label="Nama Outlet Pertama *"
                    placeholder="Contoh: Cabang Sudirman"
                    value={outletName}
                    onChange={(e) => setOutletName(e.target.value)}
                    leftAdornment={<Store className="h-4 w-4" />}
                    required
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Input
                    label="Nama Owner *"
                    placeholder="Nama lengkap pemilik"
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                    leftAdornment={<UserCheck className="h-4 w-4" />}
                    required
                  />
                  <Input
                    label="Tarif PBJT Default (%)"
                    type="number"
                    step="0.1"
                    min="0"
                    max="100"
                    value={pbjtRate}
                    onChange={(e) => setPbjtRate(e.target.value)}
                    leftAdornment={<Percent className="h-4 w-4" />}
                    hint="Umumnya 10% sesuai Perda PBJT (dapat diubah nanti)"
                    className="tabular-nums-velora"
                    required
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Input
                    label="PIN Owner (6 Digit) *"
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    placeholder="••••••"
                    value={ownerPin}
                    onChange={(e) => setOwnerPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    leftAdornment={<KeyRound className="h-4 w-4" />}
                    hint="Digunakan untuk otorisasi void, diskon & pengaturan"
                    className="tabular-nums-velora tracking-[0.25em]"
                    required
                  />
                  <Input
                    label="Konfirmasi PIN Owner *"
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    placeholder="••••••"
                    value={confirmPin}
                    onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    leftAdornment={<KeyRound className="h-4 w-4" />}
                    className="tabular-nums-velora tracking-[0.25em]"
                    required
                  />
                </div>

                {/* Pilihan Mode Sektor Kasir (5 Mode PBJT) */}
                <div>
                  <label className="block text-xs font-semibold text-velora-navy mb-2">
                    Mode Sektor Kasir (Sesuai Jenis Usaha PBJT)
                  </label>
                  <PosModeSelector value={posMode} onChange={setPosMode} compact />
                </div>

                {/* Pilihan Mode Bisnis Awal */}
                <div>
                  <label className="block text-xs font-semibold text-velora-navy mb-2">
                    Pilih Mode Bisnis Awal
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setBusinessTier('lite')}
                      className={`text-left p-4 rounded-[12px] border-2 transition-all ${
                        businessTier === 'lite'
                          ? 'border-velora-teal bg-velora-teal-soft/50'
                          : 'border-velora-border bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="inline-flex items-center gap-1.5 font-display font-bold text-sm text-velora-navy">
                          <Zap className="h-4 w-4 text-velora-teal" />
                          Bisnis Lite
                        </span>
                        <Badge variant={businessTier === 'lite' ? 'teal' : 'neutral'} size="sm">
                          UMKM / Cepat
                        </Badge>
                      </div>
                      <p className="text-xs text-velora-slate leading-relaxed">
                        Produk & stok ringkas, buku kas harian, rekap shift, dan pencatatan PBJT
                        praktis.
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setBusinessTier('pro')}
                      className={`text-left p-4 rounded-[12px] border-2 transition-all ${
                        businessTier === 'pro'
                          ? 'border-velora-blue bg-velora-blue-soft/60'
                          : 'border-velora-border bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="inline-flex items-center gap-1.5 font-display font-bold text-sm text-velora-navy">
                          <Crown className="h-4 w-4 text-velora-blue" />
                          Bisnis Pro
                        </span>
                        <Badge variant={businessTier === 'pro' ? 'blue' : 'neutral'} size="sm">
                          Lengkap
                        </Badge>
                      </div>
                      <p className="text-xs text-velora-slate leading-relaxed">
                        Multi-outlet, resep & HPP bahan baku, supplier/PO, laba rugi, utang-piutang,
                        dan kontrol akses staf.
                      </p>
                    </button>
                  </div>
                </div>

                <div className="pt-3 border-t border-velora-border flex items-center justify-end gap-3">
                  <Button variant="outline" onClick={() => setStep(1)}>
                    Batal
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    size="lg"
                    isLoading={isMutating}
                    leftIcon={<Sparkles className="h-4 w-4" />}
                  >
                    Simpan & Mulai VELORA
                  </Button>
                </div>
              </form>
            </Card>
          )}
        </div>
      </main>

      {/* Modal Device-Type Enforcement & DEV Bypass */}
      <Modal
        open={showDevBypassModal}
        onClose={() => setShowDevBypassModal(false)}
        title="Pembatasan Perangkat Kasir (Client)"
        description="Device-Type Enforcement — Arsitektur Hub-and-Spoke VELORA"
        footer={
          <>
            <Button variant="outline" onClick={() => setShowDevBypassModal(false)}>
              Tutup
            </Button>
            {isDevMode && (
              <Button
                variant="danger"
                disabled={!devBypassChecked}
                isLoading={isMutating}
                onClick={handleConfirmDevCashierBypass}
              >
                Lanjutkan Simulasi Kasir (DEV)
              </Button>
            )}
          </>
        }
      >
        <div className="space-y-4">
          <div className="p-4 rounded-[12px] bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1.5 leading-relaxed">
            <p className="font-bold flex items-center gap-1.5 text-amber-800">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              Perangkat terdeteksi sebagai Desktop
            </p>
            <p>
              Pada lingkungan produksi, peran <strong>Kasir (Client)</strong> dikunci khusus untuk
              perangkat <strong>Mobile / Tablet</strong> agar pengalaman transaksi layar sentuh dan
              pemindaian QR pairing optimal.
            </p>
          </div>

          {isDevMode ? (
            <label className="flex items-start gap-3 p-3.5 rounded-[10px] border border-velora-border bg-velora-cloud/60 cursor-pointer">
              <input
                type="checkbox"
                checked={devBypassChecked}
                onChange={(e) => setDevBypassChecked(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-velora-teal focus:ring-velora-teal"
              />
              <span className="text-xs text-velora-navy leading-relaxed">
                <strong>[Mode DEV Only]</strong> Saya memahami ini hanya simulasi pengujian di
                Desktop dan ingin membuka Layout Shell Kasir (Client).
              </span>
            </label>
          ) : (
            <p className="text-xs text-velora-muted">
              Silakan pilih <strong>Owner Hub (Server Kasir)</strong> untuk perangkat Desktop ini.
            </p>
          )}
        </div>
      </Modal>
    </div>
  );
};
