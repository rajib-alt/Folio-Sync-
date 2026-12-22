import type {
  AnnotationRecord,
  BookmarkEntry,
  DriveNoteFile,
  DrivePdfFile,
  DriveQuotaInfo,
  LibrarySubject,
  PdfDocumentMeta,
} from '../types';
import {
  DRIVE_FOLDER_MIME,
  DRIVE_FOLDER_NAME,
  DRIVE_JSON_MIME,
  DRIVE_NOTES_FOLDER_NAME,
  DRIVE_PDF_MIME,
  DRIVE_UPLOAD_CHUNK_BYTES,
  buildContentRangeHeader,
  buildDriveNoteSidecar,
  buildFolderSearchQuery,
  buildNoteFileName,
  buildNoteFileSearchQuery,
  buildNotesFolderSearchQuery,
  buildNotesListQuery,
  buildPdfListQuery,
  computeUploadProgress,
  mapRawDriveFile,
  mapRawDriveNoteFile,
  mergeBookmarkSets,
  mergeReadingProgress,
  parseDriveNoteSidecar,
  parseDriveQuota,
  parseResumableRangeEnd,
  sanitizeDriveFileName,
} from '../utils/googleDriveUtils';
import { mergeAnnotationSets } from '../utils/syncMerge';
import {
  DRIVE_STUDY_SYNC_DOC_ID,
  DRIVE_STUDY_SYNC_FILE_NAME,
  mergeStudySyncPayloads,
  parseStudySyncPayload,
  type StudySyncPayload,
} from '../utils/studySync';

const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';

export class DriveAuthError extends Error {
  constructor(message = 'Your Google Drive session expired. Please sign in again.') {
    super(message);
    this.name = 'DriveAuthError';
  }
}

async function assertOk(res: Response, fallbackMessage: string): Promise<void> {
  if (res.ok) return;
  if (res.status === 401) {
    throw new DriveAuthError();
  }
  let detail = '';
  try {
    const data = (await res.json()) as { error?: { message?: string } };
    detail = data.error?.message || '';
  } catch {
    // ignore non-JSON body
  }
  throw new Error(detail ? `${fallbackMessage}: ${detail}` : `${fallbackMessage} (${res.status}).`);
}

export async function fetchDriveQuota(token: string): Promise<DriveQuotaInfo> {
  const res = await fetch(`${DRIVE_API}/about?fields=storageQuota,user(emailAddress)`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  await assertOk(res, 'Could not read Google Drive storage info');
  const data = (await res.json()) as {
    storageQuota?: {
      limit?: string | number;
      usage?: string | number;
      usageInDrive?: string | number;
    };
    user?: { emailAddress?: string };
  };
  return parseDriveQuota(data);
}

async function verifyFolderId(
  token: string,
  folderId: string | undefined,
  expectedParentId?: string
): Promise<string | null> {
  if (!folderId) return null;
  const checkRes = await fetch(
    `${DRIVE_API}/files/${encodeURIComponent(folderId)}?fields=id,name,trashed,mimeType,parents`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  if (checkRes.status === 401) throw new DriveAuthError();
  if (!checkRes.ok) return null;
  const existing = (await checkRes.json()) as {
    id?: string;
    trashed?: boolean;
    mimeType?: string;
    parents?: string[];
  };
  if (!existing.id || existing.trashed || existing.mimeType !== DRIVE_FOLDER_MIME) {
    return null;
  }
  if (expectedParentId && !existing.parents?.includes(expectedParentId)) {
    return null;
  }
  return existing.id;
}

export async function findOrCreateFolioSyncFolder(
  token: string,
  cachedFolderId?: string
): Promise<string> {
  const valid = await verifyFolderId(token, cachedFolderId);
  if (valid) return valid;

  const query = encodeURIComponent(buildFolderSearchQuery(DRIVE_FOLDER_NAME));
  const searchRes = await fetch(
    `${DRIVE_API}/files?q=${query}&fields=files(id,name,modifiedTime)&orderBy=modifiedTime%20desc&pageSize=10`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  await assertOk(searchRes, 'Could not search Google Drive folders');
  const searchData = (await searchRes.json()) as { files?: Array<{ id?: string }> };
  const foundId = searchData.files?.[0]?.id;
  if (foundId) return foundId;

  const createRes = await fetch(`${DRIVE_API}/files?fields=id`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: DRIVE_FOLDER_NAME,
      mimeType: DRIVE_FOLDER_MIME,
    }),
  });
  await assertOk(createRes, 'Could not create FolioSync PDFs folder in Google Drive');
  const created = (await createRes.json()) as { id?: string };
  if (!created.id) {
    throw new Error('Google Drive did not return a folder ID.');
  }
  return created.id;
}

