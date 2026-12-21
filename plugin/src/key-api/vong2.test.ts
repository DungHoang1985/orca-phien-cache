// Phép thử vòng tiếp (18/12/2026): nợ Duet 2 (key đọc lỗi + xóa lỗi không treo nhận chữ mới), «nhà khác» tự nhập
// (5b: key chỉ đi tới tên miền anh đã xác nhận), nhà có mã tài khoản (Cloudflare), «Thử» trên nhà không có /models.
import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import { baseCua, canKiemIp, datNhaKhac, dichNha, kiemBaseKhac, kiemLinkKhac, lyDoKhoaGui, NHA, xetGui } from './nha-cung-cap'
import { dungResponse, laIpCongKhai, LoiGoiRa, lookupCongKhai, taoGoiRa } from './goi-ra'
import { boId, choiceOk, donDep, goiCong, keyGia, mayGia, traJson } from './thu-chung'
import { docGhim } from './kho-key'
import { congHienTai, KHOA_NHA_KHAC, kichHoatKeyApi, tatKeyApi, type TuyChonKeyApi } from './worker-key'

afterEach(async () => {
  await tatKeyApi()
  await donDep()
  datNhaKhac([])
})

const KEY_PANEL = { panel: 'key-api' }
const keyThuong = () => keyGia().slice(0, 32)

type Boc = { secretsGetLoi?: (k: string) => boolean; secretsDeleteLoi?: (k: string) => boolean; secretsSetLoi?: (k: string) => boolean }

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
          set: async (k: string, v: string) => {
            if (boc.secretsSetLoi?.(k)) throw new Error('ghi_loi')
            return orca.secrets.set(k, v)
          },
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
  const w = await dungWorker(host, { baseThu: { [id]: A.url }, dichThem: [A.url] })
  assert.deepEqual(await w.request('nha.them', { ten: 'Vidu', baseUrl: 'https://api.vidu.com/v1', linkKey: 'https://vidu.com/keys' }, KEY_PANEL), { ok: true })
  const nha = ((await w.request('chuoi.ds', undefined, KEY_PANEL)) as any).nha.find((n: any) => n.id === id)
  assert.equal(nha.host, 'api.vidu.com')
  assert.equal(nha.daXacNhan, false)
  // Cấu hình nhà ở storage, không có key.
  assert.equal((host.data().storage as any)[KHOA_NHA_KHAC][0].baseUrl, 'https://api.vidu.com/v1')
  assert.equal(dichNha().includes('https://api.vidu.com/v1'), false)
  const K = keyThuong()
  // Chưa xác nhận: không nhận key (ghim URL chỉ tạo khi nhà đã xác nhận ở kho bí mật).
  assert.deepEqual(await w.request('key.them', { nha: id, nhan: 'v', khoa: K }, KEY_PANEL), { ok: false, ma: 'nha_chua_xac_nhan' })
  // Xác nhận phải gửi lại ĐÚNG URL bảng đang hiện.
  assert.deepEqual(await w.request('nha.xacNhan', { id } as any, KEY_PANEL), { ok: false, ma: 'url_doi_chua_xem' })
  assert.deepEqual(await w.request('nha.xacNhan', { id, url: 'https://api.vidu.com/khac/v1' }, KEY_PANEL), { ok: false, ma: 'url_doi_chua_xem' })
  assert.equal(dichNha().includes('https://api.vidu.com/v1'), false)
  // Xác nhận → ghi ở kho bí mật (không phải cờ storage) → nhận key, gửi.
  assert.deepEqual(await w.request('nha.xacNhan', { id, url: 'https://api.vidu.com/v1' }, KEY_PANEL), { ok: true })
  assert.equal(host.data().secrets[`xacnhan.${id}`], 'https://api.vidu.com/v1')
  assert.equal(dichNha().includes('https://api.vidu.com/v1'), true)
  assert.deepEqual(boId(await w.request('key.them', { nha: id, nhan: 'v', khoa: K, noiNhan: 'https://api.vidu.com', xacNhanKey: 'https://api.vidu.com', urlNhan: 'https://api.vidu.com/v1' }, KEY_PANEL)), { ok: true })
  assert.equal(JSON.stringify(host.data().storage).includes(K), false)
  const kid = ((await w.request('key.ds', undefined, KEY_PANEL)) as any).keys[0].id
  assert.deepEqual(JSON.parse(host.data().secrets[`ghim.${kid}`] as string), { nha: id, url: 'https://api.vidu.com/v1', goc: 'https://api.vidu.com' })
  assert.deepEqual(await w.request('model.dat', { dich: `${id}/m`, bat: true }, KEY_PANEL), { ok: true })
  await w.request('cong.doiToken', undefined, KEY_PANEL)
  const token = { gia: host.data().secrets['cong.token'] as string }
  const body = { model: `${id}/m`, messages: [{ role: 'user', content: 'x' }] }
  // Xóa nhà khi còn key: không cho.
  assert.deepEqual(await w.request('nha.xoa', { id }, KEY_PANEL), { ok: false, ma: 'nha_con_key' })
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
  const w = await dungWorker(host, { baseThu: { sambanova: A.url }, dichThem: [A.url] })
  assert.deepEqual(boId(await w.request('key.them', { nha: 'sambanova', noiNhan: 'https://api.sambanova.ai', xacNhanKey: 'https://api.sambanova.ai', nhan: 's', khoa: keyThuong() }, KEY_PANEL)), { ok: true })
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
  }, { 'xacnhan.khac-api-tot-com': 'https://api.tot.com/v1' })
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
  await w.request('key.them', { nha: 'groq', noiNhan: 'https://api.groq.com', xacNhanKey: 'https://api.groq.com', nhan: 'a', khoa: K }, KEY_PANEL)
  assert.deepEqual(await w.request('nha.them', { ten: K.slice(0, 12), baseUrl: 'https://api.vidu.com/v1' }, KEY_PANEL), { ok: false, ma: 'giong_key' })
  assert.deepEqual(await w.request('nha.them', { ten: 'Vidu', baseUrl: `https://api.vidu.com/${K.slice(0, 12)}/v1` }, KEY_PANEL), { ok: false, ma: 'giong_key' })
  assert.equal(JSON.stringify(host.data().storage).includes(K.slice(0, 12)), false)
})

// ---------- 5a: Cloudflare (mã tài khoản) ----------

