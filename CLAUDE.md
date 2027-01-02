# CLAUDE.md – VAECO HAN · Checklist SAG & ATVSLĐ (bản 4.x)

Tài liệu này dành cho người (hoặc Claude) tiếp quản việc sửa app. Đọc hết file này trước khi sửa. Người dùng là người Việt: **trả lời bằng tiếng Việt**.

> Thông tin riêng (ID bảng tính, ID dự án Apps Script, tài khoản Netlify, quy trình cụ thể) **không nằm trong repo công khai này**. Chúng ở file `BAN_GIAO_RIENG.md` trong gói bàn giao mà chủ app giữ. Không bao giờ đưa ID bảng tính, danh sách nhân viên, mật khẩu vào repo (repo đang **công khai**).

---

## 1. App là gì

PWA (web cài được như app, chạy được khi mất mạng) cho Trung tâm Bảo dưỡng Nội trường Hà Nội – VAECO:

- **Phân công** kiểm tra SAG và ATVSLĐ theo ngày, dựa trên bảng chấm công tháng của từng đội.
- **Triển khai**: người được giao điền checklist, ghi finding kèm ảnh, khắc phục.
- **Báo nhanh** finding ngoài phiếu, **Thông tin chung** (lịch), **Tra cứu**, **Thống kê**, **Quản trị** người dùng/quyền/hạng mục.
- **Thông báo đẩy**: khi được giao, 7:00 sáng ngày làm, 30 phút trước giờ vào ca.

| Thành phần | Ở đâu |
|---|---|
| Web chính thức | https://vaeco-han-sag-atvsld.netlify.app (Netlify, tự triển khai khi nhánh `main` thay đổi) |
| Repo | https://github.com/ndt1506-dot/vaeco-atvsld-sag (công khai). Nhánh `main` = bản chạy thật; `preview` = bản thử |
| Bản thử (tùy chọn) | GitHub Pages https://ndt1506-dot.github.io/vaeco-atvsld-sag/ (bật/tắt ở Settings → Pages) |
| Máy chủ | Google Apps Script Web App (từ v4.2: nhiều file `apps-script/*.gs` trong cùng một dự án), chạy dưới tài khoản Google của chủ hệ thống |
| Dữ liệu | Google Sheets + Google Drive của chủ hệ thống (xem mục 4) |

## 2. Kiến trúc

```
Trình duyệt / điện thoại (PWA, không build)            Google Apps Script (*.gs)                Google Sheets / Drive
index.html + js/*.js + styles.css + sw.js  ── POST JSON ──▶  doPost → ROUTES[action]  ──▶  Sổ hệ thống, sổ tháng, ảnh
IndexedDB (js/db.js) giữ phiếu/ảnh khi offline  ◀── JSON ──                                  File "Tổng hợp bảng chấm công" (chỉ đọc)
Service worker (sw.js) cache app                                                               (tab LINKBCC → bảng chấm công từng đội)
```

- **Không có bước build**, không framework, không npm. Sửa file là xong; Netlify phát hành nguyên thư mục gốc (`netlify.toml`).
- Mọi lời gọi: `fetch(API_URL, {method:'POST', body: JSON.stringify({action, token, cv: APP_VERSION, ...})})` (hàm `api()` trong `js/core/api.js`). Content-Type `text/plain` để tránh CORS preflight của Apps Script.
- `API_URL` nằm trong `js/config.js` (URL Web App kết thúc `/exec`; URL không đổi khi triển khai phiên bản mới).
- Đăng nhập: mã VAECO + mật khẩu → token ký HMAC (bí mật ở Script Properties `V3_TOKEN_SECRET`). `token_ver` trong USERS tăng khi đổi quyền → token cũ hết hạn, người đó phải đăng nhập lại.

## 3. Bản đồ mã nguồn

### Frontend (`js/`, nạp theo thứ tự trong `index.html`; từ v4.2 chia thư mục)
Không có bước build: mỗi file là một thẻ `<script>`, dùng chung biến toàn cục. **Thứ tự nạp quan trọng** (file sau dùng được hàm của file trước khi chạy lệnh ngay lúc nạp). Thêm/đổi tên file phải sửa cả `index.html` **và** danh sách `ASSETS` trong `sw.js`.
| File | Vai trò |
|---|---|
| `config.js` | `API_URL`, tên đơn vị |
| `lib/db.js` | IndexedDB: phiếu, kết quả, ảnh chờ gửi |
| `core/quyen.js` | `APP_VERSION`, `ROLES`, `normRole`, `canTake`, `canSetRole`, `rolesBelow`, `myTeams` – **luật quyền phía máy**, phải khớp `apps-script/10_xac_thuc_quyen.gs` |
| `core/tien_ich.js` | `$ $$ esc fold fmtDate…`, `isP1/isMgr/isP4` |
| `core/hang_muc.js` | Mục checklist lấy từ HANG_MUC (`normItem`), khung giờ điền phiếu (`phaseWindow`, `dayState`, khớp `20_doi_ma_ca.gs`), buổi đang diễn ra (`buoiNow`). `CHECKLIST`: các việc nhỏ của bản 4.9 – 4.17, chỉ để mở phiếu cũ, **không sửa** |
| `core/ma_ca.js` | Mã ca (`shiftInfo`, `shiftText`), zone/tổ (`zoneLabel`, `toKeyOf`, `toLabel`), thứ tự người (`personCmp`, `toOrder`) |
| `core/api.js` | Trạng thái `S`, `api()`, `cached()` |
| `core/web_doi.js` | Chạy như app con trong web nội bộ đội (`WEB_DOI`, v4.7) |
| `core/giao_dien.js` | toast, sheet, `confirmBox`, nút Quay lại |
| `core/dang_nhap.js` | `pullMaster()`, đăng nhập, đổi mật khẩu |
| `core/dieu_huong.js` | `VIEWS`, `go(view)` theo vai trò, hiệu ứng thanh điều hướng |
| `core/dong_bo.js` | Mạng / đồng bộ phiếu chờ gửi |
| `core/tai_khoan.js` | Màn Tài khoản, CSV, thẻ trạng thái phiếu |
| `lib/nhac_ca.js` | Nhắc theo ca khi app đang mở: tiếng riêng, rung, thẻ báo (v4.14); âm thanh ở `js/am-thanh/` |
| `lib/photo.js`, `lib/push.js`, `lib/intro.js` | Nén/xem ảnh · đăng ký Web Push · màn giới thiệu (nạp sớm trong `<head>`) |
| `lib/giong_noi.js` | Nút micro nói thay gõ ở ô mô tả finding, ô khắc phục, ghi chú "Không áp dụng" (v4.8, v4.8.1) |
| `lib/nghe_offline.js`, `lib/nghe_worker.js`, `lib/nghe_may.js`, `lib/nghe_chon.js`, `lib/ngu_canh.bin`, `lib/cau_finding.txt` | Bộ nghe tiếng Việt chạy trên máy, có mạng hay không đều dùng, tự tải khi vào app (v4.11, v4.12): giao diện + ghi âm · tải, lưu, nạp mô hình · tiếng → các câu có thể đúng · chọn chữ hợp nghĩa · tần suất chữ tiếng Việt thường · **kiến thức về câu finding (thêm chữ ở đây)** |
| `views/info.js` | Thông tin chung (lịch tuần/tháng) |
| `views/deploy.js` | Triển khai: việc của tôi + theo dõi (P1/P2) |
| `views/checklist.js` | Màn chấm checklist: mỗi mục một thẻ, nhiều finding/ảnh mỗi mục, khắc phục, ký tên, nộp, bản in, bản mẫu |
| `views/assign.js` | **Phân công** – mục 6 |
| `views/quick.js` | Báo nhanh (nút máy ảnh) |
| `views/reports.js` | Tra cứu, Thống kê, CSV |
| `lib/doc_xlsx.js`, `views/phan_lich.js` | Nạp phân lịch tháng, chỉ P0 (v4.15): đọc file .xlsx trên máy · màn kéo thả, xem trước, xem lại |
| `views/admin.js` | Quản trị người dùng/quyền + hạng mục |
| `main.js` | Khởi động, đăng ký service worker, tự nhận bản mới |
| `sw.js` (gốc) | Service worker; **tăng `VERSION`** mỗi lần phát hành |
| `styles.css` | Toàn bộ CSS. Khối cuối có chú thích `/* v4 … */` là giao diện mới (v4.2 đã bỏ CSS của màn cũ) |

v4.2 đã xóa `js/check.js`, `js/manage.js` (màn v1–v2 không còn nạp) và hàm trực zone theo thứ (`dutyOf`, `dutyText`, `dutyZone`, `zoneDays`).

### Máy chủ (`apps-script/*.gs`, từ v4.2 chia theo nghiệp vụ)
Apps Script cho một dự án có nhiều file `.gs`; mọi file dùng chung tên hàm/hằng số như một file. Chỉ cần dán lại file đã sửa.
| File | Nội dung |
|---|---|
| `00_cau_hinh.gs` | `VERSION`, `ROLES`, `SHIFT_CODES`, `CFG`, `MON`, `'__LINKBCC_ID__'`. **Phải đứng đầu danh sách file** |
| `01_http.gs` | `doGet`, `doPost`, `routes_()` (bảng lệnh action → {fn, roles}), `legacyRoles_`, `filesInfo_` |
| `02_tien_ich.gs` | Mở sổ, đọc/ghi tab, ngày giờ, cache, `audit_` |
| `10_xac_thuc_quyen.gs` | Đăng nhập, token, mật khẩu; **luật quyền** `roleOf_`, `canTake_`, `canSetRole_`, `myTeams_`, phạm vi xem |
| `20_doi_ma_ca.gs` | Đội, tổ/zone, mã ca: `isWorking_`, `shiftText_`, `toKey_` |
| `21_cham_cong.gs` | Đọc bảng chấm công → `NHAN_VIEN`; `dailyRefresh`, `monthClose`, `hourlyRefresh` (chạy tay), `needReplace_` |
| `30_danh_muc.gs` | `master_`, `board_` (Thông tin chung) |
| `31_phan_cong.gs` | `grid_`, `saveAssign_`, `replaceAssign_`, `canAssign_` |
| `32_phieu.gs` | `phieuDetail_`, `saveBatch_`, `reopenPhieu_` |
| `33_phat_hien.gs` | `saveQuick_` (báo nhanh), `updateFinding_` (khắc phục) |
| `34_anh.gs` | `uploadPhoto_`, `getPhoto_` |
| `35_giong_noi.gs` | Nút Nói nghe bằng AI của Google: `nghe_`, `thuNgheGoogle` (v4.8) |
| `36_phan_lich.gs` | Phân lịch đội hằng tháng: `phanLich_`, `savePhanLich_` (chỉ P0, v4.13) |
| `40_tra_cuu_bao_cao.gs` | `lookup_`, `stats_`, `exportData_`, `monthlyReport_` |
| `50_tai_khoan.gs` | `listUsers_`, `saveUser_`, `setRoles_`, `addUsers_`, `resetPassword_`… |
| `51_hang_muc.gs` | `saveItem_`, hạng mục mẫu |
| `60_thong_bao.gs` | `pushMorning`, `pushSchedule`, `shiftReminder`, `notifyNeedReplace_` |
| `61_web_push.gs` | Mã hóa Web Push + VAPID |
| `62_web_doi.gs` | Nối web nội bộ đội: `ssoLogin_`, `webDoiPush_` (v4.6) |
| `90_cai_dat.gs` | `setupV3`, `installTriggers`, `apDungPhanCap` |

Quy tắc khi sửa máy chủ:
- Mỗi file cuối có `ver_<tên file>_()`: sửa file nào thì tăng số của file đó (và `VERSION` ở `00_cau_hinh.gs`). `?action=ping` trả `files` = phiên bản từng file → biết ngay file nào chưa dán ('THIẾU' = chưa có file).
- **Không** đặt câu lệnh chạy ngay ở cấp ngoài cùng mà gọi hàm của file khác (Apps Script nạp từng file theo thứ tự → lỗi "chưa khai báo"). Vì thế bảng lệnh là hàm `routes_()` chứ không phải hằng `ROUTES`. Hằng số dùng chung để ở `00_cau_hinh.gs`.
- Không khai báo trùng tên ở hai file (cả dự án sẽ lỗi). Kiểm tra: mỗi file `node --check`, và nạp thử mọi file theo thứ tự xuôi/ngược (xem mục 9).
- v4.2 đã bỏ code chết: dữ liệu ví dụ (`taoViDuTuan`, `xoaViDu`), đầu mối P2 cũ (`apDungDauMoiP2`, tab `DAU_MOI_P2` không còn dùng), `donDuLieuCu`, `adminResetPassword`, `chuyenP4AtvsldSangP3` (đã chạy xong 12/2026), `weeklyRefresh`, `newMonthCheck`, `SEED_ROLES` (tên + mã thật không để trong repo công khai).

