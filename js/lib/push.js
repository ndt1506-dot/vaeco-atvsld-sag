/* Thông báo đẩy: nhận lịch ca SAG/ATVSLĐ (khi được phân công và lúc 7:00 sáng ngày có ca) */
'use strict';

const PUSH = {
  isIOS() { return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); },
  standalone() { return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true; },
  supported() { return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window; },
  device() {
    const ua = navigator.userAgent;
    const os = /iphone/i.test(ua) ? 'iPhone' : /ipad/i.test(ua) || this.isIOS() ? 'iPad' : /android/i.test(ua) ? 'Android' : /windows/i.test(ua) ? 'Windows' : /mac/i.test(ua) ? 'Mac' : 'Máy khác';
    const br = /edg\//i.test(ua) ? 'Edge' : /crios|chrome/i.test(ua) ? 'Chrome' : /fxios|firefox/i.test(ua) ? 'Firefox' : /safari/i.test(ua) ? 'Safari' : '';
    return os + (br ? ' · ' + br : '') + (this.standalone() ? ' · app' : '');
  },
  async sub() {
    if (!this.supported()) return null;
    const reg = await this.reg();
    return reg ? reg.pushManager.getSubscription() : null;
  },
  /** service worker đang chạy; không có (vd localhost tắt SW) thì trả null ngay, không chờ mãi như serviceWorker.ready */
  async reg(ms = 4000) {
    const r = await navigator.serviceWorker.getRegistration();
    if (!r) return null;
    if (r.active) return r;
    return Promise.race([navigator.serviceWorker.ready, new Promise((res) => setTimeout(() => res(null), ms))]);
  },
  /** unsupported | install (iPhone chưa cài app) | denied | on | off */
  async state() {
    if (WEB_DOI.on) return 'unsupported'; // trong web đội: thông báo do web đội lo, không đăng ký thêm lần nữa
    if (this.isIOS() && !this.standalone()) return 'install';
    if (!this.supported()) return 'unsupported';
    if (Notification.permission === 'denied') return 'denied';
    if (Notification.permission !== 'granted') return 'off';
    return (await this.sub()) ? 'on' : 'off';
  },
  async enable() {
    if (!this.supported()) throw new Error('Trình duyệt này không hỗ trợ thông báo đẩy');
    if (!navigator.onLine) throw new Error('Cần có mạng để bật thông báo');
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') throw new Error(perm === 'denied' ? 'Thông báo đang bị chặn. Mở cài đặt của máy để cho phép lại.' : 'Bạn chưa cho phép thông báo');
    const { key } = await api('pushKey');
    const raw = b64uBytes(key);
    const reg = await this.reg();
    if (!reg) throw new Error('Thông báo cần service worker – trên máy (localhost) hãy mở địa chỉ có thêm ?sw=1');
    let s = await reg.pushManager.getSubscription();
    if (s && s.options && s.options.applicationServerKey) {
      const cur = new Uint8Array(s.options.applicationServerKey);
      if (cur.length !== raw.length || cur.some((b, i) => b !== raw[i])) { await s.unsubscribe(); s = null; }
    }
    if (!s) s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: raw });
    await api('pushSubscribe', { subscription: s.toJSON(), device: this.device() });
  },
  async disable() {
    const s = await this.sub();
    if (!s) return;
    try { await api('pushUnsubscribe', { endpoint: s.endpoint }); } catch (e) { /* vẫn hủy trên máy */ }
    await s.unsubscribe();
  },
  /** Sau khi đăng nhập: gắn thiết bị đã bật thông báo với người đang dùng. */
  async resync() {
    try {
      if (!this.supported() || Notification.permission !== 'granted' || !navigator.onLine) return;
      const s = await this.sub();
      if (s) await api('pushSubscribe', { subscription: s.toJSON(), device: this.device() });
    } catch (e) { /* bỏ qua */ }
  },
  /** Khi đăng xuất: máy này thôi nhận thông báo của người vừa đăng xuất. */
  async detach() {
    try { const s = await this.sub(); if (s && navigator.onLine) await api('pushUnsubscribe', { endpoint: s.endpoint }); } catch (e) { /* bỏ qua */ }
  },
};

