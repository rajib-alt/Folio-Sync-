import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DRIVE_UPLOAD_CHUNK_BYTES,
  buildContentRangeHeader,
  buildDriveNoteSidecar,
  buildFolderSearchQuery,
  buildNoteFileName,
  buildNoteFileSearchQuery,
  buildNotesFolderSearchQuery,
  buildNotesListQuery,
  buildPdfListQuery,
  computeDriveSyncSummary,
  computeQuotaPercent,
  computeUploadProgress,
  escapeDriveQueryValue,
  mapRawDriveFile,
  mapRawDriveNoteFile,
  mergeBookmarkSets,
  mergeDrivePdfsIntoLibrary,
  mergeReadingProgress,
  parseDriveNoteSidecar,
  parseDriveQuota,
  parseResumableRangeEnd,
  sanitizeDriveFileName,
  titleFromDriveFileName,
} from './googleDriveUtils';
import type { AnnotationRecord, PdfDocumentMeta, SyncConfig } from '../types';

test('DRIVE_UPLOAD_CHUNK_BYTES is a multiple of 256 KiB', () => {
  assert.equal(DRIVE_UPLOAD_CHUNK_BYTES % (256 * 1024), 0);
});

test('escapeDriveQueryValue escapes backslashes and single quotes', () => {
  assert.equal(escapeDriveQueryValue("Rajib's \\PDFs"), "Rajib\\'s \\\\PDFs");
});

test('buildFolderSearchQuery and buildPdfListQuery build safe queries', () => {
  assert.equal(
    buildFolderSearchQuery("Folio's PDFs"),
    "name = 'Folio\\'s PDFs' and mimeType = 'application/vnd.google-apps.folder' and trashed = false"
  );
  assert.equal(
    buildPdfListQuery('abc123'),
    "'abc123' in parents and (mimeType = 'application/pdf' or mimeType = 'application/x-pdf' or (name contains '.pdf' and mimeType != 'application/vnd.google-apps.folder')) and trashed = false"
  );
  assert.equal(
    buildPdfListQuery(),
    "(mimeType = 'application/pdf' or mimeType = 'application/x-pdf' or (name contains '.pdf' and mimeType != 'application/vnd.google-apps.folder')) and trashed = false"
  );
});

test('sanitizeDriveFileName strips paths and unsafe characters', () => {
  assert.equal(sanitizeDriveFileName('../../Physics:Vol 1?.pdf'), 'Physics Vol 1.pdf');
  assert.equal(sanitizeDriveFileName('Bangla Grammar'), 'Bangla Grammar.pdf');
  assert.equal(sanitizeDriveFileName(''), 'document.pdf');
});

test('titleFromDriveFileName formats human-readable title', () => {
  assert.equal(titleFromDriveFileName('Bangla_Grammar-Part_2.pdf'), 'Bangla Grammar Part 2');
});

test('resumable upload range helpers compute headers and offsets', () => {
  assert.equal(buildContentRangeHeader(0, 1023, 2048), 'bytes 0-1023/2048');
  assert.equal(parseResumableRangeEnd('bytes=0-8388607'), 8388607);
  assert.equal(parseResumableRangeEnd('invalid'), null);
  assert.equal(computeUploadProgress(50, 200), 25);
  assert.equal(computeUploadProgress(300, 200), 100);
});

test('mapRawDriveFile converts Drive API payload and skips invalid entries', () => {
  const mapped = mapRawDriveFile({
    id: 'drive_1',
    name: 'GK_Digest_2026.pdf',
    size: '419430400',
    modifiedTime: '2026-12-20T00:00:00Z',
    mimeType: 'application/pdf',
    appProperties: { folioDocId: 'doc_abc', pageCount: '520' },
  });
  assert.deepEqual(mapped, {
    id: 'drive_1',
    name: 'GK_Digest_2026.pdf',
    title: 'GK Digest 2026',
    sizeBytes: 419430400,
    modifiedTime: '2026-12-20T00:00:00Z',
    appDocId: 'doc_abc',
    pageCount: 520,
    mimeType: 'application/pdf',
  });
  assert.equal(mapRawDriveFile({ id: '', name: 'missing.pdf' }), null);
});

test('parseDriveQuota and computeQuotaPercent handle string values', () => {
  const quota = parseDriveQuota({
    storageQuota: { limit: '16106127360', usage: '4026531840', usageInDrive: '3221225472' },
    user: { emailAddress: 'reader@example.com' },
  });
  assert.equal(quota.limitBytes, 16106127360);
  assert.equal(quota.usageBytes, 4026531840);
  assert.equal(quota.usageInDriveBytes, 3221225472);
  assert.equal(quota.email, 'reader@example.com');
  assert.equal(computeQuotaPercent(quota), 25);
});

