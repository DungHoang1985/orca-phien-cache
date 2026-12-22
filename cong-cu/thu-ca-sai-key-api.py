"""Ca cố ý sai của Key API (THIET-KE.md §5.3, §6.2–6.6, §7, §8.2, §9 và điểm 6).
Mỗi ca chạy trên BẢN SAO TẠM (không sửa thư mục dùng chung), đổi đúng một đoạn mã, rồi chạy phép thử:
  - ca plugin: `orca plugin test <bản sao>/src/key-api` (và src/hoan-thien.test.ts cho ca đồ thị nhập);
  - ca py: `python -I test_goi_cong.py` trong bản sao của cong-cu/key-api.
Ca nào vẫn ĐẠT là phép kiểm hở ("HỞ"); không thấy đoạn cần đổi thì "CA HỎNG" (mã đã đổi mà ca chưa sửa theo).
Dùng: python -I cong-cu/thu-ca-sai-key-api.py [tên-ca-chứa-chuỗi] [--nhom i/n] [--kiem-doan] [--liet-ke]
Chạy trọn bộ theo NHÓM NHỎ, mỗi nhóm một lượt qua `cho_may.py --nhe` (không khóa máy 126 ca một lượt).
"""
from __future__ import annotations

import argparse
import ast
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time

GOC = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PLUGIN = os.path.join(GOC, 'plugin')
PY = os.path.join(GOC, 'cong-cu', 'key-api')
K = 'src/key-api/'

