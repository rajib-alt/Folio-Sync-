import type { LibrarySubject } from '../types';
import type { NotebookItem } from './notebook';

export type FlashcardRating = 'again' | 'hard' | 'good' | 'easy';

export interface FlashcardItem {
  id: string;
  docId: string;
  docTitle: string;
  subject: LibrarySubject;
  page: number;
  kind: NotebookItem['kind'];
  prompt: string;
  answer: string;
  annotationId?: string;
}

export interface FlashcardReviewState {
  intervalDays: number;
  repetitions: number;
  ease: number;
  dueAt: number;
  lastReviewedAt: number;
}

export type FlashcardProgressMap = Record<string, FlashcardReviewState>;

const FLASHCARD_STORAGE_KEY = 'foliosync.flashcardProgress.v1';
const DAY_MS = 24 * 60 * 60 * 1000;

export function buildFlashcardsFromNotebook(items: NotebookItem[]): FlashcardItem[] {
  const cards: FlashcardItem[] = [];
  for (const item of items) {
    if (item.kind === 'highlight' && !item.body.trim()) continue;
    // Skip empty generic highlights that carry no study prompt/answer text
    if (
      item.kind === 'highlight' &&
      item.title === `Highlight on Page ${item.page}` &&
      item.body === 'Highlighted passage in book'
    ) {
      continue;
    }

    let prompt = item.title;
    let answer = item.body;
    if (item.kind === 'note' && item.title === `Note on Page ${item.page}` && item.body) {
      const firstLine = item.body.split('\n')[0].trim();
      prompt = firstLine.length > 90 ? `${firstLine.slice(0, 87)}…` : firstLine;
      answer = item.body;
    } else if (item.kind === 'bookmark') {
      prompt = `Recall key idea · ${item.docTitle} (Page ${item.page})`;
      answer = item.title;
    } else if (!answer) {
      answer = `Review Page ${item.page} in ${item.docTitle}.`;
    }

    cards.push({
      id: item.id,
      docId: item.docId,
      docTitle: item.docTitle,
      subject: item.subject,
      page: item.page,
      kind: item.kind,
      prompt,
      answer,
      annotationId: item.annotationId,
    });
  }
  return cards;
}

export function loadFlashcardProgress(): FlashcardProgressMap {
  try {
    const raw = localStorage.getItem(FLASHCARD_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as FlashcardProgressMap) : {};
  } catch {
    return {};
  }
}

export function persistFlashcardProgress(map: FlashcardProgressMap): void {
  try {
    localStorage.setItem(FLASHCARD_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

export function rateFlashcard(
  prev: FlashcardReviewState | undefined,
  rating: FlashcardRating,
  now = Date.now()
): FlashcardReviewState {
  const baseEase = prev?.ease ?? 2.5;
  const baseReps = prev?.repetitions ?? 0;
  const baseInterval = prev?.intervalDays ?? 1;

  if (rating === 'again') {
    return {
      intervalDays: 0,
      repetitions: 0,
      ease: Math.max(1.3, Number((baseEase - 0.2).toFixed(2))),
      dueAt: now,
      lastReviewedAt: now,
    };
  }

  if (rating === 'hard') {
    const nextInterval = baseReps === 0 ? 1 : Math.max(1, Math.round(baseInterval * 1.2));
    return {
      intervalDays: nextInterval,
      repetitions: baseReps + 1,
      ease: Math.max(1.3, Number((baseEase - 0.15).toFixed(2))),
      dueAt: now + nextInterval * DAY_MS,
      lastReviewedAt: now,
    };
  }

  if (rating === 'good') {
    const nextInterval =
      baseReps === 0 ? 1 : baseReps === 1 ? 3 : Math.max(2, Math.round(baseInterval * baseEase));
    return {
      intervalDays: nextInterval,
      repetitions: baseReps + 1,
      ease: baseEase,
      dueAt: now + nextInterval * DAY_MS,
      lastReviewedAt: now,
    };
  }

  // easy
  const nextInterval =
    baseReps === 0 ? 4 : Math.max(4, Math.round(baseInterval * baseEase * 1.3));
  return {
    intervalDays: nextInterval,
    repetitions: baseReps + 1,
    ease: Math.min(3.0, Number((baseEase + 0.15).toFixed(2))),
    dueAt: now + nextInterval * DAY_MS,
    lastReviewedAt: now,
  };
}

export function selectDueFlashcards(
  cards: FlashcardItem[],
  progress: FlashcardProgressMap,
  now = Date.now()
): FlashcardItem[] {
  return cards.filter((c) => {
    const state = progress[c.id];
    if (!state) return true;
    return state.dueAt <= now;
  });
}
