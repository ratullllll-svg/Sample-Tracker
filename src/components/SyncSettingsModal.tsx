import { useEffect, useState } from 'react';
import {
  Check,
  Cloud,
  Copy,
  Download,
  LogIn,
  LogOut,
  UploadCloud,
  UserPlus,
  X,
} from 'lucide-react';
import { FIREBASE_PROJECT_ID } from '../firebase';

export interface FirebaseAccountSummary {
  uid: string;
  displayName: string;
  email: string;
}

interface SyncSettingsModalProps {
  isOpen: boolean;
  firebaseUser: FirebaseAccountSummary | null;
  authBusy: boolean;
  workspaceId: string;
  isWorkspaceOwner: boolean;
  localSampleCount: number;
  cloudSampleCount: number;
  syncBusy: boolean;
  onClose: () => void;
  onGoogleSignIn: () => Promise<void>;
  onGoogleSignOut: () => Promise<void>;
  onPushLocalToCloud: () => Promise<void>;
  onSwitchWorkspace: (nextWorkspaceId: string) => Promise<void>;
  onResetPersonalWorkspace: () => Promise<void>;
  onAddTeammate: (teammateUid: string, teammateName: string) => Promise<void>;
  onDownloadBackup: () => void;
}

export function SyncSettingsModal({
  isOpen,
  firebaseUser,
  authBusy,
  workspaceId,
  isWorkspaceOwner,
  localSampleCount,
  cloudSampleCount,
  syncBusy,
  onClose,
  onGoogleSignIn,
  onGoogleSignOut,
  onPushLocalToCloud,
  onSwitchWorkspace,
  onResetPersonalWorkspace,
  onAddTeammate,
  onDownloadBackup,
}: SyncSettingsModalProps) {
  const [copiedField, setCopiedField] = useState<'ws' | 'uid' | null>(null);
  const [joinWorkspaceDraft, setJoinWorkspaceDraft] = useState('');
  const [teammateUid, setTeammateUid] = useState('');
  const [teammateName, setTeammateName] = useState('');
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (isOpen) {
      setJoinWorkspaceDraft('');
      setTeammateUid('');
      setTeammateName('');
      setFormError('');
      setCopiedField(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const copyValue = async (value: string, field: 'ws' | 'uid') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      window.setTimeout(() => setCopiedField(null), 1800);
    } catch {
      // Ignore clipboard permission denials in restricted frames
    }
  };

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = joinWorkspaceDraft.trim();
    if (!cleaned || !/^[a-zA-Z0-9_-]{3,128}$/.test(cleaned)) {
      setFormError('Enter a valid Workspace ID (letters, numbers, hyphens, or underscores).');
      return;
    }
    setFormError('');
    try {
      await onSwitchWorkspace(cleaned);
      setJoinWorkspaceDraft('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to switch workspace.');
    }
  };

  const handleInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const uid = teammateUid.trim();
    const name = teammateName.trim();
    if (!uid || !/^[a-zA-Z0-9_-]{6,128}$/.test(uid)) {
      setFormError('Enter a valid teammate User ID (UID).');
      return;
    }
    setFormError('');
    try {
      await onAddTeammate(uid, name || 'Team Editor');
      setTeammateUid('');
      setTeammateName('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to add teammate.');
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
                Firebase Cloud Sync
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                Real-time Firestore sync across desktops, tablets, and mobile devices.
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
          {!firebaseUser ? (
            <div className="liquid-tile rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-50">
                  Firebase Firestore Ready
                </span>
                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  {FIREBASE_PROJECT_ID}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                You are currently working in local browser mode ({localSampleCount} samples). Sign in with Google to save and sync your sampling tracker live in Firebase Firestore.
              </p>
              <button
                type="button"
                disabled={authBusy}
                onClick={() => void onGoogleSignIn()}
                className="liquid-btn w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full text-xs font-semibold bg-slate-900/90 dark:bg-white/95 text-white dark:text-slate-950 hover:bg-slate-900 dark:hover:bg-white shadow-sm disabled:opacity-60 cursor-pointer"
              >
                <LogIn className="w-4 h-4" aria-hidden="true" />
                <span>{authBusy ? 'Signing in...' : 'Sign in with Google'}</span>
              </button>
            </div>
          ) : (
            <>
              <div className="liquid-tile rounded-2xl p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" aria-hidden="true" />
                      <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                        Connected to Firebase Live
                      </span>
                    </div>
                    <p className="text-sm font-bold text-slate-900 dark:text-slate-50 mt-1 truncate">
                      {firebaseUser.displayName}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {firebaseUser.email}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={() => void onGoogleSignOut()}
                    className="liquid-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold text-rose-700 dark:text-rose-400 border border-rose-500/25 bg-rose-500/10 hover:bg-rose-500/15 shrink-0 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Sign Out</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-slate-900/8 dark:border-white/10">
                  <div className="rounded-xl bg-white/60 dark:bg-slate-900/50 border border-slate-900/8 dark:border-white/10 px-3 py-2">
                    <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Workspace ID
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-1">
                      <span className="text-[11px] font-mono text-slate-800 dark:text-slate-200 truncate">
                        {workspaceId}
                      </span>
                      <button
                        type="button"
                        onClick={() => void copyValue(workspaceId, 'ws')}
                        aria-label="Copy workspace ID"
                        className="text-slate-500 hover:text-slate-900 dark:hover:text-white shrink-0 cursor-pointer"
                      >
                        {copiedField === 'ws' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="rounded-xl bg-white/60 dark:bg-slate-900/50 border border-slate-900/8 dark:border-white/10 px-3 py-2">
                    <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Your User ID (UID)
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-1">
                      <span className="text-[11px] font-mono text-slate-800 dark:text-slate-200 truncate">
                        {firebaseUser.uid}
                      </span>
                      <button
                        type="button"
                        onClick={() => void copyValue(firebaseUser.uid, 'uid')}
                        aria-label="Copy your user ID"
                        className="text-slate-500 hover:text-slate-900 dark:hover:text-white shrink-0 cursor-pointer"
                      >
                        {copiedField === 'uid' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="text-xs text-slate-600 dark:text-slate-300">
                    Cloud samples synced:{' '}
                    <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-50">
                      {cloudSampleCount}
                    </strong>
                  </span>
                  <button
                    type="button"
                    disabled={syncBusy}
                    onClick={() => void onPushLocalToCloud()}
                    className="liquid-btn inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold border border-slate-900/12 dark:border-white/15 bg-white/80 dark:bg-white/10 text-slate-800 dark:text-slate-100 hover:bg-white dark:hover:bg-white/15 disabled:opacity-60 cursor-pointer"
                  >
                    <UploadCloud className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{syncBusy ? 'Syncing...' : 'Sync Starter / Local Samples'}</span>
                  </button>
                </div>
              </div>

              {isWorkspaceOwner && (
                <form
                  onSubmit={handleInviteSubmit}
                  className="liquid-tile rounded-2xl p-4 space-y-2.5"
                >
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-50">
                    <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Grant Teammate Access</span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400">
                    Add a merchandiser by their Firebase User ID so they can open this workspace on their device.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={teammateUid}
                      onChange={(e) => setTeammateUid(e.target.value)}
                      placeholder="Teammate UID"
                      aria-label="Teammate UID"
                      className="rounded-xl border border-slate-900/12 dark:border-white/15 bg-white/80 dark:bg-slate-900/60 px-3 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
                    />
                    <input
                      type="text"
                      value={teammateName}
                      onChange={(e) => setTeammateName(e.target.value)}
                      placeholder="Name (e.g. Sadia)"
                      aria-label="Teammate name"
                      className="rounded-xl border border-slate-900/12 dark:border-white/15 bg-white/80 dark:bg-slate-900/60 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={syncBusy}
                    className="liquid-btn px-3.5 py-1.5 rounded-full text-xs font-semibold bg-slate-900/90 dark:bg-white/95 text-white dark:text-slate-950 disabled:opacity-60 cursor-pointer"
                  >
                    Add Editor
                  </button>
                </form>
              )}

              <form onSubmit={handleJoinSubmit} className="liquid-tile rounded-2xl p-4 space-y-2.5">
                <label
                  htmlFor="join-workspace-id"
                  className="block text-xs font-semibold text-slate-900 dark:text-slate-50"
                >
                  Open Shared Workspace ID
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    id="join-workspace-id"
                    type="text"
                    value={joinWorkspaceDraft}
                    onChange={(e) => {
                      setJoinWorkspaceDraft(e.target.value);
                      if (formError) setFormError('');
                    }}
                    placeholder="dekko_..."
                    className="flex-1 rounded-xl border border-slate-900/12 dark:border-white/15 bg-white/80 dark:bg-slate-900/60 px-3 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
                  />
                  <button
                    type="submit"
                    disabled={syncBusy}
                    className="liquid-btn px-3.5 py-1.5 rounded-full text-xs font-semibold border border-slate-900/12 dark:border-white/15 bg-white/80 dark:bg-white/10 text-slate-800 dark:text-slate-100 cursor-pointer"
                  >
                    Connect
                  </button>
                  {!isWorkspaceOwner && (
                    <button
                      type="button"
                      onClick={() => void onResetPersonalWorkspace()}
                      className="liquid-btn px-3.5 py-1.5 rounded-full text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-900/5 dark:hover:bg-white/10 cursor-pointer"
                    >
                      My Workspace
                    </button>
                  )}
                </div>
              </form>

              {formError && (
                <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                  {formError}
                </p>
              )}
            </>
          )}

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
