import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Camera,
  Check,
  CheckCircle2,
  Home,
  Loader2,
  Plus,
  Save,
  X,
} from 'lucide-react';
import {
  buildLjkDisplayName,
  getTemplateConfigMeta,
  QUESTION_TYPES,
  type AnswerKeyItem,
  type LjkTemplate,
  type QuestionNumberingMode,
  type QuestionType,
} from '../types/ljk';
import { countMcmaKeyOptions, parseMcmaLetters } from '../utils/scoring';
import { SubMenuNavButtons } from './SubMenuNavButtons';

interface AnswerKeyEditorProps {
  template: LjkTemplate;
  isNewDirect?: boolean;
  onSaveKey: (
    templateId: string,
    answerKey: AnswerKeyItem[],
    maxGrade: number,
    meta?: {
      name?: string;
      subject?: string;
      className?: string;
      semester?: string;
      year?: string;
      passingGrade?: number;
      numberingMode?: QuestionNumberingMode;
    }
  ) => Promise<void>;
  onReturnPrevious: () => void;
  onReturnHome: () => void;
  onGoToScan: () => void;
}

interface QuestionAllocation {
  id: string;
  type: QuestionType;
  count: number;
  optionsCount: number;
  points: number;
  confirmed: boolean;
}

function normalizeLegacyType(raw: string): QuestionType {
  const lower = (raw || '').toLowerCase();
  if (lower.includes('pgk') || lower.includes('mcma') || lower.includes('kompleks')) {
    return 'PGK / MCMA';
  }
  if (lower.includes('b-s') || lower.includes('benar')) {
    return 'B-S';
  }
  if (lower.includes('jodoh')) {
    return 'Menjodohkan';
  }
  if (lower.includes('singkat') || lower.includes('isian')) {
    return 'Uraian Singkat';
  }
  if (lower.includes('esai') || lower.includes('essay')) {
    return 'Esai';
  }
  return 'PG';
}

function defaultOptionsForType(type: QuestionType, fallback: number): number {
  if (type === 'B-S') return 2;
  if (type === 'Uraian Singkat' || type === 'Esai') return 0;
  return Math.max(2, Math.min(26, fallback || 5));
}

function usesMultipleOptions(type: QuestionType): boolean {
  return type === 'PG' || type === 'PGK / MCMA' || type === 'Menjodohkan';
}

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function clampShortAnswerWords(text: string, maxWords = 5): string {
  const parts = text.trimStart().split(/\s+/);
  if (parts.length <= maxWords) return text;
  return parts.slice(0, maxWords).join(' ');
}

function sanitizeAnswerForType(
  ans: string,
  newType: QuestionType,
  allowedCount = 5
): string {
  const allowedLetters = Array.from(
    { length: Math.min(26, Math.max(2, allowedCount)) },
    (_, i) => String.fromCharCode(65 + i)
  );
  if (newType === 'PG') {
    const ch = ans.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 1);
    return allowedLetters.includes(ch) ? ch : '';
  }
  if (newType === 'PGK / MCMA') {
    const filtered = Array.from(
      new Set(
        ans
          .toUpperCase()
          .replace(/[^A-Z]/g, '')
          .split('')
          .filter((c) => allowedLetters.includes(c))
      )
    ).sort();
    return filtered.join(',');
  }
  if (newType === 'B-S') {
    const up = ans.toUpperCase();
    return up.startsWith('S') ? 'S' : up.startsWith('B') ? 'B' : '';
  }
  if (newType === 'Uraian Singkat') {
    return clampShortAnswerWords(ans, 5);
  }
  return ans;
}

function buildInitialAllocations(template: LjkTemplate, isNewDirect = false): QuestionAllocation[] {
  const maxQ = isNewDirect ? 20 : Math.max(1, template.totalQuestions);
  const baseOpts = Math.max(2, Math.min(26, template.optionsCount || 5));
  const keySlice = template.answerKey.slice(0, Math.max(1, template.totalQuestions));

  if (keySlice.length === 0) {
    return [
      {
        id: 'alloc_1',
        type: 'PG',
        count: maxQ,
        optionsCount: baseOpts,
        points: 1,
        confirmed: false,
      },
    ];
  }

  const hasSavedAnswers = keySlice.some((k) => Boolean(k.answer?.trim()));
  const groups: QuestionAllocation[] = [];

  keySlice.forEach((item, idx) => {
    const t = normalizeLegacyType(item.type || 'PG');
    const opts = defaultOptionsForType(t, item.optionsCount || baseOpts);
    const pts = Math.max(0.5, Number(item.points ?? 1) || 1);
    const last = groups[groups.length - 1];
    const restartedAtOne = idx > 0 && Number(item.number) === 1;
    if (
      !restartedAtOne &&
      last &&
      last.type === t &&
      last.optionsCount === opts &&
      last.points === pts
    ) {
      last.count += 1;
    } else {
      groups.push({
        id: `alloc_${groups.length + 1}`,
        type: t,
        count: 1,
        optionsCount: opts,
        points: pts,
        confirmed: hasSavedAnswers,
      });
    }
  });

  return groups.length > 0
    ? groups
    : [
        {
          id: 'alloc_1',
          type: 'PG',
          count: maxQ,
          optionsCount: baseOpts,
          points: 1,
          confirmed: false,
        },
      ];
}

