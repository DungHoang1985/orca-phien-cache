// Chạy làm ấm (nối luật `keHoach` vào worker), có ba lớp an toàn theo phản biện GĐ5a:
//  1. chỉ bật được khi tệp quy tắc của workspace HOẶC hướng dẫn chung của đúng hãng agent có dòng
//     quy tắc `[phien-cache]` (một trong hai tầng là đủ);
//  2. hỏi lại trạng thái agent NGAY TRƯỚC khi gửi (không dựa vào số đã đọc từ trước);
//  3. kiểm lại sau khi gửi: agent chuyển sang chờ anh / chờ duyệt thì tự tắt làm ấm phiên đó.
// Lịch sử gửi và cờ bật/tắt lưu trong storage (worker khởi động lại không mất). Nhật ký chỉ ghi
// giờ, tên workspace và mã; không ghi nội dung.
// Khóa tổng: `mo` (= LAM_AM_MO) false thì KHÔNG BAO GIỜ gửi, chỉ ghi "đến lượt nhưng đang khóa".
import { promises as fs } from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { keHoach, lich, LOAI_DUOC_MO, TIN_LAM_AM, type BuocLamAm, type TrangThai } from './lam-am'

export const KHOA_LAM_AM = 'lamAm.phien'
export const KHOA_ID_ORCA = 'lamAm.idOrca'
export const KIEM_SAU_GUI_MS = 30_000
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
  duongWs?: string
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
  coQuyTac: (duongWs: string | undefined, agent: string) => Promise<boolean>
  /** Câu lý do khóa khi thiếu dòng quy tắc; phải dựa trên đúng env/home mà `coQuyTac` xét. Mặc định: `lyDoThieuQuyTac`. */
  lyDoQuyTac?: (agent: string) => Promise<string>
  hen: (fn: () => void, ms: number) => void
  log: (s: string) => void
}

/** Tệp quy tắc mà từng loại agent đọc (Claude: CLAUDE.md; Codex: AGENTS.md; Antigravity: AGENTS.md hoặc GEMINI.md). */
export const TEP_QUY_TAC: Record<string, string[]> = { claude: ['CLAUDE.md'], codex: ['AGENTS.md'], antigravity: ['AGENTS.md', 'GEMINI.md'] }

const coDong = (t: string): boolean => t.split('\n').some((l) => l.includes('[phien-cache]') && l.includes('"."'))

/** Tệp quy tắc ở gốc workspace có dòng nói về `[phien-cache]` … "." không. */
export async function coQuyTacClaudeMd(duongWs: string | undefined, agent = 'claude'): Promise<boolean> {
  if (!duongWs) return false
  for (const ten of TEP_QUY_TAC[agent] ?? []) {
    try {
      if (coDong(await fs.readFile(path.join(duongWs, ten), 'utf8'))) return true
    } catch {
      /* không có tệp: xét tệp sau */
    }
  }
  return false
}

type MoiTruong = Record<string, string | undefined>

/**
 * Tệp hướng dẫn chung mà agent THẬT SỰ đọc, theo thứ tự ưu tiên (chỉ tệp đầu tiên có nội dung được dùng).
 * - Claude Code: `CLAUDE.md` trong thư mục cấu hình (`CLAUDE_CONFIG_DIR`, mặc định `~/.claude`).
 * - Codex: thư mục `CODEX_HOME` (mặc định `~/.codex`); có `AGENTS.override.md` khác rỗng thì Codex
 *   dùng tệp đó THAY `AGENTS.md`, nên plugin cũng chỉ xét tệp đó.
 * - Antigravity: `~/.gemini/GEMINI.md`. Thử thật 19/12/2026 (`agy -p`, không bật cửa sổ, thư mục
 *   trống ngoài git): agent chép lại nguyên văn dòng `[phien-cache]` (dòng chỉ có trong
 *   `~/.gemini/GEMINI.md`) và báo nó nằm trong khối quy tắc `user_global`.
 * Đường home lấy từ biến môi trường / `os.homedir()`, không viết cứng.
 * GIẢ ĐỊNH: agent chạy với cùng `CLAUDE_CONFIG_DIR` / `CODEX_HOME` / home như tiến trình worker
 * (Orca khởi động cả hai từ cùng môi trường người dùng). Workspace SSH không được theo dõi
 * (theo-doi.ts bỏ `xa`), nên không có chuyện đọc tệp máy này cho agent chạy máy khác.
 * Chưa công nhận (thiên về khóa, không mở nhầm): tệp `@`-import trong CLAUDE.md, `~/.claude/rules/*.md`.
 */
