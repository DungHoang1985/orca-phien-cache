// Một hàm gọi ra duy nhất (THIET-KE.md §6.5, NẶNG 3). Thư mục key-api/ chỉ có tệp này gọi `fetch`
// (phép kiểm tĩnh trong key-api.tinh.test.ts). Luật:
//  1. URL phải nằm trong danh sách đích cho phép (bảng base_url nhà cung cấp; nguồn tin khi công tắc bật);
//  2. luôn `redirect: 'manual'`; gặp 3xx/opaqueredirect thì ném `chuyen_huong`, không đi theo;
//  3. header gửi đi dựng mới hoàn toàn: Content-Type, Accept và khóa của đúng nhà đó. Không chuyển
//     token nội bộ, cookie hay bất kỳ header nào của khách.

export class LoiGoiRa extends Error {
  constructor(readonly ma: 'chuyen_huong' | 'dich_cam' | 'mang' | 'het_gio' | 'qua_lon') {
    super(ma)
  }
}

export type YeuCauRa = {
  method?: 'GET' | 'POST'
  /** Khóa của nhà cung cấp (đặt thành `Authorization: Bearer …`). */
  khoa?: string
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

/** Dựng hàm gọi ra với danh sách đích lấy lúc gọi (công tắc tải tin có thể đổi). */
export function taoGoiRa(dichChoPhep: () => readonly string[]): GoiRa {
  return async (url, yc) => {
    if (!trongDanhSach(url, dichChoPhep())) throw new LoiGoiRa('dich_cam')
    const headers: Record<string, string> = { Accept: yc.accept ?? 'application/json' }
    if (yc.than !== undefined) headers['Content-Type'] = 'application/json'
    if (yc.khoa) headers.Authorization = `Bearer ${yc.khoa}`
    let r: Response
    try {
      r = await fetch(url, {
        method: yc.method ?? (yc.than !== undefined ? 'POST' : 'GET'),
        headers,
        body: yc.than,
        redirect: 'manual',
        signal: yc.signal,
        credentials: 'omit',
        cache: 'no-store'
      } as RequestInit)
    } catch (e) {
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
