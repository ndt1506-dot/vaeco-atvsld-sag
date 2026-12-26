/* 60_thong_bao.gs – Thông báo đẩy: đăng ký máy, nhắc 7:00, nhắc trước ca, báo cần người thay. */

/* ============================ THÔNG BÁO ĐẨY ============================ */

function pushSend_(msgs) {
  if (!msgs || !msgs.length) return { sent: 0, failed: 0, devices: 0 };
  const t = cfg_('PUSH_SUBS');
  const keys = vapid_(), cache = {};
  const reqs = [], meta = [];
  msgs.forEach((m) => {
    t.rows.filter((s) => truthy_(s.active) && normId_(s.vaeco_id) === normId_(m.to)).forEach((s) => {
      try {
        const payload = utf8_(JSON.stringify({ title: m.title, body: m.body, url: m.url || './', tag: m.tag || '', kind: m.kind, date: m.date }));
        reqs.push({
          url: s.endpoint, method: 'post', contentType: 'application/octet-stream', muteHttpExceptions: true,
          payload: s8_(pushEncrypt_({ p256dh: s.p256dh, auth: s.auth }, payload)),
          headers: { TTL: String(m.ttl || PUSH_TTL), 'Content-Encoding': 'aes128gcm', Urgency: 'high', Authorization: vapidHeader_(s.endpoint, keys, cache) },
        });
        meta.push(s);
      } catch (e) { s.last_error = now_() + ' ' + String(e.message || e).slice(0, 150); s._dirty = true; }
    });
  });
  let sent = 0, failed = 0;
  if (reqs.length) {
    UrlFetchApp.fetchAll(reqs).forEach((r, i) => {
      const s = meta[i], code = r.getResponseCode();
      if (code >= 200 && code < 300) { sent++; s.last_ok = now_(); s.last_error = ''; }
      else { failed++; s.last_error = now_() + ' HTTP ' + code + ' ' + String(r.getContentText() || '').slice(0, 150); if (code === 404 || code === 410) s.active = false; }
      s._dirty = true;
    });
  }
  save_(t);
  webDoiPush_(msgs); // v4.6: người của đội có web riêng nhận thêm ở web đội
  return { sent: sent, failed: failed, devices: reqs.length };
}
/* v4.3.0 – lời thông báo theo mẫu chủ app (12/2026):
 *  tiêu đề "Bạn được phân công kiểm tra SAG & ATVSLĐ", dòng ngày "Thứ 4 (16/12/26) · Đội 5 · Ca HC (7h30-16h30 <9h>)". */
