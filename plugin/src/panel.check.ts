// Kịch bản cho `orca plugin check` và `orca plugin shot --scenario`: dữ liệu tự dựng, không có
// tiêu đề phiên. Giờ tính theo lúc chạy để đồng hồ đếm ngược có nghĩa.
import { defineCheck } from 'orca/testing'
import type { ChiTiet, DongTom } from './theo-doi'

const now = Date.now()
const d = (o: Partial<DongTom>): DongTom => ({
  agent: 'claude',
  sessionId: 's1',
  workspace: 'du-an',
  trangThai: 'done',
  tinhTrang: 'theo-doi',
  soBuoc: 30,
  ...o
})
const binhThuong: DongTom[] = [
  d({ sessionId: 's-sap', workspace: 'phap-ly', trangThai: 'waiting', cache: { kind: 'low', conLaiMs: 8 * 60_000, hetLuc: now + 8 * 60_000 }, nguCanh: 283_000, mucNguCanh: 1, tyLeTrung: 0.97, model: 'claude-opus-5-5' }),
  d({ sessionId: 's-am', workspace: 'orca-phien-cache', trangThai: 'working', cache: { kind: 'warm', conLaiMs: 52 * 60_000, hetLuc: now + 52 * 60_000 }, nguCanh: 120_000, mucNguCanh: 0, tyLeTrung: 0.99 }),
  d({ sessionId: 's-nguoi', workspace: 'thuy-coi', cache: { kind: 'cold', conLaiMs: 0, hetLuc: now - 30 * 60_000 }, nguCanh: 90_000, mucNguCanh: 0, tyLeTrung: 0.95 }),
  d({ agent: 'codex', sessionId: 'c1', workspace: 'orca-phien-cache', nguCanh: 65_851, cuaSo: 258_400, mucNguCanh: 0, tyLeTrung: 0.9 }),
  d({ agent: 'antigravity', sessionId: 'a1', workspace: 'orca-migration', tinhTrang: 'khong-co-du-lieu', soBuoc: 0 })
]
const buoc = Array.from({ length: 30 }, (_, i) => {
  const moi = i === 0 ? 20_000 : i === 17 ? 40_000 : 300
  const ghi = i === 0 ? 30_000 : 1_500
  const doc = i === 0 ? 0 : 40_000 + i * 3_000
  return { at: now - (30 - i) * 60_000, moi, doc, ghi, ra: 500, ngu: moi + doc + ghi, ttl: '1h' as const }
})
const chiTiet: ChiTiet = {
  dong: binhThuong[0],
  nenLam: [
    { tone: 'warning', title: 'Cache sắp nguội', detail: 'Còn khoảng 8 phút. Nhắn tiếp trước lúc đó để đọc lại từ cache.' },
    { tone: 'warning', title: 'Ngữ cảnh đã lớn', detail: 'Từ 250K nên /compact.' }
  ],
  buoc
}

// Công tắc làm ấm trên trang tổng: một phiên bật được, một phiên khóa vì chưa quét xong lịch sử,
// một phiên khóa vì là phiên điều phối, một phiên đang bật.
const congTac = {
  's-sap': { bat: false, khoaLyDo: null, tatLyDo: null, lanToi: null, lyDoKhong: null },
  's-am': { bat: false, khoaLyDo: 'Đây là phiên điều phối (đã giao việc cho worker): không làm ấm.', tatLyDo: null, lanToi: null, lyDoKhong: null },
  's-nguoi': { bat: false, khoaLyDo: 'Đang kiểm lịch sử phiên (có phải phiên điều phối không): thử lại sau ít phút.', tatLyDo: null, lanToi: null, lyDoKhong: null },
  c1: { bat: true, khoaLyDo: null, tatLyDo: null, lanToi: now + 20 * 60_000, lyDoKhong: null }
}

export default defineCheck({
  'binh-thuong': { requests: { 'phien.ds': binhThuong, 'lamAm.ds': congTac } },
  'khong-co-agent': { requests: { 'phien.ds': [] } },
  'chua-nhan-ra': {
    requests: {
      'phien.ds': [
        d({ sessionId: null, tinhTrang: 'chua-nhan-ra', soBuoc: 0 }),
        d({ agent: 'grok', sessionId: 'g1', tinhTrang: 'khong-ho-tro', soBuoc: 0 })
      ]
    }
  },
  'khong-theo-doi-duoc': {
    requests: {
      'phien.ds': [
        d({ sessionId: 'x1', workspace: 'may-chu-ssh', tinhTrang: 'khong-theo-doi-duoc', soBuoc: 0, trangThai: 'working' }),
        d({ agent: 'codex', sessionId: 'x2', workspace: 'ubuntu-wsl', tinhTrang: 'khong-theo-doi-duoc', soBuoc: 0 })
      ]
    }
  },
  'chi-tiet': { requests: { 'phien.ds': binhThuong, 'phien.chiTiet': chiTiet }, persisted: { plugin: { chon: 's-sap' } } }
})
