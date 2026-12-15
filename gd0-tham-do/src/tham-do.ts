// GĐ0: các phép thăm dò thuần Node, không phụ thuộc Orca, để chạy được cả trong worker lẫn bằng
// `node` trực tiếp. RIÊNG TƯ: chỉ trả về số đếm, cờ đúng/sai và id rút gọn; không bao giờ trả
// nội dung hội thoại, tiêu đề phiên hay đường dẫn đầy đủ.
import { promises as fs } from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'

export type Roots = { home: string; appData: string }

export function defaultRoots(): Roots {
  const home = os.homedir()
  return { home, appData: process.env.APPDATA ?? path.join(home, 'AppData', 'Roaming') }
}

export type AgentKind = 'claude' | 'codex' | 'antigravity'

const rut = (id: string | null | undefined): string | null => (id ? id.slice(0, 8) : null)
export { rut as rutGonId }

function errCode(e: unknown): string {
  const c = (e as { code?: unknown })?.code
  return typeof c === 'string' ? c : String((e as Error)?.name ?? 'Error')
}

// ---------- (a) đọc tệp ngoài thư mục plugin ----------

export type AccessRow = { ten: string; ok: boolean; soMuc?: number; loi?: string; docDuoiTep?: boolean }

export function cacGoc(r: Roots): Record<string, string> {
  return {
    claudeProjects: path.join(r.home, '.claude', 'projects'),
    codexSessions: path.join(r.home, '.codex', 'sessions'),
    codexRuntimeHome: path.join(r.appData, 'orca', 'codex-runtime-home'),
    antigravity: path.join(r.home, '.gemini', 'antigravity', 'brain'),
    antigravityCli: path.join(r.home, '.gemini', 'antigravity-cli', 'brain'),
    antigravityIde: path.join(r.home, '.gemini', 'antigravity-ide', 'brain'),
    agySessions: path.join(r.appData, 'orca', 'agy-sessions'),
    orcaDb: path.join(r.appData, 'orca', 'agent-session-domain.db')
  }
}

export async function thuDocTep(r: Roots): Promise<AccessRow[]> {
  const out: AccessRow[] = []
  for (const [ten, p] of Object.entries(cacGoc(r))) {
    try {
      const st = await fs.stat(p)
      if (st.isDirectory()) {
        const items = await fs.readdir(p)
        out.push({ ten, ok: true, soMuc: items.length })
      } else {
        // Đọc 16 byte đầu để chắc là mở được tệp, không chỉ stat.
        const fh = await fs.open(p, 'r')
        try {
          const buf = Buffer.alloc(16)
          await fh.read(buf, 0, 16, 0)
        } finally {
          await fh.close()
        }
        out.push({ ten, ok: true })
      }
    } catch (e) {
      out.push({ ten, ok: false, loi: errCode(e) })
    }
  }
  // Đọc thật phần đuôi một tệp nhật ký Claude (tệp mới nhất của thư mục dự án mới nhất).
  const claude = out.find((x) => x.ten === 'claudeProjects')
  if (claude?.ok) {
    try {
      const f = await tepMoiNhat(cacGoc(r).claudeProjects, '.jsonl', 2)
      if (f) {
        const t = await docDuoi(f, 64 * 1024)
        claude.docDuoiTep = t.length > 0
      }
    } catch {
      claude.docDuoiTep = false
    }
  }
  return out
}

async function tepMoiNhat(dir: string, ext: string, depth: number): Promise<string | null> {
  let best: { p: string; m: number } | null = null
  async function walk(d: string, left: number): Promise<void> {
    let ents
    try {
      ents = await fs.readdir(d, { withFileTypes: true })
    } catch {
      return
    }
    for (const e of ents) {
      const p = path.join(d, e.name)
      if (e.isDirectory() && left > 1) await walk(p, left - 1)
      else if (e.isFile() && e.name.endsWith(ext)) {
        const st = await fs.stat(p)
        if (!best || st.mtimeMs > best.m) best = { p, m: st.mtimeMs }
      }
    }
  }
  await walk(dir, depth)
  return best ? (best as { p: string }).p : null
}

