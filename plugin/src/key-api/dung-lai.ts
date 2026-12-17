// Dựng lại phản hồi thành công theo danh sách trắng (THIET-KE.md §6.4, NẶNG 2). Cả không stream lẫn SSE
// đi qua CÙNG một hàm `dungLai(obj, cheDo)`: dựng đối tượng MỚI, kiểm kiểu từng trường con, trường lạ
// ở mọi tầng bị bỏ. `id` và `model` do cổng đặt; `usage` chỉ ba số nguyên 0–10⁹.
// Lớp che MẢNH ≥ 8 ký tự, không phân biệt hoa thường, chạy trên `content`, `arguments`, `tool_calls[].id`, tên hàm
// (luồng: giữ 7 ký tự cuối và 7 ký tự ngữ cảnh giữa các sự kiện; NGUYEN-NHAN-GOC.md §3 mục 7).
import { BoChe, CheLuong } from './che'

export class LoiDinhDang extends Error {
  constructor() {
    super('nha_tra_sai_dinh_dang')
  }
}

const FINISH = new Set(['stop', 'length', 'tool_calls', 'content_filter'])
const MAU_TEN_HAM = /^[A-Za-z0-9_.-]{1,64}$/
const MAU_ID_CONG_CU = /^[A-Za-z0-9_-]{1,64}$/
const SO_TOI_DA = 1_000_000_000

const laObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
const soNguyenTrong = (x: unknown, min: number, max: number): x is number => typeof x === 'number' && Number.isInteger(x) && x >= min && x <= max

export type CheDo = 'day-du' | 'chunk'

function hex16(): string {
  const b = new Uint8Array(8)
  crypto.getRandomValues(b)
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
}

/** Trạng thái của một lượt (một yêu cầu khách): id cổng, bảng ánh xạ id công cụ, bộ che luồng. */
export class DungLuot {
  readonly id = `pc-${hex16()}`
  private idCongCu = new Map<string, string>()
  private luong = new Map<string, CheLuong>()
  /** Tên hàm và id công cụ đã nhận theo từng (lựa chọn, công cụ) trong luồng: khách ghép các mảnh lại, nên
   *  kiểm mảnh bí mật trên chuỗi ĐÃ GHÉP (phản biện lần 2 sau lần 5, NẶNG 1). */
  private gop = new Map<string, string>()
  private kiemGop(k: string, phan: string, cheDo: CheDo): void {
    // Mảnh tự nó dính bí mật: bị thay ở dưới (id cổng tạo, `ten_da_che`), khách không nhận chữ gốc nên không ghép.
    if (cheDo !== 'chunk' || this.che.coManh(phan)) return
    const g = (this.gop.get(k) ?? '') + phan
    this.gop.set(k, g)
    if (this.che.coManh(g)) throw new LoiDinhDang()
  }
  /** Lựa chọn đã thấy, và đã kết thúc (có finish_reason) trong luồng (Codex vòng 1, điểm 2 và 9). */
  private daMo = new Set<number>()
  private daKetThuc = new Set<number>()
  /** Còn lựa chọn mở (chưa có finish_reason), hoặc chưa thấy lựa chọn nào. */
  get chuaXong(): boolean {
    return this.daMo.size === 0 || [...this.daMo].some((i) => !this.daKetThuc.has(i))
  }
  constructor(
    private che: BoChe,
    readonly model: string,
    private now: () => number = Date.now
  ) {}

  private cheLuong(k: string): CheLuong {
    let l = this.luong.get(k)
    if (!l) this.luong.set(k, (l = this.che.luong()))
    return l
  }

  private idCongCuMoi(goc: unknown): string {
    const g = typeof goc === 'string' ? goc : ''
    const daCo = this.idCongCu.get(g)
    if (daCo) return daCo
    // Nhận id của nhà khi khớp mẫu VÀ không chứa mảnh bí mật nào.
    const nhan = MAU_ID_CONG_CU.test(g) && !this.che.coManh(g) ? g : `call_pc${hex16()}`
    if (g) this.idCongCu.set(g, nhan)
    return nhan
  }

  private chu(x: string, cheDo: CheDo, k: string): string {
    return cheDo === 'chunk' ? this.cheLuong(k).day(x) : this.che.che(x)
  }

  private toolCalls(tc: unknown, cheDo: CheDo, ci: number): unknown[] | undefined {
    if (tc === undefined || tc === null) return undefined
    if (!Array.isArray(tc)) throw new LoiDinhDang()
    const ra: unknown[] = []
    for (const [j, t] of tc.slice(0, 64).entries()) {
      if (!laObj(t)) throw new LoiDinhDang()
      const idx = soNguyenTrong(t.index, 0, 63) ? t.index : j
      const o: Record<string, unknown> = { index: idx }
      if (typeof t.id === 'string') this.kiemGop(`i:${ci}:${idx}`, t.id, cheDo)
      if (t.id !== undefined) o.id = this.idCongCuMoi(t.id)
      else if (cheDo === 'day-du') o.id = this.idCongCuMoi('')
      if (t.type !== undefined || cheDo === 'day-du') o.type = 'function'
      if (t.function !== undefined) {
        if (!laObj(t.function)) throw new LoiDinhDang()
        const f: Record<string, unknown> = {}
        if (t.function.name !== undefined) {
          if (typeof t.function.name !== 'string' || !MAU_TEN_HAM.test(t.function.name)) throw new LoiDinhDang()
          this.kiemGop(`n:${ci}:${idx}`, t.function.name, cheDo)
          f.name = !this.che.coManh(t.function.name) ? t.function.name : 'ten_da_che'
        }
        if (t.function.arguments !== undefined) {
          if (typeof t.function.arguments !== 'string') throw new LoiDinhDang()
          f.arguments = this.chu(t.function.arguments, cheDo, `a:${ci}:${idx}`)
        }
        o.function = f
      }
      ra.push(o)
    }
    return ra
  }

