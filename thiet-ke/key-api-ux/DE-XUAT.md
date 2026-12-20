# Đề xuất thiết kế lại tab «Key API» cho người không chuyên

Viết: 19/12/2026, Claude (worker Orca, task_424040d813ff). Nhánh `thiet-ke-ux-key-api` (tách từ `key-api-giao-dien` ở `cedaa84`).
**Cập nhật 19/12/2026 tối:** §9 đã quyết; đang làm bước 1 (§6).
**Phiên sau:** kiểm lại trạng thái thật trước khi làm tiếp. PR #9 đang sửa song song tab Key API, nên số dòng và chữ trích dưới đây có thể đã đổi. Danh mục khuyến mại đổi hằng tuần.
**Kỹ năng nên gọi:** frontend-ui-engineering (khi làm mã), ux-ui-audit (soát sau khi làm), orchestration (giao việc, kiểm mù).

Lượt này **chỉ có thiết kế**: không sửa mã plugin. Sản phẩm gồm:
- tài liệu này;
- mẫu bấm thử tĩnh `thiet-ke/key-api-ux/mau/index.html` (mở bằng trình duyệt, số liệu giả, không gọi mạng);
- ảnh mẫu `thiet-ke/key-api-ux/anh/*-360.png` (bảng hẹp 360 px) và `*-rong.png` (màn 1280 px).

---

## 0. Tóm tắt một đoạn

Tab hiện tại bày **cách máy chạy** (cổng, token, chuỗi, nhóm dự phòng, 429, opencode.json) trước **việc anh cần làm** (có key chạy được, mở OpenCode). Đề xuất đảo thứ tự:
1. đầu tab là **một câu tổng**, ví dụ «Bạn có 3 key, 2 key đang dùng được. OpenCode sẵn sàng.»;
2. thêm key qua **trình hướng dẫn 3 bước**, nút «Kiểm và lưu» trả lời «Dùng được» hoặc nói lý do bằng lời thường kèm cách xử lý;
3. mọi chi tiết kỹ thuật vào **«Xem chi tiết»** và thẻ **«Nâng cao»**;
4. thẻ khuyến mại đổi thành **«Miễn phí»**: tự cập nhật theo lịch, tự lọc và xếp theo lợi ích, có nút **«Đăng ký giúp tôi»**. Máy làm phần lặp lại được, anh bấm captcha, điều khoản và cấp quyền. Anh Dũng chốt hướng này ngày 19/12, xem §5. Phản biện Opus chỉ ra phần đăng ký tự động cần đo thử trước khi hứa, xem §5.2 và §8.

---

## 1. Hiện trạng và chỗ khó hiểu

Nguồn: đọc `plugin/src/key-api/panel.tsx` (936 dòng), `khuyen-mai-kieu.ts`, `khuyen-mai-du-lieu.ts` (24 nhà), `nha-cung-cap.ts`, `model-de-xuat.ts`, `cong-cu/cap_nhat_khuyen_mai.py`; ảnh cũ `D:/orca-phien-cache/plugin/.orca/shots/key-api-pr9-sua-2026-12-19/` (`key.png`, `chuoi.png`, `km-360-sau.png`).
Không chụp lại giao diện thật vì bảng plugin chỉ hiện trong cửa sổ Orca, mà không được bật cửa sổ lên desktop của anh. Ảnh PR #9 chụp cùng ngày và đủ dùng.

### 1.1 Vấn đề, xếp theo mức nặng

Phần lớn các điểm này trùng với phản biện vòng đầu của Muse (§7.1).

| # | Mức | Chỗ | Vấn đề (dẫn chữ thật) |
|---|---|---|---|
| 1 | NẶNG | cả tab | Có 4 thẻ ngang hàng (Key, Cổng, Chuỗi, Khuyến mại) nhưng không chỗ nào trả lời «tôi đã dùng được chưa, việc tiếp theo là gì». Trạng thái nằm rải ở dòng cuối khung hướng dẫn: «Cổng đang nghe 127.0.0.1:3101.» |
| 2 | NẶNG | Key → Bước 3 | Người không chuyên phải tự tạo tệp `opencode.json`, hiểu «chỉ thêm mục "phien-cache" vào phần "provider"», mở PowerShell **tại thư mục dự án** rồi dán lệnh. Đây là chỗ dễ kẹt nhất. |
| 3 | NẶNG | Chuỗi | Phải hiểu «chuoi:tên», «nhà/model», «Khách phải gọi rõ…», công tắc từng model như `openrouter/z-ai/glm-5.3:free (trung gian: chuyển prompt cho bên thứ ba)` thì mới dùng được bình thường. |
| 4 | NẶNG | Cổng | «Token» dễ lẫn với «key». Nút «Đổi token», «Thu hồi token» không nói hậu quả (OpenCode đang mở sẽ mất kết nối). |
| 5 | NẶNG | Khuyến mại | 24 khung, mỗi khung là đoạn hạn mức dài trộn tiếng Anh, ví dụ «Flash ~5 RPM/20 RPD … 16.000 TPM». Câu điều kiện dài «SĐT: chưa kiểm được; quốc gia: …». Không xếp theo lợi ích cho anh, không biết nhà nào đã có key. Muốn có dữ liệu mới phải chạy script tay. |
| 6 | NẶNG | Khuyến mại | Ba nút kỹ thuật lên đầu: «Kiểm ngay», «Nhận bản mới», «Gỡ chặn tên miền». Kèm câu «RSS DEVKIT AI và hai danh mục free chỉ là đầu mối». |
| 7 | VỪA | Lưu key mới | Đường chính có 5–6 ô: nhà, key, «Nhãn», «Dự án chung hạn mức», «Account ID (32 ký tự hex)», «Nhà khác». Chỉ ô key là bắt buộc. |
| 8 | VỪA | Trạng thái key | Có 9 nhãn (dùng được, đang nghỉ, bị từ chối, cần nạp tiền, tạm tắt, mất key, không gửi, đã dùng ≥ 90%, chờ thử lại) nhưng không tách rõ «máy tự lo» với «anh phải làm». |
| 9 | VỪA | Hạn mức | «Đã dùng hạn mức: x%. Bị giới hạn (429) hôm nay: n lần»: mã 429 lộ ra mặt chính. |
| 10 | VỪA | Ngân sách | Ba ô «Mỗi key / Mỗi nhà / Toàn cổng» không có mốc gợi ý, không nói giờ đặt lại. |
| 11 | VỪA | Riêng tư | «Nhóm dự phòng» cảnh báo đúng («gửi CẢ lịch sử hội thoại sang nhà khác») nhưng không nói mặc định nào an toàn. |
| 12 | NHẸ | Bảng 360 px | Ảnh `chuoi.png`: tên model dài chiếm 2 dòng, nhiều nút cùng cỡ tranh nhau. |

