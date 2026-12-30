# P1 复选框 · 闸门输出摘要（单类型收敛后）

- `npm run build`：退出 0，35 个包 `Build success`，无 `error TS`。
- `npm test -w @worm-print-platform/core`：122 文件 / 1747 例通过。
- `npm test -w @worm-print-platform/contract`：12 文件 / 128 例通过。
- `npm test -w @worm-print-platform/canvas`：64 文件 / 583 例通过。
- `npm run i18n:keys -w @worm-print-platform/core`：退出 0，853 个键。
- `npm test -w @worm-print-platform/render`：19 文件 / 89 例通过。
- `npm test -w @worm-print-platform/plugin-export-ofd`：2 文件 / 28 例通过。

浏览器实测（`http://127.0.0.1:9331/`，Playwright/Chromium）：

```text
12/12 checks passed
- 拖入 checkboxLabel
- 空标签：外层带边框且无内层方框；非空标签：有内层方框
- 属性台改 checked 字面布尔 true
- 属性台改 checkedStyle cross
- 属性台写 checked 表达式 {isVaccinated}
- 属性台改 borderStyle none
- 属性台改 labelPosition right / labelGap 3
- 打开打印预览，iframe 内含 svg path/rect
```

截图与完整日志：
`/private/var/folders/lp/1snj0ynn3ngb2yb5xktgmm6r0000gn/T/opencode/checkbox-evidence/`
