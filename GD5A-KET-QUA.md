# GĐ5a: thử nghiệm làm ấm, và đo hạn cache Codex/Antigravity

Viết: 15/12/2026 15:33; cập nhật 16:08 (phép thử 1, 4, 7). Người làm: Claude (Opus 5.5). Anh Dũng chọn 1A, 2A, 3A lúc khoảng 13:15.
Phiên sau: đọc trang này; các số là ảnh chụp ngày 15/12, phải đo lại trước khi dựa vào.

Kỹ năng nên gọi: `orca-plugin-authoring`, `orchestration`.

## Cách làm

- Mọi phép thử làm trong **workspace thử** `thu-lam-am` (worktree của kho, `C:\Users\Admin\orca\workspaces\orca-phien-cache\thu-lam-am`).
  - Workspace này có một `CLAUDE.md` **chỉ dùng cho thử nghiệm**, chứa dòng quy tắc về tin `[phien-cache]` theo kế hoạch mục 10. Không đụng `CLAUDE.md` của dự án thật nào.
- **Phiên thử:**
  - Claude A `938ba79e`, B `45380b5f`, C `7588f294`;
  - Codex `ef8fd3be`, Antigravity `0cbe8c65`.
- **Công cụ:**
  - `cong-cu/gd5a.py`: phép thử 2, 5, 6;
  - `cong-cu/thu-han-cache.py`: hạn cache Codex/Antigravity.
- **Kết quả thô** (chỉ số và đúng/sai, không có nội dung hội thoại): `cong-cu/ket-qua-gd5a.jsonl`, `cong-cu/ket-qua-gd5a-lan2.jsonl`, `cong-cu/ket-qua-han-cache.jsonl`.
- **Tin làm ấm** dùng đúng câu cố định ở kế hoạch mục 10:
  `[phien-cache] Tin tự động, không phải anh Dũng, không yêu cầu gì. Chỉ trả lời "."`
- **Lưu ý đo:** lượt thứ 2 của **mọi** phiên mới đều trượt phần cache riêng của phiên, kể cả cách lượt đầu chỉ 25 giây (phiên C). Đây là do phần đầu nội dung gửi lên đổi giữa lượt 1 và lượt 2, **không phải hết hạn**. Mọi kết luận về hạn cache chỉ dùng các lượt từ thứ 3 trở đi. Lần đo phép thử 5 đầu tiên mắc đúng lỗi này nên đã bỏ và đo lại.

## GĐ5a: kết quả từng phép thử

| # | Thử | Kết quả | Đạt? |
|---|---|---|---|
| 1 | Plugin có đường gửi tin vào agent chat không | **Từ worker của plugin** (16:05:57, lệnh thử tạm, đã gỡ): `guiLamAm` tự chạy `orca agent send` → `ok: true`. Orca không chặn, không hỏi quyền lạ. Phiên A trả đúng "." lúc 16:06:08, không gọi công cụ, dùng lại cache 99,9%. Từ CLI trước đó: 13/13 lần | **Đạt** |
| 2 | Gửi tin làm ấm vào phiên đang yên (`done`) | **10/10:** agent trả đúng ".", không gọi công cụ (13:19–13:20, phiên C). Thêm 2/2 ở phiên A | **Đạt** |
| 3 | Khi agent đang chờ câu hỏi có phương án (`waiting`) | Gửi tay thì Orca **giữ tin trong hàng đợi** (bảng hàng đợi: 1 thẻ `waiting`). Tin **không** thành câu trả lời: câu hỏi vẫn chưa có kết quả, phiên vẫn `waiting`. Phía plugin: luật `keHoach` không gửi khi `waiting`, có phép kiểm máy và ca cố ý sai đã trượt | **Đạt** |
| 4 | Khi đang có hộp xin quyền (`blocked`) | Phía plugin: luật không gửi khi `blocked`, có phép kiểm máy và ca cố ý sai đã trượt. **Trên Orca thật: không tạo được trạng thái `blocked`.** Nhờ phiên B chạy lệnh ghi tệp, chat Orca chạy luôn mà không xin quyền (chế độ quyền trên máy này); tệp thử đã xóa | **Đạt phía plugin, chưa quan sát được trên Orca** |
| 5 | Làm ấm có gia hạn cache thật không | Lần 2 (14:25–15:31), phiên đã ổn định: A làm ấm ở phút 55 → lượt đó dùng lại **99,89%**; tin thật ở phút 66 dùng lại **99,9%**. B không làm ấm, phút 66 chỉ dùng lại **48%** (ghi lại 26,6K) | **Đạt** |
| 6 | Chi phí một lần làm ấm | Một lần làm ấm: đọc 51,4K từ cache, ghi 51, mới 4, viết 3 token. Để nguội: phải ghi lại 26,6K token (phần riêng của phiên thử nhỏ) | **Đạt**, xem dưới |
| 7 | Phiên điều phối; mặc định tắt mọi phiên | Luật `keHoach`: không bật thì không gửi, chỉ Claude. Có phép kiểm máy và ca cố ý sai ("mặc định bật" phải trượt, đã trượt). Khóa tổng `LAM_AM_MO = false` | **Đạt** |

