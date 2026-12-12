/* PHÂN CÔNG (P1/P2): lưới giống bảng chấm công – người × ngày trong tháng.
   Bấm nút SAG (xanh lá) hoặc ATVSLĐ (xám) để chọn "bút", bấm vào ô để giao / bỏ giao, rồi Lưu. */
'use strict';

const AS = { month: null, team: null, g: null, brush: null, ops: {}, q: '', to: '' };
const ROLE_RANK = { P1: 0, P2: 1, P3: 2 };
/** Thứ tự tổ: Đội 5 theo zone 128 → 34 → 567 → AVI; đội khác tổ 1 → tổ 2 …; tổ khác (CB, FM-PPC …) xếp sau */
function toRank(rule, to) { const k = toKeyOf(rule, to); if (!k) return 1000; return rule === 'zone' ? ['128', '34', '567', 'AVI'].indexOf(k) : Number(k); }
const toText = (rule, k) => (k === '_' ? 'Khác' : rule === 'zone' ? 'Zone ' + k : 'Tổ ' + k);
const BRUSH = { SAG: 'SAG', ATVSLD: 'ATVSLĐ' };

function defaultAssignTeam() {
  if (!isP1()) return S.user.team;
  const ts = (S.master.teams || []).filter((t) => t.sag || t.atvsld);
  return (ts.find((t) => t.code === S.user.team) || ts.find((t) => t.code === 'Đội 5') || ts[0] || {}).code || S.user.team;
}
/** đi tăng cường nơi khác (HC_TC, C2_1TC, TCHC, TC12H, TC12L, CTt) – ngày đó vắng ở đội này */
const awayCode = (code) => String(code || '').toUpperCase().split('+').some((t) => /^(TCHC|TC12H|TC12L|CTT)$|_?TC$/.test(t.trim()));
const workCode = (code) => !awayCode(code) && String(code || '').toUpperCase().split('+')
  .some((t) => /^(HC|HL|DL|LT|C\d_\d+|CS_\d+|CC_\d+|OCC|OCS)$/.test(t.trim()));
function toKeyOf(rule, to) {
  const s = String(to || '').trim().toUpperCase();
  if (rule === 'zone') return ['128', '34', '567', 'AVI'].includes(s) ? s : '';
  if (rule === 'to2' || rule === 'to7') return /^\d+$/.test(s) ? String(Number(s)) : '';
  return '';
}
const opKey = (date, br, id) => `${date}|${br}|${id}`;
const pendingCount = () => Object.keys(AS.ops).length;

