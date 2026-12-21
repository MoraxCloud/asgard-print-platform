#!/usr/bin/env node
// 记忆库检索 CLI：事实源是 .memory/**/*.md，SQLite FTS5 索引只是派生数据，可随时重建。
// 用法见 AGENTS.md「项目记忆」与 docs/memory.md。
import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HEADING = /^(#{1,4})\s+(.+?)\s*$/;
const CJK = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/;
const OFFSET_SRC = String.raw`(?<![0-9A-Za-z])L(\d+)(?:-(\d+))?`;
// 条目头：`- 2026-12-04 14:05 (dsh)：` 或 `- \`2026-11-20\`（12 条）`
const HEAD = /^\s*(?:[-*]\s*)?`?(\d{4}-\d{2}-\d{2})`?(?:\s+(\d{2}:\d{2}))?/;
const INDEX_LINE_LIMIT = 120;
const HEADER_TOLERANCE = 20;

function offsetRe() {
  return new RegExp(OFFSET_SRC, 'g');
}

function makeCtx(rootArg) {
  const root = rootArg ? path.resolve(rootArg) : DEFAULT_ROOT;
  const mem = path.join(root, '.memory');
  return { root, mem, db: path.join(mem, '.index', 'memory.db') };
}

function rel(ctx, file) {
  return path.relative(ctx.root, file).split(path.sep).join('/');
}

/** 把 CJK 逐字拆开，使 FTS5 unicode61 能按字建 token；ASCII 词原样保留。 */
export function tokenize(text) {
  let out = '';
  for (const ch of text) out += CJK.test(ch) ? ` ${ch} ` : ch;
  return out;
}

/** 查询转 FTS5 短语：CJK 词变逐字短语，多词之间 AND。 */
export function toMatch(query) {
  const parts = [];
  for (const word of query.split(/\s+/)) {
    const tok = tokenize(word).trim();
    if (!tok) continue;
    parts.push(`"${tok.replace(/"/g, '""')}"`);
  }
  if (!parts.length) throw new Error('查询为空');
  return parts.join(' ');
}

/** 把行内 `代码` 片段替换成等长占位，避免代码里的 L60 被当成行偏移。 */
export function maskCode(line) {
  return line.replace(/`[^`]*`/g, (m) => '`' + 'X'.repeat(m.length - 2) + '`');
}

function walkMarkdown(dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  const dirents = readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
  );
  for (const dirent of dirents) {
    const full = path.join(dir, dirent.name);
    if (dirent.isDirectory()) out.push(...walkMarkdown(full));
    else if (dirent.name.endsWith('.md')) out.push(full);
  }
  return out;
}

/** 统一换行并去掉末尾空行，行号与 Python splitlines 口径一致。 */
function splitLines(text) {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  if (lines.length && lines[lines.length - 1] === '') lines.pop();
  return lines;
}

export function iterMarkdown(ctx) {
  return walkMarkdown(ctx.mem).filter(
    (file) => !file.split(path.sep).includes('.index') && !file.endsWith('-INDEX.md'),
  );
}

/** 按 1~4 级标题切块，返回 { title, start, end, body, name }。 */
export function* iterChunks(ctx, file) {
  const text = readFileSync(file, 'utf8');
  const lines = splitLines(text);
  const heads = [];
  lines.forEach((line, i) => {
    const m = HEADING.exec(line);
    if (m) heads.push({ i, level: m[1].length, title: m[2] });
  });
  const name = rel(ctx, file);
  if (!heads.length) {
    if (lines.length && text.trim()) yield { title: '', start: 1, end: lines.length, body: text.trimEnd(), name };
    return;
  }
  for (let idx = 0; idx < heads.length; idx++) {
    const { i: startI, title } = heads[idx];
    // 只取本节自身文字（到下一个标题为止），避免父节把子节内容重复索引
    const endI = idx + 1 < heads.length ? heads[idx + 1].i : lines.length;
    const body = lines.slice(startI, endI).join('\n').trimEnd();
    if (body.trim()) yield { title, start: startI + 1, end: endI, body, name };
  }
}

export function build(ctx) {
  mkdirSync(path.dirname(ctx.db), { recursive: true });
  const db = new DatabaseSync(ctx.db);
  db.exec('PRAGMA journal_mode=WAL');
  db.exec(`
    DROP TABLE IF EXISTS chunks;
    DROP TABLE IF EXISTS chunks_fts;
    CREATE TABLE chunks(
      id INTEGER PRIMARY KEY, path TEXT, heading TEXT,
      line_start INTEGER, line_end INTEGER, body TEXT);
    CREATE VIRTUAL TABLE chunks_fts USING fts5(body_tok, content='');
  `);
  const insertChunk = db.prepare(
    'INSERT INTO chunks(path, heading, line_start, line_end, body) VALUES (?,?,?,?,?)',
  );
  const insertFts = db.prepare('INSERT INTO chunks_fts(rowid, body_tok) VALUES (?,?)');
  let count = 0;
  for (const file of iterMarkdown(ctx)) {
    for (const { title, start, end, body, name } of iterChunks(ctx, file)) {
      const cur = insertChunk.run(name, title, start, end, body);
      insertFts.run(cur.lastInsertRowid, tokenize(body));
      count += 1;
    }
  }
  db.close();
  console.log(`已索引 ${count} 个块 → ${rel(ctx, ctx.db)}`);
  return 0;
}

function ensureDb(ctx) {
  if (!existsSync(ctx.db)) build(ctx);
}

function snippet(body, words, width) {
  const flat = body.replace(/\s+/g, ' ');
  let pos = -1;
  for (const word of words) {
    const p = flat.indexOf(word);
    if (p >= 0 && (pos < 0 || p < pos)) pos = p;
  }
  if (pos < 0) return flat.slice(0, width);
  const lo = Math.max(0, pos - Math.floor(width / 3));
  return (lo ? '…' : '') + flat.slice(lo, lo + width) + '…';
}

function cmdSearch(ctx, opts) {
  const query = opts._[0];
  if (!query) throw new Error('缺少查询词');
  const limit = opts.limit ?? 8;
  const width = opts.width ?? 240;
  if (opts.rebuild) build(ctx);
  ensureDb(ctx);
  const db = new DatabaseSync(ctx.db);
  let sql = `SELECT c.path, c.heading, c.line_start, c.line_end, c.body
    FROM chunks_fts f JOIN chunks c ON c.id = f.rowid
    WHERE chunks_fts MATCH ?`;
  const params = [toMatch(query)];
  if (opts.path) {
    sql += ' AND c.path LIKE ?';
    params.push(opts.path.replace(/%+$/, '') + '%');
  }
  sql += ' ORDER BY rank LIMIT ?';
  params.push(limit);
  const rows = db.prepare(sql).all(...params);
  db.close();
  const words = query.split(/\s+/);
  for (const row of rows) {
    const head = row.heading ? `  § ${row.heading}` : '';
    console.log(`${row.path}:L${row.line_start}-${row.line_end}${head}`);
    console.log('  ' + snippet(row.body, words, width));
  }
  console.log(
    `--- ${rows.length} 条命中（摘要是片段，全文用 read offset=${rows.length ? rows[0].line_start : 0} limit=… 取段）`,
  );
  return 0;
}

function cmdEntries(ctx, opts) {
  const file = opts._[0];
  if (!file) throw new Error('缺少文件参数');
  const full = path.resolve(ctx.root, file);
  if (!existsSync(full) || !statSync(full).isFile()) {
    throw new Error(`文件不存在: ${file}`);
  }
  let n = 0;
  for (const { title, start, end, body, name } of iterChunks(ctx, full)) {
    if (opts.grep) {
      const head = title + '\n' + body.split('\n').slice(1, 3).join('\n');
      if (!head.includes(opts.grep)) continue;
    }
    let hook = '';
    for (const line of body.split('\n').slice(1)) {
      const text = line.trim().replace(/^[-*]+\s*/, '');
      if (text) {
        hook = ' — ' + text.slice(0, 60);
        break;
      }
    }
    console.log(`${name}:L${start}-${end}  ${title}${hook}`);
    n += 1;
  }
  console.log(`--- ${n} 个标题块`);
  return 0;
}

/** 第四项校验：code-index 里引用的仓库相对路径必须真实存在。 */
function checkCodeIndexPaths(ctx, report) {
  const dir = path.join(ctx.mem, 'code-index');
  const files = walkMarkdown(dir).filter((file) => !file.endsWith('-INDEX.md'));
  if (!files.length) return 0;
  const candidate = /(?:^|[\s`'"([{])((?:packages|clients|services|marketplace|scripts|docs|demos|skills|\.github)\/[^\s`'"()<>\]}]+)/g;
  let problems = 0;
  for (const file of files) {
    const lines = splitLines(readFileSync(file, 'utf8'));
    lines.forEach((line, i) => {
      const masked = maskCode(line);
      for (const m of masked.matchAll(candidate)) {
        let p = m[1].replace(/:\d+(?:-\d+)?$/, '').replace(/[.,;:!?，。；：、]+$/, '');
        if (!p || p.endsWith('/') || p.includes('*') || p.includes('://')) continue;
        if (!existsSync(path.join(ctx.root, p))) {
          report(`${rel(ctx, file)}:${i + 1} 引用路径不存在: ${p}`);
          problems += 1;
        }
      }
    });
  }
  return problems;
}

function cmdCheck(ctx) {
  let problems = 0;
  const report = (msg) => console.log(`  ! ${msg}`);

  const index = path.join(ctx.mem, 'INDEX.md');
  const indexLines = existsSync(index) ? splitLines(readFileSync(index, 'utf8')) : [];
  console.log(`INDEX.md: ${indexLines.length} 行（上限 ${INDEX_LINE_LIMIT}）`);
  if (indexLines.length > INDEX_LINE_LIMIT) problems += 1;

  const indexFiles = walkMarkdown(ctx.mem).filter((file) => file.endsWith('-INDEX.md'));
  const bodyMap = new Map(walkMarkdown(ctx.mem).map((file) => [path.basename(file), file]));
  for (const idxPath of indexFiles) {
    const bodyPath = bodyMap.get(path.basename(idxPath).replace('-INDEX.md', '.md'));
    if (!bodyPath) {
      console.log(`  · ${rel(ctx, idxPath)} 无对应正文，跳过`);
      continue;
    }
    const bodyLines = splitLines(readFileSync(bodyPath, 'utf8'));
    const claimed = /正文约\s*(\d+)\s*行/.exec(readFileSync(idxPath, 'utf8'));
    if (claimed && Math.abs(Number(claimed[1]) - bodyLines.length) > HEADER_TOLERANCE) {
      report(`${rel(ctx, idxPath)} 抬头写 ${claimed[1]} 行，实际 ${bodyLines.length} 行`);
      problems += 1;
    }
    const bad = [];
    let total = 0;
    for (const line of splitLines(readFileSync(idxPath, 'utf8'))) {
      const found = [...maskCode(line).matchAll(offsetRe())];
      if (!found.length) continue;
      const head = HEAD.exec(line);
      for (const m of found) {
        const lo = Number(m[1]);
        total += 1;
        if (lo < 1 || lo > bodyLines.length || !bodyLines[lo - 1].startsWith('#')) {
          bad.push(`L${lo} 不是标题行`);
          continue;
        }
        if (head && !bodyLines[lo - 1].includes(head[1])) {
          bad.push(`L${lo} 标题=${bodyLines[lo - 1].slice(0, 40)} 与条目日期 ${head[1]} 不符`);
        }
      }
    }
    console.log(`  ${rel(ctx, idxPath)}: ${total} 条偏移，${bad.length} 条失准`);
    for (const why of bad.slice(0, 5)) console.log(`    · ${why}`);
    problems += bad.length;
  }

  const codeProblems = checkCodeIndexPaths(ctx, report);
  problems += codeProblems;

  console.log(`--- ${problems === 0 ? '全部通过' : `${problems} 处需复核`}`);
  return problems === 0 ? 0 : 1;
}

function cmdAlign(ctx, opts) {
  let fixed = 0;
  let ambiguous = 0;
  for (const idxPath of walkMarkdown(ctx.mem).filter((file) => file.endsWith('-INDEX.md'))) {
    const bodyPath = idxPath.replace(/-INDEX\.md$/, '.md');
    if (!existsSync(bodyPath)) continue;
    const heads = splitLines(readFileSync(bodyPath, 'utf8'))
      .map((line, i) => ({ n: i + 1, line }))
      .filter((h) => h.line.startsWith('### '));
    const src = readFileSync(idxPath, 'utf8');
    const out = [];
    const used = new Set();
    for (const line of src.split(/(?<=\n)/)) {
      const head = HEAD.exec(line);
      if (!head || !offsetRe().test(maskCode(line))) {
        out.push(line);
        continue;
      }
      const [, dstr, ctime] = head;

      const resolve = (m) => {
        const lo = Number(m[1]);
        const hi = m[2] ? Number(m[2]) : null;
        const cands = heads.filter(
          (h) => h.line.includes(dstr) && (!ctime || h.line.includes(ctime)),
        );
        const fresh = cands.filter((h) => !used.has(h.n));
        const pool = fresh.length ? fresh : cands;
        const nearest = pool.reduce(
          (best, h) => (best === null || Math.abs(h.n - lo) < Math.abs(best - lo) ? h.n : best),
          null,
        );
        if (nearest === null || Math.abs(nearest - lo) > 300) {
          ambiguous += 1;
          return null;
        }
        used.add(nearest);
        if (nearest === lo) return null;
        fixed += 1;
        const delta = nearest - lo;
        return `L${nearest}` + (hi ? `-${hi + delta}` : '');
      };

      // 在屏蔽了 `代码` 片段的副本上找偏移，避免把 TTL60s 之类当成 L60
      const masked = maskCode(line);
      const parts = [];
      let pos = 0;
      for (const m of masked.matchAll(offsetRe())) {
        const text = resolve(m);
        if (text === null) continue;
        parts.push(line.slice(pos, m.index));
        parts.push(text);
        pos = m.index + m[0].length;
      }
      parts.push(line.slice(pos));
      out.push(parts.join(''));
    }
    const next = out.join('');
    if (next !== src) {
      if (opts.write) writeFileSync(idxPath, next, 'utf8');
      console.log(`${rel(ctx, idxPath)}：${opts.write ? '已修正' : '有偏移需修正'}`);
    }
  }
  console.log(
    `--- 可修正 ${fixed} 处，无法唯一定位 ${ambiguous} 处${opts.write ? '' : '（加 --write 落盘）'}`,
  );
  return 0;
}

function parseArgs(argv) {
  const [cmd, ...rest] = argv;
  const opts = { _: [] };
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (a === '--root') opts.root = rest[++i];
    else if (a === '-n' || a === '--limit') opts.limit = Number(rest[++i]);
    else if (a === '--path') opts.path = rest[++i];
    else if (a === '--width') opts.width = Number(rest[++i]);
    else if (a === '--rebuild') opts.rebuild = true;
    else if (a === '--grep') opts.grep = rest[++i];
    else if (a === '--write') opts.write = true;
    else if (a === '-h' || a === '--help') opts.help = true;
    else opts._.push(a);
  }
  return { cmd, opts };
}

