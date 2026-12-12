import {
  Camera,
  ChevronRight,
  FilePlus2,
  FileSpreadsheet,
  KeyRound,
  Trash2,
} from 'lucide-react';
import type { AppView, LjkTemplate, ScanResult } from '../types/ljk';

interface MainMenuProps {
  templates: LjkTemplate[];
  scans: ScanResult[];
  activeTemplateId: string | null;
  onSelectActiveTemplate: (id: string) => void;
  onNavigate: (view: AppView) => void;
  onTriggerExport: () => void;
  onEditTemplateKey: (template: LjkTemplate) => void;
}

export function MainMenu({
  templates,
  scans,
  activeTemplateId,
  onSelectActiveTemplate,
  onNavigate,
  onTriggerExport,
  onEditTemplateKey,
}: MainMenuProps) {
  const activeTemplate =
    templates.find((t) => t.id === activeTemplateId) || templates[0] || null;

  const primaryActions = [
    {
      id: 'input-template',
      title: 'KONFIGURASI SCAN',
      subtitle: 'Kelola elemen scan, komposisi soal, dan pilih kunci jawaban aktif',
      cta: 'BUKA KONFIGURASI',
      icon: FilePlus2,
      cardClass:
        'bg-gradient-to-br from-[#0284C7] to-[#0369A1] text-white border-[#0369A1] shadow-sm hover:brightness-105',
      iconBoxClass: 'bg-white/18 text-white',
      subtitleClass: 'text-sky-100',
      footerClass: 'border-white/20 text-white',
      chevronClass: 'text-white/85',
      onClick: () => onNavigate('template_menu'),
    },
    {
      id: 'scan-ljk',
      title: 'SCAN LJK',
      subtitle: 'Kamera pemindai AI (online) & input manual cepat (offline)',
      cta: 'MULAI PEMINDAIAN',
      icon: Camera,
      cardClass:
        'bg-gradient-to-br from-[#059669] to-[#047857] text-white border-[#047857] shadow-sm hover:brightness-105',
      iconBoxClass: 'bg-white/18 text-white',
      subtitleClass: 'text-emerald-100',
      footerClass: 'border-white/20 text-white',
      chevronClass: 'text-white/85',
      onClick: () => onNavigate('scan_ljk'),
    },
    {
      id: 'ekspor-hasil',
      title: 'EKSPOR HASIL SCAN',
      subtitle: 'Lihat grafik tren, analisis butir soal & unduh hasil Excel',
      cta: 'EKSPOR & ANALISIS',
      icon: FileSpreadsheet,
      cardClass:
        'bg-gradient-to-br from-[#4F46E5] to-[#4338CA] text-white border-[#4338CA] shadow-sm hover:brightness-105',
      iconBoxClass: 'bg-white/18 text-white',
      subtitleClass: 'text-indigo-100',
      footerClass: 'border-white/20 text-white',
      chevronClass: 'text-white/85',
      onClick: onTriggerExport,
    },
    {
      id: 'hapus-data',
      title: 'HAPUS DATA',
      subtitle: 'Hapus permanen data di perangkat & cloud dengan konfirmasi',
      cta: 'BUKA PENGHAPUSAN',
      icon: Trash2,
      cardClass:
        'bg-gradient-to-br from-[#DC2626] to-[#B91C1C] text-white border-[#B91C1C] shadow-sm hover:brightness-105',
      iconBoxClass: 'bg-white/18 text-white',
      subtitleClass: 'text-red-100',
      footerClass: 'border-white/20 text-white',
      chevronClass: 'text-white/85',
      onClick: () => onNavigate('delete_data'),
    },
  ];

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-6 sm:py-9 space-y-7 sm:space-y-9">
      {/* Centered Main Title & Tagline */}
      <section className="text-center pb-6 sm:pb-8 border-b border-slate-200/80 space-y-2">
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="inline-block text-3xl sm:text-4xl lg:text-[42px] font-extrabold tracking-tight text-slate-900 font-display cursor-pointer hover:text-[#0284C7] transition-colors"
        >
          KAI LJK SCANNER
        </button>
        <p className="text-sm sm:text-base text-slate-600 max-w-2xl mx-auto">
          Alat pindai Lembar Jawaban Komputer yang lengkap
        </p>
      </section>

      {/* 4 Primary Menu Utama Actions (UPPERCASE Titles & CTAs) */}
      <section aria-label="Menu Utama" className="space-y-3 sm:space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-5">
          {primaryActions.map((action) => {
            const Icon = action.icon;
            return (
              <button
                key={action.id}
                type="button"
                onClick={action.onClick}
                className={`group text-left border rounded-2xl p-4 sm:p-6 active:scale-[0.985] transition-all flex sm:flex-col items-center sm:items-stretch justify-between gap-4 sm:min-h-[204px] cursor-pointer focus-visible:outline-2 focus-visible:outline-slate-900 ${action.cardClass}`}
              >
                <div className="flex sm:flex-col items-center sm:items-start gap-3.5 sm:gap-4 min-w-0 flex-1">
                  <div
                    className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${action.iconBoxClass}`}
                  >
                    <Icon className="w-5 h-5 sm:w-6 sm:h-6" />
                  </div>
                  <div className="space-y-0.5 sm:space-y-1.5 min-w-0">
                    <h2 className="text-[15px] sm:text-base font-bold uppercase tracking-wide text-white truncate sm:whitespace-normal">
                      {action.title}
                    </h2>
                    <p
                      className={`text-xs sm:text-sm leading-snug sm:leading-relaxed line-clamp-2 sm:line-clamp-none ${action.subtitleClass}`}
                    >
                      {action.subtitle}
                    </p>
                  </div>
                </div>

                {/* Mobile Chevron vs Desktop Footer CTA */}
                <ChevronRight className={`w-5 h-5 shrink-0 sm:hidden ${action.chevronClass}`} />
                <div
                  className={`hidden sm:flex pt-4 mt-2 border-t items-center justify-between text-xs font-bold uppercase tracking-wide ${action.footerClass}`}
                >
                  <span className="whitespace-nowrap">{action.cta}</span>
                  <ChevronRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Active Answer Keys & Recent Scans */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 pt-1">
        {/* Saved Answer Key Configurations */}
        <div className="lg:col-span-5 space-y-3 sm:space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">Kunci Jawaban Tersimpan</h2>
          </div>

          {templates.length === 0 ? (
            <div className="bg-white border border-slate-200/90 rounded-2xl p-6 text-center space-y-3">
              <p className="text-sm font-medium text-slate-800">
                Belum ada kunci jawaban tersimpan
              </p>
              <p className="text-xs text-slate-500">
                Buka menu Konfigurasi Scan untuk memilih elemen scan dan mengisi kunci jawaban.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('template_menu')}
                className="inline-flex items-center justify-center min-h-[44px] px-5 rounded-xl bg-[#0284C7] text-white text-xs font-bold uppercase tracking-wide hover:bg-[#0369A1] active:scale-[0.98] transition-all cursor-pointer"
              >
                KONFIGURASI SCAN
              </button>
            </div>
          ) : (
            <div className="bg-white border border-slate-200/90 rounded-2xl divide-y divide-slate-100 overflow-hidden">
              {templates.map((tpl) => {
                const isSelected = activeTemplate?.id === tpl.id;
                const filledKeys = tpl.answerKey.filter((k) => Boolean(k.answer)).length;
                return (
                  <div
                    key={tpl.id}
                    className={`p-3.5 sm:p-4 flex items-center justify-between gap-3 transition-colors ${
                      isSelected ? 'bg-sky-50/60' : 'hover:bg-slate-50/70'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectActiveTemplate(tpl.id)}
                      className="text-left flex-1 min-w-0 min-h-[44px] flex flex-col justify-center cursor-pointer"
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900 truncate">
                          {tpl.name}
                        </span>
                        {isSelected && (
                          <span className="text-xs font-semibold text-[#0284C7] shrink-0">
                            · Aktif
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500 flex-wrap">
                        <span>{tpl.subject || 'Umum'}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{tpl.totalQuestions} soal</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          Kunci {filledKeys}/{tpl.totalQuestions}
                        </span>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onEditTemplateKey(tpl)}
                      className="inline-flex items-center gap-1.5 px-3.5 min-h-[44px] rounded-xl border border-slate-200 bg-white text-xs font-bold uppercase text-slate-700 hover:border-slate-300 hover:bg-slate-50 active:scale-[0.97] shrink-0 cursor-pointer"
                    >
                      <KeyRound className="w-3.5 h-3.5 text-slate-500" />
                      KUNCI
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Recent Scan Results */}
        <div className="lg:col-span-7 space-y-3 sm:space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">
              Riwayat Pemindaian Terbaru
            </h2>
            {scans.length > 0 && (
              <button
                type="button"
                onClick={() => onNavigate('analytics_export')}
                className="min-h-[44px] px-2 flex items-center text-xs font-bold uppercase text-[#0284C7] hover:underline cursor-pointer whitespace-nowrap"
              >
                ANALISIS LENGKAP
              </button>
            )}
          </div>

          {scans.length === 0 ? (
            <div className="bg-white border border-slate-200/90 rounded-2xl p-6 text-center space-y-3">
              <p className="text-sm font-medium text-slate-800">
                Belum ada LJK siswa yang dipindai
              </p>
              <p className="text-xs text-slate-500">
                Setelah kunci jawaban diisi, klik Scan LJK untuk memindai lembar jawaban siswa secara otomatis.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('scan_ljk')}
                className="inline-flex items-center justify-center min-h-[44px] px-5 rounded-xl bg-[#059669] text-white text-xs font-bold uppercase tracking-wide hover:bg-emerald-700 active:scale-[0.98] transition-all cursor-pointer"
              >
                BUKA KAMERA SCAN LJK
              </button>
            </div>
          ) : (
            <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
              {/* Mobile list view (< md) */}
              <div className="md:hidden divide-y divide-slate-100">
                {scans.slice(0, 6).map((scan) => (
                  <div
                    key={scan.id}
                    className="p-4 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 truncate">
                        {scan.studentName}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {scan.className || 'Kelas -'} · {scan.correctCount}/{scan.totalQuestions} benar
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-lg font-bold font-mono tabular-nums text-slate-900">
                        {scan.score}
                      </div>
                      <div
                        className={`text-[11px] font-semibold ${
                          scan.passed ? 'text-[#059669]' : 'text-[#DC2626]'
                        }`}
                      >
                        {scan.passed ? 'Tuntas' : 'Belum'}
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop table view (md+) */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                      <th className="py-3 px-4">Nama Siswa</th>
                      <th className="py-3 px-4">Kelas</th>
                      <th className="py-3 px-4 text-right">Benar/Total</th>
                      <th className="py-3 px-4 text-right">Nilai</th>
                      <th className="py-3 px-4">Ketuntasan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {scans.slice(0, 6).map((scan) => (
                      <tr key={scan.id} className="hover:bg-slate-50/60">
                        <td className="py-3 px-4 font-medium text-slate-900">
                          <div>{scan.studentName}</div>
                          {scan.studentNumber && (
                            <div className="text-xs text-slate-500 font-mono tabular-nums">
                              No. {scan.studentNumber}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-slate-600">{scan.className || '-'}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                          {scan.correctCount}/{scan.totalQuestions}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {scan.score}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`text-xs font-semibold ${
                              scan.passed ? 'text-[#059669]' : 'text-[#DC2626]'
                            }`}
                          >
                            {scan.passed ? 'Tuntas' : 'Belum Tuntas'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
