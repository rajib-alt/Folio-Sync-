import { useEffect, useState } from 'react';
import {
  Check,
  CloudDownload,
  CloudUpload,
  Copy,
  Eye,
  EyeOff,
  HardDrive,
  Loader2,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import type {
  DrivePdfFile,
  DriveQuotaInfo,
  PdfDocumentMeta,
  PdfStorageProvider,
  RemotePdfEntry,
  SyncConfig,
} from '../types';
import { buildGitHubPagesWorkflow, formatBytes, formatRelativeTime } from '../utils/format';
import { computeQuotaPercent, DRIVE_FOLDER_NAME } from '../utils/googleDriveUtils';
import { computeRepoSummary, shouldBlockHeavyTransfer } from '../utils/syncMerge';
import { listRemotePdfs, verifyTokenAndRepos } from '../services/github';
import { GoogleSignInButton } from './GoogleSignInButton';

interface SyncSettingsModalProps {
  open: boolean;
  config: SyncConfig;
  token: string;
  documents: PdfDocumentMeta[];
  pendingCount: number;
  isOnline: boolean;
  connectionType?: string;
  saveData: boolean;
  onClose: () => void;
  onSaveConfig: (nextConfig: SyncConfig, nextToken: string) => void;
  onSyncNotesAll: () => Promise<string>;
  onUploadPdf: (doc: PdfDocumentMeta, overrideCellular: boolean) => Promise<void>;
  onDownloadPdf: (entry: RemotePdfEntry, overrideCellular: boolean) => Promise<void>;
  transferStatus: string | null;
  transferProgress: number | null;
  // Google Drive props
  driveUserEmail: string | null;
  driveConnected: boolean;
  driveSigningIn: boolean;
  driveNotice: string | null;
  driveQuota: DriveQuotaInfo | null;
  driveFiles: DrivePdfFile[] | null;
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
  token,
  documents,
  pendingCount,
  isOnline,
  connectionType,
  saveData,
  onClose,
  onSaveConfig,
  onSyncNotesAll,
  onUploadPdf,
  onDownloadPdf,
  transferStatus,
  transferProgress,
  driveUserEmail,
  driveConnected,
  driveSigningIn,
  driveNotice,
  driveQuota,
  driveFiles,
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
  const [draftToken, setDraftToken] = useState<string>(token);
  const [showToken, setShowToken] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [remoteEntries, setRemoteEntries] = useState<RemotePdfEntry[] | null>(null);
  const [copiedWorkflow, setCopiedWorkflow] = useState(false);

  useEffect(() => {
    if (open) {
      setDraftConfig(config);
      setDraftToken(token);
      setErrorMsg(null);
      setStatusMsg(null);
    }
  }, [open, config, token]);

  if (!open) return null;

  const heavyGuard = shouldBlockHeavyTransfer({
    isOnline,
    pausePdfOnCellular: draftConfig.pausePdfOnCellular,
    connectionType,
    saveData,
  });

  const repoSummary = computeRepoSummary({
    config: draftConfig,
    documents,
    remoteEntries,
  });

  const handleSave = () => {
    onSaveConfig(draftConfig, draftToken);
    setStatusMsg('Settings saved locally.');
    setErrorMsg(null);
  };

  const handleVerify = async () => {
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await verifyTokenAndRepos(draftToken, draftConfig);
      const nextCfg: SyncConfig = {
        ...draftConfig,
        githubOwner: draftConfig.githubOwner.trim() || res.login,
        ...(res.notesRepo ? { notesRepoSizeBytes: res.notesRepo.sizeBytes } : {}),
        ...(res.pdfRepo ? { pdfRepoSizeBytes: res.pdfRepo.sizeBytes } : {}),
      };
      setDraftConfig(nextCfg);
      onSaveConfig(nextCfg, draftToken);
      const parts = [`Signed in as ${res.login}`];
      if (res.notesRepo) parts.push(`Notes: ${res.notesRepo.fullName}${res.notesRepo.isPrivate ? ' (private)' : ''}`);
      if (res.pdfRepo) parts.push(`PDFs: ${res.pdfRepo.fullName}${res.pdfRepo.isPrivate ? ' (private)' : ''}`);
      if (res.errors.length > 0) {
        setErrorMsg(res.errors.join(' '));
      }
      setStatusMsg(parts.join(' · '));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSyncNow = async () => {
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      onSaveConfig(draftConfig, draftToken);
      const summary = await onSyncNotesAll();
      setStatusMsg(summary);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Note sync failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleLoadRemoteLibrary = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const items = await listRemotePdfs(draftToken, draftConfig);
      setRemoteEntries(items);
      const nextCfg: SyncConfig = {
        ...draftConfig,
        lastSyncedPdfFiles: items.length,
      };
      setDraftConfig(nextCfg);
      onSaveConfig(nextCfg, draftToken);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not load remote PDFs.');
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
              GitHub Sync & Offline Setup
            </h2>
            <p className="mt-1 text-xs text-[#62605A] dark:text-[#9A968C]">
              Sync lightweight notes to GitHub and store heavy PDFs in Google Drive or a private PDF repo.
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
            { id: 'sync' as const, label: 'Token & Notes Sync', mobileLabel: 'Notes Sync' },
            { id: 'library' as const, label: 'PDF Storage', mobileLabel: 'PDF Storage' },
            { id: 'pages' as const, label: 'GitHub Pages Deploy', mobileLabel: 'Pages Deploy' },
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
          {/* Repository & Last Sync Summary Card */}
          <section
            aria-label="Repository and sync summary"
            data-testid="sync-summary-card"
            className="rounded-xl border border-[#E5E3DC] dark:border-[#2E2C28] bg-[#F8F7F4] dark:bg-[#161513] p-4 grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6"
          >
            <div className="space-y-1">
              <div className="text-xs text-[#62605A] dark:text-[#9A968C]">
                Total repository size
              </div>
              <div className="font-mono-tabular text-xl font-medium text-[#1C1B18] dark:text-[#ECEAE4]">
                {repoSummary.hasVerifiedSize
                  ? formatBytes(repoSummary.totalRepoBytes)
                  : repoSummary.totalRepoBytes > 0
                    ? formatBytes(repoSummary.totalRepoBytes)
                    : 'Not verified'}
              </div>
              <div className="text-[11px] text-[#62605A] dark:text-[#9A968C] tabular-nums">
                {repoSummary.hasVerifiedSize ? (
                  <>
                    Notes: {repoSummary.notesRepoBytes !== null ? formatBytes(repoSummary.notesRepoBytes) : '—'}
                    <span aria-hidden="true"> · </span>
                    PDFs: {repoSummary.pdfRepoBytes !== null ? formatBytes(repoSummary.pdfRepoBytes) : '—'}
                  </>
                ) : (
                  <>
                    Local PDFs: {formatBytes(repoSummary.localLibraryBytes)}
                    <span aria-hidden="true"> · </span>
                    Verify access to fetch repo totals
                  </>
                )}
              </div>
            </div>

            <div className="space-y-1 sm:border-l sm:border-[#E5E3DC] sm:dark:border-[#2E2C28] sm:pl-6">
              <div className="text-xs text-[#62605A] dark:text-[#9A968C]">
                Last synced files
              </div>
              <div className="font-mono-tabular text-xl font-medium text-[#1C1B18] dark:text-[#ECEAE4]">
                {repoSummary.totalSyncedFiles} file{repoSummary.totalSyncedFiles === 1 ? '' : 's'}
              </div>
              <div className="text-[11px] text-[#62605A] dark:text-[#9A968C] tabular-nums">
                {repoSummary.syncedNoteFiles} note{repoSummary.syncedNoteFiles === 1 ? '' : 's'}
                {repoSummary.pushedNoteFiles > 0 ? ` (${repoSummary.pushedNoteFiles} updated)` : ''}
                <span aria-hidden="true"> · </span>
                {repoSummary.syncedPdfFiles} PDF{repoSummary.syncedPdfFiles === 1 ? '' : 's'}
                <span aria-hidden="true"> · </span>
                {formatRelativeTime(draftConfig.lastSyncedAt)}
              </div>
            </div>
          </section>

          {tab === 'sync' && (
            <>
              <div className="space-y-3">
                <div>
                  <label htmlFor="gh-token-input" className="block text-xs font-medium text-[#1C1B18] dark:text-[#ECEAE4] mb-1">
                    GitHub Personal Access Token (private repo scope)
                  </label>
                  <div className="relative">
                    <input
                      id="gh-token-input"
                      type={showToken ? 'text' : 'password'}
                      autoComplete="off"
                      value={draftToken}
                      onChange={(e) => setDraftToken(e.target.value)}
                      placeholder="ghp_… or github_pat_…"
                      className="w-full rounded-lg border border-[#E5E3DC] dark:border-[#2E2C28] bg-[#F8F7F4] dark:bg-[#141413] px-3.5 py-2.5 pr-10 text-sm font-mono text-[#1C1B18] dark:text-[#ECEAE4]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowToken((s) => !s)}
                      aria-label={showToken ? 'Hide token' : 'Show token'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-[#62605A] dark:text-[#9A968C]"
                    >
                      {showToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <label className="mt-2 flex items-center gap-2 text-xs text-[#62605A] dark:text-[#9A968C]">
                    <input
                      type="checkbox"
                      checked={draftConfig.rememberToken}
                      onChange={(e) =>
                        setDraftConfig({ ...draftConfig, rememberToken: e.target.checked })
                      }
                      className="accent-[#1B5E63]"
                    />
                    Remember token on this device for offline sessions (never sent anywhere except api.github.com)
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div>
                    <label htmlFor="gh-owner" className="block text-xs font-medium text-[#1C1B18] dark:text-[#ECEAE4] mb-1">
                      GitHub username / org
                    </label>
                    <input
                      id="gh-owner"
                      type="text"
                      value={draftConfig.githubOwner}
                      onChange={(e) => setDraftConfig({ ...draftConfig, githubOwner: e.target.value })}
                      placeholder="your-username"
                      className="w-full rounded-lg border border-[#E5E3DC] dark:border-[#2E2C28] bg-[#F8F7F4] dark:bg-[#141413] px-3 py-2 text-sm text-[#1C1B18] dark:text-[#ECEAE4]"
                    />
                  </div>
                  <div>
                    <label htmlFor="gh-branch" className="block text-xs font-medium text-[#1C1B18] dark:text-[#ECEAE4] mb-1">
                      Branch
                    </label>
                    <input
                      id="gh-branch"
                      type="text"
                      value={draftConfig.branch}
                      onChange={(e) => setDraftConfig({ ...draftConfig, branch: e.target.value })}
                      placeholder="main"
                      className="w-full rounded-lg border border-[#E5E3DC] dark:border-[#2E2C28] bg-[#F8F7F4] dark:bg-[#141413] px-3 py-2 text-sm font-mono text-[#1C1B18] dark:text-[#ECEAE4]"
                    />
                  </div>
                  <div>
                    <label htmlFor="gh-notes-repo" className="block text-xs font-medium text-[#1C1B18] dark:text-[#ECEAE4] mb-1">
                      Private Notes & Annotations repo
                    </label>
                    <input
                      id="gh-notes-repo"
                      type="text"
                      value={draftConfig.notesRepo}
                      onChange={(e) => setDraftConfig({ ...draftConfig, notesRepo: e.target.value })}
                      placeholder="foliosync-notes"
                      className="w-full rounded-lg border border-[#E5E3DC] dark:border-[#2E2C28] bg-[#F8F7F4] dark:bg-[#141413] px-3 py-2 text-sm font-mono text-[#1C1B18] dark:text-[#ECEAE4]"
                    />
                  </div>
                  <div>
                    <label htmlFor="gh-pdf-repo" className="block text-xs font-medium text-[#1C1B18] dark:text-[#ECEAE4] mb-1">
                      Private PDF Library repo
                    </label>
                    <input
                      id="gh-pdf-repo"
                      type="text"
                      value={draftConfig.pdfRepo}
                      onChange={(e) => setDraftConfig({ ...draftConfig, pdfRepo: e.target.value })}
                      placeholder="foliosync-pdfs"
                      className="w-full rounded-lg border border-[#E5E3DC] dark:border-[#2E2C28] bg-[#F8F7F4] dark:bg-[#141413] px-3 py-2 text-sm font-mono text-[#1C1B18] dark:text-[#ECEAE4]"
                    />
                  </div>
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
                    checked={draftConfig.notesOnlySync}
                    onChange={(e) =>
                      setDraftConfig({ ...draftConfig, notesOnlySync: e.target.checked })
                    }
                    className="mt-1 accent-[#1B5E63]"
                  />
                  <span>
                    Sync notes and highlights only (recommended). Never uploads or downloads heavy PDF files during automatic sync.
                  </span>
                </label>
                <label className="flex items-start gap-2.5 text-sm text-[#4A4843] dark:text-[#C7C3BA]">
                  <input
                    type="checkbox"
                    checked={draftConfig.pausePdfOnCellular}
                    onChange={(e) =>
                      setDraftConfig({ ...draftConfig, pausePdfOnCellular: e.target.checked })
                    }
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
                    onClick={handleSave}
                    className="rounded-lg border border-[#E5E3DC] dark:border-[#2E2C28] px-3 py-2 text-xs font-medium text-[#1C1B18] dark:text-[#ECEAE4] hover:border-[#1B5E63]"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleVerify}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E3DC] dark:border-[#2E2C28] px-3 py-2 text-xs font-medium text-[#1C1B18] dark:text-[#ECEAE4] hover:border-[#1B5E63] disabled:opacity-50"
                  >
                    Verify access
                  </button>
                  <button
                    type="button"
                    disabled={busy || !isOnline}
                    onClick={handleSyncNow}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#1B5E63] hover:bg-[#14494D] text-white px-3.5 py-2 text-xs font-medium disabled:opacity-50"
                  >
                    {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                    Sync notes now
                  </button>
                </div>
              </div>
            </>
          )}

          {tab === 'library' && (() => {
            const provider: PdfStorageProvider = draftConfig.pdfStorageProvider || 'gdrive';
            const setProvider = (next: PdfStorageProvider) => {
              const nextCfg: SyncConfig = { ...draftConfig, pdfStorageProvider: next };
              setDraftConfig(nextCfg);
              onSaveConfig(nextCfg, draftToken);
            };
            const quotaPct = driveQuota ? computeQuotaPercent(driveQuota) : 0;

            return (
              <div className="space-y-5">
                {/* Provider selector */}
                <div
                  role="tablist"
                  aria-label="PDF storage provider"
                  className="flex sm:inline-flex w-full sm:w-auto rounded-lg border border-[#E5E3DC] dark:border-[#2E2C28] bg-[#F8F7F4] dark:bg-[#161513] p-1 gap-1"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={provider === 'gdrive'}
                    onClick={() => setProvider('gdrive')}
                    className={`flex-1 sm:flex-none px-2.5 sm:px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
                      provider === 'gdrive'
                        ? 'bg-white dark:bg-[#1D1C1A] text-[#1C1B18] dark:text-[#ECEAE4] shadow-xs'
                        : 'text-[#62605A] dark:text-[#9A968C] hover:text-[#1C1B18] dark:hover:text-[#ECEAE4]'
                    }`}
                  >
                    <span className="sm:hidden">Google Drive</span>
                    <span className="hidden sm:inline">Google Drive (15 GB free)</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={provider === 'github'}
                    onClick={() => setProvider('github')}
                    className={`flex-1 sm:flex-none px-2.5 sm:px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
                      provider === 'github'
                        ? 'bg-white dark:bg-[#1D1C1A] text-[#1C1B18] dark:text-[#ECEAE4] shadow-xs'
                        : 'text-[#62605A] dark:text-[#9A968C] hover:text-[#1C1B18] dark:hover:text-[#ECEAE4]'
                    }`}
                  >
                    <span className="sm:hidden">GitHub Repo</span>
                    <span className="hidden sm:inline">GitHub PDF Repo</span>
                  </button>
                </div>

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

                {provider === 'gdrive' ? (
                  <div className="space-y-5">
                    {!driveConnected ? (
                      <div className="rounded-xl border border-[#E5E3DC] dark:border-[#2E2C28] bg-[#F8F7F4] dark:bg-[#161513] p-5 space-y-4">
                        <div className="flex items-start gap-3">
                          <HardDrive className="w-5 h-5 text-[#1B5E63] dark:text-[#5EB5BC] shrink-0 mt-0.5" aria-hidden="true" />
                          <div className="space-y-1">
                            <h3 className="text-sm font-semibold text-[#1C1B18] dark:text-[#ECEAE4]">
                              Store heavy PDFs in Google Drive
                            </h3>
                            <p className="text-xs text-[#62605A] dark:text-[#9A968C] leading-relaxed">
                              Keep 400 MB+ books in your own private <span className="font-medium">{DRIVE_FOLDER_NAME}</span> folder without hitting GitHub file limits. Downloaded PDFs cache offline inside this browser on both Android and desktop, while notes and highlights stay synced to GitHub.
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
                    ) : (
                      <>
                        {/* Connected account + quota */}
                        <div className="rounded-xl border border-[#E5E3DC] dark:border-[#2E2C28] bg-[#F8F7F4] dark:bg-[#161513] p-4 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-[#1C1B18] dark:text-[#ECEAE4]">
                                Google Drive connected
                              </p>
                              <p className="text-xs text-[#62605A] dark:text-[#9A968C] truncate">
                                {driveQuota?.email || driveUserEmail || 'Signed in'} · Folder: {DRIVE_FOLDER_NAME}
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

                        {/* Upload local PDFs to Drive */}
                        <section className="space-y-2">
                          <h3 className="text-xs font-semibold text-[#1C1B18] dark:text-[#ECEAE4]">
                            Upload local PDFs to Google Drive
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
                              PDFs in {DRIVE_FOLDER_NAME}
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
                              No PDFs uploaded to Google Drive yet. Upload a local book above to access and cache it across Android and desktop.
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
                                      <button
                                        type="button"
                                        disabled={!isOnline || Boolean(transferStatus)}
                                        onClick={() => onDriveDeletePdf(file)}
                                        aria-label={`Delete ${file.title} from Google Drive`}
                                        className="p-1.5 rounded-lg text-[#62605A] dark:text-[#9A968C] hover:text-[#B9382C] dark:hover:text-[#F08A80] disabled:opacity-40"
                                      >
                                        <Trash2 className="w-4 h-4" />
                                      </button>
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
                      Tip: Google Drive stores only the PDF files you upload through FolioSync. If signing in from a custom GitHub Pages domain shows an unauthorized domain notice, add that domain under Firebase Authentication authorized domains.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-5">
                    <div className="rounded-lg border border-[#E5E3DC] dark:border-[#2E2C28] bg-[#F8F7F4] dark:bg-[#161513] p-3.5 text-xs text-[#62605A] dark:text-[#9A968C] leading-relaxed">
                      PDFs larger than 25 MB are automatically split into 25 MB chunks with a manifest JSON so books upload and reassemble safely in a private GitHub repository. Note: GitHub recommends keeping repos under ~1–5 GB, so use Google Drive for very large libraries.
                    </div>

                    {/* Upload local PDFs */}
                    <section className="space-y-2">
                      <h3 className="text-xs font-semibold text-[#1C1B18] dark:text-[#ECEAE4]">
                        Local PDFs on this device
                      </h3>
                      <div className="divide-y divide-[#E5E3DC] dark:divide-[#2E2C28] border-y border-[#E5E3DC] dark:border-[#2E2C28]">
                        {documents.filter((d) => d.hasLocalFile).map((d) => (
                          <div key={d.id} className="py-3 flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-[#1C1B18] dark:text-[#ECEAE4] truncate">
                                {d.title}
                              </p>
                              <p className="text-xs text-[#62605A] dark:text-[#9A968C] font-mono-tabular">
                                {formatBytes(d.sizeBytes)} · {d.pageCount}p
                                {d.sizeBytes > 25 * 1024 * 1024 ? ' · auto-chunked' : ''}
                              </p>
                            </div>
                            <button
                              type="button"
                              disabled={!draftToken.trim() || !isOnline}
                              onClick={() => onUploadPdf(d, true)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E3DC] dark:border-[#2E2C28] px-3 py-1.5 text-xs font-medium text-[#1C1B18] dark:text-[#ECEAE4] hover:border-[#1B5E63] disabled:opacity-40 whitespace-nowrap"
                            >
                              <CloudUpload className="w-3.5 h-3.5" aria-hidden="true" />
                              Upload to repo
                            </button>
                          </div>
                        ))}
                      </div>
                    </section>

                    {/* Remote PDFs */}
                    <section className="space-y-2">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-semibold text-[#1C1B18] dark:text-[#ECEAE4]">
                          Files in {draftConfig.pdfRepo || 'PDF repo'}
                        </h3>
                        <button
                          type="button"
                          disabled={busy || !draftToken.trim() || !isOnline}
                          onClick={handleLoadRemoteLibrary}
                          className="text-xs font-medium text-[#1B5E63] dark:text-[#5EB5BC] hover:underline disabled:opacity-40"
                        >
                          {busy ? 'Loading…' : 'List remote PDFs'}
                        </button>
                      </div>

                      {remoteEntries === null ? (
                        <p className="text-xs text-[#62605A] dark:text-[#9A968C]">
                          Connect your token and click “List remote PDFs” to browse files in your private library repo.
                        </p>
                      ) : remoteEntries.length === 0 ? (
                        <p className="text-xs text-[#62605A] dark:text-[#9A968C]">
                          No PDFs uploaded yet in the <code className="font-mono">library/</code> folder.
                        </p>
                      ) : (
                        <div className="divide-y divide-[#E5E3DC] dark:divide-[#2E2C28] border-y border-[#E5E3DC] dark:border-[#2E2C28]">
                          {remoteEntries.map((entry) => (
                            <div key={entry.path} className="py-3 flex items-center justify-between gap-3">
                              <div className="min-w-0">
                                <p className="text-sm font-medium text-[#1C1B18] dark:text-[#ECEAE4] truncate">
                                  {entry.title}
                                </p>
                                <p className="text-xs text-[#62605A] dark:text-[#9A968C] font-mono-tabular">
                                  {formatBytes(entry.sizeBytes)}
                                  {entry.isChunked ? ` · ${entry.chunkCount} chunks` : ''}
                                </p>
                              </div>
                              <button
                                type="button"
                                disabled={!isOnline}
                                onClick={() => onDownloadPdf(entry, true)}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1B5E63] text-white px-3 py-1.5 text-xs font-medium hover:bg-[#14494D] disabled:opacity-40 whitespace-nowrap"
                              >
                                <CloudDownload className="w-3.5 h-3.5" aria-hidden="true" />
                                Download offline
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </section>
                  </div>
                )}
              </div>
            );
          })()}

          {tab === 'pages' && (
            <div className="space-y-4">
              <div className="rounded-lg border border-[#E5B567]/60 bg-[#FDF7EB] dark:bg-[#2A2316] p-3.5 text-xs text-[#9A5B13] dark:text-[#E5B567] leading-relaxed">
                <strong>Important:</strong> In your GitHub repo open <strong>Settings → Pages → Build and deployment</strong> and set <strong>Source</strong> to <strong>GitHub Actions</strong> (not “Deploy from a branch”). Otherwise GitHub’s default branch deploy overwrites the built app with raw source files and displays a blank white page.
              </div>
              <p className="text-sm text-[#4A4843] dark:text-[#C7C3BA] leading-relaxed">
                Host FolioSync cleanly on GitHub Pages in a separate repository from your private notes and PDFs. Save the workflow below to <code className="font-mono text-xs">.github/workflows/deploy.yml</code> in your app repository.
              </p>

              <div>
                <label htmlFor="gh-pages-repo" className="block text-xs font-medium text-[#1C1B18] dark:text-[#ECEAE4] mb-1">
                  GitHub Pages repository name
                </label>
                <input
                  id="gh-pages-repo"
                  type="text"
                  value={draftConfig.pagesRepo}
                  onChange={(e) => setDraftConfig({ ...draftConfig, pagesRepo: e.target.value })}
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