### 1.2 Thuật ngữ → lời thường (dùng thống nhất trong mọi câu mới)

| Hiện tại | Đề xuất | Ghi chú |
|---|---|---|
| Cổng (127.0.0.1:3101) | đường nội bộ cho OpenCode | Chỉ hiện ở «Nâng cao» |
| Token nội bộ | mã truy cập nội bộ | Không gọi là «key» để khỏi lẫn |
| Chuỗi / `chuoi:tên` | kiểu AI: Tự chọn / Viết mã / Tiếng Việt / Đọc dài | Tên `chuoi:` chỉ hiện trong «Xem chi tiết» |
| Thứ tự đích, Lên/Bỏ | thứ tự đổi model | Ở «Nâng cao» |
| Nhóm dự phòng | cho phép chuyển sang nhà khác khi lỗi | Mặc định **tắt** |
| Trung gian | nhà chuyển tiếp (gửi câu hỏi cho bên thứ ba) | |
| 429 | hết lượt miễn phí tạm thời | Kèm giờ tự dùng lại |
| 402 | hết tiền tặng, cần nạp tiền | |
| 401/403 | nhà cung cấp từ chối key | Kèm nút «Thay key» |
| RPM / RPD / TPM | khoảng N câu hỏi/phút (hoặc /ngày) | Số gốc vào «Xem chi tiết» |
| base URL | địa chỉ máy chủ của nhà | Chỉ có ở «Nhà khác» |
| opencode.json | phần cấu hình OpenCode | Plugin tự ghi, §4.3 |
| Nhãn | tên gợi nhớ (tự đặt «Google 1») | Gom vào «Tùy chọn thêm» |
| Dự án chung hạn mức | (ẩn) | Tự suy ra khi được; nếu không thì để trong «Tùy chọn thêm» |
| Account ID (Cloudflare) | chỉ hỏi khi chọn Cloudflare, kèm ảnh chỉ chỗ lấy | |

## 2. Các công cụ khác làm thế nào (chỉ học cách trình bày)

Muse tra cứu ngày 19/12/2026. Link là nguồn Muse đưa và chưa mở lại từng trang; chỗ «chưa kiểm được» ghi đúng như Muse báo.

| Công cụ | Điểm nên học | Nguồn |
|---|---|---|
| OpenRouter, trang tạo key | Đặt tên, giới hạn chi tiêu ngay lúc tạo. Key chỉ hiện một lần, cảnh báo hậu quả bằng câu thường. | learn.openrouter.ai/courses/first-request/create-an-api-key |
| Google AI Studio | Người mới được tạo sẵn dự án và key: đường đầu chỉ còn một nút. | ai.google.dev/tutorials/setup |
| Groq console | Một ô chính, câu «Copy it now, as we will not display it again», danh sách chỉ hiện đuôi key. | docs.typingmind.com/manage-and-connect-ai-models/groq-api |
| Jan | Kiểm key, báo **OK / Invalid-revoked (401) / Forbidden (403) / Rate limited (429) / Network error**: lời thường đi trước, mã đi sau. Nhiều key giấu trong «Advanced». | docs.jan.ai/desktop/remote-models/custom-endpoint |
| Cherry Studio, Chatbox | Có nút kiểm riêng từng key. Xem trước địa chỉ cuối (tránh lỗi `/v1`). | cherryai.com/docs/…/zi-ding-yi-fu-wu-shang |
| Open WebUI | «Verify Connection» **trước** «Save». | docs.openwebui.com/…/starting-with-openai |
| TypingMind | Đường chính không có chữ kỹ thuật: dán key → model tự hiện. Endpoint, header chỉ lộ khi thêm tay. | docs.typingmind.com/quickstart |
| Msty | Có «Skip to app»: không ép làm hướng dẫn. | docs.msty.ai |
| cheahjs/free-llm-api-resources | Tách hẳn **Free Providers** và **Providers with trial credits**. Điều kiện (xác minh điện thoại, dữ liệu dùng để huấn luyện) đặt cạnh hạn mức. | github.com/cheahjs/free-llm-api-resources |
| llms.free | Mỗi hàng có **cần thẻ không**, nút **Get Key**, **ngày kiểm**, trạng thái **Verified / Trial Only / No Longer Free**. Mục cũ quá 90 ngày gắn «Needs Re-Check». | llms.free/apis |

