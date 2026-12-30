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
  ChevronDown,
  ChevronUp,
  Download,
  FileUp,
  Mail,
  Plus,
  Search,
  SlidersHorizontal,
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
  applyBulkEditToSamples,
  applyBulkStageUpdateToSamples,
  BRANDS,
  buildEmptyStages,
  buildSampleItemsFromDrafts,
  createSeedItems,
  DEFAULT_WORKSPACE_ID,
  extractFaCode,
  filterSamples,
  formatShortDate,
  getInitialVisibleCardLimit,
  getSampleTypeFilterOptions,
  getSeasonFilterOptions,
  getStagesFor,
  getStatusFilterDisplayLabel,
  getStatusFilterOptions,
  groupAndOrganizeSamples,
  isGeneralNoAwbSample,
  isGeneralSealerOrFitSample,
  isGllLfGdPdReviewSample,
  isGllLfMsClusterSample,
  isProtoReviewSample,
  mergeStagesForCategory,
  nowLocalInput,
  paginateSampleGroups,
  reorderSampleItems,
  sanitizeWorkspaceId,
  sortDraftsDateWise,
  STAGES_GENERAL_NO_AWB,
  STAGES_GENERAL_SEALER_FIT_ALL,
  STAGES_GLL_LF_GD_PD_ALL,
  STAGES_GLL_LF_MS_CLUSTER_NO_REVIEW,
  STAGES_PROTO_ALL,
  type BulkEditSamplePatch,
  type BulkStageUpdatePatch,
  type ReviewDraftItem,
} from './utils/samplingDomain';
import {
  applyBatchDhlAssignments,
  type BatchDhlAssignmentInput,
} from './utils/dhlBatchMatcher';
import {
  isOutlookSummaryCategory,
  type OutlookLaunchMode,
} from './utils/outlookSummary';
import type { ParsedWorkbookForReview } from './utils/excelService';
import { TopBar } from './components/TopBar';
import { RecentActivitySection } from './components/RecentActivitySection';
import { QuickFilterBar } from './components/QuickFilterBar';
import { SampleCard } from './components/SampleCard';
import { SampleGroupSection } from './components/SampleGroupSection';
import { NameGateModal } from './components/NameGateModal';
import type { NewSamplePayload } from './components/AddSampleModal';
import { BulkActionBar } from './components/BulkActionBar';
import {
  applyQuickFilter,
  getQuickFilterLabel,
  getQuickFilterOptions,
  type QuickFilterId,
} from './utils/quickFilters';
import {
  isValidSortOption,
  SAMPLE_SORT_OPTIONS,
  sortSampleGroups,
  sortSampleItems,
  type SampleSortOption,
} from './utils/sampleSorting';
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

let firestoreSyncPromise: Promise<typeof import('./utils/firestoreSync')> | null = null;
function loadFirestoreSync() {
  if (!firestoreSyncPromise) {
    firestoreSyncPromise = import('./utils/firestoreSync');
  }
  return firestoreSyncPromise;
}

let excelServicePromise: Promise<typeof import('./utils/excelService')> | null = null;
function loadExcelService() {
  if (!excelServicePromise) {
    excelServicePromise = import('./utils/excelService');
  }
  return excelServicePromise;
}

const GeneralSamplingDashboard = lazy(() =>
  import('./components/GeneralSamplingDashboard').then((m) => ({
    default: m.GeneralSamplingDashboard,
  })),
);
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
const BulkEditModal = lazy(() =>
  import('./components/BulkEditModal').then((m) => ({
    default: m.BulkEditModal,
  })),
);
const OutlookSummaryModal = lazy(() =>
  import('./components/OutlookSummaryModal').then((m) => ({
    default: m.OutlookSummaryModal,
  })),
);
const BatchDhlUploadModal = lazy(() =>
  import('./components/BatchDhlUploadModal').then((m) => ({
    default: m.BatchDhlUploadModal,
  })),
);

const EMPTY_ALERTS: SlaAlert[] = [];

const STORAGE_KEY = 'dekko_sampling_tracker_v2';
const USER_KEY = 'dekko_sampling_user';
const WORKSPACE_KEY = 'dekko_sampling_workspace_id';
const THEME_KEY = 'dekko_sampling_theme';
const ORGANIZE_MODE_KEY = 'dekko_organize_mode_v1';
const SORT_MODE_KEY = 'dekko_sort_mode_v1';
const FILTER_PANEL_COLLAPSED_KEY = 'dekko_filter_panel_collapsed_v1';
const ACTIVITY_HISTORY_KEY = 'dekko_activity_history_v1';
const CHANNEL_NAME = 'dekko_sampling_sync';
const SHARED_OWNER_ID = 'dekko_team';
const MAX_LOCAL_ACTIVITY_LOGS = 120;
function isLiteOrCompactDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = navigator as Navigator & {
    deviceMemory?: number;
    connection?: { saveData?: boolean; effectiveType?: string };
  };
  const saveData = Boolean(nav.connection?.saveData);
  const slowNet =
    nav.connection?.effectiveType === 'slow-2g' ||
    nav.connection?.effectiveType === '2g' ||
    nav.connection?.effectiveType === '3g';
  const lowMem =
    typeof nav.deviceMemory === 'number' && nav.deviceMemory > 0 && nav.deviceMemory <= 2;
  return window.innerWidth < 640 || lowMem || saveData || slowNet;
}

function getCardPageIncrement(): number {
  return isLiteOrCompactDevice() ? 12 : 24;
}

function getInitialCardBudget(): number {
  if (typeof window === 'undefined') return 28;
  const devMem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  return getInitialVisibleCardLimit(window.innerWidth < 640, devMem);
}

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

function loadInitialSortOption(): SampleSortOption {
  try {
    const saved = localStorage.getItem(SORT_MODE_KEY);
    if (isValidSortOption(saved)) {
      return saved;
    }
  } catch {
    // Ignore storage errors
  }
  return 'default';
}

