// Chạy làm ấm (nối luật `keHoach` vào worker).
//  - Tin làm ấm TỰ MANG lời dặn (lam-am.ts TIN_LAM_AM): không dò quy tắc của phiên (anh Dũng bỏ 19/12/2026).
//  - MỘT CỔNG DUY NHẤT `guiNeuDuoc` quyết định gửi vào chat X cho phiên S (docs/PHUONG-AN-CHON-DICH-LAM-AM.md,
//    sau kiểm mù Neon 20/12/2026): xác minh ngay trước khi gửi bằng bảng id đã thấy trong lần chạy này, danh bạ
//    host và chính chat X; thiếu, không khớp hay lỗi thì KHÔNG gửi. Chỉ cổng này được gọi `p.gui`.
//  - Kiểm lại sau khi gửi: agent chuyển sang chờ anh / chờ duyệt thì tự tắt làm ấm phiên đó.
// Lịch sử gửi và cờ bật/tắt lưu trong storage (worker khởi động lại không mất). Nhật ký chỉ ghi
// giờ, tên workspace và mã; không ghi nội dung.
// Khóa tổng: `mo` (= LAM_AM_MO) false thì KHÔNG BAO GIỜ gửi, chỉ ghi "đến lượt nhưng đang khóa".
import { keHoach, lich, LOAI_DUOC_MO, TIN_LAM_AM, TRUOC_HAN, type BuocLamAm, type TrangThai } from './lam-am'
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
export const LY_DO_CHUA_XAC_MINH = 'chờ hoạt động mới của chat (bảng id từ lần chạy trước chưa xác minh)'
export const LY_DO_LOI_GHI = 'lỗi ghi bảng id (storage): chờ lần ghi thành công'
/** Hạn cho mỗi lời hỏi Orca ở cổng (danh bạ, chat). Hết hạn là không gửi. */
export const HAN_HOI_MS = 10_000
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
  /** Hạn cache chính xác do `prompt_cache.expires_at` báo (ms từ 1970), nếu có. */
  hetCacheLuc?: number
  /** Phiên điều phối (đã tự giao việc cho worker): không bao giờ làm ấm. */
  dieuPhoi?: boolean
  /** Chưa quét xong cả tệp tìm lệnh giao việc: chưa biết có phải điều phối không, chưa gửi. */
  chuaRoDieuPhoi?: boolean
  /** Lượt cuối bị dừng giữa việc: không làm ấm (tin làm ấm có thể làm agent làm tiếp việc dở). */
  dungGiua?: boolean
}

/** Một mục của `agents.list` (host API). */
export type MucDanhBa = { sessionId?: string | null; terminalId: string | null; state: TrangThai | string }
/** Kết quả `orca agent show <idChat> --json` (phần cổng dùng). */
export type XemChat = { kind?: string; places?: { state?: string }[] }

export type PhuThuoc = {
  mo: boolean
  now: () => number
  kho: { get(k: string): Promise<unknown>; set(k: string, v: unknown): Promise<void> }
  duLieu: (sessionId: string) => DuLieuPhien | null
  /** Danh bạ agent của workspace hỏi mới từ Orca (agents.list); lỗi thì null. */
  danhBa: (workspaceId: string) => Promise<MucDanhBa[] | null>
  /** Hỏi trực tiếp chat X (orca agent show); lỗi thì null. */
  xemChat: (idOrca: string) => Promise<XemChat | null>
  gui: (idOrca: string) => Promise<{ ok: boolean; ma?: string }>
  hen: (fn: () => void, ms: number) => void
  log: (s: string) => void
  /** Hạn mỗi lời hỏi Orca ở cổng (mặc định HAN_HOI_MS; phép thử đặt ngắn). */
  hanHoiMs?: number
}

/** Kiểm danh bạ cho phiên S: đúng MỘT mục, là chat (terminalId null), đang done. Null là đạt. */
export function loiDanhBa(ds: MucDanhBa[] | null, sid: string): string | null {
  if (!ds) return 'không hỏi được danh bạ agent'
  const khop = ds.filter((a) => a.sessionId === sid)
  if (khop.length === 0) return 'phiên không còn trong danh bạ (đã đóng?)'
  if (khop.length > 1) return 'phiên mở ở nhiều chỗ'
  if (khop[0].terminalId !== null) return 'phiên đang chạy trong terminal, không phải chat'
  if (khop[0].state !== 'done') return `agent đang ${khop[0].state}`
  return null
}