/** Đọc tối đa `max` byte cuối tệp, bỏ dòng đầu bị cắt và dòng cuối chưa có dấu xuống dòng. */
export async function docDuoi(file: string, max: number): Promise<string> {
  const fh = await fs.open(file, 'r')
  try {
    const { size } = await fh.stat()
    const start = Math.max(0, size - max)
    const buf = Buffer.alloc(size - start)
    await fh.read(buf, 0, buf.length, start)
    let text = buf.toString('utf8')
    if (start > 0) {
      // Không có dấu xuống dòng nào trong đoạn đọc: cả đoạn là một dòng bị cắt, bỏ hết.
      const nl = text.indexOf('\n')
      text = nl >= 0 ? text.slice(nl + 1) : ''
    }
    const lastNl = text.lastIndexOf('\n')
    return lastNl >= 0 ? text.slice(0, lastNl + 1) : ''
  } finally {
    await fh.close()
  }
}

// ---------- (b) bộ ghép ----------

export type DbRow = { orcaId: string; provider: string | null; nativeId: string | null }
export type DbResult = { ok: boolean; loi?: string; rows: DbRow[]; nodeSqlite: boolean }

/** Đọc CSDL nội bộ của Orca, chỉ đọc. Chỉ lấy provider và id gốc, không lấy record_json. */
export async function docCsdlOrca(dbPath: string, orcaIds: string[]): Promise<DbResult> {
  let mod: { DatabaseSync: new (p: string, o?: object) => any }
  try {
    mod = (await import('node:sqlite')) as any
  } catch (e) {
    return { ok: false, loi: 'khong-co-node-sqlite:' + errCode(e), rows: [], nodeSqlite: false }
  }
  if (orcaIds.length === 0) return { ok: true, rows: [], nodeSqlite: true }
  let db: any
  try {
    db = new mod.DatabaseSync(dbPath, { readOnly: true })
    const q = db.prepare(
      `select session_id as orcaId,
              json_extract(record_json,'$.provider') as provider,
              adopted_native_id as nativeId
         from agent_session_records where session_id = ?`
    )
    const rows: DbRow[] = []
    for (const id of orcaIds) {
      const r = q.get(id)
      if (r)
        rows.push({
          orcaId: String(r.orcaId),
          provider: typeof r.provider === 'string' ? r.provider : null,
          nativeId: typeof r.nativeId === 'string' ? r.nativeId : null
        })
    }
    return { ok: true, rows, nodeSqlite: true }
  } catch (e) {
    return { ok: false, loi: errCode(e) + ':' + String((e as Error)?.message ?? '').slice(0, 120), rows: [], nodeSqlite: true }
  } finally {
    try {
      db?.close()
    } catch {
      /* bỏ qua */
    }
  }
}

export type LogLocation = { file: string; noi: string } | null

/** Id gốc phải là chữ, số, gạch nối: chặn `..` hay dấu phân cách đường dẫn. */
export const ID_HOP_LE = /^[A-Za-z0-9][A-Za-z0-9-]{3,80}$/

