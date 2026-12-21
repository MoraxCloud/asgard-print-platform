import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

/**
 * React 18 子 demo：只用 npm 包，集成代码全在 src/App.jsx。
 * 9335；/render-api 代理到本地 render 微服务。
 */
/** Pages 子路径部署时的 base，本地 dev 默认 '/' */
const base = process.env.PAGES_BASE || '/'

export default defineConfig({
  base,
  plugins: [react()],
  server: {
    port: 9335,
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
