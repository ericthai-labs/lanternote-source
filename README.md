# MQA Notes — trình đọc Markdown kiểu Obsidian (desktop)

App desktop độc lập, **không liên quan tới dashboard** (`index.html` / `classic.html`, `APP_REV`).
Mở một thư mục ghi chú `.md` (ví dụ vault Obsidian) và đọc như Obsidian. Chỉ đọc, không sửa file.
Không gửi dữ liệu đi đâu: mọi thứ đọc từ ổ đĩa máy mình, thư viện đóng gói sẵn, chạy không cần mạng.

## Dùng

- **Windows:** tải `MQA-Notes-x.y.z-portable.exe` (GitHub → Actions → "MQA Notes (desktop build)"
  → Artifacts), chạy trực tiếp, không cần cài, không cần quyền admin.
- Lần đầu: **Open a folder** → chọn thư mục vault. Lần sau app tự mở lại thư mục + ghi chú cuối.
- Sửa file bằng Obsidian / VS Code / OneDrive đồng bộ → app tự nạp lại trong ~1 giây.

| Phím | Việc |
|---|---|
| Ctrl+O hoặc Ctrl+K | Mở nhanh ghi chú theo tên (gõ tắt, ví dụ `adp26` → "Audit plan 2026") |
| Ctrl+Shift+F | Tìm trong toàn bộ nội dung; `tag:#audit` để lọc theo tag |
| Alt+← / Alt+→ | Lùi / tiến |
| Ctrl+\\ / Ctrl+Shift+\\ | Ẩn/hiện cột file / cột outline–backlinks |
| Ctrl+Shift+D | Sáng / tối |
| Ctrl+P | In / lưu PDF ghi chú đang mở |
| Ctrl+R | Nạp lại thư mục |

## Hỗ trợ cú pháp Obsidian

`[[Ghi chú]]`, `[[Ghi chú|tên hiển thị]]`, `[[Ghi chú#Mục]]`, `[[Ghi chú#^block]]`; nhúng
`![[Ghi chú]]`, `![[Ghi chú#Mục]]`, `![[ảnh.png|300]]`, audio/video; link Markdown thường
`[x](thu%20muc/file.md)`; front matter (hiện thành bảng Properties); `#tag` và `#tag/con`;
callout `> [!warning]`, `> [!tip]-` (gập được); `==highlight==`; `%%comment%%` (ẩn);
task list; bảng; sơ đồ ` ```mermaid `. Backlinks, outgoing links, outline ở cột phải.

Chưa có: công thức toán (LaTeX), graph view, Dataview, canvas, sửa file.

## Phát triển

```
cd md-reader
npm install        # tự copy marked / DOMPurify / mermaid vào src/vendor
npm start          # chạy thử
npm run dist:win   # build dist/MQA-Notes-x.y.z-portable.exe (chạy được cả trên Linux)
```

Cấu trúc: `main.js` (đọc/theo dõi thư mục, giao thức `vault://` phục vụ ảnh — chặn đường dẫn
thoát ra ngoài vault), `preload.js` (cầu nối IPC), `src/` (giao diện: `app.js`, `style.css`).
