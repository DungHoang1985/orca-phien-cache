// Kịch bản cho `orca plugin check` và `orca plugin shot --scenario` của tab Key API: dữ liệu tự dựng, key che giả,
// không đụng kho key, storage hay worker thật. Giờ tính theo lúc chạy để «dùng lại lúc …» có nghĩa.
import { defineCheck } from 'orca/testing'
import type { DongKey, NhaBang, TrangThaiCong } from './giao-thuc'
import { trangThaiLocRong } from './km-loc'
import { hostMau, NHA } from './nha-cung-cap'

const now = Date.now()

const cong: TrangThaiCong = {
  khoa: null,
  dangNghe: true,
  diaChi: '127.0.0.1:3101',
  loi: null,
  coToken: true,
  congCaiDat: 3101,
  goiCong: 'D:\\orca-phien-cache\\cong-cu\\key-api\\goi_cong.py',
  luotHomNay: 12,
  nganSach: { key: 500, nha: 1000, tong: 2000 },
  conTong: 1988
}

const key = (id: string, them: Partial<DongKey>): DongKey => ({
  id,
  nha: 'openrouter',
  nhan: 'openrouter 1',
  che: '…7f3a',
  bat: true,
  them: now,
  matKhoa: false,
  phanTram: null,
  so429: 0,
  luot: 3,
  maLoi: null,
  nghiDen: null,
  cham90: false,
  nghiVi: null,
  nghiModel: null,
  thuDuoc: true,
  khoaGui: null,
  ...them
})

const keys: DongKey[] = [
  key('a', { phanTram: 12 }),
  key('b', { nha: 'groq', nhan: 'groq 1', che: '…Qz81', maLoi: 'key_hong', nghiVi: 'key_hong', nghiDen: now + 5 * 60_000 }),
  key('c', { nha: 'mistral', nhan: 'mistral 1', che: '…m2Kd', maLoi: 'nha_402', nghiVi: 'nha_402', nghiDen: now + 20 * 60_000 }),
  key('d', { nha: 'nvidia', nhan: 'nvidia 1', che: '…p4Lw', maLoi: 'key_hong', nghiVi: 'key_hong', nghiDen: now + 5 * 60_000, thuDuoc: false })
]

// Tên máy nhận key lấy từ cấu hình thật của nhà (`hostMau`; kiểm mù Codex PR #17, NHẸ: ảnh từng ghi `api.groq.ai`).

const nha = (id: string, ten: string, them: Partial<NhaBang> = {}): NhaBang =>
  ({ id, ten, trungGian: false, linkKey: `https://${id}.ai/keys`, ghiChu: null, tuNhap: false, daXacNhan: true, host: hostMau(id), baseUrl: null, urlDaXacNhan: null, canTaiKhoan: false, ...them }) as NhaBang

const chuoiDs = {
  models: [
    { dich: 'openrouter/z-ai/glm-5.3:free', bat: true },
    { dich: 'groq/llama-3.3-70b-versatile', bat: true },
    { dich: 'mistral/mistral-small-latest', bat: false }
  ],
  chuoi: { 'mac-dinh': { dich: ['openrouter/z-ai/glm-5.3:free', 'groq/llama-3.3-70b-versatile'], nhomDuPhong: ['openrouter', 'groq'] } },
  // Đủ 12 nhà có sẵn (tên như nha-cung-cap.ts) để ảnh bước 1 của trình hướng dẫn thêm key giống bảng thật.
  nha: [
    nha('google', 'Google AI Studio (Gemini)'),
    nha('groq', 'Groq'),
    nha('nvidia', 'NVIDIA NIM'),
    nha('openrouter', 'OpenRouter', { trungGian: true }),
    nha('cerebras', 'Cerebras'),
    nha('mistral', 'Mistral', { ghiChu: NHA.mistral.ghiChu }),
    nha('zai', 'Z.ai (GLM)'),
    nha('cloudflare', 'Cloudflare Workers AI', { canTaiKhoan: true }),
    nha('sambanova', 'SambaNova Cloud'),
    nha('cohere', 'Cohere (cổng tương thích)'),
    nha('alibaba', 'Alibaba Model Studio (quốc tế)'),
    nha('nebius', 'Nebius Token Factory')
  ],
  loiNhaKhac: false
}

const tin = [{ id: 't1', nguon: 'rss', tieuDe: 'Nhà mới tặng tín dụng dùng thử', luc: now, link: 'https://www.youtube.com/shorts/x1', tenMien: ['vidu.example'], daXem: false }]

