// «Mỗi key gửi tới đúng một nơi nhận đã xác nhận» (docs/PHUONG-AN-NOI-NHAN-KEY.md; xác nhận hẹp Codex PR #17 tại 7be7e8c).
// Hai máy chủ giả cho hai nơi nhận; máy sai phải nhận 0 yêu cầu ở MỌI đường (bảng «Kiểm và lưu», «Thử key», cổng nội bộ,
// gọi thẳng worker), kể cả nâng cấp từ ghim cũ, đổi nhà tự nhập cùng id, đổi đường dẫn cùng host. Key/máy chủ đều giả.
import { afterEach, assert, mockHost, mount, mountWorker, test, type TestPanel, type TestWorker } from 'orca/testing'
import * as panelModule from './panel'
import { choiceOk, denBuocDan, donDep, dungCong, goiCong, keyCua, keyGia, mayGia, traJson, xacNhanNeuCan } from './thu-chung'
import { docGhim } from './kho-key'
import { datNhaKhac, doiDichThu, laPhieu, phieuGui, xetGui } from './nha-cung-cap'
import { LoiGoiRa, taoGoiRa } from './goi-ra'
import { congHienTai, kichHoatKeyApi, tatKeyApi, type TuyChonKeyApi } from './worker-key'

const KP = { panel: 'key-api' }
let panel: TestPanel | undefined
const choGoc = panelModule.choKichHoat.cho
afterEach(async () => {
  panelModule.choKichHoat.cho = choGoc
  panel?.unmount()
  panel = undefined
  await tatKeyApi()
  await donDep()
  datNhaKhac([])
})

const TEN_LENH = [
  'key.ds', 'key.them', 'key.xoa', 'key.gioiHan', 'key.bat', 'key.thu', 'huongDan.chep', 'chuoi.ds', 'chuoi.dat', 'model.dat', 'cong.trangThai', 'cong.doiToken',
  'cong.thuHoi', 'cong.nganSach', 'km.ds', 'km.kiem', 'km.daXem', 'km.goChan', 'nha.them', 'nha.xacNhan', 'nha.xoa', 'key.xacNhanNoiNhan'
]
const ID = 'khac-api-vidu-com'
const URL_A = 'https://api.vidu.com/v1'
const URL_B = 'https://api-vidu.com/v1'
const KID = 'abcdef123456'

function hostMoi(storage: Record<string, unknown> = {}, secrets: Record<string, string> = {}) {
  return mockHost({
    capabilities: ['storage:own', 'settings:own', 'secrets:own'],
    results: { 'secrets.protection': { status: 'os-keyring' } },
    settings: { taiTinKhuyenMai: false },
    storage: storage as any,
    secrets: secrets as any
  })
}
async function dungWorker(host: ReturnType<typeof hostMoi>, tc: TuyChonKeyApi = {}): Promise<{ w: TestWorker; rq: (t: string, i?: unknown) => Promise<any> }> {
  let cho: Promise<void> = Promise.resolve()
  const w = await mountWorker({ default: (orca: any) => void (cho = kichHoatKeyApi(orca, { cong: 0, ghiCred: async () => true, ...tc })), deactivate: tatKeyApi } as any, { host })
  await cho
  return { w, rq: (t, i) => (w.request as any)(t, i, KP) }
}
/** Worker thật + bảng hỏi đúng worker đó. */
async function dungBang(tc: TuyChonKeyApi): Promise<{ w: TestWorker; rq: (t: string, i?: unknown) => Promise<any>; p: TestPanel }> {
  const { w, rq } = await dungWorker(hostMoi(), tc)
  const requests = Object.fromEntries(TEN_LENH.map((t) => [t, (i: unknown) => rq(t, i)]))
  const p = await mount(panelModule, { host: mockHost({ requests: requests as any }) })
  panel = p
  await p.settled()
  return { w, rq, p }
}
const chuCua = (p: TestPanel) => JSON.stringify(p.tree())
/** Hai máy giả cho hai nhà tự nhập CÙNG id (origin khác): A = api.vidu.com, B = api-vidu.com. */
async function haiMayVidu() {
  const xl = (q: any, r: any) => (q.url?.endsWith('/models') ? traJson(r, 200, { data: [] }) : traJson(r, 200, choiceOk()))
  const A = await mayGia(xl)
  const B = await mayGia(xl)
  return { A, B, tc: { gocThu: { 'https://api.vidu.com': A.url, 'https://api-vidu.com': B.url }, dichThem: [A.url, B.url] } as TuyChonKeyApi }
}
/** Worker đã có sẵn key KID của nhà tự nhập ID (ghim `ghim`), cấu hình nhà là `urlNha` đã xác nhận. */
function hostCoKey(urlNha: string, ghim: unknown, K = keyGia()) {
  return {
    K,
    host: hostMoi(
      { 'keyApi.nhaKhac': [{ id: ID, ten: 'Vidu', baseUrl: urlNha, linkKey: '', daXacNhan: true }], 'keyApi.keys': [{ id: KID, nha: ID, nhan: 'v', duoi: K.slice(-4), bat: true, them: 1 }], 'keyApi.models': { [`${ID}/m`]: true } },
      { [`key.${KID}`]: K, [`ghim.${KID}`]: JSON.stringify(ghim), [`xacnhan.${ID}`]: urlNha }
    )
  }
}
async function goiQuaCong(rq: (t: string, i?: unknown) => Promise<any>, host: ReturnType<typeof hostMoi>, model: string) {
  await rq('cong.doiToken')
  const token = { gia: host.data().secrets['cong.token'] as string }
  return goiCong({ port: congHienTai()!.diaChi!.port, token }, { body: { model, messages: [{ role: 'user', content: 'x' }] } })
}

// ——— NẶNG 1: bản nháp nhà A không được ghim cho nhà B cùng id ———

