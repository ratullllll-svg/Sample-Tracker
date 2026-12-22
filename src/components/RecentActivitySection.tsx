import { memo, useEffect, useMemo, useState } from 'react';
import {
  ArrowDownUp,
  ChevronDown,
  ChevronUp,
  History,
  RotateCcw,
  Search,
} from 'lucide-react';
import type {
  BrandId,
  CategoryId,
  RecentActivity,
  SampleItem,
  StoredActivityLog,
} from '../types/sampling';
import {
  buildCombinedActivityHistory,
  filterAndGroupActivityHistory,
  type ActivityScopeFilter,
  type ActivitySortOrder,
} from '../utils/activityHistory';
import { BRANDS, formatShortDate } from '../utils/samplingDomain';

interface RecentActivitySectionProps {
  items: SampleItem[];
  recentActivity: RecentActivity | null;
  localLogs: StoredActivityLog[];
  workspaceId: string;
  cloudReady: boolean;
  activeBrand: BrandId;
  activeCategory: CategoryId;
  nowMs: number;
}

const PAGE_BATCH_SIZE = 60;

function formatEntryTime(ms: number): string {
  try {
    return new Date(ms).toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  } catch {
    return '';
  }
}

function formatIsoDayShort(isoDay: string): string {
  if (!isoDay) return '';
  const m = isoDay.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return isoDay;
  const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return dt.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function getActionLabel(actionType: string): string {
  switch (actionType) {
    case 'stage_done':
      return 'Stage';
    case 'stage_undo':
      return 'Reopened';
    case 'stage_date':
      return 'Date';
    case 'awb':
    case 'dhl_pdf':
      return 'AWB';
    case 'bulk_stage':
      return 'Bulk';
    case 'sample_add':
      return 'Added';
    case 'sample_edit':
      return 'Edited';
    case 'sample_delete':
      return 'Removed';
    case 'excel_import':
      return 'Import';
    default:
      return 'Update';
  }
}

function getCategoryLabel(brand?: BrandId | '', category?: CategoryId | ''): string {
  if (!brand) return '';
  const brandDef = BRANDS[brand];
  if (!brandDef) return '';
  if (!category) return brandDef.name;
  const catDef = brandDef.categories.find((c) => c.id === category);
  return catDef ? `${brandDef.name} · ${catDef.name}` : brandDef.name;
}

export const RecentActivitySection = memo(function RecentActivitySection({
  items,
  recentActivity,
  localLogs,
  workspaceId,
  cloudReady,
  activeBrand,
  activeCategory,
  nowMs,
}: RecentActivitySectionProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [cloudLogs, setCloudLogs] = useState<StoredActivityLog[]>([]);
  const [loadingCloud, setLoadingCloud] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [scope, setScope] = useState<ActivityScopeFilter>('all');
  const [sortOrder, setSortOrder] = useState<ActivitySortOrder>('newest');
  const [visibleLimit, setVisibleLimit] = useState(PAGE_BATCH_SIZE);

  useEffect(() => {
    setCloudLogs([]);
  }, [workspaceId]);

  useEffect(() => {
    if (!isOpen || !cloudReady || !workspaceId) return;
    let active = true;
    setLoadingCloud(true);
    void import('../utils/firestoreSync')
      .then((mod) => mod.fetchWorkspaceActivityLogs(workspaceId, 500))
      .then((logs) => {
        if (active) setCloudLogs(logs);
      })
      .catch(() => {
        // Keep stage & local history visible cleanly if cloud log query fails
      })
      .finally(() => {
        if (active) setLoadingCloud(false);
      });
    return () => {
      active = false;
    };
  }, [isOpen, cloudReady, workspaceId, recentActivity?.time]);

  const combinedHistory = useMemo(
    () =>
      isOpen
        ? buildCombinedActivityHistory({
            items,
            cloudLogs,
            localLogs,
            recentActivity,
          })
        : [],
    [isOpen, items, cloudLogs, localLogs, recentActivity],
  );

  const filteredResult = useMemo(
    () =>
      isOpen
        ? filterAndGroupActivityHistory(combinedHistory, {
            searchQuery,
            fromDate,
            toDate,
            scope,
            activeBrand,
            activeCategory,
            sortOrder,
            nowMs,
          })
        : null,
    [
      isOpen,
      combinedHistory,
      searchQuery,
      fromDate,
      toDate,
      scope,
      activeBrand,
      activeCategory,
      sortOrder,
      nowMs,
    ],
  );

  const headlineEntry = recentActivity ?? (localLogs[0]
    ? {
        text: localLogs[0].text,
        user: localLogs[0].user,
        time: localLogs[0].time,
      }
    : combinedHistory[0]
      ? {
          text: combinedHistory[0].text,
          user: combinedHistory[0].user,
          time: combinedHistory[0].time,
        }
      : items.length > 0
        ? {
            text: `${items.length} samples active across workspace`,
            user: 'Team',
            time: '',
          }
        : null);

  if (!headlineEntry) {
    return null;
  }

  const hasFilters = Boolean(searchQuery || fromDate || toDate || scope !== 'all');

  // Slice visible day groups up to visibleLimit for light DOM rendering on mobile
  const pagedGroups = (() => {
    if (!filteredResult) return [];
    const out: typeof filteredResult.dayGroups = [];
    let count = 0;
    for (const grp of filteredResult.dayGroups) {
      if (count >= visibleLimit) break;
      const remaining = visibleLimit - count;
      if (grp.entries.length <= remaining) {
        out.push(grp);
        count += grp.entries.length;
      } else {
        out.push({
          ...grp,
          entries: grp.entries.slice(0, remaining),
        });
        count += remaining;
      }
    }
    return out;
  })();

  const totalFiltered = filteredResult?.filteredEntries.length ?? 0;

  return (
    <div
      data-testid="recent-activity-banner"
      className="liquid-surface rounded-2xl overflow-hidden text-xs text-slate-600 dark:text-slate-300 scroll-mt-20"
    >
      <div className="px-3.5 sm:px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <span className="min-w-0 break-words sm:flex-1 leading-relaxed">
          <strong className="font-semibold text-slate-900 dark:text-slate-50">
            Recent update:
          </strong>{' '}
          {headlineEntry.text}
        </span>

        <div className="flex items-center justify-between sm:justify-end gap-2 sm:gap-2.5 shrink-0">
          <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
            {formatShortDate(headlineEntry.time)}
          </span>

          <button
            type="button"
            data-testid="toggle-all-history-btn"
            aria-expanded={isOpen}
            onClick={() => {
              setIsOpen((prev) => !prev);
              setVisibleLimit(PAGE_BATCH_SIZE);
            }}
            className="liquid-btn inline-flex items-center gap-1.5 min-h-[32px] px-2.5 py-1 rounded-full border border-slate-900/10 dark:border-white/15 bg-white/80 dark:bg-white/10 text-[11px] font-semibold text-slate-700 dark:text-slate-100 hover:bg-white dark:hover:bg-white/15 cursor-pointer whitespace-nowrap"
          >
            <History className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{isOpen ? 'Hide History' : 'All History'}</span>
            {isOpen && (
              <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                ({combinedHistory.length})
              </span>
            )}
            {isOpen ? (
              <ChevronUp className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {isOpen && filteredResult && (
        <div
          data-testid="all-history-panel"
          className="border-t border-slate-900/8 dark:border-white/10 bg-slate-50/60 dark:bg-white/[0.02]"
        >
          {/* Controls bar */}
          <div className="px-3.5 sm:px-4 py-3 space-y-2.5 border-b border-slate-900/8 dark:border-white/10">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2">
              <div className="relative flex-1 lg:max-w-sm">
                <Search
                  className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setVisibleLimit(PAGE_BATCH_SIZE);
                  }}
                  placeholder="Search history (PC9, stage, user, AWB)..."
                  aria-label="Search activity history"
                  data-testid="history-search-input"
                  className="w-full rounded-full border border-slate-900/10 dark:border-white/15 bg-white dark:bg-slate-900/70 pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <div
                  role="group"
                  aria-label="History scope"
                  className="liquid-segment inline-flex items-center rounded-lg p-0.5"
                >
                  {(
                    [
                      { id: 'all', label: 'All History' },
                      { id: 'brand', label: 'This Brand' },
                      { id: 'view', label: 'This Category' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={scope === opt.id}
                      data-testid={`history-scope-${opt.id}`}
                      onClick={() => {
                        setScope(opt.id);
                        setVisibleLimit(PAGE_BATCH_SIZE);
                      }}
                      className={`px-2 sm:px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                        scope === opt.id
                          ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  data-testid="history-sort-toggle"
                  onClick={() =>
                    setSortOrder((prev) => (prev === 'newest' ? 'oldest' : 'newest'))
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 min-h-[28px] rounded-lg border border-slate-900/10 dark:border-white/15 bg-white dark:bg-slate-900/70 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap"
                >
                  <ArrowDownUp className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span>
                    {sortOrder === 'newest'
                      ? 'Newest First'
                      : 'Beginning → Today'}
                  </span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                  <span>From</span>
                  <input
                    type="date"
                    value={fromDate}
                    min={filteredResult.earliestDateIso || undefined}
                    max={toDate || filteredResult.latestDateIso || undefined}
                    onChange={(e) => {
                      setFromDate(e.target.value);
                      setVisibleLimit(PAGE_BATCH_SIZE);
                    }}
                    aria-label="History start date"
                    data-testid="history-from-date"
                    className="rounded-lg border border-slate-900/10 dark:border-white/15 bg-white dark:bg-slate-900/70 px-2 py-1 text-[11px] font-mono text-slate-800 dark:text-slate-100"
                  />
                </label>

                <label className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                  <span>To</span>
                  <input
                    type="date"
                    value={toDate}
                    min={fromDate || filteredResult.earliestDateIso || undefined}
                    max={filteredResult.latestDateIso || undefined}
                    onChange={(e) => {
                      setToDate(e.target.value);
                      setVisibleLimit(PAGE_BATCH_SIZE);
                    }}
                    aria-label="History end date"
                    data-testid="history-to-date"
                    className="rounded-lg border border-slate-900/10 dark:border-white/15 bg-white dark:bg-slate-900/70 px-2 py-1 text-[11px] font-mono text-slate-800 dark:text-slate-100"
                  />
                </label>

                {hasFilters && (
                  <button
                    type="button"
                    data-testid="history-clear-filters"
                    onClick={() => {
                      setSearchQuery('');
                      setFromDate('');
                      setToDate('');
                      setScope('all');
                      setVisibleLimit(PAGE_BATCH_SIZE);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-900/5 dark:hover:bg-white/10 font-medium cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" aria-hidden="true" />
                    <span>Reset</span>
                  </button>
                )}
              </div>

              <div className="text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                {loadingCloud ? (
                  <span>Syncing cloud history...</span>
                ) : filteredResult.earliestDateIso ? (
                  <span>
                    {formatIsoDayShort(filteredResult.earliestDateIso)} –{' '}
                    {formatIsoDayShort(filteredResult.latestDateIso)} ·{' '}
                    {totalFiltered} event{totalFiltered === 1 ? '' : 's'}
                  </span>
                ) : (
                  <span>0 events</span>
                )}
              </div>
            </div>
          </div>

          {/* Chronological Timeline List */}
          <div className="max-h-[380px] overflow-y-auto divide-y divide-slate-900/8 dark:divide-white/10">
            {pagedGroups.length === 0 ? (
              <div className="px-4 py-8 text-center text-slate-500 dark:text-slate-400">
                No history entries match your current date range or search filter.
              </div>
            ) : (
              pagedGroups.map((group) => (
                <div key={group.dayKey}>
                  <div className="sticky top-0 z-10 px-3.5 sm:px-4 py-1.5 bg-slate-100/95 dark:bg-slate-900/95 border-b border-slate-900/6 dark:border-white/8 flex items-center justify-between text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                    <span>{group.dayLabel}</span>
                    <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {group.entries.length}
                    </span>
                  </div>

                  <ul className="divide-y divide-slate-900/6 dark:divide-white/6 bg-white/75 dark:bg-transparent">
                    {group.entries.map((entry) => {
                      const catLabel = getCategoryLabel(
                        entry.brand,
                        entry.category,
                      );
                      return (
                        <li
                          key={entry.id}
                          className="px-3.5 sm:px-4 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-3"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="text-xs text-slate-800 dark:text-slate-100 break-words">
                              {entry.text}
                            </div>
                            <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-1.5">
                              <span>{getActionLabel(entry.actionType)}</span>
                              {catLabel && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>{catLabel}</span>
                                </>
                              )}
                              {entry.sampleType && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>{entry.sampleType}</span>
                                </>
                              )}
                            </div>
                          </div>

                          <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                            {formatEntryTime(entry.timestampMs)}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))
            )}
          </div>

          {totalFiltered > visibleLimit && (
            <div className="px-3.5 sm:px-4 py-2.5 border-t border-slate-900/8 dark:border-white/10 flex items-center justify-between gap-2 bg-slate-50/80 dark:bg-white/[0.02]">
              <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                Showing {visibleLimit} of {totalFiltered} events
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setVisibleLimit((prev) => prev + PAGE_BATCH_SIZE)
                  }
                  className="px-2.5 py-1 rounded-full border border-slate-900/10 dark:border-white/15 bg-white dark:bg-white/10 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Load {Math.min(PAGE_BATCH_SIZE, totalFiltered - visibleLimit)} more
                </button>
                <button
                  type="button"
                  onClick={() => setVisibleLimit(totalFiltered)}
                  className="px-2.5 py-1 rounded-full text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:underline cursor-pointer"
                >
                  Show all
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
});
