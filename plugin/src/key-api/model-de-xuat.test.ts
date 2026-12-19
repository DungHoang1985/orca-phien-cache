// Danh sách model đề xuất: tên hợp lệ, có nhãn việc, không có tên sai đã biết; làm mặc định khi mới cài; chuỗi anh đã
// sửa không bị ghi đè; nhóm dự phòng TẮT (không tự gửi hội thoại sang nhà khác).
import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import { chuoiViec, dichMacDinh, DS_VIEC, MODEL_DE_XUAT, TEN_CHUOI_VIEC, TEN_SAI_DA_BIET, tuBat } from './model-de-xuat'
import { modelHopLe, MODEL_MOI, NHA, NHA_MAC_DINH, tachDich } from './nha-cung-cap'
import { NHA_CHUOI_MAC_DINH } from './model-de-xuat'
import { donDep } from './thu-chung'
import { kichHoatKeyApi, tatKeyApi } from './worker-key'

afterEach(async () => {
  await tatKeyApi()
  await donDep()
})

const P = { panel: 'key-api' }

async function dung(storage: Record<string, unknown> = {}) {
  const host = mockHost({
    capabilities: ['storage:own', 'settings:own', 'secrets:own'],
    results: { 'secrets.protection': { status: 'os-keyring' } },
    settings: { taiTinKhuyenMai: false },
    storage: storage as any
  })
  let cho: Promise<void> = Promise.resolve()
  const w = await mountWorker({ default: (orca: any) => void (cho = kichHoatKeyApi(orca, { cong: 0, ghiCred: async () => true })), deactivate: tatKeyApi } as any, { host })
  await cho
  return { w, host, ds: async () => (await (w.request as any)('chuoi.ds', undefined, P)) as any }
}

test('mọi model đề xuất: dạng nhà/model hợp lệ, nhà có sẵn, có ít nhất một nhãn việc, không trùng', () => {
  const da = new Set<string>()
  for (const m of MODEL_DE_XUAT) {
    const d = tachDich(m.dich)
    assert.ok(d && modelHopLe(d.model), `tên sai dạng: ${m.dich}`)
    assert.ok(Object.prototype.hasOwnProperty.call(NHA, d!.nha), `nhà không có: ${m.dich}`)
    assert.ok(m.viec.length >= 1 && m.viec.every((v) => DS_VIEC.includes(v)), `thiếu nhãn việc: ${m.dich}`)
    assert.equal(da.has(m.dich), false, `trùng: ${m.dich}`)
    da.add(m.dich)
  }
})

test('không có tên model sai đã biết (Muse 18/12, model OpenRouter đã gỡ) trong đề xuất, model mồi, chuỗi gợi ý', () => {
  const tatCa = [...MODEL_DE_XUAT.map((m) => m.dich), ...Object.entries(MODEL_MOI).flatMap(([n, ds]) => ds.map((x) => `${n}/${x}`)), ...dichMacDinh(), ...DS_VIEC.flatMap(chuoiViec)]
  for (const sai of TEN_SAI_DA_BIET) assert.equal(tatCa.includes(sai), false, `có tên sai: ${sai}`)
})

test('mỗi việc có chuỗi gợi ý ≥ 1 đích, ≤ 12 đích, đúng thứ tự xoay của danh sách', () => {
  const thuTu = MODEL_DE_XUAT.map((m) => m.dich)
  for (const v of DS_VIEC) {
    const c = chuoiViec(v)
    assert.ok(c.length >= 1 && c.length <= 12, v)
    assert.deepEqual(c, [...c].sort((a, b) => thuTu.indexOf(a) - thuTu.indexOf(b)))
    assert.ok(c.every((d) => MODEL_DE_XUAT.find((m) => m.dich === d)!.viec.includes(v)))
  }
  assert.ok(dichMacDinh().length >= 2 && dichMacDinh().length <= 12)
  // Chuỗi mặc định một nhà (anh chốt 17/12/2026), đúng nhà mặc định.
  assert.equal(NHA_CHUOI_MAC_DINH, NHA_MAC_DINH)
  assert.ok(dichMacDinh().every((d) => d.startsWith(`${NHA_MAC_DINH}/`)))
})

