import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Copy,
  Download,
  Eraser,
  Eye,
  EyeOff,
  Highlighter,
  LayoutGrid,
  Loader2,
  MousePointer2,
  MoveHorizontal,
  PanelRight,
  PenLine,
  Printer,
  ScanText,
  Search,
  StickyNote,
  Trash2,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  AnnotationColor,
  AnnotationRecord,
  OcrLanguage,
  PageTextEntry,
  PdfDocumentMeta,
  ToolMode,
} from '../types';
import { ANNOTATION_COLORS } from '../types';
import {
  extractPageTextsIncremental,
  openPdfFromBlob,
  type OpenedPdfHandle,
} from '../services/pdfEngine';
import { disposeOcrWorker, runPageOcr, type OcrProgress } from '../services/ocr';
import { isPageBookmarked, sortBookmarks } from '../utils/bookmarks';
import { formatBytes, formatRelativeTime, generateId } from '../utils/format';
import {
  READER_FILTER_ORDER,
  READER_FILTER_PRESETS,
  computeDoubleTapScale,
  computePinchZoomScale,
  computeReadingProgress,
  getReaderFilterCss,
  isValidReaderFilter,
  type ReaderFilterMode,
} from '../utils/readerComfort';
import {
  resolveReaderArrowAction,
  type ArrowPressState,
} from '../utils/readerKeyboard';
import { inferDocSubject } from '../utils/libraryOrg';
import {
  hideAnswerTab,
  loadAnswerTabState,
  revealAnswerTab,
  saveAnswerTabState,
  updateAnswerPage,
  type AnswerTabState,
} from '../utils/mathAnswerState';
import {
  MAX_ZOOM,
  MIN_ZOOM,
  computeFitToWidthScale,
  parseZoomInput,
  stepZoom,
} from '../utils/zoom';
import { PdfPageCanvas } from './PdfPageCanvas';
import { ThumbnailStrip } from './ThumbnailStrip';

interface ReaderViewProps {
  doc: PdfDocumentMeta;
  blob: Blob | null;
  annotations: AnnotationRecord[];
  pageTexts: PageTextEntry[];
  initialPage?: number;
  initialAnnotationId?: string | null;
  onBack: () => void;
  onPageChange: (page: number) => void;
  onSaveAnnotation: (ann: AnnotationRecord) => void;
  onDeleteAnnotation: (id: string) => void;
  onUndoLastDelete: () => void;
  canUndo: boolean;
  onPageTextsBatch: (docId: string, entries: PageTextEntry[], lastPage: number) => void;
  onOpenSearch: () => void;
  onOpenPrint: () => void;
  onDownloadRemotePdf: () => void;
  onToggleBookmark: (docId: string, page: number) => void;
  onUpdateBookmarkLabel: (docId: string, page: number, label: string) => void;
  onRemoveBookmark: (docId: string, page: number) => void;
  syncedResumePage?: number | null;
  onDismissSyncedResume?: () => void;
}

const TOOL_ITEMS: Array<{ id: ToolMode; label: string; icon: typeof MousePointer2 }> = [
  { id: 'select', label: 'Pan', icon: MousePointer2 },
  { id: 'highlight', label: 'Highlight', icon: Highlighter },
  { id: 'ink', label: 'Ink', icon: PenLine },
  { id: 'note', label: 'Note', icon: StickyNote },
  { id: 'eraser', label: 'Erase', icon: Eraser },
];

const COLOR_KEYS: AnnotationColor[] = ['amber', 'sage', 'sky', 'coral', 'ink'];

