import React, { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  AlertTriangle,
  CheckCircle2,
  ImagePlus,
  KeyRound,
  QrCode,
  ShieldCheck,
} from 'lucide-react';
import { Badge, Button, Card, Input } from '@/components/ui';
import { ipcGetQrisConfig, ipcSaveQrisConfig } from '@/lib/posTauri';
import type { QrisConfigDto, QrisMode } from '@/types/pos';

interface QrisSettingsViewProps {
  outletId: string;
  onSaved: (cfg: QrisConfigDto) => void;
}

export const QrisSettingsView: React.FC<QrisSettingsViewProps> = ({ outletId, onSaved }) => {
  const [mode, setMode] = useState<QrisMode>('static_to_dynamic');
  const [rawPayload, setRawPayload] = useState('');
  const [apiConfigJson, setApiConfigJson] = useState('{}');
  const [ownerPin, setOwnerPin] = useState('');
  const [currentConfig, setCurrentConfig] = useState<QrisConfigDto | null>(null);

  const [decodingImage, setDecodingImage] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    ipcGetQrisConfig(outletId)
      .then((cfg) => {
        if (cfg) {
          setCurrentConfig(cfg);
          setMode(cfg.mode);
          setRawPayload(cfg.rawEmvcoPayload);
          setApiConfigJson(cfg.apiConfigJson || '{}');
        }
      })
      .catch(() => {});
  }, [outletId]);

  const handleUploadQrisImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setDecodingImage(true);
    setError(null);
    setSuccessMsg(null);

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = img.width;
          canvas.height = img.height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            setError('Gagal membaca canvas gambar QRIS.');
            setDecodingImage(false);
            return;
          }
          ctx.drawImage(img, 0, 0);
          const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const decoded = jsQR(imageData.data, imageData.width, imageData.height);
          if (decoded && decoded.data) {
            setRawPayload(decoded.data);
            setSuccessMsg('Payload EMVCo QRIS berhasil dibaca dari gambar!');
          } else {
            setError('QR Code tidak terdeteksi pada gambar. Pastikan gambar QRIS jelas atau tempel payload manual.');
          }
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Gagal memproses gambar QRIS.');
        } finally {
          setDecodingImage(false);
        }
      };
      img.onerror = () => {
        setError('File gambar tidak valid.');
        setDecodingImage(false);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (mode !== 'api_dynamic' && !rawPayload.trim()) {
      setError('Unggah gambar QRIS statis atau tempel string EMVCo terlebih dahulu.');
      return;
    }
    if (ownerPin.trim().length < 4) {
      setError('Masukkan PIN Owner untuk menyimpan pengaturan QRIS.');
      return;
    }

    setSaving(true);
    try {
      const saved = await ipcSaveQrisConfig({
        mode,
        rawPayload: rawPayload.trim(),
        apiConfigJson,
        ownerPin: ownerPin.trim(),
      });
      setCurrentConfig(saved);
      setOwnerPin('');
      setSuccessMsg(
        `Pengaturan QRIS tersimpan! Merchant terdeteksi: ${saved.merchantName} (${saved.mode}).`
      );
      onSaved(saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-5">
      <div>
        <h2 className="font-display text-lg font-extrabold text-velora-navy">
          Pengaturan QRIS Kasir (EMVCo Engine)
        </h2>
        <p className="text-xs text-velora-muted">
          Ubah QRIS statis toko Anda menjadi QRIS Dinamis offline dengan nominal otomatis & CRC16-CCITT valid.
        </p>
      </div>

      {currentConfig && (
        <Card className="bg-velora-teal-soft/50 border-velora-teal/30 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <QrCode className="h-5 w-5 text-velora-teal shrink-0" />
            <div className="text-xs">
              <p className="font-bold text-velora-navy">
                QRIS Aktif: {currentConfig.merchantName}
              </p>
              <p className="text-velora-slate">Mode: {currentConfig.mode}</p>
            </div>
          </div>
          <Badge variant="teal" size="sm">
            Terpasang
          </Badge>
        </Card>
      )}

      <Card elevated padding="lg">
        <form onSubmit={handleSave} className="space-y-5">
          {error && (
            <div className="p-3 rounded-[10px] bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}
          {successMsg && (
            <div className="p-3 rounded-[10px] bg-velora-teal-soft border border-velora-teal/30 text-xs text-[#0B806B] flex items-start gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* Pilih Mode QRIS */}
          <div>
            <label className="block text-xs font-semibold text-velora-navy mb-2">
              Mode QRIS Pembayaran
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {(
                [
                  {
                    id: 'static_to_dynamic',
                    title: 'Statis-ke-Dinamis',
                    desc: 'Injeksi nominal otomatis & CRC16 offline',
                  },
                  {
                    id: 'static',
                    title: 'Statis Murni',
                    desc: 'Pelanggan ketik nominal sendiri',
                  },
                  {
                    id: 'api_dynamic',
                    title: 'API Dinamis',
                    desc: 'Placeholder integrasi payment gateway',
                  },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setMode(opt.id)}
                  className={`p-3 rounded-[10px] border-2 text-left transition-all ${
                    mode === opt.id
                      ? 'border-velora-teal bg-velora-teal-soft/40'
                      : 'border-velora-border bg-white hover:border-slate-300'
                  }`}
                >
                  <p className="text-xs font-bold text-velora-navy">{opt.title}</p>
                  <p className="text-[11px] text-velora-muted mt-0.5">{opt.desc}</p>
                </button>
              ))}
            </div>
          </div>

          {mode !== 'api_dynamic' ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-semibold text-velora-navy">
                  Payload EMVCo QRIS Statis
                </label>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleUploadQrisImage}
                />
                <Button
                  variant="outline"
                  size="sm"
                  isLoading={decodingImage}
                  leftIcon={<ImagePlus className="h-4 w-4" />}
                  onClick={() => fileInputRef.current?.click()}
                >
                  Upload Gambar QRIS (jsQR)
                </Button>
              </div>

              <textarea
                rows={4}
                value={rawPayload}
                onChange={(e) => setRawPayload(e.target.value)}
                placeholder="00020101021126570011ID.CO.BRI.WWW...53033605802ID5914KOPI NUSANTARA6007JAKARTA6304XXXX"
                className="w-full rounded-[10px] border border-velora-border p-3 text-xs font-mono text-velora-navy focus:outline-none focus:ring-2 focus:ring-velora-blue/20 focus:border-velora-blue"
              />
            </div>
          ) : (
            <div>
              <label className="block text-xs font-semibold text-velora-navy mb-1.5">
                Konfigurasi JSON API Dinamis (Placeholder)
              </label>
              <textarea
                rows={3}
                value={apiConfigJson}
                onChange={(e) => setApiConfigJson(e.target.value)}
                className="w-full rounded-[10px] border border-velora-border p-3 text-xs font-mono text-velora-navy"
              />
            </div>
          )}

          {/* Wajib PIN Owner */}
          <div className="p-4 rounded-[12px] bg-velora-cloud border border-velora-border space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-velora-navy">
              <ShieldCheck className="h-4 w-4 text-velora-teal" />
              <span>Konfirmasi Keamanan Owner</span>
            </div>
            <Input
              label="Masukkan PIN Owner untuk Menyimpan *"
              type="password"
              inputMode="numeric"
              maxLength={6}
              placeholder="••••••"
              value={ownerPin}
              onChange={(e) => setOwnerPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
              leftAdornment={<KeyRound className="h-4 w-4" />}
              className="tracking-[0.25em] tabular-nums-velora"
              required
            />
          </div>

          <Button type="submit" variant="primary" size="lg" fullWidth isLoading={saving}>
            Simpan Konfigurasi QRIS
          </Button>
        </form>
      </Card>
    </div>
  );
};
