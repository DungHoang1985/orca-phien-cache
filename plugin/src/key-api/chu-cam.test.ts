// Chữ cấm trên mọi nguồn chữ người dùng đọc (lỗi lặp lại 3 lần: DE-XUAT bản đầu, bảng, rồi MA_CHU.xoa_loi và
// CACH-DUNG.md vẫn sót sau khi đã có phép thử chỉ nhìn một chiều câu và một nguồn).
// Key nằm trong kho `secrets` của Orca (được kho khóa của hệ điều hành bảo vệ); CHỈ token nội bộ của cổng nằm trong
// Windows Credential Manager. Gọi «kho mật khẩu (Windows)» là sai: cấm hẳn cụm này, ở mọi trật tự câu, trên:
//   1. mọi tệp không phải phép thử trong plugin/ (mã bảng, worker, dữ liệu, manifest, .md),
//   2. mọi tệp trong cong-cu/key-api (script in chữ cho người dùng) và cong-cu/cap_nhat_khuyen_mai.py (script Key API
//      nằm ngoài thư mục đó),
//   3. mọi tệp chữ (.md, .txt, .json, …) trong docs/ của repo, trừ bản ghi lịch sử ghi trong DOCS_LICH_SU,
//   4. mọi tệp chữ trong thiet-ke/ (nơi DE-XUAT.md, nguồn của lần sót đầu tiên),
//   5. MA_CHU (câu của mọi mã lỗi; đã nằm trong (1) nhưng kiểm riêng cho rõ nguồn).
// Chữ bảng VẼ ra (mọi thẻ) được quét thêm ở panel.test.tsx.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import { assert, test } from 'orca/testing'
import { coChuCam } from './chu-cam'
import { MA_CHU } from './panel'

const KEY = path.dirname(fileURLToPath(import.meta.url))
const PLUGIN = path.dirname(path.dirname(KEY))
const REPO = path.dirname(PLUGIN)


const BO_THU_MUC = new Set(['node_modules', '.orca', 'shots', '__pycache__', '.git'])
const DUOI_CHU = /\.(?:ts|tsx|js|mjs|json|md|py|txt|html)$/i

function cacTep(goc: string, chiDuoi?: RegExp): string[] {
  const ra: string[] = []
  for (const ten of readdirSync(goc)) {
    if (BO_THU_MUC.has(ten)) continue
    const p = path.join(goc, ten)
    if (statSync(p).isDirectory()) ra.push(...cacTep(p, chiDuoi))
    else if ((chiDuoi ?? DUOI_CHU).test(ten) && !/\.test\.|^test_/.test(ten)) ra.push(p)
  }
  return ra
}

function tepCoChuCam(ds: string[]): string[] {
  return ds.filter((p) => coChuCam(readFileSync(p, 'utf8'))).map((p) => path.relative(REPO, p))
}

test('chữ cấm: bộ dò bắt cả hai trật tự câu và không bắt tên đúng «Credential Manager» (ca cố ý sai của chính bộ dò)', () => {
  for (const sai of [
    'Kho mật khẩu Windows chưa xóa được key',
    'Key nằm trong kho mật khẩu của Windows',
    'kho mật khẩu chưa sẵn sàng',
    'lưu trong MẬT KHẨU WINDOWS',
    'Kho mật khẩu'.normalize('NFD'),
    'Key nằm trong Windows Credential Manager.',
    'Mỗi key được cất ở Credential Manager',
    'Windows Credential Manager chưa xóa được key',
    'Credential Manager lưu key'
  ])
    assert.equal(coChuCam(sai), true, `bộ dò bỏ sót: ${sai}`)
  for (const dung of [
    'Token nội bộ nằm trong Windows Credential Manager.',
    'Key nằm trong kho bí mật của Orca; token nội bộ của cổng nằm trong Windows Credential Manager.',
    'Key đã lưu.\nToken ở Credential Manager',
    'Token ở Credential Manager; key ở kho bí mật của Orca.',
    'Credential Manager chỉ giữ token nội bộ, không giữ key.',
    'kho bí mật của Orca',
    'mật khẩu ứng dụng'
  ])
    assert.equal(coChuCam(dung), false, `bộ dò bắt nhầm: ${dung}`)
})

