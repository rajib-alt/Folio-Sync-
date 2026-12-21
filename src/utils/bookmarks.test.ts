import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isPageBookmarked,
  removePageBookmark,
  sortBookmarks,
  togglePageBookmark,
  updateBookmarkLabel,
} from './bookmarks';
import { sanitizeResourceUrl } from './tutorStorage';

test('togglePageBookmark adds, sorts, and removes page bookmarks cleanly', () => {
  const step1 = togglePageBookmark(undefined, 7, 100, 'Key chart');
  assert.equal(step1.added, true);
  assert.equal(step1.bookmarks.length, 1);
  assert.equal(isPageBookmarked(step1.bookmarks, 7), true);
  assert.equal(step1.bookmarks[0].label, 'Key chart');

  const step2 = togglePageBookmark(step1.bookmarks, 2, 200);
  assert.equal(step2.added, true);
  assert.deepEqual(
    step2.bookmarks.map((b) => b.page),
    [2, 7]
  );

  const step3 = togglePageBookmark(step2.bookmarks, 7, 300);
  assert.equal(step3.added, false);
  assert.equal(isPageBookmarked(step3.bookmarks, 7), false);
  assert.deepEqual(
    step3.bookmarks.map((b) => b.page),
    [2]
  );
});

test('updateBookmarkLabel and removePageBookmark preserve ordering', () => {
  const initial = sortBookmarks([
    { page: 10, createdAt: 1 },
    { page: 3, createdAt: 2, label: 'Old' },
  ]);
  const updated = updateBookmarkLabel(initial, 3, 'Formula sheet');
  assert.equal(updated[0].label, 'Formula sheet');
  assert.equal(updated[1].page, 10);

  const removed = removePageBookmark(updated, 10);
  assert.deepEqual(
    removed.map((b) => b.page),
    [3]
  );
});

test('sanitizeResourceUrl allows only http/https schemes', () => {
  assert.equal(sanitizeResourceUrl('https://example.com/notes'), 'https://example.com/notes');
  assert.equal(sanitizeResourceUrl('example.com/study'), 'https://example.com/study');
  assert.equal(sanitizeResourceUrl('http://localhost:3000/page'), 'http://localhost:3000/page');
  assert.equal(sanitizeResourceUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeResourceUrl('data:text/html,<script>alert(1)</script>'), null);
  assert.equal(sanitizeResourceUrl('   '), null);
});
