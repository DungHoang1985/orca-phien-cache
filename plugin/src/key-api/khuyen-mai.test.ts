// Phép thử mục «Khuyến mại» (THIET-KE.md §8). Không gọi mạng thật: fetch đi qua goiRa tới máy chủ giả,
// hoặc hàm goiRa giả đếm lệnh gọi.
import { readFileSync } from 'node:fs'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, assert, test } from 'orca/testing'
import { BLOCKLIST_NEN } from './blocklist-nen'
import { taoGoiRa, type GoiRa } from './goi-ra'
import { apBlocklist, docBlocklist, docWatchlist, khop, NGAY, tapChan, trangThaiLocRong, xepMau, xetBanMoi, type TrangThaiLoc } from './km-loc'
import { docRss, KhuyenMai, KHOA_LOC, KHOA_TIN, KM_URL } from './khuyen-mai'
import { mayGia, donDep } from './thu-chung'

afterEach(donDep)

const MAU = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'mau', 'km')
const BL = readFileSync(path.join(MAU, 'blocklist.yaml'), 'utf8')
const WL = readFileSync(path.join(MAU, 'watchlist.yaml'), 'utf8')
const RSS = readFileSync(path.join(MAU, 'rss.xml'), 'utf8')
const NOW = Date.parse('2026-12-17T05:00:00Z')

function khoGia(dau: Record<string, unknown> = {}) {
  const m = new Map<string, unknown>(Object.entries(dau))
  return { m, get: async (k: string) => (m.has(k) ? JSON.parse(JSON.stringify(m.get(k))) : null), set: async (k: string, v: unknown) => void m.set(k, JSON.parse(JSON.stringify(v))) }
}

/** goiRa giả: trả nội dung theo URL, đếm lệnh gọi. */
function goiGia(noiDung: Partial<Record<string, string | number>>) {
  const goi: string[] = []
  const fn: GoiRa = async (url) => {
    goi.push(url)
    const v = noiDung[url]
    if (typeof v === 'number') return new Response('x', { status: v })
    return new Response(v ?? '', { status: v === undefined ? 404 : 200 })
  }
  return { fn, goi }
}
const DU = { [KM_URL.blocklist]: BL, [KM_URL.watchlist]: WL, [KM_URL.rss]: RSS, [KM_URL.freeLlm]: '{"providers":[]}', [KM_URL.claw]: '{"models":[]}' }

test('công tắc tắt: 0 lệnh gọi mạng trong một ngày giả (lịch hằng giờ chạy 24 lần)', async () => {
  const g = goiGia(DU)
  let t = NOW
  const km = new KhuyenMai(g.fn, khoGia(), async () => false, () => t)
  for (let i = 0; i < 24; i++) {
    await km.henNgay()
    t += 3600_000
  }
  assert.deepEqual(await km.kiem(), { ok: false, ma: 'tat' })
  assert.equal(g.goi.length, 0)
})

test('công tắc bật: chỉ các URL định sẵn được gọi (không gọi link trong mô tả video)', async () => {
  const g = goiGia(DU)
  const km = new KhuyenMai(g.fn, khoGia(), async () => true, () => NOW)
  const kq = await km.kiem()
  assert.equal(kq.ok, true)
  assert.deepEqual([...g.goi].sort(), Object.values(KM_URL).sort())
  const tin = await km.tin()
  assert.ok(tin.some((x) => x.tenMien.includes('orthex.ai')))
})

test('goiRa với công tắc: tắt thì nguồn tin ngoài danh sách đích; bật thì chỉ đúng URL (khác kênh bị từ chối)', async () => {
  let bat = false
  const g = taoGoiRa(() => (bat ? Object.values(KM_URL) : []))
  await assert.rejects(g(KM_URL.blocklist, {}))
  bat = true
  await assert.rejects(g('https://www.youtube.com/feeds/videos.xml?channel_id=UCkhac', {}))
  await assert.rejects(g('https://raw.githubusercontent.com/mvalentsev/awesome-free-ai-coding/main/blocklist.yaml?x=1', {}))
  await assert.rejects(g('https://raw.githubusercontent.com/ke-khac/repo/main/blocklist.yaml', {}))
})

