/* core/tai_khoan.js – Màn Tài khoản, xuất CSV, thẻ trạng thái phiếu dùng chung. (tách từ core.js, v4.2) */
'use strict';

/* ---------- TÀI KHOẢN ---------- */
RENDER.account = async function () {
  const u = S.user;
  let usage = '';
  try { if (navigator.storage && navigator.storage.estimate) { const e = await navigator.storage.estimate(); usage = `${(e.usage / 1048576).toFixed(1)} MB`; } } catch (e) { /* bỏ qua */ }
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  $('#view-account').innerHTML = `
    <div class="page-head"><h1>Tài khoản</h1></div>
    <div class="grid-2">
      <div class="card">
        <div class="profile">
          <div class="avatar lg">${esc(firstName(u.full_name).charAt(0))}</div>
          <div><h3>${esc(u.full_name)}</h3>
            <div class="muted">${esc(u.vaeco_id)} · ${esc(teamName(u.team))}${u.to ? ' · ' + esc(toLabel(teamInfo(u.team).to_rule, u.to)) : ''}${u.job_title ? ' · ' + esc(u.job_title) : ''}</div>
            <span class="role-pill r-${esc(u.role)}">${esc(ROLE_LABEL[u.role] || u.role)}</span>${u.chuc_vu ? `<span class="muted small"> · ${esc(u.chuc_vu)}</span>` : ''}
            <p class="small muted">${esc(ROLE_DESC[u.role] || '')}</p></div>
        </div>
        <button class="btn ghost block" id="accPwToggle" type="button" aria-expanded="false">Đổi mật khẩu</button>
        <form id="accPw" class="hidden pw-box" novalidate>
          <label class="field"><span>Mật khẩu hiện tại</span><input class="input" type="password" id="apOld" autocomplete="current-password"></label>
          <label class="field"><span>Mật khẩu mới</span><input class="input" type="password" id="apNew" autocomplete="new-password"></label>
          <label class="field"><span>Nhập lại mật khẩu mới</span><input class="input" type="password" id="apNew2" autocomplete="new-password"></label>
          <button class="btn primary block" type="submit">Lưu mật khẩu</button>
        </form>
      </div>
      <div class="card" id="pushCard"></div>
      <div class="card" id="ngheCard"></div>
      <div class="card">
        <h3>Đồng bộ</h3>
        <div class="kv">
          <div><span>Chờ gửi</span><b>${S.pending}</b></div>
          <div><span>Lỗi</span><b class="${S.errors ? 'bad' : ''}">${S.errors}</b></div>
          <div><span>Lần gửi cuối</span><b>${S.meta.last_sync ? fmtTime(S.meta.last_sync) : '—'}</b></div>
          <div><span>Danh mục</span><b>${S.master.pulled_at ? fmtTime(S.master.pulled_at) : '—'}</b></div>
          <div><span>Bộ nhớ app</span><b>${usage || '—'}</b></div>
          <div><span>Máy chủ</span><b>${apiUrl() ? 'Đã cấu hình' : 'Chưa có'}</b></div>
        </div>
        <div class="row-btns">
          <button class="btn primary" id="accSync" type="button">Đồng bộ ngay</button>
          <button class="btn outline" id="accPull" type="button">Tải lại danh mục</button>
          <button class="btn ghost" id="accClean" type="button">Dọn dữ liệu cũ đã gửi</button>
        </div>
      </div>
      <div class="card">
        <h3>${WEB_DOI.on ? 'Chạy trong web Squad 5' : 'Cài như ứng dụng'}</h3>
        ${WEB_DOI.on ? '<p>Đăng nhập, đăng xuất và cài app đều làm ở web Squad 5.</p>'
    : standalone ? '<p class="ok-text">✓ Đang chạy ở chế độ ứng dụng.</p>'
    : isIOS ? '<p>iPhone/iPad (Safari): bấm <b>Chia sẻ</b> → <b>Thêm vào MH chính</b>.</p>'
      : S.installEvt ? '<button class="btn primary" id="accInstall" type="button">Cài đặt ứng dụng</button>'
        : '<p>Android (Chrome): menu <b>⋮</b> → <b>Cài đặt ứng dụng</b>.</p>'}
        <p class="small muted">${WEB_DOI.on ? 'App' : 'Sau khi cài, app'} mở được cả khi mất mạng. Đăng nhập lần đầu cần có mạng; phiên đăng nhập dùng offline tối đa 30 ngày.</p>
        <button class="btn ${WEB_DOI.on ? 'outline' : 'danger-outline'} block" id="accLogout" type="button">${WEB_DOI.on ? '‹ Về web Squad 5' : 'Đăng xuất'}</button>
        <p class="small muted center">Phiên bản ${APP_VERSION}</p>
      </div>
    </div>
    <p class="support-line">Liên hệ kỹ thuật <b>Squad 5</b> – Phạm Tiến Dũng VAE03668 – Nguyễn Đức Thắng VAE04324 – Bạch Đăng Quang VAE04128</p>`;
  renderPushCard($('#pushCard'));
  renderNgheCard($('#ngheCard'));
  $('#accPwToggle').addEventListener('click', (e) => {
    const f = $('#accPw'); const open = f.classList.toggle('hidden') === false;
    e.currentTarget.setAttribute('aria-expanded', open); e.currentTarget.textContent = open ? 'Ẩn đổi mật khẩu' : 'Đổi mật khẩu';
    if (open) $('#apOld').focus();
  });
  $('#accPw').addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await changePassword($('#apOld').value, $('#apNew').value, $('#apNew2').value); toast('Đã đổi mật khẩu', 'ok'); RENDER.account(); } catch (err) { toast(err.message, 'err'); }
  });
  $('#accSync').addEventListener('click', () => syncNow(true));
  $('#accPull').addEventListener('click', () => pullMaster(true));
  $('#accClean').addEventListener('click', async () => { const n = await cleanupLocal(); toast(`Đã dọn ${n} phiếu cũ đã đồng bộ`, 'ok'); RENDER.account(); });
  $('#accLogout').addEventListener('click', logout);
  const ib = $('#accInstall');
  if (ib) ib.addEventListener('click', () => { S.installEvt.prompt(); S.installEvt = null; });
};

/* ---------- CSV ---------- */
function downloadCsv(name, cols, rows) {
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = '﻿' + [cols.map((c) => q(c[1])).join(','), ...rows.map((r) => cols.map((c) => q(typeof c[0] === 'function' ? c[0](r) : r[c[0]])).join(','))].join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}

/* ---------- thẻ trạng thái phiếu (dùng chung) ---------- */
const STATE = {
  todo: { cls: 'st-todo', label: 'Chưa làm' },
  doing: { cls: 'st-doing', label: 'Đang làm' },
  good: { cls: 'st-good', label: 'All good' },
  finding: { cls: 'st-finding', label: 'Finding' },
};
function stateText(a) {
  if (a.state === 'good') return 'All good';
  if (a.state === 'finding') return `${a.finding} finding${a.open_findings ? ` · ${a.open_findings} đang mở` : ' · đã khắc phục'}${a.status === 'submitted' ? '' : ' · chưa nộp'}`;
  if (a.state === 'doing') return `Đang làm ${a.done}/${a.total || '?'}${a.finding ? ` · ${a.finding} finding` : ''}`;
  return 'Chưa làm';
}
