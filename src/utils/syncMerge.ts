import type { AnnotationRecord, PdfDocumentMeta, RemotePdfEntry, SyncConfig } from '../types';

/**
 * Conflict-safe Last-Write-Wins merge for offline-first annotation sync.
 * Tombstones (`deleted: true`) win only when their `updatedAt` is newer.
 */
export function mergeAnnotationSets(
  local: AnnotationRecord[],
  remote: AnnotationRecord[]
): AnnotationRecord[] {
  const byId = new Map<string, AnnotationRecord>();

  for (const item of local) {
    byId.set(item.id, item);
  }

  for (const rItem of remote) {
    const existing = byId.get(rItem.id);
    if (!existing) {
      byId.set(rItem.id, rItem);
      continue;
    }
    if (rItem.updatedAt > existing.updatedAt) {
      byId.set(rItem.id, rItem);
    } else if (rItem.updatedAt === existing.updatedAt && rItem.deleted && !existing.deleted) {
      // Tie-breaker favors explicit deletion so deleted notes don't resurrect
      byId.set(rItem.id, rItem);
    }
  }

  return Array.from(byId.values()).sort((a, b) => {
    if (a.page !== b.page) return a.page - b.page;
    return a.createdAt - b.createdAt;
  });
}

/**
 * Determines whether heavy PDF network transfers should be blocked right now
 * based on user mobile-data preferences and browser Network Information API.
 */
export function shouldBlockHeavyTransfer(params: {
  isOnline: boolean;
  pausePdfOnCellular: boolean;
  connectionType?: string;
  saveData?: boolean;
  userOverride?: boolean;
}): { blocked: boolean; reason: string | null } {
  if (!params.isOnline) {
    return { blocked: true, reason: 'Offline — heavy PDF transfers wait until reconnected.' };
  }
  if (params.userOverride) {
    return { blocked: false, reason: null };
  }
  if (!params.pausePdfOnCellular) {
    return { blocked: false, reason: null };
  }
  if (params.saveData) {
    return {
      blocked: true,
      reason: 'Data Saver is active — PDF transfer paused to protect mobile data.',
    };
  }
  if (params.connectionType === 'cellular') {
    return {
      blocked: true,
      reason: 'Mobile data detected — PDF transfer paused. Notes and highlights still sync.',
    };
  }
  return { blocked: false, reason: null };
}

/**
 * Compute byte chunk count for splitting heavy PDFs (e.g. 400MB -> 16 × 25MB chunks)
 * so they remain under GitHub's single-file Contents API limit.
 */
export function computeChunkPlan(
  sizeBytes: number,
  chunkSizeBytes = 25 * 1024 * 1024
): { isChunked: boolean; chunkCount: number; chunkSizeBytes: number } {
  if (sizeBytes <= chunkSizeBytes) {
    return { isChunked: false, chunkCount: 1, chunkSizeBytes };
  }
  return {
    isChunked: true,
    chunkCount: Math.ceil(sizeBytes / chunkSizeBytes),
    chunkSizeBytes,
  };
}

/** Sanitizes a filename for safe GitHub repository paths without traversal. */
export function sanitizeRepoFileName(fileName: string): string {
  const base = fileName.replace(/^.*[\\/]/, '');
  const cleaned = base
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .replace(/\.\.+/g, '.');
  if (!cleaned) return 'document.pdf';
  return cleaned.toLowerCase().endsWith('.pdf') ? cleaned : `${cleaned}.pdf`;
}

/** Validates GitHub repo name format (alphanumeric, dots, underscores, hyphens). */
export function isValidRepoSegment(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 100) return false;
  if (trimmed === '.' || trimmed === '..') return false;
  return /^[A-Za-z0-9._-]+$/.test(trimmed);
}

export interface RepoSummaryStats {
  totalRepoBytes: number;
  notesRepoBytes: number | null;
  pdfRepoBytes: number | null;
  hasVerifiedSize: boolean;
  localLibraryBytes: number;
  syncedNoteFiles: number;
  pushedNoteFiles: number;
  syncedPdfFiles: number;
  totalSyncedFiles: number;
}

/**
 * Computes combined repository storage size and last synced file counts
 * from verified GitHub metadata, listed remote PDFs, and local library state.
 */
export function computeRepoSummary(params: {
  config: SyncConfig;
  documents: PdfDocumentMeta[];
  remoteEntries?: RemotePdfEntry[] | null;
}): RepoSummaryStats {
  const { config, documents, remoteEntries } = params;

  const notesRepoBytes =
    typeof config.notesRepoSizeBytes === 'number' && Number.isFinite(config.notesRepoSizeBytes)
      ? Math.max(0, config.notesRepoSizeBytes)
      : null;

  const listedPdfBytes =
    Array.isArray(remoteEntries) && remoteEntries.length > 0
      ? remoteEntries.reduce((sum, e) => sum + Math.max(0, e.sizeBytes || 0), 0)
      : null;

  const pdfRepoBytes =
    typeof config.pdfRepoSizeBytes === 'number' && Number.isFinite(config.pdfRepoSizeBytes)
      ? Math.max(0, config.pdfRepoSizeBytes)
      : listedPdfBytes;

  const hasVerifiedSize = notesRepoBytes !== null || pdfRepoBytes !== null;

  const knownRemoteDocBytes = documents
    .filter((d) => d.hasRemotePdf)
    .reduce((sum, d) => sum + Math.max(0, d.sizeBytes || 0), 0);

  const totalRepoBytes = hasVerifiedSize
    ? (notesRepoBytes ?? 0) + (pdfRepoBytes ?? 0)
    : knownRemoteDocBytes;

  const localLibraryBytes = documents
    .filter((d) => d.hasLocalFile)
    .reduce((sum, d) => sum + Math.max(0, d.sizeBytes || 0), 0);

  const docSyncedNoteCount = documents.filter((d) => Boolean(d.notesSyncedAt)).length;
  const syncedNoteFiles =
    typeof config.lastSyncedNoteFiles === 'number'
      ? Math.max(config.lastSyncedNoteFiles, docSyncedNoteCount)
      : docSyncedNoteCount;

  const pushedNoteFiles =
    typeof config.lastSyncedPushedFiles === 'number' ? Math.max(0, config.lastSyncedPushedFiles) : 0;

  const docRemotePdfCount = documents.filter((d) => Boolean(d.hasRemotePdf)).length;
  const syncedPdfFiles = Array.isArray(remoteEntries)
    ? remoteEntries.length
    : typeof config.lastSyncedPdfFiles === 'number'
      ? Math.max(config.lastSyncedPdfFiles, docRemotePdfCount)
      : docRemotePdfCount;

  return {
    totalRepoBytes,
    notesRepoBytes,
    pdfRepoBytes,
    hasVerifiedSize,
    localLibraryBytes,
    syncedNoteFiles,
    pushedNoteFiles,
    syncedPdfFiles,
    totalSyncedFiles: syncedNoteFiles + syncedPdfFiles,
  };
}
