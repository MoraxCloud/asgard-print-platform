---
name: worm-print-web-component-standards
description: Use when 在 worm-print-platform 开发或修改 Custom Elements / Shadow DOM 设计器外壳（packages/canvas），包括 <print-designer>、宿主契约、生命周期、attribute/property、CustomEvent、Shadow DOM 样式、可访问性与测试。关键词：Web Components、Custom Elements、Shadow DOM、print-designer、HTMLElement、customElements.define、connectedCallback、attributeChangedCallback。
metadata:
  version: "0.1.2"
  updated: "2026-12-12"
  status: draft-for-review
---

# worm-print-platform Web Components 规范

> **状态**：草案，等待人工评审。评审通过前不落地 ESLint/Prettier，也不改动存量代码。
> **适用范围**：`packages/canvas` 的主入口、`src/core`、`src/shell`、`src/host-contract.ts`、`src/theme-tokens.ts`。
> **不适用**：`packages/canvas/src/vue3/*`（Vue 门面，见 `worm-print-vue3-standards`）；`marketplace/plugins/*` 的插件 UI 也遵循本文的 DOM/框架无关部分。
> **先读**：`packages/canvas/src/print-designer.ts`、`packages/canvas/src/host-contract.ts`、`packages/canvas/README.md`。

## 0. 规则级别与存量口径

- **MUST**：必须遵守，违反即评审不通过。
- **SHOULD**：默认遵守；偏离需在提交说明或 PR 写清理由。
- **存量口径**：只约束新增和本次触碰的代码；不为了统一而重写外壳。碰到本次改动直接相关的监听器泄漏、重复注册、硬编码文案，顺手清理。

## 1. 框架边界

### WC-01 MUST canvas 主入口零框架

`packages/canvas/src` 除 `src/vue3/` 外，不得 `import 'vue'`、`import 'react'`、`import 'lit'` 或任何框架运行时。`vue` 只是可选 peer，只在 `/vue3` 子路径使用。

### WC-02 MUST 不自动注册全局元素

- 包入口只导出 `PrintDesignerElement`、`definePrintDesigner()`、`registerAll()`。
- 不在模块顶层调用 `customElements.define`；由宿主显式调用 `definePrintDesigner()`。
- 注册前用 `customElements.get(tag)` 守卫，避免重复注册抛错。

```ts
export function definePrintDesigner(tag = PRINT_DESIGNER_TAG): void {
  if (typeof customElements === 'undefined') return
  if (!customElements.get(tag)) customElements.define(tag, PrintDesignerElement)
}
```

### WC-03 MUST 标签名与契约集中管理

- 新标签必须以 `print-` 开头、包含连字符，并使用小写。
- 标签名、attribute、property、事件、part、CSS 变量统一放在 `host-contract.ts`，不要在 shell 里散落字符串。
- 新增或修改可观察面时，同步升 `PRINT_DESIGNER_CONTRACT_VERSION` 并更新契约测试。

### WC-04 MUST 不做 customized built-in

不使用 `customElements.define(name, Class, { extends })` 和 `is=`；Safari 不支持。统一继承 `HTMLElement`。

## 2. 类与生命周期

### WC-05 MUST 类名与文件职责清晰

- 类名 `XxxElement extends HTMLElement`，如 `PrintDesignerElement`。
- 文件放 `src/` 顶层，kebab-case；不要把所有元素塞进一个文件。
- 一个自定义元素只负责一个宿主标签；内部子结构用普通 DOM/渲染函数，不注册成新的全局元素。

### WC-06 MUST 构造函数只做最小初始化

构造函数里只允许：

- `super()`
- `this.attachShadow({ mode: 'open' })`
- 字段初始值
- 不读取 attributes、不查询子节点、不派发事件、不访问 `document.body`

```ts
constructor() {
  super()
  this.attachShadow({ mode: 'open' })
}
```

### WC-07 MUST 在 `connectedCallback` 建 DOM 与监听

- DOM 结构、事件监听、观察器、定时器在 `connectedCallback` 建立。
- 重复连接必须幂等：先清理旧监听再建立，或用一个 `initialized` 标志隔离一次性初始化。
- 需要跨连接保留的状态放实例字段；不要依赖闭包里的局部变量。

### WC-08 MUST 在 `disconnectedCallback` 彻底清理

- `removeEventListener` 必须与 `addEventListener` 成对，且使用同一个函数引用。
- 清理 `ResizeObserver`、`MutationObserver`、`IntersectionObserver`、`requestAnimationFrame`、`setTimeout`、`setInterval`。
- 清理宿主注入的回调/订阅；不能假设宿主会替元素回收。

