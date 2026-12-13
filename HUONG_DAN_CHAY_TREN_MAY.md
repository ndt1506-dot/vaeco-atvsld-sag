# Chạy app trên máy (localhost) để sửa

## 1. Chạy

Bấm đúp **`CHAY_TREN_MAY.bat`**.

- Một cửa sổ đen mở ra, trình duyệt tự mở **http://localhost:5500/**. Nếu cổng 5500 đang bận (cửa sổ khác, VS Code Live Server…), app tự chuyển sang 5501, 5502… – xem địa chỉ ghi trong cửa sổ đen.
- Không cần cài gì thêm: dùng PowerShell có sẵn trong Windows.
- Sửa file xong, bấm **F5** trên trình duyệt là thấy thay đổi.
- Đóng cửa sổ đen là tắt app.

Nếu Windows hỏi về tường lửa hoặc SmartScreen: chọn **Cho phép** hoặc **Vẫn chạy (Run anyway)**.

Khi chạy trên `localhost`, app tự tắt bộ nhớ đệm (service worker), để sửa xong F5 là thấy ngay. Muốn thử thông báo đẩy hoặc chế độ offline thì mở **http://localhost:5500/?sw=1**.

> **Lưu ý:** bản chạy trên máy vẫn dùng **máy chủ thử** (Google Apps Script, link trong `js/config.js`). Dữ liệu bạn nhập trên localhost là dữ liệu thật của máy chủ thử, giống hệt GitHub Pages.

## 2. Sửa ở đâu

Nên mở cả thư mục bằng **VS Code** (File → Open Folder).

| Muốn sửa | File |
|---|---|
| Màu, kích thước, bố cục | `styles.css` (các khối mới nhất nằm cuối file) |
| Khung trang, màn hình đăng nhập, thanh menu | `index.html` |
| Hoạt cảnh mở app | `js/intro.js` |
| Thông tin chung (bảng tuần, thẻ người, chi tiết phiếu) | `js/info.js` |
| Phân công (lưới, bút SAG/ATVSLĐ, lọc zone/tổ) | `js/assign.js` |
| Triển khai: checklist, ký, nộp, Zalo, in, theo dõi | `js/deploy.js` |
| Nút camera / finding báo nhanh | `js/quick.js`, `js/photo.js` |
| Tra cứu, Thống kê | `js/reports.js` |
| Quản trị (người dùng, đổi quyền, thêm nhiều người, hạng mục) | `js/admin.js` |
| Dùng chung: gọi máy chủ, lưu trên máy, toast, bảng trượt, số phiên bản | `js/core.js` |
| Khởi động app, đăng nhập | `js/main.js` |
| Thông báo đẩy | `js/push.js` |
| Link máy chủ (API_URL) | `js/config.js` |
| Máy chủ (Google Apps Script) | `apps-script/Code.gs` |
| Logo, biểu tượng | `img/`, `icons/` |

## 3. Đưa bản đã sửa lên mạng

**a) Tăng số phiên bản** để điện thoại biết có bản mới. Sửa ở cả 2 chỗ:

- `js/core.js`: `APP_VERSION = '3.1.5-preview'`
- `sw.js`: `VERSION = 'vaeco-sag-atvsld-v3.1.5-preview'`

**b) Lên GitHub Pages (bản xem thử).** Vào github.com/ndt1506-dot/vaeco-atvsld-sag, chọn nhánh **main**, rồi chọn **Add file → Upload files**.

- Kéo các file đã sửa vào **đúng thư mục**. File trong `js/` thì upload ở trang của thư mục `js`.
- Bấm **Commit changes**, chờ trang chuyển về danh sách file.
- Sau khoảng 1 phút, trang https://ndt1506-dot.github.io/vaeco-atvsld-sag/ có bản mới.

**c) Nếu có sửa máy chủ (`apps-script/Code.gs`):**

1. Mở dự án Apps Script **"VAECO SAG ATVSLD v3 - may chu thu"** và dán toàn bộ `Code.gs` vào.
2. Thay `'__LINKBCC_ID__'` bằng mã trong file `apps-script/LINKBCC_ID.local.txt`.
3. Bấm Lưu (Ctrl+S).
4. Vào **Triển khai → Quản lý các tùy chọn triển khai**, bấm ✏️, chọn **Phiên bản mới**, rồi bấm **Triển khai**. Link máy chủ giữ nguyên.
5. Nếu bản mới có đổi lịch tự động: chọn hàm **installTriggers** rồi bấm **Chạy** một lần.

**Lịch tự động của máy chủ** (quét 9 đơn vị: Đội 1–6, SCCT, PVBD, PKT; danh sách ở tab SETTINGS, dòng `scan_teams`):
- 0:15 ngày 1 hằng tháng: đóng sổ tháng cũ (lưu trữ), tạo sổ tháng mới trong thư mục Drive riêng của tháng (Thang/<năm>/Thang_MM-YYYY). Đội nào bảng chấm công chưa sang tháng mới thì tạm lấy danh sách người + tổ của tháng trước; cấp P1/P2/P3 giữ từ tháng trước.
- 12:00 và 23:30 hằng ngày: quét lại bảng chấm công các đội, cập nhật sổ tháng app đang dùng. Người đã được phân công mà nay nghỉ → ô đỏ trong Phân công, P2 của đội nhận thông báo để chọn người thay.
- Đầu mối P2: tab `DAU_MOI_P2` trong sổ hệ thống. Chỉ người trong danh sách là P2 (P1 giữ P1). Sửa danh sách xong chạy hàm **apDungDauMoiP2** (hoặc đợi lần quét kế tiếp).
- Cần cập nhật ngay: trong app bấm **Đọc lại bảng chấm công** (Quản trị hoặc Phân công).

Không đưa file `LINKBCC_ID.local.txt` lên GitHub. File này đã nằm trong `.gitignore`, và repo GitHub đang để công khai.

## 4. Thử trên điện thoại

`localhost` chỉ mở được trên chính máy tính này. Muốn xem trên điện thoại, đưa bản sửa lên GitHub Pages (mục 3b) rồi mở link trên điện thoại.
