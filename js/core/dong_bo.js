/* core/dong_bo.js – Mạng / đồng bộ phiếu chờ gửi. (tách từ core.js, v4.2) */
'use strict';

/* ---------- mạng / đồng bộ ---------- */
function renderNet() {
  const b = $('#netBadge');
  const on = navigator.onLine;
  b.className = 'net ' + (on ? 'on' : 'off');
  b.textContent = on ? 'Online' : 'Offline';
}
function renderSyncBtn() {
  const b = $('#syncBtn');
  b.classList.toggle('spin', S.syncing);
  b.classList.toggle('has', S.pending > 0);
  b.classList.toggle('err', S.errors > 0);
  $('#syncCnt').textContent = S.pending;
  b.setAttribute('aria-label', `Đồng bộ (${S.pending} mục chờ)`);
}
const mine = (o) => S.user && o.local_by === S.user.vaeco_id;
async function refreshCounts() {
  if (!S.user) return;
  const [r, p] = await Promise.all([DB.all('records'), DB.all('phieus')]);
  const dirty = [...r, ...p].filter((x) => mine(x) && x.sync !== 'synced');
  S.pending = dirty.length;
  S.errors = dirty.filter((x) => x.sync === 'error').length;
  renderSyncBtn();
  if (typeof renderCamFab === 'function') renderCamFab();
}
let syncTimer = null;
function scheduleSync() { clearTimeout(syncTimer); syncTimer = setTimeout(() => syncNow(false), 1500); }
const needsUpload = (r) => (r.photos || []).some((p) => p.data && (!p.file_id || p.replace));

/** Máy chủ báo phiếu này đã nộp mà máy này còn mục chờ gửi (nộp ở máy khác hay web khác, hoặc nộp rồi mà mất mạng lúc nhận trả lời): lấy theo máy chủ để thôi báo đỏ mãi (4.18.3).
 *  Chỉ giữ lại finding mà máy chủ chưa có: không tự bỏ, chờ mở lại phiếu thì tự gửi. Trả về số finding còn giữ. */
async function theoPhieuDaNop(pid) {
  const j = await api('phieuDetail', { phieu_id: pid });
  if (!j.phieu || j.phieu.status !== 'submitted') return 0; // vừa được mở lại: lần đồng bộ sau gửi như thường
  const sv = new Map((j.records || []).map((r) => [r.record_id, r])), chu = (x) => String(x || '').trim();
  let giu = 0;
  for (const r of await DB.byIndex('records', 'phieu', pid)) {
    if (r.sync !== 'error' || !DA_NOP.test(r.error || '')) continue;
    const s = sv.get(r.record_id);
    if (r.status === 'FINDING' && !(s && s.status === 'FINDING' && chu(s.note) === chu(r.note))) { giu++; continue; }
    if (!s) { await DB.del('records', r.record_id); continue; }
    r.sync = 'synced'; r.error = '';
    if (s.status !== r.status) { r.status = s.status; r.note = s.note || ''; r.updated_at = ''; } // updated_at trống: refreshFromServer lấy đủ phần còn lại
    await DB.put('records', r);
  }
  const p = await DB.get('phieus', pid);
  if (p) {
    Object.assign(p, { status: 'submitted', submitted_at: j.phieu.submitted_at || p.submitted_at || '', total: j.phieu.total || p.total, done: j.phieu.done || p.done, sync: 'synced', error: '' });
    await DB.put('phieus', p);
  }
  if (typeof DP !== 'undefined' && DP.loaded) delete DP.loaded[pid]; // màn chấm lấy lại đủ ảnh, finding từ máy chủ
  return giu;
}
const DA_NOP = /^Phiếu đã nộp/;

