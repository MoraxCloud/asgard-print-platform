import { describe, expect, it } from 'vitest'
import { safeEval } from './expression-eval.js'
import { isPageTemplateVisible } from '../print/multi-template.js'
import { bindData } from './data-binder.js'
import { generateHtml } from './html-generator.js'
import {
  applyDynamicPatchValue,
  assertDynamicOptionValue,
  assertSafeExpressionDepth,
  evaluateDynamicRules,
  evaluateRuleCondition,
  evaluateScopedDynamicPatches,
  expressionReferencesPageNumbers,
  isValidDynamicTargetKey,
  resolveElementLogic,
  resolvePrintOnVisibility,
  type DynamicRule,
} from './dynamic-rules.js'
import { defineElementPlugin, registerElementPlugin } from '../designer/element-plugin-registry.js'
import type { PageLayout, TemplateData } from './types.js'

function makeBaseTemplate(elements: TemplateData['elements'], extra?: Partial<TemplateData>): TemplateData {
  return {
    paperSize: 'A4',
    orientation: 'portrait',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    header: { height: 10, elements: [] },
    footer: { height: 10, elements: [] },
    elements,
    ...extra,
  }
}

describe('声明式逻辑引擎（options.rules + 点号路径 + 表格行/格 + 两阶段页码 + 安全加固）', () => {
  it('options.rules 支持嵌套条件树、stopOnMatch 与 = 表达式求值', () => {
    const rules: DynamicRule[] = [
      {
        id: 'r1',
        when: {
          logic: 'and',
          conditions: [
            { field: 'status', op: 'eq', value: 'OVERDUE' },
            { field: 'amount', op: 'gt', value: 1000 },
          ],
        },
        set: {
          color: '#dc2626',
          fontWeight: 'bold',
          fontStyle: 'italic',
          opacity: 0.9,
          borderRadius: 3,
          'borders.bottom.color': '#dc2626',
          formatter: "=title + '（逾期）'",
        },
        stopOnMatch: true,
      },
      {
        id: 'r2',
        when: { field: 'amount', op: 'gt', value: 0 },
        set: { color: '#16a34a' },
      },
    ]

    const tpl = makeBaseTemplate([
      {
        id: 't1',
        type: 'text',
        options: { left: 0, top: 0, width: 60, height: 10, formatter: '{title}', color: '#333333', rules },
      },
    ])

    const bound = bindData(tpl, { status: 'OVERDUE', amount: 2500, title: '应收款' })
    const opts = bound.elements[0]!.options
    expect(opts.color).toBe('#dc2626')
    expect(opts.fontWeight).toBe('bold')
    expect(opts.fontStyle).toBe('italic')
    expect(opts.opacity).toBe(0.9)
    expect(opts.borderRadius).toBe(3)
    expect(opts.formatter).toBe('应收款（逾期）')
    // 点号路径自动补齐兄弟默认值 width=0.75, style='solid'
    expect(opts.borders.bottom).toEqual({ width: 0.75, style: 'solid', color: '#dc2626' })

    const html = generateHtml(bound, [{ pageIndex: 0, sections: [{ elementId: 't1', type: 'element' }] }])
    expect(html).toContain('font-style:italic')
    expect(html).toContain('opacity:0.9')
    expect(html).toContain('border-radius:8.5pt')
    expect(html).toContain('border-bottom:0.75pt solid #dc2626')
  })

  it('表格行/单元格级动态规则：隐藏行同步排除出总计聚合，且支持 $rowIndex 斑马纹与单格标红', () => {
    const tpl = makeBaseTemplate([
      {
        id: 'tbl-1',
        type: 'table',
        options: {
          left: 0, top: 0, width: 160, height: 30,
          tableMode: 'dynamic',
          dataSource: 'items',
          tableColWidths: [60, 50, 50],
          tableRows: [
            {
              id: 'rh', type: 'header', height: 8, repeatOnPage: true,
              cells: [
                { id: 'h1', formatter: '品名' },
                { id: 'h2', formatter: '状态' },
                { id: 'h3', formatter: '金额' },
              ],
            },
            {
              id: 'rd', type: 'data', height: 8,
              rules: [
                {
                  when: { field: 'status', op: 'eq', value: 'VOID' },
                  set: { visible: false },
                  stopOnMatch: true,
                },
                {
                  when: '$rowIndex % 2 === 1',
                  set: { backgroundColor: '#f8fafc' },
                },
              ],
              cells: [
                { id: 'd1', formatter: '{name}' },
                {
                  id: 'd2', formatter: '{status}',
                  rules: [
                    { when: { field: 'hideStatus', op: 'eq', value: true }, set: { visible: false } },
                  ],
                },
                {
                  id: 'd3', formatter: '{amount}',
                  rules: [
                    {
                      when: { field: 'amount', op: 'lt', value: 0 },
                      set: { color: '#dc2626', fontWeight: 'bold', textDecoration: 'line-through', 'borders.bottom.color': '#dc2626' },
                    },
                  ],
                },
              ],
            },
            {
              id: 'rs', type: 'summary', height: 8,
              cells: [
                { id: 's1', formatter: '合计', colspan: 2 },
                { id: 's2', merged: true },
                { id: 's3', formatter: '{SUM(amount)}' },
              ],
            },
          ],
        },
      },
    ])

    const bound = bindData(tpl, {
      items: [
        { name: '正常商品A', status: 'OK', amount: 100, hideStatus: false },
        { name: '作废商品B', status: 'VOID', amount: 500, hideStatus: false },
        { name: '退款冲红C', status: 'REFUND', amount: -30, hideStatus: true },
      ],
    })

    const rows = bound.elements[0]!.options._renderRows
    // 1 header + 2 visible data rows + 1 summary = 4 rows（作废商品B 被过滤）
    expect(rows).toHaveLength(4)
    expect(rows[1].cells[0].content).toBe('正常商品A')
    expect(rows[2].cells[0].content).toBe('退款冲红C')
    // cell.visible = false 清空内容但保留格框
    expect(rows[2].cells[1].content).toBe('')
    // 负金额单元格命中标红 + 删除线 + 下边框
    expect(rows[2].cells[2].color).toBe('#dc2626')
    expect(rows[2].cells[2].textDecoration).toBe('line-through')
    expect(rows[2].cells[2].borders.bottom.color).toBe('#dc2626')
    // 总计只聚合可见行：100 + (-30) = 70（不包含被隐藏的 500）
    expect(rows[3].cells[2].content).toBe('70')
  })

  it('两阶段页码求值与 printOn：页脚/固定印章仅末页显示，正文流式元素禁止用页码改几何', () => {
    const tpl = makeBaseTemplate(
      [
        {
          id: 'stamp',
          type: 'text',
          options: { left: 120, top: 200, width: 40, height: 15, fixed: true, formatter: '财务专用章', printOn: 'lastPage' },
        },
        {
          id: 'body-color',
          type: 'text',
          options: {
            left: 0, top: 10, width: 60, height: 10, formatter: '正文',
            rules: [{ when: 'urgent && pageIndex === totalPages', set: { color: '#2563eb' } }],
          },
        },
        {
          id: 'bad-flow',
          type: 'text',
          options: {
            left: 0, top: 30, width: 60, height: 10, formatter: '非法页码显隐',
            rules: [{ when: 'pageIndex === 1', set: { visible: false } }],
          },
        },
      ],
      {
        footer: {
          height: 10,
          elements: [
            {
              id: 'ftr-first',
              type: 'text',
              options: { left: 0, top: 0, width: 60, height: 8, formatter: '首页专属页脚', printOn: 'firstPage' },
            },
          ],
        },
      },
    )

    const bound = bindData(tpl, { urgent: true })
    // 正文流式元素试图用 pageIndex 改 visible 会被拒绝并记录诊断
    expect(bound._dynamicDiagnostics?.some(d => d.elementId === 'bad-flow')).toBe(true)

    const layouts: PageLayout[] = [
      { pageIndex: 0, sections: [{ elementId: 'stamp', type: 'element' }, { elementId: 'body-color', type: 'element' }] },
      { pageIndex: 1, sections: [{ elementId: 'stamp', type: 'element' }, { elementId: 'body-color', type: 'element' }] },
    ]
    const html = generateHtml(bound, layouts, { urgent: true })
    const [page1Html, page2Html] = html.split('<section class="print-page"').slice(1)

    // 第 1 页：有首页页脚，无末页印章，正文未变蓝
    expect(page1Html).toContain('首页专属页脚')
    expect(page1Html).not.toContain('财务专用章')
    expect(page1Html).not.toContain('#2563eb')

    // 第 2 页（末页）：无首页页脚，有末页印章，正文变蓝
    expect(page2Html).not.toContain('首页专属页脚')
    expect(page2Html).toContain('财务专用章')
    expect(page2Html).toContain('#2563eb')
  })

  it('插件元素 optionMeta 声明的属性自动允许动态控制', () => {
    const dispose = registerElementPlugin(defineElementPlugin({
      id: 'test-badge-plugin',
      version: '1.0.0',
      kinds: [{
        type: 'customBadge',
        label: '徽章',
        optionMeta: {
          badgeTheme: { kind: 'text' },
        },
      }],
    }))
    try {
      expect(isValidDynamicTargetKey('badgeTheme', 'customBadge')).toBe(true)
      expect(isValidDynamicTargetKey('badgeTheme', 'text')).toBe(false)
      expect(isValidDynamicTargetKey('tableRows', 'customBadge')).toBe(false)
    } finally {
      dispose()
    }
  })

  it('安全加固：拦截 CSS 注入、javascript URL、原型链路径与超深 AST', () => {
    expect(() => assertDynamicOptionValue('color', 'red; background: url(http://evil)')).toThrow(/不安全的颜色值/)
    expect(() => assertDynamicOptionValue('src', 'javascript:alert(1)')).toThrow(/不安全的资源地址/)
    expect(() => assertDynamicOptionValue('fontFamily', 'SimSun; } body { display:none')).toThrow(/不安全的 CSS/)
    expect(isValidDynamicTargetKey('borders.__proto__.color')).toBe(false)
    expect(() => applyDynamicPatchValue({}, 'borders.constructor.color', '#000')).toThrow(/非法路径/)

    const deepExpr = '('.repeat(40) + '1 + 2' + ')'.repeat(40)
    expect(() => assertSafeExpressionDepth('1' + ' + 1'.repeat(40))).toThrow(/嵌套深度超限/)
    void deepExpr

    const tooManyRules = Array.from({ length: 55 }, () => ({ when: 'true', set: { color: '#000' } }))
    const res = evaluateDynamicRules(tooManyRules, {})
    expect(res.errors[0]).toMatch(/规则数量超限/)

    expect(resolvePrintOnVisibility('oddPages', 1, 3)).toBe(true)
    expect(resolvePrintOnVisibility('evenPages', 1, 3)).toBe(false)
  })

  it('纯 AST 业务函数 CASE / IN / CONTAINS / MATCH（含 ReDoS 防护）与多页整页显隐', () => {
    expect(safeEval("CASE(level, 'A', '#16a34a', 'B', '#f59e0b', '#64748b')", { level: 'B' })).toBe('#f59e0b')
    expect(safeEval("CASE(level, 'A', '优', '默认')", { level: 'Z' })).toBe('默认')
    expect(safeEval("IN(status, 'PAID', 'SHIPPED')", { status: 'PAID' })).toBe(true)
    expect(safeEval("IN(status, 'PAID', 'SHIPPED')", { status: 'DRAFT' })).toBe(false)
    expect(safeEval("CONTAINS(title, '加急')", { title: '加急订单' })).toBe(true)
    expect(safeEval("MATCH(code, '^PO-\\\\d+$')", { code: 'PO-2026' })).toBe(true)
    // 灾难性嵌套量词直接拦截返回 false
    expect(safeEval("MATCH(s, '(a+)+$')", { s: 'aaaaaaaaaaaaaaaaaaaa!' })).toBe(false)

    // 多页面模板整页可见性（page.dynamic.visible / page.rules）
    const attachmentPage = makeBaseTemplate([], {
      name: '附件页',
      dynamic: { visible: 'hasAttachment === true' },
    })
    expect(isPageTemplateVisible(attachmentPage, { hasAttachment: false })).toBe(false)
    expect(isPageTemplateVisible(attachmentPage, { hasAttachment: true })).toBe(true)

    const rulePage = makeBaseTemplate([], {
      name: '规则控制页',
      rules: [{ when: { field: 'skipCover', op: 'eq', value: true }, set: { visible: false } }],
    })
    expect(isPageTemplateVisible(rulePage, { skipCover: true })).toBe(false)
    expect(isPageTemplateVisible(rulePage, { skipCover: false })).toBe(true)

    // 页级 pageBackground 与 watermark.color / watermark.text / watermark.visible 动态规则
    const styledPage = makeBaseTemplate([], {
      pageBackground: '#ffffff',
      watermark: { enabled: true, text: '草稿', color: '#cccccc', opacity: 0.2 } as any,
      dynamic: { pageBackground: "urgent ? '#fff7ed' : '#ffffff'" },
      rules: [
        {
          when: { field: 'urgent', op: 'eq', value: true },
          set: { 'watermark.color': '#dc2626', 'watermark.text': '加急件', 'watermark.opacity': 0.35 },
        },
      ],
    })
    const boundPage = bindData(styledPage, { urgent: true })
    expect(boundPage.pageBackground).toBe('#fff7ed')
    expect((boundPage.watermark as any)?.color).toBe('#dc2626')
    expect((boundPage.watermark as any)?.text).toBe('加急件')
    expect((boundPage.watermark as any)?.opacity).toBe(0.35)
  })

  it('PR 审查回归：全隐藏表格 dataStartIdx、bindList 不可变性、MATCH 嵌套 ReDoS 与 eq/neq 互斥', () => {
    // 1. 表格所有数据行均被 row.visible=false 隐藏时，_dataStartIdx 应等于表头行数（1），而非 -1 或包含汇总行
    const allHiddenTable = makeBaseTemplate([
      {
        id: 'tbl-all-hidden',
        type: 'table',
        options: {
          left: 10, top: 10, width: 100, height: 30,
          dataSource: 'items',
          tableRows: [
            { type: 'header', height: 8, cells: [{ formatter: '品名' }] },
            {
              type: 'data', height: 8,
              rules: [{ when: { field: 'qty', op: 'gt', value: 0 }, set: { visible: false } }],
              cells: [{ formatter: '{name}' }],
            },
            { type: 'summary', height: 8, cells: [{ formatter: '总计：{COUNT(name)}' }] },
          ],
        },
      },
    ])
    const boundTbl = bindData(allHiddenTable, { items: [{ name: 'A', qty: 1 }, { name: 'B', qty: 2 }] })
    const tblOpts = boundTbl.elements[0]!.options as any
    expect(tblOpts._dataStartIdx).toBe(1)
    expect(tblOpts._dataRowCtx).toHaveLength(0)

    // 2. 复用同一 template 多次 bindData 不原地污染原模板 el.options
    const reusable = makeBaseTemplate([
      {
        id: 't-reuse',
        type: 'text',
        options: {
          left: 10, top: 10, width: 50, height: 10, color: '#000000',
          rules: [{ when: { field: 'flag', op: 'eq', value: true }, set: { color: '#ff0000', visible: false } }],
        },
      },
    ])
    const first = bindData(reusable, { flag: true })
    expect(first.elements).toHaveLength(0)
    expect(reusable.elements[0]!.options.color).toBe('#000000')
    expect(reusable.elements[0]!.options.visible).toBeUndefined()
    const second = bindData(reusable, { flag: false })
    expect(second.elements).toHaveLength(1)
    expect(second.elements[0]!.options.color).toBe('#000000')

    // 3. MATCH 拦截跨括号嵌套量词、交替分支量词、非捕获组量词、反向引用、环视与高密度量词
    expect(safeEval("MATCH(s, '((a|b)*c)*$')", { s: 'ababababab!' })).toBe(false)
    expect(safeEval("MATCH(s, '(?:a|aa)+$')", { s: 'aaaaaaaaaa!' })).toBe(false)
    expect(safeEval("MATCH(s, '(a)\\\\1')", { s: 'aa' })).toBe(false)
    expect(safeEval("MATCH(s, '(?=a)a')", { s: 'a' })).toBe(false)
    expect(safeEval("MATCH(s, 'a*b*c*d*e*f*g*h*i*')", { s: 'abc' })).toBe(false)

    // 4. eq 与 neq 在 NaN 边界下严格互补
    expect(evaluateRuleCondition({ field: 'x', op: 'eq', value: Number.NaN }, { x: Number.NaN })).toBe(true)
    expect(evaluateRuleCondition({ field: 'x', op: 'neq', value: Number.NaN }, { x: Number.NaN })).toBe(false)

    // 5. isValidDynamicTargetKey 支持显式 extraAllowedKeys，不强依赖全局插件注册表
    expect(isValidDynamicTargetKey('customTheme', undefined, new Set(['customTheme']))).toBe(true)
    expect(isValidDynamicTargetKey('otherKey', undefined, new Set(['customTheme']))).toBe(false)

    // 6. 条件字段拦截原型链路径段（constructor / __proto__ / prototype）
    expect(() => evaluateRuleCondition({ field: 'constructor.name', op: 'eq', value: 'Object' }, {})).toThrow(/非法条件字段/)
    expect(() => evaluateRuleCondition({ field: '__proto__.polluted', op: 'eq', value: true }, {})).toThrow(/非法条件字段/)
  })
})

