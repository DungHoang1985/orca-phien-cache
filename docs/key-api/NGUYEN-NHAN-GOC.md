# Lọt key cứ tái diễn: nguyên nhân gốc và cách làm theo cấu trúc (PR #6, lần 5)

Viết 17/12/2026, worker Opus 5.5 (task_4b7724cfb8a4), sau Codex xác nhận hẹp lần 4 tại `4b87cfce` (5 NẶNG, 2 VỪA, 7 ca tái hiện).

## 1. Giá trị key thật đi đâu (đo trên mã `4b87cfce`)

Giá trị key **đã** chỉ sống ở hai chỗ: kho bí mật của Orca (`secrets`, chỉ `kho-key.ts` gọi) và `Map` riêng trong `KhoKey`; ra ngoài đúng hai đường: header gọi nhà cung cấp (`keyCong()` → `Cong` → `goiRa`) và `key.thu` → `goiRa`. Storage chỉ giữ `id`, `nha`, `duoi` (4 ký tự cuối, lấy một lần lúc nhập), nhãn. Bảng chỉ nhận bản che. Mẫu 1–2 trong tài liệu tham khảo Thủy Còi gửi (one-api `.Omit(key)`, VS Code chỉ truyền tên) **đã có**.

Vậy 7 ca của Codex không phải key bị mã của ta chép ra. Chúng là **chữ khác trùng mảnh ≥ 8 ký tự của key**: tên chuỗi, tên miền gỡ chặn, tên miền trong blocklist tải về, tiêu đề tin, tên trường, và nội dung model trả lời.

## 2. Nguyên nhân gốc (một câu)

**Ta đặt bất biến «không đâu chứa mảnh key» trên NỘI DUNG, rồi giữ nó bằng bộ lọc chạy SAU (quét lại và sửa dữ liệu đã lưu mỗi khi danh sách bí mật đổi), trong khi danh sách bí mật đổi bất đồng bộ với lần ghi và bộ lọc không phân biệt cấu trúc với dữ liệu.**

Từ đó ra đủ ba họ lỗi, đúng 7 ca:

| Họ | Vì sao | Ca Codex |
|---|---|---|
| **Đua** | Lọc ở thời điểm T1, ghi ở T2, key thêm ở giữa; quét lại là một việc riêng, có thể lỗi hoặc chưa tới; HTTP đọc bộ nhớ chưa quét | 1, 2, 7 |
| **Lọc phá dữ liệu** | Bộ lọc sửa dữ liệu đã lưu: đổi ID thành `da-che`, xóa tên trường `gioiHanNgay`, xóa tên miền khỏi blocklist, bỏ `nganSach` khỏi phản hồi. Khi nạp thiếu bí mật, «chặn» lại được làm bằng cách lọc mọi chuỗi ≥ 8 ký tự | 4, 5, 6 |
| **Lọc thiếu ở đường khác** | Phản hồi HTTP cho khách dùng so khớp nguyên key, đúng hoa thường | 3 |

