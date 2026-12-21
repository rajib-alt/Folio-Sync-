import test from 'node:test';
import assert from 'node:assert/strict';
import { computeCanvasRenderGeometry } from './pdfRenderUtils';

test('computeCanvasRenderGeometry returns transform matrix for fractional Windows DPR (1.25x)', () => {
  const geo = computeCanvasRenderGeometry({
    viewportWidth: 600,
    viewportHeight: 800,
    devicePixelRatio: 1.25,
    maxDpr: 2,
  });
  assert.equal(geo.cssWidth, 600);
  assert.equal(geo.cssHeight, 800);
  assert.equal(geo.canvasWidth, 750);
  assert.equal(geo.canvasHeight, 1000);
  assert.deepEqual(geo.transform, [1.25, 0, 0, 1.25, 0, 0]);
});

test('computeCanvasRenderGeometry omits transform at 1x DPR and caps high DPR at maxDpr', () => {
  const oneX = computeCanvasRenderGeometry({
    viewportWidth: 500,
    viewportHeight: 700,
    devicePixelRatio: 1,
    maxDpr: 2,
  });
  assert.equal(oneX.transform, undefined);
  assert.equal(oneX.canvasWidth, 500);
  assert.equal(oneX.canvasHeight, 700);

  const retina = computeCanvasRenderGeometry({
    viewportWidth: 500,
    viewportHeight: 700,
    devicePixelRatio: 3,
    maxDpr: 2,
  });
  assert.equal(retina.outputScale, 2);
  assert.equal(retina.canvasWidth, 1000);
  assert.equal(retina.canvasHeight, 1400);
  assert.deepEqual(retina.transform, [2, 0, 0, 2, 0, 0]);
});

test('computeCanvasRenderGeometry clamps huge scanned pages within GPU area and edge limits', () => {
  const huge = computeCanvasRenderGeometry({
    viewportWidth: 3000,
    viewportHeight: 4000,
    devicePixelRatio: 2,
    maxDpr: 2,
    maxArea: 16 * 1024 * 1024,
  });
  assert.ok(huge.canvasWidth * huge.canvasHeight <= 16 * 1024 * 1024);
  assert.ok(huge.transform && huge.transform[0] < 2);

  const wide = computeCanvasRenderGeometry({
    viewportWidth: 6000,
    viewportHeight: 400,
    devicePixelRatio: 2,
    maxDimension: 8192,
  });
  assert.ok(wide.canvasWidth <= 8192);
});
