import { useEffect, useRef, useState } from 'react';
import type * as pdfjsLib from 'pdfjs-dist';
import type { AnnotationColor, AnnotationRecord, ToolMode } from '../types';
import { renderPdfPage } from '../services/pdfEngine';
import { READER_FILTER_PRESETS, type ReaderFilterMode } from '../utils/readerComfort';
import { AnnotationLayer } from './AnnotationLayer';

interface PdfPageCanvasProps {
  pdfDoc: pdfjsLib.PDFDocumentProxy;
  docId: string;
  pageNumber: number;
  baseWidth: number;
  baseHeight: number;
  scale: number;
  annotations: AnnotationRecord[];
  toolMode: ToolMode;
  activeColor: AnnotationColor;
  selectedAnnotationId: string | null;
  onAddAnnotation: (ann: AnnotationRecord) => void;
  onDeleteAnnotation: (id: string) => void;
  onSelectAnnotation: (ann: AnnotationRecord) => void;
  onVisible?: (pageNumber: number) => void;
  forceRender?: boolean;
  filterMode?: ReaderFilterMode;
}

/**
 * Virtualized single PDF page container.
 * Uses IntersectionObserver so 500+ page / 400MB PDFs only allocate canvas memory
 * for pages near the user's viewport, keeping Android phones smooth and cool.
 */
export function PdfPageCanvas({
  pdfDoc,
  docId,
  pageNumber,
  baseWidth,
  baseHeight,
  scale,
  annotations,
  toolMode,
  activeColor,
  selectedAnnotationId,
  onAddAnnotation,
  onDeleteAnnotation,
  onSelectAnnotation,
  onVisible,
  forceRender = false,
  filterMode = 'normal',
}: PdfPageCanvasProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [inView, setInView] = useState(forceRender || pageNumber <= 2);
  const [rendered, setRendered] = useState(false);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);
  const [renderedSize, setRenderedSize] = useState<{
    pageNumber: number;
    scale: number;
    width: number;
    height: number;
  } | null>(null);

  const estWidth = Math.max(120, Math.floor(baseWidth * scale));
  const estHeight = Math.max(160, Math.floor(baseHeight * scale));
  const activeWidth =
    renderedSize && renderedSize.pageNumber === pageNumber && renderedSize.scale === scale
      ? renderedSize.width
      : estWidth;
  const activeHeight =
    renderedSize && renderedSize.pageNumber === pageNumber && renderedSize.scale === scale
      ? renderedSize.height
      : estHeight;

  useEffect(() => {
    if (forceRender) {
      setInView(true);
      return;
    }
    const el = wrapperRef.current;
    if (!el) return;

    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          setInView(entry.isIntersecting);
          if (entry.isIntersecting && entry.intersectionRatio > 0.25) {
            onVisible?.(pageNumber);
          }
        }
      },
      { rootMargin: '700px 0px 700px 0px', threshold: [0, 0.25, 0.6] }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [pageNumber, onVisible, forceRender]);

  useEffect(() => {
    if ((!inView && !forceRender) || !canvasRef.current) {
      // Release bitmap backing memory when scrolled far away on heavy PDFs
      if (!inView && !forceRender && canvasRef.current) {
        canvasRef.current.width = 0;
        canvasRef.current.height = 0;
        setRendered(false);
      }
      return;
    }

    setRendered(false);
    setRenderError(null);
    const { promise, cancel } = renderPdfPage({
      pdfDoc,
      pageNumber,
      canvas: canvasRef.current,
      scale,
      maxDpr: 2,
    });
    let active = true;
    promise
      .then((size) => {
        if (!active) return;
        setRenderedSize({
          pageNumber,
          scale,
          width: Math.max(120, Math.floor(size.width)),
          height: Math.max(160, Math.floor(size.height)),
        });
        setRendered(true);
      })
      .catch((err) => {
        if (!active) return;
        const name = (err as { name?: string })?.name || '';
        const msg = err instanceof Error ? err.message : '';
        if (name === 'RenderingCancelledException' || msg === 'Cancelled') {
          return;
        }
        setRenderError(msg || 'Could not render this scanned page.');
      });

    return () => {
      active = false;
      cancel();
    };
  }, [inView, forceRender, pdfDoc, pageNumber, scale, retryToken]);

  const filterPreset = READER_FILTER_PRESETS[filterMode] || READER_FILTER_PRESETS.normal;

  return (
    <div
      ref={wrapperRef}
      data-page-number={pageNumber}
      data-filter-mode={filterMode}
      className={`relative mx-auto ${filterPreset.paperBgClass} shadow-[0_1px_4px_rgba(28,27,24,0.08)] border border-[#E5E3DC] dark:border-[#2E2C28] rounded-[3px] overflow-hidden`}
      style={{ width: activeWidth, height: activeHeight }}
    >
      <canvas
        ref={canvasRef}
        data-testid={`pdf-canvas-p${pageNumber}`}
        className="block w-full h-full bg-white"
        style={filterPreset.cssFilter !== 'none' ? { filter: filterPreset.cssFilter } : undefined}
      />
      {!rendered && !renderError && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#FAF9F6] text-xs font-mono-tabular text-[#62605A]">
          Page {pageNumber}
        </div>
      )}
      {renderError && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#FAF9F6] px-6 text-center text-xs text-[#62605A]">
          <p className="font-medium text-[#1C1B18]">Page {pageNumber} failed to render</p>
          <p className="max-w-xs break-words">{renderError}</p>
          <button
            type="button"
            onClick={() => setRetryToken((t) => t + 1)}
            className="mt-1 rounded-lg border border-[#E5E3DC] bg-white px-3 py-1.5 text-xs font-medium text-[#1C1B18] hover:border-[#1B5E63]"
          >
            Retry page
          </button>
        </div>
      )}
      <AnnotationLayer
        docId={docId}
        pageNumber={pageNumber}
        width={activeWidth}
        height={activeHeight}
        annotations={annotations}
        toolMode={toolMode}
        activeColor={activeColor}
        selectedAnnotationId={selectedAnnotationId}
        onAddAnnotation={onAddAnnotation}
        onDeleteAnnotation={onDeleteAnnotation}
        onSelectAnnotation={onSelectAnnotation}
      />
    </div>
  );
}
