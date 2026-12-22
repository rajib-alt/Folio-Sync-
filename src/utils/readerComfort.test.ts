import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDoubleTapScale,
  computePinchZoomScale,
  computeReadingProgress,
  getReaderFilterCss,
  getThumbnailWindow,
  isValidReaderFilter,
  shouldShowResumePrompt,
} from './readerComfort.ts';

test('reader filter presets and validation work', () => {
  assert.equal(isValidReaderFilter('normal'), true);
  assert.equal(isValidReaderFilter('sepia'), true);
  assert.equal(isValidReaderFilter('night'), true);
  assert.equal(isValidReaderFilter('contrast'), true);
  assert.equal(isValidReaderFilter('neon'), false);
  assert.equal(getReaderFilterCss('normal'), 'none');
  assert.match(getReaderFilterCss('night'), /invert/);
  assert.match(getReaderFilterCss('contrast'), /contrast/);
});

test('computeReadingProgress clamps bounds accurately', () => {
  assert.deepEqual(computeReadingProgress(1, 0), { percent: 0, clampedPage: 1, label: '0%' });
  assert.deepEqual(computeReadingProgress(1, 1), { percent: 100, clampedPage: 1, label: '100%' });
  assert.deepEqual(computeReadingProgress(50, 200), { percent: 25, clampedPage: 50, label: '25%' });
  assert.deepEqual(computeReadingProgress(999, 265), { percent: 100, clampedPage: 265, label: '100%' });
});

test('shouldShowResumePrompt only fires when saved page > 1 and differs', () => {
  assert.equal(
    shouldShowResumePrompt({ savedLastPage: 12, currentPage: 1, totalPages: 265 }),
    true
  );
  assert.equal(
    shouldShowResumePrompt({ savedLastPage: 1, currentPage: 1, totalPages: 265 }),
    false
  );
  assert.equal(
    shouldShowResumePrompt({ savedLastPage: 12, currentPage: 12, totalPages: 265 }),
    false
  );
  assert.equal(
    shouldShowResumePrompt({ savedLastPage: 12, currentPage: 1, totalPages: 265, hasExplicitJump: true }),
    false
  );
});

test('pinch and double-tap zoom clamp cleanly', () => {
  assert.equal(computePinchZoomScale(1.0, 100, 150), 1.5);
  assert.equal(computePinchZoomScale(2.0, 100, 300), 3.0); // MAX_ZOOM
  assert.equal(computePinchZoomScale(0.6, 200, 40), 0.4); // MIN_ZOOM
  const zoomed = computeDoubleTapScale(0.9, 0.9);
  assert.ok(zoomed > 1.3);
  const backToFit = computeDoubleTapScale(zoomed, 0.9);
  assert.equal(backToFit, 0.9);
});

test('getThumbnailWindow centers smoothly inside large books', () => {
  assert.deepEqual(getThumbnailWindow(1, 5, 15), [1, 2, 3, 4, 5]);
  const mid = getThumbnailWindow(100, 265, 9);
  assert.deepEqual(mid, [96, 97, 98, 99, 100, 101, 102, 103, 104]);
  const end = getThumbnailWindow(264, 265, 5);
  assert.deepEqual(end, [261, 262, 263, 264, 265]);
});
