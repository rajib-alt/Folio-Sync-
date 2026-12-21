import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_ZOOM,
  MIN_ZOOM,
  clampZoom,
  computeFitToWidthScale,
  parseZoomInput,
  stepZoom,
} from './zoom';

test('clampZoom bounds scale between MIN_ZOOM and MAX_ZOOM', () => {
  assert.equal(clampZoom(0.1), MIN_ZOOM);
  assert.equal(clampZoom(5), MAX_ZOOM);
  assert.equal(clampZoom(1.236), 1.24);
  assert.equal(clampZoom(Number.NaN), 1);
});

test('stepZoom increments and decrements safely within bounds', () => {
  assert.equal(stepZoom(1.0, 'in'), 1.15);
  assert.equal(stepZoom(1.0, 'out'), 0.85);
  assert.equal(stepZoom(MAX_ZOOM, 'in'), MAX_ZOOM);
  assert.equal(stepZoom(MIN_ZOOM, 'out'), MIN_ZOOM);
});

test('computeFitToWidthScale fits page width accounting for horizontal padding', () => {
  assert.equal(
    computeFitToWidthScale({ containerWidth: 964, pageWidth: 600, horizontalPadding: 64 }),
    1.5
  );
  assert.equal(
    computeFitToWidthScale({ containerWidth: 390, pageWidth: 595, horizontalPadding: 24 }),
    0.62
  );
  assert.equal(
    computeFitToWidthScale({ containerWidth: 2500, pageWidth: 500, horizontalPadding: 64 }),
    MAX_ZOOM
  );
  assert.equal(
    computeFitToWidthScale({ containerWidth: 40, pageWidth: 600, horizontalPadding: 24 }),
    MIN_ZOOM
  );
});

test('parseZoomInput parses percentage strings and rejects invalid input', () => {
  assert.equal(parseZoomInput('125'), 1.25);
  assert.equal(parseZoomInput(' 85% '), 0.85);
  assert.equal(parseZoomInput('500'), MAX_ZOOM);
  assert.equal(parseZoomInput('10'), MIN_ZOOM);
  assert.equal(parseZoomInput(''), null);
  assert.equal(parseZoomInput('abc'), null);
  assert.equal(parseZoomInput('-50'), null);
  assert.equal(parseZoomInput('0'), null);
});
