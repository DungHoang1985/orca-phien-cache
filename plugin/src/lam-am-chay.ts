// Chạy làm ấm (nối luật `keHoach` vào worker), có các lớp an toàn theo phản biện GĐ5a:
//  1. tin làm ấm TỰ MANG lời dặn (lam-am.ts TIN_LAM_AM), nên không cần dò xem phiên đã nạp dòng quy tắc
//     `[phien-cache]` chưa (anh Dũng bỏ cách dò ngày 19/12/2026: dò qua tệp/nhật ký 3 hãng vá không kín);
//  2. hỏi lại trạng thái agent NGAY TRƯỚC khi gửi (không dựa vào số đã đọc từ trước), và id chat định
//     gửi phải vẫn đang chứa đúng phiên này (không gửi nhầm sang phiên khác dùng lại id chat);
//  3. kiểm lại sau khi gửi: agent chuyển sang chờ anh / chờ duyệt thì tự tắt làm ấm phiên đó.
// Lịch sử gửi và cờ bật/tắt lưu trong storage (worker khởi động lại không mất). Nhật ký chỉ ghi
// giờ, tên workspace và mã; không ghi nội dung.
// Khóa tổng: `mo` (= LAM_AM_MO) false thì KHÔNG BAO GIỜ gửi, chỉ ghi "đến lượt nhưng đang khóa".
import { keHoach, lich, LOAI_DUOC_MO, TIN_LAM_AM, type BuocLamAm, type TrangThai } from './lam-am'
import type { CongTac } from './protocol'

export const KHOA_LAM_AM = 'lamAm.phien'
export const KHOA_ID_ORCA = 'lamAm.idOrca'
/** Chiều ngược: id chat Orca → phiên (sessionId) GẦN NHẤT thấy trong id chat đó. */
export const KHOA_PHIEN_CUA_ID = 'lamAm.phienCuaId'
export const KIEM_SAU_GUI_MS = 30_000
/** Số mục tối đa giữ trong mỗi bảng id (cắt mục cũ nhất). */
export const SO_ID_TOI_DA = 300
export const LY_DO_CHUYEN_PHIEN = 'chat này đã chuyển sang phiên khác'
export const LY_DO_THIEU_ID = 'chưa biết id chat của phiên này (chờ phiên có hoạt động mới trong chat)'
/** Câu sẽ gửi (hiện trên bảng cho anh thấy). */
export const CAU_GUI = TIN_LAM_AM

export type TrangLamAm = {
  bat: boolean
  daGui: number[]
  batLuc?: number
  tatLyDo?: string
  tatLuc?: number
  /** Kết quả lần gửi gần nhất: giờ và ok / mã lỗi. */
  cuoi?: { luc: number; ok: boolean; ma?: string }
}

export type DuLieuPhien = {
  agent: string
  trangThai: TrangThai
  doiLuc: number
  workspaceId: string
  tenWs: string
  buoc: BuocLamAm[]
  cacheKind?: string
  ttl?: '5m' | '1h'
  /** Phiên điều phối (đã tự giao việc cho worker): không bao giờ làm ấm. */
  dieuPhoi?: boolean
  /** Chưa quét xong cả tệp tìm lệnh giao việc: chưa biết có phải điều phối không, chưa gửi. */
  chuaRoDieuPhoi?: boolean
  /** Lượt cuối bị dừng giữa việc: không làm ấm (tin làm ấm có thể làm agent làm tiếp việc dở). */
  dungGiua?: boolean
}

export type PhuThuoc = {
  mo: boolean
  now: () => number
  kho: { get(k: string): Promise<unknown>; set(k: string, v: unknown): Promise<void> }
  duLieu: (sessionId: string) => DuLieuPhien | null
  /** Trạng thái agent hỏi mới từ Orca ngay lúc này (agents.list). */
  trangThaiMoi: (workspaceId: string, sessionId: string) => Promise<TrangThai | null>
  gui: (idOrca: string) => Promise<{ ok: boolean; ma?: string }>
  hen: (fn: () => void, ms: number) => void
  log: (s: string) => void
}

export class LamAm {
  private daBaoKhoa = new Set<string>()
  private daBaoThieuId = new Set<string>()
  private dangChay = false

  constructor(private p: PhuThuoc) {}

  async trang(): Promise<Record<string, TrangLamAm>> {
    return ((await this.p.kho.get(KHOA_LAM_AM)) as Record<string, TrangLamAm> | null) ?? {}
  }

