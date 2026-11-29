// 離線快取：網路優先，失敗時用快取（確保更新後立即生效）
const CACHE = 'invest-notebook-v94';
const ASSETS = ['./', './index.html', './styles.css', './app.js', './examples.js', './features.js', './learn.js', './wallet.js', './research.js', './world.js', './timing.js', './signals.js', './retire.js', './watch.js', './insights.js', './valueradar.js', './themes.js', './hub.js', './cloud.js', './entry.js', './nav.js', './layout.js', './bookkeep.js', './budget.js', './manifest.json', './icons/icon-192.png', './icons/icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS))); self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((e.request.mode === 'navigate' ? fetch(e.request) : fetch(e.request, { cache: 'no-cache' })).then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r; })
    .catch(() => caches.match(e.request).then(r => r || caches.match('./index.html'))));
});
