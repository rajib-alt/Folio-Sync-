import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type {
  AnnotationRecord,
  PageTextEntry,
  PdfDocumentMeta,
  SyncConfig,
  SyncQueueItem,
} from '../types';
import { DEFAULT_SYNC_CONFIG } from '../types';

interface FolioDB extends DBSchema {
  docs: {
    key: string;
    value: PdfDocumentMeta;
  };
  files: {
    key: string;
    value: Blob;
  };
  annotations: {
    key: string;
    value: AnnotationRecord;
    indexes: { 'by-doc': string };
  };
  pageTexts: {
    key: string; // `${docId}::${page}`
    value: PageTextEntry;
    indexes: { 'by-doc': string };
  };
  syncQueue: {
    key: string; // docId
    value: SyncQueueItem;
  };
}

const DB_NAME = 'foliosync-db';
const DB_VERSION = 1;
const CONFIG_STORAGE_KEY = 'foliosync.syncConfig.v1';
const TOKEN_STORAGE_KEY = 'foliosync.ghToken.v1';
const THEME_STORAGE_KEY = 'foliosync.theme.v1';

let dbPromise: Promise<IDBPDatabase<FolioDB>> | null = null;

function getDb(): Promise<IDBPDatabase<FolioDB>> {
  if (!dbPromise) {
    dbPromise = openDB<FolioDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('docs')) {
          db.createObjectStore('docs', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('files')) {
          db.createObjectStore('files');
        }
        if (!db.objectStoreNames.contains('annotations')) {
          const annStore = db.createObjectStore('annotations', { keyPath: 'id' });
          annStore.createIndex('by-doc', 'docId');
        }
        if (!db.objectStoreNames.contains('pageTexts')) {
          const textStore = db.createObjectStore('pageTexts');
          textStore.createIndex('by-doc', 'docId');
        }
        if (!db.objectStoreNames.contains('syncQueue')) {
          db.createObjectStore('syncQueue', { keyPath: 'docId' });
        }
      },
    });
  }
  return dbPromise;
}

export async function listDocuments(): Promise<PdfDocumentMeta[]> {
  const db = await getDb();
  const all = await db.getAll('docs');
  return all.sort((a, b) => (b.lastOpenedAt || b.createdAt) - (a.lastOpenedAt || a.createdAt));
}

export async function getDocumentMeta(id: string): Promise<PdfDocumentMeta | undefined> {
  const db = await getDb();
  return db.get('docs', id);
}

export async function saveDocument(meta: PdfDocumentMeta, fileBlob?: Blob): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(fileBlob ? ['docs', 'files'] : ['docs'], 'readwrite');
  await tx.objectStore('docs').put(meta);
  if (fileBlob) {
    await tx.objectStore('files').put(fileBlob, meta.id);
  }
  await tx.done;
}

export async function getDocumentBlob(docId: string): Promise<Blob | undefined> {
  const db = await getDb();
  return db.get('files', docId);
}

export async function removeLocalPdfFile(docId: string): Promise<void> {
  const db = await getDb();
  const meta = await db.get('docs', docId);
  const tx = db.transaction(['docs', 'files'], 'readwrite');
  await tx.objectStore('files').delete(docId);
  if (meta) {
    await tx.objectStore('docs').put({ ...meta, hasLocalFile: false, updatedAt: Date.now() });
  }
  await tx.done;
}

export async function deleteDocumentCompletely(docId: string): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['docs', 'files', 'annotations', 'pageTexts', 'syncQueue'], 'readwrite');
  await tx.objectStore('docs').delete(docId);
  await tx.objectStore('files').delete(docId);
  await tx.objectStore('syncQueue').delete(docId);

  const annStore = tx.objectStore('annotations');
  let annCursor = await annStore.index('by-doc').openCursor(docId);
  while (annCursor) {
    await annCursor.delete();
    annCursor = await annCursor.continue();
  }

  const textStore = tx.objectStore('pageTexts');
  let textCursor = await textStore.index('by-doc').openCursor(docId);
  while (textCursor) {
    await textCursor.delete();
    textCursor = await textCursor.continue();
  }

  await tx.done;
}

