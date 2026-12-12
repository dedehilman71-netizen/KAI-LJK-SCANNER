import * as XLSX from 'xlsx';
import {
  getTemplateConfigMeta,
  type ClassStatistics,
  type ItemAnalysis,
  type LjkTemplate,
  type ScanResult,
} from '../types/ljk';

export function computeClassStatistics(scans: ScanResult[]): ClassStatistics {
  if (scans.length === 0) {
    return {
      totalStudents: 0,
      averageScore: 0,
      highestScore: 0,
      lowestScore: 0,
      medianScore: 0,
      stdDeviation: 0,
      passedCount: 0,
      failedCount: 0,
      classicalAbsorptionRate: 0,
      averageCorrectRate: 0,
    };
  }

  const scores = scans.map((s) => s.score).sort((a, b) => a - b);
  const n = scores.length;
  const sum = scores.reduce((acc, v) => acc + v, 0);
  const averageScore = Math.round((sum / n) * 10) / 10;
  const highestScore = scores[n - 1];
  const lowestScore = scores[0];
  const medianScore =
    n % 2 === 0
      ? Math.round(((scores[n / 2 - 1] + scores[n / 2]) / 2) * 10) / 10
      : scores[Math.floor(n / 2)];

  const variance =
    scores.reduce((acc, v) => acc + Math.pow(v - averageScore, 2), 0) / n;
  const stdDeviation = Math.round(Math.sqrt(variance) * 10) / 10;

  const passedCount = scans.filter((s) => s.passed).length;
  const failedCount = n - passedCount;
  const classicalAbsorptionRate = Math.round((passedCount / n) * 1000) / 10;

  const avgCorrectRatio =
    scans.reduce(
      (acc, s) => acc + (s.totalQuestions > 0 ? s.correctCount / s.totalQuestions : 0),
      0
    ) / n;
  const averageCorrectRate = Math.round(avgCorrectRatio * 1000) / 10;

  return {
    totalStudents: n,
    averageScore,
    highestScore,
    lowestScore,
    medianScore,
    stdDeviation,
    passedCount,
    failedCount,
    classicalAbsorptionRate,
    averageCorrectRate,
  };
}

