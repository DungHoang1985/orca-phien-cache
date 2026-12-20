// Phép thử cho 3 điểm Codex xác nhận hẹp vòng 1 còn CHƯA ĐẠT (PR #6 tại 19b8f799, 17/12/2026):
// NẶNG 1 (key trong trạng thái nghỉ và danh sách gỡ chặn), NẶNG 5 (lần ghi cuối lỗi khi đổi cổng),
// VỪA 6 («Thử» key đang chờ xóa). Đúng các ca bổ sung Codex nêu; viết và chạy TRƯỚC khi sửa (phải trượt).
import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import { cho, choiceOk, donDep, goiCong, maLoiCua, mayGia, traJson } from './thu-chung'
import { congHienTai, kichHoatKeyApi, tatKeyApi, type TuyChonKeyApi } from './worker-key'

afterEach(async () => {
  await tatKeyApi()
  await donDep()
})

const KEY_PANEL = { panel: 'key-api' }

/** Key giả chỉ gồm chữ thường và số (để tên miền `K.com` hợp lệ mà vẫn chứa nguyên key). */
const keyThuong = () => Array.from({ length: 40 }, () => 'abcdefghijklmnopqrstuvwxyz0123456789'[Math.floor(Math.random() * 36)]).join('')

type Boc = { storageSetLoi?: (k: string) => boolean; secretsDeleteLoi?: () => boolean; secretsSetGiu?: (k: string, v: string) => Promise<void> | void }

/** Worker với `orca` bọc: có thể làm hỏng storage.set hay secrets.delete theo ý phép thử. */
async function dungWorker(host: ReturnType<typeof mockHost>, tc: TuyChonKeyApi, boc: Boc = {}) {
  let p: Promise<void> = Promise.resolve()
  let orcaThu: any
  const w = await mountWorker(
    {
      default: (orca: any) => {
        const storage = {
          get: (k: string) => orca.storage.get(k),
          set: async (k: string, v: unknown) => {
            if (boc.storageSetLoi?.(k)) throw new Error('ghi_loi')
            return orca.storage.set(k, v)
          },
          delete: (k: string) => orca.storage.delete(k),
          keys: () => orca.storage.keys(),
          onDidChange: (f: any) => orca.storage.onDidChange(f)
        }
        const secrets = {
          get: (k: string) => orca.secrets.get(k),
          set: async (k: string, v: string) => {
            await boc.secretsSetGiu?.(k, v)
            return orca.secrets.set(k, v)
          },
          delete: async (k: string) => {
            if (boc.secretsDeleteLoi?.()) throw new Error('xoa_loi')
            return orca.secrets.delete(k)
          }
        }
        orcaThu = { host: orca.host, settings: orca.settings, panels: orca.panels, log: (s: string) => orca.log(s), storage, secrets }
        p = kichHoatKeyApi(orcaThu, { cong: 0, ghiCred: async () => true, ...tc })
      },
      deactivate: tatKeyApi
    } as any,
    { host }
  )
  await p
  return { w, orca: orcaThu }
}

const hostMoi = (storage: Record<string, unknown> = {}) =>
  mockHost({
    capabilities: ['storage:own', 'settings:own', 'secrets:own'],
    results: { 'secrets.protection': { status: 'os-keyring' } },
    settings: { taiTinKhuyenMai: false },
    storage: storage as any
  })

async function chuanBi(w: any, host: ReturnType<typeof mockHost>) {
  await w.request('cong.doiToken', undefined, KEY_PANEL)
  return { gia: host.data().secrets['cong.token'] as string }
}

test('NẶNG 1: model groq/K bị 403 (nghỉ cặp key+model), rồi thêm key K: trạng thái lưu (cả qua khởi động lại) và bảng không chứa K', async () => {
  const K = keyThuong()
  const A = await mayGia((_q, r) => traJson(r, 403, { error: { message: 'model not allowed for this tier' } }))
  const host = hostMoi({ 'keyApi.models': { [`groq/${K}`]: true } })
  const tc = { baseThu: { groq: A.url }, dichThem: [A.url] }
  const { w } = await dungWorker(host, tc)
  await w.request('key.them', { nha: 'groq', noiNhan: 'https://api.groq.com', xacNhanKey: 'https://api.groq.com', nhan: 'a', khoa: keyThuong() }, KEY_PANEL)
  const token = await chuanBi(w, host)
  await goiCong({ port: congHienTai()!.diaChi!.port, token }, { body: { model: `groq/${K}`, messages: [{ role: 'user', content: 'x' }] } })
  assert.equal(A.nhan.length, 1)
  // Trạng thái nghỉ và bảng model đã có chữ K: K không được nhận (lần 5), dữ liệu không bị sửa.
  assert.deepEqual(await w.request('key.them', { nha: 'groq', noiNhan: 'https://api.groq.com', xacNhanKey: 'https://api.groq.com', nhan: 'b', khoa: K }, KEY_PANEL), { ok: false, ma: 'key_trung_du_lieu' })
  assert.equal(Object.values(host.data().secrets).includes(K), false)
  await w.deactivate()
  const { w: w2 } = await dungWorker(host, tc)
  assert.equal(JSON.stringify(await w2.request('key.ds', undefined, KEY_PANEL)).includes(K.slice(-4)), false)
  await w2.deactivate()
})

