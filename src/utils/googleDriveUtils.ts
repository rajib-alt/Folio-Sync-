import type { DrivePdfFile, DriveQuotaInfo } from '../types';

export const DRIVE_FOLDER_NAME = 'FolioSync PDFs';
export const DRIVE_PDF_MIME = 'application/pdf';
export const DRIVE_FOLDER_MIME = 'application/vnd.google-apps.folder';

/**
 * Google Drive resumable upload requires chunk sizes to be multiples of 256 KiB.
 * 8 MiB balances upload speed and memory safety on Android Chrome.
 */
export const DRIVE_UPLOAD_CHUNK_BYTES = 8 * 1024 * 1024;

export function escapeDriveQueryValue(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

export function buildFolderSearchQuery(folderName = DRIVE_FOLDER_NAME): string {
  const escaped = escapeDriveQueryValue(folderName);
  return `name = '${escaped}' and mimeType = '${DRIVE_FOLDER_MIME}' and trashed = false`;
}

export function buildPdfListQuery(folderId?: string): string {
  const base = `mimeType = '${DRIVE_PDF_MIME}' and trashed = false`;
  if (!folderId) return base;
  return `'${escapeDriveQueryValue(folderId)}' in parents and ${base}`;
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

  return {
    id,
    name,
    title: titleFromDriveFileName(name),
    sizeBytes,
    modifiedTime: typeof raw.modifiedTime === 'string' ? raw.modifiedTime : undefined,
    appDocId,
    pageCount,
    mimeType: typeof raw.mimeType === 'string' ? raw.mimeType : DRIVE_PDF_MIME,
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
