# 元素动态规则与脚本设计

日期：2026-11-29
状态：设计定稿，进入实现计划
范围：元素属性动态赋值、元素与表格行显隐、隐藏占位收缩、分页回归、五方案 HTML 对比、三端打印验证

## 1. 目标与边界

### 目标

1. 用户可通过纯表达式规则动态修改元素属性。
2. 用户可通过显式放行的运行脚本返回属性补丁，控制元素与表格行显隐。
3. 隐藏元素不进入最终 DOM；隐藏造成的垂直占位变化必须传递给后续元素。
4. 所有布局变化发生在分页前，测量趟与最终趟共享同一份 resolved 模板。
5. 浏览器打印、服务端 PDF、Electron 静默打印行为一致。
6. 提供不少于五种方案，每种方案均有独立 HTML 展示页和自动测试。
7. 不改变未使用动态能力的存量模板行为。

### 非目标

- 不引入完整 JS IDE、模块加载器或任意 npm 模块执行能力。
- 不实现表格动态列隐藏；本期只处理元素级与数据行级补丁。
- 不把 Paged.js、WeasyPrint、JasperReports 或 FastReport 作为新的生产分页引擎。
- 不承诺 PDF 字节级一致；验收 DOM、文本、几何、页数与纸尺寸。

### 执行口径

- S1：隐藏后收缩占位，后续元素上移，不保留空白。
- S2：A、D 为产品 API；B、C、E 为完整可运行、可测试的对比实现。
- S3：用户脚本默认关闭，宿主显式放行。
- S4：包含表格行显隐与单元格属性补丁。

## 2. 现状证据

- 三端是浏览器打印、服务端 PDF、Electron 静默打印，不是三种前端框架。
- 单份管线顺序为 `bindData → 测量 HTML → session.measure → applyTextFitSizes → paginate → 最终 HTML`，见 `packages/core/src/print/pipeline.ts:222-249`。
- `bindData` 当前只处理 formatter、图片 src、表格、flowList 与插件 binding，见 `packages/core/src/render/data-binder.ts:28-132`。
- `visible`、`styler`、`rowStyler` 已登记为合法 option，但出纸端没有消费；画布 `hidden` 类只做置灰与禁用指针，见 `packages/core/src/styles/designer.css:430`。
- 首页普通元素保持设计 `top`，续页才按列光标流式排布，见 `packages/core/src/render/pagination-engine.ts:629-641,869-887`。
- 因此只在 `bindData` 过滤元素不会让首页后续元素上移，必须增加测量后的占位收缩阶段。
- 表格真实高度由 `<tr>` 内容决定，外层不写死高度，见 `packages/core/src/render/html-generator.ts:944-978`。
- 表达式引擎是白名单 AST，不支持语句与生命周期；设计端与出纸端函数集存在差异。
- 历史设计 `2026-11-27-element-dynamic-script-design.md` 已提出 A–E 五方案，但产品代码未实现，临时实验产物已不存在。

## 3. 行业参考与方案映射

| 编号 | 方案 | 参考 | 求值/脚本阶段 | 隐藏语义 | 分页责任 | 本仓库定位 |
|---|---|---|---|---|---|---|
| A | 声明式属性表达式 | JasperReports `printWhenExpression`、动态属性表达式 | `bindData` | false 时剔除节点 | core 测量与分页 | 产品主方案 |
| B | `styler` 条件样式 | Paged.js、Chromium CSS | 绑定期解析，两趟注入 | `display:none` 退出盒树 | core 测量与分页 | 对比实现 |
| C | 页面内 JS Controller | Paged.js hooks | 测量趟与最终趟 DOM | 修改真实 DOM | core 测量与分页 | 对比实现 |
| D | 沙箱预计算补丁 | jsReport `beforeRender` | 绑定前页面 preflight | false 时剔除节点/行 | core 测量与分页 | 产品高级模式 |
| E | 宿主预处理模板 | WeasyPrint 模板预处理 | `prepareDocument` 前 | 宿主直接改 JSON | core 测量与分页 | 对比实现 |

参考结论：

- JasperReports 默认保留隐藏元素的设计空白，只有特定空白行条件才移除，不能直接照搬。
- jsReport `beforeRender` 可修改请求数据与模板，但脚本能力与安全风险高于声明式规则。
- Paged.js 的 hooks 在解析、布局、渲染阶段执行，适合 DOM 转换，不适合作为 core 的唯一真源。
- CSS `display:none` 明确让元素及子树不生成盒；`visibility:hidden` 仍占位，因此隐藏统一使用 `display:none` 或节点剔除。
- FastReport 的 `VisibleExpression` 只证明条件可见性存在，官方资料没有承诺后续元素自动上移。

