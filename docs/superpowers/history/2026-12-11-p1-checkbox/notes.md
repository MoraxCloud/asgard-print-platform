# P1 复选框（单类型 `checkboxLabel`）· 实施笔记

依据：`docs/superpowers/history/2026-12-11-p1-checkbox/2026-12-11-p1-checkbox-pdca-prompt.md`（owner 裁决优先于 spec §6 的双类型清单）。

## 结论

- 只登记 `checkboxLabel` 一个内置类型，不保留 `checkbox` 类型、别名或旧模板迁移。
- 空标签（`formatter.trim() === ''`）即纯方框模式：边框、圆角、背景、勾全部落在最外层元素盒。
- 非空标签即复合模式：外层只铺背景，方框为 `height × height` 内层元素，标签占剩余宽度。

## 方案验证结论（Plan）

| # | 假设 | 实测 | 结论 |
| --- | --- | --- | --- |
| 1 | OFD 的 SVG 解析只认 `g/rect/path/text` | 读 `marketplace/plugins/export-ofd/src/svg-vector.ts` 的 token 正则；本实现只产出 `path/rect` | 成立，不新增其它标签 |
| 2 | OFD 只读 SVG 标签属性，不读 CSS 描边 | 勾的 `stroke` / `stroke-width` 全部写成标签属性；OFD 断言测试通过 | 成立 |
| 3 | `acceptsElementBorder:false` 时元素级边框返回 null | `element-border` 既有分支测试通过 | 成立，不会叠第二圈 |
| 4 | `html-generator` 的 switch 必须显式加 case | 先写失败测试：默认文本空壳；加 case 后转绿 | 成立 |
| 5 | 契约漂移闸门会在漏登记时让 `tsc` 红 | 首次实现漏 `OPTION_META` 时构建失败，登记后通过 | 成立 |
| 6 | `checked` 进 `DYNAMIC_OPTION_KEYS` 后可逐行驱动 | binder 表达式测试 + 契约 `checked: '{x}'` 用例通过 | 成立 |
| 7 | 单类型内部切换纯方框/复合模式，DOM 与边框落点正确 | 单测 + 浏览器断言：空标签外层带边框且无内层；非空标签有内层方框 | 成立 |
| 8 | `S = min(width,height) - 2p`（纯方框）、`S = height - 2p`（复合） | `checkbox.test.ts` 几何用例逐项断言 | 成立 |

无与 spec 冲突的实测结果；唯一范围差异是 owner 裁决的「单类型替代双类型」，已在实现中落地。

## 已拍板决策落地

1. 单一类型：`BuiltinElementType`、契约枚举、素材卡、渲染器、属性台只有 `checkboxLabel`。
2. 空标签行为：纯方框模式与原 `checkbox` 分支一致（最外层盒）。
3. 空标签判定：`trim() === ''`，纯空白按空处理。
4. 标签对齐：`labelPosition:left` 时标签在方框后（方框贴左）；`right` 时标签在前（方框贴右 + `labelGap`）。左右两种在单测与浏览器里都有断言。
5. `checked` 真值字符集保持 `true/'true'/1/'1'/'Y'/'是'`，未扩字符集。
6. 容器编辑态表格列宽/行高手柄属 P3，本期不做。

## 验证与证据

- 单元/集成闸门摘要见 `evidence/gates.md`。
- 浏览器实测 12/12，脚本与运行日志见工作区外临时目录：
  `/private/var/folders/lp/1snj0ynn3ngb2yb5xktgmm6r0000gn/T/opencode/checkbox-evidence/`
  （`verify-single.mjs`、`run-single.log`、`canvas-before-single.png`、`canvas-after-single.png`、`print-preview-single.png`）。
