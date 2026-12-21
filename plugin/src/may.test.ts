import { test } from 'node:test'
import { thuMucTam } from './thu-muc-tam'
// Phép kiểm báo sắp nguội 10 phút và lối cho máy (anh Dũng 16/12/2026). Dữ liệu tự dựng.
import { promises as fs } from 'node:fs'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import { assert } from 'orca/testing'
import { dongMay, duongSapNguoi, ghiNguyenTu, noiDungSapNguoi, phutCon, TepSapNguoi } from './may'
import { loaiCache, nguongSapNguoi } from './model'
import type { CongTac } from './protocol'
import { thanhTrangThai, type DongTom } from './theo-doi'

const PHUT = 60_000
const NOW = Date.parse('2026-12-16T02:00:00Z')

test('ngưỡng sắp nguội: 10 phút cho hạn 1 giờ và 30 phút; hạn 5 phút thì 2 phút', () => {
  assert.equal(nguongSapNguoi(60 * PHUT), 10 * PHUT)
  assert.equal(nguongSapNguoi(30 * PHUT), 10 * PHUT)
  assert.equal(nguongSapNguoi(5 * PHUT), 2 * PHUT)
  assert.equal(loaiCache(11 * PHUT, 60 * PHUT), 'warm')
  assert.equal(loaiCache(10 * PHUT, 60 * PHUT), 'low')
  assert.equal(loaiCache(9 * PHUT, 30 * PHUT), 'low')
  assert.equal(loaiCache(3 * PHUT, 5 * PHUT), 'warm')
  assert.equal(loaiCache(2 * PHUT, 5 * PHUT), 'low')
  assert.equal(loaiCache(0, 60 * PHUT), 'cold')
})

test('phút còn lại: làm tròn xuống, không âm, không biết thì null', () => {
  assert.equal(phutCon(NOW + 9 * PHUT + 59_000, NOW), 9)
  assert.equal(phutCon(NOW + 10 * PHUT, NOW), 10)
  assert.equal(phutCon(NOW + 30_000, NOW), 0)
  assert.equal(phutCon(NOW - 5 * PHUT, NOW), 0)
  assert.equal(phutCon(undefined, NOW), null)
})

const d = (o: Partial<DongTom>): DongTom & { sessionId: string } => ({
  agent: 'claude',
  sessionId: 's1',
  workspace: 'ws',
  duAn: 'du-an',
  trangThai: 'done',
  tinhTrang: 'theo-doi',
  soBuoc: 3,
  ...o
}) as DongTom & { sessionId: string }
const ct = (o: Partial<CongTac>): CongTac => ({ bat: false, khoaLyDo: null, tatLyDo: null, lanToi: null, lyDoKhong: null, ...o })

test('dòng cho máy: đủ trường, đúng phút còn lại, làm ấm, khóa và lý do; phiên done hoặc lịch tự động không báo sapNguoi', () => {
  const x = dongMay(d({ trangThai: 'waiting', cache: { kind: 'low', conLaiMs: 7 * PHUT, hetLuc: NOW + 7 * PHUT + 20_000 } }), NOW, ct({ bat: true }), 'orca-1')
  assert.deepEqual(x, {
    sessionId: 's1',
    idOrca: 'orca-1',
    duAn: 'du-an',
    workspace: 'ws',
    agent: 'claude',
    trangThai: 'waiting',
    tinhTrang: 'theo-doi',
    phutCon: 7,
    hetLuc: NOW + 7 * PHUT + 20_000,
    uocLuong: false,
    lichTuDong: false,
    sapNguoi: true,
    daNguoi: false,
    lamAm: true,
    khoa: false,
    khoaLyDo: null
  })
  const xong = dongMay(d({ trangThai: 'done', cache: { kind: 'low', conLaiMs: 5 * PHUT, hetLuc: NOW + 5 * PHUT } }), NOW, ct({}), 'o-done')
  assert.equal(xong.sapNguoi, false, 'phiên done không được báo sapNguoi')
  const lich = dongMay(d({ trangThai: 'waiting', lichTuDong: true, cache: { kind: 'low', conLaiMs: 5 * PHUT, hetLuc: NOW + 5 * PHUT } }), NOW, ct({}), 'o-lich')
  assert.equal(lich.lichTuDong, true)
  assert.equal(lich.sapNguoi, false, 'phiên lịch tự động không được báo sapNguoi')
  const khoa = dongMay(d({ cache: { kind: 'warm', conLaiMs: 40 * PHUT, hetLuc: NOW + 40 * PHUT } }), NOW, ct({ khoaLyDo: 'Đang kiểm lịch sử phiên (có phải phiên điều phối không): thử lại sau ít phút.' }), undefined)
  assert.equal(khoa.khoa, true)
  assert.ok(/lịch sử phiên/.test(khoa.khoaLyDo!))
  assert.equal(khoa.idOrca, null)
  const nguoi = dongMay(d({ cache: { kind: 'cold', conLaiMs: 0, hetLuc: NOW - PHUT } }), NOW, ct({}), 'o')
  assert.equal(nguoi.phutCon, 0)
  assert.equal(nguoi.daNguoi, true)
  const khongSo = dongMay(d({ tinhTrang: 'chua-nhan-ra' }), NOW, undefined, undefined)
  assert.equal(khongSo.phutCon, null)
  assert.equal(khongSo.khoa, true)
})

