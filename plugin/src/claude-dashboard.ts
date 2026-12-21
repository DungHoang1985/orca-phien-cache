// Chép/chỉnh từ claude-dashboard (MIT, © 2026 uppinote), commit 7ea5cbd5f2970fa7efc2261c5aa091a19a2cf3d9
// (https://github.com/uppinote20/claude-dashboard):
// - scripts/utils/compact-window.ts: parseWindowSize, getConfiguredCompactWindow (thuần trên settings + env)
// - scripts/widgets/context.ts: resolveContextBasis (mẫu số % ngữ cảnh theo ngưỡng auto-compact)
// - scripts/widgets/prompt-cache.ts: đọc prompt_cache.expires_at (giây Unix → ms)
// KHÔNG bê `codex exec '1+1='`, KHÔNG gọi mạng bằng `curl` truyền token qua tham số dòng lệnh.

/** Ngưỡng auto-compact mặc định của Claude Code: 400K trên model 1M và 200K. */
export const DEFAULT_COMPACT_WINDOWS = [400_000, 200_000] as const
/** Ngưỡng nhỏ nhất Claude Code chấp nhận cho auto-compact. */
export const MIN_COMPACT_WINDOW = 100_000

/** Chuẩn hóa tên model để đối chiếu khóa trong `modelSettings` (bỏ hậu tố ngày và [1m]). */
export function normalizeModelId(id: string): string {
  return id
    .trim()
    .toLowerCase()
    .replace(/\[1m\]$/i, '')
    .replace(/-\d{8}$/, '')
}

/** Đọc cỡ cửa sổ từ cấu hình: số token (`200000`) hoặc chuỗi có hậu tố `k`/`M` (`500k`, `1M`). */
export function parseWindowSize(value: unknown): number | undefined {
  let size = typeof value === 'number' ? value : Number.NaN
  const match = typeof value === 'string' ? /^\s*(\d+(?:\.\d+)?)\s*([km]?)\s*$/i.exec(value) : null
  if (match) size = Number(match[1]) * ({ k: 1_000, m: 1_000_000 }[match[2].toLowerCase()] ?? 1)
  return Number.isFinite(size) && size > 0 ? Math.round(size) : undefined
}

/**
 * Đọc ngưỡng auto-compact theo đúng thứ tự ưu tiên của Claude Code:
 * 1) biến môi trường `CLAUDE_CODE_AUTO_COMPACT_WINDOW`,
 * 2) `settings.modelSettings[modelId].autoCompactWindow`,
 * 3) `settings.autoCompactWindow`.
 */
export function compactWindowFromSettings(settings: unknown, modelId: string, envWindow?: string): number | undefined {
  const fromEnv = parseWindowSize(envWindow)
  if (fromEnv) return fromEnv
  if (!settings || typeof settings !== 'object') return undefined
  const s = settings as Record<string, unknown>
  const { modelSettings } = s
  if (modelSettings && typeof modelSettings === 'object' && modelId) {
    const wanted = normalizeModelId(modelId)
    for (const [key, perModel] of Object.entries(modelSettings as Record<string, unknown>)) {
      if (normalizeModelId(key) !== wanted || !perModel || typeof perModel !== 'object') continue
      const size = parseWindowSize((perModel as Record<string, unknown>).autoCompactWindow)
      if (size) return size
    }
  }
  return parseWindowSize(s.autoCompactWindow)
}

/**
 * Mẫu số thật mà `used_percentage` đang đo trên đó (từ Claude Code 2.1.336 là cửa sổ auto-compact,
 * không phải cửa sổ đầy đủ của model; chỉ dùng cửa sổ đầy đủ khi tắt auto-compact).
 */
export function resolveContextBasis(
  tokens: number,
  percent: number | null | undefined,
  windowSize: number,
  configuredWindow?: number
): number {
  if (typeof percent !== 'number' || !Number.isFinite(percent) || percent <= 0 || tokens <= 0) return windowSize

  const distance = (size: number) => Math.abs((tokens * 100) / size - percent)
  const fits = (size: number) => {
    const exact = (tokens * 100) / size
    return exact >= percent - 0.5 && exact < percent + 1
  }
  if (configuredWindow && configuredWindow <= windowSize && fits(configuredWindow)) {
    return configuredWindow
  }
  const matched = [windowSize, ...DEFAULT_COMPACT_WINDOWS]
    .filter((size) => size <= windowSize && fits(size))
    .sort((a, b) => distance(a) - distance(b))[0]
  if (matched) return matched

  const derived = Math.round((tokens * 100) / percent / 10_000) * 10_000
  return derived < MIN_COMPACT_WINDOW ? windowSize : Math.min(derived, windowSize)
}

/**
 * Tính cửa sổ ngữ cảnh hiệu lực (mẫu số % ngữ cảnh):
 * - Có đủ `windowSize` và `percent`: dùng `resolveContextBasis`.
 * - Có `configuredWindow` (ngưỡng auto-compact trong settings/env): giới hạn mẫu số không vượt ngưỡng nén.
 * - Nhật ký không ghi `windowSize` (như Claude JSONL) nhưng có `configuredWindow`: dùng `configuredWindow`.
 */
export function cuaSoNguCanh(
  tokens: number,
  windowSize: number | undefined,
  configuredWindow?: number,
  percent?: number | null
): number | undefined {
  if (windowSize && windowSize > 0) {
    if (typeof percent === 'number' && Number.isFinite(percent) && percent > 0 && tokens > 0) {
      return resolveContextBasis(tokens, percent, windowSize, configuredWindow)
    }
    if (configuredWindow && configuredWindow >= MIN_COMPACT_WINDOW) {
      return Math.min(configuredWindow, windowSize)
    }
    return windowSize
  }
  if (configuredWindow && configuredWindow >= MIN_COMPACT_WINDOW) return configuredWindow
  return undefined
}

/**
 * Đọc `prompt_cache.expires_at` sang mili-giây Unix:
 * - số giây Unix dương (dạng chuẩn của Claude Code statusline): nhân 1000;
 * - số mili-giây Unix dương (≥ 1e12): giữ nguyên;
 * - chuỗi ISO hợp lệ: `Date.parse`.
 */
export function docHanPromptCache(raw: unknown): number | undefined {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return raw >= 1e12 ? Math.round(raw) : Math.round(raw * 1000)
  }
  if (typeof raw === 'string' && raw.trim()) {
    const t = Date.parse(raw)
    if (Number.isFinite(t) && t > 0) return t
  }
  return undefined
}
