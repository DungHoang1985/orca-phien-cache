// Dữ liệu `chuoi.ds` của kịch bản chụp ảnh tab Key API (panel.check.ts) — tách riêng để phép thử nhập được và kiểm câu bước 3
// vẽ từ CHÍNH dữ liệu này (xác nhận hẹp Codex PR #17, NHẸ: ảnh Cloudflare từng nói «gửi đi kiểm»). Không key, không bí mật.
import type { NhaBang } from './giao-thuc'
import { coDiemKiemMau, hostMau, NHA } from './nha-cung-cap'

// Tên máy nhận key lấy từ cấu hình thật của nhà (`hostMau`; kiểm mù Codex PR #17, NHẸ: ảnh từng ghi `api.groq.ai`).

const nha = (id: string, ten: string, them: Partial<NhaBang> = {}): NhaBang =>
  // `coDiemKiem` theo cấu hình thật (`diemThu`): thiếu cờ thì ảnh Cloudflare từng nói «gửi đi kiểm» (xác nhận hẹp Codex PR #17, NHẸ).
  ({ id, ten, trungGian: false, linkKey: `https://${id}.ai/keys`, ghiChu: null, tuNhap: false, daXacNhan: true, host: hostMau(id), goc: `https://${hostMau(id)}`, baseUrl: null, urlDaXacNhan: null, canTaiKhoan: false, coDiemKiem: coDiemKiemMau(id), ...them }) as NhaBang

/** Dữ liệu `chuoi.ds` của kịch bản chụp (panel.test.tsx kiểm câu bước 3 vẽ từ chính dữ liệu này). */
export const chuoiDs = {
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

