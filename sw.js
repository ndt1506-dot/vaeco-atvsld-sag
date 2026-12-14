/* Service Worker – lưu giao diện để mở app khi mất mạng */
const VERSION = 'vaeco-sag-atvsld-v4.0.0-preview';
const ASSETS = [
  './', './index.html', './styles.css', './manifest.webmanifest',
  './js/config.js', './js/db.js', './js/core.js', './js/photo.js', './js/push.js', './js/info.js', './js/deploy.js', './js/assign.js', './js/reports.js', './js/admin.js', './js/quick.js', './js/main.js',
  './img/logo.svg', './img/logo-mark.svg', './icons/favicon-48.png', './img/vae-metal.webp', './img/sag-atvsld-gold.svg', './img/bg-streaks.svg', './js/intro.js', './icons/icon-180.png', './icons/icon-192.png', './icons/icon-512.png', './icons/maskable-512.png',
  './fonts/roboto/roboto-latin-400-normal.woff2', './fonts/roboto/roboto-vietnamese-400-normal.woff2', './fonts/roboto/roboto-latin-500-normal.woff2', './fonts/roboto/roboto-vietnamese-500-normal.woff2', './fonts/roboto/roboto-latin-700-normal.woff2', './fonts/roboto/roboto-vietnamese-700-normal.woff2',
];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return; // không chạm tới máy chủ Apps Script
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then((res) => { const c = res.clone(); caches.open(VERSION).then((x) => x.put('./index.html', c)); return res; })
      .catch(() => caches.match('./index.html', { ignoreSearch: true })));
    return;
  }
  e.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => {
    const net = fetch(req).then((res) => { if (res && res.ok) { const c = res.clone(); caches.open(VERSION).then((x) => x.put(req, c)); } return res; }).catch(() => hit);
    return hit || net;
  }));
});

/* Thông báo đẩy: lịch ca SAG/ATVSLĐ */
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'VAECO · SAG & ATVSLĐ', {
    body: d.body || '', tag: d.tag || undefined, renotify: !!d.tag,
    icon: './icons/icon-192.png', badge: './icons/icon-192.png', lang: 'vi',
    data: { url: d.url || './' },
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || './', self.registration.scope).href;
  const date = new URL(url).searchParams.get('date');
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    const w = list.find((c) => c.url.startsWith(self.registration.scope));
    if (w) { w.postMessage({ type: 'open-date', date }); return w.focus(); }
    return self.clients.openWindow(url);
  }));
});
