// Bất biến key (NGUYEN-NHAN-GOC.md §3, lần 5 sau Codex xác nhận hẹp lần 4 tại 4b87cfce): storage `keyApi.*`,
// phản hồi bảng và phản hồi HTTP không chứa mảnh ≥ 8 ký tự (không phân biệt hoa thường) của bí mật ĐÃ NHẬN.
// - Mỗi ca tái hiện của Codex là một phép thử (ca 1–7).
// - Mọi phép thử worker ở đây kiểm bất biến ở TỪNG lần ghi storage (bí mật đã nhận tại đúng lúc ghi), ở mọi
//   phản hồi bảng, và sau khởi động lại.
// Bộ dò mảnh trong tệp này viết riêng (không dùng che.ts), chỉ dùng chung danh sách từ công khai.
import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import { cho, choiceOk, donDep, goiCong, traJson, mayGia, type TraVe } from './thu-chung'
import { KM_URL } from './khuyen-mai'
import { KhoGhi, LoiGhi } from './json-thuan'
import { BoChe } from './che'
import { TU_CONG_KHAI } from './tu-cong-khai'
import { xepMau, type TrangThaiLoc } from './km-loc'
import { congHienTai, kichHoatKeyApi, tatKeyApi, type TuyChonKeyApi } from './worker-key'
import { HAN_BI_MAT } from './kho-key'

afterEach(async () => {
  await tatKeyApi()
  await donDep()
})

const KEY_PANEL = { panel: 'key-api' }
const LENH_DOC = ['key.ds', 'km.ds', 'chuoi.ds', 'cong.trangThai'] as const
/** Key của Codex (lần 3, lần 4). */
const K = 'MNopQRstUVwx'

// ---------- bộ dò độc lập ----------
const thuong = (s: string) => s.replace(/[A-Z]/g, (c) => c.toLowerCase())
const CONG_KHAI = TU_CONG_KHAI.map(thuong)
/** Mảnh 8 ký tự của bí mật, trừ mảnh nằm trọn trong một từ công khai. */
export const manhCua = (k: string) =>
  Array.from({ length: Math.max(0, k.length - 7) }, (_, i) => thuong(k.slice(i, i + 8))).filter((m) => !CONG_KHAI.some((w) => w.includes(m)))
/** Mọi chuỗi THÔ trong một giá trị (chuỗi và khóa), không qua JSON.stringify (dấu thoát JSON cắt đôi mảnh). */
const chuoiTho = (v: unknown, ra: string[] = []): string[] => {
  if (typeof v === 'string') ra.push(v)
  else if (Array.isArray(v)) v.forEach((x) => chuoiTho(x, ra))
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) ra.push(k), chuoiTho(x, ra)
  return ra
}
export const coManh = (v: unknown, bm: string[]) => {
  const ds = chuoiTho(v).map(thuong)
  return [...new Set(bm.flatMap((b) => manhCua(b).filter((m) => ds.some((t) => t.includes(m)))))]
}
/** Bí mật ĐÃ NHẬN lúc này: mọi giá trị trong kho bí mật (key.* và cong.token). */
// Chỉ key.* và cong.token: ghim.* / xacnhan.* là nơi nhận công khai (tên nhà, origin, URL), không phải bí mật.
const daNhan = (host: ReturnType<typeof mockHost>) =>
  Object.entries(host.data().secrets ?? {})
    .filter(([k, v]) => typeof v === 'string' && (k.startsWith('key.') || k === 'cong.token'))
    .map(([, v]) => v as string)

type Moc = {
  /** Giữ lần ghi storage của khóa này (sau khi KhoGhi đã kiểm) tới khi `tha()`. */
  giuGhi?: string | null
  /** Giữ secrets.set của giá trị này. */
  giuSecret?: string | null
  keysLoi?: boolean
  setLoi?: (k: string) => boolean
  secretsGet?: (k: string) => 'loi' | 'null' | 'treo' | null
}

async function dungWorker(host: ReturnType<typeof mockHost>, moc: Moc = {}, tc: TuyChonKeyApi = {}) {
  let p: Promise<void> = Promise.resolve()
  let orcaThu: any
  const viPham: string[] = []
  let tha: (() => void) | null = null
  let daGiuXay = false
  let baoGiu!: () => void
  const daGiu = new Promise<void>((r) => (baoGiu = r))
  const w = await mountWorker(
    {
      default: (orca: any) => {
        const storage = {
          get: (k: string) => orca.storage.get(k),
          set: async (k: string, v: unknown) => {
            if (moc.setLoi?.(k)) throw new Error('ghi_loi')
            if (moc.giuGhi === k) {
              moc.giuGhi = null
              const cho = new Promise<void>((r) => (tha = r))
              daGiuXay = true
              baoGiu()
              await cho
            }
            await orca.storage.set(k, v)
            // Bất biến ở TỪNG lần ghi: bí mật đã nhận ngay lúc giá trị nằm trong storage.
            for (const m of coManh(v, daNhan(host))) viPham.push(`ghi ${k}: ${m}`)
          },
          delete: (k: string) => orca.storage.delete(k),
          keys: async () => {
            if (moc.keysLoi) throw new Error('keys_loi')
            return orca.storage.keys()
          },
          onDidChange: (f: any) => orca.storage.onDidChange(f)
        }
        const secrets = {
          get: async (k: string) => {
            const r = moc.secretsGet?.(k)
            if (r === 'loi') throw new Error('doc_loi')
            if (r === 'null') return null
            if (r === 'treo') return new Promise<string | null>(() => {})
            return orca.secrets.get(k)
          },
          set: async (k: string, v: string) => {
            if (moc.giuSecret === v) {
              moc.giuSecret = null
              const cho = new Promise<void>((r) => (tha = r))
              baoGiu()
              await cho
            }
            return orca.secrets.set(k, v)
          },
          delete: (k: string) => orca.secrets.delete(k)
        }
        orcaThu = { host: orca.host, settings: orca.settings, panels: orca.panels, log: (s: string) => orca.log(s), storage, secrets }
        p = kichHoatKeyApi(orcaThu, { cong: 0, ghiCred: async () => true, ...tc })
      },
      deactivate: tatKeyApi
    } as any,
    { host }
  )
  await p
  const rq = (ten: string, i?: unknown) => w.request(ten, i as any, KEY_PANEL) as Promise<any>
  return { w, orca: orcaThu, rq, viPham, daGiu, daGiuXay: () => daGiuXay, tha: () => tha?.() }
}

