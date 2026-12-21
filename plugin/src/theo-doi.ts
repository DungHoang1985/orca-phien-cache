// Theo dõi các agent đang chạy trong Orca (GĐ2): danh bạ agent → ghép tệp nhật ký bằng
// sessionId (đo GĐ0/GĐ1: trong plugin đó là id gốc) → đọc tăng dần → tóm tắt cho thanh trạng thái.
//
// RIÊNG TƯ: không đọc tiêu đề phiên (agents.list có `title`, bỏ qua); chỉ giữ số, model, giờ, tên
// workspace. Không ghi gì vào storage ở GĐ2.
import { promises as fs } from 'node:fs'
import * as path from 'node:path'
import { docAntigravity } from './adapters/antigravity'
import { docClaude } from './adapters/claude'
import { docCodex, type NhoCodex } from './adapters/codex'
import { compactWindowFromSettings, cuaSoNguCanh } from './claude-dashboard'
import { quetDieuPhoi } from './quet-dieu-phoi'
import { k } from './core/dinh-dang'
import { cacheNow, ctxLevel, hitNow, insights, type Insight } from './core/insights'
import { tuPhien } from './core/tu-phien'
import { docTang, type ViTri } from './doc-tang'
import { idChat } from './dat-ten'
import type { LichTuDongIds } from './gui-lam-am'
import { canBaoSapNguoi, gopBuoc, HAN_CACHE, HAN_UOC_LUONG, loaiCache, type Buoc, type HanMucCodex, type LoaiAgent } from './model'
import { timTep, type Goc } from './tim-tep'
export { canBaoSapNguoi } from './model'

type TrangThai = 'working' | 'blocked' | 'waiting' | 'done'
const LOAI: LoaiAgent[] = ['claude', 'codex', 'antigravity']
const laLoai = (x: unknown): x is LoaiAgent => typeof x === 'string' && (LOAI as string[]).includes(x)

/** Phiên `done` quá bấy lâu thì thôi theo dõi (kế hoạch mục 4). */
export const BO_SAU_DONE = 2 * 3_600_000

/** Orca từ chối lời nhắc thanh trạng thái dài hơn 256 ký tự (đo 15/12/2026). */
export const TOOLTIP_TOI_DA = 256

export type HostGoi = { call(method: string, params?: unknown): Promise<any> }

type Muc = {
  khoa: string
  agent: string | null
  sessionId: string | null
  workspaceId: string
  tenWs: string
  /** Tên dự án (project của workspace; không có thì tên workspace): dùng để đặt tên phiên. */
  duAn?: string
  /** Workspace ở máy khác hay trong WSL: không đọc được nhật ký. */
  xa?: boolean
  /** Mã terminal/pane/chat để đối chiếu với các cuộc chạy lịch tự động (chỉ id kỹ thuật). */
  terminalId?: string | null
  paneKey?: string
  chatId?: string | null
  trangThai: TrangThai
  doiLuc: number
  // phần đọc tệp
  file?: string | null
  viTri?: ViTri
  nho: NhoCodex
  buoc: Buoc[]
  khongCoSo: boolean
  /**
   * Phiên đã tự giao việc cho worker (gọi `orca orchestration worker-start | dispatch | run-create`):
   * là phiên điều phối. Đã thấy một lần thì giữ mãi (không xóa khi đọc lại tệp).
   * Giới hạn: lần đầu chỉ đọc 200 bước cuối, lệnh giao việc cũ hơn thế thì không thấy.
   */
  dieuPhoi?: boolean
  /** Tệp đã quét cả tệp tìm lệnh giao việc (quetDieuPhoi); khác tệp hiện tại là chưa quét. */
  quetTep?: string
  /** Số lần quét cả tệp lỗi liên tiếp và giờ lần lỗi cuối (giãn cách quét lại). */
  quetLoi?: { n: number; luc: number }
  /** Lượt cuối bị dừng giữa việc (xem KetQuaDoc.dungGiua). */
  dungGiua?: boolean
  /** Hạn mức Codex đọc cục bộ từ nhật ký (nếu có). */
  hanMucCodex?: HanMucCodex
  loiDoc?: string
  /** Lần đầu plugin thấy phiên này trong danh bạ. */
  thayLuc?: number
  /** Lần tìm tệp gần nhất (khi chưa thấy tệp). */
  timLuc?: number
}

