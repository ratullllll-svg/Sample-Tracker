import test from 'node:test';
import assert from 'node:assert/strict';
import type { SampleItem } from '../types/sampling';
import { buildEmptyStages } from './samplingDomain';
import {
  buildDailyOutlookSummaryReport,
  buildMailtoHref,
  buildOutlookEmlDraft,
  buildOutlookWebComposeHref,
  DEFAULT_OUTLOOK_SENDER,
  isOutlookSummaryCategory,
  parseRecipientEmails,
} from './outlookSummary';

function makeItem(partial: Partial<SampleItem>): SampleItem {
  const brand = partial.brand ?? 'levis';
  const category = partial.category ?? 'gll_lf_ms';
  return {
    id: partial.id ?? 'id_1',
    brand,
    category,
    pc5: partial.pc5 ?? '0084U',
    pc9: partial.pc9 ?? '0084U-0010',
    gender: partial.gender ?? 'Men',
    color: partial.color ?? 'Dark Indigo',
    fabric: partial.fabric ?? 'Mill',
    faCode: partial.faCode ?? 'FA123',
    sampleType: partial.sampleType ?? 'GLL Sample',
    season: partial.season ?? 'H127',
    size: partial.size ?? '32X32',
    qty: partial.qty ?? 4,
    deadline: partial.deadline ?? '30-Apr-26',
    merchandiser: partial.merchandiser ?? 'Ratul',
    awbNumber: partial.awbNumber ?? '',
    stages: partial.stages ?? buildEmptyStages(brand, category),
    lastUpdatedBy: partial.lastUpdatedBy ?? 'Ratul',
    lastUpdatedAt: partial.lastUpdatedAt ?? '',
  };
}

test('isOutlookSummaryCategory enables button only for GLL/LF/MS and CS/SMS categories', () => {
  assert.equal(isOutlookSummaryCategory('gll_lf_ms'), true);
  assert.equal(isOutlookSummaryCategory('cs_sms'), true);
  assert.equal(isOutlookSummaryCategory('general'), false);
  assert.equal(isOutlookSummaryCategory('proto'), false);
});

test('parseRecipientEmails separates valid and invalid addresses and deduplicates cleanly', () => {
  const res = parseRecipientEmails(
    'buyer@levis.com; merch@dekkoisho.com, BUYER@levis.com\nbad-email',
  );
  assert.deepEqual(res.valid, ['buyer@levis.com', 'merch@dekkoisho.com']);
  assert.deepEqual(res.invalid, ['bad-email']);
});

test('buildDailyOutlookSummaryReport compiles today cutting & sewing updates, mailto link, Outlook Web link, and .eml draft', () => {
  const nowMs = new Date(2026, 3, 20, 17, 30, 0).getTime();

  const todayItem = makeItem({
    id: 's1',
    pc9: '0084U-0101',
    sampleType: 'GLL Sample',
    qty: 6,
    lastUpdatedAt: '2026-04-20T16:15',
    stages: {
      ...buildEmptyStages('levis', 'gll_lf_ms'),
      fabric_inhouse: { checked: true, date: '2026-04-18T10:00', updatedBy: 'Ratul' },
      cutting_status: { checked: true, date: '2026-04-20T11:20', updatedBy: 'Ratul' },
      sewing_input: { checked: true, date: '2026-04-20T15:05', updatedBy: 'Ratul' },
    },
  });

  const olderItem = makeItem({
    id: 's2',
    pc9: '0084U-0102',
    sampleType: 'LF Sample',
    qty: 3,
    lastUpdatedAt: '2026-04-18T12:00',
    stages: {
      ...buildEmptyStages('levis', 'gll_lf_ms'),
      fabric_inhouse: { checked: true, date: '2026-04-18T09:00', updatedBy: 'Ratul' },
    },
  });

  const report = buildDailyOutlookSummaryReport({
    items: [todayItem, olderItem],
    brandName: 'Levi’s',
    category: 'gll_lf_ms',
    categoryName: 'GLL, LF & MS Sampling',
    filterLabel: 'GLL',
    senderEmail: DEFAULT_OUTLOOK_SENDER,
    nowMs,
  });

  assert.equal(report.senderEmail, 'ratul.dgl@dekkoisho.com');
  assert.equal(report.totalSamples, 2);
  assert.equal(report.totalQty, 9);
  assert.equal(report.todayUpdatedCount, 1);
  assert.deepEqual(report.todayStageCounts, [
    { label: 'Cutting Status', count: 1 },
    { label: 'Sewing Input', count: 1 },
  ]);
  assert.ok(report.plainTextFull.includes('0084U-0101'));
  assert.ok(report.plainTextFull.includes('Cutting Status, Sewing Input'));
  assert.ok(report.plainTextFull.includes('Cutting Complete: 1'));
  assert.ok(report.plainTextCompact.length <= 1450);

  const mailto = buildMailtoHref({
    to: ['buyer@levis.com'],
    cc: ['lead@dekkoisho.com'],
    subject: report.subject,
    body: report.plainTextCompact,
  });
  assert.ok(mailto.startsWith('mailto:buyer@levis.com?'));
  assert.ok(mailto.includes('cc=lead%40dekkoisho.com'));

  const webHref = buildOutlookWebComposeHref({
    to: ['buyer@levis.com'],
    subject: report.subject,
    body: report.plainTextCompact,
  });
  assert.ok(webHref.startsWith('https://outlook.office.com/mail/deeplink/compose?'));

  const eml = buildOutlookEmlDraft({
    from: DEFAULT_OUTLOOK_SENDER,
    to: ['buyer@levis.com'],
    subject: report.subject,
    htmlBody: report.htmlBody,
  });
  assert.ok(eml.includes('From: ratul.dgl@dekkoisho.com'));
  assert.ok(eml.includes('X-Unsent: 1'));
  assert.ok(eml.includes('0084U-0101'));
});
