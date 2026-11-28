# apps/vue3 · Vue 3 宿主集成示例

一个独立 npm 工程，只用公开包 `@worm-print-platform/canvas` + `@worm-print-platform/core`，
页面里把集成过程全摊开：设计器挂载、模板/字段注入、宿主回调、事件、三条打印链路。

界面版式是四个子工程的同源基准：顶栏 + 全屏画布 + 四个弹层
（打印预览 / 打印输出 / 示例库 / 自定义字段与数据）。本工程的
`src/styles/demo-ui.css` 是四份同源样式的唯一源，改动后运行 `npm run styles:demos` 同步到其余三宿主，
本工程的 `.vue` 不写任何私有布局样式。

## 跑起来

```bash
npm install
npm run dev        # http://localhost:9331

# 可选：不装也能跑，弹窗里显示「离线」并给出可读提示
npm run dev -w @worm-print-platform/render     # 服务端 PDF（3001，dev 代理注入密钥）
# 客户端静默打印需要本机跑着 print-client 桌面客户端（ws 127.0.0.1:17521）
```

AI 助手走同源 `/v1` 代理到 DeepSeek Flash：先在仓库根目录填好
`services/ai-proxy/config.json` 的 `apiKey`（模板见 `config.example.json`，该文件不入库），
再运行 `npm run dev:ai-proxy`（8787），最后启动本 demo。

验收：`node demos/scripts/verify-demo.mjs http://localhost:9331/`（应末行 `32/32 通过`）。

## 抄进自己项目只需要四处

| 位置 | 内容 |
| --- | --- |
| `npm i @worm-print-platform/canvas @worm-print-platform/core` | 两个包，无 UI 组件库依赖（`canvas` 与主线同号发布正式版，取 `latest`，为后续维护迭代的稳定主版本） |
| `src/main.js` | `registerAll()` 一次，注册 `<print-designer>`（设计器样式在组件 Shadow DOM 内，不必引 css） |
| `vite.config.js` | `@vitejs/plugin-vue` 的 `template.compilerOptions.isCustomElement: tag => tag.startsWith('print-')` |
| `src/App.vue` | 版式骨架 + property 注入 + 事件监听 + 三条出纸链路；`src/SampleThumb.vue` 为示例库卡片缩略图（几何工具取自 core） |

自动演示是 Vue3 demo 专属模块，位于 `src/auto-show/`，可整目录删除；删除时同时移除 `App.vue` 中的 `useAutoShow` 调用与 `AutoShowOverlay` 组件。

## 市场插件接入

插件更新按 **npm → Gitee → GitHub** 顺序回退；安装器默认 `auto` 已遵循该顺序。市场 `dist` 必须纳入宿主版本控制，不要用通用 `dist/` 规则忽略；本地插件由 `src/main.js/ts` 静态 import，不写进 Vite `optimizeDeps.include`。完整配置、升级回滚与 ECharts 6 测试边界见 [插件安装与配置](../../../docs/guide/07-plugin-install.md#25-宿主仓库与测试边界)。

## 三个必须知道的口径

1. **对象入参只能赋 property**。Vue 的 `:template="obj"` / `:fields="arr"` 会走 `setAttribute` 被字符串化，
   所以 `App.vue` 在 `onMounted` 里 `el.fields = ...`、`el.template = ...`、`el.uploadImage = fn`。
   字符串开关（`is-edit="true"`、`show-help="true"`）写在模板属性上即可。
2. **`fields` 没有 getter**。要读回宿主字段看 `el.store.fields`；`el.template` 的 getter 返回的是当前画布 JSON。
3. **事件是 CustomEvent**。`@save` 的 `event.detail` 是模板 JSON 字符串（宿主自己持久化，demo 里顺手下载成文件）；
   `@preview` 额外带同一份 JSON；另有 `@help`、`@dblclick-element`（`event.detail` **就是元素 id 字符串本身**，
   不是 JSON，无需 `JSON.parse`）、`@dblclick-cell`（`event.detail` 为 `{ elementId, r, c, cellId }` 对象）。
   旁路取模板用 `el.getTemplateJson()`，但它绕过拼版校验，保存/导出前要自己调 `el.validateTemplate()`。

## 页面上能点的集成动作

顶栏：自定义字段与数据 / 加载示例 / 导出模板 / 导入模板 / 清空 / 打印输出 / 批量开关，另有「宿主示例」下拉互跳四个宿主。
示例库弹窗：分组页签（全部·单据·标签·小票）+ 版式缩略图卡片 + 双击或「使用该模板」应用。
自定义弹窗：粘贴字段/数据 JSON、格式化、非法拦截、应用即时生效。
预览：点设计器自身「预览」触发 `@preview` → 全屏预览层用 core 同构管线出纸（Esc 关闭，「打印」走 `contentWindow.print()`）。
打印输出弹窗：服务端 PDF（`/render-api` 代理，密钥不进前端）与客户端静默打印
（`PrintClient.connect/listPrinters/printHtml`），首次打开探测一次，离线自动置灰降级。

端口：9331。批量数据在 `src/templates.js` 的 `batchData`，改成你的接口返回即可。
