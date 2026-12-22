// Danh sách model đề xuất (gợi ý mặc định, anh sửa được ở thẻ «Nâng cao», mục «Thứ tự đổi model (chuỗi)»).
// CHỈ dùng tên đã đối chiếu trên trang chính thức ngày 18/12/2026 (TIEN-DO.md, bàn giao ~23:30). Bản Muse đề xuất
// (docs/key-api/model-de-xuat-muse-18-12.json) có nhiều tên SAI: không chép từ đó (danh sách TEN_SAI_DA_BIET bên dưới
// được phép thử chặn).
// Chưa đưa vào: Cloudflare (tiền tố `@cf/<org>/` chưa kiểm), NVIDIA (mã API chưa đối chiếu được).
//
// Nhãn việc là đánh giá sơ bộ để xếp thứ tự xoay, không phải số đo: «ma» viết mã, «tieng-viet» trả lời tiếng Việt,
// «doc-dai» đọc tài liệu dài. Thứ tự trong mảng là thứ tự xoay: chuỗi gợi ý giữ nguyên thứ tự này.

export type Viec = 'ma' | 'tieng-viet' | 'doc-dai'
export const DS_VIEC: readonly Viec[] = ['ma', 'tieng-viet', 'doc-dai']
export const TEN_VIEC: Record<Viec, string> = { ma: 'viết mã', 'tieng-viet': 'tiếng Việt', 'doc-dai': 'đọc dài' }

/** `dieuKien`: điều kiện dùng (tín dụng có hạn, hạn mức, hoặc lý do tạm tắt) hiện cạnh model trên bảng, kèm `kiemNgay`.
 *  `coTheTinhPhi`: dùng tín dụng một lần/có hạn hay cần gắn thanh toán → KHÔNG tự bật, anh tự chọn bật (kiểm mù PR #8, VỪA).
 *  `tamTat`: model kiểm thực tế lỗi liên tục (400/402) → KHÔNG tự bật và không đưa vào chuỗi gợi ý mặc định, nhưng giữ
 *  trong cấu hình để anh tự bật lại khi nhà khắc phục. */
export type ModelDeXuat = { dich: string; viec: readonly Viec[]; dieuKien?: string; kiemNgay?: string; coTheTinhPhi?: boolean; tamTat?: boolean }
const CEREBRAS = { dieuKien: 'Cerebras: tín dụng dùng thử $5 một lần, hết sau 30 ngày; phải thêm phương thức thanh toán', kiemNgay: '2026-12-18', coTheTinhPhi: true } as const
const SAMBANOVA = { dieuKien: 'SambaNova: Free Tier khi chưa gắn thẻ, hạn mức thấp', kiemNgay: '2026-12-18' } as const
const SAMBANOVA_402 = { dieuKien: 'SambaNova: trả lỗi 402 (yêu cầu thanh toán; gọi nhầm sẽ khóa cả key)', kiemNgay: '2026-12-21', tamTat: true } as const
const COHERE = { dieuKien: 'Cohere: key dùng thử 1.000 lượt/tháng', kiemNgay: '2026-12-18' } as const

export const MODEL_DE_XUAT: readonly ModelDeXuat[] = [
  // OpenRouter (openrouter.ai/models?max_price=0, kiểm 18/12/2026; kiểm chất lượng 21/12/2026)
  { dich: 'openrouter/nvidia/nemotron-3-ultra-550b-a55b:free', viec: ['ma', 'doc-dai'], dieuKien: 'OpenRouter: endpoint miễn phí lỗi 400 (0% uptime)', kiemNgay: '2026-12-21', tamTat: true },
  { dich: 'openrouter/z-ai/glm-5.3:free', viec: ['ma', 'tieng-viet'] },
  { dich: 'openrouter/google/gemma-4-31b-it:free', viec: ['tieng-viet'] },
  { dich: 'openrouter/nvidia/nemotron-3.5-super-vl:free', viec: ['doc-dai'] },
  // Google AI Studio (gói miễn phí)
  { dich: 'google/gemini-3.8-flash', viec: ['tieng-viet', 'doc-dai', 'ma'] },
  { dich: 'google/gemini-3.6-flash', viec: ['tieng-viet', 'doc-dai'] },
  { dich: 'google/gemini-4-hydrogen', viec: ['tieng-viet'] },
  // Groq
  { dich: 'groq/openai/gpt-oss-120b', viec: ['ma'] },
  { dich: 'groq/llama-3.3-70b-versatile', viec: ['tieng-viet'], dieuKien: 'Groq: trả lỗi 400 (đã rời gói miễn phí tự phục vụ)', kiemNgay: '2026-12-21', tamTat: true },
  { dich: 'groq/openai/gpt-oss-20b', viec: ['ma'] },
  { dich: 'groq/qwen/qwen3.8-27b', viec: ['ma'] },
  // Cerebras
  { dich: 'cerebras/gpt-oss-120b', viec: ['ma'], ...CEREBRAS },
  { dich: 'cerebras/qwen-3.8-27b', viec: ['ma', 'tieng-viet'], ...CEREBRAS },
  { dich: 'cerebras/inkling-2-small', viec: ['tieng-viet'], ...CEREBRAS },
  // SambaNova
  { dich: 'sambanova/GLM-5.3', viec: ['ma', 'tieng-viet'], ...SAMBANOVA_402 },
  { dich: 'sambanova/gpt-oss-120b', viec: ['ma'], ...SAMBANOVA_402 },
  { dich: 'sambanova/MiniMax-M3.1-Flash', viec: ['doc-dai'], ...SAMBANOVA_402 },
  { dich: 'sambanova/gemma-4-31B-it', viec: ['tieng-viet'], ...SAMBANOVA },
  // Cohere
  { dich: 'cohere/command-a-plus-05-2026', viec: ['tieng-viet', 'doc-dai'], ...COHERE },
  { dich: 'cohere/command-a-reasoning-08-2025', viec: ['doc-dai'], ...COHERE }
]

