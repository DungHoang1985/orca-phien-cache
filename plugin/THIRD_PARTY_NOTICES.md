# Thông báo bên thứ ba

Plugin «Phiên & cache» chép/chỉnh một số đoạn mã từ FreeLLMAPI, commit
`294c23fd0a30803e038145fe984df40e7b28365f` (https://github.com/tashfeenahmed/freellmapi), giấy phép MIT.
Các tệp có đoạn chép mở đầu bằng dòng `Chép/chỉnh từ FreeLLMAPI (MIT, © 2026 Tashfeen Ahmed), <đường dẫn>@294c23f`:

- `src/key-api/loi.ts`: parseRetryAfterMs, parseStatedRetryMs, RetryHintTracker, nhận diện lỗi, pacificMidnight.
- `src/key-api/che.ts`: bảng PATTERNS che key (maskKey viết lại, không chép).
- `src/key-api/cong.ts`: nhận biết địa chỉ loopback.
- `src/key-api/nha-cung-cap.ts`: 6 link lấy key của nhà chính chủ.

Toàn văn giấy phép (LICENSE tại commit trên):

```
MIT License

Copyright (c) 2026 Tashfeen Ahmed

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
