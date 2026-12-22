// Nghỉ của key theo lỗi 401/402/403 (anh Dũng duyệt 19/12/2026, ý từ Tokedex): 5 phút, lỗi lần sau nhân đôi, trần 60
// phút; gọi được thì đếm lại từ đầu. 429 giữ cơ chế hạn mức sẵn có. Đồng hồ giả, máy chủ giả.
import { afterEach, assert, test } from 'orca/testing'
import { Cong, CAU_HINH_MAC_DINH } from './cong'
import { taoGoiRa } from './goi-ra'
import { BoChe } from './che'
import { thoiNghiLoiKey } from './loi'
import { choiceOk, donDep, dungCong, goiCong, keyCua, maLoiCua, mayGia, traJson, type BoThu } from './thu-chung'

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
/** Bản lưu chuỗi lỗi chỉ còn `lan` và `den` (bỏ mốc gốc `dai`, `kd`, `g`) để so. */
const lanDen = (x: unknown): Record<string, Record<string, { lan: number; den: number }>> =>
  Object.fromEntries(Object.entries((x ?? {}) as Record<string, Record<string, { lan: number; den: number }>>).map(([k, v]) => [k, Object.fromEntries(Object.entries(v).map(([m, c]) => [m, { lan: c.lan, den: c.den }]))]))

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

test('429 hết tiền và 403 «key sai»: cùng bậc 5 rồi 10 phút', async () => {
  for (const [status, ma] of [[429, 'nha_402'], [403, 'key_hong']] as const) {
    const { b, tra, dh, key } = await dung()
    tra.status = status
    tra.body = { error: status === 429 ? 'insufficient_quota' : 'invalid api key' }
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
    return new Cong({ ...CAU_HINH_MAC_DINH, cong: 0 }, nguon, taoGoiRa(() => []), new BoChe(), () => dh.t, () => {}, undefined, () => dh.t, () => dh.t)
  }
  const c = moiCong()
  c.nap(JSON.parse(JSON.stringify(luu)))
  assert.deepEqual(lanDen(c.xuat().lanLoi), { 'k:k1': { key_hong: { lan: 1, den: T0 + 5 * PHUT } } })
  const cu = moiCong()
  cu.nap({ ...luu, lanLoi: undefined, nghi: { 'k:k1': { den: T0 + 24 * 60 * PHUT, ma: 'key_hong' }, 'n:groq:du-an': { den: T0 + 24 * 60 * PHUT, ma: 'nha_429' } } })
  assert.deepEqual(lanDen(cu.xuat().lanLoi)['k:k1'], { key_hong: { lan: 1, den: T0 + 60 * PHUT } })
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
  assert.deepEqual(Object.keys(x.b.cong.xuat().lanLoi?.['k:k1'] ?? {}), ['nha_402'])
  await conNghiToi(x, T0 + 5 * PHUT)
})

