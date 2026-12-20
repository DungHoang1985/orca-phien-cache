// Phép kiểm tĩnh Key API (THIET-KE.md §5.2, §6.2, §6.5, §7, §9). Dò tĩnh KHÔNG thay phép thử chạy
// (cong.test.ts, kho-key.test.ts…); nó giữ cho các luật không bị đi vòng khi sửa mã sau này.
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import { assert, test } from 'orca/testing'

const KEY = path.dirname(fileURLToPath(import.meta.url))
const SRC = path.dirname(KEY)
const GOC = path.dirname(SRC)
const NODE_GOC = /^(?:node:|fs$|path$|os$|child_process$|url$|crypto$|util$|stream$|events$|http$|net$)/

/** Bỏ chú thích (giữ chuỗi), để dò mã thật. */
export function boChuThich(s: string): string {
  return s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1')
}

function docTep(p: string): string {
  return readFileSync(p, 'utf8')
}

/** Đồ thị nhập lúc chạy của một tệp (bỏ `import type`, chỉ theo đường tương đối). */
export function doThiNhap(tep: string, da = new Map<string, string[]>()): Map<string, string[]> {
  if (da.has(tep)) return da
  const s = docTep(tep)
  const ngoai: string[] = []
  da.set(tep, ngoai)
  const re = /^\s*(?:import|export)\s+(type\s+)?(?:[^'"]*?\sfrom\s+)?['"]([^'"]+)['"]|\b(?:require|import)\(\s*['"]([^'"]+)['"]\s*\)/gm
  for (const m of s.matchAll(re)) {
    if (m[1]) continue
    const ten = m[2] ?? m[3]
    if (ten.startsWith('.')) {
      const g = path.resolve(path.dirname(tep), ten)
      const thu = [g, `${g}.ts`, `${g}.tsx`, path.join(g, 'index.ts')].find((p) => {
        try {
          return !!docTep(p)
        } catch {
          return false
        }
      })
      if (thu) doThiNhap(thu, da)
    } else ngoai.push(ten)
  }
  return da
}

const manifest = JSON.parse(docTep(path.join(GOC, 'orca-plugin.json')))
const ENTRIES: string[] = manifest.contributes.panels.map((p: { entry: string }) => path.join(GOC, p.entry))

/** Mọi tệp nguồn (không phải phép thử, không phải công cụ thử) trong một thư mục, đệ quy. */
function tepNguon(thuMuc: string): string[] {
  const ra: string[] = []
  for (const e of readdirSync(thuMuc, { withFileTypes: true })) {
    const p = path.join(thuMuc, e.name)
    if (e.isDirectory()) ra.push(...tepNguon(p))
    else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) && !/\.check\.ts$/.test(e.name) && e.name !== 'thu-chung.ts') ra.push(p)
  }
  return ra
}