const hostMoi = (o: { storage?: Record<string, unknown>; secrets?: Record<string, string>; tai?: boolean } = {}) =>
  mockHost({
    capabilities: ['storage:own', 'settings:own', 'secrets:own'],
    results: { 'secrets.protection': { status: 'os-keyring' } },
    settings: { taiTinKhuyenMai: o.tai ?? false },
    storage: (o.storage ?? {}) as any,
    secrets: (o.secrets ?? {}) as any
  })

/** Bất biến ở storage và mọi lệnh đọc của bảng; trả danh sách chỗ lọt. */
async function kiemHet(host: ReturnType<typeof mockHost>, rq: (t: string) => Promise<unknown>, nhan = ''): Promise<string[]> {
  const bm = daNhan(host)
  const lot = coManh(host.data().storage, bm).map((m) => `${nhan}storage: ${m}`)
  for (const t of LENH_DOC) for (const m of coManh(await rq(t), bm)) lot.push(`${nhan}${t}: ${m}`)
  return lot
}

async function tokenCua(rq: (t: string) => Promise<any>, host: ReturnType<typeof mockHost>) {
  assert.equal((await rq('cong.doiToken')).ok, true)
  return { gia: host.data().secrets['cong.token'] as string }
}

// ---------- ca 1: ghi dở khi nhận bí mật ----------
test('Codex lần 4 ca 1: km.goChan(mnopqrstuvwx.example) đang ghi thì thêm K: K chờ khóa ghi rồi bị từ chối; từng lần ghi sạch', async () => {
  const host = hostMoi()
  const b = await dungWorker(host, { giuGhi: 'keyApi.km.loc' })
  const go = b.rq('km.goChan', { domain: 'mnopqrstuvwx.example' })
  await Promise.race([b.daGiu, cho(2000).then(() => assert.fail('không giữ được lần ghi/nhận key'))])
  const them = b.rq('key.them', { nha: 'groq', noiNhan: 'https://api.groq.com', xacNhanKey: 'https://api.groq.com', nhan: 'k', khoa: K })
  await cho(100)
  assert.equal(daNhan(host).includes(K), false, 'K vào kho bí mật trong lúc lần ghi khác đang dở')
  b.tha()
  assert.equal((await go).ok, true)
  assert.deepEqual(await them, { ok: false, ma: 'key_trung_du_lieu' })
  assert.equal(daNhan(host).includes(K), false)
  assert.deepEqual(b.viPham, [])
  assert.deepEqual(await kiemHet(host, b.rq), [])
})

test('Codex lần 4 ca 1 (chiều ngược): K đang nhận (giữ secrets.set) thì goChan qua kiểm nhập: lần ghi bị KhoGhi từ chối', async () => {
  const host = hostMoi()
  const b = await dungWorker(host, { giuSecret: K })
  const them = b.rq('key.them', { nha: 'groq', noiNhan: 'https://api.groq.com', xacNhanKey: 'https://api.groq.com', nhan: 'k', khoa: K })
  await Promise.race([b.daGiu, cho(2000).then(() => assert.fail('không giữ được lần ghi/nhận key'))])
  const go = b.rq('km.goChan', { domain: 'mnopqrstuvwx.example' })
  await cho(50)
  b.tha()
  assert.equal((await them).ok, true)
  assert.deepEqual(await go, { ok: false, ma: 'giong_key' })
  assert.deepEqual(b.viPham, [])
  assert.deepEqual(await kiemHet(host, b.rq), [])
  assert.deepEqual((await b.rq('km.goChan', { domain: 'mnopqrstuvwx.example' })).ma, 'ten_mien_sai')
})

// ---------- ca 2: GET /v1/models ----------
test('Codex lần 4 ca 2: chuỗi mnopqrstuvwx có trước thì K bị từ chối; K có trước (kể cả đang nhận) thì chuỗi bị từ chối; /v1/models sạch', async () => {
  const host = hostMoi()
  const b = await dungWorker(host)
  assert.equal((await b.rq('chuoi.dat', { ten: 'mnopqrstuvwx', dich: ['groq/m1'], nhomDuPhong: null })).ok, true)
  assert.deepEqual(await b.rq('key.them', { nha: 'groq', noiNhan: 'https://api.groq.com', xacNhanKey: 'https://api.groq.com', nhan: 'k', khoa: K }), { ok: false, ma: 'key_trung_du_lieu' })
  await b.w.deactivate()
  // Chiều ngược, có đua: K giữ ở secrets.set, chuỗi khác dính mảnh qua kiểm nhập rồi chờ khóa.
  const K2 = 'ZyXwVuTsRqPo9876'
  const host2 = hostMoi()
  const b2 = await dungWorker(host2, { giuSecret: K2 })
  const token = await tokenCua(b2.rq, host2)
  const them = b2.rq('key.them', { nha: 'groq', noiNhan: 'https://api.groq.com', xacNhanKey: 'https://api.groq.com', nhan: 'k', khoa: K2 })
  await Promise.race([b2.daGiu, cho(2000).then(() => assert.fail('không giữ được lần nhận key'))])
  const dat = b2.rq('chuoi.dat', { ten: 'zyxwvutsrq', dich: ['groq/m1'], nhomDuPhong: null })
  await cho(50)
  b2.tha()
  assert.equal((await them).ok, true)
  assert.deepEqual(await dat, { ok: false, ma: 'giong_key' })
  const ds = await goiCong({ port: congHienTai()!.diaChi!.port, token }, { method: 'GET', path: '/v1/models' })
  assert.equal(ds.status, 200)
  assert.deepEqual(coManh(ds.body, daNhan(host2)), [])
  assert.deepEqual(b2.viPham, [])
  assert.deepEqual(await kiemHet(host2, b2.rq), [])
})

// ---------- ca 3: phản hồi HTTP ----------
const noiDung = (t: TraVe) =>
  t.body.startsWith('{')
    ? JSON.parse(t.body).choices?.[0]?.message?.content ?? ''
    : t.body
        .split('\n\n')
        .filter((x) => x.startsWith('data: {'))
        .map((x) => JSON.parse(x.slice(6)).choices.map((c: { delta: { content?: string } }) => c.delta?.content ?? '').join(''))
        .join('')

