// Nghỉ của key theo lỗi 401/402/403 (anh Dũng duyệt 19/12/2026, ý từ Tokedex): 5 phút, lỗi lần sau nhân đôi, trần 60
// phút; gọi được thì đếm lại từ đầu. 429 giữ cơ chế hạn mức sẵn có. Đồng hồ giả, máy chủ giả.
import { afterEach, assert, test } from 'orca/testing'
import { Cong, CAU_HINH_MAC_DINH } from './cong'
import { taoGoiRa } from './goi-ra'
import { BoChe } from './che'
import { thoiNghiLoiKey } from './loi'
import { choiceOk, donDep, dungCong, goiCong, keyCua, mayGia, traJson, type BoThu } from './thu-chung'

afterEach(donDep)

const PHUT = 60_000
const T0 = Date.parse('2026-12-19T08:00:00Z')
const M = 'groq/m'
const chat = (model = M) => ({ model, messages: [{ role: 'user', content: 'chào' }] })

type Tra = { status: number; body?: unknown; header?: Record<string, string> }
async function dung(models = [M], so = 1) {
  const tra: Tra = { status: 401, body: { error: 'invalid api key' } }
  const dh = { t: T0 }
  const A = await mayGia((_q, r, n) => {
    const model = JSON.parse(n.body).model
    if (tra.status === 200 || model === 'tot') return traJson(r, 200, choiceOk())
    traJson(r, tra.status, tra.body ?? { error: 'x' }, tra.header)
  })
  const keys = Array.from({ length: so }, (_, i) => keyCua('groq', `k${i + 1}`))
  const b = await dungCong({ baseUrl: { groq: A.url }, keys, models, now: () => dh.t })
  return { A, b, tra, dh, key: keys[0] }
}
const tt = (b: BoThu, k: ReturnType<typeof keyCua>) => b.cong.tinhTrangKey(k)

test('bậc thời gian nghỉ: 5, 10, 20, 40 phút rồi dừng ở trần 60', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 50].map((n) => thoiNghiLoiKey(n) / PHUT), [5, 10, 20, 40, 60, 60, 60])
})

test('401: nghỉ 5 phút, chưa hết thì không gọi; lỗi tiếp thì 10, 20, 40, 60, 60', async () => {
  const { A, b, dh, key } = await dung()
  let goi = 0
  for (const phut of [5, 10, 20, 40, 60, 60]) {
    await goiCong(b, { body: chat() })
    assert.equal(A.nhan.length, ++goi)
    assert.equal(tt(b, key).nghiDen, dh.t + phut * PHUT, `lần ${goi} phải nghỉ ${phut} phút`)
    assert.equal(tt(b, key).nghiVi, 'key_hong')
    dh.t += phut * PHUT - 1000
    await goiCong(b, { body: chat() })
    assert.equal(A.nhan.length, goi, 'đang nghỉ mà vẫn gọi')
    dh.t += 2000
  }
})

test('401 kèm Retry-After và chữ «rate limit»: vẫn là lỗi key (5 phút), không coi như 429', async () => {
  const { b, tra, key } = await dung()
  tra.header = { 'Retry-After': '7' }
  tra.body = { error: 'unauthorized (rate limit)' }
  await goiCong(b, { body: chat() })
  assert.equal(tt(b, key).nghiDen, T0 + 5 * PHUT)
  assert.equal(tt(b, key).maLoi, 'key_hong')
  assert.equal(tt(b, key).so429, 0)
})

test('402 và 403 «key sai»: cùng bậc 5 rồi 10 phút', async () => {
  for (const [status, ma] of [[402, 'nha_402'], [403, 'key_hong']] as const) {
    const { b, tra, dh, key } = await dung()
    tra.status = status
    tra.body = { error: status === 402 ? 'payment required' : 'invalid api key' }
    await goiCong(b, { body: chat() })
    assert.equal(tt(b, key).nghiDen, T0 + 5 * PHUT, `${status} lần 1`)
    assert.equal(tt(b, key).nghiVi, ma)
    dh.t = T0 + 5 * PHUT + 1
    await goiCong(b, { body: chat() })
    assert.equal(tt(b, key).nghiDen, dh.t + 10 * PHUT, `${status} lần 2`)
  }
})

