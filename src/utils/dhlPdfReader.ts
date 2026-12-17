import {
  extractDhlAwbFromText,
  type DhlAwbExtractionResult,
} from './dhlAwbExtractor';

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

export async function extractTextFromPdfArrayBuffer(
  data: ArrayBuffer | Uint8Array,
): Promise<string> {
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
