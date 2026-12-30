# 单元格首个布局容器：方案 1 主入口（显式创建）与方案 2 次级入口（空作用域添加）· 原型需求文档

日期：2026-12-21
状态：原型需求（第 5 轮迭代，待评审）
范围：`packages/core`（容器规则、单位、i18n）、`packages/canvas`（主画布、作用域舞台、属性台、图层、交互）
原型：`docs/superpowers/history/2026-12-21-cell-first-layout-container/2026-12-21-cell-first-layout-container.html`
关联：`docs/superpowers/history/2026-12-20-scoped-container-editing/2026-12-20-scoped-container-editing-design.md`（独立作用域舞台 R1–R10）
本轮产物：仅原型 HTML 与本文档，未改动任何业务代码。

迭代记录：第 1 轮建立原型与需求骨架；第 2 轮按代码级评审修复「添加布局容器」上限误判、图层树方案 2 入口、区块（cell）作用域规则、锁定/合并守卫、键盘可达性与步骤指引；第 3 轮明确进入态名称为「嵌套容器编辑区域」，并修正表格单元格/布局容器内允许多个同级区块（cell）的规则；第 4 轮将方案 1 固化为唯一主入口、方案 2 固定为次级入口，并取消「添加并进入」快捷项；第 5 轮明确空单元格保持原有行为，不进入真实图层树，空作用域入口由属性台与右键菜单承担。

## 0. 文档关系与阅读方式

- 本文聚焦「单元格内第一个布局容器（div）如何被创建、如何进入编辑」这一个切入点，补齐 2026-12-20 设计文档在**空单元格**与**首层容器创建**上的入口细节。
- 2026-12-20 文档中的作用域栈、直接子节点、锁定预览、返回/退出、属性台守卫等结论继续有效，本文不重复展开，只引用其 R 编号。
- 原型是可操作的单文件 HTML（内联 CSS/JS、无外部依赖），直接双击用浏览器打开即可；演示数据为内存模拟，不写模板、不联网。
- 原型中的 CSS `px` 只用于界面布局；所有模板几何、内容盒尺寸、几何字段均以 `mm` 展示。真实模板中的字号与边框宽度用 `pt`。

### 0.1 当前已定决策

以下事项本轮已定，不再作为待确认问题：

| 决策项 | 结论 |
| --- | --- |
| 入口主次 | **方案 1 固定为主入口**，属性台与右键菜单中的「添加布局容器」始终使用主按钮样式；**方案 2 固定为次级入口**，「进入格内布局编辑」始终使用次级样式，不随演示标签互换。 |
| 空单元格原有行为 | **保持不变**：继续不进入 `collectLayerTree`，真实图层树不新增空单元格节点；整页双击空单元格仍打开表达式编辑器。 |
| 方案 2 的图层树入口 | 仅对图层树已展示的**非空单元格**保留**双击单元格图层节点** + 图层行内**「编辑」按钮**；空单元格不通过图层树进入。 |
| 创建首个 `div` 后是否自动进入作用域 | **不自动进入**，不提供「添加并进入」快捷项；属性台与步骤条给出「进入格内布局编辑」下一步入口。 |
| 素材台拖入 / 点击创建首层 `div` 的落点 | **一律写 `left/top/width/height = 0` 并忽略落点**；首层 `div` 最多 1 个，语义是铺满内容盒。 |
| 已有叶子元素的单元格 | **仍允许添加 `div`**；属性台、右键菜单与创建后 toast 都提示「原有 N 个直接子元素保留在单元格层」。 |
| 锁定 / 合并从属格 | 属性台、右键菜单、拖放落点以及图层树中已展示的节点**一致禁用并解释原因**；锁定节点只可选中查看。 |
| 作用域内撤销 | 回滚数据；**保留仍有效的作用域**，失效的逐级弹出。 |
| 方案 2 入口可见性 | 属性台与右键菜单对所有未锁定、非合并单元格显示（与 `canEnterScope` 对齐）；不要求空单元格出现在图层树。 |
| 首个 `div` 的 `padding` | 保持出厂默认 `0`。 |
| 区块（cell）作用域 | 只允许叶子；`div`/`cell` 一律拒绝并提示「区块内只允许叶子元素」。 |
| 进入后的状态名称 | 面向用户统一称「嵌套容器编辑区域」；需求与代码中的「独立作用域舞台」「当前作用域」继续作为实现术语和层级名称。 |
| 同级区块（cell）数量 | 表格单元格与布局容器内允许添加多个同级 `cell`；只有 `cell` 内部禁止再嵌 `div`/`cell`。 |

仍待用户拍板的问题收敛到 §13。

## 1. 背景与问题

嵌套布局允许表格单元格（TableCell）包含 `div` 布局容器、`cell` 区块与叶子元素。当前把「布局容器」放进单元格只有素材台拖入这一条路，且存在四个可发现性与语义问题：

