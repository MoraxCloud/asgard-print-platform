---
name: worm-print-vue3-standards
description: Use when 在 worm-print-platform 编写或修改 Vue 3 代码，主要是 demos/apps/vue3 示例与 packages/canvas/src/vue3 门面；覆盖 script setup、defineProps/Emits/Model、自定义元素绑定、响应式、watch 清理、样式、composable、测试与验收。关键词：Vue3、Vue 3、script setup、defineProps、defineEmits、defineModel、自定义元素、print-designer、Vue 宿主。
metadata:
  version: "0.1.0"
  updated: "2026-12-08"
  status: draft-for-review
---

# worm-print-platform Vue 3 规范

> **状态**：草案，等待人工评审。评审通过前不落地 ESLint/Prettier，也不改动存量代码。
> **适用范围**：`demos/apps/vue3/**`、`packages/canvas/src/vue3/**`、文档中的 Vue 3 示例。
> **不适用**：Vue 2 / React / jQuery demo；Element Plus 后台页面（那是另一个项目的 `vue3-coding-standards`，与本仓无关）。
> **先读**：`demos/apps/vue3/src/App.vue`、`demos/apps/vue3/vite.config.js`、`packages/canvas/src/vue3/PrintDesigner.ts`、`docs/guide/02-vue3.md`。

## 0. 规则级别与存量口径

- **MUST**：必须遵守，违反即评审不通过。
- **SHOULD**：默认遵守；偏离需在提交说明或 PR 写清理由。
- **存量口径**：只约束新增和本次触碰的代码。`demos/apps/vue3` 当前是 `<script setup>` + JavaScript，不强制迁移到 TypeScript；门面是 TypeScript `defineComponent`，不要为了“统一”改成 SFC。

## 1. 职责边界

### VUE-01 MUST Vue 3 只承担 demo 与门面

- `demos/apps/vue3` 是宿主接入示例，不是生产后台，不引入 Element Plus、Pinia、Vue Router、Axios 等后台基础设施。
- `packages/canvas/src/vue3` 是自定义元素的 Vue 门面，只做 props → property、事件转译、生命周期桥接；设计器逻辑仍在 `packages/canvas/src`。
- `core`、`plugin-kit` 不得依赖 Vue。

### VUE-02 MUST demo 只消费包导出

```ts
// ✅
import { createDefaultTemplate } from '@worm-print-platform/canvas'
import { PrintClient } from '@worm-print-platform/core/client'

// ❌ 不相对引用 packages 源码
import { createDefaultTemplate } from '../../../packages/canvas/src/core/default-template'
```

### VUE-03 MUST 在 Vite 编译期声明自定义元素

`demos/apps/vue3/vite.config.js` 已有：

```js
vue({
  template: {
    compilerOptions: {
      isCustomElement: tag => tag.startsWith('print-'),
    },
  },
})
```

新增 `print-*` 标签不需要注册成 Vue 组件；不要为了消除警告去 `app.component()` 注册。

### VUE-04 MUST 门面不引入 SFC / `@vitejs/plugin-vue`

`packages/canvas/src/vue3/PrintDesigner.ts` 用 `defineComponent` + 渲染函数，原因是 canvas 主入口坚持零框架、不引入 Vue 编译插件。新增门面组件继续用 `h()`/渲染函数，不要放 `.vue` 文件到 `packages/canvas/src/vue3`。

## 2. SFC 结构

### VUE-05 SHOULD 新组件用 `<script setup>`

- `demos/apps/vue3` 现有组件全部是 `<script setup>`；新组件保持一致。
- 需要 TypeScript 的新文件写 `<script setup lang="ts">`；已有 `.vue` 是 JS 的，不强制迁移，也不要在同一文件混用 JS/TS。
- 不使用 Options API；需要兼容老代码时，至少新逻辑写组合式函数。

### VUE-06 SHOULD 文件内块顺序保持一致

