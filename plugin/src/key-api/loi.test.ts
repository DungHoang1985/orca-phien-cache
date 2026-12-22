// Phân loại lỗi nhà cung cấp: chỉ mã trạng thái và mã có cấu trúc được cho nghỉ cả key; chữ tự do là gợi ý yếu.
import { afterEach, assert, test } from 'orca/testing'
import { CAU_HINH_MAC_DINH } from './cong'
import { isPaymentRequiredError, nuaDemPacificKe, nuaDemUtcKe, parseRetryAfterMs, parseStatedRetryMs, quyetDinhNghi, type LoiNha } from './loi'
import { choiceOk, dungCong, donDep, goiCong, keyCua, maLoiCua, mayGia, traJson } from './thu-chung'

afterEach(donDep)

const loi = (status: number, than: unknown, nha = 'groq'): LoiNha => ({ status, nha, message: (typeof than === 'string' ? than : JSON.stringify(than)).toLowerCase() })
const nghi = (status: number, than: unknown, nha?: string) => {
  const q = quyetDinhNghi(loi(status, than, nha), 0, false)
  return q && `${q.ma}/${q.phamVi}`
}

test('chữ vô tình trùng trong thân lỗi 400/5xx không cho nghỉ cả key', () => {
  for (const chu of ['payment required', 'insufficient balance', 'insufficient_quota', 'api_key_invalid', 'api key not valid']) {
    assert.equal(nghi(400, { error: { message: 'tool call failed', failed_generation: chu } }), null, chu)
    assert.equal(nghi(400, { error: { message: `Unexpected text: ${chu}` } }), null, chu)
    assert.equal(nghi(400, `bad request: ${chu}`), null, chu)
    assert.equal(nghi(500, { error: { message: chu, code: chu } }), 'nha_5xx/cap', chu)
    assert.equal(nghi(503, chu), 'nha_5xx/cap', chu)
  }
  // Trường nhắc lại nội dung và thân bị cắt cũng không được tính ở 403/429.
  assert.equal(nghi(429, { error: { message: 'Rate limit', failed_generation: 'insufficient_quota' } }), 'nha_429/capNhom')
  assert.equal(nghi(403, '{"error":{"failed_generation":"invalid api key'), 'key_hong/cap')
})

test('hết tiền thật (mã có cấu trúc) vẫn nghỉ cả key; mã 1113 chỉ của Z.ai', () => {
  assert.equal(nghi(429, { error: { message: 'You exceeded your current quota', type: 'insufficient_quota', code: 'insufficient_quota' } }), 'nha_402/key')
  assert.equal(nghi(403, { error: { message: 'x', code: 'insufficient_user_quota' } }), 'nha_402/key')
  assert.equal(nghi(400, { error: { message: 'x', code: 'billing_hard_limit_reached' } }), 'nha_402/key')
  const zai = { error: { code: '1113', message: 'Insufficient balance or no resource package. Please recharge.' } }
  assert.equal(nghi(429, zai, 'zai'), 'nha_402/key')
  assert.equal(nghi(429, { error: { code: 1113, message: 'x' } }, 'groq'), 'nha_429/capNhom')
  assert.equal(isPaymentRequiredError(loi(402, 'x')), true)
})

test('403/429 chỉ có chữ đòi tiền, không có mã: nghỉ riêng model, không nghỉ cả key', () => {
  for (const st of [403, 429]) assert.equal(nghi(st, { error: { message: 'Insufficient balance' } }), 'nha_402/cap')
})

test('key sai: 400 của Google (mã hoặc đúng câu mở đầu) và 403 nói rõ key sai vẫn nghỉ cả key', () => {
  const google = { error: { code: 400, message: 'x', status: 'INVALID_ARGUMENT', details: [{ reason: 'API_KEY_INVALID' }] } }
  assert.equal(nghi(400, [google], 'google'), 'key_hong/key')
  assert.equal(nghi(400, { error: { message: 'API key not valid. Please pass a valid API key.' } }, 'google'), 'key_hong/key')
  assert.equal(nghi(403, { error: 'Invalid API key' }), 'key_hong/key')
  assert.equal(nghi(403, { error: { code: 'invalid_api_key', message: 'x' } }), 'key_hong/key')
})

