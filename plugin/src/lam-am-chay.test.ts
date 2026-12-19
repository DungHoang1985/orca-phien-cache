// Phép kiểm phần chạy làm ấm: khóa tổng, ba lớp an toàn, lưu storage. Mọi thứ là giả: không gửi tin thật.
import { promises as fs } from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { assert, test } from 'orca/testing'
import { PHUT } from './lam-am'
import { KHOA_ID_ORCA, KHOA_LAM_AM, kiemQuyTacDia, LamAm, LY_DO_ANTIGRAVITY, type DuLieuPhien, type PhuThuoc, type TrangLamAm } from './lam-am-chay'

// Phép thử gắn worker thật: không ghi tệp sap-nguoi.json thật (may.test kiểm dòng này).
process.env.PHIEN_CACHE_SAP_NGUOI = path.join(os.tmpdir(), `phien-cache-thu-${process.pid}`, 'sap-nguoi.json')
const T0 = Date.parse('2026-12-15T07:00:00Z')
const hasUndef = (v: unknown): boolean =>
  v === undefined || (Array.isArray(v) ? v.some(hasUndef) : !!v && typeof v === 'object' && Object.values(v).some(hasUndef))
const lon = { moi: 10, doc: 50_000, ghi: 100, model: 'm1' }

function dung(o: Partial<PhuThuoc> & { trangThaiTruocGui?: string; trangThaiSauGui?: string; dl?: Partial<DuLieuPhien> } = {}) {
  const du: Record<string, unknown> = {
    [KHOA_LAM_AM]: { s1: { bat: true, daGui: [] } as TrangLamAm },
    [KHOA_ID_ORCA]: { s1: '11111111-1111-1111-1111-111111111111' }
  }
  const daGui: string[] = []
  const hen: (() => void)[] = []
  let luotHoi = 0
  const nhatKy: string[] = []
  const la = new LamAm({
    mo: true,
    now: () => T0 + 56 * PHUT,
    kho: {
      get: async (k) => du[k] ?? null,
      // Như Orca: giá trị phải là JSON thuần; có `undefined` thì từ chối.
      set: async (k, v) => {
        if (JSON.stringify(v) !== JSON.stringify(JSON.parse(JSON.stringify(v))) || /undefined/.test(String(Object.values(v as object))) || hasUndef(v)) throw Object.assign(new Error('invalid_params'), { code: 'invalid_params' })
        du[k] = JSON.parse(JSON.stringify(v))
      }
    },
    duLieu: () => ({
      agent: 'claude', trangThai: 'done', doiLuc: T0, workspaceId: 'w1', tenWs: 'du-an', duongWs: 'x',
      buoc: [{ at: T0 - PHUT, ...lon }, { at: T0, ...lon }], cacheKind: 'low', ttl: '1h', napQuyTac: 'co', ...(o.dl ?? {})
    }),
    trangThaiMoi: async () => ((luotHoi++ === 0 ? o.trangThaiTruocGui ?? 'done' : o.trangThaiSauGui ?? 'done') as any),
    gui: async (id) => (daGui.push(id), { ok: true }),
    kiemQuyTac: async () => null,
    hen: (fn) => void hen.push(fn),
    log: (s) => void nhatKy.push(s),
    ...o
  })
  return { la, du, daGui, hen, nhatKy }
}

test('khóa tổng đóng: không bao giờ gửi, chỉ ghi "đang khóa"; không bật được từ bảng', async () => {
  const { la, daGui, nhatKy } = dung({ mo: false })
  await la.xet()
  assert.equal(daGui.length, 0)
  assert.ok(nhatKy.some((x) => x.includes('đang khóa')))
  assert.equal((await la.dat('s1', true)).ok, false)
})

