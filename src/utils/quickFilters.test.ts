import test from 'node:test';
import assert from 'node:assert/strict';
import type { SampleItem } from '../types/sampling';
import { buildEmptyStages, createSeedItems } from './samplingDomain';
import {
  applyQuickFilter,
  getQuickFilterLabel,
  getQuickFilterOptions,
  matchesQuickFilter,
} from './quickFilters';

function makeBaseSample(overrides: Partial<SampleItem>): SampleItem {
  const seed = createSeedItems()[0];
  return {
    ...seed,
    id: overrides.id ?? 'test-1',
    brand: overrides.brand ?? 'levis',
    category: overrides.category ?? 'general',
    sampleType: overrides.sampleType ?? 'Sealer Sample',
    deadline: overrides.deadline ?? '30 Dec 26',
    stages:
      overrides.stages ??
      buildEmptyStages(
        overrides.brand ?? 'levis',
        overrides.category ?? 'general',
        overrides.sampleType ?? 'Sealer Sample',
      ),
    ...overrides,
  };
}

test('matchesQuickFilter identifies Due Today and Overdue while excluding dispatched/completed/rejected samples', () => {
  const nowMs = new Date(2026, 11, 30, 10, 0, 0, 0).getTime();

  const dueTodayActive = makeBaseSample({ id: 'due-today', deadline: '30 Dec 26' });
  const dueTodayIso = makeBaseSample({ id: 'due-today-iso', deadline: '2026-12-30' });
  const dueTodaySent = makeBaseSample({
    id: 'due-today-sent',
    deadline: '30 Dec 26',
    stages: {
      ...buildEmptyStages('levis', 'general', 'Sealer Sample'),
      sending_date: { checked: true, date: '2026-12-30T09:00', updatedBy: 'Ratul' },
    },
  });
  const overdueActive = makeBaseSample({ id: 'overdue', deadline: '28 Dec 26' });
  const overdueRejected = makeBaseSample({
    id: 'overdue-rejected',
    deadline: '28 Dec 26',
    stages: {
      ...buildEmptyStages('levis', 'general', 'Sealer Sample'),
      fit_finish_review: {
        checked: true,
        date: '2026-12-28T09:00',
        updatedBy: 'Ratul',
        outcome: 'rejected',
      },
    },
  });
  const futureSample = makeBaseSample({ id: 'future', deadline: '05 Jan 27' });
  const tbdSample = makeBaseSample({ id: 'tbd', deadline: 'TBD' });

  const pool = [
    dueTodayActive,
    dueTodayIso,
    dueTodaySent,
    overdueActive,
    overdueRejected,
    futureSample,
    tbdSample,
  ];

  assert.deepEqual(
    applyQuickFilter(pool, 'due_today', nowMs).map((i) => i.id),
    ['due-today', 'due-today-iso'],
  );
  assert.deepEqual(
    applyQuickFilter(pool, 'overdue', nowMs).map((i) => i.id),
    ['overdue'],
  );
});

