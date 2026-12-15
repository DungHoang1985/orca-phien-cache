# GĐ2: kết quả

Viết: 15/12/2026, khoảng 12:22; sửa sau phản biện và Codex review lúc 12:32. Người làm: Claude (Opus 5.5) trong Orca 1.4.310. Nhánh `gd2-worker`, nối tiếp `gd1-bo-doc`.
Phiên sau: đọc trang này, chạy lại phép kiểm và lệnh đối chiếu trước khi làm tiếp.

Kỹ năng nên gọi: `orca-plugin-authoring`, `orchestration` (khi gọi Codex review).

## Tóm tắt

**Đạt có điều kiện.** Đã có sự kiện giả và chạy thật.

| Loại agent | Đã đối chiếu thật chưa | Bằng chứng |
|---|---|---|
| Claude | **Đạt** | Đối chiếu chặt, bằng đúng: số bước, ngữ cảnh, giờ hết hạn cache, tỷ lệ trúng. 12:32:08, 3/3 phiên |
| Codex | **Đạt, 1 phiên** | Phiên Codex review, 12:27:39 |
| Antigravity | **Chưa đo thật** | Chỉ có phép kiểm trên tệp tự dựng |

Đối chiếu ban đầu (bảng dưới) chỉ so số bước và ngữ cảnh, và có luật nới cho tệp lớn hơn 2 MiB. Phản biện chỉ ra luật đó quá lỏng, nên đã thay bằng đối chiếu chặt (mục "Sau phản biện").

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

## Sau phản biện: đối chiếu chặt (15/12/2026)

`cong-cu/doi-chieu-gd2.py` bản mới:
- Python đọc **cả tệp** và lấy đúng các bước có giờ trong khoảng `[buocDauLuc, buocCuoiLuc]` mà worker báo;
- đòi **bằng đúng** số bước, ngữ cảnh, giờ hết hạn cache (bước cuối + hạn 1h/5m đọc từ nhật ký) và tỷ lệ trúng (sai số 1e-9).

| Giờ | Kết quả |
|---|---|
| 12:27:39 | **Khớp 4/4**: Claude `b5ba06dc` 118 bước, Claude `f7d35caa` 70 bước, **Codex `01a27826`** 11 bước, Claude `cce75463` 104 bước. Các tệp Claude đều lớn hơn 2 MiB, nay vẫn so bằng đúng |
| 12:32:08 | **Khớp 3/3** sau khi nạp mã đã sửa (phiên Codex review đã đóng) |

Ca cố ý sai cho bản đối chiếu chặt: tăng 1 bước ở tệp lớn; tăng 1 ms giờ hết hạn; tăng 0,001 tỷ lệ trúng. Báo "LỆCH" đúng cả 3, mã thoát 1.

## Phép kiểm

- `orca plugin test plugin`: **33/33 đạt** (12:31; lúc đầu 29/29), gồm `theo-doi.test.ts`:
  - ghép ba loại agent; các tình trạng "chưa nhận ra", "không hỗ trợ", "không có dữ liệu";
  - bỏ workspace SSH; không lộ tiêu đề;
  - đọc tăng dần, ghi lại;
  - bỏ phiên `done` quá 2 giờ; sự kiện;
  - worker cập nhật thanh, không bị host từ chối lệnh gọi nào.
- `bash cong-cu/thu-ca-sai.sh plugin`: **34/34 ca cố ý sai trượt** (lúc đầu 29), gồm các ca của GĐ2:
  - theo dõi cả SSH;
  - không bỏ phiên `done` quá 2 giờ;
  - lộ tiêu đề;
  - tệp ghi lại mà không dựng lại số;
  - không xếp phiên cần chú ý lên đầu;
  - sự kiện không đổi trạng thái;
  - sai chữ thanh trạng thái;
  - không làm mới lại khi có yêu cầu giữa chừng;
  - `agents.list` lỗi mà xóa phiên;
  - tệp biến mất mà giữ số cũ;
  - quét thư mục mỗi chu kỳ;
  - cảnh báo khi agent đang chạy.
- Kiểm kiểu strict đạt.
- **Lỗi gặp khi làm:** lần chạy kiểm đầu bị treo, vì bộ hẹn giờ của worker giữ tiến trình sống khi một phép kiểm trượt. Đã sửa: hẹn giờ `unref()`, phép kiểm dọn trong `finally`.

