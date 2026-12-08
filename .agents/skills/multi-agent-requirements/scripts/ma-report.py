#!/usr/bin/env python3
"""多智能体需求协作：注册表校验、ledger 汇总与 P4 指标统计（只读）。

用法：
  python3 .agents/skills/multi-agent-requirements/scripts/ma-report.py --check-config
  python3 .agents/skills/multi-agent-requirements/scripts/ma-report.py --ledger <ledger.md>
  python3 .agents/skills/multi-agent-requirements/scripts/ma-report.py --ledger <ledger.md> --json
  python3 .agents/skills/multi-agent-requirements/scripts/ma-report.py --evolution [docs/superpowers 目录]

--check-config 校验角色注册表；--ledger 按 role+agent 聚合判定分布；
--evolution 按 P4 契约统计场数、异常次数与采纳回填率。不修改任何文件。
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

VERDICTS = ("ok", "timeout", "auth-fail", "malformed", "degraded")
ANOMALIES = ("timeout", "auth-fail", "malformed", "degraded")
ADOPTIONS = ("adopted", "partial", "rejected")
VIEW_IDS = ("values", "architecture", "adversarial")


def read_ledger(path: pathlib.Path) -> list[dict[str, str]]:
    rows: list[dict[str, str]] = []
    if not path.exists():
        return rows
    header: list[str] | None = None
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line.startswith("|"):
            continue
        cells = [c.strip() for c in line.strip("|").split("|")]
        if header is None:
            lowered = [c.lower() for c in cells]
            if any(c in lowered for c in ("phase", "task")) and "verdict" in lowered:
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
            verdict = (row.get("verdict") or "-").lower()
            if verdict in counts:
                counts[verdict] += 1
            else:
                other += 1
        out.append({
            "role": role,
            "agent": agent,
            "samples": len(items),
            "ok": counts["ok"],
            "timeout": counts["timeout"],
            "auth_fail": counts["auth-fail"],
            "malformed": counts["malformed"],
            "degraded": counts["degraded"],
            "other": other,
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
    view_ids = {v.get("id") for v in cfg.get("views", [])} or set(VIEW_IDS)

    def check_skills(role_id: str, skill_names: list[str]) -> None:
        for s in skill_names:
            if known_skills and s not in known_skills:
                warnings.append(f"{role_id}: 技能未在本仓找到 {s}")

    for role in cfg.get("roles", []):
        rid = role.get("role")
        if rid in role_ids:
            errors.append(f"角色 id 重复: {rid}")
        role_ids.add(rid)
        if role.get("read_only") is not True:
            errors.append(f"{rid}: 只允许只读席位（read_only 必须为 true）")
        perspectives = role.get("perspectives")
        if perspectives is None:
            errors.append(f"{rid}: 缺少 perspectives 字段")
        else:
            for view in perspectives:
                if view not in view_ids:
                    errors.append(f"{rid}: 未定义的视角 {view}")
            if not perspectives and not role.get("host_only"):
                errors.append(f"{rid}: 非 host 角色至少声明一个视角")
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


def evolution(base: pathlib.Path) -> int:
    ledgers = sorted(base.glob("*/ledger.md"))
    features = 0
    anomaly_count = 0
    ok_rows: list[dict[str, str]] = []
    for ledger in ledgers:
        rows = read_ledger(ledger)
        verdicts = [(r.get("verdict") or "").lower() for r in rows]
        if "ok" in verdicts:
            features += 1
        anomaly_count += sum(1 for v in verdicts if v in ANOMALIES)
        ok_rows.extend(r for r in rows if (r.get("verdict") or "").lower() == "ok")

    filled = sum(1 for r in ok_rows if (r.get("采纳") or "").strip() not in ("", "-"))
    backfill = filled / len(ok_rows) if ok_rows else 0.0
    triggered = features >= 3 or anomaly_count >= 3

    print(f"ledgers: {len(ledgers)}  features(>=1 ok): {features}  "
          f"anomalies: {anomaly_count}  ok rows: {len(ok_rows)}  "
          f"adoption backfill: {filled}/{len(ok_rows)} ({backfill * 100:.0f}%)")
    print("P4 threshold: " + ("MET — 可生成 pending 条目" if triggered
                              else "NOT MET — 只记 ledger，不改技能"))
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="多智能体需求协作记录汇总（只读）")
    parser.add_argument("--ledger", type=pathlib.Path, help="ledger.md 路径")
    parser.add_argument("--json", action="store_true", help="输出 JSON")
    parser.add_argument("--check-config", action="store_true", help="校验 agent-roles.json")
    parser.add_argument("--evolution", nargs="?", const=str(ROOT / "docs" / "superpowers"),
                        type=pathlib.Path, help="统计 P4 指标（默认 docs/superpowers）")
    args = parser.parse_args()

    if args.check_config:
        return check_config()
    if args.evolution is not None:
        return evolution(args.evolution)
    if not args.ledger:
        parser.error("需要 --ledger、--check-config 或 --evolution")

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
    print(f"{'role':<26}{'agent':<40}{'n':>3}{'ok':>4}{'TO':>4}{'AF':>4}{'MA':>4}{'DG':>4}{'?':>4}")
    for g in result:
        print(f"{g['role']:<26}{g['agent']:<40}{g['samples']:>3}{g['ok']:>4}"
              f"{g['timeout']:>4}{g['auth_fail']:>4}{g['malformed']:>4}{g['degraded']:>4}"
              f"{g['other']:>4}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
