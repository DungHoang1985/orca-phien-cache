// Mô hình dữ liệu chung: mọi agent quy về dạng này. Lõi tính toán chỉ làm việc trên dạng này;
// mỗi bộ đọc (src/adapters) chỉ lo dịch tệp nhật ký của agent sang đây.
//
// RIÊNG TƯ: không có trường nào chứa chữ của hội thoại. Bộ đọc chỉ lấy số, model, giờ.

export type LoaiAgent = 'claude' | 'codex' | 'antigravity'

/**
 * Hạn cache:
 * - chac: biết chắc (Claude: 5 phút hoặc 1 giờ theo loại ghi), đếm ngược được.
 * - uoc-luong: không công bố (Codex), chỉ hiện tỷ lệ trúng cache, không đếm ngược.
 * - khong-dieu-khien: cache ngầm (Antigravity/Gemini), chỉ đo tỷ lệ trúng.
 */
export type HanCache = 'chac' | 'uoc-luong' | 'khong-dieu-khien'

/** Một cửa sổ hạn mức của Codex (vd 5 giờ hoặc 7 ngày), đọc cục bộ từ nhật ký Codex. */
export type CuaSoHanMuc = {
  /** Phần trăm đã dùng (0–100). */
  daDung: number
  /** Độ dài cửa sổ (phút), vd 300 = 5 giờ, 10080 = 7 ngày. */
  phut?: number
  /** Giờ đặt lại (ms từ 1970). */
  datLaiLuc?: number
}

/** Hạn mức Codex đọc cục bộ từ sự kiện `token_count.rate_limits` (không đọc token auth, không gọi mạng). */
export type HanMucCodex = {
  goi?: string
  chinh?: CuaSoHanMuc
  phu?: CuaSoHanMuc
  luc?: number
}

/** Một lần gọi model. Đơn vị: token. */
export type Buoc = {
  /** Giờ, ms kể từ 1970. */
  at: number
  model?: string
  /** Đầu vào mới: KHÔNG gồm phần đọc cache. */
  moi: number
  /** Đọc lại từ cache. */
  doc: number
  /** Ghi vào cache. */
  ghi: number
  /** Loại ghi cache, nếu agent cho biết. */
  ttl?: '5m' | '1h'
  /** Hạn cache chính xác do `prompt_cache.expires_at` báo (ms từ 1970), nếu có. */
  hetCacheLuc?: number
  /** Viết ra. */
  ra: number
  /** Ngữ cảnh của bước này = moi + doc + ghi. */
  ngu: number
  /** Cửa sổ ngữ cảnh, nếu nhật ký cho biết (Codex hoặc `context_window.context_window_size`). */
  cuaSo?: number
  /** Phần trăm ngữ cảnh agent báo (0–100), dùng cho `resolveContextBasis` nếu có. */
  phanTramNguCanh?: number
  /**
   * Lượt trả lời một tin làm ấm: tin người dùng ngay trước nó bắt đầu bằng `[phien-cache]`.
   * Chỉ là cờ đúng/sai rút từ tiền tố; không giữ chữ của tin.
   */
  // Đã ngừng 22/12/2026. Giữ cờ lamAm, dieuPhoi, dungGiua để đọc nhật ký cũ.
  lamAm?: boolean
  /** Khóa khử trùng qua nhiều lần đọc: Claude requestId; Codex giờ + số; Antigravity step_index + giờ. */
  khoa?: string
}

export type KetQuaDoc = {
  buoc: Buoc[]
  /** Số dòng đã đọc (có JSON hợp lệ). */
  soDong: number
  /** Số dòng bỏ qua vì không phải JSON (thường là dòng đang ghi dở). */
  dongHong: number
  /**
   * Tệp có bước nhưng không bước nào có số token (gặp ở Antigravity): hiện "không có dữ liệu",
   * không được coi là 0.
   */
  khongCoSo: boolean
  /**
   * Phiên này đã tự gọi lệnh giao việc của Orca (`orca orchestration worker-start | dispatch |
   * run-create`) trong một lần gọi công cụ: là phiên điều phối. Chỉ là cờ đúng/sai.
   */
  dieuPhoi?: boolean
  /**
   * Lượt cuối của phiên bị dừng giữa việc (anh bấm dừng; Codex: lượt bắt đầu mà chưa xong).
   * Vắng (undefined) là đoạn vừa đọc không cho biết gì, giữ giá trị cũ.
   */
  dungGiua?: boolean
  /** Hạn mức Codex mới nhất đọc được từ nhật ký cục bộ (không gọi mạng, không đọc token). */
  hanMucCodex?: HanMucCodex
}

