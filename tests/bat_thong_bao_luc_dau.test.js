/* Bước "Bật thông báo" khi mới vào app (web 4.21.0): chọn màn theo trạng thái máy, nội dung từng màn, chỗ gọi lúc vào app.
 * Chạy: node tests/bat_thong_bao_luc_dau.test.js */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
let dung = 0, sai = 0;
const eq = (ten, a, b) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x === y) dung++; else { sai++; console.log(`SAI  ${ten}\n     nhận ${x}\n     cần  ${y}`); } };

const nav = { userAgent: '' };
const cl = vm.createContext({ console, Date, navigator: nav, location: { host: 'vaeco-han-sag-atvsld.netlify.app' }, window: { matchMedia: () => ({ matches: false }) }, WEB_DOI: { on: false } });
vm.runInContext(read('js/core/tien_ich.js').match(/^const esc = .*$/m)[0], cl);
vm.runInContext(read('js/lib/push.js'), cl, { filename: 'push.js' });
const view = (o) => vm.runInContext(`pushWelcomeView(${JSON.stringify(o)})`, cl);
const html = (v, msg) => vm.runInContext(`pushWelcomeHtml(${JSON.stringify(v)}, ${JSON.stringify(msg || '')})`, cl);

/* chọn màn */
eq('lần đầu, chưa bật → màn Bật thông báo', view({ done: false, st: 'off' }), 'off');
eq('lần đầu, iPhone chưa cài app → màn cài app', view({ done: false, st: 'install', ios: true, ver: 17.2 }), 'install');
eq('iPhone dưới iOS 16.4 → màn cập nhật iOS', [view({ done: false, st: 'install', ios: true, ver: 16.03 }), view({ done: false, st: 'install', ios: true, ver: 15.7 })], ['old_ios', 'old_ios']);
eq('iOS 16.4 đúng mốc vẫn là cài app', view({ done: false, st: 'install', ios: true, ver: 16.04 }), 'install');
eq('iPad không đọc được số iOS → cài app', view({ done: false, st: 'install', ios: true, ver: null }), 'install');
eq('máy đang chặn → màn mở chặn', view({ done: false, st: 'denied' }), 'denied');
eq('đã bật sẵn / không hỗ trợ: không hiện, ghi là xong', [view({ done: false, st: 'on' }), view({ done: false, st: 'unsupported' })], ['skip', 'skip']);
eq('đã qua bước chào, chưa bật → hộp nhắc cũ (1 ngày/lần)', [view({ done: true, st: 'off' }), view({ done: true, st: 'install', ios: true, ver: 17 }), view({ done: true, st: 'denied' })], ['prompt', 'prompt', 'prompt']);
eq('đã qua bước chào, đã bật → không gì', [view({ done: true, st: 'on' }), view({ done: true, st: 'unsupported' })], [null, null]);
eq('trong web đội → không hiện gì', [view({ webDoi: true, done: false, st: 'off' }), view({ webDoi: true, done: true, st: 'off' })], [null, null]);

/* số iOS */
const ver = (ua) => vm.runInContext(`iosVer(${JSON.stringify(ua)})`, cl);
eq('đọc số iOS', [ver('Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X)'), ver('(iPhone; CPU iPhone OS 16_3_1 like Mac OS X)'), ver('(iPad; CPU OS 16_4 like Mac OS X)'), ver('Macintosh; Intel Mac OS X 10_15_7')], [17.02, 16.03, 16.04, null]);

/* nội dung */
const off = html('off');
eq('màn bật: có nút Bật và Để sau', [/id="tbwOn"/.test(off), /id="tbwLater"/.test(off)], [true, true]);
eq('màn bật: ba lúc app báo', ['Khi được phân công', '7:00 sáng ngày có ca', 'Lúc vào ca và trước khi hết ca'].map((t) => off.includes(t)), [true, true, true]);
eq('màn bật: dặn chọn Cho phép', /Cho phép/.test(off), true);
eq('lỗi hiện trong màn, chữ được thoát', html('off', 'Cần có <b>mạng</b>').includes('Cần có &lt;b&gt;mạng&lt;/b&gt;'), true);
const ins = html('install');
eq('màn cài app: 3 bước, nút Đã hiểu, không có nút Bật', [(ins.match(/<li>/g) || []).length, /Đã hiểu/.test(ins), /tbwOn/.test(ins)], [3, true, false]);
eq('màn cài app: Chia sẻ + Thêm vào MH chính', [/Chia sẻ/.test(ins), /Thêm vào MH chính/.test(ins)], [true, true]);
eq('màn iOS cũ: nói iOS 16.4', /iOS 16\.4/.test(html('old_ios')), true);
nav.userAgent = 'Mozilla/5.0 (Linux; Android 14) Chrome/131';
const den = html('denied');
eq('màn chặn (Android): ổ khóa, Kiểm tra lại, Để sau', [/ổ khóa/.test(den), /id="tbwRe"/.test(den), /id="tbwLater"/.test(den)], [true, true, true]);
nav.userAgent = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X)';
eq('màn chặn (iPhone): Cài đặt của iPhone', /Cài đặt của iPhone/.test(html('denied')), true);
eq('màn đã bật: nút Vào app', /id="tbwGo"/.test(html('ok')), true);
eq('mọi màn đều có tiêu đề h2', ['off', 'install', 'old_ios', 'denied', 'ok'].every((v) => /<h2>/.test(html(v))), true);

/* chỗ gọi, tên miền, phiên bản */
const main = read('js/main.js');
eq('vào app thì gọi pushOnEnter (không gọi thẳng maybePromptPush)', [/pushOnEnter\(\)/.test(main), /maybePromptPush\(\)/.test(main)], [true, false]);
const push = read('js/lib/push.js');
eq('hộp nhắc cũ không ghi cứng tên miền', /vaeco-atvsld-sag\.netlify\.app/.test(push), false);
eq('bước chào chờ hoạt cảnh mở app xong', /await introGone\(\)/.test(push), true);
const av = /APP_VERSION = '([\d.]+)'/.exec(read('js/core/quyen.js'))[1], sv = /VERSION = 'vaeco-sag-atvsld-v([\d.]+)'/.exec(read('sw.js'))[1];
eq('APP_VERSION = VERSION trong sw.js', av, sv);
eq('phiên bản 4.21.0', av, '4.21.0');
const css = read('styles.css');
eq('CSS của màn có trong styles.css', [/\.tbw \{/.test(css), /\.tbw-foot/.test(css)], [true, true]);
eq('không trùng id với màn đổi mật khẩu (pw…)', /id="pw[A-Z]/.test(push), false);

console.log(`\n${dung} đúng, ${sai} sai`);
process.exit(sai ? 1 : 0);
