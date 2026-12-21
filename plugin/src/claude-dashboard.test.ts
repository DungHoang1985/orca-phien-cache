// Phép kiểm Item 50 (học uppinote20/claude-dashboard, MIT):
// 1. prompt_cache.expires_at hẹn làm ấm cache đúng giờ (docClaude, tuPhien, expiry, keHoach, lanToi);
// 2. mẫu số % ngữ cảnh theo ngưỡng auto-compact (resolveContextBasis, parseWindowSize, compactWindowFromSettings, TheoDoi);
// 3. hạn mức Codex đọc cục bộ an toàn từ nhật ký token_count.rate_limits và hiện trên bảng;
// 4. kiểm tĩnh chống bê `codex exec '1+1='`, token qua curl, và ghi công MIT.
import { promises as fs, readdirSync, readFileSync } from 'node:fs'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, type TestContext } from 'node:test'
import { afterEach, assert, mockHost, mount, type TestPanel } from 'orca/testing'
import { docClaude } from './adapters/claude'
import { docCodex, type NhoCodex } from './adapters/codex'
import {
  compactWindowFromSettings,
  cuaSoNguCanh,
  docHanPromptCache,
  normalizeModelId,
  parseWindowSize,
  resolveContextBasis
} from './claude-dashboard'
import { expiry } from './core/logic'
import { tuPhien } from './core/tu-phien'
import { keHoach, PHUT, TRUOC_HAN } from './lam-am'
import { LamAm } from './lam-am-chay'
import * as panelModule from './panel'
import { TheoDoi, type DongTom, type HostGoi } from './theo-doi'
import { thuMucTam } from './thu-muc-tam'

let panel: TestPanel | undefined
afterEach(() => {
  panel?.unmount()
  panel = undefined
})

const T0 = Date.parse('2026-12-21T06:00:00Z')
const j = (o: unknown) => JSON.stringify(o) + '\n'

// ---------- 1. resolveContextBasis & ngưỡng nén auto-compact ----------

test('Item 50: resolveContextBasis chọn đúng cửa sổ auto-compact (400K/200K/cấu hình/suy ra) thay vì cửa sổ 1M đầy đủ', () => {
  // Ca thật từ claude-dashboard issue #120/#133: 306K ở 77% trên cửa sổ 1M → mẫu số thật là 400K.
  assert.equal(resolveContextBasis(306_000, 77, 1_000_000), 400_000)
  // 150K ở 75% trên cửa sổ 1M → 200K.
  assert.equal(resolveContextBasis(150_000, 75, 1_000_000), 200_000)
  // Cửa sổ đã cấu hình (500K) được ưu tiên khi khớp % (8K ở 2% vs 500K không bị 400K cướp).
  assert.equal(resolveContextBasis(8_000, 2, 1_000_000, 500_000), 500_000)
  // Tự suy ngưỡng tùy chỉnh (vd --autocompact 300k: 210K ở 70%).
  assert.equal(resolveContextBasis(210_000, 70, 1_000_000), 300_000)
  // Không có % hoặc số không hợp lệ → giữ cửa sổ đầy đủ.
  assert.equal(resolveContextBasis(200_000, null, 1_000_000), 1_000_000)
  // % vô lý suy ra dưới 100K → giữ cửa sổ đầy đủ.
  assert.equal(resolveContextBasis(10_000, 50, 1_000_000), 1_000_000)
})

