# HANDOVER — Lumen Notes (trước là MQA Notes)

© 2026 Eric Thai - Thai Ba Hoa — xem LICENSE.txt.

Cập nhật: 2026-09-26 (máy THAIBAHOA-HOME)

## Đã xong (1.1.0)
- Chịu vault ~200k note: `indexer.js` (worker) đọc/phân tích/cache/tìm kiếm; cửa sổ chỉ giữ chỉ mục gọn.
- Graph view bằng cosmos.gl (GPU): All notes / This note, tô sáng theo tên hoặc thư mục.
- Đo trên `Vault-CongViec/06-Kho-TaiLieu/Thu-vien-ATA` (190.522 note, 2,49 triệu link):
  mở lần đầu ~18 s, mở lại ~1,7 s, tìm 0,2 s, dựng graph ~0,15 s. Chi tiết trong README.
- Đã kiểm: chạy tự động qua `scripts/drive.js` (ATA + vault tạm), bản đóng gói `dist/win-unpacked`.

- 26/09: sửa lag graph trong bản exe — (1) bỏ đọc ngược vị trí từ GPU (`readPixels`) mỗi 120 ms
  khi bố cục chạy; (2) mặc định ẩn link của hub > 1.000 link. 19 → 120 FPS, đo bằng `scripts/drive.js`.

- 1.2.0 (27/09): engine đồ thị **Map** (chạy mọi máy) + chỉ mục tìm kiếm nén `search-index.js`
  (497 MB text → 50 MB, tìm không dấu, lưu đĩa). Máy yếu giả lập (không GPU, CPU chậm 4×):
  kéo bản đồ 90–164 FPS (GPU cũ 0,5 FPS); tổng RAM app 1,13 GB; tìm kiếm sẵn sàng 3,4 s sau khi mở.

- 1.3/1.4 (27/09): soạn thảo như Obsidian + trang Cài đặt. Kiểm thử tự động 18 + 7 bước đạt
  (`scripts/drive.js`, vault tạm): tự lưu, gợi ý [[, xung đột, đổi tên sửa link, checkbox, xoá,
  hoàn tác riêng từng note, khôi phục bản cũ, lưu khi đóng cửa sổ, các cài đặt.

- 1.5 (27/09): đổi tên MQA Notes → Lumen Notes (tự chuyển settings/cache từ thư mục AppData cũ);
  nút Undo/Redo/Versions trên thanh soạn thảo.
- 1.7 (27/09): Hướng dẫn sử dụng tiếng Việt trong app (`src/guide/huong-dan.md`, F1, Help → User guide); About bỏ đường dẫn, thêm mục Advanced.
- 1.6 (27/09): bản quyền tác giả: LICENSE.txt (độc quyền), THIRD-PARTY-NOTICES.txt (34 gói),
  thuộc tính exe (Company/Copyright), Help → About, trang About, dòng bản quyền đầu mỗi file.
  Lưu ý: `win.signAndEditExecutable` giờ = true để ghi thuộc tính exe; build trên Linux cần wine.

## Còn dở
1. Thư mục này là bản sao; repo gốc (`md-reader`, GitHub Actions build portable) **chưa cập nhật**.
   Đưa các file `indexer.js`, `src/core.js`, `src/graph.js`, `scripts/*` và các sửa đổi khác về
   repo gốc, chạy `npm install` (kéo `@cosmos.gl/graph`), build lại.
2. Mở lần đầu ~18 s (đọc 728 MB): có thể chia phân tích cho nhiều worker.
3. "This note" với note có hàng chục nghìn backlink bị giới hạn 3.000 nút.
4. ~~Chưa tìm tiếng Việt không dấu~~ — xong ở 1.2.0. Tìm theo từ/đầu từ, không còn tìm chuỗi giữa từ.
6. Tiếp theo theo yêu cầu Eric: Canvas (.canvas JSON Canvas), plugin (API riêng — plugin Obsidian
   không chạy trực tiếp), live preview, nhiều tab, templates.
5. Chưa đo trên máy yếu / card onboard (máy công ty) — nếu vẫn lag, chọn "hide above 200".

## Lưu ý
- cosmos.gl: phải `pause()` bố cục trước khi fit/zoom, nếu không camera trượt khỏi các nút đang di chuyển.
- Kiểm tra lại: `node scripts/bench-index.js "<vault>"` và `node scripts/drive.js "<vault>" <kịch-bản.js>`.
