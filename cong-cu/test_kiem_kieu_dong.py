"""Ca đúng và ca cố ý sai của kiem_kieu_dong.py. Chạy: python -I cong-cu/chay_unittest_chat.py cong-cu "test_kiem_kieu_dong.py\""""
import os
import subprocess
import sys
import tempfile
import unittest

# KIEM_KIEU_DONG: cho bộ ca cố ý sai (thu-ca-sai-kiem-kieu-dong.py) trỏ vào bản đã đột biến.
KIEM = os.environ.get('KIEM_KIEU_DONG') or os.path.join(os.path.dirname(os.path.abspath(__file__)), 'kiem_kieu_dong.py')


def git(d, *a):
    subprocess.run(['git', '-c', 'user.name=t', '-c', 'user.email=t@t', *a], cwd=d, check=True, capture_output=True)


class KieuDong(unittest.TestCase):
    # Thư mục con KHÔNG đặt tên «con»: CON là tên thiết bị dành riêng của Windows.
    def chay(self, ghi, autocrlf='false', doi_ten=None, cwd_con=False, them=None):
        with tempfile.TemporaryDirectory() as d:
            git(d, 'init', '-q')
            git(d, 'config', 'core.autocrlf', 'false')
            os.mkdir(os.path.join(d, 'thu'))
            for ten, b in (('crlf.ts', b'a\r\nb\r\n'), ('lf.ts', b'a\nb\n'), ('thu/dai.ts', b'mot\r\nhai\r\nba\r\nbon\r\nnam\r\n'), *(them or {}).items()):
                with open(os.path.join(d, ten), 'wb') as f:
                    f.write(b)
            git(d, 'add', '.')
            git(d, 'commit', '-qm', 'goc')
            git(d, 'config', 'core.autocrlf', autocrlf)
            if doi_ten:
                git(d, 'mv', *doi_ten)
            for ten, b in ghi.items():
                with open(os.path.join(d, ten), 'wb') as f:
                    f.write(b)
            r = subprocess.run([sys.executable, '-I', KIEM, 'HEAD'], cwd=os.path.join(d, 'thu') if cwd_con else d, capture_output=True, text=True, encoding='utf-8')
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

    def test_crlf_da_luu_autocrlf_true_giu_crlf_thi_dat(self):  # báo sai cũ (phản biện 19/12/2026)
        ma, ra = self.chay({'crlf.ts': b'a\r\nc\r\n'}, autocrlf='true')
        self.assertEqual(ma, 0, ra)

    def test_doi_ten_kem_lat_thi_truot(self):
        ma, ra = self.chay({'thu/moi.ts': b'mot\nhai\nba\nbon\nsau\n'}, doi_ten=('thu/dai.ts', 'thu/moi.ts'))
        self.assertEqual(ma, 1, ra)
        self.assertIn('thu/moi.ts: crlf -> lf', ra)

    def test_chay_tu_thu_muc_con(self):
        ma, ra = self.chay({'crlf.ts': b'a\nc\n'}, cwd_con=True)
        self.assertEqual(ma, 1, ra)
        self.assertIn('crlf.ts: crlf -> lf', ra)

    def test_tep_nhi_phan_khong_bao_lat(self):  # kiểm mù Neon 20/12/2026: .png báo «lf -> tron» giả
        goc = b'\x89PNG\r\x00\x00\x00\x0aIHDR\x00\x01'
        ma, ra = self.chay({'anh.png': b'\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x02'}, them={'anh.png': goc})
        self.assertEqual(ma, 0, ra)

    def test_ten_tep_co_ky_tu_glob_van_kiem(self):  # tên có [ ] là chữ, không phải mẫu
        ma, ra = self.chay({'thu/[a].ts': b'a\nc\n'}, them={'thu/[a].ts': b'a\r\nb\r\n'})
        self.assertEqual(ma, 1, ra)
        self.assertIn('thu/[a].ts: crlf -> lf', ra)

    def test_lf_thanh_tron_thi_truot(self):
        ma, ra = self.chay({'lf.ts': b'a\r\nc\n'})
        self.assertEqual(ma, 1)
        self.assertIn('lf.ts: lf -> tron', ra)


if __name__ == '__main__':
    unittest.main()
