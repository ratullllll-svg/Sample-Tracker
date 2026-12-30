import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type FieldValue,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  ActivityActionType,
  BrandId,
  CategoryId,
  RecentActivity,
  SampleItem,
  StageProgressEntry,
  StoredActivityLog,
} from '../types/sampling';
import {
  buildEmptyStages,
  DEFAULT_WORKSPACE_ID,
  extractFaCode,
  nowLocalInput,
  sanitizeWorkspaceId,
} from './samplingDomain';

export { DEFAULT_WORKSPACE_ID, sanitizeWorkspaceId };

export interface CloudWorkspaceMeta {
  workspaceId: string;
  name: string;
  ownerId: string;
  seeded: boolean;
  recentActivity: RecentActivity | null;
}

export interface FirestoreSampleCreatePayload {
  workspaceId: string;
  ownerId: string;
  brand: BrandId;
  category: CategoryId;
  pc5: string;
  pc9: string;
  gender: string;
  color: string;
  fabric: string;
  faCode: string;
  sampleType: string;
  season: string;
  size: string;
  qty: number;
  deadline: string;
  merchandiser: string;
  awbNumber: string;
  sortOrder: number;
  stages: Record<string, StageProgressEntry>;
  lastUpdatedBy: string;
  lastUpdatedAt: string;
  createdAt: FieldValue;
  updatedAt: FieldValue;
}

export function sanitizeFirestoreId(raw: string, fallbackPrefix = 'doc'): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 128);
  return cleaned || `${fallbackPrefix}_${Date.now()}`;
}

export function truncateStr(val: unknown, maxLen: number, fallback = ''): string {
  const str = String(val ?? '').trim();
  const resolved = str || fallback;
  return resolved.slice(0, maxLen);
}

export function sanitizeStagesMap(
  brand: BrandId,
  category: CategoryId,
  stages: Record<string, StageProgressEntry> | undefined,
  sampleType?: string,
): Record<string, StageProgressEntry> {
  const base = buildEmptyStages(brand, category, sampleType);
  if (!stages || typeof stages !== 'object') return base;
  const result: Record<string, StageProgressEntry> = {};
  const allowedKeys = Object.keys(base).slice(0, 25);
  for (const key of allowedKeys) {
    const entry = stages[key];
    const clean: StageProgressEntry = {
      checked: Boolean(entry?.checked),
      date: truncateStr(entry?.date, 40, ''),
      updatedBy: truncateStr(entry?.updatedBy, 80, ''),
    };
    if (entry?.outcome === 'approved' || entry?.outcome === 'rejected') {
      clean.outcome = entry.outcome;
    }
    const cleanRemarks = truncateStr(entry?.remarks, 240, '');
    if (cleanRemarks) {
      clean.remarks = cleanRemarks;
    }
    result[key] = clean;
  }
  return result;
}

export function toFirestoreSamplePayload(
  item: SampleItem,
  workspaceId: string,
  ownerId: string,
  sortOrder: number,
  timestampValue: FieldValue = serverTimestamp(),
): FirestoreSampleCreatePayload {
  const safeSort = Math.max(0, Math.min(1000000000, Math.floor(Number(sortOrder) || 0)));
  const safeQty = Math.max(1, Math.min(100000, Math.round(Number(item.qty) || 1)));
  const fabric = truncateStr(item.fabric, 240, '');

  return {
    workspaceId: sanitizeWorkspaceId(workspaceId),
    ownerId: sanitizeFirestoreId(ownerId, 'dekko_team'),
    brand: item.brand,
    category: item.category,
    pc5: truncateStr(item.pc5, 40, 'N/A'),
    pc9: truncateStr(item.pc9, 60, 'N/A'),
    gender: truncateStr(item.gender, 30, 'Men'),
    color: truncateStr(item.color, 120, 'TBD'),
    fabric,
    faCode: truncateStr(item.faCode || extractFaCode(fabric), 40, 'N/A'),
    sampleType: truncateStr(item.sampleType, 80, 'Sample'),
    season: truncateStr(item.season, 40, ''),
    size: truncateStr(item.size, 30, '32X32'),
    qty: safeQty,
    deadline: truncateStr(item.deadline, 40, ''),
    merchandiser: truncateStr(item.merchandiser, 80, ''),
    awbNumber: truncateStr(item.awbNumber, 80, ''),
    sortOrder: safeSort,
    stages: sanitizeStagesMap(item.brand, item.category, item.stages, item.sampleType),
    lastUpdatedBy: truncateStr(item.lastUpdatedBy, 80, 'Team'),
    lastUpdatedAt: truncateStr(item.lastUpdatedAt || nowLocalInput(), 64, ''),
    createdAt: timestampValue,
    updatedAt: timestampValue,
  };
}

