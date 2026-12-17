"""Khách của cổng Key API (plugin Phiên & cache) cho script Python và OpenCode.

Giải điểm 6 của Codex (THIET-KE.md §6.2, "Xác minh đầu bên kia trên chính kết nối"):
  1. MỞ kết nối TCP tới 127.0.0.1:<cổng> trước, CHƯA ghi byte nào.
  2. Tra bảng TCP của Windows (GetExtendedTcpTable) theo ĐÚNG cặp 4 thành phần của kết nối vừa mở:
     dòng có local = 127.0.0.1:<cổng>, remote = 127.0.0.1:<cổng-khách>, trạng thái ESTABLISHED.
     Chủ của dòng đó là tiến trình đang giữ đầu bên kia của CHÍNH kết nối này.
  3. Mở handle tới tiến trình đó (giữ handle thì PID không bị tái dùng), kiểm:
     - đường dẫn tệp chạy là Orca đã cài (mặc định %LOCALAPPDATA%\\Programs\\orca\\Orca.exe);
     - tiến trình chạy cùng tài khoản Windows (SID của token trùng SID của mình).
  4. Tra lại bảng: dòng của kết nối vẫn thuộc đúng PID đó. Rồi mới đóng handle.
  5. Chỉ khi cả 4 bước đạt mới ghi token và prompt lên CHÍNH socket đó. Sai bất kỳ bước nào: đóng
     socket, không gửi gì. Mỗi kết nối mới đều xác minh lại (không lưu kết quả).
Một kết nối TCP đã thiết lập không chuyển được sang tiến trình khác (trừ khi tiến trình giữ nó tự nhân
bản handle), nên "Orca dừng rồi tiến trình khác chiếm cổng" giữa lúc kiểm và lúc gửi không còn khe hở:
nếu Orca dừng, kết nối đã xác minh bị đóng theo; kết nối mới tới kẻ chiếm cổng sẽ trượt bước 3.
Kẽ hở còn lại: tiến trình CÙNG tài khoản vốn đọc được token trong Credential Manager, không cơ chế nào
ở cổng chống được nó.

Token nội bộ đọc từ Windows Credential Manager (target `phien-cache-cong`, user `local`, blob UTF-16LE,
cùng định dạng `keyring` WinVault) bằng CredReadW, không cần cài `keyring`.

OpenCode: `python goi_cong.py opencode -- <lệnh opencode ...>` chạy một trạm chuyển tiếp trên
127.0.0.1:<cổng ngẫu nhiên> sống cùng tiến trình OpenCode. OpenCode chỉ nhận một mã phiên ngẫu nhiên
(biến môi trường CHỈ cho tiến trình con), KHÔNG nhận token cổng. Mỗi kết nối OpenCode mở tới trạm,
trạm mở một kết nối mới tới cổng và xác minh như trên trước khi ghi token và prompt.

Chỉ dùng thư viện chuẩn. Chạy: python -I goi_cong.py ...
"""
from __future__ import annotations

import ctypes
import ctypes.wintypes as wt
import hmac
import http.client
import http.server
import json
import os
import secrets
import socket
import struct
import subprocess
import sys
import threading
from typing import Callable, Iterable

CONG_MAC_DINH = 3101
TARGET_MAC_DINH = 'phien-cache-cong'
THAN_TOI_DA = 4 * 1024 * 1024


class KhongXacMinh(Exception):
    """Không xác minh được đầu bên kia của kết nối: KHÔNG gửi token, KHÔNG gửi prompt."""


def orca_mac_dinh() -> list[str]:
    goc = os.environ.get('LOCALAPPDATA', '')
    return [os.path.join(goc, 'Programs', 'orca', 'Orca.exe')] if goc else []


# ---------------- Win32 ----------------