Thêm một action API: viết hàm `xxx_(b, me)` trong file nghiệp vụ phù hợp rồi thêm dòng vào `routes_()` (`01_http.gs`) với danh sách vai trò được gọi.

## 4. Dữ liệu

**Sổ hệ thống** `VAECO_SAG_ATVSLD_HE_THONG` (ID ở Script Properties `V3_CONFIG_ID`). Các tab (cột định nghĩa trong `CFG` ở `00_cau_hinh.gs`; thêm cột mới vào `CFG` là tự thêm vào sheet):
- `USERS`: một dòng/người. Cột quan trọng: `role` (P1…P4_SAG), `team`, `to` (zone/tổ), `line` (LUF/VNA – Đội 5), `chuc_vu`, `mgr_teams` (đội quản lý thêm), `atv` (P2/P1 đồng thời thuộc nhóm ATVSLĐ: `P3` hoặc `P4_ATVSLD`), `home_team/home_role` (khi đi tăng cường), `token_ver`, mật khẩu băm.
- `TEAMS` (đội, `to_rule`), `HANG_MUC` (checklist), `SETTINGS` (key/value, gồm `linkbcc_id`, `scan_teams`), `THANG` (danh sách sổ tháng), `AUDIT_LOG`, `PUSH_SUBS`.
- `PHAN_CAP`: **danh sách phân cấp chính thức** (vaeco_id, full_name, team, role, chuc_vu, line, ghi_chu). Sửa ở đây rồi chạy `apDungPhanCap` (mục 5). Tab `DAU_MOI_P2` (nếu còn trong sổ): cũ, code không đọc nữa, xóa tay được.

**Sổ tháng** `VAECO_SAG_ATVSLD_<YYYY-MM>` (mỗi tháng một file, thư mục riêng trên Drive): `NGUON` (nguồn bảng chấm công đã đọc), `NHAN_VIEN` (quân số tháng + mã chấm công từng ngày), `PHAN_CONG`, `PHIEU`, `KET_QUA`, `PHAT_HIEN` (finding + ảnh + khắc phục), `BAO_CAO`.

**Bảng chấm công**: file "Tổng hợp bảng chấm công" (ID = SETTINGS `linkbcc_id`; trong repo là chỗ giữ `'__LINKBCC_ID__'`). Tab `LINKBCC` liệt kê link bảng chấm công từng đội; tháng lẻ/chẵn ở hai file khác nhau. Máy chủ chỉ **đọc**.

**Mã chấm công** → hằng `SHIFT_CODES` trong `00_cau_hinh.gs` (mã → [1 đi làm/0 nghỉ, [[phút bắt đầu, phút kết thúc]], diễn giải]). Gửi về máy trong `master.shifts`. `isWorking_`/`workCode` quyết định ai phân công được; `shiftText_`/`shiftText` ra "20h-4h <8h>". Thêm mã mới: thêm vào `SHIFT_CODES`.

**Ảnh**: Drive riêng của chủ hệ thống, trong thư mục của tháng (xem "Drive theo tháng" ở cuối file); app xem ảnh qua máy chủ (`getPhoto`).

## 5. Phân cấp (v4) – luật quan trọng nhất

| Cấp | Ai | Quyền |
|---|---|---|
| P1 | Lãnh đạo trung tâm (BGĐ – bị ẩn khỏi mọi danh sách), lãnh đạo PKT | Toàn trung tâm |
| P2 | Đội trưởng/phó, zone manager, foreman, PPC | Đội mình (+ `mgr_teams`): phân công, theo dõi, quản trị P3/P4. **Không nhận phân công** trừ khi có `atv` |
| P3 | Nhóm SAG & ATVSLĐ (từ v4.1 gồm cả nhóm P4_ATVSLD cũ) | Đội mình: phân công, làm SAG + ATVSLĐ. Không quản trị ai |
| P4_SAG | Còn lại (mặc định cho người mới) | Chỉ nhận SAG; khắc phục được mọi finding đang mở của đội (máy chủ 4.20.0) |

**v4.1 (12/2026)**: bỏ cấp `P4_ATVSLD` – dữ liệu cũ ghi P4_ATVSLD được đọc là P3 (`roleOf_` / `normRole`); hàm `chuyenP4AtvsldSangP3` ghi lại USERS + PHAN_CAP. P1/P2 có `atv` = P3 nhận cả SAG và ATVSLĐ. Quản trị: P1 chỉnh P1–P4; P2 chỉnh P2–P4 trong đội mình; P3, P4 không chỉnh gì (`canSetRole_` / `canSetRole`). Cấp, chức vụ, đội, tổ kế thừa tháng trước (P1–P3 không bị kéo đội/hạ cấp khi quét chấm công; tổ trống thì giữ tổ cũ). Lưới Phân công: nhóm ATVSLĐ → SAG → Quản lý đội; mọi người đều hiện lịch. Chụp ảnh nhanh nằm giữa thanh dưới (điện thoại) và cuối thanh bên (máy tính).

- **v4.1.3 (máy chủ)**: xem chi tiết phiếu (`phieuDetail_`) và xem ảnh (`getPhoto_`) xét theo mọi đội mình quản lý (`myTeams_` = đội chính + `mgr_teams`), không chỉ đội chính.
- Nhận việc: `canTake_(role, branch, atv)` (server) = `canTake(role, branch, atv)` (client). Hai bên phải giống nhau.
- Đổi quyền: chỉ đổi người **cấp thấp hơn mình**, trong đội mình (P1: mọi người). `checkRoleChange_`, `canEditUser_`, `assignableRoles_`.
- **Nạp danh sách**: sửa tab `PHAN_CAP` → Apps Script chạy `apDungPhanCap`. Mỗi người lấy cấp cao nhất trong các dòng của mình; P1–P3 lấy đội từ danh sách (đội thứ hai trở đi vào `mgr_teams`); ai có dòng P3/P4_ATVSLD mà cấp cao nhất là P1/P2 thì được ghi `atv`; người không có trong danh sách → P4_SAG. Dòng chỉ có Line (không có role) chỉ cập nhật `line`. Kết quả ghi log: số người mỗi cấp + `chua_tim_thay`.
- Đi tăng cường tạm thời: P2 → P4_SAG, P3 → P4_ATVSLD, nhớ `home_role` và trả lại khi về.
- **Tương thích app cũ**: client gửi `cv` (phiên bản). Request không có `cv` (app ≤ 3.1.x) nhận role P4_* đổi thành `P3` (`legacyRoles_`) để không mất menu.

## 6. Màn Phân công (`js/views/assign.js` + `grid_` trong `31_phan_cong.gs`)

- Lưới người × ngày của tháng, ô ghi mã chấm công. Rê chuột: giờ ca.
- Bộ lọc: Tháng, Đội (P2/P3 chỉ đội mình), **Line** (chỉ Đội 5: LUF/VNA), Zone/Tổ, **Danh sách** (Tất cả / SAG / ATVSLĐ), Tìm.
- Nút: Tất cả → `SAG` `ATVSLĐ`; danh sách SAG/ATVSLĐ → `+`. Luôn có `−` (xóa), `✓` (lưu, số thay đổi trên nút). Bấm lại ô vừa chọn = bỏ chọn.
- **Nhóm** (`grpOf`): Quản lý đội (P1/P2 không `atv`) → Nhóm ATVSLĐ (P3, P4_ATVSLD, P2 có `atv`) → Nhóm SAG. Tên P3 viền đen, thành viên ATVSLĐ khác viền xám đậm.
- **Thứ tự trong nhóm**: Line VNA → LUF → trống; rồi zone 128 → 34 → 567 → AVI (`toOrder`; FM-PPC đứng đầu ở nhóm quản lý, cuối ở nhóm khác); riêng nhóm quản lý: chức vụ Đội trưởng → Đội phó → Foreman → PPC → Zone manager (`cvRank`); cuối cùng tên A→Z.
- Không còn trực zone theo thứ: ai **đi làm** (theo `SHIFT_CODES`) là giao được; nghỉ/học/đào tạo/dạy thì không.
- **Ô đỏ**: người đã được giao nhưng nay nghỉ/đi tăng cường/rời đội → bắt buộc chọn người thay (`replaceAssign_`), quản lý đội được báo (`notifyNeedReplace_`).
- `to_rule` của đội tự nhận từ bảng chấm công: đội ghi zone (128/34/567/AVI) → `zone` (Đội 1, 4, 5, 6); ghi Tổ 1/Tổ 2 → `to2` (Đội 2, 3); SCCT `to7`; PVBD/PKT `all`.

## 7. Lịch tự động (trigger – tạo bằng `installTriggers`)

| Hàm | Khi |
|---|---|
| `dailyRefresh` | 0h (0:00–0:30), một lần mỗi ngày: đọc bảng chấm công (thứ Hai đọc thêm file danh sách lao động), cập nhật quân số, phát hiện ô cần thay. Từ ngày 28 đọc luôn tháng kế tiếp (4.21.0). Ngày 1 thì `monthClose` quét |
| `monthClose` (đặt lịch bởi `scheduleMonthClose`) | 0:15 ngày 1: tạo sổ tháng mới (thư mục Drive mới), lấy cấp của tháng trước làm nền |
| `pushSchedule` (4:00) → `pushMorning` | 7:00 sáng: nhắc người có việc trong ngày |
| `shiftReminder` | mỗi 5 phút (từ máy chủ 4.9; trước đó 15 phút): 30 phút trước giờ vào ca, lúc vào ca, lượt buổi chiều của SAG, 60 và 30 phút trước khi hết ca; chống trùng bằng `V3_SHIFT_SENT` |

## 8. Phát hành (đọc kỹ – mỗi lần Netlify triển khai tốn credit)

**Phiên bản**: tăng cùng lúc `APP_VERSION` (`js/core/quyen.js`) và `VERSION` (`sw.js`); máy chủ: `VERSION` trong `00_cau_hinh.gs` + `ver_…_()` cuối file đã sửa.

**Frontend**
1. Sửa trên nhánh `preview` (hoặc nhánh riêng). Nếu muốn chủ app xem trước: bật GitHub Pages từ nhánh `preview`.
2. Khi được duyệt: gộp vào `main` (PR rồi Merge – **một** lần triển khai). Netlify tự đưa lên trong ~1 phút; mỗi lần ~15 credit (gói miễn phí ~300 credit/tháng). Gom nhiều sửa vào một lần gộp.
3. Muốn gộp vào `main` mà **chưa** phát hành lên Netlify: ghi `[skip netlify]` ở tiêu đề lần gộp (đã dùng cho PR 14–18; sau PR 15 đã mở trang thật, vẫn là bản cũ). GitHub Pages và web Đội 5 vẫn nhận bản mới. Lần gộp nào không ghi như vậy thì Netlify đưa lên **mọi thứ** đang có ở `main` và tốn credit, kể cả khi chỉ đổi `*.md`/`apps-script/` (`netlify.toml` không có lệnh `ignore`). Gom thay đổi máy chủ vào cùng lần gộp với frontend.
4. Có Git trên máy: `git push` bình thường. Chỉ có trình duyệt: trang "Upload files" của GitHub chỉ đưa được file của **một thư mục** mỗi lần → nhiều commit → nhiều lần build; nên đưa lên `preview` rồi gộp PR.

**Máy chủ (Apps Script)** – chủ app phải làm hoặc cho phép:
1. **Đăng nhập tài khoản Google chủ hệ thống** (Web App chạy "với tư cách: Tôi" – triển khai bằng tài khoản khác thì máy chủ mất quyền đọc Sheets, đăng nhập sập). Mở dự án Apps Script (ID trong `BAN_GIAO_RIENG.md`).
   - Từ v4.2: dán **từng file** `apps-script/*.gs` vào file cùng tên trong dự án (nút + → Tập lệnh để tạo file mới, tên không cần đuôi .gs). Lần đầu chuyển từ 1 file: thay nội dung `Mã.gs` bằng `00_cau_hinh.gs` rồi đổi tên `Mã.gs` thành `00_cau_hinh`, sau đó tạo 16 file còn lại. **Không để sót bản cũ** (trùng tên hàm → cả dự án lỗi). Thứ tự file trong cột trái: `00_cau_hinh` trên cùng.
   - `'__LINKBCC_ID__'` nằm trong `00_cau_hinh.gs`: thay bằng ID thật (hoặc để nguyên nếu SETTINGS đã có `linkbcc_id`). Lưu (Ctrl+S).
2. Triển khai → Quản lý các tùy chọn triển khai → ✏ → Phiên bản: **Phiên bản mới** → Triển khai. URL `/exec` giữ nguyên. Mở `/exec?action=ping`: `version` mới và mọi file trong `files` đều đúng số, không có 'THIẾU'.
3. Nếu đổi phân cấp/cột USERS: chạy `apDungPhanCap`. Nếu thêm trigger: chạy `installTriggers`. Thêm tab/cột: chạy `setupV3` (an toàn, không xóa dữ liệu).
4. Máy chủ dùng chung cho mọi bản web đang chạy → giữ tương thích ngược (mục 5, `cv`).

