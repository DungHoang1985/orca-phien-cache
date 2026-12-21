// Một hàm gọi ra duy nhất (THIET-KE.md §6.5, NẶNG 3). Thư mục key-api/ chỉ có tệp này gọi `fetch`
// (phép kiểm tĩnh trong key-api.tinh.test.ts). Luật:
//  1. URL phải nằm trong danh sách đích cho phép (bảng base_url nhà cung cấp; nguồn tin khi công tắc bật);
//  2. luôn `redirect: 'manual'`; gặp 3xx/opaqueredirect thì ném `chuyen_huong`, không đi theo;
//  3. header gửi đi dựng mới hoàn toàn: Content-Type, Accept và khóa của đúng nhà đó. Không chuyển
//     token nội bộ, cookie hay bất kỳ header nào của khách.
//  4. Đích là tên máy anh tự nhập («Nhà khác…»): tên miền công khai chưa đủ — DNS có thể trỏ về máy nội bộ. Kết nối
//     tới đó đi qua `https.request` với `lookup` kiểm từng địa chỉ NGAY LÚC KẾT NỐI (dùng đúng địa chỉ đã kiểm, TLS vẫn
//     kiểm chứng chỉ theo tên máy); có địa chỉ không công cộng → `ip_noi_bo`, không mở kết nối (kiểm mù PR #8, VỪA).
import * as https from 'node:https'
import * as dns from 'node:dns'
import { isIP } from 'node:net'
import { Readable } from 'node:stream'
import { laPhieu, type PhieuGui } from './nha-cung-cap'

export class LoiGoiRa extends Error {
  constructor(readonly ma: 'chuyen_huong' | 'dich_cam' | 'mang' | 'het_gio' | 'qua_lon' | 'ip_noi_bo' | 'noi_nhan_lech') {
    super(ma)
  }
}

export type YeuCauRa = {
  method?: 'GET' | 'POST'
  /** Phiếu gửi key (nha-cung-cap.ts `phieuGui`): CÁCH DUY NHẤT để gắn key (`Authorization: Bearer …`) vào yêu cầu. URL
   *  gọi phải đúng `phieu.url`; phiếu giả hay URL khác → `noi_nhan_lech`, không mở kết nối (docs/PHUONG-AN-NOI-NHAN-KEY.md BB-3). */
  phieu?: PhieuGui
  /** Thân JSON đã dựng (chuỗi). */
  than?: string
  accept?: string
  signal?: AbortSignal
}

/** Một đích cho phép: so cả gốc (scheme+host+port) và tiền tố đường dẫn có ranh giới `/`. */
export function trongDanhSach(url: string, dich: readonly string[]): boolean {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return false
  }
  if (u.username || u.password) return false
  for (const d of dich) {
    let g: URL
    try {
      g = new URL(d)
    } catch {
      continue
    }
    if (u.origin !== g.origin) continue
    // Đích có chuỗi truy vấn (RSS): phải khớp nguyên văn, không nhận kênh khác.
    if (g.search) {
      if (u.href === g.href) return true
      continue
    }
    if (u.search && g.pathname.endsWith('.json') || u.search && g.pathname.endsWith('.yaml')) continue
    const p = g.pathname.replace(/\/+$/, '')
    if (u.pathname === p || u.pathname.startsWith(p + '/') || p === '') return true
  }
  return false
}

export type GoiRa = (url: string, yc: YeuCauRa) => Promise<Response>

/** IPv4 dạng chấm → 4 số; null nếu không phải. */
function v4(ip: string): number[] | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip)
  return m ? m.slice(1).map(Number) : null
}
/** IPv6 (đã chuẩn hóa dạng nén, chữ thường, không có IPv4 dạng chấm) → 8 nhóm 16 bit; null nếu sai. */
function v6(s: string): number[] | null {
  const [trai, phai, thua] = s.split('::')
  if (thua !== undefined) return null
  const t = trai ? trai.split(':') : []
  const p = phai === undefined ? [] : phai ? phai.split(':') : []
  const giua = phai === undefined ? 0 : 8 - t.length - p.length
  if (giua < 0 || (phai === undefined && t.length !== 8)) return null
  const ds = [...t, ...Array(giua).fill('0'), ...p]
  return ds.length === 8 && ds.every((x) => /^[0-9a-f]{1,4}$/.test(x)) ? ds.map((x) => parseInt(x, 16)) : null
}
/** Địa chỉ IP công cộng (định tuyến toàn cầu), theo bảng IANA Special-Purpose Address Registry (IPv4 và IPv6).
 *  IPv6 theo DANH SÁCH CHO PHÉP: chỉ 2000::/3 (unicast toàn cầu), trừ các dải đặc biệt không định tuyến toàn cầu hay đường
 *  hầm (2001::/23 gồm Teredo, 2001:db8::/32, 2002::/16 6to4, 3fff::/20); IPv4 nhúng (::ffff:0:0/96, 64:ff9b::/96) xét theo
 *  IPv4 bên trong; mọi dải khác (100::/64, 64:ff9b:1::/48, 5f00::/16, ULA, link-local, multicast…) KHÔNG công cộng
 *  (xác nhận hẹp PR #8, B2: danh sách chặn từng để lọt 100::1, 2001:2::1). */
