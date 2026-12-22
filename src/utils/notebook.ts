import type {
  AnnotationColor,
  AnnotationRecord,
  LibrarySubject,
  PdfDocumentMeta,
} from '../types';
import { inferDocSubject } from './libraryOrg';

export type NotebookItemKind = 'note' | 'highlight' | 'bookmark';

export interface NotebookItem {
  id: string;
  docId: string;
  docTitle: string;
  subject: LibrarySubject;
  page: number;
  kind: NotebookItemKind;
  color: AnnotationColor;
  title: string;
  body: string;
  tags: string[];
  createdAt: number;
  annotationId?: string;
}

export interface NotebookFilterOptions {
  subject: LibrarySubject | 'all';
  docId: string | 'all';
  kind: NotebookItemKind | 'all';
  color: AnnotationColor | 'all';
  query: string;
}

export function buildNotebookItems(
  documents: PdfDocumentMeta[],
  annotations: AnnotationRecord[]
): NotebookItem[] {
  const docMap = new Map<string, PdfDocumentMeta>();
  for (const d of documents) docMap.set(d.id, d);

  const items: NotebookItem[] = [];

  for (const ann of annotations) {
    if (ann.deleted) continue;
    if (ann.type === 'ink') continue;
    const doc = docMap.get(ann.docId);
    if (!doc) continue;

    const subject = inferDocSubject(doc);
    if (ann.type === 'note') {
      items.push({
        id: `ann_${ann.id}`,
        docId: doc.id,
        docTitle: doc.title,
        subject,
        page: ann.page,
        kind: 'note',
        color: ann.color || 'amber',
        title: ann.title?.trim() || `Note on Page ${ann.page}`,
        body: ann.content?.trim() || '',
        tags: ann.tags || [],
        createdAt: ann.updatedAt || ann.createdAt || 0,
        annotationId: ann.id,
      });
    } else if (ann.type === 'highlight') {
      const label = ann.title?.trim() || '';
      const content = ann.content?.trim() || '';
      items.push({
        id: `ann_${ann.id}`,
        docId: doc.id,
        docTitle: doc.title,
        subject,
        page: ann.page,
        kind: 'highlight',
        color: ann.color || 'amber',
        title: label || `Highlight on Page ${ann.page}`,
        body: content || 'Highlighted passage in book',
        tags: ann.tags || [],
        createdAt: ann.updatedAt || ann.createdAt || 0,
        annotationId: ann.id,
      });
    }
  }

  for (const doc of documents) {
    const subject = inferDocSubject(doc);
    for (const bm of doc.bookmarks || []) {
      items.push({
        id: `bm_${doc.id}_${bm.page}`,
        docId: doc.id,
        docTitle: doc.title,
        subject,
        page: bm.page,
        kind: 'bookmark',
        color: 'sky',
        title: bm.label?.trim() || `Bookmarked Page ${bm.page}`,
        body: bm.label?.trim()
          ? `Saved bookmark on page ${bm.page} of ${doc.title}`
          : `Important page marked for revision (${doc.title}, page ${bm.page})`,
        tags: ['bookmark'],
        createdAt: bm.createdAt || 0,
      });
    }
  }

  return items.sort((a, b) => {
    if (b.createdAt !== a.createdAt) return b.createdAt - a.createdAt;
    return a.page - b.page;
  });
}

export function filterNotebookItems(
  items: NotebookItem[],
  opts: NotebookFilterOptions
): NotebookItem[] {
  const q = opts.query.trim().toLowerCase();
  return items.filter((item) => {
    if (opts.subject !== 'all' && item.subject !== opts.subject) return false;
    if (opts.docId !== 'all' && item.docId !== opts.docId) return false;
    if (opts.kind !== 'all' && item.kind !== opts.kind) return false;
    if (opts.color !== 'all' && item.color !== opts.color) return false;
    if (q) {
      const haystack = `${item.title} ${item.body} ${item.docTitle} ${item.tags.join(' ')}`.toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}

export function formatNotebookAsMarkdown(items: NotebookItem[]): string {
  if (items.length === 0) return '# FolioSync Notes\n\nNo matching notes yet.';
  const byDoc = new Map<string, NotebookItem[]>();
  for (const item of items) {
    const list = byDoc.get(item.docTitle) || [];
    list.push(item);
    byDoc.set(item.docTitle, list);
  }
  const lines: string[] = ['# FolioSync Study Notebook', ''];
  for (const [docTitle, docItems] of byDoc.entries()) {
    lines.push(`## ${docTitle}`, '');
    const sorted = [...docItems].sort((a, b) => a.page - b.page);
    for (const item of sorted) {
      const kindLabel =
        item.kind === 'note' ? 'Note' : item.kind === 'highlight' ? 'Highlight' : 'Bookmark';
      lines.push(`### Page ${item.page} · ${kindLabel}: ${item.title}`);
      if (item.body && item.body !== 'Highlighted passage in book') {
        lines.push('', item.body);
      }
      lines.push('');
    }
  }
  return lines.join('\n').trim();
}
