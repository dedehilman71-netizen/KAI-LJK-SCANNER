import { CheckCircle2, Loader2, X } from 'lucide-react';

interface ConfirmSaveModalProps {
  open: boolean;
  title: string;
  templateName: string;
  subject: string;
  totalQuestions: number;
  optionsCount: number;
  isSaving: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmSaveModal({
  open,
  title,
  templateName,
  subject,
  totalQuestions,
  optionsCount,
  isSaving,
  onCancel,
  onConfirm,
}: ConfirmSaveModalProps) {
  if (!open) return null;

  const maxLetter = String.fromCharCode(64 + Math.min(26, Math.max(2, optionsCount)));

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white border border-slate-200 rounded-t-3xl sm:rounded-2xl max-w-md w-full p-6 shadow-xl space-y-5 pb-safe">
        <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto sm:hidden -mt-2 mb-1" />
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-50 text-[#0284C7] flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-slate-900">{title}</h3>
              <p className="text-xs text-slate-500">
                Setelah disimpan, Anda akan diarahkan ke tabel pengisian kunci jawaban.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={isSaving}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2 text-sm">
          <div className="flex justify-between gap-4">
            <span className="text-slate-500">Nama Template</span>
            <span className="font-semibold text-slate-900 text-right">{templateName}</span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-slate-500">Mata Pelajaran</span>
            <span className="font-medium text-slate-800 text-right">{subject || 'Umum'}</span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-slate-500">Jumlah Soal</span>
            <span className="font-mono tabular-nums font-medium text-slate-800">
              {totalQuestions} butir
            </span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-slate-500">Pilihan Bulatan</span>
            <span className="font-mono tabular-nums font-medium text-slate-800">
              A – {maxLetter} ({optionsCount} opsi)
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-3 pt-1">
          <button
            type="button"
            onClick={onCancel}
            disabled={isSaving}
            className="px-4 min-h-[46px] rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isSaving}
            className="inline-flex items-center justify-center gap-2 px-4 min-h-[46px] rounded-xl bg-[#0284C7] text-white text-sm font-semibold hover:bg-[#0369A1] active:scale-[0.95] transition-all shadow-sm disabled:opacity-60 cursor-pointer"
          >
            {isSaving && <Loader2 className="w-4 h-4 animate-spin" />}
            {isSaving ? 'Menyimpan...' : 'Konfirmasi Simpan'}
          </button>
        </div>
      </div>
    </div>
  );
}
