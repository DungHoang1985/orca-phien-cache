// Kho key (THIET-KE.md §5). Tệp DUY NHẤT trong plugin được gọi `secrets.*` (phép kiểm tĩnh giữ luật này).
// Bước 0: gọi `secrets.protection` qua host; thiếu phương thức, lỗi, hay status khác `os-keyring` thì khóa
// cả GHI KEY lẫn KHỞI ĐỘNG CỔNG, không lùi về chữ trần.
// Không handler nào trả key đầy đủ: `ds()` trả bản che; phần không bí mật để trong storage.
import { BoChe, coManhTrong, manhCua, maskKey } from './che'
import type { KeyCong } from './cong'
import { canTaiKhoan, DS_NHA, laGocHopLe, laNha, MAU_ID_KHAC, MAU_TAI_KHOAN, originCua, TOI_DA_ID_XAC_NHAN, xetGui, type GhimKey, type IdNha } from './nha-cung-cap'
import { donCu, LoiGhi, type KhoGhi, type Viet } from './json-thuan'
import { khopTienTo, nhaCuaTienTo } from './tien-to-key'

export type HostKho = { has(method: string): boolean; call(method: string, params?: unknown): Promise<unknown> }
export type BiMat = { get(k: string): Promise<string | null>; set(k: string, v: string): Promise<void>; delete(k: string): Promise<void> }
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
  /** Mã tài khoản (Cloudflare: 32 hex) thay vào `{taiKhoan}` của baseUrl. Không bí mật. */
  taiKhoan?: string
  /** Key đã được nhà cung cấp xác thực ít nhất một lần («Thử key» đạt hay một lượt gọi thành công). Chưa có: bảng nói «chưa
   *  kiểm», không tính vào key dùng được (kiểm mù Codex PR #17, VỪA). */
  kiemDat?: boolean
}

export type BaoVe = { ok: true } | { ok: false; lyDo: 'thieu_api' | 'loi_goi' | 'khong_bao_ve' }

const KHOA_DS = 'keyApi.keys'
const BM_KEY = (id: string) => `key.${id}`
const BM_TOKEN = 'cong.token'
/** Ghim của key: {nhà, URL (nhà tự nhập)} — nguồn sự thật «key này được gửi tới đâu» (kiểm mù PR #8, NẶNG). */
const BM_GHIM = (id: string) => `ghim.${id}`
/** URL anh đã xác nhận cho một nhà tự nhập. */
const BM_XN = (idNha: string) => `xacnhan.${idNha}`
const laNhaTuNhap = (nha: string) => nha.startsWith('khac-')
/** Kết quả đọc ghim (xác nhận hẹp PR #8, B1: ghim HỎNG từng bị gộp với ghim VẮNG rồi tự ghim theo metadata storage):
 *  - `vang`: kho bí mật không có ghim (key lưu từ bản PR #7) — chỉ chuyển đổi khi có căn cứ trong kho bí mật (tiền tố key);
 *  - `hong`: có giá trị nhưng sai dạng (thiếu/sai `nha`, nhà `khac-*` thiếu `url`, nhà có sẵn mà có `url`, trường lạ) —
 *    KHÔNG bao giờ tự chuyển đổi hay ghi đè, key bị khóa gửi tới khi anh lưu lại;
 *  - `co`: ghim đúng dạng (vẫn phải qua `phieuGui`: khớp nhà của key, nơi nhận `goc` đã xác nhận, URL đã xác nhận).
 *    `goc` (origin đã xác nhận cho key) có thì phải đúng dạng origin https; nhà tự nhập thì `goc === origin(url)`. Thiếu
 *    `goc`: ghim từ bản cũ, đọc được nhưng key bị khóa gửi tới khi anh xác nhận (docs/PHUONG-AN-NOI-NHAN-KEY.md §4).
 *  Xét theo CÚ PHÁP (`DS_NHA` ∨ `MAU_ID_KHAC`), không theo danh sách nhà tự nhập đã nạp (nạp lỗi không biến ghim tốt thành hỏng). */
export type KqDocGhim = { loai: 'vang' } | { loai: 'hong' } | { loai: 'co'; g: GhimKey }
export function docGhim(v: unknown): KqDocGhim {
  if (v === null || v === undefined) return { loai: 'vang' }
  const hong = { loai: 'hong' } as const
  if (typeof v !== 'string') return hong
  let o: unknown
  try {
    o = JSON.parse(v)
  } catch {
    return hong
  }
  if (!o || typeof o !== 'object' || Array.isArray(o)) return hong
  const r = o as Record<string, unknown>
  if (Object.keys(r).some((k) => k !== 'nha' && k !== 'url' && k !== 'goc') || typeof r.nha !== 'string') return hong
  const tuNhap = MAU_ID_KHAC.test(r.nha)
  if (!tuNhap && !(DS_NHA as string[]).includes(r.nha)) return hong
  if (tuNhap ? typeof r.url !== 'string' || !r.url : r.url !== undefined) return hong
  if (r.goc !== undefined && (!laGocHopLe(r.goc) || (tuNhap && originCua(r.url as string) !== r.goc))) return hong
  const g: GhimKey = tuNhap ? { nha: r.nha, url: r.url as string } : { nha: r.nha }
  if (r.goc !== undefined) g.goc = r.goc as string
  return { loai: 'co', g }
}

export const MAU_NHAN = /^[\p{L}\p{N} _.-]{1,32}$/u
export const MAU_KHOA = /^[\x21-\x7E]{12,512}$/
export const MAU_DU_AN = /^[A-Za-z0-9_.-]{1,32}$/

