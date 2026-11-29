import { describe, expect, it } from 'vitest'
import { domExecutor } from '../../browser/dom-executor.js'
import { createDomHostRuntime } from '../dom-host-runtime.js'
import { EXECUTOR_TARGETS } from '../driver.js'
import { EXECUTOR, createFakeDriverFactory } from './fake-driver.js'

describe('模板运行时脚本已移除', () => {
  it('DOM 执行器不再暴露 runElementScript', () => {
    expect(domExecutor).not.toHaveProperty('runElementScript')
    expect(EXECUTOR_TARGETS).not.toHaveProperty('runElementScript')
  })

  it('打印会话不再提供 runScript', async () => {
    const fake = createFakeDriverFactory()
    const runtime = createDomHostRuntime(fake.factory, EXECUTOR)
    await runtime.withSession({}, async session => {
      expect(session).not.toHaveProperty('runScript')
    })
  })
})