async function syncNow(manual) {
  if (S.syncing || !S.user) return;
  if (!S.token) { if (manual) showLogin('Đăng nhập lại để gửi dữ liệu'); return; }
  if (!navigator.onLine || !apiUrl()) { if (manual) toast('Đang offline – dữ liệu được giữ trên máy và tự gửi khi có mạng', 'warn'); return; }
  S.syncing = true; renderSyncBtn();
  let sent = 0, bad = 0, moi = 0, lastErr = ''; // moi: lỗi chưa báo lần nào, tự đồng bộ thì chỉ báo lỗi mới
  const daNop = new Set();
  try {
    // 1) ảnh finding → Google Drive
    const withPhotos = (await DB.all('records')).filter((r) => mine(r) && r.sync !== 'synced' && r.status === 'FINDING' && needsUpload(r));
    for (const r of withPhotos) {
      for (const p of (r.photos || [])) {
        if (!p.data || (p.file_id && !p.replace)) continue;
        const quick = r.kind === 'quick';
        const ph = quick ? null : await DB.get('phieus', r.phieu_id);
        const up = await api('uploadPhoto', {
          finding_id: quick ? r.record_id : 'FD_' + r.record_id, slot: p.slot, data: p.data.slice(p.data.indexOf(',') + 1), mime: p.mime, info: p.info,
          team: quick ? r.team : ph && ph.asg ? ph.asg.team : '', replace: !!p.replace,
        });
        const cur = await DB.get('records', r.record_id);
        const cp = cur && (cur.photos || []).find((x) => x.slot === p.slot && x.data === p.data);
        if (cp) { cp.file_id = up.file_id; cp.url = up.url; cp.replace = false; await DB.put('records', cur); }
        await DB.put('cache', { key: up.file_id, data: p.data, info: p.info, t: Date.now() });
      }
    }
    // 2) kết quả + phiếu (theo lô 80 mục)
    const ready = (await DB.all('records')).filter((x) => mine(x) && x.sync !== 'synced' && !(x.status === 'FINDING' && needsUpload(x)));
    // 2a) finding báo nhanh (không gắn phiếu)
    const qs = ready.filter((x) => x.kind === 'quick');
    if (qs.length) {
      const qsnap = new Map(qs.map((x) => [x.record_id, x.updated_at]));
      const j = await api('saveQuick', { findings: qs.map((r) => ({ finding_id: r.record_id, team: r.team, item_id: r.item_id, buoi: r.buoi, note: r.note || '',
        found_at: r.found_at, photos: (r.photos || []).map((p) => ({ slot: p.slot, file_id: p.file_id || '', info: p.info || {} })) })) });
      const rej = new Map((j.rejected || []).map((x) => [x.id, x.error]));
      for (const r of qs) {
        const cur = await DB.get('records', r.record_id);
        if (!cur) continue;
        if (rej.has(r.record_id)) { if (cur.error !== rej.get(r.record_id)) moi++; cur.sync = 'error'; cur.error = rej.get(r.record_id); bad++; lastErr = cur.error; }
        else if (cur.updated_at === qsnap.get(r.record_id)) { cur.sync = 'synced'; cur.error = ''; cur.synced_at = nowIso(); sent++; }
        await DB.put('records', cur);
      }
    }
    // 2b) kết quả checklist
    const recs = ready.filter((x) => x.kind !== 'quick');
    const phs = (await DB.all('phieus')).filter((x) => mine(x) && x.sync !== 'synced');
    const chunks = [];
    for (let i = 0; i < Math.max(recs.length, 1); i += 80) chunks.push(recs.slice(i, i + 80));
    const stripRec = (r) => ({ record_id: r.record_id, phieu_id: r.phieu_id, item_id: r.item_id, item_group: r.item_group, item_content: r.item_content, buoi: r.buoi,
      status: r.status || '', note: r.note || '', found_at: r.found_at || '', created_at: r.created_at, updated_at: r.updated_at,
      findings: Array.isArray(r.findings) ? r.findings.map((f) => ({ n: f.n, note: f.note || '', found_at: f.found_at || '' })) : undefined,
      photos: (r.photos || []).map((p) => ({ slot: p.slot, fn: Number(p.fn) || 1, file_id: p.file_id || '', info: p.info || {} })) });
    for (let ci = 0; ci < chunks.length; ci++) {
      const records = chunks[ci];
      // phiếu chỉ gửi ở lô cuối, sau khi kết quả đã lên (để "đã nộp" không chặn kết quả của chính lần nộp)
      const phieus = ci === chunks.length - 1 ? phs : [];
      if (!phieus.length && !records.length) continue;
      const snap = new Map([...phieus.map((x) => ['p' + x.phieu_id, x.updated_at]), ...records.map((x) => ['r' + x.record_id, x.updated_at])]);
      const j = await api('saveBatch', {
        records: records.map(stripRec),
        phieus: phieus.map((p) => ({ phieu_id: p.phieu_id, status: p.status, total: p.total, done: p.done, started_at: p.started_at, submitted_at: p.submitted_at })),
      });
      const rej = new Map((j.rejected || []).map((x) => [x.id, x.error]));
      const mark = async (store, id, pfx) => {
        const cur = await DB.get(store, id);
        if (!cur) return;
        if (rej.has(id)) {
          if (cur.error !== rej.get(id)) moi++;
          cur.sync = 'error'; cur.error = rej.get(id);
          if (DA_NOP.test(cur.error)) daNop.add(cur.phieu_id); else { bad++; lastErr = cur.error; }
        }
        else if (cur.updated_at === snap.get(pfx + id)) { cur.sync = 'synced'; cur.error = ''; cur.synced_at = nowIso(); sent++; }
        else cur.sync = 'pending';
        await DB.put(store, cur);
      };
      for (const r of records) await mark('records', r.record_id, 'r');
      for (const p of phieus) await mark('phieus', p.phieu_id, 'p');
    }
    let giu = 0;
    for (const pid of daNop) giu += await theoPhieuDaNop(pid);
    if (giu) { bad += giu; lastErr = 'Phiếu đã nộp, nhờ mở lại phiếu hoặc ghi bằng Báo nhanh'; }
    else if (daNop.size && !bad) toast('Phiếu này đã nộp trước đó – máy đã cập nhật theo bản đã nộp', 'ok');
    S.meta.last_sync = nowIso();
    await DB.kvSet('meta', S.meta);
    if (manual && (bad || !daNop.size)) toast(bad ? `Đã gửi ${sent}, bị từ chối ${bad}: ${lastErr}` : `Đã đồng bộ ${sent} mục lên Google Sheets`, bad ? 'err' : 'ok');
    else if (bad && moi) toast(`Có ${bad} mục bị máy chủ từ chối: ${lastErr}`, 'err');
  } catch (e) {
    if (manual || (e.kind !== 'NETWORK' && e.kind !== 'OFFLINE' && e.code !== 'AUTH')) toast('Đồng bộ chưa xong: ' + e.message, 'err');
  } finally {
    S.syncing = false;
    await refreshCounts();
    if (S.view === 'deploy' && TPL.on) { /* đang thử checklist mẫu: không liên quan tới đồng bộ */ }
    else if (S.view === 'deploy' && S.dep.date && $('#ckxTop')) checklistSynced();
    else if (S.view === 'deploy' || S.view === 'account') rerender();
  }
}

async function cleanupLocal() {
  const days = Number(setting('retention_days_device', 14)) || 14;
  const cut = ymd(new Date(Date.now() - days * 864e5));
  let n = 0;
  for (const p of await DB.all('phieus')) {
    if (!p.asg || p.asg.shift_date >= cut || p.sync !== 'synced' || dangMoLai(p.asg)) continue;
    const recs = await DB.byIndex('records', 'phieu', p.phieu_id);
    if (recs.some((x) => x.sync !== 'synced')) continue;
    for (const r of recs) await DB.del('records', r.record_id);
    await DB.del('phieus', p.phieu_id);
    n++;
  }
  const qcut = cut.replace(/-/g, '');
  for (const r of await DB.byIndex('records', 'phieu', 'QUICK')) {
    if (r.sync === 'synced' && r.record_id.slice(3, 11) < qcut) { await DB.del('records', r.record_id); n++; }
  }
  for (const c of await DB.all('cache')) if (c.t < Date.now() - 30 * 864e5) await DB.del('cache', c.key);
  return n;
}