export async function timTepNhatKy(kind: AgentKind, nativeId: string, r: Roots): Promise<LogLocation> {
  if (!ID_HOP_LE.test(nativeId)) return null
  const g = cacGoc(r)
  if (kind === 'claude') {
    // Tài khoản Claude do Orca quản lý có thể ghi ở chỗ khác: chưa biết, để GĐ1 nếu gặp.
    let best: { file: string; noi: string; m: number } | null = null
    let dirs: string[] = []
    try {
      dirs = await fs.readdir(g.claudeProjects)
    } catch {
      return null
    }
    for (const d of dirs) {
      const p = path.join(g.claudeProjects, d, nativeId + '.jsonl')
      try {
        const st = await fs.stat(p)
        if (!best || st.mtimeMs > best.m) best = { file: p, noi: 'claudeProjects', m: st.mtimeMs }
      } catch {
        /* tiếp */
      }
    }
    if (best) return { file: best.file, noi: best.noi }
    return null
  }
  if (kind === 'codex') {
    for (const [noi, root, depth] of [
      ['codexSessions', g.codexSessions, 4],
      ['codexRuntimeHome', g.codexRuntimeHome, 7]
    ] as const) {
      const hits: string[] = []
      await timTheoDuoi(root, `-${nativeId}.jsonl`, depth, hits)
      if (hits.length === 1) return { file: hits[0], noi }
      if (hits.length > 1) return null // nhập nhằng: không đoán
    }
    return null
  }
  // antigravity
  const tail = path.join(nativeId, '.system_generated', 'logs', 'transcript.jsonl')
  for (const noi of ['antigravity', 'antigravityCli', 'antigravityIde'] as const) {
    const p = path.join(g[noi], tail)
    try {
      await fs.access(p)
      return { file: p, noi }
    } catch {
      /* tiếp */
    }
  }
  let cells: string[] = []
  try {
    cells = await fs.readdir(g.agySessions)
  } catch {
    /* không có */
  }
  for (const c of cells) {
    const p = path.join(g.agySessions, c, 'brain', tail)
    try {
      await fs.access(p)
      return { file: p, noi: 'agySessions' }
    } catch {
      /* tiếp */
    }
  }
  return null
}

async function timTheoDuoi(dir: string, suffix: string, depth: number, hits: string[]): Promise<void> {
  let ents
  try {
    ents = await fs.readdir(dir, { withFileTypes: true })
  } catch {
    return
  }
  for (const e of ents) {
    const p = path.join(dir, e.name)
    if (e.isFile() && e.name.endsWith(suffix)) hits.push(p)
    else if (e.isDirectory() && depth > 1) await timTheoDuoi(p, suffix, depth - 1, hits)
  }
}

// ---------- đếm bước có số token (chỉ số đếm) ----------

export type StepCount = { dong: number; buocCoToken: number; requestIdKhac?: number; soModel: number }

export function demBuoc(kind: AgentKind, text: string): StepCount {
  let dong = 0
  let buoc = 0
  const req = new Set<string>()
  const models = new Set<string>()
  for (const line of text.split('\n')) {
    if (!line.trim()) continue
    dong++
    let o: any
    try {
      o = JSON.parse(line)
    } catch {
      continue
    }
    if (kind === 'claude') {
      const u = o?.message?.usage
      if (o?.type === 'assistant' && u && typeof u.input_tokens === 'number') {
        buoc++
        if (typeof o.requestId === 'string') req.add(o.requestId)
        if (typeof o.message?.model === 'string') models.add(o.message.model)
      }
    } else if (kind === 'codex') {
      const p = o?.payload
      if (o?.type === 'event_msg' && p?.type === 'token_count' && p?.info?.last_token_usage) buoc++
      if (o?.type === 'turn_context' && typeof p?.model === 'string') models.add(p.model)
    } else {
      const n = timSo(o, 'input_tokens', 3)
      if (typeof n === 'number') buoc++
      const m = timChuoi(o, 'model', 3)
      if (m) models.add(m)
    }
  }
  const out: StepCount = { dong, buocCoToken: buoc, soModel: models.size }
  if (kind === 'claude') out.requestIdKhac = req.size
  return out
}

function timSo(o: any, key: string, depth: number): number | undefined {
  if (!o || typeof o !== 'object' || depth < 0) return undefined
  if (typeof o[key] === 'number') return o[key]
  for (const v of Object.values(o)) {
    const n = timSo(v, key, depth - 1)
    if (n !== undefined) return n
  }
  return undefined
}
function timChuoi(o: any, key: string, depth: number): string | undefined {
  if (!o || typeof o !== 'object' || depth < 0) return undefined
  if (typeof o[key] === 'string') return o[key]
  for (const v of Object.values(o)) {
    const n = timChuoi(v, key, depth - 1)
    if (n !== undefined) return n
  }
  return undefined
}
