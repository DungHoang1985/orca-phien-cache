// Phép kiểm việc hoàn thiện ngày 16/12/2026:
//  1. bảng không nhập (trực tiếp hay gián tiếp) mô-đun `node:`: khung bảng chạy trong hộp cát, chặn
//     `node:`, bảng không nạp được (lỗi thật 16/12 08:17: "Failed to fetch dynamically imported
//     module: src/panel.tsx"). `orca plugin test`/`check` không bắt được vì chạy ngoài hộp cát;
//  2. mã plugin không tự gửi tin vào agent.
// Dữ liệu tự dựng, không lấy từ nhật ký thật.
import { readFileSync, readdirSync } from 'node:fs'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import { assert, test } from 'orca/testing'

const SRC = path.dirname(fileURLToPath(import.meta.url))
const NODE_GOC = /^(?:node:|fs$|path$|os$|child_process$|url$|crypto$|util$|stream$|events$)/

/** Mọi mô-đun mà một tệp kéo theo lúc chạy (bỏ `import type`, chỉ theo đường tương đối). */
function keoTheo(tep: string, da = new Map<string, string[]>()): Map<string, string[]> {
  if (da.has(tep)) return da
  const s = readFileSync(tep, 'utf8')
  const ngoai: string[] = []
  da.set(tep, ngoai)
  const re = /^\s*(?:import|export)\s+(type\s+)?(?:[^'"]*?\sfrom\s+)?['"]([^'"]+)['"]|\b(?:require|import)\(\s*['"]([^'"]+)['"]\s*\)/gm
  for (const m of s.matchAll(re)) {
    if (m[1]) continue // import type: bị xóa khi dựng
    const ten = m[2] ?? m[3]
    if (ten.startsWith('.')) {
      const goc = path.resolve(path.dirname(tep), ten)
      const thu = [goc, `${goc}.ts`, `${goc}.tsx`, path.join(goc, 'index.ts')].find((p) => {
        try {
          return readFileSync(p) && true
        } catch {
          return false
        }
      })
      if (thu) keoTheo(thu, da)
    } else ngoai.push(ten)
  }
  return da
}

test('MỌI panel trong manifest không kéo theo mô-đun node: nào (khung bảng chặn node:)', () => {
  // Duyệt từng `entry` panel của manifest, không chỉ src/panel.tsx (Codex VỪA 7, 17/12/2026).
  const manifest = JSON.parse(readFileSync(path.join(SRC, '..', 'orca-plugin.json'), 'utf8'))
  const entries: string[] = manifest.contributes.panels.map((p: { entry: string }) => path.join(SRC, '..', p.entry))
  assert.ok(entries.length >= 2)
  const sai: string[] = []
  for (const e of entries)
    for (const [tep, ngoai] of keoTheo(e)) for (const t of ngoai) if (NODE_GOC.test(t)) sai.push(`${path.basename(tep)} → ${t}`)
  assert.deepEqual(sai, [])
})

test('máy dò nhập node: bắt được ca sai (tự kiểm)', () => {
  const sai: string[] = []
  for (const [tep, ngoai] of keoTheo(path.join(SRC, 'worker.ts')))
    for (const t of ngoai) if (NODE_GOC.test(t)) sai.push(`${path.basename(tep)} → ${t}`)
  assert.ok(sai.some((x) => x.startsWith('lich-tu-dong.ts → node:child_process')), sai.join(', '))
})

test('mã plugin không gửi tin vào agent và không còn lệnh làm ấm', () => {
  function kiem(thuMuc: string) {
    for (const muc of readdirSync(thuMuc, { withFileTypes: true })) {
      const tep = path.join(thuMuc, muc.name)
      if (muc.isDirectory()) kiem(tep)
      else if (!muc.name.includes('.test.')) {
        const s = readFileSync(tep, 'utf8')
        assert.ok(!/['"\x60]agent['"\x60]\s*,\s*['"\x60]send['"\x60]|\bagent\s+send\b|lamAm\.(dat|xem|ds)\b/.test(s), muc.name)
      }
    }
  }
  kiem(SRC)
})