function printHelp() {
  console.log(`用法: memory.mjs <index|search|entries|check|align> [参数] [--root <dir>]

  index                              全量重建 FTS5 索引
  search <query> [-n <k>] [--path <前缀>] [--width <n>] [--rebuild]
                                     关键词检索，返回 path:L行区间 + 片段
  entries <file> [--grep <词>]        列出标题块与行区间，供生成 *-INDEX.md
  check                              校验 INDEX 行数、偏移表、code-index 路径
  align [--write]                    按日期/时间回正文重定位偏移（默认 dry-run）`);
}

export function main(argv) {
  const { cmd, opts } = parseArgs(argv);
  if (!cmd || opts.help) {
    printHelp();
    return cmd ? 0 : 2;
  }
  const ctx = makeCtx(opts.root);
  try {
    switch (cmd) {
      case 'index':
        return build(ctx);
      case 'search':
        return cmdSearch(ctx, opts);
      case 'entries':
        return cmdEntries(ctx, opts);
      case 'check':
        return cmdCheck(ctx);
      case 'align':
        return cmdAlign(ctx, opts);
      default:
        console.error(`未知子命令: ${cmd}`);
        return 2;
    }
  } catch (err) {
    console.error(err.message);
    return 2;
  }
}

const invokedDirectly =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) process.exit(main(process.argv.slice(2)));
