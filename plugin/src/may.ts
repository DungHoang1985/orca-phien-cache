// Lối cho máy (anh Dũng 16/12/2026: bật/tắt làm ấm giao Thủy Còi phụ trách). Chỉ worker dùng
// (có `node:`; bảng không được nhập tệp này, phép kiểm hoan-thien.test.ts chặn).
//
// 1. Yêu cầu `phien.may`: danh sách phiên cho máy đọc, gọi bằng
//      orca plugin dev request local.phien-cache phien.may --json
// 2. Bật/tắt làm ấm theo sessionId (yêu cầu có sẵn `lamAm.dat`):
//      orca plugin dev request local.phien-cache lamAm.dat --data "{\"sessionId\":\"<id>\",\"bat\":true}" --json
// 3. Tệp %LOCALAPPDATA%\phien-cache\sap-nguoi.json: phiên sắp nguội, ghi lại mỗi phút (và ngay khi
//    danh sách đổi), để lịch theo dõi của Thủy Còi đọc mà không tốn token gọi Orca.
//
// Phiên đã nguội quá 1 giờ không có trong danh sách (theo-doi.ts conHien, anh Dũng 16/12/2026).
//
// RIÊNG TƯ: chỉ có id, tên dự án / workspace, loại agent, trạng thái, giờ, cờ. Không có tiêu đề phiên.
import { promises as fs } from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { canBaoSapNguoi, SAP_NGUOI_MS } from './model'
import type { CongTac } from './protocol'
import type { DongTom } from './theo-doi'

export const PHIEN_BAN_MAY = 1

export type DongMay = {
  sessionId: string
  /**
   * Id phiên chat của Orca để NHẬN DIỆN phiên (báo cáo của Thủy Còi, `orca agent show`); KHÔNG phải quyền gửi tin làm
   * ấm (chỉ cổng lam-am-chay.ts guiNeuDuoc gửi). Chỉ đưa id đã qua phần tĩnh của cổng; null nếu chưa xác minh.
   */
  idOrca: string | null
  duAn: string
  workspace: string
  agent: string
  /** Trạng thái agent theo Orca: working / waiting / blocked / done. */
  trangThai: string
  /** theo-doi, hoặc lý do không có số (chua-nhan-ra, khong-theo-doi-duoc, …). */
  tinhTrang: string
  /** Số phút còn lại tới lúc nguội, làm tròn xuống; 0 là đã nguội; null là không biết. */
  phutCon: number | null
  /** Giờ nguội (ms từ 1970); null là không biết. */
  hetLuc: number | null
  /** Hạn cache là ước lượng (Codex, Antigravity), không biết chắc. */
  uocLuong: boolean
  /** Phiên là một cuộc chạy lịch tự động (không báo sắp nguội). */
  lichTuDong: boolean
  sapNguoi: boolean
  daNguoi: boolean
  /** Đang bật làm ấm. */
  lamAm: boolean
  /** Không bật được làm ấm lúc này; lý do ở `khoaLyDo`. Phiên không làm ấm được (loại agent, không có số) cũng là khóa. */
  khoa: boolean
  khoaLyDo: string | null
}

/** Phút còn lại tới lúc nguội: làm tròn xuống (báo sớm hơn là muộn hơn), không âm. */
export function phutCon(hetLuc: number | undefined, now: number): number | null {
  if (hetLuc === undefined || !Number.isFinite(hetLuc)) return null
  return Math.max(0, Math.floor((hetLuc - now) / 60_000))
}