1. **不可发现**：属性台在单元格无子元素时只有「暂无子元素，可从素材台拖入」，没有直接创建按钮；用户必须知道去素材台找「布局容器」并拖到正确位置。
2. **几何不符合继承语义**：拖入的 `div` 使用出厂默认 `80 × 30 mm`，再按落点写入 `left/top` 并夹紧宽高；而单元格内的首层容器更应该用 `0` 继承哨兵，随列宽/行高自动跟随。
3. **入口割裂**：属性台的「编辑格内布局」只在单元格已有 `children` 时出现；图层树对非空单元格已有双击进入路径，但空单元格因 `collectLayerTree` 只收 `children` 非空的单元格而根本不出现；双击空单元格又打开表达式编辑器，用户没有别的进入方式。本需求保持图层树与双击原行为不变，由属性台与右键菜单补足显式入口。
4. **双击语义必须保留**：普通单元格（无 `children` 或合并从属格）双击打开表达式编辑器是既有回归保护项，不能为了「进入作用域」而破坏。

因此需要同时回答两件事：**要不要在整页先把首个容器建出来（方案 1）**，以及**要不要允许先进入空单元格作用域再添加（方案 2）**。

## 2. 现状代码事实

以下均为当前 master 代码的只读核对结果，本轮不改动：

| 位置 | 事实 |
| --- | --- |
| `packages/core/src/designer/container-rules.ts` | `TABLE_CELL_CHILD_TYPES = 叶子 + div + cell`（L10）；`DIV_CHILD_TYPES = ['cell','div']`（L8）；`CELL_CHILD_TYPES = 仅叶子`（L12）；`MAX_DIV_DEPTH = 2`（L17）；`MAX_TABLE_CELL_DIV_DEPTH = 1`（L22）；`MAX_CELL_DEPTH = 1`（L24）；`canPlaceContainerChild` 统一校验（L55–72）。结论：单元格内最多 1 层 `div`；`div` 内只允许 `cell`/`div`；`cell` 内不允许再嵌 `cell`。 |
| `packages/core/src/designer/element-capabilities.ts` | `div` 出厂 `defaultOptions` 为 `width: 80, height: 30, direction: 'row', columns: 0, gapX: 1, wrap: true, padding: 0, overflow: 'hidden', children: []`（L230–251）；`cell` 出厂 `40 × 15`（L252–261）。 |
| `packages/canvas/src/core/nested-box.ts` | `resolveInheritedNestedBox`（L39–53）：宽或高为 `0` 时继承父内容盒；且因为 `td` 的绝对定位包含块是 padding box，继承宽/高时 `left/top` 要加上内边距（L36–37 注释、L48–49）。`resolveTableCellPadding`（L27–33）按单元格显式 padding 回落表格默认值。 |
| `packages/canvas/src/core/store.ts` | `addNestedElement`（L421–530）拖入单元格时先按 `cellRect` 夹紧宽高（L489–492），有落点时写 `left/top` 并按容器盒夹紧（L494–502），无落点时按已有子元素底边错开（L503–514），最后 `recordHistory()`（L520）再插入并 `setNestedSelection`（L527）。**没有任何 `inheritBox` 分支**，所以不会写 0 哨兵。 |
| 同上 | `resolveNestedDisplayBox`（约 L860–895）只对「父级最后一步是 `cell` 且元素类型为 `div`」走 `resolveInheritedNestedBox`（L863–874），其余容器走 `computeDesignSlotsFor`。即显示层已能正确解释 0 几何，缺的是创建入口。 |
| 同上 | `canEnterScope`（L898–910）：表格单元格只要未被合并、表格未锁定就允许进入（**包括空单元格**）；`div`/`cell` 未锁定即可进入。`scopeDirectChildPaths`（L913–916）与 `scopeDirectChildren`（L919–922）提供作用域直接子节点查询。 |
| `packages/canvas/src/print-designer.ts` | `enterTableCellScope`（L1018–1043）：`plain = merged || !children || children.length === 0`（L1031）。**现状**：顶层普通单元格 `plain` 时派发旧双击并打开表达式编辑器后返回（L1032–1037）；锁定单元格分支先 `dispatchCellDblclick(arg)` 再 `selectOne`（L1022–1026）；合并从属格直接返回。**目标需调整**：锁定单元格双击只选中，不再派发表达式/双击事件（现状尚未满足）。嵌套表格中的普通单元格因表达式回写只认顶层 id 仍进入作用域（L1036 注释）。 |
| `packages/core/src/designer/element-path.ts` | `collectLayerTree`（L282）生成图层树节点：`LayerTreeNode.type` 为 `'element' \| 'table-cell'`（L262–272），表格在 L292–311 展开为 `cell:row:col` 中间节点（L301–307）。**L298 跳过 `children` 为空的单元格**，本需求保持该过滤不变，空单元格继续不出现在图层树。 |
| `packages/canvas/src/shell/panels.ts` | 图层行在 L386 通过 `layer-mousedown` 上抛 `{ event, id, path, elementType, locked }`。 |
| `packages/canvas/src/print-designer.ts` · `layer-mousedown` | L1685–1711：处于作用域时忽略；有 `path` 且最后一步 `relation === 'cell'` 或元素类型为 `div`/`cell`，并且 `s.canEnterScope(a.path)` 时，用 `isDoubleTap(...)`（L1705）进入 `openDrillPath(a.path)`；否则单击只 `setNestedSelection`。非空单元格的「双击图层节点进入」能力已经具备；空单元格保持不进入图层树，改由属性台/右键菜单进入。 |
| 同上 | `dblEditElement`（L967–988）：顶层 `div`/`cell` 双击进入容器作用域，锁定则只返回；`dblEditElementAtPath`（L991–1012）对嵌套容器同理。 |
| `packages/canvas/src/shell/table-props.ts` | 属性台遍历选区得到 `hasNestedChildren`（L488–495）；「编辑格内布局」仅在 `!ctx.scopePath && !isMulti && hasNestedChildren` 且 `nestedSelection` 最后一步为 `cell` 时出现（L499–510，按钮文案键 `propertyPanel.scopeEnterCell`）。**空单元格不会出现该入口**；目标是把条件对齐 `canEnterScope`（含空单元格）。 |
| `packages/core/src/designer/types.ts` | `TableCell.children`（L560 附近的 `children?: TemplateElement[]`）与 ElementOptions 的 `childLayout`（L582）是数据模型基础；单元格子元素与容器子元素共用同一套结构。 |
| `packages/core/src/unit-system.ts` | 单位换算单一真源；守卫测试 `unit-system.px-rule.test.ts` 禁止模板数据写 `px`。 |

