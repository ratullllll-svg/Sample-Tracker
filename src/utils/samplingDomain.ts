import type {
  BrandDefinition,
  BrandId,
  CategoryId,
  GllMetric,
  ItemProgress,
  SampleItem,
  StageDefinition,
  StageProgressEntry,
  StatusFilter,
} from '../types/sampling';

export const BRANDS: Record<BrandId, BrandDefinition> = {
  levis: {
    id: 'levis',
    name: 'Levi’s',
    accent: '#E11D48',
    categories: [
      { id: 'general', name: 'General Sampling', desc: 'Sealer, Fit, FT/FDU, Test & Development' },
      { id: 'proto', name: 'Proto', desc: 'On-Site Proto & First Proto' },
      { id: 'gll_lf_ms', name: 'GLL, LF & MS Sampling', desc: 'Individual Summary Dashboard' },
    ],
  },
  orbico: {
    id: 'orbico',
    name: 'Orbico',
    accent: '#0284C7',
    categories: [
      { id: 'general', name: 'General Sampling', desc: 'Test Sample & Development Sample' },
      { id: 'proto', name: 'Proto', desc: 'Proto Sampling' },
      { id: 'cs_sms', name: 'CS/SMS Sampling', desc: 'CS & SMS Sampling' },
    ],
  },
  liverpool: {
    id: 'liverpool',
    name: 'Liverpool',
    accent: '#059669',
    categories: [
      { id: 'general', name: 'General Sampling', desc: 'Test Sample & Development Sample' },
      { id: 'proto', name: 'Proto', desc: 'Proto Sampling' },
      { id: 'cs_sms', name: 'CS/SMS Sampling', desc: 'CS & SMS Sampling' },
    ],
  },
};

export const BRAND_ORDER: BrandId[] = ['levis', 'orbico', 'liverpool'];

export const STAGES_EXTENDED: StageDefinition[] = [
  { id: 'fabric_inhouse', label: 'Fabric In-House' },
  { id: 'shrinkage_done', label: 'Shrinkage Done' },
  { id: 'cutting_status', label: 'Cutting Status' },
  { id: 'sewing_input', label: 'Sewing Input' },
  { id: 'sewing_output', label: 'Sewing Output' },
  { id: 'wash_sent', label: 'Wash Sent' },
  { id: 'wash_completed', label: 'Wash Completed' },
  { id: 'wash_received', label: 'Wash Received' },
  { id: 'in_finishing', label: 'In Finishing' },
  { id: 'ready_for_review', label: 'Ready for Review' },
  { id: 'fit_review', label: 'Fit Review Status' },
  { id: 'finish_review', label: 'Finish Review Status' },
  { id: 'ready_to_send', label: 'Ready to Send' },
  { id: 'sending_date', label: 'Sending Date' },
  { id: 'awb', label: 'AWB', isAwb: true },
];

export const STAGES_GLL_LF_MS: StageDefinition[] = [
  { id: 'trim_card', label: 'Trim Card' },
  { id: 'sample_and_pattern', label: 'Sample & Pattern' },
  ...STAGES_EXTENDED,
];

export const STAGES_STANDARD: StageDefinition[] = STAGES_EXTENDED.filter(
  (stage) => stage.id !== 'fit_review' && stage.id !== 'finish_review',
);

export function getStagesFor(brand: BrandId, category: CategoryId): StageDefinition[] {
  if (brand === 'levis' && category === 'gll_lf_ms') {
    return STAGES_GLL_LF_MS;
  }
  if (brand === 'levis' && category === 'proto') {
    return STAGES_EXTENDED;
  }
  return STAGES_STANDARD;
}

export function buildEmptyStages(
  brand: BrandId,
  category: CategoryId,
): Record<string, StageProgressEntry> {
  const stages: Record<string, StageProgressEntry> = {};
  for (const stage of getStagesFor(brand, category)) {
    stages[stage.id] = { checked: false, date: '', updatedBy: '' };
  }
  return stages;
}

