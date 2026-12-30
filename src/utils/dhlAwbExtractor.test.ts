import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import * as pdfjsLegacy from 'pdfjs-dist/legacy/build/pdf.mjs';
import {
  extractDhlAwbFromText,
  extractMultipleDhlAwbsFromPages,
  formatDhlAwbDisplay,
} from './dhlAwbExtractor';

test('extracts AWB from WAYBILL label with spaces (matches attached DHL label)', () => {
  const sampleText = `
    EXPRESS WORLDWIDE WPX
    From: DEKKO GARMENTS LTD
    WAYBILL 60 9940 3181
    (2L)US94111+48000001
    (J) JD01 4600 0129 1791 2835
    Freight A/C: 962128536
  `;
  const result = extractDhlAwbFromText(sampleText);
  assert.ok(result, 'Expected AWB extraction result');
  assert.equal(result.awbNumber, '6099403181');
  assert.equal(result.formattedAwb, '60 9940 3181');
  assert.equal(result.matchedSource, 'waybill_label');
});

test('extracts AWB from Proforma Invoice AWB No label without confusing account numbers', () => {
  const invoiceText = `
    Proforma Invoice
    AWB No: 6099403181 Invoice Date: 2026-12-09
    Duty / taxes acct: 962128536
    Pickup reference nr: CBJ261209139936
  `;
  const result = extractDhlAwbFromText(invoiceText);
  assert.ok(result);
  assert.equal(result.awbNumber, '6099403181');
  assert.equal(result.shipmentDate, '2026-12-09');
  assert.equal(result.matchedSource, 'awb_label');
});

test('extracts AWB from embedded Code39 barcode metadata when label is absent', () => {
  const barcodeOnly = `#BarCode,Code39,6099403181,2,6,3,`;
  const result = extractDhlAwbFromText(barcodeOnly);
  assert.ok(result);
  assert.equal(result.awbNumber, '6099403181');
  assert.equal(result.matchedSource, 'barcode');
});

test('does not misread JD01 piece license plate or 9-digit billing account as AWB', () => {
  const nonAwbText = `
    License Plates of pieces in shipment
    JD01 4600 0129 1791 2835
    Freight A/C: 962128536
    Contact: +8801810020760
  `;
  const result = extractDhlAwbFromText(nonAwbText);
  assert.equal(result, null);
});

test('extracts exact AWB 6099403181 and shipment date from the real attached DHL PDF', async () => {
  const pdfPath = path.resolve(
    process.cwd(),
    'public/assets/aistudio/DHL_AWB_PDF_a3695c1e.pdf',
  );
  assert.ok(fs.existsSync(pdfPath), `Expected real DHL PDF at ${pdfPath}`);

  const bytes = new Uint8Array(fs.readFileSync(pdfPath));
  const loadingTask = pdfjsLegacy.getDocument({
    data: bytes,
    useSystemFonts: true,
  });
  const pdf = await loadingTask.promise;

  const pages: string[] = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const tc = await page.getTextContent();
    const str = tc.items
      .map((item) => ('str' in item ? item.str + ('hasEOL' in item && item.hasEOL ? '\n' : ' ') : ''))
      .join('');
    pages.push(str);
  }
  if (typeof pdf.cleanup === 'function') {
    await pdf.cleanup();
  }
  if (typeof loadingTask.destroy === 'function') {
    await loadingTask.destroy();
  }

  const fullText = pages.join('\n\n');
  const extracted = extractDhlAwbFromText(fullText);

  assert.ok(extracted, 'Expected real DHL PDF to extract an AWB');
  assert.equal(extracted.awbNumber, '6099403181');
  assert.equal(extracted.formattedAwb, '60 9940 3181');
  assert.equal(extracted.shipmentDate, '2026-12-09');
  assert.equal(formatDhlAwbDisplay('6099403181'), '60 9940 3181');
});

test('extractMultipleDhlAwbsFromPages splits multi-AWB batch pages and merges pages sharing one AWB', () => {
  const pages = [
    'WAYBILL 60 9940 3181\nContents: Sample PC9 00501-3420',
    'Proforma Invoice\nAWB No: 6099403181\nShipment Date: 2026-12-09',
    'WAYBILL 77 1122 3344\nContents: Sample PC9 18881-0115\nShipment Date: 2026-12-10',
  ];

  const results = extractMultipleDhlAwbsFromPages(pages);
  assert.equal(results.length, 2);

  assert.equal(results[0].awbNumber, '6099403181');
  assert.deepEqual(results[0].pageNumbers, [1, 2]);
  assert.equal(results[0].shipmentDate, '2026-12-09');
  assert.ok(results[0].searchContextText.includes('00501-3420'));

  assert.equal(results[1].awbNumber, '7711223344');
  assert.deepEqual(results[1].pageNumbers, [3]);
  assert.equal(results[1].shipmentDate, '2026-12-10');
});
