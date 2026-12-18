// Phép thử vòng tiếp (18/12/2026): nợ Duet 2 (key đọc lỗi + xóa lỗi không treo nhận chữ mới), «nhà khác» tự nhập
// (5b: key chỉ đi tới tên miền anh đã xác nhận), nhà có mã tài khoản (Cloudflare), «Thử» trên nhà không có /models.
import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import { baseCua, datNhaKhac, dichNha, kiemBaseKhac, NHA } from './nha-cung-cap'
import { choiceOk, donDep, goiCong, keyGia, mayGia, traJson } from './thu-chung'
import { congHienTai, KHOA_NHA_KHAC, kichHoatKeyApi, tatKeyApi, type TuyChonKeyApi } from './worker-key'

afterEach(async () => {
  await tatKeyApi()
  await donDep()
  datNhaKhac([])
})

const KEY_PANEL = { panel: 'key-api' }
const keyThuong = () => keyGia().slice(0, 32)

type Boc = { secretsGetLoi?: (k: string) => boolean; secretsDeleteLoi?: (k: string) => boolean }

async function dungWorker(host: ReturnType<typeof mockHost>, tc: TuyChonKeyApi = {}, boc: Boc = {}) {
  let p: Promise<void> = Promise.resolve()
  const w = await mountWorker(
    {
      default: (orca: any) => {
        const secrets = {
          get: async (k: string) => {
            if (boc.secretsGetLoi?.(k)) throw new Error('doc_loi')
            return orca.secrets.get(k)
          },
          set: (k: string, v: string) => orca.secrets.set(k, v),
          delete: async (k: string) => {
            if (boc.secretsDeleteLoi?.(k)) throw new Error('xoa_loi')
            return orca.secrets.delete(k)
          }
        }
        const o = { host: orca.host, settings: orca.settings, panels: orca.panels, log: (s: string) => orca.log(s), storage: orca.storage, secrets }
        p = kichHoatKeyApi(o as any, { cong: 0, ghiCred: async () => true, ...tc })
      },
      deactivate: tatKeyApi
    } as any,
    { host }
  )
  await p
  return w
}

const hostMoi = (storage: Record<string, unknown> = {}, secrets: Record<string, string> = {}) =>
  mockHost({
    capabilities: ['storage:own', 'settings:own', 'secrets:own'],
    results: { 'secrets.protection': { status: 'os-keyring' } },
    settings: { taiTinKhuyenMai: false },
    storage: storage as any,
    secrets
  })

// ---------- nợ Duet 2 ----------

test('Duet nợ 2: key đọc lỗi rồi xóa lỗi kéo dài → key chờ xóa, plugin vẫn nhận chữ mới; kho chạy lại thì tự xóa nốt', async () => {
  const id = 'a1a1a1a1a1a1'
  const host = hostMoi({ 'keyApi.keys': [{ id, nha: 'groq', nhan: 'cu', duoi: 'abcd', bat: true, them: 1 }] }, { [`key.${id}`]: keyThuong() })
  let hong = true
  const w = await dungWorker(host, {}, { secretsGetLoi: (k) => hong && k === `key.${id}`, secretsDeleteLoi: (k) => hong && k === `key.${id}` })
  // Đọc lỗi: chưa đủ → chữ mới bị từ chối (đúng như cũ).
  assert.deepEqual(await w.request('model.dat', { dich: 'groq/model-moi-1', bat: true }, KEY_PANEL), { ok: false, ma: 'nap_thieu' })
  // Anh bấm xóa; kho mật khẩu vẫn lỗi.
  assert.deepEqual(await w.request('key.xoa', { id }, KEY_PANEL), { ok: false, ma: 'xoa_loi' })
  // Lệnh kế tiếp: không còn treo.
  assert.deepEqual(await w.request('model.dat', { dich: 'groq/model-moi-2', bat: true }, KEY_PANEL), { ok: true })
  const ds = (await w.request('key.ds', undefined, KEY_PANEL)) as any
  assert.equal(ds.keys.find((k: any) => k.id === id)?.choXoa, true)
  // Key chờ xóa không bao giờ được dùng.
  assert.deepEqual(await w.request('key.thu', { id }, KEY_PANEL), { ok: false, ma: 'khong_co' })
  // Kho chạy lại: lần nạp sau xóa nốt (khởi động lại worker).
  hong = false
  await w.deactivate()
  const w2 = await dungWorker(host)
  const ds2 = (await w2.request('key.ds', undefined, KEY_PANEL)) as any
  assert.equal(ds2.keys.length, 0)
  assert.equal(host.data().secrets[`key.${id}`], undefined)
})

