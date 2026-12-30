# 整页旋转 90° 后导出 PDF 异常 · 复现与诊断报告

## 0. 结论（是否复现、异常类别、一句话根因/假设）

**复现成功。** 通过真实 UI 选中横向页「明细」并把「内容旋转角度」设为 90°，导出 PDF 本身不报错、不弹 alert，但产物内容错误：页面尺寸按预期交换为 210×297mm，然而 PDF 中文字的 `transform` 仍是 `[10.5, 0, 0, 10.5, …]`（**字形未旋转**），每个汉字被拆成独立文本命令并按旋转后的坐标竖排，表格窜列、文字跑到页边。作为对照，同一份打印 HTML 交给浏览器打印引擎（`page.pdf({ preferCSSPageSize: true })`）后，该页文字 `transform` 为 `[0, -10.49, 10.49, 0, …]`（正确旋转 90°），版面正常。用户所述「浏览器打印预览正常、客户端打印正常」与本次证据一致。

异常类别：**PDF 生成但内容错位／方向错误**（页尺寸正确、无缺页串页、非导出失败、非字体资源阻断）。具体为「坐标已随转子旋转、字形未旋转」的不匹配，并伴随文本被逐字拆散。

一句话根因：`export-pdf` 的 DOM 探测层 `marketplace/plugins/export-pdf/src/dom-probe.ts` 从 `getBoundingClientRect()` 得到的是**转子 CSS transform 之后**的坐标，但 `walk()` 只传递 `elementId/opacity`，`rotationDeg` 仅取当前元素自身的 computed transform，祖先 `.print-page-rotor-90` 的旋转既不继承给后代命令、转子自身又因无填充/边框不产生绘制命令，于是绘制阶段没有旋转字形；旋转后逐字矩形不一致还使 `extractTextLineBoxes` 把文本拆成单字命令。

## 1. 复现步骤（控件/数据层注入、命令、脚本路径、退出码）

- **使用真实 UI，未做数据层注入**。控件位置均在设计器 `<print-designer>` 的 Shadow DOM 内：
  - 页面选择：`button.page-tab`（文本「封面」「明细」「条款」），位于 `.page-tabs-list`；
  - 旋转设置：属性台单选组 `input[name="rot"]`，值 `0 / 90 / 180 / 270`，界面标签为「内容旋转角度」（`propertyPanel.k307`），由 `packages/canvas/src/shell/property-panel.ts:622-625` 生成，回调 `patchOutputRotation(Number(v))`。
- 操作序列（每个用例新开 context，避免状态串扰）：
  1. `page.goto('http://localhost:9331/multipage-mixed-orientation/')`，视口 **1920×900**（1440 宽时导出按钮被顶栏折叠，见第 1 轮报告）。
  2. 等待 `print-designer.getTemplateJson()` 返回 `pages.length === 3`。
  3. 点击 `button.page-tab` 中文本为「明细」（或「封面」）的页签。
  4. 点击 `input[name="rot"][value="90"]`（180/270 同理）。
  5. 回读 `getTemplateJson()` 确认目标页 `outputRotation` 已写入、其余页保持 0。
  6. 点击顶栏「导出 PDF」，用 `page.on('download')` + `saveAs()` 落盘。
- 通过 `addInitScript` 劫持 `HTMLIFrameElement.prototype.srcdoc` 的 setter，捕获插件 `mountHiddenIframe` 实际挂载的打印 HTML；在新页面 `setContent()` + `emulateMedia({ media: 'print' })` + `page.pdf({ preferCSSPageSize: true })` 得到「浏览器打印引擎」对照产物。
- 脚本与命令（均在临时目录，未入库）：
  - 主脚本 `rotation.mjs`；`node rotation.mjs > rotation.log 2>&1` → **退出码 0**，结构化证据 `rotation-evidence.json`。
  - 辅助 `probe-ui.mjs`（定位控件）、`transforms.mjs`（导出文字 transform）、`split-rot.mjs` + `qlmanage`（逐页缩略图）、`status.mjs`（打印通道状态）。
