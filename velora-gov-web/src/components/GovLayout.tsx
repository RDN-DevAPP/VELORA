import React from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Building2,
  History,
  LogOut,
  Settings,
  ShieldAlert,
} from 'lucide-react';
import { setAuthToken, type GovUser } from '../lib/api';
import { GovThemeToggle } from './GovThemeToggle';

interface GovLayoutProps {
  user: GovUser;
  onLogout: () => void;
}

const NAV_ITEMS = [
  { to: '/insight', label: 'VELORA INSIGHT', sub: 'Dashboard Eksekutif', Icon: BarChart3 },
  { to: '/gov/merchants', label: 'Wajib Pajak', sub: 'Monitoring & Registrasi', Icon: Building2 },
  { to: '/gov/compliance', label: 'Kepatuhan & Anomali', sub: 'Compliance Alerts', Icon: ShieldAlert },
  { to: '/gov/settings', label: 'Master Tarif & PAD', sub: 'Perda PBJT', Icon: Settings },
  { to: '/gov/audit', label: 'Audit Trail', sub: 'Log Permanen', Icon: History },
];

export const GovLayout: React.FC<GovLayoutProps> = ({ user, onLogout }) => {
  const navigate = useNavigate();

  const handleLogout = () => {
    setAuthToken(null);
    onLogout();
    navigate('/login');
  };

  return (
    <div className="min-h-screen bg-velora-cloud flex">
      {/* Sidebar Midnight Navy (#142B4A) */}
      <aside className="w-[270px] shrink-0 bg-velora-navy text-white flex flex-col sticky top-0 h-screen">
        <div className="px-5 py-5 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-[10px] bg-white keep-light p-1 flex items-center justify-center shrink-0">
              <img src="/velora-mark.png" alt="Logo VELORA" className="h-full w-full object-contain" />
            </div>
            <div>
              <span className="font-display text-lg font-extrabold tracking-tight block leading-none">
                VELORA <span className="text-velora-teal">GOV</span>
              </span>
              <span className="text-[10px] uppercase tracking-wider text-white/60 font-semibold">
                Command Center Pemda
              </span>
            </div>
          </div>
          <p className="text-xs font-semibold text-white/85 mt-3 truncate">{user.regionName}</p>
        </div>

        <nav className="flex-1 p-3 space-y-1.5 overflow-y-auto">
          {NAV_ITEMS.map(({ to, label, sub, Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3.5 py-3 rounded-[10px] transition-all ${
                  isActive
                    ? 'bg-velora-teal text-velora-navy font-bold shadow-sm'
                    : 'text-white/80 hover:bg-white/10 hover:text-white'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <Icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-velora-navy' : 'text-velora-teal'}`} />
                  <div className="min-w-0">
                    <p className="text-xs font-bold leading-tight truncate">{label}</p>
                    <p
                      className={`text-[10px] truncate ${
                        isActive ? 'text-velora-navy/75' : 'text-white/50'
                      }`}
                    >
                      {sub}
                    </p>
                  </div>
                </>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-2.5">
          <div className="text-xs">
            <p className="font-bold text-white truncate">{user.name}</p>
            <p className="text-[11px] text-velora-teal uppercase font-semibold">{user.role}</p>
          </div>
          <GovThemeToggle variant="sidebar" />
          <button
            type="button"
            onClick={handleLogout}
            className="w-full py-2 px-3 rounded-[8px] bg-white/10 hover:bg-rose-600/80 text-xs font-semibold text-white inline-flex items-center justify-center gap-2 transition-colors"
          >
            <LogOut className="h-3.5 w-3.5" />
            Keluar
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 min-w-0 p-6 max-w-7xl mx-auto w-full">
        <Outlet />
      </main>
    </div>
  );
};
