/* PHÂN CÔNG (U1/U2) và QUẢN TRỊ: người dùng (U1), dữ liệu (U1/U2), nhật ký (U1) */
'use strict';

const M = { date: null, list: null, users: null, uq: '', uRole: '', uTeam: '', uFlag: '', adminTab: null, dataTab: 'CHECKLIST', dq: '' };
const MODES = {
  single: 'Có ATVSV · Một người kiêm nhiệm ATVSLĐ và SAG',
  split: 'Hai người phụ trách riêng (ATVSLĐ / SAG)',
  pvbd: 'Khuyết ATVSV · PVBD phụ trách ATVSLĐ, KTV phụ trách SAG',
};

/* ================= PHÂN CÔNG ================= */
RENDER.assign = async function (soft) {
  const el = $('#view-assign');
  const d = M.date || ymd();
  if (!soft || !M.list) {
    M.list = S.master.assignments.filter((a) => a.shift_date === d);
    if (navigator.onLine && S.token) {
      api('listAssignments', { date_from: d, date_to: d }).then((j) => {
        S.master.assignments = S.master.assignments.filter((a) => a.shift_date !== d).concat(j.assignments || []);
        DB.kvSet('master', S.master);
        M.list = j.assignments || [];
        if (S.view === 'assign') RENDER.assign(true);
      }).catch((e) => toast(e.message, 'err'));
    }
  }
  const rows = (M.list || []).filter(isActive).sort((a, b) => (a.shift_code + a.team + a.zone_code).localeCompare(b.shift_code + b.team + b.zone_code, 'vi', { numeric: true }));
  el.innerHTML = `
    <div class="page-head row"><div><h1>Phân công đầu ca</h1><p class="muted">Chọn người phụ trách ATVSLĐ và SAG cho từng Zone trước khi chấm checklist.</p></div>
      <button class="btn primary" id="asNew" type="button">＋ Phân công mới</button></div>
    <div class="date-nav">
      <button class="icon-btn" data-day="-1" type="button" aria-label="Ngày trước">‹</button>
      <input type="date" class="input" id="asDate" value="${d}">
      <button class="icon-btn" data-day="1" type="button" aria-label="Ngày sau">›</button>
      <span class="grow"></span>
      <button class="btn ghost small" id="asCopy" type="button">Sao chép từ ngày trước</button>
    </div>
    <div class="asg-list">${rows.map((a) => `<div class="asg-card static">
      <div class="ac-top"><span class="team-pill">${esc(a.team)}</span><b class="ac-zone">${esc(a.zone_code)}</b>${a.sub_group ? `<span class="muted small">· ${esc(a.sub_group)}</span>` : ''}<span class="grow"></span><span class="pill gray">${esc(shiftShort(a.shift_code))}</span></div>
      <div class="ac-meta">${a.aircraft ? `Tàu <b>${esc(a.aircraft)}</b> · ` : ''}${esc(MODES[a.mode] || (a.atvsl_vaeco_id === a.sag_vaeco_id ? MODES.single : MODES.split))}</div>
      <div class="ac-people"><span>ATVSLĐ: <b>${esc(userName(a.atvsl_vaeco_id))}</b> <small>${esc(a.atvsl_vaeco_id || '')}</small></span><span>SAG: <b>${esc(userName(a.sag_vaeco_id))}</b> <small>${esc(a.sag_vaeco_id || '')}</small></span></div>
      <div class="ac-foot"><span class="small muted">${esc(a.backup_level || '')}${a.note ? ' · ' + esc(a.note) : ''}</span><span class="grow"></span>
        <button class="btn ghost small" data-edit="${esc(a.asg_id)}" type="button">Sửa</button>
        <button class="btn ghost small" data-openh="${esc(a.asg_id)}" type="button">Mở checklist</button></div>
    </div>`).join('') || `<div class="empty"><p><b>Chưa có phân công ngày ${fmtDate(d)}.</b></p><p class="muted">${navigator.onLine ? 'Bấm “Phân công mới” hoặc sao chép từ ngày trước.' : 'Cần có mạng để phân công.'}</p></div>`}</div>`;
  $('#asDate').addEventListener('change', (e) => { M.date = e.target.value || ymd(); RENDER.assign(); });
  $$('[data-day]', el).forEach((b) => b.addEventListener('click', () => { M.date = addDays(d, Number(b.dataset.day)); RENDER.assign(); }));
  $('#asNew').addEventListener('click', () => assignForm(null));
  $$('[data-edit]', el).forEach((b) => b.addEventListener('click', () => assignForm(rows.find((a) => a.asg_id === b.dataset.edit))));
  $$('[data-openh]', el).forEach((b) => b.addEventListener('click', () => openHoso(b.dataset.openh, rows.find((a) => a.asg_id === b.dataset.openh))));
  $('#asCopy').addEventListener('click', async () => {
    const from = addDays(d, -1);
    if (!(await confirmBox(`Sao chép toàn bộ phân công ngày ${fmtDate(from)} sang ${fmtDate(d)}? Ca đã có sẽ được giữ nguyên.`, 'Sao chép'))) return;
    try { const j = await api('copyAssignments', { from_date: from, to_date: d }); toast(`Đã sao chép ${j.copied} phân công`, 'ok'); RENDER.assign(); } catch (e) { toast(e.message, 'err'); }
  });
};