export function tepQuyTacChung(agent: string, env: MoiTruong = process.env, home: string = os.homedir()): string[] {
  if (agent === 'claude') return [path.join(env.CLAUDE_CONFIG_DIR || path.join(home, '.claude'), 'CLAUDE.md')]
  if (agent === 'codex') {
    const goc = env.CODEX_HOME || path.join(home, '.codex')
    return [path.join(goc, 'AGENTS.override.md'), path.join(goc, 'AGENTS.md')]
  }
  if (agent === 'antigravity') return [path.join(home, '.gemini', 'GEMINI.md')]
  return []
}

/** Hướng dẫn chung của đúng hãng agent có dòng `[phien-cache]` … "." không. */
export async function coQuyTacChung(agent: string, env: MoiTruong = process.env, home: string = os.homedir()): Promise<boolean> {
  for (const tep of tepQuyTacChung(agent, env, home)) {
    let t: string
    try {
      t = await fs.readFile(tep, 'utf8')
    } catch {
      continue // không có tệp: xét tệp sau
    }
    if (!t.trim()) continue // tệp rỗng: agent bỏ qua, xét tệp sau
    return coDong(t) // tệp đầu tiên có nội dung là tệp agent dùng
  }
  return false
}

/**
 * Một trong hai tầng (dự án hoặc hướng dẫn chung) có dòng quy tắc là đủ. Không biết đường workspace
 * (phiên lạ, chưa rõ chạy ở đâu) thì khóa như cũ, không dựa vào hướng dẫn chung.
 */
export async function coQuyTac(duongWs: string | undefined, agent = 'claude', env: MoiTruong = process.env, home: string = os.homedir()): Promise<boolean> {
  if (!duongWs) return false
  return (await coQuyTacClaudeMd(duongWs, agent)) || (await coQuyTacChung(agent, env, home))
}

/** Tệp có nội dung (không rỗng, không chỉ khoảng trắng) không. */
async function coNoiDung(tep: string): Promise<boolean> {
  try {
    return !!(await fs.readFile(tep, 'utf8')).trim()
  } catch {
    return false
  }
}

/**
 * Đường để hiện trên bảng mà không lộ tên người dùng: trong home → `~/…`; trong thư mục do biến môi
 * trường chỉ → `$BIẾN/…`; còn lại chỉ tên tệp. Phải khớp trọn một thành phần đường (`C:\Users\Ad` không khớp `C:\Users\Admin2`).
 */
