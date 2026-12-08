import {
  collection,
  doc,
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
import type { AnswerKeyItem, LayoutBlock, LjkTemplate, ScanResult } from '../types/ljk';

function generateSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function toDateOrNull(value: unknown): Date | null {
  if (value instanceof Timestamp) return value.toDate();
  if (value instanceof Date) return value;
  return null;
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
    ownerId: uid,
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
    : undefined;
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
        scanSource: data.scanSource || 'camera_manual',
        answers: data.answers || [],
        correctCount: data.correctCount || 0,
        wrongCount: data.wrongCount || 0,
        blankCount: data.blankCount || 0,
        totalQuestions: data.totalQuestions || 1,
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
  const safeAnswers = (payload.answers || []).slice(0, 200).map((a, idx) => ({
    number: Math.round(a.number || idx + 1),
    selected: String(a.selected || '').trim().slice(0, 300),
    correctAnswer: String(a.correctAnswer || '').trim().slice(0, 300),
    isCorrect: Boolean(a.isCorrect),
    questionType: String(a.questionType || 'PG').slice(0, 40),
  }));

  const sanitized = {
    ownerId: uid,
    templateId: String(payload.templateId).slice(0, 128),
    templateName: String(payload.templateName || 'Template LJK').slice(0, 120),
    studentName: String(payload.studentName || 'Siswa Tanpa Nama').trim().slice(0, 120),
    studentNumber: String(payload.studentNumber || '').trim().slice(0, 40),
    className: String(payload.className || '').trim().slice(0, 60),
    subject: String(payload.subject || '').trim().slice(0, 100),
    examDate: String(payload.examDate || '').trim().slice(0, 40),
    birthDate: String(payload.birthDate || '').trim().slice(0, 40),
    scanSource: payload.scanSource,
    answers: safeAnswers,
    correctCount: Math.max(0, Math.min(200, Math.round(payload.correctCount || 0))),
    wrongCount: Math.max(0, Math.min(200, Math.round(payload.wrongCount || 0))),
    blankCount: Math.max(0, Math.min(200, Math.round(payload.blankCount || 0))),
    totalQuestions: Math.max(1, Math.min(200, Math.round(payload.totalQuestions || safeAnswers.length || 1))),
    score: Math.max(0, Math.min(10000, Number(payload.score || 0))),
    passed: Boolean(payload.passed),
    performanceSummary: String(payload.performanceSummary || '').slice(0, 500),
  };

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
      answers: updates.answers.slice(0, 200),
      correctCount: Math.round(updates.correctCount),
      wrongCount: Math.round(updates.wrongCount),
      blankCount: Math.round(updates.blankCount),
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