/** Chưa thấy tệp thì bấy lâu mới quét thư mục lại. */
export const TIM_LAI_MS = 2 * 60_000
/** Quét cả tệp lỗi: chờ 20 giây × 2^(lần lỗi − 1) rồi mới quét lại, tối đa 10 phút. */
export const QUET_LOI_CHO_MS = 20_000
export const QUET_LOI_TOI_DA_MS = 10 * 60_000
/** Phiên mới thấy trong khoảng này thì tìm tệp ở mọi chu kỳ. */
export const MOI_THAY_MS = 3 * 60_000
/** Khoảng cách giữa hai lần hỏi danh sách cuộc chạy lịch tự động của Orca. */
export const DOC_LICH_MOI_MS = 60_000
const LOI_TAM = new Set(['EBUSY', 'EPERM', 'EACCES', 'EAGAIN', 'EMFILE'])

export type TinhTrang = 'theo-doi' | 'chua-nhan-ra' | 'khong-ho-tro' | 'khong-co-du-lieu' | 'chua-co-buoc' | 'khong-theo-doi-duoc'

export type DongTom = {
  agent: string
  sessionId: string | null
  workspace: string
  /** Tên dự án (project của workspace; không có thì tên workspace). */
  duAn?: string
  /** Phiên là một cuộc chạy lịch tự động (mỗi lần chạy là cuộc riêng, không dùng lại → không báo sắp nguội). */
  lichTuDong?: boolean
  trangThai: TrangThai
  tinhTrang: TinhTrang
  soBuoc: number
  cache?: { kind: string; conLaiMs: number; hetLuc?: number; uocLuong?: boolean }
  nguCanh?: number
  cuaSo?: number
  mucNguCanh?: 0 | 1 | 2
  tyLeTrung?: number
  model?: string
  buocCuoiLuc?: number
  /** Giờ của bước cũ nhất worker đang giữ: để đối chiếu đúng phạm vi. */
  buocDauLuc?: number
  /** Hạn mức Codex đọc cục bộ từ nhật ký (5h/7d), không gọi mạng hay đọc token. */
  hanMucCodex?: HanMucCodex
}

export const SO_BUOC_CHI_TIET = 30

/**
 * Phiên đã nguội quá bấy lâu (tính từ lúc cache hết hạn) thì không hiện trên bảng, thanh trạng thái
 * và lối cho máy (anh Dũng 16/12/2026): mở lại phiên đó là nạp cache lại từ đầu như phiên mới.
 * Chỉ ẩn, không thôi theo dõi: có tin mới thì cache ấm lại, phiên hiện lại.
 */
export const AN_SAU_NGUOI_MS = 60 * 60_000

/**
 * Phiên còn hiện không: ẩn khi đã nguội quá AN_SAU_NGUOI_MS. Hàm thuần. Không xét trạng thái Orca
 * (`working` có thể bị kẹt, Codex review 16/12): chỉ bước mới trong nhật ký làm phiên hiện lại.
 */
export function conHien(d: DongTom, now: number): boolean {
  if (d.cache?.kind !== 'cold' || d.cache.hetLuc === undefined) return true
  return now - d.cache.hetLuc <= AN_SAU_NGUOI_MS
}

export type ChiTiet = { dong: DongTom; nenLam: Insight[]; buoc: Omit<Buoc, 'khoa'>[] }

export class TheoDoi {
  private muc = new Map<string, Muc>()
  private dangLamMoi: Promise<void> | null = null
  /** Có yêu cầu làm mới đến trong lúc đang làm: chạy thêm đúng một lần sau lần đang chạy. */
  private ban = false
  /** Bộ nhớ đệm `~/.claude/settings.json` theo mtime (chỉ đọc autoCompactWindow, Item 50). */
  private claudeSettings?: { mtime: number; data: unknown }
  private lichTuDong: LichTuDongIds = { chats: new Set(), terminals: new Set(), panes: new Set() }
  private lichLuc = 0
  private chatTheoPhien = new Map<string, string>()