test('NẶNG 1: dán key dưới nhà tự nhập A, rồi A bị xóa và B (cùng id) được thêm, xác nhận → bảng xóa key nháp, lùi bước thật; A và B nhận 0', async () => {
  const { A, B, tc } = await haiMayVidu()
  const { rq, p } = await dungBang(tc)
  assert.deepEqual(await rq('nha.them', { ten: 'Vidu', baseUrl: URL_A }), { ok: true })
  assert.deepEqual(await rq('nha.xacNhan', { id: ID, url: URL_A }), { ok: true })
  await p.post('keyApi.doi', { luc: Date.now() })
  await p.settled()
  await denBuocDan(p, 'Vidu')
  const k = keyGia()
  await p.type({ label: 'Key' }, k)
  // Nhà tự nhập, key không rõ tiền tố: vẫn phải xác nhận nơi nhận cho CHÍNH key này.
  assert.ok(p.find({ type: 'Checkbox', label: 'Tôi chắc: gửi key tới api.vidu.com' }), 'nhà tự nhập không hỏi xác nhận nơi nhận của key')
  await xacNhanNeuCan(p)
  // Ở thẻ «Nâng cao»: xóa A (chưa có key), thêm và xác nhận B — cùng id `khac-api-vidu-com`.
  assert.deepEqual(await rq('nha.xoa', { id: ID }), { ok: true })
  assert.deepEqual(await rq('nha.them', { ten: 'Vidu', baseUrl: URL_B }), { ok: true })
  assert.deepEqual(await rq('nha.xacNhan', { id: ID, url: URL_B }), { ok: true })
  await p.post('keyApi.doi', { luc: Date.now() })
  await p.settled()
  const s = chuCua(p)
  assert.equal(s.includes(k), false, 'key nháp của nhà A còn trên bảng sau khi nhà đổi địa chỉ')
  assert.ok(s.includes('bảng đã xóa key nháp'), 'bảng không báo đã xóa key nháp')
  assert.ok(s.includes('Bước 2/3'), 'bảng không lùi bước thật (chỉ đổi giá trị hiển thị)')
  assert.equal(p.find({ type: 'Button', text: 'Kiểm và lưu' }), null)
  assert.equal(A.nhan.length + B.nhan.length, 0)
  assert.deepEqual((await rq('key.ds')).keys, [])
})

test('NẶNG 1: gọi thẳng worker — nơi nhận của bản nháp A khi cấu hình đã là B (cùng id), thiếu nơi nhận, URL khác → không nhận; A và B nhận 0', async () => {
  const { A, B, tc } = await haiMayVidu()
  const { rq } = await dungWorker(hostMoi(), tc)
  await rq('nha.them', { ten: 'Vidu', baseUrl: URL_B })
  await rq('nha.xacNhan', { id: ID, url: URL_B })
  const K = keyGia()
  assert.deepEqual(await rq('key.them', { nha: ID, nhan: '', khoa: K }), { ok: false, ma: 'can_xac_nhan_noi_nhan' })
  assert.deepEqual(await rq('key.them', { nha: ID, nhan: '', khoa: K, noiNhan: 'https://api.vidu.com', xacNhanKey: 'https://api.vidu.com', urlNhan: URL_A }), { ok: false, ma: 'noi_nhan_lech' })
  assert.deepEqual(await rq('key.them', { nha: ID, nhan: '', khoa: K, noiNhan: 'https://api-vidu.com', xacNhanKey: 'https://api-vidu.com', urlNhan: URL_A }), { ok: false, ma: 'noi_nhan_lech' })
  assert.deepEqual(await rq('key.them', { nha: ID, nhan: '', khoa: K, noiNhan: 'https://api-vidu.com', xacNhanKey: 'https://api-vidu.com' }), { ok: false, ma: 'noi_nhan_lech' })
  assert.deepEqual((await rq('key.ds')).keys, [])
  assert.equal(A.nhan.length + B.nhan.length, 0)
  // Đối chứng: đúng nơi nhận hiện hành thì nhận, ghim có origin và URL.
  const kq = await rq('key.them', { nha: ID, nhan: '', khoa: K, noiNhan: 'https://api-vidu.com', xacNhanKey: 'https://api-vidu.com', urlNhan: URL_B })
  assert.equal(kq.ok, true)
})

test('NẶNG 1: key đã ghim nhà A; cấu hình cùng id đổi sang B (đã xác nhận) → «Thử key» và cổng đều không gửi; A và B nhận 0', async () => {
  const { A, B, tc } = await haiMayVidu()
  const { host } = hostCoKey(URL_B, { nha: ID, url: URL_A, goc: 'https://api.vidu.com' })
  const { rq } = await dungWorker(host, tc)
  assert.deepEqual(await rq('key.thu', { id: KID }), { ok: false, ma: 'url_doi' })
  const r = await goiQuaCong(rq, host, `${ID}/m`)
  assert.notEqual(r.status, 200)
  assert.equal(A.nhan.length + B.nhan.length, 0, 'key nhà A tới máy B (hay A) sau khi nhà cùng id đổi')
})

test('NẶNG 1: đổi ĐƯỜNG DẪN cùng host (đã xác nhận đường mới) → key ghim đường cũ không gửi; đối chứng: đúng đường thì gửi', async () => {
  const { A, tc } = await haiMayVidu()
  const { host } = hostCoKey('https://api.vidu.com/khac/v1', { nha: ID, url: URL_A, goc: 'https://api.vidu.com' })
  const { rq } = await dungWorker(host, tc)
  assert.deepEqual(await rq('key.thu', { id: KID }), { ok: false, ma: 'url_doi' })
  assert.notEqual((await goiQuaCong(rq, host, `${ID}/m`)).status, 200)
  assert.equal(A.nhan.length, 0)
  await tatKeyApi()
  const dc = hostCoKey(URL_A, { nha: ID, url: URL_A, goc: 'https://api.vidu.com' })
  const w2 = await dungWorker(dc.host, tc)
  assert.equal((await goiQuaCong(w2.rq, dc.host, `${ID}/m`)).status, 200)
  assert.equal(A.nhan.length, 1)
  assert.equal(A.nhan[0].headers.authorization, `Bearer ${dc.K}`)
})

test('NẶNG 1 qua đường key cũ: ghim cũ của nhà tự nhập A ({nha,url A}, chưa goc), cấu hình cùng id nay là B → xác nhận nơi nhận KHÔNG chuyển key sang B', async () => {
  const { A, B, tc } = await haiMayVidu()
  const { host } = hostCoKey(URL_B, { nha: ID, url: URL_A })
  const { rq } = await dungWorker(host, tc)
  assert.equal((await rq('key.ds')).keys[0].khoaGui, 'url_doi')
  assert.deepEqual(await rq('key.xacNhanNoiNhan', { nha: ID, noiNhan: 'https://api-vidu.com', urlNhan: URL_B, ids: [KID] }), { ok: true, so: 0, boQua: 1, loiGhi: 0, ma: 'xac_nhan_bo_qua' })
  assert.deepEqual(JSON.parse(host.data().secrets[`ghim.${KID}`] as string), { nha: ID, url: URL_A }, 'xác nhận đổi URL của ghim cũ')
  // Thiếu urlNhan, hay urlNhan là URL cũ A (không còn là URL đã xác nhận) → từ chối cả lệnh.
  assert.deepEqual(await rq('key.xacNhanNoiNhan', { nha: ID, noiNhan: 'https://api-vidu.com', ids: [KID] }), { ok: false, ma: 'noi_nhan_lech' })
  assert.deepEqual(await rq('key.xacNhanNoiNhan', { nha: ID, noiNhan: 'https://api.vidu.com', urlNhan: URL_A, ids: [KID] }), { ok: false, ma: 'noi_nhan_lech' })
  assert.notEqual((await goiQuaCong(rq, host, `${ID}/m`)).status, 200)
  assert.deepEqual(await rq('key.thu', { id: KID }), { ok: false, ma: 'url_doi' })
  assert.equal(A.nhan.length + B.nhan.length, 0)
})