test('chữ cấm: không tệp nào (không phải phép thử) trong plugin/ nói «kho mật khẩu»', () => {
  const ds = cacTep(PLUGIN)
  assert.ok(ds.some((p) => p.endsWith(path.join('key-api', 'panel.tsx'))), 'không quét tới panel.tsx')
  assert.ok(ds.some((p) => p.endsWith('orca-plugin.json')), 'không quét tới manifest')
  assert.deepEqual(tepCoChuCam(ds), [])
})

test('chữ cấm: không script nào trong cong-cu/key-api nói «kho mật khẩu»', () => {
  const thu = path.join(REPO, 'cong-cu', 'key-api')
  assert.ok(existsSync(thu), `thiếu ${thu}: phép thử phải chạy trong repo (hay bản sao có cong-cu/key-api)`)
  assert.deepEqual(tepCoChuCam(cacTep(thu)), [])
})

test('chữ cấm: script Key API ngoài cong-cu/key-api (cap_nhat_khuyen_mai.py) không nói «kho mật khẩu»', () => {
  const p = path.join(REPO, 'cong-cu', 'cap_nhat_khuyen_mai.py')
  assert.ok(existsSync(p), `thiếu ${p}`)
  assert.deepEqual(tepCoChuCam([p]), [])
})

test('chữ cấm: không tệp chữ nào trong thiet-ke/ nói «kho mật khẩu»', () => {
  const tk = path.join(REPO, 'thiet-ke')
  // Thiếu thì TRƯỢT (bản sao của bộ ca cố ý sai phải chép cả thiet-ke/).
  assert.ok(existsSync(tk), `thiếu ${tk}`)
  const ds = cacTep(tk)
  assert.ok(ds.length > 0, 'không quét được tệp chữ nào trong thiet-ke/')
  assert.deepEqual(tepCoChuCam(ds), [])
})

/** Bản ghi lịch sử, giữ nguyên lời cũ có chủ ý (đầu tệp ghi rõ). Chỉ được miễn tệp ghi ở đây, kèm dòng đầu đó. */
const DOCS_LICH_SU = [path.join('key-api', 'MO-TA-MAN-HINH-PR7.txt')]

test('chữ cấm: không tài liệu nào trong docs/ nói «kho mật khẩu»', () => {
  const docs = path.join(REPO, 'docs')
  // Thiếu docs thì TRƯỢT, không lặng lẽ bỏ qua (bản sao của bộ ca cố ý sai phải chép cả docs/).
  assert.ok(existsSync(docs), `thiếu ${docs}`)
  const tatCa = cacTep(docs)
  assert.ok(tatCa.some((p) => p.endsWith('CACH-DUNG.md')), 'không quét tới CACH-DUNG.md')
  assert.ok(tatCa.some((p) => p.endsWith('.json')), 'không quét tới tệp .json trong docs/')
  for (const ls of DOCS_LICH_SU) {
    const p = path.join(docs, ls)
    assert.ok(existsSync(p), `tệp miễn không còn, bỏ khỏi DOCS_LICH_SU: ${ls}`)
    assert.ok(readFileSync(p, 'utf8').startsWith('BẢN GHI LỊCH SỬ'), `tệp miễn thiếu dòng đầu «BẢN GHI LỊCH SỬ…»: ${ls}`)
  }
  // So đúng đường dẫn tương đối, không so đuôi (tệp trùng tên ở thư mục khác không được miễn theo).
  const ds = tatCa.filter((p) => !DOCS_LICH_SU.includes(path.relative(docs, p)))
  assert.deepEqual(tepCoChuCam(ds), [])
})

test('chữ cấm: không câu mã lỗi nào (MA_CHU) nói «kho mật khẩu»', () => {
  const sai = Object.entries(MA_CHU).filter(([, v]) => coChuCam(v)).map(([k]) => k)
  assert.deepEqual(sai, [])
})
