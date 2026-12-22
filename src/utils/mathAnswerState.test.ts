import test from 'node:test';
import assert from 'node:assert/strict';
import {
  hideAnswerTab,
  loadAnswerTabState,
  revealAnswerTab,
  saveAnswerTabState,
  updateAnswerPage,
} from './mathAnswerState.ts';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
}

test('hide and reveal answer tab preserves the exact last viewed answer page', () => {
  const initial = { answerPage: 2, answerVisible: true };
  const moved = updateAnswerPage(initial, 148, 250);
  assert.equal(moved.answerPage, 148);
  assert.equal(moved.answerVisible, true);

  const hidden = hideAnswerTab(moved);
  assert.equal(hidden.answerVisible, false);
  assert.equal(hidden.answerPage, 148);

  const revealed = revealAnswerTab(hidden, 250);
  assert.equal(revealed.answerVisible, true);
  assert.equal(revealed.answerPage, 148);
});

test('updateAnswerPage and revealAnswerTab clamp out-of-range pages safely', () => {
  const base = { answerPage: 10, answerVisible: false };
  assert.equal(updateAnswerPage(base, -5, 20).answerPage, 1);
  assert.equal(updateAnswerPage(base, 999, 20).answerPage, 20);
  assert.equal(revealAnswerTab({ answerPage: 99, answerVisible: false }, 12).answerPage, 12);
});

test('saveAnswerTabState and loadAnswerTabState persist answer page per book across sessions', () => {
  const original = (globalThis as { localStorage?: Storage }).localStorage;
  (globalThis as { localStorage: Storage }).localStorage = createMemoryStorage();
  try {
    assert.deepEqual(loadAnswerTabState('math-1', 50), { answerPage: 2, answerVisible: false });
    assert.deepEqual(loadAnswerTabState('single-page', 1), { answerPage: 1, answerVisible: false });

    saveAnswerTabState('math-1', { answerPage: 37, answerVisible: false });
    saveAnswerTabState('math-2', { answerPage: 9, answerVisible: true });

    const reloaded1 = loadAnswerTabState('math-1', 50);
    assert.equal(reloaded1.answerPage, 37);
    assert.equal(reloaded1.answerVisible, false);
    assert.deepEqual(revealAnswerTab(reloaded1, 50), { answerPage: 37, answerVisible: true });

    const reloaded2 = loadAnswerTabState('math-2', 50);
    assert.equal(reloaded2.answerPage, 9);
    assert.equal(reloaded2.answerVisible, true);
  } finally {
    if (original) {
      (globalThis as { localStorage: Storage }).localStorage = original;
    } else {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    }
  }
});
