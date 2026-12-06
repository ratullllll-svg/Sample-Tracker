import { useEffect, useState } from 'react';
import { CheckCheck, X } from 'lucide-react';
import type { StageDefinition } from '../types/sampling';

interface BulkActionBarProps {
  selectedCount: number;
  stages: StageDefinition[];
  onApplyStage: (stageId: string) => void;
  onClearSelection: () => void;
}

export function BulkActionBar({
  selectedCount,
  stages,
  onApplyStage,
  onClearSelection,
}: BulkActionBarProps) {
  const [selectedStageId, setSelectedStageId] = useState(stages[0]?.id || 'fabric_inhouse');

  useEffect(() => {
    if (!stages.some((s) => s.id === selectedStageId)) {
      setSelectedStageId(stages[0]?.id || 'fabric_inhouse');
    }
  }, [stages, selectedStageId]);

  if (selectedCount === 0) return null;

  return (
    <div
      role="region"
      aria-label="Bulk stage update controls"
      className="fixed bottom-16 md:bottom-5 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-2rem)] max-w-2xl liquid-modal rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3"
    >
      <div className="text-xs font-semibold font-mono tabular-nums text-slate-900 dark:text-white whitespace-nowrap">
        {selectedCount} {selectedCount === 1 ? 'sample' : 'samples'} selected
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="bulk-stage-select" className="sr-only">
          Select stage to mark done
        </label>
        <select
          id="bulk-stage-select"
          value={selectedStageId}
          onChange={(e) => setSelectedStageId(e.target.value)}
          className="rounded-full border border-slate-900/12 dark:border-white/15 bg-white/85 dark:bg-slate-900/80 text-slate-900 dark:text-slate-100 text-xs font-medium px-3.5 py-2 cursor-pointer"
        >
          {stages.map((stage, idx) => (
            <option key={stage.id} value={stage.id}>
              {String(idx + 1).padStart(2, '0')}. {stage.label}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={() => onApplyStage(selectedStageId)}
          className="liquid-btn inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-500 shadow-xs cursor-pointer whitespace-nowrap"
        >
          <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Mark Done</span>
        </button>

        <button
          type="button"
          onClick={onClearSelection}
          aria-label="Clear selection"
          className="liquid-btn inline-flex items-center gap-1 px-3 py-2 rounded-full text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-900/5 dark:hover:bg-white/10 cursor-pointer whitespace-nowrap"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Clear</span>
        </button>
      </div>
    </div>
  );
}
