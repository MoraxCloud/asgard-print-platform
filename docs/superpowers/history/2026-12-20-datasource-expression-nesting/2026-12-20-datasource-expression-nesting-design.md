# dataSource 表达式化、多级嵌套作用域与父节点插入设计

日期：2026-12-20
状态：已确认，待实施

## 目标

1. `dataSource` 新写入统一为 `{expr}`；运行时同时兼容历史裸 key。
2. 解析与循环上下文在 core 收口，出纸、设计器属性台、画布预览三端同口径。
3. 支持 2~3 层及以上嵌套数据源，全路径引用与短字段引用同时可用。
4. 表达式编辑器字段分组标题支持双击插入父节点，包括扁平展示的多级父路径。
5. 历史模板不批量迁移，运行时继续可用；UI 逐字段编辑时按新规范写回。

## 已确认决策

- **D1 解析语义**：花括号内纯路径与裸字符串统一按 `getByPath` 语义解析，顶层扁平含点 key 优先；仅含函数、运算、下标等复杂表达式走 `safeEval`。
- **D2 表格数据源下拉**：选项与回写统一为 `{fieldKey}`；历史裸值在下拉中不额外兜底匹配，由用户自行重选，运行时继续兼容裸值。
- **D3 展示与写回**：dataSource 输入框与表达式弹窗对合法纯路径显示为 `{path}`；提交裸合法路径时规范化为 `{path}`；非法路径（连字符、空格、数字开头等）保持裸值不改写。合法纯路径的段规则与词法标识符一致：`[A-Za-z_$一-鿿][A-Za-z0-9_$一-鿿]*`，段间以 `.` 连接。
- **D4 fieldOnly 父节点双击**：光标在函数括号内时按光标插入裸路径；否则整体替换整个表达式为 `{parent}`。
- **D5 多级父节点分组**：所有实际出现的路径前缀生成扁平分组标题；叶子归入其直接父路径分组；无直接叶子的中间前缀只保留标题行；不做缩进与展开折叠；搜索匹配叶子时保留其祖先标题。

## 非目标

- 图表插件自身的 `dataSource` / `chartDataSource` 不改。
- 父节点展开折叠不做。
- 旧模板不批量改写。
- 不新增或改写现有未命中 / 非数组之外的诊断码。

## 一、core 统一解析与循环上下文

新增 core 内部共享模块（从 `@worm-print-platform/core` 与 `/designer` 导出），纯逻辑、无 DOM：

### 1. `resolveDataSource(raw, scope)`

- 空串 / 非字符串：未设置。
- 完整 `{...}`：
  - 内容为合法纯路径：按 `getByPath` 取值，扁平含点 key 优先；
  - 其余表达式：`safeEval`，抛错归为未命中；
- 裸字符串：按 `getByPath` 取值（扁平 key 优先，兼容连字符、中文、空格等非标识符 key）。
- 返回结构包含：`found`、`value`、来源类型、纯路径段（若有）、是否命中扁平 key。供诊断、上下文构造、`resolveListSource` 共用。

### 2. `buildLoopItemContext(parentScope, raw, item)`

- 基座：`{ ...parentScope }`。
- 当前项是普通对象时展开 `...item`；原始值或数组不展开，设 `$item`。
- 纯路径来源：沿路径段做不可变深补丁，只克隆路径祖先，叶子指向当前项，不修改原始 `printData`。示例：
  - `departments` → `departments` 指向当前部门；
  - `departments.orders` → 克隆 `departments`，其 `orders` 指向当前订单；
  - `departments.orders.items` → 继续克隆 `departments`、`orders`，其 `items` 指向当前明细。
  - 同一上下文中 `{departments.name}`、`{departments.orders.no}`、`{departments.orders.items.name}` 同时可取。
- 若父上下文存在与纯路径同名的扁平 key（如 `"a.b"`），同时将该扁平 key 指向当前项，保留历史别名行为。
- 复杂表达式无法反推路径：不生成路径补丁，仅展开当前项字段并提供 `$item`；全路径引用不可用，文档写明。
- `resolveListSource` 对外保持 `{ list, key }` 签名：纯路径 `key` 返回规范化路径串（去花括号）；复杂表达式 `key` 为 `undefined`。内部需要额外来源元数据时通过新增可选字段传递。

## 二、接入点

