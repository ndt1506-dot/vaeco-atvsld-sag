/* 32_phieu.gs – Phiếu checklist: xem chi tiết, ghi kết quả từ máy (saveBatch_), mở lại phiếu. */

/* ============================ PHIẾU: XEM CHI TIẾT ============================ */

function rowsByPhieu_(ym, tab, pid) {
  const sh = monthSheet_(ym, tab, false);
  if (!sh || sh.getLastRow() < 2) return [];
  const head = ensureHeaders_(sh, MON[tab]);
  const pc = head.indexOf('phieu_id') + 1;
  const hits = sh.getRange(2, pc, sh.getLastRow() - 1, 1).createTextFinder(pid).matchEntireCell(true).findAll();
  return hits.map((c) => {
    const v = sh.getRange(c.getRow(), 1, 1, head.length).getValues()[0];
    const o = {};
    head.forEach((h, j) => { if (h) o[h] = cellText_(v[j], h); });
    return o;
  });
}
function phieuDetail_(b, me) {
  const pid = String(b.phieu_id || '');
  const d = phieuDate_(pid);
  if (!d) throw new Error('Mã phiếu không hợp lệ');
  const ym = ymOf_(d);
  const asgs = mrows_(ym, 'PHAN_CONG');
  const a = asgs.find((x) => x.asg_id === pid) || null;
  const p = mrows_(ym, 'PHIEU').find((x) => x.phieu_id === pid) || null;
  const base = a || p;
  if (!base) throw new Error('Không tìm thấy phiếu');
  // v4.1.3: P2/P3 xem được phiếu của mọi đội mình quản lý (đội chính + mgr_teams), không chỉ đội chính
  if (me.role !== 'P1' && myTeams_(me).indexOf(base.team) < 0 && normId_(base.vaeco_id) !== normId_(me.vaeco_id)) throw new Error('FORBIDDEN: Phiếu của đội khác');
  const recs = rowsByPhieu_(ym, 'KET_QUA', pid);
  const fins = rowsByPhieu_(ym, 'PHAT_HIEN', pid).filter((f) => f.fix_status !== 'VOID');
  const co = a ? asgs.filter((x) => truthy_(x.active) && x.shift_date === a.shift_date && x.team === a.team && x.branch === a.branch && x.asg_id !== a.asg_id)
    .map((x) => ({ vaeco_id: x.vaeco_id, full_name: x.full_name })) : [];
  return { ok: true, assignment: asgOut_(base, p, co), phieu: p ? pub_(p) : null, records: recs, findings: fins };
}

/* ============================ GHI KẾT QUẢ (đồng bộ từ máy) ============================ */

/* Ảnh finding: không giới hạn 2 ảnh. Ảnh 1, 2 vẫn ghi vào cột photo1_/photo2_ như cũ (tương thích sổ cũ);
   toàn bộ danh sách ảnh (kể cả ảnh 3, 4…) lưu ở cột photos_json, link Drive của ảnh 3 trở đi ở photo_more_links. */
const PHOTO_MAX_PER_FINDING = 10;
function photoCols_(f, photos, keepIfMissing) {
  const list = (photos || []).filter((p) => p && p.file_id).sort((a, b) => Number(a.slot) - Number(b.slot)).slice(0, PHOTO_MAX_PER_FINDING);
  if (!list.length && keepIfMissing) return;
  [1, 2].forEach((n) => {
    const p = list[n - 1];
    if (p) { f['photo' + n + '_id'] = p.file_id; f['photo' + n + '_link'] = driveUrl_(p.file_id); f['photo' + n + '_info'] = JSON.stringify(p.info || {}); }
    else { f['photo' + n + '_id'] = ''; f['photo' + n + '_link'] = ''; f['photo' + n + '_info'] = ''; }
  });
  f.photo_count = list.length || '';
  f.photos_json = list.length ? JSON.stringify(list.map((p) => ({ slot: Number(p.slot) || 0, file_id: String(p.file_id), info: p.info || {} }))) : '';
  f.photo_more_links = list.slice(2).map((p) => driveUrl_(p.file_id)).join('\n');
}
function driveUrl_(id) { return 'https://drive.google.com/file/d/' + id + '/view'; }