# (tên, loại, tệp, đoạn cũ, đoạn mới)
CA: list[tuple] = [
    # §5 kho key
    ('protection: bỏ nhánh thiếu phương thức', 'plugin', K + 'kho-key.ts',
     "if (!this.host.has('secrets.protection')) return (this.baoVe = { ok: false, lyDo: 'thieu_api' })\n", ''),
    ('protection: bỏ nhánh status', 'plugin', K + 'kho-key.ts',
     "(r as { status?: unknown }).status !== 'os-keyring'", 'false'),
    ('bỏ lọc contributionId', 'plugin', K + 'worker-key.ts',
     'if (ctx?.panel?.contributionId !== PANEL_KEY) throw new LoiQuyen()', ''),
    ('panel gọi secrets.get', 'plugin', K + 'panel.tsx',
     'async function tai(): Promise<void> {', "async function tai(): Promise<void> {\n  void (await import('orca')).host.call('secrets.get', { key: 'x' })"),
    ('panel giữ giá trị ô key khi lỗi', 'plugin', K + 'panel.tsx',
     "  // Xóa ô nhập NGAY, cả khi thêm thất bại.\n  set(khoaNhap, '')\n", ''),
    ('panel nhập node:fs', 'plugin', K + 'panel.tsx', "import './giao-thuc'\n", "import './giao-thuc'\nimport 'node:fs'\n"),
    ('maskKey lộ 4 ký tự đầu (bản gốc)', 'plugin', K + 'che.ts', "return '…' + key.slice(-4)", "return key.slice(0, 4) + '...' + key.slice(-4)"),
    ('handler trả e.message', 'plugin', K + 'worker-key.ts',
     "        else {\n          log(`[key] ${ten} loi_noi_bo`)\n          ra = { ok: false, ma: 'loi_noi_bo' } as O\n        }",
     "        else ra = { ok: false, ma: String((e as Error).message) } as O"),
    ('đổi token không bỏ token cũ', 'plugin', K + 'kho-key.ts', '        this.tk = t\n        return { ok: true }', '        this.tk = this.tk ?? t\n        return { ok: true }'),
    # §6.2 cửa vào
    ('nghe 0.0.0.0', 'plugin', K + 'cong.ts', "s.listen(this.cfg.cong, '127.0.0.1'", "s.listen(this.cfg.cong, '0.0.0.0'"),
    ('bỏ kiểm Host', 'plugin', K + 'cong.ts', "    if (host[0] !== `127.0.0.1:${p}` && host[0] !== `localhost:${p}`) return 'header_sai'\n", ''),
    ('bỏ kiểm Origin', 'plugin', K + 'cong.ts', "    if (this.soHeader(req, 'origin').length > 0) return 'nguon_cam'\n", ''),
    ('chỉ đọc Content-Length', 'plugin', K + 'cong.ts', '        n += d.length\n', "        n = Number(req.headers['content-length'] ?? 0)\n"),
    ('bật dò cổng khi bận', 'plugin', K + 'cong.ts',
     "        this.server = null\n        loi(new Error(this.loiNghe))",
     "        this.server = null\n        s.listen(0, '127.0.0.1', () => { this.server = s; this.loiNghe = null; ok() })"),
    ('miễn token cho /v1/models', 'plugin', K + 'cong.ts', '    const token = this.nguon.token()\n', "    if (req.url === '/v1/models') return null\n    const token = this.nguon.token()\n"),
    ('thêm lại route xac-thuc miễn token', 'plugin', K + 'cong.ts',
     "  'GET /v1/models': (c, req, res) => {", "  'GET /v1/phien-cache/xac-thuc': (c, req, res) => c.dsModel(res),\n  'GET /v1/models': (c, req, res) => {"),
    # §6.3
    ('mặc định bật dự phòng', 'plugin', K + 'cong.ts', '...(c.nhomDuPhong ?? [])', "...(c.nhomDuPhong ?? (['groq', 'cerebras', 'mistral', 'openrouter', 'google', 'nvidia'] as IdNha[]))"),
    ('model lạ lùi về chuỗi mặc định', 'plugin', K + 'cong.ts',
     "if (typeof modelKhach !== 'string' || !models.has(modelKhach)) return null", "if (typeof modelKhach !== 'string' || !models.has(modelKhach)) return this.ungVien('chuoi:mac-dinh')"),
    ('không lọc theo nhóm dự phòng', 'plugin', K + 'cong.ts', ' || !nhaChoPhep.has(d.nha)', ''),
    # §6.4
    ('chuyển byte SSE nguyên văn', 'plugin', K + 'cong.ts', '        dem = Buffer.concat([dem, Buffer.from(doc.value.buffer, doc.value.byteOffset, doc.value.byteLength)])\n', '        res.write(doc.value)\n        continue\n'),
    ('bỏ lớp che mảnh (trả nguyên chuỗi)', 'plugin', K + 'che.ts', '    return this.manh.size ? cheDoan(s, this.manh) : s', '    return s'),
    ('chép id của nhà', 'plugin', K + 'dung-lai.ts', '      id: this.id,\n      object: cheDo', '      id: (obj as any).id ?? this.id,\n      object: cheDo'),
    ('chép model của nhà', 'plugin', K + 'dung-lai.ts', '      model: this.model,\n      choices', '      model: (obj as any).model ?? this.model,\n      choices'),
    ('chép nguyên usage', 'plugin', K + 'dung-lai.ts', '        if (Object.keys(out).length) ra.usage = out', '        ra.usage = u'),
    ('chép header của nhà', 'plugin', K + 'cong.ts',
     "    this.dauHeader(res, 200, 'application/json', u.key.nha)\n    res.end(JSON.stringify(out))",
     "    this.dauHeader(res, 200, 'application/json', u.key.nha, Object.fromEntries(r.headers))\n    res.end(JSON.stringify(out))"),
    ('không giữ đuôi giữa hai sự kiện SSE', 'plugin', K + 'che.ts', '    const n = MANH - 1\n', '    const n = 0\n'),
    ('chạy PATTERNS trên nội dung trả khách', 'plugin', K + 'dung-lai.ts', "this.cheLuong(k).day(x) : this.che.che(x)", "this.cheLuong(k).day(x) : this.che.day(x)"),
    ('usage không kiểm kiểu', 'plugin', K + 'dung-lai.ts', 'if (soNguyenTrong(u[k], 0, SO_TOI_DA)) out[k] = u[k] as number', 'if (u[k] !== undefined) out[k] = u[k] as number'),
    ('lưu header hạn mức thô', 'plugin', K + 'loi.ts', r"return /^\d{1,12}$/.test(t) ? Number(t) : undefined", 'return t ? Number(t) : undefined'),
    # §6.5
    ("redirect: 'follow'", 'plugin', K + 'goi-ra.ts', "        redirect: 'manual',\n", "        redirect: 'follow',\n"),
    ('bỏ kiểm danh sách đích', 'plugin', K + 'goi-ra.ts', "    if (!trongDanhSach(url, dichChoPhep())) throw new LoiGoiRa('dich_cam')\n", ''),
    ('thêm một fetch trực tiếp', 'plugin', K + 'cong.ts', 'export class Cong {', "void (async () => { try { await fetch('http://127.0.0.1:9/') } catch {} })\nexport class Cong {"),
    # §6.6
    ('bỏ bỏ-trùng ứng viên', 'plugin', K + 'cong.ts', '        if (da.has(k)) continue\n', ''),
    ('bỏ trần 8 lần gọi', 'plugin', K + 'cong.ts', '      if (dem >= this.cfg.toiDaLanGoi) break\n', ''),
    ('coi 403 như 429', 'plugin', K + 'loi.ts', "  if (isModelForbidden(err)) return { ma: 'key_hong', phamVi: 'cap', ...loiKey }\n", "  if (isModelForbidden(err)) return { ma: 'nha_429', phamVi: 'cap', denLuc: now, thuTiep: true }\n"),
    ('không kiểm nghỉ trước khi gọi', 'plugin', K + 'cong.ts', '      if (den) {\n        const lyDoNghi', '      if (false) {\n        const lyDoNghi'),
    ('thử tiếp sau khi quá giờ', 'plugin', K + 'cong.ts',
     "      if (ctl.signal.aborted) throw new LoiLuot(lyDo() === 'khach_ngat' ? 'khach_ngat' : 'khong_ro_ket_qua', u.key.nha)\n      if (e instanceof LoiGoiRa",
     "      if (ctl.signal.aborted && lyDo() === 'khach_ngat') throw new LoiLuot('khach_ngat', u.key.nha)\n      if (ctl.signal.aborted) return { ma: 'nha_5xx', status: 0, thuTiep: true }\n      if (e instanceof LoiGoiRa"),
    ('mỗi nhà một đồng hồ', 'plugin', K + 'cong.ts',
     '      const kq = await this.goiMot(u, yc, stream, modelKhach, ctl, lyDo, res, hetGio)',
     '      const c2 = new AbortController()\n      this.huyHen(hetGio)\n      const h2 = this.henGio(() => c2.abort(), this.cfg.hanGioMs)\n      const kq = await this.goiMot(u, yc, stream, modelKhach, c2, lyDo, res, h2)'),
    ('bỏ giới hạn đồng thời', 'plugin', K + 'cong.ts', "      if (this.dongThoi >= this.cfg.dongThoiTong) throw new LoiLuot('cong_ban', u.key.nha)\n", ''),
    ('hủy theo req close không kiểm req.complete', 'plugin', K + 'cong.ts', '    if (!req.complete) ngat()', '    ngat()'),
    ('không nối res close với abort', 'plugin', K + 'cong.ts', "  res.on('close', () => {\n    if (!res.writableFinished) ngat()\n  })", "  res.on('close', () => {})"),
    ('coi mọi close là ngắt', 'plugin', K + 'cong.ts', '    if (!res.writableFinished) ngat()', '    ngat()'),
    # Ba lớp chặn chồng nhau (req close, res close, tín hiệu hủy trong lúc đọc thân): ca sai đúng nghĩa
    # là KHÔNG phát hiện ngắt trong lúc nhận thân và coi `close` là hết thân.
    ('chỉ kiểm ngắt sau khi đọc xong thân', 'plugin', K + 'cong.ts', [
        ("  req.on('close', () => {\n    if (!req.complete) ngat()\n  })\n", ''),
        ("  res.on('close', () => {\n    if (!res.writableFinished) ngat()\n  })\n", ''),
        ("      req.on('error', () => ket(null))\n      sig.addEventListener('abort', () => ket(null), { once: true })\n",
         "      req.on('close', () => ket(Buffer.concat(phan)))\n"),
    ], ''),
    ('cho xoay sau byte đầu', 'plugin', K + 'cong.ts',
     "        else await this.traDayDu(r, u, modelKhach, ctl, lyDo, res, hetGio)\n      } finally {\n        tha()\n      }\n      return 'xong'",
     "        else await this.traDayDu(r, u, modelKhach, ctl, lyDo, res, hetGio)\n      } finally {\n        tha()\n      }\n      return stream ? { ma: 'nha_5xx', status: 500, thuTiep: true } : 'xong'"),
    ('không kiểm ngân sách', 'plugin', K + 'cong.ts', '      if (t.luot >= ns.key || (this.st.theoNha[u.key.nha] ?? 0) >= ns.nha || this.st.tong >= ns.tong) {', '      if (false) {'),
    ('bỏ kiểm 90%', 'plugin', K + 'cong.ts', '    for (const c of this.hanMucCua(u.key)) if (c.datLaiLuc > now && cham90(c)) den = Math.max(den, c.datLaiLuc)\n', ''),
    ('ngưỡng > 90% thay vì ≥', 'plugin', K + 'loi.ts', '(c.limit - c.remaining) * 10 >= c.limit * 9', '(c.limit - c.remaining) * 10 > c.limit * 9'),
    ('dong() không đóng máy chủ', 'plugin', K + 'cong.ts', '      s.close(() => ok())\n      s.closeAllConnections()', '      ok()'),
    # §8 khuyến mại
    ('tải không kiểm công tắc', 'plugin', K + 'khuyen-mai.ts', "    if (!(await this.batTai())) return { ok: false, ma: 'tat' }\n", ''),
    ('gọi URL lấy từ mô tả video', 'plugin', K + 'khuyen-mai.ts',
     '    if (rss !== null) moi.push(...docRss(rss))', "    if (rss !== null) moi.push(...docRss(rss))\n    for (const t of rss ? docRss(rss) : []) for (const d of t.tenMien) await this.tai('https://' + d)"),
    ('so khớp endsWith không dấu chấm', 'plugin', K + 'km-loc.ts', "host === d || host.endsWith('.' + d)", 'host.endsWith(d)'),
    ('bỏ kiểm thông tin đăng nhập', 'plugin', K + 'km-loc.ts', "  if (dangNhap) return { mau: 'do', lyDo: 'co_thong_tin_dang_nhap', moDuoc: false, host }\n", ''),
    ('bỏ kiểm giao thức', 'plugin', K + 'km-loc.ts', "  if (!https) return { mau: 'vang', lyDo: 'khong_https', moDuoc: false, host }\n", ''),
    ('đọc YAML từng dòng đơn', 'plugin', K + 'km-loc.ts', r'const dau = /^-\s+(.*)$/.exec(dong)', r'const dau = /^-?\s*(.*)$/.exec(dong)'),
    ('bỏ checked_on', 'plugin', K + 'km-loc.ts', '    const conHan = Number.isFinite(t) && now - t <= WATCH_HAN_MS', '    const conHan = true'),
    ('không nạp bản nền', 'plugin', K + 'km-loc.ts', 'new Set<string>([...BLOCKLIST_NEN, ', 'new Set<string>(['),
    ('nhận bản mới khi có mục hỏng', 'plugin', K + 'km-loc.ts', "    if (!tenMienHopLe(m.domain)) return { ok: false, lyDo: 'muc_hong' }", '    if (!tenMienHopLe(m.domain)) continue'),
    ('coi 0 mục là hợp lệ', 'plugin', K + 'km-loc.ts', "  if (muc.length < 1) return { ok: false, lyDo: 'rong' }\n", ''),
    ('thay hẳn tập chặn bằng bản mới', 'plugin', K + 'km-loc.ts', '  const tungChan = { ...st.tungChan }', '  const tungChan: Record<string, number> = {}'),
    ('bỏ kiểm số mục giảm', 'plugin', K + 'km-loc.ts', "  if (!ep && soMucTot && ds.length < soMucTot * (1 - GIAM_TOI_DA)) return { ok: false, lyDo: 'giam_qua_20' }\n", ''),
    ('bỏ kiểm tuổi bản tốt', 'plugin', K + 'km-loc.ts', ' && now - st.banTot.luc <= TUOI_TOI_DA_MS', ''),
    ('bảng dùng màu đã lưu (không xét lại lúc bấm)', 'plugin', K + 'panel.tsx',
     '  const kq = xepMau(url, read(locAtom) ?? trangThaiLocRong(), dongHoBang.now())', "  const kq = { moDuoc: true, host: null, lyDo: '' } as ReturnType<typeof xepMau>"),
    ('gọi openExternal lúc nạp', 'plugin', K + 'panel.tsx', '  void tai()\n}', "  void tai()\n  void shell.openExternal('https://openrouter.ai/keys').catch(() => {})\n}"),
    # §9 ghi công
    ('xóa một dòng ghi công', 'plugin', K + 'che.ts', '// PATTERNS chép/chỉnh từ FreeLLMAPI (MIT, © 2026 Tashfeen Ahmed), server/src/lib/log-redaction.ts@294c23f (dòng 31–84).\n', ''),
    # JSON thuần (lỗi lặp lại 2 lần)
    ('bảng gọi plugin.request thẳng', 'plugin', K + 'panel.tsx', "await yeuCau('key.them'", "await plugin.request('key.them'"),
    # Điểm 6: script Python và OpenCode
    ('py runtime: bỏ hỗ trợ worker', 'py', 'goi_cong.py',
     "if not _dung_runtime(p):", "if True:"),
    ('py runtime: bỏ gốc của tài khoản', 'py', 'goi_cong.py',
     "bun == os.path.join(os.path.normcase(goc), 'orca', 'runtime', 'bun-aot')", "bool(bun)"),
    ('py runtime: nhận tên có đuôi thừa', 'py', 'goi_cong.py',
     "and ten == 'orca-runtime.exe'", "and ten.startswith('orca-runtime.exe')"),
    ('py runtime: nhận mọi phiên bản', 'py', 'goi_cong.py',
     "and re.fullmatch(r'[0-9]+\\.[0-9]+\\.[0-9]+', ban)", "and bool(ban)"),
    ('py runtime: rút gọn trước khi kiểm hai chấm', 'py', 'goi_cong.py',
     "    p = os.path.normcase(p)", "    p = os.path.normcase(os.path.normpath(p))"),
    ('py runtime: bỏ kiểm đích junction', 'py', 'goi_cong.py',
     "return p if dich == p else ''", "return p"),
    ('py runtime: nhận ổ mạng', 'py', 'goi_cong.py',
     " or _k32.GetDriveTypeW(p[:3]) != 3", ""),
    ('py runtime: bỏ kiểm đường dẫn cha', 'py', 'goi_cong.py',
     "and _chuan(_duong_dan(cha) or '') == orca", "and True"),
    ('py runtime: bỏ kiểm SID cha', 'py', 'goi_cong.py',
     "and _cung_tai_khoan(cha)", "and True"),
    ('py runtime: bỏ kiểm SID con', 'py', 'goi_cong.py',
     "if not _cung_tai_khoan(h):", "if False:"),
    ('py runtime: bỏ kiểm thời điểm tạo', 'py', 'goi_cong.py',
     "0 < _luc_tao(cha) < _luc_tao(h)", "True"),
    ('py runtime: nhận cha đã thoát', 'py', 'goi_cong.py',
     "and _k32.WaitForSingleObject(cha, 0) == 258", "and True"),
    ('py: bỏ bước xác minh trên kết nối', 'py', 'goi_cong.py',
     '            self.pid_da_xac_minh = xac_minh_ket_noi(s, self.cho_phep)', '            self.pid_da_xac_minh = None'),
    ('py: tra tiến trình nghe cổng TRƯỚC rồi mới kết nối (cách cũ)', 'py', 'goi_cong.py',
     "            if self._truoc_ket_noi:\n                self._truoc_ket_noi()\n            s.connect(('127.0.0.1', self.port))\n            self.pid_da_xac_minh = xac_minh_ket_noi(s, self.cho_phep)",
     "            pid = nguoi_dang_nghe(self.port)\n            h = _k32.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, False, pid or 0)\n            ok = bool(h) and _chuan(_duong_dan(h) or '') in {_chuan(x) for x in self.cho_phep}\n            if h:\n                _k32.CloseHandle(h)\n            if not ok:\n                raise KhongXacMinh('khong_phai_orca')\n            if self._truoc_ket_noi:\n                self._truoc_ket_noi()\n            s.connect(('127.0.0.1', self.port))"),
    ('py: lưu kết quả tra từ lần trước', 'py', 'goi_cong.py',
     '            self.pid_da_xac_minh = xac_minh_ket_noi(s, self.cho_phep)',
     "            k = '_NHO_%d' % self.port\n            if k not in globals():\n                globals()[k] = xac_minh_ket_noi(s, self.cho_phep)\n            self.pid_da_xac_minh = globals()[k]"),
    ('py: trạm OpenCode không xác minh kết nối tới cổng', 'py', 'goi_cong.py',
     '                c.connect()\n            except (KhongXacMinh, OSError):',
     "                c.sock = socket.create_connection(('127.0.0.1', sv.cong_dich))\n            except (KhongXacMinh, OSError):"),
    ('py: trạm nhận mọi mã phiên', 'py', 'goi_cong.py',
     "        if len(auth) != 1 or not hmac.compare_digest(auth[0].encode(), f'Bearer {sv.ma_phien}'.encode()):", '        if False:'),
    # ---------- Codex kiểm mù vòng 1 (PR #6 tại 1c43bc6e) ----------
    ('v1-1: nhận dự án chứa mảnh key', 'plugin', K + 'kho-key.ts',
     "    if (typeof o.duAn === 'string' && o.duAn && giongBiMat(o.duAn, o.khoa, this.che)) return { ok: false, ma: 'du_an_giong_key' }\n", ''),
    ('v1-1: nhận tên model chứa mảnh key', 'plugin', K + 'worker-key.ts', "    if (!sach(i.dich)) return { ok: false, ma: 'model_giong_key' }\n", ''),
    ('v1-1: không dọn dữ liệu cũ khi nạp đủ', 'plugin', K + 'kho-key.ts', '      if (await donCu(', '      if (false && await donCu('),
    ('v1-2: nhận delta sau finish_reason', 'plugin', K + 'dung-lai.ts', '        if (this.daKetThuc.has(idx)) {', '        if (false) {'),
    # Hàng đợi tuần tự + kiểm thế hệ là hai lớp; ca sai đúng nghĩa bỏ cả hai cho lệnh Đổi.
    ('v1-3: đổi token ghi đè thu hồi', 'plugin', K + 'kho-key.ts', [
        ("    return this.xepHang(() =>\n", "    return ((f: () => Promise<{ ok: boolean; ma?: string }>) => f())(() =>\n"),
        ("        if (theHe !== this.theHe) return { ok: false, ma: 'da_thu_hoi' }\n        this.tk = t", "        this.tk = t"),
    ], ''),
    ('v1-3: thu hồi không khóa ngay', 'plugin', K + 'kho-key.ts', '    this.theHe++\n    this.tk = null\n    return this.xepHang(', '    return this.xepHang('),
    ('py v1-4: gán Job lỗi vẫn cho chạy', 'py', 'goi_cong.py', '    if not _gan_vao_job(job, h) or not _chay_tiep(h):', '    _gan_vao_job(job, h)\n    _chay_tiep(h)\n    if False:'),
    ('py v1-4: sinh tiến trình con không tạm dừng', 'py', 'goi_cong.py', 'creationflags=CREATE_SUSPENDED)', 'creationflags=0)'),
    ('n27-1: lượt bị từ chối sau cùng che lỗi tự hết', 'plugin', K + 'cong.ts', '      if (con) ({ ma: maCuoi, nha: nhaCuoi, goi: goiCuoi, thuLai: thuLaiCuoi } = con)', '      void con'),
    ('n27-5: tự hết che key đã bị từ chối', 'plugin', K + 'cong.ts', '.find(({ goi }) => chuaBiTuChoi(`k:${goi.key.id}`) && chuaBiTuChoi(`p:${goi.key.id}|${goi.model}`))', '.find(() => true)'),
    ('n27-6: lượt tự hết không mang theo nhà và ứng viên', 'plugin', K + 'cong.ts', '({ ma: maCuoi, nha: nhaCuoi, goi: goiCuoi, thuLai: thuLaiCuoi } = con)', '({ ma: maCuoi, thuLai: thuLaiCuoi } = con)'),
    ('n27-7: đã đỏ vẫn gắn cờ chờ thử lại', 'plugin', K + 'cong.ts', 'return !this.hetMoiModel402(id, nha) && ds.length', 'return ds.length'),
    ('n27-8: bảng để cờ chờ thử lại hạ câu tổng đỏ', 'plugin', K + 'panel.tsx', '!d.nghiDen && !d.hetMoiModel402 && (d.choModel402 ||', '!d.nghiDen && (d.choModel402 ||'),
    ('n27-9: worker hỏi cờ chờ thử lại sai key', 'plugin', K + 'worker-key.ts', 'st.cong?.choModel402(m.id, m.nha)', "st.cong?.choModel402('sai', m.nha)"),
    ('n27-2: model đã hết nghỉ vẫn báo đỏ', 'plugin', K + 'cong.ts', 'ds.every((m) => m.doiTien && m.nghi)', 'ds.every((m) => m.doiTien)'),
    ('n27-3: bảng bỏ cờ chờ thử lại', 'plugin', K + 'panel.tsx', '  if (d.choModel402) return {', '  if (false) return {'),
    ('n27-4: worker không đưa cờ chờ thử lại', 'plugin', K + 'worker-key.ts', 'choModel402: !!st.cong?.choModel402(m.id, m.nha),', 'choModel402: false,'),
    ('v1-5: tắt plugin không lưu lần cuối', 'plugin', K + 'worker-key.ts', '  await st.dongVaLuu()\n  st.cong = null\n}', '  await st.cong?.dong()\n  st.cong = null\n}'),
    ('v1-5: đổi cổng không lưu trước khi nạp lại', 'plugin', K + 'worker-key.ts', '      await dongVaLuu()\n      if (st.dangChay) await taoCong()', '      await st.cong?.dong()\n      st.cong = null\n      if (st.dangChay) await taoCong()'),
    # v1-6 «xóa lỗi vẫn bỏ metadata» đã bỏ 18/12/2026: đoạn cần đổi không còn từ lần sửa Duet NHẸ 2; `xh-9l` phủ đúng ý đó.
    ('v1-7: gửi header SSE ngay khi có 2xx', 'plugin', K + 'cong.ts',
     "    if (!reader) return guiLoi('nha_tra_sai_dinh_dang')\n    let dem: Buffer", "    if (!reader) return guiLoi('nha_tra_sai_dinh_dang')\n    batDau()\n    let dem: Buffer"),
    ('v1-8: không kiểm cỡ sự kiện hoàn chỉnh theo byte', 'plugin', K + 'cong.ts', "          if (rg.i > SU_KIEN_TOI_DA) return guiLoi('nha_tra_sai_dinh_dang')\n", ''),
    ('v1-9: luồng bị cắt coi là xong', 'plugin', K + 'cong.ts', "      if (luot.chuaXong) return guiLoi('khong_ro_ket_qua')\n", ''),
    # Lỗi xác thực (401/402/403) luôn đi qua `nghiLoiKey` (loi.ts: phạm vi 'key' luôn kèm `luyThua`), không qua nhánh
    # 'key' của `nghiPhamVi`: ca cũ đổi dòng không bao giờ chạy nên HỞ (CI 20/12/2026). Đổi đúng chỗ đặt nghỉ.
    ('v1-10: lỗi xác thực lan sang cả dự án', 'plugin', K + 'cong.ts',
     "    const khoa = phamVi === 'cap' ? `p:${key.id}|${model}` : `k:${key.id}`", "    const khoa = phamVi === 'cap' ? `p:${key.id}|${model}` : (this.khoaNhom(key) ?? `k:${key.id}`)"),
    ('v1-10: hạn mức đo được không tính chung theo dự án', 'plugin', K + 'cong.ts',
     '    return nhom ? (this.st.hanMucNhom?.[nhom] ?? []) : this.tk(key.id).hanMuc', '    return this.tk(key.id).hanMuc'),
    ('v1-10: 429 theo phút không tính chung theo dự án', 'plugin', K + 'cong.ts',
     '    else this.datNghi(nhom ? `np:${nhom}|${model}` : `p:${key.id}|${model}`, den, ma)', '    else this.datNghi(`p:${key.id}|${model}`, den, ma)'),
    ('v1-11: thử tiếp sau HTTP 400', 'plugin', K + 'cong.ts', 'thuTiep: qd.thuTiep, hienThi', 'thuTiep: true, hienThi'),
    ('py v1-12: trạm không theo dõi khách ngắt', 'py', 'goi_cong.py',
     '            threading.Thread(target=_theo_doi_khach, args=(self.connection, c, xong), daemon=True).start()\n', ''),
    ('v1-13: bảng không thêm được đích vào chuỗi', 'plugin', K + 'panel.tsx', 'datChuoi(ten, [...c.dich, chonHopLe(read(themDichNhap)[ten], conLai)]', 'datChuoi(ten, c.dich'),
    ('v1-13: bảng không gửi ngân sách', 'plugin', K + 'panel.tsx', "            await lenh(yeuCau('cong.nganSach', kq), 'Đã lưu ngân sách.')", '            void kq'),
    ('v1-14: tắt plugin không hủy tác vụ mạng', 'plugin', K + 'worker-key.ts', '  st.song.abort()\n', ''),
    ('v1-14: tải tin không dừng khi tắt', 'plugin', K + 'khuyen-mai.ts', [
        ('    if (this.song?.aborted) throw new DaTat()\n    const ctl', '    const ctl'),
        ('      if (this.song?.aborted) throw new DaTat()\n      this.log(', '      this.log('),
    ], ''),
    # Thay bằng `pass` đúng thụt lề: xóa trơn dòng duy nhất trong `finally:` là lỗi thụt lề, ca không đo được gì (CI 20/12/2026).
    ('py v1-15: máy giả không dọn tệp', 'py', 'test_goi_cong.py', '            self._thu_muc.cleanup()\n', '            pass\n'),
    # ---------- Codex xác nhận hẹp vòng 1 (PR #6 tại 19b8f799) ----------
    # Codex xác nhận hẹp lần 2 (351ffe13), NẶNG 1: km.kiem ghi lại bản đọc trước khi tải.
    ('xh-1b: km.kiem áp lên bản đọc trước khi tải', 'plugin', K + 'khuyen-mai.ts',
     [('    const bl = await this.tai(KM_URL.blocklist)\n', '    const cu0 = await this.loc()\n    const bl = await this.tai(KM_URL.blocklist)\n'),
      ('const st = await this.capNhatLoc((cu) => {', 'const st = await this.capNhatLoc((_cu) => {\n      const cu = cu0')], ''),
    ('xh-1c: hàng đợi ghi của KhuyenMai không tuần tự', 'plugin', K + 'khuyen-mai.ts', 'const viec = this.hangGhi.then(f)', 'const viec = Promise.resolve().then(f)'),
    # Thủy Còi giao thêm sau phản biện 70a26208: kho-key và km.tin / km.chup.
    ('xh-7c: km.tin cập nhật ngoài hàng đợi', 'plugin', K + 'khuyen-mai.ts', 'return this.xepHang(async () => {\n      const moi = fn(await this.tin())', 'return (async (f: () => Promise<void>) => f())(async () => {\n      const moi = fn(await this.tin())'),
    ('xh-7d: km.chup ghi lại cả bản chụp đọc trước khi tải', 'plugin', K + 'khuyen-mai.ts', 'await this.capNhatChup(chupMoi)', 'await this.capNhatChup({ ...chup, ...chupMoi })'),
    # Lọc goChan ở km.ds là lớp thứ hai (danh sách đã lọc khi lưu/thêm key): bỏ riêng lớp đó thì phép thử vẫn đạt, nên không có ca riêng.
    # Lần 5 (NGUYEN-NHAN-GOC.md, sau Codex xác nhận hẹp lần 4 tại 4b87cfce): bất biến giữ ở CỬA VÀO dưới một khóa ghi.
    ('xh-9a: KhoGhi không kiểm mảnh lúc ghi', 'plugin', K + 'json-thuan.ts', "    if (chu.some(this.coManh)) throw new LoiGhi('giong_key')\n", ''),
    ('xh-9b: thêm key không quét dữ liệu đã lưu', 'plugin', K + 'kho-key.ts', "      if (await w.coManhTrongKho((s) => coManhTrong(s, manh))) return { ok: false, ma: 'key_trung_du_lieu' }\n", ''),
    ('xh-9c: nạp thiếu vẫn nhận chữ mới', 'plugin', K + 'json-thuan.ts', '    if (!this.napDu() && !this.mienNapThieu.has(k)) {', '    if (false) {'),
    ('xh-9d: khóa ghi không tuần tự', 'plugin', K + 'json-thuan.ts', '    const viec = this.hang.then(async () => {', '    const viec = Promise.resolve().then(async () => {'),
    ('xh-9e: che luồng không giữ ngữ cảnh đã gửi', 'plugin', K + 'che.ts', '    this.ngu = gop.slice(Math.max(0, den - n), den)', "    this.ngu = ''"),
    ('xh-9f: che theo toLowerCase (lệch vị trí với İ)', 'plugin', K + 'che.ts', 'export const haThuong = (s: string) => s.replace(/[A-Z]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 32))', 'export const haThuong = (s: string) => s.toLowerCase()'),
    ('xh-9g: không loại mảnh của từ công khai', 'plugin', K + 'che.ts', '    if (!MANH_CONG_KHAI.has(m)) ra.add(m)', '    ra.add(m)'),
    ('xh-9h: token chưa có (null) bị coi là nạp thiếu', 'plugin', K + 'kho-key.ts', '      this.tk = await hanGio(this.secrets.get(BM_TOKEN))\n', "      this.tk = await hanGio(this.secrets.get(BM_TOKEN))\n      if (this.tk === null) du = false\n"),
    ('xh-9i: model.dat đổi bộ nhớ trước khi ghi', 'plugin', K + 'worker-key.ts', '      await w.set(KHOA_MODEL, { ...m2, [KHOA_PB_MODEL]: PHIEN_BAN_MODEL })\n      models = m2', '      models = m2\n      await w.set(KHOA_MODEL, { ...m2, [KHOA_PB_MODEL]: PHIEN_BAN_MODEL })'),
    ('xh-9j: thêm key không hoàn tác khi ghi danh mục lỗi', 'plugin', K + 'kho-key.ts', "      this.khoa.delete(id)\n      this.ghim.delete(id)\n      this.che.bo(khoa)\n      await hanGio(this.secrets.delete(BM_KEY(id))).catch(() => {})\n", ''),
    ('xh-9k: dọn dữ liệu cũ không bỏ «đã xác minh»', 'plugin', K + 'json-thuan.ts', "        moi = { ...moi, lanTai: { luc: now, ok: false, lyDo: 'du_lieu_cu' } }", '        moi = { ...moi }'),
    ('xh-9l: xóa lỗi ở kho bí mật vẫn quên key (Duet NHẸ 2)', 'plugin', K + 'kho-key.ts', "    } catch {\n      return { ok: false, ma: 'xoa_loi' }\n    }\n", "    } catch {}\n"),
    ('xh-10a: giờ đặt lại dạng thời lượng (2m59.56s) không đọc (về 60 giây)', 'plugin', K + 'loi.ts', '      const ms = docThoiLuong(tho)\n', '      const ms: number | null = null\n'),
    ('xh-10b: thời lượng đọc phút như giây', 'plugin', K + 'loi.ts', '((d * 24 + h) * 60 + mi) * 60_000', '((d * 24 + h) * 60 + mi) * 1000'),
    ('xh-10c: thời lượng bỏ phần mili giây', 'plugin', K + 'loi.ts', ' + s * 1000 + ms', ' + s * 1000'),
    ('xh-9m: blocklist mới dính mảnh vẫn nhận', 'plugin', K + 'khuyen-mai.ts', "      if (kq.ok && !kq.domains.every((d) => this.sach(d))) kq = { ok: false, lyDo: 'giong_bi_mat' }\n", ''),
    ('xh-9n: key trong danh mục đọc ra null coi là đủ', 'plugin', K + 'kho-key.ts', '          mat.add(m.id)\n          du = false\n', '          void 0\n'),
    ('xh-9o: lệnh bảng không thử nạp lại khi thiếu', 'plugin', K + 'worker-key.ts', '        if (!kho.napDu || !kho.baoVe.ok) {\n          await kho.nap()', '        if (!kho.baoVe.ok) {\n          await kho.nap()'),
    ('xh-9p: nạp lại lần lỗi đầu sửa storage (lọc kiểu cũ: mọi chuỗi ≥ 8)', 'plugin', K + 'worker-key.ts', "  const sach = (s: string) => !che.coManh(s)\n", "  const sach = (s: string) => !che.coManh(s) && (napDu() || s.length < 8)\n"),
    ('xh-9u: đổi token gỡ nạp thiếu mà không dọn dữ liệu cũ', 'plugin', K + 'kho-key.ts', '          if (this.napDu) await this.donTrong(w)\n', ''),
    # Phản biện lần 2 sau lần 5.
    ('xh-9q: tên hàm / id công cụ không ghép qua sự kiện SSE', 'plugin', K + 'dung-lai.ts', '    if (this.che.coManh(g)) throw new LoiDinhDang()\n', ''),
    ('xh-9r: trạng thái cổng không được miễn khi nạp thiếu', 'plugin', K + 'worker-key.ts', '() => napDu(), new Set([KHOA_TRANG_THAI]))', '() => napDu(), new Set([]))'),
    ('xh-9s: nạp lại đủ nhưng không dựng cổng', 'plugin', K + 'worker-key.ts', '          if (kho.baoVe.ok && !st.cong && st.dangChay) await khoiDongLai()\n', ''),
    ('xh-9t: lời gọi kho bí mật trong khóa không có hạn giờ', 'plugin', K + 'kho-key.ts', '  return Promise.race([p, new Promise<T>((_, loi) => (h = setTimeout(() => loi(new Error(\'qua_gio\')), ms)))]).finally(() => clearTimeout(h))', '  void h\n  return p'),
    ('xh-5: cổng mới nạp lại bản đã lưu (không giữ bản trong bộ nhớ)', 'plugin', K + 'worker-key.ts', '    c.nap(trangThaiNho ?? (await', '    c.nap(null ?? (await'),
    ('xh-6: Thử key đang chờ xóa', 'plugin', K + 'kho-key.ts', 'return m && k && !m.choXoa && this.baoVe.ok', 'return m && k && this.baoVe.ok'),
    ('py: trạm trả lỗi sớm không đọc bỏ thân (RST)', 'py', 'goi_cong.py', '        self._bo_than()\n        b = json.dumps', '        b = json.dumps'),
    # Luồng bảng cho người không chuyên (anh Dũng 18/12/2026: thêm key OpenRouter «không hiện gì, không có nút lưu»).
    ('lb-1: log ghi đầu vào lệnh (lọt key, không qua bộ che)', 'plugin', K + 'worker-key.ts',
     "        if (!LENH_DOC.has(ten)) log(`[key] ${ten} ", "        if (!LENH_DOC.has(ten)) orca.log(`[key] ${ten} ${JSON.stringify(input)}`)\n        if (!LENH_DOC.has(ten)) log(`[key] ${ten} "),
    ('lb-2: không ghi log mã kết quả lệnh', 'plugin', K + 'worker-key.ts', "        if (!LENH_DOC.has(ten)) log(`[key] ${ten} ", "        if (false) log(`[key] ${ten} "),
    # Thẻ «cong» không còn từ bước 2 (bảng tự lùi về «Key»: ca cũ thành tương đương, CI 20/12/2026). Đổi sang thẻ có thật.
    ('lb-3: bảng mở ở thẻ Cổng', 'plugin', K + 'panel.tsx', "const theMoDau = atom('keyApi.theMoDau', 'key',", "const theMoDau = atom('keyApi.theMoDau', 'nang-cao',"),
    ('lb-4: nhãn trống không tự đặt', 'plugin', K + 'kho-key.ts', "    const nhan = typeof o.nhan === 'string' && o.nhan.trim() ? o.nhan : ", "    const nhan = typeof o.nhan === 'string' ? o.nhan : ''\n    void "),
    ('lb-5: kết quả lưu không hiện cạnh nút', 'plugin', K + 'panel.tsx', '        {kq ? <Callout tone={kq.tone}>{kq.chu}</Callout> : null}\n', ''),
    ('lb-7: không cắt khoảng trắng khi dán key', 'plugin', K + 'panel.tsx', '  const khoa = read(khoaNhap).trim()', '  const khoa = read(khoaNhap)'),
    ('lb-8: nhận key mang tiền tố của nhà khác', 'plugin', K + 'kho-key.ts', "    if (nhaTienTo && nhaTienTo !== o.nha) return { ok: false, ma: 'key_khac_nha' }\n", ''),
    ('lb-9: chuỗi mặc định vẫn trỏ model đã bị gỡ', 'plugin', K + 'worker-key.ts', '    if (md && md.pb !== PHIEN_BAN_CHUOI && !daNangCu && MAC_DINH_CU.some(', '    if (false && MAC_DINH_CU.some('),
    ('lb-6: «Thử key» không báo ĐẠT/LỖI', 'plugin', K + 'panel.tsx', "  set(thuKq, { ...read(thuKq), [id]: { ok: kq.ok, chu: kq.ok ? '' : chu(kq.ma), chuaKiem: kq.ma === 'thu_chua_kiem_duoc' || kq.ma === 'luot_het' || kq.ma === 'vua_bi_tu_choi' } })", '  void kq'),
    # Sửa theo kiểm mù PR #7 (18/12/2026).
    ('lb-10: «Thử key» quay về GET /models (OpenRouter trả 200 cho key bịa)', 'plugin', K + 'worker-key.ts', '    const diem = nha?.diemThu\n', "    const diem = '/models'\n"),
    ('lb-11: OpenRouter dùng /models làm điểm kiểm', 'plugin', K + 'nha-cung-cap.ts', "trungGian: true, diemThu: '/key' }", "trungGian: true, diemThu: '/models' }"),
    ('lb-12: NVIDIA (không có điểm kiểm cần xác thực) vẫn thử /models', 'plugin', K + 'nha-cung-cap.ts', '    diemThu: null\n', "    diemThu: '/models'\n"),
    ('lb-13: «chưa kiểm được» hiện như ĐẠT', 'plugin', K + 'panel.tsx', '  if (t.ok) return <Badge tone="success">ĐẠT: key dùng được</Badge>', '  if (t.ok || t.chuaKiem) return <Badge tone="success">ĐẠT: key dùng được</Badge>'),
    ('lb-14: Google 400 không coi là key hỏng', 'plugin', K + 'worker-key.ts', "        : isKeyAuthError(loi)\n", "        : r.status !== 400 && isKeyAuthError(loi)\n"),
    ('lb-15: thiếu tiền tố csk- (Cerebras)', 'plugin', K + 'tien-to-key.ts', ", cerebras: ['csk-'] }", ' }'),
    ('lb-16: không chặn dạng TÊN_BIẾN= / có nháy / key dịch vụ lạ', 'plugin', K + 'kho-key.ts', '    if (dangDan) return { ok: false, ma: dangDan }\n', ''),
    ('lb-17: bắt nhầm key base64 có = đệm là tên biến', 'plugin', K + 'kho-key.ts', '[A-Za-z][A-Za-z0-9]*_[A-Za-z0-9_]*\\s*=/', '[A-Za-z][A-Za-z0-9_]*\\s*=/'),
    ('lb-18: lưu key không tự tạo token nội bộ', 'plugin', K + 'worker-key.ts', '    if (!kho.coToken && kho.baoVe.ok) {', '    if (false) {'),
    ('lb-19: tạo token lỗi mà không báo', 'plugin', K + 'worker-key.ts', '      if (!t.ok) maToken = ', '      if (!t.ok) void '),
    ('p8-1: lệnh OpenCode bỏ số cổng', 'plugin', K + 'huong-dan.ts', ' --cong ${soCong} opencode', ' opencode'),
    ('p8-2: goi_cong bỏ qua --cong', 'py', 'goi_cong.py', "        return chay_opencode(argv[argv.index('--') + 1:], cong=cong)", "        return chay_opencode(argv[argv.index('--') + 1:])"),
    ('p8-3: goi_cong nhận cổng 0', 'py', 'goi_cong.py', 'not 1 <= int(argv[1]) <= 65535', 'not 0 <= int(argv[1]) <= 65535'),
    ('p8-4: gocGuiKey bỏ so URL ghim / URL đã xác nhận', 'plugin', K + 'nha-cung-cap.ts', "  if (n.tuNhap && (typeof g.url !== 'string' || g.url !== n.baseUrl || n.urlDaXacNhan !== n.baseUrl)) return { ok: false, lyDo: 'url_doi' }\n", ''),
    ('p8-5: gocGuiKey bỏ so nhà trong ghim', 'plugin', K + 'nha-cung-cap.ts', "  if (g.nha !== key.nha) return { ok: false, lyDo: 'ghim_lech_nha' }\n", ''),
    ('p8-6: xác nhận tin cờ daXacNhan trong storage', 'plugin', K + 'nha-cung-cap.ts', 'daXacNhan: xn === n.baseUrl,', 'daXacNhan: n.daXacNhan === true || xn === n.baseUrl,'),
    ('p8-7: cổng gửi theo URL cấu hình, bỏ ghim', 'plugin', K + 'cong.ts', [('        const xg = xetGui(key)', "        const xg = xetGui({ ...key, ghim: { nha: key.nha, url: nhaCua(key.nha)?.baseUrl, goc: new URL(nhaCua(key.nha)?.baseUrl ?? 'https://x').origin } })"), ("    const pg = phieuGui(u.key, '/chat/completions')", "    const pg = phieuGui({ ...u.key, ghim: { nha: u.key.nha, url: nhaCua(u.key.nha)?.baseUrl, goc: new URL(nhaCua(u.key.nha)?.baseUrl ?? 'https://x').origin } }, '/chat/completions')")], ''),
    ('p8-8: «Thử key» bỏ ghim', 'plugin', K + 'worker-key.ts', "    const pg = phieuGui(k, diem ?? '')", "    const pg = phieuGui({ ...k, ghim: { nha: k.nha, url: nhaCua(k.nha)?.baseUrl, goc: new URL(nhaCua(k.nha)?.baseUrl ?? 'https://x').origin } }, diem ?? '')"),
    ('p8-9: thêm key nhà tự nhập chưa xác nhận', 'plugin', K + 'worker-key.ts', '      return n?.tuNhap && n.daXacNhan ? n.baseUrl : null', '      return n?.tuNhap ? n.baseUrl : null'),
    # p8-10 (nạp tự ghim key nhà tự nhập) thay bằng p9-2: lượt 2 chỉ chuyển đổi theo tiền tố key, nhà tự nhập không có tiền tố.
    ('p8-11: xác nhận không so URL bảng gửi', 'plugin', K + 'worker-key.ts', "        if (typeof i.url !== 'string' || i.url !== n.baseUrl) return 'url_doi_chua_xem'\n", ''),
    ('p8-12: mã nhà không buộc theo tên máy', 'plugin', K + 'worker-key.ts', '&& idTuHost(b.host) === n.id ', ''),
    ('p8-13: đổi nhà không đọc lại storage trong khóa', 'plugin', K + 'worker-key.ts', '        await napNhaKhacTu((k) => w.get(k))\n      } catch {', '        void 0\n      } catch {'),
    ('p8-14: 127.0.0.0/8 coi là công cộng', 'plugin', K + 'goi-ra.ts', '    if (x === 0 || x === 10 || x === 127 || x >= 224) return false', '    if (x === 0 || x === 10 || x >= 224) return false'),
    # Neo ĐÚNG điều kiện chặn (xác nhận hẹp PR #8: mẫu cũ trúng lần khớp đầu ở dòng ENOTFOUND, không phải nhánh chặn).
    ('p8-15: lookup chỉ xét địa chỉ đầu', 'plugin', K + 'goi-ra.ts', '      if (!loc.length || ds.some((d) => !laIpCongKhai(d.address))) {', '      if (!loc.length || !laIpCongKhai(ds[0].address)) {'),
    ('p8-16: worker không bật kiểm IP', 'plugin', K + 'worker-key.ts', '    kiemIp: canKiemIp,\n', ''),
    ('p8-17: link lấy key nhận tham số bí mật', 'plugin', K + 'nha-cung-cap.ts', "  if (thamSo.some((k) => THAM_SO_BI_MAT.test(k))) return { ok: false, ma: 'link_co_bi_mat' }\n", ''),
    ('p8-18: link lấy key giữ truy vấn/fragment', 'plugin', K + 'nha-cung-cap.ts', 'url: `${u.origin}${u.pathname}`', 'url: u.href'),
    ('p8-19: URL gốc bỏ kiểm chuỗi gốc', 'plugin', K + 'nha-cung-cap.ts', "  if (!/^https:\\/\\/[A-Za-z0-9.-]+(?:\\/[A-Za-z0-9._~-]+)*\\/?$/i.test(s.trim())) return { ok: false, ma: 'url_sai' }\n", ''),
    ('p8-20: chuỗi lại đòi nhà còn có (bỏ cả chuỗi)', 'plugin', K + 'worker-key.ts', 'v.dich.every(dangDich)', 'v.dich.every((d) => tachDich(d))'),
    ('p8-21: nâng mac-dinh ở mọi lần mở', 'plugin', K + 'worker-key.ts', 'if (md && md.pb !== PHIEN_BAN_CHUOI && !daNangCu && MAC_DINH_CU', 'if (md && MAC_DINH_CU'),
    # p8-22 (chuoi.dat không ghi khóa phiên bản riêng) thay bằng p9-7: phiên bản nay nằm trong chuỗi, ghi cùng một lần.
    ('p8-23: model có thể tính phí tự bật', 'plugin', K + 'model-de-xuat.ts', 'export const tuBat = (m: ModelDeXuat) => !m.coTheTinhPhi && !m.tamTat', 'export const tuBat = (m: ModelDeXuat) => !m.tamTat'),
    ('p8-24: xóa nhà không xét chuỗi/model', 'plugin', K + 'worker-key.ts', ": dungNha(String(i.id)) ? 'nha_con_dung' ", ' '),
    ('p8-25: nhãn nhà tự nhập lấy mã nhà dài', 'plugin', K + 'kho-key.ts', "const gocNhan = laNhaTuNhap(o.nha) ? 'khac' : o.nha", 'const gocNhan = o.nha'),
    ('p8-26: bảng không hiện điều kiện model', 'plugin', K + 'panel.tsx', "  if (!m?.dieuKien) return ''", "  return ''"),
    ('p8-27: ngày kiểm tương lai coi là mới', 'plugin', K + 'khuyen-mai-kieu.ts', 'n > KM_CU_SAU_NGAY || n < -1', 'n > KM_CU_SAU_NGAY'),
    ('p8-28: khuyến mại hết hạn vẫn hiện còn hạn', 'plugin', K + 'khuyen-mai-kieu.ts', "  return han !== null && han + 86_400_000 <= now ? 'expired_promotion' : m.kind", '  return m.kind'),
    ('p8-29: xóa key không xóa ghim', 'plugin', K + 'kho-key.ts', '    await hanGio(this.secrets.delete(BM_GHIM(id))).catch(() => {})\n    this.ghim.delete(id)', '    this.ghim.delete(id)'),
    ('p8-30: xóa nhà không xóa xác nhận', 'plugin', K + 'worker-key.ts', '(await kho.xoaXacNhan(String(i.id)))', '(true)'),
    ('p8-31: nhaKhac đọc lỗi không đặt cờ lỗi', 'plugin', K + 'worker-key.ts', '    } catch (e) {\n      nhaKhacLoi = true\n      throw e', '    } catch (e) {\n      throw e'),
    ('p8-32: đọc xác nhận lỗi không đặt cờ nạp lại', 'plugin', K + 'worker-key.ts', '    nhaKhacLoi = loi\n', '    nhaKhacLoi = false\n'),
    ('p8-33: Response 205 kèm thân', 'plugin', K + 'goi-ra.ts', 'st === 204 || st === 205 || st === 304', 'st === 204 || st === 304'),
    ('p8-34: IPv6 không chuẩn hóa trước khi so', 'plugin', K + 'goi-ra.ts', '    s = new URL(`http://[${s}]/`).hostname.slice(1, -1)\n', '    void URL\n'),
    ('p8-35: 6to4/Teredo coi là công cộng', 'plugin', K + 'goi-ra.ts', [('  if (h[0] === 0x2002) return false', '  if (false) return false'), ('  if (h[0] === 0x2001 && h[1] < 0x200) return false', '  if (false) return false')], ''),
    ('p8-36: nạp bỏ cả nhà vì link cũ', 'plugin', K + 'worker-key.ts', ' && !daCo.has(n.id)\n', ' && !daCo.has(n.id) && kiemLinkKhac(n.linkKey).ok\n'),
    # --- Xác nhận hẹp PR #8 (lượt 2): mỗi ca gắn tên phép thử mong đợi trong ca-sai-mong.json ---
    ('p9-1: ghim HỎNG coi như vắng rồi chuyển đổi', 'plugin', K + 'kho-key.ts', "            else if (d.loai === 'hong') ghimHong.add(m.id)", "            else if (false) ghimHong.add(m.id)"),
    ('p9-2: tự ghim theo nhà trong metadata (không căn cứ)', 'plugin', K + 'kho-key.ts', 'if (nhaTT && nhaTT === m.nha && !laNhaTuNhap(nhaTT)) ghim.set(m.id, { nha: nhaTT })', 'if (!laNhaTuNhap(m.nha)) ghim.set(m.id, { nha: m.nha })'),
    ('p9-4: docGhim nhận nhà lạ', 'plugin', K + 'kho-key.ts', "  if (!tuNhap && !(DS_NHA as string[]).includes(r.nha)) return hong\n", ''),
    ('p9-5: đọc cấu hình lỗi coi như chưa có', 'plugin', K + 'worker-key.ts', "        loi = true\n        return undefined", "        loi = true\n        return null"),
    ('p9-6: chuoi.dat đọc lại lỗi vẫn ghi', 'plugin', K + 'worker-key.ts', "        c = await w.get(KHOA_CHUOI)\n      } catch {\n        return { ok: false, ma: 'cau_hinh_doc_loi' }", "        c = await w.get(KHOA_CHUOI)\n      } catch {\n        c = null"),
    ('p9-7: chuoi.dat không đóng phiên bản vào chuỗi', 'plugin', K + 'worker-key.ts', "      c2['mac-dinh'] = { ...c2['mac-dinh'], pb: PHIEN_BAN_CHUOI }\n", ''),
    ('p9-8: model đã lưu lọc theo nhà đã nạp', 'plugin', K + 'worker-key.ts', "Object.entries(m).filter(([k, v]) => dangDich(k) && typeof v === 'boolean')", "Object.entries(m).filter(([k, v]) => tachDich(k) && typeof v === 'boolean')"),
    ('p9-9: model.dat đọc lại lỗi vẫn ghi', 'plugin', K + 'worker-key.ts', "        m = await w.get(KHOA_MODEL)\n      } catch {\n        return { ok: false, ma: 'cau_hinh_doc_loi' }", "        m = await w.get(KHOA_MODEL)\n      } catch {\n        m = null"),
    ('p9-10: apXacNhan không đặt cờ đọc lại', 'plugin', K + 'worker-key.ts', "    nhaKhac = ds\n    nhaKhacLoi = loi\n", "    nhaKhac = ds\n"),
    ('p9-11: đọc lại xác nhận lỗi vẫn báo ok trơn', 'plugin', K + 'worker-key.ts', "      return kq.ok && loi ? { ok: true, ma: 'cho_xac_minh' } : kq", "      return kq"),
    ('p9-12: xóa nhà khi cấu hình đọc lỗi', 'plugin', K + 'worker-key.ts', "    if (cauHinhLoi) return { ok: false, ma: 'cau_hinh_doc_loi' }\n", ''),
    ('p9-13: IPv6 bỏ danh sách cho phép 2000::/3', 'plugin', K + 'goi-ra.ts', "  if ((h[0] & 0xe000) !== 0x2000) return false", "  if (false) return false"),
    ('p9-14: IPv6 nhận 2001::/23', 'plugin', K + 'goi-ra.ts', "  if (h[0] === 0x2001 && h[1] < 0x200) return false", "  if (h[0] === 0x2001 && h[1] === 0) return false"),
    ('p9-15: IPv4 nhận 192.88.99.0/24', 'plugin', K + 'goi-ra.ts', " || (y === 88 && z === 99)", ''),
    ('p9-16: hạn khuyến mại lấy ngày bất kỳ trong mô tả', 'plugin', K + 'khuyen-mai-kieu.ts', 'const DAU_CHUOI = new RegExp(String.raw`^(', 'const DAU_CHUOI = new RegExp(String.raw`('),
    ('p9-17: link lấy key bỏ lọc đường dẫn', 'plugin', K + 'nha-cung-cap.ts', "  if (duongDanCoBiMat(u.pathname)) return { ok: false, ma: 'link_co_bi_mat' }\n", ''),
    ('p9-18: ip_noi_bo gộp vào khong_ro_ket_qua', 'plugin', K + 'cong.ts', "      if (e instanceof LoiGoiRa && e.ma === 'ip_noi_bo') throw new LoiLuot('ip_noi_bo', u.key.nha)\n", ''),
    ('p9-19: datNhaKhac gọi thêm ngoài apXacNhan', 'plugin', K + 'worker-key.ts', "      await w.set(KHOA_NHA_KHAC, moi)\n", "      await w.set(KHOA_NHA_KHAC, moi)\n      datNhaKhac(moi, {})\n"),
    ('p9-21: trả 413 ngay khi khách còn gửi (RST mất câu trả lời)', 'plugin', K + 'cong.ts', "          phan.length = 0\n", "          phan.length = 0\n          this.traLoi(res, 'qua_lon')\n"),
    # --- Lượt 3 (xác nhận hẹp lượt 2) ---
    ('p10-1: bỏ qua dấu phiên bản rời lượt 1', 'plugin', K + 'worker-key.ts', '    const daNangCu = pbCu === undefined || pbCu === PHIEN_BAN_CHUOI', '    const daNangCu = pbCu === undefined'),
    ('p10-2: đọc dấu phiên bản lỗi coi như chưa có', 'plugin', K + 'worker-key.ts', '    const daNangCu = pbCu === undefined || pbCu === PHIEN_BAN_CHUOI', '    const daNangCu = pbCu === PHIEN_BAN_CHUOI'),
    ('p10-3: đường dẫn link bỏ «key» số ít', 'plugin', K + 'nha-cung-cap.ts', '|api[_-]key|key)$/i', '|api[_-]key)$/i'),
    ('p10-4: bảng chỉ xét ok, bỏ mã đi kèm', 'plugin', K + 'panel.tsx', "  return kq.ma ? { tone: 'warning', chu: chu(kq.ma) } : { tone: 'success', chu: ok }", "  return { tone: 'success', chu: ok }"),
    ('p10-5: bảng báo đã xác nhận không đọc lại URL', 'plugin', K + 'panel.tsx', '  const daDocLai = !!n && n.daXacNhan && n.urlDaXacNhan === url', '  const daDocLai = true'),
    ('p10-6: khoảng ngày khuyến mại lấy ngày đầu', 'plugin', K + 'khuyen-mai-kieu.ts', 'return d1 !== null && d2 !== null && d2 >= d1 && !KHOANG_MO.test(conLai) && !GACH_MO.test(conLai) && !coNgayMuonHon(conLai, d2) ? d2 : null', 'return d1'),
    ('p10-7: ngày bắt đầu kèm thời lượng coi là hạn', 'plugin', K + 'khuyen-mai-kieu.ts', ' || MOC_BAT_DAU.test(sau)', ''),
    ('p10-8: xóa nhà khi kho key chưa nạp đủ', 'plugin', K + 'worker-key.ts', "    if (!kho.napDu) return { ok: false, ma: 'nap_thieu' }\n", ''),
    ('p10-9: đường dẫn link tách đoạn trước khi giải mã', 'plugin', K + 'nha-cung-cap.ts', "  const doan = giaiMaDeSoi(pathname)\n    .split(/[/\\\\;?#&]/)\n", "  const doan = pathname\n    .split('/')\n    .map(giaiMaDeSoi)\n"),
    ('p10-10: đường dẫn link chỉ giải mã một lần', 'plugin', K + 'nha-cung-cap.ts', "  return y === x ? y : giaiMaDeSoi(y)", "  return y"),
    ('p10-11: đường dẫn link giữ ký tự thừa quanh tên đoạn', 'plugin', K + 'nha-cung-cap.ts', "    .map((x) => x.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, ''))\n", ""),
    ('p10-12: /key/create lại bị từ chối', 'plugin', K + 'nha-cung-cap.ts', " && i < doan.length - 1 && !trangKey) return true", " && i < doan.length - 1) return true"),
    ('p10-13: ngoại lệ tên trang sau «key» không đòi là đoạn cuối', 'plugin', K + 'nha-cung-cap.ts', "const trangKey = i === doan.length - 2 && ", "const trangKey = "),
    ('p10-14: thêm/xóa nhà cũng báo «chờ xác minh»', 'plugin', K + 'worker-key.ts', "      if (!ghiXacNhan) return kq\n", ""),
    ('p11-1: nghỉ lỗi key không nhân đôi', 'plugin', K + 'loi.ts', 'NGHI_LOI_KEY_GOC_MS * 2 ** Math.max(0, lan - 1), NGHI', 'NGHI_LOI_KEY_GOC_MS, NGHI'),
    ('p11-2: nghỉ lỗi key không có trần', 'plugin', K + 'loi.ts', 'Math.min(NGHI_LOI_KEY_GOC_MS * 2 ** Math.max(0, lan - 1), NGHI_LOI_KEY_TRAN_MS)', 'NGHI_LOI_KEY_GOC_MS * 2 ** Math.max(0, lan - 1)'),
    ('p11-3: coi 401 như 429', 'plugin', K + 'loi.ts', "  if (isKeyAuthError(err)) return { ma: 'key_hong', phamVi: 'key', ...loiKey }\n", "  if (isKeyAuthError(err)) return { ma: 'nha_429', phamVi: 'capNhom', denLuc: now + (err.retryAfterMs ?? PHUT), thuTiep: true }\n"),
    ('p11-4: lượt song song cũng nhân đôi', 'plugin', K + 'cong.ts', '    if (c.lan === 0 || this.kepHan(c) <= m) {\n', '    if (true) {\n'),
    ('p11-5: gọi được không đếm lại từ đầu', 'plugin', K + 'cong.ts', '    if (this.conDung(u)) this.quenLoi(u.key.id, u.model)\n', ''),
    ('p11-6: bộ đếm lỗi không nạp lại', 'plugin', K + 'cong.ts', 'ch.lan = Math.floor(so(x.lan))', 'ch.lan = 0'),
    ('p11-7: «Thử key» bị từ chối không cho key nghỉ', 'plugin', K + 'worker-key.ts', "          if (!(st.cong ? st.cong.ghiThuKey(keyThu, ma, so) : false)) return { ok: false, ma: 'luot_het' }\n", "          if (false) return { ok: false, ma: 'luot_het' }\n"),
    ('p11-8: bảng không nói giờ dùng lại', 'plugin', K + 'panel.tsx', ' Cổng tạm không dùng key này tới ${gioDungLai(d.nghiDen)}.`,', '`,'),
    ('p11-9: huongDan.chep nhận mục lạ', 'plugin', K + 'worker-key.ts', "    if (i.muc !== 'lenh' && i.muc !== 'json') return { ok: false, ma: 'yeu_cau_sai' }\n", ''),
    ('p11-10: đường dẫn goi_cong ghi cứng ổ D', 'plugin', K + 'worker-key.ts', '    const p = tc.goiCong ?? GOI_CONG\n', "    const p = tc.goiCong ?? 'D:/orca-phien-cache/cong-cu/key-api/goi_cong.py'\n"),
    ('p11-11: chép làm hỏng dấu tiếng Việt', 'plugin', K + 'chep.ts', '[Text.Encoding]::UTF8.GetString', '[Text.Encoding]::ASCII.GetString'),
    ('p11-12: khoảng ngày lạ vẫn báo hết hạn', 'plugin', K + 'khuyen-mai-kieu.ts', '  if (d1 === null || KHOANG_MO.test(sau) || coNgayMuonHon(sau, d1)) return null\n', '  if (d1 === null) return null\n'),
    ('p11-13: mẫu cấu hình thành đoạn chữ liền', 'plugin', K + 'panel.tsx', '<CodeView label={nhan} code={ma} language={ngonNgu} wrap maxHeight="none" />', '<Text size="sm">{ma}</Text>'),
    ('p11-14: bản nghỉ 24 giờ cũ không kéo về trần', 'plugin', K + 'cong.ts', 'Math.min(so(den) - this.now(), NGHI_LOI_KEY_TRAN_MS)', 'so(den) - this.now()'),
    ('p11-15: gạch rồi chữ vẫn lấy ngày đầu làm hạn', 'plugin', K + 'khuyen-mai-kieu.ts', 'GACH_CHU.test(sau) || ', ''),
    ('p11-16: chưa biết cổng vẫn cho chép lệnh', 'plugin', K + 'panel.tsx', ' tat={!c} />', ' />'),
    ('p11-17: đường dẫn có $ để nguyên trong nháy kép', 'plugin', K + 'huong-dan.ts', '(/[$`]/.test(p) ? ', '(false ? '),
    ('py-p9-20: --cong dùng isdigit đơn thuần', 'py', 'goi_cong.py', "not re.fullmatch(r'[0-9]{1,5}', argv[1], re.ASCII)", "not argv[1].isdigit()"),
    ('lb-20: Bước 3 không chỉ lệnh OpenCode', 'plugin', K + 'huong-dan.ts', ' --cong ${soCong} opencode -- opencode', ''),
    ('lb-21: lưu lỗi không nói ô key đã bị xóa', 'plugin', K + 'panel.tsx', "const DA_XOA_O = 'Ô «Key» đã được xóa để key không nằm lại trên màn hình: dán lại key rồi bấm «Kiểm và lưu».'", "const DA_XOA_O = ''"),
    ('lb-22: nút tắt không nói vì sao', 'plugin', K + 'panel.tsx', '!o.trim() ? <Text size="sm" muted>Nút «Kiểm và lưu» bật khi ô «Key» có chữ: dán key vào ô trên.</Text> : thieuTk', '!o.trim() ? null : thieuTk'),
    ('lb-23: nút «Lưu key» không tắt khi ô key trống', 'plugin', K + 'panel.tsx', 'const tat = !!khoaKho || !o.trim() || !!lech || dang', 'const tat = !!khoaKho || !!lech || dang'),
    # Đổi TRỌN câu lệnh: đổi nửa đầu để thừa «} })», bản đổi lỗi cú pháp, ca không đo được gì (CI 20/12/2026).
    ('lb-24: lỗi Đặt giới hạn hiện ở đầu bảng', 'plugin', K + 'panel.tsx', "return set(kqDong, { ...read(kqDong), [d.id]: { tone: 'danger', chu: 'Giới hạn phải là số nguyên dương (để trống: bỏ giới hạn).' } })", "return set(thongBao, { tone: 'danger', chu: 'Giới hạn phải là số nguyên dương (để trống: bỏ giới hạn).' })"),
    # Đoạn cũ nay trúng nút «Bật lại» (key tạm tắt) đứng trước; đổi đúng nút «Tạm tắt» trong «Xem chi tiết» (CI 20/12/2026).
    ('lb-25: Tạm tắt / Bật báo ở đầu bảng', 'plugin', K + 'panel.tsx', "onPress={() => lenhDong(d.id, yeuCau('key.bat', { id: d.id, bat: !d.bat })", "onPress={() => lenh(yeuCau('key.bat', { id: d.id, bat: !d.bat })"),
    ('lb-26: kết quả dòng không hiện', 'plugin', K + 'panel.tsx', "          {read(kqDong)[d.id] ? (", "          {false ? ("),
    ('lb-27: xóa key mà câu «Đã lưu key (dòng mới…)» còn nguyên', 'plugin', K + 'panel.tsx', '                    set(ketQuaLuu, null)\n', ''),
    ('py-2: chạy OpenCode không tìm đuôi .cmd (npm)', 'py', 'goi_cong.py', 'subprocess.Popen(phan_giai_lenh(lenh, env), env=env', 'subprocess.Popen(lenh, env=env'),
    # Xác nhận hẹp PR #7 (Sonnet) + Duet vòng 1.
    ('xn-1: nhận key sk- trơn dưới nhà không dùng sk-', 'plugin', K + 'kho-key.ts', "    if (o.khoa.startsWith('sk-') && !nhaTienTo && !nhanSkTron(String(o.nha))) return { ok: false, ma: 'key_sk_tron' }\n", ''),
    ('xn-2: nhận dạng $env: / apikey= / token=', 'plugin', K + 'kho-key.ts', " || /^(api[-_]?key|key|token|secret)\\s*[:=]/i.test(khoa)) return 'key_dang_bien'", ") return 'key_dang_bien'"),
    ('xn-3: nhận dạng Bearer', 'plugin', K + 'kho-key.ts', "  if (/^bearer\\b|^bearer(?=[A-Za-z0-9])/i.test(khoa)) return 'key_dang_bearer'\n", ''),
    ('xn-4: nhãn tự đặt đếm số dòng (trùng sau khi xóa)', 'plugin', K + 'kho-key.ts', '`${gocNhan} ${Math.max(0, ...soCo) + 1}`', '`${gocNhan} ${this.meta.filter((m) => m.nha === o.nha).length + 1}`'),
    ('xn-5: Bước 3 ghi cứng 3101', 'plugin', K + 'panel.tsx', '`127.0.0.1:${c?.congCaiDat ?? 3101}`', "'127.0.0.1:3101'"),
    ('xn-6: kiểm tra nhanh OpenCode không nói chưa có token', 'plugin', K + 'panel.tsx', '        : !c.coToken\n          ? {', '        : false\n          ? {'),
    ('xn-7: thẻ Cổng không nói Thu hồi rồi lưu key sẽ tạo token mới', 'plugin', K + 'panel.tsx', 'tới khi có token mới (bấm «Đổi token», hoặc lần «Kiểm và lưu» kế tiếp tự tạo) rồi chạy lại lệnh', 'tới khi chạy lại lệnh'),
    ('xn-8: mẫu cấu hình OpenCode thiếu npm', 'plugin', K + 'huong-dan.ts', "npm: '@ai-sdk/openai-compatible',", ''),
    ('xn-9: một lệnh lỗi làm trống cả bảng (Promise.all)', 'plugin', K + 'panel.tsx', "  if (c.status === 'fulfilled') set(congAtom, c.value)\n", "  if (c.status === 'fulfilled' && k.status === 'fulfilled') set(congAtom, c.value)\n"),
    ('xn-10: không ghi log khi KhoGhi từ chối', 'plugin', K + 'worker-key.ts', '          ra = { ok: false, ma: e.ma } as O\n          log(`[key] ${ten} ${e.ma}`)\n', '          ra = { ok: false, ma: e.ma } as O\n'),
    ('xn-11: ghi log cả lệnh đọc', 'plugin', K + 'worker-key.ts', '        if (!LENH_DOC.has(ten)) log(`[key] ${ten} ${(ra', '        if (true) log(`[key] ${ten} ${(ra'),
    ('xn-12: cột Lỗi gần nhất hiện mã', 'plugin', K + 'panel.tsx', '{`Lỗi gần nhất: ${loiGanNhat(d.maLoi)}`}', '{`Lỗi gần nhất: ${d.maLoi}`}'),
    ('xn-13: bỏ nút Trang lấy key', 'plugin', K + 'panel.tsx', '              <Button size="sm" icon="open-external" variant="outline" onPress={() => moLink(n.linkKey)}>\n                Mở trang lấy key\n              </Button>\n', ''),
    # Vòng tiếp (nhánh lớn): tin khuyến mại, nhà mới, «Nhà khác…», key chờ xóa đọc lỗi (bàn giao 18/12 ~23:30).
    ('vt-1: nhà tự nhập CHƯA xác nhận vẫn nhận key (baseCua)', 'plugin', K + 'nha-cung-cap.ts', '  if (!n || (n.tuNhap && !n.daXacNhan)) return null\n', '  if (!n) return null\n'),
    ('vt-2: danh sách đích có nhà chưa xác nhận', 'plugin', K + 'nha-cung-cap.ts', '    .filter((n) => !n.tuNhap || n.daXacNhan)\n', ''),
    ('vt-3: kiemBaseKhac nhận IP / tên máy lạ', 'plugin', K + 'nha-cung-cap.ts', 'if (!MAU_TEN_MAY.test(host) || DUOI_NOI_BO.test(host))', 'if (DUOI_NOI_BO.test(host))'),
    ('vt-4: kiemBaseKhac nhận localhost / đuôi nội bộ', 'plugin', K + 'nha-cung-cap.ts', 'if (!MAU_TEN_MAY.test(host) || DUOI_NOI_BO.test(host))', 'if (!MAU_TEN_MAY.test(host))'),
    ('vt-5: kiemBaseKhac nhận http', 'plugin', K + 'nha-cung-cap.ts', "  if (u.protocol !== 'https:') return { ok: false, ma: 'url_khong_https' }\n", ''),
    # Cổng và «?» còn bị lớp thứ hai (regex trên chuỗi gốc) chặn với cùng mã: đổi một lớp là ca tương đương (CI 20/12/2026).
    ('vt-6: kiemBaseKhac nhận cổng / chuỗi truy vấn', 'plugin', K + 'nha-cung-cap.ts', [('u.username || u.password || u.search || u.hash || u.port', 'u.username || u.password || u.hash'), ("/^https:\\/\\/[A-Za-z0-9.-]+(?:\\/[A-Za-z0-9._~-]+)*\\/?$/i", "/^https:\\/\\/[A-Za-z0-9.:-]+(?:\\/[A-Za-z0-9._~-]+)*\\/?(?:\\?.*)?$/i")], ''),
    ('vt-7: cổng bỏ baseCua (gửi key cả nhà chưa xác nhận)', 'plugin', K + 'nha-cung-cap.ts', [("  if (n.tuNhap && !n.daXacNhan) return { ok: false, lyDo: 'nha_chua_xac_nhan' }\n", ''), ('  const base = baseCua(key.nha, key.taiKhoan)\n  if (base === null)', "  const base = n.baseUrl.replace(CHO_TAI_KHOAN, key.taiKhoan ?? '')\n  if (base === null)")], ''),
    ('vt-8: Thử key gửi key tới nhà chưa xác nhận', 'plugin', K + 'worker-key.ts', "    if (!pg.ok) return { ok: false, ma: kho.ghimHongCua(id) ? 'ghim_hong' : pg.lyDo }\n", ''),
    ('vt-9: nhà cần mã tài khoản nhận mã sai mẫu', 'plugin', K + 'nha-cung-cap.ts', "typeof taiKhoan === 'string' && MAU_TAI_KHOAN.test(taiKhoan) ?", "typeof taiKhoan === 'string' ?"),
    ('vt-10: key chờ xóa đọc lỗi vẫn làm nạp thiếu', 'plugin', K + 'kho-key.ts', '        if (!m.choXoa) du = false\n', '        du = false\n'),
    ('vt-11: key chờ xóa không thử xóa lại khi nạp', 'plugin', K + 'kho-key.ts', '      if (m.choXoa && !daXoa.has(m.id) && MAU_ID.test(m.id)) {', '      if (false) {'),
    ('vt-12: tin khuyến mại cũ không báo «cần cập nhật»', 'plugin', K + 'khuyen-mai-kieu.ts', '  return n === null || n > KM_CU_SAU_NGAY', '  return n === null'),
    ('vt-13: ngày kiểm hỏng coi như mới', 'plugin', K + 'khuyen-mai-kieu.ts', '  return n === null || n > KM_CU_SAU_NGAY', '  return n !== null && n > KM_CU_SAU_NGAY'),
    ('vt-14: SambaNova (/models mở) lại thử /models', 'plugin', K + 'nha-cung-cap.ts', "trungGian: false, diemThu: null /* /models trả 200", "trungGian: false, diemThu: '/models' /* /models trả 200"),
    ('vt-15: nhà tự nhập thử /models (có thể mở cho mọi ai)', 'plugin', K + 'nha-cung-cap.ts', 'urlDaXacNhan: xn, diemThu: null }', "urlDaXacNhan: xn, diemThu: '/models' }"),
    ('vt-16: Alibaba (key sk-) bị chặn', 'plugin', K + 'kho-key.ts', "new Set<string>(['alibaba'])", 'new Set<string>([])'),
    # Danh sách model đề xuất (model-de-xuat.ts).
    ('md-1: chuỗi gợi ý ghi đè chuỗi anh đã sửa', 'plugin', K + 'worker-key.ts', '{ ...goiY, ...locChuoi(c as Record<string, Chuoi>) }', '{ ...locChuoi(c as Record<string, Chuoi>), ...goiY }'),
    ('md-2: bật lại model anh đã tắt', 'plugin', K + 'worker-key.ts', 'const kq = { ...modelNen(), ...daLuu }', 'const kq = { ...daLuu, ...modelNen() }'),
    ('md-3: chuỗi gợi ý tự bật gửi sang nhà khác', 'plugin', K + 'worker-key.ts', 'g[TEN_CHUOI_VIEC[v]] = { dich: chuoiViec(v), nhomDuPhong: null }', "g[TEN_CHUOI_VIEC[v]] = { dich: chuoiViec(v), nhomDuPhong: ['groq'] }"),
    ('md-4: tên model sai (Muse) lọt vào đề xuất', 'plugin', K + 'model-de-xuat.ts', "  { dich: 'google/gemini-3.6-flash', viec: ['tieng-viet', 'doc-dai'] },\n", "  { dich: 'google/gemini-3.6-flash', viec: ['tieng-viet', 'doc-dai'] },\n  { dich: 'openrouter/z-ai/glm-4.7-flash:free', viec: ['ma'] },\n"),
    ('md-5: model đề xuất thiếu nhãn việc', 'plugin', K + 'model-de-xuat.ts', "{ dich: 'google/gemini-4-hydrogen', viec: ['tieng-viet'] },", "{ dich: 'google/gemini-4-hydrogen', viec: [] },"),
    ('md-6: chuỗi theo việc không lọc theo nhãn', 'plugin', K + 'model-de-xuat.ts', '  return MODEL_DE_XUAT.filter((m) => !m.tamTat && m.viec.includes(v))\n', '  return MODEL_DE_XUAT.filter((m) => !m.tamTat && v !== undefined)\n'),
    ('md-7: mới cài không bật model đề xuất', 'plugin', K + 'worker-key.ts', 'MODEL_MOI[n].map((x) => [`${n}/${x}`, batSan.has(`${n}/${x}`)])', 'MODEL_MOI[n].map((x) => [`${n}/${x}`, false])'),
    ('md-8: chuỗi mặc định trộn nhiều nhà', 'plugin', K + 'model-de-xuat.ts', '  MODEL_DE_XUAT.filter((m) => !m.tamTat && m.dich.startsWith(`${NHA_CHUOI_MAC_DINH}/`))\n', '  MODEL_DE_XUAT.filter((m) => !m.tamTat && NHA_CHUOI_MAC_DINH !== "")\n'),
    ('p12-1: «Thử key» đạt xóa cả hạn 429', 'plugin', K + 'cong.ts', '      delete theoLyDo?.key_hong\n', '      delete theoLyDo?.key_hong\n      delete this.st.nghi[`k:${key.id}`]\n'),
    ('p12-2: «Thử key» đạt xóa cả hạn 402', 'plugin', K + 'cong.ts', '      delete theoLyDo?.key_hong\n', '      delete theoLyDo?.key_hong\n      delete theoLyDo?.nha_402\n'),
    ('p12-3: trong phiên chỉ dùng giờ hệ thống', 'plugin', K + 'cong.ts', 'private mono: () => number = () => performance.now()', 'private mono: () => number = () => this.now()'),
    ('p12-4: đúng mốc vẫn tính đợt cũ', 'plugin', K + 'cong.ts', '    if (c.lan === 0 || this.kepHan(c) <= m) {\n', '    if (c.lan === 0 || this.kepHan(c) < m) {\n'),
    ('p12-5: đúng mốc vẫn chặn', 'plugin', K + 'cong.ts', 'return den > this.gio() ? this.gioTu(den) : 0', 'return den >= this.gio() ? this.gioTu(den) : 0'),
    ('p12-6: khoảng mở sau ngày cuối vẫn lấy làm hạn', 'plugin', K + 'khuyen-mai-kieu.ts', '!KHOANG_MO.test(conLai) && !GACH_MO.test(conLai) && ', ''),
    ('p12-7: hứa «Thử key» gỡ nghỉ cho mọi nhà', 'plugin', K + 'panel.tsx', 'const daSua = d.thuDuoc\n', 'const daSua = true\n'),
    ('p12-8: worker báo nhà nào cũng kiểm được', 'plugin', K + 'worker-key.ts', 'thuDuoc: !!nhaCua(m.nha)?.diemThu', 'thuDuoc: true'),
    ('p12-9: bản lưu kiểu cũ không đọc được', 'plugin', K + 'cong.ts', "typeof cu.ma === 'string' ? [[cu.ma, cu.den]] : Object.entries(n) // dạng nghi", 'Object.entries(n) // dạng nghi'),
    ('p12-10: lưu bỏ chuỗi lỗi đã hết hạn', 'plugin', K + 'cong.ts', '        if (!this.conChuoi(c, g)) continue\n', '        if (!(c && c.den > g)) continue\n'),
    ('p12-11: nạp khóa nghỉ lạ từ storage', 'plugin', K + 'cong.ts', "      if (!laKhoaNghi(k) || !n || typeof n !== 'object') continue\n", "      if (!n || typeof n !== 'object') continue\n"),
    ('p12-12: nối khoảng bằng chữ không cần ranh giới từ', 'plugin', K + 'khuyen-mai-kieu.ts', '|đến|tới)(?!\\p{L})|', '|đến|tới)|'),
    ('p13-1: «Thử key» đạt trả về sớm khi không còn hạn key_hong', 'plugin', K + 'cong.ts', '      delete theoLyDo?.key_hong\n', '      if (!((theoLyDo?.key_hong?.den ?? 0) > this.mono())) return\n      delete theoLyDo?.key_hong\n'),
    ('p13-2: «Thử key» đạt xóa mọi lỗi gần nhất', 'plugin', K + 'cong.ts', "if (t.maLoi === 'key_hong') t.maLoi = this.conChuoi(theoLyDo?.nha_402) ? 'nha_402' : null", 't.maLoi = null'),
    ('p13-3: 401 và 402 đếm chung một chuỗi', 'plugin', K + 'cong.ts', 'const c = (theoLyDo[ma] ??= { lan: 0, den: 0 })', 'const c = (theoLyDo.key_hong ??= { lan: 0, den: 0 })'),
    ('p13-4: gọi được đếm lại cả cặp model khác', 'plugin', K + 'cong.ts', 'for (const k of [`k:${id}`, `p:${id}|${model}`]) for', 'for (const k of [...this.dot.keys()].filter((x) => x === `k:${id}` || x.startsWith(`p:${id}|`))) for'),
    ('p14-1: máy ngủ không tính là thời gian trôi', 'plugin', K + 'cong.ts', '    return don + this.ngu\n', '    return don\n'),
    ('p14-2: lượt vừa gọi được vẫn báo key sai', 'plugin', K + 'cong.ts', "return den ? { ma: ma ?? 'vua_duoc', den } : null", "return den ? { ma: ma ?? 'key_hong', den } : null"),
    ('p14-3: cấm model ghi như key hỏng', 'plugin', K + 'cong.ts', 'maCuoi = kq.hienThi ?? kq.ma', 'maCuoi = kq.ma'),
    ('p14-4: key bị từ chối báo hết hạn mức', 'plugin', K + 'cong.ts', "nghiChon = { ma: lyDoNghi ?? this.maTuHet(u, den),", "nghiChon = { ma: 'nha_429',"),
    ('p14-5: còn key hết hạn mức vẫn báo key hỏng', 'plugin', K + 'cong.ts', '(tuHet && !nghiChon.tuHet) || ', ''),
    ('p14-6: bỏ đọc bản lưu chưa tách lý do', 'plugin', K + 'cong.ts', "      if (typeof (theoLyDo as Partial<ChuoiLoi>).lan === 'number') napChuoi(k, lyDoBanThu(k, (theoLyDo as Partial<ChuoiLoi>).den), theoLyDo)\n      else for", '      for'),
    ('p14-7: bảng báo key sai khi lượt khác vừa gọi được', 'plugin', K + 'panel.tsx', "if (d.nghiDen && d.nghiVi === 'vua_duoc')", 'if (false)'),
    ('p14-8: thêm model lỗi vẫn xóa ô', 'plugin', K + 'panel.tsx', "&& read(modelNhap) === d) set(modelNhap, '')", "|| true) set(modelNhap, '')"),
    ('p14-9: in nguyên link nguồn dài', 'plugin', K + 'panel.tsx', '{`Nguồn ở: ${tenMay(m.source_url)}`}', '{m.source_url}'),
    ('p14-10: đồng hồ cộng dồn ở mỗi lần đọc', 'plugin', K + 'cong.ts', 'this.ngu = g - this.nguThap > SAI_SO_KHOI_DONG_MS ? g - this.nguThap : 0', 'this.ngu += Math.max(0, g - this.nguThap)'),
    ('p14-11: giờ chỉnh tiến lại rút ngắn nghỉ', 'plugin', K + 'cong.ts', '      kd = this.khoiDong()\n', '      kd = this.now()\n'),
    ('p14-12: model bị cấm báo như key hỏng', 'plugin', K + 'cong.ts', "return cap.ma === 'vua_duoc' ? 'vua_duoc' : 'model_cam'", "return cap.ma === 'vua_duoc' ? 'vua_duoc' : 'key_hong'"),
    ('p14-13: hạn cũ đã hết vẫn giữ bậc', 'plugin', K + 'cong.ts', 'if (c.den > this.gio()) c.lan', 'c.lan'),
    ('p14-14: lý do chặn link nằm cùng hàng với nút', 'plugin', K + 'panel.tsx', '{x ? <Text size="sm" tone={MAU_TONE[x.mau]}>{`${x.host ?? \'\'} · ${chu(x.lyDo)}`}</Text> : null}', "{x ? <Badge tone={MAU_TONE[x.mau]}>{`${x.host ?? ''} · ${chu(x.lyDo)}`}</Badge> : null}"),
    # PR #9 vòng 3 (xác nhận hẹp 2 Codex + Duet)
    ('p15-1: mọi ứng viên nghỉ: giữ ứng viên đầu, không theo hạn sớm nhất', 'plugin', K + 'cong.ts', '(tuHet === nghiChon.tuHet && den < nghiChon.den)', 'false'),
    ('p15-2: mọi ứng viên nghỉ: nhà lấy từ đầu chuỗi', 'plugin', K + 'cong.ts', 'throw new LoiLuot(nghiChon.ma, nghiChon.nha, null, nghiChon.den)', 'throw new LoiLuot(nghiChon.ma, nhaCuoi, null, nghiChon.den)'),
    ('p15-3: mọi ứng viên nghỉ: mã chọn riêng theo thứ tự ưu tiên', 'plugin', K + 'cong.ts', "nghiChon = { ma: lyDoNghi ?? this.maTuHet(u, den),", "nghiChon = { ma: nghiChon?.ma === 'key_hong' ? 'key_hong' : lyDoNghi ?? this.maTuHet(u, den),"),
    ('p15-4: phân loại nghỉ bỏ kiểm bậc (vua_duoc thành key sai)', 'plugin', K + 'cong.ts', 'if ((this.dot.get(k)?.[ly]?.lan ?? 0) > 0 && d > denMa)', 'if (d > denMa)'),
    ('p15-5: cổng không dùng phân loại chung với bảng', 'plugin', K + 'cong.ts', 'if (key && key.den >= den - 1000) return key.ma\n', "if (key && key.den >= den - 1000) return key.ma === 'vua_duoc' ? 'key_hong' : key.ma\n"),
    ('p15-6: bản thử 06635c7 luôn gán 401', 'plugin', K + 'cong.ts', 'napChuoi(k, lyDoBanThu(k, (theoLyDo as Partial<ChuoiLoi>).den), theoLyDo)', "napChuoi(k, 'key_hong', theoLyDo)"),
    ('p15-7: bản thử 06635c7 có hai lý do không so hạn', 'plugin', K + 'cong.ts', "return trung.length === 1 ? trung[0][0] : 'key_hong'", "return 'key_hong'"),
    ('p15-8: thêm vào chuỗi dùng lại lựa chọn cũ không kiểm danh sách', 'plugin', K + 'panel.tsx', 'return daChon !== undefined && ds.some((x) => x.value === daChon) ? daChon : ds[0].value', 'return daChon ?? ds[0].value'),
    ('p15-9: giờ đặt lại lấy từ ứng viên nghỉ khác', 'plugin', K + 'cong.ts', "maCuoi === 'nha_429' && goiCuoi ? this.hetNghiLuc(goiCuoi) : 0", "maCuoi === 'nha_429' && goiCuoi ? this.hetNghiLuc(ds[0]) : 0"),
    ('p15-10: đồng hồ không so với mức thấp nhất', 'plugin', K + 'cong.ts', 'this.nguThap = Math.min(this.nguThap, g)', 'this.nguThap = Math.min(0, g)'),
    ('p15-11: worker không truyền đồng hồ khởi động giả', 'plugin', K + 'worker-key.ts', '      tc.khoiDong ?? tc.mono ?? tc.now\n', ''),
    ('p15-12: Retry-After lấy nhỏ nhất của mọi lần gọi', 'plugin', K + 'cong.ts', 'thuLaiCuoi = kq.status === 429 ? kq.retryAfterMs : undefined', 'thuLaiCuoi = kq.status === 429 ? Math.min(thuLaiCuoi ?? Infinity, kq.retryAfterMs ?? Infinity) : undefined'),
    ('p15-13: hạn nghỉ không kẹp theo độ dài đợt', 'plugin', K + 'cong.ts', 'if (c.dai !== undefined && c.den - g > c.dai) c.den = g + c.dai', ''),
    ('p15-14: đồng hồ khởi động bỏ ngưỡng làm tròn', 'plugin', K + 'cong.ts', 'this.ngu = g - this.nguThap > SAI_SO_KHOI_DONG_MS ?', 'this.ngu = g - this.nguThap > 0 ?'),
    ('p15-15: ô chọn thêm vào chuỗi hiện lựa chọn cũ', 'plugin', K + 'panel.tsx', 'value={chonHopLe(read(themDichNhap)[ten], conLai)}', 'value={read(themDichNhap)[ten] ?? conLai[0].value}'),
    # PR #12 bước 1 Key API (kiểm mù Neon). Chữ cấm «kho mật khẩu»: một ca cho mỗi nguồn chữ mà chu-cam.test.ts quét.
    # Tệp ngoài plugin/ ghi đường dẫn tương đối từ plugin/ (bản sao tạm chép cả cong-cu/key-api và docs/).
    ('b1-1: MA_CHU nói «kho mật khẩu Windows»', 'plugin', K + 'panel.tsx', 'Kho bí mật của Orca chưa xóa được key', 'Kho mật khẩu Windows chưa xóa được key'),
    ('b1-2: chữ Bước 2 nói «kho mật khẩu Windows»', 'plugin', K + 'panel.tsx', 'cất key trong kho bí mật mã hóa của Orca, rồi gửi', 'cất key trong kho mật khẩu của Windows, rồi gửi'),
    ('b1-3: CACH-DUNG.md nói «kho mật khẩu Windows»', 'plugin', '../docs/key-api/CACH-DUNG.md', 'Key chỉ nằm trong kho bí mật của Orca', 'Key chỉ nằm trong kho mật khẩu Windows'),
    ('b1-4: tệp src khác nói «kho mật khẩu»', 'plugin', K + 'cred.ts', "import { spawn } from 'node:child_process'\n", "import { spawn } from 'node:child_process' // ghi vào kho mật khẩu Windows\n"),
    ('b1-5: goi_cong.py nói «kho mật khẩu Windows»', 'plugin', '../cong-cu/key-api/goi_cong.py', 'Đọc token cổng từ Windows Credential Manager', 'Đọc token cổng từ kho mật khẩu Windows'),
    ('b1-6: manifest nói «kho mật khẩu»', 'plugin', 'orca-plugin.json', 'tab Key API: kho key cùng cổng', 'tab Key API: kho mật khẩu cùng cổng'),
    # Các nhánh mới của bước 1.
    ('b1-7: câu tổng xanh khi còn key đỏ', 'plugin', K + 'panel.tsx', "  if (canXuLy) return { tone: 'warning', cau: dau, phu: xuLy.trim() }\n", ''),
    ('b1-8: câu tổng xanh khi cổng chưa có token', 'plugin', K + 'panel.tsx', 'if (c && !c.coToken)\n', 'if (false)\n'),
    ('b1-9: mã 429 ra mặt chính khung key', 'plugin', K + 'panel.tsx', "chu: 'Đang nghỉ', them: `${d.cham90", "chu: 'Đang nghỉ', them: `(mã 429) ${d.cham90"),
    ('b1-10: «Xóa» không hỏi xác nhận', 'plugin', K + 'panel.tsx', 'onPress={() => set(xoaChoAtom, d.id)}', "onPress={() => void yeuCau('key.xoa', { id: d.id })}"),
    ('b1-11: xóa nhầm key đầu danh sách', 'plugin', K + 'panel.tsx', "yeuCau('key.xoa', { id: d.id })", "yeuCau('key.xoa', { id: k.keys[0].id })"),
    ('b1-12: nút mở trang cho nhà tự nhập', 'plugin', K + 'panel.tsx', ' && !!linkNha && !nhaObj?.tuNhap', ' && !!linkNha'),
    ('b1-13: «chờ thử lại» đếm cả key đã tắt / mất / khóa gửi', 'plugin', K + 'panel.tsx', '  d.bat && !d.choXoa && !d.matKhoa && !d.khoaGui && !d.nghiDen && !d.hetMoiModel402 && (', '  !d.nghiDen && !d.hetMoiModel402 && ('),
    ('b1-14: link bị chặn in mã thô', 'plugin', K + 'panel.tsx', "chu: `Không mở ${kq.host ?? 'link'}: ${chu(kq.lyDo)}.`", "chu: `Không mở ${kq.host ?? 'link'}: ${kq.lyDo}.`"),
    ('b1-15: «Thử key» hiện ở key chờ xóa / mất', 'plugin', K + 'panel.tsx', '{d.choXoa || d.matKhoa ? null : (', '{false ? null : ('),
    ('b1-16: key xanh không nói số lượt hôm nay', 'plugin', K + 'panel.tsx', "chu: 'Dùng được', them: `Hôm nay đã dùng ${d.luot} lượt.` }", "chu: 'Dùng được' }"),
    ('b1-17: «gần hết lượt» xét trước «chờ thử lại»', 'plugin', K + 'panel.tsx', "if (d.maLoi === 'key_hong' || d.maLoi === 'nha_402' || (d.maLoi === 'model_402' && !d.nghiModel402)) return { nhom: 'vang'", "if (!d.cham90 && (d.maLoi === 'key_hong' || d.maLoi === 'nha_402' || (d.maLoi === 'model_402' && !d.nghiModel402))) return { nhom: 'vang'"),
    ('b1-18: «Đã xóa key» báo trong khung «Lưu key mới»', 'plugin', K + 'panel.tsx', "set(thongBao, { tone: 'success', chu: `Đã xóa key ${d.nhan}.` })\n                    set(ketQuaLuu, null)", "set(ketQuaLuu, { tone: 'success', chu: `Đã xóa key ${d.nhan}.` })"),
    # Phản biện chỉ đọc PR #12.
    ('b1-19: mọi key đang nghỉ mà thiếu token: câu tổng không nhắc', 'plugin', K + 'panel.tsx', "bạn không cần làm gì.'}${xuLy}${thieuToken}${congHong}`", "bạn không cần làm gì.'}${xuLy}${congHong}`"),
    ('b1-20: nhà tự nhập: khung key đỏ không chỉ đường tới trang lấy key', 'plugin', K + 'panel.tsx', '<Text size="sm" muted>{`Trang lấy key (anh tự nhập, tự mở): ${linkNha}`}</Text>', 'null'),
    ('b1-21: bộ dò bỏ mẫu «key … Credential Manager»', 'plugin', K + 'chu-cam.ts', ',\n  /\\bkeys?\\b(?:(?!token)[^.\\n]){0,60}credential\\s+manager/iu', ''),
    ('b1-22: tệp lịch sử được miễn mà thiếu dòng đầu', 'plugin', '../docs/key-api/MO-TA-MAN-HINH-PR7.txt', 'BẢN GHI LỊCH SỬ: ', ''),
    # Xác nhận hẹp Neon PR #12 (4 NHẸ).
    ('b1-23: bộ dò bỏ chiều «Credential Manager … key»', 'plugin', K + 'chu-cam.ts', ",\n  /credential\\s+manager(?:(?!token)[^.;\\n]){0,60}\\bkeys?\\b/iu\n]", '\n]'),
    ('b1-24: MA_CHU nói key ở Credential Manager (chiều ngược)', 'plugin', K + 'panel.tsx', 'Kho bí mật của Orca chưa xóa được key', 'Windows Credential Manager chưa xóa được key'),
    ('b1-25: thiet-ke/ nói «kho mật khẩu»', 'plugin', '../thiet-ke/key-api-ux/anh-that-buoc1/README.md', 'Key nằm trong kho bí mật của Orca;', 'Key nằm trong kho mật khẩu Windows;'),
    ('b1-26: tệp .json trong docs/ nói «kho mật khẩu»', 'plugin', '../docs/key-api/model-de-xuat-muse-18-12.json', '[', '["key nằm trong kho mật khẩu Windows",'),
    ('b1-27: cap_nhat_khuyen_mai.py nói «kho mật khẩu»', 'plugin', '../cong-cu/cap_nhat_khuyen_mai.py', '\nimport ', '\n# key nằm trong kho mật khẩu Windows\nimport '),
    ('b1-28: «chờ thử lại» đếm key khóa gửi', 'plugin', K + 'panel.tsx', '  d.bat && !d.choXoa && !d.matKhoa && !d.khoaGui && !d.nghiDen && !d.hetMoiModel402 && (', '  d.bat && !d.choXoa && !d.matKhoa && !d.nghiDen && !d.hetMoiModel402 && ('),
    # --- Bước 2 (bố cục 4 thẻ): mỗi ca gắn tên phép thử mong đợi trong ca-sai-mong.json ---
    ('b2-1: câu tổng chỉ tới thẻ cũ «Cổng»', 'plugin', K + 'panel.tsx', "'Mở thẻ «Nâng cao», mục «Đường nội bộ cho OpenCode» để xem lý do.'", "'Mở thẻ «Cổng» để xem lý do.'"),
    ('b2-2: goi_cong.py chỉ tới thẻ cũ «Cổng»', 'plugin', '../cong-cu/key-api/goi_cong.py', 'xem thẻ «Nâng cao», mục «Đường nội bộ cho OpenCode» trên bảng', 'xem thẻ «Cổng» trên bảng'),
    ('b2-3: bỏ câu tổng trên thanh thẻ', 'plugin', K + 'panel.tsx', '  const tong = cauTong(read(keysAtom), read(congAtom))\n', '  const tong = null as ReturnType<typeof cauTong>\n'),
    ('b2-4: thẻ đã lưu tên cũ không lùi về thẻ đầu', 'plugin', K + 'panel.tsx', "CAC_THE.some((t) => t.value === dau) ? dau : 'key'", 'dau'),
    ('b2-5: mục Nâng cao mở sẵn', 'plugin', K + 'panel.tsx', 'open={!!mo[id]}', 'open={true}'),
    ('b2-6: bảng Key miễn phí ẩn khi tắt tải tin', 'plugin', K + 'panel.tsx', '      <BangApiMienPhi now={now} loc={loc} bat={!!km?.bat} />\n', '      {km?.bat ? <BangApiMienPhi now={now} loc={loc} bat={!!km?.bat} /> : null}\n'),
    ('b2-7: tin từ mạng không thu gọn', 'plugin', K + 'panel.tsx', 'open={read(tinMo)}', 'open={true}'),
    ('b2-8: kiểm tra nhanh đếm cả key đang nghỉ', 'plugin', K + 'panel.tsx', '  const dung = ds.filter((d) => dungNgay(d)).length\n', '  const dung = ds.length\n'),
    ('b2-9: chuỗi mac-dinh gợi ý bật sẵn chuyển nhà', 'plugin', K + 'worker-key.ts', "{ 'mac-dinh': { dich: dichMacDinh(), nhomDuPhong: null } }", "{ 'mac-dinh': { dich: dichMacDinh(), nhomDuPhong: ['openrouter'] } }"),
    ('b2-10: Nhà khác còn ở thẻ Key', 'plugin', K + 'panel.tsx', '      <ThemKey khoaKho={k.khoa} dsNha={ch?.nha ?? []} />', '      <NhaKhac />\n      <ThemKey khoaKho={k.khoa} dsNha={ch?.nha ?? []} />'),
    ('b2-11: kiểm tra nhanh chỉ 2 dòng', 'plugin', K + 'panel.tsx', '{kiemNhanh(read(keysAtom), c).map(', '{kiemNhanh(read(keysAtom), c).slice(0, 2).map('),
    ('b2-12: Đổi token còn ở thẻ OpenCode', 'plugin', K + 'panel.tsx', '      <KhoiChep muc="json" nhan="Nội dung opencode.json"', '      <TabCong />\n      <KhoiChep muc="json" nhan="Nội dung opencode.json"'),
    # Phản biện Opus bước 2 (3 VỪA + NHẸ kho khóa)
    ('b2-13: câu tổng chỉ «bên dưới»', 'plugin', K + 'panel.tsx', "phu: 'Thêm key đầu tiên ở thẻ «Key»: làm theo 3 bước của khung «Thêm key».' }", "phu: 'Làm theo «Cách dùng» bên dưới để thêm key đầu tiên.' }"),
    ('b2-14: câu tổng không nói cổng hỏng khi mọi key nghỉ', 'plugin', K + 'panel.tsx', '  const congHong = c && !c.dangNghe ?', '  const congHong = false ?'),
    ('b2-15: nút Nguồn không khóa khi sẽ bị từ chối', 'plugin', K + 'panel.tsx', ' disabled={!nguon.moDuoc}', ''),
    ('b2-16: không báo trước link chưa mở được', 'plugin', K + 'panel.tsx', '      {chuaXacMinh ? (', '      {false ? ('),
    ('b2-17: kho khóa ở kiểm tra nhanh chỉ vàng', 'plugin', K + 'panel.tsx', '      ? { ok: false, nang: true, chu: `Kho key', '      ? { ok: false, chu: `Kho key'),
    ('b2-18: nhãn thẻ dài làm tràn 360 px', 'plugin', K + 'panel.tsx', "{ value: 'km', label: 'Miễn phí' }", "{ value: 'km', label: 'Key miễn phí' }"),
    # Kiểm mù PR #16 (Neon)
    ('b2-19: Miễn phí bỏ điều kiện daXacMinh', 'plugin', K + 'panel.tsx', ' || !daXacMinh(loc, now)\n', '\n'),
    ('b2-20: câu tổng chỉ xét congHong trước «không cần làm gì»', 'plugin', K + 'panel.tsx', "${xuLy || thieuToken || congHong ? '.' : ', bạn không cần làm gì.'}", "${congHong ? '.' : ', bạn không cần làm gì.'}"),
    ('b2-21: kiemNhanh bỏ c.khoa', 'plugin', K + 'panel.tsx', '    : k.khoa || c?.khoa\n', '    : k.khoa\n'),
    ('b2-22: Miễn phí luôn mời bấm «Nguồn»', 'plugin', K + 'panel.tsx', "${chuaXacMinh ? 'xem lại trang nguồn khi mở được link, trước khi đăng ký.' : 'bấm «Nguồn» xem lại trước khi đăng ký.'}", 'bấm «Nguồn» xem lại trước khi đăng ký.'),
    ('b2-23: dò dẫn đường bỏ «Mục» chữ hoa', 'plugin', K + 'panel.test.tsx', '[/[mM]ục (?:', '[/mục (?:'),
    ('b2-24: CACH-DUNG.md chỉ thẻ cũ «Cổng»', 'plugin', '../docs/key-api/CACH-DUNG.md', '1. Mở thẻ **OpenCode**, xem khung', '1. Mở thẻ **Cổng**, xem khung'),
    ('b2-25: bảng dùng Date.now() thay đồng hồ chung', 'plugin', K + 'panel.tsx', 'export function gioDungLai(den: number, now = dongHoBang.now()): string {', 'export function gioDungLai(den: number, now = Date.now()): string {'),
    # Xác nhận hẹp PR #16 (NHẸ)
    ('b2-26: moLink dùng Date.now()', 'plugin', K + 'panel.tsx', "xepMau(url, read(locAtom) ?? trangThaiLocRong(), dongHoBang.now())", "xepMau(url, read(locAtom) ?? trangThaiLocRong(), Date.now())"),
    ('b2-27: thẻ Miễn phí dùng Date.now()', 'plugin', K + 'panel.tsx', '  const now = dongHoBang.now()\n  return (\n    <Stack gap="sm">\n      <BangApiMienPhi', '  const now = Date.now()\n  return (\n    <Stack gap="sm">\n      <BangApiMienPhi'),
    ('p16-1: hạn tự hết nào cũng báo nha_429', 'plugin', K + 'cong.ts', 'lyDoNghi ?? this.maTuHet(u, den)', "lyDoNghi ?? 'nha_429'"),
    ('p16-2: chỉ trừ giờ hệ thống khi nạp', 'plugin', K + 'cong.ts', 't = Math.max(0, kdNay - kd0)\n', 't = Math.max(0, gNay - g0)\n'),
    ('p16-3: máy đã khởi động lại vẫn coi cùng phiên', 'plugin', K + 'cong.ts',
     'if (kdNay !== null && khoiDongLai) {', 'if (false) {'),
    ('p16-4: dự phòng giờ hệ thống bỏ chặn dưới 0', 'plugin', K + 'cong.ts',
     ': Math.max(0, gNay - g0, coCon ? daLuu : 0)\n        mocMoi = kdNay !== null', ': gNay - g0\n        mocMoi = kdNay !== null'),
    ('p16-7: xuất hạn chưa kẹp', 'plugin', K + 'cong.ts', '        const den = this.kepHan(c, g)\n        const ra', '        const den = c.den\n        const ra'),
    ('p16-8: nạp không giữ phần đã trôi lúc lưu', 'plugin', K + 'cong.ts',
     'if (coCon && !(chacCungPhien && daLuu - t <= DUNG_SAI_KD_MS)) t = Math.max(t, daLuu)', 'if (false) t = Math.max(t, daLuu)'),
    ('p16-9: không lưu số lần lỗi', 'plugin', K + 'cong.ts', 'const ra: ChuoiLuu = { lan: c.lan,', 'const ra: ChuoiLuu = { lan: 0,'),
    ('p16-10: đợt đã hết lưu không kèm con', 'plugin', K + 'cong.ts', '        else if (con <= 0) ra.con = 0\n', ''),
    ('p16-11: hạn kiểu cũ đè chuỗi theo mốc gốc', 'plugin', K + 'cong.ts', '          if (theoMoc.has(c)) continue\n', ''),
    ('p16-12: lý do tự hết xét cả hạn đã cũ', 'plugin', K + 'cong.ts', '.filter(([, d]) => d >= den)', ''),
    # --- PR #9 vòng 5: mốc gốc bất biến qua lưu–nạp, lý do tự hết không dung sai, khởi động lại máy có số cụ thể ---
    # Với miễn sàn (chênh ≤ ε), chỉ đặt mốc mới mỗi lần nạp cho cùng kết quả trong cùng phiên máy (sai số làm tròn triệt
    # tiêu — phản biện vòng 5 lần 2), nên ca này là ĐÚNG bản vòng 4: đặt mốc mới mỗi lần nạp và sàn chặt.
    ('p17-1: đặt mốc gốc mới mỗi lần nạp, sàn chặt (bản vòng 4)', 'plugin', K + 'cong.ts',
     'if (coCon && !(chacCungPhien && daLuu - t <= DUNG_SAI_KD_MS)) t = Math.max(t, daLuu)\n      }\n      const con = Math.max(0, dai - t) // mọi nhánh cho t ≥ 0, nên con ≤ dai\n', 't = Math.max(t, daLuu)\n      }\n      const con = Math.max(0, dai - t) // mọi nhánh cho t ≥ 0, nên con ≤ dai\n      if (kdNay !== null) return { con, goc: { dai: con, kd: kdNay, g: gNay } }\n'),
    ('p17-2: lý do tự hết dung sai 1 s', 'plugin', K + 'cong.ts', '.filter(([, d]) => d >= den)', '.filter(([, d]) => d >= den - 1000)'),
    ('p17-3: nhận ra khởi động lại mà bỏ giờ hệ thống', 'plugin', K + 'cong.ts',
     't = glHop ? theoLuu(kdNay) : Math.max(kdNay, gNay - g0, coCon ? daLuu : 0)', 't = Math.max(kdNay, coCon ? daLuu : 0)'),
    ('p17-4: nhánh mơ hồ cho hết nghỉ', 'plugin', K + 'cong.ts',
     't = Math.max(0, kdNay - kd0)\n', 't = kdNay - kd0 > DUNG_SAI_KD_MS ? dai : Math.max(0, kdNay - kd0)\n'),
    ('p17-5: sàn lúc lưu không trừ dung sai ở nhánh cùng phiên (sai số ngủ dồn qua lưu–nạp)', 'plugin', K + 'cong.ts',
     'if (coCon && !(chacCungPhien && daLuu - t <= DUNG_SAI_KD_MS)) t =', 'if (coCon) t ='),
    ('p17-6: đồng hồ khởi động theo giờ, giờ lùi coi là khởi động lại máy', 'plugin', K + 'cong.ts',
     '&& kdNay < klD - DUNG_SAI_KD_MS && !theoGio', '&& kdNay < klD - DUNG_SAI_KD_MS'),
    ('p17-7: miễn sàn cả khi đồng hồ khởi động đã lùi so với lúc lưu (khởi động lại không nhận ra)', 'plugin', K + 'cong.ts',
     'const chacCungPhien = kdNay >= klD! && !theoGio', 'const chacCungPhien = !theoGio'),
    ('p17-8: nhận ra khởi động lại chỉ theo mốc gốc, bỏ đồng hồ lúc lưu', 'plugin', K + 'cong.ts',
     'kdNay !== null && kdNay < klD - DUNG_SAI_KD_MS', 'kdNay !== null && kdNay < kd0! - DUNG_SAI_KD_MS'),
    ('p17-9: «theo giờ» so với mốc gốc thay vì lúc lưu', 'plugin', K + 'cong.ts',
     'gNay < glD && Math.abs(kdNay - klD - (gNay - glD))', 'gNay < g0 && Math.abs(kdNay - (kd0 ?? 0) - (gNay - g0))'),
    ('p17-10: nhận `kl` không chặn trên', 'plugin', K + 'cong.ts',
     ' && klSo - kd0 <= daLuu\n', '\n'),
    # --- PR #9 vòng 6: bảng trạng thái (cong-cu/bang-trang-thai-thoi-gian.md) ---
    ('p18-1: giờNay − g0 cho cả đợt (bỏ cận theo lúc lưu)', 'plugin', K + 'cong.ts',
     'Math.min(daLuu + Math.max(0, sauLuu, gNay - (x.gl as number)), Math.max(sauLuu, gNay - g0, daLuu))', 'Math.max(sauLuu, gNay - g0, daLuu)'),
    ('p18-2: kiểm chéo kl cộng dung sai ε', 'plugin', K + 'cong.ts', 'klSo - kd0 <= daLuu', 'klSo - kd0 <= daLuu + DUNG_SAI_KD_MS'),
    ('p18-3: chỉ dùng cận theo lúc lưu (bỏ min với mốc gốc)', 'plugin', K + 'cong.ts',
     'Math.min(daLuu + Math.max(0, sauLuu, gNay - (x.gl as number)), Math.max(sauLuu, gNay - g0, daLuu))', 'daLuu + Math.max(0, sauLuu, gNay - (x.gl as number))'),
    ('p18-4: không có uptime mà vẫn dùng cận theo lúc lưu', 'plugin', K + 'cong.ts', 'glHop && klSo !== null ? theoLuu(0)', 'glHop ? theoLuu(0)'),
    ('p18-5: bỏ nhánh uptime lỗi lúc đặt (ô 31)', 'plugin', K + 'cong.ts',
     '} else if (kd0 === null && kdNay !== null && glHop && klSo !== null && kdNay >= klSo - DUNG_SAI_KD_MS) {', '} else if (false) {'),
    ('p18-6: không có uptime lúc nạp thì chỉ theo mốc gốc (đổi giờ trước lưu làm gửi sớm, ô 28)', 'plugin', K + 'cong.ts',
     't = glHop && klSo !== null ? theoLuu(0) : Math.max(0, gNay - g0, coCon ? daLuu : 0)', 't = Math.max(0, gNay - g0, coCon ? daLuu : 0)'),
    # Bước 3 (20/12/2026): trình hướng dẫn thêm key 3 bước, «Kiểm và lưu», hỏi lại khi key của nhà khác.
    ('b3-1: không hỏi lại khi key trông như của nhà khác', 'plugin', K + 'panel.tsx', '  const lech = nhaLech(o, n.id, dsNha)', '  const lech = null as NhaBang | null'),
    ('b3-2: «Kiểm và lưu» không gọi key.thu', 'plugin', K + 'panel.tsx', "      thu = kq.id ? await yeuCau('key.thu', { id: kq.id })", "      thu = kq.id ? { ok: false, ma: 'thu_chua_kiem_duoc' }"),
    ('b3-4: worker không trả id key vừa lưu', 'plugin', K + 'worker-key.ts', '    return maToken ? { ok: true, id: kq.id, maToken } : { ok: true, id: kq.id }', '    return maToken ? { ok: true, maToken } : { ok: true }'),
    ('b3-5: nhà không cho kiểm trước mà báo «Dùng được»', 'plugin', K + 'panel.tsx', "  if (thu?.ok) return { tone: token ? 'warning' : 'success'", "  if (thu?.ok || thu?.ma === 'thu_chua_kiem_duoc') return { tone: token ? 'warning' : 'success'"),
    ('b3-6: đang hỏi lại mà nút «Kiểm và lưu» vẫn bấm được', 'plugin', K + 'panel.tsx', 'const tat = !!khoaKho || !o.trim() || !!lech || dang', 'const tat = !!khoaKho || !o.trim() || dang'),
    ('b3-7: nhà tự nhập lên đầu danh sách', 'plugin', K + 'them-key.ts', '    if (i < 0) return 10_000', '    if (i < 0) return -1'),
    ('b3-8: bước 1 hiện nhà tự nhập chưa xác nhận', 'plugin', K + 'panel.tsx', 'ds.filter((n) => !n.tuNhap || n.daXacNhan)', 'ds.filter((n) => !n.tuNhap || true)'),
    ('b3-9: kho khóa mà «Kiểm và lưu» vẫn bấm được', 'plugin', K + 'panel.tsx', 'const tat = !!khoaKho || !o.trim()', 'const tat = !o.trim()'),
    # Không có ca «bấm hai lần gửi key hai lần»: ô key bị xóa NGAY khi bấm nên nút đã tắt; bỏ cờ `dangLuu` hay `|| dang`
    # không đổi hành vi (ca tương đương, chạy thử 20/12/2026 HỞ đúng như vậy). Phép thử vẫn giữ nút tắt khi đang lưu.
    ('b3-12: nhaLech không cắt khoảng trắng', 'plugin', K + 'panel.tsx', '  const id = nhaCuaTienTo(khoa.trim())', '  const id = nhaCuaTienTo(khoa)'),
    ('b3-13: bước 2 nhà tự nhập có nút mở link', 'plugin', K + 'panel.tsx', "          {n.tuNhap ? (\n            n.linkKey ? <Text size=\"sm\" muted>{`Trang lấy key (anh tự nhập, tự mở): ${n.linkKey}`}</Text> : null\n          ) : (", "          {false ? (\n            null\n          ) : ("),
    ('b3-14: bước 2 mở link không qua bộ lọc', 'plugin', K + 'panel.tsx', 'variant="outline" onPress={() => moLink(n.linkKey)}>\n                Mở trang lấy key', 'variant="outline" onPress={() => shell.openExternal(n.linkKey)}>\n                Mở trang lấy key'),
    ('b3-15: kho khóa mà bước 1 không nói lý do', 'plugin', K + 'panel.tsx', '  const khoaLoi = khoaKho ? <Callout tone="danger" title="Tạm chưa thêm được key">{chu(khoaKho)}</Callout> : null', '  const khoaLoi = null'),
    ('b3-16: «Lưu vào nhà đúng» không đổi nhà', 'plugin', K + 'panel.tsx', '                    set(nhaNhap, lech.id)\n', ''),
    # Muse soát chữ (20/12/2026): Cloudflare thiếu Account ID phải chặn nút; chưa kiểm được thì không đẩy sang OpenCode.
    ('b3-17: Cloudflare thiếu Account ID mà nút vẫn bật', 'plugin', K + 'panel.tsx', 'const tat = !!khoaKho || !o.trim() || !!lech || dang || thieuTk', 'const tat = !!khoaKho || !o.trim() || !!lech || dang'),
    ('b3-18: chưa kiểm được mà vẫn chỉ sang OpenCode', 'plugin', K + 'panel.tsx', '            {kq.dungDuoc ? <Text size="sm">Dùng với OpenCode', '            {true ? <Text size="sm">Dùng với OpenCode'),
    # Phản biện Opus (20/12/2026): chỉ 401 mới tự bỏ key; bỏ đúng key vừa lưu; nhà tự nhập mất xác nhận thì về bước 1.
    ('b3-22: nhà tự nhập mất xác nhận vẫn mở bước 3', 'plugin', K + 'panel.tsx', [('  const nha = nhaChonDuoc(dsNha).find((x) => x.id === read(nhaNhap)) ?? null', '  const nha = dsNha.find((x) => x.id === read(nhaNhap)) ?? null'), ('  const n = nhaChonDuoc(ds).find((x) => x.id === read(nhaNhap)) ?? null', '  const n = ds.find((x) => x.id === read(nhaNhap)) ?? null')], ''),
    # Kiểm mù Codex PR #17 (20/12/2026).
    ('b4-1: bỏ tiền tố Google dạng mới AQ.', 'plugin', K + 'tien-to-key.ts', "google: ['AIza', 'AQ.']", "google: ['AIza']"),
    ('b4-2: worker bỏ cổng fail-closed', 'plugin', K + 'kho-key.ts', "    if (!goc || !laGocHopLe(goc) || o.noiNhan !== goc) return { ok: false, ma: 'noi_nhan_lech' }\n    if (urlGhim", "    if (!goc || !laGocHopLe(goc)) return { ok: false, ma: 'noi_nhan_lech' }\n    if (urlGhim"),
    ('b4-3: bảng không đòi xác nhận tên máy nhận', 'plugin', K + 'panel.tsx', 'const chuaXacNhan = canXacNhan && (!n.goc || read(noiNhanXacNhan) !== n.goc)', 'const chuaXacNhan = false'),
    ('b4-4: quay lại không xóa key nháp', 'plugin', K + 'panel.tsx', "  luotNhap++\n  set(khoaNhap, '')\n", "  luotNhap++\n"),
    ('b4-6: kết quả lượt cũ đè biểu mẫu mới', 'plugin', K + 'panel.tsx', "    if (cungLuot()) {\n      set(thongBao, null)", "    if (true) {\n      set(thongBao, null)"),
    ('b4-7: key chưa kiểm vào số dùng được', 'plugin', K + 'panel.tsx', "const dungNgay = (d: DongKey, m = mauKey(d)) => d.daKiem !== false && (", "const dungNgay = (d: DongKey, m = mauKey(d)) => true && ("),
    ('b4-8: câu Mistral khẳng định tuyệt đối', 'plugin', K + 'them-key.ts', "loiIch: 'Có thể phải nạp tiền mới dùng được API, tùy tài khoản và gói.'", "loiIch: 'Không còn miễn phí: phải nạp tiền mới dùng được.'"),
    ('b4-9: host ảnh mẫu đổi đuôi tên miền', 'plugin', K + 'nha-cung-cap.ts', "hostCuaBase(NHA[id as IdNhaCo].baseUrl) :", "hostCuaBase(NHA[id as IdNhaCo].baseUrl).replace(/\\.com$/, '.ai') :"),
    ('b4-10: câu sau lỗi nối lại câu chung', 'plugin', K + 'panel.tsx', "  if (ma === 'key_trung') return 'Ô «Key» đã được xóa.'\n", ''),
    ('b4-11: worker không ghi đã xác thực khi Thử key đạt', 'plugin', K + 'worker-key.ts', '        await kho.danhDauKiem(id).catch(() => false)\n', ''),
    ('b4-12: câu bước 3 nói gửi đi kiểm cả khi nhà không có điểm kiểm', 'plugin', K + 'panel.tsx', "          {n.coDiemKiem === false\n", "          {false\n"),
    # Phản biện Opus 2 (20/12/2026).
    ('b4-13: lượt gửi bị lỗi tính là đã xác thực', 'plugin', K + 'cong.ts', "    this.tk(u.key.id).daDuoc = true\n", ''),
    ('b4-14: key đã lưu mang tiền tố nhà khác vẫn gửi', 'plugin', K + 'nha-cung-cap.ts', "  if (key.khoa !== undefined && tienToLech(key.khoa, key.nha)) return { ok: false, lyDo: 'tien_to_lech' }", "  if (false) return { ok: false, lyDo: 'tien_to_lech' }"),
    # Thủy Còi 20/12/2026: goi_cong.py chết khi in tiếng Việt trên console/ống cp1252 (python -I bỏ qua PYTHONIOENCODING).
    ('py-utf8-1: goi_cong.py không đổi luồng ra sang UTF-8', 'py', 'goi_cong.py', '    dat_utf8()\n    try:', '    try:'),
    ('py-utf8-2: dat_utf8 không đổi mã', 'py', 'goi_cong.py', "            doi(encoding='utf-8', errors='replace')", '            pass'),
    # Xác nhận hẹp Codex PR #17 tại 7be7e8c: một cổng nơi nhận (docs/PHUONG-AN-NOI-NHAN-KEY.md).
    ('nn-1: key.them miễn xác nhận nơi nhận khi tiền tố khớp', 'plugin', K + 'kho-key.ts', "    if (o.noiNhan === undefined || o.noiNhan === '') return { ok: false, ma: 'can_xac_nhan_noi_nhan' }", "    if (nhaCuaTienTo(o.khoa) === o.nha) o.noiNhan = gocNha(o.nha) ?? undefined\n    if (o.noiNhan === undefined || o.noiNhan === '') return { ok: false, ma: 'can_xac_nhan_noi_nhan' }"),
    ('nn-2: nhà tự nhập miễn xác nhận nơi nhận của key', 'plugin', K + 'kho-key.ts', [("    if (o.noiNhan === undefined || o.noiNhan === '') return { ok: false, ma: 'can_xac_nhan_noi_nhan' }", "    if ((o.noiNhan === undefined || o.noiNhan === '') && urlGhim === undefined) return { ok: false, ma: 'can_xac_nhan_noi_nhan' }"), ("    if (!goc || !laGocHopLe(goc) || o.noiNhan !== goc) return { ok: false, ma: 'noi_nhan_lech' }\n    if (urlGhim !== undefined && o.urlNhan !== urlGhim) return { ok: false, ma: 'noi_nhan_lech' }\n", "    if (urlGhim === undefined && (!goc || !laGocHopLe(goc) || o.noiNhan !== goc)) return { ok: false, ma: 'noi_nhan_lech' }\n")], ''),
    ('nn-3: phieuGui bỏ so origin cấu hình với ghim.goc', 'plugin', K + 'nha-cung-cap.ts', "  if (originCua(base) !== g.goc) return { ok: false, lyDo: 'noi_nhan_doi' }\n", ''),
    ('nn-4: coi ghim chỉ có tên nhà là đã xác nhận nơi nhận', 'plugin', K + 'nha-cung-cap.ts', "  if (!laGocHopLe(g.goc)) return { ok: false, lyDo: 'chua_xac_nhan_noi_nhan' }\n  if (originCua(base) !== g.goc)", '  if (g.goc !== undefined && originCua(base) !== g.goc)'),
    ('nn-5: goiRa nhận phiếu giả hay URL khác URL của phiếu', 'plugin', K + 'goi-ra.ts', "    if (yc.phieu !== undefined && (!laPhieu(yc.phieu) || url !== yc.phieu.url)) throw new LoiGoiRa('noi_nhan_lech')", "    if (false) throw new LoiGoiRa('noi_nhan_lech')"),
    ('nn-6: xác nhận nơi nhận ghi lỗi vẫn đặt ghim', 'plugin', K + 'kho-key.ts', '        } catch {\n          loiGhi++\n        }\n      }\n      return { ok: true, so, boQua, loiGhi }', '        } catch {\n          this.ghim.set(m.id, moi)\n          loiGhi++\n        }\n      }\n      return { ok: true, so, boQua, loiGhi }'),
    ('nn-7: xác nhận key cũ không so origin với cấu hình', 'plugin', K + 'kho-key.ts', "      if (!goc || !laGocHopLe(goc) || o.noiNhan !== goc) return { ok: false, ma: 'noi_nhan_lech' }\n      const url", "      if (!goc || !laGocHopLe(goc)) return { ok: false, ma: 'noi_nhan_lech' }\n      const url"),
    ('nn-8: bảng không xóa key nháp khi nơi nhận đổi', 'plugin', K + 'panel.tsx', '  if (b && !(b.nha === read(nhaNhap) && banNhapKhop(n))) {', '  if (false) {'),
    ('nn-9: nhà tự nhập không hỏi xác nhận nơi nhận của key', 'plugin', K + 'panel.tsx', 'const canXacNhan = !!o.trim() && !lech && !khopTienTo(o.trim(), n.id)', 'const canXacNhan = !!o.trim() && !lech && !n.tuNhap && !khopTienTo(o.trim(), n.id)'),
    ('nn-10: «Lưu vào nhà khác» không gắn lại bản nháp', 'plugin', K + 'panel.tsx', '                    set(banNhap, lech.goc && !read(chuoiLoi) ? noiCua(lech) : null)\n', ''),
    ('nn-11: sửa ô khi đang lưu chỉ xóa kết quả lúc rảnh', 'plugin', K + 'panel.tsx', '            set(ketQuaLuu, null)\n            // Bản nháp gắn', '            if (!read(dangLuu)) set(ketQuaLuu, null)\n            // Bản nháp gắn'),
    ('nn-12: kết quả lượt cũ bị bỏ khi anh đã sửa ô', 'plugin', K + 'panel.tsx', '      set(thongBao, { tone: cau.tone, chu: `Key bạn bấm «Kiểm và lưu» trước đó: ${cau.chu}` })', '      void cau'),
    ('nn-13: xét cấm model / gần hạn mức trước đã kiểm', 'plugin', K + 'panel.tsx', '  if (d.daKiem === false) {\n    const them = d.nghiModel', '  if (d.daKiem === false && !d.nghiModel && !d.cham90) {\n    const them = d.nghiModel'),
    ('nn-14: đánh dấu thành công ngay khi nhận tiêu đề 2xx', 'plugin', K + 'cong.ts', '      try {\n        if (stream) await this.chuyenLuong(', '      this.xongHopLe(u)\n      try {\n        if (stream) await this.chuyenLuong('),
    ('nn-15: chỉ ghi đã xác thực khi bảng mở', 'plugin', K + 'worker-key.ts', '            if (kho.ds().find((m) => m.id === id)?.kiemDat === false && (await kho.danhDauKiem(id).catch(() => false))) baoDoi()', '            void 0'),
    ('nn-19: dữ liệu ảnh thiếu cờ điểm kiểm', 'plugin', K + 'du-lieu-chup.ts', ', coDiemKiem: coDiemKiemMau(id), ...them', ', ...them'),
    ('nn-20: cổng báo key hỏng khi key chưa xác nhận nơi nhận', 'plugin', K + 'cong.ts', '      if (!uv.ds.length && uv.chuaXacNhan) {', '      if (false) {'),
    ('nn-21: xác nhận key cũ nhà tự nhập đổi URL của ghim', 'plugin', K + 'kho-key.ts', [('(url !== undefined && g.url !== url)', '(false)'), ("        if (xg.ok || xg.lyDo !== 'chua_xac_nhan_noi_nhan') {", "        if (xg.ok || (xg.lyDo !== 'chua_xac_nhan_noi_nhan' && xg.lyDo !== 'url_doi')) {")], ''),
    ('nn-22: bảng gửi xác nhận riêng của key khi chưa tích ô', 'plugin', K + 'panel.tsx', 'xacNhanKey: xacNhan || undefined }', 'xacNhanKey: nhap?.goc }'),
    ('nn-23: worker không đòi xác nhận riêng cho key không rõ tiền tố', 'plugin', K + 'kho-key.ts', "    if (!khopTienTo(o.khoa, o.nha) && o.xacNhanKey !== goc) return { ok: false, ma: 'can_xac_nhan_noi_nhan' }\n", ''),
    # Xác nhận hẹp Codex lần 2 PR #17 tại 09537d6.
    ('nn-26: bảng bỏ lý do khóa nhà không còn / thiếu Account ID', 'plugin', K + 'nha-cung-cap.ts', '  return x.ok ? null : x.lyDo', "  return x.ok || x.lyDo === 'nha_khong_co' || x.lyDo === 'thieu_tai_khoan' ? null : x.lyDo"),
    ('nn-27: «Thử key» đổi lý do nhà không còn / thiếu Account ID', 'plugin', K + 'worker-key.ts', "    if (!pg.ok) return { ok: false, ma: kho.ghimHongCua(id) ? 'ghim_hong' : pg.lyDo }", "    if (!pg.ok) return { ok: false, ma: kho.ghimHongCua(id) ? 'ghim_hong' : pg.lyDo === 'nha_khong_co' || pg.lyDo === 'thieu_tai_khoan' ? 'nha_chua_xac_nhan' : pg.lyDo }"),
    ('nn-28: lỗi ghi khi xác nhận tính là key bỏ qua', 'plugin', K + 'kho-key.ts', '          loiGhi++\n', '          boQua++\n'),
    ('nn-29: không ghi được key nào vẫn báo xác nhận thành công', 'plugin', K + 'worker-key.ts', "    if (kq.so === 0 && kq.loiGhi > 0) return { ok: false, ma: 'xac_nhan_ghi_loi', so: 0, boQua: kq.boQua, loiGhi: kq.loiGhi }\n", ''),
    ('nn-30: lỗi ghi khi xác nhận lại khuyên xóa key', 'plugin', K + 'panel.tsx', 'vẫn bị khóa, bấm lại nút xác nhận sau ít phút, không cần xóa key.', 'vẫn bị khóa, xóa key đó rồi lưu lại.'),
    ('nn-33: mất nhà đang chọn xóa nháp mà không báo', 'plugin', K + 'panel.tsx', '      if (coNhap) bao()\n', ''),
    ('nn-34: câu «Lưu vào …» không nêu tên máy nhận mới', 'plugin', K + 'panel.tsx', "`Bấm «Lưu vào ${lech.ten}»: key sẽ được gửi tới ${lech.host}${lech.coDiemKiem === false ? ' khi dùng' : ' để kiểm'}.`", '`Bấm «Lưu vào ${lech.ten}».`'),
    # Phản biện Opus trước khi báo xong (lần 2).
    ('nn-35: khung xác nhận liệt kê cả key thiếu dữ liệu', 'plugin', K + 'panel.tsx', "const cho = keys.filter((d) => !d.choXoa && d.khoaGui === 'chua_xac_nhan_noi_nhan')", 'const cho = keys.filter((d) => !d.choXoa && !!d.khoaGui)'),
    ('nn-38: hai «Thử key» đồng thời cùng gửi', 'plugin', K + 'worker-key.ts', '        if (dang && conMoi && dang.phien.st === phien.st && dang.phien.theHe === phien.theHe && dang.phien.cong === phien.cong) return { kq: dang.p }\n', ''),
    # Xác nhận hẹp Codex lần 3 PR #17 tại 2819731 (mô hình chờ kích hoạt theo mã lượt, docs §10; nút xác nhận theo id).
    ('nn-44: xác nhận ghim cả key cùng nhà ngoài danh sách nút', 'plugin', K + 'kho-key.ts', '      for (const id of ids) {\n        const m = this.meta.find((x) => x.id === id)', '      for (const m0 of this.meta.filter((x) => x.nha === nha)) {\n        const m = m0'),
    ('nn-45: xác nhận không xét lại điều kiện từng key (Account ID)', 'plugin', K + 'kho-key.ts', "        if (xg.ok || xg.lyDo !== 'chua_xac_nhan_noi_nhan') {", '        if (xg.ok && false) {'),
    ('nn-46: nút xác nhận gửi cả key cùng nhà bị chặn vì lý do khác', 'plugin', K + 'panel.tsx', 'cho.filter((d) => d.nha === n.id).map((d) => d.id)', 'keys.filter((d) => d.nha === n.id).map((d) => d.id)'),
    # Xác nhận hẹp Codex lần 4 tại 3f3e84f: MỘT điểm áp theo thế hệ (docs §10). Các ca nn-16..18, 24, 25, 31, 32, 36, 37, 39..43,
    # 47..54 đã XÓA: chúng đổi mục chờ / mã lượt / vòng hỏi của cơ chế tự kiểm lại Google mà anh Dũng chốt bỏ hẳn (20/12/2026).
    ('nn-55: điểm áp bỏ so thế hệ', 'plugin', K + 'worker-key.ts', "    if (dangDoi.has(id) || theHeCua(id) !== phien.theHe || !phien.cong || phien.cong !== st.cong || !m || m.choXoa) return 'luot_het'", "    if (!phien.cong || phien.cong !== st.cong || !m || m.choXoa) return 'luot_het'"),
    ('nn-56: bỏ mọi chặn tắt plugin (điểm áp, đọc thân bị hủy, bắt lỗi khi đã tắt)', 'plugin', K + 'worker-key.ts', [("    if (!phien || the !== phien.st || !phien.st.dangChay || phien.st.song.signal.aborted) return 'da_tat'", "    if (!phien) return 'da_tat'"), ("        if (ctl.signal.aborted && st.song.signal.aborted) return { ok: false, ma: 'da_tat' }\n        return { ok: false, ma: 'khong_ket_noi' }\n", "        than = new Uint8Array(0)\n"), ("    } catch (e) {\n      if (ctl.signal.aborted && st.song.signal.aborted) return { ok: false, ma: 'da_tat' }\n", "    } catch (e) {\n")], ''),
    ('nn-57: lần thử mới dùng chung lần gửi khác thế hệ', 'plugin', K + 'worker-key.ts', 'if (dang && conMoi && dang.phien.st === phien.st && dang.phien.theHe === phien.theHe && dang.phien.cong === phien.cong)', 'if (dang && conMoi)'),
    ('nn-58: tắt / bật / xóa key không tăng thế hệ', 'plugin', K + 'worker-key.ts', '        theHe.set(id, theHeCua(id) + 1)\n', ''),
    ('nn-60: cổng chụp thế hệ lúc áp thay vì lúc gửi', 'plugin', K + 'worker-key.ts', '          void apKetQua(id, phien as PhienGui, async () => {', '          void apKetQua(id, phienGui(id), async () => {'),
    ('nn-61: nhãn «Thử key» lượt cũ ghi đè lượt mới', 'plugin', K + 'panel.tsx', '  if (luotThu.get(id) !== luot) return\n', ''),
    ('nn-62: nút xác nhận không chia lô theo giới hạn worker', 'plugin', K + 'panel.tsx', '    const lo = ids.slice(i, i + TOI_DA_ID_XAC_NHAN)', '    const lo = ids'),
    # Phản biện Opus lần 4 (tại 9f581b1): đường áp / đường gửi không qua thế hệ.
    ('nn-63: key.ds suy «đã kiểm» từ cờ trong bộ nhớ của cổng', 'plugin', K + 'worker-key.ts', '      return { ...m, daKiem: m.kiemDat !== false, khoaGui:', '      return { ...m, daKiem: m.kiemDat !== false || !!tt?.daDuoc, khoaGui:'),
    ('nn-64: key.ds ghi «đã xác thực» từ cờ của cổng (không qua điểm áp)', 'plugin', K + 'worker-key.ts', "      const tt = st.cong?.tinhTrangKey({ id: m.id, nha: m.nha, khoa: '', bat: m.bat, duAn: m.duAn, gioiHanNgay: m.gioiHanNgay })\n", "      const tt = st.cong?.tinhTrangKey({ id: m.id, nha: m.nha, khoa: '', bat: m.bat, duAn: m.duAn, gioiHanNgay: m.gioiHanNgay })\n      if (tt?.daDuoc && m.kiemDat === false) void kho.danhDauKiem(m.id).catch(() => {})\n"),
    ('nn-65: cổng không xét lại phiên / thế hệ ngay trước khi gửi ứng viên kế', 'plugin', K + 'cong.ts', '      if (this.nguon.phienConDung && !this.nguon.phienConDung(u.key.id, u.phien)) continue\n', ''),
    ('nn-66: cổng chụp phiên lúc gửi thay vì lúc chọn ứng viên', 'plugin', K + 'cong.ts', [('        ds.push({ key, model: d.model, dich: x, phien: this.nguon.phienGui?.(key.id) })', '        ds.push({ key, model: d.model, dich: x })'), ('      if (this.nguon.phienConDung && !this.nguon.phienConDung(u.key.id, u.phien)) continue\n', '      u.phien = this.nguon.phienGui?.(u.key.id)\n      if (this.nguon.phienConDung && !this.nguon.phienConDung(u.key.id, u.phien)) continue\n')], ''),
    ('nn-67: bản lưu dựng lại trạng thái của key đã xóa', 'plugin', K + 'cong.ts', '    for (const id of this.daBo) delete o.keys[id]\n    for (const k of Object.keys(o.nghi)) if (cuaKeyBo(k)) delete o.nghi[k]\n', ''),
    # Phản biện Opus lần 5 (tại b88da4c): cổng áp phản hồi riêng của key không qua phiên chụp; bảng tự xin xóa thiếu thế hệ.
    ('nn-70: cổng cho key nghỉ vì bị từ chối khi key đã đổi trạng thái', 'plugin', K + 'cong.ts', '      if (this.conDung(u)) {\n        this.nghiLoiKey(u.key, u.model, qd.phamVi, qd.ma as LyDoKey)', '      if (true) {\n        this.nghiLoiKey(u.key, u.model, qd.phamVi, qd.ma as LyDoKey)'),
    ('nn-71: cổng ghi «lỗi gần nhất» khi key đã đổi trạng thái', 'plugin', K + 'cong.ts', '      if (this.conDung(u)) t.maLoi = maCuoi', '      t.maLoi = maCuoi'),
    ('nn-72: cổng quên chuỗi lỗi khi key đã đổi trạng thái', 'plugin', K + 'cong.ts', '    if (this.conDung(u)) this.quenLoi(u.key.id, u.model)', '    this.quenLoi(u.key.id, u.model)'),
    # Xác nhận hẹp Codex lần 5 tại 3c9fb74: CẮT PHẠM VI (Thủy Còi theo anh Dũng, 20/12/2026). Đã XÓA b3-3, b3-11, b3-19, b3-20,
    # b3-21, nn-68, nn-73, nn-74 (đường bảng TỰ xin xóa key sau 401 đã gỡ: chỉ anh bấm «Xóa key»), b4-5, nn-59 (bộ đếm «401 lần
    # đầu / sau 1 phút» của Google đã gỡ: mọi 401 cùng một câu), nn-69 (tăng thế hệ hai lần thay bằng hàng đợi theo key).
    ('nn-75: bảng tự xóa key sau 401', 'plugin', K + 'panel.tsx', "      thu = kq.id ? await yeuCau('key.thu', { id: kq.id }).catch(() => ({ ok: false, ma: 'loi_noi_bo' })) : { ok: false, ma: 'loi_noi_bo' }\n", "      thu = kq.id ? await yeuCau('key.thu', { id: kq.id }).catch(() => ({ ok: false, ma: 'loi_noi_bo' })) : { ok: false, ma: 'loi_noi_bo' }\n      if (thu.ma === 'key_hong' && kq.id) await yeuCau('key.xoa', { id: kq.id }).catch(() => null)\n"),
    ('nn-76: worker tự tắt key sau 401', 'plugin', K + 'worker-key.ts', "          if (!(st.cong ? st.cong.ghiThuKey(keyThu, ma, so) : false)) return { ok: false, ma: 'luot_het' }\n", "          if (!(st.cong ? st.cong.ghiThuKey(keyThu, ma, so) : false)) return { ok: false, ma: 'luot_het' }\n          if (r.status === 401) await kho.bat(id, false)\n"),
    ('nn-77: key Google vừa tạo 401 có trạng thái «lần đầu» riêng', 'plugin', K + 'worker-key.ts', "      const keyThu = { id, nha: k.nha, khoa: '', bat: true }\n", "      if (r.status === 401 && k.nha === 'google' && kho.ds().find((m) => m.id === id)?.kiemDat === false) return { ok: false, ma: 'cho_kich_hoat' }\n      const keyThu = { id, nha: k.nha, khoa: '', bat: true }\n"),
    ('nn-78: «Thử key» chụp phiên không chờ hàng đợi của key', 'plugin', K + 'worker-key.ts', '      const { kq } = await theoKey(id, (): { kq: Promise<KqThu> } => {', '      const { kq } = await ((f: () => { kq: Promise<KqThu> }) => Promise.resolve(f()))((): { kq: Promise<KqThu> } => {'),
    ('nn-79: điểm áp không vào hàng đợi của key', 'plugin', K + 'worker-key.ts', [('    theoKey(id, () => {\n      const het = lyDoHet(id, phien)\n      return het', '    (() => {\n      const het = lyDoHet(id, phien)\n      return het'), ("      return het ? { ok: false, ma: het } : ap()\n    })", "      return het ? { ok: false, ma: het } : ap()\n    })()")], ''),
    ('nn-80: tắt / bật / xóa không vào hàng đợi của key', 'plugin', K + 'worker-key.ts', '        void theoKey(id, async () => {\n          try {\n            theHe.set', '        void ((f: () => Promise<void>) => f())(async () => {\n          try {\n            theHe.set'),
    ('nn-81: bỏ dấu «đang đổi trạng thái» (cổng chụp phiên / gửi lúc đang ghi)', 'plugin', K + 'worker-key.ts', [("theHe: dangDoi.has(id) ? -1 : theHeCua(id), cong: st.cong })", "theHe: theHeCua(id), cong: st.cong })"), ("    if (dangDoi.has(id) || theHeCua(id) !== phien.theHe", "    if (theHeCua(id) !== phien.theHe")], ''),
    ('nn-84: «Thử key» gửi key dù lúc chụp còn lệnh đổi trạng thái chưa ghi', 'plugin', K + 'worker-key.ts', "      const het = lyDoHet(id, phien)\n      if (het) return { ok: false, ma: het }\n", ''),
    # --- PR #17 lần 7: xác nhận hẹp Codex lần 6, lỗ hổng Antigravity, kiểm mù Duet lượt cuối (tên mong đợi trong ca-sai-mong.json) ---
    ('nn-85: lệnh đổi trạng thái nhận trường thừa (hình dạng không xét trường lạ)', 'plugin', K + 'worker-key.ts', '  Object.keys(i).every((k) => Object.prototype.hasOwnProperty.call(h, k)) &&\n', ''),
    ('nn-86: key.xoa không kiểm hình dạng lệnh', 'plugin', K + 'worker-key.ts', "      baoDoi()\n      return kq\n    },\n    { id: laIdLenh }\n  )\n  xu(\n    'key.gioiHan',", "      baoDoi()\n      return kq\n    }\n  )\n  xu(\n    'key.gioiHan',"),
    ('nn-87: «Thử key» đạt bắt đầu trước lần bị từ chối vẫn xóa nghỉ', 'plugin', K + 'cong.ts', '      if (!this.moiHon(key.id, so)) return false\n', ''),
    ('nn-88: cổng không ghi số lần gửi bị từ chối', 'plugin', K + 'cong.ts', "        if (qd.phamVi === 'key') this.ghiTuChoi(u.key.id, u.so)\n", ''),
    ('nn-90: «Thử key» đọc thân lỗi vẫn xét kết quả', 'plugin', K + 'worker-key.ts', "        if (ctl.signal.aborted && st.song.signal.aborted) return { ok: false, ma: 'da_tat' }\n        return { ok: false, ma: 'khong_ket_noi' }\n", "        if (ctl.signal.aborted && st.song.signal.aborted) return { ok: false, ma: 'da_tat' }\n        than = new Uint8Array(0)\n"),
    ('nn-91: kết quả gửi từ cổng cũ áp lên cổng mới (bỏ so đối tượng cổng)', 'plugin', K + 'worker-key.ts', ' || phien.cong !== st.cong', ''),
    ('nn-92: «Thử key» coi mọi 403/400 là key bị từ chối', 'plugin', K + 'worker-key.ts', "            : r.status === 403 || r.status === 400\n              ? 'nha_chan'", "            : r.status === 403 || r.status === 400\n              ? 'key_hong'"),
    ('nn-93: bảng không thay kết quả bước 3 sau «Thử key» của chính key đó', 'plugin', K + 'panel.tsx', "  if (kl?.id === id && kl.them) set(ketQuaLuu,", "  if (false) set(ketQuaLuu,"),
    ('nn-94: «Thử key» key khác ghi đè kết quả bước 3', 'plugin', K + 'panel.tsx', '  if (kl?.id === id && kl.them) set(ketQuaLuu,', '  if (kl?.them) set(ketQuaLuu,'),
    ('nn-95: bảng nhận lượt tải cũ về muộn', 'plugin', K + 'panel.tsx', '  if (so < daVeTai) return\n', ''),
    ('nn-96: đổi giới hạn ngày ngoài hàng đợi của key', 'plugin', K + 'worker-key.ts', 'const kq = await doiTrangThai(i.id, () => kho.gioiHan(i.id, i.gioiHanNgay))', 'const kq = await kho.gioiHan(i.id, i.gioiHanNgay)'),
    ('nn-97: đổi token gọi kho bí mật không hạn giờ', 'plugin', K + 'kho-key.ts', 'await hanGio(this.secrets.set(BM_TOKEN, t))', 'await this.secrets.set(BM_TOKEN, t)'),
    ('nn-98: xác nhận nơi nhận ngoài hàng đợi của key', 'plugin', K + 'worker-key.ts', '    const kq = await doiTrangThai(ids, () =>\n', '    const kq = await ((_: unknown, f: () => any) => f())(ids, () =>\n'),
    ('nn-99: nút «Thử key» không khóa khi đang thử', 'plugin', K + 'panel.tsx', ' disabled={!!read(thuKq)[d.id]?.dang} onPress={() => thuKey(d.id)}', ' onPress={() => thuKey(d.id)}'),
    ('nn-100: xác nhận nơi nhận không kiểm hình dạng lệnh', 'plugin', K + 'worker-key.ts', "  }, { nha: (v) => typeof v === 'string', noiNhan: (v) => typeof v === 'string', urlNhan: tuyChon((v) => typeof v === 'string'), ids: (v) => Array.isArray(v) })", '  })'),
    ('nn-101: «Thử key» đạt cũ báo ĐẠT dù key vẫn nghỉ', 'plugin', K + 'worker-key.ts', "          if (!daGo) return { ok: false, ma: 'vua_bi_tu_choi' }\n", ''),
    ('nn-102: «Thử key» xét key sai trước cần thanh toán (khác cổng)', 'plugin', K + 'worker-key.ts', "        : isPaymentRequiredError(loi)\n          ? 'nha_402'\n          : isKeyAuthError(loi)\n            ? 'key_hong'\n", "        : isKeyAuthError(loi)\n          ? 'key_hong'\n          : isPaymentRequiredError(loi)\n            ? 'nha_402'\n"),
    ('nn-103: đổi token lỗi ghi không xóa token ghi muộn trong kho bí mật', 'plugin', K + 'kho-key.ts', '          await hanGio(this.secrets.delete(BM_TOKEN)).catch(() => {})\n          await this.ghiCred', '          await this.ghiCred'),
    # --- Kiểm mù Antigravity tại 86ad746 (2 VỪA) ---
    ('nn-104: «Thử key» dùng chung lượt thử bắt đầu trước lần bị từ chối', 'plugin', K + 'worker-key.ts', '        const conMoi = !!dang && !!st.cong && st.cong.moiHon(id, dang.so)\n', '        const conMoi = true\n'),
    ('nn-105: lời từ chối của lượt thử cũ đè lần thử đạt mới hơn', 'plugin', K + 'cong.ts', '    if (truoc && so < truoc.so) return !ma && truoc.dat && this.moiHon(key.id, truoc.so)\n', ''),
    ('nn-106: «Thử key» gửi khi không có cổng (đang khởi động lại)', 'plugin', K + 'worker-key.ts', ' || !phien.cong || phien.cong !== st.cong', ' || phien.cong !== st.cong'),
    ('nn-107: «Thử key» bị từ chối không ghi là lần từ chối mới nhất', 'plugin', K + 'cong.ts', '      this.ghiTuChoi(key.id, so)\n', ''),
    ('nn-108: thử đạt cũ về sau lần thử 401 mới hơn vẫn báo đạt', 'plugin', K + 'cong.ts', 'return !ma && truoc.dat && this.moiHon(key.id, truoc.so)', 'return !ma && this.moiHon(key.id, truoc.so)'),
    ('nn-109: key giả của phép thử có thể mang tiền tố nhà khác', 'plugin', K + 'thu-chung.ts', "export const keyGia = () => ('q' + randomBytes(30)", 'export const keyGia = () => (randomBytes(30)'),
    # --- Xác nhận hẹp Helium + Neon tại e4376f9 (NHẸ) ---
    ('nn-110: khởi động đầu tạo cổng ngoài chuỗi khởi động lại', 'plugin', K + 'worker-key.ts', '    await khoiDongLai(false)\n    if (!st.dangChay) return', '    await taoCong()\n    if (!st.dangChay) return'),
    ('nn-111: lời từ chối của lượt thử cũ (không áp) vẫn báo «bị từ chối»', 'plugin', K + 'worker-key.ts', "          if (!(st.cong ? st.cong.ghiThuKey(keyThu, ma, so) : false)) return { ok: false, ma: 'luot_het' }\n", "          st.cong?.ghiThuKey(keyThu, ma, so)\n"),
    ('nn-112: thử đạt bị chặn vẫn ghi «đã xác thực»', 'plugin', K + 'worker-key.ts', "          if (!daGo) return { ok: false, ma: 'vua_bi_tu_choi' }\n          await kho.danhDauKiem(id).catch(() => false)\n          baoDoi()\n          return { ok: true }", "          await kho.danhDauKiem(id).catch(() => false)\n          baoDoi()\n          return daGo ? { ok: true } : { ok: false, ma: 'vua_bi_tu_choi' }"),
    ('nn-82: lô xác nhận bị từ chối quy thành lỗi ghi kho', 'plugin', K + 'panel.tsx', "{ ...tong, maLo: kq.ma ?? 'loi_noi_bo', chuaChay: ids.length - i }", "{ ...tong, ok: true, ma: 'xac_nhan_mot_phan', loiGhi: (tong.loiGhi ?? 0) + ids.length - i }"),
    ('nn-83: lô xác nhận bị từ chối mà vẫn gọi lô sau', 'plugin', K + 'panel.tsx', "chuaChay: ids.length - i } : kq\n      break\n", "chuaChay: ids.length - i } : kq\n"),
    # Sửa UX kho khóa PR #17: nút chọn nhà bước 1 & nút sang bước dán bước 2 phải tắt, không hiện solid nổi bật.
    ('b3-23: kho khóa mà nút chọn nhà ở bước 1 vẫn bật', 'plugin', K + 'panel.tsx',
     '          disabled={tat}\n          onPress={() => {\n            roiBuocNhap()\n            set(nhaNhap, n.id)',
     '          onPress={() => {\n            roiBuocNhap()\n            set(nhaNhap, n.id)'),
    ('b3-24: kho khóa mà nút chọn nhà Nên chọn vẫn hiện kiểu solid nổi bật', 'plugin', K + 'panel.tsx',
     "          variant={!tat && hd?.nenChon ? 'solid' : 'outline'}",
     "          variant={hd?.nenChon ? 'solid' : 'outline'}"),
    ('b3-25: kho khóa mà nút sang bước dán ở bước 2 vẫn bật', 'plugin', K + 'panel.tsx',
     '              disabled={!!khoaKho}\n              onPress={() => {\n                roiBuocNhap()\n                set(themBuoc, 3)',
     '              onPress={() => {\n                roiBuocNhap()\n                set(themBuoc, 3)'),
    ('b3-26: bỏ nhánh dự phòng congAtom.khoa trong ThemKey', 'plugin', K + 'panel.tsx',
     '  khoaKho = khoaKho ?? read(congAtom)?.khoa ?? null\n', ''),
    # Việc 1 (21/12/2026): bật quét khuyến mại ngay trong tab Key API.
    ('km-1: bỏ khung bật quét khuyến mại ở thẻ Miễn phí', 'plugin', K + 'panel.tsx',
     '      <HopQuetKm bat={bat} loc={loc} soTin={km?.tin.length ?? 0} now={now} />\n', ''),
    ('km-2: không nói trước đích mạng trong khung bật quét khuyến mại', 'plugin', K + 'panel.tsx',
     '        <Switch label="Tải tin khuyến mại" checked={bat} disabled={dang} onChange={(b) => void doiBatKm(b)} />\n        <Text size="sm" muted>{MO_TA_MANG_KM}</Text>\n',
     '        <Switch label="Tải tin khuyến mại" checked={bat} disabled={dang} onChange={(b) => void doiBatKm(b)} />\n'),
    ('km-3: km.bat bật xong không quét ngay', 'plugin', K + 'worker-key.ts',
     '      const kq = await km.kiem(false)\n',
     '      const kq = { ok: true, soTinMoi: 0 }\n'),
    ('km-4: km.bat không lưu cài đặt taiTinKhuyenMai', 'plugin', K + 'worker-key.ts',
     "        await orca.settings.set('taiTinKhuyenMai', i.bat)\n",
     '        void i.bat\n'),
    ('km-5: km.bat bật không cập nhật taiBat trước khi quét', 'plugin', K + 'worker-key.ts',
     '      taiBat = i.bat\n      if (!i.bat) {',
     '      if (!i.bat) {'),
    ('km-6: km.bat không kiểm hình dạng đầu vào', 'plugin', K + 'worker-key.ts',
     "    { bat: (v) => typeof v === 'boolean' }\n  )\n  xu('km.kiem',",
     "  )\n  xu('km.kiem',"),
    # Tắt 5 model lỗi trong cổng Key API (kiểm chất lượng 21/12/2026).
    ('md-9: bỏ tắt 5 model lỗi trong tuBat', 'plugin', K + 'model-de-xuat.ts',
     'export const tuBat = (m: ModelDeXuat) => !m.coTheTinhPhi && !m.tamTat',
     'export const tuBat = (m: ModelDeXuat) => !m.coTheTinhPhi'),
    ('md-10: chuỗi mặc định vẫn giữ model tạm tắt', 'plugin', K + 'model-de-xuat.ts',
     '  MODEL_DE_XUAT.filter((m) => !m.tamTat && m.dich.startsWith(`${NHA_CHUOI_MAC_DINH}/`))\n',
     '  MODEL_DE_XUAT.filter((m) => m.dich.startsWith(`${NHA_CHUOI_MAC_DINH}/`))\n'),
    ('md-11: chuỗi theo việc vẫn giữ model tạm tắt', 'plugin', K + 'model-de-xuat.ts',
     '  return MODEL_DE_XUAT.filter((m) => !m.tamTat && m.viec.includes(v))\n',
     '  return MODEL_DE_XUAT.filter((m) => m.viec.includes(v))\n'),
    ('md-12: bỏ cờ tạm tắt trên model lỗi Groq', 'plugin', K + 'model-de-xuat.ts',
     "{ dich: 'groq/llama-3.3-70b-versatile', viec: ['tieng-viet'], dieuKien: 'Groq: trả lỗi 400 (đã rời gói miễn phí tự phục vụ)', kiemNgay: '2026-12-21', tamTat: true }",
     "{ dich: 'groq/llama-3.3-70b-versatile', viec: ['tieng-viet'], dieuKien: 'Groq: trả lỗi 400 (đã rời gói miễn phí tự phục vụ)', kiemNgay: '2026-12-21' }"),
    ('md-13: bỏ cờ tạm tắt trên 3 model SambaNova 402', 'plugin', K + 'model-de-xuat.ts',
     "const SAMBANOVA_402 = { dieuKien: 'SambaNova: trả lỗi 402 (yêu cầu thanh toán)', kiemNgay: '2026-12-21', tamTat: true } as const",
     "const SAMBANOVA_402 = { dieuKien: 'SambaNova: trả lỗi 402 (yêu cầu thanh toán)', kiemNgay: '2026-12-21', tamTat: false } as const"),
    ('md-14: bảng không gắn nhãn TẠM TẮT cạnh model tạm tắt', 'plugin', K + 'panel.tsx',
     "  const nhan = m.coTheTinhPhi ? 'CÓ THỂ TÍNH PHÍ, không tự bật: ' : m.tamTat ? 'TẠM TẮT, không tự bật: ' : ''",
     "  const nhan = m.coTheTinhPhi ? 'CÓ THỂ TÍNH PHÍ, không tự bật: ' : ''"),
    ('md-15: bỏ chuyển đổi một lần tắt 5 model lỗi khi nạp keyApi.models cũ', 'plugin', K + 'worker-key.ts',
     '      if ((m as Record<string, unknown>)[KHOA_PB_MODEL] !== PHIEN_BAN_MODEL) {',
     '      if (false) {'),
    ('md-16: model.dat không ghi số phiên bản _pb', 'plugin', K + 'worker-key.ts',
     '      await w.set(KHOA_MODEL, { ...m2, [KHOA_PB_MODEL]: PHIEN_BAN_MODEL })',
     '      await w.set(KHOA_MODEL, m2)'),
    ('md-17: luôn tắt lại 5 model tamTat ở mọi lần mở (bỏ kiểm _pb)', 'plugin', K + 'worker-key.ts',
     '      if ((m as Record<string, unknown>)[KHOA_PB_MODEL] !== PHIEN_BAN_MODEL) {',
     '      if (true) {'),
    ('md-18: bỏ chuyển đổi khi đã có số phiên bản cũ', 'plugin', K + 'worker-key.ts',
     '[KHOA_PB_MODEL] !== PHIEN_BAN_MODEL', '[KHOA_PB_MODEL] === undefined'),
    ('md-19: thêm model tạm tắt mà quên nâng phiên bản', 'plugin', K + 'model-de-xuat.ts',
     "{ dich: 'openrouter/google/gemma-4-31b-it:free', viec:", "{ dich: 'openrouter/google/gemma-4-31b-it:free', tamTat: true, viec:"),
    ('d3-1: 402 nghỉ cả key', 'plugin', K + 'loi.ts', "if (err.status === 402) return { ma: 'nha_402', phamVi: 'cap', ...loiKey }", "if (err.status === 402) return { ma: 'nha_402', phamVi: 'key', ...loiKey }"),
    ('kt-1: 5xx có chữ đòi tiền nghỉ cả key', 'plugin', K + 'loi.ts', '  if (err.status < 400 || err.status >= 500) return undefined\n', ''),
    ('kt-2: đọc cả thân lỗi thay vì chỗ quy ước', 'plugin', K + 'loi.ts', "    cau: [e, e?.message, o?.message, o?.detail].find((x) => typeof x === 'string') ?? ''", '    cau: err.message'),
    ('kt-3: 400 nhận câu key sai ở bất kỳ đâu', 'plugin', K + 'loi.ts', '/^api key (?:not valid|expired)/', '/api key (?:not valid|expired)/'),
    ('kt-4: bỏ mã lỗi hết tiền có cấu trúc', 'plugin', K + 'loi.ts', "{ ma: ['insufficient_quota', 'insufficient_user_quota'", "{ ma: ['insufficient_user_quota'"),
    ('kt-5: cổng không báo nhà nào khi phân loại', 'plugin', K + 'cong.ts', 'message: thanLoi.toLowerCase(), nha: u.key.nha }', 'message: thanLoi.toLowerCase() }'),
    ('kt-6: chữ đòi tiền ở 403/429 nghỉ cả key', 'plugin', K + 'loi.ts', "if (goiYDoiTien(err)) return { ma: 'nha_402', phamVi: 'cap'", "if (goiYDoiTien(err)) return { ma: 'nha_402', phamVi: 'key'"),
    ('kt-7: luồng SSE im không có hạn', 'plugin', K + 'cong.ts', "this.henGio(() => ctl.abort('im_lang'), this.cfg.hanImLangMs)", 'this.henGio(() => {}, this.cfg.hanImLangMs)'),
    ('kt-8: hạn im lặng không đặt lại sau mỗi đoạn', 'plugin', K + 'cong.ts', '          this.huyHen(hetIm)\n', ''),
    ('kt-9: hẹn giờ của model còn nghỉ khi model khác thử được ngay', 'plugin', K + 'cong.ts', 'ds.length > 0 && ds.every((m) => m.nghi) ? Math.min(...ds.map((m) => m.nghi)) : null', 'ds.some((m) => m.nghi) ? Math.min(...ds.map((m) => m.nghi || Infinity)) : null'),
    ('kt-10: worker không đưa giờ hẹn 402', 'plugin', K + 'worker-key.ts', 'den402: st.cong?.den402(m.id, m.nha) ?? null', 'den402: null'),
    ('kt-11: bảng hẹn giờ theo cả model đã tắt', 'plugin', K + 'panel.tsx', 'dsThuLai.map((d) => d.den402)', 'dsThuLai.map((d) => d.nghiModel402?.den)'),
    ('kt-12: gọi powershell bằng tên trần', 'plugin', K + 'cred.ts', 'spawn(POWERSHELL,', "spawn('powershell.exe',"),
    ('kt-13: Alibaba vượt tốc độ token bị coi là hết tiền', 'plugin', K + 'loi.ts', "  { nha: 'alibaba', http: 429, ma: ['insufficient_quota'], loi: 'nha_429', phamVi: 'capNhom' },\n", ''),
    ('kt-14: Alibaba nợ tiền không sang nhà kế', 'plugin', K + 'loi.ts', "ma: ['arrearage'], loi: 'nha_402', phamVi: 'key', ke: true }", "ma: ['arrearage'], loi: 'nha_402', phamVi: 'key' }"),
    ('kt-15: dò «hết ngày» trong cả thân lỗi', 'plugin', K + 'loi.ts', "  const msg = [...ma, cau].join(' ').replace(", '  const msg = (void ma, void cau, err.message).replace('),
    ('kt-16: không đọc quotaId của Google', 'plugin', K + 'loi.ts', 'v?.quotaid', 'v?.quota_id'),
    ('kt-17: không đọc errors[0]', 'plugin', K + 'loi.ts', 'o?.error ?? o?.errors?.[0] ?? o', 'o?.error ?? o'),
    ('kt-18: không đọc type', 'plugin', K + 'loi.ts', 'e?.code, e?.type, e?.status', 'e?.code, e?.status'),
    ('kt-19: không đọc code ở gốc', 'plugin', K + 'loi.ts', 'e?.metadata?.limit_source, o?.code,', 'e?.metadata?.limit_source,'),
    ('kt-20: không đọc detail ở gốc', 'plugin', K + 'loi.ts', 'o?.message, o?.detail]', 'o?.message]'),
    ('kt-21: không đọc nguồn giới hạn của OpenRouter', 'plugin', K + 'loi.ts', ' e?.metadata?.limit_source,', ''),
    ('kt-22: bỏ mã api_key_expired ở 403', 'plugin', K + 'loi.ts', "{ http: 403, ma: ['api_key_invalid', 'invalid_api_key', 'api_key_expired']", "{ http: 403, ma: ['api_key_invalid', 'invalid_api_key']"),
    ('kt-23: hạn im SSE còn 12 giây', 'plugin', K + 'cong.ts', 'hanImLangMs: 600_000,', 'hanImLangMs: 12_000,'),
    ('kt-24: «Thử key» không báo tên nhà khi phân loại', 'plugin', K + 'worker-key.ts', '.toLowerCase(), nha: k.nha }', '.toLowerCase() }'),
    ('kt-25: chỉ đếm model đòi tiền theo HTTP 402', 'plugin', K + 'cong.ts', "if (kq.hienThi === 'model_402') {", 'if (kq.status === 402) {'),
    ('kt-26: giờ chờ dò trong cả thân lỗi', 'plugin', K + 'loi.ts', 'PROSE_RETRY.exec(docLoi(body).cau)', 'PROSE_RETRY.exec(JSON.stringify(body))'),
    ('kt-27: câu «hết ngày» đổi phạm vi của bảng', 'plugin', K + 'loi.ts', 'if (!d && isDailyQuotaExhaustedError(err)) {', 'if (isDailyQuotaExhaustedError(err)) {'),
    ('kt-28: câu chữ đổi loại lỗi của bảng', 'plugin', K + 'loi.ts', "  if (d && d.loi !== 'nha_429') return", "  if (d && d.loi !== 'nha_429' && !isKeyAuthError({ ...err, nha: undefined, message: docLoi(err.message).cau })) return"),
    ('kt-29: giờ chờ của câu đổi thời gian của bảng', 'plugin', K + 'cong.ts', 'parseStatedRetryMs(parsed, !traBang(loi))', 'parseStatedRetryMs(parsed)'),
    ('kt-30: RetryInfo nhận mọi mục details', 'plugin', K + 'loi.ts', ".filter((d) => String(d?.['@type']).endsWith('RetryInfo'))", ''),
    ('kt-31: nhận giờ chờ bằng 0', 'plugin', K + 'loi.ts', '|| ms <= 0)', '|| ms < 0)'),
    ('kt-32: 403 nhận câu key sai ở giữa câu', 'plugin', K + 'loi.ts', '/^(?:api key (?:not valid|expired)|(?:invalid', '/(?:api key (?:not valid|expired)|(?:invalid'),
    ('kt-33: 3036 theo Retry-After, không tới nửa đêm UTC', 'plugin', K + 'loi.ts', "phamVi: 'nhom', ngayUtc: true }", "phamVi: 'nhom' }"),
    ('kt-34: hạn mức ngày PerModel nghỉ cả nhóm', 'plugin', K + 'loi.ts', "ngay.every((m) => m.includes('permodel')) ? 'capNhom' : 'nhom'", "ngay.every((m) => m.includes('permodel')) ? 'nhom' : 'nhom'"),
    ('kt-35: một hạn mức PerModel là đủ, bỏ qua hạn mức chung', 'plugin', K + 'loi.ts', 'ngay.every((m) =>', 'ngay.some((m) =>'),
    ('d3-2: 402 đang nghỉ trả model_cam', 'plugin', K + 'cong.ts', "if (cap.ma === 'nha_402') return 'model_402'", "if (cap.ma === 'nha_402') return 'model_cam'"),
    ('d3-3: đếm nhầm 403', 'plugin', K + 'cong.ts', "nghiModel402: dem('nha_402')", "nghiModel402: dem('key_hong')"),
    ('d3-4: bỏ số 402 trên key.ds', 'plugin', K + 'worker-key.ts', 'nghiModel402: tt?.nghiModel402 ?? null', 'nghiModel402: null'),
    ('d3-5: bỏ câu đòi tiền', 'plugin', K + 'panel.tsx', 'model đòi nạp tiền với key này', 'model'),
    ('d3-6: Thử key bỏ nghỉ 402', 'plugin', K + 'worker-key.ts', "if (ma === 'key_hong' || ma === 'nha_402') {", "if (ma === 'key_hong') {"),
    ('d3-7: đếm cặp của cả key khác', 'plugin', K + 'cong.ts', '        if (!k.startsWith(dau)) continue', "        if (!k.startsWith('p:')) continue"),
    ('d3-8: bỏ cờ mọi model 402', 'plugin', K + 'worker-key.ts', 'hetMoiModel402: !!tt?.nghiModel402 && !!st.cong?.hetMoiModel402(m.id, m.nha)', 'hetMoiModel402: false'),
    # Phản biện Opus trước khi báo xong (lần 3).
]


