import type { BrandId, CategoryId, SampleItem } from '../types/sampling';
import {
  formatCanonicalDateLabel,
  getItemProgress,
  getStagesFor,
  isGeneralNoAwbSample,
  isGeneralSealerOrFitSample,
  isSampleRejected,
  parseFlexibleDateTimestamp,
} from './samplingDomain';

const DAY_MS = 24 * 60 * 60 * 1000;
const DUE_SOON_WINDOW_DAYS = 2;

export type DueDateHealthStatus =
  | 'met_on_time'
  | 'completed_late'
  | 'overdue'
  | 'due_soon'
  | 'on_track';

export interface GeneralSummaryMetric {
  id: string;
  label: string;
  val: number;
  tone: 'dark' | 'neutral' | 'success' | 'warning' | 'danger' | 'info';
  section: 'due_date' | 'production';
}

export interface StageBreakdownMetric {
  id: string;
  label: string;
  val: number;
  pct: number;
  tone: 'neutral' | 'success' | 'info' | 'warning';
}

export interface DeadlineScheduleRow {
  key: string;
  label: string;
  deadlineTs: number | null;
  daysDelta: number | null;
  total: number;
  totalQty: number;
  sentCount: number;
  metOnTimeCount: number;
  completedLateCount: number;
  overdueCount: number;
  dueSoonCount: number;
  avgProgressPct: number;
}

export interface GeneralDashboardStats {
  totalSamples: number;
  totalQty: number;
  metOnTimeCount: number;
  completedLateCount: number;
  overdueCount: number;
  dueSoonCount: number;
  onTrackCount: number;
  sentOrReadyCount: number;
  awbRecordedCount: number;
  evaluatedDueCount: number;
  onTimeRatePct: number | null;
  overallCompletionPct: number;
  dueSoonQty: number;
  overdueQty: number;
  summaryMetrics: GeneralSummaryMetric[];
  stageBreakdown: StageBreakdownMetric[];
  deadlineRows: DeadlineScheduleRow[];
  axisMax: number;
  axisTicks: number[];
}

function toUtcDayMidnight(tsMs: number): number {
  const dt = new Date(tsMs);
  return Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate());
}

function parseStageCompletionDay(rawDate: string | undefined): number | null {
  if (!rawDate) return null;
  const trimmed = rawDate.trim();
  if (!trimmed) return null;

  // Handle datetime-local or ISO format: YYYY-MM-DD or YYYY-MM-DDTHH:mm
  const isoPrefix = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoPrefix) {
    const y = Number(isoPrefix[1]);
    const m = Number(isoPrefix[2]) - 1;
    const d = Number(isoPrefix[3]);
    if (m >= 0 && m <= 11 && d >= 1 && d <= 31) {
      return Date.UTC(y, m, d);
    }
  }

  return parseFlexibleDateTimestamp(trimmed);
}

function getCompletionDayTimestamp(item: SampleItem): number | null {
  const priorityStages = ['sending_date', 'awb', 'ready_to_send'];
  for (const stageId of priorityStages) {
    const entry = item.stages?.[stageId];
    if (entry?.checked && entry.date) {
      const parsed = parseStageCompletionDay(entry.date);
      if (parsed !== null) return parsed;
    }
  }

  // Fallback to latest checked stage timestamp, then lastUpdatedAt
  let latest: number | null = null;
  for (const entry of Object.values(item.stages || {})) {
    if (!entry?.checked || !entry.date) continue;
    const parsed = parseStageCompletionDay(entry.date);
    if (parsed !== null && (latest === null || parsed > latest)) {
      latest = parsed;
    }
  }
  if (latest !== null) return latest;

  return parseStageCompletionDay(item.lastUpdatedAt);
}

