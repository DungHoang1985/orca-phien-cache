// Bảng "Phiên & cache" (GĐ3): trang tổng mọi agent, và trang chi tiết một phiên.
// Không có DOM, không hook: trạng thái trong atom. Số liệu do worker tính (phien.ds, phien.chiTiet);
// bảng không tự hỏi lại theo giờ, chỉ hỏi khi worker báo `phien.doi`. Đồng hồ đếm ngược dùng
// RelativeTime (Orca tự cập nhật), không đếm bằng tay.
//
// Biểu đồ vẽ bằng Box theo phần trăm: Orca không nhận SVG trong bảng components (đo ở GĐ0).
import {
  atom,
  Badge,
  Box,
  Callout,
  EmptyState,
  Heading,
  Button,
  KeyValue,
  plugin,
  read,
  RelativeTime,
  Row,
  set,
  Spinner,
  Stack,
  Text,
  type PanelContext
} from 'orca'
import { hourMinute } from './core/insights'
import { k } from './core/dinh-dang'
import { canBaoSapNguoi, GIA_DOC_CACHE, type CuaSoHanMuc, type HanMucCodex } from './model'
import './protocol'
import type { ChiTiet, DongTom } from './theo-doi'

type Tone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger'

export const dsAtom = atom<DongTom[] | null>(null)
/** Phiên đang xem chi tiết (sessionId); null là trang tổng. */
export const chonAtom = atom<string | null>('chon', null, { persist: 'plugin' })
export const chiTietAtom = atom<ChiTiet | null | 'dang-tai'>(null)
const loiAtom = atom<string | null>(null)
const TEN: Record<string, string> = { claude: 'Claude', codex: 'Codex', antigravity: 'Antigravity' }
const ten = (a: string) => TEN[a] ?? a

const TRANG_THAI: Record<DongTom['trangThai'], { chu: string; tone: Tone }> = {
  working: { chu: 'đang chạy', tone: 'accent' },
  waiting: { chu: 'chờ anh', tone: 'warning' },
  blocked: { chu: 'chờ duyệt', tone: 'warning' },
  done: { chu: 'đang nghỉ', tone: 'neutral' }
}

const TINH_TRANG: Record<Exclude<DongTom['tinhTrang'], 'theo-doi'>, string> = {
  'chua-nhan-ra': 'Chưa nhận ra nhật ký của phiên này',
  'khong-ho-tro': 'Chưa hỗ trợ loại agent này',
  'khong-co-du-lieu': 'Nhật ký không ghi số token',
  'chua-co-buoc': 'Chưa có lượt nào',
  'khong-theo-doi-duoc': 'Không theo dõi được (máy khác/WSL)'
}

/** Nhãn cache: chữ và màu. Codex/Antigravity không có hạn cache biết chắc. */
export function nhanCache(d: DongTom): { chu: string; tone: Tone } | null {
  if (d.tinhTrang !== 'theo-doi') return null
  switch (d.cache?.kind) {
    case 'warm':
      return { chu: d.cache.uocLuong ? 'ấm (ước lượng)' : 'cache ấm', tone: 'success' }
    case 'low':
      if (d.trangThai === 'done' || d.lichTuDong) return { chu: 'còn ấm ít phút', tone: 'neutral' }
      return { chu: d.cache.uocLuong ? 'sắp nguội (ước lượng)' : 'sắp nguội', tone: 'danger' }
    case 'cold':
      return { chu: d.cache.uocLuong ? 'đã nguội (ước lượng)' : 'đã nguội', tone: 'neutral' }
    case undefined:
      return d.agent === 'claude' ? { chu: 'chưa rõ hạn', tone: 'neutral' } : { chu: 'hạn cache không rõ', tone: 'neutral' }
    default:
      return { chu: 'chưa rõ hạn', tone: 'neutral' }
  }
}

const nguCanhChu = (d: DongTom) =>
  d.nguCanh === undefined
    ? undefined
    : `ngữ cảnh ${k(d.nguCanh)}${d.cuaSo ? ` / ${k(d.cuaSo)} (${Math.round((d.nguCanh / d.cuaSo) * 100)}%)` : ''} token`

