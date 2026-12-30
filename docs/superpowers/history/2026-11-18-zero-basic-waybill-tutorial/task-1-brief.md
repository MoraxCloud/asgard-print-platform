### Task 1: 编写教学剧本

**Files:**
- Create: `.video-skill/script-waybill-tutorial.json`

**Interfaces:**
- Produces: 完整剧本，供 Task 2/3/4 读取；key `waybill-tutorial`。

- [ ] **Step 1: 写 11 场景口播与步骤骨架**

按 spec 的场景表写 `scenes[]`。每场 `name`、`voiceover`（按句号断句：一句一个完整意思，密集英文/数字如 `100×150`、`{waybill.no}` 单独成句）、`steps`（先写动作类型与选择器，不含精确坐标/期望值——那些在 Task 3 校准）。场景顺序：钩子→设纸型→区块①②③④⑤→属性→预览出纸→保存→cta。cta 场景口播逐字复制第二支剧本 `out/2026-11-17-batch-print/script-batch-print.json` 的 cta 场景。

- [ ] **Step 2: 填封面与抖音文案**

`coverTitle`「拖出面单」(4 字)；`coverSub`「空白起步 · 五区块 · 绑字段出纸」；`coverVerdict` 用 `<s>` 划除写法；三张卡 num 分别为 23 / 100×150 / 26。`douyin` 填 5 标题候选、简介、恰好 5 不重复标签、置顶评论、`sources`（尺寸/字段数/元素数给 `templates.js` 行号与实测命令）。

- [ ] **Step 3: 过门禁**

Run:
```bash
cd .video-skill
python3 polyphone.py "$PWD/script-waybill-tutorial.json" /tmp/poly.json /tmp/poly.md
node -e "const {validateDouyin}=await import('./douyin-copy.mjs');validateDouyin(JSON.parse(require('fs').readFileSync('script-waybill-tutorial.json')))" 2>/dev/null || true
```
Expected: 多音字判定通过；若报风险字未认，按提示补 `read`/`accept` 后重跑至通过。

- [ ] **Step 4: Commit**

```bash
git add .video-skill/script-waybill-tutorial.json
```
（注：`.video-skill/` 被 gitignore，此 commit 仅作本地标记；不强制。）
