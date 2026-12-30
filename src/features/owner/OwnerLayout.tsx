import React, { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Building2,
  ChevronRight,
  Crown,
  Eye,
  EyeOff,
  Lock,
  Menu,
  X,
  Zap,
} from 'lucide-react';
import { VeloraLogo } from '@/components/brand/VeloraLogo';
import { Badge, Button, Modal, StatusIndicator, ThemeToggle } from '@/components/ui';
import { useAppStore } from '@/store/useAppStore';
import { ALL_OWNER_NAV_ITEMS, OWNER_NAV_GROUPS } from './navigation';

export const OwnerLayout: React.FC = () => {
  const {
    appState,
    hubStatus,
    outlets,
    selectedOutletId,
    setSelectedOutletId,
    refreshOutlets,
    isMutating,
    hideLockedProMenus,
    setHideLockedProMenus,
    setBusinessTier,
    refreshHubStatus,
  } = useAppStore();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [upgradeModalOpen, setUpgradeModalOpen] = useState(false);

  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    void refreshHubStatus();
    if (appState?.businessTier === 'pro') {
      void refreshOutlets();
    }
    const timer = window.setInterval(() => {
      void refreshHubStatus();
    }, 15000);
    return () => window.clearInterval(timer);
  }, [refreshHubStatus, refreshOutlets, appState?.businessTier]);

  const tier = appState?.businessTier ?? 'lite';
  const isPro = tier === 'pro';
  const govPaired = appState?.config.govPaired ?? false;

  const currentNav =
    ALL_OWNER_NAV_ITEMS.find((item) => item.path === location.pathname) ??
    ALL_OWNER_NAV_ITEMS[0];

  const handleActivatePro = async () => {
    await setBusinessTier('pro');
    setUpgradeModalOpen(false);
  };

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full bg-velora-navy text-white">
      {/* Brand Header */}
      <div className="px-5 py-5 border-b border-white/10 flex items-center justify-between gap-2">
        <VeloraLogo variant="light" size="sm" />
        <Badge
          variant={isPro ? 'blue' : 'teal'}
          size="sm"
          className={
            isPro
              ? 'bg-velora-blue text-white ring-0'
              : 'bg-velora-teal text-velora-navy font-bold ring-0'
          }
        >
          {isPro ? (
            <>
              <Crown className="h-3 w-3" />
              PRO
            </>
          ) : (
            <>
              <Zap className="h-3 w-3" />
              LITE
            </>
          )}
        </Badge>
      </div>

      {/* Business Identity Pill */}
      <div className="px-4 pt-4 pb-2">
        <div className="rounded-[12px] bg-white/[0.06] border border-white/10 px-3.5 py-2.5">
          <p className="text-[11px] uppercase tracking-wider text-white/50 font-semibold">
            Owner Hub Aktif
          </p>
          <p className="text-sm font-display font-bold text-white truncate mt-0.5">
            {appState?.config.businessName || 'Bisnis VELORA'}
          </p>
          <p className="text-xs text-white/65 truncate">
            {appState?.outletName || 'Outlet Pusat'}
          </p>
        </div>
      </div>

      {/* Navigation Groups */}
      <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-5">
        {OWNER_NAV_GROUPS.map((group) => {
          const isProGroup = group.id === 'pro';

          if (isProGroup && !isPro && hideLockedProMenus) {
            return (
              <div
                key={group.id}
                className="px-2.5 py-2 rounded-[10px] bg-white/[0.04] border border-white/10 flex items-center justify-between"
              >
                <span className="text-[11px] font-bold tracking-wider text-white/45">
                  MANAJEMEN PRO (TERSEMBUNYI)
                </span>
                <button
                  type="button"
                  onClick={() => setHideLockedProMenus(false)}
                  className="text-white/60 hover:text-white p-1"
                  title="Tampilkan menu Pro"
                >
                  <Eye className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          }

          return (
            <div key={group.id}>
              <div className="px-2.5 mb-2 flex items-center justify-between">
                <span className="text-[11px] font-bold tracking-wider text-white/45">
                  {group.title}
                </span>
                {isProGroup && !isPro && (
                  <button
                    type="button"
                    onClick={() => setHideLockedProMenus(true)}
                    className="inline-flex items-center gap-1 text-[10px] text-white/50 hover:text-white/80 transition-colors"
                    title="Sembunyikan menu Pro"
                  >
                    <EyeOff className="h-3 w-3" />
                    Sembunyikan
                  </button>
                )}
              </div>

              <ul className="space-y-1">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const locked = Boolean(item.requiresPro && !isPro);

                  if (locked) {
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => setUpgradeModalOpen(true)}
                          className="w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-[10px] text-xs font-medium text-white/45 hover:bg-white/[0.06] hover:text-white/75 transition-colors text-left"
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <Icon className="h-4 w-4 shrink-0" />
                            <span className="truncate">{item.label}</span>
                          </span>
                          <Lock className="h-3.5 w-3.5 shrink-0 text-white/35" />
                        </button>
                      </li>
                    );
                  }

                  return (
                    <li key={item.id}>
                      <NavLink
                        to={item.path}
                        end={item.path === '/'}
                        onClick={() => setMobileMenuOpen(false)}
                        className={({ isActive }) =>
                          `flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-[10px] text-xs font-semibold transition-all ${
                            isActive
                              ? 'bg-velora-teal text-velora-navy shadow-sm'
                              : 'text-white/80 hover:bg-white/[0.08] hover:text-white'
                          }`
                        }
                      >
                        {({ isActive }) => (
                          <>
                            <span className="flex items-center gap-2.5 min-w-0">
                              <Icon
                                className={`h-4 w-4 shrink-0 ${
                                  isActive ? 'text-velora-navy' : 'text-white/70'
                                }`}
                              />
                              <span className="truncate">{item.label}</span>
                            </span>
                            {item.id === 'server-pemda' && (
                              <span
                                className={`h-2 w-2 rounded-full shrink-0 ${
                                  govPaired ? 'bg-velora-teal' : 'bg-amber-400'
                                }`}
                                title={
                                  govPaired
                                    ? 'Terhubung ke Server Pemda'
                                    : 'Offline / Belum Terhubung'
                                }
                              />
                            )}
                          </>
                        )}
                      </NavLink>
                    </li>
                  );
                })}
              </ul>

              {/* CTA Aktifkan Mode Pro di bawah grup Manajemen Pro saat Lite */}
              {isProGroup && !isPro && (
                <div className="mt-2.5 px-2">
                  <button
                    type="button"
                    onClick={() => setUpgradeModalOpen(true)}
                    className="w-full py-2 px-3 rounded-[10px] bg-velora-blue/25 hover:bg-velora-blue/35 border border-velora-blue/40 text-xs font-semibold text-white flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Crown className="h-3.5 w-3.5 text-velora-teal" />
                    Aktifkan Mode Pro
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </nav>

      {/* Footer Sidebar */}
      <div className="p-4 border-t border-white/10 text-[11px] text-white/55 flex items-center justify-between">
        <span>VELORA v1.0.0</span>
        <button
          type="button"
          onClick={() => {
            setMobileMenuOpen(false);
            navigate('/pengaturan');
          }}
          className="text-velora-teal hover:underline font-semibold"
        >
          Mode {isPro ? 'Pro' : 'Lite'}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-velora-cloud flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[272px] shrink-0 sticky top-0 h-screen">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 lg:hidden bg-velora-navy/50 backdrop-blur-[1px]"
          onClick={() => setMobileMenuOpen(false)}
        >
          <aside
            className="w-[280px] h-full shadow-2xl relative"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="absolute top-4 right-3 z-10 p-1.5 rounded-lg bg-white/10 text-white hover:bg-white/20"
              aria-label="Tutup menu"
            >
              <X className="h-4 w-4" />
            </button>
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Topbar */}
        <header className="sticky top-0 z-20 bg-white/90 backdrop-blur-md border-b border-velora-border px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg text-velora-navy hover:bg-velora-cloud"
              aria-label="Buka navigasi"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h1 className="font-display text-base sm:text-lg font-extrabold text-velora-navy truncate">
                {currentNav.label}
              </h1>
              <p className="text-[11px] text-velora-muted truncate hidden sm:block">
                {appState?.config.businessName} • {appState?.outletName || 'Outlet Pusat'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {appState?.platform === 'mobile' && hubStatus?.status === 'running' && (
              <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-[11px] font-semibold text-amber-900">
                Server Kasir Aktif — Pastikan layar/aplikasi tetap aktif saat melayani kasir.
              </span>
            )}
            {isPro && outlets.length > 0 && (
              <div className="hidden md:flex items-center gap-1.5 px-2.5 h-9 rounded-[10px] border border-velora-border bg-velora-cloud">
                <Building2 className="h-3.5 w-3.5 text-velora-blue shrink-0" />
                <select
                  value={selectedOutletId}
                  onChange={(e) => setSelectedOutletId(e.target.value)}
                  className="bg-transparent text-xs font-bold text-velora-navy focus:outline-none pr-1"
                  aria-label="Pilih Outlet Aktif"
                >
                  <option value="all">Semua Outlet (Konsolidasi)</option>
                  {outlets
                    .filter((o) => o.isActive)
                    .map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name}
                      </option>
                    ))}
                </select>
              </div>
            )}
            <StatusIndicator
              status={hubStatus?.status === 'running' ? 'hub_active' : 'offline_local'}
              label={
                hubStatus?.status === 'running'
                  ? `Hub Aktif • ${hubStatus.localIp}:${hubStatus.port}`
                  : 'Hub Nonaktif'
              }
              compact
            />
            <StatusIndicator
              status={govPaired ? 'synced' : 'offline_local'}
              label={govPaired ? 'Pemda Tersinkron' : 'Pemda Offline'}
              compact
            />
            <ThemeToggle variant="surface" />
          </div>
        </header>

        {/* Page Container */}
        <main className="flex-1 p-4 sm:p-6 max-w-6xl w-full mx-auto">
          <Outlet />
        </main>
      </div>

      {/* Modal Konfirmasi Aktivasi Mode Pro */}
      <Modal
        open={upgradeModalOpen}
        onClose={() => setUpgradeModalOpen(false)}
        title="Aktifkan Mode Bisnis Pro?"
        description="Buka seluruh modul manajemen bisnis tingkat lanjut tanpa migrasi data."
        footer={
          <>
            <Button variant="outline" onClick={() => setUpgradeModalOpen(false)}>
              Tetap di Mode Lite
            </Button>
            <Button
              variant="primary"
              isLoading={isMutating}
              leftIcon={<Crown className="h-4 w-4" />}
              onClick={handleActivatePro}
            >
              Aktifkan Mode Pro
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-sm text-velora-slate leading-relaxed">
          <p>
            Skema SQLite VELORA sudah mendukung mode <strong>Lite</strong> dan <strong>Pro</strong>{' '}
            secara terpadu. Mengaktifkan Mode Pro akan langsung membuka:
          </p>
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-medium text-velora-navy">
            <li className="p-2.5 rounded-lg bg-velora-cloud">• Multi-Outlet & Perangkat</li>
            <li className="p-2.5 rounded-lg bg-velora-cloud">• Bahan Baku & Resep (HPP)</li>
            <li className="p-2.5 rounded-lg bg-velora-cloud">• Supplier & Purchase Order</li>
            <li className="p-2.5 rounded-lg bg-velora-cloud">• Laba Rugi & Arus Kas</li>
            <li className="p-2.5 rounded-lg bg-velora-cloud">• Utang & Piutang</li>
            <li className="p-2.5 rounded-lg bg-velora-cloud">• Karyawan & Hak Akses</li>
          </ul>
          <p className="text-xs text-velora-muted">
            Perubahan ini dicatat di <code>audit_logs</code> dan Anda dapat beralih kembali ke Mode
            Lite kapan saja melalui menu Pengaturan Bisnis.
          </p>
        </div>
      </Modal>
    </div>
  );
};
