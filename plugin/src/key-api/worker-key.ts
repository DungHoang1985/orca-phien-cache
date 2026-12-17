// Phần Key API của worker (THIET-KE.md §5–8): kho key, cổng nội bộ, khuyến mại, lệnh cho bảng.
// - Lệnh `key.*`, `chuoi.*`, `model.*`, `cong.*`, `km.*` chỉ nhận từ panel `key-api` (lọc contributionId).
// - Mọi handler bọc try/catch và chỉ trả mã; không bao giờ trả `e.message` hay key đầy đủ.
// - Bước 0: `secrets.protection` khác `os-keyring` → khóa ghi key và KHÔNG khởi động cổng.
import type { OrcaWorkerApi } from 'orca/worker'
import './giao-thuc'
import type { DongKey, TrangThaiCong } from './giao-thuc'
import { BoChe } from './che'
import { Cong, CAU_HINH_MAC_DINH, type CauHinhCong, type Chuoi } from './cong'
import { taoGhiCred } from './cred'
import { docThan, LoiGoiRa, taoGoiRa, type GoiRa } from './goi-ra'
import { KhoKey, type GhiCred } from './kho-key'
import { KhuyenMai, KM_DICH } from './khuyen-mai'
import { MAU_TEN_MIEN } from './km-loc'
import { khoJson } from './json-thuan'
import { DS_NHA, laNha, MODEL_MOI, NHA, NHA_MAC_DINH, tachDich, type IdNha } from './nha-cung-cap'

export const PANEL_KEY = 'key-api'
const KHOA_MODEL = 'keyApi.models'
const KHOA_CHUOI = 'keyApi.chuoi'
const KHOA_NGAN_SACH = 'keyApi.nganSach'
const KHOA_TRANG_THAI = 'keyApi.trangThai'
const NGAN_SACH_MAC_DINH = { key: 500, nha: 1000, tong: 2000 }
const MAU_TEN_CHUOI = /^[a-z0-9-]{1,32}$/

export type TuyChonKeyApi = {
  /** Ghi đè cổng (phép thử dùng 0 = cổng ngẫu nhiên). */
  cong?: number
  cfg?: Partial<CauHinhCong>
  ghiCred?: GhiCred
  /** Đích thêm cho goiRa (chỉ phép thử: máy chủ giả). */
  dichThem?: string[]
  now?: () => number
}

type The = {
  cong: Cong | null
  hen: ReturnType<typeof setInterval>[]
  dangChay: boolean
}
let the: The | null = null

class LoiQuyen extends Error {
  code = 'not_permitted'
  constructor() {
    super('not_permitted')
  }
}

