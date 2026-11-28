// src/manifest.ts
import { randomUUID } from "crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "fs";
import { dirname, isAbsolute, join, resolve } from "path";
function absPath(p, cwd) {
  return isAbsolute(p) ? p : resolve(cwd, p);
}
function manifestPath(dir, cwd = process.cwd()) {
  return join(dirname(absPath(dir, cwd)), "plugins.json");
}
function readManifest(dir, cwd = process.cwd()) {
  const path = manifestPath(dir, cwd);
  if (!existsSync(path)) return { schemaVersion: 1, plugins: {} };
  return JSON.parse(readFileSync(path, "utf8"));
}
function writeManifest(dir, manifest, cwd = process.cwd()) {
  const path = manifestPath(dir, cwd);
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.${process.pid}.${randomUUID()}.tmp`;
  try {
    writeFileSync(tmp, `${JSON.stringify(manifest, null, 2)}
`, "utf8");
    renameSync(tmp, path);
  } catch (err) {
    rmSync(tmp, { force: true });
    throw err;
  }
}
function upsertManifestEntry(dir, id, entry, cwd = process.cwd()) {
  const manifest = readManifest(dir, cwd);
  manifest.plugins[id] = entry;
  writeManifest(dir, manifest, cwd);
}
function removeManifestEntry(dir, id, cwd = process.cwd()) {
  const manifest = readManifest(dir, cwd);
  if (!(id in manifest.plugins)) return;
  delete manifest.plugins[id];
  writeManifest(dir, manifest, cwd);
}

// src/types.ts
var MarketError = class extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
    this.name = "MarketError";
  }
};

// src/semver.ts
function parseSemver(raw) {
  const m = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/.exec(raw.trim());
  if (!m) return null;
  return { major: +m[1], minor: +m[2], patch: +m[3], prerelease: m[4] ?? "" };
}
function extractVersion(raw) {
  const m = raw.match(/(?:^|\/)v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/);
  return m ? m[1] : raw.trim();
}
function isStableVersion(raw) {
  return parseSemver(extractVersion(raw))?.prerelease === "";
}
function compareStable(a, b) {
  const x = parseSemver(extractVersion(a));
  const y = parseSemver(extractVersion(b));
  return x.major - y.major || x.minor - y.minor || x.patch - y.patch;
}
function latestStable(versions) {
  const stable = versions.filter(isStableVersion);
  if (stable.length === 0) return null;
  const max = [...stable].sort(compareStable).at(-1);
  return max ? extractVersion(max) : null;
}

// src/resolve.ts
var DEFAULT_SCOPE = "@worm-print-platform/plugin-";
function resolvePluginName(name, index) {
  const raw = name.trim();
  if (!raw || /[\s\r\n]/.test(raw) || raw.startsWith("-")) {
    throw new MarketError("BAD_PLUGIN_ID", `\u975E\u6CD5\u63D2\u4EF6\u540D\uFF1A${name}`);
  }
  const at = raw.lastIndexOf("@");
  const hasVersion = at > 0;
  const base = hasVersion ? raw.slice(0, at) : raw;
  const suffix = hasVersion ? raw.slice(at) : "";
  const entry = index.plugins.find((p) => p.id === base || p.npmName === base);
  if (entry) return { id: entry.id, npmName: `${entry.npmName}${suffix}` };
  if (base.startsWith("@")) {
    return { id: base.split("/").pop().replace(/^plugin-/, ""), npmName: raw };
  }
  return { id: base, npmName: `${DEFAULT_SCOPE}${base}${suffix}` };
}
function resolveVersion(source, versions, requested) {
  if (requested !== void 0) {
    const version = extractVersion(requested);
    if (!parseSemver(version)) {
      throw new MarketError("VERSION_NOT_FOUND", `VERSION_NOT_FOUND\uFF1A\u63D2\u4EF6\u7248\u672C\u300C${requested}\u300D\u4E0D\u662F\u5408\u6CD5\u8BED\u4E49\u5316\u7248\u672C`);
    }
    return version;
  }
  const stable = latestStable(versions);
  if (!stable) {
    throw new MarketError("VERSION_NOT_FOUND", `VERSION_NOT_FOUND\uFF1A\u6765\u6E90 ${source} \u4E2D\u6CA1\u6709\u53EF\u7528\u7684\u7A33\u5B9A\u7248\u672C`);
  }
  return stable;
}
function buildGitTag(id, version) {
  return `plugins/${id}/v${version}`;
}

// src/repo.ts
var DEFAULT_GITHUB_REPO = "https://github.com/worm-longliu/worm-print-platform.git";
var DEFAULT_GITEE_REPO = "https://gitee.com/liulong_oschina/worm-print-platform.git";
function classifyHost(hostName) {
  const host = hostName.toLowerCase();
  if (host.includes("github")) return "github";
  if (host.includes("gitee")) return "gitee";
  return "other";
}
function extractHostName(url) {
  const match = url.match(/^(?:[a-z][a-z0-9+.-]*:\/\/)?(?:[^@/]+@)?([^/:]+)[/:]/i);
  return match ? match[1] : null;
}
function parseRepoUrl(raw) {
  const trimmed = raw.trim();
  if (!trimmed) throw new MarketError("BAD_REPO", "\u4ED3\u5E93\u5730\u5740\u4E0D\u80FD\u4E3A\u7A7A");
  let url = trimmed;
  if (/^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/.test(url)) {
    url = `https://github.com/${url}.git`;
  }
  if (!/^(https?:\/\/|ssh:\/\/|git:\/\/|file:\/\/|git@)/i.test(url)) {
    throw new MarketError("BAD_REPO", `\u4E0D\u652F\u6301\u7684\u4ED3\u5E93\u5730\u5740\uFF1A${raw}`);
  }
  if (/[\s\r\n]/.test(url)) throw new MarketError("BAD_REPO", `\u4ED3\u5E93\u5730\u5740\u4E0D\u80FD\u5305\u542B\u7A7A\u767D\u5B57\u7B26\uFF1A${raw}`);
  if (/^file:\/\//i.test(url)) return { url, raw: trimmed, host: "other", hostName: "localhost" };
  const hostName = extractHostName(url);
  if (!hostName) throw new MarketError("BAD_REPO", `\u65E0\u6CD5\u89E3\u6790\u4ED3\u5E93\u4E3B\u673A\u540D\uFF1A${raw}`);
  return { url, raw: trimmed, host: classifyHost(hostName), hostName };
}
function resolveGitSource(source, repo) {
  if (repo !== void 0 && repo.trim() !== "") return parseRepoUrl(repo);
  return parseRepoUrl(source === "github" ? DEFAULT_GITHUB_REPO : DEFAULT_GITEE_REPO);
}