export async function listAllAnnotations(includeDeleted = false): Promise<AnnotationRecord[]> {
  const db = await getDb();
  const all = await db.getAll('annotations');
  return includeDeleted ? all : all.filter((a) => !a.deleted);
}

export async function listDocAnnotations(
  docId: string,
  includeDeleted = false
): Promise<AnnotationRecord[]> {
  const db = await getDb();
  const items = await db.getAllFromIndex('annotations', 'by-doc', docId);
  return includeDeleted ? items : items.filter((a) => !a.deleted);
}

export async function saveAnnotation(ann: AnnotationRecord, queueSync = true): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(queueSync ? ['annotations', 'syncQueue'] : ['annotations'], 'readwrite');
  await tx.objectStore('annotations').put(ann);
  if (queueSync) {
    await tx.objectStore('syncQueue').put({
      docId: ann.docId,
      reason: ann.deleted ? 'delete' : 'annotation',
      queuedAt: Date.now(),
    });
  }
  await tx.done;
}

export async function replaceDocAnnotations(
  docId: string,
  merged: AnnotationRecord[]
): Promise<void> {
  const db = await getDb();
  const tx = db.transaction('annotations', 'readwrite');
  const store = tx.objectStore('annotations');
  let cursor = await store.index('by-doc').openCursor(docId);
  while (cursor) {
    await cursor.delete();
    cursor = await cursor.continue();
  }
  for (const item of merged) {
    await store.put(item);
  }
  await tx.done;
}

export async function savePageTextsBatch(entries: PageTextEntry[]): Promise<void> {
  if (entries.length === 0) return;
  const db = await getDb();
  const tx = db.transaction('pageTexts', 'readwrite');
  const store = tx.objectStore('pageTexts');
  for (const entry of entries) {
    await store.put(entry, `${entry.docId}::${entry.page}`);
  }
  await tx.done;
}

export async function listAllPageTexts(): Promise<PageTextEntry[]> {
  const db = await getDb();
  return db.getAll('pageTexts');
}

export async function listDocPageTexts(docId: string): Promise<PageTextEntry[]> {
  const db = await getDb();
  return db.getAllFromIndex('pageTexts', 'by-doc', docId);
}

export async function getSyncQueue(): Promise<SyncQueueItem[]> {
  const db = await getDb();
  return db.getAll('syncQueue');
}

export async function queueDocForSync(docId: string, reason: SyncQueueItem['reason']): Promise<void> {
  const db = await getDb();
  await db.put('syncQueue', { docId, reason, queuedAt: Date.now() });
}

export async function clearSyncQueueItem(docId: string): Promise<void> {
  const db = await getDb();
  await db.delete('syncQueue', docId);
}

export async function estimateStorage(): Promise<{ usage: number; quota: number }> {
  if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
    try {
      const est = await navigator.storage.estimate();
      return { usage: est.usage || 0, quota: est.quota || 0 };
    } catch {
      return { usage: 0, quota: 0 };
    }
  }
  return { usage: 0, quota: 0 };
}

export function loadSyncConfig(): SyncConfig {
  try {
    const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SYNC_CONFIG };
    const parsed = JSON.parse(raw) as Partial<SyncConfig>;
    return {
      ...DEFAULT_SYNC_CONFIG,
      ...parsed,
      notesOnlySync: parsed.notesOnlySync ?? true,
      pausePdfOnCellular: parsed.pausePdfOnCellular ?? true,
    };
  } catch {
    return { ...DEFAULT_SYNC_CONFIG };
  }
}

export function persistSyncConfig(config: SyncConfig): void {
  try {
    localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadRememberedToken(): string {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function persistRememberedToken(token: string, remember: boolean): void {
  try {
    if (remember && token.trim()) {
      localStorage.setItem(TOKEN_STORAGE_KEY, token.trim());
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function loadThemePreference(): 'light' | 'dark' {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // ignore
  }
  return 'light';
}

export function persistThemePreference(theme: 'light' | 'dark'): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // ignore
  }
}
