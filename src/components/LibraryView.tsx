import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  CloudOff,
  FilePlus2,
  FolderOpen,
  HardDrive,
  Printer,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { AnnotationRecord, LibrarySubject, PdfDocumentMeta } from '../types';
import type { BatchImportProgress } from '../utils/batchImport';
import { formatBytes, formatRelativeTime } from '../utils/format';
import {
  LIBRARY_SUBJECTS,
  PRIMARY_LIBRARY_SUBJECTS,
  SUBJECT_LABEL_MAP,
  countDocsBySubject,
  filterAndSortLibraryDocs,
  inferDocSubject,
  type LibrarySortKey,
  type SubjectShelfId,
} from '../utils/libraryOrg';
import { PWAInstallButton } from './PWAInstallButton';

interface LibraryViewProps {
  documents: PdfDocumentMeta[];
  annotations: AnnotationRecord[];
  storageUsage: number;
  storageQuota: number;
  pendingSyncCount: number;
  isOnline: boolean;
  isCellular: boolean;
  isDriveConnected: boolean;
  driveLoading?: boolean;
  importProgress?: BatchImportProgress | null;
  transferStatus?: string | null;
  transferProgress?: number | null;
  onOpenDoc: (docId: string) => void;
  onImportFiles: (files: File[], options?: { isFolder?: boolean }) => void;
  onRefreshDrive?: () => void;
  onDeleteDoc: (doc: PdfDocumentMeta) => void;
  onRemoveLocalFile: (doc: PdfDocumentMeta) => void;
  onOpenSearch: () => void;
  onOpenSync: () => void;
  onPrintDoc: (doc: PdfDocumentMeta) => void;
  onUpdateDocSubject?: (docId: string, subject: LibrarySubject) => void;
}

