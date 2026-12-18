// Bảng nhà cung cấp viết cứng (THIET-KE.md §6.5). Không có ô nhập URL tùy ý.
// Link lấy key chép từ FreeLLMAPI (MIT, © 2026 Tashfeen Ahmed), client/src/components/keys/shared.tsx@294c23f
// (chỉ 6 dòng dữ liệu của nhà chính chủ).

export type IdNha = 'google' | 'groq' | 'nvidia' | 'openrouter' | 'cerebras' | 'mistral'

export type Nha = {
  id: IdNha
  ten: string
  /** Gốc điểm cuối kiểu OpenAI, không có dấu `/` cuối. */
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
}

export const NHA: Record<IdNha, Nha> = {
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
  mistral: { id: 'mistral', ten: 'Mistral', baseUrl: 'https://api.mistral.ai/v1', linkKey: 'https://console.mistral.ai/api-keys/', trungGian: false, diemThu: '/models' }
}

export const DS_NHA = Object.keys(NHA) as IdNha[]
export const laNha = (x: unknown): x is IdNha => typeof x === 'string' && Object.prototype.hasOwnProperty.call(NHA, x)

/** Nhà mặc định của `chuoi:mac-dinh` (anh Dũng chốt 17/12/2026). */
export const NHA_MAC_DINH: IdNha = 'openrouter'

/** Model mồi cho bảng (anh thêm/bớt trên bảng). Tên model của nhà, không có tiền tố nhà. */
export const MODEL_MOI: Record<IdNha, string[]> = {
  // Kiểm openrouter.ai/models?max_price=0 ngày 18/12/2026: llama-3.3-70b-instruct:free đã bị gỡ; hai model dưới còn.
  openrouter: ['nvidia/nemotron-3-ultra-550b-a55b:free', 'google/gemma-4-31b-it:free'],
  google: ['gemini-2.5-flash'],
  groq: ['llama-3.3-70b-versatile'],
  nvidia: ['meta/llama-3.3-70b-instruct'],
  cerebras: ['llama-3.3-70b'],
  mistral: ['mistral-small-latest']
}

/** Model mặc định cũ đã bị nhà gỡ: chuỗi `mac-dinh` còn đúng nguyên bản cũ (anh chưa sửa) thì dùng mặc định mới
 *  (chỉ trong bộ nhớ, không sửa storage; lần anh sửa chuỗi sau sẽ ghi bản mới). */
export const MAC_DINH_DA_GO: readonly string[] = ['openrouter/meta-llama/llama-3.3-70b-instruct:free']

/** Tên model hợp lệ (không chứa khoảng trắng, không có `..`). */
export const MAU_MODEL = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/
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
