export type BrandId = 'levis' | 'orbico' | 'liverpool';

export type CategoryId = 'general' | 'proto' | 'gll_lf_ms' | 'cs_sms';

export type StatusFilter = 'all' | 'in_progress' | 'completed' | 'pending';

export type OrganizeMode = 'date' | 'pc5' | 'sample_type' | 'merchandiser' | 'custom';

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
}

export interface StageProgressEntry {
  checked: boolean;
  date: string;
  updatedBy: string;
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
  size: string;
  qty: number;
  deadline: string;
  merchandiser: string;
  awbNumber: string;
  stages: Record<string, StageProgressEntry>;
  lastUpdatedBy: string;
  lastUpdatedAt: string;
}

export interface RecentActivity {
  text: string;
  user: string;
  time: string;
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
