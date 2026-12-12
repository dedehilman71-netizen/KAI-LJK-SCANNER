import type { User } from 'firebase/auth';
import {
  deleteDataPermanently as deleteCloudDataPermanently,
  listScanResults as listCloudScanResults,
  listTemplates as listCloudTemplates,
  upsertScanResultInCloud,
  upsertTemplateInCloud,
} from './firestoreService';
import {
  getTemplateById,
  listScanResults,
  listTemplates,
  saveFullScanResult,
  saveFullTemplate,
} from './localDbService';
import type { LjkTemplate, ScanResult } from '../types/ljk';

const LS_SYNC_QUEUE_KEY = 'kai_ljk_sync_queue_v1';

export interface SyncQueueState {
  pendingTemplateIds: string[];
  pendingScanIds: string[];
  deletedTemplateIds: string[];
  deletedScanIds: string[];
  lastSyncedAt: string | null;
}

const EMPTY_QUEUE: SyncQueueState = {
  pendingTemplateIds: [],
  pendingScanIds: [],
  deletedTemplateIds: [],
  deletedScanIds: [],
  lastSyncedAt: null,
};

type SyncListener = (state: SyncQueueState) => void;
const listeners = new Set<SyncListener>();

function unique(arr: string[]): string[] {
  return Array.from(new Set(arr.filter(Boolean)));
}

export function getSyncQueueState(): SyncQueueState {
  try {
    const raw = localStorage.getItem(LS_SYNC_QUEUE_KEY);
    if (!raw) return { ...EMPTY_QUEUE };
    const parsed = JSON.parse(raw) as Partial<SyncQueueState>;
    return {
      pendingTemplateIds: unique(parsed.pendingTemplateIds || []),
      pendingScanIds: unique(parsed.pendingScanIds || []),
      deletedTemplateIds: unique(parsed.deletedTemplateIds || []),
      deletedScanIds: unique(parsed.deletedScanIds || []),
      lastSyncedAt: typeof parsed.lastSyncedAt === 'string' ? parsed.lastSyncedAt : null,
    };
  } catch {
    return { ...EMPTY_QUEUE };
  }
}

function saveSyncQueueState(next: SyncQueueState): void {
  const clean: SyncQueueState = {
    pendingTemplateIds: unique(next.pendingTemplateIds),
    pendingScanIds: unique(next.pendingScanIds),
    deletedTemplateIds: unique(next.deletedTemplateIds),
    deletedScanIds: unique(next.deletedScanIds),
    lastSyncedAt: next.lastSyncedAt,
  };
  try {
    localStorage.setItem(LS_SYNC_QUEUE_KEY, JSON.stringify(clean));
  } catch {
    // Ignore storage quota errors
  }
  listeners.forEach((cb) => cb(clean));
}

export function subscribeSyncQueue(cb: SyncListener): () => void {
  listeners.add(cb);
  cb(getSyncQueueState());
  return () => {
    listeners.delete(cb);
  };
}

export function getPendingSyncCount(state: SyncQueueState = getSyncQueueState()): number {
  return (
    state.pendingTemplateIds.length +
    state.pendingScanIds.length +
    state.deletedTemplateIds.length +
    state.deletedScanIds.length
  );
}

export function markTemplatePendingSync(templateId: string): void {
  if (!templateId || templateId.startsWith('__')) return;
  const cur = getSyncQueueState();
  saveSyncQueueState({
    ...cur,
    pendingTemplateIds: [...cur.pendingTemplateIds, templateId],
    deletedTemplateIds: cur.deletedTemplateIds.filter((id) => id !== templateId),
  });
}

export function markScanPendingSync(scanId: string): void {
  if (!scanId) return;
  const cur = getSyncQueueState();
  saveSyncQueueState({
    ...cur,
    pendingScanIds: [...cur.pendingScanIds, scanId],
    deletedScanIds: cur.deletedScanIds.filter((id) => id !== scanId),
  });
}

export function markDataPendingDelete(scanIds: string[], templateIds: string[]): void {
  const scanSet = new Set(scanIds);
  const tplSet = new Set(templateIds);
  const cur = getSyncQueueState();
  saveSyncQueueState({
    ...cur,
    pendingScanIds: cur.pendingScanIds.filter((id) => !scanSet.has(id)),
    pendingTemplateIds: cur.pendingTemplateIds.filter((id) => !tplSet.has(id)),
    deletedScanIds: [...cur.deletedScanIds, ...scanIds],
    deletedTemplateIds: [...cur.deletedTemplateIds, ...templateIds],
  });
}