  constructor(
    private host: HostGoi,
    private goc: Goc,
    private now: () => number = Date.now,
    private log: (s: string) => void = () => {},
    /** Quét cả tệp tìm lệnh giao việc (tiêm được để thử ca quét lỗi). */
    private quet: typeof quetDieuPhoi = quetDieuPhoi,
    /** Đọc danh sách id các cuộc chạy lịch tự động của Orca (tiêm được trong phép thử). */
    private docLich?: () => Promise<LichTuDongIds | null>
  ) {}

  /** Ghi nhớ id chat Orca của một phiên (để khớp với `chatSessionId` của cuộc chạy lịch tự động). */
  nhoChat(sessionId: string, chatId: string): void {
    const id = chatId.trim().toLowerCase()
    if (!sessionId || !id) return
    const cu = this.chatTheoPhien.get(sessionId)
    this.chatTheoPhien.set(sessionId, id)
    const m = this.muc.get(`s:${sessionId}`)
    if (m) m.chatId = id
    if (cu !== id && !this.lichTuDong.chats.has(id)) this.lichLuc = 0
  }

  /** Cập nhật trực tiếp tập id cuộc chạy lịch tự động (dùng trong phép thử hoặc đồng bộ ngoài). */
  capNhatLichTuDong(ids: LichTuDongIds): void {
    this.lichTuDong = ids
    this.lichLuc = this.now()
  }

  private laLichTuDong(m: Muc): boolean {
    const cid = m.chatId ?? (m.sessionId ? this.chatTheoPhien.get(m.sessionId) : undefined)
    if (cid && this.lichTuDong.chats.has(cid.toLowerCase())) return true
    if (m.terminalId && this.lichTuDong.terminals.has(m.terminalId.toLowerCase())) return true
    if (m.paneKey && this.lichTuDong.panes.has(m.paneKey.toLowerCase())) return true
    return false
  }

  /**
   * Hỏi lại danh bạ agent rồi đọc phần mới của các tệp. Gọi chồng trong lúc đang chạy thì đánh
   * dấu "bẩn" và chạy thêm một lần sau đó, để danh bạ đã đọc từ trước không ghi đè sự kiện mới
   * (phản biện và Codex review GĐ2).
   */
  lamMoi(): Promise<void> {
    if (this.dangLamMoi) {
      this.ban = true
      return this.dangLamMoi
    }
    const chay = async () => {
      do {
        this.ban = false
        await this.lamMoiThat()
      } while (this.ban)
    }
    this.dangLamMoi = chay().finally(() => (this.dangLamMoi = null))
    return this.dangLamMoi
  }

