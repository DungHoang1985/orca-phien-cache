// Đọc tệp nhật ký tiết kiệm (kế hoạch mục 4):
// - lần đầu chỉ đọc phần đuôi (mặc định 2 MiB), bỏ dòng đầu bị cắt;
// - các lần sau chỉ đọc phần mới thêm từ vị trí đã nhớ;
// - chỉ nhận tới dấu xuống dòng cuối: dòng ghi dở để lần sau đọc;
// - tệp bị ghi lại thì đọc lại từ đầu phần đuôi. Nhận ra bằng: tệp nhỏ hơn vị trí đã nhớ, HOẶC
//   32 byte ngay trước vị trí đã nhớ đã đổi (bắt được cả ghi lại cùng cỡ hay lớn hơn);
// - tệp không đổi `mtime:size` thì không đọc.
// Mọi phép tính vị trí làm trên BYTE (tìm byte 0x0A), không trên chuỗi: cắt giữa một ký tự
// UTF-8 nhiều byte không làm lệch vị trí (lỗi do Codex review bắt, 15/12/2026).
import { promises as fs } from 'node:fs'

export type ViTri = { offset: number; size: number; mtime: number; moc: string }

export type KetQuaDocTang = {
  /** Phần văn bản mới, chỉ gồm các dòng trọn vẹn (kết thúc bằng \n). Rỗng nếu không có gì mới. */
  text: string
  viTri: ViTri
  /** true nếu phải bỏ hết số đã có và dựng lại (lần đầu, hoặc tệp bị ghi lại). */
  docLai: boolean
}

export const DUOI_MAC_DINH = 2 * 1024 * 1024
const MOC = 32
const NL = 0x0a

async function docByte(fh: fs.FileHandle, start: number, end: number): Promise<Buffer> {
  const buf = Buffer.alloc(Math.max(0, end - start))
  if (buf.length > 0) await fh.read(buf, 0, buf.length, start)
  return buf
}

export async function docTang(file: string, truoc: ViTri | undefined, duoi = DUOI_MAC_DINH): Promise<KetQuaDocTang> {
  const st = await fs.stat(file)
  const size = st.size
  const mtime = st.mtimeMs
  if (truoc && truoc.size === size && truoc.mtime === mtime) {
    return { text: '', viTri: truoc, docLai: false }
  }
  const fh = await fs.open(file, 'r')
  try {
    let docLai = !truoc || size < truoc.offset
    if (!docLai && truoc) {
      const moc = await docByte(fh, Math.max(0, truoc.offset - MOC), truoc.offset)
      if (moc.toString('base64') !== truoc.moc) docLai = true
    }
    let start = docLai ? Math.max(0, size - duoi) : truoc!.offset
    let buf = await docByte(fh, start, size)
    if (docLai && start > 0) {
      // Đoạn đầu là phần sau của một dòng bị cắt: bỏ tới byte xuống dòng đầu tiên.
      const nl = buf.indexOf(NL)
      buf = nl < 0 ? Buffer.alloc(0) : buf.subarray(nl + 1)
      start = nl < 0 ? size : start + nl + 1
    }
    const cuoi = buf.lastIndexOf(NL)
    const tron = cuoi >= 0 ? buf.subarray(0, cuoi + 1) : Buffer.alloc(0)
    const offset = start + tron.length
    const moc = (await docByte(fh, Math.max(0, offset - MOC), offset)).toString('base64')
    return { text: tron.toString('utf8'), viTri: { offset, size, mtime, moc }, docLai }
  } finally {
    await fh.close()
  }
}
