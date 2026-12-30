# 待办任务

> 来源：Gitee 未关闭 Issue（2026-12-29 核对，共 9 条）。按实施难易与歧义程度排序；歧义较大或方案未定的任务标记「⏸ 搁置」，待明确后再排期。

## 优先实施

- [ ] **IL5F7V** 表格属性面板：支持增加行与列（首行/首列及首行之前、之后），不依赖右键菜单
  - 链接：https://gitee.com/liulong_oschina/worm-print-platform/issues/IL5F7V
  - 现状：底层 `insertRow` / `insertCol` 已在 `table-matrix` 实现，右键菜单已有入口。
  - 范围：属性面板补齐插入行/列入口与位置语义，复用右键同套校验；同步选区、行类型、合并单元格与列宽。

- [ ] **IKXY7R** 添加常用静态表格组件
  - 链接：https://gitee.com/liulong_oschina/worm-print-platform/issues/IKXY7R
  - 方向：先做静态表格预设（纯标题行、带底色左右布局等），拖出即带固定行列、样式与示例文案；同时补批量设置行类型的简化入口。
  - 备注：批量设置行类型与 IL5F0J 有重叠，可先按预设口径落地。

- [ ] **IL6SQD** 画布设计面板增加可配置的字段显示模式：实时预览数据值 / 完整全路径 Key
  - 链接：https://gitee.com/liulong_oschina/worm-print-platform/issues/IL6SQD
  - 现状：画布按 `designData` 求值；已有宿主级 `fieldDisplay` 仅作用于素材台字段行与表达式弹窗。
  - 实施前确认：新增独立属性还是扩展 `fieldDisplay` 语义；是否支持 Key 与预览值同时显示。
  - 验收：仅影响设计态展示，不改变模板 JSON、预览、服务端 PDF 与客户端静默打印产出；三语文案走 `core/i18n`。

## ⏸ 搁置（待确认方案）

- [ ] **IL4SYY** 是否需要新增通用数值格式化函数（千分位 / 补齐位数 / 固定小数位）
  - 链接：https://gitee.com/liulong_oschina/worm-print-platform/issues/IL4SYY
  - 待确认：扩展现有 `MONEY` / `FORMAT` 还是新增函数；函数命名与参数形态；补齐位置（整数部分或最终字符串）。

- [ ] **IL5F0J** 批量设置表格行属性，或统一将表格设为静态表格
  - 链接：https://gitee.com/liulong_oschina/worm-print-platform/issues/IL5F0J
  - 待确认：批量行属性覆盖字段与优先级；静态表格开关对已有 data / subtotal / summary / footer 行的转换口径。

- [ ] **IKWHUY** 是否可以表格动态列
  - 链接：https://gitee.com/liulong_oschina/worm-print-platform/issues/IKWHUY
  - 实质：列级条件显隐（例如打印时按数据决定是否输出色号列）。
  - 待确认：模板契约字段、列宽/合并单元格/跨页规则与三端同构渲染方案。

- [ ] **IKYBK2** 表格增加斜线表头
  - 链接：https://gitee.com/liulong_oschina/worm-print-platform/issues/IKYBK2
  - 待确认：先做单单元格还是包含合并单元格；两段或三段文字；跨页重复绘制；需新增自适应绘制与旋转文字能力。

- [ ] **IKX3XN** 增加页面背景：多页逐页自定义，支持图片或 PDF
  - 链接：https://gitee.com/liulong_oschina/worm-print-platform/issues/IKX3XN
  - 待确认：逐页背景模型（每页独立素材还是整份文档顺序取图）；PDF 转位图还是矢量嵌入。

- [ ] **IL5F0C** 富文本元素、交叉表格与拖拽对齐吸附优化
  - 链接：https://gitee.com/liulong_oschina/worm-print-platform/issues/IL5F0C
  - 范围过大，建议拆分为三条；富文本与交叉表格涉及新元素/契约/渲染/三端同构，拖拽吸附需补具体场景与判定口径。
