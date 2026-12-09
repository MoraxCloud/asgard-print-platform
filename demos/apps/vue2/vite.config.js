import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import vue2 from '@vitejs/plugin-vue2'

/**
 * Vue 2.7 子 demo：标准 SFC 工程（模板 / 脚本 / 样式都在 src/App.vue 单文件组件里）。
 * 用的是 runtime-only 构建，不需要 `alias: vue/dist/vue.esm.js` 那条运行时编译器。
 * 9332；/render-api 代理到本地 render 微服务并注入密钥。
 */
/** Pages 子路径部署时的 base，本地 dev 默认 '/' */
const base = process.env.PAGES_BASE || '/'

export default defineConfig({
  base,
  plugins: [vue2()],
  server: {
    port: 9332,
    strictPort: true,
    host: true,
    fs: { allow: [fileURLToPath(new URL('../../..', import.meta.url))] },
    // 静态资源允许跨源：示例模板的在线字体/图片以绝对 URL 指回本宿主，
    // render 微服务用 Playwright setContent 装载模板 HTML（文档 origin 为 null），缺 ACAO 会被 Chromium 按 CORS 拦掉。
    headers: { 'Access-Control-Allow-Origin': '*' },
    proxy: {
      '/render-api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
        rewrite: path => path.replace(/^\/render-api/, ''),
        configure(proxy) {
          proxy.on('proxyReq', proxyReq => proxyReq.setHeader('X-Render-Key', 'dev-render-key'))
        },
      },
    },
  },
  /** 构建产物预览同口径放开跨源，防止用 preview 当静态托管时服务端取不到字体/图片 */
  preview: { headers: { 'Access-Control-Allow-Origin': '*' } },
})
