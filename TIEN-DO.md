# Tiến độ plugin "Phiên & cache" cho Orca

Cập nhật: 17/12/2026 (worker của Thủy Còi, tab Key API Đợt 1). Trước đó: 16/12/2026, khoảng 09:55.
Phiên sau: kiểm lại trạng thái thật trước khi làm tiếp (`git status`, `orca plugin list --json`, `orca plugin test plugin`).

Kỹ năng nên gọi: `orca-plugin-authoring`, `orca-cli`, `orchestration` (khi gọi Codex review).

## Đợt 17/12/2026: tab Key API, Đợt 1 (nhánh `key-api-tab`, task_ac7bf4ef07c9)

Cập nhật 17/12/2026. Phiên sau: kiểm lại trạng thái thật (`git status`, PR trên GitHub, `orca plugin test plugin`, `python -I cong-cu/key-api/test_goi_cong.py`).
Kỹ năng nên gọi: `orca-plugin-authoring` (host-api, testing), `orca-cli`, `orchestration` (Codex review), `agent-skills:security-and-hardening`.

- **Đã làm (mã + phép thử, key giả, máy chủ giả cục bộ):** kho key qua `secrets` (bước 0 `secrets.protection`, khác `os-keyring` thì khóa ghi và không chạy cổng); cổng 127.0.0.1 kiểu OpenAI (`/v1/models`, `/v1/chat/completions`, có SSE); dựng lại phản hồi theo danh sách trắng; một hàm `goiRa` chặn chuyển hướng; trần 8 lần gọi, hạn giờ chung 45 giây, khách ngắt, đồng thời, ngân sách ngày, nghỉ theo phạm vi, xoay ở 90%; tab «Key API»; Khuyến mại mặc định tắt; token cổng qua Credential Manager (Đổi/Thu hồi).
- **Điểm 6 Codex:** xác minh đầu bên kia trên CHÍNH kết nối (bảng TCP theo cặp 4 thành phần, giữ handle, kiểm Orca.exe + cùng SID, tra lại) trong `cong-cu/key-api/goi_cong.py`; OpenCode đi qua trạm chuyển tiếp. Ghi ở THIET-KE.md §6.2.
- **Kiểm:** `orca plugin test plugin` 193/193; `tsc` sạch; `test_goi_cong.py` 12/12; ca cố ý sai Key API 71/71 trượt đúng (`cong-cu/thu-ca-sai-key-api.py`, gọi từ `thu-ca-sai.sh`).
- **Ca cũ của plugin (134 ca trong `thu-ca-sai.sh`):** 133 trượt đúng; 1 ca **hở sẵn trên `main`** (đo 17/12 trên bản sạch `origin/main`): «Worker không ghi tệp sắp nguội» — không phép thử nào chạy `worker.ts` tới bước ghi `sap-nguoi.json`. Không sửa trong PR này (ngoài phạm vi), cần một việc riêng.
- **Lỗi lặp lại đã chặn bằng máy:** `undefined` lọt vào JSON (storage, `plugin.request`) gặp 2 lần → `key-api/json-thuan.ts` + phép kiểm tĩnh cấm ghi storage/gọi worker trực tiếp.
- **Chưa kiểm (bước 0 trên Orca thật, cần anh cho nạp bản dev):** `secrets.protection` thật và lưu/đọc qua khởi động lại; `listen`/`fetch` trong worker; `contributionId` thật của panel (trong `orca plugin check` là `panel`, nên tab báo `not_permitted` ở đó; sai thì tab bị khóa, an toàn); tải lại/tắt plugin giải phóng cổng; ghi Credential Manager từ worker thật. Chưa thử key thật, chưa thử OpenCode thật.

## Đợt 16/12/2026: làm cho xong plugin (xem `HOAN-THIEN-KET-QUA.md`)

Nhánh `gd5-hoan-thien` (nối tiếp `gd4-dat-ten-lam-am`), đã gộp vào `main`.

