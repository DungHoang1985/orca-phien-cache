# Phiên & cache (plugin cho Orca)

Mã plugin ở `plugin/`, tiến độ ở `TIEN-DO.md`.

## Kiểm thử

GitHub Actions (`.github/workflows/kiem-thu.yml`, `windows-latest`) chạy khi mở hay cập nhật PR và khi đẩy lên `main`.

| Phần | Lệnh | CI |
|---|---|---|
| Sinh kiểu | `orca plugin types plugin`, `orca plugin types gd0-tham-do` | có (Orca 1.4.313 tải từ bản phát hành công khai) |
| Bộ thử plugin | `orca plugin test plugin`, `orca plugin test gd0-tham-do` | có |
| Kiểm manifest và bảng | `orca plugin check plugin`, `orca plugin check gd0-tham-do` | có |
| Kiểm kiểu | `npm ci --prefix cong-cu/kiem-kieu --ignore-scripts --no-audit --no-fund`, `node cong-cu/kiem-kieu/node_modules/typescript/bin/tsc --noEmit -p cong-cu/kiem-kieu/tsconfig.json`, `node cong-cu/kiem-kieu/node_modules/typescript/bin/tsc --noEmit -p cong-cu/kiem-kieu/tsconfig-gd0.json` | có |
| Công cụ Python (tệp/socket không đóng cũng trượt) | `python -I cong-cu/chay_unittest_chat.py cong-cu/key-api "test_*.py"`, `python -I cong-cu/chay_unittest_chat.py cong-cu "test_ca_sai_no.py"`, `python -I cong-cu/chay_unittest_chat.py cong-cu "test_chay_unittest_chat.py"` | có |
| Kiểm nhanh ca cố ý sai (đoạn cần đổi còn khớp) | `python -I cong-cu/thu-ca-sai-key-api.py --kiem-doan`, `bash cong-cu/thu-ca-sai.sh plugin --kiem-doan` (CI kiểm thêm: cờ gõ nhầm phải thoát mã 2) | có |
| Dữ liệu khuyến mại | `python -I cong-cu/cap_nhat_khuyen_mai.py --tu-kiem`, `python -I cong-cu/cap_nhat_khuyen_mai.py --kiem` | có |
| Trọn bộ ca cố ý sai | `bash cong-cu/thu-ca-sai.sh plugin` | **không, chạy trên máy anh** (quá lâu cho mỗi PR) |
| Thử trong Orca đang chạy, key thật | nạp plugin, mở bảng | **không, chạy trên máy anh** (cần Orca đang chạy và key) |
