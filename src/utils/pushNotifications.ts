import type { SlaAlert } from './slaAlerts';

const PUSH_ENABLED_KEY = 'dekko_push_alerts_enabled_v1';
const PUSH_SENT_LOG_KEY = 'dekko_push_alerts_sent_v1';

export type NotificationPermissionState = 'granted' | 'denied' | 'default' | 'unsupported';

export function getNotificationPermission(): NotificationPermissionState {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export function isEmbeddedIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function loadPushEnabledPreference(): boolean {
  try {
    const saved = localStorage.getItem(PUSH_ENABLED_KEY);
    if (saved === 'false') return false;
    if (saved === 'true') return true;
  } catch {
    // Ignore storage errors
  }
  return getNotificationPermission() === 'granted';
}

export function savePushEnabledPreference(enabled: boolean): void {
  try {
    localStorage.setItem(PUSH_ENABLED_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage errors
  }
}

export async function registerNotificationServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  try {
    const swUrl = `${import.meta.env.BASE_URL}sw.js`;
    const registration = await navigator.serviceWorker.register(swUrl);
    return registration;
  } catch {
    return null;
  }
}

export async function requestPushNotificationPermission(): Promise<NotificationPermissionState> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    const permission = await Notification.requestPermission();
    if (permission === 'granted') {
      savePushEnabledPreference(true);
      await registerNotificationServiceWorker();
    }
    return permission;
  } catch {
    return getNotificationPermission();
  }
}

async function showSystemNotification(
  title: string,
  body: string,
  tag: string,
  sampleId?: string,
): Promise<boolean> {
  if (getNotificationPermission() !== 'granted') return false;

  const iconUrl = `${import.meta.env.BASE_URL}icons/icon-192.png`;
  const options: NotificationOptions = {
    body,
    tag,
    icon: iconUrl,
    badge: iconUrl,
    data: { sampleId: sampleId || '' },
  };

  try {
    if ('serviceWorker' in navigator) {
      const reg =
        (await navigator.serviceWorker.getRegistration()) ||
        (await registerNotificationServiceWorker());
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, options);
        return true;
      }
    }
  } catch {
    // Fall through to window Notification constructor
  }

  try {
    new Notification(title, options);
    return true;
  } catch {
    return false;
  }
}

function getTodayStamp(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function loadSentTodayKeys(): Set<string> {
  try {
    const raw = localStorage.getItem(PUSH_SENT_LOG_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as { day?: string; keys?: string[] };
    if (parsed.day === getTodayStamp() && Array.isArray(parsed.keys)) {
      return new Set(parsed.keys);
    }
  } catch {
    // Ignore storage errors
  }
  return new Set();
}

function saveSentTodayKeys(keys: Set<string>): void {
  try {
    localStorage.setItem(
      PUSH_SENT_LOG_KEY,
      JSON.stringify({ day: getTodayStamp(), keys: Array.from(keys) }),
    );
  } catch {
    // Ignore storage errors
  }
}

export async function dispatchSlaPushNotifications(
  alerts: SlaAlert[],
  forceAll = false,
): Promise<number> {
  if (alerts.length === 0 || getNotificationPermission() !== 'granted') {
    return 0;
  }

  const sentToday = forceAll ? new Set<string>() : loadSentTodayKeys();
  const pending = alerts.filter((a) => !sentToday.has(a.id));
  if (pending.length === 0) return 0;

  let dispatched = 0;

  if (pending.length <= 3) {
    for (const alert of pending) {
      const ok = await showSystemNotification(
        alert.title,
        alert.message,
        `dekko-sla-${alert.id}`,
        alert.sampleId,
      );
      if (ok) {
        sentToday.add(alert.id);
        dispatched++;
      }
    }
  } else {
    // Bundle cleanly on mobile so the phone isn't flooded with 20 separate notifications
    const topTwo = pending
      .slice(0, 2)
      .map((a) => `${a.pc9} (${a.ruleShortLabel})`)
      .join(', ');
    const remaining = pending.length - 2;
    const ok = await showSystemNotification(
      `Dekko Sampling: ${pending.length} Overdue SLA Alerts`,
      `${topTwo} and ${remaining} more require immediate action.`,
      `dekko-sla-summary-${getTodayStamp()}`,
      pending[0].sampleId,
    );
    if (ok) {
      pending.forEach((a) => sentToday.add(a.id));
      dispatched = pending.length;
    }
  }

  if (dispatched > 0) {
    saveSentTodayKeys(sentToday);
  }
  return dispatched;
}

export async function sendTestPushNotification(activeAlertCount: number): Promise<boolean> {
  const body =
    activeAlertCount > 0
      ? `Push alerts are active. You currently have ${activeAlertCount} overdue SLA alert${activeAlertCount === 1 ? '' : 's'} to review.`
      : 'Push alerts are active. Full SLA rules monitor General Sampling (Levi’s, Orbico, Liverpool), and Wash Receive (>2d) also monitors Proto & GLL, LF & MS.';

  return showSystemNotification(
    'Dekko Isho Sampling Alerts Active',
    body,
    `dekko-sla-test-${Date.now()}`,
  );
}
