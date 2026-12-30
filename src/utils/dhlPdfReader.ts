import {
  extractDhlAwbFromText,
  extractMultipleDhlAwbsFromPages,
  type DhlAwbExtractionResult,
} from './dhlAwbExtractor';
import type { ExtractedDhlPdfEntry } from './dhlBatchMatcher';

let pdfjsPromise: Promise<typeof import('pdfjs-dist')> | null = null;

async function loadPdfJs() {
  if (!pdfjsPromise) {
    pdfjsPromise = Promise.all([
      import('pdfjs-dist'),
      import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
    ]).then(([pdfjsLib, workerMod]) => {
      if (typeof window !== 'undefined' && pdfjsLib.GlobalWorkerOptions) {
        pdfjsLib.GlobalWorkerOptions.workerSrc = workerMod.default;
      }
      return pdfjsLib;
    });
  }
  return pdfjsPromise;
}

export async function extractPagesFromPdfArrayBuffer(
  data: ArrayBuffer | Uint8Array,
): Promise<string[]> {
  const pdfjsLib = await loadPdfJs();
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  const loadingTask = pdfjsLib.getDocument({
    data: bytes,
    useSystemFonts: true,
  });
  const pdf = await loadingTask.promise;

  const pageTexts: string[] = [];
  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const textContent = await page.getTextContent();
    const parts: string[] = [];

    for (const item of textContent.items) {
      if ('str' in item && typeof item.str === 'string') {
        const piece = item.str;
        if (piece) parts.push(piece);
        if ('hasEOL' in item && item.hasEOL) {
          parts.push('\n');
        } else {
          parts.push(' ');
        }
      }
    }
    pageTexts.push(parts.join(''));
  }

  if (typeof pdf.cleanup === 'function') {
    await pdf.cleanup();
  }
  if (typeof loadingTask.destroy === 'function') {
    await loadingTask.destroy();
  }
  return pageTexts;
}

export async function extractTextFromPdfArrayBuffer(
  data: ArrayBuffer | Uint8Array,
): Promise<string> {
  const pageTexts = await extractPagesFromPdfArrayBuffer(data);
  return pageTexts.join('\n\n');
}

export async function extractDhlAwbFromPdfFile(
  file: File,
): Promise<DhlAwbExtractionResult> {
  if (!file) {
    throw new Error('Please choose a DHL PDF file.');
  }
  const lowerName = file.name.toLowerCase();
  if (file.type && file.type !== 'application/pdf' && !lowerName.endsWith('.pdf')) {
    throw new Error('Please upload a valid DHL PDF file (.pdf).');
  }

  const buffer = await file.arrayBuffer();
  const text = await extractTextFromPdfArrayBuffer(buffer);
  const extracted = extractDhlAwbFromText(text);

  if (!extracted) {
    throw new Error(
      'Could not find a DHL Waybill / AWB number in this PDF. Please verify the file or enter AWB manually.',
    );
  }

  return extracted;
}

export interface BatchDhlFileError {
  fileName: string;
  reason: string;
}

export interface BatchDhlPdfExtractionResult {
  entries: ExtractedDhlPdfEntry[];
  errors: BatchDhlFileError[];
  fileCount: number;
}

export async function extractBatchDhlAwbsFromPdfFiles(
  files: File[],
): Promise<BatchDhlPdfExtractionResult> {
  const entries: ExtractedDhlPdfEntry[] = [];
  const errors: BatchDhlFileError[] = [];

  for (let fileIndex = 0; fileIndex < files.length; fileIndex++) {
    const file = files[fileIndex];
    const lowerName = file.name.toLowerCase();
    if (file.type && file.type !== 'application/pdf' && !lowerName.endsWith('.pdf')) {
      errors.push({
        fileName: file.name,
        reason: 'Not a valid PDF (.pdf) file.',
      });
      continue;
    }

    try {
      const buffer = await file.arrayBuffer();
      const pages = await extractPagesFromPdfArrayBuffer(buffer);
      const pageMatches = extractMultipleDhlAwbsFromPages(pages);

      if (pageMatches.length === 0) {
        errors.push({
          fileName: file.name,
          reason: 'No DHL Waybill / AWB number found in PDF.',
        });
        continue;
      }

      pageMatches.forEach((match, matchIdx) => {
        entries.push({
          ...match,
          entryId: `dhl_${Date.now()}_${fileIndex}_${matchIdx}_${Math.random()
            .toString(36)
            .slice(2, 6)}`,
          fileName: file.name,
        });
      });
    } catch (err) {
      errors.push({
        fileName: file.name,
        reason: err instanceof Error ? err.message : 'Unable to read PDF.',
      });
    }
  }

  return {
    entries,
    errors,
    fileCount: files.length,
  };
}
