/* 33_phat_hien.gs – Finding: báo nhanh ngoài phiếu và khắc phục (updateFinding_). */

/* ============================ FINDING BÁO NHANH (ai cũng báo được) ============================ */

const QUICK_RE = /^FA_(\d{4})(\d{2})(\d{2})_([A-Z0-9]+)_(VAE\d+)_([A-Za-z0-9]{4,12})$/;
function saveQuick_(b, me) {
  const items = {};
  cfg_('HANG_MUC').rows.forEach((r) => { if (r.item_id) items[r.item_id] = r; });
  const saved = [], rejected = [], byMonth = {};
  (b.findings || []).forEach((q) => {
    const id = String(q.finding_id || '');
    const m = id.match(QUICK_RE);
    let err = '';
    const d = m ? m[1] + '-' + m[2] + '-' + m[3] : '';
    const team = me.role === 'P1' ? String(q.team || me.team || '') : me.team;
    const it = items[q.item_id];
    if (!m) err = 'Mã finding không hợp lệ';
    else if (m[5] !== normId_(me.vaeco_id)) err = 'Chỉ người báo mới sửa được finding này';
    else if (d > ymd_()) err = 'Ngày không hợp lệ';
    else if (d < addDays_(ymd_(), -7)) err = 'Finding chưa gửi quá 7 ngày – báo P2 nhập lại';
    else if (props_().getProperty(P + 'CLOSED_' + ymOf_(d))) err = 'Sổ tháng ' + ymLabel_(ymOf_(d)) + ' đã đóng';
    else if (!teamInfo_(team)) err = 'Không có đội ' + team;
    else if (!it) err = 'Loại finding không còn trong danh mục';
    else if (it.team && it.team !== '*' && it.team !== team) err = 'Loại finding không thuộc ' + team;
    if (err) { rejected.push({ id: id, error: err }); return; }
    (byMonth[ymOf_(d)] = byMonth[ymOf_(d)] || []).push({ q: q, d: d, team: team, it: it });
  });
  const fresh = [];
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    Object.keys(byMonth).forEach((ym) => {
      const ft = mtab_(ym, 'PHAT_HIEN', true);
      byMonth[ym].forEach((x) => {
        const q = x.q, it = x.it;
        const t = teamInfo_(x.team);
        let f = ft.rows.find((r) => r.finding_id === q.finding_id);
        if (!f) {
          f = { finding_id: q.finding_id, record_id: q.finding_id, phieu_id: '', reported_by: me.vaeco_id, reported_name: me.full_name,
            reported_at: q.found_at || now_(), fix_status: 'OPEN', source: 'Báo nhanh' };
          ft.rows.push(f); fresh.push(f);
        }
        const duty = dutyTo_(t.to_rule, x.d);
        Object.assign(f, { shift_date: x.d, team: x.team, branch: it.branch, to: me.to || '', zone: toLabel_(t.to_rule, me.to) || dutyLabel_(t.to_rule, duty),
          buoi: PHASE_LABEL[q.buoi] || q.buoi === 'S' || q.buoi === 'C' ? q.buoi : '', item_id: it.item_id, item_group: it.group,
          item_content: String(it.content || '').replace(/\[\[|\]\]/g, '').slice(0, 500), note: String(q.note || '').slice(0, 2000) });
        photoCols_(f, q.photos, false);
        f.updated_by = me.vaeco_id; f.updated_at = now_(); f._dirty = true;
        saved.push(q.finding_id);
      });
      save_(ft);
    });
    if (saved.length) audit_(me, 'saveQuick', saved.join(' '), '');
  } finally { lock.releaseLock(); }
  if (fresh.length) {
    try {
      const mgr = cfg_('USERS').rows.filter((u) => truthy_(u.active) && (roleOf_(u.role) === 'P2' || roleOf_(u.role) === 'P3') && normId_(u.vaeco_id) !== normId_(me.vaeco_id));
      const msgs = [];
      fresh.forEach((f) => mgr.filter((u) => u.team === f.team).forEach((u) => msgs.push({
        to: u.vaeco_id, tag: 'fa-' + f.finding_id, title: 'Finding mới – ' + BRANCH_LABEL[f.branch] + ' · ' + f.item_group,
        body: me.full_name + ' (' + me.vaeco_id + ')' + (f.zone ? ' · ' + f.zone : '') + (f.note ? '\n' + String(f.note).slice(0, 120) : ''), url: './',
      })));
      pushSend_(msgs);
    } catch (e) { Logger.log('Lỗi gửi thông báo finding: ' + e); }
  }
  return { ok: true, saved: saved, rejected: rejected };
}

/* ============================ FINDING: KHẮC PHỤC ============================ */

