// 示例库搜索：中文模糊 + 拼音模糊（全拼 / 首字母），零运行时依赖、四宿主同源。
// PINYIN 表由本机 pypinyin 对示例库 name/desc/paper/group 的 412 个汉字离线生成，
// 多音字取常见读音；未收录的汉字按原字符降级为中文匹配。
// 本文件（apps/vue3）是唯一源，改动后运行 npm run samples:demos 同步到其余三宿主。

const PINYIN = {
  采: 'cai', 购: 'gou', 收: 'shou', 货: 'huo', 单: 'dan', 供: 'gong', 应: 'ying', 商: 'shang',
  凭: 'ping', 证: 'zheng', 抬: 'tai', 头: 'tou', 信: 'xin', 息: 'xi', 区: 'qu', 明: 'ming',
  细: 'xi', 表: 'biao', 格: 'ge', 每: 'mei', 页: 'ye', 小: 'xiao', 计: 'ji', 与: 'yu',
  整: 'zheng', 合: 'he', 用: 'yong', 于: 'yu', 验: 'yan', 多: 'duo', 分: 'fen', 横: 'heng',
  向: 'xiang', 版: 'ban', 心: 'xin', 据: 'ju', 销: 'xiao', 售: 'shou', 出: 'chu', 库: 'ku',
  金: 'jin', 额: 'e', 大: 'da', 写: 'xie', 签: 'qian', 字: 'zi', 栏: 'lan', 演: 'yan',
  示: 'shi', 纵: 'zong', 付: 'fu', 款: 'kuan', 申: 'shen', 请: 'qing', 条: 'tiao', 并: 'bing',
  输: 'shu', 本: 'ben', 审: 'shen', 批: 'pi', 跨: 'kua', 重: 'zhong', 复: 'fu', 方: 'fang',
  式: 'shi', 在: 'zai', 同: 'tong', 按: 'an', 值: 'zhi', 显: 'xian', 健: 'jian', 康: 'kang',
  体: 'ti', 检: 'jian', 报: 'bao', 告: 'gao', 面: 'mian', 模: 'mo', 板: 'ban', 封: 'feng',
  总: 'zong', 结: 'jie', 论: 'lun', 一: 'yi', 般: 'ban', 查: 'cha', 血: 'xue', 常: 'chang',
  规: 'gui', 生: 'sheng', 化: 'hua', 尿: 'niao', 影: 'ying', 像: 'xiang', 各: 'ge', 占: 'zhan',
  级: 'ji', 异: 'yi', 高: 'gao', 亮: 'liang', 数: 'shu', 成: 'cheng', 的: 'de', 图: 'tu',
  白: 'bai', 胞: 'bao', 类: 'lei', 趋: 'qu', 势: 'shi', 由: 'you', 百: 'bai', 度: 'du',
  插: 'cha', 件: 'jian', 渲: 'xuan', 染: 'ran', 长: 'zhang', 文: 'wen', 建: 'jian', 议: 'yi',
  个: 'ge', 项: 'xiang', 目: 'mu', 独: 'du', 立: 'li', 中: 'zhong', 药: 'yao', 处: 'chu',
  笺: 'jian', 材: 'cai', 流: 'liu', 排: 'pai', 布: 'bu', 行: 'xing', 列: 'lie', 名: 'ming',
  自: 'zi', 动: 'dong', 两: 'liang', 且: 'qie', 味: 'wei', 换: 'huan', 不: 'bu', 切: 'qie',
  词: 'ci', 元: 'yuan', 共: 'gong', 套: 'tao', 达: 'da', 边: 'bian', 距: 'ju', 门: 'men',
  诊: 'zhen', 无: 'wu', 框: 'kuang', 循: 'xun', 环: 'huan', 品: 'pin', 内: 'nei', 嵌: 'qian',
  右: 'you', 对: 'dui', 齐: 'qi', 量: 'liang', 法: 'fa', 组: 'zu', 以: 'yi', 下: 'xia',
  为: 'wei', 空: 'kong', 防: 'fang', 篡: 'cuan', 改: 'gai', 斜: 'xie', 线: 'xian', 作: 'zuo',
  尾: 'wei', 素: 'su', 随: 'sui', 紧: 'jin', 邻: 'lin', 跟: 'gen', 国: 'guo', 标: 'biao',
  含: 'han', 二: 'er', 维: 'wei', 码: 'ma', 型: 'xing', 疗: 'liao', 医: 'yi', 师: 'shi',
  展: 'zhan', 平: 'ping', 视: 'shi', 觉: 'jue', 驱: 'qu', 末: 'mo', 天: 'tian', 快: 'kuai',
  递: 'di', 电: 'dian', 子: 'zi', 联: 'lian', 运: 'yun', 寄: 'ji', 双: 'shuang', 地: 'di',
  定: 'ding', 义: 'yi', 纸: 'zhi', 综: 'zong', 例: 'li', 时: 'shi', 片: 'pian', 形: 'xing',
  极: 'ji', 限: 'xian', 测: 'ce', 试: 'shi', 超: 'chao', 预: 'yu', 算: 'suan', 移: 'yi',
  堆: 'dui', 叠: 'die', 簇: 'cu', 集: 'ji', 扣: 'kou', 绑: 'bang', 份: 'fen', 看: 'kan',
  懂: 'dong', 口: 'kou', 径: 'jing', 保: 'bao', 留: 'liu', 符: 'fu', 关: 'guan', 溢: 'yi',
  及: 'ji', 设: 'she', 坐: 'zuo', 费: 'fei', 住: 'zhu', 院: 'yuan', 患: 'huan', 者: 'zhe',
  笔: 'bi', 操: 'cao', 员: 'yuan', 校: 'xiao', 系: 'xi', 统: 'tong', 眉: 'mei', 脚: 'jiao',
  呈: 'cheng', 现: 'xian', 称: 'cheng', 打: 'da', 印: 'yin', 秤: 'cheng', 价: 'jia', 净: 'jing',
  鲜: 'xian', 散: 'san', 装: 'zhuang', 即: 'ji', 枚: 'mei', 架: 'jia', 促: 'cu', 划: 'hua',
  原: 'yuan', 开: 'kai', 启: 'qi', 拼: 'pin', 后: 'hou', 张: 'zhang', 可: 'ke', 铺: 'pu',
  资: 'zi', 产: 'chan', 备: 'bei', 固: 'gu', 编: 'bian', 号: 'hao', 部: 'bu', 责: 'ze',
  任: 'ren', 人: 'ren', 置: 'zhi', 日: 'ri', 期: 'qi', 卷: 'juan', 仓: 'cang', 储: 'chu',
  物: 'wu', 料: 'liao', 次: 'ci', 到: 'dao', 宽: 'kuan', 池: 'chi', 块: 'kuai', 四: 'si',
  栅: 'zha', 全: 'quan', 黑: 'hei', 倍: 'bei', 率: 'lv', 取: 'qu', 消: 'xiao', 其: 'qi',
  余: 'yu', 声: 'sheng', 致: 'zhi', 零: 'ling', 票: 'piao', 店: 'dian', 支: 'zhi', 找: 'zhao',
  发: 'fa', 连: 'lian', 续: 'xu', 容: 'rong', 热: 're', 敏: 'min', 混: 'hun', 档: 'dang',
  逐: 'zhu', 带: 'dai', 上: 'shang', 把: 'ba', 直: 'zhi', 接: 'jie', 进: 'jin', 经: 'jing',
  注: 'zhu', 入: 'ru', 画: 'hua', 浏: 'liu', 览: 'lan', 器: 'qi', 服: 'fu', 务: 'wu',
  端: 'duan', 三: 'san', 肉: 'rou', 眼: 'yan', 确: 'que', 认: 'ren', 是: 'shi', 否: 'fou',
  针: 'zhen', 指: 'zhi', 位: 'wei', 正: 'zheng', 构: 'gou', 首: 'shou', 便: 'bian', 等: 'deng',
  柱: 'zhu', 状: 'zhuang', 饼: 'bing', 句: 'ju', 样: 'yang', 别: 'bie', 源: 'yuan', 机: 'ji',
  离: 'li', 只: 'zhi', 族: 'zu', 传: 'chuan', 缺: 'que', 失: 'shi', 回: 'hui', 退: 'tui',
  照: 'zhao', 真: 'zhen', 效: 'xiao', 导: 'dao', 基: 'ji', 底: 'di', 使: 'shi', 站: 'zhan',
  点: 'dian', 路: 'lu', 风: 'feng', 加: 'jia', 载: 'zai', 登: 'deng', 记: 'ji', 勾: 'gou',
  选: 'xuan', 质: 'zhi', 刻: 'ke', 暂: 'zan', 网: 'wang', 前: 'qian', 缀: 'zhui', 耳: 'er',
  舍: 'she', 槽: 'cao', 补: 'bu', 局: 'ju', 实: 'shi', 宿: 'su', 主: 'zhu', 提: 'ti',
  静: 'jing', 态: 'tai', 属: 'shu', 性: 'xing',
}