  private async lamMoiThat(): Promise<void> {
    const ws = (await this.host.call('workspace.list', {})) as {
      workspaces: { id: string; name: string; hostId: string | null; path?: string; project?: string | null }[]
    }
    const thay = new Set<string>()
    /** Workspace hỏi agents.list được: chỉ xóa mục của các workspace này (lỗi một phần không xóa). */
    const wsDaHoi = new Set<string>()
    for (const w of ws.workspaces) {
      // SSH/runtime, hay thư mục trong WSL: nhật ký không nằm trên ổ Windows. Vẫn liệt kê agent để
      // bảng hiện "không theo dõi được", nhưng không đọc tệp (kế hoạch mục 3).
      const xa = (!!w.hostId && w.hostId !== 'local') || /^(\\\\|\/\/)wsl(\.localhost|\$)[\\/]/i.test(w.path ?? '')
      let ds: { agent: string | null; state: TrangThai; sessionId?: string | null; terminalId: string | null; stateStartedAt: number }[]
      try {
        ds = (await this.host.call('agents.list', { workspaceId: w.id })).agents
      } catch (e) {
        this.log(`[loi] agents.list ${String((e as { code?: string }).code ?? 'loi')}`)
        continue
      }
      wsDaHoi.add(w.id)
      ds.forEach((a, i) => {
        // Khóa: sessionId (khử trùng phiên resume ở hai pane); không có thì theo terminal hay vị trí.
        const khoa = a.sessionId ? `s:${a.sessionId}` : a.terminalId ? `t:${a.terminalId}` : `i:${w.id}:${i}`
        thay.add(khoa)
        const cu = this.muc.get(khoa)
        if (cu) {
          // Phiên chuyển workspace (vd. mở lại ở worktree khác): cổng gửi hỏi danh bạ theo workspace này.
          cu.workspaceId = w.id
          cu.xa = xa
          cu.duAn = w.project || w.name
          cu.terminalId = a.terminalId ?? null
          cu.trangThai = a.state
          cu.doiLuc = a.stateStartedAt
          cu.tenWs = w.name
        } else {
          this.muc.set(khoa, {
            khoa,
            agent: a.agent,
            sessionId: a.sessionId ?? null,
            workspaceId: w.id,
            tenWs: w.name,
            duAn: w.project || w.name,
            xa,
            terminalId: a.terminalId ?? null,
            chatId: a.sessionId ? (this.chatTheoPhien.get(a.sessionId) ?? null) : null,
            trangThai: a.state,
            doiLuc: a.stateStartedAt,
            nho: {},
            buoc: [],
            khongCoSo: false,
            thayLuc: this.now()
          })
        }
      })
    }
    const bay = this.now()
    for (const [khoa, m] of this.muc) {
      const quaLau = m.trangThai === 'done' && bay - m.doiLuc > BO_SAU_DONE
      if ((wsDaHoi.has(m.workspaceId) && !thay.has(khoa)) || quaLau) this.muc.delete(khoa)
    }
    for (const m of this.muc.values()) await this.docMuc(m)
    await this.docCauHinhClaude()
    await this.lamMoiLich()
  }

  /** Đọc `~/.claude/settings.json` (chỉ đọc, cache theo mtime) để lấy `autoCompactWindow` cho mẫu số % ngữ cảnh (Item 50). */
  private async docCauHinhClaude(): Promise<void> {
    const p = path.join(this.goc.home, '.claude', 'settings.json')
    try {
      const st = await fs.stat(p)
      if (this.claudeSettings && this.claudeSettings.mtime === st.mtimeMs) return
      const raw = await fs.readFile(p, 'utf8')
      this.claudeSettings = { mtime: st.mtimeMs, data: JSON.parse(raw) }
    } catch {
      this.claudeSettings = undefined
    }
  }

  /** Hỏi danh sách cuộc chạy lịch tự động của Orca (giãn cách DOC_LICH_MOI_MS; chỉ khi có phiên mang id chat/terminal/pane). */
  async lamMoiLich(): Promise<void> {
    if (!this.docLich) return
    const bay = this.now()
    if (this.lichLuc !== 0 && bay - this.lichLuc < DOC_LICH_MOI_MS) return
    const canHoi = [...this.muc.values()].some((m) => !!(m.chatId || (m.sessionId && this.chatTheoPhien.has(m.sessionId)) || m.terminalId || m.paneKey))
    if (!canHoi) return
    const kq = await this.docLich().catch(() => null)
    this.lichLuc = bay
    if (kq) this.lichTuDong = kq
  }

  /** Sự kiện agent.status.changed: cập nhật trạng thái ngay; phiên lạ thì để lần làm mới sau. */
  suKien(p: { sessionId?: string; state: TrangThai; receivedAt: number; paneKey?: string; mainAgent?: { stateStartedAt: number } }): boolean {
    if (!p.sessionId) return false
    const cid = idChat(p.paneKey)
    if (cid) this.nhoChat(p.sessionId, cid)
    const m = this.muc.get(`s:${p.sessionId}`)
    if (!m) return false
    if (p.paneKey) m.paneKey = p.paneKey
    m.trangThai = p.state
    // Cùng đồng hồ với agents.list (stateStartedAt) nếu sự kiện có; không thì giờ nhận.
    m.doiLuc = p.mainAgent?.stateStartedAt ?? p.receivedAt
    return true
  }