## 4. 模板契约

### 4.1 声明式规则

```ts
options.dynamic?: Partial<Record<DynamicOptionKey, string>>
```

示例：

```json
{
  "dynamic": {
    "visible": "urgent === true",
    "color": "amount < 0 ? '#d0021b' : '#008000'",
    "fontSize": "urgent ? 18 : 10",
    "backgroundColor": "amount < 0 ? '#fff1f0' : '#f6ffed'"
  }
}
```

规则要求：

- 值为不带花括号的纯表达式，复用出纸侧 `safeEval`。
- 支持三目 `? :`、括号、`&&`、`||`、`!`、`??`，以及 `and`、`or`、`not` 关键字别名；逻辑与空值合并运算遵循短路语义。
- `visible` 先求值，结果为 falsy 时剔除整个元素。
- 存量静态 `options.visible` 仍只控制设计态置灰，不改变历史出纸行为；打印显隐必须来自 `dynamic.visible` 或脚本补丁。
- 其余键按对象声明顺序求值并覆盖 option 原值。
- 仅允许渲染与布局相关键；禁止 `id/type/dynamic/script/tableRows/tableColWidths/dataSource/fields/pagination/tablePagination` 等结构键。
- 禁止引用 `pageIndex/totalPages`；这两项在测量前未知。
- 单个规则求值失败时保留该属性原值并记录诊断；`visible` 求值失败按显示处理。
- 未知函数、危险原型访问、非法目标键不得静默通过。

### 4.2 高级脚本

```ts
options.script?: string
```

脚本函数体接收 `data` 与 `ctx`，只能返回纯 JSON：

```js
return {
  visible: data.urgent,
  props: {
    color: data.amount < 0 ? '#d0021b' : '#008000',
    fontSize: data.urgent ? 18 : 10
  },
  rows: [
    { index: 6, visible: false },
    { index: 7, cells: { 2: { color: '#d0021b' } } }
  ]
}
```

契约：

- `visible`：元素是否输出。
- `props`：元素 option 补丁，键与 `dynamic` 共用白名单。
- `rows`：仅表格有效；`index` 是展开后的数据行索引，从 0 开始，不是模板行索引。
- `cells`：仅 `rows` 有效；键为列索引，值为单元格渲染属性白名单补丁。
- 重复 index、越界 index、错误类型、函数、循环引用、超大补丁均拒绝整份脚本补丁。
- 脚本优先级高于 `dynamic`；两者产生的 `visible:false` 均优先于属性输出。
- 脚本不接收 DOM、Node API、网络、模块加载、页码或跨份状态。

### 4.3 放行开关

```ts
PrintJob.allowElementScript?: boolean
```

- 默认 `false`。
- 服务端只认服务端环境变量，不信任请求体中的放行字段。
- 浏览器预览由 designer 宿主显式开启；Electron 由客户端配置开启。
- 未放行时跳过脚本并产出非阻断诊断，声明式规则仍正常执行。

## 5. 执行架构

### 5.1 顺序

`dynamic.visible / script.visible → dynamic 属性 → script 属性补丁 → 表格行过滤 → 测量 → 占位收缩 → 分页 → 最终 HTML`

### 5.2 core 纯规则阶段

`bindData` 深拷贝模板后：

1. 先读取并保存动态元素的原始几何与原始高度依据。
2. 求 `dynamic.visible`，false 时记录隐藏元素并从区域数组中剔除。
3. 求其余 `dynamic` 属性并覆盖 option。
4. 执行表格与 flowList 数据绑定。
5. 应用脚本补丁；元素 false 时剔除，行 false 时同步过滤 `_renderRows` 与 `_dataRowCtx`。
6. 将变更元数据写入内部布局信息，供测量后占位收缩使用。

页眉、页脚支持属性与显隐，但不参与正文占位收缩。

### 5.3 脚本执行端口

`PrintSession` 新增可选方法：

```ts
runScript?(request: ElementScriptRequest): Promise<ElementScriptResult>
```

- core 不执行用户源码，只校验宿主返回的 JSON。
- `createDomHostRuntime` 在页面内创建 `sandbox="allow-scripts"` 的隔离 iframe。
- iframe CSP 禁止网络、动态 import、表单与顶层导航。
- 父页面通过 `postMessage` 传递源码、数据与上下文，并校验 `event.source`。
- 执行受会话总预算约束；超时、抛错、无响应均降级。
- 三端共用同一实现，浏览器 driver 通过进程内 executor 调用同一函数。