test('Codex lần 4 ca 3: nhà trả K viết thường, mảnh MNopQRst, K tách qua hai sự kiện SSE, K sau ký tự İ: khách không nhận mảnh nào', async () => {
  const cac: { stream: boolean; phan: string[] }[] = [
    { stream: false, phan: ['trả lời mnopqrstuvwx hết'] },
    { stream: false, phan: ['chỉ MNopQRst thôi'] },
    { stream: false, phan: ['İİİİİİİİİİMNopQRstUVwx'] },
    { stream: true, phan: ['đầu mnop', 'qrstuvwx cuối'] },
    { stream: true, phan: ['İİİİİ', 'İİİİİmNoPq', 'RsTuVwX đuôi'] },
    { stream: true, phan: ['a', 'M', 'N', 'o', 'p', 'Q', 'R', 's', 't', 'b'] },
    // Chữ giống mẫu key nhưng không phải key đã nhận: giữ nguyên (không chạy PATTERNS trên nội dung trả khách).
    { stream: false, phan: ['giữ sk-abcdefghijklmnop1234 nhé'] }
  ]
  let ca = cac[0]
  const A = await mayGia((_q, r) => {
    if (!ca.stream) return traJson(r, 200, choiceOk(ca.phan[0]))
    r.writeHead(200, { 'Content-Type': 'text/event-stream' })
    const ev = (c: string) => `data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: c } }] })}\n\n`
    r.end(ca.phan.map(ev).join('') + 'data: [DONE]\n\n')
  })
  const host = hostMoi()
  const b = await dungWorker(host, {}, { baseThu: { groq: A.url }, dichThem: [A.url] })
  try {
    assert.equal((await b.rq('key.them', { nha: 'groq', noiNhan: 'https://api.groq.com', xacNhanKey: 'https://api.groq.com', nhan: 'k', khoa: K })).ok, true)
    assert.equal((await b.rq('model.dat', { dich: 'groq/m1', bat: true })).ok, true)
    const token = await tokenCua(b.rq, host)
    for (const c of cac) {
      ca = c
      // CI 50976079300: socket thử hết 5 giây khi chạy đối chứng. Giới hạn riêng từng yêu cầu, không thử lại.
      const t = await goiCong({ port: congHienTai()!.diaChi!.port, token }, { hanChoMs: 15_000, body: { model: 'groq/m1', stream: c.stream, messages: [{ role: 'user', content: 'x' }] } })
      assert.equal(t.status, 200, JSON.stringify(c))
      assert.deepEqual(coManh(t.body, [K]), [], JSON.stringify(c))
      // Chữ không phải key giữ nguyên (không che thừa).
      assert.ok(!c.phan.join('').includes('đầu') || noiDung(t).startsWith('đầu '), noiDung(t))
      if (c.phan[0].startsWith('giữ')) assert.equal(noiDung(t), c.phan[0])
    }
  } finally {
    await A.dong()
  }
})

test('phản biện lần 2 (NẶNG 1): tên hàm và id công cụ tách qua nhiều sự kiện SSE: khách ghép lại không ra mảnh K', async () => {
  const ev = (tc: unknown) => `data: ${JSON.stringify({ choices: [{ index: 0, delta: { tool_calls: [tc] } }] })}\n\n`
  let phan: unknown[] = []
  const A = await mayGia((_q, r) => {
    r.writeHead(200, { 'Content-Type': 'text/event-stream' })
    r.end(phan.map(ev).join('') + 'data: [DONE]\n\n')
  })
  const host = hostMoi()
  const b = await dungWorker(host, {}, { baseThu: { groq: A.url }, dichThem: [A.url] })
  try {
    assert.equal((await b.rq('key.them', { nha: 'groq', noiNhan: 'https://api.groq.com', xacNhanKey: 'https://api.groq.com', nhan: 'k', khoa: K })).ok, true)
    assert.equal((await b.rq('model.dat', { dich: 'groq/m1', bat: true })).ok, true)
    const token = await tokenCua(b.rq, host)
    for (const p of [
      [{ index: 0, id: 'call_1', type: 'function', function: { name: 'MNopQ' } }, { index: 0, function: { name: 'RstUVwx' } }],
      [{ index: 0, id: 'MNopQRs', type: 'function', function: { name: 'f' } }, { index: 0, id: 'tUVwx' }]
    ]) {
      phan = p
      const t = await goiCong({ port: congHienTai()!.diaChi!.port, token }, { body: { model: 'groq/m1', stream: true, messages: [{ role: 'user', content: 'x' }] } })
      // Ghép như thư viện openai: nối mọi trường chuỗi của delta theo chỉ số công cụ.
      const gop: Record<string, string> = {}
      for (const x of t.body.split('\n\n').filter((y) => y.startsWith('data: {'))) {
        for (const c of JSON.parse(x.slice(6)).choices ?? [])
          for (const tc of c.delta?.tool_calls ?? []) {
            gop.id = (gop.id ?? '') + (tc.id ?? '')
            gop.ten = (gop.ten ?? '') + (tc.function?.name ?? '')
          }
      }
      assert.deepEqual(coManh(gop, [K]), [], JSON.stringify(gop))
    }
  } finally {
    await A.dong()
  }
})

// ---------- ca 4: nạp thiếu bí mật ----------
const ID = 'abc123abc123'
const khoCo = (them: Record<string, unknown> = {}) => ({
  'keyApi.keys': [{ id: ID, nha: 'groq', nhan: 'a', duoi: 'UVwx', bat: true, them: 1 }],
  'keyApi.nganSach': { key: 5, nha: 6, tong: 7 },
  ...them
})

test('Codex lần 4 ca 4a: cong.token đọc lỗi một lần lúc khởi động: không sửa storage (ID giữ), cong.trangThai có nganSach, lệnh sau nạp lại đủ', async () => {
  const host = hostMoi({ storage: khoCo(), secrets: { [`key.${ID}`]: K, 'cong.token': 'tokenGiaDaiHon16kyTu' } })
  let lan = 0
  const b = await dungWorker(host, { secretsGet: (k) => (k === 'cong.token' && lan++ === 0 ? 'loi' : null) })
  const truoc = JSON.stringify(host.data().storage)
  const tt = await b.rq('cong.trangThai')
  assert.deepEqual(tt.nganSach, { key: 5, nha: 6, tong: 7 })
  assert.equal(JSON.stringify(host.data().storage), truoc, 'storage bị sửa sau lần đọc lỗi')
  assert.equal((await b.rq('key.ds')).keys[0].id, ID)
  assert.deepEqual(await b.rq('model.dat', { dich: 'groq/MNopQRstUVwx', bat: true }), { ok: false, ma: 'model_giong_key' })
  // Lệnh bảng đã nạp lại đủ: chữ mới sạch được nhận (không còn nap_thieu).
  assert.deepEqual(await b.rq('model.dat', { dich: 'groq/m-moi', bat: true }), { ok: true })
  assert.deepEqual(b.viPham, [])
  // Khởi động lại với kho tốt: vẫn đủ, ID giữ.
  await b.w.deactivate()
  const b2 = await dungWorker(host)
  assert.equal((await b2.rq('key.ds')).keys[0].id, ID)
  assert.deepEqual(await kiemHet(host, b2.rq), [])
})