/** Kiểm chat X hỏi trực tiếp: là chat, đúng MỘT chỗ mở, chỗ đó done. Null là đạt. */
export function loiChat(x: XemChat | null): string | null {
  if (!x) return 'không hỏi được chat'
  if (x.kind !== 'chat') return 'id không phải chat'
  if (!Array.isArray(x.places) || x.places.length !== 1) return 'chat không mở đúng một chỗ'
  if (x.places[0]?.state !== 'done') return `chat đang ${x.places[0]?.state ?? '?'}`
  return null
}

/** Chờ tối đa `ms`; hết hạn hoặc lỗi thì null. */
async function hanGio<T>(p: Promise<T>, ms: number): Promise<T | null> {
  let h: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([p.catch(() => null), new Promise<null>((r) => (h = setTimeout(() => r(null), ms)))])
  } finally {
    if (h) clearTimeout(h)
  }
}

type Tinh = { id: string; doi: string } | { id: null; lyDo: string; khac?: boolean; tatDuoc?: boolean }

export class LamAm {
  private daBaoKhoa = new Set<string>()
  /** Lý do không gửi đã ghi nhật ký gần nhất của mỗi phiên (ghi mỗi lý do một lần). */
  private daBao = new Map<string, string>()
  private dangChay = false
  /** Cặp chat X → phiên S thấy bằng sự kiện của CHÍNH lần chạy worker này (bảng lưu bền chỉ để đề cử). */
  private daXacMinh = new Map<string, string>()
  /** Khóa `c:<chat>` / `s:<phiên>` có lần ghi bảng id lỗi: không tin tới khi ghi lại thành công khóa đó. */
  private khongTin = new Set<string>()
  /** Số đời theo từng khóa `c:` / `s:`: tăng khi bảng id đổi thật mục có khóa đó. */
  private doi = new Map<string, number>()

  constructor(private p: PhuThuoc) {}

  async trang(): Promise<Record<string, TrangLamAm>> {
    return ((await this.p.kho.get(KHOA_LAM_AM)) as Record<string, TrangLamAm> | null) ?? {}
  }

  /**
   * Hàng đợi bảng công tắc: mọi đọc-sửa-ghi `KHOA_LAM_AM` đi tuần tự (kiểm mù Neon 20/12/2026: hai lần sửa
   * chồng nhau làm mất lệnh tắt của anh). Không bao giờ chờ hàng đợi id (thứ tự lồng một chiều id → công tắc).
   */
  private hangTrang: Promise<unknown> = Promise.resolve()
  private quaHangTrang<T>(f: () => Promise<T>): Promise<T> {
    const p = this.hangTrang.then(f)
    this.hangTrang = p.catch(() => {})
    return p
  }

  /** Sửa đúng một phiên trong bảng công tắc (tuần tự, đọc lại ngay lúc ghi). */
  private sua(sid: string, f: (tt: TrangLamAm) => TrangLamAm): Promise<TrangLamAm> {
    return this.quaHangTrang(async () => {
      const t = await this.trang()
      t[sid] = f(t[sid] ?? { bat: false, daGui: [] })
      // Storage của Orca chỉ nhận JSON thuần: trường `undefined` bị từ chối (invalid_params, 15/12/2026).
      await this.p.kho.set(KHOA_LAM_AM, JSON.parse(JSON.stringify(t)))
      return t[sid]
    })
  }

  /**
   * Một thao tác: công tắc còn bật thì ghi lần gửi vào `daGui` TRƯỚC khi gọi `p.gui` và trả bản công tắc trước khi ghi
   * (để kiểm luật); tắt thì không ghi, trả null.
   * Ngữ nghĩa `daGui`: ghi mọi lượt đã thử gửi (chỉ hoàn tác nếu `lyDoLuat` chặn trước khi gọi `p.gui`); khi `p.gui` trả
   * lỗi/hết hạn vẫn giữ nguyên trong `daGui` (kết quả lưu ở `cuoi`) vì lệnh gửi có thể đã tới đích — không tự thử lại
   * trong cùng mốc để tránh gửi lặp.
   */
  private ghiNeuBat(sid: string, now: number): Promise<TrangLamAm | null> {
    return this.quaHangTrang(async () => {
      const t = await this.trang()
      const truoc = t[sid]
      if (!truoc?.bat) return null
      t[sid] = { ...truoc, daGui: [...truoc.daGui, now].slice(-50) }
      await this.p.kho.set(KHOA_LAM_AM, JSON.parse(JSON.stringify(t)))
      return truoc
    })
  }

