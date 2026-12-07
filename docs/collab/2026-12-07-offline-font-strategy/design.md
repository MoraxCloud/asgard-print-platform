# 离线字体方案设计（讨论稿）

> 状态：已定稿并实施（方案 B）；R2 盲审 PASS，已合并到 master。
> 日期：2026-12-07
> 关联技能：`.agents/skills/orca-subagent-development`

## 一、问题

当前设计器允许在设计器字体下拉中直接输入清单外的字体族名；模板也允许写任意
`options.fontFamily`。字体是否真正可用取决于浏览器、桌面客户端、渲染服务三端各自
安装了什么字体，离线/内网环境下容易出现「设计器看着正常、出纸静默回退」的问题。

用户提出两个候选方向：

- **方案 A（手工输入 + 环境查询）**：允许用户手工输入字体名；项目提供不同环境
  （浏览器 / 桌面打印客户端 / 渲染服务）获取字体名称的能力或方案；项目不再直接
  承接字体获取与分发。
- **方案 B（模板预设 + 禁止手工输入）**：字体下拉只允许选择模板预设的离线字体，
  不再接受任意手工输入。用户认为该方案更稳妥。

## 二、现状事实（代码依据）

### 2.1 模板字体契约

- `packages/core/src/print/fonts.ts`
  - `PrintFontDeclaration { family, label?, files: PrintFontFile[] }`
  - `PrintFontFile { url, weight?, style? }`
  - `buildFontFaceCss()` 生成 `@font-face`，`font-display: block`。
  - `FALLBACK_FONT_STACK` 为系统字体兜底栈。
  - `normalizeFontCatalog()` 明确「候选只来自宿主声明的模板字体」。
- `packages/contract/src/schema/template.ts`
  - `fonts?: Array<{ family, label?, files: Array<{ url, weight?, style? }> }>`，可选。
- `packages/core/src/render/types.ts` 与 `packages/core/src/designer/types.ts`
  - 模板级 `fonts` 随模板进入渲染与设计器。
- `packages/core/src/print/multi-template.ts`
  - 多页模板按 `family` 合并字体声明。

### 2.2 设计器字体入口

- `packages/canvas/src/shell/font-select.ts`
  - 候选来自宿主注入的 `fonts`。
  - 清单外字体名可手工输入：搜索无命中时出现 `free` 行，Enter 直接写入。
  - 导入旧模板时保留 `unknown` 行，避免误以为被清空。
- `packages/canvas/src/print-designer.ts`
  - `fonts` property 注入 `@font-face`，同时写入 shadow root 与宿主文档 head。
  - `preferInstalledFonts` 开启时探测本机已装族名，命中者不再生成 `@font-face`。
- `packages/canvas/src/host-contract.ts`
  - `fonts` 为宿主契约 property；当前没有「字体策略」开关。

### 2.3 三端字体获取能力（已有）

- 浏览器：`Local Font Access`（`window.queryLocalFonts`），仅 Chromium 且需授权。
- 桌面客户端：`fonts.query`（WebSocket），封装在客户端 main 进程。
- 渲染服务：`GET /fonts`（`fc-list`），见 `services/render/README.md`。
- 示例宿主已有「宿主端字体查询」弹框：
  `demos/apps/vue3/src/FontsDialog.vue` + `demos/apps/vue3/src/font-sources.js`
  三列对照浏览器 / 客户端 / 服务端清单；目前仅 Vue3 demo 有，未进入设计器包。

### 2.4 离线字体分发现状

- `demos/assets/fonts/README.md`：示例使用 3 款 OFL 字体，拷贝到各 demo 的
  `public/fonts/`，由模板 `fonts[]` 声明 `/fonts/<file>`。
- 项目不内置第三方字体列表，不替用户选择厂商授权字体（`fonts.ts` 注释与
  canvas changelog 均有明确约束）。
- `services/render/README.md`：默认镜像只有 `fonts-noto-cjk`；客户字体需构建期
  拷入或运行期挂载，并刷新 fontconfig 缓存。
- 设计器目前没有字体上传/导入 UI，也没有字体文件托管能力。

## 三、约束

1. 三端（浏览器设计器 / 桌面客户端 / 渲染微服务）字形与度量必须一致，禁止静默回退。
2. 不破坏模板 JSON 向后兼容；旧模板中已有的任意 `fontFamily` 仍需可渲染。
3. 项目不承接第三方字体的版权与分发；示例字体仅限 OFL，业务字体由宿主/用户自负。
4. 分层边界：`core`（纯逻辑）→ `plugin-kit` → `canvas` → 宿主；渲染服务与客户端只依赖 core。
5. 最小实现，避免为一次性场景提前抽象；但契约变更必须同步测试与文档。

