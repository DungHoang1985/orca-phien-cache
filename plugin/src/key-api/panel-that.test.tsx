// Bảng «Key API» nối với WORKER THẬT (không giả lời đáp): tái hiện đúng thao tác của anh Dũng 18/12/2026 — mở bảng,
// dán key OpenRouter, bấm nút — và giữ luồng cho người không chuyên: bảng mở ngay ở thẻ Key, nút «Lưu key», nhãn
// không bắt buộc, kết quả hiện ngay cạnh nút, dòng key vừa lưu (che key) hiện ra, «Thử key» báo ĐẠT/LỖI kèm lý do,
// worker ghi log mã kết quả của lệnh.
import { afterEach, assert, mockHost, mount, mountWorker, test, type TestPanel, type TestWorker } from 'orca/testing'
import * as panelModule from './panel'
import { choiceOk, donDep, keyGia, mayGia, traJson } from './thu-chung'
import { kichHoatKeyApi, tatKeyApi, type TuyChonKeyApi } from './worker-key'

let panel: TestPanel | undefined
afterEach(async () => {
  panel?.unmount()
  panel = undefined
  await tatKeyApi()
  await donDep()
})

const TEN_LENH = [
  'key.ds', 'key.them', 'key.xoa', 'key.gioiHan', 'key.bat', 'key.thu', 'chuoi.ds', 'chuoi.dat', 'model.dat', 'cong.trangThai', 'cong.doiToken',
  'cong.thuHoi', 'cong.nganSach', 'km.ds', 'km.kiem', 'km.daXem', 'km.goChan', 'nha.them', 'nha.xacNhan', 'nha.xoa'
]

/** Log không chứa mảnh 8 ký tự nào của key (Thủy Còi 18/12: log chỉ ghi mã). */
function logKhongCoKey(w: TestWorker, k: string) {
  const log = w.logs.join('\n')
  for (let i = 0; i + 8 <= k.length; i++) assert.equal(log.includes(k.slice(i, i + 8)), false, `log chứa mảnh key ở vị trí ${i}`)
}

async function dung(tc: TuyChonKeyApi = {}): Promise<{ w: TestWorker; p: TestPanel }> {
  const hw = mockHost({
    capabilities: ['storage:own', 'settings:own', 'secrets:own'],
    results: { 'secrets.protection': { status: 'os-keyring' } },
    settings: { taiTinKhuyenMai: false }
  })
  let cho: Promise<void> = Promise.resolve()
  const w = await mountWorker({ default: (orca: any) => void (cho = kichHoatKeyApi(orca, { cong: 0, ghiCred: async () => true, ...tc })), deactivate: tatKeyApi } as any, { host: hw })
  await cho
  // Bảng hỏi đúng worker thật, với contributionId của tab Key API.
  const requests = Object.fromEntries(TEN_LENH.map((t) => [t, (i: unknown) => (w.request as any)(t, i, { panel: 'key-api' })]))
  const p = await mount(panelModule, { host: mockHost({ requests: requests as any }) })
  panel = p
  await p.settled()
  return { w, p }
}

const chuCua = (p: TestPanel) => JSON.stringify(p.tree())

test('anh Dũng 18/12: mở bảng → thấy ngay ô dán key và nút «Lưu key» (không phải tìm thẻ)', async () => {
  const { p } = await dung()
  const s = chuCua(p)
  assert.ok(s.includes('Lưu key'), 'không thấy nút «Lưu key» khi vừa mở bảng')
  assert.ok(p.findAll({ label: 'Key' }).length >= 1, 'không thấy ô dán key khi vừa mở bảng')
  // Hướng dẫn 3 bước: lấy key ở đâu, dán ở đâu, dùng thế nào (cổng 127.0.0.1).
  assert.ok(s.includes('Bước 1') && s.includes('Bước 2') && s.includes('Bước 3'))
  assert.ok(s.includes('127.0.0.1'))
})

test('anh Dũng 18/12: chọn OpenRouter, dán key, KHÔNG nhập nhãn, bấm «Lưu key» → lưu được, dòng key (che) hiện ngay, worker ghi log', async () => {
  const { w, p } = await dung()
  const k = 'sk-or-v1-' + keyGia()
  await p.type({ label: 'Key' }, k)
  await p.press({ type: 'Button', text: 'Lưu key' })
  await p.settled()
  const s = chuCua(p)
  assert.equal(s.includes(k), false)
  assert.ok(s.includes('…' + k.slice(-4)), 'không thấy dòng key vừa lưu (che)')
  assert.ok(s.includes('Đã lưu key'), 'không báo đã lưu cạnh nút')
  assert.ok(w.logs.some((l) => l.includes('key.them ok')), 'worker không ghi log kết quả key.them')
  logKhongCoKey(w, k)
})

