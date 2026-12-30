#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
校验 worm-print-platform / worm-vue3-print 模板 JSON 能否安全出纸（不依赖任何第三方库）。

用法：
    python3 validate_template.py output.template.json
    python3 validate_template.py output.template.json --json   # 机器可读输出

校验项（对应渲染管线的硬规则，踩过的坑都在这）：
  1. 结构：paperSize / orientation / margins / elements 三要素，或多页 {pages:[...]}
  2. 内容区：纸宽高 − 四边边距 − 页眉页脚高度
  3. 元素越界：left+width / top+height 超出内容区
  4. 分页安全余量：固定纸纵向留 2mm（引擎内建 SAFETY_MARGIN），贴边会被判到第二页；
     拼版模板更会直接报「拼版要求每份标签恰好 1 页」
  5. 表格：列宽和 == 元素宽、行高和 == 元素高、每行单元格数 == 列数；
     网格行（type=grid）的行序、前缀列/每记录格数、固定/动态行数约束
  6. 拼版：连续纸不支持、列数是否超出目标纸可用宽、标签是否超出可用高
  7. 表达式：{} 是否配对、函数名是否在已知清单内
  8. 分页属性：pagination.pageable=false 不是「每页固定」，普通正文设了会被表格长高覆盖；
     每页固定应使用 fixed:true
  9. 嵌套容器：布局容器（overflow=hidden）内子项按自身宽高流式排布后是否超出可视区
 10. 数据源口径：dataSourceVersion=2 的模板要求所有 dataSource 为 {expr} 表达式、flowList 显式声明数据源
 11. 页面级规则：页面 visible 必须为布尔；页面 rules 目标仅允许
     visible / pageBackground / watermark.color / watermark.text / watermark.visible / watermark.opacity，
     字面值按类型、范围与安全颜色校验（= 表达式推迟到运行期）

