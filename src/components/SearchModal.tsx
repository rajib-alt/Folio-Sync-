import { useEffect, useMemo, useRef, useState } from 'react';
import { FileText, Highlighter, Search, StickyNote, X } from 'lucide-react';
import type { AnnotationRecord, PageTextEntry, PdfDocumentMeta, SearchResult } from '../types';
import { searchWorkspace } from '../utils/searchEngine';

interface SearchModalProps {
  open: boolean;
  documents: PdfDocumentMeta[];
  annotations: AnnotationRecord[];
  pageTexts: PageTextEntry[];
  activeDocId: string | null;
  onClose: () => void;
  onJumpToResult: (result: SearchResult) => void;
}

export function SearchModal({
  open,
  documents,
  annotations,
  pageTexts,
  activeDocId,
  onClose,
  onJumpToResult,
}: SearchModalProps) {
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<'all' | 'current'>(activeDocId ? 'current' : 'all');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setScope(activeDocId ? 'current' : 'all');
      setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [open, activeDocId]);

  const results = useMemo(() => {
    if (!open || query.trim().length < 2) return [];
    return searchWorkspace({
      query,
      documents,
      annotations,
      pageTexts,
      scopeDocId: scope === 'current' && activeDocId ? activeDocId : undefined,
      limit: 80,
    });
  }, [open, query, documents, annotations, pageTexts, scope, activeDocId]);

  if (!open) return null;

  const renderHighlightedSnippet = (r: SearchResult) => {
    const start = Math.max(0, r.matchStart);
    const end = Math.min(r.snippet.length, start + r.matchLength);
    if (end <= start) return r.snippet;
    return (
      <>
        {r.snippet.slice(0, start)}
        <mark className="bg-[#F2C94C]/55 dark:bg-[#F2C94C]/35 text-inherit rounded-[2px] px-0.5">
          {r.snippet.slice(start, end)}
        </mark>
        {r.snippet.slice(end)}
      </>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/45 p-4 pt-12 sm:pt-20"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search notes and PDF content"
        className="w-full max-w-2xl rounded-2xl border border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] shadow-xl overflow-hidden flex flex-col max-h-[80vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Input Header */}
        <div className="p-4 border-b border-[#E5E3DC] dark:border-[#2E2C28] flex items-center gap-3">
          <Search className="w-4 h-4 text-[#62605A] dark:text-[#9A968C] shrink-0" aria-hidden="true" />
          <label htmlFor="global-search-input" className="sr-only">
            Search notes and PDF content
          </label>
          <input
            ref={inputRef}
            id="global-search-input"
            type="text"
            role="searchbox"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search notes, highlights, or PDF text (e.g. lichen, holdfast)…"
            className="flex-1 bg-transparent text-sm sm:text-base text-[#1C1B18] dark:text-[#ECEAE4] placeholder:text-[#8E8B84] focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="text-xs text-[#62605A] dark:text-[#9A968C] hover:text-[#1C1B18] dark:hover:text-[#ECEAE4] px-2 py-1 rounded"
            >
              Clear
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="p-1.5 rounded-lg text-[#62605A] dark:text-[#9A968C] hover:text-[#1C1B18] dark:hover:text-[#ECEAE4]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scope segmented filter */}
        <div className="px-4 py-2.5 border-b border-[#E5E3DC] dark:border-[#2E2C28] bg-[#F8F7F4] dark:bg-[#161513] flex items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-[#E9E7E0] dark:bg-[#262522]">
            {activeDocId && (
              <button
                type="button"
                onClick={() => setScope('current')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                  scope === 'current'
                    ? 'bg-white dark:bg-[#1D1C1A] text-[#1C1B18] dark:text-[#ECEAE4] shadow-xs'
                    : 'text-[#62605A] dark:text-[#9A968C]'
                }`}
              >
                Current book
              </button>
            )}
            <button
              type="button"
              onClick={() => setScope('all')}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                scope === 'all'
                  ? 'bg-white dark:bg-[#1D1C1A] text-[#1C1B18] dark:text-[#ECEAE4] shadow-xs'
                  : 'text-[#62605A] dark:text-[#9A968C]'
              }`}
            >
              All library
            </button>
          </div>

          <span className="text-xs font-mono-tabular text-[#62605A] dark:text-[#9A968C]">
            {query.trim().length < 2 ? 'Type 2+ chars' : `${results.length} match${results.length === 1 ? '' : 'es'}`}
          </span>
        </div>

        {/* Results */}
        <div className="flex-1 overflow-y-auto studio-scroll divide-y divide-[#E5E3DC] dark:divide-[#2E2C28]">
          {query.trim().length < 2 ? (
            <div className="p-8 text-center text-xs text-[#62605A] dark:text-[#9A968C]">
              Instant offline search scans all your notes, highlight labels, and indexed PDF pages without sending queries online.
            </div>
          ) : results.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#62605A] dark:text-[#9A968C]">
              No matches found for “{query}”.
            </div>
          ) : (
            results.map((r) => {
              const Icon = r.source === 'note' ? StickyNote : r.source === 'highlight' ? Highlighter : FileText;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    onJumpToResult(r);
                    onClose();
                  }}
                  className="w-full text-left px-4 py-3.5 hover:bg-[#F8F7F4] dark:hover:bg-[#242320] transition-colors flex items-start gap-3"
                >
                  <Icon className="w-4 h-4 mt-0.5 text-[#1B5E63] dark:text-[#5EB5BC] shrink-0" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-[11px] text-[#62605A] dark:text-[#9A968C]">
                      <span className="truncate font-medium text-[#1C1B18] dark:text-[#ECEAE4]">
                        {r.docTitle}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular shrink-0">Page {r.page}</span>
                      <span aria-hidden="true">·</span>
                      <span className="shrink-0">
                        {r.source === 'note' ? 'Note' : r.source === 'highlight' ? 'Highlight' : 'PDF text'}
                      </span>
                    </div>
                    <p className="mt-1 text-xs sm:text-sm text-[#4A4843] dark:text-[#C7C3BA] leading-relaxed">
                      {renderHighlightedSnippet(r)}
                    </p>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
