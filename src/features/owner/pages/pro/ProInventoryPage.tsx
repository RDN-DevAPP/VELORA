import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ClipboardCheck,
  FlaskConical,
  Layers,
  Pencil,
  Plus,
  Save,
  Trash2,
} from 'lucide-react';
import { Badge, Button, Card, Input, Modal } from '@/components/ui';
import { formatIDR, formatPercent } from '@/lib/format';
import { ipcListProducts } from '@/lib/ownerLiteTauri';
import {
  ipcGetProductRecipe,
  ipcListIngredients,
  ipcRecordStockOpname,
  ipcSaveProductRecipe,
  ipcUpsertIngredient,
} from '@/lib/ownerProTauri';
import { useAppStore } from '@/store/useAppStore';
import type { ProductLiteDto } from '@/types/ownerLite';
import type { IngredientDto, ProductRecipeDto } from '@/types/ownerPro';

interface DraftRecipeRow {
  ingredientId: string;
  qtyUsed: string;
}

export const ProInventoryPage: React.FC = () => {
  const { selectedOutletId } = useAppStore();
  const outletParam = selectedOutletId === 'all' ? undefined : selectedOutletId;

  const [activeTab, setActiveTab] = useState<'ingredients' | 'recipes'>('ingredients');
  const [ingredients, setIngredients] = useState<IngredientDto[]>([]);
  const [products, setProducts] = useState<ProductLiteDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Modal Bahan Baku
  const [ingModalOpen, setIngModalOpen] = useState(false);
  const [editingIng, setEditingIng] = useState<IngredientDto | null>(null);
  const [ingName, setIngName] = useState('');
  const [ingUnit, setIngUnit] = useState('gram');
  const [ingStock, setIngStock] = useState('0');
  const [ingCost, setIngCost] = useState('0');
  const [savingIng, setSavingIng] = useState(false);

  // Modal Stock Opname
  const [opnameTarget, setOpnameTarget] = useState<IngredientDto | null>(null);
  const [actualStock, setActualStock] = useState('');
  const [opnameNote, setOpnameNote] = useState('');
  const [savingOpname, setSavingOpname] = useState(false);

  // Tab Resep & HPP Produk
  const [selectedProductId, setSelectedProductId] = useState('');
  const [recipeData, setRecipeData] = useState<ProductRecipeDto | null>(null);
  const [draftRows, setDraftRows] = useState<DraftRecipeRow[]>([]);
  const [savingRecipe, setSavingRecipe] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ings, prods] = await Promise.all([
        ipcListIngredients(outletParam),
        ipcListProducts({ outletId: outletParam }),
      ]);
      setIngredients(ings);
      setProducts(prods);
      if (prods.length > 0 && !selectedProductId) {
        setSelectedProductId(prods[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [outletParam, selectedProductId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const loadRecipe = useCallback(async (productId: string) => {
    if (!productId) return;
    try {
      const rec = await ipcGetProductRecipe(productId);
      setRecipeData(rec);
      setDraftRows(
        rec.items.map((i) => ({
          ingredientId: i.ingredientId,
          qtyUsed: String(i.qtyUsed),
        }))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'recipes' && selectedProductId) {
      void loadRecipe(selectedProductId);
    }
  }, [activeTab, selectedProductId, loadRecipe]);

  const openAddIngredient = () => {
    setEditingIng(null);
    setIngName('');
    setIngUnit('gram');
    setIngStock('0');
    setIngCost('0');
    setIngModalOpen(true);
  };

  const openEditIngredient = (ing: IngredientDto) => {
    setEditingIng(ing);
    setIngName(ing.name);
    setIngUnit(ing.unit);
    setIngStock(String(ing.stock));
    setIngCost(String(ing.costPerUnit));
    setIngModalOpen(true);
  };

  const handleSaveIngredient = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingIng(true);
    setError(null);
    try {
      await ipcUpsertIngredient({
        id: editingIng?.id,
        outletId: outletParam,
        name: ingName.trim(),
        unit: ingUnit.trim(),
        stock: Number.parseFloat(ingStock || '0') || 0,
        costPerUnit: Number.parseFloat(ingCost || '0') || 0,
      });
      setIngModalOpen(false);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingIng(false);
    }
  };

  const handleSaveOpname = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!opnameTarget) return;
    setSavingOpname(true);
    setError(null);
    try {
      const res = await ipcRecordStockOpname({
        outletId: opnameTarget.outletId,
        itemType: 'ingredient',
        itemId: opnameTarget.id,
        actualStock: Number.parseFloat(actualStock || '0') || 0,
        note: opnameNote.trim() || 'Stock Opname bahan baku',
      });
      setOpnameTarget(null);
      setSuccessMsg(
        `Stock Opname dicatat! Selisih: ${res.variance > 0 ? '+' : ''}${res.variance} ${opnameTarget.unit}.`
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingOpname(false);
    }
  };

  const handleSaveRecipe = async () => {
    if (!selectedProductId) return;
    setSavingRecipe(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const items = draftRows
        .filter((r) => r.ingredientId && Number.parseFloat(r.qtyUsed) > 0)
        .map((r) => ({
          ingredientId: r.ingredientId,
          qtyUsed: Number.parseFloat(r.qtyUsed),
        }));
      const saved = await ipcSaveProductRecipe(selectedProductId, items);
      setRecipeData(saved);
      setSuccessMsg(
        `Resep "${saved.productName}" tersimpan! HPP diperbarui otomatis menjadi ${formatIDR(saved.computedHpp)}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingRecipe(false);
    }
  };

  // Estimasi real-time HPP & Margin dari draftRows
  const liveHpp = draftRows.reduce((sum, row) => {
    const ing = ingredients.find((i) => i.id === row.ingredientId);
    const qty = Number.parseFloat(row.qtyUsed || '0') || 0;
    return sum + (ing ? ing.costPerUnit * qty : 0);
  }, 0);
  const selectedProduct = products.find((p) => p.id === selectedProductId);
  const sellingPrice = selectedProduct?.price ?? recipeData?.sellingPrice ?? 0;
  const liveMargin = sellingPrice - liveHpp;
  const liveMarginPct = sellingPrice > 0 ? (liveMargin / sellingPrice) * 100 : 0;

  return (
    <div className="space-y-5">
      {/* Tab Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-[12px] bg-white border border-velora-border">
          <button
            type="button"
            onClick={() => setActiveTab('ingredients')}
            className={`px-4 py-2 rounded-[9px] text-xs font-bold inline-flex items-center gap-1.5 ${
              activeTab === 'ingredients'
                ? 'bg-velora-navy text-white'
                : 'text-velora-slate hover:bg-velora-cloud'
            }`}
          >
            <Layers className="h-4 w-4" />
            Bahan Baku ({ingredients.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('recipes')}
            className={`px-4 py-2 rounded-[9px] text-xs font-bold inline-flex items-center gap-1.5 ${
              activeTab === 'recipes'
                ? 'bg-velora-navy text-white'
                : 'text-velora-slate hover:bg-velora-cloud'
            }`}
          >
            <FlaskConical className="h-4 w-4" />
            Resep & HPP Produk
          </button>
        </div>

        {activeTab === 'ingredients' && (
          <Button variant="primary" leftIcon={<Plus className="h-4 w-4" />} onClick={openAddIngredient}>
            + Tambah Bahan Baku
          </Button>
        )}
      </div>

      {error && (
        <div className="p-3.5 rounded-[12px] bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {successMsg && (
        <div className="p-3.5 rounded-[12px] bg-velora-teal-soft border border-velora-teal/30 text-xs text-[#0B806B] font-semibold">
          {successMsg}
        </div>
      )}

      {/* TAB 1: BAHAN BAKU */}
      {activeTab === 'ingredients' ? (
        <Card elevated padding="none" className="overflow-hidden">
          {loading ? (
            <div className="py-12 text-center text-xs text-velora-muted">Memuat bahan baku...</div>
          ) : ingredients.length === 0 ? (
            <div className="py-12 text-center text-xs text-velora-muted">
              Belum ada bahan baku. Tambahkan bahan baku (misal Biji Kopi, Susu UHT, Gula Aren)
              untuk menyusun resep & HPP otomatis.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-velora-cloud/80 border-b border-velora-border text-[11px] font-bold uppercase tracking-wider text-velora-muted">
                    <th className="py-3.5 px-4">Nama Bahan Baku</th>
                    <th className="py-3.5 px-4">Satuan</th>
                    <th className="py-3.5 px-4 text-right">Stok Tersedia</th>
                    <th className="py-3.5 px-4 text-right">Harga / Satuan</th>
                    <th className="py-3.5 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-velora-border/70 text-xs">
                  {ingredients.map((ing) => (
                    <tr key={ing.id} className="hover:bg-velora-cloud/40">
                      <td className="py-3.5 px-4 font-bold text-velora-navy">{ing.name}</td>
                      <td className="py-3.5 px-4">
                        <Badge variant="neutral" size="sm">
                          {ing.unit}
                        </Badge>
                      </td>
                      <td className="py-3.5 px-4 text-right font-display font-bold text-velora-navy tabular-nums-velora">
                        {ing.stock} {ing.unit}
                      </td>
                      <td className="py-3.5 px-4 text-right tabular-nums-velora">
                        {formatIDR(ing.costPerUnit)} / {ing.unit}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            variant="outline"
                            size="sm"
                            leftIcon={<ClipboardCheck className="h-3.5 w-3.5" />}
                            onClick={() => {
                              setOpnameTarget(ing);
                              setActualStock(String(ing.stock));
                              setOpnameNote('');
                            }}
                          >
                            Stock Opname
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            leftIcon={<Pencil className="h-3.5 w-3.5" />}
                            onClick={() => openEditIngredient(ing)}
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
      ) : (
        /* TAB 2: RESEP & HPP PRODUK */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <Card elevated padding="lg" className="lg:col-span-8 space-y-4">
            <div>
              <label className="block text-xs font-bold text-velora-navy mb-1.5">
                Pilih Produk untuk Diatur Resepnya (BOM)
              </label>
              <select
                value={selectedProductId}
                onChange={(e) => setSelectedProductId(e.target.value)}
                className="w-full h-11 px-3.5 rounded-[10px] border border-velora-border bg-white text-sm font-semibold text-velora-navy"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} — Harga Jual {formatIDR(p.price)}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-velora-navy">Komposisi Bahan Baku</span>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={ingredients.length === 0}
                  leftIcon={<Plus className="h-3.5 w-3.5" />}
                  onClick={() =>
                    setDraftRows((prev) => [
                      ...prev,
                      { ingredientId: ingredients[0]?.id ?? '', qtyUsed: '1' },
                    ])
                  }
                >
                  + Baris Bahan
                </Button>
              </div>

              {draftRows.length === 0 ? (
                <p className="py-6 text-center text-xs text-velora-muted border border-dashed border-velora-border rounded-[10px]">
                  Belum ada komposisi bahan baku untuk produk ini.
                </p>
              ) : (
                draftRows.map((row, idx) => {
                  const matchedIng = ingredients.find((i) => i.id === row.ingredientId);
                  const lineCost =
                    (matchedIng?.costPerUnit ?? 0) * (Number.parseFloat(row.qtyUsed || '0') || 0);
                  return (
                    <div
                      key={idx}
                      className="grid grid-cols-12 gap-2 items-center p-2.5 rounded-[10px] bg-velora-cloud border border-velora-border"
                    >
                      <div className="col-span-5">
                        <select
                          value={row.ingredientId}
                          onChange={(e) =>
                            setDraftRows((prev) =>
                              prev.map((r, i) =>
                                i === idx ? { ...r, ingredientId: e.target.value } : r
                              )
                            )
                          }
                          className="w-full h-10 px-2.5 rounded-[8px] border border-velora-border bg-white text-xs font-semibold text-velora-navy"
                        >
                          {ingredients.map((ing) => (
                            <option key={ing.id} value={ing.id}>
                              {ing.name} ({ing.unit})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="col-span-3">
                        <input
                          type="number"
                          step="0.1"
                          min="0"
                          value={row.qtyUsed}
                          onChange={(e) =>
                            setDraftRows((prev) =>
                              prev.map((r, i) => (i === idx ? { ...r, qtyUsed: e.target.value } : r))
                            )
                          }
                          className="w-full h-10 px-2.5 rounded-[8px] border border-velora-border bg-white text-xs font-bold text-right tabular-nums-velora"
                        />
                      </div>
                      <div className="col-span-3 text-right text-xs font-bold text-velora-navy tabular-nums-velora">
                        {formatIDR(Math.round(lineCost))}
                      </div>
                      <div className="col-span-1 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            setDraftRows((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="pt-2 flex justify-end">
              <Button
                variant="primary"
                isLoading={savingRecipe}
                disabled={!selectedProductId}
                leftIcon={<Save className="h-4 w-4" />}
                onClick={() => void handleSaveRecipe()}
              >
                Simpan Resep & Perbarui HPP
              </Button>
            </div>
          </Card>

          {/* Kartu Analisis Margin Real-Time */}
          <Card elevated padding="lg" className="lg:col-span-4 space-y-4 h-fit">
            <h3 className="font-display text-base font-extrabold text-velora-navy">
              Kalkulasi HPP & Margin
            </h3>
            <div className="space-y-3 text-xs tabular-nums-velora">
              <div className="flex justify-between py-2 border-b border-velora-border">
                <span className="text-velora-muted">Harga Jual</span>
                <strong className="text-velora-navy">{formatIDR(sellingPrice)}</strong>
              </div>
              <div className="flex justify-between py-2 border-b border-velora-border">
                <span className="text-velora-muted">Estimasi HPP (COGS)</span>
                <strong className="text-amber-700">{formatIDR(Math.round(liveHpp))}</strong>
              </div>
              <div className="flex justify-between py-2 border-b border-velora-border">
                <span className="text-velora-muted">Laba Kotor / Porsi</span>
                <strong className="text-velora-navy">{formatIDR(Math.round(liveMargin))}</strong>
              </div>
              <div className="p-4 rounded-[12px] bg-velora-cloud text-center">
                <span className="text-[11px] font-semibold text-velora-muted block">
                  Margin Keuntungan
                </span>
                <p
                  className={`font-display text-3xl font-extrabold mt-1 ${
                    liveMarginPct >= 40
                      ? 'text-velora-teal'
                      : liveMarginPct >= 20
                      ? 'text-velora-blue'
                      : 'text-rose-600'
                  }`}
                >
                  {formatPercent(liveMarginPct)}
                </p>
              </div>
            </div>
            <p className="text-[11px] text-velora-muted leading-relaxed">
              Setiap transaksi penjualan produk ini di Mode Pro akan otomatis memotong stok bahan
              baku sesuai komposisi di atas.
            </p>
          </Card>
        </div>
      )}

      {/* Modal Bahan Baku */}
      <Modal
        open={ingModalOpen}
        onClose={() => setIngModalOpen(false)}
        title={editingIng ? 'Edit Bahan Baku' : 'Tambah Bahan Baku Baru'}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSaveIngredient} className="space-y-4">
          <Input
            label="Nama Bahan Baku *"
            placeholder="Misal: Susu UHT Full Cream"
            value={ingName}
            onChange={(e) => setIngName(e.target.value)}
            required
          />
          <div className="grid grid-cols-3 gap-3">
            <Input
              label="Satuan *"
              placeholder="ml / gram / pcs"
              value={ingUnit}
              onChange={(e) => setIngUnit(e.target.value)}
              required
            />
            <Input
              label="Stok *"
              type="number"
              step="0.1"
              min="0"
              value={ingStock}
              onChange={(e) => setIngStock(e.target.value)}
              className="tabular-nums-velora"
              required
            />
            <Input
              label="Harga / Satuan (Rp) *"
              type="number"
              step="0.1"
              min="0"
              value={ingCost}
              onChange={(e) => setIngCost(e.target.value)}
              className="tabular-nums-velora"
              required
            />
          </div>
          <div className="pt-2 flex justify-end gap-2.5">
            <Button variant="outline" onClick={() => setIngModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit" variant="primary" isLoading={savingIng}>
              Simpan Bahan Baku
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Stock Opname */}
      <Modal
        open={Boolean(opnameTarget)}
        onClose={() => setOpnameTarget(null)}
        title={`Stock Opname: ${opnameTarget?.name ?? ''}`}
        description={`Stok sistem saat ini: ${opnameTarget?.stock ?? 0} ${opnameTarget?.unit ?? ''}`}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSaveOpname} className="space-y-4">
          <Input
            label={`Stok Fisik Aktual (${opnameTarget?.unit ?? ''}) *`}
            type="number"
            step="0.1"
            min="0"
            value={actualStock}
            onChange={(e) => setActualStock(e.target.value)}
            className="text-lg font-bold tabular-nums-velora"
            required
          />
          <Input
            label="Catatan Selisih"
            placeholder="Misal: Susut penyeduhan / tumpah"
            value={opnameNote}
            onChange={(e) => setOpnameNote(e.target.value)}
          />
          <div className="pt-2 flex justify-end gap-2.5">
            <Button variant="outline" onClick={() => setOpnameTarget(null)}>
              Batal
            </Button>
            <Button type="submit" variant="primary" isLoading={savingOpname}>
              Simpan Opname
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