function loadInitialFilterPanelCollapsed(): boolean {
  try {
    const saved = localStorage.getItem(FILTER_PANEL_COLLAPSED_KEY);
    if (saved === 'true') return true;
    if (saved === 'false') return false;
  } catch {
    // Ignore storage errors
  }
  return isLiteOrCompactDevice();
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
      if (Array.isArray(parsed)) return parsed.slice(0, MAX_LOCAL_ACTIVITY_LOGS);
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
  const [sampleTypeFilter, setSampleTypeFilter] = useState<string>('all');
  const [seasonFilter, setSeasonFilter] = useState<string>('all');
  const [quickFilter, setQuickFilter] = useState<QuickFilterId>('all');
  const [sortOption, setSortOption] = useState<SampleSortOption>(() =>
    loadInitialSortOption(),
  );
  const [organizeMode, setOrganizeMode] = useState<OrganizeMode>(() =>
    loadInitialOrganizeMode(),
  );
  const [filterPanelCollapsed, setFilterPanelCollapsed] = useState<boolean>(() =>
    loadInitialFilterPanelCollapsed(),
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
  const [bulkEditModalOpen, setBulkEditModalOpen] = useState(false);
  const [bulkEditInitialTab, setBulkEditInitialTab] = useState<'details' | 'stage_dates'>('details');
  const [outlookSummaryModalOpen, setOutlookSummaryModalOpen] = useState(false);
  const [batchDhlModalOpen, setBatchDhlModalOpen] = useState(false);
  const [pushPermission, setPushPermission] = useState<NotificationPermissionState>(() =>
    getNotificationPermission(),
  );
  const [pushEnabled, setPushEnabled] = useState<boolean>(() =>
    loadPushEnabledPreference(),
  );
  const [clockTick, setClockTick] = useState<number>(() => Date.now());
  const [visibleCardLimit, setVisibleCardLimit] = useState<number>(() =>
    getInitialCardBudget(),
  );
  const [pdfExtractingItemId, setPdfExtractingItemId] = useState<string | null>(null);

  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const channelRef = useRef<BroadcastChannel | null>(null);
  const sharedPdfInputRef = useRef<HTMLInputElement | null>(null);
  const pendingPdfItemIdRef = useRef<string | null>(null);
  const loadMoreSentinelRef = useRef<HTMLDivElement | null>(null);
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

  const persistTimerRef = useRef<number | null>(null);
  const pendingPersistRef = useRef<PersistedState | null>(null);

  const flushLocalPersist = useCallback(() => {
    if (persistTimerRef.current !== null) {
      window.clearTimeout(persistTimerRef.current);
      persistTimerRef.current = null;
    }
    const payload = pendingPersistRef.current;
    if (!payload) return;
    pendingPersistRef.current = null;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota errors
    }
  }, []);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushLocalPersist();
      }
    };
    window.addEventListener('pagehide', flushLocalPersist);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('pagehide', flushLocalPersist);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      flushLocalPersist();
    };
  }, [flushLocalPersist]);

  const persistLocal = useCallback(
    (nextItems: SampleItem[], nextActivity: RecentActivity | null) => {
      const payload: PersistedState = {
        items: nextItems,
        recentActivity: nextActivity,
      };
      pendingPersistRef.current = payload;
      if (channelRef.current) {
        try {
          channelRef.current.postMessage({ type: 'sync', payload });
        } catch {
          // Ignore closed channel
        }
      }
      if (persistTimerRef.current === null) {
        persistTimerRef.current = window.setTimeout(flushLocalPersist, 250);
      }
    },
    [flushLocalPersist],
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
          const updated = [nextLog, ...prev].slice(0, MAX_LOCAL_ACTIVITY_LOGS);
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
        const fsSync = await loadFirestoreSync();
        if (!active) return;
        const result = await fsSync.ensureSharedWorkspace(workspaceId, SHARED_OWNER_ID);
        if (!active) return;

        if (result.shouldSeed) {
          const seedSource =
            itemsRef.current.length > 0 ? itemsRef.current : createSeedItems();
          await fsSync.batchCreateSamplesInCloud(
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

    const winWithIdle = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    let timerId: number | null = null;
    let idleId: number | null = null;

    if (typeof winWithIdle.requestIdleCallback === 'function') {
      idleId = winWithIdle.requestIdleCallback(() => {
        void connectSharedWorkspace();
      }, { timeout: 220 });
    } else {
      timerId = window.setTimeout(() => {
        void connectSharedWorkspace();
      }, 60);
    }

    return () => {
      active = false;
      if (idleId !== null && typeof winWithIdle.cancelIdleCallback === 'function') {
        winWithIdle.cancelIdleCallback(idleId);
      }
      if (timerId !== null) {
        window.clearTimeout(timerId);
      }
    };
  }, [workspaceId]);

  useEffect(() => {
    if (!cloudReady || !workspaceId) return;

    let cancelled = false;
    let unsubMeta: (() => void) | null = null;
    let unsubSamples: (() => void) | null = null;

    void loadFirestoreSync().then((fsSync) => {
      if (cancelled) return;
      unsubMeta = fsSync.subscribeWorkspaceMeta(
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

      unsubSamples = fsSync.subscribeWorkspaceSamples(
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
    });

    return () => {
      cancelled = true;
      if (unsubMeta) unsubMeta();
      if (unsubSamples) unsubSamples();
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
      const fsSync = await loadFirestoreSync();
      const seedSource = items.length > 0 ? items : createSeedItems();
      await fsSync.ensureSharedWorkspace(workspaceId, SHARED_OWNER_ID);
      await fsSync.batchCreateSamplesInCloud(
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
      const fsSync = await loadFirestoreSync();
      await fsSync.ensureSharedWorkspace(cleaned, SHARED_OWNER_ID);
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

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const item of items) {
      if (item.brand !== activeBrand) continue;
      counts[item.category] = (counts[item.category] || 0) + 1;
    }
    return counts;
  }, [items, activeBrand]);

  const sampleTypeOptions = useMemo(
    () => getSampleTypeFilterOptions(items, activeBrand, activeCategoryConfig.id),
    [items, activeBrand, activeCategoryConfig.id],
  );

  const activeSampleTypeOption = useMemo(
    () =>
      sampleTypeOptions.find((option) => option.key === sampleTypeFilter) ||
      sampleTypeOptions[0],
    [sampleTypeOptions, sampleTypeFilter],
  );

  const seasonOptions = useMemo(
    () => getSeasonFilterOptions(items, activeBrand, activeCategoryConfig.id),
    [items, activeBrand, activeCategoryConfig.id],
  );

  const activeSeasonOption = useMemo(
    () =>
      seasonOptions.find((option) => option.key === seasonFilter) ||
      seasonOptions[0],
    [seasonOptions, seasonFilter],
  );

  const statusOptions = useMemo(
    () => getStatusFilterOptions(items, activeBrand, activeCategoryConfig.id),
    [items, activeBrand, activeCategoryConfig.id],
  );

  const effectiveStatusFilter: StatusFilter = useMemo(
    () =>
      statusOptions.some((option) => option.key === statusFilter)
        ? statusFilter
        : 'all',
    [statusOptions, statusFilter],
  );

  const hasActiveFilters =
    sampleTypeFilter !== 'all' ||
    seasonFilter !== 'all' ||
    effectiveStatusFilter !== 'all' ||
    quickFilter !== 'all' ||
    searchQuery.trim().length > 0;

  const activeDashboardFilterLabel = useMemo(() => {
    const parts: string[] = [];
    if (sampleTypeFilter !== 'all' && activeSampleTypeOption) {
      parts.push(activeSampleTypeOption.label);
    }
    if (seasonFilter !== 'all' && activeSeasonOption) {
      parts.push(activeSeasonOption.label);
    }
    if (effectiveStatusFilter !== 'all') {
      const statusLabel = getStatusFilterDisplayLabel(
        effectiveStatusFilter,
        activeBrand,
        activeCategoryConfig.id,
      );
      if (statusLabel) {
        parts.push(statusLabel);
      }
    }
    const quickLabel = getQuickFilterLabel(quickFilter);
    if (quickLabel) {
      parts.push(quickLabel);
    }
    if (deferredSearchQuery.trim()) {
      parts.push(`"${deferredSearchQuery.trim()}"`);
    }
    return parts.length > 0 ? parts.join(' · ') : null;
  }, [
    sampleTypeFilter,
    activeSampleTypeOption,
    seasonFilter,
    activeSeasonOption,
    effectiveStatusFilter,
    quickFilter,
    activeBrand,
    activeCategoryConfig.id,
    deferredSearchQuery,
  ]);

  const baseFilteredItems = useMemo(
    () =>
      filterSamples(
        items,
        activeBrand,
        activeCategoryConfig.id,
        deferredSearchQuery,
        effectiveStatusFilter,
        sampleTypeFilter,
        seasonFilter,
      ),
    [
      items,
      activeBrand,
      activeCategoryConfig.id,
      deferredSearchQuery,
      effectiveStatusFilter,
      sampleTypeFilter,
      seasonFilter,
    ],
  );

  const quickFilterOptions = useMemo(
    () => getQuickFilterOptions(baseFilteredItems, clockTick),
    [baseFilteredItems, clockTick],
  );

  const visibleItems = useMemo(
    () =>
      sortSampleItems(
        applyQuickFilter(baseFilteredItems, quickFilter, clockTick),
        sortOption,
      ),
    [baseFilteredItems, quickFilter, clockTick, sortOption],
  );

  const groupedSamples = useMemo(
    () =>
      sortSampleGroups(
        groupAndOrganizeSamples(visibleItems, organizeMode, clockTick),
        sortOption,
        organizeMode,
      ),
    [visibleItems, organizeMode, clockTick, sortOption],
  );

  const paginatedGroupResult = useMemo(
    () => paginateSampleGroups(groupedSamples, visibleCardLimit),
    [groupedSamples, visibleCardLimit],
  );

  const paginatedCustomItems = useMemo(
    () => visibleItems.slice(0, visibleCardLimit),
    [visibleItems, visibleCardLimit],
  );

  const viewTransitionKey = useMemo(
    () =>
      [
        activeBrand,
        activeCategoryConfig.id,
        effectiveStatusFilter,
        sampleTypeFilter,
        seasonFilter,
        quickFilter,
        sortOption,
        organizeMode,
        deferredSearchQuery.trim().toLowerCase(),
      ].join('|'),
    [
      activeBrand,
      activeCategoryConfig.id,
      effectiveStatusFilter,
      sampleTypeFilter,
      seasonFilter,
      quickFilter,
      sortOption,
      organizeMode,
      deferredSearchQuery,
    ],
  );

  const getStaggerClass = (index: number) =>
    `stagger-${Math.min(Math.max(0, Math.floor(index)), 10)}`;

  const renderedCardCount =
    organizeMode === 'custom'
      ? paginatedCustomItems.length
      : paginatedGroupResult.renderedCards;
  const hasMoreCards = renderedCardCount < visibleItems.length;

  const prevSearchRef = useRef(deferredSearchQuery);
  useEffect(() => {
    if (prevSearchRef.current !== deferredSearchQuery) {
      prevSearchRef.current = deferredSearchQuery;
      setVisibleCardLimit(getInitialCardBudget());
    }
  }, [deferredSearchQuery]);

  useEffect(() => {
    if (!hasMoreCards) return;
    const node = loadMoreSentinelRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisibleCardLimit((prev) => prev + getCardPageIncrement());
        }
      },
      { rootMargin: '320px 0px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMoreCards, renderedCardCount]);

  const visibleSelectedItems = useMemo(
    () => visibleItems.filter((item) => selectedIds.has(item.id)),
    [visibleItems, selectedIds],
  );
  const visibleSelectedCount = visibleSelectedItems.length;

  const activeStages = useMemo(() => {
    if (
      activeCategoryConfig.id === 'general' &&
      (sampleTypeFilter === 'sealer' ||
        sampleTypeFilter === 'fit' ||
        visibleSelectedItems.some((item) =>
          isGeneralSealerOrFitSample(item.brand, item.category, item.sampleType),
        ))
    ) {
      return STAGES_GENERAL_SEALER_FIT_ALL;
    }
    if (
      activeCategoryConfig.id === 'general' &&
      ((visibleSelectedItems.length > 0 &&
        visibleSelectedItems.every((item) =>
          isGeneralNoAwbSample(item.brand, item.category, item.sampleType),
        )) ||
        (visibleSelectedItems.length === 0 &&
          (['merchant', 'test', 'retest', 'development', 'sample_copy', 'counter'].includes(
            sampleTypeFilter,
          ) ||
            (visibleItems.length > 0 &&
              visibleItems.every((item) =>
                isGeneralNoAwbSample(item.brand, item.category, item.sampleType),
              )))))
    ) {
      return STAGES_GENERAL_NO_AWB;
    }
    if (
      activeCategoryConfig.id === 'proto' &&
      (visibleSelectedItems.length === 0 ||
        visibleSelectedItems.some((item) =>
          isProtoReviewSample(item.brand, item.category, item.sampleType),
        ))
    ) {
      return STAGES_PROTO_ALL;
    }
    if (activeBrand === 'levis' && activeCategoryConfig.id === 'gll_lf_ms') {
      if (
        sampleTypeFilter === 'gd_pd_copy' ||
        sampleTypeFilter === 'gll_gd_pd' ||
        sampleTypeFilter === 'lf_gd_pd' ||
        visibleSelectedItems.some((item) =>
          isGllLfGdPdReviewSample(item.brand, item.category, item.sampleType),
        )
      ) {
        return STAGES_GLL_LF_GD_PD_ALL;
      }
      if (
        sampleTypeFilter === 'cluster_copy' ||
        sampleTypeFilter === 'gll_cluster' ||
        sampleTypeFilter === 'lf_cluster' ||
        sampleTypeFilter === 'ms' ||
        (visibleSelectedItems.length > 0 &&
          visibleSelectedItems.every((item) =>
            isGllLfMsClusterSample(item.brand, item.category, item.sampleType),
          ))
      ) {
        return STAGES_GLL_LF_MS_CLUSTER_NO_REVIEW;
      }
    }
    return getStagesFor(activeBrand, activeCategoryConfig.id);
  }, [activeBrand, activeCategoryConfig.id, sampleTypeFilter, visibleItems, visibleSelectedItems]);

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
    setSampleTypeFilter('all');
    setSeasonFilter('all');
    setQuickFilter('all');
    setVisibleCardLimit(Math.max(itemsRef.current.length, 500));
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
      if (document.visibilityState === 'visible') {
        setClockTick(Date.now());
      }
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
    setVisibleCardLimit(getInitialCardBudget());
    try {
      localStorage.setItem(ORGANIZE_MODE_KEY, nextMode);
    } catch {
      // Ignore storage errors
    }
  };

  const handleChangeSortOption = (nextSort: SampleSortOption) => {
    setSortOption(nextSort);
    setVisibleCardLimit(getInitialCardBudget());
    try {
      localStorage.setItem(SORT_MODE_KEY, nextSort);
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
    setStatusFilter('all');
    setSampleTypeFilter('all');
    setSeasonFilter('all');
    setQuickFilter('all');
    setSelectedIds(new Set());
    setOutlookSummaryModalOpen(false);
    setVisibleCardLimit(getInitialCardBudget());
  };

  const handleSelectCategory = (category: CategoryId) => {
    setActiveCategory(category);
    setStatusFilter('all');
    setSampleTypeFilter('all');
    setSeasonFilter('all');
    setQuickFilter('all');
    setSelectedIds(new Set());
    setOutlookSummaryModalOpen(false);
    setVisibleCardLimit(getInitialCardBudget());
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
      getStagesFor(target.brand, target.category, target.sampleType, target.stages).find(
        (s) => s.id === stageId,
      )?.label || stageId;
    const timestamp = nowLocalInput();
    const actor = currentUser || 'Team';
    const prevEntry = target.stages[stageId];
    const nextEntry: SampleItem['stages'][string] = {
      checked,
      date: checked ? prevEntry?.date || timestamp : '',
      updatedBy: checked ? actor : '',
    };
    if (checked && (prevEntry?.outcome === 'approved' || prevEntry?.outcome === 'rejected')) {
      nextEntry.outcome = prevEntry.outcome;
    }
    if (prevEntry?.remarks) {
      nextEntry.remarks = prevEntry.remarks;
    }

    const updatedItem: SampleItem = {
      ...target,
      lastUpdatedBy: actor,
      lastUpdatedAt: timestamp,
      stages: {
        ...target.stages,
        [stageId]: nextEntry,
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
      const fsSync = await loadFirestoreSync();
      await fsSync.updateSampleProgressInCloud(workspaceId, updatedItem);
      if (nextActivity) {
        await fsSync.updateWorkspaceActivityInCloud(workspaceId, nextActivity);
      }
      if (nextLog) {
        await fsSync.recordActivityLogInCloud(workspaceId, nextLog);
      }
    });

    showToast(
      `${target.pc9}: ${stageLabel} ${checked ? 'marked done' : 'reopened'}`,
      'success',
    );
  };

  const handleSetReviewOutcome = (
    itemId: string,
    stageId: string,
    outcome: 'approved' | 'rejected' | '',
  ) => {
    const target = items.find((i) => i.id === itemId);
    if (!target) return;
    const timestamp = nowLocalInput();
    const actor = currentUser || 'Team';
    const prevEntry = target.stages[stageId];
    const isDecided = outcome === 'approved' || outcome === 'rejected';
    const nextEntry: SampleItem['stages'][string] = {
      checked: isDecided,
      date: isDecided ? prevEntry?.date || timestamp : '',
      updatedBy: isDecided ? actor : '',
    };
    if (isDecided) {
      nextEntry.outcome = outcome;
    }
    if (prevEntry?.remarks) {
      nextEntry.remarks = prevEntry.remarks;
    }

    const updatedItem: SampleItem = {
      ...target,
      lastUpdatedBy: actor,
      lastUpdatedAt: timestamp,
      stages: {
        ...target.stages,
        [stageId]: nextEntry,
      },
    };

    const isProto = stageId === 'fit_review';
    const reviewLabel = isProto ? 'Fit Review' : 'Fit / Finish Review';
    const actionText =
      outcome === 'approved'
        ? `${actor} approved ${reviewLabel} on ${target.pc9}`
        : outcome === 'rejected'
          ? `${actor} rejected ${reviewLabel} on ${target.pc9}`
          : `${actor} reopened ${reviewLabel} on ${target.pc9}`;

    const { nextActivity, nextLog } = commitState(
      (prev) => prev.map((item) => (item.id === itemId ? updatedItem : item)),
      actionText,
      {
        actionType: isDecided ? 'stage_done' : 'stage_undo',
        brand: target.brand,
        category: target.category,
        pc9: target.pc9,
      },
    );

    runCloudWrite(async () => {
      const fsSync = await loadFirestoreSync();
      await fsSync.updateSampleProgressInCloud(workspaceId, updatedItem);
      if (nextActivity) {
        await fsSync.updateWorkspaceActivityInCloud(workspaceId, nextActivity);
      }
      if (nextLog) {
        await fsSync.recordActivityLogInCloud(workspaceId, nextLog);
      }
    });

    showToast(
      outcome === 'approved'
        ? `${target.pc9}: ${isProto ? 'Fit Approved' : 'Fit/Finish Approved'} — dispatch stages unlocked`
        : outcome === 'rejected'
          ? isProto
            ? `${target.pc9}: Fit Rejected — rework stages unlocked`
            : `${target.pc9}: Fit/Finish Rejected`
          : `${target.pc9}: ${reviewLabel} reopened`,
      outcome === 'rejected' ? 'info' : 'success',
    );
  };

  const handleSaveStageRemarks = (
    itemId: string,
    stageId: string,
    remarksRaw: string,
  ) => {
    const target = items.find((i) => i.id === itemId);
    if (!target) return;
    const cleanRemarks = String(remarksRaw || '').trim().slice(0, 240);
    const actor = currentUser || 'Team';
    const timestamp = nowLocalInput();
    const prevEntry = target.stages[stageId] || {
      checked: false,
      date: '',
      updatedBy: '',
    };
    const nextEntry: SampleItem['stages'][string] = {
      checked: Boolean(prevEntry.checked),
      date: prevEntry.date || '',
      updatedBy: prevEntry.updatedBy || '',
    };
    if (prevEntry.outcome === 'approved' || prevEntry.outcome === 'rejected') {
      nextEntry.outcome = prevEntry.outcome;
    }
    if (cleanRemarks) {
      nextEntry.remarks = cleanRemarks;
    }

    const updatedItem: SampleItem = {
      ...target,
      lastUpdatedBy: actor,
      lastUpdatedAt: timestamp,
      stages: {
        ...target.stages,
        [stageId]: nextEntry,
      },
    };

    const { nextActivity, nextLog } = commitState(
      (prev) => prev.map((item) => (item.id === itemId ? updatedItem : item)),
      cleanRemarks
        ? `${actor} saved remarks on ${target.pc9}`
        : `${actor} cleared remarks on ${target.pc9}`,
      {
        actionType: 'other',
        brand: target.brand,
        category: target.category,
        pc9: target.pc9,
      },
    );

    runCloudWrite(async () => {
      const fsSync = await loadFirestoreSync();
      await fsSync.updateSampleProgressInCloud(workspaceId, updatedItem);
      if (nextActivity) {
        await fsSync.updateWorkspaceActivityInCloud(workspaceId, nextActivity);
      }
      if (nextLog) {
        await fsSync.recordActivityLogInCloud(workspaceId, nextLog);
      }
    });

    showToast(
      cleanRemarks ? `Saved remarks on ${target.pc9}` : `Cleared remarks on ${target.pc9}`,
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
      const fsSync = await loadFirestoreSync();
      await fsSync.updateSampleProgressInCloud(workspaceId, updatedItem);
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
      const fsSync = await loadFirestoreSync();
      await fsSync.updateSampleProgressInCloud(workspaceId, updatedItem);
      if (nextActivity) {
        await fsSync.updateWorkspaceActivityInCloud(workspaceId, nextActivity);
      }
      if (nextLog) {
        await fsSync.recordActivityLogInCloud(workspaceId, nextLog);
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
    setPdfExtractingItemId(itemId);
    try {
      const { extractDhlAwbFromPdfFile } = await import('./utils/dhlPdfReader');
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
        const fsSync = await loadFirestoreSync();
        await fsSync.updateSampleProgressInCloud(workspaceId, updatedItem);
        if (nextActivity) {
          await fsSync.updateWorkspaceActivityInCloud(workspaceId, nextActivity);
        }
        if (nextLog) {
          await fsSync.recordActivityLogInCloud(workspaceId, nextLog);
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
    } finally {
      setPdfExtractingItemId((prev) => (prev === itemId ? null : prev));
    }
  };

  const handleApplyBatchDhlAssignments = (
    assignments: BatchDhlAssignmentInput[],
    fileCount: number,
  ) => {
    const actor = currentUser || 'Team';
    const timestamp = nowLocalInput();
    let changedItems: SampleItem[] = [];
    let assignedSampleCount = 0;
    let appliedAwbCount = 0;

    const { nextActivity, nextLog } = commitState(
      (prev) => {
        const res = applyBatchDhlAssignments(prev, assignments, actor, timestamp);
        changedItems = res.changedItems;
        assignedSampleCount = res.assignedSampleCount;
        appliedAwbCount = res.appliedAwbCount;
        return res.nextItems;
      },
      `${actor} batch-assigned ${assignments.length} DHL AWB${assignments.length === 1 ? '' : 's'} from ${fileCount} PDF${fileCount === 1 ? '' : 's'}`,
      {
        actionType: 'dhl_pdf',
        brand: activeBrand,
        category: activeCategoryConfig.id,
        pc9: '',
      },
    );

    if (changedItems.length === 0) {
      showToast('Select at least one AWB-eligible sample to apply.', 'info');
      return;
    }

    runCloudWrite(async () => {
      const fsSync = await loadFirestoreSync();
      await fsSync.bulkUpdateSamplesAwbInCloud(workspaceId, changedItems);
      if (nextActivity) {
        await fsSync.updateWorkspaceActivityInCloud(workspaceId, nextActivity);
      }
      if (nextLog) {
        await fsSync.recordActivityLogInCloud(workspaceId, nextLog);
      }
    });

    setBatchDhlModalOpen(false);
    showToast(
      `Applied ${appliedAwbCount} DHL AWB${appliedAwbCount === 1 ? '' : 's'} across ${assignedSampleCount} sample${assignedSampleCount === 1 ? '' : 's'}`,
      'success',
    );
  };

  const handleBulkApplyStage = (stageId: string, customDateTime?: string) => {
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
    const trimmedCustom = String(customDateTime ?? '').trim();

    const previewRes = applyBulkStageUpdateToSamples(
      itemsRef.current,
      idSet,
      {
        stageIds: [stageId],
        mode: 'mark_done',
        dateTime: trimmedCustom || undefined,
        overwriteExistingDate: Boolean(trimmedCustom),
      },
      actor,
      timestamp,
    );

    if (previewRes.changedItems.length === 0) {
      showToast(`"${stageLabel}" does not apply to the selected sample(s).`, 'info');
      return;
    }

    const { changedItems, skippedCount } = previewRes;
    const { nextActivity, nextLog } = commitState(
      () => previewRes.nextItems,
      trimmedCustom
        ? `${actor} set "${stageLabel}" (${formatShortDate(trimmedCustom)}) on ${changedItems.length} sample${changedItems.length === 1 ? '' : 's'}`
        : `${actor} bulk-completed "${stageLabel}" on ${changedItems.length} sample${changedItems.length === 1 ? '' : 's'}`,
      {
        actionType: trimmedCustom ? 'stage_date' : 'bulk_stage',
        brand: activeBrand,
        category: activeCategoryConfig.id,
        pc9: changedItems[0]?.pc9 ?? '',
      },
    );

    runCloudWrite(async () => {
      const fsSync = await loadFirestoreSync();
      await fsSync.bulkUpdateSamplesProgressInCloud(workspaceId, changedItems);
      if (nextActivity) {
        await fsSync.updateWorkspaceActivityInCloud(workspaceId, nextActivity);
      }
      if (nextLog) {
        await fsSync.recordActivityLogInCloud(workspaceId, nextLog);
      }
    });

    setSelectedIds(new Set());
    const skipNote = skippedCount > 0 ? ` (${skippedCount} skipped)` : '';
    showToast(
      trimmedCustom
        ? `Set "${stageLabel}" to ${formatShortDate(trimmedCustom)} on ${changedItems.length} sample${changedItems.length === 1 ? '' : 's'}${skipNote}`
        : `Marked "${stageLabel}" done on ${changedItems.length} sample${changedItems.length === 1 ? '' : 's'}${skipNote}`,
      'success',
    );
  };

  const handleBulkStageUpdateApply = (patch: BulkStageUpdatePatch, keepOpen: boolean) => {
    const targetIds = new Set(visibleSelectedItems.map((i) => i.id));
    if (targetIds.size === 0) {
      setBulkEditModalOpen(false);
      return;
    }

    const actor = currentUser || 'Team';
    const timestamp = nowLocalInput();
    const previewRes = applyBulkStageUpdateToSamples(
      itemsRef.current,
      targetIds,
      patch,
      actor,
      timestamp,
    );

    if (previewRes.changedItems.length === 0) {
      showToast(
        patch.mode === 'update_date_only'
          ? 'No selected samples have those stages completed yet.'
          : 'No matching stages found on the selected samples.',
        'info',
      );
      return;
    }

    const { changedItems, skippedCount, appliedStageLabels } = previewRes;
    const stageSummaryLabel =
      appliedStageLabels.length === 1 ? `"${appliedStageLabels[0]}"` : `${appliedStageLabels.length} stages`;
    const dateSuffix = patch.dateTime ? ` (${formatShortDate(patch.dateTime)})` : '';
    const activityText =
      patch.mode === 'reset'
        ? `${actor} reset ${stageSummaryLabel} on ${changedItems.length} sample${changedItems.length === 1 ? '' : 's'}`
        : patch.mode === 'update_date_only'
          ? `${actor} updated date/time${dateSuffix} on ${stageSummaryLabel} across ${changedItems.length} sample${changedItems.length === 1 ? '' : 's'}`
          : `${actor} bulk-updated ${stageSummaryLabel}${dateSuffix} on ${changedItems.length} sample${changedItems.length === 1 ? '' : 's'}`;

    const { nextActivity, nextLog } = commitState(
      () => previewRes.nextItems,
      activityText,
      {
        actionType: patch.mode === 'update_date_only' ? 'stage_date' : 'bulk_stage',
        brand: activeBrand,
        category: activeCategoryConfig.id,
        pc9: changedItems[0]?.pc9 ?? '',
      },
    );

    runCloudWrite(async () => {
      const fsSync = await loadFirestoreSync();
      await fsSync.bulkUpdateSamplesProgressInCloud(workspaceId, changedItems);
      if (nextActivity) {
        await fsSync.updateWorkspaceActivityInCloud(workspaceId, nextActivity);
      }
      if (nextLog) {
        await fsSync.recordActivityLogInCloud(workspaceId, nextLog);
      }
    });

    if (!keepOpen) {
      setBulkEditModalOpen(false);
    }

    const labelsText =
      appliedStageLabels.length <= 2
        ? appliedStageLabels.join(' & ')
        : `${appliedStageLabels.length} stages`;
    const skipNote = skippedCount > 0 ? ` (${skippedCount} skipped)` : '';
    const msg =
      patch.mode === 'reset'
        ? `Reset ${labelsText} on ${changedItems.length} sample${changedItems.length === 1 ? '' : 's'}${skipNote}`
        : `Updated ${labelsText}${dateSuffix} on ${changedItems.length} sample${changedItems.length === 1 ? '' : 's'}${skipNote}`;
    showToast(msg, 'success');
  };

  const handleOpenBulkEdit = (initialTab: 'details' | 'stage_dates' = 'details') => {
    if (visibleSelectedItems.length === 0) {
      showToast('Select at least one sample first to bulk edit.', 'info');
      return;
    }
    setBulkEditInitialTab(initialTab);
    setBulkEditModalOpen(true);
  };

  const handleBulkEditApply = (patch: BulkEditSamplePatch, keepOpen: boolean) => {
    const targetIds = new Set(visibleSelectedItems.map((i) => i.id));
    if (targetIds.size === 0) {
      setBulkEditModalOpen(false);
      return;
    }

    const actor = currentUser || 'Team';
    const timestamp = nowLocalInput();
    let changedItems: SampleItem[] = [];
    let appliedFieldLabels: string[] = [];

    const { nextActivity, nextLog } = commitState(
      (prev) => {
        const res = applyBulkEditToSamples(prev, targetIds, patch, actor, timestamp);
        changedItems = res.changedItems;
        appliedFieldLabels = res.appliedFieldLabels;
        return res.nextItems;
      },
      `${actor} bulk-edited ${visibleSelectedItems.length} samples`,
      {
        actionType: 'sample_edit',
        brand: patch.brand ?? activeBrand,
        category: patch.category ?? activeCategoryConfig.id,
        pc9: visibleSelectedItems[0]?.pc9 ?? '',
      },
    );

    if (changedItems.length === 0) {
      showToast('No changes selected to apply.', 'info');
      return;
    }

    runCloudWrite(async () => {
      const fsSync = await loadFirestoreSync();
      await fsSync.bulkUpdateSamplesDetailsInCloud(workspaceId, changedItems);
      if (nextActivity) {
        await fsSync.updateWorkspaceActivityInCloud(workspaceId, nextActivity);
      }
      if (nextLog) {
        await fsSync.recordActivityLogInCloud(workspaceId, nextLog);
      }
    });

    if (patch.brand && (patch.brand !== activeBrand || (patch.category && patch.category !== activeCategoryConfig.id))) {
      setSampleTypeFilter('all');
      setSeasonFilter('all');
      setActiveBrand(patch.brand);
      if (patch.category) {
        setActiveCategory(patch.category);
      }
    }

    if (!keepOpen) {
      setBulkEditModalOpen(false);
    }

    showToast(
      `Updated ${appliedFieldLabels.join(', ')} on ${changedItems.length} sample${changedItems.length === 1 ? '' : 's'}`,
      'success',
    );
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
        payload.sampleType,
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
        season: payload.season,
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
        const fsSync = await loadFirestoreSync();
        await fsSync.updateSampleDetailsInCloud(workspaceId, updatedItem);
        if (nextActivity) {
          await fsSync.updateWorkspaceActivityInCloud(workspaceId, nextActivity);
        }
        if (nextLog) {
          await fsSync.recordActivityLogInCloud(workspaceId, nextLog);
        }
      });

      if (payload.brand !== activeBrand || payload.category !== activeCategoryConfig.id) {
        setSampleTypeFilter('all');
        setSeasonFilter('all');
      }
      setActiveBrand(payload.brand);
      setActiveCategory(payload.category);
      setEditingItem(null);
      showToast(`Updated ${payload.pc9}`, 'success');
      return;
    }

    const newId = `man_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const baseStages = buildEmptyStages(
      payload.brand,
      payload.category,
      payload.sampleType,
    );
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
      season: payload.season,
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
      const fsSync = await loadFirestoreSync();
      await fsSync.createSampleInCloud(workspaceId, SHARED_OWNER_ID, newItem, sortOrder);
      if (nextActivity) {
        await fsSync.updateWorkspaceActivityInCloud(workspaceId, nextActivity);
      }
      if (nextLog) {
        await fsSync.recordActivityLogInCloud(workspaceId, nextLog);
      }
    });

    if (payload.brand !== activeBrand || payload.category !== activeCategoryConfig.id) {
      setSampleTypeFilter('all');
      setSeasonFilter('all');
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
      const fsSync = await loadFirestoreSync();
      await fsSync.deleteSampleInCloud(workspaceId, id);
      if (nextActivity) {
        await fsSync.updateWorkspaceActivityInCloud(workspaceId, nextActivity);
      }
      if (nextLog) {
        await fsSync.recordActivityLogInCloud(workspaceId, nextLog);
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
      const { parseExcelWorkbookForReview } = await loadExcelService();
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
      const fsSync = await loadFirestoreSync();
      await fsSync.batchCreateSamplesInCloud(
        workspaceId,
        SHARED_OWNER_ID,
        newItems,
        startSort,
        false,
      );
      if (nextActivity) {
        await fsSync.updateWorkspaceActivityInCloud(workspaceId, nextActivity);
      }
      if (nextLog) {
        await fsSync.recordActivityLogInCloud(workspaceId, nextLog);
      }
    });
    if (firstImported) {
      if (
        firstImported.brand !== activeBrand ||
        firstImported.category !== activeCategoryConfig.id
      ) {
        setSampleTypeFilter('all');
        setSeasonFilter('all');
      }
      setActiveBrand(firstImported.brand);
      setActiveCategory(firstImported.category);
    }
    setPendingImportReview(null);
    setUploadOpen(false);
    showToast(`Added ${newItems.length} reviewed samples from ${fileName}`, 'success');
  };

  const handleExportView = async () => {
    try {
      const activeStatusLabel =
        effectiveStatusFilter !== 'all'
          ? getStatusFilterDisplayLabel(
              effectiveStatusFilter,
              activeBrand,
              activeCategoryConfig.id,
            ) || ''
          : '';
      const filterLabel = [
        sampleTypeFilter !== 'all' ? activeSampleTypeOption?.label : '',
        seasonFilter !== 'all' ? activeSeasonOption?.label : '',
        activeStatusLabel,
        getQuickFilterLabel(quickFilter) || '',
        searchQuery.trim() ? 'search' : '',
      ]
        .filter(Boolean)
        .join(' ');

      const { exportCategoryToExcel } = await loadExcelService();
      const exportedCount = await exportCategoryToExcel(
        items,
        activeBrand,
        activeCategoryConfig.id,
        {
          filteredItems: visibleItems,
          organizeMode,
          filterLabel,
        },
      );
      if (exportedCount === 0) {
        showToast(
          hasActiveFilters
            ? 'No matching samples to export for the current filter.'
            : 'No samples in this category to export.',
          'info',
        );
      } else {
        showToast(
          filterLabel
            ? `Exported ${exportedCount} filtered samples (${filterLabel}) to Excel`
            : `Exported ${exportedCount} samples to Excel`,
          'success',
        );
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
      const { downloadRequisitionTemplate } = await loadExcelService();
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
      const fsSync = await loadFirestoreSync();
      await fsSync.updateSamplesSortOrderInCloud(workspaceId, nextItems);
    });
    setDraggedId(null);
    setDragOverId(null);
    showToast('Sample order updated', 'info');
  };

  const handleOutlookSummaryPushed = (
    recipients: string[],
    mode: OutlookLaunchMode,
    todayUpdatedCount: number,
  ) => {
    const actor = currentUser || 'Team';
    const recipientSummary =
      recipients.length <= 2
        ? recipients.join(', ')
        : `${recipients[0]} +${recipients.length - 1} more`;
    const modeLabel =
      mode === 'eml_draft'
        ? 'Outlook draft (.eml)'
        : mode === 'outlook_web'
          ? 'Outlook Web'
          : 'Outlook';
    const rawActivity = `${actor} prepared ${modeLabel} daily summary (${todayUpdatedCount} updated today) for ${recipientSummary}`;
    const activityText =
      rawActivity.length > 235 ? `${rawActivity.slice(0, 232)}...` : rawActivity;

    const { nextActivity, nextLog } = commitState(
      (prev) => prev,
      activityText,
      {
        actionType: 'other',
        brand: activeBrand,
        category: activeCategoryConfig.id,
        pc9: '',
      },
    );

    runCloudWrite(async () => {
      const fsSync = await loadFirestoreSync();
      if (nextActivity) {
        await fsSync.updateWorkspaceActivityInCloud(workspaceId, nextActivity);
      }
      if (nextLog) {
        await fsSync.recordActivityLogInCloud(workspaceId, nextLog);
      }
    });

    setOutlookSummaryModalOpen(false);
    showToast(
      mode === 'eml_draft'
        ? `Downloaded Outlook summary draft for ${recipients.length} recipient${recipients.length === 1 ? '' : 's'}`
        : `Opened Outlook daily summary for ${recipients.length} recipient${recipients.length === 1 ? '' : 's'} (full summary copied)`,
      'success',
    );
  };

  const handleJumpToDeadlineGroup = (groupKey: string) => {
    if (organizeMode !== 'date') {
      handleChangeOrganizeMode('date');
    }
    setSearchQuery('');
    setStatusFilter('all');
    setSampleTypeFilter('all');
    setSeasonFilter('all');
    setQuickFilter('all');
    setVisibleCardLimit(Math.max(itemsRef.current.length, 500));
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
    handleSetReviewOutcome,
    handleSaveStageRemarks,
    handleSaveAwb,
    handleUploadDhlPdfForSample,
    handleDropOnItem,
    handleJumpToDeadlineGroup,
  });
  latestHandlersRef.current = {
    handleToggleStage,
    handleUpdateStageDate,
    handleSetReviewOutcome,
    handleSaveStageRemarks,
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
  const stableSetReviewOutcome = useCallback(
    (itemId: string, stageId: string, outcome: 'approved' | 'rejected' | '') =>
      latestHandlersRef.current.handleSetReviewOutcome(itemId, stageId, outcome),
    [],
  );
  const stableSaveStageRemarks = useCallback(
    (itemId: string, stageId: string, remarks: string) =>
      latestHandlersRef.current.handleSaveStageRemarks(itemId, stageId, remarks),
    [],
  );
  const stableSaveAwb = useCallback(
    (itemId: string, awbValue: string) =>
      latestHandlersRef.current.handleSaveAwb(itemId, awbValue),
    [],
  );
  const handleRequestUploadDhlPdf = useCallback((itemId: string) => {
    pendingPdfItemIdRef.current = itemId;
    sharedPdfInputRef.current?.click();
  }, []);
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
  const showOutlookSummaryOption = isOutlookSummaryCategory(activeCategoryConfig.id);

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
              const catCount = categoryCounts[cat.id] || 0;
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
            <GllSummaryDashboard
              items={visibleItems}
              filterLabel={activeDashboardFilterLabel}
            />
          </Suspense>
        ) : (
          <Suspense
            fallback={
              <div className="liquid-surface rounded-2xl p-4 text-xs text-slate-500 dark:text-slate-400">
                Loading summary dashboard...
              </div>
            }
          >
            <GeneralSamplingDashboard
              items={activeCategoryConfig.id === 'cs_sms' ? visibleItems : items}
              brand={activeBrand}
              category={activeCategoryConfig.id}
              categoryName={activeCategoryConfig.name}
              nowMs={clockTick}
              filterLabel={
                activeCategoryConfig.id === 'cs_sms' ? activeDashboardFilterLabel : null
              }
              onJumpToDeadlineGroup={stableJumpToDeadlineGroup}
            />
          </Suspense>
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
          data-testid="filter-actions-section"
          className="liquid-surface rounded-2xl px-3.5 py-2.5 sm:px-4 sm:py-3 space-y-2.5 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <SlidersHorizontal
                className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300 shrink-0"
                aria-hidden="true"
              />
              <h2 className="text-xs sm:text-sm font-bold tracking-tight text-slate-900 dark:text-slate-50 truncate">
                Filters &amp; Actions
              </h2>
              <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                {visibleItems.length} shown
              </span>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setStatusFilter('all');
                    setSampleTypeFilter('all');
                    setSeasonFilter('all');
                    setQuickFilter('all');
                  }}
                  className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 hover:underline cursor-pointer whitespace-nowrap"
                >
                  Clear filters
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setFilterPanelCollapsed((prev) => {
                  const next = !prev;
                  try {
                    localStorage.setItem(FILTER_PANEL_COLLAPSED_KEY, String(next));
                  } catch {
                    // Ignore storage errors
                  }
                  return next;
                });
              }}
              data-testid="toggle-filter-section-btn"
              aria-expanded={!filterPanelCollapsed}
              aria-controls="filter-actions-body"
              className="liquid-btn inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border border-slate-900/10 dark:border-white/15 bg-white/75 dark:bg-white/10 text-slate-700 dark:text-slate-100 hover:bg-white dark:hover:bg-white/15 cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>{filterPanelCollapsed ? 'Show' : 'Hide'}</span>
              {filterPanelCollapsed ? (
                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </button>
          </div>

          {!filterPanelCollapsed && (
            <div
              id="filter-actions-body"
              className="pt-2.5 border-t border-slate-900/5 dark:border-white/10 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 sm:gap-3"
            >
              <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-2.5 flex-1 min-w-0">
                <div className="relative flex-1 sm:min-w-[200px] sm:max-w-sm">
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

                <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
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

                  <label htmlFor="sort-mode" className="sr-only">
                    Sort samples by
                  </label>
                  <select
                    id="sort-mode"
                    data-testid="sort-mode-select"
                    value={sortOption}
                    onChange={(e) => handleChangeSortOption(e.target.value as SampleSortOption)}
                    aria-label="Sort samples by"
                    className="min-w-0 min-h-[40px] sm:min-h-0 rounded-full border border-slate-900/10 dark:border-white/15 bg-white/75 dark:bg-slate-900/60 px-3 sm:px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    {SAMPLE_SORT_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        Sort: {opt.label}
                      </option>
                    ))}
                  </select>

                  <label htmlFor="status-filter" className="sr-only">
                    Filter by completion status or sampling stage
                  </label>
                  <select
                    id="status-filter"
                    data-testid="status-filter"
                    value={effectiveStatusFilter}
                    onChange={(e) => {
                      setStatusFilter(e.target.value as StatusFilter);
                      setVisibleCardLimit(getInitialCardBudget());
                    }}
                    aria-label="Filter by completion status or sampling stage"
                    className="min-w-0 min-h-[40px] sm:min-h-0 rounded-full border border-slate-900/10 dark:border-white/15 bg-white/75 dark:bg-slate-900/60 px-3 sm:px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    <option value="all">
                      All Statuses ({statusOptions.find((o) => o.key === 'all')?.count ?? 0})
                    </option>
                    <optgroup label="Overall Status">
                      {statusOptions
                        .filter((o) => o.group === 'overall')
                        .map((option) => (
                          <option key={option.key} value={option.key}>
                            {option.label} ({option.count})
                          </option>
                        ))}
                    </optgroup>
                    <optgroup label="By Sampling Stage">
                      {statusOptions
                        .filter((o) => o.group === 'stage')
                        .map((option) => (
                          <option key={option.key} value={option.key}>
                            {option.label} ({option.count})
                          </option>
                        ))}
                    </optgroup>
                  </select>

                  <label htmlFor="sample-type-filter" className="sr-only">
                    Filter by sample type
                  </label>
                  <select
                    id="sample-type-filter"
                    data-testid="sample-type-filter"
                    value={sampleTypeFilter}
                    onChange={(e) => {
                      setSampleTypeFilter(e.target.value);
                      setVisibleCardLimit(getInitialCardBudget());
                    }}
                    aria-label="Filter by sample type"
                    className="min-w-0 min-h-[40px] sm:min-h-0 rounded-full border border-slate-900/10 dark:border-white/15 bg-white/75 dark:bg-slate-900/60 px-3 sm:px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    {sampleTypeOptions.map((option) => (
                      <option key={option.key} value={option.key}>
                        {option.label} ({option.count})
                      </option>
                    ))}
                  </select>

                  <label htmlFor="season-filter" className="sr-only">
                    Filter by sampling season
                  </label>
                  <select
                    id="season-filter"
                    data-testid="season-filter"
                    value={seasonFilter}
                    onChange={(e) => {
                      setSeasonFilter(e.target.value);
                      setVisibleCardLimit(getInitialCardBudget());
                    }}
                    aria-label="Filter by sampling season"
                    className="min-w-0 min-h-[40px] sm:min-h-0 rounded-full border border-slate-900/10 dark:border-white/15 bg-white/75 dark:bg-slate-900/60 px-3 sm:px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    {seasonOptions.map((option) => (
                      <option key={option.key} value={option.key}>
                        {option.label} ({option.count})
                      </option>
                    ))}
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
                  onClick={() => setBatchDhlModalOpen(true)}
                  data-testid="batch-dhl-pdf-btn"
                  title="Upload multiple DHL PDFs at once and match AWBs to samples"
                  className="liquid-btn col-span-2 sm:col-span-1 min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-full text-xs font-semibold border border-emerald-600/30 dark:border-emerald-400/30 bg-emerald-50/85 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100/90 dark:hover:bg-emerald-500/25 whitespace-nowrap cursor-pointer"
                >
                  <FileUp className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Batch DHL PDF</span>
                </button>

                {showOutlookSummaryOption && (
                  <button
                    type="button"
                    onClick={() => setOutlookSummaryModalOpen(true)}
                    data-testid="outlook-summary-btn"
                    title="Push today's production summary to Outlook"
                    className="liquid-btn col-span-2 sm:col-span-1 min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-full text-xs font-semibold border border-sky-600/30 dark:border-sky-400/30 bg-sky-50/90 dark:bg-sky-500/15 text-sky-800 dark:text-sky-200 hover:bg-sky-100/95 dark:hover:bg-sky-500/25 whitespace-nowrap cursor-pointer"
                  >
                    <Mail className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Outlook Summary</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => void handleExportView()}
                  data-testid="export-excel-btn"
                  title={
                    hasActiveFilters
                      ? `Export ${visibleItems.length} filtered sample${visibleItems.length === 1 ? '' : 's'} to Excel`
                      : `Export ${visibleItems.length} category sample${visibleItems.length === 1 ? '' : 's'} to Excel`
                  }
                  aria-label={
                    hasActiveFilters
                      ? `Export ${visibleItems.length} filtered samples to Excel`
                      : 'Export category samples to Excel'
                  }
                  className={`liquid-btn min-h-[40px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3.5 py-2 rounded-full text-xs font-semibold border whitespace-nowrap cursor-pointer ${
                    hasActiveFilters
                      ? 'border-emerald-600/30 dark:border-emerald-400/30 bg-emerald-50/85 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100/90 dark:hover:bg-emerald-500/25'
                      : 'border-slate-900/10 dark:border-white/15 bg-white/75 dark:bg-white/10 text-slate-700 dark:text-slate-100 hover:bg-white dark:hover:bg-white/15'
                  }`}
                >
                  <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {hasActiveFilters ? `Export (${visibleItems.length})` : 'Export'}
                  </span>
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
            </div>
          )}
        </section>

        <section aria-label="Sample tracking list" className="space-y-3">
          <QuickFilterBar
            options={quickFilterOptions}
            activeFilter={quickFilter}
            onSelectFilter={(nextFilter) => {
              setQuickFilter(nextFilter);
              setVisibleCardLimit(getInitialCardBudget());
            }}
          />

          <input
            ref={sharedPdfInputRef}
            type="file"
            accept="application/pdf,.pdf"
            aria-label="Upload DHL shipping receipt PDF"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              const targetId = pendingPdfItemIdRef.current;
              e.target.value = '';
              pendingPdfItemIdRef.current = null;
              if (file && targetId) {
                void latestHandlersRef.current.handleUploadDhlPdfForSample(targetId, file);
              }
            }}
          />

          {visibleItems.length === 0 ? (
            <div className="liquid-surface rounded-2xl p-10 text-center">
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                No samples found in {brandConfig.name} — {activeCategoryConfig.name}
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                {hasActiveFilters
                  ? 'Try clearing your search, sample type, or status filters.'
                  : 'Upload a sample requisition Excel sheet or add a sample manually to begin tracking.'}
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                {hasActiveFilters ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setStatusFilter('all');
                      setSampleTypeFilter('all');
                      setSeasonFilter('all');
                      setQuickFilter('all');
                      setVisibleCardLimit(getInitialCardBudget());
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
            <div
              key={viewTransitionKey}
              data-testid="sample-list-animated"
              data-transition-key={viewTransitionKey}
              className="space-y-3"
            >
              {paginatedCustomItems.map((item, idx) => (
                <div
                  key={item.id}
                  className={`sample-card-enter ${getStaggerClass(idx)}`}
                >
                  <SampleCard
                    item={item}
                    alerts={alertsBySampleId.get(item.id) ?? EMPTY_ALERTS}
                    isSelected={selectedIds.has(item.id)}
                    isExpanded={expandedIds.has(item.id)}
                    isDragTarget={dragOverId === item.id && draggedId !== item.id}
                    onToggleSelect={handleToggleSelect}
                    onToggleExpand={handleToggleExpand}
                    onToggleStage={stableToggleStage}
                    onUpdateStageDate={stableUpdateStageDate}
                    onSetReviewOutcome={stableSetReviewOutcome}
                    onSaveStageRemarks={stableSaveStageRemarks}
                    onSaveAwb={stableSaveAwb}
                    onRequestUploadDhlPdf={handleRequestUploadDhlPdf}
                    isPdfExtracting={pdfExtractingItemId === item.id}
                    onEditItem={handleEditCardItem}
                    onDeleteItem={handleRequestDeleteItem}
                    onDragStart={handleDragStartCard}
                    onDragOverItem={handleDragOverCard}
                    onDropOnItem={stableDropOnItem}
                    onDragEnd={handleDragEndCard}
                  />
                </div>
              ))}
            </div>
          ) : (
            <div
              key={viewTransitionKey}
              data-testid="sample-list-animated"
              data-transition-key={viewTransitionKey}
              className="space-y-4"
            >
              {(() => {
                let runningCardIndex = 0;
                return paginatedGroupResult.groups.map((group, groupIdx) => {
                  const selectedInGroup = group.items.filter((i) => selectedIds.has(i.id)).length;
                  const allInGroupSelected =
                    group.items.length > 0 && selectedInGroup === group.items.length;
                  const someInGroupSelected = selectedInGroup > 0;
                  const isGroupCollapsed = collapsedGroups.has(group.key);
                  const groupStartIdx = runningCardIndex;
                  if (!isGroupCollapsed) {
                    runningCardIndex += group.items.length;
                  }

                  return (
                    <div
                      key={group.key}
                      className={`sample-group-enter ${getStaggerClass(Math.min(groupIdx, 6))}`}
                    >
                      <SampleGroupSection
                        group={group}
                        mode={organizeMode}
                        isCollapsed={isGroupCollapsed}
                        allSelected={allInGroupSelected}
                        someSelected={someInGroupSelected}
                        onToggleCollapse={() => handleToggleGroupCollapse(group.key)}
                        onToggleSelectGroup={() => handleToggleSelectGroup(group.items)}
                      >
                        {group.items.map((item, itemIdx) => (
                          <div
                            key={item.id}
                            className={`sample-card-enter ${getStaggerClass(groupStartIdx + itemIdx)}`}
                          >
                            <SampleCard
                              item={item}
                              alerts={alertsBySampleId.get(item.id) ?? EMPTY_ALERTS}
                              isSelected={selectedIds.has(item.id)}
                              isExpanded={expandedIds.has(item.id)}
                              isDragTarget={dragOverId === item.id && draggedId !== item.id}
                              onToggleSelect={handleToggleSelect}
                              onToggleExpand={handleToggleExpand}
                              onToggleStage={stableToggleStage}
                              onUpdateStageDate={stableUpdateStageDate}
                              onSetReviewOutcome={stableSetReviewOutcome}
                              onSaveStageRemarks={stableSaveStageRemarks}
                              onSaveAwb={stableSaveAwb}
                              onRequestUploadDhlPdf={handleRequestUploadDhlPdf}
                              isPdfExtracting={pdfExtractingItemId === item.id}
                              onEditItem={handleEditCardItem}
                              onDeleteItem={handleRequestDeleteItem}
                              onDragStart={handleDragStartCard}
                              onDragOverItem={handleDragOverCard}
                              onDropOnItem={stableDropOnItem}
                              onDragEnd={handleDragEndCard}
                            />
                          </div>
                        ))}
                      </SampleGroupSection>
                    </div>
                  );
                });
              })()}
            </div>
          )}

          {hasMoreCards && (
            <div
              ref={loadMoreSentinelRef}
              data-testid="sample-pagination-bar"
              className="liquid-surface rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
            >
              <span className="text-slate-600 dark:text-slate-300 font-mono tabular-nums">
                Showing {renderedCardCount} of {visibleItems.length} samples
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-testid="load-more-samples-btn"
                  onClick={() =>
                    setVisibleCardLimit((prev) => prev + getCardPageIncrement())
                  }
                  className="liquid-btn px-3.5 py-1.5 rounded-full text-xs font-semibold border border-slate-900/10 dark:border-white/15 bg-white/80 dark:bg-white/10 text-slate-800 dark:text-slate-100 hover:bg-white dark:hover:bg-white/15 cursor-pointer"
                >
                  Load {Math.min(getCardPageIncrement(), visibleItems.length - renderedCardCount)} More
                </button>
                <button
                  type="button"
                  data-testid="show-all-samples-btn"
                  onClick={() => setVisibleCardLimit(visibleItems.length)}
                  className="liquid-btn px-3.5 py-1.5 rounded-full text-xs font-semibold bg-slate-900/90 dark:bg-white/95 text-white dark:text-slate-950 hover:bg-slate-900 dark:hover:bg-white cursor-pointer"
                >
                  Show All ({visibleItems.length})
                </button>
              </div>
            </div>
          )}
        </section>
      </main>

      <BulkActionBar
        selectedCount={visibleSelectedCount}
        stages={activeStages}
        onApplyStage={handleBulkApplyStage}
        onOpenBulkEdit={handleOpenBulkEdit}
        onClearSelection={() => setSelectedIds(new Set())}
      />

      {bulkEditModalOpen && (
        <Suspense fallback={null}>
          <BulkEditModal
            isOpen={bulkEditModalOpen}
            initialTab={bulkEditInitialTab}
            stages={activeStages}
            selectedItems={visibleSelectedItems}
            onClose={() => setBulkEditModalOpen(false)}
            onApply={handleBulkEditApply}
            onApplyStageUpdate={handleBulkStageUpdateApply}
          />
        </Suspense>
      )}

      {batchDhlModalOpen && (
        <Suspense fallback={null}>
          <BatchDhlUploadModal
            isOpen={batchDhlModalOpen}
            items={items}
            activeBrand={activeBrand}
            activeCategory={activeCategoryConfig.id}
            onClose={() => setBatchDhlModalOpen(false)}
            onApplyAssignments={handleApplyBatchDhlAssignments}
          />
        </Suspense>
      )}

      {outlookSummaryModalOpen && showOutlookSummaryOption && (
        <Suspense fallback={null}>
          <OutlookSummaryModal
            isOpen={outlookSummaryModalOpen}
            items={visibleItems}
            brand={activeBrand}
            category={activeCategoryConfig.id}
            categoryName={activeCategoryConfig.name}
            filterLabel={activeDashboardFilterLabel}
            nowMs={clockTick}
            onClose={() => setOutlookSummaryModalOpen(false)}
            onSummaryPushed={handleOutlookSummaryPushed}
          />
        </Suspense>
      )}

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