test('NẶNG 2: ghim cũ của nhà tự nhập ({nha,url}, chưa goc), cấu hình đúng URL đó → xác nhận chỉ BỔ SUNG goc, rồi mới gửi', async () => {
  const { A, B, tc } = await haiMayVidu()
  const { host } = hostCoKey(URL_A, { nha: ID, url: URL_A })
  const { rq } = await dungWorker(host, tc)
  assert.deepEqual(await rq('key.thu', { id: KID }), { ok: false, ma: 'chua_xac_nhan_noi_nhan' })
  assert.equal(A.nhan.length, 0)
  assert.deepEqual(await rq('key.xacNhanNoiNhan', { nha: ID, noiNhan: 'https://api.vidu.com', urlNhan: URL_A, ids: [KID] }), { ok: true, so: 1, boQua: 0, loiGhi: 0 })
  assert.deepEqual(JSON.parse(host.data().secrets[`ghim.${KID}`] as string), { nha: ID, url: URL_A, goc: 'https://api.vidu.com' })
  // Nhà tự nhập không có điểm kiểm: «Thử key» không gửi, nhưng không còn bị chặn vì nơi nhận; cổng gửi tới đúng A.
  assert.deepEqual(await rq('key.thu', { id: KID }), { ok: false, ma: 'thu_chua_kiem_duoc' })
  assert.equal((await goiQuaCong(rq, host, `${ID}/m`)).status, 200)
  assert.equal(A.nhan.length, 1)
  assert.equal(B.nhan.length, 0)
})

// ——— VỪA (xác nhận hẹp lần 2): key bị chặn vì nhà không còn / thiếu Account ID không được hiện «Dùng được» ———

test('VỪA: key cũ Cloudflare thiếu Account ID, hay key nhà tự nhập đã mất cấu hình → khung key đỏ đúng lý do, «Thử key» cùng lý do, không có trong nút xác nhận', async () => {
  const K1 = keyGia()
  const K2 = keyGia()
  const I2 = 'c2c2c2c2c2c2'
  const host = hostMoi(
    {
      'keyApi.keys': [
        { id: KID, nha: 'cloudflare', nhan: 'cf', duoi: K1.slice(-4), bat: true, them: 1 },
        { id: I2, nha: 'khac-cu-vidu-com', nhan: 'cu', duoi: K2.slice(-4), bat: true, them: 1 }
      ]
    },
    {
      [`key.${KID}`]: K1,
      [`ghim.${KID}`]: JSON.stringify({ nha: 'cloudflare', goc: 'https://api.cloudflare.com' }),
      [`key.${I2}`]: K2,
      [`ghim.${I2}`]: JSON.stringify({ nha: 'khac-cu-vidu-com', url: 'https://cu.vidu.com/v1' })
    }
  )
  const { rq } = await dungWorker(host)
  const ds = (await rq('key.ds')).keys
  const cf = ds.find((d: any) => d.id === KID)
  const cu = ds.find((d: any) => d.id === I2)
  assert.equal(cf.khoaGui, 'thieu_tai_khoan', 'key Cloudflare thiếu Account ID không báo lý do khóa')
  assert.equal(cu.khoaGui, 'nha_khong_co', 'key của nhà đã mất cấu hình không báo lý do khóa')
  for (const d of [cf, cu]) {
    const m = panelModule.mauKey(d)
    assert.equal(m.chu, 'Cần bạn xử lý', `${d.nhan}: key bị chặn mà hiện «${m.chu}»`)
    assert.equal(m.them, panelModule.chu(d.khoaGui))
  }
  assert.deepEqual(await rq('key.thu', { id: KID }), { ok: false, ma: 'thieu_tai_khoan' })
  assert.deepEqual(await rq('key.thu', { id: I2 }), { ok: false, ma: 'nha_khong_co' })
  const t = panelModule.cauTong({ khoa: null, keys: ds }, null)!
  assert.ok(t.cau.includes('chưa key nào dùng được'), t.cau)
})

// ——— NẶNG (xác nhận hẹp lần 3): nút xác nhận chỉ ghim đúng các key anh đã thấy ———

test('NẶNG (xác nhận hẹp lần 3): key Cloudflare cũ cùng nhà — một đủ điều kiện, một thiếu Account ID, một ngoài danh sách nút → chỉ key trên nút được ghim; key thiếu Account ID khôi phục xong vẫn phải xác nhận riêng', async () => {
  const TK = '0123456789abcdef0123456789abcdef'
  const [I2, I3] = ['c2c2c2c2c2c2', 'c3c3c3c3c3c3']
  const khoa = { [KID]: keyGia(), [I2]: keyGia(), [I3]: keyGia() }
  const meta = (coTk2: boolean) => [
    { id: KID, nha: 'cloudflare', nhan: 'cf 1', duoi: 'aaaa', bat: true, them: 1, taiKhoan: TK },
    { id: I2, nha: 'cloudflare', nhan: 'cf 2', duoi: 'bbbb', bat: true, them: 1, ...(coTk2 ? { taiKhoan: TK } : {}) },
    { id: I3, nha: 'cloudflare', nhan: 'cf 3', duoi: 'cccc', bat: true, them: 1, taiKhoan: TK }
  ]
  const biMat = Object.fromEntries(Object.entries(khoa).flatMap(([id, k]) => [[`key.${id}`, k], [`ghim.${id}`, JSON.stringify({ nha: 'cloudflare' })]]))
  const host = hostMoi({ 'keyApi.keys': meta(false) }, biMat)
  const { rq } = await dungWorker(host)
  const lyDo = async () => Object.fromEntries((await rq('key.ds')).keys.map((d: any) => [d.id, d.khoaGui]))
  assert.deepEqual(await lyDo(), { [KID]: 'chua_xac_nhan_noi_nhan', [I2]: 'thieu_tai_khoan', [I3]: 'chua_xac_nhan_noi_nhan' })
  const xn = (ids: string[]) => rq('key.xacNhanNoiNhan', { nha: 'cloudflare', noiNhan: 'https://api.cloudflare.com', ids })
  // Nút anh thấy chỉ nêu KID (I3 coi như xuất hiện sau khi anh nhìn): chỉ KID được ghim.
  assert.deepEqual(await xn([KID]), { ok: true, so: 1, boQua: 0, loiGhi: 0 })
  const ghim = (id: string) => JSON.parse(host.data().secrets[`ghim.${id}`] as string)
  assert.deepEqual(ghim(KID), { nha: 'cloudflare', goc: 'https://api.cloudflare.com' })
  assert.deepEqual(ghim(I3), { nha: 'cloudflare' }, 'key ngoài danh sách nút bị ghim')
  // Bảng gửi cả key thiếu Account ID (bảng lỗi / bị sửa): worker tự xét lại bằng cùng luật → bỏ qua, ghim nguyên vẹn.
  assert.deepEqual(await xn([I2]), { ok: true, so: 0, boQua: 1, loiGhi: 0, ma: 'xac_nhan_bo_qua' })
  assert.deepEqual(ghim(I2), { nha: 'cloudflare' }, 'key đang bị chặn vì thiếu Account ID bị ghim')
  assert.deepEqual(await rq('key.xacNhanNoiNhan', { nha: 'cloudflare', noiNhan: 'https://api.cloudflare.com' } as any), { ok: false, ma: 'khong_co' })
  // Khôi phục Account ID rồi nạp lại: key đó VẪN phải được xác nhận riêng.
  await tatKeyApi()
  const host2 = hostMoi({ 'keyApi.keys': meta(true) }, { ...(host.data().secrets as Record<string, string>) })
  const w2 = await dungWorker(host2)
  const ds2 = Object.fromEntries((await w2.rq('key.ds')).keys.map((d: any) => [d.id, d.khoaGui]))
  assert.deepEqual(ds2, { [KID]: null, [I2]: 'chua_xac_nhan_noi_nhan', [I3]: 'chua_xac_nhan_noi_nhan' })
})

