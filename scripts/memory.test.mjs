import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { iterChunks, maskCode, tokenize, toMatch } from './memory.mjs';

const CLI = fileURLToPath(new URL('./memory.mjs', import.meta.url));

function makeRoot(files = {}) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'memory-test-'));
  for (const [name, content] of Object.entries(files)) {
    const full = path.join(root, name);
    mkdirSync(path.dirname(full), { recursive: true });
    writeFileSync(full, content, 'utf8');
  }
  return root;
}

function run(root, ...args) {
  return spawnSync(process.execPath, [CLI, ...args, '--root', root], { encoding: 'utf8' });
}

function cleanup(root) {
  rmSync(root, { recursive: true, force: true });
}

const SAMPLE = {
  '.memory/INDEX.md': '# 记忆索引\n',
  '.memory/projects/p/a.md': [
    '### 2026-01-01 10:00 (x) 分页',
    '- 分页 表格 切片',
    '',
    '### 2026-01-02 10:00 (x) 派车',
    '- 跨模块 派车 流程',
    '',
    '### 2026-01-03 10:00 (x) English',
    '- Nginx 502 error',
    '',
  ].join('\n'),
};

test('分词：CJK 逐字、混合中英', () => {
  assert.equal(tokenize('派车'), ' 派  车 ');
  assert.equal(toMatch('派车'), '"派  车"');
  assert.equal(toMatch('PDF 导出'), '"PDF" "导  出"');
});

test('分词：屏蔽行内代码里的行号', () => {
  assert.equal(maskCode('见 L60 与 `L60`'), '见 L60 与 `XXX`');
});

test('切块：多级标题边界与行号', () => {
  const root = makeRoot({ 'doc.md': '# A\na\n\n## B\nb\n### C\nc\n' });
  const ctx = { root, mem: path.join(root, '.memory'), db: '' };
  const chunks = [...iterChunks(ctx, path.join(root, 'doc.md'))];
  assert.deepEqual(
    chunks.map((c) => [c.title, c.start, c.end]),
    [
      ['A', 1, 3],
      ['B', 4, 5],
      ['C', 6, 7],
    ],
  );
  cleanup(root);
});

test('切块：无标题文件整块返回', () => {
  const root = makeRoot({ 'doc.md': 'one\ntwo\nthree\n' });
  const ctx = { root, mem: path.join(root, '.memory'), db: '' };
  const chunks = [...iterChunks(ctx, path.join(root, 'doc.md'))];
  assert.equal(chunks.length, 1);
  assert.deepEqual([chunks[0].title, chunks[0].start, chunks[0].end], ['', 1, 3]);
  cleanup(root);
});

test('检索：CJK、多词 AND、英文、未命中、--path、-n', () => {
  const root = makeRoot(SAMPLE);
  assert.equal(run(root, 'index').status, 0);

  const cjk = run(root, 'search', '分页');
  assert.equal(cjk.status, 0);
  assert.match(cjk.stdout, /a\.md:L1-3/);

  assert.match(run(root, 'search', '分页 切片').stdout, /a\.md:L1-3/);
  assert.match(run(root, 'search', '分页 派车').stdout, /--- 0 条命中/);

  assert.match(run(root, 'search', 'Nginx').stdout, /a\.md:L7-8/);

  const miss = run(root, 'search', '不存在的词');
  assert.equal(miss.status, 0);
  assert.match(miss.stdout, /--- 0 条命中/);

  assert.match(run(root, 'search', '分页', '--path', '.memory/projects/p/a.md').stdout, /a\.md:L1-3/);
  assert.match(run(root, 'search', '分页', '--path', '.memory/projects/other').stdout, /--- 0 条命中/);

  const limited = run(root, 'search', '2026', '-n', '1');
  assert.equal((limited.stdout.match(/^\.memory.*:L\d+-\d+/gm) || []).length, 1);
  cleanup(root);
});

test('entries：行区间与标题行对齐', () => {
  const root = makeRoot(SAMPLE);
  const out = run(root, 'entries', '.memory/projects/p/a.md');
  assert.equal(out.status, 0);
  assert.match(out.stdout, /a\.md:L1-3\s+2026-01-01 10:00 \(x\) 分页/);
  assert.match(out.stdout, /a\.md:L7-8\s+2026-01-03 10:00 \(x\) English/);
  assert.match(out.stdout, /--- 3 个标题块/);
  cleanup(root);
});

