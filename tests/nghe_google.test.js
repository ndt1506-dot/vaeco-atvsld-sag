/* tests/nghe_google.test.js – Nút Nói nghe bằng AI của Google: máy chủ (apps-script/35_giong_noi.gs) và cách app chọn giữa Google với máy tự nghe
 * (NGHE.doiChu trong js/lib/nghe_offline.js).
 * Chạy: node tests/nghe_google.test.js   (không cần mạng, không cần khóa: Google là đồ giả, Node ≥ 18). Thoát mã 1 nếu có chỗ sai. */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
let pass = 0, fail = 0;
const eq = (name, a, b) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x === y) pass++; else { fail++; console.log(`SAI  ${name}\n     nhận ${x}\n     cần  ${y}`); } };

/* ---------- máy chủ, Google giả ---------- */
function mayChu(files = ['00_cau_hinh', '01_http', '35_giong_noi']) {
  const t = { props: {}, nho: {}, goi: [], log: [], tra: [] }; // tra: các câu trả lời lần lượt [mã, nội dung]
  const cx = vm.createContext({
    Logger: { log: (s) => t.log.push(String(s)) }, Utilities: { sleep() {}, base64Encode: (b) => Buffer.from(b.map((x) => x & 255)).toString('base64') },
    CacheService: { getScriptCache: () => ({ get: (k) => (k in t.nho ? '1' : null), put: (k, v, s) => { t.nho[k] = s; }, remove: (k) => { delete t.nho[k]; } }) },
    ContentService: { createTextOutput: (s) => ({ setMimeType: () => JSON.parse(s) }), MimeType: {} },
    UrlFetchApp: { fetch(url, o) { t.goi.push({ url, ...o }); const [ma, nd] = t.tra.shift() || [200, {}]; if (!ma) throw new Error('DNS'); return { getResponseCode: () => ma, getContentText: () => JSON.stringify(nd) }; } },
  });
  vm.runInContext('function props_() { return { getProperty: (k) => PROPS[k] || null }; } function auth_() { return { vaeco_id: "VAE00001", role: "P4_SAG" }; } function master_() { return { ok: true, version: VERSION }; }', cx);
  cx.PROPS = t.props;
  // các hàm nghiệp vụ khác không dùng tới ở đây
  const co = new Set([...files.map((f) => read(`apps-script/${f}.gs`)).join('\n').matchAll(/^function (\w+)/gm)].map((m) => m[1]).concat('props_', 'auth_', 'master_'));
  for (const m of read('apps-script/01_http.gs').matchAll(/fn: (\w+_)\b/g)) if (!co.has(m[1])) { co.add(m[1]); vm.runInContext(`function ${m[1]}() {}`, cx); }
  files.forEach((f) => vm.runInContext(read(`apps-script/${f}.gs`), cx, { filename: f }));
  t.gui = (b) => JSON.parse(JSON.stringify(cx.doPost({ postData: { contents: JSON.stringify({ cv: '4.13.0', ...b }) } })));
  t.chay = (s) => vm.runInContext(s, cx);
  return t;
}
const cau = (...parts) => [200, { candidates: [{ content: { parts: parts.map((text) => ({ text })) } }] }];
const WAV = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(400)]).toString('base64');