  private async docMuc(m: Muc): Promise<void> {
    if (!laLoai(m.agent) || !m.sessionId || m.xa) return
    try {
      if (m.file === undefined || m.file === null) {
        // Chưa tìm thấy tệp: không quét lại thư mục mỗi chu kỳ, chỉ sau TIM_LAI_MS.
        const bay = this.now()
        // Phiên mới thấy (dưới MOI_THAY_MS) thì tìm mỗi chu kỳ: tệp nhật ký thường có sau sự kiện đầu.
        const moi = m.thayLuc !== undefined && bay - m.thayLuc < MOI_THAY_MS
        if (m.file === null && m.timLuc !== undefined && !moi && bay - m.timLuc < TIM_LAI_MS) return
        m.timLuc = bay
        m.file = await timTep(m.agent, m.sessionId, this.goc)
        if (!m.file) return
      }
      const r = await docTang(m.file, m.viTri)
      if (r.docLai) {
        m.buoc = []
        m.nho = {}
        // Tệp bị ghi lại (cùng đường dẫn): phải quét cả tệp lại tìm lệnh giao việc (Codex review gd5 lần 2).
        m.quetTep = undefined
        m.quetLoi = undefined
      }
      m.viTri = r.viTri
      // Không có chữ mới vẫn đi tiếp xuống phần quét cả tệp: lần quét trước lỗi thì phải quét lại,
      // không thì phiên im lặng mắc kẹt ở «đang kiểm lịch sử phiên» mãi.
      if (r.text) {
        const kq = m.agent === 'claude' ? docClaude(r.text) : m.agent === 'codex' ? docCodex(r.text, m.nho) : docAntigravity(r.text)
        m.buoc = gopBuoc(m.buoc, kq.buoc)
        m.khongCoSo = m.buoc.length === 0 && (kq.khongCoSo || m.khongCoSo)
        if (kq.dieuPhoi) m.dieuPhoi = true
        if (kq.dungGiua !== undefined) m.dungGiua = kq.dungGiua
        if (kq.hanMucCodex) m.hanMucCodex = kq.hanMucCodex
      }
      // Phần đuôi không thấy lệnh giao việc: quét cả tệp một lần (Codex review gd5). Lỗi thì để
      // lần sau quét lại; trong lúc chưa quét xong, luật làm ấm không gửi (chuaRoDieuPhoi).
      const cho = m.quetLoi ? Math.min(QUET_LOI_CHO_MS * 2 ** (m.quetLoi.n - 1), QUET_LOI_TOI_DA_MS) : 0
      if (!m.dieuPhoi && m.quetTep !== m.file && (!m.quetLoi || this.now() - m.quetLoi.luc >= cho)) {
        const tep = m.file!
        const loai = m.agent
        const co = (d: string) => !!(loai === 'claude' ? docClaude(d) : loai === 'codex' ? docCodex(d, {}) : docAntigravity(d)).dieuPhoi
        try {
          if (await this.quet(tep, co)) m.dieuPhoi = true
          m.quetTep = tep
          m.quetLoi = undefined
        } catch {
          /* tệp đang bị khóa…: lần sau quét lại (giãn cách); chưa quét xong thì luật làm ấm không gửi */
          m.quetLoi = { n: (m.quetLoi?.n ?? 0) + 1, luc: this.now() }
        }
      }
      m.loiDoc = undefined
    } catch (e) {
      const ma = String((e as { code?: string }).code ?? 'loi')
      m.loiDoc = ma
      // Lỗi tạm trên Windows (tệp đang bị khóa): giữ tệp và vị trí, thử lại lần sau.
      if (LOI_TAM.has(ma)) return
      // Tệp biến mất: tìm lại; số cũ bỏ đi để không hiện số cũ như số mới.
      m.file = undefined
      m.viTri = undefined
      m.buoc = []
      m.nho = {}
      m.quetLoi = undefined // tệp tìm lại là tệp mới: quét ngay, không mang giãn cách của tệp cũ
    }
  }