export async function kichHoatKeyApi(orca: OrcaWorkerApi, tc: TuyChonKeyApi = {}): Promise<void> {
  const now = tc.now ?? Date.now
  const che = new BoChe()
  const log = (s: string) => orca.log(che.day(s))
  const luuTru = khoJson(orca.storage as any)
  const kho = new KhoKey(orca as any, che, tc.ghiCred ?? taoGhiCred(), now)
  const st: The = { cong: null, hen: [], dangChay: true }
  the = st

  const batTai = async () => (await orca.settings.get('taiTinKhuyenMai')) === true
  let taiBat = false
  orca.settings.onDidChange(async (c) => {
    if (c.key === 'taiTinKhuyenMai') taiBat = await batTai().catch(() => false)
    if (c.key === 'congKeyApi') await khoiDongLai()
  })
  const dich = () => [...DS_NHA.map((n) => NHA[n].baseUrl), ...(taiBat ? KM_DICH : []), ...(tc.dichThem ?? [])]
  const goiRa: GoiRa = taoGoiRa(dich)
  const km = new KhuyenMai(goiRa, luuTru, batTai, now, log)

  // Bảng model và chuỗi (không bí mật) trong storage.
  let models: Record<string, boolean> = {}
  let chuoi: Record<string, Chuoi> = {}
  let nganSach = { ...NGAN_SACH_MAC_DINH }
  const napCauHinh = async () => {
    const m = await orca.storage.get(KHOA_MODEL)
    if (m && typeof m === 'object' && !Array.isArray(m)) models = Object.fromEntries(Object.entries(m).filter(([k, v]) => tachDich(k) && typeof v === 'boolean')) as Record<string, boolean>
    else models = Object.fromEntries(DS_NHA.flatMap((n) => MODEL_MOI[n].map((x) => [`${n}/${x}`, n === NHA_MAC_DINH]))) as Record<string, boolean>
    const c = await orca.storage.get(KHOA_CHUOI)
    if (c && typeof c === 'object' && !Array.isArray(c)) chuoi = c as unknown as Record<string, Chuoi>
    else chuoi = { 'mac-dinh': { dich: [`${NHA_MAC_DINH}/${MODEL_MOI[NHA_MAC_DINH][0]}`], nhomDuPhong: null } }
    const ns = (await orca.storage.get(KHOA_NGAN_SACH)) as typeof nganSach | null
    if (ns && [ns.key, ns.nha, ns.tong].every((x) => Number.isInteger(x) && x >= 0 && x <= 1e6)) nganSach = { key: ns.key, nha: ns.nha, tong: ns.tong }
  }
  const daBat = () => new Set(Object.entries(models).filter(([, b]) => b).map(([k]) => k))
  let ban = false
  const baoDoi = () => {
    ban = true
    try {
      orca.panels.post('keyApi.doi', { luc: now() })
    } catch {}
  }

  const taoCong = async (): Promise<void> => {
    if (!st.dangChay) return
    if (!kho.baoVe.ok) {
      log(`[cong] khoa ${(kho.baoVe as { lyDo: string }).lyDo}`)
      return
    }
    const congSo = tc.cong ?? Number((await orca.settings.get('congKeyApi').catch(() => 3101)) ?? 3101)
    const c = new Cong(
      { ...CAU_HINH_MAC_DINH, cong: Number.isInteger(congSo) && congSo >= 0 && congSo <= 65535 ? congSo : 3101, ...tc.cfg },
      { token: () => kho.token, keys: () => kho.keyCong(), models: daBat, chuoi: () => chuoi, nganSach: () => nganSach },
      goiRa,
      che,
      now,
      log,
      () => (ban = true)
    )
    c.nap(await orca.storage.get(KHOA_TRANG_THAI).catch(() => null))
    st.cong = c
    try {
      await c.nghe()
      // Plugin bị tắt trong lúc đang khởi động: đóng ngay, không để cổng mồ côi.
      if (!st.dangChay || the !== st) return void (await c.dong())
      log(`[cong] nghe 127.0.0.1:${c.diaChi?.port}`)
    } catch {
      // Cổng bận: báo lỗi trên bảng, không tự dò cổng khác.
    }
  }
  const khoiDongLai = async () => {
    await st.cong?.dong()
    st.cong = null
    if (st.dangChay) await taoCong()
    baoDoi()
  }
  // Khởi động chạy nền; lệnh cho bảng được đăng ký NGAY (đồng bộ) và chờ khởi động xong, để bảng mở sớm
  // không gặp `unknown_method` (thấy qua `orca plugin check` 17/12/2026).
  const sanSang = (async () => {
    taiBat = await batTai().catch(() => false)
    await napCauHinh().catch(() => log('[key] nap_cau_hinh_loi'))
    await kho.nap().catch(() => log('[key] nap_kho_loi'))
    await taoCong()
    if (!st.dangChay) return
    // Ghi trạng thái theo lô, tối đa 10 giây một lần. Chỉ số, mã, giờ.
    const luuLo = setInterval(() => {
      if (!ban || !st.cong) return
      ban = false
      void luuTru.set(KHOA_TRANG_THAI, st.cong.xuat() as any).catch(() => {})
    }, 10_000)
    ;(luuLo as { unref?: () => void }).unref?.()
    st.hen.push(luuLo)
    const henKm = setInterval(() => void km.henNgay().then(baoDoi).catch(() => log('[km] loi')), 60 * 60 * 1000)
    ;(henKm as { unref?: () => void }).unref?.()
    st.hen.push(henKm)
    void km.henNgay().catch(() => {})
  })().catch(() => log('[key] khoi_dong_loi'))

  /** Chỉ nhận từ panel `key-api`; lỗi chỉ thành mã. */
  const xu = <I, O>(ten: string, fn: (input: I) => Promise<O>) =>
    orca.panels.handle(ten as any, async (input: unknown, ctx: { panel: { contributionId: string } }) => {
      if (ctx?.panel?.contributionId !== PANEL_KEY) throw new LoiQuyen()
      try {
        await sanSang
        return await fn((input ?? {}) as I)
      } catch {
        log(`[key] ${ten} loi_noi_bo`)
        return { ok: false, ma: 'loi_noi_bo' } as O
      }
    })

  const dongKey = (): DongKey[] =>
    kho.ds().map((m) => {
      const tt = st.cong?.tinhTrangKey({ id: m.id, nha: m.nha, khoa: '', bat: m.bat, duAn: m.duAn, gioiHanNgay: m.gioiHanNgay })
      return { ...m, phanTram: tt?.phanTram ?? null, so429: tt?.so429 ?? 0, luot: tt?.luot ?? 0, maLoi: tt?.maLoi ?? null, nghiDen: tt?.nghiDen ?? null, cham90: tt?.cham90 ?? false }
    })

  xu('key.ds', async () => ({ khoa: kho.baoVe.ok ? null : (kho.baoVe as { lyDo: string }).lyDo, keys: dongKey() }))
  xu('key.them', async (i: { nha: string; nhan: string; khoa: string; duAn?: string; gioiHanNgay?: number }) => {
    const kq = await kho.them(i)
    baoDoi()
    if (kq.ok && !st.cong?.diaChi && kho.baoVe.ok) await khoiDongLai()
    return kq.ok ? { ok: true } : { ok: false, ma: kq.ma }
  })
  xu('key.xoa', async (i: { id: string }) => {
    const ok = await kho.xoa(String(i.id))
    st.cong?.boKey(String(i.id))
    baoDoi()
    return ok ? { ok } : { ok, ma: 'khong_co' }
  })
  xu('key.bat', async (i: { id: string; bat: boolean }) => {
    const ok = await kho.bat(String(i.id), i.bat === true)
    baoDoi()
    return ok ? { ok } : { ok, ma: 'khong_co' }
  })
  xu('key.thu', async (i: { id: string }) => {
    const k = kho.khoaCua(String(i.id))
    if (!k) return { ok: false, ma: 'khong_co' }
    const base = tc.cfg?.baseUrl?.[k.nha] ?? NHA[k.nha].baseUrl
    const ctl = new AbortController()
    const h = setTimeout(() => ctl.abort(), 15_000)
    try {
      const r = await goiRa(`${base}/models`, { khoa: k.khoa, signal: ctl.signal })
      await docThan(r, 4 * 1024 * 1024).catch(() => null) // đọc rồi bỏ: không trả thân cho bảng
      if (r.ok) return { ok: true }
      return { ok: false, ma: r.status === 401 || r.status === 403 ? 'key_hong' : r.status === 429 ? 'nha_429' : r.status === 402 ? 'nha_402' : 'nha_5xx' }
    } catch (e) {
      return { ok: false, ma: e instanceof LoiGoiRa ? (e.ma === 'chuyen_huong' ? 'chuyen_huong' : 'khong_ket_noi') : 'loi_noi_bo' }
    } finally {
      clearTimeout(h)
    }
  })

  xu('chuoi.ds', async () => ({
    models: Object.entries(models).map(([dich, bat]) => ({ dich, bat })),
    chuoi,
    nha: DS_NHA.map((id) => ({ id, ten: NHA[id].ten, trungGian: NHA[id].trungGian, linkKey: NHA[id].linkKey }))
  }))
  xu('model.dat', async (i: { dich: string; bat: boolean }) => {
    if (!tachDich(i.dich)) return { ok: false, ma: 'model_sai' }
    models[i.dich] = i.bat === true
    await luuTru.set(KHOA_MODEL, models)
    baoDoi()
    return { ok: true }
  })
  xu('chuoi.dat', async (i: { ten: string; dich: string[]; nhomDuPhong: string[] | null }) => {
    if (typeof i.ten !== 'string' || !MAU_TEN_CHUOI.test(i.ten)) return { ok: false, ma: 'ten_sai' }
    if (!Array.isArray(i.dich) || i.dich.length < 1 || i.dich.length > 12 || !i.dich.every((d) => tachDich(d))) return { ok: false, ma: 'dich_sai' }
    let nhom: IdNha[] | null = null
    if (i.nhomDuPhong !== null && i.nhomDuPhong !== undefined) {
      if (!Array.isArray(i.nhomDuPhong) || !i.nhomDuPhong.every(laNha)) return { ok: false, ma: 'nhom_sai' }
      nhom = [...new Set(i.nhomDuPhong as IdNha[])]
    }
    chuoi[i.ten] = { dich: i.dich, nhomDuPhong: nhom }
    await luuTru.set(KHOA_CHUOI, chuoi as any)
    baoDoi()
    return { ok: true }
  })

  xu('cong.trangThai', async (): Promise<TrangThaiCong> => {
    const c = st.cong
    const d = c?.diaChi
    return {
      khoa: kho.baoVe.ok ? null : (kho.baoVe as { lyDo: string }).lyDo,
      dangNghe: !!d,
      diaChi: d ? `${d.address}:${d.port}` : null,
      loi: c?.loiNghe ?? null,
      coToken: kho.coToken,
      luotHomNay: c?.st.tong ?? 0,
      nganSach,
      conTong: Math.max(0, nganSach.tong - (c?.st.tong ?? 0))
    }
  })
  xu('cong.doiToken', async () => {
    const kq = await kho.doiToken()
    baoDoi()
    return kq
  })
  xu('cong.thuHoi', async () => {
    const kq = await kho.thuHoi()
    baoDoi()
    return kq
  })
  xu('cong.nganSach', async (i: { key: number; nha: number; tong: number }) => {
    if (![i.key, i.nha, i.tong].every((x) => Number.isInteger(x) && x >= 0 && x <= 1e6)) return { ok: false, ma: 'so_sai' }
    nganSach = { key: i.key, nha: i.nha, tong: i.tong }
    await luuTru.set(KHOA_NGAN_SACH, nganSach)
    baoDoi()
    return { ok: true }
  })

  xu('km.ds', async () => ({ bat: await batTai(), tin: await km.tin(), loc: await km.loc() }))
  xu('km.kiem', async (i: { ep?: boolean }) => {
    const kq = await km.kiem(i.ep === true)
    baoDoi()
    return kq
  })
  xu('km.daXem', async (i: { id: string }) => {
    await km.daXem(String(i.id))
    baoDoi()
    return { ok: true }
  })
  xu('km.goChan', async (i: { domain: string }) => {
    if (typeof i.domain !== 'string' || !MAU_TEN_MIEN.test(i.domain)) return { ok: false, ma: 'ten_mien_sai' }
    await km.goChan(i.domain)
    baoDoi()
    return { ok: true }
  })
  await sanSang
}

/** deactivate: đóng cổng và mọi kết nối, hủy lịch hẹn, hủy lệnh gọi đang chạy. */
export async function tatKeyApi(): Promise<void> {
  const st = the
  the = null
  if (!st) return
  st.dangChay = false
  for (const h of st.hen) clearInterval(h)
  st.hen = []
  await st.cong?.dong()
  st.cong = null
}

/** Cho phép thử: cổng đang chạy (null nếu không). */
export const congHienTai = () => the?.cong ?? null
