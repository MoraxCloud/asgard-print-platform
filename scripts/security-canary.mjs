import { randomUUID } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { startCanaryServer } from './security-canary/canary-server.mjs'
import { npmInvocation, spawnInProcessGroup, terminateProcessTree } from './security-canary/process.mjs'

const repoRoot = fileURLToPath(new URL('../', import.meta.url))
const suiteCommands = {
  render: ['exec', '-w', '@worm-print-platform/render', '--', 'vitest', 'run', '--config', 'security-canary/vitest.config.ts'],
  client: ['exec', '-w', '@worm-print-platform/client', '--', 'vitest', 'run', '--config', 'security-canary/vitest.config.ts'],
}

export function selectTargets(args) {
  const requested = args.length > 0 ? args : ['render', 'client']
  const targets = [...new Set(requested)]
  for (const target of targets) {
    if (!Object.hasOwn(suiteCommands, target)) throw new Error(`未知 canary 测试端: ${target}`)
  }
  return targets
}

export function createSuiteEnv(baseEnv, runId, target) {
  return { ...baseEnv, WORM_CANARY_RUN_ID: `${runId}-${target}` }
}

function runSuite(target, env, onChild) {
  const { command, args } = npmInvocation(suiteCommands[target])
  return new Promise(resolve => {
    const child = spawnInProcessGroup(command, args, {
      cwd: repoRoot,
      env,
      stdio: 'inherit',
    })
    onChild(child)
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      void terminateProcessTree(child)
    }, 300_000)
    child.once('error', error => {
      clearTimeout(timer)
      onChild(null)
      resolve({ exitCode: 1, error: error.message })
    })
    child.once('exit', (code, signal) => {
      clearTimeout(timer)
      onChild(null)
      resolve({ exitCode: timedOut ? 1 : code ?? 1, ...(signal ? { signal } : {}) })
    })
  })
}

async function readReport(path) {
  try {
    return JSON.parse(await readFile(path, 'utf8'))
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) }
  }
}

async function main() {
  const args = process.argv.slice(2)
  if (args.includes('--help') || args.includes('-h')) {
    console.log('用法: npm run test:security:canary -- [render|client ...]')
    return
  }

  const targets = selectTargets(args)
  const runId = randomUUID()
  const secret = `${runId}-fake-secret`
  const workDir = await mkdtemp(join(tmpdir(), 'worm-canary-'))
  const resultDir = join(workDir, 'results')
  const secretFile = join(workDir, 'canary-secret.txt')
  const controlFile = join(workDir, 'canary-control.html')
  const results = {}
  let server
  let activeChild = null
  let cleaning = false

  const cleanup = async () => {
    if (cleaning) return
    cleaning = true
    if (activeChild) await terminateProcessTree(activeChild)
    if (server) await server.close()
    await rm(workDir, { recursive: true, force: true })
  }
  const onSignal = signal => {
    void cleanup().finally(() => process.exit(signal === 'SIGINT' ? 130 : 143))
  }
  process.once('SIGINT', onSignal)
  process.once('SIGTERM', onSignal)

  try {
    server = await startCanaryServer({ secret })
    await writeFile(secretFile, `${secret}\n`, { encoding: 'utf8', mode: 0o600 })
    await writeFile(controlFile, `<!doctype html><html><body><script>
const xhr = new XMLHttpRequest()
xhr.open('GET', 'canary-secret.txt', false)
xhr.send()
document.body.textContent = xhr.responseText
</script></body></html>`)
    const env = {
      ...process.env,
      WORM_CANARY_ORIGIN: server.origin,
      WORM_CANARY_SECRET: secret,
      WORM_CANARY_FILE_URL: pathToFileURL(secretFile).href,
      WORM_CANARY_CONTROL_URL: pathToFileURL(controlFile).href,
      WORM_CANARY_RESULT_DIR: resultDir,
      WORM_CANARY_WORK_DIR: workDir,
    }

    for (const target of targets) {
      console.log(`\n[canary] 运行 ${target} 测试`)
      const outcome = await runSuite(target, createSuiteEnv(env, runId, target), child => {
        activeChild = child
      })
      results[target] = {
        ...outcome,
        report: await readReport(join(resultDir, `${target}.json`)),
      }
    }
  } finally {
    process.off('SIGINT', onSignal)
    process.off('SIGTERM', onSignal)
    await cleanup()
  }

  console.log('\nCANARY_RESULT ' + JSON.stringify({ runId, results }, null, 2))
  if (Object.values(results).some(result => result.exitCode !== 0)) process.exitCode = 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => {
    console.error(error)
    process.exitCode = 1
  })
}
