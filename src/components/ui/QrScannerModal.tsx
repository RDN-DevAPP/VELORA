import React, { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { AlertTriangle, Camera, FileText, ImageUp, RefreshCw } from 'lucide-react';
import { Button } from './Button';
import { Modal } from './Modal';

export interface QrScannerModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  description?: string;
  manualPlaceholder?: string;
  onDecoded: (rawText: string) => string | null | void;
}

type ScanTab = 'camera' | 'image' | 'manual';

export const QrScannerModal: React.FC<QrScannerModalProps> = ({
  open,
  onClose,
  title = 'Scan QR Koneksi Server',
  description = 'Arahkan kamera ke QR Code server, unggah foto QR, atau tempel payload secara manual.',
  manualPlaceholder = '{"url":"https://api.pemda.go.id","token":"..."}',
  onDecoded,
}) => {
  const [tab, setTab] = useState<ScanTab>('camera');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [manualText, setManualText] = useState('');
  const [parseError, setParseError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const handleDecodedValue = useCallback(
    (raw: string) => {
      setParseError(null);
      const err = onDecoded(raw.trim());
      if (typeof err === 'string' && err.length > 0) {
        setParseError(err);
        return false;
      }
      stopCamera();
      setManualText('');
      onClose();
      return true;
    },
    [onClose, onDecoded, stopCamera]
  );

  const startCamera = useCallback(async () => {
    stopCamera();
    setCameraError(null);
    setParseError(null);

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError(
        'Kamera langsung tidak tersedia di perangkat/WebView ini. Gunakan tab "Foto QR" atau "Manual".'
      );
      return;
    }

    setCameraStarting(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 720 },
          height: { ideal: 720 },
        },
        audio: false,
      });

      streamRef.current = stream;
      const video = videoRef.current;
      if (!video) return;

      video.srcObject = stream;
      video.setAttribute('playsinline', 'true');
      await video.play();

      const scanFrame = () => {
        if (!videoRef.current || !canvasRef.current || !streamRef.current) return;
        const v = videoRef.current;
        if (v.readyState === v.HAVE_ENOUGH_DATA && v.videoWidth > 0 && v.videoHeight > 0) {
          const canvas = canvasRef.current;
          canvas.width = v.videoWidth;
          canvas.height = v.videoHeight;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (ctx) {
            ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
            const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const code = jsQR(imgData.data, imgData.width, imgData.height, {
              inversionAttempts: 'dontInvert',
            });
            if (code && code.data) {
              const accepted = handleDecodedValue(code.data);
              if (accepted) return;
            }
          }
        }
        rafRef.current = window.requestAnimationFrame(scanFrame);
      };

      rafRef.current = window.requestAnimationFrame(scanFrame);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setCameraError(
        `Tidak dapat membuka kamera (${msg}). Pastikan izin kamera aktif atau gunakan tab "Foto QR".`
      );
    } finally {
      setCameraStarting(false);
    }
  }, [handleDecodedValue, stopCamera]);

  useEffect(() => {
    if (!open) {
      stopCamera();
      setParseError(null);
      setCameraError(null);
      return;
    }
    if (tab === 'camera') {
      void startCamera();
    } else {
      stopCamera();
    }
    return () => stopCamera();
  }, [open, tab, startCamera, stopCamera]);

  const handleImageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setParseError(null);
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const maxDim = 1200;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          setParseError('Gagal memproses gambar QR.');
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(imageData.data, imageData.width, imageData.height, {
          inversionAttempts: 'attemptBoth',
        });
        if (!code || !code.data) {
          setParseError('QR Code tidak terdeteksi pada gambar. Pastikan gambar jelas & tidak terpotong.');
          return;
        }
        handleDecodedValue(code.data);
      };
      img.onerror = () => setParseError('File gambar tidak valid.');
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        stopCamera();
        onClose();
      }}
      title={title}
      description={description}
      maxWidthClass="max-w-md"
      footer={
        tab === 'manual' ? (
          <>
            <Button variant="outline" onClick={onClose}>
              Batal
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                if (!manualText.trim()) {
                  setParseError('Tempel payload QR terlebih dahulu.');
                  return;
                }
                handleDecodedValue(manualText);
              }}
            >
              Terapkan ke Form
            </Button>
          </>
        ) : (
          <Button variant="outline" onClick={onClose}>
            Tutup
          </Button>
        )
      }
    >
      <div className="space-y-4">
        {/* Mode Switcher Tabs */}
        <div className="grid grid-cols-3 gap-1.5 p-1 rounded-[10px] bg-velora-cloud border border-velora-border">
          {(
            [
              { id: 'camera', label: 'Kamera', Icon: Camera },
              { id: 'image', label: 'Foto QR', Icon: ImageUp },
              { id: 'manual', label: 'Manual', Icon: FileText },
            ] as const
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setParseError(null);
                setTab(id);
              }}
              className={`py-2 px-2 rounded-[8px] text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all ${
                tab === id
                  ? 'bg-velora-teal text-white shadow-sm'
                  : 'text-velora-slate hover:text-velora-navy'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {parseError && (
          <div className="p-3 rounded-[10px] bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700 flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{parseError}</span>
          </div>
        )}

        {tab === 'camera' && (
          <div className="space-y-3">
            {cameraError ? (
              <div className="p-4 rounded-[12px] bg-amber-50 border border-amber-200 text-xs text-amber-800 space-y-3">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{cameraError}</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                    onClick={() => void startCamera()}
                  >
                    Coba Lagi
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    leftIcon={<ImageUp className="h-3.5 w-3.5" />}
                    onClick={() => setTab('image')}
                  >
                    Gunakan Foto QR
                  </Button>
                </div>
              </div>
            ) : (
              <div className="relative w-full aspect-square max-h-[300px] mx-auto rounded-[14px] overflow-hidden bg-slate-950 border border-velora-border">
                <video
                  ref={videoRef}
                  className="w-full h-full object-cover"
                  muted
                  playsInline
                />
                <canvas ref={canvasRef} className="hidden" />
                {/* Viewfinder Overlay */}
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div className="w-48 h-48 rounded-2xl border-2 border-velora-teal shadow-[0_0_0_9999px_rgba(9,19,33,0.45)]" />
                </div>
                {cameraStarting && (
                  <div className="absolute inset-0 flex items-center justify-center bg-slate-950/70 text-white text-xs font-semibold">
                    Membuka kamera...
                  </div>
                )}
              </div>
            )}
            <p className="text-[11px] text-velora-muted text-center">
              Posisikan QR Code di dalam kotak hijau. Pemindaian berjalan otomatis.
            </p>
          </div>
        )}

        {tab === 'image' && (
          <div className="space-y-3 text-center py-4 px-3 rounded-[12px] border-2 border-dashed border-velora-border bg-velora-cloud/60">
            <div className="mx-auto h-12 w-12 rounded-xl bg-velora-teal-soft text-velora-teal flex items-center justify-center">
              <ImageUp className="h-6 w-6" />
            </div>
            <div>
              <p className="text-xs font-bold text-velora-navy">
                Pilih Gambar / Foto QR Code dari Galeri atau Kamera
              </p>
              <p className="text-[11px] text-velora-muted mt-1">
                Mendukung format PNG, JPG, atau screenshot QR dari Owner Hub / Server Pemda.
              </p>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleImageFile}
              className="hidden"
            />
            <Button
              variant="primary"
              size="sm"
              leftIcon={<ImageUp className="h-4 w-4" />}
              onClick={() => fileInputRef.current?.click()}
            >
              Pilih / Ambil Foto QR
            </Button>
          </div>
        )}

        {tab === 'manual' && (
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-velora-navy">
              Payload JSON atau URL QR Server
            </label>
            <textarea
              rows={4}
              value={manualText}
              onChange={(e) => setManualText(e.target.value)}
              placeholder={manualPlaceholder}
              className="w-full rounded-[10px] border border-velora-border p-3 text-xs font-mono text-velora-navy focus:outline-none focus:ring-2 focus:ring-velora-blue/20 focus:border-velora-blue"
            />
          </div>
        )}
      </div>
    </Modal>
  );
};