现有 `App.vue` 是 `template` → `script`，`SampleThumb.vue` 是 `script` → `template`。新文件推荐：

```vue
<script setup>
// ...
</script>

<template>
  <!-- ... -->
</template>

<style scoped>
/* ... */
</style>
```

同一文件内不要来回跳；如果修改现有文件，跟随它已有的顺序。

### VUE-07 MUST 组件与 composable 命名

| 对象 | 规则 | 例子 |
| --- | --- | --- |
| 组件文件 | PascalCase | `SampleThumb.vue`、`AutoShowOverlay.vue` |
| composable | `useXxx` | `useAutoShow.js` |
| 普通工具模块 | kebab-case / camelCase 跟随现有 | `sample-url.js`、`preview-scroll.js` |
| props | camelCase 声明，模板 kebab-case 使用 | `initialTemplate` → `:initial-template` |
| 事件 | kebab-case | `@dblclick-element`、`@update:model-value` |

### VUE-08 SHOULD 单文件职责单一

- 页面级组件可以编排多个子组件/composable；不要把打印请求、URL 同步、模板变换全部堆在 `App.vue` 的模板里。
- 逻辑超过一个屏幕能读完时，抽到 `src/<domain>/useXxx.js` 或 `src/<domain>.js`，并给纯函数补测试。
- 不为“以后可能复用”提前抽象；出现第二个消费方再抽。

## 3. Props / Emits / v-model

### VUE-09 MUST 不直接修改 props

需要派生值时用 `computed`；需要本地可写状态时用 `ref` 初始化，再通过 `watch` 同步：

```js
const props = defineProps({
  template: { type: Object, required: true },
})

const localTemplate = ref(props.template)
watch(() => props.template, value => {
  localTemplate.value = value
})
```

### VUE-10 SHOULD 新 TS 组件用类型化 props

```ts
interface Props {
  template: TemplateData
  data?: Record<string, unknown>
}

const props = withDefaults(defineProps<Props>(), {
  data: undefined,
})
```

现有 JS 组件继续用运行时 `defineProps({ ... })`；复杂对象用 `type: Object` + `required`，不要用 `type: [Object, Array]` 掩盖形状。

### VUE-11 MUST 事件用 `defineEmits` 声明

```js
const emit = defineEmits(['save', 'preview'])
```

- 事件名 kebab-case；`v-model` 用 `update:modelValue`。
- 不通过 `$emit` 字符串散落调用；新增事件同步更新调用方与文档。
- 事件载荷保持最小：能传 id 就不传整个响应对象。

### VUE-12 SHOULD 双向绑定优先 `defineModel`

Vue 3.4+ 可用：

```ts
const model = defineModel<string>()
```

需要多个 `v-model` 时用参数形式；不要用“props + emit”手写两份再同步。

### VUE-13 MUST 对象/函数入参必须确保以 property 写入

Vue 3 的真实规则不是“自定义元素一律 `setAttribute`”：

1. Vue 先检查 `key in element`，属性存在时走 DOM property；
2. 否则回退 `setAttribute`，对象被转成 `"[object Object]"`，函数变成源码字符串，元素侧拿到的是不可用值。

