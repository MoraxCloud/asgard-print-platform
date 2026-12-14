// 开机自启：仅在目标状态与当前状态不一致时调用系统接口。
// 未签名/未授权的 macOS 环境调用 setLoginItemSettings 会打印
// 「Unable to set login item: Operation not permitted」，无谓的重复调用只产生噪声日志。

/** 只依赖用到的两个 API，便于单测注入假实现 */
export interface LoginItemHost {
  getLoginItemSettings: () => { openAtLogin: boolean }
  setLoginItemSettings: (settings: { openAtLogin: boolean }) => void
}

export interface AutoStartLogger {
  warn: (message: string, meta?: Record<string, unknown>) => void
}

/**
 * 按需应用开机自启设置；状态已一致时不做任何调用。
 * @returns 是否实际调用了系统接口
 */
export function applyAutoStart(
  host: LoginItemHost,
  enabled: boolean,
  logger?: AutoStartLogger,
): boolean {
  let current = false
  try {
    current = host.getLoginItemSettings().openAtLogin === true
  } catch (e) {
    logger?.warn('读取开机自启状态失败', { error: (e as Error).message })
  }
  if (current === enabled) return false
  try {
    host.setLoginItemSettings({ openAtLogin: enabled })
    return true
  } catch (e) {
    logger?.warn('设置开机自启失败（未签名应用可能无权限，可在「系统设置 → 通用 → 登录项」手动添加）', {
      error: (e as Error).message,
    })
    return false
  }
}

export type EnableAutoStartResult = 'already-on' | 'enabled' | 'denied'

/**
 * 尝试开启开机自启并回读确认结果。
 * setLoginItemSettings 在未签名 macOS 等环境可能只打印日志而不抛错，仅靠返回值
 * 无法识别权限缺失，因此写入后必须回读；回读本身失败时按成功处理，避免误弹授权框。
 */
export function enableAutoStart(
  host: LoginItemHost,
  logger?: AutoStartLogger,
): EnableAutoStartResult {
  let current = false
  try {
    current = host.getLoginItemSettings().openAtLogin === true
  } catch (e) {
    logger?.warn('读取开机自启状态失败', { error: (e as Error).message })
  }
  if (current) return 'already-on'
  try {
    host.setLoginItemSettings({ openAtLogin: true })
  } catch (e) {
    logger?.warn('设置开机自启失败（未签名应用可能无权限，可在「系统设置 → 通用 → 登录项」手动添加）', {
      error: (e as Error).message,
    })
    return 'denied'
  }
  try {
    if (host.getLoginItemSettings().openAtLogin === true) return 'enabled'
  } catch (e) {
    logger?.warn('回读开机自启状态失败', { error: (e as Error).message })
    return 'enabled'
  }
  logger?.warn('开机自启未生效（系统可能未授予权限）')
  return 'denied'
}

export interface AutoStartAuthorizationDeps {
  host: LoginItemHost
  /** 配置中的开机自启开关：是否期望开机自启 */
  enabled: boolean
  /** 是否已在首次启动询问过授权（只问一次） */
  prompted: boolean
  logger?: AutoStartLogger
  /** 弹窗询问用户是否前往系统设置授权；true = 同意 */
  confirmGrant: () => Promise<boolean>
  /** 打开系统登录项设置页 */
  openSettings: () => void | Promise<void>
  /** 持久化「已询问过」标记 */
  markPrompted: () => void
  /** 用户拒绝授权：持久化关闭开机自启 */
  decline: () => void
}

/**
 * 首次启动默认开启开机自启；系统未授权时弹窗请求用户授权。
 * - 已生效或用户已关闭：只同步系统状态，不打扰用户。
 * - 无权限且未询问过：标记已询问 → 弹窗 → 同意则跳转设置页（保持自启开启），拒绝则关闭自启。
 * - 无权限但已询问过：不再重复弹窗。
 */
export async function ensureAutoStart(deps: AutoStartAuthorizationDeps): Promise<void> {
  const { host, enabled, prompted, logger } = deps
  if (!enabled) {
    applyAutoStart(host, false, logger)
    return
  }
  if (enableAutoStart(host, logger) !== 'denied') {
    if (!prompted) deps.markPrompted()
    return
  }
  if (prompted) return
  const granted = await deps.confirmGrant()
  deps.markPrompted()
  if (granted) await deps.openSettings()
  else deps.decline()
}