test('Codex lần 4 ca 4b: cong.token luôn đọc lỗi: chữ mới bị từ chối nap_thieu (bộ nhớ không đổi), bật/tắt và trạng thái cổng vẫn ghi', async () => {
  const host = hostMoi({ storage: khoCo(), secrets: { [`key.${ID}`]: K } })
  const b = await dungWorker(host, { secretsGet: (k) => (k === 'cong.token' ? 'loi' : null) })
  assert.deepEqual(await b.rq('model.dat', { dich: 'groq/mot-model-moi', bat: true }), { ok: false, ma: 'nap_thieu' })
  assert.deepEqual(await b.rq('chuoi.dat', { ten: 'chuoi-moi', dich: ['groq/m1'], nhomDuPhong: null }), { ok: false, ma: 'nap_thieu' })
  assert.deepEqual(await b.rq('key.them', { nha: 'groq', noiNhan: 'https://api.groq.com', xacNhanKey: 'https://api.groq.com', nhan: 'b', khoa: 'qqqqqqqqqqqqq1' }), { ok: false, ma: 'nap_thieu' })
  const ds = await b.rq('chuoi.ds')
  assert.equal(JSON.stringify(ds).includes('mot-model-moi') || JSON.stringify(ds).includes('chuoi-moi'), false, 'bộ nhớ đổi dù lần ghi bị từ chối')
  assert.deepEqual(await b.rq('key.bat', { id: ID, bat: false }), { ok: true })
  assert.equal((host.data().storage['keyApi.keys'] as any)[0].bat, false)
  assert.deepEqual((await b.rq('cong.trangThai')).nganSach, { key: 5, nha: 6, tong: 7 })
  // Đổi token gỡ được trạng thái thiếu khi chỉ thiếu token.
  assert.equal((await b.rq('cong.doiToken')).ok, true)
  assert.deepEqual(await b.rq('model.dat', { dich: 'groq/mot-model-moi', bat: true }), { ok: true })
})

test('cong.token luôn đọc lỗi: Đổi token gỡ nạp thiếu thì dọn luôn dữ liệu cũ dính mảnh key', async () => {
  const host = hostMoi({ storage: khoCo({ 'keyApi.models': { 'groq/MNopQRstUVwx': true } }), secrets: { [`key.${ID}`]: K } })
  const b = await dungWorker(host, { secretsGet: (k) => (k === 'cong.token' ? 'loi' : null) })
  assert.notDeepEqual(coManh(host.data().storage, [K]), [], 'tiền đề: dữ liệu cũ chưa dọn khi nạp thiếu')
  assert.equal((await b.rq('cong.doiToken')).ok, true)
  assert.deepEqual(coManh(host.data().storage, [K]), [])
})

test('Codex lần 4 ca 4c: key trong danh mục đọc ra null: hiện mất key, chặn chữ mới; xóa key đó thì dùng tiếp', async () => {
  const host = hostMoi({ storage: khoCo(), secrets: {} })
  const b = await dungWorker(host)
  const ds = await b.rq('key.ds')
  assert.equal(ds.keys[0].matKhoa, true)
  assert.deepEqual(await b.rq('model.dat', { dich: 'groq/MNopQRstUVwx', bat: true }), { ok: false, ma: 'nap_thieu' })
  // KhoGhi từ chối: worker vẫn ghi log MÃ kết quả (kiểm mù PR #7, NHẸ 7); lệnh đọc không ghi log.
  assert.ok(b.w.logs.some((l) => l.includes('[key] model.dat nap_thieu')), 'không ghi log khi KhoGhi từ chối')
  assert.equal(b.w.logs.some((l) => /\[key\] (key\.ds|chuoi\.ds|cong\.trangThai|km\.ds)\b/.test(l)), false, 'ghi log cả lệnh đọc')
  assert.deepEqual(coManh(host.data().storage, [K]), [])
  assert.deepEqual(await b.rq('key.xoa', { id: ID }), { ok: true })
  assert.deepEqual(await b.rq('model.dat', { dich: 'groq/m2', bat: true }), { ok: true })
})

test('key đọc lỗi mãi + secrets.delete lỗi: xóa trả xoa_loi, key KHÔNG bị quên (còn trong danh sách, chờ xóa, vẫn trong bộ che); delete chạy lại được thì xóa xong', async () => {
  const host = hostMoi({ storage: khoCo(), secrets: { [`key.${ID}`]: K } })
  const b = await dungWorker(host, { secretsGet: (k) => (k === `key.${ID}` ? 'loi' : null) })
  const xoaGoc = b.orca.secrets.delete
  let hong = true
  b.orca.secrets.delete = async (k: string) => {
    if (hong) throw new Error('x')
    return xoaGoc(k)
  }
  assert.equal((await b.rq('key.ds')).keys[0].matKhoa, true)
  assert.deepEqual(await b.rq('key.xoa', { id: ID }), { ok: false, ma: 'xoa_loi' })
  const con = (await b.rq('key.ds')).keys
  assert.equal(con.length, 1, 'key phải còn trong danh sách')
  assert.equal(con[0].bat, false)
  assert.equal(host.data().secrets[`key.${ID}`], K, 'key còn trong kho bí mật')
  // Duet nợ 2 (18/12/2026): key đã chờ xóa không còn treo việc nhận chữ mới (trước đây: nap_thieu tới khi kho chạy lại).
  assert.deepEqual(await b.rq('model.dat', { dich: 'groq/m2', bat: true }), { ok: true })
  hong = false
  assert.deepEqual(await b.rq('key.xoa', { id: ID }), { ok: true })
  assert.equal(host.data().secrets[`key.${ID}`], undefined)
  assert.deepEqual(await b.rq('model.dat', { dich: 'groq/m2', bat: true }), { ok: true })
})

test('nạp thiếu (một key mất), key khác vẫn chạy: trạng thái cổng (bộ đếm) vẫn lưu và còn sau khởi động lại', async () => {
  const ID2 = 'def456def456'
  const K2 = 'QwErTyUiOpAsDfGh12'
  const A = await mayGia((_q, r) => traJson(r, 200, choiceOk('ok')))
  const host = hostMoi({
    storage: { 'keyApi.keys': [{ id: ID, nha: 'groq', nhan: 'a', duoi: 'UVwx', bat: true, them: 1 }, { id: ID2, nha: 'groq', nhan: 'b', duoi: 'Gh12', bat: true, them: 2 }], 'keyApi.models': { 'groq/m1': true } },
    // Key không tiền tố: ghim có sẵn (bản PR #8; key cũ không ghim, không tiền tố bị khóa gửi — xác nhận hẹp PR #8, B1).
    secrets: { [`key.${ID2}`]: K2, [`ghim.${ID2}`]: JSON.stringify({ nha: 'groq', goc: 'https://api.groq.com' }), 'cong.token': 'tokenGiaDaiHon16kyTu' }
  })
  const tc = { baseThu: { groq: A.url }, dichThem: [A.url] }
  try {
    const b = await dungWorker(host, {}, tc)
    assert.equal((await b.rq('key.ds')).keys[0].matKhoa, true)
    const t = await goiCong({ port: congHienTai()!.diaChi!.port, token: { gia: 'tokenGiaDaiHon16kyTu' } }, { body: { model: 'groq/m1', messages: [{ role: 'user', content: 'x' }] } })
    assert.equal(t.status, 200)
    await b.w.deactivate()
    const tt = host.data().storage['keyApi.trangThai'] as any
    assert.equal(tt?.tong, 1, 'bộ đếm không được lưu khi nạp thiếu')
    assert.equal(tt?.keys?.[ID2]?.luot, 1)
  } finally {
    await A.dong()
  }
})