if sys.platform == 'win32':
    _iphlp = ctypes.WinDLL('iphlpapi', use_last_error=True)
    _k32 = ctypes.WinDLL('kernel32', use_last_error=True)
    _adv = ctypes.WinDLL('advapi32', use_last_error=True)

    _iphlp.GetExtendedTcpTable.argtypes = [ctypes.c_void_p, ctypes.POINTER(wt.DWORD), wt.BOOL, wt.ULONG, ctypes.c_int, wt.ULONG]
    _iphlp.GetExtendedTcpTable.restype = wt.DWORD
    _k32.OpenProcess.argtypes = [wt.DWORD, wt.BOOL, wt.DWORD]
    _k32.OpenProcess.restype = wt.HANDLE
    _k32.CloseHandle.argtypes = [wt.HANDLE]
    _k32.QueryFullProcessImageNameW.argtypes = [wt.HANDLE, wt.DWORD, wt.LPWSTR, ctypes.POINTER(wt.DWORD)]
    _k32.QueryFullProcessImageNameW.restype = wt.BOOL
    _k32.GetCurrentProcess.restype = wt.HANDLE
    _adv.OpenProcessToken.argtypes = [wt.HANDLE, wt.DWORD, ctypes.POINTER(wt.HANDLE)]
    _adv.OpenProcessToken.restype = wt.BOOL
    _adv.GetTokenInformation.argtypes = [wt.HANDLE, ctypes.c_int, ctypes.c_void_p, wt.DWORD, ctypes.POINTER(wt.DWORD)]
    _adv.GetTokenInformation.restype = wt.BOOL
    _adv.EqualSid.argtypes = [ctypes.c_void_p, ctypes.c_void_p]
    _adv.EqualSid.restype = wt.BOOL

    class _CREDENTIAL(ctypes.Structure):
        _fields_ = [
            ('Flags', wt.DWORD), ('Type', wt.DWORD), ('TargetName', wt.LPWSTR), ('Comment', wt.LPWSTR),
            ('LastWritten', wt.FILETIME), ('CredentialBlobSize', wt.DWORD), ('CredentialBlob', ctypes.POINTER(ctypes.c_ubyte)),
            ('Persist', wt.DWORD), ('AttributeCount', wt.DWORD), ('Attributes', ctypes.c_void_p),
            ('TargetAlias', wt.LPWSTR), ('UserName', wt.LPWSTR),
        ]

    _adv.CredReadW.argtypes = [wt.LPCWSTR, wt.DWORD, wt.DWORD, ctypes.POINTER(ctypes.POINTER(_CREDENTIAL))]
    _adv.CredReadW.restype = wt.BOOL
    _adv.CredFree.argtypes = [ctypes.c_void_p]

AF_INET = 2
TCP_TABLE_OWNER_PID_ALL = 5
MIB_TCP_STATE_ESTAB = 5
PROCESS_QUERY_LIMITED_INFORMATION = 0x1000
SYNCHRONIZE = 0x00100000
TOKEN_QUERY = 0x0008
TOKEN_USER = 1


def bang_tcp() -> list[tuple[int, str, int, str, int, int]]:
    """Mọi dòng TCP IPv4: (trạng thái, ip cục bộ, cổng cục bộ, ip xa, cổng xa, pid)."""
    size = wt.DWORD(0)
    _iphlp.GetExtendedTcpTable(None, ctypes.byref(size), False, AF_INET, TCP_TABLE_OWNER_PID_ALL, 0)
    for _ in range(5):
        buf = ctypes.create_string_buffer(size.value + 4096)
        size = wt.DWORD(len(buf))
        r = _iphlp.GetExtendedTcpTable(buf, ctypes.byref(size), False, AF_INET, TCP_TABLE_OWNER_PID_ALL, 0)
        if r == 0:
            break
        if r != 122:  # ERROR_INSUFFICIENT_BUFFER
            raise OSError(r, 'GetExtendedTcpTable')
    else:
        raise OSError('GetExtendedTcpTable: bảng đổi liên tục')
    n = struct.unpack_from('<I', buf, 0)[0]
    ra = []
    for i in range(n):
        st, la, lp, ra_, rp, pid = struct.unpack_from('<6I', buf, 4 + i * 24)
        ra.append((st, socket.inet_ntoa(struct.pack('<I', la)), socket.ntohs(lp & 0xFFFF), socket.inet_ntoa(struct.pack('<I', ra_)), socket.ntohs(rp & 0xFFFF), pid))
    return ra


def chu_dau_ben_kia(cong: int, cong_khach: int) -> int | None:
    """PID giữ đầu bên kia của ĐÚNG kết nối 127.0.0.1:cong_khach → 127.0.0.1:cong (dòng phía máy chủ)."""
    ds = [r[5] for r in bang_tcp() if r[0] == MIB_TCP_STATE_ESTAB and r[1] == '127.0.0.1' and r[2] == cong and r[3] == '127.0.0.1' and r[4] == cong_khach]
    return ds[0] if len(ds) == 1 else None


