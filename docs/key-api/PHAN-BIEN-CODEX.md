# Phản biện thiết kế Key API — 17/12/2026

**ĐẠT CÓ SỬA** cho bước thử bằng dữ liệu giả. Trước khi dùng key và nội dung thật, cần giải quyết các điểm NẶNG và xác nhận khả năng chạy trên Orca. Chưa có mã mới để kết luận đã xảy ra rò rỉ.

Đã đọc nhánh key-api-tab tại dabd1ee, clone có sẵn trong %TEMP% tại 294c23fd0a30803e038145fe984df40e7b28365f và hướng dẫn `orca skills get orca-plugin-authoring --full`. Worktree thiếu kiểu sinh tự động nên đối chiếu thêm `D:/orca-phien-cache/plugin/.orca/types` ở cây chính. Không chạy FreeLLMAPI, plugin hay thử key. Các ca kiểm dưới đây dành cho nghiệm thu.

## NẶNG

1. **§5, §12 — Giới hạn bảo vệ của kho key.** Manifest hiện thiếu `secrets:own`. Quyền này cấp cho cả plugin, cả hai panel có thể gọi thẳng `secrets.get`. Quy ước chỉ trả bản che qua worker không cô lập được panel. Theo `orca-host/index.d.ts` dòng 98–102, phương thức host `secrets.protection` trả đối tượng có trường `status`. Tiện ích SecretsApi chỉ có get/set/delete. [Electron safeStorage](https://www.electronjs.org/docs/latest/api/safe-storage) dùng DPAPI trên Windows và không bảo vệ trước ứng dụng cùng tài khoản. Chưa có bằng chứng trực tiếp Orca dùng đúng backend này. **Kiểm** sau duyệt quyền, gọi host và kiểm tra `status`, thử lưu/đọc lại/xóa giá trị giả qua lần khởi động lại, đối chiếu triển khai host trước khi khẳng định DPAPI. Nếu thiếu API, lỗi hoặc unavailable thì khóa cả ghi và khởi động cổng. Soát cả hai panel, cấm đọc key trực tiếp và giới hạn handler theo panel gọi.

2. **§3, §5–6, §9 — Lỗi có thể đi vòng qua bộ che.** SSE nguyên văn có thể chứa sự kiện lỗi dù HTTP 200. Lỗi ném từ handler, nhãn tự nhập, header hạn mức và nội dung trả về từ nhà cung cấp đều có thể chứa key hoặc token. Chỉ trả mã lỗi tự định nghĩa, chỉ lưu số hạn mức hợp lệ, lọc sự kiện lỗi trước khi chuyển, xóa ô password cả khi thất bại. **Kiểm** bằng chuỗi giả không có tiền tố quen thuộc và token giả trong lỗi RPC, JSON, header và SSE chia nhiều đoạn. Dò log, storage, thông báo panel, phản hồi và luồng. Phân biệt dữ liệu nhập ban đầu với dữ liệu trả lại. Không hứa lọc mọi bí mật nếu vẫn chuyển nguyên văn.

3. **§6, §8–9 — Đích mạng chưa được khóa đầy đủ.** URL cố định chỉ kiểm soát lần gọi đầu. Theo [MDN](https://developer.mozilla.org/en-US/docs/Web/API/Response/redirected), kiểm tra sau chuyển hướng là quá muộn. Chặn chuyển hướng ngay khi fetch, dựng mới header gửi đi, không chuyển token nội bộ, cookie hay header tùy ý. **Kiểm** hai máy chủ giả, máy đầu trả 307/308, máy sau phải nhận 0 yêu cầu kể cả khi tải tin và thử key. Dò chuỗi URL trong mã không thay thế được phép thử này.

4. **§6, §10 — Chưa giới hạn người nhận prompt.** Cùng tên model có thể thuộc nhiều nhà. `auto` chuyển cả lịch sử và kết quả công cụ sang nhà khác khi lỗi. Bộ chặn thư mục Đợt 3 không bao phủ khách HTTP trực tiếp. Yêu cầu chọn rõ nhà/model, mặc định một nhà, chỉ chuyển trong nhóm đã duyệt và nêu rõ trung gian như OpenRouter. **Kiểm** hai nhà trùng model, A lỗi hoặc quá giờ thì B nhận 0 lần khi chưa bật dự phòng. Từ chối model lạ và không tự đổi sang auto.

5. **§6, §9 — Trần có trên giấy, chưa đủ để kiểm soát chi phí.** Không thấy vòng vô hạn nếu bộ đếm chung tăng trước mỗi lần gọi. Timeout sau khi gửi vẫn có thể phát sinh phí. Nhiều yêu cầu đồng thời, khách tự thử lại và hạn mức chung theo dự án có thể nhân số lần gọi. Dùng deadline chung 45 giây cho giai đoạn tìm phản hồi, hủy khi khách ngắt, giới hạn đồng thời và ngân sách tổng, bỏ cặp trùng, cập nhật thời gian nghỉ ngay trong bộ nhớ theo đúng phạm vi hạn mức. Không tự gửi lại khi chưa rõ nhà trước đã xử lý chưa. **Kiểm** chuỗi trùng dài hơn 8, lỗi 403, toàn key đang nghỉ, phản hồi treo, hai khách cùng lúc và ngắt SSE. Mỗi lượt tối đa 8 lần, không gọi tiếp sau khi đã trả header hoặc dữ liệu, không đặt lại đồng hồ theo nhà.

## VỪA

6. **§5–6 — Cổng cục bộ.** Bind IPv4 chính xác, Host khớp tuyệt đối và Bearer ngẫu nhiên bắt buộc trên mọi route đủ chặn yêu cầu trình duyệt thông thường thiếu token và Host lạ do DNS rebinding. Tiến trình biết token vẫn gọi được. Biến môi trường người dùng truyền sang tiến trình con, clipboard có thể lưu lịch sử. Ưu tiên B, cho đổi và thu hồi token, tránh môi trường toàn tài khoản. Khi Orca tắt, cổng cố định có thể thuộc tiến trình khác, khách cần xác thực dịch vụ trước khi gửi dữ liệu nhạy cảm. **Kiểm** từ chối Origin trình duyệt kể cả null nếu chỉ hỗ trợ CLI, không bật CORS, không xử lý OPTIONS như lệnh thật. Thử riêng Host sai với token đúng, Host đúng với token sai, header trùng, token cũ, thân chia đoạn vượt 4 MB và cổng bận. Không ca nào được gọi nhà cung cấp.

7. **§6–7, §12 — Khả năng chạy chưa đo.** Manifest có trusted-worker và statusBarItems, `src/dat-ten.ts:10` dùng child_process. Hướng dẫn hạn chế mạng ở giao diện. Chưa xác minh listen/fetch, tuổi thọ worker hoặc API chép clipboard của panel. `src/worker.ts` đã có activate/deactivate. **Kiểm** worker thử với máy chủ giả, đóng panel, tải lại, tắt plugin, kiểm cổng được giải phóng, hủy lịch và luồng. Thử nút chép bằng token giả. `src/hoan-thien.test.ts` chỉ bắt đầu từ src/panel.tsx, cần duyệt từng entry trong manifest và thử import node ở panel mới.

8. **§4, §8 — Nguồn tin và sự đồng ý.** Tải hằng ngày tự liên hệ YouTube và GitHub, trái mô tả không dùng mạng trong manifest và giới hạn chỉ gọi nhà cung cấp. Thiết kế chỉ mở trang đăng ký khi bấm, không tự mở. Cho bật riêng tải tin, công bố đích và cập nhật mô tả. **Kiểm** khi tắt không có tải tin, khi bật chỉ tải feed và tệp đã định, không gọi openExternal trước thao tác, hủy hộp thoại không mở lại. RSS và hai danh mục là đầu mối, chưa xác minh ưu đãi hay số bản ghi hiện thời.

9. **§8–9 — Bộ lọc dễ bỏ sót.** [Blocklist](https://raw.githubusercontent.com/mvalentsev/awesome-free-ai-coding/main/blocklist.yaml) có lý do nhiều dòng. [Watchlist](https://raw.githubusercontent.com/mvalentsev/awesome-free-ai-coding/main/watchlist.yaml) có checked_on và chu kỳ xét lại 90 ngày. Dùng hostname HTTPS đã chuẩn hóa, so đúng miền hoặc đuôi có dấu chấm, chặn ưu tiên hơn màu xanh. Xét lại cả tin cũ ngay lúc bấm. Giữ bản hợp lệ gần nhất và vô hiệu hóa mở link ngoài danh sách chính chủ khi bộ lọc thiếu, lỗi hoặc quá cũ. **Kiểm** api.kenari.id, kenari.id. và notkenari.id, URL có thông tin đăng nhập, YAML thiếu trường, mất mạng lần đầu, tin cũ vừa bị chặn. Link mô tả video chỉ là chữ.

10. **§11 — 14–19 giờ phù hợp hơn với bản thử.** Ước độc lập cho một người đã quen plugin, chưa tính chờ duyệt hay thử dịch vụ thật, gồm 2–4 giờ xác minh host, 5–8 giờ kho và bảng, 10–16 giờ cổng cùng SSE và kiểm thử lỗi, 6–9 giờ nguồn tin và lọc, 3–5 giờ hồi quy và ca cố ý sai. Tổng 26–42 giờ. **Kiểm** đo lại sau thử host và một luồng hoàn chỉnh có hủy giữa chừng, tách thời gian làm khỏi thời gian chờ.

## NHẸ

11. **§3 — MIT và ghi công.** LICENSE ở commit đã nêu đúng MIT, Copyright (c) 2026 Tashfeen Ahmed. Kế hoạch ghi nguồn và giữ nguyên giấy phép phù hợp nếu thông báo được phát hành cùng mã. Khoảng 350 dòng là ước lượng, chưa có bản chép để kiểm đếm. **Kiểm** đối chiếu từng đoạn và phụ thuộc với commit, so toàn văn LICENSE với THIRD_PARTY_NOTICES.md trong gói cài thực tế.

12. **§3, §5, §9 — Hai chi tiết chép nguyên.** `server/src/lib/crypto.ts:262–266` hiện cả bốn ký tự đầu với key dài hơn tám ký tự. Chỉ hiện đuôi như bảng đã hứa. `server/src/lib/retry-hint.ts` cần mọi lần đều 429 và đều có thời gian chờ. **Kiểm** key ngắn và dài, hai lỗi 429 trong đó một lần thiếu thời gian, hỗn hợp 500 và 429, cùng trường hợp chưa gọi lần nào. Ba ca lỗi này không được hứa Retry-After.

## Xác nhận hẹp

Vòng 1 · Chỉ xét thay đổi của THIET-KE.md từ dabd1ee đến 97a6d95. Các trạng thái đánh giá thiết kế, chưa chạy thử mã. Điểm 10 ngoài phạm vi.

| Điểm | Trạng thái | Đối chiếu và cách kiểm |
|---|---|---|
| NẶNG 1 | ĐÃ XỬ LÝ | §5 phân biệt quyền toàn plugin với quy ước worker, khóa ghi và cổng khi không xác minh được bảo vệ. Đã có ca panel khác và bước đo backend sau khởi động lại. |
| NẶNG 2 | CHƯA | §6.4 đã dựng lại lỗi, nhưng lớp che cuối không bao gồm phản hồi thành công. Các trường SSE được giữ như id, model và đối tượng usage vẫn có thể mang key do nhà cung cấp phản chiếu. Chưa nêu cách dựng JSON thành công không stream. Cần kiểm kiểu và trường con, che bí mật trong siêu dữ liệu ở cả hai chế độ. Thử key giả trong id và trường lạ lồng trong usage, tách khỏi nội dung model. |
| NẶNG 3 | ĐÃ XỬ LÝ | §6.5 gom fetch, dựng header mới, chặn 3xx và thử 307/308 trên cả ba đường gọi. |
| NẶNG 4 | ĐÃ XỬ LÝ | §6.3 định danh nhà/model, bỏ auto, chỉ chuyển trong nhóm đã bật. Có ca trùng tên và nhà ngoài nhóm. |
| NẶNG 5 | PHÁT SINH MỚI | §6.6 đã có trần, ngân sách và hạn giờ chung. Tuy nhiên [Node HTTP, IncomingMessage](https://nodejs.org/api/http.html#event-close_3) có thể phát req.close khi đã đọc xong yêu cầu bình thường. Hủy vô điều kiện có thể cắt cả lượt hợp lệ. Phân biệt req chưa hoàn tất và res đóng trước khi ghi xong. Thử POST đã gửi đủ thân, khách vẫn đợi SSE chậm phải nhận đủ, sau đó thử ngắt thật. |
| VỪA 6 | PHÁT SINH MỚI | §6.2 bắt Bearer cho mọi route nhưng yêu cầu xac-thuc không gửi token. Cần ghi ngoại lệ duy nhất cho bước này, vẫn kiểm Host và Origin. Ràng buộc xác thực với kết nối gửi dữ liệu, xác thực lại nếu nối mới. Thử đổi máy chủ giữa hai bước, máy sau phải nhận 0 token và 0 prompt. |
| VỪA 7 | ĐÃ XỬ LÝ | §6.1 và §7 đưa listen/fetch, tải lại, tắt plugin, hủy luồng vào bước đo và duyệt mọi entry panel. Bỏ clipboard. |
| VỪA 8 | ĐÃ XỬ LÝ | §8.1–8.2 quy định mặc định tắt, công bố đích, chỉ mở khi bấm và có ca hủy. Cần đọc giới hạn ở §4 theo ngoại lệ tải tin được bật rõ tại §8.1. |
| VỪA 9 | CHƯA | §8.2 đã chuẩn hóa miền và xét lại lúc bấm, nhưng cho bỏ qua tới 10% mục hỏng. Một bản mới mất trường domain của một mục trong 53 mục có thể thay bản tốt và gỡ chặn nhầm. Thử đúng tình huống này và tệp rỗng. Giữ bản tốt, chỉ cho mở trang chính chủ khi không xác minh được tính toàn vẹn danh sách. |
| NHẸ 11 | ĐÃ XỬ LÝ | §3 và §9 yêu cầu đóng gói toàn văn LICENSE, đối chiếu đúng commit và kiểm ghi công từng tệp. |
| NHẸ 12 | ĐÃ XỬ LÝ | §3, §6.6 và §9 sửa mặt nạ, kiểm key ngắn và đủ ba ca không hứa Retry-After. Khi chưa gọi vì ngưỡng 90%, giờ đặt lại chỉ là thông tin riêng, không dùng làm header Retry-After. |

**Kết luận vòng 1 — KHÔNG ĐẠT.** Đã xử lý 7/11 điểm. Cần khép điểm 2 và 9, sửa hai vấn đề mới ở điểm 5 và 6 trước khi chốt thiết kế.

## Xác nhận hẹp vòng 2

Chỉ xét phần sửa của THIET-KE.md từ 97a6d95 đến 00d202f cho bốn điểm còn lại. Đây là đánh giá thiết kế, chưa chạy thử.

| Điểm | Trạng thái | Đối chiếu và cách kiểm |
|---|---|---|
| NẶNG 2 | ĐÃ XỬ LÝ | §6.4 dựng lại JSON và SSE theo cùng danh sách trường, tự tạo id phản hồi, lọc trường con của usage và che chuỗi đầu ra. Đã có ca key trong siêu dữ liệu và nội dung bị chia giữa hai sự kiện. Khi thử, tính độ dài đuôi theo bí mật dài nhất, gồm cả token nội bộ. |
| NẶNG 5 | ĐÃ XỬ LÝ | §6.6 phân biệt req.complete và res.writableFinished, dùng chung bộ điều khiển hủy. Có ca gửi đủ thân rồi chờ SSE chậm, ngắt thật ở hai giai đoạn và đóng bình thường. |
| VỪA 6 | CHƯA | §6.2 đã bỏ mâu thuẫn về Bearer. Tuy nhiên tra tiến trình ở trạng thái Listen trước khi kết nối vẫn không xác thực được đầu bên kia của chính kết nối gửi dữ liệu. Orca có thể dừng sau lúc tra và trước lúc kết nối, kể cả khi tiến trình thay thế thuộc tài khoản khác. Ca đổi máy chủ giữa hai lần gọi bỏ sót khoảng này. Cần xác minh đầu bên kia trên chính kết nối đã mở trước khi ghi token hay prompt, từ chối nếu không xác minh được. Kiểm cả Python và OpenCode bằng cách đổi máy chủ sau bước tra nhưng trước khi kết nối trong cùng một lần gọi. Máy thay thế phải nhận 0 token và 0 prompt. |
| VỪA 9 | ĐÃ XỬ LÝ | §8.2 bỏ toàn bộ bản có một mục hỏng hoặc rỗng, giữ bản tốt và tập chặn tích lũy, khóa link ngoài nhà chính chủ khi chưa xác minh được. Đã có ca 1/53 mục hỏng, mất miền, tệp rỗng và bản quá hạn. |

**Kết luận vòng 2 — KHÔNG ĐẠT.** Đã xử lý 3/4 điểm. Điểm 6 còn thiếu ràng buộc giữa bước kiểm tra và kết nối thực tế. Chưa thấy vấn đề mới độc lập trong phần sửa đã xét.
