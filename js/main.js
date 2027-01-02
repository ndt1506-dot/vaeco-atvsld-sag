/* Khởi động ứng dụng */
'use strict';

async function enterApp(fresh) {
  showScreen('app');
  renderNet();
  renderNav();
  await refreshCounts();
  const hv = location.hash.slice(1); // mở lại đúng trang đang xem khi tải lại (F5)
  navInit();
  go(S.dep.date && !S.dep.auto ? 'deploy' : navItems().some((n) => n.v === hv) ? hv : defaultView());
  if (navigator.onLine) {
    await pullMaster(false);
    syncNow(false);
  }
  if (fresh) cleanupLocal().catch(() => {});
  setTimeout(() => { if (S.token) pushOnEnter(); }, 1200); // lần đầu trên máy này: màn Bật thông báo; sau đó hộp nhắc 1 ngày/lần nếu chưa bật
  setTimeout(() => { if (S.token) NGHE.auto(); }, 5000); // tải ngầm bộ nghe offline sau khi màn chính đã xong
}

async function boot() {
  try { await DB.open(); } catch (e) {
    document.body.innerHTML = '<div class="fatal">Không mở được bộ nhớ trên máy (IndexedDB). Hãy tắt chế độ duyệt riêng tư và thử lại.</div>';
    return;
  }
  S.meta = (await DB.kvGet('meta')) || {};
  await loadMasterLocal();
  const qd = new URLSearchParams(location.search).get('date');
  if (qd) { openDateFromPush(qd); history.replaceState(null, '', location.pathname); }
  const ses = await DB.kvGet('session');
  if (ses) { S.token = ses.token; S.user = fixRole(ses.user); }
  bindGlobal();
  NHAC.start(); // nhắc theo ca: âm thanh, rung
  if (WEB_DOI.on) WEB_DOI.start(); // chạy trong web đội: đăng nhập bằng phiên của web đội
  else if (S.token && S.user) enterApp(true);
  else showLogin('');

  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  // Chạy trên máy (localhost) để sửa code: tắt bộ nhớ đệm của service worker để sửa xong bấm F5 là thấy ngay.
  // Muốn thử thông báo đẩy / offline trên máy: mở http://localhost:5500/?sw=1
  const DEV = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) && !/[?&]sw=1\b/.test(location.search);
  if (DEV && 'serviceWorker' in navigator) {
    navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => r.unregister())).catch(() => {});
    if (window.caches) caches.keys().then((ks) => ks.forEach((k) => caches.delete(k))).catch(() => {});
  } else if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.addEventListener('message', (ev) => { if (ev.data && ev.data.type === 'open-date') openDateFromPush(ev.data.date); });
    if (WEB_DOI.on) navigator.serviceWorker.addEventListener('message', (ev) => { if (ev.data && ev.data.type === 'goto') WEB_DOI.goto(ev.data.url); });
    navigator.serviceWorker.register('sw.js').then((reg) => {
      reg.addEventListener('updatefound', () => {
        const w = reg.installing;
        if (w) w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) toast('Đã có phiên bản mới – đang cập nhật…', 'ok'); });
      });
      // App để chạy nền trên điện thoại: mỗi lần mở lại thì kiểm tra bản mới
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
    }).catch(() => {});
    // Bản mới đã nhận quyền điều khiển → tải lại trang 1 lần để dùng mã mới (dữ liệu phiếu đã lưu trong máy)
    const hadCtl = !!navigator.serviceWorker.controller;
    let reloaded = false;
    const reload = () => { if (reloaded) return; reloaded = true; location.reload(); };
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadCtl) return;
      // đang mở phiếu kiểm tra: chờ lúc chuyển app/khóa máy mới tải lại, không làm gián đoạn
      if (document.visibilityState === 'hidden' || S.view !== 'deploy') reload();
      else document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') reload(); });
    });
  }
}

function bindGlobal() {
  $('#loginForm').addEventListener('submit', doLogin);
  $('#pwForm').addEventListener('submit', doPwForm);
  $('#pwLogout').addEventListener('click', () => { S.token = null; saveSession(); showLogin(''); });
  $$('[data-eye]').forEach((b) => b.addEventListener('click', () => {
    const inp = $('#' + b.dataset.eye);
    inp.type = inp.type === 'password' ? 'text' : 'password';
    b.textContent = inp.type === 'password' ? 'Hiện' : 'Ẩn';
  }));
  const navClick = (e) => {
    const b = e.target.closest('[data-view],[data-more],[data-cam]');
    if (!b) return;
    if (b.dataset.cam) { if (typeof onCamFab === 'function') onCamFab(); return; }
    if (b.dataset.more) openMoreMenu(); else go(b.dataset.view);
  };
  $('#sideNav').addEventListener('click', navClick);
  $('#tabBar').addEventListener('click', navClick);
  $('#syncBtn').addEventListener('click', () => syncNow(true));
  $('#meBtn').addEventListener('click', () => go('account'));
  $('#backdrop').addEventListener('click', closeSheet);
  $$('#sheet .sheet-head [data-close]').forEach((b) => b.addEventListener('click', closeSheet));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('#viewer').classList.contains('hidden')) closeSheet(); });
  bindViewer();
  window.addEventListener('online', () => { renderNet(); if (S.token) { syncNow(false); pullMaster(false); NGHE.auto(); } });
  window.addEventListener('offline', renderNet);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && S.token) syncNow(false); });
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); S.installEvt = e; });
  setInterval(() => { if (S.token) syncNow(false); }, 60000);
  setInterval(() => { if (S.token && navigator.onLine) pullMaster(false); }, 15 * 60000);
}

boot();
