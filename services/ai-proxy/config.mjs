import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

export const DEFAULTS = Object.freeze({
  apiKey: '',
  baseUrl: 'https://api.deepseek.com',
  model: 'deepseek-flash',
  port: 8787,
  host: '127.0.0.1',
  allowedOrigins: ['http://localhost:9331', 'http://127.0.0.1:9331'],
  maxBodyBytes: 2 * 1024 * 1024,
  streamTimeoutMs: 120000,
})

const PLACEHOLDER_KEY = 'replace-with-your-deepseek-key'

export async function loadConfig(configPath = fileURLToPath(new URL('./config.json', import.meta.url))) {
  let raw
  try {
    raw = JSON.parse(await readFile(configPath, 'utf8'))
  } catch (error) {
    throw new Error(`读取 ${configPath} 失败：${error.message}`)
  }
  const config = { ...DEFAULTS, ...raw }
  if (!config.apiKey || config.apiKey === PLACEHOLDER_KEY) {
    throw new Error(`请在 ${configPath} 中配置有效的 apiKey（复制 config.example.json 后填写 DeepSeek Key）`)
  }
  return config
}