/** Tên ngắn của cửa sổ hạn mức Codex: 300 phút → «5h», 10080 phút → «7d». */
const tenCuaSo = (phut: number | undefined, macDinh: string): string => {
  if (!phut) return macDinh
  if (phut % 1440 === 0) return `${phut / 1440}d`
  if (phut % 60 === 0) return `${phut / 60}h`
  return `${phut}m`
}

/** Chuỗi tóm tắt hạn mức Codex cục bộ (vd «hạn mức 5h 46% · 7d 42%»). */
export function nhanHanMucCodex(hm: HanMucCodex | undefined, now = Date.now()): { chu: string; tone: Tone; cu?: string } | null {
  if (!hm || (!hm.chinh && !hm.phu)) return null
  const phan: string[] = []
  const cu: string[] = []
  let maxPct = 0
  const muc = (c: CuaSoHanMuc | undefined, md: string) => {
    if (!c) return
    const ten = tenCuaSo(c.phut, md)
    if (c.datLaiLuc !== undefined && c.datLaiLuc <= now) {
      cu.push(ten)
      return
    }
    phan.push(`${ten} ${c.daDung}%`)
    maxPct = Math.max(maxPct, c.daDung)
  }
  muc(hm.chinh, '5h')
  muc(hm.phu, '7d')
  const daDatLai = `${cu.join(' · ')} đã đặt lại, chờ số mới`
  if (!phan.length) return { chu: `hạn mức ${daDatLai}`, tone: 'neutral' }
  const tone: Tone = maxPct >= 95 ? 'danger' : maxPct >= 80 ? 'warning' : 'neutral'
  const gio = hm.luc !== undefined ? ` · đo lúc ${hourMinute(hm.luc)}` : ''
  return { chu: `hạn mức ${phan.join(' · ')}${gio}`, tone, ...(cu.length ? { cu: daDatLai } : {}) }
}

/** Một câu "nên làm gì" ngắn cho trang tổng (phản biện GĐ3: lời khuyên không được chôn ở trang chi tiết). */
export function nenLamNgan(d: DongTom): string | undefined {
  if (d.tinhTrang !== 'theo-doi') return undefined
  const dongTu = d.cache?.uocLuong ? 'có thể phải nạp lại' : 'phải ghi lại'
  const so = d.nguCanh && d.nguCanh > 0 ? ` khoảng ${k(d.nguCanh).replace(/,0+(?=[KM]$)/, '')} token` : ''
  if (baoDong(d)) return 'Nhắn tiếp trước khi cache nguội' + (so ? `: để nguội ${dongTu}${so}` : '')
  if (d.cache?.kind === 'cold') return `Cache đã nguội: lần nhắn tới ${dongTu}${so}`
  if (d.mucNguCanh === 2) return 'Nên mở phiên mới'
  if (d.mucNguCanh === 1) return 'Xong việc thì /compact'
  return undefined
}

/**
 * Báo động (anh Dũng 16/12/2026; Item 59 21/12/2026): cache còn khoảng 10 phút (ngưỡng do worker tính,
 * `loaiCache`) mà agent không đang chạy, chưa xong việc (`done`), và không phải cuộc chạy lịch tự động.
 * Dòng đổi nền đỏ; Orca không có kiểu nhấp nháy cho bảng components.
 */
export const baoDong = (d: DongTom) => canBaoSapNguoi(d)

/** Lịch tự động vẫn có thể cần người duyệt. */
export const canChuY = (d: DongTom) =>
  baoDong(d) || d.trangThai === 'waiting' || d.trangThai === 'blocked'

async function taiDs(): Promise<void> {
  try {
    set(dsAtom, await plugin.request('phien.ds'))
    set(loiAtom, null)
  } catch (e) {
    set(loiAtom, String((e as { code?: string }).code ?? 'loi'))
  }
}

async function taiChiTiet(id: string): Promise<void> {
  let kq: ChiTiet | null
  try {
    kq = await plugin.request('phien.chiTiet', { sessionId: id })
  } catch {
    kq = null
  }
  // Trả lời về muộn của phiên cũ không được ghi đè phiên đang chọn, hay trang tổng (Codex review GĐ3).
  if (read(chonAtom) === id) set(chiTietAtom, kq)
}

