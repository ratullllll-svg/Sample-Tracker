import type { BrandId, CategoryId, SampleItem } from '../types/sampling';
import {
  getItemProgress,
  isGeneralSealerOrFitSample,
  isSampleRejected,
  parseFlexibleDateTimestamp,
} from './samplingDomain';

export type SlaAlertRuleId =
  | 'due_date_over'
  | 'shrinkage_overdue'
  | 'cutting_overdue'
  | 'sewing_input_overdue'
  | 'wash_receive_overdue';

export interface SlaAlert {
  id: string;
  ruleId: SlaAlertRuleId;
  ruleShortLabel: string;
  title: string;
  message: string;
  severity: 'critical' | 'warning';
  overdueDays: number;
  elapsedHours: number;
  sampleId: string;
  pc9: string;
  pc5: string;
  color: string;
  brand: BrandId;
  category: CategoryId;
  deadline: string;
  merchandiser: string;
}

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

export const SLA_RULE_META: Record<
  SlaAlertRuleId,
  { shortLabel: string; description: string; scopeLabel: string; thresholdDays: number }
> = {
  due_date_over: {
    shortLabel: 'Due Over',
    description: 'Sample due date has passed before completion',
    scopeLabel: 'General Sampling (Levi’s, Orbico, Liverpool)',
    thresholdDays: 0,
  },
  shrinkage_overdue: {
    shortLabel: 'Shrinkage >2d',
    description: 'Fabric In-House done, Shrinkage not completed within 2 days',
    scopeLabel: 'General Sampling (Levi’s, Orbico, Liverpool)',
    thresholdDays: 2,
  },
  cutting_overdue: {
    shortLabel: 'Cutting >2d',
    description: 'Shrinkage done, Cutting not completed within 2 days',
    scopeLabel: 'General Sampling (Levi’s, Orbico, Liverpool)',
    thresholdDays: 2,
  },
  sewing_input_overdue: {
    shortLabel: 'Sewing >1d',
    description: 'Cutting done, Sewing Input not completed within 1 day',
    scopeLabel: 'General Sampling (Levi’s, Orbico, Liverpool)',
    thresholdDays: 1,
  },
  wash_receive_overdue: {
    shortLabel: 'Wash >2d',
    description: 'Wash Sent done, Wash Received not completed within 2 days',
    scopeLabel: 'General Sampling + Proto & GLL, LF & MS',
    thresholdDays: 2,
  },
};

const ALL_SLA_RULES: readonly SlaAlertRuleId[] = [
  'due_date_over',
  'shrinkage_overdue',
  'cutting_overdue',
  'sewing_input_overdue',
  'wash_receive_overdue',
];

const GENERAL_ALERT_BRANDS = new Set<BrandId>(['levis', 'orbico', 'liverpool']);

/**
 * Notification scope:
 * - Levi's, Orbico & Liverpool General Sampling (`category === 'general'`): all 5 SLA rules.
 * - Proto (`category === 'proto'`) & GLL, LF & MS (`category === 'gll_lf_ms'`): Wash Received >2d only.
 * - All other categories (e.g. `cs_sms`): no SLA notifications.
 */
export function getAllowedSlaRulesForSample(
  item: Pick<SampleItem, 'brand' | 'category'> & { sampleType?: string },
): SlaAlertRuleId[] {
  if (item.category === 'general' && GENERAL_ALERT_BRANDS.has(item.brand)) {
    if (isGeneralSealerOrFitSample(item.brand, item.category, item.sampleType)) {
      return ['due_date_over', 'sewing_input_overdue', 'wash_receive_overdue'];
    }
    return [...ALL_SLA_RULES];
  }
  if (item.category === 'proto' || item.category === 'gll_lf_ms') {
    return ['wash_receive_overdue'];
  }
  return [];
}

