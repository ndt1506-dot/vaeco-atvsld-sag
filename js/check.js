/* KIỂM TRA: danh sách ca được phân công → hồ sơ ca → chấm Pass/Fail/NIL → phát hiện → nộp kết quả */
'use strict';

const C = { recs: new Map(), fins: new Map(), adhoc: [], homeDate: null, homeTab: 'mine', fPhotos: [], edit: null };
const teamMatch = (rule, team) => listMatch(rule, [team, teamGroup(team)]);
const ownsPart = (h, part) => !!S.user && S.user.vaeco_id === (part === 'ATVSLD' ? h.atvsl_vaeco_id : h.sag_vaeco_id);
const canEditPart = (h, part) => (isMgr() || ownsPart(h, part)) && (h.parts[part] || {}).status !== 'submitted';
const isRoutine = (i) => i.phase !== 'Phát sinh';
const isAdhocId = (id) => String(id).startsWith('PS-');

function itemsFor(h, part) {
  return S.master.checklist.filter((i) => isActive(i) && i.part === part && teamMatch(i.target_team, h.team) && listMatch(i.target_zone, [h.zone_code]))
    .sort((a, b) => (Number(a.sort) || 0) - (Number(b.sort) || 0));
}
function partsOf(h) { return ['SAG', 'ATVSLD'].filter((p) => itemsFor(h, p).length || (p === 'ATVSLD')); }
const findItem = (id) => S.master.checklist.find((i) => String(i.item_id) === String(id));

function hosoFromAsg(a) {
  return {
    hoso_id: a.asg_id, shift_date: a.shift_date, shift_code: a.shift_code, team: a.team, sub_group: a.sub_group || '',
    zone_code: a.zone_code, aircraft: a.aircraft || '', atvsl_vaeco_id: a.atvsl_vaeco_id || '', sag_vaeco_id: a.sag_vaeco_id || '',
    mode: a.mode || '', parts: { ATVSLD: { status: 'draft', total: 0, done: 0 }, SAG: { status: 'draft', total: 0, done: 0 } },
    pass: 0, fail: 0, nil: 0, created_at: nowIso(), updated_at: nowIso(), sync: 'new', local_by: '',
  };
}

/* ================= DANH SÁCH CA ================= */
RENDER.check = async function () {
  if (S.hoso) return renderHoso();
  const el = $('#view-check');
  const me = S.user.vaeco_id;
  const d = C.homeDate || ymd();
  if (navigator.onLine && apiUrl() && S.token && !S.master.assignments.some((a) => a.shift_date === d) && !C['asked' + d]) {
    C['asked' + d] = 1;
    api('listAssignments', { date_from: d, date_to: d }).then((j) => {
      S.master.assignments = S.master.assignments.filter((a) => a.shift_date !== d).concat(j.assignments || []);
      DB.kvSet('master', S.master);
      if (S.view === 'check' && !S.hoso) RENDER.check();
    }).catch(() => {});
  }
  const all = S.master.assignments.filter((a) => isActive(a) && a.shift_date === d)
    .sort((a, b) => (a.shift_code + a.team + a.zone_code).localeCompare(b.shift_code + b.team + b.zone_code, 'vi', { numeric: true }));
  const my = all.filter((a) => a.atvsl_vaeco_id === me || a.sag_vaeco_id === me);
  const local = new Map((await DB.all('hosos')).map((h) => [h.hoso_id, h]));
  const drafts = [...local.values()].filter((h) => h.shift_date !== d && (isMgr() || ownsPart(h, 'SAG') || ownsPart(h, 'ATVSLD'))
    && ['SAG', 'ATVSLD'].some((p) => (h.parts[p] || {}).status !== 'submitted' && (h.parts[p] || {}).done > 0));
  const list = C.homeTab === 'all' && isMgr() ? all : my;

  const card = (a) => {
    const h = local.get(a.asg_id || a.hoso_id);
    const roles = [];
    if (a.atvsl_vaeco_id === me) roles.push('ATVSLĐ');
    if (a.sag_vaeco_id === me) roles.push('SAG');
    let st = '<span class="pill gray">Chưa bắt đầu</span>';
    if (h) {
      const ps = ['SAG', 'ATVSLD'].filter((p) => (h.parts[p] || {}).total > 0);
      const done = ps.reduce((s, p) => s + h.parts[p].done, 0), tot = ps.reduce((s, p) => s + h.parts[p].total, 0);
      const sub = ps.length && ps.every((p) => h.parts[p].status === 'submitted');
      st = sub ? '<span class="pill ok">Đã nộp</span>' : `<span class="pill warn">Đang kiểm tra ${done}/${tot}</span>`;
      if (h.fail) st += ` <span class="pill bad">${h.fail} Fail</span>`;
    }
    return `<button type="button" class="asg-card" data-open="${esc(a.asg_id || a.hoso_id)}">
      <div class="ac-top"><span class="team-pill">${esc(a.team)}</span><b class="ac-zone">${esc(a.zone_code)}</b>${a.sub_group ? `<span class="muted small">· ${esc(a.sub_group)}</span>` : ''}</div>
      <div class="ac-meta">${fmtDate(a.shift_date)} · ${esc(shiftLabel(a.shift_code))}${a.aircraft ? ` · Tàu <b>${esc(a.aircraft)}</b>` : ''}</div>
      <div class="ac-people"><span>ATVSLĐ: ${esc(userName(a.atvsl_vaeco_id))}</span><span>SAG: ${esc(userName(a.sag_vaeco_id))}</span></div>
      <div class="ac-foot">${roles.length ? roles.map((r) => `<span class="chip-s">Bạn phụ trách ${r}</span>`).join('') : '<span class="chip-s ghost">Xem / hỗ trợ</span>'}<span class="grow"></span>${st}</div>
    </button>`;
  };

  el.innerHTML = `
    <div class="hero-band">
      <div><div class="hb-kicker">Xin chào, ${esc(S.user.full_name)}</div><h1>Ca kiểm tra</h1>
      <p class="hb-sub">${esc(ROLE_LABEL[S.user.role])}${S.user.team ? ' · ' + esc(S.user.team) : ''}</p></div>
      ${isMgr() ? '<button class="btn gold" data-go="assign" type="button">＋ Phân công ca</button>' : ''}
    </div>
    <div id="pushBanner"></div>
    <div class="date-nav">
      <button class="icon-btn" data-day="-1" type="button" aria-label="Ngày trước">‹</button>
      <input type="date" class="input" id="homeDate" value="${d}">
      <button class="icon-btn" data-day="1" type="button" aria-label="Ngày sau">›</button>
      ${d !== ymd() ? '<button class="btn ghost small" data-today="1" type="button">Hôm nay</button>' : ''}
      <span class="grow"></span>
      <button class="btn ghost small" id="homeReload" type="button">Tải lại phân công</button>
    </div>
    ${isMgr() ? `<div class="seg mini"><button type="button" data-tab="mine" class="${C.homeTab !== 'all' ? 'on' : ''}">Của tôi (${my.length})</button><button type="button" data-tab="all" class="${C.homeTab === 'all' ? 'on' : ''}">Tất cả ca (${all.length})</button></div>` : ''}
    <div class="asg-list">${list.map(card).join('') || `<div class="empty">
      <p><b>Chưa có phân công ${C.homeTab === 'all' ? '' : 'cho bạn '}ngày ${fmtDate(d)}.</b></p>
      <p class="muted">Ca trưởng/Tổ trưởng (U2) phân công người phụ trách ATVSLĐ và SAG trước khi chấm checklist. ${navigator.onLine ? '' : 'Bạn đang offline: danh sách phân công lấy từ lần tải gần nhất.'}</p></div>`}</div>
    ${drafts.length ? `<h3 class="sec-title">Hồ sơ đang làm dở</h3><div class="asg-list">${drafts.map(card).join('')}</div>` : ''}
  `;
  $('#homeDate').addEventListener('change', (e) => { C.homeDate = e.target.value || ymd(); RENDER.check(); });
  $$('[data-day]', el).forEach((b) => b.addEventListener('click', () => { C.homeDate = addDays(d, Number(b.dataset.day)); RENDER.check(); }));
  $$('[data-today]', el).forEach((b) => b.addEventListener('click', () => { C.homeDate = ymd(); RENDER.check(); }));
  $$('[data-tab]', el).forEach((b) => b.addEventListener('click', () => { C.homeTab = b.dataset.tab; RENDER.check(); }));
  $$('[data-go]', el).forEach((b) => b.addEventListener('click', () => go(b.dataset.go)));
  $('#homeReload').addEventListener('click', () => { C['asked' + d] = 0; pullMaster(true); });
  renderPushBanner();
  $$('[data-open]', el).forEach((b) => b.addEventListener('click', () => {
    const id = b.dataset.open;
    const a = S.master.assignments.find((x) => x.asg_id === id);
    openHoso(id, a);
  }));
};