test('km.kiem với chuyển hướng 307/308: máy 2 nhận 0', async () => {
  const M2 = await mayGia((_q, r) => void r.end(BL))
  const M1 = await mayGia((_q, r) => {
    r.writeHead(308, { Location: `${M2.url}/blocklist.yaml` })
    r.end()
  })
  const g = taoGoiRa(() => [`${M1.url}/blocklist.yaml`])
  try {
    const km = new KhuyenMai(async (url, yc) => g(url === KM_URL.blocklist ? `${M1.url}/blocklist.yaml` : 'https://khong.co/x', yc), khoGia(), async () => true, () => NOW)
    await km.kiem()
    assert.equal(M1.nhan.length, 1)
    assert.equal(M2.nhan.length, 0)
    assert.equal((await km.loc()).lanTai?.ok, false)
  } finally {
    await M1.dong()
    await M2.dong()
  }
})

test('so khớp: api.kenari.id và kenari.id. đỏ; notkenari.id không đỏ', () => {
  const st = trangThaiLocRong()
  assert.equal(xepMau('https://api.kenari.id/x', st, NOW).mau, 'do')
  assert.equal(xepMau('https://kenari.id./x', st, NOW).mau, 'do')
  assert.notEqual(xepMau('https://notkenari.id/x', st, NOW).mau, 'do')
  assert.equal(khop('notkenari.id', 'kenari.id'), false)
})

test('https://user:pw@good.com đỏ; http:// không có link', () => {
  const st = trangThaiLocRong()
  assert.equal(xepMau('https://user:pw@good.com/', st, NOW).mau, 'do')
  const h = xepMau('http://good.com/', st, NOW)
  assert.equal(h.moDuoc, false)
  assert.equal(h.lyDo, 'khong_https')
})

test('YAML: reason nhiều dòng (khối >- và thụt lề) đọc đúng 53 mục; mục thiếu domain được nhận ra', () => {
  const muc = docBlocklist(BL)
  assert.equal(muc.length, 53)
  assert.ok(muc.every((m) => m.domain))
  assert.deepEqual(
    muc.map((m) => m.domain),
    [...BLOCKLIST_NEN]
  )
  const thieu = docBlocklist('- domain: a.com\n  reason: >-\n    dài\n    nữa\n- reason: không có domain\n  khác: x\n- domain: b.com\n')
  assert.deepEqual(
    thieu.map((m) => m.domain),
    ['a.com', null, 'b.com']
  )
})

test('watchlist: đọc domains [a, b] và checked_on; mục quá 90 ngày vàng «cần xét lại»', () => {
  const w = docWatchlist(WL)
  assert.ok(w.length >= 5)
  assert.deepEqual(w[0].domains, ['100milionseek.top', 'devseek.space'])
  assert.equal(w[0].checkedOn, '2026-11-30')
  const st: TrangThaiLoc = {
    ...trangThaiLocRong(),
    banTot: { luc: NOW, domains: ['x.com'] },
    lanTai: { luc: NOW, ok: true, lyDo: null },
    watch: { luc: NOW, muc: [{ domains: ['cu.com'], checkedOn: '2026-08-01' }, { domains: ['moi.com'], checkedOn: '2026-12-01' }] }
  }
  assert.equal(xepMau('https://api.cu.com/', st, NOW).lyDo, 'can_xet_lai')
  assert.equal(xepMau('https://moi.com/', st, NOW).lyDo, 'watchlist')
})

test('mất mạng lần đầu: chỉ mở được link chính chủ; kenari.id vẫn đỏ nhờ bản nền', async () => {
  const km = new KhuyenMai(goiGia({}).fn, khoGia(), async () => true, () => NOW)
  await km.kiem()
  const st = await km.loc()
  assert.equal(xepMau('https://openrouter.ai/keys', st, NOW).moDuoc, true)
  assert.equal(xepMau('https://la.example.com/', st, NOW).moDuoc, false)
  assert.equal(xepMau('https://kenari.id/', st, NOW).mau, 'do')
  assert.ok(tapChan(trangThaiLocRong()).has('kenari.id'))
})