// ——— NHẸ (xác nhận hẹp lần 2) ———

test('NHẸ: nhà tự nhập đang chọn bị xóa khi đang có key nháp ở bước 3 → về bước 1 VÀ báo đã xóa key nháp', async () => {
  const { A, B, tc } = await haiMayVidu()
  const { rq, p } = await dungBang(tc)
  await rq('nha.them', { ten: 'Vidu', baseUrl: URL_A })
  await rq('nha.xacNhan', { id: ID, url: URL_A })
  await p.post('keyApi.doi', { luc: Date.now() })
  await p.settled()
  await denBuocDan(p, 'Vidu')
  const k = keyGia()
  await p.type({ label: 'Key' }, k)
  assert.deepEqual(await rq('nha.xoa', { id: ID }), { ok: true })
  await p.post('keyApi.doi', { luc: Date.now() })
  await p.settled()
  const s = chuCua(p)
  assert.ok(s.includes('bước 1/3'), 'bảng không về bước 1 khi nhà không còn')
  assert.equal(s.includes(k), false)
  assert.ok(s.includes('bảng đã xóa key nháp'), 'mất nhà làm mất key nháp mà không báo')
  assert.equal(A.nhan.length + B.nhan.length, 0)
})

test('NHẸ: key mang tiền tố của nhà khác → câu hỏi nêu TÊN MÁY sẽ nhận key trước khi bấm «Lưu vào …»', async () => {
  const { p } = await dungBang({})
  await denBuocDan(p, 'Groq')
  await p.type({ label: 'Key' }, 'sk-or-v1-' + keyGia())
  assert.ok(chuCua(p).includes('Bấm «Lưu vào OpenRouter»: key sẽ được gửi tới openrouter.ai để kiểm.'), 'không nêu tên máy nhận mới trước khi gửi')
})

test('cổng nơi nhận (đơn vị): nhà viết cứng mà ghim.goc là địa chỉ cũ (bản cập nhật đổi baseUrl) → noi_nhan_doi; ghim chưa có goc → chưa xác nhận', () => {
  const K = 'gsk_' + keyGia()
  assert.deepEqual(xetGui({ nha: 'groq', khoa: K, ghim: { nha: 'groq', goc: 'https://api.groq.old' } }), { ok: false, lyDo: 'noi_nhan_doi' })
  assert.deepEqual(xetGui({ nha: 'groq', khoa: K, ghim: { nha: 'groq' } }), { ok: false, lyDo: 'chua_xac_nhan_noi_nhan' })
  assert.deepEqual(xetGui({ nha: 'groq', khoa: K, ghim: { nha: 'groq', goc: 'https://api.groq.com' } }), { ok: true, base: 'https://api.groq.com/openai/v1', goc: 'https://api.groq.com' })
  // Ghim trong kho bí mật: goc phải là origin https đúng dạng; nhà tự nhập thì goc khớp origin của url.
  assert.deepEqual(docGhim(JSON.stringify({ nha: ID, url: URL_A, goc: 'https://api-vidu.com' })), { loai: 'hong' })
  assert.deepEqual(docGhim(JSON.stringify({ nha: 'groq', goc: 'http://api.groq.com' })), { loai: 'hong' })
  assert.deepEqual(docGhim(JSON.stringify({ nha: 'groq', goc: 'https://api.groq.com/openai' })), { loai: 'hong' })
  assert.deepEqual(docGhim(JSON.stringify({ nha: ID, url: URL_A, goc: 'https://api.vidu.com' })), { loai: 'co', g: { nha: ID, url: URL_A, goc: 'https://api.vidu.com' } })
})

test('cổng nơi nhận (đơn vị): goiRa chỉ gắn key bằng phiếu do phieuGui dựng, đúng URL của phiếu; phiếu giả hay URL khác → noi_nhan_lech, máy nhận 0', async () => {
  const M = await mayGia((_q, r) => traJson(r, 200, { data: [] }))
  const g = taoGoiRa(() => ['https://api.groq.com/openai/v1'], { doiDich: doiDichThu({ groq: M.url }), dichThu: () => [M.url] })
  const K = 'gsk_' + keyGia()
  const pg = phieuGui({ nha: 'groq', khoa: K, ghim: { nha: 'groq', goc: 'https://api.groq.com' } }, '/models')
  assert.ok(pg.ok && laPhieu(pg.phieu))
  if (!pg.ok) return
  const laLech = (e: unknown) => e instanceof LoiGoiRa && e.ma === 'noi_nhan_lech'
  await assert.rejects(g(pg.phieu.url, { phieu: { ...pg.phieu } as any }), laLech)
  await assert.rejects(g('https://api.groq.com/openai/v1/chat/completions', { phieu: pg.phieu }), laLech)
  assert.equal(M.nhan.length, 0, 'goiRa gửi key bằng phiếu giả hay tới URL khác URL của phiếu')
  // Đối chứng: đúng phiếu, đúng URL → gửi, header mang key.
  const r = await g(pg.phieu.url, { phieu: pg.phieu })
  assert.equal(r.status, 200)
  assert.equal(M.nhan[0].headers.authorization, `Bearer ${K}`)
})