## 3. 目标与非目标

### 3.1 目标

1. 让「在单元格里放第一个布局容器」成为**可发现、一步完成**的操作，并写入 `left/top/width/height = 0` 的继承几何。
2. 让**空单元格**也能显式进入独立作用域舞台（不改变整页双击空单元格的表达式语义），并在舞台内完成第一次添加。
3. 两个入口操作**同一份数据模型**、同一套容器规则、同一套撤销历史，互不冲突。
4. 所有禁用态都给出**可读原因**；所有进入/返回/退出都有明确的路径与内容盒尺寸反馈。
5. 保持既有回归保护：普通/合并从属单元格双击 = 表达式编辑器；锁定单元格双击 = 只选中。
6. 让下一步始终可见、可点：步骤条与「下一步」按钮随方案和状态变化，空态、禁用态与键盘操作都能自解释。

### 3.2 非目标

- 不改模板 JSON 结构、渲染/分页/导出算法、纸张与元素单位体系。
- 不新增百分比布局或新的布局模型。
- 不放宽容器规则（单元格内 1 层 `div`、`cell` 不嵌 `cell`、`div` 只收 `cell`/`div`）。
- 不把整页双击普通单元格改成「进入作用域」。
- 不在本轮写业务代码、不提交 Git。

## 4. 术语

| 术语 | 含义 |
| --- | --- |
| 单元格内容盒 | 单元格宽高扣除内边距（及塌陷边框）后的可用区域，`cellFitWidthMm` / `cellFitCapMm` 同口径；示例 `46 × 24 mm`、padding `1 mm` → `44 × 22 mm`。 |
| 首个布局容器 | 单元格 `children` 中的第一个 `div`，受 `MAX_TABLE_CELL_DIV_DEPTH = 1` 限制。 |
| 继承哨兵 | 模板中的 `0`：宽为 0 = 填满父内容宽，高为 0 = 随内容/父内容高；显示层由 `resolveInheritedNestedBox` 解释。 |
| 嵌套容器编辑区域 | 用户可见的整体编辑状态名称；对应实现中的独立作用域舞台，不再作为层级名称使用。 |
| 作用域舞台 | 进入容器/单元格后的独立编辑区，只渲染当前作用域的直接子节点；见 2026-12-20 文档 R2。 |
| 当前作用域 | 作用域栈顶节点，可能是表格单元格或 `div`/`cell`。 |
| 直接子节点 | 当前作用域 `children` 的第一层元素，是舞台唯一可交互对象。 |
| 整页视图 | 未进入作用域时的主画布，保留表格、纸张、页面级选中。 |
| 表达式编辑器 | 双击普通/空/合并从属单元格或叶子元素打开的 formatter 弹层。 |

## 5. 方案 1（主入口）：整页显式创建首个布局容器

### 5.1 入口

默认主路径包含以下三处入口，行为一致：

1. 属性台「子元素」分组：**＋ 添加布局容器**（空态与已有叶子元素时都显示；只有已有 `div` 时按上限禁用）。
2. 单元格右键菜单：**添加布局容器**（同一动作）。
3. 素材台拖入「布局容器」到单元格（既有入口保留，但改为同一套默认几何、忽略落点）。

步骤条在方案 1 下的第 2 步同提供该动作，第 3 步提供「进入格内布局编辑」。

### 5.2 前置条件

- 单选一个表格单元格（或已选中的单元格）。
- 单元格未锁定、不是合并从属格。
- 该单元格 `children` 中尚无 `div`。
- 若已有 `cell` 或叶子元素，仍允许再添加 1 个 `div`（容器规则允许）。

### 5.3 创建后的数据与几何

```
cell.children.push({
  ...createRuntimeElement('div').options,   // direction/columns/gapX/padding/overflow 等保持出厂
  left: 0, top: 0, width: 0, height: 0,      // 覆盖为继承哨兵
  children: []
})
```

- 四个几何字段统一 `0`，不得按落点写 `left/top`，不得夹紧宽高。
- 其余 options 保持 `createRuntimeElement('div')` 出厂默认（含 `padding: 0`）。
- 显示：宽高按内容盒继承，视觉上铺满单元格内容区；`left/top` 在 padding box 坐标下表现为内容区原点（`resolveInheritedNestedBox` 已处理）。
- 内容盒尺寸实时显示（如 `44.0 × 22.0 mm`），列宽/行高变化后自动跟随。
- 只记一条历史（`recordHistory` 一次），撤销即整体移除。
- 单元格已有叶子/区块时允许添加：`children` 追加而非覆盖，属性台、右键菜单与创建后 toast 均说明「原有 N 个直接子元素保留在单元格层」。

