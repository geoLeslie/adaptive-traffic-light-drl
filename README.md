# Adaptive Traffic Light Control with Deep Reinforcement Learning (SUMO + DQN)

Deep Q-Network (DQN) traffic signal controller for an isolated four-approach urban intersection in **SUMO (`1.28.0` / `libsumo`)**, benchmarked against Indonesian **PKJI** fixed-time signal plans and an adaptive **Queue-Rule** heuristic across five demand regimes (`balanced`, `unbalanced`, `surge`, `shift`, and unseen `stress`).

**Current Project Status:** **Steps 1–12 Complete.** Environment, baselines, multi-seed DQN training (`150k` steps), validation model selection (`dqn_full_s100`), locked held-out `test` evaluation (`seeds 80–99`), error analysis, waiting-time feature ablation, high-resolution figures, step-by-step and 1-second replay exports, and the interactive web replay visualizer (`web/`) are complete. See [`docs/findings_dqn_test.md`](docs/findings_dqn_test.md) for full experimental findings.

---

## Held-Out Test Split Benchmark (`seeds 80–99`, 100 Episodes)

| Controller | Mean Wait (`s`) | Max Wait (`s`) | Worst-Appr Wait (`s`) | Mean Queue (`veh`) | Throughput (`veh`) | Unserved (`veh`) | Unseen `stress` Wait (`s`) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `fixed_pkji` (Static Timer) | 35.97 ± 18.41 | 135.79 ± 47.32 | 56.53 ± 26.65 | 11.93 ± 7.89 | 671.05 | 2.07 | 62.92 ± 7.80 |
| `queue_rule` (Adaptive Heuristic) | 24.34 ± 22.19 | 111.95 ± 70.74 | 35.29 ± 33.34 | 8.93 ± 9.83 | 671.91 | 1.34 | 67.42 ± 8.06 |
| **`dqn_full_s100` (Selected DQN)** | **20.31 ± 15.79** | **80.36 ± 29.97** | **27.54 ± 19.36** | **7.44 ± 7.33** | **672.76** | **0.32** | **50.56 ± 7.30** |
| `dqn_ablation_nowait_s100` | 20.94 ± 15.21 | 86.39 ± 29.95 | 28.37 ± 19.12 | 7.61 ± 7.18 | 672.81 | 0.20 | 49.99 ± 7.60 |

- **Primary Target (`< 24.5 s` and `>= 10%` better than `fixed_pkji`):** Achieved **`20.31 s`** (**`-43.5%`** vs. `fixed_pkji`) with zero throughput loss (`672.76` vs. `671.05`) and **`-84.5%`** lower unserved backlog.
- **Secondary Benchmark (`queue_rule`):** Outperforms `queue_rule` by **`-16.6%`** overall and **`-25.0%`** on unseen `stress` congestion.

### Validation Model Comparison
![Validation Model Selection](results/figures/fig1_validation_model_selection.png)

### DQN Learning Curve Convergency
![DQN Learning Curves](results/figures/fig2_dqn_learning_curves.png)

### Testing Performance on 5 Scenarios
![Held-Out Test Scenario Comparison](results/figures/fig3_test_scenario_comparison.png)

---

## Project Roadmap

