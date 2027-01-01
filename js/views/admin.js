/* QUẢN TRỊ (v4.1: P1 chỉnh P1–P4 toàn trung tâm · P2 chỉnh P2–P4 trong đội · P3, P4 không chỉnh gì): Người dùng · Hạng mục */
'use strict';

const AD = { tab: 'users', users: null, q: '', role: '', team: '', line: '', br: 'SAG', month: null, multi: false, sel: new Set() };
const REL_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg>';
/** người này nằm trong phạm vi quản trị của mình? (cấp thấp hơn mình, trong đội mình quản lý) */
const inMyScope = (u) => isP1() || myTeams().includes(u.team) || myTeams().includes(u.home_team);

RENDER.admin = function () {
  const tabs = isAdmin() ? [['users', 'Người dùng'], ['items', 'Hạng mục']] : [];
  if (!tabs.length) { $('#view-admin').innerHTML = '<div class="empty"><b>Không có quyền quản trị</b><p class="muted small">Chỉ P1 và P2 chỉnh được người dùng.</p></div>'; return; }
  if (!tabs.some((t) => t[0] === AD.tab)) AD.tab = 'users';
  $('#view-admin').innerHTML = `
    <div class="page-head"><div><h1>Quản trị</h1><p class="muted small">${isP1() ? 'P1 – quản trị toàn trung tâm' : S.user.role + ' – quản trị ' + esc(myTeams().map(teamName).join(', ')) + ' (P2, P3, P4)'}</p></div></div>
    <div class="seg big ${tabs.length < 2 ? 'hidden' : ''}" role="tablist">${tabs.map(([k, l]) => `<button class="${AD.tab === k ? 'on' : ''}" data-tab="${k}" role="tab" type="button">${l}</button>`).join('')}</div>
    <div id="adBody"></div>`;
  $$('#view-admin [data-tab]').forEach((b) => b.addEventListener('click', () => { AD.tab = b.dataset.tab; RENDER.admin(); }));
  ({ users: adUsers, items: adItems })[AD.tab]();
};

