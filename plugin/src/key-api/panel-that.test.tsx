// Bảng «Key API» nối với WORKER THẬT (không giả lời đáp): tái hiện đúng thao tác của anh Dũng 18/12/2026 — mở bảng,
// dán key OpenRouter, bấm nút — và giữ luồng cho người không chuyên: bảng mở ngay ở thẻ Key, nút «Lưu key», nhãn
// không bắt buộc, kết quả hiện ngay cạnh nút, dòng key vừa lưu (che key) hiện ra, «Thử key» báo ĐẠT/LỖI kèm lý do,
// worker ghi log mã kết quả của lệnh.
import { afterEach, assert, mockHost, mount, mountWorker, test, type TestPanel, type TestWorker } from 'orca/testing'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import * as panelModule from './panel'
import { choiceOk, donDep, keyGia, mayGia, traJson } from './thu-chung'
import { kichHoatKeyApi, tatKeyApi, type TuyChonKeyApi } from './worker-key'
import { dichMacDinh } from './model-de-xuat'

let panel: TestPanel | undefined
/** Chữ worker «chép»: phép thử KHÔNG đụng clipboard thật của máy. */
const daChep: string[] = []
afterEach(async () => {
  panelModule.dongHoBang.now = () => Date.now()
  panel?.unmount()
  panel = undefined
  await tatKeyApi()
  await donDep()
})

const TEN_LENH = [
  'key.ds', 'key.them', 'key.xoa', 'key.gioiHan', 'key.bat', 'key.thu', 'huongDan.chep', 'chuoi.ds', 'chuoi.dat', 'model.dat', 'cong.trangThai', 'cong.doiToken',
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
  const w = await mountWorker({ default: (orca: any) => void (cho = kichHoatKeyApi(orca, { cong: 0, ghiCred: async () => true, chep: async (s: string) => (daChep.push(s), true), ...tc })), deactivate: tatKeyApi } as any, { host: hw })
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
  assert.ok(p.find({ type: 'Button', text: 'Lưu key' }), 'không thấy nút «Lưu key» khi vừa mở bảng')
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
  assert.deepEqual(ds.chuoi['mac-dinh'].dich, dichMacDinh())
  assert.equal(ds.chuoi['mac-dinh'].dich[0], 'openrouter/nvidia/nemotron-3-ultra-550b-a55b:free')
  assert.ok(ds.models.some((m: any) => m.dich === 'openrouter/nvidia/nemotron-3-ultra-550b-a55b:free' && m.bat))
})

// ——— Sửa theo kiểm mù PR #7 (18/12/2026) ———

/** Máy giả bắt chước OpenRouter thật (đo 18/12/2026): /models trả 200 cho MỌI ai (cả key bịa, cả không key);
 *  /key chỉ 200 khi đúng key, sai thì 401. */
async function mayOpenRouter(keyDung: string) {
  return mayGia((q, r) => {
    if ((q.url ?? '').endsWith('/models')) return traJson(r, 200, { data: [] })
    if ((q.url ?? '').endsWith('/key')) return q.headers.authorization === `Bearer ${keyDung}` ? traJson(r, 200, { data: {} }) : traJson(r, 401, { error: 'x' })
    traJson(r, 404, { error: 'x' })
  })
}

async function luuVaThu(p: TestPanel, k: string, nha?: string) {
  if (nha) await p.select({ label: 'Nhà cung cấp' }, nha)
  await p.type({ label: 'Key' }, k)
  await p.press({ type: 'Button', text: 'Lưu key' })
  await p.settled()
  await p.press({ type: 'Button', text: 'Thử key' })
  await p.settled()
  return chuCua(p)
}

test('NẶNG 1: key BỊA ở OpenRouter (/models trả 200 cho mọi ai) → «Thử key» KHÔNG báo ĐẠT; hỏi /key (cần xác thực)', async () => {
  const A = await mayOpenRouter('sk-or-v1-' + keyGia())
  const { p } = await dung({ cfg: { baseUrl: { openrouter: A.url } }, dichThem: [A.url] })
  const s = await luuVaThu(p, 'sk-or-v1-' + keyGia())
  assert.equal(s.includes('ĐẠT'), false, 'key bịa mà báo ĐẠT')
  assert.ok(s.includes('LỖI') && s.includes('Key bị từ chối'))
  assert.ok(A.nhan.some((n) => n.url.endsWith('/key')), 'không hỏi điểm kiểm /key')
  assert.equal(A.nhan.some((n) => n.url.endsWith('/models')), false, 'vẫn hỏi /models (không cần xác thực)')
})