def chay_lenh(lenh: list[str], cwd: str, han: int) -> int:
    """Chạy lệnh, đầu ra vào tệp (không qua ống: tiến trình cháu giữ ống làm treo, gặp 17/12/2026).
    Quá hạn thì dừng CẢ CÂY tiến trình con rồi ném TimeoutExpired."""
    with open(os.path.join(cwd, '..', 'ra.txt'), 'wb') as ra:
        p = subprocess.Popen(lenh, cwd=cwd, stdout=ra, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL, creationflags=0x08000000)
        try:
            return p.wait(timeout=han)
        except subprocess.TimeoutExpired:
            subprocess.run(['taskkill', '/T', '/F', '/PID', str(p.pid)], capture_output=True)
            raise


def chi_trung_chu_thich(s: str, cu: str) -> bool:
    """Lần xuất hiện đầu của `cu` chỉ nằm trên các dòng chú thích (thay nó không đổi mã chạy)."""
    i = s.find(cu)
    dau = s.rfind('\n', 0, i) + 1
    cuoi = s.find('\n', i + len(cu.rstrip('\n')))
    dong = s[dau:cuoi if cuoi >= 0 else len(s)].split('\n')
    return all(d.strip().startswith(('//', '*', '/*', '#')) or not d.strip() for d in dong)


