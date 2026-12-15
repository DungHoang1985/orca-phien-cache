// Chạy sơ bộ lõi thăm dò GĐ0 bằng Node, NGOÀI Orca (không thay cho bản nạp thật).
// Đầu vào: JSON danh sách {id, agent, state} qua stdin (lọc sẵn từ `orca agent list`, không có nội dung).
import { cacGoc, defaultRoots, demBuoc, docCsdlOrca, docDuoi, rutGonId, thuDocTep, timTepNhatKy } from '../gd0-tham-do/src/tham-do.ts'
import { promises as fs } from 'node:fs'
const input = JSON.parse(await new Promise<string>((res) => { let s = ''; process.stdin.on('data', (d) => (s += d)); process.stdin.on('end', () => res(s)) }))
const roots = defaultRoots()
console.log(JSON.stringify({ a: await thuDocTep(roots) }))
const db = await docCsdlOrca(cacGoc(roots).orcaDb, input.map((x: any) => x.id))
console.log(JSON.stringify({ csdl: { ok: db.ok, loi: db.loi, soDong: db.rows.length } }))
for (const a of input) {
  const n = db.rows.find((r) => r.orcaId === a.id)?.nativeId ?? null
  const loc = n && ['claude', 'codex', 'antigravity'].includes(a.agent) ? await timTepNhatKy(a.agent, n, roots) : null
  const dem = loc ? demBuoc(a.agent, await docDuoi(loc.file, 256 * 1024)) : null
  const size = loc ? (await fs.stat(loc.file)).size : null
  console.log(JSON.stringify({ agent: a.agent, state: a.state, orca: rutGonId(a.id), native: rutGonId(n), noi: loc?.noi ?? null, size, dem }))
}
