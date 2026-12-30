import { invoke } from '@tauri-apps/api/core';
import type {
  CashflowReportDto,
  DebtReceivableDto,
  GranularPermissionsDto,
  IngredientDto,
  OutletProDto,
  ProductRecipeDto,
  ProfitLossReportDto,
  PurchaseOrderDto,
  SaveRecipeItemInput,
  StaffPerformanceDto,
  StaffProDto,
  StockOpnameResultDto,
  SupplierDto,
  UpsertIngredientPayload,
  UpsertOutletPayload,
} from '@/types/ownerPro';

export async function ipcListOutlets(): Promise<OutletProDto[]> {
  return invoke<OutletProDto[]>('list_outlets');
}

export async function ipcUpsertOutlet(payload: UpsertOutletPayload): Promise<OutletProDto> {
  return invoke<OutletProDto>('upsert_outlet', { payload });
}

export async function ipcToggleOutletActive(id: string): Promise<boolean> {
  return invoke<boolean>('toggle_outlet_active', { id });
}

export async function ipcListIngredients(outletId?: string): Promise<IngredientDto[]> {
  return invoke<IngredientDto[]>('list_ingredients', { outletId: outletId ?? null });
}

export async function ipcUpsertIngredient(
  payload: UpsertIngredientPayload
): Promise<IngredientDto> {
  return invoke<IngredientDto>('upsert_ingredient', { payload });
}

export async function ipcGetProductRecipe(productId: string): Promise<ProductRecipeDto> {
  return invoke<ProductRecipeDto>('get_product_recipe', { productId });
}

export async function ipcSaveProductRecipe(
  productId: string,
  items: SaveRecipeItemInput[]
): Promise<ProductRecipeDto> {
  return invoke<ProductRecipeDto>('save_product_recipe', { productId, items });
}

export async function ipcRecordStockOpname(payload: {
  outletId?: string;
  itemType: 'ingredient' | 'product';
  itemId: string;
  actualStock: number;
  note: string;
  createdBy?: string;
}): Promise<StockOpnameResultDto> {
  return invoke<StockOpnameResultDto>('record_stock_opname', { payload });
}

export async function ipcListSuppliers(): Promise<SupplierDto[]> {
  return invoke<SupplierDto[]>('list_suppliers');
}

export async function ipcUpsertSupplier(payload: {
  id?: string;
  name: string;
  phone: string;
  address: string;
}): Promise<SupplierDto> {
  return invoke<SupplierDto>('upsert_supplier', { payload });
}

export async function ipcListPurchaseOrders(params?: {
  outletId?: string;
  status?: string;
}): Promise<PurchaseOrderDto[]> {
  return invoke<PurchaseOrderDto[]>('list_purchase_orders', {
    outletId: params?.outletId ?? null,
    status: params?.status ?? null,
  });
}

export async function ipcCreatePurchaseOrder(payload: {
  outletId?: string;
  supplierId: string;
  status?: 'draft' | 'ordered';
  items: Array<{
    itemType: 'ingredient' | 'product';
    itemId: string;
    itemName: string;
    qty: number;
    unitCost: number;
  }>;
}): Promise<PurchaseOrderDto> {
  return invoke<PurchaseOrderDto>('create_purchase_order', { payload });
}

export async function ipcReceivePurchaseOrder(params: {
  poId: string;
  paymentType: 'cash' | 'credit';
  dueDate?: string;
  userId?: string;
}): Promise<string> {
  return invoke<string>('receive_purchase_order', {
    poId: params.poId,
    paymentType: params.paymentType,
    dueDate: params.dueDate ?? null,
    userId: params.userId ?? null,
  });
}

export async function ipcGetProfitLossReport(params: {
  outletId?: string | null;
  dateFrom?: string;
  dateTo?: string;
}): Promise<ProfitLossReportDto> {
  return invoke<ProfitLossReportDto>('get_profit_loss_report', {
    outletId: params.outletId ?? null,
    dateFrom: params.dateFrom ?? null,
    dateTo: params.dateTo ?? null,
  });
}

export async function ipcGetCashflowReport(params: {
  outletId?: string | null;
  dateFrom?: string;
  dateTo?: string;
}): Promise<CashflowReportDto> {
  return invoke<CashflowReportDto>('get_cashflow_report', {
    outletId: params.outletId ?? null,
    dateFrom: params.dateFrom ?? null,
    dateTo: params.dateTo ?? null,
  });
}

export async function ipcExportProFinancialCsv(params: {
  reportType: 'pnl' | 'cashflow';
  outletId?: string | null;
  dateFrom?: string;
  dateTo?: string;
}): Promise<string> {
  return invoke<string>('export_pro_financial_csv', {
    reportType: params.reportType,
    outletId: params.outletId ?? null,
    dateFrom: params.dateFrom ?? null,
    dateTo: params.dateTo ?? null,
  });
}

export async function ipcListDebtsReceivables(params?: {
  outletId?: string | null;
  debtType?: string;
  status?: string;
}): Promise<DebtReceivableDto[]> {
  return invoke<DebtReceivableDto[]>('list_debts_receivables', {
    outletId: params?.outletId ?? null,
    debtType: params?.debtType ?? null,
    status: params?.status ?? null,
  });
}

export async function ipcCreateDebtReceivable(payload: {
  outletId?: string;
  type: 'payable' | 'receivable';
  partyName: string;
  amount: number;
  dueDate?: string;
}): Promise<string> {
  return invoke<string>('create_debt_receivable', { payload });
}

export async function ipcRecordDebtPayment(params: {
  debtId: string;
  amount: number;
  paymentMethod: string;
  note: string;
  userId?: string;
}): Promise<string> {
  return invoke<string>('record_debt_payment', {
    debtId: params.debtId,
    amount: params.amount,
    paymentMethod: params.paymentMethod,
    note: params.note,
    userId: params.userId ?? null,
  });
}

export async function ipcListStaffPro(outletId?: string | null): Promise<StaffProDto[]> {
  return invoke<StaffProDto[]>('list_staff_pro', { outletId: outletId ?? null });
}

export async function ipcUpsertStaffPro(payload: {
  id?: string;
  outletId: string;
  name: string;
  pin?: string;
  isActive: boolean;
  permissions: GranularPermissionsDto;
}): Promise<StaffProDto> {
  return invoke<StaffProDto>('upsert_staff_pro', { payload });
}

export async function ipcGetStaffPerformance(params: {
  outletId?: string | null;
  dateFrom?: string;
  dateTo?: string;
}): Promise<StaffPerformanceDto[]> {
  return invoke<StaffPerformanceDto[]>('get_staff_performance', {
    outletId: params.outletId ?? null,
    dateFrom: params.dateFrom ?? null,
    dateTo: params.dateTo ?? null,
  });
}
