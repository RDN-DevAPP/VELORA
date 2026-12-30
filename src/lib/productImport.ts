export interface ParsedProductImportRow {
  rowNumber: number;
  sku: string;
  name: string;
  categoryName: string;
  price: number;
  costPrice: number;
  stock: number;
  isActive: boolean;
}

export interface ProductImportParseResult {
  rows: ParsedProductImportRow[];
  errors: string[];
}

export const PRODUCT_IMPORT_TEMPLATE_FILENAME = 'template-import-produk-velora.csv';

export const PRODUCT_IMPORT_TEMPLATE_CSV = [
  'sku,nama_produk,kategori,harga_jual,harga_modal,stok,aktif',
  'MNM-001,Kopi Susu Gula Aren,Minuman,22000,9000,50,ya',
  'MNM-002,Es Teh Manis,Minuman,8000,2500,100,ya',
  'MKN-001,Nasi Goreng Spesial,Makanan,32000,15000,30,ya',
  'SNK-001,Kentang Goreng Crispy,Snack,18000,7500,40,ya',
].join('\r\n');

export function downloadProductImportTemplate(): void {
  // Tambahkan UTF-8 BOM agar Microsoft Excel (ID/EN) & Google Sheets membaca kolom dengan rapi
  const blob = new Blob(['\uFEFF' + PRODUCT_IMPORT_TEMPLATE_CSV], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = PRODUCT_IMPORT_TEMPLATE_FILENAME;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function splitCsvLine(line: string, delimiter: ',' | ';'): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function parseNumberField(raw: string, fallback = 0): number {
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  // Bersihkan prefix "Rp", spasi, pemisah ribuan titik bila diikuti 3 digit
  let cleaned = trimmed.replace(/^rp\.?\s*/i, '').replace(/\s+/g, '');
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(cleaned)) {
    cleaned = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(cleaned)) {
    cleaned = cleaned.replace(/,/g, '');
  } else {
    cleaned = cleaned.replace(',', '.');
  }
  const n = Number.parseFloat(cleaned);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function parseBooleanField(raw: string): boolean {
  const val = raw.trim().toLowerCase();
  if (!val) return true;
  if (['0', 'false', 'tidak', 'no', 'nonaktif', 'n'].includes(val)) return false;
  return true;
}

export function parseProductImportCsv(rawText: string): ProductImportParseResult {
  const cleanText = rawText.replace(/^\uFEFF/, '');
  const rawLines = cleanText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (rawLines.length < 2) {
    return {
      rows: [],
      errors: ['File CSV kosong atau hanya berisi header. Unduh template untuk melihat contoh format.'],
    };
  }

  const headerLine = rawLines[0];
  const commaCount = (headerLine.match(/,/g) || []).length;
  const semiCount = (headerLine.match(/;/g) || []).length;
  const delimiter: ',' | ';' = semiCount > commaCount ? ';' : ',';

  const headers = splitCsvLine(headerLine, delimiter).map((h) =>
    h.toLowerCase().replace(/[^a-z0-9_]/g, '')
  );

  const findCol = (aliases: string[]): number =>
    headers.findIndex((h) => aliases.includes(h));

  const idxSku = findCol(['sku', 'kode', 'kode_produk', 'barcode']);
  const idxName = findCol(['nama_produk', 'nama', 'name', 'produk', 'menu', 'nama_menu']);
  const idxCategory = findCol(['kategori', 'category', 'grup', 'jenis']);
  const idxPrice = findCol(['harga_jual', 'harga', 'price', 'tarif']);
  const idxCost = findCol(['harga_modal', 'modal', 'hpp', 'cost', 'cost_price']);
  const idxStock = findCol(['stok', 'stock', 'qty', 'jumlah']);
  const idxActive = findCol(['aktif', 'active', 'is_active', 'status']);

  if (idxName === -1 || idxPrice === -1) {
    return {
      rows: [],
      errors: [
        'Header wajib "nama_produk" dan "harga_jual" tidak ditemukan. Gunakan template CSV VELORA.',
      ],
    };
  }

  const rows: ParsedProductImportRow[] = [];
  const errors: string[] = [];

  for (let i = 1; i < rawLines.length; i++) {
    const cols = splitCsvLine(rawLines[i], delimiter);
    const rowNumber = i + 1;

    const name = (cols[idxName] ?? '').trim();
    if (!name) {
      errors.push(`Baris ${rowNumber}: Nama produk kosong, dilewati.`);
      continue;
    }

    const rawPrice = cols[idxPrice] ?? '';
    const price = parseNumberField(rawPrice, -1);
    if (price < 0) {
      errors.push(`Baris ${rowNumber} (${name}): Harga jual "${rawPrice}" tidak valid, dilewati.`);
      continue;
    }

    const sku = idxSku >= 0 ? (cols[idxSku] ?? '').trim() : '';
    const categoryName = idxCategory >= 0 ? (cols[idxCategory] ?? '').trim() : '';
    const costPrice = idxCost >= 0 ? parseNumberField(cols[idxCost] ?? '', 0) : 0;
    const stock = idxStock >= 0 ? parseNumberField(cols[idxStock] ?? '', 0) : 0;
    const isActive = idxActive >= 0 ? parseBooleanField(cols[idxActive] ?? '') : true;

    rows.push({
      rowNumber,
      sku,
      name,
      categoryName,
      price,
      costPrice,
      stock,
      isActive,
    });
  }

  return { rows, errors };
}