function findingDate_(fid) {
  const pid = (fid.match(/^FD_(PC_\d{8}_[A-Z0-9]+_(?:SAG|ATVSLD)_VAE\d+)_/) || [])[1] || '';
  if (pid) return { pid: pid, date: phieuDate_(pid) };
  const qa = fid.match(QUICK_RE);
  if (qa) return { pid: '', date: qa[1] + '-' + qa[2] + '-' + qa[3] };
  return null;
}
/* Ảnh khắc phục: tải lên cùng thư mục ảnh finding (Anh_Finding/<tháng>/<đội>/<nhánh>), tên <finding_id>_KP_<n>.
   b.fix_photos = [{ data (base64), mime, info }] thêm mới; b.fix_photo_remove = [file_id] bỏ khỏi danh sách (tệp vẫn giữ trên Drive). */
const FIX_PHOTO_MAX = 10;
function fixPhotos_(f, fid, ym, b, me) {
  let list = [];
  try { list = JSON.parse(f.fix_photos_json || '[]') || []; } catch (e) { list = []; }
  const before = JSON.stringify(list);
  if (Array.isArray(b.fix_photo_remove) && b.fix_photo_remove.length) {
    const rm = b.fix_photo_remove.map(String);
    list = list.filter((p) => rm.indexOf(String(p.file_id)) < 0);
  }
  const add = Array.isArray(b.fix_photos) ? b.fix_photos.slice(0, Math.max(0, FIX_PHOTO_MAX - list.length)) : [];
  if (add.length) {
    const team = String(f.team || '').replace(/[\\/:*?"<>|]/g, '') || 'Khac';
    const folder = child_(child_(child_(child_(rootFolder_(), 'Anh_Finding'), ym), team), f.branch || 'Khac');
    let slot = list.reduce((m, p) => Math.max(m, Number(p.slot) || 0), 0);
    add.forEach((x) => {
      const bytes = Utilities.base64Decode(String(x.data || '').replace(/^data:[^,]*,/, ''));
      if (!bytes.length) return;
      if (bytes.length > PHOTO_MAX_BYTES) throw new Error('Ảnh quá lớn (' + Math.round(bytes.length / 1024) + ' KB)');
      const mime = /^image\/(jpeg|webp|png)$/.test(x.mime) ? x.mime : 'image/jpeg';
      slot++;
      const name = fid + '_KP_' + slot + '.' + mime.split('/')[1].replace('jpeg', 'jpg');
      const file = folder.createFile(Utilities.newBlob(bytes, mime, name));
      file.setDescription(JSON.stringify(Object.assign({ by: me.vaeco_id, at: now_(), kind: 'khac_phuc' }, x.info || {})).slice(0, 900));
      list.push({ slot: slot, file_id: file.getId(), info: x.info || {} });
    });
  }
  if (JSON.stringify(list) === before) return;
  f.fix_photos_json = list.length ? JSON.stringify(list) : '';
  f.fix_photo_links = list.map((p) => driveUrl_(p.file_id)).join('\n');
}
function updateFinding_(b, me) {
  const fid = String(b.finding_id || '');
  const fd = findingDate_(fid);
  if (!fd) throw new Error('Mã finding không hợp lệ');
  const ym = ymOf_(fd.date);
  const st = b.fix_status === 'CLOSED' ? 'CLOSED' : 'OPEN';
  let f = null;
  const lock = LockService.getScriptLock(); // v4.18: cả đội khắc phục được nên hai người có thể ghi cùng lúc
  lock.waitLock(30000);
  try {
    const t = mtab_(ym, 'PHAT_HIEN', false);
    f = t && t.rows.find((x) => x.finding_id === fid);
    if (!f) throw new Error('Không tìm thấy finding');
    if (!canFixFinding_(me, f)) throw new Error('FORBIDDEN: ' + (myTeams_(me).indexOf(f.team) < 0 ? 'Finding của đội khác' : 'Finding này đã có người khắc phục – chỉ người đó, người báo hoặc P1/P2/P3 của đội sửa được'));
    if (st === 'CLOSED' && f.fix_status !== 'CLOSED') { f.closed_at = now_(); f.closed_by = me.vaeco_id; }
    if (st === 'OPEN') { f.closed_at = ''; f.closed_by = ''; }
    f.fix_status = st;
    if (b.fix_note !== undefined) f.fix_note = String(b.fix_note || '').slice(0, 1000);
    fixPhotos_(f, fid, ym, b, me);
    f.updated_by = me.vaeco_id; f.updated_at = now_(); f._dirty = true;
    save_(t);
    if (fd.pid) {
      const ps = mtab_(ym, 'PHIEU', false);
      const r = ps && ps.rows.find((x) => x.phieu_id === fd.pid);
      if (r) { recountPhieu_(r); r._dirty = true; save_(ps); }
    }
  } finally { lock.releaseLock(); }
  audit_(me, 'updateFinding', fid, st);
  return { ok: true, finding: pub_(f) };
}

/** Phiên bản của file này – lệnh ping liệt kê để biết đã dán đủ, đúng file chưa. Sửa file thì tăng số này. */
function ver_33_phat_hien_() { return '4.18.0'; }
