/* core/dieu_huong.js – Điều hướng theo vai trò (VIEWS, go) và hiệu ứng thanh điều hướng. (tách từ core.js, v4.2) */
'use strict';

/* ---------- điều hướng theo vai trò ---------- */
const NAV = [
  { v: 'info', label: 'Thông tin chung', short: 'Thông tin', icon: 'home', roles: ROLES },
  { v: 'assign', label: 'Phân công', short: 'Phân công', icon: 'users', roles: ['P1', 'P2', 'P3'] },
  { v: 'deploy', label: 'Triển khai', short: 'Triển khai', icon: 'check', roles: ROLES },
  { v: 'lookup', label: 'Tra cứu', short: 'Tra cứu', icon: 'search', roles: ROLES },
  { v: 'stats', label: 'Thống kê', short: 'Thống kê', icon: 'chart', roles: ROLES },
  { v: 'admin', label: 'Quản trị', short: 'Quản trị', icon: 'gear', roles: ['P1', 'P2'] },
  { v: 'lich', label: 'Nạp phân lịch', short: 'Phân lịch', icon: 'upload', roles: ['P1'], p0: true }, // chỉ P0; máy chủ cũng chặn (01_http.gs)
  { v: 'account', label: 'Tài khoản', short: 'Tài khoản', icon: 'user', roles: ROLES },
];
const ICONS = {
  home: '<path d="M3 11 12 4l9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
  check: '<rect x="4" y="3" width="16" height="18" rx="3"/><path d="m8 12 2.5 2.5L16 9"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.8c1.8.7 3 2.4 3.5 5.2"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4.2-6 8-6s7 2 8 6"/>',
  upload: '<path d="M12 15V4M8 8l4-4 4 4"/><path d="M4 14v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>',
  more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
  sync: '<path d="M20 12a8 8 0 0 1-14.3 4.9M4 12A8 8 0 0 1 18.3 7.1"/><path d="M18.5 3v4.5H14M5.5 21v-4.5H10"/>',
  out: '<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10"/>',
  cam: '<path d="M3 8.5A2.5 2.5 0 0 1 5.5 6h1.6l1.4-2h7l1.4 2h1.6A2.5 2.5 0 0 1 21 8.5v9a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z"/><circle cx="12" cy="13" r="3.8"/>',
};
const icon = (n) => `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${ICONS[n]}</svg>`;

function navItems() { return S.user ? NAV.filter((n) => n.roles.includes(S.user.role) && (!n.p0 || S.user.p0 === true)) : []; }
const defaultView = () => (isP4() ? 'deploy' : 'info');
/** v4.1 – thanh dưới (điện thoại): 2 mục · CHỤP ẢNH ở chính giữa · 2 mục (mục cuối là "Thêm" nếu còn mục khác) */
function navSplit() {
  const items = navItems();
  const pref = ['info', 'assign', 'deploy', 'lookup', 'stats', 'admin', 'lich', 'account'];
  const ord = items.slice().sort((a, b) => pref.indexOf(a.v) - pref.indexOf(b.v));
  const main = ord.length <= 4 ? ord : ord.slice(0, 3);
  return { main, rest: ord.filter((n) => !main.includes(n)) };
}
function renderNav() {
  if (!S.user) return;
  const items = navItems();
  const camLabel = 'Chụp ảnh nhanh';
  $('#sideNav').innerHTML = items.map((n) => `<button class="sn ${S.view === n.v ? 'active' : ''}" data-view="${n.v}" type="button">${icon(n.icon)}<span>${n.label}</span></button>`).join('')
    + `<button class="sn cam" data-cam="1" type="button" title="Chụp ảnh báo finding nhanh">${icon('cam')}<span>${camLabel}</span></button>`
    + `<div class="sn-foot">${esc(S.user.vaeco_id)} · ${esc(S.user.role)}<br>Phiên bản ${APP_VERSION}</div>`;
  const { main, rest } = navSplit();
  const restActive = rest.some((n) => n.v === S.view);
  const tab = (n) => `<button class="tab ${S.view === n.v ? 'active' : ''}" data-view="${n.v}" type="button">${icon(n.icon)}<span>${n.short}</span></button>`;
  const right = main.slice(2).map(tab).join('') + (rest.length ? `<button class="tab ${restActive ? 'active' : ''}" data-more="1" type="button">${icon('more')}<span>Thêm</span></button>` : '');
  $('#tabBar').innerHTML = main.slice(0, 2).map(tab).join('')
    + `<button class="tab cam" data-cam="1" type="button" aria-label="${camLabel} – báo finding"><span class="cam-ring">${icon('cam')}</span><span class="cam-lbl">Chụp ảnh</span></button>`
    + right;
  $('#tabBar').style.setProperty('--tabs', main.length + 1 + (rest.length ? 1 : 0));
  const u = S.user;
  $('#meBtn').textContent = firstName(u.full_name || u.vaeco_id).charAt(0).toUpperCase();
  $('#meBtn').title = `${u.full_name} · ${u.role}`;
  $('#tbTeam').textContent = `${teamName(u.team)}${u.to ? ' · ' + toLabel(teamInfo(u.team).to_rule, u.to) : ''}`;
  if (typeof renderCamFab === 'function') renderCamFab();
  fireflies($('#sideNav'), 9);
  fireflies($('#tabBar'), 4);
}

