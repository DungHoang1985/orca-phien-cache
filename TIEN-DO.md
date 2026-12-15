# Tiến độ plugin "Phiên & cache" cho Orca

Cập nhật: 15/12/2026, khoảng 12:00.
Phiên sau: kiểm lại trạng thái thật trước khi làm tiếp (`git status`, `orca plugin list --json`, `orca plugin test plugin`).

Kỹ năng nên gọi: `orca-plugin-authoring`, `orca-cli`, `orchestration` (khi gọi Codex review).

## Đã làm

### GĐ0 (nhánh `gd0-tham-do`, PR nháp #1)

Xong, xem `GD0-KET-QUA.md`. Plugin thăm dò đã gỡ khỏi Orca.

### GĐ1 (nhánh `gd1-bo-doc`, PR nháp #2, base `gd0-tham-do`)

Anh Dũng chọn A lúc khoảng 11:18.

- **Đo trước trên phiên thử** (`GD1-DO-TRUOC.md`):
  - Codex và Antigravity: plugin thấy thẳng id gốc, đúng tệp đang ghi;
  - Claude chat trong Orca dùng cache loại 1 giờ.
- **Plugin thật `plugin/`** (mã `phien-cache`):
  - mô hình chung, ba bộ đọc, đọc tăng dần;
  - lõi tính toán chép từ phien-cache 0.6.0;
  - máy kiểm riêng tư; mẫu nhật ký thật đã làm sạch và đáp án Python.
- **Kiểm:**
  - phép kiểm 25/25 đạt;
  - ca cố ý sai 22/22 trượt đúng (`bash cong-cu/thu-ca-sai.sh plugin`);
  - kiểm kiểu strict đạt (`cong-cu/kiem-kieu`).
- **Phản biện và Codex review:** đã xử lý, ghi ở `GD1-KET-QUA.md`.

### GĐ2 (nhánh `gd2-worker`, đang làm)

Anh Dũng chọn A.
- **Worker** (`plugin/src/theo-doi.ts`, `worker.ts`):
  - danh bạ agent mọi workspace trên máy, bỏ qua SSH;
  - ghép bằng `sessionId`, đọc tăng dần mỗi 20 giây và khi có sự kiện;
  - thanh trạng thái;
  - thôi theo phiên `done` quá 2 giờ.
- **Kiểm:**
  - phép kiểm 29/29;
  - ca cố ý sai 29/29 trượt;
  - kiểm kiểu đạt.
- **Đang chờ:** anh Dũng duyệt quyền để nạp thật. Mã duyệt `ap1-d0406345cab7a34d3b07ef9471b8cff8`; quyền xin: `agent:read`, `workspace:read`, thanh trạng thái, sự kiện `agent.status.changed`.
- **Sau khi nạp:** đối chiếu bằng lệnh sau, rồi phản biện và Codex review:

  ```
  orca plugin dev request plugin phien.ds --json | python -I cong-cu/doi-chieu-gd2.py
  ```

## Chưa kiểm

- `/clear` thật của Claude: phải bấm trên giao diện.
- Codex: `cache_write` có nằm trong `input` không.
- Antigravity: `CHECKPOINT` có phải một lần gọi model thật không.
- Claude: tổng chưa đối chiếu với `/cost`.
- `isPaused` (vừa nén hội thoại hay đổi model) chưa suy từ nhật ký.
- Chưa có bảng giá theo model.

## Còn mở trong Orca

Ba tab thử (Codex, Antigravity, Claude) trong workspace `gd1-bo-doc`. CLI không có lệnh đóng tab chat.

## Bài học (đã chặn bằng máy)

- Ca cố ý sai sửa thẳng thư mục dùng chung làm reviewer chạy kiểm ra kết quả sai. Đã chặn: `cong-cu/thu-ca-sai.sh` luôn chạy trên bản sao tạm.
- Phép kiểm "đạt ngay lần đầu" chưa chứng minh gì. Mỗi nhánh mã quan trọng phải có ca cố ý sai trong `thu-ca-sai.sh`.

## Bước tiếp

Chờ anh Dũng quyết sang GĐ2:
- worker chạy thật: danh bạ agent, ghép bằng `sessionId`, đọc tăng dần, thanh trạng thái;
- GĐ2 cần xin quyền `agent:read`, `workspace:read`, `storage:own`, nên phải có anh duyệt.

Không gộp PR #1, #2 vào `main` khi anh chưa duyệt.