// ---------- 5b: nhà khác ----------

test('5b: URL gốc nhà khác chỉ nhận https + tên miền công khai + /v1', () => {
  const sai: [string, string][] = [
    ['http://api.vidu.com/v1', 'url_khong_https'],
    ['https://127.0.0.1/v1', 'url_ten_mien_sai'],
    ['https://[::1]/v1', 'url_ten_mien_sai'],
    ['https://localhost/v1', 'url_ten_mien_sai'],
    ['https://may.local/v1', 'url_ten_mien_sai'],
    ['https://api.vidu.com/v2', 'url_khong_v1'],
    ['https://api.vidu.com/', 'url_khong_v1'],
    ['https://api.vidu.com:8443/v1', 'url_sai'],
    ['https://api.vidu.com/v1?x=1', 'url_sai'],
    ['https://u:p@api.vidu.com/v1', 'url_sai'],
    ['ftp://api.vidu.com/v1', 'url_khong_https']
  ]
  for (const [u, ma] of sai) assert.deepEqual(kiemBaseKhac(u), { ok: false, ma }, u)
  assert.deepEqual(kiemBaseKhac('https://API.Vidu.com/openai/v1/'), { ok: true, url: 'https://api.vidu.com/openai/v1', host: 'api.vidu.com' })
  // `..` được URL chuẩn hóa trước khi kiểm: URL lưu là bản đã chuẩn hóa (đúng chỗ key sẽ đi tới).
  assert.deepEqual(kiemBaseKhac('https://api.vidu.com/a/../v1'), { ok: true, url: 'https://api.vidu.com/v1', host: 'api.vidu.com' })
})

test('5b: nhà khác CHƯA xác nhận: cổng và «Thử» không gửi key (máy giả nhận 0), không có trong đích gọi ra; xác nhận rồi mới gửi', async () => {
  const A = await mayGia((q, r) => (q.url?.endsWith('/models') ? traJson(r, 200, { data: [] }) : traJson(r, 200, choiceOk())))
  const host = hostMoi()
  const id = 'khac-api-vidu-com'
  const w = await dungWorker(host, { cfg: { baseUrl: { [id]: A.url } }, dichThem: [A.url] })
  assert.deepEqual(await w.request('nha.them', { ten: 'Vidu', baseUrl: 'https://api.vidu.com/v1', linkKey: 'https://vidu.com/keys' }, KEY_PANEL), { ok: true })
  const nha = ((await w.request('chuoi.ds', undefined, KEY_PANEL)) as any).nha.find((n: any) => n.id === id)
  assert.equal(nha.host, 'api.vidu.com')
  assert.equal(nha.daXacNhan, false)
  // Cấu hình nhà ở storage, không có key.
  assert.equal((host.data().storage as any)[KHOA_NHA_KHAC][0].baseUrl, 'https://api.vidu.com/v1')
  assert.equal(dichNha().includes('https://api.vidu.com/v1'), false)
  const K = keyThuong()
  assert.deepEqual(await w.request('key.them', { nha: id, nhan: 'v', khoa: K }, KEY_PANEL), { ok: true })
  assert.equal(JSON.stringify(host.data().storage).includes(K), false)
  const kid = ((await w.request('key.ds', undefined, KEY_PANEL)) as any).keys[0].id
  assert.deepEqual(await w.request('key.thu', { id: kid }, KEY_PANEL), { ok: false, ma: 'nha_chua_xac_nhan' })
  assert.deepEqual(await w.request('model.dat', { dich: `${id}/m`, bat: true }, KEY_PANEL), { ok: true })
  await w.request('cong.doiToken', undefined, KEY_PANEL)
  const token = { gia: host.data().secrets['cong.token'] as string }
  const body = { model: `${id}/m`, messages: [{ role: 'user', content: 'x' }] }
  const t1 = await goiCong({ port: congHienTai()!.diaChi!.port, token }, { body })
  assert.notEqual(t1.status, 200)
  assert.equal(A.nhan.length, 0, 'chưa xác nhận mà máy nhận yêu cầu')
  // Xóa nhà khi còn key: không cho.
  assert.deepEqual(await w.request('nha.xoa', { id }, KEY_PANEL), { ok: false, ma: 'nha_con_key' })
  // Xác nhận → gửi.
  assert.deepEqual(await w.request('nha.xacNhan', { id }, KEY_PANEL), { ok: true })
  assert.equal(dichNha().includes('https://api.vidu.com/v1'), true)
  const t2 = await goiCong({ port: congHienTai()!.diaChi!.port, token }, { body })
  assert.equal(t2.status, 200)
  assert.equal(A.nhan.length, 1)
  assert.equal(A.nhan[0].headers.authorization, `Bearer ${K}`)
  // Nhà tự nhập: không biết điểm nào của nó cần xác thực (/models có thể mở cho mọi ai) → «chưa kiểm được», không gửi key.
  assert.deepEqual(await w.request('key.thu', { id: kid }, KEY_PANEL), { ok: false, ma: 'thu_chua_kiem_duoc' })
  assert.equal(A.nhan.length, 1, '«Thử» đã gửi key tới nhà tự nhập')
})