```ts
private onPointerMove = (event: PointerEvent) => { /* ... */ }

connectedCallback(): void {
  window.addEventListener('pointermove', this.onPointerMove)
}

disconnectedCallback(): void {
  window.removeEventListener('pointermove', this.onPointerMove)
}
```

### WC-09 MUST 用 `observedAttributes` + `attributeChangedCallback`

```ts
static get observedAttributes(): string[] {
  return [...PRINT_DESIGNER_ATTRIBUTES]
}

attributeChangedCallback(name: string, oldValue: string | null, value: string | null): void {
  if (oldValue === value) return
  // 归一化后写入内部状态；需要回写 attribute 时先比较，避免递归
}
```

- `oldValue === value` 直接返回，避免无效重绘。
- attribute 只是输入；内部状态以 store/property 为准，不要两边各存一份。
- 需要反射 property 到 attribute 时，先判断值是否变化，防止 `attributeChangedCallback → setter → setAttribute` 递归。

### WC-10 MUST 区分 attribute 与 property

| 输入 | 通道 | 说明 |
| --- | --- | --- |
| 字符串、布尔、枚举 | attribute | HTML 可声明，可在 DevTools 观察 |
| 对象、数组、函数、回调 | property | attribute 会被转成字符串，必须走 property |
| 大数据（模板 JSON、字段清单） | property | 允许同时接受 JSON 字符串，但内部归一成对象 |

规则：

- `template`、`fields`、`fonts`、`designData` 等对象/数组入参，文档只承诺 property；如果接受 JSON 字符串，必须在 setter 里 `try/catch` 归一。
- 布尔 attribute 的 `"false"` 字符串要按显式 false 处理，不要用 `Boolean(value)`。
- Vue 3 会先检查 `key in element`：属性已定义且元素已升级时，`:fields` 可能自动走 property；kebab-case 多词名（`:upload-image`）或元素未升级时会落 attribute，对象变 `"[object Object]"`、函数变源码字符串。门面层不依赖隐式判断，统一显式赋 property；模板强制 property 时用 camelCase 的 `.prop` 参数（`:uploadImage.prop`），见 Vue 规范 VUE-13。

### WC-11 MUST 处理 SSR / Node 环境

- 模块顶层不得访问 `document`、`window`、`customElements`、`localStorage`。
- 在 `connectedCallback` 或函数内部访问，并在入口先判断 `typeof document !== 'undefined'`。
- `localStorage` 读写要 try/catch；隐私模式、跨域 iframe 会抛。

### WC-12 SHOULD 处理元素移动

如果使用了 `Element.moveBefore()`，实现 `connectedMoveCallback()`，避免把“移动”误判成“卸载再挂载”而清空状态。未使用 `moveBefore` 时不需要。

## 3. 渲染与状态

### WC-13 MUST 状态与渲染分离

- 设计器状态在 `src/core/store.ts`；格式栏语义在 `src/core/format.ts`；DOM 结构在 `src/shell/*`。
- `print-designer.ts` 只做外壳装配、事件编排、宿主能力注入；不要把业务算法塞进自定义元素类。
- `shell/*` 的渲染函数读取 `ShellCtx`，通过 `fire(action, arg)` 上报动作；不要在渲染函数里直接改 store。

### WC-14 MUST 全量重绘模型要可预测

本仓外壳采用“状态变更 → `repaint()` 重建子树”的模型：

- `repaint()` 内不要再次触发会调用 `repaint()` 的同步逻辑。
- 需要保留的临时 UI 状态（打开的下拉、正在重命名的页签、字体搜索）放在 `ShellState`，不要放在会被重建的 DOM 上。
- 大列表/拖拽/滚动更新用 `requestAnimationFrame` 合并，避免每个 pointermove 都重建整棵树。

### WC-15 MUST 不信任用户/外部 HTML

- 用户可编辑的富文本、模板 HTML、插件返回的 HTML，插入 DOM 前必须经过既有净化链路（`dompurify` 或 core 的 HTML 生成器）。
- 禁止把未净化的字符串直接赋给 `innerHTML`。
- 属性值优先用 `setAttribute`/`h()`，不要拼接 HTML 字符串。

### WC-16 SHOULD 组件内查询限定在 shadow root

- 用 `this.shadowRoot.querySelector` 或渲染函数持有的引用；不要用全局 `document.getElementById` 找自己的内部节点。
- 需要跨 shadow 边界查询时，明确这是宿主契约的一部分，并写测试。

