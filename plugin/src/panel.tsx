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
  List,
  ListItem,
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
import { k } from './core/dinh-dang'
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
  done: { chu: 'xong lượt', tone: 'neutral' }
}

const TINH_TRANG: Record<Exclude<DongTom['tinhTrang'], 'theo-doi'>, string> = {
  'chua-nhan-ra': 'Chưa nhận ra nhật ký của phiên này',
  'khong-ho-tro': 'Chưa hỗ trợ loại agent này',
  'khong-co-du-lieu': 'Nhật ký không ghi số token',
  'chua-co-buoc': 'Chưa có lượt nào',
  'khong-theo-doi-duoc': 'Không theo dõi được (máy khác/WSL)'
}

/** Nhãn cache: chữ và màu. Codex/Antigravity không có hạn cache biết chắc. */
function nhanCache(d: DongTom): { chu: string; tone: Tone } | null {
  if (d.tinhTrang !== 'theo-doi') return null
  switch (d.cache?.kind) {
    case 'warm':
      return { chu: 'cache ấm', tone: 'success' }
    case 'low':
      return { chu: 'sắp nguội', tone: 'warning' }
    case 'cold':
      return { chu: 'cache nguội', tone: 'danger' }
    case undefined:
      return d.agent === 'claude' ? { chu: 'chưa rõ hạn', tone: 'neutral' } : { chu: 'không đếm ngược', tone: 'neutral' }
    default:
      return { chu: 'chưa rõ hạn', tone: 'neutral' }
  }
}

const nguCanhChu = (d: DongTom) =>
  d.nguCanh === undefined
    ? undefined
    : `ngữ cảnh ${k(d.nguCanh)}${d.cuaSo ? ` / ${k(d.cuaSo)}` : ''}${d.mucNguCanh === 2 ? ' · nên mở phiên mới' : d.mucNguCanh === 1 ? ' · nên /compact' : ''}`

async function taiDs(): Promise<void> {
  try {
    set(dsAtom, await plugin.request('phien.ds'))
    set(loiAtom, null)
  } catch (e) {
    set(loiAtom, String((e as { code?: string }).code ?? 'loi'))
  }
}

async function taiChiTiet(id: string): Promise<void> {
  try {
    set(chiTietAtom, await plugin.request('phien.chiTiet', { sessionId: id }))
  } catch {
    set(chiTietAtom, null)
  }
}

function moChiTiet(id: string): void {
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
  const coChiTiet = d.tinhTrang === 'theo-doi' && !!d.sessionId
  const moTa =
    d.tinhTrang !== 'theo-doi'
      ? TINH_TRANG[d.tinhTrang]
      : nguCanhChu(d) // tỷ lệ trúng để thành nhãn riêng: bảng hẹp cắt mất cuối dòng mô tả
  return (
    <ListItem
      title={`${ten(d.agent)} · ${d.workspace}`}
      description={moTa}
      icon="agent"
      disabled={!coChiTiet}
      onPress={coChiTiet ? () => moChiTiet(d.sessionId!) : undefined}
    >
      <Row gap="xs" wrap>
        <Badge tone={tt.tone}>{tt.chu}</Badge>
        {nc ? <Badge tone={nc.tone}>{nc.chu}</Badge> : null}
        {d.tyLeTrung !== undefined ? <Badge tone="neutral">{`trúng ${Math.round(d.tyLeTrung * 100)}%`}</Badge> : null}
        {(d.cache?.kind === 'warm' || d.cache?.kind === 'low') && d.cache.hetLuc ? (
          <Text size="xs" muted>
            nguội <RelativeTime at={d.cache.hetLuc} />
          </Text>
        ) : null}
      </Row>
    </ListItem>
  )
}

function TrangTong() {
  const ds = read(dsAtom)
  const loi = read(loiAtom)
  if (loi && !ds) return <Callout tone="danger" title="Không hỏi được worker">Mã lỗi: {loi}</Callout>
  if (!ds) return <Spinner label="Đang đọc nhật ký các agent" />
  if (ds.length === 0)
    return (
      <EmptyState
        title="Không có agent nào đang chạy"
        description="Mở một agent trong Orca, bảng sẽ tự hiện phiên đó."
        icon="agent"
      />
    )
  const canChuY = ds.filter((d) => (d.cache?.kind === 'low' && d.trangThai !== 'working') || d.trangThai === 'waiting' || d.trangThai === 'blocked')
  return (
    <Stack gap="sm">
      {canChuY.length > 0 ? (
        <Callout tone="warning" title={`${canChuY.length} phiên cần chú ý`}>
          Phiên sắp nguội hoặc đang chờ anh được xếp lên đầu.
        </Callout>
      ) : null}
      <List label="Các phiên">
        {ds.map((d, i) => (
          <DongPhien key={d.sessionId ?? `i${i}`} d={d} />
        ))}
      </List>
      <Text size="xs" muted>
        Chỉ Claude có hạn cache biết chắc (đếm ngược). Codex chỉ ước lượng, Antigravity cache ngầm: chỉ đo tỷ lệ trúng.
      </Text>
    </Stack>
  )
}

// ---------- trang chi tiết ----------

const TONE_NEN: Record<string, Tone> = { error: 'danger', warning: 'warning', success: 'success' }

/** Cột chồng một bước: đọc cache (xanh), ghi cache (vàng), đầu vào mới (đỏ), theo % bước lớn nhất. */
function Cot(props: { doc: number; ghi: number; moi: number; max: number }) {
  const pc = (x: number) => `${Math.round((x / props.max) * 100)}%` as const
  return (
    <Box direction="row" width="100%" height={8}>
      {props.doc > 0 ? <Box width={pc(props.doc)} height={8} background="success" border="success" /> : null}
      {props.ghi > 0 ? <Box width={pc(props.ghi)} height={8} background="warning" border="warning" /> : null}
      {props.moi > 0 ? <Box width={pc(props.moi)} height={8} background="danger" border="danger" /> : null}
    </Box>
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
  const max = Math.max(1, ...ct.buoc.map((b) => b.doc + b.ghi + b.moi))
  const items: { label: string; value: string | number | null; tone?: Tone }[] = [
    { label: 'Trạng thái', value: TRANG_THAI[d.trangThai].chu },
    { label: 'Cache', value: nc?.chu ?? '—', tone: nc?.tone },
    { label: 'Ngữ cảnh', value: d.nguCanh === undefined ? '—' : `${k(d.nguCanh)}${d.cuaSo ? ` / ${k(d.cuaSo)}` : ''}`, tone: d.mucNguCanh === 2 ? 'danger' : d.mucNguCanh === 1 ? 'warning' : undefined },
    { label: 'Trúng cache', value: d.tyLeTrung === undefined ? '—' : `${Math.round(d.tyLeTrung * 100)}%` },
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
        <Badge tone="success">đọc cache</Badge>
        <Badge tone="warning">ghi cache</Badge>
        <Badge tone="danger">đầu vào mới</Badge>
      </Row>
      <Stack gap="xs">
        {ct.buoc.map((b, i) => (
          <Cot key={`b${i}`} doc={b.doc} ghi={b.ghi} moi={b.moi} max={max} />
        ))}
      </Stack>
      <Text size="xs" muted>
        Mỗi dòng là một lần gọi model, cũ ở trên, mới ở dưới. Độ dài theo bước lớn nhất ({k(max)} token).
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
