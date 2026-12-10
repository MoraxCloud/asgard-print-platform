# 打印链路

三条链路吃同一份 `templateJson + printData + baseUrl`；字体地址另由 `fontBaseUrl` 控制，三端产出一致（core 同构渲染）。

## 浏览器打印（链路 A）

- NPM 宿主：`import { renderHtmlPages, browserCodeRenderer } from '@worm-print-platform/core/browser'`，渲染进 iframe 后 `iframe.contentWindow.print()`。
- 浏览器直挂：`WormPrintCanvas.renderHtmlPages(template, data, baseUrl, WormPrintCanvas.browserCodeRenderer)`，全局已内联 core 执行器。
- 预览和实际打印必须用同一份 `templateJson + printData + baseUrl`（及可选 `fontBaseUrl`）；`renderHtmlPages` 返回的 `warnings`（出纸裁切预估）可在预览层展示，不阻断打印。

## 服务端 PDF（链路 B）

部署独立 `services/render` 微服务，宿主后端持有 `RENDER_API_KEY` 并代理 `/render/pdf`（注入 `x-render-key`）。前端不保存渲染密钥，不虚构 core 内的 PDF 服务。细节见 [服务端渲染](server-render.md)。

## 桌面客户端静默打印（链路 C）

- NPM 宿主从 `@worm-print-platform/core/client` 导入 `PrintClient`；直挂宿主用 `WormPrintCanvas.PrintClient`。
- 浏览器与桌面客户端必须同机，客户端只绑定 `127.0.0.1`。
- 推荐 `printHtml`：先用 `renderHtmlPages` 在浏览器渲染，再把结果直送客户端静默出纸（core 升级无需重发客户端）；`print()` 为兼容通道。
- `BUSY` 由宿主排队重试，客户端不提供离线补打队列。细节见 [静默打印](silent-print.md)。

链路 A 的浏览器渲染结果与链路 C 的 `printHtml` 输入是同一个 `renderHtmlPages` 产物——宿主自绘预览层时用一份渲染结果即可同时支撑「浏览器打印」和「静默打印」两个按钮。

## 资源基址：baseUrl 与 fontBaseUrl

`baseUrl` 与 `fontBaseUrl` 是两个独立的资源根，不要合并：

- `baseUrl`：页面内相对图片地址（含表格图片单元格）的基址。
- `fontBaseUrl`：模板 `fonts[].files[].url` 的基址。字体常与业务站点不同源（CDN、字体服务），需要单独指定。
- 绝对 URL、`data:`、协议相对 `//host/...` 均原样使用，不拼接。

图片有两种来源：设计器上传由宿主 `uploadImage` 返回可直接访问的 URL，不经过 `baseUrl`；已有业务数据可以写相对路径，由 `baseUrl` 在渲染阶段拼接。表格图片单元格与普通图片元素规则一致。

| 链路 | 图片基址 | 字体基址 | 典型入口 |
| --- | --- | --- | --- |
| A 浏览器预览 / 打印 | `baseUrl` | 同源可省略；交给 `printHtml` 前必须绝对化 | `renderHtmlPages(..., { fontBaseUrl: fontBaseUrl ?? baseUrl })` |
| B 服务端 PDF | 请求 `baseUrl` | `fontBaseUrl ?? baseUrl` | `POST /render/pdf` 的 `{ templateJson, printData, baseUrl, fontBaseUrl? }` |
| C 客户端 `print()` 自渲染 | `baseUrl` | `fontBaseUrl ?? baseUrl` | `client.print(template, data, { baseUrl, fontBaseUrl })` |
| C 客户端 `printHtml()` | 预渲染时必须传 `baseUrl` 绝对化 | 预渲染时必须传 `fontBaseUrl` 绝对化 | `client.printHtml(rendered, ...)`；协议载荷不含基址 |
| 导出 PDF 插件 | `options.baseUrl` | `options.fontBaseUrl ?? options.baseUrl` | 插件导出参数 |

core 的回落规则：

- 服务端 PDF、桌面客户端 `print()`（客户端自渲染）：使用 `fontBaseUrl ?? baseUrl`，只传 `baseUrl` 即可。
- 浏览器 `renderHtmlPages`：`fontBaseUrl` 缺省为 `''`，表示保留 `/fonts/...`，由当前文档 origin 解析；空串是显式值，不会回落到 `baseUrl`。这是为了与设计器画布注入 `@font-face` 的语义一致。
- 因此，浏览器预览/浏览器打印同源场景可以不传 `fontBaseUrl`；一旦把 HTML 交给另一个文档（最典型是 `printHtml`，客户端以 `file://` 加载），必须显式传 `fontBaseUrl`，让字体地址在预渲染阶段绝对化。
- 导出 PDF 插件用 `fontBaseUrl ?? baseUrl` 做字体校验与加载；浏览器环境复用 `renderHtmlPages` 时同样需要显式传 `fontBaseUrl`。

推荐宿主数据包只暴露一个 `baseUrl`，需要时再提供可选的 `fontBaseUrl`：

```ts
const rendered = await renderHtmlPages(template, data, baseUrl, browserCodeRenderer, {
  fontBaseUrl: fontBaseUrl ?? baseUrl,
})
await client.printHtml(rendered, { printerName })
```

`printHtml` 的协议载荷只有 HTML 与纸张/打印参数，不包含 `baseUrl`/`fontBaseUrl`；客户端无法从 `file://` 临时文件推断原站点 origin。CSP 已设置 `base-uri 'none'`，也不能靠注入 `<base>` 补救。

## 接管设计器的预览/保存入口

宿主要自定义打印与预览业务（自己的业务按钮、弹窗、出纸链路）时，用 `showPreview` / `showSave` 隐藏设计器工具栏的「预览 / 保存」按钮（契约 1.1.0 起，默认显示）：

- 原生：`el.showPreview = false` / `el.showSave = false`，或声明式 `show-preview="false"` / `show-save="false"`。
- Vue 3 门面：`:show-preview="false"` / `:show-save="false"`。

隐藏只影响按钮出图，不关闭能力：`save()` 方法（先拼版校验再派发 `save` 事件）与 `save` / `preview` 事件照常可用。典型接法：宿主业务按钮里调 `el.save()` 落库，再取 `getTemplateJson()` + 业务数据走上面三条链路之一出纸。
