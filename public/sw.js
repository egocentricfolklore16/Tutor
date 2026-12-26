/* Hyper Tutor Service Worker for PWA & Web Push Notifications */

// The build fills these in (vite-offline-shell.js), so every release gets its own complete set of files.
const VERSION = 'dev';
const APP_FILES = [];

const CACHE_NAME = `hyper-tutor-shell-${VERSION}`;
const PAGE_WAIT_MS = 4000;
const STATIC_ASSETS = [
  '/',
  '/manifest.webmanifest',
  '/logo.svg',
  '/owl/lumo-pointing-small.webp',
  '/owl/lumo-thinking-small.webp',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/maskable-192.png',
  '/icons/badge-72.png'
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      // The page must match its files, so don't take it from the browser's own cache.
      const files = [new Request('/', { cache: 'reload' }), ...STATIC_ASSETS.slice(1), ...APP_FILES];
      return cache.addAll(files).catch((error) => {
        console.error('Unable to precache app shell:', error);
        throw error;
      });
    })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    Promise.all([
      self.clients.claim(),
      caches.keys().then((keys) =>
        Promise.all(
          keys.map((key) => {
            if (key !== CACHE_NAME) {
              return caches.delete(key);
            }
            return null;
          })
        )
      )
    ])
  );
});

// On a connection that lets nothing through, open the saved page instead of waiting for minutes.
async function openPage(request) {
  const network = fetch(request);
  const saved = await caches.match('/');
  if (!saved) return network;
  const wait = new Promise((resolve) => setTimeout(resolve, PAGE_WAIT_MS, saved));
  return Promise.race([network, wait]).catch(() => saved);
}

// Files in /assets have a hash in their name and never change.
async function openAsset(request) {
  return (await caches.match(request)) || fetchAndKeep(request);
}

async function fetchAndKeep(request) {
  const response = await fetch(request);
  // The host answers with the app's page when a file no longer exists. Keeping that would break the file for good.
  const isPage = (response.headers.get('content-type') || '').includes('text/html');
  if (response.status === 200 && response.type === 'basic' && !isPage) {
    const copy = response.clone();
    caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => {});
  }
  return response;
}

// Fetch handler: Never cache Supabase, Groq/AI, or Paystack requests
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // Skip non-GET requests
  if (event.request.method !== 'GET') return;

  // Explicitly NEVER cache API / external service endpoints
  if (
    url.hostname.includes('supabase.co') ||
    url.hostname.includes('groq.com') ||
    url.hostname.includes('paystack.co') ||
    url.pathname.startsWith('/functions/v1') ||
    url.pathname.startsWith('/rest/v1') ||
    url.pathname.startsWith('/auth/v1')
  ) {
    return;
  }

  // Handle navigate / static asset requests
  if (event.request.mode === 'navigate') {
    event.respondWith(openPage(event.request));
    return;
  }

  if (url.origin === self.location.origin && url.pathname.startsWith('/assets/')) {
    event.respondWith(openAsset(event.request));
    return;
  }

  // Network-first with cache fallback for static assets
  event.respondWith(
    fetchAndKeep(event.request).catch(async () => (await caches.match(event.request)) || Response.error())
  );
});

// Push Notification Handler
self.addEventListener('push', (event) => {
  let payload = {
    title: 'Hyper Tutor',
    body: 'You have a new update in Hyper Tutor.',
    url: '/notifications',
    tag: 'general-notification',
    icon: '/icons/icon-192.png',
  };

  if (event.data) {
    try {
      const data = event.data.json();
      payload = {
        title: data.title || payload.title,
        body: data.body || payload.body,
        url: data.url || payload.url,
        tag: data.tag || payload.tag,
        icon: data.icon || payload.icon,
        notificationId: data.notificationId || null,
      };
    } catch {
      try {
        const text = event.data.text();
        if (text) payload.body = text;
      } catch {
        // Fallback
      }
    }
  }

  const options = {
    body: payload.body,
    icon: payload.icon || '/icons/icon-192.png',
    badge: '/icons/badge-72.png',
    tag: payload.tag,
    renotify: true,
    data: {
      url: payload.url,
      notificationId: payload.notificationId,
    },
  };

  event.waitUntil(
    self.registration.showNotification(payload.title, options)
  );
});

// Ask the open app to change page itself, so unsaved study work isn't lost to a reload.
// If the app doesn't answer (still loading, or an older version), load the page instead.
function openInApp(client, url, notificationId) {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => resolve(client.navigate ? client.navigate(url) : undefined), 1000);
    channel.port1.onmessage = () => {
      clearTimeout(timer);
      resolve();
    };
    client.postMessage({ type: 'NAVIGATE_NOTIFICATION', url, notificationId }, [channel.port2]);
  });
}

// Notification Click Handler with Deep Link Focus & Navigation
self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  let targetUrl = event.notification.data?.url || '/notifications';

  try {
    const parsed = new URL(targetUrl, self.location.origin);
    if (parsed.origin !== self.location.origin) {
      targetUrl = '/notifications';
    } else {
      targetUrl = parsed.pathname + parsed.search + parsed.hash;
    }
  } catch {
    targetUrl = '/notifications';
  }

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      // 1. Focus active open window if already open
      for (const client of windowClients) {
        if (client.url.startsWith(self.location.origin) && 'focus' in client) {
          return client.focus().then((focused) => openInApp(focused || client, targetUrl, event.notification.data?.notificationId));
        }
      }
      // 2. Otherwise open a new window
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});

self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        client.postMessage({ type: 'PUSH_SUBSCRIPTION_CHANGE' });
      }
    })
  );
});
