export interface AnswerTabState {
  /** Last viewed page number in the Answer pane/tab (1-indexed). */
  answerPage: number;
  /** Whether the Answer pane/tab is currently revealed. */
  answerVisible: boolean;
}

const STORAGE_KEY = 'foliosync.answerTab.v1';

type AnswerTabStore = Record<string, AnswerTabState>;

function clampPage(page: number, totalPages: number): number {
  const safePage = Number.isFinite(page) ? Math.floor(page) : 1;
  const maxPage = Number.isFinite(totalPages) && totalPages > 0 ? Math.floor(totalPages) : 1;
  return Math.max(1, Math.min(maxPage, safePage));
}

function readStore(): AnswerTabStore {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as AnswerTabStore;
  } catch {
    return {};
  }
}

function writeStore(store: AnswerTabStore): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // ignore storage quota errors
  }
}

/**
 * Loads the persisted Answer tab state for a document.
 * Defaults to hidden on page 1 (or page 2 if totalPages >= 2 and never set before).
 */
export function loadAnswerTabState(docId: string, totalPages: number): AnswerTabState {
  const store = readStore();
  const saved = store[docId];
  if (saved && typeof saved === 'object') {
    const page =
      typeof saved.answerPage === 'number' ? clampPage(saved.answerPage, totalPages) : 1;
    return {
      answerPage: page,
      answerVisible: Boolean(saved.answerVisible),
    };
  }
  return {
    answerPage: totalPages >= 2 ? 2 : 1,
    answerVisible: false,
  };
}

export function saveAnswerTabState(docId: string, state: AnswerTabState): void {
  if (!docId) return;
  const store = readStore();
  store[docId] = {
    answerPage: Math.max(1, Math.floor(state.answerPage || 1)),
    answerVisible: Boolean(state.answerVisible),
  };
  writeStore(store);
}

/** Hides the Answer tab/pane while preserving its exact last-viewed page. */
export function hideAnswerTab(prev: AnswerTabState): AnswerTabState {
  return {
    answerPage: Math.max(1, Math.floor(prev.answerPage || 1)),
    answerVisible: false,
  };
}

/** Reveals the Answer tab/pane on the exact page saved when it was last hidden. */
export function revealAnswerTab(prev: AnswerTabState, totalPages: number): AnswerTabState {
  return {
    answerPage: clampPage(prev.answerPage, totalPages),
    answerVisible: true,
  };
}

/** Updates the Answer tab/pane page independently of the Questions page. */
export function updateAnswerPage(
  prev: AnswerTabState,
  nextPage: number,
  totalPages: number
): AnswerTabState {
  return {
    ...prev,
    answerPage: clampPage(nextPage, totalPages),
  };
}
