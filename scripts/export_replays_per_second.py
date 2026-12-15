"""Export 1-second replay traces for the web visualizer (Step 12).

Unlike scripts/export_replays.py (one row per controller decision), this script writes
one row per simulated second for every controller, so all three controllers share the
same time axis and the web replay can show yellow / all-red phases and vehicles crossing.

The control loops are NOT re-implemented: baselines still run through
traffic_rl.episode.run_episode and the DQN through TrafficSignalEnv. Only the
IntersectionMonitor is swapped for a subclass that also keeps every per-second row,
so episode results are identical to the evaluation in results/eval/.

Output: results/replays/per_second/<controller>_<scenario>_s<seed>.csv + manifest.json

Usage (from the project root, with the virtual environment active):
    python scripts\\export_replays_per_second.py
    python scripts\\export_replays_per_second.py --scenario balanced --seed 80
"""
from __future__ import annotations

import argparse
import csv
import json
import sys
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "src")]

import traffic_rl.env as env_module  # noqa: E402
import traffic_rl.episode as episode_module  # noqa: E402
from traffic_rl.controllers import Controller  # noqa: E402
from traffic_rl.env import TrafficSignalEnv, _ensure_sumo_dll_path  # noqa: E402
from traffic_rl.episode import route_file, run_episode  # noqa: E402
from traffic_rl.evaluation import make_controller  # noqa: E402
from traffic_rl.metrics import APPROACHES, IntersectionMonitor  # noqa: E402

OUT_DIR = ROOT / "results" / "replays" / "per_second"
EVAL_DIR = ROOT / "results" / "eval"
DQN_NAME = "dqn_full_s100"
DQN_PATH = ROOT / "results" / "dqn" / DQN_NAME / "best_model.zip"

TARGET_EPISODES = [("balanced", 80), ("unbalanced", 81), ("shift", 97), ("stress", 89)]
PHASE_LABEL = {0: "NS_GREEN", 1: "NS_YELLOW", 2: "ALL_RED", 3: "EW_GREEN", 4: "EW_YELLOW", 5: "ALL_RED"}


# --------------------------------------------------------------------------- recording
@dataclass
class RecordingMonitor(IntersectionMonitor):
    """IntersectionMonitor that also stores every per-second row and crossing events."""

    rows: list[dict[str, Any]] = field(default_factory=list)

    def __post_init__(self) -> None:
        super().__post_init__()
        RecordingMonitor.last_instance = self

    def step(self) -> dict[str, Any]:
        row = super().step()
        t = row["time"]
        # Vehicles that reached an outgoing edge during this second, e.g. "N-left".
        crossings = [
            f"{rec.approach}-{rec.movement}"
            for rec in self.vehicles.values()
            if rec.crossed == t
        ]
        self.rows.append({**row, "crossings": ";".join(sorted(crossings))})
        return row


RecordingMonitor.last_instance = None  # type: ignore[attr-defined]


def install_recording_monitor() -> None:
    """Swap the monitor class used by run_episode and TrafficSignalEnv."""
    episode_module.IntersectionMonitor = RecordingMonitor
    env_module.IntersectionMonitor = RecordingMonitor


class DecisionLogger(Controller):
    """Wraps a baseline controller and remembers its answer per simulation second."""

    def __init__(self, inner: Controller) -> None:
        self.inner = inner
        self.name = inner.name
        self.decision_interval = inner.decision_interval
        self.decisions: dict[float, str] = {}

    def decide(self, obs: dict[str, Any]) -> bool:
        switch = bool(self.inner.decide(obs))
        self.decisions[float(obs["time"])] = "SWITCH" if switch else "KEEP"
        return switch

    def describe(self) -> dict[str, Any]:
        return self.inner.describe()


# --------------------------------------------------------------------------- frames
def build_frames(
    rows: list[dict[str, Any]],
    decisions: dict[float, str],
    step_rewards: dict[float, float] | None = None,
) -> list[dict[str, Any]]:
    """Turn monitor rows into flat CSV frames (one per simulated second)."""
    frames: list[dict[str, Any]] = []
    cum_reward = 0.0
    prev_phase: int | None = None
    for row in rows:
        t = float(row["time"])
        phase = int(row["phase"])
        decision = decisions.get(t, "")
        reward = (step_rewards or {}).get(t)
        if reward is not None:
            cum_reward += reward
        # A green -> yellow change without a SWITCH answer one second earlier was forced
        # by the 60 s max-green rule in SignalManager.
        forced = (
            prev_phase in (0, 3)
            and phase in (1, 4)
            and decisions.get(t - 1.0) != "SWITCH"
        )
        frame: dict[str, Any] = {
            "t": int(t),
            "phase": phase,
            "phase_label": PHASE_LABEL[phase],
            "time_in_phase": int(row["time_in_phase"]),
        }
        for a in APPROACHES:
            frame[f"q_{a}"] = int(row[f"queue_{a}"])
        for a in APPROACHES:
            frame[f"veh_{a}"] = int(row[f"veh_{a}"])
        for a in APPROACHES:
            frame[f"max_wait_{a}"] = float(row[f"max_wait_{a}"])
        frame.update({
            "queue_total": int(row["queue_total"]),
            "crossed_total": int(row["crossed_total"]),
            "in_network": int(row["in_network"]),
            "pending_insert": int(row["pending_insert"]),
            "crossings": row["crossings"],
            "decision": decision,
            "forced_switch": bool(forced),
            "step_reward": "" if reward is None else round(reward, 4),
            "cum_reward": round(cum_reward, 4) if step_rewards is not None else "",
        })
        frames.append(frame)
        prev_phase = phase
    return frames


