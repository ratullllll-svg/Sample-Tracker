import { memo, type ReactNode } from 'react';
import { Activity, Calendar, ChevronDown, ChevronRight, Layers, Tag, User } from 'lucide-react';
import type { OrganizeMode } from '../types/sampling';
import type { SampleGroup } from '../utils/samplingDomain';

interface SampleGroupSectionProps {
  group: SampleGroup;
  mode: OrganizeMode;
  isCollapsed: boolean;
  allSelected: boolean;
  someSelected: boolean;
  onToggleCollapse: () => void;
  onToggleSelectGroup: () => void;
  children: ReactNode;
}

export const SampleGroupSection = memo(function SampleGroupSection({
  group,
  mode,
  isCollapsed,
  allSelected,
  someSelected,
  onToggleCollapse,
  onToggleSelectGroup,
  children,
}: SampleGroupSectionProps) {
  const Icon =
    mode === 'date'
      ? Calendar
      : mode === 'today_activity'
        ? Activity
        : mode === 'pc5'
          ? Tag
          : mode === 'merchandiser'
            ? User
            : Layers;

  const headingText =
    mode === 'date'
      ? group.label === 'No Deadline / TBD'
        ? group.label
        : `Deadline: ${group.label}`
      : mode === 'pc5'
        ? `PC5 ${group.label}`
        : mode === 'merchandiser'
          ? `Merchandiser: ${group.label}`
          : group.label;

  return (
    <div
      data-testid={`sample-group-${group.key}`}
      className="space-y-2.5 scroll-mt-24"
    >
      <div className="liquid-tile rounded-2xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <input
            type="checkbox"
            checked={allSelected}
            ref={(el) => {
              if (el) el.indeterminate = !allSelected && someSelected;
            }}
            onChange={onToggleSelectGroup}
            aria-label={`Select all samples in ${headingText}`}
            className="w-3.5 h-3.5 rounded border-slate-300 dark:border-slate-600 accent-slate-900 dark:accent-white cursor-pointer shrink-0"
          />

          <button
            type="button"
            onClick={onToggleCollapse}
            aria-expanded={!isCollapsed}
            className="inline-flex items-center gap-2 min-w-0 text-left cursor-pointer group"
          >
            <span className="p-1.5 rounded-xl bg-slate-900/5 dark:bg-white/10 text-slate-600 dark:text-slate-300 shrink-0">
              <Icon className="w-3.5 h-3.5" aria-hidden="true" />
            </span>
            <h2 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-50 tracking-tight truncate">
              {headingText}
            </h2>
            <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
              ({group.items.length})
            </span>
          </button>
        </div>

        <div className="flex items-center gap-3 text-[11px] text-slate-600 dark:text-slate-300">
          <span className="font-mono tabular-nums">
            {group.items.length} sample{group.items.length === 1 ? '' : 's'}
          </span>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
            ·
          </span>
          <span className="font-mono tabular-nums">{group.totalQty} pcs</span>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
            ·
          </span>
          <span
            className={`font-mono tabular-nums font-semibold ${
              group.completedCount === group.items.length && group.items.length > 0
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-slate-700 dark:text-slate-200'
            }`}
          >
            {group.completedCount}/{group.items.length} done
          </span>

          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={isCollapsed ? `Expand ${headingText}` : `Collapse ${headingText}`}
            className="liquid-btn p-1 rounded-full text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-900/5 dark:hover:bg-white/10 cursor-pointer"
          >
            {isCollapsed ? (
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {!isCollapsed && <div className="space-y-2.5 pl-0 sm:pl-2">{children}</div>}
    </div>
  );
});
