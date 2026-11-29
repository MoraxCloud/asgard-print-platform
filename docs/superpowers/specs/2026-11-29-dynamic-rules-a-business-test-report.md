# A 方案业务场景测试报告

日期：2026-11-29
范围：声明式属性表达式（`options.dynamic`）核心、契约、真实 Chromium 布局与三端打印

## 1. 结论

A 方案已覆盖本报告矩阵中的全部场景：**核心 101 项、管线 6 项、真实 Chromium 17 项、页面实机 11 项、三端 PDF 1 组**。测试发现并修复 4 类真实缺陷，未再发现阻断项。

“全部场景”指下列 8 组矩阵，不代表任意第三方插件、任意业务模板或任意打印机驱动都已穷尽。

## 2. 场景矩阵与结果

| 分组 | 场景 | 结果 |
|---|---|---|
| 表达式语义 | true/false、1/0、空串、null、对象成员、IF、三目、&&/||/!、??、and/or/not、短路、缺字段、未知函数、页码禁用、字符串页码 | PASS |
| 元素类型 | text、longText、image、table、flowList、hline、vline、rect、oval、barcode、qrcode、html、pageNumber | PASS |
| 区域 | 正文、页眉、页脚、printElementType 兜底 | PASS |
| 几何与外观 | left/top/width/height、四边 margin、contentPadding、字体、颜色、对齐、行高、字距、边框、背景、旋转、zIndex | PASS |
| 文本行为 | formatter 二次求值、wordWrap、keepLineBreaks、textFit、autoHeight 长高、shrink 固定盒 | PASS |
| 图片与码制 | 动态 src、fit、objectPosition、fitScale、maxWidth/maxHeight、barcodeType、barWidth、barHeight、printerDpi、二维码等级与静区 | PASS |
| 表格与 flowList | tableDefault 字体/颜色/边距/边框、flowColumns/flowRowHeight/flowGapX/autoSpan/maxSpan/dynamic/padding | PASS |
| 布局分页 | 单列隐藏上移、多列不误移、横移后按新列、fixed/repeat 动态切换、编组、表格跟随区回退、旋转 AABB、外边距、连续纸 | PASS |
| 批量与组合 | 批量逐份、多页面逐页、拼版逐格、输出旋转、全隐藏空白页 | PASS |
| 异常与兼容 | 非法键、错误类型、非法枚举、越界数值、空 dynamic、无 dynamic、静态 visible | PASS |
| 三端 | 浏览器、render HTTP、Electron 同数据 PDF | PASS |

## 3. 测试发现并修复的缺陷

### 3.1 A 白名单只有 36 个渲染属性

- 现象：图片 `fit/objectPosition/fitScale`、条码 `barcodeType/barWidth/printerDpi`、二维码等级、表格默认样式、flowList 布局属性均无法通过 A 动态赋值。
- 根因：`DYNAMIC_OPTION_KEYS` 是手工维护的不完整子集。
- 修复：补齐 31 个渲染属性，共 67 个动态目标键；结构键仍拒绝。
- 回归：67 个属性逐键赋值测试 + contract 接收测试。

### 3.2 A 表达式结果绕过类型、枚举与范围校验

- 现象：`fontSize: "'18'"`、`textAlign: "'bad'"`、`width: -1` 会直接污染 option。
- 根因：A 直接写入 `safeEval` 结果，只有 D 脚本补丁走类型校验。
- 修复：A 与 D 共用属性类型校验，并增加枚举和范围校验；非法结果保留原值并记录 `DYNAMIC_EVAL_FAILED`。

### 3.3 布局元数据在动态求值前冻结

- 现象：`dynamic.fixed=true` 仍参与占位收缩；元素动态横移后仍按旧列判断。
- 根因：`_dynamicLayout.originals` 在规则求值前记录，之后未更新几何与标志。
- 修复：求值与脚本补丁完成后刷新 left/top/width、fixed/repeat、type、rotate、printerDpi 与 margin 快照；原始 height 保留用于计算高度差。