test('5a: Cloudflare cần Account ID 32 hex; URL gửi có đúng mã đó; key dán vào ô Account ID bị từ chối', async () => {
  const host = hostMoi()
  const w = await dungWorker(host)
  const K = keyThuong()
  assert.deepEqual(await w.request('key.them', { nha: 'cloudflare', noiNhan: 'https://api.cloudflare.com', xacNhanKey: 'https://api.cloudflare.com', nhan: 'cf', khoa: K }, KEY_PANEL), { ok: false, ma: 'tai_khoan_sai' })
  assert.deepEqual(await w.request('key.them', { nha: 'groq', noiNhan: 'https://api.groq.com', xacNhanKey: 'https://api.groq.com', nhan: 'g', khoa: K, taiKhoan: 'a'.repeat(32) }, KEY_PANEL), { ok: false, ma: 'tai_khoan_sai' })
  const tk = '0123456789abcdef0123456789abcdef'
  assert.deepEqual(boId(await w.request('key.them', { nha: 'cloudflare', noiNhan: 'https://api.cloudflare.com', xacNhanKey: 'https://api.cloudflare.com', nhan: 'cf', khoa: K, taiKhoan: tk.toUpperCase() }, KEY_PANEL)), { ok: true })
  assert.equal(baseCua('cloudflare', tk), `https://api.cloudflare.com/client/v4/accounts/${tk}/ai/v1`)
  assert.equal(baseCua('cloudflare'), null)
  const hex = '00112233445566778899aabbccddeeff'
  assert.deepEqual(await w.request('key.them', { nha: 'cloudflare', noiNhan: 'https://api.cloudflare.com', xacNhanKey: 'https://api.cloudflare.com', nhan: 'cf2', khoa: hex + 'ZZ', taiKhoan: hex }, KEY_PANEL), { ok: false, ma: 'tai_khoan_giong_key' })
  // Nêu theo điều kiện, không khẳng định mọi tài khoản đều phải nạp tiền (kiểm mù Codex PR #17, VỪA).
  assert.ok(NHA.mistral.ghiChu?.includes('402') && /tùy tài khoản/.test(NHA.mistral.ghiChu ?? ''))
  assert.equal(/Không còn miễn phí/.test(NHA.mistral.ghiChu ?? ''), false)
})

test('«Thử» trên nhà trả 404 cho /models → thu_khong_ho_tro (không kết luận key hỏng)', async () => {
  const A = await mayGia((_q, r) => traJson(r, 404, { error: 'not found' }))
  const host = hostMoi()
  const w = await dungWorker(host, { baseThu: { cohere: A.url }, dichThem: [A.url] })
  await w.request('key.them', { nha: 'cohere', noiNhan: 'https://api.cohere.ai', xacNhanKey: 'https://api.cohere.ai', nhan: 'c', khoa: keyThuong() }, KEY_PANEL)
  const id = ((await w.request('key.ds', undefined, KEY_PANEL)) as any).keys[0].id
  assert.deepEqual(await w.request('key.thu', { id }, KEY_PANEL), { ok: false, ma: 'thu_khong_ho_tro' })
})

test('Alibaba (DashScope) dùng key sk-…: lưu được; cùng key đó dưới Groq bị chặn (nhà khác)', async () => {
  const host = hostMoi()
  const w = await dungWorker(host)
  const k = 'sk-' + keyThuong()
  assert.deepEqual(await w.request('key.them', { nha: 'groq', noiNhan: 'https://api.groq.com', xacNhanKey: 'https://api.groq.com', nhan: 'g', khoa: k }, KEY_PANEL), { ok: false, ma: 'key_sk_tron' })
  assert.deepEqual(boId(await w.request('key.them', { nha: 'alibaba', noiNhan: 'https://dashscope-intl.aliyuncs.com', xacNhanKey: 'https://dashscope-intl.aliyuncs.com', nhan: 'a', khoa: k }, KEY_PANEL)), { ok: true })
})

test('5a: baseCua chỉ nhận Account ID đúng mẫu 32 hex (sai mẫu → không gửi key)', () => {
  assert.equal(baseCua('cloudflare', 'khong-phai-hex'), null)
  assert.equal(baseCua('cloudflare', '0123456789abcdef0123456789abcde'), null) // 31 ký tự
  assert.equal(baseCua('cloudflare', '../../evil'), null)
  assert.ok(baseCua('cloudflare', '0123456789abcdef0123456789abcdef'))
})

// ---------- Kiểm mù PR #8, NẶNG: quyền gửi key gắn với URL đã xác nhận, ghim ở KHO BÍ MẬT ----------
// Mô phỏng khôi phục/sửa tay storage (kẻ sửa được storage, không sửa được kho bí mật).

const ID_TOT = 'khac-api-tot-com'
const URL_TOT = 'https://api.tot.com/v1'
const KID = 'b1b1b1b1b1b1'
function hostGhim(o: { nhaKhac?: unknown[]; xacNhan?: string | null; ghim?: unknown; nhaKey?: string; khoa?: string; ghimTho?: string } = {}) {
  const K = o.khoa ?? keyThuong()
  const secrets: Record<string, string> = { [`key.${KID}`]: K }
  if (o.xacNhan !== null) secrets[`xacnhan.${ID_TOT}`] = o.xacNhan ?? URL_TOT
  if (o.ghimTho !== undefined) secrets[`ghim.${KID}`] = o.ghimTho
  else if (o.ghim !== null) secrets[`ghim.${KID}`] = JSON.stringify(o.ghim ?? { nha: ID_TOT, url: URL_TOT, goc: new URL(URL_TOT).origin })
  const host = hostMoi(
    {
      [KHOA_NHA_KHAC]: o.nhaKhac ?? [{ id: ID_TOT, ten: 'Tot', baseUrl: URL_TOT, linkKey: '', daXacNhan: true }],
      'keyApi.keys': [{ id: KID, nha: o.nhaKey ?? ID_TOT, nhan: 't', duoi: K.slice(-4), bat: true, them: 1 }],
      'keyApi.models': { [`${o.nhaKey ?? ID_TOT}/m`]: true }
    },
    secrets
  )
  return { host, K }
}
async function thuGui(o: Parameters<typeof hostGhim>[0], boc: Boc = {}) {
  const A = await mayGia((_q, r) => traJson(r, 200, choiceOk()))
  const { host, K } = hostGhim(o)
  const nha = o?.nhaKey ?? ID_TOT
  const w = await dungWorker(host, { baseThu: { [nha]: A.url }, dichThem: [A.url] }, boc)
  await w.request('cong.doiToken', undefined, KEY_PANEL)
  const token = { gia: host.data().secrets['cong.token'] as string }
  const r = await goiCong({ port: congHienTai()!.diaChi!.port, token }, { body: { model: `${nha}/m`, messages: [{ role: 'user', content: 'x' }] } })
  const dong = ((await w.request('key.ds', undefined, KEY_PANEL)) as any).keys[0]
  const thu = await w.request('key.thu', { id: KID }, KEY_PANEL)
  return { status: r.status, nhan: A.nhan.length, khoaGui: dong.khoaGui, thu, K, A, host, w }
}

