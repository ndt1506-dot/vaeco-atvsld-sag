/* 62_web_doi.gs – Nối với web nội bộ của đội (web Squad 5): đăng nhập một lần và gửi thông báo sang web đội. (v4.6) */

/* ============================ WEB ĐỘI ============================
 * Cấu hình ở Script Properties (Cài đặt dự án → Thuộc tính tập lệnh), KHÔNG để trong code vì repo công khai:
 *   V3_WEB_DOI_URL  địa chỉ web đội, ví dụ https://ten-mien-web-doi
 *   V3_WEB_DOI_KEY  khóa bí mật dùng chung với web đội (ATVSLD_KEY trong file env của VPS), từ 32 ký tự
 *   V3_WEB_DOI_TEAM đội dùng web đó (để trống = 'Đội 5')
 * Thiếu URL hoặc KEY thì mọi thứ ở file này tự tắt, phần còn lại của app chạy y như trước.
 *
 * Web đội chỉ nói "đây là ai" (mã VAE). Quyền P1–P4 luôn lấy từ USERS ở đây.
 */
function webDoiCfg_() {
  const pr = props_();
  const key = String(pr.getProperty(P + 'WEB_DOI_KEY') || '').trim();
  const url = String(pr.getProperty(P + 'WEB_DOI_URL') || '').trim().replace(/\/+$/, '');
  return { key: key.length >= 32 ? key : '', url: /^https:\/\//.test(url) ? url : '', team: String(pr.getProperty(P + 'WEB_DOI_TEAM') || '').trim() || 'Đội 5' };
}
/** Người thuộc đội có web: đội đang làm, đội gốc (đang đi tăng cường) hoặc đội quản lý thêm. */
function webDoiUser_(u, team) { return myTeams_(u).indexOf(team) >= 0 || String(u.home_team || '') === team; }
function webDoiSign_(text, key) {
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(text, key, Utilities.Charset.UTF_8)).replace(/=+$/, '');
}

/** Đăng nhập bằng vé của web đội: 'sso1.<mã VAE>.<hết hạn, giây>.<số ngẫu nhiên>.<chữ ký>'. Vé dùng một lần, hạn khoảng 1 phút. */
function ssoLogin_(b) {
  const c = webDoiCfg_();
  if (!c.key) return { ok: false, code: 'SSO', error: 'Máy chủ chưa bật đăng nhập qua web đội' };
  const m = /^(sso1\.(VAE\d{5,})\.(\d{10})\.([\w-]{16,64}))\.([\w-]{43})$/.exec(String(b.ticket || ''));
  if (!m || webDoiSign_(m[1], c.key) !== m[5]) return { ok: false, code: 'SSO', error: 'Vé đăng nhập từ web đội không hợp lệ' };
  const left = Number(m[3]) - Date.now() / 1000; // cho lệch giờ giữa hai máy chủ 1–2 phút
  if (left < -60 || left > 180) return { ok: false, code: 'SSO', error: 'Vé đăng nhập từ web đội đã hết hạn, hãy mở lại từ web đội' };
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const cache = CacheService.getScriptCache();
    if (cache.get('sso:' + m[4])) return { ok: false, code: 'SSO', error: 'Vé đăng nhập đã dùng, hãy mở lại từ web đội' };
    cache.put('sso:' + m[4], '1', 300);
    const f = findUser_(m[2]);
    const u = f.u;
    if (!u || !truthy_(u.active)) return { ok: false, code: 'SSO', error: 'Mã ' + m[2] + ' chưa có tài khoản SAG & ATVSLĐ. Liên hệ P1/P2 để thêm.' };
    if (!webDoiUser_(u, c.team)) return { ok: false, code: 'SSO', error: 'Đăng nhập qua web đội chỉ dành cho ' + c.team };
    u.last_login = now_(); u._dirty = true;
    save_(f.t);
    cacheUser_(u);
    return { ok: true, token: makeToken_(u), user: publicUser_(u) };
  } finally { lock.releaseLock(); }
}

/** Gửi thêm thông báo sang web đội (gọi ở cuối pushSend_). Chỉ gửi thông báo của người thuộc đội đó. Không bao giờ báo lỗi ra ngoài:
 *  web đội hỏng thì app ATVSLĐ vẫn gửi như cũ; sau một lần hỏng thì nghỉ 5 phút để không làm chậm việc lưu phân công. */
function webDoiPush_(msgs) {
  try {
    const c = webDoiCfg_();
    if (!c.key || !c.url || !msgs || !msgs.length) return { sent: 0 };
    const cache = CacheService.getScriptCache();
    if (cache.get('webdoi:off')) return { sent: 0, skipped: true };
    const team = {};
    cfg_('USERS').rows.forEach((u) => { if (truthy_(u.active) && webDoiUser_(u, c.team)) team[normId_(u.vaeco_id)] = 1; });
    const items = msgs.filter((m) => team[normId_(m.to)]).map((m) => ({ to: normId_(m.to), title: m.title, body: m.body, url: m.url || './', tag: m.tag || '',
      kind: m.kind, date: m.date, ttl: m.ttl })); // v4.20.1: loại nhắc ca, ngày, hạn giữ tin để web đội hiện giống app này
    let ok = 0;
    for (let i = 0; i < items.length; i += 100) {
      const data = JSON.stringify({ at: Math.floor(Date.now() / 1000), items: items.slice(i, i + 100) });
      let code = 0;
      try {
        code = UrlFetchApp.fetch(c.url + '/api/atvsld/thong-bao', { method: 'post', contentType: 'application/json; charset=utf-8', muteHttpExceptions: true, followRedirects: false,
          headers: { 'X-Atvsld-Sign': webDoiSign_('push1.' + data, c.key) }, payload: data }).getResponseCode();
      } catch (e) { Logger.log('Web đội không trả lời: ' + e); }
      if (code !== 200) {
        Logger.log('Gửi thông báo sang web đội lỗi, HTTP ' + code + '. Tạm nghỉ 5 phút.');
        cache.put('webdoi:off', '1', 300);
        return { sent: ok, error: code };
      }
      ok += Math.min(100, items.length - i);
    }
    return { sent: ok };
  } catch (e) { Logger.log('Lỗi gửi sang web đội: ' + e); return { sent: 0, error: String(e.message || e) }; }
}

/** Phiên bản của file này – lệnh ping liệt kê để biết đã dán đủ, đúng file chưa. Sửa file thì tăng số này. */
function ver_62_web_doi_() { return '4.20.1'; }
