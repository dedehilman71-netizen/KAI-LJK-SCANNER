import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import mammoth from 'mammoth';
import * as XLSX from 'xlsx';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY belum dikonfigurasi pada server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function getErrorStatus(err: unknown): number {
  if (!err || typeof err !== 'object') return 500;
  const rec = err as { status?: number; code?: number; message?: string };
  if (typeof rec.status === 'number') return rec.status;
  if (typeof rec.code === 'number') return rec.code;
  const msg = rec.message || '';
  if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('"code":429')) return 429;
  if (msg.includes('PERMISSION_DENIED') || msg.includes('"code":403')) return 403;
  if (msg.includes('API_KEY_INVALID') || msg.includes('"code":400')) return 400;
  return 500;
}

function formatGeminiErrorResponse(err: unknown, fallbackMessage: string): {
  status: number;
  error: string;
  code?: string;
} {
  const status = getErrorStatus(err);
  const rawMessage = err instanceof Error ? err.message : '';
  if (status === 429) {
    return {
      status: 429,
      code: 'QUOTA_EXCEEDED',
      error:
        'Kuota harian API pemindaian (Free Tier) telah mencapai batas. Silakan tunggu hingga kuota direset atau pilih API key berbayar melalui panel Settings > Secrets untuk kuota lebih tinggi.',
    };
  }
  if (status === 403 || rawMessage.includes('API_KEY_INVALID')) {
    return {
      status: status === 403 ? 403 : 400,
      code: 'API_KEY_ERROR',
      error:
        'API key tidak valid atau tidak memiliki izin. Silakan periksa API key Anda di panel Settings > Secrets.',
    };
  }
  return {
    status: 500,
    error: rawMessage || fallbackMessage,
  };
}

async function generateStructuredJson(
  ai: GoogleGenAI,
  parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }>,
  schema: Record<string, unknown>,
  thinkingLevel: ThinkingLevel = ThinkingLevel.LOW,
  systemInstruction?: string
) {
  try {
    return await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: { parts },
      config: {
        ...(systemInstruction ? { systemInstruction } : {}),
        thinkingConfig: { thinkingLevel },
        responseMimeType: 'application/json',
        responseSchema: schema,
      },
    });
  } catch (err) {
    if (getErrorStatus(err) === 429) {
      return await ai.models.generateContent({
        model: 'gemini-3.5-flash-lite',
        contents: { parts },
        config: {
          ...(systemInstruction ? { systemInstruction } : {}),
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: schema,
        },
      });
    }
    throw err;
  }
}

interface AnswerKeyItemInput {
  number: number;
  type: string;
  answer: string;
  points?: number;
  topic?: string;
  optionsCount?: number;
}

interface LayoutBlockDraft {
  id: string;
  type: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  config?: Record<string, string | number | boolean>;
}