test('NẶNG PR #8: đối chứng — URL khớp xác nhận và ghim → gửi được, key tới đúng máy', async () => {
  const kq = await thuGui({})
  assert.equal(kq.status, 200)
  assert.equal(kq.nhan, 1)
  assert.equal(kq.A.nhan[0].headers.authorization, `Bearer ${kq.K}`)
  assert.equal(kq.khoaGui, null)
})

test('NẶNG PR #8: storage đổi ĐƯỜNG DẪN (cùng host, cùng id, cờ daXacNhan true) → không gửi; bảng báo nhà chưa xác nhận', async () => {
  const kq = await thuGui({ nhaKhac: [{ id: ID_TOT, ten: 'Tot', baseUrl: 'https://api.tot.com/khac/v1', linkKey: '', daXacNhan: true }] })
  assert.notEqual(kq.status, 200)
  assert.equal(kq.nhan, 0)
  assert.equal(kq.khoaGui, 'nha_chua_xac_nhan')
  assert.deepEqual(kq.thu, { ok: false, ma: 'nha_chua_xac_nhan' })
  assert.equal(baseCua(ID_TOT), null)
})

test('NẶNG PR #8: storage đổi HOST nhưng giữ id cũ → mục bị bỏ (id phải sinh từ host), không gửi', async () => {
  const kq = await thuGui({ nhaKhac: [{ id: ID_TOT, ten: 'Tot', baseUrl: 'https://api.ke-gian.com/v1', linkKey: '', daXacNhan: true }] })
  assert.equal(kq.nhan, 0)
  assert.notEqual(kq.status, 200)
})

test('NẶNG PR #8: storage có cờ daXacNhan true nhưng kho bí mật KHÔNG có xác nhận → coi như chưa xác nhận, không gửi', async () => {
  const kq = await thuGui({ xacNhan: null })
  assert.equal(kq.nhan, 0)
  assert.equal(kq.khoaGui, 'nha_chua_xac_nhan')
})

test('NẶNG PR #8: anh xác nhận URL mới nhưng key ghim URL cũ → key vẫn không đi tới URL mới (phải lưu lại key)', async () => {
  const moi = 'https://api.tot.com/moi/v1'
  const kq = await thuGui({ nhaKhac: [{ id: ID_TOT, ten: 'Tot', baseUrl: moi, linkKey: '', daXacNhan: true }], xacNhan: moi })
  assert.equal(kq.nhan, 0)
  assert.equal(kq.khoaGui, 'url_doi')
  assert.deepEqual(kq.thu, { ok: false, ma: 'url_doi' })
})

test('NẶNG PR #8: key nhà tự nhập không có ghim (khôi phục kho cũ) → không gửi, không tự ghim', async () => {
  const kq = await thuGui({ ghim: null })
  assert.equal(kq.nhan, 0)
  assert.equal(kq.khoaGui, 'chua_ghim')
  assert.equal(kq.host.data().secrets[`ghim.${KID}`], undefined)
})

test('NẶNG PR #8: storage đổi nhà của key (khac → groq) → ghim lệch nhà, key không đi tới groq', async () => {
  const kq = await thuGui({ nhaKey: 'groq' })
  assert.equal(kq.nhan, 0)
  assert.equal(kq.khoaGui, 'ghim_lech_nha')
})

const keyGroq = () => 'gsk_' + keyThuong().slice(0, 40)

test('NẶNG 2 (xác nhận hẹp PR #17): key nhà có sẵn lưu từ bản trước, KHÔNG có ghim, tiền tố đúng nhà → KHÔNG tự xác nhận: 0 yêu cầu tới khi anh xác nhận nơi nhận', async () => {
  const kq = await thuGui({ nhaKey: 'groq', ghim: null, nhaKhac: [], khoa: keyGroq() })
  assert.equal(kq.nhan, 0, 'key cũ chưa xác nhận nơi nhận vẫn được gửi')
  assert.equal(kq.status, 403)
  assert.equal(kq.khoaGui, 'chua_xac_nhan_noi_nhan')
  assert.deepEqual(kq.thu, { ok: false, ma: 'chua_xac_nhan_noi_nhan' })
  // Không tự ghi gì vào kho bí mật (tiền tố không phải xác nhận).
  assert.equal(kq.host.data().secrets[`ghim.${KID}`], undefined)
  // Xác nhận sai origin → từ chối, vẫn 0 yêu cầu.
  assert.deepEqual(await kq.w.request('key.xacNhanNoiNhan', { nha: 'groq', noiNhan: 'https://api.groq.co', ids: [KID] }, KEY_PANEL), { ok: false, ma: 'noi_nhan_lech' })
  assert.deepEqual(await kq.w.request('key.thu', { id: KID }, KEY_PANEL), { ok: false, ma: 'chua_xac_nhan_noi_nhan' })
  assert.equal(kq.A.nhan.length, 0)
  // Xác nhận đúng origin → ghim có `goc`, gửi được.
  assert.deepEqual(await kq.w.request('key.xacNhanNoiNhan', { nha: 'groq', noiNhan: 'https://api.groq.com', ids: [KID] }, KEY_PANEL), { ok: true, so: 1, boQua: 0, loiGhi: 0 })
  assert.deepEqual(JSON.parse(kq.host.data().secrets[`ghim.${KID}`] as string), { nha: 'groq', goc: 'https://api.groq.com' })
  assert.deepEqual(await kq.w.request('key.thu', { id: KID }, KEY_PANEL), { ok: true })
  assert.equal(kq.A.nhan.length, 1)
})

test('NẶNG 2 (xác nhận hẹp PR #17): ghim cũ chỉ có tên nhà {nha} (key không tiền tố) → coi là CHƯA xác nhận: cổng và Thử key 0 yêu cầu; xác nhận rồi mới gửi', async () => {
  const kq = await thuGui({ nhaKey: 'groq', ghim: { nha: 'groq' }, nhaKhac: [] })
  assert.equal(kq.nhan, 0, 'ghim chỉ có tên nhà được coi là đã xác nhận nơi nhận')
  assert.equal(kq.khoaGui, 'chua_xac_nhan_noi_nhan')
  assert.deepEqual(kq.thu, { ok: false, ma: 'chua_xac_nhan_noi_nhan' })
  assert.deepEqual(await kq.w.request('key.xacNhanNoiNhan', { nha: 'groq', noiNhan: 'https://api.groq.com', ids: [KID] }, KEY_PANEL), { ok: true, so: 1, boQua: 0, loiGhi: 0 })
  assert.deepEqual(await kq.w.request('key.thu', { id: KID }, KEY_PANEL), { ok: true })
})