export function computeItemAnalysis(
  scans: ScanResult[],
  template?: LjkTemplate | null
): ItemAnalysis[] {
  if (scans.length === 0) return [];

  const maxQuestions =
    template?.totalQuestions ||
    Math.max(...scans.map((s) => s.answers.length), 1);

  const sortedByScore = [...scans].sort((a, b) => b.score - a.score);
  const groupSize = Math.max(1, Math.round(sortedByScore.length * 0.27));
  const upperGroup = sortedByScore.slice(0, groupSize);
  const lowerGroup = sortedByScore.slice(-groupSize);

  const analyses: ItemAnalysis[] = [];

  const resolveScanAnswer = (
    scan: ScanResult,
    slotIdx: number,
    keyInfo: LjkTemplate['answerKey'][number] | undefined,
    fallbackNum: number
  ) => {
    const bySlot = scan.answers[slotIdx];
    if (bySlot) {
      if (!keyInfo || (bySlot.number === keyInfo.number && (!bySlot.questionType || bySlot.questionType === keyInfo.type))) {
        return bySlot;
      }
      if (!scan.answers.some((a) => a.number === keyInfo.number && a.questionType === keyInfo.type)) {
        return bySlot;
      }
    }
    if (keyInfo) {
      const byNumAndType = scan.answers.find(
        (a) => a.number === keyInfo.number && a.questionType === keyInfo.type
      );
      if (byNumAndType) return byNumAndType;
    }
    return scan.answers.find((a) => a.number === fallbackNum);
  };

  for (let i = 0; i < maxQuestions; i++) {
    const keyInfo = template?.answerKey[i];
    const qNum = keyInfo?.number ?? scans[0]?.answers[i]?.number ?? i + 1;

    let correctCount = 0;
    let wrongCount = 0;
    let blankCount = 0;
    let detectedCorrectAnswer = keyInfo?.answer || '';
    let detectedType = keyInfo?.type || scans[0]?.answers[i]?.questionType || 'PG';
    const optionDistribution: Record<string, number> = {};

    for (const scan of scans) {
      const ans = resolveScanAnswer(scan, i, keyInfo, qNum);
      if (!ans) {
        blankCount += 1;
        optionDistribution['Kosong'] = (optionDistribution['Kosong'] || 0) + 1;
        continue;
      }
      if (!detectedCorrectAnswer && ans.correctAnswer) {
        detectedCorrectAnswer = ans.correctAnswer;
      }
      if (ans.questionType) {
        detectedType = ans.questionType;
      }

      if (!ans.selected) {
        blankCount += 1;
        optionDistribution['Kosong'] = (optionDistribution['Kosong'] || 0) + 1;
      } else {
        const distKey =
          ans.selected.length > 24 ? `${ans.selected.slice(0, 24)}…` : ans.selected;
        optionDistribution[distKey] = (optionDistribution[distKey] || 0) + 1;
        if (ans.isCorrect) {
          correctCount += 1;
        } else {
          wrongCount += 1;
        }
      }
    }

    const totalAttempts = scans.length;
    const difficultyIndex = Math.round((correctCount / totalAttempts) * 100) / 100;
    const difficultyLabel: ItemAnalysis['difficultyLabel'] =
      difficultyIndex > 0.7 ? 'Mudah' : difficultyIndex >= 0.3 ? 'Sedang' : 'Sukar';

    let discriminationIndex = 0;
    if (sortedByScore.length >= 2) {
      const upperCorrect = upperGroup.filter(
        (s) => resolveScanAnswer(s, i, keyInfo, qNum)?.isCorrect
      ).length;
      const lowerCorrect = lowerGroup.filter(
        (s) => resolveScanAnswer(s, i, keyInfo, qNum)?.isCorrect
      ).length;
      discriminationIndex =
        Math.round(((upperCorrect - lowerCorrect) / groupSize) * 100) / 100;
    }

    const discriminationLabel: ItemAnalysis['discriminationLabel'] =
      discriminationIndex >= 0.4
        ? 'Baik Sekali'
        : discriminationIndex >= 0.3
          ? 'Baik'
          : discriminationIndex >= 0.2
            ? 'Cukup'
            : 'Perlu Revisi';

    analyses.push({
      number: qNum,
      questionType: detectedType,
      correctAnswer: detectedCorrectAnswer || '-',
      correctCount,
      wrongCount,
      blankCount,
      totalAttempts,
      difficultyIndex,
      difficultyLabel,
      discriminationIndex,
      discriminationLabel,
      optionDistribution,
      absorptionRate: Math.round((correctCount / totalAttempts) * 1000) / 10,
    });
  }

  return analyses;
}

export function getAbsorptionCategory(
  score: number,
  passed: boolean,
  maxGrade = 100
): {
  label: string;
  recommendation: string;
} {
  const safeMax = maxGrade > 0 ? maxGrade : 100;
  const pct = (score / safeMax) * 100;
  if (pct >= 90) {
    return {
      label: 'Daya Serap Sangat Baik',
      recommendation: 'Berikan materi pengayaan dan tantangan tingkat lanjut.',
    };
  }
  if (passed) {
    return {
      label: 'Daya Serap Tuntas',
      recommendation: 'Pertahankan capaian dan latih ketelitian pada butir yang keliru.',
    };
  }
  if (pct >= 60) {
    return {
      label: 'Daya Serap Cukup (Perlu Penguatan)',
      recommendation: 'Berikan latihan terbimbing pada topik dengan tingkat kesalahan tinggi.',
    };
  }
  return {
    label: 'Perlu Bimbingan Remedial',
    recommendation: 'Jadwalkan sesi remedial dan pendampingan konsep dasar.',
  };
}