- 打印通道不可用原因（本轮实测）：打印输出弹窗显示「渲染服务离线」与「打印客户端离线」；console 原有报错 `WebSocket connection to 'ws://127.0.0.1:17521/' failed: Error in connection establishment: net::ERR_CONNECTION_REFUSED`。因此客户端/服务端链路未做产物级对照，仅以浏览器打印引擎对照。

## 2. 配置矩阵（90/180/270、横向/纵向页）与逐项结果

所有用例均成功下载、`console error`（过滤掉既有的 WebSocket 探测错误）0 条、`pageerror` 0 条、alert 0 条。

| 用例 | 目标页 / 设置 | 插件 PDF 逐页 MediaBox (mm) | `/Rotate` | 目标页文字 `transform` | 目标页文字命令数 | 结果 |
| --- | --- | --- | --- | --- | --- | --- |
| 基线（第 1 轮） | 无旋转 | 210×297 / 297×210 / 210×297 | none | 正常正向（b=c=0） | 124（整句成行） | 正常 |
| **L90** | 明细（横向）/ 90° | 210×297 / **210×297** / 210×297 | none | `[10.5,0,0,10.5,…]` 未旋转 | **530（每字一条）** | **异常**：竖排单字、表格窜列、内容贴页边 |
| L180 | 明细（横向）/ 180° | 210×297 / **297×210** / 210×297 | none | `[10.5,0,0,10.5,…]` 未翻转 | 124（整句成行） | 异常：字未倒置、位置镜像（标题落到 y≈38 顶部），版面错乱 |
| L270 | 明细（横向）/ 270° | 210×297 / **210×297** / 210×297 | none | `[10.5,0,0,10.5,…]` 未旋转 | **530（每字一条）** | 异常：与 90° 同类，方向相反 |
| P90 | 封面（纵向）/ 90° | **297×210** / 297×210 / 210×297 | none | `[24,0,0,24,…]` 未旋转 | **330（每字一条）** | 异常同样出现 → **与混合方向无关** |
| P270 | 封面（纵向）/ 270° | **297×210** / 297×210 / 210×297 | none | 未旋转 | 330（每字一条） | 同类异常 |
| 浏览器打印对照（L90） | 同一 HTML，Chromium 打印引擎 | 209.9×297 / **209.9×297** / 209.9×297 | none | **`[0,-10.49,10.49,0,…]` 正确旋转 90°** | 161（整句成行） | 正常 |

判定要点：
- 所有旋转用例的**页尺寸都正确**（90/270 交换、180 不变），所以不是「页面尺寸读取错误」，`pagePaperMm` / `getOutputPaperDimensions` 这一层是对的。
- 所有旋转用例的 PDF **都没有文字旋转**（`rotatedItems = 0`），而浏览器打印有 161 条旋转文字；这是「完全没生效」而非「应用了两次」。
- 90/270 时文字命令数从 124 暴增到 530（≈字符数），说明文本行探测在旋转坐标下失效，退化为逐字命令。
- P90/P270 证明缺陷与「纵+横混排」无关，只要 `outputRotation ≠ 0` 就触发；混排模板只是让问题更显眼。

## 3. 证据（报错原文、PDF 路径与字节数、逐页 MediaBox/Rotate、与浏览器打印路径的对照）

- 产物（均在 `/private/var/folders/lp/1snj0ynn3ngb2yb5xktgmm6r0000gn/T/opencode/pr11/mixed-orientation-investigation/`）：
  - `L90.pdf` 120,220 B；`L180.pdf` 80,190 B；`L270.pdf` 120,411 B；`P90.pdf` 110,858 B；`P270.pdf` 110,934 B；`L90-browser-print.pdf` 441,142 B；PDF 头均为 `%PDF-1.7`。
  - 逐页 MediaBox 与 `/Rotate` 见第 2 节表格；`pdf-lib` 读取所有页 `/Rotate` 均为 `(none)`。
