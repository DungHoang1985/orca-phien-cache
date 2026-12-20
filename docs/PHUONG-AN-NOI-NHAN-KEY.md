# Phương án: mỗi key gửi tới đúng một nơi nhận đã xác nhận (PR #17, Key API bước 3)

Viết 20/12/2026, task_22eb691111f6. Trạng thái: **bản 2, đã sửa theo phản biện Opus** (kết quả phản biện ghi ở cuối tệp).

## 1. Vì sao viết tài liệu này

Codex bắt cùng một lớp lỗi «key gửi sai nơi nhận» ba lượt liền:

| Lượt | Ca | Vì sao lọt |
|---|---|---|
| Kiểm mù tại 2321d2e | Key Google dạng `AQ.` chọn nhầm Groq → gửi sang `api.groq.com` | Bộ lọc chỉ chặn tiền tố ĐÃ BIẾT của nhà khác. |
| Xác nhận hẹp tại 7be7e8c, NẶNG 1 | Bản nháp dán dưới nhà tự nhập A (`https://api.vidu.com/v1`), A bị xóa, thêm B (`https://api-vidu.com/v1`) cùng id `khac-api-vidu-com` → bấm lưu thì key ghim B | Xác nhận URL **của nhà** được dùng thay cho xác nhận nơi nhận **của key**; ghim chỉ có id nhà, mà id nhà không định danh máy chủ. |
| Xác nhận hẹp tại 7be7e8c, NẶNG 2 | Key cũ không rõ tiền tố, ghim `{nha:'groq'}` từ trước PR → vẫn gửi | Ghim cũ và ghim mới cùng dạng `{nha}`: không phân biệt «đã xác nhận nơi nhận» với «chưa». |

Ba lần vá đều vá **một ca**. Nguyên nhân chung: **không có dữ kiện nào gắn key với một máy chủ cụ thể**. Ghim chỉ lưu
`id nhà` (và URL cho nhà tự nhập), nơi nhận thật được suy ra lúc gửi từ cấu hình hiện hành. Đường thêm key có hai
nhánh miễn xác nhận (tiền tố khớp dương; nhà tự nhập đã xác nhận URL). Bản nháp trên bảng không gắn với nơi nhận nào.

## 2. Bất biến (bản 2, sau phản biện)

> **BB-1.** Mỗi key gắn với ĐÚNG MỘT nơi nhận đã được anh xác nhận cho chính key đó: `goc` = origin đầy đủ
> (`https://host[:port]`, đúng bằng `new URL(goc).origin`), lưu trong ghim bí mật `ghim.<idKey>` cùng nhà, và (nhà tự nhập)
> URL gốc đầy đủ `url` với `origin(url) === goc`. Id nhà KHÔNG phải nơi nhận.
>
> **BB-2 (một cổng).** Key chỉ rời tiến trình bằng một **phiếu gửi**. Phiếu chỉ do MỘT hàm dựng: `phieuGui(key, duongDan)`
> (nha-cung-cap.ts). Hàm đó xét mọi luật (ghim có `goc` hợp lệ; ghim cùng nhà với key; `origin(URL theo cấu hình hiện
> hành) === ghim.goc`; nhà tự nhập: `ghim.url === baseUrl === URL đã xác nhận trong kho bí mật`; key không mang tiền tố
> nhà khác; mã tài khoản hợp lệ) rồi trả `{ ok: true, phieu }` hay `{ ok: false, lyDo }`. `lyDoKhoaGui` của bảng là
> chính hàm này (không còn hàm riêng có thể lệch). Phiếu là đối tượng đóng băng, đăng ký trong một `WeakSet` riêng
> của mô-đun: không dựng giả được bằng chữ.
>
> **BB-3 (chỗ duy nhất gắn key).** `goiRa` (goi-ra.ts) không còn nhận `khoa` trần: nhận `phieu`, kiểm `laPhieu(phieu)`,
> rồi gửi đúng `phieu.url` với `Authorization: Bearer phieu.khoa`. Người gọi không truyền URL hay origin riêng cho
> yêu cầu có key, nên không thể «tự tính origin từ URL» (ca cố ý sai của phản biện).
>
> **BB-4.** Không có nhánh miễn xác nhận. `key.them` luôn đòi `noiNhan` (origin) và, với nhà tự nhập, `urlNhan`;
> worker so với cấu hình TRONG khóa ghi rồi mới ghi ghim. Key KHÔNG khớp dương tiền tố của nhà (kể cả nhà tự nhập) còn phải
> có `xacNhanKey` = origin, bảng chỉ gửi khi anh đã tích ô «Tôi chắc…»; worker tự đòi (bản 3, sau phản biện trước khi báo
> xong). Tiền tố khớp dương không miễn gì, chỉ bớt một bước hỏi.