- **Lỗi nạp bảng:** đã sửa (bảng kéo theo `node:` qua `lam-am.ts`); có máy chặn. Bảng thật nạp được, ảnh `plugin/.orca/shots/that-cong-tac.png`.
- **Dừng giữa việc:** thử thật 5/5 đạt; ca anh bấm dừng thì plugin tự chặn (Claude, Codex).
- **Hộp xin quyền trên Orca thật:** tạo được; Orca báo `blocked`, plugin không gửi, tin gửi tay bị xếp hàng. Phép thử 4 đạt.
- **Phiên điều phối:** plugin tự nhận ra (agent tự chạy lệnh giao việc của Orca), tự tắt và không cho bật. Quét cả tệp một lần (theo Codex review).
- **Công tắc làm ấm trên từng dòng bảng tổng**, khóa thì có lý do ngay cạnh.
- **Báo sắp nguội 10 phút:** dòng nền đỏ, thanh trạng thái đỏ. Hết hạn ghi "đã nguội".
- **Lối cho Thủy Còi** (mục dưới).
- **Gộp `main` (09:34–09:53):** chuỗi gd0 → gd1 → gd2 → gd3 → gd4 → gd5 gộp tiến thẳng (fast-forward) theo thứ tự. Kiểm từng bước trên worktree tạm:

  | Bước | Phép kiểm | Ca cố ý sai trượt đúng |
  |---|---|---|
  | gd0 | 7/7 (plugin thăm dò) | chưa có bộ ca |
  | gd1 | 25/25 | 22/22 |
  | gd2 | 33/33 | 34/34 |
  | gd3 | 40/40 | 43/43 |
  | gd4 | 79/79 | 83/83 |
  | gd5 | 109/109 | 128/128 |

  Codex review một vòng trước khi gộp: DUYỆT sau 2 lần sửa (`HOAN-THIEN-KET-QUA.md` mục 6). `main` = `0369fb5`, đã đẩy GitHub.
- **Nạp lại từ `main` (09:53):** thư mục `D:\orca-phien-cache` chuyển sang `main`, `orca plugin dev reload plugin`: đang chạy, không đòi duyệt lại, quyền không đổi (`agent:read`, `workspace:read`, `storage:own`, `settings:own`). Bảng mở không lỗi (ảnh `plugin/.orca/shots/that-main.png`, `errors: []`).

### Bật làm ấm cho dự án (dòng quy tắc `[phien-cache]`)

- **ky-mon-don-giap:** commit `293efa5` trên nhánh tại máy `phien-cache-quy-tac` (gốc `main` 57da777), có tệp PR tại máy `bao-cao/pr-may/phien-cache-quy-tac.md`; 133 phép kiểm có đọc `CLAUDE.md`/`AGENTS.md` đạt. **Chưa gộp `main`, không đẩy:** lúc làm, agent `ky-mon-don-giap #11` đang chạy trên `main` ở thư mục chính, và quy trình của dự án gộp `main` qua Codex. Gộp xong thì phiên ở thư mục chính bật được làm ấm.
- **he-thong-phap-ly-bds/ma-nguon:** PR nháp #13 (nhánh `phien-cache-quy-tac`, commit `d34b932`, base `main`) theo mẫu PR của dự án. Chưa chạy cổng nhanh: tệp cổng chạy ở thư mục chính, nơi đang có agent làm việc. Thủy Còi lo Codex, Duet và gộp.
- Plugin chỉ cho bật làm ấm khi thư mục workspace của phiên có dòng quy tắc; worktree của hai dự án sẽ có khi tách từ `main` sau lúc gộp.

### Lối cho Thủy Còi: bật/tắt làm ấm, theo dõi sắp nguội

Plugin đang nạp dạng phát triển (`dev`) từ `D:\orca-phien-cache\plugin`, nên gọi bằng `orca plugin dev request`.

1. **Danh sách phiên** (`phien.may`):

   ```
   orca plugin dev request local.phien-cache phien.may --json
   ```

   Kết quả ở `result.result`, mỗi phiên một mục. **Từ 16/12/2026 (nhánh `an-phien-nguoi-lau`):** phiên đã nguội quá 60 phút (tính từ `hetLuc`) thì không có trong danh sách (cả bảng, thanh trạng thái, `phien.ds`, `lamAm.ds`, và `soPhienTheoDoi` của tệp sắp nguội); có tin mới thì cache ấm lại và phiên hiện lại. Chỉ ẩn, plugin vẫn theo dõi (luật làm ấm không đổi):
   - `sessionId`: id gốc của agent (dùng để bật/tắt);
   - `idOrca`: id phiên chat Orca (null nếu plugin chưa thấy sự kiện của phiên);
   - `duAn`, `workspace`, `agent` (`claude` / `codex` / `antigravity`);
   - `trangThai`: `working` / `waiting` / `blocked` / `done`;
   - `tinhTrang`: `theo-doi`, hoặc lý do không có số;
   - `phutCon`: phút còn lại tới lúc nguội, làm tròn xuống; 0 là đã nguội; null là không biết;
   - `hetLuc` (ms), `uocLuong` (hạn ước lượng, Codex/Antigravity), `sapNguoi`, `daNguoi`;
   - `lamAm`: đang bật làm ấm;
   - `khoa`, `khoaLyDo`: không bật được và vì sao.

