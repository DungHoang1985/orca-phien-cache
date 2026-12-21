"""Phép thử điểm 6 (THIET-KE.md §6.2): xác minh đầu bên kia trên CHÍNH kết nối gửi dữ liệu,
cho script Python (goi_model) và OpenCode (trạm chuyển tiếp).

Vai trong phép thử (không đụng Orca thật, không key thật):
- «Orca»: một máy chủ HTTP chạy bằng node.exe; danh sách cho phép = [đường dẫn node.exe].
- «Kẻ chiếm cổng»: một máy chủ chạy bằng python.exe (tiến trình khác, tệp chạy khác).
Mỗi máy chủ ghi MỌI byte nhận được vào một tệp; «nhận 0 token và 0 prompt» nghĩa là tệp rỗng.
Token đọc từ Windows Credential Manager (target thử riêng, giá trị giả, xóa sau khi thử).
Chạy: python -I -m unittest discover -s cong-cu/key-api -p "test_*.py"   (hoặc python -I test_goi_cong.py)
"""
from __future__ import annotations

import ctypes
import ctypes.wintypes as wt
import http.client
import json
import contextlib
import io
import os
import secrets
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import goi_cong as g  # noqa: E402

NODE = shutil.which('node')
TARGET = f'phien-cache-cong-thu-{secrets.token_hex(4)}'
TOKEN = secrets.token_urlsafe(32)
PROMPT = 'cau-hoi-bi-mat-' + secrets.token_hex(6)

MAY_NODE = r"""
const http = require('http'), fs = require('fs');
const [port, tep] = process.argv.slice(1);
const s = http.createServer((q, r) => {
  // Ghi header thô (gồm Authorization) và thân nhận được.
  fs.appendFileSync(tep, q.method + ' ' + q.url + '\n' + q.rawHeaders.join('\n') + '\n\n');
  q.on('data', d => fs.appendFileSync(tep, d));
  q.on('end', () => { r.writeHead(200, {'Content-Type': 'application/json'}); r.end(JSON.stringify({ok: true, choices: []})) });
});
s.listen(Number(port), '127.0.0.1');
"""

MAY_PY = r"""
import socket, sys, threading
port, tep = int(sys.argv[1]), sys.argv[2]
s = socket.socket(); s.bind(('127.0.0.1', port)); s.listen(16)
def xu(c):
    while True:
        try: d = c.recv(65536)
        except OSError: break
        if not d: break
        with open(tep, 'ab') as f:
            f.write(d)
    c.close()
while True:
    c, _ = s.accept(); threading.Thread(target=xu, args=(c,), daemon=True).start()
"""


def cong_trong() -> int:
    s = socket.socket()
    s.bind(('127.0.0.1', 0))
    p = s.getsockname()[1]
    s.close()
    return p


def cho_nghe(port: int, pid: int, han: float = 10) -> None:
    het = time.time() + han
    while time.time() < het:
        if g.nguoi_dang_nghe(port) == pid:
            return
        time.sleep(0.05)
    raise AssertionError(f'máy chủ không nghe cổng {port}')


class May:
    def __init__(self, loai: str, port: int):
        # Thư mục tạm tự dọn: tệp chứa token/prompt giả không còn lại sau khi tắt (Codex vòng 1, điểm 15).
        self._thu_muc = tempfile.TemporaryDirectory(prefix=f'may-{loai}-')
        self.p = None
        try:
            self.tep = os.path.join(self._thu_muc.name, 'nhan.bin')
            open(self.tep, 'wb').close()
            lenh = [NODE, '-e', MAY_NODE, str(port), self.tep] if loai == 'node' else [sys.executable, '-I', '-c', MAY_PY, str(port), self.tep]
            self.p = subprocess.Popen(lenh, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, creationflags=0x08000000)  # CREATE_NO_WINDOW
            cho_nghe(port, self.p.pid)
        except BaseException:
            self.tat()
            raise

    def nhan(self) -> bytes:
        time.sleep(0.15)
        with open(self.tep, 'rb') as f:
            return f.read()

    def tat(self):
        try:
            if self.p is not None:
                if self.p.poll() is None:
                    self.p.kill()
                self.p.wait()
        finally:
            self._thu_muc.cleanup()


