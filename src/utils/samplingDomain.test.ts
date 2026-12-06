import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeGllDashboardStats,
  computeGllSummaryMetrics,
  createSeedItems,
  detectBrandAndCategory,
  extractFaCode,
  filterSamples,
  getItemProgress,
  getNextStage,
  getStagesFor,
  normalizeExcelDate,
  parseRequisitionRows,
  reorderSampleItems,
} from './samplingDomain';

test('getStagesFor returns 17 stages for Levi’s GLL/LF/MS (starting with Trim Card & Sample & Pattern), 15 for Levi’s Proto, and 13 elsewhere', () => {
  const gllStages = getStagesFor('levis', 'gll_lf_ms');
  assert.equal(gllStages.length, 17);
  assert.deepEqual(
    gllStages.slice(0, 3).map((s) => s.id),
    ['trim_card', 'sample_and_pattern', 'fabric_inhouse'],
  );

  const protoStages = getStagesFor('levis', 'proto');
  assert.equal(protoStages.length, 15);
  assert.equal(protoStages[0].id, 'fabric_inhouse');

  assert.equal(getStagesFor('levis', 'general').length, 13);
  assert.equal(getStagesFor('orbico', 'general').length, 13);
  assert.equal(getStagesFor('orbico', 'cs_sms').length, 13);
  assert.equal(getStagesFor('liverpool', 'proto').length, 13);
});

test('detectBrandAndCategory routes Buyer and Sample Type into the exact Brand & Sub-Category', () => {
  assert.deepEqual(detectBrandAndCategory("Levi's Global", 'H127 Dev Sample'), {
    brand: 'levis',
    category: 'general',
  });
  assert.deepEqual(detectBrandAndCategory("Levi's", 'On-Site Proto'), {
    brand: 'levis',
    category: 'proto',
  });
  assert.deepEqual(detectBrandAndCategory("Levi's", 'GLL / LF Sample'), {
    brand: 'levis',
    category: 'gll_lf_ms',
  });
  assert.deepEqual(detectBrandAndCategory('Orbico Europe', 'CS/SMS Sample'), {
    brand: 'orbico',
    category: 'cs_sms',
  });
  assert.deepEqual(detectBrandAndCategory('Liverpool MX', 'First Proto'), {
    brand: 'liverpool',
    category: 'proto',
  });
});

test('extractFaCode extracts uppercase FA code or falls back cleanly', () => {
  assert.equal(extractFaCode('ARTISTIC MILLINERS — fa 408486'), 'FA408486');
  assert.equal(extractFaCode('SOORTY\nFA-442110'), 'FA-442110');
  assert.equal(extractFaCode(''), 'N/A');
});

test('normalizeExcelDate converts Excel serial date numbers accurately', () => {
  assert.equal(normalizeExcelDate(46122), '10 Apr 26');
  assert.equal(normalizeExcelDate('15-Apr-26'), '15-Apr-26');
  assert.equal(normalizeExcelDate(''), '');
});

test('getItemProgress and getNextStage compute exact counts and next unchecked stage', () => {
  const seeds = createSeedItems();
  const firstLevis = seeds.find((i) => i.id === 'lev-gen-1')!;
  assert.deepEqual(getItemProgress(firstLevis), { done: 3, total: 13, pct: 23 });
  assert.equal(getNextStage(firstLevis)?.id, 'sewing_input');

  const completedLiverpool = seeds.find((i) => i.id === 'liv-gen-1')!;
  assert.deepEqual(getItemProgress(completedLiverpool), { done: 13, total: 13, pct: 100 });
  assert.equal(getNextStage(completedLiverpool), null);
});