### 5.4 占位收缩

新增 `compactDynamicLayout(bound, measurements)`，在 `applyTextFitSizes` 后、`paginate` 前调用。

规则：

1. 仅当模板存在动态变更元数据时启用；否则直接返回，保证存量产物不变。
2. 对每个变更元素计算 `newHeight - originalHeight`；隐藏元素 `newHeight = 0`。
3. 普通元素新高度取 `max(options.height, measuredHeight)`；表格与动态 flowList 取实测高度。
4. 生成横向区间与原始纵向区间，记录高度差事件。
5. 对后续可见元素，累加满足“事件底边不晚于元素原始 top”且横向相交的高度差。
6. `options.top = originalTop + accumulatedDelta`，保留原间距。
7. `fixed`、`repeatOnEveryPage` 不发出事件，也不接收位移。
8. 隐藏表行通过整表实测高度差影响后续元素。
9. 编组、跟随区、重复表头、小计、汇总、flowList 均使用收缩后的坐标重新计算。

不改变横向坐标；不把 `visibility:hidden` 当作隐藏；不为负位移额外钳制，避免破坏已有越界告警语义。

### 5.5 两趟一致性

- 表达式与脚本补丁只在绑定前解析一次。
- 测量趟与最终趟共享同一 `bound`。
- C 对比方案的页面 controller 必须在两趟执行相同逻辑，且禁止页码依赖。
- 最终趟补齐表格行 `data-row-index`，保证页面脚本可定位。
- 任何改变显隐或几何的逻辑都不得放在最终趟独有钩子。

## 6. 分页交互验收矩阵

| 场景 | 预期 |
|---|---|
| 隐藏普通元素 | 不进入测量与最终 DOM；后续同列元素上移 |
| 隐藏表格行 | `_renderRows` 与 `_dataRowCtx` 同步减少；行高与页数重算 |
| 动态放大元素 | 后续元素下推；超出纸面时正常换页 |
| `fixed` | 每页保留设计坐标，不参与收缩 |
| `repeatOnEveryPage` | 隐藏后所有页都不输出；显示时重复区高度重算 |
| `groupId` | 隐藏成员退出组；其余成员重新成组并同页 |
| 表格跟随区 | 锚点高度变化后跟随区重新归属与定位 |
| 重复表头 | 每页表头数不因数据行过滤而错位 |
| 小计/汇总 | 分页上下文索引与过滤后的数据行一致 |
| 动态 flowList | 行过滤后按新实测高度分页 |
| 批量打印 | 每份独立求值与收缩，不共享脚本状态 |
| 多页面模板 | 每页独立绑定、测量与收缩 |
| 拼版 | 每份仍须恰好一页，动态隐藏不得绕过 overflow 校验 |
| 无动态能力 | 输出与当前版本逐字一致 |

## 7. 设计器

- 属性台“高级”分组新增“动态规则”和“运行脚本”两个编辑入口。
- 动态规则使用 JSON 对象编辑，提供示例、错误提示与允许键说明。
- 脚本使用多行文本编辑，明确默认关闭、无 DOM、无网络、无页码。
- 画布按 `designData[0]` 或 `DEFAULT_DEMO_DATA` 求值预览。
- 隐藏元素保留在图层面板并显示动态隐藏标记，不删除模板数据。
- 预览请求显式携带脚本放行；服务端配置不因设计器预览而改变。

## 8. HTML 对比工程

目录：`demos/dynamic-rules/`。

交付：

- `index.html`：五方案导航、统一指标与推荐结论。
- `a-declarative.html`：声明式规则。
- `b-styler.html`：条件样式。
- `c-page-controller.html`：页面 Controller。
- `d-script-patch.html`：沙箱补丁。
- `e-host-preprocess.html`：宿主预处理。
- 共享样式、模板 fixture、数据与浏览器测试入口。

统一场景：

- A4 模板，一个状态徽章、一个跟随探针、60 行明细表。
- 规则统一：紧急时显示徽章；金额负数标红；紧急字号 18pt，否则 10pt；隐藏第 7 行。
- 每页提供“紧急/普通”“显示/隐藏徽章”“隐藏第 7 行”切换。
- 页面显示实际页数、可见行数、徽章文本与计算样式、探针坐标、规则来源。
- A、D 使用产品 API；B、C、E 通过演示适配器复用同一 core 测量与分页链路。