**Phép thử 6, so chi phí theo tỷ lệ giá Claude:** đọc cache 0,1; ghi cache 1 giờ 2; đầu vào 1; viết ra 5.
- Một lần làm ấm ≈ 51.428×0,1 + 51×2 + 4 + 3×5 ≈ **5.264** đơn vị.
- Để nguội rồi nhắn tiếp phải trả thêm ≈ 26.642×(2 − 0,1) ≈ **50.620** đơn vị.
- Vậy làm ấm rẻ hơn khoảng **10 lần** ở phiên thử nhỏ này.
- Ở phiên thật lớn (ngữ cảnh 300–400K) phần phải ghi lại lớn hơn nhiều, nên làm ấm càng có lợi. Nhưng chính lượt làm ấm cũng đọc lại toàn bộ ngữ cảnh, khoảng 0,1 giá mỗi token.

**Kết luận GĐ5a lúc 16:08:**
- **Đạt:** 1, 2, 3, 5, 6, 7.
- **Phép thử 4** đạt phía plugin, nhưng chưa quan sát được trên Orca: không tạo được hộp xin quyền.
- Theo quyết định 1B, **chưa làm ấm thật**: khóa `LAM_AM_MO` còn đóng.
- Còn: tác tử phản biện và Codex đọc, rồi anh Dũng quyết.

**Luật làm ấm đã viết** (`plugin/src/lam-am.ts`, theo kế hoạch mục 10):
- mặc định tắt; chỉ Claude, chỉ cache 1 giờ;
- chỉ khi agent `done` và đã yên 60 giây;
- không khi cache đã nguội;
- gửi ở phút 55 và 110 tính từ tin thật cuối, tới phút 165 thì tự tắt;
- có tin thật thì đếm lại.

Máy kiểm: tua giờ giả 3 giờ thì đúng 2 tin; câu làm ấm trùng từng ký tự.

## 2A: hạn cache Codex và Antigravity

Mỗi loại một phiên thử, một lần đo, ngày 15/12/2026. Mỗi lần nghỉ xong gửi một câu ngắn.

| Nghỉ (phút) | Codex: dùng lại | Antigravity: dùng lại |
|---|---|---|
| 3 (lượt 2, không dùng để kết luận) | 99,75% | 0% |
| 6 | 99,75% | 89,6% |
| 12 | 99,75% | 89,7% |
| 30 | 99,75% | 89,8% |
| 62 | **69,3%** (chỉ còn 9,9K phần đầu dùng chung) | **0%** |

**Kết luận:** hạn cache của cả hai **ít nhất 30 phút, dưới 62 phút**. Rất gần kiểu "1 giờ", **không phải 5 phút**.
- Mới một lần đo mỗi loại.
- Muốn chốt mốc thì đo thêm ở khoảng 45 và 55 phút.
- Hệ quả cho plugin:
  - có thể hiện "cache có lẽ còn tới khoảng 30 phút (ước lượng)" cho Codex và Antigravity;
  - vẫn ghi rõ "ước lượng";
  - vẫn không làm ấm hai loại này. Kế hoạch: chỉ Claude; Antigravity cache ngầm.

## Còn mở trong Orca

- Các tab thử trong workspace `thu-lam-am`: Claude A, B, C; Codex; Antigravity.
- Phiên C còn một câu hỏi chưa trả lời, với một tin làm ấm nằm trong hàng đợi.
