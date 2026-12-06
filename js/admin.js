/* QUẢN TRỊ (P1/P2): Người dùng · Hạng mục · Lịch làm việc · Nhật ký (P1) */
'use strict';

const AD = { tab: 'users', users: null, q: '', role: '', team: '', br: 'SAG', month: null };

RENDER.admin = function () {
  const tabs = [['users', 'Người dùng'], ['items', 'Hạng mục'], ['roster', 'Lịch làm việc']].concat(isP1() ? [['log', 'Nhật ký']] : []);
  if (!tabs.some((t) => t[0] === AD.tab)) AD.tab = 'users';
  $('#view-admin').innerHTML = `
    <div class="page-head"><div><h1>Quản trị</h1><p class="muted small">${isP1() ? 'P1 – quản trị toàn trung tâm' : 'P2 – quản trị ' + esc(teamName(S.user.team))}</p></div></div>
    <div class="seg big" role="tablist">${tabs.map(([k, l]) => `<button class="${AD.tab === k ? 'on' : ''}" data-tab="${k}" role="tab" type="button">${l}</button>`).join('')}</div>
    <div id="adBody"></div>`;
  $$('#view-admin [data-tab]').forEach((b) => b.addEventListener('click', () => { AD.tab = b.dataset.tab; RENDER.admin(); }));
  ({ users: adUsers, items: adItems, roster: adRoster, log: adLog })[AD.tab]();
};

