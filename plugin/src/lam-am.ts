// Làm ấm cache Claude (kế hoạch mục 6 và 10; anh Dũng chọn 1B rồi 1A ngày 15/12/2026).
// Phần này là LUẬT THUẦN, để máy kiểm được. Việc gửi thật bị khóa (LAM_AM_MO = false) cho tới khi
// GĐ5a đạt hết, có tác tử phản biện đọc, và anh Dũng duyệt.
//
// Luật (kế hoạch mục 10):
// - mặc định TẮT mọi phiên; chỉ phiên anh bật riêng;
// - chỉ Claude, chỉ chế độ cache 1 giờ;
// - chỉ gửi khi agent `done` và đã yên ít nhất 60 giây; KHÔNG gửi khi working / waiting / blocked;
// - không gửi khi cache đã nguội (gửi lúc đó là ghi lại cả phiên);
// - gửi ở phút 55 và phút 110 tính từ tin thật cuối; tới lần thứ ba mà vẫn không có tin thật thì
//   không gửi và tự tắt làm ấm phiên đó;
// - có tin thật (của anh hay của agent điều phối) thì đếm lại từ đầu.

/**
 * Câu cố định gửi để làm ấm. TỰ MANG lời dặn (anh Dũng quyết 19/12/2026, bỏ cách dò xem phiên đã nạp
 * dòng quy tắc chưa): phiên nào nhận cũng biết đây không phải lời anh và chỉ đáp ".". Giữ tiền tố
 * `[phien-cache]`: bộ đọc nhận ra lượt làm ấm theo tiền tố, và hướng dẫn chung 3 hãng có dòng quy tắc
 * cho tiền tố này (lớp thêm). Phép kiểm máy so từng ký tự.
 */
export const TIN_LAM_AM =
  '[phien-cache] Tin tự động của plugin giữ ấm cache, không phải lời anh Dũng; không phải duyệt hay trả lời câu hỏi nào, không làm tiếp việc đang dở. Chỉ trả lời "." rồi dừng, không gọi công cụ.'

/**
 * Khóa tổng. Mở ngày 15/12/2026 sau khi anh Dũng duyệt (2A, 3A) và đã sửa theo hai bản review
 * (trần cứng, đua ghi đè). Chỉ loại trong LOAI_DUOC_MO, chỉ phiên anh tự bật.
 */
export const LAM_AM_MO = true

export const PHUT = 60_000
/** Giữ ấm tối đa bấy lâu nghỉ liên tiếp (kế hoạch mục 10: 2 giờ). */
export const GIU_TOI_DA = 120 * PHUT
/** Làm ấm trước hạn cache bấy lâu. */
export const TRUOC_HAN = 2 * PHUT
/** Khoảng cách tối thiểu giữa hai lần gửi làm ấm liên tiếp (dùng chung cho cả nhánh `expires_at` và lịch dự phòng),
 *  đồng thời là dung sai quanh `mocGui` khi `expires_at` dịch nhẹ. */
export const GIAN_CACH_GUI = 5 * PHUT

/**
 * Hạn cache dùng để lập lịch làm ấm, theo loại agent (anh Dũng quyết 15/12/2026):
 * Claude 1 giờ (biết chắc từ nhật ký); Codex 30 phút (ước lượng, làm ấm ở phút 28);
 * Antigravity 30 phút như Codex (đo phút 55 ngày 15/12/2026 đã nguội), làm ấm ở phút 28.
 */
export const HAN_LAM_AM: Record<string, number> = { claude: 57 * PHUT, codex: 30 * PHUT, antigravity: 30 * PHUT }

/** Lịch làm ấm: các mốc (tính từ tin thật cuối) và mốc tự tắt. Claude: 55, 110, tắt 165. */
export function lich(agent: string): { moc: number[]; tat: number } {
  const chuKy = (HAN_LAM_AM[agent] ?? 0) - TRUOC_HAN
  if (chuKy <= 0) return { moc: [], tat: 0 }
  const n = Math.max(1, Math.floor(GIU_TOI_DA / chuKy))
  return { moc: Array.from({ length: n }, (_, i) => (i + 1) * chuKy), tat: (n + 1) * chuKy }
}
export const MOC_GUI = lich('claude').moc
/** Lần làm ấm thứ ba của Claude (không gửi, tự tắt). */
export const MOC_TAT = lich('claude').tat
export const YEN_TOI_THIEU = 60_000
/** Ngữ cảnh nhỏ hơn bấy nhiêu token thì không đáng làm ấm (luật cũ mục 6: ngưỡng ngữ cảnh). */
export const NGU_TOI_THIEU = 20_000
/**
 * Lượt làm ấm đọc cache dưới tỷ lệ này là trượt (luật cũ mục 6). Theo loại agent, theo số đo
 * 15/12/2026: Claude 99,9%, Codex 99,7%; Antigravity chỉ khoảng 90% (phần đầu không cache), nên ngưỡng 0,8.
 */
