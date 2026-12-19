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
import importlib.util  # noqa: E402
import tempfile  # noqa: E402

_spec = importlib.util.spec_from_file_location('chup_anh', os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'chup-anh-key-api.py'))
chup_anh = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(chup_anh)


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
        self.assertTrue(any('nền bảng' in x for x in loi) and any('mép trái' in x for x in loi), loi)

    def test_anh_bang_tong_hop_dat_va_giai_loc_dung(self):
        w, h, hang = k.doc_png(png(360, 300, bang))
        self.assertEqual((w, h), (360, 300))
        self.assertEqual(hang[150][100], (33, 33, 33))
        self.assertEqual(hang[151][5], k.NEN)
        self.assertEqual(k.kiem_diem(w, h, hang), [])

    # Xác nhận hẹp PR #16 (VỪA): ba kiểu lộ mà luật cũ (cả ảnh + một cột mép trái) để lọt; mỗi ca phải trượt.
    def test_ca_co_y_sai_lo_nua_phai(self):
        # Ảnh 720: nửa trái là bảng, nửa phải là khung hội thoại/dự án nền (42,42,42) có chữ sáng.
        w, h, hang = k.doc_png(png(720, 400, lambda x, y: bang(x, y) if x < 360 else thanh_ben(x - 360 + 40, y)))
        loi = k.kiem_diem(w, h, hang)
        self.assertTrue(any('nửa phải' in x for x in loi) and any('mép phải' in x for x in loi), loi)

    def test_ca_co_y_sai_lo_dai_duoi(self):
        # Thanh trạng thái / terminal 40 px dưới đáy, trải ngang cả ảnh.
        w, h, hang = k.doc_png(png(360, 400, lambda x, y: (36, 36, 40) if y >= 360 else bang(x, y)))
        loi = k.kiem_diem(w, h, hang)
        self.assertTrue(any('hàng 352' in x or 'hàng 368' in x for x in loi), loi)

    def test_ca_co_y_sai_lo_dai_tren(self):
        # Thanh tiêu đề cửa sổ 30 px ở trên.
        w, h, hang = k.doc_png(png(360, 400, lambda x, y: (50, 50, 54) if y < 30 else bang(x, y)))
        loi = k.kiem_diem(w, h, hang)
        self.assertTrue(any('hàng 0–15' in x for x in loi), loi)

    def test_anh_qua_nho_bi_tu_choi(self):
        self.assertEqual(len(k.kiem_diem(*k.doc_png(png(20, 20, bang)))), 1)

    def test_mep_trai_la_cua_so_khac_thi_truot(self):
        # Nền đúng nhưng mép trái là dải khác màu (chụp lệch sang cửa sổ bên cạnh).
        w, h, hang = k.doc_png(png(360, 300, lambda x, y: (60, 60, 60) if x < 30 else k.NEN))
        loi = k.kiem_diem(w, h, hang)
        self.assertTrue(loi and all('mép trái' in x for x in loi), loi)


