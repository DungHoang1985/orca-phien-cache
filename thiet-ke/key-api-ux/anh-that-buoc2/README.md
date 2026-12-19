# Ảnh thật bước 2 (bố cục 4 thẻ)

Chụp 20/12/2026 bằng `orca plugin shot plugin --panel key-api --scenario <tên> --width 360|720`. Cửa sổ Orca đang thu nhỏ nên không có cửa sổ nào bật lên. Dữ liệu là dữ liệu giả của `plugin/src/key-api/panel.check.ts`, không có key thật.

Trạng thái: chụp trên mã sau khi đã rút nhãn thẻ còn «Key», «Miễn phí», «OpenCode», «Nâng cao». Lần chụp đầu dùng nhãn «Key của tôi» và «Key miễn phí»: ở 360 px thanh thẻ tràn ngang và thẻ «Nâng cao» bị cắt. Nay đã có phép thử chặn lỗi này (`TRAN_NHAN_THE`).

| Tệp | Kịch bản |
|---|---|
| `key-360.png`, `key-720.png` | Thẻ «Key»: 4 key ở các trạng thái xanh, đỏ, cần nạp tiền |
| `key-xanh-360.png` | Câu tổng màu xanh |
| `key-rong-360.png` | Chưa có key, đường nội bộ chưa chạy |
| `key-loi-kho-360.png` | Kho bị khóa |
| `opencode-360.png`, `opencode-720.png` | Thẻ «OpenCode»: kiểm tra nhanh, chép cấu hình, chép lệnh |
| `opencode-chua-chay-360.png` | Cổng bận: câu tổng và kiểm tra nhanh cùng nói lỗi |
| `nang-cao-360.png` | Thẻ «Nâng cao» với 4 khung thu gọn |
| `nang-cao-mo-360.png`, `nang-cao-mo-720.png` | Mở hết 4 khung |
| `nang-cao-loi-360.png` | Mục đường nội bộ khi cổng bận |
| `km-360.png`, `km-720.png` | Thẻ «Miễn phí» khi chưa có danh sách trang xấu: báo trước, khóa nút link |
| `km-tin-360.png` | Khung tin từ mạng đang mở (nằm cuối thẻ, dưới bảng) |
| `km-tat-360.png` | Tắt «Tải tin khuyến mại»: bảng vẫn hiện |

Ảnh chỉ có 912 px đầu của bảng, phần dưới phải cuộn mới thấy.
