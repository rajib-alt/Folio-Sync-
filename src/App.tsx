import { useCallback, useEffect, useRef, useState } from 'react';
import { Moon, Sun, X } from 'lucide-react';
import type {
  AnnotationRecord,
  DriveNoteFile,
  DrivePdfFile,
  DriveQuotaInfo,
  PageTextEntry,
  PdfDocumentMeta,
  SearchResult,
  SyncConfig,
} from './types';
import {
  clearSyncQueueItem,
  deleteDocumentCompletely,
  estimateStorage,
  getDocumentBlob,
  getSyncQueue,
  listAllAnnotations,
  listAllPageTexts,
  listDocuments,
  loadSyncConfig,
  loadThemePreference,
  persistSyncConfig,
  persistThemePreference,
  removeLocalPdfFile,
  replaceDocAnnotations,
  saveAnnotation,
  saveDocument,
  savePageTextsBatch,
} from './services/storage';
import {
  clearDriveAccessToken,
  getDriveAccessToken,
  initDriveAuth,
  signInGoogleDrive,
  signOutGoogleDrive,
} from './services/googleDriveAuth';
import {
  DriveAuthError,
  deleteDrivePdf,
  downloadPdfFromDrive,
  fetchDriveQuota,
  findOrCreateFolioSyncFolder,
  findOrCreateNotesFolder,
  listDriveNoteFiles,
  listDrivePdfs,
  syncDocNotesOnDrive,
  uploadPdfToDrive,
} from './services/googleDrive';
import { getQuickPageCount } from './services/pdfEngine';
import { generateSampleAtlas } from './services/samplePdf';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { hashFileQuick } from './utils/format';
import {
  filterAndSortPdfFiles,
  formatBatchImportSummary,
  type BatchImportProgress,
} from './utils/batchImport';
import { removePageBookmark, togglePageBookmark, updateBookmarkLabel } from './utils/bookmarks';
import { mergeDrivePdfsIntoLibrary } from './utils/googleDriveUtils';
import { shouldBlockHeavyTransfer } from './utils/syncMerge';
import { LibraryView } from './components/LibraryView';
import { StatsView } from './components/StatsView';
import { TutorView, type TutorContextPayload } from './components/TutorView';
import { ReaderView } from './components/ReaderView';
import { SearchModal } from './components/SearchModal';
import { PrintExportModal } from './components/PrintExportModal';
import { SyncSettingsModal } from './components/SyncSettingsModal';

interface PendingConfirm {
  title: string;
  message: string;
  confirmLabel: string;
  onConfirm: () => Promise<void> | void;
}

