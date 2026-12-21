// 客户端打包产物版本保留：计划函数与真实删除边界。
import { describe, it, expect } from 'vitest'
import { mkdtempSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseVersion, planPrune, pruneDir } from './prune-dist.mjs'

const ARTIFACTS = [
  'WormPrintClient-1.7.0-mac-arm64.dmg',
  'WormPrintClient-1.7.0-mac-arm64.zip',
  'WormPrintClient-1.7.0-mac-arm64.dmg.blockmap',
  'WormPrintClient-1.7.0-beta.1-mac-arm64.dmg',
  'WormPrintClient-1.6.10-mac-arm64.dmg',
  'WormPrintClient-1.6.10-mac-arm64.zip',
  'WormPrintClient-1.5.0-mac-arm64.dmg',
  'WormPrintClient-1.4.0-mac-arm64.dmg',
  'latest-mac.yml',
  'builder-debug.yml',
]

describe('prune-dist', () => {
  it('从产物文件名解析版本', () => {
    expect(parseVersion('WormPrintClient-1.7.0-mac-arm64.dmg')).toBe('1.7.0')
    expect(parseVersion('WormPrintClient-1.7.0-beta.1-win-x64.exe')).toBe('1.7.0-beta.1')
    expect(parseVersion('WormPrintClient-1.6.10-mac-arm64.dmg.blockmap')).toBe('1.6.10')
    expect(parseVersion('latest-mac.yml')).toBeNull()
  })

  it('按版本分组保留最新 3 个（含预发布），非版本文件跳过', () => {
    const plan = planPrune(ARTIFACTS, 3)
    expect(plan.keep).toEqual(['1.7.0', '1.7.0-beta.1', '1.6.10'])
    expect(plan.remove.sort()).toEqual([
      'WormPrintClient-1.4.0-mac-arm64.dmg',
      'WormPrintClient-1.5.0-mac-arm64.dmg',
    ])
    expect(plan.skipped).toEqual(['latest-mac.yml', 'builder-debug.yml'])
  })

  it('同版本整组保留或整组删除，不拆半', () => {
    const plan = planPrune(['WormPrintClient-1.6.10-mac-arm64.dmg', 'WormPrintClient-1.6.10-mac-arm64.zip', ...ARTIFACTS.slice(0, 4)], 2)
    const kept = [...plan.keep]
    expect(kept).toEqual(['1.7.0', '1.7.0-beta.1'])
    expect(plan.remove).toContain('WormPrintClient-1.6.10-mac-arm64.dmg')
    expect(plan.remove).toContain('WormPrintClient-1.6.10-mac-arm64.zip')
  })

  it('真实删除：5 个版本只留 3 个，目录与非版本文件不动', () => {
    const dir = mkdtempSync(join(tmpdir(), 'prune-dist-'))
    for (const f of ARTIFACTS) writeFileSync(join(dir, f), 'x')
    mkdirSync(join(dir, 'mac-arm64'))
    const plan = pruneDir(dir, 3, { log: () => {} })
    expect(plan.remove).toHaveLength(2)
    expect(readdirSync(dir).sort()).toEqual([
      'WormPrintClient-1.6.10-mac-arm64.dmg',
      'WormPrintClient-1.6.10-mac-arm64.zip',
      'WormPrintClient-1.7.0-beta.1-mac-arm64.dmg',
      'WormPrintClient-1.7.0-mac-arm64.dmg',
      'WormPrintClient-1.7.0-mac-arm64.zip',
      'WormPrintClient-1.7.0-mac-arm64.dmg.blockmap',
      'builder-debug.yml',
      'latest-mac.yml',
      'mac-arm64',
    ].sort())
  })

  it('dist 不存在或不足 keep 个版本时静默成功', () => {
    expect(pruneDir('/nonexistent/prune-dist-dir', 3, { log: () => {} })).toEqual({ keep: [], remove: [], skipped: [] })
    const dir = mkdtempSync(join(tmpdir(), 'prune-dist-'))
    writeFileSync(join(dir, 'WormPrintClient-1.0.0-mac-arm64.dmg'), 'x')
    expect(pruneDir(dir, 3, { log: () => {} }).remove).toEqual([])
  })

  it('dry-run 不删文件', () => {
    const dir = mkdtempSync(join(tmpdir(), 'prune-dist-'))
    for (const v of ['1.0.0', '1.1.0', '1.2.0', '1.3.0']) writeFileSync(join(dir, `WormPrintClient-${v}-mac-arm64.dmg`), 'x')
    const plan = pruneDir(dir, 3, { dryRun: true, log: () => {} })
    expect(plan.remove).toEqual(['WormPrintClient-1.0.0-mac-arm64.dmg'])
    expect(readdirSync(dir)).toHaveLength(4)
  })
})
