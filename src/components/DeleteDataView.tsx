import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import type { LjkTemplate, ScanResult } from '../types/ljk';
import { SubMenuNavButtons } from './SubMenuNavButtons';

interface DeleteDataViewProps {
  templates: LjkTemplate[];
  scans: ScanResult[];
  onDeletePermanent: (scanIds: string[], templateIds: string[]) => Promise<void>;
  onBack: () => void;
  onReturnHome: () => void;
}

type DeleteScope = 'scans_only' | 'single_template' | 'all_data';

export function DeleteDataView({
  templates,
  scans,
  onDeletePermanent,
  onBack,
  onReturnHome,
}: DeleteDataViewProps) {
  const [scope, setScope] = useState<DeleteScope>('scans_only');
  const [targetTemplateId, setTargetTemplateId] = useState<string>(
    templates[0]?.id || ''
  );
  const [acknowledged, setAcknowledged] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deletedSuccess, setDeletedSuccess] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const selectedTemplate =
    templates.find((t) => t.id === targetTemplateId) || templates[0] || null;

  const targetCounts = (() => {
    if (scope === 'scans_only') {
      return { scanIds: scans.map((s) => s.id), templateIds: [] as string[] };
    }
    if (scope === 'single_template') {
      if (!selectedTemplate) {
        return { scanIds: [] as string[], templateIds: [] as string[] };
      }
      return {
        scanIds: scans
          .filter((s) => s.templateId === selectedTemplate.id)
          .map((s) => s.id),
        templateIds: [selectedTemplate.id],
      };
    }
    return {
      scanIds: scans.map((s) => s.id),
      templateIds: templates.map((t) => t.id),
    };
  })();

  const totalToRemove = targetCounts.scanIds.length + targetCounts.templateIds.length;
  const canSubmit = totalToRemove > 0 && acknowledged && !isDeleting;

  const handleConfirmDelete = async () => {
    if (!canSubmit) return;
    setIsDeleting(true);
    setErrorMsg(null);
    setDeletedSuccess(null);
    try {
      await onDeletePermanent(targetCounts.scanIds, targetCounts.templateIds);
      setDeletedSuccess(
        `Berhasil menghapus secara permanen ${targetCounts.scanIds.length} hasil scan LJK dan ${targetCounts.templateIds.length} kunci jawaban dari database perangkat.`
      );
      setAcknowledged(false);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal menghapus data dari database perangkat.'
      );
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="max-w-[840px] mx-auto px-4 sm:px-6 py-5 sm:py-8 space-y-5 sm:space-y-6">
      <div className="flex items-start sm:items-center gap-3.5 pb-4 border-b border-slate-200/80">
        <SubMenuNavButtons onBack={onBack} onHome={onReturnHome} />
        <div className="min-w-0">
          <h1 className="text-lg sm:text-xl font-bold text-slate-900">
            Hapus Data Permanen
          </h1>
          <p className="text-xs text-slate-500">
            Penghapusan data memerlukan konfirmasi keamanan sebelum dieksekusi di penyimpanan perangkat.
          </p>
        </div>
      </div>

      {deletedSuccess && (
        <div className="p-4 rounded-2xl border border-emerald-200 bg-emerald-50 flex items-center gap-2.5 text-sm text-emerald-800 font-medium">
          <CheckCircle2 className="w-5 h-5 text-[#059669] shrink-0" />
          <span>{deletedSuccess}</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-4 rounded-2xl border border-red-200 bg-red-50 text-sm text-red-700">
          {errorMsg}
        </div>
      )}

      <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-6 space-y-6">
        <div className="flex items-start gap-3 p-4 rounded-xl bg-red-50 border border-red-200">
          <ShieldAlert className="w-5 h-5 text-[#DC2626] shrink-0 mt-0.5" />
          <div className="text-xs text-red-800 space-y-1">
            <div className="font-semibold text-sm">Peringatan Keamanan Penghapusan Permanen</div>
            <p className="leading-relaxed">
              Tindakan ini menghapus data secara permanen dari penyimpanan perangkat dan akun cloud
              yang tersinkronisasi, dan tidak dapat dikembalikan. Pastikan Anda telah mengekspor
              laporan Excel jika masih membutuhkan arsip nilai siswa.
            </p>
          </div>
        </div>

        {/* Scope Selector */}
        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-slate-900">
            1. Pilih Cakupan Data yang Akan Dihapus
          </h2>

          <div className="space-y-2.5">
            <label className="flex items-start gap-3 p-4 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer min-h-[56px]">
              <input
                type="radio"
                name="deleteScope"
                checked={scope === 'scans_only'}
                onChange={() => setScope('scans_only')}
                className="mt-1 w-4 h-4"
              />
              <div>
                <div className="text-sm font-semibold text-slate-900">
                  Hapus Semua Hasil Scan LJK ({scans.length} rekaman)
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Kunci jawaban tetap dipertahankan untuk ujian berikutnya.
                </div>
              </div>
            </label>

            <label className="flex items-start gap-3 p-4 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer min-h-[56px]">
              <input
                type="radio"
                name="deleteScope"
                checked={scope === 'single_template'}
                onChange={() => setScope('single_template')}
                className="mt-1 w-4 h-4"
              />
              <div className="flex-1 space-y-2">
                <div>
                  <div className="text-sm font-semibold text-slate-900">
                    Hapus Satu Kunci Jawaban Beserta Hasil Scannya
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Menghapus kunci jawaban terpilih dan seluruh hasil scan siswa yang terhubung.
                  </div>
                </div>
                {scope === 'single_template' && (
                  <select
                    value={targetTemplateId}
                    onChange={(e) => setTargetTemplateId(e.target.value)}
                    className="w-full sm:w-80 px-3 min-h-[44px] rounded-xl border border-slate-300 bg-white text-xs font-medium"
                  >
                    {templates.length === 0 && <option value="">Tidak ada kunci jawaban</option>}
                    {templates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({scans.filter((s) => s.templateId === t.id).length} hasil scan)
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </label>

            <label className="flex items-start gap-3 p-4 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer min-h-[56px]">
              <input
                type="radio"
                name="deleteScope"
                checked={scope === 'all_data'}
                onChange={() => setScope('all_data')}
                className="mt-1 w-4 h-4"
              />
              <div>
                <div className="text-sm font-semibold text-slate-900">
                  Hapus Seluruh Data Perangkat ({templates.length} Kunci Jawaban & {scans.length} Hasil Scan)
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Membersihkan seluruh kunci jawaban dan data pemindaian siswa dari perangkat ini.
                </div>
              </div>
            </label>
          </div>
        </div>

        {/* Security Verification Gate */}
        <div className="space-y-4 pt-4 border-t border-slate-200">
          <h2 className="text-sm font-semibold text-slate-900">
            2. Konfirmasi Keamanan
          </h2>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-xs text-slate-700 flex flex-wrap items-center justify-between gap-2">
            <span>Total dokumen dihapus permanen:</span>
            <span className="font-mono tabular-nums font-bold text-[#DC2626]">
              {targetCounts.scanIds.length} Scan + {targetCounts.templateIds.length} Kunci Jawaban
            </span>
          </div>

          <label
            className={`flex items-center gap-3 p-4 rounded-xl border cursor-pointer transition-colors min-h-[52px] ${
              acknowledged
                ? 'border-[#DC2626] bg-red-50/70'
                : 'border-slate-300 bg-white hover:bg-slate-50'
            }`}
          >
            <input
              type="checkbox"
              checked={acknowledged}
              onChange={(e) => setAcknowledged(e.target.checked)}
              className="w-5 h-5 accent-[#DC2626] shrink-0 cursor-pointer"
            />
            <span className="text-sm font-mono font-bold tracking-wide text-[#DC2626]">
              HAPUS PERMANEN
            </span>
          </label>
        </div>

        <div className="flex items-center justify-between gap-3 pt-2">
          <SubMenuNavButtons onBack={onBack} onHome={onReturnHome} />

          <button
            type="button"
            onClick={handleConfirmDelete}
            disabled={!canSubmit}
            className="inline-flex items-center justify-center gap-2 px-5 min-h-[48px] rounded-xl bg-[#DC2626] text-white text-sm font-semibold hover:bg-red-700 active:scale-[0.95] transition-all disabled:opacity-40 cursor-pointer shadow-sm"
          >
            {isDeleting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Trash2 className="w-4 h-4" />
            )}
            {isDeleting ? 'Menghapus Permanen...' : 'Hapus Data Secara Permanen'}
          </button>
        </div>

        {totalToRemove === 0 && (
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <AlertTriangle className="w-4 h-4 text-slate-400" />
            Tidak ada data pada cakupan yang dipilih untuk dihapus.
          </div>
        )}
      </div>
    </div>
  );
}