test('SambaNova: /models trả 200 cả khi không key (đo 18/12/2026) → «Thử» báo chưa kiểm được, không gửi key', async () => {
  const A = await mayGia((_q, r) => traJson(r, 200, { data: [] }))
  const host = hostMoi()
  const w = await dungWorker(host, { cfg: { baseUrl: { sambanova: A.url } }, dichThem: [A.url] })
  assert.deepEqual(await w.request('key.them', { nha: 'sambanova', nhan: 's', khoa: keyThuong() }, KEY_PANEL), { ok: true })
  const id = ((await w.request('key.ds', undefined, KEY_PANEL)) as any).keys[0].id
  assert.deepEqual(await w.request('key.thu', { id }, KEY_PANEL), { ok: false, ma: 'thu_chua_kiem_duoc' })
  assert.equal(A.nhan.length, 0)
})

test('5b: nhà khác qua khởi động lại giữ trạng thái xác nhận; mục storage sửa tay sai luật bị bỏ (không gửi key tới đó)', async () => {
  const host = hostMoi({
    [KHOA_NHA_KHAC]: [
      { id: 'khac-api-tot-com', ten: 'Tot', baseUrl: 'https://api.tot.com/v1', linkKey: '', daXacNhan: true },
      { id: 'khac-127-0-0-1', ten: 'Xau', baseUrl: 'https://127.0.0.1/v1', linkKey: '', daXacNhan: true },
      { id: 'khac-api-http-com', ten: 'Http', baseUrl: 'http://api.http.com/v1', linkKey: '', daXacNhan: true }
    ]
  })
  const w = await dungWorker(host)
  const ds = ((await w.request('chuoi.ds', undefined, KEY_PANEL)) as any).nha.filter((n: any) => n.tuNhap).map((n: any) => n.id)
  assert.deepEqual(ds, ['khac-api-tot-com'])
  assert.equal(baseCua('khac-127-0-0-1'), null)
  assert.equal(baseCua('khac-api-tot-com'), 'https://api.tot.com/v1')
})

