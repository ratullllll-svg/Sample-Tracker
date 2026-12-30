import type { BrandId, CategoryId, SampleItem } from '../types/sampling';
import type { DhlAwbExtractionResult } from './dhlAwbExtractor';
import { hasAwbWorkflow } from './samplingDomain';

export interface ExtractedDhlPdfEntry extends DhlAwbExtractionResult {
  entryId: string;
  fileName: string;
  pageNumbers: number[];
  searchContextText: string;
}

export type DhlMatchConfidence =
  | 'exact_pc9'
  | 'pc5_or_fa'
  | 'existing_awb'
  | 'manual';

export interface BatchDhlReviewRow {
  entryId: string;
  fileName: string;
  pageNumbers: number[];
  awbNumber: string;
  formattedAwb: string;
  matchedSource: DhlAwbExtractionResult['matchedSource'];
  shipmentDate: string;
  contents: string;
  selectedSampleIds: string[];
  include: boolean;
  confidence: DhlMatchConfidence;
  matchReason: string;
  alreadyAssignedPc9s: string[];
}

export interface BatchDhlAssignmentInput {
  awbNumber: string;
  shipmentDate?: string;
  sampleIds: string[];
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsToken(haystack: string, rawNeedle: string, minLen = 4): boolean {
  const needle = rawNeedle.trim();
  if (needle.length < minLen) return false;
  const upperNeedle = needle.toUpperCase();
  if (upperNeedle === 'N/A' || upperNeedle === 'TBD' || upperNeedle === 'NONE') {
    return false;
  }
  const regex = new RegExp(`(^|[^A-Z0-9])${escapeRegExp(upperNeedle)}(?=$|[^A-Z0-9])`, 'i');
  if (regex.test(haystack)) return true;

  // Also check compact alphanumeric equality for hyphen-stripped PC9s (e.g. 005013420 vs 00501-3420)
  const compactNeedle = upperNeedle.replace(/[^A-Z0-9]/g, '');
  if (compactNeedle.length >= 7) {
    const compactHaystack = haystack.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (compactHaystack.includes(compactNeedle)) return true;
  }
  return false;
}

export function matchBatchDhlEntriesToSamples(
  entries: ExtractedDhlPdfEntry[],
  allSamples: SampleItem[],
  preferredScope?: { brand: BrandId; category: CategoryId },
): BatchDhlReviewRow[] {
  const awbEligibleSamples = allSamples.filter((item) =>
    hasAwbWorkflow(item.brand, item.category, item.sampleType),
  );

  // Order preferred active tab samples first so tie-breaks naturally favor current workspace view
  const orderedSamples = [...awbEligibleSamples].sort((a, b) => {
    if (preferredScope) {
      const aMatch =
        a.brand === preferredScope.brand && a.category === preferredScope.category ? 0 : 1;
      const bMatch =
        b.brand === preferredScope.brand && b.category === preferredScope.category ? 0 : 1;
      if (aMatch !== bMatch) return aMatch - bMatch;
    }
    return 0;
  });

  return entries.map((entry) => {
    const combinedSearch = [
      entry.fileName.replace(/\.pdf$/i, ''),
      entry.contents || '',
      entry.searchContextText || '',
    ]
      .join('\n')
      .toUpperCase();

    const exactPc9Matches = orderedSamples.filter((s) =>
      containsToken(combinedSearch, s.pc9, 5),
    );

    const existingAwbSamples = orderedSamples.filter(
      (s) => s.awbNumber && s.awbNumber.replace(/\D/g, '') === entry.awbNumber,
    );

    const pc5OrFaMatches =
      exactPc9Matches.length === 0
        ? orderedSamples.filter(
            (s) =>
              containsToken(combinedSearch, s.pc5, 5) ||
              containsToken(combinedSearch, s.faCode, 4),
          )
        : [];

    let selectedSampleIds: string[] = [];
    let confidence: DhlMatchConfidence = 'manual';
    let matchReason = 'Select matching sample(s)';

    if (exactPc9Matches.length > 0) {
      selectedSampleIds = exactPc9Matches.map((s) => s.id);
      confidence = 'exact_pc9';
      matchReason =
        exactPc9Matches.length === 1
          ? `Matched PC9 ${exactPc9Matches[0].pc9}`
          : `Matched ${exactPc9Matches.length} PC9s in PDF`;
    } else if (existingAwbSamples.length > 0) {
      selectedSampleIds = existingAwbSamples.map((s) => s.id);
      confidence = 'existing_awb';
      matchReason = `Already linked on ${existingAwbSamples.map((s) => s.pc9).join(', ')}`;
    } else if (pc5OrFaMatches.length > 0 && pc5OrFaMatches.length <= 3) {
      selectedSampleIds = pc5OrFaMatches.map((s) => s.id);
      confidence = 'pc5_or_fa';
      matchReason =
        pc5OrFaMatches.length === 1
          ? `Matched PC5/FA on ${pc5OrFaMatches[0].pc9}`
          : `Matched PC5/FA across ${pc5OrFaMatches.length} samples`;
    }

    return {
      entryId: entry.entryId,
      fileName: entry.fileName,
      pageNumbers: entry.pageNumbers,
      awbNumber: entry.awbNumber,
      formattedAwb: entry.formattedAwb,
      matchedSource: entry.matchedSource,
      shipmentDate: entry.shipmentDate || '',
      contents: entry.contents || '',
      selectedSampleIds,
      include: true,
      confidence,
      matchReason,
      alreadyAssignedPc9s: existingAwbSamples.map((s) => s.pc9),
    };
  });
}

export function applyBatchDhlAssignments(
  items: SampleItem[],
  assignments: BatchDhlAssignmentInput[],
  actor: string,
  timestamp: string,
): {
  nextItems: SampleItem[];
  changedItems: SampleItem[];
  assignedSampleCount: number;
  appliedAwbCount: number;
} {
  const sampleUpdateMap = new Map<string, { awbNumber: string; shipmentDate: string }>();
  const validAwbs = new Set<string>();

  for (const assignment of assignments) {
    const cleanAwb = assignment.awbNumber.replace(/\D/g, '').trim() || assignment.awbNumber.trim();
    if (!cleanAwb || assignment.sampleIds.length === 0) continue;
    let usedForThisAwb = false;
    for (const sampleId of assignment.sampleIds) {
      if (!sampleId) continue;
      sampleUpdateMap.set(sampleId, {
        awbNumber: cleanAwb.slice(0, 80),
        shipmentDate: (assignment.shipmentDate || '').trim(),
      });
      usedForThisAwb = true;
    }
    if (usedForThisAwb) {
      validAwbs.add(cleanAwb);
    }
  }

  if (sampleUpdateMap.size === 0) {
    return {
      nextItems: items,
      changedItems: [],
      assignedSampleCount: 0,
      appliedAwbCount: 0,
    };
  }

  const changedItems: SampleItem[] = [];
  const nextItems = items.map((item) => {
    const update = sampleUpdateMap.get(item.id);
    if (!update) return item;
    if (!hasAwbWorkflow(item.brand, item.category, item.sampleType)) {
      return item;
    }

    const stageTimestamp = update.shipmentDate ? `${update.shipmentDate}T12:00` : timestamp;
    const prevAwbStage = item.stages.awb;
    const nextStages: SampleItem['stages'] = {
      ...item.stages,
      awb: {
        ...(prevAwbStage?.outcome ? { outcome: prevAwbStage.outcome } : {}),
        ...(prevAwbStage?.remarks ? { remarks: prevAwbStage.remarks } : {}),
        checked: true,
        date: prevAwbStage?.date || stageTimestamp,
        updatedBy: actor,
      },
    };

    if (update.shipmentDate && nextStages.sending_date && !nextStages.sending_date.checked) {
      const prevSending = nextStages.sending_date;
      nextStages.sending_date = {
        ...(prevSending.outcome ? { outcome: prevSending.outcome } : {}),
        ...(prevSending.remarks ? { remarks: prevSending.remarks } : {}),
        checked: true,
        date: stageTimestamp,
        updatedBy: actor,
      };
    }

    const updatedItem: SampleItem = {
      ...item,
      awbNumber: update.awbNumber,
      lastUpdatedBy: actor,
      lastUpdatedAt: timestamp,
      stages: nextStages,
    };
    changedItems.push(updatedItem);
    return updatedItem;
  });

  return {
    nextItems,
    changedItems,
    assignedSampleCount: changedItems.length,
    appliedAwbCount: validAwbs.size,
  };
}
