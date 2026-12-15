// Chạy làm ấm (nối luật `keHoach` vào worker), có ba lớp an toàn theo phản biện GĐ5a:
//  1. chỉ bật được khi CLAUDE.md của workspace có dòng quy tắc `[phien-cache]`;
//  2. hỏi lại trạng thái agent NGAY TRƯỚC khi gửi (không dựa vào số đã đọc từ trước);
//  3. kiểm lại sau khi gửi: agent chuyển sang chờ anh / chờ duyệt thì tự tắt làm ấm phiên đó.
// Lịch sử gửi và cờ bật/tắt lưu trong storage (worker khởi động lại không mất). Nhật ký chỉ ghi
// giờ, tên workspace và mã; không ghi nội dung.
// Khóa tổng: `mo` (= LAM_AM_MO) false thì KHÔNG BAO GIỜ gửi, chỉ ghi "đến lượt nhưng đang khóa".
import { promises as fs } from 'node:fs'
import * as path from 'node:path'
import { keHoach, type BuocLamAm, type TrangThai } from './lam-am'

export const KHOA_LAM_AM = 'lamAm.phien'
export const KHOA_ID_ORCA = 'lamAm.idOrca'
export const KIEM_SAU_GUI_MS = 30_000

export type TrangLamAm = { bat: boolean; daGui: number[]; tatLyDo?: string; tatLuc?: number }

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
  hen: (fn: () => void, ms: number) => void
  log: (s: string) => void
}

/** Tệp quy tắc mà từng loại agent đọc (Claude: CLAUDE.md; Codex: AGENTS.md; Antigravity: AGENTS.md hoặc GEMINI.md). */
export const TEP_QUY_TAC: Record<string, string[]> = { claude: ['CLAUDE.md'], codex: ['AGENTS.md'], antigravity: ['AGENTS.md', 'GEMINI.md'] }

/** Tệp quy tắc ở gốc workspace có dòng nói về `[phien-cache]` … "." không. */
export async function coQuyTacClaudeMd(duongWs: string | undefined, agent = 'claude'): Promise<boolean> {
  if (!duongWs) return false
  for (const ten of TEP_QUY_TAC[agent] ?? []) {
    try {
      const t = await fs.readFile(path.join(duongWs, ten), 'utf8')
      if (t.split('\n').some((l) => l.includes('[phien-cache]') && l.includes('"."'))) return true
    } catch {
      /* không có tệp: xét tệp sau */
    }
  }
  return false
}

export class LamAm {
  private daBaoKhoa = new Set<string>()
  private dangChay = false

  constructor(private p: PhuThuoc) {}

  async trang(): Promise<Record<string, TrangLamAm>> {
    return ((await this.p.kho.get(KHOA_LAM_AM)) as Record<string, TrangLamAm> | null) ?? {}
  }

  private async luu(t: Record<string, TrangLamAm>): Promise<void> {
    await this.p.kho.set(KHOA_LAM_AM, t)
  }

  /** Nhớ id Orca (để gửi bằng `orca agent send`) của một phiên, lấy từ paneKey của sự kiện. */
  async nhoIdOrca(sessionId: string, idOrca: string): Promise<void> {
    const m = ((await this.p.kho.get(KHOA_ID_ORCA)) as Record<string, string> | null) ?? {}
    if (m[sessionId] === idOrca) return
    m[sessionId] = idOrca
    const cat = Object.fromEntries(Object.entries(m).slice(-300))
    await this.p.kho.set(KHOA_ID_ORCA, cat)
  }

