import type {
  AnnotationRecord,
  BookmarkEntry,
  DriveNoteFile,
  DriveNoteSidecar,
  DrivePdfFile,
  DriveQuotaInfo,
  LibrarySubject,
  PdfDocumentMeta,
  SyncConfig,
} from '../types';

export const DRIVE_FOLDER_NAME = 'FolioSync PDFs';
export const DRIVE_NOTES_FOLDER_NAME = 'notes';
export const DRIVE_PDF_MIME = 'application/pdf';
export const DRIVE_JSON_MIME = 'application/json';
export const DRIVE_FOLDER_MIME = 'application/vnd.google-apps.folder';

/**
 * Google Drive resumable upload requires chunk sizes to be multiples of 256 KiB.
 * 8 MiB balances upload speed and memory safety on Android Chrome.
 */
export const DRIVE_UPLOAD_CHUNK_BYTES = 8 * 1024 * 1024;

export function escapeDriveQueryValue(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

export function buildFolderSearchQuery(
  folderName = DRIVE_FOLDER_NAME,
  parentFolderId?: string
): string {
  const escaped = escapeDriveQueryValue(folderName);
  const base = `name = '${escaped}' and mimeType = '${DRIVE_FOLDER_MIME}' and trashed = false`;
  if (!parentFolderId) return base;
  return `'${escapeDriveQueryValue(parentFolderId)}' in parents and ${base}`;
}

export function buildNotesFolderSearchQuery(pdfFolderId: string): string {
  return buildFolderSearchQuery(DRIVE_NOTES_FOLDER_NAME, pdfFolderId);
}

export function buildPdfListQuery(folderId?: string): string {
  const base = `(mimeType = '${DRIVE_PDF_MIME}' or mimeType = 'application/x-pdf' or (name contains '.pdf' and mimeType != '${DRIVE_FOLDER_MIME}')) and trashed = false`;
  if (!folderId) return base;
  return `'${escapeDriveQueryValue(folderId)}' in parents and ${base}`;
}

export function buildNotesListQuery(notesFolderId: string): string {
  return `'${escapeDriveQueryValue(notesFolderId)}' in parents and mimeType = '${DRIVE_JSON_MIME}' and trashed = false`;
}

export function buildNoteFileName(docId: string): string {
  const safeId = docId.replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^_+|_+$/g, '') || 'doc';
  return `${safeId}.notes.json`;
}

export function buildNoteFileSearchQuery(notesFolderId: string, docId: string): string {
  const name = escapeDriveQueryValue(buildNoteFileName(docId));
  return `'${escapeDriveQueryValue(notesFolderId)}' in parents and name = '${name}' and trashed = false`;
}

