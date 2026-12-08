---
name: worm-print-units-standards
description: Use when 在 worm-print-platform 新增、修改或评审 mm、pt、CSS px、μm、英寸、DPI、条码模块、纸张尺寸、PDF/OFD/XLSX 输出或任何单位换算。确保模板字段语义不变，并统一复用 core 单位系统。
metadata:
  version: "0.1.0"
  updated: "2026-12-08"
---

# worm-print-platform 单位规范

## 权威来源

- 物理单位常量与换算函数的唯一实现：`packages/core/src/unit-system.ts`
- 模板字段单位契约：`packages/contract/src/option-meta.ts`
- 模板模型注释：`packages/core/src/designer/types.ts`
- 详细字段映射：`references/unit-map.md`

开始改动前先读根 `AGENTS.md` 和上述权威文件。若代码、README 与 `unit-system.ts` 冲突，以代码为准，并同步修正文档。

## 不可变基准

```text
1in = 25.4mm = 72pt = 96 CSS px = 25400μm
1mm = 1000μm
1mm = 72 / 25.4pt
1mm = 96 / 25.4 CSS px
```

除 `unit-system.ts` 外，生产代码不得重新声明这些常量，也不得直接写对应的除法或乘法公式。业务允许保留有明确物理含义的领域常量，例如连续纸最小高度，但必须由单位系统常量派生。

## 模板字段口径

- 几何、纸张、页边距、表格行高/列宽/padding：`mm`
- 字号、行高、字距、元素及单元格边框：`pt`
- 条码宽度、静区、二维码静区：`module`，不是物理长度
- 条码条区高度：`mm`
- `printerDpi`：`dots/in`
- `rotate`：度
- `fitScale`：百分比
- `longTextIndent`：`em`
- 水印瓦片宽高：CSS `px`，落纸时通过单位系统转为 `mm`
- 桌面客户端打印协议：`μm`

不要为了“统一实现”改变这些公开字段的单位语义。旧模板迁移仍按 `unit !== 'mm'` 将坐标从 pt 转 mm。

## 代码规则

1. 新代码优先使用语义明确的函数：
   - `mmToPoints()` / `pointsToMm()`
   - `mmToPixels()` / `pixelsToMm()`
   - `millimetersToMicrometers()` / `micrometersToMillimeters()`
   - `millimetersToInches()` / `inchesToMillimeters()`
2. `mmToPx()` 是兼容入口：
   - `@worm-print-platform/core` 的 `mmToPx()` 返回四舍五入后的测量视口 px。
   - `@worm-print-platform/core/designer` 的 `mmToPx()` 返回未取整设计 px。
   - 新代码若需要明确精度，直接使用 `mmToPixels()` 或对应 subpath 的既有设计函数。
3. 跨包换算必须走 `@worm-print-platform/core` 或 `/designer` 的公共导出，不得相对穿透 `packages/core/src`。
4. 输出格式的内部单位可以不同：PDF 用 pt、OFD 用 mm、Excel 行高用 pt，但输入值和中间换算必须经过单位系统。
5. 浮点比较使用容差；不要用单位换算结果做无容差的精确相等断言。

## 验证

```bash
npm run build
npm test -w @worm-print-platform/core
npm test
npm run test:pagination
npm run test -w @worm-print-platform/render
```

单位相关改动至少运行 core 单测；涉及分页、渲染或导出插件时运行对应 workspace 测试。`unit-system.usage.test.ts` 会扫描生产代码，阻止重新定义物理单位或直接写换算公式。
