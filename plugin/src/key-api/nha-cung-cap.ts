// Bảng nhà cung cấp (THIET-KE.md §6.5): nhà viết cứng trong mã + «nhà khác» anh tự nhập trên bảng.
// Link lấy key của 6 nhà đầu chép từ FreeLLMAPI (MIT, © 2026 Tashfeen Ahmed), client/src/components/keys/shared.tsx@294c23f
// (chỉ 6 dòng dữ liệu của nhà chính chủ). Các nhà thêm 18/12/2026 kiểm trên tài liệu chính thức (nguồn ở `nguon`).
//
// «Nhà khác» (tuNhap): key đi tới URL anh nhập, nên (1) chỉ nhận https, tên miền (không IP, không localhost), không
// cổng, không chuỗi truy vấn, đường dẫn kết thúc bằng `/v1`; (2) KHÔNG gửi key nào tới nhà chưa được anh xác nhận
// URL trên bảng: cổng bỏ ứng viên, `key.thu` từ chối, danh sách đích của `goiRa` không có URL đó.
// Cấu hình nhà (không có key) ở storage `keyApi.nhaKhac` — tệp thường, có thể bị khôi phục hay sửa tay. Vì vậy NGUỒN SỰ
// THẬT của «được gửi key tới URL nào» nằm ở KHO BÍ MẬT (kiểm mù PR #8, NẶNG): `xacnhan.<idNha>` = URL anh đã xác nhận,
// `ghim.<idKey>` = {nhà, origin, URL} lúc lưu key. `phieuGui` so với cấu hình ngay trước mỗi lần gửi; lệch → không gửi.

import { MODEL_DE_XUAT } from './model-de-xuat'
import { nhaCuaTienTo } from './tien-to-key'

/** Key mang tiền tố của một nhà KHÁC nhà của nó. */
const tienToLech = (khoa: string, nha: string) => {
  const t = nhaCuaTienTo(khoa)
  return t !== null && t !== nha
}

export type IdNhaCo = 'google' | 'groq' | 'nvidia' | 'openrouter' | 'cerebras' | 'mistral' | 'zai' | 'cloudflare' | 'sambanova' | 'cohere' | 'alibaba' | 'nebius'
/** Mã nhà: nhà có sẵn (IdNhaCo) hoặc nhà anh tự nhập (`khac-…`). */
export type IdNha = string

export type Nha = {
  id: IdNha
  ten: string
  /** Gốc điểm cuối kiểu OpenAI, không có dấu `/` cuối. Có `{taiKhoan}` thì mỗi key kèm mã tài khoản riêng. */
  baseUrl: string
  /** Trang lấy key của nhà chính chủ. */
  linkKey: string
  /** Nhà trung gian: chuyển prompt tiếp cho bên thứ ba. */
  trungGian: boolean
  /** Hạn mức ngày đặt lại lúc nửa đêm Pacific (Gemini). */
  ngayPacific?: boolean
  /** Điểm «Thử key» (GET, nối sau baseUrl) mà nhà CHỈ trả 2xx khi key đúng. `null`: nhà không có điểm kiểm cần xác thực
   *  mà không tốn lượt → bảng báo «chưa kiểm được key», KHÔNG báo ĐẠT (kiểm mù PR #7, NẶNG 1).
   *  Đo 18/12/2026 bằng key bịa và không key: OpenRouter /models 200 cả hai (không dùng được), /key 401;
   *  NVIDIA /models 200 cả hai; Groq, Mistral /models 401; Cerebras 401/403; Google 400/404. */
  diemThu: string | null
  /** Nhà trả 400 (không phải 401) khi key sai: Google («API key not valid», đo 18/12/2026). */
  ma400LaKeyHong?: boolean
  /** Ghi chú hiện trên bảng (vd. không còn gói miễn phí). */
  ghiChu?: string
  /** Nhà anh tự nhập (không viết cứng trong mã). */
  tuNhap?: boolean
  /** Nhà tự nhập: URL trong cấu hình đúng bằng URL anh đã xác nhận (ghi ở kho bí mật). Nhà viết cứng luôn coi như đã xác nhận. */
  daXacNhan?: boolean
  /** Nhà tự nhập: URL anh đã xác nhận (kho bí mật); khác `baseUrl` nghĩa là cấu hình đã đổi sau khi xác nhận. */
  urlDaXacNhan?: string | null
}