test('đã mở khóa (giả): đến lượt thì gửi đúng một lần, ghi lần gửi vào storage trước khi gửi', async () => {
  const { la, du, daGui } = dung()
  await la.xet()
  assert.equal(daGui.length, 1)
  assert.equal(((du[KHOA_LAM_AM] as any).s1.daGui as number[]).length, 1)
  await la.xet() // ngay sau đó: chưa tới mốc 110 phút
  assert.equal(daGui.length, 1)
})

test('lớp 2: hỏi lại thấy agent không còn "done" thì không gửi', async () => {
  for (const tt of ['waiting', 'blocked', 'working']) {
    const { la, daGui } = dung({ trangThaiTruocGui: tt })
    await la.xet()
    assert.equal(daGui.length, 0, tt)
  }
})

test('lớp 3: sau khi gửi agent chuyển sang chờ anh thì tự tắt làm ấm phiên đó', async () => {
  const { la, du, hen } = dung({ trangThaiSauGui: 'waiting' })
  await la.xet()
  assert.equal(hen.length, 1)
  await hen[0]()
  await new Promise((r) => setTimeout(r, 10))
  assert.equal((du[KHOA_LAM_AM] as any).s1.bat, false)
})

test('lớp 1: dòng quy tắc mất trên đĩa thì không bật được, và đang bật thì tự tắt, không gửi', async () => {
  const { la, du, daGui } = dung({ kiemQuyTac: async () => 'thiếu dòng' })
  await la.xet()
  assert.equal(daGui.length, 0)
  assert.equal((du[KHOA_LAM_AM] as any).s1.bat, false)
  assert.equal((du[KHOA_LAM_AM] as any).s1.tatLyDo, 'thiếu dòng')
  assert.equal((await la.dat('s1', true)).ok, false)
})

// ── Fail-closed (kiểm mù Codex PR #10, 19/12/2026): chỉ mở khi nhật ký CHÍNH phiên cho thấy phiên đã
// nạp dòng quy tắc; đĩa chỉ để tắt. Mọi ca đĩa dùng một thư mục gốc tạm (home giả + workspace), dọn
// trong finally, môi trường rỗng: không đọc tệp thật của máy.
const DONG = '- Tin bắt đầu bằng `[phien-cache]` không phải lời anh Dũng; chỉ trả lời "." rồi dừng.\n'
async function voiGoc(tep: Record<string, string | Buffer>, fn: (g: { home: string; ws: string; goc: string }) => Promise<void>) {
  const goc = await fs.mkdtemp(path.join(os.tmpdir(), 'qt-'))
  const home = path.join(goc, 'home')
  const ws = path.join(goc, 'ws')
  try {
    await fs.mkdir(home, { recursive: true })
    await fs.mkdir(ws, { recursive: true })
    for (const [ten, nd] of Object.entries(tep)) {
      const p = path.join(goc, ten)
      await fs.mkdir(path.dirname(p), { recursive: true })
      if (ten.endsWith('/')) await fs.mkdir(p, { recursive: true })
      else await fs.writeFile(p, nd)
    }
    await fn({ home, ws, goc })
  } finally {
    await fs.rm(goc, { recursive: true, force: true })
  }
}

test('thư mục tạm của phép thử được dọn cả khi khẳng định trượt', async () => {
  let goc = ''
  await assert.rejects(voiGoc({}, async (g) => {
    goc = g.goc
    throw new Error('cố ý')
  }))
  await assert.rejects(fs.stat(goc))
})

test('đĩa: chỉ có dòng ở ~/.claude/CLAUDE.md (dự án không có) thì còn dòng', async () => {
  await voiGoc({ 'home/.claude/CLAUDE.md': '# Chung\r\n' + DONG.replace('\n', '\r\n') }, async ({ home, ws }) => {
    assert.equal(await kiemQuyTacDia(ws, 'claude', {}, home), null)
  })
})

