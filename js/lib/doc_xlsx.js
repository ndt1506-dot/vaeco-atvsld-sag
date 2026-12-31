/* lib/doc_xlsx.js – Đọc file Excel (.xlsx) ngay trên máy, không cần thư viện, và tách dữ liệu file "Phân lịch đội" hằng tháng (v4.15). */
'use strict';

/* ---------- .xlsx = file zip chứa các bảng XML ---------- */
const XLSX_MAX = 30 * 1024 * 1024; // giới hạn mỗi phần sau khi giải nén
async function unzipXlsx(buf) {
  const dv = new DataView(buf), u8 = new Uint8Array(buf), td = new TextDecoder();
  let e = buf.byteLength - 22;
  while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('Đây không phải file Excel .xlsx');
  const n = dv.getUint16(e + 10, true), files = {};
  let p = dv.getUint32(e + 16, true);
  for (let i = 0; i < n; i++) {
    const nl = dv.getUint16(p + 28, true);
    files[td.decode(u8.subarray(p + 46, p + 46 + nl))] = { method: dv.getUint16(p + 10, true), size: dv.getUint32(p + 20, true), full: dv.getUint32(p + 24, true), at: dv.getUint32(p + 42, true) };
    p += 46 + nl + dv.getUint16(p + 30, true) + dv.getUint16(p + 32, true);
  }
  return async (name) => {
    const f = files[name];
    if (!f) return '';
    if (f.full > XLSX_MAX) throw new Error('File quá lớn');
    const st = f.at + 30 + dv.getUint16(f.at + 26, true) + dv.getUint16(f.at + 28, true);
    const raw = u8.subarray(st, st + f.size);
    if (f.method === 0) return td.decode(raw);
    if (typeof DecompressionStream === 'undefined') throw new Error('Trình duyệt này quá cũ để đọc file Excel – hãy cập nhật trình duyệt');
    return new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
  };
}
const xmlText = (s) => s.replace(/&(#x?[0-9a-f]+|amp|lt|gt|quot|apos);/gi, (m, k) => (k[0] === '#'
  ? String.fromCodePoint(/^#x/i.test(k) ? parseInt(k.slice(2), 16) : Number(k.slice(1))) : { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[k.toLowerCase()]));
const xmlAttr = (s, k) => { const m = s.match(new RegExp('(?:^|\\s)' + k + '="([^"]*)"')); return m ? xmlText(m[1]) : ''; };
/** chữ trong ô (bỏ phần phiên âm rPh) */
const xmlRuns = (s) => { let o = ''; s.replace(/<(?:\w+:)?rPh\b[\s\S]*?<\/(?:\w+:)?rPh>/g, '').replace(/<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g, (m, t) => { o += xmlText(t); return m; }); return o; };
const colNo = (ref) => { let n = 0; for (const c of ref.match(/^[A-Z]+/)[0]) n = n * 26 + c.charCodeAt(0) - 64; return n - 1; };
/** → [{ name, rows: [[ô, ô…]…] }] – ô là chữ hoặc số, ô trống là '' / undefined; công thức lấy kết quả đã lưu trong file. */
async function readXlsx(buf) {
  const get = await unzipXlsx(buf);
  const wb = await get('xl/workbook.xml');
  if (!wb) throw new Error('Đây không phải file Excel .xlsx');
  const rel = {};
  ((await get('xl/_rels/workbook.xml.rels')).match(/<(?:\w+:)?Relationship\s[^>]*>/g) || []).forEach((r) => { rel[xmlAttr(r, 'Id')] = xmlAttr(r, 'Target'); });
  const shared = ((await get('xl/sharedStrings.xml')).match(/<(?:\w+:)?si>[\s\S]*?<\/(?:\w+:)?si>/g) || []).map(xmlRuns);
  const out = [];
  for (const s of wb.match(/<(?:\w+:)?sheet\s[^>]*>/g) || []) {
    const t = rel[xmlAttr(s, 'r:id')] || '';
    const xml = await get(t[0] === '/' ? t.slice(1) : 'xl/' + t);
    const rows = [];
    let rn = 0;
    for (const r of xml.matchAll(/<(?:\w+:)?row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?row>)/g)) {
      rn = Number(xmlAttr(r[1], 'r')) || rn + 1;
      if (rn > 20000) break;
      const row = rows[rn - 1] = [];
      let cn = -1;
      for (const c of (r[2] || '').matchAll(/<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
        const ref = xmlAttr(c[1], 'r'), ty = xmlAttr(c[1], 't');
        cn = ref ? colNo(ref) : cn + 1;
        if (!c[2]) continue;
        const v = (c[2].match(/<(?:\w+:)?v>([\s\S]*?)<\/(?:\w+:)?v>/) || [])[1];
        row[cn] = ty === 'inlineStr' ? xmlRuns(c[2]) : v === undefined ? '' : ty === 's' ? shared[Number(v)] || '' : ty === 'str' || ty === 'e' ? xmlText(v) : Number(v);
      }
    }
    out.push({ name: xmlAttr(s, 'name'), rows: Array.from(rows, (r) => r || []) });
  }
  return out;
}

/* ---------- file "Phân lịch đội tháng MM/YYYY" ----------
 * Dòng tiêu đề có "AC Reg." và "WP No."; sau đó là các cột ngày (T3 / 01/12 …) rồi cột điểm từng đội.
 * Tìm cột theo tên, không theo vị trí → thêm bớt dòng, cột vẫn đọc được. */
const plStr = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
function plDate(v) {
  if (typeof v === 'number' && v > 20000 && v < 80000) return new Date(Math.round((Math.floor(v) - 25569) * 864e5)).toISOString().slice(0, 10);
  const m = plStr(v).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  return m ? `${m[3]}-${pad(m[2])}-${pad(m[1])}` : '';
}
/** So tổng điểm từng đội cộng từ các dòng với dòng tổng ghi trong file */
function plTong(pts, total, out, warn) {
  pts.forEach((p) => {
    if (total[p.team] === undefined) return;
    const sum = out.filter((x) => (x.squad || 'Chưa phân') === p.team).reduce((s, x) => s + (Number(x.points) || 0), 0);
    if (Math.abs(sum - total[p.team]) > 0.051) warn.push(`${p.team}: cộng các dòng được ${Math.round(sum * 10) / 10} điểm, dòng tổng trong file ghi ${Math.round(total[p.team] * 10) / 10}`);
  });
}
/* ---------- file "Lịch khoán định kỳ" (web 4.18.4, từ tháng 1/2027) ----------
 * Dòng tiêu đề có "A/C Reg.", "Check Type", From, To, Ext to, Squad, các cột ngày (ô ngày thật của Excel), rồi cột điểm từng đội và Ghi chú.
 * Ô ngày: x = làm check, E = kéo dài đến "Ext to". Không có số WP, ca, hãng; hãng khách ghi trước số tàu ("VJ A540").
 * Dòng không có số tàu mà có điểm (PHASE CHECK CA3): giữ điểm cho từng đội, không có ngày. Dòng WO, nhân lực, dòng tàu trống: bỏ. */
function parseLichKhoan(rows, h) {
  const head = rows[h].map(plStr), col = (re) => head.findIndex((x) => re.test(x || ''));
  const C = { reg: col(/^a\/?c reg/i), type: col(/^check type/i), start: col(/^from$/i), end: col(/^to$/i), ext: col(/^ext/i), squad: col(/^squad/i), note: col(/^ghi chú/i) };
  if (C.squad < 0) throw new Error('Không thấy cột "Squad" trong file');
  const days = [];
  head.forEach((x, c) => { const d = c > C.squad ? plDate(rows[h][c]) : ''; if (d) days.push({ c, d: d.slice(8), m: d.slice(0, 7) }); });
  if (!days.length) throw new Error('Không thấy các cột ngày trong file');
  const month = days[0].m;
  // ô "Tháng" và "Năm" ở góc trên
  const goc = (re) => { for (const r of rows.slice(0, h)) { const i = r.findIndex((c) => re.test(fold(plStr(c)))); if (i >= 0) return Number(r[i + 1]) || 0; } return 0; };
  const th = goc(/^thang$/), nam = goc(/^nam$/), ghi = `${nam || month.slice(0, 4)}-${pad(th || month.slice(5))}`;
  if (ghi !== month || days.some((d) => d.m !== month)) throw new Error(`Ô Tháng / Năm ghi ${ghi.slice(5)}/${ghi.slice(0, 4)} nhưng cột ngày là tháng ${uniq(days.map((d) => `${d.m.slice(5)}/${d.m.slice(0, 4)}`)).join(', ')} – kiểm tra lại file`);
  const lastDay = Math.max(...days.map((d) => d.c)), pts = [];
  head.forEach((x, c) => { if (c > lastDay && c !== C.note && x) pts.push({ c, team: x }); });

  const out = [], total = {}, khongTau = [], trong = [];
  const g = (r, k) => (C[k] < 0 ? '' : plStr(r[C[k]]));
  for (const r of rows.slice(h + 1)) {
    if (r.some((c) => /^tong diem/.test(fold(plStr(c))))) { pts.forEach((p) => { if (typeof r[p.c] === 'number') total[p.team] = r[p.c]; }); break; }
    const p = pts.filter((x) => typeof r[x.c] === 'number' && r[x.c]), squad = g(r, 'squad'), type = g(r, 'type');
    const reg = g(r, 'reg').toUpperCase(), tau = reg.match(/^(?:([A-Z]{2,4})\s+)?((?:[A-Z]{1,2}-)?[A-Z]{0,3}\d{2,4}|[A-Z]{1,2}-[A-Z]{3,4})$/); // "A512", "VJ A540", "D-AIVB", "VN-A512"
    const ngay = tau ? days.filter((d) => plStr(r[d.c])).map((d) => [d.d, plStr(r[d.c]).slice(0, 4).toUpperCase()]) : [];
    if (!tau || (!ngay.length && !squad)) {
      if (p.length) khongTau.push(type || reg);
      p.forEach((x) => out.push({ reg: '', wp: type || reg || 'Không ghi tên việc', desc: '', start: '', end: '', ca: '', opr: '', squad: x.team, points: Math.round(r[x.c] * 100) / 100, days: [] }));
      continue;
    }
    const ext = ngay.some((d) => d[1] === 'E') ? plDate(r[C.ext]) : '', end = plDate(r[C.end]);
    if (!ngay.length && !p.length) { if (end >= `${month}-01` && plDate(r[C.start]) <= `${month}-31`) trong.push(tau[2]); continue; } // dòng còn sót của tháng trước
    out.push({ reg: tau[2], wp: '', desc: [type, g(r, 'note')].filter(Boolean).join(' · '), start: plDate(r[C.start]), end: ext > end ? ext : end, ca: '', opr: tau[1] || '', squad,
      points: p.length ? Math.round(p.reduce((s, x) => s + r[x.c], 0) * 100) / 100 : '', days: ngay });
  }
  if (!out.some((x) => x.reg)) throw new Error('File không có dòng tàu nào');

  const warn = [], need = new Date(Number(month.slice(0, 4)), Number(month.slice(5)), 0).getDate();
  if (uniq(days.map((d) => d.d)).length !== need) warn.push(`File chỉ có ${days.length}/${need} cột ngày`);
  if (khongTau.length) warn.push(`${uniq(khongTau).join(', ')}: file không ghi số tàu nên chỉ tính điểm, không hiện trên lịch`);
  if (trong.length) warn.push(`Có ngày check trong tháng nhưng không đánh dấu ngày nào, đã bỏ: ${uniq(trong).join(', ')}`);
  const chuaDoi = out.filter((x) => !x.squad).map((x) => x.reg);
  if (chuaDoi.length) warn.push(`Chưa ghi đội: ${uniq(chuaDoi).join(', ')}`);
  plTong(pts, total, out, warn);
  const title = plStr((rows.slice(0, h).find((r) => /^lich /.test(fold(plStr(r[0])))) || ['Lịch khoán định kỳ'])[0]);
  return { month, title, note: title, rows: out, warn };
}
function parsePhanLich(sheets) {
  let rows, h = -1;
  for (const s of sheets) {
    h = s.rows.findIndex((r, i) => i < 40 && r.some((c) => /^ac reg/i.test(plStr(c))) && r.some((c) => /^wp no/i.test(plStr(c))));
    if (h >= 0) { rows = s.rows; break; }
  }
  if (h < 0) {
    for (const s of sheets) { // form "Lịch khoán định kỳ"
      const k = s.rows.findIndex((r, i) => i < 40 && r.some((c) => /^a\/?c reg/i.test(plStr(c))) && r.some((c) => /^check type/i.test(plStr(c))));
      if (k >= 0) return parseLichKhoan(s.rows, k);
    }
    throw new Error('Không thấy bảng phân lịch trong file (cần dòng tiêu đề có "AC Reg." và "WP No.", hoặc "A/C Reg." và "Check Type")');
  }
  const top = rows.slice(0, h).filter((r) => !r.slice(1).some((c) => plStr(c))).map((r) => plStr(r[0])).filter(Boolean); // bỏ các dòng đếm theo ngày
  const title = top.find((t) => /thang\s*\d{1,2}\s*[/-]\s*\d{4}/.test(fold(t))) || '';
  const tm = fold(title).match(/thang\s*(\d{1,2})\s*[/-]\s*(\d{4})/);
  if (!tm || Number(tm[1]) < 1 || Number(tm[1]) > 12) throw new Error('Không thấy tháng ở tiêu đề file (ví dụ "PHÂN LỊCH ĐỘI THÁNG 12/2026")');
  const month = `${tm[2]}-${pad(tm[1])}`;

  const head = rows[h].map(plStr);
  const col = (re) => head.findIndex((x) => re.test(x || ''));
  const C = { reg: col(/^ac reg/i), wp: col(/^wp no/i), desc: col(/^wp desc/i), start: col(/^start date/i), end: col(/^end date/i), ca: col(/^ca$/i), opr: col(/^ac opr/i), squad: col(/^squad/i) };
  if (C.squad < 0) throw new Error('Không thấy cột "Squad" trong file');
  const days = [];
  head.forEach((x, c) => { const m = (x || '').match(/(\d{1,2})\/(\d{1,2})$/); if (m) days.push({ c, d: pad(m[1]), m: pad(m[2]) }); });
  if (!days.length) throw new Error('Không thấy các cột ngày trong file');
  if (days.some((d) => d.m !== month.slice(5))) throw new Error(`Tiêu đề ghi tháng ${month.slice(5)} nhưng cột ngày là tháng ${uniq(days.map((d) => d.m)).join(', ')} – kiểm tra lại file`);
  const lastDay = Math.max(...days.map((d) => d.c));
  const pts = [];
  head.forEach((x, c) => { if (c > lastDay && x && !/^hien thi$/.test(fold(x))) pts.push({ c, team: x }); });

  const out = [], total = {};
  for (const r of rows.slice(h + 1)) {
    if (/^tong diem/.test(fold(plStr(r[0])))) { pts.forEach((p) => { if (typeof r[p.c] === 'number') total[p.team] = r[p.c]; }); break; }
    const g = (k) => (C[k] < 0 ? '' : plStr(r[C[k]]));
    if (!g('reg') && !g('wp')) continue;
    const p = pts.filter((x) => typeof r[x.c] === 'number');
    out.push({ reg: g('reg'), wp: g('wp'), desc: g('desc'), start: plDate(r[C.start]), end: plDate(r[C.end]), ca: g('ca'), opr: g('opr'), squad: /^chua phan/.test(fold(g('squad'))) ? '' : g('squad'),
      points: p.length ? Math.round(p.reduce((s, x) => s + r[x.c], 0) * 100) / 100 : '',
      days: days.filter((d) => plStr(r[d.c])).map((d) => [d.d, plStr(r[d.c]).slice(0, 4)]) });
  }
  if (!out.length) throw new Error('File không có dòng công việc nào');

  const warn = [];
  const need = new Date(Number(tm[2]), Number(tm[1]), 0).getDate();
  if (uniq(days.map((d) => d.d)).length !== need) warn.push(`File chỉ có ${days.length}/${need} cột ngày`);
  const note = top.filter((t) => t !== title).join(' · ');
  if (/ban nhap/.test(fold(note))) warn.push('File ghi là "Bản nháp" – có thể còn thay đổi');
  plTong(pts, total, out, warn);
  const noDay = out.filter((x) => !x.days.length).length;
  if (noDay) warn.push(`${noDay} dòng không đánh dấu ngày nào`);
  return { month, title, note, rows: out, warn };
}
