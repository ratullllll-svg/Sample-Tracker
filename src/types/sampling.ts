export type BrandId = 'levis' | 'orbico' | 'liverpool';

export type CategoryId = 'general' | 'proto' | 'gll_lf_ms' | 'cs_sms';

export type StatusFilter =
  | 'all'
  | 'in_progress'
  | 'completed'
  | 'pending'
  | `stage:${string}`;

export type OrganizeMode =
  | 'date'
  | 'today_activity'
  | 'pc5'
  | 'sample_type'
  | 'merchandiser'
  | 'custom';

export interface CategoryDefinition {
  id: CategoryId;
  name: string;
  desc: string;
}

export interface BrandDefinition {
  id: BrandId;
  name: string;
  accent: string;
  categories: CategoryDefinition[];
}

export interface StageDefinition {
  id: string;
  label: string;
  isAwb?: boolean;
  isReviewDecision?: boolean;
  isRework?: boolean;
  hasRemarks?: boolean;
  subAwbStageId?: string;
  subShrinkageStageId?: string;
}

export interface StageProgressEntry {
  checked: boolean;
  date: string;
  updatedBy: string;
  outcome?: 'approved' | 'rejected' | '';
  remarks?: string;
}

export interface SampleItem {
  id: string;
  brand: BrandId;
  category: CategoryId;
  pc5: string;
  pc9: string;
  gender: string;
  color: string;
  fabric: string;
  faCode: string;
  sampleType: string;
  season?: string;
  size: string;
  qty: number;
  deadline: string;
  merchandiser: string;
  awbNumber: string;
  stages: Record<string, StageProgressEntry>;
  lastUpdatedBy: string;
  lastUpdatedAt: string;
}

export type ActivityActionType =
  | 'stage_done'
  | 'stage_undo'
  | 'stage_date'
  | 'awb'
  | 'dhl_pdf'
  | 'bulk_stage'
  | 'sample_add'
  | 'sample_edit'
  | 'sample_delete'
  | 'excel_import'
  | 'other';

export interface RecentActivity {
  text: string;
  user: string;
  time: string;
}

export interface StoredActivityLog {
  id: string;
  text: string;
  user: string;
  time: string;
  actionType: ActivityActionType;
  brand?: BrandId | '';
  category?: CategoryId | '';
  pc9?: string;
}

export interface ItemProgress {
  done: number;
  total: number;
  pct: number;
}

export interface GllMetric {
  id: string;
  label: string;
  val: number;
  tone: 'dark' | 'neutral' | 'success' | 'warning' | 'info';
}

export interface ToastMessage {
  id: string;
  text: string;
  type: 'info' | 'success' | 'error';
}
