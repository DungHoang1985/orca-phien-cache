"""Công cụ đã ngừng phải dừng ngay ở đầu tệp. Chỉ ĐỌC mã bằng ast, không bao giờ chạy: chạy nhầm là gửi tin thật."""
import ast
import os
import unittest

THU_MUC = os.path.dirname(os.path.abspath(__file__))
DA_NGUNG = ('gd5a.py', 'thu-dung-giua.py', 'thu-tra-loi.py', 'thu-han-cache.py')


def dung_ngay(ma: str) -> bool:
    """Câu lệnh đầu tiên (sau docstring nếu có) là `raise SystemExit('lý do')`."""
    than = ast.parse(ma).body
    if than and isinstance(than[0], ast.Expr) and isinstance(than[0].value, ast.Constant):
        than = than[1:]
    if not than or not isinstance(than[0], ast.Raise):
        return False
    e = than[0].exc
    return (isinstance(e, ast.Call) and isinstance(e.func, ast.Name) and e.func.id == 'SystemExit' and len(e.args) == 1
            and isinstance(e.args[0], ast.Constant) and str(e.args[0].value).startswith('Đã ngừng'))


class CongCuNgung(unittest.TestCase):
    def test_dung_ngay_o_dau_tep(self):
        for ten in DA_NGUNG:
            with open(os.path.join(THU_MUC, ten), encoding='utf-8') as f:
                self.assertTrue(dung_ngay(f.read()), ten)

    def test_ca_co_y_sai_thi_truot(self):
        self.assertFalse(dung_ngay("# Đã ngừng\nimport os\nraise SystemExit('Đã ngừng')\n"))
        self.assertFalse(dung_ngay("import os\n"))
        self.assertFalse(dung_ngay("raise SystemExit(0)\n"))


if __name__ == '__main__':
    unittest.main()
