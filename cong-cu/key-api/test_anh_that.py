"""Repo công khai: mọi ảnh trong thiet-ke/**/anh-that-*/ phải là ảnh bảng plugin, không phải cửa sổ Orca
(kiểm mù PR #16, NẶNG: ảnh «key-360.png» thật ra là thanh bên Orca, lộ bot, hội thoại và danh sách dự án).
Chạy: python -I cong-cu/key-api/test_anh_that.py (CI chạy mọi test_*.py trong thư mục này).
"""
from __future__ import annotations

import os
import struct
import sys
import unittest
import zlib

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import kiem_anh_that as k  # noqa: E402


def png(w: int, h: int, mau) -> bytes:
    """PNG RGB tổng hợp: `mau(x, y)` trả màu từng điểm; hàng xen kẽ lọc 0 và lọc 2 (Up) để thử bộ giải lọc."""
    tho = b''
    for y in range(h):
        hang = bytes(c for x in range(w) for c in mau(x, y))
        if y % 2 == 0:
            tho += b'\x00' + hang
        else:
            tho += b'\x02' + bytes((hang[i] - truoc[i]) & 255 for i in range(len(hang)))
        truoc = hang

    def khoi(loai: bytes, d: bytes) -> bytes:
        return struct.pack('>I', len(d)) + loai + d + struct.pack('>I', zlib.crc32(loai + d) & 0xFFFFFFFF)

    return b'\x89PNG\r\n\x1a\n' + khoi(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + khoi(b'IDAT', zlib.compress(tho)) + khoi(b'IEND', b'')


def bang(x: int, y: int):
    """Giống ảnh bảng: nền (23,23,23), vài khung sáng hơn ở giữa."""
    return (33, 33, 33) if 12 < x < 340 and 100 < y % 300 < 220 else k.NEN


def thanh_ben(x: int, y: int):
    """Giống thanh bên Orca: dải biểu tượng tối ở mép trái, nền (42,42,42), vài dòng chữ sáng."""
    if x < 40:
        return (30, 30, 30) if y % 40 else (200, 200, 200)
    return (220, 220, 220) if y % 38 < 3 and x < 250 else (42, 42, 42)


class AnhThat(unittest.TestCase):
    def test_moi_anh_trong_repo_la_anh_bang(self):
        ds = k.cac_anh()
        self.assertGreaterEqual(len(ds), 8, 'không thấy ảnh nào: đường quét hỏng?')
        hong = {os.path.relpath(d, k.GOC): k.kiem_tep(d) for d in ds}
        self.assertEqual({d: l for d, l in hong.items() if l}, {})

    def test_ca_co_y_sai_anh_thanh_ben_bi_tu_choi(self):
        w, h, hang = k.doc_png(png(360, 300, thanh_ben))
        loi = k.kiem_diem(w, h, hang)
        self.assertEqual(len(loi), 2, loi)

    def test_anh_bang_tong_hop_dat_va_giai_loc_dung(self):
        w, h, hang = k.doc_png(png(360, 300, bang))
        self.assertEqual((w, h), (360, 300))
        self.assertEqual(hang[150][100], (33, 33, 33))
        self.assertEqual(hang[151][5], k.NEN)
        self.assertEqual(k.kiem_diem(w, h, hang), [])

    def test_mep_trai_la_cua_so_khac_thi_truot(self):
        # Nền đúng nhưng mép trái là dải khác màu (chụp lệch sang cửa sổ bên cạnh).
        w, h, hang = k.doc_png(png(360, 300, lambda x, y: (60, 60, 60) if x < 30 else k.NEN))
        self.assertEqual(len(k.kiem_diem(w, h, hang)), 1)


if __name__ == '__main__':
    unittest.main()