test('5b: tên nhà / URL chứa mảnh key đã lưu bị từ chối', async () => {
  const host = hostMoi()
  const w = await dungWorker(host)
  const K = keyThuong()
  await w.request('key.them', { nha: 'groq', nhan: 'a', khoa: K }, KEY_PANEL)
  assert.deepEqual(await w.request('nha.them', { ten: K.slice(0, 12), baseUrl: 'https://api.vidu.com/v1' }, KEY_PANEL), { ok: false, ma: 'giong_key' })
  assert.deepEqual(await w.request('nha.them', { ten: 'Vidu', baseUrl: `https://api.vidu.com/${K.slice(0, 12)}/v1` }, KEY_PANEL), { ok: false, ma: 'giong_key' })
  assert.equal(JSON.stringify(host.data().storage).includes(K.slice(0, 12)), false)
})

// ---------- 5a: Cloudflare (mã tài khoản) ----------

test('5a: Cloudflare cần Account ID 32 hex; URL gửi có đúng mã đó; key dán vào ô Account ID bị từ chối', async () => {
  const host = hostMoi()
  const w = await dungWorker(host)
  const K = keyThuong()
  assert.deepEqual(await w.request('key.them', { nha: 'cloudflare', nhan: 'cf', khoa: K }, KEY_PANEL), { ok: false, ma: 'tai_khoan_sai' })
  assert.deepEqual(await w.request('key.them', { nha: 'groq', nhan: 'g', khoa: K, taiKhoan: 'a'.repeat(32) }, KEY_PANEL), { ok: false, ma: 'tai_khoan_sai' })
  const tk = '0123456789abcdef0123456789abcdef'
  assert.deepEqual(await w.request('key.them', { nha: 'cloudflare', nhan: 'cf', khoa: K, taiKhoan: tk.toUpperCase() }, KEY_PANEL), { ok: true })
  assert.equal(baseCua('cloudflare', tk), `https://api.cloudflare.com/client/v4/accounts/${tk}/ai/v1`)
  assert.equal(baseCua('cloudflare'), null)
  const hex = '00112233445566778899aabbccddeeff'
  assert.deepEqual(await w.request('key.them', { nha: 'cloudflare', nhan: 'cf2', khoa: hex + 'ZZ', taiKhoan: hex }, KEY_PANEL), { ok: false, ma: 'tai_khoan_giong_key' })
  assert.equal(NHA.mistral.ghiChu?.includes('Không còn miễn phí'), true)
})

test('«Thử» trên nhà trả 404 cho /models → thu_khong_ho_tro (không kết luận key hỏng)', async () => {
  const A = await mayGia((_q, r) => traJson(r, 404, { error: 'not found' }))
  const host = hostMoi()
  const w = await dungWorker(host, { cfg: { baseUrl: { cohere: A.url } }, dichThem: [A.url] })
  await w.request('key.them', { nha: 'cohere', nhan: 'c', khoa: keyThuong() }, KEY_PANEL)
  const id = ((await w.request('key.ds', undefined, KEY_PANEL)) as any).keys[0].id
  assert.deepEqual(await w.request('key.thu', { id }, KEY_PANEL), { ok: false, ma: 'thu_khong_ho_tro' })
})

test('Alibaba (DashScope) dùng key sk-…: lưu được; cùng key đó dưới Groq bị chặn (nhà khác)', async () => {
  const host = hostMoi()
  const w = await dungWorker(host)
  const k = 'sk-' + keyThuong()
  assert.deepEqual(await w.request('key.them', { nha: 'groq', nhan: 'g', khoa: k }, KEY_PANEL), { ok: false, ma: 'key_sk_tron' })
  assert.deepEqual(await w.request('key.them', { nha: 'alibaba', nhan: 'a', khoa: k }, KEY_PANEL), { ok: true })
})

test('5a: baseCua chỉ nhận Account ID đúng mẫu 32 hex (sai mẫu → không gửi key)', () => {
  assert.equal(baseCua('cloudflare', 'khong-phai-hex'), null)
  assert.equal(baseCua('cloudflare', '0123456789abcdef0123456789abcde'), null) // 31 ký tự
  assert.equal(baseCua('cloudflare', '../../evil'), null)
  assert.ok(baseCua('cloudflare', '0123456789abcdef0123456789abcdef'))
})
