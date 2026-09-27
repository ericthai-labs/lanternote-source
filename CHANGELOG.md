# Nhật ký thay đổi — Lumen Notes

Mọi thay đổi đáng chú ý của Lumen Notes (trước là *MQA Notes*) được ghi ở đây, bản mới nhất ở trên cùng. Cách đánh số phiên bản: `CHÍNH.PHỤ.SỬA` — tăng số **PHỤ** khi thêm tính năng, số **SỬA** khi chỉ sửa lỗi.

## 1.9.0 — 27/09/2026

### Thêm
- **Canvas**: mở và sửa file `.canvas` theo chuẩn JSON Canvas 1.0 — **dùng chung được với Obsidian**. Thẻ chữ (Markdown), thẻ ghi chú / ảnh / file, thẻ trang web, khung nhóm; nối thẻ bằng mũi tên có nhãn; tô màu; chọn nhiều; kéo, đổi kích thước, phóng to/thu nhỏ; hoàn tác / làm lại; tự lưu và bảo vệ khi file bị sửa ở nơi khác. Các trường lạ trong file được giữ nguyên.
- Tạo canvas mới: menu File, Command palette, chuột phải trên cây thư mục. Canvas hiện trong cây thư mục và Quick open (🧩).
- Đổi tên ghi chú thì các canvas chứa thẻ của ghi chú đó cũng tự cập nhật.

### Sửa lỗi
- Canvas và file ảnh bị sửa bởi chương trình khác nay được nhận ra và nạp lại (trước đây chỉ ghi chú `.md` được theo dõi).
- Tên mới gõ vào tiêu đề ghi chú không còn bị mất nếu chuyển sang ghi chú khác mà ô tiêu đề chưa kịp "rời" (xảy ra khi cửa sổ không được chọn).

## 1.8.0 — 27/09/2026

### Thêm
- **Trình xem ảnh** toàn màn hình: bấm vào ảnh trong ghi chú, hoặc file ảnh trong cây thư mục / Quick open. Phóng to tại con trỏ, kéo, xoay, *Fit* / *100%*, ← → chuyển ảnh, hiện kích thước và dung lượng, *Show in folder*, *Open with…*. Hỗ trợ PNG, JPG, GIF, WebP, SVG, BMP, AVIF, ICO.
- File ảnh hiện trong cây thư mục và Quick open (biểu tượng 🖼); tắt được trong Cài đặt → Files & links.
- Nhật ký thay đổi này, xem trong app tại **Help → What's new**.

## 1.7.0 — 27/09/2026

### Thêm
- **Hướng dẫn sử dụng tiếng Việt** ngay trong app: **F1**, Help → User guide, Command palette, màn hình chào.

### Thay đổi
- Trang About chỉ còn tên, phiên bản, bản quyền, tác giả và giấy phép; mở thư mục cài đặt và đặt lại cài đặt chuyển sang mục mới **Advanced**.
- Menu **Help** đặt sau **View** (đúng quy ước Windows).

## 1.6.0 — 27/09/2026

### Thêm
- Ghi nhận **bản quyền tác giả Eric Thai - Thai Ba Hoa**: `LICENSE.txt`, thuộc tính file exe (Company, Copyright), Help → About / Licence, trang About, dòng bản quyền đầu mỗi file mã nguồn.
- `THIRD-PARTY-NOTICES.txt`: giấy phép của 34 thư viện mã nguồn mở đi kèm (bắt buộc khi phân phối).

## 1.5.0 — 27/09/2026

### Thay đổi
- **Đổi tên MQA Notes → Lumen Notes** (ứng dụng không dành riêng cho MQA). File exe: `Lumen-Notes-x.y.z-portable.exe`. Cài đặt, bộ nhớ đệm và bản sao khôi phục của bản cũ được tự chuyển sang ở lần mở đầu tiên.

### Thêm
- Nút **↶ Undo**, **↷ Redo** và **🕘 Versions** trên thanh soạn thảo.

## 1.4.0 — 27/09/2026

