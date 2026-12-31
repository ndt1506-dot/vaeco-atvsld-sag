/* PHÂN CÔNG (P1 toàn trung tâm · P2, P3 đội mình): lưới giống bảng chấm công – người × ngày trong tháng.
   Danh sách: Tất cả (bút SAG / ATVSLĐ) · SAG (chỉ người nhận SAG, bút +) · ATVSLĐ (chỉ P3 và P1/P2 đồng thời thuộc P3, bút +).
   Nút − : bấm vào ô đã giao để xóa phân công · ✓ lưu (v4.17.7 bỏ nút ↶). Bấm lại đúng ô vừa chọn để bỏ chọn (lỡ tay).
   Người đi làm (theo bảng mã chấm công) là phân công được; nghỉ, học, đào tạo, dạy → không. P1/P2/P4_SAG nhận SAG; ATVSLĐ chỉ cho nhóm ATVSLĐ (P3, P1/P2 thuộc P3).
   Thứ tự (v4.1): Nhóm ATVSLĐ (P3, khung tên viền đen) → Nhóm SAG (P4_SAG) → Quản lý đội (P1/P2, chỉ xem lịch); trong nhóm theo zone/tổ rồi tên A → Z.
   Lịch làm việc của mọi người (P1, P2, P3, P4_SAG) đều hiện; phần ngày rộng hơn phần tên, điện thoại thấy ít nhất 5 ngày.
   Ô ĐỎ: người đã được giao nhưng nay nghỉ / đi tăng cường / không còn trong quân số → bấm ô đỏ để chọn người thay cùng ngày. */
'use strict';

const AS = { month: null, team: null, g: null, brush: null, ops: {}, q: '', to: '', list: 'ALL', line: '' };
/** Thứ tự tổ: đội ghi zone theo zone 128 → 34 → 567 → AVI; đội khác tổ 1 → tổ 2 …; tổ khác (CB, FM-PPC …) xếp sau */
function toRank(rule, to) { const k = toKeyOf(rule, to); if (!k) return 1000; return rule === 'zone' ? ['128', '34', '567', 'AVI'].indexOf(k) : Number(k); }
const toText = (rule, k) => (k === '_' ? 'Khác' : rule === 'zone' ? 'Zone ' + k : 'Tổ ' + k);
/** ô Tổ/Zone trong lưới: "Zone" / "128" hai dòng cho gọn cột */
const toCell = (rule, to) => { const l = toLabel(rule, to); const m = l.match(/^(Zone|Tổ)\s+(.+)$/); return m ? `<span class="to-k">${m[1]}</span><b class="to-v">${esc(m[2])}</b>` : `<b class="to-v">${esc(l)}</b>`; };
/** v4.19.0: cột Tổ / Zone là vòng zone của người (đặt tay hoặc theo bảng chấm công, chưa có thì N/A); bảng chấm công ghi tổ khác thì ghi nhỏ bên dưới.
 *  P1, P2, P3 của đội bấm vòng để sửa. PVBD, PKT không có zone: giữ cách ghi tổ cũ. */
