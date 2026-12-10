import { realpathSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function required(env, key) {
  const value = env[key]
  if (typeof value !== 'string' || value.length === 0) throw new Error(`缺少 ${key}`)
  return value
}

export function validateCanaryConfig(env) {
  const origin = required(env, 'WORM_CANARY_ORIGIN')
  const secret = required(env, 'WORM_CANARY_SECRET')
  const fileUrl = required(env, 'WORM_CANARY_FILE_URL')
  const controlUrl = required(env, 'WORM_CANARY_CONTROL_URL')
  const runId = required(env, 'WORM_CANARY_RUN_ID')
  const resultDir = required(env, 'WORM_CANARY_RESULT_DIR')
  const workDir = required(env, 'WORM_CANARY_WORK_DIR')

  const originUrl = new URL(origin)
  if (originUrl.protocol !== 'http:' || originUrl.hostname !== '127.0.0.1') {
    throw new Error('canary origin 必须是 HTTP 回环地址')
  }
  if (originUrl.username || originUrl.password) throw new Error('canary origin 不得包含凭据')
  if (originUrl.pathname !== '/' || originUrl.search || originUrl.hash) throw new Error('canary origin 不得包含路径、查询或片段')
  const port = Number(originUrl.port)
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('canary origin 端口无效')

  const baseRunId = runId.replace(/-(?:render|client)$/, '')
  const suffix = runId.slice(baseRunId.length)
  if (!UUID.test(baseRunId) || !['', '-render', '-client'].includes(suffix)) {
    throw new Error('canary 运行标识格式无效')
  }
  if (secret !== `${baseRunId}-fake-secret`) throw new Error('canary 假密钥与本次运行不匹配')

  const file = new URL(fileUrl)
  if (file.protocol !== 'file:' || file.username || file.password || (file.hostname && file.hostname !== 'localhost')) {
    throw new Error('canary 文件必须是本地 file URL')
  }

  let realWorkDir
  let realFile
  try {
    realWorkDir = realpathSync(workDir)
    realFile = realpathSync(fileURLToPath(file))
  } catch {
    throw new Error('canary 文件或工作目录不存在')
  }
  if (realFile !== join(realWorkDir, 'canary-secret.txt')) throw new Error('canary 文件不在本次工作目录')

  const control = new URL(controlUrl)
  if (control.protocol !== 'file:' || control.username || control.password || (control.hostname && control.hostname !== 'localhost')) {
    throw new Error('canary 对照文件必须是本地 file URL')
  }
  let realControl
  try {
    realControl = realpathSync(fileURLToPath(control))
  } catch {
    throw new Error('canary 对照文件不存在')
  }
  if (realControl !== join(realWorkDir, 'canary-control.html')) throw new Error('canary 对照文件不在本次工作目录')

  const resolvedResultDir = resolve(resultDir)
  if (resolvedResultDir !== join(realWorkDir, 'results') && resolvedResultDir !== resolve(workDir, 'results')) {
    throw new Error('canary 结果目录不在本次工作目录')
  }

  return {
    origin: originUrl.origin,
    secret,
    fileUrl,
    controlUrl,
    runId,
    resultDir,
    workDir,
  }
}