function canSyncWithCloud(user: User | null): user is User {
  if (!user || !user.uid || !user.emailVerified) return false;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return false;
  return true;
}

export async function pushTemplateIfOnline(
  user: User | null,
  template: LjkTemplate
): Promise<boolean> {
  markTemplatePendingSync(template.id);
  if (!canSyncWithCloud(user)) return false;

  try {
    const ownedTemplate: LjkTemplate =
      template.ownerId === user.uid ? template : { ...template, ownerId: user.uid };
    await upsertTemplateInCloud(user.uid, ownedTemplate);
    if (template.ownerId !== user.uid) {
      await saveFullTemplate(ownedTemplate);
    }
    const cur = getSyncQueueState();
    saveSyncQueueState({
      ...cur,
      pendingTemplateIds: cur.pendingTemplateIds.filter((id) => id !== template.id),
      lastSyncedAt: new Date().toISOString(),
    });
    return true;
  } catch {
    return false;
  }
}

export async function pushScanIfOnline(
  user: User | null,
  scan: ScanResult,
  parentTemplate?: LjkTemplate | null
): Promise<boolean> {
  markScanPendingSync(scan.id);
  if (!canSyncWithCloud(user)) return false;

  try {
    const tpl = parentTemplate || (await getTemplateById(scan.templateId));
    if (tpl) {
      await pushTemplateIfOnline(user, tpl);
    }
    const ownedScan: ScanResult =
      scan.ownerId === user.uid ? scan : { ...scan, ownerId: user.uid };
    await upsertScanResultInCloud(user.uid, ownedScan);
    if (scan.ownerId !== user.uid) {
      await saveFullScanResult(ownedScan);
    }
    const cur = getSyncQueueState();
    saveSyncQueueState({
      ...cur,
      pendingScanIds: cur.pendingScanIds.filter((id) => id !== scan.id),
      lastSyncedAt: new Date().toISOString(),
    });
    return true;
  } catch {
    return false;
  }
}

export async function pushDeleteIfOnline(
  user: User | null,
  scanIds: string[],
  templateIds: string[]
): Promise<boolean> {
  markDataPendingDelete(scanIds, templateIds);
  if (!canSyncWithCloud(user)) return false;

  try {
    await deleteCloudDataPermanently(scanIds, templateIds);
    const scanSet = new Set(scanIds);
    const tplSet = new Set(templateIds);
    const cur = getSyncQueueState();
    saveSyncQueueState({
      ...cur,
      deletedScanIds: cur.deletedScanIds.filter((id) => !scanSet.has(id)),
      deletedTemplateIds: cur.deletedTemplateIds.filter((id) => !tplSet.has(id)),
      lastSyncedAt: new Date().toISOString(),
    });
    return true;
  } catch {
    return false;
  }
}

let inflightSync: Promise<{
  pushed: number;
  pulled: number;
  changedLocal: boolean;
  error?: string;
}> | null = null;