/** Các nhánh trong danh sách phân công → "SAG", "ATVSLĐ" hoặc "SAG & ATVSLĐ" (SAG luôn đứng trước). */
function brsText_(list) {
  const s = {};
  list.forEach((a) => { s[a.branch] = 1; });
  return ['SAG', 'ATVSLD'].filter((b) => s[b]).map((b) => BRANCH_LABEL[b]).join(' & ');
}
/** "Ca HC (7h30-16h30 <9h>)"; không có mã ca → ''. */
function caText_(code) { if (!code) return ''; const s = shiftText_(code); return 'Ca ' + code + (s ? ' (' + s + ')' : ''); }
/** "Thứ 4 (16/12/26) · Đội 5 · Ca HC (7h30-16h30 <9h>)"; brs (nếu có) chen sau ngày. */
function dayLine_(date, team, code, brs) {
  const ca = caText_(code);
  return DOW_VN[isoDow_(date)] + ' (' + fmtVn_(date) + ')' + (brs ? ' · ' + brs : '') + (team ? ' · ' + team : '') + (ca ? ' · ' + ca : '');
}
function asgLine_(a) { return dayLine_(a.shift_date, a.team, a.work_code, BRANCH_LABEL[a.branch]); }
/** Gom các lượt phân công theo ngày + đội → mỗi ngày một dòng; ghi nhánh trong dòng chỉ khi khác tiêu đề. */
function dayLines_(list, titleBrs) {
  const by = {}, keys = [];
  list.forEach((a) => { const k = a.shift_date + '|' + a.team; if (!by[k]) { by[k] = []; keys.push(k); } by[k].push(a); });
  keys.sort();
  return keys.map((k) => { const g = by[k], b = brsText_(g); return dayLine_(g[0].shift_date, g[0].team, g[0].work_code, b === titleBrs ? '' : b); });
}
function assignmentPushes_(changes) {
  const today = ymd_();
  const by = {};
  changes.forEach((c) => {
    if (!c.a || String(c.a.shift_date) < today) return;
    const p = normId_(c.a.vaeco_id);
    (by[p] = by[p] || { add: [], del: [] })[c.removed ? 'del' : 'add'].push(c.a);
  });
  const msgs = [];
  Object.keys(by).forEach((p) => {
    const g = by[p];
    if (g.add.length) {
      g.add.sort((x, y) => (x.shift_date < y.shift_date ? -1 : 1));
      const brs = brsText_(g.add);
      const lines = dayLines_(g.add, brs);
      msgs.push({ to: p, tag: 'asg-' + p + '-' + g.add[0].shift_date, url: './?date=' + g.add[0].shift_date,
        // v4.3.1: tiêu đề ngắn để thông báo thu gọn vẫn đọc được; câu đầy đủ là dòng đầu nội dung
        title: 'Phân công ' + brs,
        body: 'Bạn được phân công kiểm tra ' + brs + '\n' + lines.slice(0, 6).join('\n') + (lines.length > 6 ? '\n…' : '') + '\nApp sẽ nhắc lại lúc 7:00 sáng, khi mở từng phần checklist, 60 và 20 phút trước khi hết ca.' });
    }
    if (g.del.length) msgs.push({ to: p, tag: 'asg-del-' + p + '-' + g.del[0].shift_date, title: 'Đã hủy phân công', body: g.del.slice(0, 6).map(asgLine_).join('\n'), url: './' });
  });
  return msgs;
}
function notifyAssignments_(changes) {
  try { return pushSend_(assignmentPushes_(changes)); } catch (e) { Logger.log('Lỗi gửi thông báo phân công: ' + e); return { error: String(e.message || e) }; }
}
function pushKey_() { return { ok: true, key: vapid_().pub }; }
function pushSubscribe_(b, me) {
  const s = b.subscription || {};
  const k = s.keys || {};
  if (!PUSH_HOSTS.test(String(s.endpoint || ''))) throw new Error('Địa chỉ nhận thông báo không hợp lệ');
  ecPoint_(unb64u_(k.p256dh));
  if (unb64u_(k.auth).length < 16) throw new Error('Khóa xác thực thông báo không hợp lệ');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const t = cfg_('PUSH_SUBS');
    let r = t.rows.find((x) => x.endpoint === s.endpoint);
    if (!r) { r = { endpoint: s.endpoint, created_at: now_() }; t.rows.push(r); }
    Object.assign(r, { vaeco_id: me.vaeco_id, p256dh: k.p256dh, auth: k.auth, device: String(b.device || '').slice(0, 80), active: true, updated_at: now_(), _dirty: true });
    save_(t);
  } finally { lock.releaseLock(); }
  return { ok: true };
}
function pushUnsubscribe_(b, me) {
  const t = cfg_('PUSH_SUBS');
  const r = t.rows.find((x) => x.endpoint === b.endpoint && normId_(x.vaeco_id) === normId_(me.vaeco_id));
  if (r) { r.active = false; r.updated_at = now_(); r._dirty = true; save_(t); }
  return { ok: true };
}
function pushTest_(b, me) {
  const res = pushSend_([{ to: me.vaeco_id, title: 'Thông báo thử', body: 'Máy này sẽ nhận lịch kiểm tra SAG/ATVSLĐ của ' + me.full_name + '.', url: './', tag: 'test' }]);
  return { ok: true, sent: res.sent, failed: res.failed, devices: res.devices };
}
/** Trigger một lần đúng 7:00: nhắc người được phân công trong ngày (đọc PHAN_CONG của sổ tháng). */
function pushMorning() {
  const today = ymd_();
  try {
    if (props_().getProperty(P + 'PUSH_DONE') === today) return;
    props_().setProperty(P + 'PUSH_DONE', today);
    const by = {};
    const off = {};
    try { needReplace_(ymOf_(today)).forEach((x) => { off[x.a.asg_id] = 1; }); } catch (e) { /* bỏ qua */ }
    mrows_(ymOf_(today), 'PHAN_CONG').filter((a) => truthy_(a.active) && a.shift_date === today && !off[a.asg_id]) // người hôm nay nghỉ không nhắc
      .forEach((a) => { const p = normId_(a.vaeco_id); (by[p] = by[p] || []).push(a); });
    const msgs = Object.keys(by).map((p) => {
      const brs = brsText_(by[p]);
      const a0 = by[p][0];
      // v4.3.0: "Bạn có lịch kiểm tra SAG & ATVSLĐ vào ca HC hôm nay"
      return { to: p, tag: 'morning-' + today, url: './?date=' + today,
        title: 'Hôm nay kiểm tra ' + brs,
        body: 'Bạn có lịch kiểm tra ' + brs + (a0.work_code ? ' vào ca ' + a0.work_code : '') + ' hôm nay\n' + dayLine_(today, a0.team, a0.work_code) + '\nThực hiện trong giờ ca. Mở app để điền checklist.' };
    });
    const r = pushSend_(msgs);
    Logger.log('Nhắc lịch ' + today + ': ' + msgs.length + ' người, ' + r.sent + ' thiết bị nhận');
  } finally { pushSchedule(); }
}
function pushSchedule() {
  ScriptApp.getProjectTriggers().filter((t) => t.getHandlerFunction() === 'pushMorning').forEach((t) => ScriptApp.deleteTrigger(t));
  const today = ymd_();
  let at = new Date(today + 'T' + ('0' + PUSH_MORNING_HOUR).slice(-2) + ':00:00+07:00');
  if (at.getTime() <= Date.now() || props_().getProperty(P + 'PUSH_DONE') === today) at = new Date(at.getTime() + 864e5);
  ScriptApp.newTrigger('pushMorning').timeBased().at(at).create();
  return at;
}

/** Phiên bản của file này – lệnh ping liệt kê để biết đã dán đủ, đúng file chưa. Sửa file thì tăng số này. */
function ver_60_thong_bao_() { return '4.9.0'; }
