"""Chạy unittest mà ResourceWarning (tệp, socket, tiến trình không đóng) làm lệnh TRƯỢT.

`python -W error::ResourceWarning -m unittest` không đủ: CPython phát cảnh báo này trong bộ hủy, ngoại lệ chỉ
được in "Exception ignored" rồi vẫn thoát 0 (kiểm mù PR #13). Ở đây gom mọi ngoại lệ không bắt được.
Chạy: python -I cong-cu/chay_unittest_chat.py <thư mục> <mẫu tên tệp>
"""
import gc
import sys
import unittest
import warnings


def main() -> int:
    # -I bỏ qua PYTHONUTF8 nên trên Windows phải đặt tại đây, không thì tiếng Việt vỡ trong log CI.
    for luong in (sys.stdout, sys.stderr):
        luong.reconfigure(encoding='utf-8', errors='replace')
    thu_muc, mau = sys.argv[1], sys.argv[2]
    roi = []
    sys.unraisablehook = lambda u: (roi.append(f'{u.exc_type.__name__}: {u.exc_value}'), sys.__unraisablehook__(u))
    warnings.simplefilter('error', ResourceWarning)
    bo = unittest.defaultTestLoader.discover(thu_muc, pattern=mau)
    kq = unittest.TextTestRunner(verbosity=2).run(bo)
    del bo
    gc.collect()
    if kq.testsRun == 0:
        print(f'KHÔNG chạy phép thử nào: {thu_muc} / {mau}', file=sys.stderr)
        return 1
    for x in roi:
        print(f'TÀI NGUYÊN KHÔNG ĐÓNG / ngoại lệ bị nuốt: {x}', file=sys.stderr)
    return 0 if kq.wasSuccessful() and not roi else 1


if __name__ == '__main__':
    sys.exit(main())