test('bản mới 53 mục, một mục mất domain (đúng mục kenari.id): bị bỏ, kenari.id vẫn đỏ, link ngoài nhà chính chủ bị khóa', async () => {
  const kho = khoGia()
  const km = new KhuyenMai(goiGia(DU).fn, kho, async () => true, () => NOW)
  await km.kiem()
  assert.equal((await km.loc()).lanTai?.ok, true)
  const hong = BL.replace('- domain: kenari.id', '- reason2: x\n  ten: kenari.id')
  assert.equal(docBlocklist(hong).length, 53)
  const km2 = new KhuyenMai(goiGia({ ...DU, [KM_URL.blocklist]: hong }).fn, kho, async () => true, () => NOW + 1000)
  await km2.kiem()
  const st = await km2.loc()
  assert.deepEqual(st.lanTai, { luc: NOW + 1000, ok: false, lyDo: 'muc_hong' })
  assert.equal(st.banTot?.domains.length, 53)
  assert.equal(xepMau('https://kenari.id', st, NOW).mau, 'do')
  assert.equal(xepMau('https://la.example.com/', st, NOW).moDuoc, false)
})

test('bản mới rỗng, hoặc chỉ có chú thích: bị bỏ, giữ bản tốt, khóa link', () => {
  assert.deepEqual(xetBanMoi(docBlocklist(''), 53), { ok: false, lyDo: 'rong' })
  assert.deepEqual(xetBanMoi(docBlocklist('# chỉ chú thích\n# nữa\n'), 53), { ok: false, lyDo: 'rong' })
  let st = apBlocklist(trangThaiLocRong(), xetBanMoi(docBlocklist(BL), null), NOW)
  st = apBlocklist(st, xetBanMoi(docBlocklist(''), 53), NOW + 1)
  assert.equal(st.banTot?.domains.length, 53)
  assert.equal(xepMau('https://la.example.com/', st, NOW + 1).moDuoc, false)
})

test('bản mới hợp lệ nhưng không còn kenari.id: kenari.id vẫn đỏ, hiện «đã rời blocklist»', () => {
  let st = apBlocklist(trangThaiLocRong(), xetBanMoi(docBlocklist(BL), null), NOW)
  const bot = BL.replace(/- domain: kenari\.id[\s\S]*?(?=\n- domain:)/, '')
  assert.equal(docBlocklist(bot).length, 52)
  st = apBlocklist(st, xetBanMoi(docBlocklist(bot), 53), NOW + 1)
  assert.equal(st.lanTai?.ok, true)
  const x = xepMau('https://kenari.id/', st, NOW + 1)
  assert.equal(x.mau, 'do')
  assert.equal(x.lyDo, 'da_roi_blocklist_giu_chan')
  // Bản nền không nằm trong tập: vẫn giữ nhờ cộng dồn (gỡ bản nền để thử riêng luật cộng dồn).
  const khongNen = { ...st, goChan: [] }
  assert.ok(Object.keys(khongNen.tungChan).includes('kenari.id'))
})

test('chặn cộng dồn với tên miền KHÔNG có trong bản nền: rời bản mới vẫn đỏ; chỉ «Gỡ chặn» mới gỡ', () => {
  const ds = (xs: string[]) => xs.map((d) => `- domain: ${d}\n  reason: x`).join('\n')
  let st = apBlocklist(trangThaiLocRong(), xetBanMoi(docBlocklist(ds(['x1.example', 'x2.example', 'x3.example', 'x4.example', 'x5.example'])), null), NOW)
  st = apBlocklist(st, xetBanMoi(docBlocklist(ds(['x1.example', 'x2.example', 'x3.example', 'x4.example', 'y.example'])), 5), NOW + 1)
  assert.equal(st.lanTai?.ok, true)
  const x = xepMau('https://api.x5.example/', st, NOW + 1)
  assert.equal(x.mau, 'do')
  assert.equal(x.lyDo, 'da_roi_blocklist_giu_chan')
  assert.notEqual(xepMau('https://x5.example/', { ...st, goChan: ['x5.example'] }, NOW + 1).mau, 'do')
})

