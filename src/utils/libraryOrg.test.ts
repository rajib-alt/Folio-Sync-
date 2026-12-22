import test from 'node:test';
import assert from 'node:assert/strict';
import type { AnnotationRecord, LibrarySubject, PdfDocumentMeta } from '../types.ts';
import {
  countDocsBySubject,
  filterAndSortLibraryDocs,
  inferDocSubject,
  normalizeLibrarySubject,
} from './libraryOrg.ts';

function makeDoc(overrides: Partial<PdfDocumentMeta>): PdfDocumentMeta {
  return {
    id: 'd1',
    title: 'Sample',
    fileName: 'Sample.pdf',
    sizeBytes: 1024,
    pageCount: 100,
    lastPage: 1,
    lastOpenedAt: 1000,
    createdAt: 1000,
    updatedAt: 1000,
    hasLocalFile: true,
    indexedPages: 0,
    ...overrides,
  };
}

test('inferDocSubject detects Math, GK, Bangla, English, Question Bank, and migrates legacy job-solution', () => {
  assert.equal(inferDocSubject(makeDoc({ title: 'Magic Math', fileName: 'Magic Math.pdf' })), 'math');
  assert.equal(inferDocSubject(makeDoc({ title: 'General Knowledge Digest', fileName: 'gk.pdf' })), 'gk');
  assert.equal(inferDocSubject(makeDoc({ title: '1 Self Bangla 2026', fileName: '1_Self_Bangla_2026.pdf' })), 'bangla');
  assert.equal(inferDocSubject(makeDoc({ title: '2 Self english 2026', fileName: '2_Self_english.pdf' })), 'english');
  assert.equal(inferDocSubject(makeDoc({ title: '6 Self Job Solution Part 1', fileName: '6_job.pdf' })), 'question-bank');
  assert.equal(inferDocSubject(makeDoc({ title: 'BCS Question Bank 2026', fileName: 'qb.pdf' })), 'question-bank');
  assert.equal(inferDocSubject(makeDoc({ title: 'Botany Field Atlas', fileName: 'atlas.pdf' })), 'other');
  assert.equal(
    inferDocSubject(makeDoc({ title: 'Botany Field Atlas', fileName: 'atlas.pdf', subject: 'math' })),
    'math'
  );
  assert.equal(normalizeLibrarySubject('job-solution'), 'question-bank');
  assert.equal(
    inferDocSubject(
      makeDoc({
        title: 'Archive',
        fileName: 'archive.pdf',
        subject: 'job-solution' as unknown as LibrarySubject,
      })
    ),
    'question-bank'
  );
});

test('filterAndSortLibraryDocs filters by subject/query and sorts cleanly', () => {
  const docs = [
    makeDoc({ id: 'a', title: 'Magic Math', fileName: 'math.pdf', sizeBytes: 500, lastPage: 50, pageCount: 100, lastOpenedAt: 100 }),
    makeDoc({ id: 'b', title: 'Self Bangla', fileName: 'bangla.pdf', sizeBytes: 2000, lastPage: 10, pageCount: 100, lastOpenedAt: 300 }),
    makeDoc({ id: 'c', title: 'Job Solution', fileName: 'job.pdf', sizeBytes: 1000, lastPage: 90, pageCount: 100, lastOpenedAt: 200 }),
  ];
  const anns: AnnotationRecord[] = [
    { id: 'n1', docId: 'c', page: 1, type: 'note', color: 'amber', opacity: 1, createdAt: 1, updatedAt: 1 },
    { id: 'n2', docId: 'c', page: 2, type: 'note', color: 'amber', opacity: 1, createdAt: 2, updatedAt: 2 },
  ];

  const counts = countDocsBySubject(docs);
  assert.equal(counts.all, 3);
  assert.equal(counts.math, 1);
  assert.equal(counts.bangla, 1);
  assert.equal(counts['question-bank'], 1);

  assert.deepEqual(
    filterAndSortLibraryDocs({ documents: docs, annotations: anns, searchQuery: '', subject: 'math', sortBy: 'recent' }).map((d) => d.id),
    ['a']
  );
  assert.deepEqual(
    filterAndSortLibraryDocs({ documents: docs, annotations: anns, searchQuery: 'bangla', subject: 'all', sortBy: 'recent' }).map((d) => d.id),
    ['b']
  );
  assert.deepEqual(
    filterAndSortLibraryDocs({ documents: docs, annotations: anns, searchQuery: '', subject: 'all', sortBy: 'progress' }).map((d) => d.id),
    ['c', 'a', 'b']
  );
  assert.deepEqual(
    filterAndSortLibraryDocs({ documents: docs, annotations: anns, searchQuery: '', subject: 'all', sortBy: 'most-notes' }).map((d) => d.id),
    ['c', 'a', 'b']
  );
  assert.deepEqual(
    filterAndSortLibraryDocs({ documents: docs, annotations: anns, searchQuery: '', subject: 'all', sortBy: 'size' }).map((d) => d.id),
    ['b', 'c', 'a']
  );
});