- 文字 transform 原文（pdfjs `getTextContent()`）：
  - `L90.pdf` 第 2 页：`"二" transform [10.5, 0, 0, 10.5, 548.108, 804.944]`，`"订" [10.5, 0, 0, 10.5, 548.108, 783.944]` …
  - `L90-browser-print.pdf` 第 2 页：`"⼆" transform [0, -10.491, 10.491, 0, 551.309, 813.608]`，`"、订单明细（横向" [0, -10.491, 10.491, 0, …]` …
  - `L180.pdf` 第 2 页标题：`"二、订单明细（横向页 · 277mm 版心）" transform [10.5, 0, 0, 10.5, 622.562, 37.928]`（正向且位置镜像）。
  - `P90.pdf` 第 1 页标题：`"销" [24, 0, 0, 24, 725.441, 361.974]`、`"售" [24, 0, 0, 24, 725.441, 337.974]` …（逐字竖排）。
- 转子 CSS 确实存在于导出所复用的 HTML：`L90-print.html` 中含 `print-page-rotor`、`print-page-rotor-90` 类，以及 `transform: translate(210mm, 0mm) rotate(90deg)`。说明 core 已正确生成转子，问题出在插件消费 HTML 的阶段。
- 视觉对照（`L90-p2.pdf.png` vs `L90-bp-p2.pdf.png`，由 `qlmanage` 生成）：
  - 插件产物：明细表列变成竖向排列，每个汉字孤立，行间距被拉大，右侧标题/页脚贴到纸边，部分内容越出版心。
  - 浏览器打印产物：明细表整体顺时针旋转 90°，列宽/行距正常，完整落在纵向 A4 版心内，页脚位置正确。
- 无导出报错原文可引（无 alert、无 pageerror、下载 `failure` 为空）；唯一的 console error 是与导出无关的本机打印客户端 WebSocket 连接被拒。

## 4. 根因分析（缩小到层，附代码路径）

1. **core 语义与 CSS 生成层（正确）**：`packages/core/src/render/types.ts:89-95` 定义 `outputRotation` 语义（90/270 交换纸张长宽、内容不裁切）；`:449-465` `getOutputPaperDimensions` 在 90/270 交换设计稿宽高。`packages/core/src/render/css-builder.ts:135-167` `buildRotorCss` 生成 `.print-page-rotor` 与 `.print-page-rotor-90 { transform: translate(Hd,0) rotate(90deg) }`；`:288-301` `buildPageCss` 仅在旋转非 0 时输出转子规则。`packages/core/src/render/html-generator.ts:328-344` 把整页内容包进转子层。实测导出 HTML 含上述类名与 transform，MediaBox 随之交换——该层无缺陷。
2. **demo 导出参数层（正确）**：`demos/apps/vue3/src/export-plugins.js:35-44` 用 `pagePaperMm[index]` 写每页 `widthMm/heightMm`；实测与产物 MediaBox 一致。
3. **export-pdf 尺寸探测（正确）与坐标/旋转探测（缺陷所在）**：`marketplace/plugins/export-pdf/src/exporter.ts:592-612` 走宿主 HTML 分支取 `pageSizesMm`；`:697-712` 调 `probeDocument(..., { pagePaperMm: pageSizesMm })`。`dom-probe.ts:425-435` 页宽高优先取 `pagePaperMm`（故 MediaBox 正确）。但：
   - `getElementRectPx`（`dom-probe.ts:329-350`）用 `el.getBoundingClientRect()`，取到的是**转子 transform 之后**的坐标；
   - `walk`（`:440`）签名仅 `(node, inheritedElementId, inheritedOpacity)`，**没有继承旋转角**；`rotationDeg`（`:473-476`）只解析当前元素自己的 `cs.transform` / `cs.rotate`；
   - 转子是祖先节点且本身没有 fill/borders，`:527-545` 的 rect 命令只在有填充/边框时才 push，因此转子的 90° 从不写入任何 `DrawCommand`；
   - 文字命令（`:562-581`）使用该父元素的 `rotationDeg`（undefined），所以字形不旋转；`extractTextLineBoxes`（`:224-327`）在旋转后的 Range 逐字矩形不再同行，退化为逐字拆行，解释了 530/330 条单字命令。