/* ---------- đom đóm trên thanh điều hướng: đốm sáng lượn chậm, chớp sáng rồi tắt, có vệt đuôi mờ ---------- */
const FF = { layers: [], raf: 0, last: 0, io: null };
/** bay = true (ô tên đội ở lịch, v4.16.2): đốm bay nhanh hơn, lượn ngẫu nhiên trong khối, kéo vệt dài thấy rõ */
function fireflies(host, count, bay) {
  if (!host) return;
  FF.layers = FF.layers.filter((x) => x.host.isConnected); // lịch vẽ lại thì bỏ các ô cũ
  let L = FF.layers.find((x) => x.host === host);
  if (!L) { L = { host, cv: document.createElement('canvas'), bugs: [] }; L.cv.className = 'ff'; L.cv.setAttribute('aria-hidden', 'true'); FF.layers.push(L); }
  if (L.cv.parentNode !== host) host.prepend(L.cv); // renderNav viết lại nội dung → gắn lại canvas
  if (bay && !L.bay) {
    L.bay = true;
    L.bugs = Array.from({ length: count }, () => ({
      x: 0.12 + Math.random() * 0.76, y: 0.12 + Math.random() * 0.76, a: Math.random() * 6.28, sp: 13 + Math.random() * 13, turn: 0,
      ph: Math.random() * 6.28, rate: 0.9 + Math.random() * 1.1, r: 0.9 + Math.random() * 0.6, warm: Math.random() < 0.35, tail: [], len: 18 + Math.round(Math.random() * 14),
    }));
    if (window.IntersectionObserver) { // ô nằm ngoài màn hình thì không vẽ, đỡ tốn pin
      FF.io = FF.io || new IntersectionObserver((es) => es.forEach((e) => { const x = FF.layers.find((l) => l.host === e.target); if (x) x.off = !e.isIntersecting; else FF.io.unobserve(e.target); }));
      FF.io.observe(host);
    }
  } else if (L.bugs.length !== count) {
    L.bugs = Array.from({ length: count }, () => ({
      x: Math.random(), y: Math.random(), a: Math.random() * 6.28, sp: 2.5 + Math.random() * 4,
      turn: (Math.random() - 0.5) * 1.1, ph: Math.random() * 6.28, rate: 0.22 + Math.random() * 0.3,
      r: 0.9 + Math.random() * 1.1, warm: Math.random() < 0.3, tail: [],
    }));
  }
  if (!FF.raf) FF.raf = requestAnimationFrame(ffTick);
}
function ffTick(t) {
  FF.raf = 0;
  const still = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const dt = Math.min(0.05, FF.last ? (t - FF.last) / 1000 : 0.016);
  FF.last = t;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  let any = false;
  for (const L of FF.layers) {
    const w = L.host.clientWidth, h = L.host.clientHeight;
    if (!w || !h || !L.cv.isConnected) continue;
    any = true;
    if (L.off && !still) continue;
    const cw = Math.round(w * dpr), ch = Math.round(h * dpr);
    if (L.cv.width !== cw || L.cv.height !== ch) { L.cv.width = cw; L.cv.height = ch; }
    const g = L.cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    g.globalCompositeOperation = 'lighter';
    if (L.bay) { // bo góc ngay trong canvas: bo bằng CSS (overflow + border-radius) thì Chrome điện thoại vẽ đen góc bảng
      g.save(); g.beginPath();
      if (g.roundRect) g.roundRect(0, 0, w, h, 10); else g.rect(0, 0, w, h);
      g.clip();
      L.bugs.forEach((b) => ffBay(g, b, w, h, t, dt, still));
      g.restore(); continue;
    }
    for (const b of L.bugs) {
      let x = b.x * w, y = b.y * h;
      if (!still) {
        b.a += Math.sin(t / 1000 * b.rate + b.ph) * b.turn * dt; // lượn vòng nhẹ
        x += Math.cos(b.a) * b.sp * dt;
        y += Math.sin(b.a) * b.sp * dt - 1.2 * dt; // hơi bay lên
        if (x < -10) x = w + 10; else if (x > w + 10) x = -10;
        if (y < -10) y = h + 10; else if (y > h + 10) y = -10;
        b.x = x / w; b.y = y / h;
        b.tail.push([x, y]);
        if (b.tail.length > 22) b.tail.shift();
      }
      const blink = Math.pow(Math.max(0, Math.sin(t / 1000 * b.rate * 1.3 + b.ph)), 3); // chớp sáng rồi tắt
      const lum = still ? 0.5 : 0.06 + 0.8 * blink;
      const col = b.warm ? '255, 222, 150' : '196, 236, 248';
      if (b.tail.length > 2 && lum > 0.25) { // vệt đuôi mờ
        g.beginPath();
        let started = false;
        for (const [tx, ty] of b.tail) {
          if (Math.abs(tx - x) > w / 2 || Math.abs(ty - y) > h / 2) { started = false; continue; }
          if (!started) { g.moveTo(tx, ty); started = true; } else g.lineTo(tx, ty);
        }
        g.strokeStyle = `rgba(${col}, ${(0.25 * lum).toFixed(3)})`;
        g.lineWidth = b.r; g.lineCap = 'round'; g.stroke();
      }
      const R = b.r * (4 + 5 * lum);
      const gr = g.createRadialGradient(x, y, 0, x, y, R);
      gr.addColorStop(0, `rgba(${col}, ${(0.95 * lum).toFixed(3)})`);
      gr.addColorStop(0.25, `rgba(${col}, ${(0.45 * lum).toFixed(3)})`);
      gr.addColorStop(1, `rgba(${col}, 0)`);
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, R, 0, 6.2832); g.fill();
      g.fillStyle = `rgba(255, 255, 255, ${(0.9 * lum).toFixed(3)})`; g.beginPath(); g.arc(x, y, b.r * 0.6, 0, 6.2832); g.fill();
    }
  }
  if (any && !still) FF.raf = requestAnimationFrame(ffTick);
}
/** Một đốm bay ngẫu nhiên: đổi hướng dần dần, gần mép thì quay vào, vệt sau đuôi mờ dần */
function ffBay(g, b, w, h, t, dt, still) {
  let x = b.x * w, y = b.y * h;
  if (!still) {
    b.turn = Math.max(-1.7, Math.min(1.7, b.turn + (Math.random() - 0.5) * 14 * dt));
    b.a += b.turn * dt;
    const m = Math.min(14, w * 0.15, h * 0.2);
    const vx = x < m ? 1 : x > w - m ? -1 : 0, vy = y < m ? 1 : y > h - m ? -1 : 0;
    if (vx || vy) { const d = Math.atan2(vy, vx) - b.a; b.a += Math.max(-1, Math.min(1, 3 * Math.atan2(Math.sin(d), Math.cos(d)))) * 2.6 * dt; }
    x = Math.max(-4, Math.min(w + 4, x + Math.cos(b.a) * b.sp * dt));
    y = Math.max(-4, Math.min(h + 4, y + Math.sin(b.a) * b.sp * dt));
    b.x = x / w; b.y = y / h;
    const l = b.tail[b.tail.length - 1];
    if (!l || Math.hypot(x - l[0], y - l[1]) > 1.3) { b.tail.push([x, y]); if (b.tail.length > b.len) b.tail.shift(); }
  }
  const lum = still ? 0.7 : 0.72 + 0.28 * Math.sin(t / 1000 * b.rate + b.ph);
  const col = b.warm ? '255, 222, 150' : '196, 236, 248';
  if (b.tail.length > 1) {
    const [x0, y0] = b.tail[0];
    const v = g.createLinearGradient(x0, y0, x, y);
    v.addColorStop(0, `rgba(${col}, 0)`);
    v.addColorStop(1, `rgba(${col}, ${(0.75 * lum).toFixed(3)})`);
    g.beginPath(); g.moveTo(x0, y0);
    b.tail.forEach((p) => g.lineTo(p[0], p[1]));
    g.lineTo(x, y);
    g.strokeStyle = v; g.lineWidth = b.r * 1.3; g.lineCap = 'round'; g.lineJoin = 'round'; g.stroke();
  }
  const R = b.r * 6.5;
  const q = g.createRadialGradient(x, y, 0, x, y, R);
  q.addColorStop(0, `rgba(${col}, ${(0.95 * lum).toFixed(3)})`);
  q.addColorStop(0.25, `rgba(${col}, ${(0.4 * lum).toFixed(3)})`);
  q.addColorStop(1, `rgba(${col}, 0)`);
  g.fillStyle = q; g.beginPath(); g.arc(x, y, R, 0, 6.2832); g.fill();
  g.fillStyle = `rgba(255, 255, 255, ${lum.toFixed(3)})`; g.beginPath(); g.arc(x, y, b.r * 0.8, 0, 6.2832); g.fill();
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && FF.layers.length && !FF.raf) FF.raf = requestAnimationFrame(ffTick); });