/* ================= NGƯỜI DÙNG ================= */
async function adUsers(reload) {
  const box = $('#adBody');
  if (!AD.users || reload) {
    if (!AD.users) box.innerHTML = '<p class="muted">Đang tải…</p>';
    try {
      await cached('listUsers', {}, (j) => {
        AD.users = (j.users || []).map(fixRole);
        if (AD.tab !== 'users' || !$('#adBody')) return;
        const f = document.activeElement && document.activeElement.id === 'auQ';
        adUsers();
        if (f) { const q = $('#auQ'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }
      }, { slot: 'listUsers', box: '#adBody', fresh: !!reload });
    } catch (e) { if ($('#adBody')) $('#adBody').innerHTML = `<p class="bad">${esc(netMsg(e))}</p>`; }
    return;
  }
  const tempOut = (u) => u.home_team && u.home_team !== u.team;  // đang là quân số tạm thời ở đội khác (đội gốc ≠ đội hiện tại)
  const rosterOk = (u) => !AD.roster || (AD.roster === 'none' ? u.roster === 'none' : AD.roster === 'temp' ? tempOut(u) : AD.roster === 'other' ? u.roster === 'other' : u.roster === 'home' && !tempOut(u));
  const d5 = (AD.team || (!isP1() ? S.user.team : '')) === 'Đội 5';
  if (!d5) AD.line = '';
  const list = AD.users.filter((u) => (!AD.role || u.role === AD.role) && (!AD.team || u.team === AD.team) && (!AD.line || u.line === AD.line) && rosterOk(u)
    && (!AD.q || fold(u.vaeco_id + ' ' + u.full_name + ' ' + (u.to || '')).includes(fold(AD.q))))
    .sort(personCmp((u) => ({ role: u.role, team: u.team, to: u.to, name: u.full_name }), true));
  const cnt = (r) => AD.users.filter((u) => u.role === r && u.active).length;
  box.innerHTML = `
    <div class="card">
      <div class="filters">
        <label class="field grow"><span>Tìm</span><input class="input" id="auQ" type="search" value="${esc(AD.q)}" placeholder="Tên, mã VAE, tổ…"></label>
        <label class="field"><span>Quyền</span><select class="input" id="auRole"><option value="">Tất cả</option>${ROLES.map((r) => `<option value="${r}" ${AD.role === r ? 'selected' : ''}>${esc(ROLE_SHORT[r])}</option>`).join('')}</select></label>
        <label class="field"><span>Bảng chấm công tháng này</span><select class="input" id="auRoster">${[['', 'Tất cả'], ['home', 'Quân số chính'], ['temp', 'Quân số tạm thời'], ['other', 'Ghi ở đội khác'], ['none', 'Không có (rời đi / ngoài BCC)']].map(([v, l]) => `<option value="${v}" ${AD.roster === v ? 'selected' : ''}>${l}${v === 'none' ? ` (${AD.users.filter((u) => u.roster === 'none' && u.active).length})` : ''}</option>`).join('')}</select></label>
        ${isP1() || myTeams().length > 1 ? `<label class="field"><span>Đội</span><select class="input" id="auTeam"><option value="">Tất cả</option>${(S.master.teams || []).filter((t) => t.code !== 'BGĐ' && (isP1() || myTeams().includes(t.code))).map((t) => `<option value="${esc(t.code)}" ${AD.team === t.code ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>` : ''}
        ${d5 ? `<label class="field"><span>Line</span><select class="input" id="auLine">${[['', 'Tất cả'], ['LUF', 'LUF'], ['VNA', 'VNA']].map(([v, l]) => `<option value="${v}" ${AD.line === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>` : ''}
      </div>
      <div class="row-btns">
        <button class="btn ${AD.multi ? 'gold' : 'outline'}" id="auMulti" type="button" aria-pressed="${AD.multi}">${AD.multi ? '✓ Đang chọn nhiều' : '☑ Chọn nhiều để đổi quyền'}</button>
        <button class="btn primary" id="auAdd" type="button">＋ Thêm người dùng</button>
        <button class="ib ghost reload-ib" id="auSync" type="button" title="Đọc lại bảng chấm công" aria-label="Đọc lại bảng chấm công">${REL_ICON}</button>
      </div>
      <div class="role-counts">${ROLES.map((r) => `<button class="rc ${AD.role === r ? 'on' : ''}" data-rc="${r}" type="button"><span class="role-pill r-${r}">${esc(ROLE_SHORT[r])}</span><b>${cnt(r)}</b></button>`).join('')}<span class="small muted rc-total">${AD.users.length} tài khoản</span></div>
      <p class="small muted">${isP1() ? 'P1 chỉnh được P1, P2, P3, P4 (không tự đổi quyền mình).' : 'P2 chỉnh được P2, P3, P4 trong đội mình (không tự đổi quyền mình).'} P3, P4 không chỉnh được gì. P4_SAG, P1, P2 nhận SAG · P3 (và P1/P2 thuộc P3) nhận cả SAG và ATVSLĐ. Mật khẩu mặc định khi tạo / đặt lại: <b>123456</b>.</p>
    </div>
    ${AD.multi ? bulkBar(list) : ''}
    <div class="u-list ${AD.multi ? 'multi' : ''}">${list.map((u) => `<button class="u-row ${u.active ? '' : 'off'} ${AD.sel.has(u.vaeco_id) ? 'sel' : ''}" data-u="${esc(u.vaeco_id)}" type="button" ${AD.multi && !selectable(u) ? 'disabled' : ''}>
      ${AD.multi ? `<span class="u-check" aria-hidden="true">${AD.sel.has(u.vaeco_id) ? '✓' : ''}</span>` : ''}
      <span class="avatar">${esc(firstName(u.full_name).charAt(0))}</span>
      <span class="u-main"><b>${esc(u.full_name)}${zoneBadge(zoneOf(u, u.team, ''))}</b><small>${esc(u.vaeco_id)} · ${esc(teamName(u.team))}${u.to ? ' · ' + esc(toLabel(teamInfo(u.team).to_rule, u.to)) : ''}${u.line ? ' · Line ' + esc(u.line) : ''}${u.chuc_vu ? ' · ' + esc(u.chuc_vu) : u.job_title ? ' · ' + esc(u.job_title) : ''}</small></span>
      <span class="role-pill r-${esc(u.role)}">${esc(ROLE_SHORT[u.role] || u.role)}</span>
      ${u.roster === 'none' && u.active ? '<span class="pill warn" title="Không có tên trong bảng chấm công tháng này – có thể đã rời đi. Kiểm tra rồi chuyển Ngưng nếu cần.">Không có trong BCC</span>' : ''}
      ${u.roster === 'other' ? `<span class="pill info" title="Bảng chấm công tháng này ghi ở ${esc(teamName(u.roster_team))}">Ở ${esc(teamName(u.roster_team))}</span>` : ''}
      ${tempOut(u) ? `<span class="pill info" title="Quân số tạm thời: đội gốc ${esc(teamName(u.home_team))}${u.home_role ? ' (quyền gốc ' + esc(u.home_role) + ', tự trả khi về)' : ''}">${u.team === (S.user.team) || isP1() ? 'Tạm thời · gốc ' + esc(teamName(u.home_team)) : 'Đang tạm thời ở ' + esc(teamName(u.team))}</span>` : ''}
      ${(u.part_in || []).length ? `<span class="pill gray" title="Có ngày làm ở đội khác trong tháng">Một phần tháng: ${esc(u.part_in.map(teamName).join(', '))}</span>` : ''}
      ${!u.active ? '<span class="pill gray">Ngưng</span>' : u.locked ? '<span class="pill bad">Đang khóa</span>' : ''}</button>`).join('') || '<p class="muted">Không có ai phù hợp.</p>'}</div>`;
  let t;
  $('#auQ').addEventListener('input', (e) => { clearTimeout(t); t = setTimeout(() => { AD.q = e.target.value; adUsers(); const q = $('#auQ'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }, 250); });
  $('#auRole').addEventListener('change', (e) => { AD.role = e.target.value; adUsers(); });
  $('#auRoster').addEventListener('change', (e) => { AD.roster = e.target.value; adUsers(); });
  if ($('#auTeam')) $('#auTeam').addEventListener('change', (e) => { AD.team = e.target.value; adUsers(); });
  if ($('#auLine')) $('#auLine').addEventListener('change', (e) => { AD.line = e.target.value; adUsers(); });
  $$('#adBody [data-rc]').forEach((b) => b.addEventListener('click', () => { AD.role = AD.role === b.dataset.rc ? '' : b.dataset.rc; adUsers(); }));
  $('#auAdd').addEventListener('click', () => addPicker());
  $('#auSync').addEventListener('click', syncFromRoster);
  $('#auMulti').addEventListener('click', () => { AD.multi = !AD.multi; AD.sel.clear(); adUsers(); });
  $$('#adBody [data-u]').forEach((b) => b.addEventListener('click', () => {
    const id = b.dataset.u;
    if (!AD.multi) { userForm(AD.users.find((u) => u.vaeco_id === id)); return; }
    if (AD.sel.has(id)) AD.sel.delete(id); else AD.sel.add(id);
    b.classList.toggle('sel', AD.sel.has(id));
    b.querySelector('.u-check').textContent = AD.sel.has(id) ? '✓' : '';
    updateBulk();
  }));
  if (AD.multi) bindBulk(list);
}

/* ---------- chọn nhiều người → đổi quyền một lần ---------- */
/** P1: mọi người · P2: P2, P3, P4 trong đội mình quản lý; không tự đổi mình */
function selectable(u) {
  if (u.vaeco_id === S.user.vaeco_id) return false;
  if (isP1()) return true;
  return inMyScope(u) && canSetRole(S.user.role, u.role);
}
const bulkRoles = () => (isP1() ? ROLES : rolesBelow(S.user.role));
function bulkBar(list) {
  const n = list.filter(selectable).length;
  return `<div class="bulk-bar card" id="bulkBar">
    <div class="bb-l"><b id="bbCnt">${AD.sel.size}</b> người đã chọn
      <button class="link" id="bbAll" type="button">Chọn tất cả ${n} người đang lọc</button>
      <button class="link danger" id="bbNone" type="button">Bỏ chọn</button></div>
    <div class="bb-r"><span class="small muted">Đổi quyền thành</span>
      ${bulkRoles().map((r) => `<button class="btn small role-btn r-${r}" data-bulk="${r}" type="button" ${AD.sel.size ? '' : 'disabled'}>${esc(ROLE_SHORT[r])}</button>`).join('')}</div>
    <p class="small muted bb-note">Bấm vào từng người để chọn. Người được đổi quyền sẽ phải đăng nhập lại để nhận quyền mới.${isP1() ? '' : ' Chỉ đổi được P2, P3, P4 trong đội mình.'}</p>
  </div>`;
}
function updateBulk() {
  const c = $('#bbCnt'); if (c) c.textContent = AD.sel.size;
  $$('[data-bulk]').forEach((b) => { b.disabled = !AD.sel.size; });
}
function bindBulk(list) {
  $('#bbAll').addEventListener('click', () => { list.filter(selectable).forEach((u) => AD.sel.add(u.vaeco_id)); adUsers(); });
  $('#bbNone').addEventListener('click', () => { AD.sel.clear(); adUsers(); });
  $$('[data-bulk]').forEach((b) => b.addEventListener('click', () => bulkSetRole(b.dataset.bulk)));
}
async function bulkSetRole(role) {
  const ids = [...AD.sel];
  if (!ids.length) return;
  const names = ids.slice(0, 6).map((id) => (AD.users.find((u) => u.vaeco_id === id) || {}).full_name || id).join(', ') + (ids.length > 6 ? ` và ${ids.length - 6} người khác` : '');
  if (!(await confirmBox(`Đổi quyền ${ids.length} người thành ${role}: ${names}?`, `Đổi thành ${role}`, role === 'P1'))) return;
  try {
    const j = await api('setRoles', { ids, role });
    const skip = j.skipped || [];
    toast(`Đã đổi ${j.changed.length} người thành ${role}${skip.length ? ` · ${skip.length} người không đổi` : ''}`, skip.length ? 'warn' : 'ok');
    if (skip.length) {
      openSheet({ title: 'Không đổi được', meta: `${skip.length} người`,
        body: `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Mã</th><th>Họ tên</th><th>Lý do</th></tr></thead><tbody>${skip.map((x) => `<tr><td>${esc(x.id)}</td><td>${esc((AD.users.find((u) => u.vaeco_id === x.id) || {}).full_name || '')}</td><td>${esc(x.error)}</td></tr>`).join('')}</tbody></table></div>`,
        foot: '<button class="btn primary" data-ok type="button">Đóng</button>' });
      $('#sheetFoot [data-ok]').addEventListener('click', closeSheet);
    }
    AD.sel.clear();
    await adUsers(true);
    pullMaster(false);
  } catch (e) { toast(e.message, 'err'); }
}

/* ---------- thêm nhiều người: tick từ bảng chấm công hoặc dán danh sách ---------- */
const ADD = { src: 'roster', rows: [], sel: new Set(), team: '', role: 'P4_SAG', paste: '', cand: null };
const ADD_ST = { new: ['Chưa có tài khoản', 'info'], off: ['Đang ngưng – dùng lại', 'warn'], has: ['Đã có tài khoản', 'gray'], bad: ['Mã không hợp lệ', 'bad'] };
function accountOf(id) { return (AD.users || []).find((u) => u.vaeco_id === id); }
function statusOf(id) { if (!/^VAE\d{3,}$/.test(id)) return 'bad'; const u = accountOf(id); return !u ? 'new' : u.active ? 'has' : 'off'; }
const addable = (r) => r.status === 'new' || r.status === 'off';

/** Đọc danh sách dán từ Excel / Zalo: mỗi dòng 1 người. Chấp nhận "1234 Nguyễn Văn A", "VAE01234 – Nguyễn Văn A", "Nguyễn Văn A 1234", cột Excel (mã · tên · tổ · SĐT). */
function parsePaste(text) {
  const out = [], seen = new Set();
  const idRe = /^(?:VAE)?\s*0*\d{3,6}$/i;
  String(text || '').split(/\r?\n/).forEach((line) => {
    const l = line.trim().replace(/^(?:\d{1,3}[.)]|[-•*])\s+/, '');
    if (!l) return;
    let id = '', name = '', to = '', phone = '';
    const cols = l.split(/\t|;|\|/).map((c) => c.trim()).filter(Boolean);
    if (cols.length > 1) {
      const rest = [];
      cols.forEach((c) => { if (!id && idRe.test(c.replace(/\s+/g, ''))) id = c; else if (!phone && /^\+?\d[\d .]{8,13}$/.test(c)) phone = c.replace(/[ .]/g, ''); else rest.push(c); });
      const ni = rest.findIndex((c) => /\p{L}{2,}/u.test(c) && c.length > 3);
      if (ni >= 0) { name = rest[ni]; to = (rest.slice(ni + 1).find((c) => c.length <= 8) || ''); }
    } else {
      let m = l.match(/^((?:VAE)?\s*\d{3,6})(?!\d)\s*[-–—:,.)]?\s*(\p{L}.*)$/iu);
      if (m) { id = m[1]; name = m[2]; } else if ((m = l.match(/^(\p{L}.*?)\s*[-–—:,(]?\s*((?:VAE)?\s*\d{3,6})\)?$/iu))) { name = m[1]; id = m[2]; } else if (idRe.test(l.replace(/\s+/g, ''))) id = l;
    }
    if (!id) return;
    id = vaeId(id);
    if (seen.has(id)) return;
    seen.add(id);
    out.push({ id, name: name.replace(/^[\d.)\s-]+(?=\p{L})/u, '').trim(), to, phone, team: '', status: statusOf(id) });
  });
  return out;
}

async function addPicker() {
  ADD.sel.clear(); ADD.rows = []; ADD.cand = null;
  ADD.team = isP1() ? (AD.team || S.user.team) : S.user.team;
  ADD.role = 'P4_SAG';
  openSheet({ title: 'Thêm người dùng', meta: 'Tick chọn nhiều người rồi bấm Thêm. Mật khẩu ban đầu 123456.', wide: true, body: '<div id="apBody"></div>',
    foot: `<button class="btn ghost" id="apOne" type="button">Nhập 1 người</button><button class="btn ghost" data-ap="0" type="button">Đóng</button>
      <button class="btn primary" id="apGo" type="button" disabled>Thêm</button>` });
  $('#sheetFoot [data-ap]').addEventListener('click', closeSheet);
  $('#apOne').addEventListener('click', () => userForm(null));
  $('#apGo').addEventListener('click', doAddUsers);
  drawPicker();
  if (ADD.src === 'roster') loadCandidates();
}
async function loadCandidates() {
  try {
    const j = await api('userCandidates', {});
    ADD.cand = j;
    if (ADD.src === 'roster') { ADD.rows = j.people.map((p) => Object.assign({ from_roster: true }, p)); drawPicker(); }
  } catch (e) { const l = $('#apList'); if (l) l.innerHTML = `<p class="bad">${esc(netMsg(e))}</p>`; }
}
function drawPicker() {
  const box = $('#apBody');
  if (!box) return;
  const roles = (isP1() ? ROLES : rolesBelow(S.user.role)).slice().reverse();
  const can = ADD.rows.filter(addable);
  box.innerHTML = `
    <div class="seg" role="tablist">
      <button class="${ADD.src === 'roster' ? 'on' : ''}" data-src="roster" type="button">Từ bảng chấm công</button>
      <button class="${ADD.src === 'paste' ? 'on' : ''}" data-src="paste" type="button">Dán danh sách</button></div>
    ${ADD.src === 'paste' ? `<label class="field"><span>Mỗi dòng một người – mã nhân viên và họ tên (dán được từ Excel / Zalo)</span>
        <textarea class="input ap-paste" id="apText" rows="5" placeholder="1234 Nguyễn Văn A&#10;VAE05678	Trần Thị B	128&#10;Lê Văn C - 9012">${esc(ADD.paste)}</textarea></label>
      <div class="row-btns"><button class="btn outline" id="apParse" type="button">Đọc danh sách</button></div>` : ''}
    <div class="ap-opts">
      ${ADD.src === 'paste' ? `<label class="field"><span>Đội / phòng</span>${isP1() || myTeams().length > 1 ? `<select class="input" id="apTeam">${(S.master.teams || []).filter((t) => t.code !== 'BGĐ' && (isP1() || myTeams().includes(t.code))).map((t) => `<option value="${esc(t.code)}" ${ADD.team === t.code ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select>` : `<div class="input ro-input">${esc(teamName(S.user.team))}</div>`}</label>` : ''}
      <label class="field"><span>Quyền</span><select class="input" id="apRole" ${roles.length < 2 ? 'disabled' : ''}>${roles.map((r) => `<option value="${r}" ${ADD.role === r ? 'selected' : ''}>${esc(ROLE_LABEL[r])}</option>`).join('')}</select></label>
    </div>
    ${ADD.rows.length ? `<div class="ap-bar"><span><b id="apCnt">${ADD.sel.size}</b> / ${can.length} người được chọn</span>
      <button class="link" id="apAll" type="button">Chọn tất cả</button><button class="link danger" id="apNone" type="button">Bỏ chọn</button></div>` : ''}
    <div class="u-list multi ap-list" id="apList">${ADD.src === 'roster' && !ADD.cand ? '<p class="muted">Đang đọc bảng chấm công…</p>'
      : ADD.rows.length ? ADD.rows.map((r, i) => `<label class="u-row ap-row ${addable(r) ? '' : 'dis'} ${ADD.sel.has(r.id) ? 'sel' : ''}">
          <input type="checkbox" class="ap-cb" data-i="${i}" ${ADD.sel.has(r.id) ? 'checked' : ''} ${addable(r) ? '' : 'disabled'}>
          <span class="u-check" aria-hidden="true">${ADD.sel.has(r.id) ? '✓' : ''}</span>
          <span class="u-main"><b>${esc(r.name || '(chưa có tên)')}</b><small>${esc(r.id)}${r.team ? ' · ' + esc(teamName(r.team)) : ''}${r.to ? ' · ' + esc(toLabel(teamInfo(r.team).to_rule, r.to)) : ''}</small></span>
          <span class="pill ${ADD_ST[r.status][1]}">${ADD_ST[r.status][0]}</span></label>`).join('')
      : ADD.src === 'roster' ? `<div class="empty"><b>Không còn ai để thêm</b><p class="muted small">Mọi người trong bảng chấm công tháng này${isP1() ? '' : ' của đội'} đã có tài khoản. Người ngoài bảng chấm công: chọn "Dán danh sách".</p></div>`
      : '<p class="muted small">Dán danh sách rồi bấm "Đọc danh sách" – mỗi người hiện thành một dòng để tick.</p>'}</div>`;
  $$('#apBody [data-src]').forEach((b) => b.addEventListener('click', () => {
    if (ADD.src === b.dataset.src) return;
    ADD.src = b.dataset.src; ADD.sel.clear();
    ADD.rows = ADD.src === 'roster' ? (ADD.cand ? ADD.cand.people.map((p) => Object.assign({ from_roster: true }, p)) : []) : parsePaste(ADD.paste);
    drawPicker();
    if (ADD.src === 'roster' && !ADD.cand) loadCandidates();
  }));
  const tx = $('#apText');
  if (tx) tx.addEventListener('input', () => { ADD.paste = tx.value; });
  const ps = $('#apParse');
  if (ps) ps.addEventListener('click', () => {
    ADD.rows = parsePaste(ADD.paste); ADD.sel.clear();
    ADD.rows.filter((r) => addable(r) && (r.name || r.status === 'off')).forEach((r) => ADD.sel.add(r.id));
    drawPicker();
    if (!ADD.rows.length) toast('Không đọc được dòng nào – mỗi dòng cần mã nhân viên và họ tên', 'warn');
  });
  const tm = $('#apTeam');
  if (tm) tm.addEventListener('change', () => { ADD.team = tm.value; });
  $('#apRole').addEventListener('change', (e) => { ADD.role = e.target.value; });
  $$('#apBody .ap-cb').forEach((c) => c.addEventListener('change', () => {
    const r = ADD.rows[Number(c.dataset.i)];
    if (c.checked) ADD.sel.add(r.id); else ADD.sel.delete(r.id);
    const row = c.closest('.ap-row');
    row.classList.toggle('sel', c.checked);
    row.querySelector('.u-check').textContent = c.checked ? '✓' : '';
    updateAddBtn();
  }));
  const all = $('#apAll'), none = $('#apNone');
  if (all) all.addEventListener('click', () => { can.forEach((r) => ADD.sel.add(r.id)); drawPicker(); });
  if (none) none.addEventListener('click', () => { ADD.sel.clear(); drawPicker(); });
  updateAddBtn();
}
function updateAddBtn() {
  const n = ADD.sel.size;
  const c = $('#apCnt'); if (c) c.textContent = n;
  const b = $('#apGo'); if (b) { b.disabled = !n; b.textContent = n ? `Thêm ${n} người` : 'Thêm'; }
}
async function doAddUsers() {
  const pick = ADD.rows.filter((r) => ADD.sel.has(r.id));
  const noName = pick.filter((r) => r.status === 'new' && !r.name);
  if (noName.length) { toast(`${noName.length} người chưa có họ tên (${noName[0].id}) – sửa danh sách rồi đọc lại`, 'warn'); return; }
  const b = $('#apGo');
  b.disabled = true; b.textContent = 'Đang thêm…';
  try {
    const j = await api('addUsers', { role: ADD.role, users: pick.map((r) => ({ vaeco_id: r.id, full_name: r.name, team: r.team || ADD.team, to: r.to, phone: r.phone, from_roster: !!r.from_roster })) });
    const skip = j.skipped || [];
    const msg = `Đã thêm ${j.added.length} người${j.reactivated.length ? ` · dùng lại ${j.reactivated.length} tài khoản` : ''}${skip.length ? ` · ${skip.length} người không thêm` : ''} – mật khẩu ${j.default_password || '123456'}`;
    toast(msg, skip.length ? 'warn' : 'ok');
    AD.users = null; ADD.cand = null;
    if (skip.length) {
      openSheet({ title: 'Không thêm được', meta: `${skip.length} người`,
        body: `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Mã</th><th>Họ tên</th><th>Lý do</th></tr></thead><tbody>${skip.map((x) => `<tr><td>${esc(x.id)}</td><td>${esc((ADD.rows.find((r) => r.id === x.id) || {}).name || '')}</td><td>${esc(x.error)}</td></tr>`).join('')}</tbody></table></div>`,
        foot: '<button class="btn primary" data-ok type="button">Đóng</button>' });
      $('#sheetFoot [data-ok]').addEventListener('click', closeSheet);
    } else closeSheet();
    adUsers(true);
    pullMaster(false);
  } catch (e) { toast(e.message, 'err'); updateAddBtn(); }
}

function roleChoices(u) {
  const me = S.user;
  const below = me.role === 'P1' ? ROLES : rolesBelow(me.role);
  if (!u) return below;
  if (u.vaeco_id === me.vaeco_id) return [u.role];
  if (me.role === 'P1') return ROLES;
  if (canSetRole(me.role, u.role) && inMyScope(u)) return below;
  return [u.role];
}
function userForm(u) {
  const isNew = !u;
  const me = S.user;
  // BGĐ: máy chủ không cho sửa (canEditUser_) nên app cũng khóa form
  const canEdit = isAdmin() && (isNew || (u.team !== 'BGĐ' && (me.role === 'P1' || (u.vaeco_id !== me.vaeco_id && inMyScope(u) && canSetRole(me.role, u.role)))));
  const self = u && u.vaeco_id === me.vaeco_id;
  const v = u || { vaeco_id: '', full_name: '', team: isP1() ? (AD.team || me.team) : me.team, to: '', job_title: '', phone: '', note: '', role: 'P4_SAG', line: '', chuc_vu: '', active: true };
  const roles = roleChoices(u);
  const dis = canEdit ? '' : 'disabled';
  // v4.19.0: zone đặt tay của từng người (máy chủ 4.18.0); PVBD, PKT không có ô này, SCCT chọn tổ
  const zoneOk = verGte(S.master.version, '4.18.0') && zoneCho(v.team).length > 0;
  openSheet({
    title: isNew ? 'Thêm người dùng' : v.full_name, meta: isNew ? 'Mật khẩu ban đầu 123456' : `${v.vaeco_id}${v.last_login ? ' · đăng nhập ' + fmtTime(v.last_login) : ''}`, wide: true,
    body: `<div class="grid2">
      <label class="field"><span>VAECO ID</span><input class="input" id="ufId" value="${esc(v.vaeco_id)}" ${isNew ? '' : 'disabled'} autocapitalize="characters" placeholder="VAE01234"></label>
      <label class="field"><span>Họ và tên</span><input class="input" id="ufName" value="${esc(v.full_name)}" ${dis}></label>
      <label class="field"><span>Đội / phòng</span>${isP1() || myTeams().length > 1 ? `<select class="input" id="ufTeam" ${dis}>${(S.master.teams || []).filter((t) => t.code !== 'BGĐ' && (isP1() || myTeams().includes(t.code))).map((t) => `<option value="${esc(t.code)}" ${v.team === t.code ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select>` : `<div class="input ro-input">${esc(teamName(v.team))}</div>`}</label>
      <label class="field"><span>Tổ</span><select class="input" id="ufToSel" ${dis}></select>
        <input class="input hidden uf-to-other" id="ufTo" value="${esc(v.to || '')}" ${dis} placeholder="Nhập tên tổ"></label>
      <label class="field uf-zone ${zoneOk ? '' : 'hidden'}"><span id="ufZoneL">Zone</span><select class="input" id="ufZone" ${dis}></select></label>
      <label class="field"><span>Chức danh</span><input class="input" id="ufJob" value="${esc(v.job_title || '')}" ${dis}></label>
      <label class="field"><span>Chức vụ</span><input class="input" id="ufCv" value="${esc(v.chuc_vu || '')}" ${dis} placeholder="Đội trưởng, Zone manager, Foreman, PPC…"></label>
      <label class="field uf-line ${v.team === 'Đội 5' ? '' : 'hidden'}"><span>Line (Đội 5)</span><select class="input" id="ufLine" ${dis}>${[['', '— Chưa có —'], ['LUF', 'LUF'], ['VNA', 'VNA']].map(([x, l]) => `<option value="${x}" ${(v.line || '') === x ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="field"><span>Điện thoại</span><input class="input" id="ufPhone" value="${esc(v.phone || '')}" ${dis} inputmode="tel"></label>
      <label class="field"><span>Quyền</span><select class="input" id="ufRole" ${roles.length < 2 || !canEdit ? 'disabled' : ''}>${roles.map((r) => `<option value="${r}" ${v.role === r ? 'selected' : ''}>${esc(ROLE_LABEL[r])}</option>`).join('')}</select>
        ${self ? '<small class="muted">Không tự đổi quyền của mình</small>' : roles.length < 2 && !isNew ? '<small class="muted">Bạn không đổi được quyền tài khoản này</small>' : ''}</label>
      <label class="field"><span>Trạng thái</span><select class="input" id="ufActive" ${!canEdit || self ? 'disabled' : ''}><option value="1" ${v.active ? 'selected' : ''}>Đang dùng</option><option value="0" ${v.active ? '' : 'selected'}>Ngưng</option></select></label>
      </div>
      <label class="field"><span>Ghi chú</span><input class="input" id="ufNote" value="${esc(v.note || '')}" ${dis}></label>
      ${!canEdit ? '<p class="small muted">Chỉ xem – tài khoản ngoài quyền quản trị của bạn.</p>' : ''}`,
    foot: `${!isNew && canEdit && !self ? `<button class="btn ghost" id="ufReset" type="button">Đặt lại mật khẩu</button>${v.locked ? '<button class="btn ghost" id="ufUnlock" type="button">Mở khóa</button>' : ''}` : ''}
      <button class="btn ghost" data-uf="0" type="button">Đóng</button>${canEdit ? '<button class="btn primary" id="ufSave" type="button">Lưu</button>' : ''}`,
  });
  $('#sheetFoot [data-uf]').addEventListener('click', closeSheet);
  // Tổ: danh sách xổ xuống theo đội; "Khác…" để tự nhập
  const toSel = $('#ufToSel'), toInp = $('#ufTo');
  const fillTo = (team, cur) => {
    const list = toChoices(team, AD.users, cur);
    toSel.innerHTML = '<option value="">— Chưa có tổ —</option>' + list.map((x) => `<option value="${esc(x)}">${esc(toLabel(teamInfo(team).to_rule, x))}</option>`).join('') + '<option value="__other">Khác (tự nhập)…</option>';
    toSel.value = list.includes(cur) ? cur : cur ? '__other' : '';
    toInp.classList.toggle('hidden', toSel.value !== '__other');
  };
  fillTo(v.team, String(v.to || '').trim());
  const zSel = $('#ufZone');
  const fillZone = (team, cur) => {
    const ok = verGte(S.master.version, '4.18.0') && zoneCho(team).length > 0;
    $('.uf-zone').classList.toggle('hidden', !ok);
    $('#ufZoneL').textContent = team === 'SCCT' ? 'Tổ (zone)' : 'Zone';
    const bcc = zoneOf({ to: toInp.value || toSel.value }, team, '');
    zSel.innerHTML = `<option value="">Theo bảng chấm công${bcc.v ? ' (' + esc(bcc.v) + ')' : ''}</option>` + zoneCho(team).map((x) => `<option value="${esc(x)}">${esc(x === 'N/A' ? 'N/A – chưa có zone' : x)}</option>`).join('');
    zSel.value = zoneCho(team).includes(cur) ? cur : '';
  };
  fillZone(v.team, String(v.zone || '').trim());
  toSel.addEventListener('change', () => {
    const other = toSel.value === '__other';
    toInp.classList.toggle('hidden', !other);
    if (other) { toInp.value = ''; toInp.focus(); } else toInp.value = toSel.value;
  });
  const teamSel = $('#ufTeam');
  if (teamSel) teamSel.addEventListener('change', () => { fillTo(teamSel.value, ''); toInp.value = ''; fillZone(teamSel.value, ''); $('.uf-line').classList.toggle('hidden', teamSel.value !== 'Đội 5'); });
  const sv = $('#ufSave');
  if (sv) sv.addEventListener('click', async () => {
    const user = { vaeco_id: $('#ufId').value.trim().toUpperCase(), full_name: $('#ufName').value.trim(), team: $('#ufTeam') ? $('#ufTeam').value : v.team || me.team,
      to: ($('#ufToSel').value === '__other' ? $('#ufTo').value : $('#ufToSel').value).trim(), job_title: $('#ufJob').value.trim(), phone: $('#ufPhone').value.trim(), note: $('#ufNote').value.trim(),
      role: $('#ufRole').value, active: $('#ufActive').value === '1', chuc_vu: $('#ufCv').value.trim(), line: $('#ufLine').value };
    if (!$('.uf-zone').classList.contains('hidden')) user.zone = zSel.value;
    if (u && user.role !== u.role && !(await confirmBox(`Đổi quyền ${u.full_name} từ ${u.role} thành ${user.role}? Người này sẽ phải đăng nhập lại.`, 'Đổi quyền'))) return;
    sv.disabled = true;
    try {
      const j = await api('saveUser', { user, mode: isNew ? 'add' : 'edit' });
      closeSheet();
      toast(isNew ? `Đã tạo ${j.user.vaeco_id} – mật khẩu ${j.temp_password || '123456'}` : 'Đã lưu', 'ok');
      adUsers(true);
      pullMaster(false);
    } catch (e) { sv.disabled = false; toast(e.message, 'err'); }
  });
  const rs = $('#ufReset');
  if (rs) rs.addEventListener('click', async () => {
    try { const j = await api('resetPassword', { vaeco_id: v.vaeco_id }); closeSheet(); toast(`Đã đặt lại mật khẩu ${v.vaeco_id} về ${j.temp_password}`, 'ok'); } catch (e) { toast(e.message, 'err'); }
  });
  const ul = $('#ufUnlock');
  if (ul) ul.addEventListener('click', async () => {
    try { await api('unlockUser', { vaeco_id: v.vaeco_id }); closeSheet(); toast('Đã mở khóa', 'ok'); adUsers(true); } catch (e) { toast(e.message, 'err'); }
  });
}

async function syncFromRoster() {
  openSheet({
    title: 'Đọc lại bảng chấm công', meta: 'Đọc "Bảng chấm công" của đủ 9 đơn vị: Đội 1–6, SCCT, PVBD, PKT (file tháng lẻ / tháng chẵn theo LINKBCC), dựng lại danh sách nhân viên tháng. Không xóa ai.',
    body: `<label class="field"><span>Tháng</span>${dtIn('month', 'srMonth', ymd().slice(0, 7))}</label><div id="srRes"></div>`,
    foot: '<button class="btn ghost" data-sr="0" type="button">Đóng</button><button class="btn primary" id="srGo" type="button">Đọc lại</button>',
  });
  $('#sheetFoot [data-sr]').addEventListener('click', closeSheet);
  $('#srGo').addEventListener('click', async () => {
    const b = $('#srGo'); b.disabled = true; b.textContent = 'Đang đọc…';
    try {
      const j = await api('refreshRoster', { month: $('#srMonth').value });
      $('#srRes').innerHTML = `<p><b>${j.people}</b> nhân viên (mỗi mã VAECO một dòng).</p>
        <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Đội</th><th>File</th><th>B1/B2</th><th>Người</th><th>Trạng thái</th></tr></thead><tbody>
        ${(j.sources || []).map((s) => `<tr><td>${esc(s.team)}</td><td>${esc(s.parity)}</td><td>${esc(s.sheet_month ? s.sheet_month + '/' + s.sheet_year : '—')}</td><td>${s.people || ''}</td><td class="${s.status === 'OK' ? 'ok-text' : 'warn-text'}">${esc(s.status)}</td></tr>`).join('')}</tbody></table></div>${(j.rule_changes || []).length ? `<p class="small ok-text">Đổi cách chia trực theo bảng chấm công: ${esc(j.rule_changes.join(' · '))}</p>` : ''}`;
      toast('Đã đọc lại bảng chấm công', 'ok');
      AD.users = null;
      pullMaster(false);
    } catch (e) { toast(e.message, 'err'); }
    b.disabled = false; b.textContent = 'Đọc lại';
  });
}

/* ================= HẠNG MỤC ================= */
function adItems() {
  const box = $('#adBody');
  const all = (S.master.items || []).map(normItem).filter((i) => i.branch === AD.br);
  const groups = {};
  all.forEach((i) => { (groups[i.team || '*'] = groups[i.team || '*'] || []).push(i); });
  const order = Object.keys(groups).sort((a, b) => (a === '*' ? -1 : b === '*' ? 1 : a.localeCompare(b)));
  box.innerHTML = `
    <div class="card">
      <div class="big-tabs">${['SAG', 'ATVSLD'].map((b) => `<button class="bt ${AD.br === b ? 'on' : ''}" data-br="${b}" type="button"><span aria-hidden="true">${b === 'SAG' ? '✈️' : '🛡️'}</span>${BR[b]}</button>`).join('')}</div>
      <div class="row-btns"><button class="btn primary" id="aiAdd" type="button">＋ Thêm hạng mục ${BR[AD.br]}</button>
        <span class="small muted">${isP1() ? 'Hạng mục "Dùng chung" áp dụng cho mọi đội; có thể thêm hạng mục riêng cho từng đội.' : 'Hạng mục dùng chung do P1 quản lý; bạn thêm được hạng mục riêng cho đội mình.'}</span></div>
    </div>
    ${order.map((tm) => `<h3 class="sec-title">${tm === '*' ? 'Dùng chung' : esc(teamName(tm))}</h3>
      <div class="it-list">${groups[tm].sort((a, b) => (a.section === b.section ? 0 : a.section === 'daily' ? -1 : 1) || a.sort - b.sort).map((i) => `<button class="it-row" data-it="${esc(i.item_id)}" type="button">
        <span class="it-stt">${i.stt || ''}</span><span><b>${esc(i.group)}</b>${i.section === 'extra' ? ' <span class="pill gray">Phát sinh / định kỳ</span>' : ''}${i.photo_required ? ' <span class="pill warn">Bắt buộc ảnh</span>' : ''}
        <small>${esc(plain(i.content).replace(/^([\s\S]{180})[\s\S]+$/, '$1…'))}</small></span></button>`).join('')}</div>`).join('') || '<p class="muted">Chưa có hạng mục.</p>'}`;
  $$('#adBody [data-br]').forEach((b) => b.addEventListener('click', () => { AD.br = b.dataset.br; adItems(); }));
  $('#aiAdd').addEventListener('click', () => itemForm(null));
  $$('#adBody [data-it]').forEach((b) => b.addEventListener('click', () => itemForm(all.find((i) => i.item_id === b.dataset.it))));
}
function itemForm(it) {
  const isNew = !it;
  const v = it || { branch: AD.br, team: isP1() ? '*' : S.user.team, stt: '', group: '', content: '', method: '', duration: '', section: 'daily', photo_required: false };
  const can = isP1() || v.team === S.user.team;
  const dis = can ? '' : 'disabled';
  openSheet({
    title: isNew ? `Thêm hạng mục ${BR[v.branch]}` : `${v.stt ? v.stt + '. ' : ''}${v.group}`, meta: isNew ? '' : v.item_id, wide: true,
    body: `<div class="grid2">
      <label class="field"><span>Áp dụng cho</span>${isP1() ? `<select class="input" id="ifTeam" ${dis}><option value="*" ${v.team === '*' ? 'selected' : ''}>Dùng chung mọi đội</option>${(S.master.teams || []).filter((t) => (v.branch === 'SAG' ? t.sag : t.atvsld)).map((t) => `<option value="${esc(t.code)}" ${v.team === t.code ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select>` : `<div class="input ro-input">${v.team === '*' ? 'Dùng chung' : esc(teamName(v.team))}</div>`}</label>
      <label class="field"><span>Phần</span><select class="input" id="ifSec" ${dis}><option value="daily">Hằng ngày (bắt buộc chấm)</option><option value="extra" ${v.section === 'extra' ? 'selected' : ''}>Phát sinh / định kỳ (không bắt buộc)</option></select></label>
      <label class="field"><span>STT</span><input class="input" id="ifStt" type="number" min="0" value="${esc(v.stt)}" ${dis}></label>
      <label class="field"><span>Nhóm hạng mục</span><input class="input" id="ifGroup" value="${esc(v.group)}" ${dis}></label>
      </div>
      <label class="field"><span>Hạng mục kiểm tra chi tiết</span><textarea class="input" id="ifContent" rows="5" ${dis}>${esc(v.content)}</textarea>
        <small class="muted">Cả mục là một thẻ${v.branch === 'SAG' ? ', chấm hai lượt: sáng và chiều' : ', chấm một lần trong ngày'}. Chữ đặt trong [[ ]] hiện màu đỏ, ví dụ [[Kiểm tra việc chụp ảnh]].</small></label>
      <label class="field"><span>Phương pháp thực hiện</span><textarea class="input" id="ifMethod" rows="2" ${dis}>${esc(v.method || '')}</textarea></label>
      ${v.branch === 'ATVSLD' ? `<label class="field"><span>Thời lượng dự kiến</span><input class="input" id="ifDur" value="${esc(v.duration || '')}" ${dis} placeholder="5 phút"></label>` : ''}
      <label class="check neutral"><input type="checkbox" id="ifPhoto" ${v.photo_required ? 'checked' : ''} ${dis}> Bắt buộc ảnh khi FINDING</label>
      ${!can ? '<p class="small muted">Hạng mục dùng chung – chỉ P1 sửa được.</p>' : ''}`,
    foot: `${!isNew && can ? '<button class="btn ghost danger" id="ifOff" type="button">Ẩn hạng mục</button>' : ''}<button class="btn ghost" data-if="0" type="button">Đóng</button>${can ? '<button class="btn primary" id="ifSave" type="button">Lưu</button>' : ''}`,
  });
  $('#sheetFoot [data-if]').addEventListener('click', closeSheet);
  const send = async (active) => {
    const item = { item_id: isNew ? '' : v.item_id, branch: v.branch, team: isP1() ? $('#ifTeam').value : S.user.team, stt: $('#ifStt').value, group: $('#ifGroup').value.trim(),
      content: $('#ifContent').value.trim(), method: $('#ifMethod').value.trim(), duration: $('#ifDur') ? $('#ifDur').value.trim() : '', section: $('#ifSec').value,
      photo_required: $('#ifPhoto').checked, sort: $('#ifStt').value, active };
    try {
      const j = await api('saveItem', { item });
      S.master.items = j.items;
      await DB.kvSet('master', S.master);
      closeSheet();
      toast(active ? 'Đã lưu hạng mục' : 'Đã ẩn hạng mục', 'ok');
      adItems();
    } catch (e) { toast(e.message, 'err'); }
  };
  const sv = $('#ifSave');
  if (sv) sv.addEventListener('click', () => send(true));
  const off = $('#ifOff');
  if (off) off.addEventListener('click', async () => { if (await confirmBox('Ẩn hạng mục này khỏi checklist? Kết quả cũ vẫn giữ.', 'Ẩn', true)) send(false); });
}