### 3.4 旋转与外边距未计入隐藏占位

- 现象：20×10mm 元素旋转 90° 后隐藏，只收缩 10mm，正确应为 20mm；外边距同样漏算。
- 根因：收缩算法使用未旋转 `options.height`，没有复用分页引擎的 AABB 口径。
- 修复：收缩算法改用 `resolveElementRotation + getRotatedAabb`，并按 margin box 计算 original/current outer height。

### 3.5 逻辑表达式与可配置演示增强

- 现象：`&&`、`||` 会 eager 求值右侧，空集合或缺失字段可能在未使用分支触发错误；缺少 `??` 与 `and/or/not`。
- 修复：逻辑运算改为短路求值，新增 `??` 和关键字别名，保留三目右结合与括号优先级。
- A HTML 新增可编辑 `dynamic` JSON、应用/重置、逻辑/空值/嵌套三目示例，配置错误不破坏当前预览。

## 4. 命令与证据

### 核心与契约

- `npm run test -w @worm-print-platform/core`：114 个文件，1659 个测试通过。
- `npm run test -w @worm-print-platform/contract`：11 个文件，115 个测试通过。

新增核心文件：

- `packages/core/src/render/dynamic-rules.business.test.ts`：101 项。
- `packages/core/src/print/__tests__/dynamic-pipeline.business.spec.ts`：6 项。
- `packages/core/tests/logical-expression.test.ts`：8 项，覆盖短路、`??`、关键字别名、嵌套三目与优先级。

### 真实 Chromium

- `npm run test -w @worm-print-platform/render -- src/dynamic-rules-a.integration.test.ts`：17/17 通过。
- 覆盖全部内置元素、图片、码制、表格、flowList、fixed/repeat、编组、跟随区、旋转、margin、autoHeight、连续纸、多页、输出旋转、拼版与存量兼容。

### 页面实机

- `npm run test:dynamic-rules`：11/11 通过。
- A–E 五页面继续回归通过；A 新增隐藏态浏览器 PDF 产物。

### 全量门禁

- `npm run build`：PASS。
- `npm test`：PASS，全部 workspace 通过。首次运行 ECharts 市场入口曾因并行负载触发 5 秒超时，单独复跑 0.65 秒通过，未修改无关测试。

## 5. A 三端 PDF 对比

同一场景：A4、60 行明细、`urgent=false`、隐藏徽章、保留第 7 行。

| 链路 | 页数 | DYNBADGE | 隐藏行条目07 | 占位探针 | 探针 PDF Y(pt) |
|---|---:|---|---|---|---:|
| 浏览器 `browser-a-hidden.pdf` | 2 | 否 | 是 | 是 | 754.3800 |
| render HTTP `service-a.pdf` | 2 | 否 | 是 | 是 | 754.1700 |
| Electron `electron-a.pdf` | 2 | 否 | 是 | 是 | 754.3800 |

最大坐标偏差 **0.21pt**，页数与文本完全一致。

复现命令：

```bash
npm run test:dynamic-rules
node scripts/verify-dynamic-rules-a-service.mjs
node_modules/.bin/electron scripts/verify-dynamic-rules-a-electron.cjs
```

## 6. 明确未覆盖边界

1. A 只处理元素级规则，不包含 D 的行级/单元格补丁。
2. A 不支持动态增删表格列、动态 `dataSource`、动态 `tableRows` 等结构变更。
3. `pageIndex/totalPages` 仍禁止进入 A，避免测量趟与最终趟几何不一致。
4. 第三方插件只验证通用 dynamic 接线，没有逐一验证每个市场插件的专属属性。
5. 未做真实打印机硬件出纸、驱动级偏移与不同 DPI 验收。
6. 视觉字体、颜色观感仍需用户人工确认；本报告验证的是 DOM、计算样式、PDF 文本与几何。
