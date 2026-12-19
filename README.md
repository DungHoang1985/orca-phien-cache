# Phiên & cache (plugin cho Orca)

Mã plugin ở `plugin/`, tiến độ ở `TIEN-DO.md`.

## Kiểm thử

GitHub Actions (`.github/workflows/kiem-thu.yml`, `windows-latest`) chạy khi mở hay cập nhật PR và khi đẩy lên `main`.

| Phần | Lệnh | CI |
|---|---|---|
| Bộ thử plugin | `orca plugin test plugin`, `orca plugin test gd0-tham-do` | có (Orca 1.4.313 tải từ bản phát hành công khai) |
| Kiểm manifest và bảng | `orca plugin check plugin`, `orca plugin check gd0-tham-do` | có |
| Kiểm kiểu | `orca plugin types plugin`, rồi `npm ci --prefix cong-cu/kiem-kieu` và `node cong-cu/kiem-kieu/node_modules/typescript/bin/tsc --noEmit -p cong-cu/kiem-kieu/tsconfig.json` | có |
| Công cụ Python | `python -I -W error::ResourceWarning -m unittest discover -s cong-cu/key-api -p "test_*.py"`, `python -I cong-cu/test_ca_sai_no.py` | có |
| Kiểm nhanh ca cố ý sai | `python -I cong-cu/thu-ca-sai-key-api.py --kiem-doan` | có |
| Trọn bộ ca cố ý sai | `bash cong-cu/thu-ca-sai.sh plugin` | **không, chạy trên máy anh** (quá lâu cho mỗi PR) |
| Thử trong Orca đang chạy, key thật | nạp plugin, mở bảng | **không, chạy trên máy anh** (cần Orca đang chạy và key) |
