import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Barcode,
  Bookmark,
  Clock,
  History,
  LogOut,
  Minus,
  PauseCircle,
  Plus,
  Printer,
  QrCode,
  Search,
  ShoppingBag,
  Sparkles,
  Split,
  StickyNote,
  Trash2,
  UploadCloud,
  Wallet,
} from 'lucide-react';
import { VeloraLogo } from '@/components/brand/VeloraLogo';
import { getPosModeMeta } from '@/components/pos/PosModeSelector';
import { Badge, Button, Card, Input, Modal, ThemeToggle } from '@/components/ui';
import { formatIDR, formatPercent } from '@/lib/format';
import { ProductIconBadge, resolveProductIconStyle } from '@/lib/productIcon';
import {
  ipcHotelCompleteCheckout,
  ipcRentalCompleteCheckout,
  type HotelCheckoutCartDto,
  type RentalCheckoutCartDto,
} from '@/lib/posModesTauri';
import { PosModeRouter } from '@/pages/pos/PosModeRouter';
import {
  ipcCalculateCartTotals,
  ipcCreateTransaction,
  ipcDeleteHeldOrder,
  ipcGetPosCatalog,
  ipcListHeldOrders,
  ipcSaveHeldOrder,
  ipcSeedDemoPosProducts,
  ipcSyncPendingQueueToHub,
} from '@/lib/posTauri';
import { ipcCheckHubConnection } from '@/lib/tauri';
import { useAppStore } from '@/store/useAppStore';
import type {
  CartItem,
  CartTotalsDto,
  CashierSessionUserDto,
  HeldOrderDto,
  PaymentMethod,
  PosCatalogDto,
  PosProductDto,
  ShiftDto,
  TransactionReceiptDto,
  UserPermissions,
} from '@/types/pos';
import { PaymentModal } from './components/PaymentModal';
import { PinLoginScreen } from './components/PinLoginScreen';
import { QrisSettingsView } from './components/QrisSettingsView';
import { ReceiptModal } from './components/ReceiptModal';
import { CloseShiftModal, OpenShiftModal } from './components/ShiftModals';
import { TransactionHistoryView } from './components/TransactionHistoryView';

type PosTab = 'checkout' | 'history' | 'qris';

interface PosAppProps {
  onBackToOwner?: () => void;
}

