#!/usr/bin/env bash
# Chạy các ca cố ý sai của GĐ1, mỗi ca trên một BẢN SAO TẠM của plugin (không sửa thư mục dùng
# chung, bài học GĐ0). Mỗi ca phải làm `orca plugin test` trượt; ca nào vẫn đạt là phép kiểm hở.
# Dùng: bash cong-cu/thu-ca-sai.sh plugin
set -u
GOC="$1"
hong=0
ca() { # ca <tên> <tệp> <python-replace: cũ> <mới>
  local ten="$1" tep="$2" cu="$3" moi="$4"
  local T
  T=$(mktemp -d)
  cp -r "$GOC/." "$T/"
  python -I - "$T/$tep" "$cu" "$moi" <<'PY'
import sys
p, cu, moi = sys.argv[1], sys.argv[2], sys.argv[3]
s = open(p, encoding='utf-8').read()
assert cu in s, 'không thấy đoạn cần đổi: ' + cu[:60]
open(p, 'w', encoding='utf-8').write(s.replace(cu, moi, 1))
PY
  if orca plugin test "$T" --json >/dev/null 2>&1; then
    echo "HỞ  : $ten (phép kiểm vẫn đạt)"; hong=1
  else
    echo "TRƯỢT đúng: $ten"
  fi
  case "$T" in /tmp/*|*/Temp/*|*/tmp.*) rm -r -- "$T" ;; esac
}
ca "Claude không khử trùng requestId" src/adapters/claude.ts "theoReq.set(o.requestId, b)" "theoReq.set(o.requestId + Math.random(), b)"
ca "Claude tính cả agent con" src/adapters/claude.ts "o.isSidechain === true" "false"
ca "Nhận dòng ghi dở" src/model.ts "const end = text.lastIndexOf('\n')" "const end = text.length"
ca "Antigravity không có số mà coi là 0" src/adapters/antigravity.ts "khongCoSo: soDong > 0 && buoc.length === 0" "khongCoSo: false"
ca "Codex dùng số cộng dồn" src/adapters/codex.ts "const last = p.info?.last_token_usage" "const last = p.info?.total_token_usage"
ca "Codex không trừ phần đọc cache" src/adapters/codex.ts "const moi = vao - doc" "const moi = vao"
ca "Mẫu còn sót nội dung" mau/codex.jsonl '{"type":"session_meta"' '{"content":"bí mật","type":"session_meta"'
ca "Không phát hiện tệp bị cắt ngắn" src/doc-tang.ts "const docLai = !truoc || size < truoc.offset" "const docLai = !truoc"
exit $hong