### 5.4 创建后的交互

1. 状态提示：「已添加布局容器（left/top/width/height = 0，继承内容盒），可双击进入编辑」；若原有子元素则追加「；原有 N 个直接子元素保留在单元格层」。
2. 单元格保持选中；不自动进入作用域（与 2026-12-20 R1「单击只选中」一致），但步骤条与属性台立即给出「进入格内布局编辑」下一步入口。
3. 双击单元格 → 进入单元格作用域，舞台显示该 `div` 为直接子节点。
4. 双击 `div` → 进入容器作用域；空容器显示空态与快捷添加。
5. 返回上级 / 退出编辑 / `Esc` 恢复整页。
6. 撤销/重做可回滚创建；在作用域内撤销时保留仍有效的作用域，失效的逐级弹出。

### 5.5 状态机

```
[S0 整页·单元格已选中（无 div）]
   --添加布局容器 / 右键 / 拖入--> [S1 整页·单元格含 1 个 div，历史+1]
   --双击单元格-->               [S2 作用域·单元格（直接子节点 = div）]
   --双击 div-->                 [S3 作用域·单元格›布局容器（空）]
   --返回上级-->                 [S2（选中 div）]
   --返回整页 / 退出-->          [S1 或 S0]
   --撤销-->                     [回滚到 S0 快照；若仍在作用域则按实时路径校验]
```

### 5.6 失败与禁用态

| 条件 | 表现 | 原因文案 |
| --- | --- | --- |
| 单元格已锁定 | 按钮 `aria-disabled`，点击给 toast | 单元格已锁定 |
| 合并从属格 | 同上 | 合并从属单元格不支持，请编辑主单元格 |
| 已有 1 层 `div` | 按钮禁用 | 单元格内最多 1 层布局容器 |
| 已有叶子/区块但无 `div` | 仍可用，追加不覆盖 | 添加后将铺满单元格内容盒，现有 N 个直接子元素保留在单元格层 |
| 未选中单元格 | 素材台点击时提示 | 请先在画布中选择一个单元格 |

## 6. 方案 2（次级入口）：先进入空单元格作用域再添加

### 6.1 入口

次级路径保留以下入口，不抢占方案 1 的主按钮：

1. 属性台：选中单元格后显示 **进入格内布局编辑**（空单元格也显示，固定为次级按钮）。
2. 右键菜单：提供 **编辑格内布局**，与属性台次级入口执行同一动作。
3. 图层树：仅对已展示的**非空单元格**保留 **双击单元格图层节点** + 单元格图层行内**「编辑」按钮**（行内按钮供触屏与键盘使用）。空单元格不新增图层节点，不改变 `collectLayerTree` 过滤。
4. 不含嵌套的普通单元格**不**通过整页双击进入（整页双击仍是表达式编辑器）。

### 6.2 前置条件

- 单元格存在、未锁定、非合并从属格。
- 复用 `store.canEnterScope`（已允许空单元格）。
- 不要求 `children` 非空，也不要求 `nestedSelection` 已指向该格。
- 不要求空单元格出现在图层树；空单元格入口不依赖图层树节点。

### 6.3 进入后的行为

1. 作用域栈压入该单元格；不修改模板、不记历史。
2. 舞台显示空态：
   - 「当前单元格暂无子元素。」
   - 「可从素材台拖入布局容器/元素，或使用快捷添加。添加后仍留在当前作用域继续编辑。」
   - 快捷按钮：`＋ 布局容器`、`＋ 区块`、`＋ 文本`（按容器规则启用/禁用）。
   - 步骤条第 3 步为当前步，「下一步」按钮直接提供「快捷添加布局容器」。
3. 拖入或点击添加 `div`：沿用 5.3 的 0 继承几何；节点自动选中并显示「可双击进入」。
4. 双击容器 → 进入容器作用域，规则按宿主类型区分：
   - `div` 作用域：`区块` 可用且可连续添加多个同级区块；再加 `div` 提示「单元格内最多 1 层布局容器」；加叶子提示「布局容器只接受区块或子布局容器」。
   - `cell`（区块）作用域：只允许叶子；`div`/`cell` 提示「区块内只允许叶子元素」。
5. 返回上级 / 退出编辑恢复整页；退出后选中原单元格。

### 6.4 状态机

```
[T0 整页·单元格已选中]
   --进入格内布局编辑-->        [T1 作用域·单元格（空舞台，无历史）]
   --拖入 / 快捷添加 div-->    [T2 作用域·单元格（div 选中，历史+1）]
   --双击 div-->              [T3 作用域·单元格›布局容器（空）]
   --添加区块并双击-->         [T4 作用域·…›区块（只允许叶子）]
   --返回上级-->              [T3 或 T2]
   --返回整页 / 退出-->        [T0]
   --撤销-->                  [保留仍有效的作用域，失效逐级弹出]
```

### 6.5 失败与禁用态