官方说明见 [Passing DOM Properties](https://vuejs.org/guide/extras/web-components.html#passing-dom-properties)；运行时判断在 `@vue/runtime-dom` 的 `shouldSetAsProp`（`return key in el`）。

三种常见情况：

| 写法 | 结果 |
| --- | --- |
| `:fields="fields"`，元素已升级且类上定义了 `fields` | Vue 走 property，能拿到对象 |
| `:upload-image="upload"`，元素属性名是 `uploadImage` | `key in el` 为 false，走 attribute；函数变成字符串 |
| 元素尚未 `customElements.define` 就挂载 | `key in el` 全为 false，对象/函数都走 attribute |

不要依赖第一种隐式行为：注册时机、kebab-case 与 camelCase 名称不一致、属性后续改名，都会让它退回 attribute。本项目统一显式写 property：

```vue
<!-- ✅ 字符串/布尔 attrs 可以留在模板上 -->
<print-designer ref="designerRef" is-edit="true" show-help="true" />

<!-- ✅ 强制 property：多词属性必须用 camelCase 参数名 -->
<print-designer
  ref="designerRef"
  :template.prop="template"
  :fields.prop="fields"
  :uploadImage.prop="upload"
/>
```

```js
// ✅ 或者通过 ref 直接赋值，最直观
const designerRef = ref(null)

watchEffect(() => {
  const el = designerRef.value
  if (!el) return
  el.template = template.value
  el.fields = fields.value
  el.uploadImage = upload
})
```

注意：`:upload-image.prop` 会被编译成 `".upload-image"`，`patchDOMProp` 设置的是 `el['upload-image']`，不会触发 `uploadImage` setter；多词属性一律用 camelCase 参数名。这是自定义元素 property 的例外，不要推广到普通 Vue 组件的 props（普通组件仍用 kebab-case）。

门面 `packages/canvas/src/vue3/PrintDesigner.ts` 已经按 ref 赋值实现；直接使用 `<print-designer>` 的 demo 必须自己保证 property 写入。

### VUE-14 SHOULD 只暴露必要方法

SFC 用 `defineExpose`，门面用 `expose()`；暴露面与 `PrintDesignerMethods` 对齐。不要暴露内部 store、DOM 节点或未文档化的方法。

## 4. 响应式与副作用

### VUE-15 SHOULD 按数据形态选 API

| 场景 | 用法 |
| --- | --- |
| 原始值、单个对象、DOM 引用 | `ref` |
| 一组协作字段的整体替换 | `reactive`（或一个 `ref` 包对象） |
| 大模板 JSON、第三方实例、不需深响应的数据 | `shallowRef` |
| 派生值 | `computed` |

现有 demo 以 `ref` 为主，`activeData`、`currentSample` 用 `shallowRef` 避免深代理大对象；新代码跟随这个判断，不要无脑 `reactive`。

### VUE-16 MUST computed 保持纯函数

- 不在 `computed` 里发请求、写 localStorage、改其他状态。
- 不在 `computed` 里读 `Date.now()`/`Math.random()` 这类不稳定值；需要时用 `ref` + 定时更新。
- 复杂计算抽成纯函数，`computed` 只做调用。

### VUE-17 MUST watch 显式声明依赖并清理

```js
watch(
  () => props.lang,
  value => {
    if (value !== undefined) designerRef.value.lang = value
  },
)

onBeforeUnmount(() => {
  // 移除事件监听、取消 RAF/定时器、断开 observer
})
```

- 不用 `watch` 监听整个 `route`/大对象；监听具体字段。
- 需要 DOM 更新后执行时用 `flush: 'post'` 或 `nextTick`。
- `watchEffect` 只用于依赖简单、无需旧值的场景；复杂依赖用 `watch`。
- 异步回调返回后先判断组件是否已卸载/元素是否仍连接。

### VUE-18 MUST 生命周期清理成对

- `addEventListener` ↔ `removeEventListener`，函数引用保持一致。
- `setTimeout`/`setInterval` ↔ `clearTimeout`/`clearInterval`。
- `requestAnimationFrame` ↔ `cancelAnimationFrame`。
- `ResizeObserver`/`MutationObserver`/`IntersectionObserver` ↔ `disconnect()`。
- 第三方实例（打印客户端、图表、预览 iframe）在 `onBeforeUnmount` 释放。

### VUE-19 SHOULD 避免模板里的复杂表达式

```vue
<!-- ✅ -->
<div v-for="item in visibleItems" :key="item.id">{{ item.label }}</div>

<!-- ❌ 模板里做过滤、排序、字符串拼接 -->
<div v-for="item in items.filter(...).sort(...)" :key="item.id">...</div>
```

把过滤/排序放 `computed`；模板只做展示和事件绑定。

### VUE-20 MUST `v-for` 用稳定 key

- 用业务 id，不用数组下标；只有静态、永不重排的装饰线可以用下标。
- 不把 `v-if` 和 `v-for` 放在同一元素上；需要条件过滤时先 `computed` 再循环。
- 列表项组件化后，`key` 放在组件上，不要放在内部根节点。

## 5. 样式与资源

### VUE-21 MUST 组件样式默认 scoped

```vue
<style scoped>
.thumb-stage { /* ... */ }
</style>
```

- 只有真正的全局样式（reset、主题变量）放独立 CSS 入口。
- 不用 Tailwind/UnoCSS；本仓没有安装，写工具类不会产生样式。
- 不靠 `:deep()` 改 `print-designer` 内部；Shadow DOM 已经隔离，宿主样式不应穿透。

### VUE-22 SHOULD 颜色/间距走 CSS 变量

- 优先使用设计器 token 或宿主自己的 `--demo-*` 变量；不要在多个组件里重复硬编码品牌色。
- 演示页允许有自身视觉风格，但同一页面内保持一致。
- 新增全局变量放 `demos/apps/vue3/src` 的样式入口，不要散落在单组件。

### VUE-23 MUST 静态资源路径可部署

- `public/` 资源用 `import.meta.env.BASE_URL` 拼基址，尤其是 Pages 子路径部署。
- 不把大图片转成超长 base64 塞进组件；放 `public/images` 或按需 import。
- 打印模板里的相对图片路径由宿主 `BASE_URL` 处理，不要在模板数据里写死 localhost。

## 6. canvas/src/vue3 门面专项

### VUE-24 MUST 用 `defineComponent` + 渲染函数

门面不依赖 `@vitejs/plugin-vue`；组件用 `defineComponent({ name, props, emits, setup })`，返回 `() => h('print-designer', { ref: elRef })`。

### VUE-25 MUST props 同步区分 undefined

门面里大量 `if (props.x !== undefined)` 是刻意的：`undefined` 表示“宿主没传，保持元素默认”，不能写成 `if (props.x)`，否则 `false`/`0`/空字符串会被误判。

### VUE-26 MUST 事件监听成对且转译 detail

```ts
onMounted(() => {
  const el = elRef.value
  if (!el) return
  onSave = (ev: Event) => emit('save', (ev as CustomEvent<string>).detail)
  onPreview = () => emit('preview')
  el.addEventListener('save', onSave)
  el.addEventListener('preview', onPreview)
})

onBeforeUnmount(() => {
  const el = elRef.value
  if (onSave) el?.removeEventListener('save', onSave)
  if (onPreview) el?.removeEventListener('preview', onPreview)
  onSave = null
  onPreview = null
})
```

### VUE-27 MUST SSR 安全

门面在 `setup` 里先判断 `typeof customElements !== 'undefined'` 再调用 `definePrintDesigner()`；不要在模块顶层访问 `customElements`/`document`。

### VUE-28 MUST 门面契约与宿主契约同步

新增 attribute/property/event/method 时，同步更新：

- `packages/canvas/src/host-contract.ts`
- `packages/canvas/src/vue3/PrintDesigner.ts` 的 props/emits/expose
- `packages/canvas/src/vue3/__tests__/vue3-compat.spec.ts`
- `docs/guide/02-vue3.md`

## 7. demo 专项约定

### VUE-29 SHOULD 示例来源单一

- 示例模板集中在 `src/templates*`；`App.vue` 只做选择和编排。
- 示例 URL 同步走 `sample-url.js`；不要在多个组件里各写一份解析逻辑。
- 新增示例时同步测试 `sample-url.test.mjs` 的可见性/回退规则。

### VUE-30 MUST 打印链路不泄露密钥

- 浏览器打印、服务端 PDF、客户端静默打印分别走 `browser-render`、`render-client`、`core/client`。
- render 微服务密钥只放在 Vite dev proxy 或后端；前端代码、模板 JSON、截图里都不能出现。
- 新增打印入口时，先确认走哪条链路，不要把三种调用混在一个函数里。

### VUE-31 SHOULD 批量与单份数据结构明确

- `printData` 对象 = 单份，数组 = 批量；由 `batchEnabled` 统一切换。
- 组件/函数接收 `printData` 时在类型或注释里写清允许的形态，不要靠调用方猜。
- 批量数据派生逻辑集中在一处，避免自定义数据与批量内容脱节。

### VUE-32 SHOULD 顶部操作栏遵守 overflow 契约

demo 顶部操作栏依赖 `data-overflow-unit` / `data-overflow-spacer` / `data-overflow-more` 与 `initTopbarOverflow` 配合。新增按钮时：

- 给按钮外层加 `data-overflow-unit="<name>"`。
- 如果希望窄屏折叠，在“更多”面板里加对应的 `data-overflow-slot`。
- 不要用固定宽度/绝对定位绕过 overflow 机制。

## 8. 测试与验收

### VUE-33 SHOULD 纯逻辑优先抽函数测试

- URL 解析、模板变换、批量数据派生等纯逻辑放 `.js`/`.ts`，用 Node `node:test` 或 Vitest 直接测。
- 不为静态模板结构写快照测试；版式变化频繁，快照只会制造噪音。
- 需要挂载组件时用 happy-dom，断言用户可见行为与事件，不断言内部 ref。

### VUE-34 验证命令

```bash
npm run build -w @worm-print-platform/canvas
npm run test -w @worm-print-platform/canvas
npm run dev:demos:vue3
npm run build --prefix demos/apps/vue3
```

涉及自定义元素属性/事件时，额外跑 `npm run test -w @worm-print-platform/canvas -- vue3`。

## 9. 工具映射（评审通过后落地）

| 规则 | ESLint / Prettier |
| --- | --- |
| VUE-05/09/11/20 | `eslint-plugin-vue` 的 `vue3-essential` + `vue3-strongly-recommended`；`vue/no-mutating-props`、`vue/require-v-for-key`、`vue/no-use-v-if-with-v-for` |
| VUE-10/24 | `typescript-eslint` + `vue-eslint-parser`（仅 TS SFC）；门面 TS 走 TS 规则 |
| VUE-21 | 禁止 Tailwind 类名；scoped 样式检查由评审兜底 |
| 格式 | Prettier + `prettier-plugin-vue`；只对新增/修改的 Vue 文件执行，存量不一次性重排 |

**存量体检结论**：`demos/apps/vue3` 当前 3 个 `.vue` 文件都是无 `lang="ts"` 的 `<script setup>`；不要为了套规范批量加 `lang="ts"` 或重排模板顺序。

## 10. 评审清单

- [ ] Vue 3 代码只在 demo 或 `/vue3` 门面，没有污染 core/plugin-kit
- [ ] demo 只 import 包导出，没有相对穿透 packages 源码
- [ ] `<script setup>`；新 TS 文件有 `lang="ts"`，存量 JS 未被强行迁移
- [ ] props 不直接修改，事件用 `defineEmits`，双向绑定优先 `defineModel`
- [ ] 自定义元素的对象/函数入参已确保以 property 写入；`.prop` 参数用 camelCase，没有依赖 `key in el` 的隐式判断
- [ ] `computed` 纯函数，`watch` 依赖具体、清理成对
- [ ] `v-for` 有稳定 key，没有 `v-if` + `v-for` 同节点
- [ ] 样式 scoped，无 Tailwind/`:deep()` 改 Shadow DOM
- [ ] 打印链路不泄露密钥，批量/单份数据形态明确
- [ ] 相关构建、测试、demo 启动验证通过