test('B1 (xác nhận hẹp PR #8): key cũ không ghim mà KHÔNG có tiền tố làm căn cứ → không tự ghim theo metadata; cổng và Thử key đều 0 yêu cầu', async () => {
  const kq = await thuGui({ nhaKey: 'groq', ghim: null, nhaKhac: [] })
  assert.equal(kq.nhan, 0)
  assert.notEqual(kq.status, 200)
  assert.equal(kq.khoaGui, 'chua_ghim')
  assert.deepEqual(kq.thu, { ok: false, ma: 'chua_ghim' })
  assert.equal(kq.host.data().secrets[`ghim.${KID}`], undefined)
})

test('B1 (xác nhận hẹp PR #8, audit-restored-pin): ghim HỎNG (còn URL, thiếu nha) + metadata Groq → KHÔNG tự ghim, không ghi đè, 0 yêu cầu', async () => {
  const tho = JSON.stringify({ url: 'https://api.tot.com/v1' })
  // Kể cả key mang tiền tố đúng nhà: ghim hỏng là dấu hiệu bị sửa/khôi phục lệch, không chuyển đổi.
  const kq = await thuGui({ nhaKey: 'groq', ghimTho: tho, nhaKhac: [], khoa: keyGroq() })
  assert.equal(kq.nhan, 0)
  assert.equal(kq.khoaGui, 'ghim_hong')
  assert.deepEqual(kq.thu, { ok: false, ma: 'ghim_hong' })
  assert.equal(kq.host.data().secrets[`ghim.${KID}`], tho)
})

test('B1 (xác nhận hẹp PR #8): mọi dạng ghim hỏng đều khóa gửi', async () => {
  for (const tho of ['khong-phai-json', '[]', 'null', '{"nha":"groq","url":"https://api.groq.com"}', '{"nha":"groq","them":1}', '{"nha":"nha-la"}', '{"nha":5}']) {
    const kq = await thuGui({ nhaKey: 'groq', ghimTho: tho, nhaKhac: [], khoa: keyGroq() })
    assert.equal(kq.nhan, 0, tho)
    assert.equal(kq.khoaGui, 'ghim_hong', tho)
    await tatKeyApi()
    await donDep()
  }
  const kq = await thuGui({ ghimTho: JSON.stringify({ nha: ID_TOT }) }) // nhà tự nhập thiếu url
  assert.equal(kq.nhan, 0)
  assert.equal(kq.khoaGui, 'ghim_hong')
})

test('B1 (xác nhận hẹp PR #8): khôi phục LỆCH hai kho giữa hai nhà có sẵn (ghim nvidia, metadata groq) → 0 yêu cầu', async () => {
  const kq = await thuGui({ nhaKey: 'groq', ghim: { nha: 'nvidia' }, nhaKhac: [], khoa: keyGroq() })
  assert.equal(kq.nhan, 0)
  assert.equal(kq.khoaGui, 'ghim_lech_nha')
  assert.deepEqual(JSON.parse(kq.host.data().secrets[`ghim.${KID}`] as string), { nha: 'nvidia' })
})

test('NẶNG 2 (xác nhận hẹp PR #17): xác nhận nơi nhận mà GHI ghim lỗi → không đặt ghim trong bộ nhớ, 0 yêu cầu; hết lỗi thì xác nhận lại được', async () => {
  let hong = true
  const kq = await thuGui({ nhaKey: 'groq', ghim: null, nhaKhac: [], khoa: keyGroq() }, { secretsSetLoi: (k) => hong && k.startsWith('ghim.') })
  assert.equal(kq.nhan, 0)
  assert.deepEqual(await kq.w.request('key.xacNhanNoiNhan', { nha: 'groq', noiNhan: 'https://api.groq.com', ids: [KID] }, KEY_PANEL), { ok: false, ma: 'xac_nhan_ghi_loi', so: 0, boQua: 0, loiGhi: 1 })
  assert.deepEqual(await kq.w.request('key.thu', { id: KID }, KEY_PANEL), { ok: false, ma: 'chua_xac_nhan_noi_nhan' })
  assert.equal(kq.A.nhan.length, 0)
  hong = false
  assert.deepEqual(await kq.w.request('key.xacNhanNoiNhan', { nha: 'groq', noiNhan: 'https://api.groq.com', ids: [KID] }, KEY_PANEL), { ok: true, so: 1, boQua: 0, loiGhi: 0 })
  assert.deepEqual(await kq.w.request('key.thu', { id: KID }, KEY_PANEL), { ok: true })
})

test('B1 (xác nhận hẹp PR #8): docGhim xét theo CÚ PHÁP — ghim nhà tự nhập chưa nạp vẫn đúng dạng; vắng khác hỏng', () => {
  assert.deepEqual(docGhim(JSON.stringify({ nha: 'khac-api-chua-nap-com', url: 'https://api.chua-nap.com/v1' })), { loai: 'co', g: { nha: 'khac-api-chua-nap-com', url: 'https://api.chua-nap.com/v1' } })
  assert.deepEqual(docGhim(JSON.stringify({ nha: 'groq' })), { loai: 'co', g: { nha: 'groq' } })
  assert.deepEqual(docGhim(null), { loai: 'vang' })
  assert.deepEqual(docGhim(undefined), { loai: 'vang' })
  assert.deepEqual(docGhim(''), { loai: 'hong' })
  assert.deepEqual(docGhim(JSON.stringify({ url: 'https://api.tot.com/v1' })), { loai: 'hong' })
})

test('audit-confirm-readback (xác nhận hẹp PR #8): ghi xác nhận được mà đọc lại lỗi → ok kèm cho_xac_minh, bảng báo lỗi, nhà chưa gửi được; lệnh sau đọc lại thì đã xác nhận', async () => {
  const host = hostMoi()
  let hong = false
  const w = await dungWorker(host, {}, { secretsGetLoi: (k) => hong && k.startsWith('xacnhan.') })
  const u = 'https://api.moi.com/v1'
  assert.deepEqual(await w.request('nha.them', { ten: 'Moi', baseUrl: u }, KEY_PANEL), { ok: true })
  const id = 'khac-api-moi-com'
  hong = true
  assert.deepEqual(await w.request('nha.xacNhan', { id, url: u }, KEY_PANEL), { ok: true, ma: 'cho_xac_minh' })
  assert.equal(host.data().secrets[`xacnhan.${id}`], u)
  assert.equal(baseCua(id), null)
  const d1 = (await w.request('chuoi.ds', undefined, KEY_PANEL)) as any
  assert.equal(d1.loiNhaKhac, true)
  assert.equal(d1.nha.find((n: any) => n.id === id).daXacNhan, false)
  hong = false
  const d2 = (await w.request('chuoi.ds', undefined, KEY_PANEL)) as any
  assert.equal(d2.loiNhaKhac, false)
  assert.equal(d2.nha.find((n: any) => n.id === id).daXacNhan, true)
})