function b64uBytes(s) {
  const b = atob(String(s).replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}

/** Thẻ "Thông báo lịch ca" trong Tài khoản. */
async function renderPushCard(box) {
  if (!box) return;
  if (WEB_DOI.on) { box.innerHTML = '<h3>Thông báo lịch ca</h3><p>Thông báo đi qua web Squad 5. Bật hoặc tắt ở khu tài khoản của web Squad 5.</p>'; return; }
  const st = await PUSH.state();
  const head = '<h3>Thông báo lịch ca</h3><p class="small muted">Báo ngay khi bạn được phân công ca, và nhắc lúc 7:00 sáng ngày có ca SAG/ATVSLĐ.</p>';
  const body = {
    install: '<p>Trên iPhone/iPad: mở Safari → <b>Chia sẻ</b> → <b>Thêm vào MH chính</b>, mở app từ biểu tượng rồi vào lại đây để bật. Cần iOS 16.4 trở lên.</p>',
    unsupported: '<p class="muted">Trình duyệt này không hỗ trợ thông báo đẩy. Hãy dùng Chrome (Android) hoặc cài app trên iPhone.</p>',
    denied: '<p class="bad">Thông báo đang bị chặn.</p><p class="small muted">Mở Cài đặt của máy → Thông báo (hoặc biểu tượng ổ khóa trên thanh địa chỉ) → cho phép thông báo cho app, rồi bấm Bật lại.</p><button class="btn outline" id="pushOn" type="button">Bật lại</button>',
    off: '<button class="btn primary" id="pushOn" type="button">🔔 Bật thông báo</button>',
    on: '<p class="ok-text">✓ Máy này đang nhận thông báo lịch ca.</p><div class="row-btns"><button class="btn outline" id="pushTest" type="button">Gửi thử</button><button class="btn ghost" id="pushOff" type="button">Tắt</button></div>',
  }[st];
  box.innerHTML = head + body;
  const on = $('#pushOn', box), off = $('#pushOff', box), test = $('#pushTest', box);
  if (on) on.addEventListener('click', async () => {
    on.disabled = true;
    try { await PUSH.enable(); toast('Đã bật thông báo lịch ca', 'ok'); } catch (e) { toast(e.message, 'err'); }
    renderPushCard(box); renderPushBanner();
  });
  if (off) off.addEventListener('click', async () => { await PUSH.disable(); toast('Đã tắt thông báo trên máy này', 'ok'); renderPushCard(box); });
  if (test) test.addEventListener('click', async () => {
    test.disabled = true;
    try { const j = await api('pushTest'); toast(j.sent ? 'Đã gửi – thông báo sẽ hiện sau vài giây' : 'Không gửi được tới máy này. Hãy Tắt rồi Bật lại thông báo.', j.sent ? 'ok' : 'warn'); } catch (e) { toast(e.message, 'err'); }
    test.disabled = false;
  });
}

/** Dải nhắc bật thông báo trên màn Thông tin chung / Triển khai (ẩn khi đã bật hoặc đã đóng). */
async function renderPushBanner() {
  const el = $('#pushBanner');
  if (!el) return;
  let st = 'unsupported';
  try { st = await PUSH.state(); } catch (e) { /* bỏ qua */ }
  const hidden = localStorage.getItem('push_banner_off') === '1';
  if (hidden || !['off', 'install'].includes(st)) { el.innerHTML = ''; return; }
  el.innerHTML = `<div class="push-banner"><span>🔔</span><div><b>Nhận lịch ca qua thông báo</b><small>${st === 'install' ? 'Cài app vào màn hình chính để bật thông báo.' : 'Báo khi được phân công và lúc 7:00 ngày có ca.'}</small></div>
    ${st === 'off' ? '<button class="btn primary small" id="pbOn" type="button">Bật</button>' : '<button class="btn outline small" id="pbHow" type="button">Cách cài</button>'}
    <button class="icon-btn" id="pbX" type="button" aria-label="Đóng">✕</button></div>`;
  const b = $('#pbOn', el);
  if (b) b.addEventListener('click', async () => { b.disabled = true; try { await PUSH.enable(); toast('Đã bật thông báo lịch ca', 'ok'); } catch (e) { toast(e.message, 'err'); } renderPushBanner(); });
  const h = $('#pbHow', el);
  if (h) h.addEventListener('click', () => go('account'));
  $('#pbX', el).addEventListener('click', () => { try { localStorage.setItem('push_banner_off', '1'); } catch (e) { /* bỏ qua */ } el.innerHTML = ''; });
}

/** Mở app từ thông báo: ?date=YYYY-MM-DD → xem ca ngày đó. */
function openDateFromPush(d) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(d || ''))) return;
  S.dep.date = d; S.dep.auto = false;
  if (S.token && S.user) go('deploy');
}