  /**
   * Luật «được gửi» trên số liệu MỚI NHẤT của phiên (đồng bộ, không await): khóa tổng, loại agent, và toàn bộ
   * keHoach (trạng thái, giờ đổi trạng thái, điều phối, chưa rõ điều phối, dừng giữa việc, lịch, trần…). Null là được.
   * Xác nhận hẹp Neon 20/12/2026: số liệu đọc trước một lần chờ có thể đã cũ (sự kiện đổi trạng thái chen vào).
   */
  private lyDoLuat(sid: string, tt: TrangLamAm, now: number): string | null {
    if (!this.p.mo) return 'đang khóa'
    const dl = this.p.duLieu(sid)
    if (!dl) return 'chưa đọc được phiên này'
    if (!LOAI_DUOC_MO.includes(dl.agent)) return `làm ấm ${dl.agent} chưa mở`
    const k = keHoach({ bat: true, agent: dl.agent, trangThai: dl.trangThai, doiLuc: dl.doiLuc, now, cacheKind: dl.cacheKind, ttl: dl.ttl, hetCacheLuc: dl.hetCacheLuc, buoc: dl.buoc, daGui: tt.daGui, batLuc: tt.batLuc, dieuPhoi: dl.dieuPhoi, chuaRoDieuPhoi: dl.chuaRoDieuPhoi, dungGiua: dl.dungGiua })
    return k.gui ? null : (k.lyDo ?? 'luật không cho gửi')
  }

  /**
   * Hàng đợi bảng id: mọi đọc/ghi hai bảng id và pha A, C của cổng đi tuần tự. Hàm chạy bên trong KHÔNG được gọi
   * lại `noiTiep` (tự khóa): dùng các hàm `_` không xếp hàng.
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

  /** Đọc bảng id; lỗi storage thì ghi nhật ký mã lỗi (không nuốt im) và trả null để nơi gọi chặn kín. */
  private async docBang(k: string): Promise<Record<string, string> | null> {
    try {
      return await this.bang(k)
    } catch (e) {
      this.p.log(`[lamAm] loi doc bang id ${String((e as { code?: string })?.code ?? 'loi')}`)
      return null
    }
  }

  private tangDoi(...khoa: string[]): void {
    for (const k of khoa) this.doi.set(k, (this.doi.get(k) ?? 0) + 1)
  }

  private soDoi(x: string, s: string): string {
    return `${this.doi.get(`c:${x}`) ?? 0}|${this.doi.get(`s:${s}`) ?? 0}`
  }

  /** Ghi bảng id; lỗi storage thì đánh dấu không tin các khóa liên quan (không nuốt im), thành công thì gỡ đúng khóa đó. */
  private async ghiBang(khoa: string[], f: () => Promise<void>): Promise<boolean> {
    try {
      await f()
      for (const k of khoa) this.khongTin.delete(k)
      return true
    } catch (e) {
      for (const k of khoa) this.khongTin.add(k)
      this.p.log(`[lamAm] loi ghi bang id ${String((e as { code?: string })?.code ?? 'loi')}`)
      return false
    }
  }

  /** Đặt `k: v` lên cuối bảng (phần cắt 300 mục giữ mục mới thấy). Trả true nếu giá trị đổi thật. */
  private async ghiCuoi(bang: string, k: string, v: string): Promise<boolean> {
    const m = await this.bang(bang)
    const keys = Object.keys(m)
    const doi = m[k] !== v
    if (!doi && keys[keys.length - 1] === k) return false
    delete m[k]
    m[k] = v
    await this.p.kho.set(bang, Object.fromEntries(Object.entries(m).slice(-SO_ID_TOI_DA)))
    return doi
  }