## 9. 测试与证据

### 单元测试

- dynamic 目标键白名单与类型校验。
- visible falsy、求值异常、未知函数、页码引用拒绝。
- 脚本补丁结构、行索引、单元格索引、大小限制、超时降级。
- 占位收缩的单列、多列、重叠、固定、重复、编组用例。
- 无动态元数据时 `compactDynamicLayout` 零变更。

### 集成测试

- core 管线：徽章、颜色字号、60→59 行、后续元素上移、页数变化。
- render workspace：真实 Chromium 测量与 PDF。
- 五方案 HTML：Playwright 逐页打开，断言 DOM、计算样式、坐标、页数，输出 JSON。
- 三端：浏览器预览、render `/render/pdf`、Electron `printToPDF`。
- 三端比对：DOM 快照、PDF 文本、页数、MediaBox；文本坐标容差按现有字体基线设定。
- 回归：现有分页、表格合并、跟随区、重复表头、连续纸、拼版测试。

### 完成闸门

1. 五个 HTML 页面均存在且可独立打开。
2. 五个页面各有实际测试记录，不能只有静态截图。
3. A、D 产品 API 三端测试通过。
4. 隐藏后探针上移距离等于被隐藏元素实测高度。
5. 隐藏行不出现在 PDF 文本，数据行上下文无错位。
6. 无空白页、无重复隐藏行、无跟随区叠压。
7. `npm run build`、`npm test`、render workspace 测试通过。
8. 结果 JSON 与测试报告落仓，命令可复现。

## 10. 文件落点

### core

- `packages/core/src/designer/types.ts`：动态规则、脚本与内部布局类型。
- `packages/core/src/render/data-binder.ts`：规则求值、元素剔除、表格行补丁。
- `packages/core/src/render/dynamic-layout.ts`：占位收缩。
- `packages/core/src/print/pipeline.ts`：脚本 preflight 与收缩调用点。
- `packages/core/src/print/ports.ts`、`dom-host-runtime.ts`：脚本端口与隔离执行。
- `packages/core/src/browser/dom-executor.ts`、`print/driver.ts`：页面脚本执行器。
- `packages/core/src/render/html-generator.ts`：B 对比样式与最终趟行锚点。
- `packages/core/src/render/pagination-engine.ts`：动态隐藏高度语义与回归修正。
- `packages/core/src/index.ts`、`browser/index.ts`：公开 API 与类型导出。

### contract / canvas

- `packages/contract/src/option-meta.ts`、`schema/element.ts`、`validate.ts`：新键与结构校验。
- `packages/canvas/src/shell/property-panel.ts`：编辑器入口。
- `packages/canvas/src/shell/elements.ts`：设计态预览与隐藏标记。
- `packages/core/src/styles/designer.css`：编辑器与标记样式，canvas 派生同步。

### demo / 测试

- `demos/dynamic-rules/`：五方案 HTML 与共享 fixture。
- `packages/core/src/render/`、`packages/core/src/print/__tests/`：单元与管线测试。
- `services/render/src/dynamic-rules.integration.test.ts`：真实分页与 PDF。
- `clients/client/src/main/`：Electron 链路测试或可复现验证脚本。
- `docs/superpowers/specs/2026-11-29-dynamic-rules-test-report.md`：实测报告。

## 11. 安全与失败策略

- 声明式规则只使用白名单 AST 求值，不获得语句、模块加载或任意对象方法调用能力；逻辑运算保持短路，避免未使用分支触发错误。
- 用户 JS 不进 Node 主进程，不获得文件系统、环境变量或 require。
- iframe 使用独立 origin、CSP 与消息来源校验。
- 补丁在 core 侧重新按类型与白名单校验，不信任沙箱返回值。
- 脚本失败跳过补丁，使用动态规则结果或原模板继续渲染，并记录诊断。
- 服务端批量、超时、内存与现有鉴权门禁保持有效。
- 不以关闭 CSP、关闭 sandbox 或绕过超时的方式换取兼容性。

## 12. 参考

- JasperReports JRElement：https://jasperreports.sourceforge.net/api/net/sf/jasperreports/engine/JRElement.html
- jsReport Scripts：https://jsreport.net/learn/scripts
- Paged.js Hooks：https://pagedjs.org/en/documentation/10-handlers-hooks-and-custom-javascript/
- W3C CSS Display：https://www.w3.org/TR/css-display-3/#valdef-display-none
- FastReport VisibleExpression：https://www.fast-report.com/news/fastreport-desktop-2021.1
