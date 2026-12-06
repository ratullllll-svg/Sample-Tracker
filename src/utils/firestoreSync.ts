import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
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
  BrandId,
  CategoryId,
  RecentActivity,
  SampleItem,
  StageProgressEntry,
} from '../types/sampling';
import { buildEmptyStages, extractFaCode, nowLocalInput } from './samplingDomain';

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
): Record<string, StageProgressEntry> {
  const base = buildEmptyStages(brand, category);
  if (!stages || typeof stages !== 'object') return base;
  const result: Record<string, StageProgressEntry> = {};
  const allowedKeys = Object.keys(base).slice(0, 20);
  for (const key of allowedKeys) {
    const entry = stages[key];
    result[key] = {
      checked: Boolean(entry?.checked),
      date: truncateStr(entry?.date, 40, ''),
      updatedBy: truncateStr(entry?.updatedBy, 80, ''),
    };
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
    workspaceId: sanitizeFirestoreId(workspaceId, 'ws'),
    ownerId: sanitizeFirestoreId(ownerId, 'user'),
    brand: item.brand,
    category: item.category,
    pc5: truncateStr(item.pc5, 40, 'N/A'),
    pc9: truncateStr(item.pc9, 60, 'N/A'),
    gender: truncateStr(item.gender, 30, 'Men'),
    color: truncateStr(item.color, 120, 'TBD'),
    fabric,
    faCode: truncateStr(item.faCode || extractFaCode(fabric), 40, 'N/A'),
    sampleType: truncateStr(item.sampleType, 80, 'Sample'),
    size: truncateStr(item.size, 30, '32X32'),
    qty: safeQty,
    deadline: truncateStr(item.deadline, 40, ''),
    merchandiser: truncateStr(item.merchandiser, 80, ''),
    awbNumber: truncateStr(item.awbNumber, 80, ''),
    sortOrder: safeSort,
    stages: sanitizeStagesMap(item.brand, item.category, item.stages),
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
    size: String(data.size ?? '32X32'),
    qty: Number(data.qty) || 1,
    deadline: String(data.deadline ?? ''),
    merchandiser: String(data.merchandiser ?? ''),
    awbNumber: String(data.awbNumber ?? ''),
    stages: sanitizeStagesMap(brand, category, rawStages),
    lastUpdatedBy: String(data.lastUpdatedBy ?? 'Team'),
    lastUpdatedAt: String(data.lastUpdatedAt ?? ''),
  };
}

export function defaultWorkspaceIdForUser(uid: string): string {
  return sanitizeFirestoreId(`dekko_${uid}`, 'dekko_ws');
}

