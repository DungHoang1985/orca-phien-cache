# Chép lõi tính toán phien-cache sang plugin Orca (chỉ đổi đường import). Chạy một lần ở GĐ1.
import sys

goc = sys.argv[1]  # thư mục plugin
p = goc + '/src/core/view.ts'
s = open(p, encoding='utf-8').read()
if "declare module 'claude-code'" in s:
    s = s[: s.index("declare module 'claude-code'")].rstrip() + "\n"
    s = ("// Chép từ phien-cache 0.6.0 (types/index.d.ts) ngày 15/12/2026, bỏ phần khai báo riêng của app Claude desktop.\n"
         "// Đây là \"View\" mà lõi tính toán làm việc; src/core/tu-phien.ts dựng nó từ dạng chung Phien.\n" + s)
    open(p, 'w', encoding='utf-8').write(s)
for ten in ['logic.ts', 'insights.ts']:
    p = goc + '/src/core/' + ten
    s = open(p, encoding='utf-8').read()
    if s.startswith('// Chép nguyên'):
        continue
    s = s.replace("from '../types'", "from './view'").replace("from './charts'", "from './dinh-dang'")
    s = "// Chép nguyên từ phien-cache 0.6.0 (hooks/" + ten + ") ngày 15/12/2026; chỉ đổi đường import.\n" + s
    open(p, 'w', encoding='utf-8').write(s)
print('xong')