  /** Sự kiện chat X báo phiên S: nhớ hai chiều (chiều ngược trước), dọn chiều ngược cũ của S, xác minh cặp. */
  nhoIdOrca(sessionId: string, idOrca: string): Promise<void> {
    const x = idOrca // đã chuẩn chữ thường ở idChat (một chỗ)
    return this.noiTiep(async () => {
      const xuoi = await this.docBang(KHOA_ID_ORCA)
      const nguoc = await this.docBang(KHOA_PHIEN_CUA_ID)
      const khoa = [`c:${x}`, `s:${sessionId}`]
      if (!xuoi || !nguoc) {
        for (const k of khoa) this.khongTin.add(k)
        this.daXacMinh.delete(x)
        this.tangDoi(...khoa)
        return
      }
      const cuCuaS = xuoi[sessionId]
      const cuCuaX = nguoc[x]
      if (cuCuaX !== undefined && cuCuaX !== sessionId) this.tangDoi(`s:${cuCuaX}`)
      const ok = await this.ghiBang(khoa, async () => {
        if (await this.ghiCuoi(KHOA_PHIEN_CUA_ID, x, sessionId)) this.tangDoi(...khoa)
        if (await this.ghiCuoi(KHOA_ID_ORCA, sessionId, x)) this.tangDoi(...khoa)
        // S đổi chat: bỏ chiều ngược cũ (rác chiếm chỗ trong 300 mục, kiểm mù Neon NHẸ).
        if (cuCuaS && cuCuaS !== x) {
          const n = await this.bang(KHOA_PHIEN_CUA_ID)
          if (n[cuCuaS] === sessionId) {
            delete n[cuCuaS]
            await this.p.kho.set(KHOA_PHIEN_CUA_ID, n)
          }
          if (this.daXacMinh.get(cuCuaS) === sessionId) this.daXacMinh.delete(cuCuaS)
          this.tangDoi(`c:${cuCuaS}`)
        }
      })
      if (ok) this.daXacMinh.set(x, sessionId)
      else this.daXacMinh.delete(x)
    })
  }

  /** Sự kiện chat X KHÔNG kèm phiên (vd. chat mới, /clear): chủ cũ của X không còn chắc, bỏ ở hai bảng. */
  xoaChat(idOrca: string): Promise<void> {
    const x = idOrca // đã chuẩn chữ thường ở idChat (một chỗ)
    return this.noiTiep(async () => {
      this.daXacMinh.delete(x)
      this.tangDoi(`c:${x}`)
      const nguoc = await this.docBang(KHOA_PHIEN_CUA_ID)
      if (!nguoc) {
        this.khongTin.add(`c:${x}`)
        return
      }
      const chu = nguoc[x]
      if (chu === undefined) return
      this.tangDoi(`s:${chu}`)
      await this.ghiBang([`c:${x}`, `s:${chu}`], async () => {
        delete nguoc[x]
        await this.p.kho.set(KHOA_PHIEN_CUA_ID, nguoc)
        const xuoi = await this.bang(KHOA_ID_ORCA)
        if (xuoi[chu] === x) {
          delete xuoi[chu]
          await this.p.kho.set(KHOA_ID_ORCA, xuoi)
        }
      })
    })
  }

  /**
   * Phiên báo sự kiện từ một pane KHÔNG phải chat (vd. resume trong terminal): quên id chat cũ,
   * để không gửi vào chat cũ (nay có thể chứa phiên khác).
   */
  quenIdOrca(sessionId: string): Promise<void> {
    return this.noiTiep(async () => {
      this.tangDoi(`s:${sessionId}`)
      const xuoi = await this.docBang(KHOA_ID_ORCA)
      if (!xuoi) {
        this.khongTin.add(`s:${sessionId}`)
        return
      }
      const cu = xuoi[sessionId]
      if (cu === undefined) return
      if (this.daXacMinh.get(cu) === sessionId) this.daXacMinh.delete(cu)
      this.tangDoi(`c:${cu}`)
      await this.ghiBang([`s:${sessionId}`, `c:${cu}`], async () => {
        delete xuoi[sessionId]
        await this.p.kho.set(KHOA_ID_ORCA, xuoi)
        const nguoc = await this.bang(KHOA_PHIEN_CUA_ID)
        if (nguoc[cu] === sessionId) {
          delete nguoc[cu]
          await this.p.kho.set(KHOA_PHIEN_CUA_ID, nguoc)
        }
      })
    })
  }

