// Phép kiểm việc hoàn thiện ngày 16/12/2026:
//  1. bảng không nhập (trực tiếp hay gián tiếp) mô-đun `node:`: khung bảng chạy trong hộp cát, chặn
//     `node:`, bảng không nạp được (lỗi thật 16/12 08:17: "Failed to fetch dynamically imported
//     module: src/panel.tsx"). `orca plugin test`/`check` không bắt được vì chạy ngoài hộp cát;
//  2. nhận ra phiên điều phối (đã tự gọi lệnh giao việc của Orca) và không làm ấm;
//  3. lượt cuối bị dừng giữa việc thì không làm ấm.
// Dữ liệu tự dựng, không lấy từ nhật ký thật.
import { readFileSync } from 'node:fs'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import { assert, test } from 'orca/testing'
import { docAntigravity } from './adapters/antigravity'
import { docClaude } from './adapters/claude'
import { docCodex, type NhoCodex } from './adapters/codex'
import { keHoach, PHUT, type DauVao } from './lam-am'
import { LamAm, type DuLieuPhien, type PhuThuoc } from './lam-am-chay'
import { coLenhDieuPhoi } from './model'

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
  assert.ok(sai.some((x) => x.startsWith('gui-lam-am.ts → node:child_process')), sai.join(', '))
})

// ---------- nhận ra phiên điều phối ----------
const j = (o: unknown) => JSON.stringify(o) + '\n'
const T = '2026-12-16T01:00:00Z'
const claudeTraLoi = (req: string, noiDung: unknown[] = []) =>
  j({
    type: 'assistant',
    requestId: req,
    timestamp: T,
    message: { model: 'claude-x', content: noiDung, usage: { input_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, output_tokens: 1 } }
  })
const congCu = (lenh: string) => ({ type: 'tool_use', name: 'Bash', input: { command: lenh } })
const tinNguoi = (chu: string) => j({ type: 'user', timestamp: T, message: { role: 'user', content: [{ type: 'text', text: chu }] } })

test('mẫu lệnh giao việc: nhận đúng, không nhận lệnh na ná', () => {
  assert.equal(coLenhDieuPhoi('orca orchestration worker-start --from x --spec "y"'), true)
  assert.equal(coLenhDieuPhoi('orca orchestration dispatch --task t'), true)
  assert.equal(coLenhDieuPhoi('orca orchestration run-create --objective o'), true)
  assert.equal(coLenhDieuPhoi('orca orchestration dispatch-show --task t'), false)
  assert.equal(coLenhDieuPhoi('orca orchestration send --type worker_done'), false)
  assert.equal(coLenhDieuPhoi('orca orchestration check'), false)
  // Ở đầu câu lệnh: sau &&, ;, xuống dòng, PowerShell `& "…orca.exe"`, đường dẫn đầy đủ.
  assert.equal(coLenhDieuPhoi('cd D:/x && orca orchestration worker-start --spec y'), true)
  assert.equal(coLenhDieuPhoi('echo a\norca orchestration dispatch --task t'), true)
  assert.equal(coLenhDieuPhoi('& "C:\\Program Files\\Orca\\orca.exe" orchestration worker-start --spec y'), true)
  assert.equal(coLenhDieuPhoi('C:/tools/orca.exe orchestration run-create --objective o'), true)
  // Nhắc lệnh trong chú thích, chuỗi, heredoc của mã đang viết: không tính.
  assert.equal(coLenhDieuPhoi("python - <<'EOF'\n# gọi lệnh giao việc của Orca (`orca orchestration worker-start`)\nEOF"), false)
  assert.equal(coLenhDieuPhoi("assert.equal(coLenhDieuPhoi('orca orchestration worker-start --spec x'), true)"), false)
  assert.equal(coLenhDieuPhoi('grep -n "orca orchestration dispatch" README.md'), false)
  // Thân heredoc / here-string là dữ liệu: không tính. Lệnh sau heredoc vẫn tính.
  assert.equal(coLenhDieuPhoi("python -I - <<'EOF'\nx = 'cd D:/x && orca orchestration worker-start --spec y'\nEOF"), false)
  assert.equal(coLenhDieuPhoi("cat > a.txt <<EOF\norca orchestration dispatch --task t\nEOF\necho xong"), false)
  assert.equal(coLenhDieuPhoi("git commit -m @'\norca orchestration worker-start\n'@"), false)
  assert.equal(coLenhDieuPhoi("cat > a.txt <<'EOF'\nabc\nEOF\norca orchestration worker-start --spec y"), true)
  assert.equal(coLenhDieuPhoi({ command: 'orca orchestration worker-start' }), false) // chỉ nhận chuỗi lệnh
  // Codex exec: lệnh nằm trong chuỗi JS thì nhận khi cho phép trong nháy.
  assert.equal(coLenhDieuPhoi('const r = await tools.exec_command({cmd: "orca orchestration worker-start --spec x"})', true), true)
  assert.equal(coLenhDieuPhoi('const r = await tools.exec_command({cmd: "orca orchestration worker-start --spec x"})'), false)
})

