"""Phép thử cho các điểm Codex kiểm mù vòng 1 phần Python (PR #6 tại 1c43bc6e, 17/12/2026):
điểm 4 (vòng đời OpenCode / Job Object), điểm 12 (khách ngắt qua trạm phải hủy kết nối lên cổng),
điểm 15 (máy giả dọn tệp chứa token/prompt giả). Viết và chạy TRƯỚC khi sửa (phải trượt).
Chạy: python -I test_vong1.py
"""
from __future__ import annotations

import ctypes
import ctypes.wintypes as wt
import os
import secrets
import socket
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from unittest.mock import patch

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import goi_cong as g  # noqa: E402
import test_goi_cong as t  # noqa: E402

TOKEN = secrets.token_urlsafe(32)
WIN = sys.platform == 'win32' and bool(t.NODE)

# Máy «Orca» giả chậm: ghi «CLOSE» khi socket của yêu cầu đóng. Chế độ 'cham': không trả header trong 5 s;
# 'sse': trả header + một sự kiện rồi chờ 5 s.
MAY_CHAM = r"""
const http = require('http'), fs = require('fs');
const [port, tep, cheDo] = process.argv.slice(1);
http.createServer((q, r) => {
  q.socket.on('close', () => fs.appendFileSync(tep, 'CLOSE ' + Date.now() + '\n'));
  q.on('data', () => {});
  q.on('end', () => {
    fs.appendFileSync(tep, 'REQ ' + Date.now() + '\n');
    if (cheDo === 'sse') { r.writeHead(200, {'Content-Type': 'text/event-stream'}); r.write('data: {"choices":[{"index":0,"delta":{"content":"a"}}]}\n\n'); }
    setTimeout(() => { try { r.end('data: [DONE]\n\n') } catch {} }, 5000);
  });
}).listen(Number(port), '127.0.0.1');
"""


def con_song(pid: int) -> bool:
    k32 = ctypes.WinDLL('kernel32', use_last_error=True)
    k32.OpenProcess.restype = wt.HANDLE
    h = k32.OpenProcess(0x1000, False, pid)
    if not h:
        return False
    try:
        ma = wt.DWORD()
        k32.GetExitCodeProcess(h, ctypes.byref(ma))
        return ma.value == 259  # STILL_ACTIVE
    finally:
        k32.CloseHandle(h)


@unittest.skipUnless(WIN, 'cần Windows và node')
class Diem4(unittest.TestCase):
    def test_gan_job_loi_thi_tien_trinh_con_khong_chay_va_bao_loi(self):
        tam = tempfile.TemporaryDirectory(prefix='da-chay-')
        self.addCleanup(tam.cleanup)
        dau = os.path.join(tam.name, 'dau')
        con = f"open({dau!r}, 'w').write('chay')"
        goc = getattr(g, '_gan_vao_job', None)
        # Gán chậm 0,5 s rồi lỗi: nếu tiến trình con không ở trạng thái tạm dừng thì nó kịp chạy trong lúc chờ.
        g._gan_vao_job = lambda job, h: (time.sleep(0.5), False)[1]
        try:
            with self.assertRaises(g.KhongXacMinh):
                g.chay_opencode([sys.executable, '-I', '-c', con], cong=1, cho_phep=[], lay_token=lambda: TOKEN)
        finally:
            if goc is None:
                del g._gan_vao_job
            else:
                g._gan_vao_job = goc
        time.sleep(0.5)
        self.assertFalse(os.path.exists(dau), 'tiến trình con đã chạy dù không gán được Job')

    def test_tram_chet_thi_opencode_va_tien_trinh_chau_chet_theo(self):
        with tempfile.TemporaryDirectory() as d:
            tep_pid = os.path.join(d, 'pid.txt')
            chau = 'import time; time.sleep(60)'
            con = (
                'import subprocess, sys, time\n'
                f'p = subprocess.Popen([sys.executable, "-I", "-c", {chau!r}], creationflags=0x08000000)\n'
                f'open({tep_pid!r}, "w").write("%d %d" % (__import__("os").getpid(), p.pid))\n'
                'time.sleep(60)\n'
            )
            tram = (
                'import sys\n'
                f'sys.path.insert(0, {os.path.dirname(os.path.abspath(__file__))!r})\n'
                'import goi_cong as g\n'
                f'g.chay_opencode([sys.executable, "-I", "-c", {con!r}], cong=1, cho_phep=[], lay_token=lambda: "x")\n'
            )
            p = subprocess.Popen([sys.executable, '-I', '-c', tram], creationflags=0x08000000)
            for _ in range(200):
                if os.path.exists(tep_pid):
                    with open(tep_pid) as f:
                        if f.read().strip():
                            break
                time.sleep(0.05)
            with open(tep_pid) as f:
                pid_con, pid_chau = map(int, f.read().split())
            p.kill()
            p.wait()
            het = time.time() + 5
            while time.time() < het and (con_song(pid_con) or con_song(pid_chau)):
                time.sleep(0.1)
            song = [x for x in (pid_con, pid_chau) if con_song(x)]
            for x in song:
                subprocess.run(['taskkill', '/F', '/PID', str(x)], capture_output=True)
            self.assertEqual(song, [], 'OpenCode hoặc tiến trình cháu sống lâu hơn trạm')


