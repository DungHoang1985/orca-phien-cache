// Đọc tệp nhật ký tiết kiệm (kế hoạch mục 4):
// - lần đầu chỉ đọc phần đuôi (mặc định 2 MiB), bỏ dòng đầu bị cắt;
// - các lần sau chỉ đọc phần mới thêm từ vị trí đã nhớ;
// - chỉ nhận tới dấu xuống dòng cuối: dòng ghi dở để lần sau đọc;
// - tệp nhỏ đi so với vị trí đã nhớ (bị cắt hay ghi lại) thì đọc lại từ đầu phần đuôi;
// - tệp không đổi `mtime:size` thì không đọc.
import { promises as fs } from 'node:fs'

export type ViTri = { offset: number; size: number; mtime: number }

export type KetQuaDocTang = {
  /** Phần văn bản mới, chỉ gồm các dòng trọn vẹn (kết thúc bằng \n). Rỗng nếu không có gì mới. */
  text: string
  viTri: ViTri
  /** true nếu phải bỏ hết số đã có và dựng lại (lần đầu, hoặc tệp bị cắt ngắn). */
  docLai: boolean
}

export const DUOI_MAC_DINH = 2 * 1024 * 1024

export async function docTang(file: string, truoc: ViTri | undefined, duoi = DUOI_MAC_DINH): Promise<KetQuaDocTang> {
  const st = await fs.stat(file)
  const size = st.size
  const mtime = st.mtimeMs
  if (truoc && truoc.size === size && truoc.mtime === mtime) {
    return { text: '', viTri: truoc, docLai: false }
  }
  const docLai = !truoc || size < truoc.offset
  let start = docLai ? Math.max(0, size - duoi) : truoc!.offset
  const fh = await fs.open(file, 'r')
  try {
    const buf = Buffer.alloc(size - start)
    if (buf.length > 0) await fh.read(buf, 0, buf.length, start)
    let text = buf.toString('utf8')
    if (docLai && start > 0) {
      // Đoạn đầu là phần sau của một dòng bị cắt: bỏ tới dấu xuống dòng đầu tiên.
      const nl = text.indexOf('\n')
      if (nl < 0) return { text: '', viTri: { offset: start, size, mtime }, docLai }
      start += Buffer.byteLength(text.slice(0, nl + 1), 'utf8')
      text = text.slice(nl + 1)
    }
    const cuoi = text.lastIndexOf('\n')
    const tron = cuoi >= 0 ? text.slice(0, cuoi + 1) : ''
    const offset = start + Buffer.byteLength(tron, 'utf8')
    return { text: tron, viTri: { offset, size, mtime }, docLai }
  } finally {
    await fh.close()
  }
}