test('lưu lỗi → câu tiếng Việt hiện NGAY cạnh nút (không chỉ ở đầu bảng), log có mã', async () => {
  const { w, p } = await dung()
  await p.type({ label: 'Key' }, 'Abc123Xyz9Q')
  await p.press({ type: 'Button', text: 'Lưu key' })
  await p.settled()
  const s = chuCua(p)
  assert.ok(s.includes('Chưa lưu'), 'không báo lỗi cạnh nút')
  assert.ok(s.includes('Key không đúng định dạng'))
  assert.ok(w.logs.some((l) => l.includes('key.them key_sai_dinh_dang')))
  logKhongCoKey(w, 'Abc123Xyz9Q')
})

test('«Thử key» báo ĐẠT / LỖI kèm lý do', async () => {
  let tra = 200
  const A = await mayGia((_q, r) => traJson(r, tra, tra === 200 ? { data: [] } : { error: 'x' }))
  const { p } = await dung({ cfg: { baseUrl: { openrouter: A.url } }, dichThem: [A.url] })
  await p.type({ label: 'Key' }, keyGia())
  await p.press({ type: 'Button', text: 'Lưu key' })
  await p.settled()
  await p.press({ type: 'Button', text: 'Thử key' })
  await p.settled()
  assert.ok(chuCua(p).includes('ĐẠT'), 'không báo ĐẠT')
  tra = 401
  await p.press({ type: 'Button', text: 'Thử key' })
  await p.settled()
  const s = chuCua(p)
  assert.ok(s.includes('LỖI') && s.includes('401'), 'không báo LỖI kèm lý do')
  void choiceOk
})

test('dán key kèm khoảng trắng / xuống dòng ở hai đầu (hay gặp khi chép từ web) → vẫn lưu được', async () => {
  const { p } = await dung()
  const k = 'sk-or-v1-' + keyGia()
  await p.type({ label: 'Key' }, `  ${k}\n`)
  await p.press({ type: 'Button', text: 'Lưu key' })
  await p.settled()
  assert.ok(chuCua(p).includes('Đã lưu key'))
  assert.ok(chuCua(p).includes('…' + k.slice(-4)))
})

test('chọn nhầm nhà (Groq) mà dán key OpenRouter → không lưu, câu hướng dẫn chọn đúng nhà hiện cạnh nút', async () => {
  const { p } = await dung()
  await p.select({ label: 'Nhà cung cấp' }, 'groq')
  await p.type({ label: 'Key' }, 'sk-or-v1-' + keyGia())
  await p.press({ type: 'Button', text: 'Lưu key' })
  await p.settled()
  const s = chuCua(p)
  assert.ok(s.includes('Chưa lưu') && s.includes('Chọn đúng nhà cung cấp'))
  assert.ok(s.includes('Chưa có key'))
})

test('model mặc định cũ (llama-3.3-70b:free) đã bị OpenRouter gỡ: chuỗi mac-dinh còn nguyên bản cũ thì chuyển sang mặc định mới', async () => {
  const hw = mockHost({
    capabilities: ['storage:own', 'settings:own', 'secrets:own'],
    results: { 'secrets.protection': { status: 'os-keyring' } },
    settings: { taiTinKhuyenMai: false },
    storage: {
      'keyApi.models': { 'openrouter/meta-llama/llama-3.3-70b-instruct:free': true },
      'keyApi.chuoi': { 'mac-dinh': { dich: ['openrouter/meta-llama/llama-3.3-70b-instruct:free'], nhomDuPhong: null } }
    } as any
  })
  let cho: Promise<void> = Promise.resolve()
  const w = await mountWorker({ default: (orca: any) => void (cho = kichHoatKeyApi(orca, { cong: 0, ghiCred: async () => true })), deactivate: tatKeyApi } as any, { host: hw })
  await cho
  const ds = (await (w.request as any)('chuoi.ds', undefined, { panel: 'key-api' })) as any
  assert.deepEqual(ds.chuoi['mac-dinh'].dich, ['openrouter/nvidia/nemotron-3-ultra-550b-a55b:free'])
  assert.ok(ds.models.some((m: any) => m.dich === 'openrouter/nvidia/nemotron-3-ultra-550b-a55b:free' && m.bat))
})
