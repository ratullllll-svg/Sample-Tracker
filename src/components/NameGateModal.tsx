import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';

interface NameGateModalProps {
  isOpen: boolean;
  initialName: string;
  canDismiss: boolean;
  onConfirm: (name: string) => void;
  onClose: () => void;
}

export function NameGateModal({
  isOpen,
  initialName,
  canDismiss,
  onConfirm,
  onClose,
}: NameGateModalProps) {
  const [name, setName] = useState(initialName);
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setName(initialName);
      setError('');
      setTimeout(() => inputRef.current?.focus(), 40);
    }
  }, [isOpen, initialName]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = name.trim();
    if (!cleaned) {
      setError('Please enter your name before continuing.');
      inputRef.current?.focus();
      return;
    }
    setError('');
    onConfirm(cleaned);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="name-gate-title"
      className="fixed inset-0 z-50 bg-slate-950/35 dark:bg-slate-950/60 backdrop-blur-md flex items-center justify-center p-4"
    >
      <div className="liquid-modal rounded-3xl w-full max-w-md p-6 sm:p-7 relative">
        {canDismiss && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close team member dialog"
            className="liquid-btn absolute top-4 right-4 p-1.5 rounded-full text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-900/5 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        )}

        <div className="flex flex-col items-center text-center mb-6">
          <span className="inline-flex items-center justify-center rounded-2xl bg-white/95 p-2 shadow-sm ring-1 ring-slate-900/5 mb-3">
            <img
              src={`${import.meta.env.BASE_URL}assets/dekko-logo.jpg`}
              alt="Dekko Isho Group"
              referrerPolicy="no-referrer"
              className="h-10 w-auto object-contain rounded-lg"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
          </span>
          <h2 id="name-gate-title" className="text-lg font-bold text-slate-900 dark:text-slate-50">
            Daily Sampling Tracker
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            Enter your name so every stage update records who completed it.
          </p>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div>
            <label
              htmlFor="team-member-name"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5"
            >
              Your Name
            </label>
            <input
              ref={inputRef}
              id="team-member-name"
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError('');
              }}
              placeholder="e.g. Ratul, Sadia, Tanvir"
              className={`w-full rounded-xl border px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-50 placeholder:text-slate-400 dark:placeholder:text-slate-500 transition-colors ${
                error
                  ? 'border-rose-500 bg-rose-500/10'
                  : 'border-slate-900/12 dark:border-white/15 bg-white/80 dark:bg-slate-900/60 focus:bg-white dark:focus:bg-slate-900'
              }`}
            />
            {error && (
              <p role="alert" className="mt-1.5 text-xs font-medium text-rose-600 dark:text-rose-400">
                {error}
              </p>
            )}
          </div>

          <button
            type="submit"
            className="liquid-btn w-full py-2.5 px-4 rounded-full text-sm font-semibold bg-slate-900/90 dark:bg-white/95 text-white dark:text-slate-950 hover:bg-slate-900 dark:hover:bg-white shadow-sm cursor-pointer"
          >
            Enter Tracker
          </button>
        </form>
      </div>
    </div>
  );
}