Mã lỗi riêng, tới được người dùng và phép thử: `chua_xac_nhan_noi_nhan` (ghim chưa có `goc`), `noi_nhan_doi` (cấu
hình hiện hành khác nơi nhận đã gắn), `noi_nhan_lech` (`key.them`/xác nhận gửi nơi nhận khác cấu hình). «Thử key» trả
đúng mã này; cổng trả `chua_xac_nhan_noi_nhan` khi mọi key của đích bị chặn vì chưa xác nhận (không còn rơi vào
`key_hong`). Thêm cả ba vào tu-cong-khai.ts và bảng chữ.

## 3. Mọi đường gửi hiện có (grep 20/12/2026)

Lệnh: `grep -rn "Authorization\|fetch(\|goiRa(" plugin/src --include=*.ts --include=*.tsx` (bỏ tệp `.test.`).

| Chỗ | Có gửi key? | Nối vào cổng |
|---|---|---|
| goi-ra.ts `taoGoiRa` → `fetch` / `https.request` | Chỗ DUY NHẤT đặt `Authorization: Bearer <khoa>` | Chỉ nhận `phieu` (BB-3). |
| cong.ts `goiMot` → `this.goiRa(${base}/chat/completions, { khoa })` | Có (cổng nội bộ cho OpenCode) | `phieuGui(u.key, '/chat/completions')` (BB-2); `ungVien` dùng cùng hàm để bỏ key bị chặn. |
| worker-key.ts `key.thu` → `goiRa(${base}${diem}, { khoa })` | Có («Thử key» và «Kiểm và lưu») | `phieuGui(k, diemThu)` (BB-2); trả `lyDo` của phiếu. |
| khuyen-mai.ts → `this.goiRa(url, { accept })` | Không (tải tin khuyến mãi) | Không phiếu: yêu cầu không có header key. |
| thu-chung.ts:172 | Không (khách thử gọi cổng nội bộ bằng token nội bộ, chỉ phép thử) | Ngoài phạm vi. |


### Đường thử (phép thử) và bản đồ máy chủ giả

Hiện phép thử ghi đè URL bằng `cfg.baseUrl[nhà]` TRONG cổng và `key.thu`: URL đưa vào `goiRa` là máy chủ giả. Đổi:
- XÓA hẳn `CauHinhCong.baseUrl` và `tc.cfg.baseUrl`; phép kiểm tĩnh cấm dùng lại.
- Phiếu luôn mang URL THẬT theo cấu hình. `taoGoiRa(dich, { doiDich, dichThu })` (chỉ phép thử): `dich_cam` xét URL
  thật với danh sách chạy thật (`dichNha()`, nên nhánh nhà tự nhập chưa xác nhận vẫn có phép thử); rồi nếu `doiDich`
  đổi URL thì URL đã đổi phải nằm trong `dichThu`. `kiemIp` xét trên URL thật (tên máy nhà tự nhập); URL đã đổi là
  127.0.0.1 nên phép thử đặt `kiemIp` theo URL thật nhưng gửi không qua DNS.
- Bản đồ theo nhà (`baseThu: { groq: may.url }`, nhà có `{taiKhoan}` thì so theo mẫu 32 hex) và theo origin
  (`gocThu: { 'https://api.vidu.com': mayA.url, 'https://api-vidu.com': mayB.url }`).
- Hàm dựng phép thử `keyCua` ghi `goc` bằng CHUỖI CỐ ĐỊNH (không gọi hàm của mã chạy thật), và có ca ghim không `goc`.

Phép kiểm tĩnh (key-api.tinh.test.ts), trên mã không phải phép thử (thu-chung.ts là tệp phụ phép thử: kiểm thêm
không tệp mã chạy thật nào nhập nó): gán header `Authorization` chỉ ở goi-ra.ts; `fetch(`, `http(s).request(`,
`http(s).get(`, `tls.connect(`, `net.connect(`/`createConnection(`, `WebSocket`, `undici` chỉ ở goi-ra.ts; không mã
nào còn `baseUrl?.[` của cấu hình cổng.

## 4. Dữ liệu ghim

`ghim.<idKey>` (kho bí mật Orca) = JSON `{ nha, goc, url? }`:
- `goc`: `https://` + tên máy (+ `:cổng` nếu có), đúng bằng `new URL(goc).origin`. Có `goc` hợp lệ = bằng chứng đã xác nhận.
- `url`: chỉ nhà tự nhập, URL gốc đầy đủ đã xác nhận (đổi đường dẫn cùng host cũng chặn).
- `docGhim`: cho phép khóa `nha`, `url`, `goc`; `goc` có mà sai dạng → `hong`. Thiếu `goc` → `co` nhưng **chưa xác nhận**.

### Key cũ (BB nâng cấp)

