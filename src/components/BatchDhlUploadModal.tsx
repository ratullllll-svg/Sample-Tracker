import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileUp,
  Loader2,
  Plus,
  Search,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import type { BrandId, CategoryId, SampleItem } from '../types/sampling';
import type { BatchDhlFileError } from '../utils/dhlPdfReader';
import {
  matchBatchDhlEntriesToSamples,
  type BatchDhlAssignmentInput,
  type BatchDhlReviewRow,
} from '../utils/dhlBatchMatcher';
import { BRANDS, hasAwbWorkflow } from '../utils/samplingDomain';

interface BatchDhlUploadModalProps {
  isOpen: boolean;
  items: SampleItem[];
  activeBrand: BrandId;
  activeCategory: CategoryId;
  onClose: () => void;
  onApplyAssignments: (
    assignments: BatchDhlAssignmentInput[],
    fileCount: number,
  ) => void;
}

const INPUT_CLASS =
  'rounded-lg border border-slate-900/12 dark:border-white/15 bg-white/85 dark:bg-slate-900/70 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:bg-white dark:focus:bg-slate-900';

export function BatchDhlUploadModal({
  isOpen,
  items,
  activeBrand,
  activeCategory,
  onClose,
  onApplyAssignments,
}: BatchDhlUploadModalProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [uploadedFileCount, setUploadedFileCount] = useState(0);
  const [rows, setRows] = useState<BatchDhlReviewRow[]>([]);
  const [fileErrors, setFileErrors] = useState<BatchDhlFileError[]>([]);
  const [sampleSearch, setSampleSearch] = useState('');

  useEffect(() => {
    if (!isOpen) {
      setIsDragging(false);
      setIsExtracting(false);
      setUploadedFileCount(0);
      setRows([]);
      setFileErrors([]);
      setSampleSearch('');
    }
  }, [isOpen]);

  const eligibleSamples = useMemo(() => {
    const cleanSearch = sampleSearch.trim().toLowerCase();
    return items
      .filter((s) => hasAwbWorkflow(s.brand, s.category, s.sampleType))
      .filter((s) => {
        if (!cleanSearch) return true;
        return (
          s.pc9.toLowerCase().includes(cleanSearch) ||
          s.pc5.toLowerCase().includes(cleanSearch) ||
          s.color.toLowerCase().includes(cleanSearch) ||
          s.sampleType.toLowerCase().includes(cleanSearch) ||
          s.faCode.toLowerCase().includes(cleanSearch)
        );
      })
      .sort((a, b) => {
        const aCurrent =
          a.brand === activeBrand && a.category === activeCategory ? 0 : 1;
        const bCurrent =
          b.brand === activeBrand && b.category === activeCategory ? 0 : 1;
        if (aCurrent !== bCurrent) return aCurrent - bCurrent;
        return a.pc9.localeCompare(b.pc9);
      });
  }, [items, activeBrand, activeCategory, sampleSearch]);

  const sampleById = useMemo(
    () => new Map(items.map((s) => [s.id, s])),
    [items],
  );

  const currentTabSamples = useMemo(
    () =>
      eligibleSamples.filter(
        (s) => s.brand === activeBrand && s.category === activeCategory,
      ),
    [eligibleSamples, activeBrand, activeCategory],
  );

  const otherTabSamples = useMemo(
    () =>
      eligibleSamples.filter(
        (s) => !(s.brand === activeBrand && s.category === activeCategory),
      ),
    [eligibleSamples, activeBrand, activeCategory],
  );

  if (!isOpen) return null;

  const processPdfFiles = async (fileList: FileList | File[] | null) => {
    const selected = fileList ? Array.from(fileList) : [];
    if (selected.length === 0) return;

    setIsExtracting(true);
    try {
      const { extractBatchDhlAwbsFromPdfFiles } = await import('../utils/dhlPdfReader');
      const result = await extractBatchDhlAwbsFromPdfFiles(selected);
      const matched = matchBatchDhlEntriesToSamples(result.entries, items, {
        brand: activeBrand,
        category: activeCategory,
      });

      setUploadedFileCount((prev) => prev + result.fileCount);
      setFileErrors((prev) => [...prev, ...result.errors]);
      setRows((prev) => {
        const existingAwbs = new Set(prev.map((r) => `${r.awbNumber}::${r.fileName}`));
        const dedupedNew = matched.filter(
          (r) => !existingAwbs.has(`${r.awbNumber}::${r.fileName}`),
        );
        return [...prev, ...dedupedNew];
      });
    } finally {
      setIsExtracting(false);
      if (inputRef.current) {
        inputRef.current.value = '';
      }
    }
  };

  const updateRow = (entryId: string, patch: Partial<BatchDhlReviewRow>) => {
    setRows((prev) =>
      prev.map((row) => (row.entryId === entryId ? { ...row, ...patch } : row)),
    );
  };

  const handleAddSampleToRow = (entryId: string, sampleId: string) => {
    if (!sampleId) return;
    setRows((prev) =>
      prev.map((row) => {
        if (row.entryId !== entryId) return row;
        if (row.selectedSampleIds.includes(sampleId)) return row;
        return {
          ...row,
          include: true,
          selectedSampleIds: [...row.selectedSampleIds, sampleId],
        };
      }),
    );
  };

  const handleRemoveSampleFromRow = (entryId: string, sampleId: string) => {
    setRows((prev) =>
      prev.map((row) => {
        if (row.entryId !== entryId) return row;
        return {
          ...row,
          selectedSampleIds: row.selectedSampleIds.filter((id) => id !== sampleId),
        };
      }),
    );
  };

  const handleRemoveRow = (entryId: string) => {
    setRows((prev) => prev.filter((row) => row.entryId !== entryId));
  };

  const readyRows = rows.filter(
    (r) => r.include && r.awbNumber.trim().length > 0 && r.selectedSampleIds.length > 0,
  );
  const totalTargetSamples = new Set(readyRows.flatMap((r) => r.selectedSampleIds)).size;
  const unmatchedCount = rows.filter((r) => r.selectedSampleIds.length === 0).length;

  const handleSubmit = () => {
    const assignments: BatchDhlAssignmentInput[] = readyRows.map((row) => ({
      awbNumber: row.awbNumber,
      shipmentDate: row.shipmentDate,
      sampleIds: row.selectedSampleIds,
    }));
    if (assignments.length === 0) return;
    onApplyAssignments(assignments, uploadedFileCount || rows.length);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="batch-dhl-modal-title"
      data-testid="batch-dhl-modal"
      className="fixed inset-0 z-50 bg-slate-950/55 dark:bg-slate-950/75 flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="liquid-modal rounded-t-3xl sm:rounded-3xl w-full max-w-full sm:max-w-5xl max-h-[92vh] flex flex-col overflow-hidden pb-[env(safe-area-inset-bottom)]">
        <div className="px-5 py-4 border-b border-slate-900/8 dark:border-white/10 flex items-start justify-between gap-4 shrink-0">
          <div className="flex items-start gap-3 min-w-0">
            <span className="p-2 rounded-2xl bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 shrink-0">
              <FileUp className="w-5 h-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2
                id="batch-dhl-modal-title"
                className="text-base font-bold text-slate-900 dark:text-slate-50 tracking-tight"
              >
                Batch DHL PDF Upload &amp; AWB Matching
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                Drop multiple DHL shipping receipt PDFs (or multi-AWB PDFs), verify extracted AWBs, and assign them to matching PC9 samples in one batch.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close batch DHL PDF upload modal"
            className="liquid-btn p-1.5 rounded-full text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-900/5 dark:hover:bg-white/10 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              void processPdfFiles(e.dataTransfer.files);
            }}
            data-testid="batch-dhl-dropzone"
            className={`rounded-2xl border-2 border-dashed p-5 text-center transition-colors ${
              isDragging
                ? 'border-emerald-600 dark:border-emerald-400 bg-emerald-500/10'
                : 'border-slate-300/90 dark:border-white/15 bg-white/45 dark:bg-white/[0.03] hover:border-slate-400 dark:hover:border-white/25'
            }`}
          >
            <input
              ref={inputRef}
              type="file"
              multiple
              accept="application/pdf,.pdf"
              data-testid="batch-dhl-file-input"
              aria-label="Select multiple DHL PDF files"
              className="sr-only"
              onChange={(e) => void processPdfFiles(e.target.files)}
            />
            {isExtracting ? (
              <Loader2
                className="w-7 h-7 text-emerald-600 dark:text-emerald-400 mx-auto mb-2 animate-spin"
                aria-hidden="true"
              />
            ) : (
              <UploadCloud
                className="w-7 h-7 text-slate-500 dark:text-slate-300 mx-auto mb-2"
                aria-hidden="true"
              />
            )}
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-50">
              {isExtracting
                ? 'Extracting DHL Waybill numbers...'
                : rows.length > 0
                  ? 'Drop more DHL PDFs here to add to this batch'
                  : 'Drop DHL PDF files here'}
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
              Supports multiple PDFs at once and multi-page PDFs with different AWBs · Auto-matches PC9, PC5, and FA codes
            </p>
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                disabled={isExtracting}
                onClick={() => inputRef.current?.click()}
                data-testid="batch-dhl-select-files-btn"
                className="liquid-btn inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold bg-slate-900/90 dark:bg-white/95 text-white dark:text-slate-950 hover:bg-slate-900 dark:hover:bg-white disabled:opacity-60 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{rows.length > 0 ? 'Add More DHL PDFs' : 'Select DHL PDFs'}</span>
              </button>
              {rows.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setRows([]);
                    setFileErrors([]);
                    setUploadedFileCount(0);
                  }}
                  className="liquid-btn px-3.5 py-2 rounded-full text-xs font-semibold border border-slate-900/12 dark:border-white/15 bg-white/75 dark:bg-white/10 text-slate-700 dark:text-slate-200 hover:bg-white cursor-pointer"
                >
                  Clear List
                </button>
              )}
            </div>
          </div>

          {fileErrors.length > 0 && (
            <div
              data-testid="batch-dhl-errors"
              className="rounded-2xl border border-rose-500/30 bg-rose-500/[0.08] px-4 py-3 text-xs text-rose-800 dark:text-rose-200 space-y-1"
            >
              <div className="font-bold flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  {fileErrors.length} file{fileErrors.length === 1 ? '' : 's'} could not be extracted:
                </span>
              </div>
              <ul className="list-disc list-inside space-y-0.5">
                {fileErrors.map((err, idx) => (
                  <li key={`${err.fileName}-${idx}`}>
                    <strong>{err.fileName}</strong>: {err.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {rows.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums">
                  <span>
                    <strong className="text-slate-900 dark:text-slate-50">{rows.length}</strong> AWB
                    {rows.length === 1 ? '' : 's'} ready for review
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    <strong className="text-emerald-700 dark:text-emerald-400">
                      {rows.length - unmatchedCount}
                    </strong>{' '}
                    matched
                  </span>
                  {unmatchedCount > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-amber-700 dark:text-amber-300 font-semibold">
                        {unmatchedCount} need manual selection
                      </span>
                    </>
                  )}
                </div>

                <div className="relative w-full sm:w-64">
                  <Search
                    className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={sampleSearch}
                    onChange={(e) => setSampleSearch(e.target.value)}
                    placeholder="Filter target sample picker..."
                    aria-label="Filter target sample options"
                    className="w-full rounded-full border border-slate-900/12 dark:border-white/15 bg-white/80 dark:bg-slate-900/65 pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
                  />
                </div>
              </div>

              <div className="space-y-2.5">
                {rows.map((row) => {
                  const availableToAdd = eligibleSamples.filter(
                    (s) => !row.selectedSampleIds.includes(s.id),
                  );
                  const currentChoices = currentTabSamples.filter(
                    (s) => !row.selectedSampleIds.includes(s.id),
                  );
                  const otherChoices = otherTabSamples.filter(
                    (s) => !row.selectedSampleIds.includes(s.id),
                  );

                  return (
                    <div
                      key={row.entryId}
                      data-testid={`batch-dhl-row-${row.awbNumber}`}
                      className={`liquid-tile rounded-2xl p-3.5 space-y-2.5 transition-opacity ${
                        !row.include ? 'opacity-55' : ''
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={row.include}
                            onChange={(e) =>
                              updateRow(row.entryId, { include: e.target.checked })
                            }
                            aria-label={`Include AWB ${row.formattedAwb}`}
                            className="mt-1 w-4 h-4 rounded accent-slate-900 dark:accent-white cursor-pointer shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs font-bold text-slate-900 dark:text-slate-50 truncate max-w-[260px]">
                                {row.fileName}
                              </span>
                              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                {row.pageNumbers.length > 1
                                  ? `pp.${row.pageNumbers[0]}–${row.pageNumbers[row.pageNumbers.length - 1]}`
                                  : `p.${row.pageNumbers[0] ?? 1}`}
                              </span>
                              <span
                                className={`text-[11px] font-semibold ${
                                  row.confidence === 'exact_pc9'
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : row.confidence === 'pc5_or_fa'
                                      ? 'text-sky-700 dark:text-sky-300'
                                      : row.confidence === 'existing_awb'
                                        ? 'text-amber-700 dark:text-amber-300'
                                        : 'text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                {row.matchReason}
                              </span>
                            </div>
                            {row.contents && (
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                                Contents: {row.contents}
                              </div>
                            )}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleRemoveRow(row.entryId)}
                          aria-label={`Remove ${row.fileName}`}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-start">
                        <div className="sm:col-span-3">
                          <label className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1">
                            AWB Number
                          </label>
                          <input
                            type="text"
                            value={row.awbNumber}
                            onChange={(e) =>
                              updateRow(row.entryId, { awbNumber: e.target.value })
                            }
                            data-testid={`batch-dhl-awb-input-${row.awbNumber}`}
                            aria-label={`AWB number from ${row.fileName}`}
                            className={`${INPUT_CLASS} w-full font-mono tabular-nums font-semibold`}
                          />
                        </div>

                        <div className="sm:col-span-3">
                          <label className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1">
                            Shipment Date
                          </label>
                          <input
                            type="date"
                            value={row.shipmentDate}
                            onChange={(e) =>
                              updateRow(row.entryId, { shipmentDate: e.target.value })
                            }
                            aria-label={`Shipment date for AWB ${row.awbNumber}`}
                            className={`${INPUT_CLASS} w-full font-mono tabular-nums`}
                          />
                        </div>

                        <div className="sm:col-span-6 space-y-1.5">
                          <label className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                            Assign to Sample(s)
                          </label>

                          {row.selectedSampleIds.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                              {row.selectedSampleIds.map((sampleId) => {
                                const sample = sampleById.get(sampleId);
                                if (!sample) return null;
                                return (
                                  <span
                                    key={sampleId}
                                    data-testid={`batch-dhl-assigned-${sample.pc9}`}
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-emerald-500/12 text-emerald-900 dark:text-emerald-200 border border-emerald-500/25"
                                  >
                                    <span className="font-mono font-bold">
                                      {sample.pc9}
                                    </span>
                                    <span className="text-emerald-700/80 dark:text-emerald-300/80">
                                      {sample.sampleType}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleRemoveSampleFromRow(row.entryId, sampleId)
                                      }
                                      aria-label={`Remove ${sample.pc9} from AWB ${row.awbNumber}`}
                                      className="text-emerald-700 dark:text-emerald-300 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                                    >
                                      <X className="w-3 h-3" aria-hidden="true" />
                                    </button>
                                  </span>
                                );
                              })}
                            </div>
                          )}

                          <select
                            value=""
                            onChange={(e) =>
                              handleAddSampleToRow(row.entryId, e.target.value)
                            }
                            data-testid={`batch-dhl-sample-select-${row.awbNumber}`}
                            aria-label={`Assign sample for AWB ${row.awbNumber}`}
                            className={`${INPUT_CLASS} w-full cursor-pointer`}
                          >
                            <option value="">
                              {availableToAdd.length === 0
                                ? 'No more AWB-eligible samples matching filter'
                                : row.selectedSampleIds.length === 0
                                  ? 'Choose matching PC9 sample...'
                                  : '+ Link another sample to this AWB...'}
                            </option>
                            {currentChoices.length > 0 && (
                              <optgroup
                                label={`${BRANDS[activeBrand].name} — Current Tab`}
                              >
                                {currentChoices.map((s) => (
                                  <option key={s.id} value={s.id}>
                                    {s.pc9} · {s.sampleType} · {s.color}
                                    {s.awbNumber ? ` (Current AWB: ${s.awbNumber})` : ''}
                                  </option>
                                ))}
                              </optgroup>
                            )}
                            {otherChoices.length > 0 && (
                              <optgroup label="Other Brands / Tabs">
                                {otherChoices.map((s) => (
                                  <option key={s.id} value={s.id}>
                                    {BRANDS[s.brand].name} · {s.pc9} · {s.sampleType} ·{' '}
                                    {s.color}
                                    {s.awbNumber ? ` (AWB: ${s.awbNumber})` : ''}
                                  </option>
                                ))}
                              </optgroup>
                            )}
                          </select>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-900/8 dark:border-white/10 bg-white/55 dark:bg-white/[0.03] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <p className="text-xs text-slate-600 dark:text-slate-300">
            {readyRows.length > 0 ? (
              <>
                Ready to update{' '}
                <strong className="font-mono tabular-nums text-slate-900 dark:text-white">
                  {totalTargetSamples}
                </strong>{' '}
                sample{totalTargetSamples === 1 ? '' : 's'} with{' '}
                <strong className="font-mono tabular-nums text-slate-900 dark:text-white">
                  {readyRows.length}
                </strong>{' '}
                AWB{readyRows.length === 1 ? '' : 's'} and mark AWB / Sent done.
              </>
            ) : (
              'Upload DHL PDFs and match each AWB to at least one sample.'
            )}
          </p>

          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="liquid-btn px-4 py-2 rounded-full text-xs font-semibold border border-slate-900/12 dark:border-white/15 bg-white/80 dark:bg-white/10 text-slate-700 dark:text-slate-200 hover:bg-white cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={readyRows.length === 0 || isExtracting}
              onClick={handleSubmit}
              data-testid="batch-dhl-apply-btn"
              className="liquid-btn inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-500 disabled:opacity-45 disabled:cursor-not-allowed shadow-xs cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                Apply {readyRows.length > 0 ? `${readyRows.length} AWB${readyRows.length === 1 ? '' : 's'}` : 'AWBs'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
