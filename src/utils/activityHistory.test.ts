import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { BrandId, CategoryId, SampleItem, StoredActivityLog } from '../types/sampling';
import { buildEmptyStages } from './samplingDomain';
import {
  buildCombinedActivityHistory,
  filterAndGroupActivityHistory,
} from './activityHistory';

function makeSample(overrides: {
  id: string;
  brand?: BrandId;
  category?: CategoryId;
  pc9?: string;
  awbNumber?: string;
  stageUpdates?: Record<string, { checked: boolean; date: string; updatedBy?: string }>;
  lastUpdatedAt?: string;
}): SampleItem {
  const brand = overrides.brand ?? 'levis';
  const category = overrides.category ?? 'general';
  const stages = buildEmptyStages(brand, category);
  if (overrides.stageUpdates) {
    for (const [stageId, update] of Object.entries(overrides.stageUpdates)) {
      stages[stageId] = {
        checked: update.checked,
        date: update.date,
        updatedBy: update.updatedBy ?? 'Ratul',
      };
    }
  }
  return {
    id: overrides.id,
    brand,
    category,
    pc5: '00501',
    pc9: overrides.pc9 ?? `PC9-${overrides.id}`,
    gender: 'Mens',
    color: 'Indigo',
    fabric: 'Denim',
    faCode: 'FA-1',
    sampleType: 'Development Sample',
    size: '32',
    qty: 3,
    deadline: '2026-12-20',
    merchandiser: 'Ratul',
    awbNumber: overrides.awbNumber ?? '',
    stages,
    lastUpdatedBy: 'Ratul',
    lastUpdatedAt: overrides.lastUpdatedAt ?? '2026-12-16T10:00',
  };
}

const NOW_MS = new Date(2026, 11, 17, 12, 0, 0, 0).getTime();

describe('activityHistory', () => {
  it('combines historical stage completions from beginning to current day and deduplicates against log entries', () => {
    const items: SampleItem[] = [
      makeSample({
        id: 's1',
        pc9: '0084U-0016',
        stageUpdates: {
          fabric_inhouse: { checked: true, date: '2026-04-08T09:30', updatedBy: 'Asha' },
          cutting_status: { checked: true, date: '2026-12-16T14:20', updatedBy: 'Ratul' },
        },
      }),
      makeSample({
        id: 's2',
        brand: 'orbico',
        category: 'proto',
        pc9: 'ORB-01',
        stageUpdates: {},
        lastUpdatedAt: '2026-12-17T08:00',
      }),
    ];

    const cloudLogs: StoredActivityLog[] = [
      {
        id: 'log_1',
        text: 'Ratul completed "Cutting Status" on 0084U-0016',
        user: 'Ratul',
        time: '2026-12-16T14:20',
        actionType: 'stage_done',
        brand: 'levis',
        category: 'general',
        pc9: '0084U-0016',
      },
      {
        id: 'log_2',
        text: 'Ratul saved AWB 6099403181 for 0084U-0016',
        user: 'Ratul',
        time: '2026-12-17T09:15',
        actionType: 'awb',
        brand: 'levis',
        category: 'general',
        pc9: '0084U-0016',
      },
    ];

    const combined = buildCombinedActivityHistory({
      items,
      cloudLogs,
      localLogs: [],
      recentActivity: {
        text: 'Ratul saved AWB 6099403181 for 0084U-0016',
        user: 'Ratul',
        time: '2026-12-17T09:15',
      },
    });

    // Should have 4 unique entries: log_2 (Dec 17 09:15), s2 fallback (Dec 17 08:00), log_1 (deduped with s1 cutting Dec 16 14:20), and s1 fabric (Apr 08 09:30)
    assert.equal(combined.length, 4);
    assert.equal(combined[0].id, 'log_2');
    assert.equal(combined[1].pc9, 'ORB-01');
    assert.equal(combined[2].id, 'log_1');
    assert.equal(combined[3].id, 'stage_s1_fabric_inhouse');
  });

  it('filters by date range, search query, scope, and supports Beginning->Today chronological sorting', () => {
    const entries = buildCombinedActivityHistory({
      items: [
        makeSample({
          id: 's1',
          brand: 'levis',
          category: 'general',
          pc9: '0084U-0016',
          stageUpdates: {
            fabric_inhouse: { checked: true, date: '2026-04-08T09:30', updatedBy: 'Asha' },
            cutting_status: { checked: true, date: '2026-12-16T14:20', updatedBy: 'Ratul' },
          },
        }),
        makeSample({
          id: 's2',
          brand: 'orbico',
          category: 'proto',
          pc9: 'ORB-99',
          stageUpdates: {
            wash_received: { checked: true, date: '2026-12-17T10:10', updatedBy: 'Nadia' },
          },
        }),
      ],
    });

    // All history oldest -> newest (beginning to current day)
    const chrono = filterAndGroupActivityHistory(entries, {
      activeBrand: 'levis',
      activeCategory: 'general',
      sortOrder: 'oldest',
      nowMs: NOW_MS,
    });
    assert.equal(chrono.earliestDateIso, '2026-04-08');
    assert.equal(chrono.latestDateIso, '2026-12-17');
    assert.deepEqual(
      chrono.dayGroups.map((g) => g.dayKey),
      ['2026-04-08', '2026-12-16', '2026-12-17'],
    );
    assert.ok(chrono.dayGroups[1].dayLabel.startsWith('Yesterday ·'));
    assert.ok(chrono.dayGroups[2].dayLabel.startsWith('Today ·'));

    // Date range filter (Dec 16 only)
    const dec16Only = filterAndGroupActivityHistory(entries, {
      activeBrand: 'levis',
      activeCategory: 'general',
      fromDate: '2026-12-16',
      toDate: '2026-12-16',
      nowMs: NOW_MS,
    });
    assert.equal(dec16Only.filteredEntries.length, 1);
    assert.equal(dec16Only.filteredEntries[0].pc9, '0084U-0016');

    // Brand scope + search query
    const orbicoOnly = filterAndGroupActivityHistory(entries, {
      activeBrand: 'orbico',
      activeCategory: 'proto',
      scope: 'view',
      searchQuery: 'nadia',
      nowMs: NOW_MS,
    });
    assert.equal(orbicoOnly.filteredEntries.length, 1);
    assert.equal(orbicoOnly.filteredEntries[0].pc9, 'ORB-99');
  });
});