export function laIpCongKhai(ip: string): boolean {
  const a = v4(ip)
  if (a) {
    const [x, y, z] = a
    if (a.some((n) => n > 255)) return false
    if (x === 0 || x === 10 || x === 127 || x >= 224) return false // này, riêng, loopback, multicast, dành riêng, broadcast
    if (x === 100 && y >= 64 && y <= 127) return false // CGNAT
    if (x === 169 && y === 254) return false
    if (x === 172 && y >= 16 && y <= 31) return false
    if (x === 192 && (y === 168 || (y === 0 && (z === 0 || z === 2)) || (y === 88 && z === 99))) return false // riêng, IETF, TEST-NET-1, 6to4 relay
    if (x === 198 && (y === 18 || y === 19 || (y === 51 && z === 100))) return false // đo kiểm, TEST-NET-2
    if (x === 203 && y === 0 && z === 113) return false // TEST-NET-3
    return true
  }
  if (isIP(ip) !== 6) return false
  // Chuẩn hóa (0:0:0:0:0:0:0:1 → ::1, ::ffff:1.2.3.4 → ::ffff:102:304) rồi tách đủ 8 nhóm.
  let s = ip.toLowerCase().replace(/%.*$/, '')
  try {
    s = new URL(`http://[${s}]/`).hostname.slice(1, -1)
  } catch {
    return false
  }
  const h = v6(s)
  if (!h) return false
  const v4Cuoi = () => laIpCongKhai(`${h[6] >> 8}.${h[6] & 255}.${h[7] >> 8}.${h[7] & 255}`)
  if (h.slice(0, 5).every((x) => x === 0) && h[5] === 0xffff) return v4Cuoi() // ::ffff:0:0/96
  if (h[0] === 0x64 && h[1] === 0xff9b && h.slice(2, 6).every((x) => x === 0)) return v4Cuoi() // 64:ff9b::/96 (NAT64)
  if ((h[0] & 0xe000) !== 0x2000) return false // ngoài 2000::/3
  if (h[0] === 0x2001 && h[1] < 0x200) return false // 2001::/23 (Teredo 2001::/32, ORCHID, đo kiểm…)
  if (h[0] === 0x2001 && h[1] === 0xdb8) return false // tài liệu
  if (h[0] === 0x2002) return false // 6to4: đường hầm có thể dẫn về IPv4 nội bộ
  if (h[0] === 0x3fff && h[1] < 0x1000) return false // 3fff::/20 tài liệu
  return true
}

type BoPhanGiai = (host: string, cb: (err: Error | null, ds: { address: string; family: number }[]) => void) => void
const phanGiaiThat: BoPhanGiai = (host, cb) => dns.lookup(host, { all: true, verbatim: true }, (e, ds) => cb(e, (ds ?? []) as { address: string; family: number }[]))

/** `lookup` cho `https.request`: phân giải, MỌI địa chỉ phải công cộng (một địa chỉ nội bộ là bỏ cả tên máy). */
export function lookupCongKhai(phanGiai: BoPhanGiai = phanGiaiThat) {
  return (host: string, opts: { all?: boolean; family?: number } | number, cb: (...a: any[]) => void) => {
    const o = typeof opts === 'object' && opts ? opts : {}
    phanGiai(host, (e, ds) => {
      if (e) return cb(e)
      const loc = ds.filter((d) => !o.family || d.family === o.family)
      if (!loc.length && !ds.some((d) => !laIpCongKhai(d.address))) return cb(Object.assign(new Error('khong_co_dia_chi'), { code: 'ENOTFOUND' }))
      if (!loc.length || ds.some((d) => !laIpCongKhai(d.address))) {
        const loi = Object.assign(new Error('ip_noi_bo'), { code: 'EIPNOIBO' })
        return cb(loi)
      }
      if (o.all) return cb(null, loc)
      cb(null, loc[0].address, loc[0].family)
    })
  }
}

/** Dựng `Response` từ mã và thân của https: mã không được mang thân (204, 205, 304, 1xx) → thân rỗng và bỏ dòng dữ liệu;
 *  mã ngoài 200–599 → 502. Không ném vì mã lạ (Response ném TypeError thì callback https văng ra ngoài: phản biện VỪA 2). */
export function dungResponse(st: number, h: Headers, than: () => ReadableStream, boThan: () => void): Response {
  const coThan = !(st === 204 || st === 205 || st === 304 || st < 200 || st > 599)
  if (!coThan) boThan()
  return new Response(coThan ? than() : null, { status: st < 200 || st > 599 ? 502 : st, headers: h })
}

