# Hướng dẫn triển khai (khoảng 10 phút, làm trên máy tính)

## 1. Máy chủ Google Apps Script

1. Mở Google Sheet **VAECO_HAN_ATVSLD_SAG_CSDL** (cơ sở dữ liệu, đã có 398 người dùng, 66 mục checklist, 39 Zone, 4 ca).
2. Menu **Tiện ích mở rộng → Apps Script**.
3. Xóa đoạn mã mặc định, dán toàn bộ nội dung file `Code.gs` (bản đã điền sẵn ID của Sheet). Bấm **Lưu** (biểu tượng đĩa).
4. Bấm biểu tượng ⚙ **Cài đặt dự án** → tick **Hiển thị tệp kê khai "appsscript.json"**. Mở `appsscript.json`, dán nội dung file `apps-script/appsscript.json`, Lưu. (Bước này đặt múi giờ Việt Nam.)
5. Ở thanh trên, chọn hàm **setup** → bấm **Chạy**.
   - Google hỏi quyền: **Xem xét quyền** → chọn tài khoản → **Nâng cao** → **Đi tới … (không an toàn)** → **Cho phép**. (Cảnh báo này xuất hiện với mọi script tự viết chưa qua Google xét duyệt.)
   - Chờ khoảng 1 phút. Nhật ký thực thi báo "Đã cấp mật khẩu mặc định 123456 cho 398 tài khoản".
6. **Triển khai → Tùy chọn triển khai mới** → ⚙ chọn **Ứng dụng web**:
   - Thực thi dưới dạng: **Tôi**
   - Người có quyền truy cập: **Bất kỳ ai**
   - Bấm **Triển khai**, sao chép **URL ứng dụng web** (kết thúc bằng `/exec`).

`setup()` tự tạo: thư mục ảnh `VAECO_ATVSLD_SAG_Drive`, file dữ liệu năm `VAECO_ATVSLD_SAG_DATA_<năm>`, sổ hồ sơ 5 năm `VAECO_ATVSLD_SAG_HOSO_5NAM`, các trigger tự động. Chạy lại `setup()` an toàn (không xóa dữ liệu).

**Khi sửa Code.gs sau này:** Triển khai → Quản lý các lần triển khai → ✏ → Phiên bản: **Phiên bản mới** → Triển khai (giữ nguyên URL).

## 2. Web PWA trên Netlify

1. Sửa `js/config.js`: `API_URL: 'https://script.google.com/macros/s/…/exec'` (URL ở bước 1.6). Nếu để trống, lần đăng nhập đầu tiên app sẽ hỏi URL.
2. Đưa toàn bộ thư mục lên repo GitHub.
3. Vào https://app.netlify.com/start/repos → **GitHub** → chọn repo → giữ nguyên cấu hình (đã có sẵn trong `netlify.toml`: không build, phát hành thư mục gốc) → **Deploy**.
4. Đổi tên site trong **Site configuration → Change site name** (ví dụ `vaeco-atvsld-sag` → `https://vaeco-atvsld-sag.netlify.app`).
5. Mỗi lần đẩy thay đổi lên nhánh `main`, Netlify tự triển khai lại; app trên máy người dùng tự nhận bản mới ở lần mở sau.

(Cách khác: GitHub Pages — repo → **Settings → Pages** → Branch **main** / **(root)**.)

Cài như app: iPhone/iPad (Safari) **Chia sẻ → Thêm vào MH chính**; Android (Chrome) **⋮ → Cài đặt ứng dụng**.

## 3. Cấp mật khẩu lần đầu

- Mọi tài khoản đăng nhập bằng VAECO ID + mật khẩu mặc định `123456`, không bắt buộc đổi. Người mới do U1 thêm và người được đặt lại mật khẩu cũng nhận `123456`.
- Mỗi người có thể tự đổi mật khẩu trong **Tài khoản** (tối thiểu 8 ký tự, có chữ và số).
- Muốn đưa mật khẩu của TẤT CẢ tài khoản về mặc định: mở Apps Script, chọn hàm `datMatKhauMacDinhTatCa`, bấm Chạy (mọi phiên đăng nhập cũ bị hủy).
- Đổi mật khẩu mặc định: sửa hằng `DEFAULT_PASSWORD` trong Code.gs, rồi triển khai phiên bản mới.
- Quên mật khẩu: U1 vào Quản trị → Người dùng → chọn người → **Đặt lại mật khẩu** (về mặc định). U1 quên mật khẩu: chủ sở hữu Sheet mở Apps Script, sửa ID trong hàm `adminResetPassword`, bấm Chạy.
- Lưu ý bảo mật: với mật khẩu chung, ai biết VAECO ID là đăng nhập được thành người đó. Nên khuyến khích U1/U2 tự đổi mật khẩu riêng.

## 4. Quy trình dùng hằng ngày

1. **U2 (ca trưởng/tổ trưởng)** → Phân công → chọn Đội, Zone, ca, tàu, người phụ trách ATVSLĐ và SAG (hoặc "Sao chép từ ngày trước").
2. **Người được phân công** → Kiểm tra → chọn ca của mình → chấm Pass / Fail / NIL theo 4 giai đoạn. Fail → ghi phát hiện, chụp ảnh. Mất mạng vẫn chấm bình thường.
3. Chấm đủ → **Nộp kết quả ca**. Dữ liệu tự gửi khi có mạng (nút đồng bộ trên thanh trên hiện số mục chờ).
4. Sau khi khắc phục: **Phát hiện** → mở phát hiện → nhập biện pháp → **Đã đóng**.
5. **U1/U2** → Tổng quan để theo dõi và xuất CSV; Tra cứu để xem lại ca cũ.

## 5. Lưu ý vận hành

- Giữ Sheet cơ sở dữ liệu ở chế độ **riêng tư** (không chia sẻ link). App truy cập dữ liệu qua Apps Script bằng tài khoản chủ sở hữu.
- Link ảnh trong Sheet mở được với người có quyền xem thư mục `VAECO_ATVSLD_SAG_Drive`. Trong app, mọi người dùng đã đăng nhập đều xem được ảnh.
- Email cảnh báo thiết bị: điền `owner_email` cho từng thiết bị, hoặc thêm thuộc tính dự án `ALERT_EMAIL` (Apps Script → Cài đặt dự án → Thuộc tính tập lệnh).
- Mục checklist đã dùng: nên tạo mục mới (mã mới) và ngưng mục cũ thay vì sửa nội dung, để lịch sử rõ ràng.
- Phiên bản mới của web: tăng `VERSION` trong `sw.js` để máy người dùng tải bản mới.