/** Mở app (sau đăng nhập): hỏi bật thông báo ngay. Nút trong hộp là thao tác của người dùng nên trình duyệt (kể cả iPhone) cho phép hiện hộp xin quyền.
 *  Bấm "Để sau" thì 1 ngày sau hỏi lại; đã bật thì không hỏi nữa. */
async function maybePromptPush() {
  let st = 'unsupported';
  try { st = await PUSH.state(); } catch (e) { return; }
  if (st === 'on' || st === 'unsupported') return;
  let last = 0;
  try { last = Number(localStorage.getItem('push_prompt_at') || 0); } catch (e) { /* bỏ qua */ }
  if (Date.now() - last < 864e5) return;
  if ($('#sheet').classList.contains('open')) return;
  const later = () => { try { localStorage.setItem('push_prompt_at', String(Date.now())); } catch (e) { /* bỏ qua */ } closeSheet(); };
  const steps = {
    off: '<p>Cho phép app gửi thông báo để nhận lịch ca:</p><ul class="plain"><li>Báo ngay khi bạn được phân công hoặc bị hủy phân công.</li><li>Nhắc lúc <b>7:00 sáng</b> ngày có ca SAG/ATVSLĐ.</li></ul><p class="small muted">Bấm <b>Bật thông báo</b>, rồi chọn <b>Cho phép</b> ở hộp thoại của máy.</p>',
    install: '<p>Trên iPhone/iPad, thông báo chỉ hoạt động khi app được cài vào màn hình chính (iOS 16.4 trở lên):</p><ol><li>Mở <b>' + esc(location.host) + '</b> bằng <b>Safari</b>.</li><li>Bấm <b>Chia sẻ</b> (ô vuông có mũi tên) → <b>Thêm vào MH chính</b> → <b>Thêm</b>.</li><li>Mở app từ biểu tượng mới, đăng nhập, rồi bấm <b>Bật thông báo</b>.</li></ol>',
    denied: PUSH.isIOS()
      ? '<p>Thông báo đang bị tắt cho app này. Để bật lại:</p><ol><li>Mở <b>Cài đặt</b> của iPhone → <b>Thông báo</b>.</li><li>Chọn app <b>VAECO</b> → bật <b>Cho phép thông báo</b>.</li><li>Quay lại app, bấm <b>Kiểm tra lại</b>.</li></ol>'
      : '<p>Thông báo đang bị chặn. Để bật lại:</p><ol><li>Bấm biểu tượng <b>ổ khóa / ⓘ</b> cạnh địa chỉ web (hoặc giữ biểu tượng app → <b>Thông tin ứng dụng</b>).</li><li>Chọn <b>Thông báo</b> → <b>Cho phép</b>.</li><li>Quay lại app, bấm <b>Kiểm tra lại</b>.</li></ol>',
  }[st];
  const mainBtn = st === 'off' ? '<button class="btn primary" id="ppOn" type="button">🔔 Bật thông báo</button>'
    : st === 'denied' ? '<button class="btn primary" id="ppRe" type="button">Kiểm tra lại</button>' : '';
  openSheet({
    title: 'Nhận lịch ca qua thông báo', body: steps,
    foot: `<button class="btn ghost" id="ppLater" type="button">Để sau</button>${mainBtn}`,
    onClose: () => { try { localStorage.setItem('push_prompt_at', String(Date.now())); } catch (e) { /* bỏ qua */ } },
  });
  $('#ppLater').addEventListener('click', later);
  const on = $('#ppOn');
  if (on) on.addEventListener('click', async () => {
    on.disabled = true;
    try { await PUSH.enable(); closeSheet(); toast('Đã bật thông báo lịch ca', 'ok'); renderPushBanner(); }
    catch (e) { toast(e.message, 'err'); closeSheet(); if (Notification.permission === 'denied') { try { localStorage.removeItem('push_prompt_at'); } catch (x) { /* bỏ qua */ } maybePromptPush(); } }
  });
  const re = $('#ppRe');
  if (re) re.addEventListener('click', async () => {
    if (Notification.permission === 'denied') { toast('Vẫn đang bị chặn – làm theo các bước trên rồi thử lại', 'warn'); return; }
    closeSheet(); try { localStorage.removeItem('push_prompt_at'); } catch (e) { /* bỏ qua */ } maybePromptPush();
  });
}

