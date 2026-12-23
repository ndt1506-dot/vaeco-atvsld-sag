/* core/api.js – Trạng thái S, gọi máy chủ api(), dữ liệu lưu trên máy (cached). (tách từ core.js, v4.2) */
'use strict';

/* ---------- trạng thái ---------- */
const S = {
  token: null, user: null,
  master: { teams: [], zones: [], items: [], users: [], settings: {}, my: [] },
  meta: {}, view: 'info', syncing: false, pending: 0, errors: 0, installEvt: null,
  dep: { date: null, branch: 'SAG', auto: true },
};
const setting = (k, d) => (S.master.settings && S.master.settings[k] !== undefined && S.master.settings[k] !== '' ? S.master.settings[k] : d);

/* ---------- API ---------- */
class ApiError extends Error { constructor(msg, kind, code) { super(msg); this.kind = kind; this.code = code; } }
const apiUrl = () => (window.APP_CONFIG.API_URL || S.meta.api_url || '').trim();

async function api(action, payload = {}) {
  const url = apiUrl();
  if (!url) throw new ApiError('Chưa cấu hình địa chỉ máy chủ', 'CONFIG');
  if (!navigator.onLine) throw new ApiError('Đang offline – không có mạng', 'OFFLINE');
  let r;
  try {
    r = await fetch(url, {
      method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, redirect: 'follow',
      body: JSON.stringify({ ...payload, action, token: S.token || '', cv: APP_VERSION }),
    });
  } catch (e) { throw new ApiError('Không kết nối được máy chủ', 'NETWORK'); }
  if (!r.ok) throw new ApiError('Máy chủ lỗi HTTP ' + r.status, 'HTTP');
  let j;
  try { j = await r.json(); } catch (e) { throw new ApiError('Phản hồi không hợp lệ – kiểm tra triển khai Web App (Ai có quyền: Bất kỳ ai)', 'HTTP'); }
  if (!j.ok) {
    if (j.code === 'AUTH') onAuthLost(j.error);
    if (j.code === 'MUST_CHANGE') showPwScreen(); // chỉ máy chủ < 4.5 còn trả mã này
    throw new ApiError(j.error || 'Lỗi máy chủ', 'SERVER', j.code);
  }
  return j;
}

/* ---------- dữ liệu lưu trên máy: hiện ngay bản đã lưu, cập nhật ngầm từ máy chủ ----------
 * draw(data, {stale}) được gọi 1–2 lần: ngay với bản lưu trên máy (nếu có), rồi với bản mới nếu khác.
 * Mất mạng / máy chủ lỗi mà có bản lưu → giữ bản lưu, ghi chú giờ lưu. Lệnh mới hơn cùng "slot" làm lệnh cũ bỏ qua. */
const SWR = { seq: {} };
function staleMark(box, on, t, err) {
  if (!box) return;
  box.classList.toggle('is-stale', !!on && !err);
  let n = box.querySelector(':scope > .stale-note');
  if (err && t) {
    if (!n) { n = document.createElement('p'); n.className = 'stale-note small warn-text'; box.prepend(n); }
    n.textContent = `${err.kind === 'OFFLINE' ? 'Đang offline' : 'Chưa cập nhật được'} – dữ liệu lưu trên máy lúc ${fmtTime(new Date(t).toISOString())}`;
  } else if (n) n.remove();
}
async function cached(action, payload, draw, opt = {}) {
  const slot = opt.slot || action;
  const seq = (SWR.seq[slot] = (SWR.seq[slot] || 0) + 1);
  const live = () => SWR.seq[slot] === seq;
  const key = 'api:' + ((S.user && S.user.vaeco_id) || '') + ':' + action + ':' + JSON.stringify(payload);
  const box = () => (typeof opt.box === 'function' ? opt.box() : opt.box ? $(opt.box) : null);
  let c = null;
  if (!opt.fresh) { try { c = await DB.get('cache', key); } catch (e) { /* bỏ qua */ } }
  if (c && live()) { draw(c.data, { stale: true, t: c.t }); staleMark(box(), true); }
  try {
    const j = await api(action, payload);
    if (!live()) return j;
    const same = c && JSON.stringify(c.data) === JSON.stringify(j);
    DB.put('cache', { key, data: j, t: Date.now(), api: 1 }).catch(() => {});
    if (!same) draw(j, { stale: false });
    staleMark(box(), false);
    return j;
  } catch (e) {
    if (!live()) return null;
    if (!c && !opt.fresh) throw e;
    if (!c) { try { c = await DB.get('cache', key); } catch (x) { /* bỏ qua */ } if (!c) throw e; draw(c.data, { stale: true, t: c.t }); }
    staleMark(box(), true, c.t, e);
    return c.data;
  }
}
