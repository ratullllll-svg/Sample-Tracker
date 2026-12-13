import { useRef, useState } from 'react';
import { FileSpreadsheet, UploadCloud, X } from 'lucide-react';

interface UploadRequisitionPanelProps {
  isOpen: boolean;
  onClose: () => void;
  onFileSelected: (file: File) => void;
  onDownloadTemplate: () => void;
}

export function UploadRequisitionPanel({
  isOpen,
  onClose,
  onFileSelected,
  onDownloadTemplate,
}: UploadRequisitionPanelProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  if (!isOpen) return null;

  const handleFiles = (files: FileList | null) => {
    const file = files?.[0];
    if (file) {
      onFileSelected(file);
    }
    if (inputRef.current) {
      inputRef.current.value = '';
    }
  };

  return (
    <section
      aria-label="Upload sample requisition Excel"
      className="liquid-surface rounded-2xl p-5"
    >
      <div className="flex items-start justify-between gap-4 mb-4">
        <div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-50">
            Upload Sample Requisition Sheet
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
            Detects Buyer (Levi’s, Orbico, Liverpool), PC5, PC9, Color, Fabric FA Code, and Sample Type to route each row automatically.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close upload panel"
          className="liquid-btn p-1.5 rounded-full text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-900/5 dark:hover:bg-white/10 cursor-pointer"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          handleFiles(e.dataTransfer.files);
        }}
        className={`rounded-2xl border-2 border-dashed p-6 sm:p-8 text-center transition-colors ${
          isDragging
            ? 'border-slate-900 dark:border-white bg-white/70 dark:bg-white/10'
            : 'border-slate-300/90 dark:border-white/15 bg-white/40 dark:bg-white/[0.03] hover:border-slate-400 dark:hover:border-white/25'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".xlsx,.xls,.csv"
          className="sr-only"
          aria-label="Choose Excel or CSV requisition file"
          onChange={(e) => handleFiles(e.target.files)}
        />
        <UploadCloud className="w-8 h-8 text-slate-500 dark:text-slate-300 mx-auto mb-3" aria-hidden="true" />
        <p className="text-sm font-semibold text-slate-900 dark:text-slate-50">
          Drop your Excel requisition sheet here
        </p>
        <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
          Supports .xlsx, .xls, and .csv · Opens a review popup so you can inspect and adjust every row before adding
        </p>
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="liquid-btn inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold bg-slate-900/90 dark:bg-white/95 text-white dark:text-slate-950 hover:bg-slate-900 dark:hover:bg-white shadow-sm cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Select Excel File</span>
          </button>
          <button
            type="button"
            onClick={onDownloadTemplate}
            className="liquid-btn inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold border border-slate-900/10 dark:border-white/15 bg-white/75 dark:bg-white/10 text-slate-700 dark:text-slate-100 hover:bg-white dark:hover:bg-white/15 cursor-pointer whitespace-nowrap"
          >
            <span>Download Sample Template</span>
          </button>
        </div>
      </div>
    </section>
  );
}