export async function ensureUserWorkspace(
  user: User,
  preferredDisplayName?: string,
  requestedWorkspaceId?: string,
): Promise<{ workspaceId: string; isNewWorkspace: boolean }> {
  const uid = sanitizeFirestoreId(user.uid, 'user');
  const displayName = truncateStr(
    preferredDisplayName || user.displayName || user.email?.split('@')[0],
    80,
    'Team Member',
  );
  const fallbackWsId = defaultWorkspaceIdForUser(uid);
  const userDocPath = `users/${uid}`;
  const userRef = doc(db, 'users', uid);

  let workspaceId = requestedWorkspaceId
    ? sanitizeFirestoreId(requestedWorkspaceId, 'dekko_ws')
    : fallbackWsId;

  try {
    const userSnap = await getDoc(userRef);
    if (!userSnap.exists()) {
      await setDoc(userRef, {
        userId: uid,
        displayName,
        defaultWorkspaceId: workspaceId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (!requestedWorkspaceId) {
      const savedWs = userSnap.data()?.defaultWorkspaceId;
      if (typeof savedWs === 'string' && savedWs.trim()) {
        workspaceId = sanitizeFirestoreId(savedWs, 'dekko_ws');
      }
    } else if (userSnap.data()?.defaultWorkspaceId !== workspaceId) {
      await updateDoc(userRef, {
        defaultWorkspaceId: workspaceId,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userDocPath);
  }

  const wsPath = `workspaces/${workspaceId}`;
  const wsRef = doc(db, 'workspaces', workspaceId);
  let isNewWorkspace = false;

  try {
    const wsSnap = await getDoc(wsRef);
    if (!wsSnap.exists()) {
      if (workspaceId === fallbackWsId) {
        await setDoc(wsRef, {
          name: 'Dekko Isho Daily Sampling',
          ownerId: uid,
          recentActivityText: '',
          recentActivityUser: '',
          recentActivityAt: '',
          seeded: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        isNewWorkspace = true;
      } else {
        throw new Error(`Workspace "${workspaceId}" was not found or access is restricted.`);
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, wsPath);
  }

  return { workspaceId, isNewWorkspace };
}

export function subscribeWorkspaceMeta(
  workspaceId: string,
  onData: (meta: CloudWorkspaceMeta) => void,
  onError: (error: Error) => void,
): Unsubscribe {
  const wsPath = `workspaces/${workspaceId}`;
  return onSnapshot(
    doc(db, 'workspaces', workspaceId),
    (snap) => {
      if (!snap.exists()) return;
      const d = snap.data();
      const text = String(d.recentActivityText ?? '');
      const user = String(d.recentActivityUser ?? '');
      const time = String(d.recentActivityAt ?? '');
      onData({
        workspaceId,
        name: String(d.name ?? 'Dekko Isho Daily Sampling'),
        ownerId: String(d.ownerId ?? ''),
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
  const colPath = `workspaces/${workspaceId}/samples`;
  const q = query(
    collection(db, 'workspaces', workspaceId, 'samples'),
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
  const safeId = sanitizeFirestoreId(item.id, 'sample');
  const path = `workspaces/${workspaceId}/samples/${safeId}`;
  try {
    await setDoc(
      doc(db, 'workspaces', workspaceId, 'samples', safeId),
      toFirestoreSamplePayload(item, workspaceId, ownerId, sortOrder),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateSampleProgressInCloud(
  workspaceId: string,
  item: SampleItem,
): Promise<void> {
  const safeId = sanitizeFirestoreId(item.id, 'sample');
  const path = `workspaces/${workspaceId}/samples/${safeId}`;
  try {
    await updateDoc(doc(db, 'workspaces', workspaceId, 'samples', safeId), {
      awbNumber: truncateStr(item.awbNumber, 80, ''),
      stages: sanitizeStagesMap(item.brand, item.category, item.stages),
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
  const path = `workspaces/${workspaceId}/samples`;
  try {
    const batch = writeBatch(db);
    for (const item of updatedItems.slice(0, 400)) {
      const safeId = sanitizeFirestoreId(item.id, 'sample');
      batch.update(doc(db, 'workspaces', workspaceId, 'samples', safeId), {
        stages: sanitizeStagesMap(item.brand, item.category, item.stages),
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

export async function batchCreateSamplesInCloud(
  workspaceId: string,
  ownerId: string,
  newItems: SampleItem[],
  startSortOrder: number,
  markSeeded = false,
): Promise<void> {
  if (newItems.length === 0) return;
  const path = `workspaces/${workspaceId}/samples`;
  try {
    const batch = writeBatch(db);
    newItems.slice(0, 400).forEach((item, index) => {
      const safeId = sanitizeFirestoreId(item.id, 'sample');
      batch.set(
        doc(db, 'workspaces', workspaceId, 'samples', safeId),
        toFirestoreSamplePayload(item, workspaceId, ownerId, startSortOrder + index * 10),
      );
    });
    if (markSeeded) {
      batch.update(doc(db, 'workspaces', workspaceId), {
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
  const path = `workspaces/${workspaceId}/samples`;
  try {
    const batch = writeBatch(db);
    orderedItems.slice(0, 400).forEach((item, index) => {
      const safeId = sanitizeFirestoreId(item.id, 'sample');
      batch.update(doc(db, 'workspaces', workspaceId, 'samples', safeId), {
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
  const safeId = sanitizeFirestoreId(sampleId, 'sample');
  const path = `workspaces/${workspaceId}/samples/${safeId}`;
  try {
    await deleteDoc(doc(db, 'workspaces', workspaceId, 'samples', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function updateWorkspaceActivityInCloud(
  workspaceId: string,
  activity: RecentActivity,
): Promise<void> {
  const path = `workspaces/${workspaceId}`;
  try {
    await updateDoc(doc(db, 'workspaces', workspaceId), {
      recentActivityText: truncateStr(activity.text, 240, ''),
      recentActivityUser: truncateStr(activity.user, 80, ''),
      recentActivityAt: truncateStr(activity.time, 64, ''),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function addTeammateToWorkspace(
  workspaceId: string,
  ownerId: string,
  teammateUid: string,
  teammateName: string,
): Promise<void> {
  const cleanMemberId = sanitizeFirestoreId(teammateUid, 'member');
  const path = `workspaces/${workspaceId}/members/${cleanMemberId}`;
  try {
    await setDoc(doc(db, 'workspaces', workspaceId, 'members', cleanMemberId), {
      workspaceId: sanitizeFirestoreId(workspaceId, 'ws'),
      userId: cleanMemberId,
      displayName: truncateStr(teammateName, 80, 'Team Editor'),
      role: 'editor',
      addedBy: sanitizeFirestoreId(ownerId, 'owner'),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
