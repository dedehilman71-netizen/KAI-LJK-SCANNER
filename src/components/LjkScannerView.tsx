import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  CheckCircle2,
  ClipboardEdit,
  Flashlight,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  Save,
  Upload,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import {
  formatScanElementLabel,
  getTemplateConfigMeta,
  type GradedAnswer,
  type LjkTemplate,
  type ScanCustomField,
  type ScanElementKey,
  type ScanResult,
} from '../types/ljk';
import { createScanResult, updateScanResult } from '../services/localDbService';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import {
  gradeAllAnswers,
  gradeAnswerAgainstKey,
  parseMcmaLetters,
  roundScore,
} from '../utils/scoring';
import { SubMenuNavButtons } from './SubMenuNavButtons';

function enhanceCanvasForOmr(canvas: HTMLCanvasElement): string {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return canvas.toDataURL('image/jpeg', 0.95);

  const width = canvas.width;
  const height = canvas.height;
  if (width < 16 || height < 16) return canvas.toDataURL('image/jpeg', 0.95);

  try {
    const imgData = ctx.getImageData(0, 0, width, height);
    const data = imgData.data;

    // 1. Local illumination flattening (removes uneven camera shadows across the paper)
    const gridCols = 16;
    const gridRows = 16;
    const bgGrid = new Float32Array(gridCols * gridRows);

    for (let gy = 0; gy < gridRows; gy++) {
      const y0 = Math.floor((gy * height) / gridRows);
      const y1 = Math.floor(((gy + 1) * height) / gridRows);
      for (let gx = 0; gx < gridCols; gx++) {
        const x0 = Math.floor((gx * width) / gridCols);
        const x1 = Math.floor(((gx + 1) * width) / gridCols);
        const cellHist = new Uint16Array(256);
        let cellSamples = 0;
        const stepY = Math.max(1, Math.floor((y1 - y0) / 14));
        const stepX = Math.max(1, Math.floor((x1 - x0) / 14));
        for (let y = y0; y < y1; y += stepY) {
          const rowOff = y * width;
          for (let x = x0; x < x1; x += stepX) {
            const idx = (rowOff + x) * 4;
            const lum = Math.round(0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2]);
            cellHist[lum] += 1;
            cellSamples += 1;
          }
        }
        const target = Math.max(1, Math.floor(cellSamples * 0.88));
        let acc = 0;
        let p88 = 235;
        for (let b = 0; b < 256; b++) {
          acc += cellHist[b];
          if (acc >= target) {
            p88 = b;
            break;
          }
        }
        bgGrid[gy * gridCols + gx] = Math.max(95, p88);
      }
    }

    // Smooth the illumination grid to prevent block seams
    const smoothGrid = new Float32Array(gridCols * gridRows);
    for (let gy = 0; gy < gridRows; gy++) {
      for (let gx = 0; gx < gridCols; gx++) {
        let sum = 0;
        let cnt = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const ny = Math.min(gridRows - 1, Math.max(0, gy + dy));
            const nx = Math.min(gridCols - 1, Math.max(0, gx + dx));
            sum += bgGrid[ny * gridCols + nx];
            cnt += 1;
          }
        }
        smoothGrid[gy * gridCols + gx] = sum / cnt;
      }
    }

    // Apply bilinearly interpolated illumination gain + gentle pencil darkening LUT
    const lut = new Uint8ClampedArray(256);
    for (let v = 0; v < 256; v++) {
      const norm = v / 255;
      // Darken mid/low pencil & ink marks slightly while keeping paper bright white
      const boosted = v < 228 ? Math.pow(norm, 1.12) * 255 : Math.min(255, v + (255 - v) * 0.35);
      lut[v] = Math.round(boosted);
    }

    for (let y = 0; y < height; y++) {
      const fy = ((y + 0.5) / height) * gridRows - 0.5;
      const gy0 = Math.max(0, Math.min(gridRows - 1, Math.floor(fy)));
      const gy1 = Math.min(gridRows - 1, gy0 + 1);
      const wy = Math.max(0, Math.min(1, fy - gy0));
      const rowOff = y * width;

      for (let x = 0; x < width; x++) {
        const fx = ((x + 0.5) / width) * gridCols - 0.5;
        const gx0 = Math.max(0, Math.min(gridCols - 1, Math.floor(fx)));
        const gx1 = Math.min(gridCols - 1, gx0 + 1);
        const wx = Math.max(0, Math.min(1, fx - gx0));

        const b00 = smoothGrid[gy0 * gridCols + gx0];
        const b10 = smoothGrid[gy0 * gridCols + gx1];
        const b01 = smoothGrid[gy1 * gridCols + gx0];
        const b11 = smoothGrid[gy1 * gridCols + gx1];
        const bg = (b00 * (1 - wx) + b10 * wx) * (1 - wy) + (b01 * (1 - wx) + b11 * wx) * wy;
        const gain = Math.min(2.2, 244 / Math.max(95, bg));

        const idx = (rowOff + x) * 4;
        const r = Math.min(255, Math.round(data[idx] * gain));
        const g = Math.min(255, Math.round(data[idx + 1] * gain));
        const b = Math.min(255, Math.round(data[idx + 2] * gain));
        data[idx] = lut[r];
        data[idx + 1] = lut[g];
        data[idx + 2] = lut[b];
      }
    }

    // 2. Mild 3x3 edge sharpening so printed letters A-E and bubble borders stay crisp
    const src = new Uint8ClampedArray(data);
    const stride = width * 4;
    const sharpAmount = 0.35;
    for (let y = 1; y < height - 1; y++) {
      const rowStart = y * stride;
      for (let x = 1; x < width - 1; x++) {
        const i = rowStart + x * 4;
        for (let c = 0; c < 3; c++) {
          const center = src[i + c];
          const avgNeighbors =
            (src[i - 4 + c] + src[i + 4 + c] + src[i - stride + c] + src[i + stride + c]) * 0.25;
          const sharpened = center + (center - avgNeighbors) * sharpAmount;
          data[i + c] = sharpened < 0 ? 0 : sharpened > 255 ? 255 : Math.round(sharpened);
        }
      }
    }

    ctx.putImageData(imgData, 0, 0);
  } catch {
    // Fallback cleanly if canvas readback fails
  }

  return canvas.toDataURL('image/jpeg', 0.95);
}

