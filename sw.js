/* =========================================================
 * Service Worker — منصة الحَسَنَيْن
 * 1) Precache app shell (HTML/CSS/JS/icons) → app opens offline
 * 2) Runtime-cache Mushaf pages fetched from api.quran.com
 *    → any page the user reads once stays available offline
 * 3) Optional bulk "download whole Mushaf" is driven from the
 *    page (mshfDownloadOffline) — it just fetches every page,
 *    and this SW's fetch handler caches each response.
 * ========================================================= */

const SW_VERSION   = 'v11';
const SHELL_CACHE   = `hassanain-shell-${SW_VERSION}`;
// Pages cache keeps its old name on purpose: pages users already downloaded for
// offline reading stay available after this update.
const PAGES_CACHE    = 'hassanain-mushaf-pages-v9';

const APP_SHELL = [
  '/',
  '/index.html',
  '/manifest.json',
  '/css/style.css',
  '/css/auth.css',
  '/css/memorize.css',
  '/css/features.css',
  '/css/pages.css',
  '/css/mushaf.css',
  '/css/icons.css',
  '/css/nav.css',
  '/css/splash.css',
  '/css/home.css',
  '/js/icons.js',
  '/js/auth.js',
  '/js/script.js',
  '/js/memorize.js',
  '/js/features.js',
  '/js/pages.js',
  '/assets/favicon.ico',
  '/assets/favicon-32x32.png',
  '/assets/apple-touch-icon.png',
];

// Requests to this host are individual Mushaf pages — cache them forever
// (text doesn't change), refreshing in the background when online.
const MUSHAF_API_HOST = 'api.quran.com';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then((cache) => cache.addAll(APP_SHELL))
      .catch(() => {}) // don't block install if one asset 404s
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((names) =>
      Promise.all(
        names
          .filter((n) => n !== SHELL_CACHE && n !== PAGES_CACHE)
          .map((n) => caches.delete(n))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // ---- 0) Printed-mushaf pages + fonts (quran-qcf4 on jsDelivr): cache-first ----
  if (url.hostname === 'cdn.jsdelivr.net' && url.pathname.indexOf('/npm/quran-qcf4@') === 0) {
    event.respondWith(
      caches.open(PAGES_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        if (cached) return cached;
        try {
          const res = await fetch(req);
          if (res && res.ok) cache.put(req, res.clone());
          return res;
        } catch (e) {
          return new Response('', { status: 504 });
        }
      })
    );
    return;
  }

  // ---- 1) Mushaf page text from api.quran.com: cache-first, refresh in bg ----
  if (url.hostname === MUSHAF_API_HOST) {
    event.respondWith(
      caches.open(PAGES_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        const network = fetch(req)
          .then((res) => {
            if (res && res.ok) cache.put(req, res.clone());
            return res;
          })
          .catch(() => null);
        // Serve cached instantly if we have it, else wait for network
        return cached || (await network) || new Response(
          JSON.stringify({ verses: [], offline: true }),
          { headers: { 'Content-Type': 'application/json' } }
        );
      })
    );
    return;
  }

  // ---- 2) Same-origin app shell: NETWORK-FIRST, cache only when offline ----
  // Online → always the latest files (so every GitHub/Vercel update shows up at once,
  // with no need to clear anything). Offline → the cached copy keeps the app working.
  if (url.origin === self.location.origin) {
    event.respondWith(
      (async () => {
        try {
          const res = await fetch(req, req.mode === 'navigate' ? undefined : { cache: 'no-cache' });
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(SHELL_CACHE).then((c) => c.put(req, copy));
          }
          return res;
        } catch (e) {
          const cached = await caches.match(req);
          if (cached) return cached;
          if (req.mode === 'navigate') {
            const shell = await caches.match('/index.html');
            if (shell) return shell;
          }
          return new Response('', { status: 504 });
        }
      })()
    );
    return;
  }

  // ---- 3) Everything else (fonts, Firebase, Groq…) → let the network handle it ----
});