def write_csv(path: Path, frames: list[dict[str, Any]]) -> None:
    with path.open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(frames[0].keys()))
        w.writeheader()
        w.writerows(frames)


def summary_fields(summary: dict[str, Any]) -> dict[str, Any]:
    iv = summary.get("interventions", {})
    return {
        "avg_wait_s": summary["overall_avg_wait"],
        "max_wait_s": summary["overall_max_wait"],
        "avg_queue": summary["avg_queue_total"],
        "throughput": summary["throughput_crossed"],
        "unserved": summary["unserved_in_network"] + summary["unserved_not_inserted"],
        "switches": summary.get("switches", 0),
        "forced_max_green": iv.get("max_green_forced", 0),
        "end_time_s": summary["end_time"],
    }


# --------------------------------------------------------------------------- runners
def record_baseline(name: str, scenario: str, seed: int) -> dict[str, Any]:
    logger = DecisionLogger(make_controller(name))
    _, summary = run_episode(logger, route_file(scenario, seed), seed=seed, log_steps=False)
    monitor = RecordingMonitor.last_instance  # type: ignore[attr-defined]
    frames = build_frames(monitor.rows, logger.decisions)
    return finish(name, scenario, seed, frames, summary)


def record_dqn(model: Any, scenario: str, seed: int) -> dict[str, Any]:
    env = TrafficSignalEnv(mode="eval")
    decisions: dict[float, str] = {}
    rewards: dict[float, float] = {}
    try:
        obs, info = env.reset(options={"scenario": scenario, "seed": seed})
        done = False
        while not done:
            action, _ = model.predict(obs, deterministic=True)
            act = int(action)
            decisions[float(info["sim_time"])] = "SWITCH" if act == 1 else "KEEP"
            obs, reward, terminated, truncated, info = env.step(act)
            rewards[float(info["sim_time"])] = float(reward)  # reward lands where the step ends
            done = terminated or truncated
        summary = info["summary"]
        monitor = RecordingMonitor.last_instance  # type: ignore[attr-defined]
        frames = build_frames(monitor.rows, decisions, rewards)
    finally:
        env.close()
    return finish(DQN_NAME, scenario, seed, frames, summary)


def finish(name: str, scenario: str, seed: int, frames: list[dict[str, Any]], summary: dict[str, Any]) -> dict[str, Any]:
    csv_path = OUT_DIR / f"{name}_{scenario}_s{seed}.csv"
    write_csv(csv_path, frames)
    entry = {
        "controller": name,
        "scenario": scenario,
        "seed": seed,
        "frames": len(frames),
        **summary_fields(summary),
        "csv_file": csv_path.name,
    }
    reference = reference_avg_wait(name, scenario, seed)
    entry["reference_test_avg_wait_s"] = reference
    status = "OK" if reference is None or abs(reference - entry["avg_wait_s"]) < 0.01 else "MISMATCH"
    print(f"  {name:<14} {scenario:<10} s{seed}: {len(frames):>4} frames, "
          f"avg_wait={entry['avg_wait_s']:.2f} s (test csv: {reference}) {status}")
    return entry


def reference_avg_wait(name: str, scenario: str, seed: int) -> float | None:
    """avg_wait for the same episode in results/eval/test_<name>.csv, if present."""
    path = EVAL_DIR / f"test_{name}.csv"
    if not path.exists():
        return None
    with path.open(encoding="utf-8") as f:
        for r in csv.DictReader(f):
            if r["scenario"] == scenario and int(r["seed"]) == seed:
                return float(r["avg_wait"])
    return None


# --------------------------------------------------------------------------- main
def main() -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--scenario")
    p.add_argument("--seed", type=int)
    args = p.parse_args()
    episodes = [(args.scenario, args.seed)] if args.scenario and args.seed is not None else TARGET_EPISODES

    missing = [str(route_file(sc, s)) for sc, s in episodes if not route_file(sc, s).exists()]
    if missing:
        sys.exit("Route files missing; run scripts/generate_scenarios.py --split test first:\n  "
                 + "\n  ".join(missing))

    from stable_baselines3 import DQN  # imported late so --help works without torch

    _ensure_sumo_dll_path()
    install_recording_monitor()
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    model = DQN.load(DQN_PATH, device="cpu")

    manifest_path = OUT_DIR / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8")) if manifest_path.exists() else []
    for scenario, seed in episodes:
        print(f"Episode {scenario} seed {seed}")
        new = [
            record_baseline("fixed_pkji", scenario, seed),
            record_baseline("queue_rule", scenario, seed),
            record_dqn(model, scenario, seed),
        ]
        keys = {(e["controller"], e["scenario"], e["seed"]) for e in new}
        manifest = [e for e in manifest if (e["controller"], e["scenario"], e["seed"]) not in keys] + new

    manifest.sort(key=lambda e: (e["scenario"], e["seed"], e["controller"]))
    manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"\nSaved {len(manifest)} replay files + manifest -> {OUT_DIR}")


if __name__ == "__main__":
    main()
