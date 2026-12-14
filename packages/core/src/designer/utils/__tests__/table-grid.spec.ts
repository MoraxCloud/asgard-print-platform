// 网格行同步：grid 行是纯展示结构，不允许携带嵌套子元素。
import { describe, it, expect } from 'vitest'
import type { TableRow } from '../../types.js'
import { createCell } from '../table-matrix.js'
import { syncGridRows } from '../table-grid.js'

describe('syncGridRows', () => {
  it('grid 行同步时剥离单元格 children', () => {
    const rows: TableRow[] = [{
      id: 'g',
      type: 'grid',
      height: 5,
      cells: [{ ...createCell(), id: 'c', children: [{ id: 't', type: 'text', options: {} } as never] }],
    }]
    syncGridRows({ tableRows: rows, tableColWidths: [10] })
    expect(rows[0]!.cells[0]!.children).toBeUndefined()
  })
})
