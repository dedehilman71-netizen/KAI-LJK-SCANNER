import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  AnswerKeyItem,
  LayoutBlock,
  LjkTemplate,
  ScanCustomField,
  ScanResult,
} from '../types/ljk';

function generateSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function toDateOrNull(value: unknown): Date | null {
  if (value instanceof Timestamp) return value.toDate();
  if (value instanceof Date) return value;
  return null;
}

function stripUndefinedDeep<T>(val: T): T {
  if (Array.isArray(val)) {
    return val.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (val && typeof val === 'object' && !(val instanceof Date)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return val;
}

function sanitizeLayoutBlocks(blocks: LayoutBlock[] | undefined): LayoutBlock[] {
  return (blocks || []).slice(0, 60).map((b, idx) => {
    const cleanConfig = b.config ? stripUndefinedDeep(b.config) : undefined;
    return {
      id: String(b.id || `blk_${idx + 1}`).slice(0, 60),
      type: b.type,
      label: String(b.label || 'Blok').slice(0, 120),
      x: Math.round(Number(b.x) || 0),
      y: Math.round(Number(b.y) || 0),
      width: Math.max(40, Math.round(Number(b.width) || 160)),
      height: Math.max(32, Math.round(Number(b.height) || 48)),
      ...(cleanConfig && Object.keys(cleanConfig).length > 0 ? { config: cleanConfig } : {}),
    };
  });
}

function sanitizeAnswerKey(
  answerKey: AnswerKeyItem[],
  totalQuestionsInput?: number
): AnswerKeyItem[] {
  const totalQuestions = Math.max(
    1,
    Math.min(200, Math.round(totalQuestionsInput || answerKey.length || 1))
  );
  return Array.from({ length: totalQuestions }, (_, idx) => {
    const existing = answerKey[idx];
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
}

export function sanitizeTemplatePayload(
  uid: string,
  draft: Omit<LjkTemplate, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
) {
  const totalQuestions = Math.max(1, Math.min(200, Math.round(draft.totalQuestions || 20)));
  const optionsCount = Math.max(2, Math.min(26, Math.round(draft.optionsCount || 5)));
  const passingGrade = Math.max(0, Math.min(100, Number(draft.passingGrade ?? 75)));

  const safeBlocks = sanitizeLayoutBlocks(draft.layoutBlocks);
  const safeAnswerKey = sanitizeAnswerKey(draft.answerKey || [], totalQuestions);

  return {
    ownerId: uid,
    name: String(draft.name || 'Template LJK Baru').trim().slice(0, 120) || 'Template LJK Baru',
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

export function sanitizeScanPayload(
  uid: string,
  payload: Omit<ScanResult, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
) {
  const rawAnswers = payload.answers && payload.answers.length > 0
    ? payload.answers
    : [{ number: 1, selected: '', correctAnswer: '', isCorrect: false, questionType: 'PG' }];

  const safeAnswers = rawAnswers.slice(0, 200).map((a, idx) => ({
    number: Math.round(a.number || idx + 1),
    selected: String(a.selected || '').trim().slice(0, 300),
    correctAnswer: String(a.correctAnswer || '').trim().slice(0, 300),
    isCorrect: Boolean(a.isCorrect),
    questionType: String(a.questionType || 'PG').slice(0, 40),
    ...(a.earnedPoints !== undefined ? { earnedPoints: Number(a.earnedPoints) || 0 } : {}),
    ...(a.maxPoints !== undefined ? { maxPoints: Number(a.maxPoints) || 0 } : {}),
    ...(a.matchedCount !== undefined ? { matchedCount: Math.round(Number(a.matchedCount) || 0) } : {}),
    ...(a.keyCount !== undefined ? { keyCount: Math.round(Number(a.keyCount) || 0) } : {}),
  }));

  const safeCustomFields: ScanCustomField[] = Array.isArray(payload.customFields)
    ? payload.customFields
        .filter((f) => f && f.label?.trim())
        .slice(0, 25)
        .map((f) => ({
          label: String(f.label).trim().slice(0, 60),
          value: String(f.value || '').trim().slice(0, 120),
        }))
    : [];

  return {
    ownerId: uid,
    templateId: String(payload.templateId).slice(0, 128),
    templateName: String(payload.templateName || 'Template LJK').trim().slice(0, 120) || 'Template LJK',
    studentName: String(payload.studentName || 'Siswa Tanpa Nama').trim().slice(0, 120) || 'Siswa Tanpa Nama',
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
    ...(payload.earnedPoints !== undefined
      ? { earnedPoints: Math.max(0, Math.min(100000, Number(payload.earnedPoints) || 0)) }
      : {}),
    ...(payload.maxPoints !== undefined
      ? { maxPoints: Math.max(0, Math.min(100000, Number(payload.maxPoints) || 0)) }
      : {}),
    score: Math.max(0, Math.min(10000, Number(payload.score || 0))),
    passed: Boolean(payload.passed),
    performanceSummary: String(payload.performanceSummary || '').slice(0, 500),
  };
}

export async function listTemplates(uid: string): Promise<LjkTemplate[]> {
  const colPath = 'ljkTemplates';
  try {
    const q = query(collection(db, colPath), where('ownerId', '==', uid), limit(50));
    const snap = await getDocs(q);
    const items: LjkTemplate[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: data.ownerId,
        name: data.name,
        subject: data.subject || '',
        className: data.className || '',
        sourceType: data.sourceType,
        sourceFormat: data.sourceFormat,
        totalQuestions: data.totalQuestions,
        optionsCount: data.optionsCount,
        passingGrade: data.passingGrade,
        layoutBlocks: data.layoutBlocks || [],
        answerKey: data.answerKey || [],
        status: data.status || 'active',
        createdAt: toDateOrNull(data.createdAt),
        updatedAt: toDateOrNull(data.updatedAt),
      };
    });
    return items.sort(
      (a, b) => (b.updatedAt?.getTime() || 0) - (a.updatedAt?.getTime() || 0)
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function createTemplate(
  uid: string,
  draft: Omit<LjkTemplate, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<LjkTemplate> {
  const id = generateSafeId('tpl');
  const docPath = `ljkTemplates/${id}`;
  const sanitized = sanitizeTemplatePayload(uid, draft);
  try {
    await setDoc(doc(db, 'ljkTemplates', id), {
      ...sanitized,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      id,
      ...sanitized,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export async function upsertTemplateInCloud(
  uid: string,
  template: LjkTemplate
): Promise<void> {
  const id = String(template.id).slice(0, 128);
  const docPath = `ljkTemplates/${id}`;
  const ref = doc(db, 'ljkTemplates', id);
  const sanitized = sanitizeTemplatePayload(uid, template);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ...sanitized,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        name: sanitized.name,
        subject: sanitized.subject,
        className: sanitized.className,
        totalQuestions: sanitized.totalQuestions,
        optionsCount: sanitized.optionsCount,
        passingGrade: sanitized.passingGrade,
        layoutBlocks: sanitized.layoutBlocks,
        answerKey: sanitized.answerKey,
        status: sanitized.status,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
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
  const docPath = `ljkTemplates/${templateId}`;
  const safeAnswerKey = sanitizeAnswerKey(answerKey, answerKey.length);
  const maxRowOptions = safeAnswerKey.reduce(
    (max, item) => (item.optionsCount && item.optionsCount > max ? item.optionsCount : max),
    0
  );
  const safeBlocks = extra?.layoutBlocks ? sanitizeLayoutBlocks(extra.layoutBlocks) : undefined;
  try {
    await updateDoc(doc(db, 'ljkTemplates', templateId), {
      answerKey: safeAnswerKey,
      totalQuestions: safeAnswerKey.length,
      ...(maxRowOptions >= 2 ? { optionsCount: Math.min(26, maxRowOptions) } : {}),
      ...(safeBlocks ? { layoutBlocks: safeBlocks } : {}),
      ...(extra?.name?.trim() ? { name: extra.name.trim().slice(0, 120) } : {}),
      ...(extra?.subject !== undefined
        ? { subject: extra.subject.trim().slice(0, 100) }
        : {}),
      ...(extra?.className !== undefined
        ? { className: extra.className.trim().slice(0, 60) }
        : {}),
      ...(extra?.passingGrade !== undefined
        ? { passingGrade: Math.max(0, Math.min(100, Number(extra.passingGrade))) }
        : {}),
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

export async function updateTemplateLayoutBlocks(
  templateId: string,
  layoutBlocks: LayoutBlock[]
): Promise<void> {
  const docPath = `ljkTemplates/${templateId}`;
  const safeBlocks = sanitizeLayoutBlocks(layoutBlocks);
  try {
    await updateDoc(doc(db, 'ljkTemplates', templateId), {
      layoutBlocks: safeBlocks,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

export async function listScanResults(uid: string): Promise<ScanResult[]> {
  const colPath = 'scanResults';
  try {
    const q = query(collection(db, colPath), where('ownerId', '==', uid), limit(200));
    const snap = await getDocs(q);
    const items: ScanResult[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: data.ownerId,
        templateId: data.templateId,
        templateName: data.templateName,
        studentName: data.studentName,
        studentNumber: data.studentNumber || '',
        className: data.className || '',
        subject: data.subject || '',
        examDate: data.examDate || '',
        birthDate: data.birthDate || '',
        ...(Array.isArray(data.customFields) && data.customFields.length > 0
          ? { customFields: data.customFields as ScanCustomField[] }
          : {}),
        scanSource: data.scanSource || 'camera_manual',
        answers: data.answers || [],
        correctCount: data.correctCount || 0,
        wrongCount: data.wrongCount || 0,
        blankCount: data.blankCount || 0,
        totalQuestions: data.totalQuestions || 1,
        ...(data.earnedPoints !== undefined ? { earnedPoints: Number(data.earnedPoints) } : {}),
        ...(data.maxPoints !== undefined ? { maxPoints: Number(data.maxPoints) } : {}),
        score: data.score || 0,
        passed: Boolean(data.passed),
        performanceSummary: data.performanceSummary || '',
        createdAt: toDateOrNull(data.createdAt),
        updatedAt: toDateOrNull(data.updatedAt),
      };
    });
    return items.sort(
      (a, b) => (b.createdAt?.getTime() || 0) - (a.createdAt?.getTime() || 0)
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function createScanResult(
  uid: string,
  payload: Omit<ScanResult, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<ScanResult> {
  const id = generateSafeId('scn');
  const docPath = `scanResults/${id}`;
  const sanitized = sanitizeScanPayload(uid, payload);

  try {
    await setDoc(doc(db, 'scanResults', id), {
      ...sanitized,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      id,
      ...sanitized,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export async function upsertScanResultInCloud(
  uid: string,
  scan: ScanResult
): Promise<void> {
  const id = String(scan.id).slice(0, 128);
  const docPath = `scanResults/${id}`;
  const ref = doc(db, 'scanResults', id);
  const sanitized = sanitizeScanPayload(uid, scan);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ...sanitized,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        studentName: sanitized.studentName,
        studentNumber: sanitized.studentNumber,
        className: sanitized.className,
        subject: sanitized.subject,
        examDate: sanitized.examDate,
        birthDate: sanitized.birthDate,
        ...(sanitized.customFields ? { customFields: sanitized.customFields } : {}),
        answers: sanitized.answers,
        correctCount: sanitized.correctCount,
        wrongCount: sanitized.wrongCount,
        blankCount: sanitized.blankCount,
        ...(sanitized.earnedPoints !== undefined ? { earnedPoints: sanitized.earnedPoints } : {}),
        ...(sanitized.maxPoints !== undefined ? { maxPoints: sanitized.maxPoints } : {}),
        score: sanitized.score,
        passed: sanitized.passed,
        performanceSummary: sanitized.performanceSummary,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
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
  const docPath = `scanResults/${scanId}`;
  try {
    await updateDoc(doc(db, 'scanResults', scanId), {
      studentName: updates.studentName.trim().slice(0, 120) || 'Siswa Tanpa Nama',
      studentNumber: updates.studentNumber.trim().slice(0, 40),
      className: updates.className.trim().slice(0, 60),
      subject: updates.subject.trim().slice(0, 100),
      examDate: updates.examDate.trim().slice(0, 40),
      birthDate: updates.birthDate.trim().slice(0, 40),
      answers: stripUndefinedDeep(updates.answers.slice(0, 200)),
      correctCount: Math.round(updates.correctCount),
      wrongCount: Math.round(updates.wrongCount),
      blankCount: Math.round(updates.blankCount),
      ...(updates.earnedPoints !== undefined
        ? { earnedPoints: Math.max(0, Math.min(100000, Number(updates.earnedPoints) || 0)) }
        : {}),
      ...(updates.maxPoints !== undefined
        ? { maxPoints: Math.max(0, Math.min(100000, Number(updates.maxPoints) || 0)) }
        : {}),
      score: Math.max(0, Math.min(10000, Number(updates.score))),
      passed: Boolean(updates.passed),
      performanceSummary: updates.performanceSummary.slice(0, 500),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

export async function deleteDataPermanently(
  scanIds: string[],
  templateIds: string[]
): Promise<void> {
  if (scanIds.length === 0 && templateIds.length === 0) return;
  try {
    const allRefs: Array<{ col: 'scanResults' | 'ljkTemplates'; id: string }> = [
      ...scanIds.map((id) => ({ col: 'scanResults' as const, id })),
      ...templateIds.map((id) => ({ col: 'ljkTemplates' as const, id })),
    ];

    for (let i = 0; i < allRefs.length; i += 400) {
      const batch = writeBatch(db);
      const chunk = allRefs.slice(i, i + 400);
      for (const item of chunk) {
        batch.delete(doc(db, item.col, item.id));
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'scanResults/ljkTemplates');
  }
}
