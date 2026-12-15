// Chép từ phien-cache 0.6.0 (types/index.d.ts) ngày 15/12/2026, bỏ phần khai báo riêng của app Claude desktop.
// Đây là "View" mà lõi tính toán làm việc; src/core/tu-phien.ts dựng nó từ dạng chung Phien.
export type Mode = '5m' | '1h'

export type Tab = 'steps' | 'turns' | 'tools'

/** Biểu đồ theo bước đang xem. */
export type Chart = 'cost' | 'ctx'

export type Step = {
  /** Số thứ tự bước trong cả phiên (vắng ở dữ liệu cũ): danh sách chỉ giữ 200 bước cuối. */
  n?: number
  at: number
  turn: number
  input: number
  read: number
  write: number
  output: number
  ms: number
  tools: string[]
  /** Model trả lời bước này (vắng ở dữ liệu cũ): để đơn giá chỉ suy từ các bước cùng model. */
  model?: string
  /** Chi phí ước tính của bước, USD, theo số engine cộng dồn. */
  usd?: number
}

export type Prompt = { n: number; at: number; text: string }

export type Ping = { at: number; isManual: boolean; isOk: boolean; read: number; write: number; note: string }

/** Kết quả tự kiểm: lần làm ấm gần nhất có giữ được cache không. */
export type Proof = { at: number; isOk: boolean; read: number; write: number; ttl: '5m' | '1h' }

export type Cache = { ttl: '5m' | '1h'; expiresAt?: number; recacheTokens?: number }

export type Part = { name: string; tokens: number }

export type View = {
  isOn: boolean
  mode: Mode
  max5m: number
  max1h: number
  minCtx: number
  now: number
  lastRealAt?: number
  lastPingAt?: number
  lastTryAt?: number
  /** Tổng token đầu vào của tin thật gần nhất: mốc để biết còn đọc lại được hội thoại không. */
  lastSize?: number
  fails: number
  inFlightUntil?: number
  isPaused: boolean
  ctxTokens?: number
  ctxPercent?: number
  ctxWindow?: number
  parts: Part[]
  cache?: Cache
  limits: { kind: string; percentUsed: number; resetsAt?: string }[]
  usd?: number
  model: string
  sessionId: string
  tab: Tab
  /** Trang đang xem của khung "Hoạt động", 0 là mới nhất. Vắng (dữ liệu cũ) thì là 0. */
  page?: number
  /** Vắng (dữ liệu lưu từ bản cũ) thì là 'cost'. */
  chart?: Chart
  prompts: Prompt[]
  steps: Step[]
  tools: Record<string, number>
  pings: Ping[]
  proof?: Proof
  /** Khung hẹp (nằm trên ô nhập): có đang mở xem đầy đủ không. */
  isExpanded: boolean
  isNaming: boolean
  nameNote: string
}
