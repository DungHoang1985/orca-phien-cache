// Tìm tệp nhật ký theo id gốc (sessionId mà agents.list trả trong plugin; đo GĐ0, GĐ1).
// Không chắc thì không đoán: id lạ, hoặc nhiều tệp cùng khớp (Codex) thì trả null.
import { promises as fs } from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import type { LoaiAgent } from './model'

export type Goc = { home: string; appData: string }

export function gocMacDinh(): Goc {
  const home = os.homedir()
  return { home, appData: process.env.APPDATA ?? path.join(home, 'AppData', 'Roaming') }
}

/** Id gốc phải là chữ, số, gạch nối: chặn `..` hay dấu phân cách đường dẫn. */
export const ID_HOP_LE = /^[A-Za-z0-9][A-Za-z0-9-]{3,80}$/

export async function timTep(agent: LoaiAgent, id: string, g: Goc): Promise<string | null> {
  if (!ID_HOP_LE.test(id)) return null
  if (agent === 'claude') {
    // Tài khoản Claude do Orca quản lý có thể ghi chỗ khác: chưa gặp, gặp thì thêm.
    const root = path.join(g.home, '.claude', 'projects')
    let dirs: string[] = []
    try {
      dirs = await fs.readdir(root)
    } catch {
      return null
    }
    let best: { p: string; m: number } | null = null
    for (const d of dirs) {
      const p = path.join(root, d, id + '.jsonl')
      try {
        const st = await fs.stat(p)
        if (!best || st.mtimeMs > best.m) best = { p, m: st.mtimeMs }
      } catch {
        /* tiếp */
      }
    }
    return best?.p ?? null
  }
  if (agent === 'codex') {
    for (const [root, sau] of [
      [path.join(g.home, '.codex', 'sessions'), 4],
      [path.join(g.appData, 'orca', 'codex-runtime-home'), 7]
    ] as const) {
      const hits: string[] = []
      await timTheoDuoi(root, `-${id}.jsonl`, sau, hits)
      if (hits.length === 1) return hits[0]
      if (hits.length > 1) return null // nhập nhằng
    }
    return null
  }
  const duoi = path.join(id, '.system_generated', 'logs', 'transcript.jsonl')
  for (const ten of ['antigravity', 'antigravity-cli', 'antigravity-ide']) {
    const p = path.join(g.home, '.gemini', ten, 'brain', duoi)
    if (await coTep(p)) return p
  }
  const agy = path.join(g.appData, 'orca', 'agy-sessions')
  let o: string[] = []
  try {
    o = await fs.readdir(agy)
  } catch {
    /* không có */
  }
  for (const c of o) {
    const p = path.join(agy, c, 'brain', duoi)
    if (await coTep(p)) return p
  }
  return null
}

async function coTep(p: string): Promise<boolean> {
  try {
    return (await fs.stat(p)).isFile()
  } catch {
    return false
  }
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
