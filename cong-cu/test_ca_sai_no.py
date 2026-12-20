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


class MauTrung(unittest.TestCase):
    """Mẫu «đoạn cần đổi không duy nhất» của phép kiểm nhanh (xác nhận hẹp Codex lần 5, VỪA): phải bắt đúng nguyên nhân;
    đối chứng — bỏ kiểm trùng hay báo nguyên nhân khác thì chính phép tự kiểm phải thất bại."""

    def test_bat_dung_nguyen_nhan(self):
        self.assertEqual(m.kiem_mau_trung(), [])

    def test_doi_chung_bo_kiem_trung_thi_tu_kiem_that_bai(self):
        bo_trung = lambda ca, s: None  # noqa: E731 — như loi_doan khi xóa nhánh kiểm trùng
        sai_ly_do = lambda ca, s: 'không thấy đoạn cần đổi'  # noqa: E731 — bị bắt vì lý do khác
        bao_tat_ca = lambda ca, s: 'đoạn cần đổi xuất hiện 2 lần trong tệp'  # noqa: E731 — báo cả đoạn duy nhất
        for xet in (bo_trung, sai_ly_do, bao_tat_ca):
            self.assertNotEqual(m.kiem_mau_trung(xet), [])


class GopPy(unittest.TestCase):
    """Gộp kết quả hai tệp thử Python của một ca (xác nhận hẹp Helium tại e4376f9, NHẸ): tệp chết lạ (không tổng kết) không được
    bị tệp kia trượt đúng tên che mất. Đối chứng: cách gộp cũ (nối thẳng đầu ra) ra «bắt đúng» — phép kiểm phải phân biệt được."""

    TRUOT_A = 'FAIL: test_a (__main__.X.test_a)\nFAILED (failures=1)\n'
    CHET = 'Traceback (most recent call last):\nRuntimeError: lỗi lạ\n'

    def test_tep_chet_la_thi_loi_cong_cu(self):
        ma, ra = m.gop_py([('test_goi_cong.py', 1, self.CHET), ('test_vong1.py', 1, self.TRUOT_A)])
        self.assertEqual(m.phan_loai('py', ma, ra, ['test_a']), m.LOI_CONG_CU)
        self.assertIn('===== test_vong1.py', ra)

    def test_in_ok_roi_chet_la_van_la_tep_chet(self):
        # Xác nhận hẹp Helium tại 18b706b: tệp in `OK` rồi chết lạ (mã thoát lỗi) không được coi là có tổng kết hợp lệ.
        ma, ra = m.gop_py([('test_goi_cong.py', 1, 'Ran 3 tests\nOK\n' + self.CHET), ('test_vong1.py', 1, self.TRUOT_A)])
        self.assertIn(m.DAU_TEP_CHET, ra)
        self.assertEqual(m.phan_loai('py', ma, ra, ['test_a']), m.LOI_CONG_CU)

    def test_doi_chung_cach_gop_cu_che_mat_tep_chet(self):
        # Cách cũ: nối thẳng hai đầu ra → bắt đúng (che mất tệp chết). Phép kiểm mới phải khác kết quả này.
        self.assertEqual(m.phan_loai('py', 1, self.CHET + self.TRUOT_A, ['test_a']), m.BAT_DUNG)

    def test_mot_tep_dat_mot_tep_truot_dung_ten_thi_bat_dung(self):
        ma, ra = m.gop_py([('test_goi_cong.py', 0, 'Ran 3 tests\nOK\n'), ('test_vong1.py', 1, self.TRUOT_A)])
        self.assertEqual(m.phan_loai('py', ma, ra, ['test_a']), m.BAT_DUNG)

    def test_tu_kiem_cua_cong_cu_dat(self):
        self.assertEqual([x for x in m.tu_kiem() if 'Python' in x], [])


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
        return m.kiem_no_cac_ban(no, m.doc_no_cac_ban(self.goc))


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
        self.assertEqual(k.loi(['ca b']), [])
        k.ghi_no(['ca a', 'ca c'])
        k.commit()
        self.assertTrue(k.loi(['ca a', 'ca c'])[0].endswith(': ca c'))

    def test_giam_roi_tang_lai_giua_cac_commit_thi_truot(self):
        ca = [f'ca {i}' for i in range(150)]
        for goc in (ca, None):  # main đã có tệp, hay tệp mới được thêm trên nhánh
            k = self.kho(goc)
            if goc is None:
                k.ghi_no(ca)
                k.commit()
            k.ghi_no(ca[1:])  # 149
            k.commit()
            self.assertEqual(k.loi(ca[1:]), [])
            self.assertTrue(k.loi(ca), 'bản chưa commit thêm lại mục đã bỏ mà vẫn đạt')  # 150 → 149 → 150 (chưa commit)
            k.ghi_no(ca)
            k.commit()
            self.assertTrue(k.loi(ca), '150 → 149 → 150 đã commit mà vẫn đạt')
            self.assertTrue(k.loi(ca[1:]), 'bỏ lại rồi vẫn phải báo lịch sử tăng')

    def test_trao_muc_giu_nguyen_149_thi_truot(self):
        k = self.kho(['ca a', 'ca b', 'ca c'])
        k.ghi_no(['ca a', 'ca b'])
        k.commit()
        self.assertTrue(k.loi(['ca a', 'ca c'])[0].endswith(': ca c'))

    def test_xoa_tep_roi_them_lai_rong_hon_thi_truot(self):
        k = self.kho(None)
        k.ghi_no(['ca a', 'ca b'])
        k.commit()
        k.ghi_no(['ca a'])
        k.commit()
        k.git('rm', '-q', os.path.join('cong-cu', 'ca-sai-no.json'))
        k.commit()
        os.makedirs(os.path.join(k.goc, 'cong-cu'), exist_ok=True)
        self.assertTrue(k.loi(['ca a', 'ca b']))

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


class NgoaiLeChiDuocGiam(unittest.TestCase):
    """CA_CHO_TREO / CA_LOI_LA_BAT sửa tay để nới cổng kiểm thì phải trượt (nợ PR #8)."""

    def test_them_ngoai_le_thi_truot_bot_thi_dat(self):
        k = KhoTam(None, self.addCleanup)
        k.git('switch', '-q', 'main')
        k.ghi(os.path.join('cong-cu', 'thu-ca-sai-key-api.py'), "CA_CHO_TREO = {'a'}\nCA_LOI_LA_BAT = {'b': 't'}\n")
        k.commit()
        k.git('update-ref', 'refs/remotes/origin/main', 'HEAD')
        self.assertEqual(m.kiem_ngoai_le({'a'}, {}, k.goc), [])
        # Thêm mục, và đổi tên phép thử của mục cũ: đều trượt.
        loi = m.kiem_ngoai_le({'a', 'c'}, {'b': 'khác', 'd': 't'}, k.goc)
        self.assertEqual([x.rsplit(': ', 1)[1] for x in loi], ['c', 'b → khác', 'd → t'], loi)


if __name__ == '__main__':
    unittest.main()
