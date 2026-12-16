/* core/dang_nhap.js – Danh mục (pullMaster) và phiên đăng nhập, đổi mật khẩu lần đầu. (tách từ core.js, v4.2) */
'use strict';

/* ---------- danh mục ---------- */
const userById = (id) => (S.master.users || []).find((u) => u.vaeco_id === String(id || '').toUpperCase());
const userName = (id) => (userById(id) || {}).full_name || id || '—';
const itemsOf = (branch, team) => (S.master.items || []).filter((i) => i.branch === branch && (!i.team || i.team === '*' || i.team === team))
  .sort((a, b) => (a.section === b.section ? 0 : a.section === 'daily' ? -1 : 1) || a.sort - b.sort || a.stt - b.stt);
/** Đội người dùng được chọn xem: P1 có "Tất cả đội" */
function teamSelect(id, value, withAll = true) {
  if (!isP1()) return `<div class="input ro-input">${esc(teamName(S.user.team))}</div><input type="hidden" id="${id}" value="${esc(S.user.team)}">`;
  return `<select class="input" id="${id}">${withAll ? `<option value="ALL" ${value === 'ALL' ? 'selected' : ''}>Tất cả đội</option>` : ''}
    ${(S.master.teams || []).map((t) => `<option value="${esc(t.code)}" ${value === t.code ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select>`;
}

async function loadMasterLocal() {
  const m = await DB.kvGet('master');
  if (m) { S.master = Object.assign(S.master, m); (S.master.users || []).forEach(fixRole); }
}
async function pullMaster(manual) {
  if (!S.token || !navigator.onLine || !apiUrl()) return false;
  try {
    const j = await api('master', {});
    ['teams', 'zones', 'items', 'users', 'settings', 'my', 'shifts'].forEach((k) => { S.master[k] = j[k] || (k === 'settings' || k === 'shifts' ? {} : []); });
    S.master.zones.sort((a, b) => Math.min(...a.days) - Math.min(...b.days));
    S.master.teams.forEach((t) => { t.to_list = TO_LIST[t.to_rule] || []; });
    S.master.users.forEach(fixRole);
    S.master.pulled_at = nowIso();
    S.pulledOnce = true;
    await DB.kvSet('master', S.master);
    if (j.user) { S.user = fixRole(Object.assign(S.user || {}, j.user)); await saveSession(); renderNav(); }
    await mergeMyAssignments();
    rerender();
    if (manual) toast('Đã cập nhật danh mục và phân công', 'ok');
    return true;
  } catch (e) {
    if (manual) toast('Không tải được danh mục: ' + e.message, 'err');
    return false;
  }
}
/** Ghi phân công của mình vào bộ nhớ máy để điền checklist khi mất mạng */
async function mergeMyAssignments() {
  for (const a of S.master.my || []) {
    const cur = await DB.get('phieus', a.asg_id);
    if (!cur) {
      await DB.put('phieus', { phieu_id: a.asg_id, asg: a, status: a.status === 'submitted' ? 'submitted' : 'draft', submitted_at: a.submitted_at || '', started_at: a.started_at || '', total: a.total, done: a.done, sync: 'synced', local_by: S.user.vaeco_id, updated_at: nowIso() });
    } else {
      cur.asg = a;
      if (a.status === 'submitted' && cur.status !== 'submitted' && cur.sync === 'synced') { cur.status = 'submitted'; cur.submitted_at = a.submitted_at; }
      if (a.status !== 'submitted' && cur.status === 'submitted' && cur.sync === 'synced') { cur.status = 'draft'; cur.submitted_at = ''; } // P1/P2 mở lại
      await DB.put('phieus', cur);
    }
  }
}

/* ---------- phiên đăng nhập ---------- */
async function saveSession() { await DB.kvSet('session', { token: S.token, user: S.user, at: nowIso() }); }

function showScreen(name) {
  $('#loginScreen').classList.toggle('hidden', name !== 'login');
  $('#pwScreen').classList.toggle('hidden', name !== 'pw');
  $('#app').classList.toggle('hidden', name !== 'app');
}
function showLogin(msg) {
  showScreen('login');
  const m = $('#loginMsg');
  m.textContent = msg || '';
  m.classList.toggle('hidden', !msg);
  $('#apiField').classList.toggle('hidden', !!window.APP_CONFIG.API_URL);
  $('#loginApi').value = S.meta.api_url || '';
  $('#loginOrg').textContent = window.APP_CONFIG.ORG || '';
  if (S.user && S.user.vaeco_id) $('#loginId').value = String(S.user.vaeco_id).replace(/^VAE/i, '');
  setTimeout(() => ($('#loginId').value ? $('#loginPw') : $('#loginId')).focus(), 50);
}
function onAuthLost(msg) {
  S.token = null;
  saveSession();
  showLogin(msg || 'Phiên đăng nhập đã hết hạn. Dữ liệu chưa gửi vẫn được giữ trên máy.');
}
async function doLogin(e) {
  e.preventDefault();
  const id = vaeId($('#loginId').value);
  const pw = $('#loginPw').value;
  if (!window.APP_CONFIG.API_URL) {
    const u = $('#loginApi').value.trim();
    if (!/^https:\/\/script\.google(usercontent)?\.com\/|^http:\/\/(127\.0\.0\.1|localhost)/.test(u)) { showLoginMsg('Nhập địa chỉ máy chủ (URL Apps Script kết thúc bằng /exec)'); return; }
    S.meta.api_url = u;
    await DB.kvSet('meta', S.meta);
  }
  if (!/^VAE\d+$/.test(id) || !pw) { showLoginMsg('Nhập số mã nhân viên và mật khẩu'); return; }
  const btn = $('#loginBtn');
  btn.disabled = true; btn.textContent = 'Đang đăng nhập…';
  try {
    const prev = S.user && S.user.vaeco_id;
    const j = await api('login', { vaeco_id: id, password: pw });
    S.token = j.token; S.user = fixRole(j.user);
    await saveSession();
    $('#loginPw').value = '';
    if (prev && prev !== S.user.vaeco_id) { S.dep = { date: null, branch: 'SAG', auto: true }; S.view = ''; }
    if (S.user.must_change) { showPwScreen(); return; }
    await enterApp(true);
    PUSH.resync();
  } catch (err) {
    showLoginMsg(err.kind === 'NETWORK' || err.kind === 'OFFLINE' ? 'Không kết nối được máy chủ. Lần đăng nhập đầu tiên cần có mạng.' : err.message);
  } finally { btn.disabled = false; btn.textContent = 'Đăng nhập'; }
}
function showLoginMsg(m) { const el = $('#loginMsg'); el.textContent = m; el.classList.remove('hidden'); }

function showPwScreen() {
  showScreen('pw');
  $('#pwWho').textContent = S.user ? `${S.user.vaeco_id} · ${S.user.full_name}` : '';
  $('#pwMsg').classList.add('hidden');
  ['#pwOld', '#pwNew', '#pwNew2'].forEach((s) => { $(s).value = ''; });
  $('#pwNew').dispatchEvent(new Event('input'));
  setTimeout(() => $('#pwOld').focus(), 50);
}
/* Chính sách mật khẩu (giống máy chủ): ≥ 10 ký tự, chữ hoa, chữ thường, chữ số, ký tự đặc biệt, không khoảng trắng, không chứa mã nhân viên */
const PW_MIN = 10;
function pwRules(p) {
  p = String(p || '');
  const num = String((S.user && S.user.vaeco_id) || '').replace(/^VAE0*/i, '');
  return [
    { ok: p.length >= PW_MIN, t: `Tối thiểu ${PW_MIN} ký tự` },
    { ok: /[A-Z]/.test(p), t: 'Có chữ in hoa (A–Z)' },
    { ok: /[a-z]/.test(p), t: 'Có chữ thường (a–z)' },
    { ok: /[0-9]/.test(p), t: 'Có chữ số (0–9)' },
    { ok: /[^A-Za-z0-9\s]/.test(p), t: 'Có ký tự đặc biệt: ! @ # $ % & * ? …' },
    { ok: !!p && !/\s/.test(p) && !(num.length >= 3 && p.toUpperCase().includes(num)), t: 'Không khoảng trắng, không chứa mã nhân viên' },
  ];
}
function pwPolicy(p) {
  const miss = pwRules(p).filter((r) => !r.ok);
  return miss.length ? 'Mật khẩu chưa đạt: ' + miss.map((r) => r.t.toLowerCase()).join('; ') : '';
}
/** Danh sách điều kiện hiện dưới ô mật khẩu mới, tick xanh dần khi gõ */
function bindPwRules(inputSel, boxSel) {
  const inp = $(inputSel), box = $(boxSel);
  if (!inp || !box) return;
  const draw = () => {
    const rs = pwRules(inp.value);
    box.innerHTML = rs.map((r) => `<li class="${r.ok ? 'ok' : ''}"><span aria-hidden="true">${r.ok ? '✓' : '•'}</span>${esc(r.t)}</li>`).join('');
    box.setAttribute('aria-label', `Đạt ${rs.filter((r) => r.ok).length}/${rs.length} điều kiện mật khẩu`);
  };
  inp.addEventListener('input', draw);
  draw();
}
async function changePassword(oldPw, newPw, newPw2) {
  if (newPw !== newPw2) throw new Error('Hai lần nhập mật khẩu mới không khớp');
  const p = pwPolicy(newPw);
  if (p) throw new Error(p);
  const j = await api('changePassword', { old_password: oldPw, new_password: newPw });
  S.token = j.token; S.user = fixRole(j.user);
  await saveSession();
}
async function doPwForm(e) {
  e.preventDefault();
  const m = $('#pwMsg');
  try {
    await changePassword($('#pwOld').value, $('#pwNew').value, $('#pwNew2').value);
    toast('Đã đổi mật khẩu', 'ok');
    await enterApp(true);
    PUSH.resync();
  } catch (err) { m.textContent = err.message; m.classList.remove('hidden'); }
}
async function logout() {
  await refreshCounts();
  if (S.pending > 0) {
    const ok = await confirmBox(`Còn ${S.pending} mục chưa đồng bộ. Dữ liệu vẫn được giữ trên máy và sẽ gửi khi bạn đăng nhập lại. Đăng xuất?`, 'Đăng xuất', true);
    if (!ok) return;
  }
  await Promise.race([PUSH.detach(), new Promise((r) => setTimeout(r, 3000))]); // không để việc hủy thông báo làm treo nút Đăng xuất
  S.token = null;
  await saveSession();
  showLogin('');
}
