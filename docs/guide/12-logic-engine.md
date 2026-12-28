# 逻辑引擎

## 前置条件

准备一个文本元素和两条打印数据，分别将 `amount` 设为数字 -30 和 100。设计器预览使用宿主传入的首条设计数据。

## 配置

选中文本，切换到属性台「规则」页签。在「按场景添加规则」中选择「负数标红」，检查字段是否为 `amount`。编辑器会填入「小于 0」和红色文字。选择「自定义」可以逐项设置条件和动作。

| 使用场景 | 预设示例 | 可调整的默认值 |
| --- | --- | --- |
| 文本和文本单元格 | 负数标红、超过阈值加粗、空值显示破折号 | 默认阈值为 0，可更换颜色、字重或占位内容 |
| 状态提示 | 按状态突出底色 | 使用示例中的状态值，底色为浅黄色 |
| 数据行 | 明细行隔行底色、最后一行加粗 | 从第 2 条记录开始隔行着色，行序按原始明细计算 |
| 复选框 | 按布尔字段勾选 | 字段为真时勾选，未命中时保留原设置 |
| 图片及普通元素 | 字段为空时隐藏、条件成立时半透明 | 透明度默认 0.5，可调范围为 0 到 1 |
| 页眉、页脚、固定或重复元素 | 仅首页显示、仅末页显示 | 分页后判断，其他页隐藏 |

预设选项随元素类型、绑定字段、示例数据和宿主字段声明变化。预设只在添加时填入，切换示例数据不会重写已保存的条件。缺少实际字段时，使用占位字段的新规则默认停用，请填写实际字段再启用。

- 勾选规则标题可启用或停用规则。上下箭头调整执行顺序。示例命中标签表示当前条件的独立判断结果，实际输出还受规则顺序和「命中即停」影响。
- 「属于列表」和「不属于列表」支持中英文逗号分隔。已声明为字符串的编号会保留前导零。选择「为空」或「非空」时无需比较值。
- 改变目标属性会按新属性类型填入默认值。点击动作旁的 `fx` 可在固定值和表达式之间切换。切回固定值时使用当前示例的求值结果，求值失败时使用默认值。
- 元素与表格规则统一在属性台「规则」页签编辑，页签顶部显示当前作用对象。在表格中先选中整表，再按需要选择单元格或整行：未选单元格时作用于整表 `options.rules`；选中单格（合并格按主格）作用于该格 `cell.rules`；选中覆盖该行全部列的多格选区即整行选区，作用于 `tableRows[i].rules`。跨行跨列的其他多选、网格行以及无法唯一确定目标时，「规则」页签显示空态，不提供可写编辑器。

也可将以下配置写入模板元素的 `options`。设计器已隐藏 `dynamic` 属性表达式与 `fx` 入口，新建或升级模板一律改用 `rules`：始终生效的属性映射写 `"when": "true"`，`set` 中以 `=` 开头的值按表达式求值。存量模板的 `dynamic` 表达式仍先执行，随后按数组顺序应用同一阶段的 `rules`，同一属性以后写入的值为准。

```json
{
  "rules": [
    { "when": "true", "set": { "fontSize": "=amount < 0 ? 14 : 12" } },
    {
      "when": { "field": "amount", "op": "lt", "value": 0 },
      "set": { "color": "#dc2626", "fontWeight": "bold" },
      "stopOnMatch": true
    }
  ]
}
```

- `when` 接受表达式、字段条件或含 `logic`、`conditions` 和可选 `not` 的条件组。组合方式为 `and` 或 `or`。命中 `stopOnMatch` 时停止后续规则。
- `set` 默认写入字面值。字符串以 `=` 开头时，后面的内容按表达式求值。表达式支持 `CASE`、`IN`、`CONTAINS` 和受限的 `MATCH`，不能执行 JavaScript。匹配模式最多 64 个字符，输入最多 1024 个字符，不支持分组、分支、反向引用、花括号和多个可变重复段。
- 表格数据行和单元格将 `rules` 写在相应的行或格对象上。行上下文有从零开始的 `$rowIndex`、`$rowCount`、`$isFirst` 和 `$isLast`。隐藏数据行会排除对应的汇总记录。隐藏单元格只清空内容和子元素，保留格框与行数据。
- 页眉、页脚、固定或每页重复的元素可设置 `printOn`，例如 `lastPage`。涉及 `pageIndex` 或 `totalPages` 的条件在分页后处理，不能改变正文几何或隐藏流式正文。多页模板可用每个页面的 `dynamic.visible` 选择参与分页的模板页。

## 运算符与边界语义

结构化条件支持以下 13 个运算符：

| 运算符 | 含义 | 边界语义 |
| --- | --- | --- |
| `eq` / `neq` | 等于 / 不等于 | 原始值按宽松类型比较（如 `1` 与 `"1"` 相等）；对象与数组采用递归结构比较（深度上限 16），`neq` 与 `eq` 严格互补 |
| `gt` / `gte` / `lt` / `lte` | 大于 / 大于等于 / 小于 / 小于等于 | 按有限数值比较；任一侧为 `null`、`undefined` 或不可转为有限数（`NaN`）时四项均返回 `false` |
| `in` / `notIn` | 属于列表 / 不属于列表 | 比较值 `value` **必须为数组**（契约层拒绝非数组，运行期明确报错）；成员按 `eq` 语义匹配 |
| `contains` / `startsWith` / `endsWith` | 包含 / 开头为 / 结尾为 | 字符串子串匹配；比较值 `value` 为 `null`、`undefined` 或空字符串 `""` 时返回 `false` |
| `empty` / `notEmpty` | 为空 / 非空 | `null`、`undefined`、空白字符串（`trim() === ""`）或空数组 `[]` 视为空；数字 `0` 与布尔 `false` 视为非空 |