describe('主线数据源与嵌套元素的逻辑引擎回归', () => {
  it('按嵌套路径绑定子元素，隐藏单元格时不输出子树，重复记录按行汇总', () => {
    const item = { name: '甲', amount: 3, show: true }
    const child = {
      id: 'name', type: 'text',
      options: { formatter: '{name}', rules: [{ when: 'amount > 0', set: { color: '#123456' } }] },
    }
    const tpl = makeBaseTemplate([{
      id: 'table', type: 'table', options: {
        dataSource: 'order.items', tableColWidths: [60],
        tableRows: [
          { type: 'data', height: 8, cells: [{ children: [child], dynamic: { visible: 'show' } }] },
          { type: 'summary', height: 8, cells: [{ formatter: '{SUM(amount)}' }] },
        ],
      },
    }])
    const bound = bindData(tpl, { order: { items: [item, item, { ...item, show: false }] } })
    const rows = bound.elements[0]!.options._renderRows
    expect(rows).toHaveLength(4)
    expect(rows[0].cells[0].children[0].options).toMatchObject({ formatter: '甲', color: '#123456' })
    expect(rows[2].cells[0].children).toBeUndefined()
    expect(rows[3].cells[0].content).toBe('9')
    expect(child.options.formatter).toBe('{name}')
  })

  it('布局容器只测量命中的子元素，非法规则保留诊断且不阻断后续元素', () => {
    const tpl = makeBaseTemplate([{
      id: 'box', type: 'cell', options: { children: [
        { id: 'hidden', type: 'text', options: { dynamic: { visible: 'false' } } },
        { id: 'kept', type: 'text', options: { rules: [null], formatter: '{name}' } },
      ] },
    }])
    const bound = bindData(tpl, { name: '保留' })
    expect(bound.elements[0]!.options._cellChildren.map((e: { id: string }) => e.id)).toEqual(['kept'])
    expect(bound._dynamicDiagnostics?.[0]?.elementId).toBe('kept')
  })

  it('限制整组边框值和资源地址，阻止无效路径写入', () => {
    expect(() => assertDynamicOptionValue('borders', { top: { color: 'red;display:none' } })).toThrow()
    expect(() => assertDynamicOptionValue('src', 'data:text/html,invalid')).toThrow()
    expect(() => applyDynamicPatchValue({}, '__proto__', {})).toThrow()
  })

  it('P0-2（BUG-03）：表格行/格 visible 统一走值校验，非法字符串 no 报错拒绝，true/false 字符串按布尔归一', () => {
    const allowed = new Set(['visible', 'color'])
    const dynErrors: string[] = []
    const dynPatch = evaluateScopedDynamicPatches({ visible: "'no'" }, undefined, allowed, false, {}, m => dynErrors.push(m))
    expect(dynPatch.visible).toBeUndefined()
    expect(dynErrors.some(e => e.includes('visible'))).toBe(true)

    const ruleErrors: string[] = []
    const rulePatch = evaluateScopedDynamicPatches(
      undefined,
      [{ when: 'true', set: { visible: 'no' } }],
      allowed, false, {}, m => ruleErrors.push(m),
    )
    expect(rulePatch.visible).toBeUndefined()
    expect(ruleErrors.some(e => e.includes('visible'))).toBe(true)

    const normErrors: string[] = []
    const falsePatch = evaluateScopedDynamicPatches({ visible: "'false'" }, undefined, allowed, false, {}, m => normErrors.push(m))
    const truePatch = evaluateScopedDynamicPatches(undefined, [{ when: 'true', set: { visible: 'true' } }], allowed, false, {}, m => normErrors.push(m))
    expect(falsePatch.visible).toBe(false)
    expect(truePatch.visible).toBe(true)
    expect(normErrors).toHaveLength(0)
  })

  it('P0-3（BUG-01）：对象与数组采用结构比较，neq 与 eq 严格互补', () => {
    expect(evaluateRuleCondition({ field: 'obj', op: 'eq', value: { b: 2 } }, { obj: { a: 1 } })).toBe(false)
    expect(evaluateRuleCondition({ field: 'obj', op: 'neq', value: { b: 2 } }, { obj: { a: 1 } })).toBe(true)
    expect(evaluateRuleCondition({ field: 'obj', op: 'eq', value: { b: 2, a: 1 } }, { obj: { a: 1, b: 2 } })).toBe(true)

    expect(evaluateRuleCondition({ field: 'arr', op: 'eq', value: ['1', '2'] }, { arr: [1, 2] })).toBe(false)
    expect(evaluateRuleCondition({ field: 'arr', op: 'neq', value: ['1', '2'] }, { arr: [1, 2] })).toBe(true)
    expect(evaluateRuleCondition({ field: 'arr', op: 'eq', value: [1, 2] }, { arr: [1, 2] })).toBe(true)
    expect(evaluateRuleCondition({ field: 'arr', op: 'eq', value: { '0': 1 } }, { arr: [1] })).toBe(false)
  })

  it('P1-4（BUG-02）：in/notIn 比较值非数组时明确报错，为数组时严格互补', () => {
    expect(() => evaluateRuleCondition({ field: 'status', op: 'in', value: 'A,B' }, { status: 'A' })).toThrow(/数组/)
    expect(() => evaluateRuleCondition({ field: 'status', op: 'notIn', value: 'A,B' }, { status: 'A' })).toThrow(/数组/)
    expect(evaluateRuleCondition({ field: 'status', op: 'in', value: ['A', 'B'] }, { status: 'A' })).toBe(true)
    expect(evaluateRuleCondition({ field: 'status', op: 'notIn', value: ['A', 'B'] }, { status: 'A' })).toBe(false)
  })

  it('BUG-04：extraAllowedKeys 与插件 optionMeta 取并集，且仍受安全黑名单拦截', () => {
    const dispose = registerElementPlugin(defineElementPlugin({
      id: 'test-union-plugin',
      version: '1.0.0',
      kinds: [{
        type: 'unionChart',
        label: '并集图表',
        optionMeta: { chartTheme: { kind: 'text' } },
      }],
    }))
    try {
      const extra = new Set(['customFlag'])
      expect(isValidDynamicTargetKey('chartTheme', 'unionChart', extra)).toBe(true)
      expect(isValidDynamicTargetKey('customFlag', 'unionChart', extra)).toBe(true)
      expect(isValidDynamicTargetKey('unknownKey', 'unionChart', extra)).toBe(false)
      expect(isValidDynamicTargetKey('__proto__', 'unionChart', new Set(['__proto__']))).toBe(false)
    } finally {
      dispose()
    }
  })

  it('BUG-05：计算下标 a[i] 正确求值，同时拦截原型链键与继承方法泄漏', () => {
    expect(safeEval('a[i]', { a: { i: 1, x: 2 }, i: 'x' })).toBe(2)
    expect(safeEval('arr[idx + 1]', { arr: ['zero', 'one', 'two'], idx: 1 })).toBe('two')
    expect(expressionReferencesPageNumbers('labels[pageIndex]')).toBe(true)
    // 动态原型链攻击必须被显式拦截抛错
    expect(() => safeEval('a[k]', { a: { x: 1 }, k: '__proto__' })).toThrow(/禁止访问属性/)
    expect(() => safeEval("a['__pro' + 'to__']", { a: { x: 1 } })).toThrow(/禁止访问属性/)
    expect(() => safeEval('a[k]', { a: { x: 1 }, k: 'constructor' })).toThrow(/禁止访问属性/)
    // 禁止通过计算下标泄漏 Object.prototype 继承属性
    expect(safeEval('a[k]', { a: { x: 1 }, k: 'toString' })).toBeUndefined()
  })

  it('P1/P2：诊断带规则定位、非法 when 友好报错、contains 缺省为 false、页码规则单键隔离、var(--brand) 与数字 fontWeight 放行、错误脱敏', () => {
    // 非法 when 友好中文错误，不抛原始 TypeError
    expect(() => evaluateRuleCondition(123 as any, {})).toThrow(/非法规则条件/)
    expect(() => evaluateRuleCondition(null as any, {})).toThrow(/非法规则条件/)

    // 规则报错包含 ruleId/序号与键名
    const errRes = evaluateDynamicRules([
      { id: 'r-bad', when: null as any, set: { color: '#000' } },
      { when: 'true', set: { color: '=1 +' } },
    ], {})
    expect(errRes.errors[0]).toContain('规则[r-bad]')
    expect(errRes.errors[1]).toContain('规则#2.color')

    // contains / startsWith / endsWith 缺省或空比较值返回 false（不恒真）
    expect(evaluateRuleCondition({ field: 'name', op: 'contains', value: undefined }, { name: 'abc' })).toBe(false)
    expect(evaluateRuleCondition({ field: 'name', op: 'startsWith', value: '' }, { name: 'abc' })).toBe(false)
    expect(evaluateRuleCondition({ field: 'name', op: 'endsWith' }, { name: 'abc' })).toBe(false)
    expect(evaluateRuleCondition({ field: 'name', op: 'contains', value: 'b' }, { name: 'abc' })).toBe(true)

    // 页码阶段规则单键隔离：一个非法几何键不影响同规则合法视觉键
    const logicRes = resolveElementLogic(
      { rules: [{ id: 'pg1', when: 'pageIndex === totalPages', set: { left: 20, color: '#dc2626' } }] },
      'text',
      {},
      false,
    )
    expect(logicRes.errors.some(e => e.includes('规则[pg1].left'))).toBe(true)
    expect((logicRes.options as any)._postLayoutRules).toHaveLength(1)
    expect((logicRes.options as any)._postLayoutRules[0].set).toEqual({ color: '#dc2626' })

    // 样式兼容：var(--brand) 与数字 fontWeight 700 放行，越界数字与不安全颜色仍拦截且不回显危险原值
    expect(() => assertDynamicOptionValue('color', 'var(--brand-primary)')).not.toThrow()
    expect(() => assertDynamicOptionValue('fontWeight', 700)).not.toThrow()
    expect(() => assertDynamicOptionValue('fontWeight', 50)).toThrow(/下限/)
    try {
      assertDynamicOptionValue('color', 'red;url(javascript:alert(1))')
      expect.unreachable('应拦截不安全颜色')
    } catch (e: any) {
      expect(e.message).toContain('不安全的颜色值：color')
      expect(e.message).not.toContain('javascript:')
    }
  })
})