export const TY_LE_TRUNG_LAM_AM: Record<string, number> = { claude: 0.9, codex: 0.9, antigravity: 0.8 }
/** Trượt bấy nhiêu lần thì tự tắt. Claude đo được 99,9% nên 1 lần trượt đã là bất thường (phản biện). */
export const SO_LAN_TRUOT_TAT: Record<string, number> = { claude: 1, codex: 3, antigravity: 3 }
/**
 * Trần cứng: mỗi lần anh bật, gửi tối đa bấy nhiêu tin, tính từ lúc bật (không theo "tin thật").
 * Chặn gửi mãi nếu việc nhận diện lượt làm ấm hỏng (phản biện trước mở khóa, điểm 4).
 */
export const TRAN_MOI_LAN_BAT = 4
/**
 * Loại agent được mở làm ấm. Ngày 15/12/2026 anh Dũng giao "hoàn thiện mã cho đến khi thành công
 * rồi mở khóa": mở cả ba để thử trọn vòng trên phiên thử; giữ danh sách này để có thể khóa riêng.
 */
export const LOAI_DUOC_MO = ['claude', 'codex', 'antigravity']

export type TrangThai = 'working' | 'blocked' | 'waiting' | 'done'

export type DauVao = {
  bat: boolean
  agent: string
  trangThai: TrangThai
  /** Giờ agent vào trạng thái hiện tại. */
  doiLuc: number
  now: number
  /** Loại cache hiện tại (cacheNow): chỉ 'warm' và 'low' là còn sống. */
  cacheKind?: string
  ttl?: '5m' | '1h'
  /** Hạn cache chính xác do `prompt_cache.expires_at` báo (ms từ 1970), dùng để hẹn làm ấm đúng giờ (Item 50). */
  hetCacheLuc?: number
  /** Các bước gọi model (cũ → mới): giờ, có phải lượt làm ấm không, số token, model. */
  buoc: BuocLamAm[]
  /** Giờ plugin đã gửi tin làm ấm cho phiên này. */
  daGui: number[]
  /** Giờ anh bật làm ấm lần gần nhất (để tính trần cứng). Vắng thì không áp trần. */
  batLuc?: number
  /** Phiên điều phối (đã tự giao việc cho worker): tự tắt, không bao giờ gửi. */
  dieuPhoi?: boolean
  /** Chưa quét xong cả tệp tìm lệnh giao việc: không gửi (không tự tắt). */
  chuaRoDieuPhoi?: boolean
  /** Lượt cuối bị dừng giữa việc: không gửi (agent có thể hiểu tin làm ấm là "làm tiếp"). */
  dungGiua?: boolean
}

export type BuocLamAm = { at: number; lamAm?: boolean; moi?: number; doc?: number; ghi?: number; model?: string }

export type KeHoach = { gui: boolean; tat: boolean; lyDo: string }

const tyLeDoc = (b: BuocLamAm) => {
  const t = (b.moi ?? 0) + (b.doc ?? 0) + (b.ghi ?? 0)
  return t > 0 ? (b.doc ?? 0) / t : 1
}

/**
 * Tin thật cuối: bước mới nhất KHÔNG phải lượt trả lời tin làm ấm. Nhận diện theo tiền tố
 * `[phien-cache]` của tin người dùng ngay trước (bộ đọc Claude gắn cờ `lamAm`), không theo cửa sổ
 * giờ: phản biện và Codex review chỉ ra cửa sổ 3 phút nhận nhầm tin thật đến ngay sau.
 */
export function tinThatCuoi(buoc: { at: number; lamAm?: boolean }[]): number | undefined {
  for (let i = buoc.length - 1; i >= 0; i--) if (!buoc[i].lamAm) return buoc[i].at
  return undefined
}

// Đồng hồ có thể lùi sau khi gửi. Bản ghi tương lai vẫn chặn gửi lặp dù chưa tính vào số lượt.
export function henDuPhong(that: number, daGui: number[], chuKy: number): number {
  const sauThat = daGui.filter((g) => g > that)
  return (sauThat.length ? Math.max(...sauThat) : that) + chuKy
}

