import test from 'node:test';
import assert from 'node:assert/strict';
import type { SampleItem } from '../types/sampling';
import {
  applyBulkEditToSamples,
  applyBulkStageUpdateToSamples,
  applyCopyTypeToSampleType,
  buildEmptyStages,
  buildSampleIdentityKey,
  buildSampleItemsFromDrafts,
  collectBulkStageOptions,
  computeGllDashboardStats,
  computeGllSummaryMetrics,
  createSeedItems,
  detectBrandAndCategory,
  extractFaCode,
  extractSeasonCode,
  filterSamples,
  formatCanonicalDateLabel,
  getItemProgress,
  getInitialVisibleCardLimit,
  getNextStage,
  getSampleTypeFilterOptions,
  getSeasonFilterOptions,
  getStagesFor,
  getStatusFilterDisplayLabel,
  getStatusFilterOptions,
  groupAndOrganizeSamples,
  isDuplicateSample,
  matchesSampleTypeFilter,
  mergeStagesForCategory,
  normalizeExcelDate,
  normalizeSeasonLabel,
  paginateSampleGroups,
  parseFlexibleDateTimestamp,
  parseQtyValue,
  parseRequisitionRows,
  reorderSampleItems,
  resolveSampleSeason,
  sanitizeWorkspaceId,
  shouldDefaultCollapseDashboard,
  sortDraftsDateWise,
} from './samplingDomain';
import { buildExportFileName, buildExportRows } from './excelService';
import { computeGeneralDashboardStats } from './generalDashboardMetrics';
import { sanitizeStagesMap } from './firestoreSync';

test('getStagesFor returns 18 stages for Levi’s GLL/LF/MS (starting with Trim Card & Sample & Pattern), 20 for Proto workflow, and 13 elsewhere', () => {
  const gllStages = getStagesFor('levis', 'gll_lf_ms');
  assert.equal(gllStages.length, 18);
  assert.deepEqual(
    gllStages.slice(0, 6).map((s) => s.id),
    ['trim_card', 'sample_and_pattern', 'fabric_inhouse', 'shrinkage_done', 'cutting_plan', 'cutting_status'],
  );

  const protoStages = getStagesFor('levis', 'proto');
  assert.equal(protoStages.length, 20);
  assert.equal(protoStages[0].id, 'fabric_inhouse');
  assert.equal(protoStages[1].id, 'shrinkage_done');
  assert.equal(getStagesFor('orbico', 'proto').length, 20);
  assert.equal(getStagesFor('liverpool', 'proto').length, 20);

  assert.equal(getStagesFor('levis', 'general').length, 13);
  assert.equal(getStagesFor('orbico', 'general').length, 13);
  assert.equal(getStagesFor('orbico', 'cs_sms').length, 13);
});