async function openHoso(id, asg) {
  // có mạng: lấy trạng thái mới nhất từ máy chủ (kết quả do máy khác chấm)
  if (navigator.onLine && S.token && apiUrl()) {
    const date = (asg && asg.shift_date) || ((await DB.get('hosos', id)) || {}).shift_date;
    if (date) {
      try {
        const d = await Promise.race([api('hosoDetail', { hoso_id: id, shift_date: date }), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 8000))]);
        if (d && d.hoso) await importHoso(d);
      } catch (e) { /* offline hoặc chậm: dùng dữ liệu trên máy */ }
    }
  }
  let h = await DB.get('hosos', id);
  if (!h) {
    if (!asg) { toast('Không tìm thấy phân công của hồ sơ này', 'err'); return; }
    h = hosoFromAsg(asg);
  } else if (asg) {
    // cập nhật người phụ trách theo phân công mới nhất
    h.atvsl_vaeco_id = asg.atvsl_vaeco_id || ''; h.sag_vaeco_id = asg.sag_vaeco_id || ''; h.aircraft = asg.aircraft || h.aircraft;
  }
  S.hoso = h;
  await loadHosoData();
  const ps = partsOf(h);
  S.part = ps.find((p) => ownsPart(h, p)) || ps[0];
  S.phase = PHASES[0];
  await DB.kvSet('open_hoso', id);
  go('check');
}
async function loadHosoData() {
  C.recs = new Map(); C.fins = new Map(); C.adhoc = [];
  const recs = await DB.byIndex('records', 'hoso', S.hoso.hoso_id);
  recs.forEach((r) => (isAdhocId(r.item_id) ? C.adhoc.push(r) : C.recs.set(r.item_id, r)));
  (await DB.byIndex('findings', 'hoso', S.hoso.hoso_id)).forEach((f) => C.fins.set(f.finding_id, f));
  C.adhoc.sort((a, b) => (a.created_at < b.created_at ? -1 : 1));
}
async function closeHoso() { S.hoso = null; await DB.kvSet('open_hoso', null); RENDER.check(); }