export function classifySampleDueDateHealth(
  item: SampleItem,
  nowMs: number = Date.now(),
): {
  status: DueDateHealthStatus;
  isSentOrReady: boolean;
  deadlineDayTs: number | null;
  completedDayTs: number | null;
  daysDelta: number | null;
} {
  const todayDayTs = toUtcDayMidnight(nowMs);
  const isRejected = isSampleRejected(item);
  const progress = getItemProgress(item);
  const isSentOrReady =
    !isRejected &&
    Boolean(
      item.stages?.awb?.checked ||
        item.stages?.sending_date?.checked ||
        item.stages?.ready_to_send?.checked ||
        (progress.total > 0 && progress.done === progress.total),
    );

  const deadlineDayTs = parseFlexibleDateTimestamp(item.deadline);
  const daysDelta =
    deadlineDayTs !== null ? Math.round((deadlineDayTs - todayDayTs) / DAY_MS) : null;

  if (isSentOrReady) {
    const completedDayTs = getCompletionDayTimestamp(item);
    if (deadlineDayTs !== null && completedDayTs !== null && completedDayTs > deadlineDayTs) {
      return {
        status: 'completed_late',
        isSentOrReady: true,
        deadlineDayTs,
        completedDayTs,
        daysDelta,
      };
    }
    return {
      status: 'met_on_time',
      isSentOrReady: true,
      deadlineDayTs,
      completedDayTs,
      daysDelta,
    };
  }

  if (!isRejected && deadlineDayTs !== null) {
    if (deadlineDayTs < todayDayTs) {
      return {
        status: 'overdue',
        isSentOrReady: false,
        deadlineDayTs,
        completedDayTs: null,
        daysDelta,
      };
    }
    if (deadlineDayTs <= todayDayTs + DUE_SOON_WINDOW_DAYS * DAY_MS) {
      return {
        status: 'due_soon',
        isSentOrReady: false,
        deadlineDayTs,
        completedDayTs: null,
        daysDelta,
      };
    }
  }

  return {
    status: 'on_track',
    isSentOrReady: false,
    deadlineDayTs,
    completedDayTs: null,
    daysDelta,
  };
}

function getStageTone(stageId: string): StageBreakdownMetric['tone'] {
  if (
    stageId === 'ready_to_send' ||
    stageId === 'sending_date' ||
    stageId === 'awb' ||
    stageId === 'cutting_status' ||
    stageId === 'sewing_output'
  ) {
    return 'success';
  }
  if (stageId === 'sewing_input' || stageId === 'wash_received') {
    return 'info';
  }
  if (stageId === 'wash_sent' || stageId === 'in_finishing') {
    return 'warning';
  }
  return 'neutral';
}