export function sanitizeDriveFileName(fileName: string): string {
  const cleaned = fileName
    .replace(/^.*[\\/]/, '')
    .replace(/[\u0000-\u001f<>:"/\\|?*]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s+\.pdf$/i, '.pdf')
    .trim();
  if (!cleaned) return 'document.pdf';
  return cleaned.toLowerCase().endsWith('.pdf') ? cleaned : `${cleaned}.pdf`;
}

export function titleFromDriveFileName(name: string): string {
  const stripped = name.replace(/\.pdf$/i, '').replace(/[-_]+/g, ' ').trim();
  return stripped || name;
}

export function buildContentRangeHeader(
  start: number,
  endInclusive: number,
  total: number
): string {
  return `bytes ${start}-${endInclusive}/${total}`;
}

export function parseResumableRangeEnd(rangeHeader: string | null): number | null {
  if (!rangeHeader) return null;
  const match = /^bytes=0-(\d+)$/i.exec(rangeHeader.trim());
  if (!match) return null;
  const parsed = Number.parseInt(match[1], 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

export function computeUploadProgress(uploadedBytes: number, totalBytes: number): number {
  if (totalBytes <= 0) return 100;
  const pct = Math.round((Math.min(uploadedBytes, totalBytes) / totalBytes) * 100);
  return Math.max(0, Math.min(100, pct));
}

export function mapRawDriveFile(raw: Record<string, unknown>): DrivePdfFile | null {
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (!id || !name) return null;

  const rawSize = raw.size;
  const parsedSize =
    typeof rawSize === 'number'
      ? rawSize
      : typeof rawSize === 'string'
        ? Number.parseInt(rawSize, 10)
        : 0;
  const sizeBytes = Number.isFinite(parsedSize) && parsedSize >= 0 ? parsedSize : 0;

  const appProps =
    raw.appProperties && typeof raw.appProperties === 'object'
      ? (raw.appProperties as Record<string, unknown>)
      : {};
  const appDocId = typeof appProps.folioDocId === 'string' ? appProps.folioDocId : undefined;
  const rawPageCount =
    typeof appProps.pageCount === 'string' ? Number.parseInt(appProps.pageCount, 10) : NaN;
  const pageCount = Number.isFinite(rawPageCount) && rawPageCount > 0 ? rawPageCount : undefined;

  const caps =
    raw.capabilities && typeof raw.capabilities === 'object'
      ? (raw.capabilities as Record<string, unknown>)
      : null;

  return {
    id,
    name,
    title: titleFromDriveFileName(name),
    sizeBytes,
    modifiedTime: typeof raw.modifiedTime === 'string' ? raw.modifiedTime : undefined,
    appDocId,
    pageCount,
    mimeType: typeof raw.mimeType === 'string' ? raw.mimeType : DRIVE_PDF_MIME,
    ...(typeof caps?.canDelete === 'boolean' ? { canDelete: caps.canDelete } : {}),
    ...(typeof caps?.canEdit === 'boolean' ? { canEdit: caps.canEdit } : {}),
  };
}

export function mapRawDriveNoteFile(raw: Record<string, unknown>): DriveNoteFile | null {
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (!id || !name) return null;

  const rawSize = raw.size;
  const parsedSize =
    typeof rawSize === 'number'
      ? rawSize
      : typeof rawSize === 'string'
        ? Number.parseInt(rawSize, 10)
        : 0;
  const sizeBytes = Number.isFinite(parsedSize) && parsedSize >= 0 ? parsedSize : 0;

  const appProps =
    raw.appProperties && typeof raw.appProperties === 'object'
      ? (raw.appProperties as Record<string, unknown>)
      : {};
  const appDocId = typeof appProps.folioDocId === 'string' ? appProps.folioDocId : undefined;

  return {
    id,
    name,
    sizeBytes,
    modifiedTime: typeof raw.modifiedTime === 'string' ? raw.modifiedTime : undefined,
    appDocId,
  };
}

export function parseDriveQuota(raw: {
  storageQuota?: {
    limit?: string | number;
    usage?: string | number;
    usageInDrive?: string | number;
  };
  user?: { emailAddress?: string };
}): DriveQuotaInfo {
  const toBytes = (v?: string | number) => {
    const n = typeof v === 'number' ? v : typeof v === 'string' ? Number.parseInt(v, 10) : 0;
    return Number.isFinite(n) && n >= 0 ? n : 0;
  };
  return {
    limitBytes: toBytes(raw.storageQuota?.limit),
    usageBytes: toBytes(raw.storageQuota?.usage),
    usageInDriveBytes: toBytes(raw.storageQuota?.usageInDrive),
    email: raw.user?.emailAddress || undefined,
  };
}

export function computeQuotaPercent(quota: DriveQuotaInfo): number {
  if (quota.limitBytes <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((quota.usageBytes / quota.limitBytes) * 100)));
}

export function mergeBookmarkSets(
  local: BookmarkEntry[] = [],
  remote: BookmarkEntry[] = []
): BookmarkEntry[] {
  const byPage = new Map<number, BookmarkEntry>();
  for (const b of local) {
    byPage.set(b.page, b);
  }
  for (const r of remote) {
    const existing = byPage.get(r.page);
    if (!existing) {
      byPage.set(r.page, r);
      continue;
    }
    if (r.createdAt > existing.createdAt) {
      byPage.set(r.page, r);
    } else if (r.createdAt === existing.createdAt && r.label && !existing.label) {
      byPage.set(r.page, r);
    }
  }
  return Array.from(byPage.values()).sort((a, b) => a.page - b.page);
}

export function buildDriveNoteSidecar(params: {
  doc: PdfDocumentMeta;
  annotations: AnnotationRecord[];
  bookmarks: BookmarkEntry[];
  updatedAt?: number;
}): DriveNoteSidecar {
  const updatedAt = params.updatedAt ?? Date.now();
  return {
    schemaVersion: 1,
    docId: params.doc.id,
    title: params.doc.title,
    fileName: params.doc.fileName,
    updatedAt,
    bookmarks: [...params.bookmarks].sort((a, b) => a.page - b.page),
    annotations: params.annotations,
    lastPage: params.doc.lastPage,
    lastPageUpdatedAt: params.doc.lastPageUpdatedAt ?? params.doc.updatedAt ?? 0,
    readingTimeMs: params.doc.readingTimeMs ?? 0,
    ...(params.doc.completedAt ? { completedAt: params.doc.completedAt } : {}),
    ...(params.doc.subject ? { subject: params.doc.subject } : {}),
  };
}

const VALID_LIBRARY_SUBJECTS = new Set<string>([
  'math',
  'gk',
  'bangla',
  'english',
  'question-bank',
  'other',
]);

export function parseDriveNoteSidecar(raw: unknown): DriveNoteSidecar | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.docId !== 'string') return null;
  const annotations = Array.isArray(obj.annotations)
    ? (obj.annotations as AnnotationRecord[])
    : [];
  const bookmarks = Array.isArray(obj.bookmarks) ? (obj.bookmarks as BookmarkEntry[]) : [];
  const lastPage =
    typeof obj.lastPage === 'number' && Number.isFinite(obj.lastPage) && obj.lastPage >= 1
      ? Math.floor(obj.lastPage)
      : undefined;
  const lastPageUpdatedAt =
    typeof obj.lastPageUpdatedAt === 'number' && Number.isFinite(obj.lastPageUpdatedAt)
      ? obj.lastPageUpdatedAt
      : undefined;
  const readingTimeMs =
    typeof obj.readingTimeMs === 'number' && Number.isFinite(obj.readingTimeMs) && obj.readingTimeMs >= 0
      ? Math.floor(obj.readingTimeMs)
      : undefined;
  const completedAt =
    typeof obj.completedAt === 'number' && Number.isFinite(obj.completedAt) && obj.completedAt > 0
      ? obj.completedAt
      : undefined;
  const normalizedSubject =
    obj.subject === 'job-solution' ? 'question-bank' : obj.subject;
  const subject =
    typeof normalizedSubject === 'string' && VALID_LIBRARY_SUBJECTS.has(normalizedSubject)
      ? (normalizedSubject as LibrarySubject)
      : undefined;

  return {
    schemaVersion: 1,
    docId: obj.docId,
    title: typeof obj.title === 'string' ? obj.title : '',
    fileName: typeof obj.fileName === 'string' ? obj.fileName : '',
    updatedAt: typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) ? obj.updatedAt : 0,
    bookmarks,
    annotations,
    ...(lastPage !== undefined ? { lastPage } : {}),
    ...(lastPageUpdatedAt !== undefined ? { lastPageUpdatedAt } : {}),
    ...(readingTimeMs !== undefined ? { readingTimeMs } : {}),
    ...(completedAt !== undefined ? { completedAt } : {}),
    ...(subject !== undefined ? { subject } : {}),
  };
}