// src/install.ts
import { execFile } from "child_process";
import { cpSync, existsSync as existsSync2, mkdirSync as mkdirSync2, mkdtempSync, readFileSync as readFileSync2, readdirSync, renameSync as renameSync2, rmSync as rmSync2 } from "fs";
import { tmpdir } from "os";
import { dirname as dirname2, isAbsolute as isAbsolute2, join as join2, resolve as resolve2 } from "path";
import { promisify } from "util";
var execFileAsync = promisify(execFile);
var defaultNpmExecutor = async (args, cwd) => {
  try {
    const { stdout, stderr } = await execFileAsync("npm", args, { cwd, timeout: 12e4 });
    return { stdout, stderr };
  } catch (err) {
    throw new MarketError("NPM_FAILED", err instanceof Error ? err.message : String(err));
  }
};
var defaultGitExecutor = async (args, cwd) => {
  try {
    const { stdout, stderr } = await execFileAsync("git", args, {
      cwd,
      timeout: 12e4,
      env: { ...process.env, GIT_TERMINAL_PROMPT: "0" }
    });
    return { stdout, stderr };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const code = /ENOENT/i.test(message) ? "GIT_MISSING" : "CLONE_FAILED";
    throw new MarketError(code, message);
  }
};
var DETERMINISTIC = /* @__PURE__ */ new Set([
  "BAD_ARGUMENT",
  "BAD_PLUGIN_ID",
  "BAD_REPO",
  "NOT_FOUND",
  "VERSION_NOT_FOUND",
  "INVALID_PLUGIN",
  "ALREADY_EXISTS"
]);
function absPath2(p, cwd) {
  return isAbsolute2(p) ? p : resolve2(cwd, p);
}
function normalizeMeta(raw) {
  const kinds = (raw?.kinds ?? []).map((k) => typeof k === "string" ? k : k?.type);
  return {
    id: raw?.id,
    version: raw?.version,
    entry: raw?.entry ?? "dist/index.js",
    kinds,
    exportFormats: raw?.exportFormats ?? [],
    files: raw?.files
  };
}
function readPluginJson(dir) {
  const path = join2(dir, "plugin.json");
  if (!existsSync2(path)) {
    throw new MarketError("INVALID_PLUGIN", `\u63D2\u4EF6\u76EE\u5F55\u7F3A\u5C11 plugin.json\uFF1A${dir}`);
  }
  return normalizeMeta(JSON.parse(readFileSync2(path, "utf8")));
}
async function fetchLocal(options, id, cwd) {
  const repo = options.repo;
  if (!repo) throw new MarketError("BAD_REPO", "local \u6E90\u5FC5\u987B\u901A\u8FC7 --repo \u6307\u5B9A\u672C\u5730\u76EE\u5F55");
  const sourceDir = absPath2(repo, cwd);
  if (!existsSync2(join2(sourceDir, "marketplace.json"))) {
    throw new MarketError("NOT_FOUND", `\u76EE\u5F55\u4E0D\u662F\u6709\u6548\u7684\u5E02\u573A\u4ED3\u5E93\uFF1A${repo}`);
  }
  const entry = options.index.plugins.find((p) => p.id === id);
  if (!entry) throw new MarketError("NOT_FOUND", `\u7D22\u5F15\u4E2D\u4E0D\u5B58\u5728\u63D2\u4EF6\uFF1A${id}`);
  const dir = join2(sourceDir, entry.path);
  const meta = readPluginJson(dir);
  const version = options.version ?? entry.version;
  return { version, sourceDir: dir, meta };
}
async function fetchNpm(options, id, npmName, cwd, npmExecutor) {
  const view = await npmExecutor(["view", npmName, "versions", "--json"], cwd);
  let versions = [];
  try {
    versions = JSON.parse(view.stdout || "[]");
  } catch {
    throw new MarketError("NPM_FAILED", `\u89E3\u6790 npm versions \u8F93\u51FA\u5931\u8D25\uFF1A${npmName}`);
  }
  const version = resolveVersion("npm", versions, options.version);
  await npmExecutor(["install", `${npmName}@${version}`, "--no-audit", "--no-fund"], cwd);
  const pkgDir = join2(cwd, "node_modules", npmName);
  const pkgPath = join2(pkgDir, "package.json");
  if (!existsSync2(pkgPath)) {
    throw new MarketError("INVALID_PLUGIN", `npm \u5305\u7F3A\u5C11 package.json\uFF1A${npmName}`);
  }
  const raw = JSON.parse(readFileSync2(pkgPath, "utf8"));
  const meta = normalizeMeta(raw.wormPrint);
  if (!meta.id) throw new MarketError("INVALID_PLUGIN", `npm \u5305\u7F3A\u5C11 wormPrint \u5143\u6570\u636E\uFF1A${npmName}`);
  return { version, sourceDir: pkgDir, meta };
}
async function fetchGit(options, id, source, cwd, gitExecutor) {
  if (options.repo && existsSync2(absPath2(options.repo, cwd))) {
    return fetchLocal(options, id, cwd);
  }
  const repoSource = resolveGitSource(source, options.repo);
  const refs = await gitExecutor(["ls-remote", "--tags", "--refs", repoSource.url], cwd);
  const tags = refs.stdout.split("\n").map((line) => line.split("	")[1] ?? "").filter((ref) => ref.includes(`/plugins/${id}/v`));
  const fromHead = tags.length === 0 && options.version === void 0;
  const version = fromHead ? void 0 : resolveVersion(source, tags, options.version);
  const tag = version ? buildGitTag(id, version) : void 0;
  const tmp = mkdtempSync(join2(tmpdir(), `mp-git-${id}-`));
  const cleanup = () => rmSync2(tmp, { recursive: true, force: true });
  try {
    await gitExecutor([
      "clone",
      "--depth",
      "1",
      "--filter=blob:none",
      "--sparse",
      ...tag ? ["--branch", tag.replace(/^refs\/tags\//, "")] : [],
      repoSource.url,
      tmp
    ], cwd);
    const entryPath = options.index.plugins.find((p) => p.id === id)?.path ?? `plugins/${id}`;
    await gitExecutor([
      "sparse-checkout",
      "set",
      "--no-cone",
      "marketplace/marketplace.json",
      `marketplace/${entryPath}`
    ], tmp);
    const sourceDir = join2(tmp, "marketplace", entryPath);
    const meta = readPluginJson(sourceDir);
    return { version: version ?? meta.version, sourceDir, meta, stable: !fromHead, cleanup };
  } catch (err) {
    cleanup();
    throw err;
  }
}
function copyFiles(sourceDir, target, meta) {
  const candidates = meta.files?.length ? meta.files : ["dist", "plugin.json"];
  for (const file of candidates) {
    const src = join2(sourceDir, file);
    if (existsSync2(src)) cpSync(src, join2(target, file), { recursive: true });
  }
}
function stageLocaleResources(sourceDir, pluginTarget, id) {
  const pkgFile = join2(sourceDir, "package.json");
  if (!existsSync2(pkgFile)) return void 0;
  const raw = JSON.parse(readFileSync2(pkgFile, "utf8"));
  const i18n = raw.wormPrint?.i18n;
  if (!i18n?.dir) return void 0;
  const from = join2(sourceDir, i18n.dir);
  if (!existsSync2(from)) throw new MarketError("INVALID_PLUGIN", `\u58F0\u660E\u4E86 wormPrint.i18n \u4F46\u76EE\u5F55\u4E0D\u5B58\u5728\uFF1A${i18n.dir}`);
  const to = join2(dirname2(dirname2(pluginTarget)), "i18n", id);
  mkdirSync2(dirname2(to), { recursive: true });
  const tmp = mkdtempSync(join2(dirname2(to), `.${id}.tmp-`));
  try {
    cpSync(from, tmp, { recursive: true });
  } catch (err) {
    rmSync2(tmp, { recursive: true, force: true });
    throw err;
  }
  const locales = readdirSync(from).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5));
  return { staged: tmp, base: i18n.base ?? "zh-CN", locales };
}
function reserveBackupPath(target, id) {
  const backup = mkdtempSync(join2(dirname2(target), `.${id}.old-`));
  rmSync2(backup, { recursive: true, force: true });
  return backup;
}
async function installPlugin(options) {
  const cwd = options.cwd ?? process.cwd();
  const dir = options.dir ?? ".worm-print/plugins";
  const { id, npmName } = resolvePluginName(options.name, options.index);
  const target = absPath2(join2(dir, id), cwd);
  if (existsSync2(target) && !options.force) {
    throw new MarketError("ALREADY_EXISTS", `\u63D2\u4EF6\u5DF2\u5B58\u5728\uFF1A${id}\uFF08\u4F7F\u7528 --force \u8986\u76D6\uFF09`);
  }
  const npmExecutor = options.npmExecutor ?? defaultNpmExecutor;
  const gitExecutor = options.gitExecutor ?? defaultGitExecutor;
  const sources = options.source === "auto" ? ["npm", "gitee", "github"] : [options.source];
  let lastError;
  for (const source of sources) {
    let fetched;
    try {
      if (source === "local") fetched = await fetchLocal(options, id, cwd);
      else if (source === "npm") fetched = await fetchNpm(options, id, npmName, cwd, npmExecutor);
      else fetched = await fetchGit(options, id, source, cwd, gitExecutor);
      if (fetched.meta.id !== id) {
        throw new MarketError("INVALID_PLUGIN", `\u63D2\u4EF6 id \u4E0D\u4E00\u81F4\uFF1A\u671F\u671B ${id}\uFF0C\u5B9E\u9645 ${fetched.meta.id}`);
      }
      if (fetched.meta.version !== fetched.version) {
        throw new MarketError("INVALID_PLUGIN", `\u63D2\u4EF6\u7248\u672C\u4E0D\u4E00\u81F4\uFF1A\u671F\u671B ${fetched.version}\uFF0C\u5B9E\u9645 ${fetched.meta.version}`);
      }
      if (!existsSync2(join2(fetched.sourceDir, fetched.meta.entry))) {
        throw new MarketError("INVALID_PLUGIN", `\u63D2\u4EF6\u5165\u53E3\u6587\u4EF6\u4E0D\u5B58\u5728\uFF1A${fetched.meta.entry}`);
      }
      mkdirSync2(dirname2(target), { recursive: true });
      const pluginStage = mkdtempSync(join2(dirname2(target), `.${id}.tmp-`));
      const localeTarget = join2(dirname2(dirname2(target)), "i18n", id);
      let localeStage;
      let pluginBackup;
      let localeBackup;
      let pluginBackedUp = false;
      let localeBackedUp = false;
      let pluginSwitched = false;
      let localeSwitched = false;
      let committed = false;
      try {
        copyFiles(fetched.sourceDir, pluginStage, fetched.meta);
        localeStage = stageLocaleResources(fetched.sourceDir, pluginStage, id);
        if (existsSync2(target)) {
          pluginBackup = reserveBackupPath(target, id);
          renameSync2(target, pluginBackup);
          pluginBackedUp = true;
        }
        renameSync2(pluginStage, target);
        pluginSwitched = true;
        if (localeStage || existsSync2(localeTarget)) {
          if (existsSync2(localeTarget)) {
            localeBackup = reserveBackupPath(localeTarget, id);
            renameSync2(localeTarget, localeBackup);
            localeBackedUp = true;
          }
          if (localeStage) renameSync2(localeStage.staged, localeTarget);
          localeSwitched = true;
        }
        upsertManifestEntry(dir, id, {
          version: fetched.version,
          i18n: localeStage ? { base: localeStage.base, locales: localeStage.locales } : void 0,
          entry: fetched.meta.entry,
          kinds: fetched.meta.kinds,
          exportFormats: fetched.meta.exportFormats,
          npmName,
          source: source === "local" ? { mode: source, path: options.repo } : source === "npm" ? { mode: source } : {
            mode: source,
            repo: options.repo ?? void 0,
            tag: fetched.stable === false ? void 0 : buildGitTag(id, fetched.version)
          },
          stable: fetched.stable !== false,
          installedAt: (/* @__PURE__ */ new Date()).toISOString()
        }, cwd);
        committed = true;
      } catch (err) {
        const rollbackErrors = [];
        const attempt = (action) => {
          try {
            action();
          } catch (rollbackError) {
            rollbackErrors.push(rollbackError);
          }
        };
        if (pluginSwitched) attempt(() => rmSync2(target, { recursive: true, force: true }));
        if (localeSwitched) attempt(() => rmSync2(localeTarget, { recursive: true, force: true }));
        if (pluginBackedUp && pluginBackup) attempt(() => renameSync2(pluginBackup, target));
        if (localeBackedUp && localeBackup) attempt(() => renameSync2(localeBackup, localeTarget));
        if (rollbackErrors.length) {
          const failure = new Error(`\u63D2\u4EF6\u5B89\u88C5\u5931\u8D25\u4E14\u56DE\u6EDA\u672A\u5B8C\u6210\uFF1A${id}\uFF1B\u539F\u59CB\u9519\u8BEF\uFF1A${err instanceof Error ? err.message : String(err)}`);
          failure.cause = err;
          throw failure;
        }
        throw err;
      } finally {
        const cleanup = (path) => {
          try {
            rmSync2(path, { recursive: true, force: true });
          } catch {
          }
        };
        cleanup(pluginStage);
        if (localeStage) cleanup(localeStage.staged);
        if (committed && pluginBackup) cleanup(pluginBackup);
        if (committed && localeBackup) cleanup(localeBackup);
      }
      return {
        id,
        version: fetched.version,
        target,
        source,
        stable: fetched.stable !== false,
        created: true
      };
    } catch (err) {
      if (err instanceof MarketError && DETERMINISTIC.has(err.code)) throw err;
      lastError = err;
    } finally {
      fetched?.cleanup?.();
    }
  }
  throw lastError ?? new MarketError("NOT_FOUND", `\u672A\u80FD\u4ECE\u4EFB\u4F55\u6765\u6E90\u5B89\u88C5\u63D2\u4EF6\uFF1A${id}`);
}
async function removePlugin(options) {
  const cwd = options.cwd ?? process.cwd();
  const dir = options.dir ?? ".worm-print/plugins";
  const { id } = resolvePluginName(options.name, { schemaVersion: 1, plugins: [] });
  const manifestPlugins = readManifest(dir, cwd).plugins;
  const entry = manifestPlugins[id];
  if (!entry) return;
  if (entry.source.mode === "npm") {
    try {
      await (options.npmExecutor ?? defaultNpmExecutor)(["uninstall", entry.npmName], cwd);
    } catch {
    }
  }
  const pluginDir = absPath2(join2(dir, id), cwd);
  rmSync2(pluginDir, { recursive: true, force: true });
  rmSync2(join2(dirname2(dirname2(pluginDir)), "i18n", id), { recursive: true, force: true });
  removeManifestEntry(dir, id, cwd);
}

