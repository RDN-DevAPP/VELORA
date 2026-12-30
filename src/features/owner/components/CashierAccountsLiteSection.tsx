import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, KeyRound, Pencil, Plus, ShieldCheck, UserCheck } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Modal,
} from '@/components/ui';
import { ipcListCashiersLite, ipcUpsertCashierLite } from '@/lib/ownerLiteTauri';
import type { CashierAccountLiteDto } from '@/types/ownerLite';

export const CashierAccountsLiteSection: React.FC = () => {
  const [accounts, setAccounts] = useState<CashierAccountLiteDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Modal Tambah/Edit Kasir
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CashierAccountLiteDto | null>(null);
  const [name, setName] = useState('');
  const [pin, setPin] = useState('');
  const [maxDiscount, setMaxDiscount] = useState('10');
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadAccounts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await ipcListCashiersLite();
      setAccounts(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAccounts();
  }, [loadAccounts]);

  const openAdd = () => {
    setEditing(null);
    setName('');
    setPin('');
    setMaxDiscount('10');
    setIsActive(true);
    setModalOpen(true);
  };

  const openEdit = (acc: CashierAccountLiteDto) => {
    setEditing(acc);
    setName(acc.name);
    setPin('');
    setMaxDiscount(String(acc.maxDiscountPercent));
    setIsActive(acc.isActive);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await ipcUpsertCashierLite({
        id: editing?.id,
        name: name.trim(),
        pin: pin.trim() || undefined,
        isActive,
        maxDiscountPercent: Number.parseFloat(maxDiscount || '0') || 0,
      });
      setModalOpen(false);
      await loadAccounts();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card elevated padding="lg">
      <CardHeader>
        <div>
          <CardTitle>Akun Kasir (Mode Lite)</CardTitle>
          <CardDescription>
            Buat akun kasir beserta PIN login (4–6 digit) dan batas diskon dasar. Akun otomatis
            tersinkronisasi ke perangkat Kasir saat bootstrap.
          </CardDescription>
        </div>
        <Button variant="primary" size="sm" leftIcon={<Plus className="h-4 w-4" />} onClick={openAdd}>
          + Tambah Kasir
        </Button>
      </CardHeader>

      {error && (
        <div className="mb-4 p-3 rounded-[10px] bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <p className="py-6 text-center text-xs text-velora-muted">Memuat daftar akun kasir...</p>
      ) : (
        <div className="divide-y divide-velora-border/70">
          {accounts.map((acc) => {
            const isOwner = acc.role === 'owner';
            return (
              <div
                key={acc.id}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <div className="flex items-center gap-3">
                  <div
                    className={`h-9 w-9 rounded-lg flex items-center justify-center shrink-0 ${
                      isOwner
                        ? 'bg-velora-navy text-velora-teal'
                        : 'bg-velora-cloud text-velora-navy'
                    }`}
                  >
                    {isOwner ? <ShieldCheck className="h-4 w-4" /> : <UserCheck className="h-4 w-4" />}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-velora-navy">{acc.name}</span>
                      <Badge variant={isOwner ? 'navy' : 'blue'} size="sm">
                        {isOwner ? 'OWNER' : 'KASIR'}
                      </Badge>
                      <Badge variant={acc.isActive ? 'teal' : 'neutral'} size="sm">
                        {acc.isActive ? 'Aktif' : 'Nonaktif'}
                      </Badge>
                    </div>
                    <p className="text-[11px] text-velora-muted tabular-nums-velora mt-0.5">
                      Batas Diskon Maksimal: {acc.maxDiscountPercent}%
                    </p>
                  </div>
                </div>

                {!isOwner && (
                  <Button
                    variant="outline"
                    size="sm"
                    leftIcon={<Pencil className="h-3.5 w-3.5" />}
                    onClick={() => openEdit(acc)}
                  >
                    Edit / PIN
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Akun Kasir: ${editing.name}` : 'Tambah Akun Kasir Baru'}
        description="PIN di-hash secara aman dan digunakan untuk login di layar VELORA POS."
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <Input
            label="Nama Kasir *"
            placeholder="Contoh: Rina Sari"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />

          <Input
            label={editing ? 'PIN Baru (Kosongkan jika tidak diubah)' : 'PIN Login Kasir (4–6 Digit) *'}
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

          <Input
            label="Batas Diskon Maksimal (%)"
            type="number"
            min="0"
            max="100"
            value={maxDiscount}
            onChange={(e) => setMaxDiscount(e.target.value)}
            className="tabular-nums-velora"
          />

          <label className="flex items-center gap-2.5 text-xs font-semibold text-velora-navy cursor-pointer">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="h-4 w-4 rounded text-velora-teal"
            />
            Akun Kasir Aktif (dapat login ke POS)
          </label>

          <div className="pt-2 flex justify-end gap-2.5">
            <Button variant="outline" onClick={() => setModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit" variant="primary" isLoading={saving}>
              Simpan Akun Kasir
            </Button>
          </div>
        </form>
      </Modal>
    </Card>
  );
};