export function nowLocalInput(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function formatShortDate(isoStr: string): string {
  if (!isoStr) return '';
  try {
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return isoStr;
    return d.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  } catch {
    return isoStr;
  }
}

export function extractFaCode(fabricStr: string): string {
  if (!fabricStr) return 'N/A';
  const match = String(fabricStr).match(/FA[\s-]*\d+/i);
  if (match) return match[0].replace(/\s+/g, '').toUpperCase();
  const lines = String(fabricStr)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  return lines[lines.length - 1] || String(fabricStr).trim().slice(0, 22);
}

export function normalizeExcelDate(val: unknown): string {
  if (val === undefined || val === null || val === '') return '';
  if (typeof val === 'number' && val > 20000 && val < 70000) {
    const dt = new Date(Math.round((val - 25569) * 86400 * 1000));
    return dt.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: '2-digit',
    });
  }
  return String(val).trim();
}

export function detectBrandAndCategory(
  buyerText: string,
  sampleTypeText: string,
): { brand: BrandId; category: CategoryId } {
  const b = String(buyerText || '').toLowerCase();
  const s = String(sampleTypeText || '').toLowerCase();

  let brand: BrandId = 'levis';
  if (b.includes('orbico')) brand = 'orbico';
  else if (b.includes('liverpool')) brand = 'liverpool';
  else brand = 'levis';

  let category: CategoryId = 'general';
  if (brand === 'levis') {
    if (s.includes('gll') || s.includes('lf') || s.includes('ms') || s.includes('merch')) {
      category = 'gll_lf_ms';
    } else if (s.includes('proto') || s.includes('on-site') || s.includes('onsite')) {
      category = 'proto';
    } else {
      category = 'general';
    }
  } else {
    if (s.includes('cs') || s.includes('sms') || s.includes('salesman')) {
      category = 'cs_sms';
    } else if (s.includes('proto')) {
      category = 'proto';
    } else {
      category = 'general';
    }
  }

  return { brand, category };
}

export function getItemProgress(item: SampleItem): ItemProgress {
  const stages = getStagesFor(item.brand, item.category);
  const done = stages.filter((stage) => item.stages?.[stage.id]?.checked).length;
  const total = stages.length;
  const pct = total ? Math.round((done / total) * 100) : 0;
  return { done, total, pct };
}

export function getNextStage(item: SampleItem): StageDefinition | null {
  const stages = getStagesFor(item.brand, item.category);
  return stages.find((stage) => !item.stages?.[stage.id]?.checked) || null;
}

