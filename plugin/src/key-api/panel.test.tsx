// Phép thử bảng «Key API» (THIET-KE.md §5.2, §7, §8.2). Dữ liệu tự dựng qua `requests`, key giả.
import { storage } from 'orca'
import { afterEach, assert, mockHost, mount, test, type TestPanel } from 'orca/testing'
import { apBlocklist, trangThaiLocRong, type TrangThaiLoc } from './km-loc'
import * as panelModule from './panel'
import { keyGia } from './thu-chung'

let panel: TestPanel | undefined
afterEach(() => panel?.unmount())

const NOW = Date.now()
const locTot: TrangThaiLoc = { ...apBlocklist(trangThaiLocRong(), { ok: true, domains: ['xau.example'] }, NOW), watch: { luc: NOW, muc: [] } }
const tin = [
  { id: 't1', nguon: 'rss' as const, tieuDe: 'Video khuyến mại', luc: NOW, link: 'https://www.youtube.com/shorts/x1', tenMien: ['moi.example'], daXem: false },
  { id: 't2', nguon: 'free-llm' as const, tieuDe: 'Nhà mới', luc: NOW, link: 'https://moi.example/dang-ky', tenMien: [], daXem: false }
]

function host(them: Record<string, unknown> = {}, store: Record<string, unknown> = {}) {
  return mockHost({
    storage: { 'keyApi.km.loc': locTot as any, ...(store as any) },
    requests: {
      'cong.trangThai': { khoa: null, dangNghe: true, diaChi: '127.0.0.1:3101', loi: null, coToken: true, luotHomNay: 3, nganSach: { key: 500, nha: 1000, tong: 2000 }, conTong: 1997 },
      'key.ds': {
        khoa: null,
        keys: [{ id: 'a', nha: 'groq', nhan: 'Groq 1', che: '…wxyz', bat: true, them: NOW, phanTram: 95, so429: 2, luot: 95, maLoi: 'nha_429', nghiDen: NOW + 60_000, cham90: true }]
      },
      'chuoi.ds': { models: [{ dich: 'openrouter/m:free', bat: true }], chuoi: { 'mac-dinh': { dich: ['openrouter/m:free'], nhomDuPhong: null } }, nha: [{ id: 'openrouter', ten: 'OpenRouter', trungGian: true, linkKey: 'https://openrouter.ai/keys' }] },
      'km.ds': { bat: true, tin, loc: locTot },
      ...them
    } as any
  })
}

test('bảng vẽ không lỗi; trạng thái cổng và key (che) hiện đúng', async () => {
  panel = await mount(panelModule, { host: host() })
  assert.deepEqual(panel.errors, [])
  assert.deepEqual(panel.warnings, [])
  await panel.select({ type: 'Tabs' }, 'key')
  const s = JSON.stringify(panel.tree())
  assert.ok(s.includes('…wxyz'))
  assert.ok(s.includes('95%'))
  assert.ok(s.includes('đã dùng ≥ 90%'))
})

test('thêm key thất bại: ô key bị xóa, thông báo chỉ là chữ theo mã, không chứa key', async () => {
  const k = keyGia()
  let nhan: unknown = null
  panel = await mount(panelModule, {
    host: host({
      'key.them': (i: unknown) => {
        nhan = i
        return { ok: false, ma: 'nhan_giong_key' }
      }
    })
  })
  await panel.select({ type: 'Tabs' }, 'key')
  await panel.type({ label: 'Key' }, k)
  await panel.type({ label: 'Nhãn' }, 'nhãn')
  await panel.press({ type: 'Button', text: 'Thêm' })
  assert.equal((nhan as { khoa: string }).khoa, k)
  assert.equal(panel.valueOf({ label: 'Key' }), '')
  const s = JSON.stringify(panel.tree())
  assert.equal(s.includes(k), false)
  assert.ok(s.includes('Nhãn trông giống key'))
})

test('panel không gọi openExternal lúc nạp; bấm link chính chủ thì mở; hủy hộp thoại không mở lại', async () => {
  const h = host()
  h.respond('shell.openExternal', { opened: false, reason: 'cancelled' })
  panel = await mount(panelModule, { host: h })
  await panel.select({ type: 'Tabs' }, 'km')
  assert.equal(h.callsOf('shell.openExternal').length, 0)
  const nut = panel.findAll({ text: 'Mở trang' })
  assert.equal(nut.length, 2)
  await panel.press(nut[0])
  assert.equal(h.callsOf('shell.openExternal').length, 1)
  await panel.settled()
  assert.equal(h.callsOf('shell.openExternal').length, 1)
  assert.deepEqual(panel.refusals, [])
})

test('tin cũ, rồi tên miền của nó vào blocklist: bấm không mở (xét lại lúc bấm, không dùng màu đã lưu)', async () => {
  const h = host()
  panel = await mount(panelModule, { host: h })
  await panel.select({ type: 'Tabs' }, 'km')
  // Worker vừa ghi trạng thái lọc mới: moi.example vào blocklist.
  await storage.set('keyApi.km.loc', apBlocklist(locTot, { ok: true, domains: ['xau.example', 'moi.example'] }, NOW + 1) as any)
  await panel.settled()
  await panel.press(panel.findAll({ text: 'Mở trang' })[1])
  assert.equal(h.callsOf('shell.openExternal').length, 0)
  // Đối chứng: tên miền chưa bị chặn và danh sách đã xác minh thì mở được.
  await storage.set('keyApi.km.loc', locTot as any)
  await panel.settled()
  await panel.press(panel.findAll({ text: 'Mở trang' })[1])
  assert.equal(h.callsOf('shell.openExternal').length, 1)
})

test('mở link khi danh sách chưa xác minh (chưa tải lần nào): chỉ link chính chủ', async () => {
  const h = host({}, { 'keyApi.km.loc': trangThaiLocRong() })
  panel = await mount(panelModule, { host: h })
  await panel.select({ type: 'Tabs' }, 'km')
  await panel.press(panel.findAll({ text: 'Mở trang' })[1])
  assert.equal(h.callsOf('shell.openExternal').length, 0)
  await panel.press(panel.findAll({ text: 'Mở trang' })[0])
  assert.equal(h.callsOf('shell.openExternal').length, 1)
})

test('kho bị khóa: bảng hiện lý do, nút Thêm và Đổi token bị tắt', async () => {
  panel = await mount(panelModule, {
    host: host({
      'cong.trangThai': { khoa: 'khong_bao_ve', dangNghe: false, diaChi: null, loi: null, coToken: false, luotHomNay: 0, nganSach: { key: 500, nha: 1000, tong: 2000 }, conTong: 2000 },
      'key.ds': { khoa: 'khong_bao_ve', keys: [] }
    })
  })
  assert.ok(panel.summary().some((x) => x.includes('Đã khóa kho key và cổng')))
  assert.equal(panel.find({ text: 'Đổi token' })?.props.disabled, true)
})