test('NẶNG 1: key ĐÚNG ở OpenRouter → ĐẠT', async () => {
  const k = 'sk-or-v1-' + keyGia()
  const A = await mayOpenRouter(k)
  const { p } = await dung({ cfg: { baseUrl: { openrouter: A.url } }, dichThem: [A.url] })
  assert.ok((await luuVaThu(p, k)).includes('ĐẠT: key dùng được'))
})

test('NẶNG 1: NVIDIA không có điểm kiểm cần xác thực → «CHƯA KIỂM ĐƯỢC», không ĐẠT, không gửi key đi đâu', async () => {
  const A = await mayGia((_q, r) => traJson(r, 200, { data: [] }))
  const { p } = await dung({ cfg: { baseUrl: { nvidia: A.url } }, dichThem: [A.url] })
  const s = await luuVaThu(p, 'nvapi-' + keyGia(), 'nvidia')
  assert.equal(s.includes('ĐẠT:'), false, 'NVIDIA báo ĐẠT')
  assert.ok(s.includes('CHƯA KIỂM ĐƯỢC'))
  assert.equal(A.nhan.length, 0, 'đã gửi key sang máy nhà cung cấp')
})

test('NHẸ 1: Google trả 400 khi key sai → báo «Key bị từ chối», không phải «Nhà cung cấp lỗi»', async () => {
  const A = await mayGia((_q, r) => traJson(r, 400, { error: { message: 'API key not valid' } }))
  const { p } = await dung({ cfg: { baseUrl: { google: A.url } }, dichThem: [A.url] })
  const s = await luuVaThu(p, 'AIza' + keyGia(), 'google')
  assert.ok(s.includes('Key bị từ chối'))
})

test('VỪA 3: chặn key Cerebras (csk-) dưới OpenRouter, dạng TÊN_BIẾN=…, dạng có nháy, key dịch vụ không hỗ trợ', async () => {
  const { p } = await dung()
  const ca: [string, string][] = [
    ['csk-' + keyGia(), 'Chọn đúng nhà cung cấp'],
    ['GROQ_API_KEY=gsk_' + keyGia(), 'tên biến'],
    ['export OPENROUTER_API_KEY=sk-or-v1-' + keyGia(), 'tên biến'],
    ['"gsk_' + keyGia() + '"', 'dấu nháy'],
    ["'sk-or-v1-" + keyGia() + "'", 'dấu nháy'],
    ['sk-proj-' + keyGia(), 'không hỗ trợ'],
    ['ghp_' + keyGia(), 'không hỗ trợ'],
    // Duet vòng 1 + Sonnet xác nhận hẹp
    ['sk-' + keyGia(), 'dạng key của OpenAI, DeepSeek hay Alibaba'],
    ['$env:GROQ_API_KEY=gsk_' + keyGia(), 'tên biến'],
    ['apikey=' + keyGia(), 'tên biến'],
    ['api-key: ' + keyGia(), 'tên biến'],
    ['Bearer ' + keyGia(), 'Bearer'],
    ['Bearer' + keyGia(), 'Bearer']
  ]
  for (const [k, cau] of ca) {
    await p.type({ label: 'Key' }, k)
    await p.press({ type: 'Button', text: 'Lưu key' })
    await p.settled()
    const s = chuCua(p)
    assert.ok(s.includes('Chưa lưu') && s.includes(cau), `không chặn ${k.slice(0, 12)}…`)
  }
  assert.ok(chuCua(p).includes('Chưa có key'))
})

test('VỪA 3: key thật dạng base64 có «=» đệm ở cuối vẫn lưu được (không bắt nhầm là tên biến)', async () => {
  const { p } = await dung()
  await p.select({ label: 'Nhà cung cấp' }, 'mistral')
  await p.type({ label: 'Key' }, keyGia() + '==')
  await p.press({ type: 'Button', text: 'Lưu key' })
  await p.settled()
  assert.ok(chuCua(p).includes('Đã lưu key'))
})