test('Claude: công cụ ghi tệp (Write/Edit) có nhắc lệnh giao việc → không phải điều phối', () => {
  const ghi = { type: 'tool_use', name: 'Write', input: { file_path: 'a.ts', content: 'orca orchestration worker-start --spec x' } }
  assert.equal(docClaude(claudeTraLoi('r1', [ghi])).dieuPhoi, false)
})

test('Claude: lệnh giao việc trong lần gọi công cụ → phiên điều phối', () => {
  const kq = docClaude(claudeTraLoi('r1', [congCu('orca orchestration worker-start --spec "x" --json')]))
  assert.equal(kq.dieuPhoi, true)
})

test('Claude: lệnh giao việc chỉ nằm trong tin người dùng (lời dặn của worker) → không phải điều phối', () => {
  const kq = docClaude(tinNguoi('=== SUB-DISPATCH ===\n  orca orchestration worker-start --from x --spec y') + claudeTraLoi('r1', [congCu('orca orchestration check')]))
  assert.equal(kq.dieuPhoi, false)
})

test('Codex: lệnh giao việc trong custom_tool_call → phiên điều phối; tin người dùng thì không', () => {
  const goi = j({ type: 'response_item', timestamp: T, payload: { type: 'custom_tool_call', name: 'exec', input: 'const r = await tools.exec_command({cmd: "orca orchestration dispatch --task t1"})' } })
  const vietTep = j({ type: 'response_item', timestamp: T, payload: { type: 'custom_tool_call', name: 'apply_patch', input: "+ cmd: 'orca orchestration dispatch --task t1'" } })
  assert.equal(docCodex(vietTep).dieuPhoi, false)
  const tin = j({ type: 'response_item', timestamp: T, payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'orca orchestration worker-start' }] } })
  assert.equal(docCodex(goi).dieuPhoi, true)
  assert.equal(docCodex(tin).dieuPhoi, false)
})

test('Antigravity: chỉ tính lệnh trong tool_calls, không tính chữ thinking', () => {
  const buoc = (o: object) => j({ type: 'PLANNER_RESPONSE', step_index: 1, created_at: T, model: 'g', input_tokens: 1, cache_read_tokens: 0, output_tokens: 1, ...o })
  assert.equal(docAntigravity(buoc({ tool_calls: [{ name: 'run_command', args: { CommandLine: 'orca orchestration worker-start --spec x' } }] })).dieuPhoi, true)
  assert.equal(docAntigravity(buoc({ tool_calls: [{ name: 'write_file', args: { Content: 'orca orchestration worker-start --spec x' } }] })).dieuPhoi, false)
  assert.equal(docAntigravity(buoc({ thinking: 'sẽ gọi orca orchestration worker-start', tool_calls: [] })).dieuPhoi, false)
})

