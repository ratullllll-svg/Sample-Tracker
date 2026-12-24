import { useEffect, useMemo, useState } from 'react';
import { Check, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import type { BrandId, CategoryId, SampleItem } from '../types/sampling';
import {
  BRANDS,
  BRAND_ORDER,
  DEFAULT_SEASON_PRESETS,
  extractFaCode,
  isGeneralNoAwbSample,
  resolveSampleSeason,
  type BulkEditSamplePatch,
} from '../utils/samplingDomain';

interface BulkEditModalProps {
  isOpen: boolean;
  selectedItems: SampleItem[];
  onClose: () => void;
  onApply: (patch: BulkEditSamplePatch, keepOpen: boolean) => void;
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

export function BulkEditModal({
  isOpen,
  selectedItems,
  onClose,
  onApply,
}: BulkEditModalProps) {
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
      resetFormFromSummary();
    }
    // Re-sync initial values whenever modal opens or selectedItems set changes cleanly
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, selectedItems]);

  if (!isOpen || selectedItems.length === 0) return null;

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

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSubmit(false);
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
        </form>

        <div className="px-5 py-3.5 border-t border-slate-900/8 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={resetFormFromSummary}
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
          </div>
        </div>
      </div>
    </div>
  );
}
