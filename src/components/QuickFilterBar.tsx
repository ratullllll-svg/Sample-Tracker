import type { QuickFilterId, QuickFilterOption } from '../utils/quickFilters';

interface QuickFilterBarProps {
  options: QuickFilterOption[];
  activeFilter: QuickFilterId;
  onSelectFilter: (filterId: QuickFilterId) => void;
}

export function QuickFilterBar({
  options,
  activeFilter,
  onSelectFilter,
}: QuickFilterBarProps) {
  return (
    <div
      role="group"
      aria-label="Quick sample filters"
      data-testid="quick-filter-bar"
      className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar -mx-3 px-3 sm:mx-0 sm:px-0 py-1"
    >
      {options.map((option) => {
        const isActive = activeFilter === option.id;
        return (
          <button
            key={option.id}
            type="button"
            aria-pressed={isActive}
            data-testid={`quick-filter-${option.id}`}
            onClick={() =>
              onSelectFilter(
                option.id !== 'all' && isActive ? 'all' : option.id,
              )
            }
            className={`liquid-btn min-h-[40px] sm:min-h-[34px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
              isActive
                ? 'bg-slate-900/90 dark:bg-white/95 text-white dark:text-slate-950 border border-slate-900/90 dark:border-white/95 shadow-xs'
                : 'liquid-tile text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-white/15'
            }`}
          >
            <span>{option.label}</span>
            <span
              className={`font-mono tabular-nums text-[11px] ${
                isActive
                  ? 'text-slate-300 dark:text-slate-600'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {option.count}
            </span>
          </button>
        );
      })}
    </div>
  );
}
