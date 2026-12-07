#!/usr/bin/env python3
"""Orca 角色化协作效果汇总（只读，worm-print-platform 适配版）。

用法：
  python3 .agents/skills/orca-subagent-development/scripts/orca-role-report.py --ledger <ledger.md>
  python3 .agents/skills/orca-subagent-development/scripts/orca-role-report.py --ledger <ledger.md> --json
  python3 .agents/skills/orca-subagent-development/scripts/orca-role-report.py --check-config

按 role+agent+model 聚合 ledger，输出成功率、合规率、返工率与分数，
并按样本量与连续趋势给出「保持 / 建议降级 / 建议升级 / 样本不足」。
--check-config 额外校验映射引用的技能在本仓是否已安装（缺失仅警告）。
不修改任何文件，不写回配置。
"""

from __future__ import annotations

import argparse
import json
import pathlib
import sys

SKILL_DIR = pathlib.Path(__file__).resolve().parents[1]
ROOT = pathlib.Path(__file__).resolve().parents[4]
ROLES_FILE = SKILL_DIR / "references" / "agent-roles.json"
# 本仓技能真源：仓库内安装目录 + 顶层分发目录
SKILL_SOURCES = [ROOT / ".agents" / "skills", ROOT / "skills"]

COLUMNS = [
    "task", "role", "agent", "model", "transport", "dispatch", "state",
    "verdict", "skills_ok", "rework", "branch", "report", "review", "备注",
]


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


def row_score(row: dict[str, str]) -> float:
    success = 1.0 if row.get("state") == "succeeded" else 0.0
    comp = 1.0 if row.get("skills_ok") == "yes" else 0.0
    try:
        rework = int(row.get("rework") or 0)
    except ValueError:
        rework = 0
    rework_score = 1.0 - min(2, rework) / 2.0
    return 0.6 * success + 0.2 * comp + 0.2 * rework_score


def aggregate(rows: list[dict[str, str]], cfg: dict) -> list[dict]:
    groups: dict[tuple[str, str, str], list[dict[str, str]]] = {}
    for row in rows:
        key = (row.get("role") or "-", row.get("agent") or "-", row.get("model") or "-")
        groups.setdefault(key, []).append(row)

    sc = cfg.get("scoring", {})
    min_samples = int(sc.get("min_samples", 3))
    demote_below = float(sc.get("demote_below", 0.7))
    demote_n = int(sc.get("demote_consecutive", 3))
    promote_above = float(sc.get("promote_above", 0.9))
    promote_n = int(sc.get("promote_consecutive", 5))

    out: list[dict] = []
    for (role, agent, model), items in sorted(groups.items()):
        scores = [row_score(r) for r in items]
        total = len(items)
        avg = sum(scores) / total
        success_rate = sum(1 for r in items if r.get("state") == "succeeded") / total
        comp_rate = sum(1 for r in items if r.get("skills_ok") == "yes") / total
        reworks = []
        for r in items:
            try:
                reworks.append(int(r.get("rework") or 0))
            except ValueError:
                reworks.append(0)
        rework_avg = sum(1.0 - min(2, x) / 2.0 for x in reworks) / total

        below = above = 0
        for s in reversed(scores):
            if s < demote_below:
                below += 1
            else:
                break
        for s in reversed(scores):
            if s >= promote_above:
                above += 1
            else:
                break

        if total < min_samples:
            advice = "样本不足，不建议"
        elif below >= demote_n:
            advice = f"建议降级（连续 {below} 次 < {demote_below}）"
        elif above >= promote_n:
            advice = f"建议升级（连续 {above} 次 >= {promote_above}）"
        else:
            advice = "保持"

        out.append({
            "role": role, "agent": agent, "model": model, "samples": total,
            "score": round(avg, 3), "success_rate": round(success_rate, 3),
            "compliance_rate": round(comp_rate, 3), "rework_score": round(rework_avg, 3),
            "advice": advice,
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
        by_ext = role.get("skills_by_extension", {})
        for skills in by_ext.values():
            check_skills(rid or "-", skills)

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
    parser = argparse.ArgumentParser(description="Orca 角色化协作效果汇总（只读）")
    parser.add_argument("--ledger", type=pathlib.Path, help="ledger.md 路径")
    parser.add_argument("--json", action="store_true", help="输出 JSON")
    parser.add_argument("--check-config", action="store_true", help="校验 agent-roles.json")
    args = parser.parse_args()

    if args.check_config:
        return check_config()
    if not args.ledger:
        parser.error("需要 --ledger 或 --check-config")

    cfg = json.loads(ROLES_FILE.read_text(encoding="utf-8"))
    rows = read_ledger(args.ledger)
    result = aggregate(rows, cfg)

    if args.json:
        print(json.dumps({"ledger": str(args.ledger), "rows": len(rows), "groups": result},
                         ensure_ascii=False, indent=2))
        return 0

    print(f"ledger: {args.ledger}  rows={len(rows)}")
    if not result:
        print("（无可统计行）")
        return 0
    print(f"{'role':<24}{'agent':<12}{'model':<38}{'n':>3}{'score':>7}{'succ':>7}{'comp':>7}  advice")
    for g in result:
        print(f"{g['role']:<24}{g['agent']:<12}{g['model']:<38}{g['samples']:>3}"
              f"{g['score']:>7.3f}{g['success_rate']:>7.2f}{g['compliance_rate']:>7.2f}  {g['advice']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
