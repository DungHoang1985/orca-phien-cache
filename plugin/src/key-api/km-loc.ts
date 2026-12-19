// Bộ lọc link khuyến mại (thẻ «Key miễn phí») (THIET-KE.md §8.2). Mã thuần, không nhập `node:`: bảng dùng chung để xét lại
// link NGAY LÚC BẤM với danh sách hiện có.
import { BLOCKLIST_NEN } from './blocklist-nen'
import { NHA } from './nha-cung-cap'

export const NGAY = 24 * 60 * 60 * 1000
export const TUOI_TOI_DA_MS = 7 * NGAY
export const WATCH_HAN_MS = 90 * NGAY
export const GIAM_TOI_DA = 0.2

/** Tên máy chính chủ (xanh): nhà cung cấp của plugin + nguồn video RSS. */
export const CHINH_CHU: readonly string[] = [...new Set([...Object.values(NHA).map((n) => new URL(n.linkKey).hostname), 'www.youtube.com'])]

export type MucWatch = { domains: string[]; checkedOn: string | null }

/** Trạng thái lọc lưu trong storage (`keyApi.km.loc`), dùng chung worker và bảng. */
export type TrangThaiLoc = {
  /** Bản blocklist tốt gần nhất. */
  banTot: { luc: number; domains: string[] } | null
  /** Mọi tên miền ĐÃ TỪNG có trong một bản tốt (cộng dồn) → giờ thấy lần đầu. */
  tungChan: Record<string, number>
  /** Tên miền đã rời blocklist → giờ thấy rời. */
  roi: Record<string, number>
  /** Tên miền anh tự gỡ chặn. */
  goChan: string[]
  /** Watchlist tốt gần nhất. */
  watch: { luc: number; muc: MucWatch[] } | null
  /** Lần tải blocklist gần nhất. */
  lanTai: { luc: number; ok: boolean; lyDo: string | null } | null
  /** Lần tải watchlist gần nhất hỏng. */
  watchLoi: boolean
}

export const trangThaiLocRong = (): TrangThaiLoc => ({ banTot: null, tungChan: {}, roi: {}, goChan: [], watch: null, lanTai: null, watchLoi: false })

export const MAU_TEN_MIEN = /^(?=.{3,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9-]{2,63}$/
export const tenMienHopLe = (d: unknown): d is string => typeof d === 'string' && MAU_TEN_MIEN.test(d)

/** So khớp đúng tên miền hoặc đuôi có dấu chấm: `notkenari.id` KHÔNG khớp `kenari.id`. */
export const khop = (host: string, d: string) => host === d || host.endsWith('.' + d)

/** Tập chặn = bản nền ∪ bản tốt ∪ mọi tên miền đã từng chặn, trừ tên miền anh gỡ. */
export function tapChan(st: TrangThaiLoc): Set<string> {
  const s = new Set<string>([...BLOCKLIST_NEN, ...(st.banTot?.domains ?? []), ...Object.keys(st.tungChan)])
  for (const d of st.goChan) s.delete(d)
  return s
}

/** Danh sách đã xác minh: có bản tốt, lần tải gần nhất không bị bỏ, bản tốt ≤ 7 ngày tuổi. */
export function daXacMinh(st: TrangThaiLoc, now: number): boolean {
  return !!st.banTot && !!st.lanTai?.ok && now - st.banTot.luc <= TUOI_TOI_DA_MS
}

export type Mau = 'do' | 'vang' | 'xanh'
export type KetQuaXep = { mau: Mau; lyDo: string; moDuoc: boolean; host: string | null }

/** Chuẩn hóa: `new URL()`, chỉ `https:`, chữ thường, bỏ dấu chấm cuối. */
export function chuanHoa(url: string): { host: string | null; dangNhap: boolean; https: boolean } {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return { host: null, dangNhap: false, https: false }
  }
  const host = u.hostname.toLowerCase().replace(/\.+$/, '')
  return { host: host || null, dangNhap: !!(u.username || u.password), https: u.protocol === 'https:' }
}

