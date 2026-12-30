import type {
  BrandDefinition,
  BrandId,
  CategoryId,
  GllMetric,
  ItemProgress,
  OrganizeMode,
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

export type GllLfCopyType = 'standard' | 'gd_pd_copy' | 'cluster_copy';

export function detectGllLfCopyType(text?: string): GllLfCopyType {
  const raw = String(text ?? '')
    .replace(/[_/.-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!raw) return 'standard';
  if (/\bgd\s*pd\s*copy\b|\bpd\s*copy\b|\bgd\s*pd\b/i.test(raw)) {
    return 'gd_pd_copy';
  }
  if (/\bcluster\s*copy\b|\bcluster\b/i.test(raw)) {
    return 'cluster_copy';
  }
  return 'standard';
}

export function getGllLfCopyLabel(copyType: GllLfCopyType): string {
  if (copyType === 'gd_pd_copy') return 'GD PD Copy';
  if (copyType === 'cluster_copy') return 'Cluster Copy';
  return 'Standard';
}

export function isGllOrLfSampleType(sampleType?: string): boolean {
  const raw = String(sampleType ?? '');
  return /\bgll\b|\blf\b|\bline\s*finish\b/i.test(raw);
}

export function isMsSampleType(sampleType?: string): boolean {
  const raw = String(sampleType ?? '');
  if (isGllOrLfSampleType(raw)) {
    return false;
  }
  return /\bms\b|\bmerchant(?:ising)?\b/i.test(raw);
}

export function resolveSampleCopyType(
  item: Pick<SampleItem, 'brand' | 'category' | 'sampleType'>,
): GllLfCopyType {
  if (item.brand !== 'levis' || item.category !== 'gll_lf_ms') {
    return 'standard';
  }
  if (isMsSampleType(item.sampleType)) {
    return 'cluster_copy';
  }
  if (!isGllOrLfSampleType(item.sampleType)) {
    return 'standard';
  }
  return detectGllLfCopyType(item.sampleType);
}

export function applyCopyTypeToSampleType(
  sampleType: string,
  copyType: GllLfCopyType,
): string {
  const base = String(sampleType || '')
    .replace(/\s*[-–—(/]*\s*(?:gd\s*[-/_]?\s*pd\s*copy|cluster\s*copy|gd\s*[-/_]?\s*pd)\s*[)]*/gi, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/[-–—/\s]+$/, '')
    .trim();
  const resolvedBase = base || 'GLL Sample';
  if (isMsSampleType(resolvedBase)) {
    return `${resolvedBase} — Cluster Copy`.slice(0, 80);
  }
  if (!isGllOrLfSampleType(resolvedBase) || copyType === 'standard') {
    return resolvedBase.slice(0, 80);
  }
  return `${resolvedBase} — ${getGllLfCopyLabel(copyType)}`.slice(0, 80);
}

export function buildSampleIdentityKey(
  brand: BrandId,
  category: CategoryId,
  pc9: string,
  sampleType?: string,
): string {
  const normalizedPc9 = String(pc9 || '').trim().toLowerCase();
  if (brand === 'levis' && category === 'gll_lf_ms') {
    const rawType = String(sampleType || '');
    const copyType = isMsSampleType(rawType)
      ? 'cluster_copy'
      : isGllOrLfSampleType(rawType)
        ? detectGllLfCopyType(rawType)
        : 'standard';
    const hasGll = /\bgll\b/i.test(rawType);
    const hasLf = /\blf\b|\bline\s*finish\b/i.test(rawType);
    const family = hasGll && hasLf ? 'gll_lf' : hasLf ? 'lf' : hasGll ? 'gll' : 'ms';
    return `${brand}|${category}|${family}|${copyType}|${normalizedPc9}`;
  }
  return `${brand}|${category}|${normalizedPc9}`;
}

export const STAGES_GLL_LF_MS: StageDefinition[] = [
  { id: 'trim_card', label: 'Trim Card' },
  { id: 'sample_and_pattern', label: 'Sample & Pattern' },
  {
    id: 'fabric_inhouse',
    label: 'Fabric In-House',
    subShrinkageStageId: 'shrinkage_done',
  },
  { id: 'shrinkage_done', label: 'Shrinkage Done' },
  { id: 'cutting_plan', label: 'Cutting Plan' },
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
  {
    id: 'sending_date',
    label: 'Sending Date',
    subAwbStageId: 'awb',
    hasRemarks: true,
  },
  { id: 'awb', label: 'AWB / Sent', isAwb: true, hasRemarks: true },
];

export const STAGES_STANDARD: StageDefinition[] = STAGES_EXTENDED.filter(
  (stage) => stage.id !== 'fit_review' && stage.id !== 'finish_review',
);

export const STAGES_GENERAL_NO_AWB: StageDefinition[] = STAGES_STANDARD.filter(
  (stage) => stage.id !== 'awb',
);

const GENERAL_SEALER_FIT_BRANDS = new Set<BrandId>(['levis', 'orbico', 'liverpool']);

export function isGeneralSealerOrFitSample(
  brand: BrandId,
  category: CategoryId,
  sampleType?: string,
): boolean {
  if (!GENERAL_SEALER_FIT_BRANDS.has(brand) || category !== 'general') {
    return false;
  }
  return /\b(?:sealer|seal|fit)\b/i.test(String(sampleType || ''));
}

export function isGeneralNoAwbSample(
  brand: BrandId,
  category: CategoryId,
  sampleType?: string,
): boolean {
  if (!GENERAL_SEALER_FIT_BRANDS.has(brand) || category !== 'general') {
    return false;
  }
  if (isGeneralSealerOrFitSample(brand, category, sampleType)) {
    return false;
  }
  const raw = String(sampleType || '').trim();
  if (!raw) return false;
  return /\bmerchant(?:ising)?\b|\bmerch\b|\bre[\s-]*test(?:ing)?\b|\btest(?:ing)?\b|\bdev(?:elopment)?\b|\bsample[\s-]*copy\b|\bcounter\b/i.test(
    raw,
  );
}

export function hasAwbWorkflow(
  brand: BrandId,
  category: CategoryId,
  sampleType?: string,
): boolean {
  return !isGeneralNoAwbSample(brand, category, sampleType);
}

export const STAGES_GENERAL_SEALER_FIT_PRE_REVIEW: StageDefinition[] = [
  { id: 'fabric_inhouse', label: 'Fabric In-House' },
  { id: 'cutting_status', label: 'Cutting Complete' },
  { id: 'sewing_input', label: 'Sewing Input' },
  { id: 'sewing_output', label: 'Sewing Complete' },
  { id: 'wash_sent', label: 'Wash Sent' },
  { id: 'wash_completed', label: 'Wash Completed' },
  { id: 'wash_received', label: 'Wash Received' },
  { id: 'in_finishing', label: 'In Finishing' },
  { id: 'ready_for_review', label: 'Ready for Review' },
  {
    id: 'fit_finish_review',
    label: 'Fit / Finish Review',
    isReviewDecision: true,
    hasRemarks: true,
  },
];

export const STAGES_GENERAL_SEALER_FIT_POST_APPROVAL: StageDefinition[] = [
  { id: 'ready_to_send', label: 'Ready to Send' },
  {
    id: 'sending_date',
    label: 'Sending Date',
    subAwbStageId: 'awb',
    hasRemarks: true,
  },
  { id: 'awb', label: 'AWB / Sent', isAwb: true, hasRemarks: true },
];

export const STAGES_GENERAL_SEALER_FIT_ALL: StageDefinition[] = [
  ...STAGES_GENERAL_SEALER_FIT_PRE_REVIEW,
  ...STAGES_GENERAL_SEALER_FIT_POST_APPROVAL,
];

const PROTO_REVIEW_BRANDS = new Set<BrandId>(['levis', 'orbico', 'liverpool']);

export function isProtoReviewSample(
  brand: BrandId,
  category: CategoryId,
  sampleType?: string,
): boolean {
  if (!PROTO_REVIEW_BRANDS.has(brand) || category !== 'proto') {
    return false;
  }
  const raw = String(sampleType ?? '').trim();
  if (!raw) {
    return true;
  }
  return /on[\s-]*site|\b(?:proto|porto|first|1st)\b/i.test(raw);
}

export const STAGES_PROTO_PRE_REVIEW: StageDefinition[] = [
  { id: 'fabric_inhouse', label: 'Fabric In-House' },
  { id: 'shrinkage_done', label: 'Shrinkage Done' },
  { id: 'cutting_status', label: 'Cutting Complete' },
  { id: 'sewing_input', label: 'Sewing Input' },
  { id: 'sewing_output', label: 'Sewing Complete' },
  { id: 'wash_sent', label: 'Wash Sent' },
  { id: 'wash_completed', label: 'Wash Completed' },
  { id: 'wash_received', label: 'Wash Received' },
  { id: 'in_finishing', label: 'In Finishing' },
  { id: 'ready_for_review', label: 'Ready for Review' },
  {
    id: 'fit_review',
    label: 'Fit Review',
    isReviewDecision: true,
    hasRemarks: true,
  },
];

export const STAGES_PROTO_REWORK: StageDefinition[] = [
  { id: 're_sewing', label: 'Resewing', isRework: true },
  { id: 're_wash_sent', label: 'Wash Sent (Rework)', isRework: true },
  { id: 're_wash_received', label: 'Wash Received (Rework)', isRework: true },
  { id: 're_finishing', label: 'Finishing (Rework)', isRework: true },
  { id: 're_ready_for_review', label: 'Ready for Review (Rework)', isRework: true },
  { id: 're_fit_approved', label: 'Fit Approved', isRework: true },
];

export const STAGES_PROTO_POST_APPROVAL: StageDefinition[] = [
  { id: 'ready_to_send', label: 'Ready to Send' },
  {
    id: 'sending_date',
    label: 'Sending Date',
    subAwbStageId: 'awb',
    hasRemarks: true,
  },
  { id: 'awb', label: 'AWB / Sent', isAwb: true, hasRemarks: true },
];

export const STAGES_PROTO_DIRECT_APPROVED: StageDefinition[] = [
  ...STAGES_PROTO_PRE_REVIEW,
  ...STAGES_PROTO_POST_APPROVAL,
];

export const STAGES_PROTO_REJECTED_REWORK: StageDefinition[] = [
  ...STAGES_PROTO_PRE_REVIEW,
  ...STAGES_PROTO_REWORK,
];

export const STAGES_PROTO_ALL: StageDefinition[] = [
  ...STAGES_PROTO_PRE_REVIEW,
  ...STAGES_PROTO_REWORK,
  ...STAGES_PROTO_POST_APPROVAL,
];

export const STAGES_GLL_LF_GD_PD_PRE_REVIEW: StageDefinition[] = [
  {
    id: 'fabric_inhouse',
    label: 'Fabric In-House',
    subShrinkageStageId: 'shrinkage_done',
  },
  { id: 'shrinkage_done', label: 'Shrinkage Done' },
  { id: 'cutting_plan', label: 'Cutting Plan' },
  { id: 'cutting_status', label: 'Cutting Complete' },
  { id: 'sewing_input', label: 'Sewing Input' },
  { id: 'sewing_output', label: 'Sewing Complete' },
  { id: 'wash_sent', label: 'Wash Sent' },
  { id: 'wash_completed', label: 'Wash Completed' },
  { id: 'wash_received', label: 'Wash Received' },
  { id: 'in_finishing', label: 'In Finishing' },
  { id: 'ready_for_review', label: 'Ready for Review' },
  {
    id: 'fit_review',
    label: 'Fit Review',
    isReviewDecision: true,
    hasRemarks: true,
  },
];

export const STAGES_GLL_LF_GD_PD_DIRECT_APPROVED: StageDefinition[] = [
  ...STAGES_GLL_LF_GD_PD_PRE_REVIEW,
  ...STAGES_PROTO_POST_APPROVAL,
];

export const STAGES_GLL_LF_GD_PD_REJECTED_REWORK: StageDefinition[] = [
  ...STAGES_GLL_LF_GD_PD_PRE_REVIEW,
  ...STAGES_PROTO_REWORK,
];

// Exactly 21 stages (11 pre-review w/ Shrinkage Done nested under Fabric In-House & Cutting Plan + Fit Review + 6 rework + 3 dispatch)
export const STAGES_GLL_LF_GD_PD_ALL: StageDefinition[] = [
  ...STAGES_GLL_LF_GD_PD_PRE_REVIEW,
  ...STAGES_PROTO_REWORK,
  ...STAGES_PROTO_POST_APPROVAL,
];

// Cluster Copy (GLL/LF) and MS Sampling (always Cluster Copy): NO Fit Review, NO Finish Review, NO rework
export const STAGES_GLL_LF_MS_CLUSTER_NO_REVIEW: StageDefinition[] = [
  { id: 'trim_card', label: 'Trim Card' },
  { id: 'sample_and_pattern', label: 'Sample & Pattern' },
  {
    id: 'fabric_inhouse',
    label: 'Fabric In-House',
    subShrinkageStageId: 'shrinkage_done',
  },
  { id: 'shrinkage_done', label: 'Shrinkage Done' },
  { id: 'cutting_plan', label: 'Cutting Plan' },
  { id: 'cutting_status', label: 'Cutting Complete' },
  { id: 'sewing_input', label: 'Sewing Input' },
  { id: 'sewing_output', label: 'Sewing Complete' },
  { id: 'wash_sent', label: 'Wash Sent' },
  { id: 'wash_completed', label: 'Wash Completed' },
  { id: 'wash_received', label: 'Wash Received' },
  { id: 'in_finishing', label: 'In Finishing' },
  { id: 'ready_for_review', label: 'Ready for Review' },
  { id: 'ready_to_send', label: 'Ready to Send' },
  {
    id: 'sending_date',
    label: 'Sending Date',
    subAwbStageId: 'awb',
    hasRemarks: true,
  },
  { id: 'awb', label: 'AWB / Sent', isAwb: true, hasRemarks: true },
];

export const STAGES_SMS_PRE_REVIEW: StageDefinition[] = [
  {
    id: 'fabric_inhouse',
    label: 'Fabric In-House',
    subShrinkageStageId: 'shrinkage_done',
  },
  { id: 'shrinkage_done', label: 'Shrinkage Done' },
  { id: 'cutting_status', label: 'Cutting Complete' },
  { id: 'sewing_input', label: 'Sewing Input' },
  { id: 'sewing_output', label: 'Sewing Complete' },
  { id: 'wash_sent', label: 'Wash Sent' },
  { id: 'wash_completed', label: 'Wash Completed' },
  { id: 'wash_received', label: 'Wash Received' },
  { id: 'in_finishing', label: 'In Finishing' },
  { id: 'ready_for_review', label: 'Ready for Review' },
  { id: 'finish_review', label: 'Finish Review' },
  {
    id: 'fit_review',
    label: 'Fit Review',
    isReviewDecision: true,
    hasRemarks: true,
  },
];

export const STAGES_SMS_DIRECT_APPROVED: StageDefinition[] = [
  ...STAGES_SMS_PRE_REVIEW,
  ...STAGES_PROTO_POST_APPROVAL,
];

export const STAGES_SMS_REJECTED_REWORK: StageDefinition[] = [
  ...STAGES_SMS_PRE_REVIEW,
  ...STAGES_PROTO_REWORK,
];

export const STAGES_SMS_ALL: StageDefinition[] = [
  ...STAGES_SMS_PRE_REVIEW,
  ...STAGES_PROTO_REWORK,
  ...STAGES_PROTO_POST_APPROVAL,
];

export function isGllLfGdPdReviewSample(
  brand: BrandId,
  category: CategoryId,
  sampleType?: string,
): boolean {
  if (brand !== 'levis' || category !== 'gll_lf_ms') {
    return false;
  }
  return isGllOrLfSampleType(sampleType) && detectGllLfCopyType(sampleType) === 'gd_pd_copy';
}

export function isGllLfMsClusterSample(
  brand: BrandId,
  category: CategoryId,
  sampleType?: string,
): boolean {
  if (brand !== 'levis' || category !== 'gll_lf_ms') {
    return false;
  }
  if (isMsSampleType(sampleType)) {
    return true;
  }
  return isGllOrLfSampleType(sampleType) && detectGllLfCopyType(sampleType) === 'cluster_copy';
}

export function isSmsReviewSample(
  brand: BrandId,
  category: CategoryId,
  sampleType?: string,
): boolean {
  if ((brand !== 'orbico' && brand !== 'liverpool') || category !== 'cs_sms') {
    return false;
  }
  const raw = String(sampleType ?? '').trim();
  if (!raw) return false;
  return /\bsms\b|\bsalesman\b/i.test(raw);
}

export function hasFitReworkReviewWorkflow(
  brand: BrandId,
  category: CategoryId,
  sampleType?: string,
): boolean {
  return (
    isProtoReviewSample(brand, category, sampleType) ||
    isGllLfGdPdReviewSample(brand, category, sampleType) ||
    isSmsReviewSample(brand, category, sampleType)
  );
}

export function getAllPossibleStagesFor(
  brand: BrandId,
  category: CategoryId,
  sampleType?: string,
): StageDefinition[] {
  if (isGeneralSealerOrFitSample(brand, category, sampleType)) {
    return STAGES_GENERAL_SEALER_FIT_ALL;
  }
  if (isGeneralNoAwbSample(brand, category, sampleType)) {
    return STAGES_GENERAL_NO_AWB;
  }
  if (isProtoReviewSample(brand, category, sampleType)) {
    return STAGES_PROTO_ALL;
  }
  if (isGllLfGdPdReviewSample(brand, category, sampleType)) {
    return STAGES_GLL_LF_GD_PD_ALL;
  }
  if (isGllLfMsClusterSample(brand, category, sampleType)) {
    return STAGES_GLL_LF_MS_CLUSTER_NO_REVIEW;
  }
  if (isSmsReviewSample(brand, category, sampleType)) {
    return STAGES_SMS_ALL;
  }
  return getStagesFor(brand, category);
}

export function getStagesFor(
  brand: BrandId,
  category: CategoryId,
  sampleType?: string,
  stages?: Record<string, StageProgressEntry>,
): StageDefinition[] {
  if (brand === 'levis' && category === 'gll_lf_ms') {
    if (isGllLfGdPdReviewSample(brand, category, sampleType)) {
      if (!stages) {
        return STAGES_GLL_LF_GD_PD_ALL;
      }
      const outcome = stages.fit_review?.outcome;
      if (outcome === 'approved') {
        return STAGES_GLL_LF_GD_PD_DIRECT_APPROVED;
      }
      if (outcome === 'rejected') {
        if (stages.re_fit_approved?.checked) {
          return STAGES_GLL_LF_GD_PD_ALL;
        }
        return STAGES_GLL_LF_GD_PD_REJECTED_REWORK;
      }
      return STAGES_GLL_LF_GD_PD_PRE_REVIEW;
    }
    if (isGllLfMsClusterSample(brand, category, sampleType)) {
      return STAGES_GLL_LF_MS_CLUSTER_NO_REVIEW;
    }
    return STAGES_GLL_LF_MS;
  }
  if (isSmsReviewSample(brand, category, sampleType)) {
    if (!stages) {
      return STAGES_SMS_ALL;
    }
    const outcome = stages.fit_review?.outcome;
    if (outcome === 'approved') {
      return STAGES_SMS_DIRECT_APPROVED;
    }
    if (outcome === 'rejected') {
      if (stages.re_fit_approved?.checked) {
        return STAGES_SMS_ALL;
      }
      return STAGES_SMS_REJECTED_REWORK;
    }
    return STAGES_SMS_PRE_REVIEW;
  }
  if (isProtoReviewSample(brand, category, sampleType)) {
    if (!stages) {
      return STAGES_PROTO_ALL;
    }
    const outcome = stages.fit_review?.outcome;
    if (outcome === 'approved') {
      return STAGES_PROTO_DIRECT_APPROVED;
    }
    if (outcome === 'rejected') {
      if (stages.re_fit_approved?.checked) {
        return STAGES_PROTO_ALL;
      }
      return STAGES_PROTO_REJECTED_REWORK;
    }
    return STAGES_PROTO_PRE_REVIEW;
  }
  if (brand === 'levis' && category === 'proto') {
    return STAGES_EXTENDED;
  }
  if (isGeneralSealerOrFitSample(brand, category, sampleType)) {
    if (!stages) {
      return STAGES_GENERAL_SEALER_FIT_ALL;
    }
    if (stages.fit_finish_review?.outcome === 'approved') {
      return STAGES_GENERAL_SEALER_FIT_ALL;
    }
    return STAGES_GENERAL_SEALER_FIT_PRE_REVIEW;
  }
  if (isGeneralNoAwbSample(brand, category, sampleType)) {
    return STAGES_GENERAL_NO_AWB;
  }
  return STAGES_STANDARD;
}

export function buildEmptyStages(
  brand: BrandId,
  category: CategoryId,
  sampleType?: string,
): Record<string, StageProgressEntry> {
  const stages: Record<string, StageProgressEntry> = {};
  for (const stage of getAllPossibleStagesFor(brand, category, sampleType)) {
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
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return val.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: '2-digit',
    });
  }
  if (typeof val === 'number' && val > 20000 && val < 70000) {
    const dt = new Date(Math.round((val - 25569) * 86400 * 1000));
    return dt.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: '2-digit',
    });
  }
  const str = String(val).trim();
  if (/^\d{5}$/.test(str)) {
    const serial = Number(str);
    if (serial > 20000 && serial < 70000) {
      const dt = new Date(Math.round((serial - 25569) * 86400 * 1000));
      return dt.toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: '2-digit',
      });
    }
  }
  return str;
}

