import { invoke } from '@tauri-apps/api/core';
import type {
  CartTotalsDto,
  CashierSessionUserDto,
  CreateTransactionPayload,
  HeldOrderDto,
  OwnerVerifyDto,
  PosCatalogDto,
  QrisConfigDto,
  QrisMode,
  QrisPaymentStringDto,
  ShiftDto,
  ShiftSummaryDto,
  SyncQueueResultDto,
  TransactionReceiptDto,
} from '@/types/pos';

export async function ipcLoginCashierPin(pin: string): Promise<CashierSessionUserDto> {
  return invoke<CashierSessionUserDto>('login_cashier_pin', { pin });
}

export async function ipcVerifyOwnerPin(pin: string): Promise<OwnerVerifyDto> {
  return invoke<OwnerVerifyDto>('verify_owner_pin', { pin });
}

export async function ipcGetPosCatalog(outletId?: string): Promise<PosCatalogDto> {
  return invoke<PosCatalogDto>('get_pos_catalog', { outletId: outletId ?? null });
}

export async function ipcSeedDemoPosProducts(): Promise<PosCatalogDto> {
  return invoke<PosCatalogDto>('seed_demo_pos_products');
}

export async function ipcOpenShift(cashierId: string, openingCash: number): Promise<ShiftDto> {
  return invoke<ShiftDto>('open_shift', { cashierId, openingCash });
}

export async function ipcRecordShiftCash(
  shiftId: string,
  movementType: 'in' | 'out',
  amount: number,
  note: string
): Promise<ShiftSummaryDto> {
  return invoke<ShiftSummaryDto>('record_shift_cash', {
    shiftId,
    movementType,
    amount,
    note,
  });
}

export async function ipcGetShiftSummary(shiftId: string): Promise<ShiftSummaryDto> {
  return invoke<ShiftSummaryDto>('get_shift_summary', { shiftId });
}

export async function ipcCloseShift(
  shiftId: string,
  actualCash: number
): Promise<ShiftSummaryDto> {
  return invoke<ShiftSummaryDto>('close_shift', { shiftId, actualCash });
}

export async function ipcCalculateCartTotals(
  items: CreateTransactionPayload['items'],
  discountAmount: number
): Promise<CartTotalsDto> {
  return invoke<CartTotalsDto>('calculate_cart_totals', { items, discountAmount });
}

export async function ipcCreateTransaction(
  payload: CreateTransactionPayload
): Promise<TransactionReceiptDto> {
  return invoke<TransactionReceiptDto>('create_transaction', { payload });
}

export async function ipcListTodayTransactions(
  shiftId?: string
): Promise<TransactionReceiptDto[]> {
  return invoke<TransactionReceiptDto[]>('list_today_transactions', {
    shiftId: shiftId ?? null,
  });
}

export async function ipcVoidOrRefundTransaction(params: {
  transactionId: string;
  action: 'void' | 'refund';
  reason: string;
  ownerPin: string;
}): Promise<string> {
  return invoke<string>('void_or_refund_transaction', {
    transactionId: params.transactionId,
    action: params.action,
    reason: params.reason,
    ownerPin: params.ownerPin,
  });
}

export async function ipcSaveHeldOrder(payload: {
  id?: string;
  outletId?: string;
  cashierId: string;
  label: string;
  itemsJson: string;
  discountAmount: number;
}): Promise<HeldOrderDto> {
  return invoke<HeldOrderDto>('save_held_order', { payload });
}

export async function ipcListHeldOrders(outletId?: string): Promise<HeldOrderDto[]> {
  return invoke<HeldOrderDto[]>('list_held_orders', { outletId: outletId ?? null });
}

export async function ipcDeleteHeldOrder(orderId: string): Promise<void> {
  return invoke<void>('delete_held_order', { orderId });
}

export async function ipcGetQrisConfig(outletId?: string): Promise<QrisConfigDto | null> {
  return invoke<QrisConfigDto | null>('get_qris_config', { outletId: outletId ?? null });
}

export async function ipcSaveQrisConfig(params: {
  mode: QrisMode;
  rawPayload: string;
  apiConfigJson: string;
  ownerPin: string;
}): Promise<QrisConfigDto> {
  return invoke<QrisConfigDto>('save_qris_config', {
    mode: params.mode,
    rawPayload: params.rawPayload,
    apiConfigJson: params.apiConfigJson,
    ownerPin: params.ownerPin,
  });
}

export async function ipcBuildQrisPaymentString(
  amount: number,
  outletId?: string
): Promise<QrisPaymentStringDto> {
  return invoke<QrisPaymentStringDto>('build_qris_payment_string', {
    outletId: outletId ?? null,
    amount: Math.round(amount),
  });
}

export async function ipcSyncPendingQueueToHub(): Promise<SyncQueueResultDto> {
  return invoke<SyncQueueResultDto>('sync_pending_queue_to_hub');
}