def cac_doan(ca: tuple) -> list[tuple[str, str]]:
    """Các cặp (đoạn cũ, đoạn mới) của một ca (ca nhiều chỗ đổi: `cu` là danh sách)."""
    _, _, _, cu, moi = ca
    return cu if isinstance(cu, list) else ([(cu, moi)] if cu else [])


def lech_ngoac(cu: str, moi: str) -> str:
    """Loại ngoặc mà độ chênh mở−đóng của đoạn mới khác đoạn cũ ('' nếu khớp). Thay một đoạn bằng đoạn khác độ chênh
    thì cả tệp lệch ngoặc. Bỏ qua chữ trong nháy đơn/kép/huyền (thô, đủ cho đoạn mã một vài dòng)."""
    def chenh(x: str) -> tuple[int, int, int]:
        x = re.sub(r"'(?:[^'\\\n]|\\.)*'|\"(?:[^\"\\\n]|\\.)*\"|`(?:[^`\\]|\\.)*`", '', x)
        return x.count('(') - x.count(')'), x.count('{') - x.count('}'), x.count('[') - x.count(']')
    return ' '.join(k for k, a, b in zip('(){}[]'[::2], chenh(cu), chenh(moi)) if a != b)


# Ca mà đoạn cần đổi CỐ Ý xuất hiện nhiều lần, nơi đầu đúng là nơi muốn đổi (đã soát tay 20/12/2026):
# - p8-9: nơi đầu là bộ chọn URL của `key.them` (nơi thứ hai, của `key.xacNhanNoiNhan`, có ca riêng nn-2/nn-21);
# - b1-26, b1-27: ca quét chữ, đổi lần xuất hiện đầu là đủ để phép quét chữ cấm trượt.
MOC_LAP_CO_CHU_Y = {'p8-9: thêm key nhà tự nhập chưa xác nhận', 'b1-26: tệp .json trong docs/ nói «kho mật khẩu»', 'b1-27: cap_nhat_khuyen_mai.py nói «kho mật khẩu»'}


