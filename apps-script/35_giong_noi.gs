/* 35_giong_noi.gs – Nút Nói: đổi đoạn ghi âm thành chữ bằng AI của Google (Gemini Transcribe). (v4.8) */

/* ============================ NGHE BẰNG AI CỦA GOOGLE ============================
 * Cấu hình ở Script Properties (Cài đặt dự án → Thuộc tính tập lệnh), KHÔNG để trong code vì repo công khai:
 *   V3_GEMINI_KEY    khóa API, tạo ở https://aistudio.google.com/apikey . Chưa có khóa thì phần này tự tắt, nút Nói nghe như trước.
 *   V3_GEMINI_MODEL  tên mô hình khác (không bắt buộc)
 * Điền khóa xong chạy thuNgheGoogle() để biết khóa dùng được chưa.
 * Khóa chỉ nằm ở máy chủ, không gửi xuống điện thoại. Đoạn ghi âm chuyển thẳng cho Google, máy chủ không lưu.
 * Khóa miễn phí (12/2026): 30 lượt/phút và 300 lượt/ngày cho cả trung tâm; Google được dùng đoạn ghi âm để cải thiện sản phẩm.
 * Khóa có bật thanh toán: khoảng 0,0032 USD mỗi phút nói, Google không dùng đoạn ghi âm.
 * Google lỗi, chậm hay hết lượt thì app lấy chữ do máy người dùng tự nghe (js/lib/nghe_offline.js).
 */
const NGHE_MODEL = 'gemini-transcribe-1';
const NGHE_MAX_B64 = 6e6; // app ghi tối đa 2 phút, khoảng 5,1 triệu ký tự
/** Từ riêng của nghề để mô hình ưu tiên. Google khuyên không quá 100 từ và không đưa chữ thường ngày. */
const NGHE_TU = ['SAG', 'ATVSLĐ', 'VAECO', 'FOD', 'GSE', 'PPE', 'APU', 'GPU', 'MSDS', 'MEK', 'AOG',
  'hangar', 'dock', 'thang dock', 'cargo', 'buồng cargo', 'cabin', 'cockpit', 'galley', 'lavatory', 'panel', 'fan cowl', 'cowling', 'spoiler', 'flap', 'slat',
  'winglet', 'pylon', 'sensor', 'connector', 'sealant', 'lock wire', 'Skydrol', 'towbar', 'jack', 'tool box', 'trolley', 'container', 'tag', 'job card', 'checklist', 'cover', 'đèn exit',
  'giẻ lau', 'giẻ dính dầu', 'dầu mỡ', 'dầu thủy lực', 'khay hứng dầu', 'rào chắn', 'cọc tiêu', 'biển cảnh báo', 'dây cảnh báo', 'chèn bánh', 'dây tiếp địa',
  'xe thang', 'xe nâng', 'xe đầu kéo', 'cần kéo', 'bàn nâng', 'giàn giáo', 'tay vịn', 'lan can', 'sàn thao tác', 'dây an toàn', 'dây cứu sinh',
  'kính bảo hộ', 'găng tay', 'bịt tai', 'mũ bảo hộ', 'giày bảo hộ', 'áo phản quang', 'bình chữa cháy', 'tủ cứu hỏa', 'lối thoát hiểm', 'vòi rửa mắt',
  'tủ hóa chất', 'chất thải nguy hại', 'bình khí nén', 'bình ni tơ', 'bình ô xy', 'máy nén khí', 'ống khí nén', 'tủ điện', 'ổ cắm', 'dây điện hở'];

function ngheKey_() { return String(props_().getProperty(P + 'GEMINI_KEY') || '').trim(); }

