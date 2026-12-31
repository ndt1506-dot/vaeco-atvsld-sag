/* NẠP PHÂN LỊCH (v4.15, chỉ P0): mỗi tháng kéo file Excel "Phân lịch đội" vào → xem trước → lưu; xem lại lịch tàu của từng đội theo ngày. */
'use strict';

const PL = { data: null, draft: null, team: '', month: '', busy: false, err: '' };
const ymVn = (m) => `${m.slice(5)}/${m.slice(0, 4)}`;
const plTeam = (r) => r.squad || 'Chưa phân';
const plNum = (v) => String(Math.round(v * 10) / 10).replace('.', ',');

RENDER.lich = function (again) {
  plDraw();
  if (!again || !PL.data) plLoad();
};
async function plLoad() {
  try {
    await cached('phanLich', { month: PL.month }, (j) => { PL.data = j; PL.err = ''; if (!PL.draft) plDraw(); }, { slot: 'phanLich' });
  } catch (e) { PL.err = e.message; if (!PL.draft) plDraw(); }
}
function plDraw() {
  const v = $('#view-lich');
  if (!v) return;
  const D = PL.draft, J = PL.data;
  const old = D && J && (J.months || []).find((m) => m.month === D.month);
  v.innerHTML = `
    <div class="page-head"><h1>Nạp phân lịch tháng</h1><p class="muted small">Chỉ tài khoản P0 thấy mục này. Nạp lại một tháng sẽ thay toàn bộ lịch của tháng đó.</p></div>
    <button class="pl-drop" id="plDrop" type="button">${icon('upload')}<b>${PL.busy ? 'Đang đọc file…' : 'Kéo file Excel phân lịch vào đây'}</b><span>hoặc bấm để chọn file .xlsx · nhận cả form “Phân lịch đội” và “Lịch khoán định kỳ”</span></button>
    <input type="file" id="plFile" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden>
    ${D ? `<div class="card pl-draft">
      <h3>Xem trước: tháng ${ymVn(D.month)} · ${D.rows.length} gói công việc</h3>
      <p class="small muted">${esc(D.file_name)}${D.note ? ' · ' + esc(D.note) : ''}</p>
      ${D.warn.length ? `<ul class="pl-warn">${D.warn.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}
      ${old ? `<p class="note">Tháng ${ymVn(D.month)} đã nạp lúc ${fmtTime(old.at)} (${old.count} gói công việc). Lưu sẽ thay bản đó.</p>` : ''}
      <div class="row-btns"><button class="btn primary" id="plSave" type="button">${old ? 'Thay bằng file này' : 'Lưu tháng ' + ymVn(D.month)}</button><button class="btn ghost" id="plCancel" type="button">Bỏ</button></div>
    </div>${plTable(D.month, D.rows)}`
    : !J ? (PL.err ? `<div class="empty"><b>Không tải được</b><p class="muted small">${esc(PL.err)}</p></div>` : '<p class="muted">Đang tải…</p>')
    : !J.month ? '<div class="empty"><b>Chưa nạp tháng nào</b><p class="muted small">Kéo file phân lịch vào ô phía trên để bắt đầu.</p></div>'
    : plSaved(J)}`;
  plBind();
}
function plSaved(j) {
  const n = j.months.find((m) => m.month === j.month) || {};
  return `<div class="pl-bar"><label class="field"><span>Tháng đã nạp</span><select class="input" id="plMonth">${j.months.map((m) => `<option value="${m.month}" ${m.month === j.month ? 'selected' : ''}>Tháng ${ymVn(m.month)}</option>`).join('')}</select></label>
    <p class="small muted">${j.rows.length} gói công việc · nạp lúc ${fmtTime(n.at)}<br>${esc(n.file_name || '')}${n.note ? ' · ' + esc(n.note) : ''}</p></div>${plTable(j.month, j.rows)}`;
}
function plTable(month, rows) {
  const teams = uniq(rows.map(plTeam)).sort((a, b) => (a === 'Chưa phân') - (b === 'Chưa phân') || a.localeCompare(b, 'vi', { numeric: true }));
  const cur = teams.includes(PL.team) ? PL.team : '';
  const of = (t) => rows.filter((r) => plTeam(r) === t);
  const n = new Date(Number(month.slice(0, 4)), Number(month.slice(5)), 0).getDate();
  const today = ymd();
  const days = Array.from({ length: n }, (_, i) => { const d = pad(i + 1), date = `${month}-${d}`; return { d, dow: isoDow(date), cls: `${isoDow(date) >= 6 ? 'we' : ''} ${date === today ? 'td' : ''}` }; });
  const list = cur ? of(cur) : rows;
  const cnt = {};
  list.forEach((r) => r.days.forEach(([d, m]) => { if (m !== '–' && m !== '-') cnt[d] = (cnt[d] || 0) + 1; })); // "–" không tính, như dòng tổng trong file
  const line = (r) => {
    const by = Object.fromEntries(r.days);
    const dem = /^dem/.test(fold(r.ca));
    return `<tr><th scope="row" title="${esc([r.wp, r.desc, r.opr, r.start && `${fmtDate(r.start)} – ${fmtDate(r.end)}`].filter(Boolean).join(' · '))}"><b>${esc(r.reg || r.wp)}</b><small>${esc(r.desc || (r.reg ? r.wp : ''))}</small></th>
      <td class="pl-ca">${esc(r.ca)}</td>${days.map((d) => `<td class="${d.cls}">${by[d.d] ? `<i class="${/^X$/i.test(by[d.d]) ? (dem ? 'dem' : 'ngay') : 'khac'}">${esc(by[d.d])}</i>` : ''}</td>`).join('')}<td class="num">${r.points === '' ? '' : plNum(r.points)}</td></tr>`;
  };
  return `<div class="chips pl-teams"><button class="rc ${cur ? '' : 'on'}" data-plt="" type="button"><span class="pill info">Tất cả</span><b>${rows.length}</b></button>${teams.map((t) => `<button class="rc ${cur === t ? 'on' : ''}" data-plt="${esc(t)}" type="button"><span class="pill ${t === 'Chưa phân' ? 'warn' : 'gray'}">${esc(t)}</span><b>${of(t).length}</b></button>`).join('')}</div>
    <div class="legend small pl-lg"><span><i class="ngay">X</i> Ca ngày</span><span><i class="dem">X</i> Ca đêm</span>${list.some((r) => r.days.some((d) => d[1] === 'E')) ? '<span><i class="khac">E</i> Kéo dài / BQDB</span>' : '<span><i class="khac">X*</i> Ký hiệu khác trong file</span>'}</div>
    <div class="pl-wrap"><table class="pl"><thead><tr><th class="pl-c">Tàu / công việc</th><th>Ca</th>${days.map((d) => `<th class="${d.cls}">${DOW_S[d.dow]}<b>${d.d}</b></th>`).join('')}<th>Điểm</th></tr>
      <tr class="pl-sum"><th class="pl-c">Số WP mỗi ngày</th><td></td>${days.map((d) => `<td class="${d.cls}">${cnt[d.d] || ''}</td>`).join('')}<td></td></tr></thead>
      ${(cur ? [cur] : teams).map((t) => { const l = of(t); return `<tbody><tr class="pl-g"><th scope="rowgroup">${esc(t)}</th><td colspan="${n + 1}"></td><td class="num">${plNum(l.reduce((s, r) => s + (Number(r.points) || 0), 0))}</td></tr>${l.map(line).join('')}</tbody>`; }).join('')}</table></div>`;
}
function plBind() {
  const drop = $('#plDrop'), file = $('#plFile');
  drop.addEventListener('click', () => file.click());
  file.addEventListener('change', () => { if (file.files[0]) plRead(file.files[0]); });
  $$('[data-plt]', $('#view-lich')).forEach((b) => b.addEventListener('click', () => {
    const x = $('.pl-wrap').scrollLeft;
    PL.team = b.dataset.plt; plDraw(); $('.pl-wrap').scrollLeft = x;
  }));
  if ($('#plMonth')) $('#plMonth').addEventListener('change', (e) => { PL.month = e.target.value; plLoad(); });
  if ($('#plCancel')) $('#plCancel').addEventListener('click', () => { PL.draft = null; plDraw(); });
  if ($('#plSave')) $('#plSave').addEventListener('click', plSave);
}
/* Thả file ở bất kỳ đâu trong màn này đều nhận; thả trượt ra ngoài ô cũng không làm trình duyệt mở file thay cho app. */
['dragover', 'dragleave', 'drop'].forEach((ev) => document.addEventListener(ev, (e) => {
  if (!S.user || S.view !== 'lich' || !e.dataTransfer || !Array.from(e.dataTransfer.types).includes('Files')) return;
  e.preventDefault();
  const d = $('#plDrop');
  if (d) d.classList.toggle('over', ev === 'dragover');
  if (ev === 'drop' && e.dataTransfer.files[0]) plRead(e.dataTransfer.files[0]);
}));
async function plRead(f) {
  if (PL.busy) return;
  PL.busy = true; PL.draft = null; plDraw();
  try {
    if (!/\.xlsx$/i.test(f.name)) throw new Error('Chỉ đọc được file .xlsx');
    if (f.size > 10 * 1024 * 1024) throw new Error('File lớn hơn 10 MB – kiểm tra lại có đúng file phân lịch không');
    const d = parsePhanLich(await readXlsx(await f.arrayBuffer()));
    const known = (S.master.teams || []).map((t) => t.code);
    const la = known.length ? uniq(d.rows.map((r) => r.squad)).filter((t) => !known.includes(t)) : [];
    if (la.length) d.warn.push('Đội không có trong app: ' + la.join(', '));
    PL.draft = Object.assign(d, { file_name: f.name });
  } catch (e) { toast(e instanceof RangeError ? 'File Excel bị hỏng, không đọc được' : e.message, 'err'); }
  PL.busy = false; plDraw();
}
async function plSave() {
  const D = PL.draft, b = $('#plSave');
  if (!D || b.disabled) return;
  b.disabled = true; b.textContent = 'Đang lưu…';
  try {
    const j = await api('savePhanLich', { month: D.month, file_name: D.file_name, title: D.title, note: D.note, rows: D.rows });
    PL.data = j; PL.month = j.month; PL.draft = null;
    plDraw(); plLoad();
    toast(`Đã lưu phân lịch tháng ${ymVn(j.month)}`, 'ok');
  } catch (e) { toast(e.message, 'err'); plDraw(); }
}
