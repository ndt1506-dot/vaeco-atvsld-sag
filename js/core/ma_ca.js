/* core/ma_ca.js – Mã chấm công (giờ ca) và thứ tự sắp xếp người, tổ/zone. (tách từ core.js, v4.2) */
'use strict';

/* ---------- bảng mã chấm công (máy chủ gửi trong master.shifts): mã → [đi làm?, [[bắt đầu, kết thúc] phút], diễn giải] ---------- */
const shiftInfo = (code) => { const k = String(code || '').toUpperCase().replace(/\s+/g, ''); return k && S.master && S.master.shifts ? S.master.shifts[k] || null : null; };
const hmText = (m) => { m = ((m % 1440) + 1440) % 1440; const h = Math.floor(m / 60), mi = m % 60; return h + 'h' + (mi ? pad(mi) : ''); };
/** '20h-4h <8h>' */
function shiftText(code) {
  const i = shiftInfo(code);
  let rr = i && i[1].length ? i[1] : [];
  if (!rr.length) String(code || '').toUpperCase().split('+').forEach((t) => { const j = shiftInfo(t); if (j) rr = rr.concat(j[1]); });
  if (!rr.length) return i ? i[2] : '';
  return rr.map((r) => { const d = (((r[1] - r[0]) % 1440) + 1440) % 1440 || 1440; return `${hmText(r[0])}-${hmText(r[1])} <${d / 60}h>`; }).join(' + ');
}
/** Nhãn trực: máy chủ v3 trả sẵn 'Zone 128' / 'Tổ 2' */
const zoneLabel = (to) => (!to ? '' : /^(Zone|Tổ)\s/.test(to) ? to : `Zone ${to}`);
const zoneKey = (z) => String(z || '').replace(/^(Zone|Tổ)\s+/, '');
const TO_LIST = { zone: ['128', '34', '567', 'AVI'], to2: ['1', '2'], to7: ['1', '2', '3', '4', '5', '6', '7'], all: [] };
const teamInfo = (code) => (S.master.teams || []).find((t) => t.code === code) || { code, name: code, sag: false, atvsld: false, to_rule: 'all', to_list: [] };
const teamName = (code) => teamInfo(code).name || code;
/* ---------- thứ tự danh sách người: P1 → P2 → P3; P1/P2: tổ FM-PPC trước; rồi zone 128 → 34 → 567 → AVI (P3: FM-PPC sau AVI)
   (đội khác: tổ 1 → 2 …), tổ khác xếp sau; cùng tổ thì theo TÊN A → Z (rồi họ, tên đệm) ---------- */