export const PosApp: React.FC<PosAppProps> = ({ onBackToOwner }) => {
  const { appState } = useAppStore();
  const isCashierClient = appState?.deviceRole === 'cashier_client';

  // Session & Catalog
  const [catalog, setCatalog] = useState<PosCatalogDto | null>(null);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [cashier, setCashier] = useState<CashierSessionUserDto | null>(null);
  const [activeShift, setActiveShift] = useState<ShiftDto | null>(null);
  const [activeTab, setActiveTab] = useState<PosTab>('checkout');

  // Hub Connection & Sync
  const [hubOnline, setHubOnline] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Checkout Filter & Cart
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [barcodeInput, setBarcodeInput] = useState('');
  const [showBarcodeModal, setShowBarcodeModal] = useState(false);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [discountAmount, setDiscountAmount] = useState<number>(0);
  const [totals, setTotals] = useState<CartTotalsDto | null>(null);
  const [noteModalItem, setNoteModalItem] = useState<CartItem | null>(null);
  const [noteDraft, setNoteDraft] = useState('');

  // Hold / Open Bill
  const [heldOrders, setHeldOrders] = useState<HeldOrderDto[]>([]);
  const [activeHeldOrderId, setActiveHeldOrderId] = useState<string | null>(null);
  const [holdModalOpen, setHoldModalOpen] = useState(false);
  const [holdLabel, setHoldLabel] = useState('');
  const [openBillsModalOpen, setOpenBillsModalOpen] = useState(false);

  // Split Bill (memecah item keranjang ke tagihan terpisah)
  const [splitBillModalOpen, setSplitBillModalOpen] = useState(false);
  const [splitSelectedIds, setSplitSelectedIds] = useState<string[]>([]);
  const [remainingAfterSplit, setRemainingAfterSplit] = useState<CartItem[] | null>(null);

  // Payment, Receipt & Shift Modals
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [creatingTx, setCreatingTx] = useState(false);
  const [receiptModal, setReceiptModal] = useState<{
    receipt: TransactionReceiptDto;
    isReprint: boolean;
  } | null>(null);
  const [closeShiftOpen, setCloseShiftOpen] = useState(false);

  // State operasional khusus sektor (Hotel / Entertainment)
  const [pendingHotelStayId, setPendingHotelStayId] = useState<string | null>(null);
  const [pendingRentalSessionId, setPendingRentalSessionId] = useState<string | null>(null);
  const [sectorRefreshSignal, setSectorRefreshSignal] = useState(0);
  const [kitchenModalOpen, setKitchenModalOpen] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 3500);
  }, []);

  const refreshCatalog = useCallback(async () => {
    try {
      const data = await ipcGetPosCatalog();
      setCatalog(data);
      setActiveShift(data.activeShift);
      const held = await ipcListHeldOrders(data.outletId).catch(() => []);
      setHeldOrders(held);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingCatalog(false);
    }
  }, [showToast]);

  const checkHubAndSync = useCallback(async (doSync = false) => {
    if (!isCashierClient) return;
    setSyncing(true);
    try {
      const conn = await ipcCheckHubConnection();
      setHubOnline(conn.online);
      if (doSync && conn.online) {
        const res = await ipcSyncPendingQueueToHub();
        showToast(res.message);
        await refreshCatalog();
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err));
    } finally {
      setSyncing(false);
    }
  }, [isCashierClient, refreshCatalog, showToast]);

  useEffect(() => {
    void refreshCatalog();
    if (isCashierClient) {
      void checkHubAndSync(false);
    }
  }, [refreshCatalog, checkHubAndSync, isCashierClient]);

  // Permissions kasir (termasuk batas diskon maksimal)
  const permissions: UserPermissions = useMemo(() => {
    if (!cashier) return {};
    try {
      return JSON.parse(cashier.permissionsJson) as UserPermissions;
    } catch {
      return {};
    }
  }, [cashier]);

  const maxDiscountPercent = permissions.max_discount_percent ?? (cashier?.role === 'owner' ? 100 : 10);

  // Kalkulasi Subtotal, Diskon, PBJT & Grand Total via Rust IPC
  useEffect(() => {
    if (cart.length === 0) {
      setTotals({
        subtotal: 0,
        discountAmount: 0,
        netAmount: 0,
        pbjtRate: catalog?.pbjtRate ?? 10,
        pbjtMode: catalog?.pbjtMode ?? 'inclusive',
        pbjtAmount: 0,
        grandTotal: 0,
      });
      return;
    }

    const payloadItems = cart.map((c) => ({
      productId: c.productId,
      productName: c.productName,
      qty: c.qty,
      unitPrice: c.unitPrice,
      note: c.note,
    }));

    ipcCalculateCartTotals(payloadItems, discountAmount)
      .then((res) => setTotals(res))
      .catch(() => {});
  }, [cart, discountAmount, catalog?.pbjtRate, catalog?.pbjtMode]);

  const filteredProducts = useMemo(() => {
    const list = catalog?.products ?? [];
    const q = searchQuery.trim().toLowerCase();
    return list.filter((p) => {
      const matchCat = selectedCategoryId === 'all' || p.categoryId === selectedCategoryId;
      const matchQuery =
        !q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q);
      return matchCat && matchQuery;
    });
  }, [catalog?.products, selectedCategoryId, searchQuery]);

  const addProductToCart = (product: PosProductDto) => {
    setCart((prev) => {
      const existing = prev.find((i) => i.productId === product.id && !i.note);
      if (existing) {
        return prev.map((i) =>
          i.lineId === existing.lineId ? { ...i, qty: i.qty + 1 } : i
        );
      }
      return [
        ...prev,
        {
          lineId: `${product.id}-${Date.now()}-${Math.random()}`,
          productId: product.id,
          productName: product.name,
          qty: 1,
          unitPrice: product.price,
        },
      ];
    });
  };

  const updateCartQty = (lineId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) => (item.lineId === lineId ? { ...item, qty: item.qty + delta } : item))
        .filter((item) => item.qty > 0)
    );
  };

  const handleBarcodeLookup = (e: React.FormEvent) => {
    e.preventDefault();
    const code = barcodeInput.trim().toLowerCase();
    if (!code) return;
    const found = (catalog?.products ?? []).find(
      (p) => p.sku.toLowerCase() === code || p.name.toLowerCase() === code
    );
    if (found) {
      addProductToCart(found);
      setBarcodeInput('');
      setShowBarcodeModal(false);
      showToast(`Ditambahkan: ${found.name}`);
    } else {
      showToast(`Produk dengan SKU/Barcode "${barcodeInput}" tidak ditemukan.`);
    }
  };

  const handleDiscountChange = (rawVal: string) => {
    const val = Math.max(0, Number.parseFloat(rawVal || '0') || 0);
    const subtotal = cart.reduce((acc, i) => acc + i.qty * i.unitPrice, 0);
    const maxAllowed = Math.round((subtotal * maxDiscountPercent) / 100);
    if (val > maxAllowed) {
      setDiscountAmount(maxAllowed);
      showToast(`Batas diskon peran Anda maksimal ${maxDiscountPercent}% (${formatIDR(maxAllowed)}).`);
    } else {
      setDiscountAmount(val);
    }
  };

  const handleSaveHoldOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cashier || !catalog || cart.length === 0) return;
    try {
      await ipcSaveHeldOrder({
        id: activeHeldOrderId ?? undefined,
        outletId: catalog.outletId,
        cashierId: cashier.id,
        label: holdLabel.trim() || `Meja ${heldOrders.length + 1}`,
        itemsJson: JSON.stringify(cart),
        discountAmount,
      });
      setCart([]);
      setDiscountAmount(0);
      setActiveHeldOrderId(null);
      setHoldLabel('');
      setHoldModalOpen(false);
      await refreshCatalog();
      showToast('Pesanan disimpan ke Open Bill.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err));
    }
  };

  const handleResumeHeldOrder = (order: HeldOrderDto) => {
    try {
      const parsed = JSON.parse(order.itemsJson) as CartItem[];
      setCart(parsed);
      setDiscountAmount(order.discountAmount);
      setActiveHeldOrderId(order.id);
      setOpenBillsModalOpen(false);
      showToast(`Melanjutkan Open Bill: ${order.label}`);
    } catch {
      showToast('Gagal membaca data Open Bill.');
    }
  };

  const handleDeleteHeldOrder = async (orderId: string) => {
    await ipcDeleteHeldOrder(orderId);
    if (activeHeldOrderId === orderId) setActiveHeldOrderId(null);
    await refreshCatalog();
  };

  const handleApplySplitBill = () => {
    if (splitSelectedIds.length === 0 || splitSelectedIds.length === cart.length) {
      showToast('Pilih sebagian item (minimal 1, tidak semua) untuk dipisahkan ke tagihan terpisah.');
      return;
    }
    const splitBillItems = cart.filter((c) => splitSelectedIds.includes(c.lineId));
    const leftOverItems = cart.filter((c) => !splitSelectedIds.includes(c.lineId));
    setRemainingAfterSplit(leftOverItems);
    setCart(splitBillItems);
    setDiscountAmount(0);
    setSplitBillModalOpen(false);
    setSplitSelectedIds([]);
    setPaymentOpen(true);
  };

  const handleConfirmPayment = async (params: {
    paymentMethod: PaymentMethod;
    cashReceived?: number;
    splitCashAmount?: number;
    splitNonCashAmount?: number;
  }) => {
    if (!cashier || !catalog || cart.length === 0) return;
    setCreatingTx(true);
    try {
      const receipt = await ipcCreateTransaction({
        outletId: catalog.outletId,
        shiftId: activeShift?.id,
        cashierId: cashier.id,
        items: cart.map((c) => ({
          productId: c.productId,
          productName: c.productName,
          qty: c.qty,
          unitPrice: c.unitPrice,
          note: c.note,
        })),
        discountAmount,
        paymentMethod: params.paymentMethod,
        cashReceived: params.cashReceived,
        splitCashAmount: params.splitCashAmount,
        splitNonCashAmount: params.splitNonCashAmount,
      });

      if (activeHeldOrderId && !remainingAfterSplit) {
        await ipcDeleteHeldOrder(activeHeldOrderId).catch(() => {});
        setActiveHeldOrderId(null);
      }

      if (pendingHotelStayId) {
        await ipcHotelCompleteCheckout(pendingHotelStayId, receipt.id).catch(() => {});
        setPendingHotelStayId(null);
        setSectorRefreshSignal((s) => s + 1);
      }

      if (pendingRentalSessionId) {
        await ipcRentalCompleteCheckout(pendingRentalSessionId, receipt.id).catch(() => {});
        setPendingRentalSessionId(null);
        setSectorRefreshSignal((s) => s + 1);
      }

      setPaymentOpen(false);
      setReceiptModal({ receipt, isReprint: false });

      if (remainingAfterSplit) {
        setCart(remainingAfterSplit);
        setRemainingAfterSplit(null);
        setDiscountAmount(0);
        showToast('Tagihan pertama lunas! Sisa item Split Bill siap dibayar.');
      } else {
        setCart([]);
        setDiscountAmount(0);
      }

      await refreshCatalog();
      if (isCashierClient) {
        void checkHubAndSync(true);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err));
    } finally {
      setCreatingTx(false);
    }
  };

  const handleSeedDemoMenu = async () => {
    try {
      const updated = await ipcSeedDemoPosProducts();
      setCatalog(updated);
      showToast('6 produk contoh berhasil dimuat ke katalog lokal.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err));
    }
  };

  if (loadingCatalog) {
    return (
      <div className="min-h-screen bg-velora-navy text-white flex items-center justify-center text-sm">
        Memuat VELORA POS...
      </div>
    );
  }

  // 1. Layar Login PIN Kasir
  if (!cashier) {
    return (
      <PinLoginScreen
        outletName={catalog?.outletName || appState?.outletName || 'Outlet'}
        businessName={catalog?.businessName || appState?.config.businessName || 'VELORA'}
        hubOnline={hubOnline}
        pendingSyncCount={catalog?.pendingSyncCount ?? 0}
        isCashierClient={isCashierClient}
        syncing={syncing}
        onSyncNow={() => void checkHubAndSync(true)}
        onLoggedIn={(u) => setCashier(u)}
        onBackToOwner={onBackToOwner}
      />
    );
  }

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-hidden bg-velora-cloud flex flex-col">
      {/* Mandatory Open Shift Modal */}
      <OpenShiftModal
        open={!activeShift}
        cashierId={cashier.id}
        cashierName={cashier.name}
        onShiftOpened={(shift) => {
          setActiveShift(shift);
          void refreshCatalog();
        }}
        onLogout={() => setCashier(null)}
      />

      {/* Top POS Header */}
      <header className="bg-white text-velora-navy border-b border-velora-border shadow-sm px-3 sm:px-5 py-2.5 sm:py-3 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5 sticky top-0 z-30 safe-pt">
        {/* Baris 1 (Mobile): Kiri = Back + Logo | Kanan Atas = Sync + Theme + Keluar */}
        <div className="flex items-center justify-between gap-2 w-full lg:w-auto min-w-0">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            {onBackToOwner && (
              <button
                type="button"
                onClick={onBackToOwner}
                className="p-2 rounded-xl bg-velora-cloud hover:bg-slate-200/70 text-velora-navy border border-velora-border transition-colors shrink-0"
                title="Kembali ke Owner Dashboard"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            )}
            <VeloraLogo variant="dark" size="sm" />
            <div className="hidden sm:block pl-2.5 border-l border-velora-border min-w-0">
              <p className="text-xs font-bold leading-tight text-velora-navy flex items-center gap-2 truncate">
                <span className="truncate">{catalog?.outletName}</span>
                <span className="px-2 py-0.5 rounded-full bg-velora-teal-soft text-[#0B806B] text-[10px] font-bold shrink-0">
                  {getPosModeMeta(catalog?.posMode).label}
                </span>
              </p>
              <p className="text-[11px] text-velora-muted truncate">
                Kasir: {cashier.name} ({cashier.role.toUpperCase()})
              </p>
            </div>
          </div>

          {/* Kanan Atas (Mobile): Sync + ThemeToggle + Tombol Keluar */}
          <div className="flex lg:hidden items-center gap-1.5 shrink-0">
            {isCashierClient && (
              <button
                type="button"
                onClick={() => void checkHubAndSync(true)}
                className="inline-flex items-center gap-1 px-2 h-9 rounded-xl bg-velora-teal-soft border border-velora-teal/25 text-[#0B806B] text-[11px] font-semibold"
                title="Sinkronisasi antrean ke Owner Hub"
              >
                <UploadCloud className={`h-3.5 w-3.5 text-velora-teal ${syncing ? 'animate-pulse' : ''}`} />
                <span className="tabular-nums-velora">
                  {catalog?.pendingSyncCount ? catalog.pendingSyncCount : hubOnline ? 'OK' : 'Off'}
                </span>
              </button>
            )}
            <ThemeToggle variant="surface" />
            <button
              type="button"
              onClick={() => setCashier(null)}
              className="inline-flex items-center justify-center h-9 w-9 rounded-xl bg-velora-cloud hover:bg-rose-50 hover:text-rose-600 text-velora-slate border border-velora-border transition-colors"
              title="Kunci / Ganti Kasir"
              aria-label="Kunci / Ganti Kasir"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Baris 2 (Mobile) / Tengah-Kanan (Desktop): Tab Kasir/Riwayat/QRIS + Shift rata satu baris */}
        <div className="flex items-center gap-1.5 sm:gap-2 w-full lg:w-auto min-w-0">
          <div className="flex-1 lg:flex-none grid grid-cols-3 lg:flex items-center gap-1 bg-velora-cloud border border-velora-border p-1 rounded-xl min-w-0">
            {(
              [
                { id: 'checkout', label: 'Kasir', Icon: ShoppingBag },
                { id: 'history', label: 'Riwayat', Icon: History },
                { id: 'qris', label: 'QRIS', Icon: QrCode },
              ] as const
            ).map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`h-8 px-2 sm:px-3 rounded-lg text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all min-w-0 ${
                  activeTab === id
                    ? 'bg-white text-velora-navy shadow-sm ring-1 ring-velora-border'
                    : 'text-velora-slate hover:text-velora-navy'
                }`}
              >
                <Icon className={`h-3.5 w-3.5 shrink-0 ${activeTab === id ? 'text-velora-teal' : 'text-velora-muted'}`} />
                <span className="truncate">{label}</span>
              </button>
            ))}
          </div>

          {activeShift && (
            <Button
              variant="outline"
              size="sm"
              className="h-[42px] px-2.5 sm:px-3.5 shrink-0"
              leftIcon={<Wallet className="h-3.5 w-3.5 text-velora-blue" />}
              onClick={() => setCloseShiftOpen(true)}
            >
              Shift
            </Button>
          )}

          {/* Kontrol Kanan Desktop */}
          <div className="hidden lg:flex items-center gap-2 shrink-0">
            {isCashierClient && (
              <button
                type="button"
                onClick={() => void checkHubAndSync(true)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-velora-teal-soft border border-velora-teal/25 hover:bg-velora-teal/15 text-[#0B806B] text-[11px] font-semibold transition-colors"
                title="Sinkronisasi antrean ke Owner Hub"
              >
                <UploadCloud className={`h-3.5 w-3.5 text-velora-teal ${syncing ? 'animate-pulse' : ''}`} />
                <span className="tabular-nums-velora">
                  {catalog?.pendingSyncCount ? `Sync (${catalog.pendingSyncCount})` : hubOnline ? 'Hub OK' : 'Offline'}
                </span>
              </button>
            )}
            <ThemeToggle variant="surface" />
            <button
              type="button"
              onClick={() => setCashier(null)}
              className="inline-flex items-center justify-center h-9 w-9 rounded-xl bg-velora-cloud hover:bg-rose-50 hover:text-rose-600 text-velora-slate border border-velora-border transition-colors"
              title="Kunci / Ganti Kasir"
              aria-label="Kunci / Ganti Kasir"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Toast Notification */}
      {toastMsg && (
        <div className="fixed bottom-5 right-5 z-50 max-w-sm bg-velora-navy text-white text-xs font-semibold px-4 py-3 rounded-[12px] shadow-velora-modal border border-velora-teal/40 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-velora-teal shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Main Workspace */}
      {activeTab === 'checkout' ? (
        <PosModeRouter
          posMode={catalog?.posMode ?? 'fnb'}
          outletId={catalog?.outletId ?? ''}
          shiftId={activeShift?.id ?? ''}
          cashierId={cashier.id}
          pbjtRate={catalog?.pbjtRate ?? 10}
          sectorRefreshSignal={sectorRefreshSignal}
          onHotelCheckoutToPayment={(checkout: HotelCheckoutCartDto) => {
            setPendingRentalSessionId(null);
            setPendingHotelStayId(checkout.stayId);
            setCart(
              checkout.items.map((it, idx) => ({
                lineId: `hotel-${checkout.stayId}-${idx}`,
                productId: null,
                productName: it.productName,
                qty: it.qty,
                unitPrice: it.unitPrice,
                note: it.note ?? undefined,
              }))
            );
            setDiscountAmount(checkout.depositAmount > 0 ? checkout.depositAmount : 0);
            setPaymentOpen(true);
          }}
          onEntertainmentQuickTicketPay={(ticketName, qty, unitPrice) => {
            setPendingHotelStayId(null);
            setPendingRentalSessionId(null);
            setCart([
              {
                lineId: `ticket-${Date.now()}`,
                productId: null,
                productName: ticketName,
                qty,
                unitPrice,
              },
            ]);
            setDiscountAmount(0);
            setPaymentOpen(true);
          }}
          onEntertainmentStopToPayment={(checkout: RentalCheckoutCartDto) => {
            setPendingHotelStayId(null);
            setPendingRentalSessionId(checkout.sessionId);
            setCart([
              {
                lineId: `rental-${checkout.sessionId}`,
                productId: null,
                productName: checkout.item.productName,
                qty: checkout.item.qty,
                unitPrice: checkout.item.unitPrice,
                note: checkout.item.note ?? undefined,
              },
            ]);
            setDiscountAmount(0);
            setPaymentOpen(true);
          }}
          onParkingReceiptIssued={(receipt) => {
            setReceiptModal({ receipt, isReprint: false });
            void refreshCatalog();
            if (isCashierClient) void checkHubAndSync(true);
          }}
          onToast={showToast}
          renderStandardCheckout={({ isRetailFast }) => (
            <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 p-3 sm:p-4 max-w-[1600px] w-full mx-auto min-w-0">
              {/* LEFT: Katalog Produk */}
              <div className="lg:col-span-7 xl:col-span-8 flex flex-col gap-3.5 min-w-0">
                {/* Search & Barcode Bar */}
                <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                  <div className="w-full sm:flex-1 min-w-0">
                    <Input
                      autoFocus={isRetailFast}
                      placeholder={
                        isRetailFast
                          ? 'Scan Barcode / ketik SKU lalu tekan Enter...'
                          : 'Cari menu atau SKU produk...'
                      }
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (isRetailFast && e.key === 'Enter' && searchQuery.trim()) {
                          const q = searchQuery.trim().toLowerCase();
                          const match = (catalog?.products ?? []).find(
                            (p) =>
                              p.sku.toLowerCase() === q ||
                              p.name.toLowerCase() === q
                          );
                          if (match) {
                            e.preventDefault();
                            addProductToCart(match);
                            setSearchQuery('');
                          }
                        }
                      }}
                      leftAdornment={
                        isRetailFast ? (
                          <Barcode className="h-4 w-4 text-velora-teal" />
                        ) : (
                          <Search className="h-4 w-4" />
                        )
                      }
                    />
                  </div>
                  <div className="flex items-center gap-2 w-full sm:w-auto">
                    <Button
                      variant="secondary"
                      className="h-11 flex-1 sm:flex-none"
                      leftIcon={<Barcode className="h-4 w-4" />}
                      onClick={() => setShowBarcodeModal(true)}
                    >
                      Barcode
                    </Button>
                    {!isRetailFast && (
                      <Button
                        variant="outline"
                        className="h-11 flex-1 sm:flex-none"
                        leftIcon={<Bookmark className="h-4 w-4" />}
                        onClick={() => setOpenBillsModalOpen(true)}
                      >
                        Open Bill ({heldOrders.length})
                      </Button>
                    )}
                  </div>
                </div>

            {/* Filter Kategori Horizontal */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1 max-w-full">
              <button
                type="button"
                onClick={() => setSelectedCategoryId('all')}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
                  selectedCategoryId === 'all'
                    ? 'bg-velora-teal-soft text-velora-navy ring-1 ring-velora-teal/35 shadow-sm'
                    : 'bg-white border border-velora-border text-velora-slate hover:bg-velora-cloud hover:text-velora-navy'
                }`}
              >
                Semua Menu ({catalog?.products.length ?? 0})
              </button>
              {(catalog?.categories ?? []).map((cat) => {
                const { Icon: CatIcon, iconClass } = resolveProductIconStyle(cat.name);
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSelectedCategoryId(cat.id)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap inline-flex items-center gap-1.5 transition-all ${
                      selectedCategoryId === cat.id
                        ? 'bg-velora-teal-soft text-velora-navy ring-1 ring-velora-teal/35 shadow-sm'
                        : 'bg-white border border-velora-border text-velora-slate hover:bg-velora-cloud hover:text-velora-navy'
                    }`}
                  >
                    <CatIcon className={`h-3.5 w-3.5 shrink-0 ${iconClass}`} />
                    <span>{cat.name}</span>
                  </button>
                );
              })}
            </div>

            {/* Grid Kartu Produk Ramah Sentuh */}
            {filteredProducts.length === 0 ? (
              <Card className="py-14 text-center space-y-3">
                <p className="font-display text-sm font-bold text-velora-navy">
                  Belum Ada Produk di Katalog Lokal
                </p>
                <p className="text-xs text-velora-muted max-w-md mx-auto">
                  Anda dapat memuat 6 menu contoh untuk langsung menguji Smart Checkout, PBJT, dan
                  QRIS Dinamis di Fase 3.
                </p>
                <Button
                  variant="primary"
                  size="sm"
                  leftIcon={<Sparkles className="h-4 w-4" />}
                  onClick={() => void handleSeedDemoMenu()}
                >
                  Muat Menu Contoh (Demo)
                </Button>
              </Card>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
                {filteredProducts.map((product) => {
                  const catName = catalog?.categories.find((c) => c.id === product.categoryId)?.name;
                  return (
                    <button
                      key={product.id}
                      type="button"
                      onClick={() => addProductToCart(product)}
                      className="text-left p-3.5 sm:p-4 rounded-2xl bg-white border border-velora-border shadow-sm hover:border-velora-teal hover:shadow-velora-card active:scale-[0.98] transition-all flex flex-col justify-between min-h-[132px] min-w-0"
                    >
                      <div className="min-w-0 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <ProductIconBadge name={product.name} categoryName={catName} size="md" />
                          <Badge
                            variant={product.stock > 5 ? 'neutral' : 'amber'}
                            size="sm"
                            className="tabular-nums-velora shrink-0"
                          >
                            Stok {product.stock}
                          </Badge>
                        </div>
                        <div className="min-w-0">
                          <p className="font-display text-sm font-bold text-velora-navy line-clamp-2 leading-snug">
                            {product.name}
                          </p>
                          <span className="text-[10px] font-mono text-velora-muted block truncate mt-0.5">
                            {product.sku || 'SKU'}
                          </span>
                        </div>
                      </div>
                      <p className="font-display text-sm sm:text-base font-extrabold text-velora-teal tabular-nums-velora mt-2.5">
                        {formatIDR(product.price)}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* RIGHT: Panel Keranjang & Ringkasan PBJT */}
          <Card
            elevated
            padding="none"
            className="lg:col-span-5 xl:col-span-4 flex flex-col lg:h-[calc(100vh-96px)] lg:sticky lg:top-[76px] overflow-hidden min-w-0"
          >
            {/* Header Keranjang */}
            <div className="px-4 py-3.5 border-b border-velora-border flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShoppingBag className="h-4 w-4 text-velora-teal" />
                <h2 className="font-display text-sm font-extrabold text-velora-navy">
                  Keranjang ({cart.reduce((s, i) => s + i.qty, 0)})
                </h2>
              </div>
              <div className="flex items-center gap-1">
                {!isRetailFast && (
                  <>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={cart.length === 0}
                      leftIcon={<Printer className="h-3.5 w-3.5" />}
                      onClick={() => setKitchenModalOpen(true)}
                      title="Cetak Struk Dapur (Kitchen Checker)"
                    >
                      Dapur
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={cart.length === 0}
                      leftIcon={<PauseCircle className="h-3.5 w-3.5" />}
                      onClick={() => setHoldModalOpen(true)}
                    >
                      Hold
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={cart.length < 2}
                      leftIcon={<Split className="h-3.5 w-3.5" />}
                      onClick={() => {
                        setSplitSelectedIds([]);
                        setSplitBillModalOpen(true);
                      }}
                    >
                      Split
                    </Button>
                  </>
                )}
              </div>
            </div>

            {/* Daftar Item */}
            <div className="flex-1 overflow-y-auto divide-y divide-velora-border/70 px-4">
              {cart.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center py-10 text-xs text-velora-muted">
                  <ShoppingBag className="h-8 w-8 text-slate-300 mb-2" />
                  <p className="font-semibold text-velora-slate">Keranjang masih kosong</p>
                  <p className="mt-0.5">Ketuk produk di sebelah kiri untuk menambahkan.</p>
                </div>
              ) : (
                cart.map((item) => (
                  <div key={item.lineId} className="py-3 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-velora-navy truncate">
                          {item.productName}
                        </p>
                        <p className="text-[11px] text-velora-muted tabular-nums-velora">
                          {formatIDR(item.unitPrice)}
                        </p>
                        {item.note && (
                          <p className="text-[11px] text-velora-blue italic">Catatan: {item.note}</p>
                        )}
                      </div>
                      <span className="text-xs font-extrabold text-velora-navy tabular-nums-velora shrink-0">
                        {formatIDR(item.qty * item.unitPrice)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => {
                          setNoteModalItem(item);
                          setNoteDraft(item.note ?? '');
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-velora-muted hover:text-velora-blue"
                      >
                        <StickyNote className="h-3 w-3" />
                        {item.note ? 'Ubah catatan' : 'Catatan'}
                      </button>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => updateCartQty(item.lineId, -1)}
                          className="h-8 w-8 rounded-lg bg-velora-cloud hover:bg-slate-200 flex items-center justify-center text-velora-navy"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="w-7 text-center text-xs font-bold tabular-nums-velora">
                          {item.qty}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateCartQty(item.lineId, 1)}
                          className="h-8 w-8 rounded-lg bg-velora-navy text-white hover:bg-velora-navy-light flex items-center justify-center"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Diskon + Ringkasan PBJT + Tombol Bayar */}
            <div className="p-4 bg-velora-cloud/80 border-t border-velora-border space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-velora-slate">
                  Diskon (Maks {maxDiscountPercent}%)
                </span>
                <input
                  type="number"
                  min="0"
                  value={discountAmount || ''}
                  placeholder="0"
                  onChange={(e) => handleDiscountChange(e.target.value)}
                  className="w-32 h-9 px-2.5 rounded-[8px] border border-velora-border bg-white text-right text-xs font-bold text-velora-navy tabular-nums-velora focus:outline-none focus:border-velora-blue"
                />
              </div>

              <div className="space-y-1.5 text-xs tabular-nums-velora pt-1 border-t border-velora-border/70">
                <div className="flex justify-between text-velora-slate">
                  <span>Subtotal</span>
                  <span>{formatIDR(totals?.subtotal ?? 0)}</span>
                </div>
                {(totals?.discountAmount ?? 0) > 0 && (
                  <div className="flex justify-between text-rose-600">
                    <span>Diskon</span>
                    <span>-{formatIDR(totals?.discountAmount ?? 0)}</span>
                  </div>
                )}
                <div className="flex justify-between text-velora-blue font-semibold">
                  <span>
                    {totals?.pbjtMode === 'exclusive'
                      ? `PBJT (${formatPercent(totals?.pbjtRate ?? catalog?.pbjtRate ?? 10)} Exclusive)`
                      : `Termasuk PBJT (${formatPercent(totals?.pbjtRate ?? catalog?.pbjtRate ?? 10)})`}
                  </span>
                  <span>{formatIDR(totals?.pbjtAmount ?? 0)}</span>
                </div>
                <div className="flex justify-between items-baseline pt-2 border-t border-velora-border">
                  <span className="font-display text-sm font-extrabold text-velora-navy">
                    Total Bayar
                  </span>
                  <span className="font-display text-xl font-extrabold text-velora-navy">
                    {formatIDR(totals?.grandTotal ?? 0)}
                  </span>
                </div>
              </div>

              <Button
                variant="primary"
                size="lg"
                fullWidth
                disabled={cart.length === 0 || !activeShift}
                onClick={() => setPaymentOpen(true)}
              >
                {isRetailFast ? 'Bayar Cepat ' : 'Bayar '}
                {formatIDR(totals?.grandTotal ?? 0)}
              </Button>
            </div>
          </Card>
        </div>
          )}
        />
      ) : activeTab === 'history' ? (
        <div className="flex-1 p-4 sm:p-6 max-w-5xl w-full mx-auto">
          <TransactionHistoryView
            shiftId={activeShift?.id}
            onReprintReceipt={(tx) => setReceiptModal({ receipt: tx, isReprint: true })}
            onVoidCompleted={() => {
              void refreshCatalog();
              if (isCashierClient) void checkHubAndSync(true);
            }}
          />
        </div>
      ) : (
        <div className="flex-1 p-4 sm:p-6 max-w-4xl w-full mx-auto">
          <QrisSettingsView
            outletId={catalog?.outletId ?? ''}
            onSaved={() => void refreshCatalog()}
          />
        </div>
      )}

      {/* Modal Catatan Item */}
      <Modal
        open={Boolean(noteModalItem)}
        onClose={() => setNoteModalItem(null)}
        title={`Catatan: ${noteModalItem?.productName ?? ''}`}
        maxWidthClass="max-w-sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setNoteModalItem(null)}>
              Batal
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                if (!noteModalItem) return;
                setCart((prev) =>
                  prev.map((i) =>
                    i.lineId === noteModalItem.lineId
                      ? { ...i, note: noteDraft.trim() || undefined }
                      : i
                  )
                );
                setNoteModalItem(null);
              }}
            >
              Simpan Catatan
            </Button>
          </>
        }
      >
        <Input
          placeholder="Misal: Less sugar, tanpa es, pedas..."
          value={noteDraft}
          onChange={(e) => setNoteDraft(e.target.value)}
          autoFocus
        />
      </Modal>

      {/* Modal Input / Scan Barcode */}
      <Modal
        open={showBarcodeModal}
        onClose={() => setShowBarcodeModal(false)}
        title="Input / Scan Barcode SKU"
        maxWidthClass="max-w-sm"
      >
        <form onSubmit={handleBarcodeLookup} className="space-y-4">
          <Input
            label="Kode Barcode / SKU"
            placeholder="Scan atau ketik SKU (misal KP-001)"
            value={barcodeInput}
            onChange={(e) => setBarcodeInput(e.target.value)}
            leftAdornment={<Barcode className="h-4 w-4" />}
            autoFocus
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setShowBarcodeModal(false)}>
              Batal
            </Button>
            <Button type="submit" variant="primary">
              Tambahkan
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Hold / Simpan Open Bill */}
      <Modal
        open={holdModalOpen}
        onClose={() => setHoldModalOpen(false)}
        title="Simpan ke Open Bill (Hold)"
        description="Simpan keranjang sementara agar kasir dapat melayani antrean lain."
        maxWidthClass="max-w-sm"
      >
        <form onSubmit={handleSaveHoldOrder} className="space-y-4">
          <Input
            label="Label Meja / Nama Pelanggan *"
            placeholder="Misal: Meja 04 / Budi"
            value={holdLabel}
            onChange={(e) => setHoldLabel(e.target.value)}
            autoFocus
            required
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setHoldModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit" variant="primary">
              Simpan Open Bill
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Daftar Open Bills */}
      <Modal
        open={openBillsModalOpen}
        onClose={() => setOpenBillsModalOpen(false)}
        title="Daftar Open Bill Tersimpan"
        maxWidthClass="max-w-md"
      >
        {heldOrders.length === 0 ? (
          <p className="py-8 text-center text-xs text-velora-muted">Belum ada Open Bill aktif.</p>
        ) : (
          <div className="space-y-2.5 max-h-80 overflow-y-auto">
            {heldOrders.map((o) => (
              <div
                key={o.id}
                className="p-3 rounded-[10px] border border-velora-border bg-velora-cloud flex items-center justify-between gap-2"
              >
                <div>
                  <p className="text-xs font-bold text-velora-navy">{o.label}</p>
                  <p className="text-[11px] text-velora-muted inline-flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    {new Date(o.updatedAt).toLocaleTimeString('id-ID', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button variant="primary" size="sm" onClick={() => handleResumeHeldOrder(o)}>
                    Buka
                  </Button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteHeldOrder(o.id)}
                    className="p-2 rounded-lg text-rose-600 hover:bg-rose-50"
                    title="Hapus Open Bill"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Modal>

      {/* Modal Split Bill */}
      <Modal
        open={splitBillModalOpen}
        onClose={() => setSplitBillModalOpen(false)}
        title="Split Bill (Pisah Tagihan)"
        description="Centang item yang ingin dibayar pada tagihan pertama. Sisa item akan tetap di keranjang."
        maxWidthClass="max-w-md"
        footer={
          <>
            <Button variant="outline" onClick={() => setSplitBillModalOpen(false)}>
              Batal
            </Button>
            <Button variant="primary" onClick={handleApplySplitBill}>
              Bayar Item Terpilih ({splitSelectedIds.length})
            </Button>
          </>
        }
      >
        <div className="space-y-2 max-h-72 overflow-y-auto">
          {cart.map((item) => {
            const checked = splitSelectedIds.includes(item.lineId);
            return (
              <label
                key={item.lineId}
                className={`flex items-center justify-between p-3 rounded-[10px] border cursor-pointer ${
                  checked
                    ? 'border-velora-teal bg-velora-teal-soft/40'
                    : 'border-velora-border bg-white'
                }`}
              >
                <span className="flex items-center gap-2.5 text-xs font-bold text-velora-navy">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setSplitSelectedIds((prev) => [...prev, item.lineId]);
                      } else {
                        setSplitSelectedIds((prev) => prev.filter((id) => id !== item.lineId));
                      }
                    }}
                    className="h-4 w-4 rounded text-velora-teal"
                  />
                  {item.productName} ({item.qty}x)
                </span>
                <span className="text-xs font-bold tabular-nums-velora">
                  {formatIDR(item.qty * item.unitPrice)}
                </span>
              </label>
            );
          })}
        </div>
      </Modal>

      {/* Modal Pembayaran */}
      <PaymentModal
        open={paymentOpen}
        outletId={catalog?.outletId ?? ''}
        grandTotal={totals?.grandTotal ?? 0}
        submitting={creatingTx}
        onClose={() => setPaymentOpen(false)}
        onConfirmPayment={(p) => void handleConfirmPayment(p)}
      />

      {/* Modal Struk Digital & Thermal Print */}
      <ReceiptModal
        receipt={receiptModal?.receipt ?? null}
        isReprint={receiptModal?.isReprint ?? false}
        onClose={() => setReceiptModal(null)}
      />

      {/* Modal Cetak Struk Dapur (Kitchen Checker — Mode F&B) */}
      <Modal
        open={kitchenModalOpen}
        onClose={() => setKitchenModalOpen(false)}
        title="Struk Dapur (Kitchen Checker)"
        description="Cetak daftar pesanan & catatan item untuk dapur/bar."
        maxWidthClass="max-w-sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setKitchenModalOpen(false)}>
              Tutup
            </Button>
            <Button
              variant="primary"
              leftIcon={<Printer className="h-4 w-4" />}
              onClick={() => window.print()}
            >
              Cetak ke Dapur
            </Button>
          </>
        }
      >
        <div
          id="velora-thermal-receipt"
          className="keep-light p-4 rounded-[10px] border border-velora-border font-mono text-xs space-y-2"
        >
          <div className="text-center border-b border-dashed border-slate-400 pb-2">
            <p className="font-bold text-sm">*** KITCHEN CHECKER ***</p>
            <p>{catalog?.outletName}</p>
            <p className="text-[10px]">
              Kasir: {cashier.name} • {new Date().toLocaleTimeString('id-ID')}
            </p>
          </div>
          <div className="space-y-1.5 py-1">
            {cart.map((item) => (
              <div key={item.lineId} className="border-b border-dotted border-slate-300 pb-1">
                <div className="flex justify-between font-bold">
                  <span>{item.productName}</span>
                  <span>x{item.qty}</span>
                </div>
                {item.note && <p className="text-[11px] italic">Catatan: {item.note}</p>}
              </div>
            ))}
          </div>
        </div>
      </Modal>

      {/* Modal Tutup Shift & Kas Kecil */}
      <CloseShiftModal
        open={closeShiftOpen}
        shiftId={activeShift?.id ?? null}
        onClose={() => setCloseShiftOpen(false)}
        onShiftClosed={() => {
          setCloseShiftOpen(false);
          setActiveShift(null);
          setCashier(null);
          void refreshCatalog();
          if (isCashierClient) void checkHubAndSync(true);
        }}
      />
    </div>
  );
};