test('secrets.protection lỗi thoáng qua lúc khởi động: lệnh bảng sau nạp lại, token vào bộ che và cổng chạy', async () => {
  for (const coKey of [true, false]) {
    // Lỗi suốt lúc khởi động (mọi lần gọi), hết lỗi khi lệnh bảng đầu tiên tới: chỉ nhánh «nạp lại trước mỗi lệnh» dựng
    // được cổng (ca cố ý sai xh-9s HỞ trên CI 20/12/2026 khi chỉ lần gọi đầu lỗi).
    let hong = true
    const host = mockHost({
      capabilities: ['storage:own', 'settings:own', 'secrets:own'],
      results: {
        'secrets.protection': () => {
          if (hong) throw new Error('x')
          return { status: 'os-keyring' }
        }
      } as any,
      settings: { taiTinKhuyenMai: false },
      storage: (coKey ? khoCo() : {}) as any,
      secrets: (coKey ? { [`key.${ID}`]: K, 'cong.token': 'tokenGiaDaiHon16kyTu' } : { 'cong.token': 'tokenGiaDaiHon16kyTu' }) as any
    })
    const b = await dungWorker(host)
    hong = false
    const tt = await b.rq('cong.trangThai')
    assert.equal(tt.khoa, null, `coKey=${coKey}`)
    assert.equal(tt.coToken, true, `coKey=${coKey}: token chưa nạp`)
    assert.equal(tt.dangNghe, true, `coKey=${coKey}: cổng không chạy`)
    await b.w.deactivate()
  }
})

test('kho bí mật treo trong khóa ghi: quá hạn thì nhả khóa; khởi động, lệnh bảng và lần ghi khác không treo', async () => {
  const cu = HAN_BI_MAT.ms
  HAN_BI_MAT.ms = 200
  try {
    const host = hostMoi({ storage: khoCo(), secrets: { [`key.${ID}`]: K, 'cong.token': 'tokenGiaDaiHon16kyTu' } })
    const t0 = Date.now()
    const b = await Promise.race([dungWorker(host, { secretsGet: (k) => (k === 'cong.token' ? 'treo' : null) }), cho(3000).then(() => null)])
    assert.ok(b, 'khởi động treo')
    const kq = await Promise.race([b.rq('cong.nganSach', { key: 1, nha: 2, tong: 3 }), cho(3000).then(() => 'treo')])
    assert.deepEqual(kq, { ok: true })
    assert.ok(Date.now() - t0 < 6000)
    assert.deepEqual(host.data().storage['keyApi.nganSach'], { key: 1, nha: 2, tong: 3 })
  } finally {
    HAN_BI_MAT.ms = cu
  }
})

// ---------- ca 5: blocklist ----------
test('Codex lần 4 ca 5: tên miền chặn mnopqrst.example có trong bản tốt: thêm K bị từ chối, trạng thái lọc không đổi, link vẫn đỏ', async () => {
  const now = Date.now()
  const loc: TrangThaiLoc = {
    banTot: { luc: now, domains: ['mnopqrst.example'] },
    tungChan: { 'mnopqrst.example': now },
    roi: {},
    goChan: [],
    watch: { luc: now, muc: [{ domains: ['xem.example'], checkedOn: new Date(now).toISOString().slice(0, 10) }] },
    lanTai: { luc: now, ok: true, lyDo: null },
    watchLoi: false
  }
  const host = hostMoi({ storage: { 'keyApi.km.loc': loc } })
  const b = await dungWorker(host)
  assert.deepEqual(await b.rq('key.them', { nha: 'groq', noiNhan: 'https://api.groq.com', xacNhanKey: 'https://api.groq.com', nhan: 'k', khoa: K }), { ok: false, ma: 'key_trung_du_lieu' })
  assert.deepEqual(host.data().storage['keyApi.km.loc'], loc)
  const st = (await b.rq('km.ds')).loc as TrangThaiLoc
  assert.equal(xepMau('https://mnopqrst.example/', st, now).mau, 'do')
})

test('ca 5 (bản tải mới): K đã nhận, blocklist mới có tên miền dính mảnh K: coi như tải hỏng, giữ bản cũ, mất «đã xác minh»', async () => {
  const now = Date.now()
  const host = hostMoi({ tai: true, storage: { 'keyApi.km.loc': { banTot: { luc: now, domains: ['cu.example'] }, tungChan: { 'cu.example': now }, roi: {}, goChan: [], watch: null, lanTai: { luc: now, ok: true, lyDo: null }, watchLoi: false } } })
  const fetchGoc = globalThis.fetch
  globalThis.fetch = (async (url: string) =>
    String(url) === KM_URL.blocklist ? new Response('- domain: mnopqrst.example\n- domain: cu.example\n', { status: 200 }) : new Response('x', { status: 404 })) as typeof fetch
  try {
    const b = await dungWorker(host)
    assert.equal((await b.rq('key.them', { nha: 'groq', noiNhan: 'https://api.groq.com', xacNhanKey: 'https://api.groq.com', nhan: 'k', khoa: K })).ok, true)
    await b.rq('km.kiem', { ep: true })
    const st = host.data().storage['keyApi.km.loc'] as TrangThaiLoc
    assert.deepEqual(st.lanTai?.ok, false)
    assert.equal(st.lanTai?.lyDo, 'giong_bi_mat')
    assert.deepEqual(st.banTot?.domains, ['cu.example'])
    assert.equal(xepMau('https://cu.example/', st, now).mau, 'do')
    assert.equal(xepMau('https://la.example/', st, now).moDuoc, false)
    assert.deepEqual(b.viPham, [])
    assert.deepEqual(await kiemHet(host, b.rq), [])
  } finally {
    globalThis.fetch = fetchGoc
  }
})

