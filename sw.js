// Keeps the app working offline. Bump VERSION when files change.
const VERSION = 'lectio-v4';
const FILES = ['./', 'index.html', 'config.js', 'manifest.json', 'plan.json', 'web.json', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'vendor/supabase.js', 'pt/', 'pt/index.html', 'pt/manifest.json', 'pt/plan.json', 'pt/biblia.json'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k))))); self.clients.claim(); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  // Network first for the page so updates show up; cache first for the rest.
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(VERSION).then(x => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request).then(m => m || caches.match(new URL(e.request.url).pathname.includes('/pt/') ? 'pt/index.html' : 'index.html'))));
  } else {
    e.respondWith(caches.match(e.request).then(m => m || fetch(e.request)));
  }
});
