// Phần khuyến mại phía worker (thẻ «Miễn phí») (THIET-KE.md §8). Chạy bằng mã, không dùng AI.
// - Công tắc «Tải tin khuyến mại» mặc định TẮT; tắt thì không có lệnh gọi mạng nào cho mục này.
// - Nguồn là URL cố định, đi qua `goiRa` (chặn chuyển hướng), mỗi lần ≤ 2 MB, quá 15 giây thì bỏ.
// - RSS và hai danh mục chỉ là ĐẦU MỐI, chưa kiểm ưu đãi có thật.
// - Không tự đăng ký, không tự mở trang, không đưa trang lạ cho tác tử AI.
import { docThan, LoiGoiRa, type GoiRa } from './goi-ra'
import { chuTrong } from './json-thuan'
import { apBlocklist, apWatchlist, docBlocklist, docWatchlist, NGAY, tenMienTrongChu, trangThaiLocRong, xetBanMoi, type KetQuaNhan, type TrangThaiLoc } from './km-loc'

export const KM_URL = {
  rss: 'https://www.youtube.com/feeds/videos.xml?channel_id=UC30RbSbz2RSeYSQ_1SeAUHg',
  freeLlm: 'https://raw.githubusercontent.com/nejib1/Free-LLM/main/data/providers.json',
  claw: 'https://raw.githubusercontent.com/ClawLabsAI/free-ai-models/main/data/models.json',
  blocklist: 'https://raw.githubusercontent.com/mvalentsev/awesome-free-ai-coding/main/blocklist.yaml',
  watchlist: 'https://raw.githubusercontent.com/mvalentsev/awesome-free-ai-coding/main/watchlist.yaml'
} as const
export const KM_DICH: readonly string[] = Object.values(KM_URL)

export const KHOA_LOC = 'keyApi.km.loc'
export const KHOA_TIN = 'keyApi.km.tin'
const KHOA_CHUP = 'keyApi.km.chup'

export const KM_TOI_DA = 2 * 1024 * 1024
export const KM_HAN_GIO = 15_000
const GIU_TIN_MS = 30 * NGAY

export type Tin = {
  id: string
  nguon: 'rss' | 'free-llm' | 'claw'
  tieuDe: string
  luc: number
  /** Link duy nhất được đề nghị mở (xét lại lúc bấm). */
  link: string | null
  /** Tên miền trích từ mô tả: CHỈ hiện dạng chữ. */
  tenMien: string[]
  daXem: boolean
}

type Kho = { get(k: string): Promise<unknown>; set(k: string, v: any): Promise<void> }

const catChu = (s: string, n: number) => (s.length <= n ? s : s.slice(0, n - 1) + '…')
const giaiXml = (s: string) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, '&')

/** Đọc RSS (Atom) của YouTube: tiêu đề, ngày, link video, tên miền trích từ mô tả. */
export function docRss(xml: string): Omit<Tin, 'daXem'>[] {
  const ra: Omit<Tin, 'daXem'>[] = []
  for (const m of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const e = m[1]
    const id = /<id>([^<]{1,80})<\/id>/.exec(e)?.[1]
    const tieuDe = giaiXml(/<title>([\s\S]*?)<\/title>/.exec(e)?.[1] ?? '').trim()
    const link = /<link[^>]*rel="alternate"[^>]*href="([^"]{1,300})"/.exec(e)?.[1] ?? null
    const luc = Date.parse(/<published>([^<]{1,40})<\/published>/.exec(e)?.[1] ?? '')
    const moTa = giaiXml(/<media:description>([\s\S]*?)<\/media:description>/.exec(e)?.[1] ?? '')
    if (!id || !tieuDe) continue
    ra.push({ id: `rss:${id}`, nguon: 'rss', tieuDe: catChu(tieuDe, 200), luc: Number.isFinite(luc) ? luc : 0, link: link ? giaiXml(link) : null, tenMien: tenMienTrongChu(moTa) })
  }
  return ra.slice(0, 50)
}