export interface MergedReadingProgress {
  lastPage: number;
  lastPageUpdatedAt: number;
  readingTimeMs: number;
  completedAt?: number;
  subject?: LibrarySubject;
  remoteAdvancedPage: boolean;
}

/**
 * Conflict-safe merge of reading progress across desktop and Android.
 * Freshest timestamp wins for lastPage; max wins for readingTimeMs so time never regresses.
 */
export function mergeReadingProgress(
  local: Pick<
    PdfDocumentMeta,
    'lastPage' | 'lastPageUpdatedAt' | 'updatedAt' | 'readingTimeMs' | 'completedAt' | 'subject' | 'pageCount'
  >,
  remote: Pick<
    DriveNoteSidecar,
    'lastPage' | 'lastPageUpdatedAt' | 'updatedAt' | 'readingTimeMs' | 'completedAt' | 'subject'
  > | null
): MergedReadingProgress {
  const localPage = Math.max(1, Math.floor(local.lastPage || 1));
  const localPageTs = local.lastPageUpdatedAt ?? (localPage > 1 ? local.updatedAt || 0 : 0);
  const localTime = Math.max(0, Math.floor(local.readingTimeMs || 0));

  if (!remote) {
    return {
      lastPage: localPage,
      lastPageUpdatedAt: localPageTs,
      readingTimeMs: localTime,
      ...(local.completedAt ? { completedAt: local.completedAt } : {}),
      ...(local.subject ? { subject: local.subject } : {}),
      remoteAdvancedPage: false,
    };
  }

  const remoteRawPage =
    typeof remote.lastPage === 'number' && Number.isFinite(remote.lastPage) && remote.lastPage >= 1
      ? Math.floor(remote.lastPage)
      : localPage;
  const remotePage =
    local.pageCount > 0 ? Math.min(local.pageCount, remoteRawPage) : remoteRawPage;
  const remotePageTs = remote.lastPageUpdatedAt ?? (remoteRawPage > 1 ? remote.updatedAt || 0 : 0);

  const useRemotePage = remotePageTs > localPageTs && remotePage !== localPage;
  const chosenPage = useRemotePage ? remotePage : localPage;
  const chosenPageTs = Math.max(localPageTs, remotePageTs);

  const remoteTime = Math.max(0, Math.floor(remote.readingTimeMs || 0));
  const mergedTime = Math.max(localTime, remoteTime);

  const completedAt = local.completedAt && remote.completedAt
    ? Math.min(local.completedAt, remote.completedAt)
    : local.completedAt || remote.completedAt;

  const subject =
    local.subject && !remote.subject
      ? local.subject
      : !local.subject && remote.subject
        ? remote.subject
        : remote.updatedAt > (local.updatedAt || 0) && remote.subject
          ? remote.subject
          : local.subject;

  return {
    lastPage: chosenPage,
    lastPageUpdatedAt: chosenPageTs,
    readingTimeMs: mergedTime,
    ...(completedAt ? { completedAt } : {}),
    ...(subject ? { subject } : {}),
    remoteAdvancedPage: useRemotePage,
  };
}