export function parseQtyValue(val: unknown): number {
  if (typeof val === 'number' && Number.isFinite(val)) {
    return Math.max(1, Math.min(100000, Math.round(val)));
  }
  const match = String(val ?? '').match(/\d+/);
  if (!match) return 1;
  const parsed = parseInt(match[0], 10);
  if (Number.isNaN(parsed) || parsed < 1) return 1;
  return Math.min(100000, parsed);
}

export function mergeStagesForCategory(
  brand: BrandId,
  category: CategoryId,
  existingStages?: Record<string, StageProgressEntry>,
  sampleType?: string,
): Record<string, StageProgressEntry> {
  const base = buildEmptyStages(brand, category, sampleType);
  if (!existingStages) return base;
  for (const stageId of Object.keys(base)) {
    const prev = existingStages[stageId];
    if (prev) {
      const merged: StageProgressEntry = {
        checked: Boolean(prev.checked),
        date: prev.date || '',
        updatedBy: prev.updatedBy || '',
      };
      if (prev.outcome === 'approved' || prev.outcome === 'rejected') {
        merged.outcome = prev.outcome;
      }
      if (prev.remarks && prev.remarks.trim()) {
        merged.remarks = prev.remarks.trim();
      }
      base[stageId] = merged;
    }
  }
  return base;
}