function saveBatch_(b, me) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const pids = uniqIds_([].concat((b.records || []).map((r) => r.phieu_id), (b.phieus || []).map((h) => h.phieu_id)).map(String));
    const months = {};
    pids.forEach((pid) => { const d = phieuDate_(pid); if (d) months[ymOf_(d)] = 1; });
    const asg = {}, P_ = {};
    Object.keys(months).forEach((ym) => {
      mrows_(ym, 'PHAN_CONG').forEach((a) => { asg[a.asg_id] = a; });
      P_[ym] = mtab_(ym, 'PHIEU', true);
    });
    const pmap = {}, before = {};
    Object.keys(P_).forEach((ym) => P_[ym].rows.forEach((r) => { pmap[r.phieu_id] = r; before[r.phieu_id] = r.status; }));
    const saved = [], rejected = [];
    const canWrite = (pid) => {
      const a = asg[pid];
      if (!a || !truthy_(a.active)) return 'Phiếu không còn trong phân công';
      if (normId_(a.vaeco_id) !== normId_(me.vaeco_id)) return 'Chỉ người được phân công mới điền được phiếu này';
      if (before[pid] === 'submitted') return 'Phiếu đã nộp – nhờ P1/P2/P3 mở lại nếu cần sửa';
      return '';
    };
    // v4.20: phiếu đang được mở lại thì điền, nộp được đến reopen_until dù đã qua ngày
    const dayErr = (pid, when) => (dangMoLai_(pmap[pid], when) ? '' : dayRule_(asg[pid].shift_date, when, asg[pid].work_code));
    const byMonth = {};
    (b.records || []).forEach((rec) => {
      const err = canWrite(rec.phieu_id) || dayErr(rec.phieu_id, rec.updated_at);
      if (err) { rejected.push({ id: rec.record_id, error: err }); return; }
      if (String(rec.record_id).indexOf(rec.phieu_id + '_') !== 0) { rejected.push({ id: rec.record_id, error: 'Mã kết quả không hợp lệ' }); return; }
      const ym = ymOf_(phieuDate_(rec.phieu_id));
      (byMonth[ym] = byMonth[ym] || []).push(rec);
    });
    const touched = {};
    Object.keys(byMonth).forEach((ym) => {
      const sh = monthSheet_(ym, 'KET_QUA', true);
      const head = ensureHeaders_(sh, MON.KET_QUA);
      const idCol = head.indexOf('record_id');
      const last = sh.getLastRow();
      const ids = last > 1 ? sh.getRange(2, idCol + 1, last - 1, 1).getValues().map((x) => String(x[0])) : [];
      const pos = {};
      ids.forEach((id, i) => { pos[id] = i + 2; });
      const fresh = [];
      const ft = mtab_(ym, 'PHAT_HIEN', true);
      const fmap = {};
      ft.rows.forEach((f) => { fmap[f.finding_id] = f; });
      const extra = {};   // FD_<record_id> → [FD_<record_id>_2, _3…]
      Object.keys(fmap).forEach((k) => { const m = k.match(/^(FD_.+_[A-Z])_(\d+)$/); if (m) (extra[m[1]] = extra[m[1]] || []).push(k); });
      const fmine = (id) => [id].concat(extra[id] || []);
      byMonth[ym].forEach((rec) => {
        const a = asg[rec.phieu_id];
        const st = rec.status === 'NIL' || rec.status === 'FINDING' ? rec.status : '';
        const fid = 'FD_' + rec.record_id;
        const o = { record_id: rec.record_id, phieu_id: rec.phieu_id, shift_date: a.shift_date, team: a.team, branch: a.branch, to: a.to, zone: a.zone,
          item_id: rec.item_id, item_group: rec.item_group || '', buoi: rec.buoi || '', status: st, note: String(rec.note || '').slice(0, 2000),
          finding_id: st === 'FINDING' ? fid : '', vaeco_id: a.vaeco_id, full_name: a.full_name, created_at: rec.created_at || now_(),
          updated_at: rec.updated_at || now_(), synced_at: now_() };
        const vals = head.map((h) => (h ? sanitize_(o[h] === undefined ? '' : o[h]) : ''));
        if (pos[rec.record_id] > 0) sh.getRange(pos[rec.record_id], 1, 1, head.length).setValues([vals]);
        else if (!pos[rec.record_id]) { fresh.push(vals); pos[rec.record_id] = -1; }
        // Mỗi finding của mục là 1 dòng PHAT_HIEN: FD_<record_id> (finding 1), FD_<record_id>_2, _3…
        const keep = {};
        if (st === 'FINDING') {
          recFindings_(rec).forEach((x) => {
            const id = x.n === 1 ? fid : fid + '_' + x.n;
            keep[id] = 1;
            let f = fmap[id];
            if (!f) { f = { finding_id: id, reported_by: me.vaeco_id, reported_name: me.full_name, reported_at: x.found_at || rec.found_at || now_(), fix_status: 'OPEN', source: 'Checklist' }; ft.rows.push(f); fmap[id] = f; }
            if (f.fix_status === 'VOID') f.fix_status = 'OPEN';
            Object.assign(f, { record_id: rec.record_id, phieu_id: rec.phieu_id, shift_date: a.shift_date, team: a.team, branch: a.branch, to: a.to, zone: a.zone,
              buoi: rec.buoi || '', item_id: rec.item_id, item_group: rec.item_group || '', item_content: String(rec.item_content || '').slice(0, 500), note: x.note });
            if (x.photos) photoCols_(f, x.photos, false);
            f.updated_by = me.vaeco_id; f.updated_at = now_(); f._dirty = true;
          });
        }
        fmine(fid).forEach((id) => {
          const f = fmap[id];
          if (!f || keep[id] || f.fix_status === 'VOID' || f.fix_status === 'CLOSED') return;
          f.fix_status = 'VOID'; f.updated_by = me.vaeco_id; f.updated_at = now_(); f._dirty = true;
        });
        touched[rec.phieu_id] = 1;
        saved.push(rec.record_id);
      });
      if (fresh.length) sh.getRange(Math.max(sh.getLastRow(), 1) + 1, 1, fresh.length, head.length).setValues(fresh);
      save_(ft);
    });
    (b.phieus || []).forEach((h) => {
      let err = canWrite(h.phieu_id);
      if (!err && ymd_() < asg[h.phieu_id].shift_date) err = dayRule_(asg[h.phieu_id].shift_date, '', asg[h.phieu_id].work_code);
      if (!err && h.status === 'submitted') err = dayErr(h.phieu_id, h.submitted_at);
      if (err) { rejected.push({ id: h.phieu_id, error: err }); return; }
      const a = asg[h.phieu_id];
      let r = pmap[h.phieu_id];
      if (!r) { r = { phieu_id: h.phieu_id, status: 'draft', started_at: h.started_at || now_() }; P_[ymOf_(a.shift_date)].rows.push(r); pmap[h.phieu_id] = r; }
      Object.assign(r, { shift_date: a.shift_date, team: a.team, branch: a.branch, vaeco_id: a.vaeco_id, full_name: a.full_name, to: a.to, zone: a.zone });
      if (!r.started_at) r.started_at = h.started_at || now_(); // dòng phiếu do reopenPhieu_ tạo sẵn để làm bù
      if (h.total !== undefined) r.total = Number(h.total) || 0;
      if (h.done !== undefined) r.done = Number(h.done) || 0;
      if (h.status === 'submitted' && r.status !== 'submitted') { r.status = 'submitted'; r.submitted_at = h.submitted_at || now_(); }
      r.updated_by = me.vaeco_id; r.updated_at = now_(); r._dirty = true;
      touched[h.phieu_id] = 1;
      saved.push(h.phieu_id);
    });
    Object.keys(touched).forEach((pid) => {
      let r = pmap[pid];
      const a = asg[pid];
      if (!r) {
        if (!a) return;
        r = { phieu_id: pid, status: 'draft', started_at: now_(), shift_date: a.shift_date, team: a.team, branch: a.branch, vaeco_id: a.vaeco_id, full_name: a.full_name, to: a.to, zone: a.zone };
        P_[ymOf_(a.shift_date)].rows.push(r); pmap[pid] = r;
      }
      recountPhieu_(r);
      r._dirty = true;
    });
    Object.keys(P_).forEach((ym) => save_(P_[ym]));
    return { ok: true, saved: saved, rejected: rejected };
  } finally { lock.releaseLock(); }
}
/** Danh sách finding của 1 kết quả: rec.findings (app mới, nhiều finding / mục) hoặc 1 finding = rec.note + rec.photos (app cũ) */
function recFindings_(rec) {
  const all = rec.photos;
  if (Array.isArray(rec.findings) && rec.findings.length) {
    const seen = {};
    return rec.findings.slice(0, 10).map((x) => ({ n: Math.max(1, Math.floor(Number(x.n) || 1)), note: String(x.note || '').slice(0, 2000), found_at: x.found_at || '' }))
      .filter((x) => (seen[x.n] ? false : (seen[x.n] = true)))
      .map((x) => Object.assign(x, { photos: all ? all.filter((p) => (Number(p.fn) || 1) === x.n) : undefined }));
  }
  return [{ n: 1, note: String(rec.note || '').slice(0, 2000), found_at: rec.found_at || '', photos: all }];
}
function recountPhieu_(r) {
  const ym = ymOf_(r.shift_date);
  const recs = rowsByPhieu_(ym, 'KET_QUA', r.phieu_id);
  r.nil = recs.filter((x) => x.status === 'NIL').length;
  r.finding = recs.filter((x) => x.status === 'FINDING').length;
  const fins = rowsByPhieu_(ym, 'PHAT_HIEN', r.phieu_id).filter((f) => f.fix_status !== 'VOID');
  r.open_findings = fins.filter((f) => f.fix_status !== 'CLOSED').length;
  r.first_finding_at = fins.map((f) => String(f.reported_at || '')).filter(Boolean).sort()[0] || '';
}
/** Phiếu đang được mở lại và lúc `when` (trống = bây giờ) còn trong hạn điền lại */
function dangMoLai_(r, when) {
  if (!r || !r.reopen_until || r.status === 'submitted') return false;
  const t = when ? new Date(when).getTime() : Date.now();
  return (isNaN(t) ? Date.now() : t) < new Date(r.reopen_until).getTime();
}
/** Mở lại phiếu đã nộp để người được phân công hôm đó kiểm tra lại và ghi thêm finding (P1, P2, P3 của đội; v4.20: cả khi đã qua ngày).
 *  v4.22: phiếu của ngày đã qua mà chưa nộp lần nào (chưa làm hoặc làm dở) cũng mở được để làm bù; phiếu mang dấu lam_bu_at, lam_bu_by mãi về sau.
 *  Phiếu mở lại mà hết hạn chưa nộp lại thì mở lại được lần nữa. Sổ tháng đã đóng thì không, trừ phiếu của hôm qua (như uploadPhoto_). */
