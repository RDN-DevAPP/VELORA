import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
} from 'lucide-react';
import { Badge, Button, Modal } from '@/components/ui';
import { formatIDR } from '@/lib/format';
import { ipcCreateCategory, ipcUpsertProduct } from '@/lib/ownerLiteTauri';
import {
  downloadProductImportTemplate,
  parseProductImportCsv,
  type ParsedProductImportRow,
} from '@/lib/productImport';
import type { CategoryLiteDto, ProductLiteDto } from '@/types/ownerLite';

export interface ProductImportModalProps {
  open: boolean;
  onClose: () => void;
  existingCategories: CategoryLiteDto[];
  existingProducts: ProductLiteDto[];
  onImported: (summaryMessage: string) => Promise<void> | void;
}

export const ProductImportModal: React.FC<ProductImportModalProps> = ({
  open,
  onClose,
  existingCategories,
  existingProducts,
  onImported,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [rows, setRows] = useState<ParsedProductImportRow[]>([]);
  const [parseErrors, setParseErrors] = useState<string[]>([]);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  const newCategoryNames = useMemo(() => {
    const existingSet = new Set(existingCategories.map((c) => c.name.trim().toLowerCase()));
    const missing = new Set<string>();
    for (const r of rows) {
      if (r.categoryName && !existingSet.has(r.categoryName.toLowerCase())) {
        missing.add(r.categoryName);
      }
    }
    return Array.from(missing);
  }, [existingCategories, rows]);

  const resetState = () => {
    setFileName(null);
    setRows([]);
    setParseErrors([]);
    setImportError(null);
  };

  const handleClose = () => {
    if (importing) return;
    resetState();
    onClose();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setImportError(null);
    setFileName(file.name);
    try {
      const text = await file.text();
      const parsed = parseProductImportCsv(text);
      setRows(parsed.rows);
      setParseErrors(parsed.errors);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Gagal membaca file CSV.');
    }
  };

  const handleRunImport = async () => {
    if (rows.length === 0) return;
    setImporting(true);
    setImportError(null);
    try {
      // 1. Buat kategori baru yang belum ada secara otomatis
      const catMap = new Map<string, string>();
      for (const c of existingCategories) {
        catMap.set(c.name.trim().toLowerCase(), c.id);
      }

      let createdCats = 0;
      for (const catName of newCategoryNames) {
        const created = await ipcCreateCategory(catName);
        catMap.set(created.name.trim().toLowerCase(), created.id);
        createdCats++;
      }

      // 2. Peta produk eksisting (cocokkan berdasarkan SKU atau nama eksak)
      const bySku = new Map<string, ProductLiteDto>();
      const byName = new Map<string, ProductLiteDto>();
      for (const p of existingProducts) {
        if (p.sku.trim()) bySku.set(p.sku.trim().toLowerCase(), p);
        byName.set(p.name.trim().toLowerCase(), p);
      }

      let inserted = 0;
      let updated = 0;

      for (const r of rows) {
        const existing =
          (r.sku ? bySku.get(r.sku.toLowerCase()) : undefined) ??
          byName.get(r.name.toLowerCase());
        const categoryId = r.categoryName
          ? (catMap.get(r.categoryName.toLowerCase()) ?? null)
          : (existing?.categoryId ?? null);

        await ipcUpsertProduct({
          id: existing?.id,
          categoryId,
          sku: r.sku,
          name: r.name,
          price: r.price,
          costPrice: r.costPrice,
          stock: r.stock,
          isActive: r.isActive,
        });

        if (existing) {
          updated++;
        } else {
          inserted++;
        }
      }

      const summary = `Berhasil mengimpor ${rows.length} produk (${inserted} baru, ${updated} diperbarui${
        createdCats > 0 ? `, ${createdCats} kategori baru` : ''
      }).`;
      resetState();
      await onImported(summary);
      onClose();
    } catch (err) {
      setImportError(err instanceof Error ? err.message : String(err));
    } finally {
      setImporting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="Import Data Menu & Produk (CSV)"
      description="Tambahkan atau perbarui puluhan menu sekaligus menggunakan file template CSV/Excel."
      maxWidthClass="max-w-2xl"
      footer={
        <>
          <Button variant="outline" onClick={handleClose} disabled={importing}>
            Batal
          </Button>
          <Button
            variant="primary"
            disabled={rows.length === 0 || importing}
            isLoading={importing}
            leftIcon={<Upload className="h-4 w-4" />}
            onClick={() => void handleRunImport()}
          >
            {importing ? 'Mengimpor...' : `Import ${rows.length} Produk`}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {/* Langkah 1: Unduh Template */}
        <div className="p-3.5 rounded-[12px] bg-velora-teal-soft/70 border border-velora-teal/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <FileSpreadsheet className="h-5 w-5 text-velora-teal shrink-0 mt-0.5" />
            <div className="text-xs min-w-0">
              <p className="font-bold text-velora-navy">1. Unduh Template CSV VELORA</p>
              <p className="text-velora-slate mt-0.5">
                Buka di Excel / Google Sheets, isi daftar menu Anda, lalu simpan sebagai{' '}
                <strong>.CSV</strong> (mendukung pemisah koma maupun titik koma).
              </p>
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            className="shrink-0"
            leftIcon={<Download className="h-4 w-4" />}
            onClick={downloadProductImportTemplate}
          >
            Unduh Template
          </Button>
        </div>

        {/* Langkah 2: Pilih File CSV */}
        <div className="p-4 rounded-[12px] border-2 border-dashed border-velora-border bg-velora-cloud/60 text-center space-y-2.5">
          <p className="text-xs font-bold text-velora-navy">
            2. Unggah File CSV Daftar Produk / Menu
          </p>
          <p className="text-[11px] text-velora-muted">
            Kolom: <code>sku</code>, <code>nama_produk</code>*, <code>kategori</code>,{' '}
            <code>harga_jual</code>*, <code>harga_modal</code>, <code>stok</code>, <code>aktif</code>
          </p>
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv,text/plain"
            onChange={handleFileChange}
            className="hidden"
          />
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Upload className="h-4 w-4" />}
              onClick={() => fileInputRef.current?.click()}
            >
              {fileName ? 'Ganti File CSV' : 'Pilih File CSV'}
            </Button>
            {fileName && (
              <Badge variant="blue" size="sm">
                {fileName}
              </Badge>
            )}
          </div>
        </div>

        {importError && (
          <div className="p-3 rounded-[10px] bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700 flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{importError}</span>
          </div>
        )}

        {parseErrors.length > 0 && (
          <div className="p-3 rounded-[10px] bg-amber-50 border border-amber-200 text-xs text-amber-800 space-y-1">
            <p className="font-bold flex items-center gap-1.5">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              Peringatan Validasi ({parseErrors.length}):
            </p>
            <ul className="list-disc pl-5 space-y-0.5 max-h-24 overflow-y-auto">
              {parseErrors.slice(0, 10).map((err, i) => (
                <li key={i}>{err}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Pratinjau Data */}
        {rows.length > 0 && (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-velora-navy">
                <CheckCircle2 className="h-4 w-4 text-velora-teal" />
                <span>Siap diimpor: {rows.length} produk</span>
              </div>
              {newCategoryNames.length > 0 && (
                <Badge variant="teal" size="sm">
                  +{newCategoryNames.length} kategori baru otomatis
                </Badge>
              )}
            </div>

            <div className="rounded-[10px] border border-velora-border overflow-x-auto max-h-56 overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-velora-cloud border-b border-velora-border text-[10px] uppercase tracking-wider text-velora-muted">
                    <th className="py-2 px-3">SKU</th>
                    <th className="py-2 px-3">Nama Produk</th>
                    <th className="py-2 px-3">Kategori</th>
                    <th className="py-2 px-3 text-right">Harga Jual</th>
                    <th className="py-2 px-3 text-right">Stok</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-velora-border/70">
                  {rows.slice(0, 50).map((r) => (
                    <tr key={`${r.rowNumber}-${r.name}`}>
                      <td className="py-2 px-3 font-mono text-[11px] text-velora-muted">
                        {r.sku || '-'}
                      </td>
                      <td className="py-2 px-3 font-semibold text-velora-navy">{r.name}</td>
                      <td className="py-2 px-3 text-velora-slate">{r.categoryName || '-'}</td>
                      <td className="py-2 px-3 text-right font-bold text-velora-teal tabular-nums-velora">
                        {formatIDR(r.price)}
                      </td>
                      <td className="py-2 px-3 text-right tabular-nums-velora">{r.stock}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {rows.length > 50 && (
              <p className="text-[11px] text-velora-muted text-right">
                Menampilkan 50 baris pertama dari total {rows.length} produk.
              </p>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
};
