import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { test } from 'node:test'
import { npmInvocation, spawnInProcessGroup, terminateProcessTree } from './process.mjs'

test('npm_execpath 为 JavaScript 时复用当前 Node 进程', () => {
  const invocation = npmInvocation(['exec', '-w', 'demo'], { npm_execpath: '/tmp/npm-cli.js' })
  assert.equal(invocation.command, process.execPath)
  assert.deepEqual(invocation.args, ['/tmp/npm-cli.js', 'exec', '-w', 'demo'])
})

test('忽略 SIGTERM 的子进程会在宽限期后被强制终止', async () => {
  const child = spawnInProcessGroup(process.execPath, [
    '-e',
    "process.on('SIGTERM', () => {}); setInterval(() => {}, 1000)",
  ], { stdio: 'ignore' })
  await once(child, 'spawn')
  await terminateProcessTree(child, { graceMs: 100 })
  assert.equal(child.exitCode !== null || child.signalCode !== null, true)
})
