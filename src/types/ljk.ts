export type AppView =
  | 'home'
  | 'template_menu'
  | 'scan_elements'
  | 'template_builder'
  | 'template_upload'
  | 'template_scan'
  | 'answer_key'
  | 'scan_ljk'
  | 'analytics_export'
  | 'delete_data';

export type QuestionType =
  | 'PG'
  | 'PGK / MCMA'
  | 'B-S'
  | 'Menjodohkan'
  | 'Uraian Singkat'
  | 'Esai';

export type QuestionNumberingMode = 'berlanjut' | 'mengulang';

export const QUESTION_TYPES: Array<{ value: QuestionType; label: string; hint: string }> = [
  { value: 'PG', label: 'PG (Pilihan Ganda)', hint: '1 jawaban benar (misal: A)' },
  { value: 'PGK / MCMA', label: 'PGK / MCMA', hint: 'Jawaban bisa lebih dari 1 (misal: A,C,D)' },
  { value: 'B-S', label: 'B-S (Benar-Salah)', hint: 'Benar (B) atau Salah (S)' },
  { value: 'Menjodohkan', label: 'Menjodohkan', hint: 'Pasangan kunci (misal: 1-B, 2-A)' },
  { value: 'Uraian Singkat', label: 'Uraian Singkat', hint: 'Jawaban 1 sampai 5 kata' },
  { value: 'Esai', label: 'Esai', hint: 'Uraian bebas / kata kunci rubrik' },
];

export type TemplateSourceType = 'builder' | 'upload' | 'scan';
export type TemplateSourceFormat = 'custom' | 'image' | 'pdf' | 'word' | 'excel' | 'camera';

export type ScanElementKey = string;

const LEGACY_SCAN_ELEMENT_LABELS: Record<string, string> = {
  nama: 'Nama Lengkap',
  kelas: 'Kelas',
  nomor_peserta: 'Nomor Peserta Ujian',
  mata_pelajaran: 'Mata Pelajaran',
  tanggal_ujian: 'Tanggal Ujian',
  tanggal_lahir: 'Tanggal Lahir',
  kode_paket: 'Kode Paket Soal',
  tanda_tangan: 'Tanda Tangan Peserta',
  jawaban_peserta: 'Jawaban Peserta',
};

export const SCAN_ELEMENT_SUGGESTIONS: string[] = [
  'Nama Lengkap',
  'Kelas',
  'Nomor Peserta Ujian',
  'Mata Pelajaran',
  'Tanggal Ujian',
  'Tanggal Lahir',
  'Kode Paket Soal',
  'Tanda Tangan Peserta',
  'Jawaban Peserta',
  'NISN',
  'Ruang Ujian',
];

export const DEFAULT_SCAN_ELEMENTS: ScanElementKey[] = [
  'Nama Lengkap',
  'Kelas',
  'Nomor Peserta Ujian',
  'Mata Pelajaran',
  'Jawaban Peserta',
];

export function formatScanElementLabel(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  return LEGACY_SCAN_ELEMENT_LABELS[trimmed] || trimmed;
}

export function normalizeScanElementList(rawList: unknown): ScanElementKey[] {
  if (!Array.isArray(rawList)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of rawList) {
    const label = formatScanElementLabel(String(item || '')).slice(0, 60);
    if (!label) continue;
    const dedupeKey = label.toLowerCase();
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    result.push(label);
    if (result.length >= 25) break;
  }
  return result;
}

