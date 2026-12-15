// Theo dõi các agent đang chạy trong Orca (GĐ2): danh bạ agent → ghép tệp nhật ký bằng
// sessionId (đo GĐ0/GĐ1: trong plugin đó là id gốc) → đọc tăng dần → tóm tắt cho thanh trạng thái.
//
// RIÊNG TƯ: không đọc tiêu đề phiên (agents.list có `title`, bỏ qua); chỉ giữ số, model, giờ, tên
// workspace. Không ghi gì vào storage ở GĐ2.
import { docAntigravity } from './adapters/antigravity'
import { docClaude } from './adapters/claude'
import { docCodex, type NhoCodex } from './adapters/codex'
import { k } from './core/dinh-dang'
import { cacheNow, ctxLevel, hitNow } from './core/insights'
import { tuPhien } from './core/tu-phien'
import { docTang, type ViTri } from './doc-tang'
import { gopBuoc, HAN_CACHE, type Buoc, type LoaiAgent } from './model'
import { timTep, type Goc } from './tim-tep'

type TrangThai = 'working' | 'blocked' | 'waiting' | 'done'
const LOAI: LoaiAgent[] = ['claude', 'codex', 'antigravity']
const laLoai = (x: unknown): x is LoaiAgent => typeof x === 'string' && (LOAI as string[]).includes(x)

/** Phiên `done` quá bấy lâu thì thôi theo dõi (kế hoạch mục 4). */
export const BO_SAU_DONE = 2 * 3_600_000

export type HostGoi = { call(method: string, params?: unknown): Promise<any> }

type Muc = {
  khoa: string
  agent: string | null
  sessionId: string | null
  workspaceId: string
  tenWs: string
  trangThai: TrangThai
  doiLuc: number
  // phần đọc tệp
  file?: string | null
  viTri?: ViTri
  nho: NhoCodex
  buoc: Buoc[]
  khongCoSo: boolean
  loiDoc?: string
}

export type TinhTrang = 'theo-doi' | 'chua-nhan-ra' | 'khong-ho-tro' | 'khong-co-du-lieu' | 'chua-co-buoc'

export type DongTom = {
  agent: string
  sessionId: string | null
  workspace: string
  trangThai: TrangThai
  tinhTrang: TinhTrang
  soBuoc: number
  cache?: { kind: string; conLaiMs: number; hetLuc?: number }
  nguCanh?: number
  cuaSo?: number
  mucNguCanh?: 0 | 1 | 2
  tyLeTrung?: number
  model?: string
  buocCuoiLuc?: number
}

export class TheoDoi {
  private muc = new Map<string, Muc>()
  private dangLamMoi: Promise<void> | null = null

  constructor(
    private host: HostGoi,
    private goc: Goc,
    private now: () => number = Date.now,
    private log: (s: string) => void = () => {}
  ) {}

  /** Hỏi lại danh bạ agent rồi đọc phần mới của các tệp. Gọi chồng thì chờ lần đang chạy. */
  lamMoi(): Promise<void> {
    this.dangLamMoi ??= this.lamMoiThat().finally(() => (this.dangLamMoi = null))
    return this.dangLamMoi
  }

