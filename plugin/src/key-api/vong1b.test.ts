// Phép thử cho 3 điểm Codex xác nhận hẹp vòng 1 còn CHƯA ĐẠT (PR #6 tại 19b8f799, 17/12/2026):
// NẶNG 1 (key trong trạng thái nghỉ và danh sách gỡ chặn), NẶNG 5 (lần ghi cuối lỗi khi đổi cổng),
// VỪA 6 («Thử» key đang chờ xóa). Đúng các ca bổ sung Codex nêu; viết và chạy TRƯỚC khi sửa (phải trượt).
import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import { cho, choiceOk, donDep, goiCong, maLoiCua, mayGia, traJson } from './thu-chung'
import { congHienTai, kichHoatKeyApi, tatKeyApi, type TuyChonKeyApi } from './worker-key'
import { khoJson, khoSach } from './json-thuan'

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
  const tc = { cfg: { baseUrl: { groq: A.url } }, dichThem: [A.url] }
  const { w } = await dungWorker(host, tc)
  await w.request('key.them', { nha: 'groq', nhan: 'a', khoa: keyThuong() }, KEY_PANEL)
  const token = await chuanBi(w, host)
  await goiCong({ port: congHienTai()!.diaChi!.port, token }, { body: { model: `groq/${K}`, messages: [{ role: 'user', content: 'x' }] } })
  assert.equal(A.nhan.length, 1)
  assert.equal((await w.request('key.them', { nha: 'groq', nhan: 'b', khoa: K }, KEY_PANEL)).ok, true)
  const banDangNghi = JSON.stringify(await w.request('key.ds', undefined, KEY_PANEL)) + JSON.stringify(await w.request('cong.trangThai', undefined, KEY_PANEL))
  assert.equal(banDangNghi.includes(K), false)
  // Lớp Cong.locBiMat riêng (storage còn được khoSach lọc lần nữa nên không đủ để kiểm lớp này).
  assert.equal(JSON.stringify(congHienTai()!.xuat()).includes(K), false, 'trạng thái cổng trong bộ nhớ chứa key')
  await w.deactivate()
  assert.equal(JSON.stringify(host.data().storage).includes(K), false, 'trạng thái đã lưu chứa key')
  const { w: w2 } = await dungWorker(host, tc)
  await w2.request('key.ds', undefined, KEY_PANEL)
  await w2.deactivate()
  assert.equal(JSON.stringify(host.data().storage).includes(K), false, 'sau khởi động lại vẫn chứa key')
})

test('NẶNG 1: gỡ chặn K.com trước khi lưu key K: km.ds và storage không chứa K', async () => {
  const K = keyThuong()
  const host = hostMoi()
  const { w } = await dungWorker(host, {})
  assert.equal((await w.request('km.goChan', { domain: `${K}.com` }, KEY_PANEL)).ok, true)
  assert.equal((await w.request('key.them', { nha: 'groq', nhan: 'a', khoa: K }, KEY_PANEL)).ok, true)
  assert.equal(JSON.stringify(await w.request('km.ds', undefined, KEY_PANEL)).includes(K), false)
  assert.equal(JSON.stringify(host.data().storage).includes(K), false)
})

test('NẶNG 5: lần ghi cuối khi đổi cổng bị lỗi: cổng mới vẫn giữ lượt đã trừ (ngân sách tổng 1 → het_ngan_sach, máy giả nhận 1)', async () => {
  const A = await mayGia((_q, r) => traJson(r, 200, choiceOk()))
  const host = hostMoi()
  let hong = false
  const { w, orca } = await dungWorker(host, { cfg: { baseUrl: { groq: A.url } }, dichThem: [A.url] }, { storageSetLoi: (k) => hong && k === 'keyApi.trangThai' })
  await w.request('key.them', { nha: 'groq', nhan: 'a', khoa: keyThuong() }, KEY_PANEL)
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
  const { w } = await dungWorker(host, { cfg: { baseUrl: { groq: A.url } }, dichThem: [A.url] }, { secretsDeleteLoi: () => true })
  await w.request('key.them', { nha: 'groq', nhan: 'a', khoa: keyThuong() }, KEY_PANEL)
  const id = (await w.request('key.ds', undefined, KEY_PANEL)).keys[0].id
  assert.equal((await w.request('key.xoa', { id }, KEY_PANEL)).ma, 'xoa_loi')
  const kq = await w.request('key.thu', { id }, KEY_PANEL)
  assert.equal(kq.ok, false)
  assert.equal(A.nhan.length, 0)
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
      await dangGiu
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
    assert.equal((await w.request('key.them', { nha: 'groq', nhan: 'a', khoa: K }, KEY_PANEL)).ok, true)
    tha()
    await kiem
    assert.equal(JSON.stringify(await w.request('km.ds', undefined, KEY_PANEL)).includes(K), false)
    assert.equal(JSON.stringify(host.data().storage).includes(K), false, 'storage chứa key sau km.kiem')
    await w.deactivate()
    assert.equal(JSON.stringify(host.data().storage).includes(K), false, 'storage chứa key sau khi tắt worker')
  } finally {
    globalThis.fetch = fetchGoc
  }
})