// ——— VỪA: sửa ô khi đang lưu ———

/** Chờ `p` tối đa `ms`: bản đổi làm bảng không tới bước cần chờ thì TRƯỢT ngay, không treo tới hết giờ của bộ chạy. */
async function coHan<T>(p: Promise<T>, viec: string, ms = 15_000): Promise<T> {
  let hen: ReturnType<typeof setTimeout> | undefined
  return Promise.race([p, new Promise<T>((_, loi) => (hen = setTimeout(() => loi(new Error(`quá ${ms} ms: ${viec}`)), ms)))]).finally(() => clearTimeout(hen))
}

test('VỪA: đang chờ kiểm lại (Google 401 lần đầu) mà gõ key mới → câu chờ cũ mất ngay; xong lượt cũ thì không còn câu chờ, kết quả lượt cũ báo ở đầu bảng', async () => {
  let lan = 0
  const G = await mayGia((_q, r) => traJson(r, lan++ === 0 ? 401 : 200, { data: [] }))
  let tha!: () => void
  let vao!: () => void
  const daVao = new Promise<void>((r) => (vao = r))
  // Bảng đợi phía mình (không giữ yêu cầu nào) tới lúc worker kiểm lại: phép thử giữ chỗ đợi đó.
  panelModule.choKichHoat.cho = () => new Promise<void>((r) => ((tha = r), vao()))
  const { p } = await dungBang({ baseThu: { google: G.url }, dichThem: [G.url], kichHoatMs: 0 })
  await denBuocDan(p, 'Google AI Studio (Gemini)')
  await p.type({ label: 'Key' }, 'AIza' + keyGia())
  const bam = p.press({ type: 'Button', text: 'Kiểm và lưu' })
  await coHan(daVao, 'bảng không tới bước chờ kích hoạt')
  await p.settled()
  assert.ok(chuCua(p).includes('Đang chờ rồi kiểm lại'), 'không thấy câu chờ của lượt đang chạy')
  await p.type({ label: 'Key' }, 'x'.repeat(20))
  assert.equal(chuCua(p).includes('Đang chờ rồi kiểm lại'), false, 'sửa ô khi đang lưu vẫn còn câu chờ của lượt cũ')
  assert.ok(chuCua(p).includes('Đang lưu và kiểm key trước đó'), 'không có dòng «đang xử lý» riêng')
  tha()
  await coHan(bam, 'lượt lưu không xong')
  await p.settled()
  const s = chuCua(p)
  assert.equal(s.includes('Đang chờ rồi kiểm lại'), false, 'câu chờ của lượt cũ còn sau khi xong')
  assert.equal(s.includes('Đang lưu và kiểm'), false)
  assert.ok(s.includes('Key bạn bấm «Kiểm và lưu» trước đó:'), 'kết quả lượt cũ bị mất')
})

// ——— VỪA: chờ kích hoạt Google ———

/** Máy giả Google: `/models` theo kịch bản từng lượt (`giu`: giữ phản hồi tới khi phép thử thả), `/chat` trả 200. */
async function mayGoogle(kich: (lan: number) => 'ok' | '401' | '503' | 'ngat' | 'giu') {
  let lan = 0
  const giu: { tha: ((st: number) => void) | null; vao: Promise<void> } = { tha: null, vao: Promise.resolve() }
  let bao!: () => void
  giu.vao = new Promise<void>((r) => (bao = r))
  const M = await mayGia((q, r) => {
    if (!q.url?.endsWith('/models')) return traJson(r, 200, choiceOk())
    const k = kich(lan++)
    if (k === 'ngat') return void q.socket.destroy()
    if (k === 'giu') return void ((giu.tha = (st) => traJson(r, st, { data: [] })), bao())
    traJson(r, k === 'ok' ? 200 : k === '503' ? 503 : 401, { data: [] })
  })
  return Object.assign(M, { giu, soModels: () => M.nhan.filter((n) => n.url.endsWith('/models')).length })
}
const GOC_GOOGLE = 'https://generativelanguage.googleapis.com'
const themGoogle = (rq: (t: string, i?: unknown) => Promise<any>) => rq('key.them', { nha: 'google', nhan: '', khoa: 'AIza' + keyGia(), noiNhan: GOC_GOOGLE })
const ngu = (ms: number) => new Promise((r) => setTimeout(r, ms))
const tcG = (G: { url: string }, them: TuyChonKeyApi = {}): TuyChonKeyApi => ({ baseThu: { google: G.url }, dichThem: [G.url], kichHoatMs: 0, ...them })

// Mô hình (docs/PHUONG-AN-NOI-NHAN-KEY.md §10): KHÔNG hẹn giờ phía worker; lượt kiểm lại có MÃ LƯỢT, chỉ chạy khi có người hỏi
// sau phút chờ; mọi lối ra xóa mục; kết quả chỉ áp khi lượt còn hiện hành.

test('VỪA: key Google mới 401 lần đầu → «Chờ kích hoạt» (không «Key không dùng được», cổng không dùng key); hỏi theo mã lượt sau phút chờ, 200 → đạt', async () => {
  const G = await mayGoogle((l) => (l === 0 ? '401' : 'ok'))
  const host = hostMoi()
  const { rq } = await dungWorker(host, tcG(G, { kichHoatMs: 400 }))
  const { id } = await themGoogle(rq)
  const r1 = await rq('key.thu', { id })
  assert.equal(r1.ma, 'cho_kich_hoat')
  assert.equal(r1.conMs, 400)
  assert.equal(typeof r1.luotCho, 'number')
  const d = (await rq('key.ds')).keys[0]
  assert.equal(d.choKichHoat, true)
  assert.equal(d.nghiDen, null, '401 lần đầu của key Google mới bị coi là key hỏng')
  assert.equal(panelModule.mauKey(d).chu, 'Chờ kích hoạt')
  await rq('model.dat', { dich: 'google/m', bat: true })
  assert.notEqual((await goiQuaCong(rq, host, 'google/m')).status, 200)
  assert.equal(G.nhan.filter((n) => !n.url.endsWith('/models')).length, 0, 'cổng dùng key đang chờ kích hoạt')
  // Không có gì tự chạy: chờ quá phút chờ mà không ai hỏi thì không gửi.
  await ngu(500)
  assert.equal(G.soModels(), 1, 'worker tự gửi lại khi không ai hỏi')
  assert.deepEqual(await coHan(rq('key.thu', { id, luotCho: r1.luotCho }), 'kết quả lượt kiểm lại'), { ok: true })
  assert.equal(G.soModels(), 2)
  assert.equal((await rq('key.ds')).keys[0].choKichHoat, false)
})