type ChupNha = Record<string, { free: string; web: string }>

/** So danh mục Free-LLM với bản chụp trước: nhà mới hoặc đổi `free_tier`, `website`. */
export function soFreeLlm(o: unknown, truoc: ChupNha | null, now: number): { tin: Omit<Tin, 'daXem'>[]; chup: ChupNha } {
  const chup: ChupNha = {}
  const ds = (o as { providers?: unknown })?.providers
  if (!Array.isArray(ds)) throw new Error('sai_dinh_dang')
  for (const p of ds.slice(0, 2000)) {
    if (!p || typeof p.slug !== 'string' || !/^[a-z0-9._-]{1,64}$/i.test(p.slug)) continue
    chup[p.slug] = { free: typeof p.free_tier === 'string' ? p.free_tier.slice(0, 40) : '', web: typeof p.website === 'string' ? p.website.slice(0, 200) : '' }
  }
  const tin: Omit<Tin, 'daXem'>[] = []
  if (truoc)
    for (const [slug, v] of Object.entries(chup)) {
      const c = truoc[slug]
      if (c && c.free === v.free && c.web === v.web) continue
      tin.push({
        id: `free-llm:${slug}:${v.free}:${now}`,
        nguon: 'free-llm',
        tieuDe: catChu(c ? `${slug}: đổi free_tier «${c.free}» → «${v.free}»` : `${slug}: nhà mới trong danh mục (free_tier «${v.free}»)`, 200),
        luc: now,
        link: v.web || null,
        tenMien: []
      })
    }
  return { tin: tin.slice(0, 50), chup }
}

/** So danh sách model free của ClawLabs với hôm trước: model mới. */
export function soClaw(o: unknown, truoc: string[] | null, now: number): { tin: Omit<Tin, 'daXem'>[]; chup: string[] } {
  const ds = (o as { models?: unknown })?.models
  if (!Array.isArray(ds)) throw new Error('sai_dinh_dang')
  const ids = ds.map((m) => (m && typeof m.id === 'string' && /^[\w.:/-]{1,128}$/.test(m.id) ? m.id : null)).filter((x): x is string => !!x)
  const cu = new Set(truoc ?? ids)
  const tin = ids
    .filter((id) => !cu.has(id))
    .slice(0, 50)
    .map((id) => ({ id: `claw:${id}`, nguon: 'claw' as const, tieuDe: `Model free mới: ${id}`, luc: now, link: null, tenMien: [] }))
  return { tin, chup: ids.slice(0, 2000) }
}

class DaTat extends Error {}

export class KhuyenMai {
  constructor(
    private goiRa: GoiRa,
    private kho: Kho,
    private batTai: () => Promise<boolean>,
    private now: () => number = Date.now,
    private log: (s: string) => void = () => {},
    /** Tín hiệu vòng đời worker: tắt plugin thì hủy nguồn đang tải và không tải nguồn kế (điểm 14). */
    private song?: AbortSignal,
    /** Chữ MỚI (tải về, anh nhập) được nhận khi không chứa mảnh bí mật. Chỉ xét dữ liệu mới ở cửa vào; dữ liệu
     *  đã lưu không bao giờ bị sửa. Kho ghi (KhoGhi) kiểm lại lúc ghi, dưới cùng khóa với lúc nhận key. */
    private sach: (s: string) => boolean = () => true
  ) {}