test('qua cổng thật: 400 nhắc lại chữ «payment required» trả yeu_cau_sai và key không nghỉ; Z.ai 1113 thì key nghỉ', async () => {
  const A = await mayGia((_q, r) => traJson(r, 400, { error: { message: 'x', failed_generation: 'HTTP 402 payment required' } }))
  const Z = await mayGia((_q, r) => traJson(r, 429, { error: { code: '1113', message: 'Please recharge.' } }))
  const g = keyCua('groq', 'a')
  const z = keyCua('zai', 'z')
  const b = await dungCong({ baseUrl: { groq: A.url, zai: Z.url }, keys: [g, z], models: ['groq/m', 'zai/m'] })
  const goi = async (model: string) => maLoiCua(await goiCong(b, { body: { model, messages: [{ role: 'user', content: 'x' }] } }))
  assert.equal(await goi('groq/m'), 'yeu_cau_sai')
  assert.equal(b.cong.tinhTrangKey(g).nghiDen, null)
  assert.equal(await goi('zai/m'), 'nha_402')
  assert.equal(b.cong.tinhTrangKey(z).nghiVi, 'nha_402')
})

// Thân lỗi mẫu theo từng nhà. `mong`: mã/phạm vi nghỉ, `+` là thử ứng viên kế; null: không nghỉ, không thử tiếp.
// Nguồn ghi ở BANG_LOI (loi.ts); dòng «chung» là các hình dạng thân lỗi thường gặp.
const dai = (o: object) => ({ error: { message: 'x', ...o } })
const MAU: [nha: string, http: number, than: unknown, mong: string | null][] = [
  ['alibaba', 400, dai({ code: 'Arrearage', type: 'Arrearage' }), 'nha_402/key+'],
  ['alibaba', 429, dai({ code: 'insufficient_quota', type: 'insufficient_quota', message: 'You exceeded your current quota, please check your plan and billing details.' }), 'nha_429/capNhom+'],
  ['alibaba', 429, dai({ code: 'PrepaidBillOverdue' }), 'nha_402/key+'],
  ['alibaba', 429, dai({ code: 'PostpaidBillOverdue' }), 'nha_402/key+'],
  ['alibaba', 429, dai({ code: 'BudgetLimitExceeded' }), 'nha_402/key+'],
  ['alibaba', 403, dai({ code: 'AllocationQuota.FreeTierOnly' }), 'nha_402/cap+'],
  ['alibaba', 401, dai({ code: 'invalid_api_key' }), 'key_hong/key+'],
  ['sambanova', 429, dai({ code: 'insufficient_quota', message: 'Rate limit exceeded' }), 'nha_429/capNhom+'],
  ['zai', 429, dai({ code: '1113', message: 'Insufficient balance or no resource package. Please recharge.' }), 'nha_402/key+'],
  ['zai', 429, dai({ code: '1302', message: 'Rate limit reached for requests' }), 'nha_429/capNhom+'],
  ['zai', 429, dai({ code: '1316', message: 'Usage limit reached for the past 5 hours. Insufficient balance for extra usage.' }), 'nha_429/capNhom+'],
  ['zai', 429, dai({ code: '1317', message: 'Usage limit reached for the past 7 days. Insufficient balance for extra usage.' }), 'nha_429/capNhom+'],
  ['cloudflare', 429, { errors: [{ code: 3036, message: 'x' }], success: false }, 'nha_429/nhom+'],
  ['cloudflare', 429, { errors: [{ code: 3040, message: 'Capacity temporarily exceeded, please try again.' }] }, 'nha_429/capNhom+'],
  ['cloudflare', 403, { errors: [{ code: 5035, message: 'x' }] }, 'nha_402/cap+'],
  ['cloudflare', 403, { errors: [{ code: 5018, message: 'x' }] }, 'key_hong/cap+'],
  ['openrouter', 403, dai({ code: 403, metadata: { limit_source: 'openrouter_key_limit' } }), 'nha_402/key+'],
  ['openrouter', 403, dai({ code: 403, metadata: { limit_source: 'openrouter_workspace_budget' } }), 'nha_402/key+'],
  ['openrouter', 403, dai({ code: 403, metadata: { limit_source: 'openrouter_guardrail_budget' } }), 'nha_402/key+'],
  ['openrouter', 403, dai({ code: 403, metadata: { reasons: ['x'], flagged_input: 'insufficient balance, invalid api key' } }), 'key_hong/cap+'],
  ['openrouter', 429, dai({ code: 429, message: 'Rate limit exceeded: free-models-per-day' }), 'nha_429/nhom+'],
  ['openrouter', 429, dai({ code: 429, message: 'Provider returned error', metadata: { raw: 'daily limit exceeded, insufficient_quota' } }), 'nha_429/capNhom+'],
  ['google', 429, [dai({ code: 429, status: 'RESOURCE_EXHAUSTED', details: [{ violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier' }] }] })], 'nha_429/capNhom+'],
  ['google', 429, [dai({ code: 429, details: [{ violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier' }, { quotaId: 'GenerateTokensPerDayPerProject' }] }] })], 'nha_429/nhom+'],
  ['google', 429, [dai({ code: 429, status: 'RESOURCE_EXHAUSTED', details: [{ violations: [{ quotaId: 'GenerateRequestsPerMinutePerProjectPerModel-FreeTier' }] }] })], 'nha_429/capNhom+'],
  ['google', 400, [dai({ code: 400, status: 'INVALID_ARGUMENT', details: [{ reason: 'API_KEY_INVALID' }] })], 'key_hong/key'],
  ['groq', 429, dai({ type: 'tokens', code: 'rate_limit_exceeded', message: 'Rate limit reached on tokens per day (TPD): Limit 100000' }), 'nha_429/nhom+'],
  ['groq', 400, dai({ type: 'invalid_request_error', failed_generation: 'insufficient_quota' }), null],
  ['cohere', 429, { message: 'You are past the per minute request limit, please wait and try again later.' }, 'nha_429/capNhom+'],
  ['cohere', 402, { message: 'Please add or update your payment method' }, 'nha_402/cap+'],
  // Đã khớp bảng: câu chữ không đổi được phạm vi hay loại lỗi.
  ['alibaba', 429, dai({ code: 'insufficient_quota', message: 'Daily limit exceeded' }), 'nha_429/capNhom+'],
  ['alibaba', 403, dai({ code: 'AllocationQuota.FreeTierOnly', message: 'Invalid API key' }), 'nha_402/cap+'],
  // 403 mơ hồ (chữ trích dẫn giữa câu) chỉ nghỉ cặp.
  ['openrouter', 403, dai({ message: 'Content flagged: invalid API key' }), 'key_hong/cap+'],
  // Chung: mỗi chỗ đọc mã, mỗi chỗ đọc câu, mỗi mã.
  ['groq', 403, dai({ type: 'insufficient_quota' }), 'nha_402/key+'],
  ['groq', 403, dai({ status: 'insufficient_quota' }), 'nha_402/key+'],
  ['groq', 403, { code: 'insufficient_quota', message: 'x' }, 'nha_402/key+'],
  ['groq', 403, { error: 'Forbidden', code: 'insufficient_quota' }, 'nha_402/key+'],
  ['groq', 429, { error: 'insufficient_quota' }, 'nha_402/key+'],
  ...['insufficient_user_quota', 'insufficient_balance', 'insufficient_credits', 'payment_required', 'billing_hard_limit_reached'].map((code): [string, number, unknown, string] => ['groq', 400, dai({ code }), 'nha_402/key+']),
  ...['invalid_api_key', 'api_key_expired', 'api_key_invalid'].flatMap((code): [string, number, unknown, string][] => [['groq', 403, dai({ code }), 'key_hong/key+'], ['groq', 400, dai({ code }), 'key_hong/key']]),
  ['groq', 403, { message: 'Invalid API key' }, 'key_hong/key+'],
  ['groq', 403, { detail: 'Invalid API key' }, 'key_hong/key+'],
  ['groq', 500, dai({ code: 'insufficient_quota' }), 'nha_5xx/cap+'],
  ['groq', 404, dai({ code: 'model_not_found' }), null]
]
test('bảng thân lỗi mẫu của từng nhà: đúng mã, đúng phạm vi nghỉ, đúng quyền thử ứng viên kế', () => {
  for (const [nha, http, than, mong] of MAU) {
    const q = quyetDinhNghi(loi(http, than, nha), 0, nha === 'google')
    assert.equal(q && `${q.ma}/${q.phamVi}${q.thuTiep ? '+' : ''}`, mong, `${nha} ${http} ${JSON.stringify(than)}`)
  }
  // Hết ngày mà nhà không nêu giờ chờ: nghỉ tới nửa đêm UTC.
  assert.equal(quyetDinhNghi(loi(429, { errors: [{ code: 3036 }] }, 'cloudflare'), 0, false)!.denLuc, nuaDemUtcKe(0))
})

test('giờ chờ viết trong câu chỉ đọc ở câu lỗi của nhà, không đọc trường nhắc lại nội dung', () => {
  assert.equal(parseStatedRetryMs(dai({ message: 'Please try again in 1m26s.' })), 86_000)
  assert.equal(parseStatedRetryMs(dai({ metadata: { raw: 'try again in 5 hours' } })), undefined)
})

const hoi = (model: string) => ({ body: { model, messages: [{ role: 'user', content: 'x' }] } })

test('giờ chờ có cấu trúc: chỉ đọc ở lỗi, gốc và RetryInfo; bỏ giờ không dương; lỗi có trong bảng thì không đọc câu', () => {
  const phanChieu = { failed_generation: { retryAfter: 86_400 }, metadata: { x: { retry_after: 86_400 } } }
  assert.equal(parseStatedRetryMs(dai(phanChieu)), undefined)
  assert.equal(parseStatedRetryMs(dai({ ...phanChieu, retry_after: 7 })), 7_000)
  assert.equal(parseStatedRetryMs({ ...dai(phanChieu), retryAfterSeconds: '8' }), 8_000)
  const google = (retryDelay: string) => [dai({ details: [{ '@type': 'type.googleapis.com/google.rpc.Help', retryDelay: '900s' }, { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay }] })]
  assert.equal(parseStatedRetryMs(google('17s')), 17_000)
  assert.equal(parseStatedRetryMs(google('0s')), undefined)
  assert.equal(parseStatedRetryMs(dai({ message: 'try again in 5 hours' }), false), undefined)
  for (const v of ['0', 'Mon, 01 Jan 2024 00:00:00 GMT', 'x']) assert.equal(parseRetryAfterMs(v, Date.parse('2026-12-23T00:00:00Z')), undefined, v)
  assert.equal(parseRetryAfterMs('20'), 20_000)
})

test('hạn mức qua cổng, hai key cùng dự án: dòng trong bảng và PerModel chỉ chặn đúng model; Cloudflare 3036 chặn cả nhóm tới nửa đêm UTC dù Retry-After bằng 0', async () => {
  const T0 = Date.parse('2026-12-23T10:00:00Z')
  const permodel = [dai({ code: 429, details: [{ violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier' }] }] })]
  for (const [nha, than, conGoiDuoc, den] of [
    ['alibaba', dai({ code: 'insufficient_quota', message: 'Daily limit exceeded, try again in 5 hours' }), true, T0 + 60_000],
    ['google', permodel, true, nuaDemPacificKe(T0)],
    ['cloudflare', { errors: [{ code: 3036, message: 'x', retryAfter: 0 }] }, false, nuaDemUtcKe(T0)]
  ] as const) {
    const A = await mayGia((_q, r, n) => (JSON.parse(n.body).model === 'm2' ? traJson(r, 200, choiceOk()) : traJson(r, 429, than, { 'Retry-After': '0' })))
    const them = { duAn: 'p', ...(nha === 'cloudflare' ? { taiKhoan: 'a'.repeat(32) } : {}) }
    const k1 = keyCua(nha, 'k1', them)
    const b = await dungCong({ baseUrl: { [nha]: A.url }, keys: [k1, keyCua(nha, 'k2', them)], models: [`${nha}/m1`, `${nha}/m2`], now: () => T0 })
    assert.equal(maLoiCua(await goiCong(b, hoi(`${nha}/m1`))), 'nha_429', nha)
    assert.equal(A.nhan.length, 1, `${nha}: key cùng dự án không được gọi lại model đã hết hạn mức`)
    const lai = JSON.parse((await goiCong(b, hoi(`${nha}/m1`))).body).error
    assert.equal(A.nhan.length, 1, `${nha}: yêu cầu kế tiếp vẫn gọi nhà`)
    assert.equal(lai.dat_lai_luc, den, nha)
    assert.equal((await goiCong(b, hoi(`${nha}/m2`))).status, conGoiDuoc ? 200 : 429, nha)
  }
})

test('hạn im SSE mặc định không ngắn hơn hạn 300 giây sẵn có của fetch (lệnh công cụ dài không bị cắt oan)', () => {
  assert.equal(CAU_HINH_MAC_DINH.hanImLangMs, 600_000)
})

test('Alibaba qua cổng: nợ tiền (400 Arrearage) thì nghỉ key và sang nhà kế; vượt tốc độ token thì model khác vẫn gọi được', async () => {
  let than: unknown = dai({ code: 'Arrearage' })
  let http = 400
  const A = await mayGia((_q, r, n) => (JSON.parse(n.body).model === 'm2' ? traJson(r, 200, choiceOk()) : traJson(r, http, than)))
  const G = await mayGia((_q, r) => traJson(r, 200, choiceOk()))
  const a = keyCua('alibaba', 'a')
  const dung = () => dungCong({ baseUrl: { alibaba: A.url, groq: G.url }, keys: [a, keyCua('groq', 'g')], models: ['alibaba/m1', 'alibaba/m2', 'groq/m'], chuoi: { c: { dich: ['alibaba/m1', 'groq/m'], nhomDuPhong: ['alibaba', 'groq'] } } })
  const b = await dung()
  assert.equal((await goiCong(b, hoi('chuoi:c'))).status, 200)
  assert.equal(G.nhan.length, 1)
  assert.equal(b.cong.tinhTrangKey(a).nghiVi, 'nha_402')
  http = 429
  than = dai({ code: 'insufficient_quota' })
  const b2 = await dung()
  assert.equal(maLoiCua(await goiCong(b2, hoi('alibaba/m1'))), 'nha_429')
  assert.equal(b2.cong.tinhTrangKey(a).nghiVi, null)
  assert.equal((await goiCong(b2, hoi('alibaba/m2'))).status, 200)
})

test('hai model bị đòi tiền bằng 429 (không phải 402) cũng chừa lượt cho nhà dự phòng', async () => {
  const A = await mayGia((_q, r) => traJson(r, 429, dai({ message: 'Insufficient balance' })))
  const B = await mayGia((_q, r) => traJson(r, 200, choiceOk()))
  const dich = [...Array.from({ length: 9 }, (_, i) => `groq/m${i}`), 'nvidia/tot']
  const b = await dungCong({ baseUrl: { groq: A.url, nvidia: B.url }, keys: [keyCua('groq', 'a'), keyCua('nvidia', 'b')], models: dich, chuoi: { c: { dich, nhomDuPhong: ['groq', 'nvidia'] } } })
  assert.equal((await goiCong(b, hoi('chuoi:c'))).status, 200)
  assert.deepEqual([A.nhan.length, B.nhan.length], [2, 1])
})