test('VỪA 1: lưu key đầu tiên tự tạo token nội bộ (không phải sang thẻ Cổng bấm «Đổi token»); Bước 3 chỉ cách chạy OpenCode qua goi_cong.py', async () => {
  const { w, p } = await dung()
  const truoc = (await (w.request as any)('cong.trangThai', undefined, { panel: 'key-api' })) as any
  assert.equal(truoc.coToken, false)
  await p.type({ label: 'Key' }, 'sk-or-v1-' + keyGia())
  await p.press({ type: 'Button', text: 'Lưu key' })
  await p.settled()
  const sau = (await (w.request as any)('cong.trangThai', undefined, { panel: 'key-api' })) as any
  assert.equal(sau.coToken, true, 'lưu key mà chưa có token nội bộ')
  const s = chuCua(p)
  assert.ok(s.includes('opencode -- opencode'), 'Bước 3 không chỉ lệnh chạy OpenCode')
  assert.ok(s.includes('Đã lưu key'))
})

test('VỪA 1: tạo token lỗi → key vẫn lưu, câu cạnh nút bảo sang thẻ «Cổng» bấm «Đổi token»', async () => {
  const { p } = await dung({ ghiCred: async () => false })
  await p.type({ label: 'Key' }, 'sk-or-v1-' + keyGia())
  await p.press({ type: 'Button', text: 'Lưu key' })
  await p.settled()
  const s = chuCua(p)
  assert.ok(s.includes('Đã lưu key') && s.includes('chưa tạo được token') && s.includes('Đổi token'))
})

test('VỪA 2: lưu lỗi → câu lỗi nói ô key đã xóa, dán lại; nút tắt có dòng giải thích', async () => {
  const { p } = await dung()
  await p.select({ label: 'Nhà cung cấp' }, 'groq')
  await p.type({ label: 'Key' }, 'sk-or-v1-' + keyGia())
  await p.press({ type: 'Button', text: 'Lưu key' })
  await p.settled()
  await p.select({ label: 'Nhà cung cấp' }, 'openrouter')
  const s = chuCua(p)
  assert.ok(s.includes('đã được xóa') && s.includes('dán lại key'), 'không nói ô key đã bị xóa')
  assert.equal(p.find({ type: 'Button', text: 'Lưu key' })?.disabled, true)
  assert.ok(s.includes('Nút «Lưu key» bật khi ô «Key» có chữ'), 'nút tắt mà không nói vì sao')
})

test('NHẸ 7: nút «Lưu key» tắt khi ô key trống, bật khi có chữ (tìm đúng NÚT, không khớp chữ hướng dẫn)', async () => {
  const { p } = await dung()
  const nut = () => p.find({ type: 'Button', text: 'Lưu key' })
  assert.ok(nut(), 'không có nút «Lưu key»')
  assert.equal(nut()?.disabled, true)
  await p.type({ label: 'Key' }, 'x')
  assert.equal(nut()?.disabled, false)
})

test('VỪA 4: lỗi «Đặt giới hạn» hiện ngay ở dòng key, không ở đầu bảng', async () => {
  const { p } = await dung()
  await p.type({ label: 'Key' }, 'sk-or-v1-' + keyGia())
  await p.press({ type: 'Button', text: 'Lưu key' })
  await p.settled()
  await p.toggle({ type: 'Collapsible', label: /^Xem chi tiết/ })
  await p.type({ label: /^Giới hạn lượt\/ngày/ }, 'abc')
  await p.press({ type: 'Button', text: 'Đặt giới hạn' })
  await p.settled()
  const khung = p.find({ type: 'Card', text: /Đặt giới hạn/ })
  assert.ok(khung?.text.includes('số nguyên dương'), 'lỗi không hiện ở khung của key')
  assert.equal(p.find({ type: 'Callout', text: /số nguyên dương/ }), null, 'lỗi vẫn hiện ở đầu bảng')
})

test('VỪA 4: «Tạm tắt» báo kết quả ngay ở dòng key', async () => {
  const { p } = await dung()
  await p.type({ label: 'Key' }, 'sk-or-v1-' + keyGia())
  await p.press({ type: 'Button', text: 'Lưu key' })
  await p.settled()
  await p.toggle({ type: 'Collapsible', label: /^Xem chi tiết/ })
  await p.press({ type: 'Button', text: 'Tạm tắt' })
  await p.settled()
  assert.ok(p.find({ type: 'Card', text: /Đặt giới hạn/ })?.text.includes('Đã tạm tắt'))
})