// ---------- dừng giữa việc ----------
test('Claude: tin "[Request interrupted by user]" → dừng giữa việc; tin thật sau đó xóa cờ', () => {
  assert.equal(docClaude(claudeTraLoi('r1') + tinNguoi('[Request interrupted by user]')).dungGiua, true)
  assert.equal(docClaude(claudeTraLoi('r1') + tinNguoi('[Request interrupted by user for tool use]')).dungGiua, true)
  assert.equal(docClaude(tinNguoi('[Request interrupted by user]') + tinNguoi('làm tiếp đi') + claudeTraLoi('r2')).dungGiua, false)
  assert.equal(docClaude(claudeTraLoi('r1')).dungGiua, undefined)
})

test('Codex: lượt bắt đầu mà chưa xong → dừng giữa việc; nhớ qua các lần đọc tăng dần', () => {
  const su = (type: string) => j({ type: 'event_msg', timestamp: T, payload: { type } })
  const nho: NhoCodex = {}
  assert.equal(docCodex(su('task_started'), nho).dungGiua, true)
  assert.equal(docCodex('', nho).dungGiua, true)
  assert.equal(docCodex(su('task_complete'), nho).dungGiua, false)
  assert.equal(docCodex(su('task_started') + su('task_complete')).dungGiua, false)
})

test('Antigravity: bước CANCELED hay ERROR_MESSAGE → dừng giữa việc; chỉ USER_INPUT mới → hết dừng', () => {
  // Dạng dòng như nhật ký thật (đo 20/12/2026): type viết hoa, status DONE/CANCELED.
  const b = (type: string, status: string, them: object = {}) => j({ step_index: 1, type, status, created_at: T, ...them })
  assert.equal(docAntigravity(b('PLANNER_RESPONSE', 'CANCELED')).dungGiua, true)
  assert.equal(docAntigravity(b('PLANNER_RESPONSE', 'DONE') + b('GENERIC', 'CANCELED') + b('GENERIC', 'DONE')).dungGiua, true)
  assert.equal(docAntigravity(b('ERROR_MESSAGE', 'DONE', { content: 'Error: the stream was interrupted. Please continue the task you were working on.' })).dungGiua, true)
  // Bước DONE sau CANCELED/ERROR không gỡ cờ (chưa đo được là làm tiếp thật): chặn kín tới USER_INPUT.
  assert.equal(docAntigravity(b('ERROR_MESSAGE', 'DONE') + b('PLANNER_RESPONSE', 'DONE')).dungGiua, true)
  assert.equal(docAntigravity(b('PLANNER_RESPONSE', 'CANCELED') + b('USER_INPUT', 'DONE', { content: 'làm tiếp' })).dungGiua, false)
  // Chính tin người dùng bị hủy (status CANCELED) không gỡ cờ; type viết thường vẫn nhận.
  assert.equal(docAntigravity(b('PLANNER_RESPONSE', 'CANCELED') + b('USER_INPUT', 'CANCELED', { content: 'x' })).dungGiua, true)
  assert.equal(docAntigravity(b('PLANNER_RESPONSE', 'CANCELED') + b('user_input', 'DONE', { content: 'x' })).dungGiua, false)
  // Phần đọc không có bước quyết định: undefined (worker giữ giá trị cũ).
  assert.equal(docAntigravity(b('GENERIC', 'DONE')).dungGiua, undefined)
})

// ---------- luật làm ấm ----------
const T0 = Date.parse('2026-12-16T01:00:00Z')
const v = (o: Partial<DauVao>): DauVao => ({
  bat: true,
  agent: 'claude',
  trangThai: 'done',
  doiLuc: T0,
  now: T0 + 55 * PHUT,
  cacheKind: 'low',
  ttl: '1h',
  buoc: [{ at: T0 - 10 * PHUT, moi: 10, doc: 50_000 }, { at: T0, moi: 10, doc: 50_000 }],
  daGui: [],
  ...o
})

test('luật: phiên điều phối thì tự tắt, không gửi', () => {
  assert.equal(keHoach(v({})).gui, true)
  const k = keHoach(v({ dieuPhoi: true }))
  assert.equal(k.gui, false)
  assert.equal(k.tat, true)
})