def nguoi_dang_nghe(cong: int) -> int | None:
    """PID đang nghe 127.0.0.1:cong. CHỈ để hiện thông tin; KHÔNG dùng để quyết định gửi (đó là cách cũ, có khe hở)."""
    ds = [r[5] for r in bang_tcp() if r[0] == 2 and r[2] == cong]
    return ds[0] if ds else None


def _duong_dan(h) -> str | None:
    n = wt.DWORD(32768)
    buf = ctypes.create_unicode_buffer(n.value)
    return buf.value if _k32.QueryFullProcessImageNameW(h, 0, buf, ctypes.byref(n)) else None


def _sid_token(h):
    """Bộ đệm TOKEN_USER (giữ sống bộ đệm thì con trỏ PSID bên trong còn hợp lệ)."""
    tok = wt.HANDLE()
    if not _adv.OpenProcessToken(h, TOKEN_QUERY, ctypes.byref(tok)):
        return None
    try:
        n = wt.DWORD(0)
        _adv.GetTokenInformation(tok, TOKEN_USER, None, 0, ctypes.byref(n))
        buf = ctypes.create_string_buffer(n.value)
        if not _adv.GetTokenInformation(tok, TOKEN_USER, buf, n, ctypes.byref(n)):
            return None
        return buf
    finally:
        _k32.CloseHandle(tok)


def _cung_tai_khoan(h) -> bool:
    a = _sid_token(h)
    b = _sid_token(_k32.GetCurrentProcess())
    if a is None or b is None:
        return False
    # TOKEN_USER bắt đầu bằng con trỏ PSID trỏ vào chính bộ đệm.
    return bool(_adv.EqualSid(ctypes.c_void_p.from_buffer(a, 0).value, ctypes.c_void_p.from_buffer(b, 0).value))


def _chuan(p: str) -> str:
    return os.path.normcase(os.path.realpath(p))


def xac_minh_ket_noi(s: socket.socket, cho_phep: Iterable[str]) -> int:
    """Xác minh đầu bên kia của socket ĐÃ KẾT NỐI. Trả PID; ném KhongXacMinh nếu không đạt."""
    if sys.platform != 'win32':
        raise KhongXacMinh('chi_ho_tro_windows')
    ip_k, cong_khach = s.getsockname()[:2]
    ip_x, cong = s.getpeername()[:2]
    if ip_k != '127.0.0.1' or ip_x != '127.0.0.1':
        raise KhongXacMinh('khong_phai_loopback')
    pid = chu_dau_ben_kia(cong, cong_khach)
    if not pid:
        raise KhongXacMinh('khong_thay_chu_ket_noi')
    h = _k32.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION | SYNCHRONIZE, False, pid)
    if not h:
        raise KhongXacMinh('khong_mo_duoc_tien_trinh')  # thường là tiến trình của tài khoản khác
    try:
        p = _duong_dan(h)
        if not p or _chuan(p) not in {_chuan(x) for x in cho_phep}:
            raise KhongXacMinh('khong_phai_orca')
        if not _cung_tai_khoan(h):
            raise KhongXacMinh('khac_tai_khoan')
        # Giữ handle nên PID chưa thể bị tái dùng: kết nối vẫn phải thuộc đúng PID này.
        if chu_dau_ben_kia(cong, cong_khach) != pid:
            raise KhongXacMinh('chu_ket_noi_doi')
        return pid
    finally:
        _k32.CloseHandle(h)


def doc_token(target: str = TARGET_MAC_DINH) -> str:
    """Đọc token cổng từ Windows Credential Manager (không in ra đâu)."""
    p = ctypes.POINTER(_CREDENTIAL)()
    if not _adv.CredReadW(target, 1, 0, ctypes.byref(p)):
        raise KhongXacMinh('chua_co_token')
    try:
        c = p.contents
        if (c.UserName or '') != 'local':
            raise KhongXacMinh('token_sai_user')
        return ctypes.string_at(c.CredentialBlob, c.CredentialBlobSize).decode('utf-16-le')
    finally:
        _adv.CredFree(p)


# ---------------- khách HTTP ----------------