- [x] **Steps 1–3:** SUMO network, 5 demand regimes (`balanced`, `unbalanced`, `surge`, `shift`, `stress`), and train/val/test seed splits (`configs/splits.json`).
- [x] **Steps 4–5:** PKJI/MKJI fixed-time and tuned adaptive `queue_rule` baselines (`docs/findings_baselines_pkji.md`).
- [x] **Steps 6–7:** Gymnasium `TrafficSignalEnv` (`11-D` state, safety-enforced phase transitions) & multi-seed DQN training (`s42`, `s100`, `s2026`).
- [x] **Step 8:** Validation checkpoint & seed selection (`dqn_full_s100` selected at `11.93 s` across 80 validation episodes).
- [x] **Step 9:** Locked held-out `test` split evaluation (`results/eval/final_test_summary_table.csv`).
- [x] **Step 10:** Episode-level error analysis (`results/eval/error_analysis_report.json`) & waiting-time feature ablation (`dqn_ablation_nowait_s100`).
- [x] **Step 11:** Step-by-step episode replay exports (`results/replays/replay_manifest.json`), plus 1-second replays for all three controllers on a shared time axis (`results/replays/per_second/manifest.json`). Every exported episode matches its `avg_wait` in `results/eval/test_*.csv`.
- [x] **Step 12:** Interactive web replay visualizer (`web/`, see [Web Replay Visualizer](#web-replay-visualizer)).
- [ ] **Steps 13–14:** Final academic report (`report/`) and demo video.

---

## Web Replay Visualizer

Static page (HTML + Tailwind CSS + plain JavaScript, no build step) that replays `fixed_pkji`, `queue_rule`, and `dqn_full_s100` side by side on the same held-out test episode: `balanced` (seed 80), `unbalanced` (seed 81), `shift` (seed 97), and unseen `stress` (seed 89).

- **Three synchronized intersections** (left-hand traffic, as in the SUMO network): signal states per second, stopped queues colored by waiting time, approaching cars, and crossing cars drawn with their real turn movement.
- **Playback controls:** play/pause, 1×–60× speed, timeline scrubber, keyboard shortcuts (Space, ←/→, Shift+←/→), and deep links such as `web/index.html?ep=stress&t=1500&paused`.
- **Live comparison:** running total of vehicle-time stopped, and a queue-over-time chart (hover for values, click or drag to seek).
- **Results:** per-episode metrics, and the full 100-episode test table from `results/eval/final_test_summary_table.csv` with a metric switcher.
- **Episode notes:** e.g. the `unbalanced` seed 81 note jumps to the two premature DQN switches identified in Step 10 (decisions at `t = 1008 s` and `1218 s`).

**Open it:** double-click `web/index.html`, or serve the folder with `python -m http.server 8000 --directory web` and open `http://localhost:8000`. Tailwind and the font load from a CDN, so an internet connection is required.

**Rebuild the web data** after re-exporting replays:

```powershell
python scripts\export_replays_per_second.py   # needs SUMO, see Setup below
python scripts\build_web_data.py              # writes web/data/replays.js
```

---

## Setup & Reproduction (Windows)

SUMO is installed through pip (`eclipse-sumo`); no separate SUMO installer is needed.

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt

# Point SUMO_HOME at the pip-installed SUMO (used to locate the libsumo DLLs)
$env:SUMO_HOME = python -c "import sumo; print(sumo.SUMO_HOME)"
setx SUMO_HOME "$env:SUMO_HOME"

# Route files are git-ignored; regenerate them (deterministic per seed)
python scripts\generate_scenarios.py --split test
```

After regenerating, `git diff sumo/routes/generated/manifest.json` should show no changes, confirming the demand is identical to the evaluated episodes.

---

## Key Repository Artifacts

- `configs/` — Environment (`env.json`), DQN hyperparameters (`dqn.json`), signal plans (`pkji_timer.json`, `queue_rule.json`), and split definitions (`splits.json`).
- `scripts/` — Training (`train_dqn.py`), locked test evaluation (`evaluate_test.py`), error trace (`error_analysis.py`), ablation (`run_ablation_nowait.py`), plotting (`plot_results.py`), replay export (`export_replays.py` per decision, `export_replays_per_second.py` per second), and web data bundling (`build_web_data.py`).
- `results/eval/` — Raw episode CSVs, `final_test_summary_table.csv`, `test_dqn_multiseed_summary.json`, and `error_analysis_report.json`.
- `results/figures/` — Publication-ready 300-DPI charts (`fig1_validation_model_selection.png`, `fig2_dqn_learning_curves.png`, `fig3_test_scenario_comparison.png`).
- `results/replays/` — Step-by-step trajectory CSVs and `replay_manifest.json` comparing `fixed_pkji`, `queue_rule`, and `dqn_full_s100`.
- `results/replays/per_second/` — 1-second replay CSVs (phase incl. yellow/all-red, per-approach queues and vehicles, max waits, crossings with turn movement, decisions, DQN reward) and `manifest.json` with episode summaries.
- `web/` — Interactive replay visualizer (`index.html`, `js/`, `css/`) and its generated data bundle (`data/replays.js`); see [`web/README.md`](web/README.md).
- `docs/` — Formulation (`rl_formulation.md`), baseline findings (`findings_baselines_pkji.md`), and complete DQN test/ablation findings (`findings_dqn_test.md`).
