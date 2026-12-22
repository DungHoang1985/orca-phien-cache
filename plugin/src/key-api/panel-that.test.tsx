// Bảng «Key API» nối với WORKER THẬT (không giả lời đáp): tái hiện đúng thao tác của anh Dũng 18/12/2026 — mở bảng,
// dán key OpenRouter, bấm nút — và giữ luồng cho người không chuyên: bảng mở ngay ở thẻ Key với trình hướng dẫn thêm key
// 3 bước (bước 3 của DE-XUAT.md §6: chọn nhà → lấy key → dán, «Kiểm và lưu»), nhãn không bắt buộc, kết quả hiện ngay
// cạnh nút, dòng key vừa lưu (che key) hiện ra, «Thử key» báo ĐẠT/LỖI kèm lý do, worker ghi log mã kết quả của lệnh.
// Mặc định mọi nhà trỏ về một máy chủ giả trả 200 (không phép thử nào gửi key giả ra mạng thật khi «Kiểm và lưu»).
import { read } from 'orca'
import { afterEach, assert, mockHost, mount, mountWorker, test, type TestPanel, type TestWorker } from 'orca/testing'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import * as panelModule from './panel'
import { boId, choiceOk, danVaLuu, denBuocDan, donDep, keyGia, mayGia, traJson, xacNhanNeuCan } from './thu-chung'
import { DS_NHA } from './nha-cung-cap'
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
  'cong.thuHoi', 'cong.nganSach', 'km.ds', 'km.bat', 'km.kiem', 'km.daXem', 'km.goChan', 'nha.them', 'nha.xacNhan', 'nha.xoa', 'key.xacNhanNoiNhan'
]

/** Log không chứa mảnh 8 ký tự nào của key (Thủy Còi 18/12: log chỉ ghi mã). */
function logKhongCoKey(w: TestWorker, k: string) {
  const log = w.logs.join('\n')
  for (let i = 0; i + 8 <= k.length; i++) assert.equal(log.includes(k.slice(i, i + 8)), false, `log chứa mảnh key ở vị trí ${i}`)
}