Vá thêm một đường lọc thì đóng một ca và mở ca khác ở họ «lọc phá dữ liệu» hoặc «đua»: lọc càng rộng càng phá, lọc càng hẹp càng lọt. Đó là lý do 5 lượt không hội tụ. LiteLLM (CVE-2024-9606, issue #8359) có cùng kiểu lịch sử.

## 3. Đề xuất: bất biến giữ bằng CỬA VÀO, không sửa dữ liệu đã lưu

**Bất biến:** tại mọi thời điểm, storage `keyApi.*` không chứa mảnh ≥ 8 ký tự (không phân biệt hoa thường) của bất kỳ bí mật nào **đã nhận** (key trong danh mục, token cổng).

Giữ bằng quy nạp, không bằng quét lại:

1. **Một khóa ghi duy nhất** (`KhoGhi`, thay `khoSach`). Mọi lần ghi `keyApi.*` và mọi lần **nhận bí mật mới** (`key.them`, `cong.doiToken`) chạy tuần tự dưới cùng khóa này.
2. **Kiểm lúc ghi, không sửa:** dưới khóa, giá trị sắp ghi được kiểm với danh sách bí mật hiện hành. Dính mảnh → **từ chối lần ghi** (lệnh trả mã), không đổi gì. Không có hàm nào sửa dữ liệu đã lưu cho sạch.
3. **Kiểm lúc nhận bí mật:** dưới khóa, trước khi ghi key K vào `secrets`, đọc mọi khóa `keyApi.*` và kiểm mảnh của K. Có → từ chối `key_trung_du_lieu` (không thêm key, không đổi dữ liệu). Đọc lỗi → từ chối `quet_loi`. Token cổng tự sinh: trùng thì sinh lại.
   Vì (2) và (3) cùng khóa, không có lần ghi nào xen giữa: dữ liệu đã lưu sạch với K trước khi K có hiệu lực, dữ liệu ghi sau được kiểm với K.
4. **Từ công khai không phải bí mật** (đổi sau phản biện, xem §5 điểm 4): mọi chuỗi và mọi khóa đối tượng đều được xét, nhưng mảnh của bí mật nằm TRỌN trong một từ công khai (tên trường `gioiHanNgay`, mã `khong_ro_ket_qua`, mã nhà `openrouter`, tên model mồi, tiền tố `sk-or-v1-`; `tu-cong-khai.ts`) bị loại khỏi tập mảnh ngay từ đầu. Một tập mảnh dùng chung cho cả kiểm lúc ghi, quét lúc nhận key và che HTTP. Thiếu một từ chỉ gây từ chối nhầm, không gây lọt; phép kiểm đối chiếu bảng mã của cổng và mọi tên trường thấy trong storage.
5. **Nạp thiếu bí mật thì chặn chữ mới, không lọc:** đọc lỗi (hoặc ra null) một key trong danh mục hay token → `napDu = false`. Khi đó `KhoGhi` chỉ nhận lần ghi **không thêm chữ mới** so với bản đang lưu (bật/tắt, giới hạn ngày, xóa key) và trạng thái cổng (chỉ số, mã, ID, tên model đã nhận). Lệnh thêm chữ mới trả `nap_thieu`. Mỗi lệnh của bảng thử nạp lại. Key trong danh mục mà kho bí mật trả null được đánh dấu `mat_khoa` để anh xóa.
6. **Dữ liệu ngoài (tin, danh mục, blocklist, watchlist) lọc ở cửa vào trên dữ liệu MỚI:** mục tin dính mảnh → bỏ mục; blocklist hay watchlist mới dính mảnh → coi như tải hỏng (giữ bản cũ, mất trạng thái «đã xác minh» → link vàng, không mở được). Không bao giờ xóa tên miền đã chặn.
7. **Phản hồi HTTP cho khách:** che mảnh ≥ 8 ký tự không phân biệt hoa thường trên `content`, `arguments`, id/tên công cụ; luồng SSE giữ lại 7 ký tự cuối và 7 ký tự ngữ cảnh đã gửi để bắt mảnh qua ranh giới sự kiện. Bỏ các mảnh nằm trọn trong tiền tố công khai (`sk-or-v1-`). `GET /v1/models` chỉ đọc bảng model/chuỗi đã qua cửa (bộ nhớ chỉ đổi SAU khi ghi storage thành công).
8. **Bỏ lọc ở điểm ra bảng** (`locRa` trong `xu`, `panels.post`): dữ liệu bảng lấy từ storage và bộ nhớ đã qua cửa; lọc ở đây chính là thứ làm mất `nganSach`. Phép kiểm (không phải mã chạy) dò mọi phản hồi bảng.
9. **Dữ liệu cũ (bản trước bản này):** lúc khởi động, khi nạp đủ, dọn một lần theo cấu trúc (chuỗi dính mảnh → `da-che`, khóa bảng động dính mảnh → bỏ, ID không bao giờ đổi); nếu phải bỏ tên miền khỏi blocklist thì đặt lần tải gần nhất là hỏng (mất «đã xác minh»). Với dữ liệu ghi bởi bản này, bước dọn không đổi gì (bất biến đã giữ).

Đánh đổi chấp nhận: anh không thêm được key có mảnh trùng chữ đã lưu (với key thật ngẫu nhiên, xác suất trùng 8 ký tự liền gần bằng 0; trường hợp thật là dán nhầm key vào ô khác trước đó, và khi ấy từ chối là đúng). Nội dung model trả lời có mảnh trùng key bị thay `[da-che]`.

## 4. Đối chiếu 7 ca

| Ca | Theo đề xuất |
|---|---|
| 1 ghi dở | `goChan` và `key.them` cùng khóa: hoặc goChan ghi trước (rồi `key.them` thấy mảnh → từ chối), hoặc key trước (goChan bị từ chối lúc ghi) |
| 2 tên chuỗi | chuỗi có trước → `key.them` từ chối; `GET /v1/models` không bao giờ thấy |
| 3 HTTP | che mảnh không phân biệt hoa thường, kể cả qua ranh giới SSE |
| 4 lỗi đọc token | không lọc gì; chặn chữ mới; ID, `nganSach` giữ nguyên; null cũng là nạp thiếu; thử nạp lại mỗi lệnh |
| 5 blocklist | `key.them` từ chối (tên miền chặn có mảnh); không bao giờ xóa tên miền chặn |
| 6 `gioiHanNgay` | tên trường cố định không xét |
| 7 quét lỗi | đọc storage lỗi lúc nhận key → từ chối `quet_loi`, không báo thành công |

## 5. Phản biện chỉ đọc lần 1 (Opus, trước khi viết mã) và cách xử lý

Kết luận của phản biện: đúng hướng, đóng được họ «đua» và «lọc phá dữ liệu», nhưng chưa kín ở những chỗ đề xuất bỏ trống.

| # | Mức | Phản biện nêu | Xử lý |
|---|---|---|---|
| 1 | NẶNG | Token null (mới cài, sau thu hồi) bị tính là nạp thiếu → không thêm được key đầu | Token null là bình thường; chỉ đọc LỖI mới thiếu. Đổi token thành công gỡ trạng thái thiếu do token. Ca cố ý sai `xh-9h` |
| 2 | NẶNG | Luật «không chữ mới» chặn lưu bộ đếm → mất ngân sách sau khởi động lại | `keyApi.trangThai` miễn luật này (chỉ chứa số, mã, ID, tên đã qua cửa). Phép thử ca 4b |
| 3 | NẶNG | Kẹt khóa: KhoGhi gọi lại chính nó; ngược thứ tự với hàng đợi KM | KhoGhi không vào lại: trong khóa chỉ ghi qua `w` (`doc((w) => …)`), `w` hết hiệu lực khi ra khỏi khóa. Thứ tự: hàng đợi KM ngoài, KhoGhi trong; việc giữ KhoGhi không gọi vào KM (`donCu` ghi thẳng qua `w`). Phép kiểm tĩnh cấm `this.luuTru.set/doc` trong `napTrong` |
| 4 | NẶNG | Bỏ qua theo tên trường lách được (chuỗi tên `ma`) | Bỏ hẳn cách bỏ qua theo tên trường; thay bằng loại mảnh của từ công khai (mục 3.4). Giá trị dưới mọi khóa đều được xét |
| 5 | NẶNG | `toLowerCase` đổi độ dài (`İ`) làm lệch vị trí che; cắt đôi cặp surrogate | Chỉ hạ A–Z (`haThuong`); không cắt giữa cặp surrogate. Phép thử ca 3 có `İ`, dò 300 luồng ngẫu nhiên có emoji; ca `xh-9f` |
| 6 | VỪA | Đổi bộ nhớ trước khi ghi; `xoa/bat/gioiHan` sửa chung mảng ngoài hàng đợi | Mọi chỗ: ghi xong mới đổi bộ nhớ. Danh mục key: tính bản mới TỪ bản hiện hành bên trong khóa ghi (`sua`). Ca 4b, `xh-9i` |
| 7 | VỪA | `key.them` dở dang để K mồ côi | Hoàn tác: xóa khỏi kho bí mật, bỏ khỏi bộ che. Phép thử + `xh-9j` |
| 8 | VỪA | Key đọc lỗi mãi làm kẹt nạp thiếu | Mỗi lệnh thử nạp lại (dưới khóa). Key mất/đọc lỗi hiện «mất key»; xóa nó mà `secrets.delete` thành công thì bỏ metadata và gỡ nạp thiếu; `secrets.delete` lỗi thì trả `xoa_loi`, KHÔNG quên key (sửa theo Duet NHẸ 2: quên thì key nằm lại trong kho bí mật, không còn đường xóa và hết được kiểm mảnh). Ca 4c + `xh-9l` |
| 9 | VỪA | Tiền tố công khai chỉ loại ở HTTP | Dùng chung một tập mảnh cho mọi chỗ (mục 3.4) |
| 10 | VỪA | Dữ liệu cũ đi thẳng ra bảng khi chưa dọn | Dọn chạy mỗi lần nạp chuyển sang đủ (cả lần nạp lại). Khi chưa đủ thì dữ liệu cũ của BẢN TRƯỚC (chưa gộp, chỉ có trên máy thử) có thể hiện ra bảng: chấp nhận, ghi ở mục 6 |
| 11 | VỪA | Blocklist có mảnh trùng thì mất «đã xác minh» mãi | Đúng, chấp nhận (an toàn: chỉ mở link nhà chính chủ); bảng ghi rõ lý do «có tên miền trùng một đoạn key đã lưu» |
| 12 | NHẸ | `locAtom` có `persist:'storage'`: bảng có thể tự ghi; `thuHoi` phải khóa ngay; SSE ngữ cảnh phải là chữ thô | Phép kiểm tĩnh cấm `set(locAtom`; `thuHoi` giữ `tk = null` ngay, ngoài KhoGhi; ngữ cảnh SSE là chữ thô, mỗi `content`/`arguments` một bộ che |

## 5b. Phản biện chỉ đọc lần 2 (Opus, trên mã đã viết) và cách xử lý

Kết luận: storage và phản hồi bảng giữ được bằng cửa vào; không tìm được đường lọt với dữ liệu ghi bởi bản này.

| # | Mức | Phản biện nêu | Xử lý (phép thử · ca cố ý sai) |
|---|---|---|---|
| 1 | NẶNG | Tên hàm / id công cụ tách qua nhiều sự kiện SSE (mỗi mảnh < 8 ký tự), khách ghép lại ra key | Kiểm mảnh trên chuỗi ĐÃ GHÉP theo (lựa chọn, công cụ); dính thì cắt luồng bằng lỗi tự dựng · «phản biện lần 2 (NẶNG 1)» · `xh-9q` |
| 2 | VỪA | Lời gọi kho bí mật treo giữ khóa ghi mãi | Hạn 15 giây cho `secrets.*`/`secrets.protection` trong khóa · «kho bí mật treo…» · `xh-9t` |
| 3 | VỪA | `secrets.protection` lỗi thoáng qua lúc khởi động: cổng không chạy lại; danh mục rỗng thì token không vào bộ che | Lệnh bảng nạp lại cả khi chưa đạt bảo vệ, dựng cổng khi chưa có · «secrets.protection lỗi thoáng qua…» · `xh-9s` |
| 4 | VỪA | Không phép thử nào giữ miễn trừ `keyApi.trangThai` khi nạp thiếu | Phép thử bộ đếm lưu khi một key mất · `xh-9r` |
| 5 | NHẸ | `donCu` lỗi bị nuốt; `xoa` gỡ nạp thiếu mà không dọn; `lamSach` có thể đổi `id` | `donCu` lỗi → nạp thiếu (thử lại lệnh sau); `xoa` để lệnh sau nạp lại; `lamSach` không đổi `id`. `doiToken` gỡ thiếu-do-token nay chạy `donTrong` (dọn dữ liệu cũ) · «Đổi token gỡ nạp thiếu thì dọn luôn…» · `xh-9u`. Chưa sửa: `GET /v1/models` có thể hiện dữ liệu CŨ khi nạp thiếu (chỉ dữ liệu bản trước lần 5; sửa sẽ làm danh sách model rỗng khi một key mất) |
| 6 | NHẸ | `model.dat`/`chuoi.dat` song song mất cập nhật | Tính bản mới trong khóa ghi |
| 7 | NHẸ | Phép thử đạt cả khi mã sai (bộ dò quét JSON.stringify, ngẫu nhiên không kiểm K được nhận, đua bỏ im lặng) | Bộ dò quét chuỗi thô; lượt ngẫu nhiên sạch thì K PHẢI được nhận; không giữ được lần ghi là trượt. Chưa sửa: bộ dò dùng chung danh sách từ công khai với mã; phép kiểm tĩnh «gọi lại khóa» chỉ xét `napTrong` |

## 6. Giới hạn còn lại (ghi rõ, ngoài phạm vi)

- Định nghĩa «lọt» là mảnh **≥ 8 ký tự liền**. Nhà cung cấp hay model trả key có chèn ký tự (dấu cách mỗi 7 ký tự, mã hóa base64/hex) thì không bắt được.
- Khách vẫn thấy tới 7 ký tự hai bên chỗ `[da-che]`.
- Không thêm được key có mảnh trùng chữ đã lưu; blocklist nguồn có tên miền trùng mảnh key thì mất «đã xác minh» chừng nào còn key đó.
- Dữ liệu ghi bởi bản trước lần 5 chỉ được dọn khi nạp đủ bí mật.