## 9. Kiểm thử

- Nhanh: `for f in $(find js -name '*.js') sw.js; do node --check $f || echo LỖI $f; done`; máy chủ: `for f in apps-script/*.gs; do cp $f /tmp/c.js && node --check /tmp/c.js || echo LỖI $f; done`. Bộ giả lập `tests/mock6.js` (cũ) nạp 1 file `Code.gs`: từ v4.2 ghép lại bằng `cat apps-script/*.gs > /tmp/Code.gs` rồi trỏ mock vào file đó.
- Đầy đủ: bộ giả lập trong gói bàn giao (`tests/`, **không ở repo** vì chứa dữ liệu nhân viên): `mock6.js` giả Google Sheets/Drive/Script và nạp Code.gs; `t11.js` kiểm tra luật phân cấp/ca (`node tests/t11.js` → 15 PASS); `server8.js` chạy web + API giả ở http://127.0.0.1:8095 để thử giao diện (đăng nhập bằng số mã, mật khẩu 123456). Một số test cũ (t1, t6, t9, t10) còn giả định luật v3 nên có FAIL là bình thường.
- Nút Nói nghe bằng AI của Google (Google giả, không cần khóa): `node tests/nghe_google.test.js`.
- Bộ nghe trên máy: `node tests/nghe_may.test.js` (phổ âm thanh, cắt đoạn, chọn chữ, cau_finding.txt viết đúng cách, tên kho và mã file khớp nhau). Chạy sau mỗi lần sửa `cau_finding.txt`.
- Sau khi phát hành: mở trang thật, tải lại 1–2 lần, xem "Phiên bản …" ở góc trái dưới.

## 10. Quy tắc làm việc

- Trả lời tiếng Việt, ngắn gọn; thiết kế giao diện hiện đại (tham khảo các khối `/* v4 */` trong styles.css).
- **Không đẩy lên `main`/Netlify khi chủ app chưa đồng ý**, trừ khi họ nói "tải lên netlify luôn".
- Không đưa ID bảng tính, danh sách nhân viên, mật khẩu, khóa vào repo công khai. Dữ liệu nhân viên chỉ nằm trong Google Sheets.
- Không tự nhập mật khẩu, không tự cấp quyền OAuth cho tài khoản Google của chủ app.
- Sửa luật quyền thì sửa **cả hai phía** (`10_xac_thuc_quyen.gs` và `js/core/quyen.js`, `js/views/assign.js`, `js/views/admin.js`).
- Repo có thể có người khác cùng sửa (đã từng có tài khoản `quangdangg106-design`): luôn lấy bản mới nhất của `main` trước khi sửa và gộp cẩn thận.

## 11. Việc còn mở

- Hoàng Mạnh Tuấn (PKT) chưa có mã VAE trong PHAN_CAP → chưa được gán cấp.
- Các test cũ t1/t6/t9/t10 chưa cập nhật theo luật v4.
- Kế hoạch tái cấu trúc (12/2026): bước 1 chia máy chủ (v4.2.0, đã triển khai phiên bản 19 ngày 16/12); bước 2 dọn/chia frontend (v4.2.0, nhánh `claude/v4.2.0-chia-code-gs`); còn lại: gom các khối CSS khai báo trùng (v4 ghi đè bản cũ), bước 3 test so luật quyền hai bên; bước 4 sổ phân tích PHAN_TICH.
- README.md/TRIEN_KHAI.md cũ mô tả bản 2.x/3.x; tài liệu đúng là file này.

## Mật khẩu (web 4.6.0 / máy chủ 4.5.0, 12/2026)
- Không bắt đổi mật khẩu: đăng nhập bằng 123456 dùng được lâu dài, ai muốn thì tự đổi trong Tài khoản. Không có luật độ mạnh, chỉ không để trống. (Bỏ luật MUST_CHANGE và luật ≥ 10 ký tự của v4.2.1.)
- P1/P2 đặt lại mật khẩu vẫn về 123456.
- Đặt lại mật khẩu mặc định cho cả một đội: `datLaiMatKhauDoi_(tên đội)` trong 90_cai_dat.gs, gọi từ một hàm tạm không có dấu _ cuối tên (không ai bị đăng xuất).
- Thứ tự phát hành: máy chủ trước, web sau.

## Test so luật quyền (v4.2.2)
- Chạy `node tests/so_luat_quyen.test.js` sau MỌI lần sửa quyền (js/core/quyen.js, admin/info/quick, apps-script/10_xac_thuc_quyen.gs, 50_tai_khoan.gs, routes_).
- Test nạp code thật hai bên, so ~480 tổ hợp: canTake, canSetRole/rolesBelow, rankOf, myTeams, sửa tài khoản, đóng finding, menu ↔ lệnh. Thoát mã 1 nếu có chỗ lệch chưa ghi lý do trong DA_BIET.

## Sổ phân tích (v4.2.2, apps-script/70_phan_tich.gs)
- Sổ riêng mỗi năm VAECO_SAG_ATVSLD_PHAN_TICH_<năm> (thư mục của năm), chỉ ĐỌC sổ tháng. Bảng F_PHIEU, F_HANG_MUC_NGAY, F_PHAT_HIEN, F_CHAM_CONG (cột thang ghi dạng chữ) + D_NGAY, D_DOI, D_HANG_MUC, D_NHAN_SU (không mật khẩu / SĐT), D_MA_CONG.
- Cài một lần: caiKhoPhanTich() (dựng mọi tháng + lịch 01:00). Chạy tay: xayKhoPhanTich() (tháng này, + tháng trước nếu ngày 1–3), xayKhoPhanTichTatCa().
- Thêm cột: thêm vào PT_SHEETS + factsThang_, rồi chạy xayKhoPhanTichTatCa() (tiêu đề cũ phải sửa tay hoặc xóa tab để tạo lại).


## Thông báo đẩy & Thông tin chung (web 4.4.0 / máy chủ 4.3.0, 12/2026)
- Lời thông báo (60_thong_bao.gs: brsText_, caText_, dayLine_): tiêu đề "Bạn được phân công kiểm tra SAG / ATVSLĐ / SAG & ATVSLĐ"; dòng "Thứ 4 (16/12/26) · Đội 5 · Ca HC (7h30-16h30 <9h>)"; 7:00 "Bạn có lịch kiểm tra … vào ca HC hôm nay"; trước ca (90_cai_dat.gs shiftReminder) cùng kiểu.
- Dòng tên miền trên thông báo do Android/Chrome tự ghi – app không đổi được.
- Logo nhỏ thanh trạng thái: icons/badge-96.png (trắng + nền trong suốt; Android chỉ dùng độ trong suốt).
- Nhãn vị trí: zone 128/34/567/AVI luôn là "Zone …" (toLabel_ máy chủ, viTriLabel máy); chỉ số tổ 1–7 mới là "Tổ …".
- Thông tin chung: mỗi người/ngày/đội một thẻ (personTiles/dayPeople/openPersonDay trong js/views/info.js, hình thức mới ở 4.16.0); kéo lịch bằng chuột (dragPan).
- Nút "Checklist SAG & ATVSLĐ" trên thanh đầu: mở checklist mẫu (openChecklistTemplate, cuối checklist.js; từ 4.17.8 là màn chấm thật, không lưu).
- Việc sau: ô "vị trí kiểm tra" riêng trong Phân công (phân chéo tổ/đội) – chủ app chọn để bước sau.

## Ô trống "Chưa phân" / "Không áp dụng" (web 4.5.0 / máy chủ 4.4.0, 12/2026 – ý anh Sơn)
- Lịch Thông tin chung: ô đội × ngày không có phân công → "Chưa phân" (ô cam nếu ngày ≤ hôm nay + 2; xa hơn chỉ chữ xám) hoặc "Không áp dụng" (ô xanh / xám + lý do: Không có tàu bay / Đội nghỉ / Khác + ghi chú bắt buộc).
- Máy chủ: tab `KHONG_AP_DUNG` ở sổ hệ thống (tự tạo, CFG), lệnh `setNA` {team, dates[], reason, note | clear} – P1 mọi đội, P2/P3 đội mình (`assertTeam_`); `board_` trả thêm `na` {"đội|ngày": {...}}. Hàm ở `30_danh_muc.gs`.
- App (js/views/info.js `emptyDay`, `naBar`, `openNA`, `saveNA`, `undoNA`): máy chủ cũ không trả `na` → chỉ hiện "Chưa phân", không bấm được. Có ô "áp dụng cho các ngày trống liền sau" và thanh Hoàn tác.

## Chạy trong web nội bộ đội (web 4.7.0 / máy chủ 4.6.0, 12/2026)
- Cùng một bộ mã nguồn phát ở hai nơi: Netlify (mọi đội, như cũ) và `/atvsld/` trong web Squad 5 (repo riêng `web-noi-bo`, tài liệu `docs/app-tich-hop.md` ở đó). `WEB_DOI.on` = đường dẫn bắt đầu bằng `/atvsld/`; ở Netlify luôn là false.
- Đăng nhập một lần: web đội cấp vé `sso1.<mã VAE>.<hết hạn>.<ngẫu nhiên>.<chữ ký HMAC-SHA256>` → lệnh `ssoLogin` (không cần token) kiểm chữ ký, hạn, dùng một lần, đúng đội → token như thường. Web đội KHÔNG quyết quyền, quyền luôn lấy từ USERS.
- Thông báo: cuối `pushSend_` gọi `webDoiPush_` gửi THÊM sang web đội (không thay đường cũ). Web đội lỗi → bỏ qua và nghỉ 5 phút.
- Script Properties: `V3_WEB_DOI_URL`, `V3_WEB_DOI_KEY` (≥ 32 ký tự, bí mật), `V3_WEB_DOI_TEAM` (trống = Đội 5). Thiếu URL/KEY thì tự tắt.
- `sw.js` chỉ xóa bộ đệm có tên `vaeco-sag-atvsld-…`: web đội dùng chung bộ đệm cùng tên miền. Giữ tiền tố này khi đổi `VERSION`.
- Mọi đường dẫn file trong app phải là tương đối (`js/…`, `./…`), không bắt đầu bằng `/`, để chạy được ở `/atvsld/`.
- Thêm file/thư mục mới ở gốc repo mà app cần: thêm vào `FILES` trong `deploy/update-atvsld.sh` của web đội.
- Phát hành: máy chủ trước, web sau. App ở web đội tự lấy `main` 5 tiếng một lần (0h05, 5h05, 10h05, 15h05, 20h05, `squad5-atvsld.timer`).

## Checklist theo đầu / giữa / cuối ca (web 4.9.0 – 4.17.11, từ 4.18.0 chỉ còn để mở phiếu cũ)
- Phiếu mới chấm theo mục "Quay lại checklist trước 4.9" ở cuối file. Phần dưới đây mô tả phiếu đã chấm bằng bản 4.9 – 4.17 mà app vẫn mở, xem và làm nốt được.
- Phần của ca (`buoi` trong KET_QUA/PHAT_HIEN): `D` đầu ca, `G` giữa ca, `K` cuối ca, `P` phát sinh (ATVSLĐ, không bắt buộc).
- Mỗi dòng của `CHECKLIST` là một việc chấm riêng: `item_id` = `<mã nhóm>_<dòng>` (`SAG02_1`), kết quả `<phieu_id>_SAG02_1_D`. Thứ tự dòng là khóa → **không chèn/xóa/sửa dòng nào**. Thống kê gộp về nhóm bằng `groupId_`.
- Phát sinh / định kỳ (`P`, mục 7–9 ATVSLĐ, v4.14.2): thu gọn hai cấp, bình thường không chấm; không tính vào tiến độ, ký nộp hay nhắc ca. Có sự kiện thì mở một hoặc nhiều mục để chấm (`extraHtml` trong checklist.js).
- Giờ mở: đầu ca từ 0h ngày làm; giữa ca = vào ca + 60 phút; cuối ca = vào ca + 300 phút; tất cả mở đến hết ngày. Ca qua nửa đêm: đến 60 phút sau khi tan ca (`NIGHT_GRACE` hai bên phải giống nhau). Mã ca không có giờ: tính từ việc chấm đầu tiên. Mã có hai khoảng giờ: chỉ tính khoảng đầu.
- App chỉ cho chạm = đạt, vuốt phải (hoặc nút cờ) = không đạt → bắt mô tả/ảnh. Chấm xong việc cuối tự mở bảng ký; phải ký mới nộp. Chữ ký chỉ lưu trên máy người ký.
- Thông báo: xem mục "Nhắc theo ca".
- Tab HANG_MUC trên sổ thật chưa bao giờ đổi sang cách chia này (hàm đổi chưa từng chạy, đã bỏ ở máy chủ 4.16.0): app 4.9 – 4.17 dùng `CHECKLIST` có sẵn trong app.