  /** Dựng lại một phản hồi (cheDo 'day-du') hay một sự kiện SSE (cheDo 'chunk'). Ném LoiDinhDang khi sai kiểu ở trường bắt buộc. */
  dungLai(obj: unknown, cheDo: CheDo): Record<string, unknown> {
    if (!laObj(obj) || !Array.isArray(obj.choices)) throw new LoiDinhDang()
    const choices: unknown[] = []
    for (const [i, c] of obj.choices.slice(0, 8).entries()) {
      if (!laObj(c)) throw new LoiDinhDang()
      const idx = soNguyenTrong(c.index, 0, 7) ? c.index : i
      const fr = typeof c.finish_reason === 'string' && FINISH.has(c.finish_reason) ? c.finish_reason : null
      const nguon = cheDo === 'chunk' ? c.delta : c.message
      if (cheDo === 'day-du' && !laObj(nguon)) throw new LoiDinhDang()
      if (cheDo === 'chunk') {
        // Lựa chọn đã kết thúc: phần đuôi đã xả, nhận thêm delta thì khách ghép lại được key. Delta rỗng thì bỏ,
        // delta có nội dung hay tool_calls thì từ chối cả luồng.
        if (this.daKetThuc.has(idx)) {
          const d = laObj(nguon) ? nguon : {}
          const coNoiDung = (typeof d.content === 'string' && d.content !== '') || (Array.isArray(d.tool_calls) && d.tool_calls.length > 0)
          if (coNoiDung) throw new LoiDinhDang()
          continue
        }
        this.daMo.add(idx)
        if (fr !== null) this.daKetThuc.add(idx)
      }
      const m: Record<string, unknown> = {}
      if (laObj(nguon)) {
        if (nguon.role !== undefined || cheDo === 'day-du') m.role = 'assistant'
        if (nguon.content !== undefined) {
          if (nguon.content !== null && typeof nguon.content !== 'string') throw new LoiDinhDang()
          m.content = nguon.content === null ? null : this.chu(nguon.content, cheDo, `c:${idx}`)
        } else if (cheDo === 'day-du') m.content = null
        const tc = this.toolCalls(nguon.tool_calls, cheDo, idx)
        if (tc) m.tool_calls = tc
      } else if (nguon !== undefined && nguon !== null) throw new LoiDinhDang()
      // Kết thúc một lựa chọn trong luồng: xả phần đuôi đang giữ.
      if (cheDo === 'chunk' && fr !== null) this.xaVao(m, idx)
      choices.push(cheDo === 'chunk' ? { index: idx, delta: m, finish_reason: fr } : { index: idx, message: m, finish_reason: fr })
    }
    const ra: Record<string, unknown> = {
      id: this.id,
      object: cheDo === 'chunk' ? 'chat.completion.chunk' : 'chat.completion',
      created: Math.floor(this.now() / 1000),
      model: this.model,
      choices
    }
    if (obj.usage !== undefined && obj.usage !== null) {
      const u = obj.usage
      if (laObj(u)) {
        const out: Record<string, number> = {}
        for (const k of ['prompt_tokens', 'completion_tokens', 'total_tokens'] as const)
          if (soNguyenTrong(u[k], 0, SO_TOI_DA)) out[k] = u[k] as number
        if (Object.keys(out).length) ra.usage = out
      }
    }
    return ra
  }

  /** Đưa phần đuôi đang giữ của lựa chọn `idx` vào delta (khi kết thúc lựa chọn). */
  private xaVao(m: Record<string, unknown>, idx: number): void {
    const c = this.luong.get(`c:${idx}`)
    if (c?.conGiu) m.content = (typeof m.content === 'string' ? m.content : '') + c.xa()
    const tcs = Array.isArray(m.tool_calls) ? (m.tool_calls as Record<string, any>[]) : []
    for (const [k, l] of this.luong) {
      if (!k.startsWith(`a:${idx}:`) || !l.conGiu) continue
      const ti = Number(k.split(':')[2])
      let t = tcs.find((x) => x.index === ti)
      if (!t) {
        t = { index: ti, function: {} }
        tcs.push(t)
      }
      t.function = { ...(t.function ?? {}), arguments: (t.function?.arguments ?? '') + l.xa() }
    }
    if (tcs.length) m.tool_calls = tcs
  }

  /** Còn đuôi chưa xả (luồng kết thúc không có finish_reason): trả một chunk xả cuối, hoặc null. */
  chunkXaCuoi(): Record<string, unknown> | null {
    const idxs = new Set<number>()
    for (const [k, l] of this.luong) if (l.conGiu) idxs.add(Number(k.split(':')[1]))
    if (!idxs.size) return null
    const choices = [...idxs].map((idx) => {
      const m: Record<string, unknown> = {}
      this.xaVao(m, idx)
      return { index: idx, delta: m, finish_reason: null }
    })
    return { id: this.id, object: 'chat.completion.chunk', created: Math.floor(this.now() / 1000), model: this.model, choices }
  }
}
