# 示例 Demo 可分享的模板地址（设计稿）

日期：2026-12-08
范围：`demos/apps/{vue3,vue2,react,jquery}` 四个示例宿主

## 目标

示例库里的每份模板都能用一条地址直接打开，分享出去对方点开就是该模板，不必自己翻卡片。
URL 粒度为**具体示例 id**，形如：

```
https://worm-longliu.github.io/worm-print-platform/canvas/vue3/purchase-receipt/
http://localhost:9331/purchase-receipt/
```

## 非目标

- `print-demo`（模板来自后端 mock 列表、自带 vue-router）不在本次范围。
- 不做 hash 路由（`#/id`）或查询参数（`?sample=id`）作为主入口。
- 不做模板设计态/页级的深链，只定位到示例模板本身。

## 已定的取舍

- **真实子路径 + 构建期入口**：每个示例在构建产物里生成 `<id>/index.html`。GitHub Pages 是静态托管、不做 SPA 回退，只有真实文件才能返回 200，链接预览卡片也能识别。
- **四个宿主全支持**：示例库本就四份同源（`npm run samples:demos`），URL 能力同样四份同源，避免只有 vue3 能分享。

## 行为

1. 首屏解析当前路径末段：命中示例 id 就载入该示例；未命中（含直接访问 demo 根路径）回退现有默认示例，不报错。
2. 应用内切换示例（卡片、弹框、AI 写回等所有走 `applySample` 的入口）后，用 `history.replaceState` 把地址更新为当前示例 id，保留 query（`auto` / `loop` 等），不新增历史记录，浏览器后退行为不变。
3. `?auto=1` 自动演示语义不变；演示过程中地址跟随当前步骤的模板同步替换，停止演示回退快照时地址一并回到默认示例。
4. 各 demo 根地址、`?auto=1` 等旧链接行为完全不变。

## 实现要点

**共享模块** `src/sample-url.js`（vue3 为唯一源，`samples:demos` 扩展为同步该文件到 vue2/react/jquery）：

- `sampleIdFromPath(pathname, ids)`：取路径末段（去尾斜杠，`.../<id>/index.html` 也能识别）查 id 表，返回命中的 id 或 `null`。
- `buildSampleUrl(base, id)` / `syncSampleUrl(base, id)`：宿主基址 + id 拼成 `<base><id>/`，`replaceState` 写回，保留 `location.search` 与 `location.hash`。
- 基址显式传入而不是从路径猜：vue3 / vue2 / react 用 `import.meta.env.BASE_URL`（`/` 或 `/worm-print-platform/canvas/vue3/`），jquery 用 `new URL('../', import.meta.url).pathname`（入口脚本在 `<宿主>/src/app.js`，取自它比当前路径推导更准）。这样无效 id 的地址也会收敛回合法示例地址，不会越拼越深。
- `pinDocumentBase(base)`：给文档插一个 `<base>` 钉住宿主目录。模板里的相对图片（`images/goods-1.png`）在设计画布按文档地址解析，地址多一层 `<id>/` 就会被解析成 `<id>/images/...` 而 404；钉住基址后模板 JSON 保持原样，不写入宿主相关的绝对地址。

**vue3 / vue2 / react**：挂载时用 `sampleIdFromPath()` 决定初始示例；`applySample` 成功后 `syncSampleUrl(SAMPLE_BASE, sample.id)`；新增 `scripts/gen-sample-entries.mjs` 作 `postbuild`，把 `dist/index.html` 复制到 `dist/<id>/index.html`（id 从 `templates.js` / `templates-chart.js` 导入）。

**jquery**：无构建步骤。`server.mjs` 对「尾斜杠且文件不存在」的路径回退返回 `index.html`，对「无扩展名且缺尾斜杠」的路径 302 补斜杠（与静态托管一致，两种写法在本地都能直达）；Pages 组装步骤生成 `site/canvas/jquery/<id>/index.html`，把入口里的 `./` 相对引用重写为 `../`（`vendor` / `src` 都在上一级）。

**deploy-pages.yml**：增加 jquery 入口生成步骤；烟雾测试追加各宿主一个示例子路径（如 `canvas/vue3/purchase-receipt/`）断言 200。

**文档**：`demos/README.md` 补一段「分享指定模板的地址」。

## 风险与边界

- 路径末段与示例 id 重名才会被识别；新增示例自动获得可分享地址，无需手工登记。
- 生成入口约 20 个小 HTML/宿主，体积可忽略；示例增删随构建自动跟随。
- 静态托管上访问不存在且未生成的路径仍是 404（与现状一致），不影响已有模板地址。
