import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Download, ExternalLink, Mail, Send, X } from 'lucide-react';
import type { BrandId, CategoryId, SampleItem } from '../types/sampling';
import {
  buildDailyOutlookSummaryReport,
  buildMailtoHref,
  buildOutlookEmlDraft,
  buildOutlookWebComposeHref,
  DEFAULT_OUTLOOK_SENDER,
  parseRecipientEmails,
  type OutlookLaunchMode,
} from '../utils/outlookSummary';
import { BRANDS } from '../utils/samplingDomain';

const OUTLOOK_TO_KEY = 'dekko_outlook_to_v1';
const OUTLOOK_CC_KEY = 'dekko_outlook_cc_v1';
const OUTLOOK_SENDER_KEY = 'dekko_outlook_sender_v1';
const OUTLOOK_MODE_KEY = 'dekko_outlook_mode_v1';

interface OutlookSummaryModalProps {
  isOpen: boolean;
  items: SampleItem[];
  brand: BrandId;
  category: CategoryId;
  categoryName: string;
  filterLabel?: string | null;
  nowMs: number;
  onClose: () => void;
  onSummaryPushed: (recipients: string[], mode: OutlookLaunchMode, todayUpdatedCount: number) => void;
}

const INPUT_CLS =
  'w-full rounded-xl border border-slate-900/12 dark:border-white/15 bg-white/85 dark:bg-slate-900/65 px-3 py-2 sm:py-1.5 text-sm sm:text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-900';

