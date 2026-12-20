import { describe, expect, it } from 'vitest'
import { resolveContainerScope } from '../container-scope.js'
import type { ElementPath } from '../../element-path.js'

const leaf = (id: string) => ({ id, type: 'text', options: { formatter: '{name}' } })

const nestedTemplate = {
  elements: [{
    id: 'd1', type: 'div',
    options: {
      dataSource: 'departments',
      children: [{
        id: 'd2', type: 'div',
        options: {
          dataSource: '{departments.orders}',
          children: [{
            id: 'd3', type: 'div',
            options: {
              dataSource: '{departments.orders.items}',
              children: [leaf('t1')],
            },
          }],
        },
      }],
    },
  }],
}

const data = {
  supplier: { name: '供应商' },
  departments: [{
    id: 'd1', name: '研发',
    orders: [{ no: 'O1', items: [{ name: '明细甲', sku: 'S1' }] }],
  }],
}

describe('resolveContainerScope', () => {
  it('合并父数据与循环项，并保留各级全路径', () => {
    const path: ElementPath = {
      rootId: 'd1',
      steps: [
        { relation: 'children', id: 'd2' },
        { relation: 'children', id: 'd3' },
        { relation: 'children', id: 't1' },
      ],
    }
    const res = resolveContainerScope(nestedTemplate as any, path, data)
    expect(res.scope.supplier).toEqual({ name: '供应商' })
    expect(res.scope.name).toBe('明细甲')
    expect(res.scope.departments.id).toBe('d1')
    expect(res.scope.departments.name).toBe('研发')
    expect(res.scope.departments.orders.no).toBe('O1')
    expect(res.scope.departments.orders.items.name).toBe('明细甲')
    // 目标为叶子元素时 loop 只为「目标自身是 div」记录
    expect(res.loop).toBeNull()
  })

  it('目标为 div 自身时返回该项作用域与循环信息，支持预览下标', () => {
    const path: ElementPath = { rootId: 'd1', steps: [{ relation: 'children', id: 'd2' }] }
    const multi = {
      supplier: { name: '供应商' },
      departments: [{
        id: 'd1', name: '研发',
        orders: [{ no: 'O1', items: [] }, { no: 'O2', items: [] }],
      }],
    }
    const res = resolveContainerScope(nestedTemplate as any, path, multi, id => (id === 'd2' ? 1 : 0))
    expect(res.loop).toEqual({ total: 2, index: 1 })
    expect(res.scope.departments.name).toBe('研发')
    expect(res.scope.departments.orders.no).toBe('O2')
    expect(res.ownSource?.key).toBe('{departments.orders}')
    expect(Array.isArray(res.ownSource?.value)).toBe(true)
  })

  it('未命中/非数组时 ownSource 保留原值用于提示，且不修改父作用域', () => {
    const path: ElementPath = { rootId: 'd1', steps: [] }
    const res = resolveContainerScope(nestedTemplate as any, path, { departments: 'bad' })
    expect(res.ownSource).toEqual({ key: 'departments', value: 'bad' })
    expect(res.scope).toEqual({ departments: 'bad' })
  })

  it('表格单元格内 div 循环从行上下文解析数据源', () => {
    const tableTpl = {
      elements: [{
        id: 'tb', type: 'table',
        options: {
          tableRows: [{
            id: 'r1', type: 'data', cells: [{
              children: [{
                id: 'cd', type: 'div',
                options: { dataSource: '{subItems}', children: [leaf('cl')] },
              }],
            }],
          }],
        },
      }],
    }
    const path: ElementPath = {
      rootId: 'tb',
      steps: [
        { relation: 'cell', row: 0, column: 0 },
        { relation: 'children', id: 'cd' },
        { relation: 'children', id: 'cl' },
      ],
    }
    const rowCtx = { supplier: { name: '供应商' }, name: '行', subItems: [{ name: '子甲' }] }
    const res = resolveContainerScope(tableTpl as any, path, rowCtx)
    expect(res.scope.name).toBe('子甲')
    expect(res.scope.supplier).toEqual({ name: '供应商' })
    expect(res.scope.subItems.name).toBe('子甲')
  })
})