/* ---------- ghi dữ liệu ---------- */
function recount(h) {
  ['SAG', 'ATVSLD'].forEach((p) => {
    const its = itemsFor(h, p).filter(isRoutine);
    h.parts[p] = h.parts[p] || { status: 'draft' };
    h.parts[p].total = its.length;
    h.parts[p].done = its.filter((i) => (C.recs.get(String(i.item_id)) || {}).status).length;
  });
  const all = [...C.recs.values(), ...C.adhoc];
  h.pass = all.filter((r) => r.status === 'Pass').length;
  h.fail = all.filter((r) => r.status === 'Fail').length;
  h.nil = all.filter((r) => r.status === 'NIL').length;
}
async function touchHoso() {
  const h = S.hoso;
  recount(h);
  h.updated_at = nowIso(); h.sync = 'pending'; h.local_by = S.user.vaeco_id;
  await DB.put('hosos', h);
}
function newRecord(item, part) {
  const h = S.hoso;
  return {
    record_id: uuid(), hoso_id: h.hoso_id, shift_date: h.shift_date, shift_code: h.shift_code, team: h.team, zone_code: h.zone_code,
    aircraft: h.aircraft, part, phase: item.phase, item_id: String(item.item_id), item_group: item.group || '', item_content: item.content || '',
    status: '', no_plan: false, finding_id: '', inspector_vaeco_id: S.user.vaeco_id, inspector_name: S.user.full_name, created_at: nowIso(),
  };
}
async function saveRecord(r) {
  r.updated_at = nowIso(); r.sync = 'pending'; r.error = ''; r.local_by = S.user.vaeco_id;
  r.inspector_vaeco_id = S.user.vaeco_id; r.inspector_name = S.user.full_name;
  await DB.put('records', r);
  if (isAdhocId(r.item_id)) { const i = C.adhoc.findIndex((x) => x.record_id === r.record_id); if (i >= 0) C.adhoc[i] = r; else C.adhoc.push(r); } else C.recs.set(r.item_id, r);
}
async function saveFinding(f) {
  f.updated_at = nowIso(); f.sync = 'pending'; f.error = ''; f.local_by = S.user.vaeco_id;
  await DB.put('findings', f);
  C.fins.set(f.finding_id, f);
}
async function afterChange() { await touchHoso(); await refreshCounts(); renderHoso(); scheduleSync(); }

async function setStatus(itemId, st) {
  const h = S.hoso;
  const item = findItem(itemId);
  if (!item || !canEditPart(h, item.part)) return;
  let r = C.recs.get(String(itemId));
  if (r && r.status === st) return;
  if (r && r.finding_id) {
    const f = C.fins.get(r.finding_id);
    if (f && (f.sync === 'synced' || f.synced_at)) { toast('Mục này đã có phát hiện gửi lên hệ thống. Hãy cập nhật phát hiện sang "Đã đóng" sau khi khắc phục.', 'warn'); return; }
    if (!(await confirmBox(`Đổi sang ${st} sẽ xóa phát hiện và ảnh đã nhập của mục này. Tiếp tục?`, 'Đổi', true))) return;
    await DB.del('findings', r.finding_id); C.fins.delete(r.finding_id); r.finding_id = '';
  }
  if (!r) r = newRecord(item, item.part);
  r.status = st; r.no_plan = false;
  if (navigator.vibrate) navigator.vibrate(10);
  await saveRecord(r);
  await afterChange();
}

