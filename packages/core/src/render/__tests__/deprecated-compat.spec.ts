// 兼容面锁定：跟随区机制已移除，旧下游（含 worm-vue3-print 同源分叉）仍按老签名编译，
// 导出与类型字段必须保留到下一个 major，避免升级即编译失败。
import { describe, it, expect } from 'vitest'
import { collectFollowMemberIds } from '../pagination-engine.js'
import { collectFollowMemberIds as fromRoot } from '../../index.js'
import type { PageSection } from '../types.js'

describe('跟随区兼容面（@deprecated）', () => {
  it('collectFollowMemberIds 保留导出且恒返回空集合', () => {
    expect(collectFollowMemberIds([{ id: 'a' }, { id: 'b' }])).toEqual(new Set())
    // 无 id 的草稿元素也不应抛错
    expect(collectFollowMemberIds([{}])).toEqual(new Set())
  })

  it('根入口复用的是同一实现', () => {
    expect(fromRoot).toBe(collectFollowMemberIds)
  })

  it('PageSection 仍接受旧 flow-group 字段', () => {
    const section: PageSection = {
      elementId: 't1',
      type: 'flow-group',
      groupTop: 0,
      followElementIds: ['a'],
    }
    expect(section.type).toBe('flow-group')
    expect(section.followElementIds).toEqual(['a'])
  })
})