test('NHẸ 4: xóa key → câu «Đã lưu key (dòng mới…)» không còn nói sai', async () => {
  const { p } = await dung()
  await p.type({ label: 'Key' }, 'sk-or-v1-' + keyGia())
  await p.press({ type: 'Button', text: 'Lưu key' })
  await p.settled()
  await p.toggle({ type: 'Collapsible', label: /^Xem chi tiết/ })
  await p.press({ type: 'Button', text: 'Xóa' })
  await p.press({ type: 'Button', text: 'Xác nhận xóa' })
  await p.settled()
  const s = chuCua(p)
  // Dò câu «Đã lưu key…» theo đầu câu, không theo đuôi: đuôi câu đã đổi (PR #12) làm phép thử cũ không bắt được gì.
  assert.ok(s.includes('Đã xóa key'))
  assert.equal(s.includes('Đã lưu key'), false, 'câu «Đã lưu key…» cũ còn sau khi xóa')
})

test('NHẸ 7: có nút «Trang lấy key» cho nhà đang chọn', async () => {
  const { p } = await dung()
  assert.ok(p.find({ type: 'Button', text: 'Trang lấy key' }), 'không có nút «Trang lấy key»')
})

test('Duet 2: nhãn tự đặt không trùng sau khi xóa key giữa chừng (số lớn nhất + 1)', async () => {
  const { w } = await dung()
  const rq = (t: string, i?: unknown) => (w.request as any)(t, i, { panel: 'key-api' })
  for (let i = 0; i < 2; i++) assert.deepEqual(await rq('key.them', { nha: 'groq', nhan: '', khoa: 'gsk_' + keyGia() }), { ok: true })
  const ds1 = (await rq('key.ds')).keys
  await rq('key.xoa', { id: ds1.find((k: any) => k.nhan === 'groq 1').id })
  assert.deepEqual(await rq('key.them', { nha: 'groq', nhan: '', khoa: 'gsk_' + keyGia() }), { ok: true })
  const nhan = (await rq('key.ds')).keys.map((k: any) => k.nhan).sort()
  assert.deepEqual(nhan, ['groq 2', 'groq 3'])
})

const khoiMa = (p: TestPanel) => p.findAll({ type: 'CodeView' }).map((e: any) => e.props.code as string)

test('nút «Chép» với worker thật: chép đúng chữ đang hiện; đường dẫn goi_cong.py lấy theo chỗ plugin đang chạy và có thật', async () => {
  const { p } = await dung()
  await p.select({ type: 'Tabs' }, 'opencode')
  const [json, lenh] = khoiMa(p)
  const duong = /^python "(.+)" --cong \d+ opencode -- opencode$/.exec(lenh)?.[1]
  assert.ok(duong && /[\\/]cong-cu[\\/]key-api[\\/]goi_cong\.py$/.test(duong), `đường dẫn lạ: ${lenh}`)
  assert.ok(existsSync(duong!), 'goi_cong.py ở đường dẫn đã báo không tồn tại')
  // Đúng cây mã đang chạy phép thử này, không phải một bản khác trên máy.
  assert.equal(duong, fileURLToPath(new URL('../../../cong-cu/key-api/goi_cong.py', import.meta.url)))
  daChep.length = 0
  await p.press({ type: 'Button', text: 'Chép lệnh' })
  await p.press({ type: 'Button', text: 'Chép nội dung tệp' })
  await p.settled()
  assert.deepEqual(daChep, [lenh, json])
})

test('không có goi_cong.py cạnh plugin: hiện chỗ cần thay và nói rõ, không bịa đường dẫn', async () => {
  const { p } = await dung({ goiCong: 'Z:\\khong-co\\goi_cong.py' })
  await p.select({ type: 'Tabs' }, 'opencode')
  assert.ok(khoiMa(p)[1].includes('<thư mục phien-cache>'))
  assert.ok(chuCua(p).includes('Không thấy goi_cong.py cạnh plugin'))
})

