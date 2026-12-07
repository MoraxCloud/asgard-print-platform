# 离线字体方案协作 ledger

| task | role | agent | model | transport | dispatch | state | verdict | skills_ok | rework | branch | report | review | 备注 |
|------|------|-------|-------|-----------|----------|-------|---------|-----------|--------|--------|--------|--------|------|
| D1 | render-core-expert | codex | config | orca | ctx_dc618fea5ecb | done | - | yes | 0 | current | reports/D1.md | - | 推荐 B（宿主/模板声明的离线字体白名单）；base_sha e56edbf |
| D2 | designer-ui-expert | claude | default | orca | ctx_9af09a546eef | done | - | yes | 0 | current | reports/D2.md | - | 推荐 B（catalog-only）并补空态；不加 fontMode；base_sha e56edbf |
| D3 | template-contract-expert | codex | config | orca | ctx_801eac843ce2 | done | - | yes | 0 | current | reports/D3.md | - | 采用 B 受控兼容版；print-template-json 自 ~/.agents/skills 加载 |
| T1 | implementer | pi | default | cli | ctx_26c71f99937d | done | PASS | yes | 0 | impl@9b7b9d7 | reports/T1.md | - | catalog-only 字体下拉 + 空态 + i18n；主 Agent 复跑 547 tests/i18n/typecheck 全绿 |
| T2 | implementer | pi | default | cli | ctx_22a8f3d5599b | done | PASS | yes | 0 | impl@eb711bb | reports/T2.md | - | 模板字体 effective fonts 回退；主 Agent 复跑 553 tests 全绿 |
| T3 | implementer | pi | default | cli | ctx_5fade58be934 | done | PASS | yes | 0 | impl@d0b04e5 | reports/T3.md | - | 文档与示例口径同步；主 Agent 复跑 553 tests 全绿；新增 T4 修正 MCP 技能文档 |
| T4 | implementer | pi | default | cli | ctx_0ac6c7411ddf | done | PASS | yes | 0 | impl@7ab91da | reports/T4.md | - | MCP 技能「手工输入族名」改为 catalog-only；两份副本同步；base_sha d0b04e5；主 Agent 已 grep 确认旧表述清零 |
| R1 | code-reviewer | codex | config | orca | ctx_6341b15e26c6 | done | BLOCK | - | 0 | impl | - | reviews/R1.md | 盲审 eafbf7a..7ab91da；两项阻塞：页面删除字体未重注、格式刷传播未声明字体 |
| T5 | implementer | pi | default | cli | ctx_8be190f5ccd6 | done | PASS | yes | 1 | impl@401f6d7 | reports/T5.md | - | R1 两项 BLOCK 已修；主 Agent 复跑 562 tests 全绿；base_sha 7ab91da |
| R2 | code-reviewer | codex | config | orca | ctx_dafd2a6b3ca8 | done | PASS | - | 0 | impl | - | reviews/R2.md | 盲审 eafbf7a..401f6d7；R1 两项已修；主 Agent 复跑 562 tests + 全量 build 通过 |
