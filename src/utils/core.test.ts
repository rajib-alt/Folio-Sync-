import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePageRange, formatCompactRange } from './pageRange';
import { searchWorkspace } from './searchEngine';
import {
  mergeAnnotationSets,
  shouldBlockHeavyTransfer,
  computeChunkPlan,
  computeRepoSummary,
  sanitizeRepoFileName,
  isValidRepoSegment,
} from './syncMerge';
import type { AnnotationRecord, PdfDocumentMeta, SyncConfig } from '../types';

test('parsePageRange handles single pages, ranges, deduplication, and ordering', () => {
  const r = parsePageRange('10-12, 3, 11-14', 20);
  assert.equal(r.error, null);
  assert.deepEqual(r.pages, [3, 10, 11, 12, 13, 14]);
  assert.equal(formatCompactRange(r.pages), '6 pages (3, 10–14)');
});

test('parsePageRange returns clear validation errors for invalid input', () => {
  assert.ok(parsePageRange('15-10', 20).error);
  assert.ok(parsePageRange('0-4', 20).error);
  assert.ok(parsePageRange('25', 20).error);
  assert.ok(parsePageRange('abc', 20).error);
});

test('searchWorkspace prioritizes matching notes and returns PDF text matches', () => {
  const docs: PdfDocumentMeta[] = [
    {
      id: 'd1',
      title: 'Coastal Botany',
      fileName: 'coastal.pdf',
      sizeBytes: 1024,
      pageCount: 10,
      lastPage: 1,
      lastOpenedAt: 10,
      createdAt: 10,
      updatedAt: 10,
      hasLocalFile: true,
      indexedPages: 2,
    },
  ];
  const anns: AnnotationRecord[] = [
    {
      id: 'a1',
      docId: 'd1',
      page: 2,
      type: 'note',
      color: 'amber',
      opacity: 1,
      x: 0.2,
      y: 0.3,
      title: 'Lichen adaptation',
      content: 'Salt-spray lichen grows along granite ridges.',
      createdAt: 1,
      updatedAt: 1,
    },
  ];
  const results = searchWorkspace({
    query: 'lichen',
    documents: docs,
    annotations: anns,
    pageTexts: [
      { docId: 'd1', page: 4, text: 'Several crustose lichen colonies dominate zone B.', updatedAt: 1 },
    ],
  });
  assert.equal(results.length, 2);
  assert.equal(results[0].source, 'note');
  assert.equal(results[0].page, 2);
  assert.equal(results[1].source, 'pdf');
  assert.equal(results[1].page, 4);
});

test('mergeAnnotationSets uses latest updatedAt and preserves newer tombstones', () => {
  const local: AnnotationRecord[] = [
    {
      id: 'a1',
      docId: 'd1',
      page: 1,
      type: 'note',
      color: 'amber',
      opacity: 1,
      title: 'Old',
      createdAt: 1,
      updatedAt: 10,
    },
    {
      id: 'a2',
      docId: 'd1',
      page: 2,
      type: 'highlight',
      color: 'sage',
      opacity: 0.35,
      createdAt: 2,
      updatedAt: 50,
    },
  ];
  const remote: AnnotationRecord[] = [
    {
      id: 'a1',
      docId: 'd1',
      page: 1,
      type: 'note',
      color: 'amber',
      opacity: 1,
      title: 'New from phone',
      createdAt: 1,
      updatedAt: 20,
    },
    {
      id: 'a2',
      docId: 'd1',
      page: 2,
      type: 'highlight',
      color: 'sage',
      opacity: 0.35,
      createdAt: 2,
      updatedAt: 60,
      deleted: true,
    },
  ];
  const merged = mergeAnnotationSets(local, remote);
  assert.equal(merged.find((m) => m.id === 'a1')?.title, 'New from phone');
  assert.equal(merged.find((m) => m.id === 'a2')?.deleted, true);
});

