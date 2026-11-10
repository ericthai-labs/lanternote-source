# HANDOVER — Lanternote (trước là Lumen Notes, trước nữa là MQA Notes)

© 2026 Eric Thai - Thai Ba Hoa — xem LICENSE.txt.

Cập nhật: 2026-11-10 (máy nhà THAIBAHOA-HOME) — 1.25.1: lưu note nhanh trên vault lớn (delta); 1.25.0 đã public (Release + CI tag đạt)

## 1.25.1 — lưu note không còn làm đứng app trên vault lớn (10/11/2026)
- Vì sao: điểm nghẽn ghi ở mục 1.25.0. Đo gốc trên Vault-CongViec thật (241.868 file, 3,16 triệu link), ghi lại một note với cùng nội dung (`scripts/bench-update.js`, script đo cửa sổ ở scratchpad phiên 10/11): indexer bận **3,2 s**/lần lưu, gửi **40,4 MB**, `applyChange` chặn cửa sổ **0,7–0,9 s**.
- **indexer.js `patchSnapshot(touched, olds)`**: khi tập file không đổi (`S.snapVer === S.setVer`; `resolveAll()` tăng `S.setVer`), snapshot mới = snapshot cũ dùng chung mọi bảng không bị đụng: `mtimes` chép + vá; `edges` chỉ thay hàng của note đổi link (`Core.edgeOffsets` + `Core.spliceEdges`, danh sách cạnh vốn xếp theo note nguồn tăng dần); bảng tag dựng lại chỉ khi tag của note đổi (`tagTables()`); bảng trạng thái chỉ khi byte/revision của note đổi hoặc sang ngày mới. `S.delta = { idx, mtimes, outs (null = link không đổi), links, tags|null, status|null }`.
  - `update(changed, { delta })`: app (watcher trong main.js) xin `delta: true` → trả `{ delta, changed }`; ai không xin (MCP server, verify/reconcile nội bộ, mở file từ Explorer) vẫn nhận `{ snapshot, changed }` — snapshot đó cũng được vá nhanh. Thêm/xoá/đổi tên file ⇒ `setChanged` ⇒ dựng đủ như cũ. Lệnh mới `snap` (trả S.snap, cho test).
  - `dvAdjacency` nhớ theo `S.snap.edges` (không theo S.snap) ⇒ sửa không đổi link thì truy vấn/bảng `.base` không phải dựng lại 3,1 triệu cạnh.
- **Cửa sổ `applyDelta(d)`** (app.js): vá `V.mtimes`; nếu có `outs` → `setEdges(Core.spliceEdges(V.edges, V.outOff, rep))` + `Graph.invalidate()`; `setTags` + `renderTags()` khi có `tags`; `setStatusTables` + `renderTree()` khi có `status`. KHÔNG dựng lại `V.idx`, `V.notes`, `byBase`, cây file. `buildIndex` tách thành `setEdges/setTags/setStatusTables`.
- **Ghi cache**: trước đây 10 s sau mỗi lần sửa ghi lại cả cache (265 MB) + 30 s ghi chỉ mục tìm (107 MB) — đo **2,7 s** indexer không trả lời gì. Nay `IDLE_SAVE` = 5 phút yên lặng (và khi thoát qua `flush`); lô ≥ `BIG_BATCH` 200 note vẫn ghi sau 10 s. Cache thiếu vài lần sửa ⇒ lần mở sau `verify()` đọc lại đúng các note đó.
- Kết quả đo lại cùng vault: indexer **5–10 ms**/lần lưu (median 5 và 9 ở hai lượt), gửi **20 byte**; `applyChange` **0–4 ms**; từ lúc ghi file tới lúc cửa sổ cập nhật **0,72–0,75 s** (0,7 s là thời gian chờ yên lặng của watcher) khi note đang mở không có truy vấn nặng.
  - Bẫy khi đo: note đang mở mà chứa truy vấn quét cả vault thì mỗi lần nó vẽ lại, truy vấn chạy lại và chiếm indexer — Dataview `WHERE contains(this.file.outlinks, file.link)` 2,7 s, chiều ngược lại 3,6 s; bảng `.base` tương đương 0,3–0,8 s. Lần đo đầu ra 8–17 s vì thế (bản 1.25.0 cũng vậy), KHÔNG phải do OneDrive (watcher chỉ báo 3 sự kiện/lần lưu, đã kiểm).
  - Cửa sổ test mở ở màn hình khác, không lấy focus: `LANTERNOTE_WINDOW="-1900,40"` (main.js `createWindow`, drive.js bỏ `bringToFront`) — Eric yêu cầu khi đang dùng máy.
- Kết quả 1.25.1: nguồn — MCP 41, cache 8, search 28, bases 65, doc-status 33, update-delta 32, UI 26 kịch bản / 330 bước, 0 trượt. Exe `dist-1.25.1` — UI 330 bước (hover-preview trượt 1 bước 1 lần khi chạy cả bộ lúc máy đang chơi game, chạy riêng 3/3 đạt), MCP 41/41, 0 chữ cấm. KHÔNG chạy đường nâng cấp bằng exe 1.25.0 (bản đó mở cửa sổ ở màn hình chính, Eric đang dùng); định dạng cache/hồ sơ không đổi, mở lại từ cache có trong update-delta.js.
- Test mới: `tests/update-delta.js` 32 (không cửa sổ; sau MỖI lần sửa so snapshot vá + bản sao phía cửa sổ chỉ cập nhật bằng delta với snapshot dựng từ đầu bằng indexer thứ hai; CI + setup-new-pc), `tests/delta-ui.js` 11.
- Còn thấy khi đo (CHƯA SỬA): (1) mở mà danh sách file khác cache ⇒ `stat` 240k file trước khi trả snapshot: 11 s khi đĩa ấm, **200–290 s** khi đĩa/OneDrive lạnh (app dùng `instant` nên vẫn hiện ngay, nhưng MCP server và `bench` thì chờ); (2) `flush` lúc thoát bị giới hạn 4 s trong main.js — máy chậm hơn có thể chưa ghi xong; (3) dựng snapshot đủ (thêm/xoá file) vẫn 4–12 s trên vault này; (4) `web-pictures.js` chập chờn; (5) **truy vấn Dataview không có FROM quét 240k note mất 2,7–3,7 s** (`fileObj()` dựng lại cho từng dòng, `this.file.*` tính lại mỗi dòng) — ứng viên tối ưu kế tiếp.

