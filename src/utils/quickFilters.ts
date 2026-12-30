import type { SampleItem } from '../types/sampling';
import {
  getItemProgress,
  hasAwbWorkflow,
  hasFitReworkReviewWorkflow,
  isGeneralSealerOrFitSample,
  isSampleCompleted,
  isSampleRejected,
  parseFlexibleDateTimestamp,
} from './samplingDomain';

export type QuickFilterId =
  | 'all'
  | 'due_today'
  | 'overdue'
  | 'pending_dispatch'
  | 'fit_approved'
  | 'in_progress'
  | 'completed';

export interface QuickFilterDefinition {
  id: QuickFilterId;
  label: string;
}

export interface QuickFilterOption extends QuickFilterDefinition {
  count: number;
}

export const QUICK_FILTER_DEFINITIONS: readonly QuickFilterDefinition[] = [
  { id: 'all', label: 'All' },
  { id: 'due_today', label: 'Due Today' },
  { id: 'overdue', label: 'Overdue' },
  { id: 'pending_dispatch', label: 'Pending Dispatch' },
  { id: 'fit_approved', label: 'Fit Approved' },
  { id: 'in_progress', label: 'In Progress' },
  { id: 'completed', label: 'Completed' },
];

function getLocalDayBoundsMs(nowMs: number): { startMs: number; endMs: number } {
  const dt = new Date(nowMs);
  const startMs = new Date(
    dt.getFullYear(),
    dt.getMonth(),
    dt.getDate(),
    0,
    0,
    0,
    0,
  ).getTime();
  return { startMs, endMs: startMs + 24 * 60 * 60 * 1000 };
}

function getDeadlineLocalStartMs(deadlineRaw: string): number | null {
  const utcMidnight = parseFlexibleDateTimestamp(deadlineRaw);
  if (utcMidnight === null) return null;
  const dt = new Date(utcMidnight);
  return new Date(
    dt.getUTCFullYear(),
    dt.getUTCMonth(),
    dt.getUTCDate(),
    0,
    0,
    0,
    0,
  ).getTime();
}

export function isSampleDispatched(item: SampleItem): boolean {
  return Boolean(item.stages?.sending_date?.checked) || Boolean(item.stages?.awb?.checked);
}

export function isSampleFitApproved(item: SampleItem): boolean {
  if (isGeneralSealerOrFitSample(item.brand, item.category, item.sampleType)) {
    return item.stages?.fit_finish_review?.outcome === 'approved';
  }
  if (hasFitReworkReviewWorkflow(item.brand, item.category, item.sampleType)) {
    return (
      item.stages?.fit_review?.outcome === 'approved' ||
      Boolean(item.stages?.re_fit_approved?.checked)
    );
  }
  return (
    item.stages?.fit_review?.outcome === 'approved' ||
    item.stages?.fit_finish_review?.outcome === 'approved' ||
    Boolean(item.stages?.fit_review?.checked && item.stages?.fit_review?.outcome !== 'rejected') ||
    Boolean(item.stages?.re_fit_approved?.checked)
  );
}

export function isSamplePendingDispatch(item: SampleItem): boolean {
  if (!hasAwbWorkflow(item.brand, item.category, item.sampleType)) {
    return false;
  }
  if (isSampleRejected(item) || isSampleCompleted(item) || isSampleDispatched(item)) {
    return false;
  }
  if (item.stages?.ready_to_send?.checked) {
    return true;
  }
  if (!item.stages?.ready_for_review?.checked) {
    return false;
  }
  if (isGeneralSealerOrFitSample(item.brand, item.category, item.sampleType)) {
    return item.stages?.fit_finish_review?.outcome === 'approved';
  }
  if (hasFitReworkReviewWorkflow(item.brand, item.category, item.sampleType)) {
    return (
      item.stages?.fit_review?.outcome === 'approved' ||
      Boolean(item.stages?.re_fit_approved?.checked)
    );
  }
  return false;
}

export function isSampleDueToday(item: SampleItem, nowMs = Date.now()): boolean {
  if (isSampleCompleted(item) || isSampleRejected(item) || isSampleDispatched(item)) {
    return false;
  }
  const deadlineStart = getDeadlineLocalStartMs(item.deadline);
  if (deadlineStart === null) return false;
  const { startMs, endMs } = getLocalDayBoundsMs(nowMs);
  return deadlineStart >= startMs && deadlineStart < endMs;
}

export function isSampleOverdue(item: SampleItem, nowMs = Date.now()): boolean {
  if (isSampleCompleted(item) || isSampleRejected(item) || isSampleDispatched(item)) {
    return false;
  }
  const deadlineStart = getDeadlineLocalStartMs(item.deadline);
  if (deadlineStart === null) return false;
  const { startMs } = getLocalDayBoundsMs(nowMs);
  return deadlineStart < startMs;
}

export function matchesQuickFilter(
  item: SampleItem,
  filterId: QuickFilterId,
  nowMs = Date.now(),
): boolean {
  switch (filterId) {
    case 'all':
      return true;
    case 'due_today':
      return isSampleDueToday(item, nowMs);
    case 'overdue':
      return isSampleOverdue(item, nowMs);
    case 'pending_dispatch':
      return isSamplePendingDispatch(item);
    case 'fit_approved':
      return isSampleFitApproved(item);
    case 'in_progress': {
      if (isSampleCompleted(item) || isSampleRejected(item)) return false;
      const { done } = getItemProgress(item);
      return done > 0;
    }
    case 'completed':
      return isSampleCompleted(item);
  }
}

export function applyQuickFilter(
  items: SampleItem[],
  filterId: QuickFilterId,
  nowMs = Date.now(),
): SampleItem[] {
  if (filterId === 'all') return items;
  return items.filter((item) => matchesQuickFilter(item, filterId, nowMs));
}

export function getQuickFilterOptions(
  items: SampleItem[],
  nowMs = Date.now(),
): QuickFilterOption[] {
  return QUICK_FILTER_DEFINITIONS.map((def) => ({
    ...def,
    count:
      def.id === 'all'
        ? items.length
        : items.filter((item) => matchesQuickFilter(item, def.id, nowMs)).length,
  }));
}

export function getQuickFilterLabel(filterId: QuickFilterId): string | null {
  if (filterId === 'all') return null;
  return QUICK_FILTER_DEFINITIONS.find((def) => def.id === filterId)?.label ?? null;
}
