# 第 2 轮 PDCA · 核心链路 TDD 闭环（复核加固）

- 路径 B：现有实现已完整（8 步实施均在 `65827a7` 落地），本轮以测试矩阵复核为主，只补盲区。

## P（Plan）

按提示词 B.8 测试矩阵逐包核对 core / contract / canvas / i18n / OFD 现有覆盖。

## D（Do）· 测试矩阵复核结论

| 面 | 覆盖情况 | 处理 |
| --- | --- | --- |
| core 默认值/真值表/落纸快照/边框/空判定/标签对齐/S<=0/表达式绑定 | `checkbox.test.ts`(33) + `checkbox-render.test.ts`(10) 全含 | 无需改 |
| contract `checked` 布尔/表达式/拒绝对象、mm/pt/enum | `checkbox.test.ts`(4) 全含 | 无需改 |
| canvas 素材卡/属性台分组/双击编辑/设计态显示/渲染器消费 core 纯函数 | `checkbox-element.spec.ts`(5) 含；`property-panel.ts:236` 为分组 UI（合规，非渲染主链特例） | 无需改 |
| i18n 三语 parity | `gen-locale-keys --check` 853 键通过 | 无需改 |
| OFD 纯方框/复合模式方框+勾断言 | `export-ofd.spec.ts:215,235` 含 | 无需改 |
| **`checked` 的 dynamic 逐行驱动** | **盲区**：`dynamic-rules.business.test.ts` 白名单表与用例均未含 `checked`/`checkboxLabel` | **补测** |

补测动作（第 1 轮探针 6 升级为正式测试）：
- `packages/core/src/render/dynamic-rules.business.test.ts`：
  - `expectedRenderKeys` 增 `'checked'`
  - 新增用例「checkboxLabel 的 checked 可被 dynamic 规则逐行驱动」
- 该用例先以临时探针验证转绿，再固化进正式测试文件；未改任何产品实现代码。

## C（Check）· 公共闸门（输出见 `evidence/gates.log`）

| 命令 | 结果 |
| --- | --- |
| `npm test -w @worm-print-platform/core` | 122 文件 / **1748** 例通过（基线 1747，+1 为本次补测） |
| `npm test -w @worm-print-platform/contract` | 12 文件 / 128 例通过 |
| `npm test -w @worm-print-platform/canvas` | 64 文件 / 583 例通过 |
| `npm run test -w @worm-print-platform/render` | 19 文件 / 89 例通过 |
| `npm test -w @worm-print-platform/client` | 33 文件 / 250 例通过 |
| `npm test -w @worm-print-platform/plugin-export-ofd` | 2 文件 / 28 例通过 |
| `npm run i18n:keys -w @worm-print-platform/core` | 853 键写入成功 |

全部退出 0。`npm run build` 于第 1 轮期间已跑通（exit 0）。本任务不触及分页，`test:pagination` 未跑。

## A（Act）

- 唯一缺口已补并转绿；无与 spec 偏差。
- 临时探针在补测固化后已从产品目录移除，归移动第 1 轮 evidence。
- **门槛达成**：7 项闸门全绿，无未解释偏差 → 可进入第 3 轮。
