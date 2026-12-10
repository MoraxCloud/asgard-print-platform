// 示例模板地址：把当前示例 id 挂到请求路径末段，复制地址即可直达该模板。
// 本文件（apps/vue3）是唯一源，改动后运行 npm run samples:demos 同步到其余三宿主；其余三份请勿手改。
// 纯函数负责解析/拼接，浏览器薄封装只做 replaceState，便于 Node 单测。

/** 取路径末段命中示例 id 则返回该 id，否则 null（根路径、宿主目录名都不会误判） */
export function sampleIdFromPath(pathname, ids) {
  const parts = String(pathname || '/').split('/').filter(Boolean)
  // 直接访问 /<id>/index.html 时把入口文件名去掉，仍能识别示例 id
  if (parts.length && parts[parts.length - 1].toLowerCase() === 'index.html') parts.pop()
  if (!parts.length) return null
  let last = parts[parts.length - 1]
  try {
    last = decodeURIComponent(last)
  } catch {
    return null
  }
  return ids.includes(last) ? last : null
}

/** 宿主基址 + 示例 id → /<base>/<id>/（base 缺尾斜杠时补上，根基址不重复斜杠） */
export function buildSampleUrl(base, id) {
  const prefix = String(base || '/').replace(/\/+$/, '')
  return `${prefix}/${id}/`
}

/** 浏览器：把地址替换为当前示例，保留查询串与 hash，不新增历史记录、不影响后退 */
export function syncSampleUrl(base, id) {
  const url = `${buildSampleUrl(base, id)}${window.location.search}${window.location.hash}`
  window.history.replaceState(null, '', url)
}

/**
 * 模板里的相对图片（如 images/goods-1.png）按文档地址解析，设计画布直接画出原 src。
 * 分享地址多了一层 <id>/，不钉住基址就会解析成 <id>/images/... 而 404。
 * 用 <base> 把文档基址固定回宿主目录，模板 JSON 保持原样（不写入宿主相关的绝对地址）。
 */
export function pinDocumentBase(base) {
  if (document.querySelector('base[data-sample-base]')) return
  const el = document.createElement('base')
  el.href = String(base || '/')
  el.dataset.sampleBase = ''
  document.head.prepend(el)
}
