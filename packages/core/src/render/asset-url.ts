// 资源地址解析：图片元素与表格图片单元格共用同一套 baseUrl 语义。

const ABSOLUTE_URL = /^([a-z][a-z\d+\-.]*:|\/\/)/i

/**
 * 按渲染端 baseUrl 解析非绝对资源地址：
 * - 空地址、绝对 URL、协议相对 `//host/...` 原样返回；
 * - `/images/a.png` 与 `images/a.png` 都拼到 baseUrl 下；
 * - baseUrl 末尾斜杠归一，避免 `//`。
 */
export function resolveAssetUrl(src: string, baseUrl?: string): string {
  if (!src || !baseUrl || ABSOLUTE_URL.test(src)) return src
  return baseUrl.replace(/\/+$/, '') + (src.startsWith('/') ? src : `/${src}`)
}
