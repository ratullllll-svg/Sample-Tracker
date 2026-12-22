import type { WorkSheet } from 'xlsx';
import type { BrandId, CategoryId, OrganizeMode, SampleItem } from '../types/sampling';
import {
  BRANDS,
  extractSeasonCode,
  getItemProgress,
  getStagesFor,
  groupAndOrganizeSamples,
  parseRequisitionRows,
  resolveSampleSeason,
  sortDraftsDateWise,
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
  const stages = getStagesFor(brand, category);

  return organized.map((item) => {
    const { done, total } = getItemProgress(item);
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
      Season: resolveSampleSeason(item),
      Size: item.size,
      Qty: item.qty,
      Deadline: item.deadline,
      Merchandiser: item.merchandiser,
      Progress: `${done}/${total}`,
      AWB: item.awbNumber || '',
    };
    for (const stage of stages) {
      const entry = item.stages?.[stage.id];
      row[stage.label] = entry?.checked ? `Done (${entry.date || 'OK'})` : 'Pending';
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