Rút ra 5 nguyên tắc cho thiết kế:
1. Đường chính tối đa 3 bước.
2. Kiểm key **trước** khi báo «đã lưu».
3. Lời thường trước, mã lỗi sau, trong «Xem chi tiết».
4. Danh sách miễn phí có trạng thái, điều kiện và ngày kiểm trên từng hàng.
5. Tách «miễn phí lâu dài» khỏi «tín dụng tặng một lần».

## 3. Bố cục mới

```
┌ Câu tổng (luôn ở đầu, màu xanh / vàng / đỏ) ──────────────────────┐
│ ● Bạn có 3 key, 2 key đang dùng được. OpenCode sẵn sàng.          │
│   1 key đang nghỉ vì hết lượt tạm thời, tự dùng lại lúc 14:30.    │
└────────────────────────────────────────────────────────────────────┘
[ Key ] [ Miễn phí ②] [ OpenCode ] [ Nâng cao ]
```

Nhãn thẻ đổi ngày 20/12/2026 (Thủy Còi chấp nhận, PR #16 bước 2): «Key của tôi» → «Key», «Key miễn phí» → «Miễn phí». Lý do: ảnh thật ở 360 px cho thấy thanh thẻ tràn, thẻ «Nâng cao» bị cắt. Mục 7.2 còn nhắc nhãn cũ vì ghi lại lần phản biện trên mẫu cũ.

Quy tắc câu tổng (tính từ dữ liệu `key.ds` và `cong.trangThai` đang có):
- **Xanh «Sẵn sàng»:** có ≥ 1 key dùng được, đường nội bộ đang chạy, đã cài vào ≥ 1 dự án, và không key nào cần anh xử lý.
- **Vàng:** dùng được nhưng còn việc. Gồm ba ca: chưa cài vào dự án nào; có key đỏ bên cạnh key xanh; hoặc không key nào đang dùng được nhưng có ít nhất một key sẽ tự hồi. Câu nêu đúng việc còn lại, ví dụ «Còn một bước: cài vào dự án», «1 key cần bạn thay», hoặc giờ tự hồi sớm nhất.
- **Đỏ:** chưa có key, kho bị khóa, hoặc không key nào dùng được và không key nào tự hồi (mọi key đều cần anh xử lý). Câu kèm **một** nút: «Thêm key đầu tiên», «Thay key»…
- Thứ tự xét: Đỏ → Vàng → Xanh, nên mọi ca trộn đều rơi vào đúng một màu.

Ảnh: `anh/key-360.png`, `anh/key-rong.png`.

## 4. Luồng chính

### 4.1 Thêm key: trình hướng dẫn 3 bước (ảnh `them-key-*`, `dan-key-*`)

1. **Chọn nơi lấy key.** Các ô nhà, mỗi ô một câu lợi ích («Miễn phí lâu dài. Khoảng 500 câu hỏi/ngày») và huy hiệu «Không cần thẻ ngân hàng». Ô «Nên chọn» lên đầu, đánh theo §5.3.
2. **Lấy key trên trang của họ.** 3–4 bước riêng từng nhà («Bấm «Create API key»», «Chép key ngay — trang chỉ hiện một lần»), nút **«Mở trang lấy key ↗»** tới trang chính chủ. Người chọn «Đăng ký giúp tôi» thì bỏ qua bước này (§5).
3. **Dán key → «Kiểm và lưu».** Một nút, một kết quả:
   - ✓ «Dùng được. Đã lưu vào kho bí mật mã hóa của Orca và đưa vào danh sách xoay.»
   - ✗ lời thường + cách xử lý + «Xem chi tiết» (mã gốc). Ví dụ «Chưa lưu: key bị thiếu hoặc dán nhầm chữ khác. Quay lại trang …, bấm nút chép bên cạnh key rồi dán lại.»
   - Key là của nhà khác (worker đã nhận ra tiền tố `gsk_`, `AIza`, `nvapi-`…, mã `key_khac_nha`): **hỏi «Key này của Groq. Lưu vào Groq?»** thay cho câu báo lỗi.
   - Nhà không có cách kiểm miễn phí (`thu_chua_kiem_duoc`): «Đã lưu. Nhà này không cho kiểm trước; plugin sẽ báo ngay khi dùng lần đầu.»

«Tên gợi nhớ», «Dự án chung hạn mức» vào «Tùy chọn thêm». «Account ID» chỉ hiện khi chọn Cloudflare. «Nhà khác (tự nhập)» chuyển sang «Nâng cao».
**Giữ nguyên ranh giới đã có:** ô key là ô mật khẩu, bị xóa sau mỗi lần bấm (kể cả khi lỗi), chỉ hiện 4 ký tự cuối. Key nằm trong kho `secrets` của Orca (cổng kiểm `os-keyring`, `kho-key.ts`). Chỉ **token nội bộ** nằm trong Windows Credential Manager. Không viết «kho mật khẩu Windows» cho key.

### 4.2 Danh sách key: một dòng, một câu, tối đa một nút chính

Gộp 9 nhãn còn **3 màu + 1 câu**:

| Màu | Nhãn | Câu mẫu | Nút chính |
|---|---|---|---|
| Xanh | Dùng được | «Hôm nay đã dùng 12 lượt.» | (không) |
| Vàng | Đang nghỉ | «Hết lượt miễn phí tạm thời. Tự dùng lại lúc 14:30 — bạn không cần làm gì.» | (không) |
| Đỏ | Cần bạn xử lý | key bị từ chối → «Thay key»; cần nạp tiền → «Mở trang nạp tiền ↗»; mất key / không gửi → «Xóa và thêm lại» | đúng 1 nút |
| Xám | Tạm tắt | «Bạn đã tạm tắt key này.» | «Bật lại» |

Các trạng thái lẻ: «gần hết hạn mức» (`cham90`), «một số model bị cấm với key này» (`model_cam`, `nghiModel`), «có lượt bị từ chối nhưng lượt khác vẫn gọi được» (`vua_duoc`) đều là **Vàng**, kèm câu riêng và không có nút. «Không gửi» (`khoaGui`) là **Đỏ**. Nút của nó theo lý do: nhà tự nhập chưa xác nhận thì «Xác nhận địa chỉ nhà» (Nâng cao); địa chỉ đổi hay thông tin nơi nhận hỏng thì «Xóa và thêm lại».

Phần còn lại vào «Xem chi tiết»: số 429, % hạn mức, mã lỗi, Kiểm lại, Tạm tắt, Giới hạn lượt/ngày, Xóa.

### 4.3 OpenCode (ảnh `opencode-*`)

- **Kiểm tra nhanh** 3 dòng ✓/!: có key dùng được · đường nội bộ đang chạy · đã cài vào dự án chưa.
- **Bước 1 — «Chọn thư mục dự án…»**: plugin tự thêm phần cấu hình vào `opencode.json`. Tệp đã có thì gộp mục `provider.phien-cache` và sao lưu bản cũ thành `opencode.json.bak-<ngày>`, không ghi đè. Vẫn giữ nút «Chép phần cấu hình để tự dán» làm lối dự phòng. *Cần anh quyết (Q3): plugin chưa có quyền ghi tệp ngoài thư mục của nó.*
- **Bước 2 — «Mở OpenCode cho dự án này»**: plugin mở terminal của Orca tại thư mục đã cài và chạy lệnh `goi_cong.py … opencode` đang có. Lệnh tự lấy token, đường dẫn tự điền theo máy, không ghi cứng `D:\…`. Lối dự phòng «Tự chạy bằng tay» (chép lệnh) nằm trong khung thu gọn. *Chưa kiểm: plugin có mở được terminal Orca không (Q3).*
- **Kiểu AI (không bắt buộc, đặt sau Bước 1–2)**: Tự chọn (= `chuoi:mac-dinh`) / Viết mã / Tiếng Việt / Đọc dài. Đây là 4 chuỗi gợi ý đang có. Đổi kiểu thì đổi dòng `model` trong cấu hình.

### 4.4 Nâng cao (ảnh `nang-cao-*`)

Gồm toàn bộ phần thẻ «Cổng» và «Chuỗi» hiện có, «Nhà khác», «Gỡ chặn tên miền», ngân sách lượt/ngày. Mỗi mục là một khung thu gọn, đầu thẻ có câu «Bình thường bạn không cần mở». Nút «Thu hồi mã truy cập» ghi rõ hậu quả: «OpenCode đang mở sẽ mất kết nối tới khi chạy lại lệnh ở Bước 2.»
**Mặc định an toàn:** «Cho phép chuyển sang nhà khác khi lỗi» **tắt**. Hiện đã như vậy (`nhomDuPhong: null`, THIET-KE §1.4), Muse đề nghị giữ. Chỉ bật khi anh bấm, kèm câu cảnh báo đang có.

## 5. «Miễn phí»: khuyến mại tự động tối đa

### 5.0 Quyết định 19/12/2026 thay ranh giới cũ

Lời giao ban đầu ghi «KHÔNG tự đăng ký, KHÔNG giải captcha». Trong lúc làm, Thủy Còi chuyển lời anh Dũng chốt ngày 19/12 (tin `msg_2c8a232b1bb8`):
> «TỰ ĐỘNG MỌI BƯỚC, CAPTCHA ANH TỰ BẤM … KHÔNG tự giải hay vượt captcha, KHÔNG dùng dịch vụ giải captcha, không tạo nhiều tài khoản cho cùng một nhà.»

Thiết kế dưới đây theo quyết định mới. Các ranh giới vẫn giữ:
- chỉ tài khoản chính chủ của anh;
- mỗi nhà **một** tài khoản;
- **không** giải hay vượt captcha, không dịch vụ giải captcha;
- **không** dùng trang hay repo phát key sẵn;
- key chỉ nằm trong kho bí mật mã hóa của Orca;
- **không che giấu trình duyệt tự động** (không sửa `navigator.webdriver`, không plugin «stealth», không giả vân tay trình duyệt). Trang chặn trình duyệt tự động thì dừng và chuyển sang hướng dẫn tay. Làm khác đi là vượt kiểm tra chống người máy, trái lời anh chốt (phản biện Opus);
- **mọi ô đồng ý điều khoản và màn hình cấp quyền tài khoản (OAuth) đều do anh bấm**, vì đó là anh xác lập hợp đồng;
- nhà nào có điều khoản cấm tạo tài khoản bằng công cụ tự động thì **không** có nút «Đăng ký giúp tôi», chỉ có hướng dẫn tay. Mỗi kịch bản nhà ghi kết quả đọc điều khoản và ngày đọc.

### 5.1 Máy làm gì, anh bấm gì

| Bước | Ai làm | Cách làm | Quyền cần |
|---|---|---|---|
| Cập nhật danh mục khuyến mại hằng tuần | **Máy** | Lịch chạy `cap_nhat_khuyen_mai.py --muse`, kiểm khóa/kiểu rồi ghi **tệp dữ liệu** mà worker đọc lúc chạy (không còn đóng gói vào mã). Lần lỗi thì giữ bản cũ, như luật hiện tại. | Lịch Windows hoặc lịch của Thủy Còi (Q5) |
| Tải tin RSS + blocklist/watchlist | **Máy** | Đã có: mỗi giờ hẹn kiểm, tải thật mỗi ngày một lần (`henNgay`). Hiện công tắc mặc định **tắt** (Q6). | đã có |
| Lọc còn hạn / sắp hết / đã hết | **Máy** | Dùng `loaiHienThi`, `expires`. Mục đã hết và «không còn miễn phí» gom vào một khung thu gọn. | — |
| Xếp theo lợi ích, đánh dấu «Nên chọn» | **Máy** | Điểm theo §5.3 | — |
| Đánh dấu «Đã có key» | **Máy** | So mục khuyến mại với nhà của key đã lưu (cần thêm trường `nha_id` vào dữ liệu) | — |
| Nhắc khuyến mại mới / sắp hết hạn (≤ 7 ngày) | **Máy** | Số đỏ trên thẻ «Miễn phí» + câu ở khung đầu thẻ. Có thể thêm thông báo hệ thống (Q4). | — |
| Mở trang đăng ký chính chủ | **Máy** | Một **script tất định** (không phải AI) điều khiển trình duyệt bằng hồ sơ **tạm**, xóa phiên sau mỗi lần chạy, trừ khi anh chọn giữ (Q9). Chỉ mở tên miền chính chủ trong mã, xét lại blocklist lúc mở. | một cửa sổ trên desktop của anh, chỉ lượt anh bấm, xong thì đóng (Q1) |
| Bấm «Đăng nhập bằng Google/GitHub» nếu nhà có | **ANH BẤM** | Anh tự đăng nhập và tự bấm màn hình cấp quyền OAuth. Chưa kiểm: Google có chặn đăng nhập trong trình duyệt bị điều khiển hay không («This browser or app may not be secure»). Phải đo thử một nhà trước khi hứa. | — |
| Điền email, tên | **Máy** | Từ thông tin anh nhập một lần trong «Nâng cao» | — |
| **Ô xác minh (captcha)** | **ANH BẤM** | Máy dừng, báo một câu «Cần bạn một bước: bấm ô xác minh». Cửa sổ trình duyệt riêng chỉ hiện khi anh bấm «Mở cửa sổ xác minh». | — |
| **Mã SMS (nếu nhà đòi)** | **ANH NHẬP** | Máy dừng như captcha | — |
| **Đồng ý điều khoản (mọi loại)** | **ANH BẤM** | Máy không tích ô điều khoản nào thay anh | — |
| Mở thư xác minh và bấm link | **Máy** khi đã cấp quyền Gmail (Q2); chưa cấp thì **ANH BẤM** | Chỉ đọc thư khớp người gửi **và** tiêu đề của nhà, trong khung thời gian của lượt đăng ký. Thư phải đạt DKIM/SPF đúng tên miền nhà (`Authentication-Results`). Link phải khớp đúng tên máy chính chủ theo `khop()` của `km-loc.ts`, không đi theo chuyển hướng. Không lưu, không ghi log nội dung thư. Token OAuth `gmail.readonly` cất trong Credential Manager, có nút «Thu hồi quyền Gmail». Quyền này về kỹ thuật đọc được cả hộp thư: giới hạn nằm ở luật trong mã, nên mã phần này phải qua kiểm bảo mật. Anh tự tạo dự án OAuth theo hướng dẫn trong tab. | đọc Gmail (đã duyệt Q2) |
| Vào trang quản lý, tạo key tên «phien-cache» | **Máy** | Theo «kịch bản nhà» viết sẵn cho từng nhà (bảng bước, chọn nút) | — |
| Cất key vào kho bí mật của Orca, tự kiểm, đưa vào danh sách xoay | **Máy** | Script tất định đọc key khỏi trang rồi chuyển vào worker qua stdin hoặc kênh nội bộ, rồi dùng lại `key.them`, `key.thu`. Ở bước tạo key: **tắt chụp màn hình, tắt ghi DOM, tắt log**. **Không** cho tác tử AI điều khiển trình duyệt ở bước này: ảnh chụp hay bản đọc trang sẽ đưa key vào ngữ cảnh AI. Cần phép kiểm «log/nhật ký không chứa key», có ca cố ý sai. | mới |
| Thêm thẻ ngân hàng | **Không làm** | Nhà đòi thẻ thì chỉ báo «Nhà này cần thẻ ngân hàng», không tự động | — |

Ảnh: `anh/dang-ky-tu-dong-*.png` (đang dừng ở bước «Chờ bạn»).

### 5.2 Giới hạn lớn nhất: kịch bản đăng ký không thử trước được

Phản biện Opus chỉ ra (NẶNG): luật «mỗi nhà một tài khoản» làm kịch bản **đăng ký** chỉ chạy được **một lần** trên trang thật cho mỗi nhà. Không thử lại được, không làm mới «ngày kiểm» được, trừ khi tạo tài khoản thứ hai, mà như thế là phạm luật. Lần anh bấm chính là lần đầu kịch bản chạy thật.

Vì vậy đề xuất chia hai nấc:
- **Nấc A, làm trước:** chỉ tự động phần **lặp lại được**:
  - mở trang chính chủ;
  - chỉ chỗ bấm («Bấm nút Create API key ở góc phải»);
  - sau khi anh đăng nhập: tự **tạo key trên tài khoản đã có**, tự lấy key, cất kho, kiểm, đưa vào xoay.

  Tạo key thêm trên cùng tài khoản thì thử lại được, sửa được. Trong mẫu, nút này là «Tạo key giúp tôi trên tài khoản đã có».
- **Nấc B, sau khi đo:** đăng ký trọn gói (điền form, chờ thư). Chỉ mở cho từng nhà sau khi anh cho phép đo thử thật trên tài khoản của chính anh, rồi ghi kết quả.

Khi kịch bản kẹt (không thấy nút, quá giờ, trang chặn trình duyệt tự động): máy **dừng**, chuyển sang hướng dẫn tay cho đúng nhà ấy, ghi «Tự động của nhà này đang hỏng, đã báo để sửa». Máy không bấm mò.
Nhà đã «Đã đăng ký» thì **ẩn** «Đăng ký giúp tôi», chỉ còn «Tạo key giúp tôi trên tài khoản đã có» và «Dán key». Như vậy không thể tạo tài khoản thứ hai.

### 5.3 Xếp theo lợi ích cho anh

Thứ tự ưu tiên:
1. miễn phí lâu dài, không thẻ, dùng được ở Việt Nam, plugin dùng được;
2. tín dụng tặng một lần (sắp hết hạn được đẩy lên nếu không đòi thẻ);
3. nhà đã có key;
4. nhà plugin chưa hỗ trợ.

Điểm trong mẫu (`diem()` trong `mau/index.html`): Nên chọn +40, lâu dài +30, không thẻ +20 / cần thẻ −20, không SĐT +5, VN +5, mới +5, sắp hết hạn & không thẻ +10, đã đăng ký chưa có key +15, đã có key −200, chưa hỗ trợ −100.
Nút nhu cầu (Viết mã / Tiếng Việt / Đọc dài) lọc theo trường `viec[]`. Trường này lấy từ nhãn việc của `model-de-xuat.ts` (`Viec` = `ma | tieng-viet | doc-dai`). Nhu cầu «Đọc ảnh» chưa có trong mã: muốn có phải thêm nhãn mới, nên mẫu đã bỏ nút này.

### 5.4 Mỗi mục khuyến mại hiện gì

- Tên nhà · **một câu lợi ích đời thường** («Miễn phí lâu dài. Khoảng 500 câu hỏi/ngày») · huy hiệu Mới / Hết hạn sau N ngày / Đã có key / Đã đăng ký.
- 3 huy hiệu điều kiện: **Thẻ ngân hàng** (không cần / cần / có thể / chưa rõ), **Số điện thoại** (như trên), **Việt Nam** (dùng được / chưa rõ). Xanh là không vướng, vàng là chưa rõ, đỏ là vướng.
- Nút: **«Đăng ký giúp tôi»** (nếu có kịch bản nhà và **chưa** đăng ký; đã đăng ký thì thay bằng «Tạo key giúp tôi trên tài khoản đã có») · «Tự đăng ký ↗» · «Tôi đã có key → Dán key» (mở thẳng bước 3 của trình hướng dẫn, chọn sẵn nhà) · «Đánh dấu đã đăng ký».
- «Cách tự đăng ký bằng tay (N bước)» thu gọn.
- «Xem chi tiết»: số liệu gốc (RPM/RPD), nguồn, ngày kiểm, link đăng ký.

### 5.5 Dữ liệu cần thêm vào `khuyen-mai-du-lieu` (bản tệp dữ liệu mới)

```
nha_id        : id nhà trong nha-cung-cap.ts, hoặc null nếu plugin chưa hỗ trợ
loi_ich       : một câu tiếng Việt ≤ 80 ký tự, không mã kỹ thuật
can_the       : khong | co | co_the | chua_ro
can_sdt       : khong | co | co_the | chua_ro
dung_o_vn     : co | khong | chua_ro
viec          : ["ma","tieng-viet","doc-dai"]   (thêm "anh" chỉ khi bổ sung nhãn đó vào model-de-xuat.ts)
buoc_dang_ky  : ["…", "…"]          (3–5 câu)
dang_nhap_mxh : ["google","github"]  (nhà có đăng nhập bằng tài khoản ngoài)
```
`cap_nhat_khuyen_mai.py` phải kiểm thêm các khóa này. Theo luật đang có, phép kiểm mới cần một ca cố ý sai và ca đó phải trượt.

**Luật cứng:** tệp dữ liệu tải lúc chạy do Muse (AI) viết, không qua soát PR, nên **chỉ chứa chữ hiển thị**:
- danh sách tên miền chính chủ (`CHINH_CHU`, lấy từ `NHA` trong mã), kịch bản nhà và link mở bằng nút vẫn **chỉ nằm trong mã**;
- `nha_id` trong dữ liệu chỉ để ghép, không tạo nhà mới;
- link trong dữ liệu đi qua `km-loc` như hiện nay.

Phép kiểm có ca cố ý sai: dữ liệu chèn một `signup_url` lạ cho nhà chính chủ thì nút không được mở link đó.

### 5.6 Tin RSS

Chuyển xuống khung thu gọn cuối thẻ: «Tin khuyến mại mới từ mạng (chưa kiểm, chỉ để tham khảo)». Giữ nguyên luật màu đỏ/vàng/xanh và luật chỉ mở link chính chủ. «Nhận bản mới», «Gỡ chặn» chuyển sang «Nâng cao».

## 6. Thứ tự làm (mỗi bước một PR, có kiểm mù)

1. **Lời thường + «Xem chi tiết»** (chỉ đổi bảng): bảng thuật ngữ §1.2, gộp trạng thái §4.2, câu tổng §3. Rủi ro thấp, lợi nhiều.
2. **Bố cục 4 thẻ mới**: Key / Miễn phí / OpenCode / Nâng cao. Chuyển Cổng, Chuỗi, Nhà khác, Gỡ chặn vào Nâng cao. Mặc định tắt «chuyển nhà khi lỗi».
3. **Trình hướng dẫn thêm key** 3 bước + «Kiểm và lưu» (gọi `key.them` rồi `key.thu`) + hỏi lại khi key là của nhà khác.
4. **Dữ liệu khuyến mại thành tệp dữ liệu** + khóa mới §5.5 + xếp điểm + lọc nhu cầu + «Đã có key» + nhắc trên thẻ.
5. **Lịch cập nhật danh mục hằng tuần** (Q5) + hiện «lần gần nhất / lần tới» trên thẻ.
6. **Cài vào dự án tự động** (Q3).
7. **Tự động nấc A** (§5.2): tạo key trên tài khoản đã có cho 1–2 nhà (đề xuất Google AI Studio, OpenRouter). Gồm script tất định, hồ sơ trình duyệt tạm, phép kiểm «log không chứa key». Cần Q1, Q9 và một vòng phản biện bảo mật riêng trước khi viết mã.
8. **Tự động nấc B** (đăng ký trọn gói): từng nhà, sau khi đo thử thật (Q8, Q10).

## 7. Phản biện

### 7.1 Muse, vòng đầu (miễn phí): 6 NẶNG, 4 VỪA, 1 NHẸ
Đề: mô tả từng thẻ hiện tại, không có key. Cả 11 điểm đã đưa vào §1.1 và các giải pháp: trang chính một trạng thái một hành động; plugin tự ghi cấu hình; ẩn chuỗi; token chỉ ở Nâng cao; khuyến mại gọn, tự cập nhật; mặc định không chuyển nhà; rút gọn trạng thái; giờ đặt lại hạn mức.
Muse báo tiền đề: «mã 402 không xuất hiện trong mô tả trạng thái hiện tại». Thật ra mã có trong mã nguồn (`nha_402`, «cần nạp tiền»), chỉ là đề viết tắt.

### 7.2 ux-ui-audit trên mẫu (Edge headless, 360 px và 1280 px, 4 màn)
- Tương phản: 115/115 cặp chữ–nền đo được, 0 trượt (WCAG 1.4.3).
- Kích thước chỗ bấm: 0 chỗ dưới 24 px (đạt 2.5.8 AA). Các nút nhỏ 32 px nằm trong khoảng 24–44, chưa đạt mức AAA 44 px. Khi làm mã thật nên dùng cỡ nút mặc định của Orca cho nút chính.
- Viền khi chọn bằng bàn phím: `2px solid rgb(108,182,255)` trên `rgb(22,23,26)` = 8,34:1 (yêu cầu 3:1, 1.4.11).
- Tràn ngang: 0 ở cả 7 màn × 2 cỡ.
- Đã sửa trong mẫu: số đếm trên thẻ bị đọc dính «Key miễn phí2» (4.1.2), nay có `aria-label="Key miễn phí, 2 điều mới"`; nút bị khóa trước đây không có kiểu riêng, nay có kiểu `:disabled`.
- Giới hạn: probe đo **mẫu**, không đo bảng thật trong Orca, vì bảng plugin không mở được bằng trình duyệt headless. Khi làm mã phải chụp và đo lại bằng `plugin shot`.

### 7.3 Tác tử phụ Opus (chỉ đọc)
Xem §8.

## 8. Kết quả phản biện chỉ đọc (tác tử phụ Opus, 19/12/2026)

Tác tử phụ được đưa tài liệu, mẫu và mã, không được xem lập luận của tôi.
**KẾT LUẬN của tác tử: DUYỆT KÈM SỬA.**
- §1–4 (bố cục, lời thường, trình hướng dẫn) duyệt được sau khi sửa câu tổng và chữ «kho mật khẩu Windows».
- §5.1–5.2 (đăng ký tự động) **chưa duyệt** cho tới khi giải các điểm NẶNG.

Đã đối chiếu mã trước khi sửa:
- `kho-key.ts` dòng 1–3 và 12 xác nhận key nằm trong `secrets` của Orca, token nằm trong Credential Manager;
- `khuyen-mai.ts` `henNgay` xác nhận tải mỗi ngày một lần;
- `model-de-xuat.ts` xác nhận `Viec` không có «ảnh».

| Mức | Điểm | Đã xử lý |
|---|---|---|
| NẶNG | Ghi sai nơi cất key («kho mật khẩu Windows») | Sửa thành «kho bí mật mã hóa của Orca» trong tài liệu và mẫu (§4.1, §5.1) |
| NẶNG | Chưa nói tiến trình nào đọc key khỏi trang; nếu để AI điều khiển trình duyệt thì key vào ngữ cảnh AI | §5.1: script tất định, key qua stdin, tắt chụp/log, cấm AI ở bước này, thêm phép kiểm log |
| NẶNG | Kịch bản đăng ký không thử lại được vì luật một tài khoản | §5.2 viết lại: nấc A (tạo key trên tài khoản đã có) làm trước, nấc B sau khi đo; thêm Q8 |
| NẶNG | Google có thể chặn đăng nhập trong trình duyệt tự động; OAuth là anh bấm; hồ sơ giữ phiên Google lâu dài | §5.1: anh tự đăng nhập và bấm OAuth, hồ sơ tạm, ghi «chưa kiểm»; thêm Q9 |
| NẶNG | Chưa cấm che giấu trình duyệt tự động (stealth) | §5.0: thêm ranh giới; trang chặn thì chuyển làm tay |
| NẶNG | `gmail.readonly` đọc cả hộp thư; thư giả mạo | §5.1, Q2: mặc định anh tự bấm link; tùy chọn tự đọc phải kiểm DKIM/SPF + `khop()` + không chuyển hướng |
| VỪA | Điều khoản nhà cấm tự động; ô điều khoản chung | §5.0: mọi ô điều khoản anh bấm; nhà cấm thì không có nút tự động; thêm Q10 |
| VỪA | Câu tổng «OpenCode sẵn sàng» mâu thuẫn với «chưa cài» | §3: luật màu đủ ca trộn; mẫu đổi sang Vàng «Còn một bước» |
| VỪA | Bước 2 OpenCode vẫn bắt mở PowerShell, đường dẫn cứng | §4.3 và mẫu: nút «Mở OpenCode cho dự án này», lệnh tay vào khung thu gọn, đường dẫn tự điền |
| VỪA | Nhà đã đăng ký vẫn có nút «Đăng ký giúp tôi» (nguy cơ tài khoản thứ hai) | §5.2, §5.4 và mẫu: thay bằng «Tạo key giúp tôi trên tài khoản đã có» |
| VỪA | Tệp dữ liệu lúc chạy có thể chèn tên miền hay kịch bản | §5.5: luật «chỉ chữ hiển thị» + phép kiểm có ca cố ý sai |
| VỪA | Desktop ẩn không «hiện» cửa sổ lên được | Q1 ghi rõ |
| NHẸ | «Đọc ảnh» không có trong `Viec` | Bỏ khỏi mẫu, ghi ở §5.3 |
| NHẸ | RSS tải mỗi ngày (không phải mỗi giờ); `nhomDuPhong` vốn mặc định tắt | Sửa §5.1, §4.4 |
| NHẸ | Thiếu chỗ cho `model_cam`, `vua_duoc`, ≥ 90%; «không gửi» | §4.2: thêm đoạn trạng thái lẻ |

## 9. Đã quyết (19/12/2026)

Anh Dũng trả lời Q1, Q2. Các câu còn lại do Thủy Còi quyết theo toàn quyền anh Dũng giao ngày 19/12 (lời giao `key-api-quyet-thiet-ke-2026-12-19.md`).

| Câu | Quyết định | Ảnh hưởng tới thiết kế |
|---|---|---|
| Q1 Cửa sổ trình duyệt | Mở **một** cửa sổ trình duyệt trên desktop của anh, **chỉ** cho lượt anh tự bấm «Đăng ký giúp tôi» (ngoại lệ quy tắc không chiếm màn hình, chỉ lượt đó). Xong thì đóng. Mọi bước khác vẫn chạy không cửa sổ. | §5.1: bỏ phương án desktop ẩn cho lượt đăng ký. Script tự đóng cửa sổ khi xong, khi lỗi hay khi anh bấm «Dừng lại». |
| Q2 Gmail | Cấp `gmail.readonly` để máy tự đọc thư xác minh. Chỉ đọc thư khớp người gửi **và** tiêu đề của nhà cung cấp trong khung thời gian của lượt đăng ký. Không lưu, không ghi log nội dung thư khác. Token OAuth cất trong Credential Manager. Có nút «Thu hồi quyền Gmail». Anh tự tạo dự án OAuth trên Google Cloud theo hướng dẫn từng bước trong tab. Chưa có quyền thì rơi về «anh tự bấm link». | §5.1 hàng Gmail đổi thành **Máy** (khi đã cấp quyền). Giữ ba điều kiện của phản biện: DKIM/SPF đúng tên miền, link khớp `khop()`, không chuyển hướng. Thêm mục «Hướng dẫn tạo quyền Gmail» ở Nâng cao. |
| Q3 | Có: ghi `opencode.json` kèm sao lưu bản cũ, mở terminal Orca. | §4.3 giữ nguyên. |
| Q4 | Chấm đỏ trên thẻ «Miễn phí», không thông báo hệ thống. | §5.1 hàng «Nhắc». |
| Q5 | Thủy Còi chạy lịch cập nhật danh mục hằng tuần, không cần anh duyệt trước khi hiện. | §5.1 hàng «Cập nhật danh mục». Luật kiểm khóa/kiểu và «chỉ chữ hiển thị» (§5.5) vẫn giữ. |
| Q6 | Bật sẵn công tắc «Tải tin khuyến mại». | Đổi giá trị mặc định trong cài đặt plugin (bước 4). |
| Q7 | Gộp Cổng, Chuỗi vào Nâng cao. | §4.4, bước 2. |
| Q8 | Nấc A trước, nấc B mở từng nhà sau khi đo thật. | §5.2, bước 7–8. |
| Q9 | Không giữ phiên Google. | Hồ sơ trình duyệt tạm, xóa sau mỗi lượt. |
| Q10 | Nhà cấm tự động thì chỉ có hướng dẫn tay. | §5.0. |
| Q11 | Trang chặn trình duyệt tự động thì chuyển sang làm tay, không che giấu. | §5.0. |