test('403 cấm model: chỉ nghỉ cặp key+model (5 rồi 10 phút), model khác vẫn chạy, bảng thấy model đang nghỉ', async () => {
  const { A, b, tra, dh, key } = await dung([M, 'groq/tot'])
  tra.status = 403
  tra.body = { error: 'model not allowed for this project' }
  await goiCong(b, { body: chat() })
  assert.equal(tt(b, key).nghiDen, null, 'key không nghỉ cả')
  assert.deepEqual(tt(b, key).nghiModel, { so: 1, den: T0 + 5 * PHUT })
  assert.equal((await goiCong(b, { body: chat('groq/tot') })).status, 200)
  dh.t = T0 + 5 * PHUT + 1
  await goiCong(b, { body: chat() })
  assert.equal(A.nhan.length, 3)
  assert.deepEqual(tt(b, key).nghiModel, { so: 1, den: dh.t + 10 * PHUT })
})

test('gọi được thì đếm lại từ đầu và xóa «lỗi gần nhất»', async () => {
  const { b, tra, dh, key } = await dung()
  await goiCong(b, { body: chat() })
  dh.t += 5 * PHUT + 1
  await goiCong(b, { body: chat() })
  dh.t += 10 * PHUT + 1
  tra.status = 200
  assert.equal((await goiCong(b, { body: chat() })).status, 200)
  assert.equal(tt(b, key).maLoi, null)
  tra.status = 401
  await goiCong(b, { body: chat() })
  assert.equal(tt(b, key).nghiDen, dh.t + 5 * PHUT)
})

test('nhiều lượt song song cùng nhận 401 chỉ tính MỘT lần lỗi (không nhảy thẳng lên 40 phút)', async () => {
  const dh = { t: T0 }
  const cho: (() => void)[] = []
  const A = await mayGia((_q, r) => {
    cho.push(() => traJson(r, 401, { error: 'invalid api key' }))
    if (cho.length === 2) for (const f of cho) f()
  })
  const key = keyCua('groq', 'k1')
  const b = await dungCong({ baseUrl: { groq: A.url }, keys: [key], models: [M], now: () => dh.t, cfg: { dongThoiKey: 4, dongThoiTong: 8 } })
  await Promise.all([goiCong(b, { body: chat() }), goiCong(b, { body: chat() })])
  assert.equal(A.nhan.length, 2)
  assert.equal(tt(b, key).nghiDen, T0 + 5 * PHUT)
})

test('429 giữ cơ chế hạn mức cũ: theo Retry-After, lần sau không nhân đôi', async () => {
  const { A, b, tra, dh, key } = await dung()
  tra.status = 429
  tra.body = { error: 'rate limit' }
  tra.header = { 'Retry-After': '120' }
  for (let i = 1; i <= 3; i++) {
    await goiCong(b, { body: chat() })
    assert.equal(A.nhan.length, i)
    dh.t += 2 * PHUT + 1
  }
  assert.equal(tt(b, key).nghiVi, null)
})

test('bộ đếm lỗi còn sau khi lưu rồi nạp lại; bản nghỉ 24 giờ cũ bị kéo về trần 60 phút', async () => {
  const { b, dh, key } = await dung()
  await goiCong(b, { body: chat() })
  const luu = b.cong.xuat()
  const moiCong = () => {
    const nguon = { token: () => 't'.repeat(40), keys: () => [key], models: () => new Set([M]), chuoi: () => ({}), nganSach: () => ({ key: 9, nha: 9, tong: 9 }) }
    return new Cong({ ...CAU_HINH_MAC_DINH, cong: 0 }, nguon, taoGoiRa(() => []), new BoChe(), () => dh.t, () => {}, undefined, () => dh.t)
  }
  const c = moiCong()
  c.nap(JSON.parse(JSON.stringify(luu)))
  assert.deepEqual(c.xuat().lanLoi, { 'k:k1': { lan: 1, den: T0 + 5 * PHUT } })
  const cu = moiCong()
  cu.nap({ ...luu, lanLoi: undefined, nghi: { 'k:k1': { den: T0 + 24 * 60 * PHUT, ma: 'key_hong' }, 'n:groq:du-an': { den: T0 + 24 * 60 * PHUT, ma: 'nha_429' } } })
  assert.equal(cu.xuat().nghi['k:k1'].key_hong, T0 + 60 * PHUT)
  assert.equal(cu.xuat().nghi['n:groq:du-an'].nha_429, T0 + 24 * 60 * PHUT, 'hạn mức ngày 429 giữ nguyên')
})

