// 示例模板地址：把当前示例 id 挂到请求路径末段，复制地址即可直达该模板。
// 本文件（apps/vue3）是唯一源，改动后运行 npm run samples:demos 同步到其余三宿主；其余三份请勿手改。
// 纯函数负责解析/拼接，浏览器薄封装只做 replaceState，便于 Node 单测。

function segments(pathname) {
  return String(pathname || '/').split('/').filter(Boolean)
}

/** 取路径末段命中示例 id 则返回该 id，否则 null（根路径、宿主目录名都不会误判） */
export function sampleIdFromPath(pathname, ids) {
  const parts = segments(pathname)
  if (!parts.length) return null
  let last = parts[parts.length - 1]
  try {
    last = decodeURIComponent(last)
  } catch {
    return null
  }
  return ids.includes(last) ? last : null
}

/** 按当前路径拼出 <base><id>/：末段已是示例 id 则替换，否则追加 */
export function buildSampleUrl(pathname, id, ids) {
  const parts = segments(pathname)
  if (parts.length && ids.includes(parts[parts.length - 1])) parts.pop()
  const base = parts.length ? `/${parts.join('/')}/` : '/'
  return `${base}${id}/`
}

/** 浏览器：把地址替换为当前示例，保留查询串与 hash，不新增历史记录、不影响后退 */
export function syncSampleUrl(id, ids) {
  const url = `${buildSampleUrl(window.location.pathname, id, ids)}${window.location.search}${window.location.hash}`
  window.history.replaceState(null, '', url)
}
