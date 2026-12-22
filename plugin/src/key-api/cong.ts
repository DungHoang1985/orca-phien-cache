// Cổng nội bộ kiểu OpenAI (THIET-KE.md §6). Chạy trong worker bằng `node:http`, chỉ nghe 127.0.0.1.
// - Kiểm cửa vào cho MỌI route (§6.2): loopback, không Origin/OPTIONS, đúng một Host khớp tuyệt đối,
//   đúng một `Authorization: Bearer` so bằng timingSafeEqual, thân ≤ 4 MB đếm theo đoạn.
// - Chọn rõ đích `nhà/model` hay `chuoi:<tên>`; chỉ sang nhà khác khi chuỗi có nhóm dự phòng (§6.3).
// - Mọi thứ trả khách do cổng tự dựng (§6.4); gọi ra chỉ qua `goiRa` (§6.5).
// - Trần 8 lần gọi/lượt, hạn giờ chung 45 giây, khách ngắt, đồng thời, ngân sách ngày, nghỉ theo phạm vi,
//   xoay ở 90% hạn mức (§6.6).
// Kiểm loopback chép/chỉnh từ FreeLLMAPI (MIT, © 2026 Tashfeen Ahmed), server/src/lib/loopback.ts@294c23f (isLoopbackAddress).
import * as http from 'node:http'
import { timingSafeEqual } from 'node:crypto'
import * as os from 'node:os'
import type { AddressInfo } from 'node:net'
import { BoChe } from './che'
import { DungLuot, LoiDinhDang } from './dung-lai'
import { docThan, LoiGoiRa, type GoiRa } from './goi-ra'
import { cham90, docHanMuc, parseRetryAfterMs, parseStatedRetryMs, phanTramDung, quyetDinhNghi, retryAfterSeconds, NGHI_LOI_KEY_TRAN_MS, thoiNghiLoiKey, traBang, type CuaSo, type MaLoi, type PhamVi } from './loi'
import { nhaCua, phieuGui, tachDich, xetGui, type GhimKey, type IdNha } from './nha-cung-cap'

/** Key trong bộ nhớ worker (khóa đầy đủ chỉ ở đây, không bao giờ trả ra). */
export type KeyCong = { id: string; nha: IdNha; khoa: string; bat: boolean; duAn?: string; gioiHanNgay?: number; taiKhoan?: string; ghim?: GhimKey | null }
/** `pb`: (chỉ ở `mac-dinh`) số phiên bản chuỗi gợi ý đã áp; ghi CÙNG lần ghi chuỗi (worker-key.ts, nâng một lần). */
export type Chuoi = { dich: string[]; nhomDuPhong: IdNha[] | null; pb?: number }

export interface NguonCong {
  token(): string | null
  keys(): readonly KeyCong[]
  /** `nhà/model` đang bật. */
  models(): ReadonlySet<string>
  chuoi(): Readonly<Record<string, Chuoi>>
  nganSach(): { key: number; nha: number; tong: number }
  /** Chụp phiên/thế hệ của key LÚC BẮT ĐẦU gửi (worker so lại ở điểm áp duy nhất, docs §10). */
  phienGui?(id: string): unknown
  /** Lượt gọi của key vừa HOÀN TẤT hợp lệ (nhà xác thực key): worker ghi `kiemDat` qua điểm áp, theo phiên đã chụp. */
  daXacThuc?(id: string, phien?: unknown): void
  /** Phiên/thế hệ chụp lúc chọn ứng viên còn đúng không (key chưa tắt/xóa từ đó). */
  phienConDung?(id: string, phien?: unknown): boolean
}

export type CauHinhCong = {
  cong: number
  hanGioMs: number
  /** Luồng SSE đã chạy mà nhà im quá bấy lâu (không byte nào, kể cả dòng giữ kết nối) thì cắt. */
  hanImLangMs: number
  toiDaLanGoi: number
  dongThoiTong: number
  dongThoiKey: number
  thanToiDa: number
}

export const CAU_HINH_MAC_DINH: Omit<CauHinhCong, 'cong'> = {
  hanGioMs: 45_000,
  // Model soạn lệnh công cụ dài thì nhà có thể gom xong mới phát (Z.ai: `tool_stream` mặc định tắt). `fetch` của Node tự cắt ở
  // 300 giây im; hạn này chủ yếu chặn nhà tự nhập (`https.request`, không có hạn sẵn).
  hanImLangMs: 600_000,
  toiDaLanGoi: 8,
  dongThoiTong: 4,
  dongThoiKey: 2,
  thanToiDa: 4 * 1024 * 1024
}

const SU_KIEN_TOI_DA = 1024 * 1024
/** Sai số làm tròn của đồng hồ khởi động: có nền tảng chỉ trả giây chẵn. Phần làm tròn của mốc đầu triệt tiêu trong
 *  `g − thấp nhất`, nên lệch giả luôn dưới 1 giây. */
const SAI_SO_KHOI_DONG_MS = 1000
const THAN_LOI_TOI_DA = 64 * 1024
const THAN_DUNG_TOI_DA = 8 * 1024 * 1024

const MA_HTTP: Record<string, number> = {
  model_khong_ro: 400,
  yeu_cau_sai: 400,
  het_ngan_sach: 429,
  cong_ban: 429,
  nha_429: 429,
  nha_402: 402,
  key_hong: 502,
  model_cam: 502,
  model_402: 402,
  vua_duoc: 503,
  nha_5xx: 502,
  het_gio: 504,
  khong_ro_ket_qua: 502,
  chuyen_huong: 502,
  ip_noi_bo: 502,
  chua_xac_nhan_noi_nhan: 403,
  noi_nhan_doi: 403,
  noi_nhan_lech: 403,
  nha_tra_sai_dinh_dang: 502,
  khach_ngat: 499,
  loi_noi_bo: 500,
  chua_xac_thuc: 401,
  nguon_cam: 403,
  header_sai: 400,
  qua_lon: 413,
  khong_co: 404
}

/** Trạng thái theo ngày và nghỉ, chỉ gồm số và mã (không prompt, không thân lỗi). */
export type TrangThaiKey = {
  luot: number
  so429: number
  maLoi: string | null
  nghiDen: number
  /** Hạn mức đo được qua header lần gọi trước. */
  hanMuc: CuaSo[]
  /** Đã có lượt gọi THÀNH CÔNG (nhà xác thực key). `luot` đếm lượt gửi, tăng trước khi gọi, nên không dùng được cho việc này. */
  daDuoc?: boolean
}
export type TrangThaiLuu = {
  ngay: string
  tong: number
  theoNha: Record<string, number>
  keys: Record<string, TrangThaiKey>
  /** Khóa nghỉ → mã lỗi → giờ hết nghỉ. Mỗi lý do một hạn riêng: gỡ lý do này không làm mất hạn của lý do kia. */
  nghi: Record<string, Record<string, number>>
  /** Chuỗi lỗi 401/402/403: khóa nghỉ (`k:<id>` hay `p:<id>|<model>`) → lý do → số lần LIÊN TIẾP và giờ hết nghỉ.
   *  Lưu cả khi đã hết nghỉ (còn nhớ bậc). Chỉ id, mã, số và giờ. */
  lanLoi?: Record<string, Partial<Record<LyDoKey, ChuoiLuu>>>
  /** Hạn mức đo được của nhóm key chung dự án (khóa `n:<nhà>:<dự án>`), điểm 10. */
  hanMucNhom?: Record<string, CuaSo[]>
}

