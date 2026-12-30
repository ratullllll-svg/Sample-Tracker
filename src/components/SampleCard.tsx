import { memo, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  FileUp,
  GripVertical,
  Loader2,
  Pencil,
  Trash2,
  X,
} from 'lucide-react';
import type { SampleItem } from '../types/sampling';
import type { SlaAlert } from '../utils/slaAlerts';
import {
  BRANDS,
  formatShortDate,
  getItemProgress,
  getNextStage,
  getStagesFor,
  hasAwbWorkflow,
  hasFitReworkReviewWorkflow,
  isSampleRejected,
  resolveSampleCopyType,
  resolveSampleSeason,
} from '../utils/samplingDomain';

interface SampleCardProps {
  item: SampleItem;
  alerts?: SlaAlert[];
  isSelected: boolean;
  isExpanded: boolean;
  isDragTarget: boolean;
  onToggleSelect: (id: string) => void;
  onToggleExpand: (id: string) => void;
  onToggleStage: (itemId: string, stageId: string, checked: boolean) => void;
  onUpdateStageDate: (itemId: string, stageId: string, dateValue: string) => void;
  onSetReviewOutcome: (
    itemId: string,
    stageId: string,
    outcome: 'approved' | 'rejected' | '',
  ) => void;
  onSaveStageRemarks: (itemId: string, stageId: string, remarks: string) => void;
  onSaveAwb: (itemId: string, awbValue: string) => void;
  onRequestUploadDhlPdf: (itemId: string) => void;
  isPdfExtracting?: boolean;
  onEditItem: (item: SampleItem) => void;
  onDeleteItem: (itemId: string) => void;
  onDragStart: (id: string) => void;
  onDragOverItem: (id: string) => void;
  onDropOnItem: (targetId: string) => void;
  onDragEnd: () => void;
}

const SUPPORTS_POINTER_DRAG =
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(hover: hover) and (pointer: fine)').matches;

