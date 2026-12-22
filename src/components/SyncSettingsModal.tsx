import { useEffect, useState } from 'react';
import {
  Check,
  CloudDownload,
  CloudUpload,
  Copy,
  FolderOpen,
  HardDrive,
  Loader2,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import type {
  DriveNoteFile,
  DrivePdfFile,
  DriveQuotaInfo,
  PdfDocumentMeta,
  SyncConfig,
} from '../types';
import { buildGitHubPagesWorkflow, formatBytes, formatRelativeTime } from '../utils/format';
import {
  DRIVE_FOLDER_NAME,
  DRIVE_NOTES_FOLDER_NAME,
  computeDriveSyncSummary,
  computeQuotaPercent,
} from '../utils/googleDriveUtils';
import { shouldBlockHeavyTransfer } from '../utils/syncMerge';
import { GoogleSignInButton } from './GoogleSignInButton';

interface SyncSettingsModalProps {
  open: boolean;
  config: SyncConfig;
  documents: PdfDocumentMeta[];
  pendingCount: number;
  isOnline: boolean;
  connectionType?: string;
  saveData: boolean;
  onClose: () => void;
  onSaveConfig: (nextConfig: SyncConfig) => void;
  onSyncNotesAll: () => Promise<string>;
  transferStatus: string | null;
  transferProgress: number | null;
  // Google Drive props
  driveUserEmail: string | null;
  driveConnected: boolean;
  driveSigningIn: boolean;
  driveNotice: string | null;
  driveQuota: DriveQuotaInfo | null;
  driveFiles: DrivePdfFile[] | null;
  driveNoteFiles: DriveNoteFile[] | null;
  driveLoading: boolean;
  onDriveSignIn: () => Promise<void>;
  onDriveSignOut: () => Promise<void>;
  onDriveRefresh: () => Promise<void>;
  onDriveUploadPdf: (doc: PdfDocumentMeta, overrideCellular: boolean) => Promise<void>;
  onDriveDownloadPdf: (file: DrivePdfFile, overrideCellular: boolean) => Promise<void>;
  onDriveDeletePdf: (file: DrivePdfFile) => void;
}

export function SyncSettingsModal({
  open,
  config,
  documents,
  pendingCount,
  isOnline,
  connectionType,
  saveData,
  onClose,
  onSaveConfig,
  onSyncNotesAll,
  transferStatus,
  transferProgress,
  driveUserEmail,
  driveConnected,
  driveSigningIn,
  driveNotice,
  driveQuota,
  driveFiles,
  driveNoteFiles,
  driveLoading,
  onDriveSignIn,
  onDriveSignOut,
  onDriveRefresh,
  onDriveUploadPdf,
  onDriveDownloadPdf,
  onDriveDeletePdf,
}: SyncSettingsModalProps) {
  const [tab, setTab] = useState<'sync' | 'library' | 'pages'>('sync');
  const [draftConfig, setDraftConfig] = useState<SyncConfig>(config);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copiedWorkflow, setCopiedWorkflow] = useState(false);

  useEffect(() => {
    if (open) {
      setDraftConfig(config);
      setErrorMsg(null);
      setStatusMsg(null);
    }
  }, [open, config]);

  if (!open) return null;

  const heavyGuard = shouldBlockHeavyTransfer({
    isOnline,
    pausePdfOnCellular: draftConfig.pausePdfOnCellular,
    connectionType,
    saveData,
  });

  const driveSummary = computeDriveSyncSummary({
    config: draftConfig,
    documents,
    driveFiles,
    driveNoteFiles,
  });

  const quotaPct = driveQuota ? computeQuotaPercent(driveQuota) : 0;

  const handleSyncNow = async () => {
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      onSaveConfig(draftConfig);
      const summary = await onSyncNotesAll();
      setStatusMsg(summary);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Note sync failed.');
    } finally {
      setBusy(false);
    }
  };

  const workflowYaml = buildGitHubPagesWorkflow(draftConfig.pagesRepo);

  const handleCopyWorkflow = async () => {
    try {
      await navigator.clipboard.writeText(workflowYaml);
      setCopiedWorkflow(true);
      setTimeout(() => setCopiedWorkflow(false), 2000);
    } catch {
      setErrorMsg('Clipboard access unavailable — select and copy manually.');
    }
  };

  const renderConnectPrompt = () => (
    <div className="rounded-xl border border-[#E5E3DC] dark:border-[#2E2C28] bg-[#F8F7F4] dark:bg-[#161513] p-5 space-y-4">
      <div className="flex items-start gap-3">
        <HardDrive className="w-5 h-5 text-[#1B5E63] dark:text-[#5EB5BC] shrink-0 mt-0.5" aria-hidden="true" />
        <div className="space-y-1">
          <h3 className="text-sm font-semibold text-[#1C1B18] dark:text-[#ECEAE4]">
            Connect Google Drive
          </h3>
          <p className="text-xs text-[#62605A] dark:text-[#9A968C] leading-relaxed">
            Books are stored in your private <span className="font-medium">{DRIVE_FOLDER_NAME}/</span> folder, and lightweight notes, highlights, and bookmarks are synced inside <span className="font-medium">{DRIVE_FOLDER_NAME}/{DRIVE_NOTES_FOLDER_NAME}/</span>. Downloaded PDFs cache offline in this browser on both Android and desktop.
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <GoogleSignInButton
          onClick={onDriveSignIn}
          loading={driveSigningIn}
          disabled={!isOnline}
        />
        {!isOnline && (
          <span className="text-xs text-[#9A5B13] dark:text-[#E5B567]">
            Connect to the internet to sign in.
          </span>
        )}
      </div>
      {driveNotice && (
        <p className="text-xs text-[#B9382C] dark:text-[#F08A80]">{driveNotice}</p>
      )}
    </div>
  );

  const renderConnectedCard = () => (
    <div className="rounded-xl border border-[#E5E3DC] dark:border-[#2E2C28] bg-[#F8F7F4] dark:bg-[#161513] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-[#1C1B18] dark:text-[#ECEAE4]">
            Google Drive connected
          </p>
          <p className="text-xs text-[#62605A] dark:text-[#9A968C] truncate">
            {driveQuota?.email || driveUserEmail || 'Signed in'}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={driveLoading || !isOnline}
            onClick={onDriveRefresh}
            className="inline-flex items-center gap-1 rounded-lg border border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] px-2.5 py-1.5 text-xs font-medium text-[#1C1B18] dark:text-[#ECEAE4] hover:border-[#1B5E63] disabled:opacity-40"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${driveLoading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={onDriveSignOut}
            className="inline-flex items-center gap-1 rounded-lg border border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] px-2.5 py-1.5 text-xs font-medium text-[#62605A] dark:text-[#9A968C] hover:text-[#B9382C] dark:hover:text-[#F08A80]"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign out
          </button>
        </div>
      </div>

      {driveQuota && driveQuota.limitBytes > 0 && (
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px] text-[#62605A] dark:text-[#9A968C] tabular-nums">
            <span>
              {formatBytes(driveQuota.usageBytes)} used of {formatBytes(driveQuota.limitBytes)}
            </span>
            <span>{quotaPct}%</span>
          </div>
          <div className="h-1.5 rounded-full bg-[#E5E3DC] dark:bg-[#2E2C28] overflow-hidden">
            <div
              className="h-full bg-[#1B5E63] dark:bg-[#5EB5BC] transition-all"
              style={{ width: `${quotaPct}%` }}
            />
          </div>
        </div>
      )}

      {driveNotice && (
        <p className="text-xs text-[#B9382C] dark:text-[#F08A80]">{driveNotice}</p>
      )}
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="sync-settings-title"
        className="w-full max-w-2xl rounded-2xl border border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] shadow-xl flex flex-col max-h-[88vh] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="shrink-0 p-5 border-b border-[#E5E3DC] dark:border-[#2E2C28] flex items-start justify-between gap-4">
          <div>
            <h2
              id="sync-settings-title"
              className="font-display text-xl font-semibold text-[#1C1B18] dark:text-[#ECEAE4]"
            >
              Google Drive Sync & Offline Setup
            </h2>
            <p className="mt-1 text-xs text-[#62605A] dark:text-[#9A968C]">
              All books live in <span className="font-medium">{DRIVE_FOLDER_NAME}/</span> and all notes sync inside <span className="font-medium">{DRIVE_FOLDER_NAME}/{DRIVE_NOTES_FOLDER_NAME}/</span>.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sync settings"
            className="p-1.5 rounded-lg text-[#62605A] dark:text-[#9A968C] hover:text-[#1C1B18] dark:hover:text-[#ECEAE4]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="shrink-0 px-4 sm:px-5 py-2.5 border-b border-[#E5E3DC] dark:border-[#2E2C28] bg-[#F8F7F4] dark:bg-[#161513] flex items-center gap-1">
          {[
            { id: 'sync' as const, label: 'Drive & Notes Sync', mobileLabel: 'Notes Sync' },
            { id: 'library' as const, label: 'PDF Library', mobileLabel: 'PDF Library' },
            { id: 'pages' as const, label: 'GitHub Pages Hosting', mobileLabel: 'Pages Host' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                setErrorMsg(null);
              }}
              className={`px-2.5 sm:px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
                tab === t.id
                  ? 'bg-white dark:bg-[#1D1C1A] text-[#1C1B18] dark:text-[#ECEAE4] shadow-xs'
                  : 'text-[#62605A] dark:text-[#9A968C] hover:text-[#1C1B18] dark:hover:text-[#ECEAE4]'
              }`}
            >
              <span className="sm:hidden">{t.mobileLabel}</span>
              <span className="hidden sm:inline">{t.label}</span>
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto studio-scroll p-5 space-y-5">
          {/* Drive Storage & Last Sync Summary Card */}
          <section
            aria-label="Google Drive storage and sync summary"
            data-testid="sync-summary-card"
            className="rounded-xl border border-[#E5E3DC] dark:border-[#2E2C28] bg-[#F8F7F4] dark:bg-[#161513] p-4 grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6"
          >
            <div className="space-y-1">
              <div className="text-xs text-[#62605A] dark:text-[#9A968C]">
                Total Google Drive folder size
              </div>
              <div className="font-mono-tabular text-xl font-medium text-[#1C1B18] dark:text-[#ECEAE4]">
                {driveSummary.hasVerifiedSize || driveSummary.totalStoredBytes > 0
                  ? formatBytes(driveSummary.totalStoredBytes)
                  : 'Not connected'}
              </div>
              <div className="text-[11px] text-[#62605A] dark:text-[#9A968C] tabular-nums">
                {driveSummary.hasVerifiedSize ? (
                  <>
                    PDFs: {driveSummary.pdfFolderBytes !== null ? formatBytes(driveSummary.pdfFolderBytes) : '—'}
                    <span aria-hidden="true"> · </span>
                    notes/: {driveSummary.notesFolderBytes !== null ? formatBytes(driveSummary.notesFolderBytes) : '—'}
                  </>
                ) : (
                  <>
                    Cached locally: {formatBytes(driveSummary.localLibraryBytes)}
                  </>
                )}
              </div>
            </div>

            <div className="space-y-1 sm:border-l sm:border-[#E5E3DC] sm:dark:border-[#2E2C28] sm:pl-6">
              <div className="text-xs text-[#62605A] dark:text-[#9A968C]">
                Last synced files
              </div>
              <div className="font-mono-tabular text-xl font-medium text-[#1C1B18] dark:text-[#ECEAE4]">
                {driveSummary.totalSyncedFiles} file{driveSummary.totalSyncedFiles === 1 ? '' : 's'}
              </div>
              <div className="text-[11px] text-[#62605A] dark:text-[#9A968C] tabular-nums">
                {driveSummary.syncedNoteFiles} note{driveSummary.syncedNoteFiles === 1 ? '' : 's'}
                {driveSummary.pushedNoteFiles > 0 ? ` (${driveSummary.pushedNoteFiles} updated)` : ''}
                <span aria-hidden="true"> · </span>
                {driveSummary.syncedPdfFiles} PDF{driveSummary.syncedPdfFiles === 1 ? '' : 's'}
                <span aria-hidden="true"> · </span>
                {formatRelativeTime(draftConfig.lastSyncedAt)}
              </div>
            </div>
          </section>

          {tab === 'sync' && (
            <>
              {!driveConnected ? renderConnectPrompt() : renderConnectedCard()}

              {/* Drive Folder Layout */}
              <div className="rounded-xl border border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] p-4 space-y-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#1C1B18] dark:text-[#ECEAE4]">
                  <FolderOpen className="w-4 h-4 text-[#1B5E63] dark:text-[#5EB5BC]" aria-hidden="true" />
                  Google Drive folder structure
                </div>
                <div className="font-mono text-xs text-[#4A4843] dark:text-[#C7C3BA] leading-relaxed pl-6">
                  <div>{DRIVE_FOLDER_NAME}/ <span className="font-sans text-[11px] text-[#62605A] dark:text-[#9A968C]">— your PDF books</span></div>
                  <div className="pl-4">└── {DRIVE_NOTES_FOLDER_NAME}/ <span className="font-sans text-[11px] text-[#62605A] dark:text-[#9A968C]">— notes, highlights &amp; study goals JSON</span></div>
                </div>
              </div>

              {/* Mobile Data Guardrails */}
              <div className="pt-4 border-t border-[#E5E3DC] dark:border-[#2E2C28] space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#1C1B18] dark:text-[#ECEAE4]">
                  <ShieldCheck className="w-4 h-4 text-[#1B5E63] dark:text-[#5EB5BC]" aria-hidden="true" />
                  Mobile data protection
                </div>
                <label className="flex items-start gap-2.5 text-sm text-[#4A4843] dark:text-[#C7C3BA]">
                  <input
                    type="checkbox"
                    checked={draftConfig.autoSyncNotes !== false}
                    onChange={(e) => {
                      const next = { ...draftConfig, autoSyncNotes: e.target.checked };
                      setDraftConfig(next);
                      onSaveConfig(next);
                    }}
                    className="mt-1 accent-[#1B5E63]"
                  />
                  <span>
                    Auto-sync notes, last page read, and study goals in the background while connected.
                  </span>
                </label>
                <label className="flex items-start gap-2.5 text-sm text-[#4A4843] dark:text-[#C7C3BA]">
                  <input
                    type="checkbox"
                    checked={draftConfig.notesOnlySync}
                    onChange={(e) => {
                      const next = { ...draftConfig, notesOnlySync: e.target.checked };
                      setDraftConfig(next);
                      onSaveConfig(next);
                    }}
                    className="mt-1 accent-[#1B5E63]"
                  />
                  <span>
                    Sync notes and highlights only (recommended). Never uploads or downloads heavy PDF files during notes sync.
                  </span>
                </label>
                <label className="flex items-start gap-2.5 text-sm text-[#4A4843] dark:text-[#C7C3BA]">
                  <input
                    type="checkbox"
                    checked={draftConfig.pausePdfOnCellular}
                    onChange={(e) => {
                      const next = { ...draftConfig, pausePdfOnCellular: e.target.checked };
                      setDraftConfig(next);
                      onSaveConfig(next);
                    }}
                    className="mt-1 accent-[#1B5E63]"
                  />
                  <span>
                    Block large PDF transfers on cellular / Data Saver connections.
                  </span>
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#E5E3DC] dark:border-[#2E2C28]">
                <div className="text-xs text-[#62605A] dark:text-[#9A968C] tabular-nums">
                  {pendingCount} pending change{pendingCount === 1 ? '' : 's'} · Last sync: {formatRelativeTime(config.lastSyncedAt)}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busy || !isOnline || !driveConnected}
                    onClick={handleSyncNow}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#1B5E63] hover:bg-[#14494D] text-white px-3.5 py-2 text-xs font-medium disabled:opacity-50"
                  >
                    {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                    Sync notes to Drive
                  </button>
                </div>
              </div>
            </>
          )}

          {tab === 'library' && (
            <div className="space-y-5">
              {heavyGuard.blocked && (
                <div className="rounded-lg border border-[#E5B567]/50 bg-[#FDF7EB] dark:bg-[#2A2316] px-3.5 py-2.5 text-xs font-medium text-[#9A5B13] dark:text-[#E5B567]">
                  {heavyGuard.reason}
                </div>
              )}

              {transferStatus && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-[#1B5E63] dark:text-[#5EB5BC]">
                    <span>{transferStatus}</span>
                    {transferProgress !== null && <span className="font-mono-tabular">{transferProgress}%</span>}
                  </div>
                  <div className="h-1.5 rounded-full bg-[#E5E3DC] dark:bg-[#2E2C28] overflow-hidden">
                    <div
                      className="h-full bg-[#1B5E63] dark:bg-[#5EB5BC] transition-all"
                      style={{ width: `${transferProgress ?? 0}%` }}
                    />
                  </div>
                </div>
              )}

              {!driveConnected ? (
                renderConnectPrompt()
              ) : (
                <>
                  {renderConnectedCard()}

                  {/* Upload local PDFs to Drive */}
                  <section className="space-y-2">
                    <h3 className="text-xs font-semibold text-[#1C1B18] dark:text-[#ECEAE4]">
                      Local PDFs on this device
                    </h3>
                    {documents.filter((d) => d.hasLocalFile).length === 0 ? (
                      <p className="text-xs text-[#62605A] dark:text-[#9A968C]">
                        No local PDFs cached on this device yet.
                      </p>
                    ) : (
                      <div className="divide-y divide-[#E5E3DC] dark:divide-[#2E2C28] border-y border-[#E5E3DC] dark:border-[#2E2C28]">
                        {documents.filter((d) => d.hasLocalFile).map((d) => (
                          <div key={d.id} className="py-3 flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-[#1C1B18] dark:text-[#ECEAE4] truncate">
                                {d.title}
                              </p>
                              <p className="text-xs text-[#62605A] dark:text-[#9A968C] font-mono-tabular">
                                {formatBytes(d.sizeBytes)} · {d.pageCount}p
                                {d.driveFileId ? ' · on Drive' : ''}
                              </p>
                            </div>
                            <button
                              type="button"
                              disabled={!isOnline || Boolean(transferStatus)}
                              onClick={() => onDriveUploadPdf(d, true)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E3DC] dark:border-[#2E2C28] px-3 py-1.5 text-xs font-medium text-[#1C1B18] dark:text-[#ECEAE4] hover:border-[#1B5E63] disabled:opacity-40 whitespace-nowrap"
                            >
                              <CloudUpload className="w-3.5 h-3.5" aria-hidden="true" />
                              {d.driveFileId ? 'Update on Drive' : 'Upload to Drive'}
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  {/* Browse & cache Drive PDFs offline */}
                  <section className="space-y-2">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-semibold text-[#1C1B18] dark:text-[#ECEAE4]">
                        Books in {DRIVE_FOLDER_NAME}/
                      </h3>
                      <span className="text-[11px] text-[#62605A] dark:text-[#9A968C]">
                        Caches offline in browser
                      </span>
                    </div>

                    {driveLoading && driveFiles === null ? (
                      <div className="py-6 flex items-center justify-center gap-2 text-xs text-[#62605A] dark:text-[#9A968C]">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Loading files from Google Drive…
                      </div>
                    ) : !driveFiles || driveFiles.length === 0 ? (
                      <p className="text-xs text-[#62605A] dark:text-[#9A968C] py-2">
                        No PDFs found in {DRIVE_FOLDER_NAME}/ yet. Move PDFs directly into that folder in Google Drive—or upload a local book above—and click Refresh.
                      </p>
                    ) : (
                      <div className="divide-y divide-[#E5E3DC] dark:divide-[#2E2C28] border-y border-[#E5E3DC] dark:border-[#2E2C28]">
                        {driveFiles.map((file) => {
                          const cachedDoc = documents.find(
                            (d) =>
                              d.hasLocalFile &&
                              (d.driveFileId === file.id ||
                                (file.appDocId && d.id === file.appDocId))
                          );
                          return (
                            <div key={file.id} className="py-3 flex items-center justify-between gap-3">
                              <div className="min-w-0">
                                <p className="text-sm font-medium text-[#1C1B18] dark:text-[#ECEAE4] truncate">
                                  {file.title}
                                </p>
                                <p className="text-xs text-[#62605A] dark:text-[#9A968C] font-mono-tabular">
                                  {formatBytes(file.sizeBytes)}
                                  {file.pageCount ? ` · ${file.pageCount}p` : ''}
                                  {cachedDoc ? ' · cached offline' : ''}
                                </p>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  disabled={!isOnline || Boolean(transferStatus)}
                                  onClick={() => onDriveDownloadPdf(file, true)}
                                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#1B5E63] text-white px-3 py-1.5 text-xs font-medium hover:bg-[#14494D] disabled:opacity-40 whitespace-nowrap"
                                >
                                  <CloudDownload className="w-3.5 h-3.5" aria-hidden="true" />
                                  {cachedDoc ? 'Re-cache' : 'Cache offline'}
                                </button>
                                {file.canDelete !== false && (
                                  <button
                                    type="button"
                                    disabled={!isOnline || Boolean(transferStatus)}
                                    onClick={() => onDriveDeletePdf(file)}
                                    aria-label={`Delete ${file.title} from Google Drive`}
                                    className="p-1.5 rounded-lg text-[#62605A] dark:text-[#9A968C] hover:text-[#B9382C] dark:hover:text-[#F08A80] disabled:opacity-40"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </section>
                </>
              )}

              <p className="text-[11px] text-[#62605A] dark:text-[#9A968C] leading-relaxed">
                Tip: PDFs moved directly into Google Drive → {DRIVE_FOLDER_NAME}/ appear automatically in your Library. Files you add directly in Google Drive stay read-only in FolioSync—manage or delete those inside Google Drive.
              </p>
            </div>
          )}

          {tab === 'pages' && (
            <div className="space-y-4">
              <div className="rounded-lg border border-[#E5B567]/60 bg-[#FDF7EB] dark:bg-[#2A2316] p-3.5 text-xs text-[#9A5B13] dark:text-[#E5B567] leading-relaxed">
                <strong>Important:</strong> In your GitHub repo open <strong>Settings → Pages → Build and deployment</strong> and set <strong>Source</strong> to <strong>GitHub Actions</strong> (not “Deploy from a branch”). Otherwise GitHub’s default branch deploy overwrites the built app with raw source files and displays a blank white page.
              </div>
              <p className="text-sm text-[#4A4843] dark:text-[#C7C3BA] leading-relaxed">
                GitHub Pages only hosts the FolioSync web app itself—none of your books or notes are stored on GitHub. Save the workflow below to <code className="font-mono text-xs">.github/workflows/deploy.yml</code> in your app repository.
              </p>

              <div>
                <label htmlFor="gh-pages-repo" className="block text-xs font-medium text-[#1C1B18] dark:text-[#ECEAE4] mb-1">
                  GitHub Pages app repository name
                </label>
                <input
                  id="gh-pages-repo"
                  type="text"
                  value={draftConfig.pagesRepo}
                  onChange={(e) => {
                    const next = { ...draftConfig, pagesRepo: e.target.value };
                    setDraftConfig(next);
                    onSaveConfig(next);
                  }}
                  className="w-full sm:w-72 rounded-lg border border-[#E5E3DC] dark:border-[#2E2C28] bg-[#F8F7F4] dark:bg-[#141413] px-3 py-2 text-sm font-mono text-[#1C1B18] dark:text-[#ECEAE4]"
                />
              </div>

              <div className="relative">
                <pre className="rounded-xl border border-[#E5E3DC] dark:border-[#2E2C28] bg-[#F8F7F4] dark:bg-[#141413] p-4 text-[11px] font-mono text-[#1C1B18] dark:text-[#ECEAE4] overflow-x-auto leading-relaxed">
                  {workflowYaml}
                </pre>
                <button
                  type="button"
                  onClick={handleCopyWorkflow}
                  className="absolute top-3 right-3 inline-flex items-center gap-1.5 rounded-md border border-[#E5E3DC] dark:border-[#2E2C28] bg-white dark:bg-[#1D1C1A] px-2.5 py-1 text-xs font-medium text-[#1C1B18] dark:text-[#ECEAE4] hover:border-[#1B5E63]"
                >
                  {copiedWorkflow ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedWorkflow ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>
          )}

          {errorMsg && <p className="text-xs text-[#B9382C] dark:text-[#F08A80]">{errorMsg}</p>}
          {statusMsg && <p className="text-xs text-[#1B5E63] dark:text-[#5EB5BC]">{statusMsg}</p>}
        </div>
      </div>
    </div>
  );
}