### WC-17 MUST 所有界面文案走 i18n

- 通过 `core/i18n` 的 `t()` 或实例 translator 取文案；不要在外壳里硬编码中文/英文。
- 新增 key 同步 `core/src/i18n/messages/*`；插件文案用插件前缀注册。
- `lang` 变化后要重绘，且只影响当前实例，不污染全局 locale。

### WC-18 SHOULD 宿主回调失败要降级

`uploadImage`、`uploadDesignBackground`、插件 UI、字体探测等宿主能力都可能失败：

- 未注入时禁用入口或回落内置行为。
- 调用失败时给用户可见提示，不把异常抛穿自定义元素边界。
- 异步回调返回后先判断元素是否仍连接（`this.isConnected`），避免更新已卸载 DOM。

## 4. Shadow DOM 与样式

> 属性台/面板的通行样式规则（令牌消费、浮层裁剪、真实浏览器验收）见 `worm-print-ui-design-standards`。

### WC-19 MUST 使用 open shadow root

统一 `attachShadow({ mode: 'open' })`，便于宿主调试、测试和契约测试访问；不要用 closed 模式。

### WC-20 MUST 样式走 Shadow DOM 隔离

- 组件样式通过 `?inline` 导入并插入 shadow root，例如 `import designerCss from './styles/designer.css?inline'`。
- 不要在组件内写全局选择器（`body`、`*`、`html`）或依赖宿主页面的 CSS。
- `:host` 只放必要的布局基线（`display`、`width`、`height`）；排版、盒模型等会影响画布测量的属性不要 blanket 声明。

### WC-21 MUST 主题用 CSS 自定义属性

- 颜色、间距、圆角、阴影使用 `--pd-*` 或 core 共享 token；不要在 shell 里散落品牌色。
- 宿主可通过 `theme` / `themeConfig` 覆盖；覆盖只影响外壳，不影响画布纸张与元素渲染。
- 新增宿主可见主题令牌需同步 `host-contract.ts` 的 `PRINT_DESIGNER_THEME_TOKENS` 与 `core/styles/theme.css`；内部刻度令牌（间距/字号/圆角/动效/层级）只写 theme.css，不进宿主契约。

### WC-22 MUST 不手改生成文件

- `packages/canvas/src/styles/designer.css` 由 `scripts/gen-styles.mjs` 从 `packages/core/src/styles/designer.css` 派生。
- `packages/canvas/src/core/icons.ts` 由 `scripts/gen-icons.mjs` 派生。
- 改样式/图标请改 `core/src/styles` 或图标源，再运行：

```bash
npm run styles -w @worm-print-platform/canvas
```

### WC-23 MUST 不写 Vue 的 `:deep()`

`:deep()` 只对 Vue SFC scoped 样式有意义；canvas 是原生 Shadow DOM，写了会被浏览器当未知伪类丢弃。用 `:host`、`::part()`、CSS 变量或普通选择器。

### WC-24 SHOULD 暴露稳定的 `part`

需要宿主定制内部节点时，用 `part="..."`，并把 part 名加入 `PRINT_DESIGNER_PARTS`；改 part 名属于宿主契约变更，按 semver 处理。

### WC-25 SHOULD 控制 `!important` 与内联样式

- 优先用选择器层级和 CSS 变量解决覆盖，不用 `!important`。
- 动态尺寸/位置可以用内联样式；静态观感放样式表。
- 不要为了让宿主页面“看起来对”而改 shadow 内部布局，先确认问题在宿主还是组件。

## 5. 事件与宿主契约

### WC-26 MUST 用 `CustomEvent` 且统一事件选项

```ts
this.dispatchEvent(new CustomEvent(PRINT_DESIGNER_EVENT.save, {
  detail: json,
  ...PRINT_DESIGNER_EVENT_OPTIONS, // { bubbles: true, composed: true }
}))
```

- 事件名 kebab-case，统一 `print-` 前缀，集中在 `host-contract.ts`。
- `detail` 类型写入 `PrintDesignerEventMap`，宿主可直接按事件名推断。
- 需要跨 shadow 边界传播时必须 `composed: true`；需要冒泡到宿主时 `bubbles: true`。

### WC-27 MUST 不在构造函数/渲染中途派发事件

事件应在状态提交后派发：保存成功、预览生成完成、帮助入口被点击。不要在 `repaint()` 过程中派发，避免宿主回调重入导致半更新状态。

### WC-28 MUST 契约变更同步版本与测试