export const SampleCard = memo(function SampleCard({
  item,
  alerts = [],
  isSelected,
  isExpanded,
  isDragTarget,
  onToggleSelect,
  onToggleExpand,
  onToggleStage,
  onUpdateStageDate,
  onSetReviewOutcome,
  onSaveStageRemarks,
  onSaveAwb,
  onRequestUploadDhlPdf,
  isPdfExtracting = false,
  onEditItem,
  onDeleteItem,
  onDragStart,
  onDragOverItem,
  onDropOnItem,
  onDragEnd,
}: SampleCardProps) {
  const isFitReworkReview = hasFitReworkReviewWorkflow(
    item.brand,
    item.category,
    item.sampleType,
  );
  const reviewStageId = isFitReworkReview ? 'fit_review' : 'fit_finish_review';
  const isAwbRequired = hasAwbWorkflow(item.brand, item.category, item.sampleType);
  const copyType = resolveSampleCopyType(item);
  const [awbDraft, setAwbDraft] = useState(item.awbNumber || '');
  const [reviewRemarksDraft, setReviewRemarksDraft] = useState(
    item.stages?.[reviewStageId]?.remarks || '',
  );
  const [dispatchRemarksDraft, setDispatchRemarksDraft] = useState(
    item.stages?.sending_date?.remarks || '',
  );
  const [showDetails, setShowDetails] = useState(false);

  useEffect(() => {
    setAwbDraft(item.awbNumber || '');
  }, [item.awbNumber]);

  useEffect(() => {
    setReviewRemarksDraft(item.stages?.[reviewStageId]?.remarks || '');
  }, [item.stages?.[reviewStageId]?.remarks, reviewStageId]);

  useEffect(() => {
    setDispatchRemarksDraft(item.stages?.sending_date?.remarks || '');
  }, [item.stages?.sending_date?.remarks]);

  const stages = getStagesFor(item.brand, item.category, item.sampleType, item.stages);
  const hasSubAwbParent = stages.some((stage) => stage.subAwbStageId === 'awb');
  const hasSubShrinkageParent = stages.some(
    (stage) => stage.subShrinkageStageId === 'shrinkage_done',
  );
  const gridStages = stages.filter((stage) => {
    if (hasSubAwbParent && stage.id === 'awb') return false;
    if (hasSubShrinkageParent && stage.id === 'shrinkage_done') return false;
    return true;
  });
  const awbStageDef = stages.find((stage) => stage.id === 'awb');
  const shrinkageStageDef = stages.find((stage) => stage.id === 'shrinkage_done');

  const { done, total, pct } = getItemProgress(item);
  const nextStage = getNextStage(item);
  const seasonLabel = resolveSampleSeason(item);
  const brandAccent = BRANDS[item.brand].accent;
  const rejected = isSampleRejected(item);
  const isComplete = !rejected && total > 0 && done === total;
  const reviewOutcome = item.stages?.[reviewStageId]?.outcome;
  const reworkFitApproved =
    isFitReworkReview && Boolean(item.stages?.re_fit_approved?.checked);
  const isFitInRework =
    isFitReworkReview && reviewOutcome === 'rejected' && !reworkFitApproved;
  const reviewApprovedBadge = isFitReworkReview
    ? reworkFitApproved
      ? 'Fit Approved (Rework)'
      : 'Fit Approved'
    : 'Fit/Finish Approved';
  const reviewRejectedBadge = isFitReworkReview ? 'Fit Rejected' : 'Fit/Finish Rejected';
  const headerRemarks =
    item.stages?.sending_date?.remarks ||
    item.stages?.[reviewStageId]?.remarks ||
    '';
  const hasCriticalAlert = alerts.some((a) => a.severity === 'critical');
  const hasAnyAlert = alerts.length > 0;

  return (
    <article
      id={`sample-card-${item.id}`}
      draggable={SUPPORTS_POINTER_DRAG}
      onDragStart={
        SUPPORTS_POINTER_DRAG
          ? (e) => {
              e.dataTransfer.effectAllowed = 'move';
              e.dataTransfer.setData('text/plain', item.id);
              onDragStart(item.id);
            }
          : undefined
      }
      onDragOver={
        SUPPORTS_POINTER_DRAG
          ? (e) => {
              e.preventDefault();
              onDragOverItem(item.id);
            }
          : undefined
      }
      onDrop={
        SUPPORTS_POINTER_DRAG
          ? (e) => {
              e.preventDefault();
              onDropOnItem(item.id);
            }
          : undefined
      }
      onDragEnd={SUPPORTS_POINTER_DRAG ? onDragEnd : undefined}
      data-testid={`sample-card-${item.pc9}`}
      data-sample-copy={copyType}
      className={`liquid-surface liquid-card-hover sample-card-perf rounded-2xl ${
        isDragTarget
          ? 'ring-2 ring-slate-900/35 dark:ring-white/40'
          : isSelected
            ? 'ring-2 ring-slate-900/80 dark:ring-white/80'
            : hasCriticalAlert || rejected || isFitInRework
              ? 'ring-1 ring-rose-500/45 dark:ring-rose-400/45'
              : hasAnyAlert
                ? 'ring-1 ring-amber-500/40 dark:ring-amber-400/40'
                : ''
      }`}
    >
      <div className="p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-4">
        <div className="flex items-start gap-2.5 sm:gap-3 min-w-0 flex-1">
          <div className="flex items-center gap-1.5 pt-0.5 shrink-0">
            <span
              className="hidden sm:inline-flex text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 cursor-grab active:cursor-grabbing p-0.5"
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
            <button
              type="button"
              onClick={() => setShowDetails((prev) => !prev)}
              aria-expanded={showDetails}
              aria-label={`${showDetails ? 'Hide' : 'Show'} details for ${item.pc9}`}
              data-testid={`sample-details-toggle-${item.pc9}`}
              className="w-full text-left flex flex-wrap items-baseline gap-x-2.5 gap-y-1 cursor-pointer group rounded-lg -mx-1 px-1 py-0.5 hover:bg-slate-900/[0.03] dark:hover:bg-white/[0.04] transition-colors"
            >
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
              {seasonLabel && (
                <>
                  <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                  <span className="font-mono text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                    {seasonLabel}
                  </span>
                </>
              )}
              {item.deadline && (
                <>
                  <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                  <span className="text-xs font-medium text-amber-700 dark:text-amber-400">
                    Due {item.deadline}
                  </span>
                </>
              )}
              {isAwbRequired && item.awbNumber && (
                <>
                  <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                  <span className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    AWB {item.awbNumber}
                  </span>
                </>
              )}
              {(reviewOutcome === 'approved' || (isFitReworkReview && reworkFitApproved)) && (
                <>
                  <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                  <span
                    data-testid={`review-badge-${item.pc9}`}
                    className="text-xs font-semibold text-emerald-700 dark:text-emerald-400"
                  >
                    {reviewApprovedBadge}
                  </span>
                </>
              )}
              {reviewOutcome === 'rejected' && !(isFitReworkReview && reworkFitApproved) && (
                <>
                  <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">·</span>
                  <span
                    data-testid={`review-badge-${item.pc9}`}
                    className="text-xs font-semibold text-rose-700 dark:text-rose-400"
                  >
                    {reviewRejectedBadge}
                  </span>
                </>
              )}
              <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-slate-500 dark:text-slate-400 group-hover:text-slate-900 dark:group-hover:text-slate-100 ml-0.5 whitespace-nowrap">
                <span>{showDetails ? 'Hide details' : 'Details'}</span>
                {showDetails ? (
                  <ChevronUp className="w-3 h-3 shrink-0" aria-hidden="true" />
                ) : (
                  <ChevronDown className="w-3 h-3 shrink-0" aria-hidden="true" />
                )}
              </span>
            </button>

            {headerRemarks && (
              <div
                data-testid={`card-remarks-preview-${item.pc9}`}
                className="mt-1 text-[11px] text-slate-600 dark:text-slate-300 truncate"
              >
                <span className="font-semibold text-slate-700 dark:text-slate-200">Remarks:</span>{' '}
                {headerRemarks}
              </div>
            )}

            {showDetails && (
              <div
                data-testid={`sample-details-panel-${item.pc9}`}
                className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600 dark:text-slate-300"
              >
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
            )}

            {hasAnyAlert && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {alerts.map((alert) => (
                  <span
                    key={alert.id}
                    title={alert.message}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      alert.severity === 'critical'
                        ? 'bg-rose-500/15 text-rose-800 dark:text-rose-200 border border-rose-500/30'
                        : 'bg-amber-500/15 text-amber-900 dark:text-amber-200 border border-amber-500/30'
                    }`}
                  >
                    <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span>{alert.ruleShortLabel}</span>
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between lg:justify-end gap-2.5 sm:gap-3 shrink-0 border-t lg:border-t-0 border-slate-900/8 dark:border-white/10 pt-3 lg:pt-0">
          <div className="w-full sm:w-36 shrink-0">
            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums mb-1.5">
              <span
                className={
                  rejected
                    ? 'font-semibold text-rose-700 dark:text-rose-400'
                    : isComplete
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
                className="h-full rounded-full"
                style={{
                  width: `${pct}%`,
                  backgroundColor: rejected ? '#E11D48' : isComplete ? '#16A34A' : brandAccent,
                }}
              />
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 w-full sm:w-auto">
            {rejected ? (
              <span
                data-testid={`rejected-status-badge-${item.pc9}`}
                className="flex-1 sm:flex-none inline-flex items-center justify-center sm:justify-start gap-1 text-xs font-semibold text-rose-700 dark:text-rose-400 px-2.5 py-1.5 whitespace-nowrap"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
                {reviewRejectedBadge}
              </span>
            ) : nextStage ? (
              <div className="flex-1 sm:flex-none flex items-center gap-1.5 min-w-0">
                {isFitInRework && (
                  <span
                    data-testid={`rejected-status-badge-${item.pc9}`}
                    className="hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-bold bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30 whitespace-nowrap shrink-0"
                  >
                    <X className="w-3 h-3" aria-hidden="true" />
                    Fit Rejected
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (nextStage.isReviewDecision) {
                      if (!isExpanded) {
                        onToggleExpand(item.id);
                      }
                    } else {
                      onToggleStage(item.id, nextStage.id, true);
                    }
                  }}
                  data-testid={`done-next-stage-btn-${item.pc9}`}
                  className="liquid-btn flex-1 min-w-0 sm:flex-none sm:min-w-[168px] min-h-[38px] sm:min-h-[36px] px-2.5 sm:px-3.5 py-1.5 rounded-full text-[11px] font-semibold bg-slate-900/90 dark:bg-white/95 text-white dark:text-slate-950 hover:bg-slate-900 dark:hover:bg-white shadow-xs whitespace-nowrap truncate cursor-pointer"
                >
                  {nextStage.isReviewDecision
                    ? `Review: ${nextStage.label}`
                    : `Done: ${nextStage.label}`}
                </button>
              </div>
            ) : (
              <span className="flex-1 sm:flex-none inline-flex items-center justify-center sm:justify-start gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400 px-2.5 py-1.5 whitespace-nowrap">
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                Completed
              </span>
            )}

            {isAwbRequired && (
              <button
                type="button"
                disabled={isPdfExtracting}
                onClick={() => onRequestUploadDhlPdf(item.id)}
                aria-label={`Upload DHL PDF for ${item.pc9}`}
                title="Upload DHL PDF to extract AWB number"
                data-testid={`dhl-pdf-btn-${item.pc9}`}
                className="liquid-btn min-h-[38px] min-w-[36px] sm:min-h-[36px] sm:min-w-0 inline-flex items-center justify-center gap-1 px-2 sm:px-3 py-1.5 rounded-full text-xs font-semibold border border-emerald-600/25 dark:border-emerald-400/25 bg-emerald-50/80 dark:bg-emerald-500/12 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100/90 dark:hover:bg-emerald-500/20 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isPdfExtracting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
                ) : (
                  <FileUp className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                )}
                <span className="hidden xl:inline">
                  {isPdfExtracting ? 'Reading...' : 'DHL PDF'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onEditItem(item)}
              aria-label={`Edit sample ${item.pc9}`}
              className="liquid-btn min-h-[38px] min-w-[36px] sm:min-h-[36px] sm:min-w-0 inline-flex items-center justify-center gap-1 px-2 sm:px-3 py-1.5 rounded-full text-xs font-semibold border border-slate-900/10 dark:border-white/15 bg-white/75 dark:bg-white/10 text-slate-700 dark:text-slate-100 hover:bg-white dark:hover:bg-white/15 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Edit</span>
            </button>

            <button
              type="button"
              onClick={() => onToggleExpand(item.id)}
              aria-expanded={isExpanded}
              aria-label={`${isExpanded ? 'Hide' : 'Show'} stages for ${item.pc9}`}
              data-testid={`stages-toggle-btn-${item.pc9}`}
              className="liquid-btn min-h-[38px] sm:min-h-[34px] inline-flex items-center justify-center gap-0.5 px-2 sm:px-2.5 py-1.5 sm:py-1 rounded-full text-[11px] font-semibold border border-slate-900/10 dark:border-white/15 bg-white/75 dark:bg-white/10 text-slate-700 dark:text-slate-100 hover:bg-white dark:hover:bg-white/15 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Stages</span>
              {isExpanded ? (
                <ChevronUp className="w-3 h-3 shrink-0" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-3 h-3 shrink-0" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </div>

      {isExpanded && (
        <div
          data-testid={`stages-panel-${item.pc9}`}
          className="border-t border-slate-900/8 dark:border-white/10 bg-white/35 dark:bg-slate-950/30 px-4 py-4 rounded-b-2xl"
        >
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
            {gridStages.map((stage, idx) => {
              const entry = item.stages?.[stage.id] || {
                checked: false,
                date: '',
                updatedBy: '',
              };
              const isStageRejected = stage.isReviewDecision && entry.outcome === 'rejected';
              const isStageApproved = stage.isReviewDecision && entry.outcome === 'approved';
              const awbEntry = item.stages?.awb || {
                checked: false,
                date: '',
                updatedBy: '',
              };
              const shrinkageEntry = item.stages?.shrinkage_done || {
                checked: false,
                date: '',
                updatedBy: '',
              };

              const remarksValue = stage.isReviewDecision
                ? reviewRemarksDraft
                : dispatchRemarksDraft;
              const setRemarksValue = stage.isReviewDecision
                ? setReviewRemarksDraft
                : setDispatchRemarksDraft;

              return (
                <div
                  key={stage.id}
                  data-testid={`stage-tile-${stage.id}-${item.pc9}`}
                  className={`liquid-tile rounded-xl p-3 ${
                    stage.subAwbStageId || stage.subShrinkageStageId
                      ? 'sm:col-span-2'
                      : stage.isReviewDecision
                        ? 'sm:col-span-2 lg:col-span-1 xl:col-span-2'
                        : ''
                  } ${
                    isStageRejected
                      ? 'border-rose-500/40 dark:border-rose-400/40 bg-rose-500/[0.06] dark:bg-rose-400/[0.08]'
                      : entry.checked || isStageApproved
                        ? 'border-emerald-500/35 dark:border-emerald-400/35 bg-emerald-500/[0.06] dark:bg-emerald-400/[0.08]'
                        : stage.isRework
                          ? 'border-amber-500/35 dark:border-amber-400/35 bg-amber-500/[0.05] dark:bg-amber-400/[0.07]'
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

                  {stage.isReviewDecision && (
                    <div className="mt-2.5 space-y-2">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            onSetReviewOutcome(
                              item.id,
                              stage.id,
                              entry.outcome === 'approved' ? '' : 'approved',
                            )
                          }
                          data-testid={`fit-approve-btn-${item.pc9}`}
                          className={`liquid-btn flex-1 min-h-[34px] sm:min-h-0 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                            entry.outcome === 'approved'
                              ? 'bg-emerald-600 border-emerald-600 text-white shadow-xs'
                              : 'border-emerald-600/30 dark:border-emerald-400/30 bg-emerald-50/75 dark:bg-emerald-500/12 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100/90 dark:hover:bg-emerald-500/20'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>Approve</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onSetReviewOutcome(
                              item.id,
                              stage.id,
                              entry.outcome === 'rejected' ? '' : 'rejected',
                            )
                          }
                          data-testid={`fit-reject-btn-${item.pc9}`}
                          className={`liquid-btn flex-1 min-h-[34px] sm:min-h-0 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                            entry.outcome === 'rejected'
                              ? 'bg-rose-600 border-rose-600 text-white shadow-xs'
                              : 'border-rose-600/30 dark:border-rose-400/30 bg-rose-50/75 dark:bg-rose-500/12 text-rose-800 dark:text-rose-200 hover:bg-rose-100/90 dark:hover:bg-rose-500/20'
                          }`}
                        >
                          <X className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>Reject</span>
                        </button>
                      </div>

                      {entry.outcome === 'rejected' && (
                        <div
                          data-testid={`fit-rejected-note-${item.pc9}`}
                          className="text-[11px] font-medium text-rose-700 dark:text-rose-300"
                        >
                          {isFitReworkReview
                            ? 'Rejected — complete rework stages (Resewing → Fit Approved) to unlock dispatch.'
                            : 'Rejected — no further dispatch stages.'}
                        </div>
                      )}
                    </div>
                  )}

                  {stage.isAwb ? (
                    <div className="mt-2.5 space-y-2">
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          onSaveAwb(item.id, awbDraft.trim());
                        }}
                        className="flex gap-1.5"
                      >
                        <input
                          type="text"
                          value={awbDraft}
                          onChange={(e) => setAwbDraft(e.target.value)}
                          placeholder="AWB #"
                          aria-label={`AWB number for ${item.pc9}`}
                          className="min-w-0 flex-1 rounded-lg border border-slate-900/12 dark:border-white/15 bg-white/80 dark:bg-slate-900/60 px-2.5 py-2 sm:py-1 text-sm sm:text-xs font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-900"
                        />
                        <button
                          type="submit"
                          className="liquid-btn min-h-[38px] sm:min-h-0 px-3 sm:px-2.5 py-1.5 sm:py-1 rounded-lg text-xs font-semibold bg-slate-900/90 dark:bg-white/95 text-white dark:text-slate-950 hover:bg-slate-900 dark:hover:bg-white cursor-pointer shrink-0"
                        >
                          Save
                        </button>
                      </form>
                      <button
                        type="button"
                        disabled={isPdfExtracting}
                        onClick={() => onRequestUploadDhlPdf(item.id)}
                        data-testid={`dhl-pdf-stage-btn-${item.pc9}`}
                        className="w-full liquid-btn min-h-[36px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border border-emerald-600/25 dark:border-emerald-400/25 bg-emerald-50/75 dark:bg-emerald-500/12 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100/90 dark:hover:bg-emerald-500/20 disabled:opacity-60 cursor-pointer"
                      >
                        {isPdfExtracting ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
                        ) : (
                          <FileUp className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        )}
                        <span>{isPdfExtracting ? 'Extracting AWB...' : 'Upload DHL PDF'}</span>
                      </button>
                    </div>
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
                        className="w-full rounded-lg border border-slate-900/12 dark:border-white/15 bg-white/80 dark:bg-slate-900/60 px-2 py-1.5 sm:py-1 text-xs sm:text-[11px] font-mono text-slate-700 dark:text-slate-200 focus:bg-white dark:focus:bg-slate-900"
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

                  {stage.subShrinkageStageId === 'shrinkage_done' && (
                    <div
                      data-testid={`fabric-shrinkage-subsection-${item.pc9}`}
                      className="mt-3 pt-2.5 border-t border-slate-900/10 dark:border-white/10 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={shrinkageEntry.checked}
                            onChange={(e) =>
                              onToggleStage(item.id, 'shrinkage_done', e.target.checked)
                            }
                            aria-label={`${shrinkageStageDef?.label || 'Shrinkage Done'} for ${item.pc9}`}
                            className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 accent-emerald-600 dark:accent-emerald-400 cursor-pointer shrink-0"
                          />
                          <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {shrinkageStageDef?.label || 'Shrinkage Done'}
                          </span>
                        </label>
                        <span
                          className={`text-[10px] font-semibold ${
                            shrinkageEntry.checked
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-slate-400 dark:text-slate-500'
                          }`}
                        >
                          {shrinkageEntry.checked ? 'Done' : 'Pending'}
                        </span>
                      </div>

                      {shrinkageEntry.checked && (
                        <div className="space-y-1">
                          <input
                            type="datetime-local"
                            value={shrinkageEntry.date || ''}
                            onChange={(e) =>
                              onUpdateStageDate(item.id, 'shrinkage_done', e.target.value)
                            }
                            aria-label={`Shrinkage Done completion timestamp for ${item.pc9}`}
                            className="w-full rounded-lg border border-slate-900/12 dark:border-white/15 bg-white/80 dark:bg-slate-900/60 px-2 py-1.5 sm:py-1 text-xs sm:text-[11px] font-mono text-slate-700 dark:text-slate-200 focus:bg-white dark:focus:bg-slate-900"
                          />
                          {shrinkageEntry.updatedBy && (
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              Updated by {shrinkageEntry.updatedBy}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {stage.subAwbStageId === 'awb' && (
                    <div
                      data-testid={`sending-awb-subsection-${item.pc9}`}
                      className="mt-3 pt-2.5 border-t border-slate-900/10 dark:border-white/10 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={awbEntry.checked}
                            onChange={(e) =>
                              onToggleStage(item.id, 'awb', e.target.checked)
                            }
                            aria-label={`${awbStageDef?.label || 'AWB / Sent'} for ${item.pc9}`}
                            className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 accent-emerald-600 dark:accent-emerald-400 cursor-pointer shrink-0"
                          />
                          <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {awbStageDef?.label || 'AWB / Sent'}
                          </span>
                        </label>
                        <span
                          className={`text-[10px] font-semibold ${
                            awbEntry.checked
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-slate-400 dark:text-slate-500'
                          }`}
                        >
                          {awbEntry.checked ? 'Sent' : 'Pending'}
                        </span>
                      </div>

                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          onSaveAwb(item.id, awbDraft.trim());
                        }}
                        className="flex gap-1.5"
                      >
                        <input
                          type="text"
                          value={awbDraft}
                          onChange={(e) => setAwbDraft(e.target.value)}
                          placeholder="AWB #"
                          aria-label={`AWB number for ${item.pc9}`}
                          className="min-w-0 flex-1 rounded-lg border border-slate-900/12 dark:border-white/15 bg-white/80 dark:bg-slate-900/60 px-2.5 py-2 sm:py-1 text-sm sm:text-xs font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-900"
                        />
                        <button
                          type="submit"
                          className="liquid-btn min-h-[38px] sm:min-h-0 px-3 sm:px-2.5 py-1.5 sm:py-1 rounded-lg text-xs font-semibold bg-slate-900/90 dark:bg-white/95 text-white dark:text-slate-950 hover:bg-slate-900 dark:hover:bg-white cursor-pointer shrink-0"
                        >
                          Save
                        </button>
                      </form>

                      <button
                        type="button"
                        disabled={isPdfExtracting}
                        onClick={() => onRequestUploadDhlPdf(item.id)}
                        data-testid={`dhl-pdf-stage-btn-${item.pc9}`}
                        className="w-full liquid-btn min-h-[36px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border border-emerald-600/25 dark:border-emerald-400/25 bg-emerald-50/75 dark:bg-emerald-500/12 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100/90 dark:hover:bg-emerald-500/20 disabled:opacity-60 cursor-pointer"
                      >
                        {isPdfExtracting ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
                        ) : (
                          <FileUp className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        )}
                        <span>{isPdfExtracting ? 'Extracting AWB...' : 'Upload DHL PDF'}</span>
                      </button>

                      {awbEntry.checked && (
                        <div className="space-y-1">
                          <input
                            type="datetime-local"
                            value={awbEntry.date || ''}
                            onChange={(e) =>
                              onUpdateStageDate(item.id, 'awb', e.target.value)
                            }
                            aria-label={`AWB / Sent completion timestamp for ${item.pc9}`}
                            className="w-full rounded-lg border border-slate-900/12 dark:border-white/15 bg-white/80 dark:bg-slate-900/60 px-2 py-1.5 sm:py-1 text-xs sm:text-[11px] font-mono text-slate-700 dark:text-slate-200 focus:bg-white dark:focus:bg-slate-900"
                          />
                          {awbEntry.updatedBy && (
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              Updated by {awbEntry.updatedBy}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {stage.hasRemarks && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        onSaveStageRemarks(item.id, stage.id, remarksValue);
                      }}
                      className="mt-2.5 pt-2 border-t border-slate-900/8 dark:border-white/8 flex gap-1.5"
                    >
                      <input
                        type="text"
                        value={remarksValue}
                        onChange={(e) => setRemarksValue(e.target.value)}
                        placeholder={
                          stage.isReviewDecision ? 'Review remarks...' : 'Dispatch / AWB remarks...'
                        }
                        aria-label={`${stage.label} remarks for ${item.pc9}`}
                        data-testid={`remarks-input-${stage.id}-${item.pc9}`}
                        className="min-w-0 flex-1 rounded-lg border border-slate-900/12 dark:border-white/15 bg-white/80 dark:bg-slate-900/60 px-2.5 py-1.5 sm:py-1 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-900"
                      />
                      <button
                        type="submit"
                        data-testid={`remarks-save-${stage.id}-${item.pc9}`}
                        className="liquid-btn px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-slate-900/12 dark:border-white/15 bg-white/80 dark:bg-white/10 text-slate-700 dark:text-slate-100 hover:bg-white dark:hover:bg-white/15 cursor-pointer shrink-0"
                      >
                        Save
                      </button>
                    </form>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </article>
  );
});