export const SCAN_ELEMENT_OPTIONS: Array<{
  key: ScanElementKey;
  label: string;
  description: string;
}> = [
  { key: 'Nama Lengkap', label: 'Nama Lengkap', description: 'Nama lengkap peserta ujian pada LJK' },
  { key: 'Kelas', label: 'Kelas', description: 'Kelas atau rombongan belajar peserta' },
  {
    key: 'Nomor Peserta Ujian',
    label: 'Nomor Peserta Ujian',
    description: 'Nomor induk / bulatan nomor peserta ujian',
  },
  {
    key: 'Mata Pelajaran',
    label: 'Mata Pelajaran',
    description: 'Nama mata pelajaran yang tertulis pada LJK',
  },
  {
    key: 'Tanggal Ujian',
    label: 'Tanggal Ujian',
    description: 'Tanggal pelaksanaan ujian pada lembar LJK',
  },
  {
    key: 'Tanggal Lahir',
    label: 'Tanggal Lahir',
    description: 'Tanggal lahir peserta (jika tercantum di LJK)',
  },
  {
    key: 'Kode Paket Soal',
    label: 'Kode Paket Soal',
    description: 'Kode paket/versi soal (misal A, B, C, atau D)',
  },
  {
    key: 'Tanda Tangan Peserta',
    label: 'Tanda Tangan Peserta',
    description: 'Verifikasi keberadaan tanda tangan peserta',
  },
  {
    key: 'Jawaban Peserta',
    label: 'Jawaban Peserta',
    description: 'Bulatan atau isian jawaban soal siswa',
  },
];

export type BuilderBlockType =
  | 'header'
  | 'nama_lengkap'
  | 'kelas'
  | 'mata_pelajaran'
  | 'tanggal_lahir'
  | 'tanggal_ujian'
  | 'nomor_peserta'
  | 'pilihan_bulatan'
  | 'tanda_tangan'
  | 'tanda_tangan_pengawas'
  | 'kode_paket'
  | 'catatan';

export interface LayoutBlock {
  id: string;
  type: BuilderBlockType;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  config?: {
    totalQuestions?: number;
    optionsCount?: number;
    digits?: number;
    note?: string;
    maxGrade?: number;
    scanElements?: ScanElementKey[];
    semester?: string;
    year?: string;
    numberingMode?: QuestionNumberingMode;
  };
}

export function buildLjkDisplayName(params: {
  subject?: string;
  className?: string;
  semester?: string;
  year?: string;
  fallback?: string;
}): string {
  const subj = (params.subject || '').trim();
  const clsRaw = (params.className || '').trim();
  const clsClean = clsRaw.replace(/^kelas\s+/i, '').trim();
  const semRaw = (params.semester || '').trim();
  const semClean = semRaw.replace(/^semester\s+/i, '').trim();
  const yr = (params.year || '').trim();

  const parts = [
    subj,
    clsClean ? `Kelas ${clsClean}` : '',
    semClean ? `Semester ${semClean}` : '',
    yr,
  ].filter(Boolean);

  return parts.length > 0 ? parts.join(' - ').slice(0, 120) : (params.fallback || 'Kunci Jawaban Baru').slice(0, 120);
}

export function getTemplateConfigMeta(template?: { layoutBlocks?: LayoutBlock[] } | null): {
  scanElements: ScanElementKey[];
  maxGrade: number;
  semester: string;
  year: string;
  numberingMode: QuestionNumberingMode;
} {
  const metaBlock = template?.layoutBlocks?.find((b) => b.id === 'cfg_scan_meta');
  const normalized = normalizeScanElementList(metaBlock?.config?.scanElements);
  const scanElements = normalized.length > 0 ? normalized : [...DEFAULT_SCAN_ELEMENTS];
  const rawMax = Number(metaBlock?.config?.maxGrade);
  const maxGrade =
    Number.isFinite(rawMax) && rawMax > 0 ? Math.min(10000, rawMax) : 100;
  const rawMode = metaBlock?.config?.numberingMode;
  const numberingMode: QuestionNumberingMode =
    rawMode === 'mengulang' ? 'mengulang' : 'berlanjut';
  return {
    scanElements,
    maxGrade,
    semester: String(metaBlock?.config?.semester || '').trim(),
    year: String(metaBlock?.config?.year || '').trim(),
    numberingMode,
  };
}

