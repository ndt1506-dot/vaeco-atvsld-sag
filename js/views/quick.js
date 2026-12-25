/* CHỤP NHANH FINDING – ai cũng dùng được:
 *  nút camera nổi → chụp ảnh → chọn loại finding (bắt buộc) → lưu.
 *  Có phiếu hôm nay của nhánh đó (chưa nộp) → ghi FINDING vào checklist; không có → "finding báo nhanh" gửi P2 của đội. */
'use strict';

const QC = { photo: null, busy: false };
const QUICK_PID = 'QUICK';

function renderCamFab() {
  const b = $('#camFab');
  if (b) b.classList.toggle('hidden', !S.user || !S.token);
}

function onCamFab() {
  if (QC.busy || !S.user) return;
  const inp = $('#camInput');
  inp.value = '';
  inp.click(); // mở camera ngay trong thao tác bấm
}

async function onCamPicked(e) {
  const f = e.target.files && e.target.files[0];
  if (!f) return;
  QC.busy = true;
  toast('Đang nén ảnh…');
  try { QC.photo = await compressPhoto(f); } catch (err) { QC.busy = false; toast('Không xử lý được ảnh: ' + err.message, 'err'); return; }
  QC.busy = false;
  $('#toast').classList.remove('show');
  openQuickSheet();
}

/** Phiếu của tôi hôm nay còn điền được (chưa nộp, đúng ngày) */
async function quickPhieus() {
  const t = ymd();
  return (await myPhieus()).filter((p) => p.asg.shift_date === t && p.status !== 'submitted');
}
/** Đội mặc định khi báo nhanh: đội mình; P1 thuộc phòng không có nhánh kiểm tra → đội đầu tiên có nhánh */
function quickDefaultTeam() {
  const own = teamInfo(S.user.team);
  if (own.sag || own.atvsld) return S.user.team;
  const t = (S.master.teams || []).find((x) => x.code === 'Đội 5') || (S.master.teams || []).find((x) => x.sag || x.atvsld);
  return t ? t.code : S.user.team;
}
function quickBranches(team) {
  const t = teamInfo(team);
  const brs = ['SAG', 'ATVSLD'].filter((b) => (b === 'SAG' ? t.sag : t.atvsld));
  return brs.length ? brs : ['SAG', 'ATVSLD'];
}

