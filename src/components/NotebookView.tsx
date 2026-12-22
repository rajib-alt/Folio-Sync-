import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Check,
  Copy,
  Highlighter,
  Layers,
  Search,
  StickyNote,
} from 'lucide-react';
import type {
  AnnotationColor,
  AnnotationRecord,
  LibrarySubject,
  PdfDocumentMeta,
} from '../types';
import { ANNOTATION_COLORS } from '../types';
import { LIBRARY_SUBJECTS, SUBJECT_LABEL_MAP } from '../utils/libraryOrg';
import {
  buildNotebookItems,
  filterNotebookItems,
  formatNotebookAsMarkdown,
  type NotebookItemKind,
} from '../utils/notebook';
import { buildFlashcardsFromNotebook } from '../utils/flashcards';
import { formatRelativeTime } from '../utils/format';
import { FlashcardsModal } from './FlashcardsModal';

interface NotebookViewProps {
  documents: PdfDocumentMeta[];
  annotations: AnnotationRecord[];
  onBackToLibrary: () => void;
  onOpenPage: (docId: string, page: number, annotationId?: string) => void;
  onNotify?: (msg: string) => void;
}

const COLOR_FILTERS: Array<AnnotationColor | 'all'> = ['all', 'amber', 'sage', 'sky', 'coral', 'ink'];

