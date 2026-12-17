// Lọc ở ĐIỂM RA (Codex xác nhận hẹp lần 3 tại 2a27126b; lỗi lọt key lần thứ 4, nên thôi vá từng đường).
// Phép kiểm kiểu ngẫu nhiên: sinh key giả, chèn mảnh key (đổi hoa thường ngẫu nhiên) vào mọi trường người
// nhập và mọi nguồn tải (metadata key, model, chuỗi, goChan, tin RSS, danh mục Free-LLM/Claw), kể cả lúc
// một lần ghi storage đang dở và một key khác được thêm song song; khẳng định không mảnh 8 ký tự nào của
// key (không phân biệt hoa thường) có trong storage hay trong bất kỳ dữ liệu nào trả bảng.
import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import { cho, donDep } from './thu-chung'
import { KM_URL } from './khuyen-mai'
import { khoSach } from './json-thuan'
import { BoChe } from './che'
import { KhoKey } from './kho-key'
import { kichHoatKeyApi, tatKeyApi } from './worker-key'

afterEach(async () => {
  await tatKeyApi()
  await donDep()
})

const KEY_PANEL = { panel: 'key-api' }
const LENH_DOC = ['key.ds', 'km.ds', 'chuoi.ds', 'cong.trangThai'] as const

/** Bộ sinh số giả ngẫu nhiên có hạt giống (in ra khi trượt để chạy lại đúng ca). */
function taoNgau(hat: number) {
  let x = hat >>> 0 || 1
  return () => {
    x ^= x << 13
    x ^= x >>> 17
    x ^= x << 5
    return (x >>> 0) / 4294967296
  }
}

type Giu = { khoa: string | null; tha: (() => void) | null; daGiu: Promise<void>; baoGiu: () => void }

async function dungWorker(host: ReturnType<typeof mockHost>, giu: Giu, khiSecretSet: (v: string) => void) {
  let p: Promise<void> = Promise.resolve()
  const w = await mountWorker(
    {
      default: (orca: any) => {
        const storage = {
          get: (k: string) => orca.storage.get(k),
          set: async (k: string, v: unknown) => {
            if (giu.khoa === k) {
              giu.khoa = null
              const cho = new Promise<void>((r) => (giu.tha = r))
              giu.baoGiu()
              await cho // giữ lần ghi SAU khi đã lọc, như kịch bản Codex
            }
            return orca.storage.set(k, v)
          },
          delete: (k: string) => orca.storage.delete(k),
          keys: () => orca.storage.keys(),
          onDidChange: (f: any) => orca.storage.onDidChange(f)
        }
        const secrets = {
          get: (k: string) => orca.secrets.get(k),
          set: async (k: string, v: string) => {
            await orca.secrets.set(k, v)
            khiSecretSet(v)
          },
          delete: (k: string) => orca.secrets.delete(k)
        }
        p = kichHoatKeyApi({ host: orca.host, settings: orca.settings, panels: orca.panels, log: (s: string) => orca.log(s), storage, secrets } as any, { cong: 0, ghiCred: async () => true })
      },
      deactivate: tatKeyApi
    } as any,
    { host }
  )
  await p
  return w
}

/** Mọi mảnh 8 ký tự liền của key, chữ thường. */
const manhCua = (k: string) => Array.from({ length: k.length - 7 }, (_, i) => k.slice(i, i + 8).toLowerCase())
const coManh = (s: string, manh: string[]) => {
  const t = s.toLowerCase()
  return manh.filter((m) => t.includes(m))
}

