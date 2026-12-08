import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  Upload,
  Zap,
} from 'lucide-react';
import { Check, X } from 'lucide-react';
import {
  getTemplateConfigMeta,
  SCAN_ELEMENT_OPTIONS,
  type GradedAnswer,
  type LjkTemplate,
  type ScanElementKey,
  type ScanResult,
} from '../types/ljk';
import { createScanResult, updateScanResult } from '../services/firestoreService';
import { SubMenuNavButtons } from './SubMenuNavButtons';

function normalizeTextForCompare(val: string): string {
  return val
    .toLowerCase()
    .replace(/[.,!?;:'"()-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeMultiAnswer(raw: string): string {
  const letters = Array.from(
    new Set(
      raw
        .toUpperCase()
        .replace(/[^A-Z]/g, '')
        .split('')
    )
  ).sort();
  return letters.join(',');
}

function evaluateAnswerCorrectness(
  qType: string,
  selectedRaw: string,
  correctRaw: string
): { selected: string; isCorrect: boolean } {
  const selectedTrim = selectedRaw.trim();
  const correctTrim = correctRaw.trim();

  if (!selectedTrim) {
    return { selected: '', isCorrect: false };
  }

  if (qType === 'PG' || qType === 'Pilihan Ganda') {
    const clean = selectedTrim.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 1);
    return {
      selected: clean,
      isCorrect: Boolean(correctTrim && clean === correctTrim.toUpperCase()),
    };
  }

  if (qType === 'PGK / MCMA') {
    const clean = normalizeMultiAnswer(selectedTrim);
    const keyNorm = normalizeMultiAnswer(correctTrim);
    return {
      selected: clean,
      isCorrect: Boolean(keyNorm && clean === keyNorm),
    };
  }

  if (qType === 'B-S') {
    const up = selectedTrim.toUpperCase();
    const clean = up.startsWith('B') ? 'B' : up.startsWith('S') ? 'S' : up.slice(0, 10);
    const keyUp = correctTrim.toUpperCase();
    const keyNorm = keyUp.startsWith('B') ? 'B' : keyUp.startsWith('S') ? 'S' : '';
    return {
      selected: clean,
      isCorrect: Boolean(keyNorm && clean === keyNorm),
    };
  }

  if (qType === 'Uraian Singkat') {
    const clamped = selectedTrim.split(/\s+/).slice(0, 5).join(' ');
    const normSel = normalizeTextForCompare(clamped);
    const variants = correctTrim
      .split(/[;|/]/)
      .map((v) => normalizeTextForCompare(v))
      .filter(Boolean);
    return {
      selected: clamped,
      isCorrect: Boolean(normSel && variants.includes(normSel)),
    };
  }

  if (qType === 'Menjodohkan') {
    return {
      selected: selectedTrim,
      isCorrect:
        Boolean(correctTrim) &&
        normalizeTextForCompare(selectedTrim) === normalizeTextForCompare(correctTrim),
    };
  }

  // Esai
  const keyWords = normalizeTextForCompare(correctTrim)
    .split(' ')
    .filter((w) => w.length >= 3);
  const selNorm = normalizeTextForCompare(selectedTrim);
  const ratio =
    keyWords.length > 0 && selNorm
      ? keyWords.filter((kw) => selNorm.includes(kw)).length / keyWords.length
      : 0;
  return {
    selected: selectedTrim,
    isCorrect: ratio >= 0.5,
  };
}

interface LjkScannerViewProps {
  uid: string;
  templates: LjkTemplate[];
  activeTemplateId: string | null;
  scanElements: ScanElementKey[];
  onSelectTemplate: (id: string) => void;
  scans: ScanResult[];
  onScanSaved: (scan: ScanResult) => void;
  onScanUpdated: (scan: ScanResult) => void;
  onBack: () => void;
  onReturnHome: () => void;
}

export function LjkScannerView({
  uid,
  templates,
  activeTemplateId,
  scanElements,
  onSelectTemplate,
  scans,
  onScanSaved,
  onScanUpdated,
  onBack,
  onReturnHome,
}: LjkScannerViewProps) {
  const activeTemplate =
    templates.find((t) => t.id === activeTemplateId) || templates[0] || null;
  const templateMeta = getTemplateConfigMeta(activeTemplate);
  const activeMaxGrade = templateMeta.maxGrade;
  const activeElements =
    scanElements.length > 0 ? scanElements : templateMeta.scanElements;

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sampleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastFrameVecRef = useRef<number[] | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const lastSignatureRef = useRef<{ sig: string; at: number } | null>(null);
  const busyRef = useRef(false);

  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [autoScan, setAutoScan] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string>(
    'Mode default: Scan Manual. Arahkan kamera ke LJK lalu tekan tombol Scan Manual.'
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [latestScan, setLatestScan] = useState<ScanResult | null>(null);
  const [batchProgress, setBatchProgress] = useState<string | null>(null);
  const [editingQNum, setEditingQNum] = useState<number | null>(null);
  const [editingValue, setEditingValue] = useState<string>('');

  const startCamera = useCallback(async () => {
    setCameraError(null);
    try {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'environment',
          width: { ideal: 1280 },
          height: { ideal: 960 },
        },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraReady(true);
      setStatusMessage(
        'Kamera aktif (Scan Manual). Arahkan ke lembar LJK lalu tekan Scan Manual.'
      );
    } catch {
      setCameraReady(false);
      setAutoScan(false);
      setCameraError(
        'Kamera perangkat tidak terdeteksi atau izin ditolak. Anda tetap dapat mengunggah foto LJK untuk dipindai otomatis.'
      );
    }
  }, []);

  useEffect(() => {
    startCamera();
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, [startCamera]);

  const performScan = useCallback(
    async (
      imageBase64: string,
      mimeType: string,
      scanSource: 'camera_auto' | 'camera_manual' | 'upload'
    ) => {
      if (!activeTemplate) {
        setErrorMsg('Pilih atau buat kunci jawaban terlebih dahulu.');
        return;
      }
      if (busyRef.current) return;
      busyRef.current = true;
      setIsScanning(true);
      setErrorMsg(null);

      try {
        const res = await fetch('/api/scan-ljk', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageBase64,
            mimeType,
            scanElements: activeElements,
            template: {
              name: activeTemplate.name,
              subject: activeTemplate.subject,
              className: activeTemplate.className,
              totalQuestions: activeTemplate.totalQuestions,
              optionsCount: activeTemplate.optionsCount,
              passingGrade: activeTemplate.passingGrade,
              maxGrade: activeMaxGrade,
              answerKey: activeTemplate.answerKey,
            },
          }),
        });

        const data = await res.json();
        if (!res.ok) {
          if (scanSource === 'camera_auto' && res.status === 422) {
            setStatusMessage('Menunggu lembar LJK terbaca jelas di dalam bingkai kamera...');
            return 'retryable';
          }
          if (res.status === 429 || res.status === 403 || res.status === 400) {
            setAutoScan(false);
          }
          throw Object.assign(new Error(data.error || 'Gagal memindai lembar LJK.'), {
            status: res.status,
          });
        }

        const signature = `${data.studentNumber || ''}|${data.studentName || ''}|${data.correctCount}`;
        const now = Date.now();
        if (
          scanSource === 'camera_auto' &&
          lastSignatureRef.current &&
          lastSignatureRef.current.sig === signature &&
          now - lastSignatureRef.current.at < 10000
        ) {
          setStatusMessage(
            `LJK "${data.studentName}" baru saja tersimpan. Ganti ke lembar siswa berikutnya.`
          );
          return;
        }
        lastSignatureRef.current = { sig: signature, at: now };

        const saved = await createScanResult(uid, {
          templateId: activeTemplate.id,
          templateName: activeTemplate.name,
          studentName: data.studentName,
          studentNumber: data.studentNumber || '',
          className: data.className || activeTemplate.className || '',
          subject: data.subject || activeTemplate.subject || '',
          examDate: data.examDate || new Date().toISOString().slice(0, 10),
          birthDate: data.birthDate || '',
          scanSource,
          answers: data.answers as GradedAnswer[],
          correctCount: data.correctCount,
          wrongCount: data.wrongCount,
          blankCount: data.blankCount,
          totalQuestions: data.totalQuestions,
          score: data.score,
          passed: data.passed,
          performanceSummary: data.performanceSummary,
        });

        setLatestScan(saved);
        onScanSaved(saved);
        setStatusMessage(
          `LJK "${saved.studentName}" (Nilai: ${saved.score}) tersimpan ke database.`
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Terjadi kesalahan pemindaian.';
        setErrorMsg(msg);
        const status = (err as { status?: number })?.status;
        if (status === 429 || status === 403) {
          setAutoScan(false);
          return 'abort_batch';
        }
        return 'error';
      } finally {
        busyRef.current = false;
        setIsScanning(false);
      }
    },
    [activeElements, activeMaxGrade, activeTemplate, onScanSaved, uid]
  );

  const hasFrameChangedSignificantly = useCallback((): boolean => {
    const video = videoRef.current;
    if (!video || video.readyState < 2) return false;
    if (!sampleCanvasRef.current) {
      sampleCanvasRef.current = document.createElement('canvas');
      sampleCanvasRef.current.width = 16;
      sampleCanvasRef.current.height = 16;
    }
    const sCtx = sampleCanvasRef.current.getContext('2d');
    if (!sCtx) return true;
    sCtx.drawImage(video, 0, 0, 16, 16);
    const imgData = sCtx.getImageData(0, 0, 16, 16).data;
    const vec: number[] = [];
    for (let i = 0; i < imgData.length; i += 4) {
      vec.push(Math.round((imgData[i] + imgData[i + 1] + imgData[i + 2]) / 3));
    }
    const prev = lastFrameVecRef.current;
    lastFrameVecRef.current = vec;
    if (!prev) return true;
    let totalDiff = 0;
    for (let i = 0; i < vec.length; i++) {
      totalDiff += Math.abs(vec[i] - prev[i]);
    }
    const avgDiff = totalDiff / vec.length;
    return avgDiff >= 4;
  }, []);

  const captureVideoFrame = useCallback((): string | null => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.readyState < 2) return null;
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.88);
  }, []);

  useEffect(() => {
    if (!cameraReady || !autoScan || !activeTemplate) return;
    const timer = window.setInterval(() => {
      if (busyRef.current) return;
      if (!hasFrameChangedSignificantly()) return;
      const frame = captureVideoFrame();
      if (frame) {
        performScan(frame, 'image/jpeg', 'camera_auto');
      }
    }, 6000);
    return () => window.clearInterval(timer);
  }, [
    cameraReady,
    autoScan,
    activeTemplate,
    hasFrameChangedSignificantly,
    captureVideoFrame,
    performScan,
  ]);

  const handleManualCapture = () => {
    const frame = captureVideoFrame();
    if (!frame) {
      setErrorMsg('Video kamera belum siap. Tunggu sebentar atau unggah foto LJK.');
      return;
    }
    performScan(frame, 'image/jpeg', 'camera_manual');
  };

  const handleBatchUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const list = Array.from(files);
    for (let i = 0; i < list.length; i++) {
      const file = list[i];
      setBatchProgress(`Memindai berkas ${i + 1} dari ${list.length}: ${file.name}`);
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Gagal membaca berkas gambar.'));
        reader.readAsDataURL(file);
      });
      const outcome = await performScan(dataUrl, file.type || 'image/jpeg', 'upload');
      if (outcome === 'abort_batch') break;
    }
    setBatchProgress(null);
  };

  const handleToggleAnswerCorrection = async (
    qNum: number,
    newSelected: string,
    explicitCorrect?: boolean
  ) => {
    if (!latestScan || !activeTemplate) return;
    const updatedAnswers = latestScan.answers.map((ans) => {
      if (ans.number !== qNum) return ans;
      const qType = ans.questionType || activeTemplate.answerKey.find((k) => k.number === qNum)?.type || 'PG';
      const evaluated = evaluateAnswerCorrectness(qType, newSelected, ans.correctAnswer);
      return {
        ...ans,
        selected: evaluated.selected,
        isCorrect: explicitCorrect !== undefined ? explicitCorrect : evaluated.isCorrect,
      };
    });

    let correctCount = 0;
    let wrongCount = 0;
    let blankCount = 0;
    let earnedPoints = 0;
    let maxPoints = 0;

    updatedAnswers.forEach((ans, idx) => {
      const keyItem = activeTemplate.answerKey[idx];
      const pts = Number(keyItem?.points ?? 1) || 1;
      const qType = ans.questionType || keyItem?.type || 'PG';

      if (qType === 'PGK / MCMA') {
        const normKey = normalizeMultiAnswer(ans.correctAnswer);
        const keyOptions = normKey ? normKey.split(',').filter(Boolean) : [];
        const questionMax = keyOptions.length > 0 ? keyOptions.length * pts : pts;
        maxPoints += questionMax;

        if (!ans.selected) {
          blankCount += 1;
        } else {
          const selectedOptions = normalizeMultiAnswer(ans.selected)
            .split(',')
            .filter(Boolean);
          const matchedCount = selectedOptions.filter((opt) =>
            keyOptions.includes(opt)
          ).length;
          earnedPoints += matchedCount * pts;
          if (ans.isCorrect) {
            correctCount += 1;
          } else {
            wrongCount += 1;
          }
        }
      } else {
        maxPoints += pts;
        if (!ans.selected) {
          blankCount += 1;
        } else if (ans.isCorrect) {
          correctCount += 1;
          earnedPoints += pts;
        } else {
          wrongCount += 1;
        }
      }
    });

    const score =
      maxPoints > 0 ? Math.round((earnedPoints / maxPoints) * activeMaxGrade * 10) / 10 : 0;
    const effectivePassingGrade =
      Math.round(((activeTemplate.passingGrade / 100) * activeMaxGrade) * 10) / 10;
    const passed = score >= effectivePassingGrade;
    const summary = passed
      ? `Tuntas KKM (${score}/${activeMaxGrade}). ${correctCount}/${updatedAnswers.length} jawaban benar.`
      : `Belum tuntas KKM (${score} < ${effectivePassingGrade}). ${correctCount}/${updatedAnswers.length} jawaban benar.`;

    await updateScanResult(latestScan.id, {
      studentName: latestScan.studentName,
      studentNumber: latestScan.studentNumber,
      className: latestScan.className,
      subject: latestScan.subject,
      examDate: latestScan.examDate,
      birthDate: latestScan.birthDate,
      answers: updatedAnswers,
      correctCount,
      wrongCount,
      blankCount,
      score,
      passed,
      performanceSummary: summary,
    });

    const updatedRecord: ScanResult = {
      ...latestScan,
      answers: updatedAnswers,
      correctCount,
      wrongCount,
      blankCount,
      score,
      passed,
      performanceSummary: summary,
    };
    setLatestScan(updatedRecord);
    onScanUpdated(updatedRecord);
  };

  const templateScans = activeTemplate
    ? scans.filter((s) => s.templateId === activeTemplate.id)
    : scans;

  const filledKeyCount = activeTemplate
    ? activeTemplate.answerKey.filter((k) => Boolean(k.answer)).length
    : 0;

  return (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6 py-4 sm:py-8 space-y-5 sm:space-y-6">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200/80">
        <div className="flex items-start sm:items-center gap-3.5 min-w-0">
          <SubMenuNavButtons onBack={onBack} onHome={onReturnHome} />
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold text-slate-900 truncate">
              Scan LJK Otomatis
            </h1>
            <p className="text-xs text-slate-500 truncate">
              Elemen Scan:{' '}
              {SCAN_ELEMENT_OPTIONS.filter((o) => activeElements.includes(o.key))
                .map((o) => o.label)
                .join(', ')}{' '}
              · Nilai Maks: {activeMaxGrade}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <select
            value={activeTemplate?.id || ''}
            onChange={(e) => onSelectTemplate(e.target.value)}
            className="flex-1 sm:flex-none px-3 min-h-[44px] rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:border-[#0284C7]"
          >
            {templates.length === 0 && <option value="">Belum ada konfigurasi</option>}
            {templates.map((tpl) => (
              <option key={tpl.id} value={tpl.id}>
                {tpl.name} ({tpl.totalQuestions} Soal)
              </option>
            ))}
          </select>

          <label className="inline-flex items-center gap-2 px-4 min-h-[44px] rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer shrink-0">
            <Upload className="w-4 h-4" />
            <span>Unggah Foto</span>
            <input
              type="file"
              accept="image/*"
              multiple
              onChange={(e) => handleBatchUpload(e.target.files)}
              className="hidden"
            />
          </label>
        </div>
      </div>

      {!activeTemplate && (
        <div className="p-4 rounded-2xl border border-amber-200 bg-amber-50 text-sm text-amber-800">
          Anda belum memiliki konfigurasi scan atau kunci jawaban. Silakan input kunci jawaban di menu <strong>Konfigurasi Scan</strong> terlebih dahulu.
        </div>
      )}

      {activeTemplate && filledKeyCount === 0 && (
        <div className="p-3.5 rounded-2xl border border-amber-200 bg-amber-50 text-xs text-amber-800">
          Konfigurasi <strong>{activeTemplate.name}</strong> belum memiliki kunci jawaban terisi. Anda tetap dapat memindai, namun skor benar otomatis bernilai 0.
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Camera Feed */}
        <div className="lg:col-span-7 space-y-3">
          <div className="bg-slate-950 rounded-2xl overflow-hidden border border-slate-800 relative">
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
                  <p className="text-sm text-slate-200">
                    {cameraError || 'Mengaktifkan kamera pemindai...'}
                  </p>
                  <button
                    type="button"
                    onClick={startCamera}
                    className="inline-flex items-center gap-2 px-4 min-h-[44px] rounded-xl bg-white/10 text-white text-xs font-medium hover:bg-white/20 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Aktifkan Ulang Kamera
                  </button>
                </div>
              )}

              {cameraReady && (
                <div className="pointer-events-none absolute inset-4 sm:inset-6 border-2 border-emerald-400/75 rounded-xl">
                  <div className="absolute -top-3 left-3 bg-slate-950/90 px-2.5 py-0.5 rounded-md text-[11px] font-medium text-emerald-300 flex items-center gap-1.5">
                    {autoScan && (
                      <span className="w-2 h-2 rounded-full bg-emerald-400" />
                    )}
                    {autoScan ? 'Auto-Scan Aktif' : 'Scan Manual'}
                  </div>
                </div>
              )}

              {isScanning && (
                <div className="absolute inset-0 bg-slate-950/55 flex items-center justify-center p-4">
                  <div className="bg-white rounded-2xl px-5 py-3.5 flex items-center gap-3 shadow-lg">
                    <Loader2 className="w-5 h-5 animate-spin text-[#0284C7]" />
                    <span className="text-sm font-semibold text-slate-900">
                      Memindai bulatan jawaban...
                    </span>
                  </div>
                </div>
              )}
            </div>

            <div className="p-3.5 sm:p-4 bg-slate-900 border-t border-slate-800 space-y-3">
              <div className="text-xs text-slate-300">
                {batchProgress || statusMessage}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setAutoScan((v) => !v)}
                  disabled={!cameraReady}
                  className={`inline-flex items-center justify-center gap-1.5 px-3 min-h-[46px] rounded-xl text-xs font-semibold transition-colors cursor-pointer disabled:opacity-40 ${
                    autoScan
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 hover:bg-amber-500/30'
                      : 'bg-slate-800 text-slate-200 border border-slate-700 hover:bg-slate-700'
                  }`}
                >
                  {autoScan ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  {autoScan ? 'Jeda Auto-Scan' : 'Auto-Scan'}
                </button>

                <button
                  type="button"
                  onClick={handleManualCapture}
                  disabled={!cameraReady || isScanning || !activeTemplate}
                  className="inline-flex items-center justify-center gap-1.5 px-4 min-h-[46px] rounded-xl bg-[#059669] text-white text-xs font-semibold hover:bg-emerald-700 active:scale-[0.98] disabled:opacity-40 cursor-pointer"
                >
                  <Zap className="w-4 h-4" />
                  Scan Manual
                </button>
              </div>
            </div>
          </div>

          {errorMsg && (
            <div className="p-3.5 rounded-2xl border border-red-200 bg-red-50 text-xs text-red-700">
              {errorMsg}
            </div>
          )}
        </div>

        {/* Latest Result & Session Log */}
        <div className="lg:col-span-5 space-y-4">
          {latestScan ? (
            <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 space-y-4">
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#059669]">
                    <CheckCircle2 className="w-4 h-4" />
                    Tersimpan di Database
                  </div>
                  <h2 className="mt-1 text-lg font-bold text-slate-900">
                    {latestScan.studentName}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {latestScan.studentNumber ? `No. ${latestScan.studentNumber} · ` : ''}
                    Kelas {latestScan.className || '-'} · {latestScan.subject || '-'}
                  </p>
                </div>

                <div className="text-right shrink-0">
                  <div className="text-3xl font-bold font-mono tabular-nums text-slate-900">
                    {latestScan.score}
                  </div>
                  <div
                    className={`text-xs font-semibold ${
                      latestScan.passed ? 'text-[#059669]' : 'text-[#DC2626]'
                    }`}
                  >
                    {latestScan.passed ? 'TUNTAS KKM' : 'BELUM TUNTAS'}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5 text-center bg-slate-50 rounded-xl p-3 border border-slate-200">
                <div>
                  <div className="text-[11px] text-slate-500">Benar</div>
                  <div className="text-base font-bold font-mono tabular-nums text-[#059669]">
                    {latestScan.correctCount}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Salah</div>
                  <div className="text-base font-bold font-mono tabular-nums text-[#DC2626]">
                    {latestScan.wrongCount}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Kosong</div>
                  <div className="text-base font-bold font-mono tabular-nums text-slate-700">
                    {latestScan.blankCount}
                  </div>
                </div>
              </div>

              <p className="text-xs text-slate-600 leading-relaxed">
                {latestScan.performanceSummary}
              </p>

              <div>
                <div className="text-xs font-semibold text-slate-700 mb-2">
                  Rincian Jawaban (Ketuk nomor untuk koreksi cepat):
                </div>
                <div className="grid grid-cols-4 sm:grid-cols-5 gap-2 max-h-52 overflow-y-auto pr-1">
                  {latestScan.answers.map((ans) => {
                    const qType =
                      ans.questionType ||
                      activeTemplate?.answerKey.find((k) => k.number === ans.number)?.type ||
                      'PG';
                    const isEditingThis = editingQNum === ans.number;
                    return (
                      <button
                        key={ans.number}
                        type="button"
                        onClick={() => {
                          if (!activeTemplate) return;
                          if (qType === 'PG' || qType === 'Pilihan Ganda') {
                            const maxOpt = activeTemplate.optionsCount;
                            const letters = Array.from({ length: maxOpt }, (_, i) =>
                              String.fromCharCode(65 + i)
                            );
                            const idx = letters.indexOf(ans.selected);
                            const next =
                              idx === -1
                                ? letters[0]
                                : idx + 1 < letters.length
                                  ? letters[idx + 1]
                                  : '';
                            setEditingQNum(null);
                            handleToggleAnswerCorrection(ans.number, next);
                          } else if (qType === 'B-S') {
                            const next =
                              ans.selected === 'B' ? 'S' : ans.selected === 'S' ? '' : 'B';
                            setEditingQNum(null);
                            handleToggleAnswerCorrection(ans.number, next);
                          } else {
                            if (isEditingThis) {
                              setEditingQNum(null);
                            } else {
                              setEditingQNum(ans.number);
                              setEditingValue(ans.selected || '');
                            }
                          }
                        }}
                        className={`min-h-[40px] px-2 rounded-xl border text-xs font-mono tabular-nums flex items-center justify-between gap-1 cursor-pointer ${
                          isEditingThis
                            ? 'ring-2 ring-[#0284C7] border-[#0284C7] bg-sky-50 text-sky-900'
                            : ans.isCorrect
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                              : 'bg-red-50 border-red-200 text-red-800'
                        }`}
                      >
                        <span className="shrink-0">{ans.number}.</span>
                        <span className="font-bold truncate">{ans.selected || '-'}</span>
                      </button>
                    );
                  })}
                </div>

                {editingQNum !== null &&
                  (() => {
                    const targetAns = latestScan.answers.find((a) => a.number === editingQNum);
                    if (!targetAns) return null;
                    const qType =
                      targetAns.questionType ||
                      activeTemplate?.answerKey.find((k) => k.number === editingQNum)?.type ||
                      'PG';
                    const maxOpt = activeTemplate?.optionsCount || 5;
                    const letters = Array.from({ length: Math.min(26, maxOpt) }, (_, i) =>
                      String.fromCharCode(65 + i)
                    );
                    const selectedSet = new Set(
                      editingValue
                        .toUpperCase()
                        .replace(/[^A-Z]/g, '')
                        .split('')
                        .filter(Boolean)
                    );

                    return (
                      <div className="mt-3 p-3 rounded-xl border border-slate-200 bg-slate-50 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="text-xs font-semibold text-slate-800">
                            Koreksi No. {editingQNum} ({qType})
                          </div>
                          <span className="text-[11px] text-slate-500 truncate max-w-[160px]">
                            Kunci: {targetAns.correctAnswer || '-'}
                          </span>
                        </div>

                        {qType === 'PGK / MCMA' ? (
                          <div className="space-y-2">
                            <div className="flex flex-wrap gap-1.5">
                              {letters.slice(0, 12).map((ltr) => {
                                const active = selectedSet.has(ltr);
                                return (
                                  <button
                                    key={ltr}
                                    type="button"
                                    onClick={() => {
                                      const next = new Set(selectedSet);
                                      if (next.has(ltr)) next.delete(ltr);
                                      else next.add(ltr);
                                      const joined = Array.from(next).sort().join(',');
                                      setEditingValue(joined);
                                      handleToggleAnswerCorrection(editingQNum, joined);
                                    }}
                                    className={`w-8 h-8 rounded-lg text-xs font-bold border cursor-pointer ${
                                      active
                                        ? 'bg-[#0284C7] border-[#0284C7] text-white'
                                        : 'bg-white border-slate-200 text-slate-700'
                                    }`}
                                  >
                                    {ltr}
                                  </button>
                                );
                              })}
                            </div>
                            <button
                              type="button"
                              onClick={() => setEditingQNum(null)}
                              className="text-xs font-semibold text-[#0284C7] cursor-pointer"
                            >
                              Selesai
                            </button>
                          </div>
                        ) : (
                          <div className="space-y-2">
                            <input
                              type="text"
                              value={editingValue}
                              onChange={(e) => setEditingValue(e.target.value)}
                              placeholder="Jawaban siswa..."
                              className="w-full px-3 min-h-[40px] rounded-lg border border-slate-200 bg-white text-xs text-slate-800"
                            />
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  handleToggleAnswerCorrection(editingQNum, editingValue, true);
                                  setEditingQNum(null);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 min-h-[34px] rounded-lg bg-[#059669] text-white text-xs font-semibold cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" />
                                Simpan & Benar
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  handleToggleAnswerCorrection(editingQNum, editingValue, false);
                                  setEditingQNum(null);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 min-h-[34px] rounded-lg bg-[#DC2626] text-white text-xs font-semibold cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                                Simpan & Salah
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingQNum(null)}
                                className="px-2.5 min-h-[34px] rounded-lg border border-slate-200 bg-white text-xs text-slate-600 cursor-pointer"
                              >
                                Tutup
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })()}
              </div>
            </div>
          ) : (
            <div className="bg-white border border-slate-200/90 rounded-2xl p-5 text-center space-y-1.5">
              <p className="text-sm font-semibold text-slate-800">
                Siap Memindai Lembar Jawaban
              </p>
              <p className="text-xs text-slate-500">
                Hasil penilaian siswa akan muncul di sini dan langsung tersimpan ke database.
              </p>
            </div>
          )}

          {/* Scanned Students List */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                Data Tersimpan ({templateScans.length})
              </h3>
              <span className="text-xs text-slate-500 truncate max-w-[160px]">
                {activeTemplate?.name || 'Semua'}
              </span>
            </div>

            {templateScans.length === 0 ? (
              <p className="text-xs text-slate-500 py-2">
                Belum ada LJK tersimpan untuk kunci jawaban ini.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
                {templateScans.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setLatestScan(item)}
                    className="w-full min-h-[52px] py-2.5 px-2 text-left hover:bg-slate-50 rounded-xl flex items-center justify-between gap-3 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 truncate">
                        {item.studentName}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {item.className || '-'} · {item.correctCount}/{item.totalQuestions} benar
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-sm font-bold font-mono tabular-nums text-slate-900">
                        {item.score}
                      </div>
                      <div
                        className={`text-[11px] font-medium ${
                          item.passed ? 'text-[#059669]' : 'text-[#DC2626]'
                        }`}
                      >
                        {item.passed ? 'Tuntas' : 'Belum'}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