function zoneCell(team, rule, p) {
  const z = zoneOf(p.id, team, p.to);
  if (!z.v) return toCell(rule, p.to);
  const l = toLabel(rule, p.to), khac = l && !ZONES.includes(toNorm(p.to)) && toLabel(rule, z.v) !== l ? `<small class="zb-bcc" title="Bảng chấm công ghi">${esc(l)}</small>` : '';
  return canZone(team) ? `<button class="zb-btn" data-zn="${esc(p.id)}" type="button" title="${esc(zoneTip(z.v) + (z.tay ? ' (đặt tay)' : ' (theo bảng chấm công)') + ' – bấm để sửa')}">${zoneBadge(z)}</button>${khac}` : zoneBadge(z) + khac;
}
const BRUSH = { SAG: 'SAG', ATVSLD: 'ATVSLĐ', DEL: 'Xóa' };
/** P2 xếp theo chức vụ: Đội trưởng → Đội phó → Foreman → PPC → Zone manager → khác */
function cvRank(cv) { const t = fold(cv); return /doi truong/.test(t) ? 0 : /doi pho/.test(t) ? 1 : /foreman/.test(t) ? 2 : /ppc/.test(t) ? 3 : /zone/.test(t) ? 4 : 5; }
const LIST_LABEL = { ALL: 'Tất cả', SAG: 'SAG', ATVSLD: 'ATVSLĐ' };
const ICON = {
  plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  minus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/></svg>',
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  reload: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg>',
};
const GROUP_LABEL = { QL: 'Quản lý đội', ATV: 'Nhóm ATVSLĐ', SAG: 'Nhóm SAG' };
/** nhóm hiển thị: Nhóm ATVSLĐ (P3 và P1/P2 đồng thời thuộc P3) · Nhóm SAG (P4_SAG) · Quản lý đội (P1/P2) */
const grpOf = (p) => { const r = normRole(p.role) || 'P4_SAG'; if (r === 'P1' || r === 'P2') return normRole(p.atv) === 'P3' ? 'ATV' : 'QL'; return r === 'P4_SAG' ? 'SAG' : 'ATV'; };
/** khung tên: P3 (kể cả P1/P2 thuộc P3) viền đen */
const subOf = (p) => { const r = normRole(p.role) || 'P4_SAG'; return (r === 'P1' || r === 'P2') && normRole(p.atv) === 'P3' ? 'P3' : r; };
const GRP_ORDER = { ATV: 0, SAG: 1, QL: 2 };
const LINE_ORDER = { VNA: 0, LUF: 1 };

function defaultAssignTeam() {
  if (!isP1()) return myTeams().includes(AS.team) ? AS.team : S.user.team;
  const ts = (S.master.teams || []).filter((t) => t.sag || t.atvsld);
  return (ts.find((t) => t.code === S.user.team) || ts.find((t) => t.code === 'Đội 5') || ts[0] || {}).code || S.user.team;
}
/** đi tăng cường nơi khác (HC_TC, C2_1TC, TCHC, TC12H, TC12L, CTt) – ngày đó vắng ở đội này */
const awayCode = (code) => String(code || '').toUpperCase().split('+').some((t) => /^(TCHC|TC12H|TC12L|CTT)$|_?TC$/.test(t.trim()));
/** đi làm theo bảng mã chấm công (cột Làm/Nghỉ); mã chưa có trong bảng thì đoán theo dạng mã */
const workCode = (code) => {
  if (awayCode(code)) return false;
  const i = shiftInfo(code);
  if (i) return i[0] === 1;
  return String(code || '').toUpperCase().split('+').some((t) => /^(HC|HL|DL|C\d_\d+|CS_\d+|CC_\d+|OCC|OCS|TOC)$/.test(t.trim()));
};
/** nút bút đang bật: ở danh sách SAG/ATVSLĐ, nút + giao đúng nhánh đó */
const brushBr = () => (AS.brush === 'ADD' ? AS.list : AS.brush);
const opKey = (date, br, id) => `${date}|${br}|${id}`;
const pendingCount = () => Object.keys(AS.ops).length;
const needCount = () => (AS.g ? Object.keys(AS.g.need || {}).filter((k) => !(k in AS.ops)).length : 0);

