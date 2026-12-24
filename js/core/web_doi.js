/* core/web_doi.js – App chạy như một "app con" trong web nội bộ của đội (đường dẫn /atvsld/). (v4.7)
 * Cùng một bộ mã nguồn: ở netlify.app thì WEB_DOI.on = false và mọi thứ như cũ.
 * Trong web đội: đăng nhập bằng phiên của web đội (xin vé → máy chủ kiểm vé → token như thường),
 * thông báo do web đội nhận, có nút quay về web đội. */
'use strict';

const WEB_DOI = {
  on: location.pathname.startsWith('/atvsld/'),
  busy: false,
  lastTry: 0,

  /** Gọi API của web đội. Dùng POST để service worker không lưu đệm. Trả { status, ...dữ liệu }; status 0 = không gọi được. */
  async call(name) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 6000);
    try {
      const r = await fetch('/api/atvsld/' + name, { method: 'POST', credentials: 'same-origin', signal: ctl.signal });
      const j = await r.json().catch(() => ({}));
      return { ...j, status: r.status };
    } catch (e) { return { status: 0 }; } finally { clearTimeout(t); }
  },

  /** Mở app: hỏi web đội ai đang đăng nhập. Đúng người đang có phiên trên máy thì vào luôn, khác người thì đổi phiên. */
  async start() {
    if (!document.documentElement.classList.contains('in-web-doi')) this.ui();
    const has = S.token && S.user;
    if (!navigator.onLine) { if (has) enterApp(true); else showLogin('Lần mở đầu tiên cần có mạng để đăng nhập.'); return; }
    const v = await this.call('ve');
    if (v.status === 401) { // web đội đã đăng xuất → app con cũng thoát; phiếu chưa gửi vẫn giữ trên máy theo mã người làm
      S.token = null; await saveSession();
      location.replace('/chao');
      return;
    }
    if (has && (v.status !== 200 || v.id === S.user.sso_id)) { enterApp(true); this.seen(); return; }
    if (v.status !== 200) { showLogin('Chưa lấy được phiên đăng nhập của web Squad 5. Thử mở lại, hoặc đăng nhập bằng mật khẩu SAG & ATVSLĐ.'); return; }
    await this.exchange(v);
  },

  async exchange(v) {
    if (this.busy) return;
    this.busy = true;
    this.wait(true);
    try {
      const prev = S.user && S.user.vaeco_id;
      S.token = null; // không để token của người trước đi kèm yêu cầu này
      const j = await api('ssoLogin', { ticket: v.ticket });
      S.token = j.token; S.user = Object.assign(fixRole(j.user), { sso_id: v.id });
      await saveSession();
      if (prev && prev !== S.user.vaeco_id) { S.dep = { date: null, branch: 'SAG', auto: true }; S.view = ''; }
      this.wait(false);
      await enterApp(true);
      this.seen();
    } catch (e) {
      this.wait(false);
      await saveSession();
      showLogin(e.code === 'SSO' ? e.message : 'Chưa vào được bằng tài khoản web Squad 5 (' + e.message + '). Có thể đăng nhập bằng mật khẩu SAG & ATVSLĐ.');
    } finally { this.busy = false; }
  },

  /** Token hết hạn hoặc quyền vừa đổi: xin vé mới. Trả true nếu đang lo việc đó; mỗi phút thử một lần để không lặp mãi. */
  retry() {
    if (this.busy) return true;
    if (!navigator.onLine || Date.now() - this.lastTry < 60000) return false;
    this.lastTry = Date.now();
    this.start();
    return true;
  },

  /** Đã mở app con → web đội xóa số thông báo chưa xem. Tiện thể biết web đội có đổi người đăng nhập không. */
  async seen() {
    if (!this.on || !S.token || document.hidden || !navigator.onLine) return;
    const r = await this.call('da-xem');
    if (r.status === 401 || (r.status === 200 && S.user && S.user.sso_id && r.id !== S.user.sso_id)) { location.reload(); return; }
    if (r.status === 200 && navigator.setAppBadge) (r.total ? navigator.setAppBadge(r.total) : navigator.clearAppBadge()).catch(() => {});
  },

  /** Bấm thông báo khi app con đang mở: tới đúng ngày / đúng màn. */
  async goto(url) {
    const u = new URL(url, location.href);
    if (u.origin !== location.origin) return;
    if (!u.pathname.startsWith('/atvsld/')) { location.href = u.href; return; }
    const d = u.searchParams.get('date'), v = u.hash.slice(1);
    if (d) { await pullMaster(false); openDateFromPush(d); } // tải phân công vừa giao trước, để mở được đúng phiếu
    else if (v && S.token && S.user) go(v);
    this.seen();
  },

  wait(show) {
    let el = $('#ssoWait');
    if (!el) {
      el = document.createElement('p'); el.id = 'ssoWait'; el.className = 'auth-note center'; el.setAttribute('role', 'status');
      el.textContent = 'Đang vào bằng tài khoản web Squad 5…';
      $('#loginForm').before(el);
    }
    el.classList.toggle('hidden', !show);
    $('#loginForm').classList.toggle('hidden', show);
    if (show) showScreen('login');
  },

  ui() {
    document.documentElement.classList.add('in-web-doi');
    const m = document.querySelector('link[rel=manifest]'); // không mời cài thành app thứ hai
    if (m) m.remove();
    const back = (cls) => { const a = document.createElement('a'); a.href = '/'; a.className = cls; a.setAttribute('aria-label', 'Về web Squad 5'); a.innerHTML = '<span aria-hidden="true">‹</span> Squad 5'; return a; };
    $('.topbar').prepend(back('wd-back'));
    $('#loginScreen .auth-card').prepend(back('wd-back wd-back-login'));
    document.addEventListener('visibilitychange', () => this.seen());
  },
};