## Nút micro ở ô mô tả finding (web 4.8.0, 12/2026)
- `js/lib/giong_noi.js`: `micWrap(<textarea>)` thêm nút "Nói"; dùng ở `#qcNote` (Báo nhanh) và `.fnote` (checklist). Máy chủ không đổi.
- Luôn thử Web Speech API (vi-VN) trước, **kể cả khi offline** (không xét `navigator.onLine`): Chrome Android giao cho dịch vụ giọng nói của máy (mã nguồn Chromium `SpeechRecognitionImpl.java`), mất mạng chỉ chạy nếu máy có gói tiếng Việt ngoại tuyến.
- Lỗi / không hỗ trợ → focus ô nhập, mở bàn phím, nhắc bấm micro trên bàn phím. Trang web không điều khiển được micro của Gboard.
- Đổi chữ trong ô bằng code phải phát sự kiện `input` để checklist tự lưu.

## Micro mở rộng (web 4.8.1, 12/2026 – ý tưởng từ app Handy, MIT, chỉ lấy ý)
- Thêm nút Nói ở: ô khắc phục (checklist + bảng chi tiết phiếu ở Thông tin chung + Báo nhanh; ô khắc phục trong bảng đổi từ `<input>` sang `<textarea>` 2 dòng) và ghi chú "Không áp dụng" (`#naNote`).
- Nghe liên tục tới khi bấm Dừng: mỗi lượt `continuous=false`, hết lượt mà đã nghe được chữ thì tự mở lượt mới; dừng khi một lượt im lặng, có lỗi, hoặc quá `MIC_MAX_MS` (3 phút).
- Chèn ở con trỏ: nhớ vùng chọn khi ô mất focus (`MIC_SEL`, sự kiện `focusout`).
- Lệnh đọc dấu `MIC_DAU` ("dấu chấm", "dấu phẩy", "dấu hỏi", "xuống dòng" – chỉ nhận cụm có chữ "dấu" để không đổi "chấm công"); từ chuyên môn `MIC_TU` (sag → SAG, atvslđ → ATVSLĐ…). Thêm từ: thêm một dòng `[micW('mẫu'), 'Chữ đúng']`.
- ZeroTTS (zeroweight-ai) là đọc chữ thành tiếng, không dùng cho việc này.

## Bộ nghe tiếng Việt trên máy (web 4.11.0, 12/2026 – thay Whisper của 4.9–4.10)
- Vì sao đổi: chủ app nói "giẻ lau bị bẩn" thì Google ra "rẻ lau bị bệnh", Whisper ra "zalo bị bệnh". Cùng 74 câu người thật nói (nhiều vùng miền), Whisper small sai 26% số chữ, mô hình mới sai 6%; dung lượng 90 MB thay vì 260 MB; mỗi câu khoảng 1 giây thay vì 15 giây (Chromium máy tính). Chưa đo trên điện thoại.
- Các bộ thử khác (chỉ để đo, không có trong repo): 317 đoạn người thật nói có chữ hay gặp trong finding (Bud500; mô hình có thể đã từng học bộ này) sai 5%, Whisper sai 48% trên 106 đoạn trong số đó; 74 câu finding tự viết, giọng máy đọc: Whisper sai 47%, mô hình mới 11%; "giẻ lau bị bẩn" qua 27 kiểu giọng máy: đúng 22.
- Mô hình: Zipformer tiếng Việt 68 triệu tham số, int8, `doanhlt/cabin-asr-vi-zipformer-offline-r4` (Apache-2.0, tinh chỉnh từ VietASR, arxiv.org/abs/2505.21527). Kho đó của cá nhân nên có nguồn dự phòng cùng kiểu `zzasdf/viet_iter3_pseudo_label` (bản gốc VietASR, Apache-2.0): bảng `NGUON` trong nghe_worker.js, nguồn trước trả 401/403/404/410 thì sang nguồn sau. Ghim commit và SHA-256.
- Bộ chạy: onnxruntime-web 1.31.1 bản CPU/wasm 1 luồng (MIT, cdn.jsdelivr.net). Không để mô hình hay bộ chạy ở Netlify (tốn credit).
- Khi nào dùng (`NGHE.shouldUse`): tải xong là luôn dùng, cả khi có mạng; trừ khi người dùng tích "Có mạng thì dùng Google" ở màn Tài khoản. Chưa tải xong → nhận dạng của trình duyệt (Web Speech). Web Speech lỗi network / service-not-allowed / timeout → chuyển sang bộ nghe trên máy (`NGHE.canFallback`).
- Tự tải ngầm khi vào app lúc có mạng và khi có mạng lại (`NGHE.auto`, gọi từ main.js). Không tự tải nếu máy bật Tiết kiệm dữ liệu hoặc người dùng đã bấm "Xóa khỏi máy". `NGHE.auto` cũng xóa kho Whisper cũ (`NGHE_CU`). Trạng thái ở localStorage `vaeco_nghe_offline` {ready: tên kho, ver: bản app lúc tải, off, google}.
- Kho `giong-noi-offline-v2` (Cache Storage, `NGHE_CACHE` = `KHO`): tên file trong kho là mã SHA-256, riêng bảng ngữ cảnh tên cố định `ngu-canh`. File lớn tải từng khúc 8 MB vào `…-khuc`, đủ thì ghép. Đổi mô hình: sửa `NGUON`, đổi tên kho ở cả hai file, thêm tên cũ vào `NGHE_CU`.
- Luồng: ghi âm → bấm Dừng, thu thêm 0,25 giây → 16 kHz → bỏ bớt im lặng, tiếng nhỏ thì cho to lên (`ngheCat`) → worker: cắt ở chỗ ngừng từ 0,6 giây (`catDoan`) → phổ 80 dải → mô hình → 16 câu có thể đúng cho mỗi đoạn, chỉ theo tiếng nghe được → `CauFinding.chon` → chèn ở con trỏ bằng `micText`. Chỉ có tiếng ồn thì mô hình vẫn đoán bừa ("cảm ơn", "đây"): `coLoi` bỏ câu có điểm nghe quá thấp. Tối đa 2 phút mỗi lần. Chữ chỉ hiện sau khi bấm Dừng.
- Ghi âm (v4.12): MediaRecorder, tắt chống vọng / chống ồn / tự chỉnh to nhỏ. Lý do: ScriptProcessor chạy ở luồng chính, máy bận thì chỉ còn 69% số khung tiếng nguyên vẹn (MediaRecorder 93%); bật chống vọng thì Android chuyển micro sang chế độ gọi điện. Nút hiện "Chờ" khi micro đang mở, "Dừng" khi đã thật sự thu: nói sớm là mất chữ đầu ("giẻ"). Máy không đọc được file ghi thì lần sau tự dùng lại kiểu cũ (`thuCu`).
- Tiếng Việt thường (`ngu_canh.bin`, 3 MB, lớp `NguCanh`): tần suất chuỗi 2–3 chữ, học từ mC4 tiếng Việt (allenai/c4, ODC-BY 1.0), bài về an toàn lao động / bảo dưỡng và câu trong `tools/cau_finding.txt`; tạo bằng `tools/tao_ngu_canh.py`. `GIA`: các cặp đọc y như nhau tùy giọng (d/gi/r, s/x, ch/tr, l/n, hỏi/ngã, n/ng và t/c cuối, v/d). v4.12 không đổi file này nên máy đã cài không phải tải lại.
- Trả bộ nhớ: worker tắt sau 60 giây không dùng hoặc khi rời app (mở camera), lần sau nạp lại trong lúc người dùng đang nói.
- Ô mô tả finding của bảng "Không đạt" (`#fsNote`) và Báo nhanh (`#qcNote`): bấm Lưu khi đang ghi âm / đang đổi chữ thì `NGHE.pending` giữ bảng lại, chờ chữ hiện ra.
- CSP thẻ meta của index.html không áp cho worker (worker lấy CSP từ header của chính nó; Netlify không gửi CSP). Nếu thêm CSP bằng header thì worker cần: `script-src blob: 'wasm-unsafe-eval'`, `connect-src` cdn.jsdelivr.net, huggingface.co, *.hf.co. Web đội (`/atvsld/`): kiểm tra không gửi CSP/Permissions-Policy chặn worker, wasm, các địa chỉ trên hay micro.

## Chọn chữ theo giọng người nói (web 4.12.0, 12/2026)
- Vì sao: chủ app nói "giẻ lau bị bẩn, sàn bị bẩn, thang dock chưa kéo vào", bản 4.11 ra "Lâu bị bệnh san bị bệnh tăng đốc sự kiện vào". Mô hình nghe giọng này "bẩn" thành "bệnh" và khá chắc, nên bảng ngữ cảnh cũ (chỉ đổi giữa chữ đọc y như nhau) không cứu được.
- `js/lib/nghe_chon.js`: mỗi tiếng nghe được có thể là mọi chữ đọc gần giống trong vốn từ finding (`tachAm` tách 5 phần; `giaLech` tính theo bảng `DEM_LECH`, đếm trên 537 câu giọng máy nhiều vùng). Chọn cả câu rẻ nhất theo: điểm nghe + giá nghe lệch + độ lạ của câu. Hai kiểu nói đổi qua lại được giữa câu: finding (sửa rộng) và nói thường (giữ sát tiếng nghe được). Cụm nước ngoài ("đốc" → dock, "cao gô" → cargo) ở mục đầu của `cau_finding.txt`.
- Tự quen giọng: `doChac` = điểm nghe trung bình mỗi chữ, trung bình các lần nói cất ở localStorage (`giong`). Giọng rõ thì ít sửa, giọng khó nghe thì sửa nhiều (`mucLech`). Không cần người dùng dạy.
- **Thêm chữ chuyên môn: viết thêm vào `js/lib/cau_finding.txt`** (cách viết ghi ở đầu file), chạy test, tăng phiên bản app. Không phải chạy công cụ, máy đã cài không phải tải lại mô hình. `tools/` chỉ còn dùng khi muốn tạo lại `ngu_canh.bin`.
- Số đo, tỷ lệ chữ sai của 4.11 → 4.12: file ghi âm thật của chủ app 32% → 1% (5 câu, file này cũng được dùng khi chỉnh; câu đúng là suy từ máy nghe, chưa có người chép lại); 76 câu finding tự viết, giọng máy khó nghe đọc 32% → 8%; 30 câu khác, viết sau khi đã chỉnh xong vốn từ 34% → 18%; người thật nói chuyện thường (3 bộ, 926 đoạn) vẫn khoảng 4–8% như cũ. Chưa đo trên điện thoại thật.
- Đã thử và không dùng: Moonshine tiếng Việt (15% sai trên 74 câu người thật, bộ đang dùng 6%); nghe hai lần rồi gộp (đúng hơn chưa tới 1%, chậm gấp đôi); trộn ngữ cảnh ngay trong lúc nghe như 4.11 (loại mất chữ đúng nhưng hiếm).

## Nút Nói nghe bằng AI của Google (web 4.13.0 / máy chủ 4.8.0, 12/2026)
- Chủ app nhờ tham khảo AI nghe tiếng nói của Google. Dùng Gemini Transcribe 1 (`gemini-transcribe-1`, có tiếng Việt, nhận danh sách từ riêng `NGHE_TU`). Cần khóa API do chủ app tạo nên **chưa đo được độ đúng với tiếng Việt**; mới thử bằng Google giả. Tài liệu: ai.google.dev/gemini-api/docs/transcribe.
- Chưa có khóa thì mọi thứ chạy như 4.12: lệnh `master` trả `nghe: false`, app tự nghe trên máy, không gửi gì đi.
- Cách bật: tạo khóa ở aistudio.google.com/apikey → Apps Script, Cài đặt dự án → Thuộc tính tập lệnh, thêm `V3_GEMINI_KEY` → dán `01_http.gs`, `35_giong_noi.gs` → chạy `thuNgheGoogle` → triển khai phiên bản mới. Hai file này chạy được với máy chủ 4.6.0 đang dùng. **Đừng dán riêng `00_cau_hinh.gs`** của bản mới vào máy chủ cũ: app xem số phiên bản ở đó để biết máy chủ có nhận chấm ca đêm sau 0 giờ không.
- Khóa không bao giờ xuống máy người dùng hay vào repo. Khóa miễn phí: 30 lượt/phút, 300 lượt/ngày cho cả trung tâm, Google được dùng đoạn ghi âm để cải thiện sản phẩm. Khóa có thanh toán: khoảng 0,0032 USD/phút nói, Google không dùng đoạn ghi âm.
- Luồng (`NGHE.doiChu`): ghi âm → gửi WAV 16 kHz qua lệnh `nghe`, cùng lúc máy tự nghe → `CauFinding.sua` soát câu của Google: chỉ đổi chữ khi đổi rồi mới hợp nghĩa và máy cũng nghe ra chữ đó. Google không trả lời trong 10 giây hoặc lỗi thì lấy chữ của máy, một phút sau mới gọi lại.
- Màn Tài khoản: ô "Có mạng thì nghe bằng AI của Google" (chỉ hiện khi máy chủ có khóa, tích sẵn; `ai: false` trong `vaeco_nghe_offline` là người dùng đã tắt).