/** Gọi qua `https.request` với lookup kiểm IP; trả `Response` như fetch (không theo chuyển hướng). */
function goiKiemIp(url: string, init: { method: string; headers: Record<string, string>; body?: string; signal?: AbortSignal }, phanGiai?: BoPhanGiai): Promise<Response> {
  return new Promise((ok, loi) => {
    const req = https.request(url, { method: init.method, headers: init.headers, signal: init.signal, lookup: lookupCongKhai(phanGiai) as any, agent: false }, (res) => {
      const h = new Headers()
      for (const [k, v] of Object.entries(res.headers)) if (v !== undefined) h.set(k, Array.isArray(v) ? v.join(', ') : String(v))
      try {
        ok(dungResponse(res.statusCode ?? 502, h, () => Readable.toWeb(res) as unknown as ReadableStream, () => res.resume()))
      } catch {
        res.destroy()
        loi(new LoiGoiRa('mang'))
      }
    })
    req.on('error', (e: Error & { code?: string }) => loi(e.code === 'EIPNOIBO' ? new LoiGoiRa('ip_noi_bo') : e))
    req.end(init.body)
  })
}

export type TuyChonGoiRa = {
  /** URL này phải kiểm IP lúc kết nối (tên máy của nhà tự nhập). */
  kiemIp?: (url: URL) => boolean
  /** Chỉ phép thử: bộ phân giải giả. */
  phanGiai?: BoPhanGiai
  /** CHỈ PHÉP THỬ: đổi URL thật sang máy chủ giả, SAU khi đã xét phiếu và danh sách đích (nha-cung-cap.ts `doiDichThu`). */
  doiDich?: (url: string) => string
  /** CHỈ PHÉP THỬ: URL đã đổi phải nằm trong danh sách này. */
  dichThu?: () => readonly string[]
}

/** Dựng hàm gọi ra với danh sách đích lấy lúc gọi (công tắc tải tin có thể đổi). */
export function taoGoiRa(dichChoPhep: () => readonly string[], tcg: TuyChonGoiRa = {}): GoiRa {
  return async (url, yc) => {
    // Cổng nơi nhận (BB-3): có phiếu thì phiếu phải do `phieuGui` dựng và URL phải đúng URL của phiếu.
    if (yc.phieu !== undefined && (!laPhieu(yc.phieu) || url !== yc.phieu.url)) throw new LoiGoiRa('noi_nhan_lech')
    if (!trongDanhSach(url, dichChoPhep())) throw new LoiGoiRa('dich_cam')
    let gui = url
    if (tcg.doiDich) {
      gui = tcg.doiDich(url)
      if (gui !== url && !trongDanhSach(gui, tcg.dichThu?.() ?? [])) throw new LoiGoiRa('dich_cam')
    }
    const headers: Record<string, string> = { Accept: yc.accept ?? 'application/json' }
    if (yc.than !== undefined) headers['Content-Type'] = 'application/json'
    if (yc.phieu) headers.Authorization = `Bearer ${yc.phieu.khoa}`
    const method = yc.method ?? (yc.than !== undefined ? 'POST' : 'GET')
    let r: Response
    try {
      const u = new URL(gui)
      if (tcg.kiemIp?.(u)) {
        if (u.protocol !== 'https:') throw new LoiGoiRa('dich_cam')
        r = await goiKiemIp(gui, { method, headers, body: yc.than, signal: yc.signal }, tcg.phanGiai)
      } else
      r = await fetch(gui, {
        method,
        headers,
        body: yc.than,
        redirect: 'manual',
        signal: yc.signal,
        credentials: 'omit',
        cache: 'no-store'
      } as RequestInit)
    } catch (e) {
      if (e instanceof LoiGoiRa) throw e
      if (yc.signal?.aborted) throw new LoiGoiRa('het_gio')
      throw new LoiGoiRa('mang')
    }
    if (r.type === 'opaqueredirect' || (r.status >= 300 && r.status < 400)) {
      try {
        await r.body?.cancel()
      } catch {}
      throw new LoiGoiRa('chuyen_huong')
    }
    return r
  }
}

/** Đọc thân tối đa `toiDa` byte; vượt thì ném `qua_lon`. */
export async function docThan(r: Response, toiDa: number): Promise<Uint8Array> {
  const reader = r.body?.getReader()
  if (!reader) return new Uint8Array(0)
  const phan: Uint8Array[] = []
  let n = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    n += value.byteLength
    if (n > toiDa) {
      try {
        await reader.cancel()
      } catch {}
      throw new LoiGoiRa('qua_lon')
    }
    phan.push(value)
  }
  const out = new Uint8Array(n)
  let o = 0
  for (const p of phan) {
    out.set(p, o)
    o += p.byteLength
  }
  return out
}
