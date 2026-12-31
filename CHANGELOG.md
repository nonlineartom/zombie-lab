# Changelog

[Project index](docs/README.md) · [Detailed status](STATUS.md) · [Commit history](https://github.com/nonlineartom/zombie-lab/commits/main/)

These dated milestones describe `main`. [Research in progress](docs/README.md#research-outside-main)
has separate models and measurements. See the [crowd research changelog](https://github.com/nonlineartom/zombie-lab/blob/46b0bd7040310cc7db37c0c89d2c1295c3c68ac5/train/attention/CHANGELOG.md)
for experimental weights, trials and replays. Dates group related work across commits.

## 31 December 2026 — Engine-readiness training & optimization (`train/engine-26-terrain`)

Branch cut from `main` (`3b15291`) to prepare all 26 bodies, terrain sensing, LOD pose banks, and portable neural brains for integration into a custom destructible-environment zombie survival game engine (physics backend undecided; additional skins to be placed on top of the trained nets).

### Training-only sim-to-sim domain randomization (`8c4aec4`)

- Added six zero-default, training-only parameters to [zenv.c](train/zfast/zenv.c): `dr_mass` (body mass/inertia + `mj_setConst`), `dr_pd` (PD `kp`/`kv` preserved through `tone()` lumbar updates), `dr_damp` (joint damping), `dr_sol` (positive contact `solref` timeconst, floored at 4 ms), `dr_touch` (touch gain + Gaussian noise), and `dr_delay` (1-step 20 ms action-hold jitter).
- Verified `dr=0` parity via `zfast.check_env`: `office_worker` (≤ `4.02e-6` / `0.00`), `one_arm` (`0.00` / `0.00`), `legless` (`2.98e-8`). Full-DR smoke test ran cleanly at 28,605 sps (`bad=0`, zero NaNs).
- Confirmed `train/zfast/mirror.py` does not include the 51 terrain inputs, so all `--terrain 1` runs use `--mirror 0`.

### Cast-1 `CLIMBS` torque unification (`8c4aec4`)

- Baseline `step_height.py` showed the 9 legged non-giant Cast-1 bodies could only push up from 2–7 cm steps (`lanky_stalker` 10–12 cm) vs 18–20 cm typical blocks at 80% difficulty, with knee margins 1.87–2.15 (Cast-2 `CLIMBS` bodies: 2.76–3.18).
- Applied Cast-2 `CLIMBS` scaling (`hip_y` and `knee` `forcerange ×1.4`, `wmax ×0.75`, preserving peak power) to `office_worker`, `nurse`, `builder`, `hoodie_teen`, `farmer`, `hoodie_premium`, `one_arm`, `mutant_arm`, `lanky_stalker` and updated `CLIMBS` in [bodygen.py](train/bodygen.py). Left `bloated_giant` (knee margin 2.87, step 16/12 cm) and `legless` untouched.
- Post-patch knee margins rose to 2.62–3.01 and step heights to 5–15 cm (`lanky_stalker` 20–26 cm); `zfast.check_env` parity passed (≤ `3.22e-6`).

### Pre-upgrade baselines & post-freeze Cast-2 audit ([ENGINE_TRAIN_LOG.md](ENGINE_TRAIN_LOG.md))

- Flat-trained Cast-1 on `any 1.0` rubble (`reach.py`, n=96): `bloated_giant` 10%, `builder` 17%, `mutant_arm` 17%, `one_arm` 18%, `farmer` 20%, `office_worker` 27%, `hoodie_premium` 30%, `lanky_stalker` 33%, `hoodie_teen` 37%, `nurse` 43%. Baseline rise power exceeded 20 W/kg on `hoodie_teen` (22 W/kg) and `bloated_giant` (23 W/kg).
- Post-freeze Cast-2 audit (`~/zombie-lab-cast2` vs shipped `train/runs/keep/`):
  - `t2_one_leg/latest.pt`: 0.6-rubble recovery jumped 87% → **99%** (`terrain_eval` 79/76/72 → 73/68/66).
  - `t5_half_crawler/latest.pt`: `terrain_eval` at 0.50 jumped 31% → **43%**, 0.75 jumped 25% → **30%**.
  - `t6_big_head/latest.pt`: `any 1.0` reach jumped 85% → **95%** (blocks 1.0: 65% → 78%).
  - `t7_tiny_husk/latest.pt`: uses `feeble=0.18` and regressed on blocks/walls 0.8 (skipped).

### Active run: Wave 1A on `ogma` (M6, `/Volumes/ogma-store`)

- `e1_humanoid11` (PID 23709, 240M steps, 2,046 envs, 4 threads, warm-started from `cast2_people5.pt`, `feeble=0`, `tlev=0.35`, DR annealed over 10–60M steps): unified 11-humanoid terrain generalist for future reskins. Early ~23.6M check: 18k sps, `kl=0.016`, `std=0.15`, `T=0.34–0.38`, `t_ok=0.60–0.78`.
- `e1_one_arm` (PID 23710, 150M steps, 1,020 envs, 3 threads, from `one_arm_0650.pt`): ~20.2M check: 15k sps, `rise=0.90`, `own=0.92`, `t_ok=0.81`, `T=0.16`.
- `e1_lanky_stalker` (PID 23711, 150M steps, 1,020 envs, 3 threads, from `lanky_stalker_0650.pt`): ~18.3M check: 14k sps, `rise=0.90`, `own=0.89`, `t_ok=0.78`, `T=0.15`.

## 30 December 2026

**Crowd behaviour**

- Added local responses to [rally calls](evidence/hunt/rally.json) and
  [Wild groups](https://github.com/nonlineartom/zombie-lab/commit/5a08ce1cc8c97d0eafca8838b17152a34d05572a) with shared tendencies and individual variation.
- Added [Cover](https://github.com/nonlineartom/zombie-lab/commit/473053e8b18e3c098cdcdf65f1856e516c73a351) for searches after losing sight and [Adaptive assignments](https://github.com/nonlineartom/zombie-lab/commit/7785a8b509021a0b1356e3b02aa6e4064cff0627) for four-body ambushes. Both are optional.
- Added [neighbour motion forecasts](evidence/hunt/traffic.json) to the full cast and a
  [terrain pursuit policy](https://github.com/nonlineartom/zombie-lab/commit/da6a59346d7cc4d444b17479072ec7bf4df58d5d) for five more bodies.
- Added optional [Surges](docs/HUNT.md#choosing-when-to-join). In the full cast, shared timing increased nearby rushes but also increased falls relative to ordinary pursuit. Full-cast Surges are off by default.

**Evidence and reproducibility**

- Linked [the repeated sound study](docs/README.md#research-outside-main)
  and **The sixth alarm** replay. Personal sound memories and the optional
  excitement model remain on the research branch.
- Indexed the [attention and sound-path experiments](docs/README.md#research-outside-main)
  with pinned results and two offline recordings. The default district
  behaviour and model selection on `main` remain unchanged.
- Added [matched role draws](evidence/hunt/Eight_draws.html) and
  [the contact audit](evidence/hunt/windows/attacks.json) across 9,600 timing chases.
  The two alternative Clever timing models remain [replay comparisons](docs/README.md#models-checkpoints-and-training).
- Saved [pursuit checkpoints and export checks](docs/HUNT_TRAINING.md#run-a-second-experiment)
  for both flat and uneven ground. The [pack study](https://github.com/nonlineartom/zombie-lab/commit/1c37a7815bd95a216bf7f7bb471ba9c43f1adcb3) records the tested revision.
- Added a [project index](docs/README.md) linking runtime models, training, research and historical notes.

## 29 December 2026

- Expanded from eleven to 26 fitted bodies. The second cast trained on
  [broken and moving ground](docs/SECOND_CAST.md). The [master lab](https://github.com/nonlineartom/zombie-lab/commit/da2a7d4901a64d7409ed1611e0300cf2ecb4d6be) brought the cast and terrain together.
- Introduced [four pursuit personalities](docs/HUNT.md#four-ways-to-hunt),
  a [shared recurrent policy](https://github.com/nonlineartom/zombie-lab/commit/1f2d80b684bf6af56556fd9d3e2a82bdea6f35f9) and calls between the physical and reduced crowds.
- Added a [faster flat-ground gait](https://github.com/nonlineartom/zombie-lab/commit/ea647265fb09e7c387583d1879b91e3fca20b624) for six compatible bodies.

## 28 December 2026

- Recorded the [Phase 2 baseline](https://github.com/nonlineartom/zombie-lab/commit/a690a8ef6583386d4f9ba516bdf71df4017f5e99) covering the eleven-body yard,
  district crowds up to 6,000, local contacts and climbing experiments.
- Added [reproduction and verification instructions](docs/PHASE_2_HORDE.md#rebuild-and-verify).
  The [first cast results](docs/ACCEPTANCE_RESULTS.md) preserve the earlier movement tests.
