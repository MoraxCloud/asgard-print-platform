import { describe, expect, it } from 'vitest'

import { cellToChildren, duplicateChildren } from '../src/cell-migration.js'

const contentBox = { width: 56, height: 18 }
const newId = () => 'child-1'

describe('原格内容迁移（§7.5）', () => {
  it('text 迁移 formatter 与文本样式，父格键清空', () => {
    const cell = {
      cellType: 'text',
      formatter: '{name}',
      fontSize: 12,
      fontFamily: 'Arial',
      fontWeight: 'bold',
      color: '#111',
      textAlign: 'center',
      verticalAlign: 'middle',
      borderWidth: 0.75,
    }
    const result = cellToChildren(cell, contentBox, newId)

    expect(result.children).toEqual([{
      id: 'child-1',
      type: 'text',
      left: 0,
      top: 0,
      width: 56,
      height: 18,
      options: {
        formatter: '{name}',
        fontSize: 12,
        fontFamily: 'Arial',
        fontWeight: 'bold',
        color: '#111',
        textAlign: 'center',
        verticalAlign: 'middle',
      },
    }])
    expect(result.parent.borderWidth).toBe(0.75)
    expect(result.parent).not.toHaveProperty('cellType')
    expect(result.parent).not.toHaveProperty('formatter')
  })

  it('barcode 迁移码制、条宽、静区、DPI 与 fit 键', () => {
    const keys = ['barcodeType', 'barWidth', 'barHeight', 'barQuietZone', 'showBarcodeText', 'printerDpi', 'fit', 'maxWidth', 'maxHeight']
    const cell = { cellType: 'barcode', formatter: '{code}', ...Object.fromEntries(keys.map((key, index) => [key, index])) }
    const result = cellToChildren(cell, contentBox, newId)

    expect(result.children[0].type).toBe('barcode')
    expect(result.children[0].options).toEqual({ formatter: '{code}', ...Object.fromEntries(keys.map((key, index) => [key, index])) })
    expect(result.parent.formatter).toBeUndefined()
    expect(result.parent.cellType).toBeUndefined()
  })

  it('qrcode 迁移纠错级别、静区与 fit 键', () => {
    const keys = ['qrCodeLevel', 'qrQuietZone', 'fit', 'maxWidth', 'maxHeight']
    const cell = { cellType: 'qrcode', formatter: '{url}', ...Object.fromEntries(keys.map((key, index) => [key, index])) }
    const result = cellToChildren(cell, contentBox, newId)

    expect(result.children[0].type).toBe('qrcode')
    expect(result.children[0].options).toEqual({ formatter: '{url}', ...Object.fromEntries(keys.map((key, index) => [key, index])) })
    expect(result.parent.formatter).toBeUndefined()
  })

  it('image 优先使用 src，src 为空时退回 formatter', () => {
    const withSrc = cellToChildren({ cellType: 'image', src: 'logo.png', formatter: '{logo}', fit: 'contain' }, contentBox, newId)
    expect(withSrc.children[0]).toMatchObject({ type: 'image', options: { src: 'logo.png', fit: 'contain' } })

    const fallback = cellToChildren({ cellType: 'image', src: '', formatter: '{logo}' }, contentBox, newId)
    expect(fallback.children[0].options.src).toBe('{logo}')
    expect(fallback.parent.formatter).toBeUndefined()
  })

  it('完全为空的格不生成子元素，只得到 children: []', () => {
    const result = cellToChildren({ cellType: 'text', formatter: '' }, contentBox, newId)
    expect(result.children).toEqual([])
    expect(result.parent.cellType).toBeUndefined()
    expect(result.parent.formatter).toBeUndefined()
  })

  it('迁移不修改输入格', () => {
    const cell = { cellType: 'text' as const, formatter: '{name}', fontSize: 12 }
    const snapshot = structuredClone(cell)
    cellToChildren(cell, contentBox, newId)
    expect(cell).toEqual(snapshot)
  })
})

describe('复制与深拷贝 id 重映射（§7.6）', () => {
  it('子元素 id 与 groupId 一并重映射，原对象不变', () => {
    const children = [{ id: 'a', options: { groupId: 'g1' } }]
    const copy = duplicateChildren(children, oldId => `copy-${oldId}`)

    expect(copy[0].id).toBe('copy-a')
    expect(copy[0].options?.groupId).toBe('copy-g1')
    expect(children[0].id).toBe('a')
    expect(children[0].options?.groupId).toBe('g1')
  })

  it('嵌套子元素递归重映射', () => {
    const children = [{ id: 'a', children: [{ id: 'b', options: { groupId: 'g2' } }] }]
    const copy = duplicateChildren(children, oldId => `copy-${oldId}`)

    expect(copy[0].children?.[0].id).toBe('copy-b')
    expect(copy[0].children?.[0].options?.groupId).toBe('copy-g2')
  })
})