test('check：正常骨架通过', () => {
  const root = makeRoot({
    '.memory/INDEX.md': '# 索引\n',
    '.memory/projects/p/body.md': '### 2026-01-01 10:00 (x) 标题\n- 内容\n',
    '.memory/projects/p/body-INDEX.md':
      '> 正文约 2 行（2026-01-01 实测）\n- 2026-01-01 10:00 (x)：标题（L1-2）——钩子\n',
    '.memory/code-index/INDEX.md': '| 词 | packages/core/src/ |\n',
  });
  const out = run(root, 'check');
  assert.equal(out.status, 0, out.stdout);
  assert.match(out.stdout, /全部通过/);
  cleanup(root);
});

test('check：INDEX 超 120 行报错', () => {
  const root = makeRoot({ '.memory/INDEX.md': '# 索引\n' + 'x\n'.repeat(120) });
  const out = run(root, 'check');
  assert.equal(out.status, 1);
  assert.match(out.stdout, /上限 120/);
  cleanup(root);
});

test('check：偏移不在标题行报错', () => {
  const root = makeRoot({
    '.memory/INDEX.md': '# 索引\n',
    '.memory/projects/p/body.md': '### 2026-01-01 10:00 (x) 标题\n- 内容\n',
    '.memory/projects/p/body-INDEX.md':
      '> 正文约 2 行\n- 2026-01-01 10:00 (x)：标题（L2-2）——钩子\n',
  });
  const out = run(root, 'check');
  assert.equal(out.status, 1);
  assert.match(out.stdout, /L2 不是标题行/);
  cleanup(root);
});

test('check：抬头行数偏差超容差报错', () => {
  const root = makeRoot({
    '.memory/INDEX.md': '# 索引\n',
    '.memory/projects/p/body.md': '### 2026-01-01 10:00 (x) 标题\n- 内容\n',
    '.memory/projects/p/body-INDEX.md':
      '> 正文约 200 行\n- 2026-01-01 10:00 (x)：标题（L1-2）——钩子\n',
  });
  const out = run(root, 'check');
  assert.equal(out.status, 1);
  assert.match(out.stdout, /抬头写 200 行，实际 2 行/);
  cleanup(root);
});

test('check：code-index 引用路径不存在报错', () => {
  const root = makeRoot({
    '.memory/INDEX.md': '# 索引\n',
    '.memory/code-index/INDEX.md': '| 词 | packages/not-exist/x.ts |\n',
  });
  const out = run(root, 'check');
  assert.equal(out.status, 1);
  assert.match(out.stdout, /引用路径不存在: packages\/not-exist\/x\.ts/);
  cleanup(root);
});

test('align：dry-run 不写盘，--write 后偏移与正文一致', () => {
  const root = makeRoot({
    '.memory/INDEX.md': '# 索引\n',
    '.memory/projects/p/body.md': '# 正文\nline\nline\nline\n### 2026-05-01 10:00 (x) 标题\n- 内容\n',
    '.memory/projects/p/body-INDEX.md': '# 偏移表\n- 2026-05-01 10:00 (x)：标题（L1-2）——钩子\n',
  });
  const indexFile = path.join(root, '.memory/projects/p/body-INDEX.md');
  const before = readFileSync(indexFile, 'utf8');

  const dry = run(root, 'align');
  assert.equal(dry.status, 0);
  assert.match(dry.stdout, /可修正 1 处/);
  assert.equal(readFileSync(indexFile, 'utf8'), before);

  const written = run(root, 'align', '--write');
  assert.equal(written.status, 0);
  assert.match(readFileSync(indexFile, 'utf8'), /（L5-6）/);
  assert.equal(run(root, 'check').status, 0);
  cleanup(root);
});

test('端到端：骨架 → index → search → check 全绿', () => {
  const root = makeRoot({
    '.memory/INDEX.md': '# 记忆索引\n\n### 2026-01-05 09:00 (x)\n- 记忆体系接入验证。\n',
    '.memory/projects/p/rules.md': '# 项目规则\n\n### 2026-01-05 09:00 (x) 规则\n- 只追加。\n',
    '.memory/projects/p/decisions.md': '# 决策\n\n### 2026-01-05 09:00 (x) 决策\n- 采用方案 A。\n',
  });
  const indexed = run(root, 'index');
  assert.equal(indexed.status, 0);
  assert.match(indexed.stdout, /已索引 \d+ 个块/);

  const found = run(root, 'search', '记忆');
  assert.equal(found.status, 0);
  assert.match(found.stdout, /INDEX\.md:L1-2/);

  assert.equal(run(root, 'check').status, 0);
  cleanup(root);
});