export async function syncAllWithCloud(user: User | null): Promise<{
  pushed: number;
  pulled: number;
  changedLocal: boolean;
  error?: string;
}> {
  if (!canSyncWithCloud(user)) {
    return { pushed: 0, pulled: 0, changedLocal: false };
  }
  if (inflightSync) return inflightSync;

  inflightSync = (async () => {
    let pushed = 0;
    let pulled = 0;
    let changedLocal = false;

    try {
      const uid = user.uid;
      let queue = getSyncQueueState();

      // 1. Push pending deletes first
      if (queue.deletedScanIds.length > 0 || queue.deletedTemplateIds.length > 0) {
        await deleteCloudDataPermanently(queue.deletedScanIds, queue.deletedTemplateIds);
        pushed += queue.deletedScanIds.length + queue.deletedTemplateIds.length;
        queue = {
          ...queue,
          deletedScanIds: [],
          deletedTemplateIds: [],
        };
        saveSyncQueueState(queue);
      }

      // 2. Load local & cloud snapshots
      const [localTemplates, localScans, cloudTemplates, cloudScans] = await Promise.all([
        listTemplates(),
        listScanResults(),
        listCloudTemplates(uid),
        listCloudScanResults(uid),
      ]);

      const cloudTplMap = new Map(cloudTemplates.map((t) => [t.id, t]));
      const cloudScanMap = new Map(cloudScans.map((s) => [s.id, s]));
      const localTplMap = new Map(localTemplates.map((t) => [t.id, t]));
      const localScanMap = new Map(localScans.map((s) => [s.id, s]));

      const pendingTplSet = new Set(queue.pendingTemplateIds);
      const pendingScanSet = new Set(queue.pendingScanIds);
      const deletedTplSet = new Set(queue.deletedTemplateIds);
      const deletedScanSet = new Set(queue.deletedScanIds);

      // 3. Push templates first (required before scans for Firestore referential integrity)
      const remainingPendingTpls: string[] = [];
      for (const localTpl of localTemplates) {
        if (deletedTplSet.has(localTpl.id)) continue;
        const cloudTpl = cloudTplMap.get(localTpl.id);
        const localTime = localTpl.updatedAt?.getTime() || localTpl.createdAt?.getTime() || 0;
        const cloudTime = cloudTpl?.updatedAt?.getTime() || cloudTpl?.createdAt?.getTime() || 0;
        const shouldPush =
          pendingTplSet.has(localTpl.id) ||
          !cloudTpl ||
          localTime > cloudTime + 1500;

        if (shouldPush) {
          try {
            const ownedTpl: LjkTemplate =
              localTpl.ownerId === uid ? localTpl : { ...localTpl, ownerId: uid };
            await upsertTemplateInCloud(uid, ownedTpl);
            if (localTpl.ownerId !== uid) {
              await saveFullTemplate(ownedTpl);
              changedLocal = true;
            }
            cloudTplMap.set(localTpl.id, ownedTpl);
            pushed += 1;
          } catch {
            remainingPendingTpls.push(localTpl.id);
          }
        }
      }

      // 4. Push scans
      const remainingPendingScans: string[] = [];
      for (const localScan of localScans) {
        if (deletedScanSet.has(localScan.id)) continue;
        const parentExists =
          localTplMap.has(localScan.templateId) || cloudTplMap.has(localScan.templateId);
        if (!parentExists) continue;

        const cloudScan = cloudScanMap.get(localScan.id);
        const localTime = localScan.updatedAt?.getTime() || localScan.createdAt?.getTime() || 0;
        const cloudTime = cloudScan?.updatedAt?.getTime() || cloudScan?.createdAt?.getTime() || 0;
        const shouldPush =
          pendingScanSet.has(localScan.id) ||
          !cloudScan ||
          localTime > cloudTime + 1500;

        if (shouldPush) {
          try {
            const ownedScan: ScanResult =
              localScan.ownerId === uid ? localScan : { ...localScan, ownerId: uid };
            await upsertScanResultInCloud(uid, ownedScan);
            if (localScan.ownerId !== uid) {
              await saveFullScanResult(ownedScan);
              changedLocal = true;
            }
            pushed += 1;
          } catch {
            remainingPendingScans.push(localScan.id);
          }
        }
      }

      // 5. Pull newer cloud templates & scans into device IndexedDB
      const stillPendingTplSet = new Set(remainingPendingTpls);
      for (const cloudTpl of cloudTemplates) {
        if (deletedTplSet.has(cloudTpl.id) || stillPendingTplSet.has(cloudTpl.id)) continue;
        const localTpl = localTplMap.get(cloudTpl.id);
        const localTime = localTpl?.updatedAt?.getTime() || 0;
        const cloudTime = cloudTpl.updatedAt?.getTime() || cloudTpl.createdAt?.getTime() || 0;
        if (!localTpl || cloudTime > localTime + 1500) {
          await saveFullTemplate(cloudTpl);
          pulled += 1;
          changedLocal = true;
        }
      }

      const stillPendingScanSet = new Set(remainingPendingScans);
      for (const cloudScan of cloudScans) {
        if (deletedScanSet.has(cloudScan.id) || stillPendingScanSet.has(cloudScan.id)) continue;
        const localScan = localScanMap.get(cloudScan.id);
        const localTime = localScan?.updatedAt?.getTime() || 0;
        const cloudTime = cloudScan.updatedAt?.getTime() || cloudScan.createdAt?.getTime() || 0;
        if (!localScan || cloudTime > localTime + 1500) {
          await saveFullScanResult(cloudScan);
          pulled += 1;
          changedLocal = true;
        }
      }

      saveSyncQueueState({
        pendingTemplateIds: remainingPendingTpls,
        pendingScanIds: remainingPendingScans,
        deletedTemplateIds: [],
        deletedScanIds: [],
        lastSyncedAt: new Date().toISOString(),
      });

      return { pushed, pulled, changedLocal };
    } catch (err) {
      return {
        pushed,
        pulled,
        changedLocal,
        error: err instanceof Error ? err.message : 'Gagal menyinkronkan data dengan cloud.',
      };
    } finally {
      inflightSync = null;
    }
  })();

  return inflightSync;
}