/* ---------- Bước "Bật thông báo" khi mới vào app (web 4.21.0) ----------
 * Lần đầu vào app trên một máy (sau đăng nhập, hoặc mở app đã đăng nhập sẵn mà chưa từng thấy bước này): màn riêng phủ cả app,
 * hiện sau hoạt cảnh mở app. Nút "Bật thông báo" là thao tác của người dùng nên trình duyệt (kể cả iPhone) cho hiện hộp xin quyền.
 * Đã làm xong bước này (bật / Để sau / Đã hiểu) thì không hiện nữa; chưa bật thì hộp nhắc cũ (maybePromptPush) hỏi lại sau 1 ngày.
 * iPhone: app cài vào màn hình chính có bộ nhớ riêng với Safari nên mở app từ biểu tượng sẽ thấy lại bước này và bật được. */
const PW_KEY = 'push_welcome_done';

/** iOS x.y từ chuỗi trình duyệt (iPad để chế độ máy tính thì không có số → null). */
function iosVer(ua) {
  const m = /\bOS (\d+)[_.](\d+)/.exec(String(ua || ''));
  return m ? Number(m[1]) + Number(m[2]) / 100 : null;
}

/** Nên hiện gì lúc mới vào app: null (không hiện gì) | 'prompt' (hộp nhắc cũ) | một màn của bước chào: 'off' | 'install' | 'old_ios' | 'denied'. */
function pushWelcomeView({ webDoi, done, st, ios, ver }) {
  if (webDoi) return null; // trong web đội: thông báo do web đội lo
  if (st === 'on' || st === 'unsupported') return done ? null : 'skip';
  if (done) return 'prompt';
  if (st === 'install') return ios && ver && ver < 16.04 ? 'old_ios' : 'install';
  return st === 'denied' ? 'denied' : 'off';
}

function tbwDone() { try { localStorage.setItem(PW_KEY, '1'); } catch (e) { /* bỏ qua */ } }
function tbwLater() { try { localStorage.setItem('push_prompt_at', String(Date.now())); } catch (e) { /* bỏ qua */ } }