test('shouldBlockHeavyTransfer respects offline and mobile-data safeguards', () => {
  assert.equal(shouldBlockHeavyTransfer({ isOnline: false, pausePdfOnCellular: false }).blocked, true);
  assert.equal(
    shouldBlockHeavyTransfer({ isOnline: true, pausePdfOnCellular: true, connectionType: 'cellular' }).blocked,
    true
  );
  assert.equal(
    shouldBlockHeavyTransfer({ isOnline: true, pausePdfOnCellular: true, saveData: true }).blocked,
    true
  );
  assert.equal(
    shouldBlockHeavyTransfer({
      isOnline: true,
      pausePdfOnCellular: true,
      connectionType: 'cellular',
      userOverride: true,
    }).blocked,
    false
  );
  assert.equal(
    shouldBlockHeavyTransfer({ isOnline: true, pausePdfOnCellular: true, connectionType: 'wifi' }).blocked,
    false
  );
});

test('computeChunkPlan and path sanitizers handle 400MB PDFs safely', () => {
  const plan = computeChunkPlan(400 * 1024 * 1024);
  assert.equal(plan.isChunked, true);
  assert.equal(plan.chunkCount, 16);

  assert.equal(sanitizeRepoFileName('../../my book (final).PDF'), 'my-book-final-.PDF');
  assert.equal(isValidRepoSegment('foliosync-notes'), true);
  assert.equal(isValidRepoSegment('../evil'), false);
  assert.equal(isValidRepoSegment('owner/repo'), false);
});

test('computeRepoSummary aggregates verified repository sizes and synced file counts', () => {
  const docs: PdfDocumentMeta[] = [
    {
      id: 'd1',
      title: 'Atlas',
      fileName: 'atlas.pdf',
      sizeBytes: 2048,
      pageCount: 12,
      lastPage: 1,
      lastOpenedAt: 1,
      createdAt: 1,
      updatedAt: 1,
      hasLocalFile: true,
      hasRemotePdf: true,
      notesSyncedAt: 100,
      indexedPages: 12,
    },
    {
      id: 'd2',
      title: 'Manual',
      fileName: 'manual.pdf',
      sizeBytes: 4096,
      pageCount: 40,
      lastPage: 1,
      lastOpenedAt: 1,
      createdAt: 1,
      updatedAt: 1,
      hasLocalFile: true,
      indexedPages: 0,
    },
  ];
  const cfg: SyncConfig = {
    githubOwner: 'reader',
    notesRepo: 'foliosync-notes',
    pdfRepo: 'foliosync-pdfs',
    pagesRepo: 'foliosync-app',
    branch: 'main',
    rememberToken: false,
    notesOnlySync: true,
    pausePdfOnCellular: true,
    notesRepoSizeBytes: 64 * 1024,
    pdfRepoSizeBytes: 512 * 1024,
    lastSyncedNoteFiles: 2,
    lastSyncedPushedFiles: 1,
    lastSyncedPdfFiles: 1,
  };
  const verified = computeRepoSummary({ config: cfg, documents: docs });
  assert.equal(verified.hasVerifiedSize, true);
  assert.equal(verified.totalRepoBytes, (64 + 512) * 1024);
  assert.equal(verified.syncedNoteFiles, 2);
  assert.equal(verified.pushedNoteFiles, 1);
  assert.equal(verified.syncedPdfFiles, 1);
  assert.equal(verified.totalSyncedFiles, 3);
  assert.equal(verified.localLibraryBytes, 6144);

  const unverified = computeRepoSummary({
    config: {
      ...cfg,
      notesRepoSizeBytes: undefined,
      pdfRepoSizeBytes: undefined,
      lastSyncedNoteFiles: undefined,
      lastSyncedPdfFiles: undefined,
    },
    documents: docs,
  });
  assert.equal(unverified.hasVerifiedSize, false);
  assert.equal(unverified.totalRepoBytes, 2048);
  assert.equal(unverified.syncedNoteFiles, 1);
  assert.equal(unverified.syncedPdfFiles, 1);
});
