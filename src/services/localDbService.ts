import type { AnswerKeyItem, LayoutBlock, LjkTemplate, ScanResult } from '../types/ljk';

const DB_NAME = 'kai_ljk_scanner_db';
const DB_VERSION = 1;
const STORE_TEMPLATES = 'ljkTemplates';
const STORE_SCANS = 'scanResults';

const LS_TEMPLATES_KEY = 'kai_ljk_templates_v1';
const LS_SCANS_KEY = 'kai_ljk_scans_v1';

export const LOCAL_DEVICE_OWNER_ID = 'local_device';

function generateSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function toDateOrNull(value: unknown): Date | null {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value === 'string' || typeof value === 'number') {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  return null;
}

function serializeTemplate(tpl: LjkTemplate): Record<string, unknown> {
  return {
    ...tpl,
    createdAt: tpl.createdAt ? tpl.createdAt.toISOString() : null,
    updatedAt: tpl.updatedAt ? tpl.updatedAt.toISOString() : null,
  };
}

function hydrateTemplate(raw: Record<string, unknown>): LjkTemplate {
  return {
    id: String(raw.id || ''),
    ownerId: String(raw.ownerId || LOCAL_DEVICE_OWNER_ID),
    name: String(raw.name || 'Kunci Jawaban'),
    subject: String(raw.subject || ''),
    className: String(raw.className || ''),
    sourceType: (raw.sourceType as LjkTemplate['sourceType']) || 'builder',
    sourceFormat: (raw.sourceFormat as LjkTemplate['sourceFormat']) || 'custom',
    totalQuestions: Number(raw.totalQuestions) || 20,
    optionsCount: Number(raw.optionsCount) || 5,
    passingGrade: Number(raw.passingGrade ?? 75),
    layoutBlocks: Array.isArray(raw.layoutBlocks) ? (raw.layoutBlocks as LayoutBlock[]) : [],
    answerKey: Array.isArray(raw.answerKey) ? (raw.answerKey as AnswerKeyItem[]) : [],
    status: raw.status === 'draft' ? 'draft' : 'active',
    createdAt: toDateOrNull(raw.createdAt),
    updatedAt: toDateOrNull(raw.updatedAt),
  };
}

function serializeScan(scan: ScanResult): Record<string, unknown> {
  return {
    ...scan,
    createdAt: scan.createdAt ? scan.createdAt.toISOString() : null,
    updatedAt: scan.updatedAt ? scan.updatedAt.toISOString() : null,
  };
}

function hydrateScan(raw: Record<string, unknown>): ScanResult {
  return {
    id: String(raw.id || ''),
    ownerId: String(raw.ownerId || LOCAL_DEVICE_OWNER_ID),
    templateId: String(raw.templateId || ''),
    templateName: String(raw.templateName || 'Template LJK'),
    studentName: String(raw.studentName || 'Siswa Tanpa Nama'),
    studentNumber: String(raw.studentNumber || ''),
    className: String(raw.className || ''),
    subject: String(raw.subject || ''),
    examDate: String(raw.examDate || ''),
    birthDate: String(raw.birthDate || ''),
    ...(Array.isArray(raw.customFields)
      ? {
          customFields: raw.customFields
            .filter(
              (f): f is { label: string; value: string } =>
                Boolean(f && typeof f === 'object' && 'label' in f && 'value' in f)
            )
            .map((f) => ({ label: String(f.label), value: String(f.value) })),
        }
      : {}),
    scanSource: (raw.scanSource as ScanResult['scanSource']) || 'camera_manual',
    answers: Array.isArray(raw.answers) ? (raw.answers as ScanResult['answers']) : [],
    correctCount: Number(raw.correctCount || 0),
    wrongCount: Number(raw.wrongCount || 0),
    blankCount: Number(raw.blankCount || 0),
    totalQuestions: Number(raw.totalQuestions || 1),
    ...(raw.earnedPoints !== undefined ? { earnedPoints: Number(raw.earnedPoints) } : {}),
    ...(raw.maxPoints !== undefined ? { maxPoints: Number(raw.maxPoints) } : {}),
    score: Number(raw.score || 0),
    passed: Boolean(raw.passed),
    performanceSummary: String(raw.performanceSummary || ''),
    createdAt: toDateOrNull(raw.createdAt),
    updatedAt: toDateOrNull(raw.updatedAt),
  };
}

