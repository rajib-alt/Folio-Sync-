import type { AnnotationRecord, PageTextEntry, PdfDocumentMeta, SearchResult } from '../types';

function makeSnippet(
  text: string,
  matchIndex: number,
  queryLength: number,
  contextRadius = 46
): { snippet: string; matchStart: number; matchLength: number } {
  const start = Math.max(0, matchIndex - contextRadius);
  const end = Math.min(text.length, matchIndex + queryLength + contextRadius);
  const prefix = start > 0 ? '…' : '';
  const suffix = end < text.length ? '…' : '';
  const core = text.slice(start, end).replace(/\s+/g, ' ');
  // Recalculate safe offset after whitespace collapse
  const rawSlice = text.slice(start, matchIndex).replace(/\s+/g, ' ');
  const matchStart = prefix.length + rawSlice.length;
  return {
    snippet: `${prefix}${core}${suffix}`,
    matchStart,
    matchLength: queryLength,
  };
}

/**
 * Fast, deterministic client-side search across annotations/notes and cached PDF page text.
 * Supports case-insensitive multi-token matching and ranks notes above body text.
 */
export function searchWorkspace(params: {
  query: string;
  documents: PdfDocumentMeta[];
  annotations: AnnotationRecord[];
  pageTexts: PageTextEntry[];
  scopeDocId?: string;
  limit?: number;
}): SearchResult[] {
  const { query, documents, annotations, pageTexts, scopeDocId, limit = 120 } = params;
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  const qLower = trimmed.toLowerCase();
  const docMap = new Map(documents.map((d) => [d.id, d]));
  const results: SearchResult[] = [];

  // 1. Search active notes and labeled highlights first (highest priority)
  for (const ann of annotations) {
    if (ann.deleted) continue;
    if (scopeDocId && ann.docId !== scopeDocId) continue;
    const doc = docMap.get(ann.docId);
    if (!doc) continue;

    const title = ann.title || '';
    const content = ann.content || '';
    const tags = (ann.tags || []).join(' ');
    const combined = [title, content, tags].filter(Boolean).join(' — ');
    if (!combined) continue;

    const idx = combined.toLowerCase().indexOf(qLower);
    if (idx === -1) continue;

    const { snippet, matchStart, matchLength } = makeSnippet(combined, idx, trimmed.length, 48);
    results.push({
      id: `ann-${ann.id}`,
      docId: ann.docId,
      docTitle: doc.title,
      page: ann.page,
      source: ann.type === 'note' ? 'note' : 'highlight',
      snippet,
      matchStart,
      matchLength,
      annotationId: ann.id,
      title: ann.title || (ann.type === 'note' ? 'Note' : 'Highlight note'),
      color: ann.color,
    });
    if (results.length >= limit) return results;
  }

  // 2. Search cached PDF text entries
  for (const entry of pageTexts) {
    if (scopeDocId && entry.docId !== scopeDocId) continue;
    const doc = docMap.get(entry.docId);
    if (!doc) continue;
    if (!entry.text) continue;

    const lower = entry.text.toLowerCase();
    let fromIdx = 0;
    let perPageHits = 0;

    while (perPageHits < 2 && results.length < limit) {
      const idx = lower.indexOf(qLower, fromIdx);
      if (idx === -1) break;
      const { snippet, matchStart, matchLength } = makeSnippet(entry.text, idx, trimmed.length, 42);
      results.push({
        id: `pdf-${entry.docId}-${entry.page}-${idx}`,
        docId: entry.docId,
        docTitle: doc.title,
        page: entry.page,
        source: 'pdf',
        snippet,
        matchStart,
        matchLength,
      });
      perPageHits++;
      fromIdx = idx + qLower.length;
    }

    if (results.length >= limit) return results;
  }

  return results;
}