def ghi_cred(target: str, token: str) -> None:
    b = token.encode('utf-16-le')
    blob = ctypes.create_string_buffer(b, len(b))
    c = g._CREDENTIAL()
    c.Type = 1
    c.TargetName = target
    c.UserName = 'local'
    c.Persist = 2
    c.CredentialBlobSize = len(b)
    c.CredentialBlob = ctypes.cast(blob, ctypes.POINTER(ctypes.c_ubyte))
    adv = ctypes.WinDLL('advapi32', use_last_error=True)
    adv.CredWriteW.argtypes = [ctypes.POINTER(g._CREDENTIAL), wt.DWORD]
    assert adv.CredWriteW(ctypes.byref(c), 0), ctypes.get_last_error()


def xoa_cred(target: str) -> None:
    adv = ctypes.WinDLL('advapi32', use_last_error=True)
    adv.CredDeleteW.argtypes = [wt.LPCWSTR, wt.DWORD, wt.DWORD]
    adv.CredDeleteW(target, 1, 0)


@unittest.skipUnless(sys.platform == 'win32', 'cần Windows')
class TestRuntimeWin32(unittest.TestCase):
    def test_runtime_doc_handle_that(self):
        h = g._k32.GetCurrentProcess()
        self.assertGreater(g._luc_tao(h), 0)
        self.assertEqual(g._pid_cha(h), os.getppid())
        self.assertTrue(g._thu_muc(0x1a))
        self.assertTrue(g.orca_mac_dinh())


@unittest.skipUnless(sys.platform == 'win32', 'cần Windows')
class TestRuntime(unittest.TestCase):
    """Đường và junction thật trong thư mục tạm. Giả lập hai handle và bảng TCP."""
    def setUp(self):
        tam = tempfile.TemporaryDirectory()
        self.addCleanup(tam.cleanup)
        self.goc = Path(tam.name).resolve()
        self.roaming = self.goc / 'Roaming'
        self.bun = self.roaming / 'orca/runtime/bun-aot'
        self.con = self.tep(self.bun / '1.4.315/orca-runtime.exe')
        self.cha = self.tep(self.goc / 'Local/Programs/orca/Orca.exe')
        self.sock = Mock()
        self.sock.getsockname.return_value = ('127.0.0.1', 12345)
        self.sock.getpeername.return_value = ('127.0.0.1', 3101)
        self.enterContext(patch.object(g, '_thu_muc', side_effect={
            0x1a: str(self.roaming), 0x1c: str(self.goc / 'Local')}.__getitem__))
        self.enterContext(patch.object(g, 'chu_dau_ben_kia', return_value=22))
        self.enterContext(patch.object(g, '_duong_dan', side_effect=lambda h: str(self.con if h == 22 else self.cha)))
        self.enterContext(patch.object(g, '_pid_cha', return_value=11))
        self.luc = self.enterContext(patch.object(g, '_luc_tao', side_effect=lambda h: h))
        self.sid = self.enterContext(patch.object(g, '_cung_tai_khoan', return_value=True))
        self.k = self.enterContext(patch.object(g, '_k32', wraps=g._k32))
        self.k.OpenProcess.side_effect = lambda quyen, ke_thua, pid: pid
        self.k.CloseHandle.return_value = True
        self.k.WaitForSingleObject.return_value = 258

    @staticmethod
    def tep(p):
        p.parent.mkdir(parents=True, exist_ok=True)
        p.touch()
        return p

    def tu_choi(self):
        with self.assertRaises(g.KhongXacMinh):
            g.xac_minh_ket_noi(self.sock, g.orca_mac_dinh())

    def test_runtime_dung(self):
        self.con = str(self.con).upper()
        try:
            self.assertEqual(g.xac_minh_ket_noi(self.sock, g.orca_mac_dinh()), 22)
        except g.KhongXacMinh as e:
            self.fail(f'Từ chối runtime hợp lệ ({e})')
        self.assertEqual([c.args[0] for c in self.k.CloseHandle.call_args_list], [11, 22])
        with self.assertRaises(g.KhongXacMinh):
            g.xac_minh_ket_noi(self.sock, [])

    def test_runtime_sai_goc(self):
        for p in (self.goc / 'Temp/Orca-runtime.exe', self.goc / 'Temp/1.4.315/orca-runtime.exe',
                  self.goc / 'khac/Roaming/orca/runtime/bun-aot/1.4.315/orca-runtime.exe',
                  self.bun / 'them/1.4.315/orca-runtime.exe'):
            with self.subTest(p=p):
                self.con = self.tep(p)
                self.tu_choi()

    def test_runtime_ten(self):
        self.con = self.tep(self.con.with_suffix('.exe.exe'))
        self.tu_choi()

    def test_runtime_phien_ban(self):
        self.con = self.tep(self.bun / 'latest/orca-runtime.exe')
        self.tu_choi()

    def test_runtime_hai_cham(self):
        self.con = self.bun / '1.4.315/../1.4.315/orca-runtime.exe'
        self.tu_choi()

    def test_runtime_junction(self):
        import _winapi
        ngoai = self.tep(self.goc / 'ngoai/orca-runtime.exe')
        lien_ket = self.bun / '1.4.316'
        _winapi.CreateJunction(str(ngoai.parent), str(lien_ket))
        self.con = lien_ket / ngoai.name
        self.assertEqual(self.con.resolve(strict=True), ngoai)
        self.tu_choi()

    def test_runtime_o_mang(self):
        self.k.GetDriveTypeW.return_value = 4
        self.tu_choi()
        self.k.GetDriveTypeW.reset_mock()
        self.assertFalse(g._chuan(r'\\may\share\orca-runtime.exe'))
        self.k.GetDriveTypeW.assert_not_called()

    def test_runtime_sai_cha(self):
        self.cha = self.tep(self.goc / 'Temp/Orca.exe')
        self.tu_choi()

    def test_runtime_sid_cha(self):
        self.sid.side_effect = lambda h: h != 11
        self.tu_choi()

    def test_runtime_sid_con(self):
        self.sid.side_effect = lambda h: h != 22
        self.tu_choi()

    def test_runtime_pid_dung_lai(self):
        self.luc.side_effect = lambda h: 33 if h == 11 else 22
        self.tu_choi()

    def test_runtime_cha_da_thoat(self):
        self.k.WaitForSingleObject.return_value = 0
        self.tu_choi()