  /** Pha A của cổng (chỉ gọi bên trong hàng đợi id): đọc tĩnh, không gọi Orca. */
  private async _tinh(sid: string): Promise<Tinh> {
    const xuoi = await this.docBang(KHOA_ID_ORCA)
    const nguoc = await this.docBang(KHOA_PHIEN_CUA_ID)
    if (!xuoi || !nguoc) return { id: null, lyDo: LY_DO_LOI_GHI }
    const x = xuoi[sid]
    if (!x) return { id: null, lyDo: LY_DO_THIEU_ID }
    const chu = nguoc[x]
    if (chu !== sid) {
      if (!chu) return { id: null, lyDo: LY_DO_THIEU_ID }
      // Chỉ tự tắt khi chủ mới của X đã được xác minh trong lần chạy này; bảng cũ thì chỉ không gửi.
      return { id: null, lyDo: LY_DO_CHUYEN_PHIEN, khac: true, tatDuoc: this.daXacMinh.get(x) === chu }
    }
    if (this.khongTin.has(`c:${x}`) || this.khongTin.has(`s:${sid}`)) return { id: null, lyDo: LY_DO_LOI_GHI }
    if (this.daXacMinh.get(x) !== sid) return { id: null, lyDo: LY_DO_CHUA_XAC_MINH }
    return { id: x, doi: this.soDoi(x, sid) }
  }