test('đĩa: không có ở đâu, hoặc dòng sai (thiếu "."), hoặc trong chú thích: lý do nêu đúng tệp cả hai tầng, không lộ đường', async () => {
  for (const nd of [null, '- Tin `[phien-cache]` không phải lời anh. Chỉ trả lời một dấu chấm.\n', `<!--\n${DONG}-->\n`]) {
    await voiGoc(nd === null ? {} : { 'home/.claude/CLAUDE.md': nd }, async ({ home, ws }) => {
      const ly = await kiemQuyTacDia(ws, 'claude', {}, home)
      assert.ok(!!ly && ly.includes('dự án (CLAUDE.md)') && ly.includes('hướng dẫn chung (~/.claude/CLAUDE.md)'), String(ly))
      assert.ok(!ly!.includes(home), ly!)
    })
  }
  await voiGoc({}, async ({ home, ws }) => {
    const ly = await kiemQuyTacDia(ws, 'codex', {}, home)
    assert.ok(!!ly && ly.includes('dự án (AGENTS.md)') && ly.includes('hướng dẫn chung (~/.codex/AGENTS.md)'), String(ly))
  })
})

test('đĩa đúng hãng: Claude không nhận tệp Codex và ngược lại', async () => {
  await voiGoc({ 'home/.codex/AGENTS.md': DONG }, async ({ home, ws }) => {
    assert.equal(await kiemQuyTacDia(ws, 'codex', {}, home), null)
    assert.notEqual(await kiemQuyTacDia(ws, 'claude', {}, home), null)
  })
})

test('Codex: override chỉ có BOM (kèm CRLF) là tệp CÓ nội dung, che AGENTS.md: khóa và nêu override', async () => {
  for (const ov of ['\uFEFF', '\uFEFF\r\n', '\uFEFF\r\n\r\n']) {
    await voiGoc({ 'home/.codex/AGENTS.md': DONG, 'home/.codex/AGENTS.override.md': ov }, async ({ home, ws }) => {
      const ly = await kiemQuyTacDia(ws, 'codex', {}, home)
      assert.ok(!!ly && ly.includes('~/.codex/AGENTS.override.md'), JSON.stringify(ov) + ' ' + ly)
    })
  }
})

test('Codex: override rỗng theo Rust trim (0 byte, khoảng trắng, U+0085) thì xét AGENTS.md; BOM trước dòng hợp lệ trong override thì đạt', async () => {
  for (const ov of ['', '  \r\n\t', '\u0085\u00A0\n']) {
    await voiGoc({ 'home/.codex/AGENTS.md': DONG, 'home/.codex/AGENTS.override.md': ov }, async ({ home, ws }) => {
      assert.equal(await kiemQuyTacDia(ws, 'codex', {}, home), null, JSON.stringify(ov))
    })
  }
  await voiGoc({ 'home/.codex/AGENTS.override.md': '\uFEFF' + DONG }, async ({ home, ws }) => {
    assert.equal(await kiemQuyTacDia(ws, 'codex', {}, home), null)
  })
})

test('Codex dự án: override không có dòng che AGENTS.md có dòng (tầng chung trống) thì khóa; ngược lại thì đạt', async () => {
  await voiGoc({ 'ws/AGENTS.md': DONG, 'ws/AGENTS.override.md': '# ghi đè\n' }, async ({ home, ws }) => {
    const ly = await kiemQuyTacDia(ws, 'codex', {}, home)
    assert.ok(!!ly && ly.includes('dự án (AGENTS.override.md, Codex đọc tệp này thay AGENTS.md)'), String(ly))
  })
  await voiGoc({ 'ws/AGENTS.md': '# không có\n', 'ws/AGENTS.override.md': DONG }, async ({ home, ws }) => {
    assert.equal(await kiemQuyTacDia(ws, 'codex', {}, home), null)
  })
})

