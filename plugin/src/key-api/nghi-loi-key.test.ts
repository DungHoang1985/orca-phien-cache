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
  assert.deepEqual(c.xuat().lanLoi, { 'k:k1': { key_hong: { lan: 1, den: T0 + 5 * PHUT } } })
  const cu = moiCong()
  cu.nap({ ...luu, lanLoi: undefined, nghi: { 'k:k1': { den: T0 + 24 * 60 * PHUT, ma: 'key_hong' }, 'n:groq:du-an': { den: T0 + 24 * 60 * PHUT, ma: 'nha_429' } } })
  assert.deepEqual(cu.xuat().lanLoi?.['k:k1'], { key_hong: { lan: 1, den: T0 + 60 * PHUT } })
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
  assert.deepEqual(luu.lanLoi['k:k1'], { key_hong: { lan: 2, den: dh.t + 6 * PHUT } })
  const c = congTran(() => dh.t, () => 5)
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
  cap: { lan: 0, den: 0 } as Chuoi,
  cap2: { lan: 0, den: 0 } as Chuoi,
  han5xx: 0,
  han429: 0,
  loi: null as string | null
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
const SU_KIEN_THEM = ['goi200b', 'goi403cap2', 'song200', 'goi5xx', 'goi400'] as const
type SuKien = (typeof SU_KIEN)[number] | (typeof SU_KIEN_THEM)[number]
const M2 = 'groq/m2'
function buocMoHinh(s: MoHinh, x: SuKien, dh: { t: number }) {
  const now = dh.t
  const laM2 = x === 'goi200b' || x === 'goi403cap2'
  const goiDuoc = () => {
    s.k401.lan = s.k402.lan = 0
    ;(laM2 ? s.cap2 : s.cap).lan = 0
    s.loi = null
  }
  if (x === 'quaHan') dh.t = Math.max(hanKey(s), s.cap.den, s.cap2.den, s.han5xx, now) + 1
  else if (x === 'qua121s') dh.t += 121_000
  else if (x === 'thu401' || x === 'thu402') {
    loiXacThuc(x === 'thu401' ? s.k401 : s.k402, now)
    s.loi = x === 'thu401' ? 'key_hong' : 'nha_402'
  } else if (x === 'thuDat') {
    s.k401 = { lan: 0, den: 0 }
    if (s.loi === 'key_hong') s.loi = s.k402.lan || s.k402.den > now ? 'nha_402' : null
  } else if (x === 'song200') goiDuoc()
  else if (x !== 'luu' && Math.max(hanKey(s), laM2 ? s.cap2.den : Math.max(s.cap.den, s.han5xx)) <= now) {
    // Lượt gọi qua cổng: key (hay cặp key/model) đang nghỉ thì không gửi.
    if (x === 'goi200' || x === 'goi200b') goiDuoc()
    else if (x === 'goi5xx') {
      s.han5xx = now + 30_000
      s.loi = 'nha_5xx'
    } else if (x === 'goi400') s.loi = 'yeu_cau_sai'
    else if (x === 'goi429') {
      s.han429 = now + 2 * PHUT
      s.loi = 'nha_429'
    } else {
      loiXacThuc(x === 'goi401' ? s.k401 : x === 'goi402' ? s.k402 : x === 'goi403cap' ? s.cap : s.cap2, now)
      s.loi = x === 'goi402' ? 'nha_402' : x === 'goi401' ? 'key_hong' : 'model_cam'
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
    capSo: cam.length,
    cap: cam.length ? Math.min(...cam) - now : 0
  }
}

const NHA_TRA: Record<string, [number, string]> = {
  goi200: [200, ''],
  goi200b: [200, ''],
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
    return new Cong({ ...CAU_HINH_MAC_DINH, cong: 0 }, nguon, goiRaGia, new BoChe(), () => dh.t, () => {}, undefined, () => dh.t - goc)
  }
  let c = moi()
  const res = { headersSent: false, destroyed: false, writeHead() {}, end() {} }
  const buoc = async (x: SuKien) => {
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
        await chay.catch((e: { ma?: string }) => {
          if (!e.ma) throw e
        })
      }
      buocMoHinh(mau, x, dhMau)
    }
  }
  const quanSat = () => {
    const t = c.tinhTrangKey(key)
    return { con: t.nghiDen ? t.nghiDen - dh.t : 0, nghiVi: t.nghiVi, maLoi: t.maLoi, capSo: t.nghiModel?.so ?? 0, cap: t.nghiModel ? t.nghiModel.den - dh.t : 0 }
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
  const bang: [SuKien[], 'con' | 'cap', number][] = [
    [['goi401', 'quaHan', 'goi401'], 'con', 10 * PHUT],
    [['goi401', 'quaHan', 'goi200', 'goi401'], 'con', 5 * PHUT],
    [['goi402', 'quaHan', 'goi200', 'goi402'], 'con', 5 * PHUT],
    [['goi402', 'quaHan', 'thuDat', 'goi402'], 'con', 10 * PHUT],
    [['goi403cap', 'quaHan', 'thuDat', 'goi403cap'], 'cap', 10 * PHUT],
    [['goi403cap', 'quaHan', 'goi200b', 'goi403cap'], 'cap', 10 * PHUT],
    [['goi429', 'thuDat'], 'con', 2 * PHUT]
  ]
  for (const [ds, truong, cho] of bang) {
    const ra = await chayChuoi(ds)
    assert.equal((ra[ds.length - 1].he as Record<string, number>)[truong], cho, ds.join(' → '))
  }
})