{
  const t = mayChu();
  eq('chưa có khóa: app không được báo là có', t.gui({ action: 'master' }).nghe, false);
  eq('chưa có khóa: lệnh nghe trả lời rõ', [t.gui({ action: 'nghe', audio: WAV }).code, t.goi.length], ['NGHE_TAT', 0]);

  t.props.V3_GEMINI_KEY = ' khoa-thu ';
  eq('có khóa: báo cho app', t.gui({ action: 'master' }), { ok: true, version: t.chay('VERSION'), nghe: true });
  t.tra = [cau('Giẻ lau bị bẩn,', 'sàn bị bẩn.')];
  const r = t.gui({ action: 'nghe', audio: WAV }), g = t.goi[0], p = JSON.parse(g.payload);
  eq('câu chia nhiều phần thì ghép đủ', r, { ok: true, text: 'Giẻ lau bị bẩn, sàn bị bẩn.' });
  eq('địa chỉ gọi', g.url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-transcribe-1:generateContent');
  eq('khóa nằm ở header', [g.headers, g.method, JSON.stringify(p).includes('khoa-thu')], [{ 'x-goog-api-key': 'khoa-thu' }, 'post', false]);
  eq('đoạn ghi âm giữ nguyên', p.contents, [{ parts: [{ inlineData: { mimeType: 'audio/wav', data: WAV } }] }]);
  const c = p.generationConfig.audioTranscriptionConfig;
  eq('tiếng Việt', c.languageCodes, ['vi-VN']);
  eq('từ riêng: không quá 100, không trùng', [c.customVocabulary.length <= 100, new Set(c.customVocabulary).size === c.customVocabulary.length, c.customVocabulary.includes('giẻ lau')], [true, true, true]);
  t.tra = [[200, { candidates: [{ content: { parts: [{ audioTranscription: { text: 'sàn bị bẩn' } }] } }] }]];
  eq('chữ nằm ở audioTranscription', t.gui({ action: 'nghe', audio: WAV }).text, 'sàn bị bẩn');
  t.tra = [[200, { candidates: [{}] }]];
  eq('Google không nghe ra gì', t.gui({ action: 'nghe', audio: WAV }), { ok: true, text: '' });

  t.goi.length = 0;
  eq('không phải file WAV thì không gửi', [t.gui({ action: 'nghe', audio: 'AAAA' }).code, t.gui({ action: 'nghe' }).code, t.gui({ action: 'nghe', audio: 'UklGR' + 'A'.repeat(6e6) }).code, t.goi.length], ['NGHE', 'NGHE', 'NGHE', 0]);
  t.tra = [[503, {}], cau('được')];
  eq('quá tải thì thử lại một lần', [t.gui({ action: 'nghe', audio: WAV }).text, t.goi.length], ['được', 2]);
  t.tra = [[0], [0]];
  eq('không nối được tới Google', [t.gui({ action: 'nghe', audio: WAV }).code, t.nho], ['NGHE', {}]);
  t.goi.length = 0; t.tra = [[429, { error: { message: 'Resource exhausted' } }], [429, {}]];
  eq('hết lượt: nghỉ một phút', [t.gui({ action: 'nghe', audio: WAV }).code, t.nho], ['NGHE', { 'nghe:nghi': 60 }]);
  eq('đang nghỉ thì trả lời ngay, không gọi Google', [t.gui({ action: 'nghe', audio: WAV }).code, t.goi.length], ['NGHE', 2]);
  t.nho['nghe:nghi'] = 60; t.log.length = 0; t.tra = [cau('')];
  t.chay('thuNgheGoogle()');
  const thu = Buffer.from(JSON.parse(t.goi[2].payload).contents[0].parts[0].inlineData.data, 'base64');
  eq('thử khóa: bỏ nghỉ, gửi một giây im lặng', [t.nho, thu.length, thu.toString('latin1', 0, 4), thu.readUInt32LE(24), thu.readUInt32LE(40), /^Khóa dùng được/.test(t.log[0])], [{}, 32044, 'RIFF', 16000, 32000, true]);
  t.log.length = 0; t.tra = [[400, { error: { message: 'API key not valid.', details: [{ reason: 'API_KEY_INVALID' }] } }]];
  eq('khóa sai: nghỉ 10 phút', [t.gui({ action: 'nghe', audio: WAV }).code, t.nho, t.log], ['NGHE', { 'nghe:nghi': 600 }, ['Nghe bằng Google lỗi 400: API key not valid.']]);
}
{
  const t = mayChu(['00_cau_hinh', '01_http']); // mới dán 01_http.gs, chưa dán 35_giong_noi.gs
  eq('thiếu file 35 thì các lệnh khác vẫn chạy', [t.gui({ action: 'master' }).nghe, t.gui({ action: 'nghe', audio: WAV }).ok], [false, false]);
}

/* ---------- app: lấy chữ của Google hay của máy ---------- */
function app({ nghe = true, onLine = true, cfg = {}, google, may, ms = 1 } = {}) {
  const t = { gui: [], hoi: [], cfg: { ready: 'giong-noi-offline-v2', ...cfg } };
  const kho = { getItem: () => JSON.stringify(t.cfg), setItem: (k, v) => { t.cfg = JSON.parse(v); } };
  const cx = vm.createContext({
    document: { addEventListener() {} }, localStorage: kho, navigator: { onLine, mediaDevices: { getUserMedia() {} } }, WebAssembly, btoa, console,
    S: { master: { nghe } }, micApi: () => null, setTimeout: (f, n) => setTimeout(f, n / 100), clearTimeout,
    api: async (a, b) => { t.gui.push([a, b]); await new Promise((ok) => setTimeout(ok, ms)); if (google instanceof Error) throw google; return { text: google }; },
  });
  cx.window = Object.assign(cx, { Worker: 1, caches: 1, DecompressionStream: 1, AudioContext: 1, OfflineAudioContext: 1 });
  vm.runInContext(read('js/lib/nghe_offline.js') + '\n;globalThis.NGHE = NGHE;', cx);
  t.N = cx.NGHE;
  t.N.hoi = async (m) => { t.hoi.push(m.type); if (m.type === 'sua') return { text: `soát(${m.text}|${m.may}|${m.giong})` }; if (may instanceof Error) throw may; return { text: may, chac: -0.4 }; };
  t.chu = () => t.N.doiChu(Float32Array.from([0, 0.5, -0.5, 2, -2]));
  return t;
}
(async () => {
  let t = app({ google: 'G', may: 'M', cfg: { giong: -0.1 } });
  eq('có khóa, có mạng: dùng Google, máy soát lại', [t.N.shouldUse(), await t.chu(), t.hoi], [true, 'soát(G|M|-0.4)', ['run', 'sua']]);
  const wav = Buffer.from(t.gui[0][1].audio, 'base64');
  eq('gửi đúng file WAV 16 kHz', [t.gui[0][0], wav.toString('latin1', 0, 4), wav.toString('latin1', 8, 16), wav.readUInt32LE(4), wav.readUInt16LE(22), wav.readUInt32LE(24), wav.readUInt16LE(34), wav.readUInt32LE(40), wav.length],
    ['nghe', 'RIFF', 'WAVEfmt ', 46, 1, 16000, 16, 10, 54]);
  eq('mẫu âm thanh', [0, 1, 2, 3, 4].map((i) => wav.readInt16LE(44 + 2 * i)), [0, 16383, -16383, 32767, -32767]);
  eq('máy vẫn quen dần giọng', t.cfg.giong.toFixed(2), '-0.16');

  t = app({ google: new Error('429'), may: 'M' });
  eq('Google lỗi: lấy chữ của máy', await t.chu(), 'M');
  eq('Google vừa lỗi: lượt sau dùng máy luôn', [t.N.dungGoogle(), t.N.shouldUse(), await t.chu(), t.gui.length], [false, true, 'M', 1]);
  t.N.ggLoi = Date.now() - 61000;
  eq('một phút sau gọi lại Google', t.N.dungGoogle(), true);
  t = app({ google: 'G', may: 'M', ms: 400 });
  eq('Google chậm: lấy chữ của máy', await t.chu(), 'M');
  t = app({ google: '', may: 'M' });
  eq('Google không nghe ra gì: lấy chữ của máy, không coi là lỗi', [await t.chu(), t.N.dungGoogle()], ['M', true]);
  t = app({ google: 'G', may: '' });
  eq('máy không nghe ra gì: lấy câu của Google', await t.chu(), 'G');
  t = app({ google: 'G', may: new Error('hỏng') });
  eq('máy lỗi: lấy câu của Google, lần sau kiểm tra lại bộ nghe', [await t.chu(), t.cfg.ready], ['G', false]);
  t = app({ google: 'G', cfg: { ready: false } });
  eq('máy chưa tải bộ nghe: vẫn dùng Google', [t.N.shouldUse(), await t.chu(), t.hoi], [true, 'G', []]);
  t = app({ google: new Error('x'), cfg: { ready: false } });
  eq('chỉ trông vào Google mà Google lỗi', [await t.chu(), t.N.shouldUse()], [null, false]);
  const tat = Object.assign(new Error('chưa có khóa'), { code: 'NGHE_TAT' });
  t = app({ google: tat, may: 'M' });
  eq('máy chủ vừa bỏ khóa', [await t.chu(), t.N.dungGoogle(), (t.N.ggLoi = 0, t.N.dungGoogle())], ['M', false, false]);
  for (const [ten, o] of Object.entries({ 'máy chủ chưa có khóa': { nghe: false }, 'mất mạng': { onLine: false }, 'người dùng tắt': { cfg: { ai: false } } })) {
    t = app({ google: 'G', may: 'M', ...o });
    eq(ten + ': máy tự nghe, không gửi gì đi', [t.N.shouldUse(), await t.chu(), t.gui.length], [true, 'M', 0]);
  }
  console.log(`${pass} đúng, ${fail} sai`);
  process.exit(fail ? 1 : 0);
})();