export function moChiTiet(id: string): void {
  set(chonAtom, id)
  set(chiTietAtom, 'dang-tai')
  void taiChiTiet(id)
}

function veTrangTong(): void {
  set(chonAtom, null)
  set(chiTietAtom, null)
}

export function setup(ctx: PanelContext): void {
  ctx.subscriptions.push(
    plugin.on('phien.doi', () => {
      void taiDs()
      const id = read(chonAtom)
      if (id) void taiChiTiet(id)
    })
  )
  void taiDs()
  const id = read(chonAtom)
  if (id) {
    set(chiTietAtom, 'dang-tai')
    void taiChiTiet(id)
  }
}

// ---------- trang tổng ----------

function DongPhien(props: { d: DongTom }) {
  const d = props.d
  const tt = TRANG_THAI[d.trangThai]
  const nc = nhanCache(d)
  const hm = nhanHanMucCodex(d.hanMucCodex)
  const coChiTiet = d.tinhTrang === 'theo-doi' && !!d.sessionId
  const moTa = d.tinhTrang !== 'theo-doi' ? TINH_TRANG[d.tinhTrang] : nguCanhChu(d)
  const nen = nenLamNgan(d)
  // Mỗi phiên một ô có viền, cách nhau (góp ý anh Dũng 15/12/2026: không chia ô thì rối mắt).
  // Phiên cần chú ý có viền màu cảnh báo.
  return (
    <Box border={baoDong(d) ? 'danger' : canChuY(d) ? 'warning' : true} background={baoDong(d) ? 'danger' : undefined} radius="md" padding="sm" gap="xs">
      <Row justify="between" align="center" gap="xs">
        <Text weight="semibold" truncate>{`${ten(d.agent)} · ${d.workspace}`}</Text>
        {coChiTiet ? (
          <Button key={`ct-${d.sessionId}`} variant="ghost" size="xs" onPress={() => moChiTiet(d.sessionId!)}>
            Chi tiết ›
          </Button>
        ) : null}
      </Row>
      {moTa ? (
        <Text size="xs" muted>
          {moTa}
        </Text>
      ) : null}
      <Row gap="xs" wrap>
        <Badge tone={tt.tone}>{tt.chu}</Badge>
        {d.lichTuDong ? <Badge tone="neutral">lịch tự động</Badge> : null}
        {nc ? <Badge tone={nc.tone}>{nc.chu}</Badge> : null}
        {d.tyLeTrung !== undefined ? <Badge tone="neutral">{`dùng lại cache ${Math.round(d.tyLeTrung * 100)}%`}</Badge> : null}
        {hm?.cu ? <Text muted size="xs">{hm.cu}</Text> : null}
        {hm ? <Badge tone={hm.tone}>{hm.chu}</Badge> : null}
      </Row>
      {(d.cache?.kind === 'warm' || d.cache?.kind === 'low') && d.cache.hetLuc ? (
        <Text size="xs" muted={!baoDong(d)} tone={baoDong(d) ? 'danger' : undefined} weight={baoDong(d) ? 'semibold' : undefined}>
          {baoDong(d) ? '⚠ Cache sắp nguội, hết hạn ' : 'Cache hết hạn '}
          <RelativeTime at={d.cache.hetLuc} />
        </Text>
      ) : null}
      {d.imTu ? (
        <Text size="xs" tone="warning">
          {d.soBuoc ? 'Đang chạy nhưng không có bước mới, im từ ' : 'Đang chạy, còn chờ bước đầu tiên, im từ '}
          <RelativeTime at={d.imTu} />
        </Text>
      ) : null}
      {d.cache?.kind === 'cold' ? (
        <Text size="xs" muted>
          Cache đã nguội{d.cache.hetLuc ? ' ' : ''}
          {d.cache.hetLuc ? <RelativeTime at={d.cache.hetLuc} /> : null}
        </Text>
      ) : null}
      {nen ? (
        <Text size="xs" tone={baoDong(d) ? 'danger' : d.cache?.kind === 'low' || d.mucNguCanh === 2 ? 'warning' : undefined}>
          {`→ ${nen}`}
        </Text>
      ) : null}
    </Box>
  )
}

