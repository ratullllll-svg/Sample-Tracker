import type {
  ActivityActionType,
  BrandId,
  CategoryId,
  RecentActivity,
  SampleItem,
  StoredActivityLog,
} from '../types/sampling';
import { getStagesFor } from './samplingDomain';
import { parseStageTimestamp } from './slaAlerts';

export interface ActivityHistoryEntry {
  id: string;
  text: string;
  user: string;
  time: string;
  timestampMs: number;
  actionType: ActivityActionType;
  brand?: BrandId | '';
  category?: CategoryId | '';
  pc9?: string;
  sampleType?: string;
  source: 'log' | 'stage';
}

export interface ActivityDayGroup {
  dayKey: string;
  dayLabel: string;
  entries: ActivityHistoryEntry[];
}

export type ActivityScopeFilter = 'all' | 'brand' | 'view';
export type ActivitySortOrder = 'newest' | 'oldest';

export interface BuildActivityHistoryInput {
  items: SampleItem[];
  cloudLogs?: StoredActivityLog[];
  localLogs?: StoredActivityLog[];
  recentActivity?: RecentActivity | null;
}

export interface FilterActivityHistoryOptions {
  searchQuery?: string;
  fromDate?: string;
  toDate?: string;
  scope?: ActivityScopeFilter;
  activeBrand: BrandId;
  activeCategory: CategoryId;
  sortOrder?: ActivitySortOrder;
  nowMs?: number;
}

export interface FilteredActivityHistoryResult {
  filteredEntries: ActivityHistoryEntry[];
  dayGroups: ActivityDayGroup[];
  earliestDateIso: string;
  latestDateIso: string;
}

function toLocalDayKey(ms: number): string {
  const dt = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
}

function formatDayLabel(dayKey: string, todayKey: string, yesterdayKey: string): string {
  const [y, m, d] = dayKey.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  const base = dt.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  if (dayKey === todayKey) return `Today · ${base}`;
  if (dayKey === yesterdayKey) return `Yesterday · ${base}`;
  return base;
}

function normalizeDedupKey(entry: ActivityHistoryEntry): string {
  const minuteBucket = Math.floor(entry.timestampMs / 60000);
  const normText = entry.text
    .toLowerCase()
    .replace(/["'`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return `${minuteBucket}::${normText}`;
}

export function buildCombinedActivityHistory({
  items,
  cloudLogs = [],
  localLogs = [],
  recentActivity = null,
}: BuildActivityHistoryInput): ActivityHistoryEntry[] {
  const mergedById = new Map<string, ActivityHistoryEntry>();
  const logDedupKeys = new Set<string>();

  const addLogEntry = (log: StoredActivityLog) => {
    const text = (log.text || '').trim();
    if (!text) return;
    const ts = parseStageTimestamp(log.time);
    if (ts === null) return;
    const entry: ActivityHistoryEntry = {
      id: log.id,
      text,
      user: (log.user || 'Team').trim() || 'Team',
      time: log.time,
      timestampMs: ts,
      actionType: log.actionType || 'other',
      brand: log.brand ?? '',
      category: log.category ?? '',
      pc9: log.pc9 ?? '',
      source: 'log',
    };
    if (!mergedById.has(entry.id)) {
      mergedById.set(entry.id, entry);
      logDedupKeys.add(normalizeDedupKey(entry));
    }
  };

  for (const log of cloudLogs) addLogEntry(log);
  for (const log of localLogs) addLogEntry(log);

  if (recentActivity?.text) {
    const ts = parseStageTimestamp(recentActivity.time);
    if (ts !== null) {
      const candidate: ActivityHistoryEntry = {
        id: `recent_${ts}_${recentActivity.user}`,
        text: recentActivity.text.trim(),
        user: (recentActivity.user || 'Team').trim() || 'Team',
        time: recentActivity.time,
        timestampMs: ts,
        actionType: 'other',
        source: 'log',
      };
      if (!logDedupKeys.has(normalizeDedupKey(candidate))) {
        mergedById.set(candidate.id, candidate);
        logDedupKeys.add(normalizeDedupKey(candidate));
      }
    }
  }

  for (const item of items) {
    const stages = getStagesFor(item.brand, item.category, item.sampleType, item.stages);
    let hasStageTimestamp = false;

    for (const stage of stages) {
      const stageEntry = item.stages?.[stage.id];
      if (!stageEntry?.checked || !stageEntry.date) continue;
      const ts = parseStageTimestamp(stageEntry.date);
      if (ts === null) continue;
      hasStageTimestamp = true;

      const actor = (stageEntry.updatedBy || item.lastUpdatedBy || 'Team').trim() || 'Team';
      const awbSuffix =
        stage.isAwb && item.awbNumber ? ` (${item.awbNumber})` : '';
      const text = `${actor} completed "${stage.label}"${awbSuffix} on ${item.pc9}`;
      const candidate: ActivityHistoryEntry = {
        id: `stage_${item.id}_${stage.id}`,
        text,
        user: actor,
        time: stageEntry.date,
        timestampMs: ts,
        actionType: stage.isAwb ? 'awb' : 'stage_done',
        brand: item.brand,
        category: item.category,
        pc9: item.pc9,
        sampleType: item.sampleType,
        source: 'stage',
      };

      const dedupKey = normalizeDedupKey(candidate);
      // Also match if exact same actor/stage/pc9 recorded with slightly different wording
      const stageMatchKey = `${Math.floor(ts / 60000)}::${actor.toLowerCase()} completed ${stage.label.toLowerCase()} on ${item.pc9.toLowerCase()}`;
      if (!logDedupKeys.has(dedupKey) && !logDedupKeys.has(stageMatchKey)) {
        mergedById.set(candidate.id, candidate);
      }
    }

    if (!hasStageTimestamp && item.lastUpdatedAt) {
      const ts = parseStageTimestamp(item.lastUpdatedAt);
      if (ts !== null) {
        const actor = (item.lastUpdatedBy || 'Team').trim() || 'Team';
        const candidate: ActivityHistoryEntry = {
          id: `item_${item.id}_${ts}`,
          text: `${actor} recorded sample ${item.pc9} (${item.sampleType})`,
          user: actor,
          time: item.lastUpdatedAt,
          timestampMs: ts,
          actionType: 'sample_add',
          brand: item.brand,
          category: item.category,
          pc9: item.pc9,
          source: 'stage',
        };
        if (!logDedupKeys.has(normalizeDedupKey(candidate))) {
          mergedById.set(candidate.id, candidate);
        }
      }
    }
  }

  return Array.from(mergedById.values()).sort((a, b) => {
    if (b.timestampMs !== a.timestampMs) return b.timestampMs - a.timestampMs;
    return a.id.localeCompare(b.id);
  });
}

function parseDateInputStartMs(dateStr?: string): number | null {
  if (!dateStr) return null;
  const m = dateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 0, 0, 0, 0).getTime();
}

function parseDateInputEndMs(dateStr?: string): number | null {
  if (!dateStr) return null;
  const m = dateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 23, 59, 59, 999).getTime();
}

