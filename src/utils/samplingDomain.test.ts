import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyBulkEditToSamples,
  buildSampleItemsFromDrafts,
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

  assert.equal(Object.keys(mergedToGll).length, 17);
  assert.equal(mergedToGll.trim_card.checked, false);
  assert.equal(mergedToGll.sample_and_pattern.checked, false);
  assert.equal(mergedToGll.fabric_inhouse.checked, true);
  assert.equal(mergedToGll.shrinkage_done.checked, true);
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
  assert.equal(Object.keys(built[0].stages).length, 17);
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
    ['GLL Sample', 'LF Sample', 'MS Sample'],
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
      ['sealer', 1],
      ['fit', 1],
      ['development', 5],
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
      ['lf', 1],
      ['ms', 1],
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

  assert.equal(getInitialVisibleCardLimit(true, 1), 14);
  assert.equal(getInitialVisibleCardLimit(false, 2), 14);
  assert.equal(getInitialVisibleCardLimit(true, 4), 16);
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
