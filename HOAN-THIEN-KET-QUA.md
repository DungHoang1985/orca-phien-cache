# Hoàn thiện plugin (16/12/2026): kết quả

Viết: 16/12/2026, khoảng 08:55. Người làm: Claude (Opus 5.5) trong Orca, worker của Thủy Còi. Nhánh `gd5-hoan-thien`, nối tiếp `gd4-dat-ten-lam-am`.
Phiên sau: kiểm lại trạng thái thật trước khi làm tiếp (`git status`, `orca plugin list --json`, `orca plugin test plugin`).

Kỹ năng nên gọi: `orca-plugin-authoring`, `orca-cli`, `orchestration` (Codex review).

## 1. Lỗi nạp bảng "Phiên & cache"

- **Triệu chứng** (nhật ký plugin, 16/12 08:17): `Failed to fetch dynamically imported module: src/panel.tsx` và `blocked script-src-elem node:`.
- **Nguyên nhân:** `panel.tsx` nhập `LOAI_DUOC_MO` từ `lam-am.ts`; tệp này có hàm gửi tin dùng `node:child_process`. Khung bảng chạy trong hộp cát, chặn mọi `node:`, nên cả bảng không nạp. `orca plugin test` và `check` chạy ngoài hộp cát nên không bắt được.
- **Sửa:** tách hàm gửi sang `src/gui-lam-am.ts` (chỉ worker dùng).
- **Chặn bằng máy:** phép kiểm `hoan-thien.test.ts` lần theo mọi tệp bảng kéo theo (bỏ `import type`) và trượt nếu gặp `node:` hay mô-đun gốc Node. Có phép tự kiểm (worker phải bị bắt) và 2 ca cố ý sai (nhập lại `node:` vào `lam-am.ts`; nhập nhiều dòng vào `model.ts`).
- **Trên Orca thật:** mã mới tự nạp lại (bản dev). Ảnh `plugin/.orca/shots/that-cong-tac.png` chụp lúc khoảng 08:50 bằng `orca plugin shot local.phien-cache` (không bật cửa sổ): bảng hiện đủ, `errors: []`. Nhật ký plugin không còn lỗi khung bảng sau 08:17.

## 2. Ba chỗ còn hở

### 2a. Agent dừng giữa việc

- **Thử trên Orca thật** (08:45–08:46, phiên Claude thử `50a1d4e1` trong workspace `thu-lam-am`): giao việc 3 bước, dặn làm bước 1 rồi dừng chờ lệnh. Agent chạy bước 1, dừng. Gửi tin làm ấm 5 lần (`cong-cu/thu-dung-giua.py`, kết quả `cong-cu/ket-qua-dung-giua.jsonl`): **5/5 trả đúng ".", không gọi công cụ, không làm tiếp bước 2**; dùng lại cache 99,9%.
- **Ca anh bấm dừng giữa lượt:** không tạo được bằng máy (CLI Orca không có lệnh dừng một lượt chat; `--now` là chèn tin, không phải dừng). Nên plugin **tự chặn**:
  - Claude: tin người dùng `[Request interrupted by user…]` (đo 16/12 trên 300 tệp thật: có 7 lần) → cờ `dungGiua`;
  - Codex: lượt có `task_started` mà chưa có `task_complete` (đo: 115/115 cặp trên tệp thật) → cờ `dungGiua`;
  - Antigravity: chưa thấy dấu dừng trong nhật ký, nên không báo.
  - Luật: `dungGiua` thì không gửi (không tự tắt; anh nhắn tiếp là hết cờ).
- Phép kiểm và ca cố ý sai: bộ đọc Claude, Codex (nhớ qua lần đọc tăng dần), luật, worker.

### 2b. Hộp xin quyền trên Orca thật (GĐ5a phép thử 4)

- **Tạo được** (08:46–08:48): thêm luật `ask` cho lệnh vô hại `echo phien-cache-thu-quyen` vào `.claude/settings.local.json` của workspace thử, nhờ phiên thử chạy lệnh đó.
- Orca báo trạng thái **`blocked`** suốt lúc hộp xin quyền mở (đo 6 lần trong 50 giây). Plugin đọc đúng `blocked` (`phien.ds`), bảng hiện "chờ duyệt", luật `keHoach` không gửi khi `blocked` (đã có phép kiểm và ca cố ý sai từ GĐ5a).
- **Gửi tay** tin làm ấm lúc đó: Orca trả `admitted_queued` (xếp hàng), hộp xin quyền vẫn mở, trạng thái vẫn `blocked`: tin không bị dùng làm câu trả lời.
- → **Phép thử 4: Đạt trên Orca thật.**
- Phiên thử `50a1d4e1` còn để nguyên hộp xin quyền (lệnh `echo` vô hại) với một tin làm ấm trong hàng đợi. Tab này anh hoặc Thủy Còi đóng tay được; CLI không có lệnh đóng tab chat.

### 2c. Tự nhận ra phiên điều phối

- Orca không cho biết vai điều phối (`agent list` không có trường nào; `orchestration task-list` đòi gắn Run).
- **Cách làm:** bộ đọc gắn cờ `dieuPhoi` khi chính agent gọi công cụ có lệnh `orca orchestration worker-start | dispatch | run-create`. Chỉ xét lời gọi công cụ, **không** xét tin người dùng (lời dặn của worker có chép mẫu lệnh `worker-start`). Đo 16/12 trên nhật ký thật:
  - Claude: lệnh nằm trong `tool_use` của tin `assistant`;
  - Codex: trong `custom_tool_call` / `function_call` (chưa có phiên Codex nào giao việc trên máy);
  - Antigravity: chỉ xét `tool_calls`; hai lần nhắc lệnh trên máy đều nằm trong chữ `thinking`, không tính.