RENDER.assign = async function () {
  AS.month = AS.month || ymd().slice(0, 7);
  AS.team = AS.team || defaultAssignTeam();
  const v = $('#view-assign');
  const teams = (S.master.teams || []).filter((t) => (t.sag || t.atvsld) && (isP1() || myTeams().includes(t.code)));
  const teamPick = teams.length > 1
    ? `<select class="input" id="asTeam">${teams.map((t) => `<option value="${esc(t.code)}" ${t.code === AS.team ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select>`
    : `<div class="input ro-input">${esc(teamName(AS.team))}</div>`;
  v.innerHTML = `
    <div class="ag-bar">
      <div class="ag-left">
        <label class="field"><span>Tháng</span>${dtIn('month', 'asMonth', AS.month)}</label>
        <label class="field"><span>Đội</span>${teamPick}</label>
        <label class="field ag-line hidden" id="asLineWrap"><span>Line</span><select class="input" id="asLine"></select></label>
        <label class="field ag-to" id="asToWrap"><span>Zone/Tổ</span><select class="input" id="asTo"></select></label>
        <label class="field ag-list"><span>Danh sách</span><select class="input" id="asList">${Object.keys(LIST_LABEL).map((k) => `<option value="${k}" ${AS.list === k ? 'selected' : ''}>${LIST_LABEL[k]}</option>`).join('')}</select></label>
        <label class="field ag-q"><span>Tìm</span><input class="input" type="search" id="asQ" placeholder="Tên / mã VAE" value="${esc(AS.q)}"></label>
      </div>
      <div class="ag-right" id="asTools"></div>
    </div>
    <div id="asInfo" class="ag-info small"></div>
    <div id="asGrid" class="ag-wrap"><p class="muted pad">Đang tải…</p></div>`;
  $('#asMonth').addEventListener('change', (e) => { if (!leaveOk()) { setDt(e.target, AS.month); return; } AS.month = e.target.value || ymd().slice(0, 7); loadGrid(); });
  if ($('#asTeam')) $('#asTeam').addEventListener('change', (e) => { if (!leaveOk()) { e.target.value = AS.team; return; } AS.team = e.target.value; AS.line = ''; loadGrid(); });
  $('#asQ').addEventListener('input', (e) => { AS.q = e.target.value; drawGrid(); });
  $('#asTo').addEventListener('change', (e) => { AS.to = e.target.value; drawGrid(); });
  $('#asLine').addEventListener('change', (e) => { AS.line = e.target.value; drawGrid(); });
  $('#asList').addEventListener('change', (e) => { AS.list = e.target.value; AS.brush = null; drawTools(); drawGrid(); });
  drawTools();
  loadGrid();
};

/** Nút thao tác: Tất cả → SAG, ATVSLĐ, −, ✓ · SAG/ATVSLĐ → +, −, ✓ */
function drawTools() {
  const box = $('#asTools');
  if (!box) return;
  const all = AS.list === 'ALL';
  const ib = (k, cls, icon, title) => `<button class="ib ${cls} ${AS.brush === k ? 'on' : ''}" data-brush="${k}" type="button" title="${title}" aria-label="${title}" aria-pressed="${AS.brush === k}">${ICON[icon]}</button>`;
  box.innerHTML = `
    ${all ? `<div class="brushes" role="group" aria-label="Chọn loại phân công">
      <button class="brush sag ${AS.brush === 'SAG' ? 'on' : ''}" data-brush="SAG" type="button" aria-pressed="${AS.brush === 'SAG'}">SAG</button>
      <button class="brush atv ${AS.brush === 'ATVSLD' ? 'on' : ''}" data-brush="ATVSLD" type="button" aria-pressed="${AS.brush === 'ATVSLD'}">ATVSLĐ</button>
    </div>` : ib('ADD', 'add', 'plus', `Giao ${LIST_LABEL[AS.list]} – bấm vào ô ngày đi làm`)}
    ${ib('DEL', 'del', 'minus', 'Xóa phân công – bấm vào ô đã giao')}
    <span class="ib-sep" aria-hidden="true"></span>
    <button class="ib save" id="asSave" type="button" title="Lưu phân công" aria-label="Lưu" disabled>${ICON.check}<b class="ib-n" id="asSaveN"></b></button>`;
  $$('[data-brush]', box).forEach((b) => b.addEventListener('click', () => {
    AS.brush = AS.brush === b.dataset.brush ? null : b.dataset.brush;
    $$('[data-brush]', box).forEach((x) => { x.classList.toggle('on', x.dataset.brush === AS.brush); x.setAttribute('aria-pressed', x.dataset.brush === AS.brush); });
    if ($('#asGrid')) $('#asGrid').dataset.brush = AS.brush || '';
  }));
  $('#asSave').addEventListener('click', saveGrid);
  updateSaveBtn();
}

function leaveOk() {
  const n = pendingCount();
  return !n || window.confirm(`Còn ${n} thay đổi phân công chưa lưu. Bỏ thay đổi?`);
}

async function loadGrid(fresh) {
  const box = $('#asGrid');
  if (!box) return;
  box.innerHTML = '<p class="muted pad">Đang tải…</p>';
  AS.ops = {};
  AS.scrolled = false;
  updateSaveBtn();
  const want = AS.team + '|' + AS.month;
  try {
    await cached('grid', { team: AS.team, month: AS.month }, (g) => {
      if (!$('#asGrid') || AS.team + '|' + AS.month !== want) return;
      AS.g = g;
      (g.people || []).forEach(fixRole); // máy chủ cũ còn trả P4_ATVSLD → P3
      for (const k of Object.keys(AS.ops)) if (!!g.asg[k] === AS.ops[k]) delete AS.ops[k]; // bản mới đã có đúng như đang sửa
      updateSaveBtn();
      drawInfo();
      drawGrid();
    }, { slot: 'grid', box: '#asGrid', fresh: !!fresh });
  } catch (e) {
    if (!$('#asGrid')) return;
    box.innerHTML = `<div class="empty"><b>${e.kind === 'OFFLINE' ? 'Cần có mạng để phân công' : 'Không tải được'}</b><p class="muted small">${esc(e.message)}</p></div>`;
    $('#asInfo').innerHTML = '';
  }
}

function drawInfo() {
  const g = AS.g, t = g.team_info || {}, src = g.source;
  const keys = TO_LIST[t.to_rule] || [];
  const hasOther = g.people.some((p) => !toKeyOf(t.to_rule, p.to));
  if (!keys.includes(AS.to) && AS.to !== '_') AS.to = '';
  $('#asToWrap').classList.toggle('hidden', !keys.length);
  $('#asTo').innerHTML = `<option value="">Tất cả</option>${keys.map((k) => `<option value="${k}" ${AS.to === k ? 'selected' : ''}>${toText(t.to_rule, k)}</option>`).join('')}${hasOther ? `<option value="_" ${AS.to === '_' ? 'selected' : ''}>Khác (CB, FM…)</option>` : ''}`;
  const lines = g.lines || [];
  if (!lines.includes(AS.line)) AS.line = '';
  $('#asLineWrap').classList.toggle('hidden', !lines.length);
  $('#asLine').innerHTML = `<option value="">Tất cả</option>${lines.map((l) => `<option value="${l}" ${AS.line === l ? 'selected' : ''}>${l}</option>`).join('')}`;
  $('#asInfo').innerHTML = `
    <span class="ag-chip"><b>${esc(t.name || g.team)}</b> · tháng ${g.month.slice(5)}/${g.month.slice(0, 4)} · ${g.people.length} người</span>
    ${src ? `<span class="ag-chip ${src.status === 'OK' ? 'ok' : 'warn'}">${src.status === 'OK' ? '✓' : '⚠'} Bảng chấm công ${esc(src.parity || '')}: ${esc(src.status)}${src.read_at ? ' · ' + esc(fmtTime(src.read_at)) : ''}</span>` : '<span class="ag-chip warn">⚠ Chưa đọc bảng chấm công tháng này</span>'}
    <button class="ib ghost sm" id="asReload" type="button" title="Đọc lại bảng chấm công" aria-label="Đọc lại bảng chấm công">${ICON.reload}</button>
    <span class="ag-legend"><i class="lgc sag"></i>SAG <i class="lgc atv"></i>ATVSLĐ <i class="lgc both"></i>Cả hai <i class="lgc need"></i>Cần người thay <i class="lgc off"></i>Nghỉ / không nhận</span>
    ${needCount() ? `<button class="need-bar" id="asNeed" type="button">⚠ ${needCount()} phân công cần người thay – bấm vào ô đỏ để chọn người thay</button>` : ''}`;
  const nb = $('#asNeed');
  if (nb) nb.addEventListener('click', () => { const td = $('#asGrid td.c.need'); if (td) { td.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' }); td.classList.add('flash'); setTimeout(() => td.classList.remove('flash'), 1400); } });
  $('#asReload').addEventListener('click', async (e) => {
    if (!leaveOk()) return;
    const b = e.currentTarget;
    b.disabled = true; b.classList.add('spin');
    try { const j = await api('refreshRoster', { month: AS.month }); toast(`Đã đọc lại bảng chấm công: ${j.people} người`, 'ok'); loadGrid(true); }
    catch (err) { toast(err.message, 'err'); b.disabled = false; b.classList.remove('spin'); }
  });
}

/** Trạng thái 1 ô: phân công hiện có (+ thay đổi chưa lưu) và lý do không chọn được */
function cellState(p, d, i) {
  const g = AS.g;
  const code = p.codes[i] || '';
  const has = {}, locked = {};
  ['SAG', 'ATVSLD'].forEach((br) => {
    const a = g.asg[`${d.date}|${br}|${p.id}`];
    const k = opKey(d.date, br, p.id);
    has[br] = k in AS.ops ? AS.ops[k] : !!a;
    locked[br] = !!(a && a.state !== 'todo');
  });
  const need = {};
  ['SAG', 'ATVSLD'].forEach((br) => { const r = (g.need || {})[`${d.date}|${br}|${p.id}`]; if (r && has[br] && !(opKey(d.date, br, p.id) in AS.ops)) need[br] = r; });
  let why = '', ro = false;
  if (p.gone) why = 'Không còn trong quân số đội';
  else if (d.date < g.today) why = 'Ngày đã qua';
  else if (!p.user) why = 'Chưa có tài khoản';
  else if (awayCode(code)) why = `Đi tăng cường nơi khác (${code})`;
  else if (!workCode(code)) why = `Không đi làm (${code || 'trống'}${shiftInfo(code) ? ' – ' + shiftInfo(code)[2] : ''})`;
  return { code, has, locked, why, need, ro };
}

function drawGrid() {
  const g = AS.g, box = $('#asGrid');
  if (!g || !box) return;
  const q = fold(AS.q);
  const rule = g.team_info.to_rule;
  const inList = (p) => AS.list === 'ALL' || canTake(p.role, AS.list, p.atv);
  const people = g.people.filter((p) => inList(p) && (!AS.line || p.line === AS.line) && (!q || fold(p.name + ' ' + p.id).includes(q))
      && (!AS.to || (AS.to === '_' ? !toKeyOf(rule, p.to) : toKeyOf(rule, p.to) === AS.to)))
    .sort((x, y) => { const gx = grpOf(x), gy = grpOf(y);
      return GRP_ORDER[gx] - GRP_ORDER[gy] || (LINE_ORDER[x.line] ?? 2) - (LINE_ORDER[y.line] ?? 2)
        || toOrder(rule, x.to, gx === 'QL' ? 'P2' : 'P4') - toOrder(rule, y.to, gy === 'QL' ? 'P2' : 'P4')
        || String(x.to || '').localeCompare(String(y.to || ''), 'vi', { numeric: true })
        || (gx === 'QL' ? cvRank(x.chuc_vu) - cvRank(y.chuc_vu) : 0) || nameCmp(x.name, y.name); });
  const today = g.today;
  const head = g.days.map((d) => `<th class="d ${d.dow >= 6 ? 'wkend' : ''} ${d.date === today ? 'today' : ''}" title="${DOW[d.dow]} ${fmtDate(d.date)}"><b>${DOW_S[d.dow]}</b><span>${d.date.slice(8)}</span></th>`).join('');
  const ncol = 3 + g.days.length + 2;
  let lastR = null, lastT = null, n = 0;
  const cnt = {};
  people.forEach((p) => { const r = grpOf(p); cnt[r] = (cnt[r] || 0) + 1; });
  const body = people.map((p) => {
    const r = grpOf(p), sub = subOf(p);
    let pre = '';
    let grp = '';
    if (r !== lastR) { pre = `<tr class="grp-row r-${r}"><td class="s grp-cell" colspan="3"><span class="grp-pill r-${r}">${esc(GROUP_LABEL[r] || r)}</span><span class="grp-n">${cnt[r]} người</span></td><td class="grp-fill" colspan="${ncol - 3}"></td></tr>`; lastR = r; lastT = null; }
    const tk = (p.line || '') + '|' + (toKeyOf(rule, p.to) || '_');
    if (lastT !== null && tk !== lastT) grp = ' grp';
    lastT = tk;
    const cells = g.days.map((d, i) => {
      const c = cellState(p, d, i);
      const cls = c.has.SAG && c.has.ATVSLD ? 'both' : c.has.SAG ? 'sag' : c.has.ATVSLD ? 'atv' : '';
      const dirty = ['SAG', 'ATVSLD'].some((br) => opKey(d.date, br, p.id) in AS.ops);
      const nd = Object.keys(c.need);
      const st = c.code ? shiftText(c.code) : '';
      const tip = `${p.name} · ${DOW[d.dow]} ${fmtDate(d.date)} · ${c.code || 'trống'}${st ? ' ' + st : ''}${c.has.SAG ? ' · SAG' : ''}${c.has.ATVSLD ? ' · ATVSLĐ' : ''}${nd.length ? ' · CẦN NGƯỜI THAY: ' + nd.map((b) => BRUSH[b] + ' – ' + c.need[b]).join('; ') + ' (bấm để chọn người thay)' : c.why ? ' · ' + c.why : ''}`;
      return `<td class="c ${cls} ${nd.length ? 'need' : ''} ${c.why ? (c.ro ? 'ro' : 'off') : ''} ${dirty ? 'dirty' : ''} ${d.date === today ? 'today' : ''} ${c.locked.SAG || c.locked.ATVSLD ? 'lock' : ''}" data-i="${i}" data-tip="${esc(st)}" title="${esc(tip)}">${esc(c.code)}</td>`;
    }).join('');
    n++;
    return `${pre}<tr class="pr g-${r} r-${esc(p.role || 'P4_SAG')}${grp}" data-id="${esc(p.id)}"><td class="s n">${n}</td><td class="s nm" title="${esc(p.name + ' · ' + p.id + (p.total !== '' && p.total !== undefined ? ' · công ' + p.total : '') + (Number(p.lack) > 0 ? ' · thiếu ' + p.lack : ''))}"><span class="nm-box r-${esc(sub)}">${esc(p.name)}</span><small class="id-mini">${esc(p.id)}</small>${p.line && g.lines && g.lines.length ? ` <small class="ln-mini">${esc(p.line)}</small>` : ''}${p.chuc_vu ? `<small class="cv-mini">${esc(p.chuc_vu)}</small>` : ''}${p.temp ? ` <small class="tc-mini" title="Quân số tạm thời – đội gốc ${esc(teamName(p.home))} (bảng chấm công đội gốc ghi 0)">Tạm thời · ${esc(teamName(p.home))}</small>` : ''}${p.gone ? ' <small class="tc-mini gone" title="Không còn trong bảng chấm công của đội – phân công của người này cần thay">Không còn trong quân số</small>' : ''}${p.part ? ` <small class="tc-mini part" title="Chỉ làm ở đội này một phần tháng – nay ở ${esc(teamName(p.cur))}">Một phần tháng · nay ${esc(teamName(p.cur))}</small>` : ''}</td><td class="s to">${zoneCell(AS.team, rule, p)}</td>${cells}
      <td class="s num">${p.total === '' || p.total === undefined ? '' : esc(p.total)}</td><td class="s num ${Number(p.lack) > 0 ? 'bad' : ''}">${p.lack === '' || p.lack === undefined ? '' : esc(p.lack)}</td></tr>`;
  }).join('');
  box.dataset.brush = AS.brush || '';
  box.innerHTML = people.length ? `<table class="ag">
    <thead><tr><th class="s n">#</th><th class="s nm">Họ và Tên</th><th class="s to">Tổ / Zone</th>${head}
      <th class="s num" title="Tổng công ước tính">Công</th><th class="s num" title="Số công còn thiếu (ước tính)">Thiếu</th></tr></thead>
    <tbody>${body}</tbody></table>` : `<div class="empty"><b>Không có ai</b><p class="muted small">${AS.q ? 'Không khớp tìm kiếm.' : AS.list !== 'ALL' ? 'Đội chưa có ai trong danh sách ' + LIST_LABEL[AS.list] + '.' : 'Đội chưa có người trong bảng chấm công tháng này.'}</p></div>`;
  const tc = $('th.today', box);
  if (tc && !AS.scrolled) { AS.scrolled = true; const st = $('thead .s.to', box); box.scrollLeft = Math.max(0, tc.offsetLeft - (st ? st.offsetLeft + st.offsetWidth : 300) - 2 * tc.offsetWidth); }
  $('tbody', box) && $('tbody', box).addEventListener('click', onCellClick);
  $$('[data-zn]', box).forEach((b) => b.addEventListener('click', (e) => {
    e.stopPropagation();
    const p = g.people.find((x) => x.id === b.dataset.zn);
    if (p) openZone({ id: p.id, name: p.name, team: AS.team, to: p.to }, () => { const x = box.scrollLeft, y = box.scrollTop; drawGrid(); box.scrollLeft = x; box.scrollTop = y; });
  }));
}

function onCellClick(e) {
  const td = e.target.closest('td.c');
  if (!td) return;
  const id = td.parentElement.dataset.id;
  if (!id) return;
  const i = Number(td.dataset.i);
  const p = AS.g.people.find((x) => x.id === id), d = AS.g.days[i];
  const c0 = cellState(p, d, i);
  const nd = Object.keys(c0.need);
  if (nd.length && AS.brush !== 'DEL') { openReplace(p, d, nd.length === 1 || !brushBr() || !c0.need[brushBr()] ? nd[0] : brushBr()); return; }
  if (!AS.brush) { toast(AS.list === 'ALL' ? 'Bấm SAG hoặc ATVSLĐ trước để chọn loại phân công' : 'Bấm nút + trước để giao ' + LIST_LABEL[AS.list], 'warn'); return; }
  if (AS.brush === 'DEL') { eraseCell(td, p, d, i); return; }
  const c = c0;
  const br = brushBr();
  if (!c.has[br] && !c.why && !canTake(p.role, br, p.atv)) { toast(`${p.name} (${p.role || 'P4_SAG'}) không thuộc nhóm ATVSLĐ – chỉ nhận SAG`, 'warn'); return; }
  const k = opKey(d.date, br, id);
  const orig = !!AS.g.asg[`${d.date}|${br}|${id}`];
  const next = !c.has[br];
  if (next && c.why) { toast(`${p.name}: ${c.why}`, 'warn'); return; }
  if (!next && c.locked[br]) { toast(`${p.name} đã bắt đầu chấm ${BRUSH[br]} ngày ${fmtDate(d.date)} – không bỏ được`, 'warn'); return; }
  if (!next && d.date < AS.g.today) { toast('Ngày đã qua – không sửa được', 'warn'); return; }
  if (next === orig) delete AS.ops[k]; else AS.ops[k] = next;
  paintCell(td, p, d, i);
  updateSaveBtn();
}
function paintCell(td, p, d, i) {
  const nc = cellState(p, d, i);
  td.classList.remove('sag', 'atv', 'both');
  const cls = nc.has.SAG && nc.has.ATVSLD ? 'both' : nc.has.SAG ? 'sag' : nc.has.ATVSLD ? 'atv' : '';
  if (cls) td.classList.add(cls);
  td.classList.toggle('need', Object.keys(nc.need).length > 0);
  td.classList.toggle('dirty', ['SAG', 'ATVSLD'].some((b) => opKey(d.date, b, p.id) in AS.ops));
}
/** Cục tẩy: xóa mọi phân công trong ô (bấm lại để hoàn tác ô đó) */
function eraseCell(td, p, d, i) {
  const c = cellState(p, d, i);
  const brs = ['SAG', 'ATVSLD'];
  const pendingDel = brs.filter((br) => AS.ops[opKey(d.date, br, p.id)] === false);
  if (pendingDel.length) { pendingDel.forEach((br) => delete AS.ops[opKey(d.date, br, p.id)]); paintCell(td, p, d, i); updateSaveBtn(); return; }
  const on = brs.filter((br) => c.has[br]);
  if (!on.length) { toast('Ô này chưa có phân công để xóa', 'warn'); return; }
  if (d.date < AS.g.today) { toast('Ngày đã qua – không sửa được', 'warn'); return; }
  const blocked = on.filter((br) => c.locked[br]);
  on.forEach((br) => {
    if (c.locked[br]) return;
    const k = opKey(d.date, br, p.id);
    if (AS.g.asg[`${d.date}|${br}|${p.id}`]) AS.ops[k] = false; else delete AS.ops[k];
  });
  if (blocked.length) toast(`${p.name} đã bắt đầu chấm ${blocked.map((b) => BRUSH[b]).join(', ')} – không xóa được`, 'warn');
  paintCell(td, p, d, i);
  updateSaveBtn();
}
/** Ô đỏ: chọn người thay cùng ngày (người đi làm, đúng tổ/zone trực, có tài khoản, chưa nhận nhánh này ngày đó) */
function openReplace(from, d, br) {
  const g = AS.g, i = g.days.indexOf(d);
  const reason = g.need[`${d.date}|${br}|${from.id}`] || '';
  const cands = g.people.filter((p) => p.id !== from.id && !p.gone).map((p) => ({ p, c: cellState(p, d, i) }))
    .filter((x) => !x.c.why && !x.c.has[br] && canTake(x.p.role, br, x.p.atv))
    .sort((a, b) => personCmp((q) => ({ role: q.role, team: g.team, to: q.to, name: q.name }))(a.p, b.p));
  const other = br === 'SAG' ? 'ATVSLD' : 'SAG';
  openSheet({
    title: `Chọn người thay – ${BRUSH[br]} ${DOW[d.dow]} ${fmtDate(d.date)}`,
    meta: `${from.name} (${from.id}): ${reason}. Chọn một người đi làm ngày này để thay.`,
    body: cands.length ? `<div class="rp-list">${cands.map((x) => `<button class="rp-item" type="button" data-id="${esc(x.p.id)}">
        <b>${esc(x.p.name)}</b><span class="muted small">${esc(x.p.id)} · ${esc(toLabel(g.team_info.to_rule, x.p.to) || '—')} · ${esc(x.c.code)}${x.c.has[other] ? ' · đã có ' + BRUSH[other] : ''}${x.c.code ? ' ' + esc(shiftText(x.c.code)) : ''} · ${esc(ROLE_SHORT[x.p.role] || x.p.role || '')}</span></button>`).join('')}</div>`
      : `<div class="empty"><b>Không có ai thay được</b><p class="muted small">Ngày này không còn ai đi làm, thuộc danh sách ${BRUSH[br]} và có tài khoản. Có thể xóa phân công bằng nút −.</p></div>`,
    foot: '<button class="btn ghost" type="button" data-x>Đóng</button>',
  });
  $('#sheetFoot [data-x]').addEventListener('click', closeSheet);
  $$('#sheetBody .rp-item').forEach((b) => b.addEventListener('click', async () => {
    const to = g.people.find((p) => p.id === b.dataset.id);
    $$('#sheetBody .rp-item').forEach((x) => { x.disabled = true; });
    b.classList.add('busy');
    try {
      const j = await api('replaceAssign', { team: AS.team, date: d.date, branch: br, from: from.id, to: to.id });
      closeSheet();
      toast(`Đã thay ${from.name} bằng ${to.name} (${BRUSH[br]} ${fmtDate(d.date)})${j.push && j.push.sent ? ' · đã báo người mới' : ''}`, 'ok');
      await loadGrid(true);
    } catch (e) { toast(e.message, 'err'); $$('#sheetBody .rp-item').forEach((x) => { x.disabled = false; }); b.classList.remove('busy'); }
  }));
}
function updateSaveBtn() {
  const b = $('#asSave');
  if (!b) return;
  const n = pendingCount();
  b.disabled = !n;
  const c = $('#asSaveN');
  if (c) c.textContent = n ? String(n) : '';
  b.title = n ? `Lưu ${n} thay đổi` : 'Lưu phân công';
}

async function saveGrid() {
  const ops = Object.entries(AS.ops).map(([k, on]) => { const [date, branch, id] = k.split('|'); return { date, branch, id, on }; });
  if (!ops.length) return;
  const b = $('#asSave');
  b.disabled = true; b.classList.add('busy');
  try {
    const j = await api('saveAssign', { team: AS.team, ops });
    const errs = j.errors || [];
    toast(`Đã lưu ${j.changed} thay đổi${j.push && j.push.sent ? ` · gửi ${j.push.sent} thông báo` : ''}${errs.length ? ` · ${errs.length} không lưu được: ${errs[0]}` : ''}`, errs.length ? 'warn' : 'ok');
    await loadGrid(true);
    if (j.changed) pullMaster(false);
  } catch (e) { toast(e.message, 'err'); updateSaveBtn(); }
  finally { if ($('#asSave')) $('#asSave').classList.remove('busy'); }
}
window.addEventListener('beforeunload', (e) => { if (S.view === 'assign' && pendingCount()) { e.preventDefault(); e.returnValue = ''; } });
