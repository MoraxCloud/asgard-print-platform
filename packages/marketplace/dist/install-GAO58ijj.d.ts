/** 插件安装来源 */
type MarketSource = 'npm' | 'github' | 'gitee' | 'local';
/** 多语言文本：字符串视为 zh-CN；对象必须含基准语言 zh-CN */
type LocalizedText = string | ({
    'zh-CN': string;
} & Record<string, string>);
/** 插件类型：元素插件 / 功能插件 / 导出插件 */
type PluginType = 'element' | 'functional' | 'export';
/** 索引里的精简版本条目 */
interface MarketVersionEntry {
    version: string;
    publishTimestamp?: number;
    source?: {
        type: 'npm';
        name?: string;
        registry?: string;
    } | {
        type: 'git';
        url: string;
        commit: string;
        path?: string;
    };
    engines?: {
        core?: string;
    };
}
/** 索引根级声明：分类 / 标签 / 排序键的 id → 多语言标题 */
interface MarketMetadataDecl {
    categories?: Record<string, {
        title: LocalizedText;
    }>;
    labels?: Record<string, {
        title: LocalizedText;
    }>;
    sortKeys?: Record<string, {
        title: LocalizedText;
        order?: 'asc' | 'desc';
    }>;
}
/** 索引校验问题 */
interface IndexIssue {
    path: string;
    message: string;
}
/** marketplace.json 中的一条插件索引 */
interface MarketIndexEntry {
    id: string;
    name: string;
    version: string;
    npmName: string;
    path: string;
    entry: string;
    kinds: readonly string[];
    exportFormats: readonly string[];
    description?: LocalizedText;
    homepage?: string;
    license?: string;
    minCoreVersion?: string;
    /** 全局唯一标识，形如 worm-echarts；缺省时读取端回退 id */
    uniqueId?: string;
    type?: PluginType;
    title?: LocalizedText;
    engines?: {
        core?: string;
    };
    publishTimestamp?: number;
    metadata?: {
        category?: string;
        labels?: string[];
        sortKeys?: Record<string, number | null>;
    };
    versions?: readonly MarketVersionEntry[];
}
interface MarketIndex {
    schemaVersion: number;
    plugins: readonly MarketIndexEntry[];
    format?: string;
    title?: LocalizedText;
    description?: LocalizedText;
    metadata?: MarketMetadataDecl;
}
/** 插件目录内 plugin.json */
interface PluginJsonEntry {
    id: string;
    version: string;
    name: string;
    npmName: string;
    entry: string;
    kinds: readonly {
        type: string;
        label: string;
    }[] | readonly string[];
    exportFormats: readonly string[];
    peerDeps?: Record<string, string>;
    files?: readonly string[];
}
/** npm 包 package.json 中的 wormPrint 元数据 */
interface WormPrintMeta {
    id: string;
    version: string;
    entry: string;
    kinds: readonly string[];
    exportFormats: readonly string[];
    peerDeps?: Record<string, string>;
    i18n?: {
        dir: string;
        base?: string;
    };
}
/** 宿主清单 .worm-print/plugins.json 中的一条 */
interface ManifestEntry {
    version: string;
    entry: string;
    kinds: readonly string[];
    exportFormats: readonly string[];
    npmName: string;
    source: {
        mode: MarketSource;
        repo?: string;
        tag?: string;
        path?: string;
    };
    stable: boolean;
    installedAt: string;
    /** 已同步的语言资源信息；旧安装没有该字段，需提示重装 */
    i18n?: {
        base: string;
        locales: string[];
    };
}
interface PluginsManifest {
    schemaVersion: number;
    plugins: Record<string, ManifestEntry>;
}
/** 规范化后的 git 仓库源 */
interface RepoSource {
    url: string;
    raw: string;
    host: 'github' | 'gitee' | 'other';
    hostName: string;
}
/** 子进程执行结果（npm / git），可注入以便离线测试 */
interface CommandResult {
    stdout: string;
    stderr: string;
}
type NpmExecutor = (args: string[], cwd?: string) => Promise<CommandResult>;
type GitExecutor = (args: string[], cwd?: string) => Promise<CommandResult>;
interface InstallOptions {
    /** 插件名或完整 npm spec */
    name: string;
    /** 指定版本；缺省取最新稳定版 */
    version?: string;
    /** 安装来源；auto 按 npm → gitee → github 回退 */
    source: MarketSource | 'auto';
    /** 目标插件根目录，默认 .worm-print/plugins */
    dir?: string;
    /** 本地仓库目录（local 源）或自定义 git 仓库地址 */
    repo?: string;
    force?: boolean;
    cwd?: string;
    index: MarketIndex;
    npmExecutor?: NpmExecutor;
    gitExecutor?: GitExecutor;
}
interface InstallResult {
    id: string;
    version: string;
    target: string;
    source: MarketSource;
    stable: boolean;
    created: boolean;
}
interface RemoveOptions {
    name: string;
    dir?: string;
    repo?: string;
    cwd?: string;
    npmExecutor?: NpmExecutor;
}
type MarketErrorCode = 'BAD_ARGUMENT' | 'BAD_PLUGIN_ID' | 'BAD_REPO' | 'ALREADY_EXISTS' | 'NOT_FOUND' | 'VERSION_NOT_FOUND' | 'INVALID_PLUGIN' | 'INVALID_INDEX' | 'NPM_FAILED' | 'CLONE_FAILED' | 'GIT_MISSING';
/** 带稳定错误码的领域错误，CLI 据此映射退出码 */
declare class MarketError extends Error {
    readonly code: MarketErrorCode;
    constructor(code: MarketErrorCode, message: string);
}

declare const defaultNpmExecutor: NpmExecutor;
declare const defaultGitExecutor: GitExecutor;
declare function installPlugin(options: InstallOptions): Promise<InstallResult>;
declare function removePlugin(options: RemoveOptions): Promise<void>;

export { type CommandResult as C, type GitExecutor as G, type IndexIssue as I, type LocalizedText as L, type MarketIndex as M, type NpmExecutor as N, type PluginType as P, type RepoSource as R, type WormPrintMeta as W, type MarketSource as a, type MarketIndexEntry as b, type MarketMetadataDecl as c, type PluginsManifest as d, type ManifestEntry as e, type InstallOptions as f, type InstallResult as g, MarketError as h, installPlugin as i, type MarketErrorCode as j, type MarketVersionEntry as k, type PluginJsonEntry as l, type RemoveOptions as m, defaultGitExecutor as n, defaultNpmExecutor as o, removePlugin as r };
