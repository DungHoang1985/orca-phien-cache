# Tiến độ plugin "Phiên & cache" cho Orca

Cập nhật: 15/12/2026, khoảng 11:00.
Phiên sau: kiểm lại trạng thái thật trước khi làm tiếp (`git status`, `orca plugin list --json`).

Kỹ năng nên gọi: `orca-plugin-authoring`, `orca-cli`.

## Đã làm (15/12/2026, nhánh `gd0-tham-do`)

**Plugin thăm dò `gd0-tham-do/`** (`local.phien-cache-gd0`):
- quyền xin: `agent:read`, `workspace:read`, `history:read`;
- phép kiểm 4/4 đạt, có 3 ca cố ý sai đã trượt.

**Đo ngoài Orca bằng cùng mã** (kết quả ở `GD0-KET-QUA.md`):
- đọc được 8/8 nơi chứa nhật ký;
- tìm ra bảng ghép id phiên Orca → id gốc trong CSDL nội bộ của Orca;
- Claude: 7/8 phiên xác minh là đúng tệp đang ghi;
- Antigravity và Codex: chưa xác minh là đúng tệp.

**Bảng components** (đo bằng `plugin check`, trên host giả):
- SVG bị từ chối;
- PNG trong plugin và cột bằng `Box` được nhận.

**Phản biện vòng 1:** đã làm, đã sửa trang và mã theo các điểm nặng.

**Folder đã nạp:** `gd0-tham-do` đã có trong danh sách Development folders của Orca, trạng thái `pending`. Chưa duyệt nên chưa chạy gì.

## Chưa kiểm

- Toàn bộ (a), (b), (c) trên bản nạp thật: chờ anh Dũng duyệt quyền.
- `node:sqlite` trong worker của Orca.
- `agents.list` trong worker có trả `sessionId` cho agent dạng chat không.
- Đường dự phòng `agent.listSessions`.
- Codex đang chạy.
- Ảnh bảng thật.
- Codex review PR: chưa gọi. Quy tắc GĐ0 ghi "không gửi tin vào agent nào", nên chờ anh xác nhận việc mở Codex để review có được làm không.

## Bước tiếp

1. Anh duyệt, chạy:

   ```
   orca plugin dev load gd0-tham-do --json --approve ap1-0f8d4d7ce832bcb43dfec157e69fecb9
   ```

   Rồi chạy `orca plugin dev request gd0-tham-do gd0.a` và `gd0.b`.
2. Ghi số đo vào `GD0-KET-QUA.md`. Phản biện vòng 2.
3. Gỡ plugin thăm dò: `orca plugin dev unload gd0-tham-do`.
4. Báo anh quyết sang GĐ1.