  /**
   * Sửa đúng một phiên: đọc lại storage ngay lúc ghi, chỉ đổi khóa của phiên đó. Không ghi đè cả
   * bảng bằng bản sao cũ (phản biện: anh bấm tắt đúng lúc đang xét thì lệnh tắt bị mất).
   */
  private async sua(sid: string, f: (tt: TrangLamAm) => TrangLamAm): Promise<TrangLamAm> {
    const t = await this.trang()
    t[sid] = f(t[sid] ?? { bat: false, daGui: [] })
    // Storage của Orca chỉ nhận JSON thuần: trường `undefined` bị từ chối (invalid_params). Lỗi
    // này chỉ lộ ra khi thử trên plugin thật ngày 15/12/2026; storage giả nay cũng từ chối.
    await this.p.kho.set(KHOA_LAM_AM, JSON.parse(JSON.stringify(t)))
    return t[sid]
  }

  /**
   * Mọi lần đọc-sửa-ghi hai bảng id đi tuần tự: sự kiện đến chồng nhau mà ghi song song thì bản cũ
   * ghi đè bản mới (phản biện 19/12/2026: mục «chat X → phiên cũ» sống lại, gửi nhầm phiên).
   */
  private hangId: Promise<unknown> = Promise.resolve()
  private noiTiep<T>(f: () => Promise<T>): Promise<T> {
    const p = this.hangId.then(f)
    this.hangId = p.catch(() => {})
    return p
  }

  private async bang(k: string): Promise<Record<string, string>> {
    return ((await this.p.kho.get(k)) as Record<string, string> | null) ?? {}
  }

  /** Ghi `k: v` lên cuối bảng (phần cắt bớt 300 mục giữ mục mới thấy, không cắt mục đang dùng). */
  private async ghiCuoi(bang: string, k: string, v: string): Promise<void> {
    const m = await this.bang(bang)
    const keys = Object.keys(m)
    if (m[k] === v && keys[keys.length - 1] === k) return
    delete m[k]
    m[k] = v
    await this.p.kho.set(bang, Object.fromEntries(Object.entries(m).slice(-SO_ID_TOI_DA)))
  }

  /** Nhớ id Orca (để gửi bằng `orca agent send`) của một phiên, lấy từ paneKey của sự kiện. */
  nhoIdOrca(sessionId: string, idOrca: string): Promise<void> {
    return this.noiTiep(async () => {
      await this.ghiCuoi(KHOA_ID_ORCA, sessionId, idOrca)
      // Chiều ngược: id chat này nay chứa phiên nào (một chat có thể chuyển sang phiên mới, vd. /clear).
      await this.ghiCuoi(KHOA_PHIEN_CUA_ID, idOrca, sessionId)
    })
  }

  /**
   * Phiên báo sự kiện từ một pane KHÔNG phải chat (vd. resume trong terminal): quên id chat cũ,
   * để không gửi vào chat cũ (nay có thể chứa phiên khác).
   */
  quenIdOrca(sessionId: string): Promise<void> {
    return this.noiTiep(async () => {
      const m = await this.bang(KHOA_ID_ORCA)
      const cu = m[sessionId]
      if (cu === undefined) return
      delete m[sessionId]
      await this.p.kho.set(KHOA_ID_ORCA, m)
      const n = await this.bang(KHOA_PHIEN_CUA_ID)
      if (n[cu] === sessionId) {
        delete n[cu]
        await this.p.kho.set(KHOA_PHIEN_CUA_ID, n)
      }
    })
  }

  /**
   * Id chat gửi được cho phiên: có id chat VÀ id chat đó vẫn đang chứa đúng phiên này. Một nguồn
   * cho lần gửi, bảng («lần gửi tới») và lối cho máy (không đưa id chat đã chuyển phiên ra ngoài).
   */
  async idGuiDuoc(sessionId: string): Promise<{ id: string | null; khac?: boolean }> {
    const idOrca = (await this.bang(KHOA_ID_ORCA))[sessionId]
    if (!idOrca) return { id: null }
    const phien = (await this.bang(KHOA_PHIEN_CUA_ID))[idOrca]
    if (phien === sessionId) return { id: idOrca }
    return { id: null, khac: !!phien }
  }