export function LibraryView({
  documents,
  annotations,
  storageUsage,
  storageQuota,
  pendingSyncCount,
  isOnline,
  isCellular,
  isDriveConnected,
  driveLoading,
  importProgress,
  transferStatus,
  transferProgress,
  onOpenDoc,
  onImportFiles,
  onRefreshDrive,
  onDeleteDoc,
  onRemoveLocalFile,
  onOpenSearch,
  onOpenSync,
  onPrintDoc,
  onUpdateDocSubject,
}: LibraryViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const isImporting = Boolean(importProgress);
  const [selectedSubject, setSelectedSubject] = useState<SubjectShelfId>('all');
  const [libraryFilter, setLibraryFilter] = useState('');
  const [sortBy, setSortBy] = useState<LibrarySortKey>('recent');

  const subjectCounts = useMemo(() => countDocsBySubject(documents), [documents]);
  const visibleDocuments = useMemo(
    () =>
      filterAndSortLibraryDocs({
        documents,
        annotations,
        searchQuery: libraryFilter,
        subject: selectedSubject,
        sortBy,
      }),
    [documents, annotations, libraryFilter, selectedSubject, sortBy]
  );

  useEffect(() => {
    const input = folderInputRef.current;
    if (!input) return;
    input.setAttribute('webkitdirectory', '');
    input.setAttribute('directory', '');
  }, []);

  const noteCountByDoc = new Map<string, number>();
  const highlightCountByDoc = new Map<string, number>();
  for (const ann of annotations) {
    if (ann.deleted) continue;
    if (ann.type === 'note') {
      noteCountByDoc.set(ann.docId, (noteCountByDoc.get(ann.docId) || 0) + 1);
    } else if (ann.type === 'highlight' || ann.type === 'ink') {
      highlightCountByDoc.set(ann.docId, (highlightCountByDoc.get(ann.docId) || 0) + 1);
    }
  }

  const totalNotes = annotations.filter((a) => !a.deleted && a.type === 'note').length;
  const totalMarks = annotations.filter((a) => !a.deleted && a.type !== 'note').length;

  return (
    <main className="flex-1 overflow-y-auto studio-scroll">
      <div className="max-w-6xl mx-auto px-4 sm:px-8 py-8 sm:py-12 pb-24">
        {/* Hero Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-8 border-b border-[#E5E3DC] dark:border-[#2E2C28]">
          <div className="space-y-3 max-w-2xl">
            <h1
              className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-[#1C1B18] dark:text-[#ECEAE4]"
              style={{ textWrap: 'balance' }}
            >
              Quiet reading desk for heavy PDFs and lasting notes.
            </h1>
            <p className="text-sm sm:text-base text-[#62605A] dark:text-[#9A968C] leading-relaxed">
              Annotate photo-based scans, search every note and page offline, export printed ranges, and sync books and notes inside your private Google Drive folder without wasting mobile data.
            </p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#62605A] dark:text-[#9A968C] tabular-nums pt-1">
              <span>{documents.length} document{documents.length === 1 ? '' : 's'}</span>
              <span aria-hidden="true">·</span>
              <span>{totalNotes} note{totalNotes === 1 ? '' : 's'}</span>
              <span aria-hidden="true">·</span>
              <span>{totalMarks} mark{totalMarks === 1 ? '' : 's'}</span>
              <span aria-hidden="true">·</span>
              <span>{formatBytes(storageUsage)} local</span>
              {pendingSyncCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={onOpenSync}
                    className="text-[#1B5E63] dark:text-[#5EB5BC] underline underline-offset-2 font-medium"
                  >
                    {pendingSyncCount} pending note sync
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 shrink-0">
            <PWAInstallButton />
            <input
              ref={fileInputRef}
              type="file"
              accept="application/pdf,.pdf"
              multiple
              aria-label="Import PDF files"
              className="sr-only"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  const snapshot = Array.from(e.target.files);
                  e.target.value = '';
                  onImportFiles(snapshot);
                }
              }}
            />
            <input
              ref={folderInputRef}
              type="file"
              multiple
              accept="application/pdf,.pdf"
              aria-label="Import folder of PDF files"
              className="sr-only"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  const snapshot = Array.from(e.target.files);
                  e.target.value = '';
                  onImportFiles(snapshot, { isFolder: true });
                }
              }}
            />
            <button
              type="button"
              disabled={isImporting}
              onClick={() => folderInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-lg border border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] hover:border-[#1B5E63] dark:hover:border-[#5EB5BC] text-[#1C1B18] dark:text-[#ECEAE4] px-3.5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 min-h-[44px] disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <FolderOpen className="w-4 h-4 text-[#1B5E63] dark:text-[#5EB5BC]" aria-hidden="true" />
              Import Folder
            </button>
            <button
              type="button"
              disabled={isImporting}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-lg bg-[#1B5E63] hover:bg-[#14494D] text-white px-4 py-2.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 min-h-[44px] disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <FilePlus2 className="w-4 h-4" aria-hidden="true" />
              Import PDF
            </button>
          </div>
        </div>

        {/* Batch folder import progress */}
        {importProgress && (
          <div
            role="status"
            aria-live="polite"
            className="mt-5 rounded-xl border border-[#1B5E63]/25 dark:border-[#5EB5BC]/30 bg-white dark:bg-[#1D1C1A] px-4 py-3.5 space-y-2"
          >
            <div className="flex items-center justify-between gap-3 text-xs">
              <span className="font-medium text-[#1C1B18] dark:text-[#ECEAE4] truncate">
                Importing {importProgress.current} of {importProgress.total}
                {importProgress.folderName ? ` from “${importProgress.folderName}”` : ''}…
              </span>
              <span className="font-mono-tabular text-[#62605A] dark:text-[#9A968C] shrink-0">
                {Math.round((importProgress.current / Math.max(1, importProgress.total)) * 100)}%
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-[#ECEAE2] dark:bg-[#2E2C28] overflow-hidden">
              <div
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={importProgress.total}
                aria-valuenow={importProgress.current}
                className="h-full rounded-full bg-[#1B5E63] dark:bg-[#5EB5BC] transition-all duration-200"
                style={{
                  width: `${Math.min(100, Math.round((importProgress.current / Math.max(1, importProgress.total)) * 100))}%`,
                }}
              />
            </div>
            <p className="text-[11px] text-[#62605A] dark:text-[#9A968C] truncate">
              {importProgress.currentFileName}
            </p>
          </div>
        )}

        {/* Google Drive PDF cache/download progress */}
        {!importProgress && transferStatus && (
          <div
            role="status"
            aria-live="polite"
            className="mt-5 rounded-xl border border-[#1B5E63]/25 dark:border-[#5EB5BC]/30 bg-white dark:bg-[#1D1C1A] px-4 py-3.5 space-y-2"
          >
            <div className="flex items-center justify-between gap-3 text-xs">
              <span className="font-medium text-[#1C1B18] dark:text-[#ECEAE4] truncate">
                {transferStatus}
              </span>
              {typeof transferProgress === 'number' && (
                <span className="font-mono-tabular text-[#62605A] dark:text-[#9A968C] shrink-0">
                  {Math.round(transferProgress)}%
                </span>
              )}
            </div>
            <div className="h-1.5 w-full rounded-full bg-[#ECEAE2] dark:bg-[#2E2C28] overflow-hidden">
              <div
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={typeof transferProgress === 'number' ? Math.round(transferProgress) : 0}
                className="h-full rounded-full bg-[#1B5E63] dark:bg-[#5EB5BC] transition-all duration-200"
                style={{ width: `${Math.max(4, Math.min(100, Math.round(transferProgress ?? 0)))}%` }}
              />
            </div>
          </div>
        )}

        {/* Utility row: Instant search + Connectivity note */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-6">
          <button
            type="button"
            onClick={onOpenSearch}
            className="w-full sm:max-w-md flex items-center justify-between gap-3 rounded-lg border border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] px-3.5 py-2.5 text-sm text-[#62605A] dark:text-[#9A968C] hover:border-[#1B5E63] dark:hover:border-[#5EB5BC] transition-colors min-h-[44px]"
          >
            <span className="flex items-center gap-2.5 truncate">
              <Search className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="truncate">Search all notes and indexed PDF pages…</span>
            </span>
            <kbd className="hidden sm:inline font-mono-tabular text-[11px] text-[#62605A] dark:text-[#9A968C] px-1.5 py-0.5 border border-[#E5E3DC] dark:border-[#2E2C28] rounded">
              ⌘K
            </kbd>
          </button>

          <div className="flex items-center gap-2 text-xs text-[#62605A] dark:text-[#9A968C]">
            {!isOnline ? (
              <span className="inline-flex items-center gap-1.5 text-[#9A5B13] dark:text-[#E5B567]">
                <CloudOff className="w-3.5 h-3.5" aria-hidden="true" />
                Offline — all local books & notes ready
              </span>
            ) : isCellular ? (
              <span>Mobile data mode — heavy PDF transfers paused</span>
            ) : !isDriveConnected ? (
              <button
                type="button"
                onClick={onOpenSync}
                className="inline-flex items-center gap-1.5 hover:text-[#1B5E63] dark:hover:text-[#5EB5BC] underline underline-offset-2"
              >
                Connect Google Drive to sync books & notes across devices
              </button>
            ) : (
              <span className="inline-flex items-center gap-2 flex-wrap">
                <span>Google Drive sync active</span>
                {onRefreshDrive && (
                  <button
                    type="button"
                    disabled={driveLoading}
                    onClick={onRefreshDrive}
                    className="inline-flex items-center gap-1 text-[#1B5E63] dark:text-[#5EB5BC] hover:underline font-medium disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3 h-3 ${driveLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
                    {driveLoading ? 'Checking Drive…' : 'Check for new PDFs'}
                  </button>
                )}
              </span>
            )}
          </div>
        </div>

        {/* Subject Shelves, Library Filter & Sort Bar */}
        {documents.length > 0 && (
          <div className="mb-4 space-y-3">
            <div
              role="tablist"
              aria-label="Subject shelves"
              className="flex items-center gap-4 overflow-x-auto studio-scroll border-b border-[#E5E3DC] dark:border-[#2E2C28]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={selectedSubject === 'all'}
                onClick={() => setSelectedSubject('all')}
                className={`pb-2.5 text-xs font-medium whitespace-nowrap border-b-2 transition-colors tabular-nums ${
                  selectedSubject === 'all'
                    ? 'border-[#1B5E63] dark:border-[#5EB5BC] text-[#1C1B18] dark:text-[#ECEAE4]'
                    : 'border-transparent text-[#62605A] dark:text-[#9A968C] hover:text-[#1C1B18] dark:hover:text-[#ECEAE4]'
                }`}
              >
                All ({subjectCounts.all})
              </button>
              {LIBRARY_SUBJECTS.filter(
                (s) =>
                  PRIMARY_LIBRARY_SUBJECTS.includes(s.id) ||
                  subjectCounts[s.id] > 0 ||
                  selectedSubject === s.id
              ).map((s) => {
                const active = selectedSubject === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setSelectedSubject(s.id)}
                    className={`pb-2.5 text-xs font-medium whitespace-nowrap border-b-2 transition-colors tabular-nums ${
                      active
                        ? 'border-[#1B5E63] dark:border-[#5EB5BC] text-[#1C1B18] dark:text-[#ECEAE4]'
                        : 'border-transparent text-[#62605A] dark:text-[#9A968C] hover:text-[#1C1B18] dark:hover:text-[#ECEAE4]'
                    }`}
                  >
                    {s.label} ({subjectCounts[s.id]})
                  </button>
                );
              })}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="relative flex-1 sm:max-w-xs">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#62605A] dark:text-[#9A968C] pointer-events-none" aria-hidden="true" />
                <input
                  type="text"
                  value={libraryFilter}
                  onChange={(e) => setLibraryFilter(e.target.value)}
                  placeholder="Filter books by title…"
                  aria-label="Filter library books"
                  className="w-full rounded-lg border border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] pl-8 pr-8 py-1.5 text-xs text-[#1C1B18] dark:text-[#ECEAE4] placeholder:text-[#8E8B84] focus:outline-none focus:border-[#1B5E63] dark:focus:border-[#5EB5BC]"
                />
                {libraryFilter && (
                  <button
                    type="button"
                    onClick={() => setLibraryFilter('')}
                    aria-label="Clear book filter"
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-[#62605A] hover:text-[#1C1B18] dark:hover:text-[#ECEAE4]"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2 text-xs text-[#62605A] dark:text-[#9A968C]">
                <label htmlFor="library-sort-select" className="shrink-0">
                  Sort
                </label>
                <select
                  id="library-sort-select"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as LibrarySortKey)}
                  className="rounded-lg border border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] px-2.5 py-1.5 text-xs text-[#1C1B18] dark:text-[#ECEAE4]"
                >
                  <option value="recent">Recently opened</option>
                  <option value="title">Title A–Z</option>
                  <option value="progress">Reading progress</option>
                  <option value="most-notes">Most notes</option>
                  <option value="size">Largest file</option>
                </select>
              </div>
            </div>
          </div>
        )}

        {/* Document Shelf */}
        {documents.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#D6D3CB] dark:border-[#3A3833] bg-white/60 dark:bg-[#1D1C1A]/60 py-16 px-6 text-center">
            <BookOpen className="w-8 h-8 mx-auto text-[#62605A] dark:text-[#9A968C]" aria-hidden="true" />
            <h2 className="font-display text-xl font-semibold text-[#1C1B18] dark:text-[#ECEAE4] mt-4">
              Your library is empty
            </h2>
            <p className="mt-2 text-sm text-[#62605A] dark:text-[#9A968C] max-w-md mx-auto">
              Import any PDF from this device—including large 400 MB+ scanned books—or download documents from your Google Drive FolioSync PDFs folder.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                disabled={isImporting}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-lg bg-[#1B5E63] hover:bg-[#14494D] text-white px-4 py-2.5 text-sm font-medium transition-colors disabled:opacity-50"
              >
                <Upload className="w-4 h-4" aria-hidden="true" />
                Import PDF
              </button>
              <button
                type="button"
                disabled={isImporting}
                onClick={() => folderInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-lg border border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] px-4 py-2.5 text-sm font-medium text-[#1C1B18] dark:text-[#ECEAE4] hover:border-[#1B5E63] transition-colors disabled:opacity-50"
              >
                <FolderOpen className="w-4 h-4 text-[#1B5E63] dark:text-[#5EB5BC]" aria-hidden="true" />
                Import Folder
              </button>
              <button
                type="button"
                onClick={onOpenSync}
                className="inline-flex items-center gap-2 rounded-lg border border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] px-4 py-2.5 text-sm font-medium text-[#1C1B18] dark:text-[#ECEAE4] hover:border-[#1B5E63] transition-colors"
              >
                Open Google Drive
              </button>
            </div>
          </div>
        ) : visibleDocuments.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#D6D3CB] dark:border-[#3A3833] bg-white/60 dark:bg-[#1D1C1A]/60 py-12 px-6 text-center space-y-2">
            <p className="text-sm font-medium text-[#1C1B18] dark:text-[#ECEAE4]">
              No matching books on this shelf
            </p>
            <button
              type="button"
              onClick={() => {
                setSelectedSubject('all');
                setLibraryFilter('');
              }}
              className="text-xs font-medium text-[#1B5E63] dark:text-[#5EB5BC] hover:underline"
            >
              Show all {documents.length} books
            </button>
          </div>
        ) : (
          <div className="divide-y divide-[#E5E3DC] dark:divide-[#2E2C28] border-y border-[#E5E3DC] dark:border-[#2E2C28]">
            {visibleDocuments.map((doc) => {
              const notes = noteCountByDoc.get(doc.id) || 0;
              const marks = highlightCountByDoc.get(doc.id) || 0;
              const docSubject = inferDocSubject(doc);
              const indexPct =
                doc.pageCount > 0 ? Math.min(100, Math.round((doc.indexedPages / doc.pageCount) * 100)) : 0;

              return (
                <article
                  key={doc.id}
                  className="group py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-white/70 dark:hover:bg-[#1D1C1A]/70 -mx-3 px-3 rounded-lg transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => onOpenDoc(doc.id)}
                    className="flex items-start gap-4 text-left flex-1 min-w-0"
                  >
                    {/* Minimalist typographic folio spine cover */}
                    <div
                      aria-hidden="true"
                      className="w-12 h-16 shrink-0 rounded-md border border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#242320] flex flex-col justify-between p-1.5"
                    >
                      <span className="block h-1 w-6 rounded-full bg-[#1B5E63]/70 dark:bg-[#5EB5BC]/70" />
                      <div className="space-y-1">
                        <span className="block h-1 w-full rounded-full bg-[#E5E3DC] dark:bg-[#3A3833]" />
                        <span className="block h-1 w-4/5 rounded-full bg-[#F2C94C]/85" />
                      </div>
                      <span className="font-mono-tabular text-[9px] text-[#62605A] dark:text-[#9A968C]">
                        {doc.pageCount > 0 ? `${doc.pageCount}p` : 'PDF'}
                      </span>
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <h2 className="font-display text-lg font-semibold text-[#1C1B18] dark:text-[#ECEAE4] group-hover:text-[#1B5E63] dark:group-hover:text-[#5EB5BC] transition-colors truncate">
                        {doc.title}
                      </h2>
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-[#62605A] dark:text-[#9A968C] tabular-nums">
                        <span>
                          {doc.pageCount > 0
                            ? `${doc.pageCount} page${doc.pageCount === 1 ? '' : 's'}`
                            : 'Google Drive PDF'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{formatBytes(doc.sizeBytes)}</span>
                        <span aria-hidden="true">·</span>
                        <span>{notes} note{notes === 1 ? '' : 's'}</span>
                        <span aria-hidden="true">·</span>
                        <span>{marks} mark{marks === 1 ? '' : 's'}</span>
                        {doc.lastPage > 1 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>Page {doc.lastPage}</span>
                          </>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-[#62605A] dark:text-[#9A968C]">
                        <span>
                          {doc.hasLocalFile
                            ? 'Saved offline'
                            : doc.driveFileId
                              ? 'In Google Drive · Not cached'
                              : 'Notes only on device'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {doc.indexedPages >= doc.pageCount && doc.pageCount > 0
                            ? 'Search indexed'
                            : `Indexed ${indexPct}%`}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {doc.notesSyncedAt ? `Synced ${formatRelativeTime(doc.notesSyncedAt)}` : 'Local only'}
                        </span>
                        {doc.driveFileId && doc.hasLocalFile && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>Google Drive</span>
                          </>
                        )}
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center gap-2 shrink-0 sm:pl-4 flex-wrap">
                    {onUpdateDocSubject ? (
                      <select
                        value={docSubject}
                        onChange={(e) => onUpdateDocSubject(doc.id, e.target.value as LibrarySubject)}
                        aria-label={`Subject shelf for ${doc.title}`}
                        title="Change subject shelf"
                        className="rounded-md border border-[#E5E3DC] dark:border-[#2E2C28] bg-[#F8F7F4] dark:bg-[#161513] px-2 py-1.5 text-[11px] text-[#62605A] dark:text-[#9A968C] hover:border-[#1B5E63] dark:hover:border-[#5EB5BC] min-h-[34px]"
                      >
                        {LIBRARY_SUBJECTS.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.label}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="text-[11px] text-[#62605A] dark:text-[#9A968C]">
                        {SUBJECT_LABEL_MAP[docSubject]}
                      </span>
                    )}
                    <button
                      type="button"
                      disabled={Boolean(transferStatus)}
                      onClick={() => onOpenDoc(doc.id)}
                      className={`rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap min-h-[40px] disabled:opacity-50 ${
                        !doc.hasLocalFile && doc.driveFileId
                          ? 'bg-[#1B5E63] hover:bg-[#14494D] text-white'
                          : 'border border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] text-[#1C1B18] dark:text-[#ECEAE4] hover:border-[#1B5E63] dark:hover:border-[#5EB5BC]'
                      }`}
                    >
                      {!doc.hasLocalFile && doc.driveFileId ? 'Cache & Open' : 'Open'}
                    </button>
                    {doc.hasLocalFile && (
                      <button
                        type="button"
                        onClick={() => onPrintDoc(doc)}
                        aria-label={`Print or export pages from ${doc.title}`}
                        className="p-2.5 rounded-lg text-[#62605A] dark:text-[#9A968C] hover:text-[#1C1B18] dark:hover:text-[#ECEAE4] hover:bg-black/5 dark:hover:bg-white/5 transition-colors min-h-[40px] min-w-[40px] flex items-center justify-center"
                      >
                        <Printer className="w-4 h-4" />
                      </button>
                    )}
                    {doc.hasLocalFile && !doc.isSample && (
                      <button
                        type="button"
                        onClick={() => onRemoveLocalFile(doc)}
                        aria-label={`Free device space by removing PDF file for ${doc.title}`}
                        title="Free local PDF space (keeps notes)"
                        className="p-2.5 rounded-lg text-[#62605A] dark:text-[#9A968C] hover:text-[#9A5B13] dark:hover:text-[#E5B567] hover:bg-black/5 dark:hover:bg-white/5 transition-colors min-h-[40px] min-w-[40px] flex items-center justify-center"
                      >
                        <HardDrive className="w-4 h-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDeleteDoc(doc)}
                      aria-label={`Delete ${doc.title}`}
                      className="p-2.5 rounded-lg text-[#62605A] dark:text-[#9A968C] hover:text-[#B9382C] dark:hover:text-[#F08A80] hover:bg-black/5 dark:hover:bg-white/5 transition-colors min-h-[40px] min-w-[40px] flex items-center justify-center"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {/* Quiet offline storage footnote */}
        <footer className="mt-10 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#62605A] dark:text-[#9A968C]">
          <div className="tabular-nums">
            Offline storage: {formatBytes(storageUsage)}
            {storageQuota > 0 ? ` of ${formatBytes(storageQuota)} available` : ''}
          </div>
          <div>
            Heavy PDFs stay local on Android unless explicitly uploaded or downloaded.
          </div>
        </footer>
      </div>
    </main>
  );
}
