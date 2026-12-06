// 三端字体取数：浏览器（Local Font Access）、桌面客户端（fonts.query）、服务端（render /fonts）。
// 三路互不依赖，任何一路失败都只影响自己那一列——调用方据此显示「不支持 / 离线 / 不可达」而不是「没有字体」。
import { normalizeFontQuery } from '@worm-print-platform/core'

export const FONT_SOURCE_IDS = ['browser', 'client', 'server']

/** 统一状态机：loading / ready / unsupported / denied / offline / error */
export function pendingFontSource() {
  return { status: 'loading', families: [], message: '' }
}

/** 浏览器：Local Font Access，非 Chromium 或用户拒绝授权时分别归类为 unsupported / denied */
export async function queryBrowserFonts() {
  const query = typeof window !== 'undefined' ? window.queryLocalFonts : undefined
  if (typeof query !== 'function') {
    return {
      status: 'unsupported',
      families: [],
      message: '当前浏览器不支持 Local Font Access（需 Chrome / Edge 等 Chromium 内核）',
    }
  }
  try {
    const fonts = await query.call(window)
    const families = []
    const seen = new Set()
    for (const font of fonts) {
      const family = typeof font?.family === 'string' ? font.family.trim() : ''
      if (!family) continue
      const key = normalizeFontQuery(family)
      if (!key || seen.has(key)) continue
      seen.add(key)
      families.push(family)
    }
    return { status: 'ready', families, message: '' }
  } catch (err) {
    const name = err?.name || ''
    if (name === 'NotAllowedError') {
      return { status: 'denied', families: [], message: '已拒绝字体授权：可在地址栏站点设置中重新允许' }
    }
    return { status: 'error', families: [], message: `字体枚举失败：${err?.message || name || '未知错误'}` }
  }
}

/** 客户端连接探测：弹框首次打开时连接可能仍在进行，短暂轮询等它就绪 */
const CLIENT_READY_TIMEOUT_MS = 6000
const CLIENT_READY_POLL_MS = 300

async function waitClientReady(client) {
  if (!client) return null
  if (client.status === 'connected') return client
  try {
    const deadline = Date.now() + CLIENT_READY_TIMEOUT_MS
    while (Date.now() < deadline) {
      if (client.status === 'connected') return client
      await new Promise(resolve => setTimeout(resolve, CLIENT_READY_POLL_MS))
    }
  } catch {
    // 轮询期间连接状态异常按未就绪处理
  }
  return client.status === 'connected' ? client : null
}

/** 桌面客户端：走打印客户端同一条 WebSocket（fonts.query），离线时给出明确状态 */
export async function queryClientFonts(client) {
  const ready = await waitClientReady(client)
  if (!ready) {
    return { status: 'offline', families: [], message: '打印客户端未连接：请启动桌面客户端后重试' }
  }
  try {
    const families = await client.listFonts()
    return { status: 'ready', families: Array.isArray(families) ? families : [], message: '' }
  } catch (err) {
    const code = err?.code || ''
    const message = err?.message || '客户端查询失败'
    if (code === 'CLIENT_NOT_RUNNING' || code === 'CLIENT_TIMEOUT') {
      return { status: 'offline', families: [], message: `打印客户端离线：${message}` }
    }
    if (code === 'FONT_QUERY_UNSUPPORTED') {
      return { status: 'unsupported', families: [], message }
    }
    return { status: 'error', families: [], message: `客户端查询失败：${message}` }
  }
}

/** 服务端：同源 /render-api/fonts，由 dev 代理注入密钥；不通时归类为 error 而不是空清单 */
export async function queryServerFonts({ fetchImpl = typeof fetch === 'function' ? fetch : undefined } = {}) {
  if (!fetchImpl) {
    return { status: 'unsupported', families: [], message: '当前环境没有 fetch' }
  }
  try {
    const res = await fetchImpl('/render-api/fonts')
    if (res.status === 401) {
      return { status: 'error', families: [], message: 'render 服务鉴权失败：请检查代理注入的 X-Render-Key' }
    }
    if (!res.ok) {
      return { status: 'error', families: [], message: `render 服务返回 HTTP ${res.status}` }
    }
    const body = await res.json()
    const families = Array.isArray(body?.families) ? body.families.filter(f => typeof f === 'string') : []
    return { status: 'ready', families, message: '' }
  } catch (err) {
    return {
      status: 'error',
      families: [],
      message: `render 服务不可达：${err?.message || '网络错误'}（本地需启动 services/render）`,
    }
  }
}

/** 逐源状态文案：状态码 → 人话 */
export function describeFontSourceState(source) {
  if (!source) return { text: '未加载', tone: 'idle' }
  switch (source.status) {
    case 'loading': return { text: '加载中…', tone: 'loading' }
    case 'ready': return { text: `${source.families.length} 个字体族`, tone: 'ready' }
    case 'unsupported': return { text: '不支持枚举', tone: 'warn' }
    case 'denied': return { text: '授权被拒绝', tone: 'warn' }
    case 'offline': return { text: '客户端离线', tone: 'offline' }
    default: return { text: '查询失败', tone: 'error' }
  }
}