export function fromFirestoreSampleDoc(
  docId: string,
  data: Record<string, unknown>,
): SampleItem {
  const brand =
    data.brand === 'orbico' || data.brand === 'liverpool' ? data.brand : 'levis';
  const category =
    data.category === 'proto' ||
    data.category === 'gll_lf_ms' ||
    data.category === 'cs_sms'
      ? data.category
      : 'general';

  const rawStages =
    data.stages && typeof data.stages === 'object'
      ? (data.stages as Record<string, StageProgressEntry>)
      : undefined;

  return {
    id: docId,
    brand,
    category,
    pc5: String(data.pc5 ?? 'N/A'),
    pc9: String(data.pc9 ?? 'N/A'),
    gender: String(data.gender ?? 'Men'),
    color: String(data.color ?? 'TBD'),
    fabric: String(data.fabric ?? ''),
    faCode: String(data.faCode ?? 'N/A'),
    sampleType: String(data.sampleType ?? 'Sample'),
    season: String(data.season ?? ''),
    size: String(data.size ?? '32X32'),
    qty: Number(data.qty) || 1,
    deadline: String(data.deadline ?? ''),
    merchandiser: String(data.merchandiser ?? ''),
    awbNumber: String(data.awbNumber ?? ''),
    stages: sanitizeStagesMap(brand, category, rawStages, String(data.sampleType ?? '')),
    lastUpdatedBy: String(data.lastUpdatedBy ?? 'Team'),
    lastUpdatedAt: String(data.lastUpdatedAt ?? ''),
  };
}

