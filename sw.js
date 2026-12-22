/* Service worker Kalkulator CPL – menyimpan aplikasi di perangkat agar bisa dibuka tanpa internet.
 * Nilai mahasiswa TIDAK lewat sini; data tetap di IndexedDB perangkat. */
'use strict';
const VERSION = '3.15-analisis';
const CACHE = 'kalkcpl-' + VERSION;
const ASSETS = [
 "./",
 "app/app.js",
 "app/fonts.css",
 "app/pwa.css",
 "app/pwa.js",
 "app/store.js",
 "app/style.css",
 "fonts/schibsted-grotesk-latin-400-normal.woff2",
 "fonts/schibsted-grotesk-latin-500-normal.woff2",
 "fonts/schibsted-grotesk-latin-600-normal.woff2",
 "fonts/schibsted-grotesk-latin-800-normal.woff2",
 "icons/apple-touch-icon.png",
 "icons/favicon-32.png",
 "icons/icon-192.png",
 "icons/icon-512.png",
 "icons/icon-maskable-512.png",
 "index.html",
 "lib/exceljs.min.js",
 "lib/jspdf.plugin.autotable.min.js",
 "lib/jspdf.umd.min.js",
 "lib/jszip.min.js",
 "lib/pdf.min.js",
 "lib/pdf.worker.min.js",
 "lib/xlsx.full.min.js",
 "manifest.webmanifest"
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' })))));
  // Tidak langsung aktif: halaman yang terbuka diberi tombol "Muat ulang" agar isian tidak terputus.
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('kalkcpl-') && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('message', (e) => { if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting(); });

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      const c = await caches.open(CACHE);
      return (await c.match('index.html')) || fetch(req);
    })());
    return;
  }
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    return (await c.match(req, { ignoreSearch: true })) || fetch(req);
  })());
});