export function NotebookView({
  documents,
  annotations,
  onBackToLibrary,
  onOpenPage,
  onNotify,
}: NotebookViewProps) {
  const [subject, setSubject] = useState<LibrarySubject | 'all'>('all');
  const [docId, setDocId] = useState<string>('all');
  const [kind, setKind] = useState<NotebookItemKind | 'all'>('all');
  const [color, setColor] = useState<AnnotationColor | 'all'>('all');
  const [query, setQuery] = useState('');
  const [copiedMd, setCopiedMd] = useState(false);
  const [flashcardsOpen, setFlashcardsOpen] = useState(false);

  const allItems = useMemo(
    () => buildNotebookItems(documents, annotations),
    [documents, annotations]
  );

  const filteredItems = useMemo(
    () => filterNotebookItems(allItems, { subject, docId, kind, color, query }),
    [allItems, subject, docId, kind, color, query]
  );

  const subjectCounts = useMemo(() => {
    const map = new Map<LibrarySubject, number>();
    for (const item of allItems) {
      map.set(item.subject, (map.get(item.subject) || 0) + 1);
    }
    return map;
  }, [allItems]);

  const flashcards = useMemo(
    () => buildFlashcardsFromNotebook(filteredItems),
    [filteredItems]
  );

  const handleCopyMarkdown = async () => {
    const md = formatNotebookAsMarkdown(filteredItems);
    try {
      await navigator.clipboard.writeText(md);
      setCopiedMd(true);
      onNotify?.(`Copied ${filteredItems.length} item${filteredItems.length === 1 ? '' : 's'} as Markdown.`);
      window.setTimeout(() => setCopiedMd(false), 1800);
    } catch {
      onNotify?.('Clipboard access unavailable.');
    }
  };

  return (
    <main className="flex-1 overflow-y-auto studio-scroll">
      <div className="max-w-6xl mx-auto px-4 sm:px-8 py-8 sm:py-12 pb-24 space-y-6">
        {/* Heading */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-[#E5E3DC] dark:border-[#2E2C28]">
          <div className="space-y-2">
            <button
              type="button"
              onClick={onBackToLibrary}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#62605A] dark:text-[#9A968C] hover:text-[#1C1B18] dark:hover:text-[#ECEAE4] transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              Back to library
            </button>
            <h1
              className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-[#1C1B18] dark:text-[#ECEAE4]"
              style={{ textWrap: 'balance' }}
            >
              Study notebook
            </h1>
            <p className="text-sm text-[#62605A] dark:text-[#9A968C]">
              Every note, highlight, and bookmark gathered from all your books for fast revision.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={filteredItems.length === 0}
              onClick={handleCopyMarkdown}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] px-3.5 py-2 text-xs font-medium text-[#1C1B18] dark:text-[#ECEAE4] hover:border-[#1B5E63] disabled:opacity-40 transition-colors"
            >
              {copiedMd ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedMd ? 'Copied Markdown' : 'Copy Markdown'}
            </button>
            <button
              type="button"
              data-testid="open-flashcards-btn"
              disabled={flashcards.length === 0}
              onClick={() => setFlashcardsOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1B5E63] hover:bg-[#14494D] disabled:opacity-40 text-white px-4 py-2 text-xs font-medium transition-colors"
            >
              <Layers className="w-3.5 h-3.5" aria-hidden="true" />
              Study flashcards ({flashcards.length})
            </button>
          </div>
        </div>

        {/* Subject underline shelf tabs */}
        <div
          role="tablist"
          aria-label="Filter notebook by subject"
          className="flex items-center gap-5 overflow-x-auto no-scrollbar border-b border-[#E5E3DC] dark:border-[#2E2C28]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subject === 'all'}
            onClick={() => setSubject('all')}
            className={`pb-3 text-sm font-medium whitespace-nowrap border-b-2 transition-colors ${
              subject === 'all'
                ? 'border-[#1B5E63] dark:border-[#5EB5BC] text-[#1C1B18] dark:text-[#ECEAE4]'
                : 'border-transparent text-[#62605A] dark:text-[#9A968C] hover:text-[#1C1B18] dark:hover:text-[#ECEAE4]'
            }`}
          >
            All <span className="font-mono-tabular text-xs opacity-70">{allItems.length}</span>
          </button>
          {LIBRARY_SUBJECTS.map((opt) => {
            const count = subjectCounts.get(opt.id) || 0;
            if (count === 0 && subject !== opt.id) return null;
            return (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={subject === opt.id}
                onClick={() => setSubject(opt.id)}
                className={`pb-3 text-sm font-medium whitespace-nowrap border-b-2 transition-colors ${
                  subject === opt.id
                    ? 'border-[#1B5E63] dark:border-[#5EB5BC] text-[#1C1B18] dark:text-[#ECEAE4]'
                    : 'border-transparent text-[#62605A] dark:text-[#9A968C] hover:text-[#1C1B18] dark:hover:text-[#ECEAE4]'
                }`}
              >
                {opt.label} <span className="font-mono-tabular text-xs opacity-70">{count}</span>
              </button>
            );
          })}
        </div>

        {/* Filter bar */}
        <div className="flex flex-col md:flex-row md:items-center gap-3">
          <div className="relative flex-1 min-w-0">
            <Search className="w-3.5 h-3.5 text-[#62605A] dark:text-[#9A968C] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              type="text"
              data-testid="notebook-search-input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter notes, highlights, or bookmarks…"
              className="w-full rounded-lg border border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] pl-9 pr-3 py-2 text-xs text-[#1C1B18] dark:text-[#ECEAE4] placeholder:text-[#8E8B84]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by book"
              value={docId}
              onChange={(e) => setDocId(e.target.value)}
              className="rounded-lg border border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] px-2.5 py-2 text-xs text-[#1C1B18] dark:text-[#ECEAE4] max-w-[200px]"
            >
              <option value="all">All books</option>
              {documents.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by item type"
              value={kind}
              onChange={(e) => setKind(e.target.value as NotebookItemKind | 'all')}
              className="rounded-lg border border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] px-2.5 py-2 text-xs text-[#1C1B18] dark:text-[#ECEAE4]"
            >
              <option value="all">All types</option>
              <option value="note">Notes</option>
              <option value="highlight">Highlights</option>
              <option value="bookmark">Bookmarks</option>
            </select>

            <div className="inline-flex items-center gap-1 rounded-lg border border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] px-2 py-1.5">
              {COLOR_FILTERS.map((c) => {
                const active = color === c;
                if (c === 'all') {
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setColor('all')}
                      className={`px-1.5 py-0.5 text-[11px] rounded ${
                        active
                          ? 'bg-[#1C1B18] text-white dark:bg-[#ECEAE4] dark:text-[#141413] font-medium'
                          : 'text-[#62605A] dark:text-[#9A968C]'
                      }`}
                    >
                      All
                    </button>
                  );
                }
                return (
                  <button
                    key={c}
                    type="button"
                    aria-label={`Filter color ${ANNOTATION_COLORS[c].label}`}
                    onClick={() => setColor(c)}
                    className={`w-4 h-4 rounded-full transition-transform ${ANNOTATION_COLORS[c].dotClass} ${
                      active ? 'ring-2 ring-offset-1 ring-[#1B5E63] dark:ring-[#5EB5BC] scale-110' : 'opacity-70 hover:opacity-100'
                    }`}
                  />
                );
              })}
            </div>
          </div>
        </div>

        {/* Entries list */}
        {filteredItems.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#D6D3CB] dark:border-[#3A3833] bg-white/60 dark:bg-[#1D1C1A]/60 py-14 px-6 text-center space-y-2">
            <StickyNote className="w-7 h-7 mx-auto text-[#62605A] dark:text-[#9A968C]" aria-hidden="true" />
            <p className="text-sm font-medium text-[#1C1B18] dark:text-[#ECEAE4]">
              {allItems.length === 0 ? 'Your study notebook is empty' : 'No matching items found'}
            </p>
            <p className="text-xs text-[#62605A] dark:text-[#9A968C]">
              {allItems.length === 0
                ? 'Highlight passages, add notes, or bookmark key pages while reading any book.'
                : 'Try clearing your search or switching subject/type filters.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredItems.map((item) => {
              const Icon =
                item.kind === 'note'
                  ? StickyNote
                  : item.kind === 'highlight'
                    ? Highlighter
                    : Bookmark;
              const accentHex = ANNOTATION_COLORS[item.color]?.hex || '#F2C94C';
              return (
                <article
                  key={item.id}
                  data-testid="notebook-card"
                  className="rounded-xl border border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] p-4 flex flex-col justify-between gap-3"
                  style={{ borderLeftWidth: '3px', borderLeftColor: accentHex }}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#62605A] dark:text-[#9A968C]">
                      <span className="inline-flex items-center gap-1.5 truncate">
                        <Icon className="w-3.5 h-3.5 shrink-0 text-[#1B5E63] dark:text-[#5EB5BC]" aria-hidden="true" />
                        <span className="truncate font-medium text-[#1C1B18] dark:text-[#ECEAE4]">
                          {item.docTitle}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="shrink-0">{SUBJECT_LABEL_MAP[item.subject]}</span>
                      </span>
                      <span className="font-mono-tabular shrink-0">p.{item.page}</span>
                    </div>
                    <h3 className="font-display text-base font-semibold text-[#1C1B18] dark:text-[#ECEAE4]">
                      {item.title}
                    </h3>
                    {item.body && (
                      <p className="text-xs text-[#4A4843] dark:text-[#C7C3BA] leading-relaxed whitespace-pre-wrap line-clamp-5">
                        {item.body}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#EFEDE8] dark:border-[#2A2925] text-[11px] text-[#62605A] dark:text-[#9A968C]">
                    <span>
                      <span className="capitalize">{item.kind}</span> · {formatRelativeTime(item.createdAt)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onOpenPage(item.docId, item.page, item.annotationId)}
                      className="font-medium text-[#1B5E63] dark:text-[#5EB5BC] hover:underline"
                    >
                      Open page →
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      <FlashcardsModal
        open={flashcardsOpen}
        cards={flashcards}
        onClose={() => setFlashcardsOpen(false)}
        onOpenPage={onOpenPage}
      />
    </main>
  );
}
