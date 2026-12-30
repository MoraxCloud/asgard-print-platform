### Task 2: 编写配套交付物

**Files:**
- Create: `.video-skill/out/2026-11-18-waybill-tutorial/跟做步骤清单.md`
- Create: `.video-skill/out/2026-11-18-waybill-tutorial/min-waybill-template.json`

**Interfaces:**
- Consumes: Task 1 剧本的 5 区块划分与代表字段。
- Produces: 观众对照物，随成片同目录拷贝。

- [ ] **Step 1: 写步骤清单**

按 5 区块列出：每块元素类型与数量、绑定字段、建议落点（用相对位置描述，如上/左/居中）、纸型 100×150mm。末尾给「做完自检」清单：23 元素、4 个代表字段、预览有 1 页、已保存 JSON。

- [ ] **Step 2: 写可导入最小模板**

从 `express-waybill` 提取结构骨架（paperSize CUSTOM、customWidth 100、customHeight 150、margins、fields 26 项、elements 23 项带 options），另存为 `min-waybill-template.json`，保留 `{waybill.no}` 等表达式与码类 options。用 node 脚本导出，避免手写错：
```bash
node --input-type=module -e "import('./demos/apps/vue3/src/templates.js').then(({SAMPLES})=>{const w=SAMPLES.find(s=>s.id==='express-waybill');require('fs').writeFileSync('.video-skill/out/2026-11-18-waybill-tutorial/min-waybill-template.json',JSON.stringify({paperSize:w.template.paperSize,customWidth:w.template.customWidth,customHeight:w.template.customHeight,margins:w.template.margins,fields:w.fields,elements:w.template.elements},null,2))})"
```
Expected: 文件存在，JSON 合法，elements 长度 23。
