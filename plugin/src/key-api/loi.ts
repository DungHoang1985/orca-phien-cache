// Nhận diện lỗi nhà cung cấp, thời gian nghỉ, Retry-After, ngưỡng 90% (THIET-KE.md §3, §6.6).
// Chép/chỉnh từ FreeLLMAPI (MIT, © 2026 Tashfeen Ahmed):
//   server/src/providers/base.ts@294c23f (parseRetryAfterMs 33–49, findStatedDelayMs/parseStatedRetryMs 51–145),
//   server/src/lib/error-classify.ts@294c23f (isKeyAuthError 402, isDailyQuotaExhaustedError 435, isPaymentRequiredError 658; viết lại phần dò chữ),
//   server/src/lib/fallback-loop.ts@294c23f (cooldownDecisionForError 436–471, viết lại, bỏ nhánh Cloudflare/APINex),
//   server/src/services/ratelimit.ts@294c23f (pacificMidnight 53–61).
// Thân lỗi chỉ dùng trong bộ nhớ để phân loại và đọc số mili giây chờ, rồi bỏ; không lưu, không trả khách.

const MAX_RETRY_AFTER_MS = 24 * 60 * 60 * 1000

export function parseRetryAfterMs(value: string | null | undefined, now = Date.now()): number | undefined {
  if (!value) return undefined
  const trimmed = value.trim()
  return clampRetryMs(/^\d+(?:\.\d+)?$/.test(trimmed) ? Math.round(Number(trimmed) * 1000) : Date.parse(trimmed) - now)
}

const PROTOBUF_DURATION = /^(\d+(?:\.\d+)?)s?$/
const PROSE_RETRY = /(?:try again|retry)\s+(?:in|after)\s+(\d+(?:\.\d+)?\s*[a-z]+(?:\s*\d+(?:\.\d+)?\s*[a-z]+)*)/i
const DURATION_PART = /(\d+(?:\.\d+)?)\s*([a-z]+)/gi
const UNIT_MS: Record<string, number> = {
  ms: 1,
  s: 1000,
  sec: 1000,
  secs: 1000,
  second: 1000,
  seconds: 1000,
  m: 60_000,
  min: 60_000,
  mins: 60_000,
  minute: 60_000,
  minutes: 60_000,
  h: 3_600_000,
  hour: 3_600_000,
  hours: 3_600_000
}

/** Giờ chờ bằng 0 hay đã qua không phải lời hẹn: bỏ, dùng mốc mặc định. */
function clampRetryMs(ms: number): number | undefined {
  if (!Number.isFinite(ms) || ms <= 0) return undefined
  return Math.min(ms, MAX_RETRY_AFTER_MS)
}

/** Giờ chờ nhà nêu trong THÂN lỗi: `retry_after` ở gốc hay trong `error`, `retryDelay` của RetryInfo (Google), rồi câu lỗi
 *  («try again in 1m26s»). Chỉ đọc đúng các chỗ đó, không đi vào trường nhắc lại nội dung. `docCau` = false: lỗi đã có trong
 *  BANG_LOI, câu chữ không được đổi thời gian. */
export function parseStatedRetryMs(body: unknown, docCau = true): number | undefined {
  const { o, e, details } = tachLoi(body)
  for (const node of [e, o, ...details.filter((d) => String(d?.['@type']).endsWith('RetryInfo'))]) {
    if (node === null || typeof node !== 'object') continue
    for (const [key, value] of Object.entries(node)) {
      if (!/^retry[_-]?(?:delay|after(?:[_-]?seconds)?)$/i.test(key)) continue
      const giay = typeof value === 'number' ? value : typeof value === 'string' ? Number(PROTOBUF_DURATION.exec(value.trim())?.[1]) : NaN
      const ms = clampRetryMs(giay * 1000)
      if (ms !== undefined) return ms
    }
  }
  const prose = docCau ? PROSE_RETRY.exec(docLoi(body).cau) : null
  if (prose) {
    let total: number | undefined
    for (const [, amount, unitName] of prose[1].matchAll(DURATION_PART)) {
      const unit = UNIT_MS[unitName.toLowerCase()]
      if (!unit) break
      total = (total ?? 0) + Number(amount) * unit
    }
    if (total !== undefined) return clampRetryMs(total)
  }
  return undefined
}

