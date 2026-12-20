// Dữ liệu của trình hướng dẫn thêm key 3 bước ở thẻ «Key» (thiet-ke/key-api-ux/DE-XUAT.md §4.1, bước 3). Mã thuần:
// bảng nhập được (không `node:`, không kho bí mật). Không chứa key hay link: link lấy key vẫn lấy từ bảng nhà
// (`nha-cung-cap.ts`, mở qua bộ lọc link lúc bấm).
//
// Câu lợi ích và điều kiện thẻ lấy từ `khuyen-mai-du-lieu.ts` (kiểm 18/12/2026, chỉ là đầu mối, chưa kiểm ưu đãi có thật)
// và ghi chú đã có trong `nha-cung-cap.ts`. Số liệu chưa kiểm được trên trang chính chủ thì nói «khoảng» hoặc không nêu.
import type { IdNhaCo } from './nha-cung-cap'

/** Thẻ ngân hàng khi đăng ký: không cần / cần / chưa rõ. */
export type CanThe = 'khong' | 'can' | 'chua_ro'

export type HuongDanNha = {
  /** Một câu lợi ích đời thường (§5.4). */
  loiIch: string
  the: CanThe
  /** «Nên chọn»: lên đầu danh sách, hiện sẵn (§4.1 bước 1). */
  nenChon?: boolean
  /** Các bước trên trang của nhà (§4.1 bước 2), 3–4 câu. Chữ trên trang có thể đổi: câu viết theo việc cần làm. */
  buoc: readonly string[]
}

const CHEP_NGAY = 'Chép key ngay: trang chỉ hiện key một lần.'

/** Thứ tự là thứ tự hiện (§5.3): miễn phí lâu dài không cần thẻ trước, rồi tín dụng tặng một lần, rồi nhà cần nạp tiền. */
export const HUONG_DAN_NHA: Record<IdNhaCo, HuongDanNha> = {
  google: {
    loiIch: 'Miễn phí lâu dài: Gemini Flash, Gemma. Hạn mức tính theo ngày.',
    the: 'khong',
    nenChon: true,
    buoc: ['Đăng nhập bằng tài khoản Google.', 'Bấm «Create API key» (Tạo key API).', 'Trang hỏi chọn dự án thì để mặc định.', 'Bấm nút chép bên cạnh key vừa tạo.']
  },
  groq: {
    loiIch: 'Miễn phí lâu dài, trả lời rất nhanh. Khoảng 100 câu hỏi/ngày.',
    the: 'khong',
    nenChon: true,
    buoc: ['Đăng nhập (tài khoản Google hoặc email).', 'Bấm «Create API Key», đặt tên bất kỳ.', CHEP_NGAY]
  },
  openrouter: {
    loiIch: 'Miễn phí lâu dài với model có đuôi «:free»: khoảng 50 câu hỏi/ngày. Là nhà chuyển tiếp: câu hỏi đi qua OpenRouter rồi tới nhà chạy model.',
    the: 'khong',
    nenChon: true,
    buoc: ['Đăng nhập (tài khoản Google hoặc email).', 'Bấm «Create Key», đặt tên bất kỳ; ô giới hạn tiền để trống.', CHEP_NGAY]
  },
  zai: {
    loiIch: 'Miễn phí lâu dài với model GLM Flash.',
    the: 'khong',
    buoc: ['Đăng ký hoặc đăng nhập.', 'Mở trang «API Keys», bấm tạo key mới.', CHEP_NGAY]
  },
  nvidia: {
    loiIch: 'Miễn phí để thử nhiều model lớn. Có thể phải xác minh số điện thoại.',
    the: 'khong',
    buoc: ['Đăng nhập tài khoản NVIDIA (đăng ký miễn phí).', 'Bấm «Generate API Key».', 'Chép key (bắt đầu bằng nvapi-).']
  },
  sambanova: {
    loiIch: 'Miễn phí khi chưa thêm thẻ ngân hàng; hạn mức thấp: khoảng 20 câu hỏi/ngày mỗi model.',
    the: 'khong',
    buoc: ['Đăng ký hoặc đăng nhập.', 'Mở trang «APIs», bấm tạo key mới.', CHEP_NGAY]
  },
  cohere: {
    loiIch: 'Key dùng thử miễn phí: 1.000 lượt/tháng.',
    the: 'chua_ro',
    buoc: ['Đăng ký hoặc đăng nhập.', 'Mở trang «API Keys»: key dùng thử (Trial key) có sẵn.', 'Bấm nút chép bên cạnh key dùng thử.']
  },
  cloudflare: {
    loiIch: '10.000 Neurons/ngày miễn phí. Cần thêm Account ID ở bước dán key.',
    the: 'chua_ro',
    buoc: ['Đăng nhập Cloudflare, mở trang Workers AI.', 'Chép Account ID (32 ký tự) trên trang này.', 'Bấm «Use REST API», rồi tạo token cho Workers AI.', 'Chép token ngay (trang chỉ hiện một lần). Giữ cả Account ID và token: bước 3 cần dán cả hai.']
  },
  nebius: {
    loiIch: 'Tín dụng tặng một lần qua Builder Program (hết hạn 90 ngày).',
    the: 'khong',
    buoc: ['Đăng ký hoặc đăng nhập.', 'Mở trang «API keys», bấm tạo key mới.', CHEP_NGAY]
  },
  alibaba: {
    loiIch: 'Người mới: khoảng 1 triệu token mỗi model trong 90 ngày (phải tạo key ở vùng Singapore).',
    the: 'chua_ro',
    buoc: ['Đăng nhập Alibaba Cloud, chọn vùng Singapore.', 'Bấm «Create API Key».', 'Chép key (bắt đầu bằng sk-).']
  },
  cerebras: {
    loiIch: 'Tặng 5 USD dùng thử; phải thêm thẻ ngân hàng.',
    the: 'can',
    buoc: ['Đăng nhập.', 'Mở trang «API Keys», bấm tạo key mới.', CHEP_NGAY]
  },
  mistral: {
    loiIch: 'Có thể phải nạp tiền mới dùng được API, tùy tài khoản và gói.',
    the: 'chua_ro',
    buoc: ['Đăng nhập.', 'Mở trang «API Keys», bấm tạo key mới.', CHEP_NGAY]
  }
}

