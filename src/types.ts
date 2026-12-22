export type AnnotationType = 'highlight' | 'ink' | 'note';

export type AnnotationColor = 'amber' | 'sage' | 'sky' | 'coral' | 'ink';

export type ToolMode = 'select' | 'highlight' | 'ink' | 'note' | 'eraser';

export interface NormalizedPoint {
  x: number; // 0..1 relative to page width
  y: number; // 0..1 relative to page height
}

export interface AnnotationRecord {
  id: string;
  docId: string;
  page: number; // 1-indexed
  type: AnnotationType;
  color: AnnotationColor;
  opacity: number;
  // For 'highlight'
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  // For 'ink'
  points?: NormalizedPoint[];
  strokeWidth?: number; // normalized fraction of page width (~0.004 - 0.025)
  // For 'note' (and optional label on highlight)
  title?: string;
  content?: string;
  tags?: string[];
  createdAt: number;
  updatedAt: number;
  deleted?: boolean;
}

export interface BookmarkEntry {
  page: number; // 1-indexed
  label?: string;
  createdAt: number;
}

export type OcrLanguage = 'eng' | 'ben' | 'eng+ben';

export type LibrarySubject = 'math' | 'gk' | 'bangla' | 'english' | 'question-bank' | 'other';

export interface PdfDocumentMeta {
  id: string;
  title: string;
  fileName: string;
  sizeBytes: number;
  pageCount: number;
  lastPage: number;
  lastOpenedAt: number;
  createdAt: number;
  updatedAt: number;
  sha256?: string;
  isSample?: boolean;
  /** True when binary exists locally in IndexedDB */
  hasLocalFile: boolean;
  /** Google Drive file ID when PDF is stored in FolioSync PDFs/ on Google Drive */
  driveFileId?: string;
  /** Google Drive file ID for this book's JSON sidecar in FolioSync PDFs/notes/ */
  driveNotesFileId?: string;
  /** Google Drive modified time (ISO) for reference */
  driveModifiedAt?: string;
  /** Number of pages whose text layer has been extracted & cached */
  indexedPages: number;
  /** Optional OCR / photo description tags for search */
  tags?: string[];
  /** Quick page bookmarks for this document */
  bookmarks?: BookmarkEntry[];
  /** Timestamp when notes sidecar was last synced with Google Drive */
  notesSyncedAt?: number;
  /** Accumulated active reading time in milliseconds */
  readingTimeMs?: number;
  /** Timestamp when document was completed (auto on last page or toggled manually) */
  completedAt?: number;
  /** Timestamp when lastPage was explicitly updated (for conflict-safe cross-device sync) */
  lastPageUpdatedAt?: number;
  /** Optional user-assigned subject shelf in LibraryView */
  subject?: LibrarySubject;
}

export interface PageTextEntry {
  docId: string;
  page: number;
  text: string;
  updatedAt: number;
}

export interface SearchResult {
  id: string;
  docId: string;
  docTitle: string;
  page: number;
  source: 'note' | 'highlight' | 'pdf';
  snippet: string;
  matchStart: number;
  matchLength: number;
  annotationId?: string;
  title?: string;
  color?: AnnotationColor;
}

export interface SyncConfig {
  /** Optional repository name used only for the GitHub Pages static deploy workflow snippet */
  pagesRepo: string;
  /** Default true: only sync lightweight notes/highlights JSON automatically */
  notesOnlySync: boolean;
  /** Default true: never download/upload heavy PDFs on cellular / save-data */
  pausePdfOnCellular: boolean;
  /** Cached Google Drive folder ID for FolioSync PDFs */
  driveFolderId?: string;
  /** Cached Google Drive subfolder ID for FolioSync PDFs/notes */
  driveNotesFolderId?: string;
  lastSyncedAt?: number;
  drivePdfSizeBytes?: number;
  driveNotesSizeBytes?: number;
  lastSyncedNoteFiles?: number;
  lastSyncedPushedFiles?: number;
  lastSyncedPdfFiles?: number;
  /** Default true: automatically push/pull lightweight notes & lastPage JSON when connected */
  autoSyncNotes?: boolean;
}

export interface DrivePdfFile {
  id: string;
  name: string;
  title: string;
  sizeBytes: number;
  modifiedTime?: string;
  appDocId?: string;
  pageCount?: number;
  mimeType: string;
  canDelete?: boolean;
  canEdit?: boolean;
}

export interface DriveNoteFile {
  id: string;
  name: string;
  sizeBytes: number;
  modifiedTime?: string;
  appDocId?: string;
}

export interface DriveNoteSidecar {
  schemaVersion: 1;
  docId: string;
  title: string;
  fileName: string;
  updatedAt: number;
  bookmarks: BookmarkEntry[];
  annotations: AnnotationRecord[];
  lastPage?: number;
  lastPageUpdatedAt?: number;
  readingTimeMs?: number;
  completedAt?: number;
  subject?: LibrarySubject;
}

export interface DriveQuotaInfo {
  limitBytes: number;
  usageBytes: number;
  usageInDriveBytes: number;
  email?: string;
}

export interface SyncQueueItem {
  docId: string;
  reason: 'annotation' | 'delete' | 'manual';
  queuedAt: number;
}

export interface ExportOptions {
  rangeInput: string;
  includeHighlights: boolean;
  includeInk: boolean;
  includeNotes: boolean;
  includeNotesSummaryPage: boolean;
  mode: 'download' | 'print';
}

export const ANNOTATION_COLORS: Record<
  AnnotationColor,
  { label: string; hex: string; rgb: [number, number, number]; strokeHex: string; dotClass: string }
> = {
  amber: {
    label: 'Amber',
    hex: '#F2C94C',
    rgb: [0.949, 0.788, 0.298],
    strokeHex: '#C99B1D',
    dotClass: 'bg-[#F2C94C]',
  },
  sage: {
    label: 'Sage',
    hex: '#6FCF97',
    rgb: [0.435, 0.812, 0.592],
    strokeHex: '#2F9E5D',
    dotClass: 'bg-[#6FCF97]',
  },
  sky: {
    label: 'Mist',
    hex: '#56CCF2',
    rgb: [0.337, 0.8, 0.949],
    strokeHex: '#1F90B8',
    dotClass: 'bg-[#56CCF2]',
  },
  coral: {
    label: 'Coral',
    hex: '#F2998A',
    rgb: [0.949, 0.6, 0.541],
    strokeHex: '#C85947',
    dotClass: 'bg-[#F2998A]',
  },
  ink: {
    label: 'Graphite',
    hex: '#2D3436',
    rgb: [0.176, 0.204, 0.212],
    strokeHex: '#1C1B18',
    dotClass: 'bg-[#2D3436]',
  },
};

export const DEFAULT_SYNC_CONFIG: SyncConfig = {
  pagesRepo: 'foliosync-app',
  notesOnlySync: true,
  pausePdfOnCellular: true,
  autoSyncNotes: true,
};