class KetNoiXacMinh(http.client.HTTPConnection):
    """HTTPConnection chỉ tới 127.0.0.1; MỖI lần mở kết nối (kể cả http.client tự mở lại) đều xác minh
    đầu bên kia trên chính socket đó trước khi http.client ghi byte nào."""

    def __init__(self, cong: int, cho_phep: Iterable[str] | None = None, timeout: float = 120,
                 truoc_ket_noi: Callable[[], None] | None = None):
        super().__init__('127.0.0.1', cong, timeout=timeout)
        self.cho_phep = list(cho_phep) if cho_phep is not None else orca_mac_dinh()
        self._truoc_ket_noi = truoc_ket_noi
        self.pid_da_xac_minh: int | None = None

    def connect(self):
        s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        s.settimeout(self.timeout)
        try:
            if self._truoc_ket_noi:
                self._truoc_ket_noi()
            s.connect(('127.0.0.1', self.port))
            self.pid_da_xac_minh = xac_minh_ket_noi(s, self.cho_phep)
        except BaseException:
            s.close()
            raise
        self.sock = s


def goi_model(model: str, messages: list, *, cong: int = CONG_MAC_DINH, target: str = TARGET_MAC_DINH,
              cho_phep: Iterable[str] | None = None, timeout: float = 120, **them) -> dict:
    """Gọi /v1/chat/completions của cổng (không stream). `model` phải là `nhà/model` hoặc `chuoi:<tên>`."""
    c = KetNoiXacMinh(cong, cho_phep, timeout)
    try:
        c.connect()  # xác minh TRƯỚC khi đọc token, để token không nằm trong bộ nhớ nếu không gửi được
        token = doc_token(target)
        than = json.dumps({'model': model, 'messages': messages, **them}).encode('utf-8')
        c.request('POST', '/v1/chat/completions', body=than, headers={'Authorization': f'Bearer {token}', 'Content-Type': 'application/json'})
        del token
        r = c.getresponse()
        return {'status': r.status, 'body': json.loads(r.read() or b'null')}
    finally:
        c.close()


# ---------------- trạm chuyển tiếp cho OpenCode ----------------

DUONG_CHO_PHEP = {('GET', '/v1/models'), ('POST', '/v1/chat/completions')}


class TramChuyenTiep(http.server.ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = False

    def __init__(self, cong_dich: int, lay_token: Callable[[], str], cho_phep: Iterable[str] | None = None):
        self.cong_dich = cong_dich
        self.lay_token = lay_token
        self.cho_phep = list(cho_phep) if cho_phep is not None else orca_mac_dinh()
        self.ma_phien = secrets.token_urlsafe(32)
        super().__init__(('127.0.0.1', 0), _XuLyTram)

    @property
    def cong(self) -> int:
        return self.server_address[1]


class _XuLyTram(http.server.BaseHTTPRequestHandler):
    server: TramChuyenTiep
    protocol_version = 'HTTP/1.1'

    def log_message(self, *a):  # không ghi đường dẫn/thân ra stderr
        pass

    def _loi(self, ma: int, chu: str):
        b = json.dumps({'error': {'code': chu}}).encode()
        self.send_response(ma)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(b)))
        self.send_header('Connection', 'close')
        self.end_headers()
        self.wfile.write(b)
        self.close_connection = True

    def _xu(self, method: str):
        sv = self.server
        h = self.headers
        if h.get_all('Origin'):
            return self._loi(403, 'nguon_cam')
        if h.get_all('Host') != [f'127.0.0.1:{sv.cong}']:
            return self._loi(400, 'header_sai')
        auth = h.get_all('Authorization') or []
        if len(auth) != 1 or not hmac.compare_digest(auth[0].encode(), f'Bearer {sv.ma_phien}'.encode()):
            return self._loi(401, 'chua_xac_thuc')
        duong = self.path.split('?')[0]
        if (method, duong) not in DUONG_CHO_PHEP:
            return self._loi(404, 'khong_co')
        n = int(h.get('Content-Length') or 0)
        if n < 0 or n > THAN_TOI_DA:
            return self._loi(413, 'qua_lon')
        than = self.rfile.read(n) if n else None
        c = KetNoiXacMinh(sv.cong_dich, sv.cho_phep)
        try:
            try:
                c.connect()
            except (KhongXacMinh, OSError):
                return self._loi(502, 'cong_khong_xac_minh')
            token = sv.lay_token()
            c.request(method, duong, body=than, headers={'Authorization': f'Bearer {token}', 'Content-Type': 'application/json'})
            del token
            r = c.getresponse()
            self.send_response(r.status)
            for k in ('Content-Type', 'Cache-Control', 'Retry-After'):
                v = r.getheader(k)
                if v:
                    self.send_header(k, v)
            self.send_header('Transfer-Encoding', 'chunked')
            self.end_headers()
            while True:
                d = r.read1(65536)
                if not d:
                    break
                self.wfile.write(b'%x\r\n%s\r\n' % (len(d), d))
                self.wfile.flush()
            self.wfile.write(b'0\r\n\r\n')
        finally:
            c.close()

    def do_GET(self):
        self._xu('GET')

    def do_POST(self):
        self._xu('POST')

    def do_OPTIONS(self):
        self._loi(403, 'nguon_cam')