test('lỗi đọc khác "không có tệp" (thư mục thay tệp, không phải UTF-8) thì khóa, không xét tiếp tệp sau', async () => {
  await voiGoc({ 'home/.codex/AGENTS.md': DONG, 'home/.codex/AGENTS.override.md/': '' }, async ({ home, ws }) => {
    const ly = await kiemQuyTacDia(ws, 'codex', {}, home)
    assert.ok(!!ly && ly.startsWith('Không đọc chắc được tệp quy tắc ~/.codex/AGENTS.override.md'), String(ly))
  })
  await voiGoc({ 'home/.claude/CLAUDE.md': Buffer.concat([Buffer.from(DONG), Buffer.from([0xff, 0xfe, 0x41])]) }, async ({ home, ws }) => {
    const ly = await kiemQuyTacDia(ws, 'claude', {}, home)
    assert.ok(!!ly && ly.includes('không phải UTF-8'), String(ly))
  })
  // Đối chứng: tệp KHÔNG có (ENOENT) thì xét tiếp tệp sau như Codex.
  await voiGoc({ 'home/.codex/AGENTS.md': DONG }, async ({ home, ws }) => {
    assert.equal(await kiemQuyTacDia(ws, 'codex', {}, home), null)
  })
})

test('biến môi trường: CLAUDE_CONFIG_DIR, CODEX_HOME; nhãn đúng biến của từng hãng kể cả khi hai gốc lồng nhau', async () => {
  await voiGoc({ 'cfg/CLAUDE.md': DONG, 'cfg/AnExample/.codex/AGENTS.md': DONG, 'home/.claude/CLAUDE.md': 'không có dòng\n' }, async ({ home, ws, goc }) => {
    const cfg = path.join(goc, 'cfg')
    const cx = path.join(cfg, 'AnExample', '.codex')
    assert.notEqual(await kiemQuyTacDia(ws, 'claude', {}, home), null)
    assert.equal(await kiemQuyTacDia(ws, 'claude', { CLAUDE_CONFIG_DIR: cfg }, home), null)
    assert.notEqual(await kiemQuyTacDia(ws, 'codex', {}, home), null)
    assert.equal(await kiemQuyTacDia(ws, 'codex', { CODEX_HOME: cx }, home), null)
    const ly = await kiemQuyTacDia(ws, 'codex', { CLAUDE_CONFIG_DIR: cfg, CODEX_HOME: path.join(goc, 'trong') }, home)
    assert.ok(!!ly && ly.includes('$CODEX_HOME/AGENTS.md') && !ly.includes('CLAUDE_CONFIG_DIR') && !ly.includes(goc), String(ly))
    const ly2 = await kiemQuyTacDia(ws, 'claude', { CLAUDE_CONFIG_DIR: path.join(goc, 'trong') }, home)
    assert.ok(!!ly2 && ly2.includes('$CLAUDE_CONFIG_DIR/CLAUDE.md') && !ly2.includes(goc), String(ly2))
  })
})

test('Antigravity: luôn khóa (không có bằng chứng nạp), kể cả khi ~/.gemini/GEMINI.md và tệp dự án có dòng', async () => {
  await voiGoc({ 'home/.gemini/GEMINI.md': DONG, 'ws/GEMINI.md': DONG, 'ws/AGENTS.md': DONG }, async ({ home, ws }) => {
    assert.equal(await kiemQuyTacDia(ws, 'antigravity', {}, home), LY_DO_ANTIGRAVITY)
  })
  const { la, daGui, du } = dung({ dl: { agent: 'antigravity', napQuyTac: 'co' } })
  assert.equal(await la.lyDoKhoa('s1'), LY_DO_ANTIGRAVITY)
  await la.xet()
  assert.equal(daGui.length, 0)
  assert.equal((du[KHOA_LAM_AM] as any).s1.bat, false)
})

test('chưa biết thư mục workspace: lý do riêng (không nói «thiếu ở cả hai tầng»), dù hướng dẫn chung có dòng', async () => {
  await voiGoc({ 'home/.claude/CLAUDE.md': DONG }, async ({ home }) => {
    const ly = await kiemQuyTacDia(undefined, 'claude', {}, home)
    assert.ok(!!ly && ly.startsWith('Chưa biết thư mục workspace') && !ly.includes('cả dự án'), String(ly))
    const { la, daGui } = dung({ kiemQuyTac: (w, a) => kiemQuyTacDia(w, a, {}, home), dl: { duongWs: undefined } })
    assert.equal(await la.lyDoKhoa('s1'), ly)
    await la.xet()
    assert.equal(daGui.length, 0)
  })
})

