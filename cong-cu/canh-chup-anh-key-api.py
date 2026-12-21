"""Canh cửa sổ Orca (CHỈ ĐỌC trạng thái thu nhỏ, không bao giờ thu nhỏ / bật / giành tiêu điểm), thấy cửa sổ đang thu nhỏ thì
chụp các ảnh còn thiếu bằng chup-anh-key-api.py (mỗi ảnh vẫn qua kiem_anh_that.py). Cửa sổ hiện lại giữa chừng thì chờ tiếp.
`orca plugin shot --scenario` vẽ bên trong cửa sổ Orca nên chỉ chạy khi cửa sổ đang thu nhỏ (anh Dũng thu nhỏ giúp).

Dùng: python -I cong-cu/canh-chup-anh-key-api.py <thư mục đích> [--phut 30] [kịch bản:rộng …]
  không nêu kịch bản: bộ 15 ảnh duyệt của tab Key API (MUC_MAC_DINH).
Thoát 0 khi đủ ảnh, 1 khi hết giờ mà còn thiếu, 2 khi không phải Windows.
"""
from __future__ import annotations

import os
import subprocess
import sys
import time

MUC_MAC_DINH = ['key:360', 'key:720', 'key-xanh:360', 'key-rong:360', 'key-rong:720', 'key-loi-kho:360', 'them-2:360', 'them-2:720',
                'them-2-mistral:360', 'them-3:360', 'them-3:720', 'them-3-cf:360', 'opencode:360', 'nang-cao:360', 'km:360']
DAY = os.path.dirname(os.path.abspath(__file__))
GOC = os.path.dirname(DAY)


def cua_so_orca_thu_nho() -> bool:
    """True khi mọi cửa sổ hiện của Orca (tiêu đề kết thúc bằng «Orca») đang thu nhỏ. Chỉ đọc."""
    import ctypes
    import ctypes.wintypes as wt
    u = ctypes.windll.user32
    ds: list[int] = []

    @ctypes.WINFUNCTYPE(ctypes.c_bool, wt.HWND, wt.LPARAM)
    def duyet(h, _):
        n = u.GetWindowTextLengthW(h)
        b = ctypes.create_unicode_buffer(n + 1)
        u.GetWindowTextW(h, b, n + 1)
        if b.value.endswith('Orca') and u.IsWindowVisible(h):
            ds.append(h)
        return True

    u.EnumWindows(duyet, 0)
    return bool(ds) and all(u.IsIconic(h) for h in ds)


def main(argv: list[str]) -> int:
    for luong in (sys.stdout, sys.stderr):
        try:
            luong.reconfigure(encoding='utf-8')  # in tiếng Việt trên console/ống cp1252
        except (AttributeError, ValueError):
            pass
    if sys.platform != 'win32':
        print('chỉ chạy trên Windows')
        return 2
    if not argv:
        print(__doc__)
        return 2
    dich, phut, muc = argv[0], 30.0, []
    i = 1
    while i < len(argv):
        if argv[i] == '--phut' and i + 1 < len(argv):
            phut = float(argv[i + 1])
            i += 2
        else:
            muc.append(argv[i])
            i += 1
    muc = muc or MUC_MAC_DINH
    bat_dau = time.time()
    xong: set[str] = set()
    while time.time() - bat_dau < phut * 60 and len(xong) < len(muc):
        if not cua_so_orca_thu_nho():
            time.sleep(20)
            continue
        for m in [x for x in muc if x not in xong]:
            if not cua_so_orca_thu_nho():
                print('cửa sổ Orca hiện lại: chờ', flush=True)
                break
            p = subprocess.run([sys.executable, '-I', os.path.join(DAY, 'chup-anh-key-api.py'), dich, m], cwd=GOC, capture_output=True, text=True,
                               encoding='utf-8', errors='replace', timeout=200)
            if p.returncode == 0:
                xong.add(m)
                print('GIỮ', m, flush=True)
            else:
                print('BỎ', m, (p.stdout + p.stderr).strip()[-200:], flush=True)
    thieu = [m for m in muc if m not in xong]
    print(f'KẾT: {len(xong)}/{len(muc)} ảnh; thiếu: {thieu}; {int(time.time() - bat_dau)} giây', flush=True)
    return 0 if not thieu else 1


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