/**
 * Lệnh giao việc cho worker của Orca, ở ĐẦU một câu lệnh shell: đầu chuỗi, sau xuống dòng, `;`, `&`,
 * `|`, `(`; có thể có `& ` (PowerShell) và đường dẫn tới `orca` / `orca.exe`. `dispatch-show` không tính.
 * Đo 16/12/2026: chỉ tìm chữ `orchestration worker-start` ở bất kỳ đâu thì nhận nhầm phiên viết mã hay
 * tài liệu có nhắc lệnh đó (chính phiên làm plugin này bị nhận nhầm).
 */
const ORCA = String.raw`(?:&\s*)?(?:"[^"\n]*orca(?:\.exe)?"|'[^'\n]*orca(?:\.exe)?'|[^\s"'\x60;&|()]*orca(?:\.exe)?)`
const LENH = String.raw`\s+orchestration\s+(?:worker-start|dispatch|run-create)(?![\w-])`
export const LENH_DIEU_PHOI = new RegExp(String.raw`(?:^|[\n;&|(])\s*` + ORCA + LENH)
/** Như trên, nhận thêm lệnh nằm ngay sau dấu nháy (lệnh viết trong chuỗi mã JS của Codex). */
export const LENH_DIEU_PHOI_TRONG_NHAY = new RegExp(String.raw`(?:^|[\n;&|(]|["'\x60])\s*` + ORCA + LENH)
/**
 * Một câu lệnh shell (đầu vào công cụ chạy lệnh) có giao việc không. Không giữ chữ.
 * `trongNhay`: lệnh có thể nằm trong chuỗi của đoạn mã (Codex `exec`, Antigravity `CommandLine`).
 */
export const coLenhDieuPhoi = (lenh: unknown, trongNhay = false): boolean => {
  if (typeof lenh !== 'string') return false
  return (trongNhay ? LENH_DIEU_PHOI_TRONG_NHAY : LENH_DIEU_PHOI).test(boThanHeredoc(lenh))
}

/**
 * Bỏ thân heredoc (`<<'X'` … `X`) và here-string PowerShell (`@'` … `'@`): đó là dữ liệu đưa vào lệnh
 * (thường là mã đang viết), không phải lệnh chạy. Đo 16/12/2026: phiên làm plugin này bị nhận nhầm
 * vì một heredoc Python có chuỗi `cd D:/x && orca orchestration worker-start` trong phép kiểm.
 */