/* ================= NGƯỜI DÙNG ================= */
async function adUsers(reload) {
  const box = $('#adBody');
  if (!AD.users || reload) {
    box.innerHTML = '<p class="muted">Đang tải…</p>';
    try { AD.users = (await api('listUsers')).users; } catch (e) { box.innerHTML = `<p class="bad">${esc(netMsg(e))}</p>`; return; }
  }
  const list = AD.users.filter((u) => (!AD.role || u.role === AD.role) && (!AD.team || u.team === AD.team)
    && (!AD.q || fold(u.vaeco_id + ' ' + u.full_name + ' ' + (u.to || '')).includes(fold(AD.q))))
    .sort((a, b) => (a.role < b.role ? -1 : a.role > b.role ? 1 : 0) || String(a.team).localeCompare(String(b.team)) || String(a.to).localeCompare(String(b.to), 'vi', { numeric: true }) || a.full_name.localeCompare(b.full_name));
  const cnt = (r) => AD.users.filter((u) => u.role === r && u.active).length;
  box.innerHTML = `
    <div class="card">
      <div class="filters">
        <label class="field grow"><span>Tìm</span><input class="input" id="auQ" type="search" value="${esc(AD.q)}" placeholder="Tên, mã VAE, tổ…"></label>
        <label class="field"><span>Quyền</span><select class="input" id="auRole"><option value="">Tất cả</option>${['P1', 'P2', 'P3'].map((r) => `<option ${AD.role === r ? 'selected' : ''}>${r}</option>`).join('')}</select></label>
        ${isP1() ? `<label class="field"><span>Đội</span><select class="input" id="auTeam"><option value="">Tất cả</option>${(S.master.teams || []).map((t) => `<option value="${esc(t.code)}" ${AD.team === t.code ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>` : ''}
      </div>
      <div class="row-btns">
        <button class="btn primary" id="auAdd" type="button">＋ Thêm người dùng</button>
        <button class="btn outline" id="auSync" type="button">Cập nhật từ lịch làm việc</button>
        <span class="small muted">${AD.users.length} tài khoản · P1 ${cnt('P1')} · P2 ${cnt('P2')} · P3 ${cnt('P3')}</span>
      </div>
      <p class="small muted">Quyền: P1 đổi được P2/P3 thành P2 hoặc P1 (không tự đổi mình). P2 nâng được P3 lên P2 trong đội. Mật khẩu mặc định khi tạo / đặt lại: <b>123456</b>.</p>
    </div>
    <div class="u-list">${list.map((u) => `<button class="u-row ${u.active ? '' : 'off'}" data-u="${esc(u.vaeco_id)}" type="button">
      <span class="avatar">${esc(firstName(u.full_name).charAt(0))}</span>
      <span class="u-main"><b>${esc(u.full_name)}</b><small>${esc(u.vaeco_id)} · ${esc(teamName(u.team))}${u.to ? ' · Tổ ' + esc(u.to) : ''}${u.job_title ? ' · ' + esc(u.job_title) : ''}</small></span>
      <span class="role-pill r-${esc(u.role)}">${esc(u.role)}</span>
      ${!u.active ? '<span class="pill gray">Ngưng</span>' : u.locked ? '<span class="pill bad">Đang khóa</span>' : ''}</button>`).join('') || '<p class="muted">Không có ai phù hợp.</p>'}</div>`;
  let t;
  $('#auQ').addEventListener('input', (e) => { clearTimeout(t); t = setTimeout(() => { AD.q = e.target.value; adUsers(); const q = $('#auQ'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }, 250); });
  $('#auRole').addEventListener('change', (e) => { AD.role = e.target.value; adUsers(); });
  if (isP1()) $('#auTeam').addEventListener('change', (e) => { AD.team = e.target.value; adUsers(); });
  $('#auAdd').addEventListener('click', () => userForm(null));
  $('#auSync').addEventListener('click', syncFromRoster);
  $$('#adBody [data-u]').forEach((b) => b.addEventListener('click', () => userForm(AD.users.find((u) => u.vaeco_id === b.dataset.u))));
}

function roleChoices(u) {
  const me = S.user;
  if (!u) return me.role === 'P1' ? ['P3', 'P2', 'P1'] : ['P3'];
  if (u.vaeco_id === me.vaeco_id) return [u.role];
  if (me.role === 'P1') return ['P3', 'P2', 'P1'];
  if (me.role === 'P2' && u.role === 'P3') return ['P3', 'P2'];
  return [u.role];
}
function userForm(u) {
  const isNew = !u;
  const me = S.user;
  const canEdit = isNew || me.role === 'P1' || (me.role === 'P2' && u.team === me.team && u.role !== 'P1');
  const self = u && u.vaeco_id === me.vaeco_id;
  const v = u || { vaeco_id: '', full_name: '', team: isP1() ? (AD.team || me.team) : me.team, to: '', job_title: '', phone: '', note: '', role: 'P3', active: true };
  const roles = roleChoices(u);
  const dis = canEdit ? '' : 'disabled';
  openSheet({
    title: isNew ? 'Thêm người dùng' : v.full_name, meta: isNew ? 'Mật khẩu ban đầu 123456' : `${v.vaeco_id}${v.last_login ? ' · đăng nhập ' + fmtTime(v.last_login) : ''}`, wide: true,
    body: `<div class="grid2">
      <label class="field"><span>VAECO ID</span><input class="input" id="ufId" value="${esc(v.vaeco_id)}" ${isNew ? '' : 'disabled'} autocapitalize="characters" placeholder="VAE01234"></label>
      <label class="field"><span>Họ và tên</span><input class="input" id="ufName" value="${esc(v.full_name)}" ${dis}></label>
      <label class="field"><span>Đội / phòng</span>${isP1() ? `<select class="input" id="ufTeam" ${dis}>${(S.master.teams || []).map((t) => `<option value="${esc(t.code)}" ${v.team === t.code ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select>` : `<div class="input ro-input">${esc(teamName(v.team))}</div>`}</label>
      <label class="field"><span>Tổ</span><input class="input" id="ufTo" value="${esc(v.to || '')}" ${dis} placeholder="128, 34, 567, AVI…"></label>
      <label class="field"><span>Chức danh</span><input class="input" id="ufJob" value="${esc(v.job_title || '')}" ${dis}></label>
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
  const sv = $('#ufSave');
  if (sv) sv.addEventListener('click', async () => {
    const user = { vaeco_id: $('#ufId').value.trim().toUpperCase(), full_name: $('#ufName').value.trim(), team: isP1() ? $('#ufTeam').value : me.team,
      to: $('#ufTo').value.trim(), job_title: $('#ufJob').value.trim(), phone: $('#ufPhone').value.trim(), note: $('#ufNote').value.trim(),
      role: $('#ufRole').value, active: $('#ufActive').value === '1' };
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
  const team = isP1() ? (AD.team || S.user.team) : S.user.team;
  const month = ymd().slice(0, 7);
  openSheet({
    title: 'Cập nhật từ lịch làm việc', meta: 'Thêm người mới, cập nhật tổ. Không xóa ai.',
    body: `<div class="grid2">
      ${isP1() ? `<label class="field"><span>Đội</span><select class="input" id="srTeam">${(S.master.teams || []).filter((t) => t.sag || t.atvsld).map((t) => `<option value="${esc(t.code)}" ${t.code === team ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>` : ''}
      <label class="field"><span>Tháng</span><input class="input" type="month" id="srMonth" value="${month}"></label></div>
      <div id="srRes"></div>`,
    foot: '<button class="btn ghost" data-sr="0" type="button">Đóng</button><button class="btn primary" id="srGo" type="button">Cập nhật</button>',
  });
  $('#sheetFoot [data-sr]').addEventListener('click', closeSheet);
  $('#srGo').addEventListener('click', async () => {
    const b = $('#srGo'); b.disabled = true;
    try {
      const j = await api('syncRosterUsers', { team: isP1() ? $('#srTeam').value : S.user.team, month: $('#srMonth').value });
      $('#srRes').innerHTML = `<div class="kv"><div><span>Trong lịch</span><b>${j.people}</b></div><div><span>Thêm mới</span><b>${j.added}</b></div><div><span>Chuyển đội</span><b>${j.moved}</b></div><div><span>Cập nhật tổ</span><b>${j.updated}</b></div></div>
        ${j.other_team.length ? `<p class="small warn-text">Đang thuộc đội khác (nhờ P1 chuyển): ${j.other_team.map(esc).join(', ')}</p>` : ''}
        ${j.not_in_roster.length ? `<p class="small muted">Có tài khoản nhưng không có trong lịch tháng này: ${j.not_in_roster.map(esc).join(', ')}</p>` : ''}`;
      toast('Đã cập nhật người dùng từ lịch làm việc', 'ok');
      AD.users = null;
      pullMaster(false);
    } catch (e) { toast(e.message, 'err'); }
    b.disabled = false;
  });
}

/* ================= HẠNG MỤC ================= */
function adItems() {
  const box = $('#adBody');
  const all = (S.master.items || []).filter((i) => i.branch === AD.br);
  const groups = {};
  all.forEach((i) => { (groups[i.team || '*'] = groups[i.team || '*'] || []).push(i); });
  const order = Object.keys(groups).sort((a, b) => (a === '*' ? -1 : b === '*' ? 1 : a.localeCompare(b)));
  box.innerHTML = `
    <div class="card">
      <div class="big-tabs">${['SAG', 'ATVSLD'].map((b) => `<button class="bt ${AD.br === b ? 'on' : ''}" data-br="${b}" type="button"><span aria-hidden="true">${b === 'SAG' ? '✈️' : '🛡️'}</span>${BR[b]}</button>`).join('')}</div>
      <div class="row-btns"><button class="btn primary" id="aiAdd" type="button">＋ Thêm hạng mục ${BR[AD.br]}</button>
        <span class="small muted">${isP1() ? 'Hạng mục "Dùng chung" áp dụng cho mọi đội; có thể thêm hạng mục riêng cho từng đội.' : 'Hạng mục dùng chung do P1 quản lý; bạn thêm được hạng mục riêng cho đội mình.'}</span></div>
      <p class="small muted">Trong nội dung, đặt chữ trong [[ ]] để in đỏ nhấn mạnh, ví dụ: [[không để quên dụng cụ]].</p>
    </div>
    ${order.map((tm) => `<h3 class="sec-title">${tm === '*' ? 'Dùng chung' : esc(teamName(tm))}</h3>
      <div class="it-list">${groups[tm].sort((a, b) => (a.section === b.section ? 0 : a.section === 'daily' ? -1 : 1) || a.sort - b.sort).map((i) => `<button class="it-row" data-it="${esc(i.item_id)}" type="button">
        <span class="it-stt">${i.stt || ''}</span><span><b>${esc(i.group)}</b>${i.section === 'extra' ? ' <span class="pill gray">Phát sinh/định kỳ</span>' : ''}${i.photo_required ? ' <span class="pill warn">Bắt buộc ảnh</span>' : ''}
        <small>${rich(String(i.content).slice(0, 180))}</small></span></button>`).join('')}</div>`).join('') || '<p class="muted">Chưa có hạng mục.</p>'}`;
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
      <label class="field"><span>Phần</span><select class="input" id="ifSec" ${dis}><option value="daily" ${v.section !== 'extra' ? 'selected' : ''}>Hằng ngày (bắt buộc tick)</option><option value="extra" ${v.section === 'extra' ? 'selected' : ''}>Phát sinh / định kỳ (không bắt buộc)</option></select></label>
      <label class="field"><span>STT</span><input class="input" id="ifStt" type="number" min="0" value="${esc(v.stt)}" ${dis}></label>
      <label class="field"><span>Nhóm hạng mục</span><input class="input" id="ifGroup" value="${esc(v.group)}" ${dis}></label>
      </div>
      <label class="field"><span>Hạng mục kiểm tra chi tiết</span><textarea class="input" id="ifContent" rows="4" ${dis}>${esc(v.content)}</textarea></label>
      <label class="field"><span>Phương pháp thực hiện</span><textarea class="input" id="ifMethod" rows="2" ${dis}>${esc(v.method || '')}</textarea></label>
      ${v.branch === 'ATVSLD' ? `<label class="field"><span>Thời lượng dự kiến</span><input class="input" id="ifDur" value="${esc(v.duration || '')}" ${dis} placeholder="5 phút"></label>` : ''}
      <label class="check neutral"><input type="checkbox" id="ifPhoto" ${v.photo_required ? 'checked' : ''} ${dis}> Bắt buộc ảnh khi FINDING</label>
      ${v.branch === 'SAG' ? '<p class="small muted">SAG: mỗi hạng mục tick 2 buổi (sáng, chiều).</p>' : ''}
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

/* ================= LỊCH LÀM VIỆC ================= */
async function adRoster() {
  const box = $('#adBody');
  box.innerHTML = '<p class="muted">Đang tải…</p>';
  let rows;
  try { rows = (await api('listRosters')).rosters; } catch (e) { box.innerHTML = `<p class="bad">${esc(netMsg(e))}</p>`; return; }
  const next = (() => { const d = new Date(); d.setMonth(d.getMonth() + 1); return ymd(d).slice(0, 7); })();
  box.innerHTML = `
    <div class="card">
      <h3>Nguồn bảng chấm công theo tháng</h3>
      <p class="small muted">App đọc trực tiếp Google Sheet bảng chấm công (dòng tiêu đề "Mã VAECO", cột tổ, cột ngày 01–31) để biết ai đi làm từng ngày. Tài khoản Google chạy máy chủ cần có quyền xem file.</p>
      ${tbl(['Đội', 'Tháng', 'Tab', 'Cập nhật', ''], rows.map((r) => [esc(teamName(r.team)), `${r.month.slice(5)}/${r.month.slice(0, 4)}`, esc(r.sheet_name), r.updated_at ? fmtTime(r.updated_at) : '—', `<a href="${esc(r.url)}" target="_blank" rel="noopener">Mở sheet</a>`]))}
    </div>
    <form class="card" id="roForm">
      <h3>Thêm / thay lịch tháng</h3>
      <div class="grid2">
        ${isP1() ? `<label class="field"><span>Đội</span><select class="input" id="roTeam">${(S.master.teams || []).filter((t) => t.sag || t.atvsld).map((t) => `<option value="${esc(t.code)}" ${t.code === (S.user.team === t.code ? t.code : 'Đội 5') ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>` : ''}
        <label class="field"><span>Tháng</span><input class="input" type="month" id="roMonth" value="${next}"></label>
        <label class="field span2"><span>Link Google Sheet</span><input class="input" id="roLink" placeholder="https://docs.google.com/spreadsheets/d/…"></label>
        <label class="field"><span>Tên tab</span><input class="input" id="roTab" value="Bảng chấm công"></label>
      </div>
      <button class="btn primary" type="submit">Lưu & đọc thử</button>
      <div id="roRes"></div>
    </form>`;
  $('#roForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const b = $('#roForm button[type=submit]'); b.disabled = true;
    try {
      const j = await api('saveRoster', { team: isP1() ? $('#roTeam').value : S.user.team, month: $('#roMonth').value, link: $('#roLink').value.trim(), sheet_name: $('#roTab').value.trim() });
      if (j.test.ok) { toast(`Đọc được ${j.test.people} người, ${j.test.days} ngày`, 'ok'); adRoster(); }
      else { $('#roRes').innerHTML = `<p class="bad">Đã lưu nhưng chưa đọc được: ${esc(j.test.error)}</p>`; b.disabled = false; }
    } catch (err) { toast(err.message, 'err'); b.disabled = false; }
  });
}

/* ================= NHẬT KÝ (P1) ================= */
async function adLog() {
  const box = $('#adBody');
  box.innerHTML = '<p class="muted">Đang tải…</p>';
  try {
    const j = await api('auditLog');
    box.innerHTML = `<div class="card"><h3>300 thao tác gần nhất</h3>${tbl(['Thời gian', 'Người', 'Thao tác', 'Đối tượng', 'Chi tiết'],
      j.rows.map((r) => [fmtTime(r.time), `${esc(r.actor)} <small class="muted">${esc(r.role)}</small>`, esc(r.action), esc(r.target), `<small>${esc(String(r.detail || '').slice(0, 200))}</small>`]))}</div>`;
  } catch (e) { box.innerHTML = `<p class="bad">${esc(netMsg(e))}</p>`; }
}