function assignForm(a) {
  const d = M.date || ymd();
  const v = a || { shift_date: d, shift_code: (S.master.shifts.find(isActive) || {}).code || 'C1', mode: 'single', backup_level: backupLevels()[0] };
  const mode = v.mode || (v.atvsl_vaeco_id && v.atvsl_vaeco_id === v.sag_vaeco_id ? 'single' : 'split');
  const teamOpts = teams().filter((t) => zonesOf(t).length);
  const team = v.team || (teamOpts.includes(S.user.team) ? S.user.team : teamOpts[0]);
  openSheet({
    title: a ? 'Sửa phân công' : 'Phân công mới', meta: a ? a.asg_id : '', wide: true,
    body: `
      <div class="grid2">
        <label class="field"><span>Đội</span><select id="afTeam" class="input">${teamOpts.map((t) => `<option ${t === team ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>
        <label class="field"><span>Zone / khu vực</span><select id="afZone" class="input"></select></label>
        <label class="field"><span>Ngày kiểm tra</span><input id="afDate" type="date" class="input" value="${esc(v.shift_date)}"></label>
        <label class="field"><span>Ca / mã ca</span><select id="afShift" class="input">${S.master.shifts.filter(isActive).map((s) => `<option value="${esc(s.code)}" ${s.code === v.shift_code ? 'selected' : ''}>${esc(s.label)} (${esc(s.code)})</option>`).join('')}</select></label>
      </div>
      <label class="field"><span>Tàu bay / Shop</span><input id="afAc" class="input" value="${esc(v.aircraft || '')}" placeholder="VD: VN-A861 (để trống nếu kiểm tra khu vực chung)" autocapitalize="characters"></label>
      <div class="card soft">
        <label class="field"><span>ATVSV trong ca</span><select id="afMode" class="input">${Object.keys(MODES).map((k) => `<option value="${k}" ${k === mode ? 'selected' : ''}>${esc(MODES[k])}</option>`).join('')}</select></label>
        <div id="afPeople"></div>
        <label class="field"><span>Cấp dự phòng phân công</span><select id="afLevel" class="input">${backupLevels().map((l) => `<option ${l === v.backup_level ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
        <label class="field"><span>Ghi chú</span><input id="afNote" class="input" value="${esc(v.note || '')}"></label>
      </div>`,
    foot: `${a ? '<button class="btn ghost danger" id="afDel" type="button">Hủy phân công</button>' : ''}<button class="btn ghost" data-close type="button">Đóng</button><button class="btn primary" id="afSave" type="button">Lưu phân công</button>`,
  });
  const fillZones = () => {
    const zs = zonesOf($('#afTeam').value);
    $('#afZone').innerHTML = zs.map((z) => `<option value="${esc(z.zone_code)}" data-sub="${esc(z.sub_group || '')}" ${z.zone_code === v.zone_code ? 'selected' : ''}>${esc(zoneLabel(z))}</option>`).join('');
  };
  const people = () => {
    const m = $('#afMode').value;
    const cur = { atvsl: ($('#afAtvsl') || {}).value ?? v.atvsl_vaeco_id, sag: ($('#afSag') || {}).value ?? v.sag_vaeco_id };
    $('#afPeople').innerHTML = m === 'single'
      ? `<div class="field"><span>ATVSV phụ trách ATVSLĐ và SAG</span>${personPicker('afAtvsl', cur.atvsl || cur.sag, 'Tên hoặc VAECO ID', $('#afTeam').value)}</div>`
      : `<div class="field"><span>${m === 'pvbd' ? 'Nhân sự PVBD phụ trách ATVSLĐ' : 'Người phụ trách ATVSLĐ'}</span>${personPicker('afAtvsl', cur.atvsl, 'Tên hoặc VAECO ID', m === 'pvbd' ? 'PVBD' : $('#afTeam').value)}</div>
         <div class="field"><span>${m === 'pvbd' ? 'Kỹ thuật viên phụ trách SAG theo Zone' : 'Người phụ trách SAG'}</span>${personPicker('afSag', cur.sag, 'Tên hoặc VAECO ID', $('#afTeam').value)}</div>`;
    bindPickers($('#afPeople'));
    if (m === 'pvbd') { const lv = backupLevels().find((x) => /PVBD/i.test(x)); if (lv && !a) $('#afLevel').value = lv; }
  };
  fillZones(); people();
  $('#afTeam').addEventListener('change', () => { fillZones(); people(); });
  $('#afMode').addEventListener('change', people);
  $$('#sheetFoot [data-close]').forEach((b) => b.addEventListener('click', closeSheet));
  const save = async (active) => {
    const m = $('#afMode').value;
    const atvsl = $('#afAtvsl').value;
    const sag = m === 'single' ? atvsl : ($('#afSag') || {}).value;
    if (active !== false && (!atvsl || !sag)) { toast('Chọn đủ người phụ trách ATVSLĐ và SAG', 'err'); return; }
    const zo = $('#afZone').selectedOptions[0];
    const asg = {
      asg_id: a ? a.asg_id : undefined, team: $('#afTeam').value, zone_code: $('#afZone').value, sub_group: zo ? zo.dataset.sub : '',
      shift_date: $('#afDate').value, shift_code: $('#afShift').value, aircraft: $('#afAc').value.trim().toUpperCase(), mode: m,
      atvsl_vaeco_id: atvsl, sag_vaeco_id: sag, backup_level: $('#afLevel').value, note: $('#afNote').value.trim(), duration_min: 30, active: active !== false,
    };
    if (a && (a.shift_date !== asg.shift_date || a.zone_code !== asg.zone_code || a.team !== asg.team || a.shift_code !== asg.shift_code || (a.aircraft || '') !== asg.aircraft)) {
      // đổi khóa hồ sơ → tạo phân công mới, hủy phân công cũ
      delete asg.asg_id;
      try { await api('saveAssignment', { assignment: { ...a, active: false } }); } catch (e) { toast(e.message, 'err'); return; }
    }
    try {
      const j = await api('saveAssignment', { assignment: asg });
      S.master.assignments = S.master.assignments.filter((x) => x.asg_id !== j.assignment.asg_id && (!a || x.asg_id !== a.asg_id)).concat(isActive(j.assignment) ? [j.assignment] : []);
      await DB.kvSet('master', S.master);
      closeSheet();
      M.date = asg.shift_date;
      toast(active === false ? 'Đã hủy phân công' : 'Đã lưu phân công', 'ok');
      RENDER.assign();
    } catch (e) { toast(e.kind === 'OFFLINE' || e.kind === 'NETWORK' ? 'Cần có mạng để lưu phân công' : e.message, 'err'); }
  };
  $('#afSave').addEventListener('click', () => save(true));
  const del = $('#afDel');
  if (del) del.addEventListener('click', () => save(false));
}

/* ================= QUẢN TRỊ ================= */
RENDER.admin = function () {
  const el = $('#view-admin');
  const tabs = isU1() ? [['users', 'Người dùng'], ['data', 'Dữ liệu'], ['audit', 'Nhật ký']] : [['data', 'Dữ liệu']];
  if (!M.adminTab || !tabs.some((t) => t[0] === M.adminTab)) M.adminTab = tabs[0][0];
  el.innerHTML = `<div class="page-head"><h1>Quản trị</h1><p class="muted">${isU1() ? 'U1: quản lý người dùng, mật khẩu U2/U3 và dữ liệu.' : 'U2: sửa dữ liệu danh mục. Mọi thay đổi được ghi nhật ký.'}</p></div>
    ${tabs.length > 1 ? `<div class="seg mini">${tabs.map(([k, l]) => `<button type="button" data-at="${k}" class="${M.adminTab === k ? 'on' : ''}">${l}</button>`).join('')}</div>` : ''}
    <div id="adminBody"></div>`;
  $$('[data-at]', el).forEach((b) => b.addEventListener('click', () => { M.adminTab = b.dataset.at; RENDER.admin(); }));
  if (!navigator.onLine) { $('#adminBody').innerHTML = '<div class="empty"><p>Cần có mạng để quản trị.</p></div>'; return; }
  if (M.adminTab === 'users') renderUsers();
  if (M.adminTab === 'data') renderData();
  if (M.adminTab === 'audit') renderAudit();
};

/* ---------- Người dùng (U1) ---------- */
async function renderUsers(reload) {
  const box = $('#adminBody');
  if (!M.users || reload) {
    box.innerHTML = '<p class="muted pad">Đang tải danh sách…</p>';
    try { M.users = (await api('listUsers')).users; } catch (e) { box.innerHTML = `<p class="bad pad">${esc(e.message)}</p>`; return; }
  }
  const q = fold(M.uq);
  const list = M.users.filter((u) => (!q || fold(u.vaeco_id + ' ' + u.full_name + ' ' + u.team).includes(q))
    && (!M.uRole || u.role === M.uRole) && (!M.uTeam || u.team === M.uTeam)
    && (!M.uFlag || (M.uFlag === 'temp' && u.must_change) || (M.uFlag === 'locked' && u.locked) || (M.uFlag === 'off' && !u.active)));
  const cnt = (f) => M.users.filter(f).length;
  box.innerHTML = `
    <div class="stats">
      <div><b>${M.users.length}</b><span>Tài khoản</span></div>
      <div><b>${cnt((u) => u.role === 'U1')}/${cnt((u) => u.role === 'U2')}/${cnt((u) => u.role === 'U3')}</b><span>U1/U2/U3</span></div>
      <div class="${cnt((u) => u.must_change) ? 'warn' : ''}"><b>${cnt((u) => u.must_change)}</b><span>Chưa đổi MK tạm</span></div>
      <div class="${cnt((u) => u.locked) ? 'bad' : ''}"><b>${cnt((u) => u.locked)}</b><span>Đang bị khóa</span></div>
    </div>
    <div class="filters">
      <input class="input" type="search" id="uQ" placeholder="Tìm tên, VAECO ID, đội…" value="${esc(M.uq)}">
      <select class="input" id="uRole"><option value="">Mọi vai trò</option>${['U1', 'U2', 'U3'].map((r) => `<option ${M.uRole === r ? 'selected' : ''}>${r}</option>`).join('')}</select>
      <select class="input" id="uTeam"><option value="">Mọi đơn vị</option>${uniq(M.users.map((u) => u.team)).sort().map((t) => `<option ${M.uTeam === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>
      <select class="input" id="uFlag"><option value="">Mọi trạng thái</option><option value="temp" ${M.uFlag === 'temp' ? 'selected' : ''}>Chưa đổi MK tạm</option><option value="locked" ${M.uFlag === 'locked' ? 'selected' : ''}>Bị khóa</option><option value="off" ${M.uFlag === 'off' ? 'selected' : ''}>Ngưng hoạt động</option></select>
    </div>
    <div class="row-btns"><button class="btn primary" id="uAdd" type="button">＋ Thêm người dùng</button><button class="btn outline" id="uCsv" type="button">Xuất DS mật khẩu tạm (CSV)</button></div>
    <p class="small muted">Mật khẩu tạm chỉ hiện với tài khoản chưa đổi mật khẩu. Giao tận tay cho từng người; hệ thống buộc đổi ở lần đăng nhập đầu.</p>
    <div class="u-list">${list.slice(0, 200).map((u) => `<button type="button" class="u-row" data-u="${esc(u.vaeco_id)}">
      <div class="avatar">${esc((u.full_name || '?').trim().split(/\s+/).pop().charAt(0))}</div>
      <div class="u-main"><b>${esc(u.full_name)}</b><span class="small muted">${esc(u.vaeco_id)} · ${esc(u.team || u.dept || '')}${u.job_title ? ' · ' + esc(u.job_title) : ''}</span>
        <span class="u-flags">${u.must_change && u.temp_password ? `<span class="pill warn mono">MK tạm: ${esc(u.temp_password)}</span>` : u.must_change ? '<span class="pill warn">Chưa đổi MK</span>' : ''}${u.locked ? '<span class="pill bad">Bị khóa</span>' : ''}${!u.active ? '<span class="pill gray">Ngưng</span>' : ''}</span></div>
      <span class="role-pill r-${esc(u.role)}">${esc(u.role)}</span></button>`).join('')}
      ${list.length > 200 ? `<p class="muted small pad">Hiển thị 200/${list.length}. Dùng ô tìm kiếm để lọc.</p>` : ''}${!list.length ? '<p class="muted pad">Không có tài khoản phù hợp.</p>' : ''}</div>`;
  const upd = () => { M.uq = $('#uQ').value; M.uRole = $('#uRole').value; M.uTeam = $('#uTeam').value; M.uFlag = $('#uFlag').value; renderUsers(); };
  let t;
  $('#uQ').addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { upd(); const q2 = $('#uQ'); q2.focus(); q2.setSelectionRange(q2.value.length, q2.value.length); }, 250); });
  ['#uRole', '#uTeam', '#uFlag'].forEach((s) => $(s).addEventListener('change', upd));
  $('#uAdd').addEventListener('click', () => userForm(null));
  $('#uCsv').addEventListener('click', () => {
    const rows = M.users.filter((u) => u.must_change && u.temp_password && (!M.uTeam || u.team === M.uTeam));
    downloadCsv(`Mat_khau_tam_${M.uTeam || 'tat_ca'}_${ymd()}.csv`, [['vaeco_id', 'VAECO ID'], ['full_name', 'Họ tên'], ['team', 'Đơn vị'], ['role', 'Vai trò'], ['temp_password', 'Mật khẩu tạm']], rows);
  });
  $$('[data-u]', box).forEach((b) => b.addEventListener('click', () => userForm(M.users.find((u) => u.vaeco_id === b.dataset.u))));
}

function userForm(u) {
  const isNew = !u;
  const v = u || { role: 'U3', active: true };
  const lockedRole = v.role === 'U1';
  openSheet({
    title: isNew ? 'Thêm người dùng' : v.full_name, meta: isNew ? '' : `${v.vaeco_id} · đăng nhập gần nhất ${v.last_login ? fmtTime(v.last_login) : '—'}`, wide: true,
    body: `
      ${lockedRole ? '<p class="note">Tài khoản U1 chỉ được quản lý bởi chủ sở hữu Google Sheet (tab USERS). Ở đây chỉ xem.</p>' : ''}
      <div class="grid2">
        <label class="field"><span>VAECO ID</span><input id="ufId" class="input" value="${esc(v.vaeco_id || '')}" ${isNew ? '' : 'disabled'} autocapitalize="characters" placeholder="VAE01234"></label>
        <label class="field"><span>Họ và tên</span><input id="ufName" class="input" value="${esc(v.full_name || '')}"></label>
        <label class="field"><span>Đơn vị (đội)</span><input id="ufTeam" class="input" list="teamList" value="${esc(v.team || '')}"><datalist id="teamList">${teams().map((t) => `<option value="${esc(t)}">`).join('')}</datalist></label>
        <label class="field"><span>Phòng / Đội (tên đầy đủ)</span><input id="ufDept" class="input" value="${esc(v.dept || '')}"></label>
        <label class="field"><span>Tổ</span><input id="ufSub" class="input" value="${esc(v.sub_group || '')}"></label>
        <label class="field"><span>Chức danh an toàn</span><input id="ufJob" class="input" list="jobList" value="${esc(v.job_title || '')}"><datalist id="jobList"><option value="ATVSV"><option value="SAG PIC"><option value="Person in Charge Zone"><option value="FM-PPC"><option value="Tổ trưởng / Ca trưởng"><option value="KTV"></datalist></label>
        <label class="field"><span>Điện thoại</span><input id="ufPhone" class="input" inputmode="tel" value="${esc(v.phone || '')}"></label>
        <label class="field"><span>Ghi chú</span><input id="ufNote" class="input" value="${esc(v.note || '')}"></label>
      </div>
      <div class="field"><span>Vai trò</span><div class="seg" id="ufRole">${['U2', 'U3'].map((r) => `<button type="button" data-v="${r}" class="${v.role === r ? 'on' : ''}" ${lockedRole ? 'disabled' : ''}>${esc(ROLE_LABEL[r])}</button>`).join('')}${lockedRole ? '<button type="button" class="on" disabled>U1 · Quản trị</button>' : ''}</div>
        <p class="small muted" id="ufRoleDesc">${esc(ROLE_DESC[v.role] || '')}</p></div>
      <label class="check neutral"><input type="checkbox" id="ufActive" ${v.active !== false ? 'checked' : ''} ${lockedRole ? 'disabled' : ''}><span>Đang hoạt động (bỏ chọn để khóa tài khoản vĩnh viễn)</span></label>
      ${!isNew && v.must_change && v.temp_password ? `<div class="temp-box"><span>Mật khẩu tạm</span><b class="mono">${esc(v.temp_password)}</b><small>Người dùng phải đổi ở lần đăng nhập đầu.</small></div>` : ''}
      <div id="ufResult"></div>`,
    foot: lockedRole ? '<button class="btn ghost" data-close type="button">Đóng</button>'
      : `${!isNew ? '<button class="btn outline" id="ufReset" type="button">Cấp lại mật khẩu</button>' : ''}${!isNew && v.locked ? '<button class="btn outline" id="ufUnlock" type="button">Mở khóa</button>' : ''}<button class="btn ghost" data-close type="button">Đóng</button><button class="btn primary" id="ufSave" type="button">${isNew ? 'Tạo tài khoản' : 'Lưu'}</button>`,
  });
  $$('#sheetFoot [data-close]').forEach((b) => b.addEventListener('click', closeSheet));
  $$('#ufRole [data-v]').forEach((b) => b.addEventListener('click', () => { $$('#ufRole [data-v]').forEach((x) => x.classList.toggle('on', x === b)); $('#ufRoleDesc').textContent = ROLE_DESC[b.dataset.v]; }));
  const showTemp = (id, pw) => {
    $('#ufResult').innerHTML = `<div class="temp-box new"><span>Mật khẩu tạm của ${esc(id)}</span><b class="mono">${esc(pw)}</b><small>Giao tận tay; người dùng phải đổi khi đăng nhập lần đầu.</small><button class="btn ghost small" id="ufCopy" type="button">Chép</button></div>`;
    $('#ufCopy').addEventListener('click', async () => { try { await navigator.clipboard.writeText(pw); toast('Đã chép', 'ok'); } catch (e) { toast('Không chép được', 'err'); } });
  };
  const sv = $('#ufSave');
  if (sv) sv.addEventListener('click', async () => {
    const user = {
      vaeco_id: $('#ufId').value.trim().toUpperCase(), full_name: $('#ufName').value.trim(), team: $('#ufTeam').value.trim(), dept: $('#ufDept').value.trim(),
      sub_group: $('#ufSub').value.trim(), job_title: $('#ufJob').value.trim(), phone: $('#ufPhone').value.trim(), note: $('#ufNote').value.trim(),
      role: ($('#ufRole .on') || {}).dataset?.v || 'U3', active: $('#ufActive').checked,
    };
    try {
      const j = await api('saveUser', { user, mode: isNew ? 'add' : 'edit' });
      toast(isNew ? 'Đã tạo tài khoản' : 'Đã lưu', 'ok');
      M.users = null;
      if (j.temp_password) showTemp(user.vaeco_id, j.temp_password);
      else closeSheet();
      renderUsers(true);
    } catch (e) { toast(e.message, 'err'); }
  });
  const rs = $('#ufReset');
  if (rs) rs.addEventListener('click', async () => {
    try { const j = await api('resetPassword', { vaeco_id: v.vaeco_id }); showTemp(v.vaeco_id, j.temp_password); toast('Đã cấp mật khẩu tạm mới. Phiên đăng nhập cũ của người này bị hủy.', 'ok'); M.users = null; renderUsers(true); } catch (e) { toast(e.message, 'err'); }
  });
  const ul = $('#ufUnlock');
  if (ul) ul.addEventListener('click', async () => {
    try { await api('unlockUser', { vaeco_id: v.vaeco_id }); toast('Đã mở khóa', 'ok'); closeSheet(); renderUsers(true); } catch (e) { toast(e.message, 'err'); }
  });
}

/* ---------- Dữ liệu (U1/U2) ---------- */
const TEAM_HINT = 'ALL = mọi đội; TAUBAY = Đội 1–6; SCCT; PVBD; hoặc tên đội, ngăn cách dấu phẩy';
const SCHEMA = {
  CHECKLIST: {
    label: 'Checklist', key: ['item_id'], title: (r) => `${r.item_id} · ${r.group || ''}`, sub: (r) => `${PARTS[r.part] || r.part} · ${r.phase} · ${r.target_team} / ${r.target_zone}`, text: (r) => r.content,
    fields: [
      ['item_id', 'Mã mục', 'text'], ['part', 'Checklist', 'select', ['ATVSLD', 'SAG']], ['phase', 'Giai đoạn', 'select', PHASES], ['sort', 'Thứ tự', 'number'],
      ['group', 'Nhóm hạng mục (tiêu đề)', 'text'], ['content', 'Nội dung kiểm tra chi tiết', 'textarea'],
      ['target_team', 'Đơn vị áp dụng', 'text', TEAM_HINT], ['target_zone', 'Phạm vi Zone', 'text', 'ALL hoặc mã Zone, ngăn cách dấu phẩy'],
      ['trigger', 'Điều kiện phát sinh (mục Phát sinh)', 'text'], ['location_hint', 'Thiết bị / vị trí kiểm tra', 'text'],
      ['method', 'Phương pháp thực hiện', 'textarea'], ['duration_min', 'Thời lượng (phút)', 'number'], ['legal_ref', 'Căn cứ pháp lý', 'text'],
      ['requires_photo_on_fail', 'Bắt buộc ảnh khi Fail', 'check'], ['active', 'Đang sử dụng', 'check'],
    ],
  },
  LOCATIONS: {
    label: 'Zone / khu vực', key: ['team', 'zone_code'], title: (r) => `${r.team} · ${r.zone_code}`, sub: (r) => `${r.sub_group || ''}${r.zone_label ? ' · ' + r.zone_label : ''}`,
    fields: [['team', 'Đội', 'text'], ['zone_code', 'Mã Zone', 'text'], ['sub_group', 'Tổ', 'text'], ['zone_label', 'Mô tả / Shop', 'text'], ['active', 'Đang sử dụng', 'check']],
  },
  SHIFTS: {
    label: 'Ca trực', key: ['code'], title: (r) => `${r.code} · ${r.label}`, sub: (r) => `${r.start || ''}–${r.end || ''}`,
    fields: [['code', 'Mã ca', 'text'], ['label', 'Tên ca', 'text'], ['start', 'Bắt đầu', 'text', 'HH:MM'], ['end', 'Kết thúc', 'text', 'HH:MM'], ['active', 'Đang sử dụng', 'check']],
  },
  EQUIPMENT: {
    label: 'Thiết bị YCNN', key: ['equip_id'], title: (r) => `${r.equip_id} · ${r.name}`, sub: (r) => `${r.team || ''} / ${r.zone_code || ''} · hạn kiểm định ${fmtDate(r.inspection_due)}`,
    fields: [['equip_id', 'Mã thiết bị', 'text'], ['name', 'Tên thiết bị', 'text'], ['team', 'Đội quản lý', 'text'], ['zone_code', 'Zone (ALL = cả đội)', 'text'],
      ['serial', 'Số seri', 'text'], ['inspection_due', 'Hạn kiểm định', 'date'], ['owner_email', 'Email nhận cảnh báo', 'email'], ['active', 'Đang sử dụng', 'check']],
  },
  SETTINGS: {
    label: 'Cài đặt', key: ['key'], u1: true, title: (r) => r.key, sub: (r) => String(r.value), text: (r) => r.note,
    fields: [['key', 'Khóa', 'text'], ['value', 'Giá trị', 'text'], ['note', 'Ghi chú', 'text']],
  },
};
const TABLE_SRC = { CHECKLIST: 'checklist', LOCATIONS: 'locations', SHIFTS: 'shifts', EQUIPMENT: 'equipment' };

function tableRows(tbl) {
  if (tbl === 'SETTINGS') return Object.keys(S.master.settings || {}).map((k) => ({ key: k, value: S.master.settings[k], note: '' }));
  return S.master[TABLE_SRC[tbl]] || [];
}
function renderData() {
  const box = $('#adminBody');
  const tabs = Object.keys(SCHEMA).filter((k) => !SCHEMA[k].u1 || isU1());
  if (!tabs.includes(M.dataTab)) M.dataTab = tabs[0];
  const sc = SCHEMA[M.dataTab];
  const q = fold(M.dq);
  const rows = tableRows(M.dataTab).filter((r) => !q || fold(JSON.stringify(r)).includes(q));
  box.innerHTML = `
    <div class="chips">${tabs.map((k) => `<button class="chip ${k === M.dataTab ? 'active' : ''}" data-dt="${k}" type="button">${SCHEMA[k].label}</button>`).join('')}</div>
    <div class="filters"><input class="input" type="search" id="dQ" placeholder="Tìm trong ${esc(sc.label)}…" value="${esc(M.dq)}">
      <button class="btn primary" id="dAdd" type="button">＋ Thêm</button><button class="btn ghost" id="dReload" type="button">Tải lại</button></div>
    <div class="d-list">${rows.map((r, i) => `<button type="button" class="d-row ${isActive(r) ? '' : 'off'}" data-i="${i}">
      <b>${esc(sc.title(r))}</b><span class="small muted">${esc(sc.sub(r))}</span>${sc.text && sc.text(r) ? `<span class="d-text">${esc(sc.text(r))}</span>` : ''}${isActive(r) ? '' : '<span class="pill gray">Ngưng</span>'}</button>`).join('') || '<p class="muted pad">Không có dữ liệu.</p>'}</div>`;
  $$('[data-dt]', box).forEach((b) => b.addEventListener('click', () => { M.dataTab = b.dataset.dt; M.dq = ''; renderData(); }));
  let t;
  $('#dQ').addEventListener('input', (e) => { clearTimeout(t); t = setTimeout(() => { M.dq = e.target.value; renderData(); const q2 = $('#dQ'); q2.focus(); q2.setSelectionRange(q2.value.length, q2.value.length); }, 250); });
  $('#dAdd').addEventListener('click', () => rowForm(M.dataTab, null));
  $('#dReload').addEventListener('click', async () => { await pullMaster(true); renderData(); });
  $$('[data-i]', box).forEach((b) => b.addEventListener('click', () => rowForm(M.dataTab, rows[Number(b.dataset.i)])));
}

function rowForm(tbl, r) {
  const sc = SCHEMA[tbl];
  const isNew = !r;
  const v = r || { active: true };
  openSheet({
    title: isNew ? `Thêm ${sc.label.toLowerCase()}` : sc.title(v), meta: sc.label, wide: true,
    body: `<div class="grid2">${sc.fields.map(([k, label, type, opt]) => {
      const val = v[k] ?? '';
      const keyLock = !isNew && sc.key.includes(k) ? 'disabled' : '';
      if (type === 'check') return `<label class="check neutral span2"><input type="checkbox" data-k="${k}" ${isNew && k === 'active' ? 'checked' : truthy(val) ? 'checked' : ''}><span>${esc(label)}</span></label>`;
      if (type === 'select') return `<label class="field"><span>${esc(label)}</span><select class="input" data-k="${k}" ${keyLock}>${opt.map((o) => `<option ${String(val) === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></label>`;
      if (type === 'textarea') return `<label class="field span2"><span>${esc(label)}</span><textarea class="input" rows="3" data-k="${k}">${esc(val)}</textarea></label>`;
      return `<label class="field ${k === 'content' ? 'span2' : ''}"><span>${esc(label)}</span><input class="input" type="${type === 'number' ? 'number' : type === 'date' ? 'date' : type === 'email' ? 'email' : 'text'}" data-k="${k}" value="${esc(type === 'date' ? String(val).slice(0, 10) : val)}" ${keyLock}>${opt && type !== 'select' ? `<small class="muted">${esc(opt)}</small>` : ''}</label>`;
    }).join('')}</div>
    ${tbl === 'CHECKLIST' && !isNew ? '<p class="small muted">Đổi nội dung mục đã dùng sẽ áp dụng cho các ca sau. Để giữ lịch sử rõ ràng, nên tạo mục mới (mã mới) và ngưng mục cũ.</p>' : ''}`,
    foot: `<button class="btn ghost" data-close type="button">Đóng</button><button class="btn primary" id="rfSave" type="button">Lưu</button>`,
  });
  $$('#sheetFoot [data-close]').forEach((b) => b.addEventListener('click', closeSheet));
  $('#rfSave').addEventListener('click', async () => {
    const row = {};
    $$('#sheetBody [data-k]').forEach((inp) => {
      const k = inp.dataset.k;
      row[k] = inp.type === 'checkbox' ? inp.checked : inp.type === 'number' ? (inp.value === '' ? '' : Number(inp.value)) : inp.value.trim();
    });
    if (!isNew) sc.key.forEach((k) => { row[k] = v[k]; });
    try {
      await api('saveRow', { table: tbl, row, mode: isNew ? 'add' : 'edit' });
      closeSheet();
      toast('Đã lưu. Danh mục sẽ cập nhật trên mọi máy ở lần tải tiếp theo.', 'ok');
      await pullMaster(false);
      renderData();
    } catch (e) { toast(e.message, 'err'); }
  });
}

/* ---------- Nhật ký (U1) ---------- */
async function renderAudit() {
  const box = $('#adminBody');
  box.innerHTML = '<p class="muted pad">Đang tải nhật ký…</p>';
  try {
    const rows = (await api('auditLog', { limit: 300 })).rows;
    box.innerHTML = `<div class="audit">${rows.map((r) => `<div class="au-row"><span class="small muted">${fmtTime(r.time)}</span><b>${esc(r.action)}</b><span>${esc(r.actor)} <small>(${esc(r.role)})</small></span><span class="au-t">${esc(r.target)}</span><span class="small muted au-d">${esc(String(r.detail || '').slice(0, 200))}</span></div>`).join('') || '<p class="muted pad">Chưa có thay đổi.</p>'}</div>`;
  } catch (e) { box.innerHTML = `<p class="bad pad">${esc(e.message)}</p>`; }
}
