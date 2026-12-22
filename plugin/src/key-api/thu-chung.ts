// Công cụ chung cho phép thử Key API (chỉ phép thử nhập tệp này). Máy chủ giả cục bộ, key và token giả.
import * as http from 'node:http'
import { strict as assert } from 'node:assert'
import { EventEmitter } from 'node:events'
import * as net from 'node:net'
import { randomBytes } from 'node:crypto'
import type { AddressInfo } from 'node:net'
import { BoChe } from './che'
import { Cong, khachDaNgat, type Chuoi, type KeyCong, type NguonCong, CAU_HINH_MAC_DINH, type CauHinhCong } from './cong'
import { taoGoiRa } from './goi-ra'
import { dichNha, doiDichThu, type IdNha } from './nha-cung-cap'
import { KhoKey, type BiMat, type GhiCred, type HostKho } from './kho-key'
import { KhoGhi } from './json-thuan'
import type { TestPanel } from 'orca/testing'

/** Key giả KHÔNG có tiền tố quen: 40 ký tự ngẫu nhiên. */
/** Key giả 40 ký tự. Luôn bắt đầu bằng `q` (không nhà nào dùng tiền tố này): phần ngẫu nhiên từng thỉnh thoảng bắt đầu bằng
 *  `AIza` (tiền tố Google), cổng chặn key «mang tiền tố nhà khác» và phép thử chập chờn (lb-17; lần hai ở CI 3590c45, phép thử
 *  mô hình nghi-loi-key). Phép kiểm `key giả không mang tiền tố nhà nào` giữ luật này. */
export const keyGia = () => ('q' + randomBytes(30).toString('base64').replace(/[^A-Za-z0-9]/g, '')).slice(0, 40).padEnd(40, 'q')
export const tokenGia = () => randomBytes(32).toString('base64url')

/** Bỏ `id` (mã ngẫu nhiên của dòng key vừa lưu) khỏi kết quả `key.them` để so phần còn lại. */
export const boId = <T extends object>(x: T): Omit<T, 'id'> => {
  const { id: _id, ...con } = x as T & { id?: unknown }
  return con
}

/** Đi tới bước 3 (dán key) của trình hướng dẫn thêm key ở thẻ «Key», từ bất kỳ bước nào, với nhà tên `ten`. */
export async function denBuocDan(p: TestPanel, ten: string): Promise<void> {
  if (p.find({ type: 'Button', text: 'Quay lại bước 2' })) await p.press({ type: 'Button', text: 'Quay lại bước 2' })
  if (p.find({ type: 'Button', text: 'Chọn nhà khác' })) await p.press({ type: 'Button', text: 'Chọn nhà khác' })
  if (!p.find({ type: 'Button', text: `Chọn ${ten}` })) await p.toggle({ type: 'Collapsible', label: /^Các nhà khác/ })
  await p.press({ type: 'Button', text: `Chọn ${ten}` })
  await p.press({ type: 'Button', text: 'Đã chép key, sang bước dán' })
}

/** Key không khớp tiền tố của nhà: đánh dấu ô «Tôi chắc: gửi key tới …» (anh xác nhận tên máy nhận) nếu bảng đang hỏi. */
export async function xacNhanNeuCan(p: TestPanel): Promise<void> {
  const o = p.find({ type: 'Checkbox', label: /^Tôi chắc: gửi key tới / })
  if (o && !(o as any).props.checked) await p.toggle(o)
}

/** Dán key rồi bấm «Kiểm và lưu» (bước 3), chờ bảng vẽ xong. `ten`: đi tới bước 3 của nhà này trước. `xacNhan`: tự đánh
 *  dấu xác nhận tên máy nhận khi bảng hỏi (mặc định có). */
export async function danVaLuu(p: TestPanel, khoa: string, ten?: string, xacNhan = true): Promise<void> {
  if (ten) await denBuocDan(p, ten)
  await p.type({ label: 'Key' }, khoa)
  if (xacNhan) await xacNhanNeuCan(p)
  await p.press({ type: 'Button', text: 'Kiểm và lưu' })
  await p.settled()
}

/** Mọi máy chủ giả và cổng phép thử đã mở: `donDep()` (gắn vào afterEach) đóng hết, kể cả khi phép thử trượt
 *  giữa chừng. Không đóng thì tiến trình thử không thoát và ca cố ý sai treo tới hết giờ (gặp 17/12/2026). */
const DANG_MO = new Set<() => Promise<void>>()
export async function donDep(): Promise<void> {
  const ds = [...DANG_MO]
  DANG_MO.clear()
  await Promise.all(ds.map((f) => f().catch(() => {})))
}

export type NhanDuoc = { method: string; url: string; headers: http.IncomingHttpHeaders; body: string; huy: boolean; huyLuc?: number }
export type MayGia = { url: string; port: number; nhan: NhanDuoc[]; dong: () => Promise<void> }