def loi_doan(ca: tuple, s: str) -> str | None:
    """Lý do ca HỎNG trên nội dung tệp `s` (áp lần lượt từng chỗ đổi như lúc chạy thật), None nếu dùng được."""
    ten = ca[0]
    for c, m in cac_doan(ca):
        if c not in s:
            return 'không thấy đoạn cần đổi'
        if lech_ngoac(c, m):
            # Gặp 20/12/2026 (lần hai, sau py v1-15): `lb-24` đổi nửa đầu câu lệnh, bản đổi thừa «} })» nên lỗi cú pháp.
            return f'đoạn mới lệch ngoặc so với đoạn cũ ({lech_ngoac(c, m)}): bản đổi sẽ lỗi cú pháp'
        if s.count(c) > 1 and ten not in MOC_LAP_CO_CHU_Y:
            # Gặp 20/12/2026 (lần hai, CI PR #17 nhóm 12): `nn-32` có đoạn cần đổi xuất hiện hai nơi; công cụ đổi nơi ĐẦU (hàm
            # khác) nên phép thử vẫn đạt (HỞ giả). Đoạn cần đổi phải DUY NHẤT trong tệp; dùng thêm dòng bên cạnh cho đủ phân biệt.
            return f'đoạn cần đổi xuất hiện {s.count(c)} lần trong tệp (chỉ đổi nơi đầu): thêm dòng bên cạnh cho duy nhất'
        if chi_trung_chu_thich(s, c) and 'ghi công' not in ten:
            # Gặp 17/12/2026: ca `redirect: 'follow'` đổi nhầm chữ trong chú thích nên phép kiểm vẫn đạt.
            return 'đoạn cần đổi chỉ trúng chú thích'
        s = s.replace(c, m, 1)
    if ca[2].endswith('.py') and cac_doan(ca):
        # Bản đã đổi phải còn là Python hợp lệ: ca làm hỏng cú pháp thì phép thử không chạy, không đo được gì
        # (gặp 20/12/2026: `py v1-15` xóa dòng duy nhất trong `finally:` → IndentationError, chỉ lộ trên CI).
        try:
            compile(s, ca[2], 'exec')
        except SyntaxError as e:
            return f'bản đã đổi lỗi cú pháp Python: {type(e).__name__} dòng {e.lineno}'
    return None


