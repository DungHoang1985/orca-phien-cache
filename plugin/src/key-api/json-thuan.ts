import { TU_CONG_KHAI } from './tu-cong-khai'

// Chỉ JSON thuần đi qua ranh giới bảng ↔ worker và vào storage. Orca từ chối `undefined` (invalid_params /
// "persist values must be plain JSON"). Lỗi này gặp HAI lần khi viết Key API (17/12/2026: storage của kho
// key, rồi `plugin.request` của bảng), nên mọi lần ghi storage và gọi worker trong key-api/ phải đi qua
// hai hàm dưới đây; phép kiểm tĩnh trong key-api.tinh.test.ts cấm gọi thẳng.
export function jsonThuan<T>(v: T): T {
  return v === undefined ? v : (JSON.parse(JSON.stringify(v)) as T)
}

type KhoThuan = { get(k: string): Promise<unknown>; set(k: string, v: any): Promise<void> }
/** Bọc storage: mọi lần ghi làm sạch về JSON thuần trước. */
export function khoJson(kho: { get(k: string): Promise<unknown>; set(k: string, v: any): Promise<void> }): KhoThuan {
  return { get: (k) => kho.get(k), set: (k, v) => kho.set(k, jsonThuan(v)) }
}

/** Chữ thay cho một chuỗi bị che khi dọn dữ liệu cũ (cùng chữ kho-key.ts dùng cho nhãn/dự án). */
export const DA_CHE = 'da-che'

/** Lỗi của kho ghi: lệnh của bảng trả đúng mã này (không trả thông điệp). */
export class LoiGhi extends Error {
  constructor(readonly ma: 'khoa_khong_hop_le' | 'giong_key' | 'nap_thieu' | 'quet_loi') {
    super(ma)
  }
}

/** Mọi chữ trong một giá trị JSON: mọi chuỗi và mọi khóa đối tượng. */
export function chuTrong(v: unknown, ra: string[] = []): string[] {
  if (typeof v === 'string') ra.push(v)
  else if (Array.isArray(v)) for (const x of v) chuTrong(x, ra)
  else if (v && typeof v === 'object')
    for (const [k, x] of Object.entries(v)) {
      ra.push(k)
      chuTrong(x, ra)
    }
  return ra
}

type KhoGoc = KhoThuan & { keys(): Promise<string[]> }

/** Quyền ghi bên trong một đoạn độc quyền của KhoGhi; hết hiệu lực khi đoạn kết thúc. */
export type Viet = {
  get(k: string): Promise<unknown>
  /** Các khóa `keyApi.*` đang lưu. */
  keys(): Promise<string[]>
  set(k: string, v: unknown): Promise<void>
  /** Mọi khóa `keyApi.*` đã lưu có chữ nào chứa mảnh trong tập không. Đọc lỗi → ném LoiGhi('quet_loi'). */
  coManhTrongKho(co: (s: string) => boolean): Promise<boolean>
}

/**
 * KHO GHI DUY NHẤT của worker Key API (NGUYEN-NHAN-GOC.md §3). Giữ bất biến «storage `keyApi.*` không chứa mảnh
 * của bí mật đã nhận» bằng CỬA VÀO, không sửa dữ liệu đã lưu:
 *  1. mọi lần ghi, và mọi lần nhận bí mật mới (`doc`), chạy tuần tự dưới MỘT khóa;
 *  2. lần ghi có chữ dính mảnh bí mật hiện hành → từ chối (LoiGhi 'giong_key'), không đổi gì;
 *  3. danh sách bí mật chưa đủ (`napDu` sai) → chỉ nhận lần ghi không thêm chữ mới so với bản đang lưu
 *     (bật/tắt, giới hạn, xóa) và khóa trong `mienNapThieu` (trạng thái cổng: chỉ số, mã, ID, tên đã nhận).
 */
export class KhoGhi {
  private hang: Promise<unknown> = Promise.resolve()
  constructor(
    private kho: KhoGoc,
    private coManh: (s: string) => boolean,
    private napDu: () => boolean,
    private mienNapThieu: ReadonlySet<string> = new Set(),
    private tienTo = 'keyApi.'
  ) {}