test('mới cài: chuoi:mac-dinh và chuỗi theo việc là danh sách đề xuất, model đề xuất đã bật, nhóm dự phòng TẮT', async () => {
  const { ds } = await dung()
  const d = await ds()
  assert.deepEqual(d.chuoi['mac-dinh'].dich, dichMacDinh())
  for (const v of DS_VIEC) assert.deepEqual(d.chuoi[TEN_CHUOI_VIEC[v]].dich, chuoiViec(v))
  for (const c of Object.values(d.chuoi) as any[]) assert.equal(c.nhomDuPhong, null, 'chuỗi gợi ý tự bật gửi sang nhà khác')
  const bat = new Set(d.models.filter((m: any) => m.bat).map((m: any) => m.dich))
  for (const m of MODEL_DE_XUAT.filter(tuBat)) assert.ok(bat.has(m.dich), `model đề xuất chưa bật: ${m.dich}`)
  // Model có thể tính phí (tín dụng một lần, cần thẻ: Cerebras) KHÔNG tự bật (kiểm mù PR #8, VỪA).
  const tinhPhi = MODEL_DE_XUAT.filter((m) => m.coTheTinhPhi)
  assert.ok(tinhPhi.length >= 1 && tinhPhi.every((m) => m.dich.startsWith('cerebras/') && m.dieuKien && m.kiemNgay))
  for (const m of tinhPhi) assert.equal(bat.has(m.dich), false, `model có thể tính phí tự bật: ${m.dich}`)
})

test('anh đã sửa chuỗi mac-dinh / tắt một model đề xuất: giữ nguyên lựa chọn của anh; chuỗi gợi ý còn thiếu thì thêm', async () => {
  const tat = MODEL_DE_XUAT[1].dich
  const { ds } = await dung({
    'keyApi.chuoi': { 'mac-dinh': { dich: ['groq/llama-3.3-70b-versatile'], nhomDuPhong: ['groq'] } },
    'keyApi.models': { 'groq/llama-3.3-70b-versatile': true, [tat]: false }
  })
  const d = await ds()
  assert.deepEqual(d.chuoi['mac-dinh'], { dich: ['groq/llama-3.3-70b-versatile'], nhomDuPhong: ['groq'] })
  assert.deepEqual(d.chuoi['viet-ma'].dich, chuoiViec('ma'))
  assert.equal(d.models.find((m: any) => m.dich === tat).bat, false, 'bật lại model anh đã tắt')
})

test('anh sửa được chuỗi gợi ý trên bảng (chuoi.dat ghi đè)', async () => {
  const { w, ds } = await dung()
  assert.deepEqual(await (w.request as any)('chuoi.dat', { ten: 'viet-ma', dich: ['groq/openai/gpt-oss-120b'], nhomDuPhong: null }, P), { ok: true })
  assert.deepEqual((await ds()).chuoi['viet-ma'].dich, ['groq/openai/gpt-oss-120b'])
})

test('mac-dinh còn đúng bản mặc định cũ (một model nemotron) → nâng lên danh sách đề xuất', async () => {
  const { ds } = await dung({ 'keyApi.chuoi': { 'mac-dinh': { dich: ['openrouter/nvidia/nemotron-3-ultra-550b-a55b:free'], nhomDuPhong: null } } })
  assert.deepEqual((await ds()).chuoi['mac-dinh'].dich, dichMacDinh())
})

// ---------- Kiểm mù PR #8 phần A ----------

const NEMO = 'openrouter/nvidia/nemotron-3-ultra-550b-a55b:free'

test('VỪA PR #8: anh cắt mac-dinh còn đúng một đích trùng bản cũ rồi mở lại → GIỮ (nâng chỉ một lần theo số phiên bản)', async () => {
  const a = await dung()
  assert.deepEqual(await (a.w.request as any)('chuoi.dat', { ten: 'mac-dinh', dich: [NEMO], nhomDuPhong: null }, P), { ok: true })
  const luu = a.host.data().storage
  await tatKeyApi()
  const b = await dung(JSON.parse(JSON.stringify(luu)))
  assert.deepEqual((await b.ds()).chuoi['mac-dinh'].dich, [NEMO])
})

