# OFD 旋转 90° 表头填充色异常 · 复现与修复报告

## 0. 结论（是否复现、根因一句话、是否已修）

- **已复现**。真实 UI（9331 demo，视口 1920×900，页签「明细」，`outputRotation=90`）导出的 OFD 中，第 2 页表头填充块相对表头文字错位、原本连续的浅蓝表头带被打散成散落色块，肉眼观感即「表头背景填充色发生变化」；原始色值并未改变，改的是填充路径的几何。
- **根因一句话**：OFD 的 `probeDocument` 没有像 PDF 修复（`fd5a80e`）那样先中和 `.print-page-rotor` 的整页 transform，而是在转子变换已生效的坐标系里用 `getBoundingClientRect()` 量测并把转子角当作逐元素 `rotationDeg`，绘制端再对每个元素施加一次 `buildCenterRotationCtm`，造成**双重旋转**：填充路径落到页面外/压到其他区域，文本退化为逐字对象。
- **已修复**：OFD 插件改为「设计稿坐标系探测 + 记录转子角度/尺寸 + 绘制端统一施加整页转子 CTM」，与 PDF 同口径；修复后表头填充与文字重新对齐，颜色 `#eef2f7` 不变，文本恢复整句成行。

## 1. 复现步骤与命令（含退出码）

| 步骤 | 命令 / 操作 | 退出码 | 结果 |
| --- | --- | --- | --- |
| 环境与前置阅读 | 阅读 `AGENTS.md`、`references/export.md`、单位规范；确认 dev server `curl http://localhost:9331/multipage-mixed-orientation/` | 0 | 200，服务在线 |
| 真实 UI 复现（基线） | `node /tmp/ofd-repro/ui.mjs 0`（1920×900，`button.page-tab` 选「明细」、`input[name=rot][value=0]`、点击「导出 OFD」、`page.on('download')` 落盘） | 0 | 产物 `/tmp/ofd-repro/out/ui-mix-rot0.ofd`，6,381,385 B |
| 真实 UI 复现（90°，修复前） | `node /tmp/ofd-repro/ui.mjs 90`（同上，`value=90`） | 0 | 产物 `/tmp/ofd-repro/out/ui-mix-rot90.ofd`（修复前 6,385,390 B），`hasRotor=true`，无 console/page error |
| 独立 harness 复现 | `node /tmp/ofd-repro/run.mjs --samples mix --cases R0,L90 --format ofd` | 0 | 产出基线/90° OFD 与逐页 HTML，统计表头填充路径 |
| 可视化确认 | `node /tmp/ofd-repro/render.mjs <ofd>` 用 ofd-lab Canvas 渲染器出逐页 PNG | 0 | 修复前 90° 第 2 页填充块散落；修复后成连续表头带 |
| 协调者的 harness 直跑 | `npm run export:lab -- --corpus mix --rot R0,L90 --format ofd --report ofd-bug-baseline --keep-artifacts` | **1** | **失败**：`testing/harnesses/export-lab/src/harness.mjs` 的 `runDirectExport` 存在参数名错配（evaluate 回调收 `{tpl,data,urlBase,fmt}`，实传 `{template,printData,baseUrl,format}`），模板为 undefined，在 `isMultiPageTemplate` 抛错；未改动该文件，改用 `/tmp` 独立 runner 复用其 helper |
| 单测 | `npm test -w @worm-print-platform/plugin-export-ofd` | 0 | 10 文件 / 55 用例全绿（新增 5 例） |
| 构建 | `npm run build -w @worm-print-platform/plugin-export-ofd` | 0 | tsup + dts + i18n dist 重建成功 |
| ofd:lab 混排 | `npm run ofd:lab -- --corpus template-multipage-mixed-orientation --report ofd-rotation-mix` | 0 | `ok=true err=0 miss=0 pix=0.599%`，报告 `testing/harnesses/ofd-lab/reports/ofd-rotation-mix.md` |
| ofd:lab 体检 | `npm run ofd:lab -- --corpus template-health-report --report ofd-rotation-health` | 0（进程）/ **审计 FAIL** | `err=1`，A2：`template-health-report` 第 1 页 `TextObject ID=27` 的 `DeltaX` 含一个 `0`；见第 6 节 |

复现中用 `addInitScript` 劫持 `HTMLIFrameElement.prototype.srcdoc` 捕获打印 HTML，再 `setContent + emulateMedia({media:'print'})` 读 computed style；无 pageerror / 非白名单 console error。修复后无需清 Vite 缓存，9331 dev server 直接加载了新 dist，结束时仍在线（HTTP 200）。

## 2. 证据（基线/旋转的色值、路径坐标、产物字节数）

### 2.1 原始色值（三条链路一致）