function openMoreMenu() {
  const { rest } = navSplit();
  openSheet({
    title: 'Thêm', body: `<div class="menu-list">${rest.map((n) => `<button class="menu-item" data-view="${n.v}" type="button">${icon(n.icon)}<span>${n.label}</span></button>`).join('')}
      <button class="menu-item" id="menuSync" type="button">${icon('sync')}<span>Đồng bộ ngay</span></button>
      <button class="menu-item ${WEB_DOI.on ? '' : 'danger'}" id="menuLogout" type="button">${icon('out')}<span>${WEB_DOI.on ? 'Về web Squad 5' : 'Đăng xuất'}</span></button></div>`,
  });
  $$('#sheetBody [data-view]').forEach((b) => b.addEventListener('click', () => { closeSheet(); go(b.dataset.view); }));
  $('#menuSync').addEventListener('click', () => { closeSheet(); syncNow(true); });
  $('#menuLogout').addEventListener('click', () => { closeSheet(); logout(); });
}

const RENDER = {};
function go(view, opt = {}) {
  if (HNAV.skip && opt.hist !== false) { HNAV.queued = view; return; } // chờ bảng trượt đóng xong trong lịch sử
  if (!navItems().some((n) => n.v === view)) view = defaultView();
  if (opt.hist !== false && appOpen()) {
    const st = history.state || {};
    if (st.v === view && !st.sheet) history.replaceState({ v: view }, '', '#' + view);
    else history.pushState({ v: view }, '', '#' + view);
  }
  S.view = view;
  micEnd(true); // rời màn → tắt micro
  $$('.view').forEach((v) => v.classList.toggle('active', v.id === 'view-' + view));
  renderNav();
  window.scrollTo({ top: 0 });
  if (RENDER[view]) RENDER[view]();
}
function rerender() { if (S.user && RENDER[S.view]) RENDER[S.view](true); }
