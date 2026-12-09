# 全量验收技能（worm-print-acceptance）设计

日期：2026-12-09
触发来源：会话中服务端渲染字体不生效、续页尾元素落位、PR 合并三条链路的实际踩坑。

## 意图

把散落在 `AGENTS.md` 验收清单、各包 npm scripts、本次会话口头结论里的验收知识，收敛成一份可被代理直接加载并执行的技能：**改完一处，知道该跑什么、跑成什么样才算过、没跑过怎么判定、失败先查哪一层**。分页只是其中一个专项，不是全部。

## 目标

1. 按改动面给出**必跑矩阵**（命令 + 判据 + 证据），避免"跑了一个绿的就交差"。
2. 给出**断言强度规则**：区分有效验收与假绿（只断言存在性、只断言设计值、只看页面肉眼效果）。
3. 沉淀**症状 → 排查路径**索引，覆盖分页留白、字体回退、字节级异常、交付推送失败。
4. 记录本次会话踩坑的现象、根因、正确判据，供后续复用而非重蹈。

## 非目标

- 不新增 npm scripts、不新增依赖、不改任何产品代码。
- 不覆盖视觉回归截图基线（仓库尚无基线，列为后续独立议题）。
- 不替代既有规范技能（单位、TS、Vue3、Web Component、架构）；本技能只管"怎么验"。
- 不覆盖发版流程细节（已有 `releasing-official-version`）。

## 约束

- 中文书写，UTF-8 无 BOM，单次写入 < 500 行。
- 技能真源与既有开发规范技能同位置：`.agents/skills/worm-print-acceptance/`（`skills/` 目录只收用户分发技能，本技能不进去）。
- 命令必须与仓库现有 scripts 逐字一致，不杜撰。
- 判据要么是可执行命令的输出，要么是可复现的数值推导，禁止"看起来对"。

## 方案（已与用户确认形态）

用户选择"全量验收技能，分页只是其中一个"，因此采用**单技能 + 分域 references**，而不是只写分页专项，也不是可执行脚本包：

- 备选 A：单分页技能 —— 覆盖窄，本次字体/交付踩坑无处安放，淘汰。
- 备选 B：全量验收 + 分域 references（**采用**）——主文件薄，专项下沉 reference，按需加载。
- 备选 C：技能 + 可执行脚本 —— 脚本需长期维护且无法判断断言强度，淘汰。

## 结构

```
.agents/skills/worm-print-acceptance/
  SKILL.md                     # 主文件：原则、改动面矩阵、验收五步、假绿清单
  references/
    pagination.md              # 分页专项：矩阵、断言公式、已知坑
    render-service.md          # 服务端渲染与字体：CORS、内联、字节校验、降级
    delivery.md                # 构建与交付：双远端、PR 来源、合并方式、rebase 接续
    troubleshooting.md         # 症状索引 → 分层排查路径
```

### SKILL.md 内容

1. 核心原则：验收是证据不是声明；断言强度优先于用例数量；先复现再修。
2. 改动面 → 必跑矩阵（表格）：

| 改动面 | 必跑 | 判据 |
| --- | --- | --- |
| `packages/core/src/render/pagination-engine.ts` 或任何分页行为 | `npm run test:pagination` + `npm test -w @worm-print-platform/core` | 两组全绿，且分页用例含几何数值断言 |
| `packages/core` 其他模块 | `npm test -w @worm-print-platform/core` | 全绿 + `i18n:check` 通过 |
| `services/render` | `npm test -w @worm-print-platform/render` + `npx tsc --noEmit` | 全绿；字体相关需 PDF 字节级校验 |
| `packages/canvas` / 设计器 | 对应 workspace 测试 + 手工交互验收 | 无回归 |
| `marketplace/plugins/*` | 对应插件 `npm test -w <包名>` + 构建 | 全绿，dist 与 src 一致 |
| 仅文档/技能 | 链接核验 + 相关 workspace 不回归 | 无坏链 |

3. 验收五步：选矩阵 → 跑命令 → 断言强度自检 → 证据留存 → 失败分层排查。
4. 假绿清单（本次真实出现）：只断言 section 存在、只断言设计 top、只肉眼看页面、只跑 `test:pagination` 漏 core 全量、字体"看起来加载了"但 PDF 未内嵌。

### references/pagination.md 要点

- 矩阵：表尾/签名落位、重复表头、repeatOnEveryPage、表脚与小计、连续纸、多页模板、合并单元格、旋转、动态列表。
- 断言公式：贴合实底场景必须写清推导，如 `renderTop = 设计间隙 44.21 + 末片实底 18 = 62.21`，用 `toBeCloseTo(x, 1)`。
- 已知坑：
  1. 设计底边 ≠ 末片实底（设计底 56、实底 18、差 38.21 → 空白）。
  2. 仅对**横向相交**尾元素贴合实底，否则异列页底签名被拉走。
  3. 尾元素落位与末片行组回退共用 `anchorTailIds`，改一处必须跑 edge/2d/rotation/table-merge 全组。
  4. 布局数据错误跑 core 单测；DOM 几何错误必须跑 render integration（真实 Chromium）。

### references/render-service.md 要点

- `page.setContent` 文档 origin 为 `null`：绝对字体地址即跨源，字体站不回 `Access-Control-Allow-Origin` 会被 Chromium 拦截，且 `fonts.load` 失败被静默吞掉。
- 判据止损于字节：解压 PDF 流后查 `/FontName`、`/FontFile2`；只有看到目标字体名才算通过。
- 相对字体路径在 about:blank 下无法解析，需 `fontBaseUrl`/`baseUrl`。
- 降级路径必须测：字体地址不可达 → HTTP 200 + 告警 + 回退，而不是 500。

### references/delivery.md 要点

- 推送前确认远端：`gh api repos/<owner>/<repo>/git/ref/heads/master`；GitHub 443 抖动以 `gh` 为准。
- PR 来源可能是 fork：合并前查 `head.repo`，无写权限时不要往上游同名分支盲推。
- Gitee 合并选 merge commit；本地接续用 `git rebase --onto master <prHead>`，squash 会制造大面积冲突。
- `git add` 带不存在路径会整体失败且无提示：add 后必须 `git status` 复核。

### references/troubleshooting.md 要点

症状索引表：出图字体不对 / 分页尾部留白 / 用例绿但页面错 / 服务端 PDF 与浏览器不一致 / 推送被拒，每条给三层排查顺序（先复现 → 再分层定位 → 最后最小样本）。

## 登记

- `.agents/skills/worm-print-acceptance/`（真源，随仓库入库）。
- `AGENTS.md`「验收清单」追加一行：验收前加载 `worm-print-acceptance`。

## 验收本标准（怎么写才算完成）

1. 技能内每条命令都能在仓库直接执行成功或给出预期失败原因。
2. 矩阵覆盖本次会话三类实际故障，且每条判据可执行。
3. 假绿清单与 references 里的坑都能追溯到本次会话的具体现象。
4. 提交后 `git status` 干净，双远端同步。
