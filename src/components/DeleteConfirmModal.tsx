import { AlertTriangle } from 'lucide-react';
import type { SampleItem } from '../types/sampling';

interface DeleteConfirmModalProps {
  item: SampleItem | null;
  onCancel: () => void;
  onConfirm: (id: string) => void;
}

export function DeleteConfirmModal({
  item,
  onCancel,
  onConfirm,
}: DeleteConfirmModalProps) {
  if (!item) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-sample-title"
      className="fixed inset-0 z-50 bg-slate-950/35 dark:bg-slate-950/60 backdrop-blur-md flex items-center justify-center p-4"
    >
      <div className="liquid-modal rounded-3xl w-full max-w-sm p-6">
        <div className="flex items-start gap-3">
          <div className="p-2 rounded-xl bg-rose-500/12 text-rose-700 dark:text-rose-400 shrink-0">
            <AlertTriangle className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <h2 id="delete-sample-title" className="text-sm font-bold text-slate-900 dark:text-slate-50">
              Delete sample {item.pc9}?
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
              This removes <span className="font-mono font-medium text-slate-800 dark:text-slate-200">{item.pc9}</span> ({item.color}) and its stage history from this tracker.
            </p>
          </div>
        </div>

        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="liquid-btn px-3.5 py-2 rounded-full text-xs font-semibold border border-slate-900/10 dark:border-white/15 bg-white/75 dark:bg-white/10 text-slate-700 dark:text-slate-100 hover:bg-white dark:hover:bg-white/15 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onConfirm(item.id)}
            className="liquid-btn px-3.5 py-2 rounded-full text-xs font-semibold bg-rose-600 text-white hover:bg-rose-700 shadow-xs cursor-pointer"
          >
            Delete Sample
          </button>
        </div>
      </div>
    </div>
  );
}
