#!/usr/bin/env python3
"""Orca 只读席位记录汇总（只读，worm-print-platform 适配版）。

用法：
  python3 .agents/skills/orca-subagent-development/scripts/orca-role-report.py --ledger <ledger.md>
  python3 .agents/skills/orca-subagent-development/scripts/orca-role-report.py --ledger <ledger.md> --json
  python3 .agents/skills/orca-subagent-development/scripts/orca-role-report.py --check-config

按 role+agent 聚合 ledger 的评审判定，输出样本数、PASS/BLOCK 分布与通过率；
v2 起不再做评分、淘汰或升降级。--check-config 校验映射合法性，并检查引用的技能
是否已在本仓安装（缺失仅警告）。不修改任何文件，不写回配置。
"""

from __future__ import annotations

import argparse
import json
import pathlib
import sys

SKILL_DIR = pathlib.Path(__file__).resolve().parents[1]
ROOT = pathlib.Path(__file__).resolve().parents[4]
ROLES_FILE = SKILL_DIR / "references" / "agent-roles.json"
# 本仓技能真源：仓库内安装目录 + 顶层分发目录 + 用户级安装目录
SKILL_SOURCES = [
    ROOT / ".agents" / "skills",
    ROOT / "skills",
    pathlib.Path.home() / ".agents" / "skills",
]

VERDICTS = ("PASS", "BLOCK", "ENV-FAIL", "UNKNOWN")


def read_ledger(path: pathlib.Path) -> list[dict[str, str]]:
    rows: list[dict[str, str]] = []
    if not path.exists():
        return rows
    lines = path.read_text(encoding="utf-8").splitlines()
    header: list[str] | None = None
    for line in lines:
        line = line.strip()
        if not line.startswith("|"):
            continue
        cells = [c.strip() for c in line.strip("|").split("|")]
        if header is None:
            if "task" in cells and "role" in cells:
                header = cells
            continue
        if set("".join(cells)) <= {"-", ":", " "}:
            continue
        if len(cells) < len(header):
            cells += [""] * (len(header) - len(cells))
        rows.append(dict(zip(header, cells)))
    return rows


def aggregate(rows: list[dict[str, str]]) -> list[dict]:
    groups: dict[tuple[str, str], list[dict[str, str]]] = {}
    for row in rows:
        key = (row.get("role") or "-", row.get("agent") or "-")
        groups.setdefault(key, []).append(row)

    out: list[dict] = []
    for (role, agent), items in sorted(groups.items()):
        counts = {v: 0 for v in VERDICTS}
        other = 0
        for row in items:
            verdict = (row.get("verdict") or "-").upper()
            if verdict in counts:
                counts[verdict] += 1
            else:
                other += 1
        judged = counts["PASS"] + counts["BLOCK"]
        pass_rate = counts["PASS"] / judged if judged else 0.0
        out.append({
            "role": role,
            "agent": agent,
            "samples": len(items),
            "pass": counts["PASS"],
            "block": counts["BLOCK"],
            "env_fail": counts["ENV-FAIL"],
            "unknown": counts["UNKNOWN"],
            "other": other,
            "pass_rate": round(pass_rate, 3),
        })
    return out


def installed_skills() -> set[str]:
    names: set[str] = set()
    for base in SKILL_SOURCES:
        if not base.is_dir():
            continue
        for child in base.iterdir():
            if (child / "SKILL.md").exists():
                names.add(child.name)
    return names


def check_config() -> int:
    try:
        cfg = json.loads(ROLES_FILE.read_text(encoding="utf-8"))
    except Exception as exc:  # noqa: BLE001
        print(f"CONFIG ERROR: 无法解析 {ROLES_FILE}: {exc}")
        return 2

    allowed: dict[str, set[str]] = {}
    for item in cfg.get("whitelist", []):
        allowed.setdefault(item["agent"], set()).update(item.get("models", []))

    errors: list[str] = []
    warnings: list[str] = []
    role_ids: set[str] = set()
    known_skills = installed_skills()

    def check_skills(role_id: str, skill_names: list[str]) -> None:
        for s in skill_names:
            if known_skills and s not in known_skills:
                warnings.append(f"{role_id}: 技能未在本仓找到 {s}")

    for role in cfg.get("roles", []):
        rid = role.get("role")
        if rid in role_ids:
            errors.append(f"角色 id 重复: {rid}")
        role_ids.add(rid)
        if role.get("read_only") is False:
            errors.append(f"{rid}: v2 起只允许只读席位（read_only 必须为 true）")
        for a in role.get("agents", []):
            agent = a.get("agent")
            if agent not in allowed:
                errors.append(f"{rid}: agent {agent} 不在白名单")
                continue
            model = a.get("model")
            if model not in allowed[agent]:
                errors.append(f"{rid}: {agent} 的模型 {model} 不在白名单")
        if role.get("host_only") and role.get("agents"):
            errors.append(f"{rid}: host_only 角色不得配置派发 agent")
        check_skills(rid or "-", role.get("extra_required_skills", []))

    for w in warnings:
        print("CONFIG WARN:", w)
    if errors:
        for e in errors:
            print("CONFIG ERROR:", e)
        return 2
    print(f"CONFIG OK: {len(cfg.get('roles', []))} roles, "
          f"{len(cfg.get('whitelist', []))} whitelist entries, "
          f"{len(known_skills)} installed skills")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Orca 只读席位记录汇总（只读）")
    parser.add_argument("--ledger", type=pathlib.Path, help="ledger.md 路径")
    parser.add_argument("--json", action="store_true", help="输出 JSON")
    parser.add_argument("--check-config", action="store_true", help="校验 agent-roles.json")
    args = parser.parse_args()

    if args.check_config:
        return check_config()
    if not args.ledger:
        parser.error("需要 --ledger 或 --check-config")

    rows = read_ledger(args.ledger)
    result = aggregate(rows)

    if args.json:
        print(json.dumps({"ledger": str(args.ledger), "rows": len(rows), "groups": result},
                         ensure_ascii=False, indent=2))
        return 0

    print(f"ledger: {args.ledger}  rows={len(rows)}")
    if not result:
        print("（无可统计行）")
        return 0
    print(f"{'role':<26}{'agent':<12}{'n':>3}{'PASS':>6}{'BLOCK':>7}{'ENV':>5}{'UNK':>5}{'pass%':>7}")
    for g in result:
        print(f"{g['role']:<26}{g['agent']:<12}{g['samples']:>3}{g['pass']:>6}{g['block']:>7}"
              f"{g['env_fail']:>5}{g['unknown']:>5}{g['pass_rate'] * 100:>6.0f}%")
    return 0


if __name__ == "__main__":
    sys.exit(main())