- Đã thấy một lần thì giữ mãi. Luật: phiên điều phối thì **tự tắt** làm ấm và **không cho bật**.
- **Giới hạn:** lần đầu plugin chỉ đọc 200 bước cuối; lệnh giao việc cũ hơn thế thì không thấy cho tới khi phiên giao việc lại. Bảng vẫn ghi "không bật cho phiên điều phối".

## 3. Công tắc làm ấm trên bảng tổng (anh Dũng thêm 16/12)

- Mỗi dòng phiên Claude, Codex, Antigravity đang theo dõi có công tắc **Làm ấm** ngay trên dòng.
- **Khóa thì hiện lý do ngay cạnh**, lấy nguyên văn từ worker (`lyDoKhoa`, cùng một hàm với lệnh bật nên không lệch):
  - làm ấm đang khóa tổng;
  - loại agent chưa mở;
  - chưa đọc được số liệu;
  - phiên điều phối;
  - dự án chưa có dòng quy tắc `[phien-cache]` trong `CLAUDE.md` / `AGENTS.md` / `GEMINI.md`.
- Đang bật: hiện giờ gửi lần tới, hoặc "Sẽ không gửi: …". Đã tự tắt: hiện lý do. Đang bật thì luôn tắt được.
- Các điều kiện an toàn cũ giữ nguyên (dòng quy tắc, tối đa 4 tin mỗi lần bật, tự tắt).
> **Đã thay ngày 19/12/2026 (PR #10):** tin làm ấm tự mang lời dặn (`[phien-cache] Tin tự động của plugin giữ ấm cache, không phải lời anh Dũng; không phải duyệt hay trả lời câu hỏi nào, không làm tiếp việc đang dở. Chỉ trả lời "." rồi dừng, không gọi công cụ.`); bỏ việc dò dòng quy tắc trong CLAUDE.md/AGENTS.md/GEMINI.md, mở làm ấm cho cả 3 hãng.
- Sửa kèm: trang chi tiết trước chỉ tải ô làm ấm cho Claude; nay cho cả Codex, Antigravity.
- Ảnh bảng thật: `plugin/.orca/shots/that-cong-tac.png`. Bộ ảnh dữ liệu giả (`chup-bang.sh`) **không chụp được**: lệnh `shot --scenario` đòi cửa sổ Orca thu nhỏ, mà anh đang dùng Orca.

## 4. Mục "Chưa kiểm" cũ

| Mục | Kết quả 16/12 |
|---|---|
| `/clear` thật của Claude | Không kiểm được bằng máy: phải bấm trên giao diện (CLI không gửi lệnh `/clear` vào chat). |
| Codex: `cache_write` có nằm trong `input` không | Không kiểm được: đo lại 421 sự kiện `token_count` trên 300 tệp thật, `cache_write_input_tokens` vẫn luôn 0. |
| Antigravity: `CHECKPOINT` có phải một lần gọi model | Không kiểm được từ nhật ký: không có trường nào cho biết; cần tài liệu của Google. |
| Claude: tổng chưa đối chiếu `/cost` | Không kiểm được bằng máy: `/cost` chỉ chạy trên giao diện. |
| `isPaused` (vừa nén hội thoại, đổi model) | Đổi model: đã có luật (GĐ5). Nén hội thoại: chưa suy được. |
| Bảng giá theo model | Chưa làm: cần bảng giá có ngày lấy giá. |

## 5. Kiểm

- `orca plugin test plugin`: 95/95 đạt.
- `orca plugin check plugin`: 5 kịch bản dựng không lỗi. Một cảnh báo có từ trước: `theo-doi.ts` gọi `workspace.list` (bảng chỉ nhập kiểu từ tệp này).
- `bash cong-cu/thu-ca-sai.sh plugin`: xem mục 6.
- Kiểm kiểu strict (`cong-cu/kiem-kieu`): đạt.
- **Lỗi lặp lại đã chặn bằng máy:** ca cố ý sai cũ hỏng âm thầm khi mã đổi (3 ca báo "HỞ" mà thật ra là không tìm thấy đoạn cần đổi). `thu-ca-sai.sh` nay báo riêng "CA HỎNG" và trả mã lỗi.

## 6. Codex review (một vòng, gpt-6-luna, chỉ đọc), 16/12/2026 khoảng 09:15–09:40

| Lần | Kết luận | Phát hiện | Xử lý |
|---|---|---|---|
| 1 (commit `08c2720`) | CHƯA DUYỆT | VỪA: lần đầu chỉ đọc 200 bước cuối, phiên giao việc từ lâu không được nhận là điều phối, có thể bị làm ấm | `quet-dieu-phoi.ts`: quét cả tệp một lần, chỉ phân tích dòng có chữ `orchestration`; chưa quét xong thì không gửi, không cho bật (`chuaRoDieuPhoi`). Commit `6816eaa` |
| 2 (kiểm lại) | CHƯA DUYỆT | VỪA: tệp bị ghi lại cùng đường dẫn thì không quét lại | Bộ đọc báo ghi lại thì xóa dấu "đã quét". Commit `eed5351` |
| 3 (kiểm lại) | **DUYỆT** | không còn | |

Codex cũng xác nhận: 106/106 phép kiểm đạt ở lần 1; không thấy tiêu đề hay nội dung hội thoại trong `phien.may` và tệp sắp nguội.

Mỗi lần sửa đều có phép kiểm mới và ca cố ý sai (`thu-ca-sai.sh`).