  /** Tệp nhật ký và tên dự án của một phiên (để đặt tên phiên). */
  thongTin(sessionId: string): { tep: string | null; duAn: string } | null {
    const m = this.muc.get(`s:${sessionId}`)
    if (!m || m.xa) return null
    return { tep: m.file ?? null, duAn: m.duAn ?? m.tenWs }
  }

  /** Số liệu cho luật làm ấm của một phiên (không có nội dung hội thoại). */
  duLieuLamAm(sessionId: string): import('./lam-am-chay').DuLieuPhien | null {
    const m = this.muc.get(`s:${sessionId}`)
    if (!m || m.xa || !laLoai(m.agent) || m.buoc.length === 0) return null
    const v = tuPhien({ agent: m.agent, sessionId, hanCache: HAN_CACHE[m.agent], buoc: m.buoc }, this.now())
    // Claude: hạn biết chắc (cacheNow); Codex/Antigravity: hạn ước lượng như trên bảng.
    const c = { kind: this.tom().find((d) => d.sessionId === sessionId)?.cache?.kind ?? cacheNow(v).kind }
    return {
      agent: m.agent,
      trangThai: m.trangThai,
      doiLuc: m.doiLuc,
      workspaceId: m.workspaceId,
      tenWs: m.tenWs,
      buoc: m.buoc.map((b) => ({ at: b.at, lamAm: b.lamAm, moi: b.moi, doc: b.doc, ghi: b.ghi, model: b.model })),
      cacheKind: c.kind,
      ttl: v.cache?.ttl,
      ...(v.cache?.expiresAt !== undefined ? { hetCacheLuc: v.cache.expiresAt } : {}),
      dieuPhoi: m.dieuPhoi === true,
      chuaRoDieuPhoi: m.dieuPhoi !== true && (!m.file || m.quetTep !== m.file),
      dungGiua: m.dungGiua === true
    }
  }

  /** Chi tiết một phiên cho bảng: dòng tóm tắt, "Nên làm gì", các bước gần nhất. */
  chiTiet(sessionId: string): ChiTiet | null {
    const m = this.muc.get(`s:${sessionId}`)
    if (!m) return null
    const dong = this.tom().find((d) => d.sessionId === sessionId)!
    let nenLam: Insight[] = []
    if (dong.tinhTrang === 'theo-doi' && laLoai(m.agent)) {
      const v = tuPhien({ agent: m.agent, sessionId, hanCache: HAN_CACHE[m.agent], buoc: m.buoc }, this.now())
      if (dong.cuaSo !== undefined) v.ctxWindow = dong.cuaSo
      // Lời khuyên làm ấm (action 'warm') bỏ: làm ấm chưa có trong Orca (GĐ5). Codex/Antigravity
      // không có hạn cache biết chắc nên bỏ các lời khuyên về đồng hồ cache. Phiên done hoặc
      // chạy lịch tự động không báo «sắp nguội» (Item 59).
      const boSapNguoi = dong.trangThai === 'done' || dong.lichTuDong === true
      nenLam = insights(v).filter((x) => x.action !== 'warm' && !(boSapNguoi && x.title.startsWith('Gửi tin trước ')))
    }
    return { dong, nenLam, buoc: m.buoc.slice(-SO_BUOC_CHI_TIET).map(({ khoa: _k, ...b }) => b) }
  }

  /** Các phiên hiện cho người và máy (bỏ phiên đã nguội quá 1 giờ, xem conHien). */
  tomHien(): DongTom[] {
    const bay = this.now()
    return this.tom().filter((d) => conHien(d, bay))
  }

