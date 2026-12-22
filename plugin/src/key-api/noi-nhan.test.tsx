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
import type { Cong } from './cong'

const KP = { panel: 'key-api' }
let panel: TestPanel | undefined
afterEach(async () => {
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
  // Thiếu danh sách id: lệnh sai hình dạng, không làm gì (PR #17 lần 7: mọi lệnh đổi trạng thái key kiểm hình dạng).
  assert.deepEqual(await rq('key.xacNhanNoiNhan', { nha: 'cloudflare', noiNhan: 'https://api.cloudflare.com' } as any), { ok: false, ma: 'lenh_sai' })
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

// ——— Kết quả gửi bất đồng bộ: MỘT điểm áp theo thế hệ (docs/PHUONG-AN-NOI-NHAN-KEY.md §10; xác nhận hẹp Codex lần 4) ———

/** Máy giả điều khiển được: `/models` (và `/chat/completions`) theo kịch bản từng lượt. `giuTieuDe`: không trả gì tới khi thả;
 *  `giuThan`: gửi tiêu đề + một phần thân rồi giữ, thả thì kết thúc thân. `soModels`: số lần gọi `/models`. */
type Kich = 'ok' | '401' | '503' | { giu: 'tieuDe' | 'than'; st: number }
async function mayDieuKhien(kich: (lan: number) => Kich) {
  let lan = 0
  const giu: { tha: (() => void) | null; vao: Promise<void>; bao: () => void } = { tha: null, vao: Promise.resolve(), bao: () => {} }
  const moiVao = () => (giu.vao = new Promise<void>((r) => (giu.bao = r)))
  moiVao()
  const M = await mayGia((q, r) => {
    const k = kich(lan++)
    if (typeof k === 'object') {
      const than = q.url?.endsWith('/models') ? { data: [] } : choiceOk()
      if (k.giu === 'tieuDe') giu.tha = () => traJson(r, k.st, than)
      else {
        // Thân HỢP LỆ cắt đôi (lượt chat phải là phản hồi chat thật, không thì cổng không coi là thành công: phép thử suông).
        const s = JSON.stringify(than)
        r.writeHead(k.st, { 'content-type': 'application/json' })
        r.write(s.slice(0, 8))
        giu.tha = () => r.end(s.slice(8))
      }
      return void giu.bao()
    }
    if (!q.url?.endsWith('/models')) return traJson(r, 200, choiceOk())
    traJson(r, k === 'ok' ? 200 : k === '503' ? 503 : 401, { data: [] })
  })
  return Object.assign(M, { giu, moiVao, soModels: () => M.nhan.filter((n) => n.url.endsWith('/models')).length })
}
const GOC_GOOGLE = 'https://generativelanguage.googleapis.com'
const themGoogle = (rq: (t: string, i?: unknown) => Promise<any>) => rq('key.them', { nha: 'google', nhan: '', khoa: 'AIza' + keyGia(), noiNhan: GOC_GOOGLE })
const themGroq = (rq: (t: string, i?: unknown) => Promise<any>) => rq('key.them', { nha: 'groq', nhan: '', khoa: 'gsk_' + keyGia(), noiNhan: 'https://api.groq.com' })
/** Như `themGroq` nhưng trượt NGAY khi thêm key không được (bản đổi làm hỏng key.them thì phép thử không chờ máy giả tới hết
 *  giờ: nhiều lần chờ 15 giây cộng lại vượt trần 180 giây mỗi ca cố ý sai — CI 113e48b, xh-9h và lb-4 QUÁ GIỜ). */
const themGroqChac = async (rq: (t: string, i?: unknown) => Promise<any>) => {
  const kq = await themGroq(rq)
  assert.ok(kq?.ok && typeof kq.id === 'string', `phép thử suông: thêm key không được: ${JSON.stringify(kq)}`)
  return kq as { ok: true; id: string }
}
const ngu = (ms: number) => new Promise((r) => setTimeout(r, ms))

test('VỪA (cắt phạm vi lần 5): mọi 401 như nhau — key Google vừa tạo trả 401 ở giây 0, 59, 60, 61 đều «bị từ chối», không trạng thái «lần đầu»; 200 sau đó → đạt; không ai tự gửi lại, không xóa, không tắt key', async () => {
  const G = await mayDieuKhien((l) => (l <= 3 ? '401' : 'ok'))
  let t = Date.now()
  const { rq } = await dungWorker(hostMoi(), { baseThu: { google: G.url }, dichThem: [G.url], now: () => t })
  const { id } = await themGoogle(rq)
  const t0 = t
  for (const giay of [0, 59, 60, 61]) {
    t = t0 + giay * 1000
    assert.deepEqual(await rq('key.thu', { id }), { ok: false, ma: 'key_hong' }, `401 ở giây ${giay} không nói cùng một câu «bị từ chối»`)
    const d = (await rq('key.ds')).keys[0]
    assert.ok(d && d.bat && !d.choXoa, `giây ${giay}: key bị xóa / tắt sau 401`)
  }
  await ngu(200)
  assert.equal(G.soModels(), 4, 'worker tự gửi lại')
  assert.deepEqual(await rq('key.thu', { id }), { ok: true })
  const d = (await rq('key.ds')).keys[0]
  assert.equal(d.daKiem, true)
  assert.equal(d.nghiDen, null, 'đạt mà còn nghỉ vì bị từ chối')
})

/** Lối ra trạng thái xảy ra trong lúc một lần gửi đang chạy. */
const LOI_RA = ['tat', 'tatBat', 'xoa', 'plugin'] as const
async function gayLoiRa(loai: (typeof LOI_RA)[number], rq: (t: string, i?: unknown) => Promise<any>, id: string) {
  if (loai === 'tat') await rq('key.bat', { id, bat: false })
  if (loai === 'tatBat') {
    await rq('key.bat', { id, bat: false })
    await rq('key.bat', { id, bat: true })
  }
  if (loai === 'xoa') await rq('key.xoa', { id })
  if (loai === 'plugin') await tatKeyApi()
}

test('VỪA (xác nhận hẹp lần 4): liệt kê xen kẽ — mỗi lối ra (tắt, tắt→bật, xóa, tắt plugin) × mỗi thời điểm (chờ tiêu đề, đang đọc thân) × 200/401: kết quả cũ KHÔNG được áp', async () => {
  for (const loai of LOI_RA)
    for (const luc of ['tieuDe', 'than'] as const)
      for (const st of [200, 401]) {
        const ten = `${loai}/${luc}/${st}`
        const G = await mayDieuKhien((l) => (l === 0 ? { giu: luc, st } : 'ok'))
        const host = hostMoi()
        const tc = { baseThu: { groq: G.url }, dichThem: [G.url] }
        const { rq } = await dungWorker(host, tc)
        const { id } = await themGroq(rq)
        const p = rq('key.thu', { id })
        await coHan(G.giu.vao, `${ten}: lần gửi không tới máy giả`)
        await gayLoiRa(loai, rq, id)
        G.giu.tha!()
        const kq = await coHan(p, `${ten}: lần gửi không xong`)
        assert.ok(kq.ma === 'luot_het' || kq.ma === 'da_tat', `${ten}: kết quả cũ được trả như kết quả thật (${JSON.stringify(kq)})`)
        // Không có gì được áp: chưa xác thực, không nghỉ, không lỗi.
        const rq2 = loai === 'plugin' ? (await dungWorker(host, tc)).rq : rq
        const d = (await rq2('key.ds')).keys.find((x: any) => x.id === id)
        if (loai !== 'xoa') {
          assert.equal(d.daKiem, false, `${ten}: kết quả cũ đánh dấu đã kiểm`)
          assert.equal(d.nghiDen, null, `${ten}: kết quả cũ cho key nghỉ`)
          assert.equal(d.maLoi, null, `${ten}: kết quả cũ ghi lỗi`)
        } else assert.equal(d, undefined)
        await tatKeyApi()
        await donDep()
      }
})

test('VỪA (xác nhận hẹp lần 4): tắt → bật → bấm thử TRƯỚC khi phản hồi cũ về → lần thử mới gửi riêng, không dùng chung lần cũ; phản hồi cũ (200 hay 401) không được áp', async () => {
  for (const st of [200, 401]) {
    const G = await mayDieuKhien((l) => (l === 0 ? { giu: 'tieuDe', st } : 'ok'))
    const { rq } = await dungWorker(hostMoi(), { baseThu: { groq: G.url }, dichThem: [G.url] })
    const { id } = await themGroq(rq)
    const pCu = rq('key.thu', { id })
    await coHan(G.giu.vao, 'lần gửi đầu không tới máy giả')
    await rq('key.bat', { id, bat: false })
    await rq('key.bat', { id, bat: true })
    const pMoi = rq('key.thu', { id })
    assert.deepEqual(await coHan(pMoi, 'lần thử mới'), { ok: true }, `${st}: lần thử mới dùng chung lần gửi trước khi tắt`)
    assert.equal(G.soModels(), 2)
    G.giu.tha!()
    assert.deepEqual(await coHan(pCu, 'lần thử cũ'), { ok: false, ma: 'luot_het' })
    const d = (await rq('key.ds')).keys[0]
    assert.equal(d.daKiem, true)
    assert.equal(d.nghiDen, null, `${st}: phản hồi cũ cho key nghỉ sau khi lần mới đã đạt`)
    await tatKeyApi()
  }
})

test('VỪA (phản biện Opus): hai «Thử key» đồng thời cùng phiên, cùng thế hệ → chỉ MỘT lần gửi, cả hai nhận cùng kết quả', async () => {
  const G = await mayDieuKhien(() => ({ giu: 'tieuDe', st: 200 }))
  const { rq } = await dungWorker(hostMoi(), { baseThu: { groq: G.url }, dichThem: [G.url] })
  const { id } = await themGroq(rq)
  const p1 = rq('key.thu', { id })
  const p2 = rq('key.thu', { id })
  await coHan(G.giu.vao, 'lần gửi không tới máy giả')
  await ngu(100)
  assert.equal(G.soModels(), 1, 'hai lời gọi đồng thời đều gửi key')
  G.giu.tha!()
  assert.deepEqual(await coHan(Promise.all([p1, p2]), 'hai lời gọi không xong'), [{ ok: true }, { ok: true }])
  assert.equal(G.soModels(), 1)
})

test('VỪA (xác nhận hẹp lần 4): lượt gọi của CỔNG hoàn tất sau khi key bị tắt → «đã xác thực» không được ghi (cổng cũng áp qua điểm áp duy nhất)', async () => {
  // Đối chứng (không tắt): cùng lượt gọi đó ghi «đã xác thực» — phép thử không đạt suông vì lượt gọi chưa từng thành công.
  for (const tat of [false, true]) {
    const N = await mayDieuKhien(() => ({ giu: 'than', st: 200 }))
    const host = hostMoi()
    const { rq } = await dungWorker(host, { baseThu: { nvidia: N.url }, dichThem: [N.url] })
    await rq('key.them', { nha: 'nvidia', nhan: '', khoa: 'nvapi-' + keyGia(), noiNhan: 'https://integrate.api.nvidia.com' })
    await rq('model.dat', { dich: 'nvidia/m', bat: true })
    await rq('cong.doiToken')
    const token = { gia: host.data().secrets['cong.token'] as string }
    const id = (await rq('key.ds')).keys[0].id
    const p = goiCong({ port: congHienTai()!.diaChi!.port, token }, { body: { model: 'nvidia/m', messages: [{ role: 'user', content: 'x' }] } })
    await coHan(N.giu.vao, 'lượt gọi không tới máy giả')
    if (tat) await rq('key.bat', { id, bat: false })
    N.giu.tha!()
    assert.equal((await coHan(p, 'lượt gọi không xong')).status, 200, `${tat}: lượt gọi không hoàn tất`)
    assert.equal(congHienTai()!.tinhTrangKey({ id, nha: 'nvidia', khoa: '', bat: !tat } as any).daDuoc, true, `${tat}: cổng không coi lượt là thành công (phép thử suông)`)
    await ngu(200)
    assert.equal((host.data().storage['keyApi.keys'] as any[])[0].kiemDat, !tat, tat ? 'lượt gọi của cổng ghi «đã xác thực» sau khi key bị tắt' : 'đối chứng: lượt thành công không ghi «đã xác thực»')
    // Phản biện Opus lần 4 (VỪA): bảng đọc danh sách cũng không suy / ghi «đã xác thực» từ cờ trong bộ nhớ của cổng.
    assert.equal((await rq('key.ds')).keys[0].daKiem, !tat, 'key.ds suy «đã kiểm» từ lượt cổng về sau khi tắt')
    await ngu(150)
    assert.equal((host.data().storage['keyApi.keys'] as any[])[0].kiemDat, !tat, 'key.ds ghi «đã xác thực» từ lượt cổng về sau khi tắt')
    await tatKeyApi()
    await donDep()
  }
})

// ——— Phản biện Opus lần 4 (tại 9f581b1): đường áp / đường gửi không qua thế hệ ———

/** Worker mà lần ghi `keyApi.keys` kế tiếp (sau khi gọi `giu()`) bị GIỮ tới khi `tha()`: xen lệnh vào giữa lúc đang ghi. */
async function dungWorkerGiuGhi(host: ReturnType<typeof hostMoi>, tc: TuyChonKeyApi = {}, khoaGiu = 'keyApi.keys') {
  let orcaW: any
  let cho: Promise<void> = Promise.resolve()
  let canGiu = false
  let tha: (() => void) | null = null
  let baoVao = () => {}
  let vao = Promise.resolve()
  const w = await mountWorker(
    {
      default: (orca: any) => {
        orcaW = orca
        const storage = {
          get: (k: string) => orca.storage.get(k),
          set: async (k: string, v: unknown) => {
            if (canGiu && k === khoaGiu) {
              canGiu = false
              const c = new Promise<void>((r) => (tha = r))
              // Chốt an toàn: phép thử trượt giữa chừng mà quên nhả thì sau 10 giây tự nhả — không để khóa ghi treo cả bộ
              // thử (gặp 20/12/2026 khi chạy nhanh: tatKeyApi chờ khóa ghi mãi).
              const hen = setTimeout(() => tha?.(), 10_000)
              baoVao()
              await c
              clearTimeout(hen)
            }
            await orca.storage.set(k, v)
          },
          delete: (k: string) => orca.storage.delete(k),
          keys: () => orca.storage.keys(),
          onDidChange: (f: any) => orca.storage.onDidChange(f)
        }
        cho = kichHoatKeyApi({ host: orca.host, settings: orca.settings, panels: orca.panels, log: (s: string) => orca.log(s), storage, secrets: orca.secrets } as any, { cong: 0, ghiCred: async () => true, ...tc })
      },
      deactivate: tatKeyApi
    } as any,
    { host }
  )
  await cho
  const giu = () => {
    canGiu = true
    vao = new Promise<void>((r) => (baoVao = r))
  }
  return { rq: (t: string, i?: unknown) => (w.request as any)(t, i, KP), giu, cho: () => vao, tha: () => tha?.(), orca: () => orcaW }
}

test('VỪA (xác nhận hẹp lần 5): hàng đợi theo key — «Thử key» bắt đầu lúc đang ghi lệnh tắt chỉ gửi SAU khi ghi xong (chụp thế hệ mới); phản hồi về lúc đang ghi chờ ghi xong rồi mới xét (luot_het); 200 và 401', async () => {
  for (const st of [200, 401]) {
    const G = await mayDieuKhien(() => ({ giu: 'tieuDe', st }))
    const W = await dungWorkerGiuGhi(hostMoi(), { baseThu: { groq: G.url }, dichThem: [G.url] })
    const { id } = await themGroq(W.rq)
    // (A) Bắt đầu thử trong lúc lệnh tắt đang ghi: không gửi gì tới khi ghi xong.
    W.giu()
    const pTat = W.rq('key.bat', { id, bat: false })
    await coHan(W.cho(), `${st}: lệnh tắt không tới bước ghi`)
    const pThu = W.rq('key.thu', { id })
    await ngu(200)
    const guiSom = G.nhan.length
    // Nhả ghi TRƯỚC khi kết luận: trượt mà còn giữ khóa ghi thì cả bộ thử treo.
    W.tha()
    assert.equal(guiSom, 0, `${st}: «Thử key» gửi key trong lúc lệnh tắt đang ghi`)
    await coHan(pTat, `${st}: lệnh tắt không xong`)
    await coHan(G.giu.vao, `${st}: lần thử không tới máy giả sau khi ghi xong`)
    G.giu.tha!()
    assert.deepEqual(await coHan(pThu, `${st}: lần thử không xong`), st === 200 ? { ok: true } : { ok: false, ma: 'key_hong' }, `${st}: lần thử chụp sau khi ghi xong không được áp`)
    const d = (await W.rq('key.ds')).keys[0]
    assert.equal(d.bat, false, `${st}: lệnh tắt bị mất`)
    assert.equal(d.daKiem, st === 200)
    // (B) Lần thử bắt đầu TRƯỚC lệnh tắt, phản hồi về TRONG LÚC đang ghi: chờ ghi xong rồi mới xét → không áp.
    const { id: id2 } = await themGroq(W.rq)
    G.moiVao()
    const pThu2 = W.rq('key.thu', { id: id2 })
    await coHan(G.giu.vao, `${st}: lần thử 2 không tới máy giả`)
    W.giu()
    const pTat2 = W.rq('key.bat', { id: id2, bat: false })
    await coHan(W.cho(), `${st}: lệnh tắt 2 không tới bước ghi`)
    let xong = false
    void pThu2.then(() => (xong = true))
    G.giu.tha!()
    await ngu(300)
    const xongSom = xong
    W.tha()
    assert.equal(xongSom, false, `${st}: kết quả được xét (và áp) khi lệnh tắt còn đang ghi`)
    await coHan(pTat2, `${st}: lệnh tắt 2 không xong`)
    assert.deepEqual(await coHan(pThu2, `${st}: lần thử 2 không xong`), { ok: false, ma: 'luot_het' }, `${st}: phản hồi về lúc đang ghi lệnh tắt vẫn được áp`)
    const d2 = (await W.rq('key.ds')).keys.find((x: any) => x.id === id2)
    assert.ok(d2.daKiem === false && d2.nghiDen === null && d2.maLoi === null, `${st}: ${JSON.stringify(d2)}`)
    // Đối chứng: thử tay SAU khi thao tác đã xong thì áp.
    G.moiVao()
    const pSau = W.rq('key.thu', { id: id2 })
    await coHan(G.giu.vao, `${st}: lần thử đối chứng không tới máy giả`)
    G.giu.tha!()
    assert.deepEqual(await coHan(pSau, `${st}: lần thử đối chứng không xong`), st === 200 ? { ok: true } : { ok: false, ma: 'key_hong' })
    await tatKeyApi()
    await donDep()
  }
})

test('VỪA (xác nhận hẹp lần 5): cổng chọn key lúc đang ghi lệnh tắt → KHÔNG gửi key (đang đổi trạng thái); đối chứng trước khi tắt thì gửi', async () => {
  const N = await mayGia((q, r) => (q.url?.endsWith('/models') ? traJson(r, 200, { data: [] }) : traJson(r, 200, choiceOk())))
  const host = hostMoi()
  const W = await dungWorkerGiuGhi(host, { baseThu: { nvidia: N.url }, dichThem: [N.url] })
  const { id } = await W.rq('key.them', { nha: 'nvidia', nhan: '', khoa: 'nvapi-' + keyGia(), noiNhan: 'https://integrate.api.nvidia.com', xacNhanKey: 'https://integrate.api.nvidia.com' })
  await W.rq('model.dat', { dich: 'nvidia/m', bat: true })
  const soChat = () => N.nhan.filter((n) => n.url.endsWith('/chat/completions')).length
  assert.equal((await goiQuaCong(W.rq, host, 'nvidia/m')).status, 200, 'đối chứng: cổng không gửi key đang bật')
  assert.equal(soChat(), 1)
  // Token đã có từ lượt đối chứng: lượt sau gọi thẳng cổng (không đổi token trong lúc khóa ghi đang bị giữ).
  const token = { gia: host.data().secrets['cong.token'] as string }
  W.giu()
  const pTat = W.rq('key.bat', { id, bat: false })
  try {
    await coHan(W.cho(), 'lệnh tắt không tới bước ghi')
    const r = await coHan(goiCong({ port: congHienTai()!.diaChi!.port, token }, { body: { model: 'nvidia/m', messages: [{ role: 'user', content: 'x' }] } }), 'lượt gọi không xong')
    assert.equal(soChat(), 1, 'cổng gửi key trong lúc lệnh tắt đang ghi')
    assert.notEqual(r.status, 200)
  } finally {
    W.tha()
  }
  await coHan(pTat, 'lệnh tắt không xong')
})

test('NHẸ (phản biện Opus lần 6): «Thử key» xếp hàng sau lệnh tắt đang ghi, rồi anh bấm «Xóa key» → lần thử KHÔNG gửi key (luot_het), máy nhận 0; key bị xóa', async () => {
  const G = await mayDieuKhien(() => 'ok')
  const W = await dungWorkerGiuGhi(hostMoi(), { baseThu: { groq: G.url }, dichThem: [G.url] })
  const { id } = await themGroq(W.rq)
  W.giu()
  const pTat = W.rq('key.bat', { id, bat: false })
  await coHan(W.cho(), 'lệnh tắt không tới bước ghi')
  const pThu = W.rq('key.thu', { id })
  await ngu(50)
  const pXoa = W.rq('key.xoa', { id })
  await ngu(50)
  W.tha()
  await coHan(pTat, 'lệnh tắt không xong')
  assert.deepEqual(await coHan(pThu, 'lần thử không xong'), { ok: false, ma: 'luot_het' })
  assert.equal(((await coHan(pXoa, 'lệnh xóa không xong')) as any).ok, true)
  assert.equal(G.nhan.length, 0, 'key tới máy nhận dù anh đã bấm xóa ngay sau')
  assert.ok(!(await W.rq('key.ds')).keys.some((x: any) => x.id === id))
})

/** Máy giả cho cổng: lượt `/chat/completions` đầu tiên giữ tiêu đề tới khi thả rồi trả `st` (mặc định 429); các lượt sau trả 200. */
async function mayGiu429(st = 429) {
  let baoVao = () => {}
  const vao = new Promise<void>((r) => (baoVao = r))
  let tha: (() => void) | null = null
  let lan = 0
  const M = await mayGia((q, r) => {
    if (q.url?.endsWith('/models')) return traJson(r, 200, { data: [] })
    if (lan++ > 0) return traJson(r, 200, choiceOk())
    tha = () => traJson(r, st, { error: st === 429 ? 'rate limit' : 'invalid api key' })
    baoVao()
  })
  return Object.assign(M, { vao, tha: () => tha!(), soChat: () => M.nhan.filter((n) => n.url.endsWith('/chat/completions')).length })
}

test('VỪA (phản biện Opus lần 4): chuỗi 2 ứng viên — key 2 bị tắt (hay tắt rồi bật) trong lúc key 1 đang gọi, key 1 trả 429 → cổng KHÔNG gửi key 2 theo ảnh chụp lúc chọn ứng viên; đối chứng không đổi thì gửi', async () => {
  for (const loai of ['khong', 'tat', 'tatBat'] as const) {
    const tat = loai !== 'khong'
    const N = await mayGiu429()
    const host = hostMoi()
    const { rq } = await dungWorker(host, { baseThu: { nvidia: N.url }, dichThem: [N.url] })
    const khoa = ['nvapi-' + keyGia(), 'nvapi-' + keyGia()]
    const ids: string[] = []
    for (const k of khoa) ids.push((await rq('key.them', { nha: 'nvidia', nhan: '', khoa: k, noiNhan: 'https://integrate.api.nvidia.com', xacNhanKey: 'https://integrate.api.nvidia.com' })).id)
    await rq('model.dat', { dich: 'nvidia/m', bat: true })
    const p = goiQuaCong(rq, host, 'nvidia/m')
    await coHan(N.vao, 'lượt gọi không tới máy giả')
    const dau = N.nhan.find((n) => n.url.endsWith('/chat/completions'))!
    const thu2 = String(dau.headers.authorization ?? '').includes(khoa[0]) ? 1 : 0
    if (tat) await rq('key.bat', { id: ids[thu2], bat: false })
    if (loai === 'tatBat') await rq('key.bat', { id: ids[thu2], bat: true })
    N.tha()
    await coHan(p, 'lượt gọi không xong').catch(() => null)
    assert.equal(N.soChat(), tat ? 1 : 2, tat ? `${loai}: cổng gửi key đã đổi trạng thái trong lúc chuỗi đang chạy` : 'đối chứng: cổng không thử ứng viên thứ hai')
    if (tat) assert.ok(!N.nhan.slice(1).some((n) => String(n.headers.authorization ?? '').includes(khoa[thu2])), 'key bị tắt tới máy nhận')
    await tatKeyApi()
    await donDep()
  }
})

test('NHẸ (phản biện Opus lần 4): xóa key khi lượt cổng đang bay, lượt về sau (429 hay 401) → bản lưu trạng thái KHÔNG dựng lại mục của key đã xóa; đối chứng không xóa thì có', async () => {
  for (const st of [429, 401])
  for (const xoa of [false, true]) {
    const N = await mayGiu429(st)
    const host = hostMoi()
    const { rq } = await dungWorker(host, { baseThu: { nvidia: N.url }, dichThem: [N.url] })
    const { id } = await rq('key.them', { nha: 'nvidia', nhan: '', khoa: 'nvapi-' + keyGia(), noiNhan: 'https://integrate.api.nvidia.com', xacNhanKey: 'https://integrate.api.nvidia.com' })
    await rq('model.dat', { dich: 'nvidia/m', bat: true })
    const p = goiQuaCong(rq, host, 'nvidia/m')
    await coHan(N.vao, 'lượt gọi không tới máy giả')
    if (xoa) assert.equal((await rq('key.xoa', { id })).ok, true)
    N.tha()
    await coHan(p, 'lượt gọi không xong').catch(() => null)
    await tatKeyApi()
    const luu = JSON.stringify(host.data().storage['keyApi.trangThai'] ?? null)
    assert.equal(luu.includes(id), !xoa, xoa ? `${st}: bản lưu còn trạng thái của key đã xóa: ${luu}` : `${st}: đối chứng: bản lưu không có trạng thái của key: ${luu}`)
    await donDep()
  }
})

/** Máy giả cho cổng theo kịch bản từng lượt `/chat/completions`: `giu` = giữ tiêu đề tới khi thả. */
async function mayKich(ds: { st: number; giu?: boolean }[]) {
  let lan = 0
  const giu = { tha: null as (() => void) | null, vao: Promise.resolve(), bao: () => {} }
  const M = await mayGia((q, r) => {
    if (q.url?.endsWith('/models')) return traJson(r, 200, { data: [] })
    const k = ds[Math.min(lan++, ds.length - 1)]
    const tra = () => (k.st === 200 ? traJson(r, 200, choiceOk()) : traJson(r, k.st, { error: { message: k.st === 401 ? 'invalid api key' : 'bad request' } }))
    if (!k.giu) return tra()
    giu.tha = tra
    giu.bao()
  })
  return Object.assign(M, { giu, cho: () => (giu.vao = new Promise<void>((r) => (giu.bao = r))) })
}

test('VỪA (phản biện Opus lần 5): lượt CỔNG đã gửi, key bị tắt rồi bật lại, nhà trả 401 → không cho nghỉ, không ghi «lỗi gần nhất»; trả 200 → không xóa «lỗi gần nhất» cũ; đối chứng không đổi thì áp', async () => {
  for (const st of [401, 200])
    for (const doi of [false, true]) {
      const ten = `${st}/${doi ? 'tắt→bật' : 'đối chứng'}`
      // 200: lượt đầu 400 để có «lỗi gần nhất» (không nghỉ), lượt hai giữ rồi trả 200.
      const N = await mayKich(st === 401 ? [{ st: 401, giu: true }] : [{ st: 400 }, { st: 200, giu: true }])
      const host = hostMoi()
      const { rq } = await dungWorker(host, { baseThu: { nvidia: N.url }, dichThem: [N.url] })
      const { id } = await rq('key.them', { nha: 'nvidia', nhan: '', khoa: 'nvapi-' + keyGia(), noiNhan: 'https://integrate.api.nvidia.com', xacNhanKey: 'https://integrate.api.nvidia.com' })
      await rq('model.dat', { dich: 'nvidia/m', bat: true })
      if (st === 200) {
        await goiQuaCong(rq, host, 'nvidia/m')
        assert.ok((await rq('key.ds')).keys[0].maLoi, `${ten}: lượt 400 không để lại «lỗi gần nhất» (phép thử suông)`)
      }
      const vao = N.cho()
      const p = goiQuaCong(rq, host, 'nvidia/m')
      await coHan(vao, `${ten}: lượt gọi không tới máy giả`)
      if (doi) {
        await rq('key.bat', { id, bat: false })
        await rq('key.bat', { id, bat: true })
      }
      N.giu.tha!()
      await coHan(p, `${ten}: lượt gọi không xong`).catch(() => null)
      const d = (await rq('key.ds')).keys[0]
      if (st === 401) {
        assert.equal(d.nghiDen === null, doi, `${ten}: nghỉ vì bị từ chối ${doi ? 'bị áp sau khi key đổi trạng thái' : 'không được áp (phép thử suông)'}`)
        assert.equal(d.maLoi === null, doi, `${ten}: «lỗi gần nhất» ${doi ? 'bị ghi sau khi key đổi trạng thái' : 'không được ghi'}`)
      } else assert.equal(d.maLoi === null, !doi, `${ten}: «lỗi gần nhất» ${doi ? 'bị xóa bởi lượt về sau khi key đổi trạng thái' : 'không được xóa khi lượt thành công'}`)
      await tatKeyApi()
      await donDep()
    }
})

test('NẶNG (xác nhận hẹp lần 5): 401 — kể cả về muộn sau một lần thử thành công hay sau khi tải lại plugin — KHÔNG xóa, KHÔNG tắt key', async () => {
  // (a) 401 rồi 200: key còn, đã kiểm.
  const G = await mayDieuKhien((l) => (l === 0 ? '401' : 'ok'))
  const host = hostMoi()
  const tc = { baseThu: { groq: G.url }, dichThem: [G.url] }
  const { rq } = await dungWorker(host, tc)
  const { id } = await themGroq(rq)
  assert.deepEqual(await rq('key.thu', { id }), { ok: false, ma: 'key_hong' }, 'kết quả 401 còn mang dữ liệu cho việc tự xóa')
  assert.deepEqual(await rq('key.thu', { id }), { ok: true })
  // (b) 401 về MUỘN sau khi tải lại plugin và một lần thử thành công: phiên cũ không áp gì, key còn nguyên.
  const H = await mayDieuKhien((l) => (l === 0 ? { giu: 'tieuDe', st: 401 } : 'ok'))
  const tc2 = { baseThu: { groq: H.url }, dichThem: [H.url] }
  await tatKeyApi()
  const w2 = await dungWorker(host, tc2)
  const pCu = w2.rq('key.thu', { id })
  await coHan(H.giu.vao, 'lần thử cũ không tới máy giả')
  await tatKeyApi()
  const w3 = await dungWorker(host, tc2)
  assert.deepEqual(await w3.rq('key.thu', { id }), { ok: true })
  H.giu.tha!()
  assert.equal((await coHan(pCu, 'lần thử cũ không xong')).ma, 'da_tat')
  const d = (await w3.rq('key.ds')).keys.find((x: any) => x.id === id)
  assert.ok(d && d.bat && !d.choXoa && d.daKiem && d.nghiDen === null, `401 về muộn làm mất / tắt / cho nghỉ key: ${JSON.stringify(d)}`)
})

test('NẶNG (xác nhận hẹp Codex lần 6): lệnh tự xin xóa của bản cũ { id, tuDong, theHe } — kể cả thế hệ trùng, sau tải lại plugin — bị từ chối lenh_sai, key đã kiểm ĐẠT còn nguyên; mọi lệnh đổi trạng thái chỉ nhận ĐÚNG hình dạng; đối chứng: bấm «Xóa key» → «Xác nhận xóa» vẫn xóa', async () => {
  // 401 rồi 200 (đạt), như tái hiện của Codex; lần thử thứ ba 401 để khung key đỏ, nút «Xóa key» nằm ngoài.
  const G = await mayDieuKhien((l) => (l === 1 ? 'ok' : '401'))
  const tc = { baseThu: { groq: G.url }, dichThem: [G.url] }
  const host = hostMoi()
  const w1 = await dungWorker(host, tc)
  const { id } = await themGroqChac(w1.rq)
  assert.deepEqual(await w1.rq('key.thu', { id }), { ok: false, ma: 'key_hong' })
  assert.deepEqual(await w1.rq('key.thu', { id }), { ok: true })
  // Tải lại worker cùng kho (thế hệ trong bộ nhớ về 0: `theHe: 0` của lệnh cũ «trùng»).
  await tatKeyApi()
  const { w, rq } = await dungWorker(host, tc)
  const LENH_SAI = { ok: false, ma: 'lenh_sai' }
  for (const yc of [{ id, tuDong: true, theHe: 0 }, { id, tuDong: true }, { id, theHe: 0 }, { id, chacSai: true }, { id, x: 1 }, {}, { id: 5 }, [id], null])
    assert.deepEqual(await rq('key.xoa', yc), LENH_SAI, `key.xoa nhận ${JSON.stringify(yc)}`)
  for (const yc of [{ id, bat: false, tuDong: true }, { id, bat: 'false' }, { id }])
    assert.deepEqual(await rq('key.bat', yc), LENH_SAI, `key.bat nhận ${JSON.stringify(yc)}`)
  assert.deepEqual(await rq('key.thu', { id, tuDong: true }), LENH_SAI)
  assert.deepEqual(await rq('key.gioiHan', { id }), LENH_SAI)
  assert.deepEqual(await rq('key.xacNhanNoiNhan', { nha: 'groq', noiNhan: 'https://api.groq.com', ids: [id], tuDong: true }), LENH_SAI)
  assert.equal(G.soModels(), 2, '«Thử key» sai hình dạng vẫn gửi key')
  const d = (await rq('key.ds')).keys.find((x: any) => x.id === id)
  assert.ok(d && d.bat && !d.choXoa && d.daKiem, `lệnh sai hình dạng làm mất / tắt key: ${JSON.stringify(d)}`)
  assert.ok(w.logs.some((l) => l.includes('key.xoa lenh_sai')), 'worker không ghi mã lenh_sai vào nhật ký')
  // Đối chứng: bảng (hình dạng đúng) — «Xóa key» → «Xác nhận xóa» vẫn xóa.
  const requests = Object.fromEntries(TEN_LENH.map((t) => [t, (i: unknown) => rq(t, i)]))
  const p = await mount(panelModule, { host: mockHost({ requests: requests as any }) })
  panel = p
  await panelModule.thuKey(id)
  await p.settled()
  await p.press({ type: 'Button', text: 'Xóa key' })
  await p.press({ type: 'Button', text: 'Xác nhận xóa' })
  await p.settled()
  assert.ok(!(await rq('key.ds')).keys.some((x: any) => x.id === id), 'đối chứng: nút «Xóa key» của bảng không xóa được')
})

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

// ——— PR #17 lần 7: kiểm mù Duet lượt cuối + lỗ hổng Antigravity ———

/** Máy giả hai đường: `/models` («Thử key») và `/chat/completions` (cổng), mỗi đường một hàng kịch bản; `giu` giữ tiêu đề tới
 *  khi thả (`giu.models` / `giu.chat`: hàm thả theo thứ tự tới). */
async function mayHaiDuong(models: { st: number; giu?: boolean }[], chat: { st: number; giu?: boolean }[]) {
  const giu: { models: (() => void)[]; chat: (() => void)[] } = { models: [], chat: [] }
  let lm = 0
  let lc = 0
  const M = await mayGia((q, r) => {
    const laModels = !!q.url?.endsWith('/models')
    const k = laModels ? models[Math.min(lm++, models.length - 1)] : chat[Math.min(lc++, chat.length - 1)]
    const tra = () => (k.st === 200 ? traJson(r, 200, laModels ? { data: [] } : choiceOk()) : traJson(r, k.st, { error: { message: k.st === 401 ? 'invalid api key' : 'x' } }))
    if (!k.giu) return tra()
    giu[laModels ? 'models' : 'chat'].push(tra)
  })
  const cho = async (duong: 'models' | 'chat') => {
    for (let i = 0; i < 250 && giu[duong].length === 0; i++) await ngu(20)
    if (giu[duong].length === 0) throw new Error(`không có lượt ${duong} nào tới máy giả`)
  }
  return Object.assign(M, { giu, cho })
}

test('VỪA (kiểm mù Duet lượt cuối): «Thử key» ĐẠT về chậm, giữa chừng lượt cổng bị 401 → key VẪN nghỉ «bị từ chối» (lượt thử bắt đầu trước lần từ chối không xóa nó); đối chứng: thử bắt đầu SAU lần từ chối thì hết nghỉ', async () => {
  const M = await mayHaiDuong([{ st: 200, giu: true }, { st: 200 }], [{ st: 401 }])
  const host = hostMoi()
  const { rq } = await dungWorker(host, { baseThu: { groq: M.url }, dichThem: [M.url] })
  const { id } = await themGroqChac(rq)
  await rq('model.dat', { dich: 'groq/m', bat: true })
  const pThu = rq('key.thu', { id })
  await M.cho('models')
  await goiQuaCong(rq, host, 'groq/m')
  const d1 = (await rq('key.ds')).keys[0]
  assert.ok(d1.nghiDen !== null && d1.maLoi === 'key_hong', `phép thử suông: lượt cổng 401 không cho key nghỉ: ${JSON.stringify(d1)}`)
  M.giu.models.shift()!()
  assert.deepEqual(await coHan(pThu, 'lượt thử không xong'), { ok: false, ma: 'vua_bi_tu_choi' }, 'thử đạt cũ báo «ĐẠT» trong khi key vẫn nghỉ')
  const d2 = (await rq('key.ds')).keys[0]
  assert.ok(d2.nghiDen !== null && d2.maLoi === 'key_hong', `thử ĐẠT bắt đầu trước lần bị từ chối đã xóa nghỉ, key dùng lại trước hạn: ${JSON.stringify(d2)}`)
  assert.equal(d2.daKiem, false, 'thử ĐẠT bị lần từ chối mới hơn chặn mà vẫn ghi «đã xác thực»')
  // Đối chứng: lần thử bắt đầu SAU lần bị từ chối → đạt thì hết nghỉ.
  assert.deepEqual(await rq('key.thu', { id }), { ok: true })
  const d3 = (await rq('key.ds')).keys[0]
  assert.ok(d3.nghiDen === null && d3.maLoi === null, `đối chứng: thử mới ĐẠT không gỡ nghỉ: ${JSON.stringify(d3)}`)
})

test('VỪA (Antigravity, PR #17 lần 7): «Thử key» nhận 200 mà thân đứt giữa chừng → không có kết quả (khong_ket_noi), KHÔNG ghi «đã xác thực»; đối chứng thân trọn vẹn → đạt', async () => {
  let dut = true
  const M = await mayGia((_q, r) => {
    if (!dut) return traJson(r, 200, { data: [] })
    r.writeHead(200, { 'content-type': 'application/json', 'content-length': '1000' })
    r.write('{"data":[')
    setTimeout(() => r.destroy(), 20)
  })
  const { rq } = await dungWorker(hostMoi(), { baseThu: { groq: M.url }, dichThem: [M.url] })
  const { id } = await themGroqChac(rq)
  assert.deepEqual(await rq('key.thu', { id }), { ok: false, ma: 'khong_ket_noi' }, 'thân đứt giữa chừng vẫn coi là ĐẠT')
  assert.equal((await rq('key.ds')).keys[0].daKiem, false, 'thân đứt mà vẫn ghi «đã xác thực»')
  dut = false
  assert.deepEqual(await rq('key.thu', { id }), { ok: true })
  assert.equal((await rq('key.ds')).keys[0].daKiem, true)
})

test('VỪA (Antigravity, PR #17 lần 7): «Thử key» đang chờ thì cổng khởi động lại (đổi cổng trong Cài đặt) → kết quả cũ KHÔNG áp (luot_het, không «đã xác thực»); đối chứng không khởi động lại thì áp', async () => {
  for (const doi of [false, true]) {
    const G = await mayDieuKhien((l) => (l === 0 ? { giu: 'tieuDe', st: 200 } : 'ok'))
    let orca: any
    let cho: Promise<void> = Promise.resolve()
    const w = await mountWorker(
      { default: (o: any) => void ((orca = o), (cho = kichHoatKeyApi(o, { cong: 0, ghiCred: async () => true, baseThu: { groq: G.url }, dichThem: [G.url] }))), deactivate: tatKeyApi } as any,
      { host: hostMoi() }
    )
    await cho
    const rq = (t: string, i?: unknown) => (w.request as any)(t, i, KP)
    const { id } = await themGroqChac(rq)
    const p = rq('key.thu', { id })
    await coHan(G.giu.vao, 'lượt thử không tới máy giả')
    if (doi) {
      const cu = congHienTai()
      await orca.settings.set('congKeyApi', 3200)
      for (let i = 0; i < 100 && (congHienTai() === cu || !congHienTai()?.diaChi); i++) await ngu(20)
      assert.ok(congHienTai() !== cu, 'phép thử suông: cổng không khởi động lại')
    }
    G.giu.tha!()
    assert.deepEqual(await coHan(p, 'lượt thử không xong'), doi ? { ok: false, ma: 'luot_het' } : { ok: true }, doi ? 'kết quả gửi từ cổng cũ được áp lên cổng mới' : 'đối chứng không áp')
    assert.equal((await rq('key.ds')).keys[0].daKiem, !doi)
    await tatKeyApi()
    await donDep()
  }
})

test('VỪA (Antigravity, PR #17 lần 7): đổi giới hạn ngày hay xác nhận nơi nhận khi «Thử key» đang chờ → thế hệ mới, kết quả cũ không áp (luot_het); đối chứng không đổi thì áp', async () => {
  for (const doi of [false, 'gioiHan', 'noiNhan'] as const) {
    const G = await mayDieuKhien((l) => (l === 0 ? { giu: 'tieuDe', st: 200 } : 'ok'))
    const { rq } = await dungWorker(hostMoi(), { baseThu: { groq: G.url }, dichThem: [G.url] })
    const { id } = await themGroqChac(rq)
    const p = rq('key.thu', { id })
    await coHan(G.giu.vao, 'lượt thử không tới máy giả')
    if (doi === 'gioiHan') assert.equal((await rq('key.gioiHan', { id, gioiHanNgay: 10 })).ok, true)
    // Xác nhận nơi nhận cho đúng key này (key đã có nơi nhận nên kho bỏ qua, nhưng lệnh vẫn là một lần đổi trạng thái của key).
    if (doi === 'noiNhan') assert.equal((await rq('key.xacNhanNoiNhan', { nha: 'groq', noiNhan: 'https://api.groq.com', ids: [id] })).ok, true)
    G.giu.tha!()
    assert.deepEqual(await coHan(p, 'lượt thử không xong'), doi ? { ok: false, ma: 'luot_het' } : { ok: true }, `${doi}`)
    assert.equal((await rq('key.ds')).keys[0].daKiem, !doi)
    await tatKeyApi()
    await donDep()
  }
})

test('NHẸ (phản biện PR #17 lần 7): «Thử key» phân loại theo CÙNG thứ tự với cổng — 401 kèm lời «insufficient balance» là cần nạp tiền (nha_402), không phải key sai; đối chứng 401 thường → key_hong', async () => {
  let than: unknown = { error: { message: 'Insufficient balance, please top up' } }
  const M = await mayGia((_q, r) => traJson(r, 401, than))
  const { rq } = await dungWorker(hostMoi(), { baseThu: { groq: M.url }, dichThem: [M.url] })
  const { id } = await themGroqChac(rq)
  assert.deepEqual(await rq('key.thu', { id }), { ok: false, ma: 'nha_402' })
  than = { error: 'x' }
  assert.deepEqual(await rq('key.thu', { id }), { ok: false, ma: 'key_hong' })
})

test('«Thử key» phân loại theo mã riêng của nhà: Z.ai 429 mã 1113 là cần nạp tiền, 1302 chỉ là hết lượt', async () => {
  let code = '1302'
  const M = await mayGia((_q, r) => traJson(r, 429, { error: { code, message: 'x' } }))
  const { rq } = await dungWorker(hostMoi(), { baseThu: { zai: M.url }, dichThem: [M.url] })
  const { id, ok } = await rq('key.them', { nha: 'zai', nhan: 'z', khoa: keyGia(), noiNhan: 'https://api.z.ai', xacNhanKey: 'https://api.z.ai' })
  assert.equal(ok, true, 'phép thử suông: thêm key không được')
  assert.deepEqual(await rq('key.thu', { id }), { ok: false, ma: 'nha_429' })
  code = '1113'
  assert.deepEqual(await rq('key.thu', { id }), { ok: false, ma: 'nha_402' })
})

// ——— Kiểm mù Antigravity tại 86ad746 (2 VỪA) ———

test('VỪA (Antigravity tại 86ad746): «Thử key» #1 đang chờ, lượt cổng bị 401, anh bấm «Thử key» #2 → #2 gửi lượt MỚI (không dùng chung #1 bắt đầu trước 401), đạt thì hết nghỉ; #1 về sau (200 hay 401) không đè kết quả #2', async () => {
  for (const cu of [200, 401]) {
    const M = await mayHaiDuong([{ st: cu, giu: true }, { st: 200 }], [{ st: 401 }])
    const host = hostMoi()
    const { rq } = await dungWorker(host, { baseThu: { groq: M.url }, dichThem: [M.url] })
    const { id } = await themGroqChac(rq)
    await rq('model.dat', { dich: 'groq/m', bat: true })
    const p1 = rq('key.thu', { id })
    await M.cho('models')
    await goiQuaCong(rq, host, 'groq/m')
    assert.ok((await rq('key.ds')).keys[0].nghiDen !== null, `${cu}: phép thử suông: lượt cổng 401 không cho key nghỉ`)
    const p2 = rq('key.thu', { id })
    const soModels = () => M.nhan.filter((n) => n.url.endsWith('/models')).length
    for (let i = 0; i < 150 && soModels() < 2; i++) await ngu(20)
    const guiMoi = soModels()
    // #2 gửi lượt mới: chờ #2 XONG rồi mới thả #1 (thứ tự về cố định: #1 về sau #2 — không chập chờn dưới tải; xác nhận hẹp Helium
    // tại 18b706b, NHẸ). #2 dùng chung #1 (bản sai): thả #1 trước khi kết luận, không thì #2 treo tới hết giờ.
    let kq2: unknown
    try {
      if (guiMoi === 2) kq2 = await coHan(p2, `${cu}: lượt #2 không xong`)
    } finally {
      M.giu.models.shift()!()
    }
    assert.equal(guiMoi, 2, `${cu}: «Thử key» bấm sau lần 401 dùng chung lượt thử bắt đầu trước đó, không gửi lượt mới`)
    assert.deepEqual(kq2, { ok: true }, `${cu}: lượt #2 (sau 401) không đạt`)
    // #1 về SAU #2 đã đạt: 401 cũ hết hiệu lực → luot_het (không «bị từ chối»); 200 cũ → key vẫn đạt.
    assert.deepEqual(await coHan(p1, `${cu}: lượt #1 không xong`), cu === 401 ? { ok: false, ma: 'luot_het' } : { ok: true }, `${cu}: kết quả lượt thử cũ về muộn`)
    const d = (await rq('key.ds')).keys[0]
    assert.ok(d.nghiDen === null && d.maLoi === null, `${cu}: lượt thử cũ về sau đè kết quả đạt mới hơn (key nghỉ lại): ${JSON.stringify(d)}`)
    await tatKeyApi()
    await donDep()
  }
})

test('VỪA (Antigravity tại 86ad746): «Thử key» đúng lúc cổng đang khởi động lại (cổng cũ đã đóng, cổng mới chưa có) → luot_het, KHÔNG gửi key, không báo ĐẠT; xong khởi động lại thì thử được', async () => {
  const G = await mayDieuKhien(() => 'ok')
  const W = await dungWorkerGiuGhi(hostMoi(), { baseThu: { groq: G.url }, dichThem: [G.url] }, 'keyApi.trangThai')
  const { id } = await themGroqChac(W.rq)
  // Giữ lần ghi trạng thái cuối của cổng cũ (dongVaLuu): trong lúc đó không có cổng nào.
  W.giu()
  const cu = congHienTai()
  const pDoi = W.orca().settings.set('congKeyApi', 3200)
  await coHan(W.cho(), 'khởi động lại cổng không tới bước ghi trạng thái')
  assert.equal(congHienTai(), null, 'phép thử suông: cổng không ở khoảng trống lúc khởi động lại')
  const pThu = W.rq('key.thu', { id })
  await ngu(200)
  const gui = G.soModels()
  W.tha()
  const kq = await coHan(pThu, 'lượt thử không xong')
  await coHan(Promise.resolve(pDoi), 'đổi cổng không xong')
  assert.equal(gui, 0, '«Thử key» gửi key khi không có cổng nào để ghi kết quả')
  assert.deepEqual(kq, { ok: false, ma: 'luot_het' })
  for (let i = 0; i < 100 && (congHienTai() === cu || !congHienTai()?.diaChi); i++) await ngu(20)
  assert.deepEqual(await W.rq('key.thu', { id }), { ok: true }, 'đối chứng: cổng mới chạy rồi mà không thử được')
})

test('NHẸ (Helium tại e4376f9): đổi cổng (congKeyApi) đúng lúc plugin đang khởi động → không còn cổng mồ côi: mọi cổng đã mở ngoài cổng hiện hành đều đã đóng', async () => {
  let cho: Promise<void> = Promise.resolve()
  let orcaW: any
  const daTao: Cong[] = []
  // Giữ lần đọc cấu hình model lúc khởi động (SAU khi kho đã nạp, TRƯỚC khi khởi động đầu mở cổng): đổi cổng chen đúng khe đó.
  let tha: () => void = () => {}
  let baoVao: () => void = () => {}
  const vao = new Promise<void>((r) => (baoVao = r))
  let daGiu = false
  try {
    await mountWorker(
      {
        default: (orca: any) => {
          orcaW = orca
          const storage = {
            get: async (k: string) => {
              if (!daGiu && k === 'keyApi.models') {
                daGiu = true
                const c = new Promise<void>((r) => (tha = r))
                const hen = setTimeout(() => tha(), 10_000)
                baoVao()
                await c
                clearTimeout(hen)
              }
              return orca.storage.get(k)
            },
            set: (k: string, v: unknown) => orca.storage.set(k, v),
            delete: (k: string) => orca.storage.delete(k),
            keys: () => orca.storage.keys(),
            onDidChange: (f: any) => orca.storage.onDidChange(f)
          }
          cho = kichHoatKeyApi(
            { host: orca.host, settings: orca.settings, panels: orca.panels, log: (s: string) => orca.log(s), storage, secrets: orca.secrets } as any,
            { cong: 0, ghiCred: async () => true, khiTaoCong: (c) => daTao.push(c) }
          )
        },
        deactivate: tatKeyApi
      } as any,
      { host: hostMoi() }
    )
    await coHan(vao, 'khởi động không tới bước đọc cấu hình')
    await orcaW.settings.set('congKeyApi', 3200)
    for (let i = 0; i < 50 && !daTao.some((c) => c.diaChi); i++) await ngu(20)
    tha()
    await cho
    for (let i = 0; i < 100 && !congHienTai()?.diaChi; i++) await ngu(20)
    await ngu(100)
    assert.ok(daTao.length >= 2, `phép thử suông: không có hai lần tạo cổng (đổi cổng không chen vào lúc khởi động): ${daTao.length}`)
    const moCoi = daTao.filter((c) => c !== congHienTai() && c.diaChi)
    assert.equal(moCoi.length, 0, `còn ${moCoi.length} cổng mồ côi vẫn nghe (${moCoi.map((c) => c.diaChi?.port).join(', ')})`)
    assert.ok(congHienTai()?.diaChi, 'cổng hiện hành không nghe')
  } finally {
    tha()
    // Đóng mọi cổng đã tạo (kể cả mồ côi khi phép thử trượt): không để tiến trình thử treo vì máy chủ còn nghe.
    await Promise.all(daTao.filter((c) => c !== congHienTai()).map((c) => c.dong().catch(() => {})))
  }
})

test('D3 key.ds chỉ chuyển số và hạn 402, không lộ model hay thân 404', async () => {
  let status = 404
  const M = await mayGia((_q, r) => traJson(r, status, { error: { message: 'DAU_KIN_D3' } }))
  const host = hostMoi()
  const { rq } = await dungWorker(host, { baseThu: { groq: M.url }, dichThem: [M.url] })
  await themGroqChac(rq)
  const model = 'groq/kin-d3'
  await rq('model.dat', { dich: model, bat: true })
  const r = await goiQuaCong(rq, host, model)
  assert.equal(JSON.parse(r.body).error.code, 'yeu_cau_sai')
  assert.ok(!r.body.includes('DAU_KIN_D3'))
  const ds = await rq('key.ds')
  assert.equal(ds.keys[0].maLoi, 'yeu_cau_sai')
  assert.ok(!JSON.stringify(ds).includes('DAU_KIN_D3'))
  status = 402
  assert.equal((await goiQuaCong(rq, host, model)).status, 402)
  const k = (await rq('key.ds')).keys[0]
  assert.equal(k.nghiModel402?.so, 1)
  assert.ok(k.nghiModel402.den > 0)
  assert.ok(!/kin-d3|DAU_KIN_D3/.test(JSON.stringify(k)))
})

test('D3 Thử key 402 vẫn nghỉ cả key', async () => {
  const M = await mayGia((_q, r) => traJson(r, 402, { error: 'x' }))
  const { rq } = await dungWorker(hostMoi(), { baseThu: { groq: M.url }, dichThem: [M.url] })
  const { id } = await themGroqChac(rq)
  assert.deepEqual(await rq('key.thu', { id }), { ok: false, ma: 'nha_402' })
  const k = (await rq('key.ds')).keys[0]
  assert.equal(k.nghiVi, 'nha_402')
  assert.ok(k.nghiDen > 0)
  assert.equal(k.nghiModel402, null)
})

test('D3 cờ mọi model 402 chỉ xét đúng các model đang bật', async () => {
  const M = await mayGia((_q, r, n) => JSON.parse(n.body).model === 'tot' ? traJson(r, 200, choiceOk()) : traJson(r, 402, { error: 'x' }))
  const host = hostMoi()
  const { rq } = await dungWorker(host, { baseThu: { groq: M.url }, dichThem: [M.url] })
  await themGroqChac(rq)
  const dat = (model: string, bat: boolean) => rq('model.dat', { dich: 'groq/' + model, bat })
  const het = async () => (await rq('key.ds')).keys[0].hetMoiModel402
  for (const m of (await rq('chuoi.ds')).models) {
    if (m.bat && m.dich.startsWith('groq/')) await rq('model.dat', { dich: m.dich, bat: false })
  }
  await dat('mot', true)
  await dat('hai', true)
  assert.equal((await goiQuaCong(rq, host, 'groq/mot')).status, 402)
  assert.equal(await het(), false)
  assert.equal((await rq('key.ds')).keys[0].den402, null, '«hai» còn gọi được ngay: không hẹn giờ')
  assert.equal((await goiQuaCong(rq, host, 'groq/hai')).status, 402)
  assert.equal(await het(), true)
  const d402 = (await rq('key.ds')).keys[0]
  // Hai giờ tính ở hai lần đọc đồng hồ nên có thể lệch vài mili giây.
  assert.ok(d402.den402 > 0 && Math.abs(d402.den402 - d402.nghiModel402.den) < 1000, JSON.stringify(d402))
  await dat('hai', false)
  await dat('tot', true)
  assert.equal(await het(), false)
  assert.equal((await goiQuaCong(rq, host, 'groq/tot')).status, 200)
  await dat('mot', false)
  await dat('tot', false)
  assert.equal(await het(), false)
  // Bảng nhận đúng cờ «chờ thử lại» của cổng.
  const { Cong } = await import('./cong')
  const cu = Cong.prototype.choModel402
  try {
    for (const gia of [true, false]) {
      const idDung = (await rq('key.ds')).keys[0].id
      Cong.prototype.choModel402 = (id, nha) => id === idDung && nha === 'groq' && gia
      assert.equal((await rq('key.ds')).keys[0].choModel402, gia)
    }
  } finally {
    Cong.prototype.choModel402 = cu
  }
})