- 新增可选 attribute/property/method/event/part/CSS 变量：MINOR。
- 移除/改名/改变 detail 形状：MAJOR。
- 文档/注释：PATCH。
- 更新 `PRINT_DESIGNER_CONTRACT_VERSION`，并跑 `packages/canvas/src/__tests__/host-contract.spec.ts`。

### WC-29 SHOULD 方法暴露保持最小

`PrintDesignerMethods` 只放宿主真正需要的方法（`getTemplateJson`、`loadTemplate`、`save`、`validateTemplate`、`getGeometryWarnings`、`setLocale`）。内部方法不要为了测试方便加到公共契约；测试可以通过实例访问或行为断言。

## 6. 可访问性

### WC-30 MUST 交互控件可键盘操作

- 按钮用 `<button>`，链接用 `<a>`，不要用 `<div @click>` 模拟。
- 自定义下拉/弹窗要支持 `Enter`/`Space` 打开、`Esc` 关闭、方向键导航。
- 焦点可见：不要全局 `outline: none` 而不给替代样式。

### WC-31 MUST 弹窗管理焦点

- 打开时把焦点移入弹窗，关闭时还给触发元素。
- 使用 `aria-modal="true"`、`role="dialog"`、可读的 `aria-label`/`aria-labelledby`。
- 焦点陷阱只包住当前弹窗，不要吞掉浏览器快捷键。

### WC-32 SHOULD 不只用颜色传达状态

选中、错误、禁用等状态同时用文字、图标、`aria-*` 或形状表达；对比度满足 WCAG AA。

## 7. 测试与验收

### WC-33 MUST 新行为有单元/契约测试

- 测试环境：Vitest + happy-dom。
- 每个用例结束清理 `document.body.innerHTML`，避免元素残留和监听器串扰。
- 覆盖：attribute/property 同步、事件 detail、断开清理、重复连接幂等。
- 新增/修改宿主契约必须更新 `host-contract.spec.ts`。

```ts
beforeEach(() => {
  document.body.innerHTML = ''
  definePrintDesigner()
})

afterEach(() => {
  document.body.innerHTML = ''
})
```

### WC-34 SHOULD 用行为断言，不测内部实现

断言渲染结果、事件、公开方法、DOM 结构；不要断言私有字段或某次 `repaint` 的调用次数，除非该次数就是契约。

### WC-35 验证命令

```bash
npm run test -w @worm-print-platform/canvas
npm run typecheck -w @worm-print-platform/canvas
npm run build -w @worm-print-platform/canvas
```

改样式/图标后先 `npm run styles -w @worm-print-platform/canvas`；改宿主契约后跑契约测试与 `npm run build`。

## 8. 工具映射（评审通过后落地）

| 规则 | ESLint / 检查 |
| --- | --- |
| WC-01/02/04 | `no-restricted-imports`（canvas 非 vue3 目录禁止 `vue`）；自定义脚本检查顶层 `customElements.define` |
| WC-06/07/08/09 | `eslint-plugin-wc` 的 recommended 规则；重点覆盖构造函数访问 attribute、closed shadow root、监听器清理 |
| WC-14/15 | 自定义 `no-restricted-syntax` 禁止未净化 `innerHTML`；评审兜底 |
| WC-17 | 自定义脚本扫描 shell 中的中文硬编码（允许白名单：注释、测试） |
| WC-22 | 生成文件头注释 + `git diff` 检查；不要对生成文件跑格式化 |

**存量体检结论**：Prettier 全仓试跑会触及约 520 个文件、约 5.7 万行，其中包含 canvas 大量手工紧凑排版；评审通过后先只对新增/修改文件执行格式检查，全仓格式化单独评估。

## 9. 评审清单

- [ ] 没有在 canvas 主入口引入 Vue/React/Lit
- [ ] 标签名、attribute、property、事件、part 集中在 `host-contract.ts`
- [ ] 构造函数没有读 attribute/子节点/派发事件
- [ ] `connectedCallback` 与 `disconnectedCallback` 的监听、观察器、定时器成对
- [ ] attribute 变化有 `oldValue === value` 守卫，无反射递归
- [ ] 对象/函数入参只走 property，布尔 attribute 正确处理 `"false"`
- [ ] 样式走 shadow root，没有 `:deep()`、全局选择器或手改生成文件
- [ ] 文案走 i18n，没有硬编码中文/英文
- [ ] 事件是 `CustomEvent`，带 `bubbles/composed` 与类型化 detail
- [ ] 新增行为有测试，契约变更已升版本并跑契约测试
