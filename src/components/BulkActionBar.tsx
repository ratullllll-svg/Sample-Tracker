import { useEffect, useRef, useState } from 'react';
import { CheckCheck, ChevronDown, ChevronUp, PencilLine, X } from 'lucide-react';
import type { StageDefinition } from '../types/sampling';

const MINIMIZED_STORAGE_KEY = 'dekko_bulk_bar_minimized';

interface BulkActionBarProps {
  selectedCount: number;
  stages: StageDefinition[];
  onApplyStage: (stageId: string, customDateTime?: string) => void;
  onOpenBulkEdit: (initialTab?: 'details' | 'stage_dates') => void;
  onClearSelection: () => void;
}

export function BulkActionBar({
  selectedCount,
  stages,
  onApplyStage,
  onOpenBulkEdit,
  onClearSelection,
}: BulkActionBarProps) {
  const [selectedStageId, setSelectedStageId] = useState(stages[0]?.id || 'fabric_inhouse');
  const [stageDateTime, setStageDateTime] = useState('');
  const [isMinimized, setIsMinimized] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem(MINIMIZED_STORAGE_KEY);
      if (saved === '1') return true;
      if (saved === '0') return false;
    } catch {
      // Ignore storage errors
    }
    return typeof window !== 'undefined' && window.innerWidth < 640;
  });
  const prevSelectedCountRef = useRef(selectedCount);

  useEffect(() => {
    if (!stages.some((s) => s.id === selectedStageId)) {
      setSelectedStageId(stages[0]?.id || 'fabric_inhouse');
    }
  }, [stages, selectedStageId]);

  useEffect(() => {
    if (prevSelectedCountRef.current === 0 && selectedCount > 0 && isMinimized) {
      setIsMinimized(false);
    }
    prevSelectedCountRef.current = selectedCount;
  }, [selectedCount, isMinimized]);

  const setMinimizedPersisted = (next: boolean) => {
    setIsMinimized(next);
    try {
      window.localStorage.setItem(MINIMIZED_STORAGE_KEY, next ? '1' : '0');
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  };

  const hasSelection = selectedCount > 0;
  const hasCustomDateTime = stageDateTime.trim().length > 0;

  if (isMinimized) {
    return (
      <div
        role="region"
        aria-label="Bulk stage update and edit controls (minimized)"
        data-testid="bulk-action-bar"
        data-minimized="true"
        className="fixed bottom-[74px] md:bottom-5 left-1/2 -translate-x-1/2 z-40"
      >
        <button
          type="button"
          onClick={() => setMinimizedPersisted(false)}
          data-testid="bulk-bar-expand-btn"
          aria-label="Expand bulk update and edit bar"
          title="Expand Bulk Update & Edit"
          className="liquid-modal liquid-btn inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:text-slate-950 dark:hover:text-white cursor-pointer whitespace-nowrap shadow-md"
        >
          <CheckCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
          <span>Bulk Update &amp; Edit</span>
          {hasSelection && (
            <span className="inline-flex items-center justify-center rounded-full bg-emerald-600 text-white font-mono tabular-nums text-[11px] font-semibold px-1.5 py-0.5 leading-none">
              {selectedCount}
            </span>
          )}
          <ChevronUp className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
        </button>
      </div>
    );
  }

  return (
    <div
      role="region"
      aria-label="Bulk stage update and edit controls"
      data-testid="bulk-action-bar"
      data-minimized="false"
      className="fixed bottom-[74px] md:bottom-5 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-1.5rem)] max-w-6xl liquid-modal rounded-2xl px-3 sm:px-4 py-2.5 flex flex-col lg:flex-row lg:items-center justify-between gap-2 lg:gap-3"
    >
      <div className="flex items-center justify-between gap-2 min-w-0 shrink-0">
        <div className="text-xs font-semibold font-mono tabular-nums text-slate-900 dark:text-white whitespace-nowrap shrink-0">
          {hasSelection ? (
            <span>
              {selectedCount} {selectedCount === 1 ? 'sample' : 'samples'} selected
            </span>
          ) : (
            <span className="text-slate-500 dark:text-slate-400 font-sans font-medium">
              Bulk actions
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => setMinimizedPersisted(true)}
          data-testid="bulk-bar-minimize-mobile-btn"
          aria-label="Minimize bulk update bar"
          title="Minimize"
          className="lg:hidden liquid-btn inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-900/5 dark:hover:bg-white/10 cursor-pointer whitespace-nowrap shrink-0"
        >
          <span>Minimize</span>
          <ChevronDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        </button>
      </div>

      <div className="flex flex-wrap lg:flex-nowrap items-center gap-2 w-full lg:w-auto min-w-0">
        <label htmlFor="bulk-stage-select" className="sr-only">
          Select stage to mark done
        </label>
        <select
          id="bulk-stage-select"
          value={selectedStageId}
          onChange={(e) => setSelectedStageId(e.target.value)}
          className="w-full sm:w-48 min-h-[38px] sm:min-h-0 rounded-full border border-slate-900/12 dark:border-white/15 bg-white/85 dark:bg-slate-900/80 text-slate-900 dark:text-slate-100 text-xs font-medium px-3 py-1.5 cursor-pointer truncate"
        >
          {stages.map((stage, idx) => (
            <option key={stage.id} value={stage.id}>
              {String(idx + 1).padStart(2, '0')}. {stage.label}
            </option>
          ))}
        </select>

        <div className="flex items-center gap-1 w-full sm:w-auto min-w-0">
          <label htmlFor="bulk-stage-datetime" className="sr-only">
            Shared date and time for selected samples
          </label>
          <input
            id="bulk-stage-datetime"
            data-testid="bulk-stage-datetime-input"
            type="datetime-local"
            value={stageDateTime}
            onChange={(e) => setStageDateTime(e.target.value)}
            title="Optional: set the same date and time for all selected PC9s (leave blank for current time)"
            className="flex-1 sm:flex-none w-full sm:w-[218px] min-h-[38px] sm:min-h-0 rounded-full border border-slate-900/12 dark:border-white/15 bg-white/85 dark:bg-slate-900/80 text-slate-900 dark:text-slate-100 text-[11px] font-mono px-3 py-1.5 focus:bg-white dark:focus:bg-slate-900"
          />
          {hasCustomDateTime && (
            <button
              type="button"
              onClick={() => setStageDateTime('')}
              aria-label="Clear custom date and time"
              title="Use current time"
              className="liquid-btn w-7 h-7 inline-flex items-center justify-center rounded-full border border-slate-900/10 dark:border-white/15 bg-white/80 dark:bg-white/10 text-slate-500 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-white dark:hover:bg-white/20 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => onApplyStage(selectedStageId, hasCustomDateTime ? stageDateTime : undefined)}
          data-testid="bulk-mark-done-btn"
          title={
            hasCustomDateTime
              ? 'Mark selected stage done with the chosen date and time'
              : 'Mark selected stage done using current date and time'
          }
          className={`liquid-btn flex-1 sm:flex-none min-h-[38px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-1.5 rounded-full text-xs font-semibold shadow-xs cursor-pointer whitespace-nowrap shrink-0 ${
            hasSelection
              ? 'bg-emerald-600 text-white hover:bg-emerald-500'
              : 'bg-emerald-600/75 text-white hover:bg-emerald-600'
          }`}
        >
          <CheckCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{hasCustomDateTime ? 'Apply Date' : 'Mark Done'}</span>
        </button>

        <button
          type="button"
          onClick={() => onOpenBulkEdit('details')}
          data-testid="bulk-edit-btn"
          title="Bulk edit details, deadlines, or set stage date & time across multiple PC9s"
          className={`liquid-btn flex-1 sm:flex-none min-h-[38px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-1.5 rounded-full text-xs font-semibold shadow-xs cursor-pointer whitespace-nowrap shrink-0 ${
            hasSelection
              ? 'bg-slate-900/90 dark:bg-white/95 text-white dark:text-slate-950 hover:bg-slate-900 dark:hover:bg-white'
              : 'border border-slate-900/12 dark:border-white/15 bg-white/80 dark:bg-white/10 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-white/15'
          }`}
        >
          <PencilLine className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Bulk Edit</span>
        </button>

        <button
          type="button"
          disabled={!hasSelection}
          onClick={onClearSelection}
          aria-label="Clear selection"
          className="liquid-btn min-h-[38px] sm:min-h-0 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-900/5 dark:hover:bg-white/10 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap shrink-0"
        >
          <X className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span className="hidden sm:inline">Clear</span>
        </button>

        <button
          type="button"
          onClick={() => setMinimizedPersisted(true)}
          data-testid="bulk-bar-minimize-btn"
          aria-label="Minimize bulk update bar"
          title="Minimize"
          className="hidden lg:inline-flex liquid-btn items-center justify-center w-7 h-7 rounded-full text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-900/5 dark:hover:bg-white/10 cursor-pointer shrink-0"
        >
          <ChevronDown className="w-4 h-4 shrink-0" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