### Thêm
- **Trang Cài đặt** (**Ctrl+,** hoặc nút ⚙): giao diện (sáng / tối / theo Windows, cỡ chữ, độ rộng dòng, font, màu nhấn), trình soạn thảo (chế độ mở, thời gian tự lưu, chính tả), vị trí ghi chú mới và ảnh dán, cập nhật liên kết khi đổi tên, hỏi trước khi xoá, **thư mục bỏ qua**, ghi chú hằng ngày (thư mục, tên, mẫu), đồ thị, khôi phục phiên bản.

## 1.3.0 — 27/09/2026

### Thêm
- **Sửa ghi chú** như Obsidian (trình soạn thảo CodeMirror 6): **Ctrl+E** đọc ⇄ sửa, **tự lưu**, gợi ý `[[` và `#`, Ctrl+B / I / K, Ctrl+Enter cho checkbox, dán ảnh thành file đính kèm.
- Tạo ghi chú (**Ctrl+N**), bấm link chưa có để tạo, ghi chú hằng ngày, thư mục mới.
- **Đổi tên / di chuyển tự sửa mọi liên kết** trỏ tới ghi chú; xoá chỉ chuyển vào Thùng rác.
- Bấm checkbox ở chế độ đọc để đánh dấu việc; menu chuột phải; **Command palette (Ctrl+P)**.
- **Không ghi đè** khi file bị sửa ở nơi khác (OneDrive, Obsidian): hỏi giữ bản nào.
- **Hoàn tác riêng cho từng ghi chú**; **khôi phục phiên bản cũ** (bản sao ≤ 5 phút/lần, giữ 14 ngày).
- Lưu nội dung đang sửa trước khi đóng cửa sổ.

### Thay đổi
- In / lưu PDF chuyển vào menu File (Ctrl+P giờ là Command palette).

## 1.2.0 — 27/09/2026

### Thêm
- **Đồ thị kiểu "Bản đồ"** (mặc định): bố cục tính một lần rồi lưu lại, vẽ theo mức chi tiết như bản đồ số — **chạy mượt cả trên máy không có card đồ hoạ** (máy yếu giả lập: 90–164 khung hình/giây, bản cũ 0,5).
- **Tìm không dấu** ("tau bay" ra "tàu bay"), tìm theo đoạn mã tài liệu ("29-11", "801-a").

### Thay đổi
- Chỉ mục tìm kiếm nén lưu trên đĩa: bộ nhớ cho tìm kiếm giảm từ ~500 MB xuống 50 MB; mở lại app không phải đọc lại toàn bộ ghi chú. Tìm theo từ và đầu từ (không còn tìm chuỗi nằm giữa từ).

## 1.1.0 — 26/09/2026

### Thêm
- **Chịu được thư mục ~200.000 ghi chú** (thử trên thư viện 190.522 ghi chú, 2,49 triệu liên kết): đọc và lập chỉ mục trong luồng riêng, bộ nhớ đệm trên đĩa — mở lại ~1–2 giây thay vì đọc lại từ đầu.
- **Đồ thị (graph view)**: toàn bộ ghi chú hoặc quanh ghi chú đang mở, màu theo thư mục, tô sáng theo tên.
- Cập nhật tăng dần khi file thay đổi trên đĩa; phát hiện cả thay đổi xảy ra lúc app đang tắt.

### Sửa lỗi
- Đồ thị lag trên thư viện lớn (19 → 120 khung hình/giây): bỏ đọc ngược dữ liệu từ card đồ hoạ khi vẽ nhãn, mặc định ẩn liên kết của các ghi chú "trung tâm" có hơn 1.000 liên kết (tuỳ chọn **Hub links**).

### Thay đổi
- Giới hạn số file tăng từ 50.000 lên 1.000.000.

## 1.0.0 — trước 26/09/2026

- Bản gốc *MQA Notes*: trình **đọc** thư mục Markdown kiểu Obsidian (liên kết `[[...]]`, backlinks, tag, callout, nhúng ghi chú và ảnh, sơ đồ mermaid, tìm kiếm, mở nhanh). Chỉ đọc, giới hạn 50.000 file.