| 来源 | 基线 0° | 90°（修复前） | 90°（修复后） |
| --- | --- | --- | --- |
| 模板 `backgroundColor` | `#eef2f7` | `#eef2f7` | `#eef2f7` |
| 浏览器打印 HTML computed style | `rgb(238, 242, 247)`（混排 18 处、体检 5 处，各档位恒为 18/5） | 同左 | 同左 |
| OFD `PathObject/<ofd:FillColor Value>` | `238 242 247` | `238 242 247` | `238 242 247` |

**结论：取色没有错**；色值在 8 个用例中全部一致，异常来自几何。

### 2.2 表头填充路径坐标（第 2 页「明细」，对象 ID=42 标题带、ID=44「序号」单元格）

| 场景 | ID=42 Boundary(mm) | ID=42 CTM | ID=44 Boundary(mm) | ID=44 CTM | 可视图 |
| --- | --- | --- | --- | --- | --- |
| UI 基线 0°（297×210） | `9.996 9.996 276.998 8` | 无 | `9.996 19.993 13.998 9` | 无 | `/tmp/ofd-repro/out/ui-mix-rot0-render-p2.png`：连续浅蓝表头带，文字对齐 |
| UI 90° 修复前（210×297） | `192.004 9.996 8 276.998` | `0,1,-1,0,142.499,134.499` | `181.007 9.996 9 13.998` | `0,1,-1,0,11.499,2.499` | `/tmp/ofd-repro/out/ui-mix-rot90-render-p2.png`：填充块散落到页面中部/右部，与表头文字错位 |
| UI 90° 修复后（210×297） | `192.001 9.996 8 276.998` | `0,1,-1,0,8,0` | `181.004 9.996 9 13.998` | `0,1,-1,0,9,0` | `/tmp/ofd-repro/out/EXP-MIX-L90-ofd-render-p2.png`：表头带连续且与文字对齐 |

修复前 CTM 的平移分量 `142.499/134.499` 是「绕元素自身中心旋转」的产物（等于 `(w+h)/2,(h-w)/2`），叠加在已被转子旋过的包围盒上 → 二次旋转；修复后 CTM 的平移仅等于设计稿盒的 `h`（=9mm），正好把局部路径映射到旋转后的轴对齐盒内。

### 2.3 文案/字形位置（第 2 页首个文本对象 ID=43）

| 场景 | Boundary(mm) | CTM | 文本 |
| --- | --- | --- | --- |
| 基线 0° | `9.996 11.348 67.378 5.292` | 无 | 整句「二、订单明细（横向页 · 277mm 版心）」1 个 TextObject |
| 90° 修复前 | `193.36 9.996 5.292 3.704`（随后 ID=44/45/46… 逐字重复） | `0,1,-1,0,4.498,-0.794` | 退化为「二」「、」「订」「单」…逐字对象（命令数≈字符数） |
| 90° 修复后 | `193.357 9.996 5.292 67.378` | `0,1,-1,0,5.292,0` | 整句 1 个 TextObject，与打印 HTML 的整行字形方向一致 |

### 2.4 产物路径与字节数

| 产物 | 路径 | 字节数 |
| --- | --- | --- |
| UI 基线 0° | `/tmp/ofd-repro/out/ui-mix-rot0.ofd` | 6,381,385 |
| UI 90°（修复前） | `/tmp/ofd-repro/out/ui-mix-rot90.ofd`（已被修复后产物覆盖；修复前数值记录于此） | 6,385,390 |
| UI 90°（修复后） | `/tmp/ofd-repro/out/ui-mix-rot90.ofd` | 6,381,431 |
| harness 基线 R0 | `/tmp/ofd-repro/out/EXP-MIX-R0-ofd.ofd` | 1,130,970 |
| harness L90（修复前） | `/tmp/ofd-repro/out/EXP-MIX-L90-ofd.ofd`（已被覆盖） | 1,135,087 |
| harness L90（修复后） | `/tmp/ofd-repro/out/EXP-MIX-L90-ofd.ofd` | 1,131,166 |
| 捕获的打印 HTML | `/tmp/ofd-repro/html/ui-mix-rot0.html`、`ui-mix-rot90.html`、`EXP-*.html` | 46,021 / 46,363 B |
| 渲染对照 PNG | `/tmp/ofd-repro/out/ui-mix-rot{0,90}-render-p{1,2,3}.png`、`EXP-MIX-L90-ofd-render-p{1,2,3}.png` | 见文件 |

浏览器打印 HTML 几何对照（UI 捕获，`序号` 单元格，CSS px）：基线 `[37.78,1198.08,52.91,34.02]`（宽扁）→ 90° `[684.12,1160.3,34.02,52.91]`（窄高，即转子旋转后的轴对齐盒）。OFD 修复后填充有效盒与该几何经 `pxToMm` 换算后逐对象吻合（第 5 节）。