export function ReaderView({
  doc,
  blob,
  annotations,
  pageTexts,
  initialPage,
  initialAnnotationId,
  onBack,
  onPageChange,
  onSaveAnnotation,
  onDeleteAnnotation,
  onUndoLastDelete,
  canUndo,
  onPageTextsBatch,
  onOpenSearch,
  onOpenPrint,
  onDownloadRemotePdf,
  onToggleBookmark,
  onUpdateBookmarkLabel,
  onRemoveBookmark,
  syncedResumePage,
  onDismissSyncedResume,
}: ReaderViewProps) {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const answerScrollRef = useRef<HTMLDivElement>(null);
  const activePaneRef = useRef<'questions' | 'answers'>('questions');
  const ocrAbortRef = useRef<AbortController | null>(null);
  const [pdfHandle, setPdfHandle] = useState<OpenedPdfHandle | null>(null);
  const [baseSize, setBaseSize] = useState<{ w: number; h: number }>({ w: 595, h: 842 });
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(Boolean(blob));
  const [currentPage, setCurrentPage] = useState<number>(initialPage || doc.lastPage || 1);
  const [pageInput, setPageInput] = useState<string>(String(initialPage || doc.lastPage || 1));
  const [scale, setScale] = useState<number>(() =>
    typeof window !== 'undefined' && window.innerWidth < 640 ? 0.62 : 1.05
  );
  const [fitToWidth, setFitToWidth] = useState<boolean>(false);
  const [zoomInput, setZoomInput] = useState<string>(() =>
    `${Math.round((typeof window !== 'undefined' && window.innerWidth < 640 ? 0.62 : 1.05) * 100)}%`
  );
  const [toolMode, setToolMode] = useState<ToolMode>('select');
  const [activeColor, setActiveColor] = useState<AnnotationColor>('amber');
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [sidebarTab, setSidebarTab] = useState<'notes' | 'bookmarks'>('notes');
  const [selectedAnnId, setSelectedAnnId] = useState<string | null>(initialAnnotationId || null);
  const [indexingPage, setIndexingPage] = useState<number>(doc.indexedPages || 0);
  const [showMobileColors, setShowMobileColors] = useState(false);

  // Page-turn layout & transition animation preferences
  const [viewMode, setViewMode] = useState<'page' | 'scroll'>(() => {
    try {
      const saved = localStorage.getItem('foliosync.readerLayout.v1');
      if (saved === 'scroll' || saved === 'page') return saved;
    } catch {
      // ignore
    }
    return 'page';
  });
  const [transitionStyle, setTransitionStyle] = useState<'slide' | 'fade'>(() => {
    try {
      const saved = localStorage.getItem('foliosync.readerTransition.v1');
      if (saved === 'fade' || saved === 'slide') return saved;
    } catch {
      // ignore
    }
    return 'slide';
  });
  const [turnDirection, setTurnDirection] = useState<'next' | 'prev'>('next');
  const [turnNonce, setTurnNonce] = useState(0);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const lastArrowPressRef = useRef<ArrowPressState>({ key: null, at: 0 });
  const pinchRef = useRef<{ startDist: number; startScale: number; currentScale: number } | null>(null);
  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(null);
  const [pinchPreviewRatio, setPinchPreviewRatio] = useState<number>(1);

  // Scanned PDF comfort filters (persisted locally) & thumbnail strip
  const [filterMode, setFilterMode] = useState<ReaderFilterMode>(() => {
    try {
      const saved = localStorage.getItem('foliosync.readerFilter.v1');
      if (isValidReaderFilter(saved)) return saved;
    } catch {
      // ignore
    }
    return 'normal';
  });
  const [filterMenuOpen, setFilterMenuOpen] = useState(false);
  const [thumbnailsOpen, setThumbnailsOpen] = useState(false);
  const [resumeBannerDismissed, setResumeBannerDismissed] = useState(false);

  // Math / dual-page Question & Answer tabs (Answer page persists per book across hide/reveal & reload)
  const isMathBook = useMemo(() => inferDocSubject(doc) === 'math', [doc]);
  const [answerState, setAnswerState] = useState<AnswerTabState>(() =>
    loadAnswerTabState(doc.id, doc.pageCount || 1)
  );
  const [answerPageInput, setAnswerPageInput] = useState<string>(() =>
    String(loadAnswerTabState(doc.id, doc.pageCount || 1).answerPage)
  );
  const [answerScale, setAnswerScale] = useState<number>(() =>
    typeof window !== 'undefined' && window.innerWidth < 640 ? 0.62 : 0.88
  );
  const [mobileQaTab, setMobileQaTab] = useState<'questions' | 'answers'>('questions');
  const noopAnnotation = useCallback(() => {}, []);

  // OCR panel state
  const [ocrOpen, setOcrOpen] = useState(false);
  const [ocrLang, setOcrLang] = useState<OcrLanguage>('eng+ben');
  const [ocrEnhanceScan, setOcrEnhanceScan] = useState(true);
  const [ocrRunning, setOcrRunning] = useState(false);
  const [ocrProgress, setOcrProgress] = useState<OcrProgress | null>(null);
  const [ocrResultText, setOcrResultText] = useState('');
  const [ocrConfidence, setOcrConfidence] = useState<number | null>(null);
  const [ocrElapsedMs, setOcrElapsedMs] = useState<number | null>(null);
  const [ocrError, setOcrError] = useState<string | null>(null);
  const [ocrCopied, setOcrCopied] = useState(false);
  const [autoOcrWhileReading, setAutoOcrWhileReading] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('foliosync.autoOcr.v1');
      if (saved === '0') return false;
    } catch {
      // ignore
    }
    return true;
  });
  const [quietOcrPage, setQuietOcrPage] = useState<number | null>(null);
  const autoOcrAbortRef = useRef<AbortController | null>(null);
  const autoOcrAttemptedRef = useRef<Set<string>>(new Set());

  const sortedBookmarks = useMemo(() => sortBookmarks(doc.bookmarks || []), [doc.bookmarks]);
  const currentBookmarked = useMemo(
    () => isPageBookmarked(doc.bookmarks, currentPage),
    [doc.bookmarks, currentPage]
  );

  const activeAnnotations = useMemo(
    () =>
      annotations
        .filter((a) => !a.deleted && a.docId === doc.id)
        .sort((a, b) => (a.page !== b.page ? a.page - b.page : a.createdAt - b.createdAt)),
    [annotations, doc.id]
  );

  const selectedAnn = useMemo(
    () => activeAnnotations.find((a) => a.id === selectedAnnId) || null,
    [activeAnnotations, selectedAnnId]
  );

  // Cleanup active OCR worker when closing reader
  useEffect(() => {
    return () => {
      ocrAbortRef.current?.abort();
      autoOcrAbortRef.current?.abort();
      disposeOcrWorker().catch(() => {});
    };
  }, []);

  // Load persisted Answer tab page whenever switching books
  useEffect(() => {
    const loaded = loadAnswerTabState(doc.id, doc.pageCount || 1);
    setAnswerState(loaded);
    setAnswerPageInput(String(loaded.answerPage));
    setMobileQaTab('questions');
    activePaneRef.current = 'questions';
  }, [doc.id, doc.pageCount]);

  // Clamp saved Answer page once actual PDF pageCount is known without losing valid page
  useEffect(() => {
    if (!pdfHandle) return;
    setAnswerState((prev) => {
      const clamped = Math.max(1, Math.min(pdfHandle.pageCount, prev.answerPage));
      if (clamped === prev.answerPage) return prev;
      const next = { ...prev, answerPage: clamped };
      saveAnswerTabState(doc.id, next);
      setAnswerPageInput(String(clamped));
      return next;
    });
  }, [pdfHandle, doc.id]);

  // Auto-fit Answer pane width on narrow or split-pane screens
  useEffect(() => {
    if (!answerState.answerVisible || !pdfHandle) return;
    const el = answerScrollRef.current;
    if (!el) return;
    const fitAnswer = () => {
      const horizPad = window.innerWidth < 640 ? 24 : 40;
      const availW = el.clientWidth - horizPad;
      if (availW <= 120) return;
      const fitted = computeFitToWidthScale({
        containerWidth: el.clientWidth,
        pageWidth: baseSize.w,
        horizontalPadding: horizPad,
      });
      setAnswerScale((prev) => (prev * baseSize.w > availW + 8 || Math.abs(prev - 0.88) < 0.01 ? fitted : prev));
    };
    fitAnswer();
    const ro = new ResizeObserver(fitAnswer);
    ro.observe(el);
    return () => ro.disconnect();
  }, [answerState.answerVisible, pdfHandle, baseSize.w, mobileQaTab]);

  useEffect(() => {
    try {
      localStorage.setItem('foliosync.autoOcr.v1', autoOcrWhileReading ? '1' : '0');
    } catch {
      // ignore
    }
  }, [autoOcrWhileReading]);

  // Persist reader view mode, transition & filter preference
  useEffect(() => {
    try {
      localStorage.setItem('foliosync.readerLayout.v1', viewMode);
    } catch {
      // ignore
    }
  }, [viewMode]);

  useEffect(() => {
    try {
      localStorage.setItem('foliosync.readerTransition.v1', transitionStyle);
    } catch {
      // ignore
    }
  }, [transitionStyle]);

  useEffect(() => {
    try {
      localStorage.setItem('foliosync.readerFilter.v1', filterMode);
    } catch {
      // ignore
    }
  }, [filterMode]);

  // Sync editable zoom input display whenever scale changes
  useEffect(() => {
    setZoomInput(`${Math.round(scale * 100)}%`);
  }, [scale]);

  const calculateFitWidthScale = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el || baseSize.w <= 0) return scale;
    const horizPad = window.innerWidth < 640 ? 24 : 64;
    return computeFitToWidthScale({
      containerWidth: el.clientWidth,
      pageWidth: baseSize.w,
      horizontalPadding: horizPad,
    });
  }, [baseSize.w, scale]);

  const handleZoomOut = useCallback(() => {
    setFitToWidth(false);
    setScale((s) => stepZoom(s, 'out'));
  }, []);

  const handleZoomIn = useCallback(() => {
    setFitToWidth(false);
    setScale((s) => stepZoom(s, 'in'));
  }, []);

  const handleFitToWidth = useCallback(() => {
    setFitToWidth(true);
    const fitted = calculateFitWidthScale();
    setScale(fitted);
    setZoomInput(`${Math.round(fitted * 100)}%`);
  }, [calculateFitWidthScale]);

  const commitZoomInput = useCallback(() => {
    const parsed = parseZoomInput(zoomInput);
    if (parsed !== null) {
      setFitToWidth(false);
      setScale(parsed);
      setZoomInput(`${Math.round(parsed * 100)}%`);
    } else {
      setZoomInput(`${Math.round(scale * 100)}%`);
    }
  }, [zoomInput, scale]);

  // Keyboard shortcuts: B bookmark; Arrows pan (double-press ←/→ turns page when zoomed in horizontally); PageUp/Down turn pages; Ctrl/Cmd + +/-/0 zoom
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
        return;
      }
      if ((e.metaKey || e.ctrlKey) && !e.altKey) {
        if (e.key === '=' || e.key === '+') {
          e.preventDefault();
          handleZoomIn();
          return;
        }
        if (e.key === '-' || e.key === '_') {
          e.preventDefault();
          handleZoomOut();
          return;
        }
        if (e.key === '0') {
          e.preventDefault();
          handleFitToWidth();
          return;
        }
        return;
      }
      if (e.altKey) return;
      if (e.key.toLowerCase() === 'b') {
        e.preventDefault();
        onToggleBookmark(doc.id, currentPage);
        return;
      }

      if (
        e.key === 'ArrowLeft' ||
        e.key === 'ArrowRight' ||
        e.key === 'ArrowUp' ||
        e.key === 'ArrowDown' ||
        e.key === 'PageUp' ||
        e.key === 'PageDown'
      ) {
        const targetingAnswers =
          answerState.answerVisible &&
          (activePaneRef.current === 'answers' ||
            (typeof window !== 'undefined' && window.innerWidth < 1024 && mobileQaTab === 'answers'));
        const el = targetingAnswers ? answerScrollRef.current : scrollContainerRef.current;
        const canScrollX = el ? el.scrollWidth > el.clientWidth + 2 : false;
        const canScrollY = el ? el.scrollHeight > el.clientHeight + 2 : false;

        const decision = resolveReaderArrowAction({
          key: e.key,
          viewMode: targetingAnswers ? 'page' : viewMode,
          repeat: e.repeat,
          shiftKey: e.shiftKey,
          now: Date.now(),
          canScrollX,
          canScrollY,
          lastArrowPress: lastArrowPressRef.current,
        });
        lastArrowPressRef.current = decision.nextLastArrowPress;

        if (decision.action === 'scroll' && el) {
          e.preventDefault();
          el.scrollBy({ left: decision.dx, top: decision.dy, behavior: 'auto' });
          return;
        }

        if (decision.action === 'turn-page') {
          e.preventDefault();
          const total = pdfHandle?.pageCount || doc.pageCount;
          if (targetingAnswers) {
            setAnswerState((prev) => {
              const delta = decision.direction === 'next' ? 1 : -1;
              const next = updateAnswerPage(prev, prev.answerPage + delta, total);
              if (next.answerPage !== prev.answerPage) {
                saveAnswerTabState(doc.id, next);
                setAnswerPageInput(String(next.answerPage));
                el?.scrollTo({ top: 0, left: 0, behavior: 'auto' });
              }
              return next;
            });
          } else if (decision.direction === 'next' && currentPage < total) {
            setTurnDirection('next');
            setTurnNonce((n) => n + 1);
            const next = currentPage + 1;
            setCurrentPage(next);
            setPageInput(String(next));
            onPageChange(next);
            el?.scrollTo({ top: 0, left: 0, behavior: 'auto' });
          } else if (decision.direction === 'prev' && currentPage > 1) {
            setTurnDirection('prev');
            setTurnNonce((n) => n + 1);
            const prev = currentPage - 1;
            setCurrentPage(prev);
            setPageInput(String(prev));
            onPageChange(prev);
            el?.scrollTo({ top: 0, left: 0, behavior: 'auto' });
          }
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    doc.id,
    doc.pageCount,
    pdfHandle,
    currentPage,
    viewMode,
    answerState.answerVisible,
    mobileQaTab,
    onToggleBookmark,
    onPageChange,
    handleZoomIn,
    handleZoomOut,
    handleFitToWidth,
  ]);

  // Load PDF document from Blob lazily via ObjectURL
  useEffect(() => {
    if (!blob) {
      setPdfHandle(null);
      setIsLoading(false);
      return;
    }
    let cancelled = false;
    let opened: OpenedPdfHandle | null = null;
    setIsLoading(true);
    setLoadError(null);

    openPdfFromBlob(blob)
      .then(async (handle) => {
        if (cancelled) {
          await handle.dispose();
          return;
        }
        opened = handle;
        const firstPage = await handle.doc.getPage(1);
        const vp = firstPage.getViewport({ scale: 1 });
        setBaseSize({ w: vp.width, h: vp.height });
        setPdfHandle(handle);
        setIsLoading(false);
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : 'Unable to render this PDF.');
          setIsLoading(false);
        }
      });

    return () => {
      cancelled = true;
      opened?.dispose();
    };
  }, [blob]);

  // Auto-fit PDF page cleanly on narrow screens and keep synced when Fit-to-width is active
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!pdfHandle || !el) return;

    const fitIfNeeded = () => {
      const horizPad = window.innerWidth < 640 ? 24 : 64;
      const availW = el.clientWidth - horizPad;
      if (availW <= 120) return;
      if (fitToWidth) {
        const fitted = computeFitToWidthScale({
          containerWidth: el.clientWidth,
          pageWidth: baseSize.w,
          horizontalPadding: horizPad,
        });
        setScale(fitted);
      } else if (availW < baseSize.w * 1.05) {
        const fitted = computeFitToWidthScale({
          containerWidth: el.clientWidth,
          pageWidth: baseSize.w,
          horizontalPadding: horizPad,
        });
        setScale((prev) => (prev * baseSize.w > availW + 8 ? fitted : prev));
      }
    };

    fitIfNeeded();
    const ro = new ResizeObserver(fitIfNeeded);
    ro.observe(el);
    return () => ro.disconnect();
  }, [pdfHandle, baseSize.w, fitToWidth]);

  // Incremental background text indexing (non-blocking for 500+ pages)
  useEffect(() => {
    if (!pdfHandle) return;
    if (doc.indexedPages >= pdfHandle.pageCount) return;

    let stop = false;
    extractPageTextsIncremental({
      pdfDoc: pdfHandle.doc,
      docId: doc.id,
      startPage: Math.max(1, doc.indexedPages + 1),
      batchSize: 6,
      shouldStop: () => stop,
      onBatch: async (entries, lastProcessed) => {
        setIndexingPage(lastProcessed);
        await onPageTextsBatch(doc.id, entries, lastProcessed);
      },
    });
    return () => {
      stop = true;
    };
    // Intentionally run once per opened PDF handle
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pdfHandle, doc.id]);

  // Quiet background auto-OCR for the current page when reading scanned PDFs
  useEffect(() => {
    if (!autoOcrWhileReading || !pdfHandle || ocrRunning || ocrOpen) return;
    const key = `${doc.id}::${currentPage}`;
    if (autoOcrAttemptedRef.current.has(key)) return;
    const existingText = pageTexts.find((p) => p.docId === doc.id && p.page === currentPage);
    if (existingText && existingText.text.trim().length >= 25) {
      autoOcrAttemptedRef.current.add(key);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      if (cancelled || ocrRunning) return;
      autoOcrAttemptedRef.current.add(key);
      const ctrl = new AbortController();
      autoOcrAbortRef.current = ctrl;
      setQuietOcrPage(currentPage);
      try {
        const result = await runPageOcr({
          pdfDoc: pdfHandle.doc,
          pageNumber: currentPage,
          language: ocrLang,
          enhanceScan: ocrEnhanceScan,
          signal: ctrl.signal,
        });
        if (!cancelled && result.text.trim().length > 0) {
          onPageTextsBatch(
            doc.id,
            [{ docId: doc.id, page: currentPage, text: result.text, updatedAt: Date.now() }],
            currentPage
          );
        }
      } catch {
        // Silent failure: manual OCR panel remains available anytime
      } finally {
        if (autoOcrAbortRef.current === ctrl) autoOcrAbortRef.current = null;
        if (!cancelled) setQuietOcrPage((p) => (p === currentPage ? null : p));
      }
    }, 1800);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      autoOcrAbortRef.current?.abort();
    };
  }, [
    autoOcrWhileReading,
    pdfHandle,
    doc.id,
    currentPage,
    ocrRunning,
    ocrOpen,
    ocrLang,
    ocrEnhanceScan,
    pageTexts,
    onPageTextsBatch,
  ]);

  // Jump helper with directional animation tracking
  const jumpToPage = useCallback(
    (pageNum: number) => {
      const total = pdfHandle?.pageCount || doc.pageCount;
      const clamped = Math.max(1, Math.min(total, pageNum));
      setCurrentPage((prev) => {
        if (clamped !== prev) {
          setTurnDirection(clamped > prev ? 'next' : 'prev');
          setTurnNonce((n) => n + 1);
        }
        return clamped;
      });
      setPageInput(String(clamped));
      onPageChange(clamped);
      if (viewMode === 'scroll') {
        const target = scrollContainerRef.current?.querySelector(`[data-page-number="${clamped}"]`);
        target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else {
        scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'auto' });
      }
    },
    [pdfHandle, doc.pageCount, viewMode, onPageChange]
  );

  const jumpToAnswerPage = useCallback(
    (pageNum: number) => {
      const total = pdfHandle?.pageCount || doc.pageCount || 1;
      setAnswerState((prev) => {
        const next = updateAnswerPage(prev, pageNum, total);
        saveAnswerTabState(doc.id, next);
        setAnswerPageInput(String(next.answerPage));
        return next;
      });
      answerScrollRef.current?.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    },
    [pdfHandle, doc.pageCount, doc.id]
  );

  const handleToggleAnswerTab = useCallback(() => {
    const total = pdfHandle?.pageCount || doc.pageCount || 1;
    setAnswerState((prev) => {
      const next = prev.answerVisible ? hideAnswerTab(prev) : revealAnswerTab(prev, total);
      saveAnswerTabState(doc.id, next);
      setAnswerPageInput(String(next.answerPage));
      if (next.answerVisible) {
        setMobileQaTab('answers');
        activePaneRef.current = 'answers';
        setSidebarOpen(false);
      } else {
        setMobileQaTab('questions');
        activePaneRef.current = 'questions';
      }
      return next;
    });
  }, [pdfHandle, doc.pageCount, doc.id]);

  const handleHideAnswerTab = useCallback(() => {
    setAnswerState((prev) => {
      const next = hideAnswerTab(prev);
      saveAnswerTabState(doc.id, next);
      setAnswerPageInput(String(next.answerPage));
      return next;
    });
    setMobileQaTab('questions');
    activePaneRef.current = 'questions';
  }, [doc.id]);

  // Sync external initialPage jumps (e.g. from search results)
  useEffect(() => {
    if (initialPage && pdfHandle) {
      const timer = setTimeout(() => jumpToPage(initialPage), 120);
      return () => clearTimeout(timer);
    }
  }, [initialPage, pdfHandle, jumpToPage]);

  useEffect(() => {
    if (initialAnnotationId) {
      setSelectedAnnId(initialAnnotationId);
      setSidebarOpen(true);
    }
  }, [initialAnnotationId]);

  const handleVisiblePage = useCallback(
    (pageNum: number) => {
      setCurrentPage(pageNum);
      setPageInput(String(pageNum));
      onPageChange(pageNum);
    },
    [onPageChange]
  );

  const handleSelectAnnotation = (ann: AnnotationRecord) => {
    setSelectedAnnId(ann.id);
    setSidebarTab('notes');
    setSidebarOpen(true);
  };

  const handleUpdateSelected = (patch: Partial<AnnotationRecord>) => {
    if (!selectedAnn) return;
    onSaveAnnotation({ ...selectedAnn, ...patch, updatedAt: Date.now() });
  };

  const handleRunOcr = async () => {
    if (!pdfHandle || ocrRunning) return;
    const ctrl = new AbortController();
    ocrAbortRef.current = ctrl;
    setOcrRunning(true);
    setOcrError(null);
    setOcrConfidence(null);
    setOcrElapsedMs(null);
    setOcrProgress({ status: 'Preparing high-clarity page image…', progress: 5 });

    try {
      const result = await runPageOcr({
        pdfDoc: pdfHandle.doc,
        pageNumber: currentPage,
        language: ocrLang,
        enhanceScan: ocrEnhanceScan,
        signal: ctrl.signal,
        onProgress: setOcrProgress,
      });
      setOcrResultText(result.text);
      setOcrConfidence(result.confidence);
      setOcrElapsedMs(result.elapsedMs);
      if (result.text) {
        onPageTextsBatch(
          doc.id,
          [{ docId: doc.id, page: currentPage, text: result.text, updatedAt: Date.now() }],
          currentPage
        );
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setOcrError('OCR cancelled.');
      } else {
        setOcrError(err instanceof Error ? err.message : 'OCR failed.');
      }
    } finally {
      setOcrRunning(false);
      ocrAbortRef.current = null;
    }
  };

  const handleCopyOcr = async () => {
    if (!ocrResultText.trim()) return;
    try {
      await navigator.clipboard.writeText(ocrResultText);
      setOcrCopied(true);
      window.setTimeout(() => setOcrCopied(false), 1800);
    } catch {
      setOcrError('Copy failed — select and copy text manually.');
    }
  };

  const handleSaveOcrAsNote = () => {
    if (!ocrResultText.trim()) return;
    const now = Date.now();
    const note: AnnotationRecord = {
      id: generateId('note'),
      docId: doc.id,
      page: currentPage,
      type: 'note',
      color: 'sky',
      opacity: 1,
      x: 0.14,
      y: 0.14,
      title: `OCR · Page ${currentPage}`,
      content: ocrResultText.trim(),
      tags: ['ocr', ocrLang],
      createdAt: now,
      updatedAt: now,
    };
    onSaveAnnotation(note);
    setSelectedAnnId(note.id);
    setSidebarTab('notes');
    setSidebarOpen(true);
    setOcrOpen(false);
  };

  const totalPages = pdfHandle?.pageCount || doc.pageCount;
  const pageNumbers = useMemo(
    () => Array.from({ length: totalPages }, (_, i) => i + 1),
    [totalPages]
  );

  const indexPct = totalPages > 0 ? Math.min(100, Math.round((indexingPage / totalPages) * 100)) : 0;
  const readingProgress = useMemo(
    () => computeReadingProgress(currentPage, totalPages),
    [currentPage, totalPages]
  );
  const activeFilterCss = getReaderFilterCss(filterMode);
  const showLocalResumeBanner =
    !resumeBannerDismissed &&
    !initialPage &&
    (doc.lastPage || 1) > 1 &&
    currentPage === doc.lastPage;
  const showSyncedResumeBanner =
    Boolean(syncedResumePage) && syncedResumePage !== currentPage && (syncedResumePage || 0) >= 1;

  const handleDoubleTapZoom = useCallback(() => {
    const fitted = calculateFitWidthScale();
    const next = computeDoubleTapScale(scale, fitted);
    setFitToWidth(Math.abs(next - fitted) < 0.02);
    setScale(next);
    setZoomInput(`${Math.round(next * 100)}%`);
  }, [calculateFitWidthScale, scale]);

  const renderZoomControls = (inputId: string, showFitLabel: boolean) => (
    <div
      role="group"
      aria-label="Zoom controls"
      className="flex items-center gap-1"
    >
      <button
        type="button"
        disabled={scale <= MIN_ZOOM}
        onClick={handleZoomOut}
        aria-label="Zoom out"
        title="Zoom out (Ctrl/Cmd -)"
        className="p-1.5 rounded-lg text-[#62605A] dark:text-[#9A968C] hover:text-[#1C1B18] dark:hover:text-[#ECEAE4] hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-35 disabled:pointer-events-none min-h-[32px] min-w-[32px] flex items-center justify-center"
      >
        <ZoomOut className="w-4 h-4" />
      </button>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          commitZoomInput();
          (e.currentTarget.querySelector('input') as HTMLInputElement | null)?.blur();
        }}
        className="flex items-center"
      >
        <label htmlFor={inputId} className="sr-only">
          Custom zoom percentage
        </label>
        <input
          id={inputId}
          type="text"
          inputMode="numeric"
          value={zoomInput}
          onChange={(e) => setZoomInput(e.target.value)}
          onFocus={(e) => e.currentTarget.select()}
          onBlur={commitZoomInput}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setZoomInput(`${Math.round(scale * 100)}%`);
              e.currentTarget.blur();
            }
          }}
          aria-label="Zoom percentage"
          title="Enter custom zoom percentage (40%–300%)"
          className="font-mono-tabular text-xs w-[54px] text-center rounded border border-[#E5E3DC] dark:border-[#2E2C28] bg-[#F8F7F4] dark:bg-[#141413] text-[#1C1B18] dark:text-[#ECEAE4] py-1 focus:outline-none focus:border-[#1B5E63] dark:focus:border-[#5EB5BC]"
        />
      </form>
      <button
        type="button"
        disabled={scale >= MAX_ZOOM}
        onClick={handleZoomIn}
        aria-label="Zoom in"
        title="Zoom in (Ctrl/Cmd +)"
        className="p-1.5 rounded-lg text-[#62605A] dark:text-[#9A968C] hover:text-[#1C1B18] dark:hover:text-[#ECEAE4] hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-35 disabled:pointer-events-none min-h-[32px] min-w-[32px] flex items-center justify-center"
      >
        <ZoomIn className="w-4 h-4" />
      </button>
      <button
        type="button"
        onClick={handleFitToWidth}
        aria-pressed={fitToWidth}
        aria-label="Fit to width"
        title="Fit page to width (Ctrl/Cmd 0)"
        className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap min-h-[32px] ${
          fitToWidth
            ? 'bg-[#1B5E63]/10 text-[#1B5E63] dark:bg-[#5EB5BC]/15 dark:text-[#5EB5BC] border border-[#1B5E63]/30 dark:border-[#5EB5BC]/35'
            : 'text-[#62605A] dark:text-[#9A968C] hover:text-[#1C1B18] dark:hover:text-[#ECEAE4] hover:bg-black/5 dark:hover:bg-white/5 border border-transparent'
        }`}
      >
        <MoveHorizontal className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span className={showFitLabel ? 'inline' : 'hidden xl:inline'}>Fit</span>
      </button>
    </div>
  );

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden bg-[#EFEDE8] dark:bg-[#111110]">
      {/* Compact Contextual Reader Header Toolbar */}
      <header className="no-print shrink-0 border-b border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] z-20">
        <div className="h-12 sm:h-13 px-2 sm:px-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={onBack}
              aria-label="Back to library"
              className="p-2 rounded-lg text-[#62605A] dark:text-[#9A968C] hover:text-[#1C1B18] dark:hover:text-[#ECEAE4] hover:bg-black/5 dark:hover:bg-white/5 shrink-0 min-h-[40px] min-w-[40px] flex items-center justify-center"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <span className="hidden sm:inline font-display text-sm sm:text-base font-semibold text-[#1C1B18] dark:text-[#ECEAE4] truncate max-w-[140px] lg:max-w-[240px]">
              {doc.title}
            </span>
            {indexingPage > 0 && indexingPage < totalPages && (
              <span className="hidden 2xl:inline text-[11px] font-mono-tabular text-[#62605A] dark:text-[#9A968C] whitespace-nowrap">
                Indexing {indexPct}%
              </span>
            )}
          </div>

          {/* Center page jumper with Prev/Next turn buttons & desktop zoom controls */}
          <div className="flex items-center gap-1 sm:gap-3 shrink-0">
            <div className="flex items-center gap-0.5 sm:gap-1">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => jumpToPage(currentPage - 1)}
                aria-label="Previous page"
                title="Previous page (Left arrow)"
                className="p-1.5 rounded-lg text-[#62605A] dark:text-[#9A968C] hover:text-[#1C1B18] dark:hover:text-[#ECEAE4] hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-35 disabled:pointer-events-none min-h-[36px] min-w-[30px] flex items-center justify-center"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const parsed = Number.parseInt(pageInput, 10);
                  if (Number.isFinite(parsed)) jumpToPage(parsed);
                }}
                className="flex items-center gap-1 text-xs font-mono-tabular text-[#62605A] dark:text-[#9A968C]"
              >
                <label htmlFor="reader-page-input" className="sr-only">
                  Page number
                </label>
                <input
                  id="reader-page-input"
                  type="text"
                  inputMode="numeric"
                  value={pageInput}
                  onChange={(e) => setPageInput(e.target.value)}
                  className="w-9 sm:w-10 text-center rounded border border-[#E5E3DC] dark:border-[#2E2C28] bg-[#F8F7F4] dark:bg-[#141413] text-[#1C1B18] dark:text-[#ECEAE4] py-1 text-xs"
                />
                <span className="whitespace-nowrap">/ {totalPages}</span>
              </form>
              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => jumpToPage(currentPage + 1)}
                aria-label="Next page"
                title="Next page (Right arrow)"
                className="p-1.5 rounded-lg text-[#62605A] dark:text-[#9A968C] hover:text-[#1C1B18] dark:hover:text-[#ECEAE4] hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-35 disabled:pointer-events-none min-h-[36px] min-w-[30px] flex items-center justify-center"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="hidden md:flex items-center border-l border-[#E5E3DC] dark:border-[#2E2C28] pl-3">
              {renderZoomControls('reader-zoom-input-desktop', false)}
            </div>
          </div>

          {/* Right contextual actions */}
          <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
            {pdfHandle && (
              <button
                type="button"
                onClick={handleToggleAnswerTab}
                aria-pressed={answerState.answerVisible}
                aria-label={
                  answerState.answerVisible
                    ? `Hide answers tab (saved on page ${answerState.answerPage})`
                    : `Reveal answers tab on page ${answerState.answerPage}`
                }
                title={
                  answerState.answerVisible
                    ? `Hide Answers (saves page ${answerState.answerPage})`
                    : `Open Answers tab (resumes page ${answerState.answerPage})`
                }
                data-testid="toggle-answers-btn"
                className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 min-h-[36px] border ${
                  answerState.answerVisible
                    ? 'bg-[#1B5E63] text-white border-[#1B5E63] dark:bg-[#5EB5BC] dark:text-[#111110] dark:border-[#5EB5BC]'
                    : isMathBook
                      ? 'border-[#1B5E63]/45 text-[#1B5E63] bg-[#1B5E63]/8 hover:bg-[#1B5E63]/15 dark:border-[#5EB5BC]/50 dark:text-[#5EB5BC] dark:bg-[#5EB5BC]/12'
                      : 'border-[#E5E3DC] dark:border-[#2E2C28] text-[#62605A] dark:text-[#9A968C] hover:text-[#1C1B18] dark:hover:text-[#ECEAE4] hover:bg-black/5 dark:hover:bg-white/5'
                }`}
              >
                {answerState.answerVisible ? (
                  <EyeOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <Columns2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                )}
                <span>{answerState.answerVisible ? 'Hide Answers' : 'Answers'}</span>
                {!answerState.answerVisible && (
                  <span className="hidden xl:inline font-mono-tabular text-[10px] opacity-80">
                    p.{answerState.answerPage}
                  </span>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => onToggleBookmark(doc.id, currentPage)}
              aria-pressed={currentBookmarked}
              aria-label={currentBookmarked ? `Remove bookmark on page ${currentPage}` : `Bookmark page ${currentPage}`}
              title={currentBookmarked ? 'Remove bookmark (B)' : 'Bookmark page (B)'}
              className={`p-2 rounded-lg transition-colors min-h-[40px] min-w-[40px] flex items-center justify-center ${
                currentBookmarked
                  ? 'text-[#1B5E63] dark:text-[#5EB5BC] bg-[#1B5E63]/10 dark:bg-[#5EB5BC]/15'
                  : 'text-[#62605A] dark:text-[#9A968C] hover:text-[#1C1B18] dark:hover:text-[#ECEAE4] hover:bg-black/5 dark:hover:bg-white/5'
              }`}
            >
              <Bookmark className="w-4 h-4" fill={currentBookmarked ? 'currentColor' : 'none'} />
            </button>
            {pdfHandle && (
              <button
                type="button"
                onClick={() => {
                  setFilterMenuOpen((o) => !o);
                  setOcrOpen(false);
                }}
                aria-pressed={filterMenuOpen || filterMode !== 'normal'}
                aria-label="Reading filter"
                title="Page filter (Paper, Sepia, Night, Contrast)"
                className={`hidden md:flex p-2 rounded-lg transition-colors min-h-[40px] min-w-[40px] items-center justify-center ${
                  filterMode !== 'normal' || filterMenuOpen
                    ? 'text-[#1B5E63] dark:text-[#5EB5BC] bg-[#1B5E63]/10 dark:bg-[#5EB5BC]/15'
                    : 'text-[#62605A] dark:text-[#9A968C] hover:text-[#1C1B18] dark:hover:text-[#ECEAE4] hover:bg-black/5 dark:hover:bg-white/5'
                }`}
              >
                <Eye className="w-4 h-4" />
              </button>
            )}
            {pdfHandle && totalPages > 1 && (
              <button
                type="button"
                onClick={() => setThumbnailsOpen((o) => !o)}
                aria-pressed={thumbnailsOpen}
                aria-label="Toggle page thumbnails"
                title="Page thumbnails strip"
                className={`hidden md:flex p-2 rounded-lg transition-colors min-h-[40px] min-w-[40px] items-center justify-center ${
                  thumbnailsOpen
                    ? 'text-[#1B5E63] dark:text-[#5EB5BC] bg-[#1B5E63]/10 dark:bg-[#5EB5BC]/15'
                    : 'text-[#62605A] dark:text-[#9A968C] hover:text-[#1C1B18] dark:hover:text-[#ECEAE4] hover:bg-black/5 dark:hover:bg-white/5'
                }`}
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onOpenSearch}
              aria-label="Search document and notes"
              className="hidden md:flex p-2 rounded-lg text-[#62605A] dark:text-[#9A968C] hover:text-[#1C1B18] dark:hover:text-[#ECEAE4] hover:bg-black/5 dark:hover:bg-white/5 min-h-[40px] min-w-[40px] items-center justify-center"
            >
              <Search className="w-4 h-4" />
            </button>
            {blob && (
              <button
                type="button"
                onClick={onOpenPrint}
                aria-label="Print or export page range"
                className="hidden sm:flex p-2 rounded-lg text-[#62605A] dark:text-[#9A968C] hover:text-[#1C1B18] dark:hover:text-[#ECEAE4] hover:bg-black/5 dark:hover:bg-white/5 min-h-[40px] min-w-[40px] items-center justify-center"
              >
                <Printer className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setSidebarOpen((o) => !o)}
              aria-label={sidebarOpen ? 'Hide notes and bookmarks panel' : 'Show notes and bookmarks panel'}
              className={`p-2 rounded-lg transition-colors min-h-[40px] min-w-[40px] flex items-center justify-center ${
                sidebarOpen
                  ? 'text-[#1B5E63] dark:text-[#5EB5BC] bg-[#1B5E63]/10 dark:bg-[#5EB5BC]/15'
                  : 'text-[#62605A] dark:text-[#9A968C] hover:bg-black/5 dark:hover:bg-white/5'
              }`}
            >
              <PanelRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Compact mobile zoom & scan-tools strip inside the header toolbar */}
        <div className="flex md:hidden items-center justify-between gap-2 h-10 px-2 border-t border-[#E5E3DC] dark:border-[#2E2C28] bg-[#F8F7F4] dark:bg-[#181715] overflow-x-auto">
          {renderZoomControls('reader-zoom-input-mobile', false)}
          <div className="flex items-center gap-0.5 shrink-0">
            {pdfHandle && (
              <button
                type="button"
                onClick={handleToggleAnswerTab}
                aria-pressed={answerState.answerVisible}
                aria-label={answerState.answerVisible ? 'Hide answers tab' : 'Reveal answers tab'}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium min-h-[32px] whitespace-nowrap ${
                  answerState.answerVisible
                    ? 'bg-[#1B5E63] text-white dark:bg-[#5EB5BC] dark:text-[#111110]'
                    : isMathBook
                      ? 'text-[#1B5E63] dark:text-[#5EB5BC] bg-[#1B5E63]/10 dark:bg-[#5EB5BC]/15'
                      : 'text-[#62605A] dark:text-[#9A968C]'
                }`}
              >
                {answerState.answerVisible ? (
                  <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Columns2 className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>{answerState.answerVisible ? 'Hide' : 'Ans'}</span>
              </button>
            )}
            {pdfHandle && (
              <button
                type="button"
                onClick={() => {
                  setFilterMenuOpen((o) => !o);
                  setOcrOpen(false);
                }}
                aria-pressed={filterMenuOpen || filterMode !== 'normal'}
                aria-label="Reading filter"
                className={`p-1.5 rounded-lg min-h-[34px] min-w-[34px] flex items-center justify-center ${
                  filterMode !== 'normal' || filterMenuOpen
                    ? 'text-[#1B5E63] dark:text-[#5EB5BC] bg-[#1B5E63]/10 dark:bg-[#5EB5BC]/15'
                    : 'text-[#62605A] dark:text-[#9A968C]'
                }`}
              >
                <Eye className="w-4 h-4" />
              </button>
            )}
            {pdfHandle && totalPages > 1 && (
              <button
                type="button"
                onClick={() => setThumbnailsOpen((o) => !o)}
                aria-pressed={thumbnailsOpen}
                aria-label="Toggle page thumbnails"
                className={`p-1.5 rounded-lg min-h-[34px] min-w-[34px] flex items-center justify-center ${
                  thumbnailsOpen
                    ? 'text-[#1B5E63] dark:text-[#5EB5BC] bg-[#1B5E63]/10 dark:bg-[#5EB5BC]/15'
                    : 'text-[#62605A] dark:text-[#9A968C]'
                }`}
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
            )}
            {pdfHandle && (
              <button
                type="button"
                onClick={() => {
                  setOcrOpen((o) => !o);
                  setFilterMenuOpen(false);
                }}
                aria-pressed={ocrOpen}
                aria-label="Scan text with OCR"
                className={`p-1.5 rounded-lg min-h-[34px] min-w-[34px] flex items-center justify-center ${
                  ocrOpen
                    ? 'text-[#1B5E63] dark:text-[#5EB5BC] bg-[#1B5E63]/10 dark:bg-[#5EB5BC]/15'
                    : 'text-[#62605A] dark:text-[#9A968C]'
                }`}
              >
                <ScanText className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onOpenSearch}
              aria-label="Search document and notes"
              className="p-1.5 rounded-lg text-[#62605A] dark:text-[#9A968C] min-h-[34px] min-w-[34px] flex items-center justify-center"
            >
              <Search className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Razor-thin live reading progress bar */}
        {totalPages > 0 && (
          <div
            role="progressbar"
            aria-label="Reading progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={readingProgress.percent}
            title={`Reading progress: ${readingProgress.label} (Page ${currentPage} of ${totalPages})`}
            className="h-[2.5px] w-full bg-[#E5E3DC]/80 dark:bg-[#2E2C28] overflow-hidden"
          >
            <div
              data-testid="reader-progress-bar"
              className="h-full bg-[#1B5E63] dark:bg-[#5EB5BC] transition-all duration-200"
              style={{ width: `${readingProgress.percent}%` }}
            />
          </div>
        )}
      </header>

      {/* Desktop Annotation Toolbar (hidden on mobile — bottom thumb bar handles mobile) */}
      <div className="no-print hidden sm:flex shrink-0 h-11 border-b border-[#E5E3DC] dark:border-[#2E2C28] bg-[#F8F7F4] dark:bg-[#181715] px-4 items-center justify-between gap-4 z-10">
        <div className="flex items-center gap-1" role="toolbar" aria-label="Annotation tools">
          {TOOL_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = toolMode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                onClick={() => setToolMode(item.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#1B5E63] text-white dark:bg-[#5EB5BC] dark:text-[#111110]'
                    : 'text-[#62605A] dark:text-[#9A968C] hover:text-[#1C1B18] dark:hover:text-[#ECEAE4] hover:bg-black/5 dark:hover:bg-white/5'
                }`}
              >
                <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                {item.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5" role="group" aria-label="Highlight and note color">
            {COLOR_KEYS.map((key) => {
              const color = ANNOTATION_COLORS[key];
              const isSelected = activeColor === key;
              return (
                <button
                  key={key}
                  type="button"
                  aria-label={`Color ${color.label}`}
                  aria-pressed={isSelected}
                  onClick={() => setActiveColor(key)}
                  className={`w-5 h-5 rounded-full transition-transform ${color.dotClass} ${
                    isSelected
                      ? 'ring-2 ring-offset-2 ring-[#1B5E63] dark:ring-[#5EB5BC] dark:ring-offset-[#181715] scale-105'
                      : 'opacity-75 hover:opacity-100'
                  }`}
                />
              );
            })}
          </div>
          <div
            className="hidden lg:flex items-center rounded-md border border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] p-0.5 text-[11px] font-medium"
            role="group"
            aria-label="Reading layout"
          >
            <button
              type="button"
              aria-pressed={viewMode === 'page'}
              onClick={() => setViewMode('page')}
              className={`px-2 py-0.5 rounded transition-colors ${
                viewMode === 'page'
                  ? 'bg-[#1B5E63] text-white dark:bg-[#5EB5BC] dark:text-[#111110]'
                  : 'text-[#62605A] dark:text-[#9A968C] hover:text-[#1C1B18] dark:hover:text-[#ECEAE4]'
              }`}
            >
              Page
            </button>
            <button
              type="button"
              aria-pressed={viewMode === 'scroll'}
              onClick={() => setViewMode('scroll')}
              className={`px-2 py-0.5 rounded transition-colors ${
                viewMode === 'scroll'
                  ? 'bg-[#1B5E63] text-white dark:bg-[#5EB5BC] dark:text-[#111110]'
                  : 'text-[#62605A] dark:text-[#9A968C] hover:text-[#1C1B18] dark:hover:text-[#ECEAE4]'
              }`}
            >
              Scroll
            </button>
          </div>
          {viewMode === 'page' && (
            <button
              type="button"
              onClick={() => setTransitionStyle((s) => (s === 'slide' ? 'fade' : 'slide'))}
              aria-label={`Page turn animation: ${transitionStyle}. Click to switch.`}
              title={`Transition: ${transitionStyle === 'slide' ? 'Slide' : 'Fade'}`}
              className="hidden lg:inline-flex items-center rounded-md border border-[#E5E3DC] dark:border-[#2E2C28] px-2 py-1 text-[11px] font-medium text-[#62605A] dark:text-[#9A968C] hover:text-[#1C1B18] dark:hover:text-[#ECEAE4] transition-colors"
            >
              {transitionStyle === 'slide' ? 'Slide' : 'Fade'}
            </button>
          )}
          {pdfHandle && (
            <button
              type="button"
              onClick={() => setOcrOpen((o) => !o)}
              aria-pressed={ocrOpen}
              className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-md border transition-colors ${
                ocrOpen
                  ? 'border-[#1B5E63] text-[#1B5E63] bg-[#1B5E63]/10 dark:border-[#5EB5BC] dark:text-[#5EB5BC] dark:bg-[#5EB5BC]/15'
                  : 'border-[#E5E3DC] dark:border-[#2E2C28] text-[#62605A] dark:text-[#9A968C] hover:text-[#1C1B18] dark:hover:text-[#ECEAE4]'
              }`}
            >
              <ScanText className="w-3.5 h-3.5" aria-hidden="true" />
              OCR Page
            </button>
          )}
          {canUndo && (
            <button
              type="button"
              onClick={onUndoLastDelete}
              className="inline-flex items-center gap-1 text-xs text-[#62605A] dark:text-[#9A968C] hover:text-[#1C1B18] dark:hover:text-[#ECEAE4] px-2 py-1 rounded hover:bg-black/5 dark:hover:bg-white/5"
            >
              <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
              Undo
            </button>
          )}
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="flex-1 flex min-h-0 relative overflow-hidden">
        {/* Scrollable PDF Viewport (supports pinch-to-zoom, double-tap zoom, swipe turn) */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0 relative">
          {/* Subtle Resume Prompt Banner (from Google Drive sync or saved session) */}
          {showSyncedResumeBanner && syncedResumePage ? (
            <div
              role="status"
              data-testid="resume-prompt-banner"
              className="no-print shrink-0 flex flex-wrap items-center justify-between gap-2 px-4 py-2 bg-[#1B5E63]/10 dark:bg-[#5EB5BC]/15 border-b border-[#1B5E63]/20 dark:border-[#5EB5BC]/25 text-xs text-[#1C1B18] dark:text-[#ECEAE4]"
            >
              <span>
                Synced progress from another device: last read on <strong className="font-mono-tabular">Page {syncedResumePage}</strong>
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    jumpToPage(syncedResumePage);
                    onDismissSyncedResume?.();
                  }}
                  className="rounded-md bg-[#1B5E63] hover:bg-[#14494D] text-white px-2.5 py-1 text-xs font-medium"
                >
                  Resume Page {syncedResumePage}
                </button>
                <button
                  type="button"
                  onClick={() => onDismissSyncedResume?.()}
                  aria-label="Dismiss resume prompt"
                  className="p-1 text-[#62605A] dark:text-[#9A968C] hover:text-[#1C1B18] dark:hover:text-[#ECEAE4]"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ) : showLocalResumeBanner ? (
            <div
              role="status"
              data-testid="resume-prompt-banner"
              className="no-print shrink-0 flex flex-wrap items-center justify-between gap-2 px-4 py-1.5 bg-white/85 dark:bg-[#1D1C1A]/90 border-b border-[#E5E3DC] dark:border-[#2E2C28] text-xs text-[#62605A] dark:text-[#9A968C]"
            >
              <span className="tabular-nums">
                Resumed on <strong className="text-[#1C1B18] dark:text-[#ECEAE4]">Page {currentPage}</strong> of {totalPages} ({readingProgress.label})
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    jumpToPage(1);
                    setResumeBannerDismissed(true);
                  }}
                  className="text-[#1B5E63] dark:text-[#5EB5BC] hover:underline font-medium"
                >
                  Start from p.1
                </button>
                <button
                  type="button"
                  onClick={() => setResumeBannerDismissed(true)}
                  aria-label="Dismiss resume prompt"
                  className="p-1 hover:text-[#1C1B18] dark:hover:text-[#ECEAE4]"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ) : null}

          {/* Mobile Q&A Tab Switcher (only shown when Answer tab is revealed on < lg screens) */}
          {answerState.answerVisible && pdfHandle && (
            <div
              role="tablist"
              aria-label="Question and Answer tabs"
              className="no-print lg:hidden shrink-0 h-10 px-2 border-b border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] flex items-center justify-between gap-2"
            >
              <div className="flex items-center gap-1 h-full">
                <button
                  type="button"
                  role="tab"
                  aria-selected={mobileQaTab === 'questions'}
                  onClick={() => {
                    setMobileQaTab('questions');
                    activePaneRef.current = 'questions';
                  }}
                  className={`h-full px-3 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap tabular-nums ${
                    mobileQaTab === 'questions'
                      ? 'border-[#1B5E63] dark:border-[#5EB5BC] text-[#1C1B18] dark:text-[#ECEAE4]'
                      : 'border-transparent text-[#62605A] dark:text-[#9A968C]'
                  }`}
                >
                  Questions · p.{currentPage}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mobileQaTab === 'answers'}
                  onClick={() => {
                    setMobileQaTab('answers');
                    activePaneRef.current = 'answers';
                  }}
                  className={`h-full px-3 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap tabular-nums ${
                    mobileQaTab === 'answers'
                      ? 'border-[#1B5E63] dark:border-[#5EB5BC] text-[#1C1B18] dark:text-[#ECEAE4]'
                      : 'border-transparent text-[#62605A] dark:text-[#9A968C]'
                  }`}
                >
                  Answers · p.{answerState.answerPage}
                </button>
              </div>
              <button
                type="button"
                onClick={handleHideAnswerTab}
                aria-label="Hide answers"
                className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium text-[#62605A] dark:text-[#9A968C] hover:text-[#1C1B18] dark:hover:text-[#ECEAE4] whitespace-nowrap"
              >
                <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                Hide
              </button>
            </div>
          )}

          <div className="flex-1 flex min-w-0 min-h-0 relative overflow-hidden">
          <div
            onPointerDown={() => {
              activePaneRef.current = 'questions';
            }}
            className={`${
              answerState.answerVisible && pdfHandle && mobileQaTab === 'answers'
                ? 'hidden lg:flex'
                : 'flex'
            } flex-1 flex-col min-w-0 min-h-0 relative`}
          >
            {answerState.answerVisible && pdfHandle && (
              <div className="no-print hidden lg:flex shrink-0 h-9 px-3 border-b border-[#E5E3DC] dark:border-[#2E2C28] bg-[#F8F7F4] dark:bg-[#181715] items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[#1C1B18] dark:text-[#ECEAE4] whitespace-nowrap">
                  Questions
                </span>
                <span className="font-mono-tabular text-[11px] text-[#62605A] dark:text-[#9A968C]">
                  Page {currentPage} of {totalPages}
                </span>
              </div>
            )}
          <div
            ref={scrollContainerRef}
            onTouchStart={(e) => {
              if (e.touches.length === 2) {
                swipeStartRef.current = null;
                lastTapRef.current = null;
                const d = Math.hypot(
                  e.touches[1].clientX - e.touches[0].clientX,
                  e.touches[1].clientY - e.touches[0].clientY
                );
                if (d > 10) {
                  pinchRef.current = { startDist: d, startScale: scale, currentScale: scale };
                  setPinchPreviewRatio(1);
                }
                return;
              }
              if (viewMode !== 'page' || toolMode !== 'select' || e.touches.length !== 1) return;
              swipeStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
            }}
            onTouchMove={(e) => {
              if (pinchRef.current && e.touches.length === 2) {
                const d = Math.hypot(
                  e.touches[1].clientX - e.touches[0].clientX,
                  e.touches[1].clientY - e.touches[0].clientY
                );
                const nextScale = computePinchZoomScale(
                  pinchRef.current.startScale,
                  pinchRef.current.startDist,
                  d
                );
                pinchRef.current.currentScale = nextScale;
                setPinchPreviewRatio(nextScale / Math.max(0.1, pinchRef.current.startScale));
              }
            }}
            onTouchEnd={(e) => {
              if (pinchRef.current && e.touches.length < 2) {
                const committed = pinchRef.current.currentScale;
                const changed = Math.abs(committed - pinchRef.current.startScale) > 0.02;
                pinchRef.current = null;
                setPinchPreviewRatio(1);
                if (changed) {
                  setFitToWidth(false);
                  setScale(committed);
                  setZoomInput(`${Math.round(committed * 100)}%`);
                }
                return;
              }
              if (toolMode === 'select' && e.changedTouches.length === 1 && swipeStartRef.current) {
                const t = e.changedTouches[0];
                const dx = t.clientX - swipeStartRef.current.x;
                const dy = t.clientY - swipeStartRef.current.y;
                swipeStartRef.current = null;
                if (Math.hypot(dx, dy) < 12) {
                  const now = Date.now();
                  const prev = lastTapRef.current;
                  if (prev && now - prev.time < 310 && Math.hypot(t.clientX - prev.x, t.clientY - prev.y) < 36) {
                    lastTapRef.current = null;
                    handleDoubleTapZoom();
                    return;
                  }
                  lastTapRef.current = { time: now, x: t.clientX, y: t.clientY };
                } else if (viewMode === 'page' && Math.abs(dx) > 64 && Math.abs(dx) > Math.abs(dy) * 1.4) {
                  lastTapRef.current = null;
                  if (dx < 0 && currentPage < totalPages) jumpToPage(currentPage + 1);
                  if (dx > 0 && currentPage > 1) jumpToPage(currentPage - 1);
                }
              } else {
                swipeStartRef.current = null;
              }
            }}
            className="flex-1 overflow-auto studio-scroll px-3 sm:px-8 py-6 pb-24 sm:pb-10 relative"
          >
            <div
              style={
                pinchPreviewRatio !== 1
                  ? { transform: `scale(${pinchPreviewRatio})`, transformOrigin: 'top center' }
                  : undefined
              }
            >
              {!blob ? (
                <div className="max-w-md mx-auto my-16 rounded-xl border border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] p-8 text-center">
                  <h2 className="font-display text-xl font-semibold text-[#1C1B18] dark:text-[#ECEAE4]">
                    PDF file not stored on this device
                  </h2>
                  <p className="mt-2 text-sm text-[#62605A] dark:text-[#9A968C] leading-relaxed">
                    Your {activeAnnotations.length} synced notes and highlights are already available in the side panel. Download the {formatBytes(doc.sizeBytes)} PDF from your Google Drive (FolioSync PDFs/) folder when on Wi-Fi.
                  </p>
                  <button
                    type="button"
                    onClick={onDownloadRemotePdf}
                    className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#1B5E63] hover:bg-[#14494D] text-white px-4 py-2.5 text-sm font-medium transition-colors"
                  >
                    <Download className="w-4 h-4" aria-hidden="true" />
                    Download PDF
                  </button>
                </div>
              ) : isLoading ? (
                <div className="max-w-md mx-auto my-20 text-center text-sm text-[#62605A] dark:text-[#9A968C]">
                  Opening {doc.title}…
                </div>
              ) : loadError ? (
                <div className="max-w-md mx-auto my-16 rounded-xl border border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] p-6 text-center">
                  <p className="text-sm font-medium text-[#B9382C] dark:text-[#F08A80]">
                    Could not display this PDF
                  </p>
                  <p className="mt-2 text-xs text-[#62605A] dark:text-[#9A968C]">{loadError}</p>
                </div>
              ) : pdfHandle ? (
                viewMode === 'page' ? (
                  <div className="min-h-full w-fit min-w-full flex flex-col items-center justify-start gap-4">
                    <div
                      key={`${doc.id}-turn-${currentPage}-${turnNonce}`}
                      data-testid="pdf-page-transition"
                      data-transition={transitionStyle}
                      data-direction={turnDirection}
                      onDoubleClick={() => {
                        if (toolMode === 'select') handleDoubleTapZoom();
                      }}
                      className={
                        turnNonce === 0
                          ? 'page-turn-fade'
                          : transitionStyle === 'fade'
                            ? 'page-turn-fade'
                            : turnDirection === 'next'
                              ? 'page-turn-slide-next'
                              : 'page-turn-slide-prev'
                      }
                    >
                      <PdfPageCanvas
                        key={`${doc.id}-single-p${currentPage}`}
                        pdfDoc={pdfHandle.doc}
                        docId={doc.id}
                        pageNumber={currentPage}
                        baseWidth={baseSize.w}
                        baseHeight={baseSize.h}
                        scale={scale}
                        annotations={activeAnnotations}
                        toolMode={toolMode}
                        activeColor={activeColor}
                        selectedAnnotationId={selectedAnnId}
                        onAddAnnotation={onSaveAnnotation}
                        onDeleteAnnotation={onDeleteAnnotation}
                        onSelectAnnotation={handleSelectAnnotation}
                        forceRender
                        filterMode={filterMode}
                      />
                    </div>
                    {totalPages > 1 && (
                      <div className="no-print flex items-center gap-3 text-xs text-[#62605A] dark:text-[#9A968C]">
                        <button
                          type="button"
                          disabled={currentPage <= 1}
                          onClick={() => jumpToPage(currentPage - 1)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] px-3 py-1.5 font-medium text-[#1C1B18] dark:text-[#ECEAE4] hover:border-[#1B5E63] disabled:opacity-40 disabled:pointer-events-none transition-colors"
                        >
                          <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                          Prev
                        </button>
                        <span className="font-mono-tabular">
                          Page {currentPage} of {totalPages} · {readingProgress.label}
                        </span>
                        <button
                          type="button"
                          disabled={currentPage >= totalPages}
                          onClick={() => jumpToPage(currentPage + 1)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] px-3 py-1.5 font-medium text-[#1C1B18] dark:text-[#ECEAE4] hover:border-[#1B5E63] disabled:opacity-40 disabled:pointer-events-none transition-colors"
                        >
                          Next
                          <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-5">
                    {pageNumbers.map((pageNum) => (
                      <PdfPageCanvas
                        key={`${doc.id}-p${pageNum}`}
                        pdfDoc={pdfHandle.doc}
                        docId={doc.id}
                        pageNumber={pageNum}
                        baseWidth={baseSize.w}
                        baseHeight={baseSize.h}
                        scale={scale}
                        annotations={activeAnnotations}
                        toolMode={toolMode}
                        activeColor={activeColor}
                        selectedAnnotationId={selectedAnnId}
                        onAddAnnotation={onSaveAnnotation}
                        onDeleteAnnotation={onDeleteAnnotation}
                        onSelectAnnotation={handleSelectAnnotation}
                        onVisible={handleVisiblePage}
                        filterMode={filterMode}
                      />
                    ))}
                  </div>
                )
              ) : null}
            </div>
          </div>
          </div>

          {/* Independent Answers Pane (side-by-side on lg+, tabbed on mobile) */}
          {answerState.answerVisible && pdfHandle && (
            <section
              aria-label="Answers pane"
              data-testid="answers-pane"
              onPointerDown={() => {
                activePaneRef.current = 'answers';
              }}
              className={`${
                mobileQaTab === 'answers' ? 'flex' : 'hidden lg:flex'
              } flex-1 flex-col min-w-0 min-h-0 border-l-0 lg:border-l border-[#E5E3DC] dark:border-[#2E2C28] bg-[#EAE7E0] dark:bg-[#0F0F0E]`}
            >
              <div className="no-print shrink-0 h-10 lg:h-9 px-2.5 sm:px-3 border-b border-[#E5E3DC] dark:border-[#2E2C28] bg-[#F8F7F4] dark:bg-[#181715] flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-xs font-semibold text-[#1B5E63] dark:text-[#5EB5BC] whitespace-nowrap">
                    Answers
                  </span>
                  <div className="flex items-center gap-0.5 ml-1">
                    <button
                      type="button"
                      disabled={answerState.answerPage <= 1}
                      onClick={() => jumpToAnswerPage(answerState.answerPage - 1)}
                      aria-label="Previous answer page"
                      className="p-1 rounded text-[#62605A] dark:text-[#9A968C] hover:text-[#1C1B18] dark:hover:text-[#ECEAE4] hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-35 disabled:pointer-events-none"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const parsed = Number.parseInt(answerPageInput, 10);
                        if (Number.isFinite(parsed)) {
                          jumpToAnswerPage(parsed);
                        } else {
                          setAnswerPageInput(String(answerState.answerPage));
                        }
                      }}
                      className="flex items-center gap-1 text-xs font-mono-tabular text-[#62605A] dark:text-[#9A968C]"
                    >
                      <label htmlFor="reader-answer-page-input" className="sr-only">
                        Answer page number
                      </label>
                      <input
                        id="reader-answer-page-input"
                        data-testid="answer-page-input"
                        type="text"
                        inputMode="numeric"
                        value={answerPageInput}
                        onChange={(e) => setAnswerPageInput(e.target.value)}
                        onBlur={() => {
                          const parsed = Number.parseInt(answerPageInput, 10);
                          if (Number.isFinite(parsed)) {
                            jumpToAnswerPage(parsed);
                          } else {
                            setAnswerPageInput(String(answerState.answerPage));
                          }
                        }}
                        className="w-9 text-center rounded border border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#141413] text-[#1C1B18] dark:text-[#ECEAE4] py-0.5 text-xs"
                      />
                      <span className="whitespace-nowrap text-[11px]">/ {totalPages}</span>
                    </form>
                    <button
                      type="button"
                      disabled={answerState.answerPage >= totalPages}
                      onClick={() => jumpToAnswerPage(answerState.answerPage + 1)}
                      aria-label="Next answer page"
                      className="p-1 rounded text-[#62605A] dark:text-[#9A968C] hover:text-[#1C1B18] dark:hover:text-[#ECEAE4] hover:bg-black/5 dark:hover:bg-white/5 disabled:opacity-35 disabled:pointer-events-none"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={answerScale <= MIN_ZOOM}
                    onClick={() => setAnswerScale((s) => stepZoom(s, 'out'))}
                    aria-label="Zoom out answer page"
                    className="p-1 rounded text-[#62605A] dark:text-[#9A968C] hover:text-[#1C1B18] dark:hover:text-[#ECEAE4] disabled:opacity-35"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={answerScale >= MAX_ZOOM}
                    onClick={() => setAnswerScale((s) => stepZoom(s, 'in'))}
                    aria-label="Zoom in answer page"
                    className="p-1 rounded text-[#62605A] dark:text-[#9A968C] hover:text-[#1C1B18] dark:hover:text-[#ECEAE4] disabled:opacity-35"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={handleHideAnswerTab}
                    aria-label="Hide answers"
                    data-testid="hide-answers-pane-btn"
                    title="Hide answers (keeps this page saved)"
                    className="hidden lg:inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium text-[#62605A] dark:text-[#9A968C] hover:text-[#1C1B18] dark:hover:text-[#ECEAE4] hover:bg-black/5 dark:hover:bg-white/5 ml-1"
                  >
                    <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                    Hide
                  </button>
                </div>
              </div>

              <div
                ref={answerScrollRef}
                className="flex-1 overflow-auto studio-scroll px-3 sm:px-5 py-5 pb-24 sm:pb-10"
              >
                <div className="min-h-full w-fit min-w-full flex flex-col items-center justify-start gap-3">
                  <PdfPageCanvas
                    key={`${doc.id}-answer-p${answerState.answerPage}`}
                    pdfDoc={pdfHandle.doc}
                    docId={doc.id}
                    pageNumber={answerState.answerPage}
                    baseWidth={baseSize.w}
                    baseHeight={baseSize.h}
                    scale={answerScale}
                    annotations={activeAnnotations}
                    toolMode="select"
                    activeColor={activeColor}
                    selectedAnnotationId={null}
                    onAddAnnotation={noopAnnotation}
                    onDeleteAnnotation={noopAnnotation}
                    onSelectAnnotation={noopAnnotation}
                    forceRender
                    filterMode={filterMode}
                  />
                  {totalPages > 1 && (
                    <div className="no-print flex items-center gap-2 text-[11px] text-[#62605A] dark:text-[#9A968C]">
                      <button
                        type="button"
                        disabled={answerState.answerPage <= 1}
                        onClick={() => jumpToAnswerPage(answerState.answerPage - 1)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] px-2.5 py-1 font-medium text-[#1C1B18] dark:text-[#ECEAE4] disabled:opacity-40"
                      >
                        <ChevronLeft className="w-3 h-3" aria-hidden="true" />
                        Prev
                      </button>
                      <span className="font-mono-tabular">
                        Answer p.{answerState.answerPage} of {totalPages}
                      </span>
                      <button
                        type="button"
                        disabled={answerState.answerPage >= totalPages}
                        onClick={() => jumpToAnswerPage(answerState.answerPage + 1)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] px-2.5 py-1 font-medium text-[#1C1B18] dark:text-[#ECEAE4] disabled:opacity-40"
                      >
                        Next
                        <ChevronRight className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </section>
          )}
          </div>

          {thumbnailsOpen && pdfHandle && totalPages > 1 && (
            <ThumbnailStrip
              pdfDoc={pdfHandle.doc}
              docId={doc.id}
              currentPage={currentPage}
              totalPages={totalPages}
              bookmarks={doc.bookmarks}
              annotations={activeAnnotations}
              filterCss={activeFilterCss}
              onJumpToPage={jumpToPage}
              onClose={() => setThumbnailsOpen(false)}
            />
          )}
        </div>

        {/* Reading Filter Popover (Night / Sepia / High-Contrast for scanned PDFs) */}
        {filterMenuOpen && (
          <div
            role="dialog"
            aria-label="Reading filter presets"
            data-testid="reader-filter-popover"
            className={`no-print absolute top-3 left-3 right-3 sm:left-auto sm:w-[260px] z-40 rounded-xl border border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] shadow-xl p-3 space-y-2 ${
              sidebarOpen ? 'sm:right-[336px] lg:right-[400px]' : 'sm:right-4'
            }`}
          >
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-semibold text-[#1C1B18] dark:text-[#ECEAE4]">
                Scan reading filter
              </span>
              <button
                type="button"
                onClick={() => setFilterMenuOpen(false)}
                aria-label="Close filter menu"
                className="p-0.5 text-[#62605A] dark:text-[#9A968C] hover:text-[#1C1B18] dark:hover:text-[#ECEAE4]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="space-y-1">
              {READER_FILTER_ORDER.map((id) => {
                const preset = READER_FILTER_PRESETS[id];
                const active = filterMode === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setFilterMode(id)}
                    className={`w-full text-left px-3 py-2 rounded-lg border transition-colors ${
                      active
                        ? 'border-[#1B5E63] dark:border-[#5EB5BC] bg-[#1B5E63]/10 dark:bg-[#5EB5BC]/15'
                        : 'border-transparent hover:bg-[#F8F7F4] dark:hover:bg-[#242320]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-[#1C1B18] dark:text-[#ECEAE4]">
                        {preset.label}
                      </span>
                      {active && <Check className="w-3.5 h-3.5 text-[#1B5E63] dark:text-[#5EB5BC]" />}
                    </div>
                    <p className="text-[11px] text-[#62605A] dark:text-[#9A968C] mt-0.5">
                      {preset.hint}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* OCR Panel Overlay (anchored cleanly inside reader, left of sidebar when open) */}
        {ocrOpen && (
          <div
            role="dialog"
            aria-label="OCR text extraction"
            className={`no-print absolute top-3 left-3 right-3 sm:left-auto sm:w-[340px] z-40 rounded-xl border border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] shadow-xl p-4 space-y-3 ${
              sidebarOpen ? 'sm:right-[336px] lg:right-[400px]' : 'sm:right-4'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-semibold text-[#1C1B18] dark:text-[#ECEAE4]">
                  OCR · Page {currentPage}
                </h2>
                <p className="text-[11px] text-[#62605A] dark:text-[#9A968C]">
                  Extract searchable text from scanned or photo-based PDF pages.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  ocrAbortRef.current?.abort();
                  setOcrOpen(false);
                }}
                aria-label="Close OCR panel"
                className="p-1 text-[#62605A] dark:text-[#9A968C] hover:text-[#1C1B18] dark:hover:text-[#ECEAE4]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor="ocr-lang-select" className="text-[11px] font-medium text-[#62605A] dark:text-[#9A968C] shrink-0">
                Language
              </label>
              <select
                id="ocr-lang-select"
                value={ocrLang}
                disabled={ocrRunning}
                onChange={(e) => setOcrLang(e.target.value as OcrLanguage)}
                className="flex-1 rounded-lg border border-[#E5E3DC] dark:border-[#2E2C28] bg-[#F8F7F4] dark:bg-[#141413] px-2.5 py-1.5 text-xs text-[#1C1B18] dark:text-[#ECEAE4]"
              >
                <option value="eng+ben">English + Bangla (বাংলা)</option>
                <option value="eng">English</option>
                <option value="ben">Bangla (বাংলা)</option>
              </select>
            </div>

            <label className="flex items-center gap-2 text-[11px] text-[#62605A] dark:text-[#9A968C] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={ocrEnhanceScan}
                disabled={ocrRunning}
                onChange={(e) => setOcrEnhanceScan(e.target.checked)}
                className="rounded border-[#E5E3DC] accent-[#1B5E63]"
              />
              Enhance faint scan contrast & sharpen Bangla/English text
            </label>

            <label className="flex items-center gap-2 text-[11px] text-[#62605A] dark:text-[#9A968C] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoOcrWhileReading}
                onChange={(e) => setAutoOcrWhileReading(e.target.checked)}
                className="rounded border-[#E5E3DC] accent-[#1B5E63]"
              />
              Auto-index current page quietly while reading
            </label>

            {quietOcrPage !== null && !ocrRunning && (
              <div className="text-[11px] text-[#1B5E63] dark:text-[#5EB5BC]">
                Quietly indexing page {quietOcrPage} for search…
              </div>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={ocrRunning || !pdfHandle}
                onClick={handleRunOcr}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#1B5E63] hover:bg-[#14494D] disabled:opacity-50 text-white px-3 py-2 text-xs font-medium transition-colors"
              >
                {ocrRunning ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <ScanText className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                {ocrRunning ? 'Scanning…' : `Scan page ${currentPage}`}
              </button>
              {ocrRunning && (
                <button
                  type="button"
                  onClick={() => ocrAbortRef.current?.abort()}
                  className="rounded-lg border border-[#E5E3DC] dark:border-[#2E2C28] px-3 py-2 text-xs text-[#62605A] dark:text-[#9A968C]"
                >
                  Cancel
                </button>
              )}
            </div>

            {ocrRunning && ocrProgress && (
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] text-[#62605A] dark:text-[#9A968C]">
                  <span>{ocrProgress.status}</span>
                  <span className="font-mono-tabular">{ocrProgress.progress}%</span>
                </div>
                <div className="h-1.5 rounded-full bg-[#EFEDE8] dark:bg-[#2A2824] overflow-hidden">
                  <div
                    className="h-full bg-[#1B5E63] dark:bg-[#5EB5BC] transition-all"
                    style={{ width: `${ocrProgress.progress}%` }}
                  />
                </div>
              </div>
            )}

            {ocrError && (
              <p role="alert" className="text-xs text-[#8C2820] dark:text-[#F5A8A1] bg-[#B9382C]/5 dark:bg-[#B9382C]/15 rounded-lg px-3 py-2">
                {ocrError}
              </p>
            )}

            {ocrResultText && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px] text-[#62605A] dark:text-[#9A968C]">
                  <span>Indexed for offline search</span>
                  <span className="font-mono-tabular">
                    {ocrConfidence !== null ? `${ocrConfidence}%` : ''}
                    {ocrConfidence !== null && ocrElapsedMs !== null ? ' · ' : ''}
                    {ocrElapsedMs !== null ? `${(ocrElapsedMs / 1000).toFixed(1)}s` : ''}
                  </span>
                </div>
                <textarea
                  aria-label="Extracted OCR text"
                  rows={6}
                  value={ocrResultText}
                  onChange={(e) => setOcrResultText(e.target.value)}
                  className="w-full rounded-lg border border-[#E5E3DC] dark:border-[#2E2C28] bg-[#F8F7F4] dark:bg-[#141413] px-3 py-2 text-xs text-[#1C1B18] dark:text-[#ECEAE4] leading-relaxed resize-none"
                />
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleCopyOcr}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#E5E3DC] dark:border-[#2E2C28] px-2.5 py-1.5 text-xs text-[#1C1B18] dark:text-[#ECEAE4] hover:bg-[#F8F7F4] dark:hover:bg-[#242320]"
                  >
                    {ocrCopied ? <Check className="w-3.5 h-3.5 text-[#2F9E5D]" /> : <Copy className="w-3.5 h-3.5" />}
                    {ocrCopied ? 'Copied' : 'Copy'}
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveOcrAsNote}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#E5E3DC] dark:border-[#2E2C28] px-2.5 py-1.5 text-xs text-[#1C1B18] dark:text-[#ECEAE4] hover:bg-[#F8F7F4] dark:hover:bg-[#242320]"
                  >
                    <StickyNote className="w-3.5 h-3.5" />
                    Save as Note
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Notes & Bookmarks Side Panel (Drawer on mobile) */}
        {sidebarOpen && (
          <aside
            aria-label="Notes and bookmarks"
            className="no-print absolute sm:static inset-y-0 right-0 w-full sm:w-80 lg:w-96 border-l border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] flex flex-col z-30 shrink-0 shadow-lg sm:shadow-none"
          >
            <div className="shrink-0 h-12 px-3 border-b border-[#E5E3DC] dark:border-[#2E2C28] flex items-center justify-between gap-2">
              <div role="tablist" aria-label="Sidebar sections" className="flex items-center gap-1 h-full">
                <button
                  type="button"
                  role="tab"
                  aria-selected={sidebarTab === 'notes'}
                  onClick={() => setSidebarTab('notes')}
                  className={`h-full px-2.5 text-xs font-semibold border-b-2 transition-colors tabular-nums whitespace-nowrap ${
                    sidebarTab === 'notes'
                      ? 'border-[#1B5E63] dark:border-[#5EB5BC] text-[#1C1B18] dark:text-[#ECEAE4]'
                      : 'border-transparent text-[#62605A] dark:text-[#9A968C] hover:text-[#1C1B18] dark:hover:text-[#ECEAE4]'
                  }`}
                >
                  Notes · {activeAnnotations.length}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={sidebarTab === 'bookmarks'}
                  onClick={() => setSidebarTab('bookmarks')}
                  className={`h-full px-2.5 text-xs font-semibold border-b-2 transition-colors tabular-nums whitespace-nowrap ${
                    sidebarTab === 'bookmarks'
                      ? 'border-[#1B5E63] dark:border-[#5EB5BC] text-[#1C1B18] dark:text-[#ECEAE4]'
                      : 'border-transparent text-[#62605A] dark:text-[#9A968C] hover:text-[#1C1B18] dark:hover:text-[#ECEAE4]'
                  }`}
                >
                  Bookmarks · {sortedBookmarks.length}
                </button>
              </div>
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                aria-label="Close side panel"
                className="p-1.5 rounded text-[#62605A] dark:text-[#9A968C] hover:text-[#1C1B18] dark:hover:text-[#ECEAE4]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {sidebarTab === 'bookmarks' ? (
              <div className="flex-1 flex flex-col min-h-0">
                <div className="shrink-0 p-3 border-b border-[#E5E3DC] dark:border-[#2E2C28] bg-[#F8F7F4] dark:bg-[#161513]">
                  <button
                    type="button"
                    onClick={() => onToggleBookmark(doc.id, currentPage)}
                    className={`w-full inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                      currentBookmarked
                        ? 'border border-[#1B5E63]/35 text-[#1B5E63] dark:border-[#5EB5BC]/40 dark:text-[#5EB5BC] bg-white dark:bg-[#1D1C1A]'
                        : 'bg-[#1B5E63] hover:bg-[#14494D] text-white'
                    }`}
                  >
                    <Bookmark className="w-3.5 h-3.5" fill={currentBookmarked ? 'currentColor' : 'none'} />
                    {currentBookmarked ? `Remove bookmark on Page ${currentPage}` : `Bookmark Page ${currentPage}`}
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto studio-scroll divide-y divide-[#E5E3DC] dark:divide-[#2E2C28]">
                  {sortedBookmarks.length === 0 ? (
                    <div className="p-6 text-center text-xs text-[#62605A] dark:text-[#9A968C] leading-relaxed">
                      No bookmarks yet. Tap the bookmark icon in the reader bar (or press <kbd className="font-mono px-1 py-0.5 rounded border border-[#E5E3DC] dark:border-[#2E2C28]">B</kbd>) to pin key pages.
                    </div>
                  ) : (
                    sortedBookmarks.map((bm) => {
                      const isCurrent = bm.page === currentPage;
                      return (
                        <div
                          key={bm.page}
                          className={`px-4 py-3 space-y-2 transition-colors ${
                            isCurrent ? 'bg-[#F3F2EE] dark:bg-[#242320]' : 'hover:bg-[#F8F7F4] dark:hover:bg-[#21201E]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => jumpToPage(bm.page)}
                              className="inline-flex items-center gap-2 text-left min-w-0 flex-1"
                            >
                              <Bookmark
                                className="w-3.5 h-3.5 text-[#1B5E63] dark:text-[#5EB5BC] shrink-0"
                                fill="currentColor"
                              />
                              <span className="font-mono-tabular text-xs font-semibold text-[#1C1B18] dark:text-[#ECEAE4]">
                                Page {bm.page}
                              </span>
                              <span className="text-[11px] text-[#62605A] dark:text-[#9A968C] truncate">
                                {formatRelativeTime(bm.createdAt)}
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onRemoveBookmark(doc.id, bm.page)}
                              aria-label={`Remove bookmark for page ${bm.page}`}
                              className="p-1 text-[#62605A] dark:text-[#9A968C] hover:text-[#B9382C] dark:hover:text-[#F08A80]"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <input
                            type="text"
                            aria-label={`Label for page ${bm.page} bookmark`}
                            placeholder="Add label (e.g., Formula sheet)…"
                            value={bm.label || ''}
                            onChange={(e) => onUpdateBookmarkLabel(doc.id, bm.page, e.target.value)}
                            className="w-full rounded-md border border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] px-2.5 py-1.5 text-xs text-[#1C1B18] dark:text-[#ECEAE4] placeholder:text-[#8E8B84]"
                          />
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            ) : (
              <>
                {/* Active Annotation Editor */}
                {selectedAnn && (
                  <div className="shrink-0 p-4 border-b border-[#E5E3DC] dark:border-[#2E2C28] bg-[#F8F7F4] dark:bg-[#161513] space-y-3">
                    <div className="flex items-center justify-between text-xs text-[#62605A] dark:text-[#9A968C]">
                      <span className="font-mono-tabular">
                        Page {selectedAnn.page} · {selectedAnn.type}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => jumpToPage(selectedAnn.page)}
                          className="text-[#1B5E63] dark:text-[#5EB5BC] hover:underline"
                        >
                          Jump
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteAnnotation(selectedAnn.id);
                            setSelectedAnnId(null);
                          }}
                          aria-label="Delete selected annotation"
                          className="text-[#B9382C] dark:text-[#F08A80] hover:opacity-80"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div>
                      <label htmlFor="note-title-input" className="sr-only">
                        Note title
                      </label>
                      <input
                        id="note-title-input"
                        type="text"
                        placeholder="Title (optional)"
                        value={selectedAnn.title || ''}
                        onChange={(e) => handleUpdateSelected({ title: e.target.value })}
                        className="w-full rounded-md border border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] px-3 py-2 text-sm font-medium text-[#1C1B18] dark:text-[#ECEAE4] placeholder:text-[#8E8B84]"
                      />
                    </div>

                    <div>
                      <label htmlFor="note-body-input" className="sr-only">
                        Note content
                      </label>
                      <textarea
                        id="note-body-input"
                        rows={3}
                        placeholder="Add note text (searchable offline across books)…"
                        value={selectedAnn.content || ''}
                        onChange={(e) => handleUpdateSelected({ content: e.target.value })}
                        className="w-full rounded-md border border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] px-3 py-2 text-sm text-[#1C1B18] dark:text-[#ECEAE4] placeholder:text-[#8E8B84] resize-none leading-relaxed"
                      />
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        {COLOR_KEYS.map((ck) => (
                          <button
                            key={ck}
                            type="button"
                            aria-label={`Set annotation color to ${ANNOTATION_COLORS[ck].label}`}
                            onClick={() => handleUpdateSelected({ color: ck })}
                            className={`w-4 h-4 rounded-full ${ANNOTATION_COLORS[ck].dotClass} ${
                              selectedAnn.color === ck ? 'ring-2 ring-offset-1 ring-[#1B5E63]' : 'opacity-65'
                            }`}
                          />
                        ))}
                      </div>
                      <input
                        type="text"
                        aria-label="Tags (comma separated)"
                        placeholder="tags, comma…"
                        value={(selectedAnn.tags || []).join(', ')}
                        onChange={(e) =>
                          handleUpdateSelected({
                            tags: e.target.value
                              .split(',')
                              .map((t) => t.trim())
                              .filter(Boolean),
                          })
                        }
                        className="w-36 rounded border border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] px-2 py-1 text-[11px] text-[#1C1B18] dark:text-[#ECEAE4]"
                      />
                    </div>
                  </div>
                )}

                {/* List of all annotations on this PDF */}
                <div className="flex-1 overflow-y-auto studio-scroll divide-y divide-[#E5E3DC] dark:divide-[#2E2C28]">
                  {activeAnnotations.length === 0 ? (
                    <div className="p-6 text-center text-xs text-[#62605A] dark:text-[#9A968C] leading-relaxed">
                      No marks yet. Choose Highlight, Ink, or Note in the toolbar and tap anywhere on a page.
                    </div>
                  ) : (
                    activeAnnotations.map((ann) => {
                      const isSel = selectedAnnId === ann.id;
                      const c = ANNOTATION_COLORS[ann.color] || ANNOTATION_COLORS.amber;
                      return (
                        <button
                          key={ann.id}
                          type="button"
                          onClick={() => {
                            setSelectedAnnId(ann.id);
                            jumpToPage(ann.page);
                          }}
                          className={`w-full text-left px-4 py-3.5 transition-colors hover:bg-[#F8F7F4] dark:hover:bg-[#242320] ${
                            isSel ? 'bg-[#F3F2EE] dark:bg-[#242320]' : ''
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px] text-[#62605A] dark:text-[#9A968C]">
                            <span className="inline-flex items-center gap-1.5 font-mono-tabular">
                              <span className={`w-2 h-2 rounded-full ${c.dotClass}`} aria-hidden="true" />
                              Page {ann.page} · {ann.type === 'ink' ? 'Ink' : ann.type === 'highlight' ? 'Highlight' : 'Note'}
                            </span>
                          </div>
                          <p className="mt-1 text-sm font-medium text-[#1C1B18] dark:text-[#ECEAE4] truncate">
                            {ann.title || (ann.type === 'note' ? 'Untitled note' : ann.type === 'highlight' ? 'Highlighted region' : 'Freehand ink mark')}
                          </p>
                          {ann.content && (
                            <p className="mt-0.5 text-xs text-[#62605A] dark:text-[#9A968C] line-clamp-2 leading-relaxed">
                              {ann.content}
                            </p>
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
              </>
            )}
          </aside>
        )}
      </div>

      {/* Mobile Color Picker Popover (appears only on demand when tapping color dot) */}
      {showMobileColors && (
        <div
          role="group"
          aria-label="Choose mobile annotation color"
          className="no-print sm:hidden fixed bottom-16 right-3 z-40 flex items-center gap-2.5 rounded-full border border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] px-3.5 py-2 shadow-lg"
        >
          {COLOR_KEYS.map((key) => {
            const color = ANNOTATION_COLORS[key];
            const isSelected = activeColor === key;
            return (
              <button
                key={key}
                type="button"
                aria-label={`Color ${color.label}`}
                aria-pressed={isSelected}
                onClick={() => {
                  setActiveColor(key);
                  setShowMobileColors(false);
                }}
                className={`w-6 h-6 rounded-full ${color.dotClass} ${
                  isSelected ? 'ring-2 ring-offset-2 ring-[#1B5E63] dark:ring-[#5EB5BC]' : 'opacity-80'
                }`}
              />
            );
          })}
        </div>
      )}

      {/* Mobile Bottom Thumb-Zone Tool Strip (56px height — keeps sticky chrome <= 15% of 844px) */}
      <nav
        aria-label="Mobile annotation tools"
        className="no-print sm:hidden fixed bottom-0 left-0 right-0 z-30 h-14 pb-safe bg-white/95 dark:bg-[#1D1C1A]/95 backdrop-blur-md border-t border-[#E5E3DC] dark:border-[#2E2C28] grid grid-cols-6 items-center px-1"
      >
        {TOOL_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = toolMode === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={active}
              onClick={() => {
                setToolMode(item.id);
                if (item.id === 'select' || item.id === 'eraser') setShowMobileColors(false);
              }}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-lg transition-colors ${
                active
                  ? 'text-[#1B5E63] dark:text-[#5EB5BC] font-semibold'
                  : 'text-[#62605A] dark:text-[#9A968C]'
              }`}
            >
              <Icon className="w-4 h-4" aria-hidden="true" />
              <span className="text-[10px] leading-none">{item.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          aria-label="Choose annotation color"
          aria-expanded={showMobileColors}
          onClick={() => setShowMobileColors((s) => !s)}
          className="min-h-[44px] flex flex-col items-center justify-center gap-1 rounded-lg text-[#62605A] dark:text-[#9A968C]"
        >
          <span
            className={`w-4 h-4 rounded-full border border-[#1C1B18]/25 dark:border-white/30 ${ANNOTATION_COLORS[activeColor].dotClass}`}
            aria-hidden="true"
          />
          <span className="text-[10px] leading-none">Color</span>
        </button>
      </nav>
    </div>
  );
}