def doc_tep(p: str) -> str:
    """Đọc tệp về dạng LF: bản lấy ra bằng git trên Windows có thể là CRLF (core.autocrlf) trong khi đoạn cần đổi
    viết bằng LF — gặp 18/12/2026, 5 ca py nhiều dòng hỏng chỉ vì kiểu xuống dòng. Ghi lại cũng bằng LF."""
    with open(p, encoding='utf-8', newline='') as f:
        return f.read().replace('\r\n', '\n')


def tep_goc(ca: tuple) -> str:
    return os.path.join(PLUGIN if ca[1] == 'plugin' else PY, ca[2])


def kiem_doan(ds: list[tuple]) -> list[str]:
    """Phép kiểm NHANH (không chạy phép thử nào): mọi ca tìm thấy đoạn cần đổi trong mã hiện tại.
    Chặn bằng máy lỗi «ca hỏng âm thầm khi mã đổi» (gặp 16/12 và lần hai 18/12/2026 với `v1-6`)."""
    hong = []
    for ca in ds:
        try:
            s = doc_tep(tep_goc(ca))
        except OSError:
            hong.append(f'CA HỎNG: {ca[0]} (không có tệp {ca[2]})')
            continue
        ly_do = loi_doan(ca, s)
        if ly_do:
            hong.append(f'CA HỎNG: {ca[0]} ({ly_do})')
    return hong