function TrangTong() {
  const ds = read(dsAtom)
  const loi = read(loiAtom)
  if (loi && !ds) return <Callout tone="danger" title="Không hỏi được worker">Mã lỗi: {loi}</Callout>
  const cu = loi ? <Callout tone="warning" title="Số liệu có thể đã cũ">Lần hỏi worker gần nhất lỗi (mã {loi}).</Callout> : null
  if (!ds) return <Spinner label="Đang đọc nhật ký các agent" />
  if (ds.length === 0)
    return (
      <EmptyState
        title="Không có agent nào đang chạy"
        description="Mở một agent trong Orca, bảng sẽ tự hiện phiên đó."
        icon="agent"
      />
    )
  const chuY = ds.filter(canChuY)
  return (
    <Stack gap="sm">
      {cu}
      {chuY.length > 0 ? (
        <Callout tone="warning" title={`${chuY.length} phiên cần chú ý`}>
          {chuY.map((d) => `${ten(d.agent)} · ${d.workspace}`).join(', ')}
        </Callout>
      ) : null}
      <Stack gap="sm">
        {ds.map((d, i) => (
          <DongPhien key={d.sessionId ?? `i${i}`} d={d} />
        ))}
      </Stack>
      <Text size="xs" muted>
        Chỉ Claude cho biết chắc cache còn bao lâu. Codex và Antigravity: hạn 30 phút là ước lượng (đo ngày 15/12/2026), không bảo đảm.
      </Text>
    </Stack>
  )
}

// ---------- trang chi tiết ----------

const TONE_NEN: Record<string, Tone> = { error: 'danger', warning: 'warning', success: 'success' }

/** Cột chồng một bước: đọc cache (xanh), ghi cache (vàng), đầu vào mới (đỏ), theo % bước lớn nhất. */
/**
 * Phần trăm nguyên của các đoạn trên một cột: đoạn khác 0 ít nhất 2% để còn thấy; tổng không vượt
 * phần của cột (làm tròn xuống, phần dôi lấy từ đoạn lớn nhất). Codex review GĐ3: làm tròn riêng
 * từng đoạn làm tổng lệch.
 */
export function chiaPhan(gt: number[], max: number): number[] {
  const tong = gt.reduce((a, x) => a + x, 0)
  if (max <= 0 || tong <= 0) return gt.map(() => 0)
  const cot = Math.max(1, Math.min(100, Math.round((tong / max) * 100)))
  const p = gt.map((x) => (x > 0 ? Math.max(2, Math.floor((x / tong) * cot)) : 0))
  let du = p.reduce((a, x) => a + x, 0) - cot
  while (du > 0) {
    const i = p.indexOf(Math.max(...p))
    if (p[i] <= 2) break
    p[i]--
    du--
  }
  return p
}

function Cot(props: { doc: number; ghi: number; moi: number; max: number }) {
  const [a, b, c] = chiaPhan([props.doc, props.ghi, props.moi], props.max)
  const w = (x: number) => `${x}%` as const
  return (
    <Box direction="row" width="100%" height={8}>
      {a > 0 ? <Box width={w(a)} height={8} background="success" border="success" /> : null}
      {b > 0 ? <Box width={w(b)} height={8} background="warning" border="warning" /> : null}
      {c > 0 ? <Box width={w(c)} height={8} background="danger" border="danger" /> : null}
    </Box>
  )
}

/** Ô màu chú thích, cùng kiểu với cột (không dùng Badge: dễ tưởng là nút). */
function ChuThich(props: { tone: Tone; chu: string }) {
  return (
    <Row gap="xs" align="center">
      <Box width={10} height={10} background={props.tone} border={props.tone} />
      <Text size="xs">{props.chu}</Text>
    </Row>
  )
}

