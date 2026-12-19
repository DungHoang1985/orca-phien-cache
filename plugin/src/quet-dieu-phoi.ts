// Quét CẢ tệp nhật ký một lần tìm lệnh giao việc (Codex review gd5, 16/12/2026): lần đầu plugin chỉ
// đọc phần đuôi (2 MiB, tối đa 200 bước), nên phiên đã giao việc từ lâu mà sau đó không giao lại sẽ
// không được nhận là điều phối. Chỉ worker dùng (có `node:`).
//
// Rẻ: đọc tuần tự, chỉ phân tích dòng có chữ "orchestration" (hiếm). Không giữ chữ nào.
import { createReadStream } from 'node:fs'
import { createInterface } from 'node:readline'

export async function quetDieuPhoi(file: string, coDieuPhoi: (dong: string) => boolean): Promise<boolean> {
  return (await quetCaTep(file, [{ tu: 'orchestration', co: (d) => coDieuPhoi(d + '\n') }]))[0]
}

/**
 * Quét cả tệp một lần cho nhiều tiêu chí: mỗi tiêu chí chỉ xét dòng có chữ `tu` (rẻ), dừng sớm khi mọi
 * tiêu chí đã thấy. Tiêu chí chỉ để gom trạng thái theo thứ tự (luôn trả false, như dựng trạng thái nạp
 * dòng quy tắc ở theo-doi.ts) thì không bao giờ "thấy": khi có nó, quét luôn hết tệp.
 */
export async function quetCaTep(file: string, tieuChi: { tu: string; co: (dong: string) => boolean }[]): Promise<boolean[]> {
  const ra = tieuChi.map(() => false)
  const rl = createInterface({ input: createReadStream(file, { encoding: 'utf8' }), crlfDelay: Infinity })
  try {
    for await (const dong of rl) {
      tieuChi.forEach((t, i) => {
        if (!ra[i] && dong.includes(t.tu) && t.co(dong)) ra[i] = true
      })
      if (ra.every(Boolean)) break
    }
    return ra
  } finally {
    rl.close()
  }
}
