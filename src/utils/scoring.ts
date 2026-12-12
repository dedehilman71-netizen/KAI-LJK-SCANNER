import type { AnswerKeyItem, GradedAnswer } from '../types/ljk';

const NON_OPTION_WORDS = new Set([
  'GANDA',
  'KOSONG',
  'BLANK',
  'NONE',
  'NULL',
  'TIDAK',
  'ADA',
  'DIISI',
  'ISI',
  'BELUM',
  'NIHIL',
  'NOL',
  'EMPTY',
  'SKIP',
  'LEWAT',
  'HAPUS',
  'CORET',
  'DAN',
  'ATAU',
  'SALAH',
  'BENAR',
  'JAWABAN',
  'SISWA',
  'PILIH',
  'PILIHAN',
  'OPSI',
  'SEMUA',
]);

export function roundScore(val: number): number {
  return Math.round(val * 100) / 100;
}

export function normalizeQuestionType(raw: string | undefined): string {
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

export function normalizeTextForCompare(raw: string): string {
  return (raw || '')
    .toLowerCase()
    .replace(/[.,;:!?'"()[\]{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseMcmaLetters(raw: string): string[] {
  const upper = (raw || '').toUpperCase().trim();
  if (!upper) return [];

  const tokens = upper.split(/[,;\s/|&+]+/).filter(Boolean);
  const letters = new Set<string>();

  for (const token of tokens) {
    const clean = token.replace(/[^A-Z]/g, '');
    if (!clean) continue;
    if (NON_OPTION_WORDS.has(clean)) continue;

    if (clean.length === 1) {
      letters.add(clean);
    } else if (clean.length <= 6) {
      for (const ch of clean) {
        letters.add(ch);
      }
    }
  }

  return Array.from(letters).sort();
}

export function normalizeMcmaLetters(raw: string): string {
  return parseMcmaLetters(raw).join(',');
}

export function countMcmaKeyOptions(keyRaw: string): number {
  return parseMcmaLetters(keyRaw).length;
}

export function evaluateMcmaQuestion(params: {
  studentRaw: string;
  keyRaw: string;
  pointsPerCorrectKey: number;
}): {
  selectedDisplay: string;
  keyOptions: string[];
  selectedOptions: string[];
  matchedCount: number;
  keyCount: number;
  earnedPoints: number;
  maxPoints: number;
  isCorrect: boolean;
} {
  const pts = Number(params.pointsPerCorrectKey) > 0 ? Number(params.pointsPerCorrectKey) : 1;
  const keyOptions = parseMcmaLetters(params.keyRaw);
  const selectedOptions = parseMcmaLetters(params.studentRaw);
  const selectedDisplay = selectedOptions.join(',');
  const keyCount = keyOptions.length;
  const maxPoints = roundScore(keyCount > 0 ? keyCount * pts : pts);

  if (selectedOptions.length === 0 || keyCount === 0) {
    return {
      selectedDisplay,
      keyOptions,
      selectedOptions,
      matchedCount: 0,
      keyCount,
      earnedPoints: 0,
      maxPoints,
      isCorrect: false,
    };
  }

  const rawMatches = selectedOptions.filter((opt) => keyOptions.includes(opt)).length;
  const excessSelections = Math.max(0, selectedOptions.length - keyCount);
  const matchedCount = Math.max(0, rawMatches - excessSelections);
  const earnedPoints = roundScore(matchedCount * pts);
  const isCorrect = matchedCount === keyCount && selectedOptions.length === keyCount;

  return {
    selectedDisplay,
    keyOptions,
    selectedOptions,
    matchedCount,
    keyCount,
    earnedPoints,
    maxPoints,
    isCorrect,
  };
}

export function gradeAnswerAgainstKey(params: {
  questionType: string;
  selectedRaw: string;
  correctRaw: string;
  points: number;
  explicitCorrect?: boolean;
}): {
  selected: string;
  isCorrect: boolean;
  isBlank: boolean;
  earnedPoints: number;
  maxPoints: number;
  matchedCount?: number;
  keyCount?: number;
} {
  const qType = normalizeQuestionType(params.questionType);
  const selectedTrim = (params.selectedRaw || '').trim();
  const correctTrim = (params.correctRaw || '').trim();
  const pts = Number(params.points) > 0 ? Number(params.points) : 1;

  if (qType === 'PGK / MCMA') {
    const mcma = evaluateMcmaQuestion({
      studentRaw: selectedTrim,
      keyRaw: correctTrim,
      pointsPerCorrectKey: pts,
    });
    const isBlank = mcma.selectedOptions.length === 0;
    const isCorrect =
      params.explicitCorrect !== undefined ? params.explicitCorrect : mcma.isCorrect;
    return {
      selected: mcma.selectedDisplay,
      isCorrect,
      isBlank,
      earnedPoints: isBlank ? 0 : mcma.earnedPoints,
      maxPoints: mcma.maxPoints,
      matchedCount: mcma.matchedCount,
      keyCount: mcma.keyCount,
    };
  }

  if (!selectedTrim) {
    return {
      selected: '',
      isCorrect: false,
      isBlank: true,
      earnedPoints: 0,
      maxPoints: roundScore(pts),
    };
  }

  let selected = selectedTrim;
  let isCorrect = false;
  let earnedPoints = 0;

  if (qType === 'PG') {
    const up = selectedTrim.toUpperCase();
    selected = up === 'GANDA' ? 'GANDA' : up.replace(/[^A-Z]/g, '').slice(0, 1);
    isCorrect =
      params.explicitCorrect !== undefined
        ? params.explicitCorrect
        : Boolean(correctTrim && selected === correctTrim.toUpperCase());
    earnedPoints = isCorrect ? pts : 0;
  } else if (qType === 'B-S') {
    const up = selectedTrim.toUpperCase();
    selected = up.startsWith('B') ? 'B' : up.startsWith('S') ? 'S' : up.slice(0, 10);
    const keyUp = correctTrim.toUpperCase();
    const keyNorm = keyUp.startsWith('B') ? 'B' : keyUp.startsWith('S') ? 'S' : '';
    isCorrect =
      params.explicitCorrect !== undefined
        ? params.explicitCorrect
        : Boolean(keyNorm && selected === keyNorm);
    earnedPoints = isCorrect ? pts : 0;
  } else if (qType === 'Uraian Singkat') {
    selected = selectedTrim.split(/\s+/).slice(0, 5).join(' ');
    const normSel = normalizeTextForCompare(selected);
    const variants = correctTrim
      .split(/[;|/]/)
      .map((v) => normalizeTextForCompare(v))
      .filter(Boolean);
    isCorrect =
      params.explicitCorrect !== undefined
        ? params.explicitCorrect
        : Boolean(normSel && variants.includes(normSel));
    earnedPoints = isCorrect ? pts : 0;
  } else if (qType === 'Menjodohkan') {
    selected = selectedTrim;
    isCorrect =
      params.explicitCorrect !== undefined
        ? params.explicitCorrect
        : Boolean(correctTrim) &&
          normalizeTextForCompare(selected) === normalizeTextForCompare(correctTrim);
    earnedPoints = isCorrect ? pts : 0;
  } else {
    // Esai
    selected = selectedTrim;
    if (params.explicitCorrect !== undefined) {
      isCorrect = params.explicitCorrect;
      earnedPoints = isCorrect ? pts : 0;
    } else {
      const keyWords = normalizeTextForCompare(correctTrim)
        .split(' ')
        .filter((w) => w.length >= 3);
      const selNorm = normalizeTextForCompare(selected);
      if (keyWords.length > 0 && selNorm) {
        const matched = keyWords.filter((kw) => selNorm.includes(kw)).length;
        const ratio = matched / keyWords.length;
        isCorrect = ratio >= 0.5;
        earnedPoints = isCorrect ? pts : ratio > 0 ? roundScore(pts * ratio) : 0;
      }
    }
  }

  return {
    selected,
    isCorrect,
    isBlank: false,
    earnedPoints: roundScore(earnedPoints),
    maxPoints: roundScore(pts),
  };
}

export function gradeAllAnswers(params: {
  answerKey: AnswerKeyItem[];
  rawAnswers: Array<{ selected: string; explicitCorrect?: boolean }>;
  passingGradePercent: number;
  maxGrade: number;
}): {
  answers: GradedAnswer[];
  correctCount: number;
  wrongCount: number;
  blankCount: number;
  earnedPoints: number;
  maxPoints: number;
  score: number;
  passed: boolean;
  performanceSummary: string;
} {
  const safeMaxGrade =
    Number.isFinite(params.maxGrade) && params.maxGrade > 0
      ? Math.min(10000, params.maxGrade)
      : 100;
  const passingPercent = Math.max(0, Math.min(100, Number(params.passingGradePercent ?? 75)));

  let correctCount = 0;
  let wrongCount = 0;
  let blankCount = 0;
  let earnedPoints = 0;
  let maxPoints = 0;
  const missedNumbers: number[] = [];

  const gradedAnswers: GradedAnswer[] = params.answerKey.map((keyItem, idx) => {
    const num = Math.round(Number(keyItem.number) || idx + 1);
    const qType = normalizeQuestionType(keyItem.type);
    const pts = Number(keyItem.points) > 0 ? Number(keyItem.points) : 1;
    const rawEntry = params.rawAnswers[idx];

    const res = gradeAnswerAgainstKey({
      questionType: qType,
      selectedRaw: rawEntry?.selected || '',
      correctRaw: keyItem.answer || '',
      points: pts,
      explicitCorrect: rawEntry?.explicitCorrect,
    });

    maxPoints += res.maxPoints;
    earnedPoints += res.earnedPoints;

    if (res.isBlank) {
      blankCount += 1;
      missedNumbers.push(num);
    } else if (res.isCorrect) {
      correctCount += 1;
    } else {
      wrongCount += 1;
      missedNumbers.push(num);
    }

    return {
      number: num,
      selected: res.selected,
      correctAnswer: (keyItem.answer || '').trim(),
      isCorrect: res.isCorrect,
      questionType: qType,
      earnedPoints: res.earnedPoints,
      maxPoints: res.maxPoints,
      ...(res.matchedCount !== undefined ? { matchedCount: res.matchedCount } : {}),
      ...(res.keyCount !== undefined ? { keyCount: res.keyCount } : {}),
    };
  });

  const roundedEarned = roundScore(earnedPoints);
  const roundedMax = roundScore(maxPoints);
  const score =
    roundedMax > 0 ? Math.round((roundedEarned / roundedMax) * safeMaxGrade * 10) / 10 : 0;
  const effectivePassingGrade =
    Math.round(((passingPercent / 100) * safeMaxGrade) * 10) / 10;
  const passed = score >= effectivePassingGrade;

  const totalQuestions = gradedAnswers.length;
  let performanceSummary = '';
  if (score >= (90 / 100) * safeMaxGrade) {
    performanceSummary = `Penguasaan materi sangat baik (${correctCount}/${totalQuestions} benar · Skor ${roundedEarned}/${roundedMax}). Siap untuk program pengayaan.`;
  } else if (passed) {
    performanceSummary = `Tuntas KKM (${score}/${safeMaxGrade} · Skor ${roundedEarned}/${roundedMax}). Perlu penguatan ringan pada ${missedNumbers.length} butir soal (No. ${missedNumbers.slice(0, 5).join(', ')}${missedNumbers.length > 5 ? ', ...' : ''}).`;
  } else {
    performanceSummary = `Belum tuntas KKM (${score} < ${effectivePassingGrade} · Skor ${roundedEarned}/${roundedMax}). Disarankan pendampingan remedial, terutama pada soal No. ${missedNumbers.slice(0, 6).join(', ')}${missedNumbers.length > 6 ? ', ...' : ''}.`;
  }

  return {
    answers: gradedAnswers,
    correctCount,
    wrongCount,
    blankCount,
    earnedPoints: roundedEarned,
    maxPoints: roundedMax,
    score,
    passed,
    performanceSummary,
  };
}
