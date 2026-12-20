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
  assert.deepEqual(await rq('key.xacNhanNoiNhan', { nha: ID, noiNhan: 'https://api-vidu.com', urlNhan: URL_B }), { ok: true, so: 0, boQua: 1, loiGhi: 0, ma: 'xac_nhan_bo_qua' })
  assert.deepEqual(JSON.parse(host.data().secrets[`ghim.${KID}`] as string), { nha: ID, url: URL_A }, 'xác nhận đổi URL của ghim cũ')
  // Thiếu urlNhan, hay urlNhan là URL cũ A (không còn là URL đã xác nhận) → từ chối cả lệnh.
  assert.deepEqual(await rq('key.xacNhanNoiNhan', { nha: ID, noiNhan: 'https://api-vidu.com' }), { ok: false, ma: 'noi_nhan_lech' })
  assert.deepEqual(await rq('key.xacNhanNoiNhan', { nha: ID, noiNhan: 'https://api.vidu.com', urlNhan: URL_A }), { ok: false, ma: 'noi_nhan_lech' })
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
  assert.deepEqual(await rq('key.xacNhanNoiNhan', { nha: ID, noiNhan: 'https://api.vidu.com', urlNhan: URL_A }), { ok: true, so: 1, boQua: 0, loiGhi: 0 })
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

test('VỪA: key Google mới 401 lần đầu → «Chờ kích hoạt» (không «Key không dùng được», cổng không dùng key); worker tự kiểm lại, 200 → đạt', async () => {
  const G = await mayGoogle((l) => (l === 0 ? '401' : 'ok'))
  const host = hostMoi()
  const { rq } = await dungWorker(host, { baseThu: { google: G.url }, dichThem: [G.url], kichHoatMs: 300 })
  const { id } = await themGoogle(rq)
  assert.deepEqual(await rq('key.thu', { id }), { ok: false, ma: 'cho_kich_hoat', choKichHoat: true, conMs: 300 })
  const d = (await rq('key.ds')).keys[0]
  assert.equal(d.choKichHoat, true)
  assert.equal(d.nghiDen, null, '401 lần đầu của key Google mới bị coi là key hỏng')
  assert.equal(panelModule.mauKey(d).chu, 'Chờ kích hoạt')
  await rq('model.dat', { dich: 'google/m', bat: true })
  assert.notEqual((await goiQuaCong(rq, host, 'google/m')).status, 200)
  assert.equal(G.nhan.filter((n) => !n.url.endsWith('/models')).length, 0, 'cổng dùng key đang chờ kích hoạt')
  assert.deepEqual(await coHan(rq('key.thu', { id, cho: true }), 'kết quả lượt kiểm lại'), { ok: true })
  assert.equal(G.soModels(), 2)
  assert.equal((await rq('key.ds')).keys[0].choKichHoat, false)
})

test('VỪA (xác nhận hẹp lần 2): trong phút chờ bấm «Thử key» liền, kể cả khi lượt kiểm lại đang chờ phản hồi → KHÔNG gửi thêm, không kết luận hỏng; chỉ lượt kiểm lại của worker quyết', async () => {
  const G = await mayGoogle((l) => (l === 0 ? '401' : 'giu'))
  const { rq } = await dungWorker(hostMoi(), { baseThu: { google: G.url }, dichThem: [G.url], kichHoatMs: 2_000 })
  const { id } = await themGoogle(rq)
  assert.equal((await coHan(rq('key.thu', { id }), '«Thử key» trong phút chờ', 5_000)).ma, 'cho_kich_hoat')
  // Bấm lại ngay (trước khi hết phút chờ): không gửi gì, vẫn đang chờ.
  for (let i = 0; i < 3; i++) assert.equal((await coHan(rq('key.thu', { id }), '«Thử key» trong phút chờ', 5_000)).ma, 'cho_kich_hoat')
  assert.equal(G.soModels(), 1, '«Thử key» trong phút chờ vẫn gửi key đi')
  // Lượt kiểm lại DUY NHẤT của worker tới máy giả và đang bị giữ: bấm thêm vẫn không gửi, key vẫn chờ, cổng vẫn không dùng.
  await coHan(G.giu.vao, 'worker không tự kiểm lại')
  assert.equal((await coHan(rq('key.thu', { id }), '«Thử key» trong phút chờ', 5_000)).ma, 'cho_kich_hoat')
  assert.equal(G.soModels(), 2)
  assert.equal((await rq('key.ds')).keys[0].choKichHoat, true, 'khóa chờ bị bỏ khi lượt kiểm lại còn chờ phản hồi')
  const ketQua = rq('key.thu', { id, cho: true })
  G.giu.tha!(401)
  assert.deepEqual(await coHan(ketQua, 'kết quả lượt kiểm lại'), { ok: false, ma: 'key_hong', chacSai: true })
  assert.equal(G.soModels(), 2)
})

/** Đợi tới khi lượt kiểm lại của worker xong (khung key thôi «chờ kích hoạt»). */
async function doiKiemLaiXong(rq: (t: string, i?: unknown) => Promise<any>) {
  for (let i = 0; i < 250 && (await rq('key.ds')).keys[0].choKichHoat !== false; i++) await new Promise((r) => setTimeout(r, 20))
  assert.equal((await rq('key.ds')).keys[0].choKichHoat, false, 'lượt kiểm lại của worker không xong')
}

