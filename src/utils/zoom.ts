export const MIN_ZOOM = 0.4;
export const MAX_ZOOM = 3.0;
export const ZOOM_STEP = 0.15;

export function clampZoom(value: number): number {
  if (!Number.isFinite(value)) return 1;
  const clamped = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, value));
  return Number(clamped.toFixed(2));
}

export function stepZoom(
  current: number,
  direction: 'in' | 'out',
  step = ZOOM_STEP
): number {
  const delta = direction === 'in' ? step : -step;
  return clampZoom(current + delta);
}

export function computeFitToWidthScale(params: {
  containerWidth: number;
  pageWidth: number;
  horizontalPadding: number;
}): number {
  const { containerWidth, pageWidth, horizontalPadding } = params;
  if (!Number.isFinite(containerWidth) || !Number.isFinite(pageWidth) || pageWidth <= 0) {
    return 1;
  }
  const available = containerWidth - Math.max(0, horizontalPadding);
  if (available <= 60) {
    return MIN_ZOOM;
  }
  return clampZoom(available / pageWidth);
}

/**
 * Parses a user-entered zoom percentage string (e.g. "125", "125%", " 80 ").
 * Returns a normalized decimal scale clamped to [MIN_ZOOM, MAX_ZOOM], or null if invalid.
 */
export function parseZoomInput(raw: string): number | null {
  const cleaned = raw.trim().replace(/%$/, '').trim();
  if (!cleaned || !/^\d+(\.\d+)?$/.test(cleaned)) {
    return null;
  }
  const pct = Number.parseFloat(cleaned);
  if (!Number.isFinite(pct) || pct <= 0) {
    return null;
  }
  return clampZoom(pct / 100);
}
