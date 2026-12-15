// Hợp đồng panel <-> worker của plugin thăm dò GĐ0.
export {}

type Json = null | boolean | number | string | Json[] | { [k: string]: Json }

declare module 'orca' {
  interface PluginRequests {
    /** (a) Worker có đọc được tệp ngoài thư mục plugin không. */
    'gd0.a': { output: Json }
    /** (b) Bộ ghép phiên Orca -> tệp nhật ký. */
    'gd0.b': { output: Json }
  }
}
