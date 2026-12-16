# 示例字体（OFL 开源字体，共 4 款）

这四个文件是**示例模板的离线字体预设**：模板 `fonts[]` 声明它们，设计器字体下拉也只列出已声明字体，
因此浏览器渲染与出纸都需要字体文件可访问。每个宿主工程从自己的 `public/fonts/` 静态目录按
`/fonts/<文件名>` 提供（路径原样可用）。

项目不内置第三方字体，也不承接字体文件的上传、托管、分发与授权；本目录仅供四个宿主示例自测。
业务项目请替换为自有授权字体：把字体文件随 Web / 渲染服务 / 桌面客户端制品分发，并在模板 `fonts[]`
声明（宿主也可用 `fonts` property 覆盖模板声明）。


字体单个 1.5~8MB，不入各工程 `public/fonts/`（`.gitignore` 已排除）；统一收在本目录。
Vue 3 示例的 `predev` / `prebuild` 会自动同步；其余三个宿主跑 demo 前拷贝：

```bash
# 示例库包含「字体测试」模板，缺资源时该模板整页回退成兜底字体
for d in vue2 react jquery; do
  mkdir -p demos/apps/$d/public/fonts
  cp demos/assets/fonts/*.ttf demos/apps/$d/public/fonts/
done
```

| 字体 | 来源与许可 |
| --- | --- |
| MaShanZheng-Regular.ttf | 马善政毛笔楷书，OFL（SIL Open Font License） |
| ZCOOLKuaiLe-Regular.ttf | 站酷快乐体，OFL |
| ZCOOLQingKeHuangYou-Regular.ttf | 站酷庆科黄油体，OFL |
| NotoSansSC-Regular.ttf | Noto Sans SC 常规体（由 Google Fonts 可变字体实例化 wght=400），OFL |

`NotoSansSC-Regular.ttf` 同时是四个宿主示例的**默认正文字体**：`demo-ui.css` 为它注册 `@font-face`
并作为 `<print-designer>` 的默认字体，`export-plugins.js` 再把它作为宿主字体注入导出插件，
因此未声明字体的模板在浏览器拿不到本机字体时也能预览与导出（预览/出纸同字面）。

示例模板不强制使用这四款，仅用于演示「模板声明 → `@font-face` 注入 → 字体下拉候选」这一条离线字体链路。

## 不传 `files` 的字体声明（本机离线字体）

模板 `fonts[]` 条目也可以**只写 `family`、不写 `files`**：此时不生成任何 `@font-face`，直接用渲染机
已装的同名体；本机没有该族名时按全局兜底字体栈渲染，不报错、不阻塞出图。示例库的「字体测试」模板
用两行 `STHeiti` / `楷体` 演示这条路径：

- macOS 自带 `STHeiti`（黑体）、`STKaiti`（楷体），开箱即可见；
- 这四个 .ttf 文件**不参与**该路径——无 `files` 的声明不依赖本目录任何资源；
- 三端（浏览器 / 桌面客户端 / 渲染服务容器）都要装同一批字体才字面一致，Linux 容器通常没有
  `STHeiti`，需要换成容器已装的族名（`fc-list` 查，见 `services/render/README.md`）。

需要跨端严格一致时仍要写 `files`，不要把无 `files` 的声明用于出图精度敏感的场景。
