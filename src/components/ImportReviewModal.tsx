import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type { BrandId, CategoryId, SampleItem } from '../types/sampling';
import {
  applyCopyTypeToSampleType,
  BRANDS,
  BRAND_ORDER,
  buildSampleIdentityKey,
  DEFAULT_SEASON_PRESETS,
  extractFaCode,
  getGllLfCopyLabel,
  isDuplicateSample,
  isGllOrLfSampleType,
  isMsSampleType,
  normalizeSeasonLabel,
  parseQtyValue,
  type GllLfCopyType,
  type ReviewDraftItem,
} from '../utils/samplingDomain';
import type { ParsedWorkbookForReview } from '../utils/excelService';

interface ImportReviewModalProps {
  reviewData: ParsedWorkbookForReview | null;
  existingItems: SampleItem[];
  currentUser: string;
  onCancel: () => void;
  onConfirmImport: (drafts: ReviewDraftItem[], fileName: string) => void;
}

const CELL_INPUT =
  'w-full rounded-lg border border-slate-900/12 dark:border-white/15 bg-white/85 dark:bg-slate-900/70 px-2 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:bg-white dark:focus:bg-slate-900';

export function ImportReviewModal({
  reviewData,
  existingItems,
  currentUser,
  onCancel,
  onConfirmImport,
}: ImportReviewModalProps) {
  const [drafts, setDrafts] = useState<ReviewDraftItem[]>([]);
  const [sheetFilter, setSheetFilter] = useState<string>('all');
  const [bulkBrand, setBulkBrand] = useState<BrandId>('levis');
  const [bulkCategory, setBulkCategory] = useState<CategoryId>('general');
  const [bulkDeadline, setBulkDeadline] = useState('');
  const [bulkMerch, setBulkMerch] = useState('');
  const [bulkSeason, setBulkSeason] = useState('');
  const [bulkCopyType, setBulkCopyType] = useState<GllLfCopyType>('gd_pd_copy');

  useEffect(() => {
    if (reviewData) {
      setDrafts(reviewData.drafts);
      setSheetFilter('all');
      const first = reviewData.drafts[0];
      if (first) {
        setBulkBrand(first.brand);
        setBulkCategory(first.category);
      } else {
        setBulkBrand('levis');
        setBulkCategory('general');
      }
      setBulkDeadline(reviewData.detectedDate || '');
      setBulkMerch(reviewData.detectedMerchandiser || currentUser || '');
      setBulkSeason(reviewData.detectedSeason || first?.season || '');
      setBulkCopyType(
        reviewData.detectedCopyType && reviewData.detectedCopyType !== 'standard'
          ? reviewData.detectedCopyType
          : 'gd_pd_copy',
      );
    } else {
      setDrafts([]);
      setBulkSeason('');
      setBulkCopyType('gd_pd_copy');
    }
  }, [reviewData, currentUser]);

  const duplicateMap = useMemo(() => {
    const map = new Map<string, boolean>();
    const seenKeys = new Set<string>();
    for (const draft of drafts) {
      const normalizedPc9 = draft.pc9.trim().toLowerCase();
      const key = buildSampleIdentityKey(
        draft.brand,
        draft.category,
        draft.pc9,
        draft.sampleType,
      );
      const existsInTracker = isDuplicateSample(
        draft.brand,
        draft.category,
        draft.pc9,
        existingItems,
        draft.sampleType,
      );
      const existsEarlierInBatch = Boolean(normalizedPc9) && seenKeys.has(key);
      map.set(draft.draftId, existsInTracker || existsEarlierInBatch);
      if (normalizedPc9 && draft.selected) {
        seenKeys.add(key);
      }
    }
    return map;
  }, [drafts, existingItems]);

  const visibleDrafts = useMemo(() => {
    if (sheetFilter === 'all') return drafts;
    return drafts.filter((d) => d.sheetName === sheetFilter);
  }, [drafts, sheetFilter]);

  if (!reviewData) return null;

  const selectedValidDrafts = drafts.filter(
    (d) => d.selected && d.pc9.trim().length > 0,
  );
  const selectedMissingPc9Count = drafts.filter(
    (d) => d.selected && d.pc9.trim().length === 0,
  ).length;
  const duplicateCount = drafts.filter((d) => duplicateMap.get(d.draftId)).length;
  const allVisibleSelected =
    visibleDrafts.length > 0 && visibleDrafts.every((d) => d.selected);

  const updateDraft = (draftId: string, patch: Partial<ReviewDraftItem>) => {
    setDrafts((prev) =>
      prev.map((row) => {
        if (row.draftId !== draftId) return row;
        const next: ReviewDraftItem = { ...row, ...patch };
        if (patch.brand && patch.brand !== row.brand) {
          const validCats = BRANDS[patch.brand].categories;
          if (!validCats.some((c) => c.id === next.category)) {
            next.category = validCats[0].id;
          }
        }
        return next;
      }),
    );
  };

  const handleRemoveRow = (draftId: string) => {
    setDrafts((prev) => prev.filter((row) => row.draftId !== draftId));
  };

  const handleAddBlankRow = () => {
    const newRow: ReviewDraftItem = {
      draftId: `manual_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      sourceRowNumber: drafts.length + 1,
      sheetName: sheetFilter === 'all' ? reviewData.parsedSheets[0] || 'Manual' : sheetFilter,
      selected: true,
      isDuplicate: false,
      brand: bulkBrand,
      category: bulkCategory,
      pc5: '',
      pc9: '',
      gender: 'Men',
      color: '',
      fabric: '',
      faCode: '',
      sampleType: 'Development Sample',
      season: normalizeSeasonLabel(bulkSeason),
      size: '32X32',
      qty: 1,
      deadline: bulkDeadline || 'TBD',
      merchandiser: bulkMerch || currentUser || 'Team',
      awbNumber: '',
    };
    setDrafts((prev) => [...prev, newRow]);
  };

  const handleToggleSelectAllVisible = () => {
    const visibleIds = new Set(visibleDrafts.map((d) => d.draftId));
    const nextVal = !allVisibleSelected;
    setDrafts((prev) =>
      prev.map((d) => (visibleIds.has(d.draftId) ? { ...d, selected: nextVal } : d)),
    );
  };

  const handleSelectNonDuplicates = () => {
    setDrafts((prev) =>
      prev.map((d) => ({
        ...d,
        selected: !duplicateMap.get(d.draftId),
      })),
    );
  };

  const handleBulkBrandChange = (nextBrand: BrandId) => {
    setBulkBrand(nextBrand);
    const valid = BRANDS[nextBrand].categories;
    if (!valid.some((c) => c.id === bulkCategory)) {
      setBulkCategory(valid[0].id);
    }
  };

  const handleApplyBulkBrandCategory = () => {
    setDrafts((prev) =>
      prev.map((row) =>
        row.selected
          ? { ...row, brand: bulkBrand, category: bulkCategory }
          : row,
      ),
    );
  };

  const handleApplyBulkDetails = () => {
    const trimmedDeadline = bulkDeadline.trim();
    const trimmedMerch = bulkMerch.trim();
    const cleanSeason = normalizeSeasonLabel(bulkSeason);
    if (!trimmedDeadline && !trimmedMerch && !cleanSeason) return;
    setDrafts((prev) =>
      prev.map((row) =>
        row.selected
          ? {
              ...row,
              deadline: trimmedDeadline || row.deadline,
              merchandiser: trimmedMerch || row.merchandiser,
              season: cleanSeason || row.season,
            }
          : row,
      ),
    );
  };

  const handleApplySeasonChoice = (rawSeason: string) => {
    const cleanSeason = normalizeSeasonLabel(rawSeason);
    setBulkSeason(cleanSeason);
    if (!cleanSeason) return;
    setDrafts((prev) =>
      prev.map((row) =>
        row.selected ? { ...row, season: cleanSeason } : row,
      ),
    );
  };

  const hasLevisGllOrLfRows = drafts.some(
    (d) =>
      d.brand === 'levis' &&
      d.category === 'gll_lf_ms' &&
      isGllOrLfSampleType(d.sampleType),
  );

  const handleApplyCopyType = (nextCopy: GllLfCopyType) => {
    setBulkCopyType(nextCopy);
    setDrafts((prev) =>
      prev.map((row) => {
        if (!row.selected || row.brand !== 'levis' || row.category !== 'gll_lf_ms') {
          return row;
        }
        if (isMsSampleType(row.sampleType)) {
          return {
            ...row,
            sampleType: applyCopyTypeToSampleType(row.sampleType, 'cluster_copy'),
          };
        }
        if (isGllOrLfSampleType(row.sampleType)) {
          return {
            ...row,
            sampleType: applyCopyTypeToSampleType(row.sampleType, nextCopy),
          };
        }
        return row;
      }),
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-review-title"
      data-testid="import-review-modal"
      className="fixed inset-0 z-50 bg-slate-950/55 dark:bg-slate-950/75 flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="liquid-modal rounded-t-3xl sm:rounded-3xl w-full max-w-full sm:max-w-[97vw] 2xl:max-w-[1560px] max-h-[94vh] sm:max-h-[92vh] flex flex-col overflow-hidden pb-[env(safe-area-inset-bottom)]">
        <div className="px-5 py-4 border-b border-slate-900/8 dark:border-white/10 flex items-start justify-between gap-4 shrink-0">
          <div className="flex items-start gap-3 min-w-0">
            <span className="p-2 rounded-2xl bg-slate-900/5 dark:bg-white/10 text-slate-700 dark:text-slate-200 shrink-0">
              <FileSpreadsheet className="w-5 h-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2
                id="import-review-title"
                className="text-base font-bold text-slate-900 dark:text-slate-50 tracking-tight"
              >
                Review &amp; Adjust Template Data Before Adding
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 truncate">
                File: <strong className="font-semibold text-slate-800 dark:text-slate-200">{reviewData.fileName}</strong>
                {' · '}
                {drafts.length} rows extracted
                {reviewData.parsedSheets.length > 1
                  ? ` across ${reviewData.parsedSheets.length} sheets`
                  : ''}
                {duplicateCount > 0 ? ` · ${duplicateCount} duplicate` : ''}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onCancel}
            aria-label="Close import review dialog"
            className="liquid-btn p-1.5 rounded-full text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-900/5 dark:hover:bg-white/10 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="px-5 py-3 border-b border-slate-900/8 dark:border-white/10 bg-white/40 dark:bg-white/[0.03] space-y-2.5 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-slate-900/10 dark:border-white/12 bg-white/65 dark:bg-white/[0.04] px-3.5 py-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                Sampling Season
              </span>
              <span
                data-testid="import-season-prompt-status"
                className="text-[11px] font-medium text-slate-600 dark:text-slate-400"
              >
                {reviewData.detectedSeason
                  ? `Detected ${reviewData.detectedSeason} from requisition file (adjust if needed)`
                  : 'Which sampling season is this upload?'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={
                  DEFAULT_SEASON_PRESETS.includes(
                    normalizeSeasonLabel(bulkSeason) as (typeof DEFAULT_SEASON_PRESETS)[number],
                  )
                    ? normalizeSeasonLabel(bulkSeason)
                    : ''
                }
                onChange={(e) => handleApplySeasonChoice(e.target.value)}
                data-testid="import-season-select"
                aria-label="Select sampling season for this upload"
                className="rounded-full border border-slate-900/12 dark:border-white/15 bg-white/85 dark:bg-slate-900/70 px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer"
              >
                <option value="">Choose preset (H126–H227)...</option>
                {DEFAULT_SEASON_PRESETS.map((season) => (
                  <option key={season} value={season}>
                    {season}
                  </option>
                ))}
              </select>

              <input
                type="text"
                list="import-season-presets"
                value={bulkSeason}
                onChange={(e) => setBulkSeason(e.target.value)}
                placeholder="Or custom season (e.g. H127)"
                data-testid="import-season-input"
                aria-label="Custom sampling season for this upload"
                className="w-40 rounded-full border border-slate-900/12 dark:border-white/15 bg-white/85 dark:bg-slate-900/70 px-3 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
              />
              <datalist id="import-season-presets">
                {DEFAULT_SEASON_PRESETS.map((season) => (
                  <option key={season} value={season} />
                ))}
              </datalist>

              <button
                type="button"
                onClick={() => handleApplySeasonChoice(bulkSeason)}
                data-testid="apply-import-season-btn"
                className="liquid-btn px-3 py-1.5 rounded-full text-xs font-semibold border border-slate-900/12 dark:border-white/15 bg-slate-900/90 dark:bg-white/95 text-white dark:text-slate-950 hover:bg-slate-900 dark:hover:bg-white cursor-pointer"
              >
                Apply Season
              </button>
            </div>
          </div>

          {hasLevisGllOrLfRows && (
            <div
              data-testid="import-copy-type-banner"
              className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-slate-900/10 dark:border-white/12 bg-white/65 dark:bg-white/[0.04] px-3.5 py-2.5"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  GLL / LF Copy Type
                </span>
                <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  {reviewData.detectedCopyType && reviewData.detectedCopyType !== 'standard'
                    ? `Detected ${getGllLfCopyLabel(reviewData.detectedCopyType)} from requisition (MS stays Cluster Copy)`
                    : 'Is this upload GD PD Copy or Cluster Copy? (Both stay separate; MS stays Cluster Copy)'}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="apply-import-copy-gd-pd"
                  onClick={() => handleApplyCopyType('gd_pd_copy')}
                  className={`liquid-btn px-3 py-1.5 rounded-full text-xs font-semibold border cursor-pointer transition-colors ${
                    bulkCopyType === 'gd_pd_copy'
                      ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-950 dark:border-white'
                      : 'border-slate-900/12 dark:border-white/15 bg-white/85 dark:bg-white/10 text-slate-800 dark:text-slate-100 hover:bg-white'
                  }`}
                >
                  Apply GD PD Copy
                </button>
                <button
                  type="button"
                  data-testid="apply-import-copy-cluster"
                  onClick={() => handleApplyCopyType('cluster_copy')}
                  className={`liquid-btn px-3 py-1.5 rounded-full text-xs font-semibold border cursor-pointer transition-colors ${
                    bulkCopyType === 'cluster_copy'
                      ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-950 dark:border-white'
                      : 'border-slate-900/12 dark:border-white/15 bg-white/85 dark:bg-white/10 text-slate-800 dark:text-slate-100 hover:bg-white'
                  }`}
                >
                  Apply Cluster Copy
                </button>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <label className="liquid-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-slate-900/10 dark:border-white/15 bg-white/80 dark:bg-white/10 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={allVisibleSelected}
                onChange={handleToggleSelectAllVisible}
                aria-label="Select all extracted rows"
                className="w-3.5 h-3.5 rounded accent-slate-900 dark:accent-white cursor-pointer"
              />
              <span>All ({visibleDrafts.length})</span>
            </label>

            {duplicateCount > 0 && (
              <button
                type="button"
                onClick={handleSelectNonDuplicates}
                className="liquid-btn px-3 py-1.5 rounded-full text-xs font-semibold border border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300 hover:bg-amber-500/15 cursor-pointer"
              >
                Skip Duplicates ({duplicateCount})
              </button>
            )}

            {reviewData.parsedSheets.length > 1 && (
              <select
                value={sheetFilter}
                onChange={(e) => setSheetFilter(e.target.value)}
                aria-label="Filter by worksheet"
                className="rounded-full border border-slate-900/12 dark:border-white/15 bg-white/85 dark:bg-slate-900/70 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <option value="all">All Sheets ({reviewData.parsedSheets.length})</option>
                {reviewData.parsedSheets.map((sheet) => (
                  <option key={sheet} value={sheet}>
                    Sheet: {sheet}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={handleAddBlankRow}
              className="liquid-btn inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold border border-slate-900/10 dark:border-white/15 bg-white/80 dark:bg-white/10 text-slate-700 dark:text-slate-100 hover:bg-white dark:hover:bg-white/15 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Add Row</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={bulkBrand}
              onChange={(e) => handleBulkBrandChange(e.target.value as BrandId)}
              aria-label="Bulk brand for selected rows"
              className="rounded-full border border-slate-900/12 dark:border-white/15 bg-white/85 dark:bg-slate-900/70 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              {BRAND_ORDER.map((id) => (
                <option key={id} value={id}>
                  {BRANDS[id].name}
                </option>
              ))}
            </select>
            <select
              value={bulkCategory}
              onChange={(e) => setBulkCategory(e.target.value as CategoryId)}
              aria-label="Bulk category for selected rows"
              className="rounded-full border border-slate-900/12 dark:border-white/15 bg-white/85 dark:bg-slate-900/70 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              {BRANDS[bulkBrand].categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleApplyBulkBrandCategory}
              className="liquid-btn px-3 py-1.5 rounded-full text-xs font-semibold border border-slate-900/12 dark:border-white/15 bg-white/85 dark:bg-white/10 text-slate-800 dark:text-slate-100 hover:bg-white dark:hover:bg-white/15 cursor-pointer"
            >
              Apply Section
            </button>

            <input
              type="text"
              value={bulkDeadline}
              onChange={(e) => setBulkDeadline(e.target.value)}
              placeholder="Deadline"
              aria-label="Bulk deadline for selected rows"
              className="w-24 rounded-full border border-slate-900/12 dark:border-white/15 bg-white/85 dark:bg-slate-900/70 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
            />
            <input
              type="text"
              value={bulkMerch}
              onChange={(e) => setBulkMerch(e.target.value)}
              placeholder="Merchandiser"
              aria-label="Bulk merchandiser for selected rows"
              className="w-28 rounded-full border border-slate-900/12 dark:border-white/15 bg-white/85 dark:bg-slate-900/70 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
            />
            <button
              type="button"
              onClick={handleApplyBulkDetails}
              className="liquid-btn px-3 py-1.5 rounded-full text-xs font-semibold border border-slate-900/12 dark:border-white/15 bg-white/85 dark:bg-white/10 text-slate-800 dark:text-slate-100 hover:bg-white dark:hover:bg-white/15 cursor-pointer"
            >
              Apply Info
            </button>
          </div>
          </div>
        </div>

        <div className="flex-1 overflow-auto p-3 sm:p-4">
          {visibleDrafts.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
              No rows remaining. Click <strong>Add Row</strong> to create one manually or cancel.
            </div>
          ) : (
            <>
              <div className="md:hidden space-y-3">
                {visibleDrafts.map((row) => {
                  const isDup = Boolean(duplicateMap.get(row.draftId));
                  const missingPc9 = row.pc9.trim().length === 0;
                  const categories = BRANDS[row.brand].categories;
                  return (
                    <div
                      key={row.draftId}
                      className={`liquid-tile rounded-2xl p-3.5 space-y-2.5 ${
                        !row.selected
                          ? 'opacity-55'
                          : isDup
                            ? 'border-amber-500/40 bg-amber-500/[0.07]'
                            : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-900/8 dark:border-white/10">
                        <label className="inline-flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={row.selected}
                            onChange={(e) =>
                              updateDraft(row.draftId, { selected: e.target.checked })
                            }
                            aria-label={`Include row ${row.sourceRowNumber} (mobile)`}
                            className="w-4 h-4 rounded accent-slate-900 dark:accent-white"
                          />
                          <span className="font-mono text-xs font-bold text-slate-800 dark:text-slate-100">
                            Row #{row.sourceRowNumber}
                          </span>
                          {missingPc9 ? (
                            <span className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                              Need PC9
                            </span>
                          ) : isDup ? (
                            <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                              Duplicate
                            </span>
                          ) : (
                            <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                              Ready
                            </span>
                          )}
                        </label>
                        <button
                          type="button"
                          onClick={() => handleRemoveRow(row.draftId)}
                          aria-label={`Remove row ${row.sourceRowNumber} (mobile)`}
                          className="p-2 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <span className="block text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400 mb-0.5">
                            Brand
                          </span>
                          <select
                            value={row.brand}
                            onChange={(e) =>
                              updateDraft(row.draftId, { brand: e.target.value as BrandId })
                            }
                            className={`${CELL_INPUT} py-2 text-sm`}
                          >
                            {BRAND_ORDER.map((brandId) => (
                              <option key={brandId} value={brandId}>
                                {BRANDS[brandId].name}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <span className="block text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400 mb-0.5">
                            Category
                          </span>
                          <select
                            value={row.category}
                            onChange={(e) =>
                              updateDraft(row.draftId, { category: e.target.value as CategoryId })
                            }
                            className={`${CELL_INPUT} py-2 text-sm`}
                          >
                            {categories.map((cat) => (
                              <option key={cat.id} value={cat.id}>
                                {cat.name}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <span className="block text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400 mb-0.5">
                            PC5
                          </span>
                          <input
                            type="text"
                            value={row.pc5}
                            onChange={(e) => updateDraft(row.draftId, { pc5: e.target.value })}
                            className={`${CELL_INPUT} py-2 text-sm font-mono`}
                          />
                        </div>
                        <div>
                          <span className="block text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400 mb-0.5">
                            PC9 *
                          </span>
                          <input
                            type="text"
                            value={row.pc9}
                            onChange={(e) => updateDraft(row.draftId, { pc9: e.target.value })}
                            className={`${CELL_INPUT} py-2 text-sm font-mono ${
                              missingPc9 ? 'border-rose-500 ring-1 ring-rose-500/30' : ''
                            }`}
                          />
                        </div>
                        <div className="col-span-2">
                          <span className="block text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400 mb-0.5">
                            Color / Finish
                          </span>
                          <input
                            type="text"
                            value={row.color}
                            onChange={(e) => updateDraft(row.draftId, { color: e.target.value })}
                            className={`${CELL_INPUT} py-2 text-sm`}
                          />
                        </div>
                        <div>
                          <span className="block text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400 mb-0.5">
                            Fabric / Mill
                          </span>
                          <input
                            type="text"
                            value={row.fabric}
                            onChange={(e) => updateDraft(row.draftId, { fabric: e.target.value })}
                            className={`${CELL_INPUT} py-2 text-sm`}
                          />
                        </div>
                        <div>
                          <span className="block text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400 mb-0.5">
                            FA Code
                          </span>
                          <input
                            type="text"
                            value={row.faCode}
                            onChange={(e) => updateDraft(row.draftId, { faCode: e.target.value })}
                            className={`${CELL_INPUT} py-2 text-sm font-mono`}
                          />
                        </div>
                        <div>
                          <span className="block text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400 mb-0.5">
                            Sample Type
                          </span>
                          <input
                            type="text"
                            value={row.sampleType}
                            onChange={(e) =>
                              updateDraft(row.draftId, { sampleType: e.target.value })
                            }
                            className={`${CELL_INPUT} py-2 text-sm`}
                          />
                        </div>
                        <div>
                          <span className="block text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400 mb-0.5">
                            Season
                          </span>
                          <input
                            type="text"
                            list="import-season-presets"
                            value={row.season}
                            onChange={(e) =>
                              updateDraft(row.draftId, { season: e.target.value })
                            }
                            placeholder="H127"
                            className={`${CELL_INPUT} py-2 text-sm font-mono`}
                          />
                        </div>
                        <div>
                          <span className="block text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400 mb-0.5">
                            Deadline
                          </span>
                          <input
                            type="text"
                            value={row.deadline}
                            onChange={(e) => updateDraft(row.draftId, { deadline: e.target.value })}
                            className={`${CELL_INPUT} py-2 text-sm`}
                          />
                        </div>
                        <div>
                          <span className="block text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400 mb-0.5">
                            Size &amp; Gender
                          </span>
                          <input
                            type="text"
                            value={row.size}
                            onChange={(e) => updateDraft(row.draftId, { size: e.target.value })}
                            className={`${CELL_INPUT} py-2 text-sm font-mono`}
                          />
                        </div>
                        <div>
                          <span className="block text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400 mb-0.5">
                            Qty
                          </span>
                          <input
                            type="number"
                            min={1}
                            value={row.qty}
                            onChange={(e) =>
                              updateDraft(row.draftId, { qty: parseQtyValue(e.target.value) })
                            }
                            className={`${CELL_INPUT} py-2 text-sm font-mono`}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="hidden md:block">
                <table className="w-full min-w-[1560px] border-separate border-spacing-y-2 text-left">
              <thead>
                <tr className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  <th className="px-2 py-1 min-w-[74px]">Use</th>
                  <th className="px-1.5 py-1 min-w-[104px]">Brand</th>
                  <th className="px-1.5 py-1 min-w-[186px]">Category</th>
                  <th className="px-1.5 py-1 min-w-[90px]">PC5</th>
                  <th className="px-1.5 py-1 min-w-[126px]">PC9 *</th>
                  <th className="px-1.5 py-1 min-w-[152px]">Color / Finish</th>
                  <th className="px-1.5 py-1 min-w-[168px]">Fabric / Mill</th>
                  <th className="px-1.5 py-1 min-w-[108px]">FA Code</th>
                  <th className="px-1.5 py-1 min-w-[136px]">Sample Type</th>
                  <th className="px-1.5 py-1 min-w-[84px]">Season</th>
                  <th className="px-1.5 py-1 min-w-[82px]">Gender</th>
                  <th className="px-1.5 py-1 min-w-[88px]">Size</th>
                  <th className="px-1.5 py-1 min-w-[66px]">Qty</th>
                  <th className="px-1.5 py-1 min-w-[106px]">Deadline</th>
                  <th className="px-1.5 py-1 min-w-[104px]">Merch</th>
                  <th className="px-2 py-1 min-w-[52px] text-center">Del</th>
                </tr>
              </thead>
              <tbody>
                {visibleDrafts.map((row) => {
                  const isDup = Boolean(duplicateMap.get(row.draftId));
                  const missingPc9 = row.pc9.trim().length === 0;
                  const categories = BRANDS[row.brand].categories;
                  return (
                    <tr
                      key={row.draftId}
                      data-testid={`review-row-${row.sourceRowNumber}`}
                      className={`rounded-2xl transition-colors ${
                        !row.selected
                          ? 'opacity-55 bg-slate-900/[0.02] dark:bg-white/[0.02]'
                          : isDup
                            ? 'bg-amber-500/[0.08] dark:bg-amber-400/[0.08]'
                            : 'bg-white/65 dark:bg-white/[0.05]'
                      }`}
                    >
                      <td className="px-2 py-2 rounded-l-xl align-middle">
                        <div className="flex flex-col items-start gap-1">
                          <label className="inline-flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={row.selected}
                              onChange={(e) =>
                                updateDraft(row.draftId, { selected: e.target.checked })
                              }
                              aria-label={`Include row ${row.sourceRowNumber}`}
                              className="w-3.5 h-3.5 rounded accent-slate-900 dark:accent-white cursor-pointer"
                            />
                            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                              #{row.sourceRowNumber}
                            </span>
                          </label>
                          {missingPc9 ? (
                            <span className="text-[10px] font-semibold text-rose-600 dark:text-rose-400">
                              Need PC9
                            </span>
                          ) : isDup ? (
                            <span className="text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                              Duplicate
                            </span>
                          ) : (
                            <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                              Ready
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-1.5 py-2 align-middle">
                        <select
                          value={row.brand}
                          onChange={(e) =>
                            updateDraft(row.draftId, { brand: e.target.value as BrandId })
                          }
                          aria-label={`Brand for row ${row.sourceRowNumber}`}
                          className={CELL_INPUT}
                        >
                          {BRAND_ORDER.map((brandId) => (
                            <option key={brandId} value={brandId}>
                              {BRANDS[brandId].name}
                            </option>
                          ))}
                        </select>
                      </td>

                      <td className="px-1.5 py-2 align-middle">
                        <select
                          value={row.category}
                          onChange={(e) =>
                            updateDraft(row.draftId, {
                              category: e.target.value as CategoryId,
                            })
                          }
                          aria-label={`Category for row ${row.sourceRowNumber}`}
                          className={CELL_INPUT}
                        >
                          {categories.map((cat) => (
                            <option key={cat.id} value={cat.id}>
                              {cat.name}
                            </option>
                          ))}
                        </select>
                      </td>

                      <td className="px-1.5 py-2 align-middle">
                        <input
                          type="text"
                          value={row.pc5}
                          onChange={(e) =>
                            updateDraft(row.draftId, { pc5: e.target.value })
                          }
                          aria-label={`PC5 for row ${row.sourceRowNumber}`}
                          className={`${CELL_INPUT} font-mono`}
                        />
                      </td>

                      <td className="px-1.5 py-2 align-middle">
                        <input
                          type="text"
                          value={row.pc9}
                          onChange={(e) =>
                            updateDraft(row.draftId, { pc9: e.target.value })
                          }
                          aria-label={`PC9 for row ${row.sourceRowNumber}`}
                          className={`${CELL_INPUT} font-mono ${
                            missingPc9 ? 'border-rose-500 ring-1 ring-rose-500/30' : ''
                          }`}
                        />
                      </td>

                      <td className="px-1.5 py-2 align-middle">
                        <input
                          type="text"
                          value={row.color}
                          onChange={(e) =>
                            updateDraft(row.draftId, { color: e.target.value })
                          }
                          aria-label={`Color for row ${row.sourceRowNumber}`}
                          className={CELL_INPUT}
                        />
                      </td>

                      <td className="px-1.5 py-2 align-middle">
                        <input
                          type="text"
                          value={row.fabric}
                          onChange={(e) => {
                            const nextFabric = e.target.value;
                            const autoFa = extractFaCode(nextFabric);
                            const faMatch = /FA[\s-]*\d+/i.test(nextFabric);
                            updateDraft(row.draftId, {
                              fabric: nextFabric,
                              ...(faMatch ? { faCode: autoFa } : {}),
                            });
                          }}
                          aria-label={`Fabric for row ${row.sourceRowNumber}`}
                          className={CELL_INPUT}
                        />
                      </td>

                      <td className="px-1.5 py-2 align-middle">
                        <input
                          type="text"
                          value={row.faCode}
                          onChange={(e) =>
                            updateDraft(row.draftId, { faCode: e.target.value })
                          }
                          aria-label={`FA code for row ${row.sourceRowNumber}`}
                          className={`${CELL_INPUT} font-mono`}
                        />
                      </td>

                      <td className="px-1.5 py-2 align-middle">
                        <input
                          type="text"
                          value={row.sampleType}
                          onChange={(e) =>
                            updateDraft(row.draftId, { sampleType: e.target.value })
                          }
                          aria-label={`Sample type for row ${row.sourceRowNumber}`}
                          className={CELL_INPUT}
                        />
                      </td>

                      <td className="px-1.5 py-2 align-middle">
                        <input
                          type="text"
                          list="import-season-presets"
                          value={row.season}
                          onChange={(e) =>
                            updateDraft(row.draftId, { season: e.target.value })
                          }
                          placeholder="H127"
                          aria-label={`Season for row ${row.sourceRowNumber}`}
                          className={`${CELL_INPUT} font-mono`}
                        />
                      </td>

                      <td className="px-1.5 py-2 align-middle">
                        <input
                          type="text"
                          value={row.gender}
                          onChange={(e) =>
                            updateDraft(row.draftId, { gender: e.target.value })
                          }
                          aria-label={`Gender for row ${row.sourceRowNumber}`}
                          className={CELL_INPUT}
                        />
                      </td>

                      <td className="px-1.5 py-2 align-middle">
                        <input
                          type="text"
                          value={row.size}
                          onChange={(e) =>
                            updateDraft(row.draftId, { size: e.target.value })
                          }
                          aria-label={`Size for row ${row.sourceRowNumber}`}
                          className={`${CELL_INPUT} font-mono`}
                        />
                      </td>

                      <td className="px-1.5 py-2 align-middle">
                        <input
                          type="number"
                          min={1}
                          value={row.qty}
                          onChange={(e) =>
                            updateDraft(row.draftId, {
                              qty: parseQtyValue(e.target.value),
                            })
                          }
                          aria-label={`Quantity for row ${row.sourceRowNumber}`}
                          className={`${CELL_INPUT} font-mono`}
                        />
                      </td>

                      <td className="px-1.5 py-2 align-middle">
                        <input
                          type="text"
                          value={row.deadline}
                          onChange={(e) =>
                            updateDraft(row.draftId, { deadline: e.target.value })
                          }
                          aria-label={`Deadline for row ${row.sourceRowNumber}`}
                          className={CELL_INPUT}
                        />
                      </td>

                      <td className="px-1.5 py-2 align-middle">
                        <input
                          type="text"
                          value={row.merchandiser}
                          onChange={(e) =>
                            updateDraft(row.draftId, { merchandiser: e.target.value })
                          }
                          aria-label={`Merchandiser for row ${row.sourceRowNumber}`}
                          className={CELL_INPUT}
                        />
                      </td>

                      <td className="px-2 py-2 rounded-r-xl align-middle text-center">
                        <button
                          type="button"
                          onClick={() => handleRemoveRow(row.draftId)}
                          aria-label={`Remove row ${row.sourceRowNumber}`}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
              </div>
            </>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-900/8 dark:border-white/10 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
              {selectedValidDrafts.length} sample{selectedValidDrafts.length === 1 ? '' : 's'} ready to add
            </span>
            {selectedMissingPc9Count > 0 && (
              <span className="inline-flex items-center gap-1 font-medium text-rose-600 dark:text-rose-400">
                <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                {selectedMissingPc9Count} selected row{selectedMissingPc9Count === 1 ? '' : 's'} missing PC9
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onCancel}
              className="liquid-btn px-4 py-2 rounded-full text-xs font-semibold border border-slate-900/10 dark:border-white/15 bg-white/75 dark:bg-white/10 text-slate-700 dark:text-slate-100 hover:bg-white dark:hover:bg-white/15 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={selectedValidDrafts.length === 0}
              onClick={() => onConfirmImport(drafts, reviewData.fileName)}
              data-testid="confirm-import-btn"
              className="liquid-btn px-5 py-2 rounded-full text-xs font-semibold bg-slate-900/90 dark:bg-white/95 text-white dark:text-slate-950 hover:bg-slate-900 dark:hover:bg-white shadow-sm disabled:opacity-45 cursor-pointer"
            >
              Confirm &amp; Add {selectedValidDrafts.length} Sample{selectedValidDrafts.length === 1 ? '' : 's'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
