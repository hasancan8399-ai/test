const CACHE_NAME = 'morvia-v2-shell';
const SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './src/styles/tokens.css',
  './src/styles/layout.css',
  './src/styles/components.css',
  './src/main.js',
  './src/core/storage.js',
  './src/core/state.js',
  './src/core/intelligence.js',
  './src/core/audio.js',
  './src/core/kinetics.js',
  './src/core/adapters/storage-adapter.js',
  './src/core/adapters/notification-adapter.js',
  './src/core/adapters/social-adapter.js',
  './src/core/adapters/intelligence-adapter.js',
  './src/i18n/index.js',
  './src/i18n/en.js',
  './src/i18n/tr.js',
  './src/components/icons.js',
  './src/components/horizon-canvas.js',
  './src/components/constellation-canvas.js',
  './src/components/onboarding.js',
  './src/components/modals.js',
  './src/views/now-view.js',
  './src/views/day-view.js',
  './src/views/horizon-view.js',
  './src/views/circle-view.js',
  './src/views/pulse-view.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.all(
        SHELL_ASSETS.map((asset) =>
          fetch(asset, { cache: 'no-cache' })
            .then((res) => (res.ok ? cache.put(asset, res) : null))
            .catch(() => null)
        )
      )
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(req, { cache: 'no-cache' })
      .then((res) => {
        if (res && res.ok) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req).then((cached) => cached || caches.match('./index.html')))
  );
});