/**
 * Finds or creates the `notes` subfolder strictly inside the `FolioSync PDFs` folder.
 */
export async function findOrCreateNotesFolder(
  token: string,
  pdfFolderId: string,
  cachedNotesFolderId?: string
): Promise<string> {
  const valid = await verifyFolderId(token, cachedNotesFolderId, pdfFolderId);
  if (valid) return valid;

  const query = encodeURIComponent(buildNotesFolderSearchQuery(pdfFolderId));
  const searchRes = await fetch(
    `${DRIVE_API}/files?q=${query}&fields=files(id,name)&pageSize=5`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  await assertOk(searchRes, 'Could not search notes folder in Google Drive');
  const searchData = (await searchRes.json()) as { files?: Array<{ id?: string }> };
  const foundId = searchData.files?.[0]?.id;
  if (foundId) return foundId;

  const createRes = await fetch(`${DRIVE_API}/files?fields=id`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: DRIVE_NOTES_FOLDER_NAME,
      mimeType: DRIVE_FOLDER_MIME,
      parents: [pdfFolderId],
    }),
  });
  await assertOk(createRes, 'Could not create notes folder inside FolioSync PDFs');
  const created = (await createRes.json()) as { id?: string };
  if (!created.id) {
    throw new Error('Google Drive did not return a notes folder ID.');
  }
  return created.id;
}

