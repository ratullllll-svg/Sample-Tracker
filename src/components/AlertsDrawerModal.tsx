import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Bell,
  BellOff,
  BellRing,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  RefreshCw,
  Send,
  Smartphone,
  X,
} from 'lucide-react';
import {
  isEmbeddedIframe,
  type NotificationPermissionState,
} from '../utils/pushNotifications';
import {
  SLA_RULE_META,
  type SlaAlert,
  type SlaAlertRuleId,
} from '../utils/slaAlerts';
import { BRANDS } from '../utils/samplingDomain';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface AlertsDrawerModalProps {
  isOpen: boolean;
  alerts: SlaAlert[];
  pushPermission: NotificationPermissionState;
  pushEnabled: boolean;
  onClose: () => void;
  onEnablePush: () => Promise<void>;
  onRecheckPermission: () => void;
  onTogglePushEnabled: (enabled: boolean) => void;
  onSendTestPush: () => Promise<void>;
  onJumpToSample: (alert: SlaAlert) => void;
}

const RULE_ORDER: SlaAlertRuleId[] = [
  'due_date_over',
  'shrinkage_overdue',
  'cutting_overdue',
  'sewing_input_overdue',
  'wash_receive_overdue',
];

export function AlertsDrawerModal({
  isOpen,
  alerts,
  pushPermission,
  pushEnabled,
  onClose,
  onEnablePush,
  onRecheckPermission,
  onTogglePushEnabled,
  onSendTestPush,
  onJumpToSample,
}: AlertsDrawerModalProps) {
  const [ruleFilter, setRuleFilter] = useState<'all' | SlaAlertRuleId>('all');
  const [showIosGuide, setShowIosGuide] = useState(false);
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const embedded = useMemo(() => isEmbeddedIframe(), []);

  const countsByRule = useMemo(() => {
    const counts: Record<SlaAlertRuleId, number> = {
      due_date_over: 0,
      shrinkage_overdue: 0,
      cutting_overdue: 0,
      sewing_input_overdue: 0,
      wash_receive_overdue: 0,
    };
    for (const a of alerts) {
      counts[a.ruleId]++;
    }
    return counts;
  }, [alerts]);

  const filteredAlerts = useMemo(() => {
    if (ruleFilter === 'all') return alerts;
    return alerts.filter((a) => a.ruleId === ruleFilter);
  }, [alerts, ruleFilter]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="sla-alerts-title"
      data-testid="sla-alerts-modal"
      className="fixed inset-0 z-50 bg-slate-950/45 dark:bg-slate-950/70 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="liquid-modal rounded-t-3xl sm:rounded-3xl w-full max-w-2xl max-h-[90vh] sm:max-h-[88vh] flex flex-col overflow-hidden pb-[env(safe-area-inset-bottom)]">
        <div className="px-4 sm:px-5 py-4 border-b border-slate-900/8 dark:border-white/10 flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-start gap-3 min-w-0">
            <span
              className={`p-2 rounded-2xl shrink-0 ${
                alerts.length > 0
                  ? 'bg-rose-500/12 text-rose-700 dark:text-rose-300'
                  : 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
              }`}
            >
              {alerts.length > 0 ? (
                <BellRing className="w-5 h-5" aria-hidden="true" />
              ) : (
                <Bell className="w-5 h-5" aria-hidden="true" />
              )}
            </span>
            <div className="min-w-0">
              <h2
                id="sla-alerts-title"
                className="text-base font-bold text-slate-900 dark:text-slate-50 tracking-tight"
              >
                SLA Alerts &amp; Push Notifications
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                {alerts.length > 0
                  ? `${alerts.length} active alert${alerts.length === 1 ? '' : 's'} · General Sampling (all 5 rules) & Proto / GLL, LF & MS (Wash >2d only)`
                  : 'All monitored samples are within SLA timelines'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close alerts panel"
            className="liquid-btn min-w-[38px] min-h-[38px] inline-flex items-center justify-center rounded-full text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-900/5 dark:hover:bg-white/10 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="px-4 sm:px-5 py-3 border-b border-slate-900/8 dark:border-white/10 bg-white/40 dark:bg-white/[0.03] space-y-2.5 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              {pushPermission === 'granted' && pushEnabled ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  <BellRing className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Phone &amp; Browser Push Active</span>
                </span>
              ) : pushPermission === 'denied' && embedded ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
                  <Bell className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Open in a full browser tab to enable push</span>
                </span>
              ) : pushPermission === 'denied' ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700 dark:text-rose-400">
                  <BellOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Notifications blocked in browser settings</span>
                </span>
              ) : pushPermission === 'unsupported' ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400">
                  <BellOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>In-app alerts active (Push unsupported in this browser)</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                  <Bell className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Enable push alerts for overdue stages</span>
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {pushPermission === 'granted' ? (
                <>
                  <button
                    type="button"
                    onClick={() => onTogglePushEnabled(!pushEnabled)}
                    className="liquid-btn min-h-[36px] px-3 py-1.5 rounded-full text-xs font-semibold border border-slate-900/12 dark:border-white/15 bg-white/80 dark:bg-white/10 text-slate-800 dark:text-slate-100 cursor-pointer"
                  >
                    {pushEnabled ? 'Mute Push' : 'Resume Push'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void onSendTestPush()}
                    className="liquid-btn min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-slate-900/90 dark:bg-white/95 text-white dark:text-slate-950 cursor-pointer"
                  >
                    <Send className="w-3 h-3" aria-hidden="true" />
                    <span>Test Push</span>
                  </button>
                </>
              ) : pushPermission === 'denied' && embedded ? (
                <a
                  href={typeof window !== 'undefined' ? window.location.href : './'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="liquid-btn min-h-[36px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold bg-slate-900/90 dark:bg-white/95 text-white dark:text-slate-950 shadow-xs"
                >
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Open Full Tab</span>
                </a>
              ) : pushPermission === 'denied' ? (
                <button
                  type="button"
                  onClick={onRecheckPermission}
                  className="liquid-btn min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border border-slate-900/12 dark:border-white/15 bg-white/85 dark:bg-white/10 text-slate-800 dark:text-slate-100 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Check Again</span>
                </button>
              ) : pushPermission !== 'unsupported' ? (
                <button
                  type="button"
                  onClick={() => void onEnablePush()}
                  data-testid="enable-push-btn"
                  className="liquid-btn min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold bg-slate-900/90 dark:bg-white/95 text-white dark:text-slate-950 shadow-xs cursor-pointer"
                >
                  <BellRing className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Enable Push Notifications</span>
                </button>
              ) : null}
            </div>
          </div>

          {pushPermission === 'denied' && (
            <div className="rounded-xl px-3 py-2 text-[11px] leading-relaxed bg-white/75 dark:bg-slate-900/55 border border-slate-900/8 dark:border-white/10 text-slate-600 dark:text-slate-300">
              {embedded ? (
                <>
                  Browser security disables push prompts inside preview frames. Open this app in its
                  own browser tab (or your deployed GitHub Pages link on your phone), then tap{' '}
                  <strong>Enable Push Notifications</strong>.
                </>
              ) : (
                <>
                  <strong>How to enable:</strong> Tap the{' '}
                  <strong>tune / lock icon</strong> next to the website URL →{' '}
                  <strong>Site Settings / Permissions</strong> →{' '}
                  <strong>Notifications → Allow</strong>, then tap <strong>Check Again</strong>.
                </>
              )}
            </div>
          )}

          {!isInstalled && (isInstallable || isIOS) && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-900/6 dark:border-white/8">
              <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                <Smartphone className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Install Dekko Track on your phone home screen for native alerts</span>
              </span>
              {isInstallable ? (
                <button
                  type="button"
                  onClick={() => void install()}
                  className="liquid-btn min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border border-slate-900/12 dark:border-white/15 bg-white/85 dark:bg-white/10 text-slate-800 dark:text-slate-100 cursor-pointer"
                >
                  <Download className="w-3 h-3" aria-hidden="true" />
                  <span>Install App</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowIosGuide((v) => !v)}
                  className="liquid-btn min-h-[34px] px-3 py-1 rounded-full text-xs font-semibold border border-slate-900/12 dark:border-white/15 bg-white/85 dark:bg-white/10 text-slate-800 dark:text-slate-100 cursor-pointer"
                >
                  {showIosGuide ? 'Hide iOS Steps' : 'How to Install on iPhone'}
                </button>
              )}
              {showIosGuide && (
                <p className="w-full text-[11px] text-slate-600 dark:text-slate-300 bg-white/70 dark:bg-slate-900/60 rounded-xl px-3 py-2 border border-slate-900/8 dark:border-white/10">
                  In Safari, tap <strong>Share</strong> then tap{' '}
                  <strong>Add to Home Screen</strong>. Open Dekko Track from your Home Screen to
                  enable iOS push notifications.
                </p>
              )}
            </div>
          )}

          <div className="flex flex-nowrap sm:flex-wrap items-center gap-1.5 overflow-x-auto no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0 pt-1">
            <button
              type="button"
              onClick={() => setRuleFilter('all')}
              className={`liquid-btn min-h-[34px] px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                ruleFilter === 'all'
                  ? 'bg-slate-900/90 dark:bg-white/95 text-white dark:text-slate-950'
                  : 'bg-white/75 dark:bg-white/10 text-slate-700 dark:text-slate-200 border border-slate-900/10 dark:border-white/12'
              }`}
            >
              All ({alerts.length})
            </button>
            {RULE_ORDER.map((ruleId) => {
              const count = countsByRule[ruleId];
              const isActive = ruleFilter === ruleId;
              return (
                <button
                  key={ruleId}
                  type="button"
                  onClick={() => setRuleFilter(ruleId)}
                  className={`liquid-btn min-h-[34px] px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'bg-slate-900/90 dark:bg-white/95 text-white dark:text-slate-950'
                      : count > 0
                        ? 'bg-rose-500/10 dark:bg-rose-400/12 text-rose-800 dark:text-rose-200 border border-rose-500/25'
                        : 'bg-white/60 dark:bg-white/5 text-slate-500 dark:text-slate-400 border border-slate-900/8 dark:border-white/10'
                  }`}
                >
                  {SLA_RULE_META[ruleId].shortLabel} ({count})
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-2.5">
          {filteredAlerts.length === 0 ? (
            <div className="py-8 text-center space-y-3">
              <div className="inline-flex items-center justify-center w-11 h-11 rounded-2xl bg-emerald-500/12 text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
              </div>
              <div>
                <p className="text-sm font-bold text-slate-900 dark:text-slate-50">
                  {ruleFilter === 'all'
                    ? 'No Overdue Alerts Right Now'
                    : `No ${SLA_RULE_META[ruleFilter].shortLabel} Alerts`}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 max-w-md mx-auto">
                  General Sampling (Levi’s, Orbico, Liverpool) monitors all 5 rules; Proto &amp;
                  GLL, LF &amp; MS monitor Wash Received (&gt;2d) only.
                </p>
              </div>
              <div className="text-left max-w-md mx-auto liquid-tile rounded-2xl p-3.5 space-y-2 text-[11px] text-slate-600 dark:text-slate-300">
                <div className="font-semibold text-slate-800 dark:text-slate-100 mb-1">
                  Monitored Automatic Alert Rules:
                </div>
                {RULE_ORDER.map((ruleId) => (
                  <div key={ruleId} className="flex items-start gap-2">
                    <Clock className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0" aria-hidden="true" />
                    <div className="min-w-0">
                      <div>{SLA_RULE_META[ruleId].description}</div>
                      <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                        Scope: {SLA_RULE_META[ruleId].scopeLabel}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            filteredAlerts.map((alert) => {
              const brandName = BRANDS[alert.brand].name;
              const catName =
                BRANDS[alert.brand].categories.find((c) => c.id === alert.category)?.name ||
                alert.category;
              return (
                <div
                  key={alert.id}
                  data-testid={`sla-alert-item-${alert.ruleId}`}
                  className={`liquid-tile rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    alert.severity === 'critical'
                      ? 'border-rose-500/35 bg-rose-500/[0.06] dark:bg-rose-500/[0.10]'
                      : 'border-amber-500/35 bg-amber-500/[0.06] dark:bg-amber-500/[0.09]'
                  }`}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide ${
                          alert.severity === 'critical'
                            ? 'bg-rose-600 text-white'
                            : 'bg-amber-500 text-slate-950'
                        }`}
                      >
                        <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                        {alert.ruleShortLabel}
                      </span>
                      <span className="font-mono text-xs font-bold text-slate-900 dark:text-slate-50">
                        {alert.pc9}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {brandName} · {catName}
                      </span>
                    </div>
                    <p className="text-xs text-slate-700 dark:text-slate-200 leading-snug">
                      {alert.message}
                    </p>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {alert.color}
                      {alert.merchandiser ? ` · Merch: ${alert.merchandiser}` : ''}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onJumpToSample(alert)}
                    className="liquid-btn min-h-[38px] inline-flex items-center justify-center gap-1 px-3.5 py-1.5 rounded-full text-xs font-semibold bg-white/85 dark:bg-white/12 border border-slate-900/10 dark:border-white/15 text-slate-900 dark:text-white hover:bg-white dark:hover:bg-white/20 shrink-0 cursor-pointer"
                  >
                    <span>Open Sample</span>
                    <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