export function parseStageTimestamp(raw?: string): number | null {
  if (!raw) return null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;

  // Match local datetime-local format YYYY-MM-DDTHH:mm(:ss)?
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

function formatDurationLabel(elapsedHours: number): string {
  if (elapsedHours >= 48) {
    return `${Math.floor(elapsedHours / 24)}d`;
  }
  if (elapsedHours >= 24) {
    const days = Math.floor(elapsedHours / 24);
    const remHours = Math.floor(elapsedHours % 24);
    return remHours > 0 ? `${days}d ${remHours}h` : `${days}d`;
  }
  return `${Math.max(1, Math.floor(elapsedHours))}h`;
}

function getLocalDeadlineEndMs(deadlineRaw: string): number | null {
  const utcMidnight = parseFlexibleDateTimestamp(deadlineRaw);
  if (utcMidnight === null) return null;
  const dt = new Date(utcMidnight);
  // End of deadline day in local time (23:59:59.999)
  return new Date(
    dt.getUTCFullYear(),
    dt.getUTCMonth(),
    dt.getUTCDate(),
    23,
    59,
    59,
    999,
  ).getTime();
}

export function computeSlaAlertsForSample(
  item: SampleItem,
  nowMs = Date.now(),
): SlaAlert[] {
  const allowedRules = new Set<SlaAlertRuleId>(getAllowedSlaRulesForSample(item));
  if (allowedRules.size === 0) {
    return [];
  }

  const alerts: SlaAlert[] = [];
  const { done, total } = getItemProgress(item);
  const isCompleted = total > 0 && done === total;

  const pushAlert = (
    ruleId: SlaAlertRuleId,
    title: string,
    message: string,
    severity: 'critical' | 'warning',
    elapsedMs: number,
  ) => {
    const elapsedHours = Math.max(0, elapsedMs / HOUR_MS);
    const overdueDays = Math.max(1, Math.floor(elapsedMs / DAY_MS));
    alerts.push({
      id: `${item.id}::${ruleId}`,
      ruleId,
      ruleShortLabel: SLA_RULE_META[ruleId].shortLabel,
      title,
      message,
      severity,
      overdueDays,
      elapsedHours,
      sampleId: item.id,
      pc9: item.pc9,
      pc5: item.pc5,
      color: item.color,
      brand: item.brand,
      category: item.category,
      deadline: item.deadline,
      merchandiser: item.merchandiser,
    });
  };

  // 1. Due date over (General Sampling only; skip completed, sent, or Fit/Finish rejected)
  const isSentOrDone =
    isCompleted ||
    isSampleRejected(item) ||
    Boolean(item.stages?.sending_date?.checked) ||
    Boolean(item.stages?.awb?.checked);

  if (allowedRules.has('due_date_over') && !isSentOrDone && item.deadline) {
    const deadlineEnd = getLocalDeadlineEndMs(item.deadline);
    if (deadlineEnd !== null && nowMs > deadlineEnd) {
      const overdueMs = nowMs - deadlineEnd;
      const daysOver = Math.max(1, Math.ceil(overdueMs / DAY_MS));
      pushAlert(
        'due_date_over',
        `${item.pc9} — Due Date Over`,
        `Deadline ${item.deadline} passed (${daysOver}d overdue · ${done}/${total} stages done).`,
        'critical',
        overdueMs,
      );
    }
  }

  const stageChecked = (id: string) => Boolean(item.stages?.[id]?.checked);
  const stageTime = (id: string): number | null => {
    const raw = item.stages?.[id]?.date;
    return parseStageTimestamp(raw);
  };

  // 2. After Fabric In-House, within 2 days Shrinkage not completed (General Sampling only)
  if (
    allowedRules.has('shrinkage_overdue') &&
    stageChecked('fabric_inhouse') &&
    !stageChecked('shrinkage_done')
  ) {
    const startMs = stageTime('fabric_inhouse');
    if (startMs !== null && nowMs - startMs >= 2 * DAY_MS) {
      const elapsedMs = nowMs - startMs;
      pushAlert(
        'shrinkage_overdue',
        `${item.pc9} — Shrinkage Overdue`,
        `Fabric In-House completed ${formatDurationLabel(elapsedMs / HOUR_MS)} ago; Shrinkage not completed within 2 days.`,
        'warning',
        elapsedMs,
      );
    }
  }

  // 3. After Shrinkage completed, within 2 days Cutting not completed (General Sampling only)
  if (
    allowedRules.has('cutting_overdue') &&
    stageChecked('shrinkage_done') &&
    !stageChecked('cutting_status')
  ) {
    const startMs = stageTime('shrinkage_done');
    if (startMs !== null && nowMs - startMs >= 2 * DAY_MS) {
      const elapsedMs = nowMs - startMs;
      pushAlert(
        'cutting_overdue',
        `${item.pc9} — Cutting Overdue`,
        `Shrinkage completed ${formatDurationLabel(elapsedMs / HOUR_MS)} ago; Cutting not completed within 2 days.`,
        'warning',
        elapsedMs,
      );
    }
  }

  // 4. After Cutting completed, within 1 day Sewing Input not completed (General Sampling only)
  if (
    allowedRules.has('sewing_input_overdue') &&
    stageChecked('cutting_status') &&
    !stageChecked('sewing_input')
  ) {
    const startMs = stageTime('cutting_status');
    if (startMs !== null && nowMs - startMs >= 1 * DAY_MS) {
      const elapsedMs = nowMs - startMs;
      pushAlert(
        'sewing_input_overdue',
        `${item.pc9} — Sewing Input Overdue`,
        `Cutting completed ${formatDurationLabel(elapsedMs / HOUR_MS)} ago; Sewing Input not completed within 1 day.`,
        'critical',
        elapsedMs,
      );
    }
  }

  // 5. After Wash Sent, within 2 days Wash Received not completed (General Sampling, Proto, GLL/LF/MS)
  if (
    allowedRules.has('wash_receive_overdue') &&
    stageChecked('wash_sent') &&
    !stageChecked('wash_received')
  ) {
    const startMs = stageTime('wash_sent');
    if (startMs !== null && nowMs - startMs >= 2 * DAY_MS) {
      const elapsedMs = nowMs - startMs;
      pushAlert(
        'wash_receive_overdue',
        `${item.pc9} — Wash Receive Overdue`,
        `Wash Sent ${formatDurationLabel(elapsedMs / HOUR_MS)} ago; Wash Received not completed within 2 days.`,
        'warning',
        elapsedMs,
      );
    }
  }

  return alerts;
}

export function computeAllSlaAlerts(
  items: SampleItem[],
  nowMs = Date.now(),
): SlaAlert[] {
  const all: SlaAlert[] = [];
  for (const item of items) {
    all.push(...computeSlaAlertsForSample(item, nowMs));
  }
  // Sort critical first, then longest overdue first
  all.sort((a, b) => {
    if (a.severity !== b.severity) {
      return a.severity === 'critical' ? -1 : 1;
    }
    if (b.elapsedHours !== a.elapsedHours) {
      return b.elapsedHours - a.elapsedHours;
    }
    return a.pc9.localeCompare(b.pc9, undefined, { numeric: true });
  });
  return all;
}

export function indexAlertsBySampleId(alerts: SlaAlert[]): Map<string, SlaAlert[]> {
  const map = new Map<string, SlaAlert[]>();
  for (const alert of alerts) {
    const list = map.get(alert.sampleId);
    if (list) list.push(alert);
    else map.set(alert.sampleId, [alert]);
  }
  return map;
}
