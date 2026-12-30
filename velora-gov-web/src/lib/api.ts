export const API_BASE =
  (import.meta.env.VITE_GOV_API_BASE as string | undefined)?.replace(/\/$/, '') ||
  'http://localhost:8080';

const TOKEN_KEY = 'velora_gov_jwt_v1';

export function getAuthToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setAuthToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export function formatIDR(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}

export interface GovUser {
  id: string;
  regionId: string;
  regionName: string;
  name: string;
  email: string;
  role: 'super_admin' | 'pimpinan' | 'analis' | 'auditor' | string;
}

export interface InsightOverview {
  totalPbjtRealization: number;
  totalTaxableRevenue: number;
  totalTransactions: number;
  targetPadYearly: number;
  padAchievementPercent: number;
  activeMerchantsCount: number;
  onlineMerchantsCount: number;
  idleMerchantsCount: number;
  unresolvedAlertsCount: number;
}

export interface TrendPoint {
  date: string;
  pbjtAmount: number;
  taxableRevenue: number;
  txCount: number;
}

export interface ContributionRow {
  name: string;
  pbjtAmount: number;
  taxableRevenue: number;
  txCount: number;
}

export interface SectorDistrictInsight {
  bySector: ContributionRow[];
  byDistrict: ContributionRow[];
}

export interface MerchantItem {
  id: string;
  npwpd: string;
  businessName: string;
  ownerName: string;
  pbjtSector: string;
  district: string;
  address: string;
  status: 'active' | 'suspended' | string;
  lastSyncAt: string | null;
  syncHealth: 'online' | 'idle' | 'offline' | string;
  monthPbjt: number;
  monthTxCount: number;
}

export interface CreateMerchantResponse {
  id: string;
  npwpd: string;
  businessName: string;
  pbjtSector: string;
  apiToken: string;
  serverUrl: string;
}

export interface ComplianceAlert {
  id: string;
  merchantId: string;
  merchantName: string;
  npwpd: string;
  alertType: string;
  severity: 'medium' | 'high' | string;
  message: string;
  isResolved: boolean;
  createdAt: string;
}

export interface PbjtSector {
  id: string;
  name: string;
  defaultRate: number;
  updatedAt: string;
}

export interface SectorsConfig {
  regionName: string;
  targetPadYearly: number;
  sectors: PbjtSector[];
}

export interface AuditLogItem {
  id: string;
  actorName: string;
  actorRole: string;
  action: string;
  targetEntity: string;
  detailsJson: Record<string, unknown>;
  createdAt: string;
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getAuthToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init?.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const resp = await fetch(`${API_BASE}${path}`, { ...init, headers });
  if (!resp.ok) {
    const errBody = await resp.json().catch(() => ({}));
    const msg =
      (errBody as { message?: string; error?: string }).message ||
      (errBody as { error?: string }).error ||
      `HTTP ${resp.status}`;
    throw new Error(msg);
  }
  return resp.json() as Promise<T>;
}

export async function downloadInsightCsv(queryString: string): Promise<void> {
  const token = getAuthToken();
  const resp = await fetch(`${API_BASE}/api/v1/insight/export.csv?${queryString}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!resp.ok) {
    throw new Error(`Gagal mengunduh CSV (HTTP ${resp.status})`);
  }
  const blob = await resp.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `velora-insight-pbjt-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
