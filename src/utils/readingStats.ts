import type { AnnotationRecord, PdfDocumentMeta } from '../types';

export interface DocumentReadingStat {
  docId: string;
  title: string;
  pageCount: number;
  lastPage: number;
  progressPct: number;
  isCompleted: boolean;
  readingTimeMs: number;
  notesCount: number;
  highlightsCount: number;
  inkCount: number;
  totalAnnotations: number;
  lastOpenedAt: number;
  hasLocalFile: boolean;
}

export interface ReadingStatsSummary {
  totalReadingTimeMs: number;
  totalBooks: number;
  booksCompleted: number;
  booksInProgress: number;
  totalAnnotations: number;
  totalNotes: number;
  totalHighlights: number;
  totalInk: number;
  maxDocAnnotations: number;
  perDocument: DocumentReadingStat[];
}

export function formatReadingDuration(ms: number): string {
  const safeMs = Math.max(0, Math.floor(ms || 0));
  const totalSeconds = Math.floor(safeMs / 1000);
  if (totalSeconds === 0) return '0m';
  if (totalSeconds < 60) return `${totalSeconds}s`;
  const totalMinutes = Math.floor(totalSeconds / 60);
  if (totalMinutes < 60) return `${totalMinutes}m`;
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
}

export function isDocumentCompleted(doc: PdfDocumentMeta): boolean {
  if (doc.completedAt && doc.completedAt > 0) return true;
  if (doc.pageCount > 0 && doc.lastPage >= doc.pageCount) return true;
  return false;
}

export function computeReadingStats(
  documents: PdfDocumentMeta[],
  annotations: AnnotationRecord[]
): ReadingStatsSummary {
  const countsByDoc = new Map<string, { notes: number; highlights: number; ink: number }>();

  let totalNotes = 0;
  let totalHighlights = 0;
  let totalInk = 0;

  for (const ann of annotations) {
    if (ann.deleted) continue;
    let bucket = countsByDoc.get(ann.docId);
    if (!bucket) {
      bucket = { notes: 0, highlights: 0, ink: 0 };
      countsByDoc.set(ann.docId, bucket);
    }
    if (ann.type === 'note') {
      bucket.notes++;
      totalNotes++;
    } else if (ann.type === 'highlight') {
      bucket.highlights++;
      totalHighlights++;
    } else if (ann.type === 'ink') {
      bucket.ink++;
      totalInk++;
    }
  }

  let totalReadingTimeMs = 0;
  let booksCompleted = 0;
  let booksInProgress = 0;
  let maxDocAnnotations = 0;

  const perDocument: DocumentReadingStat[] = documents.map((doc) => {
    const bucket = countsByDoc.get(doc.id) || { notes: 0, highlights: 0, ink: 0 };
    const totalAnnotations = bucket.notes + bucket.highlights + bucket.ink;
    if (totalAnnotations > maxDocAnnotations) {
      maxDocAnnotations = totalAnnotations;
    }

    const completed = isDocumentCompleted(doc);
    if (completed) {
      booksCompleted++;
    } else if (doc.lastPage > 1 || (doc.readingTimeMs || 0) > 0 || totalAnnotations > 0) {
      booksInProgress++;
    }

    const readingTimeMs = Math.max(0, doc.readingTimeMs || 0);
    totalReadingTimeMs += readingTimeMs;

    const progressPct = completed
      ? 100
      : doc.pageCount > 0
        ? Math.min(99, Math.max(0, Math.round((doc.lastPage / doc.pageCount) * 100)))
        : 0;

    return {
      docId: doc.id,
      title: doc.title,
      pageCount: doc.pageCount,
      lastPage: doc.lastPage,
      progressPct,
      isCompleted: completed,
      readingTimeMs,
      notesCount: bucket.notes,
      highlightsCount: bucket.highlights,
      inkCount: bucket.ink,
      totalAnnotations,
      lastOpenedAt: doc.lastOpenedAt || doc.createdAt,
      hasLocalFile: doc.hasLocalFile,
    };
  });

  perDocument.sort((a, b) => {
    if (b.totalAnnotations !== a.totalAnnotations) return b.totalAnnotations - a.totalAnnotations;
    return b.readingTimeMs - a.readingTimeMs;
  });

  return {
    totalReadingTimeMs,
    totalBooks: documents.length,
    booksCompleted,
    booksInProgress,
    totalAnnotations: totalNotes + totalHighlights + totalInk,
    totalNotes,
    totalHighlights,
    totalInk,
    maxDocAnnotations,
    perDocument,
  };
}