test('lượt 3: thêm/xóa nhà đã xong mà đọc lại xác nhận lỗi → báo ok trơn (không phải «đã ghi xác nhận»), bảng vẫn được báo đọc lỗi', async () => {
  const host = hostMoi()
  let hong = false
  const w = await dungWorker(host, {}, { secretsGetLoi: (k) => hong && k.startsWith('xacnhan.') })
  assert.deepEqual(await w.request('nha.them', { ten: 'Moi', baseUrl: 'https://api.moi.com/v1' }, KEY_PANEL), { ok: true })
  hong = true
  assert.deepEqual(await w.request('nha.them', { ten: 'Hai', baseUrl: 'https://api.hai.com/v1' }, KEY_PANEL), { ok: true })
  assert.deepEqual(await w.request('nha.them', { ten: 'Ba', baseUrl: 'https://api.ba.com/v1', linkKey: 'https://api.ba.com/keys?tab=1' }, KEY_PANEL), { ok: true, ma: 'link_bo_bot' })
  assert.deepEqual(await w.request('nha.xoa', { id: 'khac-api-moi-com' }, KEY_PANEL), { ok: true })
  assert.equal(((await w.request('chuoi.ds', undefined, KEY_PANEL)) as any).loiNhaKhac, true)
})

test('NẶNG PR #8: xóa key xóa luôn ghim; xóa nhà xóa xác nhận ở kho bí mật', async () => {
  const { host } = hostGhim({})
  const w = await dungWorker(host)
  assert.deepEqual(await w.request('key.xoa', { id: KID }, KEY_PANEL), { ok: true })
  assert.equal(host.data().secrets[`ghim.${KID}`], undefined)
  assert.deepEqual(await w.request('model.dat', { dich: `${ID_TOT}/m`, bat: false }, KEY_PANEL), { ok: true })
  assert.deepEqual(await w.request('nha.xoa', { id: ID_TOT }, KEY_PANEL), { ok: true })
  assert.equal(host.data().secrets[`xacnhan.${ID_TOT}`], undefined)
  // Thêm lại cùng host, đường dẫn khác: chưa xác nhận.
  assert.deepEqual(await w.request('nha.them', { ten: 'Tot', baseUrl: 'https://api.tot.com/khac/v1' }, KEY_PANEL), { ok: true })
  assert.equal(baseCua(ID_TOT), null)
})

test('Duet VỪA 1 (lượt 3): kho bí mật chưa đạt bảo vệ / danh mục key chưa nạp → nha.xoa từ chối nap_thieu, nhà và key còn nguyên', async () => {
  const K = keyThuong()
  const st = {
    [KHOA_NHA_KHAC]: [{ id: ID_TOT, ten: 'Tot', baseUrl: URL_TOT, linkKey: '', daXacNhan: true }],
    'keyApi.keys': [{ id: KID, nha: ID_TOT, nhan: 't', duoi: K.slice(-4), bat: true, them: 1 }]
  }
  const host = mockHost({
    capabilities: ['storage:own', 'settings:own', 'secrets:own'],
    results: { 'secrets.protection': { status: 'plaintext' } },
    settings: { taiTinKhuyenMai: false },
    storage: JSON.parse(JSON.stringify(st)) as any,
    secrets: { [`key.${KID}`]: K, [`xacnhan.${ID_TOT}`]: URL_TOT }
  })
  const w = await dungWorker(host)
  assert.deepEqual(await w.request('nha.xoa', { id: ID_TOT }, KEY_PANEL), { ok: false, ma: 'nap_thieu' })
  assert.equal((host.data().storage as any)[KHOA_NHA_KHAC].length, 1)
  assert.equal(host.data().secrets[`xacnhan.${ID_TOT}`], URL_TOT)
})

test('NẶNG PR #8: storage có hai mục trùng id → chỉ nhận mục đầu', async () => {
  const host = hostMoi(
    { [KHOA_NHA_KHAC]: [{ id: ID_TOT, ten: 'A', baseUrl: URL_TOT, linkKey: '', daXacNhan: true }, { id: ID_TOT, ten: 'B', baseUrl: 'https://api.tot.com/b/v1', linkKey: '', daXacNhan: true }] },
    { [`xacnhan.${ID_TOT}`]: URL_TOT }
  )
  const w = await dungWorker(host)
  const ds = ((await w.request('chuoi.ds', undefined, KEY_PANEL)) as any).nha.filter((n: any) => n.tuNhap)
  assert.deepEqual(ds.map((n: any) => n.ten), ['A'])
})

// ---------- Kiểm mù PR #8, VỪA: đọc danh sách nhà lỗi lúc mở → không ghi đè ----------

test('VỪA PR #8: đọc keyApi.nhaKhac lỗi lúc mở → thêm nhà KHÔNG ghi đè danh sách cũ (đọc lại trong khóa), bảng báo lỗi', async () => {
  const cu = [{ id: ID_TOT, ten: 'Tot', baseUrl: URL_TOT, linkKey: '', daXacNhan: true }]
  const host = hostMoi({ [KHOA_NHA_KHAC]: cu }, { [`xacnhan.${ID_TOT}`]: URL_TOT })
  let loi = 1
  let p: Promise<void> = Promise.resolve()
  const w = await mountWorker(
    {
      default: (orca: any) => {
        const storage = {
          ...orca.storage,
          get: async (k: string) => {
            if (k === KHOA_NHA_KHAC && loi > 0) {
              loi--
              throw new Error('doc_loi')
            }
            return orca.storage.get(k)
          },
          set: (k: string, v: any) => orca.storage.set(k, v),
          delete: (k: string) => orca.storage.delete(k),
          keys: () => orca.storage.keys()
        }
        const o = { host: orca.host, settings: orca.settings, panels: orca.panels, log: (s: string) => orca.log(s), storage, secrets: orca.secrets }
        p = kichHoatKeyApi(o as any, { cong: 0, ghiCred: async () => true })
      },
      deactivate: tatKeyApi
    } as any,
    { host }
  )
  await p
  assert.deepEqual(await w.request('nha.them', { ten: 'Moi', baseUrl: 'https://api.moi.com/v1' }, KEY_PANEL), { ok: true })
  const luu = (host.data().storage as any)[KHOA_NHA_KHAC].map((n: any) => n.id)
  assert.deepEqual(luu, [ID_TOT, 'khac-api-moi-com'])
})