test('nested notes folder and note file query helpers build safe Drive queries', () => {
  assert.equal(
    buildNotesFolderSearchQuery('pdf_folder_1'),
    "'pdf_folder_1' in parents and name = 'notes' and mimeType = 'application/vnd.google-apps.folder' and trashed = false"
  );
  assert.equal(
    buildNotesListQuery('notes_folder_1'),
    "'notes_folder_1' in parents and mimeType = 'application/json' and trashed = false"
  );
  assert.equal(buildNoteFileName('doc:abc/123'), 'doc_abc_123.notes.json');
  assert.equal(
    buildNoteFileSearchQuery('notes_folder_1', 'doc_123'),
    "'notes_folder_1' in parents and name = 'doc_123.notes.json' and trashed = false"
  );
});

test('mapRawDriveNoteFile maps valid JSON note entries and rejects missing fields', () => {
  const mapped = mapRawDriveNoteFile({
    id: 'n1',
    name: 'doc_1.notes.json',
    size: '2048',
    modifiedTime: '2026-12-20T12:00:00Z',
    appProperties: { folioDocId: 'doc_1' },
  });
  assert.deepEqual(mapped, {
    id: 'n1',
    name: 'doc_1.notes.json',
    sizeBytes: 2048,
    modifiedTime: '2026-12-20T12:00:00Z',
    appDocId: 'doc_1',
  });
  assert.equal(mapRawDriveNoteFile({ id: 'n2', name: '' }), null);
});

test('mergeBookmarkSets keeps latest per page and fills missing labels on ties', () => {
  const merged = mergeBookmarkSets(
    [
      { page: 5, label: '', createdAt: 10 },
      { page: 2, label: 'Intro', createdAt: 5 },
    ],
    [
      { page: 5, label: 'Key theorem', createdAt: 10 },
      { page: 2, label: 'Updated Intro', createdAt: 20 },
      { page: 9, label: 'Summary', createdAt: 15 },
    ]
  );
  assert.deepEqual(merged, [
    { page: 2, label: 'Updated Intro', createdAt: 20 },
    { page: 5, label: 'Key theorem', createdAt: 10 },
    { page: 9, label: 'Summary', createdAt: 15 },
  ]);
});

test('buildDriveNoteSidecar and parseDriveNoteSidecar round-trip cleanly', () => {
  const doc: PdfDocumentMeta = {
    id: 'doc_9',
    title: 'Algebra',
    fileName: 'algebra.pdf',
    sizeBytes: 5000,
    pageCount: 20,
    lastPage: 3,
    lastOpenedAt: 100,
    createdAt: 100,
    updatedAt: 100,
    hasLocalFile: true,
    indexedPages: 5,
  };
  const anns: AnnotationRecord[] = [
    {
      id: 'a1',
      docId: 'doc_9',
      page: 3,
      type: 'note',
      color: 'amber',
      opacity: 1,
      title: 'Quadratics',
      content: 'Discriminant rule',
      createdAt: 1,
      updatedAt: 2,
    },
  ];
  const sidecar = buildDriveNoteSidecar({
    doc,
    annotations: anns,
    bookmarks: [{ page: 7, label: 'Ch 2', createdAt: 5 }, { page: 2, label: 'Ch 1', createdAt: 4 }],
    updatedAt: 999,
  });
  const parsed = parseDriveNoteSidecar(JSON.parse(JSON.stringify(sidecar)));
  assert.ok(parsed);
  assert.equal(parsed.docId, 'doc_9');
  assert.equal(parsed.bookmarks[0].page, 2);
  assert.equal(parsed.annotations[0].title, 'Quadratics');
  assert.equal(parseDriveNoteSidecar({ invalid: true }), null);
});

test('computeDriveSyncSummary aggregates live Drive PDF and notes/ folder sizes', () => {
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
      driveFileId: 'drv_1',
      notesSyncedAt: 100,
      indexedPages: 12,
    },
  ];
  const cfg: SyncConfig = {
    pagesRepo: 'foliosync-app',
    notesOnlySync: true,
    pausePdfOnCellular: true,
    lastSyncedPushedFiles: 1,
  };
  const live = computeDriveSyncSummary({
    config: cfg,
    documents: docs,
    driveFiles: [
      { id: 'drv_1', name: 'atlas.pdf', title: 'atlas', sizeBytes: 512 * 1024, mimeType: 'application/pdf' },
    ],
    driveNoteFiles: [
      { id: 'n_1', name: 'd1.notes.json', sizeBytes: 4 * 1024 },
      { id: 'n_2', name: 'd2.notes.json', sizeBytes: 2 * 1024 },
    ],
  });
  assert.equal(live.hasVerifiedSize, true);
  assert.equal(live.pdfFolderBytes, 512 * 1024);
  assert.equal(live.notesFolderBytes, 6 * 1024);
  assert.equal(live.totalStoredBytes, 518 * 1024);
  assert.equal(live.syncedPdfFiles, 1);
  assert.equal(live.syncedNoteFiles, 2);
  assert.equal(live.totalSyncedFiles, 3);
  assert.equal(live.pushedNoteFiles, 1);
  assert.equal(live.localLibraryBytes, 2048);

  const fallback = computeDriveSyncSummary({
    config: { ...cfg, drivePdfSizeBytes: undefined, driveNotesSizeBytes: undefined },
    documents: docs,
  });
  assert.equal(fallback.hasVerifiedSize, false);
  assert.equal(fallback.totalStoredBytes, 2048);
  assert.equal(fallback.syncedPdfFiles, 1);
  assert.equal(fallback.syncedNoteFiles, 1);
});