export function detectBrandAndCategory(
  buyerText: string,
  sampleTypeText: string,
  explicitCategoryText = '',
): { brand: BrandId; category: CategoryId } {
  const b = String(buyerText || '').toLowerCase();
  const s = String(sampleTypeText || '').toLowerCase();
  const c = String(explicitCategoryText || '').toLowerCase();
  const combined = `${c} ${s}`.trim();

  let brand: BrandId = 'levis';
  if (/\borbico\b/i.test(b) || b.includes('orbico')) brand = 'orbico';
  else if (/\bliverpool\b/i.test(b) || b.includes('liverpool')) brand = 'liverpool';
  else brand = 'levis';

  let category: CategoryId = 'general';
  if (brand === 'levis') {
    if (/\b(gll|lf|ms|merch(?:ant|andising)?)\b/i.test(combined)) {
      category = 'gll_lf_ms';
    } else if (/\b(proto|on-?site)\b/i.test(combined)) {
      category = 'proto';
    } else {
      category = 'general';
    }
  } else {
    if (/\b(cs|sms|salesman)\b/i.test(combined)) {
      category = 'cs_sms';
    } else if (/\bproto\b/i.test(combined)) {
      category = 'proto';
    } else {
      category = 'general';
    }
  }

  return { brand, category };
}

export function isSampleRejected(
  item: Pick<SampleItem, 'brand' | 'category' | 'sampleType' | 'stages'>,
): boolean {
  return (
    isGeneralSealerOrFitSample(item.brand, item.category, item.sampleType) &&
    item.stages?.fit_finish_review?.outcome === 'rejected'
  );
}

export function isSampleCompleted(
  item: Pick<SampleItem, 'brand' | 'category' | 'sampleType' | 'stages'>,
): boolean {
  if (isSampleRejected(item)) return false;
  const stages = getStagesFor(item.brand, item.category, item.sampleType, item.stages);
  const done = stages.filter((stage) => item.stages?.[stage.id]?.checked).length;
  return stages.length > 0 && done === stages.length;
}

export function getItemProgress(item: SampleItem): ItemProgress {
  const stages = getStagesFor(item.brand, item.category, item.sampleType, item.stages);
  const done = stages.filter((stage) => item.stages?.[stage.id]?.checked).length;
  const total = stages.length;
  const pct = total ? Math.round((done / total) * 100) : 0;
  return { done, total, pct };
}

export function getNextStage(item: SampleItem): StageDefinition | null {
  if (isSampleRejected(item)) {
    return null;
  }
  const stages = getStagesFor(item.brand, item.category, item.sampleType, item.stages);
  return stages.find((stage) => !item.stages?.[stage.id]?.checked) || null;
}

export interface SampleTypeFilterOption {
  key: string;
  label: string;
  count: number;
}

interface SampleTypePreset {
  key: string;
  label: string;
  pattern: RegExp;
}

const SAMPLE_TYPE_PRESETS_BY_CATEGORY: Record<CategoryId, SampleTypePreset[]> = {
  general: [
    { key: 'merchant', label: 'Merchant Sample', pattern: /\bmerchant(?:ising)?\b|\bmerch\b/i },
    { key: 'test', label: 'Test Sample', pattern: /\btest(?:ing)?\b/i },
    { key: 'retest', label: 'Retest Sample', pattern: /\bre[\s-]*test(?:ing)?\b/i },
    { key: 'sealer', label: 'Sealer Sample', pattern: /\bsealer\b|\bseal\b/i },
    { key: 'fit', label: 'Fit Sample', pattern: /\bfit\b/i },
    { key: 'development', label: 'Development Sample', pattern: /\bdev(?:elopment)?\b/i },
    { key: 'sample_copy', label: 'Sample Copy', pattern: /\bsample[\s-]*copy\b/i },
    { key: 'counter', label: 'Counter Sample', pattern: /\bcounter\b/i },
  ],
  proto: [
    { key: 'onsite_proto', label: 'Onsite Proto', pattern: /on[\s-]*site/i },
    { key: 'first_proto', label: '1st / First Proto', pattern: /\b(?:1st|first)\b/i },
  ],
  gll_lf_ms: [
    { key: 'gll', label: 'GLL', pattern: /\bgll\b/i },
    {
      key: 'gll_gd_pd',
      label: 'GLL — GD PD Copy',
      pattern: /(?=.*\bgll\b)(?=.*(?:\bgd\s*[-/_]?\s*pd\s*copy\b|\bpd\s*copy\b|\bgd\s*[-/_]?\s*pd\b))/i,
    },
    {
      key: 'gll_cluster',
      label: 'GLL — Cluster Copy',
      pattern: /(?=.*\bgll\b)(?=.*\bcluster\b)/i,
    },
    { key: 'lf', label: 'LF', pattern: /\blf\b|\bline\s*finish\b/i },
    {
      key: 'lf_gd_pd',
      label: 'LF — GD PD Copy',
      pattern: /(?=.*(?:\blf\b|\bline\s*finish\b))(?=.*(?:\bgd\s*[-/_]?\s*pd\s*copy\b|\bpd\s*copy\b|\bgd\s*[-/_]?\s*pd\b))/i,
    },
    {
      key: 'lf_cluster',
      label: 'LF — Cluster Copy',
      pattern: /(?=.*(?:\blf\b|\bline\s*finish\b))(?=.*\bcluster\b)/i,
    },
    { key: 'ms', label: 'MS (Cluster Copy)', pattern: /\bms\b|\bmerchant(?:ising)?\b/i },
    {
      key: 'gd_pd_copy',
      label: 'GD PD Copy',
      pattern: /(?=.*(?:\bgll\b|\blf\b|\bline\s*finish\b))(?=.*(?:\bgd\s*[-/_]?\s*pd\s*copy\b|\bpd\s*copy\b|\bgd\s*[-/_]?\s*pd\b))/i,
    },
    {
      key: 'cluster_copy',
      label: 'Cluster Copy',
      pattern: /(?:\bcluster\b|\bms\b|\bmerchant(?:ising)?\b)/i,
    },
  ],
  cs_sms: [
    { key: 'cs', label: 'CS Sample', pattern: /\bcs\b/i },
    { key: 'sms', label: 'SMS Sample', pattern: /\bsms\b|\bsalesman\b/i },
  ],
};

export function matchesSampleTypeFilter(
  sampleTypeRaw: string,
  category: CategoryId,
  filterKey: string,
): boolean {
  if (!filterKey || filterKey === 'all') return true;
  const raw = String(sampleTypeRaw || '').trim();
  const normalized = raw.toLowerCase();

  if (filterKey.startsWith('exact:')) {
    return normalized === filterKey.slice('exact:'.length);
  }

  const presets = SAMPLE_TYPE_PRESETS_BY_CATEGORY[category] || [];
  const preset = presets.find((p) => p.key === filterKey);
  if (preset) {
    return preset.pattern.test(raw);
  }

  return normalized === filterKey.toLowerCase();
}

export function getSampleTypeFilterOptions(
  items: SampleItem[],
  brand: BrandId,
  category: CategoryId,
): SampleTypeFilterOption[] {
  const scoped = items.filter((item) => item.brand === brand && item.category === category);
  const presets = SAMPLE_TYPE_PRESETS_BY_CATEGORY[category] || [];

  const options: SampleTypeFilterOption[] = [
    { key: 'all', label: 'All Types', count: scoped.length },
  ];

  for (const preset of presets) {
    const count = scoped.filter((item) => preset.pattern.test(String(item.sampleType || ''))).length;
    options.push({ key: preset.key, label: preset.label, count });
  }

  const extraMap = new Map<string, { label: string; count: number }>();
  for (const item of scoped) {
    const raw = String(item.sampleType || '').trim();
    if (!raw) continue;
    const matchedAnyPreset = presets.some((preset) => preset.pattern.test(raw));
    if (matchedAnyPreset) continue;
    const norm = raw.toLowerCase();
    const existing = extraMap.get(norm);
    if (existing) {
      existing.count += 1;
    } else {
      extraMap.set(norm, { label: raw, count: 1 });
    }
  }

  const extras = Array.from(extraMap.entries())
    .sort((a, b) => a[1].label.localeCompare(b[1].label, undefined, { numeric: true, sensitivity: 'base' }))
    .map(([norm, info]) => ({
      key: `exact:${norm}`,
      label: info.label,
      count: info.count,
    }));

  return [...options, ...extras];
}

export const DEFAULT_SEASON_PRESETS = ['H126', 'H226', 'H127', 'H227'] as const;

export interface SeasonFilterOption {
  key: string;
  label: string;
  count: number;
}

export function normalizeSeasonLabel(raw: string): string {
  const cleaned = String(raw || '').trim().replace(/\s+/g, ' ');
  if (!cleaned) return '';

  const halfYearMatch = cleaned.match(/^(h\s*[12])[\s/-]*(20)?(\d{2})$/i);
  if (halfYearMatch) {
    const half = halfYearMatch[1].replace(/\s+/g, '').toUpperCase();
    const yr = halfYearMatch[3];
    return `${half}${yr}`.slice(0, 40);
  }

  const alphaYearMatch = cleaned.match(/^(ss|fw|fa|sp|su|ho|aw)[\s/-]*(20)?(\d{2})$/i);
  if (alphaYearMatch) {
    const code = alphaYearMatch[1].toUpperCase();
    const yr = alphaYearMatch[3];
    return `${code}${yr}`.slice(0, 40);
  }

  return cleaned.slice(0, 40);
}

export function extractSeasonCode(text: string): string {
  const raw = String(text || '').trim();
  if (!raw) return '';

  const halfMatch = raw.match(/(?:^|[^a-z0-9])(h\s*[12])[\s/_-]*(?:20)?(\d{2})(?=[^a-z0-9]|$)/i);
  if (halfMatch) {
    return `${halfMatch[1].replace(/\s+/g, '').toUpperCase()}${halfMatch[2]}`;
  }

  const alphaMatch = raw.match(/(?:^|[^a-z0-9])(ss|fw|fa|sp|su|ho|aw)[\s/_-]*(?:20)?(\d{2})(?=[^a-z0-9]|$)/i);
  if (alphaMatch) {
    return `${alphaMatch[1].toUpperCase()}${alphaMatch[2]}`;
  }

  return '';
}

export function resolveSampleSeason(
  item: Pick<SampleItem, 'season' | 'sampleType'>,
): string {
  const explicit = normalizeSeasonLabel(item.season || '');
  if (explicit) return explicit;
  return extractSeasonCode(item.sampleType || '');
}

export function getSeasonFilterOptions(
  items: SampleItem[],
  brand: BrandId,
  category: CategoryId,
): SeasonFilterOption[] {
  const scoped = items.filter((item) => item.brand === brand && item.category === category);
  const counts = new Map<string, { label: string; count: number }>();

  for (const item of scoped) {
    const season = resolveSampleSeason(item);
    if (!season) continue;
    const key = season.toUpperCase();
    const existing = counts.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      counts.set(key, { label: season, count: 1 });
    }
  }

  const options: SeasonFilterOption[] = [
    { key: 'all', label: 'All Seasons', count: scoped.length },
  ];

  const seenKeys = new Set<string>();
  for (const preset of DEFAULT_SEASON_PRESETS) {
    const key = preset.toUpperCase();
    seenKeys.add(key);
    const entry = counts.get(key);
    options.push({
      key: preset,
      label: preset,
      count: entry?.count ?? 0,
    });
  }

  const extras = Array.from(counts.entries())
    .filter(([key]) => !seenKeys.has(key))
    .sort((a, b) =>
      a[1].label.localeCompare(b[1].label, undefined, {
        numeric: true,
        sensitivity: 'base',
      }),
    )
    .map(([, entry]) => ({
      key: entry.label,
      label: entry.label,
      count: entry.count,
    }));

  return [...options, ...extras];
}