test('luật: chưa quét xong lịch sử giao việc thì không gửi (không tự tắt); bảng không cho bật', async () => {
  const k = keHoach(v({ chuaRoDieuPhoi: true }))
  assert.equal(k.gui, false)
  assert.equal(k.tat, false)
  const r = await lamAmGia({ chuaRoDieuPhoi: true }).la.dat('s1', true)
  assert.equal(r.ok, false)
  assert.ok(/lịch sử phiên/.test(r.lyDo ?? ''))
})

test('luật: lượt cuối bị dừng giữa việc thì không gửi (không tự tắt)', () => {
  const k = keHoach(v({ dungGiua: true }))
  assert.equal(k.gui, false)
  assert.equal(k.tat, false)
})

function lamAmGia(dl: Partial<DuLieuPhien>) {
  let hoi = 0
  const kho = new Map<string, unknown>()
  const gui: string[] = []
  const p: PhuThuoc = {
    mo: true,
    now: () => T0 + 55 * PHUT,
    kho: { get: async (k) => kho.get(k) ?? null, set: async (k, x) => void kho.set(k, x) },
    duLieu: () => ({
      agent: 'claude',
      trangThai: 'done',
      doiLuc: T0,
      workspaceId: 'w',
      tenWs: 'ws',
      buoc: v({}).buoc,
      cacheKind: 'low',
      ttl: '1h',
      ...dl
    }),
    danhBa: async () => (hoi++, [{ sessionId: 's1', terminalId: null, state: 'done' }]),
    xemChat: async () => ({ kind: 'chat', places: [{ state: 'done' }] }),
    gui: async (id) => {
      gui.push(id)
      return { ok: true }
    },
    hen: () => {},
    log: () => {}
  }
  return { la: new LamAm(p), kho, gui, hoi: () => hoi }
}

test('bảng: không cho bật làm ấm phiên điều phối', async () => {
  const { la } = lamAmGia({ dieuPhoi: true })
  const r = await la.dat('s1', true)
  assert.equal(r.ok, false)
  assert.ok(/điều phối/.test(r.lyDo ?? ''))
  assert.equal((await lamAmGia({}).la.dat('s1', true)).ok, true)
})

test('worker: phiên đã bật rồi mới thành điều phối thì tự tắt, không gửi', async () => {
  const { la, kho, gui } = lamAmGia({ dieuPhoi: true })
  kho.set('lamAm.phien', { s1: { bat: true, daGui: [] } })
  kho.set('lamAm.idOrca', { s1: 'orca-1' })
  await la.xet()
  assert.deepEqual(gui, [])
  assert.equal((await la.trang()).s1.bat, false)
})

test('worker: dừng giữa việc thì không gửi; hết dừng thì gửi', async () => {
  const a = lamAmGia({ dungGiua: true })
  a.kho.set('lamAm.phien', { s1: { bat: true, daGui: [] } })
  a.kho.set('lamAm.idOrca', { s1: 'orca-1' })
  a.kho.set('lamAm.phienCuaId', { 'orca-1': 's1' })
  await a.la.nhoIdOrca('s1', 'orca-1') // cặp đã xác minh: chỉ cờ dừng giữa việc còn chặn
  await a.la.xet()
  assert.deepEqual(a.gui, [])
  assert.equal(a.hoi(), 0) // luật chặn ngay ở bước xét, không đi tới cổng hỏi Orca
  const b = lamAmGia({ dungGiua: false })
  b.kho.set('lamAm.phien', { s1: { bat: true, daGui: [] } })
  b.kho.set('lamAm.idOrca', { s1: 'orca-1' })
  b.kho.set('lamAm.phienCuaId', { 'orca-1': 's1' }) // id chat vẫn chứa đúng phiên s1
  await b.la.nhoIdOrca('s1', 'orca-1') // sự kiện của lần chạy này xác minh cặp chat–phiên
  await b.la.xet()
  assert.deepEqual(b.gui, ['orca-1'])
})
