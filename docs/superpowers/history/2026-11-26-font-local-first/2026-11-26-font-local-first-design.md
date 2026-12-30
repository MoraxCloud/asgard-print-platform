# 自定义字体「本机名称优先、URL 兜底」— 设计

## 意图与动机

自定义字体目前一律按模板 `fonts[].files[].url` 生成 `@font-face` 并联网加载。客户希望：如果渲染端本机已安装同名体，就直接用本机体、不再请求 URL；只有本机匹配不到时才走 URL。动机是**避免重复联网加载**与**离线/内网可用**。

## 目标

- 三端（浏览器设计器、render 微服务、client 桌面客户端）都支持本机同名体优先、URL 兜底。
- 保持 core 渲染管线为纯逻辑；探测由宿主完成，过滤由 core 纯函数完成。
- 存量行为默认不变，由宿主显式 opt-in 开启。

## 非目标

- 不改模板契约：`fonts[].files[].url` 仍必填，姓名与 URL 仍绑在同一条声明里。
- 不改 `buildFontFaceCss` 现有签名，不改 `document.fonts.load()` / 兜底字体栈 / URL 基址解析。
- 不预置任何字体名档位（版权风险，沿用 `normalizeFontCatalog` 的既有口径）。
- 不实现按 weight/style 的精细匹配，按 family 整体过滤。

## 已定决策（ grill 逐项确认 ）

| 决策点 | 结论 |
|---|---|
| 动机 | 避免重复联网加载 + 离线/内网可用 |
| 生效范围 | 设计器、render、client 三端 |
| 配置归属 | 模板 JSON 内（沿用现有 `fonts`） |
| 「名称匹配」判定对象 | 渲染端本机已安装同名体 |
| 三端一致性 | 各端独立判定；运维负责让同一批字体在三端都可用 |
| render 字体来源 | 镜像预装 / 运行时挂载字体目录 + `fc-cache` |
| 探测层 | 宿主预探测 → core 过滤，core 保持纯函数 |
| 探测手段 | 设计器与 client 用浏览器 canvas 宽度比对；render 用 `fc-list` |
| 契约 | 不改，URL 必填；本机命中只跳过 `@font-face`，URL 留在模板里兜底 |
| 启用方式 | 宿主级 opt-in，默认关闭 |
| 过滤粒度 | 按 family 整体过滤（大小写与空白不敏感） |
| core API | 新增纯函数 `filterFontDeclarations(fonts, installedNames)`；宿主在各入口调用 |
| 降级 | 探测异常或不确定一律视为未命中，走 URL |

## 事实基线（源码）

- `packages/core/src/print/fonts.ts` 是字体逻辑唯一真源，`buildFontFaceCss` 对所有声明无条件生成 `@font-face`。
- `packages/core/tests/fonts.test.ts` 已有 `@font-face` 精确断言。
- `generateHtml`（`render/html-generator.ts:108`）、`multi-template.ts`、`tile-compose.ts`、`batch-compose.ts` 与设计器 `applyFontFace()`（`canvas/print-designer.ts:535`）都调用 `buildFontFaceCss`。
- 管线在 `prepareSingleWithSession`（`print/pipeline.ts:220`）与 `prepareMultiCopy`（`:303`）两处 `bindData` 后得到 `bound`，测量趟与最终趟共用同一个 `bound`，过滤只需落在这两处即可覆盖全链路。
- `document.fonts.check()` **不能**用于本机字体探测：规范规定不存在的字体也返回 `true`，MDN 明确列为特例。
- `services/render/Dockerfile` 只预装 `fonts-noto-cjk`，没有客户字体。
- client 是跨平台 Electron（Windows/macOS 无 `fc-list`），需复用浏览器侧 canvas 探测；core 已有 IIFE 产物 + Node 加载器的既定模式（`dom-executor.iife` / `loadExecutorBundle`）可复用。

## 架构

1. core 新增两个纯函数：`filterFontDeclarations`（按已装名单剔除声明）与 `detectInstalledFontFamilies(doc, families)`（canvas 宽度比对）。后者另出 IIFE 产物供 Electron 主进程注入隐藏窗口。
2. core 的 `PrintJob` / `RenderRequest` / `BrowserRenderOptions` / `PrintSubmitRequest` 增加 `preferInstalledFonts?: boolean` 与 `installedFontFamilies?: readonly string[]`；管线仅在开关为真时过滤 `bound.fonts`。
3. 设计器：新 property `preferInstalledFonts`，开启时用自身文档探测并过滤 `applyFontFace()` 的 CSS；Vue 3 门面透传 prop。
4. render：`fc-list` 探测并缓存，环境变量 `PREFER_INSTALLED_FONTS=1` 开启；Dockerfile 预留字体目录，文档说明挂载与 `fc-cache`。
5. client：`print.submit` 协议透传开关；主进程用隐藏窗口 + core 探测 IIFE 得到本机名单，写入 `PrintJob`。

## 风险与验收关注

- **误判本体**：canvas 宽度比对对同度量字体、缺字字体可能误判；探测失败一律视为未命中（走 URL），绝不冒缺字方框风险。
- **跨端漂移**：本机字体与 URL 字体的字宽/字形可能不同，影响毫米级分页；默认关闭 opt-in 是硬要求。
- **服务端离线落空**：Docker 未预装客户字体时 render 端永远走 URL；镜像/挂载步骤是方案成立的必要条件，不是可选优化。
- **平台差异**：client 不能用 `fc-list`；必须走浏览器侧探测。
- **契约稳定**：不得把 `files` 改成可选，不得改 `buildFontFaceCss(fonts)` 的调用签名。

## 留给实施者的决定

- 测试桩的具体 stub 写法、文档插入位置、提交拆分节奏，按各包现有风格处理。
- `fc-list` 缓存策略（建议按进程缓存 Promise），不影响对外接口。
