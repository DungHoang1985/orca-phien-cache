# Ảnh thật bước 2 (bố cục 4 thẻ)

Chụp 20/12/2026 bằng `python -I cong-cu/chup-anh-key-api.py <thư mục> <kịch bản>:<rộng> …`. Script gọi `orca plugin shot plugin --panel key-api --scenario …`, rồi kiểm từng ảnh bằng `cong-cu/kiem_anh_that.py`; ảnh không phải bảng plugin thì bị bỏ. Lúc chụp, cửa sổ Orca đang thu nhỏ, không có cửa sổ nào bật lên. Dữ liệu là dữ liệu giả của `plugin/src/key-api/panel.check.ts`, không có key thật. Từng ảnh đã được mở xem trước khi commit.

Kiểm mù PR #16 (NẶNG): bản trước của `key-360.png` (commit 1b15db8) chụp nhầm thanh bên cửa sổ Orca. Đã thay ảnh. CI chặn lỗi này bằng `cong-cu/key-api/test_anh_that.py`: nền bảng phải là màu (23,23,23) và mép trái phải là nền bảng.

Ảnh chỉ có 912 px đầu của bảng (`--height` không làm ảnh cao hơn). Phần dưới phải cuộn mới thấy.

| Tệp | Kịch bản | Thấy được trong 912 px |
|---|---|---|
| `key-360.png`, `key-720.png` | Thẻ «Key», 4 key | Câu tổng; key xanh, key bị từ chối, key cần nạp tiền |
| `key-xanh-360.png` | Mọi key dùng được | Câu tổng xanh, 2 key, «Cách dùng» |
| `key-rong-360.png` | Chưa có key | Câu tổng đỏ, «Cách dùng», ô lưu key |
| `key-loi-kho-360.png` | Kho bị khóa | Câu tổng đỏ, nút «Lưu key» tắt kèm lý do |
| `opencode-360.png`, `opencode-720.png` | Thẻ «OpenCode» | Kiểm tra nhanh 3 dòng, Bước 1 (ảnh 720 thấy thêm đầu Bước 2) |
| `opencode-chua-chay-360.png` | Cổng bận | Câu tổng và kiểm tra nhanh cùng nói lỗi cổng |
| `nang-cao-360.png` | Thẻ «Nâng cao» | 4 khung thu gọn |
| `nang-cao-mo-360.png`, `nang-cao-mo-720.png` | Mở cả 4 khung | Chỉ thấy mục đầu «Đường nội bộ cho OpenCode» (các mục sau nằm dưới) |
| `nang-cao-chuoi-360.png` | Chỉ mở mục chuỗi | Phần đầu mục «Thứ tự đổi model (chuỗi)» |
| `nang-cao-nha-khac-360.png` | Chỉ mở mục nhà khác | Mục «Nhà khác (tự nhập)» |
| `nang-cao-tin-360.png` | Chỉ mở mục tin | Mục «Tin khuyến mại và chặn tên miền» |
| `nang-cao-loi-360.png` | Mục đường nội bộ khi cổng bận | Lý do lỗi, nút «Đổi token»/«Thu hồi» |
| `km-360.png`, `km-720.png` | Thẻ «Miễn phí», chưa có danh sách trang xấu | Báo trước link chưa mở được, nút «Nguồn» bị khóa kèm lý do |
| `km-tat-360.png` | Tắt «Tải tin khuyến mại» | Bảng vẫn hiện, khung báo chỉ cách bật công tắc |

Khung «Tin khuyến mại mới từ mạng» nằm cuối thẻ «Miễn phí», dưới 24 nhà, nên ảnh không chụp tới. Phép thử trong `panel.test.tsx` kiểm phần này.
