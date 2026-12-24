import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { BrandId, SampleItem } from '../types/sampling';
import { buildEmptyStages } from './samplingDomain';
import {
  computeAllSlaAlerts,
  computeSlaAlertsForSample,
  getAllowedSlaRulesForSample,
  indexAlertsBySampleId,
} from './slaAlerts';

function makeSample(overrides: Partial<SampleItem> = {}): SampleItem {
  const brand = overrides.brand ?? 'levis';
  const category = overrides.category ?? 'general';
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
    sampleType: overrides.sampleType ?? 'Development Sample',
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

describe('SLA Alerts Engine (category-scoped production & due date rules)', () => {
  const NOW_MS = new Date(2026, 5, 15, 12, 0, 0).getTime(); // 2026-06-15 12:00 local

  it('allows all 5 SLA rules for General Sampling across Levi’s, Orbico, and Liverpool', () => {
    const brands: BrandId[] = ['levis', 'orbico', 'liverpool'];
    for (const brand of brands) {
      const rules = getAllowedSlaRulesForSample({ brand, category: 'general' });
      assert.deepEqual(rules, [
        'due_date_over',
        'shrinkage_overdue',
        'cutting_overdue',
        'sewing_input_overdue',
        'wash_receive_overdue',
      ]);
    }
  });

  it('restricts Proto & GLL, LF & MS Sampling to wash_receive_overdue only, and disables CS/SMS alerts', () => {
    assert.deepEqual(getAllowedSlaRulesForSample({ brand: 'levis', category: 'proto' }), [
      'wash_receive_overdue',
    ]);
    assert.deepEqual(getAllowedSlaRulesForSample({ brand: 'orbico', category: 'proto' }), [
      'wash_receive_overdue',
    ]);
    assert.deepEqual(getAllowedSlaRulesForSample({ brand: 'liverpool', category: 'proto' }), [
      'wash_receive_overdue',
    ]);
    assert.deepEqual(getAllowedSlaRulesForSample({ brand: 'levis', category: 'gll_lf_ms' }), [
      'wash_receive_overdue',
    ]);
    assert.deepEqual(getAllowedSlaRulesForSample({ brand: 'orbico', category: 'cs_sms' }), []);
    assert.deepEqual(getAllowedSlaRulesForSample({ brand: 'liverpool', category: 'cs_sms' }), []);
  });

  it('triggers due_date_over on General Sampling for Levi’s, Orbico, and Liverpool when deadline passed', () => {
    const brands: BrandId[] = ['levis', 'orbico', 'liverpool'];
    for (const brand of brands) {
      const overdue = makeSample({ id: `due_${brand}`, brand, category: 'general', deadline: '2026-06-14' });
      const alerts = computeSlaAlertsForSample(overdue, NOW_MS);
      assert.equal(alerts.length, 1);
      assert.equal(alerts[0].ruleId, 'due_date_over');
      assert.equal(alerts[0].severity, 'critical');
    }
  });

  it('does NOT trigger due_date_over when due today, in future, TBD, or already sent', () => {
    const dueToday = makeSample({ id: 'due_today', deadline: '2026-06-15' });
    assert.equal(computeSlaAlertsForSample(dueToday, NOW_MS).length, 0);

    const tbd = makeSample({ id: 'due_tbd', deadline: 'TBD' });
    assert.equal(computeSlaAlertsForSample(tbd, NOW_MS).length, 0);

    const sentStages = buildEmptyStages('levis', 'general');
    sentStages.sending_date = { checked: true, date: '2026-06-14T10:00', updatedBy: 'Ratul' };
    const alreadySent = makeSample({ id: 'due_sent', deadline: '2026-06-10', stages: sentStages });
    assert.equal(computeSlaAlertsForSample(alreadySent, NOW_MS).length, 0);
  });

  it('triggers shrinkage_overdue on General Sampling only when >= 48h after Fabric In-House without Shrinkage Done', () => {
    const stages47h = buildEmptyStages('orbico', 'general');
    stages47h.fabric_inhouse = { checked: true, date: '2026-06-13T13:00', updatedBy: 'Ratul' };
    assert.equal(
      computeSlaAlertsForSample(makeSample({ brand: 'orbico', category: 'general', stages: stages47h }), NOW_MS).length,
      0,
    );

    const stages48h = buildEmptyStages('orbico', 'general');
    stages48h.fabric_inhouse = { checked: true, date: '2026-06-13T12:00', updatedBy: 'Ratul' };
    const alerts = computeSlaAlertsForSample(
      makeSample({ brand: 'orbico', category: 'general', stages: stages48h }),
      NOW_MS,
    );
    assert.equal(alerts.length, 1);
    assert.equal(alerts[0].ruleId, 'shrinkage_overdue');

    stages48h.shrinkage_done = { checked: true, date: '2026-06-14T18:00', updatedBy: 'Ratul' };
    assert.equal(
      computeSlaAlertsForSample(makeSample({ brand: 'orbico', category: 'general', stages: stages48h }), NOW_MS).length,
      0,
    );
  });

  it('triggers cutting_overdue on General Sampling only when >= 48h after Shrinkage Done without Cutting completed', () => {
    const stages47h = buildEmptyStages('liverpool', 'general');
    stages47h.shrinkage_done = { checked: true, date: '2026-06-13T13:00', updatedBy: 'Ratul' };
    assert.equal(
      computeSlaAlertsForSample(makeSample({ brand: 'liverpool', category: 'general', stages: stages47h }), NOW_MS)
        .length,
      0,
    );

    const stages48h = buildEmptyStages('liverpool', 'general');
    stages48h.shrinkage_done = { checked: true, date: '2026-06-13T12:00', updatedBy: 'Ratul' };
    const alerts = computeSlaAlertsForSample(
      makeSample({ brand: 'liverpool', category: 'general', stages: stages48h }),
      NOW_MS,
    );
    assert.equal(alerts.length, 1);
    assert.equal(alerts[0].ruleId, 'cutting_overdue');
  });

  it('triggers sewing_input_overdue on General Sampling only when >= 24h after Cutting completed without Sewing Input', () => {
    const stages23h = buildEmptyStages('levis', 'general');
    stages23h.cutting_status = { checked: true, date: '2026-06-14T13:00', updatedBy: 'Ratul' };
    assert.equal(computeSlaAlertsForSample(makeSample({ stages: stages23h }), NOW_MS).length, 0);

    const stages24h = buildEmptyStages('levis', 'general');
    stages24h.cutting_status = { checked: true, date: '2026-06-14T12:00', updatedBy: 'Ratul' };
    const alerts = computeSlaAlertsForSample(makeSample({ stages: stages24h }), NOW_MS);
    assert.equal(alerts.length, 1);
    assert.equal(alerts[0].ruleId, 'sewing_input_overdue');
    assert.equal(alerts[0].severity, 'critical');
  });

  it('suppresses due_date, shrinkage, cutting, and sewing_input alerts on Proto & GLL/LF/MS, notifying ONLY on Wash Received >2d', () => {
    const cases: Array<{ brand: BrandId; category: 'proto' | 'gll_lf_ms' }> = [
      { brand: 'levis', category: 'proto' },
      { brand: 'orbico', category: 'proto' },
      { brand: 'liverpool', category: 'proto' },
      { brand: 'levis', category: 'gll_lf_ms' },
    ];

    for (const { brand, category } of cases) {
      // Every non-wash rule is wildly overdue, wash_sent is NOT done -> 0 alerts
      const nonWashStages = buildEmptyStages(brand, category);
      nonWashStages.fabric_inhouse = { checked: true, date: '2026-06-01T10:00', updatedBy: 'Ratul' };
      nonWashStages.cutting_status = { checked: true, date: '2026-06-05T10:00', updatedBy: 'Ratul' };
      const nonWashSample = makeSample({
        id: `${brand}_${category}_nonwash`,
        brand,
        category,
        deadline: '2026-06-01',
        stages: nonWashStages,
      });
      assert.equal(computeSlaAlertsForSample(nonWashSample, NOW_MS).length, 0);

      // Wash sent 47h ago -> still 0 alerts
      const wash47h = buildEmptyStages(brand, category);
      wash47h.wash_sent = { checked: true, date: '2026-06-13T13:00', updatedBy: 'Ratul' };
      assert.equal(
        computeSlaAlertsForSample(
          makeSample({ brand, category, deadline: '2026-06-01', stages: wash47h }),
          NOW_MS,
        ).length,
        0,
      );

      // Wash sent 50h ago without wash_received -> ONLY wash_receive_overdue triggers (not due_date_over)
      const wash50h = buildEmptyStages(brand, category);
      wash50h.wash_sent = { checked: true, date: '2026-06-13T10:00', updatedBy: 'Ratul' };
      const washAlerts = computeSlaAlertsForSample(
        makeSample({ brand, category, deadline: '2026-06-01', stages: wash50h }),
        NOW_MS,
      );
      assert.equal(washAlerts.length, 1);
      assert.equal(washAlerts[0].ruleId, 'wash_receive_overdue');

      // Once wash_received is marked -> cleared
      wash50h.wash_received = { checked: true, date: '2026-06-15T09:00', updatedBy: 'Ratul' };
      assert.equal(
        computeSlaAlertsForSample(
          makeSample({ brand, category, deadline: '2026-06-01', stages: wash50h }),
          NOW_MS,
        ).length,
        0,
      );
    }
  });

  it('produces zero alerts for Orbico and Liverpool CS/SMS Sampling even when overdue or wash sent >2d', () => {
    for (const brand of ['orbico', 'liverpool'] as const) {
      const stages = buildEmptyStages(brand, 'cs_sms');
      stages.fabric_inhouse = { checked: true, date: '2026-06-01T10:00', updatedBy: 'Ratul' };
      stages.wash_sent = { checked: true, date: '2026-06-10T10:00', updatedBy: 'Ratul' };
      const sample = makeSample({
        id: `${brand}_cs_sms`,
        brand,
        category: 'cs_sms',
        deadline: '2026-06-01',
        stages,
      });
      assert.equal(computeSlaAlertsForSample(sample, NOW_MS).length, 0);
    }
  });

  it('sorts critical alerts first and indexes alerts cleanly by sampleId', () => {
    const warnStages = buildEmptyStages('levis', 'general');
    warnStages.fabric_inhouse = { checked: true, date: '2026-06-10T10:00', updatedBy: 'Ratul' };
    const warnSample = makeSample({ id: 's_warn', category: 'general', pc9: 'W-0001', stages: warnStages });

    const critStages = buildEmptyStages('orbico', 'general');
    critStages.cutting_status = { checked: true, date: '2026-06-14T08:00', updatedBy: 'Ratul' };
    const critSample = makeSample({
      id: 's_crit',
      brand: 'orbico',
      category: 'general',
      pc9: 'C-0001',
      deadline: '2026-06-12',
      stages: critStages,
    });

    const gllWashStages = buildEmptyStages('levis', 'gll_lf_ms');
    gllWashStages.wash_sent = { checked: true, date: '2026-06-11T08:00', updatedBy: 'Ratul' };
    const gllSample = makeSample({
      id: 's_gll',
      brand: 'levis',
      category: 'gll_lf_ms',
      pc9: 'G-0001',
      deadline: '2026-06-01', // ignored for GLL
      stages: gllWashStages,
    });

    const all = computeAllSlaAlerts([warnSample, critSample, gllSample], NOW_MS);
    assert.equal(all.length, 4);
    assert.equal(all[0].severity, 'critical');
    assert.equal(all[1].severity, 'critical');
    assert.equal(all[2].severity, 'warning');
    assert.equal(all[3].severity, 'warning');

    const map = indexAlertsBySampleId(all);
    assert.equal(map.get('s_crit')?.length, 2);
    assert.equal(map.get('s_warn')?.length, 1);
    assert.equal(map.get('s_gll')?.length, 1);
    assert.equal(map.get('s_gll')?.[0].ruleId, 'wash_receive_overdue');
  });

  it('skips shrinkage/cutting SLA alerts and suppresses due_date_over when General Sealer or Fit is rejected', () => {
    const sealerStages = buildEmptyStages('levis', 'general', 'Sealer Sample');
    sealerStages.fabric_inhouse = { checked: true, date: '2026-06-10T10:00', updatedBy: 'Ratul' };
    const sealerInProgress = makeSample({
      id: 'sealer_1',
      brand: 'levis',
      category: 'general',
      sampleType: 'Sealer Sample',
      deadline: '2026-06-20',
      stages: sealerStages,
    });
    assert.deepEqual(
      getAllowedSlaRulesForSample(sealerInProgress),
      ['due_date_over', 'sewing_input_overdue', 'wash_receive_overdue'],
    );
    assert.equal(computeSlaAlertsForSample(sealerInProgress, NOW_MS).length, 0);

    sealerStages.fit_finish_review = {
      checked: true,
      date: '2026-06-12T10:00',
      updatedBy: 'Ratul',
      outcome: 'rejected',
    };
    const rejectedOverdueSealer = makeSample({
      id: 'sealer_2',
      brand: 'orbico',
      category: 'general',
      sampleType: 'Fit Sample',
      deadline: '2026-06-05',
      stages: sealerStages,
    });
    assert.equal(computeSlaAlertsForSample(rejectedOverdueSealer, NOW_MS).length, 0);
  });
});