function normalizeQuestionType(raw: string | undefined): string {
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

function roundScore(val: number): number {
  return Math.round(val * 100) / 100;
}

function parseMcmaLetters(raw: string): string[] {
  const upper = (raw || '').toUpperCase().trim();
  if (!upper) return [];
  const tokens = upper.split(/[,;\s/|&+]+/).filter(Boolean);
  const letters = new Set<string>();
  for (const token of tokens) {
    const clean = token.replace(/[^A-Z]/g, '');
    if (!clean || NON_OPTION_WORDS.has(clean)) continue;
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

function normalizeMultiAnswer(raw: string): string {
  return parseMcmaLetters(raw).join(',');
}

function normalizeTextForCompare(raw: string): string {
  return (raw || '')
    .toLowerCase()
    .replace(/[.,;:!?'"()[\]{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildDefaultLayoutBlocks(
  detectedFields: string[],
  totalQuestions: number,
  optionsCount: number
): LayoutBlockDraft[] {
  const blocks: LayoutBlockDraft[] = [
    {
      id: 'blk_header',
      type: 'header',
      label: 'Kop & Judul Lembar Jawaban Komputer',
      x: 24,
      y: 20,
      width: 540,
      height: 64,
    },
  ];

  const normalized = detectedFields.map((f) => f.toLowerCase());
  const addIfMissingOrDetected = (
    id: string,
    type: string,
    label: string,
    x: number,
    y: number,
    width: number,
    height: number,
    alwaysInclude = false
  ) => {
    if (
      alwaysInclude ||
      normalized.length === 0 ||
      normalized.some((f) => f.includes(type.replace('_', ' ')) || f.includes(label.toLowerCase().split(' ')[0]))
    ) {
      blocks.push({ id, type, label, x, y, width, height });
    }
  };

  addIfMissingOrDetected('blk_nama', 'nama_lengkap', 'Nama Lengkap', 24, 96, 330, 56, true);
  addIfMissingOrDetected('blk_peserta', 'nomor_peserta', 'Nomor Peserta Ujian', 368, 96, 196, 132, true);
  addIfMissingOrDetected('blk_kelas', 'kelas', 'Kelas', 24, 162, 160, 52, true);
  addIfMissingOrDetected('blk_mapel', 'mata_pelajaran', 'Mata Pelajaran', 194, 162, 160, 52, true);
  addIfMissingOrDetected('blk_tgl_lahir', 'tanggal_lahir', 'Tanggal Lahir', 24, 224, 160, 52, false);
  addIfMissingOrDetected('blk_tgl_ujian', 'tanggal_ujian', 'Tanggal Ujian', 194, 224, 160, 52, true);

  blocks.push({
    id: 'blk_answers',
    type: 'pilihan_bulatan',
    label: `Pilihan Bulatan A-${String.fromCharCode(64 + Math.min(26, Math.max(2, optionsCount)))} (${totalQuestions} Soal)`,
    x: 24,
    y: 290,
    width: 540,
    height: 360,
    config: {
      totalQuestions,
      optionsCount,
    },
  });

  addIfMissingOrDetected('blk_ttd', 'tanda_tangan', 'Tanda Tangan Peserta', 368, 666, 196, 72, true);
  return blocks;
}

const app = express();
app.use(express.json({ limit: '25mb' }));

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true, timestamp: new Date().toISOString() });
});

app.post('/api/analyze-template', async (req: Request, res: Response) => {
  try {
    const body = req.body as {
      fileName?: string;
      mimeType?: string;
      base64Data?: string;
      sourceType?: 'upload' | 'scan';
    };

    if (!body || typeof body.base64Data !== 'string' || body.base64Data.length < 8) {
      res.status(400).json({ error: 'Data berkas atau hasil scan template tidak valid.' });
      return;
    }

    const fileName = (body.fileName || 'template').slice(0, 180);
    const mimeType = (body.mimeType || 'image/png').toLowerCase();
    const ext = path.extname(fileName).toLowerCase();
    const cleanBase64 = body.base64Data.includes(',')
      ? body.base64Data.split(',')[1]
      : body.base64Data;

    const buffer = Buffer.from(cleanBase64, 'base64');
    if (buffer.length > 20 * 1024 * 1024) {
      res.status(413).json({ error: 'Ukuran berkas melebihi batas maksimum 20MB.' });
      return;
    }

    const ai = getGeminiClient();

    const templateSchema = {
      type: Type.OBJECT,
      properties: {
        name: { type: Type.STRING, description: 'Nama ujian atau judul template LJK' },
        subject: { type: Type.STRING, description: 'Mata pelajaran jika terdeteksi, atau string kosong' },
        className: { type: Type.STRING, description: 'Kelas jika terdeteksi, atau string kosong' },
        totalQuestions: { type: Type.INTEGER, description: 'Jumlah total soal (1-200)' },
        optionsCount: { type: Type.INTEGER, description: 'Jumlah opsi pilihan jawaban (2-26, misal 4 untuk A-D, 5 untuk A-E)' },
        detectedFields: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'Daftar kolom identitas yang terdeteksi seperti Nama Lengkap, Kelas, Mata Pelajaran, Tanggal Lahir, Tanggal Ujian, Nomor Peserta Ujian, Tanda Tangan',
        },
        questions: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              number: { type: Type.INTEGER },
              type: {
                type: Type.STRING,
                description: 'Pilih persis satu dari: PG, PGK / MCMA, B-S, Menjodohkan, Uraian Singkat, Esai',
              },
              answer: {
                type: Type.STRING,
                description: 'Kunci jawaban jika tertulis di dokumen (A untuk PG, A,C untuk PGK/MCMA, B/S untuk B-S, pasangan untuk Menjodohkan, 1-5 kata untuk Uraian Singkat, atau teks esai)',
              },
              topic: {
                type: Type.STRING,
                description: 'Topik atau kompetensi dasar soal jika tertera',
              },
            },
          },
        },
      },
      required: ['name', 'totalQuestions', 'optionsCount', 'detectedFields', 'questions'],
    };

    let modelParts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> = [];

    const isWord =
      ext === '.docx' ||
      mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
      mimeType === 'application/msword';
    const isExcel =
      ext === '.xlsx' ||
      ext === '.xls' ||
      ext === '.csv' ||
      mimeType.includes('spreadsheet') ||
      mimeType.includes('excel') ||
      mimeType === 'text/csv';
    const isPdf = ext === '.pdf' || mimeType === 'application/pdf';
    const isImage = mimeType.startsWith('image/');

    let sourceFormat: 'image' | 'pdf' | 'word' | 'excel' | 'camera' =
      body.sourceType === 'scan' ? 'camera' : 'image';

    const typeInstruction = `Klasifikasikan tipe tiap soal ke salah satu nilai persis berikut: "PG", "PGK / MCMA", "B-S", "Menjodohkan", "Uraian Singkat" (jawaban 1-5 kata), atau "Esai".`;

    if (isWord) {
      sourceFormat = 'word';
      const extracted = await mammoth.extractRawText({ buffer });
      const docText = (extracted.value || '').trim();
      if (!docText) {
        res.status(400).json({ error: 'Dokumen Word kosong atau tidak mengandung teks yang dapat dibaca.' });
        return;
      }
      modelParts = [
        {
          text:
            `Analisis isi dokumen template LJK / naskah kunci jawaban berikut (nama berkas: ${fileName}). ` +
            `Ekstrak struktur LJK: judul template, mata pelajaran, kelas, jumlah soal (1-200), jumlah opsi pilihan (2-26), ` +
            `field identitas yang ada (Nama Lengkap, Kelas, Mata Pelajaran, Tanggal Lahir, Tanggal Ujian, Nomor Peserta Ujian, Tanda Tangan), ` +
            `dan daftar nomor soal beserta tipe soal & kunci jawaban jika tersedia. ${typeInstruction}\n\nISI DOKUMEN:\n${docText.slice(0, 30000)}`,
        },
      ];
    } else if (isExcel) {
      sourceFormat = 'excel';
      const workbook = XLSX.read(buffer, { type: 'buffer' });
      const sheetsText: string[] = [];
      for (const sheetName of workbook.SheetNames.slice(0, 5)) {
        const sheet = workbook.Sheets[sheetName];
        const csv = XLSX.utils.sheet_to_csv(sheet);
        sheetsText.push(`--- Sheet: ${sheetName} ---\n${csv}`);
      }
      const combined = sheetsText.join('\n\n').trim();
      if (!combined) {
        res.status(400).json({ error: 'Berkas Excel kosong atau tidak memiliki lembar kerja.' });
        return;
      }
      modelParts = [
        {
          text:
            `Analisis data spreadsheet template LJK berikut (nama berkas: ${fileName}). ` +
            `Ekstrak judul, mata pelajaran, kelas, jumlah soal (1-200), jumlah opsi jawaban (2-26), kolom identitas LJK yang disebut, ` +
            `dan daftar nomor soal beserta tipe soal dan kunci jawaban jika terdapat dalam spreadsheet. ${typeInstruction}\n\nISI SPREADSHEET:\n${combined.slice(0, 30000)}`,
        },
      ];
    } else if (isPdf || isImage) {
      sourceFormat = body.sourceType === 'scan' ? 'camera' : isPdf ? 'pdf' : 'image';
      modelParts = [
        {
          inlineData: {
            mimeType: isPdf ? 'application/pdf' : mimeType,
            data: cleanBase64,
          },
        },
        {
          text:
            `Analisis gambar/dokumen Lembar Jawaban Komputer (LJK) acuan ini dengan cermat. ` +
            `Identifikasi nama/judul ujian, mata pelajaran, kelas, seluruh kolom identitas yang tertera (Nama Lengkap, Kelas, Mata Pelajaran, Tanggal Lahir, Tanggal Ujian, Nomor Peserta Ujian, Tanda Tangan), ` +
            `jumlah total nomor soal (antara 1-200), serta jumlah pilihan bulatan (misal 4 untuk A-D, 5 untuk A-E, hingga 26 untuk A-Z). ` +
            `${typeInstruction} Jika kunci jawaban tertera, ekstrak per nomor; jika kosong, isi answer "". Pastikan berurutan 1..totalQuestions.`,
        },
      ];
    } else {
      res.status(400).json({
        error: 'Format berkas tidak didukung. Gunakan Gambar (PNG/JPG/WEBP), PDF, Word (.docx), atau Excel (.xlsx/.xls/.csv).',
      });
      return;
    }

    const response = await generateStructuredJson(ai, modelParts, templateSchema);

    const parsed = JSON.parse((response.text ?? '{}').trim()) as {
      name?: string;
      subject?: string;
      className?: string;
      totalQuestions?: number;
      optionsCount?: number;
      detectedFields?: string[];
      questions?: Array<{ number?: number; type?: string; answer?: string; topic?: string }>;
    };

    const rawCount = Number(parsed.totalQuestions) || parsed.questions?.length || 20;
    const totalQuestions = Math.max(1, Math.min(200, Math.round(rawCount)));
    const optionsCount = Math.max(2, Math.min(26, Math.round(Number(parsed.optionsCount) || 5)));

    const questionMap = new Map<number, { type: string; answer: string; topic: string }>();
    if (Array.isArray(parsed.questions)) {
      for (const q of parsed.questions) {
        const num = Math.round(Number(q.number) || 0);
        if (num >= 1 && num <= totalQuestions) {
          const normType = normalizeQuestionType(q.type);
          let cleanAns = (q.answer || '').trim().slice(0, 300);
          if (normType === 'PG') {
            cleanAns = cleanAns.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 1);
          } else if (normType === 'PGK / MCMA') {
            cleanAns = normalizeMultiAnswer(cleanAns);
          } else if (normType === 'B-S') {
            const up = cleanAns.toUpperCase();
            cleanAns = up.startsWith('S') ? 'S' : up.startsWith('B') ? 'B' : '';
          }
          questionMap.set(num, {
            type: normType,
            answer: cleanAns,
            topic: (q.topic || '').slice(0, 80),
          });
        }
      }
    }

    const answerKey = Array.from({ length: totalQuestions }, (_, idx) => {
      const num = idx + 1;
      const existingQ = questionMap.get(num);
      return {
        number: num,
        type: existingQ?.type || 'PG',
        answer: existingQ?.answer || '',
        points: 1,
        topic: existingQ?.topic || '',
      };
    });

    const detectedFields = Array.isArray(parsed.detectedFields) ? parsed.detectedFields : [];
    const layoutBlocks = buildDefaultLayoutBlocks(detectedFields, totalQuestions, optionsCount);

    res.json({
      name: (parsed.name || fileName.replace(/\.[^/.]+$/, '') || 'Template LJK').slice(0, 120),
      subject: (parsed.subject || '').slice(0, 100),
      className: (parsed.className || '').slice(0, 60),
      sourceFormat,
      totalQuestions,
      optionsCount,
      detectedFields,
      layoutBlocks,
      answerKey,
    });
  } catch (error) {
    const formatted = formatGeminiErrorResponse(error, 'Gagal menganalisis template LJK.');
    console.error(`Error /api/analyze-template (${formatted.status}):`, formatted.error);
    res.status(formatted.status).json({ error: formatted.error, code: formatted.code });
  }
});