// src/catalog.generated.ts
var BUNDLED_CATALOG = {
  "schemaVersion": 1,
  "format": "worm-market-v1",
  "title": {
    "zh-CN": "Worm \u63D2\u4EF6\u5E02\u573A",
    "en": "Worm Plugin Market"
  },
  "description": {
    "zh-CN": "worm-print-platform \u5B98\u65B9\u63D2\u4EF6\u7D22\u5F15\uFF1A\u5143\u7D20\u3001\u529F\u80FD\u4E0E\u5BFC\u51FA\u63D2\u4EF6\u3002",
    "en": "Official plugin index for worm-print-platform: element, functional and export plugins."
  },
  "metadata": {
    "categories": {
      "element": {
        "title": {
          "zh-CN": "\u5143\u7D20\u63D2\u4EF6",
          "en": "Element"
        }
      },
      "functional": {
        "title": {
          "zh-CN": "\u529F\u80FD\u63D2\u4EF6",
          "en": "Functional"
        }
      },
      "export": {
        "title": {
          "zh-CN": "\u5BFC\u51FA\u63D2\u4EF6",
          "en": "Export"
        }
      }
    },
    "labels": {
      "official": {
        "title": {
          "zh-CN": "\u5B98\u65B9",
          "en": "Official"
        }
      }
    },
    "sortKeys": {
      "publishedAt": {
        "title": {
          "zh-CN": "\u53D1\u5E03\u65F6\u95F4",
          "en": "Published"
        },
        "order": "desc"
      }
    }
  },
  "plugins": [
    {
      "id": "echarts",
      "uniqueId": "worm-echarts",
      "type": "element",
      "name": "\u767E\u5EA6\u56FE\u8868\u5143\u7D20",
      "title": {
        "zh-CN": "\u767E\u5EA6\u56FE\u8868\u5143\u7D20",
        "en": "ECharts Charts"
      },
      "description": {
        "zh-CN": "\u57FA\u4E8E ECharts \u7684\u5341\u7C7B\u6253\u5370\u56FE\u8868\u5143\u7D20\uFF0C\u6D4F\u89C8\u5668\u4E0E\u670D\u52A1\u7AEF\u540C\u6784\u51FA\u56FE\u3002\u672C\u63D2\u4EF6\u901A\u8FC7\u63D2\u4EF6\u5E02\u573A CLI \u5206\u53D1\uFF0C\u4E0D\u518D\u5355\u72EC\u53D1\u5E03 npm\uFF1B\u517C\u5BB9\u5E93 @worm-print-platform/echarts \u7EE7\u7EED\u72EC\u7ACB\u53D1\u5E03\u3002",
        "en": "Ten print chart elements based on ECharts, rendered isomorphically in browser and server. Distributed via the plugin marketplace CLI."
      },
      "version": "1.6.6",
      "npmName": "@worm-print-platform/plugin-echarts",
      "path": "plugins/echarts",
      "entry": "dist/marketplace.js",
      "kinds": [
        "barChart",
        "barHChart",
        "lineChart",
        "areaChart",
        "pieChart",
        "doughnutChart",
        "scatterChart",
        "radarChart",
        "funnelChart",
        "gaugeChart"
      ],
      "exportFormats": [],
      "homepage": "https://github.com/worm-longliu/worm-print-platform/tree/master/marketplace/plugins/echarts",
      "license": "MIT",
      "minCoreVersion": "1.5.2",
      "engines": {
        "core": ">=1.5.2 <2"
      },
      "publishTimestamp": 1795530080,
      "metadata": {
        "category": "element",
        "labels": [
          "official"
        ],
        "sortKeys": {
          "publishedAt": 1795530080
        }
      },
      "versions": [
        {
          "version": "1.6.6",
          "publishTimestamp": 1795530080,
          "engines": {
            "core": ">=1.5.2 <2"
          }
        }
      ]
    },
    {
      "id": "data-preview",
      "uniqueId": "worm-data-preview",
      "type": "functional",
      "name": "\u6570\u636E\u6E90\u9884\u89C8",
      "title": {
        "zh-CN": "\u6570\u636E\u6E90\u9884\u89C8",
        "en": "Data Source Preview"
      },
      "description": {
        "zh-CN": "\u628A designData \u6309 JSON \u5F62\u6001\u89E3\u6790\u4E3A\u591A tab \u8868\u5355/\u8868\u683C\u9884\u89C8\uFF0C\u7531\u5BBF\u4E3B\u6309\u9700\u6302\u8F7D\u5165\u53E3\u3002",
        "en": "Parses designData as JSON into multi-tab form/table previews; the host mounts the entry point."
      },
      "version": "0.1.0",
      "npmName": "@worm-print-platform/plugin-data-preview",
      "path": "plugins/data-preview",
      "entry": "dist/index.js",
      "kinds": [],
      "exportFormats": [],
      "homepage": "https://github.com/worm-longliu/worm-print-platform/tree/master/marketplace/plugins/data-preview",
      "license": "MIT",
      "minCoreVersion": "1.5.3",
      "engines": {
        "core": ">=1.5.3 <2"
      },
      "publishTimestamp": 17637e5,
      "metadata": {
        "category": "functional",
        "labels": [
          "official"
        ],
        "sortKeys": {
          "publishedAt": 17637e5
        }
      },
      "versions": [
        {
          "version": "0.1.0",
          "publishTimestamp": 17637e5,
          "source": {
            "type": "npm",
            "name": "@worm-print-platform/plugin-data-preview"
          },
          "engines": {
            "core": ">=1.5.3 <2"
          }
        }
      ]
    },
    {
      "id": "ai-assistant",
      "uniqueId": "worm-ai-assistant",
      "type": "functional",
      "name": "AI \u52A9\u624B",
      "title": {
        "zh-CN": "AI \u52A9\u624B",
        "en": "AI Assistant"
      },
      "description": {
        "zh-CN": "\u5728\u6253\u5370\u8BBE\u8BA1\u5668\u5916\u6302\u5BF9\u8BDD\u9762\u677F\uFF0C\u652F\u6301\u753B\u5E03\u6279\u6CE8\u3001OpenAI \u517C\u5BB9\u6A21\u578B\u3001\u4FEE\u6539\u9884\u89C8\u786E\u8BA4\u4E0E\u4E00\u6B21\u64A4\u9500\u3002",
        "en": "Floating assistant with canvas annotations, OpenAI-compatible models, previewed changes, and one-step undo."
      },
      "version": "0.1.0",
      "npmName": "@worm-print-platform/plugin-ai-assistant",
      "path": "plugins/ai-assistant",
      "entry": "dist/index.js",
      "kinds": [],
      "exportFormats": [],
      "homepage": "https://github.com/worm-longliu/worm-print-platform/tree/master/marketplace/plugins/ai-assistant",
      "license": "MIT",
      "minCoreVersion": "1.6.6",
      "engines": {
        "core": ">=1.6.6 <2"
      },
      "publishTimestamp": 17959e5,
      "metadata": {
        "category": "functional",
        "labels": [
          "official"
        ],
        "sortKeys": {
          "publishedAt": 17959e5
        }
      },
      "versions": [
        {
          "version": "0.1.0",
          "publishTimestamp": 17959e5,
          "source": {
            "type": "npm",
            "name": "@worm-print-platform/plugin-ai-assistant"
          },
          "engines": {
            "core": ">=1.6.6 <2"
          }
        }
      ]
    }
  ]
};

