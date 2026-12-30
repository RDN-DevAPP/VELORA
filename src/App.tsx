import React, { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Loader2, RefreshCw } from 'lucide-react';
import { VeloraLogo } from '@/components/brand/VeloraLogo';
import { Button, Card } from '@/components/ui';
import { CashierPairingShell } from '@/features/cashier/CashierPairingShell';
import { OnboardingFlow } from '@/features/onboarding/OnboardingFlow';
import { ALL_OWNER_NAV_ITEMS } from '@/features/owner/navigation';
import { OwnerLayout } from '@/features/owner/OwnerLayout';
import { BusinessSettingsPage } from '@/features/owner/pages/BusinessSettingsPage';
import { DashboardPage } from '@/features/owner/pages/DashboardPage';
import { LiteCashbookPage } from '@/features/owner/pages/LiteCashbookPage';
import { LiteProductsPage } from '@/features/owner/pages/LiteProductsPage';
import { LiteShiftsSalesPage } from '@/features/owner/pages/LiteShiftsSalesPage';
import { ModulePlaceholderPage } from '@/features/owner/pages/ModulePlaceholderPage';
import { MonitoringKasirPage } from '@/features/owner/pages/MonitoringKasirPage';
import { ProDebtsPage } from '@/features/owner/pages/pro/ProDebtsPage';
import { ProFinancePage } from '@/features/owner/pages/pro/ProFinancePage';
import { ProInventoryPage } from '@/features/owner/pages/pro/ProInventoryPage';
import { ProOutletsPage } from '@/features/owner/pages/pro/ProOutletsPage';
import { ProStaffPage } from '@/features/owner/pages/pro/ProStaffPage';
import { ProSuppliersPage } from '@/features/owner/pages/pro/ProSuppliersPage';
import { GovServerSyncPage } from '@/features/owner/pages/tax/GovServerSyncPage';
import { VeloraTaxPage } from '@/features/owner/pages/tax/VeloraTaxPage';
import { PosApp } from '@/features/pos/PosApp';
import { useAppStore } from '@/store/useAppStore';

export const App: React.FC = () => {
  const { appState, isLoading, error, hydrate } = useAppStore();

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-velora-navy flex flex-col items-center justify-center gap-5 text-white p-6">
        <VeloraLogo variant="light" showTagline size="lg" />
        <div className="flex items-center gap-2.5 text-xs text-white/75">
          <Loader2 className="h-4 w-4 animate-spin text-velora-teal" />
          <span>Menyiapkan database SQLite lokal VELORA...</span>
        </div>
      </div>
    );
  }

  if (!appState) {
    return (
      <div className="min-h-screen bg-velora-cloud flex items-center justify-center p-6">
        <Card elevated padding="lg" className="max-w-md w-full text-center space-y-4">
          <VeloraLogo variant="dark" size="md" />
          <h1 className="font-display text-lg font-bold text-velora-navy">
            Gagal Memuat State Aplikasi
          </h1>
          <p className="text-xs text-rose-600">{error || 'Terjadi kesalahan tidak terduga.'}</p>
          <Button
            variant="primary"
            fullWidth
            leftIcon={<RefreshCw className="h-4 w-4" />}
            onClick={() => void hydrate()}
          >
            Coba Muat Ulang
          </Button>
        </Card>
      </div>
    );
  }

  // Belum onboarding -> Tampilkan Layar Onboarding
  if (!appState.isOnboarded) {
    return <OnboardingFlow />;
  }

  // Peran Kasir Client -> Layout Shell Kasir (Mobile/Tablet)
  if (appState.deviceRole === 'cashier_client') {
    return <CashierPairingShell />;
  }

  // Peran Owner Hub -> Layout Shell Owner dengan seluruh rute menu
  const implementedPaths = new Set([
    '/dashboard',
    '/monitoring-kasir',
    '/lite/products',
    '/lite/cashbook',
    '/lite/shifts-sales',
    '/pro/outlets',
    '/pro/inventory',
    '/pro/suppliers',
    '/pro/finance',
    '/pro/debts',
    '/pro/staff',
    '/tax',
    '/server-sync',
    '/pengaturan',
  ]);
  const placeholderRoutes = ALL_OWNER_NAV_ITEMS.filter((item) => !implementedPaths.has(item.path));

  return (
    <BrowserRouter>
      <Routes>
        <Route
          path="/pos"
          element={<PosApp onBackToOwner={() => window.history.back()} />}
        />
        <Route element={<OwnerLayout />}>
          <Route path="/" element={<Navigate to="/dashboard" replace />} />
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/monitoring-kasir" element={<MonitoringKasirPage />} />
          <Route path="/lite/products" element={<LiteProductsPage />} />
          <Route path="/lite/cashbook" element={<LiteCashbookPage />} />
          <Route path="/lite/shifts-sales" element={<LiteShiftsSalesPage />} />
          <Route path="/pro/outlets" element={<ProOutletsPage />} />
          <Route path="/pro/inventory" element={<ProInventoryPage />} />
          <Route path="/pro/suppliers" element={<ProSuppliersPage />} />
          <Route path="/pro/finance" element={<ProFinancePage />} />
          <Route path="/pro/debts" element={<ProDebtsPage />} />
          <Route path="/pro/staff" element={<ProStaffPage />} />
          <Route path="/tax" element={<VeloraTaxPage />} />
          <Route path="/server-sync" element={<GovServerSyncPage />} />
          <Route path="/pengaturan" element={<BusinessSettingsPage />} />
          {placeholderRoutes.map((item) => (
            <Route
              key={item.id}
              path={item.path}
              element={<ModulePlaceholderPage item={item} />}
            />
          ))}
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
};

export default App;