  /** Mọi phiên đang theo dõi, kể cả phiên ẩn (luật làm ấm và trang chi tiết dùng). */
  tom(): DongTom[] {
    const bay = this.now()
    const out: DongTom[] = []
    for (const m of this.muc.values()) {
      const d: DongTom = {
        agent: m.agent ?? 'khac',
        sessionId: m.sessionId,
        workspace: m.tenWs,
        duAn: m.duAn ?? m.tenWs,
        ...(this.laLichTuDong(m) ? { lichTuDong: true } : {}),
        trangThai: m.trangThai,
        tinhTrang: 'theo-doi',
        soBuoc: m.buoc.length
      }
      if (m.xa) d.tinhTrang = 'khong-theo-doi-duoc'
      else if (!laLoai(m.agent)) d.tinhTrang = 'khong-ho-tro'
      else if (!m.sessionId || !m.file) d.tinhTrang = 'chua-nhan-ra'
      else if (m.khongCoSo) d.tinhTrang = 'khong-co-du-lieu'
      else if (m.buoc.length === 0) d.tinhTrang = 'chua-co-buoc'
      if (d.tinhTrang === 'theo-doi' && laLoai(m.agent)) {
        const v = tuPhien({ agent: m.agent, sessionId: m.sessionId!, hanCache: HAN_CACHE[m.agent], buoc: m.buoc }, bay)
        const c = cacheNow(v)
        // Claude: ấm / sắp nguội theo ngưỡng chung 10 phút (loaiCache), không theo 25% hạn của lõi cũ.
        if (c.kind === 'warm' || c.kind === 'low') d.cache = { kind: loaiCache(c.left, c.life), conLaiMs: Math.max(0, c.left), hetLuc: c.end }
        else if (c.kind !== 'none') d.cache = { kind: c.kind, conLaiMs: Math.max(0, c.left), hetLuc: c.end }
        else {
          // Codex, Antigravity: hạn ước lượng tính từ bước cuối (không biết chắc, ghi rõ trên bảng).
          const han = HAN_UOC_LUONG[m.agent]
          const cuoi = m.buoc.at(-1)
          if (han && cuoi) {
            const het = cuoi.at + han
            const con = het - bay
            d.cache = { kind: loaiCache(con, han), conLaiMs: Math.max(0, con), hetLuc: het, uocLuong: true }
          }
        }
        // Mẫu số % ngữ cảnh theo ngưỡng auto-compact (học claude-dashboard resolveContextBasis, Item 50).
        const cauHinhNen = m.agent === 'claude' ? compactWindowFromSettings(this.claudeSettings?.data, v.model, process.env.CLAUDE_CODE_AUTO_COMPACT_WINDOW) : undefined
        const cuaSoHieuLuc = cuaSoNguCanh(v.ctxTokens ?? 0, v.ctxWindow, cauHinhNen, v.ctxPercent)
        if (cuaSoHieuLuc !== undefined) v.ctxWindow = cuaSoHieuLuc
        const ctx = ctxLevel(v)
        d.nguCanh = v.ctxTokens
        d.cuaSo = v.ctxWindow
        d.mucNguCanh = ctx.level
        d.tyLeTrung = hitNow(v).rate
        d.model = v.model || undefined
        d.buocCuoiLuc = m.buoc.at(-1)?.at
        d.buocDauLuc = m.buoc[0]?.at
        if (m.hanMucCodex) d.hanMucCodex = m.hanMucCodex
      }
      out.push(d)
    }
    // Phiên cần chú ý lên đầu: cache sắp nguội mà agent KHÔNG đang chạy, chưa xong việc và không
    // phải lịch tự động (Item 59), rồi phiên đang chờ anh, rồi ngữ cảnh nặng.
    const diem = (d: DongTom) =>
      (canBaoSapNguoi(d) ? 100 : 0) +
      (d.trangThai === 'waiting' || d.trangThai === 'blocked' ? 50 : 0) +
      (d.cache?.kind === 'cold' && d.trangThai !== 'working' && d.trangThai !== 'done' && !d.lichTuDong ? 20 : 0) +
      (d.mucNguCanh ?? 0) * 10
    return out.sort((a, b) => diem(b) - diem(a))
  }
}

const TEN: Record<string, string> = { claude: 'Claude', codex: 'Codex', antigravity: 'Antigravity' }
const phut = (ms: number) => `${Math.max(1, Math.round(ms / 60_000))} phút`

