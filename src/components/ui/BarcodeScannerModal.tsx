import React, { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { AlertTriangle, Barcode, Camera, Keyboard } from 'lucide-react';
import { Button } from './Button';
import { Input } from './Input';
import { Modal } from './Modal';

export interface BarcodeScannerModalProps {
  open: boolean;
  onClose: () => void;
  value: string;
  onChange: (val: string) => void;
  onSubmitCode: (code: string) => void;
}

type BarcodeDetectorLike = {
  detect: (source: CanvasImageSource) => Promise<Array<{ rawValue?: string }>>;
};

export const BarcodeScannerModal: React.FC<BarcodeScannerModalProps> = ({
  open,
  onClose,
  value,
  onChange,
  onSubmitCode,
}) => {
  const [mode, setMode] = useState<'camera' | 'manual'>('camera');
  const [camError, setCamError] = useState<string | null>(null);
  const [camStarting, setCamStarting] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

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

  const handleDetected = useCallback(
    (rawCode: string) => {
      const cleaned = rawCode.trim();
      if (!cleaned) return;
      stopCamera();
      onSubmitCode(cleaned);
    },
    [onSubmitCode, stopCamera]
  );

  const startCamera = useCallback(async () => {
    stopCamera();
    setCamError(null);

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCamError('Kamera tidak tersedia di perangkat ini. Gunakan tab "Ketik / Scanner USB".');
      return;
    }

    setCamStarting(true);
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

      // Gunakan native BarcodeDetector (EAN-13/EAN-8/Code-128/QR) bila tersedia di Android WebView
      let detector: BarcodeDetectorLike | null = null;
      const WinBD = (window as unknown as {
        BarcodeDetector?: new (opts?: { formats?: string[] }) => BarcodeDetectorLike;
      }).BarcodeDetector;
      if (WinBD) {
        try {
          detector = new WinBD({
            formats: ['ean_13', 'ean_8', 'code_128', 'code_39', 'upc_a', 'upc_e', 'qr_code'],
          });
        } catch {
          detector = null;
        }
      }

      let busy = false;
      const tick = () => {
        if (!videoRef.current || !canvasRef.current || !streamRef.current) return;
        const v = videoRef.current;
        if (!busy && v.readyState === v.HAVE_ENOUGH_DATA && v.videoWidth > 0 && v.videoHeight > 0) {
          busy = true;
          const canvas = canvasRef.current;
          canvas.width = v.videoWidth;
          canvas.height = v.videoHeight;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (ctx) {
            ctx.drawImage(v, 0, 0, canvas.width, canvas.height);

            const runFallbackQr = () => {
              const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
              const qr = jsQR(imgData.data, imgData.width, imgData.height, {
                inversionAttempts: 'dontInvert',
              });
              if (qr?.data) {
                handleDetected(qr.data);
                return true;
              }
              return false;
            };

            if (detector) {
              detector
                .detect(canvas)
                .then((codes) => {
                  const found = codes.find((c) => c.rawValue)?.rawValue;
                  if (found) {
                    handleDetected(found);
                  } else if (!runFallbackQr()) {
                    busy = false;
                  }
                })
                .catch(() => {
                  if (!runFallbackQr()) busy = false;
                });
            } else {
              if (!runFallbackQr()) busy = false;
            }
          } else {
            busy = false;
          }
        }
        rafRef.current = window.requestAnimationFrame(tick);
      };

      rafRef.current = window.requestAnimationFrame(tick);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setCamError(
        `Kamera belum diizinkan (${msg}). Aktifkan izin kamera atau gunakan tab "Ketik / Scanner USB".`
      );
    } finally {
      setCamStarting(false);
    }
  }, [handleDetected, stopCamera]);

  useEffect(() => {
    if (!open) {
      stopCamera();
      setCamError(null);
      return;
    }
    if (mode === 'camera') {
      void startCamera();
    } else {
      stopCamera();
    }
    return () => stopCamera();
  }, [open, mode, startCamera, stopCamera]);

  return (
    <Modal
      open={open}
      onClose={() => {
        stopCamera();
        onClose();
      }}
      title="Scan / Input Barcode SKU"
      description="Scan barcode kemasan produk / QR SKU untuk menambah cepat ke keranjang kasir."
      maxWidthClass="max-w-sm"
      footer={
        mode === 'manual' ? (
          <>
            <Button variant="outline" onClick={onClose}>
              Batal
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                if (value.trim()) onSubmitCode(value.trim());
              }}
            >
              Tambahkan
            </Button>
          </>
        ) : (
          <Button variant="outline" onClick={onClose}>
            Tutup
          </Button>
        )
      }
    >
      <div className="space-y-3.5">
        {/* Switcher Kamera vs Ketik/Scanner USB */}
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-velora-cloud border border-velora-border">
          <button
            type="button"
            onClick={() => setMode('camera')}
            className={`py-2 px-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all ${
              mode === 'camera'
                ? 'bg-velora-teal text-white shadow-sm'
                : 'text-velora-slate hover:text-velora-navy'
            }`}
          >
            <Camera className="h-3.5 w-3.5 shrink-0" />
            <span>Scan Kamera</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('manual')}
            className={`py-2 px-2 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all ${
              mode === 'manual'
                ? 'bg-velora-teal text-white shadow-sm'
                : 'text-velora-slate hover:text-velora-navy'
            }`}
          >
            <Keyboard className="h-3.5 w-3.5 shrink-0" />
            <span>Ketik / USB</span>
          </button>
        </div>

        {mode === 'camera' ? (
          <div className="space-y-2.5">
            {camError ? (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 space-y-2.5">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{camError}</span>
                </div>
                <Button
                  variant="primary"
                  size="sm"
                  fullWidth
                  onClick={() => setMode('manual')}
                >
                  Beralih ke Input Manual / USB
                </Button>
              </div>
            ) : (
              <div className="relative w-full aspect-[4/3] max-h-[240px] mx-auto rounded-xl overflow-hidden bg-slate-950 border border-velora-border">
                <video ref={videoRef} className="w-full h-full object-cover" muted playsInline />
                <canvas ref={canvasRef} className="hidden" />
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div className="w-52 h-28 rounded-xl border-2 border-velora-teal shadow-[0_0_0_9999px_rgba(9,19,33,0.45)]" />
                </div>
                {camStarting && (
                  <div className="absolute inset-0 flex items-center justify-center bg-slate-950/70 text-white text-xs font-semibold">
                    Membuka kamera...
                  </div>
                )}
              </div>
            )}
            <p className="text-[11px] text-velora-muted text-center">
              Arahkan ke barcode kemasan produk (EAN/Code128) atau QR kode SKU.
            </p>
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (value.trim()) onSubmitCode(value.trim());
            }}
            className="space-y-2"
          >
            <Input
              label="Kode Barcode / SKU"
              placeholder="Scan scanner USB atau ketik SKU (misal KP-001)"
              value={value}
              onChange={(e) => onChange(e.target.value)}
              leftAdornment={<Barcode className="h-4 w-4" />}
              autoFocus
            />
            <p className="text-[11px] text-velora-muted">
              Cocok untuk barcode scanner USB/Bluetooth atau mengetik kode SKU produk secara manual.
            </p>
          </form>
        )}
      </div>
    </Modal>
  );
};