/** Luật dò: trả các vi phạm. Tách thành hàm để tự kiểm bằng ca cố ý sai bên dưới. */
export function viPhamSecrets(tep: Record<string, string>, choPhep: string): string[] {
  return Object.entries(tep)
    .filter(([p, s]) => path.basename(p) !== choPhep && /\bsecrets\b|host\.call\(\s*['"]secrets\./.test(boChuThich(s).replace(/'secrets\.protection'/g, '')))
    .map(([p]) => path.basename(p))
}

test('manifest có hai panel; đồ thị nhập của MỌI panel không kéo mô-đun node:', () => {
  assert.equal(ENTRIES.length, 2)
  const sai: string[] = []
  for (const e of ENTRIES) for (const [tep, ngoai] of doThiNhap(e)) for (const t of ngoai) if (NODE_GOC.test(t)) sai.push(`${path.basename(e)}: ${path.basename(tep)} → ${t}`)
  assert.deepEqual(sai, [])
})

test('đồ thị nhập của mọi panel không chạm kho bí mật (secrets) dưới bất kỳ dạng nào', () => {
  const tep: Record<string, string> = {}
  for (const e of ENTRIES) for (const [p] of doThiNhap(e)) tep[p] = docTep(p)
  assert.ok(Object.keys(tep).some((p) => p.endsWith(path.join('key-api', 'panel.tsx'))))
  assert.deepEqual(viPhamSecrets(tep, '__khong_co__'), [])
})

test('toàn plugin: chỉ key-api/kho-key.ts được nhắc tới secrets (ngoài secrets.protection trong chú thích)', () => {
  const tep: Record<string, string> = {}
  for (const p of tepNguon(SRC)) tep[p] = docTep(p)
  assert.deepEqual(viPhamSecrets(tep, 'kho-key.ts'), [])
})

test('máy dò secrets bắt được ca cố ý sai (host.call secrets.get trong panel)', () => {
  const panel = docTep(path.join(KEY, 'panel.tsx'))
  const sai = panel.replace('async function tai(): Promise<void> {', "async function tai(): Promise<void> {\n  await host.call('secrets.get', { key: 'x' })")
  assert.deepEqual(viPhamSecrets({ 'panel.tsx': sai }, 'kho-key.ts'), ['panel.tsx'])
})

/** Cổng nơi nhận (docs/PHUONG-AN-NOI-NHAN-KEY.md BB-2, BB-3): chỉ goi-ra.ts gắn header Authorization và mở kết nối ra
 *  ngoài; `YeuCauRa` không còn trường `khoa` trần (chỉ `phieu`); không mã nào dùng lại ghi đè URL `cfg.baseUrl`; không tệp
 *  mã chạy thật nào nhập thu-chung.ts (tệp phụ phép thử). Trả tên tệp vi phạm theo từng luật. */
export function viPhamNoiNhan(tep: Record<string, string>): string[] {
  const ra: string[] = []
  for (const [ten, s0] of Object.entries(tep)) {
    const s = boChuThich(s0)
    const laGoiRa = ten === 'goi-ra.ts'
    if (!laGoiRa && /\bAuthorization\s*[:=]|\[\s*['"`]authorization['"`]\s*\]/i.test(s)) ra.push(`${ten}: gắn Authorization`)
    if (!laGoiRa && /\bhttps?\.(?:request|get)\s*\(|\btls\.connect\b|\bnet\.connect\b|\bcreateConnection\s*\(|\bWebSocket\b|['"]undici['"]/.test(s)) ra.push(`${ten}: mở kết nối ra ngoài`)
    if (laGoiRa && /export type YeuCauRa = \{[^}]*\bkhoa\??\s*:/.test(s)) ra.push(`${ten}: YeuCauRa nhận khoa trần`)
    if (/\bcfg\??\.baseUrl\b|\bbaseUrl\?\.\[/.test(s)) ra.push(`${ten}: ghi đè baseUrl`)
    if (/from\s+['"]\.\/thu-chung['"]/.test(s)) ra.push(`${ten}: nhập thu-chung.ts`)
  }
  return ra
}

test('cổng nơi nhận (tĩnh): chỉ goi-ra.ts gắn Authorization và mở kết nối; goiRa không nhận khoa trần; không ghi đè baseUrl; máy dò bắt ca cố ý sai', () => {
  const tep = Object.fromEntries(tepNguon(KEY).map((p) => [path.basename(p), docTep(p)]))
  assert.deepEqual(viPhamNoiNhan(tep), [])
  // Ca cố ý sai (mỗi luật một ca): máy dò phải bắt.
  const c = tep['cong.ts']
  assert.deepEqual(viPhamNoiNhan({ 'cong.ts': c + "\nconst h = { Authorization: 'Bearer x' }\n" }), ['cong.ts: gắn Authorization'])
  assert.deepEqual(viPhamNoiNhan({ 'worker-key.ts': "import * as https from 'node:https'\nhttps.request('https://x')\n" }), ['worker-key.ts: mở kết nối ra ngoài'])
  assert.deepEqual(viPhamNoiNhan({ 'goi-ra.ts': tep['goi-ra.ts'].replace('export type YeuCauRa = {', 'export type YeuCauRa = {\n  khoa?: string') }), ['goi-ra.ts: YeuCauRa nhận khoa trần'])
  assert.deepEqual(viPhamNoiNhan({ 'cong.ts': c + '\nconst b = this.cfg.baseUrl?.[key.nha]\n' }), ['cong.ts: ghi đè baseUrl'])
  assert.deepEqual(viPhamNoiNhan({ 'panel.tsx': "import { keyGia } from './thu-chung'\n" }), ['panel.tsx: nhập thu-chung.ts'])
  // Chữ «Authorization» trong câu giao diện hay chú thích không phải gắn header.
  assert.deepEqual(viPhamNoiNhan({ 'panel.tsx': "const a = 'gửi (header Authorization) tới'\n// Authorization: Bearer\n" }), [])
})

test('key-api/: chỉ goi-ra.ts gọi fetch', () => {
  const sai = tepNguon(KEY).filter((p) => path.basename(p) !== 'goi-ra.ts' && /\bfetch\s*\(/.test(boChuThich(docTep(p))))
  assert.deepEqual(sai.map((p) => path.basename(p)), [])
  assert.match(boChuThich(docTep(path.join(KEY, 'goi-ra.ts'))), /redirect:\s*'manual'/)
})

test('bảng route: mọi route chạy sau kiemCua (Bearer, không ngoại lệ), không còn route xac-thuc', () => {
  const s = boChuThich(docTep(path.join(KEY, 'cong.ts')))
  const xuLy = s.slice(s.indexOf('private async xuLy('))
  const iKiem = xuLy.indexOf('this.kiemCua(req)')
  const iRoute = xuLy.indexOf('ROUTES[')
  assert.ok(iKiem > 0 && iRoute > iKiem, 'kiemCua phải chạy trước khi tra bảng route')
  assert.ok(/if \(tuChoi\)[\s\S]{0,120}return this\.traLoi/.test(xuLy.slice(iKiem, iRoute)), 'yêu cầu bị từ chối phải trả ngay')
  const bang = s.slice(s.indexOf('const ROUTES'))
  const route = [...bang.matchAll(/'(GET|POST|PUT|DELETE|PATCH) ([^']+)'/g)].map((m) => `${m[1]} ${m[2]}`)
  assert.deepEqual(route, ['GET /v1/models', 'POST /v1/chat/completions'])
  for (const p of tepNguon(KEY)) assert.equal(/xac-thuc/.test(boChuThich(docTep(p))), false, path.basename(p))
  assert.equal((s.match(/createServer\(/g) ?? []).length, 1)
  assert.match(s, /listen\(this\.cfg\.cong, '127\.0\.0\.1'/)
})

test('JSON thuần: key-api/ chỉ ghi storage qua json-thuan.ts, bảng chỉ gọi worker qua yeuCau', () => {
  const sai: string[] = []
  for (const p of tepNguon(KEY)) {
    const s = boChuThich(docTep(p))
    const ten = path.basename(p)
    if (ten !== 'json-thuan.ts' && /\b(?:orca\.)?storage\.set\(/.test(s)) sai.push(`${ten}: storage.set`)
    const req = s.match(/plugin\.request\(/g)?.length ?? 0
    if (req > (ten === 'panel.tsx' ? 1 : 0)) sai.push(`${ten}: plugin.request ×${req}`)
  }
  assert.deepEqual(sai, [])
  assert.match(docTep(path.join(KEY, 'panel.tsx')), /const yeuCau[^\n]*plugin\.request\(ten as any, jsonThuan\(input\)/)
})

// ---------- ghi công MIT (NHẸ 11) ----------
const LICENSE_SHA256 = 'd32d45dfea4847f158db264ae8afb67f1a390e4f28cf18bf088a564f44c7f0b9' // LICENSE tại 294c23f
const TEP_CHEP = ['loi.ts', 'che.ts', 'cong.ts', 'nha-cung-cap.ts']

export function kiemGhiCong(notices: string, tep: Record<string, string>): string[] {
  const loi: string[] = []
  const m = /```\n([\s\S]*?)```/.exec(notices.replace(/\r\n/g, '\n'))
  if (!m || createHash('sha256').update(m[1]).digest('hex') !== LICENSE_SHA256) loi.push('LICENSE khác bản 294c23f')
  for (const [ten, s] of Object.entries(tep)) if (!/FreeLLMAPI \(MIT, © 2026 Tashfeen Ahmed\)[^\n]*@294c23f|FreeLLMAPI \(MIT, © 2026 Tashfeen Ahmed\):\n\/\/\s+server\/[^\n]*@294c23f/.test(s)) loi.push(`${ten} thiếu dòng ghi công`)
  return loi
}

test('ghi công: THIRD_PARTY_NOTICES.md có toàn văn LICENSE ở 294c23f; mỗi tệp chép có dòng ghi công', () => {
  const notices = docTep(path.join(GOC, 'THIRD_PARTY_NOTICES.md'))
  const tep = Object.fromEntries(TEP_CHEP.map((t) => [t, docTep(path.join(KEY, t))]))
  assert.deepEqual(kiemGhiCong(notices, tep), [])
  // Ca cố ý sai: xóa một dòng ghi công, hay sửa một chữ của LICENSE → phải bắt được.
  assert.deepEqual(kiemGhiCong(notices, { ...tep, 'che.ts': tep['che.ts'].replace(/FreeLLMAPI \(MIT/, 'X (MIT') }), ['che.ts thiếu dòng ghi công'])
  assert.deepEqual(kiemGhiCong(notices.replace('MIT License', 'MIT Licence'), tep), ['LICENSE khác bản 294c23f'])
})

// Lỗi lặp lại (vòng 1 và vòng sửa Codex, 17/12/2026): sửa tệp bằng Python ở chế độ văn bản trên Windows
// ghi CRLF, làm hỏng phép kiểm ghi công nhiều dòng. Mọi tệp nguồn Key API phải là LF.
export const coCR = (s: string) => s.includes('\r')
test('mọi tệp nguồn key-api/ dùng LF (không có \\r); máy dò bắt được ca cố ý sai', () => {
  const sai = readdirSync(KEY)
    .filter((t) => /\.(ts|tsx)$/.test(t))
    .filter((t) => coCR(docTep(path.join(KEY, t))))
  assert.deepEqual(sai, [])
  assert.equal(coCR('a\r\nb'), true)
})

// Lỗi lặp lại 5 lần (Codex vòng 1 điểm 1 … xác nhận hẹp lần 4, PR #6): mảnh key lọt vào storage. Từ lần 5
// (NGUYEN-NHAN-GOC.md) bất biến giữ bằng CỬA VÀO dưới một khóa ghi, không sửa dữ liệu đã lưu. Máy dò giữ cấu trúc:
// - worker dựng ĐÚNG MỘT `new KhoGhi(orca.storage`, không dùng `orca.storage` ở chỗ nào khác; KhoKey ghi qua kho đó;
// - không tệp nào khác dựng kho ghi (khoJson/KhoGhi) hay chạm `orca.storage`;
// - KhoKey: thêm key và đổi token chạy trong `this.luuTru.doc(`, có bước quét `coManhTrongKho` trước `secrets.set`;
// - KhoGhi: kiểm mảnh lúc ghi, đúng một `kho.set(`; không còn hàm sửa dữ liệu đã lưu nào ngoài `donCu` (gọi từ nap);
// - bảng không ghi `keyApi.km.loc` (atom `locAtom` chỉ đọc); `keyApi.km.*` chỉ ghi trong hàng đợi của KhuyenMai.
export function viPhamGhiSach(tep: Record<string, string>): string[] {
  const sai: string[] = []
  for (const [p, s0] of Object.entries(tep)) {
    const s = boChuThich(s0)
    const ten = path.basename(p)
    const dungKho = (s.match(/\bkhoJson\(|\bnew KhoGhi\(/g) ?? []).length
    if (ten === 'worker-key.ts') {
      if ((s.match(/new KhoGhi\(orca\.storage as any, \(s\) => che\.coManh\(s\), \(\) => napDu\(\)/g) ?? []).length !== 1 || dungKho !== 1) sai.push(`${ten}: kho ghi không duy nhất`)
      if ((s.match(/\borca\.storage\b/g) ?? []).length !== 1) sai.push(`${ten}: dùng orca.storage ngoài KhoGhi`)
      if ((s.match(/new KhoKey\(/g) ?? []).length !== 1 || !s.includes('new KhoKey(orca, luuTru,')) sai.push(`${ten}: KhoKey không ghi qua luuTru`)
      if (!s.includes('const sach = (s: string) => !che.coManh(s)')) sai.push(`${ten}: sach không dùng bộ che`)
      if ((s.match(/panels\.handle\(/g) ?? []).length !== 1) sai.push(`${ten}: hơn một chỗ đăng ký lệnh bảng`)
    } else {
      if (dungKho > 0 && ten !== 'json-thuan.ts') sai.push(`${ten}: dựng kho ghi`)
      if (/\borca\.storage\b|\bstorage\.set\(/.test(s) && ten !== 'json-thuan.ts') sai.push(`${ten}: chạm storage ngoài KhoGhi`)
    }
    if (ten === 'kho-key.ts') {
      const them = s.slice(s.indexOf('private async themThat('), s.indexOf('async xoa('))
      if (!s.includes('return this.luuTru.doc((w) => this.themThat(o, w, urlNha, gocNha))')) sai.push(`${ten}: them không trong khóa ghi`)
      const iQuet = them.indexOf('w.coManhTrongKho(')
      const iSet = them.indexOf('this.secrets.set(')
      if (iQuet < 0 || iSet < 0 || iQuet > iSet) sai.push(`${ten}: them không quét trước khi nhận key`)
      const doi = s.slice(s.indexOf('doiToken():'), s.indexOf('thuHoi():'))
      if (!doi.includes('this.luuTru.doc(') || !doi.includes('w.coManhTrongKho(')) sai.push(`${ten}: doiToken không quét trong khóa ghi`)
      if (/\bthis\.luuTru\.(?:set|doc)\(/.test(s.slice(s.indexOf('private async napTrong('), s.indexOf('private async luuTrong(')))) sai.push(`${ten}: gọi lại khóa ghi bên trong khóa`)
    }
    if (ten === 'json-thuan.ts') {
      const ghi = s.slice(s.indexOf('private async ghi('))
      if (!/if \(chu\.some\(this\.coManh\)\) throw new LoiGhi\('giong_key'\)/.test(ghi)) sai.push(`${ten}: KhoGhi không kiểm mảnh lúc ghi`)
      if ((s.match(/this\.kho\.set\(/g) ?? []).length !== 1) sai.push(`${ten}: KhoGhi có hơn một đường ghi`)
      if (/export function (?:locRa|khoSach)\b/.test(s)) sai.push(`${ten}: còn hàm lọc sửa dữ liệu (locRa/khoSach)`)
    }
    if (/\b(?:locRa|quetLai|locBiMat|locMeta)\(/.test(s)) sai.push(`${ten}: còn đường lọc sửa dữ liệu đã lưu`)
    if (ten === 'panel.tsx' && /\bset\(locAtom\b/.test(s)) sai.push(`${ten}: bảng ghi keyApi.km.loc`)
    if (ten === 'khuyen-mai.ts') {
      const n = (s.match(/\.set\(KHOA_LOC\b/g) ?? []).length
      const trong = /private capNhatLoc\([\s\S]*?this\.kho\.set\(KHOA_LOC, moi\)/.test(s)
      if (n !== 1 || !trong) sai.push(`${ten}: ghi KHOA_LOC ngoài capNhatLoc`)
      for (const [khoa, ham] of [['KHOA_TIN', 'capNhatTin'], ['KHOA_CHUP', 'capNhatChup']]) {
        const so = (s.match(new RegExp(`\\.set\\(${khoa}\\b`, 'g')) ?? []).length
        const trongHam = new RegExp(`private ${ham}\\([\\s\\S]*?this\\.xepHang\\([\\s\\S]*?this\\.kho\\.set\\(${khoa}\\b`).test(s)
        if (so !== 1 || !trongHam) sai.push(`${ten}: ghi ${khoa} ngoài ${ham}`)
      }
    }
    if (/\bpanels\.(?:handle|post)\(/.test(s) && ten !== 'worker-key.ts') sai.push(`${ten}: trả bảng ngoài worker-key`)
  }
  return sai
}

test('mọi đường ghi storage của worker Key API qua MỘT KhoGhi; nhận key/token quét trong khóa; không còn đường lọc sửa dữ liệu; máy dò bắt ca cố ý sai', () => {
  const tep: Record<string, string> = {}
  for (const p of tepNguon(KEY)) tep[p] = docTep(p)
  assert.deepEqual(viPhamGhiSach(tep), [])
  const w = path.join(KEY, 'worker-key.ts')
  const km = path.join(KEY, 'khuyen-mai.ts')
  const kk = path.join(KEY, 'kho-key.ts')
  const jt = path.join(KEY, 'json-thuan.ts')
  const doi = (p: string, a: string, b: string) => {
    assert.ok(tep[p].includes(a), `ca cố ý sai không khớp: ${a}`)
    return viPhamGhiSach({ [p]: tep[p].replace(a, b) })
  }
  assert.deepEqual(doi(w, 'new KhoGhi(orca.storage as any', 'new KhoGhi({ get: async () => null, set: async () => {}, keys: async () => [] } as any'), ['worker-key.ts: kho ghi không duy nhất', 'worker-key.ts: dùng orca.storage ngoài KhoGhi'])
  assert.deepEqual(viPhamGhiSach({ [w]: tep[w] + '\nvoid orca.storage.set("keyApi.x", 1)\n' }), ['worker-key.ts: dùng orca.storage ngoài KhoGhi'])
  assert.deepEqual(doi(w, 'new KhoKey(orca, luuTru,', 'new KhoKey(orca, khac as any,'), ['worker-key.ts: KhoKey không ghi qua luuTru'])
  assert.deepEqual(viPhamGhiSach({ [w]: tep[w] + "\norca.panels.handle('x', async () => 1)\n" }), ['worker-key.ts: hơn một chỗ đăng ký lệnh bảng'])
  assert.deepEqual(viPhamGhiSach({ [w]: tep[w] + '\nconst f = (x: unknown) => locRa(x)\n' }), ['worker-key.ts: còn đường lọc sửa dữ liệu đã lưu'])
  assert.deepEqual(doi(kk, 'return this.luuTru.doc((w) => this.themThat(o, w, urlNha, gocNha))', 'return this.themThat(o, null as any, urlNha, gocNha)'), ['kho-key.ts: them không trong khóa ghi'])
  assert.deepEqual(doi(kk, 'if (await w.coManhTrongKho((s) => coManhTrong(s, manh))) return', 'if (manh.size < 0) return'), ['kho-key.ts: them không quét trước khi nhận key'])
  assert.deepEqual(doi(kk, 'if (!(await w.coManhTrongKho((s) => coManhTrong(s, manh)))) t = thu', 't = thu'), ['kho-key.ts: doiToken không quét trong khóa ghi'])
  assert.deepEqual(doi(kk, 'if (daXoa.size) await this.luuTrong(w,', 'if (daXoa.size) await this.luuTru.doc((w) => this.luuTrong(w,'), ['kho-key.ts: gọi lại khóa ghi bên trong khóa'])
  assert.deepEqual(doi(jt, "if (chu.some(this.coManh)) throw new LoiGhi('giong_key')", ''), ['json-thuan.ts: KhoGhi không kiểm mảnh lúc ghi'])
  assert.deepEqual(viPhamGhiSach({ [path.join(KEY, 'cong.ts')]: 'const k = new KhoGhi(x as any, () => false, () => true)' }), ['cong.ts: dựng kho ghi'])
  assert.deepEqual(viPhamGhiSach({ [path.join(KEY, 'cong.ts')]: 'void orca.storage.get("x")' }), ['cong.ts: chạm storage ngoài KhoGhi'])
  assert.deepEqual(viPhamGhiSach({ [path.join(KEY, 'panel.tsx')]: tep[path.join(KEY, 'panel.tsx')] + '\nset(locAtom, null)\n' }), ['panel.tsx: bảng ghi keyApi.km.loc'])
  assert.deepEqual(doi(km, '  async goChan(d: string): Promise<void> {', '  async goChan(d: string): Promise<void> {\n    await this.kho.set(KHOA_LOC, await this.loc())'), ['khuyen-mai.ts: ghi KHOA_LOC ngoài capNhatLoc'])
  assert.deepEqual(doi(km, '    await this.capNhatChup(chupMoi)', '    await this.kho.set(KHOA_CHUP, chupMoi)'), ['khuyen-mai.ts: ghi KHOA_CHUP ngoài capNhatChup'])
  assert.deepEqual(viPhamGhiSach({ [path.join(KEY, 'cong.ts')]: "orca.panels.post('x', 1)" }), ['cong.ts: trả bảng ngoài worker-key'])
})

// ---------- Duet nợ 1 (18/12/2026): mọi mã worker trả bảng có câu giải thích tiếng Việt ----------

/** Mã lỗi/lý do trong mã nguồn worker mà bảng có thể hiện: `ma: '…'`, `LoiGhi('…')`, `LoiLuot('…'`, `lyDo: '…'`,
 *  mã nghe cổng, và các mã của bảng MA_HTTP. */
export function maTrongNguon(tep: Record<string, string>): Set<string> {
  const ra = new Set<string>()
  for (const s0 of Object.values(tep)) {
    const s = boChuThich(s0)
    for (const m of s.matchAll(/\b(?:ma|lyDo): '([a-z0-9_]+)'|\b(?:LoiGhi|LoiLuot)\('([a-z0-9_]+)'|loiNghe = [^\n]*/g)) {
      if (m[1] ?? m[2]) ra.add((m[1] ?? m[2])!)
      else for (const x of m[0].matchAll(/'([a-z_]+)'/g)) if (x[1] !== 'EADDRINUSE') ra.add(x[1])
    }
    for (const m of s.matchAll(/lyDo: [^,\n]*\? '([a-z_]+)' : '([a-z_]+)'/g)) ra.add(m[1]).add(m[2])
    const http = /const MA_HTTP[^{]*\{([\s\S]*?)\n\}/.exec(s)
    if (http) for (const m of http[1].matchAll(/^\s*([a-z_0-9]+):/gm)) ra.add(m[1])
  }
  ra.delete('ok')
  return ra
}
export function maThieuCau(tep: Record<string, string>, maChu: Record<string, string>): string[] {
  return [...maTrongNguon(tep)].filter((m) => !Object.prototype.hasOwnProperty.call(maChu, m)).sort()
}

test('mọi mã worker trả bảng có câu giải thích (MA_CHU); máy dò bắt ca cố ý sai', async () => {
  const { MA_CHU } = await import('./panel')
  const tep: Record<string, string> = {}
  for (const p of tepNguon(KEY)) if (!p.endsWith('.tsx') && !p.endsWith('khuyen-mai-du-lieu.ts')) tep[p] = docTep(p)
  assert.ok(maTrongNguon(tep).size > 60, 'máy dò không thấy mã nào: mẫu dò hỏng')
  assert.deepEqual(maThieuCau(tep, MA_CHU), [])
  // Ca cố ý sai: mã mới trong worker mà quên câu; bỏ câu của xoa_loi (đúng lỗi Duet nêu).
  assert.deepEqual(maThieuCau({ ...tep, x: "return { ok: false, ma: 'ma_moi_quen_cau' }" }, MA_CHU), ['ma_moi_quen_cau'])
  const { xoa_loi: _, ...thieu } = MA_CHU
  assert.deepEqual(maThieuCau(tep, thieu), ['xoa_loi'])
})

// ---------- 5b: key chỉ đi tới nhà được phép ----------
// Phép kiểm TĨNH này chỉ dò hai dạng đọc trực tiếp (`NHA.x.baseUrl`, `nhaCua(..).baseUrl`) và việc dùng `baseCua` ở hai
// tệp gửi key; đọc qua biến trung gian thì không thấy (kiểm mù PR #8, NHẸ). Hành vi thật ở nơi gửi được kiểm bằng đích
// giả và cấu hình nạp lại: vong2.test.ts, các phép thử «NẶNG PR #8».

test('tĩnh (chỉ dò dạng trực tiếp): không đọc NHA.x.baseUrl / nhaCua(..).baseUrl ngoài nha-cung-cap.ts; cong.ts và worker-key.ts không gọi baseCua (gửi key chỉ qua gocGuiKey); máy dò bắt ca cố ý sai', () => {
  const tep: Record<string, string> = {}
  for (const p of tepNguon(KEY)) tep[p] = docTep(p)
  const vp = (t: Record<string, string>) =>
    Object.entries(t)
      .filter(([p, s]) => {
        const s2 = boChuThich(s)
        if (p.endsWith('nha-cung-cap.ts')) return false
        if (/\bNHA(?:\.\w+|\[[^\]]+\])\.baseUrl|\bnhaCua\([^)]*\)!?\??\.baseUrl/.test(s2)) return true
        return /(?:^|[\\/])(cong|worker-key)\.ts$/.test(p) && /\bbaseCua\(/.test(s2)
      })
      .map(([p]) => path.basename(p))
  assert.deepEqual(vp(tep), [])
  const w = path.join(KEY, 'worker-key.ts')
  assert.deepEqual(vp({ [w]: tep[w] + '\nconst x = NHA.groq.baseUrl\n' }), ['worker-key.ts'])
  const c = path.join(KEY, 'cong.ts')
  assert.deepEqual(vp({ [c]: tep[c].replace('const xg = xetGui(key)', 'const xg = baseCua(key.nha, key.taiKhoan)') }), ['cong.ts'])
  assert.ok(tep[c].includes('const xg = xetGui(key)'), 'mốc ca cố ý sai không còn trong cong.ts')
})

test('xác nhận hẹp PR #8 (phản biện): worker áp xác nhận vào danh sách nhà ở ĐÚNG MỘT chỗ (apXacNhan, có đặt cờ đọc lại)', async () => {
  const { readFileSync } = await import('node:fs')
  const { fileURLToPath } = await import('node:url')
  const w = readFileSync(fileURLToPath(new URL('./worker-key.ts', import.meta.url)), 'utf8')
  assert.equal((w.match(/\bdatNhaKhac\(/g) ?? []).length, 1)
  const ham = /const apXacNhan = async[\s\S]*?\n  \}\n/.exec(w)?.[0] ?? ''
  assert.ok(ham.includes('nhaKhacLoi = loi') && ham.includes('datNhaKhac('), 'apXacNhan phải đặt nhaKhacLoi và là nơi gọi datNhaKhac')
})

/** Mọi lời gọi kho bí mật của kho key (`this.secrets.get/set/delete`) có hạn giờ `hanGio` (Antigravity, PR #17 lần 7: `doiToken`
 *  từng gọi `secrets.set` không hạn giờ trong khóa ghi — kho treo là khóa cả worker; lần hai cùng loại sau PR #9). */
export function goiBiMatKhongHan(nguon: string): string[] {
  const s = boChuThich(nguon)
  return [...s.matchAll(/this\.secrets\.(?:get|set|delete)\(/g)].filter((m) => !s.slice(Math.max(0, m.index! - 7), m.index).endsWith('hanGio(')).map((m) => s.slice(m.index!, m.index! + 40))
}
test('kho bí mật: mọi this.secrets.get/set/delete trong kho-key.ts bọc hanGio (ca cố ý sai: bản thiếu hạn giờ bị bắt)', () => {
  assert.deepEqual(goiBiMatKhongHan(docTep(path.join(KEY, 'kho-key.ts'))), [])
  assert.equal(goiBiMatKhongHan('await this.secrets.set(BM_TOKEN, t)').length, 1, 'phép kiểm không bắt được lời gọi thiếu hạn giờ')
  assert.equal(goiBiMatKhongHan('await hanGio(this.secrets.set(BM_TOKEN, t))').length, 0)
})

/** Lệnh đổi dữ liệu của key đã có (`kho.xoa`, `kho.bat`, `kho.gioiHan`, `kho.xacNhanNoiNhan`) chỉ gọi bên trong
 *  `doiTrangThai(...)` của worker (PR #17 lần 7: đổi giới hạn / ghim từng không tăng thế hệ). */
export function doiKhoNgoaiHang(nguon: string): string[] {
  const s = boChuThich(nguon)
  return [...s.matchAll(/\bkho\.(xoa|bat|gioiHan|xacNhanNoiNhan)\(/g)]
    .filter((m) => {
      const truoc = s.slice(0, m.index)
      const i = truoc.lastIndexOf('doiTrangThai(')
      // Trong cùng lời gọi: từ `doiTrangThai(` tới chỗ gọi kho, ngoặc tròn chưa đóng hết.
      if (i < 0) return true
      // Ngoặc của CHÍNH lời gọi `doiTrangThai(` đã đóng trước chỗ gọi kho → ở ngoài (không cộng dồn ngoặc mở của lời gọi bao
      // ngoài như `xu(`: ca nn-98 từng HỞ vì vậy).
      let sau = 0
      for (const c of truoc.slice(i + 'doiTrangThai'.length)) {
        sau += c === '(' ? 1 : c === ')' ? -1 : 0
        if (sau === 0) return true
      }
      return false
    })
    .map((m) => m[0])
}
test('worker: kho.xoa/bat/gioiHan/xacNhanNoiNhan chỉ gọi trong doiTrangThai (ca cố ý sai: gọi thẳng bị bắt)', () => {
  assert.deepEqual(doiKhoNgoaiHang(docTep(path.join(KEY, 'worker-key.ts'))), [])
  assert.deepEqual(doiKhoNgoaiHang('const kq = await kho.gioiHan(id, n)'), ['kho.gioiHan('])
  assert.deepEqual(doiKhoNgoaiHang('await doiTrangThai(id, () => kho.bat(id, b))\nawait kho.xoa(id)'), ['kho.xoa('])
  assert.deepEqual(doiKhoNgoaiHang('await doiTrangThai(id, async () => {\n const r = await kho.xoa(id)\n})'), [])
  // Lời gọi doiTrangThai khác đã đóng, chỗ gọi kho nằm trong một lời gọi bao ngoài còn mở (dạng ca nn-98): phải bị bắt.
  assert.deepEqual(doiKhoNgoaiHang("xu('a', async () => { await doiTrangThai(id, () => kho.bat(id, b)) })\nxu('b', async () => { await f(ids, () => kho.xacNhanNoiNhan(i)) })"), ['kho.xacNhanNoiNhan('])
})

/** Lệnh của bảng (`xu('ten', ...)`) có gọi `doiTrangThai` (đổi trạng thái key) mà không khai báo hình dạng (đối số thứ ba của
 *  `xu`): phản biện PR #17 lần 7 — «một hình dạng lệnh» phải phủ MỌI lệnh đổi trạng thái key. */
export function lenhDoiKhongHinh(nguon: string): string[] {
  const s = boChuThich(nguon)
  const ra: string[] = []
  for (const m of s.matchAll(/\bxu\(\s*'([^']+)'/g)) {
    // Tìm ngoặc đóng của lời gọi xu(...), đếm đối số cấp một.
    let sau = 0
    let doiSo = 1
    let j = m.index! + m[0].indexOf('(')
    for (; j < s.length; j++) {
      const c = s[j]
      if (c === '(' || c === '{' || c === '[') sau++
      else if (c === ')' || c === '}' || c === ']') {
        sau--
        if (sau === 0) break
      } else if (c === ',' && sau === 1) doiSo++
    }
    const than = s.slice(m.index!, j)
    if (/\bdoiTrangThai\(/.test(than) && doiSo < 3) ra.push(m[1])
  }
  return ra
}
test('worker: mọi lệnh xu có doiTrangThai đều khai báo hình dạng (ca cố ý sai: thiếu hình dạng bị bắt)', () => {
  assert.deepEqual(lenhDoiKhongHinh(docTep(path.join(KEY, 'worker-key.ts'))), [])
  assert.deepEqual(lenhDoiKhongHinh("xu('key.a', async (i) => { await doiTrangThai(i.id, () => f(i, { x: 1 })) })"), ['key.a'])
  assert.deepEqual(lenhDoiKhongHinh("xu('key.a', async (i) => { await doiTrangThai(i.id, () => f(i)) }, { id: laId })"), [])
  assert.deepEqual(lenhDoiKhongHinh("xu('key.b', async () => ({ ok: true }))"), [])
})

test('key giả của phép thử (keyGia) luôn bắt đầu bằng «q» và không mang tiền tố nhà nào (ca cố ý sai: bỏ «q» đầu bị bắt)', async () => {
  const { keyGia } = await import('./thu-chung')
  const { nhaCuaTienTo, TIEN_TO_NHA } = await import('./tien-to-key')
  assert.ok(Object.values(TIEN_TO_NHA).flat().every((t) => !t.startsWith('q')), 'có nhà dùng tiền tố bắt đầu bằng «q»: đổi ký tự đầu của keyGia')
  for (let i = 0; i < 200; i++) {
    const k = keyGia()
    assert.ok(k.length === 40 && k.startsWith('q') && nhaCuaTienTo(k) === null, `key giả có thể mang tiền tố nhà khác: ${k.slice(0, 6)}…`)
  }
})
