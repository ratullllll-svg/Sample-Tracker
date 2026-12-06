import { useEffect, useState } from 'react';
import { Cloud, Download, X } from 'lucide-react';

interface SyncSettingsModalProps {
  isOpen: boolean;
  syncUrl: string;
  onClose: () => void;
  onSaveUrl: (url: string) => void;
  onDownloadBackup: () => void;
}

export function SyncSettingsModal({
  isOpen,
  syncUrl,
  onClose,
  onSaveUrl,
  onDownloadBackup,
}: SyncSettingsModalProps) {
  const [urlDraft, setUrlDraft] = useState(syncUrl);
  const [error, setError] = useState('');

  useEffect(() => {
    if (isOpen) {
      setUrlDraft(syncUrl);
      setError('');
    }
  }, [isOpen, syncUrl]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = urlDraft.trim();
    if (cleaned) {
      try {
        const parsed = new URL(cleaned);
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
          setError('Sync URL must start with https:// or http://.');
          return;
        }
      } catch {
        setError('Please enter a valid endpoint URL or leave blank for local sync.');
        return;
      }
    }
    setError('');
    onSaveUrl(cleaned);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="sync-modal-title"
      className="fixed inset-0 z-50 bg-slate-950/35 dark:bg-slate-950/60 backdrop-blur-md flex items-center justify-center p-4"
    >
      <div className="liquid-modal rounded-3xl w-full max-w-lg p-6">
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-900/8 dark:border-white/10">
          <div className="flex items-center gap-2.5">
            <Cloud className="w-5 h-5 text-slate-700 dark:text-slate-200" aria-hidden="true" />
            <div>
              <h2 id="sync-modal-title" className="text-base font-bold text-slate-900 dark:text-slate-50">
                Real-Time Team Sync
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                Multi-tab local sync is always active. Connect an endpoint for multi-device sync.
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

        <form onSubmit={handleSubmit} noValidate className="mt-4 space-y-4">
          <div className="liquid-tile rounded-2xl p-3.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            Changes save immediately to this browser and broadcast live across open tabs. To share across phones and desktops, paste a Firebase Realtime Database JSON URL or Google Apps Script Web App URL below.
          </div>

          <div>
            <label htmlFor="sync-endpoint-url" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
              Cloud Sync Endpoint URL (Optional)
            </label>
            <input
              id="sync-endpoint-url"
              type="url"
              value={urlDraft}
              onChange={(e) => {
                setUrlDraft(e.target.value);
                if (error) setError('');
              }}
              placeholder="https://your-project.firebaseio.com/dekko-sampling.json"
              className="w-full rounded-xl border border-slate-900/12 dark:border-white/15 bg-white/80 dark:bg-slate-900/60 px-3.5 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-900"
            />
            {error && (
              <p role="alert" className="mt-1.5 text-xs font-medium text-rose-600 dark:text-rose-400">
                {error}
              </p>
            )}
          </div>

          <div className="pt-3 border-t border-slate-900/8 dark:border-white/10 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={onDownloadBackup}
              className="liquid-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold border border-slate-900/10 dark:border-white/15 bg-white/75 dark:bg-white/10 text-slate-700 dark:text-slate-100 hover:bg-white dark:hover:bg-white/15 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Download JSON Backup</span>
            </button>

            <div className="flex items-center gap-2">
              {syncUrl && (
                <button
                  type="button"
                  onClick={() => onSaveUrl('')}
                  className="liquid-btn px-3.5 py-2 rounded-full text-xs font-semibold text-rose-700 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                >
                  Disconnect
                </button>
              )}
              <button
                type="submit"
                className="liquid-btn px-4 py-2 rounded-full text-xs font-semibold bg-slate-900/90 dark:bg-white/95 text-white dark:text-slate-950 hover:bg-slate-900 dark:hover:bg-white shadow-sm cursor-pointer"
              >
                Save &amp; Sync
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