function loadStored(key: string, fallback = ''): string {
  try {
    return window.localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

function saveStored(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota errors
  }
}

function triggerAnchorNavigation(href: string, openInNewTab: boolean, downloadName?: string): void {
  const link = document.createElement('a');
  link.href = href;
  if (downloadName) {
    link.download = downloadName;
  } else if (openInNewTab) {
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
  }
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export function OutlookSummaryModal({
  isOpen,
  items,
  brand,
  category,
  categoryName,
  filterLabel = null,
  nowMs,
  onClose,
  onSummaryPushed,
}: OutlookSummaryModalProps) {
  const [senderEmail, setSenderEmail] = useState<string>(
    () => loadStored(OUTLOOK_SENDER_KEY, DEFAULT_OUTLOOK_SENDER) || DEFAULT_OUTLOOK_SENDER,
  );
  const [toRaw, setToRaw] = useState<string>(() => loadStored(OUTLOOK_TO_KEY, ''));
  const [ccRaw, setCcRaw] = useState<string>(() => loadStored(OUTLOOK_CC_KEY, ''));
  const [launchMode, setLaunchMode] = useState<OutlookLaunchMode>(() => {
    const saved = loadStored(OUTLOOK_MODE_KEY, 'mailto');
    if (saved === 'outlook_web' || saved === 'eml_draft') return saved;
    return 'mailto';
  });
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setError('');
      setCopied(false);
    }
  }, [isOpen]);

  const brandName = BRANDS[brand].name;

  const report = useMemo(() => {
    if (!isOpen) return null;
    return buildDailyOutlookSummaryReport({
      items,
      brandName,
      category,
      categoryName,
      filterLabel,
      senderEmail,
      nowMs,
    });
  }, [isOpen, items, brandName, category, categoryName, filterLabel, senderEmail, nowMs]);

  if (!isOpen || !report) return null;

  const keySummaryPreview = report.overallMetrics.filter((m) =>
    [
      'Total PC9',
      'Cutting Complete',
      'Cutting Pending',
      'Sewing Complete',
      'Sewing Pending',
      'Wash Receive',
      'In Finishing',
      'Ready to sent',
    ].includes(m.label),
  );

  const handleCopySummary = async () => {
    try {
      await navigator.clipboard.writeText(report.plainTextFull);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures in restricted browser contexts
    }
  };

  const handlePushToOutlook = async (e: React.FormEvent) => {
    e.preventDefault();
    const toParsed = parseRecipientEmails(toRaw);
    if (toParsed.valid.length === 0) {
      setError('Enter at least one valid recipient email address in "To".');
      return;
    }
    if (toParsed.invalid.length > 0) {
      setError(`Invalid email address in "To": ${toParsed.invalid.join(', ')}`);
      return;
    }

    const ccParsed = parseRecipientEmails(ccRaw);
    if (ccParsed.invalid.length > 0) {
      setError(`Invalid email address in "CC": ${ccParsed.invalid.join(', ')}`);
      return;
    }

    const cleanSender = senderEmail.trim() || DEFAULT_OUTLOOK_SENDER;
    setError('');
    saveStored(OUTLOOK_TO_KEY, toRaw.trim());
    saveStored(OUTLOOK_CC_KEY, ccRaw.trim());
    saveStored(OUTLOOK_SENDER_KEY, cleanSender);
    saveStored(OUTLOOK_MODE_KEY, launchMode);

    try {
      await navigator.clipboard.writeText(report.plainTextFull);
    } catch {
      // Best-effort clipboard copy
    }

    if (launchMode === 'mailto') {
      const href = buildMailtoHref({
        to: toParsed.valid,
        cc: ccParsed.valid,
        subject: report.subject,
        body: report.plainTextCompact,
      });
      triggerAnchorNavigation(href, false);
    } else if (launchMode === 'outlook_web') {
      const href = buildOutlookWebComposeHref({
        to: toParsed.valid,
        cc: ccParsed.valid,
        subject: report.subject,
        body: report.plainTextCompact,
      });
      triggerAnchorNavigation(href, true);
    } else {
      const eml = buildOutlookEmlDraft({
        from: cleanSender,
        to: toParsed.valid,
        cc: ccParsed.valid,
        subject: report.subject,
        htmlBody: report.htmlBody,
      });
      const blob = new Blob([eml], { type: 'message/rfc822;charset=utf-8' });
      const blobUrl = URL.createObjectURL(blob);
      const safeDate = report.dateLabel.replace(/\s+/g, '-');
      triggerAnchorNavigation(
        blobUrl,
        false,
        `Dekko-${category === 'gll_lf_ms' ? 'GLL-LF-MS' : 'CS-SMS'}-Summary-${safeDate}.eml`,
      );
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 2500);
    }

    onSummaryPushed(toParsed.valid, launchMode, report.todayUpdatedCount);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="outlook-summary-title"
      data-testid="outlook-summary-modal"
      className="fixed inset-0 z-50 bg-slate-950/55 dark:bg-slate-950/75 flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="liquid-modal rounded-t-3xl sm:rounded-3xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden pb-[env(safe-area-inset-bottom)]">
        <div className="px-5 py-4 border-b border-slate-900/8 dark:border-white/10 flex items-start justify-between gap-4 shrink-0">
          <div className="flex items-start gap-2.5 min-w-0">
            <span className="p-2 rounded-2xl bg-sky-500/12 text-sky-700 dark:text-sky-300 shrink-0">
              <Mail className="w-4 h-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2
                id="outlook-summary-title"
                className="text-base font-bold text-slate-900 dark:text-slate-50 tracking-tight"
              >
                Outlook Daily Summary Mail
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 truncate">
                {report.scopeLabel} · {report.todayUpdatedCount} updated today · {report.totalSamples} tracked
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Outlook daily summary dialog"
            className="liquid-btn p-1.5 rounded-full text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-900/5 dark:hover:bg-white/10 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handlePushToOutlook} noValidate className="flex-1 overflow-y-auto p-5 space-y-4">
          {error && (
            <div
              role="alert"
              data-testid="outlook-summary-error"
              className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-300"
            >
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="outlook-sender-input"
                className="block text-xs font-semibold text-slate-800 dark:text-slate-100 mb-1"
              >
                From (Outlook Account)
              </label>
              <input
                id="outlook-sender-input"
                data-testid="outlook-sender-input"
                type="email"
                value={senderEmail}
                onChange={(e) => setSenderEmail(e.target.value)}
                className={`${INPUT_CLS} font-mono`}
              />
            </div>

            <div>
              <label
                htmlFor="outlook-launch-mode"
                className="block text-xs font-semibold text-slate-800 dark:text-slate-100 mb-1"
              >
                Outlook Send Option
              </label>
              <select
                id="outlook-launch-mode"
                data-testid="outlook-launch-mode"
                value={launchMode}
                onChange={(e) => setLaunchMode(e.target.value as OutlookLaunchMode)}
                className={INPUT_CLS}
              >
                <option value="mailto">Outlook Desktop App (Auto-Compose)</option>
                <option value="outlook_web">Outlook Web (Microsoft 365)</option>
                <option value="eml_draft">Download Rich Table Draft (.eml)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="outlook-to-input"
                className="block text-xs font-semibold text-slate-800 dark:text-slate-100 mb-1"
              >
                To (Recipient Email Address) *
              </label>
              <input
                id="outlook-to-input"
                data-testid="outlook-to-input"
                type="text"
                value={toRaw}
                onChange={(e) => {
                  setToRaw(e.target.value);
                  if (error) setError('');
                }}
                placeholder="e.g. buyer@brand.com, merch@dekkoisho.com"
                className={INPUT_CLS}
              />
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                Separate multiple emails with commas or semicolons. Saved for daily use.
              </p>
            </div>

            <div>
              <label
                htmlFor="outlook-cc-input"
                className="block text-xs font-semibold text-slate-800 dark:text-slate-100 mb-1"
              >
                CC (Optional)
              </label>
              <input
                id="outlook-cc-input"
                data-testid="outlook-cc-input"
                type="text"
                value={ccRaw}
                onChange={(e) => {
                  setCcRaw(e.target.value);
                  if (error) setError('');
                }}
                placeholder="e.g. teamlead@dekkoisho.com"
                className={INPUT_CLS}
              />
            </div>
          </div>

          <div className="liquid-tile rounded-2xl p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-slate-900 dark:text-slate-50">
                Today&apos;s Production Summary Preview ({report.dateLabel})
              </div>
              <span className="font-mono tabular-nums text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                {report.todayUpdatedCount} PC9 updated today
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {keySummaryPreview.map((metric) => (
                <div
                  key={metric.label}
                  className="rounded-xl bg-white/70 dark:bg-slate-900/50 border border-slate-900/8 dark:border-white/10 px-2.5 py-1.5 flex items-center justify-between gap-2"
                >
                  <span className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                    {metric.label}
                  </span>
                  <span className="font-mono tabular-nums text-xs font-bold text-slate-900 dark:text-slate-50 shrink-0">
                    {metric.val}
                  </span>
                </div>
              ))}
            </div>

            <div className="pt-1">
              <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Subject: <span className="font-normal text-slate-800 dark:text-slate-100">{report.subject}</span>
              </div>
              <pre
                data-testid="outlook-summary-preview"
                className="max-h-40 overflow-y-auto rounded-xl bg-white/80 dark:bg-slate-950/60 border border-slate-900/8 dark:border-white/10 p-2.5 text-[11px] font-mono text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed"
              >
                {report.plainTextFull}
              </pre>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-900/8 dark:border-white/10 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => void handleCopySummary()}
              data-testid="outlook-copy-btn"
              className="liquid-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold border border-slate-900/10 dark:border-white/15 bg-white/75 dark:bg-white/10 text-slate-700 dark:text-slate-100 hover:bg-white dark:hover:bg-white/15 cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  <span>Copied Full Summary</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Copy Summary</span>
                </>
              )}
            </button>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="liquid-btn px-4 py-2 rounded-full text-xs font-semibold border border-slate-900/10 dark:border-white/15 bg-white/75 dark:bg-white/10 text-slate-700 dark:text-slate-100 hover:bg-white dark:hover:bg-white/15 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                data-testid="outlook-send-btn"
                className="liquid-btn inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold bg-sky-700 hover:bg-sky-600 dark:bg-sky-500 dark:hover:bg-sky-400 text-white shadow-sm cursor-pointer"
              >
                {launchMode === 'eml_draft' ? (
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                ) : launchMode === 'outlook_web' ? (
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Send className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>Push Today Summary &amp; Open Outlook</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