test('huongDan.chep chỉ nhận đúng hai mục: không chép chữ tùy ý', async () => {
  const { w } = await dung()
  daChep.length = 0
  assert.deepEqual(await (w.request as any)('huongDan.chep', { muc: 'rm -rf' }, { panel: 'key-api' }), { ok: false, ma: 'yeu_cau_sai' })
  assert.deepEqual(daChep, [])
})

test('«Thử key» bị 401 → bảng hiện nghỉ và giờ dùng lại; kiểm lại ĐẠT thì hết nghỉ', async () => {
  let tra = 401
  const A = await mayGia((_q, r) => traJson(r, tra, tra === 200 ? { data: [] } : { error: 'x' }))
  let t = Date.parse('2026-12-19T08:00:00Z')
  // Bảng và worker dùng CHUNG đồng hồ giả: kết quả không lệ thuộc ngày chạy (kiểm mù PR #16).
  panelModule.dongHoBang.now = () => t
  const { p } = await dung({ cfg: { baseUrl: { openrouter: A.url } }, dichThem: [A.url], now: () => t })
  await p.type({ label: 'Key' }, keyGia())
  await p.press({ type: 'Button', text: 'Lưu key' })
  await p.settled()
  const tt = () => p.findAll({ type: 'Badge' })[0].text
  assert.equal(tt(), 'Dùng được')
  await p.press({ type: 'Button', text: 'Thử key' })
  await p.settled()
  assert.equal(tt(), 'Key không dùng được')
  assert.ok(chuCua(p).includes(`thử lại lúc ${panelModule.gioDungLai(t + 5 * 60_000, t)}.`), 'giờ dùng lại phải tính theo đồng hồ giả')
  assert.equal(panelModule.gioDungLai(t + 5 * 60_000).includes('ngày'), false, 'bảng không dùng đồng hồ giả (nhánh khác ngày)')
  tra = 200
  await p.press({ type: 'Button', text: 'Thử key' })
  await p.settled()
  assert.equal(tt(), 'Dùng được')
})

test('worker với đồng hồ giả lùi 2 giờ sau «Thử key» bị 401: key vẫn nghỉ đủ 5 phút (đồng hồ khởi động đi cùng đồng hồ giả)', async () => {
  const A = await mayGia((_q, r) => traJson(r, 401, { error: 'x' }))
  let t = Date.parse('2026-12-19T08:00:00Z')
  // Bảng và worker dùng CHUNG đồng hồ giả: kết quả không lệ thuộc ngày chạy (kiểm mù PR #16).
  panelModule.dongHoBang.now = () => t
  const { p } = await dung({ cfg: { baseUrl: { openrouter: A.url } }, dichThem: [A.url], now: () => t })
  await p.type({ label: 'Key' }, keyGia())
  await p.press({ type: 'Button', text: 'Lưu key' })
  await p.settled()
  await p.press({ type: 'Button', text: 'Thử key' })
  await p.settled()
  t -= 2 * 60 * 60_000
  // Thử lại khi còn nghỉ: không mở đợt mới, giờ dùng lại vẫn là 5 phút (đồng hồ hỏng thì nghỉ đã hết và đợt mới 10 phút).
  await p.press({ type: 'Button', text: 'Thử key' })
  await p.settled()
  assert.equal(p.findAll({ type: 'Badge' })[0].text, 'Key không dùng được')
  assert.ok(chuCua(p).includes(`thử lại lúc ${panelModule.gioDungLai(t + 5 * 60_000, t)}.`), 'nghỉ phải còn đủ 5 phút')
})

test('bước 2: worker mới cài, mở «Nâng cao» → mọi chuỗi gợi ý đều TẮT «Cho sang nhà khác khi lỗi»', async () => {
  const { p } = await dung()
  await p.select({ type: 'Tabs' }, 'nang-cao')
  await p.toggle({ type: 'Collapsible', label: panelModule.MUC_NANG_CAO.chuoi })
  const sw = p.findAll({ type: 'Switch', label: 'Cho sang nhà khác khi lỗi' })
  assert.ok(sw.length >= 4, `chỉ thấy ${sw.length} công tắc chuyển nhà (4 chuỗi gợi ý)`)
  assert.deepEqual(sw.map((x: any) => x.props.checked), sw.map(() => false), 'có chuỗi gợi ý bật sẵn chuyển nhà')
})