## 3. 根因（层 + 代码路径）

**层：OFD 插件的 DOM 探测层 → 绘制层（不是 core，不是取色）。**

1. `packages/core/src/render/css-builder.ts:144-167` / `html-generator.ts:337-340`：`outputRotation≠0` 时把整页内容包进 `.print-page-rotor.print-page-rotor-{angle}`，由 CSS 类施加 `translate/rotate`；这是**设计稿坐标系 → 出纸纸张**的一次旋转。
2. 修复前 `marketplace/plugins/export-ofd/src/dom-probe.ts:445-446`：`walk()` 从 `cs.transform` 继承转子角，给每个后代元素写入 `rotationDeg`；同文件 `:459` 用 `getElementRectPx()` → `getBoundingClientRect()` 量测，此时转子 transform 仍生效，拿到的是**已旋转元素的轴对齐包围盒**（宽高互换），且 Range 行盒也跟着碎裂。
3. 修复前 `dom-probe.ts:494`：把「已旋转的盒 + 继承到的转子角」一起写进 `rect` 绘制命令；`exporter.ts:810` 和 `:920` 再用 `buildCenterRotationCtm(cmd.rotationDeg, w, h)`（`ofd-xml.ts:147`）对每个对象施加**第二次旋转**，平移量按元素自身中心算。
4. 结果：表头 `PathObject` 的有效绘制区落到页面外/压到其他单元格（视觉上「表头背景色变了」），文本行盒被拆成逐字 `TextObject`。色值解析（`dom-probe.ts:95-137 parseCssColor`）始终返回 `238,242,247`，因此不是取色错误；也不是简单的裁剪或叠色顺序变化，而是**双重坐标变换**。
5. 对照：`fd5a80e` 对 `export-pdf` 的修复思路是「探测时暂存并中和转子 transform，绘制端用 `rotorCtm` 整页施加一次旋转」；OFD 此前完全缺少这一机制。

## 4. 修复内容（文件清单 + 自测结果）

仅改 `marketplace/plugins/export-ofd/**` 的源码/测试及重建 dist；另按要求补了 1 条 ofd-lab 语料登记（工具文件，见第 6 节）。

| 文件 | 改动 |
| --- | --- |
| `src/dom-probe.ts` | `ProbedPage` 增加 `rotor?: {angle, designWidthMm, designHeightMm}`；新增 `rotorAngleOf`（优先 `.print-page-rotor-N` 类、缺省解析 transform）；`probeDocument` 在 `walk` 前把转子 `style.transform='none'` 以设计稿坐标量测，结束后 `finally` 恢复，并把转子信息随页面返回（`:533-556`） |
| `src/ofd-xml.ts` | 新增 `buildRotorObjectTransform`（`:169`，设计稿盒 → 出纸盒 + 相对 CTM，90/180/270）与 `composeOfdCtm`（`:186`，复合已有元素级 CTM） |
| `src/exporter.ts` | `renderProbedPageToOfdObjects` 末尾对 `page.rotor` 的每个对象统一施加整页转子变换（`:992-999`），并复合对象原有 CTM |
| `src/__tests__/dom-probe.spec.ts` | 新增转子探测用例：设计稿坐标 `(10,20)`、不逐元素旋转、transform 事后恢复 |
| `src/__tests__/rotor.spec.ts` | 新增 4 例：三档转子盒/CTM 与 core CSS 物理映射逐角点一致；CTM 复合正确性 |
| `dist/index.js`、`dist/index.d.ts`、`dist/i18n/*` | `npm run build -w @worm-print-platform/plugin-export-ofd` 重建 |
| `testing/harnesses/ofd-lab/src/corpus.mjs` | 仅追加「真实9：健康体检报告」登记，`printData` 复用 `testing/harnesses/export-lab/fixtures/health-report.data.json`（任务许可的登记改动） |

自测：`npm test -w @worm-print-platform/plugin-export-ofd` → 55/55 通过；`npm run build -w ...` → 成功。未改 `export-pdf`、`demos/templates`、`AGENTS.md`、验收技能文档；未执行 `git add -A`、未提交（工作树中其他会话的未提交改动保持原样）。

## 5. 验收矩阵结果（用例 × 结果）

判据：`export.md` §2/§3/§6 —— 页尺寸、色值、几何、文本成行、无 console/pageerror；OFD 侧用 ofd-lab 与「基线设计盒经 core 转子 CSS 映射」做逐对象几何校验（`/tmp/ofd-repro/verify-geometry.mjs`，容差 0.2mm）。