export interface StatusFilterOption {
  key: StatusFilter;
  label: string;
  count: number;
  group: 'all' | 'overall' | 'stage';
}

const STAGE_FILTER_LABELS: Record<string, string> = {
  trim_card: 'Trim Card',
  sample_and_pattern: 'Sample & Pattern',
  fabric_inhouse: 'Fabric In-House',
  shrinkage_done: 'Shrinkage Done',
  cutting_plan: 'Cutting Plan',
  cutting_status: 'Cutting Complete',
  sewing_input: 'Sewing Input',
  sewing_output: 'Sewing Complete',
  wash_sent: 'Wash Sent',
  wash_completed: 'Wash Completed',
  wash_received: 'Wash Received',
  in_finishing: 'In Finishing',
  ready_for_review: 'Ready for Review',
  fit_finish_review: 'Fit / Finish Review',
  fit_review: 'Fit Review',
  finish_review: 'Finish Review',
  re_sewing: 'Resewing',
  re_wash_sent: 'Wash Sent (Rework)',
  re_wash_received: 'Wash Received (Rework)',
  re_finishing: 'Finishing (Rework)',
  re_ready_for_review: 'Ready for Review (Rework)',
  re_fit_approved: 'Fit Approved',
  ready_to_send: 'Ready to Send',
  sending_date: 'Sending Date',
  awb: 'AWB / Sent',
};

export function getStatusFilterOptions(
  items: SampleItem[],
  brand: BrandId,
  category: CategoryId,
): StatusFilterOption[] {
  const scoped = items.filter((item) => item.brand === brand && item.category === category);
  let inProgressCount = 0;
  let pendingCount = 0;
  let completedCount = 0;

  for (const item of scoped) {
    const { done } = getItemProgress(item);
    if (isSampleCompleted(item)) {
      completedCount += 1;
    } else if (done === 0) {
      pendingCount += 1;
    } else {
      inProgressCount += 1;
    }
  }

  const options: StatusFilterOption[] = [
    { key: 'all', label: 'All Statuses', count: scoped.length, group: 'all' },
    { key: 'in_progress', label: 'In Progress', count: inProgressCount, group: 'overall' },
    { key: 'pending', label: 'Not Started', count: pendingCount, group: 'overall' },
    { key: 'completed', label: 'All Stages Complete', count: completedCount, group: 'overall' },
  ];

  const baseStages =
    category === 'cs_sms' &&
    scoped.some((item) => isSmsReviewSample(brand, category, item.sampleType))
      ? STAGES_SMS_ALL
      : getStagesFor(brand, category);
  const allGeneralNoAwb =
    category === 'general' &&
    scoped.length > 0 &&
    scoped.every((item) => isGeneralNoAwbSample(brand, category, item.sampleType));
  const categoryStages = allGeneralNoAwb
    ? baseStages.filter((s) => s.id !== 'awb')
    : [...baseStages];
  const hasSealerOrFit =
    category === 'general' &&
    scoped.some((item) => isGeneralSealerOrFitSample(brand, category, item.sampleType));
  if (hasSealerOrFit && !categoryStages.some((s) => s.id === 'fit_finish_review')) {
    const readyIdx = categoryStages.findIndex((s) => s.id === 'ready_for_review');
    const reviewStage: StageDefinition = {
      id: 'fit_finish_review',
      label: 'Fit / Finish Review',
      isReviewDecision: true,
    };
    if (readyIdx >= 0) {
      categoryStages.splice(readyIdx + 1, 0, reviewStage);
    } else {
      categoryStages.push(reviewStage);
    }
  }
  const hasGllGdPd =
    brand === 'levis' &&
    category === 'gll_lf_ms' &&
    scoped.some((item) => isGllLfGdPdReviewSample(brand, category, item.sampleType));
  if (hasGllGdPd) {
    const readyToSendIdx = categoryStages.findIndex((s) => s.id === 'ready_to_send');
    let insertAt = readyToSendIdx >= 0 ? readyToSendIdx : categoryStages.length;
    for (const reworkStage of STAGES_PROTO_REWORK) {
      if (!categoryStages.some((s) => s.id === reworkStage.id)) {
        categoryStages.splice(insertAt, 0, reworkStage);
        insertAt += 1;
      }
    }
  }

  for (const stage of categoryStages) {
    const count = scoped.filter((item) => Boolean(item.stages?.[stage.id]?.checked)).length;
    options.push({
      key: `stage:${stage.id}`,
      label: STAGE_FILTER_LABELS[stage.id] ?? stage.label,
      count,
      group: 'stage',
    });
  }

  return options;
}

export function getStatusFilterDisplayLabel(
  statusFilter: StatusFilter,
  brand: BrandId,
  category: CategoryId,
): string | null {
  if (statusFilter === 'all') return null;
  if (statusFilter === 'in_progress') return 'In Progress';
  if (statusFilter === 'pending') return 'Not Started';
  if (statusFilter === 'completed') return 'All Stages Complete';
  if (statusFilter.startsWith('stage:')) {
    const stageId = statusFilter.slice('stage:'.length);
    if (STAGE_FILTER_LABELS[stageId]) return STAGE_FILTER_LABELS[stageId];
    const match = getStagesFor(brand, category).find((s) => s.id === stageId);
    return match ? match.label : stageId;
  }
  return null;
}

export function filterSamples(
  items: SampleItem[],
  brand: BrandId,
  category: CategoryId,
  searchQuery: string,
  statusFilter: StatusFilter,
  sampleTypeFilter = 'all',
  seasonFilter = 'all',
): SampleItem[] {
  const q = searchQuery.trim().toLowerCase();
  const targetSeason =
    seasonFilter && seasonFilter !== 'all'
      ? normalizeSeasonLabel(seasonFilter).toUpperCase()
      : '';
  return items.filter((item) => {
    if (item.brand !== brand || item.category !== category) return false;
    if (sampleTypeFilter !== 'all' && !matchesSampleTypeFilter(item.sampleType, category, sampleTypeFilter)) {
      return false;
    }
    const resolvedSeason = resolveSampleSeason(item);
    if (targetSeason && resolvedSeason.toUpperCase() !== targetSeason) {
      return false;
    }
    if (q) {
      const hay = [
        item.pc5,
        item.pc9,
        item.color,
        item.faCode,
        item.fabric,
        item.sampleType,
        resolvedSeason,
        item.awbNumber,
        item.merchandiser,
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (statusFilter !== 'all') {
      if (statusFilter.startsWith('stage:')) {
        const stageId = statusFilter.slice('stage:'.length);
        if (!item.stages?.[stageId]?.checked) return false;
      } else {
        const { done } = getItemProgress(item);
        const completed = isSampleCompleted(item);
        if (statusFilter === 'completed' && !completed) return false;
        if (statusFilter === 'pending' && done !== 0) return false;
        if (statusFilter === 'in_progress' && (done === 0 || completed)) return false;
      }
    }
    return true;
  });
}

const MONTH_INDEX: Record<string, number> = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  sept: 8,
  oct: 9,
  nov: 10,
  dec: 11,
};

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

function expandTwoDigitYear(yearNum: number): number {
  if (yearNum >= 100) return yearNum;
  return yearNum >= 70 ? 1900 + yearNum : 2000 + yearNum;
}

export function parseFlexibleDateTimestamp(raw: string): number | null {
  const cleaned = String(raw || '')
    .trim()
    .replace(/,/g, ' ')
    .replace(/\s+/g, ' ');
  if (!cleaned || /^(tbd|n\/?a|-|none|pending)$/i.test(cleaned)) {
    return null;
  }

  // ISO format: YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = cleaned.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]) - 1;
    const d = Number(isoMatch[3]);
    if (m >= 0 && m <= 11 && d >= 1 && d <= 31) {
      return Date.UTC(y, m, d);
    }
  }

  // DD Mon YY(YY) or DD-Mon-YY(YY) (e.g. "17 Dec 26", "10-Apr-26")
  const dmyTextMatch = cleaned.match(/^(\d{1,2})[\s/-]+([a-zA-Z]{3,9})(?:[\s/-]+(\d{2,4}))?$/);
  if (dmyTextMatch) {
    const d = Number(dmyTextMatch[1]);
    const monKey = dmyTextMatch[2].slice(0, 3).toLowerCase();
    const m = MONTH_INDEX[monKey];
    if (m !== undefined && d >= 1 && d <= 31) {
      const y = dmyTextMatch[3]
        ? expandTwoDigitYear(Number(dmyTextMatch[3]))
        : new Date().getFullYear();
      return Date.UTC(y, m, d);
    }
  }

  // Mon DD YY(YY) (e.g. "Dec 17 2026")
  const mdyTextMatch = cleaned.match(/^([a-zA-Z]{3,9})[\s/-]+(\d{1,2})(?:[\s/-]+(\d{2,4}))?$/);
  if (mdyTextMatch) {
    const monKey = mdyTextMatch[1].slice(0, 3).toLowerCase();
    const m = MONTH_INDEX[monKey];
    const d = Number(mdyTextMatch[2]);
    if (m !== undefined && d >= 1 && d <= 31) {
      const y = mdyTextMatch[3]
        ? expandTwoDigitYear(Number(mdyTextMatch[3]))
        : new Date().getFullYear();
      return Date.UTC(y, m, d);
    }
  }

  // Numeric DD/MM/YY(YY) or MM/DD/YY(YY)
  const numericMatch = cleaned.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})$/);
  if (numericMatch) {
    const a = Number(numericMatch[1]);
    const b = Number(numericMatch[2]);
    const y = expandTwoDigitYear(Number(numericMatch[3]));
    // Prefer DD/MM unless second part > 12 (clearly MM/DD)
    const isMonthFirst = a <= 12 && b > 12;
    const d = isMonthFirst ? b : a;
    const m = (isMonthFirst ? a : b) - 1;
    if (m >= 0 && m <= 11 && d >= 1 && d <= 31) {
      return Date.UTC(y, m, d);
    }
  }

  const fallback = Date.parse(cleaned);
  if (!Number.isNaN(fallback)) {
    const dt = new Date(fallback);
    return Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate());
  }
  return null;
}

export function formatCanonicalDateLabel(raw: string): string {
  const ts = parseFlexibleDateTimestamp(raw);
  if (ts !== null) {
    const dt = new Date(ts);
    const dd = String(dt.getUTCDate()).padStart(2, '0');
    const mon = SHORT_MONTHS[dt.getUTCMonth()];
    const yy = String(dt.getUTCFullYear()).slice(-2);
    return `${dd} ${mon} ${yy}`;
  }
  const trimmed = String(raw || '').trim();
  if (!trimmed || /^(tbd|n\/?a|-|none|pending)$/i.test(trimmed)) {
    return 'No Deadline / TBD';
  }
  return trimmed;
}

