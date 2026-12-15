# Tiến độ plugin "Phiên & cache" cho Orca

Cập nhật: 15/12/2026 tối.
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

### GĐ2 (nhánh `gd2-worker`, PR nháp #3, base `gd1-bo-doc`)

Đạt có điều kiện, xem `GD2-KET-QUA.md`.
- Plugin `local.phien-cache` **đang nạp thật** trong Orca; anh Dũng duyệt quyền lúc 12:18.
- **Đối chiếu chặt với Python:** khớp bằng đúng cả Claude (3/3) và một phiên Codex.
- **Kiểm:**
  - phép kiểm 33/33;
  - ca cố ý sai 34/34;
  - kiểm kiểu đạt.
- **Phản biện và Codex review:** đã xử lý. Một điểm của Codex không làm theo, có lý do ghi trong trang kết quả.
- **Kiểm lại bất cứ lúc nào:**

  ```
  orca plugin dev request plugin phien.ds --json | python -I cong-cu/doi-chieu-gd2.py
  ```

### GĐ3 (nhánh `gd3-bang`)

- Bảng trang tổng và trang chi tiết đã xong, sửa theo phản biện và Codex review.
- Phép kiểm 40/40; ca cố ý sai 43/43.
- Ảnh 10 trạng thái chụp lúc 13:01, trước khi sửa. Bảng thật chụp lại lúc 13:11, sau khi sửa.
- **Chờ anh Dũng duyệt bảng.** Xem `GD3-KET-QUA.md`.

### GĐ4/GĐ5 (nhánh `gd4-dat-ten-lam-am`), cập nhật 15/12/2026 19:17

- **Tự đặt tên phiên chat mới** `<dự án> #n · dd/mm`: chạy thật.
- **Hạn ước lượng** Codex và Antigravity: 30 phút.
- **Giá đọc lại cache:** Claude 0,1; Codex 0,1; Antigravity 0,05.
- **Làm ấm đã MỞ cho Claude, Codex, Antigravity** sau khi thử trọn vòng đạt (`GD5A-KET-QUA.md`):
  - Claude: phút 55, 110;
  - Codex và Antigravity: phút 28, 56, 84, 112;
  - tối đa 4 tin mỗi lần bật; tự tắt sau 2 giờ nghỉ hay khi trượt cache;
  - chỉ phiên có dòng quy tắc `[phien-cache]` trong tệp quy tắc dự án.
- **ha-tang-antigravity:** có `CLAUDE.md` và `AGENTS.md` mục 7 ở `main`, đã đẩy GitHub (`ec25e2d`).
- **Còn hở:**
  - ca agent đang dừng giữa việc;
  - hộp xin quyền trên Orca thật;
  - mã chưa tự nhận ra phiên điều phối.

## Chưa kiểm

- `/clear` thật của Claude: phải bấm trên giao diện.
- Codex: `cache_write` có nằm trong `input` không.
- Antigravity: `CHECKPOINT` có phải một lần gọi model thật không.
- Claude: tổng chưa đối chiếu với `/cost`.
- `isPaused` (vừa nén hội thoại hay đổi model) chưa suy từ nhật ký.
- Chưa có bảng giá theo model.

## Còn mở trong Orca

Ba tab thử (Codex, Antigravity, Claude) trong workspace `gd1-bo-doc`. CLI không có lệnh đóng tab chat.

15/12 tối, anh Dũng cho dọn: đã xóa `du-lieu-lon.txt` trong workspace `thu-lam-am`. Mười tab chat thử ở `thu-lam-am` (đều đã dừng) chưa đóng được: CLI Orca không có lệnh đóng tab chat; chỉ đóng được nếu anh bấm tay hoặc gỡ cả workspace (`orca worktree rm`, nhánh vẫn giữ). Các tệp quy tắc thử `CLAUDE.md`, `AGENTS.md`, `GEMINI.md` (chưa commit) vẫn để nguyên. Thủy Còi chọn A: giữ workspace và ba tệp quy tắc; 10 tab thử để anh Dũng hoặc Thủy Còi đóng tay.

## Bài học (đã chặn bằng máy)

- Ca cố ý sai sửa thẳng thư mục dùng chung làm reviewer chạy kiểm ra kết quả sai. Đã chặn: `cong-cu/thu-ca-sai.sh` luôn chạy trên bản sao tạm.
- Phép kiểm "đạt ngay lần đầu" chưa chứng minh gì. Mỗi nhánh mã quan trọng phải có ca cố ý sai trong `thu-ca-sai.sh`.

## Bước tiếp

Chờ anh Dũng quyết sang GĐ3 (bảng tổng + bảng chi tiết). Việc cũ của GĐ2, đã xong:
- worker chạy thật: danh bạ agent, ghép bằng `sessionId`, đọc tăng dần, thanh trạng thái;
- GĐ2 cần xin quyền `agent:read`, `workspace:read`, `storage:own`, nên phải có anh duyệt.

Không gộp PR #1, #2 vào `main` khi anh chưa duyệt.
