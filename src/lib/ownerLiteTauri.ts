import { invoke } from '@tauri-apps/api/core';
import type {
  CashbookItemDto,
  CashbookListDto,
  CashierAccountLiteDto,
  CategoryLiteDto,
  DateRangePreset,
  LiteDashboardSummaryDto,
  ProductLiteDto,
  SaleHistoryItemDto,
  ShiftHistoryDto,
  UpsertCashierLitePayload,
  UpsertProductPayload,
} from '@/types/ownerLite';

export function getPresetDateBounds(preset: DateRangePreset): {
  dateFrom: string;
  dateTo: string;
} {
  const now = new Date();
  const toYmd = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  const dateTo = toYmd(now);
  if (preset === 'today') {
    return { dateFrom: dateTo, dateTo };
  }
  if (preset === 'last7') {
    const start = new Date(now);
    start.setDate(start.getDate() - 6);
    return { dateFrom: toYmd(start), dateTo };
  }
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  return { dateFrom: toYmd(monthStart), dateTo };
}

export function triggerCsvDownload(csvContent: string, filename: string): void {
  const blob = new Blob([`\uFEFF${csvContent}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export async function ipcGetLiteDashboardSummary(params: {
  outletId?: string;
  dateFrom?: string;
  dateTo?: string;
}): Promise<LiteDashboardSummaryDto> {
  return invoke<LiteDashboardSummaryDto>('get_lite_dashboard_summary', {
    outletId: params.outletId ?? null,
    dateFrom: params.dateFrom ?? null,
    dateTo: params.dateTo ?? null,
  });
}

export async function ipcListCategories(outletId?: string): Promise<CategoryLiteDto[]> {
  return invoke<CategoryLiteDto[]>('list_categories', { outletId: outletId ?? null });
}

export async function ipcCreateCategory(
  name: string,
  outletId?: string
): Promise<CategoryLiteDto> {
  return invoke<CategoryLiteDto>('create_category', {
    outletId: outletId ?? null,
    name,
  });
}

export async function ipcDeleteCategory(id: string): Promise<void> {
  return invoke<void>('delete_category', { id });
}

export async function ipcListProducts(params?: {
  outletId?: string;
  search?: string;
  categoryId?: string;
}): Promise<ProductLiteDto[]> {
  return invoke<ProductLiteDto[]>('list_products', {
    outletId: params?.outletId ?? null,
    search: params?.search ?? null,
    categoryId: params?.categoryId ?? null,
  });
}

export async function ipcUpsertProduct(payload: UpsertProductPayload): Promise<ProductLiteDto> {
  return invoke<ProductLiteDto>('upsert_product', { payload });
}

export async function ipcAdjustProductStock(params: {
  productId: string;
  delta: number;
  note: string;
  userId?: string;
}): Promise<number> {
  return invoke<number>('adjust_product_stock', {
    productId: params.productId,
    delta: params.delta,
    note: params.note,
    userId: params.userId ?? null,
  });
}

export async function ipcListCashbookEntries(params: {
  outletId?: string;
  dateFrom?: string;
  dateTo?: string;
  entryType?: string;
}): Promise<CashbookListDto> {
  return invoke<CashbookListDto>('list_cashbook_entries', {
    outletId: params.outletId ?? null,
    dateFrom: params.dateFrom ?? null,
    dateTo: params.dateTo ?? null,
    entryType: params.entryType ?? null,
  });
}

export async function ipcCreateCashbookEntry(params: {
  outletId?: string;
  entryType: 'in' | 'out';
  category: string;
  amount: number;
  note: string;
  userId?: string;
}): Promise<CashbookItemDto> {
  return invoke<CashbookItemDto>('create_cashbook_entry', {
    outletId: params.outletId ?? null,
    entryType: params.entryType,
    category: params.category,
    amount: params.amount,
    note: params.note,
    userId: params.userId ?? null,
  });
}

export async function ipcDeleteCashbookEntry(id: string, userId?: string): Promise<void> {
  return invoke<void>('delete_cashbook_entry', {
    id,
    userId: userId ?? null,
  });
}

export async function ipcListShiftsHistory(params: {
  outletId?: string;
  dateFrom?: string;
  dateTo?: string;
}): Promise<ShiftHistoryDto[]> {
  return invoke<ShiftHistoryDto[]>('list_shifts_history', {
    outletId: params.outletId ?? null,
    dateFrom: params.dateFrom ?? null,
    dateTo: params.dateTo ?? null,
  });
}

export async function ipcListSalesHistory(params: {
  outletId?: string;
  dateFrom?: string;
  dateTo?: string;
  paymentMethod?: string;
  status?: string;
}): Promise<SaleHistoryItemDto[]> {
  return invoke<SaleHistoryItemDto[]>('list_sales_history', {
    outletId: params.outletId ?? null,
    dateFrom: params.dateFrom ?? null,
    dateTo: params.dateTo ?? null,
    paymentMethod: params.paymentMethod ?? null,
    status: params.status ?? null,
  });
}

export async function ipcExportLiteReportCsv(params: {
  reportType: 'sales' | 'cashbook';
  outletId?: string;
  dateFrom?: string;
  dateTo?: string;
}): Promise<string> {
  return invoke<string>('export_lite_report_csv', {
    reportType: params.reportType,
    outletId: params.outletId ?? null,
    dateFrom: params.dateFrom ?? null,
    dateTo: params.dateTo ?? null,
  });
}

export async function ipcListCashiersLite(outletId?: string): Promise<CashierAccountLiteDto[]> {
  return invoke<CashierAccountLiteDto[]>('list_cashiers_lite', {
    outletId: outletId ?? null,
  });
}

export async function ipcUpsertCashierLite(
  payload: UpsertCashierLitePayload
): Promise<CashierAccountLiteDto> {
  return invoke<CashierAccountLiteDto>('upsert_cashier_lite', { payload });
}
