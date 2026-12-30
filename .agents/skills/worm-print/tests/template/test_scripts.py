#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""模板脚本回归：在 skills/worm-print 下运行 python3 -m unittest discover -s tests/template -v"""

import json
import os
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = HERE
while not os.path.isdir(os.path.join(ROOT, 'scripts', 'template')):
    parent = os.path.dirname(ROOT)
    if parent == ROOT:
        raise RuntimeError('找不到技能根目录（scripts/template）')
    ROOT = parent
SCRIPTS = os.path.join(ROOT, 'scripts', 'template')
ASSETS = os.path.join(ROOT, 'assets', 'templates')
FIXTURES = os.path.join(HERE, 'fixtures')


def run(script, *args):
    return subprocess.run(
        [sys.executable, os.path.join(SCRIPTS, script), *args],
        capture_output=True, text=True,
    )


def problems_of(stdout):
    return [line for line in stdout.splitlines() if line.startswith('   - ')]


class DetectOverlapTest(unittest.TestCase):
    def test_qr_line_text_overlap_detected(self):
        """二维码盒压住分割线与文本：两处都要报（快递面单真实案例）"""
        r = run('detect_overlap.py', os.path.join(FIXTURES, 'overlap-qr-line-text.template.json'))
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        problems = problems_of(r.stdout)
        self.assertEqual(len(problems), 2, r.stdout)
        self.assertTrue(any('ew-10(qrcode)' in p and 'ew-15(hline)' in p for p in problems), r.stdout)
        self.assertTrue(any('ew-10(qrcode)' in p and 'ew-16(text)' in p for p in problems), r.stdout)

    def test_pageable_image_is_pushed_but_non_pageable_is_reported(self):
        """可分页标题随表格下推不计问题；pageable=false 的图片停在原地要报；fixed 元素跳过"""
        r = run('detect_overlap.py', os.path.join(FIXTURES, 'pageable-image.template.json'))
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        problems = problems_of(r.stdout)
        self.assertEqual(len(problems), 2, r.stdout)
        self.assertTrue(any('vitals(table)' in p and 'chart(image)' in p for p in problems), r.stdout)
        self.assertTrue(any('title(text)' in p and 'chart(image)' in p for p in problems), r.stdout)
        self.assertFalse(any('vitals(table)' in p and 'title(text)' in p for p in problems), r.stdout)
        self.assertFalse(any('stamp' in p for p in problems), r.stdout)
        self.assertIn('stamp fixed=true', r.stdout)
        self.assertIn('chart pagination.pageable=false', r.stdout)
        self.assertIn('title 被上方表格展开下推', r.stdout)

    def test_data_file_auto_discovery(self):
        """X.template.json 应能自动找到 X.data.json（不传 --data）"""
        r = run('detect_overlap.py', os.path.join(FIXTURES, 'pageable-image.template.json'))
        self.assertIn('数据行按 6 条展开', r.stdout)

    def test_all_assets_validate_and_overlap_clean(self):
        """示例库是交付面：每份模板 0 ERROR，叠压检测 0 项"""
        for name in sorted(os.listdir(ASSETS)):
            if not name.endswith('.template.json'):
                continue
            r = run('validate_template.py', os.path.join(ASSETS, name))
            self.assertEqual(r.returncode, 0, name + '\n' + r.stdout)
        r = run('detect_overlap.py', ASSETS)
        self.assertEqual(r.returncode, 0, r.stdout)