  /**
   * Lý do KHÔNG bật được làm ấm phiên này lúc này (null là bật được). Một nguồn cho cả lệnh bật
   * (`dat`) và công tắc trên bảng tổng (anh Dũng 16/12/2026: khóa thì hiện rõ lý do ngay cạnh).
   */
  async lyDoKhoa(sessionId: string): Promise<string | null> {
    if (!this.p.mo) return 'Làm ấm đang khóa: chờ anh Dũng duyệt kết quả GĐ5a.'
    const dl = this.p.duLieu(sessionId)
    if (dl && !LOAI_DUOC_MO.includes(dl.agent)) return `Làm ấm ${dl.agent} chưa mở.`
    if (!dl) return 'Chưa đọc được số liệu của phiên này.'
    if (dl.dieuPhoi) return 'Đây là phiên điều phối (đã giao việc cho worker): không làm ấm.'
    if (dl.chuaRoDieuPhoi) return 'Đang kiểm lịch sử phiên (có phải phiên điều phối không): thử lại sau ít phút.'
    return null
  }

  /** Bật/tắt làm ấm một phiên (từ bảng). Trả lý do nếu không bật được. Tắt thì luôn được. */
  async dat(sessionId: string, bat: boolean): Promise<{ ok: boolean; lyDo?: string }> {
    if (!bat) {
      await this.sua(sessionId, (tt) => ({ ...tt, bat: false }))
      return { ok: true }
    }
    const lyDo = await this.lyDoKhoa(sessionId)
    if (lyDo) return { ok: false, lyDo }
    await this.sua(sessionId, (tt) => ({ ...tt, bat: true, batLuc: this.p.now(), tatLyDo: undefined, tatLuc: undefined }))
    return { ok: true }
  }

  /** Xét mọi phiên đã bật; gọi ở mỗi chu kỳ của worker. */
  async xet(): Promise<void> {
    if (this.dangChay) return
    this.dangChay = true
    try {
      const t0 = await this.trang()
      for (const sid of Object.keys(t0)) {
        if (!t0[sid].bat) continue
        const dl = this.p.duLieu(sid)
        if (!dl) continue
        const now = this.p.now()
        const tt = t0[sid]
        const k = keHoach({ bat: true, agent: dl.agent, trangThai: dl.trangThai, doiLuc: dl.doiLuc, now, cacheKind: dl.cacheKind, ttl: dl.ttl, buoc: dl.buoc, daGui: tt.daGui, batLuc: tt.batLuc, dieuPhoi: dl.dieuPhoi, chuaRoDieuPhoi: dl.chuaRoDieuPhoi, dungGiua: dl.dungGiua })
        if (k.tat) {
          await this.sua(sid, (x) => ({ ...x, bat: false, tatLyDo: k.lyDo, tatLuc: now }))
          this.p.log(`[lamAm] tự tắt ${dl.tenWs}`)
          continue
        }
        if (!k.gui) continue
        if (!this.p.mo || !LOAI_DUOC_MO.includes(dl.agent)) {
          if (!this.daBaoKhoa.has(sid)) this.p.log(`[lamAm] đến lượt ${dl.tenWs} nhưng đang khóa`)
          this.daBaoKhoa.add(sid)
          continue
        }
        // Lớp 2: hỏi lại trạng thái ngay trước khi gửi (phiên đã đóng thì không còn trong danh bạ: không gửi).
        const moi = await this.p.trangThaiMoi(dl.workspaceId, sid)
        if (moi !== 'done') continue
        // Id chat phải vẫn đang chứa đúng phiên này: chat đã chuyển sang phiên khác thì gửi sẽ vào nhầm
        // phiên, nên tự tắt làm ấm phiên cũ. Chưa biết id chat (dữ liệu cũ, phiên đang ở terminal) thì
        // chờ sự kiện kế tiếp; ghi nhật ký một lần để không im lặng bỏ lỡ.
        const { id: idOrca, khac } = await this.idGuiDuoc(sid)
        if (idOrca) this.daBaoThieuId.delete(sid) // có lại id: lần thiếu sau vẫn được ghi nhật ký
        if (!idOrca) {
          if (khac) await this.sua(sid, (x) => ({ ...x, bat: false, tatLyDo: LY_DO_CHUYEN_PHIEN, tatLuc: now }))
          else if (!this.daBaoThieuId.has(sid)) this.p.log(`[lamAm] đến lượt ${dl.tenWs} nhưng chưa biết id chat của phiên`)
          this.daBaoThieuId.add(sid)
          continue
        }
        // Đọc lại công tắc ngay trước khi gửi: anh vừa tắt trong lúc đang xét thì không gửi.
        if (!(await this.trang())[sid]?.bat) continue
        // Ghi lần gửi TRƯỚC khi gửi: worker chết giữa chừng thì không gửi lặp.
        await this.sua(sid, (x) => ({ ...x, daGui: [...x.daGui, now].slice(-50) }))
        const r = await this.p.gui(idOrca)
        await this.sua(sid, (x) => ({ ...x, cuoi: { luc: now, ok: r.ok, ma: r.ma } }))
        this.p.log(`[lamAm] gửi ${dl.tenWs}: ${r.ok ? 'ok' : `loi ${r.ma ?? ''}`}`)
        // Lớp 3: kiểm lại sau khi gửi.
        this.p.hen(() => void this.kiemSauGui(sid, dl.workspaceId, dl.tenWs), KIEM_SAU_GUI_MS)
      }
    } finally {
      this.dangChay = false
    }
  }

