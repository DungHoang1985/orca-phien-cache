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

// Lỗi lặp lại (Codex vòng 1 điểm 1, xác nhận hẹp lần 1 và lần 2 NẶNG 1, PR #6): mảnh key lọt vào storage
// qua một đường ghi trạng thái mới hay một bản đọc cũ. Chặn tổng quát: worker chỉ có MỘT kho ghi, dựng bằng
// khoSach (lọc bí mật lúc ghi); không tệp nào khác ngoài kho-key.ts dựng kho storage; `keyApi.km.loc` chỉ
// ghi trong hàng đợi capNhatLoc.
export function viPhamGhiSach(tep: Record<string, string>): string[] {
  const sai: string[] = []
  for (const [p, s0] of Object.entries(tep)) {
    const s = boChuThich(s0)
    const ten = path.basename(p)
    const dung = (s.match(/\bkhoJson\(/g) ?? []).length
    if (ten === 'worker-key.ts') {
      // Điểm ra 1 — storage: một kho duy nhất, lọc lúc ghi, quét lại khi danh sách bí mật đổi; kho-key dùng chung kho này.
      if (!s.includes('const luuTru = khoSach(orca.storage as any, sach, () => che.phienBan)')) sai.push(`${ten}: luuTru không qua khoSach`)
      if (dung !== 0) sai.push(`${ten}: khoJson ×${dung}`)
      if (/\borca\.storage\b(?!\.get\()(?! as any, sach, \(\) => che\.phienBan\))/.test(s)) sai.push(`${ten}: dùng orca.storage ngoài get/khoSach`)
      if ((s.match(/new KhoKey\(/g) ?? []).length !== 1 || !s.includes("new KhoKey(new Proxy({} as any, { get: (_o, k) => (k === 'storage' ? luuTru : (orca as any)[k]) })")) sai.push(`${ten}: KhoKey không ghi qua luuTru`)
      if (!s.includes('const sach = (s: string) => !che.coManh(s) && !che.coManhThuong(s)')) sai.push(`${ten}: sach không so hoa thường`)
      // Điểm ra 2 — bảng: một chỗ đăng ký lệnh, mọi phản hồi và mọi bài đăng qua locRa.
      if ((s.match(/panels\.handle\(/g) ?? []).length !== 1 || !s.includes('return locRa(jsonThuan(ra), sach) as O')) sai.push(`${ten}: trả bảng không qua locRa`)
      const post = (s.match(/panels\.post\(/g) ?? []).length
      if (post !== (s.match(/panels\.post\('[^']+', locRa\(/g) ?? []).length) sai.push(`${ten}: panels.post không qua locRa`)
    } else if (!['json-thuan.ts', 'kho-key.ts'].includes(ten) && dung > 0) sai.push(`${ten}: khoJson`)
    if (ten === 'khuyen-mai.ts') {
      const n = (s.match(/\.set\(KHOA_LOC\b/g) ?? []).length
      const trong = /private capNhatLoc\([\s\S]*?this\.kho\.set\(KHOA_LOC, ghi\)/.test(s)
      if (n !== 1 || !trong) sai.push(`${ten}: ghi KHOA_LOC ngoài capNhatLoc`)
      for (const [khoa, ham] of [['KHOA_TIN', 'capNhatTin'], ['KHOA_CHUP', 'capNhatChup']]) {
        const so = (s.match(new RegExp(`\\.set\\(${khoa}\\b`, 'g')) ?? []).length
        const trongHam = new RegExp(`private ${ham}\\([\\s\\S]*?this\\.xepHang\\([\\s\\S]*?this\\.kho\\.set\\(${khoa}\\b`).test(s)
        if (so !== 1 || !trongHam) sai.push(`${ten}: ghi ${khoa} ngoài ${ham}`)
      }
    }
    if (ten === 'json-thuan.ts' && (!s.includes('await kho.set(k, locRa(v, sach))') || (s.slice(s.indexOf('export function khoSach(')).match(/kho\.set\(/g) ?? []).length !== 1)) sai.push(`${ten}: khoSach không lọc lúc ghi`)
    if (/\bpanels\.(?:handle|post)\(/.test(s) && ten !== 'worker-key.ts') sai.push(`${ten}: trả bảng ngoài worker-key`)
    if (ten === 'kho-key.ts' && (!s.includes('const viec = this.hangThem.then(() => this.themThat(o))') || /async them\(/.test(s))) sai.push(`${ten}: them không qua hàng đợi`)
  }
  return sai
}

test('mọi đường ghi trạng thái của worker Key API qua khoSach; keyApi.km.loc chỉ ghi qua capNhatLoc; máy dò bắt ca cố ý sai', () => {
  const tep: Record<string, string> = {}
  for (const p of tepNguon(KEY)) tep[p] = docTep(p)
  assert.deepEqual(viPhamGhiSach(tep), [])
  const w = path.join(KEY, 'worker-key.ts')
  const km = path.join(KEY, 'khuyen-mai.ts')
  // Ca cố ý sai: bỏ bọc khoSach; dựng kho thứ hai; ghi KHOA_LOC thẳng ngoài hàng đợi.
  assert.deepEqual(viPhamGhiSach({ [w]: tep[w].replace('khoSach(orca.storage as any, sach, () => che.phienBan)', 'khoJson(orca.storage as any)') }), ['worker-key.ts: luuTru không qua khoSach', 'worker-key.ts: khoJson ×1', 'worker-key.ts: dùng orca.storage ngoài get/khoSach'])
  assert.deepEqual(viPhamGhiSach({ [w]: tep[w].replace("new Proxy({} as any, { get: (_o, k) => (k === 'storage' ? luuTru : (orca as any)[k]) })", 'orca as any') }), ['worker-key.ts: KhoKey không ghi qua luuTru'])
  assert.deepEqual(viPhamGhiSach({ [w]: tep[w].replace('!che.coManh(s) && !che.coManhThuong(s)', '!che.coManh(s)') }), ['worker-key.ts: sach không so hoa thường'])
  assert.deepEqual(viPhamGhiSach({ [w]: tep[w].replace('return locRa(jsonThuan(ra), sach) as O', 'return ra') }), ['worker-key.ts: trả bảng không qua locRa'])
  assert.deepEqual(viPhamGhiSach({ [w]: tep[w] + "\norca.panels.post('x', { a: 1 })\n" }), ['worker-key.ts: panels.post không qua locRa'])
  assert.deepEqual(viPhamGhiSach({ [w]: tep[w] + "\norca.panels.handle('x', async () => 1)\n" }), ['worker-key.ts: trả bảng không qua locRa'])
  const jt = path.join(KEY, 'json-thuan.ts')
  assert.deepEqual(viPhamGhiSach({ [jt]: tep[jt].replace('await kho.set(k, locRa(v, sach))', 'await kho.set(k, v)') }), ['json-thuan.ts: khoSach không lọc lúc ghi'])
  assert.deepEqual(viPhamGhiSach({ [path.join(KEY, 'cong.ts')]: "orca.panels.post('x', 1)" }), ['cong.ts: trả bảng ngoài worker-key'])
  assert.deepEqual(viPhamGhiSach({ [w]: tep[w] + '\nconst k2 = khoJson(orca.storage as any)\n' }), ['worker-key.ts: khoJson ×1', 'worker-key.ts: dùng orca.storage ngoài get/khoSach'])
  assert.deepEqual(viPhamGhiSach({ [w]: tep[w] + '\nvoid orca.storage.set("x", 1)\n' }), ['worker-key.ts: dùng orca.storage ngoài get/khoSach'])
  assert.deepEqual(viPhamGhiSach({ [km]: tep[km].replace('  async goChan(d: string): Promise<void> {', '  async goChan(d: string): Promise<void> {\n    await this.kho.set(KHOA_LOC, await this.loc())') }), ['khuyen-mai.ts: ghi KHOA_LOC ngoài capNhatLoc'])
  assert.deepEqual(viPhamGhiSach({ [path.join(KEY, 'cong.ts')]: 'const k = khoJson(x)' }), ['cong.ts: khoJson'])
  assert.deepEqual(viPhamGhiSach({ [km]: tep[km].replace('  async daXem(id: string): Promise<void> {', '  async daXem(id: string): Promise<void> {\n    await this.kho.set(KHOA_TIN, await this.tin())') }), ['khuyen-mai.ts: ghi KHOA_TIN ngoài capNhatTin'])
  assert.deepEqual(viPhamGhiSach({ [km]: tep[km].replace('    await this.capNhatChup(chupMoi)', '    await this.kho.set(KHOA_CHUP, chupMoi)') }), ['khuyen-mai.ts: ghi KHOA_CHUP ngoài capNhatChup'])
  const kk = path.join(KEY, 'kho-key.ts')
  assert.deepEqual(viPhamGhiSach({ [kk]: tep[kk].replace('this.hangThem.then(() => this.themThat(o))', 'this.themThat(o)') }), ['kho-key.ts: them không qua hàng đợi'])
})