export function filterSamples(
  items: SampleItem[],
  brand: BrandId,
  category: CategoryId,
  searchQuery: string,
  statusFilter: StatusFilter,
): SampleItem[] {
  const q = searchQuery.trim().toLowerCase();
  return items.filter((item) => {
    if (item.brand !== brand || item.category !== category) return false;
    if (q) {
      const hay = [
        item.pc5,
        item.pc9,
        item.color,
        item.faCode,
        item.fabric,
        item.sampleType,
        item.awbNumber,
        item.merchandiser,
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (statusFilter !== 'all') {
      const { done, total } = getItemProgress(item);
      if (statusFilter === 'completed' && done !== total) return false;
      if (statusFilter === 'pending' && done !== 0) return false;
      if (statusFilter === 'in_progress' && (done === 0 || done === total)) return false;
    }
    return true;
  });
}

export function computeGllSummaryMetrics(items: SampleItem[]): GllMetric[] {
  const gllItems = items.filter(
    (item) => item.brand === 'levis' && item.category === 'gll_lf_ms',
  );
  const count = (fn: (item: SampleItem) => boolean) => gllItems.filter(fn).length;
  const checked = (item: SampleItem, stageId: string) => Boolean(item.stages?.[stageId]?.checked);

  return [
    { id: 'total_pc9', label: 'Total PC9', val: gllItems.length, tone: 'dark' },
    { id: 'trim_card', label: 'Trim Card', val: count((i) => checked(i, 'trim_card')), tone: 'neutral' },
    { id: 'sample_and_pattern', label: 'Sample & Pattern', val: count((i) => checked(i, 'sample_and_pattern')), tone: 'neutral' },
    { id: 'fabric_inhouse', label: 'Fabric Inhouse', val: count((i) => checked(i, 'fabric_inhouse')), tone: 'neutral' },
    { id: 'shrinkage_done', label: 'Shrinkage Done', val: count((i) => checked(i, 'shrinkage_done')), tone: 'neutral' },
    { id: 'cutting_complete', label: 'Cutting Complete', val: count((i) => checked(i, 'cutting_status')), tone: 'success' },
    { id: 'cutting_pending', label: 'Cutting Pending', val: count((i) => checked(i, 'fabric_inhouse') && !checked(i, 'cutting_status')), tone: 'warning' },
    { id: 'sewing_complete', label: 'Sewing Complete', val: count((i) => checked(i, 'sewing_output')), tone: 'success' },
    { id: 'in_sewing', label: 'In Sewing', val: count((i) => checked(i, 'sewing_input') && !checked(i, 'sewing_output')), tone: 'info' },
    { id: 'sewing_pending', label: 'Sewing Pending', val: count((i) => checked(i, 'cutting_status') && !checked(i, 'sewing_input')), tone: 'warning' },
    { id: 'wash_receive', label: 'Wash Receive', val: count((i) => checked(i, 'wash_received')), tone: 'info' },
    { id: 'in_finishing', label: 'In Finishing', val: count((i) => checked(i, 'in_finishing')), tone: 'neutral' },
    { id: 'ready_for_review', label: 'Ready for Review', val: count((i) => checked(i, 'ready_for_review')), tone: 'neutral' },
    { id: 'fit_review', label: 'Fit Review', val: count((i) => checked(i, 'fit_review')), tone: 'neutral' },
    { id: 'finish_review', label: 'Sent For Finish Review', val: count((i) => checked(i, 'finish_review')), tone: 'neutral' },
    { id: 'ready_to_send', label: 'Ready to sent', val: count((i) => checked(i, 'ready_to_send')), tone: 'success' },
  ];
}

export interface GllDashboardStats {
  metrics: GllMetric[];
  stageMetrics: GllMetric[];
  totalPc9: number;
  fabricInhouse: number;
  cuttingPending: number;
  sewingPending: number;
  readyToSend: number;
  readyPct: number;
  axisMax: number;
  axisTicks: number[];
}

export function computeGllDashboardStats(items: SampleItem[]): GllDashboardStats {
  const metrics = computeGllSummaryMetrics(items);
  const byId = Object.fromEntries(metrics.map((m) => [m.id, m.val]));
  const totalPc9 = byId.total_pc9 ?? 0;
  const fabricInhouse = byId.fabric_inhouse ?? 0;
  const cuttingPending = byId.cutting_pending ?? 0;
  const sewingPending = byId.sewing_pending ?? 0;
  const readyToSend = byId.ready_to_send ?? 0;
  const readyPct = totalPc9 > 0 ? Math.round((readyToSend / totalPc9) * 100) : 0;

  const stageMetrics = metrics.filter((m) => m.id !== 'total_pc9');
  const maxVal = Math.max(totalPc9, ...stageMetrics.map((m) => m.val), 0);

  let axisMax = 4;
  let axisTicks = [0, 1, 2, 3, 4];
  if (maxVal === 0) {
    axisMax = 1;
    axisTicks = [0];
  } else if (maxVal <= 5) {
    axisMax = maxVal;
    axisTicks = Array.from({ length: maxVal + 1 }, (_, i) => i);
  } else {
    const step = Math.ceil(maxVal / 4);
    axisMax = step * 4;
    axisTicks = [0, step, step * 2, step * 3, axisMax];
  }

  return {
    metrics,
    stageMetrics,
    totalPc9,
    fabricInhouse,
    cuttingPending,
    sewingPending,
    readyToSend,
    readyPct,
    axisMax,
    axisTicks,
  };
}

export function reorderSampleItems(
  items: SampleItem[],
  draggedId: string,
  targetId: string,
): SampleItem[] {
  if (!draggedId || draggedId === targetId) return items;
  const fromIdx = items.findIndex((i) => i.id === draggedId);
  const toIdx = items.findIndex((i) => i.id === targetId);
  if (fromIdx === -1 || toIdx === -1) return items;
  const next = [...items];
  const [moved] = next.splice(fromIdx, 1);
  next.splice(toIdx, 0, moved);
  return next;
}

export interface ParsedRequisitionResult {
  newItems: SampleItem[];
  skippedCount: number;
  lastBrand: BrandId | null;
  lastCategory: CategoryId | null;
}

export function parseRequisitionRows(
  rows: unknown[][],
  existingItems: SampleItem[],
  actorName: string,
  timestamp = nowLocalInput(),
): ParsedRequisitionResult {
  let detectedBuyer = '';
  let detectedMerchandiser = '';
  let detectedDate = '';
  let headerIdx = -1;

  for (let r = 0; r < Math.min(rows.length, 20); r++) {
    const row = rows[r] || [];
    const rowStr = row.map((cell) => String(cell ?? '').trim()).join(' ');
    if (!detectedBuyer && /buyer\s*:/i.test(rowStr)) {
      const idx = row.findIndex((c) => /buyer\s*:/i.test(String(c ?? '')));
      detectedBuyer = String(row[idx + 1] || row[idx] || '')
        .replace(/buyer\s*:/i, '')
        .trim();
    }
    if (!detectedMerchandiser && /merchandiser\s*:/i.test(rowStr)) {
      const idx = row.findIndex((c) => /merchandiser\s*:/i.test(String(c ?? '')));
      detectedMerchandiser = String(row[idx + 1] || row[idx] || '')
        .replace(/merchandiser\s*:/i, '')
        .trim();
    }
    if (!detectedDate && /date\s*:/i.test(rowStr)) {
      const idx = row.findIndex((c) => /date\s*:/i.test(String(c ?? '')));
      detectedDate = normalizeExcelDate(row[idx + 1] || '');
    }
    const lowerCells = row.map((c) => String(c ?? '').toLowerCase().trim());
    if (
      lowerCells.some((c) => c === 'pc5' || c.includes('pc5')) &&
      lowerCells.some((c) => c === 'pc9' || c.includes('pc9'))
    ) {
      headerIdx = r;
      break;
    }
  }

  if (headerIdx === -1) {
    throw new Error('Could not locate a PC5 / PC9 header row in this file.');
  }

  const headers = (rows[headerIdx] || []).map((c) => String(c ?? '').toLowerCase().trim());
  const col = (patterns: string[]) =>
    headers.findIndex((h) => patterns.some((pattern) => h.includes(pattern)));

  const cPc5 = col(['pc5', 'style']);
  const cPc9 = col(['pc9', 'sku']);
  const cGender = col(['gender']);
  const cColor = col(['color', 'finish', 'wash']);
  const cFabric = col(['fabric', 'mill', 'fa']);
  const cType = col(['sample type', 'type', 'category']);
  const cSize = col(['size']);
  const cQty = col(['qty', 'quantity', 'pcs']);
  const cDeadline = col(['deadline', 'due', 'delivery', 'target']);
  const cBuyer = col(['buyer', 'brand']);
  const cMerch = col(['merchandiser', 'merch']);

  const existingKeys = new Set(
    existingItems.map((i) => `${i.brand}|${i.category}|${i.pc9.toLowerCase()}`),
  );

  const newItems: SampleItem[] = [];
  let skippedCount = 0;
  let lastBrand: BrandId | null = null;
  let lastCategory: CategoryId | null = null;
  let lastPc5 = '';
  let lastGender = '';
  let lastSampleType = '';
  let lastSize = '';
  let lastDeadline = '';

  for (let r = headerIdx + 1; r < rows.length; r++) {
    const row = rows[r] || [];
    const pc9 = cPc9 >= 0 ? String(row[cPc9] ?? '').trim() : '';
    const rawPc5 = cPc5 >= 0 ? String(row[cPc5] ?? '').trim() : '';
    if (!pc9 || /^total/i.test(pc9) || /^total/i.test(rawPc5)) continue;

    if (rawPc5) lastPc5 = rawPc5;
    const rawGender = cGender >= 0 ? String(row[cGender] ?? '').trim() : '';
    if (rawGender) lastGender = rawGender;
    const rawType = cType >= 0 ? String(row[cType] ?? '').trim() : '';
    if (rawType) lastSampleType = rawType;
    const rawSize = cSize >= 0 ? String(row[cSize] ?? '').trim() : '';
    if (rawSize) lastSize = rawSize;
    const rawDeadline = cDeadline >= 0 ? normalizeExcelDate(row[cDeadline]) : '';
    if (rawDeadline) lastDeadline = rawDeadline;

    const color = cColor >= 0 ? String(row[cColor] ?? '').trim() : 'TBD';
    const fabric = cFabric >= 0 ? String(row[cFabric] ?? '').trim() : '';
    const qtyVal = cQty >= 0 ? parseInt(String(row[cQty] ?? ''), 10) || 1 : 1;
    const rowBuyer = (cBuyer >= 0 ? String(row[cBuyer] ?? '').trim() : '') || detectedBuyer;
    const rowMerch = (cMerch >= 0 ? String(row[cMerch] ?? '').trim() : '') || detectedMerchandiser;

    const { brand, category } = detectBrandAndCategory(rowBuyer, lastSampleType);
    const dedupeKey = `${brand}|${category}|${pc9.toLowerCase()}`;
    if (existingKeys.has(dedupeKey)) {
      skippedCount++;
      continue;
    }
    existingKeys.add(dedupeKey);

    newItems.push({
      id: `imp_${Date.now()}_${r}_${Math.random().toString(36).slice(2, 6)}`,
      brand,
      category,
      pc5: lastPc5 || pc9.split('-')[0] || 'N/A',
      pc9,
      gender: lastGender || 'Men',
      color,
      fabric,
      faCode: extractFaCode(fabric),
      sampleType: lastSampleType || 'Development Sample',
      size: lastSize || '32X32',
      qty: qtyVal,
      deadline: lastDeadline || detectedDate || 'TBD',
      merchandiser: rowMerch || actorName,
      awbNumber: '',
      stages: buildEmptyStages(brand, category),
      lastUpdatedBy: actorName,
      lastUpdatedAt: timestamp,
    });
    lastBrand = brand;
    lastCategory = category;
  }

  return { newItems, skippedCount, lastBrand, lastCategory };
}

export function createSeedItems(): SampleItem[] {
  const make = (
    id: string,
    brand: BrandId,
    category: CategoryId,
    pc5: string,
    pc9: string,
    gender: string,
    color: string,
    fabric: string,
    sampleType: string,
    size: string,
    qty: number,
    deadline: string,
    merchandiser: string,
    doneIds: string[],
    awb = '',
  ): SampleItem => {
    const stages = buildEmptyStages(brand, category);
    const baseTime = '2026-04-08T09:30';
    for (const stageId of doneIds) {
      if (stages[stageId]) {
        stages[stageId] = { checked: true, date: baseTime, updatedBy: 'Ratul' };
      }
    }
    return {
      id,
      brand,
      category,
      pc5,
      pc9,
      gender,
      color,
      fabric,
      faCode: extractFaCode(fabric),
      sampleType,
      size,
      qty,
      deadline,
      merchandiser,
      awbNumber: awb,
      stages,
      lastUpdatedBy: 'Ratul',
      lastUpdatedAt: baseTime,
    };
  };

  return [
    make('lev-gen-1', 'levis', 'general', '0084U', '0084U-0016', 'Men', 'Pinstripe Dark Indigo', 'ARTISTIC MILLINERS — FA408486', 'H127 Dev Sample', '32X32', 4, '10-Apr-26', 'Ratul', ['fabric_inhouse', 'shrinkage_done', 'cutting_status']),
    make('lev-gen-2', 'levis', 'general', '0084V', '0084V-0033', 'Men', 'Light Indigo Rinse', 'ARTISTIC MILLINERS — FA408489', 'H127 Dev Sample', '32X32', 4, '10-Apr-26', 'Ratul', ['fabric_inhouse', 'shrinkage_done']),
    make('lev-gen-3', 'levis', 'general', '0084V', '0084V-0035', 'Men', 'Mid Indigo Stone', 'ARTISTIC MILLINERS — FA408489', 'H127 Dev Sample', '32X32', 4, '10-Apr-26', 'Ratul', ['fabric_inhouse']),
    make('lev-gen-4', 'levis', 'general', '0084V', '0084V-0036', 'Men', 'Dark Indigo Tint', 'ARTISTIC MILLINERS — FA408489', 'H127 Dev Sample', '32X32', 4, '10-Apr-26', 'Ratul', ['fabric_inhouse', 'shrinkage_done', 'cutting_status', 'sewing_input', 'sewing_output']),
    make('lev-gen-5', 'levis', 'general', '0084V', '0084V-0037', 'Men', 'Vintage Blue Cast', 'ARTISTIC MILLINERS — FA408489', 'H127 Dev Sample', '32X32', 4, '10-Apr-26', 'Ratul', []),

    make('lev-pro-1', 'levis', 'proto', 'A8492', 'A8492-0001', 'Women', 'Clean Black Overdye', 'PACIFIC JEANS — FA391042', 'On-Site Proto', '28X30', 3, '12-Apr-26', 'Ratul', ['fabric_inhouse', 'shrinkage_done', 'cutting_status', 'sewing_input']),

    make('lev-gll-1', 'levis', 'gll_lf_ms', '00501', '00501-3420', 'Men', 'Onewash Authentic', 'ARVIND MILLS — FA512900', 'GLL Sample', '32X32', 6, '14-Apr-26', 'Ratul', ['trim_card', 'sample_and_pattern', 'fabric_inhouse', 'shrinkage_done', 'cutting_status', 'sewing_input']),
    make('lev-gll-2', 'levis', 'gll_lf_ms', '00505', '00505-2811', 'Men', 'Medium Stonewash', 'ARTISTIC MILLINERS — FA408486', 'LF Sample', '32X32', 5, '14-Apr-26', 'Ratul', ['trim_card', 'fabric_inhouse', 'shrinkage_done']),
    make('lev-gll-3', 'levis', 'gll_lf_ms', '18881', '18881-0192', 'Women', 'Soft Vintage Rinse', 'SOORTY ENTERPRISES — FA442110', 'MS Sample', '27X30', 4, '15-Apr-26', 'Ratul', ['trim_card', 'sample_and_pattern', 'fabric_inhouse', 'shrinkage_done', 'cutting_status']),
    make('lev-gll-4', 'levis', 'gll_lf_ms', '18881', '18881-0195', 'Women', 'Raw Selvedge Dark', 'SOORTY ENTERPRISES — FA442110', 'GLL Sample', '27X30', 4, '15-Apr-26', 'Ratul', ['trim_card', 'sample_and_pattern', 'fabric_inhouse', 'shrinkage_done', 'cutting_status', 'sewing_input', 'sewing_output', 'wash_sent', 'wash_completed', 'wash_received', 'in_finishing', 'ready_for_review', 'fit_review', 'finish_review', 'ready_to_send']),

    make('orb-gen-1', 'orbico', 'general', 'ORB44', 'ORB44-0102', 'Men', 'Deep Indigo Enzyme', 'ENVOY TEXTILES — FA209311', 'Development Sample', '32X32', 3, '16-Apr-26', 'Sadia', ['fabric_inhouse', 'shrinkage_done']),
    make('orb-cs-1', 'orbico', 'cs_sms', 'ORB51', 'ORB51-0041', 'Men', 'Mid Blue Whisker', 'HA-MEEM DENIM — FA219844', 'CS/SMS Sample', '32X32', 8, '18-Apr-26', 'Sadia', ['fabric_inhouse', 'shrinkage_done', 'cutting_status', 'sewing_input', 'sewing_output', 'wash_sent']),

    make('liv-gen-1', 'liverpool', 'general', 'LIV88', 'LIV88-0204', 'Women', 'Classic Rinse Indigo', 'AMBER DENIM — FA331088', 'Test Sample', '28X30', 2, '17-Apr-26', 'Tanvir', ['fabric_inhouse', 'shrinkage_done', 'cutting_status', 'sewing_input', 'sewing_output', 'wash_sent', 'wash_completed', 'wash_received', 'in_finishing', 'ready_for_review', 'ready_to_send', 'sending_date', 'awb'], 'DHL-88492011'),
  ];
}