test('xóa key thì xóa luôn bộ đếm lỗi; trạng thái lưu và log không chứa mảnh key', async () => {
  const { b, key } = await dung()
  await goiCong(b, { body: chat() })
  const s = JSON.stringify(b.cong.xuat()) + b.logs.join('\n')
  for (let i = 0; i + 8 <= key.khoa.length; i++) assert.equal(s.includes(key.khoa.slice(i, i + 8)), false)
  b.cong.boKey(key.id)
  assert.deepEqual(b.cong.xuat().lanLoi, {})
  assert.deepEqual(b.cong.xuat().nghi, {})
})

test('đúng mốc hết hạn: trước 1 ms chưa gọi, đúng mốc thì gọi lại và lỗi tiếp nghỉ bậc sau', async () => {
  const { A, b, dh, key } = await dung()
  await goiCong(b, { body: chat() })
  dh.t = T0 + 5 * PHUT - 1
  await goiCong(b, { body: chat() })
  assert.equal(A.nhan.length, 1)
  dh.t = T0 + 5 * PHUT
  await goiCong(b, { body: chat() })
  assert.equal(A.nhan.length, 2, 'đúng mốc phải được gọi')
  assert.equal(tt(b, key).nghiDen, dh.t + 10 * PHUT)
})

// ---------- mỗi lý do nghỉ một hạn riêng (kiểm mù PR #9, VỪA) ----------

/** Còn nghỉ tới đúng `den` (không gọi trước đó 1 ms), đúng mốc thì gọi lại. */
async function conNghiToi(x: Awaited<ReturnType<typeof dung>>, den: number) {
  const { A, b, dh, key } = x
  const da = A.nhan.length
  assert.equal(tt(b, key).nghiDen, den)
  dh.t = den - 1
  await goiCong(b, { body: chat() })
  assert.equal(A.nhan.length, da, 'đang nghỉ mà vẫn gọi')
  dh.t = den
  await goiCong(b, { body: chat() })
  assert.equal(A.nhan.length, da + 1)
}

test('429 theo ngày còn hạn, «Thử key» bị từ chối rồi đạt: hạn 429 vẫn giữ', async () => {
  const x = await dung()
  x.tra.status = 429
  x.tra.body = { error: 'daily quota exceeded' }
  x.tra.header = { 'Retry-After': '120' }
  await goiCong(x.b, { body: chat() })
  assert.equal(tt(x.b, x.key).nghiDen, T0 + 2 * PHUT)
  x.b.cong.ghiThuKey(x.key, 'key_hong')
  assert.equal(tt(x.b, x.key).nghiDen, T0 + 5 * PHUT)
  x.b.cong.ghiThuKey(x.key, null)
  assert.equal(tt(x.b, x.key).nghiVi, null)
  await conNghiToi(x, T0 + 2 * PHUT)
})

test('401 rồi 402 trong cùng đợt, «Thử key» đạt: hạn 402 vẫn giữ (qua cả lưu rồi nạp lại)', async () => {
  const x = await dung()
  await goiCong(x.b, { body: chat() })
  x.b.cong.ghiThuKey(x.key, 'nha_402')
  const luu = JSON.parse(JSON.stringify(x.b.cong.xuat()))
  x.b.cong.nap(luu)
  x.b.cong.ghiThuKey(x.key, null)
  assert.equal(tt(x.b, x.key).nghiVi, 'nha_402')
  assert.equal(tt(x.b, x.key).maLoi, 'nha_402')
  assert.equal(x.b.cong.xuat().lanLoi?.['k:k1']?.lan, 1)
  await conNghiToi(x, T0 + 5 * PHUT)
})

test('chỉ 402 hay chỉ 429: «Thử key» đạt không gỡ nghỉ', async () => {
  for (const [status, body] of [[402, 'payment required'], [429, 'daily quota exceeded']] as const) {
    const x = await dung()
    x.tra.status = status
    x.tra.body = { error: body }
    x.tra.header = { 'Retry-After': '120' }
    await goiCong(x.b, { body: chat() })
    const den = tt(x.b, x.key).nghiDen!
    x.b.cong.ghiThuKey(x.key, null)
    await conNghiToi(x, den)
  }
})