## 1.25.0 — trạng thái hiệu lực tài liệu + trích dẫn (09/11/2026)
- Vì sao: mục #1 và #3 trong lộ trình nghiên cứu 20/10 (`E:\Lanternote\Nghien-cuu\…2026-10-20.md`); Eric giao "phát triển, tối ưu như nhà nghiên cứu".
- **Trạng thái**: `Core.docStatus(fields, today)` (src/core.js, dùng chung worker + cửa sổ + test) → `{state 0..3, due, dueDate, rev, by, raw}`; khoá `status/state/doc_status/trangthai/trang_thai`, `superseded_by/replaced_by/thay_the_boi`, `review_due/next_review/review_by/expires/expiry/valid_until/han_xem_lai/ngay_het_han`, `revision/rev/version/phien_ban`; giá trị so sau khi bỏ dấu tiếng Việt. `trang_thai: dang-lam/xong` (tiến độ dự án) cố ý KHÔNG gắn nhãn.
  - indexer `addStatus(snap)`: `status` Uint8Array (bit 0–1 state, bit 2 quá hạn), `revIdx/revStr`, `statusDay`; snapshot cũ trong cache (không có status) hoặc khác ngày → tính lại khi mở. `search()` xếp superseded cuối + `st` trên từng hit; MCP `search` trả `status/review_overdue/revision`.
  - Cửa sổ: `statusChips/chipsFor/isOld` (app.js), nhãn ở crumbs + kết quả tìm + Quick open, băng `.ds-banner` (đọc từ chính text của note đang mở nên luôn mới), cây file `.st-old`. Cài đặt `docStatus`.
- **Trích dẫn**: `copyCitation()` (app.js), Ctrl+Shift+C (menu File + palette). Đọc: `getSelection()` + `headingBefore()`; sửa: `cm.selection()` mới trong editor/entry.js (bỏ qua `##` trong khối code). Revision ngắn (`3`, `B`) → "Rev 3", dài (`Iss02Rev03`) giữ nguyên.
- Test mới: `tests/doc-status.js` 33 (không cửa sổ; CI + setup-new-pc), `tests/doc-status-ui.js` 9, `tests/citation.js` 7.
- **Đo trên Vault-CongViec thật 09/11** (241.865 file, 240.280 note, 3,16 triệu link; chỉ đọc):
  - Mở có cache 1,9–2,2 s; tìm kiếm 50–154 ms; chỉ mục tìm dựng nền 40 s; RAM đỉnh 3,8–4,1 GB, ổn định 2,2–2,3 GB; cache 265 + 107 MB.
  - Mở KHÔNG cache: 158 s lần đầu (đĩa/OneDrive lạnh) nhưng **25 s** khi đĩa ấm — đọc thô 7,6 s + phân tích 1 luồng 7,9 s ⇒ mã gần mức sàn; 158 s là do OneDrive/ổ đĩa, không phải mã.
  - **Điểm nghẽn thật (CHƯA SỬA)**: mỗi lần một note đổi mtime (tự lưu khi gõ) `update()` gọi `snapshot()` toàn bộ: giải lại 3,1 triệu link (~4,3 s trên vault thật) + gửi ~40 MB snapshot + cửa sổ `buildIndex` lại. Vault giả 139k (459k link) chỉ 0,22 s/lần nên không lộ. Hướng sửa: nhớ mảng đích đã giải theo từng note, chỉ giải lại note vừa đổi khi tập file không đổi; về sau gửi delta thay vì cả snapshot. Vault tổng hợp cùng quy mô để đo: `E:\lanternote-big-vault` (240k note, 13 link/note).
- Sửa test: `tests/make-dv-vault.js`, `tests/make-cc-vault.js` tạo ngày bằng `toISOString()` (UTC) ⇒ chạy từ 0h–7h giờ VN thì lệch 1 ngày, `dataview.js` trượt bước "date(today) + dur(7 days)" (bản 1.23.0 cũng trượt — lỗi test, không phải app; CI chạy UTC nên chưa lộ). Nay dùng ngày địa phương. `web-pictures.js` thỉnh thoảng trượt 2 bước khi chạy cả bộ (chạy riêng 3/3 đạt) — chập chờn, chưa tìm gốc.
- Kết quả 1.25.0: nguồn — MCP, cache, search, bases 65, doc-status 33, UI 24 kịch bản; exe `dist-1.25.0` — UI 319/319 (sau khi sửa test ngày), MCP 41/41, `app.asar` 0 chữ cấm.
- Chưa làm: #2 so sánh hai revision (diff).

## 1.24.0 — bảng xem `.base` + vùng chọn khi soạn thảo (09/11/2026)
- Vì sao: Eric muốn áp dụng cách tổ chức vault kiểu "thuộc tính + bảng xem lưu thành file" (khảo sát vault mẫu công khai của kepano, báo cáo RS-2026-11-09 trong `Vault-CongViec/02-Bao-Cao/`). Vault-CongViec (~240k file) chỉ mở được bằng Lanternote, nên tính năng phải có trong Lanternote. Đây cũng là mục 11 trong lộ trình nghiên cứu 20/10.
- **`src/bases.js`** (thuần, chạy trong worker + test): YAML lồng nhau (map/list khối, flow `[..]` `{..}`, nháy, comment, `|`/`>`) — trình đọc frontmatter cũ trong core.js chỉ phẳng nên KHÔNG dùng được; bộ phân tích biểu thức Pratt (`|| && == != < > <= >= + - * / %`, `!`, `-`, `.x`, `[i]`, gọi hàm, `[..]`, `/re/`); giá trị có thẻ `{t:'date'|'dur'|'link'|'file'|'ctx'}`; `run(def, view, env, thisPath)` → cột, hàng, nhóm, tổng. Tài liệu cú pháp đã tra trên trang trợ giúp chính thức (09/11): bảng hàm, `this` (nhúng = note chứa; mở riêng = chính file `.base`), `not` = không câu nào đúng (suy luận từ nhãn UI, trang không nói rõ), `sort` có cả khoá cũ `column:`.
  - Quyết định: frontmatter `"2026-11-09"` → ngày, `"[[X]]"` → link, số → số (Lanternote không đọc file khai kiểu thuộc tính). `file.name` có đuôi (theo tài liệu), cột `file.name` hiện thành link tên không đuôi. `file.tags` không có `#`. `file.links` = link thân bài (đã resolve) + link `[[..]]` trong frontmatter. Ô trống luôn cuối khi sort. Lỗi trong công thức/bộ lọc theo từng dòng → dòng coi như null/false, báo 1 cảnh báo trên bảng; lỗi YAML/cú pháp → báo lỗi thay bảng.
  - Hiệu năng: `contains/containsAny` dùng Set khoá (WeakMap theo mảng, mảng link của file cache theo truy vấn). `file.hasLink(x)` / `link.linksTo(x)` tra **Set backlink của đích** (đọc 1 lần mỗi truy vấn) rồi mới quét frontmatter có `[[` — bản đầu dựng `file.links` cho từng file: 3,3 s trên vault thật, nay 0,3 s. View "liên quan" trên 20.003 note: ~0,14 s.
  - Đo trên Vault-CongViec thật (241.865 file, chỉ đọc, hồ sơ test + cache chép từ AppData): `Lien-quan.base` 0,5 s, `Backlinks.base` 0,3 s; Backlinks.base của `Quy-uoc-Frontmatter` = 9 dòng, khớp đúng 9 backlink của app.