app.post('/api/scan-ljk', async (req: Request, res: Response) => {
  try {
    const body = req.body as {
      imageBase64?: string;
      mimeType?: string;
      scanElements?: string[];
      template?: {
        name?: string;
        subject?: string;
        className?: string;
        totalQuestions?: number;
        optionsCount?: number;
        passingGrade?: number;
        maxGrade?: number;
        numberingMode?: string;
        answerKey?: AnswerKeyItemInput[];
      };
    };

    if (!body?.imageBase64 || !body?.template?.answerKey?.length) {
      res.status(400).json({ error: 'Gambar LJK dan kunci jawaban konfigurasi scan wajib tersedia.' });
      return;
    }

    const cleanBase64 = body.imageBase64.includes(',')
      ? body.imageBase64.split(',')[1]
      : body.imageBase64;
    const mimeType = body.mimeType && body.mimeType.startsWith('image/') ? body.mimeType : 'image/jpeg';

    const totalQuestions = Math.max(
      1,
      Math.min(200, Math.round(body.template.totalQuestions || body.template.answerKey.length))
    );
    const optionsCount = Math.max(2, Math.min(26, Math.round(body.template.optionsCount || 5)));
    const maxOptionLetter = String.fromCharCode(64 + optionsCount);
    const passingGrade = Number(body.template.passingGrade ?? 75);
    const rawMaxGrade = Number(body.template.maxGrade ?? 100);
    const maxGrade =
      Number.isFinite(rawMaxGrade) && rawMaxGrade > 0 ? Math.min(10000, rawMaxGrade) : 100;

    const legacyMap: Record<string, string> = {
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

    const rawScanElements =
      Array.isArray(body.scanElements) && body.scanElements.length > 0
        ? body.scanElements
            .map((e) => {
              const t = String(e || '').trim().slice(0, 60);
              return legacyMap[t] || t;
            })
            .filter(Boolean)
            .slice(0, 25)
        : ['Nama Lengkap', 'Kelas', 'Nomor Peserta Ujian', 'Mata Pelajaran', 'Jawaban Peserta'];

    const scanElements = rawScanElements.length > 0
      ? rawScanElements
      : ['Nama Lengkap', 'Kelas', 'Nomor Peserta Ujian', 'Mata Pelajaran', 'Jawaban Peserta'];

    const lowerEls = scanElements.map((e) => e.toLowerCase());
    const hasMatch = (keywords: string[]) =>
      lowerEls.some((el) => keywords.some((kw) => el.includes(kw)));

    const scanName = hasMatch(['nama']);
    const scanClass = hasMatch(['kelas', 'rombel']);
    const scanNumber = hasMatch(['nomor', 'no.', 'peserta', 'nis', 'nisn', 'absen']);
    const scanSubject = hasMatch(['mata pelajaran', 'mapel', 'pelajaran']);
    const scanExamDate = hasMatch(['tanggal ujian', 'tgl ujian']);
    const scanBirthDate = hasMatch(['tanggal lahir', 'tgl lahir']);
    const scanPackage = hasMatch(['kode paket', 'paket']);
    const scanSignature = hasMatch(['tanda tangan', 'ttd', 'paraf']);
    const scanAnswers = hasMatch(['jawaban', 'soal', 'pg', 'isian']) || scanElements.length === 0;

    const standardKeywords = [
      'nama',
      'kelas',
      'rombel',
      'nomor',
      'no.',
      'peserta',
      'nis',
      'nisn',
      'absen',
      'mata pelajaran',
      'mapel',
      'pelajaran',
      'tanggal ujian',
      'tgl ujian',
      'tanggal lahir',
      'tgl lahir',
      'kode paket',
      'paket',
      'tanda tangan',
      'ttd',
      'paraf',
      'jawaban',
    ];
    const customElementLabels = scanElements.filter((el) => {
      const low = el.toLowerCase();
      return !standardKeywords.some((kw) => low.includes(kw));
    });

    const requestedFieldsLabel = [
      scanName ? 'Nama Lengkap' : null,
      scanNumber ? 'Nomor Peserta Ujian' : null,
      scanClass ? 'Kelas' : null,
      scanSubject ? 'Mata Pelajaran' : null,
      scanExamDate ? 'Tanggal Ujian' : null,
      scanBirthDate ? 'Tanggal Lahir' : null,
      scanPackage ? 'Kode Paket Soal' : null,
      scanSignature ? 'Status Tanda Tangan Peserta' : null,
      ...customElementLabels,
    ]
      .filter(Boolean)
      .join(', ');

    const keySlice = body.template.answerKey.slice(0, totalQuestions);
    const hasRepeatingNumbers =
      body.template.numberingMode === 'mengulang' ||
      new Set(keySlice.map((k, idx) => Math.round(Number(k.number) || idx + 1))).size < keySlice.length;

    const questionSpecSummary = keySlice
      .map((q, idx) => {
        const normType = normalizeQuestionType(q.type);
        const qOpts = Math.max(2, Math.min(26, Math.round(q.optionsCount || optionsCount)));
        const optEnd = String.fromCharCode(64 + qOpts);
        const optInfo =
          normType === 'PG' || normType === 'PGK / MCMA' || normType === 'Menjodohkan'
            ? ` opsi A-${optEnd}`
            : normType === 'B-S'
              ? ' opsi B/S'
              : '';
        return `Slot ${idx + 1}=No.${q.number || idx + 1} (${normType}${optInfo})`;
      })
      .join(', ');

    const ai = getGeminiClient();

    const scanSchema = {
      type: Type.OBJECT,
      properties: {
        sheetDetected: {
          type: Type.BOOLEAN,
          description: 'True jika gambar memperlihatkan lembar jawaban/LJK yang terbaca, false jika bukan lembar jawaban atau terlalu buram/kosong.',
        },
        layoutAnalysis: {
          type: Type.STRING,
          description: 'Ringkasan struktur kolom soal dan urutan huruf opsi kiri-ke-kanan pada gambar LJK sebelum membaca jawaban tiap baris.',
        },
        studentName: { type: Type.STRING, description: 'Nama lengkap siswa yang tertulis atau dihitamkan pada LJK' },
        studentNumber: { type: Type.STRING, description: 'Nomor peserta ujian siswa jika ada' },
        className: { type: Type.STRING, description: 'Kelas siswa jika tertera' },
        subject: { type: Type.STRING, description: 'Mata pelajaran jika tertera' },
        examDate: { type: Type.STRING, description: 'Tanggal ujian jika tertera' },
        birthDate: { type: Type.STRING, description: 'Tanggal lahir jika tertera' },
        packageCode: { type: Type.STRING, description: 'Kode paket soal jika tertera (misal A, B, C, D)' },
        hasSignature: { type: Type.BOOLEAN, description: 'True jika tanda tangan peserta terlihat pada lembar LJK' },
        customElements: {
          type: Type.ARRAY,
          description: 'Nilai elemen tambahan yang diminta user jika tertera pada lembar LJK.',
          items: {
            type: Type.OBJECT,
            properties: {
              label: { type: Type.STRING },
              value: { type: Type.STRING },
            },
            required: ['label', 'value'],
          },
        },
        detectedAnswers: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              slotIndex: {
                type: Type.INTEGER,
                description: 'Nomor urut slot soal 1 sampai totalQuestions sesuai urutan daftar acuan.',
              },
              number: {
                type: Type.INTEGER,
                description: 'Nomor soal yang tercetak pada lembar LJK.',
              },
              questionType: {
                type: Type.STRING,
                description: 'Tipe soal (PG, PGK / MCMA, B-S, Menjodohkan, Uraian Singkat, atau Esai).',
              },
              bubblePositionCheck: {
                type: Type.STRING,
                description: 'Verifikasi posisi kiri-ke-kanan tiap bulatan pada baris ini (misal: "1(A) huruf A terlihat kosong, 2(B) paling gelap tertutup penuh, 3(C)-5(E) kosong -> B").',
              },
              selected: {
                type: Type.STRING,
                description: `PG: 1 huruf A-${maxOptionLetter}; PGK/MCMA: semua huruf terpilih dipisah koma misal A,C,D; B-S: B atau S; Menjodohkan: pasangan teks; Uraian Singkat: teks 1-5 kata; Esai: teks jawaban siswa. Kosong "" jika tidak diisi.`,
              },
            },
            required: ['slotIndex', 'number', 'bubblePositionCheck', 'selected'],
          },
        },
      },
      required: ['sheetDetected', 'layoutAnalysis', 'studentName', 'detectedAnswers'],
    };

    const omrSystemInstruction =
      'Anda adalah mesin Optical Mark Recognition (OMR) presisi tinggi. ' +
      'Kesalahan paling fatal pada pembacaan LJK adalah menggeser indeks huruf bulatan (misal bulatan ke-2 B terbaca A). ' +
      'Selalu hitung posisi bulatan secara berurutan dari kiri ke kanan pada setiap baris: posisi ke-1 = A, posisi ke-2 = B, posisi ke-3 = C, posisi ke-4 = D, posisi ke-5 = E. ' +
      'Gunakan dua petunjuk visual sekaligus: (1) indeks horizontal bulatan dari kiri ke kanan, dan (2) huruf tercetak yang MASIH TERLIHAT pada bulatan kosong di sebelahnya (misal jika bulatan ke-1 masih memperlihatkan huruf A terang dan bulatan ke-2 tertutup arsiran gelap, maka jawabannya PASTI B, bukan A). ' +
      'Jangan pernah menganggap nomor soal tercetak atau garis tepi kotak sebagai bulatan A yang dihitamkan.';

    const scanParts = [
      {
        inlineData: {
          mimeType,
          data: cleanBase64,
        },
      },
      {
        text:
          `Lakukan pembacaan OMR presisi tinggi pada gambar LJK ini untuk KAI LJK SCANNER.\n` +
          `Acuan memiliki ${totalQuestions} butir soal (opsi maksimal A s/d ${maxOptionLetter}).\n` +
          (hasRepeatingNumbers
            ? `CATATAN PENOMORAN MENGULANG: Pada LJK ini nomor soal dapat mengulang dari 1 untuk setiap tipe/bagian soal. Cocokkan setiap baris secara ketat dengan Slot dan Tipe Soal berikut:\n[${questionSpecSummary}]\n`
            : `Daftar Slot & Tipe Soal:\n[${questionSpecSummary}]\n`) +
          `Elemen Scan Prioritas: ${scanElements.join(', ')}.\n` +
          `PROSEDUR PEMBACAAN WAJIB:\n` +
          `1. Isi layoutAnalysis terlebih dahulu: identifikasi pembagian kolom nomor soal dan posisi header/kolom opsi A..${maxOptionLetter} dari kiri ke kanan.\n` +
          `2. Periksa tiap baris nomor secara individual tanpa menggeser baris. Pada setiap baris, amati seluruh bulatan dari kiri ke kanan (1=A, 2=B, 3=C, 4=D, 5=E...).\n` +
          `3. Bandingkan kepekatan isi bulatan dan huruf yang masih terlihat: bulatan yang masih menampakkan huruf tercetak dengan latar putih adalah KOSONG; bulatan yang tertutup pensil/tinta/silang/centang (walau tipis) adalah TERISI. Tulis hasil pengecekan posisi tersebut di bubblePositionCheck sebelum menentukan selected.\n` +
          `4. Jika ada bekas hapusan samar di satu bulatan dan arsiran jauh lebih gelap di bulatan lain pada baris yang sama, pilih bulatan yang terisi lebih gelap/jelas.\n` +
          `5. Ekstrak elemen identitas yang diminta: ${requestedFieldsLabel || 'Nama jika tersedia'}.\n` +
          (scanAnswers
            ? `6. Kembalikan seluruh ${totalQuestions} slot berurutan (slotIndex 1..${totalQuestions}) dengan aturan:\n` +
              `   - PG: tepat 1 huruf terisi (A-${maxOptionLetter}). Kembalikan "GANDA" hanya jika 2+ bulatan sama-sama dihitamkan penuh.\n` +
              `   - PGK / MCMA: periksa seluruh opsi pada baris tersebut dan kembalikan semua huruf yang diisi dipisah koma (misal "A,C,D").\n` +
              `   - B-S: kembalikan "B" atau "S".\n` +
              `   - Menjodohkan / Uraian Singkat (1-5 kata) / Esai: transkripsikan tulisan tangan siswa dengan akurat.\n` +
              `   - Jika benar-benar kosong tidak ada tanda sama sekali, kembalikan "".`
            : `6. Fokus utama pada identitas; jika jawaban terlihat tetap sertakan pada detectedAnswers.`),
      },
    ];

    const response = await generateStructuredJson(
      ai,
      scanParts,
      scanSchema,
      ThinkingLevel.HIGH,
      omrSystemInstruction
    );

    const parsed = JSON.parse((response.text ?? '{}').trim()) as {
      sheetDetected?: boolean;
      studentName?: string;
      studentNumber?: string;
      className?: string;
      subject?: string;
      examDate?: string;
      birthDate?: string;
      packageCode?: string;
      hasSignature?: boolean;
      customElements?: Array<{ label?: string; value?: string }>;
      detectedAnswers?: Array<{
        slotIndex?: number;
        number?: number;
        questionType?: string;
        selected?: string;
      }>;
    };

    if (parsed.sheetDetected === false) {
      res.status(422).json({
        sheetDetected: false,
        error: 'Lembar jawaban LJK belum terdeteksi jelas pada frame. Posisikan LJK dengan pencahayaan cukup.',
      });
      return;
    }

    const slotAnswerMap = new Map<number, string>();
    const typedNumAnswerMap = new Map<string, string>();
    const numAnswerMap = new Map<number, string>();

    if (Array.isArray(parsed.detectedAnswers)) {
      parsed.detectedAnswers.forEach((item, arrIdx) => {
        const cleanSel = (item.selected || '').trim().slice(0, 300);
        const slot = Math.round(Number(item.slotIndex) || 0);
        const num = Math.round(Number(item.number) || 0);
        const normType = item.questionType ? normalizeQuestionType(item.questionType) : '';

        if (slot >= 1 && slot <= totalQuestions) {
          slotAnswerMap.set(slot, cleanSel);
        } else if (parsed.detectedAnswers?.length === totalQuestions) {
          slotAnswerMap.set(arrIdx + 1, cleanSel);
        }

        if (num >= 1) {
          if (normType) {
            const key = `${normType}::${num}`;
            if (!typedNumAnswerMap.has(key)) {
              typedNumAnswerMap.set(key, cleanSel);
            }
          }
          if (!numAnswerMap.has(num)) {
            numAnswerMap.set(num, cleanSel);
          }
        }
      });
    }

    let correctCount = 0;
    let wrongCount = 0;
    let blankCount = 0;
    let earnedPoints = 0;
    let maxPoints = 0;
    const missedNumbers: number[] = [];

    const gradedAnswers = keySlice.map((keyItem, idx) => {
      const slot = idx + 1;
      const num = Math.round(Number(keyItem.number) || slot);
      const qType = normalizeQuestionType(keyItem.type);
      const correctAnsRaw = (keyItem.answer || '').trim();
      const rawSelected =
        slotAnswerMap.get(slot) ??
        typedNumAnswerMap.get(`${qType}::${num}`) ??
        (!hasRepeatingNumbers ? numAnswerMap.get(num) : undefined) ??
        '';
      const pts = Number(keyItem.points ?? 1) > 0 ? Number(keyItem.points) : 1;

      let selectedDisplay = rawSelected;
      let isCorrect = false;
      let itemEarned = 0;
      let itemMax = roundScore(pts);
      let mcmaMatchedCount: number | undefined;
      let mcmaKeyCount: number | undefined;

      if (qType === 'PGK / MCMA') {
        const keyOptions = parseMcmaLetters(correctAnsRaw);
        const selectedOptions = parseMcmaLetters(rawSelected);
        selectedDisplay = selectedOptions.join(',');
        const keyCount = keyOptions.length;
        itemMax = roundScore(keyCount > 0 ? keyCount * pts : pts);
        maxPoints += itemMax;
        mcmaKeyCount = keyCount;

        if (selectedOptions.length === 0) {
          mcmaMatchedCount = 0;
          blankCount += 1;
          missedNumbers.push(num);
        } else {
          const rawMatches = selectedOptions.filter((opt) => keyOptions.includes(opt)).length;
          const excessSelections = Math.max(0, selectedOptions.length - keyCount);
          const matchedCount = keyCount > 0 ? Math.max(0, rawMatches - excessSelections) : 0;
          mcmaMatchedCount = matchedCount;
          itemEarned = roundScore(matchedCount * pts);

          earnedPoints += itemEarned;
          isCorrect = Boolean(
            keyCount > 0 &&
              matchedCount === keyCount &&
              selectedOptions.length === keyCount
          );

          if (isCorrect) {
            correctCount += 1;
          } else {
            wrongCount += 1;
            missedNumbers.push(num);
          }
        }
      } else {
        maxPoints += itemMax;

        if (!rawSelected) {
          blankCount += 1;
          missedNumbers.push(num);
        } else if (qType === 'PG') {
          const up = rawSelected.toUpperCase();
          selectedDisplay = up.startsWith('GANDA')
            ? 'GANDA'
            : up.replace(/[^A-Z]/g, '').slice(0, 1);
          isCorrect = Boolean(correctAnsRaw && selectedDisplay === correctAnsRaw.toUpperCase());
          if (isCorrect) {
            correctCount += 1;
            itemEarned = roundScore(pts);
            earnedPoints += itemEarned;
          } else {
            wrongCount += 1;
            missedNumbers.push(num);
          }
        } else if (qType === 'B-S') {
          const up = rawSelected.toUpperCase();
          selectedDisplay = up.startsWith('B') ? 'B' : up.startsWith('S') ? 'S' : up.slice(0, 10);
          const normKey = correctAnsRaw.toUpperCase().startsWith('B')
            ? 'B'
            : correctAnsRaw.toUpperCase().startsWith('S')
              ? 'S'
              : '';
          isCorrect = Boolean(normKey && selectedDisplay === normKey);
          if (isCorrect) {
            correctCount += 1;
            itemEarned = roundScore(pts);
            earnedPoints += itemEarned;
          } else {
            wrongCount += 1;
            missedNumbers.push(num);
          }
        } else if (qType === 'Uraian Singkat') {
          const words = rawSelected.trim().split(/\s+/).slice(0, 5);
          selectedDisplay = words.join(' ');
          const normSel = normalizeTextForCompare(selectedDisplay);
          const acceptedVariants = correctAnsRaw
            .split(/[;|/]/)
            .map((v) => normalizeTextForCompare(v))
            .filter(Boolean);
          isCorrect = Boolean(normSel && acceptedVariants.includes(normSel));
          if (isCorrect) {
            correctCount += 1;
            itemEarned = roundScore(pts);
            earnedPoints += itemEarned;
          } else {
            wrongCount += 1;
            missedNumbers.push(num);
          }
        } else if (qType === 'Menjodohkan') {
          selectedDisplay = rawSelected.trim();
          isCorrect =
            Boolean(correctAnsRaw) &&
            normalizeTextForCompare(selectedDisplay) === normalizeTextForCompare(correctAnsRaw);
          if (isCorrect) {
            correctCount += 1;
            itemEarned = roundScore(pts);
            earnedPoints += itemEarned;
          } else {
            wrongCount += 1;
            missedNumbers.push(num);
          }
        } else {
          // Esai: check keyword overlap against rubric key
          selectedDisplay = rawSelected.trim();
          const keyWords = normalizeTextForCompare(correctAnsRaw)
            .split(' ')
            .filter((w) => w.length >= 3);
          const selNorm = normalizeTextForCompare(selectedDisplay);
          if (keyWords.length > 0 && selNorm) {
            const matched = keyWords.filter((kw) => selNorm.includes(kw)).length;
            const ratio = matched / keyWords.length;
            isCorrect = ratio >= 0.5;
            if (isCorrect) {
              correctCount += 1;
              itemEarned = roundScore(pts);
              earnedPoints += itemEarned;
            } else if (ratio > 0) {
              wrongCount += 1;
              itemEarned = roundScore(pts * ratio);
              earnedPoints += itemEarned;
              missedNumbers.push(num);
            } else {
              wrongCount += 1;
              missedNumbers.push(num);
            }
          } else {
            wrongCount += 1;
            missedNumbers.push(num);
          }
        }
      }

      return {
        number: num,
        selected: selectedDisplay,
        correctAnswer: correctAnsRaw,
        isCorrect,
        questionType: qType,
        earnedPoints: itemEarned,
        maxPoints: itemMax,
        ...(mcmaMatchedCount !== undefined ? { matchedCount: mcmaMatchedCount } : {}),
        ...(mcmaKeyCount !== undefined ? { keyCount: mcmaKeyCount } : {}),
      };
    });

    const score =
      maxPoints > 0 ? Math.round((earnedPoints / maxPoints) * maxGrade * 10) / 10 : 0;
    const effectivePassingGrade = Math.round(((passingGrade / 100) * maxGrade) * 10) / 10;
    const passed = score >= effectivePassingGrade;

    let performanceSummary = '';
    if (score >= (90 / 100) * maxGrade) {
      performanceSummary = `Penguasaan materi sangat baik (${correctCount}/${totalQuestions} benar · Skor ${Math.round(earnedPoints * 10) / 10}/${Math.round(maxPoints * 10) / 10}). Siap untuk program pengayaan.`;
    } else if (passed) {
      performanceSummary = `Tuntas KKM (${score}/${maxGrade}). Perlu penguatan ringan pada ${missedNumbers.length} butir soal (No. ${missedNumbers.slice(0, 5).join(', ')}${missedNumbers.length > 5 ? ', ...' : ''}).`;
    } else {
      performanceSummary = `Belum tuntas KKM (${score} < ${effectivePassingGrade}). Disarankan pendampingan remedial, terutama pada soal No. ${missedNumbers.slice(0, 6).join(', ')}${missedNumbers.length > 6 ? ', ...' : ''}.`;
    }

    const resolvedStudentNum = scanNumber ? (parsed.studentNumber || '').trim().slice(0, 40) : '';
    const resolvedStudentName =
      (scanName ? parsed.studentName : '')?.trim() ||
      (resolvedStudentNum ? `Peserta ${resolvedStudentNum}` : 'Siswa Tanpa Nama');

    const customFields = Array.isArray(parsed.customElements)
      ? parsed.customElements
          .filter((item) => item?.label?.trim() && item?.value?.trim())
          .map((item) => ({
            label: String(item.label).trim().slice(0, 60),
            value: String(item.value).trim().slice(0, 120),
          }))
      : [];

    const extraBadges = [
      scanPackage && parsed.packageCode?.trim() ? `Paket ${parsed.packageCode.trim()}` : null,
      scanSignature
        ? parsed.hasSignature
          ? 'Tanda tangan terverifikasi'
          : 'Tanpa tanda tangan'
        : null,
      ...customFields.map((f) => `${f.label}: ${f.value}`),
    ].filter(Boolean);
    const extraPrefix = extraBadges.length > 0 ? `[${extraBadges.join(' · ')}] ` : '';

    res.json({
      sheetDetected: true,
      studentName: resolvedStudentName.slice(0, 120),
      studentNumber: resolvedStudentNum,
      className: scanClass
        ? (parsed.className || body.template.className || '').trim().slice(0, 60)
        : (body.template.className || '').trim().slice(0, 60),
      subject: scanSubject
        ? (parsed.subject || body.template.subject || '').trim().slice(0, 100)
        : (body.template.subject || '').trim().slice(0, 100),
      examDate: scanExamDate
        ? (parsed.examDate || new Date().toISOString().slice(0, 10)).trim().slice(0, 40)
        : new Date().toISOString().slice(0, 10),
      birthDate: scanBirthDate ? (parsed.birthDate || '').trim().slice(0, 40) : '',
      customFields,
      answers: gradedAnswers,
      correctCount,
      wrongCount,
      blankCount,
      totalQuestions: gradedAnswers.length,
      earnedPoints: roundScore(earnedPoints),
      maxPoints: roundScore(maxPoints),
      maxGrade,
      score,
      passed,
      performanceSummary: `${extraPrefix}${performanceSummary}`.slice(0, 500),
    });
  } catch (error) {
    const formatted = formatGeminiErrorResponse(error, 'Gagal memindai lembar jawaban LJK.');
    console.error(`Error /api/scan-ljk (${formatted.status}):`, formatted.error);
    res.status(formatted.status).json({ error: formatted.error, code: formatted.code });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.get('/@vite/client', async (req: Request, res: Response, next) => {
      try {
        const result = await vite.transformRequest(req.originalUrl || '/@vite/client');
        if (result?.code) {
          const patched = result.code
            .replace(
              'transport.connect(createHMRHandler(handleMessage));',
              '/* HMR WebSocket disabled */'
            )
            .replace(
              'throw new SendBeforeConnectError("send was called before connect");',
              'return;'
            )
            .replace(
              'throw new SendBeforeConnectError("invoke was called before connect");',
              'return void 0;'
            );
          res.type('application/javascript').send(patched);
          return;
        }
      } catch {
        // Fall through to default Vite middleware on unexpected transform error
      }
      next();
    });

    app.get('/dev-sw.js', (_req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.type('application/javascript').send(`
self.addEventListener('install', () => {
  self.skipWaiting();
});
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    try {
      const cacheNames = await caches.keys();
      await Promise.all(cacheNames.map((name) => caches.delete(name)));
    } catch {}
    try {
      await self.registration.unregister();
    } catch {}
    try {
      const clients = await self.clients.matchAll({ type: 'window' });
      clients.forEach((client) => client.navigate(client.url));
    } catch {}
  })());
});
`);
    });

    app.get('/manifest.webmanifest', (_req: Request, res: Response) => {
      res.type('application/manifest+json').send(
        JSON.stringify({
          id: '/',
          name: 'KAI LJK SCANNER',
          short_name: 'KAI LJK',
          description:
            'Alat pindai Lembar Jawaban Komputer yang lengkap dengan penyimpanan perangkat dan mode offline.',
          lang: 'id',
          dir: 'ltr',
          theme_color: '#0284C7',
          background_color: '#F4F6F9',
          display: 'standalone',
          display_override: ['standalone', 'minimal-ui'],
          orientation: 'any',
          prefer_related_applications: false,
          categories: ['education', 'productivity', 'utilities'],
          start_url: '/',
          scope: '/',
          icons: [
            { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        })
      );
    });

    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server KAI LJK SCANNER berjalan di http://0.0.0.0:${PORT}`);
  });
}

startServer();