| 用例 | 页尺寸(mm) | 表头色值(OFD / 打印 HTML) | 填充有效盒 vs 期望 | 文本 | 结果 |
| --- | --- | --- | --- | --- | --- |
| 混排 R0 基线 | 210×297 / 297×210 / 210×297 | `238 242 247` / `rgb(238,242,247)` | 设计稿坐标，基准 | 整句成行 | PASS |
| 混排 L90（明细 90°） | 210×297 / 210×297 / 210×297 | `238 242 247` / 同左 | 9 对象最大偏差 **0.003mm**，色不一致 0 | 整句恢复（ID=43 单对象） | PASS（修复前 FAIL：偏差 269mm、逐字） |
| 混排 L180（明细 180°） | 210×297 / 297×210 / 210×297 | 同上 | 9 对象最大偏差 **0.003mm** | 整句 | PASS |
| 混排 L270（明细 270°） | 210×297 / 210×297 / 210×297 | 同上 | 9 对象最大偏差 **0.002mm** | 整句 | PASS |
| 混排 P90（封面 90°） | 297×210 / 297×210 / 210×297 | 同上 | 8 对象最大偏差 **0.001mm** | 整句 | PASS |
| 混排 P270（封面 270°） | 297×210 / 297×210 / 210×297 | 同上 | 8 对象最大偏差 **0.004mm** | 整句 | PASS |
| UI 直出 90°（真实控件） | 同上 L90 | 同上 | 9 对象最大偏差 **0.003mm** | 整句 | PASS |
| 体检 R0 基线 | 210×297 / 210×297 | `238 242 247` / `rgb(238,242,247)` | 基准 | 整句 | PASS（几何） |
| 体检 P90 / P270 | 297×210 / 210×297 | 同上 | 各 3 对象偏差 **0.002 / 0.004mm** | 整句 | PASS（几何） |
| ofd:lab 真实3（混排） | — | — | `ok=true err=0 miss=0 pix=0.599%` | — | PASS |
| ofd:lab 真实9（体检） | — | — | `ok=false err=1`，A2 DeltaX=0 | — | FAIL（既有缺陷，见第 6 节） |

渲染证据：修复前 `/tmp/ofd-repro/out/ui-mix-rot90-render-p2.png`（表头色块散落）→ 修复后 `/tmp/ofd-repro/out/EXP-MIX-L90-ofd-render-p2.png`（连续表头带、文字对齐）。修复后真实 UI 导出无 pageerror/console error，dev server 9331 全程在线（结束复核 HTTP 200），未触发 Vite 缓存问题。

## 6. 未覆盖与不确定点

1. **体检报告 ofd:lab 审计 FAIL（非本次引入）**：`TextObject ID=27`（文本「3. 三个月后复查血脂、血压；如有头晕胸闷请及时就诊。」）的 `DeltaX` 中有一个 `0`，触发 A2「非正/NaN DeltaX」。该用例 `outputRotation=0`、无转子，本次修复的两处入口（`page.rotor` / `.print-page-rotor`）均不执行，因此与本次改动无关；属于既有的字符级 Range 测步问题，建议单独立项。报告：`testing/harnesses/ofd-lab/reports/ofd-rotation-health.md`。
2. **协调者 harness 不可直接运行**：`testing/harnesses/export-lab/src/harness.mjs:55,95` 的参数名错配导致 `npm run export:lab` 一开跑即失败（退出码 1）。本次未改该文件（不在授权范围），改用 `/tmp/ofd-repro/run.mjs` 复用其 helper 并以正确参数执行同一矩阵；建议协调者修正该错配后复跑以补齐官方 harness 记录。
3. **OFD 侧未做浏览器打印 PDF 的 transform 符号硬比对**：`export.md` §2 的文字 transform 判据针对 PDF；OFD 的 `CTM` 语义不同，本次以「对象有效盒 vs core 转子 CSS 物理映射 + 打印 HTML computed 色值/几何」替代，并用 ofd-lab 三重 diff 旁证，未硬套 A3/A4。
4. **服务端 PDF / 客户端静默打印链路**：本次只涉及 OFD 导出插件，未验证 render 微服务与桌面客户端出纸；按 §4 记为未覆盖。
5. **工具登记改动**：为满足 §6，向 `testing/harnesses/ofd-lab/src/corpus.mjs` 追加了体检报告语料（任务明确许可「该登记改动可提交说明」）。这是唯一超出 `export-ofd/**` 的改动；若协调者希望严格限定范围，可回退该条登记（体检 ofd:lab 仍会因此 FAIL 而不是 PASS）。
6. **位图回退模式**：`renderMode:'bitmap'` 时页面按已交换尺寸输出整页位图，不走矢量转子路径；本次未单独覆盖该模式下的旋转用例。
