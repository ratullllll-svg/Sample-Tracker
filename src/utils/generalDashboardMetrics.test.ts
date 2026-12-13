import assert from 'node:assert/strict';
import test from 'node:test';
import type { SampleItem } from '../types/sampling';
import { buildEmptyStages } from './samplingDomain';
import {
  classifySampleDueDateHealth,
  computeGeneralDashboardStats,
} from './generalDashboardMetrics';

function makeSample(overrides: Partial<SampleItem> = {}): SampleItem {
  const brand = overrides.brand ?? 'levis';
  const category = overrides.category ?? 'general';
  return {
    id: overrides.id ?? 'test-1',
    brand,
    category,
    pc5: overrides.pc5 ?? '0084U',
    pc9: overrides.pc9 ?? '0084U-0001',
    gender: overrides.gender ?? 'Men',
    color: overrides.color ?? 'Dark Indigo',
    fabric: overrides.fabric ?? 'MILL — FA123456',
    faCode: overrides.faCode ?? 'FA123456',
    sampleType: overrides.sampleType ?? 'Fit Sample',
    size: overrides.size ?? '32X32',
    qty: overrides.qty ?? 4,
    deadline: overrides.deadline ?? '15-Dec-26',
    merchandiser: overrides.merchandiser ?? 'Ratul',
    awbNumber: overrides.awbNumber ?? '',
    stages: overrides.stages ?? buildEmptyStages(brand, category),
    lastUpdatedBy: overrides.lastUpdatedBy ?? 'Ratul',
    lastUpdatedAt: overrides.lastUpdatedAt ?? '2026-12-10T09:00',
  };
}

const NOW_DEC_13 = Date.UTC(2026, 11, 13, 12, 0, 0); // 13 Dec 2026

test('classifies sent-before-deadline sample as met_on_time', () => {
  const stages = buildEmptyStages('levis', 'general');
  stages.sending_date = { checked: true, date: '2026-12-12T10:00', updatedBy: 'Ratul' };
  const sample = makeSample({ deadline: '15-Dec-26', stages });

  const health = classifySampleDueDateHealth(sample, NOW_DEC_13);
  assert.equal(health.status, 'met_on_time');
  assert.equal(health.isSentOrReady, true);
});

test('classifies sent-after-deadline sample as completed_late', () => {
  const stages = buildEmptyStages('levis', 'general');
  stages.sending_date = { checked: true, date: '2026-12-12T10:00', updatedBy: 'Ratul' };
  const sample = makeSample({ deadline: '10-Dec-26', stages });

  const health = classifySampleDueDateHealth(sample, NOW_DEC_13);
  assert.equal(health.status, 'completed_late');
  assert.equal(health.isSentOrReady, true);
});

test('classifies open samples accurately into overdue, due_soon (<=2d), and on_track', () => {
  const overdueSample = makeSample({ id: 's1', deadline: '10-Dec-26' });
  const dueSoonSample = makeSample({ id: 's2', deadline: '14-Dec-26' });
  const onTrackSample = makeSample({ id: 's3', deadline: '20-Dec-26' });

  assert.equal(classifySampleDueDateHealth(overdueSample, NOW_DEC_13).status, 'overdue');
  assert.equal(classifySampleDueDateHealth(dueSoonSample, NOW_DEC_13).status, 'due_soon');
  assert.equal(classifySampleDueDateHealth(onTrackSample, NOW_DEC_13).status, 'on_track');
});

test('computes accurate on-time rate, deadline rows, and category scoping across brands', () => {
  const onTimeStages = buildEmptyStages('orbico', 'general');
  onTimeStages.fabric_inhouse = { checked: true, date: '2026-12-01T09:00', updatedBy: 'Sadia' };
  onTimeStages.awb = { checked: true, date: '2026-12-11T16:00', updatedBy: 'Sadia' };

  const lateStages = buildEmptyStages('orbico', 'general');
  lateStages.sending_date = { checked: true, date: '2026-12-12T16:00', updatedBy: 'Sadia' };

  const items: SampleItem[] = [
    makeSample({ id: 'o1', brand: 'orbico', category: 'general', deadline: '12-Dec-26', qty: 3, awbNumber: '6099403181', stages: onTimeStages }),
    makeSample({ id: 'o2', brand: 'orbico', category: 'general', deadline: '10-Dec-26', qty: 2, stages: lateStages }),
    makeSample({ id: 'o3', brand: 'orbico', category: 'general', deadline: '14-Dec-26', qty: 5 }),
    makeSample({ id: 'o4', brand: 'orbico', category: 'general', deadline: '08-Dec-26', qty: 4 }),
    makeSample({ id: 'o5', brand: 'orbico', category: 'general', deadline: '22-Dec-26', qty: 6 }),
    // Different category — must be excluded
    makeSample({ id: 'o6', brand: 'orbico', category: 'proto', deadline: '08-Dec-26', qty: 9 }),
  ];

  const stats = computeGeneralDashboardStats(items, 'orbico', 'general', NOW_DEC_13);

  assert.equal(stats.totalSamples, 5);
  assert.equal(stats.totalQty, 20);
  assert.equal(stats.metOnTimeCount, 1);
  assert.equal(stats.completedLateCount, 1);
  assert.equal(stats.overdueCount, 1);
  assert.equal(stats.dueSoonCount, 1);
  assert.equal(stats.onTrackCount, 1);
  assert.equal(stats.awbRecordedCount, 1);
  // 1 met on time out of 3 evaluated (1 met + 1 completed late + 1 overdue) => 33%
  assert.equal(stats.evaluatedDueCount, 3);
  assert.equal(stats.onTimeRatePct, 33);
  assert.equal(stats.deadlineRows.length, 5);
  assert.equal(stats.deadlineRows[0].label, '08 Dec 26');
  assert.equal(stats.deadlineRows[0].overdueCount, 1);
});
