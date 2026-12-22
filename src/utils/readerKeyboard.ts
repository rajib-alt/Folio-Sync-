export type HorizontalArrowKey = 'ArrowLeft' | 'ArrowRight';

export interface ArrowPressState {
  key: HorizontalArrowKey | null;
  at: number;
}

export interface ResolveArrowInput {
  key: string;
  viewMode: 'page' | 'scroll';
  repeat: boolean;
  shiftKey: boolean;
  now: number;
  canScrollX: boolean;
  canScrollY: boolean;
  lastArrowPress: ArrowPressState;
}

export interface ResolveArrowResult {
  action: 'scroll' | 'turn-page' | 'ignore';
  dx: number;
  dy: number;
  direction?: 'next' | 'prev';
  nextLastArrowPress: ArrowPressState;
}

export const DOUBLE_PRESS_WINDOW_MS = 380;
export const ARROW_SCROLL_STEP_X = 140;
export const ARROW_SCROLL_STEP_Y = 120;
export const SHIFT_SCROLL_MULTIPLIER = 2.2;

/**
 * Resolves arrow & PageUp/PageDown keys inside ReaderView:
 * - ArrowUp / ArrowDown always scroll vertically when vertical overflow exists.
 * - When zoomed in horizontally (canScrollX), single ArrowLeft / ArrowRight pans sideways,
 *   while a quick double-press of the same arrow key (non-repeat) turns the page.
 * - When the page fits horizontally (!canScrollX) in page mode, single ArrowLeft / ArrowRight
 *   turns the page immediately.
 * - PageUp / PageDown always turn pages in page mode.
 */
export function resolveReaderArrowAction(input: ResolveArrowInput): ResolveArrowResult {
  const { key, viewMode, repeat, shiftKey, now, canScrollX, canScrollY, lastArrowPress } = input;
  const mult = shiftKey ? SHIFT_SCROLL_MULTIPLIER : 1;
  const stepX = Math.round(ARROW_SCROLL_STEP_X * mult);
  const stepY = Math.round(ARROW_SCROLL_STEP_Y * mult);

  if (key === 'ArrowDown' || key === 'ArrowUp') {
    if (!canScrollY) {
      return { action: 'ignore', dx: 0, dy: 0, nextLastArrowPress: lastArrowPress };
    }
    return {
      action: 'scroll',
      dx: 0,
      dy: key === 'ArrowDown' ? stepY : -stepY,
      nextLastArrowPress: { key: null, at: 0 },
    };
  }

  if (key === 'PageDown' || key === 'PageUp') {
    if (viewMode !== 'page') {
      return { action: 'ignore', dx: 0, dy: 0, nextLastArrowPress: lastArrowPress };
    }
    return {
      action: 'turn-page',
      dx: 0,
      dy: 0,
      direction: key === 'PageDown' ? 'next' : 'prev',
      nextLastArrowPress: { key: null, at: 0 },
    };
  }

  if (key === 'ArrowLeft' || key === 'ArrowRight') {
    if (viewMode === 'scroll') {
      if (!canScrollX) {
        return { action: 'ignore', dx: 0, dy: 0, nextLastArrowPress: lastArrowPress };
      }
      return {
        action: 'scroll',
        dx: key === 'ArrowRight' ? stepX : -stepX,
        dy: 0,
        nextLastArrowPress: { key: null, at: 0 },
      };
    }

    // Page mode: when horizontally zoomed in, single press pans; double press turns page
    if (canScrollX) {
      const isDoublePress =
        !repeat &&
        lastArrowPress.key === key &&
        now - lastArrowPress.at <= DOUBLE_PRESS_WINDOW_MS;

      if (isDoublePress) {
        return {
          action: 'turn-page',
          dx: 0,
          dy: 0,
          direction: key === 'ArrowRight' ? 'next' : 'prev',
          nextLastArrowPress: { key: null, at: 0 },
        };
      }

      return {
        action: 'scroll',
        dx: key === 'ArrowRight' ? stepX : -stepX,
        dy: 0,
        // Ignore auto-repeat events so holding down the arrow key pans smoothly without flipping
        nextLastArrowPress: repeat ? lastArrowPress : { key, at: now },
      };
    }

    // Fits horizontally: single press turns page immediately
    return {
      action: 'turn-page',
      dx: 0,
      dy: 0,
      direction: key === 'ArrowRight' ? 'next' : 'prev',
      nextLastArrowPress: { key: null, at: 0 },
    };
  }

  return { action: 'ignore', dx: 0, dy: 0, nextLastArrowPress: lastArrowPress };
}
