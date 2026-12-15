# GĐ2: kết quả

Viết: 15/12/2026, khoảng 12:22. Người làm: Claude (Opus 5.5) trong Orca 1.4.310. Nhánh `gd2-worker`, nối tiếp `gd1-bo-doc`.
Phiên sau: đọc trang này, chạy lại phép kiểm và lệnh đối chiếu trước khi làm tiếp.

Kỹ năng nên gọi: `orca-plugin-authoring`, `orchestration` (khi gọi Codex review).

## Tóm tắt

**Đạt tiêu chí "Xong khi" của GĐ2** (kế hoạch mục 7):
- kiểm bằng sự kiện giả (`plugin dev emit`);
- chạy thật một lần trên Orca, đối chiếu số worker báo với số tự tính từ tệp, có ghi giờ đo.

Giới hạn: lúc đo **chỉ có phiên Claude** đang được theo dõi. Ba tab thử Codex và Antigravity đã đóng; các agent khác đã xong quá 2 giờ.

## Đã làm

- **Worker** (`plugin/src/worker.ts`, `plugin/src/theo-doi.ts`):
  - danh bạ agent: `workspace.list` rồi `agents.list` cho từng workspace trên máy, bỏ qua workspace SSH/runtime;
  - ghép bằng `sessionId` (`plugin/src/tim-tep.ts`); không chắc thì "chưa nhận ra";
  - đọc tăng dần mỗi 20 giây và mỗi khi có `agent.status.changed`;
  - thôi theo dõi phiên `done` quá 2 giờ, hoặc phiên biến khỏi danh bạ;
  - xếp phiên cần chú ý lên đầu: cache sắp nguội, rồi ngữ cảnh nặng, rồi đang chờ anh.
- **Thanh trạng thái:** ví dụ `1 ấm · 1 sắp nguội · 1 nguội · 3 khác · 1 chưa nhận ra`. Có phiên sắp nguội thì đổi màu cảnh báo. Rê chuột thấy từng phiên: còn bao lâu nguội, ngữ cảnh (kèm lời khuyên `/compact`), tỷ lệ trúng cache.
  - Chỉ Claude đếm ngược. Codex và Antigravity thuộc nhóm "khác", không đếm ngược.
- **`phien.ds`:** danh sách phiên cho bảng ở GĐ3. Không có tiêu đề phiên.
- **Quyền**, anh Dũng duyệt lúc 12:18 ngày 15/12/2026:
  - `agent:read`;
  - `workspace:read`;
  - một mục thanh trạng thái, sự kiện `agent.status.changed`.
  Không có `storage`, `terminal:send`, `agent:launch`.

## Chạy thật (15/12/2026)

- **12:18:57:** nạp `orca plugin dev load plugin --approve …`. Nhật ký plugin: `[thanh] 3 ấm`.
- **Đối chiếu** bằng lệnh `orca plugin dev request plugin phien.ds --json | python -I cong-cu/doi-chieu-gd2.py`. Python tự tính lại từ tệp, theo cách cài riêng.

| Giờ | Phiên | Worker | Python | Kết quả |
|---|---|---|---|---|
| 12:19:03 | Claude `b5ba06dc` | 117 bước, ngữ cảnh 325.011 | 117 bước, 325.011 | khớp |
| 12:19:03 | Claude `f7d35caa` (phiên này) | 69 bước, 371.848 | 69 bước, 371.848 | khớp |
| 12:19:03 | Claude `cce75463` | 88 bước, 184.819 | 88 bước, 184.819 | khớp |
| 12:19:17 | Claude `f7d35caa` | **71** bước, 373.473 | **67** bước, 373.473 | lệch, xem dưới |
| 12:19:34 | cả 3 phiên | | | khớp 3/3 |

**Lệch lúc 12:19:17 là do công cụ đối chiếu**, không phải worker:
- Tệp lớn hơn 2 MiB. Python mỗi lần chỉ xét 2 MiB cuối của tệp hiện tại, nên cửa sổ trượt về sau.
- Worker giữ các bước đã đọc từ lần đầu (tối đa 200), cộng phần mới.
- Ngữ cảnh mới nhất trùng từng token.
- Đã sửa luật đối chiếu cho tệp lớn hơn 2 MiB: ngữ cảnh phải bằng nhau, và worker phải có ít nhất bằng số bước Python thấy.
- Ca cố ý sai cho công cụ đối chiếu: tăng ngữ cảnh 1 token ở một phiên, tăng 1 bước ở phiên khác → báo "LỆCH" đúng cả hai.

**Trạng thái lúc 12:19:**
- cả 3 phiên Claude đều "ấm": còn 17, 60 và 60 phút, theo hạn 1 giờ đọc từ nhật ký;
- ngữ cảnh mức 1 ("nên /compact") ở 2 phiên;
- trúng cache 97–99%.

**Sự kiện giả:** `orca plugin dev emit plugin agent.status.changed` với một `sessionId` lạ. Worker nhận, không lỗi, không thêm phiên lạ (vẫn 3 phiên).

**Agent không theo dõi:** 3 agent `done` không có `sessionId`, đã xong 14–16 giờ trước. Bị bỏ đúng luật "done quá 2 giờ".

## Phép kiểm

- `orca plugin test plugin`: **29/29 đạt** (khoảng 12:19), gồm `theo-doi.test.ts`:
  - ghép ba loại agent; các tình trạng "chưa nhận ra", "không hỗ trợ", "không có dữ liệu";
  - bỏ workspace SSH; không lộ tiêu đề;
  - đọc tăng dần, ghi lại;
  - bỏ phiên `done` quá 2 giờ; sự kiện;
  - worker cập nhật thanh, không bị host từ chối lệnh gọi nào.
- `bash cong-cu/thu-ca-sai.sh plugin`: **29/29 ca cố ý sai trượt**, gồm 7 ca mới của GĐ2:
  - theo dõi cả SSH;
  - không bỏ phiên `done` quá 2 giờ;
  - lộ tiêu đề;
  - tệp ghi lại mà không dựng lại số;
  - không xếp phiên cần chú ý lên đầu;
  - sự kiện không đổi trạng thái;
  - sai chữ thanh trạng thái.
- Kiểm kiểu strict đạt.
- **Lỗi gặp khi làm:** lần chạy kiểm đầu bị treo, vì bộ hẹn giờ của worker giữ tiến trình sống khi một phép kiểm trượt. Đã sửa: hẹn giờ `unref()`, phép kiểm dọn trong `finally`.

## Chưa kiểm, giới hạn

- **Codex và Antigravity trên bản chạy thật:** không có phiên nào lúc đo. Chỉ có phép kiểm trên tệp tự dựng.
- **Ảnh thanh trạng thái:** chưa chụp. Chụp cần cửa sổ Orca đang ẩn, và theo quy tắc tôi không chụp màn hình của anh. Anh nhìn góc phải thanh trạng thái Orca sẽ thấy mục "Phiên & cache".
- **Nhiều agent đổi trạng thái cùng lúc:** các lần làm mới gọi chồng được gộp làm một, nhưng chưa thử với tải thật.
- **Mỗi 20 giây gọi `agents.list` cho từng workspace** (16 workspace). Chưa thấy Orca giới hạn tốc độ; nếu gặp `rate_limited` thì phải giãn ra.
- `isPaused`, bảng giá, `/clear` thật: như GĐ1.

## Phản biện

Ghi ở mục dưới sau khi có kết quả.