/** Tiền tố công khai của key một số nhà: nay ở `tien-to-key.ts` (bảng cũng dùng để hỏi lại trước khi gửi). */
export { TIEN_TO_NHA, nhaCuaTienTo, khopTienTo } from './tien-to-key'
/** Tiền tố key của dịch vụ plugin KHÔNG hỗ trợ (OpenAI, Anthropic, GitHub, Hugging Face, xAI): nhận dưới nhà nào cũng là
 *  gửi nhầm key sang máy chủ khác (kiểm mù PR #7, VỪA 3). */
export const TIEN_TO_LA: readonly string[] = ['sk-proj-', 'sk-svcacct-', 'sk-admin-', 'sk-ant-', 'ghp_', 'gho_', 'github_pat_', 'hf_', 'xai-']
/** Nhà mà key có thể bắt đầu bằng `sk-` trơn: Alibaba Model Studio (DashScope, key dạng `sk-…`). Nhà tự nhập
 *  («Nhà khác…») không rõ dạng key nên cũng nhận. */
export const NHA_DUNG_SK: ReadonlySet<string> = new Set<string>(['alibaba'])
const nhanSkTron = (nha: string) => NHA_DUNG_SK.has(nha) || nha.startsWith('khac-')
/** Key dán kèm thứ không phải key: dạng biến môi trường `TÊN_BIẾN=…` (hay `export TÊN=…`), hoặc có dấu nháy.
 *  Trả mã lỗi để bảng nói rõ phải bỏ phần nào; không tự cắt (không âm thầm đổi chữ người dùng dán). */