function hienDuong(p: string, goc: Record<string, string | undefined>): string {
  const win = process.platform === 'win32' || /^[a-z]:[\\/]/i.test(p)
  const chuan = (x: string) => (win ? x.replace(/\//g, '\\') : x)
  for (const [nhan, g] of Object.entries(goc)) {
    if (!g) continue
    const P = chuan(p)
    const G = chuan(g).replace(/[\\/]+$/, '')
    if (P === G || P.startsWith(G + (win ? '\\' : '/'))) return nhan + p.slice(G.length).replace(/\\/g, '/')
  }
  return path.basename(p)
}


/** Lý do khóa khi thiếu dòng quy tắc ở cả hai tầng: chỉ đúng tệp cần thêm. */
export async function lyDoThieuQuyTac(agent: string, env: MoiTruong = process.env, home: string = os.homedir()): Promise<string> {
  const duAn = (TEP_QUY_TAC[agent] ?? []).join(' hoặc ')
  // Biến môi trường đứng trước home: thư mục cấu hình nằm trong home vẫn hiện theo tên biến.
  const goc = { $CLAUDE_CONFIG_DIR: env.CLAUDE_CONFIG_DIR, $CODEX_HOME: env.CODEX_HOME, '~': home }
  const tep = tepQuyTacChung(agent, env, home)
  const dong = 'dòng quy tắc [phien-cache] (có cả [phien-cache] và ".")'
  if (!tep.length) return `Chưa có ${dong} trong ${duAn} của dự án; hướng dẫn chung của ${agent} chưa được công nhận.`
  // Codex: có AGENTS.override.md khác rỗng thì Codex chỉ đọc tệp đó; thêm dòng vào AGENTS.md vô ích.
  let dung = tep
  if (agent === 'codex') dung = (await coNoiDung(tep[0])) ? [tep[0]] : [tep[1]]
  return `Chưa có ${dong} ở cả dự án (${duAn}) lẫn hướng dẫn chung (${dung.map((p) => hienDuong(p, goc)).join(' hoặc ')}).`
}

export class LamAm {
  private daBaoKhoa = new Set<string>()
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

  /** Nhớ id Orca (để gửi bằng `orca agent send`) của một phiên, lấy từ paneKey của sự kiện. */
  async nhoIdOrca(sessionId: string, idOrca: string): Promise<void> {
    const m = ((await this.p.kho.get(KHOA_ID_ORCA)) as Record<string, string> | null) ?? {}
    if (m[sessionId] === idOrca) return
    m[sessionId] = idOrca
    const cat = Object.fromEntries(Object.entries(m).slice(-300))
    await this.p.kho.set(KHOA_ID_ORCA, cat)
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
    if (!(dl.agent in TEP_QUY_TAC)) return 'Chỉ làm ấm được phiên Claude, Codex, Antigravity.'
    if (dl.dieuPhoi) return 'Đây là phiên điều phối (đã giao việc cho worker): không làm ấm.'
    if (dl.chuaRoDieuPhoi) return 'Đang kiểm lịch sử phiên (có phải phiên điều phối không): thử lại sau ít phút.'
    if (!(await this.p.coQuyTac(dl.duongWs, dl.agent)))
      return (this.p.lyDoQuyTac ?? ((a: string) => lyDoThieuQuyTac(a)))(dl.agent)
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
        // Lớp 1: dòng quy tắc vẫn còn ở tệp dự án hoặc hướng dẫn chung (mất ở cả hai thì tự tắt).
        if (!(await this.p.coQuyTac(dl.duongWs, dl.agent))) {
          await this.sua(sid, (x) => ({ ...x, bat: false, tatLyDo: 'thiếu dòng [phien-cache] ở cả tệp quy tắc dự án lẫn hướng dẫn chung', tatLuc: now }))
          continue
        }
        // Lớp 2: hỏi lại trạng thái ngay trước khi gửi.
        const moi = await this.p.trangThaiMoi(dl.workspaceId, sid)
        if (moi !== 'done') continue
        const ids = ((await this.p.kho.get(KHOA_ID_ORCA)) as Record<string, string> | null) ?? {}
        const idOrca = ids[sid]
        if (!idOrca) continue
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

  async kiemSauGui(sid: string, workspaceId: string, tenWs: string): Promise<void> {
    const tt = await this.p.trangThaiMoi(workspaceId, sid)
    if (tt === 'waiting' || tt === 'blocked') {
      await this.sua(sid, (x) => ({ ...x, bat: false, tatLyDo: `sau khi làm ấm, agent chuyển sang ${tt}`, tatLuc: this.p.now() }))
      this.p.log(`[lamAm] tự tắt ${tenWs}: agent ${tt} sau tin làm ấm`)
    }
  }
}
