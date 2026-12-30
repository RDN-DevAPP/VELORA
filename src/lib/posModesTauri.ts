import { invoke } from '@tauri-apps/api/core';
import type { PosMode } from '@/types/app';
import type { TransactionReceiptDto } from '@/types/pos';

export interface HotelExtraItemDto {
  id: string;
  name: string;
  qty: number;
  unitPrice: number;
}

export interface HotelStayDto {
  id: string;
  outletId: string;
  roomNumber: string;
  guestName: string;
  checkInAt: string;
  checkOutAt: string | null;
  nights: number;
  ratePerNight: number;
  depositAmount: number;
  extras: HotelExtraItemDto[];
  status: 'checked_in' | 'checked_out' | string;
  transactionId: string | null;
}

export interface SectorCartItemDto {
  productName: string;
  qty: number;
  unitPrice: number;
  note?: string | null;
}

export interface HotelCheckoutCartDto {
  stayId: string;
  roomNumber: string;
  guestName: string;
  depositAmount: number;
  items: SectorCartItemDto[];
}

export interface RentalSessionDto {
  id: string;
  outletId: string;
  resourceName: string;
  customerName: string;
  startedAt: string;
  endedAt: string | null;
  hourlyRate: number;
  status: 'active' | 'completed' | string;
  transactionId: string | null;
}

export interface RentalCheckoutCartDto {
  sessionId: string;
  resourceName: string;
  billedHours: number;
  elapsedMinutes: number;
  item: SectorCartItemDto;
}

export interface ParkingTicketDto {
  id: string;
  outletId: string;
  ticketNo: string;
  plateNumber: string;
  vehicleType: 'motor' | 'mobil' | 'bus_truk';
  entryAt: string;
  exitAt: string | null;
  pricingMode: 'flat' | 'hourly';
  rateAmount: number;
  status: 'parked' | 'exited' | string;
  transactionId: string | null;
}

export async function ipcUpdateOutletPosMode(
  posMode: PosMode,
  outletId?: string
): Promise<PosMode> {
  return invoke<PosMode>('update_outlet_pos_mode', { outletId: outletId ?? null, posMode });
}

// Hotel
export async function ipcHotelCheckIn(payload: {
  outletId?: string;
  roomNumber: string;
  guestName: string;
  nights: number;
  ratePerNight: number;
  depositAmount?: number;
}): Promise<HotelStayDto> {
  return invoke<HotelStayDto>('hotel_check_in', { payload });
}

export async function ipcHotelAddExtra(payload: {
  stayId: string;
  name: string;
  qty: number;
  unitPrice: number;
}): Promise<HotelStayDto> {
  return invoke<HotelStayDto>('hotel_add_extra', { payload });
}

export async function ipcHotelListActive(outletId?: string): Promise<HotelStayDto[]> {
  return invoke<HotelStayDto[]>('hotel_list_active', { outletId: outletId ?? null });
}

export async function ipcHotelCheckoutToCart(stayId: string): Promise<HotelCheckoutCartDto> {
  return invoke<HotelCheckoutCartDto>('hotel_checkout_to_cart', { stayId });
}

export async function ipcHotelCompleteCheckout(
  stayId: string,
  transactionId: string
): Promise<void> {
  return invoke<void>('hotel_complete_checkout', { stayId, transactionId });
}

// Entertainment / Rental
export async function ipcRentalStartSession(payload: {
  outletId?: string;
  resourceName: string;
  customerName?: string;
  hourlyRate: number;
}): Promise<RentalSessionDto> {
  return invoke<RentalSessionDto>('rental_start_session', { payload });
}

export async function ipcRentalListActive(outletId?: string): Promise<RentalSessionDto[]> {
  return invoke<RentalSessionDto[]>('rental_list_active', { outletId: outletId ?? null });
}

export async function ipcRentalStopToCart(sessionId: string): Promise<RentalCheckoutCartDto> {
  return invoke<RentalCheckoutCartDto>('rental_stop_to_cart', { sessionId });
}

export async function ipcRentalCompleteCheckout(
  sessionId: string,
  transactionId: string
): Promise<void> {
  return invoke<void>('rental_complete_checkout', { sessionId, transactionId });
}

// Parking
export async function ipcParkingCheckIn(payload: {
  outletId?: string;
  plateNumber: string;
  vehicleType: 'motor' | 'mobil' | 'bus_truk';
  pricingMode?: 'flat' | 'hourly';
  rateAmount?: number;
}): Promise<ParkingTicketDto> {
  return invoke<ParkingTicketDto>('parking_check_in', { payload });
}

export async function ipcParkingListActive(outletId?: string): Promise<ParkingTicketDto[]> {
  return invoke<ParkingTicketDto[]>('parking_list_active', { outletId: outletId ?? null });
}

export async function ipcParkingCheckout(payload: {
  ticketId: string;
  shiftId: string;
  cashierId: string;
  paymentMethod: 'cash' | 'qris' | 'transfer' | 'split';
  cashReceived?: number;
}): Promise<TransactionReceiptDto> {
  return invoke<TransactionReceiptDto>('parking_checkout', { payload });
}
