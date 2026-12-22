// Phần Key API của worker (THIET-KE.md §5–8): kho key, cổng nội bộ, khuyến mại, lệnh cho bảng.
// - Lệnh `key.*`, `chuoi.*`, `model.*`, `cong.*`, `km.*` chỉ nhận từ panel `key-api` (lọc contributionId).
// - Mọi handler bọc try/catch và chỉ trả mã; không bao giờ trả `e.message` hay key đầy đủ.
// - Bước 0: `secrets.protection` khác `os-keyring` → khóa ghi key và KHÔNG khởi động cổng.
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { OrcaWorkerApi } from 'orca/worker'
import './giao-thuc'
import type { DongKey, TrangThaiCong } from './giao-thuc'
import { BoChe } from './che'
import { chepClipboard, type Chep } from './chep'
import { lenhOpencode, MAU_OPENCODE } from './huong-dan'
import { Cong, CAU_HINH_MAC_DINH, type CauHinhCong, type Chuoi } from './cong'
import { taoGhiCred } from './cred'
import { docThan, LoiGoiRa, taoGoiRa, type GoiRa, type TuyChonGoiRa } from './goi-ra'
import { isKeyAuthError, isPaymentRequiredError } from './loi'
import { giongBiMat, KhoKey, type GhiCred } from './kho-key'
import { KhuyenMai, KM_DICH } from './khuyen-mai'
import { MAU_TEN_MIEN } from './km-loc'
import { jsonThuan, KhoGhi, LoiGhi } from './json-thuan'
import { chuoiViec, dichMacDinh, DS_VIEC, KHOA_PB_MODEL, MAC_DINH_CU, MODEL_DE_XUAT, PHIEN_BAN_CHUOI, PHIEN_BAN_MODEL, TEN_CHUOI_VIEC, tuBat } from './model-de-xuat'
import {
  canKiemIp,
  canTaiKhoan,
  datNhaKhac,
  dichNha,
  DS_NHA,
  dsNhaDayDu,
  doiDichThu,
  gocCuaNha,
  idTuHost,
  hostCuaBase,
  kiemBaseKhac,
  kiemLinkKhac,
  laNha,
  lyDoKhoaGui,
  MAU_ID_KHAC,
  MAU_TEN_NHA,
  MODEL_MOI,
  modelHopLe,
  nhaCua,
  phieuGui,
  tachDich,
  TOI_DA_ID_XAC_NHAN,
  TOI_DA_NHA_KHAC,
  type IdNha,
  type NhaKhacLuu
} from './nha-cung-cap'

export const PANEL_KEY = 'key-api'
/** Hình dạng một lệnh của bảng: CHỈ các trường này, mỗi trường qua phép kiểm của nó; trường thừa hay thiếu trường bắt buộc →
 *  `lenh_sai`. Trường tùy chọn: bọc `tuyChon(...)` (vắng được; có thì phải qua phép kiểm). */
type KiemTruong = ((v: unknown) => boolean) & { tuyChon?: true }
type Hinh = Record<string, KiemTruong>
const tuyChon = (f: (v: unknown) => boolean): KiemTruong => Object.assign((v: unknown) => f(v), { tuyChon: true as const })
export const dungHinh = (i: unknown, h: Hinh): boolean =>
  !!i &&
  typeof i === 'object' &&
  !Array.isArray(i) &&
  Object.keys(i).every((k) => Object.prototype.hasOwnProperty.call(h, k)) &&
  Object.entries(h).every(([k, f]) => (Object.prototype.hasOwnProperty.call(i, k) ? f((i as Record<string, unknown>)[k]) : f.tuyChon === true))
const laIdLenh = (v: unknown) => typeof v === 'string' && v.length > 0 && v.length <= 64
const KHOA_MODEL = 'keyApi.models'
const KHOA_CHUOI = 'keyApi.chuoi'
/** Dấu phiên bản chuỗi RỜI của định dạng lượt 1 (c3f9407): chỉ ĐỌC để nhận diện (không ghi nữa); lần ghi chuỗi hợp lệ kế
 *  tiếp chuyển nó vào `mac-dinh.pb` (xác nhận hẹp PR #8 lượt 2, A2: bỏ qua dấu này từng nâng lại chuỗi anh đã cắt). */
const KHOA_PB_CU = 'keyApi.phienBanChuoi'
const KHOA_NGAN_SACH = 'keyApi.nganSach'
const KHOA_TRANG_THAI = 'keyApi.trangThai'
/** Cấu hình «nhà khác» anh tự nhập (không có key): tên, URL gốc, link lấy key, đã xác nhận tên miền chưa. */
export const KHOA_NHA_KHAC = 'keyApi.nhaKhac'
const NGAN_SACH_MAC_DINH = { key: 500, nha: 1000, tong: 2000 }
const MAU_TEN_CHUOI = /^[a-z0-9-]{1,32}$/
/** Lệnh chỉ đọc (bảng hỏi thường xuyên): không ghi log mỗi lần. */
/** goi_cong.py nằm cạnh thư mục plugin trong repo: lấy theo chỗ worker này đang chạy (không ghi cứng ổ đĩa). */
const GOI_CONG = fileURLToPath(new URL('../../../cong-cu/key-api/goi_cong.py', import.meta.url))

const LENH_DOC = new Set(['key.ds', 'chuoi.ds', 'cong.trangThai', 'km.ds'])

export type TuyChonKeyApi = {
  /** Ghi đè cổng (phép thử dùng 0 = cổng ngẫu nhiên). */
  cong?: number
  cfg?: Partial<CauHinhCong>
  ghiCred?: GhiCred
  /** Đích thêm cho goiRa (chỉ phép thử: máy chủ giả). */
  dichThem?: string[]
  /** CHỈ PHÉP THỬ: đổi URL thật của nhà sang máy chủ giả SAU khi phiếu gửi đã xét (theo nhà / theo origin). */
  baseThu?: Record<string, string>
  gocThu?: Record<string, string>
  /** Chỉ phép thử: bộ phân giải DNS giả cho tên máy nhà tự nhập. */
  phanGiai?: TuyChonGoiRa['phanGiai']
  now?: () => number
  /** Chỉ phép thử: đồng hồ đơn điệu của cổng (không truyền thì đi cùng `now`). */
  mono?: () => number
  /** Chỉ phép thử: đồng hồ khởi động (chạy cả lúc máy ngủ); không truyền thì đi cùng `mono`. */
  khoiDong?: () => number
  /** Chỉ phép thử: thay đường dẫn goi_cong.py và việc chép vào clipboard thật. */
  goiCong?: string
  chep?: Chep
  /** Chỉ phép thử: báo mỗi đối tượng cổng vừa tạo (kiểm không còn cổng mồ côi, và tự đóng hết khi phép thử trượt). */
  khiTaoCong?: (c: Cong) => void
}

type The = {
  cong: Cong | null
  hen: ReturnType<typeof setInterval>[]
  dangChay: boolean
  /** Tín hiệu hủy theo vòng đời worker: mọi lệnh gọi mạng (key.thu, tải tin) gắn vào đây (điểm 14). */
  song: AbortController
  /** Dừng cổng và ghi trạng thái lần cuối (điểm 5). */
  dongVaLuu: () => Promise<void>
}
let the: The | null = null

/** Tên máy sẽ nhận key của một nhà (bảng hiện và anh xác nhận đúng chuỗi này). */
const hostCuaNha = (n: { baseUrl: string }) => hostCuaBase(n.baseUrl)

class LoiQuyen extends Error {
  code = 'not_permitted'
  constructor() {
    super('not_permitted')
  }
}