// ---------- ca 6: giới hạn ngày qua khởi động lại ----------
test('Codex lần 4 ca 6: key abcGioiHanNgayXYZ, gioiHanNgay=1: 200 rồi 429; khởi động lại cùng ngày vẫn 429', async () => {
  const K6 = 'abcGioiHanNgayXYZ'
  const A = await mayGia((_q, r) => traJson(r, 200, choiceOk('ok')))
  const host = hostMoi()
  const tc = { baseThu: { groq: A.url }, dichThem: [A.url] }
  try {
    const b = await dungWorker(host, {}, tc)
    assert.deepEqual((await b.rq('key.them', { nha: 'groq', noiNhan: 'https://api.groq.com', xacNhanKey: 'https://api.groq.com', nhan: 'k', khoa: K6, gioiHanNgay: 1 })).ok, true)
    assert.equal((host.data().storage['keyApi.keys'] as any)[0].gioiHanNgay, 1)
    assert.equal((await b.rq('model.dat', { dich: 'groq/m1', bat: true })).ok, true)
    const token = await tokenCua(b.rq, host)
    const goi = () => goiCong({ port: congHienTai()!.diaChi!.port, token }, { body: { model: 'groq/m1', messages: [{ role: 'user', content: 'x' }] } })
    assert.equal((await goi()).status, 200)
    assert.equal((await goi()).status, 429)
    assert.deepEqual(b.viPham, [])
    await b.w.deactivate()
    const b2 = await dungWorker(host, {}, tc)
    assert.equal((host.data().storage['keyApi.keys'] as any)[0].gioiHanNgay, 1)
    assert.equal((await goi()).status, 429)
    assert.equal(A.nhan.length, 1)
    assert.deepEqual(await kiemHet(host, b2.rq), [])
  } finally {
    await A.dong()
  }
})

// ---------- ca 7: quét lỗi ----------
test('Codex lần 4 ca 7: tin cũ có tiêu đề K, storage.keys() lỗi: thêm K báo quet_loi, K không vào kho bí mật; hết lỗi thì key_trung_du_lieu', async () => {
  const tin = [{ id: 'rss:1', nguon: 'rss', tieuDe: K, luc: Date.now(), link: null, tenMien: [], daXem: false }]
  const host = hostMoi({ storage: { 'keyApi.km.tin': tin } })
  const moc: Moc = {}
  const b = await dungWorker(host, moc)
  moc.keysLoi = true
  assert.deepEqual(await b.rq('key.them', { nha: 'groq', noiNhan: 'https://api.groq.com', xacNhanKey: 'https://api.groq.com', nhan: 'k', khoa: K }), { ok: false, ma: 'quet_loi' })
  assert.equal(daNhan(host).includes(K), false)
  moc.keysLoi = false
  assert.deepEqual(await b.rq('key.them', { nha: 'groq', noiNhan: 'https://api.groq.com', xacNhanKey: 'https://api.groq.com', nhan: 'k', khoa: K }), { ok: false, ma: 'key_trung_du_lieu' })
  assert.deepEqual(host.data().storage['keyApi.km.tin'], tin)
})

// ---------- thêm key dở dang ----------
test('thêm key: ghi danh mục lỗi thì hoàn tác (K không còn trong kho bí mật, bộ che bỏ K)', async () => {
  const moc: Moc = { setLoi: (k) => k === 'keyApi.keys' }
  const host = hostMoi()
  const b = await dungWorker(host, moc)
  assert.equal((await b.rq('key.them', { nha: 'groq', noiNhan: 'https://api.groq.com', xacNhanKey: 'https://api.groq.com', nhan: 'k', khoa: K })).ok, false)
  assert.equal(daNhan(host).includes(K), false)
  moc.setLoi = undefined
  assert.deepEqual(await b.rq('chuoi.dat', { ten: 'mnopqrstuvwx', dich: ['groq/m1'], nhomDuPhong: null }), { ok: true })
})

// ---------- dữ liệu cũ ----------
test('dữ liệu cũ (bản trước KhoGhi) có mảnh key đã nhận: dọn một lần lúc khởi động; ID giữ; blocklist mất tên miền thì mất «đã xác minh»', async () => {
  const now = Date.now()
  const host = hostMoi({
    storage: {
      'keyApi.keys': [{ id: ID, nha: 'groq', nhan: 'n mnopqrst', duoi: 'UVwx', bat: true, them: 1, gioiHanNgay: 3 }],
      'keyApi.models': { 'groq/MNopQRst-x': true, 'groq/ok': true },
      'keyApi.km.loc': { banTot: { luc: now, domains: ['mnopqrst.example', 'tot.example'] }, tungChan: { 'mnopqrst.example': now, 'tot.example': now }, roi: {}, goChan: [], watch: null, lanTai: { luc: now, ok: true, lyDo: null }, watchLoi: false }
    },
    secrets: { [`key.${ID}`]: K, 'cong.token': 'tokenGiaDaiHon16kyTu' }
  })
  const b = await dungWorker(host)
  assert.deepEqual(await kiemHet(host, b.rq), [])
  const keys = host.data().storage['keyApi.keys'] as any[]
  assert.equal(keys[0].id, ID)
  assert.equal(keys[0].gioiHanNgay, 3)
  assert.deepEqual(host.data().storage['keyApi.models'], { 'groq/ok': true })
  const loc = host.data().storage['keyApi.km.loc'] as TrangThaiLoc
  assert.deepEqual(loc.banTot?.domains, ['tot.example'])
  assert.equal(loc.lanTai?.ok, false)
  assert.equal(xepMau('https://la.example/', loc, now).moDuoc, false)
})

// ---------- ngẫu nhiên: mọi trường, ghi dở, thêm song song, khởi động lại ----------
function taoNgau(hat: number) {
  let x = hat >>> 0 || 1
  return () => {
    x ^= x << 13
    x ^= x >>> 17
    x ^= x << 5
    return (x >>> 0) / 4294967296
  }
}

