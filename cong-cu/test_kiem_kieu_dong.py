"""Ca đúng và ca cố ý sai của kiem_kieu_dong.py. Chạy: python -I cong-cu/chay_unittest_chat.py cong-cu "test_kiem_kieu_dong.py\""""
import os
import subprocess
import sys
import tempfile
import unittest

KIEM = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'kiem_kieu_dong.py')


def git(d, *a):
    subprocess.run(['git', '-c', 'user.name=t', '-c', 'user.email=t@t', *a], cwd=d, check=True, capture_output=True)


class KieuDong(unittest.TestCase):
    def chay(self, ghi, autocrlf='false'):
        with tempfile.TemporaryDirectory() as d:
            git(d, 'init', '-q')
            git(d, 'config', 'core.autocrlf', 'false')
            for ten, b in (('crlf.ts', b'a\r\nb\r\n'), ('lf.ts', b'a\nb\n')):
                with open(os.path.join(d, ten), 'wb') as f:
                    f.write(b)
            git(d, 'add', '.')
            git(d, 'commit', '-qm', 'goc')
            git(d, 'config', 'core.autocrlf', autocrlf)
            for ten, b in ghi.items():
                with open(os.path.join(d, ten), 'wb') as f:
                    f.write(b)
            r = subprocess.run([sys.executable, '-I', KIEM, 'HEAD'], cwd=d, capture_output=True, text=True, encoding='utf-8')
            return r.returncode, r.stdout

    def test_sua_giu_kieu_thi_dat(self):
        ma, ra = self.chay({'crlf.ts': b'a\r\nc\r\n', 'lf.ts': b'a\nc\n'})
        self.assertEqual(ma, 0, ra)

    def test_crlf_lat_sang_lf_thi_truot(self):  # ca cố ý sai: đúng lỗi gặp 19/12/2026
        ma, ra = self.chay({'crlf.ts': b'a\nc\n'})
        self.assertEqual(ma, 1)
        self.assertIn('crlf.ts: crlf -> lf', ra)

    def test_tep_autocrlf_lay_ra_crlf_khong_phai_lat(self):  # tệp gốc kho: git tự đổi khi lưu
        ma, ra = self.chay({'lf.ts': b'a\r\nc\r\n'}, autocrlf='true')
        self.assertEqual(ma, 0, ra)

    def test_lf_thanh_tron_thi_truot(self):
        ma, ra = self.chay({'lf.ts': b'a\r\nc\n'})
        self.assertEqual(ma, 1)
        self.assertIn('lf.ts: lf -> tron', ra)


if __name__ == '__main__':
    unittest.main()