test('VỪA (phản biện Opus): bảng hỏi kết quả SAU khi lượt kiểm lại đã xong → nhận đúng kết quả đã giữ (200 và 401), không gửi thêm lượt nào', async () => {
  for (const lan2 of ['ok', '401'] as const) {
    const G = await mayGoogle((l) => (l === 0 ? '401' : lan2))
    const { rq } = await dungWorker(hostMoi(), { baseThu: { google: G.url }, dichThem: [G.url], kichHoatMs: 0 })
    const { id } = await themGoogle(rq)
    assert.equal((await rq('key.thu', { id })).ma, 'cho_kich_hoat')
    await doiKiemLaiXong(rq)
    assert.equal(G.soModels(), 2)
    assert.deepEqual(await coHan(rq('key.thu', { id, cho: true }), 'kết quả đã giữ'), lan2 === 'ok' ? { ok: true } : { ok: false, ma: 'key_hong', chacSai: true }, lan2)
    assert.equal(G.soModels(), 2, `${lan2}: bảng hỏi muộn làm worker gửi thêm`)
    // Hỏi lại khi kết quả đã lấy: vẫn không gửi.
    assert.deepEqual(await rq('key.thu', { id, cho: true }), { ok: false, ma: 'thu_chua_kiem_duoc' })
    assert.equal(G.soModels(), 2)
    await tatKeyApi()
  }
})

test('VỪA (phản biện Opus): hai «Thử key» đồng thời khi phản hồi 401 đầu còn chưa về → chỉ MỘT lần gửi, chỉ MỘT lượt kiểm lại', async () => {
  const G = await mayGoogle((l) => (l === 0 ? 'giu' : 'ok'))
  const { rq } = await dungWorker(hostMoi(), { baseThu: { google: G.url }, dichThem: [G.url], kichHoatMs: 0 })
  const { id } = await themGoogle(rq)
  const p1 = rq('key.thu', { id })
  const p2 = rq('key.thu', { id })
  await coHan(G.giu.vao, 'lần gửi đầu không tới máy giả')
  await new Promise((r) => setTimeout(r, 100))
  assert.equal(G.soModels(), 1, 'hai lời gọi đồng thời đều gửi key')
  G.giu.tha!(401)
  const [r1, r2] = await coHan(Promise.all([p1, p2]), 'hai lời gọi không xong')
  assert.equal(r1.ma, 'cho_kich_hoat')
  assert.equal(r2.ma, 'cho_kich_hoat')
  await doiKiemLaiXong(rq)
  assert.equal(G.soModels(), 2, 'worker kiểm lại nhiều hơn một lần')
  assert.equal((await rq('key.ds')).keys[0].daKiem, true)
})

test('VỪA (xác nhận hẹp lần 2): lưu gặp 503, sau đó bấm tay «Thử key» gặp 401 → chờ kích hoạt, worker TỰ kiểm lại (không cần bảng) và ghi kết quả', async () => {
  const G = await mayGoogle((l) => (l === 0 ? '503' : l === 1 ? '401' : 'ok'))
  const { rq } = await dungWorker(hostMoi(), { baseThu: { google: G.url }, dichThem: [G.url], kichHoatMs: 0 })
  const { id } = await themGoogle(rq)
  assert.equal((await rq('key.thu', { id })).ma, 'nha_5xx')
  assert.equal((await rq('key.thu', { id })).ma, 'cho_kich_hoat')
  // Không gọi gì thêm: worker tự kiểm lại.
  for (let i = 0; i < 100 && (await rq('key.ds')).keys[0].daKiem !== true; i++) await new Promise((r) => setTimeout(r, 20))
  const d = (await rq('key.ds')).keys[0]
  assert.equal(d.daKiem, true, 'nhánh «Thử key» bấm tay không có lượt kiểm lại')
  assert.equal(d.choKichHoat, false)
  assert.equal(G.soModels(), 3)
})

test('VỪA: chờ kích hoạt rồi kiểm lại lỗi mạng → bỏ trạng thái chờ, «Chưa kiểm»; 401 lần sau lại chờ, lượt kiểm lại 401 → key hỏng chắc chắn', async () => {
  const G = await mayGoogle((l) => (l === 0 ? '401' : l === 1 ? 'ngat' : '401'))
  const { rq } = await dungWorker(hostMoi(), { baseThu: { google: G.url }, dichThem: [G.url], kichHoatMs: 0 })
  const { id } = await themGoogle(rq)
  assert.equal((await rq('key.thu', { id })).ma, 'cho_kich_hoat')
  assert.equal((await coHan(rq('key.thu', { id, cho: true }), 'kết quả lượt kiểm lại')).ma, 'khong_ket_noi')
  const d = (await rq('key.ds')).keys[0]
  assert.equal(d.choKichHoat, false)
  assert.equal(panelModule.mauKey(d).chu, 'Chưa kiểm')
  assert.equal((await rq('key.thu', { id })).ma, 'cho_kich_hoat')
  assert.deepEqual(await coHan(rq('key.thu', { id, cho: true }), 'kết quả lượt kiểm lại'), { ok: false, ma: 'key_hong', chacSai: true })
})

test('VỪA: trạng thái chờ kích hoạt có hạn → hết hạn thì về «Chưa kiểm», cổng dùng lại', async () => {
  const G = await mayGoogle(() => '401')
  let t = Date.now()
  const { rq } = await dungWorker(hostMoi(), { baseThu: { google: G.url }, dichThem: [G.url], now: () => t })
  const { id } = await themGoogle(rq)
  assert.equal((await rq('key.thu', { id })).ma, 'cho_kich_hoat')
  assert.equal((await rq('key.ds')).keys[0].choKichHoat, true)
  t += 5 * 60_000 + 1
  const d = (await rq('key.ds')).keys[0]
  assert.equal(d.choKichHoat, false, 'trạng thái chờ kích hoạt không hết hạn')
  assert.equal(panelModule.mauKey(d).chu, 'Chưa kiểm')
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
