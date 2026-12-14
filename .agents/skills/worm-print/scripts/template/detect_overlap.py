#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""运行时几何检测：声明坐标 ≠ 落纸坐标。

背景（真实案例）：销售出库单的明细表声明高度 30mm，下方文本 top=56mm 起，
静态契约校验全部通过；但表格绑定 12 条数据后实际展开到 118mm+，把下方 5 个
文本全部盖住。本脚本按「数据展开后的估算区域」做两两求交，专门抓这类问题。

同时做几件校验器容易误报的事：
  1. rotate 元素按旋转后的视觉占位核算（rotate:90 的 80×5 盒实际占 5×80）；
  2. 表格按 colspan/rowspan 推导有效列数，而不是数原始单元格个数；
  3. 表格网格行（type=grid）按记录数投影后估算高度；
  4. 可分页元素按「被上方表格展开下推」后的位置核算，只有不可分页
     （pagination.pageable=false）与 fixed 元素停在设计坐标；
  5. fixed:true 的元素有意浮于正文之上，不参与叠压判定。

用法：
  python3 detect_overlap.py <模板.json | 目录> [--data <数据.json>] [--json]
                            [--no-expand] [--zone content|all]

数据来源：--data 优先；否则尝试同目录同名 .data.json（兼容
<名称>.template.json + <名称>.data.json）；都没有时数据行按 1 行估算。
退出码：0 = 无问题；1 = 有交叠/越界/列不匹配。
"""
import json
import math
import os
import sys

PAPER = {
    'A4': (210, 297), 'A3': (297, 420), 'A5': (148, 210),
    'Letter': (216, 279.4), 'Legal': (216, 355.6),
    'DOT_FULL': (241, 279.4), 'DOT_HALF': (241, 139.7), 'DOT_THIRD': (241, 93.1),
    'LABEL_80X60': (80, 60), 'LABEL_60X40': (60, 40), 'LABEL_40X30': (40, 30),
    'THERMAL_57': (57, 1000), 'THERMAL_80': (80, 1000), 'THERMAL_110': (110, 1000),
}
DEFAULT_MARGIN = 10
EPS = 0.2


def paper_size(page):
    ps = page.get('paperSize')
    if isinstance(ps, dict) and ps.get('width'):
        w, h = float(ps['width']), float(ps['height'])
    elif isinstance(ps, str) and ps in PAPER:
        w, h = PAPER[ps]
    else:
        w, h = float(page.get('customWidth') or 0), float(page.get('customHeight') or 0)
    if not w or not h:
        w, h = PAPER.get('A4')
    if page.get('orientation') in ('landscape', 'horizontal'):
        w, h = h, w
    return w, h


def margins_of(page):
    m = page.get('margins')
    if isinstance(m, (int, float)):
        return {k: float(m) for k in ('top', 'right', 'bottom', 'left')}
    if isinstance(m, dict):
        return {k: float(m.get(k, DEFAULT_MARGIN)) for k in ('top', 'right', 'bottom', 'left')}
    return {k: float(DEFAULT_MARGIN) for k in ('top', 'right', 'bottom', 'left')}


def unwrap(raw):
    return raw['templateJson'] if isinstance(raw, dict) and 'templateJson' in raw else raw


def pages_of(tpl):
    return tpl['pages'] if isinstance(tpl, dict) and isinstance(tpl.get('pages'), list) else [tpl]


def find_list(data, key=None):
    if not isinstance(data, dict):
        return []
    if key:
        v = data.get(key.split('.')[0])
        return v if isinstance(v, list) else []
    for v in data.values():
        if isinstance(v, list):
            return v
    return []


def data_source_of(opts, data):
    key = opts.get('dataSource')
    if not key:
        fields = opts.get('fields') or []
        if fields and isinstance(fields[0], dict):
            key = fields[0].get('dataSource') or fields[0].get('field')
    return key, find_list(data, key)


def check_table(el, data, expand, report, notes, prefix):
    opts = el.get('options') or {}
    cols = opts.get('tableColWidths') or []
    rows = opts.get('tableRows') or []
    mode = opts.get('tableMode', 'dynamic')
    _, items = data_source_of(opts, data)
    has_data_row = any(r.get('type') == 'data' for r in rows)
    repeat = len(items) if (expand and mode != 'static' and items and has_data_row) else 1
    total = 0.0
    carry = {}  # 列 -> 还剩几行被上方 rowspan 覆盖
    for ri, row in enumerate(rows):
        covered_now = {c for c, v in carry.items() if v > 0}
        prev_cover = dict(carry)
        eff = 0
        occupied = set()
        col = 0
        for cell in row.get('cells') or []:
            if cell.get('merged'):
                continue  # 合并占位格：不输出 td，也不占列
            while col in covered_now or col in occupied:
                col += 1
            cs = int(cell.get('colspan') or 1)
            rs = int(cell.get('rowspan') or 1)
            for k in range(cs):
                occupied.add(col + k)
                if rs > 1:
                    carry[col + k] = rs - 1
            eff += cs
            col += cs
        filled = eff + len(covered_now)
        if cols and filled != len(cols):
            report.append(f'{prefix} 第 {ri + 1} 行有效列数 {filled} ≠ 列数 {len(cols)}（merged 占位不计，rowspan 覆盖计入）')
        for c in prev_cover:
            carry[c] -= 1
            if carry[c] <= 0:
                del carry[c]
        rep = repeat if row.get('type') == 'data' else 1
        total += float(row.get('height') or 0) * rep
    if repeat > 1:
        notes.append(f'{prefix} 数据行按 {repeat} 条展开：行高和 {total:.2f}mm（声明元素高 {opts.get("height", "?")}mm）')
    grid_rows = [r for r in rows if r.get('type') == 'grid']
    if grid_rows:
        gh, needed, capacity = grid_height(opts, items, rows)
        if needed > capacity:
            notes.append(f'{prefix} 网格行需 {needed} 行/页容量 {capacity} 行：首页按满行估算 {gh:.2f}mm（声明元素高 {opts.get("height", "?")}mm）')
        total = max(total, gh)
    return max(float(opts.get('height') or 0), total)


def grid_height(opts, items, rows):
    """网格行首页高度估算：header + 实际填充的 grid 行 + 表脚。"""
    grid_rows = [r for r in rows if r.get('type') == 'grid']
    cols = opts.get('tableColWidths') or []
    prefix = int(opts.get('tableGridPrefixColumns') or 0)
    group = max(1, int(opts.get('tableGridCellsPerRecord') or 1))
    loop = max(0, len(cols) - prefix)
    # group>1 时每条记录固定占 group 列；group=1 且允许跨列时按最保守的一列一格估。
    per_row = max(1, loop // group) if group > 1 else max(1, loop)
    header_h = sum(float(r.get('height') or 0) for r in rows if r.get('type') == 'header')
    footer_h = sum(float(r.get('height') or 0) for r in rows if r.get('type') == 'footer')
    footer_repeat = any(r.get('repeatOnPage') for r in rows if r.get('type') == 'footer')
    grid_h = float(grid_rows[0].get('height') or 0)
    records = len(items) if items else 1
    needed = math.ceil(records / per_row)
    mode = opts.get('tableGridMode', 'fixed')
    capacity = len(grid_rows) if mode != 'dynamic' else max(1, int(opts.get('tableGridRowsPerPage') or 1))
    filled = min(capacity, needed)
    footer = footer_h if (footer_repeat or needed <= capacity) else 0
    return header_h + filled * grid_h + footer, needed, capacity


def region_of(el, data, expand, report, notes, prefix):
    o = el.get('options') or {}
    left = float(o.get('left') or 0)
    top = float(o.get('top') or 0)
    w = float(o.get('width') or 0)
    h = float(o.get('height') or 0)
    is_table = (el.get('printElementType') or {}).get('type') == 'table'
    declared_h = h
    if is_table:
        h = check_table(el, data, expand, report, notes, prefix)
    design_bottom = top + declared_h
    rot = o.get('rotate') or 0
    if int(rot) % 180 == 90:
        cx, cy = left + w / 2, top + h / 2
        w, h = h, w
        left, top = cx - w / 2, cy - h / 2
    pag = o.get('pagination') or {}
    return {
        'id': el.get('id'), 'type': (el.get('printElementType') or {}).get('type'),
        'x': left, 'y': top, 'right': left + w, 'bottom': top + h,
        'designTop': top, 'designBottom': design_bottom, 'table': is_table,
        'pageable': pag.get('pageable') is not False,
        'fixed': o.get('fixed') is True,
    }


def intersect(a, b):
    ox = min(a['right'], b['right']) - max(a['x'], b['x'])
    oy = min(a['bottom'], b['bottom']) - max(a['y'], b['y'])
    return (ox, oy) if ox > EPS and oy > EPS else None


def audit_file(path, data_path, expand, zone_mode):
    raw = json.load(open(path, encoding='utf-8'))
    tpl = unwrap(raw)
    data = {}
    if data_path and os.path.exists(data_path):
        data = json.load(open(data_path, encoding='utf-8'))
    problems = []
    notes = []
    for pi, page in enumerate(pages_of(tpl)):
        pw, ph = paper_size(page)
        m = margins_of(page)
        hdr = float((page.get('header') or {}).get('height') or 0)
        ftr = float((page.get('footer') or {}).get('height') or 0)
        area = {'x': 0, 'y': 0, 'right': pw - m['left'] - m['right'], 'bottom': ph - m['top'] - m['bottom'] - hdr - ftr}
        zones = {'content': list(page.get('elements') or [])}
        if zone_mode == 'all':
            zones['header'] = list((page.get('header') or {}).get('elements') or [])
            zones['footer'] = list((page.get('footer') or {}).get('elements') or [])
        for zname, els in zones.items():
            regions = [region_of(el, data, expand, problems, notes, f'page{pi + 1} {zname} {el.get("id")}') for el in els]
            for r in regions:
                # 可切片表格的展开高度超出本页是正常形态（分页引擎切片），只按声明盒判越界
                judge_bottom = r['designBottom'] if r['table'] else r['bottom']
                if r['right'] > area['right'] + EPS or judge_bottom > area['bottom'] + EPS:
                    problems.append(f"page{pi + 1} {zname} {r['id']}({r['type']}) 越界：right {r['right']:.2f} / bottom {judge_bottom:.2f} > 版心 {area['right']:.2f}×{area['bottom']:.2f}")
                elif r['table'] and r['bottom'] > area['bottom'] + EPS:
                    notes.append(f"page{pi + 1} {zname} {r['id']} 展开后 bottom {r['bottom']:.2f} 超出本页 {area['bottom']:.2f}，将由分页切片承接")
            # 分页下推模拟：可分页元素会被上方展开的表格推到表格底边之下；
            # 只有 pageable=false 与 fixed 元素停在设计坐标。
            tables = [r for r in regions if r['table']]
            for r in regions:
                if r['fixed']:
                    notes.append(f"page{pi + 1} {zname} {r['id']} fixed=true：每页固定、有意浮于正文之上，不参与叠压判定")
                    continue
                if r['table']:
                    continue
                if not r['pageable']:
                    notes.append(f"page{pi + 1} {zname} {r['id']} pagination.pageable=false：不随正文下推（不是每页固定；要每页固定请用 fixed:true）")
                    continue
                shift = 0.0
                for t in tables:
                    if t['designTop'] >= r['designTop']:
                        continue
                    growth = max(0.0, t['bottom'] - t['designBottom'])
                    if growth <= 0:
                        continue
                    if r['designTop'] >= t['designBottom'] - EPS:
                        shift += growth          # 表后元素整体下推，保持相对间距
                    elif r['designTop'] > t['designTop']:
                        shift = max(shift, t['bottom'] - r['designTop'])  # 设计落点已在表内
                if shift > EPS:
                    r['y'] += shift
                    r['bottom'] += shift
                    notes.append(f"page{pi + 1} {zname} {r['id']} 被上方表格展开下推 {shift:.2f}mm")
            for i in range(len(regions)):
                for j in range(i + 1, len(regions)):
                    a, b = regions[i], regions[j]
                    if a['fixed'] or b['fixed']:
                        continue
                    hit = intersect(a, b)
                    if hit:
                        tag = ''
                        if (a['table'] and not b['pageable']) or (b['table'] and not a['pageable']):
                            tag = '：不可分页元素停在设计坐标，不会随表格下推'
                        problems.append(f"page{pi + 1} {zname} {a['id']}({a['type']}) × {b['id']}({b['type']})：交叠 {hit[0]:.2f}×{hit[1]:.2f}mm{tag}")
    return problems, notes


def default_data_path(template_path):
    """同名数据文件：兼容 X.template.json + X.data.json 与 X.template.data.json。"""
    base = os.path.splitext(template_path)[0]
    candidates = [base + '.data.json']
    if base.endswith('.template'):
        candidates.append(base[:-len('.template')] + '.data.json')
    for path in candidates:
        if os.path.exists(path):
            return path
    return candidates[0]


def main(argv):
    args = [a for a in argv[1:]]
    as_json = '--json' in args
    zone_mode = 'all' if '--zone' in args and 'all' in args else 'content'
    expand = '--no-expand' not in args
    data_path = None
    if '--data' in args:
        data_path = args[args.index('--data') + 1]
    targets = [a for a in args if not a.startswith('--') and a != data_path]
    files = []
    for t in targets:
        if os.path.isdir(t):
            files += [os.path.join(t, f) for f in sorted(os.listdir(t))
                      if f.endswith('.json') and not f.endswith('.data.json') and f != 'manifest.json']
        else:
            files.append(t)
    result = {}
    bad = 0
    for f in files:
        dp = data_path or default_data_path(f)
        probs, notes = audit_file(f, dp, expand, zone_mode)
        result[f] = {'problems': probs, 'notes': notes}
        bad += len(probs)
    if as_json:
        print(json.dumps(result, ensure_ascii=False, indent=2))
    else:
        for f, item in result.items():
            print(('❌ ' if item['problems'] else '✅ ') + os.path.basename(f) + f"：{len(item['problems'])} 项")
            for p in item['problems']:
                print('   - ' + p)
            for n in item['notes']:
                print('   ℹ️ ' + n)
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv))