/* ================= HỒ SƠ CA ================= */
function renderHoso() {
  const el = $('#view-check');
  const h = S.hoso;
  recount(h);
  const ps = partsOf(h);
  if (!ps.includes(S.part)) S.part = ps[0];
  const part = S.part;
  const items = itemsFor(h, part);
  const pp = h.parts[part];
  const editable = canEditPart(h, part);
  const owner = part === 'ATVSLD' ? h.atvsl_vaeco_id : h.sag_vaeco_id;
  const fins = [...C.fins.values()];
  const open = fins.filter((f) => f.fix_status !== 'CLOSED').length;
  const allSub = ps.every((p) => h.parts[p].total === 0 || h.parts[p].status === 'submitted');
  const loc = S.master.locations.find((l) => l.team === h.team && l.zone_code === h.zone_code) || {};
  const eq = equipAlerts(h);
  const phaseItems = items.filter((i) => i.phase === S.phase);

  const tabs = PHASES.map((p) => {
    const l = items.filter((i) => i.phase === p);
    const dn = l.filter((i) => (C.recs.get(String(i.item_id)) || {}).status).length;
    const extra = p === 'Phát sinh' ? C.adhoc.filter((r) => r.part === part).length : 0;
    return `<button class="ptab ${p === S.phase ? 'active' : ''} ${p !== 'Phát sinh' && l.length && dn === l.length ? 'full' : ''}" data-phase="${esc(p)}" type="button">
      <span>${esc(p)}</span><small>${p === 'Phát sinh' ? dn + extra : `${dn}/${l.length}`}</small></button>`;
  }).join('');

  el.innerHTML = `
    <div class="hs-top">
      <button class="link back" id="hsBack" type="button">‹ Danh sách ca</button>
      <div class="hs-meta"><b>${esc(h.team)}</b><span>${fmtDate(h.shift_date)}</span><span>${esc(shiftShort(h.shift_code))}</span>${h.aircraft ? `<span>Tàu ${esc(h.aircraft)}</span>` : ''}</div>
      <div class="hs-title"><h1>Checklist ca trực</h1><span class="pill ${allSub ? 'ok' : 'warn'}">${allSub ? 'Đã nộp' : 'Đang kiểm tra'}</span></div>
    </div>
    ${h.fail ? `<div class="fail-banner"><div><b>${h.fail} mục Fail</b><span>${open} phát hiện đang mở · ${fins.length - open} đã đóng</span></div>
      <button class="btn white small" id="hsShowFail" type="button">Xem các phát hiện</button></div>` : ''}
    <div class="hs-grid">
      <aside class="hs-side">
        <div class="card soft zone-card">
          <div class="zc-row"><span>Zone / khu vực</span><b>${esc(h.zone_code)}${h.sub_group ? ' · ' + esc(h.sub_group) : ''}</b>${loc.zone_label ? `<small>${esc(loc.zone_label)}</small>` : ''}</div>
          <div class="zc-row"><span>Ngày kiểm tra</span><b>${fmtDate(h.shift_date)} · ${esc(shiftLabel(h.shift_code))}</b></div>
          ${h.aircraft ? `<div class="zc-row"><span>Tàu bay / Shop</span><b>${esc(h.aircraft)}</b></div>` : ''}
        </div>
        <div class="seg part-seg">${ps.map((p) => `<button type="button" data-part="${p}" class="${p === part ? 'on' : ''}">${PARTS[p]}</button>`).join('')}</div>
        <div class="card prog-card">
          <div class="pc-h"><b>Tiến độ ${PARTS[part]}</b><b>${pp.done}/${pp.total}</b></div>
          <div class="bar"><i style="width:${pp.total ? Math.round(pp.done * 100 / pp.total) : 0}%"></i></div>
          <div class="pc-owner">${owner ? esc(userName(owner)) + ` <small>(${esc(owner)})</small>` : '<span class="bad">Chưa có người phụ trách</span>'}</div>
          <div class="pc-st">${pp.status === 'submitted' ? `<span class="pill ok">Đã nộp ${fmtTime(pp.submitted_at)}</span>` : (editable ? '<span class="pill info">Bạn có thể chấm phần này</span>' : '<span class="pill gray">Chỉ xem</span>')}</div>
          ${pp.status === 'submitted' && isMgr() ? '<button class="btn ghost small block" id="hsReopen" type="button">Mở lại để sửa (U1/U2)</button>' : ''}
          ${part === 'SAG' && editable && pp.done < pp.total ? '<button class="btn ghost small block" id="hsNoPlan" type="button">Không có kế hoạch công việc trong ngày</button>' : ''}
        </div>
        ${eq.length ? `<div class="equip"><div class="equip-h">Thiết bị YCNN sắp/đã hết hạn kiểm định</div>
          ${eq.map((e) => `<div class="equip-r ${e.days < 0 ? 'over' : ''}"><span><b>${esc(e.name)}</b> <small>${esc(e.equip_id)}</small></span><span class="equip-d">${e.days < 0 ? `Quá hạn ${-e.days} ngày` : e.days === 0 ? 'Hết hạn hôm nay' : `Còn ${e.days} ngày`}</span></div>`).join('')}</div>` : ''}
        <p class="small muted side-note">${esc(setting('time_budget', 'Đầu ca 7 phút · Trong ca 15 phút · Cuối ca 8 phút (≤ 30 phút/ngày)'))}</p>
      </aside>
      <div class="hs-main">
        <div class="ptabs">${tabs}</div>
        ${S.phase === 'Phát sinh' ? '<p class="muted small">Chỉ tick khi có phát sinh hoặc đến kỳ. Mục Phát sinh không tính vào tiến độ.</p>' : ''}
        <div class="items">${phaseItems.map((i) => itemCard(i, C.recs.get(String(i.item_id)), editable)).join('') || (S.phase === 'Phát sinh' ? '' : '<p class="muted pad">Không có mục kiểm tra trong giai đoạn này.</p>')}</div>
        ${S.phase === 'Phát sinh' ? `<div class="adhoc-head"><h3>Phát hiện phát sinh khác</h3>${editable ? '<button class="btn danger-outline small" id="hsAdhoc" type="button">＋ Thêm phát hiện</button>' : ''}</div>
          ${C.adhoc.filter((r) => r.part === part).map((r) => adhocCard(r)).join('') || '<p class="muted small pad">Chưa có.</p>'}` : ''}
        ${editable && S.phase !== 'Phát sinh' && phaseItems.some((i) => !(C.recs.get(String(i.item_id)) || {}).status) ? `<div class="center"><button class="btn ghost small" id="hsBulk" type="button">Tích Pass cho các mục còn trống (${esc(S.phase)})</button></div>` : ''}
        <p class="legend">Pass = Đạt · Fail = Không đạt · NIL = Không áp dụng</p>
        <div class="action-bar">
          <button class="btn outline" id="hsDraft" type="button" ${allSub ? 'disabled' : ''}>Lưu nháp</button>
          <button class="btn primary" id="hsSubmit" type="button" ${allSub ? 'disabled' : ''}>Nộp kết quả ca</button>
        </div>
      </div>
    </div>`;
  bindHoso(el);
  hydrateThumbs(el);
}