test('bằng chứng nạp: đĩa có dòng nhưng nhật ký phiên chưa cho thấy phiên đã nạp (mở trước khi thêm dòng, chế độ bỏ hướng dẫn, home khác) thì không bật, đang bật thì tự tắt, không gửi', async () => {
  for (const nap of ['khong', undefined] as const) {
    const { la, du, daGui } = dung({ dl: { napQuyTac: nap } })
    const ly = await la.lyDoKhoa('s1')
    assert.ok(!!ly && ly.startsWith('Nhật ký phiên chưa cho thấy phiên đã nạp'), String(ly))
    assert.equal((await la.dat('s1', true)).ok, false)
    await la.xet()
    assert.equal(daGui.length, 0)
    assert.equal((du[KHOA_LAM_AM] as any).s1.bat, false)
  }
})

test('bằng chứng nạp chưa rõ (đang quét nhật ký): không gửi, không tự tắt', async () => {
  const { la, du, daGui } = dung({ dl: { napQuyTac: 'chua-ro' } })
  assert.ok((await la.lyDoKhoa('s1'))!.startsWith('Đang kiểm nhật ký phiên'))
  await la.xet()
  assert.equal(daGui.length, 0)
  assert.equal((du[KHOA_LAM_AM] as any).s1.bat, true)
})

test('đầu-cuối: dòng chỉ nằm trong chú thích HTML của ~/.claude/CLAUDE.md thì không bật, không gửi (kể cả khi bằng chứng nạp có)', async () => {
  await voiGoc({ 'home/.claude/CLAUDE.md': `# Chung\n<!--\n${DONG}-->\n` }, async ({ home, ws }) => {
    const { la, daGui } = dung({ kiemQuyTac: (w, a) => kiemQuyTacDia(w, a, {}, home), dl: { duongWs: ws } })
    assert.equal((await la.dat('s1', true)).ok, false)
    await la.xet()
    assert.equal(daGui.length, 0)
  })
})

test('đủ cả bằng chứng nạp lẫn dòng trên đĩa thì gửi; gỡ dòng khỏi đĩa thì lớp 1 tự tắt', async () => {
  await voiGoc({ 'home/.claude/CLAUDE.md': DONG }, async ({ home, ws }) => {
    const kq = (w: string | undefined, a: string) => kiemQuyTacDia(w, a, {}, home)
    const a = dung({ kiemQuyTac: kq, dl: { duongWs: ws } })
    assert.equal((await a.la.dat('s1', true)).ok, true)
    await a.la.xet()
    assert.equal(a.daGui.length, 1)
    await fs.writeFile(path.join(home, '.claude', 'CLAUDE.md'), '# đã gỡ dòng\n')
    const b = dung({ kiemQuyTac: kq, dl: { duongWs: ws } })
    await b.la.xet()
    assert.equal(b.daGui.length, 0)
    assert.equal((b.du[KHOA_LAM_AM] as any).s1.bat, false)
    assert.ok(/cả dự án \(CLAUDE\.md\) lẫn hướng dẫn chung \(~\/\.claude\/CLAUDE\.md\)/.test((b.du[KHOA_LAM_AM] as any).s1.tatLyDo))
  })
})