## 四、待专家回答的问题

1. 方案 A / B / 混合方案，哪个更适合本项目的离线打印定位？给出取舍依据。
2. 「模板预设离线字体」中的字体来源、授权、分发路径分别由谁承担？
3. 字体下拉是否应彻底禁止手工输入？旧模板中的未知字体如何展示与迁移？
4. 环境字体名称查询能力应放在哪一层（core / canvas / demo / 文档）？
5. 需要哪些校验与诊断，避免「字体名写错但保存成功」？
6. 最小实施范围：需要改哪些文件、补哪些测试、更新哪些文档？

## 五、讨论产出要求

每位专家独立提交：

- 推荐方案与理由（必须引用现有代码/契约/文档证据）；
- 对上述 6 个问题的明确回答；
- 风险与反例（尤其离线、跨平台、字体授权、旧模板兼容）；
- 最小实施建议（文件级范围与测试点），但不要编写实现代码。

## 六、专家讨论结论（综合）

三席一致推荐 **方案 B**，并明确 B 的定义：

> 模板/宿主声明的、带字体文件的离线字体白名单；模板 `fonts[]` 是唯一持久化真源，
> 项目不内置任何字体列表，也不承接字体文件的版权、上传、存储与分发。

### 6.1 为什么不是 A

- 自由族名无法证明三端的字体版本、字重、字型、字形与度量一致（D1）。
- 族名拼错、别名、跨平台族名差异会原样落模板，画布靠兜底栈显示，出纸端静默换字体（D2）。
- URL 404、CORS、格式错误、权限/超时会进入兜底字体，`font-display:block` 不能把
  加载失败变成成功（D1）。
- A 只能作为旧模板迁移或受控运维环境的辅助发现能力，不作为编辑与保存约束。

### 6.2 本轮采纳的边界

| 决策 | 结论 |
|------|------|
| 字体下拉 | 只允许选择模板/宿主已声明的字体；删除任意手工输入 |
| 清单真源 | 模板 `fonts[]` 为主；宿主 `fonts` 可覆盖；canvas 在未注入时回退模板 `fonts[]` |
| 空清单 | 不阻断旧模板；显示不可提交的空态提示，说明将走全局兜底栈 |
| 未知旧值 | 保留原值与渲染，标为「未随模板提供」，不静默清除、不改写保存值 |
| 格式刷 | 不复制未在 catalog 中的 `fontFamily`；旧模板源元素的未声明字体不向目标传播 |
| 页面字体变化 | 页面增删、模板切换后重算 effective fonts 并重注 `@font-face` |
| 宿主开关 | 本轮不新增 `fontMode`；默认即 catalog-only |
| 字体发现 | 保留在宿主/demo 层（浏览器 / 客户端 / 服务端查询），不搬进 canvas/core |
| 契约诊断 | 本轮只做 UI 级空态/未知/无匹配提示；跨引用 warning 与 portable 门禁列为后续 |
| 字体分发 | 宿主随 Web / render / client 制品分发；模板只保存 `family` 与 `url` |

### 6.3 推荐实施范围（最小）

1. `packages/canvas/src/shell/font-select.ts`：删除 free 输入行；新增空清单、无匹配、
   未知旧值三种不可提交提示；保留清除行与既有键盘/aria 行为。
2. `packages/canvas/src/print-designer.ts`：`fonts` 未注入时从当前模板读取字体声明
   （单页 `template.fonts`、多页合并），用于 `@font-face` 与字体候选；宿主注入时仍优先。
3. i18n：新增语义键，三语 parity，重生成 `locale-keys.json`。
4. 测试：更新 `font-select.spec.ts`，补充模板字体回退测试。
5. 文档：canvas changelog、PARITY、README、demo 字体说明同步为 B 口径。

### 6.4 后续（不在本轮）

- `packages/core` 字体覆盖诊断（实际使用 family/weight/style 与声明比对）。
- `packages/contract` 跨引用 warning / portable 门禁。
- 字体加载失败可见化（`document.fonts.load` 空结果、`FontFace.status === error`、超时、CORS）。
- 宿主独立 `fontCatalog` property（若确实需要与环境字体目录分离）。
- `worm-vue3-print` 轨同步与 parity 复核。