function itemCard(i, r, editable) {
  const st = (r && r.status) || '';
  const f = r && r.finding_id ? C.fins.get(r.finding_id) : null;
  const dur = Number(i.duration_min) || 0;
  return `<article class="it ${st ? 's-' + st.toLowerCase() : ''}" data-id="${esc(i.item_id)}">
    <div class="it-h"><h3>${esc(i.group || i.item_id)}</h3>${f ? fixPill(f.fix_status) : ''}</div>
    ${i.trigger ? `<span class="trigger">${esc(i.trigger)}</span>` : ''}
    <p class="it-c">${esc(i.content)}</p>
    <div class="it-meta"><span class="code">${esc(i.item_id)}</span>${i.location_hint ? `<span>📍 ${esc(i.location_hint)}</span>` : ''}${dur ? `<span>⏱ ${dur} phút</span>` : ''}${truthy(i.requires_photo_on_fail) ? '<span>📷 Ảnh khi Fail</span>' : ''}</div>
    ${i.method || i.legal_ref ? `<details class="howdo"><summary>Phương pháp thực hiện</summary>${i.method ? `<p>${esc(i.method)}</p>` : ''}${i.legal_ref ? `<p class="legal">Căn cứ: ${esc(i.legal_ref)}</p>` : ''}</details>` : ''}
    <div class="pfn ${editable ? '' : 'ro'}" role="group" aria-label="Kết quả">
      ${['Pass', 'Fail', 'NIL'].map((s) => `<button type="button" class="b-${s.toLowerCase()} ${st === s ? 'on' : ''}" data-act="${s}" aria-pressed="${st === s}" ${editable ? '' : 'disabled'}>${s}</button>`).join('')}
    </div>
    ${r && r.no_plan && st === 'NIL' ? '<div class="small muted">NIL – không có kế hoạch công việc trong ngày</div>' : ''}
    ${f ? findingBlock(f) : ''}
  </article>`;
}
function adhocCard(r) {
  const f = C.fins.get(r.finding_id);
  return `<article class="it s-fail" data-rid="${esc(r.record_id)}">
    <div class="it-h"><h3>${esc(r.item_content || 'Phát hiện phát sinh')}</h3>${f ? fixPill(f.fix_status) : ''}</div>
    <div class="it-meta"><span>${fmtTime(r.created_at)}</span><span>${esc(r.inspector_name)}</span></div>
    ${f ? findingBlock(f) : ''}
  </article>`;
}
const fixPill = (s) => `<span class="pill ${s === 'CLOSED' ? 'ok' : s === 'IN_PROGRESS' ? 'warn' : 'bad'}">${FIX[s] || FIX.OPEN}</span>`;
const riskPill = (r) => `<span class="risk r${Math.max(0, RISKS.indexOf(r))}">Rủi ro ${esc((r || 'Trung bình').toLowerCase())}</span>`;
function thumbs(f, cls = 'thumb') {
  return (f.photos || []).map((p) => (p.data ? `<img class="${cls}" src="${p.data}" alt="Ảnh ${p.slot}" data-view-fid="${esc(f.finding_id)}" data-slot="${p.slot}">`
    : p.file_id ? `<img class="${cls}" data-fid="${esc(p.file_id)}" alt="Ảnh ${p.slot}" data-view-fid="${esc(f.finding_id)}" data-slot="${p.slot}">` : '')).join('');
}
function findingBlock(f) {
  return `<div class="fblock">
    <div class="fb-h"><b>Thông tin Fail</b>${riskPill(f.risk_level)}${truthy(f.stop_work) ? '<span class="pill bad">Đã yêu cầu ngừng việc</span>' : ''}</div>
    ${f.title ? `<p class="fb-t">${esc(f.title)}</p>` : ''}<p>${esc(f.description)}</p>
    ${(f.photos || []).length ? `<div class="thumbs">${thumbs(f)}</div>` : ''}
    <div class="fb-foot"><span class="small muted">${esc(f.finding_id)}${f.form2101_ref ? ' · Form 2101: ' + esc(f.form2101_ref) : f.part === 'ATVSLD' ? ' · <span class="warn-text">Chưa nhập Form 2101</span>' : ''}</span>
      <button class="btn white small" data-fedit="${esc(f.finding_id)}" type="button">Xem chi tiết phát hiện</button></div>
  </div>`;
}

function bindHoso(el) {
  const h = S.hoso;
  $('#hsBack').addEventListener('click', closeHoso);
  $$('[data-part]', el).forEach((b) => b.addEventListener('click', () => { S.part = b.dataset.part; S.phase = PHASES[0]; renderHoso(); }));
  $$('[data-phase]', el).forEach((b) => b.addEventListener('click', () => { S.phase = b.dataset.phase; renderHoso(); }));
  $$('.it[data-id] [data-act]', el).forEach((b) => b.addEventListener('click', () => {
    const id = b.closest('.it').dataset.id;
    if (b.dataset.act === 'Fail') openFindingForm({ itemId: id }); else setStatus(id, b.dataset.act);
  }));
  $$('[data-fedit]', el).forEach((b) => b.addEventListener('click', () => openFindingForm({ findingId: b.dataset.fedit })));
  $$('[data-view-fid]', el).forEach((img) => img.addEventListener('click', () => {
    const f = C.fins.get(img.dataset.viewFid);
    const p = f && (f.photos || []).find((x) => String(x.slot) === img.dataset.slot);
    if (p) openViewer(p);
  }));
  const fb = $('#hsShowFail');
  if (fb) fb.addEventListener('click', () => showHosoFindings());
  const ad = $('#hsAdhoc');
  if (ad) ad.addEventListener('click', () => openFindingForm({ adhoc: true }));
  const bk = $('#hsBulk');
  if (bk) bk.addEventListener('click', async () => {
    const list = itemsFor(h, S.part).filter((i) => i.phase === S.phase && !(C.recs.get(String(i.item_id)) || {}).status);
    if (!(await confirmBox(`Tích Pass cho ${list.length} mục còn trống của "${S.phase}"?`, 'Tích Pass'))) return;
    for (const i of list) { const r = newRecord(i, i.part); r.status = 'Pass'; await saveRecord(r); }
    await afterChange();
  });
  const np = $('#hsNoPlan');
  if (np) np.addEventListener('click', async () => {
    const list = itemsFor(h, 'SAG').filter((i) => isRoutine(i) && !(C.recs.get(String(i.item_id)) || {}).status);
    if (!(await confirmBox(`Xác nhận không có kế hoạch công việc trong ngày? ${list.length} mục SAG còn trống sẽ ghi NIL.`, 'Xác nhận'))) return;
    for (const i of list) { const r = newRecord(i, 'SAG'); r.status = 'NIL'; r.no_plan = true; await saveRecord(r); }
    await afterChange();
  });
  const ro = $('#hsReopen');
  if (ro) ro.addEventListener('click', async () => {
    try { await api('reopenPart', { hoso_id: h.hoso_id, part: S.part }); } catch (e) { toast('Cần có mạng để mở lại: ' + e.message, 'err'); return; }
    h.parts[S.part].status = 'draft'; h.parts[S.part].submitted_at = '';
    await afterChange(); toast('Đã mở lại phần ' + PARTS[S.part], 'ok');
  });
  $('#hsDraft').addEventListener('click', async () => { await touchHoso(); await refreshCounts(); toast('Đã lưu nháp trên máy' + (navigator.onLine ? ', đang gửi…' : ' (sẽ gửi khi có mạng)'), 'ok'); syncNow(false); });
  $('#hsSubmit').addEventListener('click', submitHoso);
}

