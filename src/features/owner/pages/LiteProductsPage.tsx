import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  CheckCircle2,
  FolderPlus,
  Package,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  Input,
  Modal,
} from '@/components/ui';
import { formatIDR } from '@/lib/format';
import { ProductIconBadge } from '@/lib/productIcon';
import {
  ipcAdjustProductStock,
  ipcCreateCategory,
  ipcDeleteCategory,
  ipcListCategories,
  ipcListProducts,
  ipcUpsertProduct,
} from '@/lib/ownerLiteTauri';
import { ProductImportModal } from '../components/ProductImportModal';
import type { CategoryLiteDto, ProductLiteDto } from '@/types/ownerLite';

export const LiteProductsPage: React.FC = () => {
  const [categories, setCategories] = useState<CategoryLiteDto[]>([]);
  const [products, setProducts] = useState<ProductLiteDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filter
  const [search, setSearch] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState('all');

  // Modal Kategori
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [savingCat, setSavingCat] = useState(false);

  // Modal Tambah/Edit Produk
  const [prodModalOpen, setProdModalOpen] = useState(false);
  const [editingProd, setEditingProd] = useState<ProductLiteDto | null>(null);
  const [prodSku, setProdSku] = useState('');
  const [prodName, setProdName] = useState('');
  const [prodCatId, setProdCatId] = useState('');
  const [prodPrice, setProdPrice] = useState('');
  const [prodCost, setProdCost] = useState('');
  const [prodStock, setProdStock] = useState('0');
  const [prodActive, setProdActive] = useState(true);
  const [savingProd, setSavingProd] = useState(false);

  // Modal Penyesuaian Stok (+/-)
  const [stockTarget, setStockTarget] = useState<ProductLiteDto | null>(null);
  const [stockMode, setStockMode] = useState<'add' | 'sub'>('add');
  const [stockQty, setStockQty] = useState('');
  const [stockNote, setStockNote] = useState('');
  const [savingStock, setSavingStock] = useState(false);

  // Modal Import Produk / Menu (CSV + Template)
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [cats, prods] = await Promise.all([
        ipcListCategories(),
        ipcListProducts({
          search: search.trim() || undefined,
          categoryId: selectedCategoryId === 'all' ? undefined : selectedCategoryId,
        }),
      ]);
      setCategories(cats);
      setProducts(prods);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [search, selectedCategoryId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openAddProduct = () => {
    setEditingProd(null);
    setProdSku('');
    setProdName('');
    setProdCatId(categories[0]?.id ?? '');
    setProdPrice('');
    setProdCost('0');
    setProdStock('10');
    setProdActive(true);
    setProdModalOpen(true);
  };

  const openEditProduct = (p: ProductLiteDto) => {
    setEditingProd(p);
    setProdSku(p.sku);
    setProdName(p.name);
    setProdCatId(p.categoryId ?? '');
    setProdPrice(String(p.price));
    setProdCost(String(p.costPrice));
    setProdStock(String(p.stock));
    setProdActive(p.isActive);
    setProdModalOpen(true);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProd(true);
    setError(null);
    try {
      await ipcUpsertProduct({
        id: editingProd?.id,
        categoryId: prodCatId || null,
        sku: prodSku.trim(),
        name: prodName.trim(),
        price: Number.parseFloat(prodPrice || '0') || 0,
        costPrice: Number.parseFloat(prodCost || '0') || 0,
        stock: Number.parseFloat(prodStock || '0') || 0,
        isActive: prodActive,
      });
      setProdModalOpen(false);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingProd(false);
    }
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    setSavingCat(true);
    setError(null);
    try {
      await ipcCreateCategory(newCatName.trim());
      setNewCatName('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingCat(false);
    }
  };

  const handleDeleteCategory = async (id: string) => {
    try {
      await ipcDeleteCategory(id);
      if (selectedCategoryId === id) setSelectedCategoryId('all');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleAdjustStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stockTarget) return;
    const qty = Number.parseFloat(stockQty || '0');
    if (Number.isNaN(qty) || qty <= 0) {
      setError('Masukkan jumlah stok lebih besar dari 0.');
      return;
    }
    setSavingStock(true);
    setError(null);
    try {
      await ipcAdjustProductStock({
        productId: stockTarget.id,
        delta: stockMode === 'add' ? qty : -qty,
        note: stockNote.trim() || (stockMode === 'add' ? 'Tambah stok manual' : 'Pengurangan stok manual'),
      });
      setStockTarget(null);
      setStockQty('');
      setStockNote('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingStock(false);
    }
  };

  return (
    <div className="space-y-5">
      {error && (
        <div className="p-3.5 rounded-[12px] bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {importSuccess && (
        <div className="p-3.5 rounded-[12px] bg-velora-teal-soft border border-velora-teal/30 text-xs font-semibold text-[#0B806B] flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{importSuccess}</span>
        </div>
      )}

      {/* Toolbar */}
      <Card elevated padding="md">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1 min-w-0">
            <div className="flex-1 sm:max-w-sm min-w-0">
              <Input
                placeholder="Cari nama produk atau SKU..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                leftAdornment={<Search className="h-4 w-4" />}
              />
            </div>
            <select
              value={selectedCategoryId}
              onChange={(e) => setSelectedCategoryId(e.target.value)}
              className="h-11 px-3.5 rounded-[10px] border border-velora-border bg-white text-xs font-semibold text-velora-navy focus:outline-none focus:border-velora-blue"
            >
              <option value="all">Semua Kategori</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.productCount})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-3 lg:flex lg:items-center gap-1.5 sm:gap-2 w-full lg:w-auto shrink-0">
            <Button
              variant="outline"
              size="sm"
              className="w-full lg:w-auto h-10 px-2 sm:px-3.5"
              leftIcon={<Upload className="h-3.5 w-3.5 text-velora-teal" />}
              onClick={() => {
                setImportSuccess(null);
                setImportModalOpen(true);
              }}
            >
              <span className="truncate">Import</span>
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="w-full lg:w-auto h-10 px-2 sm:px-3.5"
              leftIcon={<FolderPlus className="h-3.5 w-3.5" />}
              onClick={() => setCatModalOpen(true)}
            >
              <span className="truncate">Kategori</span>
            </Button>
            <Button
              variant="primary"
              size="sm"
              className="w-full lg:w-auto h-10 px-2 sm:px-3.5"
              leftIcon={<Plus className="h-3.5 w-3.5" />}
              onClick={openAddProduct}
            >
              <span className="truncate">Produk</span>
            </Button>
          </div>
        </div>
      </Card>

      {/* Tabel Produk */}
      <Card elevated padding="none" className="overflow-hidden">
        {loading ? (
          <div className="py-12 text-center text-xs text-velora-muted">Memuat daftar produk...</div>
        ) : products.length === 0 ? (
          <div className="py-14 px-6 text-center space-y-3">
            <div className="mx-auto h-12 w-12 rounded-xl bg-velora-cloud flex items-center justify-center text-velora-muted">
              <Package className="h-6 w-6" />
            </div>
            <p className="font-display text-sm font-bold text-velora-navy">
              Belum Ada Produk Ditemukan
            </p>
            <p className="text-xs text-velora-muted max-w-md mx-auto">
              Tambahkan kategori dan produk pertama Anda secara manual atau unggah sekaligus
              menggunakan template CSV.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-w-md mx-auto pt-1">
              <Button
                variant="outline"
                size="md"
                fullWidth
                leftIcon={<Upload className="h-4 w-4 text-velora-teal" />}
                onClick={() => {
                  setImportSuccess(null);
                  setImportModalOpen(true);
                }}
              >
                Import dari Template CSV
              </Button>
              <Button
                variant="primary"
                size="md"
                fullWidth
                leftIcon={<Plus className="h-4 w-4" />}
                onClick={openAddProduct}
              >
                + Tambah Produk
              </Button>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-velora-cloud/80 border-b border-velora-border text-[11px] font-bold uppercase tracking-wider text-velora-muted">
                  <th className="py-3.5 px-4">SKU</th>
                  <th className="py-3.5 px-4">Nama Produk</th>
                  <th className="py-3.5 px-4">Kategori</th>
                  <th className="py-3.5 px-4 text-right">Harga Jual</th>
                  <th className="py-3.5 px-4 text-center">Stok</th>
                  <th className="py-3.5 px-4 text-center">Status</th>
                  <th className="py-3.5 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-velora-border/70 text-xs">
                {products.map((p) => (
                  <tr key={p.id} className="hover:bg-velora-cloud/40 transition-colors">
                    <td className="py-3.5 px-4 font-mono text-[11px] text-velora-muted">
                      {p.sku || '-'}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <ProductIconBadge name={p.name} categoryName={p.categoryName} size="sm" />
                        <div className="min-w-0">
                          <p className="font-bold text-velora-navy truncate">{p.name}</p>
                          <p className="text-[11px] text-velora-muted tabular-nums-velora">
                            HPP: {formatIDR(p.costPrice)}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <Badge variant="neutral" size="sm">
                        {p.categoryName}
                      </Badge>
                    </td>
                    <td className="py-3.5 px-4 text-right font-display font-bold text-velora-navy tabular-nums-velora">
                      {formatIDR(p.price)}
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <Badge
                        variant={p.isLowStock ? 'amber' : 'teal'}
                        size="sm"
                        className="tabular-nums-velora"
                      >
                        {p.stock} {p.isLowStock ? '• Menipis' : ''}
                      </Badge>
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <Badge variant={p.isActive ? 'teal' : 'neutral'} size="sm">
                        {p.isActive ? 'Aktif' : 'Nonaktif'}
                      </Badge>
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Button
                          variant="outline"
                          size="sm"
                          leftIcon={<ArrowUpDown className="h-3.5 w-3.5" />}
                          onClick={() => {
                            setStockTarget(p);
                            setStockMode('add');
                            setStockQty('');
                            setStockNote('');
                          }}
                        >
                          Stok (+/-)
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          leftIcon={<Pencil className="h-3.5 w-3.5" />}
                          onClick={() => openEditProduct(p)}
                        >
                          Edit
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Modal Kelola Kategori */}
      <Modal
        open={catModalOpen}
        onClose={() => setCatModalOpen(false)}
        title="Kelola Kategori Produk"
        description="Tambah atau hapus kategori menu untuk pengelompokan di layar kasir."
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          <form onSubmit={handleCreateCategory} className="flex gap-2">
            <Input
              placeholder="Nama kategori baru (misal Minuman)"
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              required
            />
            <Button type="submit" variant="primary" className="h-11 shrink-0" isLoading={savingCat}>
              Tambah
            </Button>
          </form>

          <div className="space-y-2 max-h-60 overflow-y-auto">
            {categories.length === 0 ? (
              <p className="text-xs text-velora-muted text-center py-4">Belum ada kategori.</p>
            ) : (
              categories.map((cat) => (
                <div
                  key={cat.id}
                  className="p-3 rounded-[10px] bg-velora-cloud border border-velora-border flex items-center justify-between text-xs"
                >
                  <div>
                    <span className="font-bold text-velora-navy">{cat.name}</span>
                    <span className="ml-2 text-[11px] text-velora-muted">
                      ({cat.productCount} produk)
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDeleteCategory(cat.id)}
                    className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50"
                    title="Hapus kategori"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </Modal>

      {/* Modal Tambah / Edit Produk */}
      <Modal
        open={prodModalOpen}
        onClose={() => setProdModalOpen(false)}
        title={editingProd ? 'Edit Produk' : 'Tambah Produk Baru'}
        description="Perubahan akan otomatis tersedia untuk perangkat Kasir Client."
      >
        <form onSubmit={handleSaveProduct} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <Input
              label="Nama Produk *"
              placeholder="Es Kopi Susu Gula Aren"
              value={prodName}
              onChange={(e) => setProdName(e.target.value)}
              required
            />
            <Input
              label="SKU / Barcode"
              placeholder="KP-001"
              value={prodSku}
              onChange={(e) => setProdSku(e.target.value)}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-velora-navy mb-1.5">Kategori</label>
            <select
              value={prodCatId}
              onChange={(e) => setProdCatId(e.target.value)}
              className="w-full h-11 px-3.5 rounded-[10px] border border-velora-border bg-white text-sm text-velora-navy focus:outline-none focus:border-velora-blue"
            >
              <option value="">Tanpa Kategori</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input
              label="Harga Jual (Rp) *"
              type="number"
              min="0"
              value={prodPrice}
              onChange={(e) => setProdPrice(e.target.value)}
              className="tabular-nums-velora"
              required
            />
            <Input
              label="HPP / Modal (Rp)"
              type="number"
              min="0"
              value={prodCost}
              onChange={(e) => setProdCost(e.target.value)}
              className="tabular-nums-velora"
            />
            <Input
              label="Stok *"
              type="number"
              min="0"
              value={prodStock}
              onChange={(e) => setProdStock(e.target.value)}
              className="tabular-nums-velora"
              required
            />
          </div>

          <label className="flex items-center gap-2.5 text-xs font-semibold text-velora-navy cursor-pointer">
            <input
              type="checkbox"
              checked={prodActive}
              onChange={(e) => setProdActive(e.target.checked)}
              className="h-4 w-4 rounded text-velora-teal"
            />
            Produk aktif dan tampil di layar Kasir POS
          </label>

          <div className="pt-2 flex justify-end gap-2.5">
            <Button variant="outline" onClick={() => setProdModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit" variant="primary" isLoading={savingProd}>
              Simpan Produk
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Penyesuaian Stok Cepat */}
      <Modal
        open={Boolean(stockTarget)}
        onClose={() => setStockTarget(null)}
        title={`Penyesuaian Stok: ${stockTarget?.name ?? ''}`}
        description={`Stok saat ini: ${stockTarget?.stock ?? 0} unit. Perubahan dicatat di audit_logs.`}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleAdjustStock} className="space-y-4">
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setStockMode('add')}
              className={`py-2.5 rounded-[10px] border-2 text-xs font-bold ${
                stockMode === 'add'
                  ? 'border-velora-teal bg-velora-teal-soft text-velora-navy'
                  : 'border-velora-border bg-white text-velora-slate'
              }`}
            >
              + Tambah Stok
            </button>
            <button
              type="button"
              onClick={() => setStockMode('sub')}
              className={`py-2.5 rounded-[10px] border-2 text-xs font-bold ${
                stockMode === 'sub'
                  ? 'border-rose-500 bg-rose-50 text-rose-700'
                  : 'border-velora-border bg-white text-velora-slate'
              }`}
            >
              − Kurangi Stok
            </button>
          </div>

          <Input
            label="Jumlah Unit *"
            type="number"
            min="1"
            step="1"
            value={stockQty}
            onChange={(e) => setStockQty(e.target.value)}
            className="tabular-nums-velora font-bold"
            required
          />

          <Input
            label="Catatan / Alasan"
            placeholder="Misal: Restock pagi / barang rusak"
            value={stockNote}
            onChange={(e) => setStockNote(e.target.value)}
          />

          <div className="pt-2 flex justify-end gap-2.5">
            <Button variant="outline" onClick={() => setStockTarget(null)}>
              Batal
            </Button>
            <Button type="submit" variant="primary" isLoading={savingStock}>
              Simpan Perubahan Stok
            </Button>
          </div>
        </form>
      </Modal>
      {/* Modal Import Produk / Menu (CSV + Template) */}
      <ProductImportModal
        open={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        existingCategories={categories}
        existingProducts={products}
        onImported={async (summary) => {
          setImportSuccess(summary);
          await loadData();
        }}
      />
    </div>
  );
};