/** Lệnh 'nghe' { audio: file WAV viết dạng base64 } → { text }. App biết máy chủ có khóa nhờ cờ `nghe` của lệnh master (01_http.gs). */
function nghe_(b) {
  const key = ngheKey_();
  if (!key) return { ok: false, code: 'NGHE_TAT', error: 'Máy chủ chưa có khóa AI của Google' };
  const audio = String(b.audio || '');
  if (audio.slice(0, 5) !== 'UklGR' || audio.length > NGHE_MAX_B64) return { ok: false, code: 'NGHE', error: 'Đoạn ghi âm không hợp lệ' };
  const cache = CacheService.getScriptCache();
  if (cache.get('nghe:nghi')) return { ok: false, code: 'NGHE', error: 'AI của Google đang tạm nghỉ' };
  const r = ngheGoi_(key, audio);
  if (r.code === 200) return { ok: true, text: r.text };
  Logger.log('Nghe bằng Google lỗi ' + r.code + ': ' + r.error);
  if (r.code === 429) cache.put('nghe:nghi', '1', 60); // hết lượt: nghỉ một phút để app khỏi chờ
  else if (r.hong) cache.put('nghe:nghi', '1', 600);
  return { ok: false, code: 'NGHE', error: 'AI của Google chưa trả lời được (' + r.code + ')' };
}
/** Gọi Google, quá tải thì thử lại một lần. → { code, text } hoặc { code, error, hong: khóa hoặc tên mô hình không dùng được } */
function ngheGoi_(key, audio) {
  const model = String(props_().getProperty(P + 'GEMINI_MODEL') || '').trim() || NGHE_MODEL;
  const req = {
    method: 'post', contentType: 'application/json; charset=utf-8', muteHttpExceptions: true, headers: { 'x-goog-api-key': key },
    payload: JSON.stringify({
      contents: [{ parts: [{ inlineData: { mimeType: 'audio/wav', data: audio } }] }],
      generationConfig: { audioTranscriptionConfig: { languageCodes: ['vi-VN'], customVocabulary: NGHE_TU } },
    }),
  };
  let code = 0, body = '';
  for (let i = 0; i < 2; i++) {
    if (i) Utilities.sleep(1000);
    try {
      const res = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent', req);
      code = res.getResponseCode(); body = res.getContentText('UTF-8');
    } catch (e) { code = 0; body = String(e.message || e); }
    if ([0, 429, 500, 503].indexOf(code) < 0) break;
  }
  let j = {};
  try { j = JSON.parse(body); } catch (e) { /* không phải JSON */ }
  if (code !== 200) return { code: code, error: (j.error && j.error.message) || body.slice(0, 200), hong: [401, 403, 404].indexOf(code) >= 0 || /API_KEY_INVALID/.test(body) };
  const parts = (((j.candidates || [])[0] || {}).content || {}).parts || []; // câu dài có thể chia nhiều phần
  return { code: code, text: parts.map((p) => p.text || (p.audioTranscription || {}).text || '').join(' ').replace(/\s+/g, ' ').trim() };
}

/** Chạy tay sau khi điền khóa: gửi thử một giây im lặng rồi báo kết quả ở Nhật ký thực thi. */
function thuNgheGoogle() {
  const key = ngheKey_();
  if (!key) { Logger.log('Chưa có khóa. Thêm thuộc tính ' + P + 'GEMINI_KEY ở Cài đặt dự án → Thuộc tính tập lệnh.'); return; }
  CacheService.getScriptCache().remove('nghe:nghi');
  const n = 32000, so = (x, k) => Array.from({ length: k }, (_, i) => (x >> (8 * i)) & 255), chu = (s) => s.split('').map((c) => c.charCodeAt(0));
  const wav = [].concat(chu('RIFF'), so(36 + n, 4), chu('WAVEfmt '), so(16, 4), so(1, 2), so(1, 2), so(16000, 4), so(32000, 4), so(2, 2), so(16, 2), chu('data'), so(n, 4), Array(n).fill(0));
  const r = ngheGoi_(key, Utilities.base64Encode(wav.map((x) => (x > 127 ? x - 256 : x))));
  Logger.log(r.code === 200 ? 'Khóa dùng được. Mở lại app khi có mạng là nút Nói dùng AI của Google.' : 'Chưa dùng được, Google báo ' + r.code + ': ' + r.error);
}

/** Phiên bản của file này – lệnh ping liệt kê để biết đã dán đủ, đúng file chưa. Sửa file thì tăng số này. */
function ver_35_giong_noi_() { return '4.8.0'; }
