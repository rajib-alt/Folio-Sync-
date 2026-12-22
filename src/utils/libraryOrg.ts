import type { AnnotationRecord, LibrarySubject, PdfDocumentMeta } from '../types';

export type SubjectShelfId = 'all' | LibrarySubject;
export type LibrarySortKey = 'recent' | 'title' | 'progress' | 'most-notes' | 'size';

export interface SubjectShelfDef {
  id: LibrarySubject;
  label: string;
}

/** Primary shelves always shown in the Library shelf bar in requested order. */
export const PRIMARY_LIBRARY_SUBJECTS: LibrarySubject[] = [
  'math',
  'gk',
  'bangla',
  'english',
  'question-bank',
];

export const LIBRARY_SUBJECTS: SubjectShelfDef[] = [
  { id: 'math', label: 'Math' },
  { id: 'gk', label: 'GK' },
  { id: 'bangla', label: 'Bangla' },
  { id: 'english', label: 'English' },
  { id: 'question-bank', label: 'Question Bank' },
  { id: 'other', label: 'Other' },
];

export const SUBJECT_LABEL_MAP: Record<LibrarySubject, string> = {
  math: 'Math',
  gk: 'GK',
  bangla: 'Bangla',
  english: 'English',
  'question-bank': 'Question Bank',
  other: 'Other',
};

/** Normalizes any legacy stored shelf id (e.g. old 'job-solution') into current shelf ids. */
export function normalizeLibrarySubject(raw?: string | null): LibrarySubject | undefined {
  if (!raw) return undefined;
  if (raw === 'job-solution') return 'question-bank';
  if (raw in SUBJECT_LABEL_MAP) return raw as LibrarySubject;
  return undefined;
}

export function inferDocSubject(
  doc: Pick<PdfDocumentMeta, 'title' | 'fileName' | 'subject'>
): LibrarySubject {
  const normalized = normalizeLibrarySubject(doc.subject);
  if (normalized) {
    return normalized;
  }
  const hay = `${doc.title || ''} ${doc.fileName || ''}`.toLowerCase();
  if (/question\s*bank|job\s*solution|bcs|recent\s*job|bank\s*job|self\s*preparation|প্রশ্ন\s*ব্যাংক/.test(hay)) {
    return 'question-bank';
  }
  if (/bangla|bengali|বাংলা|ব্যাকরণ|সাহিত্য/.test(hay)) {
    return 'bangla';
  }
  if (/english|grammar|vocabulary|ielts|toefl/.test(hay)) {
    return 'english';
  }
  if (/math|গণিত|algebra|geometry|calculus|arithmetic|trigonometry|magic\s*math/.test(hay)) {
    return 'math';
  }
  if (/\bgk\b|general\s*knowledge|সাধারণ\s*জ্ঞান|bangladesh\s*affairs|international\s*affairs/.test(hay)) {
    return 'gk';
  }
  return 'other';
}

export function countDocsBySubject(documents: PdfDocumentMeta[]): Record<SubjectShelfId, number> {
  const counts: Record<SubjectShelfId, number> = {
    all: documents.length,
    math: 0,
    gk: 0,
    bangla: 0,
    english: 0,
    'question-bank': 0,
    other: 0,
  };
  for (const doc of documents) {
    const subj = inferDocSubject(doc);
    counts[subj]++;
  }
  return counts;
}

export function computeDocProgressRatio(doc: PdfDocumentMeta): number {
  if (doc.completedAt) return 1;
  if (!doc.pageCount || doc.pageCount <= 0) return 0;
  return Math.max(0, Math.min(1, (doc.lastPage || 1) / doc.pageCount));
}

export function filterAndSortLibraryDocs(params: {
  documents: PdfDocumentMeta[];
  annotations: AnnotationRecord[];
  searchQuery: string;
  subject: SubjectShelfId;
  sortBy: LibrarySortKey;
}): PdfDocumentMeta[] {
  const { documents, annotations, searchQuery, subject, sortBy } = params;
  const q = searchQuery.trim().toLowerCase();

  const noteCounts = new Map<string, number>();
  if (sortBy === 'most-notes') {
    for (const ann of annotations) {
      if (ann.deleted) continue;
      noteCounts.set(ann.docId, (noteCounts.get(ann.docId) || 0) + 1);
    }
  }

  const filtered = documents.filter((doc) => {
    if (subject !== 'all' && inferDocSubject(doc) !== subject) {
      return false;
    }
    if (!q) return true;
    const subjLabel = SUBJECT_LABEL_MAP[inferDocSubject(doc)].toLowerCase();
    return (
      doc.title.toLowerCase().includes(q) ||
      doc.fileName.toLowerCase().includes(q) ||
      subjLabel.includes(q) ||
      (doc.tags || []).some((t) => t.toLowerCase().includes(q))
    );
  });

  const sorted = [...filtered];
  sorted.sort((a, b) => {
    switch (sortBy) {
      case 'title':
        return a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' });
      case 'progress':
        return computeDocProgressRatio(b) - computeDocProgressRatio(a);
      case 'most-notes':
        return (noteCounts.get(b.id) || 0) - (noteCounts.get(a.id) || 0);
      case 'size':
        return (b.sizeBytes || 0) - (a.sizeBytes || 0);
      case 'recent':
      default:
        return (b.lastOpenedAt || b.updatedAt || 0) - (a.lastOpenedAt || a.updatedAt || 0);
    }
  });

  return sorted;
}