function reopenPhieu_(b, me) {
  const d = phieuDate_(b.phieu_id);
  if (!d) throw new Error('Mã phiếu không hợp lệ');
  const ym = ymOf_(d);
  let r = null, bu = false;
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const a = mrows_(ym, 'PHAN_CONG').find((x) => x.asg_id === b.phieu_id);
    const t = mtab_(ym, 'PHIEU', !!a); // chưa ai chấm thì phiếu chưa có dòng trong PHIEU
    r = (t && t.rows.find((x) => x.phieu_id === b.phieu_id)) || null;
    if (!a && !r) throw new Error('Không tìm thấy phiếu');
    assertTeam_(me, (r || a).team);
    if (!a || !truthy_(a.active)) throw new Error('Phiếu không còn trong phân công');
    bu = (!r || r.status !== 'submitted') && !(r && r.first_submitted_at); // chưa nộp lần nào
    if (bu && Date.now() < fillClose_(d, a.work_code)) throw new Error('Phiếu chưa nộp và còn trong giờ điền nên không cần mở');
    if (dangMoLai_(r)) throw new Error('Phiếu này đang được mở lại rồi');
    if (props_().getProperty(P + 'CLOSED_' + ym) && d < addDays_(ymd_(), -1)) throw new Error('Sổ tháng ' + ymLabel_(ym) + ' đã đóng – ghi finding mới bằng Báo nhanh');
    if (!r) {
      r = { phieu_id: a.asg_id, shift_date: a.shift_date, team: a.team, branch: a.branch, vaeco_id: a.vaeco_id, full_name: a.full_name, to: a.to, zone: a.zone };
      t.rows.push(r);
    }
    if (bu) { r.lam_bu_at = now_(); r.lam_bu_by = me.vaeco_id; }
    else if (!r.first_submitted_at) r.first_submitted_at = r.submitted_at;
    r.status = 'draft'; r.submitted_at = '';
    r.reopened_at = now_(); r.reopened_by = me.vaeco_id;
    r.reopen_until = Utilities.formatDate(new Date(Date.now() + REOPEN_HOURS * 36e5), TZ, "yyyy-MM-dd'T'HH:mm:ssXXX");
    r.updated_by = me.vaeco_id; r.updated_at = now_(); r._dirty = true;
    save_(t);
  } finally { lock.releaseLock(); }
  audit_(me, bu ? 'moLamBu' : 'reopenPhieu', b.phieu_id, r.reopen_until);
  if (normId_(r.vaeco_id) !== normId_(me.vaeco_id)) {
    try {
      const han = Utilities.formatDate(new Date(r.reopen_until), TZ, 'HH:mm dd/MM');
      pushSend_([{ to: r.vaeco_id, tag: 'reopen-' + r.phieu_id, url: './#deploy', title: (bu ? 'Làm bù checklist ' : 'Kiểm tra lại checklist ') + BRANCH_LABEL[r.branch] + ' ngày ' + fmtVn_(d),
        body: me.full_name + (bu ? ' đã mở phiếu bạn chưa nộp để làm bù. Chấm đủ rồi ký nộp trước ' : ' đã mở lại phiếu của bạn. Kiểm tra lại, ghi thêm finding rồi ký nộp lại trước ') + han + '.' }]);
    } catch (e) { Logger.log('Lỗi gửi thông báo mở lại phiếu: ' + e); }
  }
  return { ok: true, phieu: pub_(r) };
}

/** Phiên bản của file này – lệnh ping liệt kê để biết đã dán đủ, đúng file chưa. Sửa file thì tăng số này. */
function ver_32_phieu_() { return '4.22.0'; }
