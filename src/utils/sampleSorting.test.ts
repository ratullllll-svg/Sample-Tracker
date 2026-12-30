import test from 'node:test';
import assert from 'node:assert/strict';
import type { SampleItem } from '../types/sampling';
import { buildEmptyStages, createSeedItems, groupAndOrganizeSamples } from './samplingDomain';
import {
  isValidSortOption,
  sortSampleGroups,
  sortSampleItems,
} from './sampleSorting';

function makeSample(overrides: Partial<SampleItem>): SampleItem {
  const seed = createSeedItems()[0];
  return {
    ...seed,
    id: overrides.id ?? 's-1',
    pc9: overrides.pc9 ?? '00501-0001',
    deadline: overrides.deadline ?? '30 Dec 26',
    qty: overrides.qty ?? 1,
    lastUpdatedAt: overrides.lastUpdatedAt ?? '2026-12-20T09:00',
    stages: overrides.stages ?? buildEmptyStages('levis', 'general', 'Development Sample'),
    ...overrides,
  };
}

test('sortSampleItems sorts by deadline, PC9, qty, progress, and recent update without mutating input', () => {
  const sLow = makeSample({
    id: 'low',
    pc9: '00501-0003',
    deadline: '05 Jan 27',
    qty: 2,
    lastUpdatedAt: '2026-12-21T09:00',
    stages: buildEmptyStages('levis', 'general', 'Development Sample'),
  });
  const sMid = makeSample({
    id: 'mid',
    pc9: '00501-0001',
    deadline: 'TBD',
    qty: 10,
    lastUpdatedAt: '2026-12-29T14:00',
    stages: {
      ...buildEmptyStages('levis', 'general', 'Development Sample'),
      fabric_inhouse: { checked: true, date: '2026-12-25T10:00', updatedBy: 'Ratul' },
      shrinkage_done: { checked: true, date: '2026-12-26T10:00', updatedBy: 'Ratul' },
      cutting_status: { checked: true, date: '2026-12-27T10:00', updatedBy: 'Ratul' },
    },
  });
  const sHigh = makeSample({
    id: 'high',
    pc9: '00501-0002',
    deadline: '28 Dec 26',
    qty: 5,
    lastUpdatedAt: '2026-12-28T08:00',
    stages: Object.fromEntries(
      Object.entries(buildEmptyStages('levis', 'general', 'Development Sample')).map(([k]) => [
        k,
        { checked: true, date: '2026-12-28T08:00', updatedBy: 'Ratul' },
      ]),
    ),
  });

  const pool = [sLow, sMid, sHigh];
  assert.deepEqual(sortSampleItems(pool, 'default').map((i) => i.id), ['low', 'mid', 'high']);
  assert.deepEqual(sortSampleItems(pool, 'deadline_asc').map((i) => i.id), ['high', 'low', 'mid']);
  assert.deepEqual(sortSampleItems(pool, 'deadline_desc').map((i) => i.id), ['low', 'high', 'mid']);
  assert.deepEqual(sortSampleItems(pool, 'progress_asc').map((i) => i.id), ['low', 'mid', 'high']);
  assert.deepEqual(sortSampleItems(pool, 'progress_desc').map((i) => i.id), ['high', 'mid', 'low']);
  assert.deepEqual(sortSampleItems(pool, 'recent_desc').map((i) => i.id), ['mid', 'high', 'low']);
  assert.deepEqual(sortSampleItems(pool, 'pc9_asc').map((i) => i.id), ['mid', 'high', 'low']);
  assert.deepEqual(sortSampleItems(pool, 'pc9_desc').map((i) => i.id), ['low', 'high', 'mid']);
  assert.deepEqual(sortSampleItems(pool, 'qty_desc').map((i) => i.id), ['mid', 'high', 'low']);
  assert.equal(pool[0].id, 'low');
});

test('sortSampleGroups reverses dated groups on deadline_desc while keeping TBD last', () => {
  const sEarly = makeSample({ id: 'e', pc9: '00501-0001', deadline: '20 Dec 26' });
  const sLate = makeSample({ id: 'l', pc9: '00501-0002', deadline: '30 Dec 26' });
  const sTbd = makeSample({ id: 't', pc9: '00501-0003', deadline: 'TBD' });

  const grouped = groupAndOrganizeSamples([sEarly, sLate, sTbd], 'date');
  const descGroups = sortSampleGroups(grouped, 'deadline_desc', 'date');
  assert.deepEqual(
    descGroups.map((g) => g.label),
    ['30 Dec 26', '20 Dec 26', 'No Deadline / TBD'],
  );

  assert.equal(isValidSortOption('deadline_desc'), true);
  assert.equal(isValidSortOption('invalid_key'), false);
});