| 条件 | 表现 | 原因文案 |
| --- | --- | --- |
| 单元格已锁定 | 入口禁用 / toast | 单元格已锁定 |
| 合并从属格 | 入口禁用 | 合并从属单元格不支持，请编辑主单元格 |
| 容器内再加 `div` | 按钮禁用 | 单元格内最多 1 层布局容器 |
| `div` 内加叶子 | 按钮禁用 | 布局容器只接受区块或子布局容器 |
| 区块内加 `div`/`cell` | 按钮禁用 | 区块内只允许叶子元素 |
| 非直接子节点操作 | 非模态提示 | 仅可操作当前作用域的直接子节点，请先返回或进入对应层级 |

## 7. 两方案的关系与推荐落地策略

两者不是二选一，而是**同一能力的两个时序**：

- 方案 1 = **内容先行**：整页创建 `div` → 再进入作用域。
- 方案 2 = **作用域先行**：先进入空作用域 → 再创建内容。
- 共用：`cell.children` 数据、容器规则、0 继承几何、`recordHistory`、作用域栈与返回/退出语义。
- 共存规则：方案 1 与方案 2 保持固定主次；方案 1 在已有 `div` 或锁定/合并时禁用，方案 2 入口在未锁定、非合并时保留；整页双击语义不变。
- 已定决策：创建首个 `div` 后**不自动进入**作用域，不提供「添加并进入」；步骤条与属性台立即提供「进入格内布局编辑」下一步。

### 已定主次

**方案 1 为主入口，方案 2 为次级入口，两者都保留且不随状态互换：**

1. 属性台空态及已有叶子元素时，主 CTA 固定为方案 1「添加布局容器」；创建后立即看到铺满内容盒的容器，再进入「嵌套容器编辑区域」。
2. 方案 2「进入格内布局编辑」固定为次级按钮；空单元格从属性台或右键菜单进入，非空单元格额外保留图层树入口，覆盖 2026-12-20 R2/R3/R8「空容器允许进入以新增子元素」。
3. 右键菜单同时提供两项：方案 1 排在前并标记「主入口」，方案 2 标记「次级」。

理由：普通用户更容易理解「先创建可见对象，再进入编辑」；方案 2 要求用户在接受任何视觉反馈前先理解不可见的空作用域，并与「整页双击空单元格打开表达式编辑器」形成额外语义区分。方案 2 保留给已理解容器层级的用户连续编辑。落地时先抽取共享能力（进入空作用域、在当前作用域创建子元素、0 继承几何），再接两个入口，避免两套逻辑。

## 8. 几何与单位规则

1. **模板数据只用 `mm`**：位置、尺寸、内容盒、内边距均为 `mm`；字号、边框宽度在真实模板中用 `pt`。禁止把舞台显示的 `px` 写回模板（`packages/core/src/unit-system.ts` 与 `unit-system.px-rule.test.ts`）。
2. **`0` 是语义哨兵，不是缺失值**：`width = 0` → 填满父内容宽；`height = 0` → 随内容/父内容高；编辑器必须显示「继承」而不是把它当 0 尺寸。
3. **坐标原点**：`td` 的绝对定位包含块是 padding box，所以 `width/height = 0` 时 `left/top` 要加内边距才是内容区原点（`nested-box.ts` L36–37）。
4. **内容盒**：由列宽/行高扣除内边距与塌陷边框得到（`cellFitWidthMm` / `cellFitCapMm`，`store.ts` L870–874）。原型示例：`46 × 24 mm`、padding `1 mm` → `44 × 22 mm`。
5. **舞台缩放只影响视图**：舞台按内容盒真实宽高比自适应，`store.scale` 之外不改变任何模板几何；退出恢复整页缩放/滚动。
6. **原型 UI 的 `px`**：仅用于面板、按钮、间距等界面样式，已在原型 CSS 注释与本文档说明。
7. **区块（cell）作用域内容盒**：按其自身 `width/height` 扣除 `padding` 计算，并沿用 0 继承。原型对 `childLayout: flow` 与自然高度做了简化显示；真实实现仍必须走 core 的 `resolveCellNaturalHeightMm` / 槽位算法，不得把原型简化写进产品。

## 9. i18n 文案建议

所有文案走 `packages/core/src/i18n`，同步 `shell-zh.ts`、`shell-en.ts`、`shell-th.ts` 与 `locale-keys.json`；不硬编码中英文。

