import type { WorkSheet } from 'xlsx';
import type { BrandId, CategoryId, OrganizeMode, SampleItem } from '../types/sampling';
import {
  BRANDS,
  detectGllLfCopyType,
  extractSeasonCode,
  getGllLfCopyLabel,
  getItemProgress,
  getStagesFor,
  groupAndOrganizeSamples,
  hasAwbWorkflow,
  hasFitReworkReviewWorkflow,
  parseRequisitionRows,
  resolveSampleCopyType,
  resolveSampleSeason,
  sortDraftsDateWise,
  type GllLfCopyType,
  type ParsedRequisitionResult,
  type ReviewDraftItem,
} from './samplingDomain';

export interface ParsedWorkbookForReview {
  fileName: string;
  sheetNames: string[];
  parsedSheets: string[];
  drafts: ReviewDraftItem[];
  detectedBuyer: string;
  detectedMerchandiser: string;
  detectedDate: string;
  detectedSeason: string;
  detectedCopyType: GllLfCopyType;
}

export interface ExportTrackerOptions {
  filteredItems?: SampleItem[];
  organizeMode?: OrganizeMode;
  filterLabel?: string;
}

let xlsxPromise: Promise<typeof import('xlsx')> | null = null;

function loadXlsx() {
  if (!xlsxPromise) {
    xlsxPromise = import('xlsx');
  }
  return xlsxPromise;
}

function sheetToExpandedMatrix(
  XLSX: typeof import('xlsx'),
  sheet: WorkSheet,
): unknown[][] {
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    raw: false,
  });

  const merges = sheet['!merges'];
  if (!Array.isArray(merges) || merges.length === 0) {
    return rows;
  }

  for (const merge of merges) {
    const startRow = merge.s.r;
    const endRow = merge.e.r;
    const startCol = merge.s.c;
    const endCol = merge.e.c;
    const sourceVal = rows[startRow]?.[startCol];
    if (sourceVal === undefined || sourceVal === null || String(sourceVal).trim() === '') {
      continue;
    }
    for (let r = startRow; r <= endRow; r++) {
      if (!rows[r]) rows[r] = [];
      for (let c = startCol; c <= endCol; c++) {
        if (rows[r][c] === undefined || rows[r][c] === null || String(rows[r][c]).trim() === '') {
          rows[r][c] = sourceVal;
        }
      }
    }
  }

  return rows;
}

export async function parseExcelWorkbookForReview(
  file: File,
  existingItems: SampleItem[],
  actorName: string,
): Promise<ParsedWorkbookForReview> {
  const [XLSX, data] = await Promise.all([loadXlsx(), file.arrayBuffer()]);
  const workbook = XLSX.read(data, { type: 'array', cellDates: false });
  const sheetNames = workbook.SheetNames || [];
  if (sheetNames.length === 0) {
    throw new Error('This spreadsheet contains no readable worksheets.');
  }

  const allDrafts: ReviewDraftItem[] = [];
  const parsedSheets: string[] = [];
  let detectedBuyer = '';
  let detectedMerchandiser = '';
  let detectedDate = '';
  let detectedSeason = extractSeasonCode(file.name);
  let detectedCopyType: GllLfCopyType = detectGllLfCopyType(file.name);
  let lastError: Error | null = null;

  for (const sheetName of sheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    const matrix = sheetToExpandedMatrix(XLSX, sheet);
    try {
      const parsed = parseRequisitionRows(
        matrix,
        existingItems,
        actorName,
        undefined,
        sheetName,
        file.name,
      );
      if (parsed.reviewDrafts.length > 0) {
        parsedSheets.push(sheetName);
        allDrafts.push(...parsed.reviewDrafts);
        if (!detectedBuyer && parsed.detectedBuyer) detectedBuyer = parsed.detectedBuyer;
        if (!detectedMerchandiser && parsed.detectedMerchandiser) {
          detectedMerchandiser = parsed.detectedMerchandiser;
        }
        if (!detectedDate && parsed.detectedDate) detectedDate = parsed.detectedDate;
        if (parsed.detectedSeason) detectedSeason = parsed.detectedSeason;
        if (detectedCopyType === 'standard' && parsed.detectedCopyType !== 'standard') {
          detectedCopyType = parsed.detectedCopyType;
        }
      }
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
    }
  }

  if (allDrafts.length === 0) {
    throw lastError || new Error('No sample rows were found in this file.');
  }

  return {
    fileName: file.name,
    sheetNames,
    parsedSheets,
    drafts: sortDraftsDateWise(allDrafts),
    detectedBuyer,
    detectedMerchandiser,
    detectedDate,
    detectedSeason,
    detectedCopyType,
  };
}