async function dung(tc: TuyChonKeyApi = {}): Promise<{ w: TestWorker; p: TestPanel }> {
  // Máy chủ giả mặc định cho MỌI nhà: «Kiểm và lưu» gọi `key.thu` ngay, không được ra mạng thật với key giả.
  const A0 = await mayGia((_q, r) => traJson(r, 200, { data: [] }))
  const goc = Object.fromEntries(DS_NHA.map((n) => [n, A0.url]))
  tc = { ...tc, baseThu: { ...goc, ...tc.baseThu }, dichThem: [A0.url, ...(tc.dichThem ?? [])] }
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

test('bước 3: mở bảng → thấy ngay trình hướng dẫn thêm key ở bước 1, «Nên chọn» đứng đầu; chọn nhà → bước 2 → bước 3 có ô dán key', async () => {
  const { p } = await dung()
  assert.ok(chuCua(p).includes('bước 1/3: chọn nơi lấy key'), 'mở bảng không thấy bước 1 của trình hướng dẫn')
  const nut = p.findAll({ type: 'Button' }).map((b: any) => b.text).filter((t: string) => t.startsWith('Chọn '))
  assert.deepEqual(nut.slice(0, 3), ['Chọn Google AI Studio (Gemini)', 'Chọn Groq', 'Chọn OpenRouter'], '«Nên chọn» không đứng đầu')
  await p.press({ type: 'Button', text: 'Chọn Groq' })
  const s2 = chuCua(p)
  assert.ok(s2.includes('Bước 2/3: lấy key trên trang của Groq') && s2.includes('1. Đăng nhập'), 'bước 2 không có các bước trên trang của nhà')
  assert.ok(p.find({ type: 'Button', text: 'Mở trang lấy key' }), 'bước 2 không có nút mở trang lấy key')
  await p.press({ type: 'Button', text: 'Đã chép key, sang bước dán' })
  assert.ok(chuCua(p).includes('Bước 3/3: dán key Groq'))
  assert.ok(p.find({ label: 'Key' }) && p.find({ type: 'Button', text: 'Kiểm và lưu' }), 'bước 3 không có ô dán key và nút «Kiểm và lưu»')
})

test('anh Dũng 18/12: chọn OpenRouter, dán key, KHÔNG nhập nhãn, bấm «Kiểm và lưu» → lưu và kiểm được, dòng key (che) hiện ngay, worker ghi log', async () => {
  const { w, p } = await dung()
  const k = 'sk-or-v1-' + keyGia()
  await danVaLuu(p, k, 'OpenRouter')
  const s = chuCua(p)
  assert.equal(s.includes(k), false)
  assert.ok(s.includes('…' + k.slice(-4)), 'không thấy dòng key vừa lưu (che)')
  assert.ok(s.includes('Dùng được. Đã lưu vào kho bí mật mã hóa của Orca'), 'không báo dùng được cạnh nút')
  assert.ok(w.logs.some((l) => l.includes('key.them ok')), 'worker không ghi log kết quả key.them')
  assert.ok(w.logs.some((l) => l.includes('key.thu ok')), '«Kiểm và lưu» không gọi key.thu')
  logKhongCoKey(w, k)
})

test('lưu lỗi → câu tiếng Việt hiện NGAY cạnh nút (không chỉ ở đầu bảng), log có mã', async () => {
  const { w, p } = await dung()
  await danVaLuu(p, 'Abc123Xyz9Q', 'OpenRouter')
  const s = chuCua(p)
  assert.ok(s.includes('Chưa lưu'), 'không báo lỗi cạnh nút')
  assert.ok(s.includes('Key không đúng định dạng'))
  assert.ok(w.logs.some((l) => l.includes('key.them key_sai_dinh_dang')))
  logKhongCoKey(w, 'Abc123Xyz9Q')
})

test('«Thử key» báo ĐẠT / LỖI kèm lý do', async () => {
  let tra = 200
  const A = await mayGia((_q, r) => traJson(r, tra, tra === 200 ? { data: [] } : { error: 'x' }))
  const { p } = await dung({ baseThu: { openrouter: A.url }, dichThem: [A.url] })
  await danVaLuu(p, keyGia(), 'OpenRouter')
  await p.press({ type: 'Button', text: 'Thử key' })
  await p.settled()
  assert.ok(chuCua(p).includes('ĐẠT'), 'không báo ĐẠT')
  tra = 401
  await p.press({ type: 'Button', text: 'Thử key' })
  await p.settled()
  const s = chuCua(p)
  assert.ok(s.includes('LỖI') && s.includes('Key bị từ chối.'), 'không báo LỖI kèm lý do')
  void choiceOk
})

test('dán key kèm khoảng trắng / xuống dòng ở hai đầu (hay gặp khi chép từ web) → vẫn lưu được', async () => {
  const { p } = await dung()
  const k = 'sk-or-v1-' + keyGia()
  await danVaLuu(p, `  ${k}\n`, 'OpenRouter')
  assert.ok(chuCua(p).includes('Dùng được'))
  assert.ok(chuCua(p).includes('…' + k.slice(-4)))
})

test('bước 3: chọn Groq mà dán key OpenRouter → HỎI «Key này của OpenRouter. Lưu vào OpenRouter?», chưa gửi gì, nút «Kiểm và lưu» tắt', async () => {
  const { w, p } = await dung()
  await denBuocDan(p, 'Groq')
  const k = 'sk-or-v1-' + keyGia()
  await p.type({ label: 'Key' }, k)
  assert.ok(chuCua(p).includes('Key này của OpenRouter. Lưu vào OpenRouter?'), 'không hỏi lại khi key trông như của nhà khác')
  assert.equal(p.find({ type: 'Button', text: 'Kiểm và lưu' })?.disabled, true, 'đang hỏi lại mà vẫn bấm «Kiểm và lưu» được')
  assert.equal(w.logs.some((l) => l.includes('key.them')), false, 'đã gửi key cho worker trước khi anh trả lời')
  // Trả lời «Lưu vào OpenRouter»: lưu dưới đúng nhà, rồi kiểm.
  await p.press({ type: 'Button', text: 'Lưu vào OpenRouter' })
  await p.settled()
  const s = chuCua(p)
  assert.ok(s.includes('Dùng được'), 'bấm «Lưu vào OpenRouter» mà không lưu')
  assert.ok(s.includes('Bước 3/3: dán key OpenRouter'), 'bấm «Lưu vào OpenRouter» mà bảng vẫn ở nhà cũ')
  assert.equal(s.includes(k), false)
  const ds = (await (w.request as any)('key.ds', undefined, { panel: 'key-api' })) as any
  assert.deepEqual(ds.keys.map((x: any) => x.nha), ['openrouter'])
})

test('bước 3: hỏi lại rồi bấm «Xóa ô key» → ô key trống, không lưu gì', async () => {
  const { w, p } = await dung()
  await denBuocDan(p, 'Groq')
  await p.type({ label: 'Key' }, 'sk-or-v1-' + keyGia())
  await p.press({ type: 'Button', text: 'Xóa ô key' })
  assert.equal(p.valueOf({ label: 'Key' }), '')
  assert.equal(w.logs.some((l) => l.includes('key.them')), false)
  assert.ok(chuCua(p).includes('Chưa có key'))
})

test('worker vẫn chặn key của nhà khác (lớp chặn thứ hai, không dựa vào câu hỏi của bảng): key.them trả key_khac_nha', async () => {
  const { w } = await dung()
  const kq = await (w.request as any)('key.them', { nha: 'groq', noiNhan: 'https://api.groq.com', xacNhanKey: 'https://api.groq.com', nhan: '', khoa: 'sk-or-v1-' + keyGia() }, { panel: 'key-api' })
  assert.deepEqual(kq, { ok: false, ma: 'key_khac_nha' })
})

test('bước 3: nhà từ chối key (401) → GIỮ key (chỉ anh bấm «Xóa key»), khung key «Bị từ chối» có nút «Xóa key», ô key trống; xem chi tiết có mã gốc; bấm «Xóa key» thì mới xóa', async () => {
  const A = await mayGia((_q, r) => traJson(r, 401, { error: 'x' }))
  const { w, p } = await dung({ baseThu: { groq: A.url }, dichThem: [A.url] })
  const k = 'gsk_' + keyGia()
  await danVaLuu(p, k, 'Groq')
  const s = chuCua(p)
  assert.ok(s.includes('Đã lưu, nhưng Groq từ chối key này. Key bị từ chối.'), 'không nói key bị từ chối')
  assert.ok(s.includes('đợi 1–2 phút rồi bấm «Thử key»') && s.includes('«Xóa key»'), 'không nói cách xử lý' )
  assert.equal(p.valueOf({ label: 'Key' }), '')
  const ds = (await (w.request as any)('key.ds', undefined, { panel: 'key-api' })) as any
  assert.equal(ds.keys.length, 1, 'key bị từ chối bị TỰ xóa (chỉ anh được xóa)')
  assert.equal(ds.keys[0].bat, true, 'key bị từ chối bị TỰ tắt')
  assert.ok(p.find({ type: 'Badge', text: 'Bị từ chối' }), 'khung key không có nhãn «Bị từ chối»')
  await p.toggle({ type: 'Collapsible', label: 'Xem chi tiết' })
  assert.ok(chuCua(p).includes('không phải key): key_hong'))
  // Đối chứng: anh bấm «Xóa key» → «Xác nhận xóa» thì key mới bị xóa.
  await p.press({ type: 'Button', text: 'Xóa key' })
  await p.press({ type: 'Button', text: 'Xác nhận xóa' })
  await p.settled()
  assert.equal(((await (w.request as any)('key.ds', undefined, { panel: 'key-api' })) as any).keys.length, 0)
  logKhongCoKey(w, k)
})

test('bước 3: nhà không cho kiểm trước (NVIDIA) → «Đã lưu. Nhà này không cho kiểm trước…», không báo «Dùng được»', async () => {
  const { p } = await dung()
  await danVaLuu(p, 'nvapi-' + keyGia(), 'NVIDIA NIM')
  const s = chuCua(p)
  assert.ok(s.includes('Đã lưu. Nhà này không cho thử key trước'), 'không nói nhà không cho kiểm trước')
  assert.equal(s.includes('Dùng với OpenCode: mở thẻ «OpenCode».'), false, 'chưa kiểm được mà đã đẩy sang OpenCode')
  assert.equal(s.includes('Dùng được. Đã lưu'), false, 'chưa kiểm mà báo dùng được')
})

test('bước 3: kiểm lỗi mạng (không phải key sai) → key vẫn lưu, câu nói chưa kiểm được và bấm «Thử key» sau', async () => {
  const A = await mayGia((_q, r) => traJson(r, 503, { error: 'x' }))
  const { w, p } = await dung({ baseThu: { groq: A.url }, dichThem: [A.url] })
  await danVaLuu(p, 'gsk_' + keyGia(), 'Groq')
  const s = chuCua(p)
  assert.ok(s.includes('Đã lưu, nhưng chưa kiểm được') && s.includes('Thử key'))
  const ds = (await (w.request as any)('key.ds', undefined, { panel: 'key-api' })) as any
  assert.equal(ds.keys.length, 1)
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
  assert.equal(ds.chuoi['mac-dinh'].dich[0], 'openrouter/z-ai/glm-5.3:free')
  assert.ok(ds.models.some((m: any) => m.dich === 'openrouter/z-ai/glm-5.3:free' && m.bat))
  assert.ok(ds.models.some((m: any) => m.dich === 'openrouter/nvidia/nemotron-3-ultra-550b-a55b:free' && !m.bat))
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

test('NẶNG 1: key BỊA ở OpenRouter (/models trả 200 cho mọi ai) → «Kiểm và lưu» KHÔNG báo dùng được; hỏi /key (cần xác thực)', async () => {
  const A = await mayOpenRouter('sk-or-v1-' + keyGia())
  const { p } = await dung({ baseThu: { openrouter: A.url }, dichThem: [A.url] })
  await danVaLuu(p, 'sk-or-v1-' + keyGia(), 'OpenRouter')
  const s = chuCua(p)
  assert.equal(s.includes('Dùng được'), false, 'key bịa mà báo dùng được')
  assert.ok(s.includes('Đã lưu, nhưng OpenRouter từ chối key này'))
  assert.ok(A.nhan.some((n) => n.url.endsWith('/key')), 'không hỏi điểm kiểm /key')
  assert.equal(A.nhan.some((n) => n.url.endsWith('/models')), false, 'vẫn hỏi /models (không cần xác thực)')
})

test('NẶNG 1: key ĐÚNG ở OpenRouter → «Dùng được»; «Thử key» ở khung key báo ĐẠT', async () => {
  const k = 'sk-or-v1-' + keyGia()
  const A = await mayOpenRouter(k)
  const { p } = await dung({ baseThu: { openrouter: A.url }, dichThem: [A.url] })
  await danVaLuu(p, k, 'OpenRouter')
  assert.ok(chuCua(p).includes('Dùng được. Đã lưu'))
  await p.press({ type: 'Button', text: 'Thử key' })
  await p.settled()
  assert.ok(chuCua(p).includes('ĐẠT: key dùng được'))
})

test('NẶNG 1: NVIDIA không có điểm kiểm cần xác thực → «CHƯA KIỂM ĐƯỢC», không ĐẠT, không gửi key đi đâu', async () => {
  const A = await mayGia((_q, r) => traJson(r, 200, { data: [] }))
  const { p } = await dung({ baseThu: { nvidia: A.url }, dichThem: [A.url] })
  await danVaLuu(p, 'nvapi-' + keyGia(), 'NVIDIA NIM')
  await p.press({ type: 'Button', text: 'Thử key' })
  await p.settled()
  const s = chuCua(p)
  assert.equal(s.includes('ĐẠT:'), false, 'NVIDIA báo ĐẠT')
  assert.ok(s.includes('CHƯA KIỂM ĐƯỢC'))
  assert.equal(A.nhan.length, 0, 'đã gửi key sang máy nhà cung cấp')
})

test('NHẸ 1: Google trả 400 khi key sai → «… từ chối key này», không phải «Nhà cung cấp lỗi»', async () => {
  const A = await mayGia((_q, r) => traJson(r, 400, { error: { message: 'API key not valid' } }))
  const { p } = await dung({ baseThu: { google: A.url }, dichThem: [A.url] })
  await danVaLuu(p, 'AIza' + keyGia(), 'Google AI Studio (Gemini)')
  const s = chuCua(p)
  assert.ok(s.includes('Đã lưu, nhưng Google AI Studio (Gemini) từ chối key này'))
  assert.equal(s.includes('Nhà cung cấp lỗi'), false)
})

test('VỪA (xác nhận hẹp Codex lần 6): 403/400 mà nhà KHÔNG nói key sai (chặn vùng, thiếu quyền) → GIỮ key, vẫn bật, câu bảo kiểm quyền/vùng trước khi xóa, không câu «key sai… bấm «Xóa key»»; đối chứng 403 «invalid api key» → bị từ chối', async () => {
  for (const [st, than, ten] of [
    [403, { error: { message: 'User location is not supported for the API use.' } }, 'Groq'],
    [400, { error: { message: 'User location is not supported for the API use.', status: 'FAILED_PRECONDITION' } }, 'Google AI Studio (Gemini)'],
    [403, { error: 'forbidden' }, 'Groq']
  ] as const) {
    const A = await mayGia((_q, r) => traJson(r, st, than))
    const nha = ten === 'Groq' ? 'groq' : 'google'
    const { w, p } = await dung({ baseThu: { [nha]: A.url }, dichThem: [A.url] })
    await danVaLuu(p, (nha === 'groq' ? 'gsk_' : 'AIza') + keyGia(), ten)
    const s = chuCua(p)
    assert.ok(s.includes(`Đã lưu, nhưng ${ten} chặn yêu cầu kiểm key.`) && s.includes('kiểm quyền của key và vùng của tài khoản'), `${st}: không hướng dẫn kiểm quyền/vùng: ${s.slice(0, 300)}`)
    assert.equal(s.includes('key sai hoặc đã bị thu hồi'), false, `${st} chưa rõ mà bảng kết luận key sai, bảo xóa`)
    assert.ok(!p.find({ type: 'Badge', text: 'Bị từ chối' }), `${st} chưa rõ mà khung key ghi «Bị từ chối»`)
    const ds = (await (w.request as any)('key.ds', undefined, { panel: 'key-api' })) as any
    assert.ok(ds.keys.length === 1 && ds.keys[0].bat === true, `${st}: key bị xóa hay bị tắt`)
    panel?.unmount()
    panel = undefined
    await tatKeyApi()
    await donDep()
  }
  // Đối chứng: 403 mà nhà nói rõ key sai → cùng câu «bị từ chối» như 401 (cùng phân loại với cổng, loi.ts).
  const B = await mayGia((_q, r) => traJson(r, 403, { error: { message: 'Invalid API key provided' } }))
  const { p } = await dung({ baseThu: { groq: B.url }, dichThem: [B.url] })
  await danVaLuu(p, 'gsk_' + keyGia(), 'Groq')
  assert.ok(chuCua(p).includes('Đã lưu, nhưng Groq từ chối key này. Key bị từ chối.'), '403 «invalid api key» không nói bị từ chối')
})

test('bước 3: key mới bị 401 → không xóa key nào: cả key vừa lưu lẫn key tốt cùng nhà đã có vẫn còn', async () => {
  let tra = 200
  const A = await mayGia((_q, r) => traJson(r, tra, tra === 200 ? { data: [] } : { error: 'x' }))
  const { w, p } = await dung({ baseThu: { groq: A.url }, dichThem: [A.url] })
  const tot = 'gsk_' + keyGia()
  await danVaLuu(p, tot, 'Groq')
  tra = 401
  await p.press({ type: 'Button', text: 'Thêm key khác' })
  await danVaLuu(p, 'gsk_' + keyGia(), 'Groq')
  assert.ok(chuCua(p).includes('Đã lưu, nhưng Groq từ chối key này'))
  const ds = (await (w.request as any)('key.ds', undefined, { panel: 'key-api' })) as any
  assert.equal(ds.keys.length, 2, 'bảng / worker tự xóa key sau 401')
  assert.ok(ds.keys.some((x: any) => x.che === '…' + tot.slice(-4)), 'xóa nhầm key tốt đã có')
})

test('VỪA 3: chặn key Cerebras (csk-) dưới OpenRouter, dạng TÊN_BIẾN=…, dạng có nháy, key dịch vụ không hỗ trợ', async () => {
  const { p } = await dung()
  const ca: [string, string][] = [
    ['csk-' + keyGia(), 'hỏi lại'],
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
  // csk- dưới OpenRouter: bảng HỎI LẠI (không gửi); lớp chặn của worker có phép thử riêng ở trên.
  await denBuocDan(p, 'OpenRouter')
  for (const [k, cau] of ca) {
    await p.type({ label: 'Key' }, k)
    if (k.startsWith('csk-')) {
      assert.ok(chuCua(p).includes('Key này của Cerebras. Lưu vào Cerebras?'), 'không hỏi lại key Cerebras dưới OpenRouter')
      await p.press({ type: 'Button', text: 'Xóa ô key' })
      continue
    }
    await xacNhanNeuCan(p)
    await p.press({ type: 'Button', text: 'Kiểm và lưu' })
    await p.settled()
    const s = chuCua(p)
    assert.ok(s.includes('Chưa lưu') && s.includes(cau), `không chặn ${k.slice(0, 12)}…`)
  }
  assert.ok(chuCua(p).includes('Chưa có key'))
})

test('VỪA 3: key thật dạng base64 có «=» đệm ở cuối vẫn lưu được (không bắt nhầm là tên biến)', async () => {
  const { p } = await dung()
  // Chữ đầu là CHỮ: dạng `chữ…=` mới giống tên biến (key ngẫu nhiên bắt đầu bằng số thì phép thử không bắt được gì,
  // ca lb-17 HỞ ngẫu nhiên trên CI 20/12/2026).
  await danVaLuu(p, 'Q' + keyGia() + '==', 'Mistral')
  assert.ok(chuCua(p).includes('Dùng được'))
})

test('VỪA 1: lưu key đầu tiên tự tạo token nội bộ (không phải sang thẻ Cổng bấm «Đổi token»); Bước 3 chỉ cách chạy OpenCode qua goi_cong.py', async () => {
  const { w, p } = await dung()
  const truoc = (await (w.request as any)('cong.trangThai', undefined, { panel: 'key-api' })) as any
  assert.equal(truoc.coToken, false)
  await danVaLuu(p, 'sk-or-v1-' + keyGia(), 'OpenRouter')
  const sau = (await (w.request as any)('cong.trangThai', undefined, { panel: 'key-api' })) as any
  assert.equal(sau.coToken, true, 'lưu key mà chưa có token nội bộ')
  assert.ok(chuCua(p).includes('Dùng được'))
  assert.ok(chuCua(p).includes('Dùng với OpenCode: mở thẻ «OpenCode».'), 'lưu xong không chỉ sang thẻ OpenCode')
  await p.select({ type: 'Tabs' }, 'opencode')
  assert.ok(chuCua(p).includes('opencode -- opencode'), 'thẻ OpenCode không chỉ lệnh chạy OpenCode')
})

test('VỪA 1: tạo token lỗi → key vẫn lưu, câu cạnh nút bảo sang thẻ «Cổng» bấm «Đổi token»', async () => {
  const { p } = await dung({ ghiCred: async () => false })
  await danVaLuu(p, 'sk-or-v1-' + keyGia(), 'OpenRouter')
  const s = chuCua(p)
  assert.ok(s.includes('Dùng được') && s.includes('Chưa tạo được mã truy cập nội bộ') && s.includes('Đổi token'))
})

test('VỪA 2: lưu lỗi → câu lỗi nói ô key đã xóa, dán lại; nút tắt có dòng giải thích', async () => {
  const { p } = await dung()
  await danVaLuu(p, 'Abc123Xyz9Q', 'OpenRouter')
  const s = chuCua(p)
  assert.ok(s.includes('đã được xóa') && s.includes('dán lại key'), 'không nói ô key đã bị xóa')
  assert.equal(p.find({ type: 'Button', text: 'Kiểm và lưu' })?.disabled, true)
  assert.ok(s.includes('Nút «Kiểm và lưu» bật khi ô «Key» có chữ'), 'nút tắt mà không nói vì sao')
})

test('NHẸ 7: nút «Kiểm và lưu» tắt khi ô key trống, bật khi có chữ (tìm đúng NÚT, không khớp chữ hướng dẫn)', async () => {
  const { p } = await dung()
  await denBuocDan(p, 'OpenRouter')
  const nut = () => p.find({ type: 'Button', text: 'Kiểm và lưu' })
  assert.ok(nut(), 'không có nút «Kiểm và lưu»')
  assert.equal(nut()?.disabled, true)
  // Key có tiền tố đúng của nhà (không cần xác nhận tên máy nhận).
  await p.type({ label: 'Key' }, 'sk-or-x')
  assert.equal(nut()?.disabled, false)
})

test('VỪA 4: lỗi «Đặt giới hạn» hiện ngay ở dòng key, không ở đầu bảng', async () => {
  const { p } = await dung()
  await danVaLuu(p, 'sk-or-v1-' + keyGia(), 'OpenRouter')
  await p.toggle({ type: 'Collapsible', label: /^Xem chi tiết —/ })
  await p.type({ label: /^Giới hạn lượt\/ngày/ }, 'abc')
  await p.press({ type: 'Button', text: 'Đặt giới hạn' })
  await p.settled()
  const khung = p.find({ type: 'Card', text: /Đặt giới hạn/ })
  assert.ok(khung?.text.includes('số nguyên dương'), 'lỗi không hiện ở khung của key')
  assert.equal(p.find({ type: 'Callout', text: /số nguyên dương/ }), null, 'lỗi vẫn hiện ở đầu bảng')
})

test('VỪA 4: «Tạm tắt» báo kết quả ngay ở dòng key', async () => {
  const { p } = await dung()
  await danVaLuu(p, 'sk-or-v1-' + keyGia(), 'OpenRouter')
  await p.toggle({ type: 'Collapsible', label: /^Xem chi tiết —/ })
  await p.press({ type: 'Button', text: 'Tạm tắt' })
  await p.settled()
  assert.ok(p.find({ type: 'Card', text: /Đặt giới hạn/ })?.text.includes('Đã tạm tắt'))
})

test('NHẸ 4: xóa key → câu «Đã lưu key (dòng mới…)» không còn nói sai', async () => {
  const { p } = await dung()
  await danVaLuu(p, 'sk-or-v1-' + keyGia(), 'OpenRouter')
  await p.toggle({ type: 'Collapsible', label: /^Xem chi tiết —/ })
  await p.press({ type: 'Button', text: 'Xóa key' })
  await p.press({ type: 'Button', text: 'Xác nhận xóa' })
  await p.settled()
  const s = chuCua(p)
  // Dò câu kết quả lưu theo đầu câu, không theo đuôi: đuôi câu đã đổi (PR #12) làm phép thử cũ không bắt được gì.
  assert.ok(s.includes('Đã xóa key'))
  assert.equal(s.includes('Dùng được. Đã lưu'), false, 'câu «Dùng được. Đã lưu…» cũ còn sau khi xóa')
})

test('NHẸ 7: bước 2 có nút «Mở trang lấy key» cho nhà đang chọn', async () => {
  const { p } = await dung()
  await p.press({ type: 'Button', text: 'Chọn OpenRouter' })
  assert.ok(p.find({ type: 'Button', text: 'Mở trang lấy key' }), 'không có nút «Mở trang lấy key»')
})

test('Duet 2: nhãn tự đặt không trùng sau khi xóa key giữa chừng (số lớn nhất + 1)', async () => {
  const { w } = await dung()
  const rq = (t: string, i?: unknown) => (w.request as any)(t, i, { panel: 'key-api' })
  for (let i = 0; i < 2; i++) assert.deepEqual(boId(await rq('key.them', { nha: 'groq', noiNhan: 'https://api.groq.com', xacNhanKey: 'https://api.groq.com', nhan: '', khoa: 'gsk_' + keyGia() })), { ok: true })
  const ds1 = (await rq('key.ds')).keys
  await rq('key.xoa', { id: ds1.find((k: any) => k.nhan === 'groq 1').id })
  assert.deepEqual(boId(await rq('key.them', { nha: 'groq', noiNhan: 'https://api.groq.com', xacNhanKey: 'https://api.groq.com', nhan: '', khoa: 'gsk_' + keyGia() })), { ok: true })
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
  // Lưu lúc nhà còn nhận key (200), rồi nhà đổi sang từ chối (401).
  let tra = 200
  const A = await mayGia((_q, r) => traJson(r, tra, tra === 200 ? { data: [] } : { error: 'x' }))
  let t = Date.parse('2026-12-19T08:00:00Z')
  // Bảng và worker dùng CHUNG đồng hồ giả: kết quả không lệ thuộc ngày chạy (kiểm mù PR #16).
  panelModule.dongHoBang.now = () => t
  const { p } = await dung({ baseThu: { openrouter: A.url }, dichThem: [A.url], now: () => t })
  await danVaLuu(p, keyGia(), 'OpenRouter')
  const tt = () => p.findAll({ type: 'Badge' })[0].text
  assert.equal(tt(), 'Dùng được')
  tra = 401
  await p.press({ type: 'Button', text: 'Thử key' })
  await p.settled()
  assert.equal(tt(), 'Bị từ chối')
  assert.ok(chuCua(p).includes(`không dùng key này tới ${panelModule.gioDungLai(t + 5 * 60_000, t)}.`), 'giờ dùng lại phải tính theo đồng hồ giả')
  assert.equal(panelModule.gioDungLai(t + 5 * 60_000).includes('ngày'), false, 'bảng không dùng đồng hồ giả (nhánh khác ngày)')
  tra = 200
  await p.press({ type: 'Button', text: 'Thử key' })
  await p.settled()
  assert.equal(tt(), 'Dùng được')
})

test('worker với đồng hồ giả lùi 2 giờ sau «Thử key» bị 401: key vẫn nghỉ đủ 5 phút (đồng hồ khởi động đi cùng đồng hồ giả)', async () => {
  let tra = 200
  const A = await mayGia((_q, r) => traJson(r, tra, tra === 200 ? { data: [] } : { error: 'x' }))
  let t = Date.parse('2026-12-19T08:00:00Z')
  // Bảng và worker dùng CHUNG đồng hồ giả: kết quả không lệ thuộc ngày chạy (kiểm mù PR #16).
  panelModule.dongHoBang.now = () => t
  const { p } = await dung({ baseThu: { openrouter: A.url }, dichThem: [A.url], now: () => t })
  await danVaLuu(p, keyGia(), 'OpenRouter')
  tra = 401
  await p.press({ type: 'Button', text: 'Thử key' })
  await p.settled()
  t -= 2 * 60 * 60_000
  // Thử lại khi còn nghỉ: không mở đợt mới, giờ dùng lại vẫn là 5 phút (đồng hồ hỏng thì nghỉ đã hết và đợt mới 10 phút).
  await p.press({ type: 'Button', text: 'Thử key' })
  await p.settled()
  assert.equal(p.findAll({ type: 'Badge' })[0].text, 'Bị từ chối')
  assert.ok(chuCua(p).includes(`không dùng key này tới ${panelModule.gioDungLai(t + 5 * 60_000, t)}.`), 'nghỉ phải còn đủ 5 phút')
})

test('bước 2: worker mới cài, mở «Nâng cao» → mọi chuỗi gợi ý đều TẮT «Cho sang nhà khác khi lỗi»', async () => {
  const { p } = await dung()
  await p.select({ type: 'Tabs' }, 'nang-cao')
  await p.toggle({ type: 'Collapsible', label: panelModule.MUC_NANG_CAO.chuoi })
  const sw = p.findAll({ type: 'Switch', label: 'Cho sang nhà khác khi lỗi' })
  assert.ok(sw.length >= 4, `chỉ thấy ${sw.length} công tắc chuyển nhà (4 chuỗi gợi ý)`)
  assert.deepEqual(sw.map((x: any) => x.props.checked), sw.map(() => false), 'có chuỗi gợi ý bật sẵn chuyển nhà')
})

// ——— Kiểm mù Codex PR #17 (20/12/2026) ———

/** Hai máy giả: Google và Groq, mỗi máy đếm yêu cầu nhận được. */
async function haiMay(traGoogle: () => number = () => 200) {
  const G = await mayGia((_q, r) => traJson(r, traGoogle(), { data: [] }))
  const Q = await mayGia((_q, r) => traJson(r, 200, { data: [] }))
  return { G, Q, tc: { baseThu: { google: G.url, groq: Q.url }, dichThem: [G.url, Q.url] } }
}

test('NẶNG fail-closed: chọn Groq, dán key Google dạng mới «AQ.» → hỏi lại, Groq nhận 0; «Lưu vào Google…» thì chỉ Google nhận', async () => {
  const { G, Q, tc } = await haiMay()
  const { w, p } = await dung(tc)
  await denBuocDan(p, 'Groq')
  const k = 'AQ.' + 'Z'.repeat(50)
  await p.type({ label: 'Key' }, k)
  assert.ok(chuCua(p).includes('Key này của Google AI Studio (Gemini). Lưu vào Google AI Studio (Gemini)?'), 'không hỏi lại key Google dạng AQ.')
  assert.equal(p.find({ type: 'Button', text: 'Kiểm và lưu' })?.disabled, true)
  assert.equal(Q.nhan.length, 0, 'Groq đã nhận yêu cầu')
  await p.press({ type: 'Button', text: 'Lưu vào Google AI Studio (Gemini)' })
  await p.settled()
  assert.equal(Q.nhan.length, 0, 'Groq nhận key Google')
  assert.ok(G.nhan.length >= 1, 'Google không nhận lượt kiểm')
  const ds = (await (w.request as any)('key.ds', undefined, { panel: 'key-api' })) as any
  assert.deepEqual(ds.keys.map((x: any) => x.nha), ['google'])
})

test('NẶNG fail-closed: key không rõ tiền tố dưới Groq → phải đánh dấu «Tôi chắc: gửi key tới api.groq.com» mới bấm được; trước đó Groq nhận 0', async () => {
  const { Q, tc } = await haiMay()
  const { p } = await dung(tc)
  await denBuocDan(p, 'Groq')
  await p.type({ label: 'Key' }, keyGia())
  assert.ok(chuCua(p).includes('Gửi key tới api.groq.com?'), 'không hỏi xác nhận tên máy nhận')
  assert.equal(p.find({ type: 'Button', text: 'Kiểm và lưu' })?.disabled, true, 'chưa xác nhận mà nút đã bật')
  assert.equal(Q.nhan.length, 0)
  await p.toggle({ type: 'Checkbox', label: 'Tôi chắc: gửi key tới api.groq.com' })
  await p.press({ type: 'Button', text: 'Kiểm và lưu' })
  await p.settled()
  assert.ok(chuCua(p).includes('Dùng được'))
  assert.equal(Q.nhan.length, 1)
})

test('NẶNG fail-closed: gọi thẳng worker sai nhà bị từ chối (không dựa vào bảng)', async () => {
  const { w } = await dung()
  const rq = (i: unknown) => (w.request as any)('key.them', i, { panel: 'key-api' })
  assert.deepEqual(await rq({ nha: 'groq', nhan: '', khoa: 'AQ.' + 'Z'.repeat(50) }), { ok: false, ma: 'key_khac_nha' })
  assert.deepEqual(await rq({ nha: 'groq', nhan: '', khoa: keyGia() }), { ok: false, ma: 'can_xac_nhan_noi_nhan' })
  assert.deepEqual(await rq({ nha: 'groq', nhan: '', khoa: keyGia(), noiNhan: 'https://api.google.com', xacNhanKey: 'https://api.google.com' }), { ok: false, ma: 'noi_nhan_lech' })
  // Chỉ tên máy (không phải origin) cũng là lệch.
  assert.deepEqual(await rq({ nha: 'groq', nhan: '', khoa: keyGia(), noiNhan: 'api.groq.com' }), { ok: false, ma: 'noi_nhan_lech' })
  // Key không rõ tiền tố: đúng nơi nhận mà THIẾU xác nhận riêng của key (ô «Tôi chắc…») → worker tự từ chối, không tin bảng.
  assert.deepEqual(await rq({ nha: 'groq', nhan: '', khoa: keyGia(), noiNhan: 'https://api.groq.com' }), { ok: false, ma: 'can_xac_nhan_noi_nhan' })
  assert.deepEqual(await rq({ nha: 'groq', nhan: '', khoa: keyGia(), noiNhan: 'https://api.groq.com', xacNhanKey: 'https://api.google.com' }), { ok: false, ma: 'can_xac_nhan_noi_nhan' })
  assert.deepEqual(boId(await rq({ nha: 'groq', nhan: '', khoa: keyGia(), noiNhan: 'https://api.groq.com', xacNhanKey: 'https://api.groq.com' })), { ok: true })
  // Không nhánh miễn (BB-4): tiền tố khớp dương mà thiếu nơi nhận vẫn bị từ chối.
  assert.deepEqual(await rq({ nha: 'groq', nhan: '', khoa: 'gsk_' + keyGia() }), { ok: false, ma: 'can_xac_nhan_noi_nhan' })
  assert.deepEqual(boId(await rq({ nha: 'groq', nhan: '', khoa: 'gsk_' + keyGia(), noiNhan: 'https://api.groq.com', xacNhanKey: 'https://api.groq.com' })), { ok: true })
})

test('VỪA: dán key ở bước 3, quay lại bước 2 rồi tiến tới → ô key trống, nút tắt, key không còn trong cây bảng', async () => {
  const { p } = await dung()
  await denBuocDan(p, 'Groq')
  const k = 'gsk_' + keyGia()
  await p.type({ label: 'Key' }, k)
  await p.press({ type: 'Button', text: 'Quay lại bước 2' })
  await p.press({ type: 'Button', text: 'Đã chép key, sang bước dán' })
  assert.equal(p.valueOf({ label: 'Key' }), '')
  assert.equal(p.find({ type: 'Button', text: 'Kiểm và lưu' })?.disabled, true)
  assert.equal(chuCua(p).includes(k), false)
})

test('VỪA (cắt phạm vi lần 5): key Google vừa tạo trả 401 khi «Kiểm và lưu» → GIỮ key, câu chung «đợi 1–2 phút rồi bấm «Thử key»»; bấm sau đó được 200 → ĐẠT', async () => {
  let lan = 0
  const { G, tc } = await haiMay(() => (lan++ === 0 ? 401 : 200))
  const { w, p } = await dung(tc)
  await danVaLuu(p, 'AIza' + keyGia(), 'Google AI Studio (Gemini)')
  assert.ok(chuCua(p).includes('đợi 1–2 phút rồi bấm «Thử key»'), '401 của key Google vừa tạo không mời chờ rồi thử')
  assert.equal(G.nhan.length, 1, 'bảng hay worker tự gửi lại')
  assert.equal(((await (w.request as any)('key.ds', undefined, { panel: 'key-api' })) as any).keys.length, 1, 'key Google mới bị xóa sau 401 đầu')
  await p.press({ type: 'Button', text: 'Thử key' })
  await p.settled()
  assert.ok(chuCua(p).includes('ĐẠT: key dùng được'))
  assert.equal(G.nhan.length, 2)
  // Bước 3 không còn cảnh báo đỏ bảo xóa chính key vừa đạt (xác nhận hẹp Codex lần 6, VỪA).
  const s = chuCua(p)
  assert.equal(s.includes('từ chối key này'), false, 'thử lại ĐẠT mà bước 3 vẫn hiện «… từ chối key này»')
  assert.equal(s.includes('key sai hoặc đã bị thu hồi'), false, 'thử lại ĐẠT mà bảng vẫn bảo xóa key')
  assert.ok(s.includes('Dùng được. Đã lưu vào kho bí mật'), 'bước 3 không nói key đã dùng được')
})

test('VỪA (xác nhận hẹp Codex lần 6): kết quả bước 3 gắn với ĐÚNG key vừa lưu — thử key KHÁC (đạt) không xóa cảnh báo của key đang xem; thử lại chính key bị 401 vẫn giữ cảnh báo', async () => {
  let traGoogle = 200
  const { tc } = await haiMay(() => traGoogle)
  const { w, p } = await dung(tc)
  // Key A (Groq) tốt, lưu trước; key B (Google) 401 lúc «Kiểm và lưu».
  await danVaLuu(p, 'gsk_' + keyGia(), 'Groq')
  await p.press({ type: 'Button', text: 'Thêm key khác' })
  traGoogle = 401
  await danVaLuu(p, 'AIza' + keyGia(), 'Google AI Studio (Gemini)')
  const kl = read(panelModule.ketQuaLuu)
  assert.ok(kl?.tone === 'danger' && kl.chu.includes('từ chối key này'), `phép thử suông: bước 3 không có cảnh báo 401: ${JSON.stringify(kl)}`)
  const ds = ((await (w.request as any)('key.ds', undefined, { panel: 'key-api' })) as any).keys
  const idA = ds.find((x: any) => x.nha === 'groq').id
  const idB = ds.find((x: any) => x.nha === 'google').id
  assert.equal(kl.id, idB)
  await panelModule.thuKey(idA)
  await p.settled()
  assert.deepEqual(read(panelModule.ketQuaLuu), kl, 'thử key khác làm đổi / mất cảnh báo của key đang xem')
  await panelModule.thuKey(idB)
  await p.settled()
  assert.equal(read(panelModule.ketQuaLuu)?.tone, 'danger', 'thử lại vẫn 401 mà cảnh báo mất')
  traGoogle = 200
  await panelModule.thuKey(idB)
  await p.settled()
  assert.equal(read(panelModule.ketQuaLuu)?.dungDuoc, true, 'thử lại ĐẠT mà bước 3 không đổi')
})

test('VỪA (cắt phạm vi lần 5): key Google 401 cả lần «Thử key» sau → cùng câu bị từ chối, không trạng thái «lần đầu»; key GIỮ lại để anh tự xóa', async () => {
  const { G, tc } = await haiMay(() => 401)
  const { w, p } = await dung(tc)
  await danVaLuu(p, 'AIza' + keyGia(), 'Google AI Studio (Gemini)')
  assert.ok(chuCua(p).includes('đợi 1–2 phút rồi bấm «Thử key»'))
  await p.press({ type: 'Button', text: 'Thử key' })
  await p.settled()
  assert.ok(chuCua(p).includes('LỖI') && chuCua(p).includes('đợi 1–2 phút rồi bấm «Thử key»'), 'lần 401 sau không nói cùng một câu')
  assert.equal(G.nhan.length, 2)
  assert.equal(((await (w.request as any)('key.ds', undefined, { panel: 'key-api' })) as any).keys.length, 1)
})

test('VỪA: nhà không có điểm kiểm (NVIDIA) → câu bước 3 nói chỉ gửi khi dùng; key mới «Chưa kiểm», không tính vào key dùng được', async () => {
  const { p } = await dung()
  await denBuocDan(p, 'NVIDIA NIM')
  assert.ok(chuCua(p).includes('Nhà này không có cách kiểm key trước: key chỉ được gửi tới'), 'câu bước 3 nói sẽ gửi đi kiểm')
  await danVaLuu(p, 'nvapi-' + keyGia())
  assert.equal(p.findAll({ type: 'Badge' })[0].text, 'Chưa kiểm')
  const tong = chuCua(p)
  assert.equal(tong.includes('1 key đang dùng được'), false, 'key chưa kiểm tính vào số dùng được')
  await p.select({ type: 'Tabs' }, 'opencode')
  assert.equal(chuCua(p).includes('Có 1 key dùng được'), false, 'thẻ OpenCode đếm key chưa kiểm là dùng được')
  assert.ok(chuCua(p).includes('Có key chưa kiểm được'))
})

test('bật quét khuyến mại (worker thật): bật công tắc ghi setting taiTinKhuyenMai=true, quét ngay, cập nhật giờ kiểm và danh sách; tắt ghi false, không gọi mạng; sai dạng bị từ chối', async () => {
  const moc = Date.UTC(2026, 11, 21, 9, 30, 0)
  panelModule.dongHoBang.now = () => moc
  const gio = panelModule.gioDungLai(moc, moc)
  const duong: string[] = []
  const mayKm = await mayGia((req, res) => {
    const u = req.url ?? ''
    duong.push(u)
    res.statusCode = 200
    if (u.includes('videos.xml')) {
      res.setHeader('content-type', 'application/atom+xml; charset=utf-8')
      res.end('<feed><entry><id>v1</id><title>Ưu đãi thử</title><link rel="alternate" href="https://www.youtube.com/watch?v=1"/><published>2026-12-21T08:00:00Z</published><media:description>xem vi-du.example</media:description></entry></feed>')
    } else if (u.includes('blocklist.yaml')) {
      res.setHeader('content-type', 'text/plain; charset=utf-8')
      res.end('- domain: xau.example\n')
    } else if (u.includes('watchlist.yaml')) {
      res.setHeader('content-type', 'text/plain; charset=utf-8')
      res.end('watched:\n  - domains: [theo-doi.example]\n    checked_on: 2026-12-20\n')
    } else if (u.includes('providers.json')) {
      res.setHeader('content-type', 'application/json')
      res.end(JSON.stringify({ providers: [{ slug: 'nha-a', free_tier: 'free', website: 'https://nha-a.example' }] }))
    } else {
      res.setHeader('content-type', 'application/json')
      res.end(JSON.stringify({ models: [{ id: 'nha-a/m1:free' }] }))
    }
  })
  const { w, p } = await dung({
    now: () => moc,
    gocThu: { 'https://www.youtube.com': mayKm.url, 'https://raw.githubusercontent.com': mayKm.url },
    dichThem: [mayKm.url]
  })
  // Mặc định tắt: không gọi mạng cho khuyến mại.
  assert.equal(duong.length, 0, 'mặc định tắt mà worker đã gọi mạng khuyến mại')
  assert.equal(w.host.data().settings.taiTinKhuyenMai, false)
  // Đầu vào sai dạng bị từ chối lenh_sai, không đổi setting.
  assert.deepEqual(await (w.request as any)('km.bat', { bat: 'co' }, { panel: 'key-api' }), { ok: false, ma: 'lenh_sai' })
  assert.equal(w.host.data().settings.taiTinKhuyenMai, false)
  // Bật công tắc ngay trong thẻ «Miễn phí».
  await p.select({ type: 'Tabs' }, 'km')
  await p.toggle({ type: 'Switch', label: 'Tải tin khuyến mại' })
  await p.settled()
  assert.equal(w.host.data().settings.taiTinKhuyenMai, true, 'bật công tắc không lưu setting taiTinKhuyenMai=true')
  assert.ok(duong.length >= 5, `bật công tắc không quét ngay các nguồn khuyến mại (chỉ gọi ${duong.length} lần)`)
  const s = chuCua(p)
  assert.ok(s.includes(gio) && s.includes('1 tin mới') && s.includes('đã xác minh'), `không hiện kết quả/giờ kiểm sau khi bật: ${s}`)
  assert.equal(p.find({ type: 'Callout', text: /Một số link chưa mở được/ }), null, 'đã xác minh danh sách mà vẫn báo link chưa mở được')
  // Tắt công tắc: ghi setting=false và không gọi thêm mạng.
  const truocTat = duong.length
  await p.toggle({ type: 'Switch', label: 'Tải tin khuyến mại' })
  await p.settled()
  assert.equal(w.host.data().settings.taiTinKhuyenMai, false, 'tắt công tắc không lưu setting taiTinKhuyenMai=false')
  assert.equal(duong.length, truocTat, 'tắt công tắc lại gọi mạng')
})

test('km.bat cập nhật taiBat ngay trước khi quét (không phụ thuộc sự kiện onDidChange đến kịp)', async () => {
  const moc = Date.UTC(2026, 11, 21, 9, 45, 0)
  const duong: string[] = []
  const mayKm = await mayGia((req, res) => {
    duong.push(req.url ?? '')
    res.statusCode = 200
    if ((req.url ?? '').includes('blocklist.yaml')) res.end('- domain: xau.example\n')
    else if ((req.url ?? '').includes('watchlist.yaml')) res.end('watched:\n  - domains: [theo-doi.example]\n    checked_on: 2026-12-20\n')
    else if ((req.url ?? '').includes('videos.xml')) res.end('<feed></feed>')
    else if ((req.url ?? '').includes('providers.json')) res.end(JSON.stringify({ providers: [] }))
    else res.end(JSON.stringify({ models: [] }))
  })
  const hw = mockHost({
    capabilities: ['storage:own', 'settings:own', 'secrets:own'],
    results: { 'secrets.protection': { status: 'os-keyring' } },
    settings: { taiTinKhuyenMai: false }
  })
  let cho: Promise<void> = Promise.resolve()
  const w = await mountWorker(
    {
      default: (orca: any) => {
        // Giả lập onDidChange đến chậm sau khi km.bat đã bắt đầu quét: km.bat vẫn phải cập nhật taiBat đồng bộ.
        const orcaCham = { ...orca, settings: { ...orca.settings, onDidChange: () => ({ dispose() {} }) } }
        cho = kichHoatKeyApi(orcaCham, {
          cong: 0,
          now: () => moc,
          ghiCred: async () => true,
          gocThu: { 'https://www.youtube.com': mayKm.url, 'https://raw.githubusercontent.com': mayKm.url },
          dichThem: [mayKm.url]
        })
      },
      deactivate: tatKeyApi
    } as any,
    { host: hw }
  )
  await cho
  const kq = (await (w.request as any)('km.bat', { bat: true }, { panel: 'key-api' })) as any
  assert.equal(kq.ok, true)
  assert.equal(kq.locOk, true, 'taiBat chưa cập nhật nên goiRa chặn các nguồn khuyến mại')
  assert.ok(duong.length >= 5, `phải tải được cả 5 nguồn ngay cả khi onDidChange chưa kịp chạy (chỉ tải ${duong.length})`)
})
