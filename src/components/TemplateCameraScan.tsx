import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Save,
  Upload,
} from 'lucide-react';
import type { AnswerKeyItem, LayoutBlock, LjkTemplate } from '../types/ljk';
import { ConfirmSaveModal } from './ConfirmSaveModal';
import { SubMenuNavButtons } from './SubMenuNavButtons';

interface TemplateCameraScanProps {
  onBack: () => void;
  onReturnHome: () => void;
  onSaved: (
    draft: Omit<LjkTemplate, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
}

interface ScannedTemplateState {
  name: string;
  subject: string;
  className: string;
  totalQuestions: number;
  optionsCount: number;
  detectedFields: string[];
  layoutBlocks: LayoutBlock[];
  answerKey: AnswerKeyItem[];
}

export function TemplateCameraScan({ onBack, onReturnHome, onSaved }: TemplateCameraScanProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [capturedPreview, setCapturedPreview] = useState<string | null>(null);
  const [scanned, setScanned] = useState<ScannedTemplateState | null>(null);
  const [passingGrade, setPassingGrade] = useState(75);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showConfirm, setShowConfirm] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const startCamera = async () => {
    setCameraError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1920 },
          height: { ideal: 1440 },
        },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraReady(true);
    } catch (err) {
      setCameraError(
        err instanceof Error
          ? 'Kamera tidak dapat diakses pada perangkat ini. Gunakan tombol Kamera HP atau Unggah Foto Acuan.'
          : 'Kamera tidak tersedia.'
      );
      setCameraReady(false);
    }
  };

  useEffect(() => {
    startCamera();
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const analyzeImageBase64 = async (dataUrl: string, mimeType = 'image/jpeg') => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setErrorMsg(
        'Perangkat sedang offline. Pemindaian template dengan AI memerlukan koneksi internet.'
      );
      return;
    }
    setIsScanning(true);
    setErrorMsg(null);
    setCapturedPreview(dataUrl);
    try {
      const res = await fetch('/api/analyze-template', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: 'scan_template.jpg',
          mimeType,
          base64Data: dataUrl,
          sourceType: 'scan',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal memindai template dari kamera.');
      }
      setScanned(data as ScannedTemplateState);
    } catch (err) {
      const isNetworkErr =
        (typeof navigator !== 'undefined' && !navigator.onLine) ||
        err instanceof TypeError ||
        (err instanceof Error && /failed to fetch|network/i.test(err.message));
      setErrorMsg(
        isNetworkErr
          ? 'Koneksi internet terputus. Pemindaian template membutuhkan internet; Anda tetap dapat menyusun template atau kunci jawaban secara offline.'
          : err instanceof Error
            ? err.message
            : 'Pemindaian template gagal.'
      );
    } finally {
      setIsScanning(false);
    }
  };

  const handleCaptureFrame = () => {
    if (!videoRef.current || !canvasRef.current) return;
    const video = videoRef.current;
    const canvas = canvasRef.current;
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
    analyzeImageBase64(dataUrl, 'image/jpeg');
  };

  const handleFallbackUpload = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      analyzeImageBase64(String(reader.result || ''), file.type || 'image/jpeg');
    };
    reader.readAsDataURL(file);
  };

  const handleConfirmSave = async () => {
    if (!scanned) return;
    setIsSaving(true);
    setErrorMsg(null);
    try {
      await onSaved({
        name: scanned.name.trim() || 'Template Hasil Scan',
        subject: scanned.subject.trim(),
        className: scanned.className.trim(),
        sourceType: 'scan',
        sourceFormat: 'camera',
        totalQuestions: Math.max(1, Math.min(200, Math.round(scanned.totalQuestions))),
        optionsCount: Math.max(2, Math.min(26, Math.round(scanned.optionsCount))),
        passingGrade: Math.max(0, Math.min(100, Number(passingGrade) || 75)),
        layoutBlocks: scanned.layoutBlocks || [],
        answerKey: scanned.answerKey || [],
        status: 'draft',
      });
      setShowConfirm(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan template.');
      setShowConfirm(false);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="max-w-[1120px] mx-auto px-4 sm:px-6 py-5 sm:py-8 space-y-5 sm:space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200/80">
        <div className="flex items-start sm:items-center gap-3.5 min-w-0">
          <SubMenuNavButtons onBack={onBack} onHome={onReturnHome} />
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold text-slate-900">
              Scan Template LJK Acuan
            </h1>
            <p className="text-xs text-slate-500">
              Arahkan kamera ke lembar LJK kosong/acuan untuk mendeteksi struktur soal.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <label className="inline-flex items-center gap-1.5 px-3.5 min-h-[44px] rounded-xl border border-emerald-200 bg-emerald-50/70 text-xs font-semibold text-[#059669] hover:bg-emerald-100/70 cursor-pointer">
            <Camera className="w-4 h-4" />
            Kamera HP
            <input
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(e) => {
                const picked = e.target.files?.[0];
                e.target.value = '';
                handleFallbackUpload(picked);
              }}
              className="hidden"
            />
          </label>

          <label className="inline-flex items-center gap-1.5 px-3.5 min-h-[44px] rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">
            <Upload className="w-4 h-4" />
            Unggah Foto Acuan
            <input
              type="file"
              accept="image/*"
              onChange={(e) => {
                const picked = e.target.files?.[0];
                e.target.value = '';
                handleFallbackUpload(picked);
              }}
              className="hidden"
            />
          </label>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Camera Viewport */}
        <div className="lg:col-span-7 bg-slate-900 rounded-2xl overflow-hidden border border-slate-800 relative">
          <div className="aspect-[3/4] sm:aspect-[4/3] relative flex items-center justify-center">
            <video
              ref={videoRef}
              playsInline
              muted
              className={`w-full h-full object-cover ${cameraReady ? 'block' : 'hidden'}`}
            />
            <canvas ref={canvasRef} className="hidden" />

            {!cameraReady && (
              <div className="p-6 text-center space-y-3 max-w-sm">
                <Camera className="w-10 h-10 text-slate-400 mx-auto" />
                <p className="text-sm text-slate-200 font-medium">
                  {cameraError || 'Mengaktifkan kamera...'}
                </p>
                <button
                  type="button"
                  onClick={startCamera}
                  className="inline-flex items-center gap-2 px-4 min-h-[44px] rounded-xl bg-white/10 text-white text-xs font-medium hover:bg-white/20 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Coba Aktifkan Kamera
                </button>
              </div>
            )}

            {cameraReady && (
              <div className="pointer-events-none absolute inset-4 sm:inset-6 border-2 border-dashed border-sky-400/70 rounded-xl" />
            )}
          </div>

          <div className="p-4 bg-slate-950 border-t border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <span className="text-xs text-slate-300">
              Posisikan keempat sudut kertas LJK berada di dalam garis panduan.
            </span>
            <button
              type="button"
              onClick={handleCaptureFrame}
              disabled={!cameraReady || isScanning}
              className="inline-flex items-center justify-center gap-2 px-4 min-h-[46px] rounded-xl bg-[#059669] text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50 cursor-pointer shrink-0"
            >
              {isScanning ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Camera className="w-4 h-4" />
              )}
              Pindai Template
            </button>
          </div>
        </div>

        {/* Detected Result Panel */}
        <div className="lg:col-span-5 bg-white border border-slate-200/90 rounded-2xl p-5 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Hasil Pemindaian Acuan</h2>

          {errorMsg && (
            <div className="p-3 rounded-lg border border-red-200 bg-red-50 text-xs text-red-700">
              {errorMsg}
            </div>
          )}

          {capturedPreview && (
            <div className="border border-slate-200 rounded-lg overflow-hidden max-h-40">
              <img
                src={capturedPreview}
                alt="Pratinjau template hasil scan"
                className="w-full h-40 object-contain bg-slate-50"
              />
            </div>
          )}

          {isScanning && (
            <div className="py-8 text-center space-y-2">
              <Loader2 className="w-6 h-6 animate-spin text-[#0284C7] mx-auto" />
              <p className="text-xs text-slate-600">
                Mendeteksi tata letak dan jumlah soal LJK...
              </p>
            </div>
          )}

          {!isScanning && !scanned && (
            <p className="text-sm text-slate-500 py-4">
              Belum ada hasil pindaian. Klik <strong>Pindai Template</strong> atau unggah foto lembar acuan.
            </p>
          )}

          {scanned && !isScanning && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700">
                <CheckCircle2 className="w-4 h-4" />
                Template Acuan Terbaca
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Nama Template
                  </label>
                  <input
                    type="text"
                    value={scanned.name}
                    onChange={(e) => setScanned({ ...scanned, name: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Mata Pelajaran
                    </label>
                    <input
                      type="text"
                      value={scanned.subject}
                      onChange={(e) => setScanned({ ...scanned, subject: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Kelas
                    </label>
                    <input
                      type="text"
                      value={scanned.className}
                      onChange={(e) => setScanned({ ...scanned, className: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Jml Soal
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={200}
                      value={scanned.totalQuestions}
                      onChange={(e) => {
                        const nextCount = Math.max(1, Math.min(200, Number(e.target.value) || 1));
                        const nextKey = Array.from({ length: nextCount }, (_, idx) => {
                          return (
                            scanned.answerKey[idx] || {
                              number: idx + 1,
                              type: 'PG',
                              answer: '',
                              points: 1,
                              topic: '',
                            }
                          );
                        });
                        setScanned({ ...scanned, totalQuestions: nextCount, answerKey: nextKey });
                      }}
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Opsi A–Z
                    </label>
                    <input
                      type="number"
                      min={2}
                      max={26}
                      value={scanned.optionsCount}
                      onChange={(e) =>
                        setScanned({
                          ...scanned,
                          optionsCount: Math.max(2, Math.min(26, Number(e.target.value) || 4)),
                        })
                      }
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      KKM
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={passingGrade}
                      onChange={(e) => setPassingGrade(Number(e.target.value) || 75)}
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums"
                    />
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowConfirm(true)}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#0284C7] text-white text-sm font-semibold hover:bg-[#0369A1] cursor-pointer"
              >
                <Save className="w-4 h-4" />
                Simpan Template Acuan
              </button>
            </div>
          )}
        </div>
      </div>

      {scanned && (
        <ConfirmSaveModal
          open={showConfirm}
          title="Konfirmasi Simpan Template Scan"
          templateName={scanned.name || 'Template Hasil Scan'}
          subject={scanned.subject}
          totalQuestions={scanned.totalQuestions}
          optionsCount={scanned.optionsCount}
          isSaving={isSaving}
          onCancel={() => setShowConfirm(false)}
          onConfirm={handleConfirmSave}
        />
      )}
    </div>
  );
}