- **indexer.js** `baseQuery({src,file,view,origin})` + lệnh `base`; `main.js` IPC `index:base`; `preload.js` `baseQuery`. **`scripts/make-mcpb.js` FILES thêm `src/bases.js`** (thiếu là gói MCP hỏng vì indexer `require` nó).
- **Giao diện**: `app.js` `BASE_EXT`, `isBase`, `V.bases`, cây file (▦), quick switcher, `openBase()` (trang riêng, Ctrl+E sửa YAML trong editor), `renderWiki` nhúng `![[x.base]]`/`![[x.base#View]]` → `div.base-embed`; `applyChange` khi chỉ file `.base` đổi (không có snapshot) → `DvView.refresh()`. `dvview.js` `runBase/baseTable`: tab view, nhóm, dòng tổng (tfoot), cảnh báo, khối ```` ```base ````. `edit.js` đổi tên tiêu đề giữ đuôi file không phải .md (trước đây luôn thêm `.md`).
- Chưa làm: kiểu view `list/cards/kanban/map` (hiện thành bảng), `summaries` tuỳ biến tên trùng (`Range` số/ngày lấy theo kiểu dữ liệu), `file.embeds` (trả rỗng), `image()/icon()/html()` (hiện chữ/link), sửa ô trong bảng, MCP chưa có công cụ riêng cho `.base`.
- **Sửa vùng chọn khi soạn thảo** (Eric báo: "lúc chọn khối thì không hiển thị khối đã chọn"): màu chọn là `--accent-bg` (#fbecd2 trên nền #fcfbf8, gần như trùng) và nền `.cm-activeLine` nằm TRÊN lớp vùng chọn của CodeMirror ⇒ dòng có con trỏ che mất phần chọn. Sửa `editor/entry.js`: màu chọn `color-mix(var(--accent) 38%)` (22% khi mất focus); thay `highlightActiveLine()` bằng plugin `activeLine` chỉ tô khi KHÔNG có vùng chọn. Dựng lại `src/vendor/editor.js` bằng `node scripts/vendor.js`.
- Test mới: `tests/bases.js` 65 (không cần cửa sổ; đã vào CI + setup-new-pc), `tests/bases-ui.js` 17, `tests/selection.js` 7 (sáng + tối, đo độ lệch màu ≥ 60; màu cũ ra 54).
- Media (ảnh hướng dẫn, quảng cáo, TikTok): **Eric dặn 09/11 không làm nữa trừ khi yêu cầu** — bỏ qua bước 5/5b bên dưới.

## 1.23.0 — tìm và đọc (20/10/2026)
- Vì sao: Eric yêu cầu "nghiên cứu, phát triển, học từ phần mềm tương tự". Nghiên cứu + lộ trình: `Lanternote/Nghien-cuu/Phần mềm tương tự — học gì cho Lanternote (2026-10-20).md` (vault).
- **Cú pháp tìm** (`search-query.js` mới, thuần, không đọc file): `"cụm từ"`, `-từ`, `-"cụm"`, `a OR b`, `*mảnh` (≥3 ký tự, quét **từ điển** — `Index.pathsWithin`), `path:`, `title:`/`file:`, `tag:`; field lạ (`ATA:29`) tìm như chữ. `indexer.js search()`: ứng viên từ chỉ mục → lọc mọi điều kiện không cần chữ (`passes(p)` khi chưa có text) → đọc file kiểm cụm từ, tối đa `VERIFY_MAX` 20.000 note hoặc `VERIFY_MS` 3 s, trả `more/checked`. Kết quả trả thêm `marks` (để tô sáng), `ms`, `capped`. Sắp xếp `Intl.Collator` numeric. MCP `search` dùng cùng cú pháp (mô tả đã sửa).
  - Bài học: bản đầu đọc 20.000 file **trước** khi lọc `path:` → 27 s; lọc trước thì 0,5 s.
- **Xem trước khi rê chuột** `src/hover.js` (sau app.js): `a.internal` và `.cm-lp-link` (editor: giữ Ctrl). Card bỏ id, checkbox chỉ đọc. Setting `hoverPreview`.
- **Unlinked mentions**: `Core.findMentions()` (src/core.js, dùng chung); indexer `mentions({names, exclude})`; IPC `index:mentions`; UI `renderMentions()/linkMention()` trong app.js — chỉ tra khi mở mục; Link kiểm lại dòng/cột/chữ rồi `saveNote(…, mtime)`.
- **Bookmarks** `src/bookmarks.js` (trước app.js): settings key `bookmarks:<V.root>`; nút trong crumbs (`data-bm`), menu file, palette; `Bookmarks.renamed` gọi từ `Ed.rename`. Tab Files: cây thư mục cuộn riêng (`#pane-files.on` flex).
- **Footnote**: extension marked `footnoteDef` / `footnoteRef` + `fnStack` trong `renderMarkdown`.
- **Gập mục**: `editor/entry.js` `foldExt` (compartment, setting `folding`); lề trái tính để chữ **không dịch** (đo: 378 px cả khi bật/tắt). `npm run vendor` (hoặc `node scripts/vendor.js`) để dựng lại `src/vendor/editor.js`.
- Test mới: `tests/search.js` (28, không cần cửa sổ, đã vào CI + setup-new-pc), `hover-preview` 12, `mentions` 10, `bookmarks` 12, `footnotes` 12, `folding` 9. Exe `E:\MQA-Notes-source\dist-1.23.0`: UI 279/279, MCP 41/41, cache 8/8, search 28/28; nâng cấp từ hồ sơ 1.22.0 đạt.
- Media: shots mới g03b, g04d–g04g, `ad-raw-find-wide` → quảng cáo `ad-12-find`; bảng so sánh thêm dòng tìm kiếm; vault giả thêm 5 note (Rain garden, Field guide…).
- **ĐÃ LÊN PUBLIC 20/10** (Eric yêu cầu): public `e43fd22` + tag `v1.23.0` ⇒ CI test 3 OS + build + Release (5 file: portable exe, win zip, mac arm64 zip, AppImage, mcpb) + kho MCP 1.23.0 active. Sau đó `server.json` (sha `ed0893f3…`) → public `b4e9b88`.
  - Lần đẩy đầu (`cc9a612`) CI macOS hỏng `folding.js`: trên Mac phím gập là **Cmd+Alt+[** (Ctrl+Shift+[ chỉ Windows/Linux) → sửa test theo `process.platform`, xoá tag public (chưa có Release), gắn lại.
  - `public-guard.txt` chặn chữ `mqa` cả trong ví dụ (`#sop/mqa`) — dùng tên trung tính khi viết ví dụ.
- **Chưa làm**: TikTok; đo trên thư viện ATA thật ở laptop (vault giả chỉ 5.588 từ khác nhau).

## 1.22.0 — mở tài liệu ngoài vault qua link `file:///` (06/10/2026)
- **ĐÃ LÊN PUBLIC 06/10** (Eric yêu cầu): `publish-public.js` → public `c3318bb`, tag `v1.22.0` gắn tay lên commit public ⇒ CI test+build 3 OS đạt, Release v1.22.0 có 5 file (portable exe, win zip, mac arm64 zip, AppImage, mcpb). 1.21.0 không phát hành riêng (gộp vào 1.22.0). Lượt CI `main` cùng commit lỗi 1 lần `kanban.js` macOS (dispatchEvent undefined) → chạy lại đạt: chập chờn. Chưa làm ảnh hướng dẫn/quảng cáo/TikTok cho 1.21–1.22. Exe local `dist-1.22.0` chưa có đoạn hướng dẫn F1 mới (Eric đang mở app lúc build).
- Vì sao: note CML link TDS/SDS (PDF chép ở `F:\revmd-hinh\CML\PDF`); trước đây bấm link `file:` không làm gì.
- Làm: `main.js` `shell:external` mở `file:` bằng `shell.openPath` CHỈ cho pdf/ảnh/txt/csv đang tồn tại và khi
  `localImages !== false`; `src/app.js` link `file:` dựng thành `a[data-file-href]` (DOMPurify bỏ href `file:`).
- Test: web-pictures.js 14/14 (file .bat bị từ chối, PDF không tồn tại bị từ chối; không mở PDF thật trong test).

## 1.21.0 — ảnh ngoài vault qua `file:///` (06/10/2026)
- Vì sao: hình SRM (63k SVG, 3,9 GB) để ở `F:\revmd-hinh` ngoài OneDrive; note nhúng `![…](file:///F:/revmd-hinh/…)`.
  Trước đây Lanternote chỉ hiện ảnh trong vault → "[image not found]".
- Làm: `main.js` `outsidePicture()` phục vụ `vault://ext/<đường dẫn>` CHỈ cho đuôi ảnh và khi `prefs().localImages !== false`;
  `src/app.js` `extUrl()` / `outsidePicture()` (reading view `data-ext-src`, live preview `pictureUrl`); Settings → Files & links
  → "Show pictures from outside the folder" (mặc định bật). File không phải ảnh ngoài vault vẫn không đọc được.
- Test: `tests/web-pictures.js` thêm 5 bước (11/11 đạt) — ảnh ngoài vault hiện, file .txt không hiện, live preview, tắt công tắc thì không tải.

## Đổi tên thành Lanternote (1.17.0, 28/09/2026)
- Lý do: "Lumen Notes" trùng app ghi chú Markdown mã nguồn mở `github.com/lumen-notes/lumen` (+ 2 app "Lumen Notes"
  trên store). Eric chọn **Lanternote** (web: không app trùng; GitHub: 0 repo trùng tên).
- Đã đổi: tên app, exe `Lanternote-x.y.z-portable.exe`, appId `com.lanternote.app`, thư mục AppData `%APPDATA%\Lanternote`
  (lần đầu mở tự chép settings/index-cache/layout-cache/recovery/mcp.log từ `%APPDATA%\Lumen Notes`), MCP `mcp/lanternote-mcp.js`,
  biến môi trường `LANTERNOTE_*`, khối ```` ```lantern ```` (khối ```` ```lumen ```` cũ vẫn chạy), repo `ericthai-labs/lanternote`.
- Thư mục cũng đã đổi (28/09): vault `…\build app cho cong ty\Lanternote\source`, ghi chú `Lanternote — VÀO ĐÂY.md`,
  clone laptop công ty `C:\dev\Lanternote`. **Máy nhà phải chạy 1 lần:** `git -C E:\MQA-Notes-source remote set-url vault "<vault>\03-Du-An\build app cho cong ty\Lanternote\source"`
  (tuỳ chọn: đổi tên thư mục `E:\MQA-Notes-source` → `E:\Lanternote-source`). `%APPDATA%\Lumen Notes` cũ xoá được sau khi mở 1.17 một lần.

## Mã nguồn nằm ở đâu (từ 21/10/2026)
Lanternote là **dự án cá nhân của Eric** (tự làm ngoài giờ, khởi đầu ở máy nhà). Từ 21/10/2026 không còn gì của Lanternote trong OneDrive công ty.
- **Bản chính:** repo GitHub **riêng tư** `ericthai-labs/lanternote-source` (đủ lịch sử + 29 tag; Actions **tắt** để khỏi phát hành trùng).
- **Repo public** `ericthai-labs/lanternote` không đổi: `publish-public.js` đẩy bản đã lọc từ bản làm việc; CI của repo public làm Release + kho MCP.
- **Máy nhà:** `E:\Lanternote\` — `source\` (bản làm việc, remote `origin` = GitHub riêng tư, có `node_modules`, `dist-x.y.z\`),
  `Huong-dan-co-hinh\`, `Quang-cao\` (gồm `Video\`), `Nghien-cuu\`, `Quang-ba\`, `Lanternote — VÀO ĐÂY.md`. Media làm tạm ở `E:\lanternote-media`.
- **Laptop / máy khác:** `scripts/setup-new-pc.ps1` (clone hoặc pull từ GitHub; bản clone cũ trỏ vào vault được tự đổi sang GitHub).
  Làm tay: `git -C C:\dev\Lanternote remote set-url origin https://github.com/ericthai-labs/lanternote-source.git` → `git pull`.
- Quy trình: sửa + commit → `git push origin master --tags` → máy kia `git pull`.
- Trước 21/10/2026 bản chính là repo git trong `Vault-CongViec\03-Du-An\build app cho cong ty\Lanternote\source` (đã bỏ).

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

- 1.3/1.4 (27/09): soạn thảo (CodeMirror 6) + trang Cài đặt. Kiểm thử tự động 18 + 7 bước đạt
  (`scripts/drive.js`, vault tạm): tự lưu, gợi ý [[, xung đột, đổi tên sửa link, checkbox, xoá,
  hoàn tác riêng từng note, khôi phục bản cũ, lưu khi đóng cửa sổ, các cài đặt.

- 1.5 (27/09): đổi tên MQA Notes → Lumen Notes (tự chuyển settings/cache từ thư mục AppData cũ);
  nút Undo/Redo/Versions trên thanh soạn thảo.
- 1.7 (27/09): Hướng dẫn sử dụng tiếng Việt trong app (`src/guide/huong-dan.md`, F1, Help → User guide); About bỏ đường dẫn, thêm mục Advanced.
- 1.6 (27/09): bản quyền tác giả: LICENSE.txt (độc quyền), THIRD-PARTY-NOTICES.txt (34 gói),
  thuộc tính exe (Company/Copyright), Help → About, trang About, dòng bản quyền đầu mỗi file.
  Lưu ý: `win.signAndEditExecutable` giờ = true để ghi thuộc tính exe; build trên Linux cần wine.

- 1.8 (27/09): trình xem ảnh (`src/viewer.js`): bấm ảnh trong ghi chú / ảnh trong cây thư mục, Quick open;
  zoom tại con trỏ, kéo, xoay, 100%/Fit, ← → lướt ảnh, kích thước + dung lượng, Show in folder, Open with.

- Nhật ký thay đổi: `CHANGELOG.md` (xem trong app: Help → What's new). **Quy ước:** mỗi lần tăng
  `version` phải thêm mục `## x.y.z` vào CHANGELOG (tiếng Anh, không ghi ngày); `npm run dist:*` tự chặn nếu thiếu (`scripts/check-changelog.js`).
  Git tag `v1.0.0` … `v1.8.0` đánh dấu từng bản.

- 1.9 (27/09): **Canvas** (`src/canvas.js`) — JSON Canvas 1.0 (chuẩn mở); 17/17 test.
  Bộ test đầy đủ trên exe 1.9.0: 76/76 bước.

- 1.10 (27/09): **Dataview** (`src/dataview.js` parser+evaluator, chạy trong indexer; `src/dvview.js` hiển thị)
  + **mẫu ghi chú** (Alt+E, tp.file.title / tp.date.now / {{date}}). Plugin: quyết định KHÔNG chạy plugin
  của ứng dụng ghi chú khác trực tiếp (lý do: API nội bộ, bảo mật máy công ty) — làm sẵn tính năng theo mức dùng thật
  (đo: Dataview 15 note, Templater 5, Excalidraw/Kanban 0). `node scripts/dv-run.js <vault>` chạy mọi
  truy vấn thật: Vault-CongViec 152 truy vấn, 0 lỗi; đối chiếu grep khớp.

## Còn dở — LÀM TIẾP TỪ ĐÂY (cập nhật 27/09/2026)
**1.20.0 (03/10/2026) — mở tức thì từ cache + làm app mở .md.**
- `indexer.js` `open(root, {instant, ensure})`: app (không phải MCP, không phải Ctrl+R) trả ngay snapshot đã lưu, KHÔNG walk trước;
  `reconcile()` walk ở nền → file thêm/xoá đi qua `update()` → sự kiện `changed`, rồi `verify()` như cũ. Cache lưu thêm `exclude`;
  đổi "thư mục bỏ qua" ⇒ mở đầy đủ. Mục cache thừa (lưu sớm 1.17.2) để ở `S.stray`, dùng lại khi reconcile.
- `main.js` `vaultFor()`/`openPending()`: bấm đúp .md ⇒ vault sâu nhất đã biết (đang mở / lastVault / recent) chứa file, bỏ qua file
  trong thư mục ẩn/bỏ qua. Trước đây mở `dirname(file)` làm vault mới ⇒ index lại từ đầu + ghi đè lastVault (nguyên nhân "lần nào cũng load lại").
  File lẻ: mở thư mục chứa nó, KHÔNG ghi lastVault/recent.
- Settings → Advanced → "Set as Markdown app": ghi HKCU (ProgID `Lanternote.md`, OpenWithProgids, Capabilities, RegisteredApplications)
  bằng `reg.exe`, mở `ms-settings:defaultapps?registeredAppUser=Lanternote`. Windows không cho tự đặt mặc định (UserChoice có hash) ⇒ Eric chọn 1 lần.
  `settings.mdApp` = đường dẫn exe; mở exe ở chỗ khác ⇒ tự đăng ký lại.
- Test: `tests/index-cache.js` 8/8, `tests/open-file.js` 6/6 (hook `test:open-file`, cần LANTERNOTE_TEST). Bộ UI trên exe 1.20.0: 216 bước đạt
  (image-viewer lỗi khởi động 1 lần, chạy lại đạt). Build `dist-1.20.0`. Public: Eric chạy `publish-public.js` (commit abfcb0a; lần đó push bị treo, chưa lên) → Claude push main + tag `v1.20.0` (03/10, Eric yêu cầu) ⇒ CI release.
  Lưu ý: tag `v1.20.0` của repo vault ở 8b249e1, còn HEAD là ca41b7a (commit HANDOVER) nên `publish-public.js` không tự gắn tag — gắn tay vào commit public.
**1.18.0 — live preview + nhiều tab + chia khung + phát hành tự động bằng CI.**
- Live preview: `editor/live-preview.js` (ViewPlugin CodeMirror, chỉ duyệt phần đang hiện trên màn hình). Ẩn ký hiệu ở mọi chỗ trừ phần tử có con trỏ
  (tiêu đề/quote/list/rule theo DÒNG; đậm/nghiêng/code/link/wiki/ảnh theo PHẦN TỬ). Widget: ô tick (bấm = sửa `[ ]`↔`[x]`), ảnh (`![[..]]`, `![](..)`),
  gạch ngang, dấu •. Bấm link mở; Ctrl = tab mới; Alt = khung kia. Bật/tắt: Compartment `lp` → `cm.setLivePreview()`, pref `livePreview`.
- Tab + khung phải: `src/panes.js` (NẠP TRƯỚC app.js, bọc IIFE có `g` riêng — nạp sau thì `Prefs.load()` có thể gọi `Split` khi chưa có ⇒ lỗi
  lúc có lúc không, đã gặp). `hist`/`hIdx` của app.js giờ là `let` = lịch sử của tab đang mở. Lưu `tabs:<vault>`, `split:<vault>`, `splitWidth`.
  Khung phải có editor riêng (lưu + chống ghi đè như khung chính); cùng note ở 2 khung: sửa bên này, bên kia nạp lại qua `applyChange → Split.refresh`.
- CI: `ci.yml` job `release` (tag v*) sau test + build 3 OS: kiểm tag = package.json, notes từ `scripts/release-notes.js`, `make-mcpb.js dist`,
  `gh release create/upload`, rồi `mcp-publisher` (OIDC) — `mcp-registry.yml` giờ chỉ chạy tay. `publish-public.js --release` chỉ còn là dự phòng.
  ⚠️ Chưa chạy thật trên GitHub (chỉ kiểm YAML + chạy tại chỗ release-notes/make-mcpb) — lần đầu đẩy tag v1.18.0 phải xem tab Actions.
- Front matter: bộ phân tích Markdown hiểu `---…---` đầu note là gạch ngang + tiêu đề setext ⇒ live preview tự nhận khối này (`fmEnd`), hiện chữ nhỏ đơn cách.
- `make-media.js`: regex ảnh hướng dẫn nay nhận `g04b-…` (trước chỉ `g\d+-`, ảnh mới bị bỏ sót); thêm `--no-shots` (dùng lại ảnh đã chụp).
- Test mới: `tests/tabs-split.js` 19, `tests/live-preview.js` 13 (tổng UI 204). `drive.js` thêm `KEEP_PROFILE=1` để test nâng cấp giữ hồ sơ.

**1.17.2 — sửa lỗi "mỗi lần mở lại đọc lại dữ liệu"** (`indexer.js` saveCache): khi danh sách file đổi (OneDrive đồng bộ note mới/xoá)
app đi đường chậm, kiểm từng note; nếu tắt app giữa chừng, `flush` ghi cache CHỈ gồm các note đã kiểm ⇒ lần sau đọc lại gần hết, lại tắt sớm ⇒ vòng lặp.
Cache thật của Vault-CongViec lúc phát hiện: 49.644/203.243 note, không snapshot. Nay `S.prev` = cache cũ trong lúc mở, lưu sớm thì giữ các mục
chưa kiểm (lần sau vẫn đối chiếu mtime/size). Kiểm thử `node tests/index-cache.js` (3 bước, bản cũ FAIL: còn 0 note) — đã thêm vào CI + setup-new-pc.
Đo trên vault thật 203k note: mở khi cache đầy đủ 2,5 s; không có cache 7,6 phút.

**1.16.0 — Kanban** (`src/kanban.js`): note có `kanban-plugin: board` mở thành bảng; `## ` = cột, `- [ ]` = thẻ (dòng thụt lề thuộc thẻ),
`**Complete**` = cột xong. Giữ nguyên phần trước cột đầu và phần đuôi (`***` lưu trữ, `%% kanban:settings`); bảng không đổi ghi lại
y hệt từng byte (có test). Kéo thả HTML5, sửa/thêm/xoá thẻ & cột, hoàn tác, lọc, tự lưu có chống ghi đè. `KanbanView.raw` = các note đang xem
dạng chữ (nút Markdown / Ctrl+E; nút "Board view" trong note để quay lại). Kiểm thử `tests/kanban.js` 25/25.
Kanban xong ⇒ Bước 2 của plugin HOÀN TẤT.

**1.15.0 — Kết nối AI (MCP)**: `mcp/lanternote-mcp.js` (stdio JSON-RPC, không phụ thuộc gói ngoài) dùng chính `indexer.js` + bộ nhớ đệm
chỉ mục của app (`%APPDATA%\Lanternote\index-cache`), theo dõi file, 14 công cụ (9 đọc + 5 ghi; `verify_quote` từ 1.19.0). Ghi: kiểm tra đường dẫn, bỏ qua thư mục ẩn,
luôn lưu bản cũ vào `recovery/` như app (nút Versions) + dòng trong `mcp.log`. Quyền ghi / thư mục: Settings → AI connection
(`prefs.mcpWrite`, `prefs.mcpOnly`) hoặc `--read-only` / `--only`. Chạy từ bản exe bằng `ELECTRON_RUN_AS_NODE=1 "Lanternote.exe" <app.asar>\mcp\lanternote-mcp.js`
(bản portable không dùng được vì giải nén ra thư mục tạm mỗi lần). Kiểm thử: `node tests/mcp.js` 33/33 (Node, Electron-as-node, exe).

### 💻 Làm ở máy khác (laptop công ty…)
Một lệnh: `powershell -ExecutionPolicy Bypass -File setup-new-pc.ps1` (tải file từ repo riêng tư, hoặc chạy từ bản làm việc có sẵn)
(tuỳ chọn `-Target D:\Lanternote`, `-Repo <url>`, `-Proxy http://host:port`, `-InstallTools` cài Git/Node bằng winget, `-NoBuild`, `-NoTest`).
Clone từ GitHub riêng tư ra ổ máy (mặc định `C:\dev\Lanternote`), hoặc pull nếu đã có — bản clone cũ trỏ vào vault được tự đổi sang GitHub; `npm ci`, build `dist-<version>`, chạy test.
Chạy lại lần sau = `git pull` + cài lại thư viện + build. Sửa xong: `git push origin master --tags`.

### 🌐 Bản công khai: github.com/ericthai-labs/lanternote (từ 28/09/2026)
- Org `ericthai-labs` riêng (thành viên ẩn) để không lộ các repo public của tài khoản cá nhân. Giấy phép: **Apache-2.0 từ 1.18.1** (30/09/2026, Eric chọn “mở như OpenOnyx”):
  ai cũng dùng được, kể cả doanh nghiệp/thương mại; phải giữ LICENSE.txt + NOTICE. Bản ≤ 1.18.0 vẫn là PolyForm Noncommercial 1.0.0.
  Chữ giấy phép nằm ở: dòng đầu mọi file, package.json (license/copyright + extraResources NOTICE), main.js About, settings.js About,
  src/index.html, huong-dan.md cuối, README/CONTRIBUTING/docs/index.html, release-notes.js + publish-public.js, make-mcpb.js (kèm NOTICE).
  ⚠️ Clip TikTok dùng giọng ElevenLabs gói Free — gói Free chỉ cho phi thương mại; đổi giấy phép app không đổi điều đó, nhưng nếu dùng clip để bán/dịch vụ thì phải lên gói trả phí.
- Lịch sử công khai TÁCH RIÊNG: mỗi lần đưa lên = 1 commit, tác giả `Eric Thai <ericthai-labs@users.noreply.github.com>`.
- Đưa lên: `node scripts/publish-public.js` (`--dry-run` xem trước, `--release` tải exe `dist-x.y.z` lên GitHub Releases).
  Xuất bằng `git archive`: file `export-ignore` trong `.gitattributes` (HANDOVER, setup-new-pc, script này, danh sách chặn) không bao giờ ra ngoài.
  Mọi file + lời commit được soát theo `scripts/public-guard.txt`; trúng một mẫu là DỪNG, không đẩy gì.
- Claude: sau mỗi lần sửa code và push lên repo riêng tư → chạy `publish-public.js` (Eric yêu cầu 28/09: "tự đưa lên").
- Không viết tên công ty / đường dẫn vault vào file sẽ công khai; ghi chú nội bộ để ở HANDOVER.md.
- **README.md là trang giới thiệu công khai — TIẾNG ANH**, kiểu repo lớn (ảnh đầu trang, huy hiệu, lưới tính năng có hình, hiệu năng, tải về, build). Ảnh ở `docs/images/*.jpg` do `npm run media` tự làm lại (`scripts/readme-images.js`) — commit cùng bản mới. Mọi câu trong README phải khớp code (đã kiểm 28/09: không mạng, Node ≥ 22 vì drive.js dùng WebSocket).

### ✅ VIỆC BẮT BUỘC MỖI LẦN RA BẢN MỚI (theo thứ tự)
1. `CHANGELOG.md` mục `## x.y.z` (tiếng Anh, không ngày) + `package.json` version; hướng dẫn F1 `src/guide/huong-dan.md` (tiếng Việt).
2. Chạy mọi kịch bản trong `tests/` (bảng ở `tests/README.md`), cả **đường nâng cấp** (exe bản cũ rồi bản mới cùng hồ sơ).
3. `grep -rniE "obs[i]dian"` (trừ node_modules/dist) và trong `app.asar` phải ra 0 — không nêu tên sản phẩm khác.
4. Build: `npm run dist:win -- -c.directories.output=dist-x.y.z`; thử lại bằng `APP_EXE=…`.
5. **Hướng dẫn có hình + quảng cáo (tiếng Anh)** — Eric yêu cầu tự làm, không cần nhắc: sửa `docs/guide/User-Guide.md`
   (Highlights, "Why Lanternote", mục tính năng mới), thêm ảnh vào `scripts/shots.js`, quảng cáo vào `scripts/render-ads.js`, rồi
   `APP_EXE=<exe mới> npm run media -- E:/lanternote-media --fresh --to E:/Lanternote` (máy nhà). Xem lại từng ảnh.
   Chỉ chụp trên vault giả; so sánh chỉ ghi nhóm chung; con số phải đo được.
6. Commit + tag `vx.y.z` + `git push origin master --tags` (GitHub riêng tư); cập nhật HANDOVER, DANG-LAM, om.
5b. **Clip TikTok dọc có giọng đọc tiếng Việt** (từ 1.18.0): `node scripts/make-tiktok.js E:/lanternote-media --to E:/Lanternote/Quang-cao/Video` (cần `pip install edge-tts` + ffmpeg + vault giả của make-media). Lời thoại/tiêu đề trong `SCENES` ở đầu script — cảnh mới thì thêm vào đó và vào `scripts/tiktok.js`. Xem bảng hình từng cảnh trước khi báo xong. Caption gợi ý: `Quang-cao/Video/caption-tiktok.txt`. **Giọng Eric chốt (28/09): ElevenLabs Jessica** — thêm `--engine elevenlabs --el-voice cgSgspJ2msm6clMCkdW9 --el-model eleven_v4 --name vi-jessica`; khoá ở `~/.elevenlabs-api-key` (ngoài OneDrive). Gói Free KHÔNG dùng được giọng Voice Library qua API (402) — chỉ giọng premade; Eleven v4 đọc tiếng Việt chuẩn (kiểm bằng Scribe: 0–13% lệch, chỉ do chính tả). Lanternote phi thương mại (Eric xác nhận).
7. `node scripts/publish-public.js` (Eric chạy — auto mode chặn Claude): đẩy code + tag lên repo public ⇒ CI tự làm Release 3 OS + đăng kho MCP.
7. `node scripts/make-mcpb.js` (gói Claude Desktop `lanternote-x.y.z.mcpb` + cập nhật `server.json` có SHA-256) → commit `server.json`.
8. `node scripts/publish-public.js --release` (code công khai + exe, zip, mcpb lên GitHub Releases). CI (`.github/workflows/ci.yml`): test BẮT BUỘC trên Windows/macOS/Linux (172 bước + MCP) rồi build cả 3; khi có tag, bản macOS (.zip) + Linux (.AppImage) tự gắn vào release. Eric không có Mac — CI macOS là nơi test Mac duy nhất. Linux dùng `watchTree` (mỗi thư mục một inotify watcher) vì fs.watch recursive của Node 20 trong Electron 33 không báo thay đổi (sửa 1.17.1). `mcp-registry.yml` tự đăng server.json lên kho MCP khi release published (OIDC).
9. Kho MCP chính thức: `mcp-publisher login github` (Eric, 1 lần) rồi `mcp-publisher publish` trong repo công khai — dùng `server.json`.
   Media (bước 5) giờ làm cả `docs/images/*.jpg` và `docs/images/demo.gif` (cần ffmpeg) — commit cùng bản.

**1.14.0 (mới nhất, `dist-1.14.0\win-unpacked\Lumen Notes.exe`)**: truy vấn **TASK** và **CALENDAR** (xong mục "Bước 2" của plugin trừ Kanban).
Việc được lập chỉ mục trong indexer (`Core.parseTasks` → `meta.tasks` = [dòng, trạng thái, chữ, thụt lề]; CACHE_VERSION 5 ⇒ lần mở
đầu sau nâng cấp đọc lại thư mục). Dòng việc: `indexer.js` taskRow/taskField (ngày của việc KHÔNG thừa hưởng từ ghi chú — trường
`[due:: …]` trong dòng việc cũng là trường của ghi chú, thừa hưởng sẽ gán nhầm hạn cho mọi việc); hiển thị + tick ghi file:
`src/dvview.js` (kiểm tra dòng còn đúng trạng thái trước khi ghi). Lịch: `dvview.js` calendar(). Command Center có thẻ việc + lịch;
cài đặt tốc độ quay thiên hà; thiên hà quay cả khi khám phá. Kiểm thử: tasks-calendar 19/19, command-center 42/42.
Vault thật 203k note: TASK / CALENDAR ≈ 95 ms.

**1.13.0 (mới nhất, `dist-1.13.0\win-unpacked\Lumen Notes.exe`)**: nhận diện riêng — Eric yêu cầu tránh vi phạm bản quyền/nhãn hiệu:
KHÔNG còn chữ tên ứng dụng ghi chú khác ở đâu cả (mã, tài liệu, test, cả trong app.asar — kiểm bằng grep, phải ra 0);
bảng màu riêng (dark: navy #0f1422 + hổ phách #f0b541; light: giấy ấm #fcfbf8 + hổ phách #c27a12), tab Files/Search/Tags dạng
segmented, callout dạng thẻ viền + thanh nhãn. Tính tương thích chỉ nói bằng chuẩn chung (Markdown, wiki link, JSON Canvas,
"ngôn ngữ truy vấn Dataview"). 105 bước kiểm thử đạt.
**Ảnh hướng dẫn / quảng cáo**: chỉ chụp trên vault GIẢ — `node scripts/make-demo-vault.js E:/lanternote-demo-vault` (~139k note bịa)
rồi `THEME=dark node scripts/drive.js E:/lanternote-demo-vault scripts/shots.js E:/lanternote-shots`. Kết quả nằm trong vault:
`Lanternote/Huong-dan-co-hinh/` (md + PDF + img) và `Lanternote/Quang-cao/` (5 ảnh 1920×1080, 3 ảnh 1080×1080).
Trang quảng cáo dựng bằng một script Electron ngoài repo (ghép ảnh + chữ). drive.js giờ chạy với cờ không-dừng-vẽ-khi-bị-che
(trước đó chụp ảnh bị treo khi cửa sổ bị che).

1.12.0: nền Command Center = **thiên hà các note thật** (mỗi sao 1 note, nhánh = thư mục, thư mục chiếm >60% tự tách xuống thư mục con, hub gần lõi, sửa trong 7 ngày = sao trắng) + chế độ **Galaxy** (cuộn/kéo/rê/bấm mở note, tên hiện khi phóng to, chú giải tô sáng nhánh) — Eric yêu cầu 27/09 ("thiên hà phải tượng trưng cho các node"). Kiểm thử 38/38 (nguồn, WEAK). Vault thật 203k note: khung hình ~1 ms, vẽ lại khi phóng 15 ms.
Bản mới nhất: **1.12.0**, exe ở `dist-1.12.0\win-unpacked\Lumen Notes.exe`. Trước đó 1.11.0 ở `dist-1.11.0\win-unpacked\Lumen Notes.exe` (portable: `dist-1.11.0\Lumen-Notes-1.11.0-portable.exe`).
1.11.0 thêm **Command Center** (`src/command.js`): trang tổng quan dựng từ một note thường (`Command Center.md`,
`# Left/# Center/# Right` = cột, `## …` = thẻ, khối ```` ```lantern ```` stats/recent/folders/tags); nền sao vẽ bằng Canvas 2D,
4 lựa chọn Automatic/Moving/Still/Plain. Eric chốt 27/09: **không** cần % tiến độ dự án, **không** tự mở khi khởi động,
nền để tuỳ chọn cho máy nào cũng chạy được. Automatic tự về ảnh tĩnh khi Windows tắt hiệu ứng động (máy nhà đang tắt).
Kiểm thử: `tests/command-center.js` 28/28 (nguồn, WEAK=1, exe, nâng cấp từ 1.10.1); thư viện ATA 202.828 note: vẽ trang 40 ms.

Việc tiếp theo, theo thứ tự Eric đã yêu cầu:
1. ~~Canvas~~ — xong ở 1.9.0. Chưa có: dán ảnh/kéo file vào canvas, căn chỉnh/lưới hút, xuất PNG,
   canvas trong đồ thị/backlinks.
2. ~~Plugin bước 1 (Dataview + mẫu)~~ — xong ở 1.10.0. Bước 2 khi cần: Calendar, Kanban (đọc định dạng
   file của plugin Kanban), TASK query. Command Center (1.11.0) sẽ có thêm thẻ khi có TASK (việc hôm nay,
   tiêu điểm tuần) và Calendar (lịch tháng) — dự kiến 1.12.0 / 1.13.0. Bước 3: cơ chế plugin riêng có hỏi quyền. Plugin AI để sau
   (cần xem chính sách an ninh thông tin công ty).
3. Live preview (ẩn cú pháp khi con trỏ không ở dòng đó), nhiều tab / chia khung, templates.
4. Đưa code về repo gốc `md-reader` + GitHub Actions (hiện: bản chính trong vault, chưa có remote GitHub).
   Lưu ý `win.signAndEditExecutable = true` → build trên Linux cần wine.
5. Chưa thử trên laptop công ty thật (32 GB RAM, card đồ hoạ chưa rõ → engine Map là mặc định an toàn).
6. Nhỏ: đổi tên chỉ sửa link của ghi chú (.md), chưa sửa link tới ảnh/tệp đính kèm; tìm kiếm không
   tìm được chuỗi nằm giữa từ; mở lần đầu thư viện ATA ~14 s + dựng chỉ mục tìm kiếm ~30 s ở nền.

Kiểm thử: `node scripts/drive.js "<vault>" <kịch-bản>` (APP_EXE=… để thử bản exe, WEAK=1 giả lập máy
yếu, FRESH_PROFILE=1 hồ sơ trắng). Bộ kịch bản: `tests/` (xem `tests/README.md`).

## Lưu ý
- cosmos.gl: phải `pause()` bố cục trước khi fit/zoom, nếu không camera trượt khỏi các nút đang di chuyển.
- Kiểm tra lại: `node scripts/bench-index.js "<vault>"` và `node scripts/drive.js "<vault>" <kịch-bản.js>`.
