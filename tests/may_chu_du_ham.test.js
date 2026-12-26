/* Kiểm tra máy chủ: không file nào gọi hàm đã mất, không khai báo trùng, lịch nhắc ca đặt đúng.
 * Chạy: node tests/may_chu_du_ham.test.js */
const fs = require('fs'), path = require('path'), vm = require('vm');
const dir = path.join(__dirname, '..', 'apps-script');
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.gs')).sort();
const src = files.map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');
let sai = 0;
const ok = (c, m) => { if (!c) { sai++; console.log('SAI: ' + m); } };
const khai = {};
(src.match(/^function \w+/gm) || []).forEach((x) => { const n = x.slice(9); ok(!khai[n], 'khai báo trùng ' + n); khai[n] = 1; });
(src.match(/\b(?:const|let|var) \w+/g) || []).forEach((x) => { khai[x.split(' ')[1]] = 1; });
const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/'(?:[^'\\\n]|\\.)*'/g, "''");
new Set((code.match(/(?<![\w.$])[a-z]\w*_(?=\()/g) || [])).forEach((n) => ok(khai[n], 'gọi hàm không có: ' + n));
const lich = [{ fn: 'shiftReminder' }, { fn: 'dailyRefresh' }];
const tao = (fn) => { const o = { fn: fn }; const b = { timeBased: () => b, everyMinutes: (n) => { o.phut = n; return b; }, create: () => { lich.push(o); } }; return b; };
const ctx = vm.createContext({ console, Logger: { log() {} }, ScriptApp: {
  getProjectTriggers: () => lich.map((o) => ({ o: o, getHandlerFunction: () => o.fn })),
  deleteTrigger: (t) => lich.splice(lich.indexOf(t.o), 1), newTrigger: tao } });
vm.runInContext(src, ctx);
ok(['setupV3', 'installTriggers', 'apDungPhanCap', 'datLichNhacCa', 'dailyRefresh', 'monthClose', 'pushMorning', 'pushSchedule', 'shiftReminder'].every((n) => khai[n]), 'thiếu hàm chạy tay / chạy theo lịch');
vm.runInContext('datLichNhacCa()', ctx);
ok(JSON.stringify(lich) === '[{"fn":"dailyRefresh"},{"fn":"shiftReminder","phut":5}]', 'datLichNhacCa: ' + JSON.stringify(lich));
console.log(sai ? sai + ' chỗ sai' : 'Máy chủ đủ hàm, lịch nhắc đúng');
process.exit(sai ? 1 : 0);