test('chỉ 402 hay chỉ 429: «Thử key» đạt không gỡ nghỉ', async () => {
  for (const [status, body] of [[402, 'payment required'], [429, 'daily quota exceeded']] as const) {
    const x = await dung()
    x.tra.status = status
    x.tra.body = { error: body }
    x.tra.header = { 'Retry-After': '120' }
    if (status === 402) x.b.cong.ghiThuKey(x.key, 'nha_402')
    else await goiCong(x.b, { body: chat() })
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

/** `khoiDong`: đồng hồ khởi động (chạy cả lúc ngủ); mặc định = `mono` (máy không ngủ). Không truyền `mono`: đồng hồ thật. */
const congTran = (now: () => number, mono?: () => number, khoiDong?: () => number) => {
  const nguon = { token: () => 't'.repeat(40), keys: () => [], models: () => new Set([M]), chuoi: () => ({}), nganSach: () => ({ key: 9, nha: 9, tong: 9 }) }
  return new Cong({ ...CAU_HINH_MAC_DINH, cong: 0 }, nguon, taoGoiRa(() => []), new BoChe(), now, () => {}, undefined, mono, khoiDong ?? mono)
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
  assert.deepEqual(lanDen(luu.lanLoi)['k:k1'], { key_hong: { lan: 2, den: dh.t + 6 * PHUT } })
  const c = congTran(() => dh.t, () => 5, () => dh.m)
  c.nap(luu)
  assert.equal(c.tinhTrangKey(key).nghiDen, dh.t + 6 * PHUT)
})

test('cổng chạy thật (không truyền đồng hồ đơn điệu): giờ hệ thống lùi không kéo dài nghỉ', async () => {
  const dh = { t: T0 }
  const c = congTran(() => dh.t)
  const key = keyCua('groq', 'k1')
  c.ghiThuKey(key, 'key_hong')
  dh.t -= 120 * PHUT
  // Trôi một lúc THẬT giữa lúc giờ hệ thống lùi và lúc đọc: chỉ đồng hồ đơn điệu thấy được.
  await new Promise((ok) => setTimeout(ok, 30))
  const con = c.tinhTrangKey(key).nghiDen! - dh.t
  assert.ok(con > 4 * PHUT && con < 5 * PHUT, `còn ${con / PHUT} phút`)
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

// ---------- mô hình trạng thái của một key (kiểm mù PR #9, xác nhận hẹp) ----------
// Mỗi phạm vi (`k:<id>`, cặp `p:<id>|<model>`) giữ MỘT chuỗi lỗi cho MỖI lý do xác thực: { lần, hạn }. Hạn mức 429 giữ
// hạn riêng. `maLoi` là lỗi gần nhất để hiển thị. Mô hình dưới đây viết độc lập với cong.ts.
type Chuoi = { lan: number; den: number }
const moHinh = () => ({
  k401: { lan: 0, den: 0 } as Chuoi,
  k402: { lan: 0, den: 0 } as Chuoi,
  tien: { lan: 0, den: 0 } as Chuoi,
  cap: { lan: 0, den: 0 } as Chuoi,
  cap2: { lan: 0, den: 0 } as Chuoi,
  han5xx: 0,
  han429: 0,
  loi: null as string | null,
  /** Câu trả khách của bước `goiLai`: 'ok' hay { mã, còn bao lâu }. */
  tra: null as null | 'ok' | { ma: string; con: number }
})
type MoHinh = ReturnType<typeof moHinh>
const loiXacThuc = (c: Chuoi, now: number) => {
  if (c.lan && c.den > now) return
  c.lan++
  c.den = Math.max(c.den, now + Math.min(5 * 2 ** (c.lan - 1), 60) * PHUT)
}
const hanKey = (s: MoHinh) => Math.max(s.k401.den, s.k402.den, s.han429)
const SU_KIEN = ['goi200', 'goi401', 'goi402', 'goi429', 'goi403cap', 'thu401', 'thu402', 'thuDat', 'quaHan', 'qua121s', 'luu'] as const
/** Thêm: model thứ hai, 200 của lượt song song về khi key đang nghỉ, 5xx, 400. */
/** `goiLai`: khách gọi lại (nhà trả 200); key đang nghỉ thì ghi lại mã và giờ thử lại cổng trả khách («mọi ứng viên nghỉ»). */
const SU_KIEN_THEM = ['goi200b', 'goi403cap2', 'song200', 'goi5xx', 'goi400', 'goiLai'] as const
type SuKien = (typeof SU_KIEN)[number] | (typeof SU_KIEN_THEM)[number]
const M2 = 'groq/m2'
/** Mã cổng trả khách khi key nghỉ (một ứng viên): lý do có bậc → lý do đó; hạn còn mà bậc đã đếm lại → vua_duoc. */
function maKhiNghi(s: MoHinh, now: number, den: number): string {
  const loai = (ds: [string, Chuoi][]) => {
    const chay = ds.filter(([, c]) => c.den > now)
    if (!chay.length) return null
    const coBac = chay.filter(([, c]) => c.lan > 0).sort((a, b) => b[1].den - a[1].den)[0]
    return { ma: coBac ? coBac[0] : 'vua_duoc', den: Math.max(...chay.map(([, c]) => c.den)) }
  }
  const k = loai([['key_hong', s.k401], ['nha_402', s.k402]])
  const c = loai([['model_cam', s.cap], ['model_402', s.tien]])
  // Tự hết: chỉ còn hạn 5xx giữ → nha_5xx; có hạn 429 giữ → nha_429.
  return k && k.den >= den - 1000 ? k.ma : c && c.den >= den - 1000 ? c.ma : s.han429 >= den - 1000 ? 'nha_429' : 'nha_5xx'
}
function buocMoHinh(s: MoHinh, x: SuKien, dh: { t: number }) {
  const now = dh.t
  s.tra = null
  if (x === 'goiLai') {
    const den = Math.max(hanKey(s), s.cap.den, s.tien.den, s.han5xx)
    if (den > now) return void (s.tra = { ma: maKhiNghi(s, now, den), con: den - now })
    s.tra = 'ok'
  }
  const laM2 = x === 'goi200b' || x === 'goi403cap2'
  const goiDuoc = () => {
    s.k401.lan = s.k402.lan = 0
    if (!laM2) s.tien.lan = 0
    ;(laM2 ? s.cap2 : s.cap).lan = 0
    s.loi = null
  }
  if (x === 'quaHan') dh.t = Math.max(hanKey(s), s.cap.den, s.tien.den, s.cap2.den, s.han5xx, now) + 1
  else if (x === 'qua121s') dh.t += 121_000
  else if (x === 'thu401' || x === 'thu402') {
    loiXacThuc(x === 'thu401' ? s.k401 : s.k402, now)
    s.loi = x === 'thu401' ? 'key_hong' : 'nha_402'
  } else if (x === 'thuDat') {
    s.k401 = { lan: 0, den: 0 }
    if (s.loi === 'key_hong') s.loi = s.k402.lan || s.k402.den > now ? 'nha_402' : null
  } else if (x === 'song200') goiDuoc()
  else if (x !== 'luu' && Math.max(hanKey(s), laM2 ? s.cap2.den : Math.max(s.cap.den, s.tien.den, s.han5xx)) <= now) {
    // Lượt gọi qua cổng: key (hay cặp key/model) đang nghỉ thì không gửi.
    if (x === 'goi200' || x === 'goi200b' || x === 'goiLai') goiDuoc()
    else if (x === 'goi5xx') {
      s.han5xx = now + 30_000
      s.loi = 'nha_5xx'
    } else if (x === 'goi400') s.loi = 'yeu_cau_sai'
    else if (x === 'goi429') {
      s.han429 = now + 2 * PHUT
      s.loi = 'nha_429'
    } else {
      loiXacThuc(x === 'goi401' ? s.k401 : x === 'goi402' ? s.tien : x === 'goi403cap' ? s.cap : s.cap2, now)
      s.loi = x === 'goi402' ? 'model_402' : x === 'goi401' ? 'key_hong' : 'model_cam'
    }
  }
}
const quanSatMoHinh = (s: MoHinh, now: number) => {
  const a = s.k401.den > now ? s.k401.den : 0
  const b = s.k402.den > now ? s.k402.den : 0
  const cam = [s.cap.den, s.cap2.den].filter((d) => d > now)
  return {
    con: Math.max(0, hanKey(s) - now),
    // Còn bậc thì báo lý do; đã đếm lại mà hạn còn chạy (lượt khác vừa gọi được) thì `vua_duoc`.
    nghiVi: s.k402.lan && b > (s.k401.lan ? a : 0) ? 'nha_402' : s.k401.lan && a ? 'key_hong' : a || b ? 'vua_duoc' : null,
    maLoi: s.loi,
    tien: Math.max(0, s.tien.den - now),
    capSo: cam.length,
    cap: cam.length ? Math.min(...cam) - now : 0,
    tra: s.tra
  }
}

const NHA_TRA: Record<string, [number, string]> = {
  goi200: [200, ''],
  goi200b: [200, ''],
  goiLai: [200, ''],
  song200: [200, ''],
  goi403cap2: [403, 'model not allowed for this project'],
  goi5xx: [500, 'server error'],
  goi400: [400, 'bad request'],
  goi401: [401, 'invalid api key'],
  goi402: [402, 'payment required'],
  goi429: [429, 'daily quota exceeded'],
  goi403cap: [403, 'model not allowed for this project']
}
/** Chạy một chuỗi sự kiện trên cổng thật (không mở cổng mạng: `goiRa` giả), `luu` = xuat → cổng mới → nap. */
async function chayChuoi(ds: readonly SuKien[]) {
  const key = keyCua('groq', 'k1')
  const dh = { t: T0 }
  const dhMau = { t: T0 }
  const mau = moHinh()
  let tra: [number, string] = [200, '']
  let lanNap = 0
  const goiRaGia = (async () =>
    tra[0] === 200
      ? new Response(JSON.stringify(choiceOk()), { status: 200 })
      : new Response(JSON.stringify({ error: tra[1] }), { status: tra[0], headers: tra[0] === 429 ? { 'retry-after': '120' } : {} })) as ReturnType<typeof taoGoiRa>
  const moi = () => {
    const goc = lanNap++ * 7_919_000 // cổng mới: mốc đơn điệu khác hẳn, như sau khi khởi động lại
    const nguon = { token: () => 't'.repeat(40), keys: () => [key], models: () => new Set([M, M2]), chuoi: () => ({}), nganSach: () => ({ key: 1e6, nha: 1e6, tong: 1e6 }) }
    return new Cong({ ...CAU_HINH_MAC_DINH, cong: 0 }, nguon, goiRaGia, new BoChe(), () => dh.t, () => {}, undefined, () => dh.t - goc, () => dh.t - T0 + 9_000_000)
  }
  let c = moi()
  const res = { headersSent: false, destroyed: false, writeHead() {}, end() {} }
  let traKhach: null | 'ok' | { ma: string; con: number } = null
  const buoc = async (x: SuKien) => {
    traKhach = null
    if (x === 'quaHan' || x === 'qua121s') dh.t = (buocMoHinh(mau, x, dhMau), dhMau.t)
    else {
      if (x === 'luu') {
        const luu = JSON.parse(JSON.stringify(c.xuat()))
        c = moi()
        c.nap(luu)
      } else if (x === 'thuDat') c.ghiThuKey(key, null)
      else if (x === 'thu401' || x === 'thu402') c.ghiThuKey(key, x === 'thu401' ? 'key_hong' : 'nha_402')
      else {
        tra = NHA_TRA[x]
        const laM2 = x === 'goi200b' || x === 'goi403cap2'
        const uv = { key, model: laM2 ? 'm2' : 'm', dich: laM2 ? M2 : M }
        const duoi = [false, uv.dich, new AbortController(), () => null, res, undefined] as const
        // `song200`: câu trả lời của một lượt đã gửi từ trước, không qua bước bỏ key đang nghỉ.
        const chay = x === 'song200' ? (c as any).goiMot(uv, { messages: [] }, ...duoi) : (c as any).chayLuot({ messages: [] }, [uv], 'groq', ...duoi)
        const kq = await chay.catch((e: { ma?: string; datLaiLuc?: number | null }) => {
          if (!e.ma) throw e
          return e
        })
        if (x === 'goiLai') traKhach = kq === undefined ? 'ok' : { ma: kq.ma, con: (kq.datLaiLuc ?? 0) - dh.t }
      }
      buocMoHinh(mau, x, dhMau)
    }
  }
  const quanSat = () => {
    const t = c.tinhTrangKey(key)
    return { con: t.nghiDen ? t.nghiDen - dh.t : 0, nghiVi: t.nghiVi, maLoi: t.maLoi, tien: t.nghiModel402 ? t.nghiModel402.den - dh.t : 0, capSo: t.nghiModel?.so ?? 0, cap: t.nghiModel ? t.nghiModel.den - dh.t : 0, tra: traKhach }
  }
  const ra: { he: unknown; mau: unknown }[] = []
  for (const x of ds) {
    await buoc(x)
    ra.push({ he: quanSat(), mau: quanSatMoHinh(mau, dhMau.t) })
  }
  // Dò bậc còn nhớ: cho mọi hạn qua rồi bị từ chối lần nữa (401, rồi 402, rồi 403 cấm model).
  for (const x of ['quaHan', 'thu401', 'quaHan', 'thu402', 'quaHan', 'goi403cap', 'quaHan', 'goi403cap2'] as const) {
    await buoc(x)
    ra.push({ he: quanSat(), mau: quanSatMoHinh(mau, dhMau.t) })
  }
  return ra
}

function* moiChuoi(bang: readonly SuKien[], dai: number, dau: SuKien[] = []): Generator<SuKien[]> {
  for (const x of bang) {
    const ds = [...dau, x]
    yield ds
    if (ds.length < dai) yield* moiChuoi(bang, dai, ds)
  }
}

// Số chờ lấy thẳng từ yêu cầu (không qua mô hình tham chiếu): mô hình chép nhầm cùng chỗ với mã thì ở đây vẫn trượt.
test('đối chứng theo yêu cầu: bậc còn nhớ sau hết hạn, gọi được đếm lại, «Thử key» đạt chỉ đụng chuỗi key_hong', async () => {
  const bang: [SuKien[], 'con' | 'cap' | 'tien', number][] = [
    [['goi401', 'quaHan', 'goi401'], 'con', 10 * PHUT],
    [['goi401', 'quaHan', 'goi200', 'goi401'], 'con', 5 * PHUT],
    [['goi402', 'quaHan', 'goi200', 'goi402'], 'tien', 5 * PHUT],
    [['goi402', 'quaHan', 'thuDat', 'goi402'], 'tien', 10 * PHUT],
    [['goi403cap', 'quaHan', 'thuDat', 'goi403cap'], 'cap', 10 * PHUT],
    [['goi403cap', 'quaHan', 'goi200b', 'goi403cap'], 'cap', 10 * PHUT],
    [['goi429', 'thuDat'], 'con', 2 * PHUT]
  ]
  for (const [ds, truong, cho] of bang) {
    const ra = await chayChuoi(ds)
    assert.equal((ra[ds.length - 1].he as Record<string, number>)[truong], cho, ds.join(' → '))
  }
  // Mã trả khách khi key nghỉ: 401/402 rồi một lượt song song gọi được → vua_duoc (tạm, không phải «key sai»), giờ thử
  // lại là hạn của đợt nghỉ; còn bậc thì đúng lý do.
  const traKhach: [SuKien[], unknown][] = [
    [['goi401', 'goiLai'], { ma: 'key_hong', con: 5 * PHUT }],
    [['goi401', 'song200', 'goiLai'], { ma: 'vua_duoc', con: 5 * PHUT }],
    [['goi402', 'song200', 'goiLai'], { ma: 'vua_duoc', con: 5 * PHUT }],
    [['thu402', 'goi200', 'goiLai'], { ma: 'nha_402', con: 5 * PHUT }],
    [['goi401', 'quaHan', 'goiLai'], 'ok'],
    [['goi403cap', 'song200', 'goiLai'], { ma: 'vua_duoc', con: 5 * PHUT }],
    [['goi403cap', 'goiLai'], { ma: 'model_cam', con: 5 * PHUT }],
    [['goi429', 'goiLai'], { ma: 'nha_429', con: 2 * PHUT }],
    [['goi5xx', 'goiLai'], { ma: 'nha_5xx', con: 30_000 }],
    // 402 (bậc 2, 10 phút) đã đếm lại, rồi 401 mới (5 phút): mã là lý do cần người sửa (key_hong), giờ thử lại là lúc
    // ứng viên được thử lại thật (hết đợt 402) — cùng một ứng viên, có chủ ý.
    [['thu402', 'quaHan', 'thu402', 'song200', 'thu401', 'goiLai'], { ma: 'key_hong', con: 10 * PHUT }]
  ]
  for (const [ds, cho] of traKhach) {
    const ra = await chayChuoi(ds)
    assert.deepEqual((ra[ds.length - 1].he as { tra: unknown }).tra, cho, ds.join(' → '))
  }
})

test('mọi chuỗi ≤ 4 sự kiện (cả «mọi ứng viên nghỉ» và «gọi song song thành công»): cổng khớp mô hình, có hay không có bước lưu → nạp đều như nhau', async () => {
  let so = 0
  const sai: string[] = []
  const tatCa = [...SU_KIEN, ...SU_KIEN_THEM]
  for (const ds of [...moiChuoi(SU_KIEN, 4), ...moiChuoi(tatCa, 3)]) {
    so++
    const ra = await chayChuoi(ds)
    const lech = ra.findIndex((r) => JSON.stringify(r.he) !== JSON.stringify(r.mau))
    if (lech >= 0) sai.push(`${ds.join(' → ')} | bước ${lech + 1}: cổng ${JSON.stringify(ra[lech].he)} ≠ mô hình ${JSON.stringify(ra[lech].mau)}`)
  }
  assert.equal(so, 11 + 11 ** 2 + 11 ** 3 + 11 ** 4 + 17 + 17 ** 2 + 17 ** 3)
  assert.deepEqual(sai.slice(0, 5), [], `${sai.length} chuỗi lệch`)
})

test('401, qua 301 giây, lưu → nạp, «Thử key» đạt: lỗi 401 kế tiếp nghỉ 300 giây, không phải 600', async () => {
  for (const luu of [false, true]) {
    const ds: SuKien[] = ['goi401', 'quaHan', ...(luu ? (['luu'] as const) : []), 'thuDat', 'goi401']
    const ra = await chayChuoi(ds)
    assert.deepEqual(ra[ds.length - 2].he, { con: 0, nghiVi: null, maLoi: null, tien: 0, capSo: 0, cap: 0, tra: null }, `lưu=${luu}: thử đạt phải xóa lỗi`)
    assert.equal((ra[ds.length - 1].he as { con: number }).con, 300_000, `lưu=${luu}`)
  }
})

test('tới bậc 60 phút, lưu → nạp, «Thử key» đạt: về bậc 5 phút; chỉ 402 thì «Thử key» đạt giữ nguyên bậc', async () => {
  const leo = (x: SuKien): SuKien[] => [x, 'quaHan', x, 'quaHan', x, 'quaHan', x, 'quaHan', x, 'quaHan']
  const con = (ra: { he: unknown }[], i: number) => (ra[i].he as { con: number }).con
  const a = await chayChuoi([...leo('goi401'), 'luu', 'thuDat', 'goi401'])
  assert.equal(con(a, 8), 60 * PHUT)
  assert.equal(con(a, 12), 5 * PHUT)
  const b = await chayChuoi([...leo('goi402'), 'luu', 'thuDat', 'goi402'])
  assert.deepEqual(b[11].he, { con: 0, nghiVi: null, maLoi: 'model_402', tien: 0, capSo: 0, cap: 0, tra: null })
  assert.equal((b[12].he as { tien: number }).tien, 60 * PHUT)
})

test('gọi dày không làm đồng hồ nghỉ chạy nhanh', () => {
  const nguonThat = congTran(Date.now)
  const key = keyCua('groq', 'k1')
  const t0 = performance.now()
  nguonThat.ghiThuKey(key, 'key_hong')
  while (performance.now() - t0 < 600) nguonThat.tinhTrangKey(key)
  const con = nguonThat.tinhTrangKey(key).nghiDen! - Date.now()
  const troi = performance.now() - t0
  assert.ok(con > 5 * PHUT - troi - 100, `đã trôi ${Math.round(troi)} ms mà chỉ còn ${Math.round(con)} ms`)
})

test('đồng hồ đơn điệu MẶC ĐỊNH (không truyền mono): giờ hệ thống nhảy tới 2 giờ mà thời gian thật chưa trôi, key vẫn nghỉ', () => {
  // Cổng thật không truyền `mono` (worker: tc.mono ?? tc.now đều không có): mặc định phải là performance.now(), không phải
  // giờ hệ thống (ca cố ý sai p12-3, CI 20/12/2026: chưa phép thử nào đi đường mặc định).
  const dh = { t: T0 }
  const c = congTran(() => dh.t)
  const key = keyCua('groq', 'k1')
  c.ghiThuKey(key, 'key_hong')
  dh.t += 2 * 60 * PHUT
  const nghi = c.tinhTrangKey(key).nghiDen
  assert.ok(nghi !== null && nghi > dh.t, 'giờ hệ thống nhảy tới làm hết nghỉ (đồng hồ trong phiên đi theo giờ hệ thống)')
})

test('giờ hệ thống lùi 2 giờ rồi chỉnh tiến lại: nghỉ không bị rút ngắn', () => {
  const dh = { t: T0 }
  const c = congTran(() => dh.t, () => 1000)
  const key = keyCua('groq', 'k1')
  c.ghiThuKey(key, 'key_hong')
  dh.t -= 120 * PHUT
  assert.equal(c.tinhTrangKey(key).nghiDen, dh.t + 5 * PHUT)
  dh.t += 120 * PHUT
  assert.equal(c.tinhTrangKey(key).nghiDen, dh.t + 5 * PHUT)
})

test('bản lưu cũ có hạn đã hết: không giữ bậc', () => {
  const c = congTran(() => T0, () => T0)
  const key = keyCua('groq', 'k1')
  c.nap({ ngay: '2026-12-19', tong: 0, nghi: { 'k:k1': { den: T0 - 1, ma: 'key_hong' } } })
  c.ghiThuKey(key, 'key_hong')
  assert.equal(c.tinhTrangKey(key).nghiDen, T0 + 5 * PHUT)
})

test('máy ngủ giữa đợt (đơn điệu đứng yên, đồng hồ khởi động và giờ hệ thống trôi): vẫn hết nghỉ đúng giờ, lỗi tiếp nghỉ bậc sau', () => {
  const dh = { t: T0, kd: 50_000 }
  const c = congTran(() => dh.t, () => 1000, () => dh.kd)
  const key = keyCua('groq', 'k1')
  c.ghiThuKey(key, 'key_hong')
  const ngu = (ms: number) => { dh.t += ms; dh.kd += ms }
  ngu(5 * PHUT - 1)
  assert.equal(c.tinhTrangKey(key).nghiDen, T0 + 5 * PHUT)
  ngu(1)
  assert.equal(c.tinhTrangKey(key).nghiDen, null)
  c.ghiThuKey(key, 'key_hong')
  assert.equal(c.tinhTrangKey(key).nghiDen, dh.t + 10 * PHUT)
})

test('bản lưu của bản thử trước `{ lan, den }` (chưa tách lý do): giữ bậc', () => {
  const c = congTran(() => T0, () => T0)
  const key = keyCua('groq', 'k1')
  c.nap({ ngay: '2026-12-19', tong: 0, lanLoi: { 'k:k1': { lan: 3, den: T0 - 1 } } })
  c.ghiThuKey(key, 'key_hong')
  assert.equal(c.tinhTrangKey(key).nghiDen, T0 + 40 * PHUT)
})

test('mọi key nghỉ vì bị từ chối: cổng trả đúng lý do (502 key_hong, 402 nha_402), còn key hết hạn mức thì vẫn 429', async () => {
  for (const [status, loi, ma, http] of [[401, 'invalid api key', 'key_hong', 502], [429, 'insufficient_quota', 'nha_402', 402]] as const) {
    const { A, b, tra } = await dung()
    tra.status = status
    tra.body = { error: loi }
    await goiCong(b, { body: chat() })
    const r = await goiCong(b, { body: chat() })
    assert.equal(A.nhan.length, 1)
    assert.equal(r.status, http)
    assert.equal(JSON.parse(r.body).error.code, ma)
  }
  const cam = await dung()
  cam.tra.status = 403
  cam.tra.body = { error: 'model not allowed for this project' }
  for (let i = 0; i < 2; i++) {
    const r = await goiCong(cam.b, { body: chat() })
    assert.equal(r.status, 502)
    assert.equal(JSON.parse(r.body).error.code, 'model_cam', `lượt ${i + 1}`)
  }
  assert.equal(cam.A.nhan.length, 1)
  assert.equal(tt(cam.b, cam.key).maLoi, 'model_cam')
  const { b, tra } = await dung([M], 2)
  tra.status = 429
  tra.body = { error: 'daily quota exceeded' }
  b.cong.ghiThuKey(b.keys[0], 'key_hong')
  await goiCong(b, { body: chat() })
  const r = await goiCong(b, { body: chat() })
  assert.equal(r.status, 429)
  assert.equal(JSON.parse(r.body).error.code, 'nha_429')
})

// ---------- đồng hồ nghỉ: liệt kê chuỗi {thức, ngủ, chỉnh giờ tới/lùi} so với mô hình tham chiếu (PR #9 vòng 3) ----------
// Mô hình THẬT: thời lượng đúng = tổng thời gian thức + tổng thời gian ngủ; chỉnh giờ hệ thống không phải thời gian.
// Hai kiểu máy: đồng hồ đơn điệu đứng yên lúc ngủ (macOS/Linux) hay chạy cả lúc ngủ (Windows). Hai kiểu đồng hồ khởi
// động: đúng (chạy cả lúc ngủ, không theo giờ hệ thống) hay «xấu» (suy từ giờ hệ thống, nhảy theo mỗi lần chỉnh giờ).
const SK_GIO = ['thuc', 'ngu', 'toi', 'lui', 'thuc1s', 'loi'] as const
type SkGio = (typeof SK_GIO)[number]
const BUOC_GIO: Record<SkGio, { thuc: number; ngu: number; chinh: number }> = {
  thuc: { thuc: 60_000, ngu: 0, chinh: 0 },
  thuc1s: { thuc: 900, ngu: 0, chinh: 0 },
  ngu: { thuc: 0, ngu: 301_000, chinh: 0 },
  toi: { thuc: 0, ngu: 0, chinh: 120 * PHUT },
  lui: { thuc: 0, ngu: 0, chinh: -120 * PHUT },
  // «loi»: key bị từ chối (401) đúng lúc này; không tốn thời gian.
  loi: { thuc: 0, ngu: 0, chinh: 0 }
}
function* moiChuoiGio(dai: number, dau: SkGio[] = []): Generator<SkGio[]> {
  for (const x of SK_GIO) {
    const ds = [...dau, x]
    yield ds
    if (ds.length < dai) yield* moiChuoiGio(dai, ds)
  }
}
type KieuKd = 'dung' | 'giayChan' | 'xau'
/** Chạy một chuỗi trên cổng với ba đồng hồ giả; sau từng bước trả thời lượng cổng đếm được và phần nghỉ còn lại. */
function demGio(ds: readonly SkGio[], monoNgu: boolean, kd: KieuKd) {
  const key = keyCua('groq', 'k1')
  const dh = { he: T0, mono: 1000, kd: 7_000_400 }
  const docKd = () => (kd === 'xau' ? dh.he - T0 + 7_000_000 : kd === 'giayChan' ? Math.floor(dh.kd / 1000) * 1000 : dh.kd)
  const c = congTran(() => dh.he, () => dh.mono, docKd)
  const gio = () => (c as unknown as { gio(): number }).gio()
  const dau = gio()
  return ds.map((x) => {
    const b = BUOC_GIO[x]
    dh.he += b.thuc + b.ngu + b.chinh
    dh.mono += b.thuc + (monoNgu ? b.ngu : 0)
    dh.kd += b.thuc + b.ngu
    if (x === 'loi') c.ghiThuKey(key, 'key_hong')
    const n = c.tinhTrangKey(key).nghiDen
    return { troi: gio() - dau, con: n ? n - dh.he : 0 }
  })
}
/** Mô hình THẬT của nghỉ theo thời gian thật: lỗi khi đang nghỉ không mở đợt mới; hết nghỉ thì bậc kế (5, 10, 20…). */
function nghiThat(ds: readonly SkGio[]) {
  let that = 0
  let lan = 0
  let den = 0
  return ds.map((x) => {
    that += BUOC_GIO[x].thuc + BUOC_GIO[x].ngu
    if (x === 'loi' && (lan === 0 || den <= that)) den = that + thoiNghiLoiKey(++lan)
    return { troi: that, con: Math.max(0, den - that), lan }
  })
}
/** Tham chiếu cho đồng hồ khởi động «xấu» (suy từ giờ hệ thống): phần ngủ = tổng LỚN NHẤT của một đoạn cuối các bước
 *  (gồm đoạn rỗng), tính vét cạn mọi đoạn cuối; ≤ 1 giây coi là 0. Cổng tính bằng «g trừ mức thấp nhất». */
function thamChieuXau(ds: readonly SkGio[], monoNgu: boolean): number[] {
  return ds.map((_, i) => {
    let lon = 0
    for (let j = 0; j <= i; j++) {
      let tong = 0
      for (let k = j; k <= i; k++) tong += (monoNgu ? 0 : BUOC_GIO[ds[k]].ngu) + BUOC_GIO[ds[k]].chinh
      lon = Math.max(lon, tong)
    }
    const thuc = ds.slice(0, i + 1).reduce((a, x) => a + BUOC_GIO[x].thuc + (monoNgu ? BUOC_GIO[x].ngu : 0), 0)
    return thuc + (lon > 1000 ? lon : 0)
  })
}

test('đồng hồ nghỉ: mọi chuỗi ≤ 5 bước {thức, ngủ, chỉnh giờ tới/lùi, bị từ chối}: đếm đúng thời lượng và phần nghỉ thật; đồng hồ giây chẵn lệch dưới 1 giây; đồng hồ khởi động xấu thì khớp tham chiếu, không kéo dài nghỉ quá bậc', () => {
  const sai: string[] = []
  let so = 0
  for (const ds of moiChuoiGio(5))
    for (const monoNgu of [false, true]) {
      so++
      const may = monoNgu ? 'Windows' : 'mac/Linux'
      const that = nghiThat(ds)
      const dung = demGio(ds, monoNgu, 'dung')
      if (JSON.stringify(dung) !== JSON.stringify(that.map(({ troi, con }) => ({ troi, con })))) sai.push(`đúng ${may} ${ds.join(' → ')}: ${JSON.stringify(dung)} ≠ ${JSON.stringify(that)}`)
      const chan = demGio(ds, monoNgu, 'giayChan')
      chan.forEach((r, i) => {
        // Chưa ngủ (hay đơn điệu chạy cả lúc ngủ): làm tròn không được thành thời gian; đã ngủ: lệch dưới 1 giây.
        const daNgu = !monoNgu && ds.slice(0, i + 1).includes('ngu')
        const lech = daNgu ? 1000 : 0
        if (Math.abs(r.troi - that[i].troi) > lech || Math.abs(r.con - that[i].con) > lech) sai.push(`giây chẵn ${may} ${ds.join(' → ')} bước ${i + 1}: ${JSON.stringify(r)} ≠ ${JSON.stringify(that[i])}`)
      })
      const xau = demGio(ds, monoNgu, 'xau')
      const tc = thamChieuXau(ds, monoNgu)
      const thucTung = ds.map((_, i) => ds.slice(0, i + 1).reduce((a, x) => a + BUOC_GIO[x].thuc + (monoNgu ? BUOC_GIO[x].ngu : 0), 0))
      xau.forEach((r, i) => {
        let hau = 0
        let maxHau = 0
        for (let j = i; j >= 0; j--) maxHau = Math.max(maxHau, (hau += BUOC_GIO[ds[j]].chinh))
        const soLoi = ds.slice(0, i + 1).filter((x) => x === 'loi').length
        const loi =
          r.troi !== tc[i] ? 'lệch tham chiếu'
          : r.troi < thucTung[i] ? 'giờ lùi kéo dài nghỉ'
          : r.troi > that[i].troi + maxHau ? 'chỉnh giờ rút ngắn quá thực tế'
          : r.con > (soLoi ? thoiNghiLoiKey(soLoi) : 0) ? 'nghỉ còn lại dài hơn bậc'
          : ''
        if (loi) sai.push(`xấu ${may} ${ds.join(' → ')} bước ${i + 1}: ${loi} (${JSON.stringify(r)}, tham chiếu ${tc[i]}, thật ${JSON.stringify(that[i])})`)
      })
    }
  assert.equal(so, 2 * (6 + 36 + 216 + 1296 + 7776))
  assert.deepEqual(sai.slice(0, 5), [], `${sai.length} chuỗi lệch`)
})

test('đồng hồ nghỉ: lùi 2 giờ rồi ngủ 301 giây → hết nghỉ 300 giây; tới 2 giờ rồi lùi 2 giờ → nghỉ không ngắn đi; lùi rồi chỉnh lại ngay → giữ nguyên', () => {
  const key = keyCua('groq', 'k1')
  const dung = () => {
    const dh = { he: T0, mono: 1000, kd: 9_000 }
    const c = congTran(() => dh.he, () => dh.mono, () => dh.kd)
    c.ghiThuKey(key, 'key_hong')
    return { c, dh, ngu: (ms: number) => ((dh.he += ms), (dh.kd += ms)) }
  }
  const a = dung()
  a.dh.he -= 120 * PHUT
  a.c.tinhTrangKey(key)
  a.ngu(301_000)
  assert.equal(a.c.tinhTrangKey(key).nghiDen, null, 'lùi giờ rồi ngủ: thời gian ngủ phải được tính')
  const b = dung()
  b.dh.he += 120 * PHUT
  b.c.tinhTrangKey(key)
  b.dh.he -= 120 * PHUT
  assert.equal(b.c.tinhTrangKey(key).nghiDen, b.dh.he + 5 * PHUT, 'tới rồi lùi: nghỉ còn đủ')
  b.dh.he += 120 * PHUT
  assert.equal(b.c.tinhTrangKey(key).nghiDen, b.dh.he + 5 * PHUT, 'tới, lùi, tới: chỉnh giờ không phải thời gian')
  const c = dung()
  c.dh.he -= 120 * PHUT
  c.c.tinhTrangKey(key)
  c.dh.he += 120 * PHUT
  assert.equal(c.c.tinhTrangKey(key).nghiDen, c.dh.he + 5 * PHUT, 'lùi rồi chỉnh lại ngay: nghỉ còn đủ')
  // Đồng hồ khởi động lỗi: chỉ còn đồng hồ đơn điệu (không rút ngắn).
  const dh = { he: T0, mono: 1000 }
  const loi = congTran(() => dh.he, () => dh.mono, () => {
    throw new Error('x')
  })
  loi.ghiThuKey(key, 'key_hong')
  dh.he += 10 * PHUT
  assert.equal(loi.tinhTrangKey(key).nghiDen, dh.he + 5 * PHUT)
})

// ---------- mọi ứng viên nghỉ: mã, nhà và giờ thử lại cùng MỘT ứng viên (xác nhận hẹp 2, VỪA) ----------
test('Groq 402 lúc T, NVIDIA 401 lúc T+60 s, cả hai thứ tự: trả 402 nha_402 của Groq, hết nghỉ T+300 s, không gọi ra', async () => {
  for (const thuTu of [['groq/m', 'nvidia/m'], ['nvidia/m', 'groq/m']]) {
    const dh = { t: T0 }
    const A = await mayGia((_q, r) => traJson(r, 200, choiceOk()))
    const kg = keyCua('groq', 'g1')
    const kn = keyCua('nvidia', 'n1')
    const b = await dungCong({
      baseUrl: { groq: A.url, nvidia: A.url },
      keys: [kg, kn],
      models: thuTu,
      chuoi: { c: { dich: thuTu, nhomDuPhong: ['groq', 'nvidia'] } },
      now: () => dh.t
    })
    b.cong.ghiThuKey(kg, 'nha_402')
    dh.t += 60_000
    b.cong.ghiThuKey(kn, 'key_hong')
    const r = await goiCong(b, { body: chat('chuoi:c') })
    const loi = JSON.parse(r.body).error
    const tt = thuTu.join(' → ')
    assert.equal(A.nhan.length, 0, tt)
    assert.equal(r.status, 402, tt)
    assert.deepEqual([loi.code, loi.nha, loi.dat_lai_luc], ['nha_402', 'groq', T0 + 5 * PHUT], tt)
    assert.equal(r.headers['x-phien-cache-nha'], 'groq', tt)
    assert.equal(r.headers['retry-after'], undefined, tt)
  }
})

test('401 rồi một lượt song song gọi được: cổng trả 503 vua_duoc (không phải key_hong), không gửi lại trước hạn', async () => {
  for (const [ma, loiNha] of [['key_hong', 'invalid api key'], ['nha_402', 'insufficient_quota']] as const) {
    const { A, b, tra, dh, key } = await dung()
    tra.status = ma === 'key_hong' ? 401 : 429
    tra.body = { error: loiNha }
    await goiCong(b, { body: chat() })
    ;(b.cong as unknown as { quenLoi(id: string, m: string): void }).quenLoi(key.id, 'm')
    assert.equal(tt(b, key).nghiVi, 'vua_duoc', ma)
    const r = await goiCong(b, { body: chat() })
    assert.equal(A.nhan.length, 1, `${ma}: không gửi lại trước hạn`)
    assert.equal(r.status, 503, ma)
    assert.deepEqual([JSON.parse(r.body).error.code, JSON.parse(r.body).error.dat_lai_luc], ['vua_duoc', dh.t + 5 * PHUT], ma)
  }
})

test('bản lưu của bản thử 06635c7: chuỗi chung gắn cho lý do suy được từ `nghi` (chỉ 402 → nha_402); thiếu thông tin → key_hong', () => {
  const key = keyCua('groq', 'k1')
  const den = T0 + 20 * PHUT
  const dh = { t: T0 }
  const c = congTran(() => dh.t, () => dh.t)
  c.nap({ ngay: '2026-12-19', tong: 0, lanLoi: { 'k:k1': { lan: 3, den } }, nghi: { 'k:k1': { nha_402: den } } })
  assert.equal(c.tinhTrangKey(key).nghiVi, 'nha_402')
  assert.deepEqual(lanDen(c.xuat().lanLoi), { 'k:k1': { nha_402: { lan: 3, den } } })
  dh.t = den + 1
  c.ghiThuKey(key, 'nha_402')
  assert.equal(c.tinhTrangKey(key).nghiDen, dh.t + 40 * PHUT, '402 kế tiếp: bậc 4 (40 phút)')
  // Cả hai lý do: lý do có hạn trùng hạn của chuỗi.
  const c2 = congTran(() => T0, () => T0)
  c2.nap({ ngay: '2026-12-19', tong: 0, lanLoi: { 'k:k1': { lan: 2, den } }, nghi: { 'k:k1': { key_hong: T0 + PHUT, nha_402: den } } })
  assert.deepEqual(Object.keys(c2.xuat().lanLoi!['k:k1']).sort(), ['key_hong', 'nha_402'])
  assert.equal(c2.xuat().lanLoi!['k:k1'].nha_402!.lan, 2)
  // Không đủ thông tin (không có `nghi`): key_hong như bản thử đó hiển thị.
  const c3 = congTran(() => T0, () => T0)
  c3.nap({ ngay: '2026-12-19', tong: 0, lanLoi: { 'k:k1': { lan: 2, den } } })
  assert.deepEqual(lanDen(c3.xuat().lanLoi), { 'k:k1': { key_hong: { lan: 2, den } } })
})

test('chuỗi hai nhà: nhà đầu nghỉ 429 dài, nhà sau vừa trả 429: giờ đặt lại là của nhà sau (cùng nguồn với mã và nhà)', async () => {
  const dh = { t: T0 }
  const G = await mayGia((_q, r) => traJson(r, 429, { error: 'rate limit' }, { 'Retry-After': '600' }))
  const N = await mayGia((_q, r) => traJson(r, 429, { error: 'rate limit' }, { 'Retry-After': '120' }))
  const kg = keyCua('groq', 'g1')
  const kn = keyCua('nvidia', 'n1')
  const b = await dungCong({
    baseUrl: { groq: G.url, nvidia: N.url },
    keys: [kg, kn],
    models: ['groq/m', 'nvidia/m'],
    chuoi: { c: { dich: ['groq/m', 'nvidia/m'], nhomDuPhong: ['groq', 'nvidia'] } },
    now: () => dh.t
  })
  await goiCong(b, { body: chat('groq/m') })
  assert.equal(G.nhan.length, 1)
  const r = await goiCong(b, { body: chat('chuoi:c') })
  const loi = JSON.parse(r.body).error
  assert.deepEqual([G.nhan.length, N.nhan.length], [1, 1], 'nhà đầu đang nghỉ: chỉ gọi nhà sau')
  assert.deepEqual([r.status, loi.code, loi.nha], [429, 'nha_429', 'nvidia'])
  assert.ok(loi.dat_lai_luc > T0 && loi.dat_lai_luc <= T0 + 121_000, `giờ đặt lại ${loi.dat_lai_luc - T0} ms phải là của nvidia (120 s), không phải groq (600 s)`)
  assert.equal(r.headers['retry-after'], '120')
  // Cả hai cùng được gọi: groq 429 Retry-After 30 s, nvidia 429 Retry-After 600 s → Retry-After, giờ đặt lại, nhà đều của nvidia.
  const G2 = await mayGia((_q, r) => traJson(r, 429, { error: 'rate limit' }, { 'Retry-After': '30' }))
  const N2 = await mayGia((_q, r) => traJson(r, 429, { error: 'rate limit' }, { 'Retry-After': '600' }))
  const b2 = await dungCong({
    baseUrl: { groq: G2.url, nvidia: N2.url },
    keys: [kg, kn],
    models: ['groq/m', 'nvidia/m'],
    chuoi: { c: { dich: ['groq/m', 'nvidia/m'], nhomDuPhong: ['groq', 'nvidia'] } },
    now: () => dh.t
  })
  const r2 = await goiCong(b2, { body: chat('chuoi:c') })
  const loi2 = JSON.parse(r2.body).error
  assert.deepEqual([G2.nhan.length, N2.nhan.length, loi2.nha, r2.headers['retry-after']], [1, 1, 'nvidia', '600'])
  assert.ok(loi2.dat_lai_luc >= T0 + 599_000 && loi2.dat_lai_luc <= T0 + 601_000, `giờ đặt lại ${loi2.dat_lai_luc - T0} ms`)
})

test('ứng viên duy nhất nghỉ vì nhà trả 500: cổng trả 502 nha_5xx (không phải nha_429), đúng nhà và giờ; 429 thật vẫn 429 nha_429', async () => {
  for (const [status, http, ma, cho] of [[500, 502, 'nha_5xx', 30_000], [429, 429, 'nha_429', 120_000]] as const) {
    const { A, b, tra, dh } = await dung()
    tra.status = status
    tra.body = { error: status === 500 ? 'server error' : 'rate limit' }
    tra.header = status === 429 ? { 'Retry-After': '120' } : undefined
    await goiCong(b, { body: chat() })
    const r = await goiCong(b, { body: chat() })
    const loi = JSON.parse(r.body).error
    assert.equal(A.nhan.length, 1, `${status}: đang nghỉ thì không gọi`)
    assert.deepEqual([r.status, loi.code, loi.nha, loi.dat_lai_luc - dh.t, r.headers['x-phien-cache-nha']], [http, ma, 'groq', cho, 'groq'], String(status))
  }
})

// ---------- quy tắc thời gian qua lưu → nạp (PR #9 vòng 4) ----------
// Sự kiện: thức, ngủ, chỉnh giờ ±2 h, bị từ chối, khởi động lại plugin (đơn điệu về mốc mới, đồng hồ khởi động chạy
// tiếp), khởi động lại máy (tắt 10 s; đồng hồ khởi động về 0, hay đã chạy lâu hơn lúc lưu ĐÚNG 5 s — nhánh mơ hồ).
// Đồng hồ khởi động bắt đầu ở 30,4 s (máy vừa bật; có phần lẻ để kiểu bước 1 s thật sự làm tròn): đợt nghỉ còn chạy khi
// máy khởi động lại rồi chạy lâu hơn mốc gốc.
const SK_LUU = ['thuc', 'ngu', 'toi', 'lui', 'loi', 'luu', 'luuToi', 'luuLui', 'mayNho', 'mayLon'] as const
type SkLuu = (typeof SK_LUU)[number]
type KieuKdLuu = 'dung' | 'giayChan' | 'xau' | 'khong'
function* moiChuoiLuu(dai: number, dau: SkLuu[] = []): Generator<SkLuu[]> {
  for (const x of SK_LUU) {
    const ds = [...dau, x]
    yield ds
    if (ds.length < dai) yield* moiChuoiLuu(dai, ds)
  }
}
/** Chạy chuỗi; sau từng bước trả { con (cổng), that (thật), truocNap (cổng ngay trước nạp, nếu bước là lưu/khởi động),
 *  moHo (khởi động lại máy mà đồng hồ khởi động KHÔNG nhỏ hơn lúc lưu quá 2 s: không phân biệt được với cùng phiên
 *  máy — mayLon, hay mayNho khi máy mới chạy lúc lưu) }. */
function chayLuu(ds: readonly SkLuu[], monoNgu: boolean, kieu: KieuKdLuu) {
  const key = keyCua('groq', 'k1')
  const dh = { he: T0, mono: 1000, kd: 30_400 }
  const docKd = () => {
    if (kieu === 'khong') throw new Error('x')
    return kieu === 'xau' ? dh.he - T0 + 36_000_000 : kieu === 'giayChan' ? Math.floor(dh.kd / 1000) * 1000 : dh.kd
  }
  const moi = () => congTran(() => dh.he, () => dh.mono, docKd)
  let c = moi()
  const con = () => {
    const n = c.tinhTrangKey(key).nghiDen
    return n ? n - dh.he : 0
  }
  let thuc = 0
  let lan = 0
  let het = 0
  return ds.map((x) => {
    let truocNap: number | null = null
    let moHo = false
    if (x === 'thuc') [dh.he, dh.mono, dh.kd, thuc] = [dh.he + 60_000, dh.mono + 60_000, dh.kd + 60_000, thuc + 60_000]
    else if (x === 'ngu') [dh.he, dh.mono, dh.kd, thuc] = [dh.he + 301_000, dh.mono + (monoNgu ? 301_000 : 0), dh.kd + 301_000, thuc + 301_000]
    else if (x === 'toi' || x === 'lui') dh.he += x === 'toi' ? 120 * PHUT : -120 * PHUT
    else if (x === 'loi') {
      // Lỗi đến sau 3 s thức (để «máy mới chạy lại» luôn có đồng hồ khởi động nhỏ hơn lúc đặt đợt).
      ;[dh.he, dh.mono, dh.kd, thuc] = [dh.he + 3000, dh.mono + 3000, dh.kd + 3000, thuc + 3000]
      c.ghiThuKey(key, 'key_hong')
      if (lan === 0 || het <= thuc) het = thuc + thoiNghiLoiKey(++lan)
    } else {
      truocNap = con()
      const luu = JSON.parse(JSON.stringify(c.xuat()))
      const chuoiLuu = luu.lanLoi?.['k:k1']?.key_hong
      // Nhận ra khởi động lại theo đồng hồ khởi động lúc lưu (`kl`, không nhỏ hơn mốc gốc).
      const neo: unknown = typeof chuoiLuu?.kl === 'number' ? chuoiLuu.kl : chuoiLuu?.kd
      if (x === 'luuToi' || x === 'luuLui') dh.he += x === 'luuToi' ? 120 * PHUT : -120 * PHUT // đổi giờ giữa lưu và nạp
      if (x === 'mayNho' || x === 'mayLon') {
        // Máy tắt 10 s. mayNho: máy mới chạy lại (chắc chắn nhận ra đã khởi động lại); mayLon: đã chạy lâu hơn lúc lưu
        // đúng 5 s (không phân biệt được với cùng phiên máy → nhánh mơ hồ, chỉ trừ 5 s).
        const chay = x === 'mayNho' ? 0 : dh.kd + 5000
        ;[dh.he, dh.kd, thuc] = [dh.he + 10_000 + chay, chay, thuc + 10_000 + chay]
        moHo = x === 'mayLon' || !(typeof neo === 'number' && chay < neo - 2000)
      }
      dh.mono = 5000
      c = moi()
      c.nap(luu)
    }
    return { con: con(), that: Math.max(0, het - thuc), truocNap, moHo }
  })
}

test('quy tắc thời gian: mọi chuỗi ≤ 4 bước {thức, ngủ, giờ ±2 h, bị từ chối, khởi động lại plugin (giờ giữ hay ±2 h giữa lưu và nạp), khởi động lại máy} × 4 kiểu đồng hồ khởi động', () => {
  const sai: string[] = []
  let so = 0
  for (const ds of moiChuoiLuu(4))
    for (const monoNgu of [false, true])
      for (const kieu of ['dung', 'giayChan', 'xau', 'khong'] as const) {
        so++
        // Đã lệch thật (dài hơn, được phép) thì bậc của mô hình và cổng tách nhau: từ đó chỉ còn kiểm các cận.
        let daTach = false
        const kq = chayLuu(ds, monoNgu, kieu)
        kq.forEach((r, i) => {
          const coMoHo = kq.slice(0, i + 1).some((y) => y.moHo)
          const truoc = ds.slice(0, i + 1)
          const coMay = truoc.some((x) => x === 'mayNho' || x === 'mayLon')
          const coChinh = truoc.some((x) => x === 'toi' || x === 'lui' || x === 'luuToi' || x === 'luuLui')
          const lech = kieu === 'giayChan' ? 1000 : 0
          const loi =
            r.con < 0 || r.con > 60 * PHUT ? 'ngoài [0, 60 phút]'
            : r.truocNap !== null && r.con > r.truocNap + lech ? 'nạp xong còn lại DÀI hơn lúc lưu'
            // Đồng hồ khởi động đúng (Windows/Linux): không khởi động lại máy, hay máy khởi động lại khi giờ không đổi → đúng thật.
            : (kieu === 'dung' || kieu === 'giayChan') && (!coMay || (!coChinh && !coMoHo)) && Math.abs(r.con - r.that) > lech ? 'lệch thời gian thật'
            // Nhánh mơ hồ (máy khởi động lại rồi chạy lâu hơn lúc lưu 5 s): coi cùng phiên → trừ đúng 5 s so với lúc lưu
            // (sai số trong phiên ≤ 1 s mỗi lần đo), không cho hết nghỉ, không giữ nguyên.
            : (kieu === 'dung' || kieu === 'giayChan') && ds[i] === 'mayLon' && r.truocNap !== null && (r.con > Math.max(0, r.truocNap - 5000) + lech || r.con < Math.max(0, r.truocNap - 5000 - 1000 - lech)) ? 'nhánh mơ hồ không trừ đúng 5 s'
            // Không đọc được đồng hồ khởi động: chỉ còn giờ hệ thống; giờ không đổi thì đúng thật (tính cả lúc ngủ).
            // (ngay sau bước nạp: tính lại từ mốc gốc; trong phiên trên macOS/Linux thì lúc ngủ không đo được, xem giới hạn).
            : kieu === 'khong' && !daTach && r.truocNap !== null && !coChinh && !truoc.includes('mayLon') && Math.abs(r.con - r.that) > 0 ? 'dự phòng giờ hệ thống lệch thật'
            // Không có giờ tiến và không có «máy chạy lâu hơn lúc lưu»: không bao giờ ngắn hơn thật.
            // Đồng hồ khởi động đúng: không bao giờ ngắn hơn thật, trừ khởi động lại máy khi giờ đã tiến.
            : kieu === 'dung' && !daTach && !(coMay && truoc.some((x) => x === 'toi' || x === 'luuToi')) && r.con < r.that ? 'ngắn hơn thật'
            : ''
          if (loi) sai.push(`${kieu} ${monoNgu ? 'Windows' : 'mac/Linux'} ${ds.join(' → ')} bước ${i + 1}: ${loi} (${JSON.stringify(r)})`)
          if (Math.abs(r.con - r.that) > 1000) daTach = true
        })
      }
  assert.equal(so, 8 * (10 + 100 + 1000 + 10000))
  assert.deepEqual(sai.slice(0, 5), [], `${sai.length} chuỗi lệch`)
})

test('quy tắc thời gian: 401 lúc T, lưu, 60 s, khởi động lại plugin, giờ giữ / tiến 2 h / lùi 2 h → còn 240 s cả ba', () => {
  for (const chinh of [0, 120 * PHUT, -120 * PHUT]) {
    const key = keyCua('groq', 'k1')
    const dh = { he: T0, mono: 1000, kd: 50_000 }
    const c = congTran(() => dh.he, () => dh.mono, () => dh.kd)
    c.ghiThuKey(key, 'key_hong')
    const luu = JSON.parse(JSON.stringify(c.xuat()))
    ;[dh.he, dh.mono, dh.kd] = [dh.he + 60_000 + chinh, 7, dh.kd + 60_000]
    const c2 = congTran(() => dh.he, () => dh.mono, () => dh.kd)
    c2.nap(luu)
    assert.equal(c2.tinhTrangKey(key).nghiDen! - dh.he, 240_000, `chỉnh ${chinh / PHUT} phút`)
  }
})

test('quy tắc thời gian: 1000 vòng khởi động lại plugin mỗi 0,4 s trên đồng hồ bước 1 s → vẫn hết nghỉ đúng giờ; nạp bản lưu cũ nhất vẫn đúng', () => {
  const key = keyCua('groq', 'k1')
  const dh = { he: T0, mono: 0, kd: 50_400 }
  const kd = () => Math.floor(dh.kd / 1000) * 1000
  let c = congTran(() => dh.he, () => dh.mono, kd)
  c.ghiThuKey(key, 'key_hong')
  const dau = JSON.parse(JSON.stringify(c.xuat()))
  for (let i = 0; i < 1000; i++) {
    const luu = JSON.parse(JSON.stringify(c.xuat()))
    ;[dh.he, dh.kd, dh.mono] = [dh.he + 400, dh.kd + 400, 0]
    c = congTran(() => dh.he, () => dh.mono, kd)
    c.nap(luu)
  }
  const con = (c.tinhTrangKey(key).nghiDen ?? dh.he) - dh.he
  assert.ok(con <= 1000, `sau 400 s vẫn còn ${con} ms`)
  const cu = congTran(() => dh.he, () => 3, kd)
  cu.nap(dau)
  assert.equal(cu.tinhTrangKey(key).nghiDen, null, 'bản lưu cũ nhất: 400 s đã trôi, hết nghỉ')
})

/** Đồng hồ khởi động theo kiểu: đúng (ms), bước 1 s (Linux/macOS: `os.uptime` trả giây chẵn), theo giờ hệ thống, lỗi. */
const docKdKieu = (kieu: KieuKdLuu, dh: { he: number; kd: number }, goc: number) => () => {
  if (kieu === 'khong') throw new Error('x')
  return kieu === 'xau' ? dh.he - T0 + goc : kieu === 'giayChan' ? Math.floor(dh.kd / 1000) * 1000 : dh.kd
}

test('quy tắc thời gian: bất biến — N lần lưu/nạp liên tiếp (chạy và ngủ trong phiên trước khi lưu, plugin tắt giữa lưu và nạp), giờ không đổi → hạn không đổi, hết nghỉ đúng hạn; × 4 kiểu đồng hồ, mọi pha lệch giây', () => {
  const key = keyCua('groq', 'k1')
  const sai: string[] = []
  let so = 0
  for (const kieu of ['dung', 'giayChan', 'xau', 'khong'] as const)
    for (const kd0 of [50_000, 50_001, 50_400, 50_999])
      for (const truoc of [0, 7, 400, 999, 1600])
        for (const sau of [0, 400, 2500])
          for (const ngu of [0, 10_001]) {
            if (truoc + sau + ngu === 0) continue
            so++
            const dh = { he: T0, mono: 0, kd: kd0 }
            const kd = docKdKieu(kieu, dh, kd0)
            let c = congTran(() => dh.he, () => dh.mono, kd)
            c.ghiThuKey(key, 'key_hong')
            // Hạn gốc theo giờ hệ thống (giờ không đổi suốt chuỗi). Bước 1 s: lệch dưới 1 s, MỘT lần, không dồn; có ngủ trong
            // phiên thì phần ngủ đo bằng đồng hồ bước 1 s lệch thêm tới 1 s (dưới 2 s), vẫn không dồn.
            const D = dh.he + 300_000
            const lech = kieu === 'giayChan' ? (ngu ? 2000 : 1000) : 1
            const ten = `${kieu} kd0=${kd0} trước=${truoc} sau=${sau} ngủ=${ngu}`
            let n = 0
            for (; n < 500 && dh.he + truoc + sau + ngu < D - lech - 500; n++) {
              ;[dh.he, dh.mono, dh.kd] = [dh.he + truoc, dh.mono + truoc, dh.kd + truoc]
              if (ngu) {
                // Bảng đọc trạng thái trước và sau khi ngủ (đồng hồ đơn điệu đứng yên lúc ngủ như macOS/Linux).
                c.tinhTrangKey(key)
                ;[dh.he, dh.kd] = [dh.he + ngu, dh.kd + ngu]
                c.tinhTrangKey(key)
              }
              const luu = JSON.parse(JSON.stringify(c.xuat()))
              ;[dh.he, dh.kd, dh.mono] = [dh.he + sau, dh.kd + sau, 0]
              c = congTran(() => dh.he, () => dh.mono, kd)
              c.nap(luu)
              const han = c.tinhTrangKey(key).nghiDen ?? dh.he
              if (Math.abs(han - D) > lech) {
                sai.push(`${ten} vòng ${n + 1}: hạn lệch ${han - D} ms`)
                break
              }
            }
            // Hết nghỉ đúng hạn (không dài thêm): ngay sau hạn (+ độ phân giải) là gọi được.
            ;[dh.he, dh.mono, dh.kd] = [D + lech, dh.mono + (D + lech - dh.he), dh.kd + (D + lech - dh.he)]
            if (c.tinhTrangKey(key).nghiDen !== null) sai.push(`${ten}: sau ${n} vòng, quá hạn vẫn nghỉ`)
          }
  assert.equal(so, 4 * 4 * (5 * 3 * 2 - 1))
  assert.deepEqual(sai.slice(0, 5), [], `${sai.length} chuỗi lệch`)
})

test('quy tắc thời gian: phản ví dụ Codex — đồng hồ bước 1 s từ 50,4 s, mỗi vòng chạy 0,4 s rồi lưu, nạp ngay: 10 vòng còn 296 s, 500 vòng còn 100 s, 1 s trước hạn vẫn nghỉ', () => {
  const key = keyCua('groq', 'k1')
  const dh = { he: T0, mono: 0, kd: 50_400 }
  const kd = docKdKieu('giayChan', dh, 0)
  let c = congTran(() => dh.he, () => dh.mono, kd)
  c.ghiThuKey(key, 'key_hong')
  const con = () => (c.tinhTrangKey(key).nghiDen ?? dh.he) - dh.he
  for (let i = 1; i <= 748; i++) {
    ;[dh.he, dh.mono, dh.kd] = [dh.he + 400, dh.mono + 400, dh.kd + 400]
    const luu = JSON.parse(JSON.stringify(c.xuat()))
    dh.mono = 0
    c = congTran(() => dh.he, () => dh.mono, kd)
    c.nap(luu)
    if (i === 10) assert.ok(Math.abs(con() - 296_000) < 1000, `10 vòng: còn ${con()} ms`)
    if (i === 500) assert.ok(Math.abs(con() - 100_000) < 1000, `500 vòng: còn ${con()} ms`)
  }
  // 748 vòng = 299,2 s: còn 0,8 s (đồng hồ bước 1 s: hạn sớm dưới 1 s là giới hạn đã ghi).
  assert.ok(con() > 0, `0,8 s trước hạn đã hết nghỉ (${con()} ms)`)
})

test('quy tắc thời gian: khởi động lại máy, số cụ thể — uptime gốc 4000 s, đợt 300 s, tắt 10 s rồi chạy 10 s: giờ đúng 280 s, tiến 120 s còn 160 s, lùi 120 s còn 290 s; chạy 4010 s (mơ hồ) còn 290 s; máy vừa bật 30 s, chạy lại 40 s còn 290 s', () => {
  const key = keyCua('groq', 'k1')
  for (const [kdDau, chinh, kdMoi, mong] of [
    [4_000_000, 0, 10_000, 280_000],
    [4_000_000, 120_000, 10_000, 160_000],
    [4_000_000, -120_000, 10_000, 290_000],
    [4_000_000, 0, 4_010_000, 290_000],
    [30_000, 0, 40_000, 290_000]
  ] as const) {
    const dh = { he: T0, mono: 1000, kd: kdDau as number }
    const c = congTran(() => dh.he, () => dh.mono, () => dh.kd)
    c.ghiThuKey(key, 'key_hong')
    const luu = JSON.parse(JSON.stringify(c.xuat()))
    ;[dh.he, dh.mono, dh.kd] = [dh.he + 10_000 + kdMoi + chinh, 3, kdMoi]
    const c2 = congTran(() => dh.he, () => dh.mono, () => dh.kd)
    c2.nap(luu)
    assert.equal(c2.tinhTrangKey(key).nghiDen! - dh.he, mong, `uptime ${kdDau} → ${kdMoi}, chỉnh giờ ${chinh}`)
  }
})

test('quy tắc thời gian: đồng hồ khởi động theo giờ hệ thống, uptime 5 h, giờ lùi 1 h giữa lưu và nạp → còn 300 s (không coi là khởi động lại máy); khởi động lại thật mà giờ lùi vẫn nhận ra', () => {
  const key = keyCua('groq', 'k1')
  const dh = { he: T0, mono: 1000, kd: 0 }
  const kd = docKdKieu('xau', dh, 5 * 60 * PHUT)
  const c = congTran(() => dh.he, () => dh.mono, kd)
  c.ghiThuKey(key, 'key_hong')
  const luu = JSON.parse(JSON.stringify(c.xuat()))
  dh.he -= 60 * PHUT
  const c2 = congTran(() => dh.he, () => 3, kd)
  c2.nap(luu)
  assert.equal(c2.tinhTrangKey(key).nghiDen! - dh.he, 300_000)
  // Khởi động lại thật (uptime 5 h → 10 s, tắt 10 s) mà giờ lùi 1 h: đồng hồ khởi động không lùi đúng bằng giờ → vẫn là
  // khởi động lại, tính theo thời gian máy đã chạy lại: còn 290 s.
  const dh3 = { he: T0, mono: 1000, kd: 5 * 60 * PHUT }
  const c3 = congTran(() => dh3.he, () => dh3.mono, () => dh3.kd)
  c3.ghiThuKey(key, 'key_hong')
  const luu3 = JSON.parse(JSON.stringify(c3.xuat()))
  ;[dh3.he, dh3.kd] = [dh3.he + 20_000 - 60 * PHUT, 10_000]
  const c4 = congTran(() => dh3.he, () => 3, () => dh3.kd)
  c4.nap(luu3)
  assert.equal(c4.tinhTrangKey(key).nghiDen! - dh3.he, 290_000)
})

test('quy tắc thời gian: khởi động lại máy không nhận ra (máy bật lại, plugin nạp ở cùng uptime 31 s, mỗi phiên chạy 1,5 s rồi lưu) lặp 6 lần → mỗi lần nạp không dài hơn lúc lưu, giảm dần, không ngắn hơn thật', () => {
  const key = keyCua('groq', 'k1')
  const dh = { he: T0, mono: 1000, kd: 31_000 }
  let c = congTran(() => dh.he, () => dh.mono, () => dh.kd)
  c.ghiThuKey(key, 'key_hong')
  let thuc = 0
  const con = () => (c.tinhTrangKey(key).nghiDen ?? dh.he) - dh.he
  for (let i = 1; i <= 6; i++) {
    ;[dh.he, dh.mono, dh.kd, thuc] = [dh.he + 1500, dh.mono + 1500, dh.kd + 1500, thuc + 1500]
    const luc = con()
    const luu = JSON.parse(JSON.stringify(c.xuat()))
    ;[dh.he, dh.mono, dh.kd, thuc] = [dh.he + 60_000 + 31_000, 3, 31_000, thuc + 60_000 + 31_000]
    c = congTran(() => dh.he, () => dh.mono, () => dh.kd)
    c.nap(luu)
    assert.ok(con() <= luc, `lần ${i}: nạp ${con()} dài hơn lúc lưu ${luc}`)
    assert.ok(con() >= Math.max(0, 300_000 - thuc), `lần ${i}: ngắn hơn thật`)
  }
  assert.equal(con(), 300_000 - 6 * 1500)
})

test('quy tắc thời gian: đặt lúc uptime 31 s, chạy 100 s rồi lưu, khởi động lại máy, nạp lúc uptime 60 s (> mốc gốc, < lúc lưu) → nhận ra khởi động lại: còn 130 s', () => {
  const key = keyCua('groq', 'k1')
  const dh = { he: T0, mono: 1000, kd: 31_000 }
  const c = congTran(() => dh.he, () => dh.mono, () => dh.kd)
  c.ghiThuKey(key, 'key_hong')
  ;[dh.he, dh.mono, dh.kd] = [dh.he + 100_000, dh.mono + 100_000, dh.kd + 100_000]
  const luu = JSON.parse(JSON.stringify(c.xuat()))
  ;[dh.he, dh.kd] = [dh.he + 10_000 + 60_000, 60_000]
  const c2 = congTran(() => dh.he, () => 3, () => dh.kd)
  c2.nap(luu)
  assert.equal(c2.tinhTrangKey(key).nghiDen! - dh.he, 130_000)
})

test('quy tắc thời gian: đồng hồ khởi động theo giờ hệ thống, uptime 5 h, chạy 100 s rồi lưu, giờ lùi 3 / 50 / 99 s rồi nạp (vẫn sau mốc gốc) → còn 200 s', () => {
  const key = keyCua('groq', 'k1')
  for (const lui of [3000, 50_000, 99_000]) {
    const dh = { he: T0, mono: 1000, kd: 0 }
    const kd = docKdKieu('xau', dh, 5 * 60 * PHUT)
    const c = congTran(() => dh.he, () => dh.mono, kd)
    c.ghiThuKey(key, 'key_hong')
    ;[dh.he, dh.mono] = [dh.he + 100_000, dh.mono + 100_000]
    const luu = JSON.parse(JSON.stringify(c.xuat()))
    dh.he -= lui
    const c2 = congTran(() => dh.he, () => 3, kd)
    c2.nap(luu)
    assert.equal(c2.tinhTrangKey(key).nghiDen! - dh.he, 200_000, `lùi ${lui} ms`)
  }
})

test('quy tắc thời gian: bản lưu có `kl` hỏng (lớn bất thường hay thiếu `gl`), cùng phiên máy → vẫn đúng thật, không hết nghỉ ngay', () => {
  const key = keyCua('groq', 'k1')
  for (const sua of [{ kl: 9e12 }, { gl: undefined }, { kl: 'x' }]) {
    const dh = { he: T0, mono: 1000, kd: 5 * 60 * PHUT }
    const c = congTran(() => dh.he, () => dh.mono, () => dh.kd)
    c.ghiThuKey(key, 'key_hong')
    const luu = JSON.parse(JSON.stringify(c.xuat()))
    Object.assign(luu.lanLoi['k:k1'].key_hong, sua)
    ;[dh.he, dh.kd] = [dh.he + 100_000, dh.kd + 100_000]
    const c2 = congTran(() => dh.he, () => 3, () => dh.kd)
    c2.nap(JSON.parse(JSON.stringify(luu)))
    assert.equal(c2.tinhTrangKey(key).nghiDen! - dh.he, 200_000, JSON.stringify(sua))
  }
})

/** Biến đổi bản lưu theo kiểu mốc lưu của bảng trạng thái. */
const MOC_LUU = {
  du: () => {},
  thieuGl: (x: Record<string, unknown>) => {
    delete x.gl
    delete x.kl
  },
  kl2001: (x: Record<string, unknown>) => void (x.kl = (x.kl as number) + 2001),
  kl3000: (x: Record<string, unknown>) => void (x.kl = (x.kl as number) + 3000),
  kl9e12: (x: Record<string, unknown>) => void (x.kl = 9e12),
  klChu: (x: Record<string, unknown>) => void (x.kl = 'x'),
  gl0: (x: Record<string, unknown>) => void (x.gl = 0),
  gl9e15: (x: Record<string, unknown>) => void (x.gl = 9e15)
} as const

test('quy tắc thời gian: bảng trạng thái (cong-cu/bang-trang-thai-thoi-gian.md) — {nạp ngay, khởi động lại plugin, khởi động lại máy} × đổi giờ {trước lưu, giữa lưu–nạp, sau nạp} × {0, ±120 s, ±2 h} × 8 kiểu mốc lưu × {uptime đúng, bước 1 s, có/không ngủ, không có uptime, uptime hỏng chỉ lúc nạp}', () => {
  const key = keyCua('groq', 'k1')
  const DELTA = [0, 120_000, -120_000, 120 * PHUT, -120 * PHUT]
  const sai: string[] = []
  let so = 0
  const kieuDs = [['dung', 0], ['dung', 10_001], ['giayChan', 0], ['giayChan', 10_001], ['khong', 0], ['loiNap', 0]] as const
  for (const [kieu, ngu] of kieuDs)
    for (const phien of ['ngay', 'plugin', 'may'] as const)
      for (const moc of Object.keys(MOC_LUU) as (keyof typeof MOC_LUU)[])
        for (const da of DELTA)
          for (const db of DELTA)
            for (const dc of DELTA) {
              so++
              const goc = kieu === 'giayChan' ? 4_000_400 : 4_000_000
              const dh = { he: T0, mono: 1000, kd: goc }
              // «loiNap»: uptime đọc được lúc đặt và lúc lưu, hỏng lúc nạp (ô 28–29).
              let hongNap = false
              const kdThuong = docKdKieu(kieu === 'loiNap' ? 'dung' : kieu, dh, goc)
              const kd = () => {
                if (hongNap) throw new Error('x')
                return kdThuong()
              }
              let c = congTran(() => dh.he, () => dh.mono, kd)
              c.ghiThuKey(key, 'key_hong')
              const con = () => (c.tinhTrangKey(key).nghiDen ?? dh.he) - dh.he
              let that = 0
              const chay = (ms: number) => void ([dh.he, dh.mono, dh.kd, that] = [dh.he + ms, dh.mono + ms, dh.kd + ms, that + ms])
              // Trong phiên: chạy 25 s, đổi giờ (a), ngủ (đơn điệu đứng yên), chạy 25 s rồi lưu.
              chay(25_000)
              dh.he += da
              if (ngu) {
                c.tinhTrangKey(key)
                ;[dh.he, dh.kd, that] = [dh.he + ngu, dh.kd + ngu, that + ngu]
                c.tinhTrangKey(key)
              }
              chay(25_000)
              const luc = con()
              const luu = JSON.parse(JSON.stringify(c.xuat()))
              const x = luu.lanLoi['k:k1'].key_hong
              if (kieu !== 'khong' || moc === 'du' || moc === 'thieuGl') MOC_LUU[moc](x) // «khong»: không có kl để làm hỏng
              // Sau lưu: nạp ngay / plugin tắt 20 s / máy tắt 10 s rồi chạy lại 10 s; đổi giờ (b) trong lúc đó.
              const tat = phien === 'ngay' ? 0 : 20_000
              ;[dh.he, that] = [dh.he + tat + db, that + tat]
              dh.kd = phien === 'may' ? 10_000 + (kieu === 'giayChan' ? 400 : 0) : dh.kd + tat
              dh.mono = 3
              hongNap = kieu === 'loiNap'
              c = congTran(() => dh.he, () => dh.mono, kd)
              c.nap(JSON.parse(JSON.stringify(luu)))
              const con1 = con()
              const R1 = Math.max(0, 300_000 - that)
              // Sau nạp: đổi giờ (c), chạy 30 s.
              dh.he += dc
              chay(30_000)
              const con2 = con()
              const lech = kieu === 'giayChan' ? 2000 : 2
              const tong = da + db
              // Được phép ngắn hơn thật (B2): chỉ giờ hệ thống còn lại để đo thời gian sau lưu và giờ đã tiến.
              let somDuoc: boolean
              let dung: boolean // phải đúng thật (± lech)
              if (kieu === 'khong') [somDuoc, dung] = [tong > 0, tong === 0]
              else if (kieu === 'loiNap') {
                // N3 có uptime lúc lưu: min(theo lúc lưu, theo mốc gốc); không có kl (thiếu, sai kiểu) hay gl hỏng về quá khứ: chỉ theo mốc gốc.
                if (moc === 'thieuGl' || moc === 'klChu' || moc === 'gl0') [somDuoc, dung] = [tong > 0, tong === 0]
                else if (moc === 'gl9e15') [somDuoc, dung] = [false, false]
                else [somDuoc, dung] = [db > 0 && tong > 0, (db === 0 && da >= 0) || (tong === 0 && db >= 0)]
              } else if (phien !== 'may') [somDuoc, dung] = [false, true]
              else if (moc === 'thieuGl' || moc === 'gl0') [somDuoc, dung] = [tong > 0, tong === 0]
              else if (moc === 'gl9e15') [somDuoc, dung] = [false, false]
              else [somDuoc, dung] = [db > 0 && tong > 0, (db === 0 && da >= 0) || (tong === 0 && db >= 0)]
              const ten = `${kieu}${ngu ? '+ngủ' : ''} ${phien} ${moc} a=${da} b=${db} c=${dc}`
              const loi =
                con1 < 0 || con1 > 300_000 ? 'ngoài [0, đợt]'
                : con1 > luc + (phien === 'may' ? 0 : 2000) + lech ? `dài hơn lúc lưu ${luc}`
                : !somDuoc && con1 < R1 - lech ? `SỚM hơn thật ${R1}`
                : dung && Math.abs(con1 - R1) > lech ? `lệch thật ${R1}`
                : Math.abs(con2 - Math.max(0, con1 - 30_000)) > lech ? `sau nạp đổi giờ làm lệch (${con2})`
                : ''
              if (loi) sai.push(`${ten}: ${loi} (nạp ${con1})`)
            }
  assert.equal(so, 6 * 3 * 8 * 125)
  assert.deepEqual(sai.slice(0, 6), [], `${sai.length} ô lệch`)
})

test('quy tắc thời gian: ô 23 / 23b / 31 — thiếu kl: mơ hồ có sàn 200 s, miễn sàn 202 s; uptime lỗi lúc đặt, đọc được lúc lưu và nạp, giờ tiến 2 h giữa lưu và nạp → 220 s', () => {
  const key = keyCua('groq', 'k1')
  for (const [kdNap, mong] of [[60_000, 200_000], [129_000, 202_000]] as const) {
    const dh = { he: T0, mono: 1000, kd: 31_000 }
    const c = congTran(() => dh.he, () => dh.mono, () => dh.kd)
    c.ghiThuKey(key, 'key_hong')
    ;[dh.he, dh.mono, dh.kd] = [dh.he + 100_000, dh.mono + 100_000, dh.kd + 100_000]
    const luu = JSON.parse(JSON.stringify(c.xuat()))
    delete luu.lanLoi['k:k1'].key_hong.kl
    delete luu.lanLoi['k:k1'].key_hong.gl
    ;[dh.he, dh.kd] = [dh.he + 10_000 + kdNap, kdNap as number]
    const c2 = congTran(() => dh.he, () => 3, () => dh.kd)
    c2.nap(luu)
    assert.equal(c2.tinhTrangKey(key).nghiDen! - dh.he, mong, `nạp ở uptime ${kdNap}`)
  }
  // Ô 31: đồng hồ khởi động lỗi lúc đặt đợt, đọc được về sau.
  const dh = { he: T0, mono: 1000, kd: 4_000_000 }
  let hong = true
  const kd = () => {
    if (hong) throw new Error('x')
    return dh.kd
  }
  const c = congTran(() => dh.he, () => dh.mono, kd)
  c.ghiThuKey(key, 'key_hong')
  hong = false
  ;[dh.he, dh.mono, dh.kd] = [dh.he + 60_000, dh.mono + 60_000, dh.kd + 60_000]
  const luu = JSON.parse(JSON.stringify(c.xuat()))
  ;[dh.he, dh.kd] = [dh.he + 20_000 + 120 * PHUT, dh.kd + 20_000]
  const c2 = congTran(() => dh.he, () => 3, kd)
  c2.nap(luu)
  assert.equal(c2.tinhTrangKey(key).nghiDen! - dh.he, 220_000)
})

test('quy tắc thời gian: kl hỏng nằm trong cửa sổ ε khi đồng hồ trong phiên đi trước uptime (ngủ, bước 1 s), nạp 0,5 s sau khi lưu → không coi là khởi động lại, không gửi sớm', () => {
  const key = keyCua('groq', 'k1')
  for (const pha of [0, 1, 400, 999]) {
    const dh = { he: T0, mono: 1000, kd: 4_000_000 + pha }
    const kd = docKdKieu('giayChan', dh, 0)
    const c = congTran(() => dh.he, () => dh.mono, kd)
    c.ghiThuKey(key, 'key_hong')
    let that = 0
    const mep = 999 - (dh.kd % 1000)
    ;[dh.he, dh.mono, dh.kd, that] = [dh.he + mep, dh.mono + mep, dh.kd + mep, that + mep]
    c.tinhTrangKey(key)
    ;[dh.he, dh.kd, that] = [dh.he + 10_001, dh.kd + 10_001, that + 10_001]
    c.tinhTrangKey(key)
    const luu = JSON.parse(JSON.stringify(c.xuat()))
    const x = luu.lanLoi['k:k1'].key_hong
    // kl hỏng: vượt thời gian cổng đã đếm 1,5 s (trong ε, ngoài phép kiểm chéo không dung sai).
    x.kl = x.kd + (x.dai - x.con) + 1500
    ;[dh.he, dh.kd, that] = [dh.he + 500, dh.kd + 500, that + 500]
    const c2 = congTran(() => dh.he, () => 3, kd)
    c2.nap(luu)
    const con = (c2.tinhTrangKey(key).nghiDen ?? dh.he) - dh.he
    assert.ok(con >= 300_000 - that - 2000, `pha ${pha}: còn ${con}, thật ${300_000 - that}`)
  }
})

test('quy tắc thời gian: B5 — 7 lần khởi động lại máy, mỗi phiên ngủ ~10 s với uptime bước 1 s ở pha xấu: sớm hơn thật dưới 2 s mỗi lần, không dồn', () => {
  const key = keyCua('groq', 'k1')
  for (const pha of [0, 1, 400, 999]) {
    const dh = { he: T0, mono: 1000, kd: 30_000 + pha }
    const kd = docKdKieu('giayChan', dh, 0)
    let c = congTran(() => dh.he, () => dh.mono, kd)
    c.ghiThuKey(key, 'key_hong')
    c.ghiThuKey(key, 'key_hong') // vẫn trong đợt: không tăng bậc
    let that = 0
    for (let i = 1; i <= 7; i++) {
      // Thức tới sát mép giây, xem bảng, ngủ 10,001 s, xem bảng, chạy 2 s, lưu; tắt máy 3 s, máy chạy lại 5,5 s.
      const mep = 999 - (dh.kd % 1000)
      ;[dh.he, dh.mono, dh.kd, that] = [dh.he + mep, dh.mono + mep, dh.kd + mep, that + mep]
      c.tinhTrangKey(key)
      ;[dh.he, dh.kd, that] = [dh.he + 10_001, dh.kd + 10_001, that + 10_001]
      c.tinhTrangKey(key)
      ;[dh.he, dh.mono, dh.kd, that] = [dh.he + 2000, dh.mono + 2000, dh.kd + 2000, that + 2000]
      const luu = JSON.parse(JSON.stringify(c.xuat()))
      ;[dh.he, dh.kd, dh.mono, that] = [dh.he + 3000 + 5500, 5500 + pha, 3, that + 8500]
      c = congTran(() => dh.he, () => dh.mono, kd)
      c.nap(luu)
      const con = (c.tinhTrangKey(key).nghiDen ?? dh.he) - dh.he
      const som = 300_000 - that - con
      assert.ok(som < 2000, `pha ${pha}, lần ${i}: sớm ${som} ms`)
    }
  }
})

test('quy tắc thời gian: đồng hồ khởi động nhảy theo giờ, đặt 401 rồi đồng hồ lùi lại: xuất thẳng hay sau khi xem bảng đều ≤ 300 s, nạp lại cũng vậy', () => {
  const key = keyCua('groq', 'k1')
  for (const xemTruoc of [false, true]) {
    const dh = { he: T0, mono: 1000, kd: 50_000 }
    const c = congTran(() => dh.he, () => dh.mono, () => dh.kd)
    dh.kd += 120 * PHUT
    c.ghiThuKey(key, 'key_hong')
    dh.kd -= 120 * PHUT
    if (xemTruoc) c.tinhTrangKey(key)
    const luu = JSON.parse(JSON.stringify(c.xuat()))
    assert.ok(luu.lanLoi['k:k1'].key_hong.den - dh.he <= 300_000, `xem trước=${xemTruoc}: xuất ${luu.lanLoi['k:k1'].key_hong.den - dh.he} ms`)
    const c2 = congTran(() => dh.he, () => 9, () => dh.kd)
    c2.nap(luu)
    assert.ok(c2.tinhTrangKey(key).nghiDen! - dh.he <= 300_000, `xem trước=${xemTruoc}: nạp lại dài quá đợt`)
  }
})

test('quy tắc thời gian: bản lưu thiếu `con` và thiếu đồng hồ khởi động, giờ lùi 2 h → không dài hơn đợt', () => {
  const key = keyCua('groq', 'k1')
  const c = congTran(() => T0 - 120 * PHUT, () => 1)
  c.nap({ ngay: '2026-12-19', tong: 0, lanLoi: { 'k:k1': { key_hong: { lan: 1, den: T0 + 4 * PHUT, dai: 5 * PHUT, kd: null, g: T0 - PHUT } } } })
  assert.equal(c.tinhTrangKey(key).nghiDen! - (T0 - 120 * PHUT), 5 * PHUT)
})

test('quy tắc thời gian: đợt đã hết còn bậc, lưu, lùi 2 h, nạp, trộn hạn kiểu cũ: không nghỉ lại', () => {
  const key = keyCua('groq', 'k1')
  const dh = { he: T0, mono: 1000, kd: 50_000 }
  const c = congTran(() => dh.he, () => dh.mono, () => dh.kd)
  c.ghiThuKey(key, 'key_hong')
  ;[dh.he, dh.mono, dh.kd] = [dh.he + 6 * PHUT, dh.mono + 6 * PHUT, dh.kd + 6 * PHUT]
  const luu = JSON.parse(JSON.stringify(c.xuat()))
  assert.equal(luu.lanLoi['k:k1'].key_hong.lan, 1)
  dh.he -= 120 * PHUT
  // Thêm hạn kiểu cũ trong `nghi` (bản lưu trộn): chuỗi đã có mốc theo quy tắc mới thì không bị đè.
  const tron = { ...luu, nghi: { 'k:k1': { key_hong: luu.lanLoi['k:k1'].key_hong.den } } }
  for (const ban of [luu, tron]) {
    const c2 = congTran(() => dh.he, () => 3, () => dh.kd)
    c2.nap(JSON.parse(JSON.stringify(ban)))
    assert.equal(c2.tinhTrangKey(key).nghiDen, null, ban === luu ? 'bản lưu thường' : 'bản lưu trộn')
    c2.ghiThuKey(key, 'key_hong')
    assert.equal(c2.tinhTrangKey(key).nghiDen! - dh.he, 10 * PHUT, 'vẫn nhớ bậc')
  }
})

test('lý do tự hết lấy theo hạn THỰC SỰ quyết định: 5xx T+30 s và 429 T+29,5 s (hai thứ tự), hạn bằng nhau; không dung sai 1 s', async () => {
  for (const [h5, h4, luc, mong] of [
    [30_000, 29_500, 29_700, 'nha_5xx'],
    [29_500, 30_000, 29_700, 'nha_429'],
    [30_000, 29_500, 29_000, 'nha_5xx'],
    [29_500, 30_000, 29_000, 'nha_429'],
    [30_000, 30_000, 29_700, 'nha_429'],
    [30_000, 29_999, 29_998, 'nha_5xx']
  ] as const) {
    const dh = { t: T0 }
    const A = await mayGia((_q, r) => traJson(r, 200, choiceOk()))
    const key = keyCua('groq', 'k1')
    const b = await dungCong({ baseUrl: { groq: A.url }, keys: [key], models: [M], now: () => dh.t })
    b.cong.st.nghi[`p:${key.id}|m`] = { nha_5xx: T0 + h5, nha_429: T0 + h4 }
    dh.t = T0 + luc
    const r = await goiCong(b, { body: chat() })
    const loi = JSON.parse(r.body).error
    assert.equal(A.nhan.length, 0)
    assert.deepEqual([loi.code, loi.dat_lai_luc - T0], [mong, Math.max(h5, h4)], `5xx ${h5}, 429 ${h4}, lúc ${luc}`)
  }
})

test('5xx đã cũ, key nghỉ vì giới hạn ngày: báo nha_429, không phải nha_5xx', async () => {
  const dh = { t: T0 }
  const A = await mayGia((_q, r) => traJson(r, 500, { error: 'server error' }))
  const key = { ...keyCua('groq', 'k1'), gioiHanNgay: 1 }
  const b = await dungCong({ baseUrl: { groq: A.url }, keys: [key], models: [M], now: () => dh.t })
  await goiCong(b, { body: chat() })
  dh.t += 31_000
  const r = await goiCong(b, { body: chat() })
  assert.equal(A.nhan.length, 1)
  assert.equal(JSON.parse(r.body).error.code, 'nha_429')
})

test('«Thử key» bị từ chối ghi số lần gửi của nó là lần từ chối mới nhất (moiHon); kết quả thử cũ hơn lần thử đã áp không đổi gì — thử đạt cũ về sau một lần thử 401 mới hơn không gỡ nghỉ, không báo đạt (kiểm mù Duet + Antigravity tại 86ad746)', () => {
  const dh = { t: T0 }
  const c = congTran(() => dh.t)
  const key = keyCua('groq', 'k1')
  const s1 = c.moc()
  const s2 = c.moc()
  assert.equal(c.moiHon(key.id, s1), true, 'phép thử suông: chưa có lần từ chối nào mà đã coi là cũ')
  assert.equal(c.ghiThuKey(key, 'key_hong', s2), true)
  assert.equal(c.moiHon(key.id, s1), false, 'lần «Thử key» bị từ chối không được ghi là lần từ chối mới nhất (lượt bắt đầu trước nó vẫn được dùng chung)')
  assert.equal(c.moiHon(key.id, s2), true)
  // Thử đạt CŨ (s1) về sau lần thử 401 (s2): không gỡ nghỉ, báo không đạt.
  assert.equal(c.ghiThuKey(key, null, s1), false, 'thử đạt cũ về sau lần thử 401 mới hơn vẫn báo đạt')
  assert.ok(c.tinhTrangKey(key).nghiDen !== null, 'thử đạt cũ gỡ nghỉ của lần thử 401 mới hơn')
  // Đối chứng: thử mới hơn đạt → hết nghỉ; lời từ chối cũ (s2) về sau nữa không đặt lại nghỉ.
  assert.equal(c.ghiThuKey(key, null, c.moc()), true)
  assert.equal(c.tinhTrangKey(key).nghiDen, null)
  assert.equal(c.ghiThuKey(key, 'key_hong', s2), false)
  assert.equal(c.tinhTrangKey(key).nghiDen, null, 'lời từ chối của lượt thử cũ đè lần thử đạt mới hơn')
})

test('D3 gọi 402 chỉ nghỉ cặp và giữ bậc sau lưu nạp', async () => {
  const { A, b, tra, dh, key } = await dung([M, 'groq/tot'])
  tra.status = 402
  tra.body = { error: 'insufficient_quota' }
  for (let i = 0; i < 2; i++) {
    const r = await goiCong(b, { body: chat() })
    assert.equal(r.status, 402)
    assert.equal(JSON.parse(r.body).error.code, 'model_402')
    assert.equal(tt(b, key).nghiDen, null)
    assert.equal(tt(b, key).nghiModel, null)
    assert.deepEqual(tt(b, key).nghiModel402, { so: 1, den: T0 + 5 * PHUT })
    if (!i) {
      assert.equal((await goiCong(b, { body: chat('groq/tot') })).status, 200)
      b.cong.nap(JSON.parse(JSON.stringify(b.cong.xuat())))
    }
  }
  assert.equal(A.nhan.length, 2)
  dh.t += 5 * PHUT
  await goiCong(b, { body: chat() })
  assert.deepEqual(tt(b, key).nghiModel402, { so: 1, den: dh.t + 10 * PHUT })
})

test('D3 chuỗi chuyển sang model khác cùng key ngay trong lượt 402', async () => {
  const { A, b, tra } = await dung([M, 'groq/tot'])
  b.chuoi['mac-dinh'] = { dich: [M, 'groq/tot'], nhomDuPhong: null }
  tra.status = 402
  assert.equal((await goiCong(b, { body: chat('chuoi:mac-dinh') })).status, 200)
  assert.deepEqual(A.nhan.map((n) => JSON.parse(n.body).model), ['m', 'tot'])
})

test('D3 hai model 402 chừa lượt cho nhà dự phòng và không khóa lượt sau', async () => {
  const A = await mayGia((_q, r) => traJson(r, 402, { error: 'x' }))
  const B = await mayGia((_q, r) => traJson(r, 200, choiceOk()))
  const dich = [...Array.from({ length: 9 }, (_, i) => `groq/m${i}`), 'nvidia/tot']
  const b = await dungCong({
    baseUrl: { groq: A.url, nvidia: B.url },
    keys: [keyCua('groq', 'a'), keyCua('nvidia', 'b')],
    models: dich,
    chuoi: { c: { dich, nhomDuPhong: ['groq', 'nvidia'] } }
  })
  assert.equal((await goiCong(b, { body: chat('chuoi:c') })).status, 200)
  assert.deepEqual([A.nhan.length, B.nhan.length], [2, 1])
  assert.equal((await goiCong(b, { body: chat('groq/m2') })).status, 402)
  assert.equal(A.nhan.length, 3)
})

test('D3 chỉ key A gặp 402, key B không có cặp nghỉ', async () => {
  const { b, tra, key } = await dung()
  tra.status = 402
  assert.equal((await goiCong(b, { body: chat() })).status, 402)
  const khac = keyCua('groq', 'k2')
  b.keys.push(khac)
  tra.status = 200
  assert.equal((await goiCong(b, { body: chat() })).status, 200)
  assert.equal(tt(b, key).nghiModel402?.so, 1)
  assert.equal(tt(b, khac).nghiModel402, null)
})

test('D2 một key: thử tiếp model tốt sau hai model 402 ngay lượt đầu', async () => {
  const dich = ['groq/a', 'groq/b', 'groq/tot']
  const A = await mayGia((_q, r, n) => JSON.parse(n.body).model === 'tot'
    ? traJson(r, 200, choiceOk()) : traJson(r, 402, { error: 'x' }))
  const b = await dungCong({ baseUrl: { groq: A.url }, keys: [keyCua('groq', 'a')], models: dich,
    chuoi: { c: { dich, nhomDuPhong: ['groq'] } } })
  assert.equal((await goiCong(b, { body: chat('chuoi:c') })).status, 200)
  assert.equal(A.nhan.length, 3)
})

test('D2 thành công song song sau 402: còn hạn nghỉ nhưng không báo đỏ', async () => {
  const { b, key, tra } = await dung()
  tra.status = 402
  assert.equal((await goiCong(b, { body: chat() })).status, 402)
  assert.equal(b.cong.hetMoiModel402(key.id, 'groq'), true)
  assert.equal(b.cong.choModel402(key.id, 'groq'), false, 'đã đỏ thì không đồng thời «chờ thử lại»')
  ;(b.cong as unknown as { quenLoi(id: string, m: string): void }).quenLoi(key.id, 'm')
  assert.equal(b.cong.hetMoiModel402(key.id, 'groq'), false)
  // Vẫn còn hạn nghỉ nên gọi model đó nhận 503: không được tính là «đang dùng được».
  assert.equal(b.cong.choModel402(key.id, 'groq'), true)
})

test('D2 hai model 402 lệch hai phút: hết nghỉ một cặp chưa phải gọi được', async () => {
  const { b, key, tra, dh } = await dung([M, 'groq/n'])
  tra.status = 402
  assert.equal((await goiCong(b, { body: chat() })).status, 402)
  dh.t += 2 * PHUT
  assert.equal((await goiCong(b, { body: chat('groq/n') })).status, 402)
  assert.equal(b.cong.den402(key.id, 'groq'), T0 + 5 * PHUT)
  dh.t += 4 * PHUT
  assert.equal(tt(b, key).nghiModel402?.so, 1)
  assert.equal(b.cong.den402(key.id, 'groq'), null, 'm đã hết nghỉ: thử được ngay, không hẹn giờ của n')
  // Một model đã hết nghỉ nhưng chưa thử lại: chưa đỏ, hiện «chờ thử lại».
  assert.equal(b.cong.hetMoiModel402(key.id, 'groq'), false)
  assert.equal(b.cong.choModel402(key.id, 'groq'), true)
  // Tắt model m: chỉ còn n đang nghỉ, giờ hẹn là của n.
  b.models.delete(M)
  assert.equal(b.cong.den402(key.id, 'groq'), T0 + 7 * PHUT)
})

for (const [ma, status, header] of [['nha_429', 429, { 'Retry-After': '20' }], ['nha_5xx', 503, {}]] as const)
  test(`lỗi tự hết ${status} của nhà dự phòng không bị 402 của model bị hoãn che`, async () => {
    const A = await mayGia((_q, r) => traJson(r, 402, { error: 'x' }))
    const B = await mayGia((_q, r) => traJson(r, status, { error: 'x' }, header))
    const dich = ['groq/a', 'groq/b', 'groq/c', 'openrouter/x']
    const b = await dungCong({ baseUrl: { groq: A.url, openrouter: B.url }, keys: [keyCua('groq', 'a'), keyCua('openrouter', 'o')], models: dich,
      chuoi: { c: { dich, nhomDuPhong: ['groq', 'openrouter'] } } })
    const t = await goiCong(b, { body: chat('chuoi:c') })
    assert.equal(A.nhan.length, 3, 'phép thử suông: model bị hoãn không được gọi sau cùng')
    assert.equal(B.nhan.length, 1)
    assert.equal(maLoiCua(t), ma)
    assert.equal(t.status, ma === 'nha_429' ? 429 : 502)
    // Mã, nhà và giờ đặt lại đều của lượt tự hết, không phải của lượt 402 sau cùng.
    const loi = JSON.parse(t.body).error
    assert.equal(loi.nha, 'openrouter')
    assert.equal(t.headers['x-phien-cache-nha'], 'openrouter')
    if (ma === 'nha_429') {
      assert.equal(t.headers['retry-after'], '20')
      const con = loi.dat_lai_luc - Date.now()
      assert.ok(con > 10_000 && con <= 21_000, `${con} ms`)
    }
  })

// Một key groq: m1 trả 429, m2 trả 401 (khóa cả key). Lượt 429 không được che lỗi cần người sửa.
for (const [ten, them, mong] of [
  ['429 rồi 401 cùng key: báo key hỏng', [], ['key_hong', 502, 'groq']],
  ['429, 401 cùng key rồi 402 key khác: báo 402, không báo 429 của key đã hỏng', ['openrouter/n'], ['model_402', 402, 'openrouter']],
  ['429 của key khác còn tốt vẫn được ưu tiên dù lượt 429 gần hơn thuộc key đã hỏng', ['truoc'], ['nha_429', 429, 'openrouter']]
] as const)
  test(`lỗi tự hết: ${ten}`, async () => {
    const A = await mayGia((_q, r, n) => JSON.parse(n.body).model === 'm1'
      ? traJson(r, 429, { error: 'x' }, { 'Retry-After': '5' }) : traJson(r, 401, { error: 'invalid api key' }))
    const truoc = (them as readonly string[]).includes('truoc')
    const B = await mayGia((_q, r) => truoc ? traJson(r, 429, { error: 'x' }, { 'Retry-After': '20' }) : traJson(r, 402, { error: 'x' }))
    const dich = [...(truoc ? ['openrouter/n'] : []), 'groq/m1', 'groq/m2', ...(!truoc ? (them as readonly string[]) : [])]
    const b = await dungCong({ baseUrl: { groq: A.url, openrouter: B.url }, keys: [keyCua('groq', 'a'), keyCua('openrouter', 'o')], models: dich,
      chuoi: { c: { dich, nhomDuPhong: ['groq', 'openrouter'] } } })
    const t = await goiCong(b, { body: chat('chuoi:c') })
    assert.equal(A.nhan.length, 2, 'phép thử suông: cả hai model của key groq phải được gọi')
    assert.equal(B.nhan.length, them.length ? 1 : 0)
    const loi = JSON.parse(t.body).error
    assert.deepEqual([maLoiCua(t), t.status, loi.nha], [...mong])
    if (mong[0] !== 'nha_429') assert.equal(loi.dat_lai_luc, undefined)
  })