def _job_giet_con(p: subprocess.Popen) -> None:
    """Gắn tiến trình con vào Job Object có KILL_ON_JOB_CLOSE: trạm chết thì OpenCode chết theo,
    không còn khách nào gửi prompt tới cổng trạm đã đóng (mà tiến trình khác có thể chiếm)."""
    if sys.platform != 'win32':
        return

    class _BASIC(ctypes.Structure):
        _fields_ = [('a', ctypes.c_int64), ('b', ctypes.c_int64), ('LimitFlags', wt.DWORD), ('c', ctypes.c_size_t), ('d', ctypes.c_size_t),
                    ('e', wt.DWORD), ('f', ctypes.c_size_t), ('g', wt.DWORD), ('h', wt.DWORD)]

    class _EXT(ctypes.Structure):
        _fields_ = [('Basic', _BASIC), ('Io', ctypes.c_uint64 * 6), ('p1', ctypes.c_size_t), ('p2', ctypes.c_size_t), ('p3', ctypes.c_size_t), ('p4', ctypes.c_size_t)]

    _k32.CreateJobObjectW.restype = wt.HANDLE
    _k32.CreateJobObjectW.argtypes = [ctypes.c_void_p, wt.LPCWSTR]
    _k32.SetInformationJobObject.argtypes = [wt.HANDLE, ctypes.c_int, ctypes.c_void_p, wt.DWORD]
    _k32.AssignProcessToJobObject.argtypes = [wt.HANDLE, wt.HANDLE]
    job = _k32.CreateJobObjectW(None, None)
    info = _EXT()
    info.Basic.LimitFlags = 0x2000  # JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
    _k32.SetInformationJobObject(job, 9, ctypes.byref(info), ctypes.sizeof(info))
    _k32.AssignProcessToJobObject(job, wt.HANDLE(int(p._handle)))
    _job_giet_con.giu = job  # giữ handle tới khi tiến trình này thoát


def chay_opencode(lenh: list[str], *, cong: int = CONG_MAC_DINH, target: str = TARGET_MAC_DINH,
                  cho_phep: Iterable[str] | None = None, lay_token: Callable[[], str] | None = None) -> int:
    """Chạy OpenCode (hay lệnh bất kỳ) qua trạm chuyển tiếp. Biến PHIEN_CACHE_BASE_URL và PHIEN_CACHE_KEY
    CHỈ đặt cho tiến trình con. Cấu hình OpenCode: baseURL "{env:PHIEN_CACHE_BASE_URL}", apiKey "{env:PHIEN_CACHE_KEY}"."""
    tram = TramChuyenTiep(cong, lay_token or (lambda: doc_token(target)), cho_phep)
    t = threading.Thread(target=tram.serve_forever, daemon=True)
    t.start()
    env = dict(os.environ)
    env['PHIEN_CACHE_BASE_URL'] = f'http://127.0.0.1:{tram.cong}/v1'
    env['PHIEN_CACHE_KEY'] = tram.ma_phien
    try:
        p = subprocess.Popen(lenh, env=env)
        _job_giet_con(p)
        return p.wait()
    finally:
        tram.shutdown()
        tram.server_close()


def main(argv: list[str]) -> int:
    if len(argv) >= 2 and argv[0] == 'opencode' and '--' in argv:
        return chay_opencode(argv[argv.index('--') + 1:])
    if len(argv) >= 3 and argv[0] == 'hoi':
        kq = goi_model(argv[1], [{'role': 'user', 'content': argv[2]}])
        print(json.dumps(kq, ensure_ascii=False))
        return 0 if kq['status'] == 200 else 1
    print('Dùng: goi_cong.py hoi <nhà/model|chuoi:tên> "<câu hỏi>"  |  goi_cong.py opencode -- <lệnh opencode ...>')
    return 2


if __name__ == '__main__':
    try:
        sys.exit(main(sys.argv[1:]))
    except KhongXacMinh as e:
        print(f'KHÔNG GỬI: {e}', file=sys.stderr)
        sys.exit(3)