test('Item 50: parseWindowSize & compactWindowFromSettings đúng thứ tự ưu tiên env > modelSettings > autoCompactWindow', () => {
  assert.equal(parseWindowSize(400_000), 400_000)
  assert.equal(parseWindowSize('500k'), 500_000)
  assert.equal(parseWindowSize('1M'), 1_000_000)
  assert.equal(parseWindowSize('0'), undefined)
  assert.equal(parseWindowSize('abc'), undefined)
  assert.equal(normalizeModelId('Claude-Opus-5-5-20261201[1m]'), 'claude-opus-5-5')

  const settings = {
    autoCompactWindow: 200_000,
    modelSettings: {
      'claude-opus-5-5': { autoCompactWindow: '400k' }
    }
  }
  assert.equal(compactWindowFromSettings(settings, 'claude-opus-5-5-20261201', '350k'), 350_000)
  assert.equal(compactWindowFromSettings(settings, 'claude-opus-5-5-20261201'), 400_000)
  assert.equal(compactWindowFromSettings(settings, 'claude-haiku-5-5'), 200_000)
  assert.equal(cuaSoNguCanh(210_000, undefined, 400_000), 400_000)
  assert.equal(cuaSoNguCanh(210_000, 1_000_000, 400_000), 400_000)
})

test('Item 50: TheoDoi đọc ~/.claude/settings.json để tính đúng cuaSo và mucNguCanh theo ngưỡng auto-compact', async (ctx: TestContext) => {
  const base = thuMucTam(ctx, 'i50-ctx-')
  const goc = { home: path.join(base, 'home'), appData: path.join(base, 'appdata') }
  await fs.mkdir(path.join(goc.home, '.claude', 'projects', 'D--du-an'), { recursive: true })
  await fs.writeFile(
    path.join(goc.home, '.claude', 'settings.json'),
    JSON.stringify({ modelSettings: { 'claude-opus-5-5': { autoCompactWindow: 400_000 } } })
  )
  // Ngữ cảnh 210K: dưới 250K tuyệt đối, nhưng 210K / 400K = 52,5% >= 50% → mucNguCanh phải lên 1 (nên /compact).
  await fs.writeFile(
    path.join(goc.home, '.claude', 'projects', 'D--du-an', 's-ctx.jsonl'),
    j({
      type: 'assistant',
      requestId: 'r1',
      timestamp: new Date(T0 - 5 * PHUT).toISOString(),
      message: {
        model: 'claude-opus-5-5',
        usage: { input_tokens: 10_000, cache_read_input_tokens: 200_000, cache_creation_input_tokens: 0, cache_creation: { ephemeral_1h_input_tokens: 1 }, output_tokens: 10 }
      }
    })
  )
  const host: HostGoi = {
    async call(m: string) {
      if (m === 'workspace.list') return { workspaces: [{ id: 'w1', name: 'du-an', hostId: 'local' }], truncated: false }
      return { agents: [{ agent: 'claude', sessionId: 's-ctx', state: 'waiting', terminalId: null, stateStartedAt: T0 }] }
    }
  }
  const cuEnv = process.env.CLAUDE_CODE_AUTO_COMPACT_WINDOW
  delete process.env.CLAUDE_CODE_AUTO_COMPACT_WINDOW
  ctx.after(() => {
    if (cuEnv !== undefined) process.env.CLAUDE_CODE_AUTO_COMPACT_WINDOW = cuEnv
  })
  const td = new TheoDoi(host, goc, () => T0)
  await td.lamMoi()
  const d = td.tom()[0]
  assert.equal(d.cuaSo, 400_000)
  assert.equal(d.mucNguCanh, 1)
})

// ---------- 2. prompt_cache.expires_at hẹn làm ấm đúng giờ ----------

test('Item 50: docHanPromptCache, docClaude, tuPhien và expiry dùng chính xác prompt_cache.expires_at', () => {
  const hetMs = T0 + 42 * PHUT
  const hetSec = Math.floor(hetMs / 1000)
  assert.equal(docHanPromptCache(hetSec), hetMs)
  assert.equal(docHanPromptCache(hetMs), hetMs)
  assert.equal(docHanPromptCache(new Date(hetMs).toISOString()), hetMs)
  assert.equal(docHanPromptCache(0), undefined)
  assert.equal(docHanPromptCache(-10), undefined)

  const kq = docClaude(
    j({
      type: 'assistant',
      requestId: 'r1',
      timestamp: new Date(T0).toISOString(),
      prompt_cache: { warm: true, expires_at: hetSec },
      message: {
        model: 'claude-opus-5-5',
        usage: { input_tokens: 100, cache_read_input_tokens: 30_000, cache_creation_input_tokens: 500, cache_creation: { ephemeral_1h_input_tokens: 500 }, output_tokens: 20 }
      }
    })
  )
  assert.equal(kq.buoc.length, 1)
  assert.equal(kq.buoc[0].hetCacheLuc, hetMs)
  const v = tuPhien({ agent: 'claude', sessionId: 's1', hanCache: 'chac', buoc: kq.buoc }, T0 + 10 * PHUT)
  assert.equal(v.cache?.expiresAt, hetMs)
  // expiry phải trả đúng expires_at (T0 + 42m), KHÔNG phải đoán T0 + 60m.
  assert.equal(expiry(v), hetMs)
})