test('mapRawDriveFile maps optional capabilities flags', () => {
  const mapped = mapRawDriveFile({
    id: 'moved_1',
    name: 'Magic Math.pdf',
    size: '12345',
    mimeType: 'application/pdf',
    capabilities: { canDelete: false, canEdit: false },
  });
  assert.equal(mapped?.canDelete, false);
  assert.equal(mapped?.canEdit, false);
});

test('mergeDrivePdfsIntoLibrary adds moved PDFs and links matching local books non-destructively', () => {
  const existing: PdfDocumentMeta[] = [
    {
      id: 'local_1',
      title: 'Bangla Grammar',
      fileName: '1_Self_Bangla_2026.pdf',
      sizeBytes: 9000,
      pageCount: 120,
      lastPage: 44,
      lastOpenedAt: 500,
      createdAt: 100,
      updatedAt: 500,
      hasLocalFile: true,
      indexedPages: 120,
    },
  ];

  const merged = mergeDrivePdfsIntoLibrary(
    existing,
    [
      {
        id: 'drv_existing',
        name: '1_Self_Bangla_2026.pdf',
        title: '1 Self Bangla 2026',
        sizeBytes: 9000,
        modifiedTime: '2026-12-20T10:00:00Z',
        mimeType: 'application/pdf',
      },
      {
        id: 'drv_new',
        name: 'Magic_Math.pdf',
        title: 'Magic Math',
        sizeBytes: 42000000,
        modifiedTime: '2026-12-20T11:00:00Z',
        mimeType: 'application/pdf',
      },
    ],
    999
  );

  assert.equal(merged.documents.length, 2);
  assert.equal(merged.linkedDocs.length, 1);
  assert.equal(merged.addedDocs.length, 1);

  const linked = merged.documents.find((d) => d.id === 'local_1');
  assert.equal(linked?.driveFileId, 'drv_existing');
  assert.equal(linked?.lastPage, 44);
  assert.equal(linked?.pageCount, 120);
  assert.equal(linked?.hasLocalFile, true);

  const added = merged.documents.find((d) => d.id === 'drive_drv_new');
  assert.equal(added?.title, 'Magic Math');
  assert.equal(added?.hasLocalFile, false);
  assert.equal(added?.driveFileId, 'drv_new');
  assert.equal(added?.sizeBytes, 42000000);
});

test('mergeReadingProgress picks newest lastPage, max readingTimeMs, and round-trips sidecar metadata', () => {
  const doc: PdfDocumentMeta = {
    id: 'doc_sync_1',
    title: 'Magic Math',
    fileName: 'Magic_Math.pdf',
    sizeBytes: 1000,
    pageCount: 265,
    lastPage: 14,
    lastPageUpdatedAt: 2000,
    readingTimeMs: 60000,
    subject: 'math',
    lastOpenedAt: 2000,
    createdAt: 1000,
    updatedAt: 2000,
    hasLocalFile: true,
    indexedPages: 0,
  };
  const sidecar = buildDriveNoteSidecar({ doc, annotations: [], bookmarks: [], updatedAt: 2000 });
  const parsed = parseDriveNoteSidecar(JSON.parse(JSON.stringify(sidecar)));
  assert.equal(parsed?.lastPage, 14);
  assert.equal(parsed?.lastPageUpdatedAt, 2000);
  assert.equal(parsed?.readingTimeMs, 60000);
  assert.equal(parsed?.subject, 'math');

  // Remote phone read further ahead later
  const merged = mergeReadingProgress(doc, {
    lastPage: 48,
    lastPageUpdatedAt: 5000,
    updatedAt: 5000,
    readingTimeMs: 45000, // older lower reading time should NOT regress local 60000
    completedAt: 5000,
    subject: 'math',
  });
  assert.equal(merged.lastPage, 48);
  assert.equal(merged.lastPageUpdatedAt, 5000);
  assert.equal(merged.readingTimeMs, 60000);
  assert.equal(merged.completedAt, 5000);
  assert.equal(merged.remoteAdvancedPage, true);

  // Stale remote page should NOT overwrite newer local page
  const keepLocal = mergeReadingProgress(
    { ...doc, lastPage: 80, lastPageUpdatedAt: 9000 },
    { lastPage: 20, lastPageUpdatedAt: 4000, updatedAt: 4000, readingTimeMs: 90000 }
  );
  assert.equal(keepLocal.lastPage, 80);
  assert.equal(keepLocal.readingTimeMs, 90000);
  assert.equal(keepLocal.remoteAdvancedPage, false);
});