test('VỪA PR #8: bản cũ chưa có số phiên bản → nâng một lần VÀ ghi lại; lần mở sau không nâng nữa', async () => {
  const a = await dung({ 'keyApi.chuoi': { 'mac-dinh': { dich: [NEMO], nhomDuPhong: null } } })
  assert.deepEqual((await a.ds()).chuoi['mac-dinh'].dich, dichMacDinh())
  const luu = a.host.data().storage as any
  assert.equal(luu['keyApi.phienBanChuoi'], 2)
  assert.deepEqual(luu['keyApi.chuoi']['mac-dinh'].dich, dichMacDinh())
})

test('VỪA PR #8: đã có cấu hình model → giữ lựa chọn cũ; model đề xuất mới có thể tính phí KHÔNG tự bật', async () => {
  const tat = 'groq/openai/gpt-oss-120b'
  const { ds } = await dung({ 'keyApi.models': { [NEMO]: true, [tat]: false } })
  const d = await ds()
  assert.equal(d.models.find((m: any) => m.dich === NEMO).bat, true)
  assert.equal(d.models.find((m: any) => m.dich === tat).bat, false)
  for (const m of MODEL_DE_XUAT.filter((x) => x.coTheTinhPhi)) assert.equal(d.models.find((x: any) => x.dich === m.dich)?.bat, false, m.dich)
})

test('VỪA PR #8: chuỗi trỏ nhà tự nhập chưa nạp được → chuỗi GIỮ nguyên (không bị thay bằng gợi ý OpenRouter)', async () => {
  const { ds } = await dung({ 'keyApi.chuoi': { 'mac-dinh': { dich: ['groq/llama-3.3-70b-versatile', 'khac-api-mat-com/m'], nhomDuPhong: null } }, 'keyApi.phienBanChuoi': 2 })
  assert.deepEqual((await ds()).chuoi['mac-dinh'].dich, ['groq/llama-3.3-70b-versatile', 'khac-api-mat-com/m'])
})

test('VỪA PR #8: xóa nhà tự nhập còn nằm trong chuỗi hay model đang bật → nha_con_dung; bỏ khỏi chuỗi và tắt model rồi mới xóa được', async () => {
  const id = 'khac-api-vidu-com'
  const { w } = await dung()
  const r = w.request as any
  assert.deepEqual(await r('nha.them', { ten: 'Vidu', baseUrl: 'https://api.vidu.com/v1' }, P), { ok: true })
  assert.deepEqual(await r('model.dat', { dich: `${id}/m`, bat: true }, P), { ok: true })
  assert.deepEqual(await r('chuoi.dat', { ten: 'mac-dinh', dich: [`${id}/m`, 'groq/llama-3.3-70b-versatile'], nhomDuPhong: null }, P), { ok: true })
  assert.deepEqual(await r('nha.xoa', { id }, P), { ok: false, ma: 'nha_con_dung' })
  assert.deepEqual(await r('chuoi.dat', { ten: 'mac-dinh', dich: ['groq/llama-3.3-70b-versatile'], nhomDuPhong: null }, P), { ok: true })
  assert.deepEqual(await r('nha.xoa', { id }, P), { ok: false, ma: 'nha_con_dung' }) // model còn bật
  assert.deepEqual(await r('model.dat', { dich: `${id}/m`, bat: false }, P), { ok: true })
  assert.deepEqual(await r('nha.xoa', { id }, P), { ok: true })
})

test('VỪA PR #8: bảng hiện điều kiện và ngày kiểm cạnh model có tín dụng có hạn; model không điều kiện thì không thêm chữ', async () => {
  const { dieuKienModel } = await import('./panel')
  const c = dieuKienModel('cerebras/gpt-oss-120b')
  assert.ok(c.includes('CÓ THỂ TÍNH PHÍ') && c.includes('30 ngày') && c.includes('2026-12-18'), c)
  assert.ok(dieuKienModel('cohere/command-a-plus-05-2026').includes('1.000 lượt/tháng'))
  assert.equal(dieuKienModel(NEMO), '')
})