/** Một lượt ngẫu nhiên; trả danh sách chỗ lọt (rỗng là đạt). */
export async function motLuot(hat: number): Promise<string[]> {
  const r = taoNgau(hat)
  const chu = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
  const K = Array.from({ length: 20 + Math.floor(r() * 20) }, () => chu[Math.floor(r() * chu.length)]).join('') + 'Zq9'
  const manh = manhCua(K)
  const lat = (s: string) => [...s].map((c) => (r() < 0.5 ? c.toLowerCase() : c.toUpperCase())).join('')
  const mot = () => {
    const i = Math.floor(r() * (K.length - 7))
    return lat(K.slice(i, i + 8))
  }
  const thuong = () => mot().toLowerCase()

  // Nguồn tải giả: mảnh key trong tiêu đề RSS, slug/free_tier/website Free-LLM, id model Claw.
  const rss = () =>
    `<feed><entry><id>yt:${thuong()}</id><title>Ưu đãi ${mot()} mới</title><link rel="alternate" href="https://www.youtube.com/watch?v=${mot()}"/><published>2026-12-17T00:00:00Z</published><media:description>xem ${thuong()}.com</media:description></entry></feed>`
  const fl = () => JSON.stringify({ providers: [{ slug: `p-${mot()}`, free_tier: mot(), website: `https://${thuong()}.example/` }, { slug: 'sach', free_tier: 'x', website: '' }] })
  const cl = () => JSON.stringify({ models: [{ id: `m/${mot()}` }, { id: 'sach/1' }] })
  const fetchGoc = globalThis.fetch
  globalThis.fetch = (async (url: string) => {
    const u = String(url)
    const v = u === KM_URL.rss ? rss() : u === KM_URL.freeLlm ? fl() : u === KM_URL.claw ? cl() : null
    return v === null ? new Response('khong co', { status: 404 }) : new Response(v, { status: 200 })
  }) as typeof fetch

  let baoGiu!: () => void
  const giu: Giu = { khoa: null, tha: null, daGiu: new Promise<void>((x) => (baoGiu = x)), baoGiu: () => baoGiu() }
  let baoK!: () => void
  const daGhiK = new Promise<void>((x) => (baoK = x))
  const host = mockHost({
    capabilities: ['storage:own', 'settings:own', 'secrets:own'],
    results: { 'secrets.protection': { status: 'os-keyring' } },
    settings: { taiTinKhuyenMai: true },
    storage: {} as any
  })
  const lot: string[] = []
  try {
    const w = await dungWorker(host, giu, (v) => v === K && baoK())
    const rq = (ten: string, i?: unknown) => w.request(ten, i as any, KEY_PANEL)
    // Giai đoạn 1: K chưa có. Mảnh K vào mọi trường người nhập và mọi nguồn tải.
    await rq('key.them', { nha: 'groq', nhan: `n ${mot()}`, khoa: `X${'k'.repeat(4)}${Math.floor(r() * 1e9)}abcdefghij`, duAn: mot() })
    await rq('model.dat', { dich: `groq/${mot()}`, bat: true })
    await rq('chuoi.dat', { ten: thuong(), dich: [`groq/${mot()}`], nhomDuPhong: null })
    await rq('km.goChan', { domain: `${thuong()}.com` })
    await rq('km.kiem', {})
    await rq('km.kiem', {}) // lần hai: Free-LLM có bản trước nên sinh tin
    // Giai đoạn 2: một lần ghi đang dở (đã lọc, chưa ghi xong) khi K được thêm, cùng một key.them song song.
    giu.khoa = ['keyApi.km.tin', 'keyApi.km.chup', 'keyApi.km.loc', 'keyApi.models'][Math.floor(r() * 4)]
    const nen = giu.khoa === 'keyApi.models' ? rq('model.dat', { dich: `groq/${mot()}`, bat: true }) : giu.khoa === 'keyApi.km.loc' ? rq('km.goChan', { domain: `${thuong()}.com` }) : rq('km.kiem', {})
    await Promise.race([giu.daGiu, cho(2000)])
    if (!giu.tha) lot.push(`không giữ được lần ghi ${giu.khoa}`) // phép thử không được đạt suông
    const pK = rq('key.them', { nha: 'groq', nhan: 'k', khoa: K })
    const pY = rq('key.them', { nha: 'groq', nhan: `y ${mot()}`, khoa: `Y${Math.floor(r() * 1e9)}mnopqrstuvwxyz`, duAn: mot() })
    let daCoK = false
    await Promise.race([daGhiK.then(() => (daCoK = true)), cho(2000)])
    if (!daCoK) lot.push('K chưa vào kho bí mật trước khi thả lần ghi')
    giu.tha?.()
    giu.khoa = null
    await Promise.all([nen, pK, pY])
    // Ngay sau khi thêm K (chưa có lần ghi nào khác dọn hộ): storage phải sạch.
    for (const m of coManh(JSON.stringify(host.data().storage), manh)) lot.push(`storage ngay sau thêm K: ${m}`)
    await rq('km.kiem', {}) // lần tải sau khi đã có K: nguồn vẫn chứa mảnh K
    // Kiểm hai điểm ra.
    for (const ten of LENH_DOC) for (const m of coManh(JSON.stringify(await rq(ten)), manh)) lot.push(`${ten}: ${m}`)
    for (const m of coManh(JSON.stringify(host.data().storage), manh)) lot.push(`storage: ${m}`)
    await w.deactivate()
    for (const m of coManh(JSON.stringify(host.data().storage), manh)) lot.push(`storage sau tắt: ${m}`)
  } finally {
    globalThis.fetch = fetchGoc
    giu.tha?.()
  }
  return [...new Set(lot)]
}

