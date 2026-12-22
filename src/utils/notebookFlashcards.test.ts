import assert from 'node:assert/strict';
import test from 'node:test';
import type { AnnotationRecord, PdfDocumentMeta } from '../types';
import { buildNotebookItems, filterNotebookItems, formatNotebookAsMarkdown } from './notebook';
import { buildFlashcardsFromNotebook, rateFlashcard, selectDueFlashcards } from './flashcards';

const docs: PdfDocumentMeta[] = [
  {
    id: 'd1',
    title: 'Self Bangla 2026',
    fileName: '1_Self_Bangla_2026.pdf',
    sizeBytes: 1000,
    pageCount: 100,
    lastPage: 10,
    lastOpenedAt: 1000,
    createdAt: 1000,
    updatedAt: 1000,
    hasLocalFile: true,
    indexedPages: 0,
    subject: 'bangla',
    bookmarks: [{ page: 12, label: 'সন্ধির নিয়ম', createdAt: 500 }],
  },
  {
    id: 'd2',
    title: 'Magic Math',
    fileName: 'Magic_Math.pdf',
    sizeBytes: 1000,
    pageCount: 80,
    lastPage: 5,
    lastOpenedAt: 900,
    createdAt: 900,
    updatedAt: 900,
    hasLocalFile: true,
    indexedPages: 0,
    subject: 'math',
  },
];

const anns: AnnotationRecord[] = [
  {
    id: 'a1',
    docId: 'd1',
    page: 4,
    type: 'note',
    color: 'amber',
    opacity: 1,
    title: 'কারক মনে রাখার সূত্র',
    content: 'ক্রিয়াকে কে দিয়ে প্রশ্ন করলে কর্তৃকারক',
    createdAt: 1000,
    updatedAt: 1000,
  },
  {
    id: 'a2',
    docId: 'd2',
    page: 7,
    type: 'highlight',
    color: 'sage',
    opacity: 0.4,
    title: 'Percentage shortcut',
    content: 'x% of y equals y% of x',
    createdAt: 800,
    updatedAt: 800,
  },
  {
    id: 'a3',
    docId: 'd2',
    page: 8,
    type: 'highlight',
    color: 'amber',
    opacity: 0.4,
    createdAt: 700,
    updatedAt: 700,
  },
  {
    id: 'a4',
    docId: 'd2',
    page: 9,
    type: 'ink',
    color: 'ink',
    opacity: 1,
    createdAt: 600,
    updatedAt: 600,
  },
];

test('buildNotebookItems aggregates notes, highlights, and bookmarks while skipping ink', () => {
  const items = buildNotebookItems(docs, anns);
  assert.equal(items.length, 4);
  assert.equal(items[0].id, 'ann_a1');
  assert.equal(items.some((i) => i.id === 'bm_d1_12'), true);
});

test('filterNotebookItems filters by subject, kind, color, and search query', () => {
  const items = buildNotebookItems(docs, anns);
  assert.equal(
    filterNotebookItems(items, { subject: 'math', docId: 'all', kind: 'all', color: 'all', query: '' }).length,
    2
  );
  assert.equal(
    filterNotebookItems(items, { subject: 'all', docId: 'all', kind: 'bookmark', color: 'all', query: '' }).length,
    1
  );
  assert.equal(
    filterNotebookItems(items, { subject: 'all', docId: 'all', kind: 'all', color: 'sage', query: 'equals' }).length,
    1
  );
});

test('formatNotebookAsMarkdown groups entries cleanly by book', () => {
  const items = buildNotebookItems(docs, anns);
  const md = formatNotebookAsMarkdown(items);
  assert.match(md, /## Self Bangla 2026/);
  assert.match(md, /কারক মনে রাখার সূত্র/);
  assert.match(md, /## Magic Math/);
});

test('buildFlashcardsFromNotebook skips blank highlights and schedules reviews cleanly', () => {
  const items = buildNotebookItems(docs, anns);
  const cards = buildFlashcardsFromNotebook(items);
  assert.equal(cards.length, 3); // note + labeled highlight + bookmark (skips unlabeled blank highlight)

  const now = 1_700_000_000_000;
  const good1 = rateFlashcard(undefined, 'good', now);
  assert.equal(good1.intervalDays, 1);
  const good2 = rateFlashcard(good1, 'good', now);
  assert.equal(good2.intervalDays, 3);
  const again = rateFlashcard(good2, 'again', now);
  assert.equal(again.intervalDays, 0);
  assert.equal(again.dueAt, now);

  const due = selectDueFlashcards(cards, { [cards[0].id]: good2 }, now);
  assert.equal(due.length, 2);
});
