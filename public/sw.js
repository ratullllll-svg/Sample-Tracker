const STATIC_CACHE = 'dekko-static-v2';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== STATIC_CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

// Cache-first only for hashed production assets, icons, and manifest
// so repeat visits on low-budget phones and slow mobile networks load fast.
// Never intercepts dev modules, HTML navigation, or Firestore/API requests.
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }
  if (url.origin !== self.location.origin) return;
  if (
    url.pathname.includes('/@') ||
    url.pathname.includes('/node_modules/') ||
    url.pathname.includes('/src/')
  ) {
    return;
  }
  const isCacheableStatic =
    url.pathname.includes('/assets/') ||
    url.pathname.includes('/icons/') ||
    url.pathname.endsWith('/manifest.webmanifest');
  if (!isCacheableStatic) return;

  event.respondWith(
    caches
      .open(STATIC_CACHE)
      .then((cache) =>
        cache.match(req).then((cached) => {
          if (cached) return cached;
          return fetch(req)
            .then((res) => {
              if (res && res.ok && res.type === 'basic') {
                cache.put(req, res.clone()).catch(() => {});
              }
              return res;
            })
            .catch(() => Response.error());
        }),
      )
      .catch(() => fetch(req).catch(() => Response.error())),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const sampleId = event.notification?.data?.sampleId || '';

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if ('focus' in client) {
            client.postMessage({ type: 'FOCUS_SLA_SAMPLE', sampleId });
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow('./');
        }
        return undefined;
      }),
  );
});