/** Chữ, màu và lời nhắc khi rê chuột của thanh trạng thái. Hàm thuần. */
export function thanhTrangThai(ds: DongTom[]): { text: string; tone: 'neutral' | 'danger'; icon: 'gauge' | 'warning'; tooltip: string } {
  if (ds.length === 0) return { text: 'Không có agent', tone: 'neutral', icon: 'gauge', tooltip: 'Phiên & cache: không có agent nào đang chạy.' }
  let am = 0
  let sapNguoi = 0
  let nguoi = 0
  let chuaNhanRa = 0
  let chuaCoSo = 0
  let khac = 0
  let canhBao = false
  for (const d of ds) {
    if (d.tinhTrang === 'chua-nhan-ra') chuaNhanRa++
    else if (d.tinhTrang !== 'theo-doi') chuaCoSo++
    else if (d.cache?.kind === 'warm') am++
    else if (d.cache?.kind === 'low') {
      if (d.trangThai === 'done' || d.lichTuDong) am++
      else {
        sapNguoi++
        if (d.trangThai !== 'working') canhBao = true // đang chạy thì cache sẽ tự được làm mới
      }
    } else if (d.cache?.kind === 'cold') nguoi++
    else khac++ // Codex, Antigravity (không đếm ngược), Claude chưa rõ hạn
  }
  const phan: string[] = []
  if (am) phan.push(`${am} ấm`)
  if (sapNguoi) phan.push(`${sapNguoi} sắp nguội`)
  if (nguoi) phan.push(`${nguoi} nguội`)
  if (khac) phan.push(`${khac} khác`)
  if (chuaCoSo) phan.push(`${chuaCoSo} chưa có số`)
  if (chuaNhanRa) phan.push(`${chuaNhanRa} chưa nhận ra`)
  // Lời nhắc ngắn, mỗi phiên một dòng, phiên cần chú ý trước (ds đã xếp). Orca giới hạn 256 ký tự
  // (đo 15/12/2026): thêm dòng tới khi gần đầy, còn lại ghi "… và N phiên nữa".
  const dong = ds.map((d) => {
    const ten = d.agent === 'claude' ? d.workspace : `${TEN[d.agent] ?? d.agent} ${d.workspace}`
    if (d.tinhTrang === 'chua-nhan-ra') return `${ten}: chưa nhận ra`
    if (d.tinhTrang === 'khong-theo-doi-duoc') return `${ten}: không theo dõi được`
    if (d.tinhTrang !== 'theo-doi') return `${ten}: chưa có số`
    const bits: string[] = []
    if (d.cache?.kind === 'warm' || d.cache?.kind === 'low') bits.push(`còn ${d.cache.uocLuong ? '~' : ''}${phut(d.cache.conLaiMs)}`)
    else if (d.cache?.kind === 'cold') bits.push('đã nguội')
    if (d.nguCanh !== undefined) bits.push(`${k(d.nguCanh)}${d.mucNguCanh === 2 ? ' mở phiên mới' : d.mucNguCanh === 1 ? ' nên /compact' : ''}`)
    return `${ten}: ${bits.join(', ')}`
  })
  const chon: string[] = []
  let dai = 0
  for (let i = 0; i < dong.length; i++) {
    const conLai = dong.length - i - 1
    const duoi = conLai > 0 ? `\n… và ${conLai} phiên nữa (mở bảng)`.length : 0
    if (dai + dong[i].length + 1 + duoi > TOOLTIP_TOI_DA) {
      chon.push(`… và ${dong.length - i} phiên nữa (mở bảng)`)
      break
    }
    chon.push(dong[i])
    dai += dong[i].length + 1
  }
  // Báo động (anh Dũng 16/12/2026): có phiên sắp nguội mà agent không đang chạy thì đổi màu đỏ và
  // biểu tượng cảnh báo. Orca không có kiểu nhấp nháy cho thanh trạng thái.
  return {
    text: canhBao ? `⚠ ${phan.join(' · ')}` : phan.join(' · '),
    tone: canhBao ? 'danger' : 'neutral',
    icon: canhBao ? 'warning' : 'gauge',
    tooltip: chon.join('\n').slice(0, TOOLTIP_TOI_DA)
  }
}
