import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractFolderDisplayName,
  filterAndSortPdfFiles,
  formatBatchImportSummary,
  isPdfFile,
} from './batchImport';

test('isPdfFile accepts PDFs by extension or MIME and rejects hidden macOS sidecars', () => {
  assert.equal(isPdfFile({ name: 'Chapter 1.PDF' }), true);
  assert.equal(isPdfFile({ name: 'scan', type: 'application/pdf' }), true);
  assert.equal(isPdfFile({ name: '._Chapter 1.pdf', type: 'application/pdf' }), false);
  assert.equal(isPdfFile({ name: 'notes.txt', type: 'text/plain' }), false);
  assert.equal(isPdfFile({ name: '   ' }), false);
});

test('filterAndSortPdfFiles filters non-PDFs, sorts naturally, and extracts folder name', () => {
  const input = [
    { name: 'chapter10.pdf', webkitRelativePath: 'Physics/chapter10.pdf' },
    { name: 'README.md', webkitRelativePath: 'Physics/README.md' },
    { name: '._chapter2.pdf', webkitRelativePath: 'Physics/._chapter2.pdf' },
    { name: 'chapter2.pdf', webkitRelativePath: 'Physics/chapter2.pdf' },
    { name: 'chapter1.pdf', webkitRelativePath: 'Physics/Unit1/chapter1.pdf' },
  ];
  const result = filterAndSortPdfFiles(input);
  assert.equal(result.folderName, 'Physics');
  assert.equal(result.skippedCount, 2);
  assert.deepEqual(
    result.pdfs.map((f) => f.name),
    ['chapter2.pdf', 'chapter10.pdf', 'chapter1.pdf']
  );
});

test('extractFolderDisplayName returns null for single-file selections', () => {
  assert.equal(extractFolderDisplayName([{ name: 'book.pdf', webkitRelativePath: '' }]), null);
  assert.equal(extractFolderDisplayName([{ name: 'book.pdf' }]), null);
});

test('formatBatchImportSummary handles new, refreshed, failed, and skipped counts', () => {
  assert.equal(
    formatBatchImportSummary({
      imported: 4,
      updated: 0,
      failed: 0,
      skipped: 2,
      folderName: 'Bangla Books',
    }),
    'Imported 4 PDFs from “Bangla Books” offline. (2 non-PDF skipped)'
  );
  assert.equal(
    formatBatchImportSummary({
      imported: 2,
      updated: 1,
      failed: 1,
      skipped: 0,
      folderName: 'Math',
    }),
    'Imported 2 PDFs from “Math” offline · 1 already in library refreshed · 1 failed.'
  );
  assert.equal(
    formatBatchImportSummary({
      imported: 0,
      updated: 0,
      failed: 0,
      skipped: 3,
      folderName: 'Photos',
    }),
    'No PDF files found inside “Photos”.'
  );
  assert.equal(
    formatBatchImportSummary({
      imported: 0,
      updated: 2,
      failed: 0,
      skipped: 0,
      folderName: null,
    }),
    'Refreshed 2 existing PDFs offline.'
  );
});