test('điểm ra: 8 lượt ngẫu nhiên, mảnh key (đổi hoa thường) ở mọi trường, ghi dở + thêm key song song: storage và bảng không chứa mảnh nào', async () => {
  const goc = Date.now() % 100000
  for (let i = 0; i < 8; i++) {
    const hat = goc + i * 7919
    const lot = await motLuot(hat)
    assert.deepEqual(lot, [], `hạt giống ${hat}`)
  }
})

test('nhập metadata (Codex lần 3): key MNopQRstUVwx với nhãn hay dự án mnopqrstuvwx bị từ chối; storage và bảng không có mảnh', async () => {
  const host = mockHost({ capabilities: ['storage:own', 'settings:own', 'secrets:own'], results: { 'secrets.protection': { status: 'os-keyring' } }, settings: { taiTinKhuyenMai: false }, storage: {} as any })
  const giu: Giu = { khoa: null, tha: null, daGiu: Promise.resolve(), baoGiu: () => {} }
  const w = await dungWorker(host, giu, () => {})
  const K = 'MNopQRstUVwx'
  assert.equal((await w.request('key.them', { nha: 'groq', nhan: 'mnopqrstuvwx', khoa: K }, KEY_PANEL)).ma, 'nhan_giong_key')
  assert.equal((await w.request('key.them', { nha: 'groq', nhan: 'a', khoa: K, duAn: 'mnopqrstuvwx' }, KEY_PANEL)).ma, 'du_an_giong_key')
  assert.equal((await w.request('key.them', { nha: 'groq', nhan: 'a', khoa: K }, KEY_PANEL)).ok, true)
  const manh = manhCua(K)
  assert.deepEqual(coManh(JSON.stringify(host.data().storage) + JSON.stringify(await w.request('key.ds', undefined, KEY_PANEL)), manh), [])
})

// ---------- khoSach đơn vị: từng cơ chế của kho ghi, để mỗi cơ chế có phép kiểm riêng ----------
function khoTho() {
  const m = new Map<string, unknown>()
  let giuKhoa: string | null = null
  let tha: (() => void) | null = null
  let hongKeys = false
  return {
    m,
    giu: (k: string) => (giuKhoa = k),
    tha: () => tha?.(),
    hongKeys: (b: boolean) => (hongKeys = b),
    kho: {
      get: async (k: string) => (m.has(k) ? JSON.parse(JSON.stringify(m.get(k))) : null),
      set: async (k: string, v: unknown) => {
        if (giuKhoa === k) {
          giuKhoa = null
          await new Promise<void>((r) => (tha = r))
        }
        m.set(k, JSON.parse(JSON.stringify(v)))
      },
      keys: async () => {
        if (hongKeys) throw new Error('keys_loi')
        return [...m.keys()]
      }
    }
  }
}

test('khoSach: dữ liệu bẩn ghi TRƯỚC khi có bí mật được quét lại ở lần ghi sau (khóa khác) và bởi quetLai', async () => {
  const t = khoTho()
  const bm: string[] = []
  let pb = 0
  const sach = (s: string) => !bm.some((b) => s.toLowerCase().includes(b))
  const kho = khoSach(t.kho, sach, () => pb)
  await kho.set('keyApi.km.tin', [{ id: 'a', tieuDe: 'Có ABCDEFGH' }])
  bm.push('abcdefgh')
  pb++
  await kho.set('keyApi.khac', 1)
  assert.equal(JSON.stringify(t.m.get('keyApi.km.tin')).toLowerCase().includes('abcdefgh'), false)
  await kho.set('keyApi.km.chup', { claw: ['m/ijklmnop'] })
  bm.push('ijklmnop')
  pb++
  await kho.quetLai()
  assert.deepEqual(t.m.get('keyApi.km.chup'), { claw: [] })
})

test('khoSach: lần ghi đang dở khi bí mật được thêm, không có lần ghi nào sau đó: bản lưu vẫn sạch', async () => {
  const t = khoTho()
  const bm: string[] = []
  let pb = 0
  const sach = (s: string) => !bm.some((b) => s.toLowerCase().includes(b))
  const kho = khoSach(t.kho, sach, () => pb)
  t.giu('keyApi.km.tin')
  const ghi = kho.set('keyApi.km.tin', [{ id: 'a', tieuDe: 'qrstuvwx' }])
  await cho(10)
  bm.push('qrstuvwx')
  pb++
  t.tha()
  await ghi
  assert.deepEqual(t.m.get('keyApi.km.tin'), [{ id: 'a', tieuDe: 'da-che' }])
})

