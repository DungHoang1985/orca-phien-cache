# Tiến độ plugin "Phiên & cache" cho Orca

## Bàn giao D2 ngày 22/12/2026 · Cảnh báo cache

- Claude dùng chung ngưỡng 10 phút (2 phút với TTL 5 phút). Trang tổng nêu lượng token cần ghi lại, dùng lời ước lượng cho Codex và Antigravity. Chi tiết Claude chỉ nhắc giữ cache khi cần cảnh báo.
- Đếm riêng nhóm còn ấm ít phút. Lịch chờ duyệt vẫn cần chú ý. Tách kiểm thử hành vi gửi tin và kho treo, sửa hàng đợi 402 và nhận diện cặp đã gọi được. Ca SSE từng chạm thời hạn socket 5 giây có thời hạn riêng 15 giây, giữ nguyên khẳng định.
- Hạn mức Codex hết hạn chuyển xám và bỏ số cũ. Cửa sổ còn hiệu lực ghi giờ đo nếu có.
- Kiểm bằng GitHub Actions trên PR #27. Dữ liệu giả cho ảnh 360 px nằm ở `panel.check.ts`, hai kịch bản `binh-thuong` và `chi-tiet`.

## Bàn giao D1 ngày 22/12/2026 · Ngừng tự làm ấm

- Đã gỡ luật, lệnh, công tắc, đường gửi tin và bước quét toàn bộ nhật ký tìm lệnh giao việc. Đóng các khoản nợ làm ấm của PR #21, #22 và #24 vì mã liên quan đã gỡ.
- Khi khởi động, worker dọn bảng công tắc cũ nếu còn dữ liệu. Hai bảng id giữ khóa cũ. Chỉ trả id chat sau khi có sự kiện xác minh trong lần chạy hiện tại và hai chiều còn khớp.
- Giữ cảnh báo, thanh trạng thái, nhận diện lịch, tệp `sap-nguoi.json` và giao thức máy phiên bản 1. Máy luôn nhận `lamAm=false`, `khoa=true` và lý do đã ngừng.
- Bộ ca cố ý sai lõi chuyển từ 216 xuống 137, giữ ca bảng id và lịch. Kiểm tra trên GitHub Actions theo SHA của PR nháp. D2 xử lý lời khuyên `warm` và các cờ còn lại trong bộ đọc.

