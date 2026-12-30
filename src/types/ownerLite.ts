import type { ReceiptItemDto, ShiftCashMovementDto } from './pos';

export type DateRangePreset = 'today' | 'last7' | 'month';

export interface DailyTrendPointDto {
  date: string;
  label: string;
  netSales: number;
  pbjtAmount: number;
}

export interface TopProductDto {
  productName: string;
  totalQty: number;
  totalRevenue: number;
}

export interface LiteDashboardSummaryDto {
  outletId: string;
  grossSales: number;
  netSales: number;
  pbjtCollected: number;
  transactionCount: number;
  voidCount: number;
  totalCashOut: number;
  estimatedGrossProfit: number;
  lowStockCount: number;
  dailyTrend: DailyTrendPointDto[];
  topProducts: TopProductDto[];
}

export interface CategoryLiteDto {
  id: string;
  outletId: string;
  name: string;
  sortOrder: number;
  productCount: number;
}

export interface ProductLiteDto {
  id: string;
  outletId: string;
  categoryId: string | null;
  categoryName: string;
  sku: string;
  name: string;
  price: number;
  costPrice: number;
  stock: number;
  isActive: boolean;
  isLowStock: boolean;
  updatedAt: string;
}

export interface UpsertProductPayload {
  id?: string;
  outletId?: string;
  categoryId?: string | null;
  sku: string;
  name: string;
  price: number;
  costPrice: number;
  stock: number;
  isActive: boolean;
}

export interface CashbookItemDto {
  id: string;
  source: 'pos' | 'manual' | string;
  entryType: 'in' | 'out' | string;
  category: string;
  amount: number;
  note: string;
  refTransactionId: string | null;
  isDeletable: boolean;
  createdAt: string;
}

export interface CashbookListDto {
  entries: CashbookItemDto[];
  totalIn: number;
  totalOut: number;
  netBalance: number;
}

export interface ShiftHistoryDto {
  id: string;
  outletId: string;
  cashierId: string;
  cashierName: string;
  openedAt: string;
  closedAt: string | null;
  openingCash: number;
  expectedCash: number;
  actualCash: number | null;
  variance: number | null;
  status: 'open' | 'closed' | string;
  cashMovements: ShiftCashMovementDto[];
}

export interface SaleHistoryItemDto {
  id: string;
  outletId: string;
  outletName: string;
  shiftId: string | null;
  cashierId: string;
  cashierName: string;
  receiptNo: string;
  subtotal: number;
  discountAmount: number;
  pbjtAmount: number;
  totalAmount: number;
  paymentMethod: string;
  status: string;
  createdAt: string;
  items: ReceiptItemDto[];
}

export interface CashierAccountLiteDto {
  id: string;
  outletId: string;
  name: string;
  role: 'owner' | 'cashier' | string;
  isActive: boolean;
  maxDiscountPercent: number;
  createdAt: string;
}

export interface UpsertCashierLitePayload {
  id?: string;
  outletId?: string;
  name: string;
  pin?: string;
  isActive: boolean;
  maxDiscountPercent: number;
}
