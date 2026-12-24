import { memo, useMemo, useState } from 'react';
import { CalendarClock, ChevronDown, ChevronUp } from 'lucide-react';
import type { BrandId, CategoryId, SampleItem } from '../types/sampling';
import {
  computeGeneralDashboardStats,
  type DeadlineScheduleRow,
  type GeneralSummaryMetric,
  type StageBreakdownMetric,
} from '../utils/generalDashboardMetrics';
import { shouldDefaultCollapseDashboard } from '../utils/samplingDomain';

const DASHBOARD_COLLAPSE_KEY = 'dekko_general_dashboard_collapsed';

interface GeneralSamplingDashboardProps {
  items: SampleItem[];
  brand: BrandId;
  category: CategoryId;
  categoryName: string;
  nowMs: number;
  filterLabel?: string | null;
  onJumpToDeadlineGroup: (groupKey: string) => void;
}

function getStageBarColor(metric: StageBreakdownMetric): string {
  switch (metric.tone) {
    case 'success':
      return 'bg-emerald-500/85 dark:bg-emerald-400/85';
    case 'info':
      return 'bg-sky-500/85 dark:bg-sky-400/85';
    case 'warning':
      return 'bg-amber-500/85 dark:bg-amber-400/85';
    default:
      return 'bg-slate-600/75 dark:bg-slate-300/75';
  }
}

function getSummaryValueClass(metric: GeneralSummaryMetric, isTotal: boolean): string {
  if (isTotal) return 'text-slate-950 dark:text-white';
  if (metric.val <= 0) return 'text-slate-400 dark:text-slate-500';
  switch (metric.tone) {
    case 'success':
      return 'text-emerald-700 dark:text-emerald-300';
    case 'warning':
      return 'text-amber-700 dark:text-amber-300';
    case 'danger':
      return 'text-rose-700 dark:text-rose-300';
    case 'info':
      return 'text-sky-700 dark:text-sky-300';
    default:
      return 'text-slate-900 dark:text-slate-100';
  }
}

function formatDeadlineTimingText(row: DeadlineScheduleRow): {
  text: string;
  toneClass: string;
} {
  if (row.sentCount === row.total && row.total > 0) {
    if (row.completedLateCount > 0) {
      return {
        text: `${row.metOnTimeCount}/${row.total} met on time`,
        toneClass: 'text-amber-700 dark:text-amber-300',
      };
    }
    return {
      text: 'All met on time',
      toneClass: 'text-emerald-700 dark:text-emerald-400',
    };
  }

  if (row.daysDelta === null) {
    return { text: 'No due date', toneClass: 'text-slate-500 dark:text-slate-400' };
  }
  if (row.daysDelta < 0) {
    return {
      text: `${Math.abs(row.daysDelta)}d overdue`,
      toneClass: 'text-rose-700 dark:text-rose-400',
    };
  }
  if (row.daysDelta === 0) {
    return { text: 'Due today', toneClass: 'text-amber-700 dark:text-amber-300' };
  }
  if (row.daysDelta <= 2) {
    return {
      text: `Due in ${row.daysDelta}d`,
      toneClass: 'text-amber-700 dark:text-amber-300',
    };
  }
  return {
    text: `In ${row.daysDelta}d`,
    toneClass: 'text-sky-700 dark:text-sky-300',
  };
}

