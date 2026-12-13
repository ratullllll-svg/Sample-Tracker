import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { SampleItem } from '../types/sampling';
import { buildEmptyStages } from './samplingDomain';
import {
  computeAllSlaAlerts,
  computeSlaAlertsForSample,
  indexAlertsBySampleId,
} from './slaAlerts';

function makeSample(overrides: Partial<SampleItem> = {}): SampleItem {
  const brand = overrides.brand ?? 'levis';
  const category = overrides.category ?? 'gll_lf_ms';
  return {
    id: overrides.id ?? 'sample_1',
    brand,
    category,
    pc5: overrides.pc5 ?? 'A1234',
    pc9: overrides.pc9 ?? 'A1234-0001',
    gender: overrides.gender ?? 'MENS',
    color: overrides.color ?? 'Indigo Rinse',
    fabric: overrides.fabric ?? 'Denim 12oz',
    faCode: overrides.faCode ?? 'FA-101',
    sampleType: overrides.sampleType ?? 'GLL',
    size: overrides.size ?? '32x32',
    qty: overrides.qty ?? 2,
    deadline: overrides.deadline ?? '2026-06-20',
    merchandiser: overrides.merchandiser ?? 'Ratul',
    awbNumber: overrides.awbNumber ?? '',
    stages: overrides.stages ?? buildEmptyStages(brand, category),
    lastUpdatedBy: overrides.lastUpdatedBy ?? 'Ratul',
    lastUpdatedAt: overrides.lastUpdatedAt ?? '2026-06-10T09:00',
  };
}