test('bản mới chỉ còn 30 mục (giảm hơn 20%): bị bỏ; anh bấm «Nhận bản mới» thì nhận nhưng chặn cũ vẫn giữ', () => {
  const muc30 = docBlocklist(BL).slice(0, 30)
  assert.deepEqual(xetBanMoi(muc30, 53), { ok: false, lyDo: 'giam_qua_20' })
  let st = apBlocklist(trangThaiLocRong(), xetBanMoi(docBlocklist(BL), null), NOW)
  st = apBlocklist(st, xetBanMoi(muc30, 53, true), NOW + 1)
  assert.equal(st.banTot?.domains.length, 30)
  assert.equal(xepMau('https://xiu.ai/', st, NOW).mau, 'do')
})

test('bản tốt 8 ngày tuổi: khóa link ngoài nhà chính chủ', () => {
  const st: TrangThaiLoc = { ...apBlocklist(trangThaiLocRong(), xetBanMoi(docBlocklist(BL), null), NOW), watch: { luc: NOW, muc: [{ domains: ['ok.com'], checkedOn: '2026-12-10' }] } }
  assert.equal(xepMau('https://moi-la.com/', st, NOW + NGAY).moDuoc, true)
  assert.equal(xepMau('https://moi-la.com/', st, NOW + 8 * NGAY).moDuoc, false)
  assert.equal(xepMau('https://openrouter.ai/keys', st, NOW + 8 * NGAY).moDuoc, true)
})

test('RSS: tiêu đề, ngày, link video; tên miền trong mô tả chỉ là chữ', () => {
  const t = docRss(RSS)
  assert.equal(t.length, 2)
  assert.equal(t[0].tieuDe, 'Nhà A tặng 150M token & model mới')
  assert.equal(t[0].link, 'https://www.youtube.com/shorts/aaaaaaaaaa1')
  assert.deepEqual(t[0].tenMien.sort(), ['api.kenari.id', 'lua.example', 'orthex.ai'])
  assert.equal(t[0].luc, Date.parse('2026-12-16T11:30:32+00:00'))
})

test('lưu tin: storage chỉ có tin và trạng thái lọc, không có thân tải về', async () => {
  const kho = khoGia()
  await new KhuyenMai(goiGia(DU).fn, kho, async () => true, () => NOW).kiem()
  assert.ok(kho.m.has(KHOA_LOC) && kho.m.has(KHOA_TIN))
  assert.equal(JSON.stringify([...kho.m.values()]).includes('reason'), false)
})

// Codex xác nhận hẹp lần 2 (NẶNG 1): kiem() giữ bản `keyApi.km.loc` đọc TRƯỚC khi tải rồi ghi đè. Lớp
// Từ lần 5 (NGUYEN-NHAN-GOC.md): KhuyenMai không sửa danh sách đã lưu (kiểm mảnh là việc của KhoGhi lúc ghi và
// lúc nhận key); kiem() vẫn áp lên bản mới nhất nên không làm mất lần gỡ chặn xảy ra trong lúc tải.
test('NẶNG 1 (Codex lần 2): kiem() ghi bản mới nhất, không sửa danh sách gỡ chặn đã lưu, không mất gỡ chặn đồng thời', async () => {
  const kho = khoGia({ [KHOA_LOC]: { ...trangThaiLocRong(), goChan: ['bimat123456.com'] } })
  const biMat = new Set<string>()
  const sach = (d: string) => ![...biMat].some((b) => d.includes(b))
  let tha!: () => void
  const giu = new Promise<void>((r) => (tha = r))
  let daGoi!: () => void
  const daGoiDau = new Promise<void>((r) => (daGoi = r))
  const g = goiGia(DU)
  let lan = 0
  const goiRa: GoiRa = async (url, yc) => {
    if (lan++ === 0) {
      daGoi()
      await giu
    }
    return g.fn(url, yc)
  }
  const km = new KhuyenMai(goiRa, kho, async () => true, () => NOW, () => {}, undefined, sach)
  const dang = km.kiem()
  await daGoiDau
  biMat.add('bimat123456') // «thêm key» trong lúc tải
  await km.goChan('them.example') // anh gỡ chặn trong lúc tải
  tha()
  assert.equal((await dang).ok, true)
  const st = kho.m.get(KHOA_LOC) as TrangThaiLoc
  assert.deepEqual(st.goChan, ['bimat123456.com', 'them.example'])
  assert.ok(st.banTot, 'kết quả tải vẫn được ghi')
})

