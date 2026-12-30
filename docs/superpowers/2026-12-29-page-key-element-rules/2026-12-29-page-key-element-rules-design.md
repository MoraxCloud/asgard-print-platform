# 页面级关键元素显隐规则设计（Gitee Issue IL6DW0）

## 目标

- 页面缺少关键元素值（字段为空）时整页不出纸、不残留空白页；有值时正常出纸。
- 支持单页模板、多页面固定页模板与流式分页产生的动态物理页。
- 设计器可在规则页签配置页面关键元素、组合语义，实时预览并写回模板 JSON，无需手改 JSON。
- 全隐藏时抛业务错误 `NO_PRINTABLE_PAGE`，批量打印中跳过无可见页的份，全部无页才抛错。
- 浏览器预览、`render` 服务端、`client` 客户端共享 `core` 的同构求值与错误码，禁止 `eval` / `new Function`。
- 无页面级规则的存量模板行为完全不变；仅元素级隐藏（`options.dynamic.visible='false'`）保持既有空白页语义。

## 数据契约

沿用现有页面级字段（单页写回模板顶层，多页写回 `pages[i]`）：

```json
{
  "visible": true,
  "dynamic": { "visible": "urgent && amount > 0" },
  "rules": [
    {
      "id": "page-key-elements",
      "name": "关键元素缺失隐藏页面",
      "enabled": true,
      "when": {
        "logic": "and",
        "conditions": [
          { "field": "prescNo", "op": "empty" },
          { "field": "patientName", "op": "empty" }
        ]
      },
      "set": { "visible": false },
      "stopOnMatch": false
    }
  ]
}
```

- 「全部缺失」→ `logic: 'and'`；「任一缺失」→ `logic: 'or'`；叶子条件均为 `{ field, op: 'empty' }`。
- 页面规则目标键限定 `visible`、`pageBackground`、`watermark.color`、`watermark.text`、`watermark.visible`、`watermark.opacity`（契约层校验）。
- 页面可见性求值顺序：`page.visible !== false` → `dynamic.visible` → `rules` 按序合并 `visible` 补丁，支持 `enabled: false` 跳过与 `stopOnMatch` 短路。
- 规则/表达式错误收集到 `_dynamicDiagnostics`（`code: 'DYNAMIC_EVAL_FAILED'`），不使渲染崩溃，保留当前可见性。

## 求值：两阶段 + 物理页过滤

1. **第一阶段（不依赖页码）**：对页面模板检测是否存在页码依赖（`dynamic.visible` 表达式引用 `pageIndex`/`totalPages`，或启用规则 `ruleReferencesPageNumbers` 为真）。
   - 无页码依赖：直接以业务数据求值，隐藏的页面模板跳过测量/分页。
   - 有页码依赖：保留为候选页，进入第二阶段。
2. **第二阶段（依赖页码）**：对候选物理页以 1 基 `pageIndex` + 候选页总数 `totalPages` 为上下文完整求值；移除隐藏物理页后重排 `pageIndex`，不再二次迭代（避免振荡）。
3. **物理页重排与切片**：过滤作用于 `PageLayout[]`。移除隐藏页后按最终可见页重新编号 `pageIndex`；表格/`flowList` 不重新分页，隐藏页丢弃自身切片，其余页保留原切片与 `repeatHeader`。页眉页脚与页码/总页数只按最终可见页输出。
4. **单模板路径**：`prepareSingleWithSession` 在分页后过滤物理页；无可见页返回零页，单份/拼版单份抛 `PrintFailure('NO_PRINTABLE_PAGE')`。连续纸探针与最终 HTML 只在可见页上执行。
5. **多页面模板**：`boundPages`、`layoutsPerPage`、`codeRenderers`、`renderersPerPage` 始终与全部原始页面模板一一对齐；隐藏模板保留绑定信息与空 layouts。`composeMultiPageDocument` 跳过空 layouts，`mt-i` CSS 仍按全部模板输出，份内 `pageOffset`/`totalPages`/`pagePaperMm` 只按可见页累计。
6. **批量与拼版**：批量跳过零页份，保留有效份；全部为零抛 `NO_PRINTABLE_PAGE`；`copies`、`copyPaperMm`、`pageCount` 以实际输出为准；拼版跳过零页份后仍校验每份恰好 1 页。批量/多页 catch 保留 `PrintFailure` 错误码，消息补 `第 N 份渲染失败`。

## 错误与三端映射

- `PrintFailureCode` 新增 `NO_PRINTABLE_PAGE`；统一文案键 `service.noPrintablePage`（三语同步并生成 `locale-keys.json`）。
- 浏览器预览：`prepareDocument` / `renderPdf` 直接抛出 `PrintFailure`，宿主可读 `code`。
- `services/render`：抽取纯错误映射，`NO_PRINTABLE_PAGE` → HTTP 422 `{ code: 'NO_PRINTABLE_PAGE', message }`；其余保持 500。
- `client`：`ServerErrorCode` 增加 `NO_PRINTABLE_PAGE`；`print-engine` 将 core 抛出的该错误转为 `ProtocolFailure('NO_PRINTABLE_PAGE', message)` 并写入历史 `outcome: 'failed'`、`errorCode: 'NO_PRINTABLE_PAGE'`；MCP 渲染/图片工具错误文案补该码。

## 设计器 UI

- 「规则」页签的页面规则分组顶部新增「关键元素」区块：页面选择（多页）、关键元素/字段多选、缺失判定模式（全部缺失/任一缺失）、示例数据实时预览（命中隐藏 / 保留 / 无示例 / 未选字段）、生成规则 JSON 预览、写入按钮与撤销入口。
- 关键元素候选：从当前页面运行时元素池（含三区、嵌套容器、表格单元格）的纯 `{path}` 绑定（`formatter`/`src`/`checked`/`dataSource`）提取，过滤原型链与系统字段，合并宿主业务字段与示例数据字段。
- 规则 id 固定 `page-key-elements`；再次写入只替换该 id 的规则，不覆盖手工规则。
- 草稿状态存放于 `ShellState`（按当前 `pageIndex` 初始化）；页面切换通过 `store.switchPage(i)`，写回通过 `store.updateTemplateData({ rules })`（多页即当前页 `pages[i].rules`），支持 `store.undo()`。
- 页面规则默认目标在单页与多页均开放 `visible` 与 `hidePage` 预设。

## 契约与技能校验

- `packages/contract` 显式声明页面 `visible`/`dynamic`/`rules` schema，页面规则目标限页面白名单，并保留原型链/类型/范围安全校验。
- `skills/worm-print/scripts/template/validate_template.py` 补充页面规则结构/目标校验，并同步 `.agents/skills` 镜像。

## 测试矩阵

- core 纯函数：静态/动态/规则可见性、`and`/`or`、`empty`、页码依赖检测、两阶段重排、`stopOnMatch`、错误诊断不崩溃、原型链拦截。
- core 管线：单模板隐藏无空白、全隐藏抛 `NO_PRINTABLE_PAGE`、`renderPdf` 同规则、多页模板隐藏页无残留/页码正确/空 layouts 对齐、固定页与流式分页物理页过滤、表格续页切片保留、页眉页脚只随可见页、批量跳过零页份与全零抛错、拼版跳过零页份、无页面规则 HTML 不变、仅元素全隐保留空白页。
- 设计器：候选字段提取、组合规则生成/解析、单页开放 `visible`/`hidePage`、关键元素 UI 实时预览、写回/撤销/不覆盖手工规则、多页只写当前页。
- contract / validate 脚本 / render 错误映射 / client 映射 / MCP 文案：新错误码与页面规则校验。