// src/localize.ts
function localize(text, locale) {
  if (text === void 0) return "";
  if (typeof text === "string") return text;
  const wanted = locale.trim().toLowerCase();
  if (!wanted) return text["zh-CN"] ?? "";
  if (text[wanted] !== void 0) return text[wanted];
  const prefix = wanted.split("-")[0];
  if (prefix !== wanted && text[prefix] !== void 0) return text[prefix];
  return text["zh-CN"] ?? "";
}

// src/validate-index.ts
var UNIQUE_ID = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)+$/;
var TYPES = /* @__PURE__ */ new Set(["element", "functional", "export"]);
function isLocalizedTextObject(value) {
  return typeof value === "object" && value !== null;
}
function validateIndex(index) {
  const issues = [];
  const add = (path, message) => {
    issues.push({ path, message });
  };
  if (index.schemaVersion !== 1) add("schemaVersion", `schemaVersion \u5FC5\u987B\u4E3A 1\uFF0C\u5B9E\u9645\u4E3A ${index.schemaVersion}`);
  const seenIds = /* @__PURE__ */ new Set();
  const seenUnique = /* @__PURE__ */ new Set();
  const decl = index.metadata;
  const categories = new Set(Object.keys(decl?.categories ?? {}));
  const labels = new Set(Object.keys(decl?.labels ?? {}));
  const sortKeys = new Set(Object.keys(decl?.sortKeys ?? {}));
  const checkLocalized = (value, path) => {
    if (value === void 0) return;
    if (isLocalizedTextObject(value) && !value["zh-CN"]) add(path, "\u591A\u8BED\u8A00\u6587\u672C\u5FC5\u987B\u542B zh-CN");
  };
  index.plugins.forEach((plugin, i) => {
    const base = `plugins[${i}]`;
    if (!plugin.id) add(`${base}.id`, "id \u4E0D\u80FD\u4E3A\u7A7A");
    else if (seenIds.has(plugin.id)) add(`${base}.id`, `id \u91CD\u590D\uFF1A${plugin.id}`);
    else seenIds.add(plugin.id);
    if (plugin.uniqueId === void 0) {
    } else if (!plugin.uniqueId) {
      add(`${base}.uniqueId`, "uniqueId \u4E0D\u80FD\u4E3A\u7A7A");
    } else if (!UNIQUE_ID.test(plugin.uniqueId)) {
      add(`${base}.uniqueId`, `uniqueId \u987B\u4E3A\u300C\u4F5C\u8005\u4EE3\u53F7-\u63D2\u4EF6\u540D\u300D\u5F62\u5F0F\uFF1A${plugin.uniqueId}`);
    } else if (seenUnique.has(plugin.uniqueId)) {
      add(`${base}.uniqueId`, `uniqueId \u91CD\u590D\uFF1A${plugin.uniqueId}`);
    } else {
      seenUnique.add(plugin.uniqueId);
    }
    if (plugin.type !== void 0 && !TYPES.has(plugin.type)) {
      add(`${base}.type`, `\u672A\u77E5\u7C7B\u578B\uFF1A${plugin.type}`);
    }
    checkLocalized(plugin.title, `${base}.title`);
    checkLocalized(plugin.description, `${base}.description`);
    const meta = plugin.metadata;
    if (meta) {
      if (meta.category !== void 0 && !categories.has(meta.category)) {
        add(`${base}.metadata.category`, `\u672A\u58F0\u660E\u7684\u5206\u7C7B\uFF1A${meta.category}`);
      }
      for (const label of meta.labels ?? []) {
        if (!labels.has(label)) add(`${base}.metadata.labels`, `\u672A\u58F0\u660E\u7684\u6807\u7B7E\uFF1A${label}`);
      }
      for (const key of Object.keys(meta.sortKeys ?? {})) {
        if (!sortKeys.has(key)) add(`${base}.metadata.sortKeys`, `\u672A\u58F0\u660E\u7684\u6392\u5E8F\u952E\uFF1A${key}`);
      }
    }
    if (plugin.engines !== void 0) {
      if (!plugin.engines.core) add(`${base}.engines.core`, "engines.core \u4E0D\u80FD\u4E3A\u7A7A");
    }
    if (plugin.versions !== void 0) {
      if (plugin.versions.length === 0) add(`${base}.versions`, "versions \u4E0D\u80FD\u4E3A\u7A7A\u6570\u7EC4");
      plugin.versions.forEach((v, vi) => {
        if (!parseSemver(v.version)) add(`${base}.versions[${vi}].version`, `\u975E\u6CD5\u7248\u672C\u53F7\uFF1A${v.version}`);
      });
    }
  });
  return issues;
}

export {
  manifestPath,
  readManifest,
  writeManifest,
  upsertManifestEntry,
  removeManifestEntry,
  MarketError,
  parseSemver,
  extractVersion,
  isStableVersion,
  compareStable,
  latestStable,
  resolvePluginName,
  resolveVersion,
  buildGitTag,
  DEFAULT_GITHUB_REPO,
  DEFAULT_GITEE_REPO,
  parseRepoUrl,
  resolveGitSource,
  defaultNpmExecutor,
  defaultGitExecutor,
  installPlugin,
  removePlugin,
  BUNDLED_CATALOG,
  localize,
  validateIndex
};