test('Item 50: keHoach và LamAm.lanToi hẹn làm ấm đúng trước hạn prompt_cache.expires_at (2 phút), không gửi sau khi quá hạn', () => {
  const het = T0 + 42 * PHUT // sớm hơn mốc đoán 55 phút của Claude 1h
  const buoc = [{ at: T0, moi: 500, doc: 30_000, ghi: 0, model: 'claude-opus-5-5' }]
  const goc = { bat: true, agent: 'claude', trangThai: 'done' as const, doiLuc: T0, cacheKind: 'warm', ttl: '1h' as const, hetCacheLuc: het, buoc, daGui: [] as number[] }
  // Còn 5 phút tới hạn (trước mốc het - TRUOC_HAN = T0 + 40m): chưa gửi.
  const som = keHoach({ ...goc, now: het - 5 * PHUT })
  assert.equal(som.gui, false)
  // Đúng mốc het - TRUOC_HAN (T0 + 40m): gửi ngay (dù chưa tới phút 55 đoán mò).
  const dungGio = keHoach({ ...goc, now: het - TRUOC_HAN })
  assert.equal(dungGio.gui, true)
  // Đã quá hạn expires_at: tuyệt đối không gửi.
  const quaHan = keHoach({ ...goc, now: het })
  assert.equal(quaHan.gui, false)

  const la = new LamAm({
    mo: true,
    now: () => T0 + 10 * PHUT,
    kho: { get: async () => null, set: async () => {} },
    duLieu: () => ({ agent: 'claude', trangThai: 'done', doiLuc: T0, workspaceId: 'w1', tenWs: 'ws', buoc, cacheKind: 'warm', ttl: '1h', hetCacheLuc: het }),
    danhBa: async () => [],
    xemChat: async () => null,
    gui: async () => ({ ok: true }),
    hen: () => {},
    log: () => {}
  })
  const lt = la.lanToi('s1', { bat: true, daGui: [] })
  assert.equal(lt.luc, het - TRUOC_HAN)
})

// ---------- 3. Hạn mức Codex cục bộ (an toàn, không gọi mạng/codex exec) ----------

