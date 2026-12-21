import test from 'node:test';
import assert from 'node:assert/strict';
import { computeReadingStats, formatReadingDuration, isDocumentCompleted } from './readingStats';
import type { AnnotationRecord, PdfDocumentMeta } from '../types';

test('formatReadingDuration formats seconds, minutes, and hours cleanly', () => {
  assert.equal(formatReadingDuration(0), '0m');
  assert.equal(formatReadingDuration(45 * 1000), '45s');
  assert.equal(formatReadingDuration(12 * 60 * 1000), '12m');
  assert.equal(formatReadingDuration(60 * 60 * 1000), '1h');
  assert.equal(formatReadingDuration(84 * 60 * 1000), '1h 24m');
});

test('isDocumentCompleted recognizes explicit completedAt or reaching final page', () => {
  const base: PdfDocumentMeta = {
    id: 'd1',
    title: 'Sample',
    fileName: 'sample.pdf',
    sizeBytes: 1000,
    pageCount: 10,
    lastPage: 4,
    lastOpenedAt: 1,
    createdAt: 1,
    updatedAt: 1,
    hasLocalFile: true,
    indexedPages: 0,
  };
  assert.equal(isDocumentCompleted(base), false);
  assert.equal(isDocumentCompleted({ ...base, completedAt: 12345 }), true);
  assert.equal(isDocumentCompleted({ ...base, lastPage: 10 }), true);
});

test('computeReadingStats aggregates reading time, completion, and per-document annotations excluding deleted', () => {
  const docs: PdfDocumentMeta[] = [
    {
      id: 'd1',
      title: 'Coastal Botany',
      fileName: 'coastal.pdf',
      sizeBytes: 1000,
      pageCount: 12,
      lastPage: 12,
      lastOpenedAt: 100,
      createdAt: 10,
      updatedAt: 100,
      hasLocalFile: true,
      indexedPages: 12,
      readingTimeMs: 42 * 60 * 1000,
    },
    {
      id: 'd2',
      title: 'Marine Geology',
      fileName: 'marine.pdf',
      sizeBytes: 2000,
      pageCount: 50,
      lastPage: 10,
      lastOpenedAt: 200,
      createdAt: 20,
      updatedAt: 200,
      hasLocalFile: true,
      indexedPages: 25,
      readingTimeMs: 18 * 60 * 1000,
    },
  ];
  const annotations: AnnotationRecord[] = [
    {
      id: 'a1',
      docId: 'd1',
      page: 2,
      type: 'note',
      color: 'amber',
      opacity: 1,
      createdAt: 1,
      updatedAt: 1,
    },
    {
      id: 'a2',
      docId: 'd1',
      page: 3,
      type: 'highlight',
      color: 'sage',
      opacity: 0.35,
      createdAt: 2,
      updatedAt: 2,
    },
    {
      id: 'a3',
      docId: 'd1',
      page: 4,
      type: 'ink',
      color: 'ink',
      opacity: 0.85,
      createdAt: 3,
      updatedAt: 3,
    },
    {
      id: 'a4',
      docId: 'd2',
      page: 5,
      type: 'note',
      color: 'sky',
      opacity: 1,
      createdAt: 4,
      updatedAt: 4,
    },
    {
      id: 'a5',
      docId: 'd2',
      page: 5,
      type: 'note',
      color: 'sky',
      opacity: 1,
      createdAt: 5,
      updatedAt: 5,
      deleted: true,
    },
  ];

  const stats = computeReadingStats(docs, annotations);
  assert.equal(stats.totalReadingTimeMs, 60 * 60 * 1000);
  assert.equal(stats.booksCompleted, 1);
  assert.equal(stats.booksInProgress, 1);
  assert.equal(stats.totalAnnotations, 4);
  assert.equal(stats.totalNotes, 2);
  assert.equal(stats.totalHighlights, 1);
  assert.equal(stats.totalInk, 1);
  assert.equal(stats.maxDocAnnotations, 3);
  assert.equal(stats.perDocument[0].docId, 'd1');
  assert.equal(stats.perDocument[0].totalAnnotations, 3);
  assert.equal(stats.perDocument[0].isCompleted, true);
  assert.equal(stats.perDocument[1].docId, 'd2');
  assert.equal(stats.perDocument[1].totalAnnotations, 1);
  assert.equal(stats.perDocument[1].progressPct, 20);
});