/** Chờ hoạt cảnh mở app (intro.js, #vIntro) xong; tối đa ~12 giây. */
function introGone() {
  return new Promise((res) => {
    const t0 = Date.now();
    (function poll() { if (!document.getElementById('vIntro') || Date.now() - t0 > 12000) res(); else setTimeout(poll, 200); })();
  });
}

/** Gọi khi vào app (enterApp). */
async function pushOnEnter() {
  let done = false;
  try { done = localStorage.getItem(PW_KEY) === '1'; } catch (e) { /* bỏ qua */ }
  let st = 'unsupported';
  try { st = await PUSH.state(); } catch (e) { return; }
  const v = pushWelcomeView({ webDoi: WEB_DOI.on, done, st, ios: PUSH.isIOS(), ver: iosVer(navigator.userAgent) });
  if (!v) return;
  if (v === 'skip') { tbwDone(); return; } // đã bật sẵn / máy không hỗ trợ: coi như xong, không hỏi
  if (v === 'prompt') { maybePromptPush(); return; }
  await introGone();
  if (S.token) showPushWelcome(v);
}

const PW_ICON = {
  bell: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 17V11a6 6 0 0 1 12 0v6l1.6 2H4.4z"/><path d="M10 21a2 2 0 0 0 4 0"/></svg>',
  asg: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="2.5"/><path d="M8 3v4M16 3v4M4 10h16M9 15l2 2 4-4"/></svg>',
  sun: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="13" r="4"/><path d="M12 4v2M4 13h2M18 13h2M6.3 7.3l1.4 1.4M17.7 7.3l-1.4 1.4M3 20h18"/></svg>',
  clock: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
  share: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M8 7l4-4 4 4"/><path d="M6 11H5v10h14V11h-1"/></svg>',
  plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8v8M8 12h8"/></svg>',
  ok: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
};

/** Nội dung từng màn của bước chào. */
function pushWelcomeHtml(v, msg) {
  const row = (ic, b, s) => `<li><i>${PW_ICON[ic]}</i><div><b>${b}</b>${s ? `<small>${s}</small>` : ''}</div></li>`;
  const err = msg ? `<p class="tbw-err" role="alert">${esc(msg)}</p>` : '';
  if (v === 'ok') {
    return `<div class="tbw-hero tbw-hero-ok">${PW_ICON.ok}</div><h2>Đã bật thông báo</h2><p class="tbw-lead">Máy này sẽ nhận lịch ca SAG / ATVSLĐ của bạn.</p>
      <div class="tbw-foot"><button class="btn primary" id="tbwGo" type="button">Vào app</button></div>`;
  }
  if (v === 'install' || v === 'old_ios') {
    const steps = v === 'old_ios'
      ? `<p class="tbw-lead">Thông báo trên iPhone/iPad cần <b>iOS 16.4</b> trở lên. Vào <b>Cài đặt → Cài đặt chung → Cập nhật phần mềm</b> để cập nhật, rồi cài app vào màn hình chính.</p>`
      : `<p class="tbw-lead">Trên iPhone/iPad, thông báo chỉ chạy khi app được thêm vào màn hình chính (iOS 16.4 trở lên).</p>
        <ol class="tbw-steps">${row('share', 'Trong Safari, bấm nút Chia sẻ', 'iOS 26: bấm ••• rồi Chia sẻ')}${row('plus', 'Chọn “Thêm vào MH chính” → Thêm', 'Bật “Mở dưới dạng ứng dụng web” nếu máy hỏi')}${row('bell', 'Mở app từ biểu tượng mới', 'Đăng nhập, app sẽ hỏi bật thông báo')}</ol>`;
    return `<div class="tbw-hero">${PW_ICON.bell}</div><h2>Cài app để nhận thông báo</h2>${steps}
      <div class="tbw-foot"><button class="btn primary" id="tbwLater" type="button">Đã hiểu</button></div>`;
  }
  if (v === 'denied') {
    const how = PUSH.isIOS()
      ? `${row('bell', 'Mở Cài đặt của iPhone → Thông báo', '')}${row('asg', 'Chọn app VAECO → bật Cho phép thông báo', '')}`
      : `${row('bell', 'Bấm ổ khóa / ⓘ cạnh địa chỉ web', 'Hoặc giữ biểu tượng app → Thông tin ứng dụng')}${row('asg', 'Chọn Thông báo → Cho phép', '')}`;
    return `<div class="tbw-hero">${PW_ICON.bell}</div><h2>Thông báo đang bị chặn</h2><p class="tbw-lead">Máy đang chặn thông báo của app, nên bạn sẽ không nhận được lịch ca. Để mở lại:</p>
      <ol class="tbw-steps">${how}${row('ok', 'Quay lại app, bấm Kiểm tra lại', '')}</ol>${err}
      <div class="tbw-foot"><button class="btn primary" id="tbwRe" type="button">Kiểm tra lại</button><button class="tbw-later" id="tbwLater" type="button">Để sau</button></div>`;
  }
  return `<div class="tbw-hero">${PW_ICON.bell}</div><h2>Bật thông báo lịch ca</h2><p class="tbw-lead">Để không lỡ ca kiểm tra, app sẽ báo cho bạn:</p>
    <ul class="tbw-list">${row('asg', 'Khi được phân công', 'hoặc khi bị hủy phân công')}${row('sun', '7:00 sáng ngày có ca', 'SAG / ATVSLĐ của bạn hôm đó')}${row('clock', 'Lúc vào ca và trước khi hết ca', 'nếu phiếu chưa nộp')}</ul>${err}
    <div class="tbw-foot"><button class="btn primary" id="tbwOn" type="button">${PW_ICON.bell}<span>Bật thông báo</span></button><button class="tbw-later" id="tbwLater" type="button">Để sau</button>
    <p class="tbw-note">Bấm Bật thông báo rồi chọn <b>Cho phép</b> ở hộp thoại của máy. Tắt lúc nào cũng được trong Tài khoản.</p></div>`;
}