test('Item 50: docCodex đọc hạn mức Codex cục bộ từ token_count.rate_limits và bảng hiện đúng', async () => {
  const nho: NhoCodex = {}
  const reset5h = Math.floor((T0 + 120 * PHUT) / 1000)
  const reset7d = Math.floor((T0 + 3 * 24 * 60 * PHUT) / 1000)
  const dong1 = j({
    type: 'event_msg',
    timestamp: new Date(T0).toISOString(),
    payload: {
      type: 'token_count',
      info: {
        total_token_usage: { total_tokens: 1000 },
        last_token_usage: { input_tokens: 800, cached_input_tokens: 600, output_tokens: 200 },
        model_context_window: 258_400
      },
      rate_limits: {
        limit_id: 'codex',
        plan_type: 'plus',
        primary: { used_percent: 46.4, window_minutes: 300, resets_at: reset5h },
        secondary: { used_percent: 82.0, window_minutes: 10080, resets_at: reset7d }
      }
    }
  })
  const kq1 = docCodex(dong1, nho)
  assert.deepEqual(kq1.hanMucCodex, {
    goi: 'plus',
    chinh: { daDung: 46, phut: 300, datLaiLuc: reset5h * 1000 },
    phu: { daDung: 82, phut: 10080, datLaiLuc: reset7d * 1000 },
    luc: T0
  })
  // Lần đọc kế tiếp không có rate_limits: vẫn giữ bản đã nhớ trong nho.
  const kq2 = docCodex(j({ type: 'turn_context', timestamp: new Date(T0 + 1000).toISOString(), payload: { model: 'gpt-6-luna' } }), nho)
  assert.equal(kq2.hanMucCodex?.chinh?.daDung, 46)

  // Bảng hiện huy hiệu hạn mức (warning vì 82% >= 80%) và % ngữ cảnh.
  const row: DongTom = {
    agent: 'codex',
    sessionId: 'c1',
    workspace: 'orca',
    trangThai: 'waiting',
    tinhTrang: 'theo-doi',
    soBuoc: 2,
    nguCanh: 129_200,
    cuaSo: 258_400,
    mucNguCanh: 1,
    hanMucCodex: kq1.hanMucCodex
  }
  const hmNhan = panelModule.nhanHanMucCodex(row.hanMucCodex)
  assert.deepEqual(hmNhan, { chu: 'hạn mức 5h 46% · 7d 82%', tone: 'warning' })
  assert.equal(panelModule.nhanHanMucCodex({ chinh: { daDung: 96, phut: 300 } })?.tone, 'danger')
  panel = await mount(panelModule, { host: mockHost({ requests: { 'phien.ds': [row] } }) })
  const s = JSON.stringify(panel.tree())
  assert.ok(s.includes('hạn mức 5h 46% · 7d 82%'), 'bảng không hiện hạn mức Codex')
  assert.ok(s.includes('(50%)'), 'bảng không hiện % ngữ cảnh')
})

// ---------- 4. Kiểm tĩnh bảo mật & ghi công MIT ----------

test('Item 50 (bảo mật & giấy phép): cấm codex exec 1+1=, cấm curl mang token, cấm đọc auth.json/wham; có ghi công MIT claude-dashboard', () => {
  const src = path.dirname(fileURLToPath(import.meta.url))
  const pluginDir = path.dirname(src)
  const quet = (dir: string): string[] => {
    const out: string[] = []
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name)
      if (e.isDirectory()) out.push(...quet(p))
      else if (/\.tsx?$/.test(e.name) && !/\.(test|check)\.tsx?$/.test(e.name)) out.push(p)
    }
    return out
  }
  const viPham: string[] = []
  for (const p of quet(src)) {
    const ma = readFileSync(p, 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1')
    const ten = path.relative(src, p)
    if (/codex['"`\s,\[\]]+exec['"`\s,\[\]]+1\+1=/i.test(ma)) viPham.push(`${ten}: gọi codex exec 1+1=`)
    if (/\bcurl\b[\s\S]{0,120}(?:authorization|bearer|access_token)/i.test(ma)) viPham.push(`${ten}: truyền token qua curl`)
    if (/wham\/usage|\.codex['"`\\/,\s]+auth\.json/i.test(ma)) viPham.push(`${ten}: đọc auth.json / gọi wham/usage`)
  }
  assert.deepEqual(viPham, [])

  const notices = readFileSync(path.join(pluginDir, 'THIRD_PARTY_NOTICES.md'), 'utf8')
  assert.ok(notices.includes('uppinote20/claude-dashboard'), 'THIRD_PARTY_NOTICES.md thiếu nguồn claude-dashboard')
  assert.ok(notices.includes('7ea5cbd5f2970fa7efc2261c5aa091a19a2cf3d9'), 'THIRD_PARTY_NOTICES.md thiếu commit SHA claude-dashboard')
  assert.ok(notices.includes('Copyright (c) 2026 uppinote'), 'THIRD_PARTY_NOTICES.md thiếu bản quyền MIT claude-dashboard')
})