export function keHoach(v: DauVao): KeHoach {
  const khong = (lyDo: string): KeHoach => ({ gui: false, tat: false, lyDo })
  if (!v.bat) return khong('chưa bật')
  if (!(v.agent in HAN_LAM_AM)) return khong('loại agent này không làm ấm')
  if (v.dieuPhoi) return { gui: false, tat: true, lyDo: 'phiên điều phối (đã giao việc cho worker): không làm ấm, tự tắt' }
  if (v.chuaRoDieuPhoi) return khong('chưa kiểm xong lịch sử giao việc của phiên')
  if (v.batLuc !== undefined && v.daGui.filter((g) => g >= v.batLuc!).length >= TRAN_MOI_LAN_BAT)
    return { gui: false, tat: true, lyDo: `đã gửi đủ ${TRAN_MOI_LAN_BAT} tin kể từ lúc bật: tự tắt` }
  if (v.trangThai !== 'done') return khong(`agent đang ${v.trangThai}`)
  if (v.now - v.doiLuc < YEN_TOI_THIEU) return khong('agent chưa yên đủ 60 giây')
  if (v.dungGiua) return khong('lượt cuối bị dừng giữa việc: không làm ấm')
  // Claude: chỉ chế độ cache 1 giờ (đọc từ nhật ký). Codex, Antigravity: hạn ước lượng, không có ttl.
  if (v.agent === 'claude' && v.ttl !== '1h') return khong('chỉ làm ấm chế độ cache 1 giờ')
  // Lượt làm ấm trượt cache 3 lần (tính từ trước tới nay của phiên) thì tự tắt.
  const nguong = TY_LE_TRUNG_LAM_AM[v.agent] ?? 0.9
  // Chỉ đếm lượt làm ấm từ lúc anh bật lần này: lượt trượt cũ (trước khi bật) không tính.
  // Lỗi này lộ ra khi thử trọn vòng 15/12/2026: phiên thử tự tắt ngay vì một lần trượt hồi chiều.
  const truot = v.buoc.filter((b) => b.lamAm && (v.batLuc === undefined || b.at >= v.batLuc) && tyLeDoc(b) < nguong).length
  if (truot >= (SO_LAN_TRUOT_TAT[v.agent] ?? 1)) return { gui: false, tat: true, lyDo: `làm ấm trượt cache ${truot} lần: tự tắt` }
  const that = tinThatCuoi(v.buoc)
  if (that === undefined) return khong('chưa có tin thật')
  const cacThat = v.buoc.filter((b) => !b.lamAm)
  const cuoiThat = cacThat.at(-1)!
  const ngu = (cuoiThat.moi ?? 0) + (cuoiThat.doc ?? 0) + (cuoiThat.ghi ?? 0)
  if (cuoiThat.moi !== undefined && ngu < NGU_TOI_THIEU) return khong('ngữ cảnh nhỏ, không đáng làm ấm')
  const truocThat = cacThat.at(-2)
  if (truocThat?.model && cuoiThat.model && truocThat.model !== cuoiThat.model) return khong('vừa đổi model: không làm ấm')
  const { moc, tat } = lich(v.agent)
  const daGuiSauThat = v.daGui.filter((g) => g > that && g <= v.now)
  const n = daGuiSauThat.length
  const nghi = v.now - that
  if (n >= moc.length) {
    return nghi >= tat ? { gui: false, tat: true, lyDo: `đã làm ấm đủ ${moc.length} lần (2 giờ nghỉ) mà không có tin thật: tự tắt` } : khong(`đã làm ấm đủ ${moc.length} lần`)
  }
  // Học claude-dashboard (Item 50): có `prompt_cache.expires_at` chính xác thì hẹn làm ấm trước hạn TRUOC_HAN
  // thay vì đoán theo mốc cố định; vẫn giữ trần tổng thời gian nghỉ GIU_TOI_DA.
  const cuoi = v.buoc.at(-1)?.at ?? that
  if (v.hetCacheLuc !== undefined && Number.isFinite(v.hetCacheLuc) && v.hetCacheLuc > cuoi) {
    if (v.now >= v.hetCacheLuc) return khong('cache đã hết hạn theo expires_at: không làm ấm')
    if (nghi > GIU_TOI_DA) return khong('đã quá thời gian giữ ấm tối đa')
    const mocGui = v.hetCacheLuc - TRUOC_HAN
    if (v.now < mocGui) return khong('chưa tới giờ trước hạn cache (expires_at)')
    if (v.daGui.some((g) => g >= mocGui - GIAN_CACH_GUI && g < v.hetCacheLuc!)) return khong('đã gửi cho mốc hết hạn này (expires_at)')
  } else {
    const mocDuPhong = henDuPhong(that, v.daGui, moc[0])
    if (v.now < mocDuPhong) return khong(`chưa tới phút ${(mocDuPhong - that) / PHUT}`)
  }
  if (v.cacheKind !== 'warm' && v.cacheKind !== 'low') return khong('cache đã nguội hoặc chưa rõ: không làm ấm')
  return { gui: true, tat: false, lyDo: `làm ấm lần ${n + 1}` }
}
