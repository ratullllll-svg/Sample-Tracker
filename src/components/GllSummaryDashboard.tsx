import type { SampleItem } from '../types/sampling';
import { computeGllSummaryMetrics } from '../utils/samplingDomain';

interface GllSummaryDashboardProps {
  items: SampleItem[];
}

export function GllSummaryDashboard({ items }: GllSummaryDashboardProps) {
  const metrics = computeGllSummaryMetrics(items);

  return (
    <section
      aria-label="GLL, LF and MS Individual Summary Dashboard"
      className="liquid-surface rounded-2xl p-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 pb-4 border-b border-slate-900/8 dark:border-white/10">
        <div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-50 tracking-tight">
            Individual Summary Dashboard — GLL, LF &amp; MS
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
            Live status counts recalculated automatically as stage checkboxes update
          </p>
        </div>
        <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
          {metrics.length} live metrics · Auto-updating
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3 pt-4">
        {metrics.map((metric) => {
          const isDark = metric.tone === 'dark';
          const valueColor =
            metric.tone === 'dark'
              ? 'text-white dark:text-slate-950'
              : metric.tone === 'success'
                ? 'text-emerald-700 dark:text-emerald-400'
                : metric.tone === 'warning'
                  ? 'text-amber-700 dark:text-amber-400'
                  : metric.tone === 'info'
                    ? 'text-sky-700 dark:text-sky-400'
                    : 'text-slate-900 dark:text-slate-50';

          return (
            <div
              key={metric.id}
              data-testid={`gll-metric-${metric.id}`}
              className={`rounded-xl px-3.5 py-3 ${
                isDark
                  ? 'bg-slate-900/90 dark:bg-white/95 text-white dark:text-slate-950 shadow-sm border border-slate-900/10 dark:border-white/80'
                  : 'liquid-tile text-slate-900 dark:text-slate-50'
              }`}
            >
              <div
                className={`text-2xl font-bold font-mono tabular-nums leading-none ${valueColor}`}
              >
                {metric.val}
              </div>
              <div
                className={`text-[11px] font-medium mt-2 leading-tight ${
                  isDark
                    ? 'text-slate-300 dark:text-slate-600'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {metric.label}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