test('tệp sap-nguoi.json: chỉ phiên sắp nguội (bỏ phiên done và lịch tự động), nguội sớm nhất lên đầu, có giờ cập nhật', () => {
  const ds = [
    dongMay(d({ sessionId: 'a', trangThai: 'waiting', cache: { kind: 'low', conLaiMs: 9 * PHUT, hetLuc: NOW + 9 * PHUT } }), NOW, ct({}), 'oa'),
    dongMay(d({ sessionId: 'b', trangThai: 'waiting', cache: { kind: 'warm', conLaiMs: 40 * PHUT, hetLuc: NOW + 40 * PHUT } }), NOW, ct({}), 'ob'),
    dongMay(d({ sessionId: 'c', agent: 'codex', trangThai: 'blocked', cache: { kind: 'low', conLaiMs: 3 * PHUT, hetLuc: NOW + 3 * PHUT, uocLuong: true } }), NOW, ct({}), 'oc'),
    dongMay(d({ sessionId: 'd-done', trangThai: 'done', cache: { kind: 'low', conLaiMs: 2 * PHUT, hetLuc: NOW + 2 * PHUT } }), NOW, ct({}), 'od'),
    dongMay(d({ sessionId: 'd-lich', trangThai: 'waiting', lichTuDong: true, cache: { kind: 'low', conLaiMs: 2 * PHUT, hetLuc: NOW + 2 * PHUT } }), NOW, ct({}), 'ol'),
    dongMay(d({ sessionId: 'e', cache: { kind: 'cold', conLaiMs: 0, hetLuc: NOW - PHUT } }), NOW, ct({}), 'oe')
  ]
  const nd = noiDungSapNguoi(ds, NOW)
  assert.deepEqual(nd.sapNguoi.map((x) => x.sessionId), ['c', 'a'])
  assert.equal(nd.soSapNguoi, 2)
  assert.equal(nd.soPhienTheoDoi, 6)
  assert.equal(nd.capNhat, '2026-12-16T02:00:00.000Z')
  assert.equal(nd.nguongPhut, 10)
  assert.equal(nd.sapNguoi[0].uocLuong, true)
})

test('tệp ghi lại mỗi phút và ngay khi danh sách đổi; ghi trọn (tệp tạm rồi đổi tên)', async (ctx) => {
  const ghi: number[] = []
  const t = new TepSapNguoi('x', async (_d, nd: any) => void ghi.push(nd.soSapNguoi))
  const mot = [dongMay(d({ sessionId: 'a', trangThai: 'waiting', cache: { kind: 'low', conLaiMs: 9 * PHUT, hetLuc: NOW + 9 * PHUT + 30_000 } }), NOW, ct({}), 'oa')]
  assert.equal(await t.capNhat(mot, NOW), true)
  assert.equal(await t.capNhat(mot, NOW + 20_000), false) // chưa tới 1 phút, không đổi
  assert.equal(await t.capNhat([], NOW + 25_000), true) // danh sách đổi: ghi ngay
  assert.equal(await t.capNhat([], NOW + 85_000 + 1), true) // đủ 1 phút: ghi lại
  assert.deepEqual(ghi, [1, 0, 0])
  const thu = path.join(thuMucTam(ctx, 'pc-may-'), 'con', 'sap-nguoi.json')
  await ghiNguyenTu(thu, { a: 1 })
  assert.deepEqual(JSON.parse(await fs.readFile(thu, 'utf8')), { a: 1 })
  assert.deepEqual((await fs.readdir(path.dirname(thu))).filter((f) => f.endsWith('.tam')), [])
})

test('ghi đồng thời nhiều lần cùng một tệp (capNhat chạy chồng): không lỗi ENOENT, tệp cuối đọc được, không sót tệp tạm', async (ctx) => {
  const thu = path.join(thuMucTam(ctx, 'pc-may-'), 'sap-nguoi.json')
  const t = new TepSapNguoi(thu, ghiNguyenTu, 0)
  const kq = await Promise.allSettled(Array.from({ length: 20 }, (_, i) => t.capNhat([], NOW + i)))
  assert.deepEqual(kq.filter((x) => x.status === 'rejected').map((x) => String((x as PromiseRejectedResult).reason?.code)), [])
  assert.equal(JSON.parse(await fs.readFile(thu, 'utf8')).soSapNguoi, 0)
  // Bản cuối là lần gọi CUỐI (ghi theo đúng thứ tự gọi; kiểm mù PR #8, NHẸ: chỉ đếm 0 thì đảo thứ tự vẫn đạt).
  assert.equal(JSON.parse(await fs.readFile(thu, 'utf8')).capNhatMs, NOW + 19)
  assert.deepEqual((await fs.readdir(path.dirname(thu))).filter((f) => f.endsWith('.tam')), [])
})

