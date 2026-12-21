import type * as pdfjsLib from 'pdfjs-dist';
import type { OcrLanguage } from '../types';

export interface OcrProgress {
  status: string;
  progress: number; // 0..100
}

export interface OcrResult {
  text: string;
  confidence: number;
  language: OcrLanguage;
}

/**
 * Renders a PDF page onto an offscreen canvas at high clarity (2x scale by default)
 * and runs client-side Tesseract.js OCR so photo/scanned PDFs become searchable
 * directly inside the browser (including on GitHub Pages without a server).
 */
export async function runPageOcr(params: {
  pdfDoc: pdfjsLib.PDFDocumentProxy;
  pageNumber: number;
  language: OcrLanguage;
  onProgress?: (p: OcrProgress) => void;
  signal?: AbortSignal;
}): Promise<OcrResult> {
  const { pdfDoc, pageNumber, language, onProgress, signal } = params;

  if (signal?.aborted) {
    throw new DOMException('OCR cancelled', 'AbortError');
  }

  onProgress?.({ status: 'Preparing page image…', progress: 5 });

  const page = await pdfDoc.getPage(pageNumber);
  const baseVp = page.getViewport({ scale: 1 });
  // Target ~1800px max edge for crisp Bangla/English glyph recognition without blowing Android RAM
  const maxEdge = Math.max(baseVp.width, baseVp.height, 1);
  const targetScale = Math.max(1.5, Math.min(2.4, 1800 / maxEdge));
  const viewport = page.getViewport({ scale: targetScale });

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) {
    throw new Error('Could not initialize canvas for OCR.');
  }
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({ canvasContext: ctx, viewport, canvas }).promise;

  if (signal?.aborted) {
    canvas.width = 0;
    canvas.height = 0;
    throw new DOMException('OCR cancelled', 'AbortError');
  }

  onProgress?.({ status: 'Loading OCR engine…', progress: 15 });

  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker(language, 1, {
    logger: (msg) => {
      if (typeof msg.progress === 'number') {
        const pct = Math.min(99, Math.max(15, Math.round(15 + msg.progress * 84)));
        const friendly =
          msg.status === 'recognizing text'
            ? 'Recognizing text…'
            : msg.status === 'loading language traineddata'
              ? `Downloading ${language === 'ben' ? 'Bangla' : language === 'eng+ben' ? 'English + Bangla' : 'English'} data…`
              : 'Preparing OCR…';
        onProgress?.({ status: friendly, progress: pct });
      }
    },
  });

  const abortHandler = () => {
    worker.terminate().catch(() => {});
  };
  signal?.addEventListener('abort', abortHandler, { once: true });

  try {
    const { data } = await worker.recognize(canvas);
    if (signal?.aborted) {
      throw new DOMException('OCR cancelled', 'AbortError');
    }
    const cleaned = (data.text || '').replace(/\n{3,}/g, '\n\n').trim();
    onProgress?.({ status: 'Done', progress: 100 });
    return {
      text: cleaned,
      confidence: Math.round(data.confidence || 0),
      language,
    };
  } catch (err) {
    if (signal?.aborted) {
      throw new DOMException('OCR cancelled', 'AbortError');
    }
    const msg = err instanceof Error ? err.message : '';
    if (msg.toLowerCase().includes('fetch') || msg.toLowerCase().includes('network')) {
      throw new Error(
        'Could not load OCR language data. Connect to Wi-Fi once to cache it for offline use.'
      );
    }
    throw new Error(msg || 'OCR failed on this page.');
  } finally {
    signal?.removeEventListener('abort', abortHandler);
    await worker.terminate().catch(() => {});
    canvas.width = 0;
    canvas.height = 0;
  }
}