/** Máy chủ giả: ghi mọi yêu cầu nhận được (gồm cả khi bị hủy giữa chừng). */
export async function mayGia(xl: (req: http.IncomingMessage, res: http.ServerResponse, n: NhanDuoc) => void | Promise<void>): Promise<MayGia> {
  kiemCloseDuThan()
  const nhan: NhanDuoc[] = []
  const s = http.createServer((req, res) => {
    const n: NhanDuoc = { method: req.method ?? '', url: req.url ?? '', headers: req.headers, body: '', huy: false }
    nhan.push(n)
    res.on('close', () => {
      if (!res.writableFinished) {
        n.huy = true
        n.huyLuc = Date.now()
      }
    })
    const phan: Buffer[] = []
    req.on('data', (d) => phan.push(d))
    req.on('end', () => {
      n.body = Buffer.concat(phan).toString('utf8')
      void xl(req, res, n)
    })
  })
  await new Promise<void>((ok) => s.listen(0, '127.0.0.1', () => ok()))
  const port = (s.address() as AddressInfo).port
  const dong = () =>
    new Promise<void>((ok) => {
      DANG_MO.delete(dong)
      if (!s.listening) return ok()
      s.close(() => ok())
      s.closeAllConnections()
    })
  DANG_MO.add(dong)
  return { url: `http://127.0.0.1:${port}`, port, nhan, dong }
}

export const cho = (ms: number) => new Promise((ok) => setTimeout(ok, ms))

export const choiceOk = (content = 'xin chào') => ({
  id: 'goc-1',
  object: 'chat.completion',
  created: 1,
  model: 'm',
  choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
  usage: { prompt_tokens: 3, completion_tokens: 2, total_tokens: 5 }
})

export function traJson(res: http.ServerResponse, status: number, o: unknown, h: Record<string, string> = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json', ...h })
  res.end(JSON.stringify(o))
}

export type BoThu = {
  cong: Cong
  port: number
  token: { gia: string | null }
  keys: KeyCong[]
  models: Set<string>
  chuoi: Record<string, Chuoi>
  nganSach: { key: number; nha: number; tong: number }
  logs: string[]
  che: BoChe
  dong: () => Promise<void>
}

// Node phát close cả khi đã nhận đủ thân POST. Nếu nhầm là khách ngắt thì cổng
// không trả lời, mỗi phép thử HTTP nối tiếp lại chờ hết hạn socket.
export function kiemCloseDuThan(): void {
  const req = Object.assign(new EventEmitter(), { complete: true }) as http.IncomingMessage
  const res = new EventEmitter() as http.ServerResponse
  const ctl = new AbortController()
  const lyDo: string[] = []
  khachDaNgat(req, res, ctl, (ma) => lyDo.push(ma))
  req.emit('close')
  assert.equal(ctl.signal.aborted, false, 'req.close sau khi nhận đủ thân không được hủy lượt')
  assert.deepEqual(lyDo, [])
}

/** Dựng cổng thật (node:http trên 127.0.0.1, cổng ngẫu nhiên) trỏ các nhà sang máy chủ giả. */
export async function dungCong(o: {
  baseUrl: Partial<Record<IdNha, string>>
  keys?: KeyCong[]
  models?: string[]
  chuoi?: Record<string, Chuoi>
  cfg?: Partial<CauHinhCong>
  now?: () => number
  /** Đồng hồ đơn điệu; không truyền thì đi cùng `now` giả. */
  mono?: () => number
  /** Đồng hồ khởi động (chạy cả lúc máy ngủ); mặc định = đồng hồ đơn điệu (máy không ngủ). */
  khoiDong?: () => number
  /** Cổng báo lượt gọi hoàn tất hợp lệ (worker ghi `kiemDat`). */
  daXacThuc?: (id: string) => void
}): Promise<BoThu> {
  const che = new BoChe()
  const token = { gia: tokenGia() as string | null }
  che.them(token.gia)
  const keys = o.keys ?? []
  for (const k of keys) che.them(k.khoa)
  const models = new Set(o.models ?? [])
  const chuoi = o.chuoi ?? {}
  const nganSach = { key: 500, nha: 1000, tong: 2000 }
  const logs: string[] = []
  const nguon: NguonCong = {
    token: () => token.gia,
    keys: () => keys,
    models: () => models,
    chuoi: () => chuoi,
    nganSach: () => nganSach,
    daXacThuc: o.daXacThuc
  }
  // URL thật của nhà qua cổng nơi nhận rồi mới đổi sang máy giả (goi-ra.ts `doiDich`, chỉ phép thử).
  const goiRa = taoGoiRa(dichNha, { doiDich: doiDichThu(o.baseUrl as Record<string, string>), dichThu: () => Object.values(o.baseUrl) as string[] })
  const cong = new Cong({ ...CAU_HINH_MAC_DINH, cong: 0, ...o.cfg }, nguon, goiRa, che, o.now ?? Date.now, (s) => logs.push(che.day(s)), undefined, o.mono ?? o.now, o.khoiDong ?? o.mono ?? o.now)
  await cong.nghe()
  const dong = async () => {
    DANG_MO.delete(dong)
    await cong.dong()
  }
  DANG_MO.add(dong)
  return { cong, port: cong.diaChi!.port, token, keys, models, chuoi, nganSach, logs, che, dong }
}

