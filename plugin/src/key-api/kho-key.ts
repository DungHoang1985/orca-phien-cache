// Kho key (THIET-KE.md §5). Tệp DUY NHẤT trong plugin được gọi `secrets.*` (phép kiểm tĩnh giữ luật này).
// Bước 0: gọi `secrets.protection` qua host; thiếu phương thức, lỗi, hay status khác `os-keyring` thì khóa
// cả GHI KEY lẫn KHỞI ĐỘNG CỔNG, không lùi về chữ trần.
// Không handler nào trả key đầy đủ: `ds()` trả bản che; phần không bí mật để trong storage.
import { BoChe, maskKey } from './che'
import type { KeyCong } from './cong'
import { laNha, type IdNha } from './nha-cung-cap'
import { khoJson } from './json-thuan'

export type HostKho = { has(method: string): boolean; call(method: string, params?: unknown): Promise<unknown> }
export type BiMat = { get(k: string): Promise<string | null>; set(k: string, v: string): Promise<void>; delete(k: string): Promise<void> }
export type KhoLuu = { get(k: string): Promise<unknown>; set(k: string, v: any): Promise<void> }
/** Ghi/xóa token trong Windows Credential Manager (token qua stdin). */
export type GhiCred = (lenh: 'ghi' | 'xoa', token?: string) => Promise<boolean>

export type KeyMeta = {
  id: string
  nha: IdNha
  nhan: string
  duoi: string
  bat: boolean
  duAn?: string
  gioiHanNgay?: number
  them: number
  /** Xóa khỏi kho bí mật chưa thành công: key bị tắt, chờ thử xóa lại (Codex vòng 1, điểm 6). */
  choXoa?: boolean
}

export type BaoVe = { ok: true } | { ok: false; lyDo: 'thieu_api' | 'loi_goi' | 'khong_bao_ve' }

const KHOA_DS = 'keyApi.keys'
const BM_KEY = (id: string) => `key.${id}`
const BM_TOKEN = 'cong.token'

export const MAU_NHAN = /^[\p{L}\p{N} _.-]{1,32}$/u
export const MAU_KHOA = /^[\x21-\x7E]{12,512}$/
export const MAU_DU_AN = /^[A-Za-z0-9_.-]{1,32}$/

/** Kiểm nhãn tự nhập: mẫu cho phép; không có chuỗi chữ/số liền ≥ 16; không chứa phần ≥ 8 ký tự của key. */
export function kiemNhan(nhan: string, khoa: string, che: BoChe): string | null {
  if (typeof nhan !== 'string' || !MAU_NHAN.test(nhan)) return 'nhan_sai'
  return giongBiMat(nhan, khoa, che) ? 'nhan_giong_key' : null
}

/**
 * Một trường tự nhập (nhãn, dự án, tên model, tên chuỗi…) có giống bí mật không: chuỗi chữ/số liền ≥ 16, hoặc
 * chứa mảnh ≥ 8 ký tự của key đang nhập hay của BẤT KỲ bí mật đã lưu nào. Mọi trường tự nhập phải qua hàm này
 * (Codex vòng 1, điểm 1; bộ dò mọi lệnh bảng trong vong1.test.ts giữ luật).
 */
export function giongBiMat(s: string, khoaMoi: string | null, che: BoChe): boolean {
  if (/[\p{L}\p{N}]{16,}/u.test(s)) return true
  // Không phân biệt hoa thường (Codex xác nhận hẹp lần 3: nhãn `mnopqrstuvwx` của key `MNopQRstUVwx`).
  const t = s.toLowerCase()
  if (khoaMoi) for (let i = 0; i + 8 <= khoaMoi.length; i++) if (t.includes(khoaMoi.slice(i, i + 8).toLowerCase())) return true
  return che.coManh(s) || che.coManhThuong(s)
}

const DA_CHE_TRUONG = 'da-che'

function idMoi(): string {
  const b = new Uint8Array(6)
  crypto.getRandomValues(b)
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
}