const requests = (them: Record<string, unknown> = {}) =>
  ({
    'cong.trangThai': cong,
    'key.ds': { khoa: null, keys },
    'chuoi.ds': chuoiDs,
    'km.ds': { bat: true, tin, loc: trangThaiLocRong() },
    ...them
  }) as any

const chuaCoKey = requests({ 'key.ds': { khoa: null, keys: [] }, 'cong.trangThai': { ...cong, dangNghe: false, diaChi: null, coToken: false, luotHomNay: 0, conTong: 2000 } })
const the = (ten: string, them: Record<string, unknown> = {}) => ({ plugin: { 'keyApi.theMoDau': ten, ...them } })
const moHet = { 'keyApi.ncMo': { cong: true, chuoi: true, nhaKhac: true, tin: true } }

export default defineCheck({
  'key': { requests: requests() },
  // Câu tổng màu xanh: mọi key dùng được (DE-XUAT.md §3).
  'key-xanh': { requests: requests({ 'key.ds': { khoa: null, keys: [keys[0], key('e', { nha: 'groq', nhan: 'groq 2', che: '…T7aa' })] } }) },
  'key-rong': {
    requests: requests({
      'key.ds': { khoa: null, keys: [] },
      'cong.trangThai': { ...cong, dangNghe: false, diaChi: null, coToken: false, luotHomNay: 0, conTong: 2000 }
    })
  },
  'key-loi-kho': {
    requests: requests({
      'key.ds': { khoa: 'khong_bao_ve', keys: [] },
      'cong.trangThai': { ...cong, khoa: 'khong_bao_ve', dangNghe: false, diaChi: null, coToken: false }
    })
  },
  'opencode': { requests: requests(), persisted: the('opencode') },
  'opencode-chua-chay': { requests: requests({ 'cong.trangThai': { ...cong, dangNghe: false, diaChi: null, loi: 'cong_dang_ban' } }), persisted: the('opencode') },
  'nang-cao': { requests: requests(), persisted: the('nang-cao') },
  'nang-cao-mo': { requests: requests(), persisted: the('nang-cao', moHet) },
  // Ảnh chỉ có 912 px đầu: mỗi kịch bản mở MỘT mục để thấy được nội dung mục đó (kiểm mù PR #16, NHẸ).
  'nang-cao-chuoi': { requests: requests(), persisted: the('nang-cao', { 'keyApi.ncMo': { chuoi: true } }) },
  'nang-cao-nha-khac': { requests: requests(), persisted: the('nang-cao', { 'keyApi.ncMo': { nhaKhac: true } }) },
  'nang-cao-tin': { requests: requests(), persisted: the('nang-cao', { 'keyApi.ncMo': { tin: true } }) },
  'nang-cao-loi': { requests: requests({ 'cong.trangThai': { ...cong, dangNghe: false, diaChi: null, loi: 'cong_dang_ban' } }), persisted: the('nang-cao', { 'keyApi.ncMo': { cong: true } }) },
  // Bước 3 (DE-XUAT.md §4.1): trình hướng dẫn thêm key. Bước 1 là ảnh «key-rong». Dữ liệu chưa có key: ảnh chỉ có 912 px
  // đầu, có danh sách key thì trình hướng dẫn nằm ngoài ảnh (ảnh thật 20/12/2026).
  'them-2': { requests: chuaCoKey, persisted: the('key', { 'keyApi.themBuoc': 2, 'keyApi.themNha': 'groq' }) },
  'them-2-mistral': { requests: chuaCoKey, persisted: the('key', { 'keyApi.themBuoc': 2, 'keyApi.themNha': 'mistral' }) },
  'them-3': { requests: chuaCoKey, persisted: the('key', { 'keyApi.themBuoc': 3, 'keyApi.themNha': 'groq' }) },
  'them-3-cf': { requests: chuaCoKey, persisted: the('key', { 'keyApi.themBuoc': 3, 'keyApi.themNha': 'cloudflare' }) },
  'km': { requests: requests(), persisted: the('km') },
  'km-tin': { requests: requests(), persisted: the('km', { 'keyApi.tinMo': true }) },
  'km-tat': { requests: requests({ 'km.ds': { bat: false, tin: [], loc: trangThaiLocRong() } }), persisted: the('km', { 'keyApi.tinMo': true }) }
})
