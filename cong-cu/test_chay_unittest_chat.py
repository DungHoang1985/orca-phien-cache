"""Ca cố ý sai của chính trình chạy chặt. Chạy: python -I cong-cu/test_chay_unittest_chat.py"""
import os
import subprocess
import sys
import tempfile
import unittest

TRINH = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'chay_unittest_chat.py')
MAU = 'import gc, socket, unittest\nclass T(unittest.TestCase):\n    def test_a(self):\n'


def chay(than):
    return tien_trinh(than).returncode


def tien_trinh(than):
    with tempfile.TemporaryDirectory() as d:
        if than is not None:
            with open(os.path.join(d, 'test_mau.py'), 'w', encoding='utf-8') as f:
                f.write(MAU + than)
        return subprocess.run([sys.executable, '-I', TRINH, d, 'test_*.py'], capture_output=True)


class TrinhChayChat(unittest.TestCase):
    def test_tep_khong_dong_thi_truot(self):
        self.assertEqual(chay('        f = open(__file__); del f; gc.collect()\n'), 1)

    def test_thong_bao_tieng_viet_la_utf8(self):
        ra = tien_trinh('        f = open(__file__); del f; gc.collect()\n').stderr
        self.assertIn('TÀI NGUYÊN KHÔNG ĐÓNG'.encode('utf-8'), ra)

    def test_socket_khong_dong_thi_truot(self):
        self.assertEqual(chay('        s = socket.socket(); del s; gc.collect()\n'), 1)

    def test_dong_bang_with_thi_dat(self):
        self.assertEqual(chay('        with open(__file__): pass\n'), 0)

    def test_phep_thu_sai_thi_truot(self):
        self.assertEqual(chay('        self.fail()\n'), 1)

    def test_khong_co_phep_thu_nao_thi_truot(self):
        self.assertEqual(chay(None), 1)


if __name__ == '__main__':
    unittest.main()