/** Ghi một trạng thái có mảnh K ở mọi chỗ (khóa, giá trị, phần tử mảng, lồng sâu) qua `boc`; trả bản đã lưu. */
async function ghiQua(boc: typeof khoSach, K: string): Promise<string> {
  const m = new Map<string, unknown>()
  const sach = (s: string) => !s.toLowerCase().includes(K.slice(3, 11).toLowerCase())
  const kho = boc({ ...khoJson({ get: async (k: string) => m.get(k), set: async (k: string, v: unknown) => void m.set(k, v) }), keys: async () => [...m.keys()] }, sach)
  await kho.set('keyApi.km.loc', { goChan: [`${K}.com`, 'tot.example'], nghi: { [`cap:groq/${K.toUpperCase()}`]: 1, 'cap:groq/m': 2 }, sau: [{ x: [K] }], tin: [{ id: 't1', tieuDe: `trích ${K}` }, { id: 't2', tieuDe: 'sạch' }], so: 3, rong: null })
  return JSON.stringify(m.get('keyApi.km.loc'))
}

test('khoSach (chặn tổng quát NẶNG 1): mảnh bí mật bị bỏ ở mọi chỗ; chuỗi dính mảnh thành da-che (mục tin giữ đủ trường); bọc không lọc thì trượt', async () => {
  const K = keyThuong()
  const ra = await ghiQua(khoSach, K)
  assert.equal(ra.toLowerCase().includes(K.slice(3, 11)), false)
  assert.deepEqual(JSON.parse(ra), { goChan: ['tot.example'], nghi: { 'cap:groq/m': 2 }, sau: [{ x: [] }], tin: [{ id: 't1', tieuDe: 'da-che' }, { id: 't2', tieuDe: 'sạch' }], so: 3, rong: null })
  // Ca cố ý sai: bọc chỉ chuyển tiếp (không lọc) → bản lưu chứa K.
  const khongLoc = ((kho: any) => kho) as unknown as typeof khoSach
  assert.equal((await ghiQua(khongLoc, K)).includes(K), true)
})

// Thủy Còi giao thêm (sau phản biện 70a26208): kho-key.ts không qua khoSach.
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
  const pA = w.request('key.them', { nha: 'groq', nhan: `nhan-${manh}`, khoa: A }, KEY_PANEL)
  await dangGiu
  // Mã cũ: B chạy xong trong lúc A còn bị giữ. Mã mới: B chờ A trong hàng đợi, nên chỉ chờ tối đa 300 ms rồi thả A.
  const pB = w.request('key.them', { nha: 'groq', nhan: 'b', khoa: B }, KEY_PANEL)
  await Promise.race([pB, cho(300)])
  tha()
  await pA
  assert.equal((await pB).ok, true)
  assert.equal(JSON.stringify(host.data().storage).includes(manh), false, 'keyApi.keys chứa mảnh key B')
  assert.equal(JSON.stringify(await w.request('key.ds', undefined, KEY_PANEL)).includes(manh), false)
})

test('kho-key: nhãn lưu trước chứa mảnh key viết thường (key có chữ hoa): thêm key thì nhãn bị che trong storage', async () => {
  const B = 'AbCdEfGh' + keyThuong()
  const manh = B.slice(0, 8).toLowerCase()
  const host = hostMoi()
  const { w } = await dungWorker(host, {})
  assert.equal((await w.request('key.them', { nha: 'groq', nhan: `n-${manh}`, khoa: keyThuong() }, KEY_PANEL)).ok, true)
  assert.equal((await w.request('key.them', { nha: 'groq', nhan: 'b', khoa: B }, KEY_PANEL)).ok, true)
  assert.equal(JSON.stringify(host.data().storage).toLowerCase().includes(manh), false, 'keyApi.keys chứa mảnh key (khác hoa thường)')
})