class ValidateTemplateTest(unittest.TestCase):
    def test_grid_rows_accepted(self):
        r = run('validate_template.py', os.path.join(ASSETS, 'table-grid-sampling.template.json'))
        self.assertEqual(r.returncode, 0, r.stdout)
        self.assertIn('ERROR 0', r.stdout)

    def test_pageable_false_warned(self):
        r = run('validate_template.py', os.path.join(FIXTURES, 'pageable-image.template.json'))
        self.assertEqual(r.returncode, 0, r.stdout)
        self.assertIn('pagination.pageable=false', r.stdout)

    def test_v2_data_source_and_flow_list_rules(self):
        """dataSourceVersion=2：dataSource 必须为 {expr}，flowList 必须显式声明数据源"""
        base = {
            'unit': 'mm', 'paperSize': 'A4', 'orientation': 'portrait',
            'margins': {'top': 10, 'right': 10, 'bottom': 10, 'left': 10},
            'dataSourceVersion': 2,
            'elements': [
                {'id': 'd1', 'type': 'div', 'printElementType': {'type': 'div', 'title': '容器'},
                 'options': {'left': 0, 'top': 0, 'width': 100, 'height': 20, 'dataSource': 'groups'}},
                {'id': 'f1', 'type': 'flowList', 'printElementType': {'type': 'flowList', 'title': '流式列表'},
                 'options': {'left': 0, 'top': 30, 'width': 100, 'height': 20,
                             'flowColumns': 2, 'formatter': '{drugs.name}'}},
            ],
        }
        with tempfile.TemporaryDirectory() as tmp:
            path = os.path.join(tmp, 'bad.template.json')
            with open(path, 'w', encoding='utf-8') as f:
                json.dump(base, f, ensure_ascii=False)
            r = run('validate_template.py', path)
            self.assertEqual(r.returncode, 1, r.stdout)
            self.assertIn('dataSourceVersion=2 要求数据源写为 {expr} 表达式', r.stdout)
            self.assertIn('dataSourceVersion=2 要求流式列表显式声明 {expr} 数据源', r.stdout)

            fixed = json.loads(json.dumps(base))
            fixed['elements'][0]['options']['dataSource'] = '{groups}'
            fixed['elements'][1]['options']['dataSource'] = '{drugs}'
            ok_path = os.path.join(tmp, 'ok.template.json')
            with open(ok_path, 'w', encoding='utf-8') as f:
                json.dump(fixed, f, ensure_ascii=False)
            r = run('validate_template.py', ok_path)
            self.assertEqual(r.returncode, 0, r.stdout)
            self.assertNotIn('dataSourceVersion=2', r.stdout)

    def test_dynamic_property_banned_and_rules_accepted(self):
        """新规模板写 dynamic 报 ERROR，存量模板报 WARN；改用 rules 通过"""
        base = {
            'unit': 'mm', 'paperSize': 'A4', 'orientation': 'portrait',
            'margins': {'top': 10, 'right': 10, 'bottom': 10, 'left': 10},
            'elements': [
                {'id': 'e1', 'type': 'text', 'options': {
                    'left': 0, 'top': 0, 'width': 100, 'height': 10,
                    'dynamic': {'color': "amount < 0 ? '#dc2626' : '#333333'"},
                }},
            ],
        }
        with tempfile.TemporaryDirectory() as tmp:
            legacy = os.path.join(tmp, 'legacy.template.json')
            with open(legacy, 'w', encoding='utf-8') as f:
                json.dump(base, f, ensure_ascii=False)
            r = run('validate_template.py', legacy)
            self.assertEqual(r.returncode, 0, r.stdout)
            self.assertIn('禁止使用动态属性 elements[0].options.dynamic', r.stdout)
            self.assertIn('WARN', r.stdout)

            strict_tpl = json.loads(json.dumps(base))
            strict_tpl['dataSourceVersion'] = 2
            strict_path = os.path.join(tmp, 'strict.template.json')
            with open(strict_path, 'w', encoding='utf-8') as f:
                json.dump(strict_tpl, f, ensure_ascii=False)
            r = run('validate_template.py', strict_path)
            self.assertEqual(r.returncode, 1, r.stdout)
            self.assertIn('禁止使用动态属性 elements[0].options.dynamic', r.stdout)
            self.assertIn('ERROR 1', r.stdout)

            fixed = json.loads(json.dumps(strict_tpl))
            opts = fixed['elements'][0]['options']
            del opts['dynamic']
            opts['rules'] = [
                {'when': 'true', 'set': {'color': "=amount < 0 ? '#dc2626' : '#333333'"}},
            ]
            ok_path = os.path.join(tmp, 'rules.template.json')
            with open(ok_path, 'w', encoding='utf-8') as f:
                json.dump(fixed, f, ensure_ascii=False)
            r = run('validate_template.py', ok_path)
            self.assertEqual(r.returncode, 0, r.stdout)
            self.assertNotIn('禁止使用动态属性', r.stdout)

    def test_page_rules_validated(self):
        """页面 visible/rules 契约：合法关键元素规则通过，非法目标/类型/条件报 ERROR"""
        base = {
            'unit': 'mm', 'paperSize': 'A4', 'orientation': 'portrait',
            'margins': {'top': 10, 'right': 10, 'bottom': 10, 'left': 10},
            'elements': [
                {'id': 'e1', 'type': 'text', 'options': {
                    'left': 0, 'top': 0, 'width': 100, 'height': 10, 'formatter': '{prescNo}',
                }},
            ],
        }
        good = json.loads(json.dumps(base))
        good['visible'] = True
        good['rules'] = [
            {
                'id': 'page-key-elements',
                'enabled': True,
                'when': {'logic': 'and', 'conditions': [
                    {'field': 'prescNo', 'op': 'empty'},
                    {'field': 'patientName', 'op': 'empty'},
                ]},
                'set': {'visible': False},
            },
            {
                'when': 'amount < 0',
                'set': {
                    'pageBackground': '=urgent ? "#fff7ed" : "#ffffff"',
                    'watermark.color': '#dc2626',
                    'watermark.text': '草稿',
                    'watermark.visible': True,
                    'watermark.opacity': 0.35,
                },
            },
        ]
        with tempfile.TemporaryDirectory() as tmp:
            good_path = os.path.join(tmp, 'good.template.json')
            with open(good_path, 'w', encoding='utf-8') as f:
                json.dump(good, f, ensure_ascii=False)
            r = run('validate_template.py', good_path)
            self.assertEqual(r.returncode, 0, r.stdout)

            bad_cases = [
                ({'rules': [{'when': 'true', 'set': {'color': '#000'}}]}, '页面规则不支持目标属性 color'),
                ({'rules': [{'when': 'true', 'set': {'visible': 'yes'}}]}, 'visible 需要布尔值'),
                ({'rules': [{'when': 'true', 'set': {'watermark.opacity': 2}}]}, 'watermark.opacity 需要 0~1'),
                ({'rules': [{'when': 'true', 'set': {'pageBackground': 'red; url(x)'}}]}, '颜色值不安全或非法'),
                ({'rules': [{'when': {'field': '__proto__.x', 'op': 'eq', 'value': 1},
                            'set': {'visible': False}}]}, '禁止引用原型链'),
                ({'rules': [{'when': {'logic': 'and', 'conditions': []},
                            'set': {'visible': False}}]}, 'conditions 必须是非空数组'),
                ({'visible': 'false'}, '页面 visible 必须是布尔值'),
            ]
            for idx, (patch, message) in enumerate(bad_cases):
                bad = json.loads(json.dumps(base))
                bad.update(patch)
                bad_path = os.path.join(tmp, 'bad-{}.template.json'.format(idx))
                with open(bad_path, 'w', encoding='utf-8') as f:
                    json.dump(bad, f, ensure_ascii=False)
                r = run('validate_template.py', bad_path)
                self.assertEqual(r.returncode, 1, '{}: {}'.format(message, r.stdout))
                self.assertIn(message, r.stdout)

            multi = {'version': 1, 'pages': [good, json.loads(json.dumps(good))]}
            multi['pages'][1]['name'] = '第二页'
            multi['pages'][1]['rules'] = [{'when': 'hide', 'set': {'visible': False}}]
            multi_path = os.path.join(tmp, 'multi.template.json')
            with open(multi_path, 'w', encoding='utf-8') as f:
                json.dump(multi, f, ensure_ascii=False)
            r = run('validate_template.py', multi_path)
            self.assertEqual(r.returncode, 0, r.stdout)


