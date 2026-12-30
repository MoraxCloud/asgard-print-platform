### Task 4: 整链出片

**Files:**
- Modify: 剧本（若 Task 3 后续微调）；产物目录由流水线生成。

**Interfaces:**
- Consumes: Task 3 校准后的剧本。

- [ ] **Step 1: 整链重跑**

```bash
cd .video-skill
VIDEO_SCRIPT="$PWD/script-waybill-tutorial.json" npm run video
```
注意 TTS 外部 503 时整链带退避重试（参考第二/三支做法）。Expected: 全流程通过，`video:check` 同步校验通过，`video:verify` 全绿。

- [ ] **Step 2: 抽帧复核画面**

用 FFmpeg（优先 `demos/apps/vue3/node_modules/@ffmpeg-installer/darwin-x64/ffmpeg`）在预览出纸场景抽帧，确认：23 元素可见、运单号条码与查件二维码出图、目的地大字加框、二维码无遮挡。Expected: 画面与 spec 一致。
