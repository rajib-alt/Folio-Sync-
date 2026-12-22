import { useEffect, useMemo, useRef, useState } from 'react';
import type * as pdfjsLib from 'pdfjs-dist';
import { Bookmark, ChevronLeft, ChevronRight, X } from 'lucide-react';
import type { AnnotationRecord, BookmarkEntry } from '../types';
import { isPageBookmarked } from '../utils/bookmarks';
import { getThumbnailWindow } from '../utils/readerComfort';

interface ThumbnailStripProps {
  pdfDoc: pdfjsLib.PDFDocumentProxy;
  docId: string;
  currentPage: number;
  totalPages: number;
  bookmarks?: BookmarkEntry[];
  annotations: AnnotationRecord[];
  filterCss: string;
  onJumpToPage: (page: number) => void;
  onClose: () => void;
}

const THUMB_HEIGHT = 86;

/**
 * Memory-safe collapsible thumbnail strip for quick jumping across 265+ page scanned PDFs.
 * Renders only a centered window of small JPEG thumbnails sequentially and caches them in memory.
 */
export function ThumbnailStrip({
  pdfDoc,
  docId,
  currentPage,
  totalPages,
  bookmarks,
  annotations,
  filterCss,
  onJumpToPage,
  onClose,
}: ThumbnailStripProps) {
  const [windowAnchor, setWindowAnchor] = useState(currentPage);
  const [thumbs, setThumbs] = useState<Map<number, string>>(() => new Map());
  const cacheRef = useRef<Map<string, string>>(new Map());
  const activeThumbRef = useRef<HTMLButtonElement>(null);

  // Follow current page when user turns outside the visible window
  useEffect(() => {
    setWindowAnchor((prev) => (Math.abs(currentPage - prev) > 6 ? currentPage : prev));
  }, [currentPage]);

  // Reset cache when opening a different document
  useEffect(() => {
    cacheRef.current.clear();
    setThumbs(new Map());
    setWindowAnchor(currentPage);
  }, [docId, pdfDoc]); // eslint-disable-line react-hooks/exhaustive-deps

  const visiblePages = useMemo(
    () => getThumbnailWindow(windowAnchor, totalPages, 15),
    [windowAnchor, totalPages]
  );

  const annotatedPages = useMemo(() => {
    const set = new Set<number>();
    for (const ann of annotations) {
      if (!ann.deleted && ann.docId === docId) set.add(ann.page);
    }
    return set;
  }, [annotations, docId]);

  // Render visible thumbnails sequentially so Android RAM stays cool
  useEffect(() => {
    let cancelled = false;

    async function renderQueue() {
      for (const pageNum of visiblePages) {
        if (cancelled) return;
        const cacheKey = `${docId}::${pageNum}`;
        const cached = cacheRef.current.get(cacheKey);
        if (cached) {
          setThumbs((prev) => {
            if (prev.get(pageNum) === cached) return prev;
            const next = new Map(prev);
            next.set(pageNum, cached);
            return next;
          });
          continue;
        }

        try {
          const page = await pdfDoc.getPage(pageNum);
          if (cancelled) return;
          const baseVp = page.getViewport({ scale: 1 });
          const targetScale = Math.max(0.08, Math.min(0.32, THUMB_HEIGHT / Math.max(1, baseVp.height)));
          const vp = page.getViewport({ scale: targetScale });
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.floor(vp.width));
          canvas.height = Math.max(1, Math.floor(vp.height));
          const ctx = canvas.getContext('2d', { alpha: false });
          if (!ctx) continue;
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);

          await page.render({
            canvasContext: ctx,
            canvas: null,
            viewport: vp,
            background: '#ffffff',
          }).promise;

          if (cancelled) {
            canvas.width = 0;
            canvas.height = 0;
            return;
          }

          const url = canvas.toDataURL('image/jpeg', 0.65);
          canvas.width = 0;
          canvas.height = 0;
          cacheRef.current.set(cacheKey, url);
          setThumbs((prev) => {
            const next = new Map(prev);
            next.set(pageNum, url);
            return next;
          });
        } catch {
          // Skip unrenderable thumbnail gracefully
        }
      }
    }

    renderQueue();
    return () => {
      cancelled = true;
    };
  }, [pdfDoc, docId, visiblePages]);

  useEffect(() => {
    activeThumbRef.current?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  }, [currentPage]);

  const firstVisible = visiblePages[0] ?? 1;
  const lastVisible = visiblePages[visiblePages.length - 1] ?? totalPages;

  return (
    <div
      data-testid="thumbnail-strip"
      role="region"
      aria-label="Page thumbnails"
      className="no-print shrink-0 border-t border-[#E5E3DC] dark:border-[#2E2C28] bg-white/95 dark:bg-[#1D1C1A]/95 backdrop-blur-sm z-20 px-2 sm:px-4 py-2.5 mb-14 sm:mb-0"
    >
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-2 text-[11px] font-mono-tabular text-[#62605A] dark:text-[#9A968C]">
          <span>
            Pages {firstVisible}–{lastVisible} of {totalPages}
          </span>
          {totalPages > visiblePages.length && (
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                disabled={firstVisible <= 1}
                onClick={() => setWindowAnchor(Math.max(1, windowAnchor - 12))}
                aria-label="Previous thumbnails"
                className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-35"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={lastVisible >= totalPages}
                onClick={() => setWindowAnchor(Math.min(totalPages, windowAnchor + 12))}
                aria-label="Next thumbnails"
                className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-35"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close page thumbnails"
          className="p-1 rounded text-[#62605A] dark:text-[#9A968C] hover:text-[#1C1B18] dark:hover:text-[#ECEAE4]"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex items-center gap-2.5 overflow-x-auto studio-scroll pb-1">
        {visiblePages.map((pageNum) => {
          const active = pageNum === currentPage;
          const imgUrl = thumbs.get(pageNum);
          const bookmarked = isPageBookmarked(bookmarks, pageNum);
          const hasNotes = annotatedPages.has(pageNum);
          return (
            <button
              key={pageNum}
              ref={active ? activeThumbRef : undefined}
              type="button"
              onClick={() => onJumpToPage(pageNum)}
              aria-current={active ? 'page' : undefined}
              aria-label={`Jump to page ${pageNum}`}
              className="group flex flex-col items-center gap-1 shrink-0"
            >
              <div
                className={`relative h-[86px] w-[64px] rounded-[3px] overflow-hidden border transition-all bg-white ${
                  active
                    ? 'border-[#1B5E63] dark:border-[#5EB5BC] ring-2 ring-[#1B5E63]/35 dark:ring-[#5EB5BC]/35'
                    : 'border-[#E5E3DC] dark:border-[#3A3833] group-hover:border-[#1B5E63]/60'
                }`}
              >
                {imgUrl ? (
                  <img
                    src={imgUrl}
                    alt={`Page ${pageNum} thumbnail`}
                    className="w-full h-full object-contain bg-white"
                    style={filterCss !== 'none' ? { filter: filterCss } : undefined}
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-[#FAF9F6] dark:bg-[#242320] text-[10px] font-mono-tabular text-[#8E8B84]">
                    {pageNum}
                  </div>
                )}
                {bookmarked && (
                  <span className="absolute top-1 right-1 text-[#1B5E63] dark:text-[#5EB5BC] bg-white/90 rounded-full p-0.5 shadow-sm">
                    <Bookmark className="w-2.5 h-2.5" fill="currentColor" />
                  </span>
                )}
                {hasNotes && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-1 right-1 w-2 h-2 rounded-full bg-[#F2C94C] border border-[#1C1B18]/40"
                  />
                )}
              </div>
              <span
                className={`text-[10px] font-mono-tabular leading-none ${
                  active
                    ? 'font-semibold text-[#1B5E63] dark:text-[#5EB5BC]'
                    : 'text-[#62605A] dark:text-[#9A968C]'
                }`}
              >
                {pageNum}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