## Chưa kiểm, giới hạn

- **Codex và Antigravity trên bản chạy thật:** không có phiên nào lúc đo. Chỉ có phép kiểm trên tệp tự dựng.
- **Ảnh thanh trạng thái:** chưa chụp. Chụp cần cửa sổ Orca đang ẩn, và theo quy tắc tôi không chụp màn hình của anh. Anh nhìn góc phải thanh trạng thái Orca sẽ thấy mục "Phiên & cache".
- **Nhiều agent đổi trạng thái cùng lúc:** các lần làm mới gọi chồng được gộp làm một, nhưng chưa thử với tải thật.
- **Mỗi 20 giây gọi `agents.list` cho từng workspace** (16 workspace). Chưa thấy Orca giới hạn tốc độ; nếu gặp `rate_limited` thì phải giãn ra.
- `isPaused`, bảng giá, `/clear` thật: như GĐ1.

## Phản biện (Sonnet, chỉ đọc) và Codex review PR #3, khoảng 12:22–12:26

Cả hai đều kết luận "Đạt" còn sớm. Đã xử lý như sau.

**Đã sửa, có phép kiểm và ca cố ý sai:**

| Điểm | Mức | Ai nêu | Xử lý |
|---|---|---|---|
| Luật đối chiếu cho tệp lớn hơn 2 MiB quá lỏng; chưa đối chiếu hạn cache và tỷ lệ trúng | nặng | cả hai | Đối chiếu chặt (mục trên) |
| Sự kiện đến giữa lúc đang làm mới thì bị danh bạ cũ ghi đè | vừa | cả hai | Cờ "bẩn": chạy thêm một lần làm mới sau lần đang chạy |
| `agents.list` lỗi ở một workspace thì xóa phiên của workspace đó, mất vị trí đọc | vừa | cả hai | Chỉ xóa phiên của các workspace hỏi được |
| Lỗi tạm (EBUSY/EPERM) bị coi như tệp mất | vừa | phản biện | Lỗi tạm thì giữ tệp và vị trí, thử lại |
| Tệp biến mất mà vẫn giữ số | — | — | Bỏ số cũ, tìm lại tệp |
| Phiên chưa thấy tệp bị quét thư mục mỗi 20 giây | nhẹ/vừa | cả hai | Chỉ quét lại sau 2 phút |
| "Khác" gộp lẫn phiên an toàn với phiên không có số | vừa | phản biện | Tách thành "khác" (Codex, Antigravity, Claude chưa rõ hạn) và "chưa có số". Lời nhắc ghi lý do |
| Báo vàng cả khi agent đang chạy (cache sẽ tự làm mới) | vừa | phản biện | Chỉ báo vàng khi phiên sắp nguội không đang chạy. Phiên chờ anh xếp trên phiên chỉ có ngữ cảnh nặng |
| `doiLuc` trộn đồng hồ của plugin và của Orca | nhẹ | cả hai | Dùng `mainAgent.stateStartedAt` của sự kiện nếu có |
| Nhật ký lỗi ghi nguyên thông điệp | nhẹ | Codex | Chỉ ghi mã lỗi |

**Không làm theo, có lý do:** Codex nêu mức nặng: "`sessionId` không trùng tên tệp, cần ghép theo cwd và giờ".
- Điểm này dựa trên câu viết trước GĐ0 trong kế hoạch (mục 3).
- GĐ0 và GĐ1 đã đo: trong API của plugin, `sessionId` **là** id gốc. Đã đối chiếu độc lập bằng CSDL Orca và giờ ghi tệp, cho cả Claude, Codex, Antigravity (`GD0-KET-QUA.md`, `GD1-DO-TRUOC.md`).
- Hôm nay lại khớp thêm một phiên Codex chạy thật.
- Còn mở: `/clear` thật chưa đo được (như GĐ1).

**Còn mở, chuyển GĐ3/GĐ4:**
- Antigravity chạy thật;
- chụp thanh trạng thái;
- thử tải (nhiều sự kiện cùng lúc, `rate_limited`);
- khóa dự phòng `i:<workspace>:<vị trí>` cho agent không có id. Hiện các agent này không đọc tệp nên chưa gây sai số, nhưng có thể đổi chỗ khi danh sách đổi thứ tự.