class ChupAnh(unittest.TestCase):
    """Xác nhận hẹp PR #16 (NHẸ): ảnh chưa kiểm không bao giờ nằm trong thư mục đích; bản sạch cũ không bị xóa."""

    def setUp(self):
        self.tam = tempfile.TemporaryDirectory()
        # Đích lồng một cấp: cha của đích KHÁC %TEMP%, nên tạm ở %TEMP% thì phép thử cạnh-đích trượt.
        self.dich = os.path.join(self.tam.name, 'dich')
        os.mkdir(self.dich)
        self.cu = os.path.join(self.dich, 'key-360.png')
        with open(self.cu, 'wb') as f:
            f.write(png(360, 300, bang))

    def tearDown(self):
        self.tam.cleanup()

    @staticmethod
    def doc(duong):
        with open(duong, 'rb') as f:
            return f.read()

    def ghi(self, mau):
        def chup(sc, rong, cao, ra):
            with open(ra, 'wb') as f:
                f.write(png(360, 300, mau))
        return chup

    def test_anh_lo_bi_bo_ban_cu_giu_nguyen(self):
        truoc = self.doc(self.cu)
        ly_do = chup_anh.chup_va_kiem(self.dich, 'key:360', self.ghi(thanh_ben))
        self.assertIn('mép trái', ly_do or '')
        self.assertEqual(self.doc(self.cu), truoc, 'bản sạch cũ bị ghi đè hay xóa')
        self.assertEqual(sorted(os.listdir(self.dich)), ['key-360.png'], 'sót tệp chưa kiểm trong thư mục đích')

    def test_chup_loi_hay_anh_hong_khong_de_sot(self):
        def loi(sc, rong, cao, ra):
            with open(ra, 'wb') as f:
                f.write(b'khong-phai-png')
        self.assertIn('không đọc được ảnh', chup_anh.chup_va_kiem(self.dich, 'km:360', loi) or '')
        self.assertEqual(chup_anh.chup_va_kiem(self.dich, 'km:360', lambda *a: 'orca lỗi'), 'orca lỗi')
        self.assertEqual(sorted(os.listdir(self.dich)), ['key-360.png'])

    def test_png_cut_bi_tu_choi_gon(self):
        # Xác nhận hẹp 2 PR #16 (NHẸ): IDAT cụt từng ném IndexError lọt khỏi chup_va_kiem. Mọi chỗ cắt đều phải ra AnhHong.
        du = png(60, 50, bang)
        for cat in range(9, len(du) - 1, 7):
            with self.assertRaises(k.AnhHong, msg=f'cắt ở byte {cat}'):
                k.doc_png(du[:cat])
        def cut(sc, rong, cao, ra):
            with open(ra, 'wb') as f:
                f.write(du[: len(du) // 2])
        self.assertIn('không đọc được ảnh', chup_anh.chup_va_kiem(self.dich, 'km:360', cut) or '')
        self.assertEqual(sorted(os.listdir(self.dich)), ['key-360.png'])

    def test_thu_muc_tam_canh_dich(self):
        # Xác nhận hẹp 2 PR #16 (VỪA): tạm ở %TEMP% (ổ C:) mà đích ở ổ D: thì os.replace hỏng (WinError 17).
        # Thư mục tạm phải nằm cùng thư mục cha với đích; xong thì không để lại gì.
        cho = []

        def ghi(sc, rong, cao, ra):
            cho.append(ra)
            with open(ra, 'wb') as f:
                f.write(png(360, 300, bang))
        cha = os.path.dirname(os.path.abspath(self.dich))
        truoc = set(os.listdir(cha))
        self.assertIsNone(chup_anh.chup_va_kiem(self.dich, 'km:360', ghi))
        self.assertEqual(os.path.dirname(os.path.dirname(os.path.abspath(cho[0]))), cha, f'thư mục tạm không cạnh đích: {cho[0]}')
        self.assertEqual(set(os.listdir(cha)), truoc, 'sót thư mục tạm')

    def test_dich_trong_repo(self):
        # Đích nằm trong repo như khi dùng thật. Trên CI (repo ở D:, %TEMP% ở C:) đây là phép thử khác ổ thật.
        dich = tempfile.mkdtemp(prefix='.thu-chup-', dir=k.GOC)
        try:
            self.assertIsNone(chup_anh.chup_va_kiem(dich, 'km:360', self.ghi(bang)))
            self.assertEqual(os.listdir(dich), ['km-360.png'])
        finally:
            for f in os.listdir(dich):
                os.remove(os.path.join(dich, f))
            os.rmdir(dich)

    def test_anh_dat_moi_vao_thu_muc_dich(self):
        self.assertIsNone(chup_anh.chup_va_kiem(self.dich, 'km:360', self.ghi(bang)))
        self.assertEqual(sorted(os.listdir(self.dich)), ['key-360.png', 'km-360.png'])

    def test_muc_sai_dang_bi_tu_choi(self):
        for m in ('../x:360', 'key:0', 'key:abc', 'Key:360', 'key:360:-1', 'key'):
            with self.assertRaises(ValueError, msg=m):
                chup_anh.doc_muc(m)
        self.assertEqual(chup_anh.doc_muc('nang-cao:720:1800'), ('nang-cao', '720', '1800'))


if __name__ == '__main__':
    unittest.main()