/** Tên model đã biết là SAI hoặc đã bị gỡ (Muse 18/12/2026, OpenRouter gỡ): không được xuất hiện trong gợi ý. */
export const TEN_SAI_DA_BIET: readonly string[] = [
  'openrouter/cohere/north-mini-code:free',
  'openrouter/z-ai/glm-4.7-flash:free',
  'openrouter/meta-llama/llama-3.3-70b-instruct:free'
]

/** Chuỗi gợi ý theo việc: tên chuỗi → danh sách đích (thứ tự xoay). Mỗi chuỗi tối đa 12 đích (luật `chuoi.dat`). */
export const TEN_CHUOI_VIEC: Record<Viec, string> = { ma: 'viet-ma', 'tieng-viet': 'tieng-viet', 'doc-dai': 'doc-dai' }
export function chuoiViec(v: Viec): string[] {
  return MODEL_DE_XUAT.filter((m) => !m.tamTat && m.viec.includes(v))
    .map((m) => m.dich)
    .slice(0, 12)
}
/** `chuoi:mac-dinh`: model đề xuất của MỘT nhà duy nhất, OpenRouter (anh Dũng chốt 17/12/2026: chuỗi mặc định một nhà,
 *  dự phòng tắt), theo thứ tự xoay. Viết thẳng tên nhà ở đây để không nhập vòng với nha-cung-cap.ts (NHA_MAC_DINH);
 *  phép thử giữ hai chỗ khớp nhau. */
export const NHA_CHUOI_MAC_DINH = 'openrouter'
export const dichMacDinh = (): string[] =>
  MODEL_DE_XUAT.filter((m) => !m.tamTat && m.dich.startsWith(`${NHA_CHUOI_MAC_DINH}/`))
    .map((m) => m.dich)
    .slice(0, 12)

/** Model đề xuất được TỰ BẬT khi mới cài (không tính model có thể tính phí hay đang tạm tắt). */
export const tuBat = (m: ModelDeXuat) => !m.coTheTinhPhi && !m.tamTat
/** Phiên bản cấu hình model: áp tắt mặc định các model `tamTat` CHỈ MỘT LẦN cho máy đã lưu `keyApi.models` ở bản cũ
 *  (chuyển đổi trong bộ nhớ lúc nạp, ghi kèm khóa `_pb` cùng lần ghi `model.dat` — cùng nguyên tắc `PHIEN_BAN_CHUOI`). */
export const PHIEN_BAN_MODEL = 2
export const KHOA_PB_MODEL = '_pb'
/** Phiên bản cấu hình chuỗi: nâng `mac-dinh` cũ CHỈ MỘT LẦN, rồi ghi số này (kiểm mù PR #8, VỪA: trước đây nâng ở
 *  mỗi lần khởi động, ghi đè cả chuỗi anh vừa cắt còn đúng một đích trùng bản cũ). */
export const PHIEN_BAN_CHUOI = 2

/** Các bản `mac-dinh` mặc định cũ (anh chưa sửa thì nâng lên bản mới). */
export const MAC_DINH_CU: readonly (readonly string[])[] = [
  ['openrouter/meta-llama/llama-3.3-70b-instruct:free'],
  ['openrouter/nvidia/nemotron-3-ultra-550b-a55b:free']
]
