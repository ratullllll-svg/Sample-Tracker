import {
  lazy,
  Suspense,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Download,
  Plus,
  Search,
  Upload,
} from 'lucide-react';
import type {
  ActivityActionType,
  BrandId,
  CategoryId,
  OrganizeMode,
  RecentActivity,
  SampleItem,
  StatusFilter,
  StoredActivityLog,
  ToastMessage,
} from './types/sampling';
import {
  BRANDS,
  buildEmptyStages,
  buildSampleItemsFromDrafts,
  createSeedItems,
  extractFaCode,
  filterSamples,
  getStagesFor,
  groupAndOrganizeSamples,
  mergeStagesForCategory,
  nowLocalInput,
  reorderSampleItems,
  sortDraftsDateWise,
  type ReviewDraftItem,
} from './utils/samplingDomain';
import {
  batchCreateSamplesInCloud,
  bulkUpdateSamplesProgressInCloud,
  createSampleInCloud,
  DEFAULT_WORKSPACE_ID,
  deleteSampleInCloud,
  ensureSharedWorkspace,
  recordActivityLogInCloud,
  sanitizeWorkspaceId,
  subscribeWorkspaceMeta,
  subscribeWorkspaceSamples,
  updateSampleDetailsInCloud,
  updateSampleProgressInCloud,
  updateSamplesSortOrderInCloud,
  updateWorkspaceActivityInCloud,
} from './utils/firestoreSync';
import {
  downloadRequisitionTemplate,
  exportCategoryToExcel,
  parseExcelWorkbookForReview,
  type ParsedWorkbookForReview,
} from './utils/excelService';
import { TopBar } from './components/TopBar';
import { GeneralSamplingDashboard } from './components/GeneralSamplingDashboard';
import { RecentActivitySection } from './components/RecentActivitySection';
import { extractDhlAwbFromPdfFile } from './utils/dhlPdfReader';
import { SampleCard } from './components/SampleCard';
import { SampleGroupSection } from './components/SampleGroupSection';
import { NameGateModal } from './components/NameGateModal';
import type { NewSamplePayload } from './components/AddSampleModal';
import { BulkActionBar } from './components/BulkActionBar';
import {
  computeAllSlaAlerts,
  indexAlertsBySampleId,
  type SlaAlert,
} from './utils/slaAlerts';
import {
  dispatchSlaPushNotifications,
  getNotificationPermission,
  loadPushEnabledPreference,
  registerNotificationServiceWorker,
  requestPushNotificationPermission,
  savePushEnabledPreference,
  sendTestPushNotification,
  type NotificationPermissionState,
} from './utils/pushNotifications';

const GllSummaryDashboard = lazy(() =>
  import('./components/GllSummaryDashboard').then((m) => ({
    default: m.GllSummaryDashboard,
  })),
);
const UploadRequisitionPanel = lazy(() =>
  import('./components/UploadRequisitionPanel').then((m) => ({
    default: m.UploadRequisitionPanel,
  })),
);
const AddSampleModal = lazy(() =>
  import('./components/AddSampleModal').then((m) => ({
    default: m.AddSampleModal,
  })),
);
const ImportReviewModal = lazy(() =>
  import('./components/ImportReviewModal').then((m) => ({
    default: m.ImportReviewModal,
  })),
);
const SyncSettingsModal = lazy(() =>
  import('./components/SyncSettingsModal').then((m) => ({
    default: m.SyncSettingsModal,
  })),
);
const DeleteConfirmModal = lazy(() =>
  import('./components/DeleteConfirmModal').then((m) => ({
    default: m.DeleteConfirmModal,
  })),
);
const AlertsDrawerModal = lazy(() =>
  import('./components/AlertsDrawerModal').then((m) => ({
    default: m.AlertsDrawerModal,
  })),
);

const EMPTY_ALERTS: SlaAlert[] = [];

const STORAGE_KEY = 'dekko_sampling_tracker_v2';
const USER_KEY = 'dekko_sampling_user';
const WORKSPACE_KEY = 'dekko_sampling_workspace_id';
const THEME_KEY = 'dekko_sampling_theme';
const ORGANIZE_MODE_KEY = 'dekko_organize_mode_v1';
const ACTIVITY_HISTORY_KEY = 'dekko_activity_history_v1';
const CHANNEL_NAME = 'dekko_sampling_sync';
const SHARED_OWNER_ID = 'dekko_team';

type ThemeMode = 'light' | 'dark';

function loadInitialOrganizeMode(): OrganizeMode {
  try {
    const saved = localStorage.getItem(ORGANIZE_MODE_KEY);
    if (
      saved === 'date' ||
      saved === 'today_activity' ||
      saved === 'pc5' ||
      saved === 'sample_type' ||
      saved === 'merchandiser' ||
      saved === 'custom'
    ) {
      return saved;
    }
  } catch {
    // Ignore storage errors
  }
  return 'date';
}

function loadInitialTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // Ignore storage errors
  }
  return 'light';
}

