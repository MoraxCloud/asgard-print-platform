// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { Window } from 'happy-dom'
import { runElementScript } from './element-script-runner.js'

describe('隔离元素脚本资源生命周期', () => {
  it('拒绝超过 64KiB 的源码且不创建 iframe', async () => {
    const win = new Window()
    try {
      await expect(runElementScript(win.document, {
        elementId: 'badge', source: 'x'.repeat(64 * 1024 + 1), data: {}, options: {},
      }, 100)).rejects.toThrow(/64KiB/)
      expect(win.document.querySelectorAll('iframe')).toHaveLength(0)
    } finally {
      win.happyDOM.abort()
    }
  })

  it('超时后清理 iframe 与消息监听', async () => {
    const win = new Window()
    try {
      await expect(runElementScript(win.document, {
        elementId: 'badge', source: 'return {}', data: {}, options: {},
      }, 5)).rejects.toThrow(/超时/)
      expect(win.document.querySelectorAll('iframe')).toHaveLength(0)
    } finally {
      win.happyDOM.abort()
    }
  })
})