function equipAlerts(h) {
  const now = new Date(ymd() + 'T00:00:00');
  return (S.master.equipment || []).filter((e) => isActive(e) && e.inspection_due && (!e.team || e.team === h.team || String(e.team).toUpperCase() === 'ALL')
    && listMatch(e.zone_code, [h.zone_code]))
    .map((e) => ({ ...e, days: Math.round((new Date(String(e.inspection_due).slice(0, 10) + 'T00:00:00') - now) / 864e5) }))
    .filter((e) => e.days <= 30).sort((a, b) => a.days - b.days);
}

async function submitHoso() {
  const h = S.hoso;
  recount(h);
  const mineParts = partsOf(h).filter((p) => canEditPart(h, p) && h.parts[p].total > 0);
  if (!mineParts.length) { toast('Không có phần nào bạn được nộp (đã nộp hoặc không được phân công)', 'warn'); return; }
  const missing = mineParts.filter((p) => h.parts[p].done < h.parts[p].total);
  if (missing.length) {
    const p = missing[0];
    toast(`Còn ${h.parts[p].total - h.parts[p].done} mục ${PARTS[p]} chưa chấm. Chấm đủ Pass/Fail/NIL rồi nộp, hoặc bấm Lưu nháp.`, 'warn');
    S.part = p;
    const first = itemsFor(h, p).find((i) => isRoutine(i) && !(C.recs.get(String(i.item_id)) || {}).status);
    if (first) S.phase = first.phase;
    renderHoso();
    return;
  }
  const noOwner = partsOf(h).filter((p) => h.parts[p].total > 0 && !(p === 'ATVSLD' ? h.atvsl_vaeco_id : h.sag_vaeco_id));
  const msg = `Nộp kết quả ${mineParts.map((p) => PARTS[p]).join(' và ')} của ca ${fmtDate(h.shift_date)} · ${h.zone_code}? Sau khi nộp, phần này không sửa được (trừ khi U1/U2 mở lại).`
    + (noOwner.length ? ` Lưu ý: phần ${noOwner.map((p) => PARTS[p]).join(', ')} chưa có người phụ trách.` : '');
  if (!(await confirmBox(msg, 'Nộp kết quả'))) return;
  mineParts.forEach((p) => { h.parts[p].status = 'submitted'; h.parts[p].submitted_at = nowIso(); });
  await afterChange();
  toast('Đã nộp. ' + (navigator.onLine ? 'Đang gửi lên hệ thống…' : 'Sẽ tự gửi khi có mạng.'), 'ok');
  syncNow(false);
}

function showHosoFindings() {
  const fins = [...C.fins.values()].sort((a, b) => (a.reported_at < b.reported_at ? -1 : 1));
  openSheet({
    title: `Phát hiện của ca (${fins.length})`, meta: `${S.hoso.zone_code} · ${fmtDate(S.hoso.shift_date)}`,
    body: fins.map((f) => `<button type="button" class="f-row" data-f="${esc(f.finding_id)}">
      <div class="fr-h"><b>${esc(f.title || f.item_content)}</b>${fixPill(f.fix_status)}</div>
      <div class="small muted">${esc(PARTS[f.part] || f.part)} · ${esc(f.item_id)} · ${esc(f.risk_level)}</div><p>${esc(f.description)}</p></button>`).join(''),
  });
  $$('#sheetBody [data-f]').forEach((b) => b.addEventListener('click', () => openFindingForm({ findingId: b.dataset.f })));
}

