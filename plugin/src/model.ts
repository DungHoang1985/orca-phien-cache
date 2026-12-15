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
  /** Viết ra. */
  ra: number
  /** Ngữ cảnh của bước này = moi + doc + ghi. */
  ngu: number
  /** Cửa sổ ngữ cảnh, nếu nhật ký cho biết (Codex). */
  cuaSo?: number
  /**
   * Lượt trả lời một tin làm ấm: tin người dùng ngay trước nó bắt đầu bằng `[phien-cache]`.
   * Chỉ là cờ đúng/sai rút từ tiền tố; không giữ chữ của tin.
   */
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
