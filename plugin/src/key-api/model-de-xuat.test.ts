// Danh sách model đề xuất: tên hợp lệ, có nhãn việc, không có tên sai đã biết; làm mặc định khi mới cài; chuỗi anh đã
// sửa không bị ghi đè; nhóm dự phòng TẮT (không tự gửi hội thoại sang nhà khác).
import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import { chuoiViec, dichMacDinh, DS_VIEC, KHOA_PB_MODEL, MODEL_DE_XUAT, PHIEN_BAN_MODEL, TEN_CHUOI_VIEC, TEN_SAI_DA_BIET, tuBat } from './model-de-xuat'
import { datNhaKhac, modelHopLe, MODEL_MOI, NHA, NHA_MAC_DINH, tachDich } from './nha-cung-cap'
import { NHA_CHUOI_MAC_DINH } from './model-de-xuat'
import { choiceOk, donDep, goiCong, keyGia, mayGia, traJson } from './thu-chung'
import { congHienTai, kichHoatKeyApi, tatKeyApi } from './worker-key'

afterEach(async () => {
  await tatKeyApi()
  await donDep()
  // Danh sách nhà tự nhập là biến toàn cục của mô-đun: không để phép thử trước làm «nhà đã nạp» cho phép thử sau (ca p9-8
  // từng lọt vì nhà còn sót từ phép thử trước).
  datNhaKhac([])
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

test('A2 (xác nhận hẹp PR #8): bản cũ chưa có số phiên bản → nâng TRONG BỘ NHỚ, lúc nạp không ghi gì; lưu chuỗi bất kỳ thì chuỗi + phiên bản ghi cùng một lần', async () => {
  const a = await dung({ 'keyApi.chuoi': { 'mac-dinh': { dich: [NEMO], nhomDuPhong: null } } })
  assert.deepEqual((await a.ds()).chuoi['mac-dinh'].dich, dichMacDinh())
  const luu = a.host.data().storage as any
  assert.deepEqual(luu['keyApi.chuoi']['mac-dinh'].dich, [NEMO]) // nạp không ghi (không đè được chuỗi anh vừa lưu)
  assert.equal(luu['keyApi.phienBanChuoi'], undefined)
  assert.deepEqual(await (a.w.request as any)('chuoi.dat', { ten: 'viet-ma', dich: ['groq/openai/gpt-oss-120b'], nhomDuPhong: null }, P), { ok: true })
  const sau = a.host.data().storage as any
  assert.deepEqual(sau['keyApi.chuoi']['mac-dinh'], { dich: dichMacDinh(), nhomDuPhong: null, pb: 2 })
  // Mở lại: đã có phiên bản → không bao giờ nâng nữa.
  await tatKeyApi()
  const b = await dung(JSON.parse(JSON.stringify(sau)))
  assert.deepEqual((await b.ds()).chuoi['mac-dinh'].dich, dichMacDinh())
})

/** Dựng worker mà `storage.get` của các khóa chọn ném lỗi ở những lần đọc chọn (đếm theo khóa, từ 1). */
async function dungLoi(storage: Record<string, unknown>, loi: (k: string, lan: number) => boolean) {
  const host = mockHost({
    capabilities: ['storage:own', 'settings:own', 'secrets:own'],
    results: { 'secrets.protection': { status: 'os-keyring' } },
    settings: { taiTinKhuyenMai: false },
    storage: storage as any
  })
  const dem: Record<string, number> = {}
  let cho: Promise<void> = Promise.resolve()
  const w = await mountWorker(
    {
      default: (orca: any) => {
        const st = orca.storage
        // Đối tượng thường (Proxy vi phạm bất biến khi storage của mockHost bị đóng băng).
        const storage2 = {
          get: async (key: string) => {
            dem[key] = (dem[key] ?? 0) + 1
            if (loi(key, dem[key])) throw new Error('doc_loi')
            return st.get(key)
          },
          set: (k: string, v: unknown) => st.set(k, v),
          delete: (k: string) => st.delete(k),
          keys: () => st.keys()
        }
        const o = { host: orca.host, settings: orca.settings, panels: orca.panels, log: (x: string) => orca.log(x), storage: storage2, secrets: orca.secrets }
        cho = kichHoatKeyApi(o as any, { cong: 0, ghiCred: async () => true })
      },
      deactivate: tatKeyApi
    } as any,
    { host }
  )
  await cho
  return { w, host, dem, ds: async () => (await (w.request as any)('chuoi.ds', undefined, P)) as any }
}

test('A2 (xác nhận hẹp PR #8): đọc chuỗi LỖI lúc nạp → không thay bằng gợi ý, không nâng, không ghi; lệnh sau đọc lại đúng chuỗi anh đã cắt', async () => {
  const luu = { 'keyApi.chuoi': { 'mac-dinh': { dich: [NEMO], nhomDuPhong: null, pb: 2 } } }
  const a = await dungLoi(JSON.parse(JSON.stringify(luu)), (k, lan) => k === 'keyApi.chuoi' && lan === 1)
  const d = await a.ds()
  assert.ok(d.chuoi, JSON.stringify(d))
  assert.deepEqual(d.chuoi['mac-dinh'].dich, [NEMO])
  assert.deepEqual((a.host.data().storage as any)['keyApi.chuoi'], luu['keyApi.chuoi'])
})

test('A2 (xác nhận hẹp PR #8): chuỗi đọc lỗi MÃI lúc nạp → không dựng chuỗi gợi ý thay thế (không tự chuyển hội thoại sang nhà mặc định)', async () => {
  const a = await dungLoi({ 'keyApi.chuoi': { 'mac-dinh': { dich: ['groq/llama-3.3-70b-versatile'], nhomDuPhong: null, pb: 2 } } }, (k) => k === 'keyApi.chuoi')
  const d = await a.ds()
  assert.equal(d.chuoi['mac-dinh'], undefined)
  assert.ok(!JSON.stringify(d.chuoi).includes(dichMacDinh()[0]))
})

test('A2 (xác nhận hẹp PR #8): chuoi.dat / model.dat đọc lại storage trong khóa ghi; đọc lỗi → cau_hinh_doc_loi, KHÔNG ghi đè', async () => {
  const luu = { 'keyApi.chuoi': { 'mac-dinh': { dich: [NEMO], nhomDuPhong: null, pb: 2 }, 'cua-anh': { dich: ['groq/openai/gpt-oss-120b'], nhomDuPhong: null } }, 'keyApi.models': { [NEMO]: true, 'groq/x-cua-anh': false } }
  let hong = false
  const a = await dungLoi(JSON.parse(JSON.stringify(luu)), (k) => hong && (k === 'keyApi.chuoi' || k === 'keyApi.models'))
  hong = true
  assert.deepEqual(await (a.w.request as any)('chuoi.dat', { ten: 'viet-ma', dich: ['groq/openai/gpt-oss-120b'], nhomDuPhong: null }, P), { ok: false, ma: 'cau_hinh_doc_loi' })
  assert.deepEqual(await (a.w.request as any)('model.dat', { dich: 'groq/openai/gpt-oss-120b', bat: true }, P), { ok: false, ma: 'cau_hinh_doc_loi' })
  assert.deepEqual((a.host.data().storage as any)['keyApi.chuoi'], luu['keyApi.chuoi'])
  assert.deepEqual((a.host.data().storage as any)['keyApi.models'], luu['keyApi.models'])
})

test('A2 (xác nhận hẹp PR #8): cấu hình đọc lỗi → không xóa nhà tự nhập (bản trong bộ nhớ có thể thiếu chuỗi đang trỏ tới nhà đó)', async () => {
  const ID = 'khac-api-vidu-com'
  const luu = {
    'keyApi.nhaKhac': [{ id: ID, ten: 'Vidu', baseUrl: 'https://api.vidu.com/v1', linkKey: '', daXacNhan: false }],
    'keyApi.chuoi': { 'mac-dinh': { dich: [`${ID}/m`], nhomDuPhong: null, pb: 2 } }
  }
  const a = await dungLoi(JSON.parse(JSON.stringify(luu)), (k) => k === 'keyApi.chuoi')
  assert.deepEqual(await (a.w.request as any)('nha.xoa', { id: ID }, P), { ok: false, ma: 'cau_hinh_doc_loi' })
  assert.equal((a.host.data().storage as any)['keyApi.nhaKhac'].length, 1)
})

test('lượt 3 (A2): dữ liệu định dạng lượt 1 (dấu rời keyApi.phienBanChuoi = 2, chưa có pb) → GIỮ chuỗi anh đã cắt; lưu chuỗi khác chuyển dấu vào pb cùng lần ghi; mở lại vẫn giữ', async () => {
  const luu1 = { 'keyApi.chuoi': { 'mac-dinh': { dich: [NEMO], nhomDuPhong: null } }, 'keyApi.phienBanChuoi': 2 }
  const a = await dung(JSON.parse(JSON.stringify(luu1)))
  assert.deepEqual((await a.ds()).chuoi['mac-dinh'].dich, [NEMO])
  assert.deepEqual(await (a.w.request as any)('chuoi.dat', { ten: 'viet-ma', dich: ['groq/openai/gpt-oss-120b'], nhomDuPhong: null }, P), { ok: true })
  const sau = a.host.data().storage as any
  assert.deepEqual(sau['keyApi.chuoi']['mac-dinh'], { dich: [NEMO], nhomDuPhong: null, pb: 2 })
  await tatKeyApi()
  // Mở lại (kể cả khi dấu rời đã mất): pb trong chuỗi đủ để không nâng.
  const { 'keyApi.phienBanChuoi': _bo, ...khongDau } = JSON.parse(JSON.stringify(sau))
  void _bo
  const b = await dung(khongDau)
  assert.deepEqual((await b.ds()).chuoi['mac-dinh'].dich, [NEMO])
})

test('lượt 3 (A2): đọc dấu rời lượt 1 LỖI → không nâng (giữ lựa chọn), chuoi.dat từ chối thay vì đoán', async () => {
  const luu1 = { 'keyApi.chuoi': { 'mac-dinh': { dich: [NEMO], nhomDuPhong: null } }, 'keyApi.phienBanChuoi': 2 }
  const a = await dungLoi(JSON.parse(JSON.stringify(luu1)), (k) => k === 'keyApi.phienBanChuoi')
  assert.deepEqual((await a.ds()).chuoi['mac-dinh'].dich, [NEMO])
  assert.deepEqual(await (a.w.request as any)('chuoi.dat', { ten: 'viet-ma', dich: ['groq/openai/gpt-oss-120b'], nhomDuPhong: null }, P), { ok: false, ma: 'cau_hinh_doc_loi' })
  assert.deepEqual((a.host.data().storage as any)['keyApi.chuoi'], luu1['keyApi.chuoi'])
})

test('audit-retry-model (xác nhận hẹp PR #8): đọc danh sách nhà lỗi một lần → model của nhà tự nhập KHÔNG bị lọc; đổi model khác vẫn giữ mục cũ trong storage', async () => {
  const ID = 'khac-api-vidu-com'
  const luu = {
    'keyApi.nhaKhac': [{ id: ID, ten: 'Vidu', baseUrl: 'https://api.vidu.com/v1', linkKey: '', daXacNhan: false }],
    'keyApi.models': { [`${ID}/m`]: true, [NEMO]: true }
  }
  datNhaKhac([])
  const a = await dungLoi(JSON.parse(JSON.stringify(luu)), (k, lan) => k === 'keyApi.nhaKhac' && lan === 1)
  assert.equal((await a.ds()).models.find((m: any) => m.dich === `${ID}/m`)?.bat, true)
  assert.deepEqual(await (a.w.request as any)('model.dat', { dich: NEMO, bat: false }, P), { ok: true })
  const m = (a.host.data().storage as any)['keyApi.models']
  assert.equal(m[`${ID}/m`], true)
  assert.equal(m[NEMO], false)
})

test('VỪA PR #8: đã có cấu hình model → giữ lựa chọn cũ; model đề xuất mới có thể tính phí KHÔNG tự bật', async () => {
  const bat = 'openrouter/z-ai/glm-5.3:free'
  const tat = 'groq/openai/gpt-oss-120b'
  const { ds } = await dung({ 'keyApi.models': { [bat]: true, [tat]: false } })
  const d = await ds()
  assert.equal(d.models.find((m: any) => m.dich === bat).bat, true)
  assert.equal(d.models.find((m: any) => m.dich === tat).bat, false)
  for (const m of MODEL_DE_XUAT.filter((x) => x.coTheTinhPhi)) assert.equal(d.models.find((x: any) => x.dich === m.dich)?.bat, false, m.dich)
})

test('VỪA PR #8: chuỗi trỏ nhà tự nhập chưa nạp được → chuỗi GIỮ nguyên (không bị thay bằng gợi ý OpenRouter)', async () => {
  const { ds } = await dung({ 'keyApi.chuoi': { 'mac-dinh': { dich: ['groq/llama-3.3-70b-versatile', 'khac-api-mat-com/m'], nhomDuPhong: null, pb: 2 } } })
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
  const t = dieuKienModel(NEMO)
  assert.ok(t.includes('TẠM TẮT') && t.includes('400') && t.includes('2026-12-21'), t)
  assert.equal(dieuKienModel('openrouter/z-ai/glm-5.3:free'), '')
})

const NAM_MODEL_LOI = [
  'openrouter/nvidia/nemotron-3-ultra-550b-a55b:free',
  'groq/llama-3.3-70b-versatile',
  'sambanova/GLM-5.3',
  'sambanova/gpt-oss-120b',
  'sambanova/MiniMax-M3.1-Flash'
] as const

test('5 model lỗi (kiểm 21/12/2026) bị tạm tắt mặc định, giữ nguyên cấu hình và không nằm trong chuỗi gợi ý', async () => {
  for (const dich of NAM_MODEL_LOI) {
    const m = MODEL_DE_XUAT.find((x) => x.dich === dich)
    assert.ok(m, `mất cấu hình model: ${dich}`)
    assert.equal(m!.tamTat, true, `thiếu cờ tamTat: ${dich}`)
    assert.equal(tuBat(m!), false, `tuBat vẫn bật: ${dich}`)
    assert.ok(m!.dieuKien && m!.kiemNgay, `thiếu lý do/ngày kiểm: ${dich}`)
    assert.equal(dichMacDinh().includes(dich), false, `còn trong dichMacDinh: ${dich}`)
    for (const v of DS_VIEC) assert.equal(chuoiViec(v).includes(dich), false, `còn trong chuoiViec(${v}): ${dich}`)
  }
  const { ds } = await dung()
  const d = await ds()
  for (const dich of NAM_MODEL_LOI) {
    const m = d.models.find((x: any) => x.dich === dich)
    assert.ok(m, `không còn trong chuoi.ds().models: ${dich}`)
    assert.equal(m.bat, false, `model lỗi đang bật mặc định: ${dich}`)
  }
  // Model sống cùng nhà vẫn bật mặc định.
  for (const song of ['openrouter/z-ai/glm-5.3:free', 'groq/qwen/qwen3.8-27b', 'sambanova/gemma-4-31B-it']) {
    assert.equal(d.models.find((x: any) => x.dich === song)?.bat, true, `model sống bị tắt nhầm: ${song}`)
  }
})

test('cổng Key API không chọn 5 model lỗi (GET /v1/models, gọi trực tiếp 400, chuỗi bỏ qua; vẫn bật lại tay được)', async () => {
  const daGoi: string[] = []
  const A = await mayGia((_q, r, n) => {
    try {
      const b = JSON.parse(n.body)
      if (typeof b.model === 'string') daGoi.push(b.model)
    } catch {}
    traJson(r, 200, choiceOk())
  })
  const kOr = 'sk-or-v1-' + keyGia()
  const kGr = 'gsk_' + keyGia().slice(0, 40)
  const kSn = keyGia().slice(0, 32)
  const host = mockHost({
    capabilities: ['storage:own', 'settings:own', 'secrets:own'],
    results: { 'secrets.protection': { status: 'os-keyring' } },
    settings: { taiTinKhuyenMai: false },
    storage: {
      'keyApi.keys': [
        { id: 'a1a1a1a1a1a1', nha: 'openrouter', nhan: 'or', duoi: kOr.slice(-4), bat: true, them: 1 },
        { id: 'b2b2b2b2b2b2', nha: 'groq', nhan: 'gr', duoi: kGr.slice(-4), bat: true, them: 1 },
        { id: 'c3c3c3c3c3c3', nha: 'sambanova', nhan: 'sn', duoi: kSn.slice(-4), bat: true, them: 1 }
      ]
    } as any,
    secrets: {
      'key.a1a1a1a1a1a1': kOr,
      'ghim.a1a1a1a1a1a1': JSON.stringify({ nha: 'openrouter', goc: 'https://openrouter.ai' }),
      'key.b2b2b2b2b2b2': kGr,
      'ghim.b2b2b2b2b2b2': JSON.stringify({ nha: 'groq', goc: 'https://api.groq.com' }),
      'key.c3c3c3c3c3c3': kSn,
      'ghim.c3c3c3c3c3c3': JSON.stringify({ nha: 'sambanova', goc: 'https://api.sambanova.ai' })
    }
  })
  let cho: Promise<void> = Promise.resolve()
  const w = await mountWorker(
    {
      default: (orca: any) =>
        void (cho = kichHoatKeyApi(orca, {
          cong: 0,
          ghiCred: async () => true,
          baseThu: { openrouter: A.url, groq: A.url, sambanova: A.url },
          dichThem: [A.url]
        })),
      deactivate: tatKeyApi
    } as any,
    { host }
  )
  await cho
  await (w.request as any)('cong.doiToken', undefined, P)
  const token = { gia: host.data().secrets['cong.token'] as string }
  const port = congHienTai()!.diaChi!.port

  // 1. GET /v1/models không liệt kê 5 model lỗi, vẫn liệt kê model sống.
  const dsMod = await goiCong({ port, token }, { method: 'GET', path: '/v1/models' })
  assert.equal(dsMod.status, 200)
  const ids = (JSON.parse(dsMod.body).data as { id: string }[]).map((x) => x.id)
  for (const dich of NAM_MODEL_LOI) assert.equal(ids.includes(dich), false, `/v1/models còn ${dich}`)
  assert.ok(ids.includes('openrouter/z-ai/glm-5.3:free'))
  assert.ok(ids.includes('sambanova/gemma-4-31B-it'))

  // 2. Gọi trực tiếp từng model lỗi → 400 model_khong_ro, 0 yêu cầu gửi ra ngoài.
  for (const dich of NAM_MODEL_LOI) {
    const r = await goiCong({ port, token }, { body: { model: dich, messages: [{ role: 'user', content: 'hi' }] } })
    assert.equal(r.status, 400, dich)
    assert.equal(JSON.parse(r.body).error?.code, 'model_khong_ro', dich)
  }
  assert.equal(daGoi.length, 0)

  // 3. Gọi qua chuoi:mac-dinh → bỏ qua nemotron-3-ultra, gọi model sống đứng đầu.
  const rMacDinh = await goiCong({ port, token }, { body: { model: 'chuoi:mac-dinh', messages: [{ role: 'user', content: 'hi' }] } })
  assert.equal(rMacDinh.status, 200)
  assert.deepEqual(daGoi, ['z-ai/glm-5.3:free'])

  // 4. Chuỗi có chứa model tắt đứng trước model sống → bỏ qua model tắt, chọn đúng model sống.
  assert.deepEqual(
    await (w.request as any)('chuoi.dat', { ten: 'sn-thu', dich: ['sambanova/GLM-5.3', 'sambanova/gemma-4-31B-it'], nhomDuPhong: null }, P),
    { ok: true }
  )
  const rSn = await goiCong({ port, token }, { body: { model: 'chuoi:sn-thu', messages: [{ role: 'user', content: 'hi' }] } })
  assert.equal(rSn.status, 200)
  assert.deepEqual(daGoi, ['z-ai/glm-5.3:free', 'gemma-4-31B-it'])

  // 5. Không xóa cấu hình: anh vẫn bật lại tay được khi nhà khắc phục.
  assert.deepEqual(await (w.request as any)('model.dat', { dich: 'groq/llama-3.3-70b-versatile', bat: true }, P), { ok: true })
  const rBatLai = await goiCong({ port, token }, { body: { model: 'groq/llama-3.3-70b-versatile', messages: [{ role: 'user', content: 'hi' }] } })
  assert.equal(rBatLai.status, 200)
  assert.equal(daGoi.at(-1), 'llama-3.3-70b-versatile')
})

test('máy đã cài (NẶNG Duet PR #23): đã lưu 5 model lỗi = true và chuỗi cũ (gồm dự phòng) → chuyển đổi một lần tắt cả 5; bật lại tay giữ qua khởi động lại', async () => {
  const daGoi: string[] = []
  const A = await mayGia((_q, r, n) => {
    try {
      const b = JSON.parse(n.body)
      if (typeof b.model === 'string') daGoi.push(b.model)
    } catch {}
    traJson(r, 200, choiceOk())
  })
  const kOr = 'sk-or-v1-' + keyGia()
  const kGr = 'gsk_' + keyGia().slice(0, 40)
  const kSn = keyGia().slice(0, 32)
  const modelsCu: Record<string, boolean> = {
    ...Object.fromEntries(NAM_MODEL_LOI.map((d) => [d, true])),
    'openrouter/z-ai/glm-5.3:free': true,
    'groq/qwen/qwen3.8-27b': true,
    'sambanova/gemma-4-31B-it': true,
    'cohere/command-a-plus-05-2026': false
  }
  const chuoiCu = {
    'mac-dinh': { dich: ['openrouter/nvidia/nemotron-3-ultra-550b-a55b:free', 'openrouter/z-ai/glm-5.3:free'], nhomDuPhong: null, pb: 2 },
    'sn-cu': { dich: ['sambanova/GLM-5.3', 'sambanova/gpt-oss-120b', 'sambanova/MiniMax-M3.1-Flash', 'sambanova/gemma-4-31B-it'], nhomDuPhong: null },
    'du-phong-cu': { dich: ['openrouter/nvidia/nemotron-3-ultra-550b-a55b:free', 'groq/llama-3.3-70b-versatile', 'groq/qwen/qwen3.8-27b'], nhomDuPhong: ['groq'] }
  }
  const khoBase = (storage: Record<string, unknown>, secrets: Record<string, string>) =>
    mockHost({
      capabilities: ['storage:own', 'settings:own', 'secrets:own'],
      results: { 'secrets.protection': { status: 'os-keyring' } },
      settings: { taiTinKhuyenMai: false },
      storage: storage as any,
      secrets
    })
  const khoiChay = async (host: ReturnType<typeof mockHost>) => {
    let cho: Promise<void> = Promise.resolve()
    const w = await mountWorker(
      {
        default: (orca: any) =>
          void (cho = kichHoatKeyApi(orca, {
            cong: 0,
            ghiCred: async () => true,
            baseThu: { openrouter: A.url, groq: A.url, sambanova: A.url },
            dichThem: [A.url]
          })),
        deactivate: tatKeyApi
      } as any,
      { host }
    )
    await cho
    return w
  }
  const secrets0: Record<string, string> = {
    'key.a1a1a1a1a1a1': kOr,
    'ghim.a1a1a1a1a1a1': JSON.stringify({ nha: 'openrouter', goc: 'https://openrouter.ai' }),
    'key.b2b2b2b2b2b2': kGr,
    'ghim.b2b2b2b2b2b2': JSON.stringify({ nha: 'groq', goc: 'https://api.groq.com' }),
    'key.c3c3c3c3c3c3': kSn,
    'ghim.c3c3c3c3c3c3': JSON.stringify({ nha: 'sambanova', goc: 'https://api.sambanova.ai' })
  }
  const storage0: Record<string, unknown> = {
    'keyApi.keys': [
      { id: 'a1a1a1a1a1a1', nha: 'openrouter', nhan: 'or', duoi: kOr.slice(-4), bat: true, them: 1 },
      { id: 'b2b2b2b2b2b2', nha: 'groq', nhan: 'gr', duoi: kGr.slice(-4), bat: true, them: 1 },
      { id: 'c3c3c3c3c3c3', nha: 'sambanova', nhan: 'sn', duoi: kSn.slice(-4), bat: true, them: 1 }
    ],
    'keyApi.models': modelsCu,
    'keyApi.chuoi': chuoiCu
  }

  const host1 = khoBase(JSON.parse(JSON.stringify(storage0)), { ...secrets0 })
  const w1 = await khoiChay(host1)
  await (w1.request as any)('cong.doiToken', undefined, P)
  const tok1 = { gia: host1.data().secrets['cong.token'] as string }
  const port1 = congHienTai()!.diaChi!.port

  // 1. Công tắc: 5 model lỗi bị chuyển về false; lựa chọn tắt riêng của anh vẫn giữ.
  const ds1 = (await (w1.request as any)('chuoi.ds', undefined, P)) as any
  for (const dich of NAM_MODEL_LOI) assert.equal(ds1.models.find((m: any) => m.dich === dich)?.bat, false, dich)
  assert.equal(ds1.models.find((m: any) => m.dich === 'cohere/command-a-plus-05-2026')?.bat, false)
  assert.equal(ds1.models.some((m: any) => m.dich === KHOA_PB_MODEL), false, 'không lộ khóa _pb trong danh sách model')

  // 2. /v1/models không liệt kê 5 model lỗi; gọi trực tiếp cả 5 đều 400 model_khong_ro (0 yêu cầu ra ngoài).
  const modRes = await goiCong({ port: port1, token: tok1 }, { method: 'GET', path: '/v1/models' })
  assert.equal(modRes.status, 200)
  const ids = (JSON.parse(modRes.body).data as { id: string }[]).map((x) => x.id)
  for (const dich of NAM_MODEL_LOI) assert.equal(ids.includes(dich), false, `/v1/models còn ${dich}`)
  for (const dich of NAM_MODEL_LOI) {
    const r = await goiCong({ port: port1, token: tok1 }, { body: { model: dich, messages: [{ role: 'user', content: 'hi' }] } })
    assert.equal(r.status, 400, dich)
    assert.equal(JSON.parse(r.body).error?.code, 'model_khong_ro', dich)
  }
  assert.equal(daGoi.length, 0)

  // 3. Chuỗi đã lưu và nhóm dự phòng bỏ qua toàn bộ model bị tắt, chọn model sống.
  for (const [ten, mong] of [
    ['chuoi:mac-dinh', 'z-ai/glm-5.3:free'],
    ['chuoi:sn-cu', 'gemma-4-31B-it'],
    ['chuoi:du-phong-cu', 'qwen/qwen3.8-27b']
  ] as const) {
    const r = await goiCong({ port: port1, token: tok1 }, { body: { model: ten, messages: [{ role: 'user', content: 'hi' }] } })
    assert.equal(r.status, 200, ten)
    assert.equal(daGoi.at(-1), mong, ten)
  }

  // 4. Bật lại tay 1 model → ghi kèm _pb = PHIEN_BAN_MODEL; khởi động lại worker vẫn GIỮ lựa chọn bật tay, 4 model kia vẫn tắt.
  assert.deepEqual(await (w1.request as any)('model.dat', { dich: 'groq/llama-3.3-70b-versatile', bat: true }, P), { ok: true })
  const luuSau = JSON.parse(JSON.stringify(host1.data().storage))
  const secSau: Record<string, string> = Object.fromEntries(
    Object.entries(host1.data().secrets).filter((e): e is [string, string] => typeof e[1] === 'string')
  )
  assert.equal(luuSau['keyApi.models'][KHOA_PB_MODEL], PHIEN_BAN_MODEL)
  await tatKeyApi()

  const host2 = khoBase(luuSau, secSau)
  await khoiChay(host2)
  const tok2 = { gia: host2.data().secrets['cong.token'] as string }
  const port2 = congHienTai()!.diaChi!.port
  const rGiu = await goiCong({ port: port2, token: tok2 }, { body: { model: 'groq/llama-3.3-70b-versatile', messages: [{ role: 'user', content: 'hi' }] } })
  assert.equal(rGiu.status, 200)
  assert.equal(daGoi.at(-1), 'llama-3.3-70b-versatile')
  for (const dich of NAM_MODEL_LOI.filter((x) => x !== 'groq/llama-3.3-70b-versatile')) {
    const r = await goiCong({ port: port2, token: tok2 }, { body: { model: dich, messages: [{ role: 'user', content: 'hi' }] } })
    assert.equal(r.status, 400, `model ${dich} tự bật lại sau khởi động lại`)
  }
})

test('bản ghi _pb 1 vẫn chuyển đổi các model tạm tắt', async () => {
  const cu = Object.fromEntries(NAM_MODEL_LOI.map((dich) => [dich, true]))
  const { ds } = await dung({ 'keyApi.models': { ...cu, _pb: 1 } })
  const { models } = await ds()
  for (const dich of NAM_MODEL_LOI) assert.equal(models.find((m: any) => m.dich === dich)?.bat, false, dich)
})

test('danh sách tamTat phải khớp phiên bản cấu hình model', () => {
  // Giữ mốc cũ và thêm mốc mới khi nâng PHIEN_BAN_MODEL.
  const theoBan: Record<number, readonly string[]> = { 2: NAM_MODEL_LOI }
  const tamTat = MODEL_DE_XUAT.filter((m) => m.tamTat).map((m) => m.dich).sort()
  assert.deepEqual(tamTat, theoBan[PHIEN_BAN_MODEL]?.slice().sort(), 'Đổi tamTat phải nâng PHIEN_BAN_MODEL và ghi danh sách mới')
})