test('TepSapNguoi: lần ghi đầu lỗi → lỗi về đúng bên gọi; hai lần sau vẫn chạy, đúng thứ tự, không chồng', async (ctx) => {
  const thuTu: number[] = []
  let dangGhi = 0
  let chong = 0
  let lan = 0
  const t = new TepSapNguoi('x', async (_d, nd: any) => {
    dangGhi++
    if (dangGhi > 1) chong++
    await new Promise((r) => setTimeout(r, 3))
    dangGhi--
    if (lan++ === 0) throw Object.assign(new Error('EPERM'), { code: 'EPERM' })
    thuTu.push(nd.capNhatMs)
  }, 0)
  const kq = await Promise.allSettled([t.capNhat([], NOW), t.capNhat([], NOW + 1), t.capNhat([], NOW + 2)])
  assert.deepEqual(kq.map((x) => x.status), ['rejected', 'fulfilled', 'fulfilled'])
  assert.equal(String((kq[0] as PromiseRejectedResult).reason.code), 'EPERM')
  assert.deepEqual(thuTu, [NOW + 1, NOW + 2])
  assert.equal(chong, 0)
})

test('TepSapNguoi: hai capNhat gọi chồng nhau thì ghi lần lượt, không chồng lên nhau', async (ctx) => {
  let dangGhi = 0
  let chong = 0
  const t = new TepSapNguoi('x', async () => {
    dangGhi++
    if (dangGhi > 1) chong++
    await new Promise((r) => setTimeout(r, 5))
    dangGhi--
  }, 0)
  await Promise.all([t.capNhat([], NOW), t.capNhat([], NOW + 1), t.capNhat([], NOW + 2)])
  assert.equal(chong, 0, 'hai lần ghi chạy chồng')
})

test('đường tệp: %LOCALAPPDATA%\\phien-cache\\sap-nguoi.json; biến thử thay được', () => {
  assert.equal(duongSapNguoi({ LOCALAPPDATA: 'C:\\U\\AppData\\Local' }), path.join('C:\\U\\AppData\\Local', 'phien-cache', 'sap-nguoi.json'))
  assert.equal(duongSapNguoi({ PHIEN_CACHE_SAP_NGUOI: 'D:\\t\\a.json', LOCALAPPDATA: 'x' }), 'D:\\t\\a.json')
})

test('thanh trạng thái báo động: sắp nguội mà agent chờ anh thì đỏ, biểu tượng cảnh báo; đang chạy, done hoặc lịch tự động thì không', () => {
  const sap = d({ trangThai: 'waiting', cache: { kind: 'low', conLaiMs: 5 * PHUT, hetLuc: NOW + 5 * PHUT } })
  const t = thanhTrangThai([sap])
  assert.equal(t.tone, 'danger')
  assert.equal(t.icon, 'warning')
  assert.ok(t.text.startsWith('⚠'))
  const chay = thanhTrangThai([{ ...sap, trangThai: 'working' }])
  assert.equal(chay.tone, 'neutral')
  assert.equal(chay.icon, 'gauge')
  const xong = thanhTrangThai([{ ...sap, trangThai: 'done' }])
  assert.equal(xong.tone, 'neutral')
  assert.equal(xong.icon, 'gauge')
  assert.equal(xong.text.includes('sắp nguội'), false)
  const lich = thanhTrangThai([{ ...sap, lichTuDong: true }])
  assert.equal(lich.tone, 'neutral')
  assert.equal(lich.icon, 'gauge')
  assert.equal(lich.text.includes('sắp nguội'), false)
  assert.ok(thanhTrangThai([d({ cache: { kind: 'cold', conLaiMs: 0 } })]).tooltip.includes('đã nguội'))
})

test('mọi tệp kiểm có dựng worker đều chỉ tệp sap-nguoi.json vào thư mục tạm (không ghi đè tệp thật)', async (ctx) => {
  // fileURLToPath, không dùng URL.pathname: đường tạm dạng ngắn 8.3 (RUNNER~1 trên CI) thành %7E (gặp 19/12/2026).
  const src = path.dirname(fileURLToPath(import.meta.url))
  const sai: string[] = []
  for (const f of await fs.readdir(src)) {
    if (!/\.test\.tsx?$/.test(f)) continue
    const s = await fs.readFile(path.join(src, f), 'utf8')
    // Dòng trả lại biến cũ (`= cu`) không tính: phải có dòng trỏ biến vào chỗ tạm (ca cố ý sai lọt trên CI 20/12/2026).
    if (/\bmountWorker\b/.test(s) && /['"]\.\/worker['"]/.test(s) && !/process\.env\.PHIEN_CACHE_SAP_NGUOI\s*=\s*(?!cu\b)\S/.test(s)) sai.push(f)
  }
  assert.deepEqual(sai, [])
})