export function kiemDangDan(khoa: string): string | null {
  // Tên biến phải có `_` (GROQ_API_KEY, api_key) hoặc đứng sau export/set: key thật dạng base64 có `=` đệm ở cuối không bị bắt nhầm.
  if (/^(export|set)\s+[A-Za-z_][A-Za-z0-9_]*\s*=/i.test(khoa) || /^[A-Za-z][A-Za-z0-9]*_[A-Za-z0-9_]*\s*=/.test(khoa)) return 'key_dang_bien'
  // PowerShell `$env:TÊN=…`, `apikey=…` / `api-key: …` / `token=…` (Duet vòng 1, Sonnet xác nhận hẹp PR #7).
  if (/^\$(env:)?[A-Za-z_][A-Za-z0-9_]*\s*=/i.test(khoa) || /^(api[-_]?key|key|token|secret)\s*[:=]/i.test(khoa)) return 'key_dang_bien'
  // `Bearer <key>` hay `Bearer<key>` (chép cả tiêu đề HTTP).
  if (/^bearer\b|^bearer(?=[A-Za-z0-9])/i.test(khoa)) return 'key_dang_bearer'
  if (/["'`]/.test(khoa)) return 'key_co_nhay'
  if (TIEN_TO_LA.some((t) => khoa.startsWith(t))) return 'key_nha_khong_ho_tro'
  return null
}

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
  if (khoaMoi && coManhTrong(s, manhCua(khoaMoi))) return true
  return che.coManh(s)
}

const MAU_ID = /^[0-9a-f]{12}$/
/** Mục danh mục đọc được. KHÔNG lọc theo nhà còn có hay không (nhà tự nhập có thể bị xóa/mất cấu hình): lọc thì
 *  key vẫn nằm trong kho bí mật mà plugin thôi nạp nó vào bộ che. Key của nhà không còn thì cổng bỏ qua (baseCua). */
const laMeta = (m: KeyMeta) => !!m && typeof m.id === 'string' && typeof m.nha === 'string'

/** Lời gọi kho bí mật / host chạy TRONG khóa ghi: quá hạn thì bỏ, để một lời gọi treo không khóa cả worker
 *  (phản biện lần 2 sau lần 5, VỪA 2). */
export const HAN_BI_MAT = { ms: 15_000 }
function hanGio<T>(p: Promise<T>, ms = HAN_BI_MAT.ms): Promise<T> {
  let h: ReturnType<typeof setTimeout> | undefined
  return Promise.race([p, new Promise<T>((_, loi) => (h = setTimeout(() => loi(new Error('qua_gio')), ms)))]).finally(() => clearTimeout(h))
}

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
  /** Key trong danh mục mà kho bí mật trả null (mất): chặn chữ mới tới khi anh xóa key này. */
  private mat = new Set<string>()
  private tokenLoi = false
  /** Key trong danh mục mà kho bí mật ném lỗi khi đọc. */
  private loiDoc = new Set<string>()
  /** Ghim của từng key, đọc từ kho bí mật: CHỈ ghim đúng dạng (`co`) hay vừa chuyển đổi và GHI ĐƯỢC. Không có: không gửi. */
  private ghim = new Map<string, GhimKey>()
  /** Key có ghim HỎNG (bảng báo «lưu lại key», khác với «chưa có ghim»). */
  private ghimHong = new Set<string>()
  baoVe: BaoVe = { ok: false, lyDo: 'thieu_api' }

  private host: HostKho
  private secrets: BiMat
  /** `luuTru`: kho ghi DUY NHẤT của worker (json-thuan.ts KhoGhi), dùng chung khóa ghi với mọi khóa khác. */
  constructor(
    orca: { host: HostKho; secrets: BiMat },
    private luuTru: KhoGhi,
    private che: BoChe,
    private ghiCred: GhiCred,
    private now: () => number = Date.now
  ) {
    this.host = orca.host
    this.secrets = orca.secrets
  }

  /** Cổng kiểm `protection` (§5.2 mục 1). Đọc trường `status` từ host, không dùng tiện ích SecretsApi. */
  async kiemBaoVe(): Promise<BaoVe> {
    if (!this.host.has('secrets.protection')) return (this.baoVe = { ok: false, lyDo: 'thieu_api' })
    let r: unknown
    try {
      r = await hanGio(this.host.call('secrets.protection'))
    } catch {
      return (this.baoVe = { ok: false, lyDo: 'loi_goi' })
    }
    if (!r || typeof r !== 'object' || (r as { status?: unknown }).status !== 'os-keyring') return (this.baoVe = { ok: false, lyDo: 'khong_bao_ve' })
    return (this.baoVe = { ok: true })
  }

  /** Danh sách bí mật trong bộ che đã ĐỦ chưa: mọi key trong danh mục (không chờ xóa) đọc ra giá trị, và đọc
   *  token không lỗi. Chưa đủ thì KhoGhi không nhận chữ mới (NGUYEN-NHAN-GOC.md §3 mục 5); không lọc gì. */
  napDu = false

  /** Nạp danh sách và key vào bộ nhớ worker, dưới khóa ghi. Gọi lại được (worker thử lại khi chưa đủ). */
  nap(): Promise<void> {
    return this.luuTru.doc((w) => this.napTrong(w))
  }

  private async napTrong(w: Viet): Promise<void> {
    this.napDu = false
    if (!(await this.kiemBaoVe()).ok) {
      // Không đọc được kho bí mật: đủ chỉ khi danh mục rỗng (chưa từng có key nào).
      const v = await w.get(KHOA_DS).catch(() => undefined)
      this.napDu = (Array.isArray(v) && v.length === 0) || v === null
      return
    }
    const v = await w.get(KHOA_DS)
    const meta = Array.isArray(v) ? (v as KeyMeta[]).filter(laMeta) : []
    let du = true
    const khoa = new Map<string, string>()
    const mat = new Set<string>()
    const loiDoc = new Set<string>()
    const daXoa = new Set<string>()
    const ghim = new Map<string, GhimKey>()
    const ghimHong = new Set<string>()
    for (const m of meta) {
      try {
        const k = MAU_ID.test(m.id) ? await hanGio(this.secrets.get(BM_KEY(m.id))) : null
        if (typeof k === 'string' && k) {
          khoa.set(m.id, k)
          this.che.them(k)
          if (!m.choXoa) {
            // Ghim: đọc lỗi → như đọc key lỗi (nạp thiếu, lệnh bảng sau nạp lại), không báo nhầm «địa chỉ đã đổi».
            const d = docGhim(await hanGio(this.secrets.get(BM_GHIM(m.id))))
            if (d.loai === 'co') ghim.set(m.id, d.g)
            else if (d.loai === 'hong') ghimHong.add(m.id)
            else {
              // VẮNG (key lưu từ bản PR #7): KHÔNG ghi gì vào kho bí mật (tiền tố không phải xác nhận nơi nhận: BB-4). Có căn cứ
              // trong kho bí mật (tiền tố công khai của chính giá trị key chỉ đúng nhà trong danh mục) thì giữ ghim TRONG BỘ NHỚ
              // `{nha}` (chưa `goc`): key bị khóa gửi, anh xác nhận nơi nhận được (`xacNhanNoiNhan`). Không có căn cứ (mistral,
              // zai… hay nhà tự nhập): không ghim, anh lưu lại key.
              const nhaTT = nhaCuaTienTo(k)
              if (nhaTT && nhaTT === m.nha && !laNhaTuNhap(nhaTT)) ghim.set(m.id, { nha: nhaTT })
            }
          }
        } else if (m.choXoa) daXoa.add(m.id) // xóa khỏi kho bí mật đã xong ở lần trước: bỏ nốt metadata
        else {
          mat.add(m.id)
          du = false
        }
      } catch {
        loiDoc.add(m.id)
        // Đọc lỗi một key: đọc tiếp các key khác, nhưng danh sách chưa đủ — TRỪ key anh đã bấm xóa (chờ xóa): key đó
        // không bao giờ được dùng hay hiện lại, nên không treo việc nhận chữ mới vì nó (Duet nợ 2, 18/12/2026). Cùng
        // đánh đổi như khi xóa được một key đọc lỗi: plugin không biết giá trị của nó nên không so mảnh với nó.
        if (!m.choXoa) du = false
      }
      // Key chờ xóa: thử xóa lại ở kho bí mật mỗi lần nạp; được thì bỏ nốt metadata.
      if (m.choXoa && !daXoa.has(m.id) && MAU_ID.test(m.id)) {
        try {
          await hanGio(this.secrets.delete(BM_KEY(m.id)))
          daXoa.add(m.id)
          khoa.delete(m.id)
          loiDoc.delete(m.id)
          await hanGio(this.secrets.delete(BM_GHIM(m.id))).catch(() => {})
        } catch {}
      }
    }
    // Token CHƯA CÓ (mới cài, vừa thu hồi) là bình thường: null không làm nạp thiếu; chỉ đọc lỗi mới thiếu.
    this.tokenLoi = false
    try {
      this.tk = await hanGio(this.secrets.get(BM_TOKEN))
      this.che.them(this.tk)
    } catch {
      this.tokenLoi = true
      du = false
    }
    this.khoa = khoa
    this.ghim = ghim
    this.ghimHong = ghimHong
    this.mat = new Set([...mat, ...loiDoc])
    this.loiDoc = loiDoc
    this.meta = meta
    this.napDu = du
    if (daXoa.size) await this.luuTrong(w, meta.filter((m) => !daXoa.has(m.id))).catch(() => {})
    if (du) await this.donTrong(w)
  }

  /** Dữ liệu ghi bởi bản trước KhoGhi: dọn khi đã biết đủ bí mật (với dữ liệu mới, không đổi gì). */
  private async donTrong(w: Viet): Promise<void> {
    try {
      if (await donCu(w, (s) => this.che.coManh(s), await w.keys(), this.now())) {
        const v2 = await w.get(KHOA_DS)
        if (Array.isArray(v2)) this.meta = (v2 as KeyMeta[]).filter(laMeta)
      }
    } catch {
      // Dọn lỗi: coi như chưa đủ (không nhận chữ mới), lệnh bảng sau nạp và dọn lại.
      this.napDu = false
    }
  }

  /** Ghi danh mục RỒI mới đổi bộ nhớ (ghi bị từ chối thì bộ nhớ giữ bản cũ, khớp storage). */
  private async luuTrong(w: Viet, meta: KeyMeta[]): Promise<void> {
    await w.set(KHOA_DS, meta)
    this.meta = meta
  }

  get token(): string | null {
    return this.baoVe.ok ? this.tk : null
  }

  /** Key cho cổng (khóa đầy đủ, chỉ dùng trong worker). */
  keyCong(): KeyCong[] {
    if (!this.baoVe.ok) return []
    return this.meta
      .filter((m) => this.khoa.has(m.id) && !m.choXoa)
      .map((m) => ({ id: m.id, nha: m.nha, khoa: this.khoa.get(m.id)!, bat: m.bat, duAn: m.duAn, gioiHanNgay: m.gioiHanNgay, taiKhoan: m.taiKhoan, ghim: this.ghim.get(m.id) ?? null }))
  }

  /** Danh sách đã che cho bảng. `matKhoa`: kho bí mật không đọc được key này (mất hoặc đọc lỗi). */
  ds(): (Omit<KeyMeta, 'duoi'> & { che: string; matKhoa: boolean })[] {
    return this.meta.map(({ duoi, ...m }) => ({ ...m, che: duoi ? '…' + duoi : '****', matKhoa: this.mat.has(m.id) }))
  }

  /** Sửa danh mục: tính bản MỚI từ bản hiện hành NGAY TRONG khóa ghi (không mất lần thêm key chạy xen), ghi, rồi
   *  mới đổi bộ nhớ. `f` trả null: không đổi gì. */
  private sua<T>(f: (meta: KeyMeta[]) => { meta: KeyMeta[]; kq: T } | { kq: T }): Promise<T> {
    return this.luuTru.doc(async (w) => {
      const r = f(this.meta)
      if ('meta' in r) await this.luuTrong(w, r.meta)
      return r.kq
    })
  }

  /** Thêm key, trọn gói dưới khóa ghi (NGUYEN-NHAN-GOC.md §3 mục 3): kiểm mọi dữ liệu đã lưu không chứa mảnh của
   *  key mới, rồi mới ghi kho bí mật; ghi danh mục lỗi thì hoàn tác (xóa khỏi kho bí mật, bỏ khỏi bộ che). */
  /** `urlNha`: (nhà tự nhập) URL đã xác nhận, worker tính TRONG cùng khóa ghi (gọi lúc đã giữ khóa); thiếu → không nhận key. */
  /** `gocNha`: nơi nhận (origin) của nhà theo cấu hình HIỆN HÀNH, worker tính trong cùng khóa ghi. `o.noiNhan`: origin bảng
   *  đã hiện cho bản nháp (anh xác nhận); `o.urlNhan`: (nhà tự nhập) URL bảng đã hiện. KHÔNG có nhánh miễn (BB-4): thiếu
   *  hay khác cấu hình → không nhận key (docs/PHUONG-AN-NOI-NHAN-KEY.md). */
  them(
    o: { nha: unknown; nhan: unknown; khoa: unknown; duAn?: unknown; gioiHanNgay?: unknown; taiKhoan?: unknown; noiNhan?: unknown; urlNhan?: unknown; xacNhanKey?: unknown },
    urlNha: (nha: string) => string | null = () => null,
    gocNha: (nha: string) => string | null = () => null
  ): Promise<{ ok: true; id: string } | { ok: false; ma: string }> {
    return this.luuTru.doc((w) => this.themThat(o, w, urlNha, gocNha))
  }

  private async themThat(
    o: { nha: unknown; nhan: unknown; khoa: unknown; duAn?: unknown; gioiHanNgay?: unknown; taiKhoan?: unknown; noiNhan?: unknown; urlNhan?: unknown; xacNhanKey?: unknown },
    w: Viet,
    urlNha: (nha: string) => string | null,
    gocNha: (nha: string) => string | null
  ): Promise<{ ok: true; id: string } | { ok: false; ma: string }> {
    if (!(await this.kiemBaoVe()).ok) return { ok: false, ma: 'kho_khoa' }
    if (!this.napDu) return { ok: false, ma: 'nap_thieu' }
    if (!laNha(o.nha)) return { ok: false, ma: 'nha_sai' }
    // Nhà tự nhập: chỉ nhận key khi URL của nhà đã được anh xác nhận (theo kho bí mật); ghim đúng URL đó vào key.
    const urlGhim = laNhaTuNhap(o.nha) ? urlNha(o.nha) : undefined
    if (urlGhim === null) return { ok: false, ma: 'nha_chua_xac_nhan' }
    // Dạng biến / có nháy xét TRƯỚC mẫu định dạng: `GROQ_API_KEY= gsk_…` có khoảng trắng vẫn nhận đúng mã.
    const dangDan = typeof o.khoa === 'string' ? kiemDangDan(o.khoa) : null
    if (dangDan) return { ok: false, ma: dangDan }
    if (typeof o.khoa !== 'string' || !MAU_KHOA.test(o.khoa)) return { ok: false, ma: 'key_sai_dinh_dang' }
    const nhaTienTo = nhaCuaTienTo(o.khoa)
    if (nhaTienTo && nhaTienTo !== o.nha) return { ok: false, ma: 'key_khac_nha' }
    // `sk-…` trơn (OpenAI, DeepSeek… không phải `sk-or-`): không nhà nào trong danh sách dùng tiền tố này (Duet vòng 1).
    if (o.khoa.startsWith('sk-') && !nhaTienTo && !nhanSkTron(String(o.nha))) return { ok: false, ma: 'key_sk_tron' }
    // Nhãn để trống: tự đặt «<nhà> <số>» (người không chuyên không phải đoán ô nào bắt buộc; anh Dũng 18/12/2026).
    // Số = số lớn nhất đang có + 1 (đếm số dòng thì xóa key giữa chừng sẽ đặt trùng nhãn: kiểm mù NHẸ 3, Duet vòng 1).
    // Gốc nhãn ngắn: nhà tự nhập dùng «khac» (mã nhà sinh từ tên máy có thể dài hay giống key: kiểm mù PR #8, NHẸ — bị
    // chính bộ lọc nhãn từ chối, hoặc cắt 32 ký tự làm mất số thứ tự).
    const gocNhan = laNhaTuNhap(o.nha) ? 'khac' : o.nha
    const soCo = this.meta.map((m) => (m.nhan.startsWith(`${gocNhan} `) ? Number(m.nhan.slice(gocNhan.length + 1)) : 0)).filter((x) => Number.isInteger(x) && x > 0)
    const nhan = typeof o.nhan === 'string' && o.nhan.trim() ? o.nhan : `${gocNhan} ${Math.max(0, ...soCo) + 1}`
    const ln = kiemNhan(nhan, o.khoa, this.che)
    if (ln) return { ok: false, ma: ln }
    if (o.duAn !== undefined && o.duAn !== '' && (typeof o.duAn !== 'string' || !MAU_DU_AN.test(o.duAn))) return { ok: false, ma: 'du_an_sai' }
    if (typeof o.duAn === 'string' && o.duAn && giongBiMat(o.duAn, o.khoa, this.che)) return { ok: false, ma: 'du_an_giong_key' }
    if (o.gioiHanNgay !== undefined && o.gioiHanNgay !== null && !(Number.isInteger(o.gioiHanNgay) && (o.gioiHanNgay as number) > 0 && (o.gioiHanNgay as number) <= 1e7))
      return { ok: false, ma: 'gioi_han_sai' }
    // Mã tài khoản: chỉ nhà cần nó; đúng mẫu; không chứa mảnh của key đang nhập hay bí mật đã lưu (không dùng luật
    // «≥ 16 chữ/số liền» của giongBiMat: mã tài khoản Cloudflare là 32 hex).
    let taiKhoan: string | undefined
    if (canTaiKhoan(o.nha)) {
      const t = typeof o.taiKhoan === 'string' ? o.taiKhoan.trim().toLowerCase() : ''
      if (!MAU_TAI_KHOAN.test(t)) return { ok: false, ma: 'tai_khoan_sai' }
      if (coManhTrong(t, manhCua(o.khoa)) || this.che.coManh(t)) return { ok: false, ma: 'tai_khoan_giong_key' }
      taiKhoan = t
    } else if (o.taiKhoan !== undefined && o.taiKhoan !== '') return { ok: false, ma: 'tai_khoan_sai' }
    if ([...this.khoa.values()].includes(o.khoa)) return { ok: false, ma: 'key_trung' }
    // Nơi nhận (BB-4, không nhánh miễn): bảng gửi origin nó hiện cho bản nháp; phải đúng origin theo cấu hình HIỆN HÀNH,
    // tính trong khóa ghi. Nhà tự nhập: thêm URL đầy đủ, phải đúng URL đã xác nhận (đổi nhà cùng id, đổi đường dẫn → lệch).
    if (o.noiNhan === undefined || o.noiNhan === '') return { ok: false, ma: 'can_xac_nhan_noi_nhan' }
    const goc = gocNha(o.nha)
    if (!goc || !laGocHopLe(goc) || o.noiNhan !== goc) return { ok: false, ma: 'noi_nhan_lech' }
    if (urlGhim !== undefined && o.urlNhan !== urlGhim) return { ok: false, ma: 'noi_nhan_lech' }
    // Key KHÔNG khớp dương tiền tố của nhà (kể cả nhà tự nhập): còn phải có xác nhận RIÊNG cho key này (ô «Tôi chắc…» trên
    // bảng, gửi `xacNhanKey` = origin). Worker tự xét, không tin bảng đã tính đúng (phản biện Opus trước khi báo xong, VỪA).
    if (!khopTienTo(o.khoa, o.nha) && o.xacNhanKey !== goc) return { ok: false, ma: 'can_xac_nhan_noi_nhan' }
    const khoa = o.khoa
    // Dữ liệu đã lưu có chữ chứa mảnh của key mới: không nhận key (không sửa dữ liệu). Đọc lỗi: không nhận.
    const manh = manhCua(khoa)
    try {
      if (await w.coManhTrongKho((s) => coManhTrong(s, manh))) return { ok: false, ma: 'key_trung_du_lieu' }
    } catch (e) {
      return { ok: false, ma: e instanceof LoiGhi ? e.ma : 'quet_loi' }
    }
    const id = idMoi()
    const g: GhimKey = urlGhim === undefined ? { nha: o.nha, goc } : { nha: o.nha, url: urlGhim, goc }
    try {
      // Ghim TRƯỚC key: có key thì chắc có ghim (ghim mồ côi vô hại: id ngẫu nhiên, không có key đi kèm).
      await hanGio(this.secrets.set(BM_GHIM(id), JSON.stringify(g)))
      await hanGio(this.secrets.set(BM_KEY(id), khoa))
    } catch {
      // Quá hạn mà sau đó vẫn ghi được: key mồ côi trong kho bí mật (không trong danh mục, không được dùng).
      await hanGio(this.secrets.delete(BM_KEY(id))).catch(() => {})
      await hanGio(this.secrets.delete(BM_GHIM(id))).catch(() => {})
      return { ok: false, ma: 'luu_loi' }
    }
    // Vào bộ che TRƯỚC lần ghi danh mục: lần ghi được kiểm với cả key mới.
    this.che.them(khoa)
    this.khoa.set(id, khoa)
    this.ghim.set(id, g)
    const duoi = maskKey(khoa) === '****' ? '' : khoa.slice(-4)
    const m: KeyMeta = { id, nha: o.nha, nhan, duoi, bat: true, them: this.now() }
    // Chỉ JSON thuần (storage từ chối `undefined`).
    if (typeof o.duAn === 'string' && o.duAn) m.duAn = o.duAn
    if (typeof o.gioiHanNgay === 'number') m.gioiHanNgay = o.gioiHanNgay
    if (taiKhoan) m.taiKhoan = taiKhoan
    m.kiemDat = false
    try {
      await this.luuTrong(w, [...this.meta, m])
    } catch (e) {
      this.khoa.delete(id)
      this.ghim.delete(id)
      this.che.bo(khoa)
      await hanGio(this.secrets.delete(BM_KEY(id))).catch(() => {})
      await hanGio(this.secrets.delete(BM_GHIM(id))).catch(() => {})
      return { ok: false, ma: e instanceof LoiGhi ? e.ma : 'luu_loi' }
    }
    return { ok: true, id }
  }

  /** Xóa: tắt và đánh dấu chờ xóa TRƯỚC; chỉ bỏ metadata sau khi kho bí mật xóa thành công (điểm 6).
   *  Kể cả key mà kho bí mật đọc lỗi hay không thấy: `secrets.delete` lỗi thì KHÔNG quên key (không bỏ metadata,
   *  không bỏ khỏi bộ che) — nếu quên, key vẫn nằm trong kho bí mật mà bảng hết đường xóa và plugin thôi kiểm mảnh
   *  của nó (Duet NHẸ 2). Xóa được ở kho bí mật thì bỏ metadata, dù đọc key đó từng lỗi: đó là đường gỡ nạp thiếu. */
  async xoa(id: string): Promise<{ ok: boolean; ma?: string }> {
    const co = await this.sua((meta) => {
      if (!meta.some((x) => x.id === id)) return { kq: false }
      return { kq: true, meta: meta.map((x) => (x.id === id ? { ...x, bat: false, choXoa: true } : x)) }
    })
    if (!co) return { ok: false, ma: 'khong_co' }
    // Xóa lỗi: key đã tắt và đánh dấu chờ xóa, không bao giờ được dùng; lần nạp sau thử xóa lại. Nếu chỉ vì key này
    // mà nạp thiếu (đọc lỗi), lệnh bảng kế tiếp nạp lại và hết treo việc nhận chữ mới (Duet nợ 2).
    try {
      await hanGio(this.secrets.delete(BM_KEY(id)))
    } catch {
      return { ok: false, ma: 'xoa_loi' }
    }
    // Key đã xóa rồi mới xóa ghim (ngược lại, lỗi giữa chừng để key còn mà mất ghim). Ghim mồ côi vô hại.
    await hanGio(this.secrets.delete(BM_GHIM(id))).catch(() => {})
    this.ghim.delete(id)
    this.ghimHong.delete(id)
    await this.sua((meta) => ({ kq: null, meta: meta.filter((x) => x.id !== id) }))
    this.khoa.delete(id)
    this.mat.delete(id)
    this.loiDoc.delete(id)
    // Key đọc lỗi/mất đã xóa được: KHÔNG tự đặt «đủ»; lệnh bảng sau nạp lại (có dọn dữ liệu cũ, nạp cấu hình).
    // Không bỏ khỏi bộ che: dữ liệu nhận trong phiên vẫn được kiểm với key đã xóa tới khi khởi động lại (thừa, an toàn).
    return { ok: true }
  }

  /** Đặt/bỏ giới hạn lượt/ngày anh nhập cho một key (điểm 13). */
  async gioiHan(id: string, n: unknown): Promise<{ ok: boolean; ma?: string }> {
    if (n !== null && !(Number.isInteger(n) && (n as number) > 0 && (n as number) <= 1e7)) return { ok: false, ma: 'gioi_han_sai' }
    return this.sua<{ ok: boolean; ma?: string }>((meta) => {
      if (!meta.some((x) => x.id === id)) return { kq: { ok: false, ma: 'khong_co' } }
      return {
        kq: { ok: true },
        meta: meta.map((x) => {
          if (x.id !== id) return x
          const { gioiHanNgay: _, ...y } = x
          return n === null ? y : { ...y, gioiHanNgay: n as number }
        })
      }
    })
  }

  async bat(id: string, bat: boolean): Promise<boolean> {
    return this.sua((meta) => {
      const m = meta.find((x) => x.id === id)
      if (!m || m.choXoa) return { kq: false }
      return { kq: true, meta: meta.map((x) => (x.id === id ? { ...x, bat: !!bat } : x)) }
    })
  }

  /** Ghi nhận key đã được nhà xác thực (một lần, rồi giữ). */
  async danhDauKiem(id: string): Promise<boolean> {
    return this.sua((meta) => {
      const m = meta.find((x) => x.id === id)
      if (!m || m.choXoa || m.kiemDat !== false) return { kq: false }
      return { kq: true, meta: meta.map((x) => (x.id === id ? { ...x, kiemDat: true } : x)) }
    })
  }

  /** Có key nào (kể cả chờ xóa) thuộc nhà này không: còn thì không cho xóa nhà. */
  coKeyCua(nha: string): boolean {
    return this.meta.some((m) => m.nha === nha)
  }

  /** Khóa đầy đủ của một key (chỉ cho `key.thu` trong worker). */
  khoaCua(id: string): { nha: IdNha; khoa: string; taiKhoan?: string; ghim: GhimKey | null } | null {
    const m = this.meta.find((x) => x.id === id)
    const k = this.khoa.get(id)
    // Key chờ xóa (xóa khỏi kho bí mật lỗi) không được dùng cho bất cứ lệnh nào (Codex xác nhận hẹp, VỪA 6).
    return m && k && !m.choXoa && this.baoVe.ok ? { nha: m.nha, khoa: k, taiKhoan: m.taiKhoan, ghim: this.ghim.get(id) ?? null } : null
  }

  /** Ghim của key (bảng hiện vì sao key bị khóa gửi). */
  ghimCua(id: string): GhimKey | null {
    return this.ghim.get(id) ?? null
  }
  /** Ghim của key có trong kho bí mật mà HỎNG (sai dạng): bảng báo riêng. */
  ghimHongCua(id: string): boolean {
    return this.ghimHong.has(id)
  }

  /** Xác nhận nơi nhận cho các key của MỘT nhà mà ghim chưa có `goc` (key từ bản cũ; docs/PHUONG-AN-NOI-NHAN-KEY.md §4).
   *  Trong khóa ghi: `noiNhan` phải bằng origin cấu hình hiện hành (`gocNha`), nhà tự nhập thêm `urlNhan` bằng URL đã xác
   *  nhận (`urlNha`). Từng key: không chờ xóa, đọc được, ghim (kho bí mật, hay ghim trong bộ nhớ của key vắng ghim có tiền
   *  tố khớp dương) không hỏng, đúng nhà, không mang tiền tố nhà khác; ghim có `url` thì `url` phải bằng `urlNhan` — CHỈ
   *  bổ sung `goc`, không bao giờ đổi `url`. Không đạt: bỏ qua key đó (đếm `boQua`). Ghi lỗi: đếm `loiGhi`, ghim cũ giữ nguyên (bấm lại được). */
  xacNhanNoiNhan(
    o: { nha: unknown; noiNhan: unknown; urlNhan?: unknown; ids?: unknown },
    gocNha: (nha: string) => string | null,
    urlNha: (nha: string) => string | null
  ): Promise<{ ok: true; so: number; boQua: number; loiGhi: number } | { ok: false; ma: string }> {
    return this.luuTru.doc(async () => {
      if (!(await this.kiemBaoVe()).ok) return { ok: false, ma: 'kho_khoa' }
      if (!this.napDu) return { ok: false, ma: 'nap_thieu' }
      if (!laNha(o.nha)) return { ok: false, ma: 'nha_sai' }
      const nha = o.nha
      const goc = gocNha(nha)
      if (!goc || !laGocHopLe(goc) || o.noiNhan !== goc) return { ok: false, ma: 'noi_nhan_lech' }
      const url = laNhaTuNhap(nha) ? urlNha(nha) : undefined
      if (url === null) return { ok: false, ma: 'nha_chua_xac_nhan' }
      if (url !== undefined && o.urlNhan !== url) return { ok: false, ma: 'noi_nhan_lech' }
      // CHỈ các key anh đã thấy trên nút (danh sách id bảng gửi); key cùng nhà ngoài danh sách không bao giờ bị ghi (xác nhận
      // hẹp Codex lần 3, NẶNG: vòng ghi từng duyệt cả nhà, ghi cả key đang bị chặn vì thiếu Account ID).
      if (!Array.isArray(o.ids) || !o.ids.length || o.ids.length > TOI_DA_ID_XAC_NHAN || o.ids.some((x) => typeof x !== 'string')) return { ok: false, ma: 'khong_co' }
      const ids = [...new Set(o.ids as string[])]
      let so = 0
      let boQua = 0
      // Ghi kho bí mật lỗi (thường tạm thời): đếm RIÊNG, khác key không xác nhận được (dữ liệu hỏng) — bấm lại là được.
      let loiGhi = 0
      for (const id of ids) {
        const m = this.meta.find((x) => x.id === id)
        if (!m || m.nha !== nha || m.choXoa) {
          boQua++
          continue
        }
        const k = this.khoa.get(m.id)
        const g = this.ghim.get(m.id)
        if (!g || laGocHopLe(g.goc)) {
          if (!g) boQua++
          continue
        }
        const tt = k ? nhaCuaTienTo(k) : null
        if (!k || this.ghimHong.has(m.id) || g.nha !== nha || (tt !== null && tt !== nha) || (url !== undefined && g.url !== url)) {
          boQua++
          continue
        }
        // Xét lại bằng CÙNG luật với bảng (`xetGui`, gồm Account ID): chỉ key mà lý do khóa DUY NHẤT là «chưa xác nhận nơi nhận».
        const xg = xetGui({ nha: m.nha, taiKhoan: m.taiKhoan, ghim: g, khoa: k })
        if (xg.ok || xg.lyDo !== 'chua_xac_nhan_noi_nhan') {
          boQua++
          continue
        }
        const moi: GhimKey = url === undefined ? { nha, goc } : { nha, url, goc }
        try {
          await hanGio(this.secrets.set(BM_GHIM(m.id), JSON.stringify(moi)))
          this.ghim.set(m.id, moi)
          so++
        } catch {
          loiGhi++
        }
      }
      return { ok: true, so, boQua, loiGhi }
    })
  }

  // ---- URL đã xác nhận của nhà tự nhập (kho bí mật). Gọi TRONG khóa ghi của worker (không tự lấy khóa). ----

  /** Đọc URL đã xác nhận cho các nhà; không đọc được (kho khóa, lỗi) → nhà đó coi như chưa xác nhận. */
  async docXacNhan(ids: readonly string[]): Promise<{ xn: Record<string, string>; loi: boolean }> {
    const xn: Record<string, string> = {}
    if (!(await this.kiemBaoVe()).ok) return { xn, loi: ids.length > 0 }
    let loi = false
    for (const id of ids) {
      try {
        const v = await hanGio(this.secrets.get(BM_XN(id)))
        if (typeof v === 'string' && v) xn[id] = v
      } catch {
        loi = true
      }
    }
    return { xn, loi }
  }
  async ghiXacNhan(idNha: string, url: string): Promise<{ ok: boolean; ma?: string }> {
    if (!(await this.kiemBaoVe()).ok) return { ok: false, ma: 'kho_khoa' }
    try {
      await hanGio(this.secrets.set(BM_XN(idNha), url))
      return { ok: true }
    } catch {
      await hanGio(this.secrets.delete(BM_XN(idNha))).catch(() => {})
      return { ok: false, ma: 'luu_loi' }
    }
  }
  async xoaXacNhan(idNha: string): Promise<boolean> {
    try {
      await hanGio(this.secrets.delete(BM_XN(idNha)))
      return true
    } catch {
      return false
    }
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
    return this.xepHang(() =>
      // Nhận bí mật mới dưới khóa ghi (NGUYEN-NHAN-GOC.md §3 mục 3): token không trùng mảnh dữ liệu đã lưu.
      this.luuTru.doc(async (w) => {
        if (!(await this.kiemBaoVe()).ok) return { ok: false, ma: 'kho_khoa' }
        if (theHe !== this.theHe) return { ok: false, ma: 'da_thu_hoi' }
        let t = ''
        try {
          for (let lan = 0; lan < 5 && !t; lan++) {
            const thu = tokenMoi()
            const manh = manhCua(thu)
            if (!(await w.coManhTrongKho((s) => coManhTrong(s, manh)))) t = thu
          }
        } catch {
          return { ok: false, ma: 'quet_loi' }
        }
        if (!t) return { ok: false, ma: 'key_trung_du_lieu' }
        if (!(await this.ghiCred('ghi', t))) return { ok: false, ma: 'cred_loi' }
        try {
          // Có hạn giờ như mọi lời gọi kho bí mật trong khóa ghi: kho treo thì không khóa cả worker (Antigravity, PR #17 lần 7).
          await hanGio(this.secrets.set(BM_TOKEN, t))
        } catch {
          // Quá hạn mà kho bí mật ghi muộn: xóa luôn để không còn token nào lệch với tệp cred (cả hai nơi đều không có token).
          await hanGio(this.secrets.delete(BM_TOKEN)).catch(() => {})
          await this.ghiCred('xoa').catch(() => false)
          if (theHe === this.theHe) this.tk = null
          return { ok: false, ma: 'luu_loi' }
        }
        this.che.them(t)
        // Token đọc lỗi lúc nạp nay đã được thay: nếu chỉ thiếu token thì danh sách bí mật đã đủ.
        if (this.tokenLoi) {
          this.tokenLoi = false
          this.napDu = this.baoVe.ok && this.mat.size === 0
          if (this.napDu) await this.donTrong(w)
        }
        // Thu hồi đã đến trong lúc chờ: không bật lại token (lệnh thu hồi đang xếp sau sẽ xóa cả hai nơi).
        if (theHe !== this.theHe) return { ok: false, ma: 'da_thu_hoi' }
        this.tk = t
        return { ok: true }
      })
    )
  }

  /** Thu hồi: khóa xác thực NGAY khi lệnh đến, rồi (tuần tự) xóa cả hai nơi; cổng từ chối mọi yêu cầu tới khi có token mới. */
  thuHoi(): Promise<{ ok: boolean; ma?: string }> {
    this.theHe++
    this.tk = null
    return this.xepHang(async () => {
      this.tk = null
      let ok = true
      try {
        await hanGio(this.secrets.delete(BM_TOKEN))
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
