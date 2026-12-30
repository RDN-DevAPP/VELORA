import { invoke } from '@tauri-apps/api/core';
import type {
  GovSyncCycleResult,
  GovSyncStatusDto,
  PbjtFilingDto,
  PbjtFilingStatus,
  SyncOutboxLogDto,
  TaxWalletSummaryDto,
} from '@/types/taxSync';

export async function ipcGetTaxWalletSummary(params: {
  outletId?: string | null;
  periodMonth?: string;
}): Promise<TaxWalletSummaryDto> {
  return invoke<TaxWalletSummaryDto>('get_tax_wallet_summary', {
    outletId: params.outletId ?? null,
    periodMonth: params.periodMonth ?? null,
  });
}

export async function ipcListPbjtFilings(outletId?: string | null): Promise<PbjtFilingDto[]> {
  return invoke<PbjtFilingDto[]>('list_pbjt_filings', { outletId: outletId ?? null });
}

export async function ipcUpsertPbjtFiling(payload: {
  outletId?: string;
  periodMonth: string;
  billingCode: string;
  status: PbjtFilingStatus;
  paidAt?: string;
  note?: string;
  recordCashbook?: boolean;
}): Promise<PbjtFilingDto> {
  return invoke<PbjtFilingDto>('upsert_pbjt_filing', { payload });
}

export async function ipcExportPbjtReportCsv(params: {
  outletId?: string | null;
  periodMonth: string;
}): Promise<string> {
  return invoke<string>('export_pbjt_report_csv', {
    outletId: params.outletId ?? null,
    periodMonth: params.periodMonth,
  });
}

export async function ipcGetGovSyncStatus(): Promise<GovSyncStatusDto> {
  return invoke<GovSyncStatusDto>('get_gov_sync_status');
}

export async function ipcPairWithGovServer(params: {
  serverUrl: string;
  apiToken: string;
  npwpd: string;
  pbjtSector: string;
}): Promise<GovSyncStatusDto> {
  return invoke<GovSyncStatusDto>('pair_with_gov_server', {
    serverUrl: params.serverUrl,
    apiToken: params.apiToken,
    npwpd: params.npwpd,
    pbjtSector: params.pbjtSector,
  });
}

export async function ipcUnpairGovServer(ownerPin: string): Promise<GovSyncStatusDto> {
  return invoke<GovSyncStatusDto>('unpair_gov_server', { ownerPin });
}

export async function ipcTriggerManualGovSync(): Promise<GovSyncCycleResult> {
  return invoke<GovSyncCycleResult>('trigger_manual_gov_sync');
}

export async function ipcListSyncOutboxLogs(params?: {
  status?: string;
  limit?: number;
}): Promise<SyncOutboxLogDto[]> {
  return invoke<SyncOutboxLogDto[]>('list_sync_outbox_logs', {
    status: params?.status ?? null,
    limit: params?.limit ?? 50,
  });
}