  private async lamMoiThat(): Promise<void> {
    const ws = (await this.host.call('workspace.list', {})) as {
      workspaces: { id: string; name: string; hostId: string | null }[]
    }
    const thay = new Set<string>()
    for (const w of ws.workspaces) {
      if (w.hostId && w.hostId !== 'local') continue // SSH/runtime: nhật ký không ở máy này
      let ds: { agent: string | null; state: TrangThai; sessionId?: string | null; terminalId: string | null; stateStartedAt: number }[]
      try {
        ds = (await this.host.call('agents.list', { workspaceId: w.id })).agents
      } catch {
        continue
      }
      ds.forEach((a, i) => {
        // Khóa: sessionId (khử trùng phiên resume ở hai pane); không có thì theo terminal hay vị trí.
        const khoa = a.sessionId ? `s:${a.sessionId}` : a.terminalId ? `t:${a.terminalId}` : `i:${w.id}:${i}`
        thay.add(khoa)
        const cu = this.muc.get(khoa)
        if (cu) {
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
            trangThai: a.state,
            doiLuc: a.stateStartedAt,
            nho: {},
            buoc: [],
            khongCoSo: false
          })
        }
      })
    }
    const bay = this.now()
    for (const [khoa, m] of this.muc) {
      const quaLau = m.trangThai === 'done' && bay - m.doiLuc > BO_SAU_DONE
      if (!thay.has(khoa) || quaLau) this.muc.delete(khoa)
    }
    for (const m of this.muc.values()) await this.docMuc(m)
  }

  /** Sự kiện agent.status.changed: cập nhật trạng thái ngay; phiên lạ thì để lần làm mới sau. */
  suKien(p: { sessionId?: string; state: TrangThai; receivedAt: number }): boolean {
    if (!p.sessionId) return false
    const m = this.muc.get(`s:${p.sessionId}`)
    if (!m) return false
    m.trangThai = p.state
    m.doiLuc = p.receivedAt
    return true
  }

  private async docMuc(m: Muc): Promise<void> {
    if (!laLoai(m.agent) || !m.sessionId) return
    try {
      if (m.file === undefined || m.file === null) {
        m.file = await timTep(m.agent, m.sessionId, this.goc)
        if (!m.file) return
      }
      const r = await docTang(m.file, m.viTri)
      if (r.docLai) {
        m.buoc = []
        m.nho = {}
      }
      m.viTri = r.viTri
      if (!r.text) return
      const kq = m.agent === 'claude' ? docClaude(r.text) : m.agent === 'codex' ? docCodex(r.text, m.nho) : docAntigravity(r.text)
      m.buoc = gopBuoc(m.buoc, kq.buoc)
      m.khongCoSo = m.buoc.length === 0 && (kq.khongCoSo || m.khongCoSo)
      m.loiDoc = undefined
    } catch (e) {
      // Tệp biến mất hay không đọc được: tìm lại lần sau, không giữ số cũ như số mới.
      m.loiDoc = String((e as { code?: string }).code ?? 'loi')
      m.file = undefined
      m.viTri = undefined
    }
  }

  tom(): DongTom[] {
    const bay = this.now()
    const out: DongTom[] = []
    for (const m of this.muc.values()) {
      const d: DongTom = {
        agent: m.agent ?? 'khac',
        sessionId: m.sessionId,
        workspace: m.tenWs,
        trangThai: m.trangThai,
        tinhTrang: 'theo-doi',
        soBuoc: m.buoc.length
      }
      if (!laLoai(m.agent)) d.tinhTrang = 'khong-ho-tro'
      else if (!m.sessionId || !m.file) d.tinhTrang = 'chua-nhan-ra'
      else if (m.khongCoSo) d.tinhTrang = 'khong-co-du-lieu'
      else if (m.buoc.length === 0) d.tinhTrang = 'chua-co-buoc'
      if (d.tinhTrang === 'theo-doi' && laLoai(m.agent)) {
        const v = tuPhien({ agent: m.agent, sessionId: m.sessionId!, hanCache: HAN_CACHE[m.agent], buoc: m.buoc }, bay)
        const c = cacheNow(v)
        if (c.kind !== 'none') d.cache = { kind: c.kind, conLaiMs: Math.max(0, c.left), hetLuc: c.end }
        const ctx = ctxLevel(v)
        d.nguCanh = v.ctxTokens
        d.cuaSo = v.ctxWindow
        d.mucNguCanh = ctx.level
        d.tyLeTrung = hitNow(v).rate
        d.model = v.model || undefined
        d.buocCuoiLuc = m.buoc.at(-1)?.at
      }
      out.push(d)
    }
    // Phiên cần chú ý lên đầu: cache sắp nguội, rồi ngữ cảnh nặng, rồi đang chờ anh.
    const diem = (d: DongTom) =>
      (d.cache?.kind === 'low' ? 100 : 0) + (d.mucNguCanh ?? 0) * 10 + (d.trangThai === 'waiting' || d.trangThai === 'blocked' ? 5 : 0)
    return out.sort((a, b) => diem(b) - diem(a))
  }
}

const TEN: Record<string, string> = { claude: 'Claude', codex: 'Codex', antigravity: 'Antigravity' }
const phut = (ms: number) => `${Math.max(1, Math.round(ms / 60_000))} phút`

/** Chữ, màu và lời nhắc khi rê chuột của thanh trạng thái. Hàm thuần. */
export function thanhTrangThai(ds: DongTom[]): { text: string; tone: 'neutral' | 'warning'; tooltip: string } {
  if (ds.length === 0) return { text: 'Không có agent', tone: 'neutral', tooltip: 'Phiên & cache: không có agent nào đang chạy.' }
  let am = 0
  let sapNguoi = 0
  let nguoi = 0
  let chuaNhanRa = 0
  let khac = 0
  for (const d of ds) {
    if (d.tinhTrang === 'chua-nhan-ra') chuaNhanRa++
    else if (d.cache?.kind === 'warm') am++
    else if (d.cache?.kind === 'low') sapNguoi++
    else if (d.cache?.kind === 'cold') nguoi++
    else khac++
  }
  const phan: string[] = []
  if (am) phan.push(`${am} ấm`)
  if (sapNguoi) phan.push(`${sapNguoi} sắp nguội`)
  if (nguoi) phan.push(`${nguoi} nguội`)
  if (khac) phan.push(`${khac} khác`)
  if (chuaNhanRa) phan.push(`${chuaNhanRa} chưa nhận ra`)
  const dong = ds.map((d) => {
    const ten = `${TEN[d.agent] ?? d.agent} · ${d.workspace}`
    if (d.tinhTrang === 'chua-nhan-ra') return `${ten}: chưa nhận ra nhật ký`
    if (d.tinhTrang === 'khong-ho-tro') return `${ten}: chưa hỗ trợ loại agent này`
    if (d.tinhTrang === 'khong-co-du-lieu') return `${ten}: nhật ký không có số token`
    if (d.tinhTrang === 'chua-co-buoc') return `${ten}: chưa có lượt nào`
    const bits: string[] = []
    if (d.cache?.kind === 'warm' || d.cache?.kind === 'low') bits.push(`cache còn ${phut(d.cache.conLaiMs)}`)
    else if (d.cache?.kind === 'cold') bits.push('cache đã nguội')
    if (d.nguCanh !== undefined) bits.push(`ngữ cảnh ${k(d.nguCanh)}${d.mucNguCanh === 2 ? ' (nên mở phiên mới)' : d.mucNguCanh === 1 ? ' (nên /compact)' : ''}`)
    if (d.tyLeTrung !== undefined) bits.push(`trúng cache ${Math.round(d.tyLeTrung * 100)}%`)
    return `${ten}: ${bits.join(', ')}`
  })
  return { text: phan.join(' · '), tone: sapNguoi > 0 ? 'warning' : 'neutral', tooltip: dong.join('\n') }
}