/* ================= FORM PHÁT HIỆN ================= */
function openFindingForm({ itemId, findingId, adhoc }) {
  const h = S.hoso;
  let f = findingId ? C.fins.get(findingId) : null;
  let rec = null, item = null;
  if (f) {
    rec = isAdhocId(f.item_id) ? C.adhoc.find((r) => r.record_id === f.record_id) : C.recs.get(String(f.item_id));
    item = findItem(f.item_id) || { item_id: f.item_id, part: f.part, phase: 'Phát sinh', content: f.item_content, group: f.item_content };
  } else if (itemId) {
    item = findItem(itemId);
    rec = C.recs.get(String(itemId));
    if (rec && rec.finding_id) f = C.fins.get(rec.finding_id);
  } else if (adhoc) {
    item = { item_id: 'PS-' + Date.now().toString(36).toUpperCase(), part: S.part, phase: 'Phát sinh', content: '', group: '', requires_photo_on_fail: false };
  }
  const part = item.part;
  const editable = canEditPart(h, part) || (f && isMgr());
  const statusEditable = editable || (f && (isMgr() || f.reported_by === S.user.vaeco_id));
  const maxPhotos = Number(setting('photos_per_finding', 2)) || 2;
  C.edit = { f, rec, item, adhoc: !!adhoc || isAdhocId(item.item_id) };
  C.fPhotos = (f && f.photos ? f.photos : []).map((p) => ({ ...p }));
  const reqPhoto = truthy(item.requires_photo_on_fail);
  const v = f || { risk_level: 'Trung bình', fix_status: 'OPEN', location: item.location_hint || '' };
  const dis = editable ? '' : 'disabled';
  openSheet({
    title: f ? 'Chi tiết phát hiện' : 'Ghi nhận phát hiện (Fail)',
    meta: `${PARTS[part]} · ${item.item_id} · ${h.zone_code} · ${fmtDate(h.shift_date)}`,
    wide: true,
    body: `
      ${C.edit.adhoc ? '' : `<p class="f-item"><b>${esc(item.group || '')}</b><br>${esc(item.content)}</p>`}
      ${f ? `<p class="small muted">Mã ${esc(f.finding_id)} · báo cáo bởi ${esc(f.reported_name || f.reported_by)} lúc ${fmtTime(f.reported_at)}${f.sync === 'synced' ? ' · đã gửi' : ' · chưa gửi'}</p>` : ''}
      <label class="field"><span>${C.edit.adhoc ? 'Nội dung / vị trí phát sinh' : 'Tiêu đề lỗi'} ${C.edit.adhoc ? '<b class="req">*</b>' : ''}</span>
        <input id="fTitle" class="input" ${dis} value="${esc(v.title || '')}" placeholder="${C.edit.adhoc ? 'VD: Dầu tràn gần chân thang càng trái' : 'VD: Thang dock chưa cài chốt hãm bánh xe'}"></label>
      <label class="field"><span>Mô tả chi tiết <b class="req">*</b></span>
        <textarea id="fDesc" class="input" rows="3" ${dis} placeholder="Mô tả lỗi, vị trí, nguyên nhân…">${esc(v.description || '')}</textarea></label>
      <label class="field"><span>Vị trí / thiết bị cụ thể</span><input id="fLoc" class="input" ${dis} value="${esc(v.location || '')}"></label>
      <div class="field"><span>Mức rủi ro</span><div class="seg risk" id="fRisk">${RISKS.map((r, i) => `<button type="button" class="r${i} ${v.risk_level === r ? 'on' : ''}" data-v="${r}" ${dis}>${r}</button>`).join('')}</div></div>
      <div class="field"><span>Ảnh hiện trường (tối đa ${maxPhotos}, tự nén ≤ ${photoMaxKB()} KB) ${reqPhoto ? '<b class="req">* bắt buộc</b>' : ''}</span>
        <div class="photo-slots" id="fPhotos"></div></div>
      <div class="grid2">
        <label class="field"><span>Số báo cáo Form 2101 (mã AVSLĐ/OSH)</span><input id="fForm" class="input" ${dis} value="${esc(v.form2101_ref || '')}"></label>
        <label class="field"><span>NLĐ liên quan (VAECO ID)</span><input id="fBy" class="input" ${dis} value="${esc(v.performed_by || '')}" autocapitalize="characters"></label>
      </div>
      <label class="check"><input type="checkbox" id="fStop" ${truthy(v.stop_work) ? 'checked' : ''} ${dis}><span>Đã yêu cầu <b>ngừng công việc</b> do nguy cơ trực tiếp gây tai nạn lao động</span></label>
      <h4 class="sub-h">Khắc phục</h4>
      <label class="field"><span>Biện pháp khắc phục</span><textarea id="fAct" class="input" rows="2" ${statusEditable ? '' : 'disabled'}>${esc(v.corrective_action || '')}</textarea></label>
      <label class="field"><span>Đơn vị / người xử lý</span><input id="fOwner" class="input" ${statusEditable ? '' : 'disabled'} value="${esc(v.fix_owner || '')}"></label>
      <div class="field"><span>Trạng thái xử lý</span><div class="seg fix" id="fFix">${Object.keys(FIX).map((k) => `<button type="button" data-v="${k}" class="${(v.fix_status || 'OPEN') === k ? 'on' : ''}" ${statusEditable ? '' : 'disabled'}>${FIX[k]}</button>`).join('')}</div></div>
      ${!editable && !statusEditable ? '<p class="small muted">Bạn chỉ có quyền xem phát hiện này.</p>' : ''}`,
    foot: `${f && C.edit.adhoc && editable && f.sync !== 'synced' && !f.synced_at ? '<button class="btn ghost danger" id="fDel" type="button">Xóa</button>' : ''}
      <button class="btn ghost" data-close type="button">Đóng</button>
      ${statusEditable ? '<button class="btn danger-solid" id="fSave" type="button">Lưu phát hiện</button>' : ''}`,
  });
  renderPhotoSlots(editable, maxPhotos);
  $$('#fRisk [data-v], #fFix [data-v]').forEach((b) => b.addEventListener('click', () => { $$('[data-v]', b.parentElement).forEach((x) => x.classList.toggle('on', x === b)); }));
  $$('#sheetFoot [data-close]').forEach((b) => b.addEventListener('click', closeSheet));
  const sv = $('#fSave');
  if (sv) sv.addEventListener('click', () => submitFinding(editable));
  const del = $('#fDel');
  if (del) del.addEventListener('click', deleteAdhocFinding);
  if (!f && editable) setTimeout(() => (C.edit.adhoc ? $('#fTitle') : $('#fDesc')).focus(), 250);
}

function renderPhotoSlots(editable, max) {
  const box = $('#fPhotos');
  const slots = [];
  for (let s = 1; s <= max; s++) slots.push(s);
  box.innerHTML = slots.map((s) => {
    const p = C.fPhotos.find((x) => Number(x.slot) === s);
    if (p) {
      const i = parseInfo(p.info);
      return `<div class="pslot has"><img ${p.data ? `src="${p.data}"` : `data-fid="${esc(p.file_id)}"`} data-pv="${s}" alt="Ảnh ${s}">
        <div class="ps-info">${i.orig_w ? `${i.orig_w}×${i.orig_h} → ${i.kb} KB` : 'Ảnh ' + s}${p.file_id && !p.replace ? ' · đã lưu Drive' : ' · chờ gửi'}</div>
        ${editable ? `<button type="button" class="link danger" data-pdel="${s}">Xóa ảnh</button>` : ''}</div>`;
    }
    return editable ? `<div class="pslot"><span class="ps-n">Ảnh ${s}</span>
      <label class="btn outline small"><input type="file" accept="image/*" capture="environment" data-pin="${s}" hidden>📷 Chụp</label>
      <label class="btn ghost small"><input type="file" accept="image/*" data-pin="${s}" hidden>Thư viện</label></div>` : '';
  }).join('') || '<p class="muted small">Không có ảnh.</p>';
  hydrateThumbs(box);
  $$('[data-pin]', box).forEach((inp) => inp.addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    const slot = Number(inp.dataset.pin);
    const card = inp.closest('.pslot');
    card.classList.add('busy');
    try {
      const r = await compressPhoto(file);
      const old = C.fPhotos.find((x) => Number(x.slot) === slot);
      C.fPhotos = C.fPhotos.filter((x) => Number(x.slot) !== slot);
      C.fPhotos.push({ slot, data: r.data, mime: r.mime, info: r.info, file_id: old ? old.file_id : '', replace: !!(old && old.file_id) });
      renderPhotoSlots(editable, max);
      toast(`Ảnh ${r.info.orig_w}×${r.info.orig_h} (${r.info.orig_kb} KB) → ${r.info.w}×${r.info.h} · ${r.info.kb} KB`, 'ok');
    } catch (err) { toast('Không xử lý được ảnh: ' + err.message, 'err'); card.classList.remove('busy'); }
  }));
  $$('[data-pdel]', box).forEach((b) => b.addEventListener('click', () => { C.fPhotos = C.fPhotos.filter((x) => String(x.slot) !== b.dataset.pdel); renderPhotoSlots(editable, max); }));
  $$('[data-pv]', box).forEach((img) => img.addEventListener('click', () => { const p = C.fPhotos.find((x) => String(x.slot) === img.dataset.pv); if (p) openViewer(p); }));
}