  /**
   * Lần gửi tới (để hiện trên bảng): giờ, hoặc lý do sẽ KHÔNG gửi dù tới giờ (ví dụ ngữ cảnh nhỏ).
   * Thử trọn vòng 15/12/2026: bảng báo "lần tới 18:04" cho phiên Codex nhỏ mà không gửi, gây hiểu lầm.
   */
  lanToi(sid: string, tt: TrangLamAm | undefined): { luc?: number; lyDoKhong?: string } {
    if (!tt?.bat) return {}
    const dl = this.p.duLieu(sid)
    if (!dl) return { lyDoKhong: 'chưa đọc được phiên này' }
    const that = [...dl.buoc].reverse().find((b) => !b.lamAm)?.at
    if (that === undefined) return { lyDoKhong: 'chưa có tin thật' }
    const { moc } = lich(dl.agent)
    const n = tt.daGui.filter((g) => g > that).length
    if (n >= moc.length) return {}
    const luc = that + moc[n]
    // Thử luật ở đúng giờ đó, giả như agent đã xong lượt và cache còn: lý do tĩnh thì báo trước.
    const k = keHoach({ bat: true, agent: dl.agent, trangThai: 'done', doiLuc: 0, now: luc, cacheKind: 'low', ttl: dl.ttl, buoc: dl.buoc, daGui: tt.daGui, batLuc: tt.batLuc, dieuPhoi: dl.dieuPhoi, chuaRoDieuPhoi: dl.chuaRoDieuPhoi, dungGiua: dl.dungGiua })
    return k.gui ? { luc } : { lyDoKhong: k.lyDo }
  }

  /** Như `lanToi`, thêm điều kiện id chat gửi được (bảng không hứa giờ gửi khi sẽ không gửi). */
  async lanToiDu(sid: string, tt: TrangLamAm | undefined): Promise<{ luc?: number; lyDoKhong?: string }> {
    const r = this.lanToi(sid, tt)
    if (r.luc === undefined) return r
    const { id, khac } = await this.idGuiDuoc(sid)
    return id ? r : { lyDoKhong: khac ? LY_DO_CHUYEN_PHIEN : LY_DO_THIEU_ID }
  }

  /** Công tắc của một phiên cho bảng tổng và lối cho máy (một nguồn, có điều kiện id chat). */
  async congTac(sid: string, tt: TrangLamAm | undefined): Promise<CongTac> {
    const lt = await this.lanToiDu(sid, tt)
    return {
      bat: !!tt?.bat,
      khoaLyDo: await this.lyDoKhoa(sid),
      tatLyDo: tt?.bat ? null : (tt?.tatLyDo ?? null),
      lanToi: lt.luc ?? null,
      lyDoKhong: lt.lyDoKhong ?? null
    }
  }

  async kiemSauGui(sid: string, workspaceId: string, tenWs: string): Promise<void> {
    const tt = await this.p.trangThaiMoi(workspaceId, sid)
    if (tt === 'waiting' || tt === 'blocked') {
      await this.sua(sid, (x) => ({ ...x, bat: false, tatLyDo: `sau khi làm ấm, agent chuyển sang ${tt}`, tatLuc: this.p.now() }))
      this.p.log(`[lamAm] tự tắt ${tenWs}: agent ${tt} sau tin làm ấm`)
    }
  }
}
