import { useMemo } from 'react';
import { ArrowLeft, BookOpen, CheckCircle2, Circle } from 'lucide-react';
import type { AnnotationRecord, PdfDocumentMeta } from '../types';
import { computeReadingStats, formatReadingDuration } from '../utils/readingStats';
import { formatRelativeTime } from '../utils/format';

interface StatsViewProps {
  documents: PdfDocumentMeta[];
  annotations: AnnotationRecord[];
  onBackToLibrary: () => void;
  onOpenDoc: (docId: string) => void;
  onToggleCompleted: (docId: string) => void;
}

export function StatsView({
  documents,
  annotations,
  onBackToLibrary,
  onOpenDoc,
  onToggleCompleted,
}: StatsViewProps) {
  const stats = useMemo(
    () => computeReadingStats(documents, annotations),
    [documents, annotations]
  );

  const notesPct =
    stats.totalAnnotations > 0 ? (stats.totalNotes / stats.totalAnnotations) * 100 : 0;
  const highlightsPct =
    stats.totalAnnotations > 0 ? (stats.totalHighlights / stats.totalAnnotations) * 100 : 0;
  const inkPct =
    stats.totalAnnotations > 0 ? (stats.totalInk / stats.totalAnnotations) * 100 : 0;

  return (
    <main className="flex-1 overflow-y-auto studio-scroll">
      <div className="max-w-6xl mx-auto px-4 sm:px-8 py-8 sm:py-12 pb-24 space-y-8">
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
              Reading statistics
            </h1>
            <p className="text-sm text-[#62605A] dark:text-[#9A968C]">
              Active reading time, completed books, and annotation activity tracked locally on this device.
            </p>
          </div>
          <div className="text-xs text-[#62605A] dark:text-[#9A968C] tabular-nums">
            {stats.totalBooks} document{stats.totalBooks === 1 ? '' : 's'}
            <span aria-hidden="true"> · </span>
            {stats.booksInProgress} in progress
          </div>
        </div>

        {/* Summary KPI Strip (3 single-elevation hairline cards) */}
        <section
          aria-label="Reading summary metrics"
          className="grid grid-cols-1 sm:grid-cols-3 gap-4"
        >
          <div className="rounded-xl border border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] p-5 space-y-1.5">
            <div className="text-xs text-[#62605A] dark:text-[#9A968C]">Total reading time</div>
            <div
              data-testid="stat-total-reading-time"
              className="font-mono-tabular text-3xl font-medium text-[#1C1B18] dark:text-[#ECEAE4]"
            >
              {formatReadingDuration(stats.totalReadingTimeMs)}
            </div>
            <div className="text-xs text-[#62605A] dark:text-[#9A968C] tabular-nums">
              Tracked while pages are open
            </div>
          </div>

          <div className="rounded-xl border border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] p-5 space-y-1.5">
            <div className="text-xs text-[#62605A] dark:text-[#9A968C]">Books completed</div>
            <div
              data-testid="stat-books-completed"
              className="font-mono-tabular text-3xl font-medium text-[#1C1B18] dark:text-[#ECEAE4]"
            >
              {stats.booksCompleted}
              <span className="text-lg text-[#62605A] dark:text-[#9A968C]">
                {' '}/ {stats.totalBooks}
              </span>
            </div>
            <div className="text-xs text-[#62605A] dark:text-[#9A968C] tabular-nums">
              {stats.booksInProgress} in progress
            </div>
          </div>

          <div className="rounded-xl border border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] p-5 space-y-1.5">
            <div className="text-xs text-[#62605A] dark:text-[#9A968C]">Total annotations</div>
            <div
              data-testid="stat-total-annotations"
              className="font-mono-tabular text-3xl font-medium text-[#1C1B18] dark:text-[#ECEAE4]"
            >
              {stats.totalAnnotations}
            </div>
            <div className="text-xs text-[#62605A] dark:text-[#9A968C] tabular-nums">
              {stats.totalNotes} note{stats.totalNotes === 1 ? '' : 's'}
              <span aria-hidden="true"> · </span>
              {stats.totalHighlights} highlight{stats.totalHighlights === 1 ? '' : 's'}
              <span aria-hidden="true"> · </span>
              {stats.totalInk} ink
            </div>
          </div>
        </section>

        {/* Annotation Mix Proportion Bar */}
        {stats.totalAnnotations > 0 && (
          <section
            aria-label="Annotation breakdown"
            className="rounded-xl border border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] p-5 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#1C1B18] dark:text-[#ECEAE4]">
                Annotation mix
              </h2>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#62605A] dark:text-[#9A968C] tabular-nums">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#1B5E63] dark:bg-[#5EB5BC]" aria-hidden="true" />
                  Notes: {stats.totalNotes}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#E2B535]" aria-hidden="true" />
                  Highlights: {stats.totalHighlights}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#5D666A] dark:bg-[#9BA3A7]" aria-hidden="true" />
                  Ink: {stats.totalInk}
                </span>
              </div>
            </div>
            <div className="h-2.5 w-full rounded-full overflow-hidden flex bg-[#EFEDE8] dark:bg-[#2A2925]">
              {notesPct > 0 && (
                <div
                  className="h-full bg-[#1B5E63] dark:bg-[#5EB5BC]"
                  style={{ width: `${notesPct}%` }}
                />
              )}
              {highlightsPct > 0 && (
                <div
                  className="h-full bg-[#E2B535]"
                  style={{ width: `${highlightsPct}%` }}
                />
              )}
              {inkPct > 0 && (
                <div
                  className="h-full bg-[#5D666A] dark:bg-[#9BA3A7]"
                  style={{ width: `${inkPct}%` }}
                />
              )}
            </div>
          </section>
        )}

        {/* Per-Document Annotation & Progress Table */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-semibold text-[#1C1B18] dark:text-[#ECEAE4]">
              Annotations per document
            </h2>
            <span className="text-xs text-[#62605A] dark:text-[#9A968C]">
              Sorted by total annotations
            </span>
          </div>

          {stats.perDocument.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#D6D3CB] dark:border-[#3A3833] bg-white/60 dark:bg-[#1D1C1A]/60 py-14 px-6 text-center">
              <BookOpen className="w-7 h-7 mx-auto text-[#62605A] dark:text-[#9A968C]" aria-hidden="true" />
              <p className="mt-3 text-sm text-[#62605A] dark:text-[#9A968C]">
                No documents yet. Import a PDF in your library to start tracking reading time and annotations.
              </p>
              <button
                type="button"
                onClick={onBackToLibrary}
                className="mt-4 rounded-lg bg-[#1B5E63] hover:bg-[#14494D] text-white px-4 py-2 text-xs font-medium transition-colors"
              >
                Go to library
              </button>
            </div>
          ) : (
            <div className="rounded-xl border border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] overflow-hidden">
              {/* Desktop Header */}
              <div className="hidden md:grid grid-cols-[minmax(200px,2fr)_140px_90px_70px_84px_60px_140px] gap-4 px-5 py-3 border-b border-[#E5E3DC] dark:border-[#2E2C28] bg-[#F8F7F4] dark:bg-[#161513] text-xs font-medium text-[#62605A] dark:text-[#9A968C]">
                <div>Document</div>
                <div>Progress</div>
                <div className="text-right">Time</div>
                <div className="text-right">Notes</div>
                <div className="text-right">Highlights</div>
                <div className="text-right">Ink</div>
                <div className="text-right">Total marks</div>
              </div>

              <div className="divide-y divide-[#E5E3DC] dark:divide-[#2E2C28]">
                {stats.perDocument.map((row) => {
                  const barPct =
                    stats.maxDocAnnotations > 0
                      ? Math.round((row.totalAnnotations / stats.maxDocAnnotations) * 100)
                      : 0;

                  return (
                    <div
                      key={row.docId}
                      data-testid={`stats-doc-row-${row.docId}`}
                      className="px-4 sm:px-5 py-4 flex flex-col md:grid md:grid-cols-[minmax(200px,2fr)_140px_90px_70px_84px_60px_140px] gap-3 md:gap-4 md:items-center hover:bg-[#FAF9F6] dark:hover:bg-[#23221F] transition-colors"
                    >
                      {/* Title & completion toggle */}
                      <div className="min-w-0 flex items-start gap-2.5">
                        <button
                          type="button"
                          onClick={() => onToggleCompleted(row.docId)}
                          aria-label={
                            row.isCompleted
                              ? `Mark ${row.title} as in progress`
                              : `Mark ${row.title} as completed`
                          }
                          title={row.isCompleted ? 'Completed — click to mark in progress' : 'Mark completed'}
                          className="mt-0.5 shrink-0 text-[#1B5E63] dark:text-[#5EB5BC] hover:opacity-80"
                        >
                          {row.isCompleted ? (
                            <CheckCircle2 className="w-4 h-4" />
                          ) : (
                            <Circle className="w-4 h-4 text-[#B8B4AA] dark:text-[#524F49]" />
                          )}
                        </button>
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => onOpenDoc(row.docId)}
                            className="text-left text-sm font-medium text-[#1C1B18] dark:text-[#ECEAE4] hover:text-[#1B5E63] dark:hover:text-[#5EB5BC] transition-colors truncate block max-w-full"
                          >
                            {row.title}
                          </button>
                          <div className="text-[11px] text-[#62605A] dark:text-[#9A968C] tabular-nums">
                            {row.isCompleted ? 'Completed' : `Page ${row.lastPage} of ${row.pageCount}`}
                            <span aria-hidden="true"> · </span>
                            Opened {formatRelativeTime(row.lastOpenedAt)}
                          </div>
                        </div>
                      </div>

                      {/* Progress bar */}
                      <div className="flex items-center gap-2.5 pl-6 md:pl-0">
                        <div className="flex-1 h-1.5 rounded-full bg-[#EFEDE8] dark:bg-[#2A2925] overflow-hidden">
                          <div
                            className="h-full bg-[#1B5E63] dark:bg-[#5EB5BC]"
                            style={{ width: `${row.progressPct}%` }}
                          />
                        </div>
                        <span className="font-mono-tabular text-xs text-[#62605A] dark:text-[#9A968C] w-9 text-right">
                          {row.progressPct}%
                        </span>
                      </div>

                      {/* Numeric breakdown (inline row on mobile, right-aligned columns on desktop) */}
                      <div className="pl-6 md:pl-0 flex flex-wrap items-center gap-x-4 gap-y-1 md:contents text-xs font-mono-tabular text-[#1C1B18] dark:text-[#ECEAE4]">
                        <div className="md:text-right">
                          <span className="md:hidden text-[#62605A] dark:text-[#9A968C] font-sans mr-1">Time:</span>
                          {formatReadingDuration(row.readingTimeMs)}
                        </div>
                        <div className="md:text-right">
                          <span className="md:hidden text-[#62605A] dark:text-[#9A968C] font-sans mr-1">Notes:</span>
                          {row.notesCount}
                        </div>
                        <div className="md:text-right">
                          <span className="md:hidden text-[#62605A] dark:text-[#9A968C] font-sans mr-1">Highlights:</span>
                          {row.highlightsCount}
                        </div>
                        <div className="md:text-right">
                          <span className="md:hidden text-[#62605A] dark:text-[#9A968C] font-sans mr-1">Ink:</span>
                          {row.inkCount}
                        </div>
                        <div className="w-full md:w-auto flex items-center justify-end gap-2.5 pt-1 md:pt-0">
                          <div className="w-20 h-1.5 rounded-full bg-[#EFEDE8] dark:bg-[#2A2925] overflow-hidden">
                            <div
                              className="h-full bg-[#E2B535]"
                              style={{ width: `${barPct}%` }}
                            />
                          </div>
                          <span className="w-6 text-right font-medium">{row.totalAnnotations}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