| key（建议） | 中文 | English | 备注 |
| --- | --- | --- | --- |
| `propertyPanel.cellChildEmpty` | 暂无子元素，可从素材台拖入。 | No children yet. Drag from the palette. | 沿用现有空态 |
| `propertyPanel.addFirstLayoutContainer` | 添加布局容器 | Add layout container | 方案 1 主入口按钮 |
| `propertyPanel.scopeEnterCell` | 进入格内布局编辑 | Edit layout inside cell | 方案 2 次级入口，空单元格也显示 |
| `canvas.cellMenu.addLayoutContainer` | 添加布局容器 | Add layout container | 右键菜单主入口 |
| `canvas.cellMenu.editCellLayout` | 编辑格内布局 | Edit cell layout | 右键菜单次级入口 |
| `canvas.scope.emptyCellTitle` | 当前单元格暂无子元素 | This cell has no children yet | 空舞台标题 |
| `canvas.scope.emptyDivTitle` | 当前布局容器暂无子元素 | This layout container is empty | 空舞台标题 |
| `canvas.scope.emptyDropHint` | 可从素材台拖入，或使用下方快捷添加。添加后仍留在当前作用域继续编辑。 | Drag from the palette or use quick add. You stay in this scope. | 空态说明 |
| `canvas.scope.addedLayoutContainer` | 已添加布局容器（left/top/width/height = 0，继承内容盒），可双击进入编辑。 | Layout container added with inherited box. Double-click to edit. | 成功提示 |
| `canvas.scope.maxTableCellDiv` | 单元格内最多 1 层布局容器。 | At most one layout container per cell. | 禁用原因 |
| `canvas.scope.divOnlyAccepts` | 布局容器只接受区块或子布局容器。 | A layout container only accepts blocks or nested containers. | 禁用原因 |
| `canvas.scope.onlyDirectChild` | 仅可操作当前作用域的直接子节点，请先返回或进入对应层级。 | Only direct children of the current scope are editable. | 非模态提示 |
| `canvas.scope.lockedCell` | 单元格已锁定，仅可选中查看。 | The cell is locked and can only be selected. | 禁用原因 |
| `canvas.scope.mergedCell` | 合并从属单元格不支持进入格内布局，请编辑主单元格。 | Merged cell cannot be edited; use the main cell. | 禁用原因 |
| `canvas.scope.cellOnlyLeaves` | 区块内只允许叶子元素。 | A block only accepts leaf elements. | 区块作用域禁用原因 |
| `canvas.scope.keepSiblings` | 添加后将铺满单元格内容盒，现有 {n} 个直接子元素保留在单元格层。 | Existing {n} direct children stay at cell level. | 已有叶子时的温和说明 |
| `canvas.scope.lockedChild` | 已锁定：仅可查看，不能修改几何、删除或进入。 | Locked: view only. | 锁定直接子节点说明 |
| `canvas.layers.editCell` | 编辑 | Edit | 图层行内按钮（`aria-label` 含行列） |
| `canvas.steps.selectCell` | 选中单元格 | Select cell | 步骤条第 1 步 |
| `canvas.steps.addDiv` | 添加布局容器 | Add layout container | 方案 1 第 2 步 |
| `canvas.steps.enterScope` | 双击进入作用域 / 进入格内布局编辑 | Enter scope | 第 3 步（方案 2 为进入格内布局） |
| `canvas.steps.editInScope` | 逐层进入或返回退出 | Drill in or exit | 第 4 步 |
| `canvas.steps.next` | 下一步：{action} | Next: {action} | 下一步按钮 |

## 10. 可访问性与响应式

### 可访问性

- 入口与操作使用原生 `<button>`，支持 Tab/Enter/Space；焦点样式 `:focus-visible` 可见。
- 禁用态用 `aria-disabled="true"` + `title`/原因文本，仍可聚焦以读出原因；不要只靠颜色或 hover 提示。
- 作用域变化用 `aria-live` 宣告（舞台顶部/属性台横幅）。
- 键盘：`Esc` 先清选中再逐级返回/退出；`Enter` 进入可进入的直接子节点；`Tab/Shift+Tab` 在当前层轮换；`Delete/Backspace` 删除直接子节点；方向键微调沿用既有步长；`Ctrl/Cmd+Z`、`Ctrl/Cmd+Shift+Z` 撤销/重做。
- 舞台直接子节点与图层行必须可键盘激活：`Enter`/`Space` 选中，可进入容器时进入；焦点与选中态同步，并带 `aria-pressed`/`aria-current`。
- 右键菜单支持 `ArrowUp`/`ArrowDown`/`Home`/`End`/`Enter`/`Esc` 导航与焦点管理。
- 锁定或非直接子节点的几何输入必须禁用，并在可见文本中说明原因。
- 拖放必须有等价点击路径（素材台点击 + 舞台快捷添加）。
- 尊重 `prefers-reduced-motion`：原型已提供 reduce 媒体查询禁用动画，不依赖动画传达状态。

### 响应式

- 桌面基准 `1280 × 800`：三栏（素材台 216 / 画布自适应 / 属性+图层 296）。
- 窄屏 `700 × 600`：素材台收窄，属性与图层下沉为底部双栏；画布与舞台保持可操作，**不得横向溢出**。
- 舞台按内容盒宽高比缩放并居中，最小高度可操作；面板与提示行允许换行。
- 原型已用真实 Chromium 在 `1280×800` 与 `700×600` 验证 `scrollWidth - clientWidth <= 0`。

## 11. 验收场景（Given / When / Then）

1. **空单元格属性台（方案 1）**
   Given 整页选中一个无子元素、未锁定的单元格；
   When 查看属性台「子元素」分组；
   Then 显示「暂无子元素，可从素材台拖入。」、「添加布局容器」主按钮与「进入格内布局编辑」次级按钮。

2. **右键菜单同入口**
   Given 同一单元格；
   When 右键打开菜单；
   Then 菜单含「添加布局容器」，且与属性台按钮执行同一动作。

3. **创建几何**
   Given 上述单元格内容盒为 `44 × 22 mm`；
   When 点击「添加布局容器」；
   Then `cell.children` 新增 1 个 `div`，`left/top/width/height` 全为 `0`，显示为铺满内容区，并提示可双击进入编辑。

4. **重复创建被拒绝**
   Given 单元格已有 1 个 `div`；
   When 再次尝试添加；
   Then 不改模板、不记历史，提示「单元格内最多 1 层布局容器」。

