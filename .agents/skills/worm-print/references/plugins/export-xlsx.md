# 插件独立文档：Excel 数据导出插件（`export-xlsx`）

## 1. 身份与元数据
- **插件 ID**：`export-xlsx`（`uniqueId`: `allyn0303-export-xlsx`）
- **类别**：`export`（导出插件，`exportFormats: ["xlsx"]`）
- **最低 Core 版本**：`^1.6.10`
- **源码唯一真源**：`marketplace/plugins/export-xlsx/`

## 2. 安装方式与源优先级（`npm → Gitee → GitHub`）
- 通过插件市场 CLI 安装（自动按 `npm → Gitee → GitHub` 顺序解析）：
  ```bash
  npx @worm-print-platform/marketplace install export-xlsx --force
  ```

## 3. 公开入口与能力契约
- **import 即注册**：`import '@worm-print-platform/plugin-export-xlsx'` 自动注册到 `@worm-print-platform/core` 导出注册表，宿主通过 `getExportPluginByFormat('xlsx')` 取用；也可直接调用 `exportToXlsx(input, options)`。
- **核心能力（纯数据同源导出）**：
  - 复用 `core.bindData`（表达式、动态规则显隐、表格 `_renderRows` 展开与总计与打印 100% 同源），跳过 `paginate` 分页（不插入分页重复表头与每页小计）；
  - 放弃视觉与纸面尺寸强还原，数据区零冗余合并，仅保留表头自身的多级合并，开箱支持 Excel 筛选、排序与求和；
  - 纯数字写入真实 `number` 类型（同时保护前导零编号与 ≥12 位条码/长单号不失真）；条码/二维码默认导出原始编码值文本；
  - 支持 `sheetMode: 'single-sheet' | 'sheet-per-table'`，零 DOM 依赖。

## 4. 必需配置、默认值与约束
- 不需要传入 `pages[].html` 与字体声明，直接消费 `template` + `printData`；
- 装饰元素（`hline`/`vline`/`rect`/`oval`/图片/水印）默认跳过；需要保真版式请使用 `export-pdf` 或 `export-ofd`。

## 5. 最小接入示例
```ts
import { getExportPluginByFormat } from '@worm-print-platform/core'
import '@worm-print-platform/plugin-export-xlsx'

export async function downloadXlsx(template: any, printData: Record<string, unknown>) {
  const plugin = getExportPluginByFormat('xlsx')!
  return plugin.export({ pages: [], template, printData }, { filename: template.name })
}
```

## 6. 验收步骤
1. 使用含明细表与汇总行的模板导出 `.xlsx`，在 Excel / WPS 中打开确认无报错、无损坏提示；
2. 确认明细数据行完整（无分页重复表头夹杂）、金额/数量列为真实数值类型可直接 `SUM` 与筛选；
3. 确认条码/长单号保持原始文本未被科学计数法截断。

## 7. 证据来源与待运行确认项
- 清单与源码：`marketplace/plugins/export-xlsx/plugin.json`、`marketplace/plugins/export-xlsx/src/extract.ts`、`marketplace/plugins/export-xlsx/src/xlsx-builder.ts`
- 待运行确认：超大数据量（如 > 5 万行）在低配浏览器内存中的导出耗时。
