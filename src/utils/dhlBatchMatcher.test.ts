import assert from 'node:assert/strict';
import test from 'node:test';
import { buildEmptyStages } from './samplingDomain';
import {
  applyBatchDhlAssignments,
  matchBatchDhlEntriesToSamples,
  type ExtractedDhlPdfEntry,
} from './dhlBatchMatcher';
import type { SampleItem } from '../types/sampling';

function makeSample(overrides: Partial<SampleItem>): SampleItem {
  const brand = overrides.brand ?? 'levis';
  const category = overrides.category ?? 'general';
  const sampleType = overrides.sampleType ?? 'Fit Sample';
  return {
    id: overrides.id ?? `id_${Math.random().toString(36).slice(2, 7)}`,
    brand,
    category,
    pc5: overrides.pc5 ?? '00501',
    pc9: overrides.pc9 ?? '00501-3420',
    gender: overrides.gender ?? 'Men',
    color: overrides.color ?? 'Dark Rinse',
    fabric: overrides.fabric ?? 'Denim FA-1201',
    faCode: overrides.faCode ?? 'FA-1201',
    sampleType,
    season: overrides.season ?? 'H127',
    size: overrides.size ?? '32X32',
    qty: overrides.qty ?? 2,
    deadline: overrides.deadline ?? '2026-12-20',
    merchandiser: overrides.merchandiser ?? 'Ratul',
    awbNumber: overrides.awbNumber ?? '',
    stages: overrides.stages ?? buildEmptyStages(brand, category, sampleType),
    lastUpdatedBy: overrides.lastUpdatedBy ?? 'Team',
    lastUpdatedAt: overrides.lastUpdatedAt ?? '2026-12-10T09:00',
  };
}

test('matches batch DHL entries automatically by PC9, filename, or FA/PC5 and excludes General no-AWB samples', () => {
  const samples: SampleItem[] = [
    makeSample({
      id: 's_fit',
      brand: 'levis',
      category: 'general',
      sampleType: 'Fit Sample',
      pc5: '00501',
      pc9: '00501-3420',
      faCode: 'FA-1010',
    }),
    makeSample({
      id: 's_dev_no_awb',
      brand: 'levis',
      category: 'general',
      sampleType: 'Development Sample',
      pc5: '00501',
      pc9: '00501-9999',
      faCode: 'FA-1020',
    }),
    makeSample({
      id: 's_proto',
      brand: 'orbico',
      category: 'proto',
      sampleType: 'First Proto',
      pc5: '18881',
      pc9: '18881-0115',
      faCode: 'FA-8899',
    }),
    makeSample({
      id: 's_gll',
      brand: 'levis',
      category: 'gll_lf_ms',
      sampleType: 'GLL Sample — Cluster Copy',
      pc5: '29910',
      pc9: '29910-0044',
      faCode: 'FA-4411',
    }),
  ];

  const entries: ExtractedDhlPdfEntry[] = [
    {
      entryId: 'e1',
      fileName: 'DHL_6099403181.pdf',
      pageNumbers: [1, 2],
      awbNumber: '6099403181',
      formattedAwb: '60 9940 3181',
      matchedSource: 'waybill_label',
      shipmentDate: '2026-12-09',
      contents: 'Garment sample PC9 00501-3420 and 00501-9999',
      searchContextText: 'WAYBILL 60 9940 3181 Contents: 00501-3420 and 00501-9999',
    },
    {
      entryId: 'e2',
      fileName: 'DHL_18881-0115_Proto.pdf',
      pageNumbers: [1],
      awbNumber: '7711223344',
      formattedAwb: '77 1122 3344',
      matchedSource: 'awb_label',
      shipmentDate: '2026-12-11',
      contents: 'Proto Denim',
      searchContextText: 'AWB No: 7711223344',
    },
    {
      entryId: 'e3',
      fileName: 'Courier_Receipt.pdf',
      pageNumbers: [1],
      awbNumber: '5511002299',
      formattedAwb: '55 1100 2299',
      matchedSource: 'waybill_label',
      shipmentDate: '2026-12-12',
      contents: 'Fabric Ref FA-4411',
      searchContextText: 'WAYBILL 55 1100 2299 Ref FA-4411',
    },
    {
      entryId: 'e4',
      fileName: 'Unmatched_Courier.pdf',
      pageNumbers: [1],
      awbNumber: '9988776655',
      formattedAwb: '99 8877 6655',
      matchedSource: 'grouped_pattern',
      searchContextText: '99 8877 6655 Generic parcel',
    },
  ];

  const rows = matchBatchDhlEntriesToSamples(entries, samples, {
    brand: 'levis',
    category: 'general',
  });

  assert.equal(rows.length, 4);
  // 00501-9999 is Development Sample (no AWB workflow), so only 00501-3420 is auto-matched
  assert.deepEqual(rows[0].selectedSampleIds, ['s_fit']);
  assert.equal(rows[0].confidence, 'exact_pc9');

  // Filename PC9 match
  assert.deepEqual(rows[1].selectedSampleIds, ['s_proto']);
  assert.equal(rows[1].confidence, 'exact_pc9');

  // FA code fallback match
  assert.deepEqual(rows[2].selectedSampleIds, ['s_gll']);
  assert.equal(rows[2].confidence, 'pc5_or_fa');

  // Unmatched requires manual selection
  assert.deepEqual(rows[3].selectedSampleIds, []);
  assert.equal(rows[3].confidence, 'manual');
});

test('applyBatchDhlAssignments sets awbNumber, marks awb & sending_date, and skips no-AWB samples', () => {
  const fitSample = makeSample({
    id: 'fit_1',
    brand: 'levis',
    category: 'general',
    sampleType: 'Fit Sample',
    pc9: '00501-3420',
  });
  const gllSample = makeSample({
    id: 'gll_1',
    brand: 'levis',
    category: 'gll_lf_ms',
    sampleType: 'GLL Sample — Cluster Copy',
    pc9: '29910-0044',
  });
  const devNoAwbSample = makeSample({
    id: 'dev_1',
    brand: 'orbico',
    category: 'general',
    sampleType: 'Development Sample',
    pc9: '99110-0001',
  });

  const result = applyBatchDhlAssignments(
    [fitSample, gllSample, devNoAwbSample],
    [
      {
        awbNumber: '60 9940 3181',
        shipmentDate: '2026-12-09',
        sampleIds: ['fit_1', 'gll_1', 'dev_1'],
      },
    ],
    'Ratul',
    '2026-12-30T10:15',
  );

  assert.equal(result.assignedSampleCount, 2);
  assert.equal(result.appliedAwbCount, 1);

  const updatedFit = result.nextItems.find((i) => i.id === 'fit_1')!;
  const updatedGll = result.nextItems.find((i) => i.id === 'gll_1')!;
  const untouchedDev = result.nextItems.find((i) => i.id === 'dev_1')!;

  assert.equal(updatedFit.awbNumber, '6099403181');
  assert.equal(updatedFit.stages.awb?.checked, true);
  assert.equal(updatedFit.stages.awb?.date, '2026-12-09T12:00');
  assert.equal(updatedFit.stages.sending_date?.checked, true);
  assert.equal(updatedFit.stages.sending_date?.date, '2026-12-09T12:00');

  assert.equal(updatedGll.awbNumber, '6099403181');
  assert.equal(updatedGll.stages.awb?.checked, true);
  assert.equal(updatedGll.stages.sending_date?.checked, true);

  assert.equal(untouchedDev.awbNumber, '');
  assert.equal(untouchedDev.stages.awb, undefined);
});
