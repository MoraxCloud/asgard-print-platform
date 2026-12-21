# 分页验收矩阵

分页是本仓最容易「用例全绿、出纸错误」的模块：布局数据、DOM 几何、纸张实物三层都可能出问题，且三层各自有独立的测试入口。

## 1. 命令与覆盖边界

```bash
npm run test:pagination                      # root：core build + core 分页 9 文件 + render 6 集成文件
npm test -w @worm-print-platform/core        # core 全量（120 文件级）
npm run test:pagination -w @worm-print-platform/render   # 只跑 render 集成
```

`test:pagination` 的边界必须记住：

- core 侧只跑 `pagination-engine*.test.ts`、`pagination-rotation.test.ts`、`table-merge-pagination.test.ts`、`dynamic-layout.test.ts`、`html-generator*.test.ts`、`render/__tests__/flow-list-pagination.spec.ts`。
- render 侧只跑 `table-tail-position.intergration`、`flow-list-dynamic`、`repeat-on-every-page`、`subtotal`、`continuous`、`multipage` 六个集成文件。
- **不含 core 全量**：改 `packages/core/src/print/*`（模板合并、字体声明去重等）不在此守护范围，必须另跑 core 全量。

## 2. 改动 → 必跑映射

| 改动 | 必跑 | 额外判据 |
| --- | --- | --- |
| 表尾/签名等尾元素落位、末片行组回退 | `test:pagination` + core 全量 | 断言 `renderTop` 绝对值并注明推导式 |
| 表格切片、行高分配、`pageLayouts` 注入 | `test:pagination` | core 布局数据 + render DOM 几何双证 |
| 重复表头 / `repeatOnEveryPage` | `test:pagination` | 重复表头占位会压缩末片实底，必须连带验尾元素 |
| 表脚、小计、合计 | `test:pagination` | 表脚不得被当成可选尾元素 |
| 连续纸、多页模板 | `test:pagination` | 页间偏移、多页模板各自 `designOffsetTop` 不串 |
| 合并单元格 | `test:pagination` | `table-merge-pagination` 全绿 |
| 旋转元素 | `test:pagination` | 旋转后 `renderTop` 语义仍为轴对齐包围盒 |
| 动态列表 / 流式布局 | `test:pagination` | 元素被拆到多片时每片都要落位 |

任一改动命中多行时取并集，不要只跑最贴近的那一行。

## 3. 断言强度规则

### 3.1 尾元素落位必须断言推导值

贴合实底后的位置不是设计值，公式为：

```
末片实底 = 重复表头高 + 该片行高之和
设计间隙 = (合计页上偏移 + 设计底边) − 设计实底
renderTop = 设计间隙 + 末片实底
```

本次真实数值：重复表头 8 + 1 行 × 10 = 18；`100.21 − 56 = 44.21`；`renderTop = 44.21 + 18 = 62.21`。

断言写成：

```ts
expect(placement.renderTop).toBeCloseTo(62.21, 1);
// 62.21 = 设计间隙 44.21（100.21 − 56）+ 末片实底 18（重复表头 8 + 1 行 10）
```

反例（等于永远绿）：`expect(placement).toMatchObject({ renderTop: SIGN_TOP })` —— 把设计值当期望值，行为一改就失效却不会红。

### 3.2 只对横向相交的尾元素贴合

尾元素贴合实底前必须判定「与锚点横向相交」。缺这一步会把异列页底元素（如右列签名）一起拉到左列实底位置。

### 3.3 布局数据与 DOM 几何分开断言

- core 单测断言 `prepared.pageLayouts` / `placement.renderTop`：证明**算对**。
- render 集成断言真实 Chromium 的 `getBoundingClientRect`：证明**画对**。两者数值不一致时优先怀疑 `@page` 边距、打印样式、字体高度差。

### 3.4 页高不要硬编码

断言用 `pageLayouts` 推导出的数值或 `toBeCloseTo`，不要写死 `1122.5` 之类与 DPI 强耦合的常量。

## 4. 已知坑（本次会话实证）

1. **设计底边 ≠ 末片实底**：设计底 56mm、末片只有 1 行时实底 18mm，按设计 top 落位必然留 38.21mm 空白。修复靠 `anchorRenderedBottom` 记录末片实底。
2. **尾元素贴合与行组回退共用 `anchorTailIds`**：改落位会影响末片行组整体回退，必须跑 edge / 2d / rotation / table-merge 全组。
3. **重复表头会压缩实底**：新增重复表头高度后，尾元素断言数值要同步重算，否则会悄悄回退。
4. **`test:pagination` 绿但 core 红**：曾出现 `mergeFontDeclarations` 的 `toBe` 引用断言失败，只有 core 全量才暴露。
5. **升格为「全量」的误判**：单文件绿不等于组绿；只跑 `pagination-engine.test.ts` 会漏掉 2d/rotation/merge 分支。

## 5. 新增分页用例的写法

1. 先构造最小布局数据（页面、行组、尾元素 top），在 core 层断言 `renderTop`，注释写推导式。
2. 需要几何结论的，在 render 集成里复用同一份模板，断言 DOM 位置。
3. 用例名写清场景与期望（`尾元素贴合末片实底而非设计底边`），不要 `it('works')`。
4. 若改动改变已有行为，原有用例的期望值必须显式更新并在提交信息里说明，不允许用 `toMatchObject` 放宽掩盖。