function isIndexedDbAvailable(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_TEMPLATES)) {
        db.createObjectStore(STORE_TEMPLATES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_SCANS)) {
        db.createObjectStore(STORE_SCANS, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Gagal membuka database perangkat.'));
  });
}

async function idbGetAll(storeName: string): Promise<Record<string, unknown>[]> {
  if (!isIndexedDbAvailable()) {
    const lsKey = storeName === STORE_TEMPLATES ? LS_TEMPLATES_KEY : LS_SCANS_KEY;
    try {
      const raw = localStorage.getItem(lsKey);
      return raw ? (JSON.parse(raw) as Record<string, unknown>[]) : [];
    } catch {
      return [];
    }
  }

  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => {
      resolve(Array.isArray(req.result) ? (req.result as Record<string, unknown>[]) : []);
    };
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
  });
}

async function idbPut(storeName: string, record: Record<string, unknown>): Promise<void> {
  if (!isIndexedDbAvailable()) {
    const lsKey = storeName === STORE_TEMPLATES ? LS_TEMPLATES_KEY : LS_SCANS_KEY;
    const all = await idbGetAll(storeName);
    const idx = all.findIndex((r) => r.id === record.id);
    if (idx >= 0) all[idx] = record;
    else all.unshift(record);
    localStorage.setItem(lsKey, JSON.stringify(all));
    return;
  }

  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(record);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

async function idbGetById(
  storeName: string,
  id: string
): Promise<Record<string, unknown> | null> {
  if (!isIndexedDbAvailable()) {
    const all = await idbGetAll(storeName);
    return all.find((r) => r.id === id) || null;
  }

  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).get(id);
    req.onsuccess = () => {
      resolve((req.result as Record<string, unknown> | undefined) || null);
    };
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
  });
}