export const retryAfterSeconds = (ms: number) => Math.max(1, Math.ceil(ms / 1000))

/** Lỗi nhà cung cấp, trong bộ nhớ: mã HTTP + thân lỗi đã hạ chữ thường (không bao giờ lưu). */
export type LoiNha = { status: number; message: string; retryAfterMs?: number; nha?: string }

/** Tách thân lỗi: `o` gốc, `e` phần lỗi (Google bọc trong mảng, Cloudflare để ở `errors[0]`). JSON hỏng hay bị cắt: rỗng. */
function tachLoi(than: unknown): { o: any; e: any; details: any[] } {
  let o: any = than
  if (typeof than === 'string')
    try {
      o = JSON.parse(than)
    } catch {
      if (/^\s*[[{]/.test(than)) o = undefined
    }
  if (Array.isArray(o)) o = o[0]
  const e = o?.error ?? o?.errors?.[0] ?? o
  return { o, e, details: Array.isArray(e?.details) ? e.details : [] }
}

/** Mã và câu nằm ở chỗ quy ước của nhà. Trường khác có thể nhắc lại chữ của người dùng, của model hay của nhà bên dưới (vd
 *  `failed_generation`, `metadata.raw`) nên không đọc. */
function docLoi(than: unknown): { ma: string[]; cau: string } {
  const { o, e, details } = tachLoi(than)
  // Google: `reason` của ErrorInfo, `quotaId` của QuotaFailure (thân đã hạ chữ thường nên là `quotaid`).
  const chiTiet = details.flatMap((d) => [d?.reason, ...(Array.isArray(d?.violations) ? d.violations.map((v: any) => v?.quotaid) : [])])
  return {
    ma: [e, e?.code, e?.type, e?.status, e?.metadata?.limit_source, o?.code, ...chiTiet].filter((x) => typeof x === 'string' || typeof x === 'number').map(String),
    cau: [e, e?.message, o?.message, o?.detail].find((x) => typeof x === 'string') ?? ''
  }
}

/** Một dòng của bảng phân loại. `nha` hay `http` vắng: mọi nhà, mọi mã 4xx. `phamVi`: xem `PhamVi`. `ke`: có thử ứng viên kế
 *  không; vắng thì theo mã HTTP (`choThuTiep`). `ngayUtc`: nghỉ tới nửa đêm UTC, bất kể giờ chờ nhà nêu. */
type DongLoi = { nha?: string; http?: number; ma: string[]; loi: 'nha_402' | 'key_hong' | 'nha_429'; phamVi: PhamVi; ke?: boolean; ngayUtc?: true }
/**
 * Bảng DUY NHẤT đổi mã lỗi có cấu trúc của nhà thành cách nghỉ. Đã khớp một dòng thì phạm vi và thời gian lấy từ dòng đó, câu
 * chữ của nhà không đổi được; dòng khớp đầu tiên thắng, dòng riêng của nhà đứng trước dòng
 * chung. Mã viết chữ thường. Nguồn, tra 22/12/2026:
 * alibabacloud.com/help/en/model-studio/error-code · docs.sambanova.ai (API error codes) · docs.z.ai/api-reference/api-code ·
 * developers.cloudflare.com/workers-ai/platform/errors · openrouter.ai/docs/api-reference/errors (Budget errors).
 */
export const BANG_LOI: DongLoi[] = [
  // Alibaba: nợ tiền trả 400, đổi nhà thì gọi được; `insufficient_quota` là vượt token mỗi giây/phút của một model.
  { nha: 'alibaba', http: 400, ma: ['arrearage'], loi: 'nha_402', phamVi: 'key', ke: true },
  { nha: 'alibaba', http: 429, ma: ['prepaidbilloverdue', 'postpaidbilloverdue', 'budgetlimitexceeded'], loi: 'nha_402', phamVi: 'key' },
  { nha: 'alibaba', http: 403, ma: ['allocationquota.freetieronly'], loi: 'nha_402', phamVi: 'cap' },
  { nha: 'alibaba', http: 429, ma: ['insufficient_quota'], loi: 'nha_429', phamVi: 'capNhom' },
  { nha: 'sambanova', http: 429, ma: ['insufficient_quota'], loi: 'nha_429', phamVi: 'capNhom' },
  // Z.ai 1316/1317: chạm hạn 5 giờ/7 ngày, câu có chữ «Insufficient balance» nhưng tự hết.
  { nha: 'zai', http: 429, ma: ['1113'], loi: 'nha_402', phamVi: 'key' },
  { nha: 'zai', http: 429, ma: ['1316', '1317'], loi: 'nha_429', phamVi: 'capNhom' },
  { nha: 'cloudflare', http: 429, ma: ['3036'], loi: 'nha_429', phamVi: 'nhom', ngayUtc: true },
  { nha: 'cloudflare', http: 403, ma: ['5035'], loi: 'nha_402', phamVi: 'cap' },
  { nha: 'openrouter', http: 403, ma: ['openrouter_key_limit', 'openrouter_workspace_budget', 'openrouter_guardrail_budget'], loi: 'nha_402', phamVi: 'key' },
  // Chung (kiểu OpenAI, one-api, Google `API_KEY_INVALID`).
  { ma: ['insufficient_quota', 'insufficient_user_quota', 'insufficient_balance', 'insufficient_credits', 'payment_required', 'billing_hard_limit_reached'], loi: 'nha_402', phamVi: 'key', ke: true },
  { http: 400, ma: ['api_key_invalid', 'invalid_api_key', 'api_key_expired'], loi: 'key_hong', phamVi: 'key' },
  { http: 403, ma: ['api_key_invalid', 'invalid_api_key', 'api_key_expired'], loi: 'key_hong', phamVi: 'key' }
]
/** 5xx là lỗi phía nhà: không tra bảng. */
export function traBang(err: LoiNha): DongLoi | undefined {
  if (err.status < 400 || err.status >= 500) return undefined
  const { ma } = docLoi(err.message)
  return BANG_LOI.find((d) => (d.nha ?? err.nha) === err.nha && (d.http ?? err.status) === err.status && ma.some((m) => d.ma.includes(m)))
}

export function isKeyAuthError(err: LoiNha): boolean {
  if (err.status === 401) return true
  if (err.status !== 400 && err.status !== 403) return false
  const d = traBang(err)
  if (d) return d.loi === 'key_hong'
  // Không có mã: chỉ nhận câu MỞ ĐẦU bằng lời từ chối key (400: chỉ câu của Google). Chữ nằm giữa câu có thể là trích dẫn của
  // kiểm duyệt («Content flagged: invalid API key»): 403 đó chỉ nghỉ cặp.
  return (err.status === 400 ? /^api key (?:not valid|expired)/ : /^(?:api key (?:not valid|expired)|(?:invalid|incorrect) api key)/).test(docLoi(err.message).cau)
}

const UPGRADE_UPSELL = /\bupgrade to [^.?!]*?\btoday\b/g
export function isDailyQuotaExhaustedError(err: LoiNha): boolean {
  const { ma, cau } = docLoi(err.message)
  if (ma.some((m) => m.includes('perday'))) return true // quotaId của Google
  const msg = [...ma, cau].join(' ').replace(UPGRADE_UPSELL, '')
  if (!/daily|per[ -_]?day|\btoday\b/.test(msg)) return false
  return /allocation|quota|limit|exhaust|used up/.test(msg)
}

const CHU_DOI_TIEN = /payment required|insufficient[ _](?:user )?(?:quota|credit|balance)/
/** Chắc là hết tiền: HTTP 402 hoặc mã trong bảng. Chữ tự do chỉ đủ khi 401 đã từ chối key. */
export function isPaymentRequiredError(err: LoiNha): boolean {
  if (err.status === 402) return true
  const d = traBang(err)
  return d ? d.loi === 'nha_402' && d.phamVi === 'key' : err.status === 401 && CHU_DOI_TIEN.test(docLoi(err.message).cau)
}
/** Gợi ý yếu: 403/429 chỉ có chữ đòi tiền, không có mã → nghỉ riêng cặp key-model. */
const goiYDoiTien = (err: LoiNha) => (err.status === 403 || err.status === 429) && CHU_DOI_TIEN.test(docLoi(err.message).cau)

/** Giờ nửa đêm Pacific kế tiếp (hạn mức ngày của Gemini), có tính giờ mùa hè. */
const pacificDate = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', year: 'numeric', month: 'numeric', day: 'numeric' })
const pacificHour = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', hourCycle: 'h23' })
export function pacificMidnight(now: number, dayOffset = 0): number {
  const parts = pacificDate.formatToParts(now)
  const part = (name: string) => Number(parts.find((p) => p.type === name)!.value)
  const candidate = Date.UTC(part('year'), part('month') - 1, part('day') + dayOffset, 8)
  return candidate - Number(pacificHour.format(candidate)) * 3_600_000
}
export const nuaDemPacificKe = (now: number) => pacificMidnight(now, 1)
export const nuaDemUtcKe = (now: number) => {
  const d = new Date(now)
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1)
}

/** Mã lỗi tự định nghĩa trả khách (§6.4). */
export type MaLoi =
  | 'nha_429'
  | 'nha_402'
  | 'key_hong'
  | 'nha_5xx'
  | 'het_gio'
  | 'chuyen_huong'
  | 'khong_ro_ket_qua'
  | 'het_ngan_sach'
  | 'cong_ban'
  | 'model_khong_ro'
  | 'nha_tra_sai_dinh_dang'
  | 'yeu_cau_sai'
  | 'khach_ngat'
  | 'loi_noi_bo'

/**
 * Phạm vi nghỉ (§6.6; tách lại theo Codex vòng 1, điểm 10):
 * - 'cap': cặp key+model (5xx, model bị cấm, HTTP 402 khi gọi model);
 * - 'key': riêng key đó (lỗi xác thực, hết tiền theo mã lỗi có cấu trúc ngoài HTTP 402) — KHÔNG lan sang key cùng dự án;
 * - 'nhom': hạn mức chung theo dự án (hết ngày, trừ hạn mức Google ghi PerModel); key không gắn dự án thì như 'key';
 * - 'capNhom': 429 theo phút hay hạn mức ngày theo model, tính chung cho các key cùng dự án trên cùng model; không dự án thì như 'cap'.
 */
export type PhamVi = 'cap' | 'key' | 'nhom' | 'capNhom'
/** `luyThua`: lỗi của key (401/402/403) — thời gian nghỉ theo số lần lỗi liên tiếp (`thoiNghiLoiKey`), cổng đếm. */
export type QuyetDinhNghi = { ma: MaLoi; phamVi: PhamVi; denLuc: number; thuTiep: boolean; luyThua?: boolean }

const PHUT = 60_000
/** Nghỉ sau lỗi 401/402/403 (anh Dũng duyệt 19/12/2026): 5 phút, mỗi lần lỗi tiếp nhân đôi, trần 60 phút. */
export const NGHI_LOI_KEY_GOC_MS = 5 * PHUT
export const NGHI_LOI_KEY_TRAN_MS = 60 * PHUT
export const thoiNghiLoiKey = (lan: number) => Math.min(NGHI_LOI_KEY_GOC_MS * 2 ** Math.max(0, lan - 1), NGHI_LOI_KEY_TRAN_MS)

/** Chỉ thử ứng viên khác khi đã nhận mã HTTP 401/402/403/429/5xx (điểm 11): 400/404/413… là lỗi của yêu cầu,
 *  gửi lại lịch sử sang key/nhà khác cũng hỏng như vậy. Ngoại lệ ghi ở cột `ke` của BANG_LOI. */
export const choThuTiep = (status: number) => status === 401 || status === 402 || status === 403 || status === 429 || (status >= 500 && status <= 599)

/** Model bị cấm với key này (403 không phải key hỏng). */
export const isModelForbidden = (err: LoiNha) => err.status === 403 && !isKeyAuthError(err)

/**
 * Quyết định nghỉ theo lỗi có mã HTTP rõ ràng. `thuTiep`: có được thử ứng viên khác trong lượt không.
 * Lỗi 4xx khác (400, 404, 413…), không có trong bảng, là lỗi của yêu cầu, không thử tiếp, không nghỉ.
 */
export function quyetDinhNghi(err: LoiNha, now: number, ngayPacific: boolean): QuyetDinhNghi | null {
  const d = traBang(err)
  const loiKey = { denLuc: now + NGHI_LOI_KEY_GOC_MS, thuTiep: d?.ke ?? choThuTiep(err.status), luyThua: true }
  if (err.status === 402) return { ma: 'nha_402', phamVi: 'cap', ...loiKey }
  if (d && d.loi !== 'nha_429') return { ma: d.loi, phamVi: d.phamVi, ...loiKey }
  if (!d) {
    if (isPaymentRequiredError(err)) return { ma: 'nha_402', phamVi: 'key', ...loiKey }
    if (isKeyAuthError(err)) return { ma: 'key_hong', phamVi: 'key', ...loiKey }
    if (goiYDoiTien(err)) return { ma: 'nha_402', phamVi: 'cap', ...loiKey }
    if (isModelForbidden(err)) return { ma: 'key_hong', phamVi: 'cap', ...loiKey }
  }
  if (err.status === 429) {
    if (d?.ngayUtc) return { ma: 'nha_429', phamVi: d.phamVi, denLuc: nuaDemUtcKe(now), thuTiep: true }
    if (!d && isDailyQuotaExhaustedError(err)) {
      // Google: mọi hạn mức ngày đã chạm đều ghi PerModel thì model khác vẫn gọi được.
      const ngay = docLoi(err.message).ma.filter((m) => m.includes('perday'))
      const phamVi = ngay.length && ngay.every((m) => m.includes('permodel')) ? 'capNhom' : 'nhom'
      const den = ngayPacific ? Math.max(nuaDemPacificKe(now), now + (err.retryAfterMs ?? 0)) : now + (err.retryAfterMs ?? nuaDemUtcKe(now) - now)
      return { ma: 'nha_429', phamVi, denLuc: den, thuTiep: true }
    }
    return { ma: 'nha_429', phamVi: d?.phamVi ?? 'capNhom', denLuc: now + (err.retryAfterMs ?? PHUT), thuTiep: true }
  }
  if (err.status >= 500) return { ma: 'nha_5xx', phamVi: 'cap', denLuc: now + 30_000, thuTiep: true }
  return null
}

// ---------- hạn mức đo được, ngưỡng 90% ----------

/** Chỉ nhận số nguyên không âm `/^\d{1,12}$/`; giá trị khác bỏ qua (không lưu chuỗi thô). */
export function soNguyen(v: string | null | undefined): number | undefined {
  if (typeof v !== 'string') return undefined
  const t = v.trim()
  return /^\d{1,12}$/.test(t) ? Number(t) : undefined
}

/**
 * Giờ đặt lại dạng thời lượng của Groq/OpenAI: `2m59.56s`, `7.66s`, `1h2m3s`, `250ms`, `1d2h`, `6m0s`.
 * Trả mili giây (làm tròn lên); null nếu không đúng dạng (rỗng, đơn vị lạ/lặp/sai thứ tự, số âm, thừa chữ).
 * Chuỗi chỉ có số thuần (`60`, `1.5`) coi là giây. Số lớn quá 1e7 giây (~115 ngày) coi là không hợp lệ.
 */
export function docThoiLuong(v: string | null | undefined): number | null {
  if (typeof v !== 'string') return null
  const t = v.trim().toLowerCase()
  if (!t || t.length > 40) return null
  if (/^\d{1,9}(\.\d{1,9})?$/.test(t)) return Math.ceil(Number(t) * 1000)
  const m = /^(?:(\d{1,6}(?:\.\d{1,9})?)d)?(?:(\d{1,6}(?:\.\d{1,9})?)h)?(?:(\d{1,9}(?:\.\d{1,9})?)m(?!s))?(?:(\d{1,9}(?:\.\d{1,9})?)s)?(?:(\d{1,12}(?:\.\d{1,9})?)ms)?$/.exec(t)
  if (!m) return null
  const [d, h, mi, s, ms] = m.slice(1).map((x) => (x === undefined ? 0 : Number(x)))
  const tong = ((d * 24 + h) * 60 + mi) * 60_000 + s * 1000 + ms
  return Number.isFinite(tong) && tong <= 1e10 ? Math.ceil(tong) : null
}

export type CuaSo = { ten: string; limit: number; remaining: number; datLaiLuc: number }

/**
 * Đọc header hạn mức `x-ratelimit-limit-<ten>` / `x-ratelimit-remaining-<ten>` / `x-ratelimit-reset-<ten>`
 * (và dạng không hậu tố của OpenRouter). Giờ đặt lại: số nguyên giây, mốc giây/mili giây, hoặc thời lượng `XhYmZ.Ws`/`…ms` (`docThoiLuong`); không đọc
 * được thì tới hết cửa sổ mặc định 60 giây (cửa sổ `…day…` thì tới nửa đêm UTC).
 */
export function docHanMuc(get: (ten: string) => string | null, now: number): CuaSo[] {
  const ra: CuaSo[] = []
  for (const ten of ['', 'requests', 'tokens', 'requests-day', 'tokens-day', 'requests-minute', 'tokens-minute']) {
    const h = ten ? `-${ten}` : ''
    const limit = soNguyen(get(`x-ratelimit-limit${h}`))
    const remaining = soNguyen(get(`x-ratelimit-remaining${h}`))
    if (limit === undefined || remaining === undefined || limit === 0) continue
    const tho = get(`x-ratelimit-reset${h}`)
    const r = soNguyen(tho)
    let dat: number
    if (r !== undefined) {
      if (r > 1e12) dat = r
      else if (r > 1e9) dat = r * 1000
      else dat = now + r * 1000
    } else {
      const ms = docThoiLuong(tho)
      dat = ms !== null ? now + ms : ten.includes('day') ? nuaDemUtcKe(now) : now + PHUT
    }
    ra.push({ ten: ten || 'chung', limit, remaining: Math.min(remaining, limit), datLaiLuc: dat })
  }
  return ra
}

/** Đã dùng ≥ 90% ở cửa sổ này (ranh giới remaining = 10% là ĐÃ chạm). */
export const cham90 = (c: { limit: number; remaining: number }) => c.limit > 0 && (c.limit - c.remaining) * 10 >= c.limit * 9

/** Phần trăm đã dùng lớn nhất qua các cửa sổ (làm tròn xuống). */
export const phanTramDung = (cs: { limit: number; remaining: number }[]) =>
  cs.length ? Math.max(...cs.map((c) => Math.floor(((c.limit - c.remaining) * 100) / c.limit))) : null
