import React, { useCallback, useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  AlertTriangle,
  Building2,
  MapPin,
  Pencil,
  Phone,
  Plus,
  Power,
  QrCode,
  Smartphone,
} from 'lucide-react';
import { PosModeSelector, getPosModeMeta } from '@/components/pos/PosModeSelector';
import { Badge, Button, Card, Input, Modal } from '@/components/ui';
import {
  ipcListOutlets,
  ipcToggleOutletActive,
  ipcUpsertOutlet,
} from '@/lib/ownerProTauri';
import { ipcGeneratePairingSession } from '@/lib/tauri';
import { useAppStore } from '@/store/useAppStore';
import type { PairingSessionDto, PosMode } from '@/types/app';
import type { OutletProDto } from '@/types/ownerPro';

export const ProOutletsPage: React.FC = () => {
  const { refreshOutlets } = useAppStore();
  const [outlets, setOutlets] = useState<OutletProDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Modal Tambah/Edit Outlet
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<OutletProDto | null>(null);
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [posMode, setPosMode] = useState<PosMode>('fnb');
  const [saving, setSaving] = useState(false);

  // Modal Quick QR Pairing per Cabang
  const [pairingSession, setPairingSession] = useState<PairingSessionDto | null>(null);
  const [generatingQr, setGeneratingQr] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await ipcListOutlets();
      setOutlets(list);
      await refreshOutlets();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [refreshOutlets]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openAdd = () => {
    setEditing(null);
    setName('');
    setAddress('');
    setPhone('');
    setPosMode('fnb');
    setModalOpen(true);
  };

  const openEdit = (o: OutletProDto) => {
    setEditing(o);
    setName(o.name);
    setAddress(o.address);
    setPhone(o.phone);
    setPosMode(o.posMode || 'fnb');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await ipcUpsertOutlet({
        id: editing?.id,
        name: name.trim(),
        address: address.trim(),
        phone: phone.trim(),
        posMode,
        isActive: editing ? editing.isActive : true,
      });
      setModalOpen(false);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (id: string) => {
    setError(null);
    try {
      await ipcToggleOutletActive(id);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleQuickPairing = async (outletId: string) => {
    setGeneratingQr(true);
    setError(null);
    try {
      const session = await ipcGeneratePairingSession(outletId);
      setPairingSession(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setGeneratingQr(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-extrabold text-velora-navy">
            Multi-Outlet & Perangkat Lintas Cabang
          </h2>
          <p className="text-xs text-velora-muted">
            Kelola seluruh cabang usaha Anda dan buat QR Pairing khusus untuk masing-masing cabang.
          </p>
        </div>
        <Button variant="primary" leftIcon={<Plus className="h-4 w-4" />} onClick={openAdd}>
          + Tambah Cabang Outlet
        </Button>
      </div>

      {error && (
        <div className="p-3.5 rounded-[12px] bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <Card className="py-12 text-center text-xs text-velora-muted">Memuat daftar cabang...</Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {outlets.map((o) => (
            <Card elevated key={o.id} className="flex flex-col justify-between gap-4">
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="h-10 w-10 rounded-xl bg-velora-navy text-velora-teal flex items-center justify-center shrink-0">
                      <Building2 className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="font-display text-base font-extrabold text-velora-navy">
                        {o.name}
                      </h3>
                      <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                        <Badge variant={o.isActive ? 'teal' : 'neutral'} size="sm">
                          {o.isActive ? 'Aktif' : 'Nonaktif'}
                        </Badge>
                        <Badge variant="navy" size="sm">
                          {getPosModeMeta(o.posMode).label}
                        </Badge>
                        <Badge variant="blue" size="sm" className="tabular-nums-velora">
                          <Smartphone className="h-3 w-3" />
                          {o.activeDevicesCount} Perangkat
                        </Badge>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="text-xs text-velora-slate space-y-1 pt-1">
                  <p className="flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-velora-muted shrink-0" />
                    <span>{o.address || 'Alamat belum diisi'}</span>
                  </p>
                  <p className="flex items-center gap-1.5">
                    <Phone className="h-3.5 w-3.5 text-velora-muted shrink-0" />
                    <span>{o.phone || 'Telepon belum diisi'}</span>
                  </p>
                </div>
              </div>

              <div className="pt-3 border-t border-velora-border flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Button
                    variant="outline"
                    size="sm"
                    leftIcon={<Pencil className="h-3.5 w-3.5" />}
                    onClick={() => openEdit(o)}
                  >
                    Edit
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    leftIcon={<Power className="h-3.5 w-3.5" />}
                    onClick={() => void handleToggleActive(o.id)}
                  >
                    {o.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                  </Button>
                </div>

                <Button
                  variant="secondary"
                  size="sm"
                  disabled={!o.isActive}
                  isLoading={generatingQr}
                  leftIcon={<QrCode className="h-3.5 w-3.5" />}
                  onClick={() => void handleQuickPairing(o.id)}
                >
                  QR Pairing
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Modal Tambah / Edit Cabang */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Cabang Outlet' : 'Tambah Cabang Outlet Baru'}
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <Input
            label="Nama Cabang / Outlet *"
            placeholder="Misal: Cabang Kemang"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Alamat"
              placeholder="Jl. Kemang Raya No. 12"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
            />
            <Input
              label="Telepon / WhatsApp"
              placeholder="0812-xxxx-xxxx"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-velora-navy mb-2">
              Mode Kasir Sektor PBJT
            </label>
            <PosModeSelector value={posMode} onChange={setPosMode} compact />
          </div>
          <div className="pt-2 flex justify-end gap-2.5">
            <Button variant="outline" onClick={() => setModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit" variant="primary" isLoading={saving}>
              Simpan Cabang
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal QR Pairing Khusus Cabang */}
      <Modal
        open={Boolean(pairingSession)}
        onClose={() => setPairingSession(null)}
        title={`QR Pairing — ${pairingSession?.outletName ?? ''}`}
        description="Berlaku 10 menit untuk menautkan perangkat Kasir Client ke cabang ini."
        maxWidthClass="max-w-sm"
      >
        {pairingSession && (
          <div className="flex flex-col items-center text-center space-y-4">
            <div className="p-3.5 rounded-[14px] bg-white keep-light border border-velora-border">
              <QRCodeSVG
                value={JSON.stringify({
                  ip: pairingSession.ip,
                  port: pairingSession.port,
                  code: pairingSession.code,
                  outlet_id: pairingSession.outletId,
                  business_name: pairingSession.businessName,
                })}
                size={190}
                fgColor="#142B4A"
              />
            </div>
            <div className="w-full p-3 rounded-[10px] bg-velora-navy text-white">
              <p className="text-[10px] text-white/65 uppercase">Kode Pairing</p>
              <p className="font-display text-2xl font-extrabold tracking-[0.25em] tabular-nums-velora">
                {pairingSession.code}
              </p>
              <p className="text-xs text-velora-teal tabular-nums-velora mt-1">
                {pairingSession.ip}:{pairingSession.port}
              </p>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
