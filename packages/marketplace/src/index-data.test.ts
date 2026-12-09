import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import type { MarketIndex } from './types.js'

const here = dirname(fileURLToPath(import.meta.url))
const indexPath = resolve(here, '../../../marketplace/marketplace.json')
const index = JSON.parse(readFileSync(indexPath, 'utf8')) as MarketIndex

describe('marketplace.json 权威索引数据', () => {
  it('每条插件都有符合「作者代号-插件名」的唯一标识', () => {
    // 与 spec §2.1 同一正则：前缀取自插件 author，不再统一要求 worm-
    const uniqueId = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)+$/
    for (const plugin of index.plugins) {
      expect(plugin.uniqueId).toMatch(uniqueId)
    }
  })

  it('每条插件的类型为 element、functional 或 export', () => {
    for (const plugin of index.plugins) {
      expect(['element', 'functional', 'export']).toContain(plugin.type)
    }
  })

  it('每条插件的标题都含基准语言 zh-CN', () => {
    for (const plugin of index.plugins) {
      expect(typeof plugin.title === 'string' ? plugin.title : plugin.title?.['zh-CN']).toBeTruthy()
    }
  })

  it('存量 id 保持不变且包含三款官方导出插件', () => {
    expect(index.plugins.map(p => p.id)).toEqual([
      'echarts',
      'data-preview',
      'export-xlsx',
      'export-pdf',
      'export-ofd',
    ])
  })
})
