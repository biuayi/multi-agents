import { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Edit3,
  ExternalLink,
  FileText,
  Folder,
  HardDrive,
  LogOut,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { SessionRecord } from '../../types/agenthub';
import {
  deleteDriveFile,
  fetchDriveFilePreview,
  getGoogleAccessToken,
  googleLogout,
  googleSignIn,
  initGoogleAuth,
  listDriveFiles,
  renameDriveFile,
  uploadDriveMarkdownFile,
  type DriveFileItem,
} from '../../services/googleDrive';
import { stripAnsi } from '../../utils/fleet';

interface GoogleDriveViewProps {
  activeSession: SessionRecord | null;
  activeTranscript: readonly string[];
  onNotify: (msg: string) => void;
}

type PendingAction =
  | { type: 'upload'; fileName: string; content: string }
  | { type: 'rename'; file: DriveFileItem; nextName: string }
  | { type: 'delete'; file: DriveFileItem };

function formatFileSize(bytesStr?: string): string {
  if (!bytesStr) return '—';
  const bytes = Number(bytesStr);
  if (!Number.isFinite(bytes)) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatShortType(mimeType: string): string {
  if (mimeType === 'application/vnd.google-apps.folder') return 'Folder';
  if (mimeType === 'application/vnd.google-apps.document') return 'Google Doc';
  if (mimeType === 'application/vnd.google-apps.spreadsheet') return 'Google Sheet';
  if (mimeType === 'application/vnd.google-apps.presentation') return 'Google Slides';
  if (mimeType.includes('markdown')) return 'Markdown';
  if (mimeType.includes('json')) return 'JSON';
  if (mimeType.startsWith('text/')) return 'Text';
  if (mimeType.includes('pdf')) return 'PDF';
  return 'File';
}

function formatModifiedDate(iso?: string): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function GoogleDriveView({
  activeSession,
  activeTranscript,
  onNotify,
}: GoogleDriveViewProps) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(() => getGoogleAccessToken());
  const [needsAuth, setNeedsAuth] = useState<boolean>(() => !getGoogleAccessToken());
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  const [files, setFiles] = useState<DriveFileItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const [selectedFile, setSelectedFile] = useState<DriveFileItem | null>(null);
  const [previewText, setPreviewText] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  const loadFiles = useCallback(async (accessToken: string, queryText = '') => {
    setLoading(true);
    setError(null);
    try {
      const list = await listDriveFiles(accessToken, queryText);
      setFiles(list);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load Google Drive files.';
      setError(msg);
      if (msg.includes('401')) {
        setNeedsAuth(true);
        setToken(null);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = initGoogleAuth(
      (authedUser, accessToken) => {
        setUser(authedUser);
        setToken(accessToken);
        setNeedsAuth(false);
        void loadFiles(accessToken);
      },
      () => {
        setUser(null);
        setToken(null);
        setNeedsAuth(true);
        setFiles([]);
      },
    );
    return unsubscribe;
  }, [loadFiles]);

  const handleSignIn = async () => {
    setIsLoggingIn(true);
    setError(null);
    try {
      const result = await googleSignIn();
      setUser(result.user);
      setToken(result.accessToken);
      setNeedsAuth(false);
      await loadFiles(result.accessToken, search);
      onNotify(`Connected Google Drive as ${result.user.email ?? result.user.displayName ?? 'user'}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleSignOut = async () => {
    await googleLogout();
    setUser(null);
    setToken(null);
    setNeedsAuth(true);
    setFiles([]);
    setSelectedFile(null);
    setPreviewText(null);
    onNotify('Disconnected Google Drive.');
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) {
      setNeedsAuth(true);
      return;
    }
    void loadFiles(token, search);
  };

  const handleInspectFile = async (file: DriveFileItem) => {
    setSelectedFile(file);
    setPreviewText(null);
    if (!token) {
      setNeedsAuth(true);
      return;
    }
    const previewable =
      file.mimeType.startsWith('text/') ||
      file.mimeType.includes('json') ||
      file.mimeType === 'application/vnd.google-apps.document';
    if (!previewable) {
      setPreviewText('Binary or rich file format — open directly in Google Drive to inspect.');
      return;
    }
    setPreviewLoading(true);
    try {
      const content = await fetchDriveFilePreview(token, file);
      setPreviewText(content || '(Empty file)');
    } catch (err) {
      setPreviewText(err instanceof Error ? err.message : 'Unable to preview file.');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleRequestArchive = () => {
    if (!activeSession) {
      onNotify('Select an AgentHub session first to archive its transcript.');
      return;
    }
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const fileName = `agenthub-${activeSession.name}-${stamp}.md`;
    const body = [
      `# AgentHub Session Archive: ${activeSession.name}`,
      '',
      `- **Session ID**: \`${activeSession.id}\``,
      `- **Adapter**: \`${activeSession.agent_type}\``,
      `- **Workdir**: \`${activeSession.workdir}\``,
      `- **Status**: \`${activeSession.status}\``,
      `- **Archived At**: ${new Date().toISOString()}`,
      '',
      '## Transcript',
      '',
      '```text',
      ...activeTranscript.map((line) => stripAnsi(line)),
      '```',
      '',
    ].join('\n');

    setPendingAction({ type: 'upload', fileName, content: body });
  };

  const handleConfirmPendingAction = async () => {
    if (!pendingAction) return;
    const accessToken = getGoogleAccessToken();
    if (!accessToken) {
      setPendingAction(null);
      setNeedsAuth(true);
      return;
    }

    setActionBusy(true);
    setError(null);
    try {
      if (pendingAction.type === 'upload') {
        const created = await uploadDriveMarkdownFile(
          accessToken,
          pendingAction.fileName,
          pendingAction.content,
        );
        setFiles((prev) => [created, ...prev]);
        onNotify(`Archived ${created.name} to Google Drive.`);
      } else if (pendingAction.type === 'rename') {
        const updated = await renameDriveFile(
          accessToken,
          pendingAction.file.id,
          pendingAction.nextName,
        );
        setFiles((prev) => prev.map((f) => (f.id === updated.id ? updated : f)));
        if (selectedFile?.id === updated.id) setSelectedFile(updated);
        setRenamingId(null);
        onNotify(`Renamed file to ${updated.name}.`);
      } else if (pendingAction.type === 'delete') {
        await deleteDriveFile(accessToken, pendingAction.file.id);
        setFiles((prev) => prev.filter((f) => f.id !== pendingAction.file.id));
        if (selectedFile?.id === pendingAction.file.id) {
          setSelectedFile(null);
          setPreviewText(null);
        }
        onNotify(`Deleted ${pendingAction.file.name} from Google Drive.`);
      }
      setPendingAction(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google Drive operation failed.');
      setPendingAction(null);
    } finally {
      setActionBusy(false);
    }
  };

  if (needsAuth) {
    return (
      <section
        aria-label="Google Drive integration sign-in"
        className="flex-1 flex items-center justify-center p-6 bg-slate-50 dark:bg-[#0B0E14]"
      >
        <div className="w-full max-w-md rounded-lg bg-white dark:bg-[#11151E] border border-slate-200 dark:border-[#1E2532] p-6 space-y-5">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-md bg-slate-100 dark:bg-[#18202F] border border-slate-200 dark:border-[#253044] flex items-center justify-center shrink-0">
              <HardDrive className="w-4 h-4 text-slate-700 dark:text-slate-200" />
            </div>
            <div>
              <h1 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Connect Google Drive
              </h1>
              <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Browse Drive files, archive AgentHub terminal transcripts as Markdown, and manage shared skill bundles directly from this workspace.
              </p>
            </div>
          </div>

          {error && (
            <p role="alert" className="text-xs text-red-600 dark:text-red-400">
              {error}
            </p>
          )}

          {/* Official-style Sign in with Google button */}
          <button
            type="button"
            onClick={() => void handleSignIn()}
            disabled={isLoggingIn}
            className="gsi-material-button w-full h-10 px-4 inline-flex items-center justify-center gap-3 rounded-md bg-white hover:bg-slate-50 text-[#1F1F1F] border border-[#747775]/40 font-medium text-sm shadow-xs transition-colors disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-sky-500"
          >
            <svg
              version="1.1"
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 48 48"
              className="w-[18px] h-[18px] block shrink-0"
              aria-hidden="true"
            >
              <path
                fill="#EA4335"
                d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
              />
              <path
                fill="#4285F4"
                d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
              />
              <path
                fill="#FBBC05"
                d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
              />
              <path
                fill="#34A853"
                d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
              />
              <path fill="none" d="M0 0h48v48H0z" />
            </svg>
            <span>{isLoggingIn ? 'Signing in...' : 'Sign in with Google'}</span>
          </button>

          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Access tokens are held strictly in memory for this session and cleared on sign-out. Every file upload, rename, or delete requires explicit confirmation.
          </p>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label="Google Drive workspace"
      className="flex-1 flex flex-col min-w-0 min-h-0 bg-slate-50 dark:bg-[#0B0E14]"
    >
      {/* Top Action Strip */}
      <div className="shrink-0 px-5 py-3 bg-white dark:bg-[#11151E] border-b border-slate-200 dark:border-[#1E2532] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs min-w-0">
          <HardDrive className="w-4 h-4 text-slate-600 dark:text-slate-300 shrink-0" />
          <span className="font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
            Google Drive
          </span>
          <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
            ·
          </span>
          <span className="text-slate-500 dark:text-slate-400 truncate">
            {user?.email ?? user?.displayName ?? 'Connected'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <form onSubmit={handleSearchSubmit} className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Drive files..."
              aria-label="Search Google Drive files"
              className="h-8 w-48 sm:w-60 pl-8 pr-3 text-xs rounded-md bg-slate-50 dark:bg-[#161C27] border border-slate-200 dark:border-[#263042] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
            />
          </form>

          <button
            type="button"
            onClick={handleRequestArchive}
            disabled={!activeSession}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-slate-900 text-white hover:bg-slate-800 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400 disabled:opacity-50 whitespace-nowrap shrink-0 transition-colors"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Archive {activeSession ? activeSession.name : 'Session'}</span>
          </button>

          <button
            type="button"
            onClick={() => token && void loadFiles(token, search)}
            aria-label="Refresh Drive files"
            className="h-8 w-8 inline-flex items-center justify-center rounded-md border border-slate-200 dark:border-[#263042] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1A2230] transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>

          <button
            type="button"
            onClick={() => void handleSignOut()}
            aria-label="Sign out of Google Drive"
            className="inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium rounded-md text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#1A2230] whitespace-nowrap shrink-0 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign out</span>
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="px-5 py-2.5 bg-red-50 dark:bg-red-950/35 border-b border-red-200 dark:border-red-900/60 text-xs text-red-700 dark:text-red-300"
        >
          {error}
        </div>
      )}

      {/* Main Split: File Table + Preview Inspector */}
      <div className="flex-1 flex min-h-0 min-w-0">
        <div className="flex-1 overflow-y-auto">
          {loading && files.length === 0 ? (
            <div className="p-6 space-y-2">
              {Array.from({ length: 6 }).map((_, i) => (
                <div
                  key={i}
                  className="h-10 rounded bg-slate-200/70 dark:bg-[#151B27] animate-pulse"
                />
              ))}
            </div>
          ) : files.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                No Google Drive files found
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Archive your focused AgentHub session transcript or try another search term.
              </p>
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 bg-slate-100/95 dark:bg-[#111620] border-b border-slate-200 dark:border-[#1E2532] text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="py-2.5 pl-5 pr-3">Name</th>
                  <th className="py-2.5 px-3">Type</th>
                  <th className="py-2.5 px-3 text-right">Size</th>
                  <th className="py-2.5 px-3 text-right">Modified</th>
                  <th className="py-2.5 pl-3 pr-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 dark:divide-[#1A202D] text-xs">
                {files.map((file) => {
                  const isFolder = file.mimeType === 'application/vnd.google-apps.folder';
                  const isSelected = selectedFile?.id === file.id;
                  const isRenaming = renamingId === file.id;

                  return (
                    <tr
                      key={file.id}
                      className={`transition-colors ${
                        isSelected
                          ? 'bg-sky-50/70 dark:bg-[#172132]'
                          : 'hover:bg-white dark:hover:bg-[#121722]'
                      }`}
                    >
                      <td className="py-2.5 pl-5 pr-3 max-w-xs">
                        {isRenaming ? (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              const nextName = renameDraft.trim();
                              if (!nextName || nextName === file.name) {
                                setRenamingId(null);
                                return;
                              }
                              setPendingAction({ type: 'rename', file, nextName });
                            }}
                            className="flex items-center gap-1.5"
                          >
                            <input
                              type="text"
                              value={renameDraft}
                              onChange={(e) => setRenameDraft(e.target.value)}
                              autoFocus
                              className="h-7 px-2 text-xs rounded bg-white dark:bg-[#0B0E14] border border-sky-500 text-slate-900 dark:text-slate-100 w-full"
                            />
                            <button
                              type="submit"
                              className="px-2 py-1 text-[11px] font-medium rounded bg-sky-500 text-slate-950"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setRenamingId(null)}
                              className="px-1.5 py-1 text-[11px] text-slate-500"
                            >
                              Cancel
                            </button>
                          </form>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void handleInspectFile(file)}
                            className="flex items-center gap-2 min-w-0 text-left hover:text-sky-600 dark:hover:text-sky-400"
                          >
                            {isFolder ? (
                              <Folder className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            ) : (
                              <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            )}
                            <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                              {file.name}
                            </span>
                          </button>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {formatShortType(file.mimeType)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {formatFileSize(file.size)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {formatModifiedDate(file.modifiedTime)}
                      </td>
                      <td className="py-2.5 pl-3 pr-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {file.webViewLink && (
                            <a
                              href={file.webViewLink}
                              target="_blank"
                              rel="noreferrer"
                              aria-label={`Open ${file.name} in Google Drive`}
                              className="p-1 rounded text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-200/60 dark:hover:bg-[#1E2738]"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingId(file.id);
                              setRenameDraft(file.name);
                            }}
                            aria-label={`Rename ${file.name}`}
                            className="p-1 rounded text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-200/60 dark:hover:bg-[#1E2738]"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingAction({ type: 'delete', file })}
                            aria-label={`Delete ${file.name}`}
                            className="p-1 rounded text-red-600 dark:text-red-400 hover:bg-red-500/10"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Optional File Preview Pane */}
        {selectedFile && (
          <div className="hidden lg:flex w-80 xl:w-96 shrink-0 flex-col bg-white dark:bg-[#0F131B] border-l border-slate-200 dark:border-[#1E2532]">
            <div className="h-10 px-4 flex items-center justify-between border-b border-slate-200 dark:border-[#1E2532]">
              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                {selectedFile.name}
              </span>
              <button
                type="button"
                onClick={() => {
                  setSelectedFile(null);
                  setPreviewText(null);
                }}
                aria-label="Close file preview"
                className="p-1 rounded text-slate-500 hover:bg-slate-100 dark:hover:bg-[#1A2230]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4">
              {previewLoading ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">Loading preview...</p>
              ) : (
                <pre className="text-xs font-mono whitespace-pre-wrap break-words text-slate-700 dark:text-slate-300 leading-relaxed">
                  {previewText ?? 'Select a text or Markdown file to preview its content.'}
                </pre>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Explicit Confirmation Dialog for All Mutating/Destructive Drive Operations */}
      {pendingAction && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="drive-confirm-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px]"
          onClick={() => !actionBusy && setPendingAction(null)}
        >
          <div
            className="w-full max-w-md rounded-lg bg-white dark:bg-[#11151E] border border-slate-200 dark:border-[#242D3E] shadow-xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <h2 id="drive-confirm-title" className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {pendingAction.type === 'delete'
                  ? 'Delete file from Google Drive?'
                  : pendingAction.type === 'rename'
                    ? 'Rename file in Google Drive?'
                    : 'Upload session archive to Google Drive?'}
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                {pendingAction.type === 'delete' && (
                  <>
                    Permanently delete <strong className="font-mono text-slate-900 dark:text-slate-100">{pendingAction.file.name}</strong> from your Google Drive? This action cannot be undone.
                  </>
                )}
                {pendingAction.type === 'rename' && (
                  <>
                    Rename <strong className="font-mono text-slate-900 dark:text-slate-100">{pendingAction.file.name}</strong> to{' '}
                    <strong className="font-mono text-slate-900 dark:text-slate-100">{pendingAction.nextName}</strong> in Google Drive?
                  </>
                )}
                {pendingAction.type === 'upload' && (
                  <>
                    Create a new Markdown archive named{' '}
                    <strong className="font-mono text-slate-900 dark:text-slate-100">{pendingAction.fileName}</strong> in your Google Drive root folder?
                  </>
                )}
              </p>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => setPendingAction(null)}
                className="px-3.5 py-2 text-xs font-medium rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1B2332] transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => void handleConfirmPendingAction()}
                className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors disabled:opacity-60 ${
                  pendingAction.type === 'delete'
                    ? 'bg-red-600 text-white hover:bg-red-500'
                    : 'bg-slate-900 text-white hover:bg-slate-800 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400'
                }`}
              >
                {actionBusy
                  ? 'Working...'
                  : pendingAction.type === 'delete'
                    ? 'Delete file'
                    : pendingAction.type === 'rename'
                      ? 'Confirm rename'
                      : 'Confirm upload'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