## Đưa lên Netlify ngày 26/12/2026 (web 4.13.0, máy chủ thật vẫn 4.6.0)
- Netlify đi thẳng từ 4.7.0 lên 4.13.0: checklist theo đầu / giữa / cuối ca (4.9) và nút Nói (4.8–4.13), cho mọi đội.
- Chủ app chọn giữ máy chủ 4.6.0. Đã chạy thử đúng cặp này trên máy chủ giả: chấm trọn phiếu SAG và ATVSLĐ, finding có ảnh, ký, nộp, báo nhanh cả 18 nhóm, Thông tin chung, Tra cứu, Thống kê, Quản trị.
- Khác khi máy chủ còn 4.6.0: chưa có thông báo lúc vào ca và trước khi hết ca; ca đêm phải chấm xong trước 0 giờ (giữa ca, cuối ca mở chậm nhất 23:00 – `phaseWindow`).

## Nhắc theo ca có âm thanh (web 4.14.0 / máy chủ 4.9.0, 12/2026)
- Mốc (4.18.0 / 4.16.0, chủ app chọn bốn lần): `D` vào ca; `C` +300 phút, đến lượt buổi chiều, chỉ SAG; `K` còn 60 phút; `R` còn 30 phút hết ca (trước đó 20). Đã bỏ `G` +60 phút. Phiếu đã nộp thì không nhắc. Hai nơi tính mốc phải khớp: `NHAC.marks` (`js/lib/nhac_ca.js`) và `shiftRemindKinds_` (`90_cai_dat.gs`); test so mọi mã ca.
- App đang mở: tự tính giờ trên máy (chạy cả khi mất mạng, cả với máy chủ 4.6.0), tiếng gõ gỗ `go.mp3`, riêng `R` dùng `gap.mp3` và thẻ đỏ giữ đến khi bấm. Trình duyệt chỉ cho phát tiếng sau khi người dùng đã chạm vào trang; chưa chạm thì kêu ở lần chạm đầu. Đang ghi âm finding thì chỉ rung. iPhone không có rung từ trang web.
- App đã đóng: cần máy chủ 4.9.0. Thông báo đẩy của web **không chọn được âm thanh, màu nền hay kiểu rung** (Android 8 trở lên bỏ qua `vibrate`/`silent`); máy kêu tiếng thông báo của máy. `R` có 🔴 ở tiêu đề và biểu tượng đỏ `icons/gap-192.png`. Muốn tiếng riêng khi app đóng thì phải làm app Android/iOS thật.
- Chống trùng: khóa `<ngày>|<loại>` ở localStorage `nhac_da`; sw.js hỏi app (`askApp`), người dùng đang nhìn app thì không hiện thêm thông báo của máy (trừ Safari, bắt buộc phải hiện).
- Web Squad 5 (`/atvsld/`): app đang mở vẫn kêu. Thông báo đẩy đi đường của web đội; từ máy chủ 4.20.1 gửi kèm `kind`, `date`, `ttl` nên `public/sw.js` của web đội hiện giống app này (🔴, không hiện thêm khi đang nhìn app con, tin nhắc ca quá hạn thì bỏ). Đổi cách hiện ở `sw.js` thì sửa cả hai nơi.
- Cài máy chủ: dán đủ mọi file `apps-script/*.gs`, triển khai phiên bản mới, chạy `datLichNhacCa()` một lần (đổi lịch 15 → 5 phút).

## Tài khoản P0 ẩn và máy chủ 4.10.1 (12/2026)
- P0 là tài khoản ảo: không nằm trong USERS nên không hiện ở danh sách nào, quyền như P1. Mã và mật khẩu băm ở Script Properties `V3_P0_ID` / `V3_P0_SALT` / `V3_P0_HASH`; không đưa vào repo. Đặt lại: thêm `V3_P0_SETUP` = `<mã>|<mật khẩu>` rồi chạy `datTaiKhoanP0`; gỡ: `xoaTaiKhoanP0`. Sai 5 lần thì khóa 15 phút (`loginP0_`).
- Máy chủ 4.10.2: P0 đổi mật khẩu được trong màn Tài khoản (trước đó lỗi `pw_salt`); đổi xong thì máy khác đang đăng nhập P0 phải đăng nhập lại (`V3_P0_VER`). Trong app và sổ, P0 mang mã giả `P0_CODE` (VAE + số) để báo nhanh / ảnh finding nhận được và mã đăng nhập thật không lộ. Đăng nhập vẫn phải gõ mã thật. Thêm chức năng mới tìm người theo `findUser_(me.vaeco_id)` thì nhớ P0 không có dòng trong USERS.
- `90_cai_dat.gs` bản 4.9.0 và 4.10.0 trong repo bị mất `mgrPinMap_`, `applyPhanCap_`, `apDungPhanCap`, `installTriggers`, và `datLichNhacCa` tự gọi chính nó. **Không dán hai bản đó**; 4.10.1 đã khôi phục.
- Trước khi dán máy chủ: chạy `node tests/may_chu_du_ham.test.js` (hàm bị mất, khai báo trùng, lịch nhắc ca).
- Máy chủ thật chạy 4.10.2 từ 26/12/2026 (phiên bản triển khai 30, cùng địa chỉ).
- `datLichNhacCa` chỉ xóa được lịch do chính tài khoản đang chạy nó tạo. Hiện có hai lịch `shiftReminder`: 15 phút (tài khoản chủ hệ thống) và 5 phút (tài khoản triển khai); `V3_SHIFT_SENT` dùng chung nên không nhắc hai lần. Muốn gọn thì chủ hệ thống xóa lịch 15 phút ở trang Kích hoạt.

## Đội theo file danh sách lao động, quét 0h (máy chủ 4.12.0, 12/2026)
- Chủ app yêu cầu: ai thuộc đội nào lấy ở file danh sách lao động của trung tâm; lịch đi làm vẫn lấy ở bảng chấm công (LINKBCC); quét một lần mỗi ngày lúc 0h; riêng file danh sách lao động đọc mỗi tuần một lần (4.12.1). Lý do: Đội 1 đã giải thể từ 15/11/2026 nhưng bảng chấm công Đội 1 vẫn còn mã đi làm, nên cách suy đội cũ giữ người ở Đội 1.
- ID file ở SETTINGS `nhan_su_id` (không đưa vào repo). Để trống → suy từ bảng chấm công như trước. Code: `roster_`, `rosterFrom_`, `mergeCodes_` trong `21_cham_cong.gs`.
- Đội tại một ngày: dòng cuối cùng đã bắt đầu của người đó ở tab "Luân chuyển nội bộ"; hết hạn thì về lần chuyển hẳn (To trống) trước đó, không có thì về Đơn vị gốc. Người không có ở tab đó: dùng Đơn vị hiện tại / From / To ở tab "DS HAN Base (Current)".
- Mỗi người đúng một dòng NHAN_VIEN, ở đội theo file. Lịch lấy ở bảng của đội đó, ngày trống mới lấy ở bảng khác. Đơn vị ngoài trung tâm (TCNL, BKT…) → không vào danh sách phân công, tài khoản giữ nguyên. Có trong bảng chấm công mà không có trong file → cách cũ.
- Mọi cấp (cả P1–P3) chuyển đội theo file và giữ nguyên cấp; `apDungPhanCap` cũng không kéo về đội ghi trong PHAN_CAP. Tài khoản `manual` không bị đổi. Đổi đội ghi ở AUDIT_LOG `chuyenDoi`.
- File đọc ở lượt quét 0h thứ Hai (`roster_`, `monday_`), bản đọc cất ở Script Properties `V3_NHAN_SU_*` (chỉ mã, đơn vị, ngày). Trong tuần dùng bản đó, From / To vẫn có hiệu lực đúng ngày. Sửa file mà muốn áp dụng ngay: chạy `docLaiNhanSu()`.
- File không đọc được → dùng bản tuần trước, đêm sau đọc lại; chưa có bản nào thì giữ đội đang ghi trong app. Ghi AUDIT_LOG `docNhanSuLoi`; đọc được ghi `docNhanSu`.
- `V3_SCAN_DAY` = ngày đã quét: lượt `dailyRefresh` thứ hai trong ngày tự bỏ qua (tài khoản chủ hệ thống có thể còn lịch 12:00 và 23:30 mà tài khoản khác không xóa được; khi lượt 0h lỗi thì các lượt đó quét bù).
- Cài: dán `00`, `21`, `90` → triển khai → thêm SETTINGS `nhan_su_id` → chạy `datLichQuet()` → chạy `dailyRefresh()`.
- Test: `node tests/phan_doi_theo_file.test.js`.
- Máy chủ thật chạy 4.12.1 từ 29/12/2026 (phiên bản triển khai 32, cùng địa chỉ); `nhan_su_id` và lịch quét 0h đã đặt.

## Nạp phân lịch tháng, chỉ P0 (web 4.15.0 / máy chủ 4.13.0, 12/2026)
- Chủ app yêu cầu: một mục trên thanh điều hướng để hằng tháng kéo file Excel "Phân lịch đội" vào, chỉ P0 thấy và thao tác. File này là lịch **tàu / gói công việc của từng đội**, không có tên người; lịch đi làm vẫn lấy ở bảng chấm công. Từ web 4.17.0 / máy chủ 4.15.0, Thông tin chung dùng dữ liệu này để vẽ dải tàu (mục cuối file).
- Đọc file ngay trên trình duyệt (`readXlsx`, không dùng thư viện), tìm cột theo tên ("AC Reg.", "WP No.", "Squad", cột ngày "dd/mm", cột điểm từng đội), tháng lấy ở tiêu đề. Báo khi: file ghi "Bản nháp", tổng điểm lệch dòng tổng, thiếu cột ngày, đội lạ.
- Lưu ở sổ hệ thống: tab `PHAN_LICH` (mỗi gói công việc một dòng, `days` = "01X 02X 10X*") và `PHAN_LICH_NAP` (mỗi tháng một dòng), tự tạo khi dùng lần đầu. Nạp lại một tháng thì thay toàn bộ dòng của tháng đó.
- Chặn quyền: route có `p0: true` thì `doPost` chỉ cho token P0 (P1 cũng bị chặn); `publicUser_` chỉ trả `p0` cho P0; `NAV` có `p0: true` thì chỉ P0 thấy.
- Cài: dán `00`, `01`, `10`, `36` (file mới) → triển khai phiên bản mới → gộp web. Web cũ chạy bình thường với máy chủ mới.
- Test: `node tests/phan_lich.test.js`. Không đưa file phân lịch thật vào repo.
- Đã gộp vào `main` ngày 29/12/2026 với `[skip netlify]`: Netlify vẫn 4.14.2, máy chủ thật vẫn 4.12.1. Mục chỉ hiện khi máy chủ thật lên 4.13.0. Lần gộp sau không ghi `[skip netlify]` thì Netlify phát hành luôn phần này.

## Ai được làm ATVSLĐ: theo file nhân lực, đọc mỗi tuần (máy chủ 4.14.0, 12/2026)
- Chủ app yêu cầu cập nhật danh sách "NHÂN LỰC SAG và ATVSLĐ HAN BASE" mỗi tuần một lần và chọn **đúng hẳn theo file**: có dấu x ở cột ATVSLĐ → P3 (P1/P2 giữ cấp, thêm `atv`); không có → P3 về P4_SAG, P1/P2 bỏ `atv`. Đội tự đặt P3 cho người ngoài file thì đến thứ Hai bị đưa lại về P4: muốn giữ phải ghi vào file.
- ID file ở SETTINGS `nhan_luc_id` (không đưa vào repo), để trống thì tắt. Code: `nhanLuc_`, `nhanLucFrom_`, `nhanLucApply_` trong `21_cham_cong.gs`, gọi từ `dailyRefresh`; tuần nào chưa đọc được thì đêm sau đọc lại. Đọc ngay: chạy `docLaiNhanLuc()`.
- Đơn vị ghi trong file này không dùng để xếp đội (đội theo file danh sách lao động). Cột SAG không dùng: ai cũng nhận được SAG.
- Mã và tên lệch nhau: đúng một người cùng đội có tên đó thì lấy người đó, không thì tin mã. Không có mã: tìm theo tên trong đội hoặc đội gốc. Dòng không rõ là ai ghi ở AUDIT_LOG `docNhanLuc`.
- File lỗi, đổi tên cột, hoặc còn dưới 20 người / dưới 60% lần trước → không đổi quyền ai, ghi `docNhanLucLoi`. Ai đổi quyền phải đăng nhập lại.
- `apDungPhanCap` xong thì áp lại danh sách đọc gần nhất (`V3_NHAN_LUC_IDS`), nên dòng P3 trong PHAN_CAP không còn quyết định ai làm ATVSLĐ.
- Phân công ATVSLĐ đã giao từ trước cho người vừa về P4 vẫn giữ, người đó vẫn chấm được.
- Test: `node tests/nhan_luc_atvsld.test.js`.
- Máy chủ thật chạy 4.14.0 từ 29/12/2026 (phiên bản triển khai 36, cùng địa chỉ); `nhan_luc_id` đã đặt, đã đọc lần đầu: 57 người, thêm 22, bỏ 7.