describe('SLA Alerts Engine (5 production & due date rules)', () => {
  const NOW_MS = new Date(2026, 5, 15, 12, 0, 0).getTime(); // 2026-06-15 12:00 local

  it('triggers due_date_over when deadline passed and sample is not sent/completed', () => {
    const overdue = makeSample({ id: 'due_1', deadline: '2026-06-14' });
    const alerts = computeSlaAlertsForSample(overdue, NOW_MS);
    assert.equal(alerts.length, 1);
    assert.equal(alerts[0].ruleId, 'due_date_over');
    assert.equal(alerts[0].severity, 'critical');
  });

  it('does NOT trigger due_date_over when due today, in future, TBD, or already sent', () => {
    const dueToday = makeSample({ id: 'due_today', deadline: '2026-06-15' });
    assert.equal(computeSlaAlertsForSample(dueToday, NOW_MS).length, 0);

    const tbd = makeSample({ id: 'due_tbd', deadline: 'TBD' });
    assert.equal(computeSlaAlertsForSample(tbd, NOW_MS).length, 0);

    const sentStages = buildEmptyStages('levis', 'gll_lf_ms');
    sentStages.sending_date = { checked: true, date: '2026-06-14T10:00', updatedBy: 'Ratul' };
    const alreadySent = makeSample({ id: 'due_sent', deadline: '2026-06-10', stages: sentStages });
    assert.equal(computeSlaAlertsForSample(alreadySent, NOW_MS).length, 0);
  });

  it('triggers shrinkage_overdue only when >= 48h after Fabric In-House without Shrinkage Done', () => {
    // 47 hours ago -> no alert
    const stages47h = buildEmptyStages('levis', 'gll_lf_ms');
    stages47h.fabric_inhouse = { checked: true, date: '2026-06-13T13:00', updatedBy: 'Ratul' };
    assert.equal(computeSlaAlertsForSample(makeSample({ stages: stages47h }), NOW_MS).length, 0);

    // 48 hours ago -> shrinkage_overdue alert
    const stages48h = buildEmptyStages('levis', 'gll_lf_ms');
    stages48h.fabric_inhouse = { checked: true, date: '2026-06-13T12:00', updatedBy: 'Ratul' };
    const alerts = computeSlaAlertsForSample(makeSample({ stages: stages48h }), NOW_MS);
    assert.equal(alerts.length, 1);
    assert.equal(alerts[0].ruleId, 'shrinkage_overdue');

    // Completed shrinkage -> cleared
    stages48h.shrinkage_done = { checked: true, date: '2026-06-14T18:00', updatedBy: 'Ratul' };
    assert.equal(computeSlaAlertsForSample(makeSample({ stages: stages48h }), NOW_MS).length, 0);
  });

  it('triggers cutting_overdue only when >= 48h after Shrinkage Done without Cutting completed', () => {
    // 47h -> no alert
    const stages47h = buildEmptyStages('levis', 'gll_lf_ms');
    stages47h.shrinkage_done = { checked: true, date: '2026-06-13T13:00', updatedBy: 'Ratul' };
    assert.equal(computeSlaAlertsForSample(makeSample({ stages: stages47h }), NOW_MS).length, 0);

    // 48h -> cutting_overdue
    const stages48h = buildEmptyStages('levis', 'gll_lf_ms');
    stages48h.shrinkage_done = { checked: true, date: '2026-06-13T12:00', updatedBy: 'Ratul' };
    const alerts = computeSlaAlertsForSample(makeSample({ stages: stages48h }), NOW_MS);
    assert.equal(alerts.length, 1);
    assert.equal(alerts[0].ruleId, 'cutting_overdue');
  });

  it('triggers sewing_input_overdue only when >= 24h after Cutting completed without Sewing Input', () => {
    // 23h -> no alert
    const stages23h = buildEmptyStages('levis', 'gll_lf_ms');
    stages23h.cutting_status = { checked: true, date: '2026-06-14T13:00', updatedBy: 'Ratul' };
    assert.equal(computeSlaAlertsForSample(makeSample({ stages: stages23h }), NOW_MS).length, 0);

    // 24h -> sewing_input_overdue (critical)
    const stages24h = buildEmptyStages('levis', 'gll_lf_ms');
    stages24h.cutting_status = { checked: true, date: '2026-06-14T12:00', updatedBy: 'Ratul' };
    const alerts = computeSlaAlertsForSample(makeSample({ stages: stages24h }), NOW_MS);
    assert.equal(alerts.length, 1);
    assert.equal(alerts[0].ruleId, 'sewing_input_overdue');
    assert.equal(alerts[0].severity, 'critical');
  });

  it('triggers wash_receive_overdue only when >= 48h after Wash Sent without Wash Received', () => {
    // 47h -> no alert
    const stages47h = buildEmptyStages('levis', 'gll_lf_ms');
    stages47h.wash_sent = { checked: true, date: '2026-06-13T13:00', updatedBy: 'Ratul' };
    assert.equal(computeSlaAlertsForSample(makeSample({ stages: stages47h }), NOW_MS).length, 0);

    // 50h -> wash_receive_overdue
    const stages50h = buildEmptyStages('levis', 'gll_lf_ms');
    stages50h.wash_sent = { checked: true, date: '2026-06-13T10:00', updatedBy: 'Ratul' };
    const alerts = computeSlaAlertsForSample(makeSample({ stages: stages50h }), NOW_MS);
    assert.equal(alerts.length, 1);
    assert.equal(alerts[0].ruleId, 'wash_receive_overdue');
  });

  it('sorts critical alerts first and indexes alerts cleanly by sampleId', () => {
    const warnStages = buildEmptyStages('levis', 'gll_lf_ms');
    warnStages.fabric_inhouse = { checked: true, date: '2026-06-10T10:00', updatedBy: 'Ratul' };
    const warnSample = makeSample({ id: 's_warn', pc9: 'W-0001', stages: warnStages });

    const critStages = buildEmptyStages('levis', 'gll_lf_ms');
    critStages.cutting_status = { checked: true, date: '2026-06-14T08:00', updatedBy: 'Ratul' };
    const critSample = makeSample({
      id: 's_crit',
      pc9: 'C-0001',
      deadline: '2026-06-12',
      stages: critStages,
    });

    const all = computeAllSlaAlerts([warnSample, critSample], NOW_MS);
    assert.equal(all.length, 3);
    assert.equal(all[0].severity, 'critical');
    assert.equal(all[1].severity, 'critical');
    assert.equal(all[2].severity, 'warning');

    const map = indexAlertsBySampleId(all);
    assert.equal(map.get('s_crit')?.length, 2);
    assert.equal(map.get('s_warn')?.length, 1);
  });
});
