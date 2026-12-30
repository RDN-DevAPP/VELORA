import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  Pencil,
  Plus,
  Trash2,
  Truck,
} from 'lucide-react';
import { Badge, Button, Card, Input, Modal } from '@/components/ui';
import { formatIDR } from '@/lib/format';
import { ipcListProducts } from '@/lib/ownerLiteTauri';
import {
  ipcCreatePurchaseOrder,
  ipcListIngredients,
  ipcListPurchaseOrders,
  ipcListSuppliers,
  ipcReceivePurchaseOrder,
  ipcUpsertSupplier,
} from '@/lib/ownerProTauri';
import { useAppStore } from '@/store/useAppStore';
import type { ProductLiteDto } from '@/types/ownerLite';
import type {
  IngredientDto,
  PurchaseOrderDto,
  SupplierDto,
} from '@/types/ownerPro';

interface DraftPoItem {
  itemType: 'ingredient' | 'product';
  itemId: string;
  qty: string;
  unitCost: string;
}

export const ProSuppliersPage: React.FC = () => {
  const { selectedOutletId } = useAppStore();
  const outletParam = selectedOutletId === 'all' ? undefined : selectedOutletId;

  const [activeTab, setActiveTab] = useState<'suppliers' | 'po'>('po');
  const [suppliers, setSuppliers] = useState<SupplierDto[]>([]);
  const [orders, setOrders] = useState<PurchaseOrderDto[]>([]);
  const [ingredients, setIngredients] = useState<IngredientDto[]>([]);
  const [products, setProducts] = useState<ProductLiteDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Modal Supplier
  const [supModalOpen, setSupModalOpen] = useState(false);
  const [editingSup, setEditingSup] = useState<SupplierDto | null>(null);
  const [supName, setSupName] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [supAddress, setSupAddress] = useState('');
  const [savingSup, setSavingSup] = useState(false);

  // Modal Buat PO Baru
  const [poModalOpen, setPoModalOpen] = useState(false);
  const [poSupplierId, setPoSupplierId] = useState('');
  const [poStatus, setPoStatus] = useState<'draft' | 'ordered'>('ordered');
  const [poItems, setPoItems] = useState<DraftPoItem[]>([]);
  const [savingPo, setSavingPo] = useState(false);

  // Modal Terima Barang (Receive PO)
  const [receiveTarget, setReceiveTarget] = useState<PurchaseOrderDto | null>(null);
  const [paymentType, setPaymentType] = useState<'cash' | 'credit'>('cash');
  const [dueDate, setDueDate] = useState('');
  const [receiving, setReceiving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [sups, pos, ings, prods] = await Promise.all([
        ipcListSuppliers(),
        ipcListPurchaseOrders({ outletId: outletParam }),
        ipcListIngredients(outletParam),
        ipcListProducts({ outletId: outletParam }),
      ]);
      setSuppliers(sups);
      setOrders(pos);
      setIngredients(ings);
      setProducts(prods);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [outletParam]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSaveSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSup(true);
    setError(null);
    try {
      await ipcUpsertSupplier({
        id: editingSup?.id,
        name: supName.trim(),
        phone: supPhone.trim(),
        address: supAddress.trim(),
      });
      setSupModalOpen(false);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingSup(false);
    }
  };

  const openCreatePo = () => {
    setPoSupplierId(suppliers[0]?.id ?? '');
    setPoStatus('ordered');
    const defaultItem: DraftPoItem =
      ingredients.length > 0
        ? {
            itemType: 'ingredient',
            itemId: ingredients[0].id,
            qty: '100',
            unitCost: String(ingredients[0].costPerUnit || 100),
          }
        : {
            itemType: 'product',
            itemId: products[0]?.id ?? '',
            qty: '10',
            unitCost: String(products[0]?.costPrice || 10000),
          };
    setPoItems([defaultItem]);
    setPoModalOpen(true);
  };

  const handleCreatePo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!poSupplierId) {
      setError('Tambahkan supplier terlebih dahulu.');
      return;
    }
    setSavingPo(true);
    setError(null);
    try {
      const mappedItems = poItems
        .filter((i) => i.itemId && Number.parseFloat(i.qty) > 0)
        .map((i) => {
          const itemName =
            i.itemType === 'ingredient'
              ? ingredients.find((x) => x.id === i.itemId)?.name ?? 'Bahan'
              : products.find((x) => x.id === i.itemId)?.name ?? 'Produk';
          return {
            itemType: i.itemType,
            itemId: i.itemId,
            itemName,
            qty: Number.parseFloat(i.qty),
            unitCost: Number.parseFloat(i.unitCost || '0') || 0,
          };
        });

      await ipcCreatePurchaseOrder({
        outletId: outletParam,
        supplierId: poSupplierId,
        status: poStatus,
        items: mappedItems,
      });
      setPoModalOpen(false);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingPo(false);
    }
  };

  const handleReceivePo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!receiveTarget) return;
    setReceiving(true);
    setError(null);
    try {
      await ipcReceivePurchaseOrder({
        poId: receiveTarget.id,
        paymentType,
        dueDate: paymentType === 'credit' ? dueDate || undefined : undefined,
      });
      setReceiveTarget(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setReceiving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-[12px] bg-white border border-velora-border">
          <button
            type="button"
            onClick={() => setActiveTab('po')}
            className={`px-4 py-2 rounded-[9px] text-xs font-bold inline-flex items-center gap-1.5 ${
              activeTab === 'po'
                ? 'bg-velora-navy text-white'
                : 'text-velora-slate hover:bg-velora-cloud'
            }`}
          >
            <FileSpreadsheet className="h-4 w-4" />
            Purchase Order ({orders.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('suppliers')}
            className={`px-4 py-2 rounded-[9px] text-xs font-bold inline-flex items-center gap-1.5 ${
              activeTab === 'suppliers'
                ? 'bg-velora-navy text-white'
                : 'text-velora-slate hover:bg-velora-cloud'
            }`}
          >
            <Truck className="h-4 w-4" />
            Daftar Supplier ({suppliers.length})
          </button>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            leftIcon={<Plus className="h-4 w-4" />}
            onClick={() => {
              setEditingSup(null);
              setSupName('');
              setSupPhone('');
              setSupAddress('');
              setSupModalOpen(true);
            }}
          >
            + Supplier
          </Button>
          <Button
            variant="primary"
            disabled={suppliers.length === 0}
            leftIcon={<Plus className="h-4 w-4" />}
            onClick={openCreatePo}
          >
            + Buat Purchase Order
          </Button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-[12px] bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {activeTab === 'suppliers' ? (
        <Card elevated padding="none" className="overflow-hidden">
          {suppliers.length === 0 ? (
            <div className="py-12 text-center text-xs text-velora-muted">
              Belum ada data supplier. Klik <strong>+ Supplier</strong> untuk menambahkan.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-velora-cloud/80 border-b border-velora-border text-[11px] font-bold uppercase tracking-wider text-velora-muted">
                    <th className="py-3.5 px-4">Nama Supplier</th>
                    <th className="py-3.5 px-4">Telepon</th>
                    <th className="py-3.5 px-4">Alamat</th>
                    <th className="py-3.5 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-velora-border/70 text-xs">
                  {suppliers.map((s) => (
                    <tr key={s.id} className="hover:bg-velora-cloud/40">
                      <td className="py-3.5 px-4 font-bold text-velora-navy">{s.name}</td>
                      <td className="py-3.5 px-4 text-velora-slate">{s.phone || '-'}</td>
                      <td className="py-3.5 px-4 text-velora-slate">{s.address || '-'}</td>
                      <td className="py-3.5 px-4 text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          leftIcon={<Pencil className="h-3.5 w-3.5" />}
                          onClick={() => {
                            setEditingSup(s);
                            setSupName(s.name);
                            setSupPhone(s.phone);
                            setSupAddress(s.address);
                            setSupModalOpen(true);
                          }}
                        >
                          Edit
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : (
        /* TAB PO */
        <div className="space-y-3">
          {loading ? (
            <Card className="py-12 text-center text-xs text-velora-muted">Memuat PO...</Card>
          ) : orders.length === 0 ? (
            <Card className="py-12 text-center text-xs text-velora-muted">
              Belum ada Purchase Order. Buat supplier dan klik <strong>+ Buat Purchase Order</strong>.
            </Card>
          ) : (
            orders.map((po) => (
              <Card elevated key={po.id} className="space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-display text-sm font-extrabold text-velora-navy">
                        PO — {po.supplierName}
                      </span>
                      <Badge
                        variant={
                          po.status === 'received'
                            ? 'teal'
                            : po.status === 'ordered'
                            ? 'blue'
                            : 'neutral'
                        }
                        size="sm"
                      >
                        {po.status.toUpperCase()}
                      </Badge>
                    </div>
                    <p className="text-[11px] text-velora-muted mt-0.5">
                      {po.outletName} •{' '}
                      {new Date(po.createdAt).toLocaleDateString('id-ID', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </p>
                  </div>

                  <div className="flex items-center gap-3">
                    <span className="font-display text-base font-extrabold text-velora-navy tabular-nums-velora">
                      {formatIDR(po.totalAmount)}
                    </span>
                    {po.status !== 'received' && (
                      <Button
                        variant="primary"
                        size="sm"
                        leftIcon={<CheckCircle2 className="h-4 w-4" />}
                        onClick={() => {
                          setReceiveTarget(po);
                          setPaymentType('cash');
                          const defaultDue = new Date(Date.now() + 14 * 86400000)
                            .toISOString()
                            .slice(0, 10);
                          setDueDate(defaultDue);
                        }}
                      >
                        Terima Barang
                      </Button>
                    )}
                  </div>
                </div>

                <div className="pt-2 border-t border-velora-border/70 flex flex-wrap gap-2">
                  {po.items.map((item) => (
                    <Badge key={item.id} variant="neutral" size="sm" className="tabular-nums-velora">
                      {item.itemName}: {item.qty} × {formatIDR(item.unitCost)}
                    </Badge>
                  ))}
                </div>
              </Card>
            ))
          )}
        </div>
      )}

      {/* Modal Supplier */}
      <Modal
        open={supModalOpen}
        onClose={() => setSupModalOpen(false)}
        title={editingSup ? 'Edit Supplier' : 'Tambah Supplier Baru'}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSaveSupplier} className="space-y-4">
          <Input
            label="Nama Supplier *"
            placeholder="PT Kopi Nusantara Sejahtera"
            value={supName}
            onChange={(e) => setSupName(e.target.value)}
            required
          />
          <Input
            label="Telepon / WhatsApp"
            placeholder="0812-xxxx-xxxx"
            value={supPhone}
            onChange={(e) => setSupPhone(e.target.value)}
          />
          <Input
            label="Alamat"
            placeholder="Alamat gudang / kantor"
            value={supAddress}
            onChange={(e) => setSupAddress(e.target.value)}
          />
          <div className="pt-2 flex justify-end gap-2.5">
            <Button variant="outline" onClick={() => setSupModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit" variant="primary" isLoading={savingSup}>
              Simpan Supplier
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Buat Purchase Order Multi-Item */}
      <Modal
        open={poModalOpen}
        onClose={() => setPoModalOpen(false)}
        title="Buat Purchase Order (PO) Baru"
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleCreatePo} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-velora-navy mb-1.5">
                Supplier *
              </label>
              <select
                value={poSupplierId}
                onChange={(e) => setPoSupplierId(e.target.value)}
                className="w-full h-11 px-3 rounded-[10px] border border-velora-border bg-white text-xs font-semibold text-velora-navy"
              >
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-velora-navy mb-1.5">
                Status Awal
              </label>
              <select
                value={poStatus}
                onChange={(e) => setPoStatus(e.target.value as 'draft' | 'ordered')}
                className="w-full h-11 px-3 rounded-[10px] border border-velora-border bg-white text-xs font-semibold text-velora-navy"
              >
                <option value="ordered">Ordered (Dipesan)</option>
                <option value="draft">Draft</option>
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-velora-navy">Item Pembelian</span>
              <Button
                variant="outline"
                size="sm"
                leftIcon={<Plus className="h-3.5 w-3.5" />}
                onClick={() =>
                  setPoItems((prev) => [
                    ...prev,
                    {
                      itemType: ingredients.length > 0 ? 'ingredient' : 'product',
                      itemId: ingredients[0]?.id ?? products[0]?.id ?? '',
                      qty: '10',
                      unitCost: '1000',
                    },
                  ])
                }
              >
                + Item
              </Button>
            </div>

            {poItems.map((row, idx) => (
              <div
                key={idx}
                className="grid grid-cols-12 gap-2 items-center p-2.5 rounded-[10px] bg-velora-cloud border border-velora-border"
              >
                <select
                  value={row.itemType}
                  onChange={(e) => {
                    const nextType = e.target.value as 'ingredient' | 'product';
                    const firstId =
                      nextType === 'ingredient'
                        ? ingredients[0]?.id ?? ''
                        : products[0]?.id ?? '';
                    setPoItems((prev) =>
                      prev.map((r, i) =>
                        i === idx ? { ...r, itemType: nextType, itemId: firstId } : r
                      )
                    );
                  }}
                  className="col-span-3 h-9 px-2 rounded-[8px] border border-velora-border bg-white text-xs font-semibold"
                >
                  <option value="ingredient">Bahan Baku</option>
                  <option value="product">Produk</option>
                </select>

                <select
                  value={row.itemId}
                  onChange={(e) =>
                    setPoItems((prev) =>
                      prev.map((r, i) => (i === idx ? { ...r, itemId: e.target.value } : r))
                    )
                  }
                  className="col-span-4 h-9 px-2 rounded-[8px] border border-velora-border bg-white text-xs font-semibold"
                >
                  {(row.itemType === 'ingredient' ? ingredients : products).map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.name}
                    </option>
                  ))}
                </select>

                <input
                  type="number"
                  min="1"
                  placeholder="Qty"
                  value={row.qty}
                  onChange={(e) =>
                    setPoItems((prev) =>
                      prev.map((r, i) => (i === idx ? { ...r, qty: e.target.value } : r))
                    )
                  }
                  className="col-span-2 h-9 px-2 rounded-[8px] border border-velora-border bg-white text-xs text-right tabular-nums-velora"
                />

                <input
                  type="number"
                  min="0"
                  placeholder="Harga"
                  value={row.unitCost}
                  onChange={(e) =>
                    setPoItems((prev) =>
                      prev.map((r, i) => (i === idx ? { ...r, unitCost: e.target.value } : r))
                    )
                  }
                  className="col-span-2 h-9 px-2 rounded-[8px] border border-velora-border bg-white text-xs text-right tabular-nums-velora"
                />

                <button
                  type="button"
                  onClick={() => setPoItems((prev) => prev.filter((_, i) => i !== idx))}
                  className="col-span-1 p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>

          <div className="pt-2 flex justify-end gap-2.5">
            <Button variant="outline" onClick={() => setPoModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit" variant="primary" isLoading={savingPo}>
              Simpan Purchase Order
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Terima Barang PO */}
      <Modal
        open={Boolean(receiveTarget)}
        onClose={() => setReceiveTarget(null)}
        title={`Terima Barang — ${receiveTarget?.supplierName ?? ''}`}
        description={`Total PO: ${formatIDR(receiveTarget?.totalAmount ?? 0)} — Stok & harga beli otomatis diperbarui.`}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleReceivePo} className="space-y-4">
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setPaymentType('cash')}
              className={`p-3 rounded-[10px] border-2 text-left text-xs ${
                paymentType === 'cash'
                  ? 'border-velora-teal bg-velora-teal-soft/50'
                  : 'border-velora-border bg-white'
              }`}
            >
              <p className="font-bold text-velora-navy">Bayar Tunai</p>
              <p className="text-[11px] text-velora-muted mt-0.5">
                Otomatis catat di Buku Kas
              </p>
            </button>
            <button
              type="button"
              onClick={() => setPaymentType('credit')}
              className={`p-3 rounded-[10px] border-2 text-left text-xs ${
                paymentType === 'credit'
                  ? 'border-velora-blue bg-velora-blue-soft/60'
                  : 'border-velora-border bg-white'
              }`}
            >
              <p className="font-bold text-velora-navy">Tempo / Utang</p>
              <p className="text-[11px] text-velora-muted mt-0.5">
                Otomatis catat di Utang Usaha
              </p>
            </button>
          </div>

          {paymentType === 'credit' && (
            <Input
              label="Tanggal Jatuh Tempo Utang *"
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              required
            />
          )}

          <div className="pt-2 flex justify-end gap-2.5">
            <Button variant="outline" onClick={() => setReceiveTarget(null)}>
              Batal
            </Button>
            <Button type="submit" variant="primary" isLoading={receiving}>
              Konfirmasi Terima Barang
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
