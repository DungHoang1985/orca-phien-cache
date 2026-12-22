// Phân loại lỗi nhà cung cấp: chỉ mã trạng thái và mã có cấu trúc được cho nghỉ cả key; chữ tự do là gợi ý yếu.
import { afterEach, assert, test } from 'orca/testing'
import { isPaymentRequiredError, quyetDinhNghi, type LoiNha } from './loi'
import { dungCong, donDep, goiCong, keyCua, maLoiCua, mayGia, traJson } from './thu-chung'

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