/** Hiện màn bước chào (phủ cả app). */
function showPushWelcome(v) {
  if (document.getElementById('pushWelcome')) return;
  const el = document.createElement('div');
  el.id = 'pushWelcome'; el.className = 'tbw';
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-labelledby', 'tbwTitle');
  document.body.appendChild(el);
  document.body.classList.add('locked');
  const close = (later) => {
    if (later) tbwLater();
    tbwDone();
    el.classList.add('out');
    document.body.classList.remove('locked');
    setTimeout(() => el.remove(), 260);
  };
  const draw = (view, msg) => {
    el.innerHTML = `<div class="tbw-card">${pushWelcomeHtml(view, msg)}</div>`;
    const h = el.querySelector('h2'); if (h) h.id = 'tbwTitle';
    const b = (id) => el.querySelector('#' + id);
    if (b('tbwLater')) b('tbwLater').addEventListener('click', () => close(true));
    if (b('tbwGo')) b('tbwGo').addEventListener('click', () => close(false));
    if (b('tbwRe')) b('tbwRe').addEventListener('click', () => {
      if ('Notification' in window && Notification.permission === 'denied') { draw('denied', 'Máy vẫn đang chặn thông báo. Làm theo các bước trên rồi thử lại.'); return; }
      draw('off');
    });
    const on = b('tbwOn');
    if (on) on.addEventListener('click', async () => {
      on.disabled = true; on.querySelector('span').textContent = 'Đang bật…';
      try {
        await PUSH.enable();
        tbwDone(); draw('ok'); renderPushBanner();
        setTimeout(() => { if (document.body.contains(el) && el.querySelector('#tbwGo')) close(false); }, 2500);
      } catch (e) {
        draw('Notification' in window && Notification.permission === 'denied' ? 'denied' : 'off', e.message);
      }
    });
    const first = el.querySelector('.tbw-foot .btn'); if (first) first.focus();
  };
  draw(v);
}
