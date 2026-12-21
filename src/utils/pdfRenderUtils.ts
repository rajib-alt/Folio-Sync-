export interface CanvasRenderGeometry {
  canvasWidth: number;
  canvasHeight: number;
  cssWidth: number;
  cssHeight: number;
  outputScale: number;
  /** Passed to PDF.js `page.render({ transform })` instead of pre-calling `ctx.setTransform`. */
  transform: [number, number, number, number, number, number] | undefined;
}

const DEFAULT_MAX_CANVAS_AREA = 16 * 1024 * 1024; // 16M px safe across desktop, Android & iOS
const DEFAULT_MAX_CANVAS_DIM = 8192;

/**
 * Computes safe backing-store dimensions and PDF.js render transform for high-DPI
 * displays and large scanned pages without leaving unpainted margins or exceeding
 * browser GPU texture limits.
 */
export function computeCanvasRenderGeometry(params: {
  viewportWidth: number;
  viewportHeight: number;
  devicePixelRatio?: number;
  maxDpr?: number;
  maxArea?: number;
  maxDimension?: number;
}): CanvasRenderGeometry {
  const {
    viewportWidth,
    viewportHeight,
    devicePixelRatio = 1,
    maxDpr = 2,
    maxArea = DEFAULT_MAX_CANVAS_AREA,
    maxDimension = DEFAULT_MAX_CANVAS_DIM,
  } = params;

  const safeW = Math.max(1, viewportWidth);
  const safeH = Math.max(1, viewportHeight);
  const baseDpr = Math.min(Math.max(1, Number.isFinite(devicePixelRatio) ? devicePixelRatio : 1), maxDpr);

  const rawW = safeW * baseDpr;
  const rawH = safeH * baseDpr;

  let clampFactor = 1;
  if (rawW * rawH > maxArea) {
    clampFactor = Math.min(clampFactor, Math.sqrt(maxArea / (rawW * rawH)));
  }
  if (rawW > maxDimension) {
    clampFactor = Math.min(clampFactor, maxDimension / rawW);
  }
  if (rawH > maxDimension) {
    clampFactor = Math.min(clampFactor, maxDimension / rawH);
  }

  const outputScale = baseDpr * clampFactor;
  const canvasWidth = Math.max(1, Math.floor(safeW * outputScale));
  const canvasHeight = Math.max(1, Math.floor(safeH * outputScale));
  const cssWidth = Math.max(1, Math.floor(safeW));
  const cssHeight = Math.max(1, Math.floor(safeH));
  const transform: [number, number, number, number, number, number] | undefined =
    Math.abs(outputScale - 1) > 0.001 ? [outputScale, 0, 0, outputScale, 0, 0] : undefined;

  return {
    canvasWidth,
    canvasHeight,
    cssWidth,
    cssHeight,
    outputScale,
    transform,
  };
}
