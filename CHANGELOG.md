# Changelog

[Project index](docs/README.md) · [Detailed status](STATUS.md) · [Commit history](https://github.com/nonlineartom/zombie-lab/commits/main/)

These dated milestones describe `main`. [Research in progress](docs/README.md#research-outside-main)
has separate models and measurements. See the [crowd research changelog](https://github.com/nonlineartom/zombie-lab/blob/46b0bd7040310cc7db37c0c89d2c1295c3c68ac5/train/attention/CHANGELOG.md)
for experimental weights, trials and replays. Dates group related work across commits.

## 31 December 2026 — Engine-readiness training & optimization (`train/engine-26-terrain`)

Branch cut from `main` (`3b15291`) to prepare all 26 bodies, terrain sensing, LOD pose banks, and portable neural brains for integration into a custom destructible-environment zombie survival game engine (physics backend undecided; additional skins to be placed on top of the trained nets).

### Training-only sim-to-sim domain randomization (`8c4aec4`)

- **Phase 2 Wave A/B progress (2027-01-01)**: shipped C11 `engine_sdk/` (`b2f4d0a`: 38/38 INT8w, 26/26 brains, 9.3 us 64z×51p heightfield, 1.07–1.28 ms/f 10k horde w/ `drift=0.0`) + morphology-conditioned `WindowNetV2` (`6d903ef`: 7,749p, 90.1% agree / 83.9% leave-4-out). Stopped `e2_hands_humanoid11` at 35M (`lift_hand_share=0.07 < 0.10`); launched sharper `e2_hands_v2` (90M).
- **Phase 2 `engine_sdk` C++17 compatibility test (2027-01-01)**: added `engine_sdk/tests/test_cpp_compat.cpp` to `Makefile` `test` target (links `libzlab_sdk.a`, exercises all 4 headers under `clang++ -std=c++17 -O3 -Wall -Wextra -Werror`); `make test` green (5/5 suites).
- **Phase 2 Wave A1 closeout (2027-01-01)**: stopped `e2_hands_v2` at 32.7M (`rose 0/20` on `office_worker` & `nurse`, `rew 3.07→5.48`; root cause in `train/zfast/zenv.c:1203` per-hand `down=1` payout dominating standing) and retired hands-first shaping for Phase 2. `e1_hands_humanoid11` missed strict `reskin_probe.py` gate by 1 pp (`base_ow reach0.6=84%<85%`, `asym_combo rec0.6=89%<90%` despite `asym_combo reach0.6=80%` vs `68%`), so retained `engine_humanoid11_base.pt` + `engine_hunt_rush11.pt`.
- **Phase 2 Wave B1 outlier PPO & promotion (2027-01-01)**: promoted `e2_ball` → `cast2_ball` (`49.22% → 54.33%` 9-cell mean, `+5.11 pp`, `walls 1.0: 21→38%`, `any 1.0: 45→52%`, `rec 0.6: 90→92%`, `13 W/kg`, `tlev=0.651`, INT8w `173,500 B`, `max_err=0.01982`). Rejected `e2_bloated_giant` strictly on `rec 0.6` (`84→81%`, despite `+1.11 pp` reach & `21→20 W/kg`) and `e2_half_crawler` (`38.3→37.0%`, `rec 71/74→69/72%`).
- **Phase 2 Wave C & D complete (2027-01-01)**: 12-pass Lite re-distillation flipped `engine_one_arm` (`208,144`), `cast2_stilt_legs` (`208,144`), and `engine_one_leg` (`176,128`) FAIL→PASS; `cast2_ball` routed to `policies_int8w/` to preserve `e2_ball` (`-5 pp` at `any 1.0` Lite). Final gated Lite track: **13/19 PASS** (**20/26 bodies**), active mixed track **`1.69 MiB` (`1,773,056 B`)**. Reverted 5 unchanged-teacher FAIL Lite dirs to `<0.04` parity, re-exported 26-body LOD (`lowFrames=0`, `ball` `cost=0.0000`) & manifest (`201` files), updated docs, and passed all SDK (`5/5`), export, handoff (`maxSwitchDrift=0`), and `web` build/`test`/`test:hunt` checks.
- **Finalized `engine_export/` 26-body integration package & Step D/E verification (`train/engine-26-terrain`, 2027-01-01)**: exported 19 FP32 + 19 `zlab-int8w-v1` + 19 distilled Lite policies (**11/19 PASS** strict `dr=0` gates covering 18/26 bodies; 8/19 routed to `policies_int8w/`), 27 portable brains (`67,580` params, `263.98 KB FP32`, `TrailAdvisor` excluded), 53 body files, and 26-body LOD/promotion banks (`lowFrames=0` on all 26). Verified `verify-engine-export.mjs`, `check-attention-handoff.mjs` (`maxSwitchDrift=0`), `check_env.py` (9/9 OK), `terrain_parity` (5/5 OK), `ground_reach.mjs`, and `web` `build`/`test`/`test:hunt` (all exit 0 after clean `web/public/lab` resync). Added `docs/ENGINE_INTEGRATION.md`, `engine_export/README.md`, and updated `STATUS.md`, `docs/README.md`, `ENGINE_TRAIN_LOG.md`.
- **Step 2 `e1_hands_humanoid11` (90M) rejected strictly on `hand_share` gate** (`0.052` vs `>=0.20` required; rec0 `99.7%`, `any 0.8/1.0` `55.0%/44.7%` vs `52.3%/39.5%`, peak `11–18 W/kg`); retained `engine_humanoid11_base.pt` + `engine_hunt_rush11.pt` and exported final 2/19 FP32+INT8w policies.
- **Retained `cast2_two_heads.pt` — all 26 bodies locked in** (`two_heads`: 65.9% vs 64.7% mean reach, 100/98% rec, 13 vs 14 W/kg peak); started Step 2 `e1_hands_humanoid11` A/B (90M, ~29k sps, ETA ~05:35Z).
- **Retained `cast2_scythe_arm.pt` & `cast2_stilt_legs.pt` after `dr=0` gates** (`scythe_arm`: 62.9% vs 62.7% mean reach, 100/99% vs 100/98% rec, 15 W/kg peak; `stilt_legs`: 67.8% vs 61.3% mean reach, 99/96% vs 100/94% rec, 20 W/kg peak); 25 of 26 bodies locked in (`e1_two_heads` at 32.6M/40M).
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

### Mid-tier PC optimization study ([docs/MID_TIER_PC_OPTIMIZATION.md](docs/MID_TIER_PC_OPTIMIZATION.md))

Four-engineer local M5 Pro benchmark & architecture audit for running all 26 unique zombie brains concurrently inside `2–4 ms/frame` on a mid-tier 6C/12T gaming PC (Ryzen 5 5600 / i5-12400F, 16 GB RAM, 60 FPS) with destructible environments and 1k–10k crowds:

- **Physics scaling:** Monolithic `Pack` hit `O(N^2.7–3.4)` in `DENSE` (`324.98 ms` at 48z) and `1,446 ms` in a dogpile stress test; `mju_threadpool` capped at `1.42–1.52×`. Dynamic spatial islands (`K × pack_4`, `Newton iter=15–20, ls=8, islON, noslip=0`) with spin-wait atomic work-stealing hit **`5.1–6.0×` speedup (`0.47 ms` @ 48z, `0.65 ms` @ 64z on M5 Pro)** — est. `1.7–2.8 ms` peak `[EST]` on 4 workers with rubble. Caught `mjModel` mutation data race in `sim.ts` (`loosen`/`muscleLimits`) and `<size memory="20M"/>` waste (1.28 GB → 22–40 MiB at `512K`/`1–2M`).
- **Policy compression & distillation:** Zero-training per-row symmetric **INT8w + `exp2_p3`** (`0.000009` MAE) shrinks 17 post-`humanoid11` nets 4× (`10.22 → 2.64 MiB`, zero statistically significant closed-loop regression across 576 reach + 384 recover trials). Real wildcard PPO deltas are high-rank (`eff_rank = 94–100`) with large `obsRMS` shifts (`0.31–0.66`), so **17 independent distilled MLPs (`Lite [176,128]` = `897–918 KiB` INT8 total, `1.63 µs/z` SDOT) beat Shared-Trunk + LoRA** on RAM, MACs (`3.3×`), and skin `#27+` extensibility. Flagged L0 dynamic per-tensor W8A8 outlier spike (`max err 0.2025`).
- **Destructible terrain & sensing:** Dirty-chunk **`32×32 @ 5 cm` lazy multi-layer heightfield cache** dropped probe cost from `1,593 ns` (`mj_ray` 500 boxes = `6.22 ms` @ 64z) to **`1.22 ns` (`0.005 ms` @ 64z — 1,306× faster)**, `6.49 MB` (64×64 m) / `25.97 MB` (128×128 m), **`114 µs`** per 9-chunk blast rebuild. Closed-loop `n=192` ablations confirmed keep `5 cm` / `50 Hz` (`20 cm` degraded `r30` −2.6 to −4.2 pts, `tiny_husk` falls +17%). Caught idle parked mocap box tax (`+65.2%` at 110 vs `+0.7%` at 12) → per-island `12–16` box rubble proxy pools with `mjENBL_SLEEP` (−26% to −38%).
- **3-tier crowd LOD & 5 Hz brains:** ALL shipped `main` + 3 portable `research/crowd-attention` weights total **`263.98 KB FP32`** (keep FP32 in L2). Native C SoA 8-wide ran **10,000 zombies staggered 5 Hz in `0.0623 ms/f` core (`0.2855 ms/f` w/ 100% active attention/recall/renewal, 1T)**. Flagged `SwarmRoutes` O(V³) Floyd-Warshall, `SoundMemory` FIFO eviction, `WindowNet` hardcoded 26-ID one-hot, and `physicalBudget.ts` `[11,17,23]` cap (expand to `48–64` Tier-0 slots).

### Wave 1 progress on `ogma` (M6, `/Volumes/ogma-store`)

- `e1_humanoid11` (240M steps, 2,046 envs, 4 threads, from `cast2_people5.pt`, `feeble=0`, full DR): **COMPLETE (~21:25Z)** — final `ground=[0.617, 0.576, 0.595, 0.737, 0.497]`, all 11 bodies `T=0.54–0.67`, `W/kg 4.3–6.1` (`hoodie_teen` 5.9 mean vs 22 W/kg peak baseline). Early gate evals (`reach.py`, `recover.py`, `power`, `reskin_probe.py`) running on 2 spare cores.
- `e1_one_arm` (150M steps, from `one_arm_0650.pt`, full DR): **COMPLETE** — `ground=[0.452, 0.505, 0.425, 0.635, 0.380]`, `T=0.49`, `t_ok=0.60`, `rise=0.71`, `W/kg=5.2` (early gate eval running).
- `e1_lanky_stalker` (150M steps, from `lanky_stalker_0650.pt`, full DR): **COMPLETE** — `ground=[0.379, 0.422, 0.354, 0.533, 0.318]`, `T=0.41`, `rise=0.82`, `W/kg=6.6` (early gate eval running).
- `e1_mutant_arm` (140M steps, from `mutant_arm_0610.pt`, DR `[20,70]`): **47.0M / 140M** (13k sps, `T=0.30`, `t_ok=0.66–0.70`, `W/kg=5.4`, ETA ~23:30Z).
- `e1_bloated_giant` (140M steps, from `giant_g7.pt`, `super_wkg=10.0, super_walk=6.5, c_super=0.8`, DR `[20,70]`): **38.5M / 140M** (13k sps, `T=0.22`, `rise=0.89`, `W/kg=7.0`, `burst=0.092`, ETA ~23:40Z).
- `e1_legless` (120M steps, from `legless_0430.pt`, `--std-min 0.12 --mirror 0`, `cr_flat=0.35, w_clamber=4`, DR `[20,60]`): **LAUNCHED (21:28Z)** at 20k sps (`1.3M`: `up=0.91, t_ok=0.85, T=0.16, W/kg=3.1`, ETA ~23:10Z).
- Added [train/reskin_probe.py](train/reskin_probe.py) for zero-shot unseen humanoid XML robustness evaluation.
- **Eval-DR fix & `e1_humanoid11_s2` decision (~21:55Z):** Caught that `reach.py`, `recover.py`, and `terrain_eval.py` inherited `dr_*` and `fric_lo/hi` from checkpoint `env_params`; patched all three to default to `dr=0, fric=0.7-1.2` (overridable via `--set`). Early `e1_humanoid11` gate showed strong `blocks`/`walls` parity (e.g. `runner` walls 1.0: 68->80%, `bride` walls 0.8: 65->75%) but -8 to -15 pts at `dr=0` on `any 0.8/1.0` (`broken`/`rubble`/`mixed` under-trained under `t_tough=0.55`). Lowered `t_tough` live to `0.20` on `e1_mutant_arm`/`e1_bloated_giant` and queued `e1_humanoid11_s2` (+160M, `t_tough=0.20`) into the freed `e1_legless` slot.
- **Clean `dr=0` Cast-1 Wave-1 gains (so far):** `any 1.0` reach surged on every Cast-1 body — `office_worker` 27->47%, `nurse` 43->67%, `builder` 17->34%, `hoodie_teen` 37->81% (+44 pts!), `farmer` 20->40%, `hoodie_premium` 30->57%, `one_arm` 18->42% (`rec0.6` 87->91%), `lanky_stalker` 33->59% (`rec0.6` 82->89%); first power checks all well under 20 W/kg (`office_worker` 14, `nurse` 15, `builder` 11). `control.json` `t_tough=0.20` confirmed live on `e1_mutant_arm` (`92.0M/140M`, `broken`/`rubble` +11.7/+10.5 pts) and `e1_bloated_giant` (`82.3M/140M`, `burst=0.076`). `e1_legless` at `65.3M/120M` (`21k sps`, `ground=[0.500, 0.438, 0.461, 0.480, 0.439]`, `T=0.47`).
- **Wave-1 power, reskin probe & `e1_legless` complete (~23:05Z):** All 13 Wave-1 part-1 bodies passed peak `<= 20 W/kg` (`hoodie_teen` 22->17, `office_worker` 14, `nurse` 15, `builder` 11, `farmer` 12, `hoodie_premium` 14, `riot_officer` 14, `bride` 15, `chef` 12, `old_woman` 9, `runner` 20, `one_arm` 15, `lanky_stalker` 20). Zero-shot `reskin_probe.py` held `reach0.6` at **82-84%** and `rec0.6` at **97-100%** across +/-12% mass and +10% limbs (`asym_combo`: 64% reach, 91% rec0.6). **`e1_legless` FINISHED** (`120M`, `ground=[0.748, 0.595, 0.635, 0.678, 0.599]`, `T=0.66`, `W/kg=2.9`); launched **`e1_humanoid11_s2`** (+160M, restored `tlk`, `t_tough=0.20`, DR active). `e1_mutant_arm` (`135.8M/140M`, `T=0.50`) and `e1_bloated_giant` (`126.0M/140M`, `T=0.39`, `burst=0.066`) finishing shortly.
- **Wave 1B complete & Cast-2 outliers launched (~23:22Z):**
  - `e1_legless` `dr=0` gate **PASS** (`terrain_eval.py`: `0.25` 70->77%, `0.50` 52->69%, `0.75` 46->60%, falls cut 2-3x; `rec 0/0.6`: 68%/69%; peak **10 W/kg**).
  - `e1_mutant_arm` **COMPLETE** (140M, `ground=[0.546, 0.465, 0.515, 0.575, 0.407]`, `T=0.51`, `W/kg=5.1`) and `e1_bloated_giant` **COMPLETE** (140M, `ground=[0.438, 0.339, 0.475, 0.494, 0.316]`, `T=0.42`, `rise=0.87`, `W/kg=6.7`, `burst=0.072`); `dr=0` evals running (`eval_w1b.sh`).
  - `e1_humanoid11_s2` at `24.9M/160M` (24k sps, ETA ~00:55Z, `T=0.61-0.65`).
  - Launched **`e1_knuckle_brute`** and **`e1_ball`** (100M steps, 3T each, restored `tlk`, `t_tough=0.40`, DR `[10,50]`, `--mirror 0`).
- **Wave 1B final `dr=0` gate (~23:42Z):**
  - `e1_mutant_arm` **PASS**: `any 1.0` reach **17%->57%** (+40 pts), `rec 0/0.6` **100%/94%**, peak **16 W/kg** (2% >15).
  - `e1_bloated_giant`: `any 1.0` reach **10%->48%** (+38 pts), `rec 0/0.6` **100%/84%** (+11 pts on rubble!), peak **21 W/kg** (20% >15 vs 23 W/kg / 36% baseline); queued 40M-step **`e1_bloated_giant_pow`** (`super_wkg=8.0, c_super=1.2`) to pull cleanly `<= 20 W/kg`.
  - Active progress: `e1_humanoid11_s2` `45.8M/160M` (`ground=[0.692, 0.589, 0.653, 0.756, 0.534]`, `T=0.61-0.68`, ETA ~01:13Z); `e1_knuckle_brute` `15.7M/100M` (`T=0.69`); `e1_ball` `16.3M/100M` (`T=0.58`).

## 1 January 2027 — `e1_humanoid11_s2`, `e1_knuckle_brute`, `e1_ball` Complete (`train/engine-26-terrain`)

- **`e1_humanoid11_s2` COMPLETE (160M, 400M cumulative):** final `tlk=[0.853, 0.633, 0.798, 0.805, 0.613]` (`tlev=0.740`), all 11 humanoids at **`T=0.69-0.80`** (`W/kg 4.2-6.0`) with full DR — matching `cast2_people5.pt` on broken/rubble/mixed.
- **`e1_knuckle_brute` COMPLETE (100M):** final `tlk=[0.923, 0.631, 0.833, 0.783, 0.610]` (`tlev=0.756`, **+5.6 to +10.6 pts** across all 5 kinds vs shipped `cast2_knuckle_brute.pt`).
- **`e1_ball` COMPLETE (100M):** final `tlk=[0.666, 0.480, 0.762, 0.705, 0.459]` (`tlev=0.614`, +8.6 pts on rubble vs `cast2_ball.pt`).
- **Gate eval running** (`eval_h11s2_kb_ball.sh`: `dr=0` + DR-stressed 5-body comparison + `reskin_probe.py`).
- **Launched next wave** (`--mirror 0`, omitting `--tlev`): `e1_half_crawler` (100M from `t5_half_crawler/latest.pt`), `e1_bloated_giant_pow` (40M power-polish), and `e1_one_leg` (40M DR polish from `t2_one_leg/latest.pt`).
- **Option A humanoid split & `e1_one_leg` complete (~02:19Z):** Retained `cast2_people5.pt` (+ `hunt_dash_40M.pt`) for the 5 Cast-2 people (zero regression on `dr=0` and full DR stress); promoted `e1_humanoid11_s2` (pending `power <= 20 W/kg`) for the 6 Cast-1 humanoids (`any 1.0`: `office_worker` 27->43%, `nurse` 43->60%, `builder` 17->43%, `hoodie_teen` 37->81%, `farmer` 20->41%, `hoodie_premium` 30->62%; `rec 0.6` 95-100%) and universal reskin base, to be paired with `e1_hunt_rush11`. `e1_knuckle_brute` beat `cast2_knuckle_brute.pt` across all 9 `reach.py` cells (`walls 0.8`: 27->45%, `any 1.0`: 52->58%); `e1_ball` mixed (`any 1.0`: 45->50%, `walls 1.0`: 20->13%). `e1_one_leg` **COMPLETE** (40M, `tlk=[0.978, 0.741, 0.966, 0.852, 0.882]`, `T=0.88`); launched `e1_big_head` (40M DR polish from `t6_big_head/latest.pt`).
- **Final gates, `e1_bloated_giant_pow` complete & `e1_hunt_rush11` launched (~02:35Z):**
  - `e1_humanoid11_s2` frozen as `runs/keep/engine_humanoid11_base.pt` (all 11 bodies **<= 19 W/kg**; 6 Cast-1 bodies **11-18 W/kg**, `rec 0.6` 94-100%; `reskin_probe.py` **89% reach0.6 / 100% rec0.6** base, **68% / 92%** extreme `asym_combo`).
  - `e1_knuckle_brute` **PROMOTED** (`runs/keep/engine_knuckle_brute.pt`: `rec 0/0.6` 99/99%, peak **19 W/kg**); `cast2_ball.pt` **RETAINED** (`e1_ball` tied `rec`/13 W/kg, -0.3 pp 9-cell mean `reach.py`).
  - `e1_bloated_giant_pow` **COMPLETE** (40M, `T=0.44`, `burst=0.038` halved from 0.072); `dr=0` eval running alongside `e1_one_leg`.
  - Added [train/hunt/rush11.zsh](train/hunt/rush11.zsh) and launched **`e1_hunt_rush11`** (48M, 2,046 envs, 4T, mild DR, `--mirror 0`).
- **Promotions & Cast-2 polish progress (~02:56Z):**
  - `e1_one_leg` **PROMOTED** (`runs/keep/engine_one_leg.pt`): `rec 0/0.6` **100%/100%** (shipped 91/87%, **+13 pts** on rubble!), `terrain_eval.py` 77/74/70% (`up` 94%), peak **16 W/kg** (0% >15).
  - `e1_bloated_giant_pow` **REJECTED** (kept peak 21 W/kg while dropping reach 48->34% and `rec0.6` 84->73%); promoted `e1_bloated_giant` -> `runs/keep/engine_bloated_giant.pt`.
  - `e1_half_crawler` **COMPLETE** (100M, `tlk=[0.409, 0.329, 0.344, 0.383, 0.294]`, `dr=0` eval running); launched `e1_tiny_husk` (40M DR polish, `feeble=0`). `e1_big_head` (`33.9M/40M`) and `e1_hunt_rush11` (`27.5M/48M`, 22k sps) finishing shortly.
- **`e1_half_crawler` promoted, `e1_hunt_rush11` & `e1_big_head` complete (~03:16Z):**
  - `e1_half_crawler` **PROMOTED** (`runs/keep/engine_half_crawler.pt`: `terrain_eval.py` 49/38/28% vs shipped 46/30/28%, `rec 0/0.6` **71/74%**, peak **9 W/kg**).
  - `e1_hunt_rush11` **COMPLETE** (`runs/keep/engine_hunt_rush11.pt`: 48M steps, `tlk=[0.310, 0.322, 0.307, 0.321, 0.300]`, matching `hunt_dash_40M.pt` across all 11 humanoids with mild DR).
  - `e1_big_head` **COMPLETE** (40M, `T=0.97`, `dr=0` eval running). Launched `e1_armless` and `e1_scythe_arm` (40M DR polish each, `--mirror 0`) alongside `e1_tiny_husk` (`24.2M/40M`).
- **`big_head` gate (~03:31Z):** Promoted `t6_big_head/latest.pt` -> `runs/keep/engine_big_head.pt` (9-cell `reach.py` mean **82.7%** vs shipped 78.2% / `e1_big_head` 79.2%; `blocks 1.0` 65->**78%**, `any 1.0` 85->**95%**, `rec 0/0.6` **100/100%**).
- **`tiny_husk` retained, `e1_armless` complete & `e1_two_heads` launched (~04:02Z):** Retained `cast2_tiny_husk.pt` (9-cell mean **75.7%** vs `e1_tiny_husk` 71.2%, `rec 0/0.6` **100/100%**, peak **16 W/kg**). `e1_armless` **COMPLETE** (40M, `tlk=[0.971, 0.809, 0.959, 0.932, 0.796]`, `dr=0` eval running); launched final Cast-2 wildcard **`e1_two_heads`** (40M DR polish, `--mirror 0`).
- **`armless` retained, `e1_scythe_arm` & `e1_stilt_legs` complete (~04:23Z):** Retained `cast2_armless.pt` (9-cell mean tied **81.0%**, `rec 0/0.6` **100/100%** vs `100/99%`, peak **15 W/kg**). `e1_scythe_arm` (`tlev=0.862`) and `e1_stilt_legs` (`tlev=0.774`, up from `0.758`) **COMPLETE**; `dr=0` gates running. Final wildcard `e1_two_heads` at `18.3M/40M` (ETA ~04:47Z).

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
