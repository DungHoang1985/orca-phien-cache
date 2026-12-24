# AGENTS.md — plugin «Phiên & cache» cho Orca

Mã plugin ở `plugin/`; tiến độ, nợ và bước tiếp ở `TIEN-DO.md` (đọc trước khi làm, cập nhật khi xong).

- **Kiểm thử:** theo bảng «Kiểm thử» trong `README.md`; phần nào chạy ở CI thì `.github/workflows/kiem-thu.yml` là căn cứ. Đẩy nhánh, mở PR nháp, chờ mọi job xanh đúng SHA vừa đẩy. Ở máy chỉ thử phần vừa sửa, qua hàng đợi `cho_may.py` của máy. Sửa phép thử thì phải có ca cố ý sai bị bắt.
- **Không tự duyệt quyền plugin:** lệnh cần `--approve` thì dừng, gửi danh sách quyền nó xin, chờ anh Dũng đồng ý.
- **Plugin không gửi tin vào phiên tác tử để giữ ấm cache:** phần đó đã gỡ, không thêm lại. Khi thử không đóng, không gửi tin vào tab đang chạy; dùng phiên thử riêng.
- **Riêng tư:** từ nhật ký phiên chỉ đọc trường số và tên model; không chép nội dung hội thoại, key, token vào mã, mẫu thử, ảnh, báo cáo hay PR. Kho này công khai: đọc lại toàn bộ phần sắp đẩy.
- **Gọi nhà cung cấp bằng key thật:** hỏi anh Dũng trước, không chạy trong CI.
- **Git:** mỗi việc một nhánh và một PR nháp; khác hãng soát; chỉ Thủy Còi gộp. Không phát hành lên danh mục plugin khi anh Dũng chưa duyệt.
