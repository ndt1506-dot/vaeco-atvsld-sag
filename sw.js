/* Service Worker – lưu giao diện để mở app khi mất mạng */
const VERSION = 'vaeco-sag-atvsld-v4.10.0';
/* Thư viện Whisper (~15 MB, cdn.jsdelivr.net, ghim phiên bản) tải cùng mô hình khi mở app (js/lib/nghe_offline.js). Lưu ở cache riêng,
 * tên KHÔNG bắt đầu bằng vaeco-sag-atvsld- để không bị xóa khi đổi phiên bản app (trùng NGHE_CACHE trong js/lib/nghe_offline.js). */
const NGHE_CACHE = 'giong-noi-offline-v1';
const NGHE_CDN = ['https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/', 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.0-dev.20260914-8d85527a0/'];
const ASSETS = [
  './', './index.html', './styles.css', './manifest.webmanifest',
  './js/config.js', './js/lib/db.js', './js/core/quyen.js', './js/core/tien_ich.js', './js/core/ma_ca.js', './js/core/hang_muc.js', './js/core/api.js', './js/core/web_doi.js', './js/core/giao_dien.js', './js/core/dang_nhap.js', './js/core/dieu_huong.js', './js/core/dong_bo.js', './js/core/tai_khoan.js', './js/lib/photo.js', './js/lib/push.js', './js/lib/giong_noi.js', './js/lib/nghe_offline.js', './js/lib/whisper_worker.js', './js/views/info.js', './js/views/deploy.js', './js/views/checklist.js', './js/views/assign.js', './js/views/bieu_do.js', './js/views/reports.js', './js/views/admin.js', './js/views/quick.js', './js/main.js',
  './img/logo.svg', './img/logo-mark.svg', './icons/favicon-48.png', './img/vae-metal.webp', './img/sag-atvsld-gold.svg', './img/bg-streaks.svg', './js/lib/intro.js', './icons/icon-180.png', './icons/icon-192.png', './icons/icon-512.png', './icons/maskable-512.png', './icons/badge-96.png', './icons/trong-suot-96.png',
  './fonts/roboto/roboto-latin-400-normal.woff2', './fonts/roboto/roboto-vietnamese-400-normal.woff2', './fonts/roboto/roboto-latin-500-normal.woff2', './fonts/roboto/roboto-vietnamese-500-normal.woff2', './fonts/roboto/roboto-latin-700-normal.woff2', './fonts/roboto/roboto-vietnamese-700-normal.woff2',
];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('vaeco-sag-atvsld-') && k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method === 'GET' && NGHE_CDN.some((p) => req.url.startsWith(p))) { // thư viện Whisper: lấy từ cache riêng, chưa có thì tải rồi lưu
    e.respondWith(caches.open(NGHE_CACHE).then((c) => c.match(req, { ignoreSearch: true }).then((hit) => hit
      || fetch(req).then((res) => { if (res && res.ok) c.put(req, res.clone()); return res; }))));
    return;
  }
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
    // v4.4.2: ô bên phải thông báo (Chrome Android luôn để dành; không có icon thì tự vẽ vòng xám chữ "V") → ảnh trong suốt cho trống
    icon: './icons/trong-suot-96.png', badge: './icons/badge-96.png', lang: 'vi',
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
