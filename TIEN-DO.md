# Tiến độ plugin "Phiên & cache" cho Orca

Cập nhật: 15/12/2026 10:55.
Phiên sau: kiểm lại trạng thái thật trước khi làm tiếp (`git status`, `orca plugin list --json`).

Kỹ năng nên gọi: `orca-plugin-authoring`, `orca-cli`, `orchestration` (khi gọi Codex review).

## Đã làm: GĐ0 (nhánh `gd0-tham-do`, PR nháp #1)

Anh Dũng duyệt quyền plugin thăm dò lúc 10:49 (1A). Đo trên bản nạp thật:
- **(a) Đạt.** Worker đọc được tệp ngoài thư mục plugin; có `node:sqlite`.
- **(b) Đạt một phần, chỉ cho Claude.**
  - `agents.list` trong plugin trả thẳng id gốc; Claude 3/3 tìm được tệp.
  - 3/6 agent `done` không có id, nên hiện "chưa nhận ra".
  - Codex và Antigravity đang chạy: chưa có mẫu.
  - Đường ghép theo lịch sử phiên ghép sai một ca, nên đã bỏ.
- **(c) Đạt.** Ảnh thật: vẽ biểu đồ bằng `Box` được; Orca không nhận SVG. Màu tông nhạt, khó đọc.
- **(d)** Lõi tính toán của phien-cache dùng lại được phần lớn (ước lượng do đọc mã).

Kiểm và phản biện:
- Phản biện 2 vòng (Sonnet, chỉ đọc) và Codex review: đã xử lý, ghi trong `GD0-KET-QUA.md`.
- Phép kiểm 7/7 đạt; mỗi phép kiểm mới có ca cố ý sai đã trượt.
- Plugin thăm dò đã gỡ khỏi Orca lúc 10:54.

## Chưa kiểm

- Codex và Antigravity khi đang chạy.
- Claude sau `/clear` hoặc sau resume.
- Phép kiểm riêng tư quét các trường `content`, `thinking`, `text`.

Đây là các điều kiện bắt buộc của GĐ1, ghi đầy đủ ở `GD0-KET-QUA.md`.

## Bài học

Ca cố ý sai sửa thẳng vào thư mục dùng chung, nên Codex chạy kiểm đúng lúc đó và thấy trượt. Đã chặn: từ nay ca cố ý sai chạy trên bản sao tạm.

## Bước tiếp

Chờ anh Dũng quyết sang GĐ1. Không gộp PR #1 vào `main` khi anh chưa duyệt.