export default function App() {
  const { isOnline, connectionType, saveData } = useOnlineStatus();

  const [booted, setBooted] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>(loadThemePreference);
  const [documents, setDocuments] = useState<PdfDocumentMeta[]>([]);
  const [annotations, setAnnotations] = useState<AnnotationRecord[]>([]);
  const [pageTexts, setPageTexts] = useState<PageTextEntry[]>([]);
  const [pendingQueueIds, setPendingQueueIds] = useState<string[]>([]);
  const [storageInfo, setStorageInfo] = useState({ usage: 0, quota: 0 });

  const [activeDocId, setActiveDocId] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<'library' | 'stats' | 'tutor'>('library');
  const [tutorContext, setTutorContext] = useState<TutorContextPayload | null>(null);
  const [activeBlob, setActiveBlob] = useState<Blob | null>(null);
  const [jumpTarget, setJumpTarget] = useState<{ page: number; annotationId?: string | null } | null>(null);

  const [searchOpen, setSearchOpen] = useState(false);
  const [syncOpen, setSyncOpen] = useState(false);
  const [printDoc, setPrintDoc] = useState<PdfDocumentMeta | null>(null);
  const [printBlob, setPrintBlob] = useState<Blob | null>(null);

  const [syncConfig, setSyncConfig] = useState<SyncConfig>(loadSyncConfig);
  const [importProgress, setImportProgress] = useState<BatchImportProgress | null>(null);
  const [transferStatus, setTransferStatus] = useState<string | null>(null);
  const [transferProgress, setTransferProgress] = useState<number | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [confirmState, setConfirmState] = useState<PendingConfirm | null>(null);
  const [lastDeleted, setLastDeleted] = useState<AnnotationRecord | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Google Drive state (access token cached strictly in memory inside googleDriveAuth)
  const [driveUserEmail, setDriveUserEmail] = useState<string | null>(null);
  const [driveConnected, setDriveConnected] = useState(false);
  const [driveSigningIn, setDriveSigningIn] = useState(false);
  const [driveNotice, setDriveNotice] = useState<string | null>(null);
  const [driveQuota, setDriveQuota] = useState<DriveQuotaInfo | null>(null);
  const [driveFiles, setDriveFiles] = useState<DrivePdfFile[] | null>(null);
  const [driveNoteFiles, setDriveNoteFiles] = useState<DriveNoteFile[] | null>(null);
  const [driveLoading, setDriveLoading] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  // Apply Tailwind v4 .dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    persistThemePreference(theme);
  }, [theme]);

  const refreshStorage = useCallback(async () => {
    const est = await estimateStorage();
    setStorageInfo(est);
  }, []);

  // Boot offline database & seed deterministic sample folio once
  useEffect(() => {
    let active = true;
    async function init() {
      let docs = await listDocuments();
      if (docs.length === 0) {
        const sample = await generateSampleAtlas();
        await saveDocument(sample.meta, sample.blob);
        for (const ann of sample.starterAnnotations) {
          await saveAnnotation(ann, false);
        }
        docs = [sample.meta];
      }
      const [anns, texts, queue] = await Promise.all([
        listAllAnnotations(false),
        listAllPageTexts(),
        getSyncQueue(),
      ]);
      if (!active) return;
      setDocuments(docs);
      setAnnotations(anns);
      setPageTexts(texts);
      setPendingQueueIds(queue.map((q) => q.docId));
      setBooted(true);
      refreshStorage();
    }
    init();
    return () => {
      active = false;
    };
  }, [refreshStorage]);

  // Listen to Firebase Google Drive auth state (clears cached token on sign-out)
  useEffect(() => {
    const unsubscribe = initDriveAuth(
      (user) => {
        setDriveUserEmail(user.email || user.displayName || null);
        setDriveConnected(true);
      },
      () => {
        setDriveUserEmail(null);
        setDriveConnected(false);
        setDriveQuota(null);
        setDriveFiles(null);
        setDriveNoteFiles(null);
      }
    );
    return unsubscribe;
  }, []);

  // Cmd/Ctrl+K global search shortcut
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
      }
      if (e.key === 'Escape') {
        setSearchOpen(false);
        setConfirmState(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Open a document into the reader (auto-caches from Google Drive in one tap if not yet on this device)
  const openDocument = useCallback(
    async (docId: string, page?: number, annotationId?: string | null) => {
      const meta = documents.find((d) => d.id === docId);
      if (!meta) return;

      let blob: Blob | null = meta.hasLocalFile ? (await getDocumentBlob(docId)) || null : null;
      let resolvedMeta: PdfDocumentMeta = meta;

      if (!blob && meta.driveFileId) {
        const accessToken = getDriveAccessToken();
        if (isOnline && accessToken) {
          const guard = shouldBlockHeavyTransfer({
            isOnline,
            pausePdfOnCellular: syncConfig.pausePdfOnCellular,
            connectionType,
            saveData,
            userOverride: false,
          });
          if (guard.blocked) {
            showToast(guard.reason || 'Connect to Wi-Fi or open Drive Sync to cache this PDF.');
          } else {
            try {
              setTransferStatus(`Caching ${meta.title} offline…`);
              setTransferProgress(2);
              const downloaded = await downloadPdfFromDrive({
                token: accessToken,
                fileId: meta.driveFileId,
                expectedSize: meta.sizeBytes,
                title: meta.title,
                onProgress: (pct, msg) => {
                  setTransferProgress(pct);
                  setTransferStatus(msg);
                },
              });
              const pageCount = await getQuickPageCount(downloaded);
              const now = Date.now();
              resolvedMeta = {
                ...meta,
                sizeBytes: downloaded.size,
                pageCount,
                hasLocalFile: true,
                lastOpenedAt: now,
                updatedAt: now,
              };
              await saveDocument(resolvedMeta, downloaded);
              setDocuments((prev) =>
                prev
                  .map((d) => (d.id === docId ? resolvedMeta : d))
                  .sort((a, b) => (b.lastOpenedAt || 0) - (a.lastOpenedAt || 0))
              );
              refreshStorage();
              blob = downloaded;
              showToast(`Cached “${resolvedMeta.title}” offline (${pageCount} pages).`);
            } catch (err) {
              if (err instanceof DriveAuthError) {
                clearDriveAccessToken();
                setDriveConnected(false);
                setDriveNotice(err.message);
              }
              showToast(
                err instanceof Error ? err.message : 'Could not download PDF from Google Drive.'
              );
            } finally {
              setTransferStatus(null);
              setTransferProgress(null);
            }
          }
        }
      }

      if (resolvedMeta === meta) {
        resolvedMeta = { ...meta, lastOpenedAt: Date.now() };
        await saveDocument(resolvedMeta);
        setDocuments((prev) =>
          prev
            .map((d) => (d.id === docId ? resolvedMeta : d))
            .sort((a, b) => (b.lastOpenedAt || 0) - (a.lastOpenedAt || 0))
        );
      }

      setActiveBlob(blob);
      setActiveDocId(docId);
      setJumpTarget(page ? { page, annotationId } : null);
    },
    [
      documents,
      isOnline,
      syncConfig.pausePdfOnCellular,
      connectionType,
      saveData,
      refreshStorage,
      showToast,
    ]
  );

  // Import local PDFs of any size (single files or an entire folder, streamed sequentially into IndexedDB)
  const handleImportFiles = useCallback(
    async (fileList: File[], options?: { isFolder?: boolean }) => {
      const { pdfs, skippedCount, folderName } = filterAndSortPdfFiles(fileList);
      if (pdfs.length === 0) {
        if (options?.isFolder || folderName) {
          showToast(
            folderName
              ? `No PDF files found inside “${folderName}”.`
              : 'No PDF files found in the selected folder.'
          );
        } else {
          showToast('Select one or more PDF files.');
        }
        return;
      }

      const showProgress = pdfs.length > 1 || Boolean(options?.isFolder);
      let imported = 0;
      let updated = 0;
      let failed = 0;

      try {
        for (let i = 0; i < pdfs.length; i++) {
          const file = pdfs[i];
          if (showProgress) {
            setImportProgress({
              current: i + 1,
              total: pdfs.length,
              currentFileName: file.name,
              folderName,
            });
          }
          try {
            const sha = await hashFileQuick(file);
            const docId = `doc_${sha}`;
            const pageCount = await getQuickPageCount(file);
            const now = Date.now();
            const existing = docsRef.current.find((d) => d.id === docId);
            const meta: PdfDocumentMeta = existing
              ? {
                  ...existing,
                  fileName: file.name,
                  sizeBytes: file.size,
                  pageCount,
                  hasLocalFile: true,
                  sha256: sha,
                  updatedAt: now,
                }
              : {
                  id: docId,
                  title:
                    file.name.replace(/\.pdf$/i, '').replace(/[-_]+/g, ' ').trim() || file.name,
                  fileName: file.name,
                  sizeBytes: file.size,
                  pageCount,
                  lastPage: 1,
                  lastOpenedAt: now,
                  createdAt: now,
                  updatedAt: now,
                  sha256: sha,
                  hasLocalFile: true,
                  indexedPages: 0,
                };
            await saveDocument(meta, file);
            setDocuments((prev) => {
              const others = prev.filter((d) => d.id !== meta.id);
              return [meta, ...others];
            });
            if (existing) {
              updated++;
            } else {
              imported++;
            }
          } catch {
            failed++;
          }
        }
      } finally {
        setImportProgress(null);
      }

      refreshStorage();

      if (pdfs.length === 1 && !options?.isFolder && failed === 0 && skippedCount === 0) {
        const single = pdfs[0];
        const title =
          single.name.replace(/\.pdf$/i, '').replace(/[-_]+/g, ' ').trim() || single.name;
        showToast(updated > 0 ? `Refreshed “${title}” offline.` : `Saved “${title}” offline.`);
        return;
      }

      showToast(
        formatBatchImportSummary({
          imported,
          updated,
          failed,
          skipped: skippedCount,
          folderName: options?.isFolder ? folderName : null,
        })
      );
    },
    [showToast, refreshStorage]
  );

  // Save/update annotation & enqueue lightweight note sync
  const handleSaveAnnotation = useCallback(
    async (ann: AnnotationRecord) => {
      await saveAnnotation(ann, true);
      setAnnotations((prev) => {
        const idx = prev.findIndex((a) => a.id === ann.id);
        if (idx === -1) return [...prev, ann];
        const next = [...prev];
        next[idx] = ann;
        return next;
      });
      setPendingQueueIds((prev) => (prev.includes(ann.docId) ? prev : [...prev, ann.docId]));
    },
    []
  );

  const handleDeleteAnnotation = useCallback(
    async (id: string) => {
      const target = annotations.find((a) => a.id === id);
      if (!target) return;
      const tombstone: AnnotationRecord = {
        ...target,
        deleted: true,
        updatedAt: Date.now(),
      };
      setLastDeleted(target);
      await saveAnnotation(tombstone, true);
      setAnnotations((prev) => prev.filter((a) => a.id !== id));
      setPendingQueueIds((prev) => (prev.includes(target.docId) ? prev : [...prev, target.docId]));
      showToast('Removed annotation.');
    },
    [annotations, showToast]
  );

  const handleUndoDelete = useCallback(async () => {
    if (!lastDeleted) return;
    const restored: AnnotationRecord = { ...lastDeleted, deleted: false, updatedAt: Date.now() };
    await saveAnnotation(restored, true);
    setAnnotations((prev) => [...prev, restored]);
    setLastDeleted(null);
    showToast('Restored annotation.');
  }, [lastDeleted, showToast]);

  const handlePageChange = useCallback(
    async (page: number) => {
      if (!activeDocId) return;
      const doc = documents.find((d) => d.id === activeDocId);
      if (!doc) return;
      const reachedEnd = doc.pageCount > 0 && page >= doc.pageCount;
      const needsCompleted = reachedEnd && !doc.completedAt;
      if (doc.lastPage === page && !needsCompleted) return;
      const updated: PdfDocumentMeta = {
        ...doc,
        lastPage: page,
        ...(needsCompleted ? { completedAt: Date.now() } : {}),
        updatedAt: Date.now(),
      };
      setDocuments((prev) => prev.map((d) => (d.id === activeDocId ? updated : d)));
      await saveDocument(updated);
    },
    [activeDocId, documents]
  );

  const handleToggleCompleted = useCallback(
    async (docId: string) => {
      const doc = documents.find((d) => d.id === docId);
      if (!doc) return;
      const currentlyCompleted = Boolean(doc.completedAt) || (doc.pageCount > 0 && doc.lastPage >= doc.pageCount);
      const updated: PdfDocumentMeta = {
        ...doc,
        completedAt: currentlyCompleted ? undefined : Date.now(),
        lastPage: currentlyCompleted && doc.lastPage >= doc.pageCount && doc.pageCount > 1 ? doc.pageCount - 1 : doc.lastPage,
        updatedAt: Date.now(),
      };
      setDocuments((prev) => prev.map((d) => (d.id === docId ? updated : d)));
      await saveDocument(updated);
      showToast(currentlyCompleted ? `Marked “${doc.title}” as in progress.` : `Marked “${doc.title}” completed.`);
    },
    [documents, showToast]
  );

  const handleToggleBookmark = useCallback(
    async (docId: string, page: number) => {
      const doc = documents.find((d) => d.id === docId);
      if (!doc) return;
      const { bookmarks, added } = togglePageBookmark(doc.bookmarks, page);
      const updated: PdfDocumentMeta = { ...doc, bookmarks, updatedAt: Date.now() };
      setDocuments((prev) => prev.map((d) => (d.id === docId ? updated : d)));
      await saveDocument(updated);
      showToast(added ? `Bookmarked page ${page}.` : `Removed bookmark on page ${page}.`);
    },
    [documents, showToast]
  );

  const handleUpdateBookmarkLabel = useCallback(
    async (docId: string, page: number, label: string) => {
      const doc = documents.find((d) => d.id === docId);
      if (!doc) return;
      const bookmarks = updateBookmarkLabel(doc.bookmarks, page, label);
      const updated: PdfDocumentMeta = { ...doc, bookmarks, updatedAt: Date.now() };
      setDocuments((prev) => prev.map((d) => (d.id === docId ? updated : d)));
      await saveDocument(updated);
    },
    [documents]
  );

  const handleRemoveBookmark = useCallback(
    async (docId: string, page: number) => {
      const doc = documents.find((d) => d.id === docId);
      if (!doc) return;
      const bookmarks = removePageBookmark(doc.bookmarks, page);
      const updated: PdfDocumentMeta = { ...doc, bookmarks, updatedAt: Date.now() };
      setDocuments((prev) => prev.map((d) => (d.id === docId ? updated : d)));
      await saveDocument(updated);
      showToast(`Removed bookmark on page ${page}.`);
    },
    [documents, showToast]
  );

  const handleAskTutorWithText = useCallback((label: string, text: string) => {
    setTutorContext({ label, text });
    setActiveDocId(null);
    setActiveBlob(null);
    setJumpTarget(null);
    setActiveView('tutor');
  }, []);

  // Track real active reading time while a document is open and tab is visible
  const docsRef = useRef(documents);
  docsRef.current = documents;
  useEffect(() => {
    if (!activeDocId) return;
    let sessionStart = document.visibilityState === 'visible' ? Date.now() : 0;

    const flushElapsed = () => {
      if (!sessionStart) return;
      const now = Date.now();
      const delta = now - sessionStart;
      sessionStart = document.visibilityState === 'visible' ? now : 0;
      if (delta < 1000) return;

      const current = docsRef.current.find((d) => d.id === activeDocId);
      if (!current) return;
      const updated: PdfDocumentMeta = {
        ...current,
        readingTimeMs: (current.readingTimeMs || 0) + delta,
        updatedAt: now,
      };
      setDocuments((prev) => prev.map((d) => (d.id === activeDocId ? updated : d)));
      saveDocument(updated);
    };

    const interval = window.setInterval(flushElapsed, 15000);
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        flushElapsed();
      } else {
        sessionStart = Date.now();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', flushElapsed);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', flushElapsed);
      flushElapsed();
    };
  }, [activeDocId]);

  const handlePageTextsBatch = useCallback(
    async (docId: string, entries: PageTextEntry[], lastPage: number) => {
      await savePageTextsBatch(entries);
      setPageTexts((prev) => {
        const keySet = new Set(entries.map((e) => `${e.docId}::${e.page}`));
        const kept = prev.filter((p) => !keySet.has(`${p.docId}::${p.page}`));
        return [...kept, ...entries];
      });
      setDocuments((prev) => {
        const next = prev.map((d) =>
          d.id === docId && lastPage > d.indexedPages ? { ...d, indexedPages: lastPage } : d
        );
        const updated = next.find((d) => d.id === docId);
        if (updated) saveDocument(updated);
        return next;
      });
    },
    []
  );

  const handleJumpToSearchResult = useCallback(
    (result: SearchResult) => {
      if (activeDocId === result.docId) {
        setJumpTarget({ page: result.page, annotationId: result.annotationId || null });
      } else {
        openDocument(result.docId, result.page, result.annotationId || null);
      }
    },
    [activeDocId, openDocument]
  );

  const handleSaveConfig = useCallback((nextConfig: SyncConfig) => {
    setSyncConfig(nextConfig);
    persistSyncConfig(nextConfig);
  }, []);

  const handleDriveAuthFailure = useCallback((message?: string) => {
    clearDriveAccessToken();
    setDriveConnected(false);
    setDriveNotice(message || 'Your Google Drive session expired. Please sign in again.');
  }, []);

  // Lightweight JSON-only sync for ALL notes, highlights & bookmarks in Google Drive `FolioSync PDFs/notes/`
  const handleSyncNotesAll = useCallback(async (): Promise<string> => {
    if (!isOnline) throw new Error('You are currently offline. Notes stay queued until reconnected.');
    const accessToken = getDriveAccessToken();
    if (!accessToken) {
      handleDriveAuthFailure('Sign in with Google Drive to sync your notes folder.');
      throw new Error('Sign in with Google Drive first.');
    }

    try {
      const pdfFolderId = await findOrCreateFolioSyncFolder(accessToken, syncConfig.driveFolderId);
      const notesFolderId = await findOrCreateNotesFolder(
        accessToken,
        pdfFolderId,
        syncConfig.driveNotesFolderId
      );

      const allWithDeleted = await listAllAnnotations(true);
      let syncedDocs = 0;
      let pushedDocs = 0;

      for (const doc of documents) {
        const localDocAnns = allWithDeleted.filter((a) => a.docId === doc.id);
        const res = await syncDocNotesOnDrive({
          token: accessToken,
          notesFolderId,
          doc,
          localAnnotations: localDocAnns,
        });
        await replaceDocAnnotations(doc.id, res.mergedAnnotations);
        await clearSyncQueueItem(doc.id);
        const updatedDoc: PdfDocumentMeta = {
          ...doc,
          bookmarks: res.mergedBookmarks,
          driveNotesFileId: res.fileId,
          notesSyncedAt: res.syncedAt,
        };
        await saveDocument(updatedDoc);
        syncedDocs++;
        if (res.pushed) pushedDocs++;
      }

      const [freshDocs, freshAnns, freshQueue, noteFiles] = await Promise.all([
        listDocuments(),
        listAllAnnotations(false),
        getSyncQueue(),
        listDriveNoteFiles(accessToken, notesFolderId),
      ]);
      const notesSizeBytes = noteFiles.reduce((sum, f) => sum + Math.max(0, f.sizeBytes || 0), 0);
      const now = Date.now();
      setDriveNoteFiles(noteFiles);
      setSyncConfig((prev) => {
        const nextCfg: SyncConfig = {
          ...prev,
          driveFolderId: pdfFolderId,
          driveNotesFolderId: notesFolderId,
          driveNotesSizeBytes: notesSizeBytes,
          lastSyncedAt: now,
          lastSyncedNoteFiles: noteFiles.length,
          lastSyncedPushedFiles: pushedDocs,
        };
        persistSyncConfig(nextCfg);
        return nextCfg;
      });
      setDocuments(freshDocs);
      setAnnotations(freshAnns);
      setPendingQueueIds(freshQueue.map((q) => q.docId));
      const msg = `Synced notes for ${syncedDocs} book${syncedDocs === 1 ? '' : 's'} to Google Drive notes/ (${pushedDocs} updated).`;
      showToast(msg);
      return msg;
    } catch (err) {
      if (err instanceof DriveAuthError) {
        handleDriveAuthFailure(err.message);
      }
      throw err;
    }
  }, [isOnline, syncConfig.driveFolderId, syncConfig.driveNotesFolderId, documents, handleDriveAuthFailure, showToast]);

  const refreshDriveLibrary = useCallback(
    async (explicitToken?: string) => {
      const accessToken = explicitToken || getDriveAccessToken();
      if (!accessToken) {
        handleDriveAuthFailure();
        return;
      }
      setDriveLoading(true);
      setDriveNotice(null);
      try {
        const [quota, pdfFolderId] = await Promise.all([
          fetchDriveQuota(accessToken),
          findOrCreateFolioSyncFolder(accessToken, syncConfig.driveFolderId),
        ]);
        const notesFolderId = await findOrCreateNotesFolder(
          accessToken,
          pdfFolderId,
          syncConfig.driveNotesFolderId
        );
        const [files, noteFiles] = await Promise.all([
          listDrivePdfs(accessToken, pdfFolderId),
          listDriveNoteFiles(accessToken, notesFolderId),
        ]);
        const pdfSizeBytes = files.reduce((sum, f) => sum + Math.max(0, f.sizeBytes || 0), 0);
        const notesSizeBytes = noteFiles.reduce((sum, f) => sum + Math.max(0, f.sizeBytes || 0), 0);

        // Automatically add/link every PDF found in Google Drive FolioSync PDFs/ to the Library
        const merged = mergeDrivePdfsIntoLibrary(docsRef.current, files);
        const toPersist = [...merged.addedDocs, ...merged.linkedDocs];
        if (toPersist.length > 0) {
          for (const entry of toPersist) {
            await saveDocument(entry);
          }
          setDocuments(merged.documents);
          if (merged.addedDocs.length > 0) {
            showToast(
              `Found ${merged.addedDocs.length} new PDF${merged.addedDocs.length === 1 ? '' : 's'} in Google Drive FolioSync PDFs/.`
            );
          }
        }

        setDriveQuota(quota);
        setDriveFiles(files);
        setDriveNoteFiles(noteFiles);
        setSyncConfig((prev) => {
          const nextCfg: SyncConfig = {
            ...prev,
            driveFolderId: pdfFolderId,
            driveNotesFolderId: notesFolderId,
            drivePdfSizeBytes: pdfSizeBytes,
            driveNotesSizeBytes: notesSizeBytes,
            lastSyncedPdfFiles: files.length,
            lastSyncedNoteFiles: noteFiles.length,
          };
          persistSyncConfig(nextCfg);
          return nextCfg;
        });
      } catch (err) {
        if (err instanceof DriveAuthError) {
          handleDriveAuthFailure(err.message);
        } else {
          setDriveNotice(err instanceof Error ? err.message : 'Could not load Google Drive files.');
        }
      } finally {
        setDriveLoading(false);
      }
    },
    [syncConfig.driveFolderId, syncConfig.driveNotesFolderId, handleDriveAuthFailure, showToast]
  );

  const handleDriveSignIn = useCallback(async () => {
    setDriveSigningIn(true);
    setDriveNotice(null);
    try {
      const res = await signInGoogleDrive();
      setDriveUserEmail(res.user.email || res.user.displayName || null);
      setDriveConnected(true);
      await refreshDriveLibrary(res.accessToken);
      showToast('Connected to Google Drive.');
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/unauthorized-domain') {
        setDriveNotice(
          'This domain is not yet authorized for Google sign-in. Add it under Firebase Console → Authentication → Authorized domains.'
        );
      } else if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setDriveNotice('Sign-in was cancelled.');
      } else {
        setDriveNotice(
          err instanceof Error
            ? err.message
            : 'Sign-in was cancelled or blocked. Please allow pop-ups and try again.'
        );
      }
    } finally {
      setDriveSigningIn(false);
    }
  }, [refreshDriveLibrary, showToast]);

  const handleDriveSignOut = useCallback(async () => {
    await signOutGoogleDrive();
    setDriveUserEmail(null);
    setDriveConnected(false);
    setDriveQuota(null);
    setDriveFiles(null);
    setDriveNoteFiles(null);
    setDriveNotice(null);
    showToast('Disconnected Google Drive.');
  }, [showToast]);

  const executeDriveUpload = useCallback(
    async (doc: PdfDocumentMeta, overrideCellular: boolean) => {
      const accessToken = getDriveAccessToken();
      if (!accessToken) {
        handleDriveAuthFailure();
        return;
      }
      const guard = shouldBlockHeavyTransfer({
        isOnline,
        pausePdfOnCellular: syncConfig.pausePdfOnCellular,
        connectionType,
        saveData,
        userOverride: overrideCellular,
      });
      if (guard.blocked) {
        showToast(guard.reason || 'Transfer paused.');
        return;
      }
      const blob = await getDocumentBlob(doc.id);
      if (!blob) {
        showToast('Local PDF file missing.');
        return;
      }
      try {
        setTransferStatus(`Uploading ${doc.title} to Google Drive…`);
        setTransferProgress(2);
        const res = await uploadPdfToDrive({
          token: accessToken,
          doc,
          blob,
          folderId: syncConfig.driveFolderId,
          existingFileId: doc.driveFileId,
          onProgress: (pct, msg) => {
            setTransferProgress(pct);
            setTransferStatus(msg);
          },
        });
        const updated: PdfDocumentMeta = {
          ...doc,
          driveFileId: res.fileId,
          driveModifiedAt: res.modifiedTime,
          updatedAt: Date.now(),
        };
        await saveDocument(updated);
        setDocuments((prev) => prev.map((d) => (d.id === doc.id ? updated : d)));
        if (res.folderId !== syncConfig.driveFolderId) {
          const nextCfg: SyncConfig = { ...syncConfig, driveFolderId: res.folderId };
          setSyncConfig(nextCfg);
          persistSyncConfig(nextCfg);
        }
        await refreshDriveLibrary(accessToken);
        showToast(`Uploaded “${doc.title}” to Google Drive.`);
      } catch (err) {
        if (err instanceof DriveAuthError) {
          handleDriveAuthFailure(err.message);
        } else {
          showToast(err instanceof Error ? err.message : 'Google Drive upload failed.');
        }
      } finally {
        setTransferStatus(null);
        setTransferProgress(null);
      }
    },
    [isOnline, syncConfig, connectionType, saveData, handleDriveAuthFailure, refreshDriveLibrary, showToast]
  );

  const handleDriveUploadPdf = useCallback(
    async (doc: PdfDocumentMeta, overrideCellular: boolean) => {
      if (doc.driveFileId) {
        setConfirmState({
          title: 'Replace file in Google Drive?',
          message: `Update “${doc.title}” in your Google Drive FolioSync PDFs folder with the copy on this device?`,
          confirmLabel: 'Replace file',
          onConfirm: async () => {
            setConfirmState(null);
            await executeDriveUpload(doc, overrideCellular);
          },
        });
        return;
      }
      await executeDriveUpload(doc, overrideCellular);
    },
    [executeDriveUpload]
  );

  const handleDriveDownloadPdf = useCallback(
    async (file: DrivePdfFile, overrideCellular: boolean) => {
      const accessToken = getDriveAccessToken();
      if (!accessToken) {
        handleDriveAuthFailure();
        return;
      }
      const guard = shouldBlockHeavyTransfer({
        isOnline,
        pausePdfOnCellular: syncConfig.pausePdfOnCellular,
        connectionType,
        saveData,
        userOverride: overrideCellular,
      });
      if (guard.blocked) {
        showToast(guard.reason || 'Transfer paused.');
        return;
      }
      try {
        setTransferStatus(`Caching ${file.title} offline…`);
        setTransferProgress(2);
        const blob = await downloadPdfFromDrive({
          token: accessToken,
          fileId: file.id,
          expectedSize: file.sizeBytes,
          title: file.title,
          onProgress: (pct, msg) => {
            setTransferProgress(pct);
            setTransferStatus(msg);
          },
        });
        const pageCount = await getQuickPageCount(blob);
        const now = Date.now();
        const existing = documents.find(
          (d) =>
            d.driveFileId === file.id ||
            (file.appDocId && d.id === file.appDocId) ||
            d.fileName === file.name
        );
        const meta: PdfDocumentMeta = existing
          ? {
              ...existing,
              sizeBytes: blob.size,
              pageCount,
              hasLocalFile: true,
              driveFileId: file.id,
              driveModifiedAt: file.modifiedTime,
              updatedAt: now,
            }
          : {
              id: file.appDocId || `drive_${file.id}`,
              title: file.title,
              fileName: file.name,
              sizeBytes: blob.size,
              pageCount,
              lastPage: 1,
              lastOpenedAt: now,
              createdAt: now,
              updatedAt: now,
              hasLocalFile: true,
              driveFileId: file.id,
              driveModifiedAt: file.modifiedTime,
              indexedPages: 0,
            };
        await saveDocument(meta, blob);
        setDocuments((prev) => {
          const rest = prev.filter((d) => d.id !== meta.id);
          return [meta, ...rest];
        });
        if (activeDocId === meta.id) {
          setActiveBlob(blob);
        }
        refreshStorage();
        showToast(`Cached “${meta.title}” offline (${pageCount} pages).`);
      } catch (err) {
        if (err instanceof DriveAuthError) {
          handleDriveAuthFailure(err.message);
        } else {
          showToast(err instanceof Error ? err.message : 'Google Drive download failed.');
        }
      } finally {
        setTransferStatus(null);
        setTransferProgress(null);
      }
    },
    [isOnline, syncConfig, connectionType, saveData, documents, activeDocId, handleDriveAuthFailure, refreshStorage, showToast]
  );

  const handleDriveDeletePdf = useCallback(
    (file: DrivePdfFile) => {
      setConfirmState({
        title: 'Delete from Google Drive?',
        message: `Permanently delete “${file.title}” from your Google Drive? Your local copy and notes on this device will stay intact.`,
        confirmLabel: 'Delete from Drive',
        onConfirm: async () => {
          setConfirmState(null);
          const accessToken = getDriveAccessToken();
          if (!accessToken) {
            handleDriveAuthFailure();
            return;
          }
          try {
            await deleteDrivePdf(accessToken, file.id);
            setDriveFiles((prev) => (prev ? prev.filter((f) => f.id !== file.id) : prev));
            const linked = documents.find((d) => d.driveFileId === file.id);
            if (linked) {
              const updated: PdfDocumentMeta = {
                ...linked,
                driveFileId: undefined,
                driveModifiedAt: undefined,
                updatedAt: Date.now(),
              };
              await saveDocument(updated);
              setDocuments((prev) => prev.map((d) => (d.id === linked.id ? updated : d)));
            }
            showToast(`Deleted “${file.title}” from Google Drive.`);
          } catch (err) {
            if (err instanceof DriveAuthError) {
              handleDriveAuthFailure(err.message);
            } else {
              showToast(err instanceof Error ? err.message : 'Could not delete file from Google Drive.');
            }
          }
        },
      });
    },
    [documents, handleDriveAuthFailure, showToast]
  );

  const openPrintForDoc = useCallback(async (doc: PdfDocumentMeta) => {
    const blob = doc.id === activeDocId && activeBlob ? activeBlob : (await getDocumentBlob(doc.id)) || null;
    setPrintDoc(doc);
    setPrintBlob(blob);
  }, [activeDocId, activeBlob]);

  const confirmRemoveLocal = (doc: PdfDocumentMeta) => {
    setConfirmState({
      title: 'Free device storage?',
      message: `Remove the local PDF file for “${doc.title}” from this device? Your annotations and notes stay saved and synced.`,
      confirmLabel: 'Remove PDF file',
      onConfirm: async () => {
        await removeLocalPdfFile(doc.id);
        setDocuments((prev) => prev.map((d) => (d.id === doc.id ? { ...d, hasLocalFile: false } : d)));
        if (activeDocId === doc.id) setActiveBlob(null);
        refreshStorage();
        setConfirmState(null);
        showToast('Freed local PDF storage.');
      },
    });
  };

  const confirmDeleteDoc = (doc: PdfDocumentMeta) => {
    setConfirmState({
      title: 'Delete document?',
      message: `Delete “${doc.title}” and all its local notes and highlights from this device?`,
      confirmLabel: 'Delete',
      onConfirm: async () => {
        await deleteDocumentCompletely(doc.id);
        setDocuments((prev) => prev.filter((d) => d.id !== doc.id));
        setAnnotations((prev) => prev.filter((a) => a.docId !== doc.id));
        setPageTexts((prev) => prev.filter((p) => p.docId !== doc.id));
        setPendingQueueIds((prev) => prev.filter((id) => id !== doc.id));
        if (activeDocId === doc.id) {
          setActiveDocId(null);
          setActiveBlob(null);
        }
        refreshStorage();
        setConfirmState(null);
        showToast('Deleted document.');
      },
    });
  };

  const activeDoc = activeDocId ? documents.find((d) => d.id === activeDocId) || null : null;

  if (!booted) {
    return (
      <div className="h-full flex items-center justify-center bg-[#F8F7F4] dark:bg-[#141413] text-sm text-[#62605A] dark:text-[#9A968C]">
        Loading offline library…
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col bg-[#F8F7F4] dark:bg-[#141413] text-[#1C1B18] dark:text-[#ECEAE4]">
      {/* Top Bar Contract (Library view) */}
      {!activeDoc && (
        <header className="no-print shrink-0 h-16 px-3.5 sm:px-8 border-b border-[#E5E3DC] dark:border-[#2E2C28] bg-[#F8F7F4]/95 dark:bg-[#141413]/95 backdrop-blur-md flex items-center justify-between gap-2 sm:gap-8">
          {/* Zone 1: Single text wordmark */}
          <a
            href="#library"
            onClick={(e) => {
              e.preventDefault();
              setActiveDocId(null);
              setActiveView('library');
            }}
            className="font-display text-lg sm:text-xl font-semibold tracking-tight text-[#1C1B18] dark:text-[#ECEAE4] whitespace-nowrap shrink-0"
          >
            FolioSync
          </a>

          {/* Zone 2: Clean single-line text nav links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#62605A] dark:text-[#9A968C]">
            <button
              type="button"
              onClick={() => {
                setActiveDocId(null);
                setActiveView('library');
              }}
              className={`hover:text-[#1C1B18] dark:hover:text-[#ECEAE4] transition-colors whitespace-nowrap shrink-0 ${
                activeView === 'library' ? 'text-[#1C1B18] dark:text-[#ECEAE4] underline underline-offset-8 decoration-[#1B5E63] dark:decoration-[#5EB5BC]' : ''
              }`}
            >
              Library
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveDocId(null);
                setActiveView('stats');
              }}
              className={`hover:text-[#1C1B18] dark:hover:text-[#ECEAE4] transition-colors whitespace-nowrap shrink-0 ${
                activeView === 'stats' ? 'text-[#1C1B18] dark:text-[#ECEAE4] underline underline-offset-8 decoration-[#1B5E63] dark:decoration-[#5EB5BC]' : ''
              }`}
            >
              Stats
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveDocId(null);
                setActiveView('tutor');
              }}
              className={`hover:text-[#1C1B18] dark:hover:text-[#ECEAE4] transition-colors whitespace-nowrap shrink-0 ${
                activeView === 'tutor' ? 'text-[#1C1B18] dark:text-[#ECEAE4] underline underline-offset-8 decoration-[#1B5E63] dark:decoration-[#5EB5BC]' : ''
              }`}
            >
              AI Tutor
            </button>
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="hover:text-[#1C1B18] dark:hover:text-[#ECEAE4] transition-colors whitespace-nowrap shrink-0"
            >
              Search
            </button>
            <button
              type="button"
              onClick={() => setSyncOpen(true)}
              className="hover:text-[#1C1B18] dark:hover:text-[#ECEAE4] transition-colors whitespace-nowrap shrink-0"
            >
              Drive Sync
            </button>
            <button
              type="button"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="inline-flex items-center gap-1.5 hover:text-[#1C1B18] dark:hover:text-[#ECEAE4] transition-colors whitespace-nowrap shrink-0"
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              {theme === 'dark' ? 'Light' : 'Dark'}
            </button>
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setActiveView((v) => (v === 'tutor' ? 'library' : 'tutor'))}
              className={`md:hidden text-xs font-medium px-2 py-2 whitespace-nowrap shrink-0 ${
                activeView === 'tutor'
                  ? 'text-[#1B5E63] dark:text-[#5EB5BC]'
                  : 'text-[#62605A] dark:text-[#9A968C] hover:text-[#1C1B18] dark:hover:text-[#ECEAE4]'
              }`}
            >
              Tutor
            </button>
            <button
              type="button"
              onClick={() => setActiveView((v) => (v === 'stats' ? 'library' : 'stats'))}
              className="md:hidden text-xs font-medium text-[#62605A] dark:text-[#9A968C] hover:text-[#1C1B18] dark:hover:text-[#ECEAE4] px-2 py-2 whitespace-nowrap shrink-0"
            >
              {activeView === 'stats' ? 'Library' : 'Stats'}
            </button>
            <button
              type="button"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="md:hidden p-1.5 rounded-lg text-[#62605A] dark:text-[#9A968C] hover:text-[#1C1B18] dark:hover:text-[#ECEAE4]"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => setSyncOpen(true)}
              className="rounded-lg bg-[#1C1B18] dark:bg-[#ECEAE4] text-white dark:text-[#141413] px-3 sm:px-4 py-2 text-xs font-medium hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 min-h-[38px] sm:min-h-[40px]"
            >
              <span className="sm:hidden">{driveConnected ? 'Sync' : 'Drive'}</span>
              <span className="hidden sm:inline">{driveConnected ? 'Sync Drive' : 'Connect Drive'}</span>
            </button>
          </div>
        </header>
      )}

      {/* Main Content */}
      {activeDoc ? (
        <ReaderView
          doc={activeDoc}
          blob={activeBlob}
          annotations={annotations}
          initialPage={jumpTarget?.page}
          initialAnnotationId={jumpTarget?.annotationId}
          onBack={() => {
            setActiveDocId(null);
            setActiveBlob(null);
            setJumpTarget(null);
          }}
          onPageChange={handlePageChange}
          onSaveAnnotation={handleSaveAnnotation}
          onDeleteAnnotation={handleDeleteAnnotation}
          onUndoLastDelete={handleUndoDelete}
          canUndo={Boolean(lastDeleted)}
          onPageTextsBatch={handlePageTextsBatch}
          onOpenSearch={() => setSearchOpen(true)}
          onOpenPrint={() => openPrintForDoc(activeDoc)}
          onDownloadRemotePdf={() => setSyncOpen(true)}
          onToggleBookmark={handleToggleBookmark}
          onUpdateBookmarkLabel={handleUpdateBookmarkLabel}
          onRemoveBookmark={handleRemoveBookmark}
          onAskTutorWithText={handleAskTutorWithText}
        />
      ) : activeView === 'tutor' ? (
        <TutorView
          initialContext={tutorContext}
          onClearContext={() => setTutorContext(null)}
          onBackToLibrary={() => setActiveView('library')}
          onNotify={showToast}
        />
      ) : activeView === 'stats' ? (
        <StatsView
          documents={documents}
          annotations={annotations}
          onBackToLibrary={() => setActiveView('library')}
          onOpenDoc={(id) => openDocument(id)}
          onToggleCompleted={handleToggleCompleted}
        />
      ) : (
        <LibraryView
          documents={documents}
          annotations={annotations}
          storageUsage={storageInfo.usage}
          storageQuota={storageInfo.quota}
          pendingSyncCount={pendingQueueIds.length}
          isOnline={isOnline}
          isCellular={connectionType === 'cellular' || saveData}
          isDriveConnected={driveConnected}
          driveLoading={driveLoading}
          importProgress={importProgress}
          transferStatus={transferStatus}
          transferProgress={transferProgress}
          onOpenDoc={(id) => openDocument(id)}
          onImportFiles={handleImportFiles}
          onRefreshDrive={() => refreshDriveLibrary()}
          onDeleteDoc={confirmDeleteDoc}
          onRemoveLocalFile={confirmRemoveLocal}
          onOpenSearch={() => setSearchOpen(true)}
          onOpenSync={() => setSyncOpen(true)}
          onPrintDoc={openPrintForDoc}
        />
      )}

      {/* Modals */}
      <SearchModal
        open={searchOpen}
        documents={documents}
        annotations={annotations}
        pageTexts={pageTexts}
        activeDocId={activeDocId}
        onClose={() => setSearchOpen(false)}
        onJumpToResult={handleJumpToSearchResult}
      />

      <PrintExportModal
        open={Boolean(printDoc)}
        doc={printDoc}
        blob={printBlob}
        annotations={annotations}
        onClose={() => {
          setPrintDoc(null);
          setPrintBlob(null);
        }}
      />

      <SyncSettingsModal
        open={syncOpen}
        config={syncConfig}
        documents={documents}
        pendingCount={pendingQueueIds.length}
        isOnline={isOnline}
        connectionType={connectionType}
        saveData={saveData}
        onClose={() => setSyncOpen(false)}
        onSaveConfig={handleSaveConfig}
        onSyncNotesAll={handleSyncNotesAll}
        transferStatus={transferStatus}
        transferProgress={transferProgress}
        driveUserEmail={driveUserEmail}
        driveConnected={driveConnected}
        driveSigningIn={driveSigningIn}
        driveNotice={driveNotice}
        driveQuota={driveQuota}
        driveFiles={driveFiles}
        driveNoteFiles={driveNoteFiles}
        driveLoading={driveLoading}
        onDriveSignIn={handleDriveSignIn}
        onDriveSignOut={handleDriveSignOut}
        onDriveRefresh={() => refreshDriveLibrary()}
        onDriveUploadPdf={handleDriveUploadPdf}
        onDriveDownloadPdf={handleDriveDownloadPdf}
        onDriveDeletePdf={handleDriveDeletePdf}
      />

      {/* Confirm Dialog (no window.confirm) */}
      {confirmState && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          onClick={() => setConfirmState(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-sm rounded-2xl border border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] p-6 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <h2 className="font-display text-lg font-semibold text-[#1C1B18] dark:text-[#ECEAE4]">
                {confirmState.title}
              </h2>
              <button
                type="button"
                onClick={() => setConfirmState(null)}
                aria-label="Cancel dialog"
                className="p-1 text-[#62605A] dark:text-[#9A968C]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm text-[#62605A] dark:text-[#9A968C] leading-relaxed">
              {confirmState.message}
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmState(null)}
                className="rounded-lg border border-[#E5E3DC] dark:border-[#2E2C28] px-3.5 py-2 text-xs font-medium text-[#1C1B18] dark:text-[#ECEAE4]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmState.onConfirm}
                className="rounded-lg bg-[#B9382C] hover:bg-[#992C22] text-white px-3.5 py-2 text-xs font-medium"
              >
                {confirmState.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quiet Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="no-print fixed bottom-18 sm:bottom-5 left-1/2 -translate-x-1/2 z-50 rounded-lg bg-[#1C1B18] dark:bg-[#ECEAE4] text-white dark:text-[#141413] px-4 py-2 text-xs font-medium shadow-md max-w-[92vw] text-center"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