@unittest.skipUnless(WIN, 'cần Windows và node')
class Diem12(unittest.TestCase):
    def setUp(self):
        self.port = t.cong_trong()
        tam = tempfile.TemporaryDirectory(prefix='may-cham-')
        self.addCleanup(tam.cleanup)
        self.tep = os.path.join(tam.name, 'nhan')
        open(self.tep, 'w').close()
        self.may = None

    def tearDown(self):
        if self.may:
            self.may.kill()
            self.may.wait()
        try:
            os.remove(self.tep)
        except OSError:
            pass

    def mo(self, che_do: str):
        self.may = subprocess.Popen([t.NODE, '-e', MAY_CHAM, str(self.port), self.tep, che_do], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, creationflags=0x08000000)
        t.cho_nghe(self.port, self.may.pid)
        tram = g.TramChuyenTiep(self.port, lambda: TOKEN, [t.NODE])
        threading.Thread(target=tram.serve_forever, daemon=True).start()
        self.addCleanup(lambda: (tram.shutdown(), tram.server_close()))
        return tram

    def dong_luc(self, han: float) -> float | None:
        het = time.time() + han
        while time.time() < het:
            with open(self.tep, encoding='utf-8') as f:
                for dong in f:
                    if dong.startswith('CLOSE'):
                        return int(dong.split()[1]) / 1000
            time.sleep(0.05)
        return None

    def gui(self, tram) -> socket.socket:
        than = b'{"model":"openrouter/m","messages":[]}'
        s = socket.create_connection(('127.0.0.1', tram.cong))
        s.sendall(b'POST /v1/chat/completions HTTP/1.1\r\nHost: 127.0.0.1:%d\r\nAuthorization: Bearer %s\r\nContent-Type: application/json\r\nContent-Length: %d\r\n\r\n%s' % (tram.cong, tram.ma_phien.encode(), len(than), than))
        return s

    def test_khach_ngat_truoc_khi_co_header_thi_ket_noi_len_cong_dong_ngay(self):
        tram = self.mo('cham')
        s = self.gui(tram)
        for _ in range(100):
            with open(self.tep, encoding='utf-8') as f:
                if 'REQ' in f.read():
                    break
            time.sleep(0.03)
        luc = time.time()
        s.close()
        dong = self.dong_luc(1.5)
        self.assertIsNotNone(dong, 'kết nối lên cổng vẫn mở sau khi khách ngắt')
        self.assertLess(dong - luc, 0.6)

    def test_khach_ngat_giua_hai_su_kien_sse(self):
        tram = self.mo('sse')
        s = self.gui(tram)
        s.settimeout(3)
        nhan = b''
        while b'data:' not in nhan:
            nhan += s.recv(4096)
        luc = time.time()
        s.close()
        dong = self.dong_luc(1.5)
        self.assertIsNotNone(dong, 'kết nối lên cổng vẫn mở sau khi khách ngắt giữa luồng')
        self.assertLess(dong - luc, 0.6)