Cập nhật: 19/12/2026 13:41 (PR #8 đã gộp và nạp). Trước đó: 18/12/2026 ~23:40 (PR #7 đã gộp và nạp).
Phiên sau: kiểm lại trạng thái thật trước khi làm tiếp (`git status`, `orca plugin list --json`, `orca plugin test plugin`).

Kỹ năng nên gọi: `orca-plugin-authoring`, `orca-cli`, `orchestration` (khi gọi Codex review).

## Nợ giai đoạn

### PR #21 · Item 50 (học claude-dashboard: expires_at, resolveContextBasis, hạn mức Codex cục bộ) · 21/12/2026

Nguồn của một điểm VỪA và bốn điểm NHẸ dưới đây là báo cáo kiểm mù Duet vòng 1
(`kq-duet-kiem-mu-phien-cache-3-0f4a404.md`, lưu nội bộ). Duet đã gọi `security-review`
trên diff `49d5c03..0f4a404` (0 phát hiện đạt ngưỡng 8/10) và duyệt
`0f4a40427a640b612b9e3fa1ed4389166ef53253` (CI xanh 20/20, đột biến 6/10 bị bắt).
Số dòng tính theo bản `0f4a404`.

1. **[Đã đóng]** Mã hẹn gửi lặp đã gỡ ở D1.
2. **[NHẸ]** Khi chỉ có `expires_at`, `tu-phien.ts` mặc định TTL một giờ. Chức năng làm ấm đã ngừng nên giả định này không còn kích hoạt gửi tin.
3. **[D2]** Đã gỡ luật cũ. Bổ sung kiểm tra ưu tiên hạn mức Codex và bỏ hạn cache cũ hơn bước cuối.
4. **Giới hạn đã biết** — `CLAUDE_CODE_AUTO_COMPACT_WINDOW` lấy từ môi trường Orca, có thể khác phiên Claude.
5. **Giới hạn mẫu** — Hai mẫu Claude thiếu `expires_at`, `context_window`. Mẫu Codex thiếu `rate_limits`. Chưa có bằng chứng từ nhật ký thật. Đóng item 50, chờ mẫu thật đã ẩn dữ liệu trước khi mở rộng bộ đọc.
6. **[NHẸ] `cong-cu/thu-ca-sai-key-api.py` — ca «hủy theo req close không kiểm req.complete» (nhóm 1/12)** — Ghi nhận ở PR #21 run `50822914227` (21/12/2026) bị `qua_gio` 180 s (chạy lại CI thì xanh). Cần tìm nguyên nhân gốc hoặc ổn định thời gian chờ của ca này khi có dịp.

### PR #19 · Key API (bật quét tin khuyến mại ngay trong tab Miễn phí và Nâng cao) · 21/12/2026

Nguồn của ba điểm NHẸ dưới đây là báo cáo kiểm mù Duet vòng 1
(`kq-duet-kiem-mu-dot-1-97d8f7a.md`, phần PR #19, lưu nội bộ). Duet đã gọi `security-review`
trên diff `b6d4105..9c2a282` (0 phát hiện đạt ngưỡng 8/10) và duyệt
`9c2a282d5f4607873cdbd7a8bceb7d6736726073` (CI xanh 20/20, đột biến Duet tự thêm 1/7 bị bắt).
Số dòng tính theo bản `9c2a282`.

1. **[NHẸ] `plugin/src/key-api/worker-key.ts:956`** — Bỏ điều kiện `!loc.watchLoi` không phép thử nào bắt, bảng sẽ báo «danh sách trang xấu đã xác minh» dù chưa xác minh. Hướng xử lý: thêm ca có `watchLoi`, kiểm câu thông báo.
2. **[NHẸ] `plugin/src/key-api/worker-key.ts:944–945, 955`** — Hai nhánh lỗi (`cai_dat_loi`, quét lỗi sau khi bật) không có phép thử. Hướng xử lý: thêm một ca cho mỗi nhánh.
3. **[NHẸ] `plugin/src/key-api/panel.tsx` (`doiBatKm`, `MucTin`)** — Chốt chống bấm hai lần (`if (read(dangQuetKm)) return`, `disabled={dang}`, khóa nút «Kiểm ngay») không có phép thử, 3 đột biến sống. Hướng xử lý: thêm phép thử bấm khi đang quét.

### PR #20 · Item 59 (không báo sắp nguội cho phiên done và cuộc chạy lịch tự động) · 21/12/2026

Nguồn của hai điểm VỪA và bốn điểm NHẸ dưới đây là báo cáo kiểm mù Duet vòng 1
(`kq-duet-kiem-mu-phien-cache-2-15c61d7.md`, lưu nội bộ). Duet đã gọi `security-review`
(0 phát hiện đạt ngưỡng 8/10) và duyệt `15c61d7bc33c2720f2012e7aa50ef6bf30b170fc` (CI xanh 20/20).
Số dòng tính theo bản `15c61d7`.

1. **[VỪA · ưu tiên trả trong PR kế tiếp] `plugin/src/panel.tsx:144–145`** — `canChuY` đang bỏ cả phiên lịch tự động ở trạng thái «chờ anh»/«chờ duyệt» (`waiting`/`blocked`) khỏi khung «N phiên cần chú ý» và viền vàng. Đây là thay đổi ngoài phạm vi Item 59 (chỉ yêu cầu bỏ báo «sắp nguội»); lịch tự động kẹt chờ duyệt quyền sẽ không còn được nhắc. Hướng xử lý: chỉ bỏ phần «sắp nguội» (`baoDong`), giữ `waiting`/`blocked` trong `canChuY`.
2. **[VỪA] `plugin/src/panel.tsx:112`, `plugin/src/theo-doi.ts:472`** — Phiên `done` hoặc lịch tự động có cache ở mức `low` đang hiện nhãn xanh «cache ấm» và cộng vào số «ấm» trên thanh trạng thái, dễ gây hiểu nhầm cache còn lâu nếu quay lại nhắn tiếp. Hướng xử lý: dùng nhãn trung tính (kiểu «sắp nguội (không cần nhắn)») và tách bộ đếm riêng.
3. **[NHẸ] `plugin/src/theo-doi.ts:165–170`** — Khớp lịch tự động theo `terminalId`/`paneKey` trong 100 cuộc chạy gần nhất; nếu Orca tái sử dụng mã cho phiên người dùng mở tay thì phiên đó có thể mất cảnh báo; nhánh khớp theo `paneKey` chưa có phép thử canh. Hướng xử lý: ưu tiên `chatSessionId`, chỉ dùng `terminalId`/`paneKey` khi cuộc chạy còn đang chạy, bổ sung phép thử.
4. **[NHẸ] `plugin/src/theo-doi.ts:384–385`** — Lọc lời khuyên «Gửi tin trước …» trong trang chi tiết bằng so tiền tố câu chữ, dễ mất tác dụng nếu đổi câu trong `core/insights.ts:188`, chưa có phép thử canh. Hướng xử lý: lọc theo mã hành động và bổ sung phép thử.
5. **[NHẸ] `plugin/src/worker.ts:84–89`, `plugin/src/theo-doi.ts:257–260`** — Đường nối mã chat trong `worker.ts` và giãn cách 60 giây (`DOC_LICH_MOI_MS`) chưa có phép thử canh. Hướng xử lý: thêm phép thử «hai lần làm mới trong 60 giây chỉ hỏi một lần» và phép thử nối dây trong worker.
6. **[NHẸ] Thân và tài liệu PR #20** — Lúc kiểm mù còn thiếu «Tiêu chí kiểm», «Kết quả cổng», lượt `[CODEX-REVIEW]` và tài liệu thiết kế cho Item 59. Đã bổ sung hai mục vào thân PR #20; phần tài liệu Item 59 bổ sung ở đợt sau.

### PR #18 · Key API và worker Orca trên Windows · 21/12/2026

Nguồn của năm điểm NHẸ dưới đây là báo cáo kiểm mù Duet vòng 1
(`kq-duet-kiem-mu-goi-cong-d9a86f4.md`, lưu nội bộ). Duet đã gọi `security-review` và duyệt
`d9a86f444d4148908ded9ab527f9e04460eedbcc`. Số dòng tính theo bản này.

1. **`cong-cu/key-api/goi_cong.py:201–211`** — Máy chuyển thư mục qua junction, symlink hoặc ổ mạng có thể bị từ chối với lỗi chung `khong_phai_orca`, kể cả khi chạy Orca.exe trực tiếp. Nên tách mã lỗi và ghi điều kiện về ổ đĩa, đường dẫn trong `CACH-DUNG.md`. Máy thử đã qua bước này.
2. **`cong-cu/key-api/goi_cong.py:453`** — Trạm OpenCode có thể đóng kết nối nếu bước xác minh ném ngoại lệ ngoài `KhongXacMinh` và `OSError`, chẳng hạn khi Python quá cũ chưa hỗ trợ `realpath(strict=True)`. Nên quy định Python từ 3.11 hoặc trả HTTP 502 cho các lỗi xác minh còn lại.
3. **`cong-cu/key-api/test_goi_cong.py:146–247`** — Phép thử giả lập quan hệ cha con chưa phát hiện thay đổi cách Orca khởi chạy worker. Đã ghi lần đo thực tế dưới đây. Có thể bổ sung phép thử Windows tạo tiến trình con thật, kể cả khi cha đã thoát.
4. **`cong-cu/key-api/goi_cong.py:262`** — Chưa có ca riêng cho trường hợp danh sách cho phép chứa chính đường dẫn runtime. Nên thử truyền đường dẫn này với cha sai và thêm ca cố ý bỏ điều kiện kiểm tên tệp.
5. **Thân và trạng thái PR #18** — Lúc kiểm mù còn thiếu hai mục «Tiêu chí kiểm», «Kết quả cổng» và lượt `[CODEX-REVIEW]`. Bổ sung hai mục trong đợt này, giữ PR nháp và chờ soát trước khi chuyển trạng thái.

**Đo thật trên Windows.** Chủ cổng 3101 là `%APPDATA%\orca\runtime\bun-aot\1.4.315\orca-runtime.exe`
(PID 24616, không có chữ ký), cha trực tiếp là `%LOCALAPPDATA%\Programs\orca\Orca.exe` (PID 6348, chữ ký hợp lệ).
Lần gọi trong worktree với câu hỏi 17 nhân 23 qua được xác minh, nhận HTTP 400
(`yeu_cau_sai`, OpenRouter). Thủy Còi thử riêng bản `d9a86f4` và xác nhận
`openrouter/nvidia/nemotron-3.5-super-vl:free` trả HTTP 200 trong 2 giây.

## BÀN GIAO 21/12/2026 (trưa) — PR #17: sửa UX kho khóa (781f485) và 2 NHẸ kiểm mù Duet
Viết 21/12/2026. Phiên sau: kiểm lại trạng thái thật (`git log -3`, `gh pr checks 17`) trước khi làm tiếp. Kỹ năng nên gọi: `orca-cli`, `orchestration`.
- **Commit `781f485` (sửa UX kho khóa bước 1/3 & 2/3, CI 20/20 xanh tại run `50718680933`):**
  - `plugin/src/key-api/panel.tsx`: khi kho bí mật bị khóa (`khoaKho`), vô hiệu mọi nút chọn nhà ở bước 1 (`DongNha`: cả 3 nút «Nên chọn» lẫn toàn bộ «Các nhà khác») và nút «Đã chép key, sang bước dán» ở bước 2; nhóm «Nên chọn» chuyển từ `variant="solid" tone="accent"` sang `variant="outline"` khi vô hiệu để đồng nhất kiểu nút xám mờ sẵn có (lưu ý `Button` của Orca chỉ nhận `disabled?: boolean`, không có `aria-disabled`); giữ nguyên Callout «Tạm chưa thêm được key»; đồng bộ dự phòng `khoaKho = khoaKho ?? read(congAtom)?.khoa ?? null` trong `ThemKey` giống `cauTong` và `kiemNhanh`.
  - Phép thử (`plugin/src/key-api/panel.test.tsx`): cập nhật phép thử «kho bị khóa: bảng hiện lý do, nút Thêm và Đổi token bị tắt» và thêm phép thử «kho bị khóa (bước 1 & 2)» (kiểm bước 1 «Nên chọn» + «Các nhà khác» đều `disabled` & `variant="outline"`, bước 2 nút sang bước dán `disabled`, kèm đối chứng kho mở thì bật & giữ `solid`).
  - Ca cố ý sai (`cong-cu/thu-ca-sai-key-api.py`, `cong-cu/ca-sai-mong.json`): thêm `b3-23` (bước 1 nút chọn nhà còn bật), `b3-24` (bước 1 nhóm «Nên chọn» còn `solid`), `b3-25` (bước 2 nút sang bước dán còn bật); kiểm hẹp `b3-9|b3-15|b3-23|b3-24|b3-25` đạt đối chứng + 5/5 `bat_dung`.
  - Ảnh thật chụp lại: `thiet-ke/key-api-ux/anh-that-buoc3/key-loi-kho-360.png` (chụp qua `cong-cu/canh-chup-anh-key-api.py`, kiểm bằng mắt: nút chọn nhà đã xám mờ `outline` disabled, rõ tương phản).
- **Sửa 2 NHẸ của kiểm mù Duet tại `781f485` (báo cáo `%LOCALAPPDATA%/thuy-coi/giao-viec/kq-duet-kiem-mu-pr17-781f485.md`, KẾT LUẬN: DUYỆT):**
  - NHẸ 1 (`panel.tsx:923` nhánh dự phòng `khoaKho = khoaKho ?? read(congAtom)?.khoa ?? null`): giữ nhánh dự phòng để `ThemKey` đồng nhất với `cauTong`/`kiemNhanh` khi `key.ds` lỗi lúc tải lại còn `cong.trangThai` báo kho khóa; thêm phép thử canh trong `plugin/src/key-api/panel.test.tsx` (kèm đối chứng kho mở) và ca cố ý sai `b3-26` trong `cong-cu/thu-ca-sai-key-api.py` + `cong-cu/ca-sai-mong.json` (bỏ dòng dự phòng thì phép thử trượt đúng).
  - NHẸ 2 (ghi đủ phép thử, ca cố ý sai `b3-23..25`, ảnh chụp lại của `781f485`): ghi bổ sung tại mục này, không sửa lịch sử/không force-push; commit mới kèm `Co-Authored-By: Gemini <noreply@google.com>`.
- Còn lại: CI xanh đúng SHA mới; không gộp PR, không bình luận PR.

## BÀN GIAO 21/12/2026 (sau) — PR #17: 2 NHẸ Helium tại 18b706b + chụp ảnh duyệt (task_ef17060b80ab)
Viết 21/12/2026. Phiên sau: kiểm lại trạng thái thật (`git log -3`, `gh pr checks 17`) trước khi làm tiếp. Kỹ năng nên gọi: orchestration, ux-ui-audit (khi soát ảnh).
- `gop_py`: tệp thoát lỗi chỉ coi `FAILED (…)` là tổng kết (in `OK` rồi chết lạ vẫn là tệp chết); mẫu tự kiểm + `GopPy.test_in_ok_roi_chet_la_van_la_tep_chet`; đã kiểm regex cũ làm mẫu tự kiểm báo sai.
- noi-nhan: phép thử «#1 đang chờ, cổng 401, #2» chờ #2 xong rồi mới thả #1 (thứ tự cố định); bản sai dùng chung thì thả #1 trong `finally` (nn-104 không treo).
- CI a6a2fb9 xanh 20/20 (run 50664111319).
- ẢNH CHƯA CHỤP (Thủy Còi cho để lượt sau): `orca plugin shot --scenario` vẽ bên trong cửa sổ Orca nên CHỈ chạy khi cửa sổ Orca đang THU NHỎ (cửa sổ hiện thì từ chối: «needs the window hidden or minimized»); Orca chỉ chạy một bản nên không dùng được desktop riêng. Không tự thu nhỏ cửa sổ của anh. Đã canh 30 phút (chỉ đọc) mà cửa sổ không thu nhỏ lần nào.
- CÁCH CHỤP LƯỢT SAU: nhờ Thủy Còi xin anh Dũng thu nhỏ Orca và để yên ~5 phút, rồi chạy
  `python -I cong-cu/canh-chup-anh-key-api.py thiet-ke/key-api-ux/anh-that-buoc3 --phut 30`
  (chỉ đọc trạng thái cửa sổ 20 giây/lần; thu nhỏ thì chụp các ảnh còn thiếu qua `chup-anh-key-api.py`, mỗi ảnh qua `kiem_anh_that.py`; cửa sổ hiện lại thì chờ). Bộ 15 kịch bản mặc định: key:360, key:720, key-xanh:360, key-rong:360, key-rong:720, key-loi-kho:360, them-2:360, them-2:720, them-2-mistral:360, them-3:360, them-3:720, them-3-cf:360, opencode:360, nang-cao:360, km:360. Xong thì MỞ XEM từng ảnh (ux-ui-audit), sửa README.md cạnh ảnh, commit, đính ảnh vào PR #17 (bình luận) và cập nhật thân PR tóm tắt các lượt kiểm mù đã đạt.
- Còn lại: chụp ảnh như trên; không gộp PR.

## BÀN GIAO 21/12/2026 — PR #17: các NHẸ của xác nhận hẹp Neon + Helium tại e4376f9 (cả hai ĐẠT) (task_864a9e55acf0)
Viết 21/12/2026. Phiên sau: kiểm lại trạng thái thật (`git log -3`, `gh pr checks 17` đúng SHA đầu nhánh) trước khi làm tiếp. Kỹ năng nên gọi: orchestration.
- Lời từ chối của lượt thử cũ (cổng không áp) → `luot_het`, không báo đổi (Helium 1 = Neon). Ca nn-111; phép thử kiểm kết quả #1 về muộn.
- Thử đạt bị lần từ chối mới hơn chặn (`vua_bi_tu_choi`) → không ghi «đã xác thực» (Helium 2). Ca nn-112.
- Khởi động đầu đi qua chuỗi `khoiDongLai(false)` (Helium 3); móc phép thử `tc.khiTaoCong` để kiểm không còn cổng mồ côi và tự đóng khi trượt (bản đầu của phép thử làm tiến trình treo 180 s). Ca nn-110.
- Công cụ ca cố ý sai: `gop_py` gộp hai tệp thử Python có dòng ngăn, tệp chết lạ (không tổng kết) → dấu `LOI_TEP_THU_CHET` → lỗi công cụ (Helium 4); mẫu tự kiểm trong `tu_kiem` + `GopPy` trong test_ca_sai_no.py (có đối chứng cách gộp cũ).
- Neo lại p11-7, nn-76, nn-101. Chạy nhanh 400/400, tsc sạch.
- Còn lại: CI xanh đúng SHA; không gộp PR.

## BÀN GIAO 20/12/2026 (đêm) — PR #17: 2 VỪA kiểm mù Antigravity tại 86ad746 + 1 NHẸ Duet (task_3b61eca785fc)
Viết 20/12/2026 (đêm). Phiên sau: kiểm lại trạng thái thật (`git log -3`, `gh pr checks 17` đúng SHA đầu nhánh) trước khi làm tiếp. Kỹ năng nên gọi: orchestration, security-review, phản biện Opus chỉ đọc.
- Đầu vào: `%LOCALAPPDATA%/thuy-coi/giao-viec/kq-antigravity-xac-nhan-7-pr17.md` (CHƯA ĐẠT, 2 VỪA), `kq-duet-pr17-l7.md` (DUYỆT, 1 NHẸ).
- VỪA 1: «Thử key» dùng chung lượt đang gửi chỉ khi lượt đó còn mới hơn lần bị từ chối gần nhất (`Cong.moiHon` công khai, `so` lấy ở `key.thu` và lưu trong `dangThu`); cổng nhớ kết quả thử mới nhất đã áp (`thuSo = {so, dat}`): kết quả thử cũ hơn không đổi gì (lời từ chối cũ không đè lần thử đạt mới; thử đạt cũ sau lần thử 401 mới không báo đạt). Ca nn-104, nn-105, nn-108.
- VỪA 2: `lyDoHet` coi ảnh chụp KHÔNG có cổng là hết lượt (khoảng trống lúc khởi động lại cổng); `khoiDongLai` chạy nối tiếp. Ca nn-106; neo lại v1-5, nn-38, nn-55, nn-57.
- NHẸ Duet: phép thử đơn vị `ghiTuChoi` ở nhánh thử bị từ chối (nghi-loi-key.test.ts), ca nn-107.
- Chạy nhanh: 398/398; tsc sạch; 5 ca mới trượt đúng. Lưu ý: đừng sửa tệp khi công cụ ca cố ý sai đang chạy (đối chứng từng QUÁ GIỜ lúc đó).
- CI 113e48b: nhóm 3, 4 hỏng — xh-9h, lb-4 QUÁ GIỜ (bản đổi làm `key.thu`/`key.them` hỏng thì các phép thử mới chờ máy giả 15 giây mỗi lần, cộng lại quá 180 giây: thêm `themGroqChac` trượt ngay, rút chờ của `mayHaiDuong`); ca py RST «lỗi công cụ» lần ba — gốc ở công cụ: chỉ chạy test_vong1.py khi test_goi_cong.py đạt, nên phép thử RST tất định không được chạy khi tệp đầu có ngoại lệ RST theo thời điểm; nay luôn chạy cả hai tệp, gộp đầu ra (14 ca py chạy lại: không HỞ, không lỗi công cụ).
- CI 3590c45: nhóm 5 đối chứng hỏng ở phép thử mô hình nghi-loi-key (1 chuỗi lệch, máy đạt): `keyGia()` ngẫu nhiên đôi khi bắt đầu bằng `AIza` (tiền tố Google), cổng chặn key Groq — lần hai cùng loại (lb-17). Chặn: key giả luôn bắt đầu bằng `q`; phép kiểm tĩnh + ca nn-109.
- Còn lại: CI xanh đúng SHA; không gộp PR.

## BÀN GIAO 20/12/2026 ~22:00 — PR #17 lần 7: sửa gộp Codex lần 6 + Antigravity + Duet (task_c2cc7beb8722)
Viết 20/12/2026 ~22:00. Phiên sau: kiểm lại trạng thái thật (`git log -3`, `gh pr checks 17` đúng SHA đầu nhánh) trước khi làm tiếp. Kỹ năng nên gọi: orchestration, security-review, phản biện Opus chỉ đọc.
- Lời giao `%LOCALAPPDATA%/thuy-coi/giao-viec/sua-pr17-lan7-gop.md`; đầu vào `kq-codex-xac-nhan-hep-6-pr17.md`, `goi-y-ngoai/kq-antigravity-key-api.md`, `goi-y-ngoai/kq-duet-key-api.md`, tin Thủy Còi (Duet lượt cuối: 1 VỪA + 2 NHẸ).
- Sửa theo LOẠI (docs/PHUONG-AN-NOI-NHAN-KEY.md §10 mục 4): hình dạng lệnh kiểm lúc chạy (`xu(..., hinh)`, `lenh_sai`); `doiTrangThai(ids, f)` cho tắt/bật/xóa/giới hạn ngày/xác nhận nơi nhận (phép kiểm tĩnh); một điều kiện `lyDoHet` (có so đối tượng cổng); «Thử key» chụp và bắt đầu gửi trong cùng lượt hàng đợi; cổng đánh số lần gửi (`moc`, `tuChoiSo`, `moiHon`) để thử đạt cũ không xóa lần từ chối mới hơn; đọc trọn thân mới xét; phân loại từ chối cùng hàm với cổng (`nha_chan` cho 403/400 chưa rõ); bảng gắn id vào kết quả bước 3, `tai()` đánh số; `hanGio` cho mọi `this.secrets.*` (phép kiểm tĩnh).
- Đã thử rồi bỏ: cho lượt cổng thành công cũ KHÔNG đếm lại bậc sau lần từ chối mới hơn — trái thiết kế `vua_duoc` (PR #9), làm trượt 2 phép thử mô hình ở nghi-loi-key.test.ts; hoàn lại.
- Ca cố ý sai: neo lại 17 ca (xh-9j, lb-14, p11-5, p11-7, nn-38, nn-55..57, nn-70, nn-72, nn-76..81, nn-84); thêm nn-85..88, nn-90..98.
- Lỗi gặp: sửa tệp bằng Python trên Windows ghi CRLF — phép kiểm LF có sẵn đã bắt (không cần chặn thêm); từ nay ghi với `newline=''`.
- security-review (tác tử Opus chỉ đọc): không lỗ hổng đạt ngưỡng 8/10. Phản biện Opus chỉ đọc: SỬA, 0 NẶNG/VỪA, 9 NHẸ — đã sửa hết: câu `luot_het` nêu đủ lý do; `CAU_NHA_CHAN` bỏ «vẫn bật»; thử đạt cũ trả `vua_bi_tu_choi` (không nói ĐẠT); `key.xacNhanNoiNhan` có hình dạng (trường tùy chọn `tuyChon`) + phép kiểm tĩnh «xu có doiTrangThai phải có hình dạng»; phân loại cùng thứ tự với cổng (402 trước); `doiToken` lỗi ghi thì xóa token ghi muộn; phép thử khóa nút «Thử key»; chú thích. Ca nn-99..103.
- Phép kiểm tĩnh «kho.* chỉ trong doiTrangThai» từng HỞ (nn-98: đếm cộng dồn ngoặc của `xu(` bao ngoài) — đã sửa và thêm ca tự kiểm dạng đó.
- Chạy nhanh qua cho_may (bản sao tạm, 11 tệp thử key-api): 395/395; tsc sạch 22/24/26; ca cố ý sai đã chạy trên máy: 27 + 12 TRƯỢT đúng. Lưu ý: phép thử bảng KHÔNG gọi `settled()`/`rerender()` khi còn yêu cầu treo (treo cả lượt chạy; đã gặp ở lần này).
- CI aaa9bbe: 19/20 xanh, nhóm 3 ca cố ý sai Key API HỞ 2 ca: xh-6 (lớp `lyDoHet` mới che lớp kho «chờ xóa»: thêm khẳng định `kho.khoaCua` trong phép thử điểm 6, gắn tên, nợ 136 → 135) và ca py RST (lần HỞ thứ hai, chập chờn theo thời điểm: phép thử nay kiểm theo THỨ TỰ — gửi nửa thân, trạm đúng chưa được trả lời; 12/12 lần trên máy trượt đúng sau 2 lần «lỗi công cụ» đầu không tái hiện được — CI xác nhận).
- Còn lại: CI xanh đúng SHA; Duet/Codex xác nhận hẹp; không gộp PR.

## BÀN GIAO 20/12/2026 ~19:30 — PR #17: CẮT PHẠM VI sau xác nhận hẹp Codex lần 5 (task_e42d71fee87e)
Viết 20/12/2026 ~19:30. Phiên sau: kiểm lại trạng thái thật (`git log -3`, `gh pr checks 17` đúng SHA đầu nhánh) trước khi làm tiếp. Kỹ năng nên gọi: orchestration, security-review, phản biện Opus chỉ đọc.
- Lời giao: Thủy Còi theo anh Dũng — cắt phạm vi, không vá tiếp. Báo cáo Codex: `%LOCALAPPDATA%/thuy-coi/giao-viec/kq-codex-xac-nhan-hep-5-pr17.md` (1 NẶNG, 3 VỪA, 2 NHẸ).
- Đã làm: (1) gỡ hẳn tự xóa/tự tắt key theo phản hồi; 401/403 → nhãn «Bị từ chối» + nút «Xóa key»; `key.xoa` chỉ `{ id }`; bỏ `theHe`/`tuDong`/`chacSai` khỏi giao thức. (2) bỏ `cho_kich_hoat`, `lan401`, `KICH_HOAT_*`; mọi 401 một câu `CAU_TU_CHOI` (panel.tsx). (3) hàng đợi theo key `theoKey` + `doiTrangThai` + `dangDoi` (worker-key.ts); `apKetQua` trong hàng; `chupPhien` cho «Thử key»; lúc chụp còn lệnh đổi chưa ghi thì không gửi. (4) mẫu tự kiểm đoạn trùng dựng trong bộ nhớ (`kiem_mau_trung`, test_ca_sai_no.py); câu báo lô xác nhận dừng giữa chừng; đổi tên phép thử, đánh dấu 2 dòng lịch sử docs. docs §10 mục 3, CACH-DUNG.md.
- Ca cố ý sai: thêm nn-75..84; đổi nn-55, nn-58, nn-80, lb-6, p11-8, b3-2; xóa 11 ca của cơ chế đã gỡ (lý do ghi trong tool).
- Phản biện Opus chỉ đọc (tại 1c53a8e): ĐẠT, 2 NHẸ đã sửa (gỡ `dangDoi` trong việc đã xếp hàng; «Thử key» không gửi khi chụp ra thế hệ -1, ca nn-84) + câu CACH-DUNG về nhãn sau hết giờ nghỉ.
- Lỗi gặp khi chạy nhanh: phép thử giữ khóa ghi mà trượt giữa chừng làm treo cả bộ. Đã chặn: nhả ghi trước khi so sánh, try/finally, và chốt tự nhả sau 10 giây trong `dungWorkerGiuGhi`.
- Còn lại: chờ CI xanh đúng SHA đầu nhánh; không gộp PR.

## BÀN GIAO 20/12/2026 ~17:00 — PR #17: phép thử cho phản biện Opus lần 4 + phản biện cuối (lần 5) (task_16d9d98d9591)
Viết 20/12/2026 ~17:00. Phiên sau: kiểm lại trạng thái thật (`git log -3`, `gh pr checks 17` đúng SHA đầu nhánh) trước khi làm tiếp. Kỹ năng nên gọi: orchestration, security-review.
- b88da4c: phép thử + ca cố ý sai nn-63..69 cho 5 điểm phản biện lần 4. Phát hiện phép thử «lượt cổng về sau khi tắt» đạt SUÔNG (máy giả trả `{"data":[]}` cho chat nên cổng không bao giờ coi là thành công; nn-60 HỞ ở CI 1a33ae6 nhóm 12): máy giả nay trả thân chat hợp lệ cắt đôi, thêm đối chứng. nn-58 bị lần tăng thế hệ SAU khi ghi che: thêm kịch bản phản hồi về trong lúc đang ghi lệnh tắt (`dungWorkerGiuGhi`).
- Phản biện Opus chỉ đọc lần 5 (tại b88da4c): SỬA, 1 VỪA + 3 NHẸ, đã sửa hết: cổng chỉ áp trạng thái RIÊNG của key (nghỉ 401/403, «lỗi gần nhất», quên chuỗi lỗi) khi `phienConDung` đúng lúc áp (`Cong.conDung`); hạn mức 429/5xx và cờ `daDuoc` có chủ ý ngoài điểm áp (§10); `key.xoa` tự xin mang `tuDong`, thiếu/sai kiểu `theHe` → luot_het; biến thể 401 cho «xóa key khi lượt đang bay»; cửa sổ DNS/TLS ghi vào §6 (chấp nhận). Ca nn-70..74; sửa đoạn p11-5, b4-13, b3-3, b3-21, nn-68.
- Chạy nhanh trên máy (qua cho_may): noi-nhan+panel-that+vong1+cong 126/126; tsc sạch; `--kiem-doan` 490 ca; các ca mới đều trượt khi chạy nhanh. Công cụ chạy nhanh từng tệp / từng ca: chép src/key-api sang src/key-api-thu, chỉ giữ tệp thử cần (script tạm trong scratchpad phiên này, chưa đưa vào repo).
- Còn lại: chờ CI xanh đúng SHA đầu nhánh; không gộp.

## BÀN GIAO 20/12/2026 (tối) — PR #17 xác nhận hẹp Codex lần 4: một điểm áp theo thế hệ — DỪNG vì ngữ cảnh 850K (task từ ctx_7b2a400138b9)
Phiên sau: kiểm lại trạng thái thật (`git log -3`, `gh pr checks 17` đúng SHA đầu nhánh) TRƯỚC khi làm tiếp. Kỹ năng nên gọi: orchestration, security-review (phần key), phản biện Opus chỉ đọc.
- Lời giao: Codex xác nhận hẹp lần 4 (`%LOCALAPPDATA%/thuy-coi/giao-viec/kq-codex-xac-nhan-hep-4-pr17.md`: 3 VỪA, 2 NHẸ). Anh Dũng chốt 20/12: BỎ HẲN tự kiểm lại key Google.
- Đã làm (commit 9f581b1 + commit bàn giao này): docs/PHUONG-AN-NOI-NHAN-KEY.md §10 — thế hệ theo key (tắt/bật/xóa, tăng cả trước và sau khi ghi) + phiên plugin chụp lúc gửi; MỌI kết quả (Thử key, Kiểm và lưu, lượt gọi của cổng) chỉ áp qua `apKetQua` (worker-key.ts); đọc thân bị hủy thì dừng; gỡ sạch mục chờ / mã lượt / vòng hỏi; key Google mới 401 lần đầu: giữ key, mời chờ 1–2 phút rồi «Thử key», 401 lại sau ≥ 1 phút mới kết luận sai. 2 NHẸ: nhãn «Thử key» theo lượt bấm; nút xác nhận chia lô `TOI_DA_ID_XAC_NHAN`. Phép thử liệt kê xen kẽ 4 lối ra × 2 thời điểm × 200/401 (noi-nhan.test.tsx). Xóa 22 ca cố ý sai của cơ chế đã gỡ (lý do ghi trong thu-ca-sai-key-api.py), thêm nn-55..62.
- Phản biện Opus (nhiệm vụ: tìm đường áp không qua apKetQua) tại 9f581b1: SỬA, 2 VỪA + 4 NHẸ. ĐÃ SỬA MÃ ở commit bàn giao: `key.ds` thôi ghi/suy «đã kiểm» từ cờ `daDuoc` của cổng; cổng chụp phiên lúc chọn ứng viên (`ungVien`) và xét `phienConDung` trước khi đếm/gửi; tăng thế hệ cả sau khi ghi; cổng lọc trạng thái của key đã xóa khi `xuat`; `key.xoa` tự xin sau 401 mang `theHe`; sửa 2 chú thích cũ.
- VIỆC CÒN DỞ (phiên sau làm): (1) phép thử + ca cố ý sai cho 5 điểm phản biện vừa sửa — chưa viết: (a) lượt cổng xong sau khi tắt key → `key.ds` vẫn daKiem=false (ca: khôi phục dòng ghi ở dongKey); (b) chuỗi 2 ứng viên, tắt key 2 khi key 1 đang gọi rồi trả 429 → key 2 KHÔNG được gửi (ca: bỏ `phienConDung` ở chayLuot); (c) xóa key khi lượt cổng đang bay → bản lưu `keyApi.trangThai` không có id đó (ca: bỏ lọc `daBo` ở xuat); (d) `key.xoa` với theHe cũ → luot_het, key còn (ca: bỏ so theHe ở key.xoa); (e) tăng thế hệ sau khi ghi. (2) chạy nhanh qua cho_may các tệp thử, đẩy, chờ `gh pr checks 17` xanh đúng SHA. (3) gọi phản biện Opus chỉ đọc một lượt cuối (nhiệm vụ như trên). (4) báo worker_done: SHA, cơ chế (một điểm áp theo thế hệ), có cắt phạm vi (bỏ tự kiểm lại Google), bảng 5 điểm.
- Kiểm ở máy tại thời điểm dừng: tsc sạch; noi-nhan+panel-that+vong1+cong 120/121 trước khi sửa kỳ vọng `theHe` (đã sửa); `--kiem-doan` 478 ca đạt, 7/7 ca mẫu hỏng bị bắt. CI của commit bàn giao: CHƯA biết (vừa đẩy).
- Câu chờ anh: không.

## BÀN GIAO 20/12/2026 ~12:40 — PR #17: sửa tận gốc «key gửi sai nơi nhận» (task_22eb691111f6)
Phiên sau: kiểm lại trạng thái thật (`gh pr checks 17`, `git log -3`) trước khi làm tiếp. Kỹ năng nên gọi: orchestration, security-review, engineering:architecture.
- Lời giao `%LOCALAPPDATA%/thuy-coi/giao-viec/sua-pr17-goc-noi-nhan-key.md`; báo cáo `kq-codex-xac-nhan-hep-pr17.md` (2 NẶNG, 5 VỪA, 2 NHẸ) + 1 NHẸ Thủy Còi (goi_cong.py chết khi in tiếng Việt).
- Phương án + 2 lượt phản biện Opus + security-review: `docs/PHUONG-AN-NOI-NHAN-KEY.md`.
- Bất biến: ghim `ghim.<idKey>` = {nha, goc (origin), url?}; key chỉ rời tiến trình bằng phiếu `phieuGui` (nha-cung-cap.ts), `goiRa` chỉ nhận phiếu. `key.them` luôn đòi `noiNhan` (+`urlNhan` nhà tự nhập, +`xacNhanKey` khi tiền tố không khớp dương). Key cũ (ghim không `goc`) bị khóa tới khi anh bấm «Xác nhận: gửi … key <Nhà> tới <host>» (`key.xacNhanNoiNhan`). Bản nháp bảng gắn nơi nhận lúc dán (`banNhap`), nhà đổi thì xóa nháp.
- Phép thử đổi máy giả: `tc.baseThu`/`tc.gocThu` → `goiRa.doiDich` SAU khi xét phiếu; `cfg.baseUrl` đã bỏ (phép kiểm tĩnh cấm).
- Phép thử mới `plugin/src/key-api/noi-nhan.test.tsx`; ca cố ý sai `nn-1..23`, `py-utf8-1/2`; bỏ `p9-3`, `p9-22` (đoạn tự chuyển đổi ghim đã gỡ).
- Ảnh: chụp lại `them-3-cf-360.png` (anh thu nhỏ Orca 20/12).

## BÀN GIAO 20/12/2026 — PR #17 sửa theo kiểm mù Codex (task_3c778579817f)
Phiên sau: kiểm lại trạng thái thật (`gh pr checks 17`, `git log -1`). Kỹ năng nên gọi: orchestration, security-review.
- Lời giao `%LOCALAPPDATA%/thuy-coi/giao-viec/sua-pr17-sau-kiem-mu-codex.md`; báo cáo Codex `kq-codex-kiem-mu-key-api-pr17.md` (2 NẶNG, 5 VỪA, 3 NHẸ).
- NẶNG key gửi nhầm nhà: chuyển sang FAIL-CLOSED. Key không khớp dương tiền tố của nhà (`khopTienTo`) thì phải xác nhận tên máy nhận (`noiNhan`), kiểm ở `kho.themThat` trước khi ghi; nhà tự nhập đã xác nhận URL thì đủ. Thêm `AQ.` cho Google ở `tien-to-key.ts` và bộ lọc link.
- NẶNG bộ ca cố ý sai: bỏ hẳn việc xóa tệp thử (mỗi ca chạy cả bộ), CI 12 nhóm; phép kiểm `--xuyen-suot` (lỗi nạp tệp khác → lỗi công cụ, có đối chứng và ca cố ý sai).
- VỪA/NHẸ: `roiBuocNhap` + lượt nhập; Google 401 lần đầu chờ ~1 phút rồi kiểm lại (`choKichHoat`); `kiemDat`/`daKiem` («Chưa kiểm»); câu Mistral theo điều kiện; `hostMau` theo cấu hình; `viecTiep` theo mã; kiểm tên đọc khai báo `test(...)`. Ca cố ý sai b4-1…12.

## BÀN GIAO 20/12/2026 — Key API bước 3: trình hướng dẫn thêm key 3 bước + trả nợ ca cố ý sai (task_da3a65a3f14b)
Viết 20/12/2026 (giờ máy). Phiên sau: kiểm lại trạng thái thật (`git log -3 origin/DungHoang1985/key-api-buoc3`, `gh pr checks <số PR>`) trước khi làm tiếp.
Kỹ năng nên gọi: orchestration (worker), ux-ui-audit (khi chụp được ảnh), security-review.
- Lời giao: `%LOCALAPPDATA%/thuy-coi/giao-viec/key-api-buoc3-2026-12-20.md`.
- **Trình hướng dẫn** (thẻ «Key», `ThemKey` trong `panel.tsx`, dữ liệu `them-key.ts`):
  - bước 1 chọn nhà (3 nhà «Nên chọn» đầu, còn lại trong «Các nhà khác»; nhà tự nhập chỉ hiện khi đã xác nhận);
  - bước 2 các việc trên trang của nhà, nút «Mở trang lấy key» qua `moLink`;
  - bước 3 dán key, «Kiểm và lưu» = `key.them` rồi `key.thu` trên `id` vừa lưu (worker nay trả `id`).
  - Nhà từ chối key (401/403, Google 400) thì bảng xóa key vừa lưu và nói «Chưa lưu». Lỗi khác (mạng, 429, 5xx) thì giữ key và nói «chưa kiểm được».
  - Key mang tiền tố của nhà khác: bảng HỎI «Key này của X. Lưu vào X?» trước khi gửi (tiền tố dùng chung `tien-to-key.ts`); worker vẫn chặn `key_khac_nha`.
- **Nợ ca cố ý sai đã trả:**
  - Nguyên nhân quá 60 phút: ~420 ca × ~35 giây (cả bộ key-api; `panel-that` 35 s, `nghi-loi-key` 26 s, `cong` 18 s).
  - Cách làm nhanh: ca có tên mong đợi chỉ chạy các tệp thử chứa tên đó (`tep_thu_cua`, có tự kiểm). Job CI mới `ca-sai-key-api` chia 6 máy.
  - v1-10: ca cũ đổi dòng mã chết (401 đi qua `nghiLoiKey`, không qua `nghiPhamVi`), nay đổi đúng chỗ.
  - py v1-15: ca cũ để `finally:` rỗng nên lỗi thụt lề. Đã thay bằng `pass` và thêm phép thử dọn thư mục. Phép kiểm nhanh nay biên dịch thử mọi ca py (chặn lỗi lặp lại).
  - protection status: chạy lại trên máy thì trượt đúng.
  - Nợ 143 → 136.
  - Lượt CI đầu tiên chạy trọn bộ (tại 84c5ab4, nhóm lâu nhất 32 phút, trần 50) lộ thêm 9 ca hỏng, chưa từng chạy trên CI. Đã sửa 8:
    - lb-3, vt-6: ca tương đương (thẻ «cong» không còn; hai lớp kiểm URL);
    - lb-25: đoạn trúng nút khác;
    - lb-24: lỗi cú pháp;
    - lb-17: key ngẫu nhiên làm phép thử chập chờn;
    - xh-9s: phép thử chỉ lỗi lần gọi đầu;
    - p12-3: chưa phép thử nào đi đường đồng hồ mặc định;
    - RST: thân 60 KB vừa bộ đệm socket.
  - Ca thứ 9, «protection: bỏ nhánh status»: trên CI `kho-key.test.ts` hết bộ nhớ (node OOM), trên máy trượt đúng. Nghi do `assert.equal(congHienTai(), null)` in cả đối tượng cổng khi trượt; đã đổi sang so `=== null` (chờ CI xác nhận).
  - Chặn bằng máy thêm:
    - tên mong đợi phải là phép thử có thật (lb-3 trỏ tên đã đổi);
    - đoạn mới phải cân ngoặc với đoạn cũ (lỗi cú pháp lần hai).
- Phản biện Opus chỉ đọc: SỬA, 2 VỪA, 6 NHẸ, không NẶNG.
  - VỪA 1 đã sửa: chỉ 401 mới tự bỏ key; 403 và 400 của Google thì giữ key (`chacSai`).
  - VỪA 2: đo trên CI, nhóm lâu nhất 32 phút, dưới trần 50.
  - Đã sửa 4 NHẸ; giữ câu chữ đã qua Muse.
- Nhãn thẻ trong `DE-XUAT.md` (PR #11): đã sửa ở commit `d4e081e` trên `thiet-ke-ux-key-api`.
- Ảnh thật bước 3: 8 ảnh ở `thiet-ke/key-api-ux/anh-that-buoc3/` (360/720 px, chụp lúc anh thu nhỏ Orca, đã soát từng ảnh). Ảnh lộ 2 lỗi đã sửa: hai nút bước 2 tràn ngang; tên nhà ở bước 1 bị bóp thành cột.

## BÀN GIAO 20/12/2026 ~01:30 — PR #16 sửa sau kiểm mù Neon (task_9df7047ea415)
Viết 20/12/2026 ~01:30 (giờ máy). Phiên sau: kiểm lại trạng thái thật (`git log -3 origin/key-api-ux-buoc2`, `gh pr checks 16`) trước khi làm tiếp.
Kỹ năng nên gọi: orchestration (worker).
- Lời giao: `%LOCALAPPDATA%/thuy-coi/giao-viec/sua-pr16-sau-kiem-mu.md`; báo cáo: `kq-neon-kiem-mu-key-api-pr16.md` (1 NẶNG, 2 VỪA, 6 NHẸ). Đã sửa hết.
- **Quyết định (Thủy Còi, 20/12/2026):** nhãn thẻ «Key» và «Miễn phí» (thay «Key của tôi», «Key miễn phí» vì tràn 360 px) được chấp nhận. DE-XUAT.md ở PR #11 sẽ cập nhật sau, không sửa ở nhánh này.
- NẶNG: ảnh `anh-that-buoc2/key-360.png` (thêm ở commit 1b15db8, còn ở 0b563cf) là thanh bên Orca, lộ bot, hội thoại và danh sách dự án. Đã thay bằng commit mới. CHƯA viết lại lịch sử, chưa force-push: chờ anh Dũng quyết. 8 ảnh `anh-that-buoc1/` ở main đã soát từng ảnh: sạch.
- Chặn bằng máy: `cong-cu/kiem_anh_that.py` + `cong-cu/key-api/test_anh_that.py` (CI; có ca cố ý sai ảnh thanh bên tổng hợp). Chụp ảnh bằng `cong-cu/chup-anh-key-api.py` (kiểm từng ảnh, trượt thì bỏ).
- Đồng hồ: bảng có `dongHoBang` dùng chung với đồng hồ giả của worker trong phép thử (bỏ trộn hai đồng hồ).

## BÀN GIAO 20/12/2026 ~00:30 — Key API bước 2 (bố cục 4 thẻ), PR #16 nháp (task_afe84a98236b)
Viết 20/12/2026 ~00:30 (giờ máy). Phiên sau: kiểm lại trạng thái thật (`git log -3 origin/key-api-ux-buoc2`, `gh pr checks 16`) trước khi làm tiếp.
Kỹ năng nên gọi: orchestration (worker), ux-ui-audit (khi chụp ảnh).
- Lời giao: `%LOCALAPPDATA%/thuy-coi/giao-viec/key-api-buoc2-3-2026-12-19.md`. Bước 3 (trình hướng dẫn thêm key) làm SAU khi bước 2 gộp.
- Đã làm: 4 thẻ; câu tổng trên thanh thẻ; Nâng cao gồm 4 khung thu gọn (`MUC_NANG_CAO`); thẻ OpenCode có `kiemNhanh` + chép cấu hình/lệnh; Key miễn phí hiện bảng cả khi tắt tải tin, link sẽ bị từ chối thì khóa kèm lý do.
- Chặn bằng máy: phép thử «chữ dẫn đường» (`thẻ «X»`/`mục «Y»` trong mã bảng, worker, goi_cong.py phải đang có); ca cố ý sai b2-1…17 (có tên mong đợi), xn-6 gắn tên (nợ 145 → 144).
- Phản biện Opus chỉ đọc: 3 VỪA + 4 NHẸ, đã sửa hết. Muse soát chữ: sửa phần chữ mới; thuật ngữ token/cổng cũ để lại.
- Ảnh thật (16 ảnh) ở `thiet-ke/key-api-ux/anh-that-buoc2/`, chụp lúc cửa sổ Orca thu nhỏ. Ảnh lần đầu cho thấy thanh thẻ tràn ở 360 px, thẻ «Nâng cao» bị cắt. Đã rút nhãn còn «Key», «Miễn phí» và chặn bằng phép thử `TRAN_NHAN_THE` (ca b2-18).
- Qua nửa đêm 20/12, hai phép thử ở `panel-that.test.tsx` (401 và đồng hồ lùi) hỏng vì gắn ngày 19/12 cố định. Đã sửa: câu mong đợi tính giờ theo đồng hồ thật, như bảng.
- **Bước tiếp:** Thủy Còi giao kiểm mù → anh duyệt gộp → bước 3.

## BÀN GIAO 19/12/2026 23:10 — PR #12 gộp main sau khi PR #9 vào main (task_2c25c9c08892)
Viết 19/12/2026 23:10 (giờ máy). Phiên sau: kiểm lại trạng thái thật (`git log -3 origin/key-api-ux-buoc1`, `gh pr checks 12`) trước khi làm tiếp.
Kỹ năng nên gọi: orchestration.
- Base PR #12 nay là main. Gộp `origin/main` (190426a), xung đột chỉ ở TIEN-DO.md (giữ cả hai bên); phần đồng hồ/nghỉ key lấy nguyên bản main vòng 6.
- Phép kiểm `test_khong_lo_duong_dan.py` của main bắt 2 đường dẫn có tên tài khoản trong mục bàn giao PR #12 → đổi sang `%LOCALAPPDATA%`.
- **Bước tiếp:** xác nhận hẹp đúng SHA mới nếu Thủy Còi cần → gỡ nháp. PR vẫn nháp, không gộp.

## BÀN GIAO 19/12/2026 22:40 — PR #9 sửa 2 NHẸ của Duet (soát cuối DUYỆT tại 16e67bf) ĐÃ LÀM (task_48fb2dd3c5b8 → task_5cb071e65e81)
Viết 19/12/2026 22:40 (giờ máy). Phiên sau: kiểm lại trạng thái thật (`git log origin/key-api-giao-dien`, `gh pr checks 9`) trước khi làm tiếp.
Kỹ năng nên gọi: orchestration.
- Repo công khai không còn đường dẫn máy lộ tên tài khoản: thay bằng `%USERPROFILE%` / `%LOCALAPPDATA%` / `%TEMP%` trong mọi tệp theo dõi; `cong-cu/cap_nhat_khuyen_mai.py` lấy thư mục theo `LOCALAPPDATA`. Chặn bằng máy: `cong-cu/key-api/test_khong_lo_duong_dan.py` (CI chạy mọi `test_*.py` ở đó) quét `git ls-files`; ca cố ý sai: mẫu trong phép thử, và thêm thật một đường dẫn vào tệp theo dõi → trượt. Mẫu trong phép thử ghép từ mảnh để chính tệp không tự khớp.
- `cong-cu/kiem_tsc.py`: mỗi lần chạy cài typescript + @types/node vào thư mục tạm RIÊNG (`mkdtemp`) và xóa khi xong; bỏ thư mục cài cố định trong %TEMP% (máy dùng chung có thể bị đặt sẵn tsc giả). Thử: 22/24/26 sạch, lỗi kiểu cố ý và bản không tồn tại chạy song song đều trượt đúng, không sót thư mục tạm.
- **Bước tiếp:** CI xanh → Thủy Còi gộp → nạp. PR vẫn nháp.

## BÀN GIAO 19/12/2026 21:45 — PR #9 vòng 6 (vòng sửa cuối) ĐÃ LÀM: bảng trạng thái thời gian (task_29113d505d54)
Viết 19/12/2026 21:45 (giờ máy). Phiên sau: kiểm lại trạng thái thật (`git log origin/key-api-giao-dien`, `gh pr view 9`) trước khi làm tiếp.
Kỹ năng nên gọi: orchestration, agent-skills:test-driven-development, agent-skills:debugging-and-error-recovery.
- Đồng hồ bị bắt lần 6 (Codex xác nhận hẹp 5: đổi giờ TRƯỚC lưu rồi khởi động lại máy → trừ theo g0, còn 100 s thay vì 220 s; kl hỏng +2,001 s → hết nghỉ; kiem_tsc.py). Không vá từng ý: viết BẢNG TRẠNG THÁI đầy đủ `cong-cu/bang-trang-thai-thoi-gian.md` trước, phản biện Opus chỉ đọc soát bảng (1 VỪA + 8 NHẸ, có mô phỏng) → bản 2, rồi mới sửa `napGoc` theo bảng.
- Quy tắc mới: N1 khởi động lại `t = min(A theo lúc lưu, B theo mốc gốc)`; N3 không có uptime: min chỉ khi lúc lưu có uptime; nhánh uptime lỗi lúc đặt (ô 31); kiểm chéo `kl − kd ≤ daLuu` KHÔNG cộng ε; cặp mốc (klD, glD).
- Phép thử: liệt kê bảng 18 000 ô (3 phiên × 5³ đổi giờ × 8 mốc lưu × 6 kiểu đồng hồ), ô 23/23b/31, B5 (7 lần khởi động lại, ngủ, bước 1 s), kl trong cửa sổ ε. Ca cố ý sai p18-1…6 trượt; p16/p17 đổi đoạn theo mã mới, trượt đúng (p16-4 từng tương đương → sửa ca).
- Phản biện Opus chỉ đọc trên diff: lượt 1 CHƯA ĐẠT (VỪA liệt kê chưa phủ ô 28–29; 5 NHẸ), lượt 2 ĐẠT kèm 2 NHẸ tài liệu/kiem_tsc — đã sửa hết. «Giới hạn đã biết» ghi trong mô tả PR #9 (anh Dũng chốt: ca đồng hồ hiếm mà sửa rủi ro thì ghi lại).
- kiem_tsc.py: kiểm bộ kiểu Orca trước npm (thiếu → `orca plugin types plugin`, thoát 2); cấu hình riêng mỗi lần chạy; không bao giờ xóa/đổi tên thư mục cài chung; npm lỗi báo gọn. Thử: bản sạch, hai bản song song (một bản có lỗi cố ý), bản 23 không tồn tại, thư mục chung dở dang.
- Kiểm: plugin 443/443 (key-api 327), tsc sạch 22/24/26, test_ca_sai_no OK, --kiem-doan 348 ca (198 có tên, nợ 146).
- Ghi nhận: phép thử «deactivate: cổng đóng, nối lại bị từ chối» (kho-key.test.ts:230) trượt một lần khi máy tải cao (cổng vừa đóng bị tiến trình khác dùng lại), chạy lại đạt — chưa chặn; nếu gặp lần 2 thì sửa phép thử (kiểm bằng cổng không thể tái dùng ngay).
- **Bước tiếp:** Duet soát lần cuối (anh Dũng chốt: không gửi Codex nữa) → gộp → nạp. PR vẫn nháp.

## BÀN GIAO 19/12/2026 20:30 — PR #12: sửa 4 NHẸ của xác nhận hẹp Neon tại 3b0db93 (task_d0f8441afeff)
Viết 19/12/2026 20:30 (giờ máy). **Phiên sau: kiểm lại trạng thái thật trước khi làm** (`git log -3 origin/key-api-ux-buoc1`, `orca plugin test plugin`, `python -I cong-cu/thu-ca-sai-key-api.py --kiem-doan`).
**Kỹ năng nên gọi:** orchestration (worker), ux-ui-audit (khi chụp lại ảnh).

- Lời giao: `%LOCALAPPDATA%/thuy-coi/giao-viec/kq-neon-xac-nhan-hep-key-api-pr12.md` (KẾT LUẬN: ĐẠT, 4 NHẸ). Đã sửa 3 điểm ở bộ kiểm; điểm ảnh CHƯA làm (xem dưới).
- `chu-cam.ts`: thêm mẫu chiều ngược «Credential Manager … key» (dừng ở «;» và ở «token»), kèm ca tự kiểm cả bắt lẫn không bắt nhầm.
- `chu-cam.test.ts` quét thêm: mọi tệp chữ trong `docs/` (kể cả `.json`), `thiet-ke/`, `cong-cu/cap_nhat_khuyen_mai.py`; tệp miễn so đúng đường dẫn tương đối. `thiet-ke/` của nhánh này chỉ có ảnh nên thêm `thiet-ke/key-api-ux/anh-that-buoc1/README.md` (mô tả bộ ảnh và trạng thái chụp).
- `panel.test.tsx`: thêm khẳng định key `khoaGui` kèm `key_hong` không bị tính là «chờ thử lại».
- Công cụ ca cố ý sai: bản sao tạm chép thêm `thiet-ke/` (bỏ ảnh) và `cap_nhat_khuyen_mai.py`; ca mới b1-23…28; neo b1-21 cập nhật. b1-3, b1-21…28 đều trượt đúng.
- Kiểm: plugin 438/438, tsc mã 0, `--kiem-doan` 350 ca (201 có tên, nợ 145), test_ca_sai_no 10/10.
- **ẢNH CHƯA CHỤP LẠI (điểm NHẸ thứ 3 của Neon):** 8 ảnh trong `thiet-ke/key-api-ux/anh-that-buoc1/` vẫn là bản ở `19d7a4b`, chưa có chữ mới. Chờ anh Dũng thu nhỏ Orca rồi chụp bằng `orca plugin shot plugin --panel key-api --scenario key|key-xanh|key-rong|key-loi-kho --width 360|720`, xem từng ảnh trước khi commit, rồi sửa dòng «Trạng thái» trong README.md cạnh ảnh.
- **Bước tiếp:** chụp lại ảnh → xác nhận hẹp đúng SHA mới → gỡ nháp. PR #12 vẫn nháp, không gộp.

## BÀN GIAO 19/12/2026 19:30 — PR #12 (bước 1 Key API): xanh lại sau kiểm mù Neon (task_f4e7df3a86e4)
Viết 19/12/2026 19:30 (giờ máy). **Phiên sau: kiểm lại trạng thái thật trước khi làm** (`git log -3 origin/key-api-ux-buoc1`, `orca plugin test plugin`, `python -I cong-cu/thu-ca-sai-key-api.py --kiem-doan`).
**Kỹ năng nên gọi:** orchestration (worker), ux-ui-audit (khi chụp lại ảnh), claude-security hoặc security-review (chỉ khi tới bước 7: OAuth, Gmail, key).

- Lời giao: `%LOCALAPPDATA%/thuy-coi/giao-viec/kq-neon-kiem-mu-key-api-pr12.md` (0 NẶNG, 5 VỪA, 5 NHẸ tại 19d7a4b). Đã sửa cả 10 điểm (phản biện chỉ đọc xác nhận).
- Gốc lỗi `panel.test.tsx` hỏng cả tệp: 4 dòng đuôi của phép thử cũ còn sót sau khi viết lại (lỗi cú pháp dòng 545). Không cần chặn riêng: `orca plugin test` đã trượt cả tệp.
- `thu-ca-sai-key-api.py`: sửa neo p11-8, lb-27; bản sao tạm chép cả `docs/`. Ca mới b1-1…22: chữ cấm ở 6 nguồn, các nhánh bước 1, các điểm phản biện. lb-27 gắn tên, nợ 146 → 145.
- Hai ca từng HỞ đã bịt: NHẸ 4 (`panel-that.test.tsx`) dò đầu câu «Đã lưu key»; thông báo đã xóa phải nằm trên thanh thẻ.
- Phản biện chỉ đọc (Opus) trên a2703e9: 0 NẶNG, 0 VỪA, 6 NHẸ, đã sửa hết:
  - câu tổng nhắc thiếu token cả khi mọi key đang nghỉ;
  - khung key đỏ của nhà tự nhập hiện link dạng chữ;
  - bộ dò chữ cấm thêm mẫu «key … Credential Manager» (không có «token» ở giữa), quét chữ từng nút thay vì chuỗi JSON;
  - quét cả `.txt` trong `docs/`; `MO-TA-MAN-HINH-PR7.txt` là bản ghi lịch sử nên được miễn có chủ ý (dòng đầu «BẢN GHI LỊCH SỬ», phép thử kiểm dòng này);
  - sửa `indexOf` −1 trong phép thử; thêm ca `nghiModel` kèm `nha_402`.
- Lỗi lặp lại trong phiên: chú thích trong `chu-cam.ts` chứa đúng cụm cấm (2 lần). Đã chặn bằng máy: `chu-cam.test.ts` quét cả `chu-cam.ts` và trượt.
- **Chữ trên thẻ đã đổi** (huy hiệu «Chờ thử lại», «Hôm nay đã dùng N lượt.», câu tổng, link nhà tự nhập): **cần chụp lại ảnh** trong `thiet-ke/key-api-ux/anh-that-buoc1/`. Lệnh: `orca plugin shot plugin --panel key-api --scenario key|key-xanh|key-rong|key-loi-kho --width 360|720`. Chỉ chụp khi anh Dũng thu nhỏ Orca; xem TỪNG ảnh trước khi commit.
- **Bước tiếp:** chụp lại ảnh → gửi Thủy Còi xin xác nhận hẹp đúng SHA mới. PR #12 vẫn nháp, không gộp.

## BÀN GIAO 19/12/2026 20:35 — PR #9 vòng 5 ĐÃ LÀM: mốc gốc bất biến + 2 NHẸ + 4 lượt phản biện (task_eec2bc7e8202)
Viết 19/12/2026 20:35 (giờ máy). Phiên sau: kiểm lại trạng thái thật (`git log origin/key-api-giao-dien`, `gh pr view 9`) trước khi làm tiếp.
Kỹ năng nên gọi: orchestration, agent-skills:test-driven-development, agent-skills:debugging-and-error-recovery.
- Đồng hồ bị bắt lần 5 (Codex: bước 1 s + 0,4 s chạy trước mỗi lần lưu → ~500 vòng hết nghỉ sớm). Đã sửa theo hướng đã chốt: mốc gốc `{dai, kd, g}` BẤT BIẾN qua lưu–nạp, chỉ lập mốc mới khi khởi động lại máy hay đồng hồ khởi động vừa đọc được. Bất biến ghi trong «Quy tắc thời gian» (mô tả PR #9) và khóa bằng phép liệt kê 464 chuỗi (có ngủ trong phiên, đồng hồ bước 1 s, tới 500 vòng).
- Phản biện Opus chỉ đọc 4 lượt (không thấy lập luận): lượt 1 VỪA ngủ trong phiên vẫn dồn qua sàn `con` → miễn sàn khi chênh ≤ ε và chắc cùng phiên; NHẸ đồng hồ «theo giờ» + giờ lùi → `theoGio`. Lượt 2 p17-1 HỞ (với miễn sàn, đặt mốc mới mỗi lần nạp cho cùng kết quả) → p17-1 nay là đúng bản vòng 4; NHẸ khởi động lại không nhận ra → lưu `kl`. Lượt 3 VỪA `kl` mở đường gửi sớm («theo giờ» so với mốc gốc) → lưu `gl`, xét so với lúc lưu; NHẸ `kl` hỏng → chặn `[kd, kd + dai + ε]`. Lượt 4 ĐẠT (chỉ sửa câu chữ).
- NHẸ Codex: `maTuHet` bỏ dung sai 1 s; liệt kê khởi động lại máy có số cụ thể (280/160/290/290/290 s), «chạy lâu hơn lúc lưu 5 s» phải trừ đúng 5 s.
- Kiểm: plugin 439/439 (key-api 323), tsc sạch @types/node 22/24/26 (script mới `cong-cu/kiem_tsc.py`), `test_ca_sai_no.py` 10/10, `--kiem-doan` 342 ca (192 có tên, nợ 146); p17-1…10, p16-1…4, 7…12, p12-10, p14-1/10/11 trượt đúng.
- Lỗi lặp (đồng hồ lần 5) đã chặn bằng máy: phép bất biến N vòng + ca p17-1 (bản vòng 4) + p17-5…10.
- **Bước tiếp:** Codex xác nhận hẹp đúng SHA mới → gộp → nạp. PR vẫn nháp.

## BÀN GIAO 19/12/2026 — PR #9 vòng 5 (cũ — đã làm, xem mục trên), phiên dừng vì ngữ cảnh (task_b4482710b21f)
Phiên sau: kiểm lại trạng thái thật (`git log origin/key-api-giao-dien` phải là `f03b3f2` hay mới hơn, `gh pr view 9`) trước khi làm.
Kỹ năng nên gọi: orchestration, agent-skills:test-driven-development, agent-skills:debugging-and-error-recovery.
- Việc: Codex xác nhận hẹp 4 tại `f03b3f2` CHƯA ĐẠT, 1 VỪA + 2 NHẸ. Đọc nguyên văn `%LOCALAPPDATA%/thuy-coi/giao-viec/kq-codex-xac-nhan-hep-4-key-api-pr9.md`.
- VỪA (cong.ts `nap`/`napGoc` khoảng dòng 1122–1125 và `xuat`): đồng hồ khởi động bước 1 s + chạy 400 ms trước mỗi lần lưu → qua ~500 lần lưu/nạp hết nghỉ sớm. Gốc: mỗi lần nạp đặt mốc gốc MỚI `{ dai: con, kd: kdNay, g: gNay }` (vòng 4 đã bỏ nhánh giữ mốc cũ vì ca p16-6 «hở» — phép thử 1000 vòng của vòng 4 không có 400 ms chạy TRONG phiên trước khi lưu nên không bắt được). Hướng sửa (điều phối đã chốt): giữ MỐC HẠN gốc bất biến qua lưu/nạp khi không có sự kiện mới (cùng phiên máy: giữ `kd`, `g`, `dai` cũ; `con` chỉ dùng làm sàn), chỉ làm tròn khi hiển thị; ghi bất biến vào «Quy tắc thời gian» trong mô tả PR #9; thêm vào phép liệt kê: N lần lưu/nạp liên tiếp không đổi giờ thì hạn không đổi, với đồng hồ 1 s và có thời gian chạy trong phiên giữa các lần lưu; khôi phục ca cố ý sai «đặt mốc gốc mới mỗi lần nạp» (phải trượt).
- NHẸ 1 (`maTuHet`, cong.ts ~455): lý do 5xx khi hạn 429 vừa hết — làm theo «Gợi ý khắc phục» trong báo cáo.
- NHẸ 2 (`chayLuu` trong nghi-loi-key.test.ts ~919–969): độ phủ ca khởi động lại máy chưa khóa hai giới hạn chấp nhận — làm theo «Gợi ý khắc phục».
- Sau sửa: phản biện chỉ đọc Opus trên diff; kiểm `orca plugin test plugin` + tsc (cấu hình mẫu ở scratchpad phiên trước không còn: dựng lại với `%TEMP%/tsc-key-api` và `@types/node` 24/26) qua `cho_may.py`; đẩy, PR vẫn nháp, không gộp; báo worker_done kèm SHA.

## BÀN GIAO 19/12/2026 18:50 — PR #9 vòng 4: quy tắc thời gian qua lưu–nạp (task_d8bef26bf35d)
Viết 19/12/2026 18:50 (giờ máy). Phiên sau: kiểm lại trạng thái thật (`git log origin/key-api-giao-dien`, `gh pr view 9`) trước khi làm tiếp.
Kỹ năng nên gọi: orchestration, agent-skills:test-driven-development, agent-skills:debugging-and-error-recovery.
- Đồng hồ bị bắt lần 4 (đổi giờ giữa lưu và nạp): viết «Quy tắc thời gian của cổng» trong mô tả PR #9, phản biện Opus chỉ đọc trước khi viết mã (6 VỪA + 3 NHẸ, đã đưa vào quy tắc), rồi mới sửa.
- Lưu mốc gốc `{dai, kd, g}` + `con` mỗi chuỗi; nạp: đồng hồ khởi động nhỏ hơn lúc lưu → đã khởi động lại máy, t = max(kdNay, giờ − g); ngược lại → cùng phiên, t = kdNay − kd; không đọc được → giờ hệ thống; luôn t ≥ dai − con. Chặn lặp lại: phép liệt kê 88 880 chuỗi (lưu, đổi giờ giữa lưu và nạp, khởi động lại máy) × 4 kiểu đồng hồ.
- NHẸ: xuất kẹp hạn cả khi còn bậc; 5xx báo `nha_5xx` (502).
- Phản biện chỉ đọc trên `aacbc6e`: 2 VỪA + 4 NHẸ, đã sửa hết (đợt đã hết vẫn lưu `con`, hạn kiểu cũ không đè, `maTuHet` bỏ hạn cũ, p12-9 khớp 2 chỗ).
- Kiểm: plugin 430/430, tsc sạch (@types/node 22/24/26), test_ca_sai_no 10/10, kiem-doan 332 ca (nợ 146); p16-1…4, 7…12 và các ca liên quan trượt đúng.
- **Bước tiếp:** xác nhận hẹp đúng SHA mới → gộp → nạp.

## BÀN GIAO 19/12/2026 17:30 — PR #9 vòng 3: sửa theo xác nhận hẹp 2 (Codex) + soát bảo mật (Duet) (task_11f8d01fe3cd)
Viết 19/12/2026 17:30 (giờ máy). Phiên sau: kiểm lại trạng thái thật (`git log origin/key-api-giao-dien`, `gh pr view 9`) trước khi làm tiếp.
Kỹ năng nên gọi: orchestration, agent-skills:test-driven-development, agent-skills:debugging-and-error-recovery.
- Mọi ứng viên nghỉ: mã, nhà, giờ thử lại lấy từ MỘT ứng viên (tự hết nghỉ trước, rồi hạn sớm nhất); đã gọi thì mọi trường lấy từ ứng viên gọi cuối.
- `vua_duoc`: bảng và cổng dùng chung `phanLoaiTuChoi`; cổng trả 503 `vua_duoc`. Chuyển dạng bản thử 06635c7 suy lý do từ `nghi`.
- Đồng hồ nghỉ (bị bắt lần 3 → viết lại, không vá): thời lượng = đồng hồ đơn điệu + phần ngủ đo bằng đồng hồ khởi động (`os.uptime`); giờ hệ thống không còn dùng để đếm nghỉ; phần nghỉ còn lại kẹp theo độ dài đợt. Chặn lặp lại bằng phép thử liệt kê 18 660 chuỗi {thức, ngủ, chỉnh giờ ±, bị từ chối} × 3 kiểu đồng hồ khởi động so với mô hình thật.
- Phản biện chỉ đọc (Opus) trên `d12bbeb`: 3 VỪA + 5 NHẸ, đã xử lý hết; mục «ngưỡng 2 giây» kiểm lại bằng toán thì sai (lệch giả < 1 giây), giữ 1 giây và siết phép thử.
- Kiểm: plugin 422/422 (key-api 306), tsc sạch với `@types/node` 22/24/26, `test_ca_sai_no.py` 10/10, `--kiem-doan` 322 ca (172 có tên, nợ 146); p11-4, p12-4, p14-1/2/4/5/6/10/11/12, p15-1…15 trượt đúng.
- Không đổi chữ thẻ nào (chữ `vua_duoc` chỉ thêm vào bảng giải thích mã) → không chụp ảnh.
- **Bước tiếp:** xác nhận hẹp đúng SHA mới → gộp → nạp vào Orca. Nợ còn: 146 ca chưa gắn tên (PR nối tiếp).

## BÀN GIAO 19/12/2026 16:03 — PR #9 vòng 2: sửa theo xác nhận hẹp Codex, trả hết nợ (task_591a8a0bdac5)
Viết 19/12/2026 16:03 (giờ máy). Phiên sau: kiểm lại trạng thái thật (`git log origin/key-api-giao-dien`, `gh pr view 9`) trước khi làm tiếp.
Kỹ năng nên gọi: orchestration, agent-skills:test-driven-development.
- Gốc lỗi: chuỗi lỗi thuộc lý do nào được suy từ việc «còn hạn hay không». Nay theo mô hình trạng thái ghi ở đầu `cong.ts`: mỗi lý do một chuỗi `{lan, den}`, lưu trọn; `nghi-loi-key.test.ts` liệt kê mọi chuỗi sự kiện ngắn so với mô hình viết riêng.
- Đã trả: đồng hồ khi máy ngủ / giờ lùi rồi chỉnh lại; mọi key bị từ chối thì trả `key_hong`/`nha_402`/`model_cam`; lượt song song vừa gọi được thì báo `vua_duoc`; chữ thẻ Chuỗi và giữ chữ ô «Thêm model» khi lỗi; thẻ Khuyến mại hết tràn ngang ở 360 px; `tsc` sạch với `@types/node` 24 và 26; `CA_CHO_TREO`/`CA_LOI_LA_BAT` chỉ được giảm.
- Công tắc của Orca cao 21 px: giữ nguyên, vì `SwitchProps` không có cỡ và nút thay thế không có tên gọi cho trình đọc màn hình; các hàng cách nhau trên 24 px nên đạt WCAG 2.5.8 theo ngoại lệ khoảng cách.
- Còn mở (công cụ kiểm, không đụng tab): 146 ca cố ý sai chưa gắn tên phép thử (`cong-cu/ca-sai-no.json`); gắn tên cần chạy khoảng 85 phút rồi soát tay, chưa chạy vì anh Dũng cần tab sớm.
- Ảnh (chỉ ở máy): `D:/orca-phien-cache/plugin/.orca/shots/key-api-pr9-sua-2026-12-19/`.
- **Bước tiếp:** xác nhận hẹp đúng SHA mới → gộp → nạp vào Orca, anh thêm model và thử key thật.
- Phiên viết mục này dừng vì ngữ cảnh 405K token (điều phối yêu cầu): việc sau giao phiên mới.

## BÀN GIAO 19/12/2026 15:13 — PR #9: sửa theo kiểm mù Codex + Duet (task_d9ce233d2f14, nhánh `key-api-giao-dien`)
Viết 19/12/2026 15:13 (giờ máy). Phiên sau: kiểm lại trạng thái thật (`git log origin/key-api-giao-dien`, `gh pr view 9`) trước khi làm tiếp.
Kỹ năng nên gọi: orchestration, agent-skills:test-driven-development.
- Đã sửa 3 VỪA: mỗi lý do nghỉ một hạn riêng («Thử key» đạt giữ hạn 402/429); nghỉ 401/402/403 đếm bằng đồng hồ đơn điệu trong phiên; bảng chỉ hứa «Thử key» gỡ nghỉ với nhà có điểm kiểm (`DongKey.thuDuoc`). NHẸ của hai báo cáo đã sửa hết, trừ việc bình luận Codex trên GitHub.
- Phản biện chỉ đọc (Opus) trên `4f5c05f`: 1 VỪA + 1 NHẸ đã sửa; 1 NHẸ để lại (đồng hồ đơn điệu trên macOS/Linux không chạy khi máy ngủ nên nghỉ kéo thêm, tối đa 60 phút thức; Windows chưa đo).
- Kiểm: plugin 400/400 (key-api 284), tsc sạch (TS 5.9.3, `@types/node` 24.10.1), `test_ca_sai_no.py` 9/9, `test_goi_cong.py` 19/19, `test_vong1.py` 6/6; 289 ca đều thấy đoạn cần đổi, nợ 146; p12-1…12, p11-1…17, p10-6, p10-7 trượt đúng.
- Ảnh (chỉ ở máy): `D:/orca-phien-cache/plugin/.orca/shots/key-api-pr9-sua-2026-12-19/`.
- **Bước tiếp:** xác nhận hẹp đúng SHA mới (Codex, Duet) → gộp → nạp vào Orca, anh thử chép và key thật.

## BÀN GIAO 19/12/2026 14:45 — tab Key API: trả nợ giao diện sau PR #8 (task_7ba31f2b8912, nhánh `key-api-giao-dien`)
Viết 19/12/2026 14:37 (giờ máy). Phiên sau: kiểm lại trạng thái thật (`git log origin/key-api-giao-dien`, `gh pr view 9`) trước khi làm tiếp.
**Đã xong:** mọi việc của task; PR nháp #9 (KHÔNG gộp); phản biện chỉ đọc 2 lượt (lượt 1: 1 VỪA + 2 NHẸ đã sửa; lượt 2 trên `997d27e`: không lỗi). Phiên dừng vì ngữ cảnh vượt 400K token.
**Đang dở:** không. **Bước tiếp:** Thủy Còi giao Codex kiểm mù PR #9 → phiên mới sửa theo kết quả (phiên đó sở hữu PR tới khi sẵn sàng gộp) → sau khi gộp thì nạp vào Orca, anh thử chép và key thật.
Kỹ năng nên gọi: orchestration, agent-skills:frontend-ui-engineering, agent-skills:test-driven-development.
- «Cách dùng»: lệnh + opencode.json là khối mã có nút «Chép» (worker chạy PowerShell `Set-Clipboard`, chỉ hai mục cố định); đường dẫn `goi_cong.py` lấy theo chỗ plugin đang chạy; Bước 3 gấp lại.
- Bảng 7 cột thay bằng MỘT KHUNG MỖI KEY (trạng thái, giờ dùng lại, việc người dùng cần làm, nút của chính key đó).
- Nghỉ key 401/402/403: 5 → 60 phút (`thoiNghiLoiKey`, `lanLoi` trong `keyApi.trangThai`); gọi được thì đếm lại; «Thử key» bị từ chối cũng cho nghỉ. 429 giữ nguyên.
- Ngày khuyến mại «~», «..», «until …» sửa; khoảng lạ để chưa xác định. Kiểm nợ so từng commit trên nhánh.
- Chụp: `orca plugin shot . --panel key-api --scenario <tên>` (kịch bản ở `plugin/src/key-api/panel.check.ts`; CHỈ chạy khi cửa sổ Orca thu nhỏ). Ảnh: `D:/orca-phien-cache/plugin/.orca/shots/key-api-giao-dien-2026-12-19/` (chỉ ở máy).
- CHƯA làm: chép thử vào clipboard thật; thử với key thật trên Orca; nạp bản này vào Orca (sau khi gộp).

Nợ ghi lúc đó đã trả ở vòng 2 (mục trên cùng).

## 19/12/2026 13:41 — PR #8 ĐÃ GỘP (merge `b612e583`, head `eff6d90`), đã nạp vào Orca (task_781da0b0d347)

Viết 19/12/2026 13:41 (giờ máy). **Phiên sau: kiểm lại trạng thái thật trước khi làm** (`git log -3 origin/main`, `orca plugin list --json`, `orca plugin logs local.phien-cache`, cổng 3101).
Kỹ năng nên gọi: `orca-plugin-authoring`, `orca-cli`, `agent-skills:test-driven-development`.

- Trước khi gộp: Codex xác nhận hẹp lượt 3 ĐẠT; Duet vòng 2 DUYỆT đúng SHA `eff6d90`; kiểm thử xanh.
- Nạp: `D:/orca-phien-cache` fast-forward lên `b612e58`; `orca plugin dev reload plugin` → running, restarts 0, không cần duyệt quyền lại; cổng nghe `127.0.0.1:3101`, gọi không token trả 401 `chua_xac_thuc`.
- Ảnh tab Key API: `plugin/.orca/shots/key-api-sau-pr8-2026-12-19.png` (chỉ ở máy, không commit). Bảng vẽ xong, không lỗi; ảnh chỉ thấy phần «Cách dùng» và đầu ô «Lưu key mới».
- **Chưa làm:** anh thử với key thật; chụp các thẻ Cổng, Chuỗi, Khuyến mại.

Nợ sau PR #8 đã trả trong PR #9 (trừ việc gắn tên ca cố ý sai, xem mục trên cùng). `idTuHost` trùng mã giữa hai tên máy là từ chối an toàn (`nha_trung`), giữ nguyên để không đổi mã nhà đã lưu key.

## BÀN GIAO 19/12/2026 13:25 — PR #8: đóng băng thật danh sách nợ + 2 NHẸ (task_2711aed7597c)
Viết 19/12/2026 13:25 (giờ máy). Phiên sau: kiểm lại trạng thái thật (`git log origin/DungHoang1985/key-api-vong-tiep-2`, `gh pr view 8`) trước khi làm tiếp.
- `thu-ca-sai-key-api.py` (kiểm nhanh, chạy trước cả lượt đủ bộ): tập nợ phải là tập con của bản ở merge-base với `origin/main` (`git show`); base chưa có tệp thì trần 150 và bản đầu tiên tệp được thêm trên nhánh; git lỗi thì trượt. Phép thử `cong-cu/test_ca_sai_no.py` (6 ca, gồm thêm tay và tráo mục vào tệp thật).
- `/key/create|new|list|manage|settings` (đoạn cuối) được nhận; `nha.them`/`nha.xoa` không còn báo «chờ xác minh» (chỉ `nha.xacNhan`). Ca p10-12…14.
- Kiểm: plugin 366/366, tsc sạch, Python 19/19 + 6/6, `test_ca_sai_no.py` 6/6, `--kiem-doan` 260 ca (106 có tên, nợ 150); 11 ca liên quan trượt đúng.
- Nợ để lại: khoảng ngày khuyến mại dùng dấu nối khác (ghi trong PR); `CA_CHO_TREO`/`CA_LOI_LA_BAT` vẫn sửa tay được; 150 ca chưa gắn tên.
- Lượt này CHƯA có phản biện độc lập (task không giao tác tử phụ).
- Kỹ năng nên gọi: orchestration, security-and-hardening, test-driven-development.

## BÀN GIAO 19/12/2026 13:16 — PR #8 lượt 3 HOÀN TẤT (task_2f7f013ad973)
Viết 19/12/2026 13:16 (giờ máy). Phiên sau: kiểm lại trạng thái thật (`git log origin/DungHoang1985/key-api-vong-tiep-2`, `gh pr view 8`) trước khi làm tiếp.
- Kiểm lại trên 9a69cec (sau đổi CRLF): plugin 365/365, key-api 249/249, tsc sạch, `test_goi_cong.py` 19/19, `test_vong1.py` 6/6.
- Phản biện chỉ đọc (Opus) diff `c2e7498..9a69cec`: không NẶNG, 1 VỪA, 4 NHẸ.
  - VỪA (đã sửa): `/key%2F<giá trị>`, `/token%2F…` vẫn được lưu vì `duongDanCoBiMat` tách đoạn trước khi giải mã. Nay giải mã từng byte đến hết rồi mới tách và bỏ ký tự thừa hai đầu đoạn. Ca p10-9…11 và p10-3, p9-17 trượt đúng. Sau sửa: plugin 365/365, key-api 249/249, tsc sạch; `--kiem-doan` 257 ca, 103 có tên, nợ 150.
- **4 NHẸ để lại, chưa sửa** (ngoài phạm vi NẶNG/VỪA):
  1. Link có đoạn `key` đứng trước đoạn khác bị từ chối cả trang thật kiểu `/key/create`.
  2. Khoảng ngày khuyến mại dùng dấu nối khác (`→`, `/`, `~`, `..`, «đến hết», «đến ngày», ngày cuối kèm `T…`) vẫn lấy ngày đầu; từ khóa mốc bắt đầu che hạn tuyệt đối (`from A to B`, `until B … after A`).
  3. Danh sách nợ chỉ đếm so với trần: sửa tay `ca-sai-no.json` (trả một nợ rồi chèn một ca mới chưa tên) vẫn đạt; tên mong đợi không có thật chỉ bị bắt khi chạy ca.
  4. Sau `nha.xoa` mà đọc lại xác nhận lỗi, bảng hiện câu `cho_xac_minh` thay cho «Đã xóa nhà».
- Chưa làm: gắn tên cho 150 ca nợ (không bắt buộc lượt này).
- Kỹ năng nên gọi: orchestration, security-and-hardening, test-driven-development.

## BÀN GIAO 19/12/2026 (tối) — PR #8 lượt 3 (task_9c66c26a602a), DỪNG vì phiên vượt 400K token
Viết tối 19/12/2026. Phiên sau: kiểm lại trạng thái thật (`git log origin/DungHoang1985/key-api-vong-tiep-2`, `gh pr view 8`, `python -I cong-cu/thu-ca-sai-key-api.py --kiem-doan`) trước khi làm tiếp.
- Đã sửa theo xác nhận hẹp lượt 2 của Codex (`giao-viec/kq-xac-nhan-hep-2-key-api-pr8.md`):
  - A2: nhận dấu rời `keyApi.phienBanChuoi` của lượt 1; đọc dấu lỗi thì không nâng và `chuoi.dat` từ chối.
  - B4: đoạn đường dẫn `key` số ít.
  - audit-confirm-readback: bảng hiện mã đi kèm `ok` thành cảnh báo; chỉ báo «Đã xác nhận» khi đọc lại thấy đúng URL.
  - A7: khoảng ngày lấy ngày kết thúc; ngày bắt đầu hay ngày giữa lời mô tả thì giữ loại gốc.
- Đã sửa theo Duet:
  - VỪA 1: `nha.xoa` trả `nap_thieu` khi kho key chưa nạp đủ.
  - NHẸ: `may.ts` và `may.test.ts` giữ CRLF như main. Khi commit KHÔNG chạy `git add -A` trên hai tệp này (autocrlf đổi về LF); đã đưa vào index bằng `git hash-object --no-filters`.
- Công cụ ca cố ý sai:
  - Kiểm độ phủ hai chiều chạy trong `--kiem-doan`, có ca cố ý sai tự kiểm.
  - Danh sách nợ đóng băng `cong-cu/ca-sai-no.json` với trần `NO_TOI_DA` (chỉ được giảm).
  - `--ghi-nhan` nay ghi vào tệp CHỜ DUYỆT `%TEMP%/ca-sai-mong-cho-duyet.json`; tên phải soát bằng mắt rồi mới chuyển.
  - Script chuyển và chạy nhóm (tạm, ngoài repo): `%TEMP%/duyet-ten.py`, `%TEMP%/chay-nhom-no.sh`. Mất thì viết lại theo mô tả: chạy 12 ca nợ một lượt qua `cho_may.py --nhe`, soát, chuyển tên, xóa khỏi nợ, hạ trần.
- Kiểm: key-api 249/249; tsc sạch. Ca p10-1…8 trượt đúng; p9-16 lọt một lần, đã thêm phép thử rồi trượt đúng. Đã gắn tên đã soát cho 24 ca cũ. **NỢ còn 150 ca.**
- **CHƯA LÀM (phiên sau):**
  1. Phản biện chỉ đọc diff `c2e7498..HEAD` (gửi nguyên văn status, diff stat, kết quả kiểm).
  2. Gắn tiếp tên cho 150 ca nợ theo nhóm nhỏ.
  3. Chạy lại `test_goi_cong.py` / `test_vong1.py` và `plugin/src` (may.test) sau khi đổi CRLF.
- Kỹ năng nên gọi: orchestration, debugging-and-error-recovery, test-driven-development, security-and-hardening.

## BÀN GIAO 19/12/2026 (chiều) — PR #8 lượt 2 sau xác nhận hẹp Codex, mặc định chặn (task_37ba1b9e3780)
Viết chiều 19/12/2026. Phiên sau: kiểm lại trạng thái thật (`git log origin/DungHoang1985/key-api-vong-tiep-2`, `gh pr view 8`) trước khi làm tiếp.
- Codex xác nhận hẹp c3f9407: CHƯA ĐẠT (B1 NẶNG sửa một phần; A2, A5, B2, B4 VỪA sửa một phần; 2 MỚI VỪA; NHẸ). Lượt này viết lại mô hình trạng thái (ghim, xác nhận, cấu hình) theo nguyên tắc MẶC ĐỊNH CHẶN, chỉ một trạng thái cho gửi key; mô hình và bảng từng điểm nằm trong mô tả PR #8.
- Phản biện chỉ đọc (Opus, effort cao) hai lần: soi mô hình TRƯỚC khi viết mã (bắt đường mất chuỗi khi ghi lúc nạp; bỏ lệnh `key.ghim` vì chỉ là tin storage lần đầu); soát diff (không NẶNG; 2 VỪA đã sửa: ghi ghim chuyển đổi lỗi nay thử lại trong phiên, tên mong đợi ghi nhận quá rộng đã rút về 1–2 phép thử nhắm đúng).
- Kiểm: `orca plugin test src/key-api` 243/243; tsc sạch; Python 19/19 + 6/6. Ca cố ý sai: p9-1…22 và py-p9-20 trượt đúng phép thử mong đợi; p8, md, lb-9, vt-8, xh-9o, «chỉ đọc Content-Length» đã chạy và ghi nhận tên.
- **Lỗi lặp lại ĐÃ CHẶN**: phép thử «413 chunked» chập chờn (lần 4). Đo được mã `ECONNRESET` SAU KHI khách gửi đủ 20 mảnh, nên giả thuyết bộ hẹn 5 giây ở bàn giao sáng SAI. Gốc: cổng trả 413 khi khách còn gửi, kết nối đóng sinh RST làm mất 413. Sửa: trả 413 sau khi xả hết thân (cong.ts `docThanKhach`). Phép thử nay gửi chậm và đòi câu trả lời đến sau khi gửi xong; ca p9-21 (trả sớm) trượt đúng.
- A5: ca cố ý sai cần tên phép thử mong đợi (`cong-cu/ca-sai-mong.json`, 68/246 ca có tên). **Việc còn lại**: chạy dần ~178 ca cũ bằng `python -I cong-cu/thu-ca-sai-key-api.py "<mẫu>|<mẫu>" --ghi-nhan` qua `cho_may.py --nhe`, nhóm nhỏ (chạy nền dài bị hệ thống dừng vì thiếu RAM). Soát tay tên ghi nhận: bỏ tên phép thử chập chờn hay không liên quan, rút về 1–2 tên.
- Bài học: phép thử trong cùng tệp dùng chung biến toàn cục `NHA_KHAC` (ca p9-8 từng lọt vì nhà sót từ phép thử trước) → `afterEach` của model-de-xuat.test.ts nay `datNhaKhac([])`.
- Kỹ năng nên gọi: orchestration, security-and-hardening, test-driven-development, doubt-driven-development, debugging-and-error-recovery.

## BÀN GIAO 19/12/2026 (sáng) — PR #8 sửa theo kiểm mù Codex (task_9a17ba14489d)
Viết lúc gần trưa 19/12/2026. Phiên sau: kiểm lại trạng thái thật (`git log origin/DungHoang1985/key-api-vong-tiep-2`, `gh pr view 8`) trước khi làm tiếp.
- Codex kiểm mù 609c66d: CHƯA ĐẠT (1 NẶNG, 7 VỪA, 5 NHẸ). Đã sửa hết NẶNG và VỪA; NHẸ đã sửa, trừ phần còn để lại ghi trong mô tả PR #8 (bảng từng điểm).
- NẶNG (gửi key không gắn URL): xác nhận và ghim chuyển sang kho bí mật (`xacnhan.<nhà>`, `ghim.<key>`); cổng duy nhất `gocGuiKey`. Thiết kế được phản biện chỉ đọc soi TRƯỚC khi viết mã: bắt lỗ «cờ xác nhận ở storage giả được trước khi thêm key», đã sửa theo.
- Phản biện chỉ đọc soát diff sau khi sửa: NẶNG đã sửa; nêu thêm 3 VỪA (đọc xác nhận lỗi, Response 205, ca Python `errors=`), đã sửa cả 3, có phép thử và ca cố ý sai.
- Kiểm: `orca plugin test src/key-api` 225/225; Python 18/18 + 6/6; may.test 11/11 (bản src tạm). Ca cố ý sai: 36 ca `p8-` đều trượt đúng; 11 ca Python trượt đúng; 0 HỞ. Bộ phân loại ca mới: quá giờ, lỗi công cụ, ca Python `errors=` không còn được tính là bắt được.
- **Lỗi lặp lại, CHƯA chặn được**: phép thử «thân chia đoạn vượt 4 MB: 413» (cong.test.ts) lại làm hỏng đối chứng 2 lần khi máy thiếu RAM (`-1` thay vì 413, tức kết nối bị cắt trước khi đọc được 413). Giả thuyết: bộ hẹn 5 giây `cat` trong `docThan` (cong.ts) cắt khi khách gửi chậm lúc máy tải nặng. Chưa chứng minh. Việc tiếp: đo thời gian gửi trong phép thử khi trượt; nếu đúng giả thuyết, tính hạn 5 giây từ lần nhận dữ liệu cuối thay vì từ lúc trả 413. Không thêm thử lại mù.
- Bài học: không sửa mã trong lúc bộ chạy ca đang chép mã (lần này chỉ thêm một phép thử lúc đang chạy, và đã chạy lại toàn bộ `p8-` trên bản cuối).
- Kỹ năng nên gọi: orchestration, security-and-hardening, test-driven-development, doubt-driven-development.

## BÀN GIAO 19/12/2026 ~00:30 — nhánh lớn `key-api-vong-tiep-2` trên main mới (task_ced373f21096)

Viết 19/12/2026 ~00:30. **Phiên sau: kiểm lại trạng thái thật trước khi làm** (`git log -5 origin/DungHoang1985/key-api-vong-tiep-2`, PR nháp của nhánh, `orca plugin list --json`, kết quả nhóm ca cố ý sai ở dưới).
Kỹ năng nên gọi: `orca-plugin-authoring`, `orchestration`, `agent-skills:security-and-hardening` (phần «Nhà khác…»), `agent-skills:test-driven-development`.
- Worktree: `%USERPROFILE%/orca/workspaces/orca-phien-cache/vt2-rebase` (nhánh cục bộ `vt2-rebase`, đẩy lên `DungHoang1985/key-api-vong-tiep-2`). Worktree cũ `…/key-api-vong-tiep` còn trỏ bản cũ `f734987`, không dùng nữa.
- Đã làm thêm sau bàn giao 23:30:
  1. Đưa nhánh lên main `c3738922` (PR #7 đã gộp); mỗi nhà mới có `diemThu` (đo 18/12 bằng key bịa: Z.ai/Cohere/Alibaba/Nebius `/models` 401; SambaNova 200 cả khi không key, Cloudflare 405 → «chưa kiểm được»; nhà tự nhập cũng «chưa kiểm được»). Alibaba nhận key `sk-` (`NHA_DUNG_SK`).
  2. `model-de-xuat.ts`: 20 model đã đối chiếu, nhãn việc, thứ tự xoay; `chuoi:mac-dinh` chỉ OpenRouter (anh chốt 17/12), thêm `viet-ma`, `tieng-viet`, `doc-dai`; nhóm dự phòng tắt; không ghi đè lựa chọn của anh. Phép thử `model-de-xuat.test.ts`.
  3. Ca cố ý sai mới: `vt-1..16` («Nhà khác…», khuyến mại, key chờ xóa, SambaNova), `md-1..8` (model đề xuất), `xn-13` neo lại; `--kiem-doan` 190 ca đều thấy đoạn cần đổi. `thu-ca-sai.sh`: ca «sap-nguoi: capNhat không xếp hàng».
  4. 3 NHẸ chữ của Sonnet (câu riêng cho `sk-` trơn, nói rõ đường dẫn, mẫu `opencode.json` đầy đủ).
  5. `[loi] sapNguoi.json ENOENT`: do `capNhat` chạy chồng, dùng chung tệp tạm → `TepSapNguoi` xếp hàng (may.ts). Không phải «thiếu tệp lần đầu».
- Kiểm (19/12 ~01:30): `orca plugin test plugin` **304/304** trên bản cuối (trước khi thêm 3 phép thử bịt HỞ; các phép thử mới chạy trong lượt ca cố ý sai). tsc sạch. Trọn **190 ca cố ý sai** theo 12 nhóm: 189 trượt đúng, 1 trượt vì quá giờ (`dong() không đóng máy chủ`, đúng bản chất ca). 3 ca HỞ lần đầu (`vt-9`, `vt-12`, `vt-13`) đã bịt (phép thử `baseCua` mẫu Account ID; `khuyen-mai-kieu.test.ts`) và nay trượt đúng. Ca `sap-nguoi` trong `thu-ca-sai.sh` trượt đúng (chạy riêng).
- **Bài học (19/12):** đối chứng nhóm 11 hỏng vì mã được chép GIỮA LÚC REBASE (rebase áp lại từng commit, thư mục làm việc mang mã cũ tạm thời). Đang chạy ca cố ý sai thì không rebase, không sửa worktree đó. Phép thử 413 chunked (`cong.test.ts`) vẫn chập chờn (một lần làm hỏng đối chứng; chạy lại đạt).
- PR nháp **#8** (base main). **Còn lại:** kiểm mù (Codex phần A; phần B «Nhà khác…» riêng); chụp giao diện sáng 19/12 khi anh thu nhỏ Orca.

## 18/12/2026 ~23:40 — PR #7 ĐÃ GỘP (luồng bảng Key API), đã nạp vào Orca (task_ced373f21096)

Viết 18/12/2026 ~23:40. **Phiên sau: kiểm lại trạng thái thật trước khi làm** (`git log -3 origin/main`, `orca plugin list --json`, `orca plugin logs local.phien-cache`, cổng 3101).
Kỹ năng nên gọi: `orca-plugin-authoring`, `orchestration`, `agent-skills:frontend-ui-engineering`, `ux-ui-audit:ux-ui-audit`, `agent-skills:security-and-hardening`.
- Thủy Còi gộp bằng merge commit `c3738922` (head `43a4926`). Người soát: Sonnet kiểm mù (1 NẶNG, 4 VỪA) → xác nhận hẹp lần 1 (CHƯA ĐẠT: lệnh `.cmd`, 5 phép thử hở) → lần 2 ĐẠT; Duet vòng 1 DUYỆT kèm 1 VỪA (`sk-` trơn), đã sửa.
- Đã sửa: «Thử key» chỉ hỏi điểm cần xác thực (OpenRouter `/key`; NVIDIA không có → «CHƯA KIỂM ĐƯỢC», không gửi key; đo 18/12: OpenRouter/NVIDIA `/models` trả 200 cả khi không key); lưu key đầu tiên tự tạo token nội bộ; Bước 3 chỉ `goi_cong.py opencode -- opencode` + mẫu `opencode.json`, cổng theo Cài đặt; `goi_cong.py` tìm lệnh bằng `shutil.which` (OpenCode npm là `.cmd`); chặn dán nhầm (`csk-`, `sk-` trơn, `TÊN=`, `$env:`, `apikey=`, nháy, `Bearer`); lỗi thao tác hiện tại dòng key; nhãn tự đặt không trùng.
- Kiểm: `orca plugin test plugin` 284/284; tsc sạch; `test_goi_cong.py` 14/14, `test_vong1.py` đạt; ca cố ý sai `lb-1..27` 27/27, `xn-1..13` 13/13, `py-2` trượt đúng.
- Nạp: `D:/orca-phien-cache` fast-forward lên `c3738922`; `orca plugin dev reload` → running, restarts 0, không cần duyệt quyền lại; Orca nghe `127.0.0.1:3101`. Log có dòng cũ `[loi] sapNguoi.json ENOENT` (phần Phiên & cache, có từ trước, chưa xét).
- **Chưa làm:** chụp giao diện thật (để sáng 19/12 khi anh thu nhỏ Orca được: `orca plugin shot --act` cần cửa sổ Orca ẩn); anh thử với key thật.
- **Nhánh lớn** `DungHoang1985/key-api-vong-tiep-2`: đã đưa lên PR #7 (worktree `%USERPROFILE%/orca/workspaces/orca-phien-cache/vt2-rebase`, nhánh cục bộ `vt2-rebase`), thêm model đề xuất có nhãn việc, ca cố ý sai cho «Nhà khác…»/khuyến mại/key chờ xóa, 3 NHẸ về chữ của Sonnet. Bàn giao chi tiết ghi trong TIEN-DO của nhánh đó.
## BÀN GIAO 18/12/2026 ~23:30 — vòng tiếp Key API (task_390d294e3a53), dừng vì phiên vượt 400K token

Viết 18/12/2026 ~23:30. **Phiên sau: kiểm lại trạng thái thật trước khi làm** (`gh pr view 7`, `git log -4 origin/DungHoang1985/key-api-vong-tiep-2`, `orca plugin list --json`, `orca plugin logs local.phien-cache`).
Kỹ năng nên gọi: `orca-plugin-authoring`, `orchestration`, `agent-skills:frontend-ui-engineering`, `ux-ui-audit:ux-ui-audit`, `agent-skills:security-and-hardening` (phần «Nhà khác»).

### PR #7 (nhánh `DungHoang1985/key-api-luong-bang`, head `ee364e78`): ưu tiên, anh Dũng không thêm được key OpenRouter
- Nguyên nhân gốc (chụp bảng thật bằng `orca plugin shot`; worker và cổng 3101 chạy bình thường): bảng mở ở thẻ «Cổng»; nút «Thêm»; Nhãn bắt buộc mà không ghi rõ; lỗi chỉ hiện ở đầu bảng, ô key bị xóa trắng; worker không ghi log kết quả `key.them`.
- Đã sửa: bảng mở ở thẻ Key, hướng dẫn 3 bước, nút «Lưu key», nhãn tự đặt, kết quả dưới nút, «Thử key» ĐẠT/LỖI, cắt khoảng trắng khi dán, chặn key mang tiền tố nhà khác (`key_khac_nha`), log mã lệnh (không ghi đầu vào), model mặc định mới (OpenRouter đã gỡ `meta-llama/llama-3.3-70b-instruct:free`). 264/264; ca cố ý sai `lb-1..lb-9` trượt đúng.
- Kiểm mù: Codex hết hạn mức 5 giờ (đặt lại 01:04 19/12). Phiên Claude Sonnet dạng terminal `term_8f169d1e` đang kiểm mù; kết quả ghi vào `%TEMP%/claude/s/520175839482/scratchpad/kiem-mu-pr7.md` (chưa có lúc viết bàn giao). Đọc kết quả, sửa điểm NẶNG/VỪA, rồi nhả và đóng terminal đó.
- Thủy Còi chọn: chờ kiểm mù đạt → Thủy Còi gộp và nạp → anh thu nhỏ Orca → chụp đủ trạng thái (`orca plugin shot --act` cần cửa sổ Orca ẩn) → xin ý kiến soát trải nghiệm từ Codex, Antigravity, Grok (ảnh + cách làm) và Muse (cách làm + mô tả chữ) → gộp thành bảng, sửa điểm NẶNG/VỪA, chụp lại. Mọi tác tử mở dạng terminal, xong thì nhả ngay.
- Đã soạn sẵn: `docs/key-api/MO-TA-MAN-HINH-PR7.txt` (8 màn hình, dựng từ bộ kiểm bảng nối với worker thật). Bản nháp «Cách dùng tab Key API»: `docs/key-api/CACH-DUNG.md` (nhánh lớn; chưa có hình). Worktree tạm của PR #7 ở scratchpad: dọn bằng `git worktree remove` khi xong.

### Nhánh lớn `DungHoang1985/key-api-vong-tiep-2` (đã đưa lên trên PR #7; một commit WIP, chưa mở PR)
Đã làm (tsc sạch; key-api 157/157 trước khi rebase, chưa chạy lại sau rebase):
1. Nợ cổng: bỏ ca `v1-6`. `thu-ca-sai-key-api.py --kiem-doan` kiểm nhanh mọi ca tìm thấy đoạn cần đổi; 4 ca mẫu hỏng phải bị bắt; luôn chạy trước mọi lượt. Nó bắt được 5 ca py hỏng chỉ vì CRLF (đã sửa bằng `doc_tep`) và một ca bị làm hỏng khi sửa mã. Có thêm `--nhom i/n` để chạy theo nhóm nhỏ và `--liet-ke`.
2. Nợ Duet: (a) `MA_CHU` đủ câu cho mọi mã; phép kiểm tĩnh `mọi mã worker trả bảng có câu giải thích`, có ca cố ý sai. (b) Key chờ xóa mà đọc lỗi không còn làm nạp thiếu; mỗi lần nạp thử xóa lại (`vong2.test.ts`; `diem-ra.test.ts` đổi kỳ vọng).
3. Tin khuyến mại: `khuyen-mai-du-lieu.ts` (24 nhà, sinh bằng `cong-cu/cap_nhat_khuyen_mai.py --tu-tep`), `khuyen-mai-kieu.ts`. Bảng hiện khi bật `taiTinKhuyenMai`, có ngày kiểm, link nguồn, «cần cập nhật» khi quá 14 ngày. Script có `--muse`, `--kiem`, `--tu-kiem` (11 ca sai bị bắt).
4. Nhà mới: Z.ai, Cloudflare (Account ID 32 hex), SambaNova, Cohere, Alibaba (tên miền cũ dashscope-intl, tài liệu ghi vẫn dùng được), Nebius; đã đối chiếu tài liệu chính thức. Mistral ghi chú «không còn miễn phí» (docs.mistral.ai xác nhận). «Thử key» gặp 404 thì báo `thu_khong_ho_tro`.
5. «Nhà khác…» (5b): `nha.them`/`nha.xacNhan`/`nha.xoa`. URL https, tên miền công khai, không cổng, không `?`, kết thúc `/v1`. Chưa xác nhận thì cổng, `key.thu` và danh sách đích đều không gửi key. Cấu hình ở `keyApi.nhaKhac`. Còn key thì không xóa nhà được. Phép thử ở `vong2.test.ts`. **Cần kiểm mù riêng.**

**Còn lại:**
- Chạy lại `orca plugin test plugin` sau rebase.
- Thêm ca cố ý sai cho mục 3–5: chưa xác nhận vẫn gửi; kiemBaseKhac bỏ kiểm IP; bỏ `baseCua` trong `goiMot`; key chờ xóa đọc lỗi vẫn chặn.
- Chạy trọn ca cố ý sai theo nhóm: `--nhom 1/12` … `12/12`, mỗi nhóm một lượt qua `cho_may.py --nhe`.
- Phần (3) model đề xuất: kết quả Muse ở `docs/key-api/model-de-xuat-muse-18-12.json`. Đối chiếu 18/12 thấy nhiều tên SAI:
  - OpenRouter :free đang có: `nvidia/nemotron-3-ultra-550b-a55b:free`, `nvidia/nemotron-3.5-super-vl:free`, `z-ai/glm-5.3:free`, `google/gemma-4-31b-it:free`. KHÔNG có: `cohere/north-mini-code:free`, `z-ai/glm-4.7-flash:free`, `meta-llama/llama-3.3-70b-instruct:free`.
  - Google miễn phí: `gemini-4-hydrogen`, `gemini-3.8-flash`, `gemini-3.6-flash`.
  - Groq: `qwen/qwen3.8-27b` (preview), `openai/gpt-oss-120b`, `openai/gpt-oss-20b`, `llama-3.3-70b-versatile`.
  - Cerebras: `qwen-3.8-27b`, `gpt-oss-120b`, `inkling-2-small`.
  - SambaNova: `MiniMax-M3.1-Flash`, `GLM-5.3`, `gpt-oss-120b`, `gemma-4-31B-it`.
  - Cohere: `command-a-plus-05-2026`, `command-a-reasoning-08-2025`.
  - Cloudflare: trang ghi tên trần `qwen3.8-27b`, `gpt-oss-120b`, `gemma-4-26b-a4b-it`, `llama-3.3-70b-instruct-fp8-fast`; tiền tố `@cf/<org>/` chưa kiểm.
  - NVIDIA: mã API chưa đối chiếu được (trang chỉ hiện tên ngắn).
  - Việc tiếp: danh sách đề xuất có nhãn việc (viết mã, tiếng Việt, đọc dài), sắp thứ tự xoay; mặc định dùng danh sách đó; anh sửa được; có ca kiểm và ca cố ý sai.
- Muse soát sơ bộ diff, mở PR, kiểm mù (Codex sau 01:04 19/12; riêng phần «Nhà khác»).

## 18/12/2026 ~17:55 — PR #6 ĐÃ GỘP, tab Key API đã nạp vào Orca

**Phiên sau: kiểm lại trạng thái thật trước khi làm** (`git log -3 origin/main`, `orca plugin list --json`, `orca plugin logs local.phien-cache`). Kỹ năng nên gọi: `orca-plugin-authoring`, `orca-cli`.
- Gộp bằng merge commit `b35a1837` (head `46a7209b`, Duet đã duyệt).
- Cổng ca cố ý sai đủ 126 ca (hai đợt, không đổi mã): 124 trượt đúng, 1 trượt quá giờ (`dong() không đóng máy chủ`), 1 CA HỎNG `v1-6` (đoạn cần đổi không còn; `xh-9l` phủ).
- Orca nạp `D:\orca-phien-cache\plugin` (bản dev). Đã lên 0.5.0, anh Dũng duyệt quyền mới `secrets:own`, fingerprint `ap1-4d2e62fdd17026b5e277884693dc2618`. Cổng nghe `127.0.0.1:3101`.
- Làm ấm cache: công tắc đã lưu còn nguyên; lúc kiểm không phiên nào đang mở bật làm ấm nên chưa quan sát được lượt giữ ấm sau nạp lại.
- `orca plugin dev request` không gọi được lệnh của tab Key API (`not_permitted`): CLI luôn lấy `contributionId` của bảng đầu tiên trong manifest. Bảng thật gửi đúng `key-api` (đọc mã Orca, chưa bấm thử).
**Việc còn lại:** (1) PR sau: sửa/bỏ ca `v1-6` và thêm phép kiểm nhanh «mọi ca đều tìm thấy đoạn cần đổi» (ca hỏng đã gặp lần thứ hai); (2) anh thử tab với key thật.

## BÀN GIAO 18/12/2026 ~03:45 — chạy trọn ca cố ý sai trên bản cuối (PR #6, task_7a8abdd375c2)

Viết 18/12/2026 ~03:45. **Phiên sau: kiểm lại trạng thái thật trước khi làm** (`git log -3`, PR #6, các lệnh kiểm ở bàn giao dưới). Kỹ năng nên gọi: `orca-plugin-authoring`, `orchestration`.
Trọn **123 ca** cố ý sai (122 + `xh-9u` mới) một lượt trên bản cuối: **122 trượt đúng**, 1 trượt quá giờ (`dong() không đóng máy chủ`: treo là đúng bản chất ca), **0 HỞ**. Lượt đầu (trên 98dcec89) có 4 ca HỎNG vì đoạn cần đổi không còn khớp mã sau phản biện lần 2 (`v1-1` không dọn dữ liệu cũ, `xh-9h`, `xh-9i`, `xh-9o`): đã sửa định nghĩa ca (không đổi mã), nay trượt đúng; `xh-9o` chỉ bỏ vế `napDu` để vế `baoVe` không đỡ hộ.
NHẸ §5b mục 5 đã sửa một nửa: `doiToken` gỡ thiếu-do-token nay dọn dữ liệu cũ (`donTrong`, +phép thử, ca `xh-9u`). Để lại: `/v1/models` hiện dữ liệu cũ khi nạp thiếu; bộ dò dùng chung danh sách từ công khai với mã; phép kiểm tĩnh «gọi lại khóa» chỉ xét `napTrong`/`donTrong`.
Kiểm: `orca plugin test plugin` 255/255; tsc sạch; `test_goi_cong.py` 12/12; `test_vong1.py` 6/6 (có cảnh báo ResourceWarning «Exception ignored» do tệp thử không đóng tệp, không làm trượt).

## BÀN GIAO 18/12/2026 ~00:30 (lần 5) — NGUYÊN NHÂN GỐC lọt key, đổi sang CỬA VÀO + một khóa ghi (PR #6, task_4b7724cfb8a4)

Viết 18/12/2026 ~00:30 (dừng vì phiên vượt 400K token). **Phiên sau: kiểm lại trạng thái thật trước khi làm** (`git log -3`, PR #6, `orca plugin test plugin`, `python -I cong-cu/key-api/test_goi_cong.py`, `python -I cong-cu/thu-ca-sai-key-api.py xh-9`).
Kỹ năng nên gọi: `orca-plugin-authoring` (testing), `agent-skills:security-and-hardening`, `orchestration` (gửi Codex soát). Nhánh `DungHoang1985/key-api-tab`, PR #6 nháp, **chưa gộp**. SHA trước `4b87cfce`; SHA sau: `git log -1`. Nhãn `cho-duet` đã được gỡ từ 17/12 13:21 (thay bằng `duet-chua-duyet`, không đụng).

**Nguyên nhân gốc (docs/key-api/NGUYEN-NHAN-GOC.md):** bất biến «không đâu chứa mảnh key» đặt trên nội dung và giữ bằng bộ lọc chạy SAU (quét lại, sửa dữ liệu đã lưu khi danh sách bí mật đổi), trong khi danh sách bí mật đổi bất đồng bộ với lần ghi và bộ lọc không phân biệt cấu trúc với dữ liệu → ba họ lỗi: đua, lọc phá dữ liệu, lọc thiếu ở HTTP.
**Cách mới:** `KhoGhi` (json-thuan.ts) là kho ghi duy nhất; mọi lần ghi `keyApi.*` và mọi lần nhận bí mật (`key.them`, `doiToken`) chạy dưới MỘT khóa; lần ghi dính mảnh → từ chối, không sửa; nhận key → quét storage trước, có mảnh thì `key_trung_du_lieu`; nạp thiếu bí mật → không nhận chữ mới (trừ `keyApi.trangThai`); mảnh của từ công khai (`tu-cong-khai.ts`) loại khỏi tập mảnh; HTTP che MẢNH không phân biệt hoa thường, luồng giữ 7+7 ký tự, tên hàm/id công cụ kiểm trên chuỗi ghép; dữ liệu cũ dọn một lần khi nạp đủ. Bỏ `locRa`, `khoSach`, `quetLai`, `locBiMat`, `locMeta`.
**Phản biện Opus chỉ đọc:** lần 1 (trước mã) 4 NẶNG 5 VỪA 3 NHẸ, lần 2 (trên mã) 1 NẶNG 3 VỪA 3 NHẸ — xử lý và phần chưa sửa ghi ở NGUYEN-NHAN-GOC.md §5, §5b, §6.

**Kiểm (18/12 ~00:25, không qua `cho_may` theo lệnh Thủy Còi vì máy bận pytest dự án khác):** `orca plugin test plugin` **254/254**; tsc sạch (TypeScript 5 + `@types/node@22` + kiểu Orca, cấu hình tạm ở `%TEMP%/tsc-key-api/tsconfig.kiem.json`); `test_goi_cong.py` 12/12, `test_vong1.py` 6/6. Ca cố ý sai: trọn bộ 118 ca chạy một lượt trên bản giữa chừng → 114 trượt đúng, 4 HỞ (đã làm chặt phép thử, chạy riêng lại: trượt đúng); thêm `xh-9q..t` (4 ca, trượt đúng). **Chưa chạy lại trọn 122 ca trên bản cuối** — việc đầu tiên của phiên sau.
**Việc còn lại:** chạy trọn ca cố ý sai; mục «chưa sửa» ở §5b; gửi Codex soát (Claude viết thì Codex soát).

## BÀN GIAO 17/12/2026 (lần 4) — LỌC Ở ĐIỂM RA sau Codex xác nhận hẹp lần 3 (PR #6, task_3691ea5bd407)

Viết 17/12/2026 ~20:15. **Phiên sau: kiểm lại trạng thái thật trước khi làm** (`git log -3`, PR #6, `orca plugin test plugin`, hai tệp `test_*.py`, `python -I cong-cu/thu-ca-sai-key-api.py xh-`). Trước mỗi lượt kiểm nặng: `python -I %LOCALAPPDATA%/thuy-coi/cho_may.py` (mã 0 mới chạy).
Kỹ năng nên gọi: `orca-plugin-authoring` (testing), `agent-skills:security-and-hardening`. Nhánh `DungHoang1985/key-api-tab`, **chưa gộp**, nhãn `cho-duet`: **lượt soát cuối là Duet kiểm mù, không gửi Codex nữa** (Thủy Còi, 17/12 tối). SHA trước `2a27126b`; SHA sau: `git log -1`.

**Vì sao đổi cách:** lỗi lọt mảnh key gặp lần thứ 4 (Codex lần 3: metadata mới khác hoa thường; tin/bản chụp đang ghi dở khi thêm key; tin trả bảng chưa lọc). Thôi vá từng đường, chặn ở hai điểm ra:
- **Hàm lọc cuối `locRa`** (`json-thuan.ts`): chuỗi dính mảnh ≥ 8 ký tự của bất kỳ bí mật nào (so không phân biệt hoa thường, hỏi danh sách bí mật HIỆN HÀNH lúc gọi) → `da-che`; khóa đối tượng dính mảnh → bỏ mục; phần tử chuỗi của mảng → bỏ.
- **Điểm ra storage — `khoSach`**: kho ghi DUY NHẤT của worker (cả danh mục key, `KhoKey` nhận qua proxy `orca` có `storage = luuTru`); ghi tuần tự; lọc lúc ghi; ghi xong mà danh sách bí mật đổi giữa chừng thì ghi lại; danh sách bí mật đổi (`BoChe.phienBan`) thì quét lại mọi khóa `keyApi.*` (chỉ đánh dấu xong khi quét trọn; quét lỗi không làm mất lần ghi); chỉ nhận khóa `keyApi.*`. `key.them` gọi `quetLai()`.
- **Điểm ra bảng**: `xu` (chỗ đăng ký lệnh duy nhất) trả `locRa(jsonThuan(ra), sach)`; `panels.post` qua `locRa`.
- **Nạp thiếu bí mật → chặn** (phản biện Opus): `KhoKey.napDu`; đọc lỗi một key/token hay kho bí mật không mở được mà danh mục có key thì `sach` từ chối mọi chuỗi ≥ 8 ký tự.
- Kiểm nhập `giongBiMat` không phân biệt hoa thường (ví dụ Codex `MNopQRstUVwx`/`mnopqrstuvwx`); `luu()` của kho-key chạy `locMeta` trước khi ghi.

**Phép kiểm:** `diem-ra.test.ts`: (1) ngẫu nhiên 8 lượt có hạt giống: mảnh key đổi hoa thường ở nhãn, dự án, model, chuỗi, goChan, tin RSS, danh mục Free-LLM/Claw; một lần ghi storage (`km.tin`/`km.chup`/`km.loc`/`models`) bị giữ SAU khi lọc trong lúc thêm K; một `key.them` song song; khẳng định lần giữ có xảy ra, storage sạch ngay sau khi thêm K, mọi lệnh đọc của bảng sạch, storage sau khi tắt sạch — **trượt trên 2a27126b** (thấy mảnh K trong storage); (2) ca Codex nhập metadata; (3) ba phép thử đơn vị `khoSach` (quét lại, ghi dở không có lần ghi sau, quét lỗi + khóa ngoài phạm vi); (4) nạp bí mật lỗi → chặn; (5) `KhoKey` thô (lớp riêng). Phép kiểm tĩnh `viPhamGhiSach` mở rộng: kho duy nhất, `KhoKey` qua proxy, `sach` so hoa thường, mọi `panels.handle`/`post` qua `locRa`, `khoSach` chỉ ghi qua `locRa`, không tệp nào khác gọi `panels.*`; 9 ca cố ý sai trong phép kiểm.
**Ca cố ý sai mới:** `xh-8a` (tắt hàm lọc cuối — phép kiểm ngẫu nhiên trượt), `xh-8b` (không quét lại), `xh-8c` (không ghi lại lần ghi dở), `xh-8d` (trả bảng không lọc), `xh-8e` (kiểm nhập phân biệt hoa thường); `xh-1d/1e/1f` viết lại theo kho mới.

**Phản biện Opus chỉ đọc (mức suy nghĩ cao nhất, tìm mọi đường ra):** 0 nghiêm trọng, 0 cao, 3 VỪA (đã sửa cả 3: nạp thiếu bí mật fail-open; `quet` đánh dấu xong trước khi quét và nuốt lỗi; phép kiểm ngẫu nhiên có thể đạt suông), 5 NHẸ. Đã sửa NHẸ 5 (khóa ngoài `keyApi.*`). **Nợ (NHẸ):** (4) bảng đọc thẳng `keyApi.km.loc` từ storage (panel.tsx ~44, 136, 399) nên có thể thấy giá trị trung gian trước lần ghi lại/quét lại; (6) phép kiểm tĩnh có thể bị lách cố ý (`host.call('storage.set')`, `orca['storage']`), `src/worker.ts` không được dò; (7) `locRa` có thể đổi `id`/`nha` thành `da-che` khi trùng tình cờ (vd. tiền tố chung `sk-or-v1`) làm mồ côi key; (8) nhãn/dự án dán nhầm key không bị xóa khỏi ô nhập khi bị từ chối. Mã hóa (base64, hex, đảo ngược): phản biện xác nhận không có mã nào sinh dạng đó, nên chưa lọc.

Kết quả kiểm (17/12/2026 ~20:16, mỗi lượt sau `cho_may.py` mã 0; không chạy trong khoảng lặng 19:25–19:55): `orca plugin test plugin` **238/238 hai lượt liền**; `tsc` sạch (`@types/node@22`); `test_goi_cong.py` 12/12, `test_vong1.py` 6/6 (`-W error::ResourceWarning`); nhóm ca cố ý sai `xh-` **19/19 trượt đúng**, đối chứng đạt (`xh-7b` lúc đầu HỞ vì lọc cuối che lớp `locMeta` → thêm phép thử `KhoKey` thô, nay trượt đúng). Phép thử mới chạy trên mã 2a27126b: 6/6 trượt. **Chưa chạy lại trọn bộ ~115 ca cố ý sai** (theo quy tắc mỗi lúc một lượt nặng); lần trọn gần nhất ở 70a26208: 105/106.

## BÀN GIAO 17/12/2026 (lần 3) — 3 chỗ phản biện nêu sau 70a26208 (PR #6, task_459c4596b72b)

Viết 17/12/2026 khoảng 18:20. **Phiên sau: kiểm lại trạng thái thật trước khi làm** (`git log -3`, PR #6, `orca plugin test plugin`, hai tệp `test_*.py`, `python -I cong-cu/thu-ca-sai-key-api.py xh-`).
Kỹ năng nên gọi: `orca-plugin-authoring` (testing), `orchestration` (Codex xác nhận một lượt cho cả 4 điểm). Nhánh `DungHoang1985/key-api-tab`, **chưa gộp**. SHA trước `70a26208`; SHA sau: `git log -1` / tin báo Thủy Còi.

Thủy Còi quyết (quyền anh Dũng giao) sửa luôn 3 chỗ phản biện nêu ngoài phạm vi, để Codex xác nhận một lượt cùng NẶNG 1:

| Chỗ | Sửa | Phép thử (trượt trên 70a26208) · ca cố ý sai |
|---|---|---|
| `kho-key.ts`: hai `key.them` đồng thời, nhãn key A lưu kèm mảnh key B thêm xen giữa | `them` qua hàng đợi `hangThem` (thân cũ thành `themThat`) | `vong1b` «kho-key: hai key.them đồng thời…» (giữ `secrets.set` của A) · `xh-7a` |
| `locMeta` chỉ dùng `coManh` | thêm `coManhThuong` (cùng luật `sach` của worker) | `vong1b` «nhãn lưu trước chứa mảnh key viết thường…» · `xh-7b` |
| `keyApi.km.tin` / `keyApi.km.chup` chưa tuần tự | một hàng đợi `xepHang` chung cho `km.loc`, `km.tin`, `km.chup`; `capNhatTin` (kiem, daXem) áp lên bản mới nhất; `capNhatChup` chỉ thay phần tải được | `khuyen-mai.test` «daXem chen giữa…», «lần kiem cũ tải hỏng free-llm không ghi đè bản chụp mới hơn…» · `xh-7c`, `xh-7d` |

Phép kiểm tĩnh `viPhamGhiSach` mở rộng: `KHOA_TIN`/`KHOA_CHUP` chỉ ghi trong `capNhatTin`/`capNhatChup` qua `xepHang`; `kho-key.ts` `them` phải qua hàng đợi; có ca cố ý sai cho từng luật. `xh-7a`, `xh-7c` đã xem riêng: phép thử chạy thật cũng trượt (không chỉ phép kiểm tĩnh). `xh-1c` đổi theo hàng đợi chung.

Kết quả kiểm (17/12/2026 ~18:18): `orca plugin test plugin` 231/231 ở 2/3 lượt, lượt còn lại trượt phép thử 413 chunked (chập chờn đã biết, cũng trượt trên 70a26208 khi chạy bộ mới); `tsc` sạch (`@types/node@22`); `test_goi_cong.py` 12/12, `test_vong1.py` 6/6 (`-W error::ResourceWarning`); nhóm ca cố ý sai `xh-` 14/14 trượt đúng, đối chứng đạt (lượt đối chứng đầu từng trượt một lần, chạy lại đạt — nhiều khả năng do phép thử 413). **Chưa chạy lại trọn 110 ca** (tránh khoảng lặng đo thời gian 19:25–19:55 của Thủy Còi); lần trọn gần nhất ở 70a26208: 105/106.

**Việc nợ thêm:** phép thử 413 chunked chập chờn đã gặp nhiều lần (17/12: 2/5 và 1/3 lượt) → cần cách đo chắc hơn hoặc chặn bằng máy; ca Python RST chập chờn vẫn là nợ.

## BÀN GIAO 17/12/2026 (lần 2) — NẶNG 1 còn lại sau Codex xác nhận hẹp lần 2 (PR #6, task_41f49c267fdc)

Viết 17/12/2026 tối. **Phiên sau: kiểm lại trạng thái thật trước khi làm** (`git log -3`, PR #6 trên GitHub, `orca plugin test plugin`, hai tệp `test_*.py`, `python -I cong-cu/thu-ca-sai-key-api.py xh-`).
Kỹ năng nên gọi: `orca-plugin-authoring` (testing), `orchestration` (Codex xác nhận hẹp lần 3), `agent-skills:security-and-hardening`.
Nhánh `DungHoang1985/key-api-tab`, PR #6 nháp, **chưa gộp**. SHA trước: `351ffe13`; SHA sau: xem `git log -1` / tin báo Thủy Còi.

- **Lỗi (Codex lần 2):** `km.kiem` đọc `keyApi.km.loc` TRƯỚC khi tải mạng rồi ghi đè sau khi tải; nếu giữa chừng anh thêm key K thì danh sách gỡ chặn cũ chứa `K.com` bị ghi lại.
- **Sửa (lớp riêng):** `KhuyenMai.capNhatLoc()` là hàng đợi ghi duy nhất của `keyApi.km.loc`: mỗi lần đọc bản MỚI NHẤT, áp thay đổi, lọc `goChan` bằng `sach` hỏi ngay lúc ghi, rồi mới ghi. `kiem` tải xong mới áp; `goChan`, `locBiMat` cũng qua hàng đợi (hết mất lần gỡ chặn đồng thời).
- **Chặn tổng quát (lỗi lọt key gặp lần thứ ba):** `khoSach()` (json-thuan.ts) bọc kho storage DUY NHẤT của worker Key API, lọc sâu mọi chuỗi/khóa chứa mảnh bí mật lúc ghi. Phép kiểm tĩnh `viPhamGhiSach`: worker phải dựng `luuTru` qua `khoSach`, chỉ một `khoJson`, không dùng `orca.storage` ngoài `get`; chỉ `kho-key.ts` được dựng kho riêng (danh mục key); `KHOA_LOC` chỉ ghi trong `capNhatLoc`. Có 4 ca cố ý sai trong chính phép kiểm.
- **Phép thử:** `vong1b.test.ts` «NẶNG 1 (Codex lần 2)» đúng kịch bản Codex (giữ lần tải đầu bằng fetch giả) — **trượt trên 351ffe13** (`storage chứa key sau km.kiem`); «khoSach … bọc không lọc thì trượt»; ca NẶNG 1 cũ thêm kiểm `congHienTai().xuat()` (để lớp `Cong.locBiMat` có phép kiểm riêng, vì storage giờ được khoSach lọc lần nữa). `khuyen-mai.test.ts`: kiem ghi bản mới nhất + lọc lúc ghi; ba lần gỡ chặn đồng thời đều giữ.
- **Ca cố ý sai mới:** `xh-1` (KhuyenMai), `xh-1b` (áp lên bản đọc trước khi tải), `xh-1c` (bỏ tuần tự), `xh-1d` (khoSach không lọc), `xh-1e` (bỏ bọc khoSach), `xh-1f` (bỏ cả hai lớp: ca Codex ở mức worker trượt, đã xem riêng). Tất cả trượt đúng; `xh-1` cũ (Cong) lúc đầu HỞ vì khoSach che → đã thêm kiểm bản trong bộ nhớ, nay trượt đúng.

- **Sau phản biện (tác tử phụ Opus, chỉ đọc):** không có lỗi nghiêm trọng ở phần sửa. Đã sửa ngay một điểm do chính lần sửa này gây ra: `locSach` cắt từng trường làm mục tin thiếu `id`/`tieuDe` → phần tử mảng dính mảnh bí mật bị bỏ NGUYÊN phần tử (phép thử + ca `xh-1g`). Chưa sửa (ngoài phạm vi «đúng một điểm», báo Thủy Còi quyết):
  1. `kho-key.ts` ~170–190 (kho danh mục key, không qua khoSach): hai `key.them` chạy cùng lúc → nhãn/dự án của key A không được xét với key B thêm xen giữa (`locMeta()` chạy trước khi `push`), mảnh key B có thể vào `keyApi.keys` tới lần `nap()` sau.
  2. `kho-key.ts` ~124–133: `locMeta` chỉ dùng `coManh`, không dùng `coManhThuong` như chỗ khác.
  3. `KHOA_TIN`/`KHOA_CHUP` chưa tuần tự (mất cập nhật `daXem` khi `kiem` chạy cùng lúc; không lộ key).
  4. Phép kiểm tĩnh bắt hồi quy thật thà, không chặn cố ý lách (`orca['storage']`, hằng khóa gán lại…).
  5. Ca Codex dùng `cho(20)` chờ công tắc tải tin; chậm thì phép thử treo (không đạt giả).

Kết quả kiểm (17/12/2026 tối): `orca plugin test plugin` 227/227 (10 lượt cuối xen kẽ với bản 351ffe13: cả hai sạch; 2 lượt sớm hơn trượt phép thử 413 chunked khi máy đang tải nặng, đúng loại chập chờn đã ghi); `tsc` sạch (TypeScript + `@types/node@22`; với `@types/node@26` có một lỗi sẵn ở `thu-chung.ts:155`, tệp không đổi); `test_goi_cong.py` 12/12, `test_vong1.py` 6/6 (cả hai với `-W error::ResourceWarning`); **trọn bộ ca cố ý sai Key API 106 ca, 2 đối chứng đạt: 105 trượt đúng** (1 trượt bằng quá giờ như trước: «dong() không đóng máy chủ»), **1 HỞ chập chờn**: `py: trạm trả lỗi sớm không đọc bỏ thân (RST)` — chạy riêng 3 lần: 2 trượt đúng, 1 hở. Phần Python không đổi trong lần này; ghi vào nợ.

## BÀN GIAO 17/12/2026 — sửa 3 điểm Codex xác nhận hẹp vòng 1 (PR #6, task_27834dd88325)

Viết 17/12/2026 cuối ngày. **Phiên sau: kiểm lại trạng thái thật trước khi làm** (`git log -3`, PR #6 trên GitHub, `orca plugin test plugin`, `python -I cong-cu/key-api/test_goi_cong.py`, `python -I cong-cu/key-api/test_vong1.py`, `python -I cong-cu/thu-ca-sai-key-api.py`).
Kỹ năng nên gọi: `orca-plugin-authoring` (host-api, testing), `orchestration` (Codex xác nhận hẹp), `agent-skills:security-and-hardening`.
Nhánh `DungHoang1985/key-api-tab`, PR #6 nháp, **chưa gộp**. SHA trước: `19b8f79`; SHA sau lần sửa này: xem `git log -1` (ghi trong tin báo Thủy Còi).

| Điểm | Codex nói | Đã sửa | Phép thử (trượt trên 19b8f799) · ca cố ý sai |
|---|---|---|---|
| NẶNG 1 | Key nguyên văn còn trong `keyApi.trangThai.nghi` (model `groq/K` bị 403 rồi mới thêm key K) và trong danh sách gỡ chặn (`K.com`) | `Cong.locBiMat()` bỏ khóa nghỉ / hạn mức nhóm chứa mảnh bí mật khi nạp, trước khi lưu, và ngay khi thêm key (lưu lại ngay); `KhuyenMai.locBiMat()` lọc `goChan` khi khởi động và khi thêm key; `km.ds` lọc lần nữa; so khớp không phân biệt hoa thường cho tên miền (`BoChe.coManhThuong`) | `vong1b.test.ts` NẶNG 1 (2 ca, gồm qua khởi động lại) · `xh-1` ×2 (lớp lọc ở `km.ds` là lớp thứ hai, không có ca riêng) |
| NẶNG 5 | Lần ghi cuối khi đổi cổng lỗi → cổng mới nạp bản cũ, ngân sách tổng 1 mà nhận 200 lần hai | Giữ bản đếm trong bộ nhớ (`trangThaiNho`) cho cổng mới nạp; ghi lỗi thì dựng cờ để lịch theo lô ghi lại | NẶNG 5 (storage.set của `keyApi.trangThai` lỗi đúng lúc đổi cổng) · `xh-5` |
| VỪA 6 | `key.thu` vẫn gửi key đang chờ xóa | `khoaCua` trả null khi `choXoa` | VỪA 6 · `xh-6` |

Kết quả kiểm (17/12/2026): `orca plugin test plugin` 222/222 (3 lượt liền); `tsc` sạch; `test_goi_cong.py` 12/12; `test_vong1.py` 6/6; ca cố ý sai mới `xh-*` 4/4 trượt đúng, đối chứng đạt.

Ngoài phạm vi nhưng phải chỉnh để lượt đối chứng chạy được: phép thử «thân > 4 MB → 413» vẫn chập chờn (RST). Nguyên nhân: header `Connection: close` làm Node tự hủy socket ngay sau câu trả lời khi khách còn gửi. Đã bỏ header đó cho 413, xả dữ liệu tới khi khách gửi xong (tối đa thêm 8 MB hoặc 5 giây) rồi đóng; 9 lượt chạy liền sạch. Ca cũ «chỉ đọc Content-Length» vẫn trượt đúng.

**Việc nợ:**
- Ca cố ý sai `py: trạm trả lỗi sớm không đọc bỏ thân (RST)` chập chờn (17/12 tối: 2/3 trượt đúng): phép thử RST phụ thuộc thời điểm; cần cách tái hiện chắc chắn hơn.
- `cong-cu/key-api/test_vong1.py` dòng ~95, 98, 155 dùng `open(...).read()` khi đọc PID/trạng thái → `ResourceWarning` dưới `-W error::ResourceWarning` (Codex nêu). Đổi sang `with` hay `Path.read_text()`. Chưa sửa (anh/Thủy Còi dặn để lần sau).
- Ca cũ «Worker không ghi tệp sắp nguội» hở sẵn từ `main`.
- Chưa chạy lại trọn 96 ca Key API + 134 ca cũ sau lần sửa này (chỉ chạy các ca `xh-*`, ca Content-Length và đối chứng).

**Bước 0 trên Orca thật (chưa đo, cần anh cho nạp bản dev và duyệt `secrets:own`):** `secrets.protection` thật và lưu/đọc qua khởi động lại; `listen`/`fetch` trong worker; `contributionId` thật của panel (`orca plugin check` dùng `panel` nên tab báo `not_permitted` ở đó; sai thì sửa hằng `PANEL_KEY`); tắt plugin giải phóng cổng; ghi Credential Manager từ worker; thử key thật và OpenCode thật.

## Sửa theo Codex kiểm mù vòng 1, PR #6 (17/12/2026, task_a04125621b5e)

Phiên sau: kiểm lại trạng thái thật trước khi làm (`git log`, PR #6, các phép thử bên dưới). Kỹ năng nên gọi: `orca-plugin-authoring`, `orchestration`.

| # | Mức | Điểm | Xử lý | Phép kiểm (trượt trước khi sửa) |
|---|---|---|---|---|
| 1 | NẶNG | Key lọt qua trường dự án / tên model | ĐÃ SỬA: mọi trường tự nhập qua `giongBiMat`/`BoChe.coManh` (mảnh ≥ 8 ký tự của key mới và mọi bí mật đã lưu); lọc metadata, model, chuỗi đã lưu khi nạp, khi thêm key, trước khi trả | `vong1.test.ts` điểm 1 (3 ca) + bộ dò mọi lệnh bảng; ca sai `v1-1` ×3 |
| 2 | NẶNG | Ghép lại key từ SSE sau `finish_reason` | ĐÃ SỬA: index đã kết thúc thì delta có nội dung bị từ chối (cả tool arguments); chunk usage không choice vẫn nhận | điểm 2 (2 ca) + dò SSE ngẫu nhiên 40 luồng; `v1-2` |
| 3 | NẶNG | Thu hồi bị Đổi token đang chờ ghi đè | ĐÃ SỬA: Đổi/Thu hồi tuần tự, Thu hồi khóa xác thực ngay và tăng số thế hệ | điểm 3; `v1-3` ×2 |
| 4 | NẶNG | OpenCode sống lâu hơn trạm | ĐÃ SỬA: tạo/kiểm Job trước, sinh con TẠM DỪNG, gán Job, chỉ chạy khi gán được; lỗi thì hủy con, đóng handle | `test_vong1.py` Diem4 (2 ca); `py v1-4` ×2 |
| 5 | NẶNG | Mất ngân sách khi tắt/đổi cổng | ĐÃ SỬA: đánh dấu lưu khi trừ lượt; tắt/đổi cổng: dừng, hủy lượt, ghi lần cuối rồi mới bỏ cổng; lưu lỗi giữ cờ | điểm 5 (2 ca); `v1-5` ×2 |
| 6 | VỪA | Xóa báo thành công dù key còn trong secrets | ĐÃ SỬA: tắt + chờ xóa trước, bỏ metadata chỉ khi xóa được, trả `xoa_loi` | điểm 6; `v1-6` |
| 7 | VỪA | SSE bỏ hạn giờ trước byte đầu | ĐÃ SỬA: header chỉ gửi khi có byte dữ liệu đầu, hạn giờ chạy tới đó, lỗi trả JSON | điểm 7; `v1-7` |
| 8 | VỪA | Trần 1 MiB không theo byte | ĐÃ SỬA: ghép đệm bằng Buffer, đo byte từng sự kiện trước khi phân tích | điểm 8; `v1-8` |
| 9 | VỪA | Luồng bị cắt báo thành công | ĐÃ SỬA: hết luồng thiếu `[DONE]` mà còn choice mở → sự kiện lỗi, không ghi ok, không thử lại | điểm 9; `v1-9` |
| 10 | VỪA | Nghỉ sai phạm vi dự án | ĐÃ SỬA: phạm vi cap/key/nhom/capNhom; lỗi xác thực chỉ riêng key; hạn mức đo được lưu theo dự án; 429 theo phút chung dự án | điểm 10 (3 ca); `v1-10` ×3 |
| 11 | VỪA | 400 gửi lại lịch sử sang nhà dự phòng | ĐÃ SỬA: chỉ thử tiếp với HTTP 401/402/403/429/5xx | điểm 11; `v1-11` |
| 12 | VỪA | Khách ngắt qua trạm chưa hủy kết nối lên cổng | ĐÃ SỬA: luồng theo dõi socket khách, mất khách thì shutdown kết nối lên cổng | Diem12 (2 ca: trước header, giữa SSE); `py v1-12` |
| 13 | VỪA | Thiếu điều khiển cấu hình trên bảng | ĐÃ SỬA: sửa đích/thứ tự chuỗi, chọn nhà nhận, ngân sách, giới hạn ngày từng key (`key.gioiHan`), gỡ chặn | `panel.test.tsx` điểm 13 (3 ca); `v1-13` ×2 |
| 14 | VỪA | Deactivate bỏ sót tác vụ mạng | ĐÃ SỬA: tín hiệu hủy theo vòng đời; `key.thu`, tải tin gắn vào; tắt thì không tải nguồn kế | điểm 14 (2 ca) + kiểm tĩnh `signal` mọi lệnh `goiRa`; `v1-14` ×2 |
| 15 | NHẸ | Phép thử để lại tệp chứa token/prompt giả | ĐÃ SỬA: thư mục tạm tự dọn, đọc bằng context manager, chạy với `-W error::ResourceWarning` | Diem15; `py v1-15` |

Lỗi cùng loại gặp lần hai, đã chặn bằng máy: bộ dò mọi lệnh bảng (key ở mọi trường chữ, lệnh mới thiếu mẫu thì trượt); dò SSE ngẫu nhiên; kiểm tĩnh `signal` cho mọi lệnh `goiRa`; tệp nguồn Key API phải là LF; bộ chạy ca cố ý sai có lượt đối chứng (bản sao không sửa phải đạt; lượt này đã bắt được hai lỗi của chính bộ chạy: `-m unittest` dưới `-I` không nhập được mô-đun, và ghi bản sao ở chế độ văn bản sinh CRLF).

**Kết quả kiểm (17/12/2026):** `orca plugin test plugin` 218/218; `tsc` sạch; Python (máy chưa cài pytest, chạy unittest từng tệp, có `-W error::ResourceWarning`) `test_goi_cong.py` 12/12, `test_vong1.py` 6/6; ca cố ý sai Key API **96/96 trượt đúng** sau 2 lượt đối chứng đạt (71 cũ + 24 vòng 1 + 1 trạm RST; 1 ca trượt bằng quá giờ đúng bản chất: «dong() không đóng máy chủ»); 134 ca cũ của plugin chạy lại với lượt đối chứng đạt.

Thêm ngoài 15 điểm (thấy khi chạy lại): (a) trạm Python trả lỗi sớm mà chưa đọc thân thì Windows gửi RST, khách không đọc được 401 → đọc bỏ thân trước khi trả lỗi, phép thử lặp 20 lần (trượt trên mã cũ) và ca sai; (b) cổng trả 413 rồi hủy socket ngay → cùng loại RST, gặp lần hai → cắt sau khi gửi xong câu trả lời (tối đa 1 giây), phép thử 413 lặp 10 lần. Ca (b) **chưa tái hiện ổn định trên mã cũ** (3/3 lần đạt; chỉ thấy 1/8 lượt chạy cả bộ khi máy tải nặng), nên là sửa phòng ngừa. (c) Ca cũ «Worker không ghi tệp sắp nguội» vẫn **hở sẵn từ `main`** (lần chạy bộ báo trượt là do phép thử 413 chập chờn; chạy riêng thì hở). Không sửa ở đây.

Commit chỉ đổi kết thúc dòng tách riêng (`e2f6af6`, `git diff --ignore-cr-at-eol` rỗng) để diff sửa dễ đọc.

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

## Dừng 18/12/2026 06:47 (anh Dũng tắt máy 07:00) — PR #6 CHƯA gộp
Head vẫn 46a7209b. Chưa chạy cổng nào xong: `orca plugin test plugin` xếp hàng qua `cho_may.py` ~10 phút chưa ra kết quả, đã dừng. Chưa `gh pr ready`, chưa gộp.
**Phiên sau: kiểm lại trạng thái thật (head còn 46a7209b không), rồi:** cổng qua `cho_may.py --cho-phut 180 --chay --` (`orca plugin test plugin`; tsc theo `%TEMP%/tsc-key-api/tsconfig.kiem.json`; `test_goi_cong.py`; `test_vong1.py`; trọn `cong-cu/thu-ca-sai-key-api.py`), đạt hết thì `gh pr ready 6` + `gh pr merge 6 --merge` (không squash, không xóa nhánh). Không nạp plugin vào Orca của anh.
**Nợ Duet nêu:** (1) bảng chỉ hiện «Mã: xoa_loi», chưa có câu giải thích; (2) key vừa đọc lỗi vừa xóa lỗi kéo dài thì plugin tạm không nhận chữ mới tới khi kho mật khẩu Windows chạy lại.

## Cập nhật 18/12/2026 ~09:10 (dừng vì anh Dũng sắp tắt máy) — PR #6 CHƯA gộp
Head PR trên GitHub vẫn 46a7209b (commit WIP này chỉ ở máy, chưa push). Cổng đã chạy qua `cho_may.py` trên 46a7209b: `orca plugin test plugin` **257/257** (91s gồm chờ hàng; lần treo trước là chờ hàng, không phải test treo); tsc sạch (61s, chủ yếu chờ hàng); `test_goi_cong.py` 12/12 (8s); `test_vong1.py` 6/6 (7s), cả hai với `-W error::ResourceWarning`.
**Còn lại:** trọn bộ `python -I cong-cu/thu-ca-sai-key-api.py` (một lượt, qua `cho_may.py`, chưa chạy); đạt thì `gh pr ready 6` + `gh pr merge 6 --merge` (không squash, không xóa nhánh) khi head còn 46a7209b; rồi push commit TIEN-DO.md riêng.

## Bàn giao 19/12/2026 20:53 — PR #10 ĐỔI HƯỚNG (tin làm ấm tự mang lời dặn), ĐANG DỞ
**Phiên sau: kiểm lại trạng thái thật trước khi làm tiếp** (`git fetch`, nhánh `tu-main-quy-tac-chung`, HEAD có khớp commit «WIP đổi hướng» không). Phiếu giao: `%LOCALAPPDATA%/thuy-coi/giao-viec/phien-cache-pr10-doi-huong-2026-12-19.md`.
**Kỹ năng nên gọi:** orchestration (worker Orca), security-review (tin gửi vào phiên khác), phản biện chỉ đọc (tác tử Opus, đặt `model`), chạy kiểm qua `python -I %LOCALAPPDATA%/thuy-coi/cho_may.py --chay --nhe -- <lệnh>`.

**Đã làm:**
- Gỡ toàn bộ phần dò quy tắc/nhật ký của PR #10 cũ: lam-am-chay, worker, theo-doi, quet-dieu-phoi và phép thử đưa về bản main; xóa `quy-tac.ts` và `quy-tac.test.ts`; đã gộp `origin/main` (PR #13) vào nhánh.
- `lam-am.ts`: `TIN_LAM_AM` mới tự mang lời dặn: `[phien-cache] Tin tự động của plugin giữ ấm cache, không phải lời anh Dũng; không phải duyệt hay trả lời câu hỏi nào. Chỉ trả lời "." rồi dừng, không gọi công cụ.` `lam-am.test.ts` so từng ký tự và kiểm đủ ý.
- `lam-am-chay.ts`: bỏ `coQuyTacClaudeMd`, `TEP_QUY_TAC`, `PhuThuoc.coQuyTac`, lý do khóa theo quy tắc và Lớp 1. Thêm chặn gửi nhầm phiên: `nhoIdOrca` ghi thêm chiều ngược `KHOA_PHIEN_CUA_ID` (id chat → phiên gần nhất). Trước khi gửi, id chat phải vẫn chứa đúng phiên; đã sang phiên khác thì tự tắt («chat này đã chuyển sang phiên khác»); chưa biết thì chờ. Phiên đã đóng: Lớp 2 (`agents.list`) không còn phiên thì không gửi.
- `worker.ts` và `hoan-thien.test.ts`: bỏ `coQuyTac`.
- tsc: mã chính sạch; còn lỗi ở `lam-am-chay.test.ts` (chưa sửa phép thử).

**Còn lại (theo thứ tự):**
1. `lam-am-chay.test.ts`:
   - Bỏ import `coQuyTacClaudeMd`, `coQuyTac` trong `dung()`, 3 phép thử quy tắc (dòng 82–108).
   - Thêm `[KHOA_PHIEN_CUA_ID]: { '1111…': 's1' }` vào kho giả của `dung()`.
   - Thêm phép thử: chat đã chuyển sang phiên khác thì không gửi và tự tắt; thiếu chiều ngược thì không gửi, không tắt; `nhoIdOrca` ghi cả hai chiều.
2. Sửa chữ lý do khóa «Dự án chưa có dòng quy tắc…» trong `may.test.ts:65-67`, `panel.test.tsx:112,124`, `panel.check.ts:38-43` (dùng lý do có thật, vd. phiên điều phối).
3. Làm lại bản sửa «không có chữ mới vẫn quét lại» trong `theo-doi.ts` `docMuc`: `if (!r.text) return` bỏ qua lần quét cả tệp đã lỗi. Kèm phép thử tiêm bộ quét lỗi.
4. `cong-cu/thu-ca-sai.sh` (đã gộp main):
   - Giữ `MSYS_NO_PATHCONV` + `cygpath` và điều kiện đúng MỘT chỗ.
   - Xóa khối ca «# 19/12/2026: hướng dẫn chung…» và các ca cũ trỏ vào `coQuyTac` / `TEP_QUY_TAC`.
   - Sửa lại các ca quét đã đổi về bản main («Không quét cả tệp tìm lệnh giao việc», «Quét bỏ sót dòng có lệnh»).
   - Thêm ca cho chặn gửi nhầm phiên và câu tin mới.
   - Kiểm khô rồi chạy theo nhóm nhỏ ở tiền cảnh: lượt nền từng bị dừng vì thiếu bộ nhớ.
5. Thử thật 3 hãng — **VƯỚNG, cần Thủy Còi quyết:**
   - Plugin gửi bằng `orca agent send`, lệnh này chỉ nhận phiên dạng chat (terminal bị từ chối). Nhưng hook quy tắc anh Dũng (18/12) bắt mọi tác tử mở thêm phải là terminal.
   - Hướng đề xuất: mở phiên thử dạng terminal, gửi đúng `TIN_LAM_AM` bằng `orca orchestration send` / `orca terminal send` tới terminal đó, đọc câu trả lời; plugin vẫn chỉ gửi chat.
   - Hướng dẫn chung 3 hãng đã có dòng `[phien-cache]`, nên kết quả "." không chứng minh tin tự đủ. Nếu được, thêm thử cô lập.
   - Ca cố ý sai: tin thiếu lời dặn và không có tiền tố; phép kiểm phải bắt được.
6. Đo token thêm mỗi tin: so `usage` lượt làm ấm tin cũ với tin mới. Ghi vào mô tả PR.
7. Kiểm qua `cho_may.py`, rồi:
   - `orca plugin test` + tsc;
   - phản biện Opus chỉ đọc (mọi điểm sửa luôn);
   - `security-review`;
   - cập nhật mô tả PR #10 (hướng mới, lý do bỏ dò) và đẩy;
   - báo Thủy Còi SHA, số phép thử, kết quả thử thật 3 hãng, phản biện, «Kỹ năng đã dùng»;
   - sau đó Codex xác nhận hẹp cùng phiên cũ (term_e6eb3a48).
- Ghi chú về báo cáo xác nhận hẹp của Codex (9 NẶNG ở 6062a56): đa số nói về dò quy tắc, nay đã gỡ. Hai điểm còn áp: «gửi nhầm phiên» (đang xử lý) và «tim-tep chọn tệp trùng tên mới nhất» (chỉ ảnh hưởng số liệu, không ảnh hưởng gửi; nêu trong PR).

## Bàn giao 19/12/2026 ~21:45 — PR #10 hướng mới, ĐANG DỞ (hết hạn mức phiên)
**Phiên sau: kiểm lại trạng thái thật trước khi làm tiếp** (`git fetch`, nhánh `tu-main-quy-tac-chung`, HEAD có khớp commit «WIP sửa theo phản biện Opus» không). Ổ C còn ~880 MB (báo Thủy Còi 21:2x): kiểm chỗ trống trước khi chạy ca cố ý sai.
**Kỹ năng nên gọi:** orchestration, security-review, phản biện chỉ đọc (tác tử Opus, đặt `model`), chạy kiểm qua `cho_may.py --chay --nhe --`.

**Đã xong (2f4b61d + WIP này):** bước 1–4 của bàn giao 20:53; `cong-cu/kiem_kieu_dong.py` (chặn lật CRLF/LF, có trong CI); `orca plugin test` 368/368 và tsc sạch ở 2f4b61d; 12 ca mới hoặc đã sửa trượt đúng; trọn bộ ca: nhóm 0–40 trượt đúng (2 ca lỗi công cụ, chạy lại thì đạt); nhóm 40–64 hỏng vì ổ C đầy, đang chạy lại; nhóm 64–141 chưa chạy. security-review: không có phát hiện.
**Thử thật 3 hãng (tab terminal, đã đóng hết):**
- Tin mới: Claude Haiku 5.5, Codex gpt-6-luna low và Antigravity gemini-4-neon-low đều trả đúng «.», không gọi công cụ.
- Ca cố ý sai (hỏi lửng, không lời dặn): cả 3 trả lời câu hỏi («Một cộng một bằng hai/2»), nghĩa là không ra «.», phép kiểm bắt được.
- Chỉ tiền tố + câu hỏi: cả 3 vẫn ra «.», nhờ dòng `[phien-cache]` trong hướng dẫn chung. Vì vậy chưa chứng minh tin tự đủ khi thiếu hướng dẫn chung.
- Plugin gửi qua `orca agent send` (chỉ phiên chat), nên phép thử phải gửi thẳng vào terminal.
**Token thêm mỗi tin (tin cũ → tin mới, đo khi lượt trước là «.»):** Claude +42 (72→114, phần ghi cache); Codex +22 (36→58 đầu vào); Antigravity +19 (126→145).
**Phản biện Opus @2f4b61d: CHƯA DUYỆT, không có NẶNG.** Đang sửa trong WIP này:
- Đã viết, CHƯA nối vào worker và CHƯA có phép thử:
  - `lam-am-chay.ts`: hai bảng id ghi tuần tự (`noiTiep`); bảng xuôi cũng đưa mục lên cuối; thêm `quenIdOrca`, `idGuiDuoc` (một nguồn) và `lanToiDu`; xet() ghi nhật ký một lần khi thiếu id; bỏ trường `duongWs` khỏi `DuLieuPhien`.
- **Còn lại:**
  1. worker.ts:171: sự kiện có sessionId mà paneKey có nhưng không phải chat thì gọi `quenIdOrca`. congTacTatCa và lamAm.xem dùng `lanToiDu`. dsMay dùng `idGuiDuoc` thay `ids[sid]`.
  2. Phép thử: chạy chồng nhoIdOrca; 301 chat (mục vừa đổi phiên vẫn còn); quenIdOrca; lanToiDu thiếu id; phiên đóng có đủ hai bảng. Ca cố ý sai cho từng phép thử.
  3. thu-ca-sai.sh: xóa ca «Worker tự cho là phiên đã nạp» (napQuyTac, lỗi thời).
  4. tim-tep.ts: Claude/Antigravity có nhiều tệp khớp thì trả null như Codex. Sửa câu TIEN-DO cũ «tim-tep chỉ ảnh hưởng số liệu»: câu đó SAI, vì dieuPhoi/dungGiua đọc từ tệp này.
  5. kiem_kieu_dong.py:
     - Báo sai khi tệp gốc kho là CRLF và autocrlf=true. Nên dựng blob bằng index tạm (`GIT_INDEX_FILE` + `git add`), hoặc chỉ so blob với tệp `-text`.
     - cwd = toplevel.
     - Thêm `--diff-filter=MR -M`.
     - Thêm ca kiểm.
  6. theo-doi.ts: bỏ hẳn duongWs (dòng 36, 175, 187) và chú thích «kiểm CLAUDE.md». Giãn cách khi quét cả tệp lỗi liên tục.
  7. Thêm dòng «đã thay 19/12/2026: tin tự mang lời dặn, bỏ dò quy tắc» vào KIEN-TRUC-VA-KE-HOACH.md:197, HOAN-THIEN-KET-QUA.md:54-56, GD5A-KET-QUA.md:109.
  8. Chạy lại `orca plugin test`, tsc, các ca cố ý sai còn lại (từ 40). Phản biện Opus vòng 2.
  9. Cập nhật mô tả PR #10: hướng mới, lý do bỏ dò, kết quả 3 hãng, token. Đẩy nhánh, báo Thủy Côi, rồi Codex xác nhận hẹp (term_e6eb3a48).

## Bàn giao 20/12/2026 ~00:50 — PR #10 hướng mới: XONG phần việc, chờ CI và xác nhận
**Phiên sau: kiểm lại trạng thái thật trước khi làm tiếp** (`gh pr checks 10` đúng SHA mới nhất trên nhánh `tu-main-quy-tac-chung`, `git log -1`).
**Kỹ năng nên gọi:** orchestration, security-review, phản biện chỉ đọc (tác tử Opus, đặt `model`, tối đa 1 cùng lúc). Bộ đủ chạy trên GitHub CI, không chạy trên máy (quy tắc anh Dũng 19/12/2026).

**Đã xong:** việc 1–9 của bàn giao 21:45, phản biện Opus vòng 1 và 2, gộp `origin/main` (PR #12, #15). Chi tiết xem mô tả PR #10.
- **CI:** thêm job `ca-sai` chạy trọn bộ ca cố ý sai, chia 6 máy (`thu-ca-sai.sh --phan K/6`).
- **Sửa ba lỗi chỉ lộ ra ở bộ thử trên CI hoặc ở bản sao:**
  - `may.test` lấy đường từ `URL.pathname`; tên ngắn `RUNNER~1` thành `%7E`. Đã đổi sang `fileURLToPath`.
  - `thu-ca-sai.sh` thiếu các thư mục cạnh plugin mà `chu-cam.test.ts` (PR #12) cần.
  - Job `ca-sai` cần `fetch-depth: 0`.
- **Sửa nhận định cũ trong bàn giao 20:53:** câu «tim-tep chỉ ảnh hưởng số liệu» là SAI (cờ điều phối và cờ dừng giữa việc đọc từ tệp đó). Đã sửa: nhiều tệp khớp thì trả null.

**Còn lại / cần biết:**
1. Chờ CI xanh đúng SHA (Plugin, Python, 6 phần `ca-sai`), rồi Codex xác nhận hẹp cùng phiên cũ (term_e6eb3a48). Chưa gộp khi chưa có DUYỆT đúng SHA.
2. **Phép thử Key API phụ thuộc ngày (của main, PR #12, không thuộc PR này):** `plugin/src/key-api/panel-that.test.tsx:372` và `:392`.
   - Đồng hồ giả cố định ngày 19/12/2026, nhưng bảng tính giờ bằng `Date.now()` thật (`panel.tsx:348`, `:977`; `gioDungLai`).
   - Nên từ ngày 20/12 theo giờ máy, hai phép thử trượt, và đối chứng của `thu-ca-sai.sh` hỏng trên máy.
   - CI chạy giờ UTC, sẽ trượt sau 07:00 sáng 20/12 giờ Việt Nam.
   - Cần người làm Key API sửa (truyền `now` giả vào bảng).
3. Thư mục tạm `td-*` trong %TEMP% tạo từ 20:50 tối 19/12 (3497 thư mục, khoảng 2,37 GiB):
   - phần lớn do bộ thử TRƯỚC PR #15 để sót;
   - không chắc của riêng phiên này nên chưa xóa;
   - đã xóa 421 thư mục chắc chắn là của phiên này cùng 2 bản sao plugin.
4. Giả định chưa đo bằng sự kiện thật: phiên chat không bao giờ báo sự kiện từ pane khác dạng `structured-agent-session-<uuid>:`.
   - Nếu sai thì an toàn: không gửi nhầm, chỉ bỏ lượt và ghi nhật ký một lần.
   - Nên ghi lại một sự kiện resume trong terminal thật làm bằng chứng.
5. **Cập nhật ~02:00 20/12:** CI job `ca-sai` lộ thêm 3 lỗi, đã sửa:
   - kiểm khô chỉ xét đoạn «có mặt», nay đòi đúng một chỗ, có tự kiểm;
   - phép kiểm tệp sap-nguoi tính cả dòng trả lại biến cũ;
   - đoạn đặt biến bị trùng hai chỗ.
6. **Ca cố ý sai Key API (`thu-ca-sai-key-api.py`, của PR #12) trên CI:** quá 60 phút, có ca HỞ «v1-10: lỗi xác thực lan sang cả dự án», ca LỖI CÔNG CỤ «protection: bỏ nhánh status» và «py v1-15: máy giả không dọn tệp» (IndentationError khi đột biến `test_goi_cong.py`). Chưa đưa vào job `ca-sai`, đã báo Thủy Còi để giao người làm Key API.

## Bàn giao 20/12/2026 ~03:10 — PR #10 sửa sau kiểm mù Neon (tại 7bfa98b: 3 NẶNG, 4 VỪA, 5 NHẸ)
**Phiên sau: kiểm lại trạng thái thật trước khi làm tiếp** (`gh pr checks 10` đúng SHA mới nhất, `git log -1`).
**Kỹ năng nên gọi:** orchestration, phản biện chỉ đọc (Opus, tối đa 1), security-review. Bộ đủ chạy trên CI; trên máy chỉ chạy phép thử của phần vừa sửa.

**Đã làm:**
- Nguyên nhân gốc của 3 NẶNG: quyết định gửi rải nhiều nơi, dựa vào dữ liệu cũ, không xác minh lúc gửi.
- Thay bằng MỘT cổng `LamAm.guiNeuDuoc`. Phương án ở `docs/PHUONG-AN-CHON-DICH-LAM-AM.md`; Opus duyệt có 3 điều kiện, đã áp cả 3.
- Sửa đủ 12 điểm của Neon. Có phép thử và ca cố ý sai cho từng điều kiện của cổng: 181 ca trong `thu-ca-sai.sh`, 5 ca Python cho `kiem_kieu_dong.py`, tất cả chạy trên CI.
- Tin làm ấm thêm «không làm tiếp việc đang dở». Thử thật lại 3 hãng: đều trả «.», không gọi công cụ; ca thiếu lời dặn cả 3 trả lời câu hỏi.

**Lần chạy CI đầu ở cc260fe:** 4 ca HỞ do phép thử yếu, đã siết và chạy lại trên máy, nay trượt đúng:
- id chỉ có chữ số;
- cặp chưa xác minh;
- thiếu ca A→B→A;
- thiếu ca mất chiều ngược.

**Còn lại / cần biết:**
- Chờ CI xanh đúng SHA mới, rồi Neon xác nhận hẹp.
- Antigravity chưa làm ấm được: chỉ chạy dạng terminal, `orca agent send` chỉ gửi chat.
- Rủi ro còn lại đã chấp nhận, ghi trong phương án: chat `/clear` mà Orca chưa phát sự kiện.
- Ngoài PR này: phép thử Key API `panel-that.test.tsx:372,392` phụ thuộc ngày thật; trên máy đã trượt, CI sẽ trượt sau 00:00 UTC 20/12.

## Bàn giao 20/12/2026 ~05:00 — PR #10 sửa sau xác nhận hẹp Neon (tại e8ca89b: 1 NẶNG, 6 NHẸ)
**Phiên sau: kiểm lại trạng thái thật trước khi làm tiếp** (`gh pr checks 10` đúng SHA mới nhất).
**Kỹ năng nên gọi:** orchestration, phản biện chỉ đọc (Opus, tối đa 1). Bộ đủ chạy trên CI; trên máy chỉ chạy phép thử của phần vừa sửa.

**NẶNG (pha C):** trước đây không đọc lại số liệu phiên sau lúc chờ Orca. Đã sửa:
- `lyDoLuat` chạy lại toàn bộ keHoach trên số liệu mới nhất, đồng bộ, ngay trước `p.gui`; luật chặn thì bỏ lần ghi gửi.
- Đã rà các chỗ khác có `await` nằm giữa lần kiểm và lần gửi:
  - bảng id đi tuần tự trong hàng đợi id;
  - công tắc được kiểm cùng lúc ghi (`ghiNeuBat`);
  - số liệu phiên nay được kiểm lại sau lần ghi.

**6 NHẸ:**
- `--environment local` cho lệnh orca;
- Antigravity: USER_INPUT bị hủy không gỡ cờ;
- `theo-doi` cập nhật `workspaceId`/`xa`; chú thích `may.ts`;
- ca cố ý sai cho `bao`/`daBao`;
- ghi nhật ký khi lỗi đọc bảng id;
- `timeout -k 10 600` cho cả đối chứng.

**Ca cố ý sai:** thêm 9 ca mới (cộng 4 ca đã cập nhật đoạn mã), tổng 190. Cả 13 ca này đã chạy trên máy và trượt đúng. Ca «kiểm lại bỏ qua khóa tổng» không đưa vào vì `mo` là hằng.

**Còn lại:** chờ CI xanh đúng SHA, rồi Neon xác nhận hẹp. Phép thử Key API phụ thuộc ngày (`panel-that.test.tsx:372,392`, ngoài PR này) nay đã qua 00:00 UTC, có thể làm job Plugin đỏ.
## Bàn giao D3 · 22/12/2026 · HTTP 402 khi gọi model

- HTTP 402 cho nghỉ riêng cặp key/model theo bậc 5, 10, 20, 40, 60 phút. Khách nhận `model_402` nếu không có ứng viên thay thế. Cùng key có thể gọi model khác ngay trong lượt. 403 cấm model vẫn là `model_cam`.
- «Thử key» trả 402, mã khác báo hết tiền và hạn cũ ở cấp key vẫn áp dụng cho cả key. Không chuyển đổi dữ liệu đã lưu. Không thay điều kiện thử tiếp.
- Thẻ key nhận số lượng và giờ thử lại sớm nhất riêng cho 402 và 403. Bảng cũ thiếu trường mới vẫn dùng được. Dòng lỗi yêu cầu dùng lời giải thích chung. SambaNova vẫn tạm tắt.
- Sau kiểm mù Duet, nếu mọi model đang bật của nhà đều đòi tiền với key này, thẻ báo đỏ. Hết nghỉ mà lỗi gần nhất vẫn là `model_402` thì chờ thử lại. Cảnh báo 90% vẫn kèm thông tin 402.
- Trong một lượt, sau khi hai model khác nhau của cùng key trả 402, cổng bỏ qua các ứng viên còn lại của key đó để chừa lượt cho key khác. Lượt mới vẫn có thể gọi model khác của key đó.
- Tổng cộng thêm 9 phép thử, giữ 21.323 chuỗi đối chiếu và thêm 8 ca cố ý sai Key API (549 lên 557). GitHub Actions kiểm toàn bộ. Chờ Duet xác nhận hẹp trước khi gộp.

## Bàn giao 22/12/2026 21:37 · Sửa theo báo cáo kiểm toán plugin

**Phiên sau: kiểm lại trạng thái thật trước khi làm tiếp** (`gh pr checks`, `git log -1`). **Kỹ năng nên gọi:** orchestration (Codex kiểm mù).

- **Lỗi nhà cung cấp (`loi.ts`)**: chỉ mã HTTP và mã có cấu trúc (`error.code`, `type`, `status`, `details[].reason`) được cho nghỉ cả key. 400 chỉ nhận mã, hoặc đúng câu mở đầu «API key not valid/expired» của Google. 5xx không bao giờ nghỉ cả key. 403/429 chỉ có chữ đòi tiền thì nghỉ riêng model. Z.ai hết tiền là 429 kèm mã 1113 (docs.z.ai/api-reference/api-code).
- **Đổi theo**: «Thử key» gặp 403/429 chỉ có chữ đòi tiền, không có mã, nay báo «nhà chặn» hoặc «hết lượt», không báo «cần nạp tiền».
- **Phiên `working` luôn hiện**, im từ 30 phút thì bảng và thanh trạng thái ghi đã im bao lâu. Thay luật 16/12 «working cũng ẩn»; `waiting`, `blocked` vẫn ẩn theo luật cũ. Trạng thái kẹt thì phiên còn trên bảng tới khi rời danh bạ Orca.
- **NHẸ**: `den402` là giờ hẹn theo model đang bật (null: thử được ngay); luồng SSE im 120 giây thì cắt, dòng giữ kết nối tính là còn sống; PowerShell gọi bằng đường dẫn đầy đủ; hàng chờ đặt tên bỏ mục đã xét và mục quá 24 giờ.
- **Đã bỏ mã làm ấm**: cờ `lamAm` của bước, `dieuPhoi`, `dungGiua`, `coLenhDieuPhoi`, `RetryHintTracker`, `donCongTacCu` (kho trên máy này đã dọn: `lamAm.phien` rỗng). Giữ hai bảng `lamAm.idOrca`, `lamAm.phienCuaId` và ba trường của `may.ts`.
- **Ca v1-5**: đã gắn tên phép thử mong đợi, ra khỏi danh sách nợ. Gốc của lần «lỗi công cụ» ở run 50978200546 CHƯA chốt, còn hai khả năng: đầu ra có chuỗi thuộc `DAU_LOI_NAP`, hoặc dòng `ℹ tests` / `ℹ fail` bị mất hay chen chữ. Lặp lại thì đọc mục «LÝ DO LỖI CÔNG CỤ» trong log.
- **Chưa làm**: thử trong Orca đang chạy, gọi nhà cung cấp bằng key thật, Codex kiểm mù.

## Bàn giao 23/12/2026 00:01 · PR #29 sửa sau kiểm mù Duet (tại 6c61ca0: 0 NẶNG, 4 VỪA, 3 NHẸ)

**Phiên sau: kiểm lại trạng thái thật trước khi làm tiếp** (`gh pr checks 29`, `git log -1`). **Kỹ năng nên gọi:** orchestration (gửi lại Duet xác nhận hẹp).

- **Một bảng phân loại duy nhất**: `BANG_LOI` trong `plugin/src/key-api/loi.ts` (nhà, mã HTTP, mã lỗi → mã nghỉ, phạm vi, có thử ứng viên kế). Nhà đổi mã thì thêm dòng ở đó và một dòng mẫu trong `loi.test.ts`.
- **Tài liệu chính thức xác nhận** Alibaba `insufficient_quota` (429) là vượt token mỗi giây/phút, `Arrearage` (400) là nợ tiền. SambaNova cũng dùng `insufficient_quota` cho giới hạn tốc độ (Duet chưa nêu).
- **Thêm vào bảng**: Z.ai 1316/1317 (chạm hạn 5 giờ/7 ngày), Cloudflare 3036/5035, OpenRouter `limit_source`, Alibaba quá hạn hóa đơn và hết ngân sách.
- **«Hết hạn mức ngày» và giờ chờ viết trong câu** chỉ đọc ở mã và câu lỗi của nhà, không dò cả thân.
- **Hạn im SSE 10 phút** (thay 120 giây). `fetch` của Node tự cắt sớm hơn, sau 300 giây im, nên hạn này chủ yếu chặn nhà tự nhập. Lệnh công cụ mà nhà im hơn 5 phút vẫn bị cắt ở nhà có sẵn; chưa đo với Z.ai thật.
- **Chữ thanh trạng thái tối đa 64 ký tự**: đọc trong bộ kiểm dữ liệu của Orca 1.4.316 (`text: string().max(64)`, `tooltip: max(256)`); tệp `.d.ts` không ghi con số.
- **Giữ nguyên**: 400 key sai (Google) nghỉ key nhưng không thử ứng viên kế (điểm 11 cũ); 402 khi gọi model chỉ nghỉ cặp key/model (D3).

## Bàn giao 23/12/2026 01:02 · PR #29 sửa sau kiểm mù Codex (tại bc16124: 0 NẶNG, 4 VỪA, 2 NHẸ)

**Phiên sau: kiểm lại trạng thái thật trước khi làm tiếp** (`gh pr checks 29`, `git log -1`). **Kỹ năng nên gọi:** orchestration (xác nhận hẹp).

- **Khớp `BANG_LOI` rồi thì loại lỗi, phạm vi và thời gian lấy từ dòng đó**; câu chữ chỉ dùng khi không khớp dòng nào. Cloudflare 3036 luôn nghỉ tới nửa đêm UTC (cột `ngayUtc`).
- **Giờ chờ có cấu trúc** chỉ đọc ở `error`, ở gốc và RetryInfo của Google; giờ bằng 0 hay đã qua thì bỏ.
- **403 không có mã** chỉ nghỉ cả key khi câu MỞ ĐẦU bằng lời từ chối key; còn lại nghỉ cặp key/model.
- **Google**: `quotaId` ngày mà mọi mục đều ghi PerModel thì chỉ nghỉ model đó tới nửa đêm Pacific; có một mục không ghi PerModel thì nghỉ cả nhóm.
- **Hàng chờ đặt tên kiểu cũ** được ghi lại ngay khi nạp. **Phiên `working` chưa có bước đầu** cũng ghi đã im bao lâu.
- **Giữ nguyên có chủ ý**: 400 chỉ có chữ «Insufficient balance» không nghỉ key; Groq hết ngày vẫn nghỉ cả nhóm; Z.ai 1316/1317 nghỉ một phút khi nhà không gửi giờ chờ có cấu trúc.
