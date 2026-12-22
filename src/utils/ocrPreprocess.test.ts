import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanOcrText, preprocessPixelsForOcr } from './ocrPreprocess.ts';

test('preprocessPixelsForOcr stretches faint scan contrast and keeps alpha opaque', () => {
  // 4x4 faint grey-on-off-white scan patch
  const w = 4;
  const h = 4;
  const input = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const v = i < 4 ? 110 : 210;
    input[i * 4] = v;
    input[i * 4 + 1] = v;
    input[i * 4 + 2] = v;
    input[i * 4 + 3] = 255;
  }
  const out = preprocessPixelsForOcr(input, w, h, { enhanceContrast: true, sharpen: false });
  // Dark text should become noticeably darker and paper noticeably brighter
  assert.ok(out[0] < 40, `Expected dark pixel < 40, got ${out[0]}`);
  assert.ok(out[15 * 4] > 235, `Expected light paper pixel > 235, got ${out[15 * 4]}`);
  assert.equal(out[3], 255);
});

test('cleanOcrText preserves Bangla and English while trimming border noise', () => {
  const raw = '| বাংলা ব্যাকরণ  অধ্যায় ১ |\n\n\n\nEnglish   Grammar   Notes\n_  Second line';
  const cleaned = cleanOcrText(raw);
  assert.equal(cleaned, 'বাংলা ব্যাকরণ অধ্যায় ১\n\nEnglish Grammar Notes\nSecond line');
});