5. **双击空单元格保持表达式**
   Given 整页的空单元格（无 `children`）；
   When 双击；
   Then 打开表达式编辑器，不进入作用域，并提示格内布局的显式入口。

6. **双击含子元素单元格进入作用域**
   Given 单元格已有 1 个 `div`；
   When 双击；
   Then 主画布切换为独立舞台，顶部面包屑为「页面 › 表格 › 单元格」，舞台只显示该 `div`，内容盒尺寸正确。

7. **逐层进入与返回**
   Given 处于单元格作用域；
   When 双击 `div`；
   Then 进入容器作用域（空态 + 快捷添加）；点击「返回上级」回到单元格作用域并选中该 `div`；点击「退出编辑」回到整页。

8. **撤销/重做**
   Given 刚创建首个 `div`；
   When 撤销；
   Then `div` 移除、历史与选中按快照回退；重做恢复。

9. **方案 2 进入空作用域**
   Given 整页选中空单元格；
   When 点击「进入格内布局编辑」；
   Then 进入空作用域舞台，空态给出拖入与快捷添加入口，且此时未修改模板、未产生历史。

10. **方案 2 首次添加**
    Given 空单元格作用域；
    When 点击「＋ 布局容器」；
    Then 当前作用域新增 `div`（0 继承几何）并自动选中，可双击进入下一层；页面仍停留当前作用域。

11. **容器规则**
    Given 已进入 `div` 作用域；
    When 尝试添加第二个 `div`；
    Then 禁用并提示「单元格内最多 1 层布局容器」；添加「文本」提示「布局容器只接受区块或子布局容器」；「区块」可用。

12. **锁定单元格**
    Given 锁定单元格；
    When 双击或查看入口；
    Then 只选中并提示已锁定，不进入作用域、不打开表达式编辑器。

13. **合并从属单元格**
    Given 合并从属格；
    When 双击；
    Then 打开表达式编辑器；格内布局入口不可用并说明原因。

14. **跨层操作**
    Given 处于某个作用域；
    When 点击图层树中更深层或兄弟分支节点；
    Then 作用域与选中不变，给出非模态提示。

15. **拖放与点击等价**
    Given 选中空单元格或处于空作用域；
    When 从素材台拖入「布局容器」；
    Then 与点击创建结果一致（0 继承几何、一条历史、同一规则校验）。

16. **响应式与键盘**
    Given 视口 `1280×800` 或 `700×600`；
    When 完成上述主流程；
    Then 不出现横向溢出；主要按钮可用 Tab 聚焦、Enter 触发，`Esc` 可逐级退出。

17. **已有叶子仍可添加首个布局容器**
    Given 单元格内有 1 个文本、没有 `div`；
    When 点击「添加布局容器」；
    Then 仍创建 `div`（`left/top/width/height = 0`），原文本保留在 `cell.children`；属性台、右键菜单与 toast 都提示原有直接子元素保留。

18. **容器与区块作用域规则**
    Given 已进入 `div` 作用域；
    When 尝试添加文本；
    Then 拒绝并提示「布局容器只接受区块或子布局容器」，区块可用。
    When 连续添加两个区块；
    Then 两个区块作为同级子节点保留，不互相嵌套。
    Given 已进入区块（cell）作用域；
    When 尝试添加 `div` 或区块；
    Then 拒绝并提示「区块内只允许叶子元素」，文本可用。

19. **图层树与空单元格原行为**
    Given 整页的空单元格；
    When 查看真实图层树；
    Then `collectLayerTree` 不新增该节点，空单元格不出现在图层树；整页双击仍打开表达式编辑器。
    When 点击属性台或右键菜单的「进入格内布局编辑」；
    Then 进入该单元格空作用域。
    Given 图层树中已展示的非空单元格；
    When 双击单元格图层节点或点击行内「编辑」按钮；
    Then 进入对应单元格作用域；锁定/合并从属单元格的这些入口禁用并给出原因。

20. **锁定直接子节点**
    Given 作用域内选中一个锁定直接子节点；
    When 尝试修改几何、删除或进入；
    Then 全部被拦截并提示，几何输入框禁用，按钮 `aria-disabled` 并带原因。

21. **步骤条与键盘**
    Given 方案 1 且选中空单元格；
    Then 步骤条第 2 步高亮，「下一步」为「添加布局容器」。
    When 添加 `div`；
    Then 第 3 步高亮，「下一步」为「进入格内布局编辑」。
    Given 右键菜单已打开；
    When 按 `ArrowDown`/`Home`/`End`/`Enter`/`Esc`；
    Then 焦点移动与动作符合预期。
    Given 舞台直接子节点聚焦；
    When 按 `Enter`/`Space`；
    Then 选中，可进入容器时进入下一层。

22. **主入口主次固定**
    Given 整页选中空单元格；
    When 在「方案 1 · 主入口 / 方案 2 · 次级 / 对照」之间切换；
    Then 属性台中「添加布局容器」始终为主按钮，「进入格内布局编辑」始终为次级按钮；右键菜单中方案 1 始终排在前并标记「主入口」，方案 2 标记「次级」。

## 12. 对现有代码的影响面分析（只分析，不改代码）