  /** Hàng đợi ghi `keyApi.km.loc`: mỗi lần cập nhật đọc bản MỚI NHẤT, áp `fn` rồi ghi (thứ tự khóa: hàng đợi
   *  này NGOÀI, khóa của KhoGhi TRONG; việc giữ khóa KhoGhi không bao giờ gọi vào đây).
   *  Mọi lần ghi khóa này đều đi qua đây (phép kiểm tĩnh); không giữ bản đọc từ trước khi tải mạng. */
  private hangGhi: Promise<unknown> = Promise.resolve()
  /** Một hàng đợi cho mọi lần đọc-sửa-ghi của mục này (`km.loc`, `km.tin`, `km.chup`). */
  private xepHang<T>(f: () => Promise<T>): Promise<T> {
    const viec = this.hangGhi.then(f)
    this.hangGhi = viec.catch(() => {})
    return viec
  }
  private capNhatLoc(fn: (st: TrangThaiLoc) => TrangThaiLoc | null): Promise<TrangThaiLoc> {
    return this.xepHang(async () => {
      const cu = await this.loc()
      const moi = fn(cu)
      if (moi === null) return cu
      await this.kho.set(KHOA_LOC, moi)
      return moi
    })
  }
  /** `keyApi.km.tin`: áp `fn` lên bản mới nhất trong hàng đợi (daXem không bị kiem ghi đè). */
  private capNhatTin(fn: (ds: Tin[]) => Tin[] | null): Promise<void> {
    return this.xepHang(async () => {
      const moi = fn(await this.tin())
      if (moi !== null) await this.kho.set(KHOA_TIN, moi)
    })
  }
  /** `keyApi.km.chup`: chỉ thay phần đã tải được, trên bản mới nhất, trong hàng đợi. */
  private capNhatChup(phan: { nha?: ChupNha; claw?: string[] }): Promise<void> {
    return this.xepHang(async () => {
      const cu = ((await this.kho.get(KHOA_CHUP)) as { nha?: ChupNha; claw?: string[] } | null) ?? {}
      await this.kho.set(KHOA_CHUP, { ...cu, ...phan })
    })
  }

  async loc(): Promise<TrangThaiLoc> {
    const v = (await this.kho.get(KHOA_LOC)) as TrangThaiLoc | null
    return v && typeof v === 'object' ? { ...trangThaiLocRong(), ...v } : trangThaiLocRong()
  }
  async tin(): Promise<Tin[]> {
    const v = await this.kho.get(KHOA_TIN)
    return Array.isArray(v) ? (v as Tin[]) : []
  }

  /** Tải một nguồn: chỉ nhận HTTP 200, UTF-8 hợp lệ, < 2 MB, trong 15 giây. */
  private async tai(url: string): Promise<string | null> {
    if (this.song?.aborted) throw new DaTat()
    const ctl = new AbortController()
    const h = setTimeout(() => ctl.abort(), KM_HAN_GIO)
    const tat = () => ctl.abort()
    this.song?.addEventListener('abort', tat, { once: true })
    try {
      const r = await this.goiRa(url, { accept: '*/*', signal: ctl.signal })
      if (r.status !== 200) {
        await r.body?.cancel().catch(() => {})
        return null
      }
      const b = await docThan(r, KM_TOI_DA - 1)
      return new TextDecoder('utf-8', { fatal: true }).decode(b)
    } catch (e) {
      if (this.song?.aborted) throw new DaTat()
      this.log(`[km] tai_loi ${e instanceof LoiGoiRa ? e.ma : 'khac'}`)
      return null
    } finally {
      clearTimeout(h)
      this.song?.removeEventListener('abort', tat)
    }
  }

  /** «Kiểm ngay» hoặc lịch hằng ngày. Công tắc tắt: 0 lệnh gọi mạng. `ep`: anh bấm «Nhận bản mới». */
  async kiem(ep = false): Promise<{ ok: boolean; ma?: string; soTinMoi?: number }> {
    try {
      return await this.kiemThat(ep)
    } catch (e) {
      if (e instanceof DaTat) return { ok: false, ma: 'da_tat' } // không ghi gì sau khi tắt
      throw e
    }
  }