  /** Bật/tắt làm ấm một phiên (từ bảng). Trả lý do nếu không bật được. */
  async dat(sessionId: string, bat: boolean): Promise<{ ok: boolean; lyDo?: string }> {
    const t = await this.trang()
    if (!bat) {
      t[sessionId] = { ...(t[sessionId] ?? { daGui: [] }), bat: false }
      await this.luu(t)
      return { ok: true }
    }
    if (!this.p.mo) return { ok: false, lyDo: 'Làm ấm đang khóa: chờ anh Dũng duyệt kết quả GĐ5a.' }
    const dl = this.p.duLieu(sessionId)
    if (!dl || !(dl.agent in TEP_QUY_TAC)) return { ok: false, lyDo: 'Chỉ làm ấm được phiên Claude, Codex, Antigravity đang theo dõi.' }
    if (!(await this.p.coQuyTac(dl.duongWs, dl.agent)))
      return { ok: false, lyDo: `${TEP_QUY_TAC[dl.agent].join(' hoặc ')} của dự án chưa có dòng quy tắc [phien-cache].` }
    t[sessionId] = { bat: true, daGui: t[sessionId]?.daGui ?? [] }
    await this.luu(t)
    return { ok: true }
  }

  /** Xét mọi phiên đã bật; gọi ở mỗi chu kỳ của worker. */
  async xet(): Promise<void> {
    if (this.dangChay) return
    this.dangChay = true
    try {
      const t = await this.trang()
      let doi = false
      for (const [sid, tt] of Object.entries(t)) {
        if (!tt.bat) continue
        const dl = this.p.duLieu(sid)
        if (!dl) continue
        const now = this.p.now()
        const k = keHoach({ bat: true, agent: dl.agent, trangThai: dl.trangThai, doiLuc: dl.doiLuc, now, cacheKind: dl.cacheKind, ttl: dl.ttl, buoc: dl.buoc, daGui: tt.daGui })
        if (k.tat) {
          Object.assign(tt, { bat: false, tatLyDo: k.lyDo, tatLuc: now })
          doi = true
          this.p.log(`[lamAm] tự tắt ${dl.tenWs}`)
          continue
        }
        if (!k.gui) continue
        if (!this.p.mo) {
          if (!this.daBaoKhoa.has(sid)) this.p.log(`[lamAm] đến lượt ${dl.tenWs} nhưng đang khóa`)
          this.daBaoKhoa.add(sid)
          continue
        }
        // Lớp 1: quy tắc trong CLAUDE.md vẫn còn.
        if (!(await this.p.coQuyTac(dl.duongWs, dl.agent))) {
          Object.assign(tt, { bat: false, tatLyDo: 'tệp quy tắc của dự án thiếu dòng [phien-cache]', tatLuc: now })
          doi = true
          continue
        }
        // Lớp 2: hỏi lại trạng thái ngay trước khi gửi.
        const moi = await this.p.trangThaiMoi(dl.workspaceId, sid)
        if (moi !== 'done') continue
        const ids = ((await this.p.kho.get(KHOA_ID_ORCA)) as Record<string, string> | null) ?? {}
        const idOrca = ids[sid]
        if (!idOrca) continue
        // Ghi lần gửi TRƯỚC khi gửi: worker chết giữa chừng thì không gửi lặp.
        tt.daGui = [...tt.daGui, now].slice(-50)
        await this.luu(t)
        const r = await this.p.gui(idOrca)
        this.p.log(`[lamAm] gửi ${dl.tenWs}: ${r.ok ? 'ok' : `loi ${r.ma ?? ''}`}`)
        // Lớp 3: kiểm lại sau khi gửi.
        this.p.hen(() => void this.kiemSauGui(sid, dl.workspaceId, dl.tenWs), KIEM_SAU_GUI_MS)
      }
      if (doi) await this.luu(t)
    } finally {
      this.dangChay = false
    }
  }

  async kiemSauGui(sid: string, workspaceId: string, tenWs: string): Promise<void> {
    const tt = await this.p.trangThaiMoi(workspaceId, sid)
    if (tt === 'waiting' || tt === 'blocked') {
      const t = await this.trang()
      if (t[sid]) Object.assign(t[sid], { bat: false, tatLyDo: `sau khi làm ấm, agent chuyển sang ${tt}`, tatLuc: this.p.now() })
      await this.luu(t)
      this.p.log(`[lamAm] tự tắt ${tenWs}: agent ${tt} sau tin làm ấm`)
    }
  }
}