export async function kichHoatKeyApi(orca: OrcaWorkerApi, tc: TuyChonKeyApi = {}): Promise<void> {
  const now = tc.now ?? Date.now
  const che = new BoChe()
  const log = (s: string) => orca.log(che.day(s))
  /** Chữ tự nhập hay tải về: không chứa mảnh bí mật nào đang giữ (kiểm ở cửa vào, cho mã lỗi dễ hiểu). */
  const sach = (s: string) => !che.coManh(s)
  // KHO GHI DUY NHẤT (NGUYEN-NHAN-GOC.md §3): mọi lần ghi `keyApi.*` và mọi lần nhận bí mật mới chạy dưới một
  // khóa; lần ghi dính mảnh bí mật bị từ chối; nạp thiếu bí mật thì không nhận chữ mới. Không sửa dữ liệu đã lưu.
  let napDu = (): boolean => false
  const luuTru = new KhoGhi(orca.storage as any, (s) => che.coManh(s), () => napDu(), new Set([KHOA_TRANG_THAI]))
  const kho = new KhoKey(orca, luuTru, che, tc.ghiCred ?? taoGhiCred(), now)
  napDu = () => kho.napDu
  const st: The = { cong: null, hen: [], dangChay: true, song: new AbortController(), dongVaLuu: async () => {} }
  /** Thế hệ của từng key (docs/PHUONG-AN-NOI-NHAN-KEY.md §10): tăng ở MỌI thay đổi trạng thái (tắt, bật, xóa). Mọi lần gửi
   *  chụp {phiên plugin, thế hệ} lúc bắt đầu; mọi kết quả chỉ áp qua `apKetQua` (xác nhận hẹp Codex lần 4: ba lượt liền kết
   *  quả cũ được áp sau khi trạng thái đã đổi). */
  const theHe = new Map<string, number>()
  const theHeCua = (id: string) => theHe.get(id) ?? 0
  /** Ảnh chụp lúc gửi: phiên plugin, thế hệ của key, và ĐỐI TƯỢNG cổng lúc đó (khởi động lại cổng — đổi cổng trong Cài đặt —
   *  thì kết quả của lần gửi trước không được áp lên cổng mới; Antigravity, PR #17 lần 7). */
  type PhienGui = { st: The; theHe: number; cong: Cong | null }
  /** HÀNG ĐỢI THEO KEY (§10; xác nhận hẹp Codex lần 5, VỪA): mọi thay đổi trạng thái của một key (tắt, bật, xóa, giới hạn ngày,
   *  xác nhận nơi nhận) và mọi lần áp kết quả cho key đó chạy NỐI TIẾP. `dangDoi`: số thay đổi trạng thái đang chờ / đang ghi
   *  theo id — trong lúc đó không chụp được phiên hợp lệ (cổng bỏ ứng viên; «Thử key» chờ ghi xong rồi mới chụp). */
  const hangKey = new Map<string, Promise<void>>()
  const dangDoi = new Map<string, number>()
  const theoKey = <T>(id: string, f: () => Promise<T> | T): Promise<T> => {
    const p = (hangKey.get(id) ?? Promise.resolve()).then(f)
    const duoi = p.then(
      () => {},
      () => {}
    )
    hangKey.set(id, duoi)
    void duoi.then(() => {
      if (hangKey.get(id) === duoi) hangKey.delete(id)
    })
    return p
  }
  /** MỘT thay đổi trạng thái của một hay nhiều key — đường DUY NHẤT để lệnh của bảng đổi dữ liệu của key đã có (phép kiểm
   *  tĩnh giữ luật: `kho.xoa`, `kho.bat`, `kho.gioiHan`, `kho.xacNhanNoiNhan` chỉ gọi bên trong). Đánh dấu `dangDoi` NGAY lúc
   *  nhận lệnh; trong hàng đợi của TỪNG key: tăng thế hệ rồi giữ hàng tới khi `f` ghi xong; gỡ dấu trong chính việc đã xếp
   *  hàng (phản biện Opus lần 6, NHẸ). Xếp hàng mọi id ĐỒNG BỘ trong một lượt nên hai lệnh nhiều id không khóa chéo nhau. */
  const doiTrangThai = <T>(ids: string | readonly string[], f: () => Promise<T>): Promise<T> => {
    const ds = [...new Set(typeof ids === 'string' ? [ids] : ids)]
    let tha: () => void = () => {}
    const xong = new Promise<void>((r) => (tha = r))
    const vao = ds.map((id) => {
      dangDoi.set(id, (dangDoi.get(id) ?? 0) + 1)
      return new Promise<void>((daVao) => {
        void theoKey(id, async () => {
          try {
            theHe.set(id, theHeCua(id) + 1)
            daVao()
            await xong
          } finally {
            const n = (dangDoi.get(id) ?? 1) - 1
            if (n > 0) dangDoi.set(id, n)
            else dangDoi.delete(id)
          }
        })
      })
    })
    return (async () => {
      try {
        await Promise.all(vao)
        return await f()
      } finally {
        tha()
      }
    })()
  }
  /** Chụp phiên ĐỒNG BỘ (cổng): đang đổi trạng thái thì trả phiên không bao giờ khớp (thế hệ -1). */
  const phienGui = (id: string): PhienGui => ({ st, theHe: dangDoi.has(id) ? -1 : theHeCua(id), cong: st.cong })
  /** ĐIỀU KIỆN DUY NHẤT «ảnh chụp còn đúng» (PR #17 lần 7: một hàm cho mọi chỗ — ngay trước khi «Thử key» gửi, lúc áp kết quả
   *  trong `apKetQua`, và cổng qua `phienConDung` trước khi gửi / lúc áp). null: còn đúng. */
  const lyDoHet = (id: string, phien: PhienGui | undefined): 'da_tat' | 'luot_het' | null => {
    if (!phien || the !== phien.st || !phien.st.dangChay || phien.st.song.signal.aborted) return 'da_tat'
    const m = kho.ds().find((x) => x.id === id)
    // Ảnh chụp KHÔNG có cổng (chụp đúng lúc cổng đang khởi động lại: `dongVaLuu` đã bỏ cổng cũ, `taoCong` chưa gắn cổng mới) cũng
    // là hết lượt: không gửi, không áp — kết quả không có cổng nào để ghi (kiểm mù Antigravity tại 86ad746, VỪA 2).
    if (dangDoi.has(id) || theHeCua(id) !== phien.theHe || !phien.cong || phien.cong !== st.cong || !m || m.choXoa) return 'luot_het'
    return null
  }
  /** Lần gửi thường đang chạy theo id: lời gọi trùng chỉ dùng chung khi CÙNG phiên và CÙNG thế hệ. */
  const dangThu = new Map<string, { phien: PhienGui; so: number | undefined; p: Promise<KqThu> }>()
  the = st

  const batTai = async () => (await orca.settings.get('taiTinKhuyenMai')) === true
  let taiBat = false
  orca.settings.onDidChange(async (c) => {
    if (c.key === 'taiTinKhuyenMai') taiBat = await batTai().catch(() => false)
    if (c.key === 'congKeyApi') await khoiDongLai()
  })
  // Đích gọi ra: chỉ nhà ĐƯỢC gửi key (nhà tự nhập phải được anh xác nhận tên miền trước), cộng nguồn tin khi bật.
  const dich = () => [...dichNha(), ...(taiBat ? KM_DICH : []), ...(tc.dichThem ?? [])]
  // Tên máy nhà tự nhập: kiểm IP công cộng ngay lúc kết nối (kiểm mù PR #8, VỪA).
  const goiRa: GoiRa = taoGoiRa(dich, {
    kiemIp: canKiemIp,
    phanGiai: tc.phanGiai,
    ...(tc.baseThu || tc.gocThu ? { doiDich: doiDichThu(tc.baseThu, tc.gocThu), dichThu: () => tc.dichThem ?? [] } : {})
  })
  const km = new KhuyenMai(goiRa, luuTru, batTai, now, log, st.song.signal, sach)

  // Bảng model và chuỗi (không bí mật) trong storage.
  let models: Record<string, boolean> = {}
  let chuoi: Record<string, Chuoi> = {}
  let nganSach = { ...NGAN_SACH_MAC_DINH }
  // Chỉ kiểm CẤU TRÚC (không lọc bí mật, không ghi lại): dữ liệu đã lưu sạch theo bất biến của KhoGhi. KHÔNG đòi nhà
  // trong đích còn có: nhà tự nhập chưa nạp được (đọc lỗi) hay đã mất thì chuỗi vẫn giữ nguyên, cổng từ chối đích đó chứ
  // không thay chuỗi bằng gợi ý (kiểm mù PR #8, VỪA: bỏ cả chuỗi làm `mac-dinh` về OpenRouter, đổi nhà nhận hội thoại).
  const dangDich = (d: unknown) => typeof d === 'string' && /^[a-z0-9-]{1,46}\/./.test(d) && modelHopLe(d.slice(d.indexOf('/') + 1))
  const locChuoi = (c: Record<string, Chuoi>) =>
    Object.fromEntries(
      Object.entries(c).filter(([ten, v]) => MAU_TEN_CHUOI.test(ten) && Array.isArray(v?.dich) && v.dich.length > 0 && v.dich.every(dangDich) && (v.nhomDuPhong === null || Array.isArray(v.nhomDuPhong)))
    ) as Record<string, Chuoi>
  /** Nhà tự nhập đã lưu: chỉ nhận mục đúng mọi luật lúc thêm (URL kiểm lại; sai thì bỏ, không gửi key tới đó);
   *  mã nhà phải đúng mã sinh từ tên máy, không trùng. Cờ `daXacNhan` trong storage KHÔNG được tin: xác nhận đọc từ kho
   *  bí mật (`kho.docXacNhan`), xem nha-cung-cap.ts. */
  let nhaKhac: NhaKhacLuu[] = []
  /** Đọc `keyApi.nhaKhac` lỗi (lần nạp gần nhất): chặn mọi lần ghi danh sách nhà tới khi đọc lại được (kiểm mù PR #8,
   *  VỪA: ghi đè danh sách cũ bằng mảng rỗng làm key cũ mất liên kết). */
  let nhaKhacLoi = false
  const docNhaKhac = (v: unknown): NhaKhacLuu[] => {
    const daCo = new Set<string>()
    return (Array.isArray(v) ? v : [])
      .filter((n): n is NhaKhacLuu => {
        if (!n || typeof n !== 'object') return false
        const b = kiemBaseKhac(n.baseUrl)
        const ok =
          MAU_ID_KHAC.test(n.id) && typeof n.ten === 'string' && MAU_TEN_NHA.test(n.ten) && b.ok && b.url === n.baseUrl && idTuHost(b.host) === n.id && !daCo.has(n.id)
        if (ok) daCo.add(n.id)
        return ok
      })
      .slice(0, TOI_DA_NHA_KHAC)
      // Link lấy key đã lưu không qua luật mới (có ?token=… từ bản trước): bỏ link, GIỮ nhà (bỏ cả nhà thì key của nó
      // mất liên kết và lần ghi sau xóa hẳn cấu hình: phản biện chỉ đọc, NHẸ 5).
      .map((n) => {
        const l = kiemLinkKhac(n.linkKey)
        return { id: n.id, ten: n.ten, baseUrl: n.baseUrl, linkKey: l.ok ? l.url : '', daXacNhan: n.daXacNhan === true }
      })
  }
  /** Nơi DUY NHẤT áp xác nhận đọc từ kho bí mật vào danh sách nhà (phép kiểm tĩnh giữ luật: `datNhaKhac` chỉ gọi ở đây).
   *  Đọc xác nhận lỗi — kể cả lần đọc lại NGAY SAU khi ghi (xác nhận hẹp PR #8, audit-confirm-readback) — thì nhà coi như
   *  chưa xác nhận (không gửi) và bật `nhaKhacLoi` để lệnh bảng sau đọc lại. Trả `loi`. */
  const apXacNhan = async (ds: NhaKhacLuu[]): Promise<boolean> => {
    const { xn, loi } = await kho.docXacNhan(ds.map((n) => n.id))
    if (loi) log('[key] doc_xac_nhan_loi')
    nhaKhac = ds
    nhaKhacLoi = loi
    datNhaKhac(ds, xn)
    return loi
  }
  /** Nạp danh sách nhà và URL đã xác nhận (kho bí mật). Đọc storage lỗi: giữ bản trong bộ nhớ, đặt cờ lỗi, ném lại. */
  const napNhaKhacTu = async (get: (k: string) => Promise<unknown>) => {
    let v: unknown
    try {
      v = await get(KHOA_NHA_KHAC)
    } catch (e) {
      nhaKhacLoi = true
      throw e
    }
    await apXacNhan(docNhaKhac(v))
  }
  const napNhaKhac = () => luuTru.doc((w) => napNhaKhacTu((k) => w.get(k)))
  /** Đọc cấu hình lỗi ở lần nạp gần nhất (xác nhận hẹp PR #8, A2): mục đọc lỗi GIỮ bản đang có trong bộ nhớ (không thay
   *  bằng gợi ý, không nâng), lệnh bảng sau nạp lại; lệnh ghi cấu hình luôn đọc lại storage trong khóa ghi. */
  let cauHinhLoi = false
  /** Model đã lưu: giữ mọi mục đúng CÚ PHÁP `nhà/model` (kể cả nhà tự nhập chưa nạp được: xác nhận hẹp PR #8,
   *  audit-retry-model — lọc theo danh sách nhà chưa nạp làm rơi mục, lần ghi sau xóa hẳn). Nhà được kiểm lúc dùng (cổng). */
  const docModelLuu = (m: unknown): Record<string, boolean> | null =>
    m && typeof m === 'object' && !Array.isArray(m) ? (Object.fromEntries(Object.entries(m).filter(([k, v]) => dangDich(k) && typeof v === 'boolean')) as Record<string, boolean>) : null
  /** Model đề xuất (model-de-xuat.ts) theo luật bật sẵn (miễn phí bật; có thể tính phí tắt) — nền cho mọi bản đã lưu. */
  const modelNen = () => Object.fromEntries(MODEL_DE_XUAT.map((x) => [x.dich, tuBat(x)])) as Record<string, boolean>
  /** Model hiệu lực từ bản đọc được (null: chưa có → bảng mồi mặc định). Không bao giờ lấy bản trong bộ nhớ làm nền.
   *  Bản đã lưu từ phiên bản cũ (chưa mang `_pb === PHIEN_BAN_MODEL`): chạy chuyển đổi MỘT LẦN đặt các model `tamTat`
   *  về `false` (giữ nguyên mọi lựa chọn khác); `model.dat` đóng dấu `_pb` cùng lần ghi để lựa chọn bật lại tay giữ qua
   *  lần khởi động sau (kiểm mù Duet PR #23, NẶNG). */
  const modelTu = (m: unknown): Record<string, boolean> => {
    const daLuu = docModelLuu(m)
    if (daLuu) {
      const kq = { ...modelNen(), ...daLuu }
      if ((m as Record<string, unknown>)[KHOA_PB_MODEL] !== PHIEN_BAN_MODEL) {
        for (const x of MODEL_DE_XUAT) if (x.tamTat) kq[x.dich] = false
      }
      return kq
    }
    const batSan = new Set(MODEL_DE_XUAT.filter(tuBat).map((x) => x.dich))
    return Object.fromEntries(DS_NHA.flatMap((n) => MODEL_MOI[n].map((x) => [`${n}/${x}`, batSan.has(`${n}/${x}`)]))) as Record<string, boolean>
  }
  const chuoiGoiY = (): Record<string, Chuoi> => {
    const g: Record<string, Chuoi> = { 'mac-dinh': { dich: dichMacDinh(), nhomDuPhong: null } }
    for (const v of DS_VIEC) g[TEN_CHUOI_VIEC[v]] = { dich: chuoiViec(v), nhomDuPhong: null }
    return g
  }
  /** Chuỗi hiệu lực từ bản đã lưu (null: chưa có): gợi ý + bản đã lưu; `mac-dinh` CHƯA mang `pb` hiện hành mà còn đúng bản
   *  mặc định cũ (anh chưa sửa; gồm bản trỏ model đã bị nhà gỡ) → dùng bản gợi ý mới. Chỉ trong bộ nhớ: lúc nạp KHÔNG ghi
   *  gì (phản biện chỉ đọc: ghi lúc nạp đè được chuỗi anh vừa lưu); `pb` chỉ được đóng khi anh lưu chuỗi (`chuoi.dat`). */
  /** `pbCu`: giá trị dấu rời lượt 1 đã đọc (`undefined` = đọc LỖI → không nâng, giữ nguyên lựa chọn). */
  const chuoiHieuLuc = (c: unknown, pbCu: unknown): Record<string, Chuoi> => {
    const goiY = chuoiGoiY()
    const ra = c && typeof c === 'object' && !Array.isArray(c) ? { ...goiY, ...locChuoi(c as Record<string, Chuoi>) } : goiY
    const md = ra['mac-dinh']
    // Đã nâng theo định dạng lượt 1 (dấu rời) hay không biết (đọc dấu lỗi): không nâng.
    const daNangCu = pbCu === undefined || pbCu === PHIEN_BAN_CHUOI
    if (md && md.pb !== PHIEN_BAN_CHUOI && !daNangCu && MAC_DINH_CU.some((cu) => cu.length === md.dich.length && cu.every((x, i) => x === md.dich[i])))
      ra['mac-dinh'] = { dich: goiY['mac-dinh'].dich, nhomDuPhong: md.nhomDuPhong }
    return ra
  }
  const napCauHinh = async () => {
    let loi = false
    /** Đọc một khóa: lỗi → `undefined` (giữ bản cũ) và bật cờ; chưa có → `null`. */
    const doc = async (k: string): Promise<unknown> => {
      try {
        return (await luuTru.get(k)) ?? null
      } catch {
        loi = true
        return undefined
      }
    }
    const m = await doc(KHOA_MODEL)
    // Model đề xuất bật theo luật (miễn phí bật, có thể tính phí tắt: kiểm mù PR #8, VỪA); bản đã lưu GIỮ mọi lựa chọn.
    if (m !== undefined) models = modelTu(m)
    const c = await doc(KHOA_CHUOI)
    // Dấu rời lượt 1 chỉ cần khi `mac-dinh` chưa mang `pb` (đọc lỗi → không nâng; cờ lỗi để lệnh sau đọc lại).
    if (c !== undefined) {
      const coPb = (c as Record<string, Chuoi> | null)?.['mac-dinh']?.pb === PHIEN_BAN_CHUOI
      chuoi = chuoiHieuLuc(c, coPb ? PHIEN_BAN_CHUOI : await doc(KHOA_PB_CU))
    }
    const ns = (await doc(KHOA_NGAN_SACH)) as typeof nganSach | null | undefined
    if (ns && [ns.key, ns.nha, ns.tong].every((x) => Number.isInteger(x) && x >= 0 && x <= 1e6)) nganSach = { key: ns.key, nha: ns.nha, tong: ns.tong }
    cauHinhLoi = loi
    if (loi) log('[key] doc_cau_hinh_loi')
  }
  const daBat = () => new Set(Object.entries(models).filter(([, b]) => b).map(([k]) => k))
  let ban = false
  const baoDoi = () => {
    ban = true
    try {
      orca.panels.post('keyApi.doi', { luc: now() } as any)
    } catch {}
  }

  /** Bản trạng thái cổng cũ trong bộ nhớ (NẶNG 5). */
  let trangThaiNho: unknown = null
  /** Cổng trong Cài đặt của plugin (mặc định 3101); bảng dùng số này cho lệnh chép ở thẻ «OpenCode» khi cổng chưa chạy. */
  const congCaiDat = async (): Promise<number> => {
    const n = tc.cong ?? Number((await orca.settings.get('congKeyApi').catch(() => 3101)) ?? 3101)
    return Number.isInteger(n) && n >= 0 && n <= 65535 ? n : 3101
  }
  const taoCong = async (): Promise<void> => {
    if (!st.dangChay) return
    if (!kho.baoVe.ok) {
      log(`[cong] khoa ${(kho.baoVe as { lyDo: string }).lyDo}`)
      return
    }
    const c = new Cong(
      { ...CAU_HINH_MAC_DINH, cong: await congCaiDat(), ...tc.cfg },
      {
        token: () => kho.token,
        keys: () => kho.keyCong(),
        models: daBat,
        chuoi: () => chuoi,
        nganSach: () => nganSach,
        // Cổng chụp phiên lúc bắt đầu gửi; lượt gọi hoàn tất hợp lệ ghi «đã xác thực» QUA điểm áp duy nhất (§10).
        phienGui,
        // Ngay trước khi gửi: phiên còn chạy, thế hệ chưa đổi từ lúc chọn ứng viên, key còn, đang bật, không chờ xóa.
        // Cùng điều kiện `lyDoHet` với «Thử key», thêm «đang bật» (lệnh của bảng có thể thử key đang tắt; cổng thì không gửi).
        phienConDung: (id: string, phien?: unknown) => lyDoHet(id, phien as PhienGui | undefined) === null && !!kho.ds().find((x) => x.id === id)?.bat,
        daXacThuc: (id: string, phien?: unknown) =>
          void apKetQua(id, phien as PhienGui, async () => {
            if (kho.ds().find((m) => m.id === id)?.kiemDat === false && (await kho.danhDauKiem(id).catch(() => false))) baoDoi()
            return { ok: true }
          })
      },
      goiRa,
      che,
      now,
      log,
      () => (ban = true),
      // Đồng hồ giả của phép thử đóng luôn vai đơn điệu; chạy thật thì `tc.now` trống, cổng dùng `performance.now`.
      tc.mono ?? tc.now,
      // Đồng hồ khởi động giả đi cùng đồng hồ đơn điệu giả (máy không ngủ); chạy thật thì dùng `os.uptime`.
      tc.khoiDong ?? tc.mono ?? tc.now
    )
    tc.khiTaoCong?.(c)
    c.nap(trangThaiNho ?? (await luuTru.get(KHOA_TRANG_THAI).catch(() => null)))
    if (!st.dangChay || the !== st) return
    st.cong = c
    try {
      await c.nghe()
      // Plugin bị tắt trong lúc đang khởi động: đóng ngay, không để cổng mồ côi.
      if (!st.dangChay || the !== st) return void (await c.dong())
      log(`[cong] nghe 127.0.0.1:${c.diaChi?.port}`)
    } catch {
      // Cổng bận: báo lỗi trên bảng, không tự dò cổng khác.
    }
  }
  /** Dừng nhận, hủy lượt đang chạy, rồi ghi trạng thái lần cuối TRƯỚC khi bỏ đối tượng cổng (điểm 5). */
  const dongVaLuu = async () => {
    const c = st.cong
    if (!c) return
    await c.dong()
    st.cong = null
    // Giữ bản đếm trong bộ nhớ để cổng mới nạp lại, kể cả khi lần ghi cuối lỗi (Codex xác nhận hẹp, NẶNG 5).
    trangThaiNho = c.xuat()
    try {
      await luuTru.set(KHOA_TRANG_THAI, trangThaiNho as any)
      ban = false
    } catch {
      ban = true // lịch ghi theo lô sẽ thử ghi lại từ cổng mới
      log('[cong] luu_cuoi_loi')
    }
  }
  st.dongVaLuu = dongVaLuu
  /** Khởi động lại cổng NỐI TIẾP: hai lần đổi cổng liền nhau không chạy chồng (cổng mồ côi; kiểm mù Antigravity tại 86ad746). */
  let khoiDongTruoc: Promise<void> = Promise.resolve()
  const khoiDongLai = (bao = true): Promise<void> => {
    const p = khoiDongTruoc.then(async () => {
      await dongVaLuu()
      if (st.dangChay) await taoCong()
      if (bao) baoDoi()
    })
    khoiDongTruoc = p.catch(() => {})
    return p
  }
  // Khởi động chạy nền; lệnh cho bảng được đăng ký NGAY (đồng bộ) và chờ khởi động xong, để bảng mở sớm
  // không gặp `unknown_method` (thấy qua `orca plugin check` 17/12/2026).
  const sanSang = (async () => {
    taiBat = await batTai().catch(() => false)
    // Nhà tự nhập trước (chuỗi/model của nhà đó mới qua được tachDich).
    await napNhaKhac().catch(() => log('[key] nap_nha_khac_loi'))
    // Nạp kho trước để bộ che biết bí mật, rồi mới lọc cấu hình (model/chuỗi chứa mảnh key thì bỏ).
    await kho.nap().catch(() => log('[key] nap_kho_loi'))
    await napCauHinh().catch(() => log('[key] nap_cau_hinh_loi'))
    // Khởi động đầu qua CÙNG chuỗi nối tiếp với `khoiDongLai` (đổi `congKeyApi` đúng lúc đang khởi động không tạo hai cổng chạy
    // chồng, cổng mồ côi; xác nhận hẹp Helium tại e4376f9, NHẸ). Lượt sau đóng cổng của lượt trước.
    await khoiDongLai(false)
    if (!st.dangChay) return
    // Ghi trạng thái theo lô, tối đa 10 giây một lần. Chỉ số, mã, giờ.
    const luuLo = setInterval(() => {
      if (!ban || !st.cong) return
      ban = false
      // Lỗi lưu: dựng lại cờ để lần sau ghi lại, không bỏ qua.
      void luuTru.set(KHOA_TRANG_THAI, st.cong.xuat() as any).catch(() => {
        ban = true
        log('[cong] luu_lo_loi')
      })
    }, 10_000)
    ;(luuLo as { unref?: () => void }).unref?.()
    st.hen.push(luuLo)
    const henKm = setInterval(() => void km.henNgay().then(baoDoi).catch(() => log('[km] loi')), 60 * 60 * 1000)
    ;(henKm as { unref?: () => void }).unref?.()
    st.hen.push(henKm)
    void km.henNgay().catch(() => {})
  })().catch(() => log('[key] khoi_dong_loi'))

  /** Chỉ nhận từ panel `key-api`; lỗi chỉ thành mã (lần ghi bị KhoGhi từ chối: đúng mã của nó). Không lọc
   *  phản hồi: dữ liệu bảng lấy từ storage và bộ nhớ đã qua cửa vào (lọc ở đây từng làm mất `nganSach`). */
  const xu = <I, O>(ten: string, fn: (input: I) => Promise<O>, hinh?: Hinh) =>
    orca.panels.handle(ten as any, async (input: unknown, ctx: { panel: { contributionId: string } }) => {
      if (ctx?.panel?.contributionId !== PANEL_KEY) throw new LoiQuyen()
      // Lệnh đổi trạng thái key: ĐÚNG hình dạng khai báo, kiểm lúc chạy, trước mọi việc khác (xác nhận hẹp Codex lần 6, NẶNG).
      if (hinh && !dungHinh(input, hinh)) {
        log(`[key] ${ten} lenh_sai`)
        return jsonThuan({ ok: false, ma: 'lenh_sai' })
      }
      let ra: O
      try {
        await sanSang
        // Nạp thiếu bí mật (đọc lỗi lúc khởi động): thử nạp lại trước mỗi lệnh; đủ rồi thì nạp lại cấu hình.
        // Cả khi kho bí mật chưa đạt bảo vệ (lỗi thoáng qua lúc khởi động): nạp lại để token vào bộ che và cổng chạy.
        if (!kho.napDu || !kho.baoVe.ok) {
          await kho.nap().catch(() => log('[key] nap_kho_loi'))
          if (kho.napDu) await napCauHinh().catch(() => log('[key] nap_cau_hinh_loi'))
          if (kho.baoVe.ok && !st.cong && st.dangChay) await khoiDongLai()
        }
        if (nhaKhacLoi) await napNhaKhac().catch(() => log('[key] nap_nha_khac_loi'))
        if (cauHinhLoi && kho.napDu) await napCauHinh().catch(() => log('[key] nap_cau_hinh_loi'))
        ra = await fn((input ?? {}) as I)
        // Ghi log MÃ kết quả của lệnh đổi dữ liệu (không ghi đầu vào): tra được vì sao bảng báo lỗi (anh Dũng 18/12/2026:
        // thêm key không được mà log trống).
        if (!LENH_DOC.has(ten)) log(`[key] ${ten} ${(ra as { ok?: unknown; ma?: unknown })?.ok === false ? String((ra as { ma?: unknown }).ma ?? 'loi') : 'ok'}`)
      } catch (e) {
        if (e instanceof LoiGhi) {
          ra = { ok: false, ma: e.ma } as O
          log(`[key] ${ten} ${e.ma}`)
        }
        else {
          log(`[key] ${ten} loi_noi_bo`)
          ra = { ok: false, ma: 'loi_noi_bo' } as O
        }
      }
      return jsonThuan(ra)
    })

  const dongKey = (): DongKey[] =>
    kho.ds().map((m) => {
      const tt = st.cong?.tinhTrangKey({ id: m.id, nha: m.nha, khoa: '', bat: m.bat, duAn: m.duAn, gioiHanNgay: m.gioiHanNgay })
      // «Đã xác thực» CHỈ từ kho (`kiemDat`), mà kho chỉ được ghi qua điểm áp duy nhất (§10); không suy từ cờ trong bộ nhớ
      // của cổng (phản biện Opus lần 4: cờ đó đặt cả cho lượt về sau khi key đã bị tắt).
      // Key cũ (trước khi có trường): không biết, coi như đã kiểm; key mới thêm có `kiemDat: false` tới khi nhà xác thực.
      return { ...m, daKiem: m.kiemDat !== false, khoaGui: kho.ghimHongCua(m.id) ? 'ghim_hong' : lyDoKhoaGui({ nha: m.nha, taiKhoan: m.taiKhoan, ghim: kho.ghimCua(m.id), khoa: kho.khoaCua(m.id)?.khoa }), phanTram: tt?.phanTram ?? null, so429: tt?.so429 ?? 0, luot: tt?.luot ?? 0, maLoi: tt?.maLoi ?? null, nghiDen: tt?.nghiDen ?? null, cham90: tt?.cham90 ?? false, nghiVi: tt?.nghiVi ?? null, nghiModel: tt?.nghiModel ?? null, nghiModel402: tt?.nghiModel402 ?? null, hetMoiModel402: !!tt?.nghiModel402 && !!st.cong?.hetMoiModel402(m.id, m.nha), choModel402: !!st.cong?.choModel402(m.id, m.nha), den402: st.cong?.den402(m.id, m.nha) ?? null, thuDuoc: !!nhaCua(m.nha)?.diemThu }
    })

  xu('key.ds', async () => ({ khoa: kho.baoVe.ok ? null : (kho.baoVe as { lyDo: string }).lyDo, keys: dongKey() }))
  xu('key.them', async (i: { nha: string; nhan: string; khoa: string; duAn?: string; gioiHanNgay?: number; taiKhoan?: string; noiNhan?: string; urlNhan?: string; xacNhanKey?: string }) => {
    // Trọn gói dưới khóa ghi: dữ liệu đã lưu có mảnh của key mới thì không nhận key (không dọn gì sau đó).
    // Nhà tự nhập: URL đã xác nhận (theo kho bí mật) tính trong khóa ghi của kho; chưa xác nhận → không nhận key.
    const kq = await kho.them(
      i,
      (nha) => {
        const n = nhaCua(nha)
        return n?.tuNhap && n.daXacNhan ? n.baseUrl : null
      },
      // Nơi nhận (origin) theo cấu hình hiện hành, cùng cách tính với `goc` trên bảng (chuoi.ds): bảng gửi lại đúng chuỗi này.
      gocCuaNha
    )
    if (!kq.ok) {
      baoDoi()
      return { ok: false, ma: kq.ma }
    }
    // Chưa có token nội bộ thì tạo luôn: không có token mọi yêu cầu tới cổng bị từ chối, người dùng không biết phải
    // sang mục cổng bấm «Đổi token» (kiểm mù PR #7, VỪA 1). Tạo lỗi: key vẫn đã lưu, báo mã để bảng hướng dẫn.
    let maToken: string | undefined
    if (!kho.coToken && kho.baoVe.ok) {
      const t = await kho.doiToken().catch(() => ({ ok: false, ma: 'loi_noi_bo' }))
      if (!t.ok) maToken = t.ma ?? 'loi_noi_bo'
    }
    baoDoi()
    if (!st.cong?.diaChi && kho.baoVe.ok) await khoiDongLai()
    // `id` (mã ngẫu nhiên của dòng key, không phải key): bảng «Kiểm và lưu» gọi `key.thu` ngay trên đúng key vừa lưu.
    return maToken ? { ok: true, id: kq.id, maToken } : { ok: true, id: kq.id }
  })
  // Xóa key: CHỈ khi anh bấm «Xóa key» trên bảng. Không đường nào tự xóa / tự tắt key theo phản hồi của nhà (§10, cắt phạm
  // vi sau xác nhận hẹp Codex lần 5: yêu cầu tự xóa theo 401 cũ từng xóa được key đã kiểm thành công).
  // Lệnh xóa chỉ ĐÚNG `{ id }` (kiểm lúc chạy ở `xu`): yêu cầu mang `tuDong`, `theHe` (đường tự xin của bản trước) hay bất kỳ
  // trường thừa nào bị từ chối `lenh_sai`, key giữ nguyên (xác nhận hẹp Codex lần 6, NẶNG: worker từng bỏ qua trường thừa
  // và xóa key vừa kiểm đạt).
  xu(
    'key.xoa',
    async (i: { id: string }) => {
      const id = i.id
      // Thế hệ mới trong hàng đợi của key: kết quả của mọi lần gửi trước không được áp.
      const kq = await doiTrangThai(id, async () => {
        const r = await kho.xoa(id)
        if (r.ok) st.cong?.boKey(id)
        return r
      })
      baoDoi()
      return kq
    },
    { id: laIdLenh }
  )
  xu(
    'key.gioiHan',
    async (i: { id: string; gioiHanNgay: number | null }) => {
      // Đổi giới hạn ngày cũng là đổi trạng thái key: qua hàng đợi, tăng thế hệ (Antigravity, PR #17 lần 7).
      const kq = await doiTrangThai(i.id, () => kho.gioiHan(i.id, i.gioiHanNgay))
      baoDoi()
      return kq
    },
    { id: laIdLenh, gioiHanNgay: (v) => v === null || typeof v === 'number' }
  )
  xu(
    'key.bat',
    async (i: { id: string; bat: boolean }) => {
      // Tắt hay bật: thế hệ mới trong hàng đợi của key (bật lại không làm sống kết quả của lần gửi trước khi tắt).
      const ok = await doiTrangThai(i.id, () => kho.bat(i.id, i.bat))
      baoDoi()
      return ok ? { ok } : { ok, ma: 'khong_co' }
    },
    { id: laIdLenh, bat: (v) => typeof v === 'boolean' }
  )
  type KqThu = { ok: boolean; ma?: string }
  /** ĐIỂM ÁP DUY NHẤT của kết quả một lần gửi (§10): TRONG hàng đợi của key (sau mọi thay đổi trạng thái đã nhận), phiên
   *  plugin còn chạy và là phiên lúc gửi, thế hệ key chưa đổi, key còn và không chờ xóa — mới chạy `ap` (ghi đã kiểm, cho
   *  nghỉ / hết nghỉ). Sai thì không áp gì. Lần ghi trong `ap` cũng nằm trong hàng đợi: lệnh tắt tới sau phải chờ. */
  const apKetQua = (id: string, phien: PhienGui | undefined, ap: () => Promise<KqThu> | KqThu): Promise<KqThu> =>
    theoKey(id, () => {
      const het = lyDoHet(id, phien)
      return het ? { ok: false, ma: het } : ap()
    })
  /** «Thử key» (và lượt kiểm sau «Kiểm và lưu»): MỘT lần gửi tới điểm kiểm của nhà; kết quả áp qua `apKetQua`. */
  const thuMot = async (id: string, phien: PhienGui, so: number | undefined): Promise<KqThu> => {
    const k = kho.khoaCua(id)
    if (!k) return { ok: false, ma: 'khong_co' }
    // Chỉ điểm kiểm CÓ xác thực mới cho ra ĐẠT; nhà không có (kể cả nhà tự nhập) thì không gửi key đi, báo «chưa kiểm được».
    const nha = nhaCua(k.nha)
    const diem = nha?.diemThu
    // Cổng nơi nhận (phiếu gửi, cùng luật với cổng nội bộ): ghim chưa xác nhận nơi nhận, nơi nhận đổi, ghim lệch, nhà tự
    // nhập chưa xác nhận hay đổi URL → không gửi, trả đúng lý do.
    const pg = phieuGui(k, diem ?? '')
    if (!pg.ok) return { ok: false, ma: kho.ghimHongCua(id) ? 'ghim_hong' : pg.lyDo }
    if (!diem) return { ok: false, ma: 'thu_chua_kiem_duoc' }
    const ctl = new AbortController()
    const h = setTimeout(() => ctl.abort(), 15_000)
    // Tắt plugin thì hủy ngay (điểm 14).
    const tat = () => ctl.abort()
    st.song.signal.addEventListener('abort', tat, { once: true })
    try {
      // Xét lại ảnh chụp NGAY trước khi gửi, đồng bộ (cùng hàm với lúc áp): lệnh tắt / xóa chen vào giữa lúc chụp và lúc gửi thì
      // KHÔNG gửi key (Antigravity, PR #17 lần 7).
      const het = lyDoHet(id, phien)
      if (het) return { ok: false, ma: het }
      // `so`: số thứ tự lần gửi lấy ở `key.thu` trong CÙNG lượt hàng đợi, ngay trước khi gọi (cùng cổng với `phien.cong`): thử đạt về
      // chậm không xóa lần bị từ chối mới hơn; lời từ chối cũ không đè lần thử đạt mới hơn.
      const r = await goiRa(pg.phieu.url, { phieu: pg.phieu, signal: ctl.signal })
      // Đọc TRỌN thân rồi mới xét (không trả thân cho bảng). Đọc bị hủy (tắt plugin, quá giờ) hay lỗi giữa chừng (đứt luồng,
      // quá 4 MB) → không có kết quả, không áp gì (Antigravity: lỗi đọc thân từng rơi xuống nhánh ĐẠT).
      let than: Uint8Array
      try {
        than = await docThan(r, 4 * 1024 * 1024)
      } catch {
        if (ctl.signal.aborted && st.song.signal.aborted) return { ok: false, ma: 'da_tat' }
        return { ok: false, ma: 'khong_ket_noi' }
      }
      // Phân loại lời từ chối bằng CÙNG hàm với cổng (loi.ts): 401, hay 400/403 mà nhà nói rõ key sai → «bị từ chối»; 403/400
      // khác (thiếu quyền, chặn vùng, yêu cầu sai) → `nha_chan`, chưa đủ căn cứ để bảo xóa key (xác nhận hẹp Codex lần 6, VỪA).
      const loi = r.ok ? null : { status: r.status, message: new TextDecoder().decode(than.subarray(0, 64 * 1024)).toLowerCase(), nha: k.nha }
      // Thứ tự xét như `quyetDinhNghi` của cổng (loi.ts): cần thanh toán trước, rồi key sai.
      const ma = !loi
        ? null
        : isPaymentRequiredError(loi)
          ? 'nha_402'
          : isKeyAuthError(loi)
            ? 'key_hong'
            : r.status === 403 || r.status === 400
              ? 'nha_chan'
              : r.status === 429
                ? 'nha_429'
                : r.status === 404 || r.status === 405
                  ? 'thu_khong_ho_tro'
                  : 'nha_5xx'
      const keyThu = { id, nha: k.nha, khoa: '', bat: true }
      return await apKetQua(id, phien, async (): Promise<KqThu> => {
        // Bảng nói đúng tình trạng ngay sau «Thử key»: bị từ chối thì nghỉ, đạt thì hết nghỉ vì bị từ chối (trừ khi có lần bị
        // từ chối BẮT ĐẦU SAU lần thử này: lời từ chối mới hơn giữ nguyên).
        if (!ma) {
          // Có lượt bắt đầu SAU lần thử này bị nhà từ chối: cổng vẫn nghỉ key; báo đúng, không nói «ĐẠT: key dùng được».
          const daGo = st.cong ? st.cong.ghiThuKey(keyThu, null, so) : true
          // «Đã xác thực» chỉ ghi khi kết quả đạt này được áp (xác nhận hẹp Helium tại e4376f9, NHẸ): bị lần từ chối mới hơn chặn
          // thì không ghi, không báo đổi.
          if (!daGo) return { ok: false, ma: 'vua_bi_tu_choi' }
          await kho.danhDauKiem(id).catch(() => false)
          baoDoi()
          return { ok: true }
        }
        // MỌI 401 như nhau: key «Bị từ chối», một câu; KHÔNG giữ trạng thái «lần đầu», KHÔNG tự xóa / tự tắt key — chỉ anh bấm
        // «Xóa key» (§10, cắt phạm vi lần 5). `nha_chan` không cho nghỉ (lượt gọi thật tự phân loại theo model).
        if (ma === 'key_hong' || ma === 'nha_402') {
          // Lời từ chối của lượt thử CŨ hơn lượt thử đã áp (cổng giữ nguyên trạng thái): kết quả lượt này hết hiệu lực — không báo
          // đổi, trả `luot_het` thay vì «bị từ chối» (xác nhận hẹp Helium + Neon tại e4376f9, NHẸ).
          if (!(st.cong ? st.cong.ghiThuKey(keyThu, ma, so) : false)) return { ok: false, ma: 'luot_het' }
          baoDoi()
        }
        return { ok: false, ma }
      })
    } catch (e) {
      if (ctl.signal.aborted && st.song.signal.aborted) return { ok: false, ma: 'da_tat' }
      return { ok: false, ma: e instanceof LoiGoiRa ? (e.ma === 'chuyen_huong' || e.ma === 'ip_noi_bo' || e.ma === 'noi_nhan_lech' ? e.ma : 'khong_ket_noi') : 'loi_noi_bo' }
    } finally {
      clearTimeout(h)
      st.song.signal.removeEventListener('abort', tat)
    }
  }
  xu(
    'key.thu',
    async (i: { id: string }) => {
      const id = i.id
      // Chụp phiên VÀ bắt đầu gửi trong CÙNG một lượt của hàng đợi theo key (sau mọi lệnh tắt / bật / xóa đã nhận ghi xong):
      // không còn khe giữa lúc chụp và lúc gửi cho lệnh tắt chen vào (Antigravity, PR #17 lần 7). Chỉ phần đồng bộ (tới lúc gọi
      // goiRa) chạy trong lượt hàng đợi; chờ mạng thì ở ngoài (trả hộp `{ kq }`, không xâu chuỗi lời hứa vào hàng).
      const { kq } = await theoKey(id, (): { kq: Promise<KqThu> } => {
        // Lúc chụp còn lệnh tắt / bật / xóa khác đã nhận mà chưa ghi (vd. anh vừa bấm «Xóa key»): phiên mang thế hệ -1, `thuMot`
        // xét `lyDoHet` trước khi gửi nên KHÔNG gửi key đi (luot_het; phản biện Opus lần 6, NHẸ).
        const phien = phienGui(id)
        // Lần gửi đang chạy cho cùng id, CÙNG phiên và CÙNG thế hệ: dùng chung, không gửi thêm. Khác thế hệ (đã tắt/bật/xóa
        // từ lúc đó): gửi mới; kết quả lần cũ không được áp (apKetQua).
        // Chỉ dùng chung khi lượt đang gửi còn MỚI HƠN lần bị từ chối gần nhất: lượt bắt đầu trước một lần 401 thì kết quả đạt của
        // nó không gỡ được nghỉ — lần bấm sau 401 phải gửi lượt mới (kiểm mù Antigravity tại 86ad746, VỪA 1).
        const dang = dangThu.get(id)
        const conMoi = !!dang && !!st.cong && st.cong.moiHon(id, dang.so)
        if (dang && conMoi && dang.phien.st === phien.st && dang.phien.theHe === phien.theHe && dang.phien.cong === phien.cong) return { kq: dang.p }
        const so = st.cong?.moc()
        const p = thuMot(id, phien, so)
        const muc = { phien, so, p }
        dangThu.set(id, muc)
        void p.then(
          () => dangThu.get(id) === muc && dangThu.delete(id),
          () => dangThu.get(id) === muc && dangThu.delete(id)
        )
        return { kq: p }
      })
      return await kq
    },
    { id: laIdLenh }
  )

  // Xác nhận nơi nhận cho key từ bản cũ (ghim chưa có `goc`), theo nhà (docs/PHUONG-AN-NOI-NHAN-KEY.md §4).
  xu('key.xacNhanNoiNhan', async (i: { nha: string; noiNhan: string; urlNhan?: string; ids: string[] }) => {
    // Đổi ghim (nơi nhận) của các key được nêu: một lần đổi trạng thái qua hàng đợi của từng key, tăng thế hệ (Antigravity, PR
    // #17 lần 7). Danh sách id hỏng thì không xếp hàng gì; kho tự từ chối.
    const ids = Array.isArray(i.ids) && i.ids.length <= TOI_DA_ID_XAC_NHAN && i.ids.every((x) => typeof x === 'string') ? i.ids : []
    const kq = await doiTrangThai(ids, () =>
      kho.xacNhanNoiNhan(i, gocCuaNha, (nha) => {
        const n = nhaCua(nha)
        return n?.tuNhap && n.daXacNhan ? n.baseUrl : null
      })
    )
    baoDoi()
    if (!kq.ok) return kq
    // Không ghi được key nào: CHƯA xác nhận (mời bấm lại, không bảo xóa key). Ghi được một phần, hay có key không xác nhận được
    // (ghim hỏng, tiền tố nhà khác, URL khác): thành công CÓ ĐIỀU KIỆN, bảng nói đúng số (xác nhận hẹp Codex lần 2, VỪA).
    if (kq.so === 0 && kq.loiGhi > 0) return { ok: false, ma: 'xac_nhan_ghi_loi', so: 0, boQua: kq.boQua, loiGhi: kq.loiGhi }
    if (kq.loiGhi > 0) return { ...kq, ma: 'xac_nhan_mot_phan' }
    return kq.boQua ? { ...kq, ma: 'xac_nhan_bo_qua' } : kq
  }, { nha: (v) => typeof v === 'string', noiNhan: (v) => typeof v === 'string', urlNhan: tuyChon((v) => typeof v === 'string'), ids: (v) => Array.isArray(v) })

  xu('chuoi.ds', async () => ({
    models: Object.entries(models).map(([dich, bat]) => ({ dich, bat })),
    chuoi: locChuoi(chuoi),
    nha: dsNhaDayDu().map((n) => ({
      id: n.id,
      ten: n.ten,
      trungGian: n.trungGian,
      linkKey: n.linkKey,
      ghiChu: n.ghiChu ?? null,
      tuNhap: !!n.tuNhap,
      daXacNhan: !n.tuNhap || !!n.daXacNhan,
      // Tên máy và URL đầy đủ sẽ nhận key (hiện rõ trên bảng trước khi anh xác nhận; bảng gửi lại đúng URL này).
      host: hostCuaNha(n),
      // Nơi nhận (origin) bảng gắn cho bản nháp và gửi lại khi lưu / xác nhận.
      goc: gocCuaNha(n.id),
      baseUrl: n.tuNhap ? n.baseUrl : null,
      urlDaXacNhan: n.tuNhap ? (n.urlDaXacNhan ?? null) : null,
      canTaiKhoan: canTaiKhoan(n.id),
      coDiemKiem: !!n.diemThu
    })),
    loiNhaKhac: nhaKhacLoi
  }))

  // ---------- nhà anh tự nhập (5b) ----------
  /** Đổi danh sách nhà tự nhập: trong khóa ghi, ĐỌC LẠI storage và kho bí mật (đọc lỗi → không ghi gì), tính bản
   *  mới, ghi RỒI mới đổi bộ nhớ. `sau`: việc ở kho bí mật chạy sau khi ghi storage, vẫn trong khóa. */
  const suaNhaKhac = (f: (ds: NhaKhacLuu[]) => NhaKhacLuu[] | string, sau?: (ds: NhaKhacLuu[]) => Promise<{ ok: boolean; ma?: string }>, ghiXacNhan = false) =>
    luuTru.doc(async (w): Promise<{ ok: boolean; ma?: string }> => {
      try {
        await napNhaKhacTu((k) => w.get(k))
      } catch {
        log('[key] nap_nha_khac_loi')
        return { ok: false, ma: 'nha_khac_doc_loi' }
      }
      const moi = f(nhaKhac)
      if (typeof moi === 'string') return { ok: false, ma: moi }
      await w.set(KHOA_NHA_KHAC, moi)
      nhaKhac = moi
      const kq = sau ? await sau(moi) : { ok: true }
      // Đọc lại xác nhận từ kho bí mật (nguồn sự thật) sau mọi thay đổi; đọc lỗi → chặn gửi, cờ đọc lại, báo «chờ xác minh».
      const loi = await apXacNhan(moi)
      // Chỉ lệnh GHI XÁC NHẬN báo «chờ xác minh»; thêm/xóa nhà đã xong thì báo đúng việc đã làm (bảng vẫn hiện lỗi đọc qua `loiNhaKhac`).
      if (!ghiXacNhan) return kq
      return kq.ok && loi ? { ok: true, ma: 'cho_xac_minh' } : kq
    })
  xu('nha.them', async (i: { ten: string; baseUrl: string; linkKey?: string }) => {
    if (typeof i.ten !== 'string' || !MAU_TEN_NHA.test(i.ten.trim())) return { ok: false, ma: 'ten_nha_sai' }
    const ten = i.ten.trim()
    if (giongBiMat(ten, null, che)) return { ok: false, ma: 'giong_key' }
    const b = kiemBaseKhac(i.baseUrl)
    if (!b.ok) return b
    const l = kiemLinkKhac(i.linkKey)
    if (!l.ok) return l
    // Link có phần sau «?»/«#» đã bị bỏ: báo để anh biết (phần đó có thể là bí mật dán nhầm).
    const boBot = l.boBot === true
    if (!sach(b.url) || !sach(l.url)) return { ok: false, ma: 'giong_key' }
    const id = idTuHost(b.host)
    if (!MAU_ID_KHAC.test(id)) return { ok: false, ma: 'url_ten_mien_sai' }
    const kq = await suaNhaKhac((ds) =>
      ds.some((n) => n.id === id) ? 'nha_trung' : ds.length >= TOI_DA_NHA_KHAC ? 'qua_nhieu_nha' : [...ds, { id, ten, baseUrl: b.url, linkKey: l.url, daXacNhan: false }]
    )
    baoDoi()
    return kq.ok && boBot && !kq.ma ? { ok: true, ma: 'link_bo_bot' } : kq
  })
  xu('nha.xacNhan', async (i: { id: string; url: string }) => {
    // Xác nhận = ghi URL ĐÚNG như bảng đang hiện vào kho bí mật. Bảng gửi lại URL nó hiện; cấu hình đã đổi trong lúc
    // anh xem → từ chối (anh phải thấy URL mới). Key đã lưu vẫn ghim URL cũ: đổi URL không chuyển key cũ sang (lưu lại key).
    const kq = await suaNhaKhac(
      (ds) => {
        const n = ds.find((x) => x.id === i.id)
        if (!n) return 'khong_co'
        if (typeof i.url !== 'string' || i.url !== n.baseUrl) return 'url_doi_chua_xem'
        return ds.map((x) => (x.id === i.id ? { ...x, daXacNhan: true } : x))
      },
      () => kho.ghiXacNhan(String(i.id), String(i.url)),
      true
    )
    baoDoi()
    return kq
  })
  xu('nha.xoa', async (i: { id: string }) => {
    // Còn key, hay còn chuỗi/model đang bật trỏ tới nhà này: không xóa (xóa sẽ làm chuỗi mất đích, cổng có thể chuyển hội
    // thoại sang nhà khác: kiểm mù PR #8, VỪA). Kiểm TRONG khóa ghi (cùng khóa với key.them, không lọt key thêm xen giữa).
    // Cấu hình đọc lỗi: bản trong bộ nhớ có thể thiếu chuỗi/model đang trỏ tới nhà này — không xóa (mặc định chặn).
    if (cauHinhLoi) return { ok: false, ma: 'cau_hinh_doc_loi' }
    // Kho key chưa nạp đủ (kho bí mật chưa đạt bảo vệ, đọc danh mục key lỗi…): không biết nhà còn key hay không → không xóa
    // (Duet kiểm mù c2e7498, VỪA 1: `coKeyCua` trên danh mục rỗng cho xóa nhà còn key, key thành mồ côi).
    if (!kho.napDu) return { ok: false, ma: 'nap_thieu' }
    const dungNha = (id: string) =>
      Object.values(chuoi).some((c) => c.dich.some((d) => d.startsWith(`${id}/`)) || !!c.nhomDuPhong?.includes(id)) || Object.entries(models).some(([d, b]) => b && d.startsWith(`${id}/`))
    const kq = await suaNhaKhac(
      (ds) => (!ds.some((n) => n.id === i.id) ? 'khong_co' : kho.coKeyCua(String(i.id)) ? 'nha_con_key' : dungNha(String(i.id)) ? 'nha_con_dung' : ds.filter((n) => n.id !== i.id)),
      // Bỏ xác nhận ở kho bí mật (lỗi: vô hại — thêm lại đúng URL đó mới dùng lại được xác nhận cũ).
      async () => ((await kho.xoaXacNhan(String(i.id))) ? { ok: true } : (log('[key] xoa_xac_nhan_loi'), { ok: true }))
    )
    baoDoi()
    return kq
  })
  xu('model.dat', async (i: { dich: string; bat: boolean }) => {
    // Tắt chỉ cần đúng cú pháp (tắt được model của nhà tự nhập chưa nạp được); bật phải là đích hợp lệ.
    if (i.bat === true ? !tachDich(i.dich) : !dangDich(i.dich)) return { ok: false, ma: 'model_sai' }
    if (!sach(i.dich)) return { ok: false, ma: 'model_giong_key' }
    // ĐỌC LẠI storage trong khóa ghi rồi gộp (nền đề xuất + bản đã lưu + thay đổi): bản trong bộ nhớ có thể thiếu (đọc lỗi
    // lúc nạp) — ghi nó đè mất lựa chọn đã lưu. Đọc lại lỗi → không ghi. Ghi RỒI mới đổi bộ nhớ.
    return luuTru.doc(async (w) => {
      let m: unknown
      try {
        m = await w.get(KHOA_MODEL)
      } catch {
        return { ok: false, ma: 'cau_hinh_doc_loi' }
      }
      const m2 = { ...modelTu(m), [i.dich]: i.bat === true }
      await w.set(KHOA_MODEL, { ...m2, [KHOA_PB_MODEL]: PHIEN_BAN_MODEL })
      models = m2
      baoDoi()
      return { ok: true }
    })
  })
  xu('chuoi.dat', async (i: { ten: string; dich: string[]; nhomDuPhong: string[] | null }) => {
    if (typeof i.ten !== 'string' || !MAU_TEN_CHUOI.test(i.ten)) return { ok: false, ma: 'ten_sai' }
    if (!Array.isArray(i.dich) || i.dich.length < 1 || i.dich.length > 12 || !i.dich.every((d) => tachDich(d))) return { ok: false, ma: 'dich_sai' }
    if (!sach(i.ten) || !i.dich.every(sach)) return { ok: false, ma: 'giong_key' }
    let nhom: IdNha[] | null = null
    if (i.nhomDuPhong !== null && i.nhomDuPhong !== undefined) {
      if (!Array.isArray(i.nhomDuPhong) || !i.nhomDuPhong.every(laNha)) return { ok: false, ma: 'nhom_sai' }
      nhom = [...new Set(i.nhomDuPhong as IdNha[])]
    }
    // Đọc lại storage trong khóa ghi (đọc lỗi → không ghi, không đè bằng bản thiếu). Chuỗi và số phiên bản ghi CÙNG MỘT
    // lần `set` (`pb` nằm trong `mac-dinh`): không còn «ghi được chuỗi, ghi phiên bản lỗi» (xác nhận hẹp PR #8, A2).
    return luuTru.doc(async (w) => {
      let c: unknown
      try {
        c = await w.get(KHOA_CHUOI)
      } catch {
        return { ok: false, ma: 'cau_hinh_doc_loi' }
      }
      // Dấu rời lượt 1: chỉ đọc khi `mac-dinh` đã lưu chưa mang `pb`; đọc lỗi → không ghi (không đoán).
      let pbCu: unknown = PHIEN_BAN_CHUOI
      if ((c as Record<string, Chuoi> | null)?.['mac-dinh']?.pb !== PHIEN_BAN_CHUOI)
        try {
          pbCu = (await w.get(KHOA_PB_CU)) ?? null
        } catch {
          return { ok: false, ma: 'cau_hinh_doc_loi' }
        }
      const c2 = { ...chuoiHieuLuc(c ?? null, pbCu), [i.ten]: { dich: i.dich, nhomDuPhong: nhom } }
      // Anh đã lưu chuỗi ở bản này: không bao giờ tự nâng `mac-dinh` nữa.
      c2['mac-dinh'] = { ...c2['mac-dinh'], pb: PHIEN_BAN_CHUOI }
      await w.set(KHOA_CHUOI, c2)
      chuoi = c2
      baoDoi()
      return { ok: true }
    })
  })

  const duongGoiCong = () => {
    const p = tc.goiCong ?? GOI_CONG
    return existsSync(p) ? p : null
  }
  xu('huongDan.chep', async (i: { muc: string }) => {
    if (i.muc !== 'lenh' && i.muc !== 'json') return { ok: false, ma: 'yeu_cau_sai' }
    // Bảng chỉ chọn MỤC: chữ chép do worker tự dựng, cùng hàm với chữ bảng đang hiện.
    const chu = i.muc === 'json' ? MAU_OPENCODE : lenhOpencode(duongGoiCong(), String(st.cong?.diaChi?.port ?? (await congCaiDat())))
    return (await (tc.chep ?? chepClipboard)(chu)) ? { ok: true } : { ok: false, ma: 'chep_loi' }
  })

  xu('cong.trangThai', async (): Promise<TrangThaiCong> => {
    const c = st.cong
    const d = c?.diaChi
    return {
      khoa: kho.baoVe.ok ? null : (kho.baoVe as { lyDo: string }).lyDo,
      dangNghe: !!d,
      diaChi: d ? `${d.address}:${d.port}` : null,
      loi: c?.loiNghe ?? null,
      coToken: kho.coToken,
      congCaiDat: await congCaiDat(),
      goiCong: duongGoiCong(),
      luotHomNay: c?.st.tong ?? 0,
      nganSach,
      conTong: Math.max(0, nganSach.tong - (c?.st.tong ?? 0))
    }
  })
  xu('cong.doiToken', async () => {
    const kq = await kho.doiToken()
    baoDoi()
    return kq
  })
  xu('cong.thuHoi', async () => {
    const kq = await kho.thuHoi()
    baoDoi()
    return kq
  })
  xu('cong.nganSach', async (i: { key: number; nha: number; tong: number }) => {
    if (![i.key, i.nha, i.tong].every((x) => Number.isInteger(x) && x >= 0 && x <= 1e6)) return { ok: false, ma: 'so_sai' }
    const ns = { key: i.key, nha: i.nha, tong: i.tong }
    await luuTru.doc(async (w) => {
      await w.set(KHOA_NGAN_SACH, ns)
      nganSach = ns
    })
    baoDoi()
    return { ok: true }
  })

  xu('km.ds', async () => {
    return { bat: await batTai(), tin: await km.tin(), loc: await km.loc() }
  })
  xu(
    'km.bat',
    async (i: { bat: boolean }) => {
      try {
        await orca.settings.set('taiTinKhuyenMai', i.bat)
      } catch {
        return { ok: false, ma: 'cai_dat_loi' }
      }
      taiBat = i.bat
      if (!i.bat) {
        baoDoi()
        return { ok: true, bat: false }
      }
      const kq = await km.kiem(false)
      const loc = await km.loc()
      baoDoi()
      if (!kq.ok) return { ...kq, bat: true }
      const locOk = !!loc.lanTai?.ok && !loc.watchLoi
      const locLyDo = loc.lanTai && !loc.lanTai.ok ? loc.lanTai.lyDo : loc.watchLoi ? 'watchlist_chua_xac_minh' : null
      return { ok: true, bat: true, soTinMoi: kq.soTinMoi ?? 0, luc: loc.lanTai?.luc ?? now(), locOk, locLyDo }
    },
    { bat: (v) => typeof v === 'boolean' }
  )
  xu('km.kiem', async (i: { ep?: boolean }) => {
    const kq = await km.kiem(i.ep === true)
    baoDoi()
    return kq
  })
  xu('km.daXem', async (i: { id: string }) => {
    await km.daXem(String(i.id))
    baoDoi()
    return { ok: true }
  })
  xu('km.goChan', async (i: { domain: string }) => {
    if (typeof i.domain !== 'string' || !MAU_TEN_MIEN.test(i.domain) || !sach(i.domain)) return { ok: false, ma: 'ten_mien_sai' }
    await km.goChan(i.domain)
    baoDoi()
    return { ok: true }
  })
  await sanSang
}

/** deactivate: đóng cổng và mọi kết nối, hủy lịch hẹn, hủy lệnh gọi đang chạy. */
export async function tatKeyApi(): Promise<void> {
  const st = the
  the = null
  if (!st) return
  st.dangChay = false
  st.song.abort()
  for (const h of st.hen) clearInterval(h)
  st.hen = []
  await st.dongVaLuu()
  st.cong = null
}

/** Cho phép thử: cổng đang chạy (null nếu không). */
export const congHienTai = () => the?.cong ?? null