4. **绘制层（具备能力但未被喂入转子角度）**：`marketplace/plugins/export-pdf/src/draw-pdf.ts:305-313` 对 `textLine` 使用 `rotate: cmd.rotationDeg ? degrees(-cmd.rotationDeg) : undefined`，矩形亦有同类处理；元素级 `o.rotation` 能走通，但转子角度从未转成 `cmd.rotationDeg`，故绘制阶段无旋转。

**根因结论**：缺陷位于 **export-pdf 的 DOM 探测层（`dom-probe.ts` 的旋转继承缺失 + 坐标空间不一致）**，不是 core 分页/尺寸层、不是 demo 参数层、也不是绘制 API 本身。浏览器打印与客户端打印直接使用 core 生成的 CSS 转子，由引擎应用 transform，因此不受影响，与用户观察一致。

## 5. 影响面与建议下一步

- 影响面：所有通过 `@worm-print-platform/plugin-export-pdf` 导出且设置了 `outputRotation ≠ 0` 的固定纸模板都会出现内容方向/版面错误；180° 因纸张尺寸不变最易漏检，90/270° 因页尺寸交换正确而具有迷惑性。与是否多页混排无关（纵向单页旋转同样复现）。浏览器打印预览、客户端静默打印链路正常。
- 建议下一步（本轮未实施，需 owner/coordinator 决策）：
  1. 在 `dom-probe.ts` 中让 `walk` 继承祖先转子角度（或从 `.print-page-rotor-N` 读取并写入命令的 `rotationDeg`），并统一坐标空间——要么把 `getBoundingClientRect()` 的坐标反变换回设计稿空间，要么保持旋转后坐标并让绘制端按同一角度旋转，二者只能取其一，避免当前「坐标旋转、字形不转」的错位。
  2. 修复旋转祖先下的 `extractTextLineBoxes` 逐字拆分（按未旋转的父盒/行盒分组），恢复整句文本命令。
  3. 补回归测试：同一模板 90/180/270 三档，断言插件 PDF 的文字 `transform` 与浏览器打印 PDF 的旋转方向一致、文字命令数不退化到逐字、页尺寸与 `/Rotate` 一致。
  4. 客户端链路恢复后可补一轮产物级对照；服务端 PDF 链路（当前离线）亦应覆盖 `outputRotation`。
- 本轮为只读调查：未修改、创建或删除仓库内任何文件；未重启或杀掉 9331 dev server；未提交；未写修复补丁。所有脚本与产物仅在上述临时目录。

## 6. 仍不确定的点

1. 未测 `layoutMode: 'a4-tile'` 与 `outputRotation` 的组合（demo 默认 `crop`，无 UI 开关）；core 注释称拼版按每格旋转，插件在拼版下的行为未覆盖。
2. 未测 OFD 导出在 `outputRotation ≠ 0` 下的表现（本轮限定 PDF）。
3. 客户端打印链路因客户端离线未做产物级验证，仅依据用户口述与 core 同构 HTML/CSS 转子判断其正常。
4. 服务端 PDF（render 微服务离线）未覆盖；其 Playwright 出纸路径对命名 `@page` + 转子的处理未知。
5. 连续纸／拼版模板的旋转场景未测（core 规定连续纸不输出转子，故可能与本缺陷无关）。
6. 逐字拆分是否还叠加了字体回退差异未单独隔离验证；但文字 `transform` 未旋转的直接证据已足以把根因定位到探测层。