test('VỪA PR #8: đọc keyApi.nhaKhac lỗi mãi → lệnh đổi nhà trả nha_khac_doc_loi, không ghi gì; bảng có cờ lỗi', async () => {
  const cu = [{ id: ID_TOT, ten: 'Tot', baseUrl: URL_TOT, linkKey: '', daXacNhan: true }]
  const host = hostMoi({ [KHOA_NHA_KHAC]: cu })
  let p: Promise<void> = Promise.resolve()
  const w = await mountWorker(
    {
      default: (orca: any) => {
        const storage = {
          get: async (k: string) => {
            if (k === KHOA_NHA_KHAC) throw new Error('doc_loi')
            return orca.storage.get(k)
          },
          set: (k: string, v: any) => orca.storage.set(k, v),
          delete: (k: string) => orca.storage.delete(k),
          keys: () => orca.storage.keys()
        }
        const o = { host: orca.host, settings: orca.settings, panels: orca.panels, log: (s: string) => orca.log(s), storage, secrets: orca.secrets }
        p = kichHoatKeyApi(o as any, { cong: 0, ghiCred: async () => true })
      },
      deactivate: tatKeyApi
    } as any,
    { host }
  )
  await p
  assert.deepEqual(await w.request('nha.them', { ten: 'Moi', baseUrl: 'https://api.moi.com/v1' }, KEY_PANEL), { ok: false, ma: 'nha_khac_doc_loi' })
  assert.deepEqual((host.data().storage as any)[KHOA_NHA_KHAC], cu)
  assert.equal(((await w.request('chuoi.ds', undefined, KEY_PANEL)) as any).loiNhaKhac, true)
})

// ---------- Kiểm mù PR #8: link lấy key mang bí mật; URL gốc kiểm chuỗi gốc ----------

test('VỪA PR #8: link lấy key có tham số bí mật hay chuỗi giống token → từ chối; truy vấn/fragment khác bị bỏ trước khi lưu', () => {
  for (const l of ['https://nha.com/keys?token=abc', 'https://nha.com/keys#access_token=abc', 'https://nha.com/keys?api_key=x', 'https://nha.com/k/sk1234567890abcdefghijklmnop', 'https://nha.com/keys?x=abcdefghijklmnopqrstuvwxyz1234'])
    assert.deepEqual(kiemLinkKhac(l), { ok: false, ma: 'link_co_bi_mat' }, l)
  assert.deepEqual(kiemLinkKhac('https://nha.com/settings/api-keys?tab=1#top'), { ok: true, url: 'https://nha.com/settings/api-keys', boBot: true })
  assert.deepEqual(kiemLinkKhac('https://nha.com/settings/api-keys'), { ok: true, url: 'https://nha.com/settings/api-keys' })
})

test('B4 (xác nhận hẹp PR #8): đường dẫn mang bí mật (có dấu phân cách, ngắn, mã hóa %) → từ chối; trang quản lý key thường gặp vẫn nhận', () => {
  for (const l of [
    'https://nha.com/token/demo-only-value',
    'https://example.org/key/demo-only-value',
    'https://example.org/KEY/demo-only-value',
    'https://example.org/%6Bey/demo-only-value',
    'https://nha.com/u/access_token/abc',
    'https://nha.com/x/token=demo-only',
    'https://nha.com/x/api_key:abc',
    'https://nha.com/%74oken/demo-only-value',
    'https://nha.com/k/gsk_abc',
    'https://nha.com/k/sk-or-v1-abc',
    'https://nha.com/k/a1b2c3d4-e5f6-a7b8-c9d0',
    // Phản biện lượt 3: dấu phân cách nằm trong mã %, mã hóa hai lần, mã % hỏng kèm theo, ký tự thừa quanh tên.
    'https://example.org/key%2Fdemo-only-value',
    'https://example.org/token%2Fdemo-only-value',
    'https://example.org/key%5Cdemo-only-value',
    'https://example.org/key%252Fdemo-only-value',
    'https://example.org/key%2Fdemo-only-value%FF',
    'https://example.org/key;demo-only-value',
    'https://example.org/x%3Ftoken=demo-only',
    'https://example.org/key%20/demo-only-value',
    'https://example.org/%20key/demo-only-value',
    'https://example.org/key./demo-only-value',
    'https://example.org/k/%20gsk_abc',
    // `key` + tên trang chỉ được nhận khi tên trang là đoạn CUỐI; `token` thì không có ngoại lệ.
    'https://example.org/key/create/demo-only-value',
    'https://example.org/key/newvalue',
    'https://example.org/token/create'
  ])
    assert.deepEqual(kiemLinkKhac(l), { ok: false, ma: 'link_co_bi_mat' }, l)
  for (const l of ['https://nha.com/settings/api-keys', 'https://nha.com/api-keys/create', 'https://nha.com/keys', 'https://console.nha.com/dashboard/keys/new', 'https://nha.com/tokens', 'https://console.cloud.google.com/apis/credentials/wizard', 'https://nha.com/projects/my-project-2024-production', 'https://nha.com/session/login', 'https://nha.com/docs/code/quickstart', 'https://console.nha.com/key/create', 'https://nha.com/key/new', 'https://nha.com/key/manage'])
    assert.equal(kiemLinkKhac(l).ok, true, l)
})

test('B4 (xác nhận hẹp PR #8): thêm nhà với link đường dẫn mang bí mật → không lưu; link cũ như vậy trong storage → bảng không hiện', async () => {
  for (const bad of ['https://nha.com/token/demo-only-value', 'https://example.org/key/demo-only-value', 'https://example.org/key%2Fdemo-only-value']) {
    const host = hostMoi({ [KHOA_NHA_KHAC]: [{ id: ID_TOT, ten: 'Tot', baseUrl: URL_TOT, linkKey: bad, daXacNhan: false }] })
    const w = await dungWorker(host)
    assert.deepEqual(await w.request('nha.them', { ten: 'Moi', baseUrl: 'https://api.moi.com/v1', linkKey: bad }, KEY_PANEL), { ok: false, ma: 'link_co_bi_mat' }, bad)
    assert.equal(JSON.stringify(host.data().storage).includes('api.moi.com'), false)
    const d = (await w.request('chuoi.ds', undefined, KEY_PANEL)) as any
    assert.equal(d.nha.find((n: any) => n.id === ID_TOT).linkKey, '', bad)
    assert.equal(JSON.stringify(d).includes('demo-only-value'), false, bad)
    // Lần ghi danh sách nhà kế tiếp không ghi lại link cũ vào storage.
    assert.deepEqual(await w.request('nha.them', { ten: 'Moi', baseUrl: 'https://api.moi.com/v1' }, KEY_PANEL), { ok: true })
    assert.equal(JSON.stringify(host.data().storage).includes('demo-only-value'), false, bad)
    await tatKeyApi()
    datNhaKhac([])
  }
})

test('NHẸ PR #8: URL gốc kiểm chuỗi gốc trước khi chuẩn hóa (:443, ? rỗng, # rỗng, tab giữa tên máy bị chặn)', () => {
  for (const u of ['https://api.vidu.com:443/v1', 'https://api.vidu.com/v1?', 'https://api.vidu.com/v1#', 'https://api.vi\tdu.com/v1', 'https://api.vidu.com/v 1'])
    assert.equal(kiemBaseKhac(u).ok, false, JSON.stringify(u))
  assert.equal(kiemBaseKhac('https://api.vidu.com/v1').ok, true)
})