export function dongMay(d: DongTom & { sessionId: string }, now: number, ct: CongTac | undefined, idOrca: string | undefined): DongMay {
  const coSo = d.tinhTrang === 'theo-doi' && !!d.cache
  const kind = coSo ? d.cache!.kind : undefined
  return {
    sessionId: d.sessionId,
    idOrca: idOrca ?? null,
    duAn: d.duAn ?? d.workspace,
    workspace: d.workspace,
    agent: d.agent,
    trangThai: d.trangThai,
    tinhTrang: d.tinhTrang,
    phutCon: kind === 'cold' ? 0 : coSo ? phutCon(d.cache!.hetLuc, now) : null,
    hetLuc: coSo ? (d.cache!.hetLuc ?? null) : null,
    uocLuong: coSo ? d.cache!.uocLuong === true : false,
    lichTuDong: d.lichTuDong === true,
    sapNguoi: canBaoSapNguoi(d),
    daNguoi: kind === 'cold',
    lamAm: ct?.bat === true,
    khoa: ct ? !ct.bat && !!ct.khoaLyDo : true,
    khoaLyDo: ct ? ct.khoaLyDo : d.tinhTrang === 'theo-doi' ? 'Loại agent này không làm ấm.' : 'Chưa có số liệu của phiên này.'
  }
}

/** Nội dung tệp sap-nguoi.json: chỉ phiên sắp nguội, xếp phiên nguội sớm nhất lên đầu. */
export function noiDungSapNguoi(ds: DongMay[], now: number) {
  const sap = ds.filter((x) => x.sapNguoi).sort((a, b) => (a.hetLuc ?? Infinity) - (b.hetLuc ?? Infinity))
  return {
    phienBan: PHIEN_BAN_MAY,
    capNhat: new Date(now).toISOString(),
    capNhatMs: now,
    nguongPhut: SAP_NGUOI_MS / 60_000,
    soPhienTheoDoi: ds.length,
    soSapNguoi: sap.length,
    sapNguoi: sap
  }
}

/** Đường tệp; biến `PHIEN_CACHE_SAP_NGUOI` (đường đầy đủ) thay được, dùng cho phép kiểm. */
export function duongSapNguoi(env: Record<string, string | undefined> = process.env): string {
  if (env.PHIEN_CACHE_SAP_NGUOI) return env.PHIEN_CACHE_SAP_NGUOI
  const goc = env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local')
  return path.join(goc, 'phien-cache', 'sap-nguoi.json')
}

/** Ghi trọn tệp: ghi tệp tạm rồi đổi tên, người đọc không bao giờ thấy tệp ghi dở. KHÔNG gọi chồng cho cùng một
 *  tệp (tệp tạm dùng chung; Windows còn báo EPERM khi hai lần đổi tên vào cùng đích): đi qua TepSapNguoi (xếp hàng). */
export async function ghiNguyenTu(duong: string, noiDung: unknown): Promise<void> {
  await fs.mkdir(path.dirname(duong), { recursive: true })
  const tam = `${duong}.${process.pid}.tam`
  await fs.writeFile(tam, JSON.stringify(noiDung, null, 1), 'utf8')
  await fs.rename(tam, duong)
}

/** Ghi tệp sắp nguội mỗi `moiMs` (mặc định 1 phút), và ngay khi danh sách sắp nguội đổi. */
export class TepSapNguoi {
  private lanCuoi = 0
  private dauCu = ''
  constructor(
    private duong: string,
    private ghi: (duong: string, nd: unknown) => Promise<void> = ghiNguyenTu,
    private moiMs = 60_000
  ) {}

  private hang: Promise<unknown> = Promise.resolve()
  /** Xếp hàng: `capNhat` của worker có thể chạy chồng (hẹn giờ + sự kiện). Hai lần ghi chồng dùng chung tệp tạm:
   *  lần sau đổi tên tệp đã bị lần đầu đổi đi → `[loi] sapNguoi.json ENOENT` thưa thớt trong log (18/12/2026). */
  capNhat(ds: DongMay[], now: number): Promise<boolean> {
    const p = this.hang.then(() => this.capNhatMot(ds, now))
    this.hang = p.catch(() => {})
    return p
  }

  private async capNhatMot(ds: DongMay[], now: number): Promise<boolean> {
    const nd = noiDungSapNguoi(ds, now)
    const dau = JSON.stringify(nd.sapNguoi.map((x) => [x.sessionId, x.phutCon, x.trangThai, x.lamAm]))
    if (dau === this.dauCu && now - this.lanCuoi < this.moiMs) return false
    await this.ghi(this.duong, nd)
    this.dauCu = dau
    this.lanCuoi = now
    return true
  }
}