class BuildTemplateTest(unittest.TestCase):
    def test_new_shorthand_options(self):
        scene = {
            'paper': 'A4', 'margins': 10,
            'elements': [
                {'type': 'image', 'box': [0, 10, 190, 47], 'src': '{chart}', 'pageable': False},
                {'type': 'text', 'box': [0, 60, 190, 7], 'text': '固定', 'fixed': True,
                 'padding': [1, 2, 1, 2]},
                {'type': 'table', 'box': [0, 70, 190, 40], 'cols': [50, 70, 70], 'source': 'x',
                 'gridMode': 'fixed', 'prefixColumns': 1, 'cellsPerRecord': 2,
                 'rows': [
                     {'type': 'header', 'height': 8, 'cells': [{'text': 'a'}, {'text': 'b'}, {'text': 'c'}]},
                     {'type': 'grid', 'height': 8, 'cells': [{'text': 'x'}, {'text': 'y'}, {'text': 'z'}]},
                 ]},
            ],
        }
        with tempfile.TemporaryDirectory() as tmp:
            src = os.path.join(tmp, 'scene.json')
            out = os.path.join(tmp, 'out.template.json')
            with open(src, 'w', encoding='utf-8') as f:
                json.dump(scene, f, ensure_ascii=False)
            r = run('build_template.py', src, '-o', out)
            self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
            with open(out, encoding='utf-8') as f:
                tpl = json.load(f)
        image, text, table = tpl['elements']
        self.assertEqual(tpl['dataSourceVersion'], 2)
        self.assertEqual(table['options']['dataSource'], '{x}')
        self.assertEqual(image['options']['pagination'], {'pageable': False})
        self.assertTrue(text['options']['fixed'])
        self.assertEqual(text['options']['contentPaddingLeft'], 2)
        self.assertEqual(table['options']['tableGridMode'], 'fixed')
        self.assertEqual(table['options']['tableGridPrefixColumns'], 1)
        self.assertEqual(table['options']['tableGridCellsPerRecord'], 2)

    def test_merge_same_value_mode_build_and_validate(self):
        """build_template 透传合法 mergeSameValueMode，拒绝非法值与 grid 循环区；validate_template 对应报错/告警"""
        with tempfile.TemporaryDirectory() as tmp:
            scene = {
                'paper': 'A4', 'margins': 10,
                'elements': [{
                    'type': 'table', 'box': [0, 10, 100, 20], 'cols': [50, 50], 'source': 'items',
                    'rows': [
                        {'type': 'header', 'height': 8, 'cells': [{'text': '组'}, {'text': '值'}]},
                        {'type': 'data', 'height': 8, 'cells': [
                            {'text': '{group}', 'mergeSameValue': True, 'mergeSameValueMode': 'hideDuplicate'},
                            {'text': '{val}'},
                        ]},
                    ],
                }],
            }
            src = os.path.join(tmp, 'scene.json')
            out = os.path.join(tmp, 'ok.template.json')
            with open(src, 'w', encoding='utf-8') as f:
                json.dump(scene, f, ensure_ascii=False)
            r = run('build_template.py', src, '-o', out)
            self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
            with open(out, encoding='utf-8') as f:
                tpl = json.load(f)
            self.assertEqual(tpl['elements'][0]['options']['tableRows'][1]['cells'][0]['mergeSameValueMode'], 'hideDuplicate')
            rv = run('validate_template.py', out)
            self.assertEqual(rv.returncode, 0, rv.stdout)
            self.assertNotIn('mergeSameValueMode', rv.stdout)

            # 非法值被 build_template 与 validate_template 拦截
            bad_scene = json.loads(json.dumps(scene))
            bad_scene['elements'][0]['rows'][1]['cells'][0]['mergeSameValueMode'] = 'bad'
            bad_src = os.path.join(tmp, 'bad_scene.json')
            with open(bad_src, 'w', encoding='utf-8') as f:
                json.dump(bad_scene, f, ensure_ascii=False)
            rb = run('build_template.py', bad_src, '-o', os.path.join(tmp, 'bad_out.json'))
            self.assertNotEqual(rb.returncode, 0)

            bad_tpl = json.loads(json.dumps(tpl))
            bad_tpl['elements'][0]['options']['tableRows'][1]['cells'][0]['mergeSameValueMode'] = 'bad'
            bad_tpl_path = os.path.join(tmp, 'bad.template.json')
            with open(bad_tpl_path, 'w', encoding='utf-8') as f:
                json.dump(bad_tpl, f, ensure_ascii=False)
            rvb = run('validate_template.py', bad_tpl_path)
            self.assertEqual(rvb.returncode, 1, rvb.stdout)
            self.assertIn('mergeSameValueMode 非法', rvb.stdout)

            # 未开 mergeSameValue 仅写 mergeSameValueMode 给 WARN
            warn_tpl = json.loads(json.dumps(tpl))
            warn_tpl['elements'][0]['options']['tableRows'][1]['cells'][0]['mergeSameValue'] = False
            warn_tpl_path = os.path.join(tmp, 'warn.template.json')
            with open(warn_tpl_path, 'w', encoding='utf-8') as f:
                json.dump(warn_tpl, f, ensure_ascii=False)
            rvw = run('validate_template.py', warn_tpl_path)
            self.assertEqual(rvw.returncode, 0, rvw.stdout)
            self.assertIn('未启用 mergeSameValue: true', rvw.stdout)

            # grid 循环区禁止 mergeSameValueMode
            grid_scene = {
                'paper': 'A4', 'margins': 10,
                'elements': [{
                    'type': 'table', 'box': [0, 10, 100, 20], 'cols': [50, 50], 'source': 'items',
                    'gridMode': 'fixed', 'prefixColumns': 1, 'cellsPerRecord': 1,
                    'rows': [
                        {'type': 'grid', 'height': 8, 'cells': [
                            {'text': '前缀'},
                            {'text': '{val}', 'mergeSameValueMode': 'hideDuplicate'},
                        ]},
                    ],
                }],
            }
            grid_src = os.path.join(tmp, 'grid_scene.json')
            with open(grid_src, 'w', encoding='utf-8') as f:
                json.dump(grid_scene, f, ensure_ascii=False)
            rg = run('build_template.py', grid_src, '-o', os.path.join(tmp, 'grid_out.json'))
            self.assertNotEqual(rg.returncode, 0)


class NestedClipTest(unittest.TestCase):
    def test_nested_child_outside_cell_reported(self):
        """区块里子项超出内高要报；放得下的区块不误报"""
        r = run('validate_template.py', os.path.join(FIXTURES, 'nested-clip.template.json'))
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        lines = [l for l in r.stdout.splitlines() if '嵌套子元素超出区块可视区' in l]
        self.assertEqual(len(lines), 1, r.stdout)
        self.assertTrue(all('元素#1' in l for l in lines), r.stdout)


if __name__ == '__main__':
    unittest.main()