- `packages/core/src/render/html-container.ts`：div 循环改用共享解析与上下文构造；`div.data-source-missing` / `div.data-source-invalid` 语义不变。
- `packages/core/src/render/data-binder.ts`：流式列表、`resolveListSource`、网格行、表格行动态展开、行级子树、聚合行上下文全部复用共享实现。
- `packages/core/src/designer/utils/container-scope.ts`：沿路径重放 div 循环时由“替换作用域”改为“合并 + 深补丁作用域”；`ownSource` 保留原始 key 与解析值。
- `packages/canvas/src/shell/container-props.ts`：`tableRowDataRoot` 改为共享解析 + 行上下文构造器生成首条记录的合并上下文；属性台作用域与提示复用。
- `packages/canvas/src/shell/table.ts`：`demoList` 改用共享解析器；表格行数据源支持表达式与嵌套路径。
- `packages/canvas/src/shell/elements.ts`：`previewLoopChildren` 使用 `resolveContainerScope` 返回的合并作用域；表格单元格路径先构造行上下文再重放 div 循环，保证单元格内嵌套 div 的画布预览与出纸一致。
- `packages/canvas/src/shell/flow-list.ts`：读取 `options.dataSource` 并复用共享解析与上下文构造；无显式声明时保留表达式检出与顶层数组兜底。嵌套流式列表需显式声明数据源。
- `packages/canvas/src/shell/table-props.ts`：表格数据源下拉选项值 `{fieldKey}`，回写 `{key}`。
- `packages/canvas/src/shell/binding.ts` 与 `packages/core/src/designer/utils/binding-registry.ts`：`listField` 规范化（纯路径去花括号，复杂表达式保留原值）；div dataSource 输入框展示与写回按 D3 处理。
- i18n：新增用户可见文案（如有）走 `core/i18n` 三语资源，不硬编码。

## 三、表达式编辑器与多级分组

### `groupFields` / `filterGroups`

- 字段排序沿用 `sortOrder`。
- 为每个带点 `fieldKey` 的每一级实际前缀生成分组：如 `departments.orders.no` 产生 `departments`、`departments.orders`；`departments.orders.items.name` 再产生 `departments.orders.items`。
- 叶子字段归入其直接父路径分组；无直接叶子的中间前缀分组保留空 `fields`。
- 分组顺序按排序后字段首次出现的祖先优先顺序；组内叶子按原排序。
- 组名取 exact 容器字段记录 `fieldLabel`，无记录回退为完整前缀 key；`isList` 取 exact 容器字段 `fieldType === 'list'`。
- 顶层无点字段仍归入空 key 分组。
- `filterGroups` 仍按叶子字段标签/键匹配；保留命中叶子的所有祖先标题分组，并剔除无关分组。

### 编辑器交互

- 分组标题（含多级前缀）双击：
  - 普通模式：按光标插入；`insideParens` 插裸 `key`，否则插 `{key}`；含中文 key 沿用格式提示。
  - `fieldOnly` 模式（D4）：`insideParens` 时按光标插入裸 `key`；否则整体替换为 `{key}` 并同步 textarea、预览与提示。
- 字段叶子现有行为不变：普通模式双击插入、`fieldOnly` 单击整体替换且双击禁用。
- 多级分组扁平展示，不缩进、不折叠。

## 四、展示与兼容

- div `options.dataSource` 输入框：显示时合法纯路径包裹为 `{path}`；change 写回时合法裸路径规范化为 `{path}`；非法/已达花括号值保持原样；清空写回空。
- 表达式弹窗打开 dataSource 时传入展示值 `{path}`；确定写回规范化值。
- 仅作用于 div 的 `options.dataSource`（通过绑定描述符标识），不误伤插件数据源。
- 表格数据源下拉按 D2；单元格 `listField` 按第二节规范化。
- 存量模板裸值不做批量迁移；运行时始终兼容裸值与扁平含点 key。打开弹窗点击确定或修改输入框时逐字段写回新格式。

## 五、验证

- core 单测：
  - 解析矩阵：裸简单 key、裸扁平含点 key、中文/连字符 key、`{path}` 扁平优先、复杂表达式、表达式抛错、空值。
  - 2~3 层嵌套 div 循环、表格行、网格、流式列表的全路径与短字段；深补丁不修改原始数据；原始值/数组项；诊断；`summaryRows`。
  - `resolveContainerScope` 合并作用域、嵌套 div、表格行上下文。
  - `groupFields` 多级前缀、直接父归属、空中间组、容器标签/`isList`、搜索保留祖先。
- plugin-kit 单测：普通模式与 `fieldOnly` 父节点双击全部分支、括号去花括号、多级标题。
- canvas 单测：dataSource 展示/规范化写回、表格下拉写 `{key}`、`listField` 规范化、`tableRowDataRoot` 全路径、`previewLoopChildren` 合并作用域、`flow-list` 显式数据源、`demoList` 表达式。
- 构建与回归：`npm run build`；core / plugin-kit / canvas 全量测试；`npm run test:table-compat`；因数据绑定影响表格行数，补跑 `npm run test:pagination` 与 core 全量测试。