  /**
   * Id chat gửi được theo phần tĩnh của cổng (pha A, tuần tự với lệnh ghi bảng). Cho bảng, «lần gửi tới» và lối
   * cho máy (nhận diện phiên). KHÔNG phải quyền gửi: chỉ `guiNeuDuoc` được gửi.
   */
  async idGuiDuoc(sessionId: string): Promise<{ id: string | null; khac?: boolean; lyDo?: string }> {
    const t = await this.noiTiep(() => this._tinh(sessionId))
    return t.id !== null ? { id: t.id } : { id: null, khac: t.khac, lyDo: t.lyDo }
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

  private bao(sid: string, tenWs: string, lyDo: string): void {
    if (this.daBao.get(sid) === lyDo) return
    this.daBao.set(sid, lyDo)
    this.p.log(`[lamAm] không gửi ${tenWs}: ${lyDo}`)
  }

  /**
   * CỔNG DUY NHẤT gửi tin làm ấm (docs/PHUONG-AN-CHON-DICH-LAM-AM.md). Pha A tĩnh (hàng đợi id), pha B hỏi Orca
   * (ngoài hàng đợi, có hạn giờ), pha C kiểm lại số đời và gửi (hàng đợi id). Mọi thiếu/lỗi/không khớp: không gửi.
   */
  private async guiNeuDuoc(sid: string, dl: DuLieuPhien): Promise<void> {
    const a = await this.noiTiep(() => this._tinh(sid))
    if (a.id === null) {
      if (a.tatDuoc) await this.sua(sid, (x) => ({ ...x, bat: false, tatLyDo: LY_DO_CHUYEN_PHIEN, tatLuc: this.p.now() }))
      this.bao(sid, dl.tenWs, a.lyDo)
      return
    }
    const x = a.id
    const han = this.p.hanHoiMs ?? HAN_HOI_MS
    const loiB = loiDanhBa(await hanGio(this.p.danhBa(dl.workspaceId), han), sid) ?? loiChat(await hanGio(this.p.xemChat(x), han))
    if (loiB) {
      this.bao(sid, dl.tenWs, loiB)
      return
    }
    await this.noiTiep(async () => {
      const c = await this._tinh(sid)
      if (c.id !== x || c.doi !== a.doi) {
        this.bao(sid, dl.tenWs, 'bảng id vừa đổi trong lúc kiểm: chờ lượt sau')
        return
      }
      const now = this.p.now()
      const truoc = await this.ghiNeuBat(sid, now)
      if (!truoc) return // anh vừa tắt
      // Kiểm LẠI toàn bộ luật trên số liệu mới nhất, đồng bộ, ngay trước lời gửi: không còn await nào giữa lần kiểm
      // này và `p.gui`, nên sự kiện đổi trạng thái đến trong lúc hỏi Orca hay lúc ghi storage đều đã được thấy.
      const lyDo = this.lyDoLuat(sid, truoc, now)
      if (lyDo) {
        await this.sua(sid, (t) => ({ ...t, daGui: t.daGui.filter((g) => g !== now) })) // không gửi: bỏ lần ghi
        this.bao(sid, dl.tenWs, `${lyDo} (đổi trong lúc kiểm)`)
        return
      }
      this.daBao.delete(sid)
      const r = await this.p.gui(x)
      await this.sua(sid, (t) => ({ ...t, cuoi: { luc: now, ok: r.ok, ma: r.ma } }))
      this.p.log(`[lamAm] gửi ${dl.tenWs}: ${r.ok ? 'ok' : `loi ${r.ma ?? ''}`}`)
      this.p.hen(() => void this.kiemSauGui(sid, dl.workspaceId, dl.tenWs), KIEM_SAU_GUI_MS)
    })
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
        const k = keHoach({ bat: true, agent: dl.agent, trangThai: dl.trangThai, doiLuc: dl.doiLuc, now, cacheKind: dl.cacheKind, ttl: dl.ttl, hetCacheLuc: dl.hetCacheLuc, buoc: dl.buoc, daGui: tt.daGui, batLuc: tt.batLuc, dieuPhoi: dl.dieuPhoi, chuaRoDieuPhoi: dl.chuaRoDieuPhoi, dungGiua: dl.dungGiua })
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
        await this.guiNeuDuoc(sid, dl)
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
    const daGuiSauThat = tt.daGui.filter((g) => g > that && g <= this.p.now())
    const n = daGuiSauThat.length
    if (n >= moc.length) return {}
    const cuoi = dl.buoc.at(-1)?.at ?? that
    const luc =
      dl.hetCacheLuc !== undefined && Number.isFinite(dl.hetCacheLuc) && dl.hetCacheLuc > cuoi
        ? Math.max(dl.hetCacheLuc - TRUOC_HAN, cuoi)
        : n > 0
          ? Math.max(...daGuiSauThat) + moc[0]
          : that + moc[n]
    // Thử luật ở đúng giờ đó, giả như agent đã xong lượt và cache còn: lý do tĩnh thì báo trước.
    const k = keHoach({ bat: true, agent: dl.agent, trangThai: 'done', doiLuc: 0, now: luc, cacheKind: 'low', ttl: dl.ttl, hetCacheLuc: dl.hetCacheLuc, buoc: dl.buoc, daGui: tt.daGui, batLuc: tt.batLuc, dieuPhoi: dl.dieuPhoi, chuaRoDieuPhoi: dl.chuaRoDieuPhoi, dungGiua: dl.dungGiua })
    return k.gui ? { luc } : { lyDoKhong: k.lyDo }
  }

  /** Như `lanToi`, thêm phần tĩnh của cổng (bảng không hứa giờ gửi khi sẽ không gửi). */
  async lanToiDu(sid: string, tt: TrangLamAm | undefined): Promise<{ luc?: number; lyDoKhong?: string }> {
    const r = this.lanToi(sid, tt)
    if (r.luc === undefined) return r
    const t = await this.idGuiDuoc(sid)
    return t.id ? r : { lyDoKhong: t.lyDo ?? LY_DO_THIEU_ID }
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

  /** Đọc id chat đã lưu (CHỈ để nhận diện phụ như lịch tự động, KHÔNG dùng để gửi tin làm ấm). */
  async chatDaNho(sid: string): Promise<string | null> {
    try {
      const m = (await this.p.kho.get(KHOA_ID_ORCA)) as Record<string, string> | null
      const v = m?.[sid]
      return typeof v === 'string' && v ? v.toLowerCase() : null
    } catch {
      return null
    }
  }

  /** Sau khi gửi: cùng bộ lọc danh bạ của cổng; phiên ở nhiều chỗ, chờ anh, hay hỏi lỗi thì tự tắt. */
  async kiemSauGui(sid: string, workspaceId: string, tenWs: string): Promise<void> {
    const ds = await hanGio(this.p.danhBa(workspaceId), this.p.hanHoiMs ?? HAN_HOI_MS)
    const khop = ds?.filter((a) => a.sessionId === sid) ?? []
    const cho = khop.find((a) => a.state === 'waiting' || a.state === 'blocked')
    const lyDo = !ds ? 'không hỏi được danh bạ sau khi làm ấm' : khop.length > 1 ? 'phiên mở ở nhiều chỗ sau khi làm ấm' : cho ? `sau khi làm ấm, agent chuyển sang ${cho.state}` : null
    if (!lyDo) return
    await this.sua(sid, (x) => ({ ...x, bat: false, tatLyDo: lyDo, tatLuc: this.p.now() }))
    this.p.log(`[lamAm] tự tắt ${tenWs}: ${lyDo}`)
  }
}