async function motLuot(hat: number): Promise<string[]> {
  const r = taoNgau(hat)
  const chu = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
  const KK = Array.from({ length: 20 + Math.floor(r() * 20) }, () => chu[Math.floor(r() * chu.length)]).join('') + 'Zq9'
  const lat = (s: string) => [...s].map((c) => (r() < 0.5 ? c.toLowerCase() : c.toUpperCase())).join('')
  const mot = () => {
    const i = Math.floor(r() * (KK.length - 7))
    return lat(KK.slice(i, i + 8))
  }
  const th = () => mot().toLowerCase()
  const rss = () => `<feed><entry><id>yt:${th()}</id><title>Ưu đãi ${mot()} mới</title><link rel="alternate" href="https://www.youtube.com/watch?v=${mot()}"/><published>2026-12-17T00:00:00Z</published><media:description>xem ${th()}.com</media:description></entry></feed>`
  const fl = () => JSON.stringify({ providers: [{ slug: `p-${mot()}`, free_tier: mot(), website: `https://${th()}.example/` }, { slug: 'sach', free_tier: 'x', website: '' }] })
  const cl = () => JSON.stringify({ models: [{ id: `m/${mot()}` }, { id: 'sach/1' }] })
  // Nguồn tải sạch (không mảnh K) tới khi `nguonBan` bật.
  let nguonBan = false
  const sachHoa = (s: string) => (nguonBan ? s : s.replace(/[A-Za-z0-9]{8,}/g, (x) => x.slice(0, 4)))
  const fetchGoc = globalThis.fetch
  globalThis.fetch = (async (url: string) => {
    const u = String(url)
    const v = u === KM_URL.rss ? rss() : u === KM_URL.freeLlm ? fl() : u === KM_URL.claw ? cl() : null
    return v === null ? new Response('khong co', { status: 404 }) : new Response(sachHoa(v), { status: 200 })
  }) as typeof fetch
  const host = hostMoi({ tai: true })
  const lot: string[] = []
  // Pha 1 có mảnh K (K chưa nhận) hay không, ngẫu nhiên: khi có thì K phải bị từ chối, khi không thì K được nhận.
  const coTruoc = r() < 0.5
  const moc: Moc = {}
  try {
    const b = await dungWorker(host, moc)
    nguonBan = coTruoc
    if (coTruoc) {
      await b.rq('key.them', { nha: 'groq', noiNhan: 'https://api.groq.com', xacNhanKey: 'https://api.groq.com', nhan: `n ${mot()}`, khoa: `X${Math.floor(r() * 1e9)}abcdefghij`, duAn: mot() })
      await b.rq('model.dat', { dich: `groq/${mot()}`, bat: true })
      await b.rq('chuoi.dat', { ten: th(), dich: [`groq/${mot()}`], nhomDuPhong: null })
      await b.rq('km.goChan', { domain: `${th()}.com` })
      await b.rq('km.kiem', {})
      await b.rq('km.kiem', {})
    }
    // Pha 2: một lần ghi bị giữ (đã qua KhoGhi), thêm K và Y song song, rồi thả.
    moc.giuGhi = ['keyApi.km.tin', 'keyApi.km.chup', 'keyApi.km.loc', 'keyApi.models'][Math.floor(r() * 4)]
    // Lần ghi bị giữ mang mảnh K chỉ khi pha 1 cũng có (để khi coTruoc sai, K PHẢI được nhận).
    const ten = () => (coTruoc ? mot() : `m${Math.floor(r() * 1e6)}`)
    const nen = moc.giuGhi === 'keyApi.models' ? b.rq('model.dat', { dich: `groq/${ten()}`, bat: true }) : moc.giuGhi === 'keyApi.km.loc' ? b.rq('km.goChan', { domain: `${ten().toLowerCase()}.com` }) : b.rq('km.kiem', {})
    await Promise.race([b.daGiu, cho(2000)])
    if (!b.daGiuXay()) lot.push(`không giữ được lần ghi ${moc.giuGhi}`)
    const pK = b.rq('key.them', { nha: 'groq', noiNhan: 'https://api.groq.com', xacNhanKey: 'https://api.groq.com', nhan: 'k', khoa: KK })
    const pY = b.rq('key.them', { nha: 'groq', noiNhan: 'https://api.groq.com', xacNhanKey: 'https://api.groq.com', nhan: 'y', khoa: `Y${Math.floor(r() * 1e9)}mnopqrstuvwxyz` })
    await cho(30)
    b.tha()
    moc.giuGhi = null
    const [, kK] = await Promise.all([nen, pK, pY])
    if (coTruoc && kK.ok) lot.push('K được nhận dù dữ liệu đã lưu có mảnh K')
    if (!coTruoc && !kK.ok) lot.push(`K không được nhận dù dữ liệu sạch (${kK.ma})`)
    // Sau đó mọi nguồn và mọi trường mới đều mang mảnh K.
    nguonBan = true
    await b.rq('km.goChan', { domain: `${th()}.com` })
    await b.rq('chuoi.dat', { ten: th(), dich: [`groq/${mot()}`], nhomDuPhong: null })
    await b.rq('km.kiem', {})
    await b.rq('model.dat', { dich: `groq/${mot()}`, bat: true })
    lot.push(...b.viPham, ...(await kiemHet(host, b.rq, 'trước tắt ')))
    await b.w.deactivate()
    const b2 = await dungWorker(host)
    lot.push(...b2.viPham, ...(await kiemHet(host, b2.rq, 'sau khởi động lại ')))
    await b2.w.deactivate()
  } finally {
    globalThis.fetch = fetchGoc
  }
  return [...new Set(lot)]
}

test('ngẫu nhiên 8 lượt: mảnh key đổi hoa thường ở mọi trường và nguồn tải, ghi dở + thêm key song song, khởi động lại: bất biến giữ ở từng lần ghi', async () => {
  const goc = Date.now() % 100000
  for (let i = 0; i < 8; i++) {
    const hat = goc + i * 7919
    assert.deepEqual(await motLuot(hat), [], `hạt giống ${hat}`)
  }
})

// ---------- đơn vị ----------
function khoTho() {
  const m = new Map<string, unknown>()
  return {
    m,
    kho: {
      get: async (k: string) => (m.has(k) ? JSON.parse(JSON.stringify(m.get(k))) : null),
      set: async (k: string, v: unknown) => void m.set(k, JSON.parse(JSON.stringify(v))),
      keys: async () => [...m.keys()]
    }
  }
}

test('KhoGhi: lần ghi dính mảnh bí mật bị từ chối và storage không đổi; tên trường cố định không bị coi là dính; nạp thiếu chỉ nhận chữ cũ', async () => {
  const t = khoTho()
  const che = new BoChe()
  let du = true
  const kho = new KhoGhi(t.kho, (s) => che.coManh(s), () => du, new Set(['keyApi.trangThai']))
  await kho.set('keyApi.km.tin', [{ id: 'a', tieuDe: 'sạch' }])
  che.them('abcGioiHanNgayXYZ')
  await assert.rejects(kho.set('keyApi.km.tin', [{ id: 'a', tieuDe: 'có hanngayx' }]), (e: unknown) => e instanceof LoiGhi && e.ma === 'giong_key')
  await assert.rejects(kho.set('keyApi.models', { 'groq/HANNGAYXYZ': true }), (e: unknown) => e instanceof LoiGhi && e.ma === 'giong_key')
  assert.deepEqual(t.m.get('keyApi.km.tin'), [{ id: 'a', tieuDe: 'sạch' }])
  await kho.set('keyApi.keys', [{ id: 'x', gioiHanNgay: 1 }])
  du = false
  await assert.rejects(kho.set('keyApi.km.tin', [{ id: 'a', tieuDe: 'mới' }]), (e: unknown) => e instanceof LoiGhi && e.ma === 'nap_thieu')
  await kho.set('keyApi.km.tin', [])
  await kho.set('keyApi.trangThai', { ngay: '2026-12-17', nghi: { 'p:x|groq/m': { den: 1, ma: 'nha_429' } } })
  await assert.rejects(kho.set('khac.ngoai', 1))
  // Ca cố ý sai trong phép thử: bộ dò luôn «sạch» thì lần ghi dính mảnh lọt vào storage.
  const t2 = khoTho()
  await new KhoGhi(t2.kho, () => false, () => true).set('keyApi.km.tin', ['hanngayx'])
  assert.deepEqual(coManh([...t2.m.values()], ['abcGioiHanNgayXYZ']), ['hanngayx'])
})