/** Bước trên trang cho nhà không có ở trên (nhà tự nhập ở thẻ «Nâng cao»). */
export const BUOC_CHUNG: readonly string[] = ['Đăng nhập trang của nhà cung cấp.', 'Tìm trang «API keys», bấm tạo key mới.', 'Chép key ngay: nhiều trang chỉ hiện key một lần.']

/** Thứ tự hiện của các nhà trong bước 1: «Nên chọn» trước, rồi theo thứ tự trong `HUONG_DAN_NHA`; nhà lạ (tự nhập) cuối. */
export function xepNha<T extends { id: string }>(ds: readonly T[]): T[] {
  const thuTu = Object.keys(HUONG_DAN_NHA)
  const hang = (id: string) => {
    const i = thuTu.indexOf(id)
    if (i < 0) return 10_000
    return (HUONG_DAN_NHA[id as IdNhaCo].nenChon ? 0 : 1000) + i
  }
  return [...ds].sort((a, b) => hang(a.id) - hang(b.id))
}

export const huongDanCua = (id: string): HuongDanNha | null => (id in HUONG_DAN_NHA ? HUONG_DAN_NHA[id as IdNhaCo] : null)

/** Chữ huy hiệu thẻ ngân hàng (xanh: không vướng, đỏ: vướng, vàng: chưa rõ). */
export const THE_CHU: Record<CanThe, { chu: string; tone: 'success' | 'danger' | 'warning' }> = {
  khong: { chu: 'Không cần thẻ ngân hàng', tone: 'success' },
  can: { chu: 'Cần thẻ ngân hàng', tone: 'danger' },
  chua_ro: { chu: 'Thẻ ngân hàng: chưa rõ', tone: 'warning' }
}