退出码：0 = 无 ERROR；1 = 存在 ERROR。
"""

import json
import math
import re
import sys
from typing import Any, Dict, List, Optional, Tuple

# 纸张预设（mm）；连续纸/小票纸的高度只是设计画布高度，出纸按内容推导
PAPER_DIMENSIONS = {
    'A4': (210, 297),
    'A3': (297, 420),
    'A5': (148, 210),
    'Letter': (216, 279),
    'Legal': (216, 356),
    'DOT_FULL': (241, 279.4),
    'DOT_HALF': (241, 139.7),
    'DOT_THIRD': (241, 93.1),
    'LABEL_80X60': (80, 60),
    'LABEL_60X40': (60, 40),
    'LABEL_40X30': (40, 30),
    'THERMAL_57': (57, 297),
    'THERMAL_80': (80, 297),
    'THERMAL_110': (110, 297),
    'CUSTOM': (210, 297),
    'CONTINUOUS': (80, 297),
}
CONTINUOUS_PAPERS = {'CONTINUOUS', 'THERMAL_57', 'THERMAL_80', 'THERMAL_110'}

# 分页引擎的安全余量（mm）：内容底边必须离版心底边至少这么远
SAFETY_MARGIN = 2.0
# 浮点容差
EPS = 0.01

KNOWN_FUNCTIONS = {
    'MONEY', 'CONCAT', 'IF', 'FORMAT', 'SUBSTR', 'LEN', 'ROUND', 'NOW',
    'IFEMPTY', 'PAD', 'REPLACE', 'JSON', 'DATE', 'UPPER',
    'ADD', 'SUB', 'MUL', 'DIV',
    'ROUNDUP', 'CEIL', 'ROUNDDOWN', 'FLOOR', 'ROUNDBANK',
    'SUM', 'AVG', 'COUNT', 'MIN', 'MAX',
}
KNOWN_SYSTEM_VARS = {'pageIndex', 'totalPages', 'printDate', 'printTime'}


class Report:
    def __init__(self) -> None:
        self.items: List[Dict[str, str]] = []

    def add(self, level: str, scope: str, message: str) -> None:
        self.items.append({'level': level, 'scope': scope, 'message': message})

    def error(self, scope: str, message: str) -> None:
        self.add('ERROR', scope, message)

    def warn(self, scope: str, message: str) -> None:
        self.add('WARN', scope, message)

    @property
    def error_count(self) -> int:
        return sum(1 for i in self.items if i['level'] == 'ERROR')


def paper_mm(t: Dict[str, Any]) -> Optional[Tuple[float, float]]:
    """取纸张实际宽高（mm），横向互换；CUSTOM 用 customWidth/customHeight"""
    size = t.get('paperSize')
    if size == 'CUSTOM':
        w = t.get('customWidth')
        h = t.get('customHeight')
        if not (isinstance(w, (int, float)) and isinstance(h, (int, float)) and w > 0 and h > 0):
            return None
        width, height = float(w), float(h)
    else:
        dim = PAPER_DIMENSIONS.get(size)
        if not dim:
            return None
        width, height = dim
    if t.get('orientation') == 'landscape' and size not in CONTINUOUS_PAPERS:
        width, height = height, width
    return width, height


def check_expressions(report: Report, scope: str, text: Optional[str]) -> None:
    """{} 配对 + 已知函数/变量名"""
    if not isinstance(text, str) or '{' not in text:
        return
    depth = 0
    for ch in text:
        if ch == '{':
            depth += 1
        elif ch == '}':
            depth -= 1
            if depth < 0:
                report.error(scope, '表达式 {} 不配对（多余的 }}）：{}'.format('{}', text[:60]))
                return
    if depth != 0:
        report.error(scope, '表达式大括号未闭合：{}'.format(text[:60]))
        return
    # 提取 { ... } 内的函数调用名与首层变量
    buf = ''
    depth = 0
    for ch in text:
        if ch == '{':
            depth += 1
            buf = ''
            continue
        if ch == '}':
            depth -= 1
            inner = buf.strip()
            head = inner.split('(')[0].strip().lstrip('!')
            if '(' in inner and head and head.isupper() and head not in KNOWN_FUNCTIONS:
                report.warn(scope, '未知表达式函数 {}（已知：{}）：{}'.format(
                    head, '/'.join(sorted(KNOWN_FUNCTIONS)), inner[:60]))
            elif '(' not in inner:
                root = inner.split('.')[0].strip()
                if root and root not in KNOWN_SYSTEM_VARS and not root.replace('_', '').isalnum():
                    report.warn(scope, '可疑表达式：{}'.format(inner[:60]))
            buf = ''
            continue
        if depth > 0:
            buf += ch


ROW_TYPES = ('header', 'data', 'grid', 'subtotal', 'footer', 'summary')
IMAGE_FITS = ('contain', 'cover', 'fill', 'none', 'scale-down')


def check_pagination(report: Report, scope: str, el: Dict[str, Any], o: Dict[str, Any]) -> None:
    """分页属性：pageable=false 不是「每页固定」，普通正文设了会在表格长高后被覆盖。"""
    pag = o.get('pagination')
    if isinstance(pag, dict) and pag.get('pageable') is False and o.get('fixed') is not True:
        report.warn(scope, 'pagination.pageable=false：不参与分页，始终停在设计坐标（不是每页固定）。'
                            '表格按数据长高后可能压住它；要每页固定请用 fixed:true，普通正文请删除该配置')
    if o.get('fixed') is True and o.get('repeatOnEveryPage') is True:
        report.warn(scope, 'fixed 与 repeatOnEveryPage 同时为 true：fixed 优先，仅按每页固定处理')


def check_content_options(report: Report, scope: str, el: Dict[str, Any], o: Dict[str, Any]) -> None:
    etype = el.get('type')
    if etype == 'image':
        fit = o.get('fit')
        if fit and fit not in IMAGE_FITS:
            report.warn(scope, '图片 fit 档位 {} 非法（可选 {}）'.format(fit, '/'.join(IMAGE_FITS)))
    pad = [o.get(k) for k in ('contentPaddingTop', 'contentPaddingRight', 'contentPaddingBottom', 'contentPaddingLeft')]
    if any(isinstance(v, (int, float)) and v < 0 for v in pad):
        report.warn(scope, '内容内边距不能为负（负数按 0 处理）')
    if etype not in ('text', 'longText', 'checkboxLabel') and any(v for v in pad):
        report.warn(scope, '内容内边距只服务 text / longText / checkboxLabel；{} 不消费，出纸看不出效果'.format(etype))
    flow_pad = [o.get(k) for k in ('flowPaddingTop', 'flowPaddingRight', 'flowPaddingBottom', 'flowPaddingLeft')]
    if etype == 'flowList' and any(flow_pad) and o.get('flowLayoutMode', 'fixed') != 'dynamic':
        report.warn(scope, 'flowPadding* 只在 flowList 的 dynamic 布局模式生效（当前 fixed）')


def check_table(report: Report, scope: str, options: Dict[str, Any]) -> None:
    cols = options.get('tableColWidths') or []
    rows = options.get('tableRows') or []
    width = options.get('width', 0)
    height = options.get('height', 0)
    if not cols:
        report.error(scope, '表格缺少 tableColWidths')
        return
    # 列宽/行高与元素框不一致时，设计器加载会按「实际渲染出的列宽/行高」回写元素尺寸
    # （TableElement 实测如此），因此这里只提示、不判死：
    # 但拼版标签的高度变化会改变拼版几何，需自行确认仍放得下。
    col_sum = sum(float(c) for c in cols)
    if abs(col_sum - float(width)) > EPS:
        report.warn(scope, '表格列宽和 {:.2f}mm ≠ 元素宽度 {:.2f}mm；设计器加载时会按列宽回写宽度'.format(
            col_sum, float(width)))
    grid_rows = [r for r in rows if r.get('type') == 'grid']
    # 有数据源 / 分页 / 网格行时，元素高度只是首页预留，模板行高和不等是正常形态
    paginated = bool(options.get('tablePagination', {}).get('enabled')) or bool(grid_rows) or bool(options.get('dataSource'))
    row_sum = sum(float(r.get('height', 0)) for r in rows)
    if rows and not paginated and abs(row_sum - float(height)) > EPS:
        report.warn(scope, '表格行高和 {:.2f}mm ≠ 元素高度 {:.2f}mm；设计器加载时会按实际行高回写高度'.format(
            row_sum, float(height)))
    for i, r in enumerate(rows):
        n = len(r.get('cells', []))
        if n != len(cols):
            report.error(scope, '表格第 {} 行单元格数 {} ≠ 列数 {}（含合并占位格）'.format(i + 1, n, len(cols)))
        if r.get('type') not in ROW_TYPES:
            report.error(scope, '表格第 {} 行类型 {} 非法'.format(i + 1, r.get('type')))
        for c in r.get('cells', []):
            cell_scope = '{} 行{}'.format(scope, i + 1)
            check_expressions(report, cell_scope, c.get('formatter'))
            mode = c.get('mergeSameValueMode')
            if mode is not None:
                if mode not in ('merge', 'hideDuplicate'):
                    report.error(cell_scope, 'mergeSameValueMode 非法（仅支持 merge / hideDuplicate）：{}'.format(mode))
                elif not c.get('mergeSameValue'):
                    report.warn(cell_scope, '声明了 mergeSameValueMode 但未启用 mergeSameValue: true（该模式不会生效）')
    check_table_grid(report, scope, options, rows, len(cols))
    # 只有声明了 dataSource 才要求可迭代行；纯 header 行的表格是常见的「栅格排版」用法（单据抬头），不算问题
    if options.get('dataSource') and not any(r.get('type') in ('data', 'grid') for r in rows):
        report.warn(scope, '已声明 dataSource 但没有 data / grid 行（明细不会迭代）')


def check_table_grid(report: Report, scope: str, options: Dict[str, Any], rows: List[Dict[str, Any]], ncol: int) -> None:
    grid_rows = [r for r in rows if r.get('type') == 'grid']
    if not grid_rows:
        return
    mode = options.get('tableGridMode', 'fixed')
    if mode not in ('fixed', 'dynamic'):
        report.error(scope, 'tableGridMode 只能是 fixed 或 dynamic（当前 {}）'.format(mode))
    prefix = options.get('tableGridPrefixColumns', 0)
    group = options.get('tableGridCellsPerRecord', 1)
    if not isinstance(prefix, int) or prefix < 0:
        report.error(scope, 'tableGridPrefixColumns 必须是 ≥0 的整数')
        prefix = 0
    if not isinstance(group, int) or group < 1:
        report.error(scope, 'tableGridCellsPerRecord 必须是 ≥1 的整数')
        group = 1
    if prefix + group > ncol:
        report.error(scope, '前缀列 {} + 每记录格数 {} 超过列数 {}'.format(prefix, group, ncol))
    elif (ncol - prefix) % group:
        report.warn(scope, '循环区列数 {} 不能被每记录格数 {} 整除，尾部会留空位'.format(ncol - prefix, group))
    if mode == 'dynamic' and len(grid_rows) != 1:
        report.error(scope, 'dynamic 网格只能有 1 行 grid 模板（当前 {} 行）；每页行数用 tableGridRowsPerPage'.format(len(grid_rows)))
    if mode == 'dynamic':
        rpp = options.get('tableGridRowsPerPage', 1)
        if not isinstance(rpp, int) or rpp < 1:
            report.error(scope, 'tableGridRowsPerPage 必须是 ≥1 的整数')
    order = [r.get('type') for r in rows]
    first, last = order.index('grid'), len(order) - 1 - order[::-1].index('grid')
    if any(t != 'header' for t in order[:first]) or any(t != 'footer' for t in order[last + 1:]):
        report.error(scope, '表格行顺序必须是 header* → grid* → footer*')
    for r in grid_rows:
        if r.get('repeatOnPage'):
            report.warn(scope, 'grid 行的 repeatOnPage 会被忽略（需要每页重复请放在 footer 行或整表 repeatOnEveryPage）')
        for ci, c in enumerate(r.get('cells', [])):
            span = int(c.get('colspan') or 1)
            if (c.get('colspan') or c.get('rowspan')) and ci + span > prefix:
                report.error(scope, 'grid 行的 colspan/rowspan 只能落在前缀列内')
            if (c.get('mergeSameValue') or c.get('mergeSameValueMode') is not None) and ci >= prefix:
                report.error(scope, 'grid 行的 mergeSameValue/mergeSameValueMode 只能用于前缀列')
            if c.get('gridMaxSpan') is not None:
                if not options.get('tableGridAllowSpan') or group != 1 or (c.get('cellType') or 'text') != 'text':
                    report.warn(scope, 'gridMaxSpan 只在 tableGridAllowSpan=true、每记录 1 格且文本单元格时生效')


def check_tiling(report: Report, t: Dict[str, Any]) -> None:
    cfg = t.get('tiling') or {}
    if not cfg.get('enabled'):
        return
    scope = '拼版'
    if t.get('paperSize') in CONTINUOUS_PAPERS:
        report.error(scope, '连续纸/小票纸不支持拼版打印')
    sheet_key = cfg.get('sheetPaperSize', 'A4')
    if sheet_key == 'CUSTOM':
        sw, sh = cfg.get('sheetCustomWidth'), cfg.get('sheetCustomHeight')
        if not (isinstance(sw, (int, float)) and isinstance(sh, (int, float)) and sw > 0 and sh > 0):
            report.error(scope, '拼版自定义目标纸宽高必须是大于 0 的数值（mm）')
            return
        sheet_w, sheet_h = float(sw), float(sh)
    else:
        dim = PAPER_DIMENSIONS.get(sheet_key)
        if not dim:
            report.error(scope, '未知拼版目标纸张：{}'.format(sheet_key))
            return
        sheet_w, sheet_h = dim
    if cfg.get('sheetOrientation') == 'landscape':
        sheet_w, sheet_h = sheet_h, sheet_w

    m = cfg.get('sheetMargin', {})
    margin = {k: float(m.get(k, 10)) for k in ('top', 'right', 'bottom', 'left')}
    avail_w = sheet_w - margin['left'] - margin['right']
    avail_h = sheet_h - margin['top'] - margin['bottom']
    label = paper_mm(t)
    if not label:
        report.error(scope, '无法解析标签纸张尺寸：{}'.format(t.get('paperSize')))
        return
    label_w, label_h = label
    gap_x = float(cfg.get('gapX', 2))
    gap_y = float(cfg.get('gapY', 2))
    columns = cfg.get('columns', 2)
    if not isinstance(columns, int) or columns < 1:
        report.error(scope, '拼版列数必须是大于 0 的整数')
        return
    max_columns = math.floor((avail_w + gap_x) / (label_w + gap_x)) if label_w + gap_x > 0 else 0
    if columns > max_columns:
        need = columns * label_w + (columns - 1) * gap_x
        report.error(scope, '列数 {} 超出纸面可用宽度 {:.1f}mm：最多 {} 列；当前需 {:.1f}mm'.format(
            columns, avail_w, max_columns, need))
    rows_fit = math.floor((avail_h + gap_y) / (label_h + gap_y)) if label_h + gap_y > 0 else 0
    if rows_fit < 1:
        report.error(scope, '标签高度 {:.1f}mm 超出纸面可用高度 {:.1f}mm，每张 0 行'.format(label_h, avail_h))


def _nested_flow_children(children: List[Any]) -> List[Tuple[Optional[float], Optional[float], str]]:
    """与 core 布局容器同口径：真实尺寸在 options.width/height，缺省宽=内宽、高=5mm。"""
    out: List[Tuple[Optional[float], Optional[float], str]] = []
    for c in children:
        if not isinstance(c, dict):
            continue
        o = c.get('options') or {}
        w = o.get('width', c.get('width'))
        h = o.get('height', c.get('height'))
        label = o.get('formatter') or o.get('text') or (c.get('printElementType') or {}).get('title') or '子元素'
        out.append((w if isinstance(w, (int, float)) else None,
                    h if isinstance(h, (int, float)) else None,
                    str(label)[:20]))
    return out


def check_cell_children(report: Report, scope: str, o: Dict[str, Any]) -> None:
    """区块（cell）内子项是否超出可视区：按 core 的区块流式排布同口径估算。"""
    if o.get('dataSource'):
        return
    width, height = float(o.get('width') or 0), float(o.get('height') or 0)
    if width <= 0 or height <= 0:
        return
    padding = float(o.get('padding', 0) or 0)
    inner_w = max(0.0, width - 2 * padding)
    inner_h = max(0.0, height - 2 * padding)
    gap_x = float(o.get('gapX', 1) or 0)
    gap_y = float(o.get('gapY', 0) or 0)
    item_h = float(o.get('itemHeight', 8) or 8)
    column = o.get('direction') == 'column'
    children = _nested_flow_children(o.get('children') or [])
    if column:
        top = 0.0
        for idx, (_w, h, label) in enumerate(children, 1):
            child_h = h if h is not None else item_h
            if top + child_h > inner_h + EPS:
                report.error(scope, '嵌套子元素超出区块可视区：第{}项「{}」纵{:.2f}+{:.2f} > 内高 {:.2f}mm（溢出 {:.2f}mm）'.format(
                    idx, label, top, child_h, inner_h, top + child_h - inner_h))
            top += child_h + gap_y
        return
    columns = max(1, int(o.get('columns', 4) or 4))
    col_unit = (inner_w - (columns - 1) * gap_x) / columns
    used = 0
    top = 0.0
    row_max = 0.0
    for idx, (w, h, label) in enumerate(children, 1):
        need = w if w is not None else col_unit
        span = max(1, int(math.ceil(need / max(col_unit, 1e-6))))
        span = min(columns, span)
        if used > 0 and used + span > columns:
            used = 0
            top += row_max + gap_y
            row_max = 0.0
        child_h = h if h is not None else item_h
        if top + child_h > inner_h + EPS:
            report.error(scope, '嵌套子元素超出区块可视区：第{}项「{}」纵{:.2f}+{:.2f} > 内高 {:.2f}mm（溢出 {:.2f}mm）'.format(
                idx, label, top, child_h, inner_h, top + child_h - inner_h))
        used += span
        row_max = max(row_max, child_h)


def check_nested_overflow(report: Report, scope: str, node: Any) -> None:
    """递归检查区块子项（含表格单元格内的嵌套容器）。"""
    if isinstance(node, list):
        for item in node:
            check_nested_overflow(report, scope, item)
        return
    if not isinstance(node, dict):
        return
    o = node.get('options')
    kind = (node.get('printElementType') or {}).get('type') or node.get('type')
    if isinstance(o, dict) and isinstance(o.get('children'), list) and o['children']:
        if kind == 'cell':
            check_cell_children(report, scope, o)
        for child in o['children']:
            check_nested_overflow(report, scope, child)
    if isinstance(o, dict):
        for row in o.get('tableRows') or []:
            for cell in (row.get('cells') or []):
                for child in (cell.get('children') or []):
                    check_nested_overflow(report, scope, child)


def check_data_source_rules(report: Report, scope: str, node: Any, strict: bool) -> None:
    """新规模板（dataSourceVersion=2）的数据源口径：dataSource 必须是 {expr}，flowList 显式声明。"""
    if not strict:
        return
    if isinstance(node, list):
        for item in node:
            check_data_source_rules(report, scope, item, strict)
        return
    if not isinstance(node, dict):
        return
    o = node.get('options')
    if not isinstance(o, dict):
        return
    kind = (node.get('printElementType') or {}).get('type') or node.get('type')
    ds = o.get('dataSource')
    if ds is not None:
        text = ds.strip() if isinstance(ds, str) else ''
        if not (text.startswith('{') and text.endswith('}')):
            report.error(scope, 'dataSourceVersion=2 要求数据源写为 {{expr}} 表达式（当前 {!r}）'.format(ds))
    elif kind == 'flowList':
        report.error(scope, 'dataSourceVersion=2 要求流式列表显式声明 {expr} 数据源')
    for child in o.get('children') or []:
        check_data_source_rules(report, scope, child, strict)
    for row in o.get('tableRows') or []:
        for cell in row.get('cells') or []:
            for child in cell.get('children') or []:
                check_data_source_rules(report, scope, child, strict)


def check_dynamic_property_ban(report: Report, scope: str, node: Any, strict: bool, path: str = '', depth: int = 0) -> None:
    """禁用 dynamic 属性表达式：strict 模板报 ERROR，存量模板报 WARN。"""
    if depth > 20:
        return
    if isinstance(node, list):
        for i, item in enumerate(node):
            check_dynamic_property_ban(report, scope, item, strict, '{}[{}]'.format(path, i), depth + 1)
        return
    if not isinstance(node, dict):
        return
    if 'dynamic' in node and node['dynamic'] is not None:
        message = ('禁止使用动态属性 {}：改用 rules（when + set，表达式值以 = 开头）与内容表达式 formatter/dataSource'.format(
            (path + '.dynamic') if path else 'dynamic'))
        if strict:
            report.error(scope, message)
        else:
            report.warn(scope, message)
    for key, value in node.items():
        check_dynamic_property_ban(report, scope, value, strict,
                                   '{}.{}'.format(path, key) if path else str(key), depth + 1)


PAGE_RULE_TARGETS = {
    'visible', 'pageBackground', 'watermark.color', 'watermark.text',
    'watermark.visible', 'watermark.opacity',
}
RULE_OPERATORS = {
    'eq', 'neq', 'gt', 'gte', 'lt', 'lte',
    'in', 'notIn', 'contains', 'startsWith', 'endsWith',
    'empty', 'notEmpty',
}
FORBIDDEN_SEGMENTS = {'__proto__', 'prototype', 'constructor'}
UNSAFE_CSS_RE = re.compile(r'[;{}]|url\s*\(|expression\s*\(|javascript\s*:', re.I)
SAFE_COLOR_RE = re.compile(
    r'^(#[0-9a-fA-F]{3,8}|(?:rgb|rgba|hsl|hsla)\(\s*[\d.\s,%/+-]+\s*\)|'
    r'var\(--[a-zA-Z0-9_-]+\)|[a-zA-Z]{2,32})$')


def _check_rule_condition(report: Report, scope: str, cond: Any, depth: int = 1) -> None:
    if depth > 5:
        report.error(scope, '页面规则条件嵌套深度超限（最多 5 层）')
        return
    if isinstance(cond, str):
        if not cond.strip():
            report.error(scope, '页面规则条件表达式不能为空')
        return
    if not isinstance(cond, dict):
        report.error(scope, '页面规则 when 必须是表达式字符串或条件对象')
        return
    if 'logic' in cond:
        if cond.get('logic') not in ('and', 'or'):
            report.error(scope, '页面规则条件组 logic 只能是 and 或 or')
        if 'not' in cond and not isinstance(cond.get('not'), bool):
            report.error(scope, '页面规则条件组 not 必须是布尔值')
        children = cond.get('conditions')
        if not isinstance(children, list) or not children:
            report.error(scope, '页面规则条件组 conditions 必须是非空数组')
            return
        for child in children:
            _check_rule_condition(report, scope, child, depth + 1)
        return
    field = cond.get('field')
    if not isinstance(field, str) or not field:
        report.error(scope, '页面规则条件缺少 field')
    elif any(not seg or seg in FORBIDDEN_SEGMENTS for seg in field.split('.')):
        report.error(scope, '页面规则条件字段禁止引用原型链或空路径：{}'.format(field))
    op = cond.get('op')
    if op not in RULE_OPERATORS:
        report.error(scope, '页面规则条件运算符非法：{}'.format(op))
    elif op in ('in', 'notIn') and not isinstance(cond.get('value'), list):
        report.error(scope, '页面规则条件运算符 {} 的比较值必须是数组'.format(op))


def _check_page_target_literal(report: Report, scope: str, key: str, value: Any) -> None:
    if key in ('visible', 'watermark.visible'):
        if not isinstance(value, bool):
            report.error(scope, '页面规则目标 {} 需要布尔值（当前 {!r}）'.format(key, value))
        return
    if key == 'watermark.opacity':
        if not isinstance(value, (int, float)) or isinstance(value, bool) or not math.isfinite(value) \
                or value < 0 or value > 1:
            report.error(scope, '页面规则目标 watermark.opacity 需要 0~1 的有限数字（当前 {!r}）'.format(value))
        return
    if key == 'watermark.text':
        if not isinstance(value, str):
            report.error(scope, '页面规则目标 watermark.text 需要字符串（当前 {!r}）'.format(value))
        return
    if key in ('pageBackground', 'watermark.color'):
        if not isinstance(value, str) or not value.strip():
            report.error(scope, '页面规则目标 {} 需要非空字符串（当前 {!r}）'.format(key, value))
            return
        trimmed = value.strip()
        if UNSAFE_CSS_RE.search(trimmed) or not SAFE_COLOR_RE.match(trimmed):
            report.error(scope, '页面规则目标 {} 颜色值不安全或非法：{}'.format(key, value[:60]))


def check_page_rules(report: Report, scope: str, t: Dict[str, Any]) -> None:
    """页面级 visible / rules 校验：目标仅限页面白名单，字面值按类型与范围校验。"""
    if 'visible' in t and not isinstance(t.get('visible'), bool):
        report.error(scope, '页面 visible 必须是布尔值')
    rules = t.get('rules')
    if rules is None:
        return
    if not isinstance(rules, list):
        report.error(scope, '页面 rules 必须是数组')
        return
    if len(rules) > 50:
        report.error(scope, '页面规则数量超限（{} > 50）'.format(len(rules)))
    for i, rule in enumerate(rules):
        item_scope = '{} 页面规则#{}'.format(scope, i + 1)
        if not isinstance(rule, dict):
            report.error(item_scope, '页面规则必须是对象')
            continue
        for key in ('id', 'name'):
            if key in rule and not isinstance(rule.get(key), str):
                report.error(item_scope, '页面规则 {} 必须是字符串'.format(key))
        for key in ('enabled', 'stopOnMatch'):
            if key in rule and not isinstance(rule.get(key), bool):
                report.error(item_scope, '页面规则 {} 必须是布尔值'.format(key))
        if 'when' not in rule:
            report.error(item_scope, '页面规则缺少 when')
        else:
            _check_rule_condition(report, item_scope, rule.get('when'))
        patch = rule.get('set')
        if not isinstance(patch, dict):
            report.error(item_scope, '页面规则 set 必须是对象')
            continue
        for key, value in patch.items():
            if key not in PAGE_RULE_TARGETS:
                report.error(item_scope, '页面规则不支持目标属性 {}（仅允许 {}）'.format(
                    key, ' / '.join(sorted(PAGE_RULE_TARGETS))))
                continue
            if isinstance(value, str) and value.startswith('='):
                continue
            _check_page_target_literal(report, item_scope, key, value)


def check_page(report: Report, t: Dict[str, Any], label: str, strict: bool = False) -> None:
    if not isinstance(t, dict):
        report.error(label, '页面不是对象')
        return
    for key in ('paperSize', 'orientation', 'margins', 'elements'):
        if key not in t:
            report.error(label, '缺少关键字段 {}'.format(key))
    if not isinstance(t.get('elements'), list):
        report.error(label, 'elements 必须是数组')
        return

    dim = paper_mm(t)
    if not dim:
        report.error(label, '无法解析纸张尺寸：{}（CUSTOM 需 customWidth/customHeight）'.format(t.get('paperSize')))
        return
    paper_w, paper_h = dim
    m = t.get('margins', {})
    margin = {k: float(m.get(k, 0)) for k in ('top', 'right', 'bottom', 'left')}
    header_h = float((t.get('header') or {}).get('height', 0))
    footer_h = float((t.get('footer') or {}).get('height', 0))
    avail_w = paper_w - margin['left'] - margin['right']
    avail_h = paper_h - margin['top'] - margin['bottom'] - header_h - footer_h
    if avail_w <= 0 or avail_h <= 0:
        report.error(label, '版心被边距/页眉页脚吃光：可用 {:.1f}×{:.1f}mm'.format(avail_w, avail_h))
        return

    continuous = t.get('paperSize') in CONTINUOUS_PAPERS
    bottom_limit = avail_h if continuous else avail_h - SAFETY_MARGIN

    check_data_source_rules(report, label, t['elements'], strict)
    for zone in ('header', 'footer'):
        check_data_source_rules(report, '{} {}'.format(label, zone), (t.get(zone) or {}).get('elements') or [], strict)
    check_dynamic_property_ban(report, label, t, strict)
    check_page_rules(report, label, t)

    for i, el in enumerate(t['elements']):
        o = el.get('options', {})
        scope = '{} 元素#{} {}'.format(label, i + 1, el.get('type', '?'))
        left, top = float(o.get('left', 0)), float(o.get('top', 0))
        width, height = float(o.get('width', 0)), float(o.get('height', 0))
        if left < -EPS or top < -EPS:
            report.warn(scope, '坐标为负：left={} top={}'.format(left, top))
        if left + width > avail_w + EPS:
            report.error(scope, '横向越界：{:.2f}+{:.2f} > 可用宽 {:.2f}mm'.format(left, width, avail_w))
        if top + height > avail_h + EPS:
            report.error(scope, '纵向越界：{:.2f}+{:.2f} > 可用高 {:.2f}mm'.format(top, height, avail_h))
        elif not continuous and top + height > bottom_limit + EPS:
            report.warn(scope, '内容底边 {:.2f}mm 距版心底边不足 {}mm 安全余量（可能被判到第二页）'.format(
                top + height, SAFETY_MARGIN))
        check_expressions(report, scope, o.get('formatter'))
        check_pagination(report, scope, el, o)
        check_content_options(report, scope, el, o)
        if el.get('type') == 'table':
            check_table(report, scope, o)
        check_nested_overflow(report, scope, el)

    check_tiling(report, t)


def main() -> int:
    args = sys.argv[1:]
    as_json = '--json' in args
    if as_json:
        args.remove('--json')
    if not args:
        sys.stderr.write('用法：python3 validate_template.py <模板.json> [--json]\n')
        return 2
    path = args[0]
    with open(path, encoding='utf-8') as f:
        data = json.load(f)
    # 客户端提交载荷可能是 { templateJson: ... } 包裹
    if isinstance(data, dict) and 'templateJson' in data:
        data = data['templateJson']

    report = Report()
    roots = data['pages'] if isinstance(data, dict) and isinstance(data.get('pages'), list) else [data]
    strict = isinstance(data, dict) and (
        data.get('dataSourceVersion') == 2
        or any(isinstance(p, dict) and p.get('dataSourceVersion') == 2 for p in roots)
    )
    if isinstance(data, dict) and isinstance(data.get('pages'), list):
        if not data['pages']:
            report.error('模板', 'pages 为空数组')
        for i, page in enumerate(data['pages']):
            check_page(report, page, '第{}页'.format(i + 1), strict)
    else:
        check_page(report, data, '模板', strict)

    if as_json:
        print(json.dumps({'errors': report.error_count, 'items': report.items},
                         ensure_ascii=False, indent=2))
    else:
        if not report.items:
            print('✅ 通过：未发现问题')
        for item in report.items:
            print('{} [{}] {}'.format(
                '❌' if item['level'] == 'ERROR' else '⚠️', item['scope'], item['message']))
        print('—— 共 {} 项（ERROR {} / WARN {}）'.format(
            len(report.items), report.error_count, len(report.items) - report.error_count))
    return 1 if report.error_count else 0


if __name__ == '__main__':
    sys.exit(main())