/** Xếp màu một link theo thứ tự đỏ → vàng → xanh, và có cho mở hay không (§8.2). */
export function xepMau(url: string, st: TrangThaiLoc, now: number): KetQuaXep {
  const { host, dangNhap, https } = chuanHoa(url)
  if (!host) return { mau: 'vang', lyDo: 'link_hong', moDuoc: false, host: null }
  if (dangNhap) return { mau: 'do', lyDo: 'co_thong_tin_dang_nhap', moDuoc: false, host }
  const chan = [...tapChan(st)].find((d) => khop(host, d))
  if (chan) return { mau: 'do', lyDo: st.roi[chan] ? 'da_roi_blocklist_giu_chan' : 'blocklist', moDuoc: false, host }
  if (!https) return { mau: 'vang', lyDo: 'khong_https', moDuoc: false, host }
  const xacMinh = daXacMinh(st, now)
  if (CHINH_CHU.some((d) => khop(host, d))) return { mau: 'xanh', lyDo: 'chinh_chu', moDuoc: true, host }
  if (st.watchLoi || !st.watch) return { mau: 'vang', lyDo: 'watchlist_chua_xac_minh', moDuoc: false, host }
  const w = st.watch.muc.find((m) => m.domains.some((d) => khop(host, d)))
  if (w) {
    const t = w.checkedOn ? Date.parse(w.checkedOn) : NaN
    const conHan = Number.isFinite(t) && now - t <= WATCH_HAN_MS
    return { mau: 'vang', lyDo: conHan ? 'watchlist' : 'can_xet_lai', moDuoc: xacMinh, host }
  }
  return { mau: 'vang', lyDo: 'chua_kiem', moDuoc: xacMinh, host }
}

// ---------- đọc YAML (mã nhỏ tự viết, §8.2) ----------

export type MucBlock = { domain: string | null }

