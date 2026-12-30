# checkboxLabel · 浏览器真实环境 + 三端 + 导出 验收报告

> 验证时间：2026-12-11｜基线提交：`e2ca534`（工作区干净）｜技能：`worm-print-acceptance`

## 结论

`checkboxLabel` 在**真实 Chromium 浏览器**、**render 服务端**、**真实 Electron 客户端**三端，以及 **PDF / OFD 两种导出**中全部验证通过：

| 面 | 结果 | 证据 |
| --- | --- | --- |
| 单元/集成闸门（7 个 workspace） | 全绿 | `evidence/gates.log` |
| 浏览器端（设计器 + 属性台 + 预览） | **13/13 PASS** | `evidence/browser-run.log`、`canvas.png`、`preview.png` |
| 产物字节级（导出 PDF / 服务端 PDF / 导出 OFD） | **7/7 PASS** | 本文第 4 节 |
| 客户端端（真实 Electron + MCP 预览渲染） | **7/7 PASS** | `evidence/client-*.png`、`client-*.txt` |

## 1. 环境与方法

- 浏览器端：Vue3 demo（`http://127.0.0.1:9331`，vite dev）+ Playwright Chromium，脚本 `evidence/browser-verify.mjs`。
- 服务端：`services/render`（`http://127.0.0.1:3001`，Playwright Headless Chromium → PDF），由 demo 的 `/render-api` 代理注入密钥，脚本经真实 UI「打印输出 → 服务端 PDF」触发；未勾选基线直接 POST 同一服务。
- 客户端：真实 Electron 客户端（`npm run start -w @worm-print-platform/client`，端口 17521），经其 MCP `print_preview_template` 走客户端完整渲染管线（测量→分页→出纸 HTML→隐藏窗口截图），**不打印、不落纸**，脚本 `evidence/client-verify.mjs`。
- 导出：demo 顶栏「导出 PDF / 导出 OFD」按钮，真实浏览器内运行两个导出插件并捕获下载。
- 受控模板：`evidence/template.json`（7 个 checkboxLabel：勾/叉/填/空、纯方框/复合、标签左右、表达式、无边框、退化内边距），显式 `unit:'mm'`。

> 单位坑：模板缺 `unit:'mm'` 时，`normalizeTemplateUnits` 会把它当存量 pt 模板迁移（20pt→7.06mm）。本验收显式声明 mm，避免几何断言落在迁移后的数值上。

## 2. 闸门（`evidence/gates.log`）

| workspace | 结果 |
| --- | --- |
| core | 122 文件 / 1748 例 |
| contract | 12 文件 / 128 例 |
| canvas | 64 文件 / 583 例 |
| render | 19 文件 / 89 例 |
| client | 33 文件 / 250 例 |
| plugin-export-pdf | 4 文件 / 32 例 |
| plugin-export-ofd | 2 文件 / 28 例 |

## 3. 浏览器端（`evidence/browser-run.log`，13/13）

- 素材面板拖入 checkboxLabel：elements 3 → 4，类型 `checkboxLabel`。
- 画布结构与几何（缩放无关的比例断言）：
  - 纯方框：外层铺满元素；勾选 SVG 视口 / 元素高 = **0.750** = 6mm/8mm（`S = 8 − 2×1`）。
  - 复合模式：内层方框 = **1.000 × height**；左标签时方框在前、右标签时文本在前；标签间距比 = 1.5/8、2/8。
  - 表达式在设计态一律空框；退化内边距（4mm > 4mm）不画勾、不崩溃、方框仍在。
  - 纸面几何内联样式无 `px`。
- 属性台：勾选分组存在；`checked` 字面布尔写回；`checkedStyle=cross`；`checked` 表达式写回；`labelPosition=right`/`labelGap=3`；退化内边距出现提示。
- 打印预览（iframe）：7 元素，`path=3 rect=1`；`{1}` 出勾、`{0}` 不出勾；方框 = height×height；间距比与画布一致；纸面内联样式无 `px`。

