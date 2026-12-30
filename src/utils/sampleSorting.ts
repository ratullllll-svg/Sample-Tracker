import type { OrganizeMode, SampleItem } from '../types/sampling';
import {
  getItemProgress,
  parseFlexibleDateTimestamp,
  type SampleGroup,
} from './samplingDomain';

export type SampleSortOption =
  | 'default'
  | 'deadline_asc'
  | 'deadline_desc'
  | 'progress_asc'
  | 'progress_desc'
  | 'recent_desc'
  | 'pc9_asc'
  | 'pc9_desc'
  | 'qty_desc';

export interface SampleSortOptionMeta {
  value: SampleSortOption;
  label: string;
}

export const SAMPLE_SORT_OPTIONS: readonly SampleSortOptionMeta[] = [
  { value: 'default', label: 'Default Order' },
  { value: 'deadline_asc', label: 'Due: Earliest First' },
  { value: 'deadline_desc', label: 'Due: Latest First' },
  { value: 'progress_asc', label: 'Progress: Low → High' },
  { value: 'progress_desc', label: 'Progress: High → Low' },
  { value: 'recent_desc', label: 'Recently Updated' },
  { value: 'pc9_asc', label: 'PC9: A → Z' },
  { value: 'pc9_desc', label: 'PC9: Z → A' },
  { value: 'qty_desc', label: 'Qty: High → Low' },
];

export function isValidSortOption(value: unknown): value is SampleSortOption {
  return SAMPLE_SORT_OPTIONS.some((opt) => opt.value === value);
}

function getLatestItemTimestampMs(item: SampleItem): number {
  let latest = 0;
  const candidates: string[] = [];
  if (item.lastUpdatedAt) candidates.push(item.lastUpdatedAt);
  if (item.stages) {
    for (const entry of Object.values(item.stages)) {
      if (entry?.date) candidates.push(entry.date);
    }
  }
  for (const raw of candidates) {
    const trimmed = String(raw).trim();
    if (!trimmed) continue;
    const parsed = Date.parse(trimmed);
    if (!Number.isNaN(parsed) && parsed > latest) {
      latest = parsed;
      continue;
    }
    const flex = parseFlexibleDateTimestamp(trimmed);
    if (flex !== null && flex > latest) {
      latest = flex;
    }
  }
  return latest;
}

function comparePc9(a: SampleItem, b: SampleItem): number {
  return a.pc9.localeCompare(b.pc9, undefined, { numeric: true, sensitivity: 'base' });
}

function compareDeadline(a: SampleItem, b: SampleItem, desc: boolean): number {
  const ta = parseFlexibleDateTimestamp(a.deadline);
  const tb = parseFlexibleDateTimestamp(b.deadline);
  if (ta !== null && tb !== null && ta !== tb) {
    return desc ? tb - ta : ta - tb;
  }
  if (ta !== null && tb === null) return -1;
  if (ta === null && tb !== null) return 1;
  return comparePc9(a, b);
}

export function sortSampleItems(
  items: SampleItem[],
  sortOption: SampleSortOption,
): SampleItem[] {
  if (sortOption === 'default' || items.length <= 1) {
    return items;
  }

  const copy = [...items];
  switch (sortOption) {
    case 'deadline_asc':
      return copy.sort((a, b) => compareDeadline(a, b, false));
    case 'deadline_desc':
      return copy.sort((a, b) => compareDeadline(a, b, true));
    case 'progress_asc': {
      const pctCache = new Map(copy.map((i) => [i.id, getItemProgress(i).pct]));
      return copy.sort((a, b) => {
        const diff = (pctCache.get(a.id) ?? 0) - (pctCache.get(b.id) ?? 0);
        return diff !== 0 ? diff : comparePc9(a, b);
      });
    }
    case 'progress_desc': {
      const pctCache = new Map(copy.map((i) => [i.id, getItemProgress(i).pct]));
      return copy.sort((a, b) => {
        const diff = (pctCache.get(b.id) ?? 0) - (pctCache.get(a.id) ?? 0);
        return diff !== 0 ? diff : comparePc9(a, b);
      });
    }
    case 'recent_desc': {
      const tsCache = new Map(copy.map((i) => [i.id, getLatestItemTimestampMs(i)]));
      return copy.sort((a, b) => {
        const diff = (tsCache.get(b.id) ?? 0) - (tsCache.get(a.id) ?? 0);
        return diff !== 0 ? diff : comparePc9(a, b);
      });
    }
    case 'pc9_asc':
      return copy.sort(comparePc9);
    case 'pc9_desc':
      return copy.sort((a, b) => comparePc9(b, a));
    case 'qty_desc':
      return copy.sort((a, b) => {
        const diff = (Number(b.qty) || 0) - (Number(a.qty) || 0);
        return diff !== 0 ? diff : comparePc9(a, b);
      });
  }
}

export function sortSampleGroups(
  groups: SampleGroup[],
  sortOption: SampleSortOption,
  organizeMode: OrganizeMode,
): SampleGroup[] {
  if (sortOption === 'default' || groups.length === 0) {
    return groups;
  }

  const mapped = groups.map((group) => ({
    ...group,
    items: sortSampleItems(group.items, sortOption),
  }));

  if (organizeMode === 'date' && (sortOption === 'deadline_desc' || sortOption === 'deadline_asc')) {
    const desc = sortOption === 'deadline_desc';
    mapped.sort((a, b) => {
      const aTbd = a.sortValue === Number.MAX_SAFE_INTEGER;
      const bTbd = b.sortValue === Number.MAX_SAFE_INTEGER;
      if (aTbd && !bTbd) return 1;
      if (!aTbd && bTbd) return -1;
      if (a.sortValue !== b.sortValue) {
        return desc ? b.sortValue - a.sortValue : a.sortValue - b.sortValue;
      }
      return a.label.localeCompare(b.label);
    });
  }

  return mapped;
}
