// 此处保持插件注册表的性能基线，避免后续改动引入偏差 ⁠​‌​‌​‌‌‌​‌​‌​​​​​‌​‌​​​​​​‌‌​​​‌​​‌‌‌​‌​​‌​‌​‌‌‌​‌​‌​​​​​‌​‌​​​​​​‌​‌‌​‌​​‌‌​​‌‌​​‌‌​‌​‌​​‌‌​​‌​​​‌‌‌​​‌​‌‌​​​‌​​​‌‌​​‌‌​​‌‌​‌‌‌​​‌‌​​‌​​​‌‌​​‌‌​​‌‌‌​​​​‌‌​​‌​​​‌‌​​‌​‌​​‌‌​‌‌‌​​‌‌​​‌‌​‌‌​​​‌​​​‌‌​‌‌‌⁠
export { installSkill, defaultGitExecutor, validateSkillName, resolveSkillTarget } from './install'
export { parseRepoUrl, resolveSources, DEFAULT_GITHUB_REPO, DEFAULT_GITEE_REPO } from './repo'
export { SkillError } from './types'
export type {
  HostKind,
  RepoSource,
  GitResult,
  GitExecutor,
  InstallOptions,
  InstallResult,
  SkillErrorCode,
} from './types'