export function AnswerKeyEditor({
  template,
  isNewDirect = false,
  onSaveKey,
  onReturnPrevious,
  onReturnHome,
  onGoToScan,
}: AnswerKeyEditorProps) {
  const isDirectComposition =
    isNewDirect ||
    (template.sourceType === 'builder' &&
      template.sourceFormat === 'custom' &&
      !template.layoutBlocks.some((b) => b.type === 'pilihan_bulatan'));
  const maxTemplateQuestions = isDirectComposition ? 200 : Math.max(1, template.totalQuestions);
  const defaultTemplateOptions = Math.max(2, Math.min(26, template.optionsCount || 5));
  const initialMeta = getTemplateConfigMeta(template);

  const [subject, setSubject] = useState(template.subject || '');
  const [className, setClassName] = useState(template.className || '');
  const [semester, setSemester] = useState(initialMeta.semester || '');
  const [year, setYear] = useState(
    initialMeta.year || (isNewDirect ? String(new Date().getFullYear()) : '')
  );
  const [passingGrade, setPassingGrade] = useState<number>(template.passingGrade ?? 75);
  const [maxGrade, setMaxGrade] = useState<number>(initialMeta.maxGrade);
  const [numberingMode, setNumberingMode] = useState<QuestionNumberingMode>(
    initialMeta.numberingMode
  );

  const autoLjkName = buildLjkDisplayName({
    subject,
    className,
    semester,
    year,
    fallback: isDirectComposition ? 'Kunci Jawaban Baru' : template.name,
  });

  const [showTable, setShowTable] = useState(false);
  const [allocations, setAllocations] = useState<QuestionAllocation[]>(() =>
    buildInitialAllocations(template, isNewDirect)
  );
  const [quotaWarning, setQuotaWarning] = useState<string | null>(null);

  const [rows, setRows] = useState<AnswerKeyItem[]>(() => {
    const initialLen =
      isNewDirect && template.answerKey.length === 0 ? 20 : maxTemplateQuestions;
    return Array.from({ length: initialLen }, (_, idx) => {
      const existing = template.answerKey[idx];
      const qType = normalizeLegacyType(existing?.type || 'PG');
      return {
        number: existing?.number || idx + 1,
        type: qType,
        answer: existing?.answer || '',
        points: existing?.points ?? 1,
        topic: existing?.topic || '',
        optionsCount: defaultOptionsForType(
          qType,
          existing?.optionsCount || defaultTemplateOptions
        ),
      };
    });
  });

  const [quickString, setQuickString] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [showSavedToast, setShowSavedToast] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!showSavedToast) return;
    const timer = window.setTimeout(() => setShowSavedToast(false), 4500);
    return () => window.clearTimeout(timer);
  }, [showSavedToast]);

  const totalAllocated = allocations.reduce((sum, a) => sum + (Number(a.count) || 0), 0);
  const remainingQuota = Math.max(0, maxTemplateQuestions - totalAllocated);

  const totalTableMaxScore =
    Math.round(
      rows.reduce((sum, r) => {
        const pts = Number(r.points) || 1;
        if (r.type === 'PGK / MCMA') {
          const cnt = countMcmaKeyOptions(r.answer || '');
          return sum + cnt * pts;
        }
        return sum + pts;
      }, 0) * 100
    ) / 100;

  const getRowOptionLetters = (row: AnswerKeyItem) => {
    const count = Math.max(
      2,
      Math.min(26, row.optionsCount || defaultTemplateOptions)
    );
    return Array.from({ length: count }, (_, i) => String.fromCharCode(65 + i));
  };

  const filledCount = rows.filter((r) => Boolean(r.answer.trim())).length;

  const updateAllocationType = (id: string, nextType: QuestionType) => {
    setQuotaWarning(null);
    setAllocations((prev) =>
      prev.map((a) =>
        a.id === id
          ? {
              ...a,
              type: nextType,
              optionsCount: defaultOptionsForType(
                nextType,
                a.optionsCount >= 2 ? a.optionsCount : defaultTemplateOptions
              ),
              confirmed: false,
            }
          : a
      )
    );
  };

  const updateAllocationCount = (id: string, rawValue: string) => {
    const parsed = rawValue === '' ? 0 : Math.max(0, Math.floor(Number(rawValue) || 0));
    const otherUsed = allocations
      .filter((a) => a.id !== id)
      .reduce((sum, a) => sum + (Number(a.count) || 0), 0);
    const maxForThisRow = Math.max(0, maxTemplateQuestions - otherUsed);

    if (parsed > maxForThisRow) {
      setQuotaWarning(
        `Jumlah soal tidak boleh melebihi kapasitas template (${maxTemplateQuestions} soal). Sisa maksimal untuk baris ini: ${maxForThisRow} soal.`
      );
    } else {
      setQuotaWarning(null);
    }

    const clamped = Math.min(parsed, maxForThisRow);
    setAllocations((prev) =>
      prev.map((a) => (a.id === id ? { ...a, count: clamped, confirmed: false } : a))
    );
  };

  const updateAllocationOptions = (id: string, rawValue: string) => {
    setQuotaWarning(null);
    const parsed = rawValue === '' ? 0 : Math.max(0, Math.floor(Number(rawValue) || 0));
    const clamped = Math.min(26, parsed);
    if (parsed > 26) {
      setQuotaWarning('Jumlah pilihan jawaban maksimal 26 (A sampai Z).');
    }
    setAllocations((prev) =>
      prev.map((a) => (a.id === id ? { ...a, optionsCount: clamped, confirmed: false } : a))
    );
  };

  const updateAllocationPoints = (id: string, rawValue: string) => {
    setQuotaWarning(null);
    const parsed = rawValue === '' ? 0 : Math.max(0, Math.min(100, Number(rawValue) || 0));
    setAllocations((prev) =>
      prev.map((a) => (a.id === id ? { ...a, points: parsed, confirmed: false } : a))
    );
  };

  const handleConfirmAllocationRow = (id: string) => {
    const target = allocations.find((a) => a.id === id);
    if (!target) return;
    if (target.count < 1) {
      setQuotaWarning('Isi jumlah soal minimal 1 sebelum menekan ✓.');
      return;
    }
    if (usesMultipleOptions(target.type) && (target.optionsCount < 2 || target.optionsCount > 26)) {
      setQuotaWarning('Jumlah pilihan jawaban untuk tipe ini harus antara 2 sampai 26 (A–Z).');
      return;
    }
    if (target.points <= 0) {
      setQuotaWarning('Isi Skor Soal lebih dari 0 (misal 1, 2, atau 5).');
      return;
    }
    if (totalAllocated > maxTemplateQuestions) {
      setQuotaWarning(
        `Total soal melebihi kapasitas template (${maxTemplateQuestions} soal).`
      );
      return;
    }
    setQuotaWarning(null);
    setAllocations((prev) =>
      prev.map((a) => (a.id === id ? { ...a, confirmed: !a.confirmed } : a))
    );
  };

  const handleCancelAllocationRow = (id: string) => {
    setQuotaWarning(null);
    setAllocations((prev) => {
      if (prev.length === 1) {
        return [{ ...prev[0], count: 0, confirmed: false }];
      }
      return prev.filter((a) => a.id !== id);
    });
  };

  const handleAddAllocationRow = () => {
    if (remainingQuota <= 0) {
      setQuotaWarning(
        `Seluruh kuota template (${maxTemplateQuestions} soal) sudah terpakai.`
      );
      return;
    }
    setQuotaWarning(null);
    const usedTypes = new Set(allocations.map((a) => a.type));
    const nextType =
      QUESTION_TYPES.find((q) => !usedTypes.has(q.value))?.value || 'PG';
    setAllocations((prev) => [
      ...prev,
      {
        id: `alloc_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        type: nextType,
        count: remainingQuota,
        optionsCount: defaultOptionsForType(nextType, defaultTemplateOptions),
        points: 1,
        confirmed: false,
      },
    ]);
  };

  const handleProceedToTable = () => {
    const validAllocs = allocations.filter((a) => a.count > 0);
    if (validAllocs.length === 0) {
      setQuotaWarning('Masukkan minimal 1 soal pada isian jumlah soal.');
      return;
    }
    const invalidOptions = validAllocs.find(
      (a) => usesMultipleOptions(a.type) && (a.optionsCount < 2 || a.optionsCount > 26)
    );
    if (invalidOptions) {
      setQuotaWarning(
        `Isi jumlah pilihan jawaban (2–26) untuk tipe soal ${invalidOptions.type}.`
      );
      return;
    }
    const invalidScore = validAllocs.find((a) => !a.points || a.points <= 0);
    if (invalidScore) {
      setQuotaWarning(
        `Isi Skor Soal (> 0) untuk tipe soal ${invalidScore.type}.`
      );
      return;
    }
    const sum = validAllocs.reduce((acc, a) => acc + a.count, 0);
    if (sum > maxTemplateQuestions) {
      setQuotaWarning(
        `Total jumlah soal (${sum}) melebihi template acuan (${maxTemplateQuestions} soal).`
      );
      return;
    }

    const nextRows: AnswerKeyItem[] = [];
    let globalIndex = 0;
    for (const alloc of validAllocs) {
      const rowOpts = usesMultipleOptions(alloc.type)
        ? Math.max(2, Math.min(26, alloc.optionsCount || defaultTemplateOptions))
        : alloc.type === 'B-S'
          ? 2
          : undefined;
      const rowScore = Math.max(0.5, Math.min(100, Number(alloc.points) || 1));

      for (let i = 0; i < alloc.count; i++) {
        const displayNumber = numberingMode === 'mengulang' ? i + 1 : globalIndex + 1;
        const prevRow = rows[globalIndex] || template.answerKey[globalIndex];
        const prevType = prevRow ? normalizeLegacyType(prevRow.type) : alloc.type;
        const preservedAnswer =
          prevRow && prevType === alloc.type
            ? sanitizeAnswerForType(prevRow.answer, alloc.type, rowOpts || 5)
            : sanitizeAnswerForType(prevRow?.answer || '', alloc.type, rowOpts || 5);
        nextRows.push({
          number: displayNumber,
          type: alloc.type,
          answer: preservedAnswer,
          points: rowScore,
          topic: prevRow?.topic || '',
          ...(rowOpts ? { optionsCount: rowOpts } : {}),
        });
        globalIndex += 1;
      }
    }

    setAllocations(validAllocs.map((a) => ({ ...a, confirmed: true })));
    setRows(nextRows);
    setQuotaWarning(null);
    setSavedSuccess(false);
    setShowTable(true);
  };

  const updateRow = (index: number, patch: Partial<AnswerKeyItem>) => {
    setSavedSuccess(false);
    setRows((prev) => prev.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  };

  const handleTypeChange = (index: number, newType: QuestionType) => {
    setSavedSuccess(false);
    setRows((prev) =>
      prev.map((r, i) => {
        if (i !== index) return r;
        const nextOpts = defaultOptionsForType(
          newType,
          r.optionsCount || defaultTemplateOptions
        );
        return {
          ...r,
          type: newType,
          ...(nextOpts >= 2 ? { optionsCount: nextOpts } : { optionsCount: undefined }),
          answer: sanitizeAnswerForType(r.answer, newType, nextOpts || 5),
        };
      })
    );
  };

  const toggleMultiOption = (index: number, letter: string) => {
    const row = rows[index];
    const rowLetters = getRowOptionLetters(row);
    const current = new Set(
      (row.answer || '')
        .toUpperCase()
        .split(/[,\s]+/)
        .filter((x) => rowLetters.includes(x))
    );
    if (current.has(letter)) {
      current.delete(letter);
    } else {
      current.add(letter);
    }
    const sorted = Array.from(current).sort();
    updateRow(index, { answer: sorted.join(',') });
  };

  const applyQuickString = () => {
    const tokens = quickString
      .toUpperCase()
      .trim()
      .split(/[\s;|]+/);
    const isDelimited = tokens.length > 1;
    const items = isDelimited
      ? tokens
      : quickString
          .toUpperCase()
          .replace(/[^A-Z]/g, '')
          .split('');
    if (items.length === 0) return;

    setSavedSuccess(false);
    setRows((prev) =>
      prev.map((row, idx) => {
        const val = items[idx];
        if (!val) return row;
        const rowLetters = getRowOptionLetters(row);
        if (row.type === 'PG' && rowLetters.includes(val.slice(0, 1))) {
          return { ...row, answer: val.slice(0, 1) };
        }
        if (row.type === 'PGK / MCMA') {
          const letters = Array.from(
            new Set(
              val
                .replace(/[^A-Z]/g, '')
                .split('')
                .filter((l) => rowLetters.includes(l))
            )
          ).sort();
          return letters.length > 0 ? { ...row, answer: letters.join(',') } : row;
        }
        if (row.type === 'B-S' && (val.startsWith('B') || val.startsWith('S'))) {
          return { ...row, answer: val.startsWith('B') ? 'B' : 'S' };
        }
        return row;
      })
    );
  };

  const handleSave = async () => {
    const invalidShort = rows.find(
      (r) => r.type === 'Uraian Singkat' && countWords(r.answer) > 5
    );
    if (invalidShort) {
      setErrorMsg(
        `Soal No. ${invalidShort.number} (Uraian Singkat) melebihi batas 5 kata.`
      );
      return;
    }

    const safeMaxGrade =
      Number.isFinite(maxGrade) && maxGrade > 0 ? Math.min(10000, maxGrade) : 100;

    const sanitizedRows = rows.map((r) => ({
      ...r,
      points: Math.round(Math.max(0.5, Math.min(100, Number(r.points) || 1)) * 100) / 100,
    }));
    const safePassingGrade = Number.isFinite(Number(passingGrade))
      ? Math.max(0, Math.min(100, Number(passingGrade)))
      : 75;

    setIsSaving(true);
    setErrorMsg(null);
    setSavedSuccess(false);
    try {
      await onSaveKey(template.id, sanitizedRows, safeMaxGrade, {
        name: autoLjkName,
        subject: subject.trim(),
        className: className.trim(),
        semester: semester.trim(),
        year: year.trim(),
        passingGrade: safePassingGrade,
        numberingMode,
      });
      setRows(sanitizedRows);
      setSavedSuccess(true);
      setShowSavedToast(true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan kunci jawaban.');
    } finally {
      setIsSaving(false);
    }
  };

  const renderAnswerInput = (row: AnswerKeyItem, idx: number, compact = false) => {
    const rowLetters = getRowOptionLetters(row);

    if (row.type === 'PG') {
      if (rowLetters.length <= 10) {
        return (
          <div className="flex items-center gap-1.5 flex-nowrap whitespace-nowrap">
            {rowLetters.map((ltr) => {
              const active = row.answer === ltr;
              return (
                <button
                  key={ltr}
                  type="button"
                  onClick={() => updateRow(idx, { answer: active ? '' : ltr })}
                  className={`${
                    compact ? 'w-10 h-10' : 'w-10 h-10 sm:w-9 sm:h-9'
                  } rounded-full text-xs font-mono font-bold border transition-colors cursor-pointer shrink-0 ${
                    active
                      ? 'bg-[#0284C7] border-[#0284C7] text-white'
                      : 'bg-white border-slate-300 text-slate-700 hover:border-[#0284C7]'
                  }`}
                >
                  {ltr}
                </button>
              );
            })}
          </div>
        );
      }
      return (
        <select
          value={row.answer}
          onChange={(e) => updateRow(idx, { answer: e.target.value })}
          className="w-40 px-3 min-h-[40px] rounded-xl border border-slate-200 bg-white text-xs font-mono font-semibold whitespace-nowrap shrink-0"
        >
          <option value="">-- Pilih (A–{rowLetters[rowLetters.length - 1]}) --</option>
          {rowLetters.map((ltr) => (
            <option key={ltr} value={ltr}>
              {ltr}
            </option>
          ))}
        </select>
      );
    }

    if (row.type === 'PGK / MCMA') {
      const selectedSet = new Set(parseMcmaLetters(row.answer || ''));
      return (
        <div className="flex items-center gap-2.5 flex-nowrap whitespace-nowrap">
          <div className="flex items-center gap-1.5 flex-nowrap shrink-0">
            {rowLetters.map((ltr) => {
              const active = selectedSet.has(ltr);
              return (
                <button
                  key={ltr}
                  type="button"
                  onClick={() => toggleMultiOption(idx, ltr)}
                  className={`${
                    compact ? 'w-10 h-10' : 'w-10 h-10 sm:w-9 sm:h-9'
                  } rounded-lg text-xs font-mono font-bold border transition-colors cursor-pointer shrink-0 ${
                    active
                      ? 'bg-indigo-600 border-indigo-600 text-white'
                      : 'bg-white border-slate-300 text-slate-700 hover:border-indigo-500'
                  }`}
                >
                  {ltr}
                </button>
              );
            })}
          </div>
          <span className="text-[11px] text-slate-500 whitespace-nowrap shrink-0">
            Terpilih:{' '}
            <strong className="font-mono text-indigo-700">{row.answer || '-'}</strong>
            {selectedSet.size > 0 && (
              <span>
                {' '}
                (Maks {Math.round(selectedSet.size * (Number(row.points) || 1) * 100) / 100})
              </span>
            )}
          </span>
        </div>
      );
    }

    if (row.type === 'B-S') {
      return (
        <div className="flex flex-row flex-nowrap items-center gap-2 whitespace-nowrap">
          {[
            {
              code: 'B',
              aria: 'Benar',
              activeClass:
                'bg-[#059669] border-[#059669] text-white shadow-sm ring-2 ring-emerald-500/20',
            },
            {
              code: 'S',
              aria: 'Salah',
              activeClass:
                'bg-[#DC2626] border-[#DC2626] text-white shadow-sm ring-2 ring-red-500/20',
            },
          ].map((opt) => {
            const active = row.answer.toUpperCase() === opt.code;
            return (
              <button
                key={opt.code}
                type="button"
                aria-label={opt.aria}
                onClick={() => updateRow(idx, { answer: active ? '' : opt.code })}
                className={`w-10 h-10 sm:h-9 rounded-xl text-sm font-mono font-bold border inline-flex items-center justify-center shrink-0 transition-all active:scale-[0.92] cursor-pointer whitespace-nowrap ${
                  active
                    ? opt.activeClass
                    : 'bg-white border-slate-300 text-slate-700 hover:border-slate-400 hover:bg-slate-50'
                }`}
              >
                {opt.code}
              </button>
            );
          })}
        </div>
      );
    }

    if (row.type === 'Menjodohkan') {
      return (
        <div className="flex items-center gap-2 flex-nowrap whitespace-nowrap">
          <input
            type="text"
            value={row.answer}
            onChange={(e) => updateRow(idx, { answer: e.target.value.slice(0, 120) })}
            placeholder={`Contoh (${rowLetters.length} opsi A–${rowLetters[rowLetters.length - 1]}): 1-C, 2-A`}
            className="w-56 px-3 min-h-[38px] rounded-xl border border-slate-200 text-xs font-mono focus:outline-none focus:border-[#0284C7] shrink-0"
          />
          <span className="text-[11px] text-slate-500 whitespace-nowrap shrink-0">
            {rowLetters.length} opsi (A–{rowLetters[rowLetters.length - 1]})
          </span>
        </div>
      );
    }

    if (row.type === 'Uraian Singkat') {
      const words = countWords(row.answer);
      return (
        <div className="flex items-center gap-2 flex-nowrap whitespace-nowrap">
          <input
            type="text"
            value={row.answer}
            onChange={(e) => {
              const clamped = clampShortAnswerWords(e.target.value, 5);
              updateRow(idx, { answer: clamped.slice(0, 100) });
            }}
            placeholder="Ketik jawaban singkat (1–5 kata)"
            className="w-56 px-3 min-h-[38px] rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-[#0284C7] shrink-0"
          />
          <span className="text-[11px] text-slate-500 font-mono tabular-nums whitespace-nowrap shrink-0">
            {words}/5 kata
          </span>
        </div>
      );
    }

    // Esai (1 baris horizontal)
    return (
      <input
        type="text"
        value={row.answer}
        onChange={(e) => updateRow(idx, { answer: e.target.value.slice(0, 300) })}
        placeholder="Tulis kunci jawaban esai atau poin rubrik utama..."
        className="w-64 px-3 min-h-[38px] rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-[#0284C7] whitespace-nowrap"
      />
    );
  };

  if (!showTable) {
    let runningStart = 1;
    return (
      <div className="max-w-[980px] mx-auto px-4 sm:px-6 py-5 sm:py-8 space-y-5 sm:space-y-6">
        <div className="flex items-start sm:items-center gap-3.5 pb-4 border-b border-slate-200/80">
          <SubMenuNavButtons onBack={onReturnPrevious} onHome={onReturnHome} />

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
              <span>
                {isDirectComposition ? 'Komposisi Soal' : 'Pilih Soal'} · {autoLjkName}
              </span>
            </div>
            <h1 className="mt-1 text-xl sm:text-2xl font-bold text-slate-900">
              {isDirectComposition ? 'Komposisi Soal' : 'Pilih Soal'}
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-slate-600">
              Lengkapi identitas ujian, tipe soal, jumlah soal, pilihan jawaban, dan skor sebelum mengisi kunci jawaban.
            </p>
          </div>
        </div>

        {/* Identitas LJK & Jumlah Soal Dipilih (Tanpa Skor Maksimal) */}
        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Mata Pelajaran
              </label>
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                maxLength={100}
                placeholder="Misal: Matematika"
                className="w-full px-3 min-h-[42px] rounded-xl border border-slate-200 text-xs sm:text-sm font-medium text-slate-900 focus:outline-none focus:border-[#0284C7]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Kelas
              </label>
              <input
                type="text"
                value={className}
                onChange={(e) => setClassName(e.target.value)}
                maxLength={60}
                placeholder="Misal: 7A / VII"
                className="w-full px-3 min-h-[42px] rounded-xl border border-slate-200 text-xs sm:text-sm font-medium text-slate-900 focus:outline-none focus:border-[#0284C7]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Semester
              </label>
              <input
                type="text"
                list="semester-options"
                value={semester}
                onChange={(e) => setSemester(e.target.value)}
                maxLength={40}
                placeholder="Ganjil / Genap"
                className="w-full px-3 min-h-[42px] rounded-xl border border-slate-200 text-xs sm:text-sm font-medium text-slate-900 focus:outline-none focus:border-[#0284C7]"
              />
              <datalist id="semester-options">
                <option value="Ganjil" />
                <option value="Genap" />
              </datalist>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Tahun
              </label>
              <input
                type="text"
                value={year}
                onChange={(e) => setYear(e.target.value)}
                maxLength={20}
                placeholder="Misal: 2026"
                className="w-full px-3 min-h-[42px] rounded-xl border border-slate-200 text-xs sm:text-sm font-mono tabular-nums font-medium text-slate-900 focus:outline-none focus:border-[#0284C7]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                KKM (%)
              </label>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={100}
                value={passingGrade}
                onChange={(e) =>
                  setPassingGrade(Math.max(0, Math.min(100, Number(e.target.value) || 0)))
                }
                className="w-full px-3 min-h-[44px] rounded-xl border border-slate-200 text-xs sm:text-sm font-mono tabular-nums font-semibold text-slate-900 focus:outline-none focus:border-[#0284C7]"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0 flex-1 bg-sky-50/70 border border-sky-200/80 rounded-xl px-3.5 py-2.5">
              <div className="text-[11px] font-semibold text-[#0284C7]">
                Nama LJK (Otomatis dari Mata Pelajaran, Kelas, Semester & Tahun)
              </div>
              <div className="mt-0.5 text-sm font-bold text-slate-900 break-words">
                {autoLjkName}
              </div>
            </div>

            <div className="flex items-center gap-4 sm:gap-6 font-mono tabular-nums shrink-0">
              <div>
                <div className="text-[11px] text-slate-500">Jumlah Soal Dipilih</div>
                <div className="text-lg font-bold text-[#0284C7]">
                  {isDirectComposition
                    ? `${totalAllocated} Soal`
                    : `${totalAllocated}/${maxTemplateQuestions} Soal`}
                </div>
              </div>
              {!isDirectComposition && (
                <div className="border-l border-slate-200 pl-4 sm:pl-5">
                  <div className="text-[11px] text-slate-500">Sisa Kuota</div>
                  <div className="text-lg font-bold text-slate-900">{remainingQuota}</div>
                </div>
              )}
            </div>
          </div>
        </div>

        {quotaWarning && (
          <div className="p-3.5 rounded-2xl border border-amber-200 bg-amber-50 text-xs sm:text-sm text-amber-900">
            {quotaWarning}
          </div>
        )}

        {/* Pre-Table Allocation Inputs: Tipe Soal, Jumlah Soal, Jumlah Pilihan Jawaban, Skor Soal, ✓ atau ✕ */}
        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm sm:text-base font-semibold text-slate-900">
                Komposisi Soal Kunci Jawaban
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Pilih mode penomoran soal dan atur tipe soal, jumlah soal, pilihan jawaban, serta skornya.
              </p>
            </div>
          </div>

          {/* Pilihan Penomoran Soal: Berlanjut atau Mengulang */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5">
            <div className="text-xs font-semibold text-slate-700">
              Pilihan Penomoran Soal
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setNumberingMode('berlanjut')}
                className={`text-left p-3 rounded-xl border transition-all cursor-pointer active:scale-[0.99] ${
                  numberingMode === 'berlanjut'
                    ? 'border-[#0284C7] bg-sky-50/80 ring-2 ring-[#0284C7]/15'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs sm:text-sm font-bold text-slate-900">
                    Berlanjut
                  </span>
                  <span
                    className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                      numberingMode === 'berlanjut'
                        ? 'border-[#0284C7] bg-[#0284C7]'
                        : 'border-slate-300 bg-white'
                    }`}
                  >
                    {numberingMode === 'berlanjut' && (
                      <span className="w-1.5 h-1.5 rounded-full bg-white" />
                    )}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-slate-600 leading-snug">
                  Nomor setiap tipe soal berlanjut (contoh: PG 1–10, PGK 11–15, B-S 16–20).
                </p>
              </button>

              <button
                type="button"
                onClick={() => setNumberingMode('mengulang')}
                className={`text-left p-3 rounded-xl border transition-all cursor-pointer active:scale-[0.99] ${
                  numberingMode === 'mengulang'
                    ? 'border-[#0284C7] bg-sky-50/80 ring-2 ring-[#0284C7]/15'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs sm:text-sm font-bold text-slate-900">
                    Mengulang (Mulai dari No. 1)
                  </span>
                  <span
                    className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                      numberingMode === 'mengulang'
                        ? 'border-[#0284C7] bg-[#0284C7]'
                        : 'border-slate-300 bg-white'
                    }`}
                  >
                    {numberingMode === 'mengulang' && (
                      <span className="w-1.5 h-1.5 rounded-full bg-white" />
                    )}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-slate-600 leading-snug">
                  Setiap tipe soal mengulang nomor dari 1 kembali (contoh: PG 1–10, PGK 1–5, B-S 1–5).
                </p>
              </button>
            </div>
          </div>

          <div className="space-y-3">
            {allocations.map((alloc) => {
              const otherUsed = allocations
                .filter((a) => a.id !== alloc.id)
                .reduce((sum, a) => sum + (Number(a.count) || 0), 0);
              const rowMax = Math.max(0, maxTemplateQuestions - otherUsed);
              const startNum = numberingMode === 'mengulang' ? 1 : runningStart;
              const endNum = alloc.count > 0 ? startNum + alloc.count - 1 : startNum;
              if (alloc.count > 0 && numberingMode === 'berlanjut') {
                runningStart += alloc.count;
              }
              const hasMultipleChoices = usesMultipleOptions(alloc.type);
              const maxChoiceLetter =
                alloc.optionsCount >= 2 && alloc.optionsCount <= 26
                  ? String.fromCharCode(64 + alloc.optionsCount)
                  : 'E';

              return (
                <div
                  key={alloc.id}
                  className={`rounded-xl border p-3.5 transition-colors space-y-3 ${
                    alloc.confirmed
                      ? 'border-emerald-300 bg-emerald-50/40'
                      : 'border-slate-200 bg-slate-50/50'
                  }`}
                >
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                    <div className="md:col-span-4">
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Tipe Soal
                      </label>
                      <select
                        value={alloc.type}
                        onChange={(e) =>
                          updateAllocationType(alloc.id, e.target.value as QuestionType)
                        }
                        className="w-full px-3 min-h-[44px] rounded-xl border border-slate-200 bg-white text-xs sm:text-sm font-medium text-slate-800 focus:outline-none focus:border-[#0284C7]"
                      >
                        {QUESTION_TYPES.map((qt) => (
                          <option key={qt.value} value={qt.value}>
                            {qt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="grid grid-cols-3 md:col-span-6 gap-2.5">
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1 truncate">
                          Jml Soal (≤{rowMax})
                        </label>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          max={rowMax}
                          value={alloc.count === 0 ? '' : alloc.count}
                          onChange={(e) => updateAllocationCount(alloc.id, e.target.value)}
                          placeholder="0"
                          className="w-full px-2.5 min-h-[44px] rounded-xl border border-slate-200 bg-white text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:border-[#0284C7]"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1 truncate">
                          Jml Pilihan
                        </label>
                        {hasMultipleChoices ? (
                          <input
                            type="number"
                            inputMode="numeric"
                            min={2}
                            max={26}
                            value={alloc.optionsCount === 0 ? '' : alloc.optionsCount}
                            onChange={(e) => updateAllocationOptions(alloc.id, e.target.value)}
                            placeholder="5"
                            className="w-full px-2.5 min-h-[44px] rounded-xl border border-slate-200 bg-white text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:border-[#0284C7]"
                          />
                        ) : alloc.type === 'B-S' ? (
                          <div className="w-full px-2.5 min-h-[44px] rounded-xl border border-slate-200 bg-slate-100 text-xs font-mono font-semibold text-slate-700 flex items-center justify-center">
                            2 (B/S)
                          </div>
                        ) : (
                          <div className="w-full px-2.5 min-h-[44px] rounded-xl border border-slate-200 bg-slate-100 text-[11px] text-slate-500 flex items-center justify-center">
                            Teks
                          </div>
                        )}
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1 truncate">
                          {alloc.type === 'PGK / MCMA' ? 'Skor Jawaban' : 'Skor Soal'}
                        </label>
                        <input
                          type="number"
                          inputMode="decimal"
                          min={0.5}
                          max={100}
                          step={0.5}
                          value={alloc.points === 0 ? '' : alloc.points}
                          onChange={(e) => updateAllocationPoints(alloc.id, e.target.value)}
                          placeholder="1"
                          className="w-full px-2.5 min-h-[44px] rounded-xl border border-slate-200 bg-white text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:border-[#0284C7]"
                        />
                      </div>
                    </div>

                    <div className="md:col-span-2 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleConfirmAllocationRow(alloc.id)}
                        title="✓ Konfirmasi baris"
                        aria-label="✓ Konfirmasi baris"
                        className={`flex-1 min-h-[44px] rounded-xl border text-sm font-bold inline-flex items-center justify-center cursor-pointer transition-all active:scale-[0.97] ${
                          alloc.confirmed
                            ? 'bg-[#059669] border-[#059669] text-white'
                            : 'bg-white border-emerald-300 text-[#059669] hover:bg-emerald-50'
                        }`}
                      >
                        <Check className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleCancelAllocationRow(alloc.id)}
                        title="✕ Hapus atau reset baris"
                        aria-label="✕ Hapus atau reset baris"
                        className="flex-1 md:flex-none md:w-11 min-h-[44px] rounded-xl border border-red-200 bg-white text-[#DC2626] hover:bg-red-50 flex items-center justify-center shrink-0 cursor-pointer active:scale-[0.97]"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                    <span>
                      {alloc.count > 0
                        ? `No. ${startNum}–${endNum} (${alloc.count} soal)${
                            hasMultipleChoices && alloc.optionsCount >= 2
                              ? ` · ${alloc.optionsCount} pilihan (A–${maxChoiceLetter})`
                              : ''
                          } · ${
                            alloc.type === 'PGK / MCMA'
                              ? `Skor ${alloc.points} × tiap jawaban benar peserta`
                              : `Skor ${alloc.points}/soal`
                          }`
                        : 'Belum ada soal dialokasikan pada baris ini'}
                    </span>
                    {alloc.confirmed && (
                      <span className="font-semibold text-[#059669]">✓ Terkonfirmasi</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleAddAllocationRow}
              disabled={remainingQuota <= 0}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 min-h-[44px] rounded-xl border border-dashed border-slate-300 bg-slate-50 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-100 hover:border-slate-400 active:scale-[0.98] disabled:opacity-45 cursor-pointer shrink-0 transition-all"
            >
              <Plus className="w-4 h-4" />
              Tambah Tipe Soal
            </button>
          </div>

          <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
            <SubMenuNavButtons onBack={onReturnPrevious} onHome={onReturnHome} />

            <button
              type="button"
              onClick={handleProceedToTable}
              disabled={totalAllocated === 0 || totalAllocated > maxTemplateQuestions}
              className="inline-flex items-center justify-center gap-2 px-5 min-h-[48px] rounded-xl bg-[#059669] text-white text-xs sm:text-sm font-semibold hover:bg-emerald-700 active:scale-[0.98] disabled:opacity-45 cursor-pointer"
            >
              <Check className="w-4 h-4" />
              Tampilkan Tabel ({totalAllocated} Soal)
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[1160px] mx-auto px-4 sm:px-6 py-5 sm:py-8 space-y-5 sm:space-y-6">
      <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-200/80 overflow-x-auto">
        <div className="flex items-center gap-3.5 min-w-0 shrink-0">
          <SubMenuNavButtons
            onBack={() => setShowTable(false)}
            onHome={onReturnHome}
          />

          <div className="min-w-0 whitespace-nowrap">
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 flex-nowrap whitespace-nowrap">
              <button
                type="button"
                onClick={onReturnHome}
                className="font-bold text-[#0284C7] hover:underline cursor-pointer whitespace-nowrap"
              >
                KAI LJK SCANNER
              </button>
              <span aria-hidden="true">·</span>
              <span className="whitespace-nowrap">Pengisian Kunci Jawaban · {autoLjkName}</span>
            </div>
            <h1 className="mt-1 text-lg sm:text-2xl font-bold text-slate-900 whitespace-nowrap">
              Tabel Tipe Soal, Nomor & Kunci Jawaban
            </h1>
            <div className="mt-1 flex items-center gap-2 text-xs text-slate-500 flex-nowrap whitespace-nowrap">
              <span>{subject || 'Umum'}</span>
              {className && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Kelas {className}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{rows.length} Soal</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                Terisi {filledCount}/{rows.length}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-nowrap shrink-0">
          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving}
            className={`inline-flex items-center justify-center gap-2 px-4 min-h-[44px] rounded-xl text-white text-xs font-semibold active:scale-[0.95] transition-all disabled:opacity-60 cursor-pointer shadow-sm whitespace-nowrap shrink-0 ${
              savedSuccess
                ? 'bg-[#059669] hover:bg-emerald-700 ring-4 ring-emerald-500/20'
                : 'bg-[#0284C7] hover:bg-[#0369A1]'
            }`}
          >
            {isSaving ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : savedSuccess ? (
              <CheckCircle2 className="w-4 h-4" />
            ) : (
              <Save className="w-4 h-4" />
            )}
            {isSaving
              ? 'Menyimpan...'
              : savedSuccess
                ? 'Tersimpan ✓'
                : 'Simpan Kunci Jawaban'}
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="p-4 rounded-2xl border border-red-200 bg-red-50 text-sm text-red-700 whitespace-nowrap overflow-x-auto">
          {errorMsg}
        </div>
      )}

      {savedSuccess && (
        <div className="p-4 rounded-2xl border border-emerald-200 bg-emerald-50 flex items-center justify-between gap-4 overflow-x-auto whitespace-nowrap">
          <div className="flex items-center gap-2.5 text-emerald-800 text-xs sm:text-sm font-medium whitespace-nowrap shrink-0">
            <CheckCircle2 className="w-5 h-5 text-[#059669] shrink-0" />
            <span>
              Kunci jawaban tersimpan dan siap digunakan untuk memindai LJK siswa.
            </span>
          </div>
          <div className="flex items-center gap-2.5 flex-nowrap shrink-0">
            <button
              type="button"
              onClick={onGoToScan}
              className="inline-flex items-center gap-1.5 px-4 min-h-[44px] rounded-xl bg-[#059669] text-white text-xs font-semibold hover:bg-emerald-700 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Camera className="w-3.5 h-3.5" />
              Scan LJK Sekarang
            </button>
            <button
              type="button"
              onClick={onReturnHome}
              aria-label="Kembali ke Menu Utama"
              title="Kembali ke Menu Utama"
              className="w-11 h-11 rounded-xl border border-sky-200 bg-white text-[#0284C7] hover:bg-sky-50 active:scale-[0.96] transition-all inline-flex items-center justify-center shrink-0 cursor-pointer"
            >
              <Home className="w-5 h-5" />
            </button>
          </div>
        </div>
      )}

      {/* Ringkasan Perhitungan Skor & Konversi Nilai Maksimal (1 Garis Horizontal) */}
      <div className="overflow-x-auto">
        <div className="grid grid-cols-3 gap-3 sm:gap-4 min-w-[740px]">
          <div className="bg-white border border-slate-200/90 rounded-2xl p-4 whitespace-nowrap">
            <div className="text-xs text-slate-500 whitespace-nowrap">Jumlah Soal</div>
            <div className="mt-1 flex items-baseline gap-2 font-mono tabular-nums whitespace-nowrap">
              <span className="text-2xl font-bold text-slate-900">{rows.length}</span>
              <span className="text-xs text-slate-500 whitespace-nowrap">
                (Terisi {filledCount}/{rows.length})
              </span>
            </div>
          </div>

          <div className="bg-white border border-slate-200/90 rounded-2xl p-4 whitespace-nowrap">
            <div className="text-xs text-slate-500 whitespace-nowrap">Skor Maksimal (Otomatis)</div>
            <div className="mt-1 flex items-baseline gap-2 font-mono tabular-nums whitespace-nowrap">
              <span className="text-2xl font-bold text-[#059669]">{totalTableMaxScore}</span>
              <span className="text-xs text-slate-500">poin</span>
              <span className="text-[11px] text-slate-400">· MCMA: benar × skor</span>
            </div>
          </div>

          <div className="bg-white border border-sky-200 rounded-2xl p-4 space-y-1.5 whitespace-nowrap">
            <label
              htmlFor="nilai-maksimal-input"
              className="block text-xs font-semibold text-[#0284C7] whitespace-nowrap"
            >
              Nilai Maksimal (Konversi Nilai)
            </label>
            <div className="flex items-center gap-2 flex-nowrap whitespace-nowrap">
              <input
                id="nilai-maksimal-input"
                type="number"
                inputMode="numeric"
                min={1}
                max={10000}
                step={1}
                value={maxGrade || ''}
                onChange={(e) => {
                  setSavedSuccess(false);
                  const val = Number(e.target.value);
                  setMaxGrade(Number.isFinite(val) ? Math.max(0, Math.min(10000, val)) : 100);
                }}
                className="w-24 px-3 min-h-[40px] rounded-xl border border-sky-300 bg-sky-50/40 text-base font-bold font-mono tabular-nums text-slate-900 focus:outline-none focus:border-[#0284C7] shrink-0"
              />
              <span className="text-[11px] text-slate-600 whitespace-nowrap">
                (Skor ÷ {totalTableMaxScore || 1}) × {maxGrade || 100}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Quick Batch Paste Bar (1 Garis Horizontal) */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-4 flex items-center justify-between gap-3 overflow-x-auto whitespace-nowrap">
        <div className="text-xs text-slate-600 whitespace-nowrap shrink-0">
          <span className="font-semibold text-slate-800">Isi Cepat (PG / PGK / B-S):</span> Ketik urutan huruf (misal <code className="font-mono bg-slate-100 px-1.5 py-0.5 rounded">ABCD</code> / <code className="font-mono bg-slate-100 px-1.5 py-0.5 rounded">A AC B S</code>).
        </div>
        <div className="flex items-center gap-2 flex-nowrap shrink-0">
          <input
            type="text"
            value={quickString}
            onChange={(e) => setQuickString(e.target.value.toUpperCase())}
            placeholder="ABCD atau A AC B..."
            className="px-3 min-h-[42px] rounded-xl border border-slate-200 text-xs font-mono uppercase w-48 focus:outline-none focus:border-[#0284C7] shrink-0"
          />
          <button
            type="button"
            onClick={applyQuickString}
            className="px-4 min-h-[42px] rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
          >
            Terapkan
          </button>
        </div>
      </div>

      {/* Single-Line Horizontal Table (All Viewports, No Wrap) */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-max text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600 whitespace-nowrap">
                <th className="py-3 px-4 whitespace-nowrap">Nomor</th>
                <th className="py-3 px-4 whitespace-nowrap">Tipe Soal</th>
                <th className="py-3 px-4 whitespace-nowrap">Kunci Jawaban</th>
                <th className="py-3 px-4 whitespace-nowrap">
                  {rows.every((r) => r.type === 'PGK / MCMA')
                    ? 'Skor Jawaban'
                    : 'Skor Soal / Jawaban'}
                </th>
                <th className="py-3 px-4 whitespace-nowrap">Topik / Materi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {rows.map((row, idx) => (
                <tr
                  key={`${idx}-${row.number}-${row.type}`}
                  className="hover:bg-slate-50/70 align-middle whitespace-nowrap"
                >
                  <td className="py-2.5 px-4 font-mono tabular-nums font-semibold text-slate-800 whitespace-nowrap">
                    {row.number}
                  </td>
                  <td className="py-2.5 px-4 whitespace-nowrap">
                    <select
                      value={row.type}
                      onChange={(e) => handleTypeChange(idx, e.target.value as QuestionType)}
                      className="min-w-[175px] px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 focus:outline-none focus:border-[#0284C7] whitespace-nowrap"
                    >
                      {QUESTION_TYPES.map((qt) => (
                        <option key={qt.value} value={qt.value}>
                          {qt.label}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="py-2.5 px-4 whitespace-nowrap">
                    {renderAnswerInput(row, idx, false)}
                  </td>
                  <td className="py-2.5 px-4 whitespace-nowrap">
                    <input
                      type="number"
                      inputMode="decimal"
                      min={0.5}
                      max={100}
                      step={0.5}
                      value={row.points === 0 ? '' : row.points}
                      onChange={(e) => {
                        const raw = e.target.value;
                        if (raw === '') {
                          updateRow(idx, { points: 0 });
                          return;
                        }
                        const parsed = Number(raw);
                        if (Number.isFinite(parsed)) {
                          updateRow(idx, { points: Math.max(0, Math.min(100, parsed)) });
                        }
                      }}
                      onBlur={() =>
                        updateRow(idx, {
                          points: Math.max(0.5, Math.min(100, Number(row.points) || 1)),
                        })
                      }
                      className="w-20 px-2.5 py-2 rounded-lg border border-slate-200 text-xs font-mono tabular-nums whitespace-nowrap"
                    />
                  </td>
                  <td className="py-2.5 px-4 whitespace-nowrap">
                    <input
                      type="text"
                      value={row.topic}
                      onChange={(e) => updateRow(idx, { topic: e.target.value })}
                      maxLength={80}
                      placeholder="Misal: Aljabar"
                      className="w-44 px-2.5 py-2 rounded-lg border border-slate-200 text-xs whitespace-nowrap"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bottom Action Bar */}
      <div className="flex items-center justify-between gap-3 pt-2 flex-nowrap whitespace-nowrap">
        <SubMenuNavButtons
          onBack={() => setShowTable(false)}
          onHome={onReturnHome}
        />

        <button
          type="button"
          onClick={handleSave}
          disabled={isSaving}
          className={`inline-flex items-center justify-center gap-2 px-5 min-h-[48px] rounded-xl text-white text-xs sm:text-sm font-semibold active:scale-[0.95] transition-all disabled:opacity-60 cursor-pointer shadow-sm whitespace-nowrap shrink-0 ${
            savedSuccess
              ? 'bg-[#059669] hover:bg-emerald-700 ring-4 ring-emerald-500/20'
              : 'bg-[#0284C7] hover:bg-[#0369A1]'
          }`}
        >
          {isSaving ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : savedSuccess ? (
            <CheckCircle2 className="w-4 h-4" />
          ) : (
            <Save className="w-4 h-4" />
          )}
          {isSaving
            ? 'Menyimpan ke Database...'
            : savedSuccess
              ? 'Data Tersimpan ✓'
              : 'Simpan Kunci Jawaban'}
        </button>
      </div>

      {/* Floating Save Confirmation Toast */}
      <AnimatePresence>
        {showSavedToast && (
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            transition={{ duration: 0.2 }}
            className="no-print fixed bottom-20 md:bottom-6 left-4 right-4 sm:left-auto sm:right-6 z-50 bg-[#059669] text-white rounded-2xl px-4 py-3.5 shadow-lg border border-emerald-400/40 flex items-center justify-between gap-3 sm:max-w-md"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <CheckCircle2 className="w-5 h-5 shrink-0 text-white" />
              <div className="text-xs sm:text-sm font-semibold truncate">
                Kunci jawaban berhasil disimpan!
              </div>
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