  get(k: string): Promise<unknown> {
    return this.kho.get(k)
  }
  set(k: string, v: unknown): Promise<void> {
    return this.doc((w) => w.set(k, v))
  }
  /** Chạy `fn` độc quyền; `fn` chỉ ghi qua `w` (gọi `set`/`doc` lồng bên trong sẽ chờ mãi, nên không làm). */
  doc<T>(fn: (w: Viet) => Promise<T>): Promise<T> {
    const viec = this.hang.then(async () => {
      let het = false
      const w: Viet = {
        get: (k) => this.kho.get(k),
        keys: async () => (await this.kho.keys()).filter((k) => k.startsWith(this.tienTo)),
        set: async (k, v) => {
          if (het) throw new LoiGhi('khoa_khong_hop_le')
          await this.ghi(k, v)
        },
        coManhTrongKho: async (co) => {
          let ds: string[]
          try {
            ds = await this.kho.keys()
            for (const k of ds) if (k.startsWith(this.tienTo) && chuTrong(await this.kho.get(k)).some(co)) return true
          } catch {
            throw new LoiGhi('quet_loi')
          }
          return false
        }
      }
      try {
        return await fn(w)
      } finally {
        het = true
      }
    })
    this.hang = viec.catch(() => {})
    return viec
  }
  private async ghi(k: string, v: unknown): Promise<void> {
    if (typeof k !== 'string' || !k.startsWith(this.tienTo)) throw new LoiGhi('khoa_khong_hop_le')
    const j = jsonThuan(v) ?? null
    const chu = chuTrong(j)
    if (chu.some(this.coManh)) throw new LoiGhi('giong_key')
    if (!this.napDu() && !this.mienNapThieu.has(k)) {
      // Chữ mới chỉ được là từ công khai (tên trường như `choXoa` khi đánh dấu chờ xóa), không phải chữ tự nhập.
      const cu = new Set(chuTrong(await this.kho.get(k)))
      if (chu.some((s) => !cu.has(s) && !TU_CONG_KHAI.includes(s.replace(/[A-Z]/g, (c) => c.toLowerCase())))) throw new LoiGhi('nap_thieu')
    }
    await this.kho.set(k, j)
  }
}

/**
 * Dọn DỮ LIỆU CŨ (ghi bởi bản trước khi có KhoGhi) một lần lúc khởi động, khi đã nạp đủ bí mật. Với dữ liệu ghi
 * bởi bản này, bất biến đã giữ nên không đổi gì. Chuỗi dính mảnh → `da-che`; khóa đối tượng dính mảnh → bỏ mục;
 * phần tử chuỗi của mảng → bỏ. Bỏ tên miền khỏi blocklist (`keyApi.km.loc`) thì lần tải gần nhất thành hỏng:
 * mất «đã xác minh», link không mở được tới lần tải tốt sau (Codex lần 4, NẶNG 5).
 */
export function lamSach(v: unknown, co: (s: string) => boolean): unknown {
  if (typeof v === 'string') return co(v) ? DA_CHE : v
  if (Array.isArray(v)) return v.filter((x) => typeof x !== 'string' || !co(x)).map((x) => lamSach(x, co))
  if (v && typeof v === 'object') {
    const ra: Record<string, unknown> = {}
    // `id` do mã tự sinh: không bao giờ đổi (đổi thì key mồ côi).
    for (const [k, x] of Object.entries(v)) if (!co(k)) ra[k] = k === 'id' ? x : lamSach(x, co)
    return ra
  }
  return v
}
export async function donCu(w: Viet, co: (s: string) => boolean, khoa: string[], now: number): Promise<boolean> {
  let doi = false
  for (const k of khoa) {
    const v = await w.get(k)
    if (!chuTrong(v).some(co)) continue
    let moi = lamSach(v, co) as Record<string, any>
    if (k === 'keyApi.km.loc' && moi && typeof moi === 'object') {
      const cu = v as Record<string, any>
      if (JSON.stringify(cu.banTot ?? null) !== JSON.stringify(moi.banTot ?? null) || JSON.stringify(cu.tungChan ?? {}) !== JSON.stringify(moi.tungChan ?? {}))
        moi = { ...moi, lanTai: { luc: now, ok: false, lyDo: 'du_lieu_cu' } }
    }
    await w.set(k, moi)
    doi = true
  }
  return doi
}