const ROLE_ORDER = { P1: 0, P2: 1, P3: 2, P4_SAG: 3 };
/** chuẩn hóa ô Tổ: "Tổ 2" → "2", "Zone 128" → "128", chữ hoa */
const toNorm = (to) => String(to || '').trim().toUpperCase().replace(/^(T[ỔO]|ZONE)\s*/, '').trim();
const ZONES = ['128', '34', '567', 'AVI'];
/** khóa luân phiên (giống máy chủ): zone; đội 2 tổ – 128 + AVI = Tổ 1, 34 + 567 = Tổ 2; SCCT 1–7; chữ khác → '' (không luân phiên) */
function toKeyOf(rule, to) {
  const s = toNorm(to);
  const z = ZONES.includes(s) ? s : '';
  if (rule === 'zone') return z;
  if (rule === 'to2') { if (z) return z === '128' || z === 'AVI' ? '1' : '2'; return /^0?[12]$/.test(s) ? String(Number(s)) : ''; }
  if (rule === 'to7') return /^0?[1-7]$/.test(s) ? String(Number(s)) : '';
  return '';
}
function toOrder(rule, to, role) {
  const s = toNorm(to);
  if (s === 'FM-PPC' || s === 'FMPPC') return rankOf(role) >= 3 ? 999 : -1; // P1/P2: FM-PPC lên đầu; P3/P4: sau các zone/tổ
  const z = ZONES.indexOf(s);
  if (z >= 0 && rule !== 'all') return z; // đội ghi zone: 128 → 34 → 567 → AVI
  if ((rule === 'to2' || rule === 'to7') && /^\d+$/.test(s)) return Number(s);
  return 1000;
}
/** đội này đang ghi tổ theo zone? (Đội 1, 4, 6 ghi zone dù chia 2 tổ) */
const teamUsesZones = (team, users) => (users || []).some((u) => u.team === team && ZONES.includes(toNorm(u.to)));
/** so sánh 2 người; get(x) trả { role, team, to, name } */
function personCmp(get, byTeam) {
  return (x, y) => {
    const a = get(x), b = get(y);
    return (ROLE_ORDER[normRole(a.role)] ?? 3) - (ROLE_ORDER[normRole(b.role)] ?? 3)
      || (byTeam ? String(a.team || '').localeCompare(String(b.team || ''), 'vi') : 0)
      || toOrder(teamInfo(a.team).to_rule, a.to, a.role) - toOrder(teamInfo(b.team).to_rule, b.to, b.role)
      || String(a.to || '').localeCompare(String(b.to || ''), 'vi', { numeric: true })
      || nameCmp(a.name, b.name);
  };
}
/** xếp tên kiểu Việt Nam: theo TÊN (chữ cuối) trước, rồi họ và tên đệm; bỏ phần ghi chú trong ngoặc như "(ZM)" */
function nameKey(n) {
  const w = String(n || '').replace(/\([^)]*\)/g, ' ').trim().split(/\s+/);
  const ten = w.pop() || '';
  return [ten, w.join(' ')];
}
function nameCmp(a, b) {
  const x = nameKey(a), y = nameKey(b);
  return x[0].localeCompare(y[0], 'vi') || x[1].localeCompare(y[1], 'vi') || String(a || '').localeCompare(String(b || ''), 'vi');
}
/** các lựa chọn tổ cho 1 đội: tổ theo quy tắc của đội + FM-PPC + các tổ đang có người trong đội */
function toChoices(team, users, cur) {
  const rule = teamInfo(team).to_rule;
  const base = rule === 'zone' || (rule === 'to2' && teamUsesZones(team, users)) ? ['FM-PPC', '128', '34', '567', 'AVI'] : (TO_LIST[rule] || []).slice();
  const extra = new Set();
  (users || []).forEach((u) => { if (u.team === team && u.to) extra.add(String(u.to).trim()); });
  if (cur) extra.add(String(cur).trim());
  const up = base.map((x) => x.toUpperCase());
  const rest = [...extra].filter((x) => x && !up.includes(x.toUpperCase()) && !up.includes(toNorm(x))).sort((a, b) => toOrder(rule, a) - toOrder(rule, b) || a.localeCompare(b, 'vi', { numeric: true }));
  return base.concat(rest);
}
/** v4.1 – tên gọi tổ/zone: "1" → "Tổ 1", "2" → "Tổ 2"; "128" → "Zone 128", "34" → "Zone 34", "567" → "Zone 567", "AVI" → "Zone AVI"; khác giữ nguyên (FM-PPC …) */
const toLabel = (rule, x) => { const s = toNorm(x); if (!s) return ''; if (ZONES.includes(s)) return 'Zone ' + s; if (/^0?\d$/.test(s)) return 'Tổ ' + Number(s); return String(x).trim(); };
/** v4.4.0 – vị trí của 1 phân công / finding để hiển thị: người thuộc zone (128, 34, 567, AVI) → "Zone …" (không bao giờ "Tổ 34");
 *  không thì nhãn máy chủ ghi sẵn (zone) hoặc tổ của người ("Tổ 1", "Tổ 2", FM-PPC …). Có cột vi_tri (sau này) thì dùng trước. */
function viTriLabel(x) {
  if (!x) return '';
  if (x.vi_tri) return toLabel('', x.vi_tri);
  const s = toNorm(x.to);
  if (ZONES.includes(s)) return 'Zone ' + s;
  if (x.zone) return zoneLabel(x.zone);
  return x.to ? toLabel(teamInfo(x.team).to_rule, x.to) : '';
}
const firstName = (n) => String(n || '?').trim().split(/\s+/).pop();

/* ---------- v4.19.0 – Zone của từng người (ý chủ app, 31/12/2026): vòng đen chữ trắng cạnh tên ở Thông tin chung, Phân công, Quản trị.
   Thứ tự lấy: zone đặt tay (USERS.zone, máy chủ 4.18.0, bảng chấm công không ghi đè) → zone ở cột Tổ của bảng chấm công → N/A.
   PVBD, PKT không ghi zone (không có vòng). SCCT ghi tổ: "Tổ 1" … "Tổ 7", chưa có thì để trống, không ghi N/A. ---------- */