test('VỪA (xác nhận hẹp lần 2): trong phút chờ bấm «Thử key» liền, kể cả khi lượt kiểm lại đang chờ phản hồi → KHÔNG gửi thêm, không kết luận hỏng; chỉ lượt kiểm lại quyết', async () => {
  const G = await mayGoogle((l) => (l === 0 ? '401' : 'giu'))
  const { rq } = await dungWorker(hostMoi(), tcG(G, { kichHoatMs: 1_500 }))
  const { id } = await themGoogle(rq)
  const r1 = await rq('key.thu', { id })
  for (let i = 0; i < 3; i++) assert.equal((await coHan(rq('key.thu', { id }), '«Thử key» trong phút chờ', 5_000)).ma, 'cho_kich_hoat')
  assert.equal((await rq('key.thu', { id, luotCho: r1.luotCho })).ma, 'cho_kich_hoat', 'hỏi theo mã lượt trước phút chờ vẫn gửi')
  assert.equal(G.soModels(), 1, '«Thử key» trong phút chờ vẫn gửi key đi')
  await ngu(1_600)
  // Sau phút chờ: lần bấm tay CHÍNH LÀ lượt kiểm lại (đang bị giữ); bảng hỏi theo mã lượt dùng chung, không gửi thêm.
  const pBam = rq('key.thu', { id })
  await coHan(G.giu.vao, 'không có lượt kiểm lại')
  const pBang = rq('key.thu', { id, luotCho: r1.luotCho })
  await ngu(50)
  assert.equal(G.soModels(), 2)
  assert.equal((await rq('key.ds')).keys[0].choKichHoat, true, 'khóa chờ bị bỏ khi lượt kiểm lại còn chờ phản hồi')
  G.giu.tha!(401)
  const [a, b] = await coHan(Promise.all([pBam, pBang]), 'kết quả lượt kiểm lại')
  assert.deepEqual(a, { ok: false, ma: 'key_hong', chacSai: true })
  assert.deepEqual(b, { ok: false, ma: 'key_hong', chacSai: true })
  assert.equal(G.soModels(), 2)
})

test('VỪA (xác nhận hẹp lần 2): lưu gặp 503, sau đó bấm tay «Thử key» gặp 401 → chờ kích hoạt; hỏi theo mã lượt sau phút chờ thì kiểm lại và ghi kết quả', async () => {
  const G = await mayGoogle((l) => (l === 0 ? '503' : l === 1 ? '401' : 'ok'))
  const { rq } = await dungWorker(hostMoi(), tcG(G))
  const { id } = await themGoogle(rq)
  assert.equal((await rq('key.thu', { id })).ma, 'nha_5xx')
  const r = await rq('key.thu', { id })
  assert.equal(r.ma, 'cho_kich_hoat')
  assert.deepEqual(await coHan(rq('key.thu', { id, luotCho: r.luotCho }), 'kết quả lượt kiểm lại'), { ok: true })
  const d = (await rq('key.ds')).keys[0]
  assert.equal(d.daKiem, true)
  assert.equal(d.choKichHoat, false)
  assert.equal(G.soModels(), 3)
})

test('VỪA (xác nhận hẹp lần 3): lượt kiểm lại đã có kết quả (do bấm tay) → bảng hỏi theo mã lượt nhận đúng kết quả đó (200 và 401), không gửi thêm; hỏi lại thì «lượt hết»', async () => {
  for (const lan2 of ['ok', '401'] as const) {
    const G = await mayGoogle((l) => (l === 0 ? '401' : lan2))
    const { rq } = await dungWorker(hostMoi(), tcG(G))
    const { id } = await themGoogle(rq)
    const r = await rq('key.thu', { id })
    const ketQua = lan2 === 'ok' ? { ok: true } : { ok: false, ma: 'key_hong', chacSai: true }
    // Bấm tay sau phút chờ: chính là lượt kiểm lại.
    assert.deepEqual(await rq('key.thu', { id }), ketQua, lan2)
    assert.equal((await rq('key.ds')).keys[0].choKichHoat, false)
    assert.deepEqual(await coHan(rq('key.thu', { id, luotCho: r.luotCho }), 'kết quả đã giữ'), ketQua, `${lan2}: bảng không nhận kết quả của lượt kiểm lại`)
    assert.equal(G.soModels(), 2, `${lan2}: bảng hỏi muộn làm worker gửi thêm`)
    assert.deepEqual(await rq('key.thu', { id, luotCho: r.luotCho }), { ok: false, ma: 'luot_het' })
    assert.equal(G.soModels(), 2)
    await tatKeyApi()
  }
})

test('VỪA (xác nhận hẹp lần 3): bấm thử tay XEN giữa lúc lượt kiểm lại có kết quả và lúc bảng lấy → kết quả mới thay; bảng nhận «lượt hết», KHÔNG áp kết quả cũ (không xóa key đã đạt)', async () => {
  for (const lan2 of ['ok', '401'] as const) {
    const G = await mayGoogle((l) => (l === 0 ? '401' : l === 1 ? lan2 : 'ok'))
    const { rq } = await dungWorker(hostMoi(), tcG(G))
    const { id } = await themGoogle(rq)
    const r = await rq('key.thu', { id })
    await rq('key.thu', { id }) // lượt kiểm lại (do bấm tay)
    assert.deepEqual(await rq('key.thu', { id }), { ok: true }) // bấm thử lần nữa: lần gửi thường, đạt
    assert.equal(G.soModels(), 3)
    assert.deepEqual(await rq('key.thu', { id, luotCho: r.luotCho }), { ok: false, ma: 'luot_het' }, `${lan2}: bảng nhận kết quả cũ`)
    const d = (await rq('key.ds')).keys[0]
    assert.equal(d.daKiem, true)
    assert.equal(G.soModels(), 3)
    await tatKeyApi()
  }
})

test('VỪA (phản biện Opus): hai «Thử key» đồng thời khi phản hồi 401 đầu còn chưa về → chỉ MỘT lần gửi; một lượt kiểm lại', async () => {
  const G = await mayGoogle((l) => (l === 0 ? 'giu' : 'ok'))
  const { rq } = await dungWorker(hostMoi(), tcG(G))
  const { id } = await themGoogle(rq)
  const p1 = rq('key.thu', { id })
  const p2 = rq('key.thu', { id })
  await coHan(G.giu.vao, 'lần gửi đầu không tới máy giả')
  await ngu(100)
  assert.equal(G.soModels(), 1, 'hai lời gọi đồng thời đều gửi key')
  G.giu.tha!(401)
  const [r1, r2] = await coHan(Promise.all([p1, p2]), 'hai lời gọi không xong')
  assert.equal(r1.ma, 'cho_kich_hoat')
  assert.equal(r2.luotCho, r1.luotCho)
  assert.deepEqual(await coHan(rq('key.thu', { id, luotCho: r1.luotCho }), 'kết quả lượt kiểm lại'), { ok: true })
  assert.equal(G.soModels(), 2, 'kiểm lại nhiều hơn một lần')
})

