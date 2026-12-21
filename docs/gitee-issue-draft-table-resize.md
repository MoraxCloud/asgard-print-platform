## 现象

在图元设计模式下，把表格元素**整体放大/缩小**（拖动选中框手柄改变元素宽高）后：
- 设计器画布上表格随元素框显示为新的宽高；
- 但纸张列的 `列宽`（`tableColWidths`）保持不变，导出/预览按「列宽和」重新排版；
- 结果：设计器设计效果与预览/打印结果**不一致**。

## 复现步骤

1. 插入一个表格元素（默认 3 列 × 50mm = 150mm 宽）；
2. 选中表格，拖动右侧/右下角手柄把元素整体放大到约 180mm 宽；
3. 点击预览 / 浏览器打印 / 服务端 PDF。

## 期望

设计态所见即预览态所得：整体缩放的宽高应落回到实际生效的尺寸来源上。

## 实际

表格显示宽度与预览宽度不同，预览按原列宽和（150mm）输出。列宽拖拽手柄拖动时 `syncTableElementSize` 把 `width` 重置为列宽和（`packages/core/src/designer/utils/table-matrix.ts:537`），而 `store.updateElement` 对表格同样以列宽和/行高和覆盖 `width/height`（`packages/canvas/src/core/store.ts:404`）；渲染端 `matrixTableHtml` 也写死 `width: 列宽和mm`（`packages/core/src/render/html-generator.ts:969`）。

## 环境

- worm-print-platform 1.6.8（master）
- 设计器：`<print-designer>` / packages/canvas
