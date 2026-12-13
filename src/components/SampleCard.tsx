import { useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  GripVertical,
  Pencil,
  Trash2,
} from 'lucide-react';
import type { SampleItem } from '../types/sampling';
import {
  BRANDS,
  formatShortDate,
  getItemProgress,
  getNextStage,
  getStagesFor,
} from '../utils/samplingDomain';

interface SampleCardProps {
  item: SampleItem;
  isSelected: boolean;
  isExpanded: boolean;
  isDragTarget: boolean;
  onToggleSelect: (id: string) => void;
  onToggleExpand: (id: string) => void;
  onToggleStage: (itemId: string, stageId: string, checked: boolean) => void;
  onUpdateStageDate: (itemId: string, stageId: string, dateValue: string) => void;
  onSaveAwb: (itemId: string, awbValue: string) => void;
  onEditItem: (item: SampleItem) => void;
  onDeleteItem: (itemId: string) => void;
  onDragStart: (id: string) => void;
  onDragOverItem: (id: string) => void;
  onDropOnItem: (targetId: string) => void;
  onDragEnd: () => void;
}

export function SampleCard({
  item,
  isSelected,
  isExpanded,
  isDragTarget,
  onToggleSelect,
  onToggleExpand,
  onToggleStage,
  onUpdateStageDate,
  onSaveAwb,
  onEditItem,
  onDeleteItem,
  onDragStart,
  onDragOverItem,
  onDropOnItem,
  onDragEnd,
}: SampleCardProps) {
  const [awbDraft, setAwbDraft] = useState(item.awbNumber || '');

  useEffect(() => {
    setAwbDraft(item.awbNumber || '');
  }, [item.awbNumber]);

  const stages = getStagesFor(item.brand, item.category);
  const { done, total, pct } = getItemProgress(item);
  const nextStage = getNextStage(item);
  const brandAccent = BRANDS[item.brand].accent;
  const isComplete = done === total;

  return (
    <article
      draggable
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', item.id);
        onDragStart(item.id);
      }}
      onDragOver={(e) => {
        e.preventDefault();
        onDragOverItem(item.id);
      }}
      onDrop={(e) => {
        e.preventDefault();
        onDropOnItem(item.id);
      }}
      onDragEnd={onDragEnd}
      data-testid={`sample-card-${item.pc9}`}
      className={`liquid-surface liquid-card-hover rounded-2xl ${
        isDragTarget
          ? 'ring-2 ring-slate-900/35 dark:ring-white/40'
          : isSelected
            ? 'ring-2 ring-slate-900/80 dark:ring-white/80'
            : ''
      }`}
    >
      <div className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0 flex-1">
          <div className="flex items-center gap-1.5 pt-0.5 shrink-0">
            <span
              className="text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 cursor-grab active:cursor-grabbing p-0.5"
              title="Drag to reorder"
              aria-hidden="true"
            >
              <GripVertical className="w-4 h-4" />
            </span>
            <input
              type="checkbox"
              checked={isSelected}
              onChange={() => onToggleSelect(item.id)}
              aria-label={`Select sample ${item.pc9}`}
              className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 accent-slate-900 dark:accent-white cursor-pointer"
            />
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
              <h3 className="font-mono text-sm font-bold text-slate-900 dark:text-slate-50 tracking-tight">
                {item.pc9}
              </h3>
              <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                PC5 {item.pc5}
              </span>
              <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
              <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                {item.sampleType}
              </span>
              {item.deadline && (
                <>
                  <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                  <span className="text-xs font-medium text-amber-700 dark:text-amber-400">
                    Due {item.deadline}
                  </span>
                </>
              )}
              {item.awbNumber && (
                <>
                  <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                  <span className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    AWB {item.awbNumber}
                  </span>
                </>
              )}
            </div>

            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
              <span className="font-medium text-slate-800 dark:text-slate-100">{item.color}</span>
              <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
              <span className="font-mono text-slate-700 dark:text-slate-200">{item.faCode}</span>
              <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
              <span>{item.gender}</span>
              <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
              <span>Size {item.size}</span>
              <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{item.qty} pcs</span>
              {item.merchandiser && (
                <>
                  <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                  <span className="text-slate-500 dark:text-slate-400">Merch: {item.merchandiser}</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap sm:flex-nowrap items-center justify-between lg:justify-end gap-3 shrink-0 border-t lg:border-t-0 border-slate-900/8 dark:border-white/10 pt-3 lg:pt-0">
          <div className="w-36 shrink-0">
            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums mb-1.5">
              <span
                className={
                  isComplete
                    ? 'font-semibold text-emerald-700 dark:text-emerald-400'
                    : 'font-semibold text-slate-700 dark:text-slate-200'
                }
              >
                {done}/{total} stages
              </span>
              <span className="text-slate-500 dark:text-slate-400">{pct}%</span>
            </div>
            <div className="w-full h-1.5 bg-slate-900/8 dark:bg-white/10 rounded-full overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-200"
                style={{
                  width: `${pct}%`,
                  backgroundColor: isComplete ? '#16A34A' : brandAccent,
                }}
              />
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {nextStage ? (
              <button
                type="button"
                onClick={() => onToggleStage(item.id, nextStage.id, true)}
                className="liquid-btn min-h-[36px] px-3.5 py-1.5 rounded-full text-xs font-semibold bg-slate-900/90 dark:bg-white/95 text-white dark:text-slate-950 hover:bg-slate-900 dark:hover:bg-white shadow-xs whitespace-nowrap shrink-0 cursor-pointer"
              >
                Done: {nextStage.label}
              </button>
            ) : (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400 px-2.5 py-1.5 whitespace-nowrap">
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                Completed
              </span>
            )}

            <button
              type="button"
              onClick={() => onEditItem(item)}
              aria-label={`Edit sample ${item.pc9}`}
              className="liquid-btn min-h-[36px] inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold border border-slate-900/10 dark:border-white/15 bg-white/75 dark:bg-white/10 text-slate-700 dark:text-slate-100 hover:bg-white dark:hover:bg-white/15 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Edit</span>
            </button>

            <button
              type="button"
              onClick={() => onToggleExpand(item.id)}
              aria-expanded={isExpanded}
              aria-label={`${isExpanded ? 'Hide' : 'Show'} stages for ${item.pc9}`}
              className="liquid-btn min-h-[36px] inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full text-xs font-semibold border border-slate-900/10 dark:border-white/15 bg-white/75 dark:bg-white/10 text-slate-700 dark:text-slate-100 hover:bg-white dark:hover:bg-white/15 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Stages</span>
              {isExpanded ? (
                <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </div>

      {isExpanded && (
        <div className="border-t border-slate-900/8 dark:border-white/10 bg-white/35 dark:bg-slate-950/30 px-4 py-4 rounded-b-2xl">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3 text-xs text-slate-600 dark:text-slate-400">
            <span>
              Last updated by{' '}
              <strong className="font-semibold text-slate-900 dark:text-slate-100">
                {item.lastUpdatedBy || 'Team'}
              </strong>
              {item.lastUpdatedAt ? ` · ${formatShortDate(item.lastUpdatedAt)}` : ''}
            </span>
            <button
              type="button"
              onClick={() => onDeleteItem(item.id)}
              aria-label={`Delete sample ${item.pc9}`}
              className="inline-flex items-center gap-1 text-xs font-medium text-rose-700 dark:text-rose-400 hover:text-rose-800 dark:hover:text-rose-300 hover:underline cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Delete sample</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-2.5">
            {stages.map((stage, idx) => {
              const entry = item.stages?.[stage.id] || {
                checked: false,
                date: '',
                updatedBy: '',
              };
              return (
                <div
                  key={stage.id}
                  className={`liquid-tile rounded-xl p-3 ${
                    entry.checked
                      ? 'border-emerald-500/35 dark:border-emerald-400/35 bg-emerald-500/[0.06] dark:bg-emerald-400/[0.08]'
                      : ''
                  }`}
                >
                  <label className="flex items-start gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={entry.checked}
                      onChange={(e) =>
                        onToggleStage(item.id, stage.id, e.target.checked)
                      }
                      aria-label={`${stage.label} for ${item.pc9}`}
                      className="mt-0.5 w-4 h-4 rounded border-slate-300 dark:border-slate-600 accent-emerald-600 dark:accent-emerald-400 cursor-pointer shrink-0"
                    />
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                      <span className="font-mono text-slate-400 dark:text-slate-500 mr-1">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      {stage.label}
                    </span>
                  </label>

                  {stage.isAwb ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        onSaveAwb(item.id, awbDraft.trim());
                      }}
                      className="mt-2.5 flex gap-1.5"
                    >
                      <input
                        type="text"
                        value={awbDraft}
                        onChange={(e) => setAwbDraft(e.target.value)}
                        placeholder="AWB #"
                        aria-label={`AWB number for ${item.pc9}`}
                        className="min-w-0 flex-1 rounded-lg border border-slate-900/12 dark:border-white/15 bg-white/80 dark:bg-slate-900/60 px-2 py-1 text-xs font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-900"
                      />
                      <button
                        type="submit"
                        className="liquid-btn px-2.5 py-1 rounded-lg text-xs font-semibold bg-slate-900/90 dark:bg-white/95 text-white dark:text-slate-950 hover:bg-slate-900 dark:hover:bg-white cursor-pointer shrink-0"
                      >
                        Save
                      </button>
                    </form>
                  ) : null}

                  {entry.checked ? (
                    <div className="mt-2 space-y-1">
                      <input
                        type="datetime-local"
                        value={entry.date || ''}
                        onChange={(e) =>
                          onUpdateStageDate(item.id, stage.id, e.target.value)
                        }
                        aria-label={`${stage.label} completion timestamp for ${item.pc9}`}
                        className="w-full rounded-lg border border-slate-900/12 dark:border-white/15 bg-white/80 dark:bg-slate-900/60 px-2 py-1 text-[11px] font-mono text-slate-700 dark:text-slate-200 focus:bg-white dark:focus:bg-slate-900"
                      />
                      {entry.updatedBy && (
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Updated by {entry.updatedBy}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="mt-2 text-[11px] text-slate-400 dark:text-slate-500">
                      Pending
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </article>
  );
}
