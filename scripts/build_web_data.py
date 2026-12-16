"""Bundle the 1-second replays and test results into web/data/replays.js.

The web page is static (no server), so the data ships as a JavaScript file that sets
`window.REPLAY_DATA`. Browsers block fetch() of local CSV files opened via file://,
a <script> tag does not have that problem.

Inputs:
    results/replays/per_second/manifest.json + *.csv   (scripts/export_replays_per_second.py)
    results/eval/final_test_summary_table.csv          (scripts/evaluate_test.py)
    sumo/routes/generated/manifest.json                (vehicles per approach)

Usage (from the project root):
    python scripts\\build_web_data.py
"""
from __future__ import annotations

import csv
import json
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
REPLAY_DIR = ROOT / "results" / "replays" / "per_second"
SUMMARY_CSV = ROOT / "results" / "eval" / "final_test_summary_table.csv"
ROUTES_MANIFEST = ROOT / "sumo" / "routes" / "generated" / "manifest.json"
OUT = ROOT / "web" / "data" / "replays.js"

APPROACHES = ("N", "S", "E", "W")
CONTROLLERS = {  # replay name -> (summary-table name, display label)
    "fixed_pkji": ("fixed_pkji", "PKJI fixed timer"),
    "queue_rule": ("queue_rule", "Queue rule"),
    "dqn_full_s100": ("dqn_s100_selected", "DQN agent"),
}
SCENARIO_ORDER = ["balanced", "unbalanced", "surge", "shift", "stress", "ALL"]
SUMMARY_METRICS = ["avg_wait", "max_wait", "worst_approach_avg_wait", "avg_queue", "throughput", "unserved"]
MOVE_CODE = {"straight": "s", "left": "l", "right": "r"}
DECISION_CODE = {"": 0, "KEEP": 1, "SWITCH": 2}


def load_run(entry: dict[str, Any]) -> dict[str, Any]:
    with (REPLAY_DIR / entry["csv_file"]).open(encoding="utf-8") as f:
        rows = list(csv.DictReader(f))

    phase, tip, qt, crossed, cross, decision, switches = [], [], [], [], [], [], []
    queue = {a: [] for a in APPROACHES}
    veh = {a: [] for a in APPROACHES}
    wait = {a: [] for a in APPROACHES}
    forced: list[int] = []
    reward: list[float] = []
    n_switch = 0
    prev_phase = None
    for i, r in enumerate(rows):
        p = int(r["phase"])
        if prev_phase in (0, 3) and p in (1, 4):
            n_switch += 1
        prev_phase = p
        phase.append(p)
        tip.append(int(r["time_in_phase"]))
        for a in APPROACHES:
            queue[a].append(int(r[f"q_{a}"]))
            veh[a].append(int(r[f"veh_{a}"]))
            wait[a].append(round(float(r[f"max_wait_{a}"])))
        qt.append(int(r["queue_total"]))
        crossed.append(int(r["crossed_total"]))
        # "N-left;E-straight" -> "Nl,Es"
        cross.append(",".join(
            c[0] + MOVE_CODE[c.split("-", 1)[1]] for c in r["crossings"].split(";") if c
        ))
        decision.append(DECISION_CODE[r["decision"]])
        if r["forced_switch"] == "True":
            forced.append(i)
        switches.append(n_switch)
        if r["cum_reward"] != "":
            reward.append(round(float(r["cum_reward"]), 2))

    run: dict[str, Any] = {
        "t0": int(rows[0]["t"]),
        "n": len(rows),
        "phase": phase,
        "tip": tip,
        "q": [queue[a] for a in APPROACHES],
        "veh": [veh[a] for a in APPROACHES],
        "wait": [wait[a] for a in APPROACHES],
        "queueTotal": qt,
        "crossed": crossed,
        "cross": cross,
        "decision": decision,
        "forced": forced,
        "switches": switches,
        "summary": {k: entry[k] for k in (
            "avg_wait_s", "max_wait_s", "avg_queue", "throughput", "unserved",
            "switches", "forced_max_green", "end_time_s")},
    }
    if reward:
        run["cumReward"] = reward
    return run


def load_overall() -> dict[str, Any]:
    table: dict[str, dict[str, dict[str, Any]]] = {}
    by_summary_name = {v[0]: k for k, v in CONTROLLERS.items()}
    with SUMMARY_CSV.open(encoding="utf-8") as f:
        for r in csv.DictReader(f):
            ctrl = by_summary_name.get(r["controller"])
            if ctrl is None:
                continue
            table.setdefault(r["scenario"], {})[ctrl] = {
                "episodes": int(r["n_episodes"]),
                **{m: [float(r[f"{m}_mean"]), float(r[f"{m}_std"])] for m in SUMMARY_METRICS},
            }
    return {"scenarios": [s for s in SCENARIO_ORDER if s in table], "table": table}


def main() -> None:
    manifest = json.loads((REPLAY_DIR / "manifest.json").read_text(encoding="utf-8"))
    routes = json.loads(ROUTES_MANIFEST.read_text(encoding="utf-8"))

    episodes: dict[str, dict[str, Any]] = {}
    for entry in manifest:
        key = f"{entry['scenario']}_s{entry['seed']}"
        ep = episodes.setdefault(key, {
            "id": key,
            "scenario": entry["scenario"],
            "seed": entry["seed"],
            "vehicles": routes.get(f"{entry['scenario']}/seed_{entry['seed']:03d}", {}).get("vehicles"),
            "perApproach": routes.get(f"{entry['scenario']}/seed_{entry['seed']:03d}", {}).get("per_approach"),
            "runs": {},
        })
        ep["runs"][entry["controller"]] = load_run(entry)

    order = ["balanced", "unbalanced", "shift", "stress"]
    data = {
        "controllers": [{"id": k, "label": v[1]} for k, v in CONTROLLERS.items()],
        "approaches": list(APPROACHES),
        "episodes": sorted(episodes.values(), key=lambda e: (order.index(e["scenario"]) if e["scenario"] in order else 99, e["seed"])),
        "overall": load_overall(),
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    payload = json.dumps(data, separators=(",", ":"))
    OUT.write_text(
        "// Generated by scripts/build_web_data.py. Do not edit by hand.\n"
        f"window.REPLAY_DATA = {payload};\n",
        encoding="utf-8",
    )
    print(f"Wrote {OUT.relative_to(ROOT)} ({OUT.stat().st_size / 1024:.0f} KB, {len(episodes)} episodes)")


if __name__ == "__main__":
    main()
