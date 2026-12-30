export interface DhlAwbExtractionResult {
  awbNumber: string;
  formattedAwb: string;
  matchedSource: 'waybill_label' | 'awb_label' | 'barcode' | 'grouped_pattern';
  shipmentDate?: string;
  contents?: string;
}

function digitsOnly(raw: string): string {
  return raw.replace(/\D/g, '');
}

export function formatDhlAwbDisplay(digits: string): string {
  const clean = digitsOnly(digits);
  if (clean.length === 10) {
    return `${clean.slice(0, 2)} ${clean.slice(2, 6)} ${clean.slice(6, 10)}`;
  }
  return clean;
}

function isLikelyValidDhlAwb(digits: string): boolean {
  if (digits.length !== 10) return false;
  if (/^0+$/.test(digits)) return false;
  return true;
}

function extractShipmentDate(text: string): string | undefined {
  const labeledMatch = text.match(
    /\b(?:Shipment\s*Date|Invoice\s*Date)\s*[:#-]?\s*(\d{4}-\d{2}-\d{2})\b/i,
  );
  if (labeledMatch?.[1]) return labeledMatch[1];

  const myDhlMatch = text.match(/\b(\d{4}-\d{2}-\d{2})\s+MYDHL\+/i);
  if (myDhlMatch?.[1]) return myDhlMatch[1];

  // Handle two-column receipt tables where "Shipment Date:" appears before "2026-12-09"
  if (/Shipment\s*Date/i.test(text)) {
    const anyIso = text.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
    if (anyIso?.[1]) return anyIso[1];
  }

  return undefined;
}

function extractContentsSnippet(text: string): string | undefined {
  const match = text.match(/\bContents\s*:\s*([^\r\n]{3,90})/i);
  if (!match?.[1]) return undefined;
  return match[1].replace(/\s+/g, ' ').trim();
}

/**
 * Extracts the actual 10-digit DHL Waybill / AWB number from raw PDF text.
 * Matches the DHL Waybill label pattern ("WAYBILL 60 9940 3181"),
 * Proforma Invoice / Receipt labels ("AWB No: 6099403181", "Waybill Number: 6099403181"),
 * embedded Code39 barcode metadata ("#BarCode,Code39,6099403181"),
 * and grouped 2-4-4 DHL Waybill numbers while ignoring 9-digit billing account numbers
 * and JD01 piece license plate barcodes.
 */
export function extractDhlAwbFromText(rawText: string): DhlAwbExtractionResult | null {
  if (!rawText || !rawText.trim()) return null;

  const normalizedLines = rawText
    .replace(/\r\n/g, '\n')
    .replace(/\u00A0/g, ' ');
  const singleLine = normalizedLines.replace(/\s+/g, ' ');

  const shipmentDate = extractShipmentDate(normalizedLines);
  const contents = extractContentsSnippet(normalizedLines);

  const buildResult = (
    rawDigits: string,
    matchedSource: DhlAwbExtractionResult['matchedSource'],
  ): DhlAwbExtractionResult | null => {
    const clean = digitsOnly(rawDigits);
    if (!isLikelyValidDhlAwb(clean)) return null;
    return {
      awbNumber: clean,
      formattedAwb: formatDhlAwbDisplay(clean),
      matchedSource,
      ...(shipmentDate ? { shipmentDate } : {}),
      ...(contents ? { contents } : {}),
    };
  };

  // Priority 1: "WAYBILL 60 9940 3181" or "Waybill Number: 6099403181" (exact DHL label format)
  const waybillRegex = /\bWAYBILL\b(?:\s*(?:NO\.?|NUMBER|#|:|-))*\s*(\d(?:[\s-]?\d){9})\b/gi;
  for (const source of [normalizedLines, singleLine]) {
    let match: RegExpExecArray | null;
    waybillRegex.lastIndex = 0;
    while ((match = waybillRegex.exec(source)) !== null) {
      const result = buildResult(match[1], 'waybill_label');
      if (result) return result;
    }
  }

  // Priority 2: "AWB No: 6099403181", "DHL AWB: 60 9940 3181", "Air Waybill: 6099403181"
  const awbLabelRegex =
    /\b(?:DHL\s*)?(?:AWB|AIR\s*WAYBILL)\b(?:\s*(?:NO\.?|NUMBER|#|:|-))*\s*(\d(?:[\s-]?\d){9})\b/gi;
  for (const source of [normalizedLines, singleLine]) {
    let match: RegExpExecArray | null;
    awbLabelRegex.lastIndex = 0;
    while ((match = awbLabelRegex.exec(source)) !== null) {
      const result = buildResult(match[1], 'awb_label');
      if (result) return result;
    }
  }

  // Priority 3: Embedded DHL Code39 barcode metadata (#BarCode,Code39,6099403181,...)
  const barcodeMatch = singleLine.match(/#BarCode\s*,\s*Code\d+\s*,\s*(\d{10})\b/i);
  if (barcodeMatch?.[1]) {
    const result = buildResult(barcodeMatch[1], 'barcode');
    if (result) return result;
  }

  // Priority 4: Standalone DHL 2-4-4 grouped 10-digit waybill format (e.g. "60 9940 3181")
  // Excludes JD01 piece license plates and phone numbers with leading "+".
  const strippedNoise = singleLine
    .replace(/\bJD\d{2}(?:\s*\d{4}){4}\b/gi, ' ')
    .replace(/\+\d[\d\s-]{7,18}/g, ' ');
  const groupedMatch = strippedNoise.match(/\b(\d{2}\s\d{4}\s\d{4})\b/);
  if (groupedMatch?.[1]) {
    const result = buildResult(groupedMatch[1], 'grouped_pattern');
    if (result) return result;
  }

  return null;
}

export interface DhlPageExtraction extends DhlAwbExtractionResult {
  pageNumbers: number[];
  searchContextText: string;
}

function collectAllDistinctMatchesOnPage(pageText: string): DhlAwbExtractionResult[] {
  const normalizedLines = pageText
    .replace(/\r\n/g, '\n')
    .replace(/\u00A0/g, ' ');
  const singleLine = normalizedLines.replace(/\s+/g, ' ');
  const shipmentDate = extractShipmentDate(normalizedLines);
  const contents = extractContentsSnippet(normalizedLines);

  const found = new Map<string, DhlAwbExtractionResult>();
  const register = (
    rawDigits: string,
    matchedSource: DhlAwbExtractionResult['matchedSource'],
  ) => {
    const clean = digitsOnly(rawDigits);
    if (!isLikelyValidDhlAwb(clean) || found.has(clean)) return;
    found.set(clean, {
      awbNumber: clean,
      formattedAwb: formatDhlAwbDisplay(clean),
      matchedSource,
      ...(shipmentDate ? { shipmentDate } : {}),
      ...(contents ? { contents } : {}),
    });
  };

  const waybillRegex = /\bWAYBILL\b(?:\s*(?:NO\.?|NUMBER|#|:|-))*\s*(\d(?:[\s-]?\d){9})\b/gi;
  for (const source of [normalizedLines, singleLine]) {
    let match: RegExpExecArray | null;
    waybillRegex.lastIndex = 0;
    while ((match = waybillRegex.exec(source)) !== null) {
      register(match[1], 'waybill_label');
    }
  }

  const awbLabelRegex =
    /\b(?:DHL\s*)?(?:AWB|AIR\s*WAYBILL)\b(?:\s*(?:NO\.?|NUMBER|#|:|-))*\s*(\d(?:[\s-]?\d){9})\b/gi;
  for (const source of [normalizedLines, singleLine]) {
    let match: RegExpExecArray | null;
    awbLabelRegex.lastIndex = 0;
    while ((match = awbLabelRegex.exec(source)) !== null) {
      register(match[1], 'awb_label');
    }
  }

  if (found.size === 0) {
    const single = extractDhlAwbFromText(pageText);
    if (single) {
      found.set(single.awbNumber, single);
    }
  }

  return Array.from(found.values());
}

/**
 * Extracts all distinct DHL AWBs across an array of PDF page texts,
 * merging multi-page waybill+proforma sets that belong to the same AWB
 * while splitting multi-AWB batch PDFs into separate entries.
 */
export function extractMultipleDhlAwbsFromPages(
  pages: string[],
): DhlPageExtraction[] {
  const byAwb = new Map<string, DhlPageExtraction>();

  pages.forEach((pageText, index) => {
    const pageNumber = index + 1;
    const matches = collectAllDistinctMatchesOnPage(pageText);
    const pageShipmentDate = extractShipmentDate(pageText.replace(/\r\n/g, '\n'));
    const pageContents = extractContentsSnippet(pageText.replace(/\r\n/g, '\n'));

    for (const match of matches) {
      const existing = byAwb.get(match.awbNumber);
      if (existing) {
        if (!existing.pageNumbers.includes(pageNumber)) {
          existing.pageNumbers.push(pageNumber);
        }
        if (!existing.shipmentDate && (match.shipmentDate || pageShipmentDate)) {
          existing.shipmentDate = match.shipmentDate || pageShipmentDate;
        }
        if (!existing.contents && (match.contents || pageContents)) {
          existing.contents = match.contents || pageContents;
        }
        existing.searchContextText = `${existing.searchContextText}\n${pageText}`;
      } else {
        byAwb.set(match.awbNumber, {
          ...match,
          ...(pageShipmentDate && !match.shipmentDate
            ? { shipmentDate: pageShipmentDate }
            : {}),
          ...(pageContents && !match.contents ? { contents: pageContents } : {}),
          pageNumbers: [pageNumber],
          searchContextText: pageText,
        });
      }
    }
  });

  if (byAwb.size === 0 && pages.length > 0) {
    const fallbackText = pages.join('\n\n');
    const single = extractDhlAwbFromText(fallbackText);
    if (single) {
      byAwb.set(single.awbNumber, {
        ...single,
        pageNumbers: pages.map((_, idx) => idx + 1),
        searchContextText: fallbackText,
      });
    }
  }

  return Array.from(byAwb.values());
}

