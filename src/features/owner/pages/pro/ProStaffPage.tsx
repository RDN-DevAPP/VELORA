import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  KeyRound,
  Pencil,
  Plus,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { Badge, Button, Card, Input, Modal } from '@/components/ui';
import { formatIDR } from '@/lib/format';
import { getPresetDateBounds } from '@/lib/ownerLiteTauri';
import {
  ipcGetStaffPerformance,
  ipcListOutlets,
  ipcListStaffPro,
  ipcUpsertStaffPro,
} from '@/lib/ownerProTauri';
import { useAppStore } from '@/store/useAppStore';
import type {
  GranularPermissionsDto,
  OutletProDto,
  StaffPerformanceDto,
  StaffProDto,
} from '@/types/ownerPro';

export const ProStaffPage: React.FC = () => {
  const { selectedOutletId } = useAppStore();
  const outletOpt = selectedOutletId === 'all' ? null : selectedOutletId;

  const [staff, setStaff] = useState<StaffProDto[]>([]);
  const [outlets, setOutlets] = useState<OutletProDto[]>([]);
  const [perf, setPerf] = useState<StaffPerformanceDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Modal Tambah/Edit Staf
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<StaffProDto | null>(null);
  const [name, setName] = useState('');
  const [outletId, setOutletId] = useState('');
  const [pin, setPin] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [perms, setPerms] = useState<GranularPermissionsDto>({
    maxDiscountPercent: 10,
    allowVoidWithoutOwnerPin: false,
    allowShiftPettyCash: true,
    allowReprint: true,
  });
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const bounds = getPresetDateBounds('month');
      const [st, outs, pf] = await Promise.all([
        ipcListStaffPro(outletOpt),
        ipcListOutlets(),
        ipcGetStaffPerformance({ outletId: outletOpt, ...bounds }),
      ]);
      setStaff(st);
      setOutlets(outs);
      setPerf(pf);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [outletOpt]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openAdd = () => {
    setEditing(null);
    setName('');
    setOutletId(outletOpt ?? outlets[0]?.id ?? '');
    setPin('');
    setIsActive(true);
    setPerms({
      maxDiscountPercent: 10,
      allowVoidWithoutOwnerPin: false,
      allowShiftPettyCash: true,
      allowReprint: true,
    });
    setModalOpen(true);
  };

  const openEdit = (s: StaffProDto) => {
    setEditing(s);
    setName(s.name);
    setOutletId(s.outletId);
    setPin('');
    setIsActive(s.isActive);
    setPerms(s.permissions);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await ipcUpsertStaffPro({
        id: editing?.id,
        outletId,
        name: name.trim(),
        pin: pin.trim() || undefined,
        isActive,
        permissions: perms,
      });
      setModalOpen(false);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-extrabold text-velora-navy">
            Karyawan & Hak Akses Granular
          </h2>
          <p className="text-xs text-velora-muted">
            Atur penugasan cabang, batas diskon, izin void, kas kecil, dan pantau performa kasir.
          </p>
        </div>
        <Button variant="primary" leftIcon={<Plus className="h-4 w-4" />} onClick={openAdd}>
          + Tambah Karyawan
        </Button>
      </div>

      {error && (
        <div className="p-3.5 rounded-[12px] bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Daftar Staf & Hak Akses */}
      <Card elevated padding="none" className="overflow-hidden">
        <div className="px-5 py-4 border-b border-velora-border flex items-center gap-2">
          <Users className="h-4 w-4 text-velora-teal" />
          <h3 className="font-display text-sm font-extrabold text-velora-navy">
            Daftar Staf Lintas Outlet ({staff.length})
          </h3>
        </div>

        {loading ? (
          <div className="py-10 text-center text-xs text-velora-muted">Memuat daftar staf...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-velora-cloud/80 border-b border-velora-border text-[11px] font-bold uppercase tracking-wider text-velora-muted">
                  <th className="py-3 px-4">Nama & Peran</th>
                  <th className="py-3 px-4">Cabang</th>
                  <th className="py-3 px-4">Hak Akses Granular</th>
                  <th className="py-3 px-4 text-center">Status</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-velora-border/70 text-xs">
                {staff.map((s) => {
                  const isOwner = s.role === 'owner';
                  return (
                    <tr key={s.id} className="hover:bg-velora-cloud/40">
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-velora-navy">{s.name}</span>
                          <Badge variant={isOwner ? 'navy' : 'blue'} size="sm">
                            {s.role.toUpperCase()}
                          </Badge>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-velora-slate">{s.outletName}</td>
                      <td className="py-3.5 px-4">
                        <div className="flex flex-wrap gap-1.5">
                          <Badge variant="neutral" size="sm" className="tabular-nums-velora">
                            Diskon ≤ {s.permissions.maxDiscountPercent}%
                          </Badge>
                          {s.permissions.allowShiftPettyCash && (
                            <Badge variant="teal" size="sm">
                              Kas Kecil
                            </Badge>
                          )}
                          {s.permissions.allowReprint && (
                            <Badge variant="blue" size="sm">
                              Reprint
                            </Badge>
                          )}
                          {s.permissions.allowVoidWithoutOwnerPin && (
                            <Badge variant="amber" size="sm">
                              Void Mandiri
                            </Badge>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <Badge variant={s.isActive ? 'teal' : 'neutral'} size="sm">
                          {s.isActive ? 'Aktif' : 'Nonaktif'}
                        </Badge>
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        {isOwner ? (
                          <span className="inline-flex items-center gap-1 text-[11px] text-velora-muted">
                            <ShieldCheck className="h-3.5 w-3.5 text-velora-teal" /> Akses Penuh
                          </span>
                        ) : (
                          <Button
                            variant="outline"
                            size="sm"
                            leftIcon={<Pencil className="h-3.5 w-3.5" />}
                            onClick={() => openEdit(s)}
                          >
                            Atur Akses
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Tabel Performa Kasir (Bulan Ini) */}
      <Card elevated padding="none" className="overflow-hidden">
        <div className="px-5 py-4 border-b border-velora-border flex items-center gap-2">
          <Award className="h-4 w-4 text-velora-blue" />
          <h3 className="font-display text-sm font-extrabold text-velora-navy">
            Performa Kasir (Bulan Ini)
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-velora-cloud/80 border-b border-velora-border text-[11px] font-bold uppercase tracking-wider text-velora-muted">
                <th className="py-3 px-4">Kasir</th>
                <th className="py-3 px-4">Cabang</th>
                <th className="py-3 px-4 text-right">Transaksi Lunas</th>
                <th className="py-3 px-4 text-right">Total Omzet Bersih</th>
                <th className="py-3 px-4 text-right">Void / Refund</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-velora-border/70 text-xs tabular-nums-velora">
              {perf.map((p) => (
                <tr key={p.cashierId} className="hover:bg-velora-cloud/40">
                  <td className="py-3.5 px-4 font-bold text-velora-navy">{p.cashierName}</td>
                  <td className="py-3.5 px-4 text-velora-slate">{p.outletName}</td>
                  <td className="py-3.5 px-4 text-right font-semibold">{p.txCount}</td>
                  <td className="py-3.5 px-4 text-right font-display font-extrabold text-velora-teal">
                    {formatIDR(p.totalNetSales)}
                  </td>
                  <td className="py-3.5 px-4 text-right">
                    <Badge variant={p.voidCount > 0 ? 'danger' : 'neutral'} size="sm">
                      {p.voidCount}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Modal Tambah / Edit Staf & Permissions */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Atur Akses: ${editing.name}` : 'Tambah Karyawan Baru'}
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Nama Karyawan *"
              placeholder="Nama kasir"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
            <div>
              <label className="block text-xs font-semibold text-velora-navy mb-1.5">
                Cabang Outlet *
              </label>
              <select
                value={outletId}
                onChange={(e) => setOutletId(e.target.value)}
                className="w-full h-11 px-3 rounded-[10px] border border-velora-border bg-white text-xs font-semibold text-velora-navy"
              >
                {outlets.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <Input
            label={editing ? 'PIN Baru (Kosongkan jika tetap)' : 'PIN Login (4–6 Digit) *'}
            type="password"
            inputMode="numeric"
            maxLength={6}
            placeholder="••••••"
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
            leftAdornment={<KeyRound className="h-4 w-4" />}
            className="tracking-[0.25em] tabular-nums-velora"
            required={!editing}
          />

          {/* Hak Akses Granular */}
          <div className="p-4 rounded-[12px] bg-velora-cloud border border-velora-border space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-velora-navy">Batas Diskon Maksimal</span>
              <span className="font-display font-extrabold text-velora-blue tabular-nums-velora">
                {perms.maxDiscountPercent}%
              </span>
            </div>
            <input
              type="range"
              min="0"
              max="100"
              step="5"
              value={perms.maxDiscountPercent}
              onChange={(e) =>
                setPerms((p) => ({ ...p, maxDiscountPercent: Number(e.target.value) }))
              }
              className="w-full accent-velora-teal"
            />

            <label className="flex items-center gap-2.5 text-xs font-medium text-velora-navy cursor-pointer">
              <input
                type="checkbox"
                checked={perms.allowShiftPettyCash}
                onChange={(e) =>
                  setPerms((p) => ({ ...p, allowShiftPettyCash: e.target.checked }))
                }
                className="h-4 w-4 rounded text-velora-teal"
              />
              Izinkan pencatatan Kas Kecil Shift
            </label>

            <label className="flex items-center gap-2.5 text-xs font-medium text-velora-navy cursor-pointer">
              <input
                type="checkbox"
                checked={perms.allowReprint}
                onChange={(e) => setPerms((p) => ({ ...p, allowReprint: e.target.checked }))}
                className="h-4 w-4 rounded text-velora-teal"
              />
              Izinkan Cetak Ulang Struk (Salinan)
            </label>

            <label className="flex items-center gap-2.5 text-xs font-medium text-amber-800 cursor-pointer">
              <input
                type="checkbox"
                checked={perms.allowVoidWithoutOwnerPin}
                onChange={(e) =>
                  setPerms((p) => ({ ...p, allowVoidWithoutOwnerPin: e.target.checked }))
                }
                className="h-4 w-4 rounded text-amber-600"
              />
              Izinkan Void tanpa PIN Owner (Perhatian: Risiko Fraud)
            </label>
          </div>

          <label className="flex items-center gap-2.5 text-xs font-semibold text-velora-navy cursor-pointer">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="h-4 w-4 rounded text-velora-teal"
            />
            Akun Aktif
          </label>

          <div className="pt-2 flex justify-end gap-2.5">
            <Button variant="outline" onClick={() => setModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit" variant="primary" isLoading={saving}>
              Simpan Karyawan
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