function compareByDeadlineThenCode(
  a: { deadline: string; pc5: string; pc9: string },
  b: { deadline: string; pc5: string; pc9: string },
): number {
  const ta = parseFlexibleDateTimestamp(a.deadline);
  const tb = parseFlexibleDateTimestamp(b.deadline);
  if (ta !== null && tb !== null && ta !== tb) return ta - tb;
  if (ta !== null && tb === null) return -1;
  if (ta === null && tb !== null) return 1;
  const pc5Cmp = a.pc5.localeCompare(b.pc5, undefined, { numeric: true, sensitivity: 'base' });
  if (pc5Cmp !== 0) return pc5Cmp;
  return a.pc9.localeCompare(b.pc9, undefined, { numeric: true, sensitivity: 'base' });
}

export function sortDraftsDateWise(drafts: ReviewDraftItem[]): ReviewDraftItem[] {
  return [...drafts].sort((a, b) => {
    const ta = parseFlexibleDateTimestamp(a.deadline);
    const tb = parseFlexibleDateTimestamp(b.deadline);
    if (ta !== null && tb !== null && ta !== tb) return ta - tb;
    if (ta !== null && tb === null) return -1;
    if (ta === null && tb !== null) return 1;
    if (a.brand !== b.brand) return a.brand.localeCompare(b.brand);
    if (a.category !== b.category) return a.category.localeCompare(b.category);
    const pc5Cmp = a.pc5.localeCompare(b.pc5, undefined, { numeric: true, sensitivity: 'base' });
    if (pc5Cmp !== 0) return pc5Cmp;
    return a.pc9.localeCompare(b.pc9, undefined, { numeric: true, sensitivity: 'base' });
  });
}

export interface SampleGroup {
  key: string;
  label: string;
  items: SampleItem[];
  completedCount: number;
  totalQty: number;
  sortValue: number;
}

function parseLocalActivityTimestamp(raw?: string): number | null {
  if (!raw) return null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;

  const localIso = trimmed.match(
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/,
  );
  if (localIso) {
    const dt = new Date(
      Number(localIso[1]),
      Number(localIso[2]) - 1,
      Number(localIso[3]),
      Number(localIso[4]),
      Number(localIso[5]),
      Number(localIso[6] || 0),
    );
    if (!Number.isNaN(dt.getTime())) {
      return dt.getTime();
    }
  }

  const parsed = Date.parse(trimmed);
  if (!Number.isNaN(parsed)) {
    return parsed;
  }

  return parseFlexibleDateTimestamp(trimmed);
}

function getLocalTodayBounds(nowMs: number): { startMs: number; endMs: number } {
  const dt = new Date(nowMs);
  const startMs = new Date(
    dt.getFullYear(),
    dt.getMonth(),
    dt.getDate(),
    0,
    0,
    0,
    0,
  ).getTime();
  return { startMs, endMs: startMs + 24 * 60 * 60 * 1000 };
}

export function groupAndOrganizeSamples(
  items: SampleItem[],
  mode: OrganizeMode,
  nowMs = Date.now(),
): SampleGroup[] {
  if (items.length === 0) return [];

  if (mode === 'custom') {
    const completedCount = items.filter((i) => isSampleCompleted(i)).length;
    const totalQty = items.reduce((sum, i) => sum + (Number(i.qty) || 0), 0);
    return [
      {
        key: 'custom',
        label: 'All Samples',
        items,
        completedCount,
        totalQty,
        sortValue: 0,
      },
    ];
  }

  const todayBounds = mode === 'today_activity' ? getLocalTodayBounds(nowMs) : null;
  const itemActivityTs = new Map<string, number>();
  const buckets = new Map<string, { label: string; sortValue: number; items: SampleItem[] }>();

  for (const item of items) {
    let key = '';
    let label = '';
    let sortValue = Number.MAX_SAFE_INTEGER;

    if (mode === 'date') {
      const ts = parseFlexibleDateTimestamp(item.deadline);
      label = formatCanonicalDateLabel(item.deadline);
      key = ts !== null ? `date_${ts}` : `date_raw_${label.toLowerCase()}`;
      sortValue = ts !== null ? ts : label === 'No Deadline / TBD' ? Number.MAX_SAFE_INTEGER : Number.MAX_SAFE_INTEGER - 1;
    } else if (mode === 'today_activity' && todayBounds) {
      const stages = getStagesFor(item.brand, item.category, item.sampleType, item.stages);
      let latestStageIdx = -1;
      let latestStageTs = -1;
      let latestStageId = '';
      let latestStageLabel = '';

      for (let idx = 0; idx < stages.length; idx++) {
        const stage = stages[idx];
        const entry = item.stages?.[stage.id];
        if (!entry?.checked) continue;
        const ts = parseLocalActivityTimestamp(entry.date);
        if (ts !== null && ts >= todayBounds.startMs && ts < todayBounds.endMs) {
          if (ts > latestStageTs || (ts === latestStageTs && idx > latestStageIdx)) {
            latestStageTs = ts;
            latestStageIdx = idx;
            latestStageId = stage.id;
            latestStageLabel = stage.label;
          }
        }
      }

      if (latestStageId) {
        key = `today_stage_${latestStageId}`;
        label = `Today: ${latestStageLabel}`;
        // Most advanced stages first or workflow stage order; put furthest completed stages near the top
        sortValue = 100 - latestStageIdx;
        itemActivityTs.set(item.id, latestStageTs);
      } else {
        const updatedTs = parseLocalActivityTimestamp(item.lastUpdatedAt);
        if (
          updatedTs !== null &&
          updatedTs >= todayBounds.startMs &&
          updatedTs < todayBounds.endMs
        ) {
          key = 'today_updated_details';
          label = 'Today: Updated Details';
          sortValue = 200;
          itemActivityTs.set(item.id, updatedTs);
        } else {
          key = 'today_none';
          label = 'No Activity Today';
          sortValue = Number.MAX_SAFE_INTEGER;
        }
      }
    } else if (mode === 'pc5') {
      label = item.pc5.trim() || 'Unassigned PC5';
      key = `pc5_${label.toLowerCase()}`;
    } else if (mode === 'sample_type') {
      label = item.sampleType.trim() || 'General Sample';
      key = `type_${label.toLowerCase()}`;
    } else if (mode === 'merchandiser') {
      label = item.merchandiser.trim() || 'Unassigned';
      key = `merch_${label.toLowerCase()}`;
    }

    const existing = buckets.get(key);
    if (existing) {
      existing.items.push(item);
    } else {
      buckets.set(key, { label, sortValue, items: [item] });
    }
  }

  const groups: SampleGroup[] = Array.from(buckets.entries()).map(([key, bucket]) => {
    const sortedItems = [...bucket.items].sort((a, b) => {
      if (mode === 'date') {
        const pc5Cmp = a.pc5.localeCompare(b.pc5, undefined, { numeric: true, sensitivity: 'base' });
        if (pc5Cmp !== 0) return pc5Cmp;
        return a.pc9.localeCompare(b.pc9, undefined, { numeric: true, sensitivity: 'base' });
      }
      if (mode === 'today_activity' && key !== 'today_none') {
        const ta = itemActivityTs.get(a.id) ?? 0;
        const tb = itemActivityTs.get(b.id) ?? 0;
        if (tb !== ta) return tb - ta;
      }
      return compareByDeadlineThenCode(a, b);
    });

    const completedCount = sortedItems.filter((i) => isSampleCompleted(i)).length;
    const totalQty = sortedItems.reduce((sum, i) => sum + (Number(i.qty) || 0), 0);

    return {
      key,
      label: bucket.label,
      items: sortedItems,
      completedCount,
      totalQty,
      sortValue: bucket.sortValue,
    };
  });

  if (mode === 'date' || mode === 'today_activity') {
    groups.sort((a, b) => {
      if (a.sortValue !== b.sortValue) return a.sortValue - b.sortValue;
      return a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' });
    });
  } else {
    groups.sort((a, b) =>
      a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }),
    );
  }

  return groups;
}

