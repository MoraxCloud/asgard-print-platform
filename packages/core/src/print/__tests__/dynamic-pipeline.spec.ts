import { describe, expect, it } from 'vitest'
import { prepareDocument } from '../pipeline.js'
import { createDomHostRuntime } from '../dom-host-runtime.js'
import { EXECUTOR, createFakeDriverFactory } from './fake-driver.js'
import type { TemplateData } from '../../render/types.js'

function template(): TemplateData {
  return {
    paperSize: 'A4', orientation: 'portrait',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    header: { height: 0, elements: [] }, footer: { height: 0, elements: [] },
    elements: [{ id: 'badge', type: 'text', options: {
      left: 0, top: 0, width: 30, height: 12,
      formatter: 'DYNBADGE',
      dynamic: { color: "'#000'" },
      script: 'return { visible: data.urgent }',
    } }],
  } as TemplateData
}

function runtimeOf(options: Parameters<typeof createFakeDriverFactory>[0] = {}) {
  const fake = createFakeDriverFactory({ measurements: [{ id: 'badge', heightPx: 45 }], ...options })
  return { fake, runtime: createDomHostRuntime(fake.factory, EXECUTOR) }
}

describe('元素脚本 preflight', () => {
  it('默认关闭时不执行脚本，dynamic 仍生效并给出诊断', async () => {
    const { fake, runtime } = runtimeOf()
    const result = await prepareDocument({ templateJson: template(), printData: { urgent: false } }, runtime)
    expect(result.html).toContain('DYNBADGE')
    expect(result.html).toContain('color:#000')
    expect(fake.calls).not.toContain('evaluate:runElementScript')
    expect(result.diagnostics?.some(item => item.code === 'SCRIPT_NOT_ALLOWED')).toBe(true)
  })

  it('放行后应用脚本 visible 补丁', async () => {
    const { fake, runtime } = runtimeOf({ scriptResult: { visible: false } })
    const result = await prepareDocument({
      templateJson: template(), printData: { urgent: false }, allowElementScript: true,
    }, runtime)
    expect(result.html).not.toContain('DYNBADGE')
    expect(fake.calls).toContain('evaluate:runElementScript')
    expect(result.diagnostics ?? []).toHaveLength(0)
  })

  it('脚本失败时降级原模板并记录诊断', async () => {
    const { runtime } = runtimeOf({ failAt: 'evaluate:runElementScript' })
    const result = await prepareDocument({
      templateJson: template(), printData: { urgent: false }, allowElementScript: true,
    }, runtime)
    expect(result.html).toContain('DYNBADGE')
    expect(result.diagnostics?.some(item => item.code === 'SCRIPT_FAILED')).toBe(true)
  })

  it('隐藏徽章后后续探针上移 12mm', async () => {
    const tpl = template()
    tpl.elements = [
      { id: 'badge', type: 'text', options: {
        left: 0, top: 0, width: 30, height: 12, formatter: 'DYNBADGE',
        dynamic: { visible: 'urgent' },
      } },
      { id: 'probe', type: 'text', options: {
        left: 0, top: 30, width: 30, height: 4, formatter: 'PROBE', dynamic: {},
      } },
    ]
    const { runtime } = runtimeOf({ measurements: [{ id: 'probe', heightPx: 15 }] })
    const result = await prepareDocument({ templateJson: tpl, printData: { urgent: false } }, runtime)
    expect(result.html).not.toContain('DYNBADGE')
    expect(result.html).toContain('top:18mm')
    expect(result.html).toContain('PROBE')
  })
})
