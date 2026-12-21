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

export type TutorSubject = 'bangla' | 'english' | 'math' | 'gk';

export interface TutorMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt: number;
  contextLabel?: string;
}

export interface TutorQuizQuestion {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface SubjectCustomResource {
  id: string;
  subject: TutorSubject;
  title: string;
  note?: string;
  url?: string;
  createdAt: number;
}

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
  /** True when binary exists in remote GitHub PDF repo */
  hasRemotePdf?: boolean;
  /** If stored as split chunks in GitHub PDF repo (>25MB files) */
  remoteChunked?: boolean;
  remoteChunkCount?: number;
  remotePath?: string;
  /** Google Drive file ID when PDF is stored in Google Drive */
  driveFileId?: string;
  /** Google Drive modified time (ISO) for reference */
  driveModifiedAt?: string;
  /** Number of pages whose text layer has been extracted & cached */
  indexedPages: number;
  /** Optional OCR / photo description tags for search */
  tags?: string[];
  /** Quick page bookmarks for this document */
  bookmarks?: BookmarkEntry[];
  /** Timestamp when notes sidecar was last synced with GitHub */
  notesSyncedAt?: number;
  /** Accumulated active reading time in milliseconds */
  readingTimeMs?: number;
  /** Timestamp when document was completed (auto on last page or toggled manually) */
  completedAt?: number;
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

export type PdfStorageProvider = 'github' | 'gdrive';

export interface SyncConfig {
  githubOwner: string;
  notesRepo: string;
  pdfRepo: string;
  pagesRepo: string;
  branch: string;
  rememberToken: boolean;
  /** Default true: only sync lightweight notes/highlights JSON automatically */
  notesOnlySync: boolean;
  /** Default true: never download/upload heavy PDFs on cellular / save-data */
  pausePdfOnCellular: boolean;
  /** Preferred backend for heavy PDF storage ('github' or 'gdrive') */
  pdfStorageProvider?: PdfStorageProvider;
  /** Cached Google Drive folder ID for FolioSync PDFs */
  driveFolderId?: string;
  lastSyncedAt?: number;
  notesRepoSizeBytes?: number;
  pdfRepoSizeBytes?: number;
  lastSyncedNoteFiles?: number;
  lastSyncedPushedFiles?: number;
  lastSyncedPdfFiles?: number;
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

export interface RemotePdfEntry {
  id: string;
  name: string;
  title: string;
  path: string;
  sizeBytes: number;
  isChunked: boolean;
  chunkCount?: number;
  manifestPath?: string;
  sha?: string;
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
  githubOwner: '',
  notesRepo: 'foliosync-notes',
  pdfRepo: 'foliosync-pdfs',
  pagesRepo: 'foliosync-app',
  branch: 'main',
  rememberToken: false,
  notesOnlySync: true,
  pausePdfOnCellular: true,
};