async function submitFinding(editable) {
  const { f: old, item, adhoc } = C.edit;
  let rec = C.edit.rec;
  const h = S.hoso;
  const title = $('#fTitle').value.trim();
  const desc = $('#fDesc').value.trim();
  if (editable) {
    if (adhoc && !title) { toast('Nhập nội dung / vị trí phát sinh', 'err'); $('#fTitle').focus(); return; }
    if (!desc) { toast('Nhập mô tả chi tiết', 'err'); $('#fDesc').focus(); return; }
    if (truthy(item.requires_photo_on_fail) && !C.fPhotos.length) { toast('Mục này bắt buộc có ảnh khi Fail', 'err'); return; }
  }
  const segv = (sel) => ($(sel + ' .on') || {}).dataset?.v;
  const f = old ? { ...old } : {
    finding_id: `FD_${h.shift_date.replace(/-/g, '')}_${shortId()}`, hoso_id: h.hoso_id, shift_date: h.shift_date, shift_code: h.shift_code,
    team: h.team, zone_code: h.zone_code, aircraft: h.aircraft, part: item.part, item_id: String(item.item_id), item_content: item.content || '',
    reported_by: S.user.vaeco_id, reported_name: S.user.full_name, reported_at: nowIso(),
  };
  if (editable) {
    Object.assign(f, {
      title, description: desc, location: $('#fLoc').value.trim(), risk_level: segv('#fRisk') || 'Trung bình',
      form2101_ref: $('#fForm').value.trim(), performed_by: $('#fBy').value.trim().toUpperCase(), stop_work: $('#fStop').checked,
      photos: C.fPhotos.map((p) => ({ ...p })),
    });
    if (adhoc) f.item_content = title;
  }
  f.corrective_action = $('#fAct').value.trim();
  f.fix_owner = $('#fOwner').value.trim();
  f.fix_status = segv('#fFix') || 'OPEN';
  if (!rec && editable) {
    rec = newRecord(adhoc ? { ...item, content: title, group: 'Phát sinh' } : item, item.part);
  }
  if (rec && editable) {
    rec.status = 'Fail'; rec.no_plan = false; rec.finding_id = f.finding_id;
    if (adhoc) rec.item_content = title;
    f.record_id = rec.record_id;
    await saveRecord(rec);
  }
  await saveFinding(f);
  closeSheet();
  await afterChange();
  toast('Đã lưu phát hiện trên máy', 'ok');
}

async function deleteAdhocFinding() {
  const { f, rec } = C.edit;
  closeSheet();
  if (!(await confirmBox('Xóa phát hiện phát sinh này khỏi máy?', 'Xóa', true))) return;
  await DB.del('findings', f.finding_id); C.fins.delete(f.finding_id);
  if (rec) { await DB.del('records', rec.record_id); C.adhoc = C.adhoc.filter((x) => x.record_id !== rec.record_id); }
  await afterChange();
}

/** Nạp hồ sơ từ máy chủ (Tra cứu) vào máy để xem/làm tiếp */
async function importHoso(detail) {
  const s = detail.hoso;
  if (!s) return null;
  let h = await DB.get('hosos', s.hoso_id);
  if (!h) {
    h = hosoFromAsg({ asg_id: s.hoso_id, ...s });
    h.sync = 'synced';
  }
  [['ATVSLD', 'atvsl'], ['SAG', 'sag']].forEach(([P, k]) => {
    const srv = s[k + '_status'];
    // chỉ nâng lên "đã nộp"; chỉ hạ xuống nháp (U1/U2 mở lại) khi máy này không còn thay đổi chưa gửi
    if (srv === 'submitted') { h.parts[P].status = 'submitted'; h.parts[P].submitted_at = s[k + '_submitted_at'] || h.parts[P].submitted_at || ''; }
    else if (srv && h.sync !== 'pending' && h.sync !== 'error') { h.parts[P].status = srv; h.parts[P].submitted_at = ''; }
  });
  h.atvsl_vaeco_id = s.atvsl_vaeco_id || h.atvsl_vaeco_id; h.sag_vaeco_id = s.sag_vaeco_id || h.sag_vaeco_id;
  await DB.put('hosos', h);
  for (const r of detail.records || []) {
    const cur = await DB.get('records', r.record_id);
    if (cur && cur.sync !== 'synced') continue;
    const it = findItem(r.item_id);
    await DB.put('records', { ...r, item_content: it ? it.content : r.item_group, no_plan: truthy(r.no_plan), sync: 'synced', synced_at: nowIso(), local_by: r.inspector_vaeco_id });
  }
  for (const f of detail.findings || []) {
    const cur = await DB.get('findings', f.finding_id);
    if (cur && cur.sync !== 'synced') continue;
    const photos = [1, 2].filter((n) => f['photo' + n + '_id']).map((n) => ({ slot: n, file_id: f['photo' + n + '_id'], info: parseInfo(f['photo' + n + '_info']) }));
    await DB.put('findings', { ...f, stop_work: truthy(f.stop_work), photos, sync: 'synced', synced_at: nowIso(), local_by: f.reported_by });
  }
  return h;
}