# Ca cố ý sai CỦA CHÍNH phép kiểm nhanh: mỗi ca phải bị `kiem_doan` báo hỏng.
CA_HONG_MAU = [
    ('mẫu: đoạn không có', 'plugin', K + 'cong.ts', 'ĐOẠN-NÀY-KHÔNG-CÓ-TRONG-MÃ', ''),
    ('mẫu: tệp không có', 'plugin', K + 'khong-co.ts', 'x', ''),
    ('mẫu: đoạn thứ hai không có', 'plugin', K + 'cong.ts', [("s.listen(this.cfg.cong, '127.0.0.1'", 'x'), ('ĐOẠN-NÀY-KHÔNG-CÓ', '')], ''),
    ('mẫu: chỉ trúng chú thích', 'plugin', K + 'goi-ra.ts', "//  2. luôn `redirect: 'manual'`", ''),
    ('mẫu: đoạn mới lệch ngoặc', 'plugin', K + 'panel.tsx', "return set(kqDong, { ...read(kqDong), [d.id]: { tone: 'danger', chu: 'Giới hạn", "return set(thongBao, { tone: 'danger', chu: 'Giới hạn"),
    ('mẫu: ca py làm hỏng cú pháp', 'py', 'test_goi_cong.py', '            self._thu_muc.cleanup()\n', ''),
]


# Ca được phép QUÁ GIỜ (đúng bản chất: máy chủ không đóng thì tiến trình thử không thoát). Ca khác quá giờ = HỎNG,
# không tính là phép kiểm bắt được lỗi (kiểm mù PR #8, VỪA: mọi chuỗi «TRƯỢT…» từng được coi là đạt).
CA_CHO_TREO = {'dong() không đóng máy chủ'}

# Ca Python mà lỗi cố ý biểu hiện bằng NGOẠI LỆ trong đúng phép thử (unittest báo `errors=`, không phải `failures=`):
# chỉ tính là bắt đúng khi chính phép thử ghi ở đây báo ERROR/FAIL (lỗi hạ tầng ở phép thử khác không được tính).
CA_LOI_LA_BAT = {
    'py: tra tiến trình nghe cổng TRƯỚC rồi mới kết nối (cách cũ)': 'test_tram_doi_may_sau_tra_truoc_ket_noi',
    'py: trạm trả lỗi sớm không đọc bỏ thân (RST)': 'test_tram_tra_401_doc_duoc_20_lan_lien_khong_bi_reset',
    'py-2: chạy OpenCode không tìm đuôi .cmd (npm)': 'test_chay_opencode_lenh_cmd_cai_bang_npm',
}

BAT_DUNG, TREO_DUNG, HO, QUA_GIO, LOI_CONG_CU, CHUA_GAN = 'bat_dung', 'treo_dung', 'ho', 'qua_gio', 'loi_cong_cu', 'chua_gan'
# Lỗi nạp tệp thử (không phải khẳng định sai): ca không đo được gì. `cannot import`: Orca báo tệp nhập không có trong plugin.
# Dấu công cụ tự chèn khi một tệp thử Python chết mà không có tổng kết unittest (xem `gop_py`): coi như lỗi nạp.
DAU_TEP_CHET = 'LOI_TEP_THU_CHET'
DAU_LOI_NAP = (DAU_TEP_CHET, 'ERR_MODULE_NOT_FOUND', 'ERR_INVALID_TYPESCRIPT_SYNTAX', 'ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING', 'SyntaxError:', 'ModuleNotFoundError', 'ImportError', 'cannot import')

# Tên phép thử MONG ĐỢI trượt của từng ca (xác nhận hẹp PR #8, A5: trước đây phép thử nào trượt cũng tính là bắt đúng,
# kể cả trượt vì lỗi dựng bộ thử). Ca chỉ «bắt đúng» khi ít nhất một phép thử trượt nằm trong danh sách này.
# Ghi trong tệp JSON cạnh script; `--ghi-nhan` ghi tên các phép thử đã trượt cho ca CHƯA gắn (người soát đọc lại).
TEP_MONG = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'ca-sai-mong.json')


def doc_mong() -> dict[str, list[str]]:
    try:
        with open(TEP_MONG, encoding='utf-8') as f:
            return json.load(f)
    except FileNotFoundError:
        return {}


# DANH SÁCH NỢ đóng băng (xác nhận hẹp PR #8 lượt 2, MỚI VỪA): ca cũ CHƯA gắn tên mong đợi lúc bắt đầu đo độ phủ
# (19/12/2026). Chỉ được GIẢM (gắn tên cho ca nào thì xóa ca đó khỏi tệp); không được thêm hay tráo mục: tập nợ phải là tập
# con của bản ở merge-base với origin/main (`git show`); base chưa có tệp thì trần NO_TOI_DA và bản đầu tiên tệp được thêm
# trên nhánh. MỖI lần đổi trên nhánh còn phải là tập con của bản liền trước, kể cả bản chưa commit so với HEAD (nợ PR #8:
# 150 → 149 → 150 từng lọt); lỡ commit một bản tăng thì sửa lại lịch sử nhánh. Git không trả lời được → trượt (mặc định chặn). Ca mới không có tên mong đợi thì kiểm độ phủ trượt. Ngoại lệ có chủ ý (không cần tên trong ca-sai-mong.json): ca Python
# lỗi-là-bắt (CA_LOI_LA_BAT, đã ghi đúng tên phép thử) và ca được phép treo (CA_CHO_TREO).
TEP_CHO_DUYET = os.path.join(tempfile.gettempdir(), 'ca-sai-mong-cho-duyet.json')
TEP_NO = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'ca-sai-no.json')
NO_TOI_DA = 150


def doc_no() -> list[str]:
    try:
        with open(TEP_NO, encoding='utf-8') as f:
            return json.load(f)
    except FileNotFoundError:
        return []


def doc_no_goc(kho: str = GOC) -> tuple[list[str] | None, str]:
    """(bản danh sách nợ để so, commit chứa nó); (None, '') khi chưa commit nào có tệp — lúc đó chỉ còn trần NO_TOI_DA.
    Ném RuntimeError khi git không trả lời được."""
    def git(*a: str) -> str:
        r = subprocess.run(['git', '-C', kho, *a], capture_output=True, encoding='utf-8')
        if r.returncode:
            raise RuntimeError(f'git {a[0]} lỗi: {(r.stderr or "").strip()[:200]}')
        return r.stdout

    tep = 'cong-cu/ca-sai-no.json'
    goc = git('merge-base', 'HEAD', 'origin/main').strip()
    if not git('ls-tree', '--name-only', goc, '--', tep).strip():
        them = git('log', '--diff-filter=A', '--format=%H', f'{goc}..HEAD', '--', tep).split()
        if not them:
            return None, ''
        goc = them[-1]
    return json.loads(git('show', f'{goc}:{tep}')), goc[:7]


def doc_no_cac_ban(kho: str = GOC) -> list[tuple[list[str], str]]:
    """Các bản của danh sách nợ theo thứ tự thời gian: bản gốc (`doc_no_goc`), rồi mỗi commit trên nhánh (đi theo cha
    đầu tiên) làm tệp đổi. Ném RuntimeError khi git không trả lời được."""
    no_goc, nguon = doc_no_goc(kho)
    if no_goc is None:
        return []

    def git(*a: str) -> str:
        r = subprocess.run(['git', '-C', kho, *a], capture_output=True, encoding='utf-8')
        if r.returncode:
            raise RuntimeError(f'git {a[0]} lỗi: {(r.stderr or "").strip()[:200]}')
        return r.stdout

    tep = 'cong-cu/ca-sai-no.json'
    cac_ban = [(no_goc, nguon)]
    for c in git('rev-list', '--reverse', '--first-parent', f"{git('merge-base', 'HEAD', 'origin/main').strip()}..HEAD").split():
        # Commit xóa tệp: giữ bản trước làm mốc, thêm lại tệp không được rộng hơn.
        if git('ls-tree', '--name-only', c, '--', tep).strip():
            ban = json.loads(git('show', f'{c}:{tep}'))
            if ban != cac_ban[-1][0]:
                cac_ban.append((ban, c[:7]))
    return cac_ban


def kiem_no_cac_ban(no: list[str], cac_ban: list[tuple[list[str], str]]) -> list[str]:
    """Bản làm việc so với bản gốc, và từng bản so với bản liền trước."""
    if not cac_ban:
        return []
    loi = kiem_no_dong_bang(no, *cac_ban[0])
    chuoi = cac_ban + [(no, 'bản làm việc')]
    for (truoc, nguon), (sau, _) in zip(chuoi, chuoi[1:]):
        loi += [x for x in kiem_no_dong_bang(sau, truoc, nguon) if x not in loi]
    return loi


def ngoai_le(cho_treo, loi_la_bat) -> set[tuple[str, str]]:
    return {('CA_CHO_TREO', x) for x in cho_treo} | {('CA_LOI_LA_BAT', f'{k} → {v}') for k, v in loi_la_bat.items()}


def kiem_ngoai_le(cho_treo, loi_la_bat, kho: str = GOC) -> list[str]:
    """Ngoại lệ (ca được treo, ca lỗi-là-bắt) chỉ được GIẢM so với bản ở merge-base với origin/main: thêm tay là nới
    cổng kiểm. So giá trị đang chạy (thêm bằng cách nào cũng thấy), kể cả tên phép thử. Base chưa có tệp thì không có gì
    để so. Ném RuntimeError khi git không trả lời được."""
    def git(*a: str) -> str:
        r = subprocess.run(['git', '-C', kho, *a], capture_output=True, encoding='utf-8')
        if r.returncode:
            raise RuntimeError(f'git {a[0]} lỗi: {(r.stderr or "").strip()[:200]}')
        return r.stdout

    tep = 'cong-cu/thu-ca-sai-key-api.py'
    goc = git('merge-base', 'HEAD', 'origin/main').strip()
    if not git('ls-tree', '--name-only', goc, '--', tep).strip():
        return []
    cu = {n.targets[0].id: ast.literal_eval(n.value) for n in ast.parse(git('show', f'{goc}:{tep}')).body
          if isinstance(n, ast.Assign) and isinstance(n.targets[0], ast.Name) and n.targets[0].id in ('CA_CHO_TREO', 'CA_LOI_LA_BAT')}
    moi = ngoai_le(cho_treo, loi_la_bat) - ngoai_le(cu.get('CA_CHO_TREO', ()), cu.get('CA_LOI_LA_BAT', {}))
    return [f'ngoại lệ MỚI trong {ds} so với bản ở {goc[:7]} (chỉ được giảm): {t}' for ds, t in sorted(moi)]


def kiem_no_dong_bang(no: list[str], no_goc: list[str] | None, nguon: str) -> list[str]:
    if no_goc is None:
        return []
    return [f'danh sách nợ có mục MỚI so với bản ở {nguon} (nợ chỉ được giảm; ca này phải có tên trong {os.path.basename(TEP_MONG)}): {t}'
            for t in sorted(set(no) - set(no_goc))]


def ten_thu_co_that(goc: str = GOC) -> tuple[set[str], list[re.Pattern[str]], set[str]]:
    """(tên phép thử khai báo nguyên văn `test('…')`/`test("…")`, mẫu của tên khai báo bằng template `test(`…${…}…`)`, tên hàm thử
    Python). Chỉ đọc KHAI BÁO phép thử, không nhận chữ bất kỳ trong nháy (kiểm mù Codex PR #17, NHẸ: «Kiểm và lưu» từng lọt)."""
    nguon = ''
    for thu_muc, _, tep in os.walk(os.path.join(goc, 'plugin', 'src')):
        for f in tep:
            if re.search(r'\.test\.tsx?$', f):
                nguon += doc_tep(os.path.join(thu_muc, f))
    khai = r'\b(?:test|it|testNode)\(\s*'
    ten = {m.group(2).replace("\\'", "'").replace('\\"', '"') for m in re.finditer(khai + r"(['\"])((?:\\.|(?!\1)[^\\\n])*)\1", nguon)}
    # Template quá chung (`${a} ${b}`) khớp mọi tên: chỉ dùng template có ≥ 12 ký tự chữ cố định.
    mau = [re.compile('^' + '.+'.join(re.escape(x) for x in phan) + '$')
           for m in re.finditer(khai + r'`((?:[^`\\]|\\.)*)`', nguon)
           if len(''.join(phan := re.split(r'\$\{[^}]*\}', m.group(1)))) >= 12]
    for m in re.finditer(khai + r'`((?:[^`\\$]|\\.)*)`', nguon):
        ten.add(m.group(1))
    py = set()
    for f in os.listdir(os.path.join(goc, 'cong-cu', 'key-api')):
        if f.startswith('test_') and f.endswith('.py'):
            py |= set(re.findall(r'^\s*def (test_\w+)\(', doc_tep(os.path.join(goc, 'cong-cu', 'key-api', f)), re.M))
    return ten, mau, py


def kiem_ten_mong_co_that(mong: dict[str, list[str]], co_that: tuple[set[str], list[re.Pattern[str]], set[str]]) -> list[str]:
    """Tên mong đợi phải là một phép thử có thật: tên khai báo, khớp tên template, hoặc hàm thử Python.
    Vì sao (CI 20/12/2026): đổi tên phép thử mà quên tệp mong đợi thì ca âm thầm HỞ (`lb-3` trỏ tên cũ)."""
    ten, mau, py = co_that
    loi = []
    for ca, ds in mong.items():
        for t in ds:
            if t in py or t in ten or any(m.match(t) for m in mau):
                continue
            loi.append(f'tên mong đợi không còn phép thử nào (đổi tên phép thử thì sửa {os.path.basename(TEP_MONG)}): {ca} → {t[:120]}')
    return loi


def kiem_do_phu(ten_ca: list[str], mong: dict[str, list[str]], no: list[str]) -> list[str]:
    """Đối chiếu HAI CHIỀU giữa danh mục ca và tên mong đợi (chạy trước mọi lượt chạy). Trả danh sách lỗi."""
    ca = set(ten_ca)
    ngoai = set(CA_LOI_LA_BAT) | set(CA_CHO_TREO)
    loi = [f'tên mong đợi cho ca không có: {t}' for t in mong if t not in ca]
    loi += [f'ca có tên mong đợi rỗng: {t}' for t, v in mong.items() if t in ca and not v]
    loi += [f'danh sách nợ có ca không có: {t}' for t in no if t not in ca]
    loi += [f'ca đã gắn tên mong đợi mà còn trong danh sách nợ (xóa khỏi {os.path.basename(TEP_NO)}): {t}' for t in no if t in mong]
    if len(no) > NO_TOI_DA or len(set(no)) != len(no):
        loi.append(f'danh sách nợ TĂNG hoặc trùng ({len(no)} > {NO_TOI_DA}): nợ chỉ được giảm')
    loi += [f'ca CHƯA gắn tên mong đợi (ca mới phải có tên trong {os.path.basename(TEP_MONG)}): {t}' for t in ten_ca if t not in mong and t not in ngoai and t not in no]
    return loi


def ten_truot(loai: str, ra: str) -> tuple[set[str], set[str]]:
    """(tên phép thử TRƯỢT khẳng định, tên phép thử LỖI ngoại lệ). Plugin: đọc mục «✖ failing tests:» của node (lỗi nạp cả
    tệp hiện thành một mục mang tên tệp `x.test.ts`). Python: dòng `FAIL: tên` / `ERROR: tên` của unittest."""
    if loai == 'plugin':
        i = ra.find('✖ failing tests:')
        if i < 0:
            return set(), set()
        return {m.group(1) for m in re.finditer(r'^✖ (.+?) \([\d.]+m?s\)\s*$', ra[i:], re.M)}, set()
    return set(re.findall(r'^FAIL: (\w+)', ra, re.M)), set(re.findall(r'^ERROR: (\w+)', ra, re.M))


def gop_py(phan: list[tuple[str, int, str]]) -> tuple[int, str]:
    """Gộp kết quả TỪNG tệp thử Python (tên, mã thoát, đầu ra), có dòng ngăn theo tệp. Tệp thoát khác 0 mà không có tổng kết
    unittest (`OK` / `FAILED (…)`) là chết lạ: chèn `DAU_TEP_CHET` để cả ca thành LỖI CÔNG CỤ, không để tệp kia trượt đúng tên
    che mất (xác nhận hẹp Helium tại e4376f9, NHẸ). Mã thoát: mã khác 0 đầu tiên."""
    ma, ra = 0, ''
    for ten, m, r in phan:
        ra += f'\n===== {ten} (mã {m}) =====\n' + r
        # Thoát lỗi thì CHỈ tổng kết `FAILED (…)` là hợp lệ: in `OK` rồi chết lạ vẫn là tệp chết (xác nhận hẹp Helium tại 18b706b).
        if m != 0 and not re.search(r'^FAILED \((?:failures|errors)=\d+', r, re.M):
            ra += f'\n{DAU_TEP_CHET}: {ten}\n'
        if ma == 0:
            ma = m
    return ma, ra


def la_ten_tep(t: str) -> bool:
    return bool(re.search(r'\.test\.tsx?$', t))


def phan_loai(loai: str, ma: int | None, ra: str, mong: list[str] | None = None, loi_la_bat: str | None = None) -> str:
    """Kết quả một lần chạy phép thử trên bản đã đổi. `ma` None = quá giờ. `mong`: tên phép thử mong đợi trượt.
    BAT_DUNG chỉ khi: bộ thử chạy xong, có tổng kết, không lỗi nạp, không tệp thử nào hỏng khi dựng (mục mang tên tệp), và
    ít nhất một phép thử trượt thuộc `mong`. Trượt chỉ ngoài `mong` = LOI_CONG_CU (trượt sai chỗ). Chưa gắn `mong` = CHUA_GAN."""
    if ma is None:
        return QUA_GIO
    if ma == 0:
        return HO
    if any(d in ra for d in DAU_LOI_NAP):
        return LOI_CONG_CU
    truot, loi = ten_truot(loai, ra)
    if loai == 'plugin':
        m = re.search(r'^ℹ fail (\d+)\s*$', ra, re.M)
        n = re.search(r'^ℹ tests (\d+)\s*$', ra, re.M)
        if not (m and n and int(m.group(1)) >= 1 and int(n.group(1)) >= int(m.group(1))) or not truot or any(la_ten_tep(t) for t in truot):
            return LOI_CONG_CU
    else:
        # Chỉ khẳng định sai (`failures=`) là bắt; `errors=` có thể do hạ tầng, TRỪ ca khai báo CA_LOI_LA_BAT (đúng phép thử đó).
        if loi_la_bat:
            truot = truot | (loi & {loi_la_bat})
        if not re.search(r'^FAILED \((?:failures|errors)=\d+', ra, re.M) or not truot:
            return LOI_CONG_CU
    if not mong:
        return CHUA_GAN
    return BAT_DUNG if truot & set(mong) else LOI_CONG_CU