// ---------- Kiểm mù PR #8, VỪA: tên miền công khai nhưng DNS trỏ về máy nội bộ ----------

test('VỪA PR #8: laIpCongKhai — loopback, riêng, link-local, CGNAT, ULA, IPv4 nhúng IPv6 đều KHÔNG công cộng', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '255.255.255.255', '::1', '::', 'fe80::1', 'fd00::1', 'fc00::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '::ffff:10.0.0.1', '64:ff9b::7f00:1', '2001:db8::1', 'ff02::1', 'khong-phai-ip'])
    assert.equal(laIpCongKhai(ip), false, ip)
  for (const ip of ['8.8.8.8', '1.1.1.1', '172.32.0.1', '100.128.0.1', '2606:4700:4700::1111', '::ffff:8.8.8.8']) assert.equal(laIpCongKhai(ip), true, ip)
})

test('VỪA PR #8: lookup lúc kết nối — một địa chỉ nội bộ trong kết quả là bỏ cả tên máy; toàn công cộng thì trả đúng địa chỉ đã kiểm', async () => {
  const lk = (ds: { address: string; family: number }[]) => lookupCongKhai((_h, cb) => cb(null, ds))
  const goi = (f: ReturnType<typeof lk>, opts: any) => new Promise<any[]>((ok) => f('api.vidu.com', opts, (...a: any[]) => ok(a)))
  const [e1] = await goi(lk([{ address: '8.8.8.8', family: 4 }, { address: '127.0.0.1', family: 4 }]), { all: true })
  assert.equal(e1?.code, 'EIPNOIBO')
  const [e2, ds] = await goi(lk([{ address: '8.8.8.8', family: 4 }]), { all: true })
  assert.equal(e2, null)
  assert.deepEqual(ds, [{ address: '8.8.8.8', family: 4 }])
  const [e3, ip, fam] = await goi(lk([{ address: '1.1.1.1', family: 4 }]), {})
  assert.deepEqual([e3, ip, fam], [null, '1.1.1.1', 4])
})

test('VỪA PR #8: goiRa tới tên máy nhà tự nhập phân giải ra 127.0.0.1 → ip_noi_bo, không mở kết nối; tên máy khác đi đường thường', async () => {
  const hoi: string[] = []
  const g = taoGoiRa(() => ['https://api.vidu.com/v1'], { kiemIp: (u) => u.hostname === 'api.vidu.com', phanGiai: (h, cb) => (hoi.push(h), cb(null, [{ address: '127.0.0.1', family: 4 }])) })
  await assert.rejects(g('https://api.vidu.com/v1/chat/completions', { than: '{}' }), (e: unknown) => e instanceof LoiGoiRa && e.ma === 'ip_noi_bo')
  assert.deepEqual(hoi, ['api.vidu.com'])
})

test('VỪA PR #8: worker — nhà tự nhập đã xác nhận nhưng DNS trỏ về máy nội bộ → cổng không gửi (bộ phân giải được hỏi đúng tên máy)', async () => {
  const hoi: string[] = []
  const { host } = hostGhim({})
  const w = await dungWorker(host, { phanGiai: (h, cb) => (hoi.push(h), cb(null, [{ address: '127.0.0.1', family: 4 }])) })
  assert.equal(canKiemIp(new URL('https://API.tot.com/v1/x')), true)
  assert.equal(canKiemIp(new URL('https://api.groq.com/openai/v1')), false)
  await w.request('cong.doiToken', undefined, KEY_PANEL)
  const token = { gia: host.data().secrets['cong.token'] as string }
  const r = await goiCong({ port: congHienTai()!.diaChi!.port, token }, { body: { model: `${ID_TOT}/m`, messages: [{ role: 'user', content: 'x' }] } })
  assert.notEqual(r.status, 200)
  // Mã riêng «ip_noi_bo» (chưa gửi), không gộp vào «khong_ro_ket_qua» (nhà đã nhận): xác nhận hẹp PR #8, NHẸ.
  assert.equal(JSON.parse(r.body).error?.code, 'ip_noi_bo')
  assert.deepEqual(hoi, ['api.tot.com'])
})

test('NHẸ PR #8: nhãn tự đặt cho nhà tự nhập có tên máy dài → «khac 1», «khac 2» (không bị bộ lọc từ chối, không trùng)', async () => {
  const host = hostMoi()
  const w = await dungWorker(host)
  for (const u of ['https://abcdefghijklmnop.example.org/v1', 'https://api.long-service-name-for-testing-purposes.example.org/v1']) {
    assert.deepEqual(await w.request('nha.them', { ten: 'Dai', baseUrl: u }, KEY_PANEL), { ok: true })
    const n = ((await w.request('chuoi.ds', undefined, KEY_PANEL)) as any).nha.find((x: any) => x.baseUrl === u)
    assert.deepEqual(await w.request('nha.xacNhan', { id: n.id, url: u }, KEY_PANEL), { ok: true })
    assert.deepEqual(boId(await w.request('key.them', { nha: n.id, nhan: '', khoa: keyThuong(), noiNhan: new URL(u).origin, xacNhanKey: new URL(u).origin, urlNhan: u }, KEY_PANEL)), { ok: true })
  }
  const nhan = ((await w.request('key.ds', undefined, KEY_PANEL)) as any).keys.map((k: any) => k.nhan)
  assert.deepEqual(nhan, ['khac 1', 'khac 2'])
})

test('NẶNG PR #8: mục nhà có mã không sinh từ tên máy (sửa tay) bị bỏ, dù kho bí mật có xác nhận đúng URL đó', async () => {
  const host = hostMoi(
    { [KHOA_NHA_KHAC]: [{ id: 'khac-api-gia-com', ten: 'Gia', baseUrl: URL_TOT, linkKey: '', daXacNhan: true }] },
    { 'xacnhan.khac-api-gia-com': URL_TOT }
  )
  const w = await dungWorker(host)
  const ds = ((await w.request('chuoi.ds', undefined, KEY_PANEL)) as any).nha.filter((n: any) => n.tuNhap)
  assert.deepEqual(ds, [])
  assert.equal(baseCua('khac-api-gia-com'), null)
})

// ---------- phản biện chỉ đọc sau sửa (19/12) ----------

test('phản biện: laIpCongKhai chuẩn hóa IPv6 viết đủ; chặn 6to4 và Teredo', () => {
  for (const ip of ['0:0:0:0:0:0:0:1', '0000:0000:0000:0000:0000:ffff:7f00:0001', '2002:7f00:1::', '2001:0:4136:e378::1', 'FE80::1']) assert.equal(laIpCongKhai(ip), false, ip)
  assert.equal(laIpCongKhai('2606:4700:4700:0:0:0:0:1111'), true)
})