export const ngayCua = (t: number) => {
  const d = new Date(t)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** `so`: số thứ tự lần gửi (`moc()`), lấy NGAY trước khi gửi ứng viên này. */
type UngVien = { key: KeyCong; model: string; dich: string; phien?: unknown; so?: number }

/**
 * MÔ HÌNH TRẠNG THÁI của một key (và cặp key/model). Mỗi lý do xác thực (401/403 `key_hong`, 402 `nha_402`) có MỘT
 * chuỗi riêng `{ lan, den }`: `lan` là số lần lỗi liên tiếp (bậc), `den` là hết nghỉ. Hạn mức (429, 5xx) chỉ có hạn
 * (`st.nghi`). `maLoi` là lỗi gần nhất để hiển thị, KHÔNG dùng để suy ra lý do.
 *
 * | sự kiện                  | chuỗi lý do đó                  | chuỗi khác | hạn 429/5xx      | maLoi            |
 * | 401/403 key, hết tiền ngoài HTTP 402         | đợt mới: lan+1, den = giờ + bậc | giữ        | giữ              | = lý do          |
 * | HTTP 402 gọi model       | như trên, ở cặp key/model       | giữ        | giữ              | model_402        |
 * | 403 cấm model            | như trên, ở cặp key/model       | giữ        | giữ              | model_cam        |
 * | 429                      | giữ                             | giữ        | đặt (theo §6.6)  | nha_429          |
 * | 5xx                      | giữ                             | giữ        | đặt 30 s cho cặp | nha_5xx          |
 * | 400, 404…                | giữ                             | giữ        | giữ              | yeu_cau_sai      |
 * | gọi được                 | chuỗi của key và của cặp vừa gọi: lan = 0, den giữ | giữ | giữ   | xóa              |
 * | «Thử key» đạt            | XÓA chuỗi `key_hong` của key    | giữ        | giữ              | key_hong → nha_402 nếu còn chuỗi 402, không thì xóa |
 * | «chưa kiểm được»         | giữ                             | giữ        | giữ              | giữ              |
 * | hạn hết; xuat → nap      | giữ (chuỗi còn `lan` hay còn hạn) | giữ      | giữ              | giữ              |
 *
 * «gọi được: den giữ»: lượt song song đã bị từ chối thì key vẫn nghỉ hết đợt đó (thận trọng), dù lượt khác vừa gọi được;
 * bảng báo `vua_duoc` (đang nghỉ, không cần làm gì), cổng trả khách 503 `vua_duoc` — cùng một phân loại (`phanLoaiTuChoi`).
 * Mọi ứng viên đều nghỉ: mã, nhà và giờ thử lại lấy từ MỘT ứng viên (xem `chayLuot`).
 */
const LY_DO_KEY = ['key_hong', 'nha_402'] as const
type LyDoKey = (typeof LY_DO_KEY)[number]
const laLyDoKey = (ma: string): ma is LyDoKey => (LY_DO_KEY as readonly string[]).includes(ma)
/** `dai` (chỉ trong bộ nhớ, không lưu): độ dài đợt nghỉ lúc đặt; phần còn lại không bao giờ vượt nó (`kepHan`). */
/** Mốc gốc của đợt nghỉ đang chạy (quy tắc thời gian, PR #9): độ dài đợt, đồng hồ khởi động và giờ hệ thống đọc CÙNG
 *  lúc (lúc đặt đợt hay lúc nạp). */
type MocGoc = { dai: number; kd: number | null; g: number }
type ChuoiLoi = { lan: number; den: number; dai?: number; goc?: MocGoc }
type ChuoiKhoa = Partial<Record<LyDoKey, ChuoiLoi>>
/** Bản lưu một chuỗi: `den` (giờ hệ thống) để hiển thị; `dai`, `kd`, `g` là mốc gốc khi đợt còn chạy; `con`: phần còn
 *  lại lúc lưu (nạp xong không dài hơn, trừ sai số làm tròn ≤ ε khi chắc cùng phiên máy); `kl`, `gl`: đồng hồ khởi
 *  động và giờ hệ thống lúc lưu (nhận ra khởi động lại máy cả khi máy chạy lại lâu hơn mốc gốc). */
type ChuoiLuu = { lan: number; den: number; dai?: number; kd?: number | null; g?: number; con?: number; kl?: number | null; gl?: number }
/** Dung sai so đồng hồ khởi động giữa hai lần đọc (macOS bước 1 s). */
const DUNG_SAI_KD_MS = 2000

class LoiLuot extends Error {
  constructor(
    readonly ma: string,
    readonly nha: IdNha | null = null,
    readonly thuLaiSau: number | null = null,
    readonly datLaiLuc: number | null = null
  ) {
    super(ma)
  }
}

/** Gắn đúng một AbortController cho cả lượt: khách ngắt (đúng cách, §6.6 mục 3) hoặc hết giờ. */
export function khachDaNgat(req: http.IncomingMessage, res: http.ServerResponse, ctl: AbortController, danhDau: (ly: string) => void): void {
  const ngat = () => {
    if (ctl.signal.aborted) return
    danhDau('khach_ngat')
    ctl.abort('khach_ngat')
  }
  req.on('close', () => {
    if (!req.complete) ngat()
  })
  res.on('close', () => {
    if (!res.writableFinished) ngat()
  })
  res.on('error', ngat)
}

export class Cong {
  private server: http.Server | null = null
  private dangChay = new Set<AbortController>()
  private dongThoi = 0
  private dongThoiTheoKey = new Map<string, number>()
  private hen = new Set<ReturnType<typeof setTimeout>>()
  st: TrangThaiLuu
  /** Chuỗi lỗi xác thực theo khóa nghỉ. Giữ ngoài `st` vì `den` theo đồng hồ ĐƠN ĐIỆU: giờ hệ thống lùi không được
   *  kéo dài nghỉ. `xuat`/`nap` đổi sang giờ hệ thống để lưu. */
  private dot = new Map<string, ChuoiKhoa>()
  /** SỐ THỨ TỰ LẦN GỬI (kiểm mù Duet lượt cuối + Antigravity, PR #17 lần 7): mọi lần gửi key — lượt cổng và «Thử key» —
   *  lấy một số tăng dần NGAY trước khi gửi. `tuChoiSo[id]`: số của lần gửi mới nhất mà lời từ chối của nhà (401/402/403 cả
   *  key) đã được áp. «Thử key» ĐẠT của lần gửi BẮT ĐẦU TRƯỚC lần bị từ chối đó không được xóa chuỗi lỗi
   *  (`moiHon`): một lượt thử cũ về chậm không làm key dùng lại trước hạn. Chỉ trong bộ nhớ của MỘT cổng: kết quả gửi từ cổng
   *  cũ (trước khi khởi động lại cổng) không được áp (worker so `phien.cong`). */
  private soGui = 0
  private tuChoiSo = new Map<string, number>()
  /** Số lần gửi của kết quả «Thử key» mới nhất đã áp theo key: kết quả của lượt thử BẮT ĐẦU TRƯỚC nó về muộn thì bỏ (lời từ chối
   *  cũ không đè lần thử đạt mới hơn; kiểm mù Antigravity tại 86ad746, VỪA 1). */
  private thuSo = new Map<string, { so: number; dat: boolean }>()
  /** Sự kiện cho phép thử và trạng thái bảng. */
  readonly nhatKy: { ma: string; luc: number }[] = []
  loiNghe: string | null = null

  constructor(
    private cfg: CauHinhCong,
    private nguon: NguonCong,
    private goiRa: GoiRa,
    private che: BoChe,
    private now: () => number = Date.now,
    private log: (s: string) => void = () => {},
    private doiTrangThai: () => void = () => {},
    private mono: () => number = () => performance.now(),
    private khoiDong: () => number = () => os.uptime() * 1000
  ) {
    this.st = { ngay: ngayCua(now()), tong: 0, theoNha: {}, keys: {}, nghi: {} }
    this.mocDon = mono()
    let kd = NaN
    try {
      kd = khoiDong()
    } catch {
      // không có đồng hồ khởi động: chỉ dùng đồng hồ đơn điệu
    }
    this.mocKhoiDong = kd
  }

  /**
   * Đồng hồ trong phiên cho nghỉ «bị từ chối». MỘT quy tắc, KHÔNG dùng giờ hệ thống:
   *   thời lượng đã trôi = tăng của đồng hồ đơn điệu + phần ngủ,
   *   phần ngủ g = (tăng của đồng hồ khởi động) − (tăng của đồng hồ đơn điệu), tính so với mức g thấp nhất từng thấy;
   *   g − thấp nhất ≤ 1 giây là sai số làm tròn (đồng hồ chỉ trả giây chẵn), bỏ qua.
   * Đồng hồ khởi động (`os.uptime`: Windows GetTickCount64/thời gian ngắt, Linux CLOCK_BOOTTIME) chạy cả lúc máy ngủ và
   * không theo giờ hệ thống. Đồng hồ đơn điệu đứng yên lúc ngủ (macOS/Linux) thì g tăng đúng thời gian ngủ; chạy cả
   * lúc ngủ (Windows) thì g ≈ 0. Chỉnh giờ hệ thống tới, lùi, tới-rồi-lùi hay lùi-rồi-tới đều không đổi nghỉ.
   * Nền tảng mà đồng hồ khởi động lại suy từ giờ hệ thống: «so với mức thấp nhất» khiến giờ lùi không kéo dài nghỉ
   * quá đồng hồ đơn điệu và tới-rồi-lùi trả lại phần đã cộng; đợt nghỉ đặt lúc giờ đang «tới» không dài hơn bậc của nó
   * khi giờ lùi về (`kepHan`). Đồng hồ khởi động lỗi thì chỉ dùng đồng hồ đơn điệu.
   * Giới hạn: máy ảo hay WSL2 bị tạm dừng thì cả đồng hồ khởi động cũng đứng yên, phần dừng không được tính (nghỉ dài
   * thêm đúng bằng lúc dừng, vẫn trong trần 60 phút mỗi đợt).
   */
  private readonly mocDon: number
  private readonly mocKhoiDong: number
  private nguThap = 0
  private ngu = 0
  /** Đồng hồ khởi động lúc này; null nếu không đọc được. */
  private docKd(): number | null {
    try {
      const kd = this.khoiDong()
      return Number.isFinite(kd) ? kd : null
    } catch {
      return null
    }
  }
  private gio(): number {
    const don = this.mono()
    let kd = NaN
    try {
      kd = this.khoiDong()
    } catch {
      // giữ phần ngủ đã đo
    }
    const g = kd - this.mocKhoiDong - (don - this.mocDon)
    if (Number.isFinite(g)) {
      this.nguThap = Math.min(this.nguThap, g)
      this.ngu = g - this.nguThap > SAI_SO_KHOI_DONG_MS ? g - this.nguThap : 0
    }
    return don + this.ngu
  }

  // ---------- vòng đời ----------

  get diaChi(): { address: string; port: number } | null {
    const a = this.server?.address() as AddressInfo | null | undefined
    return a && typeof a === 'object' ? { address: a.address, port: a.port } : null
  }

  /** Nghe đúng `127.0.0.1:<cong>`. Cổng bận: báo lỗi, KHÔNG tự dò cổng khác. */
  nghe(): Promise<void> {
    if (this.server) return Promise.resolve()
    return new Promise((ok, loi) => {
      const s = http.createServer({ requestTimeout: 0, headersTimeout: 30_000 }, (req, res) => void this.xuLy(req, res))
      s.on('error', (e: NodeJS.ErrnoException) => {
        this.loiNghe = e.code === 'EADDRINUSE' ? 'cong_dang_ban' : 'khong_nghe_duoc'
        this.log(`[cong] ${this.loiNghe}`)
        this.server = null
        loi(new Error(this.loiNghe))
      })
      s.listen(this.cfg.cong, '127.0.0.1', () => {
        this.server = s
        this.loiNghe = null
        ok()
      })
    })
  }

  /** Đóng máy chủ và mọi kết nối, hủy lịch hẹn, hủy mọi lệnh gọi lên đang chạy. */
  async dong(): Promise<void> {
    for (const c of this.dangChay) c.abort('dong')
    this.dangChay.clear()
    for (const h of this.hen) clearTimeout(h)
    this.hen.clear()
    const s = this.server
    this.server = null
    if (!s) return
    await new Promise<void>((ok) => {
      s.close(() => ok())
      s.closeAllConnections()
    })
  }

  get soHen(): number {
    return this.hen.size
  }
  get soDangGoi(): number {
    return this.dangChay.size
  }

  private henGio(fn: () => void, ms: number) {
    const h = setTimeout(() => {
      this.hen.delete(h)
      fn()
    }, ms)
    this.hen.add(h)
    return h
  }
  private huyHen(h: ReturnType<typeof setTimeout> | undefined) {
    if (h === undefined) return
    clearTimeout(h)
    this.hen.delete(h)
  }

  // ---------- trạng thái theo ngày ----------

  private sangNgay(): void {
    const n = ngayCua(this.now())
    if (n === this.st.ngay) return
    this.st.ngay = n
    this.st.tong = 0
    this.st.theoNha = {}
    for (const k of Object.values(this.st.keys)) {
      k.luot = 0
      k.so429 = 0
    }
  }
  private tk(id: string): TrangThaiKey {
    return (this.st.keys[id] ??= { luot: 0, so429: 0, maLoi: null, nghiDen: 0, hanMuc: [] })
  }
  /** Đổi mốc đơn điệu sang giờ hệ thống hiện tại (để hiển thị và lưu). */
  private gioTu(denMono: number, g = this.gio(), now = this.now()): number {
    return Math.round(now + (denMono - g))
  }
  /** Giờ hết nghỉ vì một mã bị từ chối ở khóa này (0: không còn). */
  private nghiLoi(k: string, ma: LyDoKey): number {
    const c = this.dot.get(k)?.[ma]
    const den = c ? this.kepHan(c) : 0
    return den > this.gio() ? this.gioTu(den) : 0
  }
  /** Hạn (mốc trong phiên) của chuỗi, kẹp để phần còn lại không vượt độ dài đợt lúc đặt: đồng hồ trong phiên có lùi
   *  (đồng hồ khởi động suy từ giờ hệ thống trên nền tảng lạ) cũng không kéo dài nghỉ. */
  private kepHan(c: ChuoiLoi, g = this.gio()): number {
    if (c.dai !== undefined && c.den - g > c.dai) c.den = g + c.dai
    return c.den
  }
  /** Giờ hết nghỉ của khóa: hạn muộn nhất trong mọi lý do còn hiệu lực. */
  private nghiDen(k: string): number {
    const now = this.now()
    let den = Math.max(this.nghiLoi(k, 'key_hong'), this.nghiLoi(k, 'nha_402'))
    for (const d of Object.values(this.st.nghi[k] ?? {})) if (d > now && d > den) den = d
    return den
  }
  private datNghi(k: string, den: number, ma: string): void {
    const o = (this.st.nghi[k] ??= {})
    if (!(o[ma] >= den)) o[ma] = den
  }
  private khoaNhom(key: KeyCong): string | null {
    return key.duAn ? `n:${key.nha}:${key.duAn}` : null
  }
  /** Hạn mức đo được áp cho key: của nhóm dự án nếu key gắn dự án (hạn mức chung), không thì của riêng key. */
  private hanMucCua(key: KeyCong): CuaSo[] {
    const nhom = this.khoaNhom(key)
    return nhom ? (this.st.hanMucNhom?.[nhom] ?? []) : this.tk(key.id).hanMuc
  }
  private nghiPhamVi(key: KeyCong, model: string, phamVi: PhamVi, den: number, ma: string): void {
    const nhom = this.khoaNhom(key)
    if (phamVi === 'cap') this.datNghi(`p:${key.id}|${model}`, den, ma)
    else if (phamVi === 'key') this.datNghi(`k:${key.id}`, den, ma)
    else if (phamVi === 'nhom') this.datNghi(nhom ?? `k:${key.id}`, den, ma)
    else this.datNghi(nhom ? `np:${nhom}|${model}` : `p:${key.id}|${model}`, den, ma)
    const t = this.tk(key.id)
    t.nghiDen = Math.max(t.nghiDen, den)
  }

  /** Lỗi 401/402/403: nghỉ theo bậc. Các lượt chạy song song trả về trong cùng đợt nghỉ chỉ tính một lần lỗi. */
  private nghiLoiKey(key: KeyCong, model: string, phamVi: PhamVi, ma: LyDoKey): number {
    const khoa = phamVi === 'cap' ? `p:${key.id}|${model}` : `k:${key.id}`
    const m = this.gio()
    const theoLyDo = this.dot.get(khoa) ?? {}
    const c = (theoLyDo[ma] ??= { lan: 0, den: 0 })
    if (c.lan === 0 || this.kepHan(c) <= m) {
      c.lan++
      c.den = Math.max(c.den, m + thoiNghiLoiKey(c.lan))
      c.dai = c.den - m
      c.goc = { dai: c.dai, kd: this.docKd(), g: this.now() }
    }
    this.dot.set(khoa, theoLyDo)
    return this.gioTu(c.den)
  }

  /** Chuỗi còn gì để nhớ: bậc đã đếm, hay hạn đang chạy. */
  private conChuoi(c: ChuoiLoi | undefined, g = this.gio()): c is ChuoiLoi {
    return !!c && (c.lan > 0 || this.kepHan(c, g) > g)
  }

  /** Phiên/thế hệ chụp lúc chọn ứng viên còn đúng NGAY LÚC ÁP phản hồi (key chưa tắt/bật/xóa, plugin chưa tắt). Trạng thái
   *  riêng của key do phản hồi gây ra (nghỉ vì bị từ chối, «lỗi gần nhất», quên chuỗi lỗi) chỉ áp khi đúng (§10). */
  private conDung(u: UngVien): boolean {
    return !this.nguon.phienConDung || this.nguon.phienConDung(u.key.id, u.phien)
  }

  /** Số thứ tự cho một lần gửi sắp bắt đầu. */
  moc(): number {
    return ++this.soGui
  }
  /** Lần gửi số `so` có bắt đầu SAU (hay không trước) lần bị từ chối cả key gần nhất đã áp không. */
  /** Công khai cho worker: «Thử key» chỉ dùng chung một lượt đang gửi khi lượt đó vẫn mới hơn lần bị từ chối gần nhất. */
  moiHon(id: string, so: number | undefined): boolean {
    return (so ?? 0) >= (this.tuChoiSo.get(id) ?? 0)
  }
  private ghiTuChoi(id: string, so: number | undefined): void {
    this.tuChoiSo.set(id, Math.max(this.tuChoiSo.get(id) ?? 0, so ?? 0))
  }

  /** Key vừa gọi được: đếm lỗi lại từ đầu, bỏ «lỗi gần nhất». Hạn đang chạy giữ nguyên (lượt song song). */
  private quenLoi(id: string, model: string): void {
    for (const k of [`k:${id}`, `p:${id}|${model}`]) for (const c of Object.values(this.dot.get(k) ?? {})) c.lan = 0
    this.tk(id).maLoi = null
  }

  /** Lượt gọi HOÀN TẤT hợp lệ (đã trả khách trọn câu trả lời / luồng có kết thúc): lúc này mới quên chuỗi lỗi, ghi
   *  «đã được» và báo worker ghi `kiemDat` (xác nhận hẹp Codex PR #17, VỪA: từng đặt ngay khi nhận tiêu đề 2xx). */
  private xongHopLe(u: UngVien): void {
    // Quên chuỗi lỗi chỉ khi key chưa đổi trạng thái từ lúc chọn ứng viên (§10; phản biện Opus lần 5). Lượt song song gọi được
    // sau một lần bị từ chối: chỉ đếm lại bậc, GIỮ hạn nghỉ (`vua_duoc`, thiết kế PR #9) — không làm key dùng lại sớm, nên không
    // xét số thứ tự ở đây (khác «Thử key» đạt: xóa cả hạn, nên phải xét `moiHon`).
    if (this.conDung(u)) this.quenLoi(u.key.id, u.model)
    // `daDuoc`: chỉ là SỰ THẬT «cổng đã thấy một lượt hoàn tất hợp lệ» (như số lượt), không qua điểm áp; không ai được suy
    // «đã xác thực» từ cờ này (key.ds chỉ đọc `kiemDat` trong kho: ca cố ý sai nn-63, nn-64).
    this.tk(u.key.id).daDuoc = true
    try {
      this.nguon.daXacThuc?.(u.key.id, u.phien)
    } catch {}
  }

  /** Kết quả «Thử key» trên bảng: bị từ chối thì key nghỉ như khi gọi thật; kiểm đạt thì xóa trọn chuỗi «key bị từ
   *  chối», còn hạn hay đã hết (giữ 402: điểm kiểm key không chứng minh được đã thanh toán; giữ 429 và cặp key/model).
   *  `so`: số lần gửi của lượt thử (`moc()` lúc gửi; worker luôn truyền). Không truyền (gọi trực tiếp, phép thử đơn vị): coi là
   *  lần gửi MỚI NHẤT — khác `UngVien.so` vắng (lượt gọi thẳng `goiMot` không qua `chayLuot`) bị coi là cũ nhất, vì lượt đó chỉ
   *  đếm lại bậc, không xóa hạn. Đạt mà lượt thử bắt đầu TRƯỚC lần bị từ chối gần nhất → không xóa gì (trả false). */
  ghiThuKey(key: KeyCong, ma: LyDoKey | null, so: number = this.moc()): boolean {
    // Kết quả của lượt thử cũ hơn lượt thử đã áp: không đổi gì. Lượt mới hơn đã đạt thì key vẫn đạt (trả true); đã bị từ chối thì
    // `moiHon` bên dưới cũng sai (trả false).
    const truoc = this.thuSo.get(key.id)
    if (truoc && so < truoc.so) return !ma && truoc.dat && this.moiHon(key.id, truoc.so)
    this.thuSo.set(key.id, { so, dat: !ma })
    if (ma) {
      this.nghiLoiKey(key, '', 'key', ma)
      this.ghiTuChoi(key.id, so)
      this.tk(key.id).maLoi = ma
    } else {
      if (!this.moiHon(key.id, so)) return false
      const theoLyDo = this.dot.get(`k:${key.id}`)
      delete theoLyDo?.key_hong
      const t = this.tk(key.id)
      if (t.maLoi === 'key_hong') t.maLoi = this.conChuoi(theoLyDo?.nha_402) ? 'nha_402' : null
    }
    this.doiTrangThai()
    return true
  }

  /** Nghỉ «bị từ chối» của một khóa (dùng CHUNG cho bảng và cổng): lý do còn bậc có hạn muộn nhất (bằng nhau thì
   *  `key_hong`); hạn còn chạy mà mọi bậc đã đếm lại (lượt khác vừa gọi được) → `vua_duoc`. `den`: hạn muộn nhất
   *  trong các lý do còn chạy. null: không nghỉ vì bị từ chối.
   *  Có chủ ý: mã là lý do CẦN NGƯỜI SỬA nếu còn (401 mới sau khi 402 đã đếm lại → `key_hong`), còn `den` là lúc khóa
   *  được thử lại thật (hạn muộn nhất), dù hạn đó thuộc lý do khác — cả hai cùng của MỘT ứng viên. */
  private phanLoaiTuChoi(k: string): { ma: LyDoKey | 'vua_duoc'; den: number } | null {
    let den = 0
    let ma: LyDoKey | null = null
    let denMa = 0
    for (const ly of LY_DO_KEY) {
      const d = this.nghiLoi(k, ly)
      if (!d) continue
      den = Math.max(den, d)
      if ((this.dot.get(k)?.[ly]?.lan ?? 0) > 0 && d > denMa) [ma, denMa] = [ly, d]
    }
    return den ? { ma: ma ?? 'vua_duoc', den } : null
  }

  /** Ứng viên đang nghỉ tới `den` chủ yếu vì lý do gì: bị từ chối (cả key hay riêng model), hay `vua_duoc`; null: hạn
   *  mức, lỗi nhà. */
  private biTuChoi(u: UngVien, den: number): LyDoKey | 'model_cam' | 'model_402' | 'vua_duoc' | null {
    const key = this.phanLoaiTuChoi(`k:${u.key.id}`)
    const cap = this.phanLoaiTuChoi(`p:${u.key.id}|${u.model}`)
    // Dư 1 giây: hai lần đổi mốc đơn điệu sang giờ hệ thống có thể lệch vài mili giây.
    if (key && key.den >= den - 1000) return key.ma
    if (cap && cap.den >= den - 1000) {
      if (cap.ma === 'nha_402') return 'model_402'
      return cap.ma === 'vua_duoc' ? 'vua_duoc' : 'model_cam'
    }
    return null
  }

  /** Ứng viên nghỉ tự hết (không vì bị từ chối) tới `den` vì gì: lỗi nhà 5xx → `nha_5xx`; còn lại (429, ngưỡng 90%,
   *  giới hạn ngày) → `nha_429`. Chỉ xét hạn THỰC SỰ quyết định `den` (cùng ứng viên): các hạn này là giờ hệ thống tuyệt
   *  đối, không cần dung sai; hạn 429 hết trước `den` dù chỉ 1 ms không được đổi lý do. Hai hạn bằng nhau → `nha_429`.
   *  Phạm vi: chỉ so các hạn trong `nghi`; `den` đến từ ngưỡng 90% hay giới hạn ngày mà trùng ĐÚNG mili giây với một hạn
   *  5xx thì báo `nha_5xx` (giờ thử lại vẫn đúng; chấp nhận, rất hiếm). */
  private maTuHet(u: UngVien, den: number): 'nha_429' | 'nha_5xx' {
    const nhom = this.khoaNhom(u.key)
    const khoa = [`k:${u.key.id}`, `p:${u.key.id}|${u.model}`, ...(nhom ? [nhom, `np:${nhom}|${u.model}`] : [])]
    const giu = khoa.flatMap((k) => Object.entries(this.st.nghi[k] ?? {})).filter(([, d]) => d >= den)
    return giu.length && giu.every(([ma]) => ma === 'nha_5xx') ? 'nha_5xx' : 'nha_429'
  }

  /** Giờ hết nghỉ của ứng viên (0: dùng được). Gồm cả ngưỡng 90% đo được. */
  private hetNghiLuc(u: UngVien): number {
    const now = this.now()
    const t = this.tk(u.key.id)
    let den = Math.max(this.nghiDen(`k:${u.key.id}`), this.nghiDen(`p:${u.key.id}|${u.model}`))
    const nhom = this.khoaNhom(u.key)
    if (nhom) den = Math.max(den, this.nghiDen(nhom), this.nghiDen(`np:${nhom}|${u.model}`))
    for (const c of this.hanMucCua(u.key)) if (c.datLaiLuc > now && cham90(c)) den = Math.max(den, c.datLaiLuc)
    // Giới hạn anh nhập cho key (lượt/ngày) so với bộ đếm của cổng.
    if (u.key.gioiHanNgay && cham90({ limit: u.key.gioiHanNgay, remaining: Math.max(0, u.key.gioiHanNgay - t.luot) })) {
      const d = new Date(now)
      den = Math.max(den, new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime())
    }
    return den
  }

  // ---------- kiểm cửa vào ----------

  private soHeader(req: http.IncomingMessage, ten: string): string[] {
    const ra: string[] = []
    for (let i = 0; i < req.rawHeaders.length; i += 2) if (req.rawHeaders[i].toLowerCase() === ten) ra.push(req.rawHeaders[i + 1])
    return ra
  }

  /** Trả mã lỗi nếu yêu cầu không qua cửa; null nếu qua. Chạy cho MỌI route trước khi tra bảng route. */
  kiemCua(req: http.IncomingMessage): string | null {
    let a = req.socket.remoteAddress ?? ''
    if (a.startsWith('::ffff:')) a = a.slice(7)
    if (!/^127\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.test(a) && a !== '::1') return 'nguon_cam'
    if (req.method === 'OPTIONS') return 'nguon_cam'
    if (this.soHeader(req, 'origin').length > 0) return 'nguon_cam'
    const host = this.soHeader(req, 'host')
    if (host.length !== 1) return 'header_sai'
    const p = this.diaChi?.port ?? this.cfg.cong
    if (host[0] !== `127.0.0.1:${p}` && host[0] !== `localhost:${p}`) return 'header_sai'
    const auth = this.soHeader(req, 'authorization')
    if (auth.length > 1) return 'header_sai'
    const token = this.nguon.token()
    if (!token || auth.length !== 1) return 'chua_xac_thuc'
    const m = /^Bearer ([A-Za-z0-9_\-.~+/=]{16,256})$/.exec(auth[0])
    if (!m) return 'chua_xac_thuc'
    const a1 = Buffer.from(m[1])
    const a2 = Buffer.from(token)
    if (a1.length !== a2.length || !timingSafeEqual(a1, a2)) return 'chua_xac_thuc'
    return null
  }

  // ---------- trả lời ----------

  private dauHeader(res: http.ServerResponse, status: number, loai: string, nha?: IdNha | null, them?: Record<string, string>) {
    res.sendDate = false
    const h: Record<string, string> = {
      'Content-Type': loai,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff'
    }
    if (nha) h['x-phien-cache-nha'] = nha
    Object.assign(h, them)
    res.writeHead(status, h)
  }

  private traLoi(res: http.ServerResponse, ma: string, nha: IdNha | null = null, thuLaiSau: number | null = null, datLaiLuc: number | null = null, dong = false) {
    if (res.headersSent || res.destroyed) return
    const body: Record<string, unknown> = { code: ma, nha, thu_lai_sau: thuLaiSau }
    if (datLaiLuc) body.dat_lai_luc = datLaiLuc
    const them: Record<string, string> = {}
    if (thuLaiSau !== null) them['Retry-After'] = String(thuLaiSau)
    if (dong) them.Connection = 'close'
    this.dauHeader(res, MA_HTTP[ma] ?? 500, 'application/json', nha, them)
    res.end(this.che.che(JSON.stringify({ error: body })))
  }

  private ghi(ma: string) {
    this.nhatKy.push({ ma, luc: this.now() })
    if (this.nhatKy.length > 200) this.nhatKy.splice(0, this.nhatKy.length - 200)
  }

  // ---------- xử lý ----------

  private async xuLy(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    try {
      const tuChoi = this.kiemCua(req)
      if (tuChoi) {
        this.ghi(tuChoi)
        req.resume()
        return this.traLoi(res, tuChoi, null, null, null, true)
      }
      const duong = (req.url ?? '').split('?')[0]
      const route = ROUTES[`${req.method} ${duong}`]
      if (!route) {
        req.resume()
        return this.traLoi(res, 'khong_co')
      }
      await route(this, req, res)
    } catch {
      // Không bao giờ dùng String(e) hay e.message: chỉ trả mã.
      this.log('[cong] loi_noi_bo')
      this.traLoi(res, 'loi_noi_bo')
    }
  }

  /** GET /v1/models: chỉ các `nhà/model` và `chuoi:*` đang bật. */
  dsModel(res: http.ServerResponse): void {
    const data = [...this.nguon.models(), ...Object.keys(this.nguon.chuoi()).map((t) => `chuoi:${t}`)].map((id) => ({
      id,
      object: 'model',
      created: 0,
      owned_by: 'phien-cache'
    }))
    this.dauHeader(res, 200, 'application/json')
    res.end(JSON.stringify({ object: 'list', data }))
  }

  /** Đọc thân, đếm theo từng đoạn; vượt trần thì 413 và cắt kết nối. */
  private docThanKhach(req: http.IncomingMessage, res: http.ServerResponse, sig: AbortSignal): Promise<Buffer | null> {
    return new Promise((ok) => {
      const phan: Buffer[] = []
      let n = 0
      let xong = false
      const ket = (v: Buffer | null) => {
        if (xong) return
        xong = true
        ok(v)
      }
      req.on('data', (d: Buffer) => {
        if (xong) return
        n += d.length
        if (n > this.cfg.thanToiDa) {
          this.ghi('qua_lon')
          phan.length = 0
          // Trả 413 SAU KHI khách gửi xong (xả bỏ phần thân còn lại), không trả ngay lúc vượt trần: trả ngay thì câu trả lời xong
          // khi khách còn gửi, Node đóng kết nối, dữ liệu khách gửi tiếp tới socket đã đóng sinh RST — trên Windows RST xóa luôn
          // câu 413 khách chưa kịp đọc (phép thử «413 chunked» chập chờn 4 lần dưới tải, mã ECONNRESET SAU KHI khách gửi đủ
          // 20 mảnh, 19/12/2026). Khách gửi thêm quá 8 MB hay quá 5 giây: cắt (không trả lời).
          const cat = () => {
            if (!req.socket.destroyed) req.socket.destroy()
          }
          let xa = 0
          req.on('data', (d: Buffer) => {
            xa += d.length
            if (xa > 8 * 1024 * 1024) cat()
          })
          const hCat = this.henGio(cat, 5000)
          req.once('end', () => {
            // Khách gửi xong: bỏ hẹn cắt (không cắt giữa lúc đang ghi 413), trả lời rồi đóng bình thường.
            this.huyHen(hCat)
            if (req.socket.destroyed) return
            // Không gửi `Connection: close` (Node tự hủy socket ngay sau câu trả lời); đóng bình thường sau khi gửi xong.
            res.once('finish', () => req.socket.end())
            this.traLoi(res, 'qua_lon')
          })
          return ket(null)
        }
        phan.push(d)
      })
      req.on('end', () => ket(Buffer.concat(phan)))
      req.on('error', () => ket(null))
      sig.addEventListener('abort', () => ket(null), { once: true })
    })
  }


  /** Danh sách ứng viên đã bỏ trùng, theo luật chọn đích §6.3. Null: đích không rõ. */
  ungVien(modelKhach: unknown): { ds: UngVien[]; nhaDau: IdNha; chuaXacNhan?: boolean } | null {
    const models = this.nguon.models()
    let dich: string[]
    let nhaChoPhep: Set<IdNha>
    if (typeof modelKhach === 'string' && modelKhach.startsWith('chuoi:')) {
      const c = this.nguon.chuoi()[modelKhach.slice(6)]
      if (!c || !c.dich.length) return null
      dich = c.dich
      const dau = tachDich(c.dich[0])
      if (!dau) return null
      nhaChoPhep = new Set([dau.nha, ...(c.nhomDuPhong ?? [])])
    } else {
      if (typeof modelKhach !== 'string' || !models.has(modelKhach)) return null
      dich = [modelKhach]
      const d = tachDich(modelKhach)
      if (!d) return null
      nhaChoPhep = new Set([d.nha])
    }
    const nhaDau = tachDich(dich[0])!.nha
    const ds: UngVien[] = []
    const da = new Set<string>()
    let chuaXacNhan = false
    for (const x of dich) {
      const d = tachDich(x)
      if (!d || !models.has(x) || !nhaChoPhep.has(d.nha)) continue
      for (const key of this.nguon.keys()) {
        if (key.nha !== d.nha || !key.bat) continue
        // Cổng nơi nhận (xetGui, cùng luật với phieuGui): ghim chưa xác nhận nơi nhận, nơi nhận đổi, nhà không còn, nhà tự
        // nhập chưa xác nhận, thiếu mã tài khoản → không gửi key này. Chưa xác nhận: nhớ để trả mã riêng cho khách.
        const xg = xetGui(key)
        if (!xg.ok) {
          if (xg.lyDo === 'chua_xac_nhan_noi_nhan') chuaXacNhan = true
          continue
        }
        const k = `${key.id}|${d.model}`
        if (da.has(k)) continue
        da.add(k)
        // Chụp phiên/thế hệ CÙNG LÚC xét `key.bat` (phản biện Opus lần 4: chụp ở goiMot thì hợp thức hóa ảnh chụp cũ).
        ds.push({ key, model: d.model, dich: x, phien: this.nguon.phienGui?.(key.id) })
      }
    }
    return chuaXacNhan ? { ds, nhaDau, chuaXacNhan } : { ds, nhaDau }
  }

  async chat(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const ctl = new AbortController()
    let lyDoNgat: string | null = null
    // Ghi «khách ngắt» NGAY lúc phát hiện (một lần cho cả lượt).
    khachDaNgat(req, res, ctl, (l) => {
      lyDoNgat = l
      this.ghi(l)
    })
    const batDau = this.now()
    // Hạn giờ chung 45 giây từ lúc nhận yêu cầu tới byte đầu tiên trả khách; không đặt lại theo key/nhà.
    const hetGio = this.henGio(() => {
      if (!ctl.signal.aborted) {
        lyDoNgat = 'het_gio'
        ctl.abort('het_gio')
      }
    }, this.cfg.hanGioMs)
    this.dangChay.add(ctl)
    try {
      const than = await this.docThanKhach(req, res, ctl.signal)
      if (than === null) {
        if (lyDoNgat === 'het_gio') this.traLoi(res, 'het_gio')
        return
      }
      let yc: Record<string, unknown>
      try {
        const o = JSON.parse(than.toString('utf8'))
        if (typeof o !== 'object' || o === null || Array.isArray(o) || !Array.isArray(o.messages)) throw 0
        yc = o
      } catch {
        return this.traLoi(res, 'yeu_cau_sai')
      }
      const uv = this.ungVien(yc.model)
      if (!uv) {
        this.ghi('model_khong_ro')
        return this.traLoi(res, 'model_khong_ro')
      }
      // Key có, nhưng chưa key nào được anh xác nhận nơi nhận (key từ bản cũ): nói đúng thế, không báo «key hỏng».
      if (!uv.ds.length && uv.chuaXacNhan) {
        this.ghi('chua_xac_nhan_noi_nhan')
        return this.traLoi(res, 'chua_xac_nhan_noi_nhan', uv.nhaDau)
      }
      const stream = yc.stream === true
      await this.chayLuot(yc, uv.ds, uv.nhaDau, stream, String(yc.model), ctl, () => lyDoNgat, res, hetGio)
      void batDau
    } catch (e) {
      if (e instanceof LoiLuot) {
        if (e.ma !== 'khach_ngat') {
          this.ghi(e.ma)
          this.traLoi(res, e.ma, e.nha, e.thuLaiSau, e.datLaiLuc)
        }
      } else throw e
    } finally {
      this.huyHen(hetGio)
      this.dangChay.delete(ctl)
      this.doiTrangThai()
    }
  }

  private async chayLuot(
    yc: Record<string, unknown>,
    ds: UngVien[],
    nhaDau: IdNha,
    stream: boolean,
    modelKhach: string,
    ctl: AbortController,
    lyDo: () => string | null,
    res: http.ServerResponse,
    hetGio: ReturnType<typeof setTimeout>
  ): Promise<void> {
    this.sangNgay()
    const ns = this.nguon.nganSach()
    let dem = 0
    let maCuoi: MaLoi | 'model_cam' | 'model_402' | null = null
    let nhaCuoi: IdNha | null = nhaDau
    let goiCuoi: UngVien | null = null
    let thuLaiCuoi: number | undefined
    let biNganSach = false
    let biDongThoi = false
    // Lỗi tự hết (429, 5xx) của lượt đã gọi: lượt sau đó bị từ chối (vd 402 của model bị hoãn) không được che nó.
    const luotTuHet: { ma: MaLoi; nha: IdNha; goi: UngVien; thuLai: number | undefined }[] = []
    // Mọi ứng viên đều nghỉ thì mã, nhà và giờ thử lại lấy từ MỘT ứng viên: ứng viên tự hết nghỉ (hạn mức, lỗi nhà,
    // `vua_duoc`) trước ứng viên bị từ chối (cần người sửa), rồi hạn sớm nhất, rồi thứ tự trong chuỗi.
    let nghiChon: { ma: LyDoKey | 'model_cam' | 'model_402' | 'vua_duoc' | 'nha_429' | 'nha_5xx'; nha: IdNha; den: number; tuHet: boolean } | null = null
    // Chừa lượt cho key khác sau hai model đòi tiền. Không khóa key ở lượt kế tiếp.
    const doiTien = new Map<string, Set<string>>()
    // Mỗi ứng viên chỉ hoãn một lần. Hàng thứ hai không thêm lại vào chính nó.
    const hoan: UngVien[] = []
    function* thuTu() {
      for (const u of ds) {
        if ((doiTien.get(u.key.id)?.size ?? 0) >= 2) hoan.push(u)
        else yield u
      }
      yield* hoan
    }
    for (const u of thuTu()) {
      if (dem >= this.cfg.toiDaLanGoi) break
      if (ctl.signal.aborted) throw new LoiLuot(lyDo() === 'khach_ngat' ? 'khach_ngat' : 'het_gio', nhaCuoi)
      // Đang nghỉ (gồm ngưỡng 90%): bỏ qua, không gọi.
      const den = this.hetNghiLuc(u)
      if (den) {
        const lyDoNghi = this.biTuChoi(u, den)
        const tuHet = lyDoNghi === null || lyDoNghi === 'vua_duoc'
        if (!nghiChon || (tuHet && !nghiChon.tuHet) || (tuHet === nghiChon.tuHet && den < nghiChon.den))
          nghiChon = { ma: lyDoNghi ?? this.maTuHet(u, den), nha: u.key.nha, den, tuHet }
        continue
      }
      // Ngân sách ngày: key, nhà, toàn cổng. Hết thì không gọi.
      const t = this.tk(u.key.id)
      if (t.luot >= ns.key || (this.st.theoNha[u.key.nha] ?? 0) >= ns.nha || this.st.tong >= ns.tong) {
        biNganSach = true
        continue
      }
      // Đồng thời: toàn cổng vượt thì trả ngay cong_ban; key đầy thì bỏ qua key đó.
      if (this.dongThoi >= this.cfg.dongThoiTong) throw new LoiLuot('cong_ban', u.key.nha)
      if ((this.dongThoiTheoKey.get(u.key.id) ?? 0) >= this.cfg.dongThoiKey) {
        biDongThoi = true
        continue
      }
      // Cổng nơi nhận xét lại TRƯỚC khi đếm (cấu hình có thể đổi từ lúc chọn ứng viên): bị chặn thì bỏ ứng viên, thử ứng viên kế.
      if (!xetGui(u.key).ok) continue
      // Key bị tắt / xóa trong lúc chuỗi đang chạy (từ lúc chọn ứng viên): không gửi.
      if (this.nguon.phienConDung && !this.nguon.phienConDung(u.key.id, u.phien)) continue
      // Tăng bộ đếm TRƯỚC khi gọi.
      dem++
      t.luot++
      this.st.theoNha[u.key.nha] = (this.st.theoNha[u.key.nha] ?? 0) + 1
      this.st.tong++
      // Đánh dấu cần lưu NGAY khi trừ lượt (điểm 5), không đợi lượt kết thúc.
      this.doiTrangThai()
      nhaCuoi = u.key.nha
      goiCuoi = u
      u.so = this.moc()
      const kq = await this.goiMot(u, yc, stream, modelKhach, ctl, lyDo, res, hetGio)
      if (kq === 'xong') return
      thuLaiCuoi = kq.status === 429 ? kq.retryAfterMs : undefined
      // Cấm một model (403) không phải key hỏng: khách và bảng cùng nhận mã riêng.
      maCuoi = kq.hienThi ?? kq.ma
      if (kq.ma === 'nha_429' || kq.ma === 'nha_5xx') luotTuHet.push({ ma: kq.ma, nha: u.key.nha, goi: u, thuLai: thuLaiCuoi })
      if (kq.hienThi === 'model_402') {
        const models = doiTien.get(u.key.id) ?? new Set<string>()
        models.add(u.model)
        doiTien.set(u.key.id, models)
      }
      if (this.conDung(u)) t.maLoi = maCuoi
      if (!kq.thuTiep) break
    }
    if (dem === 0) {
      if (biDongThoi) throw new LoiLuot('cong_ban', nhaCuoi)
      if (biNganSach && !nghiChon) throw new LoiLuot('het_ngan_sach', nhaCuoi)
      // Mọi ứng viên đều nghỉ vì bị từ chối thì nói đúng thế, không báo «hết hạn mức».
      if (nghiChon) throw new LoiLuot(nghiChon.ma, nghiChon.nha, null, nghiChon.den)
      throw new LoiLuot('key_hong', nhaCuoi) // không có key nào bật cho đích này
    }
    // Đã gọi ít nhất một lần: mã, nhà, Retry-After và giờ đặt lại đều của CHÍNH ứng viên gọi cuối (một nguồn). Ứng viên
    // khác (gọi trước, hay bỏ qua vì đang nghỉ) có thể hết nghỉ sớm hơn: lượt sau của khách vẫn thử lại cả chuỗi. Ngoại lệ: lượt cuối bị từ chối mà trước đó có lỗi tự hết (429, 5xx) thì lấy trọn từ lượt tự hết.
    // Chỉ lấy lượt tự hết khi key (và cặp key-model) của CHÍNH nó chưa bị từ chối, kể cả ở lượt gọi sau trong cùng yêu cầu.
    if (maCuoi === 'key_hong' || maCuoi === 'nha_402' || maCuoi === 'model_402' || maCuoi === 'model_cam') {
      const chuaBiTuChoi = (k: string) => (this.phanLoaiTuChoi(k)?.ma ?? 'vua_duoc') === 'vua_duoc'
      const con = [...luotTuHet].reverse().find(({ goi }) => chuaBiTuChoi(`k:${goi.key.id}`) && chuaBiTuChoi(`p:${goi.key.id}|${goi.model}`))
      if (con) ({ ma: maCuoi, nha: nhaCuoi, goi: goiCuoi, thuLai: thuLaiCuoi } = con)
    }
    const datLai = maCuoi === 'nha_429' && goiCuoi ? this.hetNghiLuc(goiCuoi) : 0
    throw new LoiLuot(maCuoi ?? 'nha_5xx', nhaCuoi, thuLaiCuoi !== undefined ? retryAfterSeconds(thuLaiCuoi) : null, datLai || null)
  }

  /** Một lần gọi lên nhà cung cấp. 'xong': đã trả khách (thành công hoặc lỗi giữa luồng). */
  private async goiMot(
    u: UngVien,
    yc: Record<string, unknown>,
    stream: boolean,
    modelKhach: string,
    ctl: AbortController,
    lyDo: () => string | null,
    res: http.ServerResponse,
    hetGio: ReturnType<typeof setTimeout>
  ): Promise<'xong' | { ma: MaLoi; status: number; retryAfterMs?: number; thuTiep: boolean; hienThi?: 'model_cam' | 'model_402' }> {
    const nha = nhaCua(u.key.nha)
    // Phiếu gửi: cổng nơi nhận xét lại NGAY trước khi gửi (cấu hình có thể đổi từ lúc chọn ứng viên).
    const pg = phieuGui(u.key, '/chat/completions')
    if (!nha || !pg.ok) throw new LoiLuot(pg.ok ? 'loi_noi_bo' : pg.lyDo === 'chua_xac_nhan_noi_nhan' ? 'chua_xac_nhan_noi_nhan' : 'noi_nhan_doi', u.key.nha)
    const than = JSON.stringify({ ...yc, model: u.model, stream })
    this.dongThoi++
    this.dongThoiTheoKey.set(u.key.id, (this.dongThoiTheoKey.get(u.key.id) ?? 0) + 1)
    const tha = () => {
      this.dongThoi--
      this.dongThoiTheoKey.set(u.key.id, (this.dongThoiTheoKey.get(u.key.id) ?? 1) - 1)
    }
    let r: Response
    try {
      r = await this.goiRa(pg.phieu.url, { phieu: pg.phieu, than, accept: stream ? 'text/event-stream' : 'application/json', signal: ctl.signal })
    } catch (e) {
      tha()
      if (ctl.signal.aborted) throw new LoiLuot(lyDo() === 'khach_ngat' ? 'khach_ngat' : 'khong_ro_ket_qua', u.key.nha)
      if (e instanceof LoiGoiRa && e.ma === 'chuyen_huong') throw new LoiLuot('chuyen_huong', u.key.nha)
      // Tên máy nhà tự nhập phân giải ra địa chỉ nội bộ: bị chặn TRƯỚC khi kết nối, chưa gửi gì (xác nhận hẹp PR #8, NHẸ:
      // từng gộp vào «nhà đã nhận yêu cầu nhưng không rõ kết quả»).
      if (e instanceof LoiGoiRa && e.ma === 'ip_noi_bo') throw new LoiLuot('ip_noi_bo', u.key.nha)
      // Phiếu bị goiRa từ chối: chưa mở kết nối, chưa gửi gì.
      if (e instanceof LoiGoiRa && e.ma === 'noi_nhan_lech') throw new LoiLuot('noi_nhan_lech', u.key.nha)
      // Đã gửi rồi mất kết nối, chưa có mã HTTP: không thử key/nhà khác (nhà trước có thể đã tính phí).
      throw new LoiLuot('khong_ro_ket_qua', u.key.nha)
    }
    // Hạn mức đo được (mọi mã HTTP): chỉ số nguyên không âm.
    const hm = docHanMuc((t) => r.headers.get(t), this.now())
    if (hm.length) {
      const nhom = this.khoaNhom(u.key)
      if (nhom) (this.st.hanMucNhom ??= {})[nhom] = hm
      else this.tk(u.key.id).hanMuc = hm
    }
    if (r.status >= 200 && r.status < 300) {
      // KHÔNG coi là thành công ở đây: thân có thể hỏng hay luồng bị cắt. `xongHopLe` chạy khi lượt hoàn tất hợp lệ.
      try {
        if (stream) await this.chuyenLuong(r, u, modelKhach, ctl, lyDo, res, hetGio)
        else await this.traDayDu(r, u, modelKhach, ctl, lyDo, res, hetGio)
      } finally {
        tha()
      }
      return 'xong'
    }
    // Lỗi có mã HTTP rõ: đọc thân trong bộ nhớ để phân loại rồi bỏ.
    let thanLoi = ''
    try {
      thanLoi = new TextDecoder().decode(await docThan(r, THAN_LOI_TOI_DA))
    } catch {
      thanLoi = ''
    } finally {
      tha()
    }
    if (ctl.signal.aborted) throw new LoiLuot(lyDo() === 'khach_ngat' ? 'khach_ngat' : 'khong_ro_ket_qua', u.key.nha)
    let parsed: unknown = thanLoi
    try {
      parsed = JSON.parse(thanLoi)
    } catch {}
    const loi = { status: r.status, message: thanLoi.toLowerCase(), nha: u.key.nha }
    thanLoi = ''
    const retryAfterMs = parseRetryAfterMs(r.headers.get('retry-after'), this.now()) ?? parseStatedRetryMs(parsed, !traBang(loi))
    const qd = quyetDinhNghi({ ...loi, retryAfterMs }, this.now(), !!nha.ngayPacific)
    if (r.status === 429) this.tk(u.key.id).so429++
    if (!qd) return { ma: r.status >= 400 && r.status < 500 ? 'yeu_cau_sai' : 'nha_5xx', status: r.status, retryAfterMs, thuTiep: false }
    // `luyThua` chỉ đi với hai lý do xác thực (loi.ts `quyetDinhNghi`).
    // Key bị nhà từ chối (401/403, cấm model): trạng thái của RIÊNG key, chỉ áp khi key chưa đổi trạng thái từ lúc chọn
    // (§10). Hạn mức (429, 5xx, nghỉ theo nhóm/dự án) là sự thật phía nhà: vẫn ghi để không dồn gọi vào nhà.
    if (qd.luyThua) {
      if (this.conDung(u)) {
        this.nghiLoiKey(u.key, u.model, qd.phamVi, qd.ma as LyDoKey)
        if (qd.phamVi === 'key') this.ghiTuChoi(u.key.id, u.so)
      }
    } else this.nghiPhamVi(u.key, u.model, qd.phamVi, qd.denLuc, qd.ma)
    this.log(`[cong] ${u.key.nha} ${qd.ma} ${r.status}`)
    const hienThi = qd.luyThua && qd.phamVi === 'cap' ? (qd.ma === 'nha_402' ? 'model_402' : 'model_cam') : undefined
    return { ma: qd.ma, status: r.status, retryAfterMs, thuTiep: qd.thuTiep, hienThi }
  }

  private async traDayDu(r: Response, u: UngVien, modelKhach: string, ctl: AbortController, lyDo: () => string | null, res: http.ServerResponse, hetGio: ReturnType<typeof setTimeout>) {
    let bytes: Uint8Array
    try {
      bytes = await docThan(r, THAN_DUNG_TOI_DA)
    } catch {
      if (ctl.signal.aborted && lyDo() === 'khach_ngat') throw new LoiLuot('khach_ngat', u.key.nha)
      throw new LoiLuot('khong_ro_ket_qua', u.key.nha)
    }
    let obj: unknown
    try {
      obj = JSON.parse(new TextDecoder().decode(bytes))
    } catch {
      throw new LoiLuot('nha_tra_sai_dinh_dang', u.key.nha)
    }
    let out: Record<string, unknown>
    try {
      out = new DungLuot(this.che, modelKhach, this.now).dungLai(obj, 'day-du')
    } catch (e) {
      if (e instanceof LoiDinhDang) throw new LoiLuot('nha_tra_sai_dinh_dang', u.key.nha)
      throw e
    }
    if (ctl.signal.aborted) throw new LoiLuot(lyDo() === 'khach_ngat' ? 'khach_ngat' : 'khong_ro_ket_qua', u.key.nha)
    this.huyHen(hetGio)
    this.dauHeader(res, 200, 'application/json', u.key.nha)
    res.end(JSON.stringify(out))
    this.ghi('ok')
    this.xongHopLe(u)
  }

  /**
   * SSE: KHÔNG chuyển byte nguyên văn. Ghép theo ranh giới sự kiện, dựng lại từng `data:`.
   * - Header 200 chỉ gửi khi có byte dữ liệu đầu tiên cho khách; trước đó hạn giờ chung vẫn chạy và lỗi trả
   *   thành JSON tự dựng (Codex vòng 1, điểm 7: `writeHead` chưa đẩy byte nào xuống socket).
   * - Trần 1 MiB mỗi sự kiện tính theo BYTE, kiểm trước khi phân tích (điểm 8).
   * - Hết luồng mà chưa có `[DONE]` và còn lựa chọn mở: luồng bị cắt, trả sự kiện lỗi, không ghi ok (điểm 9).
   */
  private async chuyenLuong(r: Response, u: UngVien, modelKhach: string, ctl: AbortController, lyDo: () => string | null, res: http.ServerResponse, hetGio: ReturnType<typeof setTimeout>) {
    const luot = new DungLuot(this.che, modelKhach, this.now)
    let daGuiHeader = false
    const batDau = () => {
      if (daGuiHeader) return
      this.huyHen(hetGio)
      this.dauHeader(res, 200, 'text/event-stream; charset=utf-8', u.key.nha)
      daGuiHeader = true
    }
    const gui = (o: unknown) => {
      batDau()
      res.write(`data: ${JSON.stringify(o)}\n\n`)
    }
    const ket = () => {
      batDau()
      const cuoi = luot.chunkXaCuoi()
      if (cuoi) gui(cuoi)
      res.end('data: [DONE]\n\n')
      this.ghi('ok')
      this.xongHopLe(u)
    }
    const guiLoi = (ma: string) => {
      // Chưa gửi byte nào: trả lỗi JSON tự dựng qua đường lỗi chung (không gọi thêm lần nào: đã có 2xx).
      if (!daGuiHeader) throw new LoiLuot(ma, u.key.nha)
      if (!res.writableEnded && !res.destroyed) {
        res.write(`data: ${JSON.stringify({ error: { code: ma, nha: u.key.nha, thu_lai_sau: null } })}\n\n`)
        res.end()
      }
      this.ghi(ma)
    }
    const reader = r.body?.getReader()
    if (!reader) return guiLoi('nha_tra_sai_dinh_dang')
    let dem: Buffer = Buffer.alloc(0)
    const ranhGioi = (b: Buffer): { i: number; n: number } | null => {
      const a = b.indexOf('\n\n')
      const c = b.indexOf('\r\n\r\n')
      if (a < 0 && c < 0) return null
      if (c >= 0 && (a < 0 || c < a)) return { i: c, n: 4 }
      return { i: a, n: 2 }
    }
    try {
      for (;;) {
        let doc: ReadableStreamReadResult<Uint8Array>
        const hetIm = this.henGio(() => ctl.abort('im_lang'), this.cfg.hanImLangMs)
        try {
          doc = await reader.read()
        } catch {
          if (ctl.signal.aborted && lyDo() === 'khach_ngat') return
          return guiLoi('khong_ro_ket_qua')
        } finally {
          this.huyHen(hetIm)
        }
        if (doc.done) break
        dem = Buffer.concat([dem, Buffer.from(doc.value.buffer, doc.value.byteOffset, doc.value.byteLength)])
        for (;;) {
          const rg = ranhGioi(dem)
          if (!rg) break
          if (rg.i > SU_KIEN_TOI_DA) return guiLoi('nha_tra_sai_dinh_dang')
          const suKien = dem.subarray(0, rg.i).toString('utf8')
          dem = dem.subarray(rg.i + rg.n)
          const kq = this.motSuKien(suKien, luot, gui)
          if (kq === 'xong') return ket()
          if (kq) return guiLoi(kq)
        }
        if (dem.length > SU_KIEN_TOI_DA) return guiLoi('nha_tra_sai_dinh_dang')
      }
      // Hết luồng không có [DONE].
      if (dem.length) {
        if (dem.length > SU_KIEN_TOI_DA) return guiLoi('nha_tra_sai_dinh_dang')
        const kq = this.motSuKien(dem.toString('utf8'), luot, gui)
        if (kq === 'xong') return ket()
        if (kq) return guiLoi(kq)
      }
      if (luot.chuaXong) return guiLoi('khong_ro_ket_qua')
      ket()
    } finally {
      try {
        await reader.cancel()
      } catch {}
    }
  }

  /** Một sự kiện SSE: null nếu đã gửi; 'xong' nếu [DONE]; mã lỗi nếu phải thay bằng sự kiện lỗi. */
  private motSuKien(suKien: string, luot: DungLuot, gui: (o: unknown) => void): null | 'xong' | string {
    const data: string[] = []
    for (const dong of suKien.split(/\r?\n/)) {
      if (dong.startsWith('data:')) data.push(dong.slice(5).replace(/^ /, ''))
      // event:, id:, retry:, chú thích ':' của nhà cung cấp: bỏ.
    }
    if (!data.length) return null
    const s = data.join('\n')
    if (s.trim() === '[DONE]') return 'xong'
    let o: unknown
    try {
      o = JSON.parse(s)
    } catch {
      return 'nha_tra_sai_dinh_dang'
    }
    if (typeof o === 'object' && o !== null && 'error' in o) return 'nha_5xx'
    try {
      gui(luot.dungLai(o, 'chunk'))
    } catch {
      return 'nha_tra_sai_dinh_dang'
    }
    return null
  }

  // ---------- cho bảng ----------

  /** So đúng từng model đang bật vì cặp đã tắt vẫn có thể còn hạn nghỉ. Đỏ chỉ khi model nào cũng vừa đòi tiền VÀ
   *  còn đang nghỉ. */
  hetMoiModel402(id: string, nha: IdNha): boolean {
    const ds = this.tt402(id, nha)
    return ds.length > 0 && ds.every((m) => m.doiTien && m.nghi)
  }

  /** Chưa tới mức đỏ nhưng không model nào chắc gọi được: mỗi model hoặc còn nghỉ vì 402, hoặc từng đòi tiền mà chưa
   *  thử lại. */
  choModel402(id: string, nha: IdNha): boolean {
    const ds = this.tt402(id, nha)
    return !this.hetMoiModel402(id, nha) && ds.length > 0 && ds.every((m) => m.doiTien || m.nghi)
  }

  /** Giờ sớm nhất có model đang bật gọi lại được; null: có model đã hết nghỉ, thử được ngay (hay không model nào bật). */
  den402(id: string, nha: IdNha): number | null {
    const ds = this.tt402(id, nha)
    return ds.length > 0 && ds.every((m) => m.nghi) ? Math.min(...ds.map((m) => m.nghi)) : null
  }

  /** `nghi`: giờ hết nghỉ vì 402, 0 là không nghỉ. */
  private tt402(id: string, nha: IdNha): { doiTien: boolean; nghi: number }[] {
    return [...this.nguon.models()].flatMap((dich) => {
      const d = tachDich(dich)
      if (d?.nha !== nha) return []
      const k = `p:${id}|${d.model}`
      return [{ doiTien: (this.dot.get(k)?.nha_402?.lan ?? 0) > 0, nghi: this.nghiLoi(k, 'nha_402') }]
    })
  }

  /** Tình trạng một key cho bảng (chỉ số và mã). */
  tinhTrangKey(key: KeyCong): {
    phanTram: number | null
    so429: number
    luot: number
    maLoi: string | null
    nghiDen: number | null
    cham90: boolean
    daDuoc?: boolean
    /** Đang nghỉ cả key vì lỗi nào (`key_hong`, `nha_402`); null: không (hay nghỉ vì hạn mức). */
    nghiVi: string | null
    /** Model riêng đang nghỉ vì bị cấm với key này: chỉ SỐ LƯỢNG và giờ dùng lại sớm nhất (tên model là chữ tự nhập,
     *  không đưa thêm ra bảng). */
    nghiModel: { so: number; den: number } | null
    nghiModel402: { so: number; den: number } | null
  } {
    this.sangNgay()
    const t = this.tk(key.id)
    const now = this.now()
    const conHieuLuc = this.hanMucCua(key).filter((c) => c.datLaiLuc > now)
    let pt = phanTramDung(conHieuLuc)
    if (key.gioiHanNgay) {
      const p2 = Math.floor((t.luot * 100) / key.gioiHanNgay)
      pt = pt === null ? p2 : Math.max(pt, p2)
    }
    const den = this.hetNghiLuc({ key, model: '', dich: '' })
    // Chuỗi đã đếm lại (lan = 0: lượt khác vừa gọi được) mà hạn còn chạy: không báo «key sai» (cùng phân loại với cổng).
    const nghiVi = this.phanLoaiTuChoi(`k:${key.id}`)?.ma ?? null
    const dau = `p:${key.id}|`
    const dem = (ma: LyDoKey) => {
      let so = 0
      let den = Infinity
      for (const k of this.dot.keys()) {
        if (!k.startsWith(dau)) continue
        const han = this.nghiLoi(k, ma)
        if (han > 0) {
          so++
          den = Math.min(den, han)
        }
      }
      return so ? { so, den } : null
    }
    return { phanTram: pt, so429: t.so429, luot: t.luot, maLoi: t.maLoi, nghiDen: den || null, cham90: pt !== null && pt >= 90, nghiVi, nghiModel: dem('key_hong'), nghiModel402: dem('nha_402'), daDuoc: !!t.daDuoc }
  }

  /** Bản lưu theo lô vào storage: chỉ số, mã và giờ. */
  xuat(): TrangThaiLuu {
    const o: TrangThaiLuu = JSON.parse(JSON.stringify(this.st))
    const cuaKeyBo = (k: string) => [...this.daBo].some((id) => k === `k:${id}` || k.startsWith(`p:${id}|`))
    for (const id of this.daBo) delete o.keys[id]
    for (const k of Object.keys(o.nghi)) if (cuaKeyBo(k)) delete o.nghi[k]
    o.lanLoi = {}
    // MỘT lần đọc đồng hồ cho cả bản lưu: kẹp, đổi sang giờ lưu và phần còn lại cùng một mốc.
    const g = this.gio()
    const now = this.now()
    const kl = this.docKd()
    for (const [k, theoLyDo] of this.dot)
      for (const ma of cuaKeyBo(k) ? [] : LY_DO_KEY) {
        const c = theoLyDo[ma]
        if (!this.conChuoi(c, g)) continue
        // Kẹp hạn với CÙNG mốc đọc đồng hồ trước khi đổi sang giờ lưu (cả khi lan > 0).
        const den = this.kepHan(c, g)
        const ra: ChuoiLuu = { lan: c.lan, den: this.gioTu(den, g, now) }
        const con = den - g
        // Đợt đã hết vẫn ghi `con: 0`: lúc nạp không rơi về cách tính theo giờ hệ thống của bản lưu cũ (giờ lùi sẽ làm sống lại).
        if (con > 0 && c.goc) Object.assign(ra, { dai: c.goc.dai, kd: c.goc.kd, g: c.goc.g, con: Math.min(con, c.goc.dai), kl, gl: now })
        else if (con <= 0) ra.con = 0
        ;(o.lanLoi[k] ??= {})[ma] = ra
      }
    return o
  }

  nap(v: unknown): void {
    if (!v || typeof v !== 'object') return
    const o = v as Partial<TrangThaiLuu>
    if (typeof o.ngay !== 'string' || typeof o.tong !== 'number') return
    const so = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) && x >= 0 ? x : 0)
    const st: TrangThaiLuu = { ngay: o.ngay, tong: so(o.tong), theoNha: {}, keys: {}, nghi: {} }
    for (const [k, n] of Object.entries(o.theoNha ?? {})) st.theoNha[k] = so(n)
    for (const [k, t] of Object.entries(o.keys ?? {}))
      if (t && typeof t === 'object')
        st.keys[k] = {
          luot: so(t.luot),
          so429: so(t.so429),
          maLoi: typeof t.maLoi === 'string' && /^[a-z0-9_]{1,32}$/.test(t.maLoi) ? t.maLoi : null,
          nghiDen: so(t.nghiDen),
          hanMuc: Array.isArray(t.hanMuc)
            ? t.hanMuc
                .filter((c) => c && typeof c.ten === 'string' && /^[a-z-]{1,24}$/.test(c.ten))
                .map((c) => ({ ten: c.ten, limit: so(c.limit), remaining: so(c.remaining), datLaiLuc: so(c.datLaiLuc) }))
            : []
        }
    const docCuaSo = (x: unknown): CuaSo[] =>
      Array.isArray(x)
        ? x.filter((c) => c && typeof c.ten === 'string' && /^[a-z-]{1,24}$/.test(c.ten)).map((c) => ({ ten: c.ten, limit: so(c.limit), remaining: so(c.remaining), datLaiLuc: so(c.datLaiLuc) }))
        : []
    st.hanMucNhom = {}
    for (const [k, v] of Object.entries(o.hanMucNhom ?? {})) if (/^n:[a-z]+:[A-Za-z0-9_.-]{1,40}$/.test(k)) st.hanMucNhom[k] = docCuaSo(v)
    // Phần còn lại của hạn «bị từ chối» tính theo giờ hệ thống lúc nạp, không quá trần (đồng hồ lùi giữa hai phiên; bản
    // lưu trước 19/12/2026 cho key nghỉ 24 giờ).
    const sangMono = (den: unknown) => this.gio() + Math.min(so(den) - this.now(), NGHI_LOI_KEY_TRAN_MS)
    // Chỉ nhận khóa đúng dạng khóa nghỉ: khóa lạ như `__proto__` từ storage hỏng sẽ ghi thẳng vào `Object.prototype`.
    const laKhoaNghi = (k: string) => /^(k|p|n|np):/.test(k)
    const dot = new Map<string, ChuoiKhoa>()
    const chuoiCua = (k: string, ma: LyDoKey): ChuoiLoi => {
      let theoLyDo = dot.get(k)
      if (!theoLyDo) dot.set(k, (theoLyDo = {}))
      return (theoLyDo[ma] ??= { lan: 0, den: 0 })
    }
    /** Quy tắc thời gian khi nạp (mô tả trong PR #9): thời gian đã trôi `t` kể từ mốc gốc, còn lại = kẹp(dai − t, 0, dai). */
    const kdNay = this.docKd()
    const gNay = this.now()
    const napGoc = (x: Partial<ChuoiLuu>): { con: number; goc: MocGoc } => {
      // Bảng trạng thái đầy đủ: cong-cu/bang-trang-thai-thoi-gian.md (mỗi nhánh dưới đây ghi số ô).
      const dai = Math.min(so(x.dai), NGHI_LOI_KEY_TRAN_MS)
      const g0 = so(x.g)
      const kd0 = typeof x.kd === 'number' && Number.isFinite(x.kd) && x.kd >= 0 ? x.kd : null
      const coCon = typeof x.con === 'number' && Number.isFinite(x.con)
      // Thời gian đã trôi từ mốc gốc tới lúc lưu, đo bằng đồng hồ trong phiên (không theo giờ hệ thống).
      const daLuu = coCon ? dai - Math.min(dai, Math.max(0, x.con as number)) : 0
      // Mốc lưu `{ kl, gl }` (uptime và giờ hệ thống lúc lưu). `gl` dùng khi có `con`. `kl` chỉ nhận khi KIỂM CHÉO với
      // `daLuu`: cùng phiên máy, uptime từ mốc gốc tới lúc lưu không vượt thời gian cổng đã đếm (KHÔNG cộng ε: kl được nhận
      // thì cùng phiên không thể rơi vào nhánh khởi động lại; kl đúng mà bị loại chỉ làm nhận ra khởi động lại kém đi).
      const glHop = coCon && typeof x.gl === 'number' && Number.isFinite(x.gl)
      const klSo = typeof x.kl === 'number' && Number.isFinite(x.kl) && x.kl >= 0 ? x.kl : null
      const klHop = coCon && glHop && kd0 !== null && klSo !== null && klSo >= kd0 && klSo - kd0 <= daLuu
      // Cặp mốc để nhận ra khởi động lại và «theo giờ» (luôn cùng một lần đọc).
      const [klD, glD] = klHop ? [klSo as number, x.gl as number] : [kd0, g0]
      // Uptime suy từ giờ hệ thống (macOS nếu không chỉnh mốc): giờ lùi SAU mốc kéo nó lùi ĐÚNG bằng bước lùi — không phải
      // khởi động lại máy, không lấy nó làm «thời gian máy đã chạy lại» (ô 25–26).
      const theoGio = klD !== null && kdNay !== null && gNay < glD && Math.abs(kdNay - klD - (gNay - glD)) <= DUNG_SAI_KD_MS
      const khoiDongLai = klD !== null && kdNay !== null && kdNay < klD - DUNG_SAI_KD_MS && !theoGio
      /** Hai cận dưới của thời gian thật, mỗi cái đúng theo một giả thiết: giờ không đổi SAU lưu / từ MỐC GỐC. Lấy min:
       *  chỉ ngắn hơn thật khi giờ tiến ở cả hai đoạn; ≥ daLuu nên không dài hơn lúc lưu (ô 9–14, 33–37). */
      const theoLuu = (sauLuu: number) => Math.min(daLuu + Math.max(0, sauLuu, gNay - (x.gl as number)), Math.max(sauLuu, gNay - g0, daLuu))
      let t: number
      let mocMoi = false
      if (kdNay !== null && khoiDongLai) {
        // N1: chắc chắn đã khởi động lại máy (thời gian sau lưu ≥ uptime mới). Lập mốc mới.
        t = glHop ? theoLuu(kdNay) : Math.max(kdNay, gNay - g0, coCon ? daLuu : 0) // thiếu gl: bản lưu trước vòng 5 (ô 16–19)
        mocMoi = true
      } else if (kd0 === null && kdNay !== null && glHop && klSo !== null && kdNay >= klSo - DUNG_SAI_KD_MS) {
        // kd0 lỗi lúc đặt, uptime đọc được lúc lưu và lúc nạp, cùng phiên: đo từ lúc lưu bằng uptime (ô 31). Lập mốc mới.
        t = daLuu + Math.max(0, kdNay - klSo)
        mocMoi = true
      } else if (kd0 === null || kdNay === null) {
        // N3: không có uptime (ô 28–31b, 41). Cận theo lúc lưu chỉ khi lúc lưu đọc được uptime: phiên không có uptime thì
        // `daLuu` không tính được lúc ngủ (macOS/Linux), chỉ còn giờ hệ thống từ mốc gốc. Lập mốc mới khi uptime nay đọc được.
        t = glHop && klSo !== null ? theoLuu(0) : Math.max(0, gNay - g0, coCon ? daLuu : 0)
        mocMoi = kdNay !== null
      } else {
        // N2: cùng phiên máy (gồm mơ hồ: khởi động lại mà uptime mới ≥ klD − ε; và «theo giờ»). Thời lượng thật từ mốc gốc,
        // gồm cả ngủ; đổi giờ không ảnh hưởng; không vượt thời gian thật nên không gửi sớm. Sàn: không dài hơn lúc lưu, TRỪ
        // khi CHẮC cùng phiên (uptime không lùi so với lúc lưu, không «theo giờ») và chênh ≤ ε — sai số làm tròn của phần
        // ngủ đo trong phiên (uptime bước 1 s): tin phép đo từ CÙNG mốc để phần sớm không dồn (B3, B4). Giữ mốc gốc.
        t = Math.max(0, kdNay - kd0)
        const chacCungPhien = kdNay >= klD! && !theoGio
        if (coCon && !(chacCungPhien && daLuu - t <= DUNG_SAI_KD_MS)) t = Math.max(t, daLuu)
      }
      const con = Math.max(0, dai - t) // mọi nhánh cho t ≥ 0, nên con ≤ dai
      // Mốc gốc BẤT BIẾN khi cùng phiên: mỗi lần nạp đo lại từ CÙNG mốc nên sai số làm tròn của uptime không dồn.
      return { con, goc: mocMoi && kdNay !== null ? { dai: con, kd: kdNay, g: gNay } : { dai, kd: kd0, g: g0 } }
    }
    /** Chuỗi nạp theo quy tắc mới (có `con`/mốc gốc): hạn kiểu cũ trong `nghi` không được đè. */
    const theoMoc = new Set<ChuoiLoi>()
    const napChuoi = (k: string, ma: LyDoKey, c: unknown) => {
      if (!c || typeof c !== 'object') return
      const x = c as Partial<ChuoiLuu>
      const ch = chuoiCua(k, ma)
      ch.lan = Math.floor(so(x.lan))
      if (typeof x.con === 'number' || (typeof x.dai === 'number' && typeof x.g === 'number')) {
        theoMoc.add(ch)
        const { con, goc } = napGoc(x)
        ch.den = this.gio() + con
        if (con > 0) ch.goc = goc
      } else ch.den = sangMono(x.den)
    }
    /** Lý do của chuỗi dạng bản thử 06635c7 (đếm chung 401/402/403): `nghi` cùng khóa chỉ có MỘT lý do xác thực thì
     *  là lý do đó; có cả hai thì lý do có hạn trùng hạn của chuỗi. Không đủ thông tin (không có, hay hai hạn đều trùng
     *  hoặc đều lệch) → `key_hong` như bản thử đó hiển thị. */
    const lyDoBanThu = (k: string, den: unknown): LyDoKey => {
      const n = (o.nghi as Record<string, unknown> | undefined)?.[k]
      if (!n || typeof n !== 'object') return 'key_hong'
      const cu = n as { den?: unknown; ma?: unknown }
      const tat: [string, unknown][] = typeof cu.ma === 'string' ? [[cu.ma, cu.den]] : Object.entries(n)
      const ds = tat.filter((x): x is [LyDoKey, unknown] => laLyDoKey(x[0]))
      if (ds.length === 1) return ds[0][0]
      const trung = ds.filter(([, d]) => so(d) === so(den))
      return trung.length === 1 ? trung[0][0] : 'key_hong'
    }
    for (const [k, theoLyDo] of Object.entries(o.lanLoi ?? {})) {
      if (!laKhoaNghi(k) || !theoLyDo || typeof theoLyDo !== 'object') continue
      // Dạng của bản thử trước đó `{ lan, den }` (chưa tách lý do): gắn bậc cho lý do suy được từ `nghi` cùng khóa.
      if (typeof (theoLyDo as Partial<ChuoiLoi>).lan === 'number') napChuoi(k, lyDoBanThu(k, (theoLyDo as Partial<ChuoiLoi>).den), theoLyDo)
      else for (const ma of LY_DO_KEY) napChuoi(k, ma, theoLyDo[ma])
    }
    for (const [k, n] of Object.entries((o.nghi ?? {}) as Record<string, unknown>)) {
      if (!laKhoaNghi(k) || !n || typeof n !== 'object') continue
      const cu = n as { den?: unknown; ma?: unknown }
      // Bản lưu cũ: một hạn một mã `{ den, ma }`.
      const ds: [string, unknown][] = typeof cu.ma === 'string' ? [[cu.ma, cu.den]] : Object.entries(n) // dạng nghi
      for (const [ma, den] of ds) {
        if (!/^[a-z0-9_]{1,32}$/.test(ma) || !so(den)) continue
        // Bản lưu cũ để hạn «bị từ chối» trong `nghi` (chưa đếm bậc): tính là đã lỗi một lần.
        if (laLyDoKey(ma)) {
          const c = chuoiCua(k, ma)
          if (theoMoc.has(c)) continue
          const d = sangMono(den)
          // Hạn cũ dài hơn: mốc gốc (nếu có) không còn đúng, đặt lại ở cuối `nap`.
          if (d > c.den) [c.den, c.goc] = [d, undefined]
          // Hạn cũ còn chạy thì tính là đã lỗi một lần; đã hết thì không giữ bậc.
          if (c.den > this.gio()) c.lan = Math.max(c.lan, 1)
        } else (st.nghi[k] ??= {})[ma] = so(den)
      }
    }
    const g = this.gio()
    for (const theoLyDo of dot.values())
      for (const c of Object.values(theoLyDo))
        if (c.den > g) {
          c.dai = c.den - g
          // Bản lưu cũ (chỉ có `den`): đặt mốc gốc mới lúc nạp.
          c.goc ??= { dai: c.dai, kd: kdNay, g: gNay }
        }
    this.st = st
    this.dot = dot
  }
  /** Xóa trạng thái của key đã xóa. */
  /** Key đã xóa: lượt còn bay về sau không dựng lại trạng thái cho chúng trong bản lưu (phản biện Opus lần 4, NHẸ). */
  private daBo = new Set<string>()
  boKey(id: string): void {
    this.daBo.add(id)
    delete this.st.keys[id]
    const cuaKey = (k: string) => k === `k:${id}` || k.startsWith(`p:${id}|`)
    for (const k of Object.keys(this.st.nghi)) if (cuaKey(k)) delete this.st.nghi[k]
    for (const k of [...this.dot.keys()]) if (cuaKey(k)) this.dot.delete(k)
  }
}

/**
 * Bảng route. MỌI route chạy sau `kiemCua` (Bearer bắt buộc, không ngoại lệ, không có route `xac-thuc`).
 * Phép kiểm tĩnh đọc bảng này.
 */
const ROUTES: Record<string, (c: Cong, req: http.IncomingMessage, res: http.ServerResponse) => Promise<void> | void> = {
  'GET /v1/models': (c, req, res) => {
    req.resume()
    c.dsModel(res)
  },
  'POST /v1/chat/completions': (c, req, res) => c.chat(req, res)
}
