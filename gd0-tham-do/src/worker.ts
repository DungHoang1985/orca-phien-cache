// Worker thăm dò GĐ0. Chỉ đọc. RIÊNG TƯ: không đọc tiêu đề phiên, không ghi nội dung hội thoại
// vào nhật ký plugin; chỉ số đếm, cờ và id rút gọn 8 ký tự.
import type { OrcaWorkerApi } from 'orca/worker'
import {
  cacGoc,
  defaultRoots,
  demBuoc,
  docCsdlOrca,
  docDuoi,
  ID_HOP_LE,
  rutGonId,
  thuDocTep,
  timTepNhatKy,
  type AgentKind
} from './tham-do'

type AgentRow = {
  workspaceId: string
  kind: string | null
  state: string
  sessionId: string | null
  terminalId: string | null
}

const KINDS: AgentKind[] = ['claude', 'codex', 'antigravity']
const laKind = (k: string | null): k is AgentKind => !!k && (KINDS as string[]).includes(k)

async function thamDoGhep(orca: OrcaWorkerApi) {
  const roots = defaultRoots()
  const loiGoi: Record<string, string> = {}
  const call = async <T>(m: string, p?: unknown): Promise<T | null> => {
    try {
      return (await (orca.host.call as any)(m, p)) as T
    } catch (e) {
      loiGoi[m] = String((e as { code?: string }).code ?? 'loi')
      return null
    }
  }

  // 1. Danh bạ agent: mọi workspace trên máy này.
  const ws = await call<{ workspaces: { id: string; hostId: string | null; status?: { terminalCount: number } }[] }>(
    'workspace.list',
    { includeStatus: true }
  )
  const agents: AgentRow[] = []
  let wsDaHoi = 0
  let wsLoi = 0
  for (const w of ws?.workspaces ?? []) {
    if (w.hostId && w.hostId !== 'local') continue
    wsDaHoi++
    try {
      const r = (await (orca.host.call as any)('agents.list', { workspaceId: w.id })) as {
        agents: { agent: string | null; state: string; sessionId?: string | null; terminalId: string | null }[]
      }
      for (const a of r.agents)
        agents.push({
          workspaceId: w.id,
          kind: a.agent,
          state: a.state,
          sessionId: a.sessionId ?? null,
          terminalId: a.terminalId
        })
    } catch {
      wsLoi++
    }
  }
  // Khử trùng theo sessionId (một phiên resume có thể hiện ở hai pane).
  const seen = new Set<string>()
  // Không có cả sessionId lẫn terminalId thì không gộp (trước đây gộp nhầm thành một).
  const uniq = agents.filter((a, i) => {
    const k = a.sessionId ?? (a.terminalId ? `t:${a.terminalId}` : `i:${i}`)
    if (seen.has(k)) return false
    seen.add(k)
    return true
  })

  // 2. Đường chính thức: Agent Session History (history:read). Không đọc title.
  const hist = await call<{
    sessions: { sessionId: string; agent: string; workspaceId: string | null; running: boolean }[]
  }>('agent.listSessions', { limit: 200 })
  const running = (hist?.sessions ?? []).filter((s) => s.running)

  // 3. Đường nội bộ: CSDL của Orca, chỉ đọc.
  const ids = uniq.map((a) => a.sessionId).filter((x): x is string => !!x)
  const db = await docCsdlOrca(cacGoc(roots).orcaDb, ids)
  const dbMap = new Map(db.rows.map((r) => [r.orcaId, r]))

  const rows = []
  for (const a of uniq) {
    const orcaIdTrongHist = !!a.sessionId && (hist?.sessions ?? []).some((s) => s.sessionId === a.sessionId)
    const ungVien = running.filter((s) => s.agent === a.kind && s.workspaceId === a.workspaceId)
    const histNative = ungVien.length === 1 ? ungVien[0].sessionId : null
    const dbNative = a.sessionId ? dbMap.get(a.sessionId)?.nativeId ?? null : null
    let tep: { noi: string; kichThuoc: number; duoiRong: boolean; dem: ReturnType<typeof demBuoc> } | null = null
    // Đường "id thẳng": đo trên bản nạp thật 15/12/2026, sessionId của agents.list là id gốc.
    const thangNative = a.sessionId && ID_HOP_LE.test(a.sessionId) ? a.sessionId : null
    // Đường lịch sử chỉ để chẩn đoán, KHÔNG dùng để ghép: đo 15/12/2026 nó ghép sai một phiên
    // `done` vào tệp của phiên khác đang chạy cùng workspace.
    const native = thangNative ?? dbNative
    const duong = thangNative ? 'thang' : dbNative ? 'csdl' : null
    if (laKind(a.kind) && native) {
      const loc = await timTepNhatKy(a.kind, native, roots)
      if (loc) {
        const { size } = await (await import('node:fs')).promises.stat(loc.file)
        const text = await docDuoi(loc.file, 256 * 1024)
        tep = { noi: loc.noi, kichThuoc: size, duoiRong: text.length === 0, dem: demBuoc(a.kind, text) }
      }
    }
    rows.push({
      kind: a.kind,
      state: a.state,
      orca: rutGonId(a.sessionId),
      coTerminal: !!a.terminalId,
      orcaIdTrongHist,
      histUngVien: ungVien.length,
      hist: rutGonId(histNative),
      db: rutGonId(dbNative),
      haiDuongKhop: dbNative && histNative ? dbNative === histNative : null,
      thangKhopLichSu: thangNative && histNative ? thangNative === histNative : null,
      duong,
      tep
    })
  }

  const tong: Record<string, { soPhien: number; coIdGoc: number; timThayTep: number }> = {}
  for (const r of rows) {
    const k = r.kind ?? 'khac'
    tong[k] ??= { soPhien: 0, coIdGoc: 0, timThayTep: 0 }
    tong[k].soPhien++
    if (r.duong) tong[k].coIdGoc++
    if (r.tep) tong[k].timThayTep++
  }
  return {
    luc: new Date().toISOString(),
    node: process.version,
    soWorkspace: ws?.workspaces.length ?? null,
    wsDaHoi,
    wsLoi,
    soAgent: agents.length,
    soAgentKhongTrung: uniq.length,
    soPhienLichSu: hist?.sessions.length ?? null,
    soPhienLichSuDangChay: running.length,
    csdl: { ok: db.ok, loi: db.loi, nodeSqlite: db.nodeSqlite, soDong: db.rows.length },
    loiGoi,
    tong,
    rows
  }
}

export default function activate(orca: OrcaWorkerApi): void {
  orca.panels.handle('gd0.a', async () => {
    const r = { luc: new Date().toISOString(), node: process.version, rows: await thuDocTep(defaultRoots()) }
    orca.log(`[gd0.a] ${r.rows.map((x) => `${x.ten}=${x.ok ? 'ok' : x.loi}`).join(' ')}`)
    return JSON.parse(JSON.stringify(r))
  })
  orca.panels.handle('gd0.b', async () => {
    const r = await thamDoGhep(orca)
    orca.log(`[gd0.b] agent=${r.soAgentKhongTrung} tong=${JSON.stringify(r.tong)} csdl=${r.csdl.ok}`)
    // Bỏ trường undefined: Orca chỉ nhận JSON thuần.
    return JSON.parse(JSON.stringify(r))
  })
}