test('KhoGhi: doc lồng là tuần tự; một lần ghi đang dở thì đoạn độc quyền sau phải chờ', async () => {
  const t = khoTho()
  const kho = new KhoGhi(t.kho, () => false, () => true)
  const thuTu: string[] = []
  let tha!: () => void
  const p1 = kho.doc(async (w) => {
    await new Promise<void>((r) => (tha = r))
    await w.set('keyApi.a', 1)
    thuTu.push('1')
  })
  const p2 = kho.doc(async (w) => {
    thuTu.push(`2:${JSON.stringify(await w.get('keyApi.a'))}`)
  })
  await cho(20)
  tha()
  await Promise.all([p1, p2])
  assert.deepEqual(thuTu, ['1', '2:1'])
})

test('CheLuong: 300 luồng ngẫu nhiên (key đổi hoa thường, chia đoạn ngẫu nhiên, ký tự nhiều đơn vị): không mảnh nào lọt, chữ khác giữ nguyên', () => {
  const r = taoNgau(4242)
  const che = new BoChe()
  che.them(K)
  for (let i = 0; i < 300; i++) {
    const nen = ['xin chào ', 'İ', '😀', 'abc ', 'mnop ', 'qrst ', '\n'][Math.floor(r() * 7)].repeat(1 + Math.floor(r() * 4))
    const co = r() < 0.7
    const giua = co ? [...K.slice(Math.floor(r() * 4))].map((c) => (r() < 0.5 ? c.toLowerCase() : c.toUpperCase())).join('') : ''
    const s = nen + giua + nen
    const l = che.luong()
    let ra = ''
    for (let j = 0; j < s.length; ) {
      const n = 1 + Math.floor(r() * 5)
      ra += l.day(s.slice(j, j + n))
      j += n
    }
    ra += l.xa()
    assert.deepEqual(coManh(ra, [K]), [], `${JSON.stringify(s)} → ${JSON.stringify(ra)}`)
    assert.equal(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(ra), false, 'cắt đôi cặp surrogate')
    if (!co || giua.length < 8) assert.equal(ra, s)
  }
})

test('từ công khai: đủ mã lỗi cổng (MA_HTTP) và mọi tên trường cố định thấy trong storage', async () => {
  const { readFileSync } = await import('node:fs')
  const { fileURLToPath } = await import('node:url')
  const cong = readFileSync(fileURLToPath(new URL('./cong.ts', import.meta.url)), 'utf8')
  const bang = /const MA_HTTP[^{]*\{([\s\S]*?)\n\}/.exec(cong)![1]
  const ma = [...bang.matchAll(/^\s*(\w+):/gm)].map((m) => m[1])
  assert.ok(ma.length > 10)
  assert.deepEqual(ma.filter((x) => !CONG_KHAI.includes(x)), [])
  // Tên trường cố định: mọi khóa đối tượng trong storage sau một kịch bản đủ, trừ khóa của bảng động.
  const host = hostMoi({ tai: true })
  const fetchGoc = globalThis.fetch
  globalThis.fetch = (async (url: string) =>
    String(url) === KM_URL.blocklist ? new Response('- domain: a.example\n', { status: 200 }) : String(url) === KM_URL.watchlist ? new Response('watched:\n  - domains: [b.example]\n    checked_on: 2026-12-01\n', { status: 200 }) : String(url) === KM_URL.rss ? new Response('<feed><entry><id>yt:1</id><title>t</title><published>2026-12-17T00:00:00Z</published></entry></feed>', { status: 200 }) : String(url) === KM_URL.freeLlm ? new Response(JSON.stringify({ providers: [{ slug: 'p', free_tier: 'x', website: 'https://p.example/' }] }), { status: 200 }) : String(url) === KM_URL.claw ? new Response(JSON.stringify({ models: [{ id: 'm/1' }] }), { status: 200 }) : new Response('x', { status: 404 })) as typeof fetch
  try {
    const b = await dungWorker(host)
    await b.rq('key.them', { nha: 'groq', noiNhan: 'https://api.groq.com', xacNhanKey: 'https://api.groq.com', nhan: 'k', khoa: 'zzzzzzzzzzzz1234', duAn: 'da', gioiHanNgay: 2 })
    await b.rq('chuoi.dat', { ten: 'c', dich: ['groq/m1'], nhomDuPhong: ['groq'] })
    await b.rq('cong.nganSach', { key: 1, nha: 2, tong: 3 })
    await b.rq('km.goChan', { domain: 'g.example' })
    await b.rq('km.kiem', {})
    await b.rq('km.kiem', {})
    await b.w.deactivate()
    const DONG: Record<string, string[]> = { 'keyApi.models': [''], 'keyApi.chuoi': [''], 'keyApi.km.loc': ['tungChan', 'roi'], 'keyApi.km.chup': ['nha'], 'keyApi.trangThai': ['theoNha', 'keys', 'nghi', 'hanMucNhom', 'lanLoi'] }
    const thieu = new Set<string>()
    const di = (v: unknown, duong: string, dong: string[]) => {
      if (Array.isArray(v)) return v.forEach((x) => di(x, duong, dong))
      if (!v || typeof v !== 'object') return
      const laDong = dong.includes(duong)
      for (const [k, x] of Object.entries(v)) {
        if (!laDong && !CONG_KHAI.includes(thuong(k))) thieu.add(k)
        di(x, laDong ? `${duong}.*` : duong ? `${duong}.${k}` : k, dong)
      }
    }
    for (const [k, v] of Object.entries(host.data().storage)) if (k.startsWith('keyApi.')) di(v, '', DONG[k] ?? [])
    assert.deepEqual([...thieu], [])
  } finally {
    globalThis.fetch = fetchGoc
  }
})
