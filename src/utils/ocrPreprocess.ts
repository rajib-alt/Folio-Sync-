/**
 * Pure image preprocessing helpers for scanned/photo PDF pages (especially Bangla & English)
 * before sending pixels to Tesseract.js. Works identically in browser and Node unit tests.
 */

export function preprocessPixelsForOcr(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  options?: { enhanceContrast?: boolean; sharpen?: boolean }
): Uint8ClampedArray {
  const enhanceContrast = options?.enhanceContrast ?? true;
  const sharpen = options?.sharpen ?? true;
  const pixelCount = Math.max(0, Math.floor(width * height));
  const out = new Uint8ClampedArray(rgba.length);
  if (pixelCount === 0 || rgba.length < pixelCount * 4) return out;

  // Step 1: Convert to perceptual luminance & build histogram for auto-level stretch
  const gray = new Float32Array(pixelCount);
  const hist = new Uint32Array(256);
  for (let i = 0; i < pixelCount; i++) {
    const idx = i * 4;
    const lum = Math.round(0.299 * rgba[idx] + 0.587 * rgba[idx + 1] + 0.114 * rgba[idx + 2]);
    gray[i] = lum;
    hist[lum < 0 ? 0 : lum > 255 ? 255 : lum]++;
  }

  let lo = 0;
  let hi = 255;
  if (enhanceContrast) {
    const lowTarget = Math.max(1, Math.floor(pixelCount * 0.02));
    const highTarget = Math.max(1, Math.floor(pixelCount * 0.96));
    let acc = 0;
    for (let v = 0; v < 256; v++) {
      acc += hist[v];
      if (acc >= lowTarget) {
        lo = v;
        break;
      }
    }
    acc = 0;
    for (let v = 0; v < 256; v++) {
      acc += hist[v];
      if (acc >= highTarget) {
        hi = v;
        break;
      }
    }
    // Keep contrast stretch conservative so clean digital pages aren't distorted
    if (hi - lo < 24) {
      lo = 0;
      hi = 255;
    }
  }

  const range = Math.max(1, hi - lo);
  const stretched = new Float32Array(pixelCount);
  for (let i = 0; i < pixelCount; i++) {
    let norm = enhanceContrast ? ((gray[i] - lo) * 255) / range : gray[i];
    if (norm < 0) norm = 0;
    if (norm > 255) norm = 255;
    // Soft S-curve push: brightens off-white phone-scan paper and darkens faint ink strokes
    if (enhanceContrast) {
      if (norm > 205) {
        norm = Math.min(255, norm + (norm - 205) * 0.45);
      } else if (norm < 120) {
        norm = Math.max(0, norm - (120 - norm) * 0.25);
      }
    }
    stretched[i] = norm;
  }

  // Step 2: Light 3x3 unsharp kernel to crisp up Bangla matra lines & serif stems
  const applySharpen = sharpen && width >= 3 && height >= 3;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      let val = stretched[i];
      if (applySharpen && x > 0 && x < width - 1 && y > 0 && y < height - 1) {
        const center = stretched[i] * 5;
        const neighbors =
          stretched[i - 1] + stretched[i + 1] + stretched[i - width] + stretched[i + width];
        const sharp = center - neighbors;
        // Blend 35% sharp edge with 65% original to avoid amplifying camera grain
        val = val * 0.65 + sharp * 0.35;
      }
      const byte = Math.max(0, Math.min(255, Math.round(val)));
      const idx = i * 4;
      out[idx] = byte;
      out[idx + 1] = byte;
      out[idx + 2] = byte;
      out[idx + 3] = 255;
    }
  }

  return out;
}

/**
 * Cleans OCR output while preserving Bangla (U+0980–U+09FF) and English characters.
 */
export function cleanOcrText(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) =>
      line
        // Drop stray scan-border pipe/underscore runs at start/end of lines
        .replace(/^[|\s_~`•·]{1,2}\s+(?=\S)/, '')
        .replace(/\s+[|]{1,2}$/, '')
        .replace(/[ \t]{2,}/g, ' ')
        .trimEnd()
    )
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
