import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSampleItemsFromDrafts,
  computeGllDashboardStats,
  computeGllSummaryMetrics,
  createSeedItems,
  detectBrandAndCategory,
  extractFaCode,
  filterSamples,
  formatCanonicalDateLabel,
  getItemProgress,
  getNextStage,
  getStagesFor,
  groupAndOrganizeSamples,
  isDuplicateSample,
  mergeStagesForCategory,
  normalizeExcelDate,
  parseFlexibleDateTimestamp,
  parseQtyValue,
  parseRequisitionRows,
  reorderSampleItems,
  sortDraftsDateWise,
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



