# Tự dọn dữ liệu kiểm thử

Ngày kiểm tra: 19/12/2026, Windows, Node 24.22.3.

## Nguồn tồn

`plugin/src/theo-doi.test.ts` tạo `td-*/home/.claude/projects/D--du-an` trong
`taoGoc()`, trước đây không có bước dọn. Hai ca quét lệnh điều phối ghi ba tệp:

| Tệp | Cỡ mẫu tồn đã kiểm tra |
| --- | ---: |
| claude-dp.jsonl | 3.146.288 byte |
| claude-tuong.jsonl | 3.146.026 byte |
| claude-gl.jsonl | 3.146.284 byte |

Mỗi lượt đầy đủ tạo khoảng 9 MiB chỉ từ ba tệp này. Chạy các ca cố ý sai lặp
lại toàn bộ bộ thử làm phần tồn tăng theo số lượt.

Thống kê chỉ đọc tại thời điểm kiểm tra (không theo symlink/junction):

| Nhóm | Thư mục | Tệp | Byte logic |
| --- | ---: | ---: | ---: |
| td- | 36.179 | 190.985 | 5.957.133.965 |
| dt- | 28.360 | 28.360 | 1.559.800 |
| pc- (gồm pc-may-) | 13.759 | 13.778 | 625.507 |
| qt- | 4.699 | 4.743 | 515.141 |
| cm- | 2.463 | 2.463 | 295.560 |
| gd0- | 62 | 194 | 63.230 |
| phien-cache-thu- | 3.079 | 3.083 | 502.529 |

Số đo này là byte logic, riêng `td-` khoảng 5,548 GiB; không xác nhận con số
trên 9 GiB được báo trước đó hay dung lượng phân bổ trên đĩa. Không xóa phần tồn cũ.

## Cách dọn

`plugin/src/thu-muc-tam.ts` tạo thư mục duy nhất rồi đăng ký `TestContext.after`
ngay, trước khi trả đường dẫn cho setup. Mỗi ca giữ danh sách dọn của chính nó;
không dùng danh sách toàn cục hay quét theo tiền tố. `fs.rm` chỉ nhận đúng đường
đã tạo, xóa bản thân symlink/junction, không resolve sang đích lúc dọn. Lỗi dọn
được báo thành lỗi kiểm thử. GĐ0 cũng đăng ký hook ngay sau tạo thư mục.

Tệp worker `sap-nguoi.json` dùng thư mục ngẫu nhiên riêng thay đường chung theo
PID; khôi phục biến môi trường khi hết ca. Worker được dừng trước khi dọn tệp.

Các fixture Python đăng ký `addCleanup`/`addClassCleanup` ngay hoặc dùng
`TemporaryDirectory`; máy giả cũng đóng tiến trình và dọn nếu constructor lỗi.
Credential Manager chỉ dùng mục giả có tên ngẫu nhiên `phien-cache-cong-thu-*`,
không đọc hay sửa khóa thật, kết nối máy giả chỉ tới `127.0.0.1`.
Bộ ca cố ý sai shell giữ bản sao và log trong một vùng riêng, đăng ký bẫy EXIT
trước khi sao chép. Python không nuốt lỗi dọn bản sao nữa.

Hook/finally không bảo đảm chạy nếu tiến trình bị cưỡng bức kết thúc hoặc máy mất
điện. Bản sửa không thêm tác vụ quét xóa tồn để xử lý trường hợp đó.

## Chạy lại và kết quả

- `python -I cong-cu/kiem-don-tam.py --thong-ke`: chỉ đọc thống kê tồn cũ.
- `python -I cong-cu/kiem-don-tam.py`: ba lượt thành công, lỗi setup và lỗi
  assertion có chủ ý; kiểm đồng thời sáu chủ sở hữu, junction lồng và junction
  thay gốc. Mỗi lượt 8 ca đạt, 2 ca lỗi có chủ ý; sau mỗi tiến trình còn
  **0 thư mục, 0 byte**, tệp ngoài nguyên vẹn.
- Thêm `--bash <bash.exe>`: lỗi sao chép setup và lỗi đối chứng shell đều dọn
  hết vùng riêng. CI chạy cả hai ca này.
- Thêm `--orca <orca.exe> --luot 3`: ba lượt plugin **366/366**, GĐ0 **7/7**;
  sau đó hai lượt plugin đồng thời đều **366/366**. Sau mỗi lượt và cặp đồng thời:
  **0 thư mục, 0 byte** trong vùng được cấp riêng, tệp đối chứng ngoài nguyên vẹn.
- Python: 14 ca `Diem6` chạy ngoài sandbox sau khi xác minh mục credential giả;
  7 ca `test_vong1.py`, 5 ca `TestCongTuCaiDat`, 7 ca `test_ca_sai_no.py` đạt.
- `orca plugin check` và `tsc --noEmit` cho cả plugin/GĐ0 đạt.
- Kiểm đoạn cố ý sai: phần lõi **136/136**, Key API **260/260**; không chạy
  toàn bộ hàng trăm biến thể cố ý sai trong đợt này.

Kỹ năng đã dùng: `orca-cli`, `orchestration`; công cụ kiểm thử gốc Orca,
Node/unittest, `cho_may.py`, script đo `cong-cu/kiem-don-tam.py`.