export const GeneralSamplingDashboard = memo(function GeneralSamplingDashboard({
  items,
  brand,
  category,
  categoryName,
  nowMs,
  filterLabel,
  onJumpToDeadlineGroup,
}: GeneralSamplingDashboardProps) {
  const [isCollapsed, setIsCollapsed] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem(DASHBOARD_COLLAPSE_KEY);
      if (saved === '1') return true;
      if (saved === '0') return false;
      const devMem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
      return shouldDefaultCollapseDashboard(window.innerWidth, devMem);
    } catch {
      return false;
    }
  });
  const [showAllDeadlines, setShowAllDeadlines] = useState(false);

  const stats = useMemo(
    () => (isCollapsed ? null : computeGeneralDashboardStats(items, brand, category, nowMs)),
    [isCollapsed, items, brand, category, nowMs],
  );
  const compactCount = useMemo(
    () => (isCollapsed ? items.filter((i) => i.brand === brand && i.category === category).length : 0),
    [isCollapsed, items, brand, category],
  );

  const toggleCollapsed = () => {
    setIsCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(DASHBOARD_COLLAPSE_KEY, next ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  if (isCollapsed || !stats) {
    return (
      <section
        aria-label={`${categoryName} Detailed On-Time Dashboard`}
        data-testid="general-sampling-dashboard"
        className="space-y-3"
      >
        <div className="liquid-surface rounded-2xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <CalendarClock
              className="w-4 h-4 text-slate-600 dark:text-slate-300 shrink-0"
              aria-hidden="true"
            />
            <h2 className="text-xs sm:text-sm font-bold tracking-tight text-slate-900 dark:text-slate-50 truncate">
              {categoryName} — On-Time Due Date Dashboard
              {filterLabel && (
                <span
                  data-testid="general-active-filter-label"
                  className="ml-1.5 font-semibold text-emerald-700 dark:text-emerald-300"
                >
                  · {filterLabel}
                </span>
              )}
            </h2>
          </div>

          <div className="flex items-center gap-3 text-[11px] sm:text-xs text-slate-600 dark:text-slate-300">
            <span className="font-mono tabular-nums">{compactCount} PC9</span>
            <button
              type="button"
              onClick={toggleCollapsed}
              data-testid="toggle-general-dashboard-btn"
              aria-expanded={false}
              className="liquid-btn inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border border-slate-900/10 dark:border-white/15 bg-white/75 dark:bg-white/10 text-slate-700 dark:text-slate-100 hover:bg-white dark:hover:bg-white/15 cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>Show</span>
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>
    );
  }

  const dueDateSummaryMetrics = stats.summaryMetrics.filter(
    (m) => m.section === 'due_date',
  );
  const productionSummaryMetrics = stats.summaryMetrics.filter(
    (m) => m.section === 'production',
  );

  const visibleDeadlines = showAllDeadlines
    ? stats.deadlineRows
    : stats.deadlineRows.slice(0, 5);

  const totalForBar = Math.max(stats.totalSamples, 1);
  const metPct = (stats.metOnTimeCount / totalForBar) * 100;
  const onTrackPct = (stats.onTrackCount / totalForBar) * 100;
  const dueSoonPct = (stats.dueSoonCount / totalForBar) * 100;
  const lateAndOverduePct =
    ((stats.overdueCount + stats.completedLateCount) / totalForBar) * 100;

  const onTimeCardClass =
    stats.onTimeRatePct === null
      ? 'bg-white/75 dark:bg-white/[0.07] border-slate-900/10 dark:border-white/15'
      : stats.onTimeRatePct >= 80
        ? 'bg-emerald-50/85 dark:bg-emerald-500/12 border-emerald-300/65 dark:border-emerald-400/25'
        : stats.onTimeRatePct >= 50
          ? 'bg-amber-50/85 dark:bg-amber-500/12 border-amber-300/65 dark:border-amber-400/25'
          : 'bg-rose-50/85 dark:bg-rose-500/12 border-rose-300/65 dark:border-rose-400/25';

  const onTimeHeadingClass =
    stats.onTimeRatePct === null
      ? 'text-slate-600 dark:text-slate-300'
      : stats.onTimeRatePct >= 80
        ? 'text-emerald-900 dark:text-emerald-200'
        : stats.onTimeRatePct >= 50
          ? 'text-amber-900 dark:text-amber-200'
          : 'text-rose-900 dark:text-rose-200';

  const onTimeNumberClass =
    stats.onTimeRatePct === null
      ? 'text-slate-950 dark:text-white'
      : stats.onTimeRatePct >= 80
        ? 'text-emerald-950 dark:text-emerald-100'
        : stats.onTimeRatePct >= 50
          ? 'text-amber-950 dark:text-amber-100'
          : 'text-rose-950 dark:text-rose-100';

  const onTimeSubClass =
    stats.onTimeRatePct === null
      ? 'text-slate-500 dark:text-slate-400'
      : stats.onTimeRatePct >= 80
        ? 'text-emerald-800 dark:text-emerald-300'
        : stats.onTimeRatePct >= 50
          ? 'text-amber-800 dark:text-amber-300'
          : 'text-rose-800 dark:text-rose-300';

  return (
    <section
      aria-label={`${categoryName} Detailed On-Time Dashboard`}
      data-testid="general-sampling-dashboard"
      className="space-y-3"
    >
      <div className="liquid-surface rounded-2xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <CalendarClock
            className="w-4 h-4 text-slate-600 dark:text-slate-300 shrink-0"
            aria-hidden="true"
          />
          <h2 className="text-xs sm:text-sm font-bold tracking-tight text-slate-900 dark:text-slate-50 truncate">
            {categoryName} — On-Time Due Date Dashboard
            {filterLabel && (
              <span
                data-testid="general-active-filter-label"
                className="ml-1.5 font-semibold text-emerald-700 dark:text-emerald-300"
              >
                · {filterLabel}
              </span>
            )}
          </h2>
        </div>

        <div className="flex items-center gap-3 text-[11px] sm:text-xs text-slate-600 dark:text-slate-300">
          <span className="font-mono tabular-nums">
            {stats.totalSamples} PC9
          </span>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
            ·
          </span>
          <span className="font-mono tabular-nums">{stats.totalQty} pcs</span>
          <span aria-hidden="true" className="hidden sm:inline text-slate-300 dark:text-slate-600">
            ·
          </span>
          <span className="hidden sm:inline font-mono tabular-nums">
            {stats.overallCompletionPct}% avg progress
          </span>
          <button
            type="button"
            onClick={toggleCollapsed}
            data-testid="toggle-general-dashboard-btn"
            aria-expanded={!isCollapsed}
            className="liquid-btn inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border border-slate-900/10 dark:border-white/15 bg-white/75 dark:bg-white/10 text-slate-700 dark:text-slate-100 hover:bg-white dark:hover:bg-white/15 cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>Hide</span>
            <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {!isCollapsed && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
          <div className="xl:col-span-5 liquid-surface rounded-3xl overflow-hidden flex flex-col">
            <div className="px-5 py-3.5 bg-slate-900/[0.03] dark:bg-white/[0.05] border-b border-slate-900/8 dark:border-white/10 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <h3 className="text-xs font-bold tracking-wider uppercase text-slate-800 dark:text-slate-100 shrink-0">
                  Detailed Summary
                </h3>
                {filterLabel && (
                  <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 truncate">
                    · {filterLabel}
                  </span>
                )}
              </div>
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 shrink-0">
                Count
              </span>
            </div>

            <div className="divide-y divide-slate-900/6 dark:divide-white/8 flex-1">
              {dueDateSummaryMetrics.map((metric) => {
                const isTotal = metric.id === 'total_pc9';
                return (
                  <div
                    key={metric.id}
                    data-testid={`gen-metric-${metric.id}`}
                    className={`px-5 py-2.5 flex items-center justify-between gap-3 transition-colors ${
                      isTotal
                        ? 'bg-slate-900/[0.025] dark:bg-white/[0.04]'
                        : 'hover:bg-white/60 dark:hover:bg-white/[0.04]'
                    }`}
                  >
                    <span
                      className={
                        isTotal
                          ? 'text-[13px] font-bold text-slate-950 dark:text-white'
                          : 'text-[13px] font-medium text-slate-700 dark:text-slate-200'
                      }
                    >
                      {metric.label}
                    </span>
                    <span
                      className={`font-mono tabular-nums text-[13px] font-bold ${getSummaryValueClass(metric, isTotal)}`}
                    >
                      {metric.val}
                    </span>
                  </div>
                );
              })}

              <div className="px-5 py-2 bg-slate-900/[0.025] dark:bg-white/[0.035] flex items-center justify-between">
                <span className="text-[11px] font-bold tracking-wide text-slate-500 dark:text-slate-400">
                  Production Milestones
                </span>
                <span className="text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500">
                  {stats.totalSamples} PC9
                </span>
              </div>

              {productionSummaryMetrics.map((metric) => (
                <div
                  key={metric.id}
                  data-testid={`gen-metric-${metric.id}`}
                  className="px-5 py-2 flex items-center justify-between gap-3 hover:bg-white/60 dark:hover:bg-white/[0.04] transition-colors"
                >
                  <span className="text-[13px] font-medium text-slate-700 dark:text-slate-200">
                    {metric.label}
                  </span>
                  <span
                    className={`font-mono tabular-nums text-[13px] font-bold ${getSummaryValueClass(metric, false)}`}
                  >
                    {metric.val}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="xl:col-span-7 flex flex-col gap-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
              <div
                data-testid="gen-kpi-ontime-rate"
                className={`rounded-2xl p-3 sm:p-4 border shadow-xs ${onTimeCardClass}`}
              >
                <div className={`text-xs font-semibold ${onTimeHeadingClass}`}>
                  On-Time Meet Due
                </div>
                <div
                  className={`text-2xl sm:text-[28px] font-bold font-mono tabular-nums mt-1.5 sm:mt-2 leading-none ${onTimeNumberClass}`}
                >
                  {stats.onTimeRatePct !== null ? `${stats.onTimeRatePct}%` : '—'}
                </div>
                <div className={`text-[11px] font-medium mt-1.5 sm:mt-2 ${onTimeSubClass}`}>
                  {stats.evaluatedDueCount > 0
                    ? `${stats.metOnTimeCount}/${stats.evaluatedDueCount} met due`
                    : stats.totalSamples > 0
                      ? 'All open on track'
                      : 'No samples yet'}
                </div>
              </div>

              <div
                data-testid="gen-kpi-due-soon"
                className="rounded-2xl p-3 sm:p-4 bg-amber-50 dark:bg-amber-500/12 border border-amber-300/70 dark:border-amber-400/25 shadow-xs"
              >
                <div className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                  Due Within 2 Days
                </div>
                <div className="text-2xl sm:text-[28px] font-bold font-mono tabular-nums text-amber-950 dark:text-amber-100 mt-1.5 sm:mt-2 leading-none">
                  {stats.dueSoonCount}
                </div>
                <div className="text-[11px] font-medium text-amber-800 dark:text-amber-300 mt-1.5 sm:mt-2">
                  {stats.dueSoonQty} pcs urgent
                </div>
              </div>

              <div
                data-testid="gen-kpi-overdue"
                className="rounded-2xl p-3 sm:p-4 bg-rose-50 dark:bg-rose-500/12 border border-rose-300/70 dark:border-rose-400/25 shadow-xs"
              >
                <div className="text-xs font-semibold text-rose-900 dark:text-rose-200">
                  Overdue Past Due
                </div>
                <div className="text-2xl sm:text-[28px] font-bold font-mono tabular-nums text-rose-950 dark:text-rose-100 mt-1.5 sm:mt-2 leading-none">
                  {stats.overdueCount}
                </div>
                <div className="text-[11px] font-medium text-rose-800 dark:text-rose-300 mt-1.5 sm:mt-2">
                  {stats.overdueQty} pcs missed due
                </div>
              </div>

              <div
                data-testid="gen-kpi-sent-awb"
                className="rounded-2xl p-3 sm:p-4 bg-emerald-50 dark:bg-emerald-500/12 border border-emerald-300/70 dark:border-emerald-400/25 shadow-xs"
              >
                <div className="text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                  Sent / Ready
                </div>
                <div className="text-2xl sm:text-[28px] font-bold font-mono tabular-nums text-emerald-950 dark:text-emerald-100 mt-1.5 sm:mt-2 leading-none">
                  {stats.sentOrReadyCount}
                </div>
                <div className="text-[11px] font-medium text-emerald-800 dark:text-emerald-300 mt-1.5 sm:mt-2">
                  {stats.summaryMetrics.some((m) => m.id === 'awb_recorded')
                    ? `${stats.awbRecordedCount} with AWB`
                    : `${stats.sentOrReadyCount} of ${stats.totalSamples} PC9`}
                </div>
              </div>
            </div>

            <div
              data-testid="gen-due-date-schedule"
              className="liquid-surface rounded-3xl p-4 sm:p-5 space-y-3.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold tracking-tight text-slate-900 dark:text-slate-50">
                  Due Date Focus & Schedule Health
                </h3>
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Click a deadline to jump
                </span>
              </div>

              <div className="space-y-2">
                <div
                  role="img"
                  aria-label={`Due date health: ${stats.metOnTimeCount} met on time, ${stats.onTrackCount} on track, ${stats.dueSoonCount} due soon, ${stats.overdueCount + stats.completedLateCount} overdue or late`}
                  className="w-full h-2.5 rounded-full overflow-hidden flex bg-slate-900/8 dark:bg-white/10"
                >
                  {metPct > 0 && (
                    <div
                      className="h-full bg-emerald-500 transition-all duration-300"
                      style={{ width: `${metPct}%` }}
                    />
                  )}
                  {onTrackPct > 0 && (
                    <div
                      className="h-full bg-sky-500 transition-all duration-300"
                      style={{ width: `${onTrackPct}%` }}
                    />
                  )}
                  {dueSoonPct > 0 && (
                    <div
                      className="h-full bg-amber-500 transition-all duration-300"
                      style={{ width: `${dueSoonPct}%` }}
                    />
                  )}
                  {lateAndOverduePct > 0 && (
                    <div
                      className="h-full bg-rose-500 transition-all duration-300"
                      style={{ width: `${lateAndOverduePct}%` }}
                    />
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600 dark:text-slate-300">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-xs bg-emerald-500 shrink-0" aria-hidden="true" />
                    Met On Time <strong className="font-mono tabular-nums text-slate-900 dark:text-white">{stats.metOnTimeCount}</strong>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-xs bg-sky-500 shrink-0" aria-hidden="true" />
                    On Track <strong className="font-mono tabular-nums text-slate-900 dark:text-white">{stats.onTrackCount}</strong>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-xs bg-amber-500 shrink-0" aria-hidden="true" />
                    Due ≤2d <strong className="font-mono tabular-nums text-slate-900 dark:text-white">{stats.dueSoonCount}</strong>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-xs bg-rose-500 shrink-0" aria-hidden="true" />
                    Overdue / Late <strong className="font-mono tabular-nums text-slate-900 dark:text-white">{stats.overdueCount + stats.completedLateCount}</strong>
                  </span>
                </div>
              </div>

              {stats.deadlineRows.length === 0 ? (
                <div className="pt-2 border-t border-slate-900/8 dark:border-white/10 text-xs text-slate-500 dark:text-slate-400">
                  Add samples or upload a requisition sheet to track due-date performance here.
                </div>
              ) : (
                <div className="pt-2 border-t border-slate-900/8 dark:border-white/10 divide-y divide-slate-900/6 dark:divide-white/8">
                  {visibleDeadlines.map((row) => {
                    const timing = formatDeadlineTimingText(row);
                    const barColor =
                      row.overdueCount > 0
                        ? 'bg-rose-500'
                        : row.dueSoonCount > 0
                          ? 'bg-amber-500'
                          : row.sentCount === row.total
                            ? 'bg-emerald-500'
                            : 'bg-sky-500';
                    return (
                      <button
                        key={row.key}
                        type="button"
                        onClick={() => onJumpToDeadlineGroup(row.key)}
                        className="w-full py-2 px-1.5 -mx-1.5 rounded-xl flex items-center justify-between gap-3 text-left hover:bg-slate-900/[0.04] dark:hover:bg-white/[0.05] transition-colors cursor-pointer"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs">
                            <span className="font-mono font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                              {row.label}
                            </span>
                            <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                              ·
                            </span>
                            <span className={`font-semibold whitespace-nowrap ${timing.toneClass}`}>
                              {timing.text}
                            </span>
                          </div>
                          <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                            {row.sentCount}/{row.total} sent · {row.totalQty} pcs
                          </div>
                        </div>

                        <div className="w-24 sm:w-32 shrink-0">
                          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums mb-1">
                            <span className="text-slate-500 dark:text-slate-400">Progress</span>
                            <span className="font-semibold text-slate-800 dark:text-slate-200">
                              {row.avgProgressPct}%
                            </span>
                          </div>
                          <div className="w-full h-1.5 rounded-full bg-slate-900/8 dark:bg-white/10 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                              style={{ width: `${row.avgProgressPct}%` }}
                            />
                          </div>
                        </div>
                      </button>
                    );
                  })}

                  {stats.deadlineRows.length > 5 && (
                    <div className="pt-2 flex justify-center">
                      <button
                        type="button"
                        onClick={() => setShowAllDeadlines((prev) => !prev)}
                        className="text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white cursor-pointer"
                      >
                        {showAllDeadlines
                          ? 'Show fewer deadlines'
                          : `Show all ${stats.deadlineRows.length} deadlines`}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div
              data-testid="gen-stage-breakdown-chart"
              className="liquid-surface rounded-3xl p-4 sm:p-5 flex-1 flex flex-col"
            >
              <div className="flex items-center justify-between gap-2 pb-3 sm:pb-4">
                <h3 className="text-sm font-bold tracking-tight text-slate-900 dark:text-slate-50">
                  Stage Completion Breakdown
                </h3>
                <span className="text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap truncate">
                  {filterLabel ? `${filterLabel} · Live PC9 Progress` : 'Live PC9 Progress'}
                </span>
              </div>

              <div className="flex-1 flex flex-col justify-between">
                <div className="relative flex-1 flex flex-col justify-between gap-1.5 py-1">
                  {stats.stageBreakdown.map((metric) => {
                    const widthPct =
                      stats.axisMax > 0
                        ? Math.min(100, (metric.val / stats.axisMax) * 100)
                        : 0;
                    return (
                      <div
                        key={metric.id}
                        className="flex items-center gap-2 sm:gap-3 min-h-[20px]"
                      >
                        <span className="w-28 sm:w-40 text-right text-[11px] sm:text-xs font-medium text-slate-600 dark:text-slate-300 shrink-0 truncate">
                          {metric.label}
                        </span>

                        <div className="flex-1 relative h-4 flex items-center border-l border-slate-900/15 dark:border-white/15 pr-6 sm:pr-7">
                          <div className="relative w-full h-3.5 flex items-center">
                            {metric.val > 0 ? (
                              <>
                                <div
                                  role="img"
                                  aria-label={`${metric.label}: ${metric.val} PC9`}
                                  className={`h-3.5 rounded-r-full transition-all duration-300 ease-out shadow-xs shrink-0 ${getStageBarColor(metric)}`}
                                  style={{ width: `${widthPct}%` }}
                                />
                                <span className="ml-1.5 sm:ml-2 font-mono tabular-nums text-[11px] font-semibold text-slate-700 dark:text-slate-200 shrink-0">
                                  {metric.val}
                                </span>
                              </>
                            ) : (
                              <div
                                aria-label={`${metric.label}: 0 PC9`}
                                className="w-[2px] h-3.5 rounded-r-full bg-slate-400/50 dark:bg-slate-500/50"
                              />
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="flex items-center gap-2 sm:gap-3 pt-2 mt-1">
                  <div className="w-28 sm:w-40 shrink-0" aria-hidden="true" />
                  <div className="flex-1 pr-6 sm:pr-7">
                    <div className="border-t border-slate-900/12 dark:border-white/15 pt-1.5 flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {stats.axisTicks.map((tick) => (
                        <span key={tick}>{tick}</span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
});