export function exportResultsToExcel(
  scans: ScanResult[],
  template?: LjkTemplate | null
): string {
  const stats = computeClassStatistics(scans);
  const itemAnalyses = computeItemAnalysis(scans, template);
  const maxGrade = template ? getTemplateConfigMeta(template).maxGrade : 100;
  const workbook = XLSX.utils.book_new();

  // Sheet 1: Rekap Nilai Siswa
  const studentRows = scans.map((s, index) => {
    const absorption = getAbsorptionCategory(s.score, s.passed, maxGrade);
    const computedEarned =
      s.earnedPoints !== undefined
        ? s.earnedPoints
        : s.answers.reduce((acc, a) => acc + (a.earnedPoints ?? (a.isCorrect ? 1 : 0)), 0);
    const computedMax =
      s.maxPoints !== undefined
        ? s.maxPoints
        : s.answers.reduce((acc, a) => acc + (a.maxPoints ?? 1), 0);

    const baseRow: Record<string, string | number> = {
      No: index + 1,
      'Nomor Peserta': s.studentNumber || '-',
      'Nama Lengkap': s.studentName,
      Kelas: s.className || '-',
      'Mata Pelajaran': s.subject || template?.subject || '-',
      'Tanggal Ujian': s.examDate || '-',
      Benar: s.correctCount,
      Salah: s.wrongCount,
      Kosong: s.blankCount,
      'Total Soal': s.totalQuestions,
      'Skor Diperoleh': Math.round(computedEarned * 100) / 100,
      'Skor Maksimal': Math.round(computedMax * 100) / 100,
      'Nilai Akhir': s.score,
      'Status Ketuntasan': s.passed ? 'TUNTAS' : 'BELUM TUNTAS',
      'Kategori Daya Serap': absorption.label,
      'Ringkasan Performa Individu': s.performanceSummary,
    };

    const numFreq = new Map<number, number>();
    for (const ans of s.answers) {
      numFreq.set(ans.number, (numFreq.get(ans.number) || 0) + 1);
    }
    const hasDuplicates = Array.from(numFreq.values()).some((c) => c > 1);

    for (const ans of s.answers) {
      let colName = hasDuplicates
        ? `Q${ans.number} (${ans.questionType || 'Soal'})`
        : `Q${ans.number}`;
      if (Object.prototype.hasOwnProperty.call(baseRow, colName)) {
        let suffix = 2;
        while (Object.prototype.hasOwnProperty.call(baseRow, `${colName} #${suffix}`)) {
          suffix += 1;
        }
        colName = `${colName} #${suffix}`;
      }
      baseRow[colName] = ans.selected || '-';
    }
    return baseRow;
  });

  const wsStudents = XLSX.utils.json_to_sheet(
    studentRows.length > 0
      ? studentRows
      : [{ Info: 'Belum ada data hasil pemindaian LJK.' }]
  );
  wsStudents['!cols'] = [
    { wch: 5 },
    { wch: 16 },
    { wch: 26 },
    { wch: 12 },
    { wch: 18 },
    { wch: 14 },
    { wch: 8 },
    { wch: 8 },
    { wch: 8 },
    { wch: 10 },
    { wch: 14 },
    { wch: 14 },
    { wch: 12 },
    { wch: 16 },
    { wch: 28 },
    { wch: 48 },
  ];
  XLSX.utils.book_append_sheet(workbook, wsStudents, 'Rekap Nilai Siswa');

  // Sheet 2: Analisis Butir Soal
  const itemRows = itemAnalyses.map((item) => {
    const distString = Object.entries(item.optionDistribution)
      .map(([opt, count]) => `${opt}:${count}`)
      .join(' | ');
    return {
      'No. Soal': item.number,
      'Tipe Soal': item.questionType,
      'Kunci Jawaban': item.correctAnswer,
      'Jml Benar': item.correctCount,
      'Jml Salah': item.wrongCount,
      'Jml Kosong': item.blankCount,
      'Daya Serap Soal (%)': item.absorptionRate,
      'Indeks Kesukaran (P)': item.difficultyIndex,
      'Kategori Kesukaran': item.difficultyLabel,
      'Daya Pembeda (D)': item.discriminationIndex,
      'Kualitas Daya Pembeda': item.discriminationLabel,
      'Distribusi Pilihan': distString,
    };
  });

  const wsItems = XLSX.utils.json_to_sheet(
    itemRows.length > 0 ? itemRows : [{ Info: 'Belum ada data analisis butir soal.' }]
  );
  wsItems['!cols'] = [
    { wch: 10 },
    { wch: 16 },
    { wch: 14 },
    { wch: 10 },
    { wch: 10 },
    { wch: 10 },
    { wch: 18 },
    { wch: 18 },
    { wch: 18 },
    { wch: 16 },
    { wch: 20 },
    { wch: 32 },
  ];
  XLSX.utils.book_append_sheet(workbook, wsItems, 'Analisis Butir Soal');

  // Sheet 3: Statistik & Daya Serap Kelas
  const statRows = [
    { Metrik: 'Nama Template Acuan', Nilai: template?.name || 'Semua Template' },
    { Metrik: 'Mata Pelajaran', Nilai: template?.subject || scans[0]?.subject || '-' },
    { Metrik: 'Jumlah Peserta Dipindai', Nilai: stats.totalStudents },
    { Metrik: 'Rata-rata Nilai Kelas', Nilai: stats.averageScore },
    { Metrik: 'Nilai Tertinggi', Nilai: stats.highestScore },
    { Metrik: 'Nilai Terendah', Nilai: stats.lowestScore },
    { Metrik: 'Median Nilai', Nilai: stats.medianScore },
    { Metrik: 'Standar Deviasi', Nilai: stats.stdDeviation },
    { Metrik: 'Jumlah Siswa Tuntas', Nilai: stats.passedCount },
    { Metrik: 'Jumlah Siswa Belum Tuntas', Nilai: stats.failedCount },
    { Metrik: 'Daya Serap Klasikal (%)', Nilai: `${stats.classicalAbsorptionRate}%` },
    { Metrik: 'Rata-rata Ketepatan Jawaban (%)', Nilai: `${stats.averageCorrectRate}%` },
  ];
  const wsStats = XLSX.utils.json_to_sheet(statRows);
  wsStats['!cols'] = [{ wch: 34 }, { wch: 30 }];
  XLSX.utils.book_append_sheet(workbook, wsStats, 'Statistik & Daya Serap');

  // Sheet 4: Ringkasan Performa Individu
  const perfRows = scans.map((s, idx) => {
    const absorption = getAbsorptionCategory(s.score, s.passed, maxGrade);
    const numFreq = new Map<number, number>();
    for (const a of s.answers) {
      numFreq.set(a.number, (numFreq.get(a.number) || 0) + 1);
    }
    const hasDuplicates = Array.from(numFreq.values()).some((c) => c > 1);
    const wrongNumbers = s.answers
      .filter((a) => !a.isCorrect)
      .map((a) => (hasDuplicates ? `${a.number} (${a.questionType})` : String(a.number)))
      .join(', ');
    return {
      No: idx + 1,
      'Nama Siswa': s.studentName,
      Kelas: s.className || '-',
      'Nilai Akhir': s.score,
      'Daya Serap': `${Math.round((s.correctCount / Math.max(1, s.totalQuestions)) * 100)}%`,
      Kategori: absorption.label,
      'Nomor Soal Perlu Perbaikan': wrongNumbers || 'Semua benar',
      'Ringkasan untuk Guru': s.performanceSummary,
      'Rekomendasi Tindak Lanjut': absorption.recommendation,
    };
  });
  const wsPerf = XLSX.utils.json_to_sheet(
    perfRows.length > 0 ? perfRows : [{ Info: 'Belum ada data performa individu.' }]
  );
  wsPerf['!cols'] = [
    { wch: 5 },
    { wch: 24 },
    { wch: 12 },
    { wch: 12 },
    { wch: 12 },
    { wch: 26 },
    { wch: 24 },
    { wch: 46 },
    { wch: 42 },
  ];
  XLSX.utils.book_append_sheet(workbook, wsPerf, 'Performa Individu');

  const safeSlug = (template?.name || 'Hasil_LJK')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .slice(0, 40);
  const dateStamp = new Date().toISOString().slice(0, 10);
  const fileName = `Laporan_LJK_${safeSlug}_${dateStamp}.xlsx`;

  XLSX.writeFile(workbook, fileName);
  return fileName;
}
