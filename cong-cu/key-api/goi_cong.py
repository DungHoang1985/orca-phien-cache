"""Khách của cổng Key API (plugin Phiên & cache) cho script Python và OpenCode.

Giải điểm 6 của Codex (THIET-KE.md §6.2, "Xác minh đầu bên kia trên chính kết nối"):
  1. MỞ kết nối TCP tới 127.0.0.1:<cổng> trước, CHƯA ghi byte nào.
  2. Tra bảng TCP của Windows (GetExtendedTcpTable) theo ĐÚNG cặp 4 thành phần của kết nối vừa mở:
     dòng có local = 127.0.0.1:<cổng>, remote = 127.0.0.1:<cổng-khách>, trạng thái ESTABLISHED.
     Chủ của dòng đó là tiến trình đang giữ đầu bên kia của CHÍNH kết nối này.
  3. Mở handle tới tiến trình đó (giữ handle thì PID không bị tái dùng), kiểm:
     - đường dẫn tệp chạy là Orca đã cài hoặc runtime trong thư mục phiên bản do Orca khởi chạy
       (kiểm cả đường dẫn, SID, tuổi và trạng thái của cha trực tiếp);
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
import re
import secrets
import socket
import struct
import shutil
import subprocess
import sys
import threading
from typing import Callable, Iterable

CONG_MAC_DINH = 3101
TARGET_MAC_DINH = 'phien-cache-cong'
THAN_TOI_DA = 4 * 1024 * 1024


class KhongXacMinh(Exception):
    """Không xác minh được đầu bên kia của kết nối: KHÔNG gửi token, KHÔNG gửi prompt."""


def _thu_muc(csidl: int) -> str:
    """Thư mục Windows của tài khoản đang chạy, không lấy từ môi trường truyền vào."""
    buf = ctypes.create_unicode_buffer(260)
    if sys.platform != 'win32' or _shell.SHGetFolderPathW(None, csidl, None, 0, buf) != 0:
        return ''
    return buf.value


def orca_mac_dinh() -> list[str]:
    goc = _thu_muc(0x1c)  # CSIDL_LOCAL_APPDATA
    return [os.path.join(goc, 'Programs', 'orca', 'Orca.exe')] if goc else []


# ---------------- Win32 ----------------

if sys.platform == 'win32':
    _iphlp = ctypes.WinDLL('iphlpapi', use_last_error=True)
    _k32 = ctypes.WinDLL('kernel32', use_last_error=True)
    _adv = ctypes.WinDLL('advapi32', use_last_error=True)
    _shell = ctypes.WinDLL('shell32', use_last_error=True)
    _shell.SHGetFolderPathW.argtypes = [wt.HWND, ctypes.c_int, wt.HANDLE, wt.DWORD, wt.LPWSTR]
    _shell.SHGetFolderPathW.restype = wt.LONG
    _k32.GetDriveTypeW.argtypes = [wt.LPCWSTR]
    _k32.GetDriveTypeW.restype = wt.UINT
    _k32.GetProcessTimes.argtypes = [wt.HANDLE] + [ctypes.POINTER(wt.FILETIME)] * 4
    _k32.GetProcessTimes.restype = wt.BOOL
    _k32.WaitForSingleObject.argtypes = [wt.HANDLE, wt.DWORD]
    _k32.WaitForSingleObject.restype = wt.DWORD

    class _PROCESS_BASIC_INFORMATION(ctypes.Structure):
        _fields_ = [
            ('ExitStatus', wt.LONG), ('PebBaseAddress', ctypes.c_void_p),
            ('AffinityMask', ctypes.c_size_t), ('BasePriority', wt.LONG),
            ('UniqueProcessId', ctypes.c_size_t), ('InheritedFromUniqueProcessId', ctypes.c_size_t),
        ]

    _nt = ctypes.WinDLL('ntdll')
    _nt.NtQueryInformationProcess.argtypes = [
        wt.HANDLE, wt.ULONG, ctypes.POINTER(_PROCESS_BASIC_INFORMATION), wt.ULONG, ctypes.POINTER(wt.ULONG)]
    _nt.NtQueryInformationProcess.restype = wt.LONG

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
    """Chỉ nhận đường tuyệt đối trên ổ cố định, không cho liên kết đổi đích tin cậy."""
    p = os.path.normcase(p)
    if not re.match(r'^[a-z]:\\', p) or '..' in p.split('\\') or _k32.GetDriveTypeW(p[:3]) != 3:
        return ''
    try:
        dich = os.path.normcase(os.path.realpath(p, strict=True))
    except (OSError, ValueError):
        return ''
    # So với đường gốc, không giải cùng một junction ở cả hai vế rồi so hai đích.
    return p if dich == p else ''


def _dung_runtime(p: str) -> bool:
    """p đã qua _chuan. Chỉ nhận đúng một cấp phiên bản, ví dụ 1.4.315."""
    goc = _thu_muc(0x1a)  # CSIDL_APPDATA
    thu_muc, ten = os.path.split(p)
    bun, ban = os.path.split(thu_muc)
    return bool(goc and bun == os.path.join(os.path.normcase(goc), 'orca', 'runtime', 'bun-aot')
                and re.fullmatch(r'[0-9]+\.[0-9]+\.[0-9]+', ban)
                and ten == 'orca-runtime.exe')


def _pid_cha(h) -> int:
    info = _PROCESS_BASIC_INFORMATION()
    n = wt.ULONG()
    if (_nt.NtQueryInformationProcess(h, 0, ctypes.byref(info), ctypes.sizeof(info), ctypes.byref(n)) != 0
            or n.value != ctypes.sizeof(info)):
        return 0
    return info.InheritedFromUniqueProcessId


def _luc_tao(h) -> int:
    tao, thoat, nhan, dung = (wt.FILETIME() for _ in range(4))
    if not _k32.GetProcessTimes(h, ctypes.byref(tao), ctypes.byref(thoat), ctypes.byref(nhan), ctypes.byref(dung)):
        return 0
    return (tao.dwHighDateTime << 32) | tao.dwLowDateTime


def _cha_la_orca(h, orca: str) -> bool:
    pid = _pid_cha(h)
    if not pid:
        return False
    cha = _k32.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION | SYNCHRONIZE, False, pid)
    if not cha:
        return False
    try:
        # PID cha có thể đã cấp lại trước khi ta mở handle.
        return (0 < _luc_tao(cha) < _luc_tao(h)
                and _chuan(_duong_dan(cha) or '') == orca
                and _cung_tai_khoan(cha)
                and _k32.WaitForSingleObject(cha, 0) == 258)  # WAIT_TIMEOUT
    finally:
        _k32.CloseHandle(cha)


def _la_orca(h, cho_phep: Iterable[str]) -> bool:
    p = _chuan(_duong_dan(h) or '')
    if not p:
        return False
    ds = {_chuan(x) for x in cho_phep}
    if p in ds and os.path.basename(p) != 'orca-runtime.exe':
        return True
    if not _dung_runtime(p):
        return False
    # Danh sách riêng (ví dụ máy chủ thử) không tự động cho phép runtime.
    return any(orca in ds and _cha_la_orca(h, orca) for orca in map(os.path.normcase, orca_mac_dinh()))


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
        if not _la_orca(h, cho_phep):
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


def _theo_doi_khach(khach: socket.socket, len_cong: http.client.HTTPConnection, xong: threading.Event) -> None:
    import select
    while not xong.is_set():
        try:
            doc, _, loi = select.select([khach], [], [khach], 0.1)
            if loi:
                break
            if doc and khach.recv(1, socket.MSG_PEEK) == b'':
                break
        except OSError:
            break
    else:
        return
    if xong.is_set():
        return
    try:
        if len_cong.sock:
            len_cong.sock.shutdown(socket.SHUT_RDWR)
    except OSError:
        pass


class _XuLyTram(http.server.BaseHTTPRequestHandler):
    server: TramChuyenTiep
    protocol_version = 'HTTP/1.1'

    def log_message(self, *a):  # không ghi đường dẫn/thân ra stderr
        pass

    def _bo_than(self):
        """Đọc bỏ thân yêu cầu chưa đọc (trong trần) trước khi trả lỗi và đóng: đóng socket còn dữ liệu chưa đọc thì
        Windows gửi RST, khách không đọc được câu trả lời lỗi (thấy chập chờn khi máy tải nặng, 17/12/2026)."""
        if getattr(self, '_da_doc_than', False):
            return
        self._da_doc_than = True
        try:
            n = int(self.headers.get('Content-Length') or 0)
        except ValueError:
            return
        if 0 < n <= THAN_TOI_DA:
            try:
                self.rfile.read(n)
            except OSError:
                pass

    def _loi(self, ma: int, chu: str):
        self._bo_than()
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
        self._da_doc_than = True
        c = KetNoiXacMinh(sv.cong_dich, sv.cho_phep)
        try:
            try:
                c.connect()
            except (KhongXacMinh, OSError):
                return self._loi(502, 'cong_khong_xac_minh')
            token = sv.lay_token()
            c.request(method, duong, body=than, headers={'Authorization': f'Bearer {token}', 'Content-Type': 'application/json'})
            del token
            # Khách ngắt (Codex vòng 1, điểm 12): theo dõi socket khách song song; mất khách thì cắt ngay kết nối
            # lên cổng (cổng thấy `res close` và hủy lệnh gọi lên nhà cung cấp), kể cả khi đang chờ header hay
            # đang chờ giữa hai sự kiện SSE.
            xong = threading.Event()
            threading.Thread(target=_theo_doi_khach, args=(self.connection, c, xong), daemon=True).start()
            self._xong = xong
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
        except (OSError, http.client.HTTPException):
            self.close_connection = True  # khách hay cổng đã đóng: dừng lặng lẽ
        finally:
            x = getattr(self, '_xong', None)
            if x:
                x.set()
            c.close()

    def do_GET(self):
        self._xu('GET')

    def do_POST(self):
        self._xu('POST')

    def do_OPTIONS(self):
        self._loi(403, 'nguon_cam')


CREATE_SUSPENDED = 0x00000004
CREATE_NO_WINDOW = 0x08000000
JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE = 0x2000


class _BASIC(ctypes.Structure):
    _fields_ = [('PerProcessUserTimeLimit', ctypes.c_int64), ('PerJobUserTimeLimit', ctypes.c_int64), ('LimitFlags', wt.DWORD),
                ('MinimumWorkingSetSize', ctypes.c_size_t), ('MaximumWorkingSetSize', ctypes.c_size_t), ('ActiveProcessLimit', wt.DWORD),
                ('Affinity', ctypes.c_size_t), ('PriorityClass', wt.DWORD), ('SchedulingClass', wt.DWORD)]


class _EXT(ctypes.Structure):
    _fields_ = [('Basic', _BASIC), ('Io', ctypes.c_uint64 * 6), ('ProcessMemoryLimit', ctypes.c_size_t), ('JobMemoryLimit', ctypes.c_size_t),
                ('PeakProcessMemoryUsed', ctypes.c_size_t), ('PeakJobMemoryUsed', ctypes.c_size_t)]


if sys.platform == 'win32':
    _k32.CreateJobObjectW.restype = wt.HANDLE
    _k32.CreateJobObjectW.argtypes = [ctypes.c_void_p, wt.LPCWSTR]
    _k32.SetInformationJobObject.argtypes = [wt.HANDLE, ctypes.c_int, ctypes.c_void_p, wt.DWORD]
    _k32.SetInformationJobObject.restype = wt.BOOL
    _k32.AssignProcessToJobObject.argtypes = [wt.HANDLE, wt.HANDLE]
    _k32.AssignProcessToJobObject.restype = wt.BOOL
    _ntdll = ctypes.WinDLL('ntdll')
    _ntdll.NtResumeProcess.argtypes = [wt.HANDLE]
    _ntdll.NtResumeProcess.restype = ctypes.c_long


def _tao_job():
    """Tạo Job Object có KILL_ON_JOB_CLOSE; lỗi bất kỳ bước nào thì ném (không chạy OpenCode)."""
    job = _k32.CreateJobObjectW(None, None)
    if not job:
        raise KhongXacMinh('job_loi')
    info = _EXT()
    info.Basic.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
    if not _k32.SetInformationJobObject(job, 9, ctypes.byref(info), ctypes.sizeof(info)):
        _k32.CloseHandle(job)
        raise KhongXacMinh('job_loi')
    return job


def _gan_vao_job(job, hproc) -> bool:
    return bool(_k32.AssignProcessToJobObject(job, hproc))


def _chay_tiep(hproc) -> bool:
    return _ntdll.NtResumeProcess(hproc) == 0


def _chay_trong_job(lenh: list[str], env: dict) -> tuple[subprocess.Popen, object]:
    """Vòng đời OpenCode (Codex vòng 1, điểm 4): tạo và kiểm Job TRƯỚC; sinh tiến trình con ở trạng thái
    TẠM DỪNG; gán vào Job; chỉ cho chạy khi gán thành công. Lỗi thì hủy con, đóng handle, ném lỗi.
    Nhờ vậy tiến trình con (và mọi tiến trình cháu nó sinh ra) đều ở trong Job: trạm chết thì chết theo,
    không còn khách nào gửi prompt tới cổng trạm đã đóng (mà tiến trình khác có thể chiếm)."""
    job = _tao_job()
    try:
        p = subprocess.Popen(phan_giai_lenh(lenh, env), env=env, creationflags=CREATE_SUSPENDED)
    except BaseException:
        _k32.CloseHandle(job)
        raise
    h = wt.HANDLE(int(p._handle))
    if not _gan_vao_job(job, h) or not _chay_tiep(h):
        p.kill()
        p.wait()
        _k32.CloseHandle(job)
        raise KhongXacMinh('job_loi')
    return p, job


class KhongTimThayLenh(Exception):
    pass


def phan_giai_lenh(lenh: list[str], env: dict | None = None) -> list[str]:
    """Tìm chương trình như cửa sổ lệnh (PATH + PATHEXT). OpenCode cài bằng `npm i -g` trên Windows là `opencode.cmd`;
    `subprocess.Popen(['opencode'])` không tự tìm đuôi .cmd và ném FileNotFoundError (xác nhận hẹp PR #7, 18/12/2026).
    Trả đường dẫn đầy đủ: Windows chạy được tệp .cmd/.bat khi có đường dẫn đầy đủ."""
    if not lenh:
        raise KhongTimThayLenh('(trống)')
    duong = shutil.which(lenh[0], path=(env or os.environ).get('PATH'))
    if duong is None:
        raise KhongTimThayLenh(lenh[0])
    return [duong, *lenh[1:]]


def chay_opencode(lenh: list[str], *, cong: int = CONG_MAC_DINH, target: str = TARGET_MAC_DINH,
                  cho_phep: Iterable[str] | None = None, lay_token: Callable[[], str] | None = None) -> int:
    """Chạy OpenCode (hay lệnh bất kỳ) qua trạm chuyển tiếp. Biến PHIEN_CACHE_BASE_URL và PHIEN_CACHE_KEY
    CHỈ đặt cho tiến trình con. Cấu hình OpenCode: baseURL "{env:PHIEN_CACHE_BASE_URL}", apiKey "{env:PHIEN_CACHE_KEY}"."""
    if sys.platform != 'win32':
        raise KhongXacMinh('chi_ho_tro_windows')
    tram = TramChuyenTiep(cong, lay_token or (lambda: doc_token(target)), cho_phep)
    t = threading.Thread(target=tram.serve_forever, daemon=True)
    t.start()
    env = dict(os.environ)
    env['PHIEN_CACHE_BASE_URL'] = f'http://127.0.0.1:{tram.cong}/v1'
    env['PHIEN_CACHE_KEY'] = tram.ma_phien
    job = None
    try:
        p, job = _chay_trong_job(lenh, env)
        return p.wait()
    finally:
        tram.shutdown()
        tram.server_close()
        if job:
            _k32.CloseHandle(job)  # KILL_ON_JOB_CLOSE: tiến trình cháu còn sót cũng bị dừng


def tach_cong(argv: list[str]) -> tuple[int, list[str]] | None:
    """`--cong N` (đứng trước lệnh con) = cổng plugin đang nghe, theo Cài đặt «congKeyApi» (kiểm mù PR #8: bảng hiện
    đúng cổng nhưng lệnh luôn gọi 3101). Không có thì 3101. Sai dạng → None."""
    if argv[:1] != ['--cong']:
        return CONG_MAC_DINH, argv
    # 1–5 chữ số ASCII rồi mới đổi kiểu (`isdigit` nhận '²' hay chuỗi 4.500 chữ số: int() ném ValueError — xác nhận hẹp PR #8).
    if len(argv) < 2 or not re.fullmatch(r'[0-9]{1,5}', argv[1], re.ASCII) or not 1 <= int(argv[1]) <= 65535:
        return None
    return int(argv[1]), argv[2:]


def dat_utf8(*luong) -> None:
    """Đổi luồng ra (mặc định stdout, stderr) sang UTF-8, ký tự không mã hóa được thì thay thế. Console/ống Windows mặc định
    cp1252, và `python -I` bỏ qua PYTHONIOENCODING: in tiếng Việt từng chết UnicodeEncodeError (Thủy Còi thử 20/12/2026)."""
    for l in luong or (sys.stdout, sys.stderr):
        doi = getattr(l, 'reconfigure', None)
        if doi is not None:
            doi(encoding='utf-8', errors='replace')


def main(argv: list[str]) -> int:
    t = tach_cong(argv)
    if t is None:
        print('Số cổng sau --cong phải là số từ 1 đến 65535 (xem thẻ «Nâng cao», mục «Đường nội bộ cho OpenCode» trên bảng Key API).', file=sys.stderr)
        return 2
    cong, argv = t
    if len(argv) >= 2 and argv[0] == 'opencode' and '--' in argv:
        return chay_opencode(argv[argv.index('--') + 1:], cong=cong)
    if len(argv) >= 3 and argv[0] == 'hoi':
        kq = goi_model(argv[1], [{'role': 'user', 'content': argv[2]}], cong=cong)
        print(json.dumps(kq, ensure_ascii=False))
        return 0 if kq['status'] == 200 else 1
    print('Dùng: goi_cong.py [--cong <số>] hoi <nhà/model|chuoi:tên> "<câu hỏi>"  |  goi_cong.py [--cong <số>] opencode -- <lệnh opencode ...>')
    return 2


if __name__ == '__main__':
    dat_utf8()
    try:
        sys.exit(main(sys.argv[1:]))
    except KhongXacMinh as e:
        print(f'KHÔNG GỬI: {e}', file=sys.stderr)
        sys.exit(3)
    except KhongTimThayLenh as e:
        print(f'Không tìm thấy lệnh «{e}». Cài OpenCode (vd. npm i -g opencode-ai) rồi mở cửa sổ lệnh mới, hoặc ghi đường dẫn đầy đủ sau dấu --.', file=sys.stderr)
        sys.exit(4)
