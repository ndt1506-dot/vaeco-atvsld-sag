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
    install: '<p>Trên iPhone/iPad, thông báo chỉ hoạt động khi app được cài vào màn hình chính (iOS 16.4 trở lên):</p><ol><li>Mở <b>vaeco-atvsld-sag.netlify.app</b> bằng <b>Safari</b>.</li><li>Bấm <b>Chia sẻ</b> (ô vuông có mũi tên) → <b>Thêm vào MH chính</b> → <b>Thêm</b>.</li><li>Mở app từ biểu tượng mới, đăng nhập, rồi bấm <b>Bật thông báo</b>.</li></ol>',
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