/** 归一化：小写、去空格与常见分隔符；中文原样保留。 */
const strip = value => String(value ?? '').toLowerCase().replace(/[\s\-_/·、，。,.]/g, '')

/** 顺序子序列匹配：'cgsd' 可命中 'cgshd' 这类首字母串。 */
function subsequence(needle, haystack) {
  if (!needle) return true
  let i = 0
  for (const ch of haystack) {
    if (ch === needle[i]) i += 1
    if (i === needle.length) return true
  }
  return false
}

/** 单个字段的三条索引串：原文、全拼、首字母。 */
function buildIndex(text, allowSubsequence) {
  const value = String(text ?? '')
  let full = ''
  let initials = ''
  for (const ch of value) {
    const p = PINYIN[ch]
    if (!p) continue
    full += p
    initials += p[0]
  }
  return { raw: strip(value), full, initials, allowSubsequence }
}

// 子序列只用于名称：简介是长句，长首字母串上任意短字母串都能凑出子序列，会退化成几乎全命中。
function matches(index, q) {
  return index.some(part =>
    part.raw.includes(q) || part.initials.includes(q) || part.full.includes(q)
    || (part.allowSubsequence && (subsequence(q, part.raw) || subsequence(q, part.initials))),
  )
}

/**
 * 预建索引并返回过滤器：filter(query, group) 按示例库原顺序返回命中项。
 * group 沿用示例库页签口径（'全部' 不过滤）；空 query 命中全部。
 */
export function createSampleMatcher(samples) {
  const entries = samples.map(sample => ({
    sample,
    index: [buildIndex(sample.name, true), buildIndex(sample.desc, false)],
  }))
  return {
    filter(query, group = '全部') {
      const q = strip(query)
      return entries
        .filter(({ sample, index }) =>
          (group === '全部' || sample.group === group) && matches(index, q))
        .map(({ sample }) => sample)
    },
  }
}
