import * as XLSX from 'xlsx';
import type { BrandId, CategoryId, SampleItem } from '../types/sampling';
import {
  BRANDS,
  getItemProgress,
  getStagesFor,
  parseRequisitionRows,
  type ParsedRequisitionResult,
} from './samplingDomain';

export async function parseExcelRequisitionFile(
  file: File,
  existingItems: SampleItem[],
  actorName: string,
): Promise<ParsedRequisitionResult> {
  const data = await file.arrayBuffer();
  const workbook = XLSX.read(data, { type: 'array' });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });
  return parseRequisitionRows(rows, existingItems, actorName);
}

export function downloadRequisitionTemplate(): void {
  const wsData = [
    ['Dekko Isho Group — Sample Requisition Format'],
    ['Buyer:', "Levi's", 'Merchandiser:', 'Ratul', 'Date:', '10-Apr-26'],
    [],
    ['PC5', 'PC9', 'Gender', 'Color / Finish', 'Fabric & FA Code', 'Sample Type', 'Size', 'Qty', 'Deadline'],
    ['0084U', '0084U-0021', 'Men', 'Dark Indigo Vintage', 'ARTISTIC MILLINERS FA408486', 'Sealer Sample', '32X32', 4, '18-Apr-26'],
    ['00501', '00501-4410', 'Men', 'Authentic Rinse', 'ARVIND MILLS FA512900', 'GLL Sample', '32X32', 6, '20-Apr-26'],
    ['A8492', 'A8492-0012', 'Women', 'Washed Black', 'PACIFIC JEANS FA391042', 'On-Site Proto', '28X30', 3, '22-Apr-26'],
  ];
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(wsData);
  XLSX.utils.book_append_sheet(wb, ws, 'Sample Requisition');
  XLSX.writeFile(wb, 'Dekko_Isho_Sample_Requisition_Template.xlsx');
}

export function exportCategoryToExcel(
  items: SampleItem[],
  brand: BrandId,
  category: CategoryId,
): number {
  const filtered = items.filter((item) => item.brand === brand && item.category === category);
  if (filtered.length === 0) return 0;

  const stages = getStagesFor(brand, category);
  const rows = filtered.map((item) => {
    const { done, total } = getItemProgress(item);
    const row: Record<string, string | number> = {
      Brand: BRANDS[item.brand].name,
      Category: BRANDS[item.brand].categories.find((c) => c.id === item.category)?.name || item.category,
      PC5: item.pc5,
      PC9: item.pc9,
      Gender: item.gender,
      Color: item.color,
      'FA Code': item.faCode,
      'Sample Type': item.sampleType,
      Size: item.size,
      Qty: item.qty,
      Deadline: item.deadline,
      Progress: `${done}/${total}`,
      AWB: item.awbNumber || '',
    };
    for (const stage of stages) {
      const entry = item.stages?.[stage.id];
      row[stage.label] = entry?.checked ? `Done (${entry.date || 'OK'})` : 'Pending';
    }
    return row;
  });

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, 'Sampling Tracker');
  XLSX.writeFile(wb, `Dekko_Isho_${brand}_${category}_Tracker.xlsx`);
  return filtered.length;
}
