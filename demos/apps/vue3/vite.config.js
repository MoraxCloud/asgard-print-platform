import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

/**
 * Vue 3 子 demo：只依赖 npm 包（@worm-print-platform/canvas 与 /core），没有任何共用壳层。
 * 9331；/render-api 由 dev 代理转发到本地 render 微服务并注入密钥，前端代码不带密钥。
 */
/** Pages 子路径部署时的 base，本地 dev 默认 '/' */
const base = process.env.PAGES_BASE || '/'

export default defineConfig({
  base,
  // 插件包与宿主各带一份 core/plugin-kit 时，符号注册表虽能兜底去重，构建期 dedupe 更稳
  resolve: {
    dedupe: ['@worm-print-platform/core', '@worm-print-platform/plugin-kit'],
  },
  plugins: [
    vue({
      template: {
        compilerOptions: {
          // 编译期就要告诉 Vue：print-* 是自定义元素，不是未注册组件
          isCustomElement: tag => tag.startsWith('print-'),
        },
      },
    }),
  ],
  server: {
    port: 9331,
    strictPort: true,
    host: true,
    fs: { allow: [fileURLToPath(new URL('../../..', import.meta.url))] },
    // 静态资源允许跨源：render 微服务用 Playwright setContent 装载模板 HTML，文档 origin 是 null，
    // 字体/图片若不带 Access-Control-Allow-Origin 会被 Chromium 按 CORS 拦掉。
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