export async function ensureSharedWorkspace(
  requestedWorkspaceId = DEFAULT_WORKSPACE_ID,
  ownerId = 'dekko_team',
): Promise<{ workspaceId: string; shouldSeed: boolean }> {
  const workspaceId = sanitizeWorkspaceId(requestedWorkspaceId);
  const safeOwnerId = sanitizeFirestoreId(ownerId, 'dekko_team');
  const wsPath = `workspaces/${workspaceId}`;
  const wsRef = doc(db, 'workspaces', workspaceId);

  try {
    const wsSnap = await getDoc(wsRef);
    if (!wsSnap.exists()) {
      await setDoc(wsRef, {
        name: 'Dekko Isho Daily Sampling',
        ownerId: safeOwnerId,
        recentActivityText: '',
        recentActivityUser: '',
        recentActivityAt: '',
        seeded: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return { workspaceId, shouldSeed: true };
    }
    const seeded = Boolean(wsSnap.data()?.seeded);
    return { workspaceId, shouldSeed: !seeded };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, wsPath);
  }
}

export function subscribeWorkspaceMeta(
  workspaceId: string,
  onData: (meta: CloudWorkspaceMeta) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  const safeWs = sanitizeWorkspaceId(workspaceId);
  const wsPath = `workspaces/${safeWs}`;
  return onSnapshot(
    doc(db, 'workspaces', safeWs),
    (snap) => {
      if (!snap.exists()) return;
      const d = snap.data();
      const text = String(d.recentActivityText ?? '');
      const user = String(d.recentActivityUser ?? '');
      const time = String(d.recentActivityAt ?? '');
      onData({
        workspaceId: safeWs,
        name: String(d.name ?? 'Dekko Isho Daily Sampling'),
        ownerId: String(d.ownerId ?? 'dekko_team'),
        seeded: Boolean(d.seeded),
        recentActivity: text ? { text, user, time } : null,
      });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, wsPath);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export function subscribeWorkspaceSamples(
  workspaceId: string,
  onSamples: (items: SampleItem[]) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  const safeWs = sanitizeWorkspaceId(workspaceId);
  const colPath = `workspaces/${safeWs}/samples`;
  const q = query(
    collection(db, 'workspaces', safeWs, 'samples'),
    orderBy('sortOrder', 'asc'),
    limit(200),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const next = snapshot.docs.map((d) =>
        fromFirestoreSampleDoc(d.id, d.data() as Record<string, unknown>),
      );
      onSamples(next);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, colPath);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export async function createSampleInCloud(
  workspaceId: string,
  ownerId: string,
  item: SampleItem,
  sortOrder: number,
): Promise<void> {
  const safeWs = sanitizeWorkspaceId(workspaceId);
  const safeId = sanitizeFirestoreId(item.id, 'sample');
  const path = `workspaces/${safeWs}/samples/${safeId}`;
  try {
    await setDoc(
      doc(db, 'workspaces', safeWs, 'samples', safeId),
      toFirestoreSamplePayload(item, safeWs, ownerId, sortOrder),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateSampleProgressInCloud(
  workspaceId: string,
  item: SampleItem,
): Promise<void> {
  const safeWs = sanitizeWorkspaceId(workspaceId);
  const safeId = sanitizeFirestoreId(item.id, 'sample');
  const path = `workspaces/${safeWs}/samples/${safeId}`;
  try {
    await updateDoc(doc(db, 'workspaces', safeWs, 'samples', safeId), {
      awbNumber: truncateStr(item.awbNumber, 80, ''),
      stages: sanitizeStagesMap(item.brand, item.category, item.stages, item.sampleType),
      lastUpdatedBy: truncateStr(item.lastUpdatedBy, 80, 'Team'),
      lastUpdatedAt: truncateStr(item.lastUpdatedAt || nowLocalInput(), 64, ''),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateSampleDetailsInCloud(
  workspaceId: string,
  item: SampleItem,
): Promise<void> {
  const safeWs = sanitizeWorkspaceId(workspaceId);
  const safeId = sanitizeFirestoreId(item.id, 'sample');
  const path = `workspaces/${safeWs}/samples/${safeId}`;
  const fabric = truncateStr(item.fabric, 240, '');
  const safeQty = Math.max(1, Math.min(100000, Math.round(Number(item.qty) || 1)));
  try {
    await updateDoc(doc(db, 'workspaces', safeWs, 'samples', safeId), {
      brand: item.brand,
      category: item.category,
      pc5: truncateStr(item.pc5, 40, 'N/A'),
      pc9: truncateStr(item.pc9, 60, 'N/A'),
      gender: truncateStr(item.gender, 30, 'Men'),
      color: truncateStr(item.color, 120, 'TBD'),
      fabric,
      faCode: truncateStr(item.faCode || extractFaCode(fabric), 40, 'N/A'),
      sampleType: truncateStr(item.sampleType, 80, 'Sample'),
      season: truncateStr(item.season, 40, ''),
      size: truncateStr(item.size, 30, '32X32'),
      qty: safeQty,
      deadline: truncateStr(item.deadline, 40, ''),
      merchandiser: truncateStr(item.merchandiser, 80, ''),
      awbNumber: truncateStr(item.awbNumber, 80, ''),
      stages: sanitizeStagesMap(item.brand, item.category, item.stages, item.sampleType),
      lastUpdatedBy: truncateStr(item.lastUpdatedBy, 80, 'Team'),
      lastUpdatedAt: truncateStr(item.lastUpdatedAt || nowLocalInput(), 64, ''),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function bulkUpdateSamplesProgressInCloud(
  workspaceId: string,
  updatedItems: SampleItem[],
): Promise<void> {
  if (updatedItems.length === 0) return;
  const safeWs = sanitizeWorkspaceId(workspaceId);
  const path = `workspaces/${safeWs}/samples`;
  try {
    const batch = writeBatch(db);
    for (const item of updatedItems.slice(0, 400)) {
      const safeId = sanitizeFirestoreId(item.id, 'sample');
      batch.update(doc(db, 'workspaces', safeWs, 'samples', safeId), {
        stages: sanitizeStagesMap(item.brand, item.category, item.stages, item.sampleType),
        lastUpdatedBy: truncateStr(item.lastUpdatedBy, 80, 'Team'),
        lastUpdatedAt: truncateStr(item.lastUpdatedAt || nowLocalInput(), 64, ''),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function bulkUpdateSamplesAwbInCloud(
  workspaceId: string,
  updatedItems: SampleItem[],
): Promise<void> {
  if (updatedItems.length === 0) return;
  const safeWs = sanitizeWorkspaceId(workspaceId);
  const path = `workspaces/${safeWs}/samples`;
  try {
    for (let i = 0; i < updatedItems.length; i += 400) {
      const batch = writeBatch(db);
      for (const item of updatedItems.slice(i, i + 400)) {
        const safeId = sanitizeFirestoreId(item.id, 'sample');
        batch.update(doc(db, 'workspaces', safeWs, 'samples', safeId), {
          awbNumber: truncateStr(item.awbNumber, 80, ''),
          stages: sanitizeStagesMap(item.brand, item.category, item.stages, item.sampleType),
          lastUpdatedBy: truncateStr(item.lastUpdatedBy, 80, 'Team'),
          lastUpdatedAt: truncateStr(item.lastUpdatedAt || nowLocalInput(), 64, ''),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function bulkUpdateSamplesDetailsInCloud(
  workspaceId: string,
  updatedItems: SampleItem[],
): Promise<void> {
  if (updatedItems.length === 0) return;
  const safeWs = sanitizeWorkspaceId(workspaceId);
  const path = `workspaces/${safeWs}/samples`;
  try {
    for (let i = 0; i < updatedItems.length; i += 400) {
      const batch = writeBatch(db);
      for (const item of updatedItems.slice(i, i + 400)) {
        const safeId = sanitizeFirestoreId(item.id, 'sample');
        const fabric = truncateStr(item.fabric, 240, '');
        const safeQty = Math.max(1, Math.min(100000, Math.round(Number(item.qty) || 1)));
        batch.update(doc(db, 'workspaces', safeWs, 'samples', safeId), {
          brand: item.brand,
          category: item.category,
          gender: truncateStr(item.gender, 30, 'Men'),
          color: truncateStr(item.color, 120, 'TBD'),
          fabric,
          faCode: truncateStr(item.faCode || extractFaCode(fabric), 40, 'N/A'),
          sampleType: truncateStr(item.sampleType, 80, 'Sample'),
          season: truncateStr(item.season, 40, ''),
          size: truncateStr(item.size, 30, '32X32'),
          qty: safeQty,
          deadline: truncateStr(item.deadline, 40, ''),
          merchandiser: truncateStr(item.merchandiser, 80, ''),
          awbNumber: truncateStr(item.awbNumber, 80, ''),
          stages: sanitizeStagesMap(item.brand, item.category, item.stages, item.sampleType),
          lastUpdatedBy: truncateStr(item.lastUpdatedBy, 80, 'Team'),
          lastUpdatedAt: truncateStr(item.lastUpdatedAt || nowLocalInput(), 64, ''),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function batchCreateSamplesInCloud(
  workspaceId: string,
  ownerId: string,
  newItems: SampleItem[],
  startSortOrder: number,
  markSeeded = false,
): Promise<void> {
  if (newItems.length === 0) return;
  const safeWs = sanitizeWorkspaceId(workspaceId);
  const path = `workspaces/${safeWs}/samples`;
  try {
    const batch = writeBatch(db);
    newItems.slice(0, 400).forEach((item, index) => {
      const safeId = sanitizeFirestoreId(item.id, 'sample');
      batch.set(
        doc(db, 'workspaces', safeWs, 'samples', safeId),
        toFirestoreSamplePayload(item, safeWs, ownerId, startSortOrder + index * 10),
      );
    });
    if (markSeeded) {
      batch.update(doc(db, 'workspaces', safeWs), {
        seeded: true,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateSamplesSortOrderInCloud(
  workspaceId: string,
  orderedItems: SampleItem[],
): Promise<void> {
  if (orderedItems.length === 0) return;
  const safeWs = sanitizeWorkspaceId(workspaceId);
  const path = `workspaces/${safeWs}/samples`;
  try {
    const batch = writeBatch(db);
    orderedItems.slice(0, 400).forEach((item, index) => {
      const safeId = sanitizeFirestoreId(item.id, 'sample');
      batch.update(doc(db, 'workspaces', safeWs, 'samples', safeId), {
        sortOrder: (index + 1) * 10,
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteSampleInCloud(
  workspaceId: string,
  sampleId: string,
): Promise<void> {
  const safeWs = sanitizeWorkspaceId(workspaceId);
  const safeId = sanitizeFirestoreId(sampleId, 'sample');
  const path = `workspaces/${safeWs}/samples/${safeId}`;
  try {
    await deleteDoc(doc(db, 'workspaces', safeWs, 'samples', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function updateWorkspaceActivityInCloud(
  workspaceId: string,
  activity: RecentActivity,
): Promise<void> {
  const safeWs = sanitizeWorkspaceId(workspaceId);
  const path = `workspaces/${safeWs}`;
  try {
    await updateDoc(doc(db, 'workspaces', safeWs), {
      recentActivityText: truncateStr(activity.text, 240, ''),
      recentActivityUser: truncateStr(activity.user, 80, ''),
      recentActivityAt: truncateStr(activity.time, 64, ''),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

const ALLOWED_ACTION_TYPES = new Set<ActivityActionType>([
  'stage_done',
  'stage_undo',
  'stage_date',
  'awb',
  'dhl_pdf',
  'bulk_stage',
  'sample_add',
  'sample_edit',
  'sample_delete',
  'excel_import',
  'other',
]);

export async function recordActivityLogInCloud(
  workspaceId: string,
  log: StoredActivityLog,
): Promise<void> {
  const safeWs = sanitizeWorkspaceId(workspaceId);
  const safeId = sanitizeFirestoreId(log.id, 'act');
  const path = `workspaces/${safeWs}/activities/${safeId}`;
  const actionType: ActivityActionType = ALLOWED_ACTION_TYPES.has(log.actionType)
    ? log.actionType
    : 'other';
  const brand: BrandId | '' =
    log.brand === 'levis' || log.brand === 'orbico' || log.brand === 'liverpool'
      ? log.brand
      : '';
  const category: CategoryId | '' =
    log.category === 'general' ||
    log.category === 'proto' ||
    log.category === 'gll_lf_ms' ||
    log.category === 'cs_sms'
      ? log.category
      : '';

  try {
    await setDoc(doc(db, 'workspaces', safeWs, 'activities', safeId), {
      workspaceId: safeWs,
      text: truncateStr(log.text, 240, 'Updated workspace'),
      user: truncateStr(log.user, 80, 'Team'),
      time: truncateStr(log.time || nowLocalInput(), 64, nowLocalInput()),
      actionType,
      brand,
      category,
      pc9: truncateStr(log.pc9 ?? '', 60, ''),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchWorkspaceActivityLogs(
  workspaceId: string,
  maxCount = 500,
): Promise<StoredActivityLog[]> {
  const safeWs = sanitizeWorkspaceId(workspaceId);
  const colPath = `workspaces/${safeWs}/activities`;
  const boundedLimit = Math.max(1, Math.min(1000, Math.floor(maxCount)));
  try {
    const q = query(
      collection(db, 'workspaces', safeWs, 'activities'),
      orderBy('createdAt', 'desc'),
      limit(boundedLimit),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      const rawAction = String(data.actionType ?? 'other') as ActivityActionType;
      const rawBrand = String(data.brand ?? '');
      const rawCategory = String(data.category ?? '');
      return {
        id: d.id,
        text: String(data.text ?? ''),
        user: String(data.user ?? 'Team'),
        time: String(data.time ?? ''),
        actionType: ALLOWED_ACTION_TYPES.has(rawAction) ? rawAction : 'other',
        brand:
          rawBrand === 'levis' || rawBrand === 'orbico' || rawBrand === 'liverpool'
            ? rawBrand
            : '',
        category:
          rawCategory === 'general' ||
          rawCategory === 'proto' ||
          rawCategory === 'gll_lf_ms' ||
          rawCategory === 'cs_sms'
            ? rawCategory
            : '',
        pc9: String(data.pc9 ?? ''),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}
