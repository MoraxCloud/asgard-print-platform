# 示例字体（OFL 开源字体，共 3 款）

这三个文件是**示例模板的离线字体预设**：模板 `fonts[]` 声明它们，设计器字体下拉也只列出已声明字体，
因此浏览器渲染与出纸都需要字体文件可访问。每个宿主工程从自己的 `public/fonts/` 静态目录按
`/fonts/<文件名>` 提供（路径原样可用）。

项目不内置第三方字体，也不承接字体文件的上传、托管、分发与授权；本目录仅供四个宿主示例自测。
业务项目请替换为自有授权字体：把字体文件随 Web / 渲染服务 / 桌面客户端制品分发，并在模板 `fonts[]`
声明（宿主也可用 `fonts` property 覆盖模板声明）。


字体单个 1.5~8MB，不入各工程 `public/fonts/`（`.gitignore` 已排除）；统一收在本目录，跑 demo 前拷贝：

```bash
# 四个宿主都要拷（示例库包含「字体测试」模板，缺资源时该模板整页回退成兜底字体）
for d in vue3 vue2 react jquery; do
  mkdir -p demos/apps/$d/public/fonts
  cp demos/assets/fonts/*.ttf demos/apps/$d/public/fonts/
done
```

| 字体 | 来源与许可 |
| --- | --- |
| MaShanZheng-Regular.ttf | 马善政毛笔楷书，OFL（SIL Open Font License） |
| ZCOOLKuaiLe-Regular.ttf | 站酷快乐体，OFL |
| ZCOOLQingKeHuangYou-Regular.ttf | 站酷庆科黄油体，OFL |

示例模板不强制使用这三款，仅用于演示「模板声明 → `@font-face` 注入 → 字体下拉候选」这一条离线字体链路。