function TrangChiTiet(props: { id: string }) {
  const ct = read(chiTietAtom)
  const dau = (tieuDe: string) => (
    <Row gap="xs" align="center">
      <Button variant="ghost" size="sm" onPress={veTrangTong}>
        ‹ Trang tổng
      </Button>
      <Heading level={2}>{tieuDe}</Heading>
    </Row>
  )
  if (ct === 'dang-tai') return <Stack gap="sm">{dau('Chi tiết')}<Spinner label="Đang đọc phiên" /></Stack>
  if (!ct)
    return (
      <Stack gap="sm">
        {dau('Chi tiết')}
        <EmptyState title="Phiên này không còn được theo dõi" description="Agent đã đóng, hoặc đã xong quá 2 giờ." icon="info" />
      </Stack>
    )
  const d = ct.dong
  const nc = nhanCache(d)
  const hm = nhanHanMucCodex(d.hanMucCodex)
  const max = Math.max(1, ...ct.buoc.map((b) => b.doc + b.ghi + b.moi))
  const items: { label: string; value: string | number | null; tone?: Tone }[] = [
    { label: 'Trạng thái', value: TRANG_THAI[d.trangThai].chu },
    { label: 'Cache', value: nc?.chu ?? '—', tone: nc?.tone },
    { label: 'Ngữ cảnh', value: d.nguCanh === undefined ? '—' : `${k(d.nguCanh)}${d.cuaSo ? ` / ${k(d.cuaSo)} (${Math.round((d.nguCanh / d.cuaSo) * 100)}%)` : ''}`, tone: d.mucNguCanh === 2 ? 'danger' : d.mucNguCanh === 1 ? 'warning' : undefined },
    { label: 'Dùng lại cache', value: d.tyLeTrung === undefined ? '—' : `${Math.round(d.tyLeTrung * 100)}%` },
    ...(hm?.cu ? [{ label: 'Hạn mức Codex', value: hm.cu }] : []),
    ...(hm ? [{ label: `Hạn mức Codex${d.hanMucCodex?.goi ? ` (${d.hanMucCodex.goi})` : ''}`, value: hm.chu.replace(/^hạn mức /, ''), tone: hm.tone }] : []),
    { label: 'Giá đọc lại cache', value: `${String(GIA_DOC_CACHE[d.agent as keyof typeof GIA_DOC_CACHE] ?? '—').replace('.', ',')} × giá đầu vào` },
    { label: 'Model', value: d.model ?? '—' },
    { label: 'Số bước đang giữ', value: d.soBuoc }
  ]
  return (
    <Stack gap="md">
      {dau(`${ten(d.agent)} · ${d.workspace}`)}
      {(d.cache?.kind === 'warm' || d.cache?.kind === 'low') && d.cache.hetLuc ? (
        <Text>
          Cache nguội <RelativeTime at={d.cache.hetLuc} />
        </Text>
      ) : null}
      {ct.nenLam.slice(0, 3).map((x, i) => (
        <Callout key={`n${i}`} tone={TONE_NEN[x.tone] ?? 'neutral'} title={x.title}>
          {x.detail ?? ''}
        </Callout>
      ))}
      <KeyValue items={items} />
      <Heading level={3}>{`${ct.buoc.length} bước gần nhất`}</Heading>
      <Row gap="sm" wrap>
        <ChuThich tone="success" chu="đọc lại từ cache (rẻ)" />
        <ChuThich tone="warning" chu="ghi vào cache" />
        <ChuThich tone="danger" chu="đầu vào mới (đắt)" />
      </Row>
      <Stack gap="xs">
        {ct.buoc.map((b, i) => (
          <Cot key={`b${i}`} doc={b.doc} ghi={b.ghi} moi={b.moi} max={max} />
        ))}
      </Stack>
      <Text size="xs" muted>
        Mỗi dòng là một lần gọi model, cũ ở trên, mới ở dưới. Độ dài theo bước lớn nhất ({k(max)} token). Phần đỏ càng dài càng tốn.
      </Text>
    </Stack>
  )
}

export default function Panel() {
  const id = read(chonAtom)
  return (
    <Box padding="sm">
      {id ? <TrangChiTiet id={id} /> : (
        <Stack gap="sm">
          <Heading level={2}>Phiên & cache</Heading>
          <TrangTong />
        </Stack>
      )}
    </Box>
  )
}
