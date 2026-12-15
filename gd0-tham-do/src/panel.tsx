// Bảng thăm dò GĐ0 (c). Đã đo bằng `plugin check` ngày 15/12/2026: Image từ chối SVG (tệp hay
// data: URL), nhận PNG trong plugin. Nên thử vẽ biểu đồ cột chồng bằng Box (độ rộng %).
import { atom, Box, Button, Heading, Image, KeyValue, plugin, read, set, Stack, Text } from 'orca'

const ketQua = atom<Record<string, string> | null>(null)

async function chay(): Promise<void> {
  const b = (await plugin.request('gd0.b')) as { tong?: Record<string, unknown>; csdl?: { ok: boolean } }
  set(ketQua, { csdl: String(b?.csdl?.ok), tong: JSON.stringify(b?.tong ?? {}) })
}

/** Một cột chồng: đọc cache / ghi cache / đầu vào mới, theo phần trăm. */
function Cot(props: { doc: number; ghi: number; moi: number }) {
  return (
    <Box direction="row" width="100%" height={14} radius="sm" border>
      <Box width={`${props.doc}%`} height={14} background="success" />
      <Box width={`${props.ghi}%`} height={14} background="warning" />
      <Box width={`${props.moi}%`} height={14} background="danger" />
    </Box>
  )
}

export default function Panel() {
  const kq = read(ketQua)
  return (
    <Stack gap="md">
      <Heading>GĐ0 thăm dò</Heading>
      <Text size="xs">1. Image từ tệp PNG trong plugin:</Text>
      <Image src="assets/thu.png" alt="thử PNG" size="sm" />
      <Text size="xs">2. Cột chồng bằng Box (70 / 20 / 10):</Text>
      <Cot doc={70} ghi={20} moi={10} />
      <Cot doc={10} ghi={5} moi={85} />
      <Button onPress={chay}>Chạy bộ ghép</Button>
      {kq ? <KeyValue items={Object.entries(kq).map(([label, value]) => ({ label, value }))} /> : null}
    </Stack>
  )
}
