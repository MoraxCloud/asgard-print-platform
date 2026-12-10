// 本地 WebSocket 访问控制。开关默认关闭；开启后校验配对 token，白名单非空时再校验 Origin。
import { timingSafeEqual, createHash } from 'node:crypto'
import type { AppConfig } from './config.js'

type AccessConfig = Pick<AppConfig, 'securityEnabled' | 'allowedOrigins' | 'pairingToken'>

export type AccessResult =
  | { ok: true }
  | { ok: false; code: 'UNAUTHORIZED'; message: string }

/** 常量时间比较：先哈希到等长摘要，避免长度信息泄漏（与 MCP 侧口径一致） */
function constantTimeEqual(a: string, b: string): boolean {
  return timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest())
}

export function checkAccess(
  input: { origin?: string; token?: string },
  cfg: AccessConfig,
): AccessResult {
  if (!cfg.securityEnabled) return { ok: true }

  if (!input.token || !cfg.pairingToken || !constantTimeEqual(input.token, cfg.pairingToken)) {
    return { ok: false, code: 'UNAUTHORIZED', message: '配对 token 无效' }
  }
  if (cfg.allowedOrigins.length > 0) {
    if (!input.origin) {
      return { ok: false, code: 'UNAUTHORIZED', message: '缺少来源 Origin' }
    }
    if (!cfg.allowedOrigins.includes(input.origin)) {
      return { ok: false, code: 'UNAUTHORIZED', message: `来源 ${input.origin} 不在白名单` }
    }
  }
  return { ok: true }
}
