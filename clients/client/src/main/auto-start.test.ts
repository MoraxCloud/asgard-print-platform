import { describe, it, expect, vi } from 'vitest'
import {
  applyAutoStart,
  enableAutoStart,
  ensureAutoStart,
  type LoginItemHost,
  type AutoStartAuthorizationDeps,
} from './auto-start.js'

function makeHost(current: boolean) {
  return {
    getLoginItemSettings: vi.fn(() => ({ openAtLogin: current })),
    setLoginItemSettings: vi.fn(),
  } satisfies LoginItemHost
}

describe('applyAutoStart', () => {
  it('状态一致时不做任何写入（避免 macOS 权限报错日志）', () => {
    const host = makeHost(false)
    expect(applyAutoStart(host, false)).toBe(false)
    expect(host.setLoginItemSettings).not.toHaveBeenCalled()
  })

  it('状态不一致时写入', () => {
    const on = makeHost(false)
    expect(applyAutoStart(on, true)).toBe(true)
    expect(on.setLoginItemSettings).toHaveBeenCalledWith({ openAtLogin: true })

    const off = makeHost(true)
    expect(applyAutoStart(off, false)).toBe(true)
    expect(off.setLoginItemSettings).toHaveBeenCalledWith({ openAtLogin: false })
  })

  it('系统接口抛错时记录告警且不抛出', () => {
    const host = makeHost(false)
    host.setLoginItemSettings.mockImplementation(() => {
      throw new Error('Operation not permitted')
    })
    const logger = { warn: vi.fn() }
    expect(applyAutoStart(host, true, logger)).toBe(false)
    expect(logger.warn).toHaveBeenCalled()
  })
})

describe('enableAutoStart', () => {
  it('已开启时直接返回 already-on，不重复写入', () => {
    const host = makeHost(true)
    expect(enableAutoStart(host)).toBe('already-on')
    expect(host.setLoginItemSettings).not.toHaveBeenCalled()
  })

  it('写入后回读生效返回 enabled', () => {
    const state = { openAtLogin: false }
    const host: LoginItemHost = {
      getLoginItemSettings: () => ({ openAtLogin: state.openAtLogin }),
      setLoginItemSettings: s => { state.openAtLogin = s.openAtLogin },
    }
    expect(enableAutoStart(host)).toBe('enabled')
  })

  it('写入抛错返回 denied', () => {
    const host = makeHost(false)
    host.setLoginItemSettings.mockImplementation(() => {
      throw new Error('Operation not permitted')
    })
    expect(enableAutoStart(host)).toBe('denied')
  })

  it('写入静默失败（回读仍关闭）返回 denied', () => {
    const host = makeHost(false) // setLoginItemSettings 为空操作
    expect(enableAutoStart(host)).toBe('denied')
  })

  it('回读抛错时按成功处理，避免误弹授权框', () => {
    const host = makeHost(false)
    host.getLoginItemSettings
      .mockImplementationOnce(() => ({ openAtLogin: false }))
      .mockImplementationOnce(() => { throw new Error('read failed') })
    expect(enableAutoStart(host)).toBe('enabled')
  })
})

describe('ensureAutoStart', () => {
  function makeDeps(overrides: Partial<AutoStartAuthorizationDeps> = {}) {
    const host = makeHost(false) // 写入空操作 → 回读仍关闭 → 无权限
    const deps: AutoStartAuthorizationDeps = {
      host,
      enabled: true,
      prompted: false,
      confirmGrant: vi.fn(async () => true),
      openSettings: vi.fn(),
      markPrompted: vi.fn(),
      decline: vi.fn(),
      ...overrides,
    }
    return { deps, host: deps.host }
  }

  it('用户已关闭自启：只同步系统状态，不弹窗不标记', async () => {
    const { deps, host } = makeDeps({ enabled: false, host: makeHost(true) })
    await ensureAutoStart(deps)
    expect(host.setLoginItemSettings).toHaveBeenCalledWith({ openAtLogin: false })
    expect(deps.confirmGrant).not.toHaveBeenCalled()
    expect(deps.markPrompted).not.toHaveBeenCalled()
  })

  it('自启已生效：标记已询问，不弹窗', async () => {
    const { deps } = makeDeps({ host: makeHost(true) })
    await ensureAutoStart(deps)
    expect(deps.markPrompted).toHaveBeenCalled()
    expect(deps.confirmGrant).not.toHaveBeenCalled()
  })

  it('无权限且未询问：同意授权则跳转设置页并保持自启', async () => {
    const { deps } = makeDeps()
    await ensureAutoStart(deps)
    expect(deps.markPrompted).toHaveBeenCalled()
    expect(deps.confirmGrant).toHaveBeenCalled()
    expect(deps.openSettings).toHaveBeenCalled()
    expect(deps.decline).not.toHaveBeenCalled()
  })

  it('无权限且未询问：拒绝授权则关闭自启', async () => {
    const { deps } = makeDeps({ confirmGrant: vi.fn(async () => false) })
    await ensureAutoStart(deps)
    expect(deps.markPrompted).toHaveBeenCalled()
    expect(deps.decline).toHaveBeenCalled()
    expect(deps.openSettings).not.toHaveBeenCalled()
  })

  it('无权限但已询问过：不再重复弹窗', async () => {
    const { deps } = makeDeps({ prompted: true })
    await ensureAutoStart(deps)
    expect(deps.confirmGrant).not.toHaveBeenCalled()
    expect(deps.markPrompted).not.toHaveBeenCalled()
  })
})
