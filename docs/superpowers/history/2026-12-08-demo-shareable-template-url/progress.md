# SDD ledger — plan: docs/superpowers/history/2026-12-08-demo-shareable-template-url/2026-12-08-demo-shareable-template-url-plan.md

Setup: Ruling: 直接在 master 实施，不建 git worktree — 仓库 AGENTS.md 规定默认在 master 直接开发，用户已批准实施 — 若需并行分支则需另开工作区。
Pre-flight: Task1 produces sampleIdFromPath/buildSampleUrl/syncSampleUrl → Task2 同步同一文件、Task3-6 全部消费；签名一致，无冲突。
Task 1: complete (commits b9ec730..b4df6f5, tests: node --test demos/apps/vue3/src/sample-url.test.mjs → ℹ duration_ms 123.054911)
Task 2: complete (commits b4df6f5..7c1df5f, tests: npm run samples:demos → ✓ 四份 src/sample-url.js 同 MD5：d32739a0)
Task 3: Ruling: 入口生成脚本以真实构建产物验证（22→23 个入口、canvas-chart 缺失被修正），未单测 — 计划未要求且脚本是 I/O 薄封装 — 若脚本语义改动，靠各宿主构建 smoke 兜底。
Task 3: complete (commits 7c1df5f..a96598d, tests: npm run build --prefix demos/apps/vue3 → [gen-sample-entries] 23 个入口已写入 /Users/worm/worm-print-platform/demos/apps/vue3/dist)
Task 4: complete (commits a96598d..989be9e, tests: npm run build --prefix demos/apps/vue2 → [gen-sample-entries] 23 个入口已写入 /Users/worm/worm-print-platform/demos/apps/vue2/dist)
Task 5: complete (commits 989be9e..9317d02, tests: npm run build --prefix demos/apps/react → [gen-sample-entries] 23 个入口已写入 /Users/worm/worm-print-platform/demos/apps/react/dist)
Task 6: Ruling: jquery 的 BASE_URL 改为在地址命中示例 id 时回退上一级宿主目录，dev 回退入口把 "./" 重写为 "/" — 计划只写了 Pages 侧 "../" 重写，漏了宿主基址与 dev 相对路径 — 若漏改，分享地址下图片与脚本全部 404。
Task 6: complete (commits 9317d02..adbb11b, tests: npm run sync --prefix demos/apps/jquery → [sync] node_modules/jquery/dist/jquery.min.js → public/vendor/jquery.min.js)
Task 7: complete (commits adbb11b..807e39a, tests: node demos/scripts/gen-sample-entries.mjs demos/apps/jquery demos/apps/jquery/index.html /tmp/site-jquery --rewrite-relative → [gen-sample-entries] 23 个入口已写入 /tmp/site-jquery)
Review: Ruling: 评审后改了三处并单独提交 5d716f4 — (1) syncSampleUrl 改显式宿主基址（import.meta.env.BASE_URL / import.meta.url），无效 id 不再越拼越深；(2) pinDocumentBase 钉 <base>，修模板相对图片在设计画布 404；(3) jquery dev server 对无扩展名缺尾斜杠补 302。前两处是计划漏项，第三处对齐 review focus「带/不带尾斜杠都要命中」。
Verify: 静态服务器（无 SPA 回退）四宿主 /purchase-receipt/ 均 200 且零失败请求；切换示例地址同步、history.length 不变、查询串保留；jquery dev /unknown-id/ 收敛到 /purchase-receipt/；根路径行为不变。命令：node --test（7 绿）、npm run samples:demos（四份同 MD5 996b7b3d→后续 996b…/edcce327 最终一致）、四宿主 build。
Verify: demos/scripts/verify-demo.mjs http://localhost:9331/ → 58/59，唯一失败「筛选页签=5 个」为存量漂移（demo 已有 字体 分组，断言仍按 5 计），与本次改动无关，未改。
