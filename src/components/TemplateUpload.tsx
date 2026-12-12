import { useState } from 'react';
import {
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Loader2,
  Save,
  Upload,
} from 'lucide-react';
import type {
  AnswerKeyItem,
  LayoutBlock,
  LjkTemplate,
  TemplateSourceFormat,
} from '../types/ljk';
import { ConfirmSaveModal } from './ConfirmSaveModal';
import { SubMenuNavButtons } from './SubMenuNavButtons';

interface TemplateUploadProps {
  onBack: () => void;
  onReturnHome: () => void;
  onSaved: (
    draft: Omit<LjkTemplate, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>;
}

interface AnalyzedResult {
  name: string;
  subject: string;
  className: string;
  sourceFormat: TemplateSourceFormat;
  totalQuestions: number;
  optionsCount: number;
  detectedFields: string[];
  layoutBlocks: LayoutBlock[];
  answerKey: AnswerKeyItem[];
}

export function TemplateUpload({ onBack, onReturnHome, onSaved }: TemplateUploadProps) {
  const [fileName, setFileName] = useState<string>('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [analyzed, setAnalyzed] = useState<AnalyzedResult | null>(null);
  const [passingGrade, setPassingGrade] = useState(75);
  const [showConfirm, setShowConfirm] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const handleFileChange = async (file: File | undefined) => {
    if (!file) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setErrorMsg(
        'Perangkat sedang offline. Analisis berkas template otomatis memerlukan koneksi internet.'
      );
      return;
    }
    setErrorMsg(null);
    setFileName(file.name);
    setIsAnalyzing(true);

    try {
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Gagal membaca berkas dari perangkat.'));
        reader.readAsDataURL(file);
      });

      const response = await fetch('/api/analyze-template', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: file.name,
          mimeType: file.type,
          base64Data,
          sourceType: 'upload',
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Gagal menganalisis template yang diunggah.');
      }

      setAnalyzed(data as AnalyzedResult);
    } catch (err) {
      const isNetworkErr =
        (typeof navigator !== 'undefined' && !navigator.onLine) ||
        err instanceof TypeError ||
        (err instanceof Error && /failed to fetch|network/i.test(err.message));
      setErrorMsg(
        isNetworkErr
          ? 'Koneksi internet terputus. Analisis berkas template membutuhkan internet; Anda tetap dapat membuat kunci jawaban langsung secara offline.'
          : err instanceof Error
            ? err.message
            : 'Gagal memproses berkas.'
      );
      setAnalyzed(null);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleConfirmSave = async () => {
    if (!analyzed) return;
    setIsSaving(true);
    setErrorMsg(null);
    try {
      await onSaved({
        name: analyzed.name.trim() || 'Template Unggahan',
        subject: analyzed.subject.trim(),
        className: analyzed.className.trim(),
        sourceType: 'upload',
        sourceFormat: analyzed.sourceFormat || 'image',
        totalQuestions: Math.max(1, Math.min(200, Math.round(analyzed.totalQuestions))),
        optionsCount: Math.max(2, Math.min(26, Math.round(analyzed.optionsCount))),
        passingGrade: Math.max(0, Math.min(100, Number(passingGrade) || 75)),
        layoutBlocks: analyzed.layoutBlocks || [],
        answerKey: analyzed.answerKey || [],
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
    <div className="max-w-[960px] mx-auto px-4 sm:px-6 py-5 sm:py-8 space-y-5 sm:space-y-6">
      <div className="flex items-start sm:items-center gap-3.5 pb-4 border-b border-slate-200/80">
        <SubMenuNavButtons onBack={onBack} onHome={onReturnHome} />
        <div className="min-w-0">
          <h1 className="text-lg sm:text-xl font-bold text-slate-900">Unggah Template LJK</h1>
          <p className="text-xs text-slate-500">
            Mendukung Gambar (PNG/JPG/WEBP), Word (.docx), PDF (.pdf), dan Excel (.xlsx/.csv).
          </p>
        </div>
      </div>

      {/* Upload Dropzone */}
      <label className="block bg-white border-2 border-dashed border-slate-300 hover:border-[#0284C7] rounded-2xl p-6 sm:p-8 text-center transition-colors cursor-pointer">
        <input
          type="file"
          accept=".png,.jpg,.jpeg,.webp,.pdf,.docx,.xlsx,.xls,.csv,image/*,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          onChange={(e) => {
            const picked = e.target.files?.[0];
            e.target.value = '';
            handleFileChange(picked);
          }}
          className="hidden"
        />
        <div className="mx-auto w-12 h-12 rounded-xl bg-sky-50 text-[#0284C7] flex items-center justify-center mb-3">
          {isAnalyzing ? <Loader2 className="w-6 h-6 animate-spin" /> : <Upload className="w-6 h-6" />}
        </div>
        <div className="text-sm font-semibold text-slate-900">
          {isAnalyzing
            ? `Menganalisis berkas "${fileName}"...`
            : fileName
              ? `Berkas dipilih: ${fileName} (Ketuk untuk ganti)`
              : 'Ketuk untuk memilih berkas template LJK'}
        </div>
        <div className="mt-3 flex items-center justify-center gap-4 text-xs text-slate-500 flex-wrap">
          <span className="inline-flex items-center gap-1.5">
            <ImageIcon className="w-3.5 h-3.5" /> Gambar
          </span>
          <span className="inline-flex items-center gap-1.5">
            <FileText className="w-3.5 h-3.5" /> PDF & Word
          </span>
          <span className="inline-flex items-center gap-1.5">
            <FileSpreadsheet className="w-3.5 h-3.5" /> Excel
          </span>
        </div>
      </label>

      {errorMsg && (
        <div className="p-4 rounded-2xl border border-red-200 bg-red-50 text-sm text-red-700">
          {errorMsg}
        </div>
      )}

      {/* Analyzed Preview & Edit */}
      {analyzed && (
        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div className="flex items-center gap-2.5 text-emerald-700">
              <CheckCircle2 className="w-5 h-5 shrink-0" />
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Struktur Template Berhasil Dikenali
                </h2>
                <p className="text-xs text-slate-500">
                  Periksa detail template sebelum konfirmasi simpan ke tabel kunci jawaban.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowConfirm(true)}
              className="inline-flex items-center justify-center gap-2 px-4 min-h-[44px] rounded-xl bg-[#0284C7] text-white text-xs font-semibold hover:bg-[#0369A1] cursor-pointer shrink-0"
            >
              <Save className="w-4 h-4" />
              Simpan Template
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Nama Template
              </label>
              <input
                type="text"
                value={analyzed.name}
                onChange={(e) => setAnalyzed({ ...analyzed, name: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Mata Pelajaran
              </label>
              <input
                type="text"
                value={analyzed.subject}
                onChange={(e) => setAnalyzed({ ...analyzed, subject: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Kelas
              </label>
              <input
                type="text"
                value={analyzed.className}
                onChange={(e) => setAnalyzed({ ...analyzed, className: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Jumlah Soal
              </label>
              <input
                type="number"
                min={1}
                max={200}
                value={analyzed.totalQuestions}
                onChange={(e) => {
                  const nextCount = Math.max(1, Math.min(200, Number(e.target.value) || 1));
                  const nextKey = Array.from({ length: nextCount }, (_, idx) => {
                    return (
                      analyzed.answerKey[idx] || {
                        number: idx + 1,
                        type: 'PG',
                        answer: '',
                        points: 1,
                        topic: '',
                      }
                    );
                  });
                  setAnalyzed({ ...analyzed, totalQuestions: nextCount, answerKey: nextKey });
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Pilihan Bulatan (2–26)
              </label>
              <input
                type="number"
                min={2}
                max={26}
                value={analyzed.optionsCount}
                onChange={(e) =>
                  setAnalyzed({
                    ...analyzed,
                    optionsCount: Math.max(2, Math.min(26, Number(e.target.value) || 4)),
                  })
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Nilai KKM
              </label>
              <input
                type="number"
                min={0}
                max={100}
                value={passingGrade}
                onChange={(e) => setPassingGrade(Number(e.target.value) || 75)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono tabular-nums"
              />
            </div>
          </div>

          {analyzed.detectedFields.length > 0 && (
            <div className="pt-2 border-t border-slate-100">
              <p className="text-xs font-medium text-slate-500">
                Kolom Identitas Terdeteksi:{' '}
                <span className="text-slate-800">{analyzed.detectedFields.join(' · ')}</span>
              </p>
            </div>
          )}
        </div>
      )}

      {analyzed && (
        <ConfirmSaveModal
          open={showConfirm}
          title="Konfirmasi Simpan Template Unggahan"
          templateName={analyzed.name || 'Template Unggahan'}
          subject={analyzed.subject}
          totalQuestions={analyzed.totalQuestions}
          optionsCount={analyzed.optionsCount}
          isSaving={isSaving}
          onCancel={() => setShowConfirm(false)}
          onConfirm={handleConfirmSave}
        />
      )}
    </div>
  );
}