export interface DriveSyncSummary {
  totalStoredBytes: number;
  pdfFolderBytes: number | null;
  notesFolderBytes: number | null;
  hasVerifiedSize: boolean;
  localLibraryBytes: number;
  syncedNoteFiles: number;
  pushedNoteFiles: number;
  syncedPdfFiles: number;
  totalSyncedFiles: number;
}

export function computeDriveSyncSummary(params: {
  config: SyncConfig;
  documents: PdfDocumentMeta[];
  driveFiles?: DrivePdfFile[] | null;
  driveNoteFiles?: DriveNoteFile[] | null;
}): DriveSyncSummary {
  const { config, documents, driveFiles, driveNoteFiles } = params;

  const pdfFolderBytes = Array.isArray(driveFiles)
    ? driveFiles.reduce((sum, f) => sum + Math.max(0, f.sizeBytes || 0), 0)
    : typeof config.drivePdfSizeBytes === 'number' && Number.isFinite(config.drivePdfSizeBytes)
      ? Math.max(0, config.drivePdfSizeBytes)
      : null;

  const notesFolderBytes = Array.isArray(driveNoteFiles)
    ? driveNoteFiles.reduce((sum, f) => sum + Math.max(0, f.sizeBytes || 0), 0)
    : typeof config.driveNotesSizeBytes === 'number' && Number.isFinite(config.driveNotesSizeBytes)
      ? Math.max(0, config.driveNotesSizeBytes)
      : null;

  const hasVerifiedSize = pdfFolderBytes !== null || notesFolderBytes !== null;

  const knownDriveDocBytes = documents
    .filter((d) => Boolean(d.driveFileId))
    .reduce((sum, d) => sum + Math.max(0, d.sizeBytes || 0), 0);

  const totalStoredBytes = hasVerifiedSize
    ? (pdfFolderBytes ?? 0) + (notesFolderBytes ?? 0)
    : knownDriveDocBytes;

  const localLibraryBytes = documents
    .filter((d) => d.hasLocalFile)
    .reduce((sum, d) => sum + Math.max(0, d.sizeBytes || 0), 0);

  const docSyncedNoteCount = documents.filter((d) => Boolean(d.notesSyncedAt)).length;
  const syncedNoteFiles = Array.isArray(driveNoteFiles)
    ? driveNoteFiles.length
    : typeof config.lastSyncedNoteFiles === 'number'
      ? Math.max(config.lastSyncedNoteFiles, docSyncedNoteCount)
      : docSyncedNoteCount;

  const pushedNoteFiles =
    typeof config.lastSyncedPushedFiles === 'number' ? Math.max(0, config.lastSyncedPushedFiles) : 0;

  const docDrivePdfCount = documents.filter((d) => Boolean(d.driveFileId)).length;
  const syncedPdfFiles = Array.isArray(driveFiles)
    ? driveFiles.length
    : typeof config.lastSyncedPdfFiles === 'number'
      ? Math.max(config.lastSyncedPdfFiles, docDrivePdfCount)
      : docDrivePdfCount;

  return {
    totalStoredBytes,
    pdfFolderBytes,
    notesFolderBytes,
    hasVerifiedSize,
    localLibraryBytes,
    syncedNoteFiles,
    pushedNoteFiles,
    syncedPdfFiles,
    totalSyncedFiles: syncedNoteFiles + syncedPdfFiles,
  };
}

