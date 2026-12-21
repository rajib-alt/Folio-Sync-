import type { BookmarkEntry } from '../types';

export function sortBookmarks(bookmarks: BookmarkEntry[] = []): BookmarkEntry[] {
  return [...bookmarks].sort((a, b) => a.page - b.page);
}

export function isPageBookmarked(bookmarks: BookmarkEntry[] | undefined, page: number): boolean {
  if (!bookmarks || bookmarks.length === 0) return false;
  return bookmarks.some((b) => b.page === page);
}

export function togglePageBookmark(
  bookmarks: BookmarkEntry[] | undefined,
  page: number,
  now = Date.now(),
  defaultLabel?: string
): { bookmarks: BookmarkEntry[]; added: boolean } {
  const list = bookmarks ? [...bookmarks] : [];
  const idx = list.findIndex((b) => b.page === page);
  if (idx >= 0) {
    list.splice(idx, 1);
    return { bookmarks: sortBookmarks(list), added: false };
  }
  const entry: BookmarkEntry = {
    page,
    createdAt: now,
    ...(defaultLabel ? { label: defaultLabel.trim() } : {}),
  };
  list.push(entry);
  return { bookmarks: sortBookmarks(list), added: true };
}

export function updateBookmarkLabel(
  bookmarks: BookmarkEntry[] | undefined,
  page: number,
  label: string
): BookmarkEntry[] {
  const list = bookmarks ? [...bookmarks] : [];
  return sortBookmarks(
    list.map((b) => (b.page === page ? { ...b, label: label || undefined } : b))
  );
}

export function removePageBookmark(
  bookmarks: BookmarkEntry[] | undefined,
  page: number
): BookmarkEntry[] {
  if (!bookmarks) return [];
  return sortBookmarks(bookmarks.filter((b) => b.page !== page));
}
