# 离线字体方案协作 ledger

| task | role | agent | model | transport | dispatch | state | verdict | skills_ok | rework | branch | report | review | 备注 |
|------|------|-------|-------|-----------|----------|-------|---------|-----------|--------|--------|--------|--------|------|
| D1 | render-core-expert | codex | config | orca | ctx_dc618fea5ecb | done | - | yes | 0 | current | reports/D1.md | - | 推荐 B（宿主/模板声明的离线字体白名单）；base_sha e56edbf |
| D2 | designer-ui-expert | claude | default | orca | ctx_9af09a546eef | done | - | yes | 0 | current | reports/D2.md | - | 推荐 B（catalog-only）并补空态；不加 fontMode；base_sha e56edbf |
| D3 | template-contract-expert | codex | config | orca | ctx_801eac843ce2 | done | - | yes | 0 | current | reports/D3.md | - | 采用 B 受控兼容版；print-template-json 自 ~/.agents/skills 加载 |
| T1 | implementer | pi | default | cli | - | pending | - | - | 0 | impl | reports/T1.md | - | catalog-only 字体下拉 + 空态 + i18n |
| T2 | implementer | pi | default | cli | - | pending | - | - | 0 | impl | reports/T2.md | - | 模板字体作为候选回退 |
| T3 | implementer | pi | default | cli | - | pending | - | - | 0 | impl | reports/T3.md | - | 文档与示例口径同步 |
