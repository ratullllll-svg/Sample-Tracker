import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  Download,
  FileSpreadsheet,
  Plus,
  Search,
  Upload,
} from 'lucide-react';
import { auth, googleProvider } from './firebase';
import type {
  BrandId,
  CategoryId,
  RecentActivity,
  SampleItem,
  StatusFilter,
  ToastMessage,
} from './types/sampling';
import {
  BRANDS,
  buildEmptyStages,
  createSeedItems,
  extractFaCode,
  filterSamples,
  formatShortDate,
  getStagesFor,
  nowLocalInput,
  reorderSampleItems,
} from './utils/samplingDomain';
import {
  addTeammateToWorkspace,
  batchCreateSamplesInCloud,
  bulkUpdateSamplesProgressInCloud,
  createSampleInCloud,
  defaultWorkspaceIdForUser,
  deleteSampleInCloud,
  ensureUserWorkspace,
  subscribeWorkspaceMeta,
  subscribeWorkspaceSamples,
  updateSampleProgressInCloud,
  updateSamplesSortOrderInCloud,
  updateWorkspaceActivityInCloud,
  type CloudWorkspaceMeta,
} from './utils/firestoreSync';
import {
  downloadRequisitionTemplate,
  exportCategoryToExcel,
  parseExcelRequisitionFile,
} from './utils/excelService';
import { TopBar } from './components/TopBar';
import { GllSummaryDashboard } from './components/GllSummaryDashboard';
import { UploadRequisitionPanel } from './components/UploadRequisitionPanel';
import { SampleCard } from './components/SampleCard';
import { NameGateModal } from './components/NameGateModal';
import { AddSampleModal, type NewSamplePayload } from './components/AddSampleModal';
import { SyncSettingsModal } from './components/SyncSettingsModal';
import { BulkActionBar } from './components/BulkActionBar';
import { DeleteConfirmModal } from './components/DeleteConfirmModal';

const STORAGE_KEY = 'dekko_sampling_tracker_v2';
const USER_KEY = 'dekko_sampling_user';
const THEME_KEY = 'dekko_sampling_theme';
const CHANNEL_NAME = 'dekko_sampling_sync';

type ThemeMode = 'light' | 'dark';

function loadInitialTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // Ignore storage errors
  }
  return 'light';
}

interface PersistedState {
  items: SampleItem[];
  recentActivity: RecentActivity | null;
}

function loadInitialData(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      if (Array.isArray(parsed.items)) {
        return {
          items: parsed.items,
          recentActivity: parsed.recentActivity ?? null,
        };
      }
    }
  } catch {
    // Ignore storage read errors and fall back to seed data
  }
  return {
    items: createSeedItems(),
    recentActivity: null,
  };
}

function loadInitialUser(): { user: string; shouldOpenGate: boolean } {
  const params = new URLSearchParams(window.location.search);
  const autostart = params.get('autostart') === '1';
  const saved = localStorage.getItem(USER_KEY)?.trim() || '';
  if (saved) {
    return { user: saved, shouldOpenGate: false };
  }
  if (autostart) {
    return { user: 'Ratul', shouldOpenGate: false };
  }
  return { user: '', shouldOpenGate: true };
}