## Lịch Thông tin chung theo mẫu chủ app (web 4.16.0, 12/2026)
- Chủ app thấy lịch hơi loạn và gửi hình mẫu (29/12/2026): thẻ trắng từng người, cột đội xanh đậm có máy bay mờ, ô "Chưa phân" cam và "Không áp dụng" xanh / xám có hình. Yêu cầu kèm theo: **giữ font Roboto, giữ nguyên hàng ngày như bản cũ** (4.16.2: thứ và ngày căn giữa ô), phiếu đang làm hiện % bằng vòng tròn đầy dần, không có dấu V nhỏ ở dòng nhánh, SAG chữ xanh dương (4.17.5, trước đó xanh lá), ATVSLĐ chữ xám; **nền ô và thẻ trắng hết, kể cả cột hôm nay** (chỉ ô "Chưa phân", "Không áp dụng" và thẻ còn finding có màu).
- Code: js/views/info.js `dayPeople` (thẻ người), `stIcon`, `teamDays`, `naBar`, `emptyDay`, `fillBox`; hình vẽ tay nằm trong `LICH_SVG` (`<symbol>`, gọi bằng `svgIc('tên')`), không thêm file ảnh. CSS: khối "v4.16.0" trong styles.css.
- Bên phải dòng nhánh không ghi tổ/zone (4.16.1: chủ app bảo bỏ, xem khi rê chuột hoặc bấm vào thẻ), chỉ ghi % (luật mới nhất: 4.17.9, cuối file). Vòng tròn của người làm hai nhánh là trung bình % hai phiếu (`donePct`).
- Finding đang mở (4.16.2, `openSrc`): vòng đỏ ghi tổng, dòng nhánh ghi nguồn bằng chữ đỏ: trong phiếu "2 vấn đề", ngoài phiếu "1 báo nhanh", có cả hai "2 vấn đề + 1 báo nhanh" (chữ do chủ app chọn).
- Cột đội (4.16.2, ý chủ app): tên ở giữa ô, nền xanh của theme (`--brand`), không còn hình máy bay. Tên trượt theo khi cuộn dọc ở hàng cao (`.tm` sticky). Đốm sáng bay trong ô chỉ có ở 4.16.2, chủ app bảo bỏ ở 4.17.0.
- Đuôi nghề trong tên ("- MECH", "- ME567") bị bỏ trên lịch, trừ khi trong ô có hai người trùng tên (`bareName`).
- "Không áp dụng": các ngày liền nhau cùng lý do và ghi chú gộp thành một dải, mỗi ngày vẫn có một nút trong suốt riêng để sửa đúng ngày đó.
- Hình trong ô chỉ hiện khi hàng cao từ 96px (container query). Dải nhiều ngày để `overflow: visible`: dùng `hidden` thì chữ không bám theo khi kéo ngang, dùng `clip` thì Chrome điện thoại vẽ đen góc bảng.
- Số finding đang mở lấy theo `open_findings` của máy chủ. Trước đây bị chặn trên bởi số mục không đạt nên thiếu khi một mục có nhiều finding.
- 4.16.0, 4.16.1 (29/12/2026) và 4.16.2 (30/12/2026) gộp vào `main` với `[skip netlify]`: web Squad 5 nhận bản mới, Netlify vẫn 4.14.2.

## Dải tàu trên Thông tin chung (web 4.17.0 / máy chủ 4.15.0, 12/2026)
- Chủ app yêu cầu: có phân lịch tháng rồi thì lịch phải cho biết đội có tàu nào, ngày nào không có tàu. Mỗi đội là một khối riêng, cách nhau một khoảng; ngay trên hàng người có dải màu vàng dài đúng số ngày check, ngày không có tàu là dải xám.
- Máy chủ: `board_` trả thêm `tau: {months, rows}` (`tauBetween_`, `plThang_` trong 36_phan_lich.gs, nhớ tạm 10 phút, nạp lại file thì xóa). Mỗi người chỉ thấy tàu của đội mình được xem. Bỏ gói chưa phân đội và ngày ghi "–" (tạm hoãn). Không gửi điểm công việc.
- App (info.js `tauRow`, `openTau`): các gói của cùng một tàu liền hoặc trùng ngày gộp thành một dải; trên dải chỉ ghi tên tàu (ý chủ app), nằm giữa phần dải đang thấy, kéo ngang thì đi theo (4.17.1, `centerTau`), nội dung check xem khi rê chuột hoặc bấm; dải dài nằm sát hàng người, trùng ngày thì xếp lên trên. Đội 5 có hai line (ý chủ app): tàu VNA vàng, tàu LUF đen (chú thích ghi "Tàu VNA" / "Tàu LUF"; tàu hãng khác như VA-VJ, VA-VU cũng vàng), mỗi line một dòng, hai dòng sát nhau; hai tàu cùng line gối nhau tối đa 3 ngày thì chung dòng, ngày gối chia đôi theo chiều cao (4.17.1); nhận ra LUF bằng cột hãng (`DLH`, `VA-DLH`) hoặc số đăng ký `D-…` (`tauLuf`). Thẻ người Đội 5 có góc trên bên phải cùng màu theo line của người đó (`lineOf`, lấy cột `line` của USERS có sẵn trong lệnh `master`). Dải tràn mép trái / phải = bắt đầu từ tháng trước / còn sang tháng sau. Bấm dải để xem các gói công việc.
- Không vẽ dải khi: máy chủ cũ, tháng chưa nạp file, hoặc đơn vị không nằm trong phân lịch (SCCT, PVBD, PKT). Đội có tên "Đội <số>" mà cả tháng không có gói nào thì xám hết (Đội 4 tháng 12/2026).
- Đội tạm gộp (web 4.17.2 / máy chủ 4.15.1): SETTINGS `tau_gop` = `Đội 1>Đội 4` thì tàu file ghi Đội 1 hiện ở Đội 4 cho mọi người xem được Đội 4, hàng Đội 1 không vẽ dải. Hết gộp: thêm ngày kết thúc (`Đội 1>Đội 4 2026-11-15 2027-01-31`) để lịch cũ giữ nguyên, hoặc xóa trống (`tauGop_`).
- Dải xám không tự đổi ô "Chưa phân" thành "Không áp dụng"; hai thứ này vẫn độc lập.
- Test: `node tests/phan_lich.test.js`. Phát hành: dán `00`, `30`, `36` → triển khai phiên bản mới → gộp web.
- Máy chủ thật chạy 4.15.0 từ 30/12/2026 (phiên bản triển khai 37, cùng địa chỉ). Cùng ngày chủ app bảo đưa tất cả lên Netlify: Netlify đi thẳng từ 4.14.2 lên 4.17.0 (nạp phân lịch tháng, lịch Thông tin chung mới, dải tàu).
- 4.17.1, 4.17.2 (web) và máy chủ 4.15.1 (phiên bản triển khai 38) phát hành cùng ngày 30/12/2026; `tau_gop` đã đặt `Đội 1>Đội 4`.

## Màu xanh cho phần đã khắc phục, viền đỏ khi quá ngày chưa nộp (web 4.17.3 / máy chủ 4.15.2, 12/2026)
- Chủ app yêu cầu, chỉ ở thẻ người trên Thông tin chung. Chữ "n vấn đề", "n báo nhanh": còn mở thì đỏ (`openSrc`), đã khắc phục thì xanh (`fixSrc`); cùng nhánh có cả hai thì đỏ trước, xanh sau. Số trong vòng đỏ vẫn chỉ đếm phần còn mở.
- `board_` trả thêm `fixed_findings` cho mỗi phiếu: đếm thẳng ở PHAT_HIEN, vì cột `finding` đếm theo mục (một mục nhiều finding thì thiếu). Máy chủ cũ không có thì app suy từ cột `finding`.
- Thẻ viền đỏ (`isLate`, lớp `.tre`): quá hạn điền mà có phiếu chưa nộp, gồm chưa làm, làm dở, làm xong chưa ký nộp. Hạn lấy ở `dayState`: hết ngày, ca đêm thì 60 phút sau khi tan ca. Báo nhanh không tính.
- Test: `node tests/the_nguoi.test.js`. Phát hành: dán `00`, `30` → triển khai phiên bản mới → gộp web.
- Máy chủ thật chạy 4.15.2 từ 30/12/2026 (phiên bản triển khai 39, cùng địa chỉ); web 4.17.3 lên Netlify cùng ngày.
- 4.17.4 (chủ app: "SAG cũng hiện % tiến độ"): trong một thẻ, nhánh này ghi % thì nhánh kia cũng ghi (`coPct`), chưa làm là 0%, đã nộp là 100%, thay cho chữ "Xong" / "Chưa làm"; nguồn finding ở dòng dưới, bên phải. Nhánh không được phân công, chỉ có báo nhanh, thì không có tiến độ để tính nên ghi "không có phiếu". (4.17.5: đã nộp thì luôn ghi 100%, kể cả thẻ một nhánh; chỉ thẻ chưa bắt đầu gì mới không ghi %.)
- 4.17.5 (chủ app): SAG đổi từ xanh lá sang xanh dương `#2E3191` (mã màu lấy trong ảnh chủ app gửi) ở mọi màn: lịch, nhãn, nút và ô SAG ở Phân công; đổi một chỗ là `--sag` / `--sag-bg` trong styles.css. Xanh lá nay chỉ còn nghĩa "xong / đã khắc phục". Bỏ mục "Không áp dụng" khỏi hàng chú thích; ô "Không áp dụng" trên lịch vẫn như cũ. Giữa hai nhánh có đường mảnh; "n vấn đề", "n báo nhanh" luôn nằm bên phải, mỗi màu một dòng, đỏ trước xanh sau (trước đó căn trái).
- 4.17.4, 4.17.5 phát hành lên Netlify cùng một lần ngày 30/12/2026, máy chủ giữ 4.15.2. Vòng tròn cạnh tên vẫn là một vòng chung cho cả thẻ (chủ app hỏi tách hai vòng rồi bỏ).
- 4.17.6 (chủ app): màn đăng nhập không còn điền sẵn mã nhân viên của lần đăng nhập trước (`showLogin`), ô mã luôn trống. Mã do trình duyệt lưu cùng mật khẩu thì vẫn do trình duyệt tự điền.
- 4.17.7 (chủ app): Phân công bỏ nút `↶` (hoàn tác hết thay đổi chưa lưu), chỉ còn `−` và `✓` cạnh các nút giao. Bỏ thay đổi chưa lưu: bấm lại đúng ô đó, hoặc đổi tháng / đội rồi chọn bỏ. Trên điện thoại `✓` nằm sát `−` (chủ app), cả hàng nút dồn trái, không giãn đều như trước.

## Checklist mẫu giống checklist thật (web 4.17.8, 12/2026)
- Chủ app yêu cầu: bản mẫu có cấu trúc và thao tác y như checklist thật, chỉ không lưu. Bản mẫu dùng thẳng `renderChecklist` với phiếu giả `ph.mau = true` (mã `MAU_…`), nên sửa màn chấm thật là bản mẫu đổi theo.
- Kết quả nằm trong `TPL` (bộ nhớ trang): không ghi IndexedDB, không gửi máy chủ, thoát là mất. Ghi dữ liệu trong màn chấm phải qua `ckPut`; chỗ nào gọi máy chủ thì kiểm tra `ph.mau`.
- Khác phiếu thật: không khóa theo ngày, giờ (`phaseWindow`); có khung báo, nhãn "BẢN MẪU" (cả khi in, cả trong báo cáo Zalo), nút "Làm lại"; P1 đổi được đội. Nút chụp ảnh ở thanh điều hướng bị chặn khi đang ở bản mẫu vì nó báo finding thật.
- Vào / thoát chỉ qua `go('deploy', { mau: true })` và `go(màn khác)`: `tplStart` / `tplStop`. Bản mẫu là một bước riêng trong lịch sử (`history.state.mau`) nên nút Quay lại của máy thoát đúng về màn trước.
- 4.17.7 và 4.17.8 phát hành lên Netlify cùng một lần ngày 30/12/2026, máy chủ giữ 4.15.2.