test('NẶNG 1: gỡ chặn K.com trước khi lưu key K: km.ds và storage không chứa K', async () => {
  const K = keyThuong()
  const host = hostMoi()
  const { w } = await dungWorker(host, {})
  assert.equal((await w.request('km.goChan', { domain: `${K}.com` }, KEY_PANEL)).ok, true)
  assert.deepEqual(await w.request('key.them', { nha: 'groq', noiNhan: 'https://api.groq.com', xacNhanKey: 'https://api.groq.com', nhan: 'a', khoa: K }, KEY_PANEL), { ok: false, ma: 'key_trung_du_lieu' })
  assert.equal(Object.values(host.data().secrets).includes(K), false)
})

test('NẶNG 5: lần ghi cuối khi đổi cổng bị lỗi: cổng mới vẫn giữ lượt đã trừ (ngân sách tổng 1 → het_ngan_sach, máy giả nhận 1)', async () => {
  const A = await mayGia((_q, r) => traJson(r, 200, choiceOk()))
  const host = hostMoi()
  let hong = false
  const { w, orca } = await dungWorker(host, { baseThu: { groq: A.url }, dichThem: [A.url] }, { storageSetLoi: (k) => hong && k === 'keyApi.trangThai' })
  await w.request('key.them', { nha: 'groq', noiNhan: 'https://api.groq.com', xacNhanKey: 'https://api.groq.com', nhan: 'a', khoa: keyThuong() }, KEY_PANEL)
  await w.request('model.dat', { dich: 'groq/m', bat: true }, KEY_PANEL)
  await w.request('cong.nganSach', { key: 10, nha: 10, tong: 1 }, KEY_PANEL)
  const token = await chuanBi(w, host)
  const chat = { model: 'groq/m', messages: [{ role: 'user', content: 'x' }] }
  assert.equal((await goiCong({ port: congHienTai()!.diaChi!.port, token }, { body: chat })).status, 200)
  assert.equal(maLoiCua(await goiCong({ port: congHienTai()!.diaChi!.port, token }, { body: chat })), 'het_ngan_sach')
  hong = true
  const cu = congHienTai()
  await orca.settings.set('congKeyApi', 3200)
  for (let i = 0; i < 50 && (congHienTai() === cu || !congHienTai()?.diaChi); i++) await cho(20)
  hong = false
  const t = await goiCong({ port: congHienTai()!.diaChi!.port, token }, { body: chat })
  assert.equal(maLoiCua(t), 'het_ngan_sach')
  assert.equal(A.nhan.length, 1)
})

test('VỪA 6: secrets.delete lỗi (key chờ xóa): «Thử» bị từ chối, máy giả nhận 0', async () => {
  const A = await mayGia((_q, r) => traJson(r, 200, { data: [] }))
  const host = hostMoi()
  const { w } = await dungWorker(host, { baseThu: { groq: A.url }, dichThem: [A.url] }, { secretsDeleteLoi: () => true })
  await w.request('key.them', { nha: 'groq', noiNhan: 'https://api.groq.com', xacNhanKey: 'https://api.groq.com', nhan: 'a', khoa: keyThuong() }, KEY_PANEL)
  const id = (await w.request('key.ds', undefined, KEY_PANEL)).keys[0].id
  assert.equal((await w.request('key.xoa', { id }, KEY_PANEL)).ma, 'xoa_loi')
  const kq = await w.request('key.thu', { id }, KEY_PANEL)
  assert.equal(kq.ok, false)
  assert.equal(A.nhan.length, 0)
})

test('bảng biết nhà nào có điểm kiểm key: nhà không có thì «Thử key» báo chưa kiểm được', async () => {
  const host = hostMoi()
  const { w } = await dungWorker(host, {})
  await w.request('key.them', { nha: 'groq', noiNhan: 'https://api.groq.com', xacNhanKey: 'https://api.groq.com', nhan: 'a', khoa: keyThuong() }, KEY_PANEL)
  await w.request('key.them', { nha: 'nvidia', noiNhan: 'https://integrate.api.nvidia.com', xacNhanKey: 'https://integrate.api.nvidia.com', nhan: 'b', khoa: keyThuong() }, KEY_PANEL)
  const keys = (await w.request('key.ds', undefined, KEY_PANEL)).keys
  assert.deepEqual(keys.map((k) => [k.nha, k.thuDuoc]), [['groq', true], ['nvidia', false]])
  assert.equal((await w.request('key.thu', { id: keys[1].id }, KEY_PANEL)).ma, 'thu_chua_kiem_duoc')
})