@unittest.skipUnless(WIN, 'cần Windows và node')
class TramLoiSom(unittest.TestCase):
    def test_tram_tra_401_doc_duoc_20_lan_lien_khong_bi_reset(self):
        """Trạm trả lỗi sớm (sai mã phiên) khi khách đã gửi thân: khách phải đọc được 401, không bị RST."""
        tram = g.TramChuyenTiep(t.cong_trong(), lambda: TOKEN, [t.NODE])
        threading.Thread(target=tram.serve_forever, daemon=True).start()
        self.addCleanup(lambda: (tram.shutdown(), tram.server_close()))
        # Ca cố ý sai «trạm trả lỗi sớm không đọc bỏ thân» HỞ HAI lần (CI và máy 20/12/2026 với thân 60 KB; CI aaa9bbe với thân
        # 3 MB): RST tới sau khi khách đã đọc được 401 nên phép kiểm theo thời điểm đạt suông. Kiểm TẤT ĐỊNH theo thứ tự: khách gửi
        # tiêu đề và NỬA thân rồi chờ — trạm đúng phải đọc bỏ hết thân (Content-Length) trước khi trả lời, nên CHƯA trả lời gì; trạm
        # không đọc bỏ thân thì trả lời ngay. Sau đó gửi nốt thân: trạm đúng trả 401 và đóng êm, không RST.
        than = b'{"model":"m","messages":[' + b'{"role":"user","content":"x"},' * 2_000 + b'{"role":"user","content":"x"}]}'
        dau = (f'POST /v1/chat/completions HTTP/1.1\r\nHost: 127.0.0.1:{tram.cong}\r\nAuthorization: Bearer sai\r\n'
               f'Content-Type: application/json\r\nContent-Length: {len(than)}\r\nConnection: close\r\n\r\n').encode()
        nua = len(than) // 2
        for lan in range(5):
            s = socket.create_connection(('127.0.0.1', tram.cong), timeout=5)
            try:
                s.sendall(dau + than[:nua])
                s.settimeout(1.0)
                try:
                    som = s.recv(65536)
                except socket.timeout:
                    som = None
                except (ConnectionResetError, ConnectionAbortedError) as e:
                    som = repr(e).encode()
                self.assertIsNone(som, f'lần {lan + 1}: trạm trả lời trước khi nhận hết thân (không đọc bỏ thân): {som!r:.80}')
                s.settimeout(5)
                try:
                    s.sendall(than[nua:])
                    nhan = b''
                    while True:
                        k = s.recv(65536)
                        if not k:
                            break
                        nhan += k
                except (ConnectionResetError, ConnectionAbortedError, BrokenPipeError) as e:
                    self.fail(f'lần {lan + 1}: kết nối bị cắt (RST): {e!r}')
                self.assertTrue(nhan.startswith(b'HTTP/1.') and b' 401 ' in nhan.split(b'\r\n', 1)[0], f'lần {lan + 1}: {nhan[:80]!r}')
            finally:
                s.close()


@unittest.skipUnless(WIN, 'cần Windows và node')
class Diem15(unittest.TestCase):
    def test_setup_loi_van_don_thu_muc_va_dung_may(self):
        for cho_loi in ('Popen', 'cho_nghe'):
            with self.subTest(cho_loi=cho_loi):
                tao = tempfile.TemporaryDirectory
                da_tao = []

                def ghi_nhan(*a, **kw):
                    tam = tao(*a, **kw)
                    da_tao.append(tam)
                    self.addCleanup(tam.cleanup)
                    return tam

                class MayGia:
                    pid = 123
                    da_dung = False

                    def poll(self):
                        return None

                    def kill(self):
                        self.da_dung = True

                    def wait(self):
                        return 0

                may = MayGia()
                with patch.object(t.tempfile, 'TemporaryDirectory', ghi_nhan), \
                     patch.object(t.subprocess, 'Popen', side_effect=OSError('setup') if cho_loi == 'Popen' else None, return_value=may), \
                     patch.object(t, 'cho_nghe', side_effect=OSError('setup')):
                    with self.assertRaisesRegex(OSError, 'setup'):
                        t.May('py', 1)
                self.assertEqual(len(da_tao), 1)
                self.assertFalse(os.path.exists(da_tao[0].name))
                self.assertEqual(may.da_dung, cho_loi == 'cho_nghe')

    def test_may_gia_don_tep_sau_khi_tat(self):
        m = t.May('py', t.cong_trong())
        self.addCleanup(m.tat)
        tep = m.tep
        self.assertTrue(os.path.exists(tep))
        m.tat()
        self.assertFalse(os.path.exists(tep), 'tệp chứa byte nhận được (token/prompt giả) còn lại')


if __name__ == '__main__':
    unittest.main()