RENDER.assign = async function () {
  AS.month = AS.month || ymd().slice(0, 7);
  AS.team = AS.team || defaultAssignTeam();
  const v = $('#view-assign');
  const teamPick = isP1()
    ? `<select class="input" id="asTeam">${(S.master.teams || []).filter((t) => t.sag || t.atvsld).map((t) => `<option value="${esc(t.code)}" ${t.code === AS.team ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select>`
    : `<div class="input ro-input">${esc(teamName(S.user.team))}</div>`;
  v.innerHTML = `
    <div class="ag-bar">
      <div class="ag-left">
        <label class="field"><span>Tháng</span><input class="input" type="month" id="asMonth" value="${AS.month}"></label>
        <label class="field"><span>Đội</span>${teamPick}</label>
        <label class="field ag-to" id="asToWrap"><span>Zone/Tổ</span><select class="input" id="asTo"></select></label>
        <label class="field ag-q"><span>Tìm</span><input class="input" type="search" id="asQ" placeholder="Tên / mã VAE" value="${esc(AS.q)}"></label>
      </div>
      <div class="ag-right">
        <div class="brushes" role="group" aria-label="Chọn loại phân công">
          <button class="brush sag ${AS.brush === 'SAG' ? 'on' : ''}" data-brush="SAG" type="button" aria-pressed="${AS.brush === 'SAG'}">SAG</button>
          <button class="brush atv ${AS.brush === 'ATVSLD' ? 'on' : ''}" data-brush="ATVSLD" type="button" aria-pressed="${AS.brush === 'ATVSLD'}">ATVSLĐ</button>
        </div>
        <button class="btn primary" id="asSave" type="button" disabled>Lưu</button>
      </div>
    </div>
    <div id="asInfo" class="ag-info small"></div>
    <div id="asGrid" class="ag-wrap"><p class="muted pad">Đang tải…</p></div>`;
  $('#asMonth').addEventListener('change', (e) => { if (!leaveOk()) { e.target.value = AS.month; return; } AS.month = e.target.value || ymd().slice(0, 7); loadGrid(); });
  if (isP1()) $('#asTeam').addEventListener('change', (e) => { if (!leaveOk()) { e.target.value = AS.team; return; } AS.team = e.target.value; loadGrid(); });
  $('#asQ').addEventListener('input', (e) => { AS.q = e.target.value; drawGrid(); });
  $('#asTo').addEventListener('change', (e) => { AS.to = e.target.value; drawGrid(); });
  $$('[data-brush]').forEach((b) => b.addEventListener('click', () => {
    AS.brush = AS.brush === b.dataset.brush ? null : b.dataset.brush;
    $$('[data-brush]').forEach((x) => { x.classList.toggle('on', x.dataset.brush === AS.brush); x.setAttribute('aria-pressed', x.dataset.brush === AS.brush); });
    $('#asGrid').dataset.brush = AS.brush || '';
  }));
  $('#asSave').addEventListener('click', saveGrid);
  loadGrid();
};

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
  const rule = { zone: 'Trực SAG theo zone: ' + (S.master.zones || []).map((z) => `${z.to} (${z.days.map((d) => DOW_S[d]).join(', ')})`).join(' · '),
    to2: 'Tổ 1 (128 + AVI) trực T2, T7, CN · Tổ 2 (34 + 567) trực T3 → T6', to7: 'Tổ 1 trực CN, tổ 2 trực T2 … tổ 7 trực T7', all: 'Không chia tổ – mọi người đều chọn được' }[t.to_rule] || '';
  $('#asInfo').innerHTML = `
    <span><b>${esc(t.name || g.team)}</b> · tháng ${g.month.slice(5)}/${g.month.slice(0, 4)} · ${g.people.length} người</span>
    ${src ? `<span class="${src.status === 'OK' ? 'ok-text' : 'warn-text'}">${src.status === 'OK' ? '✓' : '⚠'} Bảng chấm công ${esc(src.parity || '')}: ${esc(src.status)}${src.read_at ? ' · đọc lúc ' + esc(fmtTime(src.read_at)) : ''}</span>` : '<span class="warn-text">⚠ Chưa đọc bảng chấm công tháng này</span>'}
    <span>${esc(rule)}</span>
    <span class="ag-legend"><i class="lgc sag"></i>SAG <i class="lgc atv"></i>ATVSLĐ <i class="lgc both"></i>Cả hai <i class="lgc off"></i>Không chọn được</span>
    <button class="btn ghost small" id="asReload" type="button">Đọc lại bảng chấm công</button>`;
  $('#asReload').addEventListener('click', async (e) => {
    if (!leaveOk()) return;
    e.target.disabled = true; e.target.textContent = 'Đang đọc…';
    try { const j = await api('refreshRoster', { month: AS.month }); toast(`Đã đọc lại: ${j.people} người`, 'ok'); loadGrid(true); }
    catch (err) { toast(err.message, 'err'); e.target.disabled = false; e.target.textContent = 'Đọc lại bảng chấm công'; }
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
  let why = '';
  if (d.date < g.today) why = 'Ngày đã qua';
  else if (!p.user) why = 'Chưa có tài khoản';
  else if (awayCode(code)) why = `Đi tăng cường nơi khác (${code})`;
  else if (!workCode(code)) why = `Không đi làm (${code || 'trống'})`;
  else { const k = toKeyOf(g.team_info.to_rule, p.to); if (d.duty && k && k !== d.duty) why = `Không phải ${d.duty_label} trực`; }
  return { code, has, locked, why };
}

function drawGrid() {
  const g = AS.g, box = $('#asGrid');
  if (!g || !box) return;
  const q = fold(AS.q);
  const rule = g.team_info.to_rule;
  const people = g.people.filter((p) => (!q || fold(p.name + ' ' + p.id).includes(q))
      && (!AS.to || (AS.to === '_' ? !toKeyOf(rule, p.to) : toKeyOf(rule, p.to) === AS.to)))
    .sort(personCmp((p) => ({ role: p.role, team: g.team, to: p.to, name: p.name }))); // quân số tạm thời xếp cùng tổ đang làm
  const today = g.today;
  const head1 = g.days.map((d) => `<th class="d ${d.dow >= 6 ? 'wkend' : ''} ${d.date === today ? 'today' : ''}" title="${DOW[d.dow]} ${fmtDate(d.date)}"><b>${DOW_S[d.dow]}</b><span>${d.date.slice(8)}</span></th>`).join('');
  const head2 = g.days.map((d) => `<th class="duty ${d.date === today ? 'today' : ''}">${esc(d.duty ? (g.team_info.to_rule === 'zone' ? d.duty : 'Tổ ' + d.duty) : '')}</th>`).join('');
  let lastG = null;
  const body = people.map((p, n) => {
    const gk = (p.role || 'P3') + '|' + p.to;
    const grp = gk !== lastG ? (lastG = gk, ' grp') : '';
    const cells = g.days.map((d, i) => {
      const c = cellState(p, d, i);
      const cls = c.has.SAG && c.has.ATVSLD ? 'both' : c.has.SAG ? 'sag' : c.has.ATVSLD ? 'atv' : '';
      const dirty = ['SAG', 'ATVSLD'].some((br) => opKey(d.date, br, p.id) in AS.ops);
      const tip = `${p.name} · ${DOW[d.dow]} ${fmtDate(d.date)} · ${c.code || 'trống'}${c.has.SAG ? ' · SAG' : ''}${c.has.ATVSLD ? ' · ATVSLĐ' : ''}${c.why ? ' · ' + c.why : ''}`;
      return `<td class="c ${cls} ${c.why ? 'off' : ''} ${dirty ? 'dirty' : ''} ${d.date === today ? 'today' : ''} ${c.locked.SAG || c.locked.ATVSLD ? 'lock' : ''}" data-i="${i}" title="${esc(tip)}">${esc(c.code)}</td>`;
    }).join('');
    return `<tr class="${grp}" data-id="${esc(p.id)}"><td class="s n">${n + 1}</td><td class="s id">${esc(p.id)}</td><td class="s nm">${esc(p.name)}${p.role && p.role !== 'P3' ? ` <small class="role-mini">${esc(p.role)}</small>` : ''}${p.temp ? ` <small class="tc-mini" title="Quân số tạm thời – đội gốc ${esc(teamName(p.home))} (bảng chấm công đội gốc ghi 0)">Tạm thời · ${esc(teamName(p.home))}</small>` : ''}${p.part ? ` <small class="tc-mini part" title="Chỉ làm ở đội này một phần tháng – nay ở ${esc(teamName(p.cur))}">Một phần tháng · nay ${esc(teamName(p.cur))}</small>` : ''}</td><td class="s to">${esc(p.to || '')}</td>
      <td class="s num">${p.total === '' ? '' : esc(p.total)}</td><td class="s num ${Number(p.lack) > 0 ? 'bad' : ''}">${p.lack === '' ? '' : esc(p.lack)}</td>${cells}</tr>`;
  }).join('');
  box.dataset.brush = AS.brush || '';
  box.innerHTML = people.length ? `<table class="ag">
    <thead><tr><th class="s n" rowspan="2">#</th><th class="s id" rowspan="2">Mã VAECO</th><th class="s nm" rowspan="2">Họ và Tên</th><th class="s to" rowspan="2">Tổ</th>
      <th class="s num" rowspan="2" title="Tổng công ước tính">Công</th><th class="s num" rowspan="2" title="Số công còn thiếu (ước tính)">Thiếu</th>${head1}</tr><tr>${head2}</tr></thead>
    <tbody>${body}</tbody></table>` : `<div class="empty"><b>Không có ai</b><p class="muted small">${AS.q ? 'Không khớp tìm kiếm.' : 'Đội chưa có người trong bảng chấm công tháng này.'}</p></div>`;
  const tc = $('th.today', box);
  if (tc && !AS.scrolled) { AS.scrolled = true; const st = $('thead .s.to', box); box.scrollLeft = Math.max(0, tc.offsetLeft - (st ? st.offsetLeft + st.offsetWidth : 300) - 2 * tc.offsetWidth); }
  $('tbody', box) && $('tbody', box).addEventListener('click', onCellClick);
}

function onCellClick(e) {
  const td = e.target.closest('td.c');
  if (!td) return;
  const id = td.parentElement.dataset.id;
  const i = Number(td.dataset.i);
  const p = AS.g.people.find((x) => x.id === id), d = AS.g.days[i];
  if (!AS.brush) { toast('Bấm SAG hoặc ATVSLĐ trước để chọn loại phân công', 'warn'); return; }
  const c = cellState(p, d, i);
  const br = AS.brush;
  const k = opKey(d.date, br, id);
  const orig = !!AS.g.asg[`${d.date}|${br}|${id}`];
  const next = !c.has[br];
  if (next && c.why) { toast(`${p.name}: ${c.why}`, 'warn'); return; }
  if (!next && c.locked[br]) { toast(`${p.name} đã bắt đầu chấm ${BRUSH[br]} ngày ${fmtDate(d.date)} – không bỏ được`, 'warn'); return; }
  if (!next && d.date < AS.g.today) { toast('Ngày đã qua – không sửa được', 'warn'); return; }
  if (next === orig) delete AS.ops[k]; else AS.ops[k] = next;
  const nc = cellState(p, d, i);
  td.classList.remove('sag', 'atv', 'both');
  const cls = nc.has.SAG && nc.has.ATVSLD ? 'both' : nc.has.SAG ? 'sag' : nc.has.ATVSLD ? 'atv' : '';
  if (cls) td.classList.add(cls);
  td.classList.toggle('dirty', ['SAG', 'ATVSLD'].some((b) => opKey(d.date, b, id) in AS.ops));
  updateSaveBtn();
}
function updateSaveBtn() {
  const b = $('#asSave');
  if (!b) return;
  const n = pendingCount();
  b.disabled = !n;
  b.textContent = n ? `Lưu (${n})` : 'Lưu';
}

async function saveGrid() {
  const ops = Object.entries(AS.ops).map(([k, on]) => { const [date, branch, id] = k.split('|'); return { date, branch, id, on }; });
  if (!ops.length) return;
  const b = $('#asSave');
  b.disabled = true; b.textContent = 'Đang lưu…';
  try {
    const j = await api('saveAssign', { team: AS.team, ops });
    const errs = j.errors || [];
    toast(`Đã lưu ${j.changed} thay đổi${j.push && j.push.sent ? ` · gửi ${j.push.sent} thông báo` : ''}${errs.length ? ` · ${errs.length} không lưu được: ${errs[0]}` : ''}`, errs.length ? 'warn' : 'ok');
    await loadGrid(true);
    if (j.changed) pullMaster(false);
  } catch (e) { toast(e.message, 'err'); updateSaveBtn(); }
}
window.addEventListener('beforeunload', (e) => { if (S.view === 'assign' && pendingCount()) { e.preventDefault(); e.returnValue = ''; } });