test('matchesQuickFilter identifies Pending Dispatch and Fit Approved accurately across workflows', () => {
  const sealerApprovedPending = makeBaseSample({
    id: 'sealer-approved',
    brand: 'levis',
    category: 'general',
    sampleType: 'Sealer Sample',
    stages: {
      ...buildEmptyStages('levis', 'general', 'Sealer Sample'),
      fabric_inhouse: { checked: true, date: '2026-12-20T09:00', updatedBy: 'Ratul' },
      ready_for_review: { checked: true, date: '2026-12-28T16:00', updatedBy: 'Ratul' },
      fit_finish_review: {
        checked: true,
        date: '2026-12-29T09:00',
        updatedBy: 'Ratul',
        outcome: 'approved',
      },
    },
  });

  const sealerApprovedEarlyWash = makeBaseSample({
    id: 'sealer-approved-early',
    brand: 'levis',
    category: 'general',
    sampleType: 'Sealer Sample',
    stages: {
      ...buildEmptyStages('levis', 'general', 'Sealer Sample'),
      fabric_inhouse: { checked: true, date: '2026-12-20T09:00', updatedBy: 'Ratul' },
      fit_finish_review: {
        checked: true,
        date: '2026-12-29T09:00',
        updatedBy: 'Ratul',
        outcome: 'approved',
      },
    },
  });

  const sealerDispatched = makeBaseSample({
    id: 'sealer-dispatched',
    brand: 'levis',
    category: 'general',
    sampleType: 'Sealer Sample',
    stages: {
      ...buildEmptyStages('levis', 'general', 'Sealer Sample'),
      ready_for_review: { checked: true, date: '2026-12-28T16:00', updatedBy: 'Ratul' },
      fit_finish_review: {
        checked: true,
        date: '2026-12-29T09:00',
        updatedBy: 'Ratul',
        outcome: 'approved',
      },
      ready_to_send: { checked: true, date: '2026-12-29T12:00', updatedBy: 'Ratul' },
      sending_date: { checked: true, date: '2026-12-30T09:00', updatedBy: 'Ratul' },
    },
  });

  const protoReworkApproved = makeBaseSample({
    id: 'proto-rework-ok',
    brand: 'levis',
    category: 'proto',
    sampleType: 'On-Site Proto',
    stages: {
      ...buildEmptyStages('levis', 'proto', 'On-Site Proto'),
      ready_for_review: { checked: true, date: '2026-12-26T16:00', updatedBy: 'Ratul' },
      fit_review: {
        checked: true,
        date: '2026-12-27T09:00',
        updatedBy: 'Ratul',
        outcome: 'rejected',
      },
      re_fit_approved: { checked: true, date: '2026-12-29T16:00', updatedBy: 'Ratul' },
    },
  });

  const protoRejectedInRework = makeBaseSample({
    id: 'proto-rework-pending',
    brand: 'levis',
    category: 'proto',
    sampleType: 'On-Site Proto',
    stages: {
      ...buildEmptyStages('levis', 'proto', 'On-Site Proto'),
      fit_review: {
        checked: true,
        date: '2026-12-27T09:00',
        updatedBy: 'Ratul',
        outcome: 'rejected',
      },
    },
  });

  const gllClusterReadyToSend = makeBaseSample({
    id: 'cluster-ready',
    brand: 'levis',
    category: 'gll_lf_ms',
    sampleType: 'MS Sample — Cluster Copy',
    stages: {
      ...buildEmptyStages('levis', 'gll_lf_ms', 'MS Sample — Cluster Copy'),
      ready_to_send: { checked: true, date: '2026-12-30T08:00', updatedBy: 'Ratul' },
    },
  });

  const devSampleNoAwb = makeBaseSample({
    id: 'dev-no-awb',
    brand: 'levis',
    category: 'general',
    sampleType: 'Development Sample',
    stages: {
      ...buildEmptyStages('levis', 'general', 'Development Sample'),
      ready_to_send: { checked: true, date: '2026-12-30T08:00', updatedBy: 'Ratul' },
    },
  });

  const pool = [
    sealerApprovedPending,
    sealerApprovedEarlyWash,
    sealerDispatched,
    protoReworkApproved,
    protoRejectedInRework,
    gllClusterReadyToSend,
    devSampleNoAwb,
  ];

  assert.deepEqual(
    applyQuickFilter(pool, 'pending_dispatch').map((i) => i.id),
    ['sealer-approved', 'proto-rework-ok', 'cluster-ready'],
  );

  assert.deepEqual(
    applyQuickFilter(pool, 'fit_approved').map((i) => i.id),
    ['sealer-approved', 'sealer-approved-early', 'sealer-dispatched', 'proto-rework-ok'],
  );

  assert.equal(matchesQuickFilter(protoRejectedInRework, 'fit_approved'), false);
  assert.equal(matchesQuickFilter(devSampleNoAwb, 'pending_dispatch'), false);
});

test('getQuickFilterOptions computes accurate counts and getQuickFilterLabel returns display names', () => {
  const nowMs = new Date(2026, 11, 30, 10, 0, 0, 0).getTime();
  const s1 = makeBaseSample({
    id: 's1',
    deadline: '30 Dec 26',
    stages: {
      ...buildEmptyStages('levis', 'general', 'Sealer Sample'),
      fabric_inhouse: { checked: true, date: '2026-12-29T09:00', updatedBy: 'Ratul' },
    },
  });
  const s2 = makeBaseSample({
    id: 's2',
    deadline: '25 Dec 26',
    sampleType: 'Sealer Sample',
    stages: {
      ...buildEmptyStages('levis', 'general', 'Sealer Sample'),
      ready_for_review: { checked: true, date: '2026-12-29T09:30', updatedBy: 'Ratul' },
      fit_finish_review: {
        checked: true,
        date: '2026-12-29T10:00',
        updatedBy: 'Ratul',
        outcome: 'approved',
      },
    },
  });

  const options = getQuickFilterOptions([s1, s2], nowMs);
  const counts = Object.fromEntries(options.map((o) => [o.id, o.count]));
  assert.equal(counts.all, 2);
  assert.equal(counts.due_today, 1);
  assert.equal(counts.overdue, 1);
  assert.equal(counts.pending_dispatch, 1);
  assert.equal(counts.fit_approved, 1);
  assert.equal(counts.in_progress, 2);
  assert.equal(counts.completed, 0);

  assert.equal(getQuickFilterLabel('all'), null);
  assert.equal(getQuickFilterLabel('due_today'), 'Due Today');
  assert.equal(getQuickFilterLabel('pending_dispatch'), 'Pending Dispatch');
  assert.equal(getQuickFilterLabel('fit_approved'), 'Fit Approved');
});