test('khoSach: quét lại lỗi không làm mất lần ghi và lần ghi sau quét lại; khóa ngoài keyApi.* bị từ chối', async () => {
  const t = khoTho()
  const bm: string[] = []
  let pb = 0
  const sach = (s: string) => !bm.some((b) => s.toLowerCase().includes(b))
  const kho = khoSach(t.kho, sach, () => pb)
  await kho.set('keyApi.km.tin', ['yzabcdef'])
  bm.push('yzabcdef')
  pb++
  t.hongKeys(true)
  await kho.set('keyApi.keys', [{ id: 'k1' }])
  assert.deepEqual(t.m.get('keyApi.keys'), [{ id: 'k1' }], 'lần ghi kích hoạt quét lỗi vẫn phải ghi')
  t.hongKeys(false)
  await kho.set('keyApi.khac', 2)
  assert.deepEqual(t.m.get('keyApi.km.tin'), [], 'lần ghi sau phải quét lại')
  await assert.rejects(kho.set('khac.ngoai', 1))
})

test('kho bí mật lỗi lúc nạp (danh mục có key): worker chặn mọi chuỗi ≥ 8 ký tự vào storage và bảng', async () => {
  const K = 'QwErTyUiOpAsDfGh12'
  const host = mockHost({
    capabilities: ['storage:own', 'settings:own', 'secrets:own'],
    results: { 'secrets.protection': { status: 'os-keyring' } },
    settings: { taiTinKhuyenMai: false },
    storage: { 'keyApi.keys': [{ id: 'abc123abc123', nha: 'groq', nhan: 'a', duoi: 'gh12', bat: true, them: 1 }] } as any,
    secrets: { 'key.abc123abc123': K } as any
  })
  let p: Promise<void> = Promise.resolve()
  const w = await mountWorker(
    {
      default: (orca: any) => {
        const secrets = { get: async () => { throw new Error('doc_loi') }, set: (k: string, v: string) => orca.secrets.set(k, v), delete: (k: string) => orca.secrets.delete(k) }
        p = kichHoatKeyApi({ host: orca.host, settings: orca.settings, panels: orca.panels, log: (s: string) => orca.log(s), storage: orca.storage, secrets } as any, { cong: 0, ghiCred: async () => true })
      },
      deactivate: tatKeyApi
    } as any,
    { host }
  )
  await p
  const manh = manhCua(K)
  assert.equal((await w.request('model.dat', { dich: `groq/${K.slice(2, 12).toLowerCase()}`, bat: true }, KEY_PANEL)).ok, false)
  assert.equal((await w.request('km.goChan', { domain: `${K.slice(0, 10).toLowerCase()}.com` }, KEY_PANEL)).ok, false)
  assert.deepEqual(coManh(JSON.stringify(host.data().storage) + JSON.stringify(await w.request('chuoi.ds', undefined, KEY_PANEL)) + JSON.stringify(await w.request('km.ds', undefined, KEY_PANEL)), manh), [])
})

test('KhoKey (lớp riêng, kho thô không qua lọc cuối): nhãn đã lưu chứa mảnh viết thường của key thêm sau bị che trong bản lưu và ds()', async () => {
  const luu = new Map<string, unknown>()
  const bm = new Map<string, string>()
  const kho = new KhoKey(
    {
      host: { has: () => true, call: async () => ({ status: 'os-keyring' }) },
      secrets: { get: async (k) => bm.get(k) ?? null, set: async (k, v) => void bm.set(k, v), delete: async (k) => void bm.delete(k) },
      storage: { get: async (k) => luu.get(k) ?? null, set: async (k, v) => void luu.set(k, JSON.parse(JSON.stringify(v))) }
    },
    new BoChe(),
    async () => true
  )
  await kho.nap()
  const B = 'AbCdEfGhIjKlMnOp12'
  assert.equal((await kho.them({ nha: 'groq', nhan: 'n abcdefgh', khoa: 'zzzzzzzzzzzz1234', duAn: 'efghijkl' })).ok, true)
  assert.equal((await kho.them({ nha: 'groq', nhan: 'b', khoa: B })).ok, true)
  const manh = manhCua(B)
  assert.deepEqual(coManh(JSON.stringify([...luu.values()]) + JSON.stringify(kho.ds()), manh), [])
})