补充说明：
- **缺失字段差异**：结构化条件遇到未定义字段时安全求值为 `undefined`（除 `empty`/`neq` 外通常为 `false`）；表达式条件（如 `=missingField > 0`）引用不存在字段时会在诊断 `_dynamicDiagnostics` 中报告错误。
- **空条件组差异**：模板契约（`@worm-print-platform/contract`）要求条件组 `conditions` 至少包含 1 项；直接调用核心引擎且传入空 `conditions` 时，遵循逻辑真空真值（`and` 为 `true`、`or` 为 `false`）。

## 常用目标属性与单位

模板模型与规则输出严格采用 **`mm`（几何与间距）** 与 **`pt`（字号与线宽）**，禁止写入 `px`。

| 分类 | 目标属性 | 单位 / 取值范围 |
| --- | --- | --- |
| 可见性与内容 | `visible`、`checked` | 布尔值（表格行/格支持 `"true"`/`"false"` 字符串归一，拒绝其他任意字符串） |
| 文本内容与图片 | `content`、`src` | 字符串（`src` 仅允许安全 URL / data:image，拦截 `javascript:` 等危险协议） |
| 颜色与样式 | `color`、`backgroundColor`、`borderColor` | 合法 CSS 颜色（hex / rgb / rgba / hsl / 命名色 / `transparent` / `var(--token)`） |
| 字体与字重 | `fontSize`、`lineHeight`、`fontWeight`、`fontStyle`、`textDecoration` | `fontSize` 为 `pt`（`> 0`）；`fontWeight` 支持 `normal`、`bold` 或 `100`~`900` 数值 |
| 几何与透明度 | `width`、`height`、`borderRadius`、`opacity` | 宽高与圆角为 `mm`；`opacity` 为 `0`~`1` 无量纲数值 |
| 边框与分页 | `borders.<side>.width/color/style`、`pagination.*` | 边框线宽为 `pt`；仅改单边颜色时自动补齐默认线宽与实线样式 |

## 作用域与目标属性矩阵

| 作用域 | 配置位置 | 常见可写属性 |
| --- | --- | --- |
| 文本 / 长文本 | `element.options.rules` | `visible`、`content`、`color`、`backgroundColor`、`fontSize`、`fontWeight`、`fontStyle`、`textDecoration`、`opacity`、`borders.*` |
| 表格整体 | `table.options.rules` | `visible`、`width`（自定义预设默认保持 `visible: true`，避免误隐藏整表） |
| 表格数据行 | `tableRows[i].rules` | `visible`（隐藏行同步排除出汇总聚合）、`backgroundColor`、`color`、`fontWeight`、`fontSize`、`height` |
| 表格单元格 | `cell.rules` | `visible`（仅清空格内文本与子元素，保留格框与行数据）、`content`、`color`、`backgroundColor`、`fontSize`、`fontWeight`、`borders.*` |
| 复选框 | `checkboxLabel.options.rules` | `visible`、`checked`、`color`、`backgroundColor`、`fontSize`、`fontWeight` |
| 图片 / 形状 | `element.options.rules` | `visible`、`src`（仅图片）、`opacity`、`backgroundColor`、`borderRadius`、`borders.*` |
| 页眉 / 页脚 / 固定 / 重复元素 | `element.options.rules` / `printOn` | 支持引用 `pageIndex` / `totalPages`；阶段二仅应用纯视觉属性及非正文流式区域显隐 |

## 端到端最小可运行示例

下面演示直接调用核心引擎完成「数据绑定 → 分页 → HTML 生成」的最小闭环：

```ts
import { bindData, paginate, generateHtml } from '@worm-print-platform/core'

const template = {
  id: 'demo-logic',
  name: '逻辑引擎最小示例',
  page: { width: 210, height: 297, marginTop: 10, marginRight: 10, marginBottom: 10, marginLeft: 10 },
  elements: [
    {
      id: 'txt-amount',
      type: 'text',
      left: 10,
      top: 10,
      width: 60,
      height: 10,
      options: {
        field: 'amount',
        fontSize: 12,
        rules: [
          {
            id: 'neg-red',
            when: { field: 'amount', op: 'lt', value: 0 },
            set: { color: '#dc2626', fontWeight: 700 },
          },
        ],
      },
    },
  ],
}

const bound = bindData(template as any, { amount: -30 })
const pages = paginate(bound, {})
const html = generateHtml(pages, bound)
// 可通过 bound._dynamicDiagnostics 检查规则与表达式诊断
```

## 验证

保存并重新载入模板。用两条数据分别预览，只使用「负数标红」预设时，负数应为红色、正数保留原色。使用上面的 JSON 时，负数还应为粗体、14 pt，正数为 12 pt。再把规则放到表格的数据行上，将动作改成隐藏负数行，汇总应为 100。若只隐藏负数所在的单元格，汇总应为 70。

## 排错

检查字段类型和作用域。单元素最多 50 条规则，条件树最多 5 层，表达式语法树最多 32 层。调用核心绑定接口时，可查看绑定结果的 `_dynamicDiagnostics` 了解无效目标和表达式错误。直接调用分页引擎 `paginate` 时，若表格测量项未提供 `measuredRowHeights` 或长度短于渲染行，缺失行自动按设计行高（`row.height` / `options.rowHeight` / 缺省 `8mm`）兜底切片。