async function openQuickSheet() {
  const c = QC.photo;
  const ps = await quickPhieus();
  let team = ps[0] ? ps[0].asg.team : quickDefaultTeam();
  let buoi = new Date().getHours() < 12 ? 'S' : 'C';
  const optionsFor = (tm) => quickBranches(tm).map((br) => {
    const ph = ps.find((p) => p.asg.branch === br && p.asg.team === tm);
    const items = itemsOf(br, tm);
    if (!items.length) return '';
    return `<optgroup label="${esc(BR[br])}${ph ? ' · phiếu của bạn hôm nay' : ''}">${items.map((it) =>
      `<option value="${esc(br)}|${esc(it.item_id)}">${it.stt ? it.stt + '. ' : ''}${esc(it.group)}${it.section === 'extra' ? ' (phát sinh)' : ''}</option>`).join('')}</optgroup>`;
  }).join('');
  openSheet({
    title: 'Báo finding', meta: `${DOW[isoDow(ymd())]} ${fmtDate(ymd())} · ${esc(S.user.full_name)} · ảnh ${c.info.kb} KB`, wide: true,
    body: `<div class="qc-photo"><img src="${c.data}" alt="Ảnh finding vừa chụp"></div>
      ${isP1() ? `<label class="field"><span>Đội</span><select class="input" id="qcTeam">${(S.master.teams || []).filter((t) => t.sag || t.atvsld)
        .map((t) => `<option value="${esc(t.code)}" ${t.code === team ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>` : ''}
      <label class="field"><span>Loại finding <b class="req">*</b></span>
        <select class="input" id="qcType"><option value="">— Chọn loại finding —</option>${optionsFor(team)}</select></label>
      <div class="field hidden" id="qcBuoiF"><span>Buổi</span>
        <div class="seg" id="qcBuoi"><button type="button" data-b="S" class="${buoi === 'S' ? 'on' : ''}">Sáng</button><button type="button" data-b="C" class="${buoi === 'C' ? 'on' : ''}">Chiều</button></div></div>
      <label class="field"><span>Mô tả finding</span>
        ${micWrap('<textarea class="input" id="qcNote" rows="3" maxlength="2000" placeholder="Vị trí, hiện trạng, đã xử lý gì…"></textarea>')}</label>
      <p class="small muted" id="qcHint"></p>`,
    foot: '<button class="btn ghost" data-qc="0" type="button">Hủy</button><button class="btn danger-solid" id="qcSave" type="button">Lưu finding</button>',
    onClose: () => { QC.photo = null; },
  });
  const typeSel = $('#qcType');
  const hint = () => {
    const [br] = typeSel.value.split('|');
    const ph = br && ps.find((p) => p.asg.branch === br && p.asg.team === team);
    $('#qcBuoiF').classList.toggle('hidden', br !== 'SAG');
    $('#qcHint').textContent = !br ? 'Ai cũng báo được finding. Chọn loại finding để lưu.'
      : ph ? `Ghi vào checklist ${BR[br]} hôm nay của bạn, đánh dấu FINDING cho mục này.`
        : `Gửi finding báo nhanh tới P2 của ${teamName(team)}; hiện ở Thông tin chung và Thống kê.`;
  };
  hint();
  typeSel.addEventListener('change', () => { typeSel.classList.remove('err'); hint(); });
  const ts = $('#qcTeam');
  if (ts) ts.addEventListener('change', () => { team = ts.value; typeSel.innerHTML = '<option value="">— Chọn loại finding —</option>' + optionsFor(team); hint(); });
  $$('#qcBuoi [data-b]').forEach((b) => b.addEventListener('click', () => { buoi = b.dataset.b; $$('#qcBuoi [data-b]').forEach((x) => x.classList.toggle('on', x === b)); }));
  $('#sheetFoot [data-qc]').addEventListener('click', closeSheet);
  $('#qcSave').addEventListener('click', async () => {
    if (!typeSel.value) { typeSel.classList.add('err'); typeSel.focus(); toast('Chọn loại finding', 'warn'); return; }
    const [br, itemId] = typeSel.value.split('|');
    const note = $('#qcNote').value.trim();
    const ph = ps.find((p) => p.asg.branch === br && p.asg.team === team);
    try {
      if (ph) {
        const it = await quickSave(ph, itemId, br === 'SAG' ? buoi : 'X', QC.photo, note);
        QC.photo = null; sheetOnClose = null; closeSheet();
        toast(`Đã ghi FINDING vào checklist: ${it.group}`, 'ok');
        S.dep.date = ph.asg.shift_date; S.dep.branch = ph.asg.branch; S.dep.auto = false; S.dep.focus = itemId;
        if (S.view === 'deploy') RENDER.deploy(); else go('deploy');
      } else {
        const it = await quickSaveAdhoc(team, br, itemId, br === 'SAG' ? buoi : '', QC.photo, note);
        QC.photo = null; sheetOnClose = null; closeSheet();
        toast(`Đã lưu finding: ${it.group}${navigator.onLine ? ' – đang gửi' : ' – sẽ gửi khi có mạng'}`, 'ok');
        if (S.view === 'deploy' && !S.dep.date) RENDER.deploy();
      }
    } catch (err) { toast(err.message, 'err'); }
  });
}

/** Ghi FINDING + ảnh vào mục của phiếu hôm nay (dùng chung saveRec của checklist) */
async function quickSave(ph, itemId, b, photo, note) {
  if (ph.asg.shift_date !== ymd()) throw new Error(`Checklist chỉ điền được trong ngày ${fmtDate(ph.asg.shift_date)}`);
  const cur = await DB.get('phieus', ph.phieu_id);
  if (!cur || cur.status === 'submitted') throw new Error('Phiếu đã nộp – nhờ P1/P2 mở lại');
  const items = itemsOf(cur.asg.branch, cur.asg.team);
  const it = items.find((i) => i.item_id === itemId);
  if (!it) throw new Error('Không tìm thấy hạng mục');
  const R = {};
  (await DB.byIndex('records', 'phieu', cur.phieu_id)).forEach((r) => { R[r.item_id + '_' + r.buoi] = r; });
  Object.assign(DP, { ph: cur, items, recs: R });
  const old = R[itemId + '_' + b] || {};
  // mỗi lần chụp nhanh = 1 finding mới (ô riêng) trong mục đó
  let list = old.status === 'FINDING' ? recFindings(old) : [];
  if (list.length === 1 && !String(list[0].note || '').trim() && !list[0].photos.length) list = []; // ô finding đang trống → dùng luôn
  if (list.length >= MAX_FINDINGS_PER_ITEM) throw new Error(`${it.group}${b !== 'X' ? ' (' + BUOI[b].toLowerCase() + ')' : ''} đã đủ ${MAX_FINDINGS_PER_ITEM} finding – xóa bớt trong checklist`);
  const n = list.reduce((m, x) => Math.max(m, x.n), 0) + 1;
  const now = nowIso();
  list.push({ n, note: note || '', found_at: now });
  const photos = (old.status === 'FINDING' ? old.photos || [] : []).slice();
  photos.push({ slot: nextPhotoSlot(photos), fn: n, data: photo.data, mime: photo.mime, info: photo.info, replace: true });
  const patch = Object.assign({ status: 'FINDING', photos }, findingsPatch(list));
  await saveRec(it, b, patch);
  return it;
}

/** Finding báo nhanh (không gắn phiếu): lưu trên máy, tự gửi khi có mạng */
async function quickSaveAdhoc(team, br, itemId, buoi, photo, note) {
  const it = itemsOf(br, team).find((i) => i.item_id === itemId);
  if (!it) throw new Error('Không tìm thấy loại finding');
  const slug = fold(team).replace(/^doi\s*/i, 'D').toUpperCase().replace(/[^A-Z0-9]/g, '') || 'NA';
  const rnd = Math.random().toString(36).slice(2, 8).toUpperCase().replace(/[^A-Z0-9]/g, 'X').padEnd(6, 'X');
  const now = nowIso();
  const r = {
    record_id: `FA_${ymd().replace(/-/g, '')}_${slug}_${S.user.vaeco_id}_${rnd}`, kind: 'quick', phieu_id: QUICK_PID, team, branch: br,
    item_id: it.item_id, item_group: it.group, item_content: plain(it.content), buoi, status: 'FINDING', note,
    photos: [{ slot: 1, data: photo.data, mime: photo.mime, info: photo.info }],
    found_at: now, created_at: now, updated_at: now, sync: 'pending', error: '', local_by: S.user.vaeco_id,
  };
  await DB.put('records', r);
  await refreshCounts();
  scheduleSync();
  return it;
}

/** Finding báo nhanh của tôi (7 ngày gần nhất) – hiện ở Việc của tôi */
async function myQuickFindings() {
  const cut = addDays(ymd(), -7).replace(/-/g, '');
  return (await DB.byIndex('records', 'phieu', QUICK_PID))
    .filter((r) => mine(r) && r.record_id.slice(3, 11) >= cut)
    .sort((a, b) => String(b.found_at).localeCompare(String(a.found_at)));
}
function quickListHtml(list) {
  if (!list.length) return '';
  return `<h2 class="sec-title">Finding tôi đã báo nhanh</h2><div class="qf-list">${list.map((r) => {
    const p = (r.photos || [])[0];
    const src = p ? (p.data ? `src="${p.data}"` : `data-fid="${esc(p.file_id)}"`) : '';
    return `<div class="qf-row">${p ? `<img class="thumb" ${src} alt="Ảnh finding">` : ''}
      <div><div><span class="tag ${r.branch === 'SAG' ? 'sag' : 'atv'}">${BR[r.branch]}</span> <b>${esc(r.item_group)}</b></div>
        <div class="small">${esc(r.note || '(chưa mô tả)')}</div>
        <div class="small muted">${fmtTime(r.found_at)} · ${esc(teamName(r.team))} · ${r.sync === 'synced' ? '<span class="ok-text">Đã gửi</span>' : r.sync === 'error' ? `<span class="bad">Lỗi: ${esc(r.error || '')}</span>` : '<span class="warn-text">Chờ gửi</span>'}</div></div></div>`;
  }).join('')}</div>`;
}

/** Chi tiết 1 finding báo nhanh (từ Thông tin chung / Thống kê) */
function openQuickFinding(f) {
  // v4.2.2: P1, P2, P3 của đội đóng / mở lại được (như canManageTeam_ máy chủ)
  const canMgr = isP1() || ((S.user.role === 'P2' || S.user.role === 'P3') && myTeams().includes(f.team));
  const can = canMgr || f.reported_by === S.user.vaeco_id;
  const photos = finPhotos(f);
  openSheet({
    title: `Báo nhanh · ${f.item_group || f.item_id}`,
    meta: `${DOW[isoDow(f.shift_date)]} ${fmtDate(f.shift_date)} · ${teamName(f.team)}${viTriLabel(f) ? ' · ' + viTriLabel(f) : ''}`,
    wide: true,
    body: `<div class="fcard ${f.fix_status === 'CLOSED' ? 'closed' : ''}">
      <div class="fc-h"><span class="tag ${f.branch === 'SAG' ? 'sag' : 'atv'}">${BR[f.branch] || f.branch}</span>
        ${f.buoi && f.buoi !== 'X' ? `<span class="pill gray">${f.buoi === 'S' ? 'Sáng' : 'Chiều'}</span>` : ''}
        <span class="pill ${f.fix_status === 'CLOSED' ? 'ok' : 'bad'}">${f.fix_status === 'CLOSED' ? 'Đã khắc phục' : 'Đang mở'}</span></div>
      <p>${esc(f.note || '(không mô tả)')}</p>
      <p class="small muted">Người báo: ${esc(f.reported_name || f.reported_by)} (${esc(f.reported_by)}) · ${fmtTime(f.reported_at)}</p>
      ${photos.length ? `<div class="thumbs big">${photos.map((p) => `<img class="thumb" data-fid="${esc(p.file_id)}" data-ph='${esc(JSON.stringify(p))}' alt="Ảnh finding">`).join('')}</div>` : ''}
      ${f.fix_note ? `<p class="small"><b>Khắc phục:</b> ${esc(f.fix_note)}${f.closed_at ? ` · ${fmtTime(f.closed_at)}` : ''}</p>` : ''}
      ${can ? `<div class="row-btns">${f.fix_status === 'CLOSED' ? '<button class="btn ghost small" data-fx="OPEN" type="button">Mở lại finding</button>'
        : micWrap('<textarea class="input fx-note" rows="2" maxlength="1000" placeholder="Nội dung khắc phục (không bắt buộc)"></textarea>') + '<button class="btn primary small" data-fx="CLOSED" type="button">Đã khắc phục</button>'}</div>` : ''}
    </div>`,
    foot: '<button class="btn ghost" data-qf="0" type="button">Đóng</button>',
  });
  hydrateThumbs($('#sheetBody'));
  $$('#sheetBody img[data-ph]').forEach((img) => img.addEventListener('click', () => openViewer(JSON.parse(img.dataset.ph))));
  $('#sheetFoot [data-qf]').addEventListener('click', closeSheet);
  $$('#sheetBody [data-fx]').forEach((b) => b.addEventListener('click', async () => {
    const ni = b.parentElement.querySelector('.fx-note');
    b.disabled = true;
    try {
      const j = await api('updateFinding', { finding_id: f.finding_id, fix_status: b.dataset.fx, fix_note: ni ? ni.value.trim() : undefined });
      toast(b.dataset.fx === 'CLOSED' ? 'Đã đóng finding' : 'Đã mở lại finding', 'ok');
      openQuickFinding(Object.assign({}, f, j.finding));
      refreshAfterChange();
    } catch (e) { b.disabled = false; toast(e.message, 'err'); }
  }));
}
function quickCard(f) {
  const showTeam = false;
  return `<button class="pcard st-finding qcard" data-fq="${esc(f.finding_id)}" type="button">
    <div class="pc-top"><span class="tag ${f.branch === 'SAG' ? 'sag' : 'atv'}">${BR[f.branch] || f.branch}</span><span class="pill bad">Báo nhanh</span>
      ${showTeam ? `<span class="small muted">${esc(teamName(f.team))}</span>` : ''}<span class="pc-time">${fmtHM(f.reported_at)}</span></div>
    <div class="pc-name">${esc(f.reported_name || f.reported_by)}</div>
    <div class="pc-state">${esc(f.item_group || '')}${f.fix_status === 'CLOSED' ? ' · đã khắc phục' : ''}</div></button>`;
}

(function bindCam() {
  const fab = $('#camFab'), inp = $('#camInput');
  if (!fab || !inp) return;
  fab.addEventListener('click', onCamFab);
  inp.addEventListener('change', onCamPicked);
})();