## Thẻ người: tiến trình luôn cùng dòng với nhánh (web 4.17.9, 12/2026)
- Chủ app yêu cầu, thay cho luật ghi % ở 4.17.4 và 4.17.5: dòng ATVSLĐ và dòng SAG lúc nào cũng ghi tiến trình ngay cùng dòng, bên phải: chưa làm 0%, đang làm n%, đã nộp 100%. Nhánh không được phân mà có báo nhanh thì chỗ đó ghi "Không phân công" (trước là "không có phiếu").
- "n vấn đề", "n báo nhanh" luôn ở các dòng bên dưới, căn phải, đỏ trước xanh sau.
- "ATVSLĐ" và "Không phân công" vừa khít một dòng ở cột 184px, nên cột ngày trên điện thoại cũng rộng 184px (trước 168px). Đổi cỡ chữ hay độ rộng cột thì đo lại dòng này.
- Test: `node tests/the_nguoi.test.js`.
- 4.17.9 phát hành lên Netlify ngày 30/12/2026, máy chủ giữ 4.15.2.
- 4.17.10 thử thêm dòng zone chữ đen dưới tên (chủ app hỏi), xem hình xong chủ app bảo bỏ. 4.17.11 giống hệt 4.17.9: thẻ người **không ghi zone**, xem khi rê chuột hoặc bấm vào thẻ. Hai bản này gộp vào `main` ngày 30/12/2026 với `[skip netlify]`, Netlify vẫn 4.17.9.

## Quay lại checklist trước 4.9, cách dùng mới (web 4.18.0 / máy chủ 4.16.0, 12/2026)
- Chủ app yêu cầu (30/12/2026): lấy lại checklist trước đây nhưng giữ phong cách và cách dùng của checklist mới, một mục ghi được nhiều finding. Chủ app chọn "Sáng và chiều như cũ" cho cách chia, và bốn lần nhắc bỏ giữa ca, lần cuối 30 phút trước khi hết ca.
- Mỗi dòng HANG_MUC là một mục = một thẻ (`itemHtml` trong checklist.js): số, tên, nội dung, phương pháp, thời lượng lấy nguyên từ HANG_MUC, chữ trong `[[ ]]` hiện đỏ (`rich`). Sửa chữ ở Quản trị → Hạng mục là app đổi theo.
- SAG: 9 mục, chấm buổi sáng `S` và buổi chiều `C` (18 lần). ATVSLĐ: 6 mục, một lần trong ngày `X`; mục 7–9 (`section` = `extra`) thu gọn, chỉ chấm khi có, không tính vào tiến độ. Mở cả ngày, không khóa theo giờ ca. Mã kết quả như trước 4.9: `<phieu_id>_SAG04_S`.
- Cách dùng: chạm thẻ = đạt, vuốt phải hoặc nút cờ = không đạt → bảng chụp ảnh + mô tả. Nhiều finding: nút "＋ Thêm finding" hoặc vuốt tiếp thẻ đỏ, tối đa 10 mỗi mục mỗi buổi. Khung khắc phục thu gọn một dòng (`fixHtml`). Chấm đủ thì tự mở bảng ký; phải ký mới nộp.
- Phiếu đã có kết quả kiểu 4.9 – 4.17 (`SAG04_2` ở `D`/`G`/`K`/`P`): `kieuCu` nhận ra, app vẽ và cho làm nốt theo kiểu đó. Vì vậy `CHECKLIST` trong hang_muc.js phải giữ nguyên từng chữ (test giữ mã băm).
- `buildModel` (checklist.js) là chỗ duy nhất quyết định cách chia, dùng chung cho màn chấm, xem phiếu (info.js), báo nhanh, bản in, bản mẫu, Zalo. `model.one` = mỗi mục một thẻ.
- Báo nhanh vào phiếu SAG: chọn sẵn buổi đang diễn ra (`buoiNow`: 5 giờ đầu ca là sáng, sau đó là chiều), đổi được.
- Bản in: mỗi mục một dòng, SAG có cột sáng và cột chiều; phiếu không có finding vừa một trang A4 ngang.
- Phát hành: dán `00`, `51`, `60`, `90` → triển khai phiên bản mới → gộp web. Không phải chạy hàm nào, sổ không đổi. Bản đang chạy của `90_cai_dat.gs` có thêm hàm tạm ở cuối: giữ lại khi dán.
- Test: `node tests/checklist_theo_ca.test.js` (hạng mục hai bên, giờ điền phiếu, nhắc ca so mọi mã ca), `node tests/checklist_mot_muc.test.js` (thẻ một mục, nhiều finding, phiếu kiểu cũ, ghi và đọc lại qua máy chủ).
- Đã gộp vào `main` ngày 30/12/2026 với `[skip netlify]` (chủ app chọn): web Squad 5 và GitHub Pages nhận 4.18.0, Netlify vẫn 4.17.9, máy chủ thật vẫn 4.15.2 nên thông báo khi đã đóng app còn theo mốc cũ. Hai bản web mở được phiếu của nhau. Lần gộp sau không ghi `[skip netlify]` thì Netlify lên luôn bản này: lên máy chủ 4.16.0 trước.

## Nút khắc phục cho finding từ checklist (web 4.18.1, 12/2026)
- Chủ app yêu cầu (31/12/2026): bảng chi tiết một người ở Thông tin chung (`openPersonDay`) trước đây chỉ có nút "Chi tiết / khắc phục" ở finding báo nhanh. Nay finding trong checklist cũng có, mở cùng bảng `openQuickFinding` (tiêu đề "Checklist · …"). Quyền không đổi: người báo, P1, P2/P3 của đội mới thấy ô khắc phục.
- Bảng đó hiện thêm ảnh khắc phục đã gửi. Máy chủ không đổi. Test: `node tests/khac_phuc_checklist.test.js`.
- Phát hành lên Netlify ngày 31/12/2026: Netlify đi từ 4.17.9 lên 4.18.1 (gồm cả checklist mới của 4.18.0). Chủ app bảo cập nhật luôn, không chờ máy chủ, nên máy chủ thật vẫn 4.15.2: chấm, nộp, khắc phục không ảnh hưởng, chỉ thông báo khi đã đóng app còn theo mốc và lời cũ (có "giữa ca", còn 20 phút). Khi vào được Apps Script: dán `00`, `51`, `60`, `90` rồi triển khai phiên bản mới.
- Cùng ngày, chủ app bảo lùi lại: Netlify về 4.17.9 lúc 10:26, lên lại 4.18.1 lúc 17:00. Web Đội 5 và GitHub Pages giữ 4.18.1. Lúc 17:00 máy chủ thật là 4.17.0 nhưng `51`, `60`, `90` vẫn bản cũ (4.7.0, 4.9.0, 4.14.0): còn phải dán ba file này thì lời nhắc ca mới đúng.

## Đọc trước tháng sau, không đổi đội tài khoản (máy chủ 4.17.0, 12/2026)
- Vì sao: 31/12/2026 có người mở tháng 12/2027 ở Phân công, `grid_` dựng sổ tháng đó rồi `syncUsers_` ghi đội của tháng 12/2027 vào USERS, 25 tài khoản nhảy sai đội. Ngoài ra lưới tháng sau chỉ tự đọc chấm công ở lần mở đầu tiên, nên tháng 1/2027 trống.
- `syncUsers_`: đọc tháng chưa tới thì không sửa tài khoản đã có (chỉ thêm người mới). Tài khoản chuyển đội khi sang tháng (`monthClose` 0:15 ngày 1). `autoToRules_` cũng chỉ chạy cho tháng đã tới.
- `refreshNext_` (cuối `dailyRefresh`): mỗi đêm, từ ngày 28 (`NEXT_MONTH_DAY`, chủ app yêu cầu, 4.21.0; trước đó thì không tự quét, mở tháng sau ở Phân công cũng không tự tạo sổ, nút đọc lại bảng chấm công vẫn dùng được), đọc trước tháng kế tiếp, ghi AUDIT_LOG `docThangSau` / `docThangSauLoi`. Tháng sau lỗi không ảnh hưởng tháng này.
- `grid_` chỉ tự tạo sổ cho tháng này và tháng kế tiếp; `refreshRoster_` từ chối tháng xa hơn, lỗi thì ghi `refreshRosterLoi`.
- Đội nào chưa chuyển bảng chấm công (ô B1 / B2) sang tháng mới thì vẫn chỉ có danh sách người, chưa giao việc được.
- Tài khoản đã nhảy sai đội: đọc lại bảng chấm công ở **tháng hiện tại** là về đúng.
- Phát hành: dán `00`, `21`, `31` → triển khai phiên bản mới. Không phải chạy hàm nào, web không đổi. Nếu máy chủ thật còn 4.15.2 thì dán luôn `51`, `60`, `90` của 4.16.0.
- Test: `node tests/thang_sau.test.js`.
- 4.17.2: nguyên nhân thật làm tháng 1/2027 trống là `writeNhanVien_`. Đội chưa chuyển bảng thì người của đội chưa có mã công, dòng chỉ có 11 cột trong khi Google đòi 42, nên cả lượt đọc dừng giữa chừng (từ trước 4.17, `monthClose` cũng dính). Nay luôn ghi đủ cột. Sheets giả trong test đã báo lỗi giống Google.
- Máy chủ thật chạy 4.17.2 từ 31/12/2026 (phiên bản triển khai 43, cùng địa chỉ); `51`, `60`, `90` vẫn bản cũ.

## Màn mở đầu bỏ thanh loading (web 4.18.2, 12/2026)
- Chủ app yêu cầu (31/12/2026): bỏ thanh loading dưới tên app ở `js/lib/intro.js` và khoảng chờ dành cho nó. Logo, tên app và các hiệu ứng khác giữ nguyên. Màn mở đầu còn khoảng 7,3 giây (trước 8,6).
- Thanh đó chỉ để trang trí, không đo việc tải dữ liệu.
- Phát hành lên Netlify ngày 31/12/2026 (chủ app chọn), máy chủ không đổi.

## Vị trí đỗ hiện tại của tàu trên dải tàu (web 4.18.3 / máy chủ 4.17.1, 12/2026)
- Chủ app yêu cầu (31/12/2026): sau tên tàu có logo P (hình chủ app gửi, vẽ lại thành `lv-do` trong `LICH_SVG`) và vị trí đỗ, ví dụ "A662 P L3". Quét mỗi giờ một lần từ 5 giờ sáng đến 12 giờ đêm (chủ app xác nhận là đêm).
- Nguồn: tab "PSM - Details" của bảng "SÂN ĐỖ" (chỉ đọc). ID ở SETTINGS `san_do_id` (không đưa vào repo), trống = tắt. Khung giờ ở SETTINGS `san_do_gio`, trống = `5-24` (24 = lượt 0 giờ).
- Máy chủ (36_phan_lich.gs): `quetSanDo` (lịch mỗi giờ, ngoài khung thì bỏ qua) → `sanDoFrom_` → Script Properties `V3_SAN_DO`, chỉ giữ lần đọc gần nhất. `tauBetween_` gửi kèm `do: {at, vt}`, chỉ những tàu của đội được xem. Đọc lỗi thì giữ bản cũ và ghi AUDIT_LOG `docSanDoLoi`; quá 24 giờ thì thôi hiện.
- Chỉ lấy dòng có STT; phần cuối tab là tàu đã kéo ra khai thác. Ô "INOP" bỏ qua. So số tàu bằng `tauKey_` = `tauKey`.
- App: chỉ dải có ngày hôm nay mới ghi vị trí. Logo P nằm sát vị trí, cách xa mã tàu hơn (chủ app). Bấm dải thấy vị trí và giờ cập nhật. Tàu không có trong bảng sân đỗ thì chỉ ghi tên như cũ.
- Nút "Sơ đồ sân đỗ" trên Thông tin chung (chủ app): `js/views/san_do.js`, bố trí theo tab "PSM - Drawing", toạ độ ở `SD_CHO`. Dữ liệu `do.cho` là cả sân đỗ nên ai đăng nhập cũng thấy mọi tàu. Bấm một tàu thì hiện bắt đầu, kết thúc, đội và loại check (`do.lich`, `sanDoCheck_`: bảng "List of A/C HAN Base Maintenance Check" ở các cột ngoài cùng bên phải tab "PSM - Drawing"; một ô có thể ghi hai đợt; mọi người xem được cho mọi tàu trên sân). L3 – L6 dài suốt Hangar 2 (chủ app). Phòng DOC các đội quanh Hangar 2 (`do.doc`) theo chỗ đặt nhãn "Squad n" trên tab đó, tàu của đội lấy ở bảng check; DOC Hangar 1 theo đội của tàu đang đỗ. Tàu đang check hôm nay viền xanh lá. Mở ra thấy trọn sân đỗ; phóng to bằng hai ngón tay, lăn chuột hoặc nút + − (`sdZoom`, đổi viewBox). Không có danh sách tàu bên dưới (chủ app bỏ), chỉ chỗ đỗ lạ chưa có trong `SD_CHO` mới liệt kê ở đó. Máy chủ chưa gửi `cho` thì không có nút.
- Sửa lỗi báo đỏ "Có 1 mục bị máy chủ từ chối: Phiếu đã nộp" lặp mãi (chủ app gửi ảnh): phiếu đã nộp ở máy khác hay web khác, hoặc nộp rồi mất mạng lúc nhận trả lời, thì máy còn mục chờ gửi không bao giờ gửi được. Nay `theoPhieuDaNop` (dong_bo.js) lấy theo bản đã nộp; finding máy chủ chưa có thì giữ lại, mở lại phiếu là tự gửi. Lỗi cũ không báo lại mỗi lần tự đồng bộ. Test: `node tests/phieu_da_nop.test.js`.
- Mọi ô chọn ngày ghi dd/mm/yy, ô chọn tháng ghi mm/yyyy, không theo ngôn ngữ của máy (chủ app): vẽ ô bằng `dtIn`, đặt giá trị bằng `setDt` (tien_ich.js), sự kiện ở cuối giao_dien.js. Không viết thẳng `<input type="date">`. File CSV cũng ghi dd/mm/yy.
- Hàng chú thích trên Thông tin chung thu gọn thành nút "Chú thích" (`#mxLg`), mặc định đóng, bấm mới mở (chủ app).
- Phát hành: dán `00`, `36` → thêm SETTINGS `san_do_id` → chạy `datLichSanDo()` một lần → triển khai phiên bản mới → gộp web. Web và máy chủ lên trước sau đều được.
- Test: `node tests/san_do.test.js`.
- Nhãn "Hôm nay" ở hàng ngày nằm trên cùng, giữa ô (chủ app).
- Máy chủ thật chạy 4.17.1 từ 31/12/2026 (phiên bản triển khai 42, cùng địa chỉ), `san_do_id` và lịch quét mỗi giờ đã đặt; web 4.18.3 lên Netlify cùng ngày. `51`, `60`, `90` trên máy chủ thật vẫn bản cũ.