export default function App() {
  const initialData = useMemo(() => loadInitialData(), []);
  const initialUser = useMemo(() => loadInitialUser(), []);

  const [items, setItems] = useState<SampleItem[]>(initialData.items);
  const [recentActivity, setRecentActivity] = useState<RecentActivity | null>(
    initialData.recentActivity,
  );
  const [currentUser, setCurrentUser] = useState<string>(initialUser.user);
  const [nameModalOpen, setNameModalOpen] = useState<boolean>(initialUser.shouldOpenGate);
  const [theme, setTheme] = useState<ThemeMode>(() => loadInitialTheme());

  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [syncBusy, setSyncBusy] = useState(false);
  const [workspaceId, setWorkspaceId] = useState<string>('');
  const [workspaceMeta, setWorkspaceMeta] = useState<CloudWorkspaceMeta | null>(null);
  const [fatalCloudError, setFatalCloudError] = useState<Error | null>(null);

  if (fatalCloudError) {
    throw fatalCloudError;
  }

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  const handleToggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const [activeBrand, setActiveBrand] = useState<BrandId>('levis');
  const [activeCategory, setActiveCategory] = useState<CategoryId>('general');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [uploadOpen, setUploadOpen] = useState(false);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<SampleItem | null>(null);

  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const channelRef = useRef<BroadcastChannel | null>(null);
  const itemsRef = useRef<SampleItem[]>(items);
  itemsRef.current = items;
  const recentActivityRef = useRef<RecentActivity | null>(recentActivity);
  recentActivityRef.current = recentActivity;

  const showToast = useCallback(
    (text: string, type: ToastMessage['type'] = 'info') => {
      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      setToasts([{ id, text, type }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3000);
    },
    [],
  );

  const persistLocal = useCallback(
    (nextItems: SampleItem[], nextActivity: RecentActivity | null) => {
      const payload: PersistedState = {
        items: nextItems,
        recentActivity: nextActivity,
      };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
      } catch {
        // Ignore quota errors
      }
      if (channelRef.current) {
        try {
          channelRef.current.postMessage({ type: 'sync', payload });
        } catch {
          // Ignore closed channel
        }
      }
    },
    [],
  );

  const commitState = useCallback(
    (
      updater: (prev: SampleItem[]) => SampleItem[],
      activityText?: string,
    ): { nextItems: SampleItem[]; nextActivity: RecentActivity | null } => {
      const actor = currentUser || 'Team';
      const nextActivity: RecentActivity | null = activityText
        ? { text: activityText, user: actor, time: new Date().toISOString() }
        : recentActivity;

      const nextItems = updater(itemsRef.current);
      setItems(nextItems);
      persistLocal(nextItems, nextActivity);
      if (activityText && nextActivity) {
        setRecentActivity(nextActivity);
      }
      return { nextItems, nextActivity };
    },
    [currentUser, persistLocal, recentActivity],
  );

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (user) {
        const resolvedName =
          localStorage.getItem(USER_KEY)?.trim() ||
          user.displayName?.trim() ||
          user.email?.split('@')[0] ||
          'Team';
        setCurrentUser(resolvedName);
        localStorage.setItem(USER_KEY, resolvedName);
        setNameModalOpen(false);
      } else {
        setWorkspaceId('');
        setWorkspaceMeta(null);
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    let active = true;

    const connectWorkspace = async () => {
      try {
        const result = await ensureUserWorkspace(firebaseUser, currentUser);
        if (!active) return;
        setWorkspaceId(result.workspaceId);

        if (result.isNewWorkspace && itemsRef.current.length > 0) {
          await batchCreateSamplesInCloud(
            result.workspaceId,
            firebaseUser.uid,
            itemsRef.current,
            500000,
            true,
          );
        }
      } catch (err) {
        if (!active) return;
        setFatalCloudError(err instanceof Error ? err : new Error(String(err)));
      }
    };

    void connectWorkspace();
    return () => {
      active = false;
    };
  }, [authReady, firebaseUser, currentUser]);

  useEffect(() => {
    if (!authReady || !firebaseUser || !workspaceId) return;

    const unsubMeta = subscribeWorkspaceMeta(
      workspaceId,
      (meta) => {
        setWorkspaceMeta(meta);
        if (meta.recentActivity) {
          setRecentActivity(meta.recentActivity);
        }
      },
      (err) => setFatalCloudError(err),
    );

    const unsubSamples = subscribeWorkspaceSamples(
      workspaceId,
      (cloudItems) => {
        setItems(cloudItems);
        persistLocal(cloudItems, recentActivityRef.current);
      },
      (err) => setFatalCloudError(err),
    );

    return () => {
      unsubMeta();
      unsubSamples();
    };
  }, [authReady, firebaseUser, workspaceId, persistLocal]);

  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const channel = new BroadcastChannel(CHANNEL_NAME);
    channelRef.current = channel;
    channel.onmessage = (event) => {
      if (!firebaseUser && event.data?.type === 'sync' && event.data.payload?.items) {
        setItems(event.data.payload.items);
        setRecentActivity(event.data.payload.recentActivity ?? null);
      }
    };
    return () => {
      channel.close();
      channelRef.current = null;
    };
  }, [firebaseUser]);

  const isCloudLive = Boolean(firebaseUser && workspaceId);

  const runCloudWrite = useCallback(
    (task: () => Promise<void>) => {
      if (!isCloudLive) return;
      void task().catch((err) => {
        const wrapped = err instanceof Error ? err : new Error(String(err));
        const lower = wrapped.message.toLowerCase();
        if (lower.includes('permission') || lower.includes('quota') || lower.includes('resource-exhausted')) {
          setFatalCloudError(wrapped);
        } else {
          showToast('Cloud sync failed. Changes kept locally.', 'error');
        }
      });
    },
    [isCloudLive, showToast],
  );

  const handleGoogleSignIn = async () => {
    setAuthBusy(true);
    try {
      await signInWithPopup(auth, googleProvider);
      showToast('Connected to Firebase Firestore', 'success');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Sign-in cancelled.';
      if (!message.includes('popup-closed-by-user')) {
        showToast('Unable to complete Google sign-in.', 'error');
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleGoogleSignOut = async () => {
    setAuthBusy(true);
    try {
      await signOut(auth);
      setWorkspaceId('');
      setWorkspaceMeta(null);
      showToast('Signed out of Firebase. Switched to local mode.', 'info');
    } catch {
      showToast('Unable to sign out right now.', 'error');
    } finally {
      setAuthBusy(false);
    }
  };

  const handlePushLocalToCloud = async () => {
    if (!firebaseUser || !workspaceId) return;
    setSyncBusy(true);
    try {
      const seedSource = items.length > 0 ? items : createSeedItems();
      await batchCreateSamplesInCloud(
        workspaceId,
        firebaseUser.uid,
        seedSource,
        500000,
        workspaceMeta?.ownerId === firebaseUser.uid,
      );
      showToast(`Synced ${seedSource.length} samples to Firebase`, 'success');
    } catch (err) {
      setFatalCloudError(err instanceof Error ? err : new Error(String(err)));
    } finally {
      setSyncBusy(false);
    }
  };

  const handleSwitchWorkspace = async (nextWorkspaceId: string) => {
    if (!firebaseUser) return;
    setSyncBusy(true);
    try {
      const result = await ensureUserWorkspace(firebaseUser, currentUser, nextWorkspaceId);
      setWorkspaceId(result.workspaceId);
      showToast(`Connected to workspace ${result.workspaceId}`, 'success');
    } finally {
      setSyncBusy(false);
    }
  };

  const handleResetPersonalWorkspace = async () => {
    if (!firebaseUser) return;
    const personalId = defaultWorkspaceIdForUser(firebaseUser.uid);
    await handleSwitchWorkspace(personalId);
  };

  const handleAddTeammate = async (teammateUid: string, teammateName: string) => {
    if (!firebaseUser || !workspaceId) return;
    setSyncBusy(true);
    try {
      await addTeammateToWorkspace(workspaceId, firebaseUser.uid, teammateUid, teammateName);
      showToast(`Added ${teammateName} to this workspace`, 'success');
    } finally {
      setSyncBusy(false);
    }
  };

  const brandConfig = BRANDS[activeBrand];
  const activeCategoryConfig =
    brandConfig.categories.find((c) => c.id === activeCategory) ||
    brandConfig.categories[0];

  const visibleItems = useMemo(
    () =>
      filterSamples(
        items,
        activeBrand,
        activeCategoryConfig.id,
        searchQuery,
        statusFilter,
      ),
    [items, activeBrand, activeCategoryConfig.id, searchQuery, statusFilter],
  );

  const activeStages = useMemo(
    () => getStagesFor(activeBrand, activeCategoryConfig.id),
    [activeBrand, activeCategoryConfig.id],
  );

  const visibleSelectedCount = useMemo(
    () => visibleItems.filter((item) => selectedIds.has(item.id)).length,
    [visibleItems, selectedIds],
  );

  const allVisibleSelected =
    visibleItems.length > 0 && visibleSelectedCount === visibleItems.length;

  const handleSelectBrand = (brand: BrandId) => {
    setActiveBrand(brand);
    setActiveCategory(BRANDS[brand].categories[0].id);
    setSelectedIds(new Set());
  };

  const handleSelectCategory = (category: CategoryId) => {
    setActiveCategory(category);
    setSelectedIds(new Set());
  };

  const handleConfirmUser = (name: string) => {
    localStorage.setItem(USER_KEY, name);
    setCurrentUser(name);
    setNameModalOpen(false);
    showToast(`Signed in as ${name}`, 'success');
  };

  const handleToggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleToggleSelectAll = () => {
    if (allVisibleSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(visibleItems.map((i) => i.id)));
    }
  };

  const handleToggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleToggleStage = (itemId: string, stageId: string, checked: boolean) => {
    const target = items.find((i) => i.id === itemId);
    if (!target) return;
    const stageLabel =
      getStagesFor(target.brand, target.category).find((s) => s.id === stageId)?.label ||
      stageId;
    const timestamp = nowLocalInput();
    const actor = currentUser || 'Team';

    const updatedItem: SampleItem = {
      ...target,
      lastUpdatedBy: actor,
      lastUpdatedAt: timestamp,
      stages: {
        ...target.stages,
        [stageId]: {
          checked,
          date: checked ? target.stages[stageId]?.date || timestamp : '',
          updatedBy: checked ? actor : '',
        },
      },
    };

    const { nextActivity } = commitState(
      (prev) => prev.map((item) => (item.id === itemId ? updatedItem : item)),
      `${actor} ${checked ? 'completed' : 'unchecked'} "${stageLabel}" on ${target.pc9}`,
    );

    runCloudWrite(async () => {
      await updateSampleProgressInCloud(workspaceId, updatedItem);
      if (nextActivity) {
        await updateWorkspaceActivityInCloud(workspaceId, nextActivity);
      }
    });

    showToast(
      `${target.pc9}: ${stageLabel} ${checked ? 'marked done' : 'reopened'}`,
      'success',
    );
  };

  const handleUpdateStageDate = (
    itemId: string,
    stageId: string,
    dateValue: string,
  ) => {
    const target = items.find((i) => i.id === itemId);
    if (!target) return;
    const actor = currentUser || 'Team';
    const current = target.stages[stageId] || {
      checked: true,
      date: '',
      updatedBy: actor,
    };

    const updatedItem: SampleItem = {
      ...target,
      lastUpdatedBy: actor,
      lastUpdatedAt: nowLocalInput(),
      stages: {
        ...target.stages,
        [stageId]: {
          ...current,
          date: dateValue,
          updatedBy: actor,
        },
      },
    };

    commitState((prev) => prev.map((item) => (item.id === itemId ? updatedItem : item)));

    runCloudWrite(async () => {
      await updateSampleProgressInCloud(workspaceId, updatedItem);
    });
  };

  const handleSaveAwb = (itemId: string, awbValue: string) => {
    const target = items.find((i) => i.id === itemId);
    if (!target) return;
    const actor = currentUser || 'Team';
    const timestamp = nowLocalInput();
    const hasAwb = Boolean(awbValue);

    const updatedItem: SampleItem = {
      ...target,
      awbNumber: awbValue,
      lastUpdatedBy: actor,
      lastUpdatedAt: timestamp,
      stages: {
        ...target.stages,
        awb: {
          checked: hasAwb ? true : Boolean(target.stages.awb?.checked),
          date: hasAwb ? target.stages.awb?.date || timestamp : target.stages.awb?.date || '',
          updatedBy: actor,
        },
      },
    };

    const { nextActivity } = commitState(
      (prev) => prev.map((item) => (item.id === itemId ? updatedItem : item)),
      `${actor} saved AWB ${awbValue || '(cleared)'} for ${target.pc9}`,
    );

    runCloudWrite(async () => {
      await updateSampleProgressInCloud(workspaceId, updatedItem);
      if (nextActivity) {
        await updateWorkspaceActivityInCloud(workspaceId, nextActivity);
      }
    });

    showToast(
      hasAwb ? `Saved AWB ${awbValue} on ${target.pc9}` : `Cleared AWB on ${target.pc9}`,
      'success',
    );
  };

  const handleBulkApplyStage = (stageId: string) => {
    const idsToUpdate = visibleItems
      .filter((i) => selectedIds.has(i.id))
      .map((i) => i.id);
    if (idsToUpdate.length === 0) return;

    const idSet = new Set(idsToUpdate);
    const stageLabel =
      activeStages.find((s) => s.id === stageId)?.label || stageId;
    const timestamp = nowLocalInput();
    const actor = currentUser || 'Team';

    const changedItems: SampleItem[] = [];
    const { nextActivity } = commitState(
      (prev) =>
        prev.map((item) => {
          if (!idSet.has(item.id)) return item;
          const updated: SampleItem = {
            ...item,
            lastUpdatedBy: actor,
            lastUpdatedAt: timestamp,
            stages: {
              ...item.stages,
              [stageId]: {
                checked: true,
                date: item.stages[stageId]?.date || timestamp,
                updatedBy: actor,
              },
            },
          };
          changedItems.push(updated);
          return updated;
        }),
      `${actor} bulk-completed "${stageLabel}" on ${idsToUpdate.length} samples`,
    );

    runCloudWrite(async () => {
      await bulkUpdateSamplesProgressInCloud(workspaceId, changedItems);
      if (nextActivity) {
        await updateWorkspaceActivityInCloud(workspaceId, nextActivity);
      }
    });

    setSelectedIds(new Set());
    showToast(`Marked "${stageLabel}" done on ${idsToUpdate.length} samples`, 'success');
  };

  const handleAddSample = (payload: NewSamplePayload) => {
    const actor = currentUser || 'Team';
    const timestamp = nowLocalInput();
    const newId = `man_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

    const newItem: SampleItem = {
      id: newId,
      brand: payload.brand,
      category: payload.category,
      pc5: payload.pc5,
      pc9: payload.pc9,
      gender: payload.gender,
      color: payload.color,
      fabric: payload.fabric,
      faCode: extractFaCode(payload.fabric),
      sampleType: payload.sampleType,
      size: payload.size,
      qty: payload.qty,
      deadline: payload.deadline,
      merchandiser: payload.merchandiser,
      awbNumber: '',
      stages: buildEmptyStages(payload.brand, payload.category),
      lastUpdatedBy: actor,
      lastUpdatedAt: timestamp,
    };

    const { nextActivity } = commitState(
      (prev) => [newItem, ...prev],
      `${actor} added sample ${payload.pc9}`,
    );

    if (firebaseUser && workspaceId) {
      const sortOrder = Math.max(1, 500000 - Math.floor(Date.now() / 1000) % 400000);
      runCloudWrite(async () => {
        await createSampleInCloud(workspaceId, firebaseUser.uid, newItem, sortOrder);
        if (nextActivity) {
          await updateWorkspaceActivityInCloud(workspaceId, nextActivity);
        }
      });
    }

    setActiveBrand(payload.brand);
    setActiveCategory(payload.category);
    setExpandedIds((prev) => new Set(prev).add(newId));
    setAddModalOpen(false);
    showToast(`Added ${payload.pc9} to ${BRANDS[payload.brand].name}`, 'success');
  };

  const handleConfirmDelete = (id: string) => {
    const target = items.find((i) => i.id === id);
    if (!target) {
      setDeleteTarget(null);
      return;
    }
    const actor = currentUser || 'Team';
    const { nextActivity } = commitState(
      (prev) => prev.filter((item) => item.id !== id),
      `${actor} removed sample ${target.pc9}`,
    );

    runCloudWrite(async () => {
      await deleteSampleInCloud(workspaceId, id);
      if (nextActivity) {
        await updateWorkspaceActivityInCloud(workspaceId, nextActivity);
      }
    });

    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
    setExpandedIds((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
    setDeleteTarget(null);
    showToast(`Deleted ${target.pc9}`, 'info');
  };

  const handleExcelFile = async (file: File) => {
    try {
      const actor = currentUser || 'Team';
      const parsed = await parseExcelRequisitionFile(file, items, actor);
      if (parsed.newItems.length === 0) {
        showToast(
          parsed.skippedCount > 0
            ? `All ${parsed.skippedCount} rows already exist in the tracker.`
            : 'No sample rows were found in this file.',
          'info',
        );
        return;
      }

      const { nextActivity } = commitState(
        (prev) => [...parsed.newItems, ...prev],
        `${actor} imported ${parsed.newItems.length} samples from ${file.name}`,
      );

      if (firebaseUser && workspaceId) {
        const startSort = Math.max(1, 400000 - parsed.newItems.length * 10);
        runCloudWrite(async () => {
          await batchCreateSamplesInCloud(
            workspaceId,
            firebaseUser.uid,
            parsed.newItems,
            startSort,
            false,
          );
          if (nextActivity) {
            await updateWorkspaceActivityInCloud(workspaceId, nextActivity);
          }
        });
      }

      if (parsed.lastBrand && parsed.lastCategory) {
        setActiveBrand(parsed.lastBrand);
        setActiveCategory(parsed.lastCategory);
      }
      setUploadOpen(false);
      showToast(
        `Imported ${parsed.newItems.length} samples${
          parsed.skippedCount > 0 ? ` (${parsed.skippedCount} duplicates skipped)` : ''
        }`,
        'success',
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Unable to parse Excel file.',
        'error',
      );
    }
  };

  const handleExportView = () => {
    const exportedCount = exportCategoryToExcel(
      items,
      activeBrand,
      activeCategoryConfig.id,
    );
    if (exportedCount === 0) {
      showToast('No samples in this category to export.', 'info');
    } else {
      showToast(`Exported ${exportedCount} samples to Excel`, 'success');
    }
  };

  const handleDownloadTemplate = () => {
    downloadRequisitionTemplate();
    showToast('Downloaded sample requisition template', 'success');
  };

  const handleDownloadBackup = () => {
    const blob = new Blob(
      [JSON.stringify({ items, recentActivity, exportedAt: new Date().toISOString() }, null, 2)],
      { type: 'application/json' },
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Dekko_Isho_Sampling_Backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Downloaded JSON backup', 'success');
  };

  const handleDropOnItem = (targetId: string) => {
    if (!draggedId || draggedId === targetId) {
      setDraggedId(null);
      setDragOverId(null);
      return;
    }
    const { nextItems } = commitState((prev) =>
      reorderSampleItems(prev, draggedId, targetId),
    );
    runCloudWrite(async () => {
      await updateSamplesSortOrderInCloud(workspaceId, nextItems);
    });
    setDraggedId(null);
    setDragOverId(null);
    showToast('Sample order updated', 'info');
  };

  const showGllDashboard =
    activeBrand === 'levis' && activeCategoryConfig.id === 'gll_lf_ms';

  const firebaseAccountSummary = firebaseUser
    ? {
        uid: firebaseUser.uid,
        displayName: firebaseUser.displayName || currentUser || 'Team Member',
        email: firebaseUser.email || '',
      }
    : null;

  return (
    <div className="min-h-screen liquid-canvas text-slate-900 dark:text-slate-50 pb-24 md:pb-16">
      <TopBar
        activeBrand={activeBrand}
        items={items}
        currentUser={currentUser}
        cloudConnected={isCloudLive}
        uploadOpen={uploadOpen}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onSelectBrand={handleSelectBrand}
        onOpenSync={() => setSyncModalOpen(true)}
        onOpenUserModal={() => setNameModalOpen(true)}
        onToggleUpload={() => setUploadOpen((prev) => !prev)}
      />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-slate-900/8 dark:border-white/10 pb-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>Daily Sampling Tracker</span>
              <span aria-hidden="true">/</span>
              <span className="font-semibold text-slate-800 dark:text-slate-200">{brandConfig.name}</span>
              <span aria-hidden="true">/</span>
              <span>{activeCategoryConfig.name}</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50 mt-1">
              {brandConfig.name} — {activeCategoryConfig.name}
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              {activeCategoryConfig.desc} · {activeStages.length} tracking stages
            </p>
          </div>

          <div
            role="tablist"
            aria-label={`${brandConfig.name} sampling categories`}
            className="flex flex-wrap items-center gap-1.5"
          >
            {brandConfig.categories.map((cat) => {
              const isActive = activeCategoryConfig.id === cat.id;
              const catCount = items.filter(
                (i) => i.brand === activeBrand && i.category === cat.id,
              ).length;
              return (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => handleSelectCategory(cat.id)}
                  className={`liquid-btn px-3.5 py-2 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 flex items-center gap-2 cursor-pointer ${
                    isActive
                      ? 'bg-slate-900/90 dark:bg-white/95 text-white dark:text-slate-950 shadow-sm'
                      : 'liquid-tile text-slate-700 dark:text-slate-200 hover:bg-white/80 dark:hover:bg-white/15'
                  }`}
                >
                  <span>{cat.name}</span>
                  <span
                    className={`font-mono tabular-nums text-[11px] ${
                      isActive
                        ? 'text-slate-300 dark:text-slate-600'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {catCount}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <UploadRequisitionPanel
          isOpen={uploadOpen}
          onClose={() => setUploadOpen(false)}
          onFileSelected={handleExcelFile}
          onDownloadTemplate={handleDownloadTemplate}
        />

        {showGllDashboard && <GllSummaryDashboard items={items} />}

        {recentActivity && (
          <div
            data-testid="recent-activity-banner"
            className="liquid-surface rounded-2xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300"
          >
            <span>
              <strong className="font-semibold text-slate-900 dark:text-slate-50">Recent update:</strong>{' '}
              {recentActivity.text}
            </span>
            <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
              {formatShortDate(recentActivity.time)}
            </span>
          </div>
        )}

        <section
          aria-label="Filter and sample actions"
          className="liquid-surface rounded-2xl p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
        >
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1">
            <div className="relative flex-1 max-w-md">
              <Search
                className="w-4 h-4 text-slate-400 dark:text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search PC9, PC5, color, FA code, AWB..."
                aria-label="Search samples"
                className="w-full rounded-full border border-slate-900/10 dark:border-white/15 bg-white/70 dark:bg-slate-900/55 pl-9 pr-3.5 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-900 transition-colors"
              />
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor="status-filter" className="sr-only">
                Filter by completion status
              </label>
              <select
                id="status-filter"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
                className="rounded-full border border-slate-900/10 dark:border-white/15 bg-white/75 dark:bg-slate-900/60 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <option value="all">All Statuses</option>
                <option value="in_progress">In Progress</option>
                <option value="pending">Not Started</option>
                <option value="completed">Completed</option>
              </select>

              <label className="liquid-btn inline-flex items-center gap-2 px-3.5 py-2 rounded-full border border-slate-900/10 dark:border-white/15 bg-white/75 dark:bg-white/10 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap select-none">
                <input
                  type="checkbox"
                  checked={allVisibleSelected}
                  onChange={handleToggleSelectAll}
                  aria-label="Select all visible samples"
                  className="w-3.5 h-3.5 rounded border-slate-300 dark:border-slate-600 accent-slate-900 dark:accent-white cursor-pointer"
                />
                <span>All</span>
              </label>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="liquid-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold border border-slate-900/10 dark:border-white/15 bg-white/75 dark:bg-white/10 text-slate-700 dark:text-slate-100 hover:bg-white dark:hover:bg-white/15 whitespace-nowrap cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-slate-500 dark:text-slate-300" aria-hidden="true" />
              <span>Template</span>
            </button>

            <button
              type="button"
              onClick={handleExportView}
              className="liquid-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold border border-slate-900/10 dark:border-white/15 bg-white/75 dark:bg-white/10 text-slate-700 dark:text-slate-100 hover:bg-white dark:hover:bg-white/15 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-slate-500 dark:text-slate-300" aria-hidden="true" />
              <span>Export</span>
            </button>

            <button
              type="button"
              onClick={() => setAddModalOpen(true)}
              className="liquid-btn inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold bg-slate-900/90 dark:bg-white/95 text-white dark:text-slate-950 hover:bg-slate-900 dark:hover:bg-white shadow-sm whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Add Sample</span>
            </button>
          </div>
        </section>

        <section aria-label="Sample tracking list" className="space-y-3">
          {visibleItems.length === 0 ? (
            <div className="liquid-surface rounded-2xl p-10 text-center">
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                No samples found in {brandConfig.name} — {activeCategoryConfig.name}
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                {searchQuery || statusFilter !== 'all'
                  ? 'Try clearing your search query or switching the status filter.'
                  : 'Upload a sample requisition Excel sheet or add a sample manually to begin tracking.'}
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                {searchQuery || statusFilter !== 'all' ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setStatusFilter('all');
                    }}
                    className="liquid-btn px-4 py-2 rounded-full text-xs font-semibold border border-slate-900/10 dark:border-white/15 bg-white/75 dark:bg-white/10 text-slate-700 dark:text-slate-100 hover:bg-white dark:hover:bg-white/15 cursor-pointer"
                  >
                    Clear Filters
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => setUploadOpen(true)}
                      className="liquid-btn inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold bg-slate-900/90 dark:bg-white/95 text-white dark:text-slate-950 hover:bg-slate-900 dark:hover:bg-white shadow-sm cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Upload Excel</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setAddModalOpen(true)}
                      className="liquid-btn inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold border border-slate-900/10 dark:border-white/15 bg-white/75 dark:bg-white/10 text-slate-700 dark:text-slate-100 hover:bg-white dark:hover:bg-white/15 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Add Sample</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          ) : (
            visibleItems.map((item) => (
              <SampleCard
                key={item.id}
                item={item}
                isSelected={selectedIds.has(item.id)}
                isExpanded={expandedIds.has(item.id)}
                isDragTarget={dragOverId === item.id && draggedId !== item.id}
                onToggleSelect={handleToggleSelect}
                onToggleExpand={handleToggleExpand}
                onToggleStage={handleToggleStage}
                onUpdateStageDate={handleUpdateStageDate}
                onSaveAwb={handleSaveAwb}
                onDeleteItem={(id) => {
                  const found = items.find((i) => i.id === id) || null;
                  setDeleteTarget(found);
                }}
                onDragStart={(id) => setDraggedId(id)}
                onDragOverItem={(id) => setDragOverId(id)}
                onDropOnItem={handleDropOnItem}
                onDragEnd={() => {
                  setDraggedId(null);
                  setDragOverId(null);
                }}
              />
            ))
          )}
        </section>
      </main>

      <BulkActionBar
        selectedCount={visibleSelectedCount}
        stages={activeStages}
        onApplyStage={handleBulkApplyStage}
        onClearSelection={() => setSelectedIds(new Set())}
      />

      <NameGateModal
        isOpen={nameModalOpen}
        initialName={currentUser}
        canDismiss={Boolean(currentUser)}
        onConfirm={handleConfirmUser}
        onClose={() => setNameModalOpen(false)}
      />

      <AddSampleModal
        isOpen={addModalOpen}
        defaultBrand={activeBrand}
        defaultCategory={activeCategoryConfig.id}
        defaultMerchandiser={currentUser}
        onClose={() => setAddModalOpen(false)}
        onSubmit={handleAddSample}
      />

      <SyncSettingsModal
        isOpen={syncModalOpen}
        firebaseUser={firebaseAccountSummary}
        authBusy={authBusy}
        workspaceId={workspaceId}
        isWorkspaceOwner={Boolean(
          firebaseUser && (!workspaceMeta || workspaceMeta.ownerId === firebaseUser.uid),
        )}
        localSampleCount={items.length}
        cloudSampleCount={isCloudLive ? items.length : 0}
        syncBusy={syncBusy}
        onClose={() => setSyncModalOpen(false)}
        onGoogleSignIn={handleGoogleSignIn}
        onGoogleSignOut={handleGoogleSignOut}
        onPushLocalToCloud={handlePushLocalToCloud}
        onSwitchWorkspace={handleSwitchWorkspace}
        onResetPersonalWorkspace={handleResetPersonalWorkspace}
        onAddTeammate={handleAddTeammate}
        onDownloadBackup={handleDownloadBackup}
      />

      <DeleteConfirmModal
        item={deleteTarget}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />

      <div
        aria-live="polite"
        className="fixed bottom-20 md:bottom-5 right-4 z-50 flex flex-col gap-2 pointer-events-none max-w-[calc(100vw-2rem)]"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`px-4 py-2.5 rounded-full text-xs font-semibold pointer-events-auto ${
              toast.type === 'error'
                ? 'bg-rose-600/95 text-white shadow-lg border border-rose-400/30 backdrop-blur-md'
                : 'liquid-modal text-slate-900 dark:text-slate-50'
            }`}
          >
            {toast.text}
          </div>
        ))}
      </div>
    </div>
  );
}
