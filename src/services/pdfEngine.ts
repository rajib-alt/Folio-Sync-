import * as pdfjsLib from 'pdfjs-dist';
import { PDFDocument, rgb, StandardFonts, LineCapStyle } from 'pdf-lib';
import type { AnnotationRecord, ExportOptions, PageTextEntry } from '../types';
import { ANNOTATION_COLORS } from '../types';
import { parsePageRange } from '../utils/pageRange';
import { computeCanvasRenderGeometry } from '../utils/pdfRenderUtils';

// Configure PDF.js worker and bundled decoders using local assets (works 100% offline & on any subpath)
function getPdfjsAssetUrl(subpath: string): string | undefined {
  if (typeof window === 'undefined' || typeof document === 'undefined') return undefined;
  return new URL(`pdfjs/${subpath}`, document.baseURI).href;
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('pdf.worker.min.mjs', document.baseURI).href;
}

export interface OpenedPdfHandle {
  doc: pdfjsLib.PDFDocumentProxy;
  objectUrl: string;
  pageCount: number;
  dispose: () => Promise<void>;
}

/**
 * Opens a PDF Blob memory-efficiently via ObjectURL so heavy PDFs (400MB+, 500+ pages)
 * never need to be copied whole into JavaScript heap memory.
 */
export async function openPdfFromBlob(blob: Blob): Promise<OpenedPdfHandle> {
  const objectUrl = URL.createObjectURL(blob);
  try {
    const task = pdfjsLib.getDocument({
      url: objectUrl,
      rangeChunkSize: 65536 * 2,
      disableAutoFetch: true,
      disableStream: false,
      cMapUrl: getPdfjsAssetUrl('cmaps/'),
      cMapPacked: true,
      iccUrl: getPdfjsAssetUrl('iccs/'),
      standardFontDataUrl: getPdfjsAssetUrl('standard_fonts/'),
      wasmUrl: getPdfjsAssetUrl('wasm/'),
      // Disable worker ImageDecoder so non-standard scanned/CamScanner JPEGs fall back
      // to PDF.js's deterministic JS/WASM image decoders instead of rendering blank frames.
      isImageDecoderSupported: false,
      useSystemFonts: true,
    });
    const doc = await task.promise;
    return {
      doc,
      objectUrl,
      pageCount: doc.numPages,
      dispose: async () => {
        try {
          await doc.cleanup();
        } catch {
          // ignore
        }
        try {
          await task.destroy();
        } catch {
          // ignore
        }
        URL.revokeObjectURL(objectUrl);
      },
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

export async function getQuickPageCount(blob: Blob): Promise<number> {
  const handle = await openPdfFromBlob(blob);
  const count = handle.pageCount;
  await handle.dispose();
  return count;
}

/**
 * Renders a single PDF page onto a target canvas with device pixel ratio awareness.
 * Returns the cancel function for safe rapid scrolling on Android phones.
 */
export function renderPdfPage(params: {
  pdfDoc: pdfjsLib.PDFDocumentProxy;
  pageNumber: number;
  canvas: HTMLCanvasElement;
  scale: number;
  maxDpr?: number;
}): { promise: Promise<{ width: number; height: number }>; cancel: () => void } {
  const { pdfDoc, pageNumber, canvas, scale, maxDpr = 2 } = params;
  let renderTask: pdfjsLib.RenderTask | null = null;
  let cancelled = false;

  const promise = (async () => {
    const page = await pdfDoc.getPage(pageNumber);
    if (cancelled) throw new Error('Cancelled');

    const viewport = page.getViewport({ scale });
    const geo = computeCanvasRenderGeometry({
      viewportWidth: viewport.width,
      viewportHeight: viewport.height,
      devicePixelRatio: window.devicePixelRatio || 1,
      maxDpr,
    });

    if (canvas.width !== geo.canvasWidth || canvas.height !== geo.canvasHeight) {
      canvas.width = geo.canvasWidth;
      canvas.height = geo.canvasHeight;
    }
    canvas.style.width = `${geo.cssWidth}px`;
    canvas.style.height = `${geo.cssHeight}px`;

    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas context unavailable');
    // Reset to identity before filling white so an alpha:false canvas never shows black edges
    // on fractional DPR displays (e.g. 125% Windows scaling), then let PDF.js apply `transform`.
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, geo.canvasWidth, geo.canvasHeight);

    renderTask = page.render({
      canvasContext: ctx,
      canvas: null,
      viewport,
      transform: geo.transform,
      background: '#ffffff',
    });
    await renderTask.promise;
    return { width: geo.cssWidth, height: geo.cssHeight };
  })();

  return {
    promise,
    cancel: () => {
      cancelled = true;
      try {
        renderTask?.cancel();
      } catch {
        // ignore cancel noise
      }
    },
  };
}

/**
 * Incrementally extracts text from pages in small non-blocking batches
 * so 500+ page documents stay responsive while building the instant offline search index.
 */
export async function extractPageTextsIncremental(params: {
  pdfDoc: pdfjsLib.PDFDocumentProxy;
  docId: string;
  startPage?: number;
  batchSize?: number;
  shouldStop?: () => boolean;
  onBatch: (entries: PageTextEntry[], lastProcessedPage: number) => Promise<void> | void;
}): Promise<void> {
  const { pdfDoc, docId, startPage = 1, batchSize = 5, shouldStop, onBatch } = params;
  const total = pdfDoc.numPages;

  for (let p = startPage; p <= total; p += batchSize) {
    if (shouldStop?.()) return;
    const end = Math.min(total, p + batchSize - 1);
    const batch: PageTextEntry[] = [];

    for (let pageNum = p; pageNum <= end; pageNum++) {
      if (shouldStop?.()) return;
      try {
        const page = await pdfDoc.getPage(pageNum);
        const content = await page.getTextContent();
        const text = content.items
          .map((item) => ('str' in item ? item.str : ''))
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim();
        batch.push({
          docId,
          page: pageNum,
          text,
          updatedAt: Date.now(),
        });
      } catch {
        batch.push({ docId, page: pageNum, text: '', updatedAt: Date.now() });
      }
    }

    await onBatch(batch, end);
    // Yield control back to the main thread for silky UI responsiveness
    await new Promise((resolve) => setTimeout(resolve, 16));
  }
}

function wrapTextLines(text: string, maxChars: number): string[] {
  const words = text.replace(/\s+/g, ' ').trim().split(' ');
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    if ((line + ' ' + word).trim().length <= maxChars) {
      line = (line + ' ' + word).trim();
    } else {
      if (line) lines.push(line);
      line = word.slice(0, maxChars);
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * Extracts selected page range (e.g. "10-20") using pdf-lib, burns all highlights,
 * ink strokes, and note pins directly onto the PDF pages, and optionally appends
 * a structured notes summary sheet for clean printing or sharing.
 */
export async function exportAnnotatedPdfRange(params: {
  sourceBlob: Blob;
  docTitle: string;
  annotations: AnnotationRecord[];
  options: ExportOptions;
}): Promise<{ blob: Blob; exportedPages: number; summaryPages: number; fileName: string }> {
  const { sourceBlob, docTitle, annotations, options } = params;
  const srcBytes = await sourceBlob.arrayBuffer();
  const srcDoc = await PDFDocument.load(srcBytes, { ignoreEncryption: true });
  const parsed = parsePageRange(options.rangeInput, srcDoc.getPageCount());
  if (parsed.error || parsed.pages.length === 0) {
    throw new Error(parsed.error || 'No valid pages selected.');
  }

  const outDoc = await PDFDocument.create();
  const fontRegular = await outDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await outDoc.embedFont(StandardFonts.HelveticaBold);
  const indices = parsed.pages.map((p) => p - 1);
  const copiedPages = await outDoc.copyPages(srcDoc, indices);

  const activeAnns = annotations.filter((a) => !a.deleted);
  const notesForSummary: Array<{ page: number; label: string; ann: AnnotationRecord }> = [];

  copiedPages.forEach((page, i) => {
    outDoc.addPage(page);
    const pageNum = parsed.pages[i];
    const { width: pW, height: pH } = page.getSize();
    const pageAnns = activeAnns.filter((a) => a.page === pageNum);
    let noteCounter = 1;

    for (const ann of pageAnns) {
      const colorDef = ANNOTATION_COLORS[ann.color] || ANNOTATION_COLORS.amber;
      const c = rgb(colorDef.rgb[0], colorDef.rgb[1], colorDef.rgb[2]);

      if (ann.type === 'highlight' && options.includeHighlights) {
        const x = (ann.x ?? 0) * pW;
        const w = (ann.width ?? 0) * pW;
        const h = (ann.height ?? 0) * pH;
        const y = pH - (ann.y ?? 0) * pH - h;
        page.drawRectangle({
          x,
          y,
          width: w,
          height: h,
          color: c,
          opacity: Math.min(0.45, Math.max(0.18, ann.opacity || 0.34)),
          borderColor: c,
          borderOpacity: 0.55,
          borderWidth: 0.75,
        });
        if (ann.content || ann.title) {
          notesForSummary.push({ page: pageNum, label: `H`, ann });
        }
      }

      if (ann.type === 'ink' && options.includeInk && ann.points && ann.points.length > 1) {
        const strokeW = Math.max(1.2, (ann.strokeWidth ?? 0.008) * pW);
        for (let j = 0; j < ann.points.length - 1; j++) {
          const p1 = ann.points[j];
          const p2 = ann.points[j + 1];
          page.drawLine({
            start: { x: p1.x * pW, y: pH - p1.y * pH },
            end: { x: p2.x * pW, y: pH - p2.y * pH },
            thickness: strokeW,
            color: c,
            opacity: Math.min(0.85, Math.max(0.3, ann.opacity || 0.55)),
            lineCap: LineCapStyle.Round,
          });
        }
      }

      if (ann.type === 'note' && options.includeNotes) {
        const label = String(noteCounter++);
        const nx = (ann.x ?? 0.1) * pW;
        const ny = pH - (ann.y ?? 0.1) * pH;
        page.drawCircle({
          x: nx,
          y: ny,
          size: 9,
          color: c,
          opacity: 0.95,
          borderColor: rgb(0.11, 0.11, 0.09),
          borderWidth: 0.8,
        });
        page.drawText(label, {
          x: nx - (label.length > 1 ? 4.5 : 2.5),
          y: ny - 3,
          size: 7.5,
          font: fontBold,
          color: ann.color === 'ink' ? rgb(1, 1, 1) : rgb(0.11, 0.11, 0.09),
        });
        notesForSummary.push({ page: pageNum, label, ann });
      }
    }
  });

  // Optional structured Notes & Highlights Summary sheet appended at the end
  let summaryPages = 0;
  if (options.includeNotesSummaryPage && notesForSummary.length > 0) {
    const pageW = 612;
    const pageH = 792;
    let sPage = outDoc.addPage([pageW, pageH]);
    summaryPages = 1;
    let cursorY = pageH - 54;

    const drawHeader = () => {
      sPage.drawText(`Notes & Annotations — ${docTitle}`.slice(0, 72), {
        x: 48,
        y: cursorY,
        size: 15,
        font: fontBold,
        color: rgb(0.11, 0.11, 0.09),
      });
      cursorY -= 18;
      sPage.drawText(`Selected pages: ${parsed.summary} · ${notesForSummary.length} annotated item${notesForSummary.length === 1 ? '' : 's'}`, {
        x: 48,
        y: cursorY,
        size: 9.5,
        font: fontRegular,
        color: rgb(0.38, 0.37, 0.35),
      });
      cursorY -= 14;
      sPage.drawLine({
        start: { x: 48, y: cursorY },
        end: { x: pageW - 48, y: cursorY },
        thickness: 0.75,
        color: rgb(0.85, 0.84, 0.8),
      });
      cursorY -= 22;
    };

    drawHeader();

    for (const item of notesForSummary) {
      const titleLine = `[p.${item.page} · ${item.label}] ${item.ann.title || (item.ann.type === 'note' ? 'Pinned Note' : 'Highlight')}`;
      const bodyLines = item.ann.content ? wrapTextLines(item.ann.content, 82) : [];
      const neededHeight = 20 + bodyLines.length * 13 + 12;

      if (cursorY - neededHeight < 52) {
        sPage = outDoc.addPage([pageW, pageH]);
        summaryPages++;
        cursorY = pageH - 54;
        drawHeader();
      }

      const colorDef = ANNOTATION_COLORS[item.ann.color] || ANNOTATION_COLORS.amber;
      sPage.drawCircle({
        x: 54,
        y: cursorY + 3,
        size: 4,
        color: rgb(colorDef.rgb[0], colorDef.rgb[1], colorDef.rgb[2]),
      });
      sPage.drawText(titleLine.slice(0, 82), {
        x: 66,
        y: cursorY,
        size: 10.5,
        font: fontBold,
        color: rgb(0.11, 0.11, 0.09),
      });
      cursorY -= 14;

      for (const bLine of bodyLines) {
        sPage.drawText(bLine, {
          x: 66,
          y: cursorY,
          size: 9.5,
          font: fontRegular,
          color: rgb(0.28, 0.27, 0.25),
        });
        cursorY -= 13;
      }
      cursorY -= 10;
    }
  }

  outDoc.setTitle(`${docTitle} (${parsed.summary})`);
  outDoc.setProducer('FolioSync Offline PDF Studio');

  const outBytes = await outDoc.save();
  const safeBase = docTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'document';
  const rangeSlug = parsed.pages.length === 1 ? `p${parsed.pages[0]}` : `p${parsed.pages[0]}-p${parsed.pages[parsed.pages.length - 1]}`;
  const fileName = `${safeBase}-${rangeSlug}-annotated.pdf`;

  const buffer = new Uint8Array(outBytes).buffer;
  return {
    blob: new Blob([buffer], { type: 'application/pdf' }),
    exportedPages: copiedPages.length,
    summaryPages,
    fileName,
  };
}
