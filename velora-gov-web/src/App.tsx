import React, { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { GovLayout } from './components/GovLayout';
import { apiFetch, getAuthToken, setAuthToken, type GovUser } from './lib/api';
import { AuditTrailPage } from './pages/AuditTrailPage';
import { CompliancePage } from './pages/CompliancePage';
import { InsightDashboardPage } from './pages/InsightDashboardPage';
import { LoginPage } from './pages/LoginPage';
import { MerchantsPage } from './pages/MerchantsPage';
import { SettingsPage } from './pages/SettingsPage';

export const App: React.FC = () => {
  const [user, setUser] = useState<GovUser | null>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    const token = getAuthToken();
    if (!token) {
      setChecking(false);
      return;
    }
    apiFetch<GovUser>('/api/v1/auth/me')
      .then(setUser)
      .catch(() => {
        setAuthToken(null);
        setUser(null);
      })
      .finally(() => setChecking(false));
  }, []);

  if (checking) {
    return (
      <div className="min-h-screen bg-velora-navy text-white flex items-center justify-center text-sm font-semibold">
        Memuat VELORA GOV &amp; INSIGHT...
      </div>
    );
  }

  return (
    <BrowserRouter>
      <Routes>
        <Route
          path="/login"
          element={
            user ? <Navigate to="/insight" replace /> : <LoginPage onLoggedIn={setUser} />
          }
        />
        {user ? (
          <Route element={<GovLayout user={user} onLogout={() => setUser(null)} />}>
            <Route path="/" element={<Navigate to="/insight" replace />} />
            <Route path="/insight" element={<InsightDashboardPage />} />
            <Route path="/gov/merchants" element={<MerchantsPage />} />
            <Route path="/gov/compliance" element={<CompliancePage />} />
            <Route path="/gov/settings" element={<SettingsPage user={user} />} />
            <Route path="/gov/audit" element={<AuditTrailPage />} />
            <Route path="*" element={<Navigate to="/insight" replace />} />
          </Route>
        ) : (
          <Route path="*" element={<Navigate to="/login" replace />} />
        )}
      </Routes>
    </BrowserRouter>
  );
};

export default App;
