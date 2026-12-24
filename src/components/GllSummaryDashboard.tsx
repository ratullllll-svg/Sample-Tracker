import { memo, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { GllMetric, SampleItem } from '../types/sampling';
import {
  computeGllDashboardStats,
  shouldDefaultCollapseDashboard,
} from '../utils/samplingDomain';

const GLL_DASHBOARD_COLLAPSE_KEY = 'dekko_gll_dashboard_collapsed';

interface GllSummaryDashboardProps {
  items: SampleItem[];
  filterLabel?: string | null;
}

function getBarColorClass(metric: GllMetric): string {
  switch (metric.id) {
    case 'trim_card':
    case 'sample_and_pattern':
      return 'bg-cyan-600/85 dark:bg-cyan-400/85';
    case 'cutting_pending':
    case 'sewing_pending':
    case 'fit_rejected':
      return 'bg-amber-500/85 dark:bg-amber-400/85';
    case 'in_sewing':
    case 'wash_receive':
      return 'bg-sky-500/85 dark:bg-sky-400/85';
    case 'cutting_complete':
    case 'sewing_complete':
    case 'fit_approved':
    case 'ready_to_send':
      return 'bg-emerald-500/85 dark:bg-emerald-400/85';
    default:
      return 'bg-slate-600/75 dark:bg-slate-300/75';
  }
}

function getBaselineTickClass(metric: GllMetric): string {
  switch (metric.id) {
    case 'cutting_pending':
    case 'sewing_pending':
    case 'fit_rejected':
      return 'bg-amber-500/60';
    case 'in_sewing':
    case 'wash_receive':
      return 'bg-sky-500/60';
    case 'fit_approved':
    case 'ready_to_send':
      return 'bg-emerald-500/70';
    default:
      return 'bg-slate-400/50 dark:bg-slate-500/50';
  }
}

export const GllSummaryDashboard = memo(function GllSummaryDashboard({
  items,
  filterLabel,
}: GllSummaryDashboardProps) {
  const [isCollapsed, setIsCollapsed] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem(GLL_DASHBOARD_COLLAPSE_KEY);
      if (saved === '1') return true;
      if (saved === '0') return false;
      const devMem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
      return shouldDefaultCollapseDashboard(window.innerWidth, devMem);
    } catch {
      return false;
    }
  });

  const toggleCollapsed = () => {
    setIsCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(GLL_DASHBOARD_COLLAPSE_KEY, next ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const {
    metrics,
    stageMetrics,
    totalPc9,
    fabricInhouse,
    cuttingPending,
    sewingPending,
    readyToSend,
    readyPct,
    axisMax,
    axisTicks,
  } = useMemo(() => computeGllDashboardStats(items), [items]);

  if (isCollapsed) {
    return (
      <section
        aria-label="GLL, LF and MS Individual Summary Dashboard"
        data-testid="gll-summary-dashboard"
        className="liquid-surface rounded-2xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2"
      >
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <h2 className="text-xs sm:text-sm font-bold tracking-tight text-slate-900 dark:text-slate-50">
            GLL / LF / MS Summary
          </h2>
          {filterLabel && (
            <span
              data-testid="gll-active-filter-label"
              className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 truncate"
            >
              · {filterLabel}
            </span>
          )}
          <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
            · {totalPc9} PC9 · {readyToSend} ready ({readyPct}%)
          </span>
        </div>
        <button
          type="button"
          onClick={toggleCollapsed}
          aria-expanded={false}
          data-testid="gll-dashboard-toggle-btn"
          className="liquid-btn inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border border-slate-900/10 dark:border-white/15 bg-white/75 dark:bg-white/10 text-slate-700 dark:text-slate-100 hover:bg-white dark:hover:bg-white/15 cursor-pointer whitespace-nowrap"
        >
          <span>Show</span>
          <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </section>
    );
  }

  return (
    <section
      aria-label="GLL, LF and MS Individual Summary Dashboard"
      data-testid="gll-summary-dashboard"
      className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch"
    >
      <div className="xl:col-span-5 liquid-surface rounded-3xl overflow-hidden flex flex-col">
        <div className="px-5 py-3.5 bg-slate-900/[0.03] dark:bg-white/[0.05] border-b border-slate-900/8 dark:border-white/10 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <h2 className="text-xs font-bold tracking-wider uppercase text-slate-800 dark:text-slate-100 shrink-0">
              SUMMARY
            </h2>
            {filterLabel && (
              <span
                data-testid="gll-active-filter-label"
                className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 truncate"
              >
                · {filterLabel}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Count
            </span>
            <button
              type="button"
              onClick={toggleCollapsed}
              aria-expanded={true}
              data-testid="gll-dashboard-toggle-btn"
              className="liquid-btn inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border border-slate-900/10 dark:border-white/15 bg-white/75 dark:bg-white/10 text-slate-700 dark:text-slate-100 hover:bg-white dark:hover:bg-white/15 cursor-pointer"
            >
              <span>Hide</span>
              <ChevronUp className="w-3 h-3" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="divide-y divide-slate-900/6 dark:divide-white/8 flex-1">
          {metrics.map((metric) => {
            const isTotal = metric.id === 'total_pc9';
            return (
              <div
                key={metric.id}
                data-testid={`gll-metric-${metric.id}`}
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
                  className={`font-mono tabular-nums text-[13px] font-bold ${
                    isTotal
                      ? 'text-slate-950 dark:text-white'
                      : metric.val > 0 && metric.tone === 'warning'
                        ? 'text-amber-700 dark:text-amber-300'
                        : metric.val > 0 && metric.tone === 'success'
                          ? 'text-emerald-700 dark:text-emerald-300'
                          : metric.val > 0 && metric.tone === 'info'
                            ? 'text-sky-700 dark:text-sky-300'
                            : 'text-slate-900 dark:text-slate-100'
                  }`}
                >
                  {metric.val}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      <div className="xl:col-span-7 flex flex-col gap-4">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
          <div
            data-testid="gll-kpi-total"
            className="rounded-2xl p-3 sm:p-4 bg-white dark:bg-white/[0.06] border border-slate-900/10 dark:border-white/15 shadow-xs"
          >
            <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              Total PC9
            </div>
            <div className="text-2xl sm:text-[28px] font-bold font-mono tabular-nums text-slate-950 dark:text-white mt-1.5 sm:mt-2 leading-none">
              {totalPc9}
            </div>
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-1.5 sm:mt-2">
              {fabricInhouse} fabric in-house
            </div>
          </div>

          <div
            data-testid="gll-kpi-cutting-pending"
            className="rounded-2xl p-3 sm:p-4 bg-amber-50 dark:bg-amber-500/12 border border-amber-300/70 dark:border-amber-400/25 shadow-xs"
          >
            <div className="text-xs font-semibold text-amber-900 dark:text-amber-200">
              Cutting Pending
            </div>
            <div className="text-2xl sm:text-[28px] font-bold font-mono tabular-nums text-amber-950 dark:text-amber-100 mt-1.5 sm:mt-2 leading-none">
              {cuttingPending}
            </div>
            <div className="text-[11px] font-medium text-amber-800 dark:text-amber-300 mt-1.5 sm:mt-2">
              Awaiting cutting
            </div>
          </div>

          <div
            data-testid="gll-kpi-sewing-pending"
            className="rounded-2xl p-3 sm:p-4 bg-sky-50 dark:bg-sky-500/12 border border-sky-300/70 dark:border-sky-400/25 shadow-xs"
          >
            <div className="text-xs font-semibold text-sky-900 dark:text-sky-200">
              Sewing Pending
            </div>
            <div className="text-2xl sm:text-[28px] font-bold font-mono tabular-nums text-sky-950 dark:text-sky-100 mt-1.5 sm:mt-2 leading-none">
              {sewingPending}
            </div>
            <div className="text-[11px] font-medium text-sky-700 dark:text-sky-300 mt-1.5 sm:mt-2">
              Cut, awaiting sewing
            </div>
          </div>

          <div
            data-testid="gll-kpi-ready-to-sent"
            className="rounded-2xl p-3 sm:p-4 bg-emerald-50 dark:bg-emerald-500/12 border border-emerald-300/70 dark:border-emerald-400/25 shadow-xs"
          >
            <div className="text-xs font-semibold text-emerald-900 dark:text-emerald-200">
              Ready to Sent
            </div>
            <div className="text-2xl sm:text-[28px] font-bold font-mono tabular-nums text-emerald-950 dark:text-emerald-100 mt-1.5 sm:mt-2 leading-none">
              {readyToSend}
            </div>
            <div className="text-[11px] font-medium text-emerald-800 dark:text-emerald-300 mt-1.5 sm:mt-2">
              {readyPct}% complete
            </div>
          </div>
        </div>

        <div
          data-testid="gll-stage-breakdown-chart"
          className="liquid-surface rounded-3xl p-4 sm:p-5 flex-1 flex flex-col"
        >
          <div className="flex items-center justify-between gap-2 pb-3 sm:pb-4">
            <h3 className="text-sm font-bold tracking-tight text-slate-900 dark:text-slate-50">
              Production Stage Breakdown
            </h3>
            <span className="text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap truncate">
              {filterLabel ? `${filterLabel} · Live PC9 Progress` : 'Live PC9 Progress'}
            </span>
          </div>

          <div className="flex-1 flex flex-col justify-between">
            <div className="relative flex-1 flex flex-col justify-between gap-1.5 py-1">
              {stageMetrics.map((metric) => {
                const widthPct =
                  axisMax > 0 ? Math.min(100, (metric.val / axisMax) * 100) : 0;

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
                              className={`h-3.5 rounded-r-full transition-all duration-300 ease-out shadow-xs shrink-0 ${getBarColorClass(metric)}`}
                              style={{ width: `${widthPct}%` }}
                            />
                            <span className="ml-1.5 sm:ml-2 font-mono tabular-nums text-[11px] font-semibold text-slate-700 dark:text-slate-200 shrink-0">
                              {metric.val}
                            </span>
                          </>
                        ) : (
                          <div
                            aria-label={`${metric.label}: 0 PC9`}
                            className={`w-[2px] h-3.5 rounded-r-full ${getBaselineTickClass(metric)}`}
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
                  {axisTicks.map((tick) => (
                    <span key={tick}>{tick}</span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
});