2. **Bật / tắt làm ấm** (`lamAm.dat`):

   ```
   orca plugin dev request local.phien-cache lamAm.dat --data "{\"sessionId\":\"<sessionId>\",\"bat\":true}" --json
   ```

   - `bat: false` để tắt; tắt luôn được.
   - Trả `{ ok, lyDo? }`. Bật không được thì `lyDo` nói vì sao, cùng câu với `khoaLyDo`.
   - Điều kiện an toàn giữ nguyên: dự án phải có dòng quy tắc `[phien-cache]`, tối đa 4 tin mỗi lần bật, tự tắt sau 2 giờ nghỉ hay khi trượt cache, không cho phiên điều phối.

3. **Tệp sắp nguội** `%LOCALAPPDATA%\phien-cache\sap-nguoi.json`:
   - ghi trọn mỗi phút, và ngay khi danh sách sắp nguội đổi;
   - đọc không tốn token, không cần gọi Orca.

   ```
   { "phienBan": 1, "capNhat": "<ISO>", "capNhatMs": <ms>, "nguongPhut": 10,
     "soPhienTheoDoi": <n>, "soSapNguoi": <n>, "sapNguoi": [ <mục như phien.may>, … ] }
   ```

   - `sapNguoi` chỉ gồm phiên còn tới 10 phút (Claude cache 5 phút: 2 phút), phiên nguội sớm nhất lên đầu.
   - `capNhat` cũ hơn 2 phút nghĩa là worker không chạy (Orca tắt, plugin tắt).

## Đã làm (trước 16/12)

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

## Chưa kiểm (xem lại 16/12, chi tiết ở `HOAN-THIEN-KET-QUA.md` mục 4)

- `/clear` thật của Claude: không kiểm được bằng máy (phải bấm trên giao diện).
- Codex: `cache_write` có nằm trong `input` không: không kiểm được, mọi sự kiện thật vẫn bằng 0 (đo lại 421 sự kiện).
- Antigravity: `CHECKPOINT` có phải một lần gọi model: nhật ký không có trường nào cho biết.
- Claude: tổng chưa đối chiếu với `/cost`: `/cost` chỉ chạy trên giao diện.
- Nén hội thoại (`isPaused`) chưa suy từ nhật ký; đổi model đã có luật.
- Chưa có bảng giá theo model.
- Ca anh bấm dừng giữa lượt: không tạo được bằng máy; plugin tự chặn theo dấu trong nhật ký (Claude, Codex). Antigravity chưa thấy dấu dừng.
- Bộ ảnh dữ liệu giả 10 trạng thái chưa chụp lại: `shot --scenario` đòi thu nhỏ cửa sổ Orca. Đã chụp bảng thật bằng `orca plugin shot local.phien-cache`, không bật cửa sổ.

## Còn mở trong Orca

- Ba tab thử (Codex, Antigravity, Claude) trong workspace `gd1-bo-doc`; mười tab thử ở `thu-lam-am` (đã dừng). CLI không có lệnh đóng tab chat: anh hoặc Thủy Còi đóng tay.
- **Mới 16/12:** tab Claude thử `50a1d4e1` ở `thu-lam-am` đang mở hộp xin quyền cho lệnh vô hại `echo phien-cache-thu-quyen`, có một tin làm ấm trong hàng đợi. Đóng tay được. Luật `ask` thử nằm ở `thu-lam-am\.claude\settings.local.json` (chỉ cho lệnh `echo` đó).
- Tab Codex reviewer (`structworker_defd1636…`) đã xong việc.

## Bài học (đã chặn bằng máy)

- Ca cố ý sai sửa thẳng thư mục dùng chung làm reviewer chạy kiểm ra kết quả sai. Đã chặn: `cong-cu/thu-ca-sai.sh` luôn chạy trên bản sao tạm.
- Phép kiểm "đạt ngay lần đầu" chưa chứng minh gì. Mỗi nhánh mã quan trọng phải có ca cố ý sai trong `thu-ca-sai.sh`.
- **16/12:** bảng kéo theo `node:` thì không nạp, mà `plugin test`/`check` không bắt được. Đã chặn: phép kiểm dò đồ thị nhập của `panel.tsx`.
- **16/12:** ca cố ý sai cũ hỏng âm thầm khi mã đổi (báo "HỞ" mà thật ra không tìm thấy đoạn cần đổi). Đã chặn: `thu-ca-sai.sh` báo riêng "CA HỎNG", trả mã lỗi.
- **16/12:** phép kiểm dựng worker ghi đè tệp thật `sap-nguoi.json`. Đã chặn: phép kiểm dò tĩnh mọi tệp kiểm dựng worker phải chỉ tệp thử.

## Bước tiếp

- Hai dự án thật chưa bật được làm ấm cho tới khi dòng quy tắc vào nhánh mà agent đang chạy (xem mục "Bật làm ấm cho dự án").
- Khi muốn: bảng giá theo model (chi phí $), chụp lại bộ ảnh dữ liệu giả lúc anh không dùng Orca.