test('keyApi.km.loc: hai lần gỡ chặn cùng lúc đều được giữ (cập nhật tuần tự, không ghi đè lẫn nhau)', async () => {
  const kho = khoGia()
  const km = new KhuyenMai(goiGia(DU).fn, kho, async () => true, () => NOW)
  await Promise.all([km.goChan('a.example'), km.goChan('b.example'), km.goChan('c.example')])
  assert.deepEqual([...(kho.m.get(KHOA_LOC) as TrangThaiLoc).goChan].sort(), ['a.example', 'b.example', 'c.example'])
})

// Thủy Còi giao thêm (sau phản biện 70a26208): keyApi.km.tin, keyApi.km.chup ghi tuần tự trên bản mới nhất.
test('keyApi.km.tin: daXem chen giữa lúc kiem đọc rồi ghi danh sách tin: dấu đã xem không mất', async () => {
  const kho = khoGia({ [KHOA_TIN]: [{ id: 'cu:1', nguon: 'rss', tieuDe: 'cũ', luc: 0, link: null, tenMien: [], daXem: false }] })
  let tha!: () => void
  const giu = new Promise<void>((r) => (tha = r))
  let daGiu!: () => void
  const dangGiu = new Promise<void>((r) => (daGiu = r))
  let lanTin = 0
  const getGoc = kho.get
  kho.get = async (k: string) => {
    if (k === KHOA_TIN && lanTin++ === 0) {
      const v = await getGoc(k)
      daGiu()
      await giu
      return v
    }
    return getGoc(k)
  }
  const km = new KhuyenMai(goiGia(DU).fn, kho, async () => true, () => NOW)
  const dang = km.kiem()
  await dangGiu
  const xem = km.daXem('cu:1')
  await cho0()
  tha()
  await dang
  await xem
  const ds = kho.m.get(KHOA_TIN) as { id: string; daXem: boolean }[]
  assert.equal(ds.find((t) => t.id === 'cu:1')?.daXem, true)
  assert.ok(ds.length > 1, 'tin mới của kiem vẫn được ghi')
})

const KHOA_CHUP = 'keyApi.km.chup'
const cho0 = () => new Promise((r) => setTimeout(r, 10))

test('keyApi.km.chup: lần kiem cũ tải hỏng free-llm không ghi đè bản chụp mới hơn của lần kiem chen giữa', async () => {
  const kho = khoGia({ [KHOA_CHUP]: { nha: { cu: { free: 'x', web: '' } } } })
  const noiDung: Record<string, string | number> = { ...DU, [KM_URL.freeLlm]: '{"providers":[{"slug":"moi","free_tier":"y","website":""}]}' }
  let tha!: () => void
  const giu = new Promise<void>((r) => (tha = r))
  let daGiu!: () => void
  const dangGiu = new Promise<void>((r) => (daGiu = r))
  let lanRss = 0
  const g = goiGia(noiDung)
  // Giữ lần tải RSS đầu: lúc đó lần kiem A đã đọc bản chụp cũ.
  const goiRa: GoiRa = async (url, yc) => {
    if (url === KM_URL.rss && lanRss++ === 0) {
      daGiu()
      await giu
    }
    return g.fn(url, yc)
  }
  const km = new KhuyenMai(goiRa, kho, async () => true, () => NOW)
  const a = km.kiem()
  await dangGiu
  assert.equal((await km.kiem()).ok, true)
  noiDung[KM_URL.freeLlm] = 404
  tha()
  await a
  assert.deepEqual(Object.keys((kho.m.get(KHOA_CHUP) as { nha: object }).nha), ['moi'])
})
