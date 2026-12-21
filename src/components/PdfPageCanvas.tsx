import { useEffect, useRef, useState } from 'react';
import type * as pdfjsLib from 'pdfjs-dist';
import type { AnnotationColor, AnnotationRecord, ToolMode } from '../types';
import { renderPdfPage } from '../services/pdfEngine';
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
}: PdfPageCanvasProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [inView, setInView] = useState(forceRender || pageNumber <= 2);
  const [rendered, setRendered] = useState(false);

  const estWidth = Math.max(120, Math.floor(baseWidth * scale));
  const estHeight = Math.max(160, Math.floor(baseHeight * scale));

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

    const { promise, cancel } = renderPdfPage({
      pdfDoc,
      pageNumber,
      canvas: canvasRef.current,
      scale,
      maxDpr: 2,
    });
    let active = true;
    promise
      .then(() => {
        if (active) setRendered(true);
      })
      .catch(() => {
        // Ignore cancelled renders during rapid zoom/scroll
      });

    return () => {
      active = false;
      cancel();
    };
  }, [inView, pdfDoc, pageNumber, scale]);

  return (
    <div
      ref={wrapperRef}
      data-page-number={pageNumber}
      className="relative mx-auto bg-white shadow-[0_1px_4px_rgba(28,27,24,0.08)] border border-[#E5E3DC] dark:border-[#2E2C28] rounded-[3px] overflow-hidden"
      style={{ width: estWidth, height: estHeight }}
    >
      <canvas
        ref={canvasRef}
        data-testid={`pdf-canvas-p${pageNumber}`}
        className="block w-full h-full"
      />
      {!rendered && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#FAF9F6] text-xs font-mono-tabular text-[#62605A]">
          Page {pageNumber}
        </div>
      )}
      <AnnotationLayer
        docId={docId}
        pageNumber={pageNumber}
        width={estWidth}
        height={estHeight}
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
