import { MAX_ZOOM, MIN_ZOOM, clampZoom } from './zoom';

export type ReaderFilterMode = 'normal' | 'sepia' | 'night' | 'contrast';

export interface ReaderFilterPreset {
  id: ReaderFilterMode;
  label: string;
  shortLabel: string;
  cssFilter: string;
  paperBgClass: string;
  hint: string;
}

export const READER_FILTER_PRESETS: Record<ReaderFilterMode, ReaderFilterPreset> = {
  normal: {
    id: 'normal',
    label: 'Original paper',
    shortLabel: 'Paper',
    cssFilter: 'none',
    paperBgClass: 'bg-white',
    hint: 'Unmodified PDF colors',
  },
  sepia: {
    id: 'sepia',
    label: 'Warm sepia',
    shortLabel: 'Sepia',
    cssFilter: 'sepia(0.32) brightness(0.97) contrast(1.04)',
    paperBgClass: 'bg-[#F6EEDB]',
    hint: 'Softer cream tone for long sessions',
  },
  night: {
    id: 'night',
    label: 'Night invert',
    shortLabel: 'Night',
    cssFilter: 'invert(0.91) hue-rotate(180deg) contrast(1.08) brightness(0.94)',
    paperBgClass: 'bg-[#1B1A18]',
    hint: 'Dark page for low-light reading',
  },
  contrast: {
    id: 'contrast',
    label: 'Scan contrast',
    shortLabel: 'Contrast',
    cssFilter: 'grayscale(0.28) contrast(1.34) brightness(1.04)',
    paperBgClass: 'bg-white',
    hint: 'Sharpens faint scanned text',
  },
};

export const READER_FILTER_ORDER: ReaderFilterMode[] = ['normal', 'sepia', 'night', 'contrast'];

export function isValidReaderFilter(value: unknown): value is ReaderFilterMode {
  return value === 'normal' || value === 'sepia' || value === 'night' || value === 'contrast';
}

export function getReaderFilterCss(mode: ReaderFilterMode): string {
  return READER_FILTER_PRESETS[mode]?.cssFilter || 'none';
}

export function computeReadingProgress(
  currentPage: number,
  totalPages: number
): { percent: number; clampedPage: number; label: string } {
  const safeTotal = Math.max(0, Math.floor(totalPages));
  if (safeTotal <= 0) {
    return { percent: 0, clampedPage: 1, label: '0%' };
  }
  const clampedPage = Math.max(1, Math.min(safeTotal, Math.floor(currentPage || 1)));
  const percent = safeTotal === 1 ? 100 : Math.round((clampedPage / safeTotal) * 100);
  return {
    percent: Math.max(0, Math.min(100, percent)),
    clampedPage,
    label: `${percent}%`,
  };
}

export function shouldShowResumePrompt(params: {
  savedLastPage: number;
  currentPage: number;
  totalPages: number;
  hasExplicitJump?: boolean;
}): boolean {
  const { savedLastPage, currentPage, totalPages, hasExplicitJump } = params;
  if (hasExplicitJump) return false;
  if (!Number.isFinite(savedLastPage) || savedLastPage <= 1) return false;
  if (totalPages > 0 && savedLastPage > totalPages) return false;
  return savedLastPage !== currentPage;
}

export function computePinchZoomScale(
  initialScale: number,
  initialDistance: number,
  currentDistance: number
): number {
  if (
    !Number.isFinite(initialScale) ||
    !Number.isFinite(initialDistance) ||
    !Number.isFinite(currentDistance) ||
    initialDistance <= 4 ||
    currentDistance <= 4
  ) {
    return clampZoom(initialScale || 1);
  }
  const ratio = currentDistance / initialDistance;
  return clampZoom(initialScale * ratio);
}

export function computeDoubleTapScale(currentScale: number, fitWidthScale: number): number {
  const baseFit = clampZoom(fitWidthScale || 1);
  const zoomedTarget = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(baseFit * 1.65 * 100) / 100));
  // If already zoomed in meaningfully past fit-to-width, return to fit-to-width
  if (currentScale >= baseFit * 1.25 || currentScale >= zoomedTarget - 0.08) {
    return baseFit;
  }
  return zoomedTarget;
}

export function getThumbnailWindow(
  currentPage: number,
  totalPages: number,
  windowSize = 15
): number[] {
  const total = Math.max(0, Math.floor(totalPages));
  if (total === 0) return [];
  const size = Math.max(1, Math.min(total, Math.floor(windowSize)));
  const clamped = Math.max(1, Math.min(total, Math.floor(currentPage || 1)));
  const half = Math.floor(size / 2);
  let start = clamped - half;
  let end = start + size - 1;
  if (start < 1) {
    start = 1;
    end = size;
  }
  if (end > total) {
    end = total;
    start = Math.max(1, total - size + 1);
  }
  const pages: number[] = [];
  for (let p = start; p <= end; p++) pages.push(p);
  return pages;
}
