import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DRIVE_UPLOAD_CHUNK_BYTES,
  buildContentRangeHeader,
  buildFolderSearchQuery,
  buildPdfListQuery,
  computeQuotaPercent,
  computeUploadProgress,
  escapeDriveQueryValue,
  mapRawDriveFile,
  parseDriveQuota,
  parseResumableRangeEnd,
  sanitizeDriveFileName,
  titleFromDriveFileName,
} from './googleDriveUtils';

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
    "'abc123' in parents and mimeType = 'application/pdf' and trashed = false"
  );
  assert.equal(buildPdfListQuery(), "mimeType = 'application/pdf' and trashed = false");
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
