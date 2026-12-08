import { useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronRight,
  FolderCheck,
  KeyRound,
  ListChecks,
  X,
} from 'lucide-react';
import {
  getTemplateConfigMeta,
  SCAN_ELEMENT_OPTIONS,
  type AppView,
  type LjkTemplate,
  type ScanElementKey,
} from '../types/ljk';
import { SubMenuNavButtons } from './SubMenuNavButtons';

interface TemplateMenuProps {
  templates: LjkTemplate[];
  activeTemplateId: string | null;
  scanElements: ScanElementKey[];
  onSaveScanElements: (elements: ScanElementKey[]) => Promise<void> | void;
  onSelectActiveTemplate: (id: string) => void;
  onOpenDirectAnswerKey: (createFresh?: boolean) => void;
  onEditTemplateKey: (template: LjkTemplate) => void;
  onBackPrevious: () => void;
  onReturnHome: () => void;
  onNavigate: (view: AppView) => void;
}

export function TemplateMenu({
  templates,
  activeTemplateId,
  scanElements,
  onSaveScanElements,
  onSelectActiveTemplate,
  onOpenDirectAnswerKey,
  onEditTemplateKey,
  onBackPrevious,
  onReturnHome,
  onNavigate,
}: TemplateMenuProps) {
  const [showPicker, setShowPicker] = useState(false);
  const [showElementsModal, setShowElementsModal] = useState(false);
  const [draftElements, setDraftElements] = useState<ScanElementKey[]>(scanElements);
  const [savingElements, setSavingElements] = useState(false);
  const [pickedNotice, setPickedNotice] = useState<string | null>(null);

  const activeTemplate =
    templates.find((t) => t.id === activeTemplateId) || templates[0] || null;

  const activeElementLabels = SCAN_ELEMENT_OPTIONS.filter((opt) =>
    scanElements.includes(opt.key)
  ).map((opt) => opt.label);

  const handleOpenElementsModal = () => {
    setDraftElements(scanElements.length > 0 ? scanElements : ['jawaban_peserta']);
    setShowElementsModal(true);
  };

  const toggleElement = (key: ScanElementKey) => {
    setDraftElements((prev) => {
      if (prev.includes(key)) {
        if (prev.length === 1) return prev;
        return prev.filter((k) => k !== key);
      }
      return [...prev, key];
    });
  };

  const handleSelectAllElements = () => {
    setDraftElements(SCAN_ELEMENT_OPTIONS.map((o) => o.key));
  };

  const handleConfirmElements = async () => {
    const next =
      draftElements.length > 0 ? draftElements : (['jawaban_peserta'] as ScanElementKey[]);
    setSavingElements(true);
    try {
      await onSaveScanElements(next);
      const labels = SCAN_ELEMENT_OPTIONS.filter((o) => next.includes(o.key)).map(
        (o) => o.label
      );
      setPickedNotice(`Elemen scan disimpan: ${labels.join(', ')}.`);
      setShowElementsModal(false);
    } finally {
      setSavingElements(false);
    }
  };

  const handleChooseTemplate = (tpl: LjkTemplate) => {
    onSelectActiveTemplate(tpl.id);
    setPickedNotice(`Kunci jawaban "${tpl.name}" dipilih sebagai acuan scan aktif.`);
    setShowPicker(false);
  };

  return (
    <div className="max-w-[1160px] mx-auto px-4 sm:px-6 py-5 sm:py-10 space-y-6 sm:space-y-8">
      <div className="flex items-start sm:items-center gap-3.5 pb-5 border-b border-slate-200/80">
        <SubMenuNavButtons onBack={onBackPrevious} onHome={onReturnHome} />

        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
            <button
              type="button"
              onClick={onReturnHome}
              className="font-bold text-[#0284C7] hover:underline cursor-pointer"
            >
              KAI LJK SCANNER
            </button>
            <span aria-hidden="true">·</span>
            <span>Konfigurasi Scan</span>
          </div>
          <h1 className="mt-1 text-2xl sm:text-3xl font-bold text-slate-900">
            Konfigurasi Scan
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Pilih elemen LJK yang akan dipindai, buat komposisi soal baru, atau pilih kunci jawaban yang sudah tersimpan.
          </p>
        </div>
      </div>

      {pickedNotice && (
        <div className="p-3.5 rounded-2xl border border-emerald-200 bg-emerald-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs sm:text-sm font-medium text-emerald-900">
            <Check className="w-4 h-4 text-[#059669] shrink-0" />
            <span>{pickedNotice}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('scan_ljk')}
              className="px-3.5 min-h-[38px] rounded-xl bg-[#059669] text-white text-xs font-semibold hover:bg-emerald-700 cursor-pointer"
            >
              Lanjut Scan LJK
            </button>
            <button
              type="button"
              onClick={() => setPickedNotice(null)}
              aria-label="Tutup pemberitahuan"
              className="w-8 h-8 rounded-lg text-emerald-700 hover:bg-emerald-100 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Primary Scan Configuration Actions */}
      <section aria-label="Pengaturan Scan dan Kunci Jawaban" className="space-y-4">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h2 className="text-sm sm:text-base font-semibold text-slate-900">
            Pengaturan Scan & Kunci Jawaban
          </h2>
          {activeTemplate && (
            <span className="text-xs text-slate-500">
              Aktif: <strong className="text-slate-800">{activeTemplate.name}</strong>
            </span>
          )}
        </div>

        <div
          className={`grid grid-cols-1 gap-4 sm:gap-5 ${
            templates.length > 0 ? 'md:grid-cols-3' : 'md:grid-cols-2'
          }`}
        >
          {/* 1. Pilih Elemen Scan */}
          <button
            type="button"
            onClick={handleOpenElementsModal}
            className="group text-left bg-gradient-to-br from-[#0284C7] to-[#0369A1] border border-[#0369A1] text-white rounded-2xl p-5 sm:p-6 hover:brightness-105 active:scale-[0.985] transition-all flex md:flex-col items-center md:items-stretch justify-between gap-4 md:min-h-[224px] cursor-pointer shadow-sm"
          >
            <div className="flex md:flex-col items-start gap-4 flex-1 min-w-0">
              <div className="w-12 h-12 rounded-xl flex items-center justify-center shrink-0 bg-white/20 text-white">
                <ListChecks className="w-6 h-6" />
              </div>
              <div className="space-y-1.5 min-w-0">
                <h3 className="text-base sm:text-lg font-bold text-white">
                  Pilih Elemen Scan
                </h3>
                <p className="text-xs sm:text-sm text-sky-100 leading-relaxed">
                  Tentukan data LJK yang dibaca: Nama Lengkap, Kelas, Nomor Peserta Ujian, Mata Pelajaran, Tanggal Ujian, Kode Paket, Tanda Tangan & Jawaban.
                </p>
                <div className="pt-1 text-[11px] sm:text-xs font-semibold text-white/95 line-clamp-2">
                  Aktif ({scanElements.length}/{SCAN_ELEMENT_OPTIONS.length}):{' '}
                  {activeElementLabels.join(', ') || 'Jawaban Peserta'}
                </div>
              </div>
            </div>

            <ChevronRight className="w-5 h-5 text-white/90 shrink-0 md:hidden" />
            <div className="hidden md:flex pt-4 mt-4 border-t border-white/20 items-center justify-between text-xs font-semibold text-white">
              <span>
                Atur Elemen Scan ({scanElements.length}/{SCAN_ELEMENT_OPTIONS.length})
              </span>
              <ChevronRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
            </div>
          </button>

          {/* 2. Komposisi Soal (buat / tambah komposisi soal baru) */}
          <button
            type="button"
            onClick={() => onOpenDirectAnswerKey(true)}
            className="group text-left bg-gradient-to-br from-[#059669] to-[#047857] border border-[#047857] text-white rounded-2xl p-5 sm:p-6 hover:brightness-105 active:scale-[0.985] transition-all flex md:flex-col items-center md:items-stretch justify-between gap-4 md:min-h-[224px] cursor-pointer shadow-sm"
          >
            <div className="flex md:flex-col items-start gap-4 flex-1 min-w-0">
              <div className="w-12 h-12 rounded-xl flex items-center justify-center shrink-0 bg-white/20 text-white">
                <KeyRound className="w-6 h-6" />
              </div>
              <div className="space-y-1.5 min-w-0">
                <h3 className="text-base sm:text-lg font-bold text-white">
                  Komposisi Soal
                </h3>
                <p className="text-xs sm:text-sm text-emerald-100 leading-relaxed">
                  Buat atau tambahkan komposisi soal baru: atur identitas ujian, tipe soal, jumlah soal, pilihan jawaban, skor & kunci jawaban.
                </p>
              </div>
            </div>

            <ChevronRight className="w-5 h-5 text-white/90 shrink-0 md:hidden" />
            <div className="hidden md:flex pt-4 mt-4 border-t border-white/20 items-center justify-between text-xs font-semibold text-white">
              <span>Buat Komposisi Soal Baru</span>
              <ChevronRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
            </div>
          </button>

          {/* 3. Pilih Kunci Jawaban (hanya jika sudah ada >= 1 Nama LJK tersimpan) */}
          {templates.length > 0 && (
            <button
              type="button"
              onClick={() => setShowPicker(true)}
              className="group text-left bg-gradient-to-br from-[#F59E0B] to-[#D97706] border border-[#D97706] text-white rounded-2xl p-5 sm:p-6 hover:brightness-105 active:scale-[0.985] transition-all flex md:flex-col items-center md:items-stretch justify-between gap-4 md:min-h-[224px] cursor-pointer shadow-sm"
            >
              <div className="flex md:flex-col items-start gap-4 flex-1 min-w-0">
                <div className="w-12 h-12 rounded-xl flex items-center justify-center shrink-0 bg-white/20 text-white">
                  <FolderCheck className="w-6 h-6" />
                </div>
                <div className="space-y-1.5 min-w-0">
                  <h3 className="text-base sm:text-lg font-bold text-white">
                    Pilih Kunci Jawaban
                  </h3>
                  <p className="text-xs sm:text-sm text-amber-50 leading-relaxed">
                    {templates.length} Nama LJK tersimpan. Aktif saat ini:{' '}
                    <strong className="text-white">{activeTemplate?.name || '—'}</strong>
                  </p>
                </div>
              </div>

              <ChevronRight className="w-5 h-5 text-white/90 shrink-0 md:hidden" />
              <div className="hidden md:flex pt-4 mt-4 border-t border-white/25 items-center justify-between text-xs font-semibold text-white">
                <span>Pilih Nama LJK ({templates.length})</span>
                <ChevronRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
              </div>
            </button>
          )}
        </div>
      </section>

      {/* Modal Pilih Elemen Scan */}
      {showElementsModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="elemen-scan-title"
        >
          <div className="bg-white w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl border border-slate-200 shadow-xl overflow-hidden flex flex-col max-h-[88vh]">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h2 id="elemen-scan-title" className="text-base sm:text-lg font-bold text-slate-900">
                  Pilih Elemen Scan
                </h2>
                <p className="text-xs text-slate-500">
                  Centang seluruh elemen pada LJK yang ingin dibaca saat proses pemindaian.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowElementsModal(false)}
                aria-label="Tutup pilihan elemen scan"
                className="w-10 h-10 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-5 pt-3 flex items-center justify-between">
              <span className="text-xs text-slate-500 font-mono tabular-nums">
                Terpilih: {draftElements.length}/{SCAN_ELEMENT_OPTIONS.length} elemen
              </span>
              <button
                type="button"
                onClick={handleSelectAllElements}
                className="text-xs font-semibold text-[#0284C7] hover:underline cursor-pointer"
              >
                Pilih Semua
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-2.5 overflow-y-auto">
              {SCAN_ELEMENT_OPTIONS.map((opt) => {
                const checked = draftElements.includes(opt.key);
                return (
                  <label
                    key={opt.key}
                    className={`flex items-start gap-3.5 p-3.5 rounded-xl border cursor-pointer transition-colors ${
                      checked
                        ? 'border-[#0284C7] bg-sky-50/70'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleElement(opt.key)}
                      className="mt-0.5 w-5 h-5 rounded accent-[#0284C7] shrink-0 cursor-pointer"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-slate-900">
                        {opt.label}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {opt.description}
                      </div>
                    </div>
                    {checked && (
                      <CheckCircle2 className="w-4 h-4 text-[#0284C7] shrink-0 mt-0.5" />
                    )}
                  </label>
                );
              })}
            </div>

            <div className="px-5 py-4 border-t border-slate-200 bg-slate-50/60 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowElementsModal(false)}
                className="px-4 min-h-[44px] rounded-xl border border-slate-200 bg-white text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmElements}
                disabled={savingElements}
                className="inline-flex items-center gap-2 px-5 min-h-[44px] rounded-xl bg-[#0284C7] text-white text-xs sm:text-sm font-semibold hover:bg-[#0369A1] active:scale-[0.97] cursor-pointer disabled:opacity-60"
              >
                <Check className="w-4 h-4" />
                {savingElements ? 'Menyimpan...' : 'Simpan Elemen Scan'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal / Bottom Sheet Pilih Kunci Jawaban */}
      {showPicker && templates.length > 0 && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pilih-ljk-title"
        >
          <div className="bg-white w-full sm:max-w-xl rounded-t-2xl sm:rounded-2xl border border-slate-200 shadow-xl overflow-hidden flex flex-col max-h-[85vh]">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h2 id="pilih-ljk-title" className="text-base sm:text-lg font-bold text-slate-900">
                  Pilih Kunci Jawaban
                </h2>
                <p className="text-xs text-slate-500">
                  Pilih Nama LJK yang sudah diisi sebelumnya sebagai acuan scan aktif.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPicker(false)}
                aria-label="Tutup daftar kunci jawaban"
                className="w-10 h-10 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto space-y-2.5">
              {templates.map((tpl) => {
                const isActive = activeTemplate?.id === tpl.id;
                const filledKeys = tpl.answerKey.filter((k) => Boolean(k.answer)).length;
                const tplMeta = getTemplateConfigMeta(tpl);
                return (
                  <div
                    key={tpl.id}
                    className={`rounded-xl p-3.5 border transition-colors ${
                      isActive
                        ? 'border-[#0284C7] bg-sky-50/60'
                        : 'border-slate-200 bg-white hover:bg-slate-50/70'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="text-[11px] font-semibold text-slate-400">
                          Nama LJK
                        </div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-bold text-slate-900 break-words">
                            {tpl.name}
                          </span>
                          {isActive && (
                            <span className="text-xs font-semibold text-[#0284C7] shrink-0">
                              · Aktif
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-600 flex items-center gap-1.5 flex-wrap">
                          {tpl.subject && <span>{tpl.subject}</span>}
                          {tpl.className && (
                            <>
                              {tpl.subject && <span aria-hidden="true">·</span>}
                              <span>Kelas {tpl.className}</span>
                            </>
                          )}
                          {tplMeta.semester && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>Semester {tplMeta.semester}</span>
                            </>
                          )}
                          {tplMeta.year && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{tplMeta.year}</span>
                            </>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                          {tpl.totalQuestions} Soal · Kunci Terisi {filledKeys}/{tpl.totalQuestions}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setShowPicker(false);
                            onEditTemplateKey(tpl);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 min-h-[42px] rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          <KeyRound className="w-3.5 h-3.5 text-slate-500" />
                          Ubah Kunci
                        </button>
                        <button
                          type="button"
                          onClick={() => handleChooseTemplate(tpl)}
                          className={`inline-flex items-center gap-1.5 px-3.5 min-h-[42px] rounded-xl text-xs font-semibold cursor-pointer transition-all active:scale-[0.98] ${
                            isActive
                              ? 'bg-[#059669] text-white'
                              : 'bg-[#0284C7] text-white hover:bg-[#0369A1]'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5" />
                          {isActive ? 'Dipilih' : 'Pilih'}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