async function enhanceUploadedImage(dataUrl: string): Promise<{ dataUrl: string; mimeType: string }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 2400;
      let targetW = img.naturalWidth || img.width;
      let targetH = img.naturalHeight || img.height;
      if (targetW > maxDim || targetH > maxDim) {
        const ratio = Math.min(maxDim / targetW, maxDim / targetH);
        targetW = Math.max(1, Math.round(targetW * ratio));
        targetH = Math.max(1, Math.round(targetH * ratio));
      }
      const offscreen = document.createElement('canvas');
      offscreen.width = targetW;
      offscreen.height = targetH;
      const ctx = offscreen.getContext('2d', { willReadFrequently: true });
      if (!ctx) {
        resolve({ dataUrl, mimeType: 'image/jpeg' });
        return;
      }
      ctx.drawImage(img, 0, 0, targetW, targetH);
      resolve({
        dataUrl: enhanceCanvasForOmr(offscreen),
        mimeType: 'image/jpeg',
      });
    };
    img.onerror = () => resolve({ dataUrl, mimeType: 'image/jpeg' });
    img.src = dataUrl;
  });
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

  const isOnline = useOnlineStatus();
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [autoScan, setAutoScan] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string>(
    'Mode default: Scan Manual. Arahkan kamera ke LJK lalu tekan tombol Scan Manual.'
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [latestScan, setLatestScan] = useState<ScanResult | null>(null);
  const [batchProgress, setBatchProgress] = useState<string | null>(null);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editingValue, setEditingValue] = useState<string>('');
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);

  const [manualInputOpen, setManualInputOpen] = useState(false);
  const [manualStudentName, setManualStudentName] = useState('');
  const [manualStudentNumber, setManualStudentNumber] = useState('');
  const [manualClassName, setManualClassName] = useState(activeTemplate?.className || '');
  const [manualDraftAnswers, setManualDraftAnswers] = useState<string[]>([]);
  const [isSavingManual, setIsSavingManual] = useState(false);

  useEffect(() => {
    if (!activeTemplate) {
      setManualDraftAnswers([]);
      setLatestScan(null);
      setEditingIndex(null);
      return;
    }
    setManualClassName(activeTemplate.className || '');
    setManualDraftAnswers(Array.from({ length: activeTemplate.answerKey.length }, () => ''));
    setLatestScan((prev) => (prev && prev.templateId !== activeTemplate.id ? null : prev));
    setEditingIndex(null);
  }, [activeTemplate]);

  const startCamera = useCallback(async () => {
    setCameraError(null);
    setTorchOn(false);
    setTorchSupported(false);
    try {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1920 },
          height: { ideal: 1440 },
        },
        audio: false,
      });
      streamRef.current = stream;

      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack && typeof videoTrack.getCapabilities === 'function') {
        const caps = videoTrack.getCapabilities() as MediaTrackCapabilities & {
          torch?: boolean;
          focusMode?: string[];
        };
        if (caps.torch) {
          setTorchSupported(true);
        }
        if (Array.isArray(caps.focusMode) && caps.focusMode.includes('continuous')) {
          videoTrack
            .applyConstraints({
              advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet],
            })
            .catch(() => {
              // Ignore if browser does not allow focus constraint adjustment
            });
        }
      }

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
        'Kamera langsung tidak aktif atau izin ditolak. Gunakan tombol "Kamera HP" atau "Unggah Foto" di atas.'
      );
    }
  }, []);

  const toggleTorch = useCallback(async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
      setTorchOn(false);
    }
  }, [torchOn]);

  useEffect(() => {
    startCamera();
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, [startCamera]);

  // Keep Android screen awake while camera scanner is active & recover ended stream on resume
  useEffect(() => {
    const requestWakeLock = async () => {
      try {
        const nav = navigator as Navigator & {
          wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
        };
        if (cameraReady && document.visibilityState === 'visible' && nav.wakeLock) {
          if (wakeLockRef.current) {
            await wakeLockRef.current.release().catch(() => {});
          }
          wakeLockRef.current = await nav.wakeLock.request('screen');
        }
      } catch {
        // WakeLock optional on older WebViews
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        requestWakeLock();
        const track = streamRef.current?.getVideoTracks()[0];
        if (!track || track.readyState === 'ended') {
          startCamera();
        }
      } else if (wakeLockRef.current) {
        wakeLockRef.current.release().catch(() => {});
        wakeLockRef.current = null;
      }
    };

    requestWakeLock();
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      if (wakeLockRef.current) {
        wakeLockRef.current.release().catch(() => {});
        wakeLockRef.current = null;
      }
    };
  }, [cameraReady, startCamera]);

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
      if (!navigator.onLine) {
        setAutoScan(false);
        setManualInputOpen(true);
        setErrorMsg(
          'Perangkat sedang offline. Pemindaian otomatis memerlukan internet; silakan gunakan Input Manual Offline untuk menilai dan menyimpan langsung ke perangkat.'
        );
        return 'abort_batch';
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
              numberingMode: templateMeta.numberingMode,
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
          ...(Array.isArray(data.customFields) && data.customFields.length > 0
            ? { customFields: data.customFields as ScanCustomField[] }
            : {}),
          scanSource,
          answers: data.answers as GradedAnswer[],
          correctCount: data.correctCount,
          wrongCount: data.wrongCount,
          blankCount: data.blankCount,
          totalQuestions: data.totalQuestions,
          earnedPoints: data.earnedPoints,
          maxPoints: data.maxPoints,
          score: data.score,
          passed: data.passed,
          performanceSummary: data.performanceSummary,
        });

        setLatestScan(saved);
        setEditingIndex(null);
        onScanSaved(saved);
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate(45);
        }
        setStatusMessage(
          `LJK "${saved.studentName}" (Nilai: ${saved.score}) tersimpan di perangkat.`
        );
      } catch (err) {
        const isNetworkError =
          (typeof navigator !== 'undefined' && !navigator.onLine) ||
          err instanceof TypeError ||
          (err instanceof Error && /failed to fetch|network/i.test(err.message));
        if (isNetworkError) {
          setAutoScan(false);
          setManualInputOpen(true);
          setErrorMsg(
            'Koneksi internet terputus. Gunakan Input Manual untuk tetap menilai dan menyimpan ke perangkat (otomatis tersinkron saat online).'
          );
          return 'abort_batch';
        }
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
    [activeElements, activeMaxGrade, activeTemplate, onScanSaved, templateMeta.numberingMode, uid]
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
    const rawW = video.videoWidth || 1920;
    const rawH = video.videoHeight || 1440;
    const maxDim = 2400;
    const scale = rawW > maxDim || rawH > maxDim ? Math.min(maxDim / rawW, maxDim / rawH) : 1;
    canvas.width = Math.max(1, Math.round(rawW * scale));
    canvas.height = Math.max(1, Math.round(rawH * scale));
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    return enhanceCanvasForOmr(canvas);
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

  const handleBatchUpload = async (list: File[]) => {
    if (list.length === 0) return;
    for (let i = 0; i < list.length; i++) {
      const file = list[i];
      setBatchProgress(`Memindai berkas ${i + 1} dari ${list.length}: ${file.name}`);
      const rawDataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Gagal membaca berkas gambar.'));
        reader.readAsDataURL(file);
      });
      const enhanced = await enhanceUploadedImage(rawDataUrl);
      const outcome = await performScan(enhanced.dataUrl, enhanced.mimeType, 'upload');
      if (outcome === 'abort_batch') break;
    }
    setBatchProgress(null);
  };

  const handleSaveManualOffline = async () => {
    if (!activeTemplate) return;
    setIsSavingManual(true);
    setErrorMsg(null);
    try {
      const graded = gradeAllAnswers({
        answerKey: activeTemplate.answerKey,
        rawAnswers: activeTemplate.answerKey.map((_, idx) => ({
          selected: manualDraftAnswers[idx] || '',
        })),
        passingGradePercent: activeTemplate.passingGrade,
        maxGrade: activeMaxGrade,
      });

      const studentNameClean =
        manualStudentName.trim() ||
        (manualStudentNumber.trim()
          ? `Peserta ${manualStudentNumber.trim()}`
          : `Siswa #${scans.filter((s) => s.templateId === activeTemplate.id).length + 1}`);

      const saved = await createScanResult(uid, {
        templateId: activeTemplate.id,
        templateName: activeTemplate.name,
        studentName: studentNameClean,
        studentNumber: manualStudentNumber.trim(),
        className: manualClassName.trim() || activeTemplate.className || '',
        subject: activeTemplate.subject || '',
        examDate: new Date().toISOString().slice(0, 10),
        birthDate: '',
        scanSource: 'camera_manual',
        answers: graded.answers,
        correctCount: graded.correctCount,
        wrongCount: graded.wrongCount,
        blankCount: graded.blankCount,
        totalQuestions: graded.answers.length,
        earnedPoints: graded.earnedPoints,
        maxPoints: graded.maxPoints,
        score: graded.score,
        passed: graded.passed,
        performanceSummary: graded.performanceSummary,
      });

      setLatestScan(saved);
      setEditingIndex(null);
      onScanSaved(saved);
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(35);
      }
      setManualStudentName('');
      setManualStudentNumber('');
      setManualDraftAnswers(Array.from({ length: activeTemplate.answerKey.length }, () => ''));
      setManualInputOpen(false);
      setStatusMessage(
        `Input manual "${saved.studentName}" (Nilai: ${saved.score}) tersimpan di perangkat.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan hasil input manual.');
    } finally {
      setIsSavingManual(false);
    }
  };

  const handleToggleAnswerCorrection = async (
    slotIndex: number,
    newSelected: string,
    explicitCorrect?: boolean
  ) => {
    const scanTemplate =
      templates.find((t) => t.id === latestScan?.templateId) || activeTemplate;
    if (!latestScan || !scanTemplate) return;
    const scanMaxGrade = getTemplateConfigMeta(scanTemplate).maxGrade;
    const rawEntries = latestScan.answers.map((ans, idx) => {
      if (idx === slotIndex) {
        return { selected: newSelected, explicitCorrect };
      }
      const keyItem = scanTemplate.answerKey[idx];
      const qType = ans.questionType || keyItem?.type || 'PG';
      const pts = Number(keyItem?.points ?? 1) || 1;
      const autoEval = gradeAnswerAgainstKey({
        questionType: qType,
        selectedRaw: ans.selected,
        correctRaw: ans.correctAnswer,
        points: pts,
      });
      return {
        selected: ans.selected,
        ...(autoEval.isCorrect !== ans.isCorrect ? { explicitCorrect: ans.isCorrect } : {}),
      };
    });

    const regraded = gradeAllAnswers({
      answerKey: scanTemplate.answerKey.map((k, idx) => ({
        ...k,
        answer: latestScan.answers[idx]?.correctAnswer ?? k.answer,
        type: latestScan.answers[idx]?.questionType ?? k.type,
      })),
      rawAnswers: rawEntries,
      passingGradePercent: scanTemplate.passingGrade,
      maxGrade: scanMaxGrade,
    });

    await updateScanResult(latestScan.id, {
      studentName: latestScan.studentName,
      studentNumber: latestScan.studentNumber,
      className: latestScan.className,
      subject: latestScan.subject,
      examDate: latestScan.examDate,
      birthDate: latestScan.birthDate,
      answers: regraded.answers,
      correctCount: regraded.correctCount,
      wrongCount: regraded.wrongCount,
      blankCount: regraded.blankCount,
      earnedPoints: regraded.earnedPoints,
      maxPoints: regraded.maxPoints,
      score: regraded.score,
      passed: regraded.passed,
      performanceSummary: regraded.performanceSummary,
    });

    const updatedRecord: ScanResult = {
      ...latestScan,
      answers: regraded.answers,
      correctCount: regraded.correctCount,
      wrongCount: regraded.wrongCount,
      blankCount: regraded.blankCount,
      earnedPoints: regraded.earnedPoints,
      maxPoints: regraded.maxPoints,
      score: regraded.score,
      passed: regraded.passed,
      performanceSummary: regraded.performanceSummary,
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
              {activeElements.map((el) => formatScanElementLabel(el)).filter(Boolean).join(', ')}{' '}
              · Nilai Maks: {activeMaxGrade}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto">
          <select
            value={activeTemplate?.id || ''}
            onChange={(e) => onSelectTemplate(e.target.value)}
            className="w-full sm:w-auto sm:min-w-[200px] px-3 min-h-[44px] rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:border-[#0284C7]"
          >
            {templates.length === 0 && <option value="">Belum ada konfigurasi</option>}
            {templates.map((tpl) => (
              <option key={tpl.id} value={tpl.id}>
                {tpl.name} ({tpl.totalQuestions} Soal)
              </option>
            ))}
          </select>

          <label className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3.5 min-h-[44px] rounded-xl border border-emerald-200 bg-emerald-50/70 text-xs font-semibold text-[#059669] hover:bg-emerald-100/70 cursor-pointer shrink-0">
            <Camera className="w-4 h-4" />
            <span>Kamera HP</span>
            <input
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(e) => {
                const picked = e.target.files ? Array.from(e.target.files) : [];
                e.target.value = '';
                handleBatchUpload(picked);
              }}
              className="hidden"
            />
          </label>

          <label className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3.5 min-h-[44px] rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer shrink-0">
            <Upload className="w-4 h-4" />
            <span>Unggah Foto</span>
            <input
              type="file"
              accept="image/*"
              multiple
              onChange={(e) => {
                const picked = e.target.files ? Array.from(e.target.files) : [];
                e.target.value = '';
                handleBatchUpload(picked);
              }}
              className="hidden"
            />
          </label>

          <button
            type="button"
            onClick={() => setManualInputOpen((v) => !v)}
            disabled={!activeTemplate}
            className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3.5 min-h-[44px] rounded-xl border text-xs font-semibold cursor-pointer shrink-0 transition-colors disabled:opacity-45 ${
              manualInputOpen
                ? 'bg-[#0284C7] border-[#0284C7] text-white'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <ClipboardEdit className="w-4 h-4" />
            <span>Input Manual</span>
          </button>
        </div>
      </div>

      {!isOnline && (
        <div className="p-3.5 rounded-2xl border border-amber-200 bg-amber-50 flex items-start sm:items-center justify-between gap-3 text-xs text-amber-900">
          <div className="flex items-center gap-2">
            <WifiOff className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              <strong>Mode Offline:</strong> Pemindaian AI kamera butuh koneksi internet. Anda tetap bisa menilai lewat <strong>Input Manual</strong> dan menyimpannya ke database perangkat.
            </span>
          </div>
          {activeTemplate && !manualInputOpen && (
            <button
              type="button"
              onClick={() => setManualInputOpen(true)}
              className="px-3 py-1.5 rounded-lg bg-amber-600 text-white font-semibold shrink-0 cursor-pointer"
            >
              Buka Input Manual
            </button>
          )}
        </div>
      )}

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

              <div className={`grid gap-2.5 ${torchSupported ? 'grid-cols-3' : 'grid-cols-2'}`}>
                <button
                  type="button"
                  onClick={() => setAutoScan((v) => !v)}
                  disabled={!cameraReady}
                  className={`inline-flex items-center justify-center gap-1.5 px-3 min-h-[48px] rounded-xl text-xs font-semibold transition-colors cursor-pointer disabled:opacity-40 ${
                    autoScan
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 hover:bg-amber-500/30'
                      : 'bg-slate-800 text-slate-200 border border-slate-700 hover:bg-slate-700'
                  }`}
                >
                  {autoScan ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  <span className="truncate">{autoScan ? 'Jeda Auto' : 'Auto-Scan'}</span>
                </button>

                {torchSupported && (
                  <button
                    type="button"
                    onClick={toggleTorch}
                    disabled={!cameraReady}
                    className={`inline-flex items-center justify-center gap-1.5 px-3 min-h-[48px] rounded-xl text-xs font-semibold transition-colors cursor-pointer disabled:opacity-40 ${
                      torchOn
                        ? 'bg-yellow-400 text-slate-950 border border-yellow-300'
                        : 'bg-slate-800 text-slate-200 border border-slate-700 hover:bg-slate-700'
                    }`}
                  >
                    <Flashlight className="w-4 h-4" />
                    <span>{torchOn ? 'Flash On' : 'Flash'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleManualCapture}
                  disabled={!cameraReady || isScanning || !activeTemplate}
                  className="inline-flex items-center justify-center gap-1.5 px-4 min-h-[48px] rounded-xl bg-[#059669] text-white text-xs font-semibold hover:bg-emerald-700 active:scale-[0.98] disabled:opacity-40 cursor-pointer"
                >
                  <Zap className="w-4 h-4" />
                  <span>Scan Manual</span>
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

        {/* Latest Result, Offline Manual Input & Session Log */}
        <div className="lg:col-span-5 space-y-4">
          {manualInputOpen && activeTemplate && (
            <div className="bg-white border border-sky-200 rounded-2xl p-4 sm:p-5 space-y-4 shadow-sm">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
                <div>
                  <h2 className="text-sm sm:text-base font-bold text-slate-900">
                    Input & Penilaian Manual
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Berjalan online maupun offline; semua tipe soal termasuk MCMA otomatis dinilai.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setManualInputOpen(false)}
                  aria-label="Tutup input manual"
                  className="min-w-[44px] min-h-[44px] rounded-xl hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  value={manualStudentName}
                  onChange={(e) => setManualStudentName(e.target.value)}
                  placeholder="Nama Lengkap Siswa"
                  className="sm:col-span-2 px-3 min-h-[40px] rounded-xl border border-slate-200 text-xs font-medium text-slate-900"
                />
                <input
                  type="text"
                  value={manualStudentNumber}
                  onChange={(e) => setManualStudentNumber(e.target.value)}
                  placeholder="No. Peserta"
                  className="px-3 min-h-[40px] rounded-xl border border-slate-200 text-xs font-mono text-slate-900"
                />
                <input
                  type="text"
                  value={manualClassName}
                  onChange={(e) => setManualClassName(e.target.value)}
                  placeholder="Kelas"
                  className="sm:col-span-3 px-3 min-h-[40px] rounded-xl border border-slate-200 text-xs font-medium text-slate-900"
                />
              </div>

              <div className="max-h-64 overflow-y-auto space-y-2 pr-1">
                {activeTemplate.answerKey.map((kItem, idx) => {
                  const val = manualDraftAnswers[idx] || '';
                  const qType = kItem.type || 'PG';
                  const maxOpt = Math.min(26, kItem.optionsCount || activeTemplate.optionsCount || 5);
                  const letters = Array.from({ length: maxOpt }, (_, i) =>
                    String.fromCharCode(65 + i)
                  );

                  return (
                    <div
                      key={`man-${idx}-${kItem.number}`}
                      className="flex items-center justify-between gap-2 p-2 rounded-xl bg-slate-50 border border-slate-200/80"
                    >
                      <div className="text-xs font-mono font-semibold text-slate-700 shrink-0">
                        {kItem.number}.{' '}
                        <span className="text-[10px] font-sans text-slate-500">
                          ({qType === 'PGK / MCMA' ? 'MCMA' : qType})
                        </span>
                      </div>

                      {qType === 'PG' || qType === 'PGK / MCMA' ? (
                        <div className="flex items-center gap-1 flex-wrap justify-end">
                          {letters.map((ltr) => {
                            const selectedSet = new Set(parseMcmaLetters(val));
                            const active =
                              qType === 'PG' ? val === ltr : selectedSet.has(ltr);
                            return (
                              <button
                                key={ltr}
                                type="button"
                                onClick={() => {
                                  setManualDraftAnswers((prev) => {
                                    const next = [...prev];
                                    if (qType === 'PG') {
                                      next[idx] = val === ltr ? '' : ltr;
                                    } else {
                                      const s = new Set(parseMcmaLetters(val));
                                      if (s.has(ltr)) s.delete(ltr);
                                      else s.add(ltr);
                                      next[idx] = Array.from(s).sort().join(',');
                                    }
                                    return next;
                                  });
                                }}
                                className={`min-w-[40px] min-h-[40px] px-2 rounded-xl text-xs font-mono font-bold border cursor-pointer ${
                                  active
                                    ? qType === 'PGK / MCMA'
                                      ? 'bg-indigo-600 border-indigo-600 text-white'
                                      : 'bg-[#0284C7] border-[#0284C7] text-white'
                                    : 'bg-white border-slate-300 text-slate-700'
                                }`}
                              >
                                {ltr}
                              </button>
                            );
                          })}
                        </div>
                      ) : qType === 'B-S' ? (
                        <div className="flex items-center gap-1.5">
                          {['B', 'S'].map((opt) => (
                            <button
                              key={opt}
                              type="button"
                              onClick={() =>
                                setManualDraftAnswers((prev) => {
                                  const next = [...prev];
                                  next[idx] = val === opt ? '' : opt;
                                  return next;
                                })
                              }
                              className={`min-w-[42px] min-h-[40px] rounded-xl text-xs font-mono font-bold border cursor-pointer ${
                                val === opt
                                  ? 'bg-[#059669] border-[#059669] text-white'
                                  : 'bg-white border-slate-300 text-slate-700'
                              }`}
                            >
                              {opt}
                            </button>
                          ))}
                        </div>
                      ) : (
                        <input
                          type="text"
                          value={val}
                          onChange={(e) =>
                            setManualDraftAnswers((prev) => {
                              const next = [...prev];
                              next[idx] = e.target.value;
                              return next;
                            })
                          }
                          placeholder="Jawaban..."
                          className="w-40 px-3 min-h-[40px] rounded-xl border border-slate-200 bg-white text-xs"
                        />
                      )}
                    </div>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={handleSaveManualOffline}
                disabled={isSavingManual}
                className="w-full inline-flex items-center justify-center gap-2 px-4 min-h-[44px] rounded-xl bg-[#059669] text-white text-xs font-semibold hover:bg-emerald-700 cursor-pointer disabled:opacity-50"
              >
                {isSavingManual ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-4 h-4" />
                )}
                Hitung & Simpan ke Perangkat
              </button>
            </div>
          )}

          {latestScan ? (
            <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 space-y-4">
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#059669]">
                    <CheckCircle2 className="w-4 h-4" />
                    {isOnline ? 'Tersimpan & Siap Sinkron' : 'Tersimpan di Perangkat'}
                  </div>
                  <h2 className="mt-1 text-lg font-bold text-slate-900">
                    {latestScan.studentName}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {latestScan.studentNumber ? `No. ${latestScan.studentNumber} · ` : ''}
                    Kelas {latestScan.className || '-'} · {latestScan.subject || '-'}
                  </p>
                  {latestScan.customFields && latestScan.customFields.length > 0 && (
                    <p className="text-[11px] text-slate-600 mt-1">
                      {latestScan.customFields
                        .map((f) => `${f.label}: ${f.value}`)
                        .join(' · ')}
                    </p>
                  )}
                </div>

                <div className="text-right shrink-0">
                  <div className="text-3xl font-bold font-mono tabular-nums text-slate-900">
                    {latestScan.score}
                  </div>
                  {latestScan.earnedPoints !== undefined &&
                    latestScan.maxPoints !== undefined && (
                      <div className="text-[11px] font-mono tabular-nums text-slate-500">
                        Skor {roundScore(latestScan.earnedPoints)}/{roundScore(latestScan.maxPoints)}
                      </div>
                    )}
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
                  {(() => {
                    const numCounts = new Map<number, number>();
                    for (const a of latestScan.answers) {
                      numCounts.set(a.number, (numCounts.get(a.number) || 0) + 1);
                    }
                    const hasRepeatedNumbers = Array.from(numCounts.values()).some((c) => c > 1);
                    return latestScan.answers.map((ans, ansIdx) => {
                      const keyItem = activeTemplate?.answerKey[ansIdx];
                      const qType = ans.questionType || keyItem?.type || 'PG';
                      const shortType =
                        qType === 'PGK / MCMA'
                          ? 'MCMA'
                          : qType === 'Uraian Singkat'
                            ? 'Uraian'
                            : qType === 'Menjodohkan'
                              ? 'Jodoh'
                              : qType;
                      const isEditingThis = editingIndex === ansIdx;
                      const isPartialMcma =
                        qType === 'PGK / MCMA' &&
                        !ans.isCorrect &&
                        (ans.earnedPoints || 0) > 0;
                      const mcmaBadge =
                        qType === 'PGK / MCMA' &&
                        ans.matchedCount !== undefined &&
                        ans.keyCount !== undefined &&
                        ans.keyCount > 0
                          ? `+${ans.earnedPoints ?? 0}`
                          : null;

                      return (
                        <button
                          key={`${ansIdx}-${ans.number}-${qType}`}
                          type="button"
                          onClick={() => {
                            if (!activeTemplate) return;
                            if (qType === 'PG' || qType === 'Pilihan Ganda') {
                              const maxOpt = keyItem?.optionsCount || activeTemplate.optionsCount;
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
                              setEditingIndex(null);
                              handleToggleAnswerCorrection(ansIdx, next);
                            } else if (qType === 'B-S') {
                              const next =
                                ans.selected === 'B' ? 'S' : ans.selected === 'S' ? '' : 'B';
                              setEditingIndex(null);
                              handleToggleAnswerCorrection(ansIdx, next);
                            } else {
                              if (isEditingThis) {
                                setEditingIndex(null);
                              } else {
                                setEditingIndex(ansIdx);
                                setEditingValue(ans.selected || '');
                              }
                            }
                          }}
                          className={`min-h-[42px] px-2 py-1 rounded-xl border text-xs font-mono tabular-nums flex flex-col justify-center cursor-pointer ${
                            isEditingThis
                              ? 'ring-2 ring-[#0284C7] border-[#0284C7] bg-sky-50 text-sky-900'
                              : ans.isCorrect
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                : isPartialMcma
                                  ? 'bg-amber-50 border-amber-200 text-amber-800'
                                  : 'bg-red-50 border-red-200 text-red-800'
                          }`}
                          title={`No. ${ans.number} (${qType})${
                            ans.earnedPoints !== undefined
                              ? ` · Skor ${ans.earnedPoints}/${ans.maxPoints ?? 1}`
                              : ''
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1 w-full">
                            <span className="shrink-0">
                              {ans.number}
                              {hasRepeatedNumbers ? (
                                <span className="text-[9px] opacity-70 ml-0.5">({shortType})</span>
                              ) : (
                                '.'
                              )}
                            </span>
                            <span className="font-bold truncate">{ans.selected || '-'}</span>
                          </div>
                          {mcmaBadge && (
                            <div className="text-[9px] font-semibold opacity-85 text-right w-full leading-tight">
                              {ans.matchedCount}/{ans.keyCount} ({mcmaBadge})
                            </div>
                          )}
                        </button>
                      );
                    });
                  })()}
                </div>

                {editingIndex !== null &&
                  (() => {
                    const targetAns = latestScan.answers[editingIndex];
                    if (!targetAns) return null;
                    const keyItem = activeTemplate?.answerKey[editingIndex];
                    const qType = targetAns.questionType || keyItem?.type || 'PG';
                    const maxOpt = keyItem?.optionsCount || activeTemplate?.optionsCount || 5;
                    const letters = Array.from({ length: Math.min(26, maxOpt) }, (_, i) =>
                      String.fromCharCode(65 + i)
                    );
                    const selectedSet = new Set(parseMcmaLetters(editingValue));

                    return (
                      <div className="mt-3 p-3 rounded-xl border border-slate-200 bg-slate-50 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="text-xs font-semibold text-slate-800">
                            Koreksi No. {targetAns.number} ({qType})
                          </div>
                          <span className="text-[11px] text-slate-500 truncate max-w-[160px]">
                            Kunci: {targetAns.correctAnswer || '-'}
                          </span>
                        </div>

                        {qType === 'PGK / MCMA' ? (
                          <div className="space-y-2">
                            <div className="flex flex-wrap gap-1.5">
                              {letters.map((ltr) => {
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
                                      handleToggleAnswerCorrection(editingIndex, joined);
                                    }}
                                    className={`min-w-[40px] min-h-[40px] rounded-xl text-xs font-bold border cursor-pointer ${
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
                              onClick={() => setEditingIndex(null)}
                              className="min-h-[40px] px-3 rounded-lg text-xs font-semibold text-[#0284C7] hover:bg-sky-50 cursor-pointer"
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
                              className="w-full px-3 min-h-[44px] rounded-xl border border-slate-200 bg-white text-xs text-slate-800"
                            />
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  handleToggleAnswerCorrection(editingIndex, editingValue, true);
                                  setEditingIndex(null);
                                }}
                                className="inline-flex items-center gap-1 px-3 min-h-[42px] rounded-xl bg-[#059669] text-white text-xs font-semibold cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" />
                                Simpan & Benar
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  handleToggleAnswerCorrection(editingIndex, editingValue, false);
                                  setEditingIndex(null);
                                }}
                                className="inline-flex items-center gap-1 px-3 min-h-[42px] rounded-xl bg-[#DC2626] text-white text-xs font-semibold cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                                Simpan & Salah
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingIndex(null)}
                                className="px-3 min-h-[42px] rounded-xl border border-slate-200 bg-white text-xs text-slate-600 cursor-pointer"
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
                Hasil penilaian siswa akan muncul di sini dan langsung tersimpan ke database perangkat.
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
                    onClick={() => {
                      setLatestScan(item);
                      setEditingIndex(null);
                    }}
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
