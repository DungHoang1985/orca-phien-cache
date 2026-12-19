"""thong_ke của kiem-don-tam.py: chỉ đọc, bỏ qua mục đang bị bộ thử khác dọn (kiểm mù Neon PR #15)."""
import importlib.util
import os
from pathlib import Path
import tempfile
import unittest
from unittest import mock

_spec = importlib.util.spec_from_file_location(
    'kiem_don_tam', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'kiem-don-tam.py'))
m = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(m)


def anh_chup(goc):
    return sorted((str(p.relative_to(goc)), p.read_bytes() if p.is_file() else None) for p in goc.rglob('*'))


class ThongKe(unittest.TestCase):
    def setUp(self):
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        self.goc = Path(t.name)
        for ten in ('td-a', 'td-b', 'dt-c'):
            (self.goc / ten / 'con').mkdir(parents=True)
            (self.goc / ten / 'f').write_bytes(b'xx')
            (self.goc / ten / 'con' / 'g').write_bytes(b'yyy')
        (self.goc / 'khac-d').mkdir()
        (self.goc / 'khac-d' / 'f').write_bytes(b'z')

    def test_binh_thuong(self):
        self.assertEqual(m.thong_ke(self.goc), {'td-': [2, 4, 10], 'dt-': [1, 2, 5]})

    def test_bo_qua_muc_dang_don_khong_sua_gi(self):
        truoc = anh_chup(self.goc)
        lstat_that = Path.lstat
        for loi in (FileNotFoundError, PermissionError, NotADirectoryError):
            for ten_hong in ('td-a', 'con', 'g'):
                with self.subTest(loi=loi.__name__, muc=ten_hong):
                    def gia(p, *a, **k):
                        # Chỉ mục mang tên ten_hong nằm trong td-a «đang bị dọn».
                        if p.name == ten_hong and 'td-a' in p.parts:
                            raise loi(p)
                        return lstat_that(p, *a, **k)
                    with mock.patch.object(Path, 'lstat', gia):
                        kq = m.thong_ke(self.goc)
                    self.assertEqual(kq['dt-'], [1, 2, 5])
                    self.assertIn(kq.get('td-', [0])[0], (1, 2))
        self.assertEqual(anh_chup(self.goc), truoc)

    def test_loi_khac_khong_bi_nuot(self):
        lstat_that = Path.lstat

        def gia(p, *a, **k):
            if p.name == 'td-a':
                raise OSError('lỗi đĩa thật')
            return lstat_that(p, *a, **k)
        with mock.patch.object(Path, 'lstat', gia):
            with self.assertRaises(OSError):
                m.thong_ke(self.goc)


if __name__ == '__main__':
    unittest.main()
