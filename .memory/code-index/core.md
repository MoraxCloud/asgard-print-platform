# core：模板、表达式、单位、渲染、分页、打印

> 路径相对仓库根；`packages/core` 是框架无关的纯 TS 内核。

## 单位与几何

| 关键词 | 位置 |
| --- | --- |
| 单位换算 / mm / pt / px / DPI | `packages/core/src/unit-system.ts` |
| px 守卫测试 | `packages/core/src/unit-system.px-rule.test.ts` |

## 表达式与模板

| 关键词 | 位置 |
| --- | --- |
| 词法 / 语法 / 求值 | `packages/core/src/lexer.ts` `packages/core/src/parser.ts` `packages/core/src/evaluator.ts` |
| 模板 JSON 解析 | `packages/core/src/template-parser.ts` |

## 渲染管线

| 关键词 | 位置 |
| --- | --- |
| 分页引擎 / 切片 / 表脚落位 | `packages/core/src/render/pagination-engine.ts` |
| HTML 生成 | `packages/core/src/render/html-generator.ts` |
| 数据绑定 | `packages/core/src/render/data-binder.ts` |
| 动态规则 | `packages/core/src/render/dynamic-rules.ts` |
| 文本自适应宽度 | `packages/core/src/render/auto-width.ts` |
| 复选框 | `packages/core/src/render/checkbox.ts` |
| 网格布局 | `packages/core/src/render/grid-layout.ts` |
| 行合并 | `packages/core/src/render/row-merge.ts` |
| 嵌套单元格渲染 | `packages/core/src/render/nested-render.ts` |
| 连续纸 | `packages/core/src/render/continuous-paper.ts` |
| 旋转 | `packages/core/src/render/rotation.ts` |
| SVG 图元 | `packages/core/src/render/svg-vector.ts` |
| 文本适配 | `packages/core/src/render/text-fit.ts` |
| 样式构建 | `packages/core/src/render/css-builder.ts` |

## 打印链路

| 关键词 | 位置 |
| --- | --- |
| 打印管线编排 | `packages/core/src/print/pipeline.ts` |
| 打印驱动 / 端口抽象 | `packages/core/src/print/driver.ts` |
| 纸张尺寸 | `packages/core/src/print/paper.ts` |
| 度量 | `packages/core/src/print/measure.ts` |
| 字体嵌入 | `packages/core/src/print/fonts.ts` |
| PDF 规范组装 | `packages/core/src/print/pdf-spec.ts` |
| 多模板 | `packages/core/src/print/multi-template.ts` |
| 拼版 / 切片 | `packages/core/src/print/tile-compose.ts` `packages/core/src/print/tiling.ts` |

## 设计器内核与运行时

| 关键词 | 位置 |
| --- | --- |
| 元素插件注册表 | `packages/core/src/designer/element-plugin-registry.ts` |
| 导出插件注册表 | `packages/core/src/designer/export-plugin-registry.ts` |
| 容器放置规则 / 叶子白名单 | `packages/core/src/designer/container-rules.ts` |
| 元素路径 / 嵌套寻址 | `packages/core/src/designer/element-path.ts` |
| 元素能力表 | `packages/core/src/designer/element-capabilities.ts` |
| 浏览器运行时 | `packages/core/src/browser/browser-runtime.ts` |
| 客户端打印协议 | `packages/core/src/client/print-client.ts` |
