只读任务：禁止修改/创建/删除任何文件；只输出结论与证据。

## 席位
- seat：architecture
- role：monorepo-architect
- phase：P2 方案对比

## 议题
不受当前 table/flowList 实现限制，评估采样登记表“每个样品两列一组、每行横排三组”的替代渲染模型。

## 已知上下文
- 用户目标：「样品编号的处理，这个是两列一组，横向填充」；样品是“耳标号/栏舍号 + 样品编号”。
- `docs/print-template-requirements/sample-registration-form.pdf`：40 个样品、每行 3 组、共 14 行，末行 2 组空白。
- `docs/print-template-requirements/sample-registration-form.md:17`；`docs/superpowers/history/2026-12-08-sampling-form-print/2026-12-08-sampling-form-print-design.md:80-110,137-144,174-179`。
- 候选：宿主预打包三组/行；扩展 flowList 复合项（一项内两列）；core 新增独立重复网格/记录流容器。不要把当前 table 的语义边界当作硬约束。
- 既有 `flowItemTemplate` 仍是提案；请读取 `.agents/skills/worm-print-platform-integration/SKILL.md`。

## 要回答的问题
1. 哪种模型最适合扁平样品数组、两列成组、每行三组、行优先填充？
2. 40 条末行留空及超过单页续页时，数据整形、测量、分页各由谁负责？
3. 推荐方案的包边界、复用价值、代价与失败模式；哪些已验证、哪些是推断？

## 输出契约
按 `references/seat-report.md` 四段输出，不超过 80 行；每项结论附路径/行号及证据等级；填必需元数据。

## 只读核验基线
- status：`M package-lock.json`；`?? .tmp-snap.txt`；`?? docs/superpowers/history/2026-12-10-sample-entry-grid/`；`?? docs/superpowers/history/2026-12-10-table-flow-integration/`；`?? docs/superpowers/history/2026-12-10-checkbox-element-and-cell-container/2026-12-10-checkbox-element-and-cell-container-design.md`。diff SHA-256：`4761a44cc6757a6cbe3288c7018dd997bd0b4a4a74edd834176047e4ea36ac5f`；cached：`e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855`。
