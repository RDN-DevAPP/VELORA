import type { PosMode } from './app';

export interface UserPermissions {
  can_void?: boolean;
  can_refund?: boolean;
  max_discount_percent?: number;
}

export interface CashierSessionUserDto {
  id: string;
  outletId: string;
  name: string;
  role: 'owner' | 'cashier' | string;
  permissionsJson: string;
}

export interface OwnerVerifyDto {
  verified: boolean;
  ownerId: string;
  ownerName: string;
}

export interface PosCategoryDto {
  id: string;
  name: string;
  sortOrder: number;
}

export interface PosProductDto {
  id: string;
  categoryId: string | null;
  sku: string;
  name: string;
  price: number;
  stock: number;
}

export interface ShiftDto {
  id: string;
  outletId: string;
  cashierId: string;
  openedAt: string;
  closedAt: string | null;
  openingCash: number;
  expectedCash: number;
  actualCash: number | null;
  status: 'open' | 'closed' | string;
}

export interface ShiftCashMovementDto {
  id: string;
  shiftId: string;
  type: 'in' | 'out';
  amount: number;
  note: string;
  createdAt: string;
}

export interface ShiftSummaryDto {
  shift: ShiftDto;
  cashSales: number;
  nonCashSales: number;
  totalTransactions: number;
  totalPbjt: number;
  cashIn: number;
  cashOut: number;
  expectedCash: number;
  movements: ShiftCashMovementDto[];
}

export type QrisMode = 'static' | 'static_to_dynamic' | 'api_dynamic';

export interface QrisConfigDto {
  id: string;
  outletId: string;
  mode: QrisMode;
  rawEmvcoPayload: string;
  merchantName: string;
  apiConfigJson: string;
  updatedAt: string;
}

export interface PosCatalogDto {
  outletId: string;
  outletName: string;
  posMode: PosMode;
  businessName: string;
  pbjtRate: number;
  pbjtMode: 'exclusive' | 'inclusive' | string;
  categories: PosCategoryDto[];
  products: PosProductDto[];
  activeShift: ShiftDto | null;
  qrisConfig: QrisConfigDto | null;
  pendingSyncCount: number;
}

export interface CartItem {
  lineId: string;
  productId: string | null;
  productName: string;
  qty: number;
  unitPrice: number;
  note?: string;
}

export interface CartTotalsDto {
  subtotal: number;
  discountAmount: number;
  netAmount: number;
  pbjtRate: number;
  pbjtMode: string;
  pbjtAmount: number;
  grandTotal: number;
}

export type PaymentMethod = 'cash' | 'qris' | 'transfer' | 'split';

export interface CreateTransactionPayload {
  outletId?: string;
  shiftId?: string;
  cashierId: string;
  items: Array<{
    productId: string | null;
    productName: string;
    qty: number;
    unitPrice: number;
    note?: string;
  }>;
  discountAmount: number;
  paymentMethod: PaymentMethod;
  cashReceived?: number;
  splitCashAmount?: number;
  splitNonCashAmount?: number;
}

export interface ReceiptItemDto {
  id: string;
  productId: string | null;
  productName: string;
  qty: number;
  unitPrice: number;
  subtotal: number;
}

export interface TransactionReceiptDto {
  id: string;
  outletId: string;
  outletName: string;
  businessName: string;
  shiftId: string | null;
  cashierId: string;
  cashierName: string;
  receiptNo: string;
  subtotal: number;
  discountAmount: number;
  pbjtRate: number;
  pbjtMode: string;
  pbjtAmount: number;
  totalAmount: number;
  paymentMethod: PaymentMethod | string;
  status: 'paid' | 'void' | 'refund' | string;
  createdAt: string;
  cashReceived: number | null;
  changeAmount: number | null;
  items: ReceiptItemDto[];
}

export interface HeldOrderDto {
  id: string;
  outletId: string;
  cashierId: string;
  label: string;
  itemsJson: string;
  discountAmount: number;
  createdAt: string;
  updatedAt: string;
}

export interface QrisPaymentStringDto {
  mode: QrisMode | string;
  qrString: string;
  merchantName: string;
  amount: number;
}

export interface SyncQueueResultDto {
  syncedCount: number;
  failedCount: number;
  remainingPending: number;
  revoked: boolean;
  message: string;
}