export function computeGllSummaryMetrics(items: SampleItem[]): GllMetric[] {
  const gllItems = items.filter(
    (item) => item.brand === 'levis' && item.category === 'gll_lf_ms',
  );
  const count = (fn: (item: SampleItem) => boolean) => gllItems.filter(fn).length;
  const checked = (item: SampleItem, stageId: string) => Boolean(item.stages?.[stageId]?.checked);
  const hasGdPd = gllItems.some((i) => isGllLfGdPdReviewSample(i.brand, i.category, i.sampleType));
  const hasNonGdPd = gllItems.some(
    (i) => !isGllLfGdPdReviewSample(i.brand, i.category, i.sampleType),
  );
  const hasLegacy = gllItems.some(
    (i) =>
      !isGllLfGdPdReviewSample(i.brand, i.category, i.sampleType) &&
      !isGllLfMsClusterSample(i.brand, i.category, i.sampleType),
  );
  const showFitMetrics = gllItems.length === 0 || hasGdPd || hasLegacy;
  const showFinishReview = gllItems.length === 0 || hasLegacy;
  const showTrimAndPattern = gllItems.length === 0 || hasNonGdPd;

  const metrics: GllMetric[] = [
    { id: 'total_pc9', label: 'Total PC9', val: gllItems.length, tone: 'dark' },
  ];
  if (showTrimAndPattern) {
    metrics.push(
      { id: 'trim_card', label: 'Trim Card', val: count((i) => checked(i, 'trim_card')), tone: 'neutral' },
      { id: 'sample_and_pattern', label: 'Sample & Pattern', val: count((i) => checked(i, 'sample_and_pattern')), tone: 'neutral' },
    );
  }
  metrics.push(
    { id: 'fabric_inhouse', label: 'Fabric Inhouse', val: count((i) => checked(i, 'fabric_inhouse')), tone: 'neutral' },
    { id: 'shrinkage_done', label: 'Shrinkage Done', val: count((i) => checked(i, 'shrinkage_done')), tone: 'neutral' },
    { id: 'cutting_plan', label: 'Cutting Plan', val: count((i) => checked(i, 'cutting_plan')), tone: 'neutral' },
    { id: 'cutting_complete', label: 'Cutting Complete', val: count((i) => checked(i, 'cutting_status')), tone: 'success' },
    { id: 'cutting_pending', label: 'Cutting Pending', val: count((i) => checked(i, 'fabric_inhouse') && !checked(i, 'cutting_status')), tone: 'warning' },
    { id: 'sewing_complete', label: 'Sewing Complete', val: count((i) => checked(i, 'sewing_output')), tone: 'success' },
    { id: 'in_sewing', label: 'In Sewing', val: count((i) => checked(i, 'sewing_input') && !checked(i, 'sewing_output')), tone: 'info' },
    { id: 'sewing_pending', label: 'Sewing Pending', val: count((i) => checked(i, 'cutting_status') && !checked(i, 'sewing_input')), tone: 'warning' },
    { id: 'wash_receive', label: 'Wash Receive', val: count((i) => checked(i, 'wash_received')), tone: 'info' },
    { id: 'in_finishing', label: 'In Finishing', val: count((i) => checked(i, 'in_finishing')), tone: 'neutral' },
    { id: 'ready_for_review', label: 'Ready for Review', val: count((i) => checked(i, 'ready_for_review')), tone: 'neutral' },
  );
  if (showFinishReview) {
    metrics.push({
      id: 'finish_review',
      label: 'Finish Review',
      val: count((i) => checked(i, 'finish_review')),
      tone: 'neutral',
    });
  }
  if (showFitMetrics) {
    metrics.push({
      id: 'fit_review',
      label: 'Fit Review',
      val: count((i) => checked(i, 'fit_review')),
      tone: 'neutral',
    });
  }
  if (hasGdPd) {
    metrics.push(
      {
        id: 'fit_approved',
        label: 'Fit Approved',
        val: count(
          (i) =>
            isGllLfGdPdReviewSample(i.brand, i.category, i.sampleType) &&
            (i.stages?.fit_review?.outcome === 'approved' ||
              Boolean(i.stages?.re_fit_approved?.checked)),
        ),
        tone: 'success',
      },
      {
        id: 'fit_rejected',
        label: 'Fit Rejected (Rework)',
        val: count(
          (i) =>
            isGllLfGdPdReviewSample(i.brand, i.category, i.sampleType) &&
            i.stages?.fit_review?.outcome === 'rejected' &&
            !i.stages?.re_fit_approved?.checked,
        ),
        tone: 'warning',
      },
    );
  }
  metrics.push({
    id: 'ready_to_send',
    label: 'Ready to sent',
    val: count((i) => checked(i, 'ready_to_send')),
    tone: 'success',
  });
  return metrics;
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

export interface ReviewDraftItem {
  draftId: string;
  sourceRowNumber: number;
  sheetName: string;
  selected: boolean;
  isDuplicate: boolean;
  brand: BrandId;
  category: CategoryId;
  pc5: string;
  pc9: string;
  gender: string;
  color: string;
  fabric: string;
  faCode: string;
  sampleType: string;
  season: string;
  size: string;
  qty: number;
  deadline: string;
  merchandiser: string;
  awbNumber: string;
}

export interface ParsedRequisitionResult {
  newItems: SampleItem[];
  reviewDrafts: ReviewDraftItem[];
  skippedCount: number;
  lastBrand: BrandId | null;
  lastCategory: CategoryId | null;
  detectedBuyer: string;
  detectedMerchandiser: string;
  detectedDate: string;
  detectedSeason: string;
  detectedCopyType: GllLfCopyType;
}

function normalizeHeaderCell(cell: unknown): string {
  return String(cell ?? '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function extractInlineMetaValue(row: unknown[], labelPattern: RegExp): string {
  const idx = row.findIndex((c) => labelPattern.test(String(c ?? '')));
  if (idx === -1) return '';

  const sameCell = String(row[idx] ?? '');
  const afterColon = sameCell.replace(labelPattern, '').trim();
  if (afterColon) return afterColon;

  for (let offset = 1; offset <= 3; offset++) {
    const candidate = row[idx + offset];
    if (candidate !== undefined && candidate !== null && String(candidate).trim() !== '') {
      const str = String(candidate).trim();
      if (!/:\s*$/.test(str)) {
        return normalizeExcelDate(candidate);
      }
      break;
    }
  }
  return '';
}

function findColumnIndex(
  headers: string[],
  exactPatterns: RegExp[],
  fallbackPatterns: RegExp[],
  excludeIdx: Set<number>,
): number {
  for (const pattern of exactPatterns) {
    const idx = headers.findIndex((h, i) => !excludeIdx.has(i) && h !== '' && pattern.test(h));
    if (idx !== -1) return idx;
  }
  for (const pattern of fallbackPatterns) {
    const idx = headers.findIndex((h, i) => !excludeIdx.has(i) && h !== '' && pattern.test(h));
    if (idx !== -1) return idx;
  }
  return -1;
}

export function isDuplicateSample(
  brand: BrandId,
  category: CategoryId,
  pc9: string,
  existingItems: SampleItem[],
  sampleType?: string,
): boolean {
  const needle = pc9.trim().toLowerCase();
  if (!needle) return false;
  const candidateKey = buildSampleIdentityKey(brand, category, pc9, sampleType);
  return existingItems.some(
    (item) =>
      buildSampleIdentityKey(item.brand, item.category, item.pc9, item.sampleType) ===
      candidateKey,
  );
}

export function buildSampleItemsFromDrafts(
  drafts: ReviewDraftItem[],
  actorName: string,
  timestamp = nowLocalInput(),
): SampleItem[] {
  return drafts
    .filter((d) => d.selected && d.pc9.trim().length > 0)
    .map((d, idx) => {
      const pc9 = d.pc9.trim();
      const fabric = d.fabric.trim();
      const faCode = d.faCode.trim() || extractFaCode(fabric);
      const resolvedSampleType = d.sampleType.trim() || 'Development Sample';
      return {
        id: `imp_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
        brand: d.brand,
        category: d.category,
        pc5: d.pc5.trim() || pc9.split('-')[0] || 'N/A',
        pc9,
        gender: d.gender.trim() || 'Men',
        color: d.color.trim() || 'TBD',
        fabric,
        faCode: faCode || 'N/A',
        sampleType: resolvedSampleType,
        season: normalizeSeasonLabel(d.season || ''),
        size: d.size.trim() || '32X32',
        qty: parseQtyValue(d.qty),
        deadline: d.deadline.trim() || 'TBD',
        merchandiser: d.merchandiser.trim() || actorName || 'Team',
        awbNumber: d.awbNumber.trim(),
        stages: buildEmptyStages(d.brand, d.category, resolvedSampleType),
        lastUpdatedBy: actorName || 'Team',
        lastUpdatedAt: timestamp,
      };
    });
}

export function parseRequisitionRows(
  rows: unknown[][],
  existingItems: SampleItem[],
  actorName: string,
  timestamp = nowLocalInput(),
  sheetName = 'Sheet1',
  fileName = '',
): ParsedRequisitionResult {
  let detectedBuyer = '';
  let detectedMerchandiser = '';
  let detectedDate = '';
  let detectedSeason = '';
  let headerIdx = -1;

  const scanLimit = Math.min(rows.length, 50);
  for (let r = 0; r < scanLimit; r++) {
    const row = rows[r] || [];
    if (!detectedBuyer) {
      detectedBuyer = extractInlineMetaValue(row, /(?:^|\b)(?:buyer|brand|customer)\s*:/i);
    }
    if (!detectedMerchandiser) {
      detectedMerchandiser = extractInlineMetaValue(row, /(?:^|\b)(?:merchandiser|merch)\s*:/i);
    }
    if (!detectedDate) {
      detectedDate = extractInlineMetaValue(
        row,
        /(?:^|\b)(?:req\.?\s*date|target\s*date|deadline|date)\s*:/i,
      );
    }
    if (!detectedSeason) {
      const explicitSeasonMeta = extractInlineMetaValue(
        row,
        /(?:^|\b)(?:sampling\s*)?season\s*:/i,
      );
      if (explicitSeasonMeta) {
        detectedSeason = normalizeSeasonLabel(explicitSeasonMeta);
      } else {
        for (const cell of row) {
          const code = extractSeasonCode(String(cell ?? ''));
          if (code) {
            detectedSeason = code;
            break;
          }
        }
      }
    }

    const lowerCells = row.map(normalizeHeaderCell);
    const hasPc9 = lowerCells.some(
      (c) => /^pc[\s_-]*9\b/.test(c) || c === 'sku' || c.includes('pc9'),
    );
    const hasPc5OrStyle = lowerCells.some(
      (c) => /^pc[\s_-]*5\b/.test(c) || c === 'style' || c === 'style #' || c === 'style no' || c.includes('pc5'),
    );
    if (hasPc9 && (hasPc5OrStyle || lowerCells.some((c) => /color|finish|wash|fabric|qty|size|sample/.test(c)))) {
      headerIdx = r;
      break;
    }
  }

  if (headerIdx === -1) {
    throw new Error('Could not locate a PC5 / PC9 header row in this file.');
  }

  const rawHeaders = (rows[headerIdx] || []).map(normalizeHeaderCell);
  const nextRow = rows[headerIdx + 1] || [];
  const nextRowNormalized = nextRow.map(normalizeHeaderCell);
  const looksLikeSubHeader =
    nextRowNormalized.some((c) => c !== '') &&
    !nextRowNormalized.some((c) => /^[a-z0-9]{3,6}-[a-z0-9]{3,6}$/i.test(c)) &&
    nextRowNormalized.every((c) => c === '' || /^[a-z\s/#&()_-]{1,24}$/i.test(c)) &&
    rawHeaders.some((h, i) => h === '' && nextRowNormalized[i] !== '');

  const headers = looksLikeSubHeader
    ? rawHeaders.map((h, i) => [h, nextRowNormalized[i] || ''].filter(Boolean).join(' ').trim())
    : rawHeaders;

  const dataStartRow = looksLikeSubHeader ? headerIdx + 2 : headerIdx + 1;
  const usedCols = new Set<number>();
  const claim = (exact: RegExp[], fallback: RegExp[]): number => {
    const idx = findColumnIndex(headers, exact, fallback, usedCols);
    if (idx !== -1) usedCols.add(idx);
    return idx;
  };

  const cPc9 = claim([/^pc[\s_-]*9$/, /^sku$/], [/\bpc[\s_-]*9\b/, /\bsku\b/]);
  const cPc5 = claim([/^pc[\s_-]*5$/, /^style(\s*(#|no\.?|code))?$/], [/\bpc[\s_-]*5\b/, /\bstyle\b/]);
  const cBuyer = claim([/^buyer$/, /^brand$/, /^customer$/], [/\bbuyer\b/, /\bbrand\b/]);
  const cCategory = claim([/^category$/, /^section$/, /^sub[\s_-]*category$/], [/\bcategory\b/]);
  const cSampleType = claim(
    [/^sample[\s_-]*type$/, /^req\.?[\s_-]*type$/, /^type$/],
    [/\bsample[\s_-]*type\b/, /^(?!.*fabric)(?!.*wash).*\btype\b/],
  );
  const cSeason = claim([/^season$/, /^sampling[\s_-]*season$/, /^szn$/], [/\bseason\b/]);
  const cGender = claim([/^gender$/, /^dept\.?$/, /^division$/], [/\bgender\b/]);
  const cColor = claim(
    [/^color$/, /^color\s*\/\s*finish$/, /^finish$/, /^wash\s*(name|color)?$/, /^colorway$/],
    [/\bcolor\b/, /\bcolorway\b/, /^(?!.*review).*\bfinish\b/, /^(?!.*sent|.*complete|.*receive).*\bwash\b/],
  );
  const cFaCode = claim([/^fa[\s_-]*code$/, /^fa\s*#$/, /^fa$/], [/\bfa[\s_-]*code\b/, /\bfa\s*#\b/]);
  const cFabric = claim(
    [
      /^fabric\s*(&|\/|and)?\s*fa(\s*code)?$/,
      /^fabric\s*(&|\/|and)?\s*mill$/,
      /^fabric$/,
      /^mill$/,
      /^fabric\s*(name|supplier|mill|code)$/,
      /^fabrication$/,
    ],
    [/^(?!.*type).*\bfabric\b/, /\bmill\b/, /\bfabric\b/],
  );
  const cSize = claim([/^size$/, /^sample\s*size$/], [/\bsize\b/]);
  const cQty = claim([/^qty\.?$/, /^quantity$/, /^pcs$/, /^req\.?\s*qty$/], [/\bqty\b/, /\bquantity\b/, /\bpcs\b/]);
  const cDeadline = claim(
    [/^deadline$/, /^due\s*date$/, /^target\s*date$/, /^delivery(\s*date)?$/, /^etd$/, /^ex-?factory$/],
    [/\bdeadline\b/, /\bdue\b/, /\bdelivery\b/, /\btarget\b/, /\betd\b/],
  );
  const cMerch = claim([/^merchandiser$/, /^merch\.?$/], [/\bmerchandiser\b/, /\bmerch\b/]);
  const cAwb = claim([/^awb$/, /^awb\s*(#|no\.?|number)$/], [/\bawb\b/]);

  if (!detectedSeason) {
    detectedSeason = extractSeasonCode(sheetName) || extractSeasonCode(fileName);
  }
  const detectedCopyTypeFromContext: GllLfCopyType = (() => {
    const fileCopy = detectGllLfCopyType(fileName);
    if (fileCopy !== 'standard') return fileCopy;
    const sheetCopy = detectGllLfCopyType(sheetName);
    if (sheetCopy !== 'standard') return sheetCopy;
    for (let r = 0; r < scanLimit; r++) {
      const row = rows[r] || [];
      for (const cell of row) {
        const metaCopy = detectGllLfCopyType(String(cell ?? ''));
        if (metaCopy !== 'standard') return metaCopy;
      }
    }
    return 'standard';
  })();
  let detectedCopyType: GllLfCopyType = detectedCopyTypeFromContext;

  const existingKeys = new Set(
    existingItems.map((i) =>
      buildSampleIdentityKey(i.brand, i.category, i.pc9, i.sampleType),
    ),
  );
  const seenInFileKeys = new Set<string>();

  const reviewDrafts: ReviewDraftItem[] = [];
  let skippedCount = 0;
  let lastPc5 = '';
  let lastGender = '';
  let lastSampleType = '';
  let lastSeason = '';
  let lastSize = '';
  let lastDeadline = '';
  let lastFabric = '';
  let lastBuyer = '';
  let lastCategoryText = '';

  const cellText = (row: unknown[], colIdx: number): string =>
    colIdx >= 0 ? String(row[colIdx] ?? '').replace(/\r\n/g, '\n').trim() : '';

  for (let r = dataStartRow; r < rows.length; r++) {
    const row = rows[r] || [];
    const pc9 = cellText(row, cPc9);
    const rawPc5 = cellText(row, cPc5);
    const nonEmptyCount = row.filter((c) => String(c ?? '').trim() !== '').length;
    if (nonEmptyCount === 0) continue;
    if (!pc9 || /^total\b/i.test(pc9) || /^total\b/i.test(rawPc5) || /^grand\s+total/i.test(pc9)) {
      continue;
    }
    if (/^pc[\s_-]*9$/i.test(pc9)) continue;

    const isContinuationRow = !rawPc5 && Boolean(lastPc5);
    if (rawPc5) lastPc5 = rawPc5;

    const rawGender = cellText(row, cGender);
    if (rawGender) lastGender = rawGender;
    const rawType = cellText(row, cSampleType);
    if (rawType) lastSampleType = rawType;
    const rawSeason = normalizeSeasonLabel(cellText(row, cSeason));
    if (rawSeason) lastSeason = rawSeason;
    const rawSize = cellText(row, cSize);
    if (rawSize) lastSize = rawSize;
    const rawDeadline = cDeadline >= 0 ? normalizeExcelDate(row[cDeadline]) : '';
    if (rawDeadline) lastDeadline = rawDeadline;
    const rawFabric = cellText(row, cFabric);
    if (rawFabric) lastFabric = rawFabric;
    const rawBuyer = cellText(row, cBuyer);
    if (rawBuyer) lastBuyer = rawBuyer;
    const rawCategory = cellText(row, cCategory);
    if (rawCategory) lastCategoryText = rawCategory;

    const color = cellText(row, cColor) || 'TBD';
    const fabric = rawFabric || (isContinuationRow ? lastFabric : '');
    const explicitFa = cellText(row, cFaCode);
    const faCode = explicitFa || extractFaCode(fabric);
    const resolvedFabric = fabric || explicitFa;
    const qtyVal = cQty >= 0 ? parseQtyValue(row[cQty]) : 1;
    const rowBuyer = rawBuyer || lastBuyer || detectedBuyer;
    const rowMerch = cellText(row, cMerch) || detectedMerchandiser || actorName || 'Team';
    const rowAwb = cellText(row, cAwb);
    const resolvedSampleType = rawType || (isContinuationRow ? lastSampleType : '') || 'Development Sample';
    const resolvedSeason =
      rawSeason ||
      (isContinuationRow ? lastSeason : '') ||
      detectedSeason ||
      extractSeasonCode(resolvedSampleType) ||
      '';
    if (!detectedSeason && resolvedSeason) {
      detectedSeason = resolvedSeason;
    }
    const resolvedCategoryText = rawCategory || (isContinuationRow ? lastCategoryText : '');

    const { brand, category } = detectBrandAndCategory(
      rowBuyer,
      resolvedSampleType,
      resolvedCategoryText,
    );

    const finalSampleType =
      brand === 'levis' && category === 'gll_lf_ms'
        ? isMsSampleType(resolvedSampleType)
          ? applyCopyTypeToSampleType(resolvedSampleType, 'cluster_copy')
          : isGllOrLfSampleType(resolvedSampleType)
            ? (() => {
                const rowCopy = detectGllLfCopyType(resolvedSampleType);
                const effectiveCopy =
                  rowCopy !== 'standard' ? rowCopy : detectedCopyTypeFromContext;
                if (effectiveCopy !== 'standard' && detectedCopyType === 'standard') {
                  detectedCopyType = effectiveCopy;
                }
                return effectiveCopy !== 'standard'
                  ? applyCopyTypeToSampleType(resolvedSampleType, effectiveCopy)
                  : resolvedSampleType;
              })()
            : resolvedSampleType
        : resolvedSampleType;

    const dedupeKey = buildSampleIdentityKey(brand, category, pc9, finalSampleType);
    const duplicate = existingKeys.has(dedupeKey) || seenInFileKeys.has(dedupeKey);
    if (duplicate) {
      skippedCount++;
    } else {
      seenInFileKeys.add(dedupeKey);
    }

    reviewDrafts.push({
      draftId: `draft_${r}_${Math.random().toString(36).slice(2, 7)}`,
      sourceRowNumber: r + 1,
      sheetName,
      selected: !duplicate,
      isDuplicate: duplicate,
      brand,
      category,
      pc5: rawPc5 || (isContinuationRow ? lastPc5 : '') || pc9.split('-')[0] || 'N/A',
      pc9,
      gender: rawGender || (isContinuationRow ? lastGender : '') || 'Men',
      color,
      fabric: resolvedFabric,
      faCode: faCode || 'N/A',
      sampleType: finalSampleType,
      season: resolvedSeason,
      size: rawSize || (isContinuationRow ? lastSize : '') || '32X32',
      qty: qtyVal,
      deadline: rawDeadline || (isContinuationRow ? lastDeadline : '') || detectedDate || 'TBD',
      merchandiser: rowMerch,
      awbNumber: rowAwb,
    });
  }

  const newItems = buildSampleItemsFromDrafts(reviewDrafts, actorName, timestamp);
  const lastAdded = newItems[newItems.length - 1];

  return {
    newItems,
    reviewDrafts,
    skippedCount,
    lastBrand: lastAdded?.brand ?? null,
    lastCategory: lastAdded?.category ?? null,
    detectedBuyer,
    detectedMerchandiser,
    detectedDate,
    detectedSeason,
    detectedCopyType,
  };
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
    const stages = buildEmptyStages(brand, category, sampleType);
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

    make('lev-gll-1', 'levis', 'gll_lf_ms', '00501', '00501-3420', 'Men', 'Onewash Authentic', 'ARVIND MILLS — FA512900', 'GLL Sample — GD PD Copy', '32X32', 6, '14-Apr-26', 'Ratul', ['fabric_inhouse', 'shrinkage_done', 'cutting_status', 'sewing_input']),
    make('lev-gll-2', 'levis', 'gll_lf_ms', '00505', '00505-2811', 'Men', 'Medium Stonewash', 'ARTISTIC MILLINERS — FA408486', 'LF Sample — Cluster Copy', '32X32', 5, '14-Apr-26', 'Ratul', ['trim_card', 'fabric_inhouse', 'shrinkage_done']),
    make('lev-gll-3', 'levis', 'gll_lf_ms', '18881', '18881-0192', 'Women', 'Soft Vintage Rinse', 'SOORTY ENTERPRISES — FA442110', 'MS Sample — Cluster Copy', '27X30', 4, '15-Apr-26', 'Ratul', ['trim_card', 'sample_and_pattern', 'fabric_inhouse', 'shrinkage_done', 'cutting_status']),
    make('lev-gll-4', 'levis', 'gll_lf_ms', '18881', '18881-0195', 'Women', 'Raw Selvedge Dark', 'SOORTY ENTERPRISES — FA442110', 'GLL Sample', '27X30', 4, '15-Apr-26', 'Ratul', ['trim_card', 'sample_and_pattern', 'fabric_inhouse', 'shrinkage_done', 'cutting_status', 'sewing_input', 'sewing_output', 'wash_sent', 'wash_completed', 'wash_received', 'in_finishing', 'ready_for_review', 'fit_review', 'finish_review', 'ready_to_send']),

    make('orb-gen-1', 'orbico', 'general', 'ORB44', 'ORB44-0102', 'Men', 'Deep Indigo Enzyme', 'ENVOY TEXTILES — FA209311', 'Development Sample', '32X32', 3, '16-Apr-26', 'Sadia', ['fabric_inhouse', 'shrinkage_done']),
    make('orb-cs-1', 'orbico', 'cs_sms', 'ORB51', 'ORB51-0041', 'Men', 'Mid Blue Whisker', 'HA-MEEM DENIM — FA219844', 'CS/SMS Sample', '32X32', 8, '18-Apr-26', 'Sadia', ['fabric_inhouse', 'shrinkage_done', 'cutting_status', 'sewing_input', 'sewing_output', 'wash_sent']),

    make('liv-gen-1', 'liverpool', 'general', 'LIV88', 'LIV88-0204', 'Women', 'Classic Rinse Indigo', 'AMBER DENIM — FA331088', 'Test Sample', '28X30', 2, '17-Apr-26', 'Tanvir', ['fabric_inhouse', 'shrinkage_done', 'cutting_status', 'sewing_input', 'sewing_output', 'wash_sent', 'wash_completed', 'wash_received', 'in_finishing', 'ready_for_review', 'ready_to_send', 'sending_date']),
  ];
}

export interface BulkEditSamplePatch {
  brand?: BrandId;
  category?: CategoryId;
  sampleType?: string;
  season?: string;
  gender?: string;
  size?: string;
  qty?: number;
  deadline?: string;
  merchandiser?: string;
  color?: string;
  fabric?: string;
  faCode?: string;
  awbNumber?: string;
}

export function applyBulkEditToSamples(
  items: SampleItem[],
  targetIds: Set<string>,
  patch: BulkEditSamplePatch,
  actorName: string,
  timestamp = nowLocalInput(),
): { nextItems: SampleItem[]; changedItems: SampleItem[]; appliedFieldLabels: string[] } {
  const hasBrand = patch.brand !== undefined;
  const hasCategory = patch.category !== undefined;
  const hasSampleType = patch.sampleType !== undefined;
  const hasSeason = patch.season !== undefined;
  const hasGender = patch.gender !== undefined;
  const hasSize = patch.size !== undefined;
  const hasQty = patch.qty !== undefined;
  const hasDeadline = patch.deadline !== undefined;
  const hasMerchandiser = patch.merchandiser !== undefined;
  const hasColor = patch.color !== undefined;
  const hasFabric = patch.fabric !== undefined;
  const hasFaCode = patch.faCode !== undefined;
  const hasAwb = patch.awbNumber !== undefined;

  const appliedFieldLabels: string[] = [];
  if (hasSampleType) appliedFieldLabels.push('Sample Type');
  if (hasSeason) appliedFieldLabels.push('Season');
  if (hasGender) appliedFieldLabels.push('Gender');
  if (hasSize) appliedFieldLabels.push('Size');
  if (hasQty) appliedFieldLabels.push('Qty');
  if (hasDeadline) appliedFieldLabels.push('Deadline');
  if (hasMerchandiser) appliedFieldLabels.push('Merchandiser');
  if (hasColor) appliedFieldLabels.push('Color');
  if (hasFabric) appliedFieldLabels.push('Fabric');
  if (hasFaCode) appliedFieldLabels.push('FA Code');
  if (hasAwb) appliedFieldLabels.push('AWB');
  if (hasBrand || hasCategory) appliedFieldLabels.push('Section');

  if (targetIds.size === 0 || appliedFieldLabels.length === 0) {
    return { nextItems: items, changedItems: [], appliedFieldLabels: [] };
  }

  const actor = actorName.trim() || 'Team';
  const changedItems: SampleItem[] = [];

  const nextItems = items.map((item) => {
    if (!targetIds.has(item.id)) return item;

    const nextBrand = hasBrand ? (patch.brand as BrandId) : item.brand;
    const validCategories = BRANDS[nextBrand].categories;
    const requestedCategory = hasCategory ? (patch.category as CategoryId) : item.category;
    const nextCategory = validCategories.some((c) => c.id === requestedCategory)
      ? requestedCategory
      : validCategories[0].id;

    const nextSampleType = hasSampleType
      ? String(patch.sampleType || '').trim() || item.sampleType
      : item.sampleType;

    const nextStages =
      nextBrand !== item.brand ||
      nextCategory !== item.category ||
      nextSampleType !== item.sampleType
        ? mergeStagesForCategory(nextBrand, nextCategory, item.stages, nextSampleType)
        : item.stages;

    const cleanFabric = hasFabric ? String(patch.fabric || '').trim() : item.fabric;
    const resolvedFaCode = hasFaCode
      ? String(patch.faCode || '').trim() || 'N/A'
      : hasFabric && /FA[\s-]*\d+/i.test(cleanFabric)
        ? extractFaCode(cleanFabric)
        : item.faCode;

    const cleanAwb = hasAwb ? String(patch.awbNumber || '').trim() : item.awbNumber;
    const stagesWithAwb =
      hasAwb && cleanAwb && nextStages.awb && !nextStages.awb.checked
        ? {
            ...nextStages,
            awb: {
              checked: true,
              date: nextStages.awb.date || timestamp,
              updatedBy: actor,
            },
          }
        : nextStages;

    const updated: SampleItem = {
      ...item,
      brand: nextBrand,
      category: nextCategory,
      sampleType: nextSampleType,
      season: hasSeason ? normalizeSeasonLabel(patch.season || '') : item.season,
      gender: hasGender ? String(patch.gender || '').trim() || item.gender : item.gender,
      size: hasSize ? String(patch.size || '').trim() || item.size : item.size,
      qty: hasQty ? parseQtyValue(patch.qty) : item.qty,
      deadline: hasDeadline ? String(patch.deadline || '').trim() || 'TBD' : item.deadline,
      merchandiser: hasMerchandiser
        ? String(patch.merchandiser || '').trim()
        : item.merchandiser,
      color: hasColor ? String(patch.color || '').trim() || item.color : item.color,
      fabric: cleanFabric,
      faCode: resolvedFaCode,
      awbNumber: cleanAwb,
      stages: stagesWithAwb,
      lastUpdatedBy: actor,
      lastUpdatedAt: timestamp,
    };

    changedItems.push(updated);
    return updated;
  });

  return { nextItems, changedItems, appliedFieldLabels };
}

export type BulkStageUpdateMode = 'mark_done' | 'update_date_only' | 'reset';

export interface BulkStageUpdatePatch {
  stageIds: string[];
  mode: BulkStageUpdateMode;
  dateTime?: string;
  overwriteExistingDate?: boolean;
  remarks?: string;
  applyRemarks?: boolean;
}

export interface BulkStageUpdateResult {
  nextItems: SampleItem[];
  changedItems: SampleItem[];
  skippedCount: number;
  appliedStageLabels: string[];
}

export function collectBulkStageOptions(
  selectedItems: SampleItem[],
  fallbackStages: StageDefinition[],
): StageDefinition[] {
  if (selectedItems.length === 0) return fallbackStages;
  const seen = new Set<string>();
  const ordered: StageDefinition[] = [];
  for (const stage of fallbackStages) {
    if (!seen.has(stage.id)) {
      seen.add(stage.id);
      ordered.push(stage);
    }
  }
  for (const item of selectedItems) {
    for (const stage of getStagesFor(item.brand, item.category, item.sampleType, item.stages)) {
      if (!seen.has(stage.id)) {
        seen.add(stage.id);
        ordered.push(stage);
      }
    }
  }
  return ordered;
}

export function applyBulkStageUpdateToSamples(
  items: SampleItem[],
  targetIds: Set<string>,
  patch: BulkStageUpdatePatch,
  actorName: string,
  timestamp = nowLocalInput(),
): BulkStageUpdateResult {
  const uniqueStageIds = Array.from(new Set(patch.stageIds.map((id) => id.trim()).filter(Boolean)));
  if (targetIds.size === 0 || uniqueStageIds.length === 0) {
    return { nextItems: items, changedItems: [], skippedCount: 0, appliedStageLabels: [] };
  }

  const cleanDateTime = String(patch.dateTime ?? '').trim().slice(0, 40);
  const overwriteExistingDate = patch.overwriteExistingDate !== false;
  const shouldApplyRemarks = Boolean(patch.applyRemarks);
  const cleanRemarks = shouldApplyRemarks ? String(patch.remarks ?? '').trim().slice(0, 240) : '';

  if (patch.mode === 'update_date_only' && !cleanDateTime && !shouldApplyRemarks) {
    return { nextItems: items, changedItems: [], skippedCount: 0, appliedStageLabels: [] };
  }

  const actor = actorName.trim() || 'Team';
  const changedItems: SampleItem[] = [];
  let skippedCount = 0;
  const stageLabelMap = new Map<string, string>();

  const nextItems = items.map((item) => {
    if (!targetIds.has(item.id)) return item;

    const itemStages = getStagesFor(item.brand, item.category, item.sampleType, item.stages);
    const validStageMap = new Map(itemStages.map((s) => [s.id, s]));
    const nextStages = { ...item.stages };
    let itemChanged = false;

    for (const stageId of uniqueStageIds) {
      const stageDef = validStageMap.get(stageId);
      if (!stageDef) continue;
      if (!stageLabelMap.has(stageId)) {
        stageLabelMap.set(stageId, stageDef.label);
      }

      const prevEntry = item.stages[stageId];

      if (patch.mode === 'reset') {
        const nextEntry: StageProgressEntry = {
          checked: false,
          date: '',
          updatedBy: '',
        };
        if (prevEntry?.remarks) {
          nextEntry.remarks = prevEntry.remarks;
        }
        nextStages[stageId] = nextEntry;
        itemChanged = true;
        continue;
      }

      if (patch.mode === 'update_date_only') {
        if (!prevEntry?.checked) continue;
        const nextDate = cleanDateTime || prevEntry.date || '';
        const nextEntry: StageProgressEntry = {
          checked: true,
          date: nextDate,
          updatedBy: actor,
        };
        if (prevEntry.outcome === 'approved' || prevEntry.outcome === 'rejected') {
          nextEntry.outcome = prevEntry.outcome;
        }
        const resolvedRemarks = shouldApplyRemarks ? cleanRemarks : prevEntry.remarks || '';
        if (resolvedRemarks) {
          nextEntry.remarks = resolvedRemarks;
        }
        nextStages[stageId] = nextEntry;
        itemChanged = true;
        continue;
      }

      // mode === 'mark_done'
      const nextDate =
        cleanDateTime && (overwriteExistingDate || !prevEntry?.date)
          ? cleanDateTime
          : prevEntry?.date || cleanDateTime || timestamp;
      const nextEntry: StageProgressEntry = {
        checked: true,
        date: nextDate,
        updatedBy: actor,
      };
      if (prevEntry?.outcome === 'approved' || prevEntry?.outcome === 'rejected') {
        nextEntry.outcome = prevEntry.outcome;
      }
      const resolvedRemarks = shouldApplyRemarks ? cleanRemarks : prevEntry?.remarks || '';
      if (resolvedRemarks) {
        nextEntry.remarks = resolvedRemarks;
      }
      nextStages[stageId] = nextEntry;
      itemChanged = true;
    }

    if (!itemChanged) {
      skippedCount += 1;
      return item;
    }

    const updated: SampleItem = {
      ...item,
      stages: nextStages,
      lastUpdatedBy: actor,
      lastUpdatedAt: timestamp,
    };
    changedItems.push(updated);
    return updated;
  });

  const appliedStageLabels = uniqueStageIds
    .map((id) => stageLabelMap.get(id))
    .filter((label): label is string => Boolean(label));

  return { nextItems, changedItems, skippedCount, appliedStageLabels };
}

export const DEFAULT_WORKSPACE_ID = 'dekko_isho_team';

export function sanitizeWorkspaceId(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 120);
  if (!cleaned) return DEFAULT_WORKSPACE_ID;
  const prefixed = cleaned.startsWith('dekko_') ? cleaned : `dekko_${cleaned}`;
  return prefixed.length >= 6 ? prefixed.slice(0, 128) : DEFAULT_WORKSPACE_ID;
}

export function getInitialVisibleCardLimit(
  isCompactViewport: boolean,
  deviceMemoryGb?: number,
): number {
  if (typeof deviceMemoryGb === 'number' && deviceMemoryGb > 0 && deviceMemoryGb <= 2) {
    return 10;
  }
  return isCompactViewport ? 12 : 28;
}

export function shouldDefaultCollapseDashboard(
  viewportWidth: number,
  deviceMemoryGb?: number,
): boolean {
  if (typeof deviceMemoryGb === 'number' && deviceMemoryGb > 0 && deviceMemoryGb <= 1.5) {
    return true;
  }
  return viewportWidth > 0 && viewportWidth < 640;
}

export interface PaginatedSampleGroupsResult {
  groups: SampleGroup[];
  renderedCards: number;
  totalCards: number;
  hasMore: boolean;
}

export function paginateSampleGroups(
  groups: SampleGroup[],
  maxCards: number,
): PaginatedSampleGroupsResult {
  const safeLimit = Math.max(1, Math.floor(maxCards));
  let totalCards = 0;
  for (const g of groups) {
    totalCards += g.items.length;
  }

  const slicedGroups: SampleGroup[] = [];
  let renderedCards = 0;

  for (const group of groups) {
    if (renderedCards >= safeLimit) break;
    const remaining = safeLimit - renderedCards;
    if (group.items.length <= remaining) {
      slicedGroups.push(group);
      renderedCards += group.items.length;
    } else {
      slicedGroups.push({
        ...group,
        items: group.items.slice(0, remaining),
      });
      renderedCards += remaining;
    }
  }

  return {
    groups: slicedGroups,
    renderedCards,
    totalCards,
    hasMore: renderedCards < totalCards,
  };
}


