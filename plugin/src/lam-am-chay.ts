// Chạy làm ấm (nối luật `keHoach` vào worker), có ba lớp an toàn theo phản biện GĐ5a:
//  1. chỉ bật được khi nhật ký của CHÍNH phiên cho thấy phiên đã nạp dòng quy tắc `[phien-cache]`
//     (fail-closed, kiểm mù Codex PR #10), và dòng vẫn còn trên đĩa ở tầng dự án hoặc hướng dẫn chung;
//  2. hỏi lại trạng thái agent NGAY TRƯỚC khi gửi (không dựa vào số đã đọc từ trước);
//  3. kiểm lại sau khi gửi: agent chuyển sang chờ anh / chờ duyệt thì tự tắt làm ấm phiên đó.
// Lịch sử gửi và cờ bật/tắt lưu trong storage (worker khởi động lại không mất). Nhật ký chỉ ghi
// giờ, tên workspace và mã; không ghi nội dung.
// Khóa tổng: `mo` (= LAM_AM_MO) false thì KHÔNG BAO GIỜ gửi, chỉ ghi "đến lượt nhưng đang khóa".
import { promises as fs } from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { coQuyTacVanBan } from './quy-tac'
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
  /**
   * Nhật ký của chính phiên có bản ghi nạp hướng dẫn chứa dòng quy tắc không ('co'), không có
   * ('khong'), hay chưa quét xong ('chua-ro'). Thiếu trường này là 'khong' (fail-closed).
   */
  napQuyTac?: 'co' | 'khong' | 'chua-ro'
}

export type PhuThuoc = {
  mo: boolean
  now: () => number
  kho: { get(k: string): Promise<unknown>; set(k: string, v: unknown): Promise<void> }
  duLieu: (sessionId: string) => DuLieuPhien | null
  /** Trạng thái agent hỏi mới từ Orca ngay lúc này (agents.list). */
  trangThaiMoi: (workspaceId: string, sessionId: string) => Promise<TrangThai | null>
  gui: (idOrca: string) => Promise<{ ok: boolean; ma?: string }>
  /** Dòng quy tắc còn trên đĩa không: null là còn, không thì lý do khóa (mặc định `kiemQuyTacDia`). */
  kiemQuyTac: (duongWs: string | undefined, agent: string) => Promise<string | null>
  hen: (fn: () => void, ms: number) => void
  log: (s: string) => void
}

/**
 * Tệp quy tắc theo từng tầng, mỗi tầng là danh sách ứng viên THEO ĐÚNG THỨ TỰ agent chọn (agent chỉ
 * dùng tệp đầu tiên có nội dung ở mỗi tầng):
 * - Claude Code: dự án `CLAUDE.md`; chung `CLAUDE.md` trong `CLAUDE_CONFIG_DIR` (mặc định `~/.claude`).
 * - Codex: mỗi thư mục chọn tối đa một tệp, `AGENTS.override.md` khác rỗng thì THAY `AGENTS.md`
 *   (cả ở dự án lẫn `CODEX_HOME`, mặc định `~/.codex`); "rỗng" theo Rust `trim` (Unicode White_Space,
 *   KHÔNG gồm BOM U+FEFF, có gồm U+0085).
 * - Antigravity: không có tầng nào được công nhận (nhật ký phiên không ghi phần quy tắc đã nạp nên
 *   không có bằng chứng; xem quy-tac.ts).
 * Phần kiểm trên đĩa này chỉ để TẮT được làm ấm khi dòng bị gỡ; nó không bao giờ tự mở: mở cần bằng
 * chứng phiên đã nạp dòng (DuLieuPhien.napQuyTac, đọc từ nhật ký của chính phiên đó).
 */
type MoiTruong = Record<string, string | undefined>
type UngVien = { duong: string; nhan: string }
export type TangQuyTac = { ten: 'dự án' | 'hướng dẫn chung'; ungVien: UngVien[] }