test('VỪA: kiểm lại lỗi mạng → bỏ trạng thái chờ, «Chưa kiểm»; 401 sau đó mở lượt MỚI (mã khác), lượt cũ «hết», lượt mới 401 → key hỏng chắc chắn', async () => {
  const G = await mayGoogle((l) => (l === 0 ? '401' : l === 1 ? 'ngat' : '401'))
  const { rq } = await dungWorker(hostMoi(), tcG(G))
  const { id } = await themGoogle(rq)
  const r1 = await rq('key.thu', { id })
  assert.equal((await coHan(rq('key.thu', { id, luotCho: r1.luotCho }), 'kết quả lượt kiểm lại')).ma, 'khong_ket_noi')
  const d = (await rq('key.ds')).keys[0]
  assert.equal(d.choKichHoat, false)
  assert.equal(panelModule.mauKey(d).chu, 'Chưa kiểm')
  const r2 = await rq('key.thu', { id })
  assert.equal(r2.ma, 'cho_kich_hoat')
  assert.notEqual(r2.luotCho, r1.luotCho)
  assert.deepEqual(await rq('key.thu', { id, luotCho: r1.luotCho }), { ok: false, ma: 'luot_het' })
  assert.deepEqual(await coHan(rq('key.thu', { id, luotCho: r2.luotCho }), 'kết quả lượt kiểm lại'), { ok: false, ma: 'key_hong', chacSai: true })
})

test('VỪA (xác nhận hẹp lần 3): «Tạm tắt» hay xóa key trong phút chờ → không bao giờ gửi lại, không đánh dấu đã kiểm; bật lại không làm sống lượt cũ', async () => {
  const G = await mayGoogle((l) => (l <= 1 ? '401' : 'ok'))
  const { rq } = await dungWorker(hostMoi(), tcG(G))
  const { id } = await themGoogle(rq)
  const r = await rq('key.thu', { id })
  assert.deepEqual(await rq('key.bat', { id, bat: false }), { ok: true })
  await ngu(100)
  assert.deepEqual(await rq('key.thu', { id, luotCho: r.luotCho }), { ok: false, ma: 'luot_het' })
  assert.deepEqual(await rq('key.bat', { id, bat: true }), { ok: true })
  assert.deepEqual(await rq('key.thu', { id, luotCho: r.luotCho }), { ok: false, ma: 'luot_het' }, 'bật lại làm sống lượt cũ')
  assert.equal(G.soModels(), 1, 'key đã tắt vẫn bị gửi lại')
  assert.equal((await rq('key.ds')).keys[0].daKiem, false)
  // Xóa key trong phút chờ: cũng không gửi.
  const { id: id2 } = await themGoogle(rq)
  const r2 = await rq('key.thu', { id: id2 })
  assert.equal(r2.ma, 'cho_kich_hoat')
  await rq('key.xoa', { id: id2 })
  assert.deepEqual(await rq('key.thu', { id: id2, luotCho: r2.luotCho }), { ok: false, ma: 'luot_het' })
  assert.equal(G.soModels(), 2)
})

test('VỪA (xác nhận hẹp lần 3): tắt key khi lượt kiểm lại đang chờ phản hồi → phản hồi về sau KHÔNG được áp (không đánh dấu đã kiểm)', async () => {
  const G = await mayGoogle((l) => (l === 0 ? '401' : 'giu'))
  const { rq } = await dungWorker(hostMoi(), tcG(G))
  const { id } = await themGoogle(rq)
  const r = await rq('key.thu', { id })
  const p = rq('key.thu', { id, luotCho: r.luotCho })
  await coHan(G.giu.vao, 'không có lượt kiểm lại')
  await rq('key.bat', { id, bat: false })
  G.giu.tha!(200)
  assert.deepEqual(await coHan(p, 'kết quả lượt kiểm lại'), { ok: false, ma: 'luot_het' })
  assert.equal((await rq('key.ds')).keys[0].daKiem, false, 'phản hồi của lượt đã hủy vẫn được áp')
})

test('VỪA (xác nhận hẹp lần 3): phản hồi của lượt CŨ về sau khi đã có lượt MỚI → không được áp, không xóa lượt mới; lượt mới vẫn hỏi được', async () => {
  // Lần 0: 401 (lượt 1). Lần 1: lượt kiểm lại của lượt 1, bị giữ. Lần 2: gửi thường sau khi tắt/bật, 401 (lượt 2). Lần 3: 200.
  const G = await mayGoogle((l) => (l === 0 || l === 2 ? '401' : l === 1 ? 'giu' : 'ok'))
  const { rq } = await dungWorker(hostMoi(), tcG(G))
  const { id } = await themGoogle(rq)
  const r1 = await rq('key.thu', { id })
  const p1 = rq('key.thu', { id, luotCho: r1.luotCho })
  await coHan(G.giu.vao, 'không có lượt kiểm lại')
  await rq('key.bat', { id, bat: false })
  await rq('key.bat', { id, bat: true })
  const r2 = await rq('key.thu', { id })
  assert.equal(r2.ma, 'cho_kich_hoat')
  assert.notEqual(r2.luotCho, r1.luotCho)
  G.giu.tha!(200)
  assert.deepEqual(await coHan(p1, 'kết quả lượt cũ'), { ok: false, ma: 'luot_het' })
  const d = (await rq('key.ds')).keys[0]
  assert.equal(d.daKiem, false, 'phản hồi 200 của lượt cũ được áp sau khi đã có lượt mới')
  assert.equal(d.choKichHoat, true, 'lượt cũ xóa mất lượt mới')
  assert.deepEqual(await coHan(rq('key.thu', { id, luotCho: r2.luotCho }), 'kết quả lượt mới'), { ok: true })
  assert.equal(G.soModels(), 4)
})

test('NHẸ (phản biện Opus): mã lượt không lặp lại sau khi plugin tải lại → bảng cũ hỏi theo mã của phiên trước nhận «lượt hết»', async () => {
  const G = await mayGoogle(() => '401')
  const host = hostMoi()
  const w1 = await dungWorker(host, tcG(G))
  const { id } = await themGoogle(w1.rq)
  const r1 = await w1.rq('key.thu', { id })
  await tatKeyApi()
  const w2 = await dungWorker(host, tcG(G))
  const r2 = await w2.rq('key.thu', { id })
  assert.equal(r2.ma, 'cho_kich_hoat')
  assert.notEqual(r2.luotCho, r1.luotCho, 'mã lượt lặp lại sau khi tải lại plugin')
  assert.deepEqual(await w2.rq('key.thu', { id, luotCho: r1.luotCho }), { ok: false, ma: 'luot_het' })
  assert.equal(G.soModels(), 2)
})