test('bản lưu kiểu cũ (một hạn một mã) vẫn nạp được', async () => {
  const { b, key } = await dung()
  b.cong.nap({ ngay: '2026-12-19', tong: 0, nghi: { 'k:k1': { den: T0 + PHUT, ma: 'nha_429' }, 'p:k1|m': { den: T0 + 2 * PHUT, ma: 'key_hong' } } })
  assert.equal(tt(b, key).nghiDen, T0 + PHUT)
  assert.deepEqual(tt(b, key).nghiModel, { so: 1, den: T0 + 2 * PHUT })
})

// ---------- đồng hồ hệ thống lùi trong phiên (kiểm mù PR #9, VỪA) ----------

const congTran = (now: () => number, mono?: () => number) => {
  const nguon = { token: () => 't'.repeat(40), keys: () => [], models: () => new Set([M]), chuoi: () => ({}), nganSach: () => ({ key: 9, nha: 9, tong: 9 }) }
  return new Cong({ ...CAU_HINH_MAC_DINH, cong: 0 }, nguon, taoGoiRa(() => []), new BoChe(), now, () => {}, undefined, mono)
}

test('đồng hồ lùi 2 giờ giữa đợt: vẫn hết nghỉ theo thời lượng thực, bậc sau 10 phút, nạp lại giữ phần còn lại', async () => {
  const tra: Tra = { status: 401, body: { error: 'invalid api key' } }
  const dh = { t: T0, m: 1000 }
  const A = await mayGia((_q, r) => traJson(r, tra.status, tra.body))
  const key = keyCua('groq', 'k1')
  const b = await dungCong({ baseUrl: { groq: A.url }, keys: [key], models: [M], now: () => dh.t, mono: () => dh.m })
  const troi = (ms: number) => { dh.t += ms; dh.m += ms }
  await goiCong(b, { body: chat() })
  dh.t -= 120 * PHUT
  assert.equal(tt(b, key).nghiDen, dh.t + 5 * PHUT, 'giờ hiển thị theo đồng hồ mới, còn đúng 5 phút')
  troi(5 * PHUT - 1)
  await goiCong(b, { body: chat() })
  assert.equal(A.nhan.length, 1)
  troi(1)
  await goiCong(b, { body: chat() })
  assert.equal(A.nhan.length, 2)
  assert.equal(tt(b, key).nghiDen, dh.t + 10 * PHUT)
  troi(4 * PHUT)
  dh.t -= 120 * PHUT
  const luu = JSON.parse(JSON.stringify(b.cong.xuat()))
  assert.equal(luu.lanLoi['k:k1'].den, dh.t + 6 * PHUT)
  assert.equal(luu.nghi['k:k1'].key_hong, dh.t + 6 * PHUT)
  const c = congTran(() => dh.t, () => 5)
  c.nap(luu)
  assert.equal(c.tinhTrangKey(key).nghiDen, dh.t + 6 * PHUT)
})

test('cổng chạy thật (không truyền đồng hồ đơn điệu): giờ hệ thống lùi không kéo dài nghỉ', () => {
  const dh = { t: T0 }
  const c = congTran(() => dh.t)
  const key = keyCua('groq', 'k1')
  c.ghiThuKey(key, 'key_hong')
  dh.t -= 120 * PHUT
  const con = c.tinhTrangKey(key).nghiDen! - dh.t
  assert.ok(con > 4 * PHUT && con <= 5 * PHUT, `còn ${con / PHUT} phút`)
})

test('storage hỏng có khóa `__proto__`: không ghi vào Object.prototype, hạn 429 của key khác vẫn được ghi', async () => {
  const { b, tra, key } = await dung()
  try {
    b.cong.nap({ ngay: '2026-12-19', tong: 0, nghi: JSON.parse('{"__proto__":{"nha_429":9e15}}') })
    assert.equal(({} as Record<string, unknown>).nha_429, undefined)
    tra.status = 429
    tra.body = { error: 'rate limit' }
    tra.header = { 'Retry-After': '120' }
    await goiCong(b, { body: chat() })
    assert.ok(Object.keys(b.cong.xuat().nghi).length === 1, 'hạn 429 phải được ghi')
  } finally {
    delete (Object.prototype as Record<string, unknown>).nha_429
  }
  assert.equal(tt(b, key).maLoi, 'nha_429')
})
