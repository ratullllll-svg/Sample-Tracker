import { useEffect, useState } from 'react';
import {
  Check,
  Cloud,
  Copy,
  Download,
  RotateCcw,
  UploadCloud,
  X,
} from 'lucide-react';
import { FIREBASE_PROJECT_ID } from '../firebase';
import { DEFAULT_WORKSPACE_ID, sanitizeWorkspaceId } from '../utils/firestoreSync';

interface SyncSettingsModalProps {
  isOpen: boolean;
  cloudConnected: boolean;
  workspaceId: string;
  sampleCount: number;
  syncBusy: boolean;
  onClose: () => void;
  onPushLocalToCloud: () => Promise<void>;
  onSwitchWorkspace: (nextWorkspaceId: string) => Promise<void>;
  onDownloadBackup: () => void;
}

export function SyncSettingsModal({
  isOpen,
  cloudConnected,
  workspaceId,
  sampleCount,
  syncBusy,
  onClose,
  onPushLocalToCloud,
  onSwitchWorkspace,
  onDownloadBackup,
}: SyncSettingsModalProps) {
  const [copied, setCopied] = useState(false);
  const [workspaceDraft, setWorkspaceDraft] = useState(workspaceId);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (isOpen) {
      setWorkspaceDraft(workspaceId);
      setFormError('');
      setCopied(false);
    }
  }, [isOpen, workspaceId]);

  if (!isOpen) return null;

  const copyWorkspaceId = async () => {
    try {
      await navigator.clipboard.writeText(workspaceId);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard errors in restricted frames
    }
  };

  const handleWorkspaceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = sanitizeWorkspaceId(workspaceDraft);
    if (!/^dekko_[a-zA-Z0-9_-]+$/.test(cleaned)) {
      setFormError('Enter a valid Workspace ID (letters, numbers, hyphens, or underscores).');
      return;
    }
    setFormError('');
    try {
      await onSwitchWorkspace(cleaned);
      setWorkspaceDraft(cleaned);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to switch workspace.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="sync-modal-title"
      className="fixed inset-0 z-50 bg-slate-950/35 dark:bg-slate-950/60 backdrop-blur-md flex items-center justify-center p-4"
    >
      <div className="liquid-modal rounded-3xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6">
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-900/8 dark:border-white/10">
          <div className="flex items-center gap-2.5">
            <Cloud className="w-5 h-5 text-slate-700 dark:text-slate-200" aria-hidden="true" />
            <div>
              <h2 id="sync-modal-title" className="text-base font-bold text-slate-900 dark:text-slate-50">
                Real-Time Team Cloud Sync
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                Automatic Firebase Firestore sync across all team devices—no account login required.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sync settings"
            className="liquid-btn p-1.5 rounded-full text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-900/5 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          <div className="liquid-tile rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    cloudConnected ? 'bg-emerald-500' : 'bg-amber-500'
                  }`}
                  aria-hidden="true"
                />
                <span
                  className={`text-xs font-semibold ${
                    cloudConnected
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-amber-700 dark:text-amber-400'
                  }`}
                >
                  {cloudConnected ? 'Firebase Live Sync Active' : 'Connecting to Firebase...'}
                </span>
              </div>
              <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                {FIREBASE_PROJECT_ID}
              </span>
            </div>

            <div className="rounded-xl bg-white/60 dark:bg-slate-900/50 border border-slate-900/8 dark:border-white/10 px-3.5 py-2.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Active Shared Workspace
                </div>
                <div className="text-xs font-mono font-semibold text-slate-900 dark:text-slate-100 mt-0.5 truncate">
                  {workspaceId}
                </div>
              </div>
              <button
                type="button"
                onClick={() => void copyWorkspaceId()}
                aria-label="Copy workspace ID"
                className="liquid-btn inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border border-slate-900/10 dark:border-white/15 bg-white/80 dark:bg-white/10 text-slate-700 dark:text-slate-200 shrink-0 cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy ID</span>
                  </>
                )}
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="text-xs text-slate-600 dark:text-slate-300">
                Synced samples in workspace:{' '}
                <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-50">
                  {sampleCount}
                </strong>
              </span>
              <button
                type="button"
                disabled={syncBusy}
                onClick={() => void onPushLocalToCloud()}
                className="liquid-btn inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold border border-slate-900/12 dark:border-white/15 bg-white/80 dark:bg-white/10 text-slate-800 dark:text-slate-100 hover:bg-white dark:hover:bg-white/15 disabled:opacity-60 cursor-pointer"
              >
                <UploadCloud className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{syncBusy ? 'Syncing...' : 'Push Current Samples to Cloud'}</span>
              </button>
            </div>
          </div>

          <form onSubmit={handleWorkspaceSubmit} className="liquid-tile rounded-2xl p-4 space-y-2.5">
            <label
              htmlFor="shared-workspace-id"
              className="block text-xs font-semibold text-slate-900 dark:text-slate-50"
            >
              Switch Shared Team Workspace ID
            </label>
            <p className="text-[11px] text-slate-600 dark:text-slate-400">
              All teammates using the same Workspace ID see stage updates in real time.
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                id="shared-workspace-id"
                type="text"
                value={workspaceDraft}
                onChange={(e) => {
                  setWorkspaceDraft(e.target.value);
                  if (formError) setFormError('');
                }}
                placeholder="dekko_isho_team"
                className="flex-1 rounded-xl border border-slate-900/12 dark:border-white/15 bg-white/80 dark:bg-slate-900/60 px-3 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
              />
              <button
                type="submit"
                disabled={syncBusy}
                className="liquid-btn px-3.5 py-1.5 rounded-full text-xs font-semibold bg-slate-900/90 dark:bg-white/95 text-white dark:text-slate-950 cursor-pointer"
              >
                Switch Workspace
              </button>
              {workspaceId !== DEFAULT_WORKSPACE_ID && (
                <button
                  type="button"
                  disabled={syncBusy}
                  onClick={() => void onSwitchWorkspace(DEFAULT_WORKSPACE_ID)}
                  className="liquid-btn inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold border border-slate-900/12 dark:border-white/15 bg-white/80 dark:bg-white/10 text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Default</span>
                </button>
              )}
            </div>
            {formError && (
              <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                {formError}
              </p>
            )}
          </form>

          <div className="pt-3 border-t border-slate-900/8 dark:border-white/10 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={onDownloadBackup}
              className="liquid-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold border border-slate-900/10 dark:border-white/15 bg-white/75 dark:bg-white/10 text-slate-700 dark:text-slate-100 hover:bg-white dark:hover:bg-white/15 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Download JSON Backup</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="liquid-btn px-4 py-2 rounded-full text-xs font-semibold border border-slate-900/10 dark:border-white/15 bg-white/75 dark:bg-white/10 text-slate-700 dark:text-slate-100 hover:bg-white dark:hover:bg-white/15 cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
