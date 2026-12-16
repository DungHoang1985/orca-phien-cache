// Quét CẢ tệp nhật ký một lần tìm lệnh giao việc (Codex review gd5, 16/12/2026): lần đầu plugin chỉ
// đọc phần đuôi (2 MiB, tối đa 200 bước), nên phiên đã giao việc từ lâu mà sau đó không giao lại sẽ
// không được nhận là điều phối. Chỉ worker dùng (có `node:`).
//
// Rẻ: đọc tuần tự, chỉ phân tích dòng có chữ "orchestration" (hiếm). Không giữ chữ nào.
import { createReadStream } from 'node:fs'
import { createInterface } from 'node:readline'

export async function quetDieuPhoi(file: string, coDieuPhoi: (dong: string) => boolean): Promise<boolean> {
  const rl = createInterface({ input: createReadStream(file, { encoding: 'utf8' }), crlfDelay: Infinity })
  try {
    for await (const dong of rl) if (dong.includes('orchestration') && coDieuPhoi(dong + '\n')) return true
    return false
  } finally {
    rl.close()
  }
}