test('detectBrandAndCategory routes Buyer and Sample Type into the exact Brand & Sub-Category without false-positive substring matches', () => {
  assert.deepEqual(detectBrandAndCategory("Levi's Global", 'H127 Dev Sample'), {
    brand: 'levis',
    category: 'general',
  });
  // Words containing "ms" or "lf" as substrings must NOT falsely trigger GLL, LF & MS
  assert.deepEqual(detectBrandAndCategory("Levi's", 'Sealer Trims & Self Fabric'), {
    brand: 'levis',
    category: 'general',
  });
  assert.deepEqual(detectBrandAndCategory("Levi's", 'SMS Sample'), {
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
  assert.deepEqual(detectBrandAndCategory("Levi's", 'MS Sample'), {
    brand: 'levis',
    category: 'gll_lf_ms',
  });
  assert.deepEqual(detectBrandAndCategory("Levi's", 'Merchant sample'), {
    brand: 'levis',
    category: 'gll_lf_ms',
  });
  // Explicit category column takes effect even when sample type is generic
  assert.deepEqual(detectBrandAndCategory("Levi's", 'Development Sample', 'GLL, LF & MS Sampling'), {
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

test('normalizeExcelDate and parseQtyValue handle Excel serials, string serials, Date objects, and text qty formats', () => {
  assert.equal(normalizeExcelDate(46122), '10 Apr 26');
  assert.equal(normalizeExcelDate('46122'), '10 Apr 26');
  assert.equal(normalizeExcelDate('15-Apr-26'), '15-Apr-26');
  assert.equal(normalizeExcelDate(''), '');

  assert.equal(parseQtyValue(5), 5);
  assert.equal(parseQtyValue('4 pcs'), 4);
  assert.equal(parseQtyValue('PCS 12'), 12);
  assert.equal(parseQtyValue(''), 1);
  assert.equal(parseQtyValue(-3), 1);
});

test('getItemProgress and getNextStage compute exact counts and next unchecked stage', () => {
  const seeds = createSeedItems();
  const firstLevis = seeds.find((i) => i.id === 'lev-gen-1')!;
  assert.deepEqual(getItemProgress(firstLevis), { done: 3, total: 12, pct: 25 });
  assert.equal(getNextStage(firstLevis)?.id, 'sewing_input');

  const completedLiverpool = seeds.find((i) => i.id === 'liv-gen-1')!;
  assert.deepEqual(getItemProgress(completedLiverpool), { done: 12, total: 12, pct: 100 });
  assert.equal(getNextStage(completedLiverpool), null);
});

test('computeGllSummaryMetrics computes all 16 live KPIs including Trim Card and Sample & Pattern before Fabric Inhouse', () => {
  const seeds = createSeedItems();
  const metrics = computeGllSummaryMetrics(seeds);
  const byId = Object.fromEntries(metrics.map((m) => [m.id, m.val]));

  assert.equal(metrics.length, 19);
  assert.deepEqual(
    metrics.slice(0, 4).map((m) => m.id),
    ['total_pc9', 'trim_card', 'sample_and_pattern', 'fabric_inhouse'],
  );
  assert.equal(byId.total_pc9, 4);
  assert.equal(byId.trim_card, 3);
  assert.equal(byId.sample_and_pattern, 2);
  assert.equal(byId.fabric_inhouse, 4);
  assert.equal(byId.shrinkage_done, 4);
  assert.equal(byId.cutting_plan, 0);
  assert.equal(byId.cutting_complete, 3);
  assert.equal(byId.cutting_pending, 1);
  assert.equal(byId.sewing_complete, 1);
  assert.equal(byId.in_sewing, 1);
  assert.equal(byId.sewing_pending, 1);
  assert.equal(byId.wash_receive, 1);
  assert.equal(byId.fit_approved, 0);
  assert.equal(byId.fit_rejected, 0);
  assert.equal(byId.ready_to_send, 1);
});

test('filterSamples supports brand, category, search query, and status filters', () => {
  const seeds = createSeedItems();
  assert.equal(filterSamples(seeds, 'levis', 'general', '', 'all').length, 5);
  assert.equal(filterSamples(seeds, 'levis', 'general', '', 'pending').length, 1);
  assert.equal(filterSamples(seeds, 'levis', 'general', 'FA408486', 'all').length, 1);
  assert.equal(filterSamples(seeds, 'liverpool', 'general', '', 'completed').length, 1);
});

test('parseRequisitionRows handles merged cells, metadata across blank cells, column collisions, separate Fabric/FA/Category, and review drafts', () => {
  const seeds = createSeedItems();
  const rows = [
    ['Dekko Isho Group — Sample Requisition'],
    ['Buyer:', '', "Levi's", 'Merchandiser:', '', 'Nadia', 'Date:', '', '20-Apr-26'],
    [
      'Factory',
      'Category',
      'PC5',
      'PC9',
      'Gender',
      'Color / Finish',
      'Fabric Type',
      'Fabric / Mill',
      'FA Code',
      'Sample Type',
      'Size',
      'Qty',
      'Deadline',
      'AWB',
    ],
    [
      'Dekko Unit 2',
      'GLL, LF & MS Sampling',
      '00501',
      '00501-9901',
      'Men',
      'Midnight Rinse',
      '12oz Rigid',
      'ARTISTIC MILLINERS',
      'FA409999',
      'GLL Sample',
      '32X32',
      '4 pcs',
      46132,
      'DHL-8821',
    ],
    [
      'Dekko Unit 2',
      '',
      '',
      '00501-9902',
      '',
      'Vintage Tint',
      '12oz Rigid',
      'SOORTY MILL',
      'FA409998',
      'Sealer Trims',
      '',
      '6 pcs',
      '',
      '',
    ],
    [
      'Dekko Unit 2',
      'General Sampling',
      '0084U',
      '0084U-0016',
      'Men',
      'Duplicate Levi General',
      '12oz',
      'ARTISTIC',
      'FA408486',
      'Sealer Sample',
      '32X32',
      3,
      '18-Apr-26',
      '',
    ],
  ];

  const parsed = parseRequisitionRows(rows, seeds, 'Ratul', '2026-04-09T10:00', 'GLL Sheet');
  assert.equal(parsed.detectedBuyer, "Levi's");
  assert.equal(parsed.detectedMerchandiser, 'Nadia');
  assert.equal(parsed.detectedDate, '20-Apr-26');
  assert.equal(parsed.reviewDrafts.length, 3);
  assert.equal(parsed.newItems.length, 2);
  assert.equal(parsed.skippedCount, 1);

  const first = parsed.reviewDrafts[0];
  assert.equal(first.brand, 'levis');
  assert.equal(first.category, 'gll_lf_ms');
  assert.equal(first.pc5, '00501');
  assert.equal(first.pc9, '00501-9901');
  assert.equal(first.faCode, 'FA409999');
  assert.equal(first.fabric, 'ARTISTIC MILLINERS');
  assert.equal(first.sampleType, 'GLL Sample');
  assert.equal(first.qty, 4);
  assert.equal(first.awbNumber, 'DHL-8821');
  assert.equal(first.selected, true);
  assert.equal(first.isDuplicate, false);
  assert.equal(first.sheetName, 'GLL Sheet');

  // Second row inherits PC5 and does NOT get polluted by "Factory" column for FA code or "Fabric Type" for Sample Type
  const second = parsed.reviewDrafts[1];
  assert.equal(second.pc5, '00501');
  assert.equal(second.faCode, 'FA409998');
  assert.equal(second.sampleType, 'Sealer Trims');
  assert.equal(second.qty, 6);

  // Third row matches existing Levi's General 0084U-0016 and is flagged duplicate in reviewDrafts
  const third = parsed.reviewDrafts[2];
  assert.equal(third.isDuplicate, true);
  assert.equal(third.selected, false);
  assert.equal(isDuplicateSample('levis', 'general', '0084U-0016', seeds), true);
});

test('mergeStagesForCategory preserves completed stages when editing Brand or Category', () => {
  const seeds = createSeedItems();
  const levisGen = seeds.find((i) => i.id === 'lev-gen-1')!;
  const mergedToGll = mergeStagesForCategory('levis', 'gll_lf_ms', levisGen.stages);

  assert.equal(Object.keys(mergedToGll).length, 18);
  assert.equal(mergedToGll.trim_card.checked, false);
  assert.equal(mergedToGll.sample_and_pattern.checked, false);
  assert.equal(mergedToGll.fabric_inhouse.checked, true);
  assert.equal(mergedToGll.shrinkage_done.checked, true);
  assert.equal(mergedToGll.cutting_plan.checked, false);
  assert.equal(mergedToGll.cutting_status.checked, true);
});

test('buildSampleItemsFromDrafts converts edited selected drafts and skips unselected or blank PC9 rows', () => {
  const drafts = [
    {
      draftId: 'd1',
      sourceRowNumber: 4,
      sheetName: 'Sheet1',
      selected: true,
      isDuplicate: false,
      brand: 'levis' as const,
      category: 'gll_lf_ms' as const,
      pc5: '00501',
      pc9: '00501-8888',
      gender: 'Men',
      color: 'Edited Deep Wash',
      fabric: 'ARTISTIC MILLINERS',
      faCode: 'FA991122',
      sampleType: 'GLL Sample',
      season: 'H127',
      size: '32X32',
      qty: 9,
      deadline: '28-Apr-26',
      merchandiser: 'Nadia',
      awbNumber: 'DHL-550',
    },
    {
      draftId: 'd2',
      sourceRowNumber: 5,
      sheetName: 'Sheet1',
      selected: false,
      isDuplicate: true,
      brand: 'levis' as const,
      category: 'general' as const,
      pc5: '00501',
      pc9: '00501-3421',
      gender: 'Men',
      color: 'Skipped',
      fabric: '',
      faCode: 'N/A',
      sampleType: 'Sealer',
      season: 'H226',
      size: '32X32',
      qty: 2,
      deadline: 'TBD',
      merchandiser: 'Nadia',
      awbNumber: '',
    },
  ];

  const built = buildSampleItemsFromDrafts(drafts, 'Ratul', '2026-04-09T11:00');
  assert.equal(built.length, 1);
  assert.equal(built[0].pc9, '00501-8888');
  assert.equal(built[0].color, 'Edited Deep Wash');
  assert.equal(built[0].qty, 9);
  assert.equal(built[0].awbNumber, 'DHL-550');
  assert.equal(Object.keys(built[0].stages).length, 18);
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
  assert.equal(stats.stageMetrics.length, 18);
  assert.deepEqual(stats.axisTicks, [0, 1, 2, 3, 4]);

  const emptyStats = computeGllDashboardStats([]);
  assert.equal(emptyStats.totalPc9, 0);
  assert.equal(emptyStats.readyPct, 0);
  assert.deepEqual(emptyStats.axisTicks, [0]);
});

test('parseFlexibleDateTimestamp and formatCanonicalDateLabel unify equivalent deadline formats chronologically', () => {
  const ts1 = parseFlexibleDateTimestamp('17 Dec 26');
  const ts2 = parseFlexibleDateTimestamp('17-Dec-2026');
  const ts3 = parseFlexibleDateTimestamp('2026-12-17');
  const tsLater = parseFlexibleDateTimestamp('30 Dec 26');

  assert.ok(ts1 !== null && tsLater !== null);
  assert.equal(ts1, ts2);
  assert.equal(ts1, ts3);
  assert.ok(ts1 < tsLater);
  assert.equal(parseFlexibleDateTimestamp('TBD'), null);
  assert.equal(parseFlexibleDateTimestamp(''), null);

  assert.equal(formatCanonicalDateLabel('17-Dec-26'), '17 Dec 26');
  assert.equal(formatCanonicalDateLabel('2026-12-17'), '17 Dec 26');
  assert.equal(formatCanonicalDateLabel('TBD'), 'No Deadline / TBD');
});

test('groupAndOrganizeSamples organizes samples chronologically date-wise and supports PC5, Sample Type, Merchandiser, and Custom modes', () => {
  const seeds = createSeedItems().filter((i) => i.brand === 'levis' && i.category === 'gll_lf_ms');
  // Deliberately shuffle deadlines: 15-Apr-26, TBD, 14-Apr-26, 14 Apr 26 (equivalent format)
  const mixed = [
    { ...seeds[2], deadline: '15-Apr-26', pc5: '18881', pc9: '18881-0192' },
    { ...seeds[3], deadline: 'TBD', pc5: '18881', pc9: '18881-0195' },
    { ...seeds[1], deadline: '14 Apr 26', pc5: '00505', pc9: '00505-2811' },
    { ...seeds[0], deadline: '14-Apr-26', pc5: '00501', pc9: '00501-3420' },
  ];

  const dateGroups = groupAndOrganizeSamples(mixed, 'date');
  assert.equal(dateGroups.length, 3);
  assert.deepEqual(
    dateGroups.map((g) => g.label),
    ['14 Apr 26', '15 Apr 26', 'No Deadline / TBD'],
  );
  // Equivalent formats "14 Apr 26" and "14-Apr-26" merge into one group sorted by PC5 -> PC9
  assert.deepEqual(
    dateGroups[0].items.map((i) => i.pc9),
    ['00501-3420', '00505-2811'],
  );
  assert.equal(dateGroups[0].totalQty, 11);

  const pc5Groups = groupAndOrganizeSamples(mixed, 'pc5');
  assert.deepEqual(
    pc5Groups.map((g) => g.label),
    ['00501', '00505', '18881'],
  );

  const typeGroups = groupAndOrganizeSamples(mixed, 'sample_type');
  assert.deepEqual(
    typeGroups.map((g) => g.label),
    [
      'GLL Sample',
      'GLL Sample — GD PD Copy',
      'LF Sample — Cluster Copy',
      'MS Sample — Cluster Copy',
    ],
  );

  const customGroups = groupAndOrganizeSamples(mixed, 'custom');
  assert.equal(customGroups.length, 1);
  assert.deepEqual(
    customGroups[0].items.map((i) => i.pc9),
    mixed.map((i) => i.pc9),
  );
});

test('groupAndOrganizeSamples categorizes samples by today_activity using local stage & update timestamps', () => {
  const nowMs = new Date(2026, 11, 16, 16, 0, 0, 0).getTime();
  const seeds = createSeedItems().filter((i) => i.brand === 'levis' && i.category === 'general');

  const sWashRecvEarly = {
    ...seeds[0],
    id: 'a1',
    pc9: '0084U-0016',
    stages: {
      ...seeds[0].stages,
      wash_completed: { checked: true, date: '2026-12-16T09:00', updatedBy: 'Ratul' },
      wash_received: { checked: true, date: '2026-12-16T10:30', updatedBy: 'Ratul' },
    },
    lastUpdatedAt: '2026-12-16T10:30',
  };
  const sWashRecvLate = {
    ...seeds[1],
    id: 'a2',
    pc9: '0084V-0033',
    stages: {
      ...seeds[1].stages,
      wash_received: { checked: true, date: '2026-12-16T14:45', updatedBy: 'Ratul' },
    },
    lastUpdatedAt: '2026-12-16T14:45',
  };
  const sCuttingToday = {
    ...seeds[2],
    id: 'a3',
    pc9: '0084V-0035',
    stages: {
      ...seeds[2].stages,
      cutting_status: { checked: true, date: '2026-12-16T11:15', updatedBy: 'Ratul' },
    },
    lastUpdatedAt: '2026-12-16T11:15',
  };
  const sDetailsUpdatedToday = {
    ...seeds[3],
    id: 'a4',
    pc9: '0084V-0036',
    lastUpdatedAt: '2026-12-16T13:00',
  };
  const sInactive = {
    ...seeds[4],
    id: 'a5',
    pc9: '0084V-0037',
    lastUpdatedAt: '2026-12-14T09:00',
  };

  const groups = groupAndOrganizeSamples(
    [sInactive, sCuttingToday, sWashRecvEarly, sDetailsUpdatedToday, sWashRecvLate],
    'today_activity',
    nowMs,
  );

  assert.deepEqual(
    groups.map((g) => g.label),
    [
      'Today: Wash Received',
      'Today: Cutting Status',
      'Today: Updated Details',
      'No Activity Today',
    ],
  );
  // Within Today: Wash Received, most recent activity appears first
  assert.deepEqual(
    groups[0].items.map((i) => i.id),
    ['a2', 'a1'],
  );
  assert.deepEqual(
    groups[3].items.map((i) => i.id),
    ['a5'],
  );
});

test('sortDraftsDateWise orders extracted Excel drafts earliest deadline first with TBD last', () => {
  const base = {
    sourceRowNumber: 4,
    sheetName: 'Sheet1',
    selected: true,
    isDuplicate: false,
    brand: 'levis' as const,
    category: 'gll_lf_ms' as const,
    gender: 'Men',
    color: 'Rinse',
    fabric: 'MILL',
    faCode: 'FA1',
    sampleType: 'MS Sample',
    season: 'H127',
    size: 'S',
    qty: 1,
    merchandiser: 'Ratul',
    awbNumber: '',
  };
  const sorted = sortDraftsDateWise([
    { ...base, draftId: 'a', pc5: '00CGM', pc9: '00CGM-0017', deadline: '30 Dec 26' },
    { ...base, draftId: 'b', pc5: '00CGM', pc9: '00CGM-0020', deadline: 'TBD' },
    { ...base, draftId: 'c', pc5: '00CGM', pc9: '00CGM-0013', deadline: '17 Dec 26' },
  ]);
  assert.deepEqual(
    sorted.map((d) => d.pc9),
    ['00CGM-0013', '00CGM-0017', '00CGM-0020'],
  );
});

test('getSampleTypeFilterOptions provides category-specific presets, accurate counts, and unmatched extras', () => {
  const baseSeeds = createSeedItems();
  const sampleTemplate = baseSeeds[0];

  const customItems = [
    ...baseSeeds,
    { ...sampleTemplate, id: 'gen-merch', pc9: '0084U-M1', brand: 'levis' as const, category: 'general' as const, sampleType: 'Merchant Sample' },
    { ...sampleTemplate, id: 'gen-test', pc9: '0084U-T1', brand: 'levis' as const, category: 'general' as const, sampleType: 'Test Sample' },
    { ...sampleTemplate, id: 'gen-seal', pc9: '0084U-S1', brand: 'levis' as const, category: 'general' as const, sampleType: 'Sealer Sample' },
    { ...sampleTemplate, id: 'gen-fit', pc9: '0084U-F1', brand: 'levis' as const, category: 'general' as const, sampleType: 'Fit Sample' },
    { ...sampleTemplate, id: 'gen-ft', pc9: '0084U-FT', brand: 'levis' as const, category: 'general' as const, sampleType: 'FT/FDU Sample' },
    { ...sampleTemplate, id: 'pro-1st', pc9: 'A8492-1ST', brand: 'levis' as const, category: 'proto' as const, sampleType: '1st Proto' },
    { ...sampleTemplate, id: 'pro-first', pc9: 'A8492-FIRST', brand: 'levis' as const, category: 'proto' as const, sampleType: 'First Proto' },
    { ...sampleTemplate, id: 'pro-porto', pc9: 'A8492-PORTO', brand: 'levis' as const, category: 'proto' as const, sampleType: 'Onsite Porto' },
  ];

  const generalOptions = getSampleTypeFilterOptions(customItems, 'levis', 'general');
  assert.deepEqual(
    generalOptions.map((o) => [o.key, o.count]),
    [
      ['all', 10],
      ['merchant', 1],
      ['test', 1],
      ['retest', 0],
      ['sealer', 1],
      ['fit', 1],
      ['development', 5],
      ['sample_copy', 0],
      ['counter', 0],
      ['exact:ft/fdu sample', 1],
    ],
  );

  const protoOptions = getSampleTypeFilterOptions(customItems, 'levis', 'proto');
  assert.deepEqual(
    protoOptions.map((o) => [o.key, o.count]),
    [
      ['all', 4],
      ['onsite_proto', 2],
      ['first_proto', 2],
    ],
  );

  const gllOptions = getSampleTypeFilterOptions(customItems, 'levis', 'gll_lf_ms');
  assert.deepEqual(
    gllOptions.map((o) => [o.key, o.count]),
    [
      ['all', 4],
      ['gll', 2],
      ['gll_gd_pd', 1],
      ['gll_cluster', 0],
      ['lf', 1],
      ['lf_gd_pd', 0],
      ['lf_cluster', 1],
      ['ms', 1],
      ['gd_pd_copy', 1],
      ['cluster_copy', 2],
    ],
  );

  assert.equal(matchesSampleTypeFilter('H127 Dev Sample', 'general', 'development'), true);
  assert.equal(matchesSampleTypeFilter('Onsite Porto', 'proto', 'onsite_proto'), true);
  assert.equal(matchesSampleTypeFilter('First Proto', 'proto', 'first_proto'), true);
  assert.equal(matchesSampleTypeFilter('GLL / LF Sample', 'gll_lf_ms', 'gll'), true);
  assert.equal(matchesSampleTypeFilter('GLL / LF Sample', 'gll_lf_ms', 'lf'), true);
});

test('filterSamples & Excel export respect active sample type filters and filenames', () => {
  const seeds = createSeedItems();
  const gllOnly = filterSamples(seeds, 'levis', 'gll_lf_ms', '', 'all', 'gll');
  assert.deepEqual(
    gllOnly.map((i) => i.pc9),
    ['00501-3420', '18881-0195'],
  );

  const lfOnly = filterSamples(seeds, 'levis', 'gll_lf_ms', '', 'all', 'lf');
  assert.deepEqual(
    lfOnly.map((i) => i.pc9),
    ['00505-2811'],
  );

  const msCompleted = filterSamples(seeds, 'levis', 'gll_lf_ms', '', 'completed', 'ms');
  assert.equal(msCompleted.length, 0);

  const exportRows = buildExportRows(seeds, 'levis', 'gll_lf_ms', {
    filteredItems: gllOnly,
    organizeMode: 'date',
    filterLabel: 'GLL',
  });
  assert.equal(exportRows.length, 2);
  assert.ok(exportRows.every((r) => String(r['Sample Type']).includes('GLL')));

  assert.equal(
    buildExportFileName('levis', 'general', 'Sealer Sample'),
    'Dekko_Isho_levis_general_sealer_sample_Tracker.xlsx',
  );
  assert.equal(
    buildExportFileName('levis', 'gll_lf_ms'),
    'Dekko_Isho_levis_gll_lf_ms_Tracker.xlsx',
  );
});

test('GLL/LF/MS and CS/SMS dashboard summary, KPIs, and stage breakdown recompute cleanly for filtered samples', () => {
  const seeds = createSeedItems();
  const allGllStats = computeGllDashboardStats(seeds);
  assert.equal(allGllStats.totalPc9, 4);

  const gllOnlyItems = filterSamples(seeds, 'levis', 'gll_lf_ms', '', 'all', 'gll');
  const gllOnlyStats = computeGllDashboardStats(gllOnlyItems);
  assert.equal(gllOnlyStats.totalPc9, 2);
  assert.equal(
    gllOnlyStats.stageMetrics.find((m) => m.id === 'trim_card')?.val,
    gllOnlyItems.filter((i) => i.stages?.trim_card?.checked).length,
  );
  assert.equal(gllOnlyStats.axisMax, 2);

  const lfOnlyItems = filterSamples(seeds, 'levis', 'gll_lf_ms', '', 'all', 'lf');
  const lfOnlyStats = computeGllDashboardStats(lfOnlyItems);
  assert.equal(lfOnlyStats.totalPc9, 1);

  const csSample = {
    ...seeds[0],
    id: 'orbico-cs-1',
    brand: 'orbico' as const,
    category: 'cs_sms' as const,
    sampleType: 'CS Sample',
    stages: {
      fabric_inhouse: { checked: true, date: '2026-12-10', updatedBy: 'Test' },
      cutting_status: { checked: true, date: '2026-12-11', updatedBy: 'Test' },
    },
  };
  const smsSample = {
    ...seeds[0],
    id: 'orbico-sms-1',
    brand: 'orbico' as const,
    category: 'cs_sms' as const,
    sampleType: 'SMS Sample',
    stages: {
      fabric_inhouse: { checked: true, date: '2026-12-10', updatedBy: 'Test' },
    },
  };
  const csSmsPool = [csSample, smsSample];

  const csFiltered = filterSamples(csSmsPool, 'orbico', 'cs_sms', '', 'all', 'cs');
  const csStats = computeGeneralDashboardStats(csFiltered, 'orbico', 'cs_sms');
  assert.equal(csStats.totalSamples, 1);
  assert.equal(
    csStats.stageBreakdown.find((s) => s.id === 'cutting_status')?.val,
    1,
  );
  assert.equal(
    csStats.summaryMetrics.find((m) => m.id === 'cutting_complete')?.val,
    1,
  );

  const smsFiltered = filterSamples(csSmsPool, 'orbico', 'cs_sms', '', 'all', 'sms');
  const smsStats = computeGeneralDashboardStats(smsFiltered, 'orbico', 'cs_sms');
  assert.equal(smsStats.totalSamples, 1);
  assert.equal(
    smsStats.stageBreakdown.find((s) => s.id === 'cutting_status')?.val,
    0,
  );
});

test('sampling season normalization, Excel detection, presets, filtering, and dashboard recalculation', () => {
  assert.equal(normalizeSeasonLabel(' h1-26 '), 'H126');
  assert.equal(normalizeSeasonLabel('H2/2026'), 'H226');
  assert.equal(normalizeSeasonLabel('ss 27'), 'SS27');
  assert.equal(extractSeasonCode('Levi_GLL_Requisition_H227.xlsx'), 'H227');
  assert.equal(extractSeasonCode('H127 Dev Sample'), 'H127');

  const seeds = createSeedItems();
  assert.equal(resolveSampleSeason(seeds[0]), 'H127');

  const rows = [
    ['Dekko Isho Group — Sample Requisition'],
    ['Buyer:', "Levi's", 'Season:', 'H226', 'Date:', '25-Apr-26'],
    ['Category', 'Season', 'PC5', 'PC9', 'Color / Finish', 'Sample Type', 'Qty', 'Deadline'],
    ['GLL, LF & MS Sampling', '', '00501', '00501-7701', 'Rinse Wash', 'GLL Sample', 3, '25-Apr-26'],
    ['GLL, LF & MS Sampling', 'H127', '00501', '00501-7702', 'Medium Wash', 'LF Sample', 5, '26-Apr-26'],
  ];
  const parsed = parseRequisitionRows(rows, seeds, 'Ratul', '2026-04-10T09:00', 'Sheet1', 'Requisition_H226.xlsx');
  assert.equal(parsed.detectedSeason, 'H226');
  assert.equal(parsed.reviewDrafts[0].season, 'H226');
  assert.equal(parsed.reviewDrafts[1].season, 'H127');

  const built = buildSampleItemsFromDrafts(parsed.reviewDrafts, 'Ratul', '2026-04-10T09:00');
  assert.equal(built[0].season, 'H226');
  assert.equal(built[1].season, 'H127');

  const pool = [
    ...seeds,
    { ...seeds[0], id: 'gll-h126', brand: 'levis' as const, category: 'gll_lf_ms' as const, pc9: '00501-1260', sampleType: 'GLL Sample', season: 'H126' },
    { ...seeds[0], id: 'gll-h226', brand: 'levis' as const, category: 'gll_lf_ms' as const, pc9: '00501-2260', sampleType: 'LF Sample', season: 'H226' },
    { ...seeds[0], id: 'gll-ss27', brand: 'levis' as const, category: 'gll_lf_ms' as const, pc9: '00501-2700', sampleType: 'MS Sample', season: 'SS27' },
  ];

  const seasonOpts = getSeasonFilterOptions(pool, 'levis', 'gll_lf_ms');
  assert.deepEqual(
    seasonOpts.map((o) => [o.key, o.count]),
    [
      ['all', 7],
      ['H126', 1],
      ['H226', 1],
      ['H127', 0],
      ['H227', 0],
      ['SS27', 1],
    ],
  );

  const h226Only = filterSamples(pool, 'levis', 'gll_lf_ms', '', 'all', 'all', 'H226');
  assert.deepEqual(h226Only.map((i) => i.id), ['gll-h226']);
  const h226GllStats = computeGllDashboardStats(h226Only);
  assert.equal(h226GllStats.totalPc9, 1);

  const orbicoPool = [
    { ...seeds[0], id: 'orb-h126', brand: 'orbico' as const, category: 'cs_sms' as const, sampleType: 'CS Sample', season: 'H126' },
    { ...seeds[0], id: 'orb-h127', brand: 'orbico' as const, category: 'cs_sms' as const, sampleType: 'SMS Sample', season: 'H127' },
  ];
  const orbicoH127 = filterSamples(orbicoPool, 'orbico', 'cs_sms', '', 'all', 'all', 'H127');
  assert.deepEqual(orbicoH127.map((i) => i.id), ['orb-h127']);
  const orbicoStats = computeGeneralDashboardStats(orbicoH127, 'orbico', 'cs_sms');
  assert.equal(orbicoStats.totalSamples, 1);
});

test('applyBulkEditToSamples updates multiple fields cleanly and remains re-editable', () => {
  const seeds = createSeedItems();
  const targetIds = new Set(['lev-gen-1', 'lev-gen-2']);

  const firstPass = applyBulkEditToSamples(
    seeds,
    targetIds,
    {
      sampleType: 'Sealer Sample',
      season: 'h2-26',
      gender: 'Women',
      size: '28X30',
      qty: 7,
      deadline: '30-Apr-26',
    },
    'Ratul',
    '2026-12-22T09:00',
  );

  assert.equal(firstPass.changedItems.length, 2);
  assert.deepEqual(firstPass.appliedFieldLabels, [
    'Sample Type',
    'Season',
    'Gender',
    'Size',
    'Qty',
    'Deadline',
  ]);
  const edited1 = firstPass.nextItems.find((i) => i.id === 'lev-gen-1')!;
  const edited2 = firstPass.nextItems.find((i) => i.id === 'lev-gen-2')!;
  const untouched = firstPass.nextItems.find((i) => i.id === 'lev-gen-3')!;

  assert.equal(edited1.sampleType, 'Sealer Sample');
  assert.equal(edited1.season, 'H226');
  assert.equal(edited1.gender, 'Women');
  assert.equal(edited1.size, '28X30');
  assert.equal(edited1.qty, 7);
  assert.equal(edited1.deadline, '30-Apr-26');
  assert.equal(edited2.season, 'H226');
  assert.equal(edited2.qty, 7);
  assert.equal(untouched.sampleType, 'H127 Dev Sample');

  // Re-edit only Season and Quantity while preserving previously applied fields
  const secondPass = applyBulkEditToSamples(
    firstPass.nextItems,
    targetIds,
    {
      season: 'H127',
      qty: 10,
    },
    'Ratul',
    '2026-12-22T09:05',
  );
  const reEdited1 = secondPass.nextItems.find((i) => i.id === 'lev-gen-1')!;
  assert.equal(reEdited1.sampleType, 'Sealer Sample');
  assert.equal(reEdited1.season, 'H127');
  assert.equal(reEdited1.qty, 10);
  assert.equal(reEdited1.deadline, '30-Apr-26');
});

test('lightweight mobile budgets & paginateSampleGroups bound initial cards while preserving groups', () => {
  assert.equal(sanitizeWorkspaceId('  dekko_team!! '), 'dekko_team__');
  assert.equal(sanitizeWorkspaceId('team_alpha'), 'dekko_team_alpha');
  assert.equal(sanitizeWorkspaceId('   '), 'dekko_isho_team');

  assert.equal(getInitialVisibleCardLimit(true, 1), 10);
  assert.equal(getInitialVisibleCardLimit(false, 2), 10);
  assert.equal(getInitialVisibleCardLimit(true, 4), 12);
  assert.equal(getInitialVisibleCardLimit(false, 8), 28);

  assert.equal(shouldDefaultCollapseDashboard(390, 4), true);
  assert.equal(shouldDefaultCollapseDashboard(1280, 1), true);
  assert.equal(shouldDefaultCollapseDashboard(1280, 4), false);

  const seed = createSeedItems()[0];
  const makeItem = (id: string, pc5: string, qty: number) => ({
    ...seed,
    id,
    pc5,
    pc9: `${pc5}-${id}`,
    qty,
  });

  const groups = [
    {
      key: 'g1',
      label: 'Group 1',
      items: [makeItem('1', '00501', 2), makeItem('2', '00501', 3), makeItem('3', '00501', 4)],
      totalQty: 9,
      completedCount: 0,
      sortValue: 1,
    },
    {
      key: 'g2',
      label: 'Group 2',
      items: [makeItem('4', '00505', 5), makeItem('5', '00505', 6)],
      totalQty: 11,
      completedCount: 0,
      sortValue: 2,
    },
  ];

  const page1 = paginateSampleGroups(groups, 4);
  assert.equal(page1.totalCards, 5);
  assert.equal(page1.renderedCards, 4);
  assert.equal(page1.hasMore, true);
  assert.equal(page1.groups.length, 2);
  assert.equal(page1.groups[0].items.length, 3);
  assert.equal(page1.groups[1].items.length, 1);
  // Preserves full group totals so section header counts remain accurate even while paginated
  assert.equal(page1.groups[1].totalQty, 11);

  const pageAll = paginateSampleGroups(groups, 10);
  assert.equal(pageAll.renderedCards, 5);
  assert.equal(pageAll.hasMore, false);
  assert.equal(pageAll.groups[1].items.length, 2);
});

test('status filter includes category-specific sampling stages and filters matching samples', () => {
  const seeds = createSeedItems();

  // General Sampling with only Dev samples omits stage:awb, and includes it when a Sealer/Fit sample exists
  const genDevOptions = getStatusFilterOptions(seeds, 'levis', 'general');
  assert.ok(!genDevOptions.some((o) => o.key === 'stage:awb'));
  const sealerWithAwb = {
    ...seeds[0],
    id: 'lev-sealer-filter-check',
    sampleType: 'Sealer Sample',
    stages: buildEmptyStages('levis', 'general', 'Sealer Sample'),
  };
  const genOptions = getStatusFilterOptions([...seeds, sealerWithAwb], 'levis', 'general');
  const genKeys = genOptions.map((o) => o.key);
  assert.ok(genKeys.includes('all'));
  assert.ok(genKeys.includes('in_progress'));
  assert.ok(genKeys.includes('pending'));
  assert.ok(genKeys.includes('completed'));
  assert.ok(genKeys.includes('stage:fabric_inhouse'));
  assert.ok(genKeys.includes('stage:cutting_status'));
  assert.ok(genKeys.includes('stage:awb'));
  assert.ok(!genKeys.includes('stage:trim_card'));

  const cuttingOpt = genOptions.find((o) => o.key === 'stage:cutting_status')!;
  assert.equal(cuttingOpt.label, 'Cutting Complete');
  const cuttingFiltered = filterSamples(seeds, 'levis', 'general', '', 'stage:cutting_status');
  assert.equal(cuttingFiltered.length, cuttingOpt.count);
  assert.ok(cuttingFiltered.every((item) => item.stages.cutting_status?.checked));

  const fabricOpt = genOptions.find((o) => o.key === 'stage:fabric_inhouse')!;
  assert.equal(fabricOpt.label, 'Fabric In-House');
  const fabricFiltered = filterSamples(seeds, 'levis', 'general', '', 'stage:fabric_inhouse');
  assert.equal(fabricFiltered.length, fabricOpt.count);
  assert.ok(fabricFiltered.every((item) => item.stages.fabric_inhouse?.checked));

  // All Stages Complete label & match
  const allCompleteOpt = genOptions.find((o) => o.key === 'completed')!;
  assert.equal(allCompleteOpt.label, 'All Stages Complete');
  assert.equal(
    getStatusFilterDisplayLabel('completed', 'levis', 'general'),
    'All Stages Complete',
  );
  assert.equal(
    getStatusFilterDisplayLabel('stage:cutting_status', 'levis', 'general'),
    'Cutting Complete',
  );

  // GLL, LF & MS includes Trim Card & Fit Review
  const gllOptions = getStatusFilterOptions(seeds, 'levis', 'gll_lf_ms');
  assert.ok(gllOptions.some((o) => o.key === 'stage:trim_card'));
  assert.ok(gllOptions.some((o) => o.key === 'stage:sample_and_pattern'));
  assert.ok(gllOptions.some((o) => o.key === 'stage:fit_review'));
  assert.ok(gllOptions.some((o) => o.key === 'stage:finish_review'));
});

test('Levi’s, Orbico & Liverpool General Sealer & Fit samples use conditional Fit/Finish Review stages without Shrinkage', () => {
  for (const brand of ['levis', 'orbico', 'liverpool'] as const) {
    for (const sampleType of ['Sealer Sample', 'Fit Sample', 'H127 2nd Fit Type']) {
      const stagesMap = buildEmptyStages(brand, 'general', sampleType);
      const item: SampleItem = {
        ...createSeedItems()[0],
        id: `${brand}_${sampleType}`,
        brand,
        category: 'general',
        sampleType,
        stages: stagesMap,
      };

      // Pre-review: 10 stages (no Shrinkage Done, stops at Fit / Finish Review)
      const preStages = getStagesFor(item.brand, item.category, item.sampleType, item.stages);
      assert.equal(preStages.length, 10);
      assert.ok(!preStages.some((s) => s.id === 'shrinkage_done'));
      assert.equal(preStages[0].label, 'Fabric In-House');
      assert.equal(preStages[1].label, 'Cutting Complete');
      assert.equal(preStages[3].label, 'Sewing Complete');
      assert.equal(preStages[8].id, 'ready_for_review');
      assert.equal(preStages[9].id, 'fit_finish_review');
      assert.deepEqual(getItemProgress(item), { done: 0, total: 10, pct: 0 });
      assert.equal(getNextStage(item)?.id, 'fabric_inhouse');

      // Rejected at Fit / Finish Review: no further stages, nextStage null, NOT completed
      item.stages.fit_finish_review = {
        checked: true,
        date: '2026-12-23T10:00',
        updatedBy: 'Ratul',
        outcome: 'rejected',
        remarks: 'Shade slightly dark',
      };
      assert.equal(
        getStagesFor(item.brand, item.category, item.sampleType, item.stages).length,
        10,
      );
      assert.equal(getNextStage(item), null);

      // Approved at Fit / Finish Review: unlocks Ready to Send, Sending Date (sub AWB), and AWB/Sent -> 13 stages
      item.stages.fit_finish_review = {
        checked: true,
        date: '2026-12-23T10:05',
        updatedBy: 'Ratul',
        outcome: 'approved',
        remarks: 'Fit approved',
      };
      const approvedStages = getStagesFor(
        item.brand,
        item.category,
        item.sampleType,
        item.stages,
      );
      assert.equal(approvedStages.length, 13);
      assert.equal(approvedStages[10].id, 'ready_to_send');
      assert.equal(approvedStages[11].id, 'sending_date');
      assert.equal(approvedStages[11].subAwbStageId, 'awb');
      assert.equal(approvedStages[12].id, 'awb');
      assert.equal(approvedStages[12].label, 'AWB / Sent');
    }
  }

  // Standard Development Sample in General Sampling keeps Shrinkage Done and omits AWB (12 stages)
  const devStages = getStagesFor('levis', 'general', 'Development Sample', buildEmptyStages('levis', 'general', 'Development Sample'));
  assert.equal(devStages.length, 12);
  assert.ok(devStages.some((s) => s.id === 'shrinkage_done'));
  assert.ok(!devStages.some((s) => s.id === 'awb'));

  // Proto Fit Sample keeps Proto workflow (NOT General Sealer & Fit)
  const protoFitStages = getStagesFor('levis', 'proto', 'Fit Sample', buildEmptyStages('levis', 'proto', 'Fit Sample'));
  assert.equal(protoFitStages.length, 15);
  assert.ok(protoFitStages.some((s) => s.id === 'shrinkage_done'));

  // Status filter includes Fit / Finish Review and excludes Rejected from All Stages Complete
  const rejectedSealer: SampleItem = {
    ...createSeedItems()[0],
    id: 'sealer-rej-1',
    brand: 'levis',
    category: 'general',
    sampleType: 'Sealer Sample',
    stages: {
      ...buildEmptyStages('levis', 'general', 'Sealer Sample'),
      fabric_inhouse: { checked: true, date: '2026-12-23T08:00', updatedBy: 'Ratul' },
      cutting_status: { checked: true, date: '2026-12-23T08:10', updatedBy: 'Ratul' },
      sewing_input: { checked: true, date: '2026-12-23T08:20', updatedBy: 'Ratul' },
      sewing_output: { checked: true, date: '2026-12-23T08:30', updatedBy: 'Ratul' },
      wash_sent: { checked: true, date: '2026-12-23T08:40', updatedBy: 'Ratul' },
      wash_completed: { checked: true, date: '2026-12-23T08:50', updatedBy: 'Ratul' },
      wash_received: { checked: true, date: '2026-12-23T09:00', updatedBy: 'Ratul' },
      in_finishing: { checked: true, date: '2026-12-23T09:10', updatedBy: 'Ratul' },
      ready_for_review: { checked: true, date: '2026-12-23T09:20', updatedBy: 'Ratul' },
      fit_finish_review: {
        checked: true,
        date: '2026-12-23T09:30',
        updatedBy: 'Ratul',
        outcome: 'rejected',
      },
    },
  };
  const statusOpts = getStatusFilterOptions([rejectedSealer], 'levis', 'general');
  assert.ok(statusOpts.some((o) => o.key === 'stage:fit_finish_review' && o.count === 1));
  assert.equal(filterSamples([rejectedSealer], 'levis', 'general', '', 'completed').length, 0);
  assert.equal(filterSamples([rejectedSealer], 'levis', 'general', '', 'stage:fit_finish_review').length, 1);
});

test('Levi’s, Orbico & Liverpool Proto samples follow Fit Review, rework loop on Reject, and direct dispatch on Approve', () => {
  for (const brand of ['levis', 'orbico', 'liverpool'] as const) {
    for (const sampleType of ['On-Site Proto', 'Onsite Proto', 'Proto', 'First Proto', '1st Proto', 'Onsite Porto']) {
      const stagesMap = buildEmptyStages(brand, 'proto', sampleType);
      assert.equal(Object.keys(stagesMap).length, 20);

      const item: SampleItem = {
        ...createSeedItems()[0],
        id: `${brand}_proto_${sampleType}`,
        brand,
        category: 'proto',
        sampleType,
        stages: stagesMap,
      };

      // Pre-review: 11 stages (10 production w/ Shrinkage Done + Fit Review)
      const preStages = getStagesFor(item.brand, item.category, item.sampleType, item.stages);
      assert.equal(preStages.length, 11);
      assert.ok(preStages.some((s) => s.id === 'shrinkage_done'));
      assert.equal(preStages[0].id, 'fabric_inhouse');
      assert.equal(preStages[1].id, 'shrinkage_done');
      assert.equal(preStages[2].label, 'Cutting Complete');
      assert.equal(preStages[4].label, 'Sewing Complete');
      assert.equal(preStages[9].id, 'ready_for_review');
      assert.equal(preStages[10].id, 'fit_review');
      assert.equal(preStages[10].isReviewDecision, true);
      assert.equal(preStages[10].hasRemarks, true);
      assert.deepEqual(getItemProgress(item), { done: 0, total: 11, pct: 0 });

      // Approved directly: skips rework stages -> 14 stages (11 pre + Ready to Send + Sending Date + AWB/Sent)
      item.stages.fit_review = {
        checked: true,
        date: '2026-12-24T10:00',
        updatedBy: 'Ratul',
        outcome: 'approved',
        remarks: 'Direct fit ok',
      };
      const directStages = getStagesFor(item.brand, item.category, item.sampleType, item.stages);
      assert.equal(directStages.length, 14);
      assert.ok(!directStages.some((s) => s.id === 're_sewing'));
      assert.equal(directStages[11].id, 'ready_to_send');
      assert.equal(directStages[12].id, 'sending_date');
      assert.equal(directStages[12].subAwbStageId, 'awb');
      assert.equal(directStages[13].id, 'awb');
      assert.equal(directStages[13].label, 'AWB / Sent');

      // Rejected at Fit Review: shows 6 rework stages -> 17 stages, NO dispatch stages yet
      for (const s of preStages.slice(0, 10)) {
        item.stages[s.id] = { checked: true, date: '2026-12-24T09:00', updatedBy: 'Ratul' };
      }
      item.stages.fit_review = {
        checked: true,
        date: '2026-12-24T10:05',
        updatedBy: 'Ratul',
        outcome: 'rejected',
        remarks: 'Leg length tight',
      };
      const reworkStages = getStagesFor(item.brand, item.category, item.sampleType, item.stages);
      assert.equal(reworkStages.length, 17);
      assert.deepEqual(
        reworkStages.slice(11).map((s) => s.id),
        [
          're_sewing',
          're_wash_sent',
          're_wash_received',
          're_finishing',
          're_ready_for_review',
          're_fit_approved',
        ],
      );
      assert.ok(!reworkStages.some((s) => s.id === 'ready_to_send'));
      assert.equal(getNextStage(item)?.id, 're_sewing');

      // After completing rework through Fit Approved -> unlocks dispatch (20 total stages)
      for (const s of reworkStages.slice(11)) {
        item.stages[s.id] = { checked: true, date: '2026-12-24T11:00', updatedBy: 'Ratul' };
      }
      const postReworkStages = getStagesFor(item.brand, item.category, item.sampleType, item.stages);
      assert.equal(postReworkStages.length, 20);
      assert.equal(postReworkStages[17].id, 'ready_to_send');
      assert.equal(postReworkStages[18].id, 'sending_date');
      assert.equal(postReworkStages[18].subAwbStageId, 'awb');
      assert.equal(postReworkStages[19].id, 'awb');
      assert.equal(getNextStage(item)?.id, 'ready_to_send');

      // Unique stage labels ensure Excel export never overwrites columns
      const uniqueLabels = new Set(postReworkStages.map((s) => s.label));
      assert.equal(uniqueLabels.size, postReworkStages.length);

      // Export includes Fit Review outcome & remarks
      const rows = buildExportRows([item], brand, 'proto');
      assert.equal(rows.length, 1);
      assert.ok(String(rows[0]['Fit Review']).includes('Rejected'));
      assert.ok(String(rows[0]['Fit Review']).includes('Leg length tight'));
    }
  }
});

test('Levi’s GLL/LF GD PD Copy & Cluster Copy stay totally separate, GD PD uses 20-stage Fit Review + rework loop without Finish Review, and Cluster/MS have no Fit Review', () => {
  const gdPdKey = buildSampleIdentityKey('levis', 'gll_lf_ms', '00501-9901', 'GLL Sample — GD PD Copy');
  const clusterKey = buildSampleIdentityKey('levis', 'gll_lf_ms', '00501-9901', 'GLL Sample — Cluster Copy');
  assert.notEqual(gdPdKey, clusterKey);

  assert.equal(applyCopyTypeToSampleType('MS Sample', 'gd_pd_copy'), 'MS Sample — Cluster Copy');
  assert.equal(applyCopyTypeToSampleType('MS Sample', 'cluster_copy'), 'MS Sample — Cluster Copy');

  const existingGdPd: SampleItem = {
    ...createSeedItems()[0],
    id: 'gll-gdpd-1',
    brand: 'levis',
    category: 'gll_lf_ms',
    pc5: '00501',
    pc9: '00501-9901',
    sampleType: 'GLL Sample — GD PD Copy',
    stages: buildEmptyStages('levis', 'gll_lf_ms', 'GLL Sample — GD PD Copy'),
  };
  assert.equal(
    isDuplicateSample('levis', 'gll_lf_ms', '00501-9901', [existingGdPd], 'GLL Sample — GD PD Copy'),
    true,
  );
  assert.equal(
    isDuplicateSample('levis', 'gll_lf_ms', '00501-9901', [existingGdPd], 'GLL Sample — Cluster Copy'),
    false,
  );

  const reqRows = [
    ['Buyer:', "Levi's", 'Season:', 'H127'],
    ['Category', 'PC5', 'PC9', 'Color / Finish', 'Sample Type', 'Qty', 'Deadline'],
    ['GLL, LF & MS Sampling', '00501', '00501-9901', 'Indigo Rinse', 'GLL Sample', 4, '20-May-26'],
    ['GLL, LF & MS Sampling', '00505', '00505-9902', 'Black Rinse', 'MS Sample', 2, '21-May-26'],
  ];
  const parsedCluster = parseRequisitionRows(
    reqRows,
    [existingGdPd],
    'Ratul',
    '2026-12-24T10:00',
    'Sheet1',
    'Levis_GLL_Cluster_Copy_H127.xlsx',
  );
  assert.equal(parsedCluster.detectedCopyType, 'cluster_copy');
  assert.equal(parsedCluster.reviewDrafts[0].sampleType, 'GLL Sample — Cluster Copy');
  assert.equal(parsedCluster.reviewDrafts[0].isDuplicate, false);
  assert.equal(parsedCluster.reviewDrafts[1].sampleType, 'MS Sample — Cluster Copy');

  for (const sampleType of ['GLL Sample — GD PD Copy', 'LF Sample — GD PD Copy']) {
    const stagesMap = buildEmptyStages('levis', 'gll_lf_ms', sampleType);
    assert.equal(Object.keys(stagesMap).length, 21);
    assert.ok(!('finish_review' in stagesMap));
    assert.ok('cutting_plan' in stagesMap);

    const item: SampleItem = {
      ...existingGdPd,
      id: `gdpd_${sampleType}`,
      sampleType,
      stages: stagesMap,
    };

    const pre = getStagesFor(item.brand, item.category, item.sampleType, item.stages);
    assert.equal(pre.length, 12);
    assert.equal(pre[0].id, 'fabric_inhouse');
    assert.equal(pre[0].subShrinkageStageId, 'shrinkage_done');
    assert.equal(pre[1].id, 'shrinkage_done');
    assert.equal(pre[2].id, 'cutting_plan');
    assert.equal(pre[3].id, 'cutting_status');
    assert.equal(pre[11].id, 'fit_review');
    assert.equal(pre[11].isReviewDecision, true);
    assert.ok(!pre.some((s) => s.id === 'finish_review'));

    item.stages.fit_review = {
      checked: true,
      date: '2026-12-24T11:00',
      updatedBy: 'Ratul',
      outcome: 'approved',
      remarks: 'GD PD approved',
    };
    const direct = getStagesFor(item.brand, item.category, item.sampleType, item.stages);
    assert.equal(direct.length, 15);
    assert.ok(!direct.some((s) => s.id === 're_sewing'));
    assert.equal(direct[12].id, 'ready_to_send');
    assert.equal(direct[13].id, 'sending_date');
    assert.equal(direct[13].subAwbStageId, 'awb');
    assert.equal(direct[14].id, 'awb');

    item.stages.fit_review = {
      checked: true,
      date: '2026-12-24T11:05',
      updatedBy: 'Ratul',
      outcome: 'rejected',
      remarks: 'Waistband tight',
    };
    const rework = getStagesFor(item.brand, item.category, item.sampleType, item.stages);
    assert.equal(rework.length, 18);
    assert.ok(!rework.some((s) => s.id === 'ready_to_send'));
    assert.deepEqual(
      rework.slice(12).map((s) => s.id),
      ['re_sewing', 're_wash_sent', 're_wash_received', 're_finishing', 're_ready_for_review', 're_fit_approved'],
    );

    for (const s of rework.slice(12)) {
      item.stages[s.id] = { checked: true, date: '2026-12-24T12:00', updatedBy: 'Ratul' };
    }
    const postRework = getStagesFor(item.brand, item.category, item.sampleType, item.stages);
    assert.equal(postRework.length, 21);
    assert.equal(postRework[18].id, 'ready_to_send');
    assert.equal(postRework[20].id, 'awb');

    const uniqueLabels = new Set(postRework.map((s) => s.label));
    assert.equal(uniqueLabels.size, postRework.length);
  }

  for (const sampleType of ['GLL Sample — Cluster Copy', 'LF Sample — Cluster Copy', 'MS Sample', 'MS Sample — Cluster Copy']) {
    const stagesMap = buildEmptyStages('levis', 'gll_lf_ms', sampleType);
    assert.equal(Object.keys(stagesMap).length, 16);
    assert.ok(!('fit_review' in stagesMap));
    assert.ok(!('finish_review' in stagesMap));
    assert.ok(!('re_sewing' in stagesMap));
    assert.ok('cutting_plan' in stagesMap);

    const clusterStages = getStagesFor('levis', 'gll_lf_ms', sampleType, stagesMap);
    assert.equal(clusterStages.length, 16);
    const planIdx = clusterStages.findIndex((s) => s.id === 'cutting_plan');
    const cutIdx = clusterStages.findIndex((s) => s.id === 'cutting_status');
    assert.equal(planIdx + 1, cutIdx);
    assert.equal(clusterStages.find((s) => s.id === 'fabric_inhouse')?.subShrinkageStageId, 'shrinkage_done');
    assert.equal(clusterStages.find((s) => s.id === 'sending_date')?.subAwbStageId, 'awb');
  }

  const clusterItem: SampleItem = {
    ...existingGdPd,
    id: 'ms-cluster-1',
    pc9: '00505-9902',
    sampleType: 'MS Sample — Cluster Copy',
    stages: buildEmptyStages('levis', 'gll_lf_ms', 'MS Sample — Cluster Copy'),
  };
  const clusterMetrics = computeGllSummaryMetrics([clusterItem]);
  assert.ok(!clusterMetrics.some((m) => m.id === 'fit_review'));
  assert.ok(!clusterMetrics.some((m) => m.id === 'finish_review'));

  const gdPdMetrics = computeGllSummaryMetrics([
    {
      ...existingGdPd,
      stages: {
        ...existingGdPd.stages,
        fit_review: {
          checked: true,
          date: '2026-12-24T11:05',
          updatedBy: 'Ratul',
          outcome: 'rejected',
          remarks: 'Inseam short',
        },
      },
    },
  ]);
  assert.ok(!gdPdMetrics.some((m) => m.id === 'finish_review'));
  assert.equal(gdPdMetrics.find((m) => m.id === 'fit_rejected')?.val, 1);

  const statusOpts = getStatusFilterOptions([existingGdPd, clusterItem], 'levis', 'gll_lf_ms');
  assert.ok(statusOpts.some((o) => o.key === 'stage:re_sewing'));
  assert.ok(statusOpts.some((o) => o.key === 'stage:re_fit_approved'));

  const exported = buildExportRows(
    [
      {
        ...existingGdPd,
        stages: {
          ...existingGdPd.stages,
          fit_review: {
            checked: true,
            date: '2026-12-24T11:05',
            updatedBy: 'Ratul',
            outcome: 'rejected',
            remarks: 'Inseam short',
          },
        },
      },
      clusterItem,
    ],
    'levis',
    'gll_lf_ms',
  );
  assert.equal(exported.length, 2);
  const gdPdRow = exported.find((r) => r.PC9 === '00501-9901')!;
  const clusterRow = exported.find((r) => r.PC9 === '00505-9902')!;
  assert.equal(gdPdRow['Copy Type'], 'GD PD Copy');
  assert.ok(String(gdPdRow['Fit Review']).includes('Rejected'));
  assert.ok(String(gdPdRow['Fit Review']).includes('Inseam short'));
  assert.equal(gdPdRow['Trim Card'], 'N/A');
  assert.equal(clusterRow['Copy Type'], 'Cluster Copy');
  assert.equal(clusterRow['Fit Review'], 'N/A');
  assert.equal(clusterRow['Resewing'], 'N/A');
});

test('Levi’s, Orbico & Liverpool General Sampling Merchant, Test, Retest, Development, Sample Copy & Counter samples omit AWB stage across stages, dashboard, and Excel export', () => {
  const noAwbTypes = [
    'Merchant Sample',
    'Test Sample',
    'Retest Sample',
    'Development Sample',
    'Sample Copy',
    'Counter Sample',
  ];

  for (const brand of ['levis', 'orbico', 'liverpool'] as const) {
    for (const sampleType of noAwbTypes) {
      const stagesMap = buildEmptyStages(brand, 'general', sampleType);
      assert.equal(Object.keys(stagesMap).length, 12);
      assert.ok(!('awb' in stagesMap));
      assert.equal(stagesMap.sending_date.checked, false);

      const activeStages = getStagesFor(brand, 'general', sampleType, stagesMap);
      assert.equal(activeStages.length, 12);
      assert.ok(!activeStages.some((s) => s.id === 'awb'));
      assert.equal(activeStages[activeStages.length - 1].id, 'sending_date');

      const completedStages: SampleItem['stages'] = {};
      for (const s of activeStages) {
        completedStages[s.id] = { checked: true, date: '2026-12-24T11:00', updatedBy: 'Ratul' };
      }
      const item: SampleItem = {
        ...createSeedItems()[0],
        id: `${brand}_${sampleType}`,
        brand,
        category: 'general',
        sampleType,
        awbNumber: '',
        stages: completedStages,
      };
      assert.deepEqual(getItemProgress(item), { done: 12, total: 12, pct: 100 });
      assert.equal(getNextStage(item), null);
    }

    // Other categories (Proto / CS/SMS / GLL) must STILL keep AWB
    const otherCat = brand === 'levis' ? 'gll_lf_ms' : 'cs_sms';
    const otherStages = getStagesFor(brand, otherCat, 'Sample Copy');
    assert.ok(otherStages.some((s) => s.id === 'awb'));
    assert.ok(getStagesFor(brand, 'proto', 'Proto Sample').some((s) => s.id === 'awb'));
  }

  // Dashboard omits AWB stage bar & AWB Recorded when only General no-AWB samples are scoped
  const devItem: SampleItem = {
    ...createSeedItems()[0],
    id: 'gen-noawb-dash',
    brand: 'orbico',
    category: 'general',
    sampleType: 'Counter Sample',
    awbNumber: '',
    stages: buildEmptyStages('orbico', 'general', 'Counter Sample'),
  };
  const noAwbDash = computeGeneralDashboardStats([devItem], 'orbico', 'general');
  assert.ok(!noAwbDash.stageBreakdown.some((s) => s.id === 'awb'));
  assert.ok(!noAwbDash.summaryMetrics.some((m) => m.id === 'awb_recorded'));

  // Excel export omits AWB stage column when exporting General no-AWB samples
  const exportedNoAwb = buildExportRows([devItem], 'orbico', 'general');
  assert.equal(exportedNoAwb.length, 1);
  assert.equal(exportedNoAwb[0].AWB, 'N/A');
  assert.ok('Sending Date' in exportedNoAwb[0]);
});

test('Cutting Plan appears immediately before Cutting Complete ONLY in Levi’s GLL, LF & MS Sampling and persists cleanly', () => {
  for (const st of ['GLL Sample — GD PD Copy', 'LF Sample — Cluster Copy', 'MS Sample — Cluster Copy', 'GLL Sample']) {
    const stages = getStagesFor('levis', 'gll_lf_ms', st);
    const planIdx = stages.findIndex((s) => s.id === 'cutting_plan');
    const cutIdx = stages.findIndex((s) => s.id === 'cutting_status');
    assert.ok(planIdx >= 0, `Missing cutting_plan for ${st}`);
    assert.equal(planIdx + 1, cutIdx, `cutting_plan must immediately precede cutting_status for ${st}`);
    assert.equal(stages[planIdx].label, 'Cutting Plan');
  }

  // Other sections must NOT include cutting_plan
  assert.ok(!getStagesFor('levis', 'general', 'Sealer Sample').some((s) => s.id === 'cutting_plan'));
  assert.ok(!getStagesFor('levis', 'general', 'Development Sample').some((s) => s.id === 'cutting_plan'));
  assert.ok(!getStagesFor('levis', 'proto', 'On-Site Proto').some((s) => s.id === 'cutting_plan'));
  assert.ok(!getStagesFor('orbico', 'general', 'Development Sample').some((s) => s.id === 'cutting_plan'));
  assert.ok(!getStagesFor('orbico', 'cs_sms', 'SMS Sample').some((s) => s.id === 'cutting_plan'));
  assert.ok(!getStagesFor('liverpool', 'proto', 'First Proto').some((s) => s.id === 'cutting_plan'));

  // Status filter exposes stage:cutting_plan only on Levi's gll_lf_ms
  const seeds = createSeedItems();
  const gllFilterOpts = getStatusFilterOptions(seeds, 'levis', 'gll_lf_ms');
  const gllPlanIdx = gllFilterOpts.findIndex((o) => o.key === 'stage:cutting_plan');
  const gllCutIdx = gllFilterOpts.findIndex((o) => o.key === 'stage:cutting_status');
  assert.ok(gllPlanIdx > 0);
  assert.equal(gllPlanIdx + 1, gllCutIdx);
  assert.equal(gllFilterOpts[gllPlanIdx].label, 'Cutting Plan');
  assert.ok(!getStatusFilterOptions(seeds, 'levis', 'general').some((o) => o.key === 'stage:cutting_plan'));
  assert.ok(!getStatusFilterOptions(seeds, 'levis', 'proto').some((o) => o.key === 'stage:cutting_plan'));

  // GLL KPIs & stage breakdown place cutting_plan immediately before cutting_complete
  const sampleWithPlan: SampleItem = {
    ...seeds[0],
    id: 'gll-cutting-plan-1',
    brand: 'levis',
    category: 'gll_lf_ms',
    sampleType: 'GLL Sample — GD PD Copy',
    stages: {
      ...buildEmptyStages('levis', 'gll_lf_ms', 'GLL Sample — GD PD Copy'),
      cutting_plan: { checked: true, date: '2026-12-25T10:00', updatedBy: 'Ratul' },
      awb: { checked: true, date: '2026-12-25T12:00', updatedBy: 'Ratul' },
    },
  };
  const metrics = computeGllSummaryMetrics([sampleWithPlan]);
  const mPlanIdx = metrics.findIndex((m) => m.id === 'cutting_plan');
  const mCutIdx = metrics.findIndex((m) => m.id === 'cutting_complete');
  assert.ok(mPlanIdx > 0);
  assert.equal(mPlanIdx + 1, mCutIdx);
  assert.equal(metrics[mPlanIdx].val, 1);

  // Excel export places Cutting Plan column right before Cutting Complete
  const exported = buildExportRows([sampleWithPlan], 'levis', 'gll_lf_ms');
  const colKeys = Object.keys(exported[0]);
  const colPlanIdx = colKeys.indexOf('Cutting Plan');
  const colCutIdx = colKeys.indexOf('Cutting Complete');
  assert.ok(colPlanIdx >= 0);
  assert.equal(colPlanIdx + 1, colCutIdx);

  // Firestore sanitization preserves all 21 keys (cutting_plan + awb included)
  const sanitized = sanitizeStagesMap('levis', 'gll_lf_ms', sampleWithPlan.stages, sampleWithPlan.sampleType);
  assert.equal(Object.keys(sanitized).length, 21);
  assert.equal(sanitized.cutting_plan.checked, true);
  assert.equal(sanitized.awb.checked, true);
});

test('applyBulkStageUpdateToSamples sets shared date/time across multiple PC9s cleanly', () => {
  const seeds = createSeedItems();
  const devItem: SampleItem = {
    ...seeds[0],
    id: 'bulk-dt-1',
    brand: 'levis',
    category: 'general',
    sampleType: 'Development Sample',
    stages: {
      ...buildEmptyStages('levis', 'general', 'Development Sample'),
      fabric_inhouse: { checked: true, date: '2026-12-01T09:00', updatedBy: 'Sadia' },
      wash_sent: { checked: false, date: '', updatedBy: '' },
    },
  };
  const sealerItem: SampleItem = {
    ...seeds[0],
    id: 'bulk-dt-2',
    brand: 'levis',
    category: 'general',
    sampleType: 'Sealer Sample',
    stages: {
      ...buildEmptyStages('levis', 'general', 'Sealer Sample'),
      fabric_inhouse: { checked: false, date: '', updatedBy: '' },
      wash_sent: { checked: true, date: '2026-12-05T10:15', updatedBy: 'Tanvir' },
    },
  };
  const untouchedItem: SampleItem = {
    ...seeds[0],
    id: 'bulk-dt-3',
    brand: 'levis',
    category: 'general',
    sampleType: 'Development Sample',
    stages: buildEmptyStages('levis', 'general', 'Development Sample'),
  };

  const targetIds = new Set(['bulk-dt-1', 'bulk-dt-2']);

  // 1. Mark done with shared date & time and overwrite existing
  const resOverwrite = applyBulkStageUpdateToSamples(
    [devItem, sealerItem, untouchedItem],
    targetIds,
    {
      stageIds: ['wash_sent', 'wash_completed'],
      mode: 'mark_done',
      dateTime: '2026-12-30T14:45',
      overwriteExistingDate: true,
      applyRemarks: true,
      remarks: 'Sent together in batch #4',
    },
    'Ratul',
    '2026-12-30T17:00',
  );
  assert.equal(resOverwrite.changedItems.length, 2);
  assert.equal(resOverwrite.skippedCount, 0);
  assert.deepEqual(resOverwrite.appliedStageLabels, ['Wash Sent', 'Wash Completed']);
  assert.equal(resOverwrite.nextItems[0].stages.wash_sent.checked, true);
  assert.equal(resOverwrite.nextItems[0].stages.wash_sent.date, '2026-12-30T14:45');
  assert.equal(resOverwrite.nextItems[0].stages.wash_completed.date, '2026-12-30T14:45');
  assert.equal(resOverwrite.nextItems[0].stages.wash_sent.remarks, 'Sent together in batch #4');
  assert.equal(resOverwrite.nextItems[1].stages.wash_sent.date, '2026-12-30T14:45');
  assert.equal(resOverwrite.nextItems[2].stages.wash_sent.checked, false);

  // 2. Mark done WITHOUT overwriting existing date keeps existing date on sealerItem
  const resPreserve = applyBulkStageUpdateToSamples(
    [devItem, sealerItem],
    targetIds,
    {
      stageIds: ['wash_sent'],
      mode: 'mark_done',
      dateTime: '2026-12-30T16:30',
      overwriteExistingDate: false,
    },
    'Ratul',
    '2026-12-30T17:00',
  );
  assert.equal(resPreserve.nextItems[0].stages.wash_sent.date, '2026-12-30T16:30');
  assert.equal(resPreserve.nextItems[1].stages.wash_sent.date, '2026-12-05T10:15');

  // 3. Update date/time only skips unchecked sample and updates checked sample
  const resDateOnly = applyBulkStageUpdateToSamples(
    [devItem, sealerItem],
    targetIds,
    {
      stageIds: ['wash_sent'],
      mode: 'update_date_only',
      dateTime: '2026-12-29T18:00',
    },
    'Ratul',
  );
  assert.equal(resDateOnly.changedItems.length, 1);
  assert.equal(resDateOnly.skippedCount, 1);
  assert.equal(resDateOnly.nextItems[0].stages.wash_sent.checked, false);
  assert.equal(resDateOnly.nextItems[1].stages.wash_sent.date, '2026-12-29T18:00');

  // 4. Reset unchecks stage and clears date while preserving remarks
  const resReset = applyBulkStageUpdateToSamples(
    resOverwrite.nextItems,
    new Set(['bulk-dt-1']),
    {
      stageIds: ['wash_sent'],
      mode: 'reset',
    },
    'Ratul',
  );
  assert.equal(resReset.nextItems[0].stages.wash_sent.checked, false);
  assert.equal(resReset.nextItems[0].stages.wash_sent.date, '');
  assert.equal(resReset.nextItems[0].stages.wash_sent.updatedBy, '');
  assert.equal(resReset.nextItems[0].stages.wash_sent.remarks, 'Sent together in batch #4');

  // 5. Skips stage not applicable to sample workflow (e.g., awb on General Development Sample)
  const resWorkflowScoped = applyBulkStageUpdateToSamples(
    [devItem, sealerItem],
    targetIds,
    {
      stageIds: ['awb'],
      mode: 'mark_done',
      dateTime: '2026-12-30T15:00',
    },
    'Ratul',
  );
  assert.equal(resWorkflowScoped.changedItems.length, 0);
  assert.equal(resWorkflowScoped.skippedCount, 2);

  // 6. collectBulkStageOptions merges stage options cleanly without duplicates
  const fallback = getStagesFor('levis', 'general');
  const mergedOpts = collectBulkStageOptions([devItem, sealerItem], fallback);
  const fitFinishCount = mergedOpts.filter((s) => s.id === 'fit_finish_review').length;
  assert.equal(fitFinishCount, 1);
});

