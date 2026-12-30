export type PbjtFilingStatus = 'draft' | 'reported' | 'paid';

export interface PbjtFilingDto {
  id: string;
  outletId: string;
  outletName: string;
  periodMonth: string;
  totalTaxableSales: number;
  pbjtRate: number;
  pbjtDue: number;
  billingCode: string;
  status: PbjtFilingStatus | string;
  paidAt: string | null;
  note: string;
  updatedAt: string;
}

export interface TaxWalletSummaryDto {
  outletLabel: string;
  periodMonth: string;
  npwpd: string;
  pbjtSector: string;
  pbjtRate: number;
  pbjtMode: string;
  totalTaxableSales: number;
  pbjtDue: number;
  transactionCount: number;
  activeTaxWalletBalance: number;
  currentFiling: PbjtFilingDto | null;
}

export interface GovSyncStatusDto {
  govPaired: boolean;
  govServerUrl: string;
  govRegionName: string;
  govLastSyncAt: string;
  npwpd: string;
  pbjtSector: string;
  pendingCount: number;
  syncedCount: number;
  failedCount: number;
}

export interface GovSyncCycleResult {
  syncedCount: number;
  failedCount: number;
  remainingPending: number;
  lastSyncAt: string | null;
  message: string;
}

export interface SyncOutboxLogDto {
  id: string;
  entityType: 'transaction' | 'void_log' | string;
  entityId: string;
  payloadJson: string;
  status: 'pending' | 'synced' | 'failed' | string;
  retryCount: number;
  createdAt: string;
  syncedAt: string | null;
}