test('NHẸ (phản biện Opus): «Tạm tắt» khi lần «Thử key» thường còn chờ phản hồi → 401 về sau KHÔNG mở lượt chờ, không áp gì; bật lại không có lượt nào sống', async () => {
  const G = await mayGoogle((l) => (l === 0 ? 'giu' : 'ok'))
  const { rq } = await dungWorker(hostMoi(), tcG(G))
  const { id } = await themGoogle(rq)
  const p = rq('key.thu', { id })
  await coHan(G.giu.vao, 'lần gửi đầu không tới máy giả')
  await rq('key.bat', { id, bat: false })
  G.giu.tha!(401)
  assert.deepEqual(await coHan(p, 'kết quả lần gửi'), { ok: false, ma: 'luot_het' })
  await rq('key.bat', { id, bat: true })
  const d = (await rq('key.ds')).keys[0]
  assert.equal(d.choKichHoat, false, 'lần gửi của key đã tắt vẫn mở lượt chờ')
  assert.equal(d.nghiDen, null)
  assert.equal(G.soModels(), 1)
})

test('VỪA (xác nhận hẹp lần 3): lượt chờ quá hạn (máy ngủ) → không gì tự chạy, hỏi theo mã lượt nhận «lượt hết»; phản hồi của lượt đã quá hạn không được áp; thử tay sau đó gửi đúng một lần', async () => {
  const G = await mayGoogle((l) => (l === 0 ? '401' : l === 1 ? 'giu' : 'ok'))
  let t = Date.now()
  const { rq } = await dungWorker(hostMoi(), tcG(G, { now: () => t }))
  const { id } = await themGoogle(rq)
  const r = await rq('key.thu', { id })
  assert.equal((await rq('key.ds')).keys[0].choKichHoat, true)
  // Lượt kiểm lại bắt đầu, rồi máy «ngủ» quá 5 phút trước khi phản hồi về.
  const p = rq('key.thu', { id, luotCho: r.luotCho })
  await coHan(G.giu.vao, 'không có lượt kiểm lại')
  t += 5 * 60_000 + 1
  const d = (await rq('key.ds')).keys[0]
  assert.equal(d.choKichHoat, false, 'trạng thái chờ kích hoạt không hết hạn')
  assert.equal(panelModule.mauKey(d).chu, 'Chưa kiểm')
  G.giu.tha!(401)
  assert.deepEqual(await coHan(p, 'kết quả lượt kiểm lại'), { ok: false, ma: 'luot_het' })
  const d2 = (await rq('key.ds')).keys[0]
  assert.equal(d2.nghiDen, null, 'phản hồi 401 của lượt đã quá hạn vẫn cho key nghỉ')
  assert.equal(d2.maLoi, null)
  assert.deepEqual(await rq('key.thu', { id, luotCho: r.luotCho }), { ok: false, ma: 'luot_het' })
  assert.deepEqual(await rq('key.thu', { id }), { ok: true })
  assert.equal(G.soModels(), 3)
})

// ——— VỪA: thành công chỉ khi lượt hoàn tất hợp lệ; ghi nhận qua khởi động lại ———

test('VỪA: 200 với JSON hỏng hay luồng thiếu kết thúc → KHÔNG ghi «đã xác thực»; đối chứng hợp lệ thì ghi và báo worker', async () => {
  const daBao: string[] = []
  let kieu: 'hong' | 'cat' | 'tot' = 'hong'
  const A = await mayGia((_q, r) => {
    if (kieu === 'hong') return void (r.writeHead(200, { 'content-type': 'application/json' }), r.end('{hong'))
    if (kieu === 'cat') {
      r.writeHead(200, { 'content-type': 'text/event-stream' })
      return void r.end(`data: ${JSON.stringify({ id: 'x', object: 'chat.completion.chunk', created: 1, model: 'm', choices: [{ index: 0, delta: { content: 'a' }, finish_reason: null }] })}\n\n`)
    }
    traJson(r, 200, choiceOk())
  })
  const key = keyCua('groq', 'k1')
  const b = await dungCong({ baseUrl: { groq: A.url }, keys: [key], models: ['groq/m'], daXacThuc: (id) => daBao.push(id) })
  const goi = (stream: boolean) => goiCong(b, { body: { model: 'groq/m', stream, messages: [{ role: 'user', content: 'x' }] } })
  await goi(false)
  assert.equal(b.cong.tinhTrangKey(key).daDuoc, false, '200 với thân hỏng bị tính là thành công')
  kieu = 'cat'
  await goi(true)
  assert.equal(b.cong.tinhTrangKey(key).daDuoc, false, 'luồng bị cắt bị tính là thành công')
  assert.deepEqual(daBao, [])
  kieu = 'tot'
  assert.equal((await goi(false)).status, 200)
  assert.equal(b.cong.tinhTrangKey(key).daDuoc, true)
  assert.deepEqual(daBao, ['k1'])
})

test('VỪA: lượt gọi thành công lúc bảng đóng → «đã xác thực» ghi ngay (không chờ bảng đọc danh sách), còn sau khởi động lại', async () => {
  const N = await mayGia((_q, r) => traJson(r, 200, choiceOk()))
  const host = hostMoi()
  const tc = { baseThu: { nvidia: N.url }, dichThem: [N.url] }
  const { rq } = await dungWorker(host, tc)
  const { id } = await rq('key.them', { nha: 'nvidia', nhan: '', khoa: 'nvapi-' + keyGia(), noiNhan: 'https://integrate.api.nvidia.com', xacNhanKey: 'https://integrate.api.nvidia.com' })
  await rq('model.dat', { dich: 'nvidia/m', bat: true })
  assert.equal((await goiQuaCong(rq, host, 'nvidia/m')).status, 200)
  // Không gọi key.ds: ghi nhận phải tự chạy khi lượt hoàn tất.
  for (let i = 0; i < 250 && (host.data().storage['keyApi.keys'] as any[])[0].kiemDat !== true; i++) await new Promise((r) => setTimeout(r, 20))
  assert.equal((host.data().storage['keyApi.keys'] as any[])[0].kiemDat, true, '«đã xác thực» chỉ được ghi khi bảng mở')
  await tatKeyApi()
  const w2 = await dungWorker(host, tc)
  const d = (await w2.rq('key.ds')).keys.find((x: any) => x.id === id)
  assert.equal(d.daKiem, true, 'khởi động lại làm mất bằng chứng lượt thành công đầu tiên')
})
