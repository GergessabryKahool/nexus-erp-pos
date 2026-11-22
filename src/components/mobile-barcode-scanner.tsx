'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Camera, X, Zap, Volume2, AlertCircle } from 'lucide-react';
import { startBarcodeLoop } from '@/lib/client/barcode-loop';
import { useDialogAccessibility } from '@/lib/client/use-dialog-accessibility';

interface Props {
  onScan: (barcode: string) => void;
  onClose: () => void;
  title?: string;
  lang?: 'ar' | 'en';
}

export default function MobileBarcodeScanner({ onScan, onClose, title, lang = 'ar' }: Props) {
  const ar = lang !== 'en';
  const heading = title || (ar ? 'مسح باركود بالكاميرا' : 'Camera Barcode Scanner');
  const dialogRef = useDialogAccessibility(true, () => callbacks.current.onClose());
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState('');
  const [torchOn, setTorchOn] = useState(false);
  const [hasTorch, setHasTorch] = useState(false);
  const streamRef = useRef<MediaStream | null>(null);
  const callbacks = useRef({ onScan, onClose });
  callbacks.current = { onScan, onClose };

  // Sound feedback on successful scan
  const playBeep = () => {
    try {
      const audioCtx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.type = 'sine';
      osc.frequency.value = 1200;
      gain.gain.setValueAtTime(0.3, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.15);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.15);
      osc.onended = () => { void audioCtx.close(); };
    } catch {
      // Audio not permitted
    }
  };

  useEffect(() => {
    let active = true;
    let detector: unknown = null;
    let stopScanning: (() => void) | undefined;

    if ('BarcodeDetector' in window) {
      try {
        const BD = (window as unknown as { BarcodeDetector: new (opt: { formats: string[] }) => { detect: (s: HTMLVideoElement) => Promise<Array<{ rawValue: string }>> } }).BarcodeDetector;
        detector = new BD({ formats: ['ean_13', 'ean_8', 'code_128', 'code_39', 'qr_code', 'upc_a', 'upc_e'] });
      } catch {
        // Fallback
      }
    }

    if (!detector) {
      setError(ar ? 'قراءة الباركود بالكاميرا غير مدعومة في هذا المتصفح. استخدم قارئ الباركود أو الإدخال اليدوي.' : 'Camera barcode scanning is not supported in this browser. Use a hardware scanner or manual entry.');
      return;
    }

    async function startCamera() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false
        });

        if (!active) {
          stream.getTracks().forEach(t => t.stop());
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }

        // Check torch capability
        const track = stream.getVideoTracks()[0];
        const capabilities = track.getCapabilities ? (track.getCapabilities() as { torch?: boolean }) : {};
        if (capabilities.torch) {
          setHasTorch(true);
        }

        if (!active) return;
        stopScanning = startBarcodeLoop({
          detect: () => (detector as { detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue: string }>> }).detect(videoRef.current!),
          ready: () => Boolean(detector && videoRef.current?.readyState === 4),
          visible: () => !document.hidden,
          onDetected: code => { if (active) { playBeep(); callbacks.current.onScan(code); callbacks.current.onClose(); } },
          schedule: (callback, delay) => window.setTimeout(callback, delay),
          cancel: timer => window.clearTimeout(timer),
        });
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : (ar ? 'تعذر فتح الكاميرا. تأكد من منح الإذن للمتصفح.' : 'Could not open the camera. Ensure browser camera permission is granted.'));
      }
    }

    void startCamera();

    return () => {
      active = false;
      stopScanning?.();
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(t => t.stop());
        streamRef.current = null;
      }
    };
  }, []);

  const toggleTorch = async () => {
    if (!streamRef.current) return;
    const track = streamRef.current.getVideoTracks()[0];
    try {
      const next = !torchOn;
      await (track as unknown as { applyConstraints: (c: { advanced: Array<{ torch: boolean }> }) => Promise<void> }).applyConstraints({
        advanced: [{ torch: next }]
      });
      setTorchOn(next);
    } catch {
      // Torch toggle failed
    }
  };

  const modalNode = (
    <div style={{
      position: 'fixed',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: 'rgba(0, 0, 0, 0.85)',
      zIndex: 14000,
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      padding: 16,
      direction: ar ? 'rtl' : 'ltr'
    }}>
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={heading}
        style={{
          backgroundColor: '#173044',
          borderRadius: 16,
          overflow: 'hidden',
          maxWidth: 500,
          width: '100%',
          color: '#fff',
          boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.5)'
        }}
      >
        {/* Header */}
        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '12px 16px',
          borderBottom: '1px solid rgba(255, 255, 255, 0.1)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 'bold' }}>
            <Camera size={18} />
            <span>{heading}</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {hasTorch && (
              <button
                type="button"
                onClick={toggleTorch}
                style={{
                  background: torchOn ? '#f4b620' : 'rgba(255, 255, 255, 0.1)',
                  color: torchOn ? '#000' : '#fff',
                  border: 'none',
                  borderRadius: 8,
                  padding: 6,
                  cursor: 'pointer'
                }}
                aria-label={ar ? 'الفلاش' : 'Flashlight'}
              >
                <Zap size={18} />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              style={{
                background: 'rgba(255, 255, 255, 0.1)',
                color: '#fff',
                border: 'none',
                borderRadius: 8,
                padding: 6,
                cursor: 'pointer'
              }}
              aria-label={ar ? 'إغلاق' : 'Close'}
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Video Area */}
        <div style={{ position: 'relative', width: '100%', height: 320, backgroundColor: '#000' }}>
          <video
            ref={videoRef}
            playsInline
            muted
            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
          />
          {/* Target Reticle overlay */}
          <div style={{
            position: 'absolute',
            top: '50%',
            left: '50%',
            transform: 'translate(-50%, -50%)',
            width: 240,
            height: 140,
            border: '2px solid #f4b620',
            borderRadius: 12,
            boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.4)',
            pointerEvents: 'none'
          }}>
            <div style={{
              position: 'absolute',
              top: '50%',
              left: 0,
              right: 0,
              height: 2,
              backgroundColor: '#ff4d4f',
              boxShadow: '0 0 4px #ff4d4f'
            }} />
          </div>
        </div>

        {/* Footer / Instructions */}
        <div style={{ padding: 14, textAlign: 'center', fontSize: 13, color: '#a8b7bd' }}>
          {error ? (
            <div style={{ color: '#ff6b6b', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
              <AlertCircle size={16} />
              <span>{error}</span>
            </div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
              <Volume2 size={16} color="#f4b620" />
              <span>{ar ? 'وجّه الكاميرا نحو باركود الصنف وسيتم مسحه وإصدار صوت تلقائياً' : 'Point the camera at the item barcode to scan automatically'}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
}
