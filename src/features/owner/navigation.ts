import type { LucideIcon } from 'lucide-react';
import {
  Activity,
  BookOpen,
  Building2,
  ClipboardList,
  FileBarChart2,
  FlaskConical,
  Landmark,
  LayoutDashboard,
  Package,
  ReceiptText,
  Server,
  Settings,
  Truck,
  Users,
  WalletCards,
} from 'lucide-react';

export type NavGroupId = 'utama' | 'lite' | 'pro' | 'pajak_server';

export interface NavItemConfig {
  id: string;
  label: string;
  path: string;
  icon: LucideIcon;
  group: NavGroupId;
  requiresPro?: boolean;
  phaseHint: string;
  description: string;
  highlights: string[];
}

export interface NavGroupConfig {
  id: NavGroupId;
  title: string;
  items: NavItemConfig[];
}

export const OWNER_NAV_GROUPS: NavGroupConfig[] = [
  {
    id: 'utama',
    title: 'UTAMA',
    items: [
      {
        id: 'dashboard',
        label: 'Dashboard Ringkas',
        path: '/dashboard',
        icon: LayoutDashboard,
        group: 'utama',
        phaseHint: 'Fase 4 (Aktif)',
        description: 'Ringkasan omzet bersih, dana titipan PBJT, tren 7 hari, dan produk terlaris.',
        highlights: [],
      },
      {
        id: 'monitoring-kasir',
        label: 'Monitoring Kasir & Perangkat',
        path: '/monitoring-kasir',
        icon: Activity,
        group: 'utama',
        phaseHint: 'Fase 2 (Aktif)',
        description:
          'Kelola Local Hub Server, pairing QR perangkat Kasir Client, dan cabut akses perangkat di jaringan lokal.',
        highlights: [],
      },
    ],
  },
  {
    id: 'lite',
    title: 'MANAJEMEN LITE',
    items: [
      {
        id: 'produk-stok',
        label: 'Produk & Stok Ringkas',
        path: '/lite/products',
        icon: Package,
        group: 'lite',
        phaseHint: 'Fase 4 (Aktif)',
        description:
          'Kelola kategori, daftar produk, harga jual, HPP dasar, dan penyesuaian stok cepat.',
        highlights: [],
      },
      {
        id: 'buku-kas',
        label: 'Buku Kas Harian',
        path: '/lite/cashbook',
        icon: BookOpen,
        group: 'lite',
        phaseHint: 'Fase 4 (Aktif)',
        description:
          'Catat pengeluaran dan pemasukan operasional harian secara 100% privat lokal.',
        highlights: [],
      },
      {
        id: 'rekap-shift',
        label: 'Rekap Shift & Penjualan',
        path: '/lite/shifts-sales',
        icon: ClipboardList,
        group: 'lite',
        phaseHint: 'Fase 4 (Aktif)',
        description:
          'Evaluasi selisih kas shift, riwayat penjualan per metode bayar, dan ekspor CSV.',
        highlights: [],
      },
    ],
  },
  {
    id: 'pro',
    title: 'MANAJEMEN PRO',
    items: [
      {
        id: 'multi-outlet',
        label: 'Multi-Outlet & Perangkat',
        path: '/pro/outlets',
        icon: Building2,
        group: 'pro',
        requiresPro: true,
        phaseHint: 'Fase 5 (Aktif)',
        description:
          'Kelola beberapa cabang outlet, profil alamat, dan QR Pairing per cabang.',
        highlights: [],
      },
      {
        id: 'bahan-resep',
        label: 'Bahan Baku & Resep (HPP)',
        path: '/pro/inventory',
        icon: FlaskConical,
        group: 'pro',
        requiresPro: true,
        phaseHint: 'Fase 5 (Aktif)',
        description:
          'Kelola stok bahan baku, Stock Opname, komposisi resep (BOM), dan HPP otomatis.',
        highlights: [],
      },
      {
        id: 'supplier-po',
        label: 'Supplier & PO',
        path: '/pro/suppliers',
        icon: Truck,
        group: 'pro',
        requiresPro: true,
        phaseHint: 'Fase 5 (Aktif)',
        description:
          'Kelola pemasok, Purchase Order multi-item, dan penerimaan barang tunai/tempo.',
        highlights: [],
      },
      {
        id: 'laporan-keuangan',
        label: 'Laporan Keuangan',
        path: '/pro/finance',
        icon: FileBarChart2,
        group: 'pro',
        requiresPro: true,
        phaseHint: 'Fase 5 (Aktif)',
        description:
          'Laporan Laba Rugi (P&L) & Arus Kas konsolidasi maupun per cabang secara privat.',
        highlights: [],
      },
      {
        id: 'utang-piutang',
        label: 'Utang & Piutang',
        path: '/pro/debts',
        icon: WalletCards,
        group: 'pro',
        requiresPro: true,
        phaseHint: 'Fase 5 (Aktif)',
        description:
          'Pantau utang supplier & piutang pelanggan, status jatuh tempo, serta riwayat cicilan.',
        highlights: [],
      },
      {
        id: 'karyawan-akses',
        label: 'Karyawan & Akses',
        path: '/pro/staff',
        icon: Users,
        group: 'pro',
        requiresPro: true,
        phaseHint: 'Fase 5 (Aktif)',
        description:
          'Kelola staf lintas outlet, hak akses granular, dan pantau performa penjualan kasir.',
        highlights: [],
      },
    ],
  },
  {
    id: 'pajak_server',
    title: 'PAJAK & SERVER',
    items: [
      {
        id: 'velora-tax',
        label: 'VELORA TAX (PBJT)',
        path: '/tax',
        icon: ReceiptText,
        group: 'pajak_server',
        phaseHint: 'Fase 6 (Aktif)',
        description:
          'Pantau Tax Wallet PBJT, rekap SPTPD bulanan, catat Kode Billing, dan ekspor lampiran CSV.',
        highlights: [],
      },
      {
        id: 'server-pemda',
        label: 'Koneksi Server Pemda',
        path: '/server-sync',
        icon: Landmark,
        group: 'pajak_server',
        phaseHint: 'Fase 6 (Aktif)',
        description:
          'Pairing ke Server Pemda, monitor antrean Selective Sync, dan inspeksi transparansi JSON.',
        highlights: [],
      },
      {
        id: 'pengaturan',
        label: 'Pengaturan Bisnis',
        path: '/pengaturan',
        icon: Settings,
        group: 'pajak_server',
        phaseHint: 'Fase 1 (Aktif)',
        description:
          'Kelola profil usaha, peralihan mode Bisnis Lite ↔ Pro, konfigurasi PBJT, dan info database lokal.',
        highlights: [],
      },
    ],
  },
];

export const ALL_OWNER_NAV_ITEMS: NavItemConfig[] = OWNER_NAV_GROUPS.flatMap((g) => g.items);

export const SERVER_ICON = Server;
