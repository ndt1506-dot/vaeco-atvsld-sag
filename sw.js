/* Service Worker – lưu giao diện để mở app khi mất mạng */
const VERSION = 'vaeco-sag-atvsld-v4.20.0';
const ASSETS = [
  './', './index.html', './styles.css', './manifest.webmanifest',
  './js/config.js', './js/lib/db.js', './js/core/quyen.js', './js/core/tien_ich.js', './js/core/ma_ca.js', './js/core/hang_muc.js', './js/core/api.js', './js/core/web_doi.js', './js/core/giao_dien.js', './js/core/dang_nhap.js', './js/core/dieu_huong.js', './js/core/dong_bo.js', './js/core/tai_khoan.js', './js/lib/photo.js', './js/lib/push.js', './js/lib/nhac_ca.js', './js/am-thanh/go.mp3', './js/am-thanh/gap.mp3', './js/lib/giong_noi.js', './js/lib/nghe_offline.js', './js/lib/nghe_worker.js', './js/lib/nghe_may.js', './js/lib/nghe_chon.js', './js/lib/cau_finding.txt', './js/views/info.js', './js/views/san_do.js', './js/views/deploy.js', './js/views/checklist.js', './js/views/assign.js', './js/views/bieu_do.js', './js/views/reports.js', './js/views/admin.js', './js/views/quick.js', './js/lib/doc_xlsx.js', './js/views/phan_lich.js', './js/main.js',
  './img/logo.svg', './img/logo-mark.svg', './icons/favicon-48.png', './img/vae-metal.webp', './img/sag-atvsld-gold.svg', './img/bg-streaks.svg', './js/lib/intro.js', './icons/icon-180.png', './icons/icon-192.png', './icons/icon-512.png', './icons/maskable-512.png', './icons/badge-96.png', './icons/trong-suot-96.png', './icons/gap-192.png',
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
  if (req.method !== 'GET' || url.origin !== self.location.origin) return; // không chạm tới máy chủ Apps Script
  if (url.pathname.endsWith('/ngu_canh.bin')) return; // 3 MB, nghe_worker.js tự lưu trong kho của bộ nghe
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
  e.waitUntil(d.kind ? askApp(d).then((r) => (r.quiet ? null : showNote(d, r.ok))) : showNote(d, false));
});
/* silent chỉ có tác dụng trên máy tính; Android và iPhone luôn kêu tiếng thông báo của máy. */
function showNote(d, silent) {
  const red = d.kind === 'R'; // còn 30 phút hết ca → chấm đỏ + biểu tượng đỏ (web không đổi được màu nền thông báo)
  return self.registration.showNotification((red ? '🔴 ' : '') + (d.title || 'VAECO · SAG & ATVSLĐ'), {
    body: d.body || '', tag: d.tag || undefined, renotify: !!d.tag && !silent, silent, requireInteraction: red,
    // v4.4.2: ô bên phải thông báo (Chrome Android luôn để dành; không có icon thì tự vẽ vòng xám chữ "V") → ảnh trong suốt cho trống
    icon: red ? './icons/gap-192.png' : './icons/trong-suot-96.png', badge: './icons/badge-96.png', lang: 'vi',
    ...(silent || !d.kind ? {} : { vibrate: [60, 80, 60] }),
    data: { url: d.url || './' },
  });
}
/** Hỏi app đang mở: đã tự báo bằng tiếng riêng chưa. quiet = người dùng đang nhìn app nên khỏi hiện thêm (Safari bắt buộc luôn phải hiện). */
async function askApp(d) {
  const list = (await self.clients.matchAll({ type: 'window' })).filter((c) => c.url.startsWith(self.registration.scope));
  const rs = await Promise.all(list.map((c) => new Promise((res) => {
    const ch = new MessageChannel();
    ch.port1.onmessage = (ev) => res(ev.data || {});
    setTimeout(() => res({}), 1000);
    c.postMessage({ type: 'nhac', d }, [ch.port2]);
  })));
  const safari = /iphone|ipad|macintosh/i.test(self.navigator.userAgent) && !/chrome|firefox|edg/i.test(self.navigator.userAgent);
  return { ok: rs.some((r) => r.ok), quiet: !safari && rs.some((r) => r.ok && r.seen) };
}
/* App chạy nền tự tới giờ nhắc (không qua máy chủ) */
self.addEventListener('message', (e) => { if (e.data && e.data.type === 'nhac') e.waitUntil(showNote(e.data.d, !!e.data.silent)); });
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
