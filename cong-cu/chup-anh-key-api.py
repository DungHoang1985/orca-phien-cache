"""Chụp ảnh thật tab Key API theo kịch bản của panel.check.ts, KIỂM từng ảnh bằng kiem_anh_that.py rồi mới giữ.

Ảnh chụp vào thư mục TẠM ngoài thư mục đích; chỉ ảnh qua kiểm mới được chuyển (os.replace) vào thư mục đích. Ảnh trượt
(ví dụ chụp nhầm thanh bên Orca: kiểm mù PR #16, NẶNG) được chụp lại một lần; vẫn trượt thì bỏ, bản cũ trong thư mục
đích (nếu có) giữ nguyên, không có tệp chưa kiểm nào lọt vào thư mục đích (xác nhận hẹp PR #16, NHẸ).
Vẫn phải mở xem từng ảnh bằng mắt trước khi commit. Cần cửa sổ Orca đang thu nhỏ (orca plugin shot --scenario đòi như
vậy; lệnh không bật cửa sổ lên).

Dùng: python -I cong-cu/chup-anh-key-api.py <thư mục đích> <kịch bản>:<rộng>[:<cao>] …
  ví dụ: python -I cong-cu/chup-anh-key-api.py thiet-ke/key-api-ux/anh-that-buoc2 key:360 nang-cao:720
Thoát 1 nếu có ảnh không giữ được, 2 nếu đối số sai.
"""
from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from typing import Callable

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kiem_anh_that as k  # noqa: E402

GOC = k.GOC
MAU_MUC = re.compile(r'^([a-z0-9-]{1,40}):([1-9][0-9]{1,3})(?::([1-9][0-9]{1,4}))?$')


def doc_muc(muc: str) -> tuple[str, str, str | None]:
    """«kịch bản:rộng[:cao]» → bộ ba; sai dạng (tên có ký tự đường dẫn, số không hợp lệ) thì ValueError."""
    m = MAU_MUC.match(muc)
    if not m:
        raise ValueError(f'mục sai dạng: {muc!r} (cần <kịch bản a-z0-9->:<rộng>[:<cao>])')
    return m.group(1), m.group(2), m.group(3)


def chup_orca(sc: str, rong: str, cao: str | None, ra: str) -> str | None:
    """Chụp một ảnh vào `ra`; trả lý do lỗi hoặc None."""
    lenh = [shutil.which('orca') or 'orca', 'plugin', 'shot', 'plugin', '--panel', 'key-api', '--scenario', sc, '--width', rong, '--out', ra, '--json']
    if cao:
        lenh += ['--height', cao]
    try:
        p = subprocess.run(lenh, cwd=GOC, capture_output=True, text=True, encoding='utf-8', errors='replace', timeout=120)
    except (subprocess.TimeoutExpired, OSError) as e:
        return f'không chạy được orca: {type(e).__name__}'
    try:
        d = json.loads(p.stdout)
    except ValueError:
        return f'orca trả không phải JSON (mã {p.returncode})'
    if not d.get('ok'):
        return (d.get('error') or {}).get('message', 'lỗi không rõ')
    loi = (d.get('result') or {}).get('errors') or []
    return f'bảng báo lỗi: {loi}' if loi else None


def chup_va_kiem(dich: str, muc: str, chup: Callable[[str, str, str | None, str], str | None] = chup_orca) -> str | None:
    """Chụp vào thư mục tạm, kiểm, đạt thì chuyển vào `dich`. Trả lý do bỏ hoặc None."""
    sc, rong, cao = doc_muc(muc)
    ly_do = None
    # Thư mục tạm nằm CẠNH thư mục đích (cùng thư mục cha, cùng ổ): os.replace không chuyển được qua ổ khác (WinError 17
    # khi %TEMP% ở C: mà đích ở D:; xác nhận hẹp 2 PR #16). Tên bắt đầu bằng dấu chấm, tự xóa khi xong.
    cha = os.path.dirname(os.path.abspath(dich))
    with tempfile.TemporaryDirectory(prefix='.chup-anh-', dir=cha) as tam:
        ra_tam = os.path.join(tam, f'{sc}-{rong}.png')
        for _ in range(2):
            if os.path.exists(ra_tam):
                os.remove(ra_tam)
            ly_do = chup(sc, rong, cao, ra_tam)
            if ly_do is None:
                try:
                    loi = k.kiem_tep(ra_tam)
                except (OSError, k.AnhHong) as e:
                    loi = [f'không đọc được ảnh: {e}']
                ly_do = '; '.join(loi) if loi else None
            if ly_do is None:
                os.replace(ra_tam, os.path.join(dich, f'{sc}-{rong}.png'))
                return None
    return ly_do


def main(argv: list[str]) -> int:
    if len(argv) < 2:
        print(__doc__)
        return 2
    dich, hong = argv[0], 0
    try:
        ds = [(muc, doc_muc(muc)) for muc in argv[1:]]
    except ValueError as e:
        print(e)
        return 2
    os.makedirs(dich, exist_ok=True)
    for muc, (sc, rong, _) in ds:
        ly_do = chup_va_kiem(dich, muc)
        if ly_do:
            hong += 1
            print(f'BỎ {sc}-{rong}: {ly_do}')
        else:
            print(f'ĐẠT {sc}-{rong}')
    return 1 if hong else 0


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    sys.exit(main(sys.argv[1:]))