  private async kiemThat(ep: boolean): Promise<{ ok: boolean; ma?: string; soTinMoi?: number }> {
    if (!(await this.batTai())) return { ok: false, ma: 'tat' }
    const now = this.now()
    // Tải trước, chưa đọc trạng thái: trong lúc tải anh có thể gỡ chặn hay thêm key (Codex lần 2, NẶNG 1).
    const bl = await this.tai(KM_URL.blocklist)
    const wl = await this.tai(KM_URL.watchlist)
    // Blocklist: bỏ cả bản mới nếu sai một điều kiện bất kỳ. Áp lên bản mới nhất, trong hàng đợi ghi.
    // Bản mới có tên miền chứa mảnh bí mật: coi như tải hỏng (giữ bản cũ, mất «đã xác minh»; không xóa tên miền
    // nào đã chặn — Codex lần 4, NẶNG 5).
    const wlMoi = wl === null ? null : docWatchlist(wl)
    const wlSach = wlMoi && chuTrong(wlMoi).every((x) => this.sach(x)) ? wlMoi : null
    const st = await this.capNhatLoc((cu) => {
      let kq: KetQuaNhan = bl === null ? { ok: false, lyDo: 'tai_loi' } : xetBanMoi(docBlocklist(bl), cu.banTot?.domains.length ?? null, ep)
      if (kq.ok && !kq.domains.every((d) => this.sach(d))) kq = { ok: false, lyDo: 'giong_bi_mat' }
      const s1 = apBlocklist(cu, kq, now)
      return apWatchlist(s1, wlSach, now, ep)
    })
    if (!st.lanTai?.ok) this.log(`[km] bo_ban_moi ${st.lanTai?.lyDo}`)

    // Bản chụp đọc trước khi tải chỉ dùng để so; lúc ghi chỉ thay phần tải được, trên bản mới nhất.
    const chup = ((await this.kho.get(KHOA_CHUP)) as { nha?: ChupNha; claw?: string[] } | null) ?? {}
    const chupMoi: { nha?: ChupNha; claw?: string[] } = {}
    const moi: Omit<Tin, 'daXem'>[] = []
    const rss = await this.tai(KM_URL.rss)
    if (rss !== null) moi.push(...docRss(rss))
    const fl = await this.tai(KM_URL.freeLlm)
    if (fl !== null)
      try {
        const k = soFreeLlm(JSON.parse(fl), chup.nha ?? null, now)
        moi.push(...k.tin)
        chupMoi.nha = Object.fromEntries(Object.entries(k.chup).filter(([slug, v]) => [slug, v.free, v.web].every((x) => this.sach(x))))
      } catch {
        this.log('[km] free_llm_sai_dinh_dang')
      }
    const cl = await this.tai(KM_URL.claw)
    if (cl !== null)
      try {
        const k = soClaw(JSON.parse(cl), chup.claw ?? null, now)
        moi.push(...k.tin)
        chupMoi.claw = k.chup.filter((x) => this.sach(x))
      } catch {
        this.log('[km] claw_sai_dinh_dang')
      }
    await this.capNhatChup(chupMoi)
    let soTinMoi = 0
    await this.capNhatTin((cu) => {
      const daCo = new Set(cu.map((t) => t.id))
      // Mục tin mới có chữ chứa mảnh bí mật: bỏ mục (chỉ dữ liệu mới; tin đã lưu không bị sửa).
      const them = moi.filter((t) => !daCo.has(t.id) && chuTrong(t).every((x) => this.sach(x))).map((t) => ({ ...t, daXem: false }))
      soTinMoi = them.length
      return [...them, ...cu].filter((t) => now - (t.luc || now) <= GIU_TIN_MS || !t.luc).slice(0, 300)
    })
    return { ok: true, soTinMoi }
  }

  async daXem(id: string): Promise<void> {
    await this.capNhatTin((ds) => {
      const t = ds.find((x) => x.id === id)
      if (!t) return null
      t.daXem = true
      return ds
    })
  }

  async goChan(d: string): Promise<void> {
    await this.capNhatLoc((st) => (st.goChan.includes(d) ? st : { ...st, goChan: [...st.goChan, d] }))
  }

  /** Lịch hằng ngày: tải khi bật và lần trước đã quá 24 giờ. */
  async henNgay(): Promise<void> {
    const st = await this.loc()
    if (st.lanTai && this.now() - st.lanTai.luc < NGAY) return
    if (await this.batTai()) await this.kiem()
  }
}
