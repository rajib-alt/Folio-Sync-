import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ARROW_SCROLL_STEP_X,
  ARROW_SCROLL_STEP_Y,
  DOUBLE_PRESS_WINDOW_MS,
  resolveReaderArrowAction,
} from './readerKeyboard';

const IDLE = { key: null, at: 0 } as const;

test('ArrowUp and ArrowDown scroll vertically when vertical overflow exists', () => {
  const down = resolveReaderArrowAction({
    key: 'ArrowDown',
    viewMode: 'page',
    repeat: false,
    shiftKey: false,
    now: 1000,
    canScrollX: false,
    canScrollY: true,
    lastArrowPress: IDLE,
  });
  assert.equal(down.action, 'scroll');
  assert.equal(down.dy, ARROW_SCROLL_STEP_Y);
  assert.equal(down.dx, 0);

  const upShift = resolveReaderArrowAction({
    key: 'ArrowUp',
    viewMode: 'page',
    repeat: false,
    shiftKey: true,
    now: 1100,
    canScrollX: true,
    canScrollY: true,
    lastArrowPress: IDLE,
  });
  assert.equal(upShift.action, 'scroll');
  assert.ok(upShift.dy < -ARROW_SCROLL_STEP_Y);

  const noOverflow = resolveReaderArrowAction({
    key: 'ArrowDown',
    viewMode: 'page',
    repeat: false,
    shiftKey: false,
    now: 1200,
    canScrollX: false,
    canScrollY: false,
    lastArrowPress: IDLE,
  });
  assert.equal(noOverflow.action, 'ignore');
});

test('Zoomed-in horizontal ArrowLeft/ArrowRight pan on single press and turn page on double press', () => {
  const first = resolveReaderArrowAction({
    key: 'ArrowRight',
    viewMode: 'page',
    repeat: false,
    shiftKey: false,
    now: 1000,
    canScrollX: true,
    canScrollY: true,
    lastArrowPress: IDLE,
  });
  assert.equal(first.action, 'scroll');
  assert.equal(first.dx, ARROW_SCROLL_STEP_X);
  assert.deepEqual(first.nextLastArrowPress, { key: 'ArrowRight', at: 1000 });

  // Auto-repeat while holding key must keep panning, never turn page
  const held = resolveReaderArrowAction({
    key: 'ArrowRight',
    viewMode: 'page',
    repeat: true,
    shiftKey: false,
    now: 1100,
    canScrollX: true,
    canScrollY: true,
    lastArrowPress: first.nextLastArrowPress,
  });
  assert.equal(held.action, 'scroll');
  assert.equal(held.dx, ARROW_SCROLL_STEP_X);

  // Double press within window turns page and resets state
  const second = resolveReaderArrowAction({
    key: 'ArrowRight',
    viewMode: 'page',
    repeat: false,
    shiftKey: false,
    now: 1000 + DOUBLE_PRESS_WINDOW_MS - 40,
    canScrollX: true,
    canScrollY: true,
    lastArrowPress: first.nextLastArrowPress,
  });
  assert.equal(second.action, 'turn-page');
  assert.equal(second.direction, 'next');
  assert.deepEqual(second.nextLastArrowPress, IDLE);

  // Opposite arrow key pans left instead of turning page
  const opposite = resolveReaderArrowAction({
    key: 'ArrowLeft',
    viewMode: 'page',
    repeat: false,
    shiftKey: false,
    now: 1100,
    canScrollX: true,
    canScrollY: true,
    lastArrowPress: first.nextLastArrowPress,
  });
  assert.equal(opposite.action, 'scroll');
  assert.equal(opposite.dx, -ARROW_SCROLL_STEP_X);

  // Slow second press beyond window pans again instead of turning page
  const slow = resolveReaderArrowAction({
    key: 'ArrowRight',
    viewMode: 'page',
    repeat: false,
    shiftKey: false,
    now: 1000 + DOUBLE_PRESS_WINDOW_MS + 100,
    canScrollX: true,
    canScrollY: true,
    lastArrowPress: first.nextLastArrowPress,
  });
  assert.equal(slow.action, 'scroll');
});

test('When page fits horizontally, single ArrowLeft/ArrowRight turns page immediately', () => {
  const right = resolveReaderArrowAction({
    key: 'ArrowRight',
    viewMode: 'page',
    repeat: false,
    shiftKey: false,
    now: 1000,
    canScrollX: false,
    canScrollY: true,
    lastArrowPress: IDLE,
  });
  assert.equal(right.action, 'turn-page');
  assert.equal(right.direction, 'next');

  const left = resolveReaderArrowAction({
    key: 'ArrowLeft',
    viewMode: 'page',
    repeat: false,
    shiftKey: false,
    now: 1200,
    canScrollX: false,
    canScrollY: false,
    lastArrowPress: IDLE,
  });
  assert.equal(left.action, 'turn-page');
  assert.equal(left.direction, 'prev');
});

test('PageUp and PageDown always turn pages in page mode even when zoomed in', () => {
  const pd = resolveReaderArrowAction({
    key: 'PageDown',
    viewMode: 'page',
    repeat: false,
    shiftKey: false,
    now: 1000,
    canScrollX: true,
    canScrollY: true,
    lastArrowPress: IDLE,
  });
  assert.equal(pd.action, 'turn-page');
  assert.equal(pd.direction, 'next');

  const pu = resolveReaderArrowAction({
    key: 'PageUp',
    viewMode: 'scroll',
    repeat: false,
    shiftKey: false,
    now: 1000,
    canScrollX: true,
    canScrollY: true,
    lastArrowPress: IDLE,
  });
  assert.equal(pu.action, 'ignore');
});