// Codex xác nhận hẹp lần 2 (351ffe13): NẶNG 1 vẫn tái hiện. Gỡ chặn K.com → km.kiem, giữ lần tải đầu →
// thêm key K → cho tải tiếp: km.kiem ghi lại bản danh sách gỡ chặn đọc TRƯỚC khi tải, K lọt vào storage.
test('NẶNG 1 (Codex lần 2): km.kiem đang tải thì thêm key K: storage không chứa K, kể cả sau khi tắt worker', async () => {
  const K = keyThuong()
  const host = hostMoi()
  const fetchGoc = globalThis.fetch
  let tha!: () => void
  const dangGiu = new Promise<void>((r) => (tha = r))
  let daGoi!: () => void
  const daGoiDau = new Promise<void>((r) => (daGoi = r))
  let lan = 0
  globalThis.fetch = (async (_url: string) => {
    if (lan++ === 0) {
      daGoi()
      await Promise.race([dangGiu, cho(2000).then(() => assert.fail('không giữ được secrets.set của A'))])
    }
    return new Response('khong co', { status: 404 })
  }) as typeof fetch
  try {
    const { w, orca } = await dungWorker(host, {})
    assert.equal((await w.request('km.goChan', { domain: `${K}.com` }, KEY_PANEL)).ok, true)
    await orca.settings.set('taiTinKhuyenMai', true)
    await cho(20)
    const kiem = w.request('km.kiem', undefined, KEY_PANEL)
    await daGoiDau
    assert.deepEqual(await w.request('key.them', { nha: 'groq', noiNhan: 'https://api.groq.com', xacNhanKey: 'https://api.groq.com', nhan: 'a', khoa: K }, KEY_PANEL), { ok: false, ma: 'key_trung_du_lieu' })
    tha()
    await kiem
    // Lần kiem không làm mất lần gỡ chặn (không ghi lại bản đọc trước khi tải); K không được nhận.
    assert.deepEqual((host.data().storage['keyApi.km.loc'] as any).goChan, [`${K}.com`])
    assert.equal(Object.values(host.data().secrets).includes(K), false)
    await w.deactivate()
  } finally {
    globalThis.fetch = fetchGoc
  }
})

// Thủy Còi giao thêm (sau phản biện 70a26208). Từ lần 5 (NGUYEN-NHAN-GOC.md): dữ liệu đã lưu có mảnh key thì key
// không được nhận (không dọn dữ liệu sau khi nhận).
test('kho-key: hai key.them đồng thời: nhãn của key A không được lưu kèm mảnh key B thêm xen giữa', async () => {
  const B = keyThuong()
  const A = keyThuong()
  const host = hostMoi()
  let tha!: () => void
  const giu = new Promise<void>((r) => (tha = r))
  let daGiu!: () => void
  const dangGiu = new Promise<void>((r) => (daGiu = r))
  const { w } = await dungWorker(host, {}, { secretsSetGiu: async (_k, v) => {
    if (v === A) {
      daGiu()
      await giu
    }
  } })
  const manh = B.slice(5, 13)
  const pA = w.request('key.them', { nha: 'groq', noiNhan: 'https://api.groq.com', xacNhanKey: 'https://api.groq.com', nhan: `nhan-${manh}`, khoa: A }, KEY_PANEL)
  await Promise.race([dangGiu, cho(2000).then(() => assert.fail('không giữ được secrets.set của A'))])
  // Mã cũ: B chạy xong trong lúc A còn bị giữ. Mã mới: B chờ A trong hàng đợi, nên chỉ chờ tối đa 300 ms rồi thả A.
  const pB = w.request('key.them', { nha: 'groq', noiNhan: 'https://api.groq.com', xacNhanKey: 'https://api.groq.com', nhan: 'b', khoa: B }, KEY_PANEL)
  await Promise.race([pB, cho(300)])
  tha()
  assert.equal((await pA).ok, true)
  // A lưu xong (nhãn có mảnh B, khi ấy B chưa là bí mật) rồi B mới được xét: B không được nhận.
  assert.deepEqual(await pB, { ok: false, ma: 'key_trung_du_lieu' })
  assert.equal(Object.values(host.data().secrets).includes(B), false)
})

test('kho-key: nhãn lưu trước chứa mảnh key viết thường (key có chữ hoa): thêm key bị từ chối, nhãn không bị sửa', async () => {
  const B = 'AbCdEfGh' + keyThuong()
  const manh = B.slice(0, 8).toLowerCase()
  const host = hostMoi()
  const { w } = await dungWorker(host, {})
  assert.equal((await w.request('key.them', { nha: 'groq', noiNhan: 'https://api.groq.com', xacNhanKey: 'https://api.groq.com', nhan: `n-${manh}`, khoa: keyThuong() }, KEY_PANEL)).ok, true)
  assert.deepEqual(await w.request('key.them', { nha: 'groq', noiNhan: 'https://api.groq.com', xacNhanKey: 'https://api.groq.com', nhan: 'b', khoa: B }, KEY_PANEL), { ok: false, ma: 'key_trung_du_lieu' })
  assert.equal(JSON.stringify(host.data().storage).includes(`n-${manh}`), true)
})