| Ghim lúc nạp | Trước | Sau |
|---|---|---|
| Vắng (key từ PR #7) | Có tiền tố khớp nhà → tự ghi `{nha}` | KHÔNG tự ghi gì. Key giữ nguyên, khóa gửi, lý do `chua_xac_nhan_noi_nhan`. |
| `{nha}` / `{nha,url}` (cũ, không `goc`) | Gửi được | Khóa gửi, lý do `chua_xac_nhan_noi_nhan`. |
| Hỏng | Khóa, «lưu lại key» | Giữ nguyên. |
| `{nha,goc,url?}` | — | Gửi khi BB-3 đạt. |

Gỡ khóa (bản 2): băng báo đầu thẻ Key «N key lưu từ bản cũ chưa xác nhận nơi nhận», mỗi nhà một nút «Xác nhận: gửi key
<Nhà> tới <host>». Lệnh `key.xacNhanNoiNhan { nha, noiNhan, urlNhan? }`, trong khóa ghi, với từng key của nhà đó:
không chờ xóa, ghim không hỏng, không mang tiền tố nhà khác; `noiNhan` bằng origin cấu hình hiện hành (nhà tự nhập:
`urlNhan` bằng URL đã xác nhận). Ghim CÓ `url` (nhà tự nhập): chỉ bổ sung `goc`, không bao giờ đổi `url` (`urlNhan`
phải bằng `ghim.url`; khác → bỏ qua key đó, anh lưu lại key). Ghim VẮNG: nhà lấy từ storage (giả được), nên chỉ
xác nhận khi giá trị key trong kho bí mật mang tiền tố khớp dương đúng nhà đó; không thì bỏ qua (anh dán lại key).
Trả số key đã xác nhận và số bỏ qua. Bảng gửi lại đúng origin nó hiện (cấu hình đổi giữa chừng → `noi_nhan_lech`).

## 5. Bản nháp trên bảng

- Khi ô «Key» ở bước 3 có chữ lần đầu, bảng ghi **nơi nhận của bản nháp** `banNhap = { nha, goc, url }` theo nhà
  đang hiện (lấy từ `chuoi.ds`, thêm trường `goc`).
- Sau mỗi lần `tai()` (mọi lệnh và sự kiện đổi dữ liệu đều gọi), `kiemBanNhap()`: nhà của bản nháp không còn, không
  chọn được (nhà tự nhập mất xác nhận), hoặc `goc`/`url` khác → `roiBuocNhap()` (xóa key nháp, ô «Tôi chắc», kết quả cũ),
  đặt lại bước THẬT (`themBuoc` = 1 nếu nhà không còn, 2 nếu còn mà đổi địa chỉ) và báo «Địa chỉ nhận key của X vừa
  đổi: bảng đã xóa key nháp». Nhà đã chọn mà không còn thì cũng đặt lại `themBuoc` (không chỉ đổi giá trị hiển thị).
- «Kiểm và lưu» gửi `noiNhan = banNhap.goc`, `urlNhan = banNhap.url`; nút tắt nếu `banNhap` lệch nhà đang hiện.
  Worker so với cấu hình trong khóa ghi (BB-4), nên dù bảng sai, key vẫn không ghim nơi khác.
- `banNhap` không lưu qua lần khởi động (atom thường; `themBuoc`/`nhaNhap` vẫn lưu). `chuoi.ds` chưa tải hay lần tải gần
  nhất lỗi → coi như lệch: nút tắt. Nút «Xóa ô key» cũng xóa `banNhap` và tăng lượt nhập.
- «Lưu vào <nhà khác>» (key mang tiền tố khớp dương của nhà khác): dựng lại `banNhap` theo nhà đích rồi mới lưu.
- Ô «Tôi chắc: gửi key tới <host>» hiện khi tiền tố không khớp dương, **kể cả nhà tự nhập**; tích ô lưu `goc` của
  bản nháp. Tiền tố khớp dương: không hiện ô, nút «Kiểm và lưu» (câu ngay trên nút nêu tên máy) là xác nhận.

## 6. Ngoài phạm vi / đánh đổi

- Mọi key cũ phải bấm xác nhận một lần sau khi cập nhật (kể cả key `gsk_` dưới Groq). Chấp nhận: theo BB-4, tiền tố
  không là bằng chứng.
- DNS của tên máy đã xác nhận đổi IP: ngoài phạm vi (origin là tên máy; nhà tự nhập đã có kiểm IP công cộng lúc nối).
- Chuyển hướng 3xx: `goiRa` vẫn từ chối mọi chuyển hướng (không theo), nên key không đi tới origin khác qua 3xx.
- Cổng xét `phienConDung` đồng bộ ngay trước khi gửi, nhưng `goiRa` còn phân giải DNS và bắt tay TCP/TLS trước khi ghi
  tiêu đề mang key: key bị tắt trong vài mili giây đó vẫn tới nhà (phản biện Opus lần 5, NHẸ). Chấp nhận: lần gửi đã bắt đầu,
  đích vẫn là nơi nhận đã xác nhận qua `phieuGui`, và kết quả của lần gửi đó không được áp (§10).

## 7. Bảng 9 điểm của xác nhận hẹp tại 7be7e8c

| Điểm | Cách sửa | Phép thử (CI) | Ca cố ý sai (phải trượt) |
|---|---|---|---|
| NẶNG 1 bản nháp A → B cùng id | BB-1..4 + §5 | Hai máy giả A/B, nhà tự nhập cùng id: bảng xóa nháp, lùi bước thật; gọi thẳng `key.them` thiếu/sai `noiNhan`/`urlNhan` → từ chối; đổi đường dẫn cùng host → khóa gửi; máy B nhận 0 yêu cầu ở «Thử key», cổng, `key.them` | `phieuGui` bỏ so origin (thử đơn vị: nhà viết cứng có `ghim.goc` cũ, giả cảnh bản cập nhật đổi baseUrl); `phieuGui` bỏ so URL nhà tự nhập; `goiRa` nhận khóa không phiếu; `key.them` miễn khi khớp tiền tố; miễn cho nhà tự nhập; `kiemBanNhap` không xóa nháp |
| NẶNG 2 key cũ ghim `{nha}` | §4 | Nạp ghim cũ (không `goc`), key không tiền tố và key `gsk_`: 0 yêu cầu ở «Thử key» và cổng; xác nhận đúng origin rồi gửi được; xác nhận sai origin bị từ chối | coi ghim chỉ có `nha` là đã xác nhận; giữ chuyển đổi tự động theo tiền tố |
| VỪA sửa ô khi đang lưu | Sửa ô luôn xóa `ketQuaLuu` (cả lúc bận); dòng «đang xử lý» riêng theo `dangLuu`; kết quả lượt cũ báo qua thông báo đầu bảng (không mất) | Giữ phản hồi Google 401, gõ key mới; kiểm lúc bận và sau khi xong: không còn câu chờ cũ | chỉ xóa khi rảnh |
| VỪA chờ kích hoạt Google (LỊCH SỬ — đã thay bằng §10: không còn `choKichHoat`) | Worker giữ trạng thái `choKichHoat` theo id CÓ HẠN 5 phút (đóng bảng giữa chừng: hết hạn thì về «Chưa kiểm») (key mới chưa kiểm đạt, nhà chậm kích hoạt, 401 lần đầu): không ghi `key_hong`, cổng không dùng key trong lúc chờ; lần kiểm lại 200 → đạt, 401 → hỏng, lỗi khác → bỏ trạng thái chờ («Chưa kiểm») | 401→200, 401→lỗi mạng, 401→401; kiểm giữa hai lượt: dòng key «Đang chờ kích hoạt», không «Key không dùng được» | báo hỏng ngay lần đầu |
| VỪA chưa kiểm + cấm model | `mauKey` xét `daKiem === false` trước `cham90`/`nghiModel`; `chuaKiem` tính từ dữ liệu, không so chữ huy hiệu; câu «Bật lại» chỉ khi có key tắt thật | Một key bật, chưa kiểm, `nghiModel`; thêm `cham90` | xét cấm model trước đã kiểm |
| VỪA đánh dấu thành công khi mới nhận 2xx | Dời cả `quenLoi` (đặt lại chuỗi lỗi) và `daDuoc` về lúc lượt hoàn tất hợp lệ (nhánh ghi `ok` của `traDayDu` và `ket()` của luồng) | Máy giả 200 JSON hỏng, luồng cắt (không `[DONE]`), đối chứng hợp lệ | đặt cờ ngay khi nhận 2xx |
| VỪA nạp lại cổng mất `daDuoc` | Cổng báo worker ngay khi lượt hợp lệ hoàn tất (`kho.danhDauKiem`), không chờ `key.ds` | Gọi thành công lúc bảng đóng, khởi động lại cổng trước lần đọc đầu → `kiemDat` true | bỏ cờ khi nạp; chỉ ghi khi mở bảng |
| NHẸ ảnh Cloudflare | Dữ liệu mẫu lấy `coDiemKiem` từ `NHA[id].diemThu`; thử câu vẽ từ chính kịch bản chụp; chụp lại | panel.test: câu bước 3 của Cloudflare trong kịch bản chụp nói «chỉ gửi khi dùng» | bỏ cờ khỏi mẫu |
| NHẸ phép xuyên suốt | `kiem_xuyen_suot` kiểm tập tên trượt có CẢ tệp lỗi nạp VÀ ít nhất một tên thuộc mong (không dựa chuỗi mô tả cắt 300 ký tự) | Ca: chỉ lỗi nạp, không có phép thử mong đợi trượt → phải báo hỏng | ca cố ý sai chỉ có lỗi nạp |

## 8. Kết quả phản biện

Phản biện Opus chỉ đọc (20/12/2026, chỉ thấy tài liệu này, hai báo cáo Codex và mã; không thấy lập luận khác):
**KẾT LUẬN: SỬA**, 7 VỪA, 7 NHẸ, không NẶNG. Đã sửa phương án ở bản 2 như sau.

| # | Phản biện nêu | Xử lý |
|---|---|---|
| V1 | `noiNhan` do người gọi tự truyền: sửa thành `origin(URL)` thì lớp `goiRa` mất tác dụng mà phép thử vẫn qua | Thay bằng phiếu gửi có nhãn (BB-2, BB-3): `goiRa` chỉ nhận phiếu do `phieuGui` dựng |
| V2 | Ca «bỏ so origin ở `gocGuiKey`» không trượt (nhà tự nhập đã so trọn URL; nhà viết cứng origin là hằng); `lyDoKhoaGui` là hàm riêng | Gộp thành `phieuGui` trả `{phieu}|{lyDo}`; thử đơn vị nhà viết cứng có `ghim.goc` cũ và ghim `goc` lệch `url` |
| V3 | Mã `noi_nhan_lech` không tới người dùng (rơi vào `khong_ro_ket_qua`/`khong_ket_noi`) | Mã riêng ở «Thử key» và cổng, thêm vào tu-cong-khai.ts |
| V4 | Xác nhận key cũ: ghim vắng lấy nhà từ storage giả được; ghim `{nha,url}` có thể bị chuyển sang URL mới | Ghim vắng: chỉ khi tiền tố khớp dương; ghim có `url`: chỉ bổ sung `goc`, không đổi `url` |
| V5 | Nút «Lưu vào <nhà khác>» đi vòng qua điều kiện tắt, bản nháp vẫn gắn nhà cũ | Dựng lại `banNhap` theo nhà đích; có phép thử |
| V6 | Sau cập nhật mọi key bị khóa không báo, cổng nói `key_hong` | Cổng trả `chua_xac_nhan_noi_nhan`; băng báo + nút xác nhận theo nhà |
| V7 (LỊCH SỬ — đã thay bằng §10) | `choKichHoat` chỉ trong bộ nhớ, đóng bảng giữa chừng là kẹt | Hạn 5 phút, hết hạn về «Chưa kiểm» |
| N1 | `doiDich`: chưa nói `dich_cam`/`kiemIp` xét URL nào; Cloudflare | URL thật trước, URL đổi chỉ so `dichThu`; xóa `cfg.baseUrl`; mẫu 32 hex |
| N2 | `goiRa` chỉ so origin | Phiếu mang trọn URL; `docGhim` kiểm `goc` https, đúng dạng origin, nhà tự nhập `goc === origin(url)` |
| N3 | Phép kiểm tĩnh «chỉ goi-ra.ts có chữ Authorization» trượt ngay; thiếu `http.request`, `tls`, `net`, `WebSocket`, `undici` | Kiểm câu gán header; danh sách cấm đủ; thu-chung.ts là tệp phụ phép thử |
| N4 | `keyCua` tự điền `goc` bằng hàm thật → vòng lặp tự đúng | Chuỗi cố định; có ca không `goc` |
| N5 | `banNhap` khi `chuoi.ds` chưa tải/lỗi; «Xóa ô key»; khởi động lại | Coi là lệch (tắt nút); «Xóa ô key» xóa `banNhap`; không lưu qua khởi động |
| N6 | Sửa ô khi đang lưu làm mất kết quả lượt cũ | Báo kết quả lượt cũ ở thông báo đầu bảng |
| N7 | `daDuoc` qua storage thừa và giả được; `quenLoi` vẫn xóa chuỗi lỗi khi 200 hỏng | Bỏ `daDuoc` khỏi `nap`, ghi `kiemDat` qua worker lúc hoàn tất; dời `quenLoi` về lúc hoàn tất |
| N8 | Có cách gọn hơn hai lớp | Theo: một lớp phiếu + so trong khóa ghi |

## 9. Phản biện trước khi báo xong và security-review (20/12/2026)

**security-review** (tác tử Opus chỉ đọc, dải 7be7e8c..9ad08be): không có lỗ hổng đạt ngưỡng tin cậy 8/10. Đã soát: móc phép
thử (`doiDich`, `baseThu`, `gocThu`) không với tới khi chạy thật; `Authorization` chỉ gắn qua phiếu; storage sửa/khôi phục
lệch; nhà tự nhập trùng id; `key.xacNhanNoiNhan`; lộ bí mật qua trường/nhật ký mới.

**Phản biện Opus chỉ đọc** (dải 7be7e8c..e9e2c7b): **SỬA**, 3 VỪA, 5 NHẸ. Xử lý:

| Phản biện nêu | Xử lý |
|---|---|
| VỪA: ca `py-utf8-2` sẽ ra lỗi công cụ (phép thử ném lỗi → `ERROR`, không `FAIL`) | Phép thử bắt `UnicodeEncodeError` rồi `self.fail`; mong đợi thêm tên phép thử chạy qua ống |
| VỪA: nhánh «ghim cũ có `url` chỉ bổ sung `goc`» chưa có phép thử/ca cố ý sai | Hai phép thử hai máy giả (ghim cũ url A, cấu hình B → so 0, ghim không đổi, A/B nhận 0; cấu hình đúng A → chỉ bổ sung `goc`); ca `nn-21` |
| VỪA: xác nhận riêng cho key không rõ tiền tố chỉ còn ở bảng | Trường `xacNhanKey` (bảng chỉ gửi khi đã tích ô), worker đòi khi tiền tố không khớp dương; ca `nn-22` (bảng gửi khi chưa tích), `nn-23` (worker bỏ đòi) |
| NHẸ: ảnh Cloudflare chưa chụp lại | Đã chụp lại `them-3-cf-360.png` (anh thu nhỏ Orca), qua kiểm ảnh, đã xem |
| NHẸ: `nap()` bỏ `daDuoc`; ghi `kiemDat` mỗi lượt | Giữ không nạp `daDuoc` từ storage (phản biện phương án N7: giả được); chỉ gọi `danhDauKiem` khi key còn `kiemDat === false`. Ghi lỗi thì `key.ds` ghi lại khi bảng mở (còn trong phiên) |
| NHẸ: phiếu bị từ chối giữa chọn ứng viên và gửi → mã gộp, đã đếm lượt | `chayLuot` xét `xetGui` TRƯỚC khi đếm, bị chặn thì thử ứng viên kế (lớp ném trong `goiMot` giữ làm chốt cuối) |
| NHẸ: `chuoi.ds` lỗi thoáng qua làm xóa nháp với lý do sai | `kiemBanNhap` không làm gì khi lần tải lỗi (nút đã tắt) |
| NHẸ: chờ ghi `kiemDat` 500 ms có thể chập chờn trên CI | Chờ tới 5 giây |

Không thêm ca cố ý sai cho hai NHẸ «xét phiếu trước khi đếm» và «không xóa nháp khi tải lỗi»: chỉ lộ khi cấu hình đổi đúng
giữa hai bước của một lượt, hay khi lệnh tải lỗi; ghi lại ở đây thay vì giả lập không ổn định.

## 10. Kết quả gửi bất đồng bộ: MỘT điểm áp theo thế hệ; cắt tự kiểm lại Google (xác nhận hẹp Codex lần 4, 20/12/2026)

Ba lượt liền (lần 2, 3, 4) cùng một loại lỗi: kết quả của một lần gửi bất đồng bộ được áp vào key SAU khi trạng thái đã đổi
(tắt/bật, quá hạn, tắt plugin, lượt mới). Vá từng lối ra không hội tụ. Hai quyết định:

**1. Cắt phạm vi: bỏ hẳn tự kiểm lại key Google.** Không còn mục chờ, mã lượt, kết quả lưu sẵn, vòng hỏi của bảng. Lần đầu
key Google CHƯA từng xác thực trả 401: worker GIỮ key, không cho nghỉ, trả `cho_kich_hoat`; bảng nói «key mới có thể cần 1–2
phút để kích hoạt: chờ rồi bấm «Thử key»; vẫn 401 thì key sai, xóa rồi tạo key mới». Worker chỉ nhớ DẤU GIỜ của 401 đầu
(theo id và thế hệ): 401 lần sau khi đã quá 1 phút mới kết luận chắc sai. *(Bộ đếm «401 đầu / sau 1 phút» này đã bỏ ở mục 3
dưới đây.)*

**3. Cắt phạm vi lần hai (xác nhận hẹp Codex lần 5 tại 3c9fb74; Thủy Còi theo anh Dũng, 20/12/2026).**

- **Không tự xóa, không tự tắt key theo bất kỳ phản hồi nào.** 401/403 chỉ đổi nhãn khung key thành «Bị từ chối», kèm nút
  «Xóa key» để anh tự bấm. Bảng «Kiểm và lưu» không gọi `key.xoa`; `key.xoa` chỉ có một dạng `{ id }` (nút của anh), không
  còn `theHe`, `tuDong`, `chacSai`. Lý do: yêu cầu tự xóa theo 401 cũ từng xóa được key đã kiểm thành công (sau một lần
  thử 200 hay sau tải lại plugin).
- **Mọi 401 cùng một câu, không giữ trạng thái:** «Key bị từ chối. Nếu là key Google vừa tạo, đợi 1–2 phút rồi bấm «Thử
  key»; nếu vẫn bị từ chối thì key sai hoặc đã bị thu hồi: bấm «Xóa key» rồi thêm key mới.» (`CAU_TU_CHOI`, panel.tsx). Bỏ
  `cho_kich_hoat`, `lan401`, `KICH_HOAT_CHAM`, `KICH_HOAT_MS`. Key bị từ chối vẫn nghỉ ở cổng như trước (không phải tắt);
  «Thử key» đạt thì hết nghỉ.
- **Hàng đợi theo key:** mọi thay đổi trạng thái (tắt, bật, xóa) và mọi lần áp kết quả cho cùng một key chạy NỐI TIẾP
  (`theoKey`); `apKetQua` xét phiên và thế hệ SAU khi đã vào hàng (nên một lệnh tắt đang ghi luôn xong trước khi kết quả
  được xét). Lệnh đổi trạng thái đánh dấu `dangDoi` ngay lúc nhận; trong lúc đó cổng không chụp được phiên hợp lệ (không
  gửi key), còn «Thử key» chờ ghi xong rồi mới chụp thế hệ (`chupPhien`) và gửi. Thế hệ tăng MỘT lần, trong hàng đợi,
  trước khi ghi.

**2. Một cơ chế chung cho mọi kết quả còn lại** (`worker-key.ts`):

| | |
|---|---|
| Thế hệ | `theHe[id]` tăng ở MỌI thay đổi trạng thái của key: tắt, bật, xóa — một lần, TRONG hàng đợi của key, trước khi ghi kho (mục 3). Phiên plugin: đối tượng `st` của lần kích hoạt (tắt/tải lại plugin = phiên mới; phiên cũ có `dangChay = false` và tín hiệu hủy). Key mới có id mới. |
| Chụp | Mọi lần gửi (Thử key, «Kiểm và lưu», lượt gọi của cổng) chụp `{ st, theHe }` LÚC BẮT ĐẦU (`phienGui(id)`). Cổng chụp lúc CHỌN ứng viên (cùng lúc xét `key.bat`), và ngay trước khi gửi từng ứng viên xét `phienConDung` (phiên còn chạy, thế hệ chưa đổi, key còn, đang bật, không chờ xóa): key bị tắt/xóa trong lúc chuỗi đang chạy thì không gửi. |
| Điểm áp duy nhất | `apKetQua(id, phien, ap)`: TRONG hàng đợi của key, xét phiên còn chạy (`the === phien.st`, `dangChay`, chưa hủy) và thế hệ chưa đổi, key còn và không chờ xóa; sai thì KHÔNG chạy `ap` (không ghi đã kiểm, không cho nghỉ) và trả `da_tat` / `luot_het`. Ghi `kiemDat`, cho nghỉ / hết nghỉ (`ghiThuKey`): CHỈ bên trong `ap` (cổng: cùng điều kiện qua `phienConDung`, thêm «đang bật» — xem dòng Cổng). |
| Đọc thân | Đọc thân phản hồi bị hủy (tắt plugin, quá giờ) → dừng, không áp. |
| Dùng chung lần gửi | «Thử key» trùng id dùng chung lần đang gửi CHỈ khi cùng phiên và cùng thế hệ. |
| Không đường tắt | `key.ds` chỉ đọc «đã xác thực» từ kho (`kiemDat`), không suy hay ghi từ cờ `daDuoc` trong bộ nhớ của cổng. Không đường nào tự xóa / tự tắt key (mục 3). Cổng lọc trạng thái của key đã xóa khi lưu (`xuat`): lượt còn bay về sau không dựng lại mục đó. |
| Cổng | Phản hồi của nhà gây trạng thái RIÊNG của key (nghỉ vì bị từ chối 401/402/403 hay cấm model, «lỗi gần nhất», quên chuỗi lỗi khi gọi được) chỉ áp khi `phienConDung` còn đúng NGAY LÚC ÁP (phản biện Opus lần 5); `phienConDung` cũng sai khi key đang đổi trạng thái (`dangDoi`). Ngoài điểm áp, có chủ ý: hạn mức là sự thật phía nhà (429, 5xx, nghỉ theo nhóm/dự án, đếm 429, hạn mức đọc từ tiêu đề) — bỏ thì cổng dồn gọi vào nhà; và cờ `daDuoc` (cổng đã thấy một lượt hoàn tất hợp lệ), không hiện, không ai được suy «đã xác thực» từ nó (ca cố ý sai nn-63, nn-64). |
| Bảng | Nhãn «Thử key» theo lượt bấm của từng id: kết quả của lượt cũ về sau không ghi đè nhãn của lượt mới. |

**4. Lần 7 (xác nhận hẹp Codex lần 6, lỗ hổng Antigravity, kiểm mù Duet lượt cuối; Thủy Còi theo anh Dũng, 20/12/2026).** Sửa theo
LOẠI lỗi, không theo ca:

| Loại | Một chỗ duy nhất | Thay cho |
|---|---|---|
| Hình dạng lệnh | `xu(ten, fn, hinh)` kiểm lúc chạy: lệnh đổi trạng thái key (`key.xoa {id}`, `key.bat {id,bat}`, `key.thu {id}`, `key.gioiHan {id,gioiHanNgay}`, `key.xacNhanNoiNhan {nha,noiNhan,urlNhan?,ids}`) nhận ĐÚNG các trường khai báo; phép kiểm tĩnh: mọi `xu` có `doiTrangThai` phải khai báo hình dạng; thừa (`tuDong`, `theHe`, `chacSai`…) hay thiếu → `lenh_sai`, không làm gì | Kiểu TypeScript (không có lúc chạy): lệnh tự xin xóa cũ `{ id, tuDong, theHe }` từng xóa key đã kiểm đạt (Codex lần 6, NẶNG) |
| Đổi trạng thái key | `doiTrangThai(ids, f)` cho tắt, bật, xóa, giới hạn ngày, xác nhận nơi nhận (nhiều id: xếp hàng mọi id đồng bộ, không khóa chéo); phép kiểm tĩnh: `kho.xoa/bat/gioiHan/xacNhanNoiNhan` chỉ gọi trong đó | Giới hạn ngày và xác nhận nơi nhận đổi key mà không tăng thế hệ (Antigravity) |
| Ảnh chụp còn đúng | `lyDoHet(id, phien)`: phiên plugin, thế hệ, đang đổi, key còn, không chờ xóa, VÀ cùng đối tượng cổng (`phien.cong`); dùng ngay trước khi «Thử key» gửi, trong `apKetQua`, và qua `phienConDung` của cổng | Ba bản điều kiện chép tay; khởi động lại cổng (đổi cổng trong Cài đặt) từng để kết quả cũ áp lên cổng mới (Antigravity) |
| Chụp và gửi | «Thử key» chụp phiên VÀ bắt đầu gửi trong CÙNG một lượt hàng đợi của key (phần đồng bộ tới lúc gọi `goiRa`) | Khe giữa lúc chụp và lúc gửi (Antigravity) |
| Thứ tự kết quả | Cổng đánh số mọi lần gửi (`moc()`, lượt cổng và «Thử key»); lời từ chối cả key ghi số của nó (`tuChoiSo`); «Thử key» ĐẠT của lần gửi BẮT ĐẦU TRƯỚC lần bị từ chối gần nhất không xóa chuỗi lỗi (`moiHon`); lần thử đó trả `vua_bi_tu_choi` (bảng không nói «ĐẠT»); lượt cổng song song gọi được vẫn chỉ đếm lại bậc, giữ hạn (`vua_duoc`, thiết kế PR #9) | Thử đạt về chậm xóa lần 401 mới hơn, key dùng lại trước hạn (Duet lượt cuối, VỪA) |
| Đọc thân | «Thử key» chỉ xét kết quả khi đọc TRỌN thân; đứt luồng / quá 4 MB → `khong_ket_noi`, không áp | Lỗi đọc thân rơi xuống nhánh ĐẠT (Antigravity) |
| Phân loại từ chối | «Thử key» dùng CÙNG hàm và CÙNG thứ tự với cổng (`isPaymentRequiredError` rồi `isKeyAuthError`, loi.ts): cần thanh toán → `nha_402`; 401, hay 400/403 nhà nói rõ key sai → `key_hong` (câu chung); 403/400 khác → `nha_chan` (kiểm quyền/vùng trước khi xóa, không cho nghỉ). Bỏ `ma400LaKeyHong` | Mọi 403 và 400 Google đều «key sai, bấm Xóa key» (Codex lần 6, VỪA) |
| Bảng | Kết quả bước 3 mang `id` của key vừa lưu; «Thử key» trên CHÍNH key đó tính lại câu bằng `cauKiemVaLuu`; lượt tải (`tai`) đánh số, lượt cũ về muộn bị bỏ; nút «Thử key» khóa khi đang thử (đã có) | Thử lại đạt mà bước 3 vẫn bảo «Xóa key» (Codex lần 6, VỪA); danh sách cũ đè mới (Duet) |
| Kho bí mật | Mọi `this.secrets.*` trong kho-key.ts bọc `hanGio` (phép kiểm tĩnh); đổi token ghi lỗi/quá hạn thì xóa luôn token có thể đã ghi muộn (không còn token lệch với tệp cred) | `doiToken` ghi token không hạn giờ trong khóa ghi (Antigravity) |

Không đổi: thế hệ chỉ trong bộ nhớ (Antigravity nêu «về 0 sau tải lại»): kết quả của phiên plugin trước bị chặn bởi so
`phien.st` (đối tượng phiên mới), không phải bởi số thế hệ — phép thử «401 về MUỘN sau khi tải lại plugin» giữ điều này. Bậc
nghỉ 401 lưu qua lần tải lại là chủ ý (cổng không dồn gọi vào key bị từ chối); «Thử key» đạt thì hết nghỉ.