function loadInitialWorkspaceId(): string {
  try {
    const saved = localStorage.getItem(WORKSPACE_KEY);
    if (saved) return sanitizeWorkspaceId(saved);
  } catch {
    // Ignore storage errors
  }
  return DEFAULT_WORKSPACE_ID;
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

function loadInitialActivityLogs(): StoredActivityLog[] {
  try {
    const raw = localStorage.getItem(ACTIVITY_HISTORY_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.slice(0, 1000);
    }
  } catch {
    // Ignore storage read errors
  }
  return [];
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
  const [localActivityLogs, setLocalActivityLogs] = useState<StoredActivityLog[]>(() =>
    loadInitialActivityLogs(),
  );
  const [currentUser, setCurrentUser] = useState<string>(initialUser.user);
  const [nameModalOpen, setNameModalOpen] = useState<boolean>(initialUser.shouldOpenGate);
  const [theme, setTheme] = useState<ThemeMode>(() => loadInitialTheme());

  const [workspaceId, setWorkspaceId] = useState<string>(() => loadInitialWorkspaceId());
  const [cloudReady, setCloudReady] = useState(false);
  const [syncBusy, setSyncBusy] = useState(false);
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
  const [organizeMode, setOrganizeMode] = useState<OrganizeMode>(() =>
    loadInitialOrganizeMode(),
  );
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(() => new Set());

  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [uploadOpen, setUploadOpen] = useState(false);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<SampleItem | null>(null);
  const [pendingImportReview, setPendingImportReview] =
    useState<ParsedWorkbookForReview | null>(null);
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<SampleItem | null>(null);
  const [alertsModalOpen, setAlertsModalOpen] = useState(false);
  const [pushPermission, setPushPermission] = useState<NotificationPermissionState>(() =>
    getNotificationPermission(),
  );
  const [pushEnabled, setPushEnabled] = useState<boolean>(() =>
    loadPushEnabledPreference(),
  );
  const [clockTick, setClockTick] = useState<number>(() => Date.now());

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
      activityMeta?: {
        actionType: ActivityActionType;
        brand?: BrandId | '';
        category?: CategoryId | '';
        pc9?: string;
      },
    ): {
      nextItems: SampleItem[];
      nextActivity: RecentActivity | null;
      nextLog: StoredActivityLog | null;
    } => {
      const actor = currentUser || 'Team';
      const isoTime = new Date().toISOString();
      const nextActivity: RecentActivity | null = activityText
        ? { text: activityText, user: actor, time: isoTime }
        : recentActivity;

      const nextLog: StoredActivityLog | null = activityText
        ? {
            id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            text: activityText,
            user: actor,
            time: isoTime,
            actionType: activityMeta?.actionType ?? 'other',
            brand: activityMeta?.brand ?? '',
            category: activityMeta?.category ?? '',
            pc9: activityMeta?.pc9 ?? '',
          }
        : null;

      const nextItems = updater(itemsRef.current);
      setItems(nextItems);
      persistLocal(nextItems, nextActivity);
      if (activityText && nextActivity && nextLog) {
        setRecentActivity(nextActivity);
        setLocalActivityLogs((prev) => {
          const updated = [nextLog, ...prev].slice(0, 1000);
          try {
            localStorage.setItem(ACTIVITY_HISTORY_KEY, JSON.stringify(updated));
          } catch {
            // Ignore quota errors
          }
          return updated;
        });
      }
      return { nextItems, nextActivity, nextLog };
    },
    [currentUser, persistLocal, recentActivity],
  );

  useEffect(() => {
    let active = true;
    setCloudReady(false);

    const connectSharedWorkspace = async () => {
      try {
        const result = await ensureSharedWorkspace(workspaceId, SHARED_OWNER_ID);
        if (!active) return;

        if (result.shouldSeed) {
          const seedSource =
            itemsRef.current.length > 0 ? itemsRef.current : createSeedItems();
          await batchCreateSamplesInCloud(
            result.workspaceId,
            SHARED_OWNER_ID,
            seedSource,
            500000,
            true,
          );
        }
        if (!active) return;
        setCloudReady(true);
      } catch (err) {
        if (!active) return;
        const wrapped = err instanceof Error ? err : new Error(String(err));
        const lower = wrapped.message.toLowerCase();
        if (lower.includes('quota') || lower.includes('resource-exhausted')) {
          setFatalCloudError(wrapped);
        }
      }
    };

    void connectSharedWorkspace();
    return () => {
      active = false;
    };
  }, [workspaceId]);

  useEffect(() => {
    if (!cloudReady || !workspaceId) return;

    const unsubMeta = subscribeWorkspaceMeta(
      workspaceId,
      (meta) => {
        if (meta.recentActivity) {
          setRecentActivity(meta.recentActivity);
        }
      },
      (err) => {
        const lower = err.message.toLowerCase();
        if (lower.includes('quota') || lower.includes('resource-exhausted')) {
          setFatalCloudError(err);
        }
      },
    );

    const unsubSamples = subscribeWorkspaceSamples(
      workspaceId,
      (cloudItems) => {
        if (cloudItems.length > 0) {
          setItems(cloudItems);
          persistLocal(cloudItems, recentActivityRef.current);
        }
      },
      (err) => {
        const lower = err.message.toLowerCase();
        if (lower.includes('quota') || lower.includes('resource-exhausted')) {
          setFatalCloudError(err);
        }
      },
    );

    return () => {
      unsubMeta();
      unsubSamples();
    };
  }, [cloudReady, workspaceId, persistLocal]);

  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const channel = new BroadcastChannel(CHANNEL_NAME);
    channelRef.current = channel;
    channel.onmessage = (event) => {
      if (event.data?.type === 'sync' && event.data.payload?.items) {
        setItems(event.data.payload.items);
        setRecentActivity(event.data.payload.recentActivity ?? null);
      }
    };
    return () => {
      channel.close();
      channelRef.current = null;
    };
  }, []);

  const runCloudWrite = useCallback(
    (task: () => Promise<void>) => {
      if (!cloudReady) return;
      void task().catch((err) => {
        const wrapped = err instanceof Error ? err : new Error(String(err));
        const lower = wrapped.message.toLowerCase();
        if (lower.includes('quota') || lower.includes('resource-exhausted')) {
          setFatalCloudError(wrapped);
        }
      });
    },
    [cloudReady],
  );

  const handlePushLocalToCloud = async () => {
    setSyncBusy(true);
    try {
      const seedSource = items.length > 0 ? items : createSeedItems();
      await ensureSharedWorkspace(workspaceId, SHARED_OWNER_ID);
      await batchCreateSamplesInCloud(
        workspaceId,
        SHARED_OWNER_ID,
        seedSource,
        500000,
        true,
      );
      setCloudReady(true);
      showToast(`Synced ${seedSource.length} samples to Firebase`, 'success');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Unable to sync samples right now.',
        'error',
      );
    } finally {
      setSyncBusy(false);
    }
  };

  const handleSwitchWorkspace = async (nextWorkspaceId: string) => {
    const cleaned = sanitizeWorkspaceId(nextWorkspaceId);
    setSyncBusy(true);
    try {
      await ensureSharedWorkspace(cleaned, SHARED_OWNER_ID);
      setWorkspaceId(cleaned);
      try {
        localStorage.setItem(WORKSPACE_KEY, cleaned);
      } catch {
        // Ignore storage errors
      }
      showToast(`Switched to workspace ${cleaned}`, 'success');
    } finally {
      setSyncBusy(false);
    }
  };

  const brandConfig = BRANDS[activeBrand];
  const activeCategoryConfig =
    brandConfig.categories.find((c) => c.id === activeCategory) ||
    brandConfig.categories[0];

  const deferredSearchQuery = useDeferredValue(searchQuery);

  const visibleItems = useMemo(
    () =>
      filterSamples(
        items,
        activeBrand,
        activeCategoryConfig.id,
        deferredSearchQuery,
        statusFilter,
      ),
    [items, activeBrand, activeCategoryConfig.id, deferredSearchQuery, statusFilter],
  );

  const groupedSamples = useMemo(
    () => groupAndOrganizeSamples(visibleItems, organizeMode, clockTick),
    [visibleItems, organizeMode, clockTick],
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

  const slaAlerts = useMemo(
    () => computeAllSlaAlerts(items, clockTick),
    [items, clockTick],
  );

  const alertsBySampleId = useMemo(
    () => indexAlertsBySampleId(slaAlerts),
    [slaAlerts],
  );

  const jumpToSampleById = useCallback((sampleId: string) => {
    const target = itemsRef.current.find((i) => i.id === sampleId);
    if (!target) return;
    setActiveBrand(target.brand);
    setActiveCategory(target.category);
    setSearchQuery('');
    setStatusFilter('all');
    setExpandedIds((prev) => {
      const next = new Set(prev);
      next.add(target.id);
      return next;
    });
    setAlertsModalOpen(false);
    window.setTimeout(() => {
      const el = document.getElementById(`sample-card-${target.id}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 120);
  }, []);

  const handleJumpToAlertSample = useCallback(
    (alert: SlaAlert) => {
      jumpToSampleById(alert.sampleId);
    },
    [jumpToSampleById],
  );

  useEffect(() => {
    void registerNotificationServiceWorker();

    const intervalId = window.setInterval(() => {
      setClockTick(Date.now());
    }, 5 * 60 * 1000);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        setClockTick(Date.now());
        setPushPermission(getNotificationPermission());
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    const handleSwMessage = (event: MessageEvent) => {
      if (event.data?.type === 'FOCUS_SLA_SAMPLE' && typeof event.data.sampleId === 'string') {
        jumpToSampleById(event.data.sampleId);
      }
    };
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', handleSwMessage);
    }

    let permStatus: PermissionStatus | null = null;
    const handlePermChange = () => {
      const updated = getNotificationPermission();
      setPushPermission(updated);
      if (updated === 'granted') {
        setPushEnabled(true);
        savePushEnabledPreference(true);
      }
    };
    if ('permissions' in navigator && typeof navigator.permissions.query === 'function') {
      void navigator.permissions
        .query({ name: 'notifications' as PermissionName })
        .then((status) => {
          permStatus = status;
          status.addEventListener('change', handlePermChange);
        })
        .catch(() => {
          // Ignore browsers that do not support notifications permission query
        });
    }

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', handleSwMessage);
      }
      if (permStatus) {
        permStatus.removeEventListener('change', handlePermChange);
      }
    };
  }, [jumpToSampleById]);

  useEffect(() => {
    if (pushPermission !== 'granted' || !pushEnabled || slaAlerts.length === 0) {
      return;
    }
    void dispatchSlaPushNotifications(slaAlerts);
  }, [slaAlerts, pushPermission, pushEnabled]);

  const handleEnablePush = async () => {
    const nextPermission = await requestPushNotificationPermission();
    setPushPermission(nextPermission);
    if (nextPermission === 'granted') {
      setPushEnabled(true);
      savePushEnabledPreference(true);
      if (slaAlerts.length > 0) {
        await dispatchSlaPushNotifications(slaAlerts, true);
      } else {
        await sendTestPushNotification(0);
      }
      showToast('Push notifications enabled for SLA alerts', 'success');
    } else if (nextPermission === 'denied') {
      showToast('Notifications blocked in browser settings', 'error');
    } else if (nextPermission === 'unsupported') {
      showToast('This browser does not support push notifications', 'info');
    }
  };

  const handleRecheckPermission = () => {
    const current = getNotificationPermission();
    setPushPermission(current);
    if (current === 'granted') {
      setPushEnabled(true);
      savePushEnabledPreference(true);
      void registerNotificationServiceWorker();
      showToast('Push notifications are now enabled', 'success');
    } else if (current === 'default') {
      void handleEnablePush();
    } else if (current === 'denied') {
      showToast('Still blocked — allow Notifications in Site Settings and tap Check Again', 'info');
    }
  };

  const handleTogglePushEnabled = (enabled: boolean) => {
    setPushEnabled(enabled);
    savePushEnabledPreference(enabled);
    showToast(
      enabled ? 'Push notifications resumed' : 'Push notifications muted',
      'info',
    );
  };

  const handleSendTestPush = async () => {
    const sent = await sendTestPushNotification(slaAlerts.length);
    if (sent) {
      showToast('Sent test push notification', 'success');
    } else {
      showToast('Enable notification permission to receive push alerts', 'info');
    }
  };

  const handleChangeOrganizeMode = (nextMode: OrganizeMode) => {
    setOrganizeMode(nextMode);
    setCollapsedGroups(new Set());
    try {
      localStorage.setItem(ORGANIZE_MODE_KEY, nextMode);
    } catch {
      // Ignore storage errors
    }
  };

  const handleToggleGroupCollapse = (groupKey: string) => {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(groupKey)) next.delete(groupKey);
      else next.add(groupKey);
      return next;
    });
  };

  const handleToggleSelectGroup = (groupItems: SampleItem[]) => {
    const ids = groupItems.map((i) => i.id);
    const allInGroupSelected = ids.length > 0 && ids.every((id) => selectedIds.has(id));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allInGroupSelected) {
        ids.forEach((id) => next.delete(id));
      } else {
        ids.forEach((id) => next.add(id));
      }
      return next;
    });
  };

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
    showToast(`Active merchandiser: ${name}`, 'success');
  };

  const handleToggleSelect = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handleToggleSelectAll = () => {
    if (allVisibleSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(visibleItems.map((i) => i.id)));
    }
  };

  const handleToggleExpand = useCallback((id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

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

    const { nextActivity, nextLog } = commitState(
      (prev) => prev.map((item) => (item.id === itemId ? updatedItem : item)),
      `${actor} ${checked ? 'completed' : 'unchecked'} "${stageLabel}" on ${target.pc9}`,
      {
        actionType: checked ? 'stage_done' : 'stage_undo',
        brand: target.brand,
        category: target.category,
        pc9: target.pc9,
      },
    );

    runCloudWrite(async () => {
      await updateSampleProgressInCloud(workspaceId, updatedItem);
      if (nextActivity) {
        await updateWorkspaceActivityInCloud(workspaceId, nextActivity);
      }
      if (nextLog) {
        await recordActivityLogInCloud(workspaceId, nextLog);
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

    const { nextActivity, nextLog } = commitState(
      (prev) => prev.map((item) => (item.id === itemId ? updatedItem : item)),
      `${actor} saved AWB ${awbValue || '(cleared)'} for ${target.pc9}`,
      {
        actionType: 'awb',
        brand: target.brand,
        category: target.category,
        pc9: target.pc9,
      },
    );

    runCloudWrite(async () => {
      await updateSampleProgressInCloud(workspaceId, updatedItem);
      if (nextActivity) {
        await updateWorkspaceActivityInCloud(workspaceId, nextActivity);
      }
      if (nextLog) {
        await recordActivityLogInCloud(workspaceId, nextLog);
      }
    });

    showToast(
      hasAwb ? `Saved AWB ${awbValue} on ${target.pc9}` : `Cleared AWB on ${target.pc9}`,
      'success',
    );
  };

  const handleUploadDhlPdfForSample = async (itemId: string, file: File) => {
    const target = itemsRef.current.find((i) => i.id === itemId);
    if (!target) return;
    try {
      const extracted = await extractDhlAwbFromPdfFile(file);
      const actor = currentUser || 'Team';
      const timestamp = nowLocalInput();
      const stageTimestamp = extracted.shipmentDate
        ? `${extracted.shipmentDate}T12:00`
        : timestamp;

      const nextStages: SampleItem['stages'] = {
        ...target.stages,
        awb: {
          checked: true,
          date: target.stages.awb?.date || stageTimestamp,
          updatedBy: actor,
        },
      };

      if (
        extracted.shipmentDate &&
        nextStages.sending_date &&
        !nextStages.sending_date.checked
      ) {
        nextStages.sending_date = {
          checked: true,
          date: stageTimestamp,
          updatedBy: actor,
        };
      }

      const updatedItem: SampleItem = {
        ...target,
        awbNumber: extracted.awbNumber,
        lastUpdatedBy: actor,
        lastUpdatedAt: timestamp,
        stages: nextStages,
      };

      const { nextActivity, nextLog } = commitState(
        (prev) => prev.map((item) => (item.id === itemId ? updatedItem : item)),
        `${actor} extracted DHL AWB ${extracted.awbNumber} from PDF for ${target.pc9}`,
        {
          actionType: 'dhl_pdf',
          brand: target.brand,
          category: target.category,
          pc9: target.pc9,
        },
      );

      runCloudWrite(async () => {
        await updateSampleProgressInCloud(workspaceId, updatedItem);
        if (nextActivity) {
          await updateWorkspaceActivityInCloud(workspaceId, nextActivity);
        }
        if (nextLog) {
          await recordActivityLogInCloud(workspaceId, nextLog);
        }
      });

      showToast(
        `Extracted DHL AWB ${extracted.formattedAwb} on ${target.pc9}${
          extracted.shipmentDate ? ` · Shipped ${extracted.shipmentDate}` : ''
        }`,
        'success',
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Unable to extract DHL AWB from PDF.',
        'error',
      );
    }
  };

  const handleBulkApplyStage = (stageId: string) => {
    const idsToUpdate = visibleItems
      .filter((i) => selectedIds.has(i.id))
      .map((i) => i.id);
    if (idsToUpdate.length === 0) {
      showToast('Select at least one sample first to mark a stage done.', 'info');
      return;
    }

    const idSet = new Set(idsToUpdate);
    const stageLabel =
      activeStages.find((s) => s.id === stageId)?.label || stageId;
    const timestamp = nowLocalInput();
    const actor = currentUser || 'Team';

    const changedItems: SampleItem[] = [];
    const { nextActivity, nextLog } = commitState(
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
      {
        actionType: 'bulk_stage',
        brand: activeBrand,
        category: activeCategoryConfig.id,
        pc9: changedItems[0]?.pc9 ?? '',
      },
    );

    runCloudWrite(async () => {
      await bulkUpdateSamplesProgressInCloud(workspaceId, changedItems);
      if (nextActivity) {
        await updateWorkspaceActivityInCloud(workspaceId, nextActivity);
      }
      if (nextLog) {
        await recordActivityLogInCloud(workspaceId, nextLog);
      }
    });

    setSelectedIds(new Set());
    showToast(`Marked "${stageLabel}" done on ${idsToUpdate.length} samples`, 'success');
  };

  const handleSaveSample = (payload: NewSamplePayload, editingId?: string) => {
    const actor = currentUser || 'Team';
    const timestamp = nowLocalInput();

    if (editingId) {
      const existing = items.find((i) => i.id === editingId);
      if (!existing) {
        setEditingItem(null);
        return;
      }

      const nextStages = mergeStagesForCategory(
        payload.brand,
        payload.category,
        existing.stages,
      );
      if (payload.awbNumber && nextStages.awb && !nextStages.awb.checked) {
        nextStages.awb = {
          checked: true,
          date: nextStages.awb.date || timestamp,
          updatedBy: actor,
        };
      }

      const updatedItem: SampleItem = {
        ...existing,
        brand: payload.brand,
        category: payload.category,
        pc5: payload.pc5,
        pc9: payload.pc9,
        gender: payload.gender,
        color: payload.color,
        fabric: payload.fabric,
        faCode: payload.faCode || extractFaCode(payload.fabric),
        sampleType: payload.sampleType,
        size: payload.size,
        qty: payload.qty,
        deadline: payload.deadline,
        merchandiser: payload.merchandiser,
        awbNumber: payload.awbNumber,
        stages: nextStages,
        lastUpdatedBy: actor,
        lastUpdatedAt: timestamp,
      };

      const { nextActivity, nextLog } = commitState(
        (prev) => prev.map((item) => (item.id === editingId ? updatedItem : item)),
        `${actor} edited details for ${payload.pc9}`,
        {
          actionType: 'sample_edit',
          brand: payload.brand,
          category: payload.category,
          pc9: payload.pc9,
        },
      );

      runCloudWrite(async () => {
        await updateSampleDetailsInCloud(workspaceId, updatedItem);
        if (nextActivity) {
          await updateWorkspaceActivityInCloud(workspaceId, nextActivity);
        }
        if (nextLog) {
          await recordActivityLogInCloud(workspaceId, nextLog);
        }
      });

      setActiveBrand(payload.brand);
      setActiveCategory(payload.category);
      setEditingItem(null);
      showToast(`Updated ${payload.pc9}`, 'success');
      return;
    }

    const newId = `man_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const baseStages = buildEmptyStages(payload.brand, payload.category);
    if (payload.awbNumber && baseStages.awb) {
      baseStages.awb = { checked: true, date: timestamp, updatedBy: actor };
    }

    const newItem: SampleItem = {
      id: newId,
      brand: payload.brand,
      category: payload.category,
      pc5: payload.pc5,
      pc9: payload.pc9,
      gender: payload.gender,
      color: payload.color,
      fabric: payload.fabric,
      faCode: payload.faCode || extractFaCode(payload.fabric),
      sampleType: payload.sampleType,
      size: payload.size,
      qty: payload.qty,
      deadline: payload.deadline,
      merchandiser: payload.merchandiser,
      awbNumber: payload.awbNumber,
      stages: baseStages,
      lastUpdatedBy: actor,
      lastUpdatedAt: timestamp,
    };

    const { nextActivity, nextLog } = commitState(
      (prev) => [newItem, ...prev],
      `${actor} added sample ${payload.pc9}`,
      {
        actionType: 'sample_add',
        brand: payload.brand,
        category: payload.category,
        pc9: payload.pc9,
      },
    );

    const sortOrder = Math.max(1, 500000 - Math.floor(Date.now() / 1000) % 400000);
    runCloudWrite(async () => {
      await createSampleInCloud(workspaceId, SHARED_OWNER_ID, newItem, sortOrder);
      if (nextActivity) {
        await updateWorkspaceActivityInCloud(workspaceId, nextActivity);
      }
      if (nextLog) {
        await recordActivityLogInCloud(workspaceId, nextLog);
      }
    });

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
    const { nextActivity, nextLog } = commitState(
      (prev) => prev.filter((item) => item.id !== id),
      `${actor} removed sample ${target.pc9}`,
      {
        actionType: 'sample_delete',
        brand: target.brand,
        category: target.category,
        pc9: target.pc9,
      },
    );

    runCloudWrite(async () => {
      await deleteSampleInCloud(workspaceId, id);
      if (nextActivity) {
        await updateWorkspaceActivityInCloud(workspaceId, nextActivity);
      }
      if (nextLog) {
        await recordActivityLogInCloud(workspaceId, nextLog);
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
      const parsed = await parseExcelWorkbookForReview(file, items, actor);
      setPendingImportReview(parsed);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Unable to parse Excel file.',
        'error',
      );
    }
  };

  const handleConfirmImportReview = (drafts: ReviewDraftItem[], fileName: string) => {
    const actor = currentUser || 'Team';
    const sortedDrafts = sortDraftsDateWise(drafts);
    const newItems = buildSampleItemsFromDrafts(sortedDrafts, actor);
    if (newItems.length === 0) {
      showToast('Select at least one row with a PC9 code to add.', 'info');
      return;
    }

    const firstImported = newItems[0];
    const { nextActivity, nextLog } = commitState(
      (prev) => [...newItems, ...prev],
      `${actor} imported ${newItems.length} samples from ${fileName}`,
      {
        actionType: 'excel_import',
        brand: firstImported?.brand ?? '',
        category: firstImported?.category ?? '',
        pc9: firstImported?.pc9 ?? '',
      },
    );

    const startSort = Math.max(1, 400000 - newItems.length * 10);
    runCloudWrite(async () => {
      await batchCreateSamplesInCloud(
        workspaceId,
        SHARED_OWNER_ID,
        newItems,
        startSort,
        false,
      );
      if (nextActivity) {
        await updateWorkspaceActivityInCloud(workspaceId, nextActivity);
      }
      if (nextLog) {
        await recordActivityLogInCloud(workspaceId, nextLog);
      }
    });
    if (firstImported) {
      setActiveBrand(firstImported.brand);
      setActiveCategory(firstImported.category);
    }
    setPendingImportReview(null);
    setUploadOpen(false);
    showToast(`Added ${newItems.length} reviewed samples from ${fileName}`, 'success');
  };

  const handleExportView = async () => {
    try {
      const exportedCount = await exportCategoryToExcel(
        items,
        activeBrand,
        activeCategoryConfig.id,
      );
      if (exportedCount === 0) {
        showToast('No samples in this category to export.', 'info');
      } else {
        showToast(`Exported ${exportedCount} samples to Excel`, 'success');
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Unable to export Excel file.',
        'error',
      );
    }
  };

  const handleDownloadTemplate = async () => {
    try {
      await downloadRequisitionTemplate();
      showToast('Downloaded sample requisition template', 'success');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Unable to download Excel template.',
        'error',
      );
    }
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

  const handleEditCardItem = useCallback((target: SampleItem) => {
    setEditingItem(target);
  }, []);

  const handleRequestDeleteItem = useCallback((id: string) => {
    const found = itemsRef.current.find((i) => i.id === id) || null;
    setDeleteTarget(found);
  }, []);

  const handleDragStartCard = useCallback((id: string) => {
    setDraggedId(id);
  }, []);

  const handleDragOverCard = useCallback((id: string) => {
    setDragOverId(id);
  }, []);

  const handleDragEndCard = useCallback(() => {
    setDraggedId(null);
    setDragOverId(null);
  }, []);

  const handleDropOnItem = (targetId: string) => {
    if (!draggedId || draggedId === targetId) {
      setDraggedId(null);
      setDragOverId(null);
      return;
    }
    const { nextItems } = commitState((prev) =>
      reorderSampleItems(prev, draggedId, targetId),
    );
    if (organizeMode !== 'custom') {
      handleChangeOrganizeMode('custom');
    }
    runCloudWrite(async () => {
      await updateSamplesSortOrderInCloud(workspaceId, nextItems);
    });
    setDraggedId(null);
    setDragOverId(null);
    showToast('Sample order updated', 'info');
  };

  const handleJumpToDeadlineGroup = (groupKey: string) => {
    if (organizeMode !== 'date') {
      handleChangeOrganizeMode('date');
    }
    setSearchQuery('');
    setStatusFilter('all');
    setCollapsedGroups((prev) => {
      if (!prev.has(groupKey)) return prev;
      const next = new Set(prev);
      next.delete(groupKey);
      return next;
    });
    window.setTimeout(() => {
      const el = document.querySelector(`[data-testid="sample-group-${groupKey}"]`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 100);
  };

  const latestHandlersRef = useRef({
    handleToggleStage,
    handleUpdateStageDate,
    handleSaveAwb,
    handleUploadDhlPdfForSample,
    handleDropOnItem,
    handleJumpToDeadlineGroup,
  });
  latestHandlersRef.current = {
    handleToggleStage,
    handleUpdateStageDate,
    handleSaveAwb,
    handleUploadDhlPdfForSample,
    handleDropOnItem,
    handleJumpToDeadlineGroup,
  };

  const stableToggleStage = useCallback(
    (itemId: string, stageId: string, checked: boolean) =>
      latestHandlersRef.current.handleToggleStage(itemId, stageId, checked),
    [],
  );
  const stableUpdateStageDate = useCallback(
    (itemId: string, stageId: string, dateValue: string) =>
      latestHandlersRef.current.handleUpdateStageDate(itemId, stageId, dateValue),
    [],
  );
  const stableSaveAwb = useCallback(
    (itemId: string, awbValue: string) =>
      latestHandlersRef.current.handleSaveAwb(itemId, awbValue),
    [],
  );
  const stableUploadDhlPdf = useCallback(
    (itemId: string, file: File) =>
      latestHandlersRef.current.handleUploadDhlPdfForSample(itemId, file),
    [],
  );
  const stableDropOnItem = useCallback(
    (targetId: string) => latestHandlersRef.current.handleDropOnItem(targetId),
    [],
  );
  const stableJumpToDeadlineGroup = useCallback(
    (groupKey: string) => latestHandlersRef.current.handleJumpToDeadlineGroup(groupKey),
    [],
  );

  const showGllDashboard =
    activeBrand === 'levis' && activeCategoryConfig.id === 'gll_lf_ms';

  return (
    <div className="min-h-screen liquid-canvas text-slate-900 dark:text-slate-50 pb-44 md:pb-24">
      <TopBar
        activeBrand={activeBrand}
        items={items}
        currentUser={currentUser}
        cloudConnected={cloudReady}
        uploadOpen={uploadOpen}
        theme={theme}
        alertCount={slaAlerts.length}
        onToggleTheme={handleToggleTheme}
        onSelectBrand={handleSelectBrand}
        onOpenAlerts={() => setAlertsModalOpen(true)}
        onOpenSync={() => setSyncModalOpen(true)}
        onOpenUserModal={() => setNameModalOpen(true)}
        onToggleUpload={() => setUploadOpen((prev) => !prev)}
      />

      <main className="max-w-7xl mx-auto px-3 sm:px-6 pt-4 sm:pt-6 space-y-4 sm:space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3.5 border-b border-slate-900/8 dark:border-white/10 pb-3.5 sm:pb-4">
          <div className="min-w-0">
            <h1 className="text-lg sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50 truncate">
              {brandConfig.name} — {activeCategoryConfig.name}
            </h1>
          </div>

          <div
            role="tablist"
            aria-label={`${brandConfig.name} sampling categories`}
            className="flex flex-nowrap sm:flex-wrap items-center gap-1.5 overflow-x-auto no-scrollbar -mx-3 px-3 sm:mx-0 sm:px-0 pb-0.5 sm:pb-0"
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
                  className={`liquid-btn min-h-[40px] sm:min-h-0 px-3.5 py-2 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 flex items-center gap-2 cursor-pointer ${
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

        {uploadOpen && (
          <Suspense fallback={null}>
            <UploadRequisitionPanel
              isOpen={uploadOpen}
              onClose={() => setUploadOpen(false)}
              onFileSelected={handleExcelFile}
              onDownloadTemplate={() => void handleDownloadTemplate()}
            />
          </Suspense>
        )}

        {showGllDashboard ? (
          <Suspense
            fallback={
              <div className="liquid-surface rounded-2xl p-6 text-xs text-slate-500 dark:text-slate-400">
                Loading summary dashboard...
              </div>
            }
          >
            <GllSummaryDashboard items={items} />
          </Suspense>
        ) : (
          <GeneralSamplingDashboard
            items={items}
            brand={activeBrand}
            category={activeCategoryConfig.id}
            categoryName={activeCategoryConfig.name}
            nowMs={clockTick}
            onJumpToDeadlineGroup={stableJumpToDeadlineGroup}
          />
        )}

        <RecentActivitySection
          items={items}
          recentActivity={recentActivity}
          localLogs={localActivityLogs}
          workspaceId={workspaceId}
          cloudReady={cloudReady}
          activeBrand={activeBrand}
          activeCategory={activeCategoryConfig.id}
          nowMs={clockTick}
        />

        <section
          aria-label="Filter and sample actions"
          className="liquid-surface rounded-2xl p-3 sm:p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 sm:gap-3"
        >
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-2.5 flex-1 min-w-0">
            <div className="relative flex-1 sm:max-w-md">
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
                className="w-full rounded-full border border-slate-900/10 dark:border-white/15 bg-white/70 dark:bg-slate-900/55 pl-9 pr-3.5 py-2.5 sm:py-2 text-sm sm:text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-900 transition-colors"
              />
            </div>

            <div className="grid grid-cols-[1fr_1fr_auto] sm:flex sm:flex-wrap items-center gap-2">
              <label htmlFor="organize-mode" className="sr-only">
                Organize samples by
              </label>
              <select
                id="organize-mode"
                value={organizeMode}
                onChange={(e) => handleChangeOrganizeMode(e.target.value as OrganizeMode)}
                className="min-w-0 min-h-[40px] sm:min-h-0 rounded-full border border-slate-900/10 dark:border-white/15 bg-white/75 dark:bg-slate-900/60 px-3 sm:px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <option value="date">Date-Wise (Deadline)</option>
                <option value="today_activity">Today’s Activity</option>
                <option value="pc5">Group by PC5</option>
                <option value="sample_type">Group by Sample Type</option>
                <option value="merchandiser">Group by Merchandiser</option>
                <option value="custom">Custom Order (Drag)</option>
              </select>

              <label htmlFor="status-filter" className="sr-only">
                Filter by completion status
              </label>
              <select
                id="status-filter"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
                className="min-w-0 min-h-[40px] sm:min-h-0 rounded-full border border-slate-900/10 dark:border-white/15 bg-white/75 dark:bg-slate-900/60 px-3 sm:px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <option value="all">All Statuses</option>
                <option value="in_progress">In Progress</option>
                <option value="pending">Not Started</option>
                <option value="completed">Completed</option>
              </select>

              <label className="liquid-btn min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-full border border-slate-900/10 dark:border-white/15 bg-white/75 dark:bg-white/10 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap select-none">
                <input
                  type="checkbox"
                  checked={allVisibleSelected}
                  onChange={handleToggleSelectAll}
                  aria-label="Select all visible samples"
                  className="w-4 h-4 sm:w-3.5 sm:h-3.5 rounded border-slate-300 dark:border-slate-600 accent-slate-900 dark:accent-white cursor-pointer"
                />
                <span>All</span>
              </label>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleExportView()}
              className="liquid-btn min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-2 rounded-full text-xs font-semibold border border-slate-900/10 dark:border-white/15 bg-white/75 dark:bg-white/10 text-slate-700 dark:text-slate-100 hover:bg-white dark:hover:bg-white/15 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-slate-500 dark:text-slate-300 shrink-0" aria-hidden="true" />
              <span>Export</span>
            </button>

            <button
              type="button"
              onClick={() => setAddModalOpen(true)}
              className="liquid-btn min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2 rounded-full text-xs font-semibold bg-slate-900/90 dark:bg-white/95 text-white dark:text-slate-950 hover:bg-slate-900 dark:hover:bg-white shadow-sm whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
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
          ) : organizeMode === 'custom' ? (
            visibleItems.map((item) => (
              <SampleCard
                key={item.id}
                item={item}
                alerts={alertsBySampleId.get(item.id) ?? EMPTY_ALERTS}
                isSelected={selectedIds.has(item.id)}
                isExpanded={expandedIds.has(item.id)}
                isDragTarget={dragOverId === item.id && draggedId !== item.id}
                onToggleSelect={handleToggleSelect}
                onToggleExpand={handleToggleExpand}
                onToggleStage={stableToggleStage}
                onUpdateStageDate={stableUpdateStageDate}
                onSaveAwb={stableSaveAwb}
                onUploadDhlPdf={stableUploadDhlPdf}
                onEditItem={handleEditCardItem}
                onDeleteItem={handleRequestDeleteItem}
                onDragStart={handleDragStartCard}
                onDragOverItem={handleDragOverCard}
                onDropOnItem={stableDropOnItem}
                onDragEnd={handleDragEndCard}
              />
            ))
          ) : (
            <div className="space-y-4">
              {groupedSamples.map((group) => {
                const selectedInGroup = group.items.filter((i) => selectedIds.has(i.id)).length;
                const allInGroupSelected =
                  group.items.length > 0 && selectedInGroup === group.items.length;
                const someInGroupSelected = selectedInGroup > 0;

                return (
                  <SampleGroupSection
                    key={group.key}
                    group={group}
                    mode={organizeMode}
                    isCollapsed={collapsedGroups.has(group.key)}
                    allSelected={allInGroupSelected}
                    someSelected={someInGroupSelected}
                    onToggleCollapse={() => handleToggleGroupCollapse(group.key)}
                    onToggleSelectGroup={() => handleToggleSelectGroup(group.items)}
                  >
                    {group.items.map((item) => (
                      <SampleCard
                        key={item.id}
                        item={item}
                        alerts={alertsBySampleId.get(item.id) ?? EMPTY_ALERTS}
                        isSelected={selectedIds.has(item.id)}
                        isExpanded={expandedIds.has(item.id)}
                        isDragTarget={dragOverId === item.id && draggedId !== item.id}
                        onToggleSelect={handleToggleSelect}
                        onToggleExpand={handleToggleExpand}
                        onToggleStage={stableToggleStage}
                        onUpdateStageDate={stableUpdateStageDate}
                        onSaveAwb={stableSaveAwb}
                        onUploadDhlPdf={stableUploadDhlPdf}
                        onEditItem={handleEditCardItem}
                        onDeleteItem={handleRequestDeleteItem}
                        onDragStart={handleDragStartCard}
                        onDragOverItem={handleDragOverCard}
                        onDropOnItem={stableDropOnItem}
                        onDragEnd={handleDragEndCard}
                      />
                    ))}
                  </SampleGroupSection>
                );
              })}
            </div>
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

      {(addModalOpen || Boolean(editingItem)) && (
        <Suspense fallback={null}>
          <AddSampleModal
            isOpen={addModalOpen || Boolean(editingItem)}
            editingItem={editingItem}
            defaultBrand={activeBrand}
            defaultCategory={activeCategoryConfig.id}
            defaultMerchandiser={currentUser}
            onClose={() => {
              setAddModalOpen(false);
              setEditingItem(null);
            }}
            onSubmit={handleSaveSample}
          />
        </Suspense>
      )}

      {Boolean(pendingImportReview) && (
        <Suspense fallback={null}>
          <ImportReviewModal
            reviewData={pendingImportReview}
            existingItems={items}
            currentUser={currentUser}
            onCancel={() => setPendingImportReview(null)}
            onConfirmImport={handleConfirmImportReview}
          />
        </Suspense>
      )}

      {syncModalOpen && (
        <Suspense fallback={null}>
          <SyncSettingsModal
            isOpen={syncModalOpen}
            cloudConnected={cloudReady}
            workspaceId={workspaceId}
            sampleCount={items.length}
            syncBusy={syncBusy}
            onClose={() => setSyncModalOpen(false)}
            onPushLocalToCloud={handlePushLocalToCloud}
            onSwitchWorkspace={handleSwitchWorkspace}
            onDownloadBackup={handleDownloadBackup}
          />
        </Suspense>
      )}

      {Boolean(deleteTarget) && (
        <Suspense fallback={null}>
          <DeleteConfirmModal
            item={deleteTarget}
            onCancel={() => setDeleteTarget(null)}
            onConfirm={handleConfirmDelete}
          />
        </Suspense>
      )}

      {alertsModalOpen && (
        <Suspense fallback={null}>
          <AlertsDrawerModal
            isOpen={alertsModalOpen}
            alerts={slaAlerts}
            pushPermission={pushPermission}
            pushEnabled={pushEnabled}
            onClose={() => setAlertsModalOpen(false)}
            onEnablePush={handleEnablePush}
            onRecheckPermission={handleRecheckPermission}
            onTogglePushEnabled={handleTogglePushEnabled}
            onSendTestPush={handleSendTestPush}
            onJumpToSample={handleJumpToAlertSample}
          />
        </Suspense>
      )}

      <div
        aria-live="polite"
        className="fixed bottom-20 md:bottom-5 right-4 z-50 flex flex-col gap-2 pointer-events-none max-w-[calc(100vw-2rem)]"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`px-4 py-2.5 rounded-full text-xs font-semibold pointer-events-auto ${
              toast.type === 'error'
                ? 'bg-rose-600 text-white shadow-lg border border-rose-400/30'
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