/** Đọc blocklist.yaml: mỗi mục bắt đầu ở `- ` cột 0; `reason` nhiều dòng (khối `>-` hay thụt lề) đọc tới mục kế. */
export function docBlocklist(s: string): MucBlock[] {
  const ra: MucBlock[] = []
  let cur: MucBlock | null = null
  for (const dong of s.split(/\r?\n/)) {
    if (/^\s*#/.test(dong) || !dong.trim()) continue
    const dau = /^-\s+(.*)$/.exec(dong)
    if (dau) {
      cur = { domain: null }
      ra.push(cur)
      const kv = /^domain:\s*(.*)$/.exec(dau[1])
      if (kv) cur.domain = giaTri(kv[1])
      continue
    }
    if (!cur) continue
    const kv = /^ {2}domain:\s*(.*)$/.exec(dong)
    if (kv && cur.domain === null) cur.domain = giaTri(kv[1])
  }
  return ra
}

function giaTri(v: string): string | null {
  const t = v.trim().replace(/\s+#.*$/, '')
  const m = /^(['"])(.*)\1$/.exec(t)
  const x = (m ? m[2] : t).trim()
  return x || null
}

/** Đọc watchlist.yaml: các mục dưới `watched:` (`- domains: [a, b]` hoặc `- domain: x`), cùng `checked_on`. */
export function docWatchlist(s: string): { domains: (string | null)[]; checkedOn: string | null }[] {
  const ra: { domains: (string | null)[]; checkedOn: string | null }[] = []
  let cur: { domains: (string | null)[]; checkedOn: string | null } | null = null
  let thut = -1
  for (const dong of s.split(/\r?\n/)) {
    if (/^\s*#/.test(dong) || !dong.trim()) continue
    const dau = /^(\s*)-\s+(.*)$/.exec(dong)
    if (dau && (thut < 0 || dau[1].length === thut)) {
      thut = dau[1].length
      cur = { domains: [], checkedOn: null }
      ra.push(cur)
      docDongWatch(dau[2], cur)
      continue
    }
    if (!cur) continue
    const m = /^\s+(.*)$/.exec(dong)
    if (m && dong.length - dong.trimStart().length === thut + 2) docDongWatch(m[1], cur)
  }
  return ra
}

function docDongWatch(kv: string, cur: { domains: (string | null)[]; checkedOn: string | null }) {
  let m = /^domains:\s*\[(.*)\]\s*$/.exec(kv)
  if (m) {
    cur.domains.push(...m[1].split(',').map((x) => giaTri(x)))
    return
  }
  m = /^domain:\s*(.*)$/.exec(kv)
  if (m) {
    cur.domains.push(giaTri(m[1]))
    return
  }
  m = /^checked_on:\s*(.*)$/.exec(kv)
  if (m) cur.checkedOn = giaTri(m[1])
}

// ---------- nhận bản mới (4 điều kiện, không ngưỡng chịu lỗi) ----------

export type KetQuaNhan = { ok: true; domains: string[] } | { ok: false; lyDo: string }

/** Điều kiện 2–4 (điều kiện 1 — HTTP 200, UTF-8, < 2 MB — kiểm ở lúc tải). `ep`: anh bấm «Nhận bản mới» (bỏ điều kiện 4). */
export function xetBanMoi(muc: { domain: string | null }[], soMucTot: number | null, ep = false): KetQuaNhan {
  if (muc.length < 1) return { ok: false, lyDo: 'rong' }
  const ds: string[] = []
  for (const m of muc) {
    if (!tenMienHopLe(m.domain)) return { ok: false, lyDo: 'muc_hong' }
    ds.push(m.domain)
  }
  if (!ep && soMucTot && ds.length < soMucTot * (1 - GIAM_TOI_DA)) return { ok: false, lyDo: 'giam_qua_20' }
  return { ok: true, domains: [...new Set(ds)] }
}

/** Áp bản blocklist mới vào trạng thái: chặn cộng dồn, ghi tên miền đã rời. */
export function apBlocklist(st: TrangThaiLoc, kq: KetQuaNhan, now: number): TrangThaiLoc {
  if (!kq.ok) return { ...st, lanTai: { luc: now, ok: false, lyDo: kq.lyDo } }
  const moi = new Set(kq.domains)
  const tungChan = { ...st.tungChan }
  const roi = { ...st.roi }
  for (const d of kq.domains) {
    tungChan[d] ??= now
    delete roi[d]
  }
  for (const d of Object.keys(tungChan)) if (!moi.has(d)) roi[d] ??= now
  return { ...st, banTot: { luc: now, domains: kq.domains }, tungChan, roi, lanTai: { luc: now, ok: true, lyDo: null } }
}

/** Áp watchlist mới: cùng luật nhận bản; hỏng thì đánh dấu watchLoi (tên miền lạ coi là vàng, không link). */
export function apWatchlist(st: TrangThaiLoc, muc: { domains: (string | null)[]; checkedOn: string | null }[] | null, now: number, ep = false): TrangThaiLoc {
  if (!muc) return { ...st, watchLoi: true }
  const phang = muc.map((m) => ({ domain: m.domains.length && m.domains.every(tenMienHopLe) ? m.domains[0] : null }))
  const kq = xetBanMoi(phang, st.watch?.muc.length ?? null, ep)
  if (!kq.ok) return { ...st, watchLoi: true }
  return { ...st, watch: { luc: now, muc: muc.map((m) => ({ domains: m.domains as string[], checkedOn: m.checkedOn })) }, watchLoi: false }
}

/** Tên máy trích từ một đoạn chữ (chỉ để hiện dạng chữ, không thành link). */
export function tenMienTrongChu(s: string): string[] {
  const ra = new Set<string>()
  for (const m of s.matchAll(/\b(?:https?:\/\/)?(?:[^\s/@:]+(?::[^\s/@]*)?@)?((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24})\b/gi)) {
    const h = m[1].toLowerCase()
    if (tenMienHopLe(h)) ra.add(h)
  }
  return [...ra].slice(0, 20)
}