# Ca cố ý sai CỦA CHÍNH bộ phân loại: mỗi dòng (loại, mã, đầu ra, mong, kết quả đúng).
_P1 = 'ℹ tests 5\nℹ pass 4\nℹ fail 1\n\n✖ failing tests:\n\ntest at a.test.ts:3:1\n✖ test_a (1.2ms)\n'
MAU_PHAN_LOAI = [
    ('plugin', 1, _P1, ['test_a'], BAT_DUNG),
    ('plugin', 1, _P1, ['test_b'], LOI_CONG_CU),  # trượt SAI phép thử
    ('plugin', 1, _P1, None, CHUA_GAN),
    ('plugin', None, '', ['test_a'], QUA_GIO),
    ('plugin', 0, 'ℹ tests 5\nℹ fail 0\n', ['test_a'], HO),
    ('plugin', 1, 'orca: lệnh lỗi\n', ['test_a'], LOI_CONG_CU),
    ('plugin', 1, 'ℹ tests 1\nℹ fail 0\n', ['test_a'], LOI_CONG_CU),
    ('plugin', 1, 'ℹ tests 1\nℹ fail 1\n', ['test_a'], LOI_CONG_CU),  # có tổng kết mà không có tên trượt
    ('plugin', 1, "Error [ERR_MODULE_NOT_FOUND]: Cannot find module\n" + _P1, ['test_a'], LOI_CONG_CU),
    # Orca: tệp nhập không có trong plugin (chỉ hỏng import) — kèm tổng kết 1 test, 1 fail.
    ('plugin', 1, "orca: cannot import './x' (no such file in the plugin)\n" + _P1, ['test_a'], LOI_CONG_CU),
    # TypeError lúc dựng bộ thử: node báo mục mang tên TỆP, kể cả khi một phép thử mong đợi cũng trượt.
    ('plugin', 1, 'TypeError: x is undefined\nℹ tests 2\nℹ fail 2\n\n✖ failing tests:\n\n✖ test_a (1ms)\n\ntest at b.test.ts:1:1\n✖ b.test.ts (231.6ms)\n', ['test_a'], LOI_CONG_CU),
    ('py', 1, 'FAIL: test_a (__main__.X.test_a)\nFAILED (failures=1)\n', ['test_a'], BAT_DUNG),
    ('py', 1, 'FAIL: test_b (__main__.X.test_b)\nFAILED (failures=1)\n', ['test_a'], LOI_CONG_CU),
    ('py', 1, 'FAILED (failures=1)\n', ['test_a'], LOI_CONG_CU),
    ('py', 1, 'ERROR: test_a (__main__.X.test_a)\nFAILED (errors=1)\n', ['test_a'], LOI_CONG_CU),
    ('py', 1, 'Traceback\nModuleNotFoundError: No module named x\n', ['test_a'], LOI_CONG_CU),
    ('py', 2, 'python: lỗi\n', ['test_a'], LOI_CONG_CU),
]


# Mẫu «đoạn cần đổi không duy nhất» dựng TRONG BỘ NHỚ (không tìm trong mã thật: xác nhận hẹp Codex lần 5, VỪA — mẫu cũ tìm
# đoạn `choKH` của cơ chế đã gỡ, nên bị bắt vì «không thấy đoạn», nhánh kiểm trùng không còn được kiểm).
MAU_TRUNG = ('mẫu: đoạn cần đổi không duy nhất', 'plugin', K + 'mau.ts', 'const a = 1\n', 'const a = 2\n')
MAU_TRUNG_NOI_DUNG = 'const a = 1\nconst b = 2\nconst a = 1\n'


def kiem_mau_trung(xet=None) -> list[str]:
    """`xet` (mặc định `loi_doan`) phải báo mẫu hai đoạn giống nhau ĐÚNG nguyên nhân «xuất hiện 2 lần», và không báo gì
    khi đoạn chỉ còn một lần (đối chứng)."""
    xet = xet or loi_doan
    ly = xet(MAU_TRUNG, MAU_TRUNG_NOI_DUNG) or ''
    loi = [] if 'xuất hiện 2 lần' in ly else [f'phép kiểm nhanh BỎ SÓT đoạn cần đổi không duy nhất (lý do nhận được: {ly!r})']
    if xet(MAU_TRUNG, 'const a = 1\nconst b = 2\n'):
        loi.append('phép kiểm nhanh báo hỏng cả đoạn duy nhất (đối chứng)')
    return loi


def tu_kiem() -> list[str]:
    """Phép kiểm nhanh tự kiểm: ca mẫu hỏng phải bị bắt, ca thật phải không ca nào hỏng, bộ phân loại đúng mẫu."""
    loi = [f'phép kiểm nhanh BỎ SÓT ca mẫu: {c[0]}' for c in CA_HONG_MAU if not kiem_doan([c])]
    loi += kiem_mau_trung()
    loi += [f'phân loại SAI: {l}/{m}/{r[:60]!r}/{g} → {phan_loai(l, m, r, g)}, phải là {d}' for l, m, r, g, d in MAU_PHAN_LOAI if phan_loai(l, m, r, g) != d]
    # Ca khai báo «lỗi là bắt»: đúng phép thử báo ERROR → bắt; phép thử KHÁC báo ERROR → lỗi công cụ.
    mau_e = 'ERROR: test_a (__main__.X.test_a)\nFAILED (errors=1)\n'
    if phan_loai('py', 1, mau_e, ['test_a'], 'test_a') != BAT_DUNG or phan_loai('py', 1, mau_e, ['test_b'], 'test_b') != LOI_CONG_CU:
        loi.append('phân loại SAI: ca khai báo lỗi-là-bắt')
    # Gộp hai tệp thử Python: một tệp chết lạ (không tổng kết) mà tệp kia trượt đúng tên → LỖI CÔNG CỤ; đối chứng: tệp kia đạt → bắt.
    truot_a = 'FAIL: test_a (__main__.X.test_a)\nFAILED (failures=1)\n'
    if phan_loai('py', *gop_py([('a.py', 1, 'Traceback\nRuntimeError: x\n'), ('b.py', 1, truot_a)]), ['test_a']) != LOI_CONG_CU:
        loi.append('phân loại SAI: một tệp thử Python chết lạ bị tệp kia trượt đúng tên che mất')
    if phan_loai('py', *gop_py([('a.py', 1, 'Ran 3 tests\nOK\nTraceback\nRuntimeError: x\n'), ('b.py', 1, truot_a)]), ['test_a']) != LOI_CONG_CU:
        loi.append('phân loại SAI: tệp thử Python in OK rồi chết lạ (mã thoát lỗi) bị coi là có tổng kết')
    if phan_loai('py', *gop_py([('a.py', 0, 'Ran 3 tests\nOK\n'), ('b.py', 1, truot_a)]), ['test_a']) != BAT_DUNG:
        loi.append('phân loại SAI: gộp hai tệp thử Python (một đạt, một trượt đúng tên) không ra bắt đúng')
    if phan_loai('py', *gop_py([('a.py', 1, 'FAIL: test_b (__main__.X.test_b)\nFAILED (failures=1)\n'), ('b.py', 1, truot_a)]), ['test_a']) != BAT_DUNG:
        loi.append('phân loại SAI: gộp hai tệp thử Python (cả hai trượt có tổng kết) không ra bắt đúng')
    mau = ly_do_cong_cu('plugin', 'SyntaxError: x\n✖ failing tests:\n✖ a.test.ts (1ms)\n')
    if not all(x in mau for x in ('SyntaxError', 'mục mang tên tệp: a.test.ts', 'không có dòng tổng kết')):
        loi.append('lý do lỗi công cụ BỎ SÓT dấu lỗi nạp, mục tên tệp hay thiếu tổng kết')
    mong = doc_mong()
    loi += kiem_mau_xuyen_suot(mong.get(XUYEN_SUOT_CA))
    ten_ca = [c[0] for c in CA]
    loi += kiem_do_phu(ten_ca, mong, doc_no())
    co_that = ten_thu_co_that()
    loi += kiem_ten_mong_co_that(mong, co_that)
    # Ca cố ý sai CỦA CHÍNH phép kiểm tên: tên bịa phải bị bắt; tên template có thật thì không.
    if len(kiem_ten_mong_co_that({'mẫu': ['tên phép thử không có ở đâu cả, có khoảng trắng'], 'mẫu 2': ['anh Dũng 18/12: mở bảng → thấy ngay ô dán key và nút «Lưu key» (không phải tìm thẻ)'], 'mẫu 3': ['Kiểm và lưu'], 'mẫu 4': ['Key']}, co_that)) != 4:
        loi.append('kiểm tên mong đợi BỎ SÓT tên không có')
    if kiem_ten_mong_co_that({'mẫu': ['phản hồi thành công (SSE): key trong id, model, fingerprint, usage lồng, trường lạ, tool id, header: không lọt', 'test_may_gia_tat_thi_don_thu_muc_tam']}, co_that):
        loi.append('kiểm tên mong đợi bắt NHẦM tên template hay tên hàm Python có thật')
    try:
        loi += kiem_no_cac_ban(doc_no(), doc_no_cac_ban())
        loi += kiem_ngoai_le(CA_CHO_TREO, CA_LOI_LA_BAT)
    except (RuntimeError, OSError, ValueError) as e:
        loi.append(f'không so được danh sách nợ với bản gốc (kiểm origin/main): {e}')
    # Ca cố ý sai CỦA CHÍNH kiểm đóng băng: bớt thì đạt, thêm hay tráo một mục thì phải bị bắt.
    if kiem_no_dong_bang(['a'], ['a', 'b'], 'mẫu') or not kiem_no_dong_bang(['a', 'c'], ['a', 'b'], 'mẫu'):
        loi.append('kiểm đóng băng nợ SAI với ca mẫu')
    if not kiem_no_cac_ban(['a', 'b'], [(['a', 'b'], 'gốc'), (['a'], 'giữa')]) or kiem_no_cac_ban(['a'], [(['a', 'b'], 'gốc'), (['a'], 'giữa')]):
        loi.append('kiểm đóng băng nợ BỎ SÓT giảm rồi tăng lại giữa các commit')
    # Ca cố ý sai CỦA CHÍNH kiểm độ phủ: bỏ ánh xạ của một ca đang dùng, thêm một ca mới không tên, tăng nợ → đều phải bị bắt.
    if mong:
        bo = sorted(mong)[0]
        if not kiem_do_phu(ten_ca, {k: v for k, v in mong.items() if k != bo}, doc_no()):
            loi.append(f'kiểm độ phủ BỎ SÓT ca bị bỏ ánh xạ: {bo}')
    if not kiem_do_phu(ten_ca + ['ca mới chưa có tên'], mong, doc_no()):
        loi.append('kiểm độ phủ BỎ SÓT ca mới chưa có tên')
    if not kiem_do_phu(ten_ca, mong, doc_no() + [f'x{i}' for i in range(NO_TOI_DA + 1)]):
        loi.append('kiểm độ phủ BỎ SÓT danh sách nợ tăng')
    loi += [f'CA_LOI_LA_BAT có tên không thuộc CA: {t}' for t in CA_LOI_LA_BAT if t not in {c[0] for c in CA}]
    ten_ca = {c[0] for c in CA}
    loi += [f'CA_CHO_TREO có tên không thuộc CA: {t}' for t in CA_CHO_TREO if t not in ten_ca]
    return loi + kiem_doan(CA)


def ly_do_cong_cu(loai: str, ra: str) -> str:
    """Vì sao một lượt chạy bị xếp «lỗi công cụ». Đầu ra dài, chỉ in đuôi thì mất lý do (ca v1-5 ở run 50978200546:
    không tái hiện được và log không còn gì để tra)."""
    dong = []
    for d in DAU_LOI_NAP:
        i = ra.find(d)
        if i >= 0:
            dong.append(f'dấu lỗi nạp {d!r}: …{ra[max(0, i - 300):i + 300]}…')
    truot, _ = ten_truot(loai, ra)
    dong += [f'mục mang tên tệp: {t}' for t in sorted(truot) if la_ten_tep(t)]
    if loai == 'plugin':
        dong += [f'tổng kết: {x}' for x in re.findall(r'^ℹ (?:tests|fail|cancelled) \d+', ra, re.M)] or ['không có dòng tổng kết']
    dong.append(f'trượt ({len(truot)}): ' + ' | '.join(sorted(truot)))
    return 'LÝ DO LỖI CÔNG CỤ\n' + '\n'.join(dong)


def chay(ca: tuple, mong: list[str] | None = None, them_doi: list[tuple[str, str, str]] | None = None, bo_tep: list[str] | None = None) -> tuple[str, str, set[str]]:
    """Chạy một ca trên bản sao ĐỦ mọi tệp thử (không xóa tệp nào: kiểm mù Codex PR #17, NẶNG — xóa tệp thử khiến lỗi nạp
    do chính bản đổi gây ra ở tệp khác không bị thấy). `them_doi`: (tệp trong bản sao, đoạn cũ, đoạn mới) đổi thêm, chỉ cho
    phép kiểm xuyên suốt."""
    ten, loai, tep, cu, moi = ca
    with tempfile.TemporaryDirectory(prefix='ca-sai-') as T:
        if loai == 'plugin':
            dich = os.path.join(T, 'plugin')
            shutil.copytree(PLUGIN, dich, ignore=shutil.ignore_patterns('node_modules', 'shots'))
            # Bảng lấy đường dẫn goi_cong.py cạnh plugin: bản sao phải có đúng chỗ đó.
            shutil.copytree(PY, os.path.join(T, 'cong-cu', 'key-api'), ignore=shutil.ignore_patterns('__pycache__'))
            # chu-cam.test.ts quét docs/**/*.md và TRƯỢT khi thiếu docs/ (PR #12): bản sao phải có docs/ cạnh plugin/.
            shutil.copytree(os.path.join(GOC, 'docs'), os.path.join(T, 'docs'))
            # Xác nhận hẹp Neon PR #12: chu-cam.test.ts quét thêm thiet-ke/ (bỏ ảnh) và cong-cu/cap_nhat_khuyen_mai.py.
            shutil.copytree(os.path.join(GOC, 'thiet-ke'), os.path.join(T, 'thiet-ke'), ignore=shutil.ignore_patterns('*.png', '*.jpg'))
            shutil.copy2(os.path.join(GOC, 'cong-cu', 'cap_nhat_khuyen_mai.py'), os.path.join(T, 'cong-cu', 'cap_nhat_khuyen_mai.py'))
        else:
            dich = os.path.join(T, 'key-api')
            shutil.copytree(PY, dich, ignore=shutil.ignore_patterns('__pycache__'))
        p = os.path.join(dich, tep)
        s = doc_tep(p)
        ly_do = loi_doan(ca, s)
        if ly_do:
            return LOI_CONG_CU, f'CA HỎNG: {ten} ({ly_do})', set()
        doi = cac_doan(ca)
        for c, m in doi:
            s = s.replace(c, m, 1)
        if doi:
            open(p, 'w', encoding='utf-8', newline='').write(s)
        for tep_k, c, m in them_doi or []:
            pk = os.path.join(dich, tep_k)
            sk = doc_tep(pk)
            if c not in sk:
                return LOI_CONG_CU, f'CA HỎNG: {ten} (đổi thêm không thấy đoạn trong {tep_k})', set()
            open(pk, 'w', encoding='utf-8', newline='').write(sk.replace(c, m, 1))
        for tep_b in bo_tep or []:  # chỉ cho ca cố ý sai của phép kiểm xuyên suốt (mô phỏng bộ chạy bỏ tệp thử)
            os.remove(os.path.join(dich, tep_b))
        if loai == 'plugin':
            orca = shutil.which('orca') or 'orca'
            thu = os.path.join(dich, 'src', 'key-api')
            if 'node:fs' in moi:  # ca đồ thị nhập: cả phép kiểm cũ ở src/
                thu = dich
            lenh = [orca, 'plugin', 'test', thu, '--json']
        else:
            lenh = None
        ra_txt = os.path.join(dich, '..', 'ra.txt')
        doc_ra = lambda: open(ra_txt, 'rb').read().decode('utf-8', 'replace')
        try:
            if lenh is None:
                # Chạy TỪNG tệp thử như script (`-m unittest` dưới `-I` không nhập được mô-đun, gặp 17/12/2026). Chạy ĐỦ cả hai tệp
                # và gộp đầu ra: dừng sau tệp đầu trượt thì phép thử mong đợi ở tệp sau không được chạy — ca py RST ra «lỗi công cụ»
                # khi tệp đầu chỉ có một ngoại lệ RST theo thời điểm (CI 113e48b, nhóm 3).
                phan = []
                for tep_thu in ('test_goi_cong.py', 'test_vong1.py'):
                    phan.append((tep_thu, chay_lenh([sys.executable, '-I', os.path.join(dich, tep_thu)], dich, 180), doc_ra()))
                ma, ra = gop_py(phan)
            else:
                ma = chay_lenh(lenh, dich, 180)
                ra = doc_ra()
        except subprocess.TimeoutExpired:
            ma, ra = None, ''
        lb = CA_LOI_LA_BAT.get(ten)
        kq = phan_loai(loai, ma, ra, mong or ([lb] if lb else None), lb)
        truot, loi_e = ten_truot(loai, ra)
        truot = truot | (loi_e & ({lb} if lb else set()))
        if kq != HO and ten.startswith('ĐỐI CHỨNG'):
            print(ra[-3000:], flush=True)
        if kq == LOI_CONG_CU:
            print(ra[-1500:], flush=True)
            print(ly_do_cong_cu(loai, ra), flush=True)
        if kq == QUA_GIO and ten in CA_CHO_TREO:
            kq = TREO_DUNG
        ngoai = sorted(truot - set(mong or [])) if kq == BAT_DUNG else []
        return kq, {
            BAT_DUNG: f'TRƯỢT đúng: {ten}' + (f' (thêm, ngoài mong đợi: {"; ".join(ngoai)[:200]})' if ngoai else ''),
            CHUA_GAN: f'CHƯA GẮN tên phép thử mong đợi (không tính bắt): {ten} — trượt: {"; ".join(sorted(truot))[:300]}',
            TREO_DUNG: f'TRƯỢT (treo, đúng chủ ý ca): {ten}',
            HO: f'HỞ  : {ten} (phép kiểm vẫn đạt)',
            QUA_GIO: f'QUÁ GIỜ (không được phép, ca HỎNG): {ten}',
            LOI_CONG_CU: f'LỖI CÔNG CỤ (không đo được / trượt sai phép thử, ca HỎNG): {ten} — trượt: {"; ".join(sorted(truot))[:300]}',
        }[kq], truot


# Phép kiểm XUYÊN SUỐT (kiểm mù Codex PR #17, NẶNG): đúng phép thử mong đợi trượt (ca b3-12) và CÙNG LÚC một tệp thử khác lỗi
# nạp chỉ trên bản đổi → phải ra LỖI CÔNG CỤ. Đối chứng: chỉ ca b3-12 → phải ra TRƯỢT đúng. Bộ chạy mà xóa hay bỏ qua tệp
# thử khác (bỏ sót lỗi nạp) thì phép kiểm này trượt.
XUYEN_SUOT_CA = 'b3-12: nhaLech không cắt khoảng trắng'
XUYEN_SUOT_DOI = [(os.path.join('src', 'key-api', 'vong2.test.ts'), "import { boId,", "throw new Error('xuyên suốt: lỗi nạp cố ý')\nimport { boId,")]


def xuyen_suot_dat(kq: str, truot: set[str], mong: list[str] | None) -> bool:
    """Lượt xuyên suốt đạt khi ra LỖI CÔNG CỤ mà tập tên trượt có CẢ tệp lỗi nạp (vong2.test.ts) LẪN ít nhất một phép thử
    mong đợi (xác nhận hẹp Codex PR #17, NHẸ: trước đây dò chuỗi mô tả cắt 300 ký tự, chỉ có lỗi nạp vẫn qua)."""
    return kq == LOI_CONG_CU and any(la_ten_tep(t) and t.endswith('vong2.test.ts') for t in truot) and bool(truot & set(mong or []))


# Ca cố ý sai CỦA CHÍNH phép xuyên suốt (chạy trong kiểm nhanh, không tốn lượt nặng): (kết quả, tập trượt, phải đạt?).
MAU_XUYEN_SUOT = [
    (LOI_CONG_CU, {'vong2.test.ts', '<mong>'}, True),
    (LOI_CONG_CU, {'vong2.test.ts'}, False),  # chỉ lỗi nạp, không phép thử mong đợi nào trượt
    (LOI_CONG_CU, {'<mong>'}, False),  # phép thử mong đợi trượt nhưng không thấy tệp lỗi nạp
    (BAT_DUNG, {'vong2.test.ts', '<mong>'}, False),
]


def kiem_mau_xuyen_suot(mong: list[str] | None) -> list[str]:
    if not mong:
        return [f'xuyên suốt: ca {XUYEN_SUOT_CA} chưa có tên mong đợi']
    return [f'xuyên suốt: mẫu {kq}/{sorted(t)} phân loại sai' for kq, t, dat in MAU_XUYEN_SUOT
            if xuyen_suot_dat(kq, {mong[0] if x == '<mong>' else x for x in t}, mong) != dat]


def kiem_xuyen_suot() -> list[str]:
    ca = next(c for c in CA if c[0] == XUYEN_SUOT_CA)
    mong = doc_mong().get(XUYEN_SUOT_CA)
    loi = []
    kq, chu, truot = chay(ca, mong, XUYEN_SUOT_DOI)
    # Phải là lỗi công cụ VÌ tệp lỗi nạp VÀ đúng phép thử mong đợi trượt (xét tập tên trượt, không xét chuỗi mô tả).
    if not xuyen_suot_dat(kq, truot, mong):
        loi.append(f'xuyên suốt: phép thử đúng trượt + tệp khác lỗi nạp mà KHÔNG ra lỗi công cụ do tệp đó ({kq}): {chu[:200]}')
    kq, chu, _ = chay(ca, mong)
    if kq != BAT_DUNG:
        loi.append(f'xuyên suốt (đối chứng): chỉ ca {XUYEN_SUOT_CA} mà không TRƯỢT đúng ({kq}): {chu[:200]}')
    # Ca cố ý sai của chính phép kiểm: bộ chạy bỏ tệp lỗi nạp (cách cũ) thì lỗi bị giấu, ra TRƯỢT đúng — phép kiểm phân biệt được.
    kq, chu, _ = chay(ca, mong, XUYEN_SUOT_DOI, [XUYEN_SUOT_DOI[0][0]])
    if kq != BAT_DUNG:
        loi.append(f'xuyên suốt (ca cố ý sai): bỏ tệp lỗi nạp mà không ra TRƯỢT đúng ({kq}): phép kiểm không phân biệt được')
    return loi


DOI_CHUNG = [('ĐỐI CHỨNG plugin (không đổi gì)', 'plugin', K + 'cong.ts', '', ''), ('ĐỐI CHỨNG py (không đổi gì)', 'py', 'goi_cong.py', '', '')]


def main() -> int:
    sys.stdout.reconfigure(encoding="utf-8")
    ts = argparse.ArgumentParser(description='Ca cố ý sai của Key API')
    ts.add_argument('loc', nargs='?', default='', help='chỉ chạy ca có tên chứa chuỗi này (nhiều chuỗi: ngăn bằng |)')
    ts.add_argument('--kiem-doan', action='store_true', help='chỉ kiểm nhanh: mọi ca tìm thấy đoạn cần đổi (vài giây, không chạy phép thử)')
    ts.add_argument('--nhom', default='', help='i/n: chạy nhóm thứ i (1..n) trong n nhóm nhỏ (chạy dần qua cho_may.py --nhe)')
    ts.add_argument('--liet-ke', action='store_true', help='in tên các ca sẽ chạy rồi thôi')
    ts.add_argument('--xuyen-suot', action='store_true', help='chỉ chạy phép kiểm xuyên suốt (lỗi nạp tệp khác phải ra lỗi công cụ)')
    ts.add_argument('--ghi-nhan', action='store_true', help='ca CHƯA gắn tên mong đợi: ghi tên phép thử đã trượt vào tệp CHỜ DUYỆT trong thư mục tạm (soát bằng mắt rồi mới chuyển sang ca-sai-mong.json)')
    a = ts.parse_args()
    # Luôn kiểm nhanh TRƯỚC: một ca hỏng thì dừng, không tốn lượt chạy nặng nào.
    loi = tu_kiem()
    for x in loi:
        print(x, flush=True)
    if loi:
        return 1
    print(f'kiểm nhanh đạt: {len(CA)} ca đều thấy đoạn cần đổi; {len(CA_HONG_MAU)} ca mẫu hỏng đều bị bắt', flush=True)
    print(f'độ phủ tên mong đợi: {len(doc_mong())} ca có tên; ngoại lệ có chủ ý {len(CA_LOI_LA_BAT)} ca Python lỗi-là-bắt + {len(CA_CHO_TREO)} ca treo; '
          f'NỢ {len(doc_no())} ca chưa gắn (trần {NO_TOI_DA}, chỉ được giảm)', flush=True)
    if a.kiem_doan:
        return 0
    if a.xuyen_suot:
        loi = kiem_xuyen_suot()
        for x in loi:
            print(x, flush=True)
        print('xuyên suốt: ' + ('HỎNG' if loi else 'đạt (lỗi nạp tệp khác → lỗi công cụ; đối chứng → trượt đúng)'), flush=True)
        return 1 if loi else 0
    loc = a.loc
    # Nhiều mẫu ngăn bằng «|» (chạy vài ca rời trong một lượt, một lần đối chứng).
    ds = [c for c in CA if not loc or any(x in c[0] for x in loc.split('|'))]
    if a.nhom:
        i, n = (int(x) for x in a.nhom.split('/'))
        if not 1 <= i <= n:
            print('--nhom phải là i/n với 1 <= i <= n', flush=True)
            return 2
        ds = ds[(i - 1) * len(ds) // n:i * len(ds) // n]
    if a.liet_ke:
        for c in ds:
            print(c[0])
        return 0
    hong = 0
    # Đối chứng: bản sao KHÔNG sửa gì phải ĐẠT. Nếu trượt thì mọi «TRƯỢT đúng» bên dưới vô nghĩa (lỗi môi
    # trường, lỗi nhập mô-đun…), nên dừng ngay (gặp 17/12/2026: `-m unittest` dưới `-I` trượt vì lỗi nhập).
    for dc in DOI_CHUNG:
        if not any(c[1] == dc[1] for c in ds):
            continue
        kq, chu, _ = chay(dc)
        if kq != HO:
            print(f'ĐỐI CHỨNG HỎNG: {dc[0]} ({chu})', flush=True)
            return 1
        print(f'đối chứng đạt: {dc[0]}', flush=True)
    dem: dict[str, int] = {}
    mong = doc_mong()
    no = set(doc_no())
    for ca in ds:
        t0 = time.monotonic()
        kq, chu, truot = chay(ca, mong.get(ca[0]))
        print(f'{chu} ({time.monotonic() - t0:.0f} s)', flush=True)
        if kq == CHUA_GAN and a.ghi_nhan and truot:
            # Ghi vào tệp CHỜ DUYỆT, không vào ca-sai-mong.json: tên do lần chạy sinh ra phải được người soát bằng mắt rồi
            # mới chuyển sang (xác nhận hẹp PR #8 lượt 2: không tự duyệt). Đọc lại rồi ghi (nhóm nối tiếp không đè nhau).
            try:
                m2 = json.load(open(TEP_CHO_DUYET, encoding='utf-8'))
            except FileNotFoundError:
                m2 = {}
            m2[ca[0]] = sorted(truot)
            json.dump(dict(sorted(m2.items())), open(TEP_CHO_DUYET, 'w', encoding='utf-8', newline='\n'), ensure_ascii=False, indent=1)
            print(f'  → {len(truot)} tên vào tệp chờ duyệt', flush=True)
        # Ca trong danh sách nợ: có phép thử trượt nhưng chưa có tên để xét «đúng chỗ» → đếm riêng là NỢ, không tính bắt đúng,
        # không làm hỏng lượt (nợ đã ghi nhận); mọi kết quả khác của ca nợ (HỞ, lỗi công cụ, quá giờ) vẫn là hỏng.
        if kq == CHUA_GAN and ca[0] in no:
            kq = 'no_chua_gan'
        dem[kq] = dem.get(kq, 0) + 1
        if kq not in (BAT_DUNG, TREO_DUNG, 'no_chua_gan'):
            hong = 1
    print('tổng: ' + ', '.join(f'{k} {v}' for k, v in sorted(dem.items())), flush=True)
    return hong


if __name__ == '__main__':
    sys.exit(main())