export async function listDrivePdfs(
  token: string,
  folderId?: string
): Promise<DrivePdfFile[]> {
  const query = encodeURIComponent(buildPdfListQuery(folderId));
  const fields = encodeURIComponent(
    'nextPageToken,files(id,name,size,modifiedTime,mimeType,appProperties,capabilities(canDelete,canEdit))'
  );
  const mapped: DrivePdfFile[] = [];
  let pageToken = '';

  do {
    const tokenParam = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '';
    const res = await fetch(
      `${DRIVE_API}/files?q=${query}&fields=${fields}&orderBy=modifiedTime%20desc&pageSize=100${tokenParam}`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    await assertOk(res, 'Could not list PDFs from Google Drive');
    const data = (await res.json()) as {
      nextPageToken?: string;
      files?: Array<Record<string, unknown>>;
    };
    for (const item of data.files || []) {
      const file = mapRawDriveFile(item);
      if (!file) continue;
      const isPdf =
        file.mimeType === DRIVE_PDF_MIME ||
        file.mimeType === 'application/x-pdf' ||
        file.name.toLowerCase().endsWith('.pdf');
      if (isPdf) mapped.push(file);
    }
    pageToken = data.nextPageToken || '';
  } while (pageToken);

  return mapped;
}

export async function listDriveNoteFiles(
  token: string,
  notesFolderId: string
): Promise<DriveNoteFile[]> {
  const query = encodeURIComponent(buildNotesListQuery(notesFolderId));
  const fields = encodeURIComponent('files(id,name,size,modifiedTime,appProperties)');
  const res = await fetch(
    `${DRIVE_API}/files?q=${query}&fields=${fields}&orderBy=modifiedTime%20desc&pageSize=200`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  await assertOk(res, 'Could not list notes files from Google Drive');
  const data = (await res.json()) as { files?: Array<Record<string, unknown>> };
  const mapped: DriveNoteFile[] = [];
  for (const item of data.files || []) {
    const file = mapRawDriveNoteFile(item);
    if (file) mapped.push(file);
  }
  return mapped;
}

async function uploadJsonMultipart(params: {
  token: string;
  fileName: string;
  parentFolderId: string;
  docId: string;
  jsonString: string;
  existingFileId?: string;
}): Promise<{ id: string; modifiedTime?: string }> {
  const boundary = `foliosync_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const metadata: Record<string, unknown> = {
    name: params.fileName,
    mimeType: DRIVE_JSON_MIME,
    appProperties: {
      folioDocId: params.docId,
      folioKind: 'notes',
    },
  };
  if (!params.existingFileId) {
    metadata.parents = [params.parentFolderId];
  }

  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: ${DRIVE_JSON_MIME}; charset=UTF-8\r\n\r\n` +
    `${params.jsonString}\r\n` +
    `--${boundary}--`;

  const url = params.existingFileId
    ? `${DRIVE_UPLOAD_API}/files/${encodeURIComponent(params.existingFileId)}?uploadType=multipart&fields=id,modifiedTime`
    : `${DRIVE_UPLOAD_API}/files?uploadType=multipart&fields=id,modifiedTime`;

  const res = await fetch(url, {
    method: params.existingFileId ? 'PATCH' : 'POST',
    headers: {
      Authorization: `Bearer ${params.token}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body,
  });
  await assertOk(res, 'Could not save notes file to Google Drive');
  const data = (await res.json()) as { id?: string; modifiedTime?: string };
  if (!data.id) {
    throw new Error('Google Drive did not return a notes file ID.');
  }
  return { id: data.id, modifiedTime: data.modifiedTime };
}

/**
 * Conflict-safe Last-Write-Wins sync for a book's notes, highlights, ink marks,
 * and bookmarks stored inside `FolioSync PDFs/notes/<docId>.notes.json`.
 */
export async function syncDocNotesOnDrive(params: {
  token: string;
  notesFolderId: string;
  doc: PdfDocumentMeta;
  localAnnotations: AnnotationRecord[];
}): Promise<{
  mergedAnnotations: AnnotationRecord[];
  mergedBookmarks: BookmarkEntry[];
  lastPage: number;
  lastPageUpdatedAt: number;
  readingTimeMs: number;
  completedAt?: number;
  subject?: LibrarySubject;
  remoteAdvancedPage: boolean;
  pushed: boolean;
  fileId: string;
  syncedAt: number;
}> {
  const { token, notesFolderId, doc, localAnnotations } = params;
  const fileName = buildNoteFileName(doc.id);

  // Locate existing notes file in FolioSync PDFs/notes/
  let existingFileId: string | undefined = doc.driveNotesFileId;
  if (existingFileId) {
    const check = await fetch(
      `${DRIVE_API}/files/${encodeURIComponent(existingFileId)}?fields=id,trashed,parents`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (check.status === 401) throw new DriveAuthError();
    if (!check.ok) {
      existingFileId = undefined;
    } else {
      const meta = (await check.json()) as { trashed?: boolean; parents?: string[] };
      if (meta.trashed || !meta.parents?.includes(notesFolderId)) {
        existingFileId = undefined;
      }
    }
  }

  if (!existingFileId) {
    const q = encodeURIComponent(buildNoteFileSearchQuery(notesFolderId, doc.id));
    const searchRes = await fetch(`${DRIVE_API}/files?q=${q}&fields=files(id,name)&pageSize=3`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    await assertOk(searchRes, 'Could not search notes file on Google Drive');
    const searchData = (await searchRes.json()) as { files?: Array<{ id?: string }> };
    existingFileId = searchData.files?.[0]?.id;
  }

  let remoteAnnotations: AnnotationRecord[] = [];
  let remoteBookmarks: BookmarkEntry[] = [];
  let remoteParsed: ReturnType<typeof parseDriveNoteSidecar> = null;
  let remoteSnapshot = '';

  if (existingFileId) {
    const dlRes = await fetch(
      `${DRIVE_API}/files/${encodeURIComponent(existingFileId)}?alt=media`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    await assertOk(dlRes, 'Could not read notes file from Google Drive');
    try {
      const rawJson = (await dlRes.json()) as unknown;
      const parsed = parseDriveNoteSidecar(rawJson);
      if (parsed) {
        remoteParsed = parsed;
        remoteAnnotations = parsed.annotations;
        remoteBookmarks = parsed.bookmarks;
        remoteSnapshot = JSON.stringify({
          annotations: parsed.annotations,
          bookmarks: parsed.bookmarks,
          lastPage: parsed.lastPage ?? 1,
          readingTimeMs: parsed.readingTimeMs ?? 0,
          completedAt: parsed.completedAt ?? null,
          subject: parsed.subject ?? null,
        });
      }
    } catch {
      // Malformed remote JSON; overwrite with valid merged local state
      remoteSnapshot = '';
    }
  }

  const mergedAnnotations = mergeAnnotationSets(localAnnotations, remoteAnnotations);
  const mergedBookmarks = mergeBookmarkSets(doc.bookmarks || [], remoteBookmarks);
  const mergedProgress = mergeReadingProgress(doc, remoteParsed);
  const mergedSnapshot = JSON.stringify({
    annotations: mergedAnnotations,
    bookmarks: mergedBookmarks,
    lastPage: mergedProgress.lastPage,
    readingTimeMs: mergedProgress.readingTimeMs,
    completedAt: mergedProgress.completedAt ?? null,
    subject: mergedProgress.subject ?? null,
  });

  const needsPush = !existingFileId || mergedSnapshot !== remoteSnapshot;
  const now = Date.now();
  let fileId = existingFileId || '';

  if (needsPush) {
    const docForPush: PdfDocumentMeta = {
      ...doc,
      lastPage: mergedProgress.lastPage,
      lastPageUpdatedAt: mergedProgress.lastPageUpdatedAt,
      readingTimeMs: mergedProgress.readingTimeMs,
      ...(mergedProgress.completedAt ? { completedAt: mergedProgress.completedAt } : {}),
      ...(mergedProgress.subject ? { subject: mergedProgress.subject } : {}),
    };
    const sidecar = buildDriveNoteSidecar({
      doc: docForPush,
      annotations: mergedAnnotations,
      bookmarks: mergedBookmarks,
      updatedAt: now,
    });
    const saved = await uploadJsonMultipart({
      token,
      fileName,
      parentFolderId: notesFolderId,
      docId: doc.id,
      jsonString: JSON.stringify(sidecar),
      existingFileId,
    });
    fileId = saved.id;
  }

  return {
    mergedAnnotations,
    mergedBookmarks,
    lastPage: mergedProgress.lastPage,
    lastPageUpdatedAt: mergedProgress.lastPageUpdatedAt,
    readingTimeMs: mergedProgress.readingTimeMs,
    ...(mergedProgress.completedAt ? { completedAt: mergedProgress.completedAt } : {}),
    ...(mergedProgress.subject ? { subject: mergedProgress.subject } : {}),
    remoteAdvancedPage: mergedProgress.remoteAdvancedPage,
    pushed: needsPush,
    fileId,
    syncedAt: now,
  };
}

/**
 * Uploads or replaces a heavy PDF (400 MB+) using Google Drive's resumable upload
 * protocol in 8 MiB chunks to stay memory-safe on Android and desktop browsers.
 */
export async function uploadPdfToDrive(params: {
  token: string;
  doc: PdfDocumentMeta;
  blob: Blob;
  folderId?: string;
  existingFileId?: string;
  onProgress?: (percent: number, status: string) => void;
}): Promise<{ fileId: string; folderId: string; modifiedTime?: string }> {
  const { token, doc, blob, existingFileId, onProgress } = params;
  onProgress?.(2, 'Preparing Google Drive folder…');
  const folderId = await findOrCreateFolioSyncFolder(token, params.folderId);

  const safeName = sanitizeDriveFileName(doc.fileName || doc.title);
  const totalBytes = blob.size;
  const metadata: Record<string, unknown> = {
    name: safeName,
    mimeType: DRIVE_PDF_MIME,
    appProperties: {
      folioDocId: doc.id,
      pageCount: String(doc.pageCount || 0),
    },
  };
  if (!existingFileId) {
    metadata.parents = [folderId];
  }

  const initUrl = existingFileId
    ? `${DRIVE_UPLOAD_API}/files/${encodeURIComponent(existingFileId)}?uploadType=resumable&fields=id,modifiedTime`
    : `${DRIVE_UPLOAD_API}/files?uploadType=resumable&fields=id,modifiedTime`;

  onProgress?.(5, `Starting upload for ${doc.title}…`);
  const initRes = await fetch(initUrl, {
    method: existingFileId ? 'PATCH' : 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Type': DRIVE_PDF_MIME,
      'X-Upload-Content-Length': String(totalBytes),
    },
    body: JSON.stringify(metadata),
  });
  await assertOk(initRes, 'Could not start Google Drive upload');

  const sessionUrl = initRes.headers.get('Location');
  if (!sessionUrl) {
    throw new Error('Google Drive did not return an upload session URL.');
  }

  if (totalBytes === 0) {
    const emptyRes = await fetch(sessionUrl, {
      method: 'PUT',
      headers: {
        'Content-Type': DRIVE_PDF_MIME,
        'Content-Length': '0',
      },
      body: blob,
    });
    await assertOk(emptyRes, 'Google Drive upload failed');
    const finalData = (await emptyRes.json()) as { id: string; modifiedTime?: string };
    return { fileId: finalData.id, folderId, modifiedTime: finalData.modifiedTime };
  }

  let offset = 0;
  let completedData: { id?: string; modifiedTime?: string } | null = null;

  while (offset < totalBytes) {
    const endExclusive = Math.min(offset + DRIVE_UPLOAD_CHUNK_BYTES, totalBytes);
    const chunk = blob.slice(offset, endExclusive, DRIVE_PDF_MIME);
    const rangeHeader = buildContentRangeHeader(offset, endExclusive - 1, totalBytes);
    const startPct = computeUploadProgress(offset, totalBytes);
    onProgress?.(Math.max(5, startPct), `Uploading to Google Drive (${startPct}%)…`);

    const putRes = await fetch(sessionUrl, {
      method: 'PUT',
      headers: {
        'Content-Type': DRIVE_PDF_MIME,
        'Content-Range': rangeHeader,
      },
      body: chunk,
    });

    if (putRes.status === 308) {
      const rangeEnd = parseResumableRangeEnd(putRes.headers.get('Range'));
      offset = rangeEnd !== null ? rangeEnd + 1 : endExclusive;
      const pct = computeUploadProgress(offset, totalBytes);
      onProgress?.(pct, `Uploading to Google Drive (${pct}%)…`);
      continue;
    }

    await assertOk(putRes, 'Google Drive chunk upload failed');
    completedData = (await putRes.json()) as { id?: string; modifiedTime?: string };
    offset = totalBytes;
  }

  if (!completedData?.id) {
    throw new Error('Google Drive finished uploading without returning a file ID.');
  }
  onProgress?.(100, 'Uploaded to Google Drive.');
  return { fileId: completedData.id, folderId, modifiedTime: completedData.modifiedTime };
}

/**
 * Streams a PDF binary from Google Drive with progress updates so it can be cached
 * directly inside IndexedDB for offline reading on Android and desktop.
 */
export async function downloadPdfFromDrive(params: {
  token: string;
  fileId: string;
  expectedSize?: number;
  title?: string;
  onProgress?: (percent: number, status: string) => void;
}): Promise<Blob> {
  const { token, fileId, expectedSize = 0, title = 'PDF', onProgress } = params;
  onProgress?.(2, `Connecting to Google Drive for ${title}…`);

  const res = await fetch(`${DRIVE_API}/files/${encodeURIComponent(fileId)}?alt=media`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  await assertOk(res, 'Could not download PDF from Google Drive');

  const headerLength = Number.parseInt(res.headers.get('Content-Length') || '0', 10);
  const totalBytes = headerLength > 0 ? headerLength : expectedSize;

  if (!res.body) {
    const blob = await res.blob();
    onProgress?.(100, 'Saved offline.');
    return blob.type === DRIVE_PDF_MIME ? blob : new Blob([blob], { type: DRIVE_PDF_MIME });
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  let lastReportedPct = -1;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      received += value.byteLength;
      if (totalBytes > 0) {
        const pct = computeUploadProgress(received, totalBytes);
        if (pct !== lastReportedPct) {
          lastReportedPct = pct;
          onProgress?.(pct, `Caching ${title} offline (${pct}%)…`);
        }
      }
    }
  }

  onProgress?.(100, 'Caching in browser storage…');
  return new Blob(chunks as BlobPart[], { type: DRIVE_PDF_MIME });
}

export async function deleteDrivePdf(token: string, fileId: string): Promise<void> {
  const res = await fetch(`${DRIVE_API}/files/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 204 || res.ok) return;
  if (res.status === 403) {
    throw new Error(
      'This PDF was added directly in Google Drive. Remove it from Google Drive to delete it there.'
    );
  }
  await assertOk(res, 'Could not delete file from Google Drive');
}

/**
 * Conflict-safe sync for daily study goals and reading activity
 * stored inside `FolioSync PDFs/notes/`.
 */
export async function syncStudyGoalsOnDrive(params: {
  token: string;
  notesFolderId: string;
  localPayload: StudySyncPayload;
}): Promise<{ merged: StudySyncPayload; pushed: boolean; fileId: string }> {
  const { token, notesFolderId, localPayload } = params;
  const query = encodeURIComponent(
    `'${notesFolderId.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}' in parents and name = '${DRIVE_STUDY_SYNC_FILE_NAME}' and trashed = false`
  );
  const searchRes = await fetch(`${DRIVE_API}/files?q=${query}&fields=files(id,name)&pageSize=3`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  await assertOk(searchRes, 'Could not search study goals sync file on Google Drive');
  const searchData = (await searchRes.json()) as { files?: Array<{ id?: string }> };
  const existingFileId = searchData.files?.[0]?.id;

  let remotePayload: StudySyncPayload | null = null;
  let remoteSnapshot = '';

  if (existingFileId) {
    const dlRes = await fetch(
      `${DRIVE_API}/files/${encodeURIComponent(existingFileId)}?alt=media`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    await assertOk(dlRes, 'Could not read study goals sync file from Google Drive');
    try {
      const parsed = parseStudySyncPayload(await dlRes.json());
      if (parsed) {
        remotePayload = parsed;
        remoteSnapshot = JSON.stringify({
          studyGoals: parsed.studyGoals,
          studyGoalsUpdatedAt: parsed.studyGoalsUpdatedAt,
          studyActivity: parsed.studyActivity,
        });
      }
    } catch {
      remoteSnapshot = '';
    }
  }

  const merged = mergeStudySyncPayloads(localPayload, remotePayload);
  const mergedSnapshot = JSON.stringify({
    studyGoals: merged.studyGoals,
    studyGoalsUpdatedAt: merged.studyGoalsUpdatedAt,
    studyActivity: merged.studyActivity,
  });

  const needsPush = !existingFileId || mergedSnapshot !== remoteSnapshot;
  let fileId = existingFileId || '';
  if (needsPush) {
    const saved = await uploadJsonMultipart({
      token,
      fileName: DRIVE_STUDY_SYNC_FILE_NAME,
      parentFolderId: notesFolderId,
      docId: DRIVE_STUDY_SYNC_DOC_ID,
      jsonString: JSON.stringify({ ...merged, updatedAt: Date.now() }),
      existingFileId,
    });
    fileId = saved.id;
  }

  return { merged, pushed: needsPush, fileId };
}
