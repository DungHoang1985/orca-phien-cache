"""Danh sách nợ của thu-ca-sai-key-api.py phải ĐÓNG BĂNG: chỉ được bớt, không được thêm hay tráo mục (PR #8 lượt 3).
Chạy: python -I cong-cu/test_ca_sai_no.py"""
import importlib.util
import json
import os
import subprocess
import tempfile
import unittest

DAY = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location('ca_sai', os.path.join(DAY, 'thu-ca-sai-key-api.py'))
m = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(m)


class KhoTam:
    """Kho git tạm: `main` (cũng là origin/main) rồi một nhánh tách ra."""

    def __init__(self, no_o_main, dang_ky):
        self.tam = tempfile.TemporaryDirectory()
        dang_ky(self.tam.cleanup)
        self.goc = self.tam.name
        os.mkdir(os.path.join(self.goc, 'cong-cu'))
        self.git('init', '-q', '-b', 'main')
        self.ghi('README', 'x')
        if no_o_main is not None:
            self.ghi_no(no_o_main)
        self.commit()
        self.git('update-ref', 'refs/remotes/origin/main', 'HEAD')
        self.git('switch', '-q', '-c', 'nhanh')

    def git(self, *a):
        subprocess.run(['git', '-C', self.goc, '-c', 'user.name=t', '-c', 'user.email=t@vidu.invalid', '-c', 'commit.gpgsign=false', *a],
                       check=True, capture_output=True)

    def ghi(self, tep, chu):
        with open(os.path.join(self.goc, tep), 'w', encoding='utf-8') as f:
            f.write(chu)

    def ghi_no(self, ds):
        self.ghi(os.path.join('cong-cu', 'ca-sai-no.json'), json.dumps(ds, ensure_ascii=False))

    def commit(self):
        self.git('add', '.')
        self.git('commit', '-q', '--allow-empty', '-m', 'c')

    def loi(self, no):
        no_goc, nguon = m.doc_no_goc(self.goc)
        return m.kiem_no_dong_bang(no, no_goc, nguon)


class DongBang(unittest.TestCase):
    def test_setup_kho_loi_van_don(self):
        from unittest.mock import patch
        dang_ky = []
        with patch.object(KhoTam, 'git', side_effect=RuntimeError('setup')):
            with self.assertRaisesRegex(RuntimeError, 'setup'):
                KhoTam([], dang_ky.append)
        self.assertEqual(len(dang_ky), 1)
        tam = dang_ky[0].__self__
        self.assertTrue(os.path.isdir(tam.name))
        self.addCleanup(dang_ky[0])
        dang_ky[0]()
        self.assertFalse(os.path.exists(tam.name))

    def kho(self, no_o_main):
        k = KhoTam(no_o_main, self.addCleanup)
        return k

    def test_base_co_tep_bot_thi_dat_them_hay_trao_thi_truot_va_neu_ten(self):
        k = self.kho(['ca a', 'ca b'])
        self.assertEqual(k.loi(['ca a']), [])
        for no in (['ca a', 'ca b', 'ca c'], ['ca a', 'ca c']):
            loi = k.loi(no)
            self.assertEqual(len(loi), 1, loi)
            self.assertTrue(loi[0].endswith(': ca c'), loi)

    def test_base_co_tep_commit_them_tren_nhanh_van_truot(self):
        k = self.kho(['ca a'])
        k.ghi_no(['ca a', 'ca c'])
        k.commit()
        self.assertEqual(len(k.loi(['ca a', 'ca c'])), 1)

    def test_base_chua_co_tep_so_voi_ban_them_dau_tien_tren_nhanh(self):
        k = self.kho(None)
        k.ghi_no(['ca a', 'ca b'])
        k.commit()
        k.ghi_no(['ca a', 'ca c'])
        k.commit()
        self.assertTrue(k.loi(['ca a', 'ca c'])[0].endswith(': ca c'))
        self.assertEqual(k.loi(['ca b']), [])

    def test_base_chua_co_tep_va_chua_commit_thi_con_tran_150(self):
        k = self.kho(None)
        self.assertEqual(m.doc_no_goc(k.goc), (None, ''))
        self.assertEqual(m.NO_TOI_DA, 150)
        self.assertTrue(any('TĂNG' in x for x in m.kiem_do_phu([], {}, [f'x{i}' for i in range(151)])))

    def test_khong_co_origin_main_thi_bao_loi_khong_cho_qua(self):
        k = self.kho(['ca a'])
        k.git('update-ref', '-d', 'refs/remotes/origin/main')
        with self.assertRaises(RuntimeError):
            m.doc_no_goc(k.goc)

    def test_them_tay_mot_muc_vao_tep_no_that_thi_phep_kiem_nhanh_truot(self):
        that = m.doc_no()
        with tempfile.TemporaryDirectory() as T:
            tep = os.path.join(T, 'ca-sai-no.json')
            with open(tep, 'w', encoding='utf-8') as f:
                json.dump(that[1:] + ['ca thêm tay'], f, ensure_ascii=False)  # tráo một mục: số lượng không tăng
            cu, m.TEP_NO = m.TEP_NO, tep
            try:
                loi = m.tu_kiem()
            finally:
                m.TEP_NO = cu
        self.assertTrue(any('mục MỚI' in x and x.endswith(': ca thêm tay') for x in loi), loi)


if __name__ == '__main__':
    unittest.main()
