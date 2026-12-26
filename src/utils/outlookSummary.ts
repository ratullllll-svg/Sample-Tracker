import type { CategoryId, SampleItem } from '../types/sampling';
import {
  computeGllSummaryMetrics,
  getItemProgress,
  getStagesFor,
  resolveSampleSeason,
} from './samplingDomain';

export const DEFAULT_OUTLOOK_SENDER = 'ratul.dgl@dekkoisho.com';

export type OutlookLaunchMode = 'mailto' | 'outlook_web' | 'eml_draft';

export interface ParsedEmailsResult {
  valid: string[];
  invalid: string[];
}

export interface TodayUpdatedSampleDetail {
  item: SampleItem;
  updatedStagesToday: string[];
  updatedDetailsToday: boolean;
  progressDone: number;
  progressTotal: number;
  progressPct: number;
}

export interface DailyOutlookSummaryReport {
  dateLabel: string;
  scopeLabel: string;
  senderEmail: string;
  subject: string;
  totalSamples: number;
  totalQty: number;
  todayUpdatedCount: number;
  todayStageCounts: { label: string; count: number }[];
  overallMetrics: { label: string; val: number }[];
  todayUpdatedDetails: TodayUpdatedSampleDetail[];
  plainTextFull: string;
  plainTextCompact: string;
  htmlBody: string;
}

