import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Delete,
  KeyRound,
  RefreshCw,
  Store,
  UploadCloud,
} from 'lucide-react';
import { VeloraLogo } from '@/components/brand/VeloraLogo';
import { Badge, Button, Card, StatusIndicator, ThemeToggle } from '@/components/ui';
import { ipcLoginCashierPin } from '@/lib/posTauri';
import type { CashierSessionUserDto } from '@/types/pos';

interface PinLoginScreenProps {
  outletName: string;
  businessName: string;
  hubOnline: boolean;
  pendingSyncCount: number;
  isCashierClient: boolean;
  syncing: boolean;
  onSyncNow: () => void;
  onLoggedIn: (user: CashierSessionUserDto) => void;
  onBackToOwner?: () => void;
}

export const PinLoginScreen: React.FC<PinLoginScreenProps> = ({
  outletName,
  businessName,
  hubOnline,
  pendingSyncCount,
  isCashierClient,
  syncing,
  onSyncNow,
  onLoggedIn,
  onBackToOwner,
}) => {
  const [pin, setPin] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleDigit = (d: string) => {
    if (pin.length >= 6) return;
    setError(null);
    setPin((prev) => prev + d);
  };

  const handleBackspace = () => {
    setError(null);
    setPin((prev) => prev.slice(0, -1));
  };

  const handleClear = () => {
    setError(null);
    setPin('');
  };

  const handleSubmit = async () => {
    if (pin.length < 4) {
      setError('Masukkan minimal 4 digit PIN.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const user = await ipcLoginCashierPin(pin);
      onLoggedIn(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setPin('');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-hidden bg-velora-cloud text-velora-navy flex flex-col">
      <header className="bg-white border-b border-velora-border shadow-sm px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 safe-pt">
        <div className="flex items-center gap-2.5 sm:gap-3">
          {onBackToOwner && (
            <button
              type="button"
              onClick={onBackToOwner}
              className="p-2 rounded-xl bg-velora-cloud hover:bg-slate-200/70 text-velora-navy border border-velora-border transition-colors"
              title="Kembali ke Owner Dashboard"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
          )}
          <VeloraLogo variant="dark" size="sm" />
        </div>

        <div className="flex items-center gap-2">
          <ThemeToggle variant="surface" />
          {isCashierClient ? (
            <StatusIndicator
              status={hubOnline ? 'hub_active' : 'offline_local'}
              label={
                hubOnline
                  ? pendingSyncCount > 0
                    ? `Terhubung • ${pendingSyncCount} antrean sync`
                    : 'Terhubung ke Owner Hub'
                  : `Offline • ${pendingSyncCount} antrean sync`
              }
              compact
            />
          ) : (
            <Badge variant="teal" size="sm">
              Mode POS Owner Hub
            </Badge>
          )}

          {isCashierClient && pendingSyncCount > 0 && (
            <Button
              variant="primary"
              size="sm"
              isLoading={syncing}
              leftIcon={<UploadCloud className="h-3.5 w-3.5" />}
              onClick={onSyncNow}
            >
              Sync ({pendingSyncCount})
            </Button>
          )}
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
        <Card elevated padding="lg" className="w-full max-w-sm">
          <div className="text-center space-y-1.5 mb-5">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-velora-cloud text-xs font-semibold text-velora-navy">
              <Store className="h-3.5 w-3.5 text-velora-teal" />
              <span>
                {businessName} • {outletName}
              </span>
            </div>
            <h1 className="font-display text-xl font-extrabold text-velora-navy pt-1">
              Login PIN Kasir
            </h1>
            <p className="text-xs text-velora-muted">Masukkan 4–6 digit PIN untuk membuka POS</p>
          </div>

          {/* PIN Dots Display */}
          <div className="flex items-center justify-center gap-3 mb-4">
            {[0, 1, 2, 3, 4, 5].map((idx) => (
              <div
                key={idx}
                className={`h-4 w-4 rounded-full border-2 transition-all ${
                  idx < pin.length
                    ? 'bg-velora-teal border-velora-teal scale-110'
                    : 'bg-velora-cloud border-slate-300'
                }`}
              />
            ))}
          </div>

          {error && (
            <div className="mb-4 p-2.5 rounded-[10px] bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Touch-Friendly Numeric Keypad */}
          <div className="grid grid-cols-3 gap-2.5 mb-4">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
              <button
                key={digit}
                type="button"
                onClick={() => handleDigit(digit)}
                className="h-14 rounded-[12px] bg-velora-cloud hover:bg-slate-200/80 active:scale-95 font-display text-xl font-bold text-velora-navy tabular-nums-velora transition-all"
              >
                {digit}
              </button>
            ))}
            <button
              type="button"
              onClick={handleClear}
              className="h-14 rounded-[12px] bg-slate-100 hover:bg-slate-200 active:scale-95 text-xs font-bold text-velora-slate transition-all"
            >
              HAPUS
            </button>
            <button
              type="button"
              onClick={() => handleDigit('0')}
              className="h-14 rounded-[12px] bg-velora-cloud hover:bg-slate-200/80 active:scale-95 font-display text-xl font-bold text-velora-navy tabular-nums-velora transition-all"
            >
              0
            </button>
            <button
              type="button"
              onClick={handleBackspace}
              className="h-14 rounded-[12px] bg-slate-100 hover:bg-slate-200 active:scale-95 flex items-center justify-center text-velora-navy transition-all"
              aria-label="Hapus 1 digit"
            >
              <Delete className="h-5 w-5" />
            </button>
          </div>

          <Button
            variant="primary"
            size="lg"
            fullWidth
            isLoading={loading}
            disabled={pin.length < 4}
            leftIcon={<KeyRound className="h-4 w-4" />}
            onClick={() => void handleSubmit()}
          >
            Masuk VELORA POS
          </Button>

          {isCashierClient && (
            <button
              type="button"
              onClick={onSyncNow}
              className="mt-3 w-full py-2 text-xs font-semibold text-velora-blue hover:underline inline-flex items-center justify-center gap-1.5"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
              Cek Koneksi & Sinkronisasi ke Hub
            </button>
          )}
        </Card>
      </main>
    </div>
  );
};