export function tangQuyTac(agent: string, duongWs: string, env: MoiTruong = process.env, home: string = os.homedir()): TangQuyTac[] {
  const tang = (ten: TangQuyTac['ten'], goc: string, nhanGoc: string | null, tep: string[]): TangQuyTac => ({
    ten,
    ungVien: tep.map((t) => ({ duong: path.join(goc, t), nhan: nhanGoc ? `${nhanGoc}/${t}` : t }))
  })
  if (agent === 'claude') {
    const cfg = env.CLAUDE_CONFIG_DIR
    return [
      tang('dự án', duongWs, null, ['CLAUDE.md']),
      tang('hướng dẫn chung', cfg || path.join(home, '.claude'), cfg ? '$CLAUDE_CONFIG_DIR' : '~/.claude', ['CLAUDE.md'])
    ]
  }
  if (agent === 'codex') {
    const ch = env.CODEX_HOME
    const tep = ['AGENTS.override.md', 'AGENTS.md']
    return [tang('dự án', duongWs, null, tep), tang('hướng dẫn chung', ch || path.join(home, '.codex'), ch ? '$CODEX_HOME' : '~/.codex', tep)]
  }
  return []
}

/** Đọc một tệp quy tắc: vắng (ENOENT/ENOTDIR), lỗi (mọi lỗi khác, kể cả không phải UTF-8 hợp lệ), hay chữ. */
async function docTepQuyTac(duong: string): Promise<{ loai: 'vang' } | { loai: 'loi'; ma: string } | { loai: 'chu'; chu: string }> {
  let buf: Buffer
  try {
    buf = await fs.readFile(duong)
  } catch (e) {
    const ma = String((e as { code?: string }).code ?? 'loi')
    return ma === 'ENOENT' || ma === 'ENOTDIR' ? { loai: 'vang' } : { loai: 'loi', ma }
  }
  try {
    // Giữ BOM (ignoreBOM): tệp chỉ có BOM là tệp CÓ nội dung với Codex.
    return { loai: 'chu', chu: new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(buf) }
  } catch {
    return { loai: 'loi', ma: 'không phải UTF-8 hợp lệ' }
  }
}

/** Rỗng theo cách agent bỏ qua tệp (Rust `str::trim`: Unicode White_Space; BOM không phải khoảng trắng). */
const rong = (s: string) => /^\p{White_Space}*$/u.test(s)

/**
 * Tầng chọn tệp nào và tệp đó có dòng quy tắc có hiệu lực không. Lỗi đọc một ứng viên thì KHÔNG xét
 * tiếp tệp sau (agent có thể đã đọc được tệp đó): kết quả là "lỗi", không chắc.
 */
async function xetTang(t: TangQuyTac): Promise<{ kq: 'co' | 'khong'; tep: string } | { kq: 'loi'; tep: string; ma: string } | { kq: 'khong-tep' }> {
  for (const u of t.ungVien) {
    const r = await docTepQuyTac(u.duong)
    if (r.loai === 'vang') continue
    if (r.loai === 'loi') return { kq: 'loi', tep: u.nhan, ma: r.ma }
    if (rong(r.chu)) continue
    return { kq: coQuyTacVanBan(r.chu) ? 'co' : 'khong', tep: u.nhan }
  }
  return { kq: 'khong-tep' }
}

/**
 * Dòng quy tắc còn trên đĩa ở tầng dự án hoặc hướng dẫn chung không: null là còn; không thì trả lý do
 * khóa nêu đúng tệp (nhãn `~/…`, `$CLAUDE_CONFIG_DIR/…`, `$CODEX_HOME/…`, không lộ đường tuyệt đối).
 */
