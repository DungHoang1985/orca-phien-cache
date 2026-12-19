// Tự đặt tên phiên chat mới theo "dự án + số thứ tự trong ngày" (anh Dũng chọn 3A, 15/12/2026).
// Ví dụ: `orca-phien-cache #3 · 15/12`.
//
// Plugin không có lệnh đổi tên chat, nên worker gọi `orca chat rename` (anh Dũng duyệt cách này).
// Luật để không đụng phiên cũ hay tên anh tự đặt:
// - chỉ phiên chat (paneKey `structured-agent-session-<id Orca>:…`);
// - chỉ phiên có lượt đầu tiên SAU lúc bật tính năng (đọc giờ ở đầu tệp nhật ký);
// - mỗi phiên chỉ đổi một lần (nhớ trong storage, giữ qua lần khởi động lại worker).
// RIÊNG TƯ: tên chỉ gồm tên dự án, số và ngày; không đọc tiêu đề hay nội dung phiên.
import { execFile } from 'node:child_process'
import { promises as fs } from 'node:fs'
import * as path from 'node:path'

export const KHOA_BAT_LUC = 'datTen.batLuc'
export const KHOA_DA_DAT = 'datTen.daDat'
export const KHOA_DEM = 'datTen.dem'

export type Kho = { get(k: string): Promise<unknown>; set(k: string, v: unknown): Promise<void> }

const PANE = /^structured-agent-session-([0-9a-f-]{36}):/i

/** Id Orca của phiên chat từ paneKey; không phải chat thì null. */
export function idChat(paneKey: string | undefined): string | null {
  const m = PANE.exec(paneKey ?? '')
  return m ? m[1].toLowerCase() : null // một chat, một khóa (kiểm mù Neon: chữ hoa/thường thành hai khóa)
}

const hai = (n: number) => String(n).padStart(2, '0')
export const ngayKhoa = (t: number) => {
  const d = new Date(t)
  return `${d.getFullYear()}-${hai(d.getMonth() + 1)}-${hai(d.getDate())}`
}

export function tenPhien(duAn: string, so: number, t: number): string {
  const d = new Date(t)
  const sach = duAn.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 60) || 'phien'
  return `${sach} #${so} · ${hai(d.getDate())}/${hai(d.getMonth() + 1)}`
}

/** Giờ của lượt đầu trong tệp nhật ký: đọc tối đa 64 KB đầu tệp. */
export async function gioDauTep(file: string): Promise<number | undefined> {
  const fh = await fs.open(file, 'r')
  try {
    const buf = Buffer.alloc(64 * 1024)
    const { bytesRead } = await fh.read(buf, 0, buf.length, 0)
    const text = buf.subarray(0, bytesRead).toString('utf8')
    for (const l of text.split('\n').slice(0, -1)) {
      try {
        const o = JSON.parse(l)
        const s = o.timestamp ?? o.created_at ?? o.payload?.timestamp
        const t = typeof s === 'string' ? Date.parse(s) : NaN
        if (Number.isFinite(t)) return t
      } catch {
        /* dòng hỏng: bỏ */
      }
    }
    return undefined
  } finally {
    await fh.close()
  }
}

/** Đường tới orca.exe: biến Orca cấp, rồi chỗ cài mặc định. */
export function duongOrca(): string {
  const la = process.env.LOCALAPPDATA ?? path.join(process.env.USERPROFILE ?? '', 'AppData', 'Local')
  const macDinh = path.join(la, 'Programs', 'orca', 'resources', 'bin', 'orca.exe')
  // Biến môi trường chỉ được nhận khi trỏ đúng tệp tên orca.exe (Codex review: không dùng đường
  // dẫn chương trình chưa kiểm). Không thì dùng chỗ cài mặc định.
  const bien = process.env.ORCA_CLI_COMMAND
  return bien && path.isAbsolute(bien) && path.basename(bien).toLowerCase() === 'orca.exe' ? bien : macDinh
}

export type ChayDoiTen = (idOrca: string, ten: string) => Promise<boolean>

export const doiTenThat: ChayDoiTen = (idOrca, ten) =>
  new Promise((ok) => {
    execFile(duongOrca(), ['chat', 'rename', '--session', idOrca, '--name', ten, '--json'], { timeout: 15_000, windowsHide: true }, (loi, out) => {
      ok(!loi && /"applied"\s*:\s*true/.test(String(out)))
    })
  })

export class DatTen {
  private dangXuLy = new Set<string>()
  /** Mọi lần xét chạy nối tiếp: hai phiên mới cùng lúc không được lấy trùng số thứ tự. */
  private hang: Promise<unknown> = Promise.resolve()

  constructor(
    private kho: Kho,
    private doiTen: ChayDoiTen,
    private now: () => number = Date.now,
    private log: (s: string) => void = () => {}
  ) {}

  /** Phiên này đã xét xong chưa (đã đặt tên, hay chắc là phiên cũ). */
  async daXet(idOrca: string): Promise<boolean> {
    const da = ((await this.kho.get(KHOA_DA_DAT)) as string[] | null) ?? []
    return da.includes(idOrca)
  }

  /** Bật tính năng lần đầu: ghi mốc giờ. Phiên có lượt đầu trước mốc này không bao giờ bị đổi tên. */
  async damBaoMoc(): Promise<number> {
    const v = await this.kho.get(KHOA_BAT_LUC)
    if (typeof v === 'number') return v
    const t = this.now()
    await this.kho.set(KHOA_BAT_LUC, t)
    return t
  }

  /**
   * Xét một phiên. `tep` là tệp nhật ký (đã ghép bằng sessionId), `duAn` tên dự án của workspace.
   * Trả tên đã đặt, hoặc null nếu không đặt.
   */
  xet(idOrca: string, tep: string | null, duAn: string): Promise<string | null> {
    const viec = this.hang.then(() => this.xetMot(idOrca, tep, duAn))
    this.hang = viec.catch(() => {})
    return viec
  }

  private async xetMot(idOrca: string, tep: string | null, duAn: string): Promise<string | null> {
    if (!tep || this.dangXuLy.has(idOrca)) return null
    this.dangXuLy.add(idOrca)
    try {
      const da = ((await this.kho.get(KHOA_DA_DAT)) as string[] | null) ?? []
      if (da.includes(idOrca)) return null
      const moc = await this.damBaoMoc()
      const dau = await gioDauTep(tep)
      if (dau === undefined || dau < moc) {
        // Phiên cũ (hay chưa đọc được giờ): ghi nhớ là đã xét nếu chắc là cũ, để khỏi đọc lại.
        if (dau !== undefined) await this.kho.set(KHOA_DA_DAT, [...da, idOrca].slice(-500))
        return null
      }
      const hom = ngayKhoa(this.now())
      const dem = ((await this.kho.get(KHOA_DEM)) as { ngay: string; theo: Record<string, number> } | null) ?? { ngay: hom, theo: {} }
      const theo = dem.ngay === hom ? { ...dem.theo } : {}
      const so = (theo[duAn] ?? 0) + 1
      const ten = tenPhien(duAn, so, this.now())
      if (!(await this.doiTen(idOrca, ten))) {
        this.log('[datTen] loi')
        return null // lần sau thử lại
      }
      theo[duAn] = so
      await this.kho.set(KHOA_DEM, { ngay: hom, theo })
      await this.kho.set(KHOA_DA_DAT, [...da, idOrca].slice(-500))
      return ten
    } finally {
      this.dangXuLy.delete(idOrca)
    }
  }
}
