"""Chụp ảnh thật tab Key API theo kịch bản của panel.check.ts, KIỂM từng ảnh bằng kiem_anh_that.py rồi mới giữ.

Ảnh trượt kiểm (ví dụ chụp nhầm thanh bên Orca: kiểm mù PR #16, NẶNG) được chụp lại một lần; vẫn trượt thì XÓA và
báo, không bao giờ để lại thư mục đích. Vẫn phải mở xem từng ảnh bằng mắt trước khi commit.
Cần cửa sổ Orca đang thu nhỏ (orca plugin shot --scenario đòi như vậy; lệnh không bật cửa sổ lên).

Dùng: python -I cong-cu/chup-anh-key-api.py <thư mục đích> <kịch bản>:<rộng>[:<cao>] …
  ví dụ: python -I cong-cu/chup-anh-key-api.py thiet-ke/key-api-ux/anh-that-buoc2 key:360 km-tin:360:1800
Thoát 1 nếu có ảnh không giữ được.
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kiem_anh_that as k  # noqa: E402

GOC = k.GOC


def chup(sc: str, rong: str, cao: str | None, ra: str) -> str | None:
    """Chụp một ảnh; trả lý do lỗi hoặc None."""
    lenh = [shutil.which('orca') or 'orca', 'plugin', 'shot', 'plugin', '--panel', 'key-api', '--scenario', sc, '--width', rong, '--out', ra, '--json']
    if cao:
        lenh += ['--height', cao]
    p = subprocess.run(lenh, cwd=GOC, capture_output=True, text=True, encoding='utf-8', timeout=120)
    try:
        d = json.loads(p.stdout)
    except ValueError:
        return f'orca trả không phải JSON (mã {p.returncode})'
    if not d.get('ok'):
        return (d.get('error') or {}).get('message', 'lỗi không rõ')
    loi = (d.get('result') or {}).get('errors') or []
    return f'bảng báo lỗi: {loi}' if loi else None


def main(argv: list[str]) -> int:
    if len(argv) < 2:
        print(__doc__)
        return 2
    dich, hong = argv[0], 0
    os.makedirs(dich, exist_ok=True)
    for muc in argv[1:]:
        sc, rong, *cao = muc.split(':')
        ra = os.path.join(dich, f'{sc}-{rong}.png')
        ly_do = None
        for _ in range(2):
            ly_do = chup(sc, rong, cao[0] if cao else None, ra)
            if ly_do is None:
                loi = k.kiem_tep(ra)
                ly_do = '; '.join(loi) if loi else None
            if ly_do is None:
                break
        if ly_do:
            hong += 1
            if os.path.exists(ra):
                os.remove(ra)
            print(f'BỎ {sc}-{rong}: {ly_do}')
        else:
            print(f'ĐẠT {sc}-{rong}')
    return 1 if hong else 0


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    sys.exit(main(sys.argv[1:]))