@unittest.skipUnless(sys.platform == 'win32' and NODE, 'cần Windows và node')
class Diem6(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.addClassCleanup(xoa_cred, TARGET)
        ghi_cred(TARGET, TOKEN)

    def setUp(self):
        self.port = cong_trong()
        self.may: list[May] = []
        self.cho_phep = [NODE]

    def mo(self, loai: str) -> May:
        m = May(loai, self.port)
        self.addCleanup(m.tat)
        self.may.append(m)
        return m

    def goi(self, **kw):
        return g.goi_model('openrouter/m', [{'role': 'user', 'content': PROMPT}], cong=self.port, target=TARGET, cho_phep=self.cho_phep, timeout=5, **kw)

    # ---------- script Python ----------

    def test_doc_token_tu_credential_manager(self):
        self.assertEqual(g.doc_token(TARGET), TOKEN)
        with self.assertRaises(g.KhongXacMinh):
            g.doc_token(TARGET + '-khong-co')

    def test_doi_chung_orca_that_nhan_token_va_prompt(self):
        a = self.mo('node')
        kq = self.goi()
        self.assertEqual(kq['status'], 200)
        d = a.nhan()
        self.assertIn(TOKEN.encode(), d)
        self.assertIn(PROMPT.encode(), d)

    def test_may_gia_tat_thi_don_thu_muc_tam(self):
        # Tệp nhận của máy giả chứa token/prompt giả: tắt máy là thư mục tạm phải mất ngay (ca cố ý sai py v1-15).
        m = self.mo('py')
        thu_muc = os.path.dirname(m.tep)
        self.assertTrue(os.path.isdir(thu_muc))
        m.tat()
        self.assertFalse(os.path.exists(thu_muc))

    def test_ke_chiem_cong_nhan_0_byte(self):
        b = self.mo('py')
        with self.assertRaises(g.KhongXacMinh) as e:
            self.goi()
        self.assertEqual(str(e.exception), 'khong_phai_orca')
        self.assertEqual(b.nhan(), b'')

    def test_doi_may_sau_buoc_tra_truoc_khi_ket_noi_cung_mot_lan_goi(self):
        """Đúng tình huống Codex nêu ở vòng 2: Orca dừng SAU lúc tra và TRƯỚC lúc kết nối."""
        a = self.mo('node')
        da_tra: list[int | None] = []
        a_nhan: list[bytes] = []
        thay: list[May] = []

        def chen():
            # Cách cũ: tra tiến trình đang nghe — lúc này vẫn là «Orca», cách cũ sẽ cho gửi.
            da_tra.append(g.nguoi_dang_nghe(self.port))
            a_nhan.append(a.nhan())  # đọc trước khi tắt (tắt thì thư mục tạm bị dọn)
            a.tat()
            thay.append(self.mo('py'))

        with self.assertRaises(g.KhongXacMinh):
            self._goi_chen(chen)
        self.assertEqual(da_tra, [a.p.pid], 'cách tra cũ thấy Orca đang nghe')
        self.assertEqual(thay[0].nhan(), b'', 'máy thay thế phải nhận 0 token và 0 prompt')
        self.assertEqual(a_nhan, [b''])

    def _goi_chen(self, chen):
        c = g.KetNoiXacMinh(self.port, self.cho_phep, timeout=5, truoc_ket_noi=chen)
        try:
            c.connect()
            c.request('POST', '/v1/chat/completions', body=PROMPT.encode(), headers={'Authorization': f'Bearer {g.doc_token(TARGET)}'})
            return c.getresponse().read()
        finally:
            c.close()

    def test_doi_may_giua_hai_lan_goi_lan_sau_xac_minh_lai(self):
        a = self.mo('node')
        self.assertEqual(self.goi()['status'], 200)
        a.tat()
        b = self.mo('py')
        with self.assertRaises(g.KhongXacMinh):
            self.goi()
        self.assertEqual(b.nhan(), b'')

    def test_http_client_tu_mo_lai_ket_noi_cung_phai_xac_minh(self):
        """http.client tự mở lại socket khi máy chủ đóng: connect() bị ghi đè nên vẫn xác minh."""
        a = self.mo('node')
        c = g.KetNoiXacMinh(self.port, self.cho_phep, timeout=5)
        try:
            c.request('GET', '/v1/models', headers={'Authorization': f'Bearer {TOKEN}', 'Connection': 'close'})
            c.getresponse().read()
            a.tat()
            b = self.mo('py')
            with self.assertRaises(g.KhongXacMinh):
                c.request('GET', '/v1/models', headers={'Authorization': f'Bearer {TOKEN}'})
            self.assertEqual(b.nhan(), b'')
        finally:
            c.close()

    # ---------- OpenCode: trạm chuyển tiếp ----------

    def _qua_tram(self, tram: g.TramChuyenTiep, ma: str | None = None, path='/v1/chat/completions'):
        c = http.client.HTTPConnection('127.0.0.1', tram.cong, timeout=5)
        try:
            h = {'Authorization': f'Bearer {ma or tram.ma_phien}', 'Content-Type': 'application/json'}
            c.request('POST', path, body=json.dumps({'model': 'openrouter/m', 'messages': [{'role': 'user', 'content': PROMPT}]}), headers=h)
            r = c.getresponse()
            return r.status, r.read()
        finally:
            c.close()

    def _tram(self):
        import threading
        t = g.TramChuyenTiep(self.port, lambda: TOKEN, self.cho_phep)
        threading.Thread(target=t.serve_forever, daemon=True).start()
        self.addCleanup(lambda: (t.shutdown(), t.server_close()))
        return t

    def test_tram_doi_chung_cong_nhan_token_cong_khong_nhan_ma_phien(self):
        a = self.mo('node')
        t = self._tram()
        st, _ = self._qua_tram(t)
        self.assertEqual(st, 200)
        d = a.nhan()
        self.assertIn(TOKEN.encode(), d)
        self.assertIn(PROMPT.encode(), d)
        self.assertNotIn(t.ma_phien.encode(), d)

    def test_tram_sai_ma_phien_401_cong_nhan_0(self):
        a = self.mo('node')
        t = self._tram()
        st, _ = self._qua_tram(t, ma='sai')
        self.assertEqual(st, 401)
        self.assertEqual(a.nhan(), b'')

    def test_tram_ke_chiem_cong_nhan_0(self):
        b = self.mo('py')
        t = self._tram()
        st, body = self._qua_tram(t)
        self.assertEqual(st, 502)
        self.assertIn(b'cong_khong_xac_minh', body)
        self.assertEqual(b.nhan(), b'')

    def test_tram_doi_may_giua_hai_ket_noi(self):
        a = self.mo('node')
        t = self._tram()
        self.assertEqual(self._qua_tram(t)[0], 200)
        a.tat()
        b = self.mo('py')
        self.assertEqual(self._qua_tram(t)[0], 502)
        self.assertEqual(b.nhan(), b'')

    def test_tram_doi_may_sau_tra_truoc_ket_noi(self):
        a = self.mo('node')
        t = g.TramChuyenTiep(self.port, lambda: TOKEN, self.cho_phep)
        thay: list[May] = []
        goc = g.KetNoiXacMinh.__init__

        def init(s, *a_, **k):
            def chen():
                a.tat()
                thay.append(self.mo('py'))
            k['truoc_ket_noi'] = chen
            goc(s, *a_, **k)

        import threading
        threading.Thread(target=t.serve_forever, daemon=True).start()
        g.KetNoiXacMinh.__init__ = init
        try:
            st, _ = self._qua_tram(t)
        finally:
            g.KetNoiXacMinh.__init__ = goc
            t.shutdown()
            t.server_close()
        self.assertEqual(st, 502)
        self.assertEqual(thay[0].nhan(), b'')

    def test_chay_opencode_bien_chi_cho_tien_trinh_con(self):
        a = self.mo('node')
        con = (
            'import os, json, http.client, urllib.parse as u\n'
            "b = os.environ['PHIEN_CACHE_BASE_URL']; k = os.environ['PHIEN_CACHE_KEY']\n"
            'p = u.urlparse(b)\n'
            'c = http.client.HTTPConnection(p.hostname, p.port, timeout=5)\n'
            f"c.request('POST', p.path + '/chat/completions', body=json.dumps({{'model':'openrouter/m','messages':[{{'role':'user','content':'{PROMPT}'}}]}}), headers={{'Authorization':'Bearer '+k}})\n"
            'r = c.getresponse(); r.read(); raise SystemExit(0 if r.status == 200 else 1)\n'
        )
        ma = g.chay_opencode([sys.executable, '-I', '-c', con], cong=self.port, cho_phep=self.cho_phep, lay_token=lambda: TOKEN)
        self.assertEqual(ma, 0)
        self.assertNotIn('PHIEN_CACHE_KEY', os.environ)
        self.assertNotIn('PHIEN_CACHE_BASE_URL', os.environ)
        self.assertIn(TOKEN.encode(), a.nhan())

    def test_chay_opencode_lenh_cmd_cai_bang_npm(self):
        # OpenCode cài bằng npm là tệp .cmd: phải chạy được khi gọi bằng tên trần (xác nhận hẹp PR #7).
        tam = tempfile.TemporaryDirectory()
        self.addCleanup(tam.cleanup)
        d = tam.name
        with open(os.path.join(d, 'opencode-gia-thu.cmd'), 'w', encoding='ascii') as f:
            f.write('@exit /b 7\r\n')
        goc = os.environ['PATH']
        os.environ['PATH'] = d + os.pathsep + goc
        try:
            ma = g.chay_opencode(['opencode-gia-thu'], cong=self.port, cho_phep=self.cho_phep, lay_token=lambda: TOKEN)
        finally:
            os.environ['PATH'] = goc
        self.assertEqual(ma, 7)

    def test_chay_opencode_khong_co_lenh_bao_ro(self):
        with self.assertRaises(g.KhongTimThayLenh):
            g.chay_opencode(['khong-co-lenh-nay-xyz'], cong=self.port, cho_phep=self.cho_phep, lay_token=lambda: TOKEN)



class TestCongTuCaiDat(unittest.TestCase):
    """`--cong N` đi tới đúng chỗ gọi (kiểm mù PR #8, VỪA: lệnh luôn gọi 3101 dù Cài đặt đổi cổng)."""

    def _bat(self, ten):
        thay = {}
        goc = getattr(g, ten)
        setattr(g, ten, lambda *a, **k: thay.update(a=a, k=k) or (0 if ten == 'chay_opencode' else {'status': 200}))
        self.addCleanup(setattr, g, ten, goc)
        return thay

    def test_opencode_nhan_cong_khac_mac_dinh(self):
        thay = self._bat('chay_opencode')
        self.assertEqual(g.main(['--cong', '4567', 'opencode', '--', 'opencode']), 0)
        self.assertEqual(thay['k'].get('cong'), 4567)
        self.assertEqual(thay['a'][0], ['opencode'])

    def test_hoi_nhan_cong_khac_mac_dinh(self):
        thay = self._bat('goi_model')
        with contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(g.main(['--cong', '4567', 'hoi', 'chuoi:mac-dinh', 'x']), 0)
        self.assertEqual(thay['k'].get('cong'), 4567)

    def test_khong_co_cong_dung_3101(self):
        thay = self._bat('chay_opencode')
        g.main(['opencode', '--', 'opencode'])
        self.assertEqual(thay['k'].get('cong'), 3101)

    def test_cong_sai_dang_bao_loi(self):
        thay = self._bat('chay_opencode')
        for sai in (['--cong'], ['--cong', 'abc', 'opencode', '--', 'x'], ['--cong', '0', 'opencode', '--', 'x'], ['--cong', '70000', 'opencode', '--', 'x']):
            with contextlib.redirect_stderr(io.StringIO()):
                self.assertEqual(g.main(sai), 2)
        self.assertEqual(thay, {})

    def test_cong_chu_so_la_hay_qua_dai_bao_loi_khong_nem(self):
        # '²' qua được isdigit; 4.500 chữ số vượt giới hạn đổi chuỗi→số của Python: phải trả mã 2, không ném, không chạy gì.
        thay = self._bat('chay_opencode')
        for sai in ('²', '٣١٠١', '9' * 4500, ' 3101'):
            with contextlib.redirect_stderr(io.StringIO()):
                try:
                    ma = g.main(['--cong', sai, 'opencode', '--', 'x'])
                except ValueError as e:
                    self.fail(f'--cong {sai[:8]!r} ném {e!r}')
            self.assertEqual(ma, 2, sai[:8])
        self.assertEqual(thay, {})



class TestInTiengViet(unittest.TestCase):
    """Thủy Còi 20/12/2026: `python -I goi_cong.py --help` và lệnh `hoi` in tiếng Việt chết UnicodeEncodeError cp1252."""

    def test_dat_utf8_luong_cp1252_in_duoc_tieng_viet(self):
        b = io.BytesIO()
        l = io.TextIOWrapper(b, encoding='cp1252')
        g.dat_utf8(l)
        try:
            l.write('Dùng: «Đường nội bộ»')
            l.flush()
        except UnicodeEncodeError as e:
            self.fail(f'luồng cp1252 vẫn không in được tiếng Việt: {e}')
        self.assertEqual(b.getvalue().decode('utf-8'), 'Dùng: «Đường nội bộ»')

    def test_chay_voi_co_I_qua_ong_in_huong_dan_khong_chet(self):
        # `creationflags` (không mở cửa sổ console) chỉ có trên Windows: nơi khác ValueError (kiểm mù Duet lượt cuối, NHẸ).
        # Ống (pipe) dưới `-I`: Python dùng mã trang của hệ (cp1252 trên máy CI Windows), không đọc PYTHONIOENCODING.
        r = subprocess.run([sys.executable, '-I', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'goi_cong.py'), '--help'], capture_output=True, timeout=60, **({'creationflags': 0x08000000} if sys.platform == 'win32' else {}))
        self.assertEqual(r.returncode, 2, r.stderr.decode('utf-8', 'replace')[-300:])
        self.assertIn('Dùng: goi_cong.py', r.stdout.decode('utf-8'))
        self.assertNotIn(b'UnicodeEncodeError', r.stderr)


if __name__ == '__main__':
    unittest.main()