export async function kiemQuyTacDia(duongWs: string | undefined, agent: string, env: MoiTruong = process.env, home: string = os.homedir()): Promise<string | null> {
  if (agent === 'antigravity') return LY_DO_ANTIGRAVITY
  if (!duongWs) return 'Chưa biết thư mục workspace của phiên này: không kiểm được dòng quy tắc [phien-cache].'
  const tang = tangQuyTac(agent, duongWs, env, home)
  if (!tang.length) return 'Chỉ làm ấm được phiên Claude, Codex.'
  const kq = await Promise.all(tang.map(xetTang))
  if (kq.some((k) => k.kq === 'co')) return null
  const loi = kq.flatMap((k) => (k.kq === 'loi' ? [`${k.tep} (${k.ma})`] : []))
  if (loi.length) return `Không đọc chắc được tệp quy tắc ${loi.join(', ')}: khóa cho an toàn.`
  const ten = (k: (typeof kq)[number], i: number) =>
    k.kq === 'khong' ? (k.tep.endsWith('AGENTS.override.md') ? `${k.tep}, Codex đọc tệp này thay AGENTS.md` : k.tep) : tang[i].ungVien[tang[i].ungVien.length - 1].nhan
  return `Chưa có ${DONG_QUY_TAC} ở cả dự án (${ten(kq[0], 0)}) lẫn hướng dẫn chung (${ten(kq[1], 1)}).`
}

export const DONG_QUY_TAC = 'dòng quy tắc [phien-cache] (dòng có «Chỉ trả lời … "."», ngoài chú thích và khối mã)'
export const LY_DO_ANTIGRAVITY =
  'Antigravity không ghi phần quy tắc đã nạp vào nhật ký phiên, nên chưa chứng minh được phiên đã nạp dòng [phien-cache]: chưa làm ấm được.'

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
    if (!['claude', 'codex', 'antigravity'].includes(dl.agent)) return 'Chỉ làm ấm được phiên Claude, Codex, Antigravity.'
    if (dl.dieuPhoi) return 'Đây là phiên điều phối (đã giao việc cho worker): không làm ấm.'
    if (dl.chuaRoDieuPhoi) return 'Đang kiểm lịch sử phiên (có phải phiên điều phối không): thử lại sau ít phút.'
    return (await this.lyDoQuyTac(dl)) ?? null
  }

  /**
   * Lớp quy tắc, một nguồn cho bảng, lệnh bật và lớp 1 khi đang chạy: phải có bằng chứng phiên đã nạp
   * dòng (nhật ký của chính phiên) VÀ dòng vẫn còn trên đĩa. Null là đạt.
   */
  private async lyDoQuyTac(dl: DuLieuPhien): Promise<string | null> {
    if (dl.agent === 'antigravity') return LY_DO_ANTIGRAVITY
    if (dl.napQuyTac === 'chua-ro') return 'Đang kiểm nhật ký phiên (phiên đã nạp dòng quy tắc [phien-cache] chưa): thử lại sau ít phút.'
    if (dl.napQuyTac !== 'co') {
      const tep = dl.agent === 'codex' ? 'AGENTS.md của dự án hoặc ~/.codex/AGENTS.md' : 'CLAUDE.md của dự án hoặc ~/.claude/CLAUDE.md'
      return `Nhật ký phiên chưa cho thấy phiên đã nạp ${DONG_QUY_TAC}. Thêm dòng vào ${tep} rồi mở phiên mới (phiên mở trước khi thêm dòng chưa nạp nó).`
    }
    return this.p.kiemQuyTac(dl.duongWs, dl.agent)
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
        // Lớp 1: phiên đã nạp dòng quy tắc và dòng vẫn còn ở tệp dự án hoặc hướng dẫn chung; không thì
        // tự tắt (chưa quét xong nhật ký thì chỉ chờ, không gửi).
        const lyDoQt = await this.lyDoQuyTac(dl)
        if (lyDoQt) {
          if (dl.napQuyTac !== 'chua-ro') await this.sua(sid, (x) => ({ ...x, bat: false, tatLyDo: lyDoQt, tatLuc: now }))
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
