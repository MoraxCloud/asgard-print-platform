export interface DemoData {
  urgent: boolean
  negative: boolean
  blocked: boolean
  themeColor: string | null
  items: Array<{ name: string; amount: number; qty: number }>
}

export const DEMO_DATA: DemoData = {
  urgent: true,
  negative: true,
  blocked: false,
  themeColor: null,
  items: Array.from({ length: 60 }, (_, index) => ({
    name: index === 6 ? '隐藏行条目07' : `明细 ${String(index + 1).padStart(2, '0')}`,
    amount: index === 6 ? -7 : index % 2 === 0 ? 10 : -5,
    qty: index + 1,
  })),
}

export function createTemplate(): any {
  return {
    paperSize: 'A4', orientation: 'portrait',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    header: { height: 0, elements: [] }, footer: { height: 0, elements: [] },
    elements: [
      {
        id: 'badge', type: 'text', options: {
          left: 10, top: 10, width: 60, height: 12,
          formatter: 'DYNBADGE', fontSize: 10, color: '#008000',
        },
      },
      {
        id: 'probe', type: 'text', options: {
          left: 10, top: 30, width: 60, height: 4,
          formatter: '占位探针', fontSize: 8, dynamic: {},
        },
      },
      {
        id: 'tbl', type: 'table', options: {
          left: 10, top: 40, width: 190, height: 488,
          dataSource: 'items', tableColWidths: [90, 50, 50], dynamic: {},
          tableRows: [
            { type: 'header', height: 8, cells: [
              { formatter: '品名' }, { formatter: '金额' }, { formatter: '数量' },
            ] },
            { type: 'data', height: 8, cells: [
              { formatter: '{items.name}' }, { formatter: '{items.amount}' }, { formatter: '{items.qty}' },
            ] },
          ],
        },
      },
    ],
  }
}

export const SCHEME_INFO = {
  a: {
    title: 'A · 声明式属性表达式',
    source: `dynamic: {
  visible: "urgent",
  color: "negative ? '#d0021b' : '#008000'",
  fontSize: "urgent ? 18 : 10"
}`,
    note: '产品主方案；纯表达式在 bindData 前求值。元素级隐藏可收缩占位，行级隐藏需脚本方案。',
  },
  b: {
    title: 'B · styler 条件样式',
    source: `styler: "{ display: urgent ? 'block' : 'none', color: negative ? '#d0021b' : '#008000' }"`,
    note: '对比适配器先解析 styler，再交给 core 占位收缩与分页；display:none 不产生盒。',
  },
  c: {
    title: 'C · 页面 Controller',
    source: `beforePrint(ctx) {
  ctx.element.style.display = data.urgent ? 'block' : 'none'
  ctx.element.style.color = data.negative ? '#d0021b' : '#008000'
}`,
    note: '对比适配器模拟两趟 controller 的 resolved 结果，再交给 core 分页；产品脚本默认关闭。',
  },
  d: {
    title: 'D · 沙箱预计算补丁',
    source: `return {
  visible: data.urgent,
  props: { color: data.negative ? '#d0021b' : '#008000', fontSize: data.urgent ? 18 : 10 },
  rows: [{ index: 6, visible: false }]
}`,
    note: '产品高级方案；用户 JS 在沙箱 iframe 返回纯 JSON，补丁固化后两趟共享。',
  },
  e: {
    title: 'E · 宿主预处理',
    source: `const resolved = structuredClone(template)
if (!data.urgent) resolved.elements = resolved.elements.filter(el => el.id !== 'badge')
data.items = data.items.filter((_row, index) => index !== 6)`,
    note: '对比适配器在 prepareDocument 前改 JSON；最终仍由 core 统一测量与分页。',
  },
} as const
