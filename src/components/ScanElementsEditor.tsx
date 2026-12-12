import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  CheckCircle2,
  Loader2,
  Plus,
  Save,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  formatScanElementLabel,
  normalizeScanElementList,
  SCAN_ELEMENT_SUGGESTIONS,
  type ScanElementKey,
} from '../types/ljk';
import { SubMenuNavButtons } from './SubMenuNavButtons';

interface ScanElementRow {
  id: string;
  label: string;
  confirmed: boolean;
}

interface ScanElementsEditorProps {
  scanElements: ScanElementKey[];
  activeTemplateName?: string | null;
  onSaveScanElements: (elements: ScanElementKey[]) => Promise<void> | void;
  onBack: () => void;
  onReturnHome: () => void;
  onGoToScan: () => void;
}

export function ScanElementsEditor({
  scanElements,
  activeTemplateName,
  onSaveScanElements,
  onBack,
  onReturnHome,
  onGoToScan,
}: ScanElementsEditorProps) {
  const [rows, setRows] = useState<ScanElementRow[]>(() => {
    const initial = normalizeScanElementList(scanElements);
    const list = initial.length > 0 ? initial : ['Nama Lengkap'];
    return list.map((label, idx) => ({
      id: `el_${idx + 1}_${Date.now()}`,
      label,
      confirmed: true,
    }));
  });
  const [warningMsg, setWarningMsg] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [showSavedToast, setShowSavedToast] = useState(false);
  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const pendingFocusIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!showSavedToast) return;
    const timer = window.setTimeout(() => setShowSavedToast(false), 4000);
    return () => window.clearTimeout(timer);
  }, [showSavedToast]);

  useEffect(() => {
    if (!pendingFocusIdRef.current) return;
    const target = inputRefs.current[pendingFocusIdRef.current];
    pendingFocusIdRef.current = null;
    if (target) {
      target.focus();
    }
  }, [rows]);

  const handleLabelChange = (id: string, value: string) => {
    setWarningMsg(null);
    setSavedSuccess(false);
    setRows((prev) =>
      prev.map((row) =>
        row.id === id ? { ...row, label: value.slice(0, 60), confirmed: false } : row
      )
    );
  };

  const handleConfirmRow = (id: string) => {
    const target = rows.find((r) => r.id === id);
    if (!target) return;
    const cleaned = formatScanElementLabel(target.label);
    if (!cleaned) {
      setWarningMsg('Isi nama elemen scan terlebih dahulu sebelum menekan ✓.');
      return;
    }
    const isDuplicate = rows.some(
      (r) =>
        r.id !== id &&
        formatScanElementLabel(r.label).toLowerCase() === cleaned.toLowerCase()
    );
    if (isDuplicate) {
      setWarningMsg(`Elemen "${cleaned}" sudah ada pada daftar.`);
      return;
    }
    setWarningMsg(null);
    setSavedSuccess(false);
    setRows((prev) =>
      prev.map((row) =>
        row.id === id ? { ...row, label: cleaned, confirmed: !row.confirmed } : row
      )
    );
  };

  const handleRemoveRow = (id: string) => {
    setWarningMsg(null);
    setSavedSuccess(false);
    setRows((prev) => {
      if (prev.length === 1) {
        return [{ ...prev[0], label: '', confirmed: false }];
      }
      return prev.filter((row) => row.id !== id);
    });
  };

  const handleAddRow = () => {
    if (rows.length >= 25) {
      setWarningMsg('Maksimal 25 elemen scan per konfigurasi.');
      return;
    }
    setWarningMsg(null);
    setSavedSuccess(false);
    const newId = `el_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
    pendingFocusIdRef.current = newId;
    setRows((prev) => [...prev, { id: newId, label: '', confirmed: false }]);
  };

  const handleSaveAll = async () => {
    const normalized = normalizeScanElementList(rows.map((r) => r.label));
    if (normalized.length === 0) {
      setWarningMsg('Masukkan minimal 1 Elemen Scan (misal: Nama Lengkap atau Jawaban Peserta).');
      return;
    }
    setWarningMsg(null);
    setIsSaving(true);
    try {
      await onSaveScanElements(normalized);
      setRows(
        normalized.map((label, idx) => ({
          id: `el_${idx + 1}_${Date.now()}`,
          label,
          confirmed: true,
        }))
      );
      setSavedSuccess(true);
      setShowSavedToast(true);
    } catch (err) {
      setWarningMsg(err instanceof Error ? err.message : 'Gagal menyimpan elemen scan.');
    } finally {
      setIsSaving(false);
    }
  };

  const validCount = normalizeScanElementList(rows.map((r) => r.label)).length;

  return (
    <div className="max-w-[980px] mx-auto px-4 sm:px-6 py-5 sm:py-8 space-y-5 sm:space-y-6">
      {/* Header */}
      <div className="flex items-start sm:items-center gap-3.5 pb-4 border-b border-slate-200/80">
        <SubMenuNavButtons onBack={onBack} onHome={onReturnHome} />

        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 flex-wrap">
            <button
              type="button"
              onClick={onReturnHome}
              className="font-bold text-[#0284C7] hover:underline cursor-pointer"
            >
              KAI LJK SCANNER
            </button>
            <span aria-hidden="true">·</span>
            <span>Elemen Scan</span>
            {activeTemplateName && (
              <>
                <span aria-hidden="true">·</span>
                <span className="truncate">{activeTemplateName}</span>
              </>
            )}
          </div>
          <h1 className="mt-1 text-xl sm:text-2xl font-bold text-slate-900">Elemen Scan</h1>
          <p className="mt-1 text-xs sm:text-sm text-slate-600">
            Ketik elemen LJK yang ingin dibaca saat pemindaian, tekan ✓ untuk konfirmasi atau ✕ untuk menghapus elemen.
          </p>
        </div>
      </div>

      {savedSuccess && (
        <div className="p-4 rounded-2xl border border-emerald-200 bg-emerald-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-emerald-800 text-xs sm:text-sm font-medium">
            <CheckCircle2 className="w-5 h-5 text-[#059669] shrink-0" />
            <span>
              Elemen Scan ({validCount} elemen) berhasil disimpan ke database perangkat.
            </span>
          </div>
          <button
            type="button"
            onClick={onGoToScan}
            className="inline-flex items-center justify-center gap-1.5 px-4 min-h-[44px] rounded-xl bg-[#059669] text-white text-xs font-semibold hover:bg-emerald-700 cursor-pointer shrink-0"
          >
            <Camera className="w-4 h-4" />
            Lanjut Scan LJK
          </button>
        </div>
      )}

      {warningMsg && (
        <div className="p-3.5 rounded-2xl border border-amber-200 bg-amber-50 text-xs sm:text-sm text-amber-900">
          {warningMsg}
        </div>
      )}

      {/* Horizontal Elemen Scan Form */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <h2 className="text-sm sm:text-base font-semibold text-slate-900">
              Daftar Elemen Scan LJK
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Contoh: Nama Lengkap, Kelas, Nomor Peserta Ujian, Mata Pelajaran, NISN, Ruang Ujian, atau Jawaban Peserta.
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums font-semibold text-[#0284C7]">
            {validCount} elemen aktif
          </span>
        </div>

        <datalist id="scan-element-suggestions">
          {SCAN_ELEMENT_SUGGESTIONS.map((item) => (
            <option key={item} value={item} />
          ))}
        </datalist>

        <div className="space-y-2.5">
          {rows.map((row, idx) => (
            <div
              key={row.id}
              className={`rounded-xl border p-2.5 sm:p-3 transition-colors overflow-x-auto ${
                row.confirmed
                  ? 'border-emerald-300 bg-emerald-50/40'
                  : 'border-slate-200 bg-slate-50/50'
              }`}
            >
              <div className="flex items-center gap-2.5 flex-nowrap whitespace-nowrap min-w-max sm:min-w-0">
                <span className="w-7 text-center text-xs sm:text-sm font-mono tabular-nums font-bold text-slate-500 shrink-0">
                  {idx + 1}.
                </span>

                <input
                  ref={(el) => {
                    inputRefs.current[row.id] = el;
                  }}
                  type="text"
                  list="scan-element-suggestions"
                  value={row.label}
                  onChange={(e) => handleLabelChange(row.id, e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleConfirmRow(row.id);
                    }
                  }}
                  maxLength={60}
                  placeholder="Ketik elemen scan (misal: Nama Lengkap)"
                  aria-label={`Elemen Scan ke-${idx + 1}`}
                  className="min-w-[210px] sm:min-w-0 flex-1 px-3.5 min-h-[44px] rounded-xl border border-slate-200 bg-white text-xs sm:text-sm font-medium text-slate-900 focus:outline-none focus:border-[#0284C7]"
                />

                <button
                  type="button"
                  onClick={() => handleConfirmRow(row.id)}
                  title="✓ Konfirmasi elemen scan"
                  aria-label="✓ Konfirmasi elemen scan"
                  className={`min-w-[44px] min-h-[44px] px-3 rounded-xl border text-sm font-bold inline-flex items-center justify-center shrink-0 cursor-pointer transition-all active:scale-[0.96] ${
                    row.confirmed
                      ? 'bg-[#059669] border-[#059669] text-white'
                      : 'bg-white border-emerald-300 text-[#059669] hover:bg-emerald-50'
                  }`}
                >
                  <Check className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => handleRemoveRow(row.id)}
                  title="✕ Hapus elemen scan"
                  aria-label="✕ Hapus elemen scan"
                  className="min-w-[44px] min-h-[44px] px-3 rounded-xl border border-red-200 bg-white text-[#DC2626] hover:bg-red-50 flex items-center justify-center shrink-0 cursor-pointer active:scale-[0.96]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* + Tambah Elemen Scan Button at Bottom */}
        <div className="flex justify-end">
          <button
            type="button"
            onClick={handleAddRow}
            disabled={rows.length >= 25}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 min-h-[44px] rounded-xl border border-dashed border-slate-300 bg-slate-50 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-100 hover:border-slate-400 active:scale-[0.98] disabled:opacity-45 cursor-pointer shrink-0 transition-all"
          >
            <Plus className="w-4 h-4" />
            Tambah Elemen Scan
          </button>
        </div>

        <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
          <SubMenuNavButtons onBack={onBack} onHome={onReturnHome} />

          <button
            type="button"
            onClick={handleSaveAll}
            disabled={isSaving || validCount === 0}
            className="inline-flex items-center justify-center gap-2 px-5 min-h-[48px] rounded-xl bg-[#0284C7] text-white text-xs sm:text-sm font-semibold hover:bg-[#0369A1] active:scale-[0.97] disabled:opacity-45 cursor-pointer shadow-sm"
          >
            {isSaving ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Save className="w-4 h-4" />
            )}
            {isSaving ? 'Menyimpan...' : 'Simpan Elemen Scan'}
          </button>
        </div>
      </div>

      {/* Floating Save Toast */}
      <AnimatePresence>
        {showSavedToast && (
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            transition={{ duration: 0.2 }}
            className="no-print fixed bottom-[calc(4.25rem+env(safe-area-inset-bottom,0px))] md:bottom-6 left-4 right-4 sm:left-auto sm:right-6 z-50 bg-[#059669] text-white rounded-2xl px-4 py-3 shadow-lg border border-emerald-400/40 flex items-center justify-between gap-3 sm:max-w-md"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <CheckCircle2 className="w-5 h-5 shrink-0 text-white" />
              <span className="text-xs sm:text-sm font-semibold truncate">
                Elemen Scan berhasil disimpan!
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowSavedToast(false)}
              aria-label="Tutup notifikasi tersimpan"
              className="min-w-[44px] min-h-[44px] rounded-xl hover:bg-white/15 flex items-center justify-center shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