/** Ghim của một key trong kho bí mật: nhà và (nhà tự nhập) URL chuẩn lúc lưu key. */
/** Ghim của key trong kho bí mật (docs/PHUONG-AN-NOI-NHAN-KEY.md BB-1). `goc`: origin anh đã xác nhận cho CHÍNH key này
 *  (thiếu: ghim từ bản cũ, key bị khóa gửi tới khi anh xác nhận). `url`: (nhà tự nhập) URL gốc đầy đủ đã xác nhận. */
export type GhimKey = { nha: string; url?: string; goc?: string }

/** Mẫu mã tài khoản của Cloudflare (32 chữ số hex), thay vào `{taiKhoan}`. */
export const MAU_TAI_KHOAN = /^[0-9a-f]{32}$/
export const CHO_TAI_KHOAN = '{taiKhoan}'

export const NHA: Record<IdNhaCo, Nha> = {
  google: {
    id: 'google',
    ten: 'Google AI Studio (Gemini)',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    linkKey: 'https://aistudio.google.com/apikey',
    trungGian: false,
    ngayPacific: true,
    diemThu: '/models',
    ma400LaKeyHong: true
  },
  groq: { id: 'groq', ten: 'Groq', baseUrl: 'https://api.groq.com/openai/v1', linkKey: 'https://console.groq.com/keys', trungGian: false, diemThu: '/models' },
  nvidia: {
    id: 'nvidia',
    ten: 'NVIDIA NIM',
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    linkKey: 'https://build.nvidia.com/settings/api-keys',
    trungGian: false,
    // /models mở cho mọi người; tài liệu NVIDIA không có điểm xem key. Gọi model để kiểm sẽ tốn lượt: không làm.
    diemThu: null
  },
  openrouter: { id: 'openrouter', ten: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', linkKey: 'https://openrouter.ai/keys', trungGian: true, diemThu: '/key' },
  cerebras: { id: 'cerebras', ten: 'Cerebras', baseUrl: 'https://api.cerebras.ai/v1', linkKey: 'https://cloud.cerebras.ai', trungGian: false, diemThu: '/models' },
  mistral: {
    id: 'mistral',
    ten: 'Mistral',
    baseUrl: 'https://api.mistral.ai/v1',
    linkKey: 'https://console.mistral.ai/api-keys/',
    trungGian: false,
    diemThu: '/models',
    // docs.mistral.ai/admin/billing-usage/usage-limits (kiểm 18/12/2026): «Free mode … but no API usage», gọi model trả 402.
    // Nêu theo điều kiện (kiểm mù Codex PR #17, VỪA): trợ giúp Mistral vẫn mô tả Free mode thử nghiệm có giới hạn.
    ghiChu: 'Gói miễn phí của Mistral có thể không gồm gọi API (đo 18/12/2026: gọi model trả 402), tùy tài khoản và gói; nhà báo cần thanh toán thì phải nạp tiền.'
  },
  // docs.z.ai/guides/develop/openai/python; GLM-4.5-Flash ghi «Free» ở docs.z.ai/guides/llm/glm-4.5.
  zai: { id: 'zai', ten: 'Z.ai (GLM)', baseUrl: 'https://api.z.ai/api/paas/v4', linkKey: 'https://z.ai/manage-apikey/apikey-list', trungGian: false, diemThu: '/models', ghiChu: 'glm-4.5-flash miễn phí.' },
  // developers.cloudflare.com/workers-ai/configuration/open-ai-compatibility: …/accounts/{ACCOUNT_ID}/ai/v1.
  cloudflare: {
    id: 'cloudflare',
    ten: 'Cloudflare Workers AI',
    baseUrl: `https://api.cloudflare.com/client/v4/accounts/${CHO_TAI_KHOAN}/ai/v1`,
    linkKey: 'https://dash.cloudflare.com/?to=/:account/ai/workers-ai',
    trungGian: false,
    // GET /models trả 405 (đo 18/12/2026): không có điểm kiểm key trên đường kiểu OpenAI.
    diemThu: null,
    ghiChu: '10.000 Neurons/ngày miễn phí. Mỗi key kèm Account ID (32 ký tự hex, cùng trang tạo token).'
  },
  // docs.sambanova.ai/docs/en/get-started/api-keys-urls
  sambanova: { id: 'sambanova', ten: 'SambaNova Cloud', baseUrl: 'https://api.sambanova.ai/v1', linkKey: 'https://cloud.sambanova.ai/apis', trungGian: false, diemThu: null /* /models trả 200 cả khi không key (đo 18/12/2026) */, ghiChu: 'Free Tier khi chưa gắn thẻ, hạn mức thấp.' },
  // docs.cohere.com/docs/compatibility-api
  cohere: {
    id: 'cohere',
    ten: 'Cohere (cổng tương thích)',
    baseUrl: 'https://api.cohere.ai/compatibility/v1',
    linkKey: 'https://dashboard.cohere.com/api-keys',
    trungGian: false,
    diemThu: '/models',
    ghiChu: 'Key dùng thử miễn phí: 1.000 lượt/tháng.'
  },
  // alibabacloud.com/help/en/model-studio/compatibility-of-openai-with-dashscope: tên miền mới cần WorkspaceId; trang ghi
  // «The existing domains remain usable» cho dashscope-intl.aliyuncs.com nên dùng tên miền đó (không cần mã workspace).
  alibaba: {
    id: 'alibaba',
    ten: 'Alibaba Model Studio (quốc tế)',
    baseUrl: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1',
    linkKey: 'https://modelstudio.console.alibabacloud.com/ap-southeast-1/settings/api-key',
    trungGian: false,
    diemThu: '/models',
    ghiChu: 'Người mới: ~1 triệu token/model trong 90 ngày (vùng Singapore; key phải tạo ở vùng Singapore).'
  },
  // docs.tokenfactory.nebius.com/api-reference/introduction (có GET /v1/models).
  nebius: {
    id: 'nebius',
    ten: 'Nebius Token Factory',
    baseUrl: 'https://api.tokenfactory.nebius.com/v1',
    linkKey: 'https://tokenfactory.nebius.com/',
    trungGian: false,
    diemThu: '/models',
    ghiChu: 'Tín dụng tặng qua Builder Program (hết hạn 90 ngày).'
  }
}

/** Nhà viết cứng trong mã. */
export const DS_NHA = Object.keys(NHA) as IdNhaCo[]
/** Tên máy nhận key theo cấu hình của nhà (bảng hiện, anh xác nhận, ảnh mẫu dùng đúng chuỗi này). */
export const hostCuaBase = (baseUrl: string) => new URL(baseUrl.replace('{taiKhoan}', 'x')).hostname
export const hostMau = (id: string) => (id in NHA ? hostCuaBase(NHA[id as IdNhaCo].baseUrl) : `api.${id}.example`)
/** Nhà có điểm kiểm key không (theo cấu hình thật; dữ liệu mẫu của ảnh dùng đúng cờ này). */
export const coDiemKiemMau = (id: string) => (id in NHA ? !!NHA[id as IdNhaCo].diemThu : false)
const laNhaCo = (x: unknown): x is IdNhaCo => typeof x === 'string' && Object.prototype.hasOwnProperty.call(NHA, x)

/** Nhà anh tự nhập đang có (worker nạp từ storage; bảng không dùng). */
let NHA_KHAC: Record<string, Nha> = {}

export const laNha = (x: unknown): x is IdNha => laNhaCo(x) || (typeof x === 'string' && Object.prototype.hasOwnProperty.call(NHA_KHAC, x))
/** Thông tin một nhà (có sẵn hay tự nhập); null nếu không có. */
export const nhaCua = (id: unknown): Nha | null => (laNhaCo(id) ? NHA[id] : typeof id === 'string' && Object.prototype.hasOwnProperty.call(NHA_KHAC, id) ? NHA_KHAC[id] : null)
/** Mọi nhà: có sẵn trước, tự nhập sau. */
export const dsNhaDayDu = (): Nha[] => [...DS_NHA.map((n) => NHA[n]), ...Object.values(NHA_KHAC)]
/** Thay danh sách nhà tự nhập (worker gọi sau mỗi lần nạp/ghi `keyApi.nhaKhac` hay xác nhận). `xacNhan`: URL anh đã
 *  xác nhận cho từng nhà, ĐỌC TỪ KHO BÍ MẬT. Cờ `daXacNhan` trong storage không được dùng (giả được). */
export function datNhaKhac(ds: readonly NhaKhacLuu[], xacNhan: Readonly<Record<string, string>> = {}): void {
  NHA_KHAC = Object.fromEntries(
    ds.map((n) => {
      const xn = Object.prototype.hasOwnProperty.call(xacNhan, n.id) ? xacNhan[n.id] : null
      return [n.id, { id: n.id, ten: n.ten, baseUrl: n.baseUrl, linkKey: n.linkKey, trungGian: false, tuNhap: true, daXacNhan: xn === n.baseUrl, urlDaXacNhan: xn, diemThu: null }]
    })
  )
}

/**
 * Gốc URL theo CẤU HÌNH NHÀ; null khi nhà không có, nhà tự nhập chưa xác nhận (theo kho bí mật), nhà cần mã tài khoản
 * mà thiếu hay sai mẫu. KHÔNG dùng hàm này để gửi key: gửi key chỉ qua `phieuGui` (có so ghim của key).
 */
export function baseCua(id: IdNha, taiKhoan?: string): string | null {
  const n = nhaCua(id)
  if (!n || (n.tuNhap && !n.daXacNhan)) return null
  if (!n.baseUrl.includes(CHO_TAI_KHOAN)) return n.baseUrl
  return typeof taiKhoan === 'string' && MAU_TAI_KHOAN.test(taiKhoan) ? n.baseUrl.replace(CHO_TAI_KHOAN, taiKhoan) : null
}

/** Origin (`https://host[:port]`) của một URL; null nếu không phân tích được. */
export const originCua = (url: string): string | null => {
  try {
    return new URL(url.replace(CHO_TAI_KHOAN, 'x')).origin
  } catch {
    return null
  }
}
/** Origin hợp lệ để gắn key: https, đúng bằng `new URL(goc).origin` (không đường dẫn, không dấu `/` cuối). */
export const laGocHopLe = (goc: unknown): goc is string => typeof goc === 'string' && /^https:\/\/[a-z0-9.-]+(?::\d{1,5})?$/.test(goc) && originCua(goc) === goc
/** Nơi nhận key của một nhà theo CẤU HÌNH HIỆN HÀNH (bảng hiện, anh xác nhận, worker so trong khóa ghi). */
export const gocCuaNha = (id: IdNha): string | null => {
  const n = nhaCua(id)
  return n ? originCua(n.baseUrl) : null
}

export type LyDoKhoaGui =
  | 'chua_ghim'
  | 'ghim_lech_nha'
  | 'chua_xac_nhan_noi_nhan'
  | 'noi_nhan_doi'
  | 'nha_chua_xac_nhan'
  | 'url_doi'
  | 'tien_to_lech'
  | 'nha_khong_co'
  | 'thieu_tai_khoan'

/**
 * CỔNG DUY NHẤT trước khi gửi một key (docs/PHUONG-AN-NOI-NHAN-KEY.md BB-2). Gửi được: `{ ok, base, goc }`; không: lý do.
 * - không ghim (kho bí mật), hay ghim của nhà khác (storage bị sửa);
 * - key mang tiền tố của nhà khác (lưu trước khi bảng tiền tố có);
 * - ghim chưa có `goc` (key từ bản cũ, anh chưa xác nhận nơi nhận cho key này);
 * - nhà không còn; nhà tự nhập chưa xác nhận (theo kho bí mật); thiếu mã tài khoản;
 * - origin theo cấu hình hiện hành khác `ghim.goc` (bản cập nhật đổi địa chỉ, nhà tự nhập khác cùng id);
 * - nhà tự nhập: URL cấu hình khác URL anh đã xác nhận hay URL ghim lúc lưu key (đổi đường dẫn cùng host cũng lệch).
 */
export function xetGui(key: { nha: IdNha; taiKhoan?: string; ghim?: GhimKey | null; khoa?: string }): { ok: true; base: string; goc: string } | { ok: false; lyDo: LyDoKhoaGui } {
  const g = key.ghim
  if (!g) return { ok: false, lyDo: 'chua_ghim' }
  if (key.khoa !== undefined && tienToLech(key.khoa, key.nha)) return { ok: false, lyDo: 'tien_to_lech' }
  if (g.nha !== key.nha) return { ok: false, lyDo: 'ghim_lech_nha' }
  const n = nhaCua(key.nha)
  if (!n) return { ok: false, lyDo: 'nha_khong_co' }
  if (n.tuNhap && !n.daXacNhan) return { ok: false, lyDo: 'nha_chua_xac_nhan' }
  const base = baseCua(key.nha, key.taiKhoan)
  if (base === null) return { ok: false, lyDo: 'thieu_tai_khoan' }
  if (n.tuNhap && (typeof g.url !== 'string' || g.url !== n.baseUrl || n.urlDaXacNhan !== n.baseUrl)) return { ok: false, lyDo: 'url_doi' }
  // Nơi nhận của CHÍNH key: chưa xác nhận (ghim cũ) hay khác origin theo cấu hình hiện hành → không gửi.
  if (!laGocHopLe(g.goc)) return { ok: false, lyDo: 'chua_xac_nhan_noi_nhan' }
  if (originCua(base) !== g.goc) return { ok: false, lyDo: 'noi_nhan_doi' }
  return { ok: true, base, goc: g.goc }
}

/** Phiếu gửi: thứ DUY NHẤT `goiRa` nhận để gắn key vào yêu cầu (BB-3). Chỉ `phieuGui` dựng được (đăng ký trong WeakSet
 *  riêng của mô-đun); đối tượng tự dựng bằng chữ không qua được `laPhieu`. */
export type PhieuGui = Readonly<{ url: string; goc: string; khoa: string; nha: IdNha }>
const PHIEU = new WeakSet<object>()
export const laPhieu = (x: unknown): x is PhieuGui => typeof x === 'object' && x !== null && PHIEU.has(x)
/** Dựng phiếu gửi `key` tới `base + duongDan` (cổng nội bộ: `/chat/completions`; «Thử key»: điểm kiểm của nhà). */
export function phieuGui(key: { nha: IdNha; taiKhoan?: string; ghim?: GhimKey | null; khoa: string }, duongDan: string): { ok: true; phieu: PhieuGui } | { ok: false; lyDo: LyDoKhoaGui } {
  const x = xetGui(key)
  if (!x.ok) return x
  const phieu: PhieuGui = Object.freeze({ url: `${x.base}${duongDan}`, goc: x.goc, khoa: key.khoa, nha: key.nha })
  PHIEU.add(phieu)
  return { ok: true, phieu }
}
/** Vì sao key không được gửi (bảng hiện tại dòng key); null: gửi được. Cùng một hàm với cổng (`xetGui`): bảng và cổng không
 *  lệch nhau. */
export function lyDoKhoaGui(key: { nha: IdNha; taiKhoan?: string; ghim?: GhimKey | null; khoa?: string }): LyDoKhoaGui | null {
  const x = xetGui(key)
  // Giữ MỌI lý do, kể cả nhà không còn và thiếu mã tài khoản (xác nhận hẹp Codex lần 2 PR #17, VỪA: hai lý do này từng bị bỏ
  // nên key bị chặn vẫn hiện «Dùng được»).
  return x.ok ? null : x.lyDo
}

/** CHỈ PHÉP THỬ: đổi URL thật sang máy chủ giả SAU khi phiếu đã xét (goi-ra.ts `doiDich`). `baseThu`: theo nhà (gốc cấu
 *  hình của nhà, `{taiKhoan}` khớp 32 hex); `gocThu`: theo origin (hai máy giả cùng id nhà tự nhập). */
export function doiDichThu(baseThu: Readonly<Record<string, string>> = {}, gocThu: Readonly<Record<string, string>> = {}): (url: string) => string {
  const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return (url) => {
    for (const [nha, gia] of Object.entries(baseThu)) {
      const b = nhaCua(nha)?.baseUrl
      if (!b) continue
      const m = url.match(new RegExp('^' + b.split(CHO_TAI_KHOAN).map(esc).join('[0-9a-f]{32}') + '(?=/|$)'))
      if (m) return gia.replace(/\/+$/, '') + url.slice(m[0].length)
    }
    const o = originCua(url)
    if (o && Object.prototype.hasOwnProperty.call(gocThu, o)) return gocThu[o].replace(/\/+$/, '') + url.slice(o.length)
    return url
  }
}
/** Nhà mà key MỚI tạo có thể trả 401 trong 1–2 phút đầu (Google): 401 lần đầu thì GIỮ key và mời anh chờ rồi bấm «Thử key»;
 *  chỉ kết luận key sai khi 401 lại sau ≥ 1 phút (không tự kiểm lại: docs/PHUONG-AN-NOI-NHAN-KEY.md §10). */
export const KICH_HOAT_CHAM: ReadonlySet<string> = new Set(['google'])
/** Từ 401 đầu của key Google mới tới lúc 401 lại mới kết luận key sai (key mới có thể cần 1–2 phút để kích hoạt). */
export const KICH_HOAT_MS = 60_000
/** Số id tối đa trong MỘT lệnh xác nhận nơi nhận (worker từ chối quá số này; bảng chia lô đúng số này). */
export const TOI_DA_ID_XAC_NHAN = 500
export const canTaiKhoan = (id: IdNha) => !!nhaCua(id)?.baseUrl.includes(CHO_TAI_KHOAN)

/** URL thuộc tên máy của một nhà tự nhập: goiRa phải kiểm IP lúc kết nối (DNS có thể trỏ về máy nội bộ). */
export const canKiemIp = (u: URL): boolean => Object.values(NHA_KHAC).some((n) => new URL(n.baseUrl).hostname === u.hostname.toLowerCase())

/** Danh sách đích cho `goiRa`: gốc URL của mọi nhà ĐƯỢC gửi key (nhà cần mã tài khoản: phần trước mã). */
export function dichNha(): string[] {
  return dsNhaDayDu()
    .filter((n) => !n.tuNhap || n.daXacNhan)
    .map((n) => {
      const i = n.baseUrl.indexOf(CHO_TAI_KHOAN)
      return i < 0 ? n.baseUrl : n.baseUrl.slice(0, i).replace(/\/+$/, '')
    })
}

// ---------- nhà anh tự nhập ----------

export type NhaKhacLuu = { id: string; ten: string; baseUrl: string; linkKey: string; daXacNhan: boolean }
export const MAU_ID_KHAC = /^khac-[a-z0-9-]{1,40}$/
export const MAU_TEN_NHA = /^[\p{L}\p{N} _.()-]{1,40}$/u
export const TOI_DA_NHA_KHAC = 20
const MAU_TEN_MAY = /^(?=.{3,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/
const DUOI_NOI_BO = /(?:^|\.)(?:localhost|local|internal|intranet|lan|home|corp|arpa|test|invalid|example)$/

/** Kiểm URL gốc anh nhập cho nhà khác. Trả URL chuẩn (không `/` cuối) hoặc mã lỗi. */
export function kiemBaseKhac(s: unknown): { ok: true; url: string; host: string } | { ok: false; ma: string } {
  if (typeof s !== 'string' || s.length > 200) return { ok: false, ma: 'url_sai' }
  let u: URL
  try {
    u = new URL(s.trim())
  } catch {
    return { ok: false, ma: 'url_sai' }
  }
  if (u.protocol !== 'https:') return { ok: false, ma: 'url_khong_https' }
  if (u.username || u.password || u.search || u.hash || u.port) return { ok: false, ma: 'url_sai' }
  const host = u.hostname.toLowerCase()
  // Chỉ tên miền công khai: không IP (v4/v6), không localhost hay đuôi nội bộ.
  if (!MAU_TEN_MAY.test(host) || DUOI_NOI_BO.test(host)) return { ok: false, ma: 'url_ten_mien_sai' }
  const p = u.pathname.replace(/\/+$/, '')
  if (!/^(?:\/[A-Za-z0-9_~-][A-Za-z0-9._~-]{0,63}){0,6}\/v1$/.test(p) || p.split('/').some((x) => x === '.' || x === '..')) return { ok: false, ma: 'url_khong_v1' }
  // Kiểm cả CHUỖI GỐC (kiểm mù PR #8, NHẸ: `new URL` chuẩn hóa nên `:443`, `?`/`#` rỗng, tab giữa tên máy từng lọt):
  // chỉ `https://` + tên máy + đường dẫn, không cổng, không ký tự lạ.
  if (!/^https:\/\/[A-Za-z0-9.-]+(?:\/[A-Za-z0-9._~-]+)*\/?$/i.test(s.trim())) return { ok: false, ma: 'url_sai' }
  return { ok: true, url: `https://${host}${p}`, host }
}

/** Giải mã `%XX` từng byte, lặp đến khi không đổi (`%252F` → `/`). Không bao giờ bỏ cuộc: một mã `%` hỏng ở cuối không
 *  che được phần còn lại (`decodeURIComponent` thì ném lỗi cho cả chuỗi). Chỉ để SOI, không để dựng lại URL. */
const giaiMaDeSoi = (x: string): string => {
  const y = x.replace(/%([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
  return y === x ? y : giaiMaDeSoi(y)
}
/** Tên tham số hay mang bí mật (link dán nhầm từ trang đã đăng nhập: `?token=…`, `#access_token=…`). */
const THAM_SO_BI_MAT = /(?:^|[_-])(?:key|apikey|api_key|token|secret|sig|signature|auth|password|pass|pwd|code|session|sid|jwt|bearer|credential)s?$/i
/** Tên đoạn đường dẫn mà đoạn SAU nó là giá trị bí mật (`/token/<giá trị>`, `/key/<giá trị>` — số ít, xác nhận hẹp PR #8
 *  lượt 2). Không gồm `keys`/`api-keys`: tên trang quản lý key thường gặp (`/settings/api-keys`, `/api-keys/create`). */
const TEN_DOAN_BI_MAT = /^(?:access[_-]?token|refresh[_-]?token|auth[_-]?token|token|secret|client[_-]?secret|password|pass|pwd|sig|signature|jwt|bearer|apikey|api[_-]key|key)$/i
/** Ngoại lệ riêng cho `key` số ít (phản biện lượt 3: trang thật kiểu `/key/create` từng bị từ chối): đoạn sau là tên trang
 *  quản lý VÀ là đoạn cuối. Các tên bí mật khác không có ngoại lệ. */
const TRANG_SAU_KEY = /^(?:create|new|list|manage|settings)$/i
/** Tiền tố công khai của key (các nhà trong danh mục và dịch vụ không hỗ trợ): đoạn đường dẫn mở đầu bằng nó là key dán nhầm. */
const TIEN_TO_KEY = /^(?:sk-|gsk_|nvapi-|AIza|AQ\.|csk-|ghp_|gho_|github_pat_|hf_|xai-)/
/** Đường dẫn của link lấy key có mang bí mật (xác nhận hẹp PR #8, B4: `/token/demo-only-value` từng được lưu nguyên):
 *  giải mã HẾT rồi mới tách đoạn (`/key%2F<giá trị>` từng lọt — phản biện lượt 3), tách ở `/ \\ ; ? # &`, bỏ ký tự
 *  không phải chữ/số ở hai đầu đoạn (`key.`, `%20key`); trên các đoạn đó, (1) đoạn tên bí mật có đoạn khác theo sau; (2) đoạn `tên=giá trị` / `tên:giá trị` với tên bí mật;
 *  (3) đoạn mở đầu bằng tiền tố key đã biết; (4) đoạn ≥ 16 ký tự có một cụm chữ-số liền ≥ 8 ký tự trộn cả chữ lẫn số (token có dấu phân cách; tên
 *  dự án kiểu `my-project-2024-production` không bị chặn). Trang thật như `/apis/credentials/wizard` không bị chặn. */
export function duongDanCoBiMat(pathname: string): boolean {
  const doan = giaiMaDeSoi(pathname)
    .split(/[/\\;?#&]/)
    .map((x) => x.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, ''))
    .filter((x) => x !== '')
  return doan.some((d, i) => {
    const trangKey = i === doan.length - 2 && /^key$/i.test(d) && TRANG_SAU_KEY.test(doan[i + 1])
    if (TEN_DOAN_BI_MAT.test(d) && i < doan.length - 1 && !trangKey) return true
    const m = /^([^=:]+)[=:](.+)$/.exec(d)
    if (m && (THAM_SO_BI_MAT.test(m[1]) || TEN_DOAN_BI_MAT.test(m[1]))) return true
    if (TIEN_TO_KEY.test(d)) return true
    return d.length >= 16 && (d.match(/[A-Za-z0-9]{8,}/g) ?? []).some((x) => /[A-Za-z]/.test(x) && /\d/.test(x))
  })
}
/** Kiểm link trang lấy key anh nhập: https, không thông tin đăng nhập. Chỉ để mở trang, nên BỎ chuỗi truy vấn và
 *  fragment trước khi lưu (`boBot`: có bỏ, bảng báo cho anh); tham số mang tên bí mật hay đoạn giống token → từ chối
 *  `link_co_bi_mat` (kiểm mù PR #8, VỪA: link dán nhầm có token từng được lưu và hiện nguyên văn). */
export function kiemLinkKhac(s: unknown): { ok: true; url: string; boBot?: boolean } | { ok: false; ma: string } {
  if (typeof s !== 'string' || !s.trim()) return { ok: true, url: '' }
  if (s.length > 300) return { ok: false, ma: 'link_sai' }
  let u: URL
  try {
    u = new URL(s.trim())
  } catch {
    return { ok: false, ma: 'link_sai' }
  }
  if (u.protocol !== 'https:' || u.username || u.password) return { ok: false, ma: 'link_sai' }
  const thamSo = [...u.searchParams.keys(), ...new URLSearchParams(u.hash.replace(/^#\/?/, '').replace(/^[^?=&]*\?/, '')).keys()]
  if (thamSo.some((k) => THAM_SO_BI_MAT.test(k))) return { ok: false, ma: 'link_co_bi_mat' }
  // Đoạn chữ/số liền dài (≥ 24) ở bất cứ đâu trong link: giống token, không lưu.
  if (/[A-Za-z0-9]{24,}/.test(giaiMaDeSoi(u.pathname + u.search + u.hash))) return { ok: false, ma: 'link_co_bi_mat' }
  if (duongDanCoBiMat(u.pathname)) return { ok: false, ma: 'link_co_bi_mat' }
  const boBot = !!(u.search || u.hash)
  return { ok: true, url: `${u.origin}${u.pathname}`, ...(boBot ? { boBot } : {}) }
}

/** Mã nhà khác lấy từ tên máy: `khac-api-example-com`. */
export const idTuHost = (host: string) => `khac-${host.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '')}`

/** Nhà mặc định của `chuoi:mac-dinh` (anh Dũng chốt 17/12/2026). */
export const NHA_MAC_DINH: IdNhaCo = 'openrouter'

/** Model mồi cho bảng (anh thêm/bớt trên bảng). Tên model của nhà, không có tiền tố nhà.
 *  Nhà có trong MODEL_DE_XUAT (tên đã đối chiếu 18/12/2026) lấy đúng các model đó; nhà khác giữ model mồi cũ. */
const MOI_CU: Record<IdNhaCo, string[]> = {
  openrouter: [],
  google: [],
  groq: [],
  nvidia: ['meta/llama-3.3-70b-instruct'],
  cerebras: [],
  mistral: ['mistral-small-latest'],
  zai: ['glm-4.5-flash'],
  cloudflare: ['@cf/qwen/qwen3-30b-a3b-fp8'],
  sambanova: [],
  cohere: [],
  alibaba: ['qwen-flash'],
  nebius: ['Qwen/Qwen3-30B-A3B-Instruct-2507']
}
export const MODEL_MOI: Record<IdNhaCo, string[]> = Object.fromEntries(
  (Object.keys(MOI_CU) as IdNhaCo[]).map((n) => {
    const dx = MODEL_DE_XUAT.filter((m) => m.dich.startsWith(`${n}/`)).map((m) => m.dich.slice(n.length + 1))
    return [n, dx.length ? dx : MOI_CU[n]]
  })
) as Record<IdNhaCo, string[]>

/** Model mặc định cũ đã bị nhà gỡ: chuỗi `mac-dinh` còn đúng nguyên bản cũ (anh chưa sửa) thì dùng mặc định mới
 *  (chỉ trong bộ nhớ, không sửa storage; lần anh sửa chuỗi sau sẽ ghi bản mới). */
export const MAC_DINH_DA_GO: readonly string[] = ['openrouter/meta-llama/llama-3.3-70b-instruct:free']

/** Tên model hợp lệ (không chứa khoảng trắng, không có `..`). `@` đầu cho model Cloudflare (`@cf/…`). */
export const MAU_MODEL = /^@?[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/
export const modelHopLe = (m: unknown): m is string => typeof m === 'string' && MAU_MODEL.test(m) && !m.includes('..')

/** Tách `nhà/model`; null nếu sai. */
export function tachDich(s: unknown): { nha: IdNha; model: string } | null {
  if (typeof s !== 'string') return null
  const i = s.indexOf('/')
  if (i <= 0) return null
  const nha = s.slice(0, i)
  const model = s.slice(i + 1)
  if (!laNha(nha) || !modelHopLe(model)) return null
  return { nha, model }
}