| 文件 / 符号 | 影响 | 说明 |
| --- | --- | --- |
| `packages/canvas/src/print-designer.ts` · `enterTableCellScope`（L1018–1043） | 中 | `plain` 分支决定双击语义。方案 2 需要一条**显式入口**（属性台/图层）绕过双击判定直接 `enterTableCellScopeAtPath`，不能改普通单元格双击分支。锁定分支现状先 `dispatchCellDblclick` 再 `selectOne`（L1022–1026），目标需改为只选中。 |
| `packages/canvas/src/print-designer.ts` · `layer-mousedown`（L1685–1711） | 低 | 已用 `isDoubleTap` + `canEnterScope` 支持非空单元格图层双击进入；空单元格保持不进入图层树，由属性台/右键菜单进入。 |
| `packages/core/src/designer/element-path.ts` · `collectLayerTree`（L282，L298） | 无 | 保持现状：继续跳过 `children` 为空的单元格，不修改图层树过滤。 |
| `packages/canvas/src/shell/panels.ts` · `layer-mousedown`（L386） | 低 | 已上抛 `path`/`elementType`/`locked`，无需改协议即可复用。 |
| `packages/canvas/src/print-designer.ts` · `dblEditElementAtPath` / `dblEditElement`（L967–1012） | 低 | 舞台内双击容器已进入作用域；只需保证首层 `div` 进入路径一致。 |
| `packages/canvas/src/shell/table-props.ts` · `hasNestedChildren` / `canEnterNestedCell`（L488–510） | 中 | 当前入口受 `hasNestedChildren` 限制。方案 2 要把条件改为「单元格可进入（含空单元格）」，并继续用 `drill-open` 事件。 |
| `packages/canvas/src/core/store.ts` · `addNestedElement`（L421–530） | 中高 | 需要新增「创建首层 `div` 时使用 0 继承几何」的路径或参数（例如 `inheritBox`），且仍只 `recordHistory()` 一次；不能影响其它容器的落点逻辑。 |
| `packages/canvas/src/core/store.ts` · `canEnterScope`（L898–910） | 无 | 已允许空单元格，可直接复用。 |
| `packages/canvas/src/core/store.ts` · `resolveNestedDisplayBox`（约 L860–895） | 无 | 已能解释 `div` 在单元格内的 0 几何。 |
| `packages/core/src/designer/element-capabilities.ts` · `div.defaultOptions`（L230–251） | 无（不建议改） | `80 × 30` 是通用默认值，其它场景仍需要；只在单元格首层创建处覆盖几何。 |
| `packages/core/src/designer/container-rules.ts` | 无 | 规则不变，两个入口复用 `canPlaceContainerChild`。 |
| `packages/core/src/i18n/*` | 低 | 新增/调整第 9 节键，三语言 + 键清单同步。 |
| `packages/core/src/styles/*` → canvas 派生 | 低 | 空态、按钮、作用域横幅样式走 `--pd-*` 令牌；改真源后运行派生脚本。 |
| 测试 | 中 | `expression-dblclick.spec.ts` 必须保持；补空单元格进入、首层创建几何、撤销、容器规则、跨层拒绝的单元/集成测试；按 AGENTS 验收清单运行 `npm run test:table-compat`（涉及单元格容器与嵌套渲染）。 |
| 渲染 / 分页 / 导出 | 无 | 模板 JSON 结构不变，0 哨兵是既有语义，不需要改渲染管线。 |

## 13. 待确认问题

§0.1 已定事项不再重复。仍需要用户拍板：

1. **触屏长按菜单**：右键菜单在触屏不可用；是否需要长按打开单元格菜单，还是以属性台与图层行内按钮为准即可。

## 14. 原型使用说明

- 打开：浏览器直接打开 `docs/superpowers/history/2026-12-21-cell-first-layout-container/2026-12-21-cell-first-layout-container.html`。
- 顶部切换「方案 1 · 主入口 / 方案 2 · 次级 / 对照」：仅改变说明横幅与步骤条演示路径，不反转主次；属性台与右键菜单始终是方案 1 主入口、方案 2 次级入口。
- 演示数据：4 个单元格 = 空单元格、已有嵌套布局容器（内含可进入区块与锁定区块）、锁定单元格、合并从属单元格；图层树保持原行为，只展示非空单元格。
- 操作：
  - 单击单元格选中；右键打开创建菜单；双击按上文语义分流。
  - 顶部步骤条显示当前步与「下一步」按钮，可直接完成下一步动作。
  - 进入作用域后，单击直接子节点选中，双击容器逐层进入；顶部「返回上级 / 退出编辑」。
  - 进入后舞台顶部显示「嵌套容器编辑区域」，其中「当前作用域」表示当前所处的单元格/容器层级。
  - 非空单元格的图层行可双击进入，也可点行内「编辑」按钮；空单元格不新增图层节点，从属性台或右键菜单进入；锁定/合并格禁用并解释。
  - 属性台可编辑直接子节点的 `left/top/width/height`（`mm`），`0` 显示为继承；锁定节点输入禁用。
  - 键盘：舞台子节点 `Enter/Space` 激活；菜单 `↑/↓/Home/End/Enter/Esc`；`Esc` 逐级返回；`Delete` 删除；`Ctrl/Cmd+Z`、`Ctrl/Cmd+Shift+Z` 撤销/重做。
  - 「重置原型」恢复初始数据并保留当前方案。
- 原型为浅色主题，仅用于交互与信息架构评审；视觉细节以真实设计器令牌为准。