export function filterAndGroupActivityHistory(
  entries: ActivityHistoryEntry[],
  options: FilterActivityHistoryOptions,
): FilteredActivityHistoryResult {
  const nowMs = options.nowMs ?? Date.now();
  const scope = options.scope ?? 'all';
  const sortOrder = options.sortOrder ?? 'newest';
  const q = (options.searchQuery || '').trim().toLowerCase();
  const fromMs = parseDateInputStartMs(options.fromDate);
  const toMs = parseDateInputEndMs(options.toDate);

  let earliestMs: number | null = null;
  let latestMs: number | null = null;

  const filtered: ActivityHistoryEntry[] = [];
  for (const entry of entries) {
    if (earliestMs === null || entry.timestampMs < earliestMs) {
      earliestMs = entry.timestampMs;
    }
    if (latestMs === null || entry.timestampMs > latestMs) {
      latestMs = entry.timestampMs;
    }

    if (scope === 'brand' && entry.brand && entry.brand !== options.activeBrand) {
      continue;
    }
    if (
      scope === 'view' &&
      ((entry.brand && entry.brand !== options.activeBrand) ||
        (entry.category && entry.category !== options.activeCategory))
    ) {
      continue;
    }
    if (fromMs !== null && entry.timestampMs < fromMs) {
      continue;
    }
    if (toMs !== null && entry.timestampMs > toMs) {
      continue;
    }
    if (q) {
      const hay = `${entry.text} ${entry.user} ${entry.pc9 ?? ''} ${entry.brand ?? ''}`.toLowerCase();
      if (!hay.includes(q)) continue;
    }
    filtered.push(entry);
  }

  filtered.sort((a, b) =>
    sortOrder === 'oldest'
      ? a.timestampMs - b.timestampMs
      : b.timestampMs - a.timestampMs,
  );

  const todayKey = toLocalDayKey(nowMs);
  const yesterdayKey = toLocalDayKey(nowMs - 24 * 60 * 60 * 1000);

  const groupMap = new Map<string, ActivityDayGroup>();
  for (const entry of filtered) {
    const dayKey = toLocalDayKey(entry.timestampMs);
    const existing = groupMap.get(dayKey);
    if (existing) {
      existing.entries.push(entry);
    } else {
      groupMap.set(dayKey, {
        dayKey,
        dayLabel: formatDayLabel(dayKey, todayKey, yesterdayKey),
        entries: [entry],
      });
    }
  }

  return {
    filteredEntries: filtered,
    dayGroups: Array.from(groupMap.values()),
    earliestDateIso: earliestMs !== null ? toLocalDayKey(earliestMs) : '',
    latestDateIso: latestMs !== null ? toLocalDayKey(latestMs) : '',
  };
}
