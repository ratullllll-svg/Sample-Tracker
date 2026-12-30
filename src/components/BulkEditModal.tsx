import { useEffect, useMemo, useState } from 'react';
import { CalendarClock, Check, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import type { BrandId, CategoryId, SampleItem, StageDefinition } from '../types/sampling';
import {
  BRANDS,
  BRAND_ORDER,
  DEFAULT_SEASON_PRESETS,
  collectBulkStageOptions,
  extractFaCode,
  formatShortDate,
  getStagesFor,
  isGeneralNoAwbSample,
  nowLocalInput,
  resolveSampleSeason,
  type BulkEditSamplePatch,
  type BulkStageUpdateMode,
  type BulkStageUpdatePatch,
} from '../utils/samplingDomain';

export type BulkEditModalTab = 'details' | 'stage_dates';

interface BulkEditModalProps {
  isOpen: boolean;
  initialTab?: BulkEditModalTab;
  stages: StageDefinition[];
  selectedItems: SampleItem[];
  onClose: () => void;
  onApply: (patch: BulkEditSamplePatch, keepOpen: boolean) => void;
  onApplyStageUpdate: (patch: BulkStageUpdatePatch, keepOpen: boolean) => void;
}

type EditableFieldKey =
  | 'sampleType'
  | 'season'
  | 'gender'
  | 'size'
  | 'qty'
  | 'deadline'
  | 'merchandiser'
  | 'color'
  | 'fabric'
  | 'faCode'
  | 'awbNumber'
  | 'section';

const INPUT_CLS =
  'w-full rounded-xl border border-slate-900/12 dark:border-white/15 bg-white/85 dark:bg-slate-900/65 px-3 py-2 sm:py-1.5 text-sm sm:text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-900';

const SAMPLE_TYPE_SUGGESTIONS = [
  'Development Sample',
  'Merchant Sample',
  'Test Sample',
  'Retest Sample',
  'Sample Copy',
  'Counter Sample',
  'Sealer Sample',
  'Fit Sample',
  'FT/FDU Sample',
  'On-Site Proto',
  'First Proto',
  'GLL Sample',
  'LF Sample',
  'MS Sample',
  'CS Sample',
  'SMS Sample',
];

function summarizeField(values: string[]): { commonValue: string; mixedHint: string } {
  const unique = Array.from(new Set(values.map((v) => v.trim()).filter(Boolean)));
  if (unique.length === 0) {
    return { commonValue: '', mixedHint: '' };
  }
  if (unique.length === 1) {
    return { commonValue: unique[0], mixedHint: '' };
  }
  return {
    commonValue: '',
    mixedHint: `Mixed (${unique.slice(0, 3).join(', ')}${unique.length > 3 ? ', ...' : ''})`,
  };
}

function makePresetDateTime(dayOffset: number, hours: number, minutes: number): string {
  const d = new Date();
  d.setDate(d.getDate() + dayOffset);
  d.setHours(hours, minutes, 0, 0);
  return nowLocalInput(d);
}

export function BulkEditModal({
  isOpen,
  initialTab = 'details',
  stages,
  selectedItems,
  onClose,
  onApply,
  onApplyStageUpdate,
}: BulkEditModalProps) {
  const [activeTab, setActiveTab] = useState<BulkEditModalTab>(initialTab);

  const stageOptions = useMemo(
    () => collectBulkStageOptions(selectedItems, stages),
    [selectedItems, stages],
  );

  const stageStats = useMemo(() => {
    const map = new Map<string, { applicable: number; completed: number }>();
    for (const st of stageOptions) {
      map.set(st.id, { applicable: 0, completed: 0 });
    }
    for (const item of selectedItems) {
      const validIds = new Set(
        getStagesFor(item.brand, item.category, item.sampleType, item.stages).map((s) => s.id),
      );
      for (const st of stageOptions) {
        if (!validIds.has(st.id)) continue;
        const entry = map.get(st.id)!;
        entry.applicable += 1;
        if (item.stages?.[st.id]?.checked) {
          entry.completed += 1;
        }
      }
    }
    return map;
  }, [selectedItems, stageOptions]);

  const summary = useMemo(() => {
    return {
      sampleType: summarizeField(selectedItems.map((i) => i.sampleType || '')),
      season: summarizeField(selectedItems.map((i) => resolveSampleSeason(i))),
      gender: summarizeField(selectedItems.map((i) => i.gender || '')),
      size: summarizeField(selectedItems.map((i) => i.size || '')),
      qty: summarizeField(selectedItems.map((i) => String(i.qty || ''))),
      deadline: summarizeField(selectedItems.map((i) => i.deadline || '')),
      merchandiser: summarizeField(selectedItems.map((i) => i.merchandiser || '')),
      color: summarizeField(selectedItems.map((i) => i.color || '')),
      fabric: summarizeField(selectedItems.map((i) => i.fabric || '')),
      faCode: summarizeField(selectedItems.map((i) => i.faCode || '')),
      awbNumber: summarizeField(selectedItems.map((i) => i.awbNumber || '')),
      brand: selectedItems[0]?.brand || 'levis',
      category: selectedItems[0]?.category || 'general',
    };
  }, [selectedItems]);

  const [sampleType, setSampleType] = useState('');
  const [season, setSeason] = useState('');
  const [gender, setGender] = useState('');
  const [size, setSize] = useState('');
  const [qty, setQty] = useState('');
  const [deadline, setDeadline] = useState('');
  const [merchandiser, setMerchandiser] = useState('');
  const [color, setColor] = useState('');
  const [fabric, setFabric] = useState('');
  const [faCode, setFaCode] = useState('');
  const [awbNumber, setAwbNumber] = useState('');
  const [brand, setBrand] = useState<BrandId>('levis');
  const [category, setCategory] = useState<CategoryId>('general');
  const [enabledFields, setEnabledFields] = useState<Set<EditableFieldKey>>(() => new Set());
  const [error, setError] = useState('');

  // Stage Date & Time tab state
  const [stageMode, setStageMode] = useState<BulkStageUpdateMode>('mark_done');
  const [selectedStageIds, setSelectedStageIds] = useState<Set<string>>(() => new Set());
  const [sharedDateTime, setSharedDateTime] = useState(() => nowLocalInput());
  const [overwriteExistingDate, setOverwriteExistingDate] = useState(true);
  const [applyRemarks, setApplyRemarks] = useState(false);
  const [sharedRemarks, setSharedRemarks] = useState('');

  const resetStageForm = () => {
    setStageMode('mark_done');
    setSelectedStageIds(new Set());
    setSharedDateTime(nowLocalInput());
    setOverwriteExistingDate(true);
    setApplyRemarks(false);
    setSharedRemarks('');
    setError('');
  };

  const resetFormFromSummary = () => {
    setSampleType(summary.sampleType.commonValue);
    setSeason(summary.season.commonValue);
    setGender(summary.gender.commonValue);
    setSize(summary.size.commonValue);
    setQty(summary.qty.commonValue);
    setDeadline(summary.deadline.commonValue);
    setMerchandiser(summary.merchandiser.commonValue);
    setColor(summary.color.commonValue);
    setFabric(summary.fabric.commonValue);
    setFaCode(summary.faCode.commonValue);
    setAwbNumber(summary.awbNumber.commonValue);
    setBrand(summary.brand);
    setCategory(summary.category);
    setEnabledFields(new Set());
    setError('');
  };

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
      resetFormFromSummary();
      resetStageForm();
    }
    // Re-sync initial values whenever modal opens or selectedItems set changes cleanly
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialTab, selectedItems]);

  if (!isOpen || selectedItems.length === 0) return null;

  const toggleStageId = (stageId: string) => {
    setError('');
    setSelectedStageIds((prev) => {
      const next = new Set(prev);
      if (next.has(stageId)) next.delete(stageId);
      else next.add(stageId);
      return next;
    });
  };

  const handleSelectNextPendingStage = () => {
    setError('');
    const candidate = stageOptions.find((st) => {
      const stat = stageStats.get(st.id);
      return stat && stat.applicable > 0 && stat.completed < stat.applicable;
    });
    if (candidate) {
      setSelectedStageIds(new Set([candidate.id]));
    }
  };

  const handleStageSubmit = (keepOpen: boolean) => {
    if (selectedStageIds.size === 0) {
      setError('Select at least one stage to update.');
      return;
    }
    const trimmedDate = sharedDateTime.trim();
    if (stageMode !== 'reset' && !trimmedDate && !(stageMode === 'mark_done' && !overwriteExistingDate) && !applyRemarks) {
      setError('Pick a date and time to apply to the selected PC9s.');
      return;
    }
    if (stageMode === 'update_date_only' && !trimmedDate && !applyRemarks) {
      setError('Pick a date and time (or enter remarks) to update completed stages.');
      return;
    }

    onApplyStageUpdate(
      {
        stageIds: Array.from(selectedStageIds),
        mode: stageMode,
        dateTime: stageMode === 'reset' ? '' : trimmedDate,
        overwriteExistingDate,
        applyRemarks: stageMode === 'reset' ? false : applyRemarks,
        remarks: sharedRemarks.trim(),
      },
      keepOpen,
    );
    if (keepOpen) {
      setSelectedStageIds(new Set());
      setError('');
    }
  };

  const markFieldDirty = (field: EditableFieldKey, active = true) => {
    setError('');
    setEnabledFields((prev) => {
      const next = new Set(prev);
      if (active) next.add(field);
      else next.delete(field);
      return next;
    });
  };

  const toggleFieldEnabled = (field: EditableFieldKey) => {
    setError('');
    setEnabledFields((prev) => {
      const next = new Set(prev);
      if (next.has(field)) next.delete(field);
      else next.add(field);
      return next;
    });
  };

  const buildPatch = (): BulkEditSamplePatch | null => {
    if (enabledFields.size === 0) {
      setError('Edit or enable at least one field to update.');
      return null;
    }

    const patch: BulkEditSamplePatch = {};
    if (enabledFields.has('sampleType')) {
      if (!sampleType.trim()) {
        setError('Sample Type cannot be blank when selected for update.');
        return null;
      }
      patch.sampleType = sampleType.trim();
    }
    if (enabledFields.has('season')) {
      patch.season = season.trim();
    }
    if (enabledFields.has('gender')) {
      if (!gender.trim()) {
        setError('Gender cannot be blank when selected for update.');
        return null;
      }
      patch.gender = gender.trim();
    }
    if (enabledFields.has('size')) {
      if (!size.trim()) {
        setError('Size cannot be blank when selected for update.');
        return null;
      }
      patch.size = size.trim();
    }
    if (enabledFields.has('qty')) {
      const parsedQty = parseInt(qty, 10);
      if (Number.isNaN(parsedQty) || parsedQty < 1) {
        setError('Quantity must be a whole number of at least 1.');
        return null;
      }
      patch.qty = parsedQty;
    }
    if (enabledFields.has('deadline')) {
      patch.deadline = deadline.trim() || 'TBD';
    }
    if (enabledFields.has('merchandiser')) {
      patch.merchandiser = merchandiser.trim();
    }
    if (enabledFields.has('color')) {
      if (!color.trim()) {
        setError('Color / Finish cannot be blank when selected for update.');
        return null;
      }
      patch.color = color.trim();
    }
    if (enabledFields.has('fabric')) {
      patch.fabric = fabric.trim();
    }
    if (enabledFields.has('faCode')) {
      patch.faCode = faCode.trim() || 'N/A';
    }
    if (enabledFields.has('awbNumber')) {
      patch.awbNumber = awbNumber.trim();
    }
    if (enabledFields.has('section')) {
      patch.brand = brand;
      patch.category = category;
    }

    return patch;
  };

  const handleSubmit = (keepOpen: boolean) => {
    const patch = buildPatch();
    if (!patch) return;
    onApply(patch, keepOpen);
    if (keepOpen) {
      setEnabledFields(new Set());
    }
  };

  const renderFieldLabel = (
    id: string,
    label: string,
    field: EditableFieldKey,
    mixedHint?: string,
  ) => {
    const isChecked = enabledFields.has(field);
    return (
      <div className="flex items-center justify-between gap-2 mb-1">
        <label htmlFor={id} className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
          {label}
        </label>
        <label className="inline-flex items-center gap-1 cursor-pointer select-none shrink-0">
          <input
            type="checkbox"
            checked={isChecked}
            onChange={() => toggleFieldEnabled(field)}
            data-testid={`bulk-field-toggle-${field}`}
            aria-label={`Apply ${label} change`}
            className="w-3.5 h-3.5 rounded accent-emerald-600 dark:accent-emerald-400 cursor-pointer"
          />
          <span
            className={`text-[10px] font-semibold ${
              isChecked
                ? 'text-emerald-700 dark:text-emerald-300'
                : 'text-slate-400 dark:text-slate-500'
            }`}
          >
            {isChecked ? 'Will update' : mixedHint ? 'Mixed' : 'Apply'}
          </span>
        </label>
      </div>
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="bulk-edit-modal-title"
      data-testid="bulk-edit-modal"
      className="fixed inset-0 z-50 bg-slate-950/55 dark:bg-slate-950/75 flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="liquid-modal rounded-t-3xl sm:rounded-3xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden pb-[env(safe-area-inset-bottom)]">
        <div className="px-5 py-4 border-b border-slate-900/8 dark:border-white/10 flex items-start justify-between gap-4 shrink-0">
          <div className="flex items-start gap-2.5 min-w-0">
            <span className="p-2 rounded-2xl bg-slate-900/5 dark:bg-white/10 text-slate-700 dark:text-slate-200 shrink-0">
              <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2
                id="bulk-edit-modal-title"
                className="text-base font-bold text-slate-900 dark:text-slate-50 tracking-tight"
              >
                Bulk Edit Selected Samples ({selectedItems.length})
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 truncate">
                Edit as many fields as you need—every option stays editable anytime.{' '}
                <span className="font-mono text-[11px]">
                  {selectedItems
                    .slice(0, 4)
                    .map((i) => i.pc9)
                    .join(', ')}
                  {selectedItems.length > 4 ? ` +${selectedItems.length - 4} more` : ''}
                </span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close bulk edit dialog"
            className="liquid-btn p-1.5 rounded-full text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-900/5 dark:hover:bg-white/10 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="px-5 py-2.5 border-b border-slate-900/8 dark:border-white/10 flex items-center gap-2 shrink-0 bg-slate-50/60 dark:bg-white/[0.03]">
          <div
            role="tablist"
            aria-label="Bulk edit mode"
            className="inline-flex items-center p-1 rounded-full bg-slate-900/5 dark:bg-white/10 gap-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'details'}
              data-testid="bulk-tab-details"
              onClick={() => {
                setActiveTab('details');
                setError('');
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer ${
                activeTab === 'details'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Sample Details</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'stage_dates'}
              data-testid="bulk-tab-stage-dates"
              onClick={() => {
                setActiveTab('stage_dates');
                setError('');
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer ${
                activeTab === 'stage_dates'
                  ? 'bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <CalendarClock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Stage Date &amp; Time</span>
            </button>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (activeTab === 'stage_dates') {
              handleStageSubmit(false);
            } else {
              handleSubmit(false);
            }
          }}
          noValidate
          className="flex-1 overflow-y-auto p-5 space-y-4"
        >
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-300"
            >
              {error}
            </div>
          )}

          {activeTab === 'stage_dates' ? (
            <div className="space-y-4" data-testid="bulk-stage-dates-panel">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                  1. Action
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {(
                    [
                      {
                        id: 'mark_done',
                        label: 'Mark Done & Set Time',
                        desc: 'Check stages and stamp date/time',
                      },
                      {
                        id: 'update_date_only',
                        label: 'Update Time Only',
                        desc: 'Only change already-done PC9s',
                      },
                      {
                        id: 'reset',
                        label: 'Uncheck / Reset',
                        desc: 'Clear tick & timestamp',
                      },
                    ] as Array<{ id: BulkStageUpdateMode; label: string; desc: string }>
                  ).map((opt) => {
                    const isSelected = stageMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        data-testid={`bulk-stage-mode-${opt.id}`}
                        onClick={() => {
                          setStageMode(opt.id);
                          setError('');
                        }}
                        className={`text-left rounded-xl border px-3 py-2.5 transition cursor-pointer ${
                          isSelected
                            ? opt.id === 'reset'
                              ? 'border-rose-500/50 bg-rose-50/80 dark:bg-rose-500/15 text-rose-900 dark:text-rose-100'
                              : 'border-emerald-600/50 bg-emerald-50/80 dark:bg-emerald-500/15 text-emerald-950 dark:text-emerald-100'
                            : 'border-slate-900/10 dark:border-white/12 bg-white/70 dark:bg-slate-900/45 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-900/70'
                        }`}
                      >
                        <div className="text-xs font-semibold leading-tight">{opt.label}</div>
                        <div className="text-[11px] opacity-75 mt-0.5 leading-snug">{opt.desc}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {stageMode !== 'reset' && (
                <div className="rounded-2xl border border-slate-900/10 dark:border-white/12 bg-white/60 dark:bg-slate-900/40 p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="bulk-stage-modal-datetime"
                      className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300"
                    >
                      2. Same Date &amp; Time for Selected PC9s
                    </label>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSharedDateTime(nowLocalInput())}
                        data-testid="bulk-preset-now"
                        className="px-2.5 py-1 rounded-full border border-slate-900/12 dark:border-white/15 bg-white dark:bg-slate-800 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-emerald-500/50 cursor-pointer"
                      >
                        Now
                      </button>
                      <button
                        type="button"
                        onClick={() => setSharedDateTime(makePresetDateTime(0, 9, 0))}
                        className="px-2.5 py-1 rounded-full border border-slate-900/12 dark:border-white/15 bg-white dark:bg-slate-800 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-emerald-500/50 cursor-pointer"
                      >
                        Today 09:00
                      </button>
                      <button
                        type="button"
                        onClick={() => setSharedDateTime(makePresetDateTime(0, 18, 0))}
                        className="px-2.5 py-1 rounded-full border border-slate-900/12 dark:border-white/15 bg-white dark:bg-slate-800 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-emerald-500/50 cursor-pointer"
                      >
                        Today 18:00
                      </button>
                      <button
                        type="button"
                        onClick={() => setSharedDateTime(makePresetDateTime(-1, 18, 0))}
                        className="px-2.5 py-1 rounded-full border border-slate-900/12 dark:border-white/15 bg-white dark:bg-slate-800 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-emerald-500/50 cursor-pointer"
                      >
                        Yesterday 18:00
                      </button>
                    </div>
                  </div>

                  <input
                    id="bulk-stage-modal-datetime"
                    data-testid="bulk-stage-modal-datetime"
                    type="datetime-local"
                    value={sharedDateTime}
                    onChange={(e) => {
                      setSharedDateTime(e.target.value);
                      setError('');
                    }}
                    className={`${INPUT_CLS} font-mono`}
                  />

                  {stageMode === 'mark_done' && (
                    <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={overwriteExistingDate}
                        onChange={(e) => setOverwriteExistingDate(e.target.checked)}
                        data-testid="bulk-overwrite-date-checkbox"
                        className="w-3.5 h-3.5 rounded accent-emerald-600 dark:accent-emerald-400 cursor-pointer"
                      />
                      <span className="text-xs text-slate-700 dark:text-slate-200">
                        Overwrite existing date &amp; time if a stage is already completed
                      </span>
                    </label>
                  )}
                </div>
              )}

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {stageMode === 'reset' ? '2.' : '3.'} Select Stage(s) ({selectedStageIds.size} selected)
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleSelectNextPendingStage}
                      className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 hover:underline cursor-pointer"
                    >
                      Select Next Pending
                    </button>
                    {selectedStageIds.size > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedStageIds(new Set())}
                        className="text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {stageOptions.map((stage, idx) => {
                    const checked = selectedStageIds.has(stage.id);
                    const stat = stageStats.get(stage.id) || { applicable: 0, completed: 0 };
                    return (
                      <label
                        key={stage.id}
                        data-testid={`bulk-stage-option-${stage.id}`}
                        className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 cursor-pointer transition select-none ${
                          checked
                            ? stageMode === 'reset'
                              ? 'border-rose-500/50 bg-rose-50/75 dark:bg-rose-500/15'
                              : 'border-emerald-600/50 bg-emerald-50/75 dark:bg-emerald-500/15'
                            : 'border-slate-900/10 dark:border-white/12 bg-white/70 dark:bg-slate-900/45 hover:bg-white dark:hover:bg-slate-900/75'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleStageId(stage.id)}
                          className="w-3.5 h-3.5 rounded accent-emerald-600 dark:accent-emerald-400 cursor-pointer shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {String(idx + 1).padStart(2, '0')}. {stage.label}
                          </div>
                          <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {stat.completed}/{stat.applicable} done
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              {stageMode !== 'reset' && (
                <div className="pt-2 border-t border-slate-900/8 dark:border-white/10 space-y-2">
                  <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={applyRemarks}
                      onChange={(e) => setApplyRemarks(e.target.checked)}
                      data-testid="bulk-stage-apply-remarks-checkbox"
                      className="w-3.5 h-3.5 rounded accent-emerald-600 dark:accent-emerald-400 cursor-pointer"
                    />
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      Also set same remarks on selected stage(s)
                    </span>
                  </label>
                  {applyRemarks && (
                    <input
                      type="text"
                      maxLength={240}
                      value={sharedRemarks}
                      onChange={(e) => setSharedRemarks(e.target.value)}
                      data-testid="bulk-stage-remarks-input"
                      placeholder="Optional note (e.g. Sent together to wash house)"
                      className={INPUT_CLS}
                    />
                  )}
                </div>
              )}

              {selectedStageIds.size > 0 && (
                <div
                  data-testid="bulk-stage-preview"
                  className="rounded-xl border border-slate-900/10 dark:border-white/12 bg-slate-900/[0.03] dark:bg-white/[0.05] px-3.5 py-2.5 text-xs text-slate-700 dark:text-slate-200"
                >
                  {stageMode === 'reset' ? (
                    <>
                      Will uncheck and clear date/time for{' '}
                      <strong className="font-semibold">
                        {selectedStageIds.size} stage{selectedStageIds.size === 1 ? '' : 's'}
                      </strong>{' '}
                      across <strong className="font-semibold">{selectedItems.length} PC9s</strong>.
                    </>
                  ) : (
                    <>
                      Will{' '}
                      <strong className="font-semibold">
                        {stageMode === 'update_date_only'
                          ? 'update date/time on already-done'
                          : 'mark done & set'}
                      </strong>{' '}
                      <strong className="font-semibold">
                        {selectedStageIds.size} stage{selectedStageIds.size === 1 ? '' : 's'}
                      </strong>
                      {sharedDateTime ? (
                        <>
                          {' '}
                          to{' '}
                          <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-300">
                            {formatShortDate(sharedDateTime)}
                          </span>
                        </>
                      ) : null}{' '}
                      for <strong className="font-semibold">{selectedItems.length} PC9s</strong>.
                    </>
                  )}
                </div>
              )}
            </div>
          ) : (
            <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              {renderFieldLabel(
                'bulk-edit-sample-type',
                'Sample Type',
                'sampleType',
                summary.sampleType.mixedHint,
              )}
              <input
                id="bulk-edit-sample-type"
                data-testid="bulk-edit-sample-type"
                type="text"
                list="bulk-sample-type-options"
                value={sampleType}
                onChange={(e) => {
                  setSampleType(e.target.value);
                  markFieldDirty('sampleType', true);
                }}
                placeholder={summary.sampleType.mixedHint || 'e.g. GLL Sample, Sealer Sample'}
                className={INPUT_CLS}
              />
              <datalist id="bulk-sample-type-options">
                {SAMPLE_TYPE_SUGGESTIONS.map((type) => (
                  <option key={type} value={type} />
                ))}
              </datalist>
            </div>

            <div>
              {renderFieldLabel(
                'bulk-edit-season',
                'Sampling Season',
                'season',
                summary.season.mixedHint,
              )}
              <input
                id="bulk-edit-season"
                data-testid="bulk-edit-season"
                type="text"
                list="bulk-season-options"
                value={season}
                onChange={(e) => {
                  setSeason(e.target.value);
                  markFieldDirty('season', true);
                }}
                placeholder={summary.season.mixedHint || 'H126, H226, H127, H227...'}
                className={`${INPUT_CLS} font-mono`}
              />
              <datalist id="bulk-season-options">
                {DEFAULT_SEASON_PRESETS.map((preset) => (
                  <option key={preset} value={preset} />
                ))}
              </datalist>
            </div>

            <div>
              {renderFieldLabel(
                'bulk-edit-gender',
                'Gender',
                'gender',
                summary.gender.mixedHint,
              )}
              <input
                id="bulk-edit-gender"
                data-testid="bulk-edit-gender"
                type="text"
                list="bulk-gender-options"
                value={gender}
                onChange={(e) => {
                  setGender(e.target.value);
                  markFieldDirty('gender', true);
                }}
                placeholder={summary.gender.mixedHint || 'Men / Women / Kids / Unisex'}
                className={INPUT_CLS}
              />
              <datalist id="bulk-gender-options">
                <option value="Men" />
                <option value="Women" />
                <option value="Kids" />
                <option value="Unisex" />
              </datalist>
            </div>

            <div>
              {renderFieldLabel(
                'bulk-edit-size',
                'Size',
                'size',
                summary.size.mixedHint,
              )}
              <input
                id="bulk-edit-size"
                data-testid="bulk-edit-size"
                type="text"
                value={size}
                onChange={(e) => {
                  setSize(e.target.value);
                  markFieldDirty('size', true);
                }}
                placeholder={summary.size.mixedHint || 'e.g. 32X32, M, 28X30'}
                className={`${INPUT_CLS} font-mono`}
              />
            </div>

            <div>
              {renderFieldLabel(
                'bulk-edit-qty',
                'Quantity',
                'qty',
                summary.qty.mixedHint,
              )}
              <input
                id="bulk-edit-qty"
                data-testid="bulk-edit-qty"
                type="number"
                min={1}
                value={qty}
                onChange={(e) => {
                  setQty(e.target.value);
                  markFieldDirty('qty', true);
                }}
                placeholder={summary.qty.mixedHint || 'e.g. 4'}
                className={`${INPUT_CLS} font-mono`}
              />
            </div>

            <div>
              {renderFieldLabel(
                'bulk-edit-deadline',
                'Deadline',
                'deadline',
                summary.deadline.mixedHint,
              )}
              <input
                id="bulk-edit-deadline"
                data-testid="bulk-edit-deadline"
                type="text"
                value={deadline}
                onChange={(e) => {
                  setDeadline(e.target.value);
                  markFieldDirty('deadline', true);
                }}
                placeholder={summary.deadline.mixedHint || 'e.g. 22-Apr-26 or TBD'}
                className={INPUT_CLS}
              />
            </div>
          </div>

          <div className="pt-3 border-t border-slate-900/8 dark:border-white/10">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-3">
              Additional Editable Options
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                {renderFieldLabel(
                  'bulk-edit-merch',
                  'Merchandiser',
                  'merchandiser',
                  summary.merchandiser.mixedHint,
                )}
                <input
                  id="bulk-edit-merch"
                  data-testid="bulk-edit-merch"
                  type="text"
                  value={merchandiser}
                  onChange={(e) => {
                    setMerchandiser(e.target.value);
                    markFieldDirty('merchandiser', true);
                  }}
                  placeholder={summary.merchandiser.mixedHint || 'Merchandiser name'}
                  className={INPUT_CLS}
                />
              </div>

              <div>
                {renderFieldLabel(
                  'bulk-edit-color',
                  'Color / Finish',
                  'color',
                  summary.color.mixedHint,
                )}
                <input
                  id="bulk-edit-color"
                  data-testid="bulk-edit-color"
                  type="text"
                  value={color}
                  onChange={(e) => {
                    setColor(e.target.value);
                    markFieldDirty('color', true);
                  }}
                  placeholder={summary.color.mixedHint || 'e.g. Dark Indigo Rinse'}
                  className={INPUT_CLS}
                />
              </div>

              <div>
                {renderFieldLabel(
                  'bulk-edit-fabric',
                  'Fabric / Mill Details',
                  'fabric',
                  summary.fabric.mixedHint,
                )}
                <input
                  id="bulk-edit-fabric"
                  data-testid="bulk-edit-fabric"
                  type="text"
                  value={fabric}
                  onChange={(e) => {
                    const nextFabric = e.target.value;
                    setFabric(nextFabric);
                    markFieldDirty('fabric', true);
                    if (/FA[\s-]*\d+/i.test(nextFabric)) {
                      setFaCode(extractFaCode(nextFabric));
                      markFieldDirty('faCode', true);
                    }
                  }}
                  placeholder={summary.fabric.mixedHint || 'Mill / fabric info'}
                  className={INPUT_CLS}
                />
              </div>

              <div>
                {renderFieldLabel(
                  'bulk-edit-fa',
                  'FA Code',
                  'faCode',
                  summary.faCode.mixedHint,
                )}
                <input
                  id="bulk-edit-fa"
                  data-testid="bulk-edit-fa"
                  type="text"
                  value={faCode}
                  onChange={(e) => {
                    setFaCode(e.target.value);
                    markFieldDirty('faCode', true);
                  }}
                  placeholder={summary.faCode.mixedHint || 'e.g. FA408486'}
                  className={`${INPUT_CLS} font-mono`}
                />
              </div>

              <div>
                {renderFieldLabel(
                  'bulk-edit-awb',
                  selectedItems.every((i) => isGeneralNoAwbSample(i.brand, i.category, i.sampleType))
                    ? 'AWB Number (Not required)'
                    : 'AWB Number',
                  'awbNumber',
                  summary.awbNumber.mixedHint,
                )}
                <input
                  id="bulk-edit-awb"
                  data-testid="bulk-edit-awb"
                  type="text"
                  value={awbNumber}
                  onChange={(e) => {
                    setAwbNumber(e.target.value);
                    markFieldDirty('awbNumber', true);
                  }}
                  placeholder={summary.awbNumber.mixedHint || 'DHL AWB #'}
                  className={`${INPUT_CLS} font-mono`}
                />
              </div>

              <div>
                {renderFieldLabel('bulk-edit-brand', 'Move Section (Brand / Category)', 'section')}
                <div className="grid grid-cols-2 gap-2">
                  <select
                    id="bulk-edit-brand"
                    data-testid="bulk-edit-brand"
                    value={brand}
                    onChange={(e) => {
                      const nextBrand = e.target.value as BrandId;
                      setBrand(nextBrand);
                      const validCats = BRANDS[nextBrand].categories;
                      if (!validCats.some((c) => c.id === category)) {
                        setCategory(validCats[0].id);
                      }
                      markFieldDirty('section', true);
                    }}
                    className={INPUT_CLS}
                  >
                    {BRAND_ORDER.map((bId) => (
                      <option key={bId} value={bId}>
                        {BRANDS[bId].name}
                      </option>
                    ))}
                  </select>
                  <select
                    id="bulk-edit-category"
                    data-testid="bulk-edit-category"
                    aria-label="Category for selected samples"
                    value={category}
                    onChange={(e) => {
                      setCategory(e.target.value as CategoryId);
                      markFieldDirty('section', true);
                    }}
                    className={INPUT_CLS}
                  >
                    {BRANDS[brand].categories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          </div>
            </>
          )}
        </form>

        <div className="px-5 py-3.5 border-t border-slate-900/8 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={activeTab === 'stage_dates' ? resetStageForm : resetFormFromSummary}
            data-testid="bulk-edit-reset-btn"
            className="liquid-btn inline-flex items-center gap-1.5 px-3 py-2 rounded-full text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-900/5 dark:hover:bg-white/10 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reset Changes</span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="liquid-btn px-4 py-2 rounded-full text-xs font-semibold border border-slate-900/10 dark:border-white/15 bg-white/75 dark:bg-white/10 text-slate-700 dark:text-slate-100 hover:bg-white dark:hover:bg-white/15 cursor-pointer"
            >
              Close
            </button>
            {activeTab === 'stage_dates' ? (
              <>
                <button
                  type="button"
                  disabled={selectedStageIds.size === 0}
                  onClick={() => handleStageSubmit(true)}
                  data-testid="bulk-stage-apply-stay-btn"
                  className="liquid-btn inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold border border-emerald-600/30 dark:border-emerald-400/30 bg-emerald-50/85 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100/90 dark:hover:bg-emerald-500/25 disabled:opacity-45 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Apply &amp; Update Another</span>
                </button>
                <button
                  type="button"
                  disabled={selectedStageIds.size === 0}
                  onClick={() => handleStageSubmit(false)}
                  data-testid="bulk-stage-save-btn"
                  className="liquid-btn px-5 py-2 rounded-full text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-500 shadow-sm disabled:opacity-45 cursor-pointer"
                >
                  Apply to {selectedItems.length} PC9{selectedItems.length === 1 ? '' : 's'} &amp; Done
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  disabled={enabledFields.size === 0}
                  onClick={() => handleSubmit(true)}
                  data-testid="bulk-edit-apply-stay-btn"
                  className="liquid-btn inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold border border-emerald-600/30 dark:border-emerald-400/30 bg-emerald-50/85 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100/90 dark:hover:bg-emerald-500/25 disabled:opacity-45 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Apply &amp; Re-Edit</span>
                </button>
                <button
                  type="button"
                  disabled={enabledFields.size === 0}
                  onClick={() => handleSubmit(false)}
                  data-testid="bulk-edit-save-btn"
                  className="liquid-btn px-5 py-2 rounded-full text-xs font-semibold bg-slate-900/90 dark:bg-white/95 text-white dark:text-slate-950 hover:bg-slate-900 dark:hover:bg-white shadow-sm disabled:opacity-45 cursor-pointer"
                >
                  Apply {enabledFields.size > 0 ? `${enabledFields.size} Change${enabledFields.size === 1 ? '' : 's'}` : 'Changes'} &amp; Done
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
