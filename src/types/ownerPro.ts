import type { PosMode } from './app';

export interface OutletProDto {
  id: string;
  name: string;
  address: string;
  phone: string;
  posMode: PosMode;
  isActive: boolean;
  activeDevicesCount: number;
  createdAt: string;
}

export interface UpsertOutletPayload {
  id?: string;
  name: string;
  address: string;
  phone: string;
  posMode?: PosMode;
  isActive?: boolean;
}

export interface IngredientDto {
  id: string;
  outletId: string;
  name: string;
  unit: string;
  stock: number;
  costPerUnit: number;
}

export interface UpsertIngredientPayload {
  id?: string;
  outletId?: string;
  name: string;
  unit: string;
  stock: number;
  costPerUnit: number;
}

export interface RecipeItemDto {
  id: string;
  productId: string;
  ingredientId: string;
  ingredientName: string;
  unit: string;
  qtyUsed: number;
  costPerUnit: number;
  lineCost: number;
}

export interface ProductRecipeDto {
  productId: string;
  productName: string;
  sellingPrice: number;
  computedHpp: number;
  marginAmount: number;
  marginPercent: number;
  items: RecipeItemDto[];
}

export interface SaveRecipeItemInput {
  ingredientId: string;
  qtyUsed: number;
}

export interface StockOpnameResultDto {
  id: string;
  systemStock: number;
  actualStock: number;
  variance: number;
}

export interface SupplierDto {
  id: string;
  name: string;
  phone: string;
  address: string;
}

export interface PurchaseOrderItemDto {
  id: string;
  poId: string;
  itemType: 'ingredient' | 'product' | string;
  itemId: string;
  itemName: string;
  qty: number;
  unitCost: number;
  subtotal: number;
}

export interface PurchaseOrderDto {
  id: string;
  outletId: string;
  outletName: string;
  supplierId: string;
  supplierName: string;
  totalAmount: number;
  status: 'draft' | 'ordered' | 'received' | string;
  createdAt: string;
  items: PurchaseOrderItemDto[];
}

export interface OpexCategoryDto {
  category: string;
  amount: number;
}

export interface ProfitLossReportDto {
  outletLabel: string;
  dateFrom: string;
  dateTo: string;
  netRevenue: number;
  pbjtCollected: number;
  cogs: number;
  grossProfit: number;
  totalOpex: number;
  opexBreakdown: OpexCategoryDto[];
  netProfit: number;
  netProfitMarginPercent: number;
}

export interface CashflowLineDto {
  label: string;
  amount: number;
}

export interface CashflowReportDto {
  outletLabel: string;
  dateFrom: string;
  dateTo: string;
  totalIn: number;
  totalOut: number;
  netCashflow: number;
  inflows: CashflowLineDto[];
  outflows: CashflowLineDto[];
}

export interface DebtPaymentDto {
  id: string;
  debtId: string;
  amount: number;
  paymentMethod: string;
  note: string;
  paidAt: string;
}

export interface DebtReceivableDto {
  id: string;
  outletId: string;
  outletName: string;
  type: 'payable' | 'receivable' | string;
  partyName: string;
  amount: number;
  paidAmount: number;
  remainingAmount: number;
  dueDate: string | null;
  status: 'unpaid' | 'paid' | string;
  isOverdue: boolean;
  payments: DebtPaymentDto[];
}

export interface GranularPermissionsDto {
  maxDiscountPercent: number;
  allowVoidWithoutOwnerPin: boolean;
  allowShiftPettyCash: boolean;
  allowReprint: boolean;
}

export interface StaffProDto {
  id: string;
  outletId: string;
  outletName: string;
  name: string;
  role: string;
  isActive: boolean;
  permissions: GranularPermissionsDto;
  createdAt: string;
}

export interface StaffPerformanceDto {
  cashierId: string;
  cashierName: string;
  outletName: string;
  txCount: number;
  totalNetSales: number;
  voidCount: number;
}