## Phân lịch tháng: đọc thêm form "Lịch khoán định kỳ" (web 4.18.4, 1/2027)
- Chủ app gửi file tháng 1/2027 theo form khác và yêu cầu đọc được, **form cũ vẫn giữ**. App tự nhận form theo dòng tiêu đề: "AC Reg." + "WP No." là form cũ, "A/C Reg." + "Check Type" là form mới (`parseLichKhoan` trong doc_xlsx.js). Máy chủ không đổi.
- Tháng lấy ở cột ngày (ô ngày thật), phải khớp ô "Tháng" / "Năm". Form mới không có số WP và ca. "VJ A540" → tàu A540, hãng VJ. Cột Ghi chú nối vào sau Check Type.
- Ô ngày: `x` làm check; `E` kéo dài, ngày kết thúc lấy ở "Ext to". Dòng PHASE CHECK CA3 không ghi số tàu: chỉ giữ điểm từng đội để khớp dòng tổng, không lên lịch. Dòng WO, nhân lực: bỏ.
- Tàu BQDB (gửi bảo quản dài hạn) lưu và xem được ở màn Nạp phân lịch nhưng **không vẽ dải** trên Thông tin chung (`tauRow`), không thì đội có tàu BQDB sẽ kín dải cả tháng.
- Test: `node tests/phan_lich.test.js`. Không đưa file thật vào repo.

## Zone của từng người (web 4.19.0 / máy chủ 4.18.0, 1/2027)
- Chủ app yêu cầu (31/12/2026): mỗi người có một zone, hiện bằng vòng đen chữ trắng cạnh tên (hình mẫu: 128, 567, 34, Tổ 1); ai chưa có zone ghi N/A, trừ PVBD, SCCT, PKT; SCCT ghi tổ. Cùng lúc: tên người trên thẻ Thông tin chung màu đen.
- Lưu ở cột mới `USERS.zone` (tự thêm khi lưu lần đầu), bảng chấm công không ghi đè. Giá trị: `128`, `34`, `567`, `AVI`, `N/A`; SCCT `Tổ 1` … `Tổ 7`; PVBD, PKT luôn trống. Trống = theo cột Tổ của bảng chấm công.
- App lấy zone theo thứ tự (`zoneOf` trong ma_ca.js): zone đặt tay → zone ở cột Tổ (USERS.to rồi `to` của phân công / quân số) → N/A. Đội 2, 3 ghi Tổ 1 / Tổ 2 là tổ, không phải zone, nên hiện N/A đến khi đặt zone. SCCT chưa ghi tổ thì không có vòng. PVBD, PKT không có vòng.
- Hiện ở: thẻ người Thông tin chung (sau tên); cột Tổ / Zone của Phân công (bảng chấm công ghi tổ khác thì ghi nhỏ bên dưới); danh sách Quản trị.
- Sửa: chỉ ở ô Zone trong form tài khoản (Quản trị, P1 và P2 như mọi trường khác), qua `saveUser_`. Bản thử đầu có bảng chọn zone bấm từ Thông tin chung / Phân công và lệnh `setZone`; chủ app bảo bỏ cả bảng (31/12/2026). Máy chủ dưới 4.18.0: app vẫn hiện vòng theo bảng chấm công, form không có ô Zone.
- Chưa đổi: sắp xếp, bộ lọc Zone/Tổ ở Phân công và nhãn vị trí của phân công / finding vẫn theo cột Tổ của bảng chấm công.
- Phát hành: dán `00`, `30`, `50` → triển khai phiên bản mới → gộp web. Không phải chạy hàm nào.
- Test: `node tests/zone_ca_nhan.test.js`.

## P4 khắc phục finding của người khác, P2/P3 mở lại phiếu đã nộp (web 4.20.0 / máy chủ 4.20.0, 12/2026)
- Chủ app yêu cầu (31/12/2026). Hiểu là trong phạm vi đội mình (P4 vốn chỉ xem được đội mình).
- **Khắc phục**: `canFixFinding_` (10) = `canFixFinding` (quyen.js). Người báo và P1/P2/P3 của đội như cũ. P4 cùng đội ghi "Đã khắc phục" cho mọi finding đang mở (checklist lẫn báo nhanh); finding đã khắc phục thì P4 chỉ mở lại được cái chính mình đóng. `closed_by` giữ người khắc phục. `updateFinding_` nay chạy trong khóa.
- **Mở lại phiếu**: P1, P2, P3 của đội (`canReopen`), kể cả khi đã qua ngày (trước đây chỉ P1/P2, trong đúng ngày). Phiếu về "chưa nộp" trong `REOPEN_HOURS` = 24 giờ; chỉ người được phân công hôm đó điền, ký nộp lại; họ được báo qua thông báo đẩy. Quá hạn chưa nộp lại thì khóa, P2/P3 mở lại được lần nữa. Kết quả và phần khắc phục cũ giữ nguyên.
- Cột mới ở cuối tab PHIEU (tự thêm): `reopened_at`, `reopened_by`, `reopen_until`, `first_submitted_at`. Sổ phân tích tính "nộp đúng ngày" theo lần nộp đầu.
- Sổ tháng đã đóng: khắc phục vẫn được; mở lại phiếu thì không, trừ phiếu của hôm qua. Finding mới thì dùng Báo nhanh.
- `master_` gửi cả phiếu cũ hơn 7 ngày trong tháng nếu đang mở lại. Phiếu ngày cũ đang mở lại không tự nhận ảnh chụp nhanh (`moLaiQuaNgay`).
- Web mới chạy được với máy chủ cũ (giữ luật cũ, xét `S.master.version`), nên web và máy chủ lên trước sau đều được.
- Phát hành: dán `00`, `01`, `10`, `30`, `32`, `33`, `34`, `50` (zone), `70` (và `51`, `60`, `90` nếu máy chủ thật còn thiếu) → triển khai phiên bản mới → gộp web. Không phải chạy hàm nào.
- Test: `node tests/mo_lai_phieu.test.js`, `node tests/so_luat_quyen.test.js`, `node tests/khac_phuc_checklist.test.js`.
- Máy chủ thật chạy 4.20.1 từ 02/01/2027 (phiên bản triển khai 44, cùng địa chỉ; quay lại: 43), đủ mọi file như repo, `51`, `60`, `90` không còn bản cũ. `90` trên máy chủ giữ thêm hàm tạm ở cuối. Web không đổi.

## Drive theo tháng (máy chủ 4.21.0, 1/2027)
- Mọi thứ của một tháng nằm trong một thư mục: `VAECO_SAG_ATVSLD/<năm>/<tháng>/<năm>` (ví dụ `2027` → `1/2027`), gồm sổ tháng, `Ảnh finding/<đội>/<nhánh>`, `Ảnh khắc phục/<đội>/<nhánh>`. Sổ phân tích năm ở thư mục năm; sổ hệ thống ở thư mục gốc.
- Tháng mới tự tạo đủ cấu trúc khi tạo sổ (`monthTree_`). Đóng sổ chỉ khóa và đổi tên, không chuyển sang `Luu_tru` nữa. Lấy nơi cất ảnh bằng `photoFolder_`; thư mục đội phải nằm ngay trên thư mục nhánh vì `getPhoto_` xét quyền theo tên đó.
- Dữ liệu cũ (`Thang`, `Anh_Finding`, `Luu_tru`): chạy tay `gomDriveTheoThang()` một lần sau khi triển khai; chỉ chuyển chỗ, mã tệp giữ nguyên; `con_nua: true` thì chạy lại. Không chạy trong khoảng 0:00–1:30 (lượt quét, đóng sổ, sổ phân tích).
- Test: `node tests/drive_theo_thang.test.js`.
- Máy chủ thật chạy 4.21.0 từ 02/01/2027 (phiên bản triển khai 45, cùng địa chỉ; quay lại: 44). Đã chạy `gomDriveTheoThang()` cùng ngày: 5 sổ về đúng thư mục, 69 ảnh còn đủ, 11 ảnh khắc phục đã tách riêng. Còn thư mục cũ `Thang`, `Anh_Finding`, `Luu_tru` vì chỉ tài khoản chủ hệ thống xóa được; hai sổ trống 12/2027, 01/2030 vẫn nằm trong `Thang`.

## Mở phiếu quên nộp để làm bù (web 4.22.0 / máy chủ 4.22.0, 1/2027)
- Chủ app chọn (02/01/2027): P1, P2, P3 của đội mở được phiếu chưa nộp của ngày đã qua (chưa làm hoặc làm dở), hạn 24 giờ, phiếu ghi rõ "Làm bù" và tên người mở. Trước đó `reopenPhieu_` chỉ nhận phiếu đã từng nộp.
- Vẫn là lệnh `reopenPhieu`. Chưa nộp lần nào (`first_submitted_at` trống) và đã qua giờ điền (`fillClose_`) thì là làm bù; chưa có dòng trong PHIEU thì tạo. AUDIT_LOG ghi `moLamBu`. Chỉ người được phân công điền và ký; họ nhận thông báo đẩy. Quá hạn thì khóa, mở được lần nữa.
- Cột mới ở cuối tab PHIEU (tự thêm): `lam_bu_at`, `lam_bu_by`. Dấu ở lại mãi, kể cả khi phiếu nộp rồi được mở lại.
- Nơi hiện dấu (`lamBuText` trong hang_muc.js): thẻ người (dòng "Làm bù"), bảng xem phiếu, Việc của tôi, màn chấm, chân bản in, báo cáo Zalo, file CSV phiếu.
- Thống kê và báo cáo tháng vẫn đếm phiếu làm bù là đã nộp; sổ phân tích ghi `nop_dung_ngay` = Không và để trống `phut_lam`.
- Sổ tháng đã đóng: chỉ mở được phiếu của hôm qua, như mở lại phiếu.
- Web mới với máy chủ cũ: không có nút. Web cũ với máy chủ mới: người được mở vẫn chấm được, chỉ thiếu chữ "Làm bù".
- Phát hành: dán `00`, `30`, `32`, `70` → triển khai phiên bản mới → gộp web. Không phải chạy hàm nào.
- Test: `node tests/mo_lai_phieu.test.js`.
- Máy chủ thật chạy 4.22.0 từ 02/01/2027 (phiên bản triển khai 46, cùng địa chỉ; quay lại: 45); web 4.22.0 lên Netlify cùng ngày.
- Lần gộp PR 59 bị Netlify bỏ qua ("a new one was scheduled for the same branch" dù không có lượt nào khác), phải gộp thêm một lần để web lên. Sau mỗi lần gộp, mở trang Deploys của Netlify xem lượt Production có chữ Published, đừng chỉ dựa vào việc gộp xong.
