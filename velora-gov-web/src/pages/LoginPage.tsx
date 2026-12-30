import React, { useState } from 'react';
import { AlertTriangle, Lock, Mail } from 'lucide-react';
import { apiFetch, setAuthToken, type GovUser } from '../lib/api';
import { GovThemeToggle } from '../components/GovThemeToggle';

interface LoginPageProps {
  onLoggedIn: (user: GovUser) => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({ onLoggedIn }) => {
  const [email, setEmail] = useState('admin@pemda.go.id');
  const [password, setPassword] = useState('velora2026');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ token: string; user: GovUser }>('/api/v1/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setAuthToken(res.token);
      onLoggedIn(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-velora-navy flex items-center justify-center p-6 relative">
      <div className="absolute top-5 right-5">
        <GovThemeToggle variant="floating" />
      </div>
      <div className="w-full max-w-md bg-white rounded-[16px] shadow-2xl p-8 space-y-6 border border-velora-border">
        <div className="text-center space-y-2">
          <div className="inline-block rounded-[12px] bg-white keep-light px-4 py-2">
            <img
              src="/velora-logo.png"
              alt="VELORA — Smart Transactions, Smarter Regions."
              className="mx-auto h-24 w-auto object-contain"
            />
          </div>
          <p className="text-xs font-bold uppercase tracking-wider text-velora-blue">
            GOV &amp; INSIGHT — Command Center Pemerintah Daerah
          </p>
        </div>

        {error && (
          <div className="p-3 rounded-[10px] bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-velora-navy mb-1.5">
              Email Operator / Pejabat Pemda
            </label>
            <div className="relative">
              <Mail className="h-4 w-4 text-velora-muted absolute left-3 top-3.5" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="w-full h-11 pl-10 pr-3.5 rounded-[10px] border border-velora-border text-sm focus:outline-none focus:border-velora-blue"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-velora-navy mb-1.5">Password</label>
            <div className="relative">
              <Lock className="h-4 w-4 text-velora-muted absolute left-3 top-3.5" />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="w-full h-11 pl-10 pr-3.5 rounded-[10px] border border-velora-border text-sm focus:outline-none focus:border-velora-blue"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full h-11 rounded-[10px] bg-velora-teal hover:bg-[#0FA388] text-white font-bold text-sm transition-colors disabled:opacity-50"
          >
            {loading ? 'Memverifikasi...' : 'Masuk Command Center'}
          </button>
        </form>

        <p className="text-[11px] text-center text-velora-muted">
          Akun Demo Default: <code>admin@pemda.go.id</code> / <code>velora2026</code>
        </p>
      </div>
    </div>
  );
};