export function applyTemplateConfigMeta(
  blocks: LayoutBlock[],
  meta: {
    scanElements?: ScanElementKey[];
    maxGrade?: number;
    semester?: string;
    year?: string;
    numberingMode?: QuestionNumberingMode;
  }
): LayoutBlock[] {
  const existing = blocks.find((b) => b.id === 'cfg_scan_meta');
  const currentMeta = getTemplateConfigMeta({ layoutBlocks: blocks });
  const normalizedInput = meta.scanElements ? normalizeScanElementList(meta.scanElements) : [];
  const nextScanElements =
    normalizedInput.length > 0 ? normalizedInput : currentMeta.scanElements;
  const nextMaxGrade =
    meta.maxGrade && meta.maxGrade > 0
      ? Math.min(10000, Number(meta.maxGrade))
      : currentMeta.maxGrade;
  const nextSemester =
    meta.semester !== undefined ? meta.semester.trim().slice(0, 40) : currentMeta.semester;
  const nextYear =
    meta.year !== undefined ? meta.year.trim().slice(0, 20) : currentMeta.year;
  const nextNumberingMode: QuestionNumberingMode =
    meta.numberingMode === 'mengulang' || meta.numberingMode === 'berlanjut'
      ? meta.numberingMode
      : currentMeta.numberingMode;

  const metaBlock: LayoutBlock = {
    id: 'cfg_scan_meta',
    type: 'catatan',
    label: 'Konfigurasi Scan',
    x: existing?.x ?? 0,
    y: existing?.y ?? 0,
    width: existing?.width ?? 100,
    height: existing?.height ?? 40,
    config: {
      ...(existing?.config || {}),
      scanElements: nextScanElements,
      maxGrade: nextMaxGrade,
      semester: nextSemester,
      year: nextYear,
      numberingMode: nextNumberingMode,
    },
  };

  const others = blocks.filter((b) => b.id !== 'cfg_scan_meta').slice(0, 59);
  return [...others, metaBlock];
}

export interface AnswerKeyItem {
  number: number;
  type: string;
  answer: string;
  points: number;
  topic: string;
  optionsCount?: number;
}

export interface LjkTemplate {
  id: string;
  ownerId: string;
  name: string;
  subject: string;
  className: string;
  sourceType: TemplateSourceType;
  sourceFormat: TemplateSourceFormat;
  totalQuestions: number;
  optionsCount: number;
  passingGrade: number;
  layoutBlocks: LayoutBlock[];
  answerKey: AnswerKeyItem[];
  status: 'draft' | 'active';
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export interface GradedAnswer {
  number: number;
  selected: string;
  correctAnswer: string;
  isCorrect: boolean;
  questionType: string;
  earnedPoints?: number;
  maxPoints?: number;
  matchedCount?: number;
  keyCount?: number;
}

export interface ScanCustomField {
  label: string;
  value: string;
}

export interface ScanResult {
  id: string;
  ownerId: string;
  templateId: string;
  templateName: string;
  studentName: string;
  studentNumber: string;
  className: string;
  subject: string;
  examDate: string;
  birthDate: string;
  customFields?: ScanCustomField[];
  scanSource: 'camera_auto' | 'camera_manual' | 'upload';
  answers: GradedAnswer[];
  correctCount: number;
  wrongCount: number;
  blankCount: number;
  totalQuestions: number;
  earnedPoints?: number;
  maxPoints?: number;
  score: number;
  passed: boolean;
  performanceSummary: string;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export interface ItemAnalysis {
  number: number;
  questionType: string;
  correctAnswer: string;
  correctCount: number;
  wrongCount: number;
  blankCount: number;
  totalAttempts: number;
  difficultyIndex: number;
  difficultyLabel: 'Mudah' | 'Sedang' | 'Sukar';
  discriminationIndex: number;
  discriminationLabel: 'Baik Sekali' | 'Baik' | 'Cukup' | 'Perlu Revisi';
  optionDistribution: Record<string, number>;
  absorptionRate: number;
}

export interface ClassStatistics {
  totalStudents: number;
  averageScore: number;
  highestScore: number;
  lowestScore: number;
  medianScore: number;
  stdDeviation: number;
  passedCount: number;
  failedCount: number;
  classicalAbsorptionRate: number;
  averageCorrectRate: number;
}