export function isOutlookSummaryCategory(category: CategoryId): boolean {
  return category === 'gll_lf_ms' || category === 'cs_sms';
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function parseRecipientEmails(raw: string): ParsedEmailsResult {
  const tokens = String(raw || '')
    .split(/[\s,;]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  const valid: string[] = [];
  const invalid: string[] = [];
  const seen = new Set<string>();

  for (const token of tokens) {
    const lower = token.toLowerCase();
    if (EMAIL_PATTERN.test(token)) {
      if (!seen.has(lower)) {
        seen.add(lower);
        valid.push(token);
      }
    } else {
      invalid.push(token);
    }
  }

  return { valid, invalid };
}

function parseLocalTimestampMs(raw?: string): number | null {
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
  return Number.isNaN(parsed) ? null : parsed;
}

function getTodayWindow(nowMs: number): { startMs: number; endMs: number; dateLabel: string } {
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
  const dateLabel = dt.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  return { startMs, endMs: startMs + 24 * 60 * 60 * 1000, dateLabel };
}

function computeCategorySummaryMetrics(
  items: SampleItem[],
  category: CategoryId,
): { label: string; val: number }[] {
  if (category === 'gll_lf_ms') {
    return computeGllSummaryMetrics(items).map((m) => ({ label: m.label, val: m.val }));
  }

  const checked = (item: SampleItem, id: string) => Boolean(item.stages?.[id]?.checked);
  return [
    { label: 'Total PC9', val: items.length },
    { label: 'Fabric Inhouse', val: items.filter((i) => checked(i, 'fabric_inhouse')).length },
    { label: 'Shrinkage Done', val: items.filter((i) => checked(i, 'shrinkage_done')).length },
    { label: 'Cutting Complete', val: items.filter((i) => checked(i, 'cutting_status')).length },
    {
      label: 'Cutting Pending',
      val: items.filter((i) => checked(i, 'fabric_inhouse') && !checked(i, 'cutting_status')).length,
    },
    { label: 'Sewing Complete', val: items.filter((i) => checked(i, 'sewing_output')).length },
    {
      label: 'In Sewing',
      val: items.filter((i) => checked(i, 'sewing_input') && !checked(i, 'sewing_output')).length,
    },
    {
      label: 'Sewing Pending',
      val: items.filter((i) => checked(i, 'cutting_status') && !checked(i, 'sewing_input')).length,
    },
    { label: 'Wash Receive', val: items.filter((i) => checked(i, 'wash_received')).length },
    { label: 'In Finishing', val: items.filter((i) => checked(i, 'in_finishing')).length },
    { label: 'Ready for Review', val: items.filter((i) => checked(i, 'ready_for_review')).length },
    { label: 'Ready to sent', val: items.filter((i) => checked(i, 'ready_to_send')).length },
    { label: 'Sent / AWB', val: items.filter((i) => checked(i, 'awb') || checked(i, 'sending_date')).length },
  ];
}

function escapeHtml(value: string): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildDailyOutlookSummaryReport(params: {
  items: SampleItem[];
  brandName: string;
  category: CategoryId;
  categoryName: string;
  filterLabel?: string | null;
  senderEmail?: string;
  nowMs?: number;
}): DailyOutlookSummaryReport {
  const {
    items,
    brandName,
    category,
    categoryName,
    filterLabel = null,
    senderEmail = DEFAULT_OUTLOOK_SENDER,
    nowMs = Date.now(),
  } = params;

  const { startMs, endMs, dateLabel } = getTodayWindow(nowMs);
  const cleanSender = senderEmail.trim() || DEFAULT_OUTLOOK_SENDER;
  const scopeLabel = filterLabel
    ? `${brandName} — ${categoryName} (${filterLabel})`
    : `${brandName} — ${categoryName}`;

  const totalQty = items.reduce((sum, item) => sum + (Number(item.qty) || 0), 0);
  const overallMetrics = computeCategorySummaryMetrics(items, category);

  const todayStageCountMap = new Map<string, { label: string; order: number; count: number }>();
  const todayUpdatedDetails: TodayUpdatedSampleDetail[] = [];

  for (const item of items) {
    const stages = getStagesFor(item.brand, item.category, item.sampleType, item.stages);
    const updatedStagesToday: string[] = [];

    stages.forEach((stage, idx) => {
      const entry = item.stages?.[stage.id];
      if (!entry?.checked) return;
      const ts = parseLocalTimestampMs(entry.date);
      if (ts !== null && ts >= startMs && ts < endMs) {
        updatedStagesToday.push(stage.label);
        const existing = todayStageCountMap.get(stage.id);
        if (existing) {
          existing.count += 1;
        } else {
          todayStageCountMap.set(stage.id, { label: stage.label, order: idx, count: 1 });
        }
      }
    });

    const itemUpdatedTs = parseLocalTimestampMs(item.lastUpdatedAt);
    const updatedDetailsToday = Boolean(
      itemUpdatedTs !== null && itemUpdatedTs >= startMs && itemUpdatedTs < endMs,
    );

    if (updatedStagesToday.length > 0 || updatedDetailsToday) {
      const progress = getItemProgress(item);
      todayUpdatedDetails.push({
        item,
        updatedStagesToday,
        updatedDetailsToday,
        progressDone: progress.done,
        progressTotal: progress.total,
        progressPct: progress.pct,
      });
    }
  }

  const todayStageCounts = Array.from(todayStageCountMap.values())
    .sort((a, b) => a.order - b.order)
    .map(({ label, count }) => ({ label, count }));

  const subject = `Daily Sampling Summary (${dateLabel}) — ${scopeLabel}`;

  const linesFull: string[] = [
    `Daily Sampling Summary — ${dateLabel}`,
    `Section: ${scopeLabel}`,
    `Total Tracked: ${items.length} PC9 (${totalQty} pcs)`,
    `Updated Today: ${todayUpdatedDetails.length} PC9`,
    '',
  ];

  if (todayStageCounts.length > 0) {
    linesFull.push('TODAY STAGE UPDATES:');
    for (const s of todayStageCounts) {
      linesFull.push(`- ${s.label}: ${s.count} PC9`);
    }
    linesFull.push('');
  }

  linesFull.push('PRODUCTION SUMMARY:');
  for (const m of overallMetrics) {
    linesFull.push(`- ${m.label}: ${m.val}`);
  }
  linesFull.push('');

  linesFull.push('TODAY UPDATED SAMPLES:');
  if (todayUpdatedDetails.length === 0) {
    linesFull.push('- No stage or sample detail updates recorded today yet.');
  } else {
    for (const detail of todayUpdatedDetails) {
      const { item, updatedStagesToday, progressDone, progressTotal, progressPct } = detail;
      const season = resolveSampleSeason(item);
      const stagePart =
        updatedStagesToday.length > 0 ? updatedStagesToday.join(', ') : 'Sample details updated';
      const metaParts = [
        item.pc9,
        item.sampleType,
        season || null,
        `${item.qty} pcs`,
        `${progressDone}/${progressTotal} (${progressPct}%)`,
        stagePart,
        item.awbNumber ? `AWB ${item.awbNumber}` : null,
      ].filter(Boolean);
      linesFull.push(`- ${metaParts.join(' | ')}`);
    }
  }
  linesFull.push('');
  linesFull.push(`Sent by: ${cleanSender}`);

  const plainTextFull = linesFull.join('\n');

  // Build URL-safe compact version for mailto / Outlook Web URL limits (~1450 chars max)
  const keyMetricLabels = new Set([
    'Total PC9',
    'Fabric Inhouse',
    'Cutting Plan',
    'Cutting Complete',
    'Cutting Pending',
    'Sewing Complete',
    'In Sewing',
    'Sewing Pending',
    'Wash Receive',
    'In Finishing',
    'Ready to sent',
  ]);
  const compactMetrics = overallMetrics.filter((m) => keyMetricLabels.has(m.label));
  const compactLines: string[] = [
    `Daily Sampling Summary (${dateLabel})`,
    `Section: ${scopeLabel} | Updated Today: ${todayUpdatedDetails.length} PC9`,
    '',
    'Production Summary:',
    ...compactMetrics.map((m) => `- ${m.label}: ${m.val}`),
  ];
  if (todayStageCounts.length > 0) {
    compactLines.push('');
    compactLines.push('Today Stage Activity:');
    for (const s of todayStageCounts.slice(0, 8)) {
      compactLines.push(`- ${s.label}: ${s.count} PC9`);
    }
  }
  if (todayUpdatedDetails.length > 0) {
    compactLines.push('');
    compactLines.push('Today Updated PC9s:');
    for (const detail of todayUpdatedDetails.slice(0, 8)) {
      const stagePart =
        detail.updatedStagesToday.length > 0
          ? detail.updatedStagesToday.slice(0, 3).join(', ')
          : 'Details updated';
      compactLines.push(
        `- ${detail.item.pc9} (${detail.item.sampleType}): ${stagePart} [${detail.progressDone}/${detail.progressTotal}]`,
      );
    }
    if (todayUpdatedDetails.length > 8) {
      compactLines.push(`...and ${todayUpdatedDetails.length - 8} more PC9 updated today.`);
    }
  }
  compactLines.push('');
  compactLines.push(`Sent via Dekko Isho Tracker (${cleanSender})`);

  let plainTextCompact = compactLines.join('\n');
  if (plainTextCompact.length > 1400) {
    plainTextCompact = `${plainTextCompact.slice(0, 1360)}\n... (full summary copied)`;
  }

  const metricRowsHtml = overallMetrics
    .map(
      (m) => `
      <tr>
        <td style="padding:6px 10px;border:1px solid #e2e8f0;font-size:13px;color:#334155;">${escapeHtml(m.label)}</td>
        <td style="padding:6px 10px;border:1px solid #e2e8f0;font-size:13px;font-weight:700;color:#0f172a;text-align:right;font-family:Consolas,monospace;">${m.val}</td>
      </tr>`,
    )
    .join('');

  const todayRowsHtml =
    todayUpdatedDetails.length === 0
      ? `<tr><td colspan="5" style="padding:10px;border:1px solid #e2e8f0;font-size:13px;color:#64748b;text-align:center;">No updates recorded today yet.</td></tr>`
      : todayUpdatedDetails
          .map((d) => {
            const season = resolveSampleSeason(d.item);
            const stageText =
              d.updatedStagesToday.length > 0
                ? d.updatedStagesToday.join(', ')
                : 'Sample details updated';
            return `
            <tr>
              <td style="padding:6px 10px;border:1px solid #e2e8f0;font-size:12px;font-family:Consolas,monospace;font-weight:700;color:#0f172a;">${escapeHtml(d.item.pc9)}</td>
              <td style="padding:6px 10px;border:1px solid #e2e8f0;font-size:12px;color:#334155;">${escapeHtml(d.item.sampleType)}${season ? ` (${escapeHtml(season)})` : ''}</td>
              <td style="padding:6px 10px;border:1px solid #e2e8f0;font-size:12px;color:#334155;text-align:right;font-family:Consolas,monospace;">${d.item.qty}</td>
              <td style="padding:6px 10px;border:1px solid #e2e8f0;font-size:12px;color:#047857;font-weight:600;">${escapeHtml(stageText)}</td>
              <td style="padding:6px 10px;border:1px solid #e2e8f0;font-size:12px;font-family:Consolas,monospace;color:#334155;text-align:right;">${d.progressDone}/${d.progressTotal} (${d.progressPct}%)</td>
            </tr>`;
          })
          .join('');

  const htmlBody = `<!doctype html>
<html>
<body style="font-family:Segoe UI,Arial,sans-serif;color:#0f172a;margin:0;padding:16px;background:#ffffff;">
  <div style="max-width:740px;margin:0 auto;">
    <h2 style="margin:0 0 4px 0;font-size:17px;color:#0f172a;">Daily Sampling Summary — ${escapeHtml(dateLabel)}</h2>
    <p style="margin:0 0 14px 0;font-size:13px;color:#475569;">
      <strong>Section:</strong> ${escapeHtml(scopeLabel)} &nbsp;|&nbsp;
      <strong>Tracked:</strong> ${items.length} PC9 (${totalQty} pcs) &nbsp;|&nbsp;
      <strong>Updated Today:</strong> ${todayUpdatedDetails.length} PC9
    </p>

    <h3 style="margin:14px 0 6px 0;font-size:13px;text-transform:uppercase;letter-spacing:0.04em;color:#334155;">Production Summary</h3>
    <table style="border-collapse:collapse;width:100%;max-width:420px;margin-bottom:16px;">
      <thead>
        <tr style="background:#f1f5f9;">
          <th style="padding:7px 10px;border:1px solid #e2e8f0;font-size:12px;text-align:left;color:#334155;">Stage / Metric</th>
          <th style="padding:7px 10px;border:1px solid #e2e8f0;font-size:12px;text-align:right;color:#334155;">PC9 Count</th>
        </tr>
      </thead>
      <tbody>${metricRowsHtml}</tbody>
    </table>

    <h3 style="margin:14px 0 6px 0;font-size:13px;text-transform:uppercase;letter-spacing:0.04em;color:#334155;">Today's Updated Samples (${todayUpdatedDetails.length})</h3>
    <table style="border-collapse:collapse;width:100%;">
      <thead>
        <tr style="background:#f1f5f9;">
          <th style="padding:7px 10px;border:1px solid #e2e8f0;font-size:12px;text-align:left;color:#334155;">PC9</th>
          <th style="padding:7px 10px;border:1px solid #e2e8f0;font-size:12px;text-align:left;color:#334155;">Sample Type</th>
          <th style="padding:7px 10px;border:1px solid #e2e8f0;font-size:12px;text-align:right;color:#334155;">Qty</th>
          <th style="padding:7px 10px;border:1px solid #e2e8f0;font-size:12px;text-align:left;color:#334155;">Updated Today</th>
          <th style="padding:7px 10px;border:1px solid #e2e8f0;font-size:12px;text-align:right;color:#334155;">Progress</th>
        </tr>
      </thead>
      <tbody>${todayRowsHtml}</tbody>
    </table>

    <p style="margin-top:16px;font-size:12px;color:#64748b;">
      Prepared via Dekko Isho Group Daily Sampling Tracker &middot; Sender: ${escapeHtml(cleanSender)}
    </p>
  </div>
</body>
</html>`;

  return {
    dateLabel,
    scopeLabel,
    senderEmail: cleanSender,
    subject,
    totalSamples: items.length,
    totalQty,
    todayUpdatedCount: todayUpdatedDetails.length,
    todayStageCounts,
    overallMetrics,
    todayUpdatedDetails,
    plainTextFull,
    plainTextCompact,
    htmlBody,
  };
}

export function buildMailtoHref(params: {
  to: string[];
  cc?: string[];
  subject: string;
  body: string;
}): string {
  const toPart = params.to.join(',');
  const queryParts: string[] = [];
  if (params.cc && params.cc.length > 0) {
    queryParts.push(`cc=${encodeURIComponent(params.cc.join(','))}`);
  }
  queryParts.push(`subject=${encodeURIComponent(params.subject)}`);
  queryParts.push(`body=${encodeURIComponent(params.body)}`);
  return `mailto:${toPart}?${queryParts.join('&')}`;
}

export function buildOutlookWebComposeHref(params: {
  to: string[];
  cc?: string[];
  subject: string;
  body: string;
}): string {
  const queryParts: string[] = [
    `to=${encodeURIComponent(params.to.join(';'))}`,
    `subject=${encodeURIComponent(params.subject)}`,
    `body=${encodeURIComponent(params.body)}`,
  ];
  if (params.cc && params.cc.length > 0) {
    queryParts.push(`cc=${encodeURIComponent(params.cc.join(';'))}`);
  }
  return `https://outlook.office.com/mail/deeplink/compose?${queryParts.join('&')}`;
}

export function buildOutlookEmlDraft(params: {
  from: string;
  to: string[];
  cc?: string[];
  subject: string;
  htmlBody: string;
}): string {
  const cleanFrom = params.from.trim() || DEFAULT_OUTLOOK_SENDER;
  const headers = [
    `From: ${cleanFrom}`,
    `To: ${params.to.join(', ')}`,
    ...(params.cc && params.cc.length > 0 ? [`Cc: ${params.cc.join(', ')}`] : []),
    `Subject: ${params.subject}`,
    'X-Unsent: 1',
    'MIME-Version: 1.0',
    'Content-Type: text/html; charset="UTF-8"',
    'Content-Transfer-Encoding: 8bit',
  ];
  return `${headers.join('\r\n')}\r\n\r\n${params.htmlBody}`;
}