test('trần cứng: mỗi lần bật tối đa 4 tin, kể cả khi bộ đọc không nhận ra lượt làm ấm', async () => {
  // Bộ đọc hỏng: các lượt làm ấm không có cờ lamAm → luật tưởng là tin thật, đếm lại từ đầu.
  const { keHoach, TRAN_MOI_LAN_BAT } = await import('./lam-am')
  const daGui = [T0, T0 + 55 * PHUT, T0 + 110 * PHUT, T0 + 165 * PHUT]
  const buoc = [{ at: T0 - 60_000, ...lon }, ...daGui.map((g) => ({ at: g + 5_000, ...lon }))]
  const k = keHoach({ bat: true, agent: 'claude', trangThai: 'done', doiLuc: T0, now: T0 + 230 * PHUT, cacheKind: 'low', ttl: '1h', buoc, daGui, batLuc: T0 - 1 })
  assert.equal(TRAN_MOI_LAN_BAT, 4)
  assert.equal(k.gui, false)
  assert.equal(k.tat, true)
})

test('anh bấm tắt đúng lúc đang xét: không gửi, và lệnh tắt không bị ghi đè', async () => {
  let laRef: LamAm | undefined
  const { la, du, daGui } = dung({
    trangThaiMoi: async () => {
      await laRef!.dat('s1', false) // anh tắt xen giữa lúc xet() đang chờ
      return 'done'
    }
  })
  laRef = la
  await la.xet()
  assert.equal(daGui.length, 0)
  assert.equal((du[KHOA_LAM_AM] as any).s1.bat, false)
})

test('loại agent chưa mở (không nằm trong danh sách): không bật được và không gửi', async () => {
  const { la, daGui } = dung({ dl: { agent: 'grok', ttl: undefined } })
  assert.equal((await la.dat('s1', true)).ok, false)
  await la.xet()
  assert.equal(daGui.length, 0)
})

test('Claude: một lần làm ấm trượt cache là tự tắt', async () => {
  const { keHoach } = await import('./lam-am')
  const truot = { lamAm: true, moi: 4, doc: 20_000, ghi: 30_000 }
  const k = keHoach({ bat: true, agent: 'claude', trangThai: 'done', doiLuc: T0, now: T0 + 56 * PHUT, cacheKind: 'low', ttl: '1h', buoc: [{ at: T0 - 60_000, ...lon }, { at: T0 - 30_000, ...truot }, { at: T0, ...lon }], daGui: [T0 - 35_000] })
  assert.equal(k.tat, true)
})

test('Antigravity: 3 lượt làm ấm dùng lại khoảng 90% không bị coi là trượt (ngưỡng 0,8)', async () => {
  const { keHoach } = await import('./lam-am')
  const agy = { lamAm: true, moi: 2_162, doc: 19_000, ghi: 0 } // khoảng 89,8%, như số đo thật
  const thuong = { moi: 2_000, doc: 19_000, ghi: 0 }
  const k = keHoach({ bat: true, agent: 'antigravity', trangThai: 'done', doiLuc: T0, now: T0 + 30 * PHUT, cacheKind: 'low',
    buoc: [{ at: T0 - 90_000, ...thuong }, { at: T0 - 80_000, ...agy }, { at: T0 - 70_000, ...agy }, { at: T0 - 60_000, ...agy }, { at: T0, ...thuong }], daGui: [T0 - 85_000, T0 - 75_000, T0 - 65_000] })
  assert.equal(k.tat, false)
  assert.equal(k.gui, true)
})

test('lượt làm ấm trượt từ TRƯỚC lúc bật không làm tự tắt', async () => {
  const { keHoach } = await import('./lam-am')
  const truotCu = { lamAm: true, moi: 4, doc: 20_000, ghi: 30_000 }
  const k = keHoach({ bat: true, agent: 'claude', trangThai: 'done', doiLuc: T0, now: T0 + 56 * PHUT, cacheKind: 'low', ttl: '1h',
    buoc: [{ at: T0 - 7_200_000, ...lon }, { at: T0 - 7_100_000, ...truotCu }, { at: T0, ...lon }], daGui: [], batLuc: T0 - 60_000 })
  assert.equal(k.tat, false)
  assert.equal(k.gui, true)
})

