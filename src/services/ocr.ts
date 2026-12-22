import type * as pdfjsLib from 'pdfjs-dist';
import type { Worker } from 'tesseract.js';
import type { OcrLanguage } from '../types';
import { cleanOcrText, preprocessPixelsForOcr } from '../utils/ocrPreprocess';

export interface OcrProgress {
  status: string;
  progress: number; // 0..100
}

export interface OcrResult {
  text: string;
  confidence: number;
  language: OcrLanguage;
  elapsedMs: number;
}

// Reuse a single initialized Tesseract worker per language so repeat single-page scans are much faster
let cachedWorker: Worker | null = null;
let cachedWorkerLang: OcrLanguage | null = null;
let cachedProgressListener: ((msg: { status?: string; progress?: number }) => void) | null = null;

async function getOrCreateWorker(
  language: OcrLanguage,
  onStatus: (msg: { status?: string; progress?: number }) => void
): Promise<Worker> {
  cachedProgressListener = onStatus;
  if (cachedWorker && cachedWorkerLang === language) {
    return cachedWorker;
  }
  if (cachedWorker) {
    const old = cachedWorker;
    cachedWorker = null;
    cachedWorkerLang = null;
    await old.terminate().catch(() => {});
  }
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker(language, 1, {
    logger: (msg) => {
      cachedProgressListener?.(msg);
    },
  });
  await worker.setParameters({
    preserve_interword_spaces: '1',
  });
  cachedWorker = worker;
  cachedWorkerLang = language;
  return worker;
}

/**
 * Releases any cached Tesseract worker (call when exiting ReaderView if desired).
 */
export async function disposeOcrWorker(): Promise<void> {
  cachedProgressListener = null;
  if (cachedWorker) {
    const old = cachedWorker;
    cachedWorker = null;
    cachedWorkerLang = null;
    await old.terminate().catch(() => {});
  }
}

/**
 * Renders a PDF page onto an offscreen canvas at high clarity, optionally enhances
 * faint scanned contrast & sharpens Bangla/English strokes, and runs cached Tesseract.js OCR.
 */
export async function runPageOcr(params: {
  pdfDoc: pdfjsLib.PDFDocumentProxy;
  pageNumber: number;
  language: OcrLanguage;
  enhanceScan?: boolean;
  onProgress?: (p: OcrProgress) => void;
  signal?: AbortSignal;
}): Promise<OcrResult> {
  const { pdfDoc, pageNumber, language, enhanceScan = true, onProgress, signal } = params;
  const startedAt = performance.now();

  if (signal?.aborted) {
    throw new DOMException('OCR cancelled', 'AbortError');
  }

  onProgress?.({ status: 'Preparing high-clarity page image…', progress: 5 });

  const page = await pdfDoc.getPage(pageNumber);
  const baseVp = page.getViewport({ scale: 1 });
  // Target ~2100px max edge for crisp Bangla matra/conjunct & English serif recognition
  const maxEdge = Math.max(baseVp.width, baseVp.height, 1);
  const targetScale = Math.max(1.6, Math.min(2.6, 2100 / maxEdge));
  const viewport = page.getViewport({ scale: targetScale });

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));
  const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: enhanceScan });
  if (!ctx) {
    throw new Error('Could not initialize canvas for OCR.');
  }
  // Reset to identity & fill white so fractional scaling/alpha:false never produces black borders
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({
    canvasContext: ctx,
    canvas: null,
    viewport,
    background: '#FFFFFF',
  }).promise;

  if (signal?.aborted) {
    canvas.width = 0;
    canvas.height = 0;
    throw new DOMException('OCR cancelled', 'AbortError');
  }

  if (enhanceScan) {
    onProgress?.({ status: 'Enhancing scanned contrast…', progress: 12 });
    try {
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const enhanced = preprocessPixelsForOcr(imgData.data, canvas.width, canvas.height, {
        enhanceContrast: true,
        sharpen: true,
      });
      imgData.data.set(enhanced);
      ctx.putImageData(imgData, 0, 0);
    } catch {
      // Proceed with unenhanced canvas if getImageData fails on extreme memory limits
    }
  }

  const reused = cachedWorker !== null && cachedWorkerLang === language;
  onProgress?.({
    status: reused ? 'Scanning with warm OCR engine…' : 'Loading OCR engine…',
    progress: reused ? 24 : 16,
  });

  let worker: Worker;
  try {
    worker = await getOrCreateWorker(language, (msg) => {
      if (typeof msg.progress === 'number') {
        const basePct = reused ? 24 : 16;
        const pct = Math.min(99, Math.max(basePct, Math.round(basePct + msg.progress * (99 - basePct))));
        const friendly =
          msg.status === 'recognizing text'
            ? 'Recognizing text…'
            : msg.status === 'loading language traineddata'
              ? `Downloading ${language === 'ben' ? 'Bangla' : language === 'eng+ben' ? 'English + Bangla' : 'English'} data…`
              : 'Preparing OCR…';
        onProgress?.({ status: friendly, progress: pct });
      }
    });
  } catch (err) {
    canvas.width = 0;
    canvas.height = 0;
    const msg = err instanceof Error ? err.message : '';
    if (msg.toLowerCase().includes('fetch') || msg.toLowerCase().includes('network')) {
      throw new Error(
        'Could not load OCR language data. Connect to Wi-Fi once to cache it for offline use.'
      );
    }
    throw new Error(msg || 'Could not initialize OCR engine.');
  }

  let aborted = false;
  const abortHandler = () => {
    aborted = true;
    disposeOcrWorker().catch(() => {});
  };
  signal?.addEventListener('abort', abortHandler, { once: true });

  try {
    const { data } = await worker.recognize(canvas);
    if (signal?.aborted || aborted) {
      throw new DOMException('OCR cancelled', 'AbortError');
    }
    const cleaned = cleanOcrText(data.text || '');
    onProgress?.({ status: 'Done', progress: 100 });
    return {
      text: cleaned,
      confidence: Math.round(data.confidence || 0),
      language,
      elapsedMs: Math.round(performance.now() - startedAt),
    };
  } catch (err) {
    if (signal?.aborted || aborted) {
      throw new DOMException('OCR cancelled', 'AbortError');
    }
    // Reset cached worker if it threw an unexpected runtime error
    await disposeOcrWorker().catch(() => {});
    const msg = err instanceof Error ? err.message : '';
    if (msg.toLowerCase().includes('fetch') || msg.toLowerCase().includes('network')) {
      throw new Error(
        'Could not load OCR language data. Connect to Wi-Fi once to cache it for offline use.'
      );
    }
    throw new Error(msg || 'OCR failed on this page.');
  } finally {
    signal?.removeEventListener('abort', abortHandler);
    cachedProgressListener = null;
    canvas.width = 0;
    canvas.height = 0;
  }
}