export function computeGeneralDashboardStats(
  items: SampleItem[],
  brand: BrandId,
  category: CategoryId,
  nowMs: number = Date.now(),
): GeneralDashboardStats {
  const scoped = items.filter(
    (item) => item.brand === brand && item.category === category,
  );
  const baseStages = getStagesFor(brand, category);
  const allGeneralNoAwb =
    category === 'general' &&
    scoped.length > 0 &&
    scoped.every((item) => isGeneralNoAwbSample(brand, category, item.sampleType));
  const stages = allGeneralNoAwb
    ? baseStages.filter((s) => s.id !== 'awb')
    : [...baseStages];
  if (
    category === 'general' &&
    scoped.some((item) => isGeneralSealerOrFitSample(brand, category, item.sampleType)) &&
    !stages.some((s) => s.id === 'fit_finish_review')
  ) {
    const readyIdx = stages.findIndex((s) => s.id === 'ready_for_review');
    const reviewStage = { id: 'fit_finish_review', label: 'Fit / Finish Review' };
    if (readyIdx >= 0) stages.splice(readyIdx + 1, 0, reviewStage);
    else stages.push(reviewStage);
  }
  const checked = (item: SampleItem, stageId: string) =>
    Boolean(item.stages?.[stageId]?.checked);

  let totalQty = 0;
  let metOnTimeCount = 0;
  let completedLateCount = 0;
  let overdueCount = 0;
  let dueSoonCount = 0;
  let onTrackCount = 0;
  let dueSoonQty = 0;
  let overdueQty = 0;
  let awbRecordedCount = 0;
  let progressSum = 0;

  const deadlineBuckets = new Map<
    string,
    {
      label: string;
      deadlineTs: number | null;
      daysDelta: number | null;
      total: number;
      totalQty: number;
      sentCount: number;
      metOnTimeCount: number;
      completedLateCount: number;
      overdueCount: number;
      dueSoonCount: number;
      progressSum: number;
    }
  >();

  for (const item of scoped) {
    const qty = Number(item.qty) || 0;
    totalQty += qty;

    const progress = getItemProgress(item);
    progressSum += progress.pct;

    if (item.awbNumber?.trim() || checked(item, 'awb')) {
      awbRecordedCount++;
    }

    const health = classifySampleDueDateHealth(item, nowMs);
    if (health.status === 'met_on_time') metOnTimeCount++;
    else if (health.status === 'completed_late') completedLateCount++;
    else if (health.status === 'overdue') {
      overdueCount++;
      overdueQty += qty;
    } else if (health.status === 'due_soon') {
      dueSoonCount++;
      dueSoonQty += qty;
    } else {
      onTrackCount++;
    }

    const label = formatCanonicalDateLabel(item.deadline);
    const key =
      health.deadlineDayTs !== null
        ? `date_${health.deadlineDayTs}`
        : `date_raw_${label.toLowerCase()}`;

    const existing = deadlineBuckets.get(key) || {
      label,
      deadlineTs: health.deadlineDayTs,
      daysDelta: health.daysDelta,
      total: 0,
      totalQty: 0,
      sentCount: 0,
      metOnTimeCount: 0,
      completedLateCount: 0,
      overdueCount: 0,
      dueSoonCount: 0,
      progressSum: 0,
    };

    existing.total += 1;
    existing.totalQty += qty;
    existing.progressSum += progress.pct;
    if (health.isSentOrReady) existing.sentCount += 1;
    if (health.status === 'met_on_time') existing.metOnTimeCount += 1;
    if (health.status === 'completed_late') existing.completedLateCount += 1;
    if (health.status === 'overdue') existing.overdueCount += 1;
    if (health.status === 'due_soon') existing.dueSoonCount += 1;

    deadlineBuckets.set(key, existing);
  }

  const totalSamples = scoped.length;
  const sentOrReadyCount = metOnTimeCount + completedLateCount;
  const evaluatedDueCount = metOnTimeCount + completedLateCount + overdueCount;
  const onTimeRatePct =
    evaluatedDueCount > 0
      ? Math.round((metOnTimeCount / evaluatedDueCount) * 100)
      : null;
  const overallCompletionPct =
    totalSamples > 0 ? Math.round(progressSum / totalSamples) : 0;

  const count = (fn: (item: SampleItem) => boolean) => scoped.filter(fn).length;

  const summaryMetrics: GeneralSummaryMetric[] = [
    { id: 'total_pc9', label: 'Total PC9', val: totalSamples, tone: 'dark', section: 'due_date' },
    { id: 'met_on_time', label: 'Met Due Date (On Time)', val: metOnTimeCount, tone: 'success', section: 'due_date' },
    { id: 'on_track', label: 'On Track (Before Due)', val: onTrackCount, tone: 'info', section: 'due_date' },
    { id: 'due_soon', label: 'Due Within 2 Days', val: dueSoonCount, tone: 'warning', section: 'due_date' },
    { id: 'overdue', label: 'Overdue (Past Due)', val: overdueCount, tone: 'danger', section: 'due_date' },
    { id: 'completed_late', label: 'Sent After Due Date', val: completedLateCount, tone: 'warning', section: 'due_date' },
    { id: 'fabric_inhouse', label: 'Fabric In-House', val: count((i) => checked(i, 'fabric_inhouse')), tone: 'neutral', section: 'production' },
    { id: 'shrinkage_done', label: 'Shrinkage Done', val: count((i) => checked(i, 'shrinkage_done')), tone: 'neutral', section: 'production' },
    { id: 'cutting_complete', label: 'Cutting Complete', val: count((i) => checked(i, 'cutting_status')), tone: 'success', section: 'production' },
    { id: 'cutting_pending', label: 'Cutting Pending', val: count((i) => checked(i, 'fabric_inhouse') && !checked(i, 'cutting_status')), tone: 'warning', section: 'production' },
    { id: 'sewing_complete', label: 'Sewing Complete', val: count((i) => checked(i, 'sewing_output')), tone: 'success', section: 'production' },
    { id: 'sewing_pending', label: 'Sewing Pending', val: count((i) => checked(i, 'cutting_status') && !checked(i, 'sewing_input')), tone: 'warning', section: 'production' },
    { id: 'wash_received', label: 'Wash Received', val: count((i) => checked(i, 'wash_received')), tone: 'info', section: 'production' },
    { id: 'in_finishing', label: 'In Finishing', val: count((i) => checked(i, 'in_finishing')), tone: 'neutral', section: 'production' },
    { id: 'ready_to_send', label: 'Ready to Send', val: count((i) => checked(i, 'ready_to_send')), tone: 'success', section: 'production' },
    ...(!allGeneralNoAwb || awbRecordedCount > 0
      ? [
          {
            id: 'awb_recorded',
            label: 'AWB Recorded',
            val: awbRecordedCount,
            tone: 'success' as const,
            section: 'production' as const,
          },
        ]
      : []),
  ];

  const stageBreakdown: StageBreakdownMetric[] = stages.map((stage) => {
    const val = count((i) => checked(i, stage.id));
    const pct = totalSamples > 0 ? Math.round((val / totalSamples) * 100) : 0;
    return {
      id: stage.id,
      label: stage.label,
      val,
      pct,
      tone: getStageTone(stage.id),
    };
  });

  const maxVal = Math.max(totalSamples, ...stageBreakdown.map((m) => m.val), 0);
  let axisMax = 4;
  let axisTicks = [0, 1, 2, 3, 4];
  if (maxVal === 0) {
    axisMax = 1;
    axisTicks = [0];
  } else if (maxVal <= 5) {
    axisMax = maxVal;
    axisTicks = Array.from({ length: maxVal + 1 }, (_, i) => i);
  } else {
    const step = Math.ceil(maxVal / 4);
    axisMax = step * 4;
    axisTicks = [0, step, step * 2, step * 3, axisMax];
  }

  const deadlineRows: DeadlineScheduleRow[] = Array.from(deadlineBuckets.entries())
    .map(([key, bucket]) => ({
      key,
      label: bucket.label,
      deadlineTs: bucket.deadlineTs,
      daysDelta: bucket.daysDelta,
      total: bucket.total,
      totalQty: bucket.totalQty,
      sentCount: bucket.sentCount,
      metOnTimeCount: bucket.metOnTimeCount,
      completedLateCount: bucket.completedLateCount,
      overdueCount: bucket.overdueCount,
      dueSoonCount: bucket.dueSoonCount,
      avgProgressPct: bucket.total > 0 ? Math.round(bucket.progressSum / bucket.total) : 0,
    }))
    .sort((a, b) => {
      if (a.deadlineTs !== null && b.deadlineTs !== null && a.deadlineTs !== b.deadlineTs) {
        return a.deadlineTs - b.deadlineTs;
      }
      if (a.deadlineTs !== null && b.deadlineTs === null) return -1;
      if (a.deadlineTs === null && b.deadlineTs !== null) return 1;
      return a.label.localeCompare(b.label);
    });

  return {
    totalSamples,
    totalQty,
    metOnTimeCount,
    completedLateCount,
    overdueCount,
    dueSoonCount,
    onTrackCount,
    sentOrReadyCount,
    awbRecordedCount,
    evaluatedDueCount,
    onTimeRatePct,
    overallCompletionPct,
    dueSoonQty,
    overdueQty,
    summaryMetrics,
    stageBreakdown,
    deadlineRows,
    axisMax,
    axisTicks,
  };
}