const ZONE_KHONG = ['PVBD', 'PKT', 'BGĐ'];
const zoneCho = (team) => (ZONE_KHONG.includes(team) ? [] : team === 'SCCT' ? ['1', '2', '3', '4', '5', '6', '7'].map((x) => 'Tổ ' + x) : ZONES.concat('N/A'));
/** who: mã VAECO (tra trong S.master.users) hoặc chính dòng tài khoản; to: cột Tổ lấy kèm (phân công, quân số tháng). Trả { v, tay } – v trống = không có vòng. */
function zoneOf(who, team, to) {
  if (ZONE_KHONG.includes(team)) return { v: '', tay: false };
  const u = (typeof who === 'object' ? who : typeof userById === 'function' ? userById(who) : null) || {};
  const scct = team === 'SCCT';
  const hop = (x) => { const s = toNorm(x); return scct ? (/^0?[1-7]$/.test(s) ? 'Tổ ' + Number(s) : '') : ZONES.includes(s) ? s : ''; };
  const m = String(u.zone || '').trim();
  if (m && (m === 'N/A' ? !scct : hop(m))) return { v: m === 'N/A' ? m : hop(m), tay: true };
  return { v: hop(u.to) || hop(to) || (scct ? '' : 'N/A'), tay: false };
}
const zoneTip = (v) => (v === 'N/A' ? 'Chưa có zone' : /^Tổ /.test(v) ? v : 'Zone ' + v);
/** Vòng zone: 128, 567, AVI, Tổ 1 nền đen chữ trắng; N/A viền xám (chưa có zone) */
const zoneBadge = (z, cls = '') => (z && z.v ? `<i class="zb${z.v === 'N/A' ? ' na' : ''}${/^Tổ /.test(z.v) ? ' to' : ''}${cls ? ' ' + cls : ''}" title="${esc(zoneTip(z.v))}">${esc(z.v)}</i>` : '');
/** Ai sửa được zone người của đội này: P1 mọi đội; P2, P3 đội mình. Máy chủ dưới 4.18.0 chưa có lệnh setZone. */
const canZone = (team) => !!S.user && !ZONE_KHONG.includes(team) && verGte(S.master && S.master.version, '4.18.0')
  && (isP1() || ((S.user.role === 'P2' || S.user.role === 'P3') && myTeams().includes(team)));
/** Bảng chọn zone cho một người (o = { id, name, team, to }); lưu xong gọi done() để vẽ lại màn đang mở */
function openZone(o, done) {
  const team = o.team, cur = zoneOf(o.id, team, o.to);
  const u = (S.master.users || []).find((x) => x.vaeco_id === String(o.id).toUpperCase());
  const bcc = zoneOf({ to: (u && u.to) || o.to }, team, '');
  const ten = (v) => (v === 'N/A' ? 'N/A' : /^Tổ /.test(v) ? v : 'Zone ' + v);
  const ops = zoneCho(team).map((v) => `<button class="zb-op${cur.tay && cur.v === v ? ' on' : ''}" data-z="${esc(v)}" type="button">${zoneBadge({ v })}<span>${esc(ten(v))}</span></button>`).join('');
  const theo = `<button class="zb-op wide${cur.tay ? '' : ' on'}" data-z="" type="button">${zoneBadge(bcc) || '<i class="zb na">–</i>'}<span>Theo bảng chấm công${bcc.v && bcc.v !== 'N/A' ? '' : team === 'SCCT' ? ' (chưa ghi tổ)' : ' (chưa ghi zone)'}</span></button>`;
  openSheet({ title: `Zone · ${o.name || o.id}`, meta: `${teamName(team)} · hiện là ${cur.v ? zoneTip(cur.v) : 'chưa có'}${cur.tay ? ' (đặt tay)' : ' (theo bảng chấm công)'}`,
    body: `<div class="zb-grid">${ops}${theo}</div><p class="small muted">Zone đặt ở đây giữ nguyên khi bảng chấm công được đọc lại mỗi đêm. Chọn "Theo bảng chấm công" để bỏ zone đặt tay.</p>`,
    foot: '<button class="btn ghost" data-zx type="button">Đóng</button>' });
  $('#sheetFoot [data-zx]').addEventListener('click', closeSheet);
  $$('#sheetBody [data-z]').forEach((b) => b.addEventListener('click', async () => {
    $$('#sheetBody [data-z]').forEach((x) => { x.disabled = true; });
    try {
      const j = await api('setZone', { vaeco_id: o.id, zone: b.dataset.z });
      if (u) u.zone = j.zone; else (S.master.users = S.master.users || []).push({ vaeco_id: j.vaeco_id, team: j.team, zone: j.zone, to: o.to || '', full_name: o.name || '' });
      closeSheet();
      const z = zoneOf(o.id, team, o.to);
      toast(`Đã lưu: ${o.name || o.id} · ${z.v ? zoneTip(z.v) : 'chưa có'}`, 'ok');
      if (done) done(j);
    } catch (e) { toast(e.message, 'err'); $$('#sheetBody [data-z]').forEach((x) => { x.disabled = false; }); }
  }));
}
