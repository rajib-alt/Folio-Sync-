import type { AnnotationRecord, PdfDocumentMeta, RemotePdfEntry, SyncConfig } from '../types';
import {
  computeChunkPlan,
  isValidRepoSegment,
  mergeAnnotationSets,
  sanitizeRepoFileName,
} from '../utils/syncMerge';

const GITHUB_API = 'https://api.github.com';

interface GitHubRepoInfo {
  name: string;
  fullName: string;
  isPrivate: boolean;
  defaultBranch: string;
  sizeBytes: number;
}

export interface VerifyResult {
  login: string;
  notesRepo: GitHubRepoInfo | null;
  pdfRepo: GitHubRepoInfo | null;
  errors: string[];
}

interface NotesSidecar {
  schemaVersion: number;
  docId: string;
  title: string;
  fileName: string;
  pageCount: number;
  updatedAt: number;
  annotations: AnnotationRecord[];
}

interface ChunkManifest {
  schemaVersion: number;
  docId: string;
  title: string;
  fileName: string;
  totalBytes: number;
  chunkSizeBytes: number;
  chunkCount: number;
  chunks: string[];
  uploadedAt: number;
}

function uint8ToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64ToUint8(base64: string): Uint8Array {
  const clean = base64.replace(/\s+/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function ghFetch(
  path: string,
  token: string,
  init: RequestInit = {}
): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/vnd.github+json');
  headers.set('X-GitHub-Api-Version', '2022-11-28');
  if (token.trim()) {
    headers.set('Authorization', `Bearer ${token.trim()}`);
  }
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(`${GITHUB_API}${path}`, { ...init, headers });
}

function assertRepoTarget(owner: string, repo: string): void {
  if (!isValidRepoSegment(owner) || !isValidRepoSegment(repo)) {
    throw new Error('Enter a valid GitHub owner and repository name.');
  }
}

export async function verifyTokenAndRepos(
  token: string,
  config: SyncConfig
): Promise<VerifyResult> {
  if (!token.trim()) {
    throw new Error('Enter your GitHub Personal Access Token first.');
  }

  const errors: string[] = [];
  const userRes = await ghFetch('/user', token);
  if (!userRes.ok) {
    throw new Error(
      userRes.status === 401
        ? 'GitHub token was rejected. Check that it has not expired.'
        : `GitHub API returned ${userRes.status}.`
    );
  }
  const user = (await userRes.json()) as { login: string };
  const owner = config.githubOwner.trim() || user.login;

  const checkRepo = async (repoName: string, label: string): Promise<GitHubRepoInfo | null> => {
    if (!repoName.trim()) return null;
    if (!isValidRepoSegment(owner) || !isValidRepoSegment(repoName)) {
      errors.push(`${label} name is invalid.`);
      return null;
    }
    const res = await ghFetch(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repoName.trim())}`, token);
    if (!res.ok) {
      errors.push(`${label} (${owner}/${repoName}) was not accessible (${res.status}).`);
      return null;
    }
    const data = (await res.json()) as {
      name: string;
      full_name: string;
      private: boolean;
      default_branch: string;
      size?: number;
    };
    return {
      name: data.name,
      fullName: data.full_name,
      isPrivate: Boolean(data.private),
      defaultBranch: data.default_branch || 'main',
      sizeBytes: Math.max(0, (data.size || 0) * 1024),
    };
  };

  const [notesRepo, pdfRepo] = await Promise.all([
    checkRepo(config.notesRepo, 'Notes repo'),
    checkRepo(config.pdfRepo, 'PDF library repo'),
  ]);

  return { login: user.login, notesRepo, pdfRepo, errors };
}

/**
 * Syncs ONLY the lightweight JSON annotation sidecar for a document.
 * Safe and fast on mobile data (typically a few kilobytes).
 */
export async function syncDocNotes(params: {
  token: string;
  config: SyncConfig;
  doc: PdfDocumentMeta;
  localAnnotations: AnnotationRecord[];
}): Promise<{ merged: AnnotationRecord[]; pushed: boolean; syncedAt: number }> {
  const { token, config, doc, localAnnotations } = params;
  const owner = config.githubOwner.trim();
  const repo = config.notesRepo.trim();
  assertRepoTarget(owner, repo);

  const safeDocId = doc.id.replace(/[^a-zA-Z0-9._-]/g, '_');
  const filePath = `notes/${safeDocId}.json`;
  const branch = config.branch.trim() || 'main';
  const apiPath = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${filePath}`;

  let remoteSha: string | undefined;
  let remoteAnnotations: AnnotationRecord[] = [];

  const getRes = await ghFetch(`${apiPath}?ref=${encodeURIComponent(branch)}`, token);
  if (getRes.ok) {
    const fileData = (await getRes.json()) as { sha?: string; content?: string };
    remoteSha = fileData.sha;
    if (fileData.content) {
      try {
        const decoded = new TextDecoder().decode(base64ToUint8(fileData.content));
        const parsed = JSON.parse(decoded) as NotesSidecar;
        if (Array.isArray(parsed.annotations)) {
          remoteAnnotations = parsed.annotations;
        }
      } catch {
        // Keep local if remote JSON was malformed
      }
    }
  } else if (getRes.status !== 404) {
    throw new Error(`Could not fetch remote notes (${getRes.status}).`);
  }

  const merged = mergeAnnotationSets(localAnnotations, remoteAnnotations);
  const localSig = JSON.stringify(localAnnotations.map((a) => `${a.id}:${a.updatedAt}:${a.deleted ? 1 : 0}`));
  const remoteSig = JSON.stringify(remoteAnnotations.map((a) => `${a.id}:${a.updatedAt}:${a.deleted ? 1 : 0}`));
  const mergedSig = JSON.stringify(merged.map((a) => `${a.id}:${a.updatedAt}:${a.deleted ? 1 : 0}`));

  const needsPush = !remoteSha || mergedSig !== remoteSig || (localSig !== remoteSig && mergedSig === localSig);
  const syncedAt = Date.now();

  if (needsPush) {
    const payload: NotesSidecar = {
      schemaVersion: 1,
      docId: doc.id,
      title: doc.title,
      fileName: doc.fileName,
      pageCount: doc.pageCount,
      updatedAt: syncedAt,
      annotations: merged,
    };
    const encoded = uint8ToBase64(new TextEncoder().encode(JSON.stringify(payload, null, 2)));
    const putRes = await ghFetch(apiPath, token, {
      method: 'PUT',
      body: JSON.stringify({
        message: `Sync notes for ${doc.title}`,
        content: encoded,
        branch,
        ...(remoteSha ? { sha: remoteSha } : {}),
      }),
    });
    if (!putRes.ok) {
      throw new Error(`Could not upload notes (${putRes.status}).`);
    }
  }

  return { merged, pushed: needsPush, syncedAt };
}

/**
 * Lists PDFs and chunked PDF manifests stored in the private PDF repository.
 */
export async function listRemotePdfs(
  token: string,
  config: SyncConfig
): Promise<RemotePdfEntry[]> {
  const owner = config.githubOwner.trim();
  const repo = config.pdfRepo.trim();
  assertRepoTarget(owner, repo);
  const branch = config.branch.trim() || 'main';

  const res = await ghFetch(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/library?ref=${encodeURIComponent(branch)}`,
    token
  );
  if (res.status === 404) return [];
  if (!res.ok) {
    throw new Error(`Unable to list PDF library repo (${res.status}).`);
  }

  const items = (await res.json()) as Array<{
    name: string;
    path: string;
    size: number;
    type: string;
    sha: string;
  }>;
  if (!Array.isArray(items)) return [];

  const entries: RemotePdfEntry[] = [];
  for (const item of items) {
    if (item.type !== 'file') continue;
    if (item.name.endsWith('.manifest.json')) {
      const mRes = await ghFetch(
        `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${item.path}?ref=${encodeURIComponent(branch)}`,
        token
      );
      if (mRes.ok) {
        const mJson = (await mRes.json()) as { content?: string };
        if (mJson.content) {
          const manifest = JSON.parse(
            new TextDecoder().decode(base64ToUint8(mJson.content))
          ) as ChunkManifest;
          entries.push({
            id: manifest.docId,
            name: manifest.fileName,
            title: manifest.title,
            path: item.path,
            sizeBytes: manifest.totalBytes,
            isChunked: true,
            chunkCount: manifest.chunkCount,
            manifestPath: item.path,
            sha: item.sha,
          });
        }
      }
    } else if (item.name.toLowerCase().endsWith('.pdf')) {
      entries.push({
        id: item.name.replace(/\.pdf$/i, ''),
        name: item.name,
        title: item.name.replace(/\.pdf$/i, '').replace(/[-_]+/g, ' '),
        path: item.path,
        sizeBytes: item.size,
        isChunked: false,
        sha: item.sha,
      });
    }
  }

  return entries;
}

/**
 * Uploads a PDF (single file <=25MB or automatically split 25MB chunks for 400MB+ files)
 * into the private PDF GitHub repository. Only invoked by explicit user action.
 */
export async function uploadPdfToRepo(params: {
  token: string;
  config: SyncConfig;
  doc: PdfDocumentMeta;
  blob: Blob;
  onProgress?: (pct: number, message: string) => void;
}): Promise<{ remotePath: string; isChunked: boolean; chunkCount: number }> {
  const { token, config, doc, blob, onProgress } = params;
  const owner = config.githubOwner.trim();
  const repo = config.pdfRepo.trim();
  assertRepoTarget(owner, repo);
  const branch = config.branch.trim() || 'main';

  const safeName = sanitizeRepoFileName(doc.fileName);
  const plan = computeChunkPlan(blob.size);

  if (!plan.isChunked) {
    onProgress?.(20, 'Encoding PDF for upload…');
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const content = uint8ToBase64(bytes);
    const remotePath = `library/${safeName}`;
    const apiPath = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${remotePath}`;
    let existingSha: string | undefined;
    const head = await ghFetch(`${apiPath}?ref=${encodeURIComponent(branch)}`, token);
    if (head.ok) {
      const data = (await head.json()) as { sha?: string };
      existingSha = data.sha;
    }
    onProgress?.(60, 'Uploading to private PDF repository…');
    const put = await ghFetch(apiPath, token, {
      method: 'PUT',
      body: JSON.stringify({
        message: `Upload PDF: ${doc.title}`,
        content,
        branch,
        ...(existingSha ? { sha: existingSha } : {}),
      }),
    });
    if (!put.ok) {
      throw new Error(`PDF upload failed (${put.status}).`);
    }
    onProgress?.(100, 'Upload complete');
    return { remotePath, isChunked: false, chunkCount: 1 };
  }

  // Chunked upload for heavy PDFs (e.g. 400MB -> 16 × 25MB chunks)
  const chunkPaths: string[] = [];
  for (let i = 0; i < plan.chunkCount; i++) {
    const start = i * plan.chunkSizeBytes;
    const end = Math.min(blob.size, start + plan.chunkSizeBytes);
    const partName = `${safeName}.chunk.${String(i).padStart(3, '0')}`;
    const partPath = `library/chunks/${doc.id}/${partName}`;
    onProgress?.(
      Math.round((i / plan.chunkCount) * 92),
      `Uploading chunk ${i + 1} of ${plan.chunkCount}…`
    );
    const partBytes = new Uint8Array(await blob.slice(start, end).arrayBuffer());
    const partRes = await ghFetch(
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${partPath}`,
      token,
      {
        method: 'PUT',
        body: JSON.stringify({
          message: `Upload ${doc.title} part ${i + 1}/${plan.chunkCount}`,
          content: uint8ToBase64(partBytes),
          branch,
        }),
      }
    );
    if (!partRes.ok) {
      throw new Error(`Chunk ${i + 1} failed (${partRes.status}).`);
    }
    chunkPaths.push(partPath);
  }

  const manifest: ChunkManifest = {
    schemaVersion: 1,
    docId: doc.id,
    title: doc.title,
    fileName: safeName,
    totalBytes: blob.size,
    chunkSizeBytes: plan.chunkSizeBytes,
    chunkCount: plan.chunkCount,
    chunks: chunkPaths,
    uploadedAt: Date.now(),
  };

  const manifestPath = `library/${doc.id}.manifest.json`;
  onProgress?.(96, 'Saving chunk manifest…');
  const mPut = await ghFetch(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${manifestPath}`,
    token,
    {
      method: 'PUT',
      body: JSON.stringify({
        message: `Save manifest for ${doc.title}`,
        content: uint8ToBase64(new TextEncoder().encode(JSON.stringify(manifest, null, 2))),
        branch,
      }),
    }
  );
  if (!mPut.ok) {
    throw new Error(`Manifest save failed (${mPut.status}).`);
  }
  onProgress?.(100, 'Upload complete');
  return { remotePath: manifestPath, isChunked: true, chunkCount: plan.chunkCount };
}

/**
 * Downloads a single or chunked PDF from the private PDF GitHub repo directly into a Blob.
 */
export async function downloadPdfFromRepo(params: {
  token: string;
  config: SyncConfig;
  entry: RemotePdfEntry;
  onProgress?: (pct: number, message: string) => void;
}): Promise<Blob> {
  const { token, config, entry, onProgress } = params;
  const owner = config.githubOwner.trim();
  const repo = config.pdfRepo.trim();
  assertRepoTarget(owner, repo);
  const branch = config.branch.trim() || 'main';

  const fetchRawBlob = async (filePath: string): Promise<Blob> => {
    const res = await ghFetch(
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${filePath}?ref=${encodeURIComponent(branch)}`,
      token,
      { headers: { Accept: 'application/vnd.github.raw+json' } }
    );
    if (!res.ok) {
      throw new Error(`Download failed for ${filePath} (${res.status}).`);
    }
    return res.blob();
  };

  if (!entry.isChunked) {
    onProgress?.(25, `Downloading ${entry.name}…`);
    const blob = await fetchRawBlob(entry.path);
    onProgress?.(100, 'Saved offline');
    return new Blob([blob], { type: 'application/pdf' });
  }

  onProgress?.(5, 'Reading chunk manifest…');
  const mRes = await ghFetch(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${entry.manifestPath || entry.path}?ref=${encodeURIComponent(branch)}`,
    token
  );
  if (!mRes.ok) {
    throw new Error(`Manifest download failed (${mRes.status}).`);
  }
  const mJson = (await mRes.json()) as { content?: string };
  if (!mJson.content) {
    throw new Error('Manifest content was empty.');
  }
  const manifest = JSON.parse(
    new TextDecoder().decode(base64ToUint8(mJson.content))
  ) as ChunkManifest;

  const parts: Blob[] = [];
  for (let i = 0; i < manifest.chunks.length; i++) {
    onProgress?.(
      Math.round(((i + 0.2) / manifest.chunks.length) * 95),
      `Downloading part ${i + 1} of ${manifest.chunks.length}…`
    );
    parts.push(await fetchRawBlob(manifest.chunks[i]));
  }
  onProgress?.(100, 'Assembling PDF offline…');
  return new Blob(parts, { type: 'application/pdf' });
}
