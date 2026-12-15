# Phân việc: Claude làm chính dự án plugin "Phiên & cache" cho Orca

Giao: 15/12/2026. Anh Dũng không lập trình. Trả lời tiếng Việt, kết luận trước. Câu hỏi dạng trắc nghiệm, phương án khuyến nghị đặt đầu.

## Đọc trước
1. `D:\orca-phien-cache\KIEN-TRUC-VA-KE-HOACH.md`, đọc cả mục 9 (phản biện) và mục 10 (anh đã quyết 1B, 2A, 3A).
2. Kỹ năng Orca: `orca skills get orca-plugin-authoring`, cùng các tài liệu tham chiếu khi cần.
3. Lõi logic để chuyển sang: `C:\Users\Admin\.claude\mods\phien-cache\BAN-GIAO.md` và `hooks\*.ts`. **Chỉ đọc**, không sửa thư mục đó.

## Việc lần này: chỉ GĐ0, rồi dừng
- Làm GĐ0 (a)–(d) đúng như kế hoạch, trên bản nạp thật chứ không chỉ chạy `plugin test`.
- Ghi kết quả vào `GD0-KET-QUA.md`: từng điểm đạt hay không, kèm ngày giờ đo, và việc làm tiếp.
- Cho một tác tử phản biện chỉ đọc xem trang đó.
- Báo anh rồi **dừng**, chờ anh quyết trước khi sang GĐ1.

## Luật
- Hỏi anh Dũng bằng **tin nhắn thường** (phương án A/B) rồi kết thúc lượt. **Không dùng hộp câu hỏi**, vì hộp chặn tin chuyển vào qua Orca.
- **Không tự duyệt quyền plugin.** Lệnh nào cần `--approve` thì dừng, gửi anh danh sách quyền nó xin, chờ anh đồng ý.
- **Không làm ấm, không gửi tin vào agent nào** ở GĐ0. Làm ấm chỉ có ở GĐ5, sau khi GĐ5a đạt hết.
- **Không đóng, không gửi tin vào tab agent khác** đang chạy trong Orca. Thử nghiệm thì dùng phiên thử riêng.
- **Riêng tư:**
  - chỉ đọc trường số và model trong nhật ký;
  - không chép nội dung hội thoại vào tệp, nhật ký hay báo cáo;
  - mẫu kiểm phải xóa nội dung hội thoại.
- **Git:**
  - kho riêng tư `DungHoang1985/orca-phien-cache`;
  - mỗi việc một nhánh và một PR draft;
  - Codex review qua Orca, theo quy trình nhiều AI;
  - không gộp vào `main` khi anh chưa duyệt;
  - không phát hành lên danh mục plugin công khai.
- Cuối mỗi lượt, cập nhật `TIEN-DO.md`: đã làm gì, chưa kiểm gì, bước tiếp.