test('computeGllSummaryMetrics computes all 16 live KPIs including Trim Card and Sample & Pattern before Fabric Inhouse', () => {
  const seeds = createSeedItems();
  const metrics = computeGllSummaryMetrics(seeds);
  const byId = Object.fromEntries(metrics.map((m) => [m.id, m.val]));

  assert.equal(metrics.length, 16);
  assert.deepEqual(
    metrics.slice(0, 4).map((m) => m.id),
    ['total_pc9', 'trim_card', 'sample_and_pattern', 'fabric_inhouse'],
  );
  assert.equal(byId.total_pc9, 4);
  assert.equal(byId.trim_card, 4);
  assert.equal(byId.sample_and_pattern, 3);
  assert.equal(byId.fabric_inhouse, 4);
  assert.equal(byId.shrinkage_done, 4);
  assert.equal(byId.cutting_complete, 3);
  assert.equal(byId.cutting_pending, 1);
  assert.equal(byId.sewing_complete, 1);
  assert.equal(byId.in_sewing, 1);
  assert.equal(byId.sewing_pending, 1);
  assert.equal(byId.wash_receive, 1);
  assert.equal(byId.ready_to_send, 1);
});

test('filterSamples supports brand, category, search query, and status filters', () => {
  const seeds = createSeedItems();
  assert.equal(filterSamples(seeds, 'levis', 'general', '', 'all').length, 5);
  assert.equal(filterSamples(seeds, 'levis', 'general', '', 'pending').length, 1);
  assert.equal(filterSamples(seeds, 'levis', 'general', 'FA408486', 'all').length, 1);
  assert.equal(filterSamples(seeds, 'liverpool', 'general', '', 'completed').length, 1);
});

test('parseRequisitionRows parses Excel matrix, fills merged PC5 cells, routes brands, and deduplicates', () => {
  const seeds = createSeedItems();
  const rows = [
    ['Dekko Isho Group — Sample Requisition'],
    ['Buyer:', 'Orbico', 'Merchandiser:', 'Nadia', 'Date:', '20-Apr-26'],
    ['PC5', 'PC9', 'Gender', 'Color', 'Fabric & FA Code', 'Sample Type', 'Size', 'Qty', 'Deadline'],
    ['ORB90', 'ORB90-0001', 'Men', 'Ocean Indigo', 'ENVOY FA998811', 'CS/SMS Sample', '32X32', 5, '24-Apr-26'],
    ['', 'ORB90-0002', '', 'Sky Tint', 'ENVOY FA998812', '', '', 4, ''],
    ['ORB44', 'ORB44-0102', 'Men', 'Duplicate Row', 'ENVOY FA209311', 'Development Sample', '32X32', 3, '16-Apr-26'],
  ];

  const parsed = parseRequisitionRows(rows, seeds, 'Ratul', '2026-04-09T10:00');
  assert.equal(parsed.newItems.length, 2);
  assert.equal(parsed.skippedCount, 1);
  assert.equal(parsed.newItems[0].brand, 'orbico');
  assert.equal(parsed.newItems[0].category, 'cs_sms');
  assert.equal(parsed.newItems[0].faCode, 'FA998811');
  assert.equal(parsed.newItems[1].pc5, 'ORB90');
  assert.equal(parsed.newItems[1].sampleType, 'CS/SMS Sample');
});

test('reorderSampleItems moves an item to target index without mutating source array', () => {
  const seeds = createSeedItems();
  const reordered = reorderSampleItems(seeds, 'lev-gen-3', 'lev-gen-1');
  assert.equal(reordered[0].id, 'lev-gen-3');
  assert.equal(seeds[0].id, 'lev-gen-1');
});

test('computeGllDashboardStats computes KPI cards, ready percentage, and bar chart axis ticks', () => {
  const seeds = createSeedItems();
  const stats = computeGllDashboardStats(seeds);
  assert.equal(stats.totalPc9, 4);
  assert.equal(stats.fabricInhouse, 4);
  assert.equal(stats.cuttingPending, 1);
  assert.equal(stats.sewingPending, 1);
  assert.equal(stats.readyToSend, 1);
  assert.equal(stats.readyPct, 25);
  assert.equal(stats.stageMetrics.length, 15);
  assert.deepEqual(stats.axisTicks, [0, 1, 2, 3, 4]);

  const emptyStats = computeGllDashboardStats([]);
  assert.equal(emptyStats.totalPc9, 0);
  assert.equal(emptyStats.readyPct, 0);
  assert.deepEqual(emptyStats.axisTicks, [0]);
});

