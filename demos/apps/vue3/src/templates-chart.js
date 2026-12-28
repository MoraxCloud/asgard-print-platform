// 图表宿主示例库：只在安装了 @worm-print-platform/echarts/ui 的宿主（当前为 vue3）使用；
// plugins 清单按 strict 校验声明图表插件 id。四份同源，改后需同步到其余三个工程。

/** 图表类示例：需要宿主 import '@worm-print-platform/echarts/ui' 才有素材卡与画布渲染 */
export const CHART_SAMPLES = [
  // ───────────────────────── 图表示例1：图表元素（canvas 宿主）（A4 纵向 · 190mm 版心） ─────────────────────────
  {
    id: 'canvas-chart',
    name: '图表元素（canvas 宿主）',
    group: '图表',
    desc: '柱状/折线/饼/环形/漏斗/仪表盘六类图表共用一份趋势数据；由 @worm-print-platform/echarts/ui 提供静态 SVG 画布与图形化属性面板',
    paper: 'A4 纵向 · 190mm 版心',
    fields: [
      { id: 'cc-1', fieldKey: 'title', fieldLabel: '图表标题', fieldType: 'string', sortOrder: 1 },
      { id: 'cc-2', fieldKey: 'trend', fieldLabel: '趋势数据', fieldType: 'list', sortOrder: 2 },
    ],
    data: {
      title: '2026 年销售趋势',
      trend: [
        { name: '1 月', sales: 120, profit: 40 },
        { name: '2 月', sales: 168, profit: 62 },
        { name: '3 月', sales: 145, profit: 51 },
        { name: '4 月', sales: 200, profit: 88 },
      ],
    },
    template: {
      unit: 'mm',
      paperSize: 'A4',
      orientation: 'portrait',
      margins: { top: 10, right: 10, bottom: 10, left: 10 },
      header: { height: 0, elements: [] },
      footer: { height: 0, elements: [] },
      plugins: [{ id: '@worm-print-platform/echarts', version: '2' }],
      elements: [
        {
          id: 'cc-title',
          type: 'text',
          printElementType: { type: 'text', title: '文本' },
          options: { left: 0, top: 8, width: 190, height: 8, fontSize: 14, fontWeight: 'bold', textAlign: 'center', formatter: '{title}' },
        },
        {
          id: 'cc-bar',
          type: 'barChart',
          printElementType: { type: 'barChart', title: '柱状图' },
          options: {
            left: 0,
            top: 20,
            width: 86,
            height: 76,
            chartOption: {
              title: { text: '销售额与利润' },
              tooltip: { trigger: 'axis' },
              grid: { left: '8%', right: '8%', bottom: '12%', top: '18%', containLabel: true },
              xAxis: { type: 'category', data: ['$data'] },
              yAxis: { type: 'value' },
              series: [{ type: 'bar', name: '销售额', data: ['$data'] }, { type: 'bar', name: '利润', data: ['$data'] }],
            },
            chartDataSource: 'trend',
            chartCategoryField: 'name',
            chartValueFields: ['sales', 'profit'],
          },
        },
        {
          id: 'cc-line',
          type: 'lineChart',
          printElementType: { type: 'lineChart', title: '折线图' },
          options: {
            left: 100,
            top: 20,
            width: 86,
            height: 76,
            chartOption: {
              title: { text: '销售额走势' },
              tooltip: { trigger: 'axis' },
              grid: { left: '8%', right: '8%', bottom: '12%', top: '18%', containLabel: true },
              xAxis: { type: 'category', data: ['$data'] },
              yAxis: { type: 'value' },
              series: [{ type: 'line', name: '销售额', data: ['$data'] }],
            },
            chartDataSource: 'trend',
            chartCategoryField: 'name',
            chartValueFields: ['sales'],
          },
        },
        {
          id: 'cc-pie',
          type: 'pieChart',
          printElementType: { type: 'pieChart', title: '饼图' },
          options: {
            left: 0,
            top: 106,
            width: 86,
            height: 76,
            chartOption: {
              title: { text: '销售额占比' },
              tooltip: { trigger: 'item' },
              series: [{ type: 'pie', name: '销售额', data: ['$data'], radius: '44%' }],
            },
            chartDataSource: 'trend',
            chartCategoryField: 'name',
            chartValueFields: ['sales'],
          },
        },
        {
          id: 'cc-doughnut',
          type: 'doughnutChart',
          printElementType: { type: 'doughnutChart', title: '环形图' },
          options: {
            left: 100,
            top: 106,
            width: 86,
            height: 76,
            chartOption: {
              title: { text: '利润占比' },
              tooltip: { trigger: 'item' },
              series: [{ type: 'pie', name: '利润', data: ['$data'], radius: ['28%', '50%'] }],
            },
            chartDataSource: 'trend',
            chartCategoryField: 'name',
            chartValueFields: ['profit'],
          },
        },
        {
          id: 'cc-funnel',
          type: 'funnelChart',
          printElementType: { type: 'funnelChart', title: '漏斗图' },
          options: {
            left: 0,
            top: 192,
            width: 86,
            height: 76,
            chartOption: {
              title: { text: '销售漏斗' },
              tooltip: { trigger: 'item' },
              legend: { show: false },
              series: [{ type: 'funnel', name: '销售额', data: ['$data'], sort: 'descending', left: '10%', right: '24%', top: '18%', bottom: '8%' }],
            },
            chartDataSource: 'trend',
            chartCategoryField: 'name',
            chartValueFields: ['sales'],
          },
        },
        {
          id: 'cc-gauge',
          type: 'gaugeChart',
          printElementType: { type: 'gaugeChart', title: '仪表盘' },
          options: {
            left: 100,
            top: 192,
            width: 86,
            height: 76,
            chartOption: {
              title: { text: '目标达成率' },
              tooltip: { trigger: 'item' },
              series: [{ type: 'gauge', name: '销售额', min: 0, max: 200, data: ['$data'] }],
            },
            chartDataSource: 'trend',
            chartCategoryField: 'name',
            chartValueFields: ['sales'],
          },
        },
      ],
    },
    batchData: [
      {
        title: '2026 年销售趋势',
        trend: [
          { name: '1 月', sales: 120, profit: 40 },
          { name: '2 月', sales: 168, profit: 62 },
          { name: '3 月', sales: 145, profit: 51 },
          { name: '4 月', sales: 200, profit: 88 },
        ],
      },
      {
        title: '2026 年销售趋势',
        trend: [
          { name: '1 月', sales: 120, profit: 40 },
          { name: '2 月', sales: 168, profit: 62 },
          { name: '3 月', sales: 145, profit: 51 },
          { name: '4 月', sales: 200, profit: 88 },
        ],
      },
      {
        title: '2026 年销售趋势',
        trend: [
          { name: '1 月', sales: 120, profit: 40 },
          { name: '2 月', sales: 168, profit: 62 },
          { name: '3 月', sales: 145, profit: 51 },
          { name: '4 月', sales: 200, profit: 88 },
        ],
      },
    ],
  },
]