async function idbDeleteMany(storeName: string, ids: string[]): Promise<void> {
  if (ids.length === 0) return;

  if (!isIndexedDbAvailable()) {
    const lsKey = storeName === STORE_TEMPLATES ? LS_TEMPLATES_KEY : LS_SCANS_KEY;
    const idSet = new Set(ids);
    const all = await idbGetAll(storeName);
    localStorage.setItem(lsKey, JSON.stringify(all.filter((r) => !idSet.has(String(r.id)))));
    return;
  }

  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    for (const id of ids) {
      store.delete(id);
    }
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export function sanitizeTemplatePayload(
  uid: string,
  draft: Omit<LjkTemplate, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
) {
  const totalQuestions = Math.max(1, Math.min(200, Math.round(draft.totalQuestions || 20)));
  const optionsCount = Math.max(2, Math.min(26, Math.round(draft.optionsCount || 5)));
  const passingGrade = Math.max(0, Math.min(100, Number(draft.passingGrade ?? 75)));

  const safeBlocks: LayoutBlock[] = (draft.layoutBlocks || []).slice(0, 60).map((b, idx) => ({
    id: String(b.id || `blk_${idx + 1}`).slice(0, 60),
    type: b.type,
    label: String(b.label || 'Blok').slice(0, 120),
    x: Math.round(Number(b.x) || 0),
    y: Math.round(Number(b.y) || 0),
    width: Math.max(40, Math.round(Number(b.width) || 160)),
    height: Math.max(32, Math.round(Number(b.height) || 48)),
    ...(b.config ? { config: b.config } : {}),
  }));

  const safeAnswerKey: AnswerKeyItem[] = Array.from({ length: totalQuestions }, (_, idx) => {
    const existing = draft.answerKey[idx];
    return {
      number: Math.round(existing?.number || idx + 1),
      type: String(existing?.type || 'PG').slice(0, 40),
      answer: String(existing?.answer || '').trim().slice(0, 300),
      points: Number(existing?.points ?? 1) || 1,
      topic: String(existing?.topic || '').slice(0, 80),
      ...(existing?.optionsCount
        ? { optionsCount: Math.max(2, Math.min(26, Math.round(existing.optionsCount))) }
        : {}),
    };
  });

  return {
    ownerId: uid || LOCAL_DEVICE_OWNER_ID,
    name: String(draft.name || 'Template LJK Baru').trim().slice(0, 120),
    subject: String(draft.subject || '').trim().slice(0, 100),
    className: String(draft.className || '').trim().slice(0, 60),
    sourceType: draft.sourceType,
    sourceFormat: draft.sourceFormat,
    totalQuestions,
    optionsCount,
    passingGrade,
    layoutBlocks: safeBlocks,
    answerKey: safeAnswerKey,
    status: draft.status,
  };
}

export async function listTemplates(): Promise<LjkTemplate[]> {
  const rows = await idbGetAll(STORE_TEMPLATES);
  const items = rows.map(hydrateTemplate);
  return items.sort((a, b) => (b.updatedAt?.getTime() || 0) - (a.updatedAt?.getTime() || 0));
}

export async function getTemplateById(id: string): Promise<LjkTemplate | null> {
  const row = await idbGetById(STORE_TEMPLATES, id);
  return row ? hydrateTemplate(row) : null;
}

export async function saveFullTemplate(tpl: LjkTemplate): Promise<void> {
  await idbPut(STORE_TEMPLATES, serializeTemplate(tpl));
}

export async function createTemplate(
  uid: string,
  draft: Omit<LjkTemplate, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<LjkTemplate> {
  const id = generateSafeId('tpl');
  const sanitized = sanitizeTemplatePayload(uid || LOCAL_DEVICE_OWNER_ID, draft);
  const now = new Date();
  const record: LjkTemplate = {
    id,
    ...sanitized,
    createdAt: now,
    updatedAt: now,
  };
  await idbPut(STORE_TEMPLATES, serializeTemplate(record));
  return record;
}

export async function updateTemplateAnswerKey(
  templateId: string,
  answerKey: AnswerKeyItem[],
  status: 'draft' | 'active' = 'active',
  extra?: {
    layoutBlocks?: LayoutBlock[];
    name?: string;
    subject?: string;
    className?: string;
    passingGrade?: number;
  }
): Promise<void> {
  const existingRaw = await idbGetById(STORE_TEMPLATES, templateId);
  if (!existingRaw) {
    throw new Error('Kunci jawaban tidak ditemukan pada penyimpanan perangkat.');
  }
  const existing = hydrateTemplate(existingRaw);

  const safeAnswerKey = answerKey.slice(0, 200).map((q, idx) => ({
    number: Math.round(q.number || idx + 1),
    type: String(q.type || 'PG').slice(0, 40),
    answer: String(q.answer || '').trim().slice(0, 300),
    points: Number(q.points ?? 1) || 1,
    topic: String(q.topic || '').slice(0, 80),
    ...(q.optionsCount
      ? { optionsCount: Math.max(2, Math.min(26, Math.round(q.optionsCount))) }
      : {}),
  }));
  const maxRowOptions = safeAnswerKey.reduce(
    (max, item) => (item.optionsCount && item.optionsCount > max ? item.optionsCount : max),
    0
  );
  const safeBlocks = extra?.layoutBlocks
    ? extra.layoutBlocks.slice(0, 60).map((b, idx) => ({
        id: String(b.id || `blk_${idx + 1}`).slice(0, 60),
        type: b.type,
        label: String(b.label || 'Blok').slice(0, 120),
        x: Math.round(Number(b.x) || 0),
        y: Math.round(Number(b.y) || 0),
        width: Math.max(40, Math.round(Number(b.width) || 160)),
        height: Math.max(32, Math.round(Number(b.height) || 48)),
        ...(b.config ? { config: b.config } : {}),
      }))
    : existing.layoutBlocks;

  const updated: LjkTemplate = {
    ...existing,
    answerKey: safeAnswerKey,
    totalQuestions: safeAnswerKey.length,
    optionsCount: maxRowOptions >= 2 ? Math.min(26, maxRowOptions) : existing.optionsCount,
    layoutBlocks: safeBlocks,
    ...(extra?.name?.trim() ? { name: extra.name.trim().slice(0, 120) } : {}),
    ...(extra?.subject !== undefined ? { subject: extra.subject.trim().slice(0, 100) } : {}),
    ...(extra?.className !== undefined
      ? { className: extra.className.trim().slice(0, 60) }
      : {}),
    ...(extra?.passingGrade !== undefined
      ? { passingGrade: Math.max(0, Math.min(100, Number(extra.passingGrade))) }
      : {}),
    status,
    updatedAt: new Date(),
  };

  await idbPut(STORE_TEMPLATES, serializeTemplate(updated));
}

export async function updateTemplateLayoutBlocks(
  templateId: string,
  layoutBlocks: LayoutBlock[]
): Promise<void> {
  const existingRaw = await idbGetById(STORE_TEMPLATES, templateId);
  if (!existingRaw) return;
  const existing = hydrateTemplate(existingRaw);

  const safeBlocks = layoutBlocks.slice(0, 60).map((b, idx) => ({
    id: String(b.id || `blk_${idx + 1}`).slice(0, 60),
    type: b.type,
    label: String(b.label || 'Blok').slice(0, 120),
    x: Math.round(Number(b.x) || 0),
    y: Math.round(Number(b.y) || 0),
    width: Math.max(40, Math.round(Number(b.width) || 160)),
    height: Math.max(32, Math.round(Number(b.height) || 48)),
    ...(b.config ? { config: b.config } : {}),
  }));

  const updated: LjkTemplate = {
    ...existing,
    layoutBlocks: safeBlocks,
    updatedAt: new Date(),
  };
  await idbPut(STORE_TEMPLATES, serializeTemplate(updated));
}

export async function listScanResults(): Promise<ScanResult[]> {
  const rows = await idbGetAll(STORE_SCANS);
  const items = rows.map(hydrateScan);
  return items.sort((a, b) => (b.createdAt?.getTime() || 0) - (a.createdAt?.getTime() || 0));
}

export async function getScanById(id: string): Promise<ScanResult | null> {
  const row = await idbGetById(STORE_SCANS, id);
  return row ? hydrateScan(row) : null;
}

export async function saveFullScanResult(scan: ScanResult): Promise<void> {
  await idbPut(STORE_SCANS, serializeScan(scan));
}

export async function createScanResult(
  uid: string,
  payload: Omit<ScanResult, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<ScanResult> {
  const id = generateSafeId('scn');
  const safeAnswers = (payload.answers || []).slice(0, 200).map((a, idx) => ({
    number: Math.round(a.number || idx + 1),
    selected: String(a.selected || '').trim().slice(0, 300),
    correctAnswer: String(a.correctAnswer || '').trim().slice(0, 300),
    isCorrect: Boolean(a.isCorrect),
    questionType: String(a.questionType || 'PG').slice(0, 40),
    ...(a.earnedPoints !== undefined ? { earnedPoints: Number(a.earnedPoints) } : {}),
    ...(a.maxPoints !== undefined ? { maxPoints: Number(a.maxPoints) } : {}),
    ...(a.matchedCount !== undefined ? { matchedCount: Number(a.matchedCount) } : {}),
    ...(a.keyCount !== undefined ? { keyCount: Number(a.keyCount) } : {}),
  }));

  const safeCustomFields = Array.isArray(payload.customFields)
    ? payload.customFields
        .filter((f) => f && f.label?.trim() && f.value?.trim())
        .slice(0, 25)
        .map((f) => ({
          label: String(f.label).trim().slice(0, 60),
          value: String(f.value).trim().slice(0, 120),
        }))
    : [];

  const now = new Date();
  const record: ScanResult = {
    id,
    ownerId: uid || LOCAL_DEVICE_OWNER_ID,
    templateId: String(payload.templateId).slice(0, 128),
    templateName: String(payload.templateName || 'Template LJK').slice(0, 120),
    studentName: String(payload.studentName || 'Siswa Tanpa Nama').trim().slice(0, 120),
    studentNumber: String(payload.studentNumber || '').trim().slice(0, 40),
    className: String(payload.className || '').trim().slice(0, 60),
    subject: String(payload.subject || '').trim().slice(0, 100),
    examDate: String(payload.examDate || '').trim().slice(0, 40),
    birthDate: String(payload.birthDate || '').trim().slice(0, 40),
    ...(safeCustomFields.length > 0 ? { customFields: safeCustomFields } : {}),
    scanSource: payload.scanSource,
    answers: safeAnswers,
    correctCount: Math.max(0, Math.min(200, Math.round(payload.correctCount || 0))),
    wrongCount: Math.max(0, Math.min(200, Math.round(payload.wrongCount || 0))),
    blankCount: Math.max(0, Math.min(200, Math.round(payload.blankCount || 0))),
    totalQuestions: Math.max(
      1,
      Math.min(200, Math.round(payload.totalQuestions || safeAnswers.length || 1))
    ),
    ...(payload.earnedPoints !== undefined ? { earnedPoints: Number(payload.earnedPoints) } : {}),
    ...(payload.maxPoints !== undefined ? { maxPoints: Number(payload.maxPoints) } : {}),
    score: Math.max(0, Math.min(10000, Number(payload.score || 0))),
    passed: Boolean(payload.passed),
    performanceSummary: String(payload.performanceSummary || '').slice(0, 500),
    createdAt: now,
    updatedAt: now,
  };

  await idbPut(STORE_SCANS, serializeScan(record));
  return record;
}

export async function updateScanResult(
  scanId: string,
  updates: Pick<
    ScanResult,
    | 'studentName'
    | 'studentNumber'
    | 'className'
    | 'subject'
    | 'examDate'
    | 'birthDate'
    | 'answers'
    | 'correctCount'
    | 'wrongCount'
    | 'blankCount'
    | 'earnedPoints'
    | 'maxPoints'
    | 'score'
    | 'passed'
    | 'performanceSummary'
  >
): Promise<void> {
  const existingRaw = await idbGetById(STORE_SCANS, scanId);
  if (!existingRaw) {
    throw new Error('Data hasil scan tidak ditemukan di penyimpanan perangkat.');
  }
  const existing = hydrateScan(existingRaw);

  const updated: ScanResult = {
    ...existing,
    studentName: updates.studentName.trim().slice(0, 120) || 'Siswa Tanpa Nama',
    studentNumber: updates.studentNumber.trim().slice(0, 40),
    className: updates.className.trim().slice(0, 60),
    subject: updates.subject.trim().slice(0, 100),
    examDate: updates.examDate.trim().slice(0, 40),
    birthDate: updates.birthDate.trim().slice(0, 40),
    answers: updates.answers.slice(0, 200),
    correctCount: Math.round(updates.correctCount),
    wrongCount: Math.round(updates.wrongCount),
    blankCount: Math.round(updates.blankCount),
    ...(updates.earnedPoints !== undefined ? { earnedPoints: Number(updates.earnedPoints) } : {}),
    ...(updates.maxPoints !== undefined ? { maxPoints: Number(updates.maxPoints) } : {}),
    score: Math.max(0, Math.min(10000, Number(updates.score))),
    passed: Boolean(updates.passed),
    performanceSummary: updates.performanceSummary.slice(0, 500),
    updatedAt: new Date(),
  };

  await idbPut(STORE_SCANS, serializeScan(updated));
}

export async function deleteDataPermanently(
  scanIds: string[],
  templateIds: string[]
): Promise<void> {
  await Promise.all([
    idbDeleteMany(STORE_SCANS, scanIds),
    idbDeleteMany(STORE_TEMPLATES, templateIds),
  ]);
}