export async function parseExcelRequisitionFile(
  file: File,
  existingItems: SampleItem[],
  actorName: string,
): Promise<ParsedRequisitionResult> {
  const [XLSX, data] = await Promise.all([loadXlsx(), file.arrayBuffer()]);
  const workbook = XLSX.read(data, { type: 'array', cellDates: false });
  const sheetName = workbook.SheetNames[0];
  const sheet = workbook.Sheets[sheetName];
  const rows = sheetToExpandedMatrix(XLSX, sheet);
  return parseRequisitionRows(rows, existingItems, actorName, undefined, sheetName, file.name);
}

export async function downloadRequisitionTemplate(): Promise<void> {
  const XLSX = await loadXlsx();
  const wsData = [
    ['Dekko Isho Group — Sample Requisition Format'],
    ['Buyer:', "Levi's", 'Merchandiser:', 'Ratul', 'Season:', 'H127', 'Date:', '10-Apr-26'],
    [],
    ['Buyer', 'Category', 'Season', 'PC5', 'PC9', 'Gender', 'Color / Finish', 'Fabric / Mill', 'FA Code', 'Sample Type', 'Size', 'Qty', 'Deadline', 'Merchandiser'],
    ["Levi's", 'General Sampling', 'H127', '0084U', '0084U-0021', 'Men', 'Dark Indigo Vintage', 'ARTISTIC MILLINERS', 'FA408486', 'Sealer Sample', '32X32', 4, '18-Apr-26', 'Ratul'],
    ["Levi's", 'GLL, LF & MS Sampling', 'H127', '00501', '00501-4410', 'Men', 'Authentic Rinse', 'ARVIND MILLS', 'FA512900', 'GLL Sample', '32X32', 6, '20-Apr-26', 'Ratul'],
    ["Levi's", 'Proto', 'H226', 'A8492', 'A8492-0012', 'Women', 'Washed Black', 'PACIFIC JEANS', 'FA391042', 'On-Site Proto', '28X30', 3, '22-Apr-26', 'Ratul'],
  ];
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(wsData);
  ws['!cols'] = [
    { wch: 12 },
    { wch: 24 },
    { wch: 10 },
    { wch: 10 },
    { wch: 14 },
    { wch: 10 },
    { wch: 22 },
    { wch: 22 },
    { wch: 12 },
    { wch: 18 },
    { wch: 10 },
    { wch: 8 },
    { wch: 14 },
    { wch: 15 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'Sample Requisition');
  XLSX.writeFile(wb, 'Dekko_Isho_Sample_Requisition_Template.xlsx');
}

export function buildExportRows(
  items: SampleItem[],
  brand: BrandId,
  category: CategoryId,
  options?: ExportTrackerOptions,
): Record<string, string | number>[] {
  const sourceItems =
    options?.filteredItems ??
    items.filter((item) => item.brand === brand && item.category === category);
  if (sourceItems.length === 0) return [];

  const mode = options?.organizeMode ?? 'date';
  const organized = groupAndOrganizeSamples(sourceItems, mode).flatMap((g) => g.items);
  const baseStages = getStagesFor(brand, category);
  const allGeneralNoAwb =
    category === 'general' &&
    organized.every((item) => !hasAwbWorkflow(item.brand, item.category, item.sampleType));
  const stages =
    category === 'gll_lf_ms' && brand === 'levis'
      ? (() => {
          const merged: { id: string; label: string; isRework?: boolean }[] = [];
          const seen = new Set<string>();
          for (const item of organized) {
            for (const stage of getStagesFor(item.brand, item.category, item.sampleType)) {
              if (seen.has(stage.id)) continue;
              seen.add(stage.id);
              const entry = {
                id: stage.id,
                label: stage.id === 'fit_review' ? 'Fit Review' : stage.label,
                isRework: stage.isRework,
              };
              const readyIdx = merged.findIndex((s) => s.id === 'ready_to_send');
              if (readyIdx >= 0 && stage.isRework) {
                merged.splice(readyIdx, 0, entry);
              } else if (stage.id === 'trim_card' || stage.id === 'sample_and_pattern') {
                const insertIdx = merged.findIndex((s) => s.id === 'fabric_inhouse');
                if (insertIdx >= 0) merged.splice(insertIdx, 0, entry);
                else merged.push(entry);
              } else {
                merged.push(entry);
              }
            }
          }
          return merged;
        })()
      : allGeneralNoAwb
        ? baseStages.filter((s) => s.id !== 'awb')
        : [...baseStages];
  if (
    category === 'general' &&
    organized.some((item) => Boolean(item.stages?.fit_finish_review)) &&
    !stages.some((s) => s.id === 'fit_finish_review')
  ) {
    const readyIdx = stages.findIndex((s) => s.id === 'ready_for_review');
    const reviewStage = { id: 'fit_finish_review', label: 'Fit / Finish Review' };
    if (readyIdx >= 0) stages.splice(readyIdx + 1, 0, reviewStage);
    else stages.push(reviewStage);
  }

  return organized.map((item) => {
    const { done, total } = getItemProgress(item);
    const isFitRework = hasFitReworkReviewWorkflow(
      item.brand,
      item.category,
      item.sampleType,
    );
    const reviewStageId = isFitRework ? 'fit_review' : 'fit_finish_review';
    const reviewOutcome = item.stages?.[reviewStageId]?.outcome;
    const reviewRemarks = item.stages?.[reviewStageId]?.remarks;
    const dispatchRemarks = item.stages?.sending_date?.remarks;
    const reworkDone = isFitRework && Boolean(item.stages?.re_fit_approved?.checked);
    const progressText =
      reviewOutcome === 'rejected' && !reworkDone
        ? `${done}/${total} (Rejected)`
        : `${done}/${total}`;
    const itemStages = getStagesFor(item.brand, item.category, item.sampleType);
    const itemStageIds = new Set(itemStages.map((s) => s.id));
    const row: Record<string, string | number> = {
      Brand: BRANDS[item.brand].name,
      Category: BRANDS[item.brand].categories.find((c) => c.id === item.category)?.name || item.category,
      PC5: item.pc5,
      PC9: item.pc9,
      Gender: item.gender,
      Color: item.color,
      Fabric: item.fabric,
      'FA Code': item.faCode,
      'Sample Type': item.sampleType,
      ...(item.brand === 'levis' && item.category === 'gll_lf_ms'
        ? { 'Copy Type': getGllLfCopyLabel(resolveSampleCopyType(item)) }
        : {}),
      Season: resolveSampleSeason(item),
      Size: item.size,
      Qty: item.qty,
      Deadline: item.deadline,
      Merchandiser: item.merchandiser,
      Progress: progressText,
      AWB: hasAwbWorkflow(item.brand, item.category, item.sampleType)
        ? item.awbNumber || ''
        : item.awbNumber || 'N/A',
    };
    for (const stage of stages) {
      if (
        ((category === 'gll_lf_ms' && brand === 'levis') || category === 'general') &&
        !itemStageIds.has(stage.id)
      ) {
        row[stage.label] = 'N/A';
        continue;
      }
      const entry = item.stages?.[stage.id];
      if ((stage.id === 'fit_finish_review' || stage.id === 'fit_review') && reviewOutcome) {
        const label = reviewOutcome === 'approved' ? 'Approved' : 'Rejected';
        const suffix = reviewRemarks ? ` - ${reviewRemarks}` : '';
        row[stage.label] = `${label} (${entry?.date || 'OK'})${suffix}`;
      } else if (stage.id === 'sending_date' && entry?.checked && dispatchRemarks) {
        row[stage.label] = `Done (${entry.date || 'OK'}) - ${dispatchRemarks}`;
      } else {
        row[stage.label] = entry?.checked ? `Done (${entry.date || 'OK'})` : 'Pending';
      }
    }
    return row;
  });
}

export function buildExportFileName(
  brand: BrandId,
  category: CategoryId,
  filterLabel?: string,
): string {
  const cleanSuffix = String(filterLabel || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (cleanSuffix) {
    return `Dekko_Isho_${brand}_${category}_${cleanSuffix}_Tracker.xlsx`;
  }
  return `Dekko_Isho_${brand}_${category}_Tracker.xlsx`;
}

export async function exportCategoryToExcel(
  items: SampleItem[],
  brand: BrandId,
  category: CategoryId,
  options?: ExportTrackerOptions,
): Promise<number> {
  const rows = buildExportRows(items, brand, category, options);
  if (rows.length === 0) return 0;

  const XLSX = await loadXlsx();
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, 'Sampling Tracker');
  XLSX.writeFile(wb, buildExportFileName(brand, category, options?.filterLabel));
  return rows.length;
}