export interface MergeDriveLibraryResult {
  documents: PdfDocumentMeta[];
  addedDocs: PdfDocumentMeta[];
  linkedDocs: PdfDocumentMeta[];
}

/**
 * Merges PDFs discovered inside Google Drive `FolioSync PDFs/` (including files
 * manually moved there in Drive) into the app's Library catalog without ever
 * discarding local progress, notes, bookmarks, or reading stats.
 */
export function mergeDrivePdfsIntoLibrary(
  existingDocs: PdfDocumentMeta[],
  driveFiles: DrivePdfFile[],
  now = Date.now()
): MergeDriveLibraryResult {
  const nextDocs = existingDocs.map((d) => ({ ...d }));
  const addedDocs: PdfDocumentMeta[] = [];
  const linkedDocs: PdfDocumentMeta[] = [];

  for (const file of driveFiles) {
    const lowerName = file.name.trim().toLowerCase();
    const matchIndex = nextDocs.findIndex(
      (d) =>
        d.driveFileId === file.id ||
        (Boolean(file.appDocId) && d.id === file.appDocId) ||
        (!d.driveFileId && d.fileName.trim().toLowerCase() === lowerName)
    );

    if (matchIndex !== -1) {
      const current = nextDocs[matchIndex];
      const nextSize =
        !current.hasLocalFile || current.sizeBytes <= 0 ? file.sizeBytes : current.sizeBytes;
      const nextPageCount =
        current.pageCount > 0 ? current.pageCount : file.pageCount || 0;
      const needsUpdate =
        current.driveFileId !== file.id ||
        current.driveModifiedAt !== file.modifiedTime ||
        current.sizeBytes !== nextSize ||
        current.pageCount !== nextPageCount;

      if (needsUpdate) {
        const updated: PdfDocumentMeta = {
          ...current,
          driveFileId: file.id,
          driveModifiedAt: file.modifiedTime,
          sizeBytes: nextSize,
          pageCount: nextPageCount,
          updatedAt: now,
        };
        nextDocs[matchIndex] = updated;
        linkedDocs.push(updated);
      }
      continue;
    }

    const created: PdfDocumentMeta = {
      id: file.appDocId || `drive_${file.id}`,
      title: file.title,
      fileName: file.name,
      sizeBytes: file.sizeBytes,
      pageCount: file.pageCount || 0,
      lastPage: 1,
      lastOpenedAt: 0,
      createdAt: file.modifiedTime ? Date.parse(file.modifiedTime) || now : now,
      updatedAt: now,
      hasLocalFile: false,
      driveFileId: file.id,
      driveModifiedAt: file.modifiedTime,
      indexedPages: 0,
    };
    nextDocs.push(created);
    addedDocs.push(created);
  }

  return { documents: nextDocs, addedDocs, linkedDocs };
}