## 4. 产物字节级（`evidence/artifact-verify.mjs`，7/7）

方法：同一模板「勾选版 vs 全不勾基线」的已绘制路径包围盒差分，勾选图形必须是唯一新增内容；PDF 内容流按 `q/Q/cm` 解析到页面坐标。

**导出 PDF（浏览器插件）**：差分恰好 4 个绘制 = 3 个描边勾 + 1 个填充勾。
- 勾选视口 = `S` 推导值：**6.00mm / 6.80mm / 6.80mm**（8−2×1；8−2×0.6）。
- 6mm 勾中心 = **(33.99, 34.05)mm**，期望 (34,34)（left 20 + 盒中心 4 + 页边距 10）。
- 填充勾盒 **6.80×6.80mm @ (85.99, 73.99)**，期望 (86,74)（右对齐方框）。
- 标签文本进入内容流（Tj）。

**服务端 PDF（render 微服务）**：A4 **210.23×297.01mm**；与未勾选基线差分同样 4 个绘制，视口 6.00/6.80/6.80/6.80mm，6mm 勾 @ (33.96,34.02)，填充 @ (85.95,74.04)。

**三端几何一致**：导出 PDF 与服务端 PDF 的 4 个勾选盒逐项对应（尺寸 ±0.15mm、中心 ±0.35mm）：

```
3.60×3.00@(33.99,34.05) | 3.40×3.40@(33.99,53.99) | 6.80×6.80@(85.99,73.99) | 4.08×3.40@(33.99,114.06)
```

**导出 OFD（浏览器插件）**：页面 XML 逐对象断言通过。
- 描边勾 3 个；6mm 勾 `Boundary=30.993 30.993 5.999 5.999`（即 31,31），颜色 `225 29 72`（#e11d48）。
- 填充勾 `6.796×6.796` @ (82.591,70.594)，填充色 `37 99 235`（#2563eb）。
- 标签 `TextObject`：左标签 / 右标签 / 空表达式。
- 未勾选元素（cb-b/cb-e/cb-g）只有 8×8 边框，无任何小图元。

## 5. 客户端端（`evidence/client-verify.mjs`，7/7）

真实 Electron 客户端，MCP 工具清单 12 个（含 `print_preview_template`），PNG **1588×2246px**（A4@2x）。

- cb-a 红色勾像素：勾选版 **53** → 未勾选版 **0**。
- cb-d 蓝色填充像素：勾选版 **1632** → 未勾选版 **0**。
- 未勾选版 cb-a 边框暗像素 **260**（证明不是整块未渲染）。
- 左标签文本区域暗像素 **562**。
- 文本回读 `elementBoxes` 7 项与模板一致：cb-a 8×8@(20,20)、cb-c 60×8@(20,40)、cb-d 60×8@(20,60)。

## 6. 过程中甄别的假红（非缺陷）

1. 画布几何比例异常（0.29）：受控模板缺 `unit:'mm'`，被当作存量 pt 模板迁移；补 `unit:'mm'` 后为推导值 0.75。
2. 画布 px 扫描命中标签文本的 `flex:1 1 0px; min-width:0px`：交互层布局样式，非纸面几何；改为只扫复选框几何内联样式，并在预览纸面内单独扫描（无 px）。
3. 表达式与 `labelGap` 用 Enter 提交无效：字段走 `change`（blur）提交；改 `blur()` 后写回成功。
4. 预览遮罩未关闭导致后续顶栏点击超时：预览断言后显式关闭。
5. 导出按钮被顶栏「更多」折叠：先展开再点击。

## 7. 未验证项

- **物理出纸**（打印机实际落纸）：需要真机与打印机，本次只验到客户端渲染管线与 PNG 回读，未提交打印任务、未消耗纸张。
- 客户端 HTML 出纸的 PDF 字节与纸上效果比对：需真机打印并开启「保留生成的 PDF」，本次未做。