export type TraVe = { status: number; headers: http.IncomingHttpHeaders; body: string }

/** Gọi cổng bằng node:http (Host và Bearer mặc định đúng). */
export function goiCong(
  b: { port: number; token: { gia: string | null } },
  o: { method?: string; path?: string; body?: unknown; headers?: Record<string, string>; token?: string | null; host?: string; hanChoMs?: number } = {}
): Promise<TraVe> {
  return new Promise((ok, loi) => {
    const headers: Record<string, string> = { Host: o.host ?? `127.0.0.1:${b.port}`, ...o.headers }
    const tk = o.token === undefined ? b.token.gia : o.token
    if (tk) headers.Authorization = `Bearer ${tk}`
    const than = o.body === undefined ? undefined : typeof o.body === 'string' ? o.body : JSON.stringify(o.body)
    if (than !== undefined) headers['Content-Type'] = 'application/json'
    const req = http.request({ host: '127.0.0.1', port: b.port, method: o.method ?? (than ? 'POST' : 'GET'), path: o.path ?? '/v1/chat/completions', headers, agent: false }, (res) => {
      const phan: Buffer[] = []
      res.on('data', (d) => phan.push(d))
      res.on('end', () => ok({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(phan).toString('utf8') }))
      res.on('error', loi)
    })
    req.on('error', loi)
    // Cổng không trả lời thì phép thử TRƯỢT sau thời hạn (mặc định 5 giây), không treo (gặp 17/12/2026 khi chạy ca cố ý sai).
    req.setTimeout(o.hanChoMs ?? 5_000, () => req.destroy(new Error('goiCong_qua_gio')))
    req.end(than)
  })
}

/** Gửi văn bản HTTP thô (để thử header lặp). */
export function guiTho(port: number, tho: string): Promise<string> {
  return new Promise((ok) => {
    const s = net.connect(port, '127.0.0.1', () => s.write(tho))
    const phan: Buffer[] = []
    s.on('data', (d) => phan.push(d as Buffer))
    s.on('close', () => ok(Buffer.concat(phan).toString('utf8')))
    s.on('error', () => ok(Buffer.concat(phan).toString('utf8')))
    setTimeout(() => s.destroy(), 3000)
  })
}

export const maLoiCua = (t: TraVe) => {
  try {
    return JSON.parse(t.body).error?.code as string | undefined
  } catch {
    return undefined
  }
}

/** Key như kho cấp cho cổng: có ghim nhà trong kho bí mật (thiếu ghim thì cổng không gửi: kiểm mù PR #8, NẶNG). */
/** Nơi nhận của các nhà, viết CỐ ĐỊNH (không gọi hàm của mã chạy thật: phép thử cổng nơi nhận không được tự đúng vòng). */
export const GOC_THU: Readonly<Record<string, string>> = {
  google: 'https://generativelanguage.googleapis.com',
  groq: 'https://api.groq.com',
  nvidia: 'https://integrate.api.nvidia.com',
  openrouter: 'https://openrouter.ai',
  cerebras: 'https://api.cerebras.ai',
  mistral: 'https://api.mistral.ai',
  zai: 'https://api.z.ai',
  cloudflare: 'https://api.cloudflare.com',
  sambanova: 'https://api.sambanova.ai',
  cohere: 'https://api.cohere.ai',
  alibaba: 'https://dashscope-intl.aliyuncs.com',
  nebius: 'https://api.tokenfactory.nebius.com'
}
export const keyCua = (nha: IdNha, id: string, them: Partial<KeyCong> = {}): KeyCong => ({ id, nha, khoa: keyGia(), bat: true, ghim: { nha, goc: GOC_THU[nha] }, ...them })

/** KhoKey cho phép thử đơn vị: dựng kho ghi (KhoGhi) quanh storage giả như worker làm. */
export function khoKeyThu(
  orca: { host: HostKho; secrets: BiMat; storage: { get(k: string): Promise<unknown>; set(k: string, v: any): Promise<void>; keys?(): Promise<string[]> } },
  che: BoChe,
  ghiCred: GhiCred,
  now?: () => number
): KhoKey {
  const st = orca.storage
  const goc = { get: (k: string) => st.get(k), set: (k: string, v: any) => st.set(k, v), keys: async () => (st.keys ? st.keys() : []) }
  let kho: KhoKey | null = null
  const luu = new KhoGhi(goc, (s) => che.coManh(s), () => kho?.napDu ?? false, new Set(['keyApi.trangThai']))
  kho = new KhoKey({ host: orca.host, secrets: orca.secrets }, luu, che, ghiCred, now)
  return kho
}