test('B2 (xác nhận hẹp PR #8): IPv6 theo danh sách CHO PHÉP 2000::/3 — dải đặc biệt IANA không định tuyến toàn cầu bị chặn', () => {
  for (const ip of ['100::1', '100:0:0:1::1', '2001:2::1', '2001:1::1', '2001:10::1', '2001:1ff::1', '3fff::1', '3fff:fff::1', '5f00::1', '64:ff9b:1::1', '4000::1', '1::1', '::2', '192.88.99.1', '192.0.0.9'])
    assert.equal(laIpCongKhai(ip), false, ip)
  for (const ip of ['2001:200::1', '2001:4860:4860::8888', '2620:4f:8000::1', '3fff:1000::1', '2a00:1450:4001::200e', '64:ff9b::808:808', '::ffff:1.1.1.1'])
    assert.equal(laIpCongKhai(ip), true, ip)
})

test('B2 (xác nhận hẹp PR #8): DNS giả trả dải đặc biệt IPv6 lẫn địa chỉ công cộng → EIPNOIBO', async () => {
  for (const dac of ['100::1', '2001:2::1', '3fff::1']) {
    const f = lookupCongKhai((_h, cb) => cb(null, [{ address: '2606:4700:4700::1111', family: 6 }, { address: dac, family: 6 }]))
    const [e] = await new Promise<any[]>((ok) => f('api.vidu.com', { all: true }, (...a: any[]) => ok(a)))
    assert.equal(e?.code, 'EIPNOIBO', dac)
  }
})

test('phản biện: dựng Response với 205/204/304/1xx/600 không ném; thân bị bỏ', () => {
  for (const [st, ra] of [[205, 205], [204, 204], [304, 304], [101, 502], [600, 502], [200, 200]] as const) {
    let bo = 0
    const r = dungResponse(st, new Headers(), () => new ReadableStream(), () => bo++)
    assert.equal(r.status, ra)
    assert.equal(bo, st === 200 ? 0 : 1, String(st))
  }
})

test('phản biện: lookup lọc family không còn địa chỉ (toàn công cộng) → ENOTFOUND, không báo nhầm ip_noi_bo', async () => {
  const f = lookupCongKhai((_h, cb) => cb(null, [{ address: '8.8.8.8', family: 4 }]))
  const [e] = await new Promise<any[]>((ok) => f('x.com', { family: 6 }, (...a: any[]) => ok(a)))
  assert.equal(e?.code, 'ENOTFOUND')
})

test('phản biện: đọc xác nhận ở kho bí mật lỗi thoáng qua lúc mở → lệnh bảng sau nạp lại, key đã xác nhận dùng lại được', async () => {
  const { host } = hostGhim({})
  let hong = true
  const w = await dungWorker(host, {}, { secretsGetLoi: (k) => hong && k.startsWith('xacnhan.') })
  assert.equal(baseCua(ID_TOT), null)
  hong = false
  const ds = ((await w.request('chuoi.ds', undefined, KEY_PANEL)) as any).nha.find((n: any) => n.id === ID_TOT)
  assert.equal(ds.daXacNhan, true)
  assert.equal(baseCua(ID_TOT), URL_TOT)
})

test('phản biện: nhà đã lưu từ bản trước có link lấy key mang ?token= → GIỮ nhà, bỏ link (không làm mất nhà và key)', async () => {
  const host = hostMoi({ [KHOA_NHA_KHAC]: [{ id: ID_TOT, ten: 'Tot', baseUrl: URL_TOT, linkKey: 'https://tot.com/keys?token=abc', daXacNhan: true }] }, { [`xacnhan.${ID_TOT}`]: URL_TOT })
  const w = await dungWorker(host)
  const n = ((await w.request('chuoi.ds', undefined, KEY_PANEL)) as any).nha.find((x: any) => x.id === ID_TOT)
  assert.equal(n.linkKey, '')
  assert.equal(baseCua(ID_TOT), URL_TOT)
})

test('phản biện Opus 2, PR #17: key ĐÃ LƯU mang tiền tố nhà khác (Google AQ. dưới Groq) không được gửi, bảng nói lý do', () => {
  const k = { nha: 'groq', ghim: { nha: 'groq', goc: 'https://api.groq.com' }, khoa: 'AQ.' + 'Z'.repeat(50) }
  assert.equal(xetGui(k).ok, false, 'key Google dạng AQ. đã lưu dưới Groq vẫn được gửi tới Groq')
  assert.equal(lyDoKhoaGui(k), 'tien_to_lech')
  // Đối chứng: key đúng nhà vẫn gửi được.
  assert.equal(xetGui({ ...k, khoa: 'gsk_' + 'Z'.repeat(40) }).ok, true)
  assert.equal(lyDoKhoaGui({ ...k, khoa: 'gsk_' + 'Z'.repeat(40) }), null)
})

test('VỪA (xác nhận hẹp lần 2): xác nhận 2 key mà ghi lỗi 1 → báo 1 đã xác nhận, 1 chưa ghi được (KHÔNG tính là key bỏ qua); bấm lại thì xong', async () => {
  const [I1, I2] = ['aaaaaaaaaaa1', 'aaaaaaaaaaa2']
  const host = hostMoi(
    { 'keyApi.keys': [I1, I2].map((id, i) => ({ id, nha: 'groq', nhan: `g ${i}`, duoi: 'zzzz', bat: true, them: 1 })) },
    { [`key.${I1}`]: keyGroq(), [`key.${I2}`]: keyGroq(), [`ghim.${I1}`]: JSON.stringify({ nha: 'groq' }), [`ghim.${I2}`]: JSON.stringify({ nha: 'groq' }) }
  )
  let hong = true
  const w = await dungWorker(host, {}, { secretsSetLoi: (k) => hong && k === `ghim.${I2}` })
  const rq = (i: unknown) => w.request('key.xacNhanNoiNhan', i as any, KEY_PANEL)
  assert.deepEqual(await rq({ nha: 'groq', noiNhan: 'https://api.groq.com', ids: [I1, I2] }), { ok: true, so: 1, boQua: 0, loiGhi: 1, ma: 'xac_nhan_mot_phan' })
  hong = false
  assert.deepEqual(await rq({ nha: 'groq', noiNhan: 'https://api.groq.com', ids: [I1, I2] }), { ok: true, so: 1, boQua: 0, loiGhi: 0 })
  for (const id of [I1, I2]) assert.equal(JSON.parse(host.data().secrets[`ghim.${id}`] as string).goc, 'https://api.groq.com')
})
