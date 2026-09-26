# HANDOVER — MQA Notes

Cập nhật: 2026-09-26 (máy THAIBAHOA-HOME)

## Đã xong (1.1.0)
- Chịu vault ~200k note: `indexer.js` (worker) đọc/phân tích/cache/tìm kiếm; cửa sổ chỉ giữ chỉ mục gọn.
- Graph view bằng cosmos.gl (GPU): All notes / This note, tô sáng theo tên hoặc thư mục.
- Đo trên `Vault-CongViec/06-Kho-TaiLieu/Thu-vien-ATA` (190.522 note, 2,49 triệu link):
  mở lần đầu ~18 s, mở lại ~1,7 s, tìm 0,2 s, dựng graph ~0,15 s. Chi tiết trong README.
- Đã kiểm: chạy tự động qua `scripts/drive.js` (ATA + vault tạm), bản đóng gói `dist/win-unpacked`.

## Còn dở
1. Thư mục này là bản sao; repo gốc (`md-reader`, GitHub Actions build portable) **chưa cập nhật**.
   Đưa các file `indexer.js`, `src/core.js`, `src/graph.js`, `scripts/*` và các sửa đổi khác về
   repo gốc, chạy `npm install` (kéo `@cosmos.gl/graph`), build lại.
2. Mở lần đầu ~18 s (đọc 728 MB): có thể chia phân tích cho nhiều worker.
3. "This note" với note có hàng chục nghìn backlink bị giới hạn 3.000 nút.
4. Chưa tìm tiếng Việt không dấu.

## Lưu ý
- cosmos.gl: phải `pause()` bố cục trước khi fit/zoom, nếu không camera trượt khỏi các nút đang di chuyển.
- Kiểm tra lại: `node scripts/bench-index.js "<vault>"` và `node scripts/drive.js "<vault>" <kịch-bản.js>`.