export function tokenMoi(): string {
  const b = new Uint8Array(32)
  crypto.getRandomValues(b)
  let s = ''
  for (const x of b) s += String.fromCharCode(x)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export class KhoKey {
  private meta: KeyMeta[] = []
  private khoa = new Map<string, string>()
  private tk: string | null = null
  baoVe: BaoVe = { ok: false, lyDo: 'thieu_api' }

  private host: HostKho
  private secrets: BiMat
  private luuTru: KhoLuu
  /** `orca` của worker: kho tự lấy `host`, `secrets`, `storage` để chỉ tệp này chạm `secrets`. */
  constructor(
    orca: { host: HostKho; secrets: BiMat; storage: KhoLuu },
    private che: BoChe,
    private ghiCred: GhiCred,
    private now: () => number = Date.now
  ) {
    this.host = orca.host
    this.secrets = orca.secrets
    this.luuTru = khoJson(orca.storage)
  }

  /** Cổng kiểm `protection` (§5.2 mục 1). Đọc trường `status` từ host, không dùng tiện ích SecretsApi. */
  async kiemBaoVe(): Promise<BaoVe> {
    if (!this.host.has('secrets.protection')) return (this.baoVe = { ok: false, lyDo: 'thieu_api' })
    let r: unknown
    try {
      r = await this.host.call('secrets.protection')
    } catch {
      return (this.baoVe = { ok: false, lyDo: 'loi_goi' })
    }
    if (!r || typeof r !== 'object' || (r as { status?: unknown }).status !== 'os-keyring') return (this.baoVe = { ok: false, lyDo: 'khong_bao_ve' })
    return (this.baoVe = { ok: true })
  }

  /** Danh sách bí mật trong bộ che đã ĐỦ chưa (mọi key trong danh mục và token đã đọc được). Chưa đủ thì
   *  worker lọc theo hướng chặn: không biết bí mật nào thì không thể nói chuỗi nào sạch (phản biện điểm ra). */
  napDu = false

  /** Nạp danh sách và key vào bộ nhớ worker (chỉ khi bảo vệ đạt). */
  async nap(): Promise<void> {
    this.napDu = false
    if (!(await this.kiemBaoVe()).ok) {
      // Không đọc được kho bí mật: đủ chỉ khi danh mục rỗng (chưa từng có key nào).
      const v = await this.luuTru.get(KHOA_DS).catch(() => null)
      this.napDu = Array.isArray(v) && v.length === 0 || v === null
      return
    }
    const v = await this.luuTru.get(KHOA_DS)
    this.meta = Array.isArray(v) ? (v as KeyMeta[]).filter((m) => m && typeof m.id === 'string' && laNha(m.nha)) : []
    let du = true
    for (const m of this.meta) {
      try {
        const k = await this.secrets.get(BM_KEY(m.id))
        if (k) {
          this.khoa.set(m.id, k)
          this.che.them(k)
        }
      } catch {
        du = false // đọc lỗi một key: đọc tiếp các key khác, nhưng danh sách chưa đủ
      }
    }
    try {
      this.tk = await this.secrets.get(BM_TOKEN)
      this.che.them(this.tk)
    } catch {
      du = false
    }
    this.napDu = du
    if (this.locMeta()) await this.luu()
  }

  /** Thay mọi trường tự nhập đã lưu có chứa mảnh bí mật (lưu từ trước khi có key đó). Trả true nếu đổi. */
  private locMeta(): boolean {
    let doi = false
    // Cả mảnh khác hoa thường (như mọi chỗ lọc khác của worker: `sach` = coManh || coManhThuong).
    const ban = (s: string) => this.che.coManh(s) || this.che.coManhThuong(s)
    for (const m of this.meta) {
      if (typeof m.nhan !== 'string' || ban(m.nhan)) {
        m.nhan = DA_CHE_TRUONG
        doi = true
      }
      if (m.duAn !== undefined && (typeof m.duAn !== 'string' || ban(m.duAn))) {
        m.duAn = DA_CHE_TRUONG
        doi = true
      }
    }
    return doi
  }

  private luu() {
    this.locMeta() // lọc cả bản ghi vừa push, ngay trước khi lưu
    return this.luuTru.set(KHOA_DS, this.meta)
  }

  get token(): string | null {
    return this.baoVe.ok ? this.tk : null
  }

  /** Key cho cổng (khóa đầy đủ, chỉ dùng trong worker). */
  keyCong(): KeyCong[] {
    if (!this.baoVe.ok) return []
    return this.meta
      .filter((m) => this.khoa.has(m.id) && !m.choXoa)
      .map((m) => ({ id: m.id, nha: m.nha, khoa: this.khoa.get(m.id)!, bat: m.bat, duAn: m.duAn, gioiHanNgay: m.gioiHanNgay }))
  }

  /** Danh sách đã che cho bảng. */
  ds(): (Omit<KeyMeta, 'duoi'> & { che: string })[] {
    this.locMeta()
    return this.meta.map(({ duoi, ...m }) => ({ ...m, che: duoi ? '…' + duoi : '****' }))
  }

  /** Hàng đợi thêm key: hai `them` không chạy xen nhau, nên nhãn/dự án của lần sau được xét với key của lần
   *  trước (không lưu mảnh key thêm xen giữa vào `keyApi.keys`; phản biện sau 70a26208). */
  private hangThem: Promise<unknown> = Promise.resolve()
  them(o: { nha: unknown; nhan: unknown; khoa: unknown; duAn?: unknown; gioiHanNgay?: unknown }): Promise<{ ok: true; id: string } | { ok: false; ma: string }> {
    const viec = this.hangThem.then(() => this.themThat(o))
    this.hangThem = viec.catch(() => {})
    return viec
  }

  private async themThat(o: { nha: unknown; nhan: unknown; khoa: unknown; duAn?: unknown; gioiHanNgay?: unknown }): Promise<{ ok: true; id: string } | { ok: false; ma: string }> {
    if (!(await this.kiemBaoVe()).ok) return { ok: false, ma: 'kho_khoa' }
    if (!laNha(o.nha)) return { ok: false, ma: 'nha_sai' }
    if (typeof o.khoa !== 'string' || !MAU_KHOA.test(o.khoa)) return { ok: false, ma: 'key_sai_dinh_dang' }
    const ln = kiemNhan(typeof o.nhan === 'string' ? o.nhan : '', o.khoa, this.che)
    if (ln) return { ok: false, ma: ln }
    if (o.duAn !== undefined && o.duAn !== '' && (typeof o.duAn !== 'string' || !MAU_DU_AN.test(o.duAn))) return { ok: false, ma: 'du_an_sai' }
    if (typeof o.duAn === 'string' && o.duAn && giongBiMat(o.duAn, o.khoa, this.che)) return { ok: false, ma: 'du_an_giong_key' }
    if (o.gioiHanNgay !== undefined && o.gioiHanNgay !== null && !(Number.isInteger(o.gioiHanNgay) && (o.gioiHanNgay as number) > 0 && (o.gioiHanNgay as number) <= 1e7))
      return { ok: false, ma: 'gioi_han_sai' }
    if ([...this.khoa.values()].includes(o.khoa)) return { ok: false, ma: 'key_trung' }
    const id = idMoi()
    try {
      await this.secrets.set(BM_KEY(id), o.khoa)
    } catch {
      return { ok: false, ma: 'luu_loi' }
    }
    this.khoa.set(id, o.khoa)
    this.che.them(o.khoa)
    this.locMeta() // key mới có thể trùng mảnh với trường đã lưu của key khác
    const duoi = maskKey(o.khoa) === '****' ? '' : o.khoa.slice(-4)
    const m: KeyMeta = { id, nha: o.nha, nhan: o.nhan as string, duoi, bat: true, them: this.now() }
    // Chỉ JSON thuần (storage từ chối `undefined`).
    if (typeof o.duAn === 'string' && o.duAn) m.duAn = o.duAn
    if (typeof o.gioiHanNgay === 'number') m.gioiHanNgay = o.gioiHanNgay
    this.meta.push(m)
    await this.luu()
    return { ok: true, id }
  }

  /** Xóa: tắt và đánh dấu chờ xóa TRƯỚC; chỉ bỏ metadata sau khi kho bí mật xóa thành công (điểm 6). */
  async xoa(id: string): Promise<{ ok: boolean; ma?: string }> {
    const m = this.meta.find((x) => x.id === id)
    if (!m) return { ok: false, ma: 'khong_co' }
    m.bat = false
    m.choXoa = true
    await this.luu()
    try {
      await this.secrets.delete(BM_KEY(id))
    } catch {
      return { ok: false, ma: 'xoa_loi' }
    }
    this.khoa.delete(id)
    this.meta = this.meta.filter((x) => x.id !== id)
    await this.luu()
    return { ok: true }
  }

  /** Đặt/bỏ giới hạn lượt/ngày anh nhập cho một key (điểm 13). */
  async gioiHan(id: string, n: unknown): Promise<{ ok: boolean; ma?: string }> {
    const m = this.meta.find((x) => x.id === id)
    if (!m) return { ok: false, ma: 'khong_co' }
    if (n === null) delete m.gioiHanNgay
    else if (Number.isInteger(n) && (n as number) > 0 && (n as number) <= 1e7) m.gioiHanNgay = n as number
    else return { ok: false, ma: 'gioi_han_sai' }
    await this.luu()
    return { ok: true }
  }

  async bat(id: string, bat: boolean): Promise<boolean> {
    const m = this.meta.find((x) => x.id === id)
    if (!m) return false
    if (m.choXoa) return false
    m.bat = !!bat
    await this.luu()
    return true
  }

  /** Khóa đầy đủ của một key (chỉ cho `key.thu` trong worker). */
  khoaCua(id: string): { nha: IdNha; khoa: string } | null {
    const m = this.meta.find((x) => x.id === id)
    const k = this.khoa.get(id)
    // Key chờ xóa (xóa khỏi kho bí mật lỗi) không được dùng cho bất cứ lệnh nào (Codex xác nhận hẹp, VỪA 6).
    return m && k && !m.choXoa && this.baoVe.ok ? { nha: m.nha, khoa: k } : null
  }

  /** Hàng đợi tuần tự cho Đổi/Thu hồi token, và số thế hệ: mỗi lần thu hồi tăng một (điểm 3). */
  private hangDoi: Promise<unknown> = Promise.resolve()
  private theHe = 0
  private xepHang<T>(fn: () => Promise<T>): Promise<T> {
    const p = this.hangDoi.then(fn, fn)
    this.hangDoi = p.catch(() => {})
    return p
  }

  /** Đổi token: ghi Credential Manager trước, rồi secrets, rồi mới đổi trong bộ nhớ (token cũ hết hiệu lực ngay).
   *  Chạy tuần tự với Thu hồi; nếu có lệnh Thu hồi đến SAU lệnh này thì kết quả của lệnh này bị bỏ. */
  doiToken(): Promise<{ ok: boolean; ma?: string }> {
    const theHe = this.theHe
    return this.xepHang(async () => {
      if (!(await this.kiemBaoVe()).ok) return { ok: false, ma: 'kho_khoa' }
      if (theHe !== this.theHe) return { ok: false, ma: 'da_thu_hoi' }
      const t = tokenMoi()
      if (!(await this.ghiCred('ghi', t))) return { ok: false, ma: 'cred_loi' }
      try {
        await this.secrets.set(BM_TOKEN, t)
      } catch {
        await this.ghiCred('xoa').catch(() => false)
        if (theHe === this.theHe) this.tk = null
        return { ok: false, ma: 'luu_loi' }
      }
      this.che.them(t)
      // Thu hồi đã đến trong lúc chờ: không bật lại token (lệnh thu hồi đang xếp sau sẽ xóa cả hai nơi).
      if (theHe !== this.theHe) return { ok: false, ma: 'da_thu_hoi' }
      this.tk = t
      return { ok: true }
    })
  }

  /** Thu hồi: khóa xác thực NGAY khi lệnh đến, rồi (tuần tự) xóa cả hai nơi; cổng từ chối mọi yêu cầu tới khi có token mới. */
  thuHoi(): Promise<{ ok: boolean; ma?: string }> {
    this.theHe++
    this.tk = null
    return this.xepHang(async () => {
      this.tk = null
      let ok = true
      try {
        await this.secrets.delete(BM_TOKEN)
      } catch {
        ok = false
      }
      if (!(await this.ghiCred('xoa').catch(() => false))) ok = false
      return ok ? { ok } : { ok, ma: 'thu_hoi_chua_het' }
    })
  }

  get coToken(): boolean {
    return this.tk !== null
  }
}