export function boThanHeredoc(lenh: string): string {
  return lenh
    .replace(/<<-?\s*(['"]?)(\w+)\1[^\n]*\n[\s\S]*?(?:\n[ \t]*\2[ \t]*(?=\n|$)|$)/g, '<<\n')
    .replace(/@(['"])\r?\n[\s\S]*?(?:\r?\n\1@|$)/g, '@@')
}

export type Phien = {
  agent: LoaiAgent
  /** Id gốc của agent (tên tệp nhật ký Claude, thread Codex, brain Antigravity). */
  sessionId: string
  trangThai?: 'working' | 'blocked' | 'waiting' | 'done'
  hanCache: HanCache
  buoc: Buoc[]
}

export const HAN_CACHE: Record<LoaiAgent, HanCache> = {
  claude: 'chac',
  codex: 'uoc-luong',
  antigravity: 'khong-dieu-khien'
}

/**
 * Hạn cache ƯỚC LƯỢNG cho agent không có hạn biết chắc (anh Dũng chọn 1A ngày 15/12/2026).
 * Codex: 30 phút, khớp số đo (còn ở phút 30, mất ở phút 62) và tài liệu OpenAI (mặc định 30 phút
 * từ GPT-5.6). Antigravity: 30 phút. Đo ở phút 55 (17:15:50) thì đã nguội, nên theo luật anh Dũng
 * đặt, dùng mốc như Codex. Google không công bố hạn, cache tự động không bảo đảm.
 */
export const HAN_UOC_LUONG: Partial<Record<LoaiAgent, number>> = {
  codex: 30 * 60_000,
  antigravity: 30 * 60_000
}
/**
 * Báo "sắp nguội" khi cache còn bấy lâu, mọi agent (anh Dũng 16/12/2026: "còn khoảng 10 phút").
 * Hạn ngắn hơn 25 phút (Claude cache 5 phút) thì 10 phút dài hơn cả hạn: lấy 40% hạn (5 phút → 2 phút).
 */
export const SAP_NGUOI_MS = 10 * 60_000
export const nguongSapNguoi = (han: number): number => Math.min(SAP_NGUOI_MS, Math.round(han * 0.4))
/** Loại cache theo thời gian còn lại và hạn: một nguồn cho bảng, thanh trạng thái và tệp cho máy. */
export function loaiCache(conMs: number, hanMs: number): 'warm' | 'low' | 'cold' {
  if (conMs <= 0) return 'cold'
  return conMs <= nguongSapNguoi(hanMs) ? 'low' : 'warm'
}

/**
 * Phiên có cần báo «sắp nguội» (cảnh báo đỏ trên bảng/thanh trạng thái, nhắc nhắn tiếp, ghi sap-nguoi.json) không (Item 59):
 * - Đang chạy (`working`): lượt tới tự làm mới cache → không báo.
 * - Đã xong việc (`done`): không làm tiếp → không báo.
 * - Cuộc chạy lịch tự động (`lichTuDong`): mỗi lần chạy là cuộc riêng, không dùng lại → không báo.
 */
export function canBaoSapNguoi(d: { tinhTrang?: string; trangThai: string; cache?: { kind: string }; lichTuDong?: boolean }): boolean {
  return (
    (d.tinhTrang === undefined || d.tinhTrang === 'theo-doi') &&
    d.cache?.kind === 'low' &&
    d.trangThai !== 'working' &&
    d.trangThai !== 'done' &&
    d.lichTuDong !== true
  )
}

/**
 * Giá đọc lại cache so với giá đầu vào mới (tra ngày 15/12/2026, tài liệu Anthropic, OpenAI, Google;
 * chỉ để so tương đối: Codex và Antigravity trên máy này chạy bằng gói, trừ hạn mức, không tính tiền
 * theo token). Codex gpt-6-luna: 0,1; Gemini 4: 0,05.
 */
export const GIA_DOC_CACHE: Record<LoaiAgent, number> = { claude: 0.1, codex: 0.1, antigravity: 0.05 }

/** Giữ tối đa bấy nhiêu bước mỗi phiên, như phien-cache. */
export const TOI_DA_BUOC = 200

export function giuCuoi(buoc: Buoc[], n = TOI_DA_BUOC): Buoc[] {
  return buoc.length > n ? buoc.slice(-n) : buoc
}

/** Tỷ lệ trúng cache của các bước: doc / (moi + doc + ghi). Không có bước thì undefined. */
export function tyLeTrung(buoc: Buoc[]): number | undefined {
  let doc = 0
  let tong = 0
  for (const b of buoc) {
    doc += b.doc
    tong += b.moi + b.doc + b.ghi
  }
  return tong > 0 ? doc / tong : undefined
}

/** Tách văn bản thành các dòng JSON; dòng cuối chưa có dấu xuống dòng là đang ghi dở, bỏ. */
export function* cacDong(text: string): Generator<{ o: any } | { hong: true }> {
  const end = text.lastIndexOf('\n')
  if (end < 0) return
  for (const line of text.slice(0, end).split('\n')) {
    if (!line.trim()) continue
    try {
      yield { o: JSON.parse(line) }
    } catch {
      yield { hong: true }
    }
  }
}

export const so = (x: unknown): number => (typeof x === 'number' && Number.isFinite(x) && x > 0 ? x : 0)
export const gio = (x: unknown): number | undefined => {
  if (typeof x !== 'string') return undefined
  const t = Date.parse(x)
  return Number.isFinite(t) ? t : undefined
}

/** Gộp bước mới đọc vào bước cũ: cùng `khoa` thì bản sau thay bản trước. Giữ tối đa TOI_DA_BUOC. */
export function gopBuoc(cu: Buoc[], moi: Buoc[]): Buoc[] {
  const khoaMoi = new Set(moi.map((b) => b.khoa).filter((k): k is string => !!k))
  const giu = khoaMoi.size ? cu.filter((b) => !b.khoa || !khoaMoi.has(b.khoa)) : cu
  return giuCuoi([...giu, ...moi].sort((a, b) => a.at - b.at))
}
