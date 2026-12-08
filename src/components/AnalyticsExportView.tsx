import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Search,
} from 'lucide-react';
import { getTemplateConfigMeta, type LjkTemplate, type ScanResult } from '../types/ljk';
import {
  computeClassStatistics,
  computeItemAnalysis,
  exportResultsToExcel,
  getAbsorptionCategory,
} from '../utils/analytics';
import { SubMenuNavButtons } from './SubMenuNavButtons';

interface AnalyticsExportViewProps {
  templates: LjkTemplate[];
  scans: ScanResult[];
  activeTemplateId: string | null;
  autoExportOnOpen: boolean;
  onConsumeAutoExport: () => void;
  onBack: () => void;
  onReturnHome: () => void;
}

type ChartMode = 'trend' | 'distribution' | 'items';

export function AnalyticsExportView({
  templates,
  scans,
  activeTemplateId,
  autoExportOnOpen,
  onConsumeAutoExport,
  onBack,
  onReturnHome,
}: AnalyticsExportViewProps) {
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(
    activeTemplateId || 'all'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [chartMode, setChartMode] = useState<ChartMode>('trend');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [exportedFileName, setExportedFileName] = useState<string | null>(null);
  const autoExportFiredRef = useRef(false);

  const selectedTemplate =
    selectedTemplateId === 'all'
      ? null
      : templates.find((t) => t.id === selectedTemplateId) || null;

  const filteredScans = useMemo(() => {
    const byTpl =
      selectedTemplateId === 'all'
        ? scans
        : scans.filter((s) => s.templateId === selectedTemplateId);
    if (!searchQuery.trim()) return byTpl;
    const q = searchQuery.toLowerCase();
    return byTpl.filter(
      (s) =>
        s.studentName.toLowerCase().includes(q) ||
        s.studentNumber.toLowerCase().includes(q) ||
        s.className.toLowerCase().includes(q)
    );
  }, [scans, selectedTemplateId, searchQuery]);

  const stats = useMemo(() => computeClassStatistics(filteredScans), [filteredScans]);
  const itemAnalyses = useMemo(
    () => computeItemAnalysis(filteredScans, selectedTemplate),
    [filteredScans, selectedTemplate]
  );

  useEffect(() => {
    if (autoExportOnOpen && !autoExportFiredRef.current) {
      autoExportFiredRef.current = true;
      if (filteredScans.length > 0) {
        const fname = exportResultsToExcel(filteredScans, selectedTemplate);
        setExportedFileName(fname);
      }
      onConsumeAutoExport();
    }
  }, [autoExportOnOpen, filteredScans, selectedTemplate, onConsumeAutoExport]);

  const handleManualExport = () => {
    const fname = exportResultsToExcel(filteredScans, selectedTemplate);
    setExportedFileName(fname);
  };

  const chronologicalScans = useMemo(
    () =>
      [...filteredScans].sort(
        (a, b) => (a.createdAt?.getTime() || 0) - (b.createdAt?.getTime() || 0)
      ),
    [filteredScans]
  );

  const chartMaxGrade = useMemo(() => {
    if (selectedTemplate) {
      return getTemplateConfigMeta(selectedTemplate).maxGrade;
    }
    const maxObserved = filteredScans.reduce((m, s) => Math.max(m, s.score), 100);
    return Math.max(100, maxObserved);
  }, [selectedTemplate, filteredScans]);

  const brackets = useMemo(() => {
    const t60 = Math.round(0.6 * chartMaxGrade * 10) / 10;
    const t75 = Math.round(0.75 * chartMaxGrade * 10) / 10;
    const t90 = Math.round(0.9 * chartMaxGrade * 10) / 10;
    const counts = [
      { label: `< ${t60} (Perlu Bimbingan)`, count: 0, color: '#DC2626' },
      { label: `${t60} – ${t75 - 0.1 < t60 ? t75 : Math.round((t75 - 0.1) * 10) / 10} (Cukup)`, count: 0, color: '#D97706' },
      { label: `${t75} – ${t90 - 0.1 < t75 ? t90 : Math.round((t90 - 0.1) * 10) / 10} (Tuntas Baik)`, count: 0, color: '#0284C7' },
      { label: `${t90} – ${chartMaxGrade} (Sangat Baik)`, count: 0, color: '#059669' },
    ];
    for (const s of filteredScans) {
      if (s.score < t60) counts[0].count += 1;
      else if (s.score < t75) counts[1].count += 1;
      else if (s.score < t90) counts[2].count += 1;
      else counts[3].count += 1;
    }
    return counts;
  }, [filteredScans, chartMaxGrade]);

  const kkmValue = Math.round((((selectedTemplate?.passingGrade ?? 75) / 100) * chartMaxGrade) * 10) / 10;

  return (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6 py-5 sm:py-8 space-y-6 sm:space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200/80">
        <div className="flex items-start sm:items-center gap-3.5 min-w-0">
          <SubMenuNavButtons onBack={onBack} onHome={onReturnHome} />
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
              Ekspor & Analisis Performa
            </h1>
            <p className="text-xs text-slate-500">
              Excel otomatis, statistik kelas, butir soal, daya serap, dan grafik tren siswa.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <select
            value={selectedTemplateId}
            onChange={(e) => {
              setSelectedTemplateId(e.target.value);
              setHoveredIdx(null);
            }}
            className="flex-1 sm:flex-none px-3 min-h-[44px] rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800"
          >
            <option value="all">Semua Kunci Jawaban ({scans.length} LJK)</option>
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({scans.filter((s) => s.templateId === t.id).length} LJK)
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleManualExport}
            disabled={filteredScans.length === 0}
            className="inline-flex items-center justify-center gap-2 px-4 min-h-[44px] rounded-xl bg-[#059669] text-white text-xs font-semibold hover:bg-emerald-700 active:scale-[0.98] disabled:opacity-50 cursor-pointer shrink-0"
          >
            <Download className="w-4 h-4" />
            Unduh Excel (.xlsx)
          </button>
        </div>
      </div>

      {exportedFileName && (
        <div className="p-4 rounded-2xl border border-emerald-200 bg-emerald-50 flex items-start sm:items-center gap-2.5 text-xs sm:text-sm text-emerald-800 font-medium">
          <CheckCircle2 className="w-5 h-5 text-[#059669] shrink-0 mt-0.5 sm:mt-0" />
          <span>
            Berkas Excel <strong className="font-mono break-all">{exportedFileName}</strong> telah diunduh otomatis dengan 4 lembar analisis lengkap.
          </span>
        </div>
      )}

      {filteredScans.length === 0 ? (
        <div className="bg-white border border-slate-200/90 rounded-2xl p-8 sm:p-10 text-center space-y-3">
          <h2 className="text-base font-semibold text-slate-900">
            Belum ada data hasil scan LJK untuk dianalisis
          </h2>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            Lakukan pemindaian LJK siswa terlebih dahulu agar grafik perkembangan belajar, analisis butir soal, dan file Excel dapat dibuat.
          </p>
        </div>
      ) : (
        <>
          {/* Class Statistics KPI Row */}
          <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 sm:gap-4">
            <div className="bg-white border border-slate-200/90 rounded-2xl p-4">
              <div className="text-xs text-slate-500">Peserta Dipindai</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900">
                {stats.totalStudents}
              </div>
            </div>
            <div className="bg-white border border-slate-200/90 rounded-2xl p-4">
              <div className="text-xs text-slate-500">Rata-rata Kelas</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-[#0284C7]">
                {stats.averageScore.toFixed(1)}
              </div>
            </div>
            <div className="bg-white border border-slate-200/90 rounded-2xl p-4">
              <div className="text-xs text-slate-500">Daya Serap Klasikal</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-[#059669]">
                {stats.classicalAbsorptionRate.toFixed(1)}%
              </div>
            </div>
            <div className="bg-white border border-slate-200/90 rounded-2xl p-4">
              <div className="text-xs text-slate-500">Tertinggi / Terendah</div>
              <div className="mt-1 text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900">
                {stats.highestScore} / {stats.lowestScore}
              </div>
            </div>
            <div className="bg-white border border-slate-200/90 rounded-2xl p-4">
              <div className="text-xs text-slate-500">Median Nilai</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900">
                {stats.medianScore.toFixed(1)}
              </div>
            </div>
            <div className="bg-white border border-slate-200/90 rounded-2xl p-4">
              <div className="text-xs text-slate-500">Tuntas / Belum</div>
              <div className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900">
                <span className="text-[#059669]">{stats.passedCount}</span>
                {' / '}
                <span className="text-[#DC2626]">{stats.failedCount}</span>
              </div>
            </div>
          </section>

          {/* Interactive Student Performance Charts */}
          <section className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-6 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Grafik Hasil Performa & Tren Belajar
                </h2>
                <p className="text-xs text-slate-500">
                  Ketuk atau arahkan kursor ke grafik untuk detail tiap siswa atau nomor soal.
                </p>
              </div>

              <div className="grid grid-cols-3 sm:flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
                <button
                  type="button"
                  onClick={() => {
                    setChartMode('trend');
                    setHoveredIdx(null);
                  }}
                  className={`px-2.5 sm:px-3 min-h-[40px] rounded-lg text-[11px] sm:text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    chartMode === 'trend'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Tren Nilai
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setChartMode('distribution');
                    setHoveredIdx(null);
                  }}
                  className={`px-2.5 sm:px-3 min-h-[40px] rounded-lg text-[11px] sm:text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    chartMode === 'distribution'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Daya Serap
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setChartMode('items');
                    setHoveredIdx(null);
                  }}
                  className={`px-2.5 sm:px-3 min-h-[40px] rounded-lg text-[11px] sm:text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    chartMode === 'items'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Butir Soal
                </button>
              </div>
            </div>

            {chartMode === 'trend' && (
              <div className="relative">
                <div className="w-full overflow-x-auto">
                  <svg
                    viewBox="0 0 860 280"
                    className="w-full min-w-[540px] h-64 sm:h-72 select-none"
                    role="img"
                    aria-label="Grafik Tren Perkembangan Nilai Siswa"
                  >
                    {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                      const val = Math.round(ratio * chartMaxGrade * 10) / 10;
                      const y = 230 - ratio * 190;
                      return (
                        <g key={ratio}>
                          <line
                            x1={52}
                            y1={y}
                            x2={836}
                            y2={y}
                            stroke="#E2E8F0"
                            strokeDasharray={ratio === 0 ? undefined : '3 3'}
                          />
                          <text
                            x={42}
                            y={y + 4}
                            textAnchor="end"
                            className="fill-slate-400 text-[11px] font-mono"
                          >
                            {val}
                          </text>
                        </g>
                      );
                    })}

                    {(() => {
                      const kkmY = 230 - Math.min(1, Math.max(0, kkmValue / chartMaxGrade)) * 190;
                      return (
                        <g>
                          <line
                            x1={52}
                            y1={kkmY}
                            x2={836}
                            y2={kkmY}
                            stroke="#D97706"
                            strokeWidth={1.5}
                            strokeDasharray="6 4"
                          />
                          <text
                            x={834}
                            y={kkmY - 6}
                            textAnchor="end"
                            className="fill-[#D97706] text-[10px] font-semibold"
                          >
                            KKM {kkmValue}
                          </text>
                        </g>
                      );
                    })()}

                    {(() => {
                      const count = chronologicalScans.length;
                      const stepX = count > 1 ? 760 / (count - 1) : 0;
                      const pts = chronologicalScans.map((s, idx) => {
                        const x = count === 1 ? 444 : 64 + idx * stepX;
                        const y = 230 - Math.min(1, Math.max(0, s.score / chartMaxGrade)) * 190;
                        return { x, y, scan: s, idx };
                      });
                      const linePath = pts
                        .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`)
                        .join(' ');
                      const areaPath =
                        pts.length > 1
                          ? `${linePath} L ${pts[pts.length - 1].x} 230 L ${pts[0].x} 230 Z`
                          : '';

                      return (
                        <>
                          {areaPath && (
                            <path d={areaPath} fill="#0284C7" fillOpacity={0.08} />
                          )}
                          {pts.length > 1 && (
                            <path
                              d={linePath}
                              fill="none"
                              stroke="#0284C7"
                              strokeWidth={2.5}
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          )}
                          {pts.map((p) => {
                            const isHovered = hoveredIdx === p.idx;
                            const fill = p.scan.passed ? '#059669' : '#DC2626';
                            return (
                              <g
                                key={p.scan.id}
                                onMouseEnter={() => setHoveredIdx(p.idx)}
                                onClick={() => setHoveredIdx(p.idx)}
                                className="cursor-pointer"
                              >
                                <circle cx={p.x} cy={p.y} r={18} fill="transparent" />
                                <circle
                                  cx={p.x}
                                  cy={p.y}
                                  r={isHovered ? 7 : 5}
                                  fill={fill}
                                  stroke="#FFFFFF"
                                  strokeWidth={2}
                                />
                                {(count <= 14 || isHovered || p.idx === 0 || p.idx === count - 1) && (
                                  <text
                                    x={p.x}
                                    y={252}
                                    textAnchor="middle"
                                    className="fill-slate-500 text-[10px]"
                                  >
                                    {p.scan.studentName.split(' ')[0].slice(0, 10)}
                                  </text>
                                )}
                              </g>
                            );
                          })}
                        </>
                      );
                    })()}
                  </svg>
                </div>

                {hoveredIdx !== null && chronologicalScans[hoveredIdx] && (
                  <div className="mt-2 p-3 rounded-xl bg-slate-900 text-white text-xs flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-semibold">
                        {chronologicalScans[hoveredIdx].studentName}
                      </span>{' '}
                      <span className="text-slate-300">
                        ({chronologicalScans[hoveredIdx].className || '-'})
                      </span>
                    </div>
                    <div className="flex items-center gap-3 font-mono tabular-nums">
                      <span>
                        {chronologicalScans[hoveredIdx].correctCount}/
                        {chronologicalScans[hoveredIdx].totalQuestions}
                      </span>
                      <span className="font-bold text-sky-300">
                        Nilai: {chronologicalScans[hoveredIdx].score}
                      </span>
                      <span>
                        {chronologicalScans[hoveredIdx].passed ? 'TUNTAS' : 'BELUM'}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            )}

            {chartMode === 'distribution' && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 pt-2">
                {brackets.map((b) => {
                  const pct =
                    filteredScans.length > 0
                      ? Math.round((b.count / filteredScans.length) * 100)
                      : 0;
                  return (
                    <div
                      key={b.label}
                      className="border border-slate-200 rounded-2xl p-3.5 sm:p-4 space-y-2.5 bg-slate-50/40"
                    >
                      <div className="text-[11px] sm:text-xs font-medium text-slate-600">{b.label}</div>
                      <div className="h-24 sm:h-32 flex items-end">
                        <div
                          className="w-full rounded-t-lg transition-all duration-300"
                          style={{
                            height: `${Math.max(8, pct)}%`,
                            backgroundColor: b.color,
                          }}
                        />
                      </div>
                      <div className="flex items-baseline justify-between font-mono tabular-nums">
                        <span className="text-lg sm:text-xl font-bold text-slate-900">{b.count} siswa</span>
                        <span className="text-xs text-slate-500">{pct}%</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {chartMode === 'items' && (
              <div className="space-y-3">
                <div className="w-full overflow-x-auto pb-2">
                  <div className="min-w-[520px] h-56 sm:h-64 flex items-end gap-1.5 border-b border-slate-200 pt-6 px-2">
                    {itemAnalyses.map((item, idx) => {
                      const barColor =
                        item.difficultyLabel === 'Mudah'
                          ? '#059669'
                          : item.difficultyLabel === 'Sedang'
                            ? '#0284C7'
                            : '#DC2626';
                      return (
                        <div
                          key={item.number}
                          onMouseEnter={() => setHoveredIdx(idx)}
                          onClick={() => setHoveredIdx(idx)}
                          className="flex-1 min-w-[18px] h-full flex flex-col justify-end items-center group cursor-pointer"
                        >
                          <div
                            className="w-full max-w-[28px] rounded-t transition-opacity group-hover:opacity-80"
                            style={{
                              height: `${Math.max(4, item.absorptionRate)}%`,
                              backgroundColor: barColor,
                            }}
                          />
                          <span className="mt-1.5 text-[10px] font-mono tabular-nums text-slate-500">
                            {item.number}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
                {hoveredIdx !== null && itemAnalyses[hoveredIdx] && (
                  <div className="p-3 rounded-xl bg-slate-900 text-white text-xs flex flex-wrap items-center justify-between gap-2">
                    <span>
                      No. <strong>{itemAnalyses[hoveredIdx].number}</strong> · Kunci:{' '}
                      <strong className="font-mono">
                        {itemAnalyses[hoveredIdx].correctAnswer}
                      </strong>
                    </span>
                    <span className="font-mono tabular-nums">
                      Serap: {itemAnalyses[hoveredIdx].absorptionRate}% ({itemAnalyses[hoveredIdx].difficultyLabel}) · D: {itemAnalyses[hoveredIdx].discriminationIndex}
                    </span>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Item Analysis (Mobile Cards + Desktop Table) */}
          <section className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
            <div className="px-4 sm:px-6 py-4 border-b border-slate-200">
              <h2 className="text-base font-semibold text-slate-900">
                Analisis Butir Soal & Daya Serap
              </h2>
              <p className="text-xs text-slate-500">
                Tingkat kesukaran (P), daya pembeda (D), dan distribusi jawaban pengecoh.
              </p>
            </div>

            {/* Mobile Cards (< md) */}
            <div className="md:hidden divide-y divide-slate-100">
              {itemAnalyses.map((item) => (
                <div key={item.number} className="p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="font-mono tabular-nums font-bold text-sm text-slate-900">
                        Soal #{item.number}
                      </span>
                      <span className="text-xs text-slate-500">· Kunci {item.correctAnswer}</span>
                    </div>
                    <span className="font-mono tabular-nums text-sm font-bold text-[#0284C7]">
                      {item.absorptionRate.toFixed(1)}%
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-600">
                    <span>
                      Benar <strong className="text-[#059669]">{item.correctCount}</strong> · Salah{' '}
                      <strong className="text-[#DC2626]">{item.wrongCount}</strong>
                    </span>
                    <span>
                      P={item.difficultyIndex.toFixed(2)} ({item.difficultyLabel}) · D={item.discriminationIndex.toFixed(2)}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table (md+) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">No.</th>
                    <th className="py-3 px-4">Tipe Soal</th>
                    <th className="py-3 px-4">Kunci</th>
                    <th className="py-3 px-4 text-right">Benar</th>
                    <th className="py-3 px-4 text-right">Salah</th>
                    <th className="py-3 px-4 text-right">Daya Serap</th>
                    <th className="py-3 px-4">Kesukaran (P)</th>
                    <th className="py-3 px-4">Daya Pembeda (D)</th>
                    <th className="py-3 px-4">Distribusi Pilihan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {itemAnalyses.map((item) => (
                    <tr key={item.number} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-mono tabular-nums font-semibold text-slate-900">
                        {item.number}
                      </td>
                      <td className="py-2.5 px-4 text-slate-600">{item.questionType}</td>
                      <td className="py-2.5 px-4 font-mono font-bold text-[#0284C7]">
                        {item.correctAnswer}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#059669]">
                        {item.correctCount}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#DC2626]">
                        {item.wrongCount}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {item.absorptionRate.toFixed(1)}%
                      </td>
                      <td className="py-2.5 px-4">
                        <span className="font-mono tabular-nums">{item.difficultyIndex.toFixed(2)}</span>
                        {' · '}
                        <span
                          className={
                            item.difficultyLabel === 'Sukar'
                              ? 'text-[#DC2626] font-semibold'
                              : item.difficultyLabel === 'Sedang'
                                ? 'text-[#0284C7] font-semibold'
                                : 'text-[#059669] font-semibold'
                          }
                        >
                          {item.difficultyLabel}
                        </span>
                      </td>
                      <td className="py-2.5 px-4">
                        <span className="font-mono tabular-nums">{item.discriminationIndex.toFixed(2)}</span>
                        {' · '}
                        <span className="text-slate-600">{item.discriminationLabel}</span>
                      </td>
                      <td className="py-2.5 px-4 font-mono text-slate-600">
                        {Object.entries(item.optionDistribution)
                          .map(([k, v]) => `${k}:${v}`)
                          .join(' · ')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Individual Student Performance Summaries */}
          <section className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
            <div className="px-4 sm:px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Ringkasan Performa Individu (Panduan Guru)
                </h2>
                <p className="text-xs text-slate-500">
                  Evaluasi capaian daya serap tiap siswa beserta rekomendasi tindak lanjut.
                </p>
              </div>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari nama / kelas siswa..."
                  className="pl-9 pr-3 min-h-[42px] rounded-xl border border-slate-200 text-xs w-full sm:w-60 focus:outline-none focus:border-[#0284C7]"
                />
              </div>
            </div>

            <div className="divide-y divide-slate-100">
              {filteredScans.map((scan) => {
                const abs = getAbsorptionCategory(scan.score, scan.passed, chartMaxGrade);
                const absorptionPct = Math.round(
                  (scan.correctCount / Math.max(1, scan.totalQuestions)) * 100
                );
                return (
                  <div
                    key={scan.id}
                    className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 hover:bg-slate-50/50"
                  >
                    <div className="space-y-1 max-w-2xl">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-bold text-slate-900">
                          {scan.studentName}
                        </span>
                        <span className="text-xs text-slate-500">
                          {scan.studentNumber ? `No. ${scan.studentNumber}` : ''}
                          {scan.className ? ` · Kelas ${scan.className}` : ''}
                        </span>
                        <span
                          className={`text-xs font-semibold ${
                            scan.passed ? 'text-[#059669]' : 'text-[#DC2626]'
                          }`}
                        >
                          · {abs.label}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        {scan.performanceSummary}
                      </p>
                      <p className="text-xs text-[#0284C7] font-medium">
                        Tindak Lanjut: {abs.recommendation}
                      </p>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-6 shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 border-slate-100">
                      <div className="text-left sm:text-right">
                        <div className="text-[11px] text-slate-500">Daya Serap</div>
                        <div className="text-base font-bold font-mono tabular-nums text-slate-800">
                          {absorptionPct}%
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[11px] text-slate-500">Nilai Akhir</div>
                        <div
                          className={`text-2xl font-bold font-mono tabular-nums ${
                            scan.passed ? 'text-[#059669]' : 'text-[#DC2626]'
                          }`}
                        >
                          {scan.score}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