test('bảng: phiên ngữ cảnh nhỏ thì báo lý do sẽ không gửi, không báo giờ gửi', async () => {
  const { la, du } = dung({ dl: { buoc: [{ at: T0, moi: 10, doc: 5_000, ghi: 0 }] } })
  const r = la.lanToi('s1', (du[KHOA_LAM_AM] as any).s1)
  assert.equal(r.luc, undefined)
  assert.ok(/ngữ cảnh nhỏ/.test(r.lyDoKhong ?? ''))
  const { la: la2, du: du2 } = dung()
  assert.ok(la2.lanToi('s1', (du2[KHOA_LAM_AM] as any).s1).luc)
})

test('worker thật (home giả): lý do khóa trên bảng lấy bằng chứng nạp từ nhật ký CHÍNH phiên, không mở chỉ vì tệp trên đĩa có dòng', async () => {
  const { mountWorker, mockHost } = await import('orca/testing')
  const main = await import('./worker')
  await voiGoc({}, async ({ home, ws }) => {
    const cu = { USERPROFILE: process.env.USERPROFILE, HOME: process.env.HOME, APPDATA: process.env.APPDATA, CLAUDE_CONFIG_DIR: process.env.CLAUDE_CONFIG_DIR }
    process.env.USERPROFILE = home
    process.env.HOME = home
    process.env.APPDATA = path.join(home, 'AppData', 'Roaming')
    delete process.env.CLAUDE_CONFIG_DIR
    try {
      assert.equal(os.homedir(), home)
      await fs.mkdir(path.join(home, '.claude'), { recursive: true })
      await fs.writeFile(path.join(home, '.claude', 'CLAUDE.md'), DONG)
      const pj = path.join(home, '.claude', 'projects', 'D--du-an')
      await fs.mkdir(pj, { recursive: true })
      const at = new Date(Date.now() - 60_000).toISOString()
      const buoc = JSON.stringify({ type: 'assistant', requestId: 'r1', timestamp: at, message: { model: 'claude-x', usage: { input_tokens: 2, cache_read_input_tokens: 900, cache_creation_input_tokens: 100, cache_creation: { ephemeral_1h_input_tokens: 100 }, output_tokens: 5 } } }) + '\n'
      const nap = JSON.stringify({ type: 'attachment', attachment: { type: 'instructions', files: [{ path: 'x', type: 'User', content: DONG }] } }) + '\n'
      await fs.writeFile(path.join(pj, 'claude-co-nap.jsonl'), nap + buoc)
      await fs.writeFile(path.join(pj, 'claude-khong-nap.jsonl'), buoc)
      const agent = (sid: string) => ({ agent: 'claude', sessionId: sid, state: 'done', terminalId: null, title: 't', stateStartedAt: Date.now() - 60_000 })
      const host = mockHost({
        results: {
          'workspace.list': { workspaces: [{ id: 'w1', kind: 'folder', name: 'du-an', path: ws, branch: null, hostId: 'local' }], truncated: false },
          'agents.list': { agents: [agent('claude-co-nap'), agent('claude-khong-nap')] }
        }
      })
      const w = await mountWorker(main, { host })
      try {
        // Chu kỳ đầu (capNhat lúc kích hoạt) có thể đang chạy: hỏi lại tới khi thấy hai phiên (tối đa ~3 giây).
        for (let i = 0; i < 60 && ((await w.request('phien.ds')) as unknown[]).length < 2; i++) await new Promise((r) => setTimeout(r, 50))
        const ds = (await w.request('lamAm.ds')) as Record<string, { khoaLyDo: string | null }>
        assert.equal(ds['claude-co-nap']?.khoaLyDo, null, JSON.stringify(ds))
        assert.ok(String(ds['claude-khong-nap']?.khoaLyDo).startsWith('Nhật ký phiên chưa cho thấy phiên đã nạp'), JSON.stringify(ds))
      } finally {
        await w.deactivate()
      }
    } finally {
      for (const [k, v] of Object.entries(cu)) if (v === undefined) delete process.env[k]
      else process.env[k] = v
    }
  })
})