test('mọi chuỗi ≤ 4 sự kiện: cổng khớp mô hình, có hay không có bước lưu → nạp đều như nhau', async () => {
  let so = 0
  const sai: string[] = []
  const tatCa = [...SU_KIEN, ...SU_KIEN_THEM]
  for (const ds of [...moiChuoi(SU_KIEN, 4), ...moiChuoi(tatCa, 3)]) {
    so++
    const ra = await chayChuoi(ds)
    const lech = ra.findIndex((r) => JSON.stringify(r.he) !== JSON.stringify(r.mau))
    if (lech >= 0) sai.push(`${ds.join(' → ')} | bước ${lech + 1}: cổng ${JSON.stringify(ra[lech].he)} ≠ mô hình ${JSON.stringify(ra[lech].mau)}`)
  }
  assert.equal(so, 11 + 11 ** 2 + 11 ** 3 + 11 ** 4 + 16 + 16 ** 2 + 16 ** 3)
  assert.deepEqual(sai.slice(0, 5), [], `${sai.length} chuỗi lệch`)
})

test('401, qua 301 giây, lưu → nạp, «Thử key» đạt: lỗi 401 kế tiếp nghỉ 300 giây, không phải 600', async () => {
  for (const luu of [false, true]) {
    const ds: SuKien[] = ['goi401', 'quaHan', ...(luu ? (['luu'] as const) : []), 'thuDat', 'goi401']
    const ra = await chayChuoi(ds)
    assert.deepEqual(ra[ds.length - 2].he, { con: 0, nghiVi: null, maLoi: null, capSo: 0, cap: 0 }, `lưu=${luu}: thử đạt phải xóa lỗi`)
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
  assert.deepEqual(b[11].he, { con: 0, nghiVi: null, maLoi: 'nha_402', capSo: 0, cap: 0 })
  assert.equal(con(b, 12), 60 * PHUT)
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

test('máy ngủ giữa đợt (đơn điệu đứng yên, giờ hệ thống trôi): vẫn hết nghỉ đúng giờ, lỗi tiếp nghỉ bậc sau', () => {
  const dh = { t: T0 }
  const c = congTran(() => dh.t, () => 1000)
  const key = keyCua('groq', 'k1')
  c.ghiThuKey(key, 'key_hong')
  dh.t += 5 * PHUT - 1
  assert.equal(c.tinhTrangKey(key).nghiDen, T0 + 5 * PHUT)
  dh.t += 1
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
  for (const [status, loi, ma, http] of [[401, 'invalid api key', 'key_hong', 502], [402, 'payment required', 'nha_402', 402]] as const) {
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
