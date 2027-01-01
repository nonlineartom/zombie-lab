# Engine Integration Guide — 26-Body Terrain Training & Export (`train/engine-26-terrain`)

This document summarizes the 26-body engine-readiness campaign trained on `ogma` (Apple M6 Mac mini, 12 cores, `/Volumes/ogma-store/zombie-engine-train`), the verified [`engine_export/`](../engine_export/README.md) package, runtime contracts, and backend recommendations for integrating all 26 bodies + future skins into a custom destructible-environment zombie survival game.

Companion performance architecture study: [`MID_TIER_PC_OPTIMIZATION.md`](MID_TIER_PC_OPTIMIZATION.md). Full chronological run log: [`../ENGINE_TRAIN_LOG.md`](../ENGINE_TRAIN_LOG.md).

---

## 1. Executive Summary

- **26/26 bodies locked in** under a clean **`dr=0, fric=0.7–1.2`** gate across **17 unique 50 Hz locomotion nets + 2 pursuit nets = 19 total 50 Hz nets**.
- **Zero-regression humanoid split (Option A):** retained `cast2_people5` + `hunt_dash` for the 5 Cast-2 people (`riot_officer`, `bride`, `chef`, `old_woman`, `runner`), and promoted `engine_humanoid11` + `hunt_rush11` for the 6 Cast-1 humanoids (`office_worker`, `nurse`, `builder`, `hoodie_teen`, `farmer`, `hoodie_premium`) + **universal zero-shot reskin base (`#27+`)**.
- **Cast-1 terrain uplift:** `any 1.0` reach jumped from **10–43%** (flat baselines) to **41–81%**, `rec 0 / 0.6` reached **99–100% / 84–100%** (legged), and `legless` `terrain_eval` jumped `70/52/46% → 77/69/60%` with falls cut more than in half.
- **Cast-2 outlier & DR polish:** promoted **4** strict winners (`knuckle_brute`, `one_leg`, `half_crawler`, `big_head`); retained **6** shipped baselines (`ball`, `tiny_husk`, `armless`, `scythe_arm`, `stilt_legs`, `two_heads`) where `e1` polish did not strictly win at `dr=0`.
- **Portable 5 Hz / contact / attention brains:** all **28 brains (`75,329` params; packed into zero-JSON mmap-ready `brains/brains.zbrn`, `296.89 KB`)** exported with parity vectors (`TrailAdvisor` excluded). Includes morphology-conditioned **`WindowNetV2`** (`7,749` params, `90.06%` agree / `83.91%` leave-4-out) for unseen reskins `#27+`. Persistent-ID Tier-1↔Tier-0 handoff verified across 1,000 walkers (`maxSwitchDrift = 0`, `1.30 ms/tick` single-thread JS on M6).
- **Compression & distillation (Phase 2):** all 19 teacher nets exported as `zlab-int8w-v1` (`100–173.5 KB`, `max_err(exp2_p3) <= 0.02690`) and distilled via terrain-DAgger (8–12 pass; widened `[208,144]` on 2 newly promoted wildcards) into `policies_lite/` (`35.5–71.5 KB` INT8w). **13/19 passed strict `dr=0` gates** (all 4 shared nets + 9 wildcards = **20/26 bodies** recommended on `policies_lite/`); **6/19** route automatically to `policies_int8w/`. Active mixed runtime track: **`1.69 MiB` (`1,773,056 B`)**.
- **26-body LOD & promotion banks:** all **26/26 bodies** exported clean flat-ground stride loops (`lowFrames = 0`, seam cost `0.0002–0.0031`).
- **Verification:** zero-dep C11/C++17 `engine_sdk/` `make test` (**5/5 suites**: INT8w 38/38, brains 26/26, heightfield, 10k horde, C++17 compat), `verify-engine-export.mjs` (`ok: true`), `check-attention-handoff.mjs` (`ok: true`), `check_env.py` (9/9 OK), `terrain_parity` (6/6 OK incl. upgraded `cast2_ball`), `npm --prefix web run build`, `test`, and `test:hunt` all exit `0`.

---

## 2. Full 26-Body Roster & Before/After (`dr=0, fric=0.7–1.2`)

Cast-1 legged bodies were first scaled to Cast-2 `CLIMBS` (`8c4aec4`). Baseline reach for Cast-1 legged bodies is the pre-upgrade flat policy (`final2_40M.pt` / `*_0650.pt` / `giant_g7.pt`); crawlers use `terrain_eval.py` (`0.25/0.50/0.75`).

| # | Body | Cast | Winning Loco Policy | Pursuit | Baseline (`any 1.0` / `came`) | Winner (`any 1.0` / `came`) | `rec 0 / 0.6` (20 s) | Peak W/kg (base→win) | Runtime Track |
|---:|---|---:|---|---|---:|---:|---:|---:|---|
| 1 | `office_worker` | 1 | `engine_humanoid11` | `hunt_rush11` | 10% (27%†) | **43%**‡ | 100 / 99% | 18 → **13** | `policies_lite` |
| 2 | `nurse` | 1 | `engine_humanoid11` | `hunt_rush11` | 18% (43%†) | **60%**‡ | 100 / 100% | 17 → **14** | `policies_lite` |
| 3 | `builder` | 1 | `engine_humanoid11` | `hunt_rush11` | 8% (17%†) | **43%**‡ | 100 / 95% | 15 → **11** | `policies_lite` |
| 4 | `hoodie_teen` | 1 | `engine_humanoid11` | `hunt_rush11` | 20% (37%†) | **81%**‡ | 100 / 97% | 22 → **18** | `policies_lite` |
| 5 | `farmer` | 1 | `engine_humanoid11` | `hunt_rush11` | 10% (20%†) | **41%**‡ | 100 / 94% | 15 → **12** | `policies_lite` |
| 6 | `hoodie_premium` | 1 | `engine_humanoid11` | `hunt_rush11` | 15% (30%†) | **62%**‡ | 99 / 98% | 18 → **14** | `policies_lite` |
| 7 | `one_arm` | 1 | `engine_one_arm` | — | 8% (18%†) | **42%**‡ | 100 / 91% | 15 → **15** | `policies_int8w` |
| 8 | `mutant_arm` | 1 | `engine_mutant_arm` | — | 7% (17%†) | **57%** | 100 / 94% | 18 → **16** | `policies_int8w` |
| 9 | `lanky_stalker` | 1 | `engine_lanky_stalker` | — | 25% (33%†) | **59%**‡ | 100 / 89% | 19 → **20** | `policies_int8w` |
| 10 | `bloated_giant` | 1 | `engine_bloated_giant` | — | 3% (10%†) | **48%** | 100 / 84% | 23 → **21** | `policies_int8w` |
| 11 | `legless` | 1 | `engine_legless` | — | 68/48/40% (0.25–0.75) | **77/69/60%** | 68 / 69% | **10** (0% >15) | `policies_lite` |
| 12 | `riot_officer` | 2 | `cast2_people5` (ret.) | `hunt_dash` | 68% survive† / 60% reach* | retained | 99 / 99% | **14** | `policies_lite` |
| 13 | `bride` | 2 | `cast2_people5` (ret.) | `hunt_dash` | 78% survive† / 66% reach* | retained | 100 / 99% | **14** | `policies_lite` |
| 14 | `chef` | 2 | `cast2_people5` (ret.) | `hunt_dash` | 70% survive† / 53% reach* | retained | 99 / 99% | **12** | `policies_lite` |
| 15 | `old_woman` | 2 | `cast2_people5` (ret.) | `hunt_dash` | 47% survive† / 29% reach* | retained | 100 / 98% | **10** | `policies_lite` |
| 16 | `runner` | 2 | `cast2_people5` (ret.) | `hunt_dash` | 78% survive† / 79% reach* | retained | 99 / 99% | **19** | `policies_lite` |
| 17 | `knuckle_brute` | 2 | `engine_knuckle_brute` | — | 52%† (walls 0.8: 27%) | **58%†** (walls 0.8: 45%) | 99 / 99% | **19** | `policies_int8w` |
| 18 | `ball` | 2 | `cast2_ball` (`e2_ball`) | — | 9-cell mean 49.2%† | **54.3%†** (`+5.1 pp`, `walls 1`: 21→38%) | 100 / **92%** | **13** | `policies_int8w` |
| 19 | `half_crawler` | 2 | `engine_half_crawler` | — | 46/30/28% (0.25–0.75) | **49/38/28%** | 71 / 74% | **9** (0% >15) | `policies_lite` |
| 20 | `one_leg` | 2 | `engine_one_leg` | — | 79/76/72% (`rec`: 91/87%) | **77/74/70%** (`rec`: **100/100%**) | **100 / 100%** | **16** (0% >15) | `policies_int8w` |
| 21 | `big_head` | 2 | `engine_big_head` (`t6`) | — | 9-cell mean 78.2%† (`any 1`: 85%) | **82.7%†** (`any 1`: **95%**) | 100 / 100% | **15** (1% >15) | `policies_lite` |
| 22 | `tiny_husk` | 2 | `cast2_tiny_husk` (ret.) | — | 9-cell mean 75.7%† (`blk 1`: 65%) | retained (vs 71.2%) | 100 / 100% | **16** (3% >15) | `policies_int8w` |
| 23 | `armless` | 2 | `cast2_armless` (ret.) | — | 9-cell mean 81.0%† (`any 1`: 82%) | retained (tie; `rec 0.6` 100 vs 99%) | 100 / 100% | **15** (1% >15) | `policies_lite` |
| 24 | `scythe_arm` | 2 | `cast2_scythe_arm` (ret.) | — | 9-cell mean 62.9% | retained (vs 62.7%) | 100 / 99% | **15** (1% >15) | `policies_lite` |
| 25 | `stilt_legs` | 2 | `cast2_stilt_legs` (ret.) | — | 9-cell mean 67.8% (`walls 1`: 61%) | retained (vs 61.3%) | 99 / 96% | **20** (13% >15) | `policies_int8w` |
| 26 | `two_heads` | 2 | `cast2_two_heads` (ret.) | — | 9-cell mean 65.9% (`blk 1`: 47%) | retained (vs 64.7%) | 100 / 98% | **13** (0% >15) | `policies_lite` |

*(† = `reach.py` second number / survive%; ‡ = `reach.py` survive% matching the baseline column convention. `*` = `any 0.8` reach from `n=256` Lite teacher gate for reference. Cast-1 `engine_humanoid11` `dr=0` `any 0.8/1.0` reach from `n=256` gate: `office_worker` 40/30%, `nurse` 55/43%, `builder` 39/29%, `hoodie_teen` 76/66%, `farmer` 29/20%, `hoodie_premium` 50/41%; Cast-2 `cast2_people5` `n=256` `any 0.8/1.0` reach: `riot_officer` 60/47%, `bride` 66/59%, `chef` 53/41%, `old_woman` 29/21%, `runner` 79/68%.)*

---

## 3. Option A Humanoid Split, Reskin Probe & Skinning Workflow

### Why Split `cast2_people5` and `engine_humanoid11`?
When evaluated head-to-head against shipped `cast2_people5.pt` on the 5 Cast-2 people, `e1_humanoid11_s2` trailed on both clean `dr=0` (mean `any 0.8/1.0`: `73.6/61.4%` vs `78.4/68.2%`; `chef any 1.0`: `48%` vs `70%`) and full-DR stress across all 5 bodies. Splitting preserves zero regression on Cast 2 while giving all 6 Cast-1 humanoids + unseen future skins a single DR-trained terrain generalist (`engine_humanoid11`) with its own matched pursuit policy (`hunt_rush11`, `tlev=0.312` vs `hunt_dash` `0.310`).

### Zero-Shot Reskin Robustness (`train/reskin_probe.py`)
`engine_humanoid11_base.pt` (`e1_humanoid11_s2`, 400M cumulative steps) tested zero-shot on unseen humanoid XML perturbations (not trained on):

| Probe Variant | Perturbation | Flat Up% (speed) | `reach 0.6` | `rec 0 / 0.6` (20 s) |
|---|---|---:|---:|---:|
| `base_ow` | baseline `office_worker` | 74% (`0.28 m/s`) | **89%** | **100 / 100%** |
| `heavy_p12` | +12% mass | — | **82%** | **100 / 98%** |
| `light_m12` | −12% mass | — | **89%** | **100 / 100%** |
| `long_limb10` | +10% limb length | — | **77%** | **100 / 98%** |
| `asym_combo` | +12% mass, −15% force, ±8% asym leg | — | **68%** | **97 / 92%** |

### Adding Skins `#27+`
1. **Visual-only reskins (recommended for crowds):** reuse one of the 26 physics skeletons verbatim (match mass, capsule radii, joint limits, and `model_sha256`), swap only render mesh/materials/accessories. Zero retraining required.
2. **Proportional humanoid variants (taller/shorter/heavier/asymmetric within ~±12% mass/limb, ±15% strength):** bind to `engine_humanoid11` (+ `hunt_rush11`), supply accurate `rest_pelvis_z`, `rest_head_z`, and `log_mass_over_70` in the 11-float context vector, and run `train/reskin_probe.py` before shipping.
3. **New extreme morphologies (new limb count, >3× mass, crawler):** train a dedicated specialist MLP (`[176,128]` / `[144,112]` distilled or PPO teacher) — do not use LoRA adapters (real wildcard PPO deltas are high-rank `eff_rank = 94–100`; see `MID_TIER_PC_OPTIMIZATION.md`).

---

## 4. Cast-2 Outlier Polish & Step 2 Hands-Up A/B Findings

### Rejected Experiments (Kept Honest)
- **`e1_bloated_giant_pow` (40M, `super_wkg=8.0, super_walk=6.0, c_super=1.2`):** reduced `>15 W/kg` share (`20%→9%`), **but peak power remained `21 W/kg`** (worst `26` vs `25`) while dropping `any 1.0` reach **`48%→34%` (−14 pp)** and `rec 0.6` **`84%→73%` (−11 pp)**. Rejected; kept `engine_bloated_giant.pt` (`21 W/kg` vs `23 W/kg` baseline, +38 pp reach, +11 pp `rec 0.6`).
- **Step 2 `e1_hands_humanoid11` (90M, warm-start from `engine_humanoid11_base.pt`, `kneel_hand=0.75, kneel_cap=0.65, p_bear=0.25, w_handlift=3.0, w_hands=0.8, p_fallen=0.55`, full DR):**
  - (a) Mean `hand_share >= 0.20`: **FAIL** — `0.052` (5.2%; base `0.057`).
  - (b) Mean `rec 0` (20 s) >= 95%: **PASS** — `99.7%` (`rec 0.6`: `96.7%`).
  - (c) Mean rubble `reach.py` within −2 pp: **PASS** — `any 0.8`: `52.3%→55.0%` (**+2.7 pp**); `any 1.0`: `39.5%→44.7%` (**+5.2 pp**); `tlk` rose `0.740→0.773`.
  - (d) Peak rise power <= 20 W/kg on all 6: **PASS** — `11–18 W/kg`.
  - Strictly rejected per gate (a); retained `engine_humanoid11_base.pt` + `engine_hunt_rush11.pt` (future hands-up retry should test stronger `w_hands` / lower `kneel_cap` and `p_bear`).
- **6 Cast-2 DR polishes (`ball`, `tiny_husk`, `armless`, `scythe_arm`, `stilt_legs`, `two_heads`):** retained shipped `cast2_*.pt` checkpoints under strict `dr=0` zero-regression gating (all DR variants remain archived locally on `ogma` if stronger domain randomization is preferred over peak `dr=0` reach).

---

## 5. INT8w Quantization & Terrain-DAgger Distillation (`policies_lite/`)

All 19 teacher policies were quantized via `train/export_int8w.py` (`zlab-int8w-v1`, per-row symmetric INT8 weights, FP16 scales/biases, FP32 obs norm, `elu_exp2_p3`) and distilled via `train/student_distill.py --terrain --device mps` (8-pass baseline `144,112` crawlers / `176,128` std; Phase 2 12-pass `envs=512, epochs=12` promoted `engine_one_arm` & `cast2_stilt_legs` at `208,144` and `engine_one_leg` at `176,128`).

Gating (`dr=0`): legged locomotion (`reach.py --levels .8,1.0 --kinds 0 --n 256`, drop `<= 3 pp` + `recover.py 0/0.6`, drop `<= 2 pp`), crawlers (`terrain_eval.py .25/.50/.75 --n 128`, drop `<= 3 pp` + `recover.py 0/0.6`, drop `<= 2 pp`), pursuit (`up >= 0.80`, `|dv| <= 5%`, `nans = 0`).

| Policy ID | Kind | Teacher Params | Teacher INT8w | `exp2_p3` Max Err | Lite Hidden / Params | Lite INT8w | Lite `exp2_p3` Max Err | `dr=0` Gate Result | Verdict |
|---|---|---:|---:|---:|---|---:|---:|---|---|
| `engine_humanoid11` | loco (11†) | 170,138 | 173,500 B | 0.02690 | `176,128` / 55,754 | 58,108 B | 0.03309 | `any0.8` -1.5, `any1.0` +0.7, `rec` -0.2/-0.3 pp | **PASS** |
| `cast2_people5` | loco (5) | 170,138 | 173,500 B | 0.02238 | `176,128` / 55,754 | 58,108 B | 0.03557 | `any0.8` +0.0, `any1.0` -1.2, `rec` +0.0/-1.2 pp | **PASS** |
| `hunt_dash` | pursuit (5) | 170,138 | 173,500 B | 0.02517 | `176,128` / 55,754 | 58,108 B | 0.03401 | `up` 0.945→0.955, `dv` -0.04%, `nans` 0 | **PASS** |
| `hunt_rush11` | pursuit (11†) | 170,138 | 173,500 B | 0.01934 | `176,128` / 55,754 | 58,108 B | 0.03122 | `up` 0.895→0.881, `dv` -3.03%, `nans` 0 | **PASS** |
| `engine_one_arm` | loco | 168,345 | 171,672 B | 0.01636 | `208,144` / 68,041 | 70,504 B | 0.02655 | `any0.8` +4.0, `any1.0` +1.0, `rec` +0.0/+1.0 pp (12p) | **PASS** |
| `engine_mutant_arm` | loco | 170,138 | 173,500 B | 0.01442 | `176,128` / 55,754 | 58,108 B | 0.02439 | `any0.8` -5.0, `any1.0` -3.0, `rec` +0.0/+0.0 pp | FAIL → INT8w |
| `engine_lanky_stalker` | loco | 170,138 | 173,500 B | 0.01549 | `176,128` / 55,754 | 58,108 B | 0.02268 | `any0.8` +3.0, `any1.0` -5.0, `rec` +0.0/-1.0 pp | FAIL → INT8w |
| `engine_bloated_giant` | loco | 170,138 | 173,500 B | 0.01910 | `176,128` / 55,754 | 58,108 B | 0.02201 | `any0.8` +0.0, `any1.0` -6.0, `rec` +0.0/-1.0 pp | FAIL → INT8w |
| `engine_legless` | crawl | 101,902 | 104,508 B | 0.01693 | `144,112` / 36,110 | 37,948 B | 0.01577 | `came` 68.7→65.7 (-3.0), `rec` +0.0/+1.0 pp | **PASS** |
| `engine_knuckle_brute` | loco | 170,138 | 173,500 B | 0.01964 | `176,128` / 55,754 | 58,108 B | 0.02673 | `any0.8` -4.0, `any1.0` -2.0, `rec` +0.0/-1.0 pp | FAIL → INT8w |
| `cast2_ball` | loco | 170,138 | 173,500 B | 0.01982 | `176,128` / 55,754 | 58,108 B | 0.02768 | `any0.8` +3.0, `any1.0` -5.0, `rec` +0.0/+0.0 pp vs `e2_ball` | FAIL → INT8w |
| `engine_half_crawler` | crawl | 97,546 | 100,036 B | 0.01867 | `144,112` / 33,786 | 35,508 B | 0.02568 | `came` 38.3→35.7 (-2.7), `rec` +0.0/+0.0 pp | **PASS** |
| `engine_one_leg` | crawl | 108,820 | 111,612 B | 0.01905 | `176,128` / 51,284 | 53,452 B | 0.03222 | `came` 73.7→71.7 (-2.0), `rec` +0.0/+0.0 pp (12p) | **PASS** |
| `engine_big_head` | loco | 170,138 | 173,500 B | 0.01981 | `176,128` / 55,754 | 58,108 B | 0.02855 | `any0.8` +0.0, `any1.0` +0.0, `rec` +0.0/+0.0 pp | **PASS** |
| `cast2_tiny_husk` | loco | 170,138 | 173,500 B | 0.01988 | `176,128` / 55,754 | 58,108 B | 0.02707 | `any0.8` -1.0, `any1.0` -7.0, `rec` +0.0/-1.0 pp | FAIL → INT8w |
| `cast2_armless` | loco | 166,552 | 169,844 B | 0.01531 | `176,128` / 54,088 | 56,372 B | 0.03259 | `any0.8` +2.0, `any1.0` +2.0, `rec` +0.0/-1.0 pp | **PASS** |
| `cast2_scythe_arm` | loco | 170,138 | 173,500 B | 0.01278 | `176,128` / 55,754 | 58,108 B | 0.02640 | `any0.8` +0.0, `any1.0` -1.0, `rec` +0.0/+0.0 pp | **PASS** |
| `cast2_stilt_legs` | loco | 170,138 | 173,500 B | 0.01450 | `208,144` / 69,018 | 71,516 B | 0.02395 | `any0.8` -3.0, `any1.0` -2.0, `rec` +1.0/+0.0 pp (12p) | **PASS** |
| `cast2_two_heads` | loco | 170,138 | 173,500 B | 0.02084 | `176,128` / 55,754 | 58,108 B | 0.02494 | `any0.8` -1.0, `any1.0` +5.0, `rec` +0.0/-2.0 pp | **PASS** |

**Mixed runtime track total** (13 Lite + 6 Teacher INT8w): **`1.69 MiB` (`1,773,056 B`)** across all 19 active nets (vs `2.94 MiB` all-INT8w, `16.09 MiB` FP32 JSON). Phase 2 reverted the 5 unchanged-teacher `FAIL` Lite dirs (`mutant_arm`, `lanky_stalker`, `bloated_giant`, `knuckle_brute`, `tiny_husk`) to their clean `< 0.04` INT8w parity versions; all 6 `FAIL` nets route cleanly to `policies_int8w/`.

---

## 6. Runtime Contracts (50 Hz & 5 Hz / Contact)

### 50 Hz Locomotion & Pursuit Contract
- **Control rate:** `50 Hz` (`20 ms` control tick, `4 × 5 ms` physics substeps, `action_filter = 0.4`).
- **Observation vector (`obs_version = 2`):** proprioception + target direction/speed (`obs[105]`) + 11-float context (`l_arm, r_arm, l_leg, r_leg, neck, lean, reach, vigour, rest_pelvis_z, rest_head_z, log_mass_over_70`) + **`51` terrain feeler heights** (5 cm-spaced local heightfield ring; keep 5 cm cells & 50 Hz refresh for Tier-0).
  - Standard bipeds: `obs_dim = 168`, `act_dim = 26`.
  - Variations: `one_arm` (`164/25`), `armless` (`160/24`), `one_leg` (`147/20`), `legless` (`126/14`), `half_crawler` (`113/10`).
- **Pursuit (`web/src/rush.ts`):** `hunt_dash` binds to `cast2_people5` (5 bodies); `hunt_rush11` binds to `engine_humanoid11` (6 Cast-1 bodies). Both require `assist_level === 0`, `obs_dim === 168`, `terrain === 51`, `act_dim === 26`, `model_sha256` match, and `selfTest() < 2e-4`. Blend happens strictly in open forward approach (`dist > 1.96 m`, upright, untouched, `roles[i] === 1`); never take a second observation (would double-update muscle tone).
- **Assist metadata:** `assist_level === 0` is enforced strictly on pursuit policies; locomotion policies carry curriculum training metadata (e.g., `engine_half_crawler` `0.99`, others `0.00–0.02`) and **never apply assist at inference**.

### 5 Hz Crowd, Contact & Attention Brains (`engine_export/brains/`)
- **28 brains, `75,329` params (`brains/brains.zbrn`: `29` entries, `75,651` floats, `296.89 KB FP32`)** (keep in FP32 — fits inside CPU L2 cache):
  - `main` + Phase 2 (25 brains, `69,751` params): `swarm_pack`, `swarm_waves`, `fever_gate`, `hunt_net`, `rally`, `pack_pulse`, `wild_crowd_experts` (×4), `wild_crowd_variants` (×19), `stride_gate`, `surge_gate`, `approach_net`, `search_net`, `escape_net`, `traffic_net`, `window_net` *(legacy 26-ID one-hot)*, **`window_net_v2`** (`7,749` params, 8 continuous morphology features, `90.06%` agree / `83.91%` leave-4-out), `formation_net`, `ambush_weights`, `neck_attention` (50 Hz), `attack_net`, `attack_hold`, `attack_bite`, `strike_net`, `lunge_weights`, `style_weights`.
  - `research/crowd-attention` (3 portable brains, `5,578` params): `crowd_attention` (GRU `6→12` + Read `12→5` + MLP `17→40→24→10`), `recall_net`, `renewal_net`. (`TrailAdvisor` excluded.)
- **Persistent-ID Tier-1↔Tier-0 handoff:** key `GRU(12)`, `recallEmb(12)`, and `renewEmb(10)` by persistent zombie ID outside the physics slot pool so promotion/demotion carries zero state drift. Verified in `web/scripts/check-attention-handoff.mjs`: **1,000 walkers, 844 promotions, 813 demotions, 568 live-state switches, `maxSwitchDrift = 0`, `parityMaxErr = 2.97e-8`, `1.31 ms` per 5 Hz tick** (measured single-thread JS on M6).

---

## 7. Physics Backend Guidance & Crowd Scaling

### Option 1: Embed `libmujoco` (Recommended Drop-In)
- Zero sim-to-sim gap: exact match to `check_env.py` (`<= 3.22e-6` obs, `<= 8.65e-7` qpos) and `terrain_parity` (`<= 6.3e-6` obs, `<= 2.8e-6 m` qpos over 60 steps).
- Use `bodies/*.xml` verbatim, dynamic contact islands (`M_max = 6–8`), `mjENBL_SLEEP`, per-island `12–16` box rubble proxy pools (cosmetic shards `< 2 kg` on GPU particles / secondary solver), and a dirty-chunk `32×32 @ 5 cm` 2.5D multi-layer heightfield cache (see `MID_TIER_PC_OPTIMIZATION.md`).

### Option 2: Custom Physics Solver (e.g., Jolt / Custom Featherstone / XPBD)
- Policies were trained with domain randomization (`dr_mass=±10%`, `dr_pd=±15%`, `dr_damp=±15%`, `dr_sol=±20%`, `dr_touch=±15%`, `dr_delay=0–40 ms`, `fric=0.5–1.3`) specifically to absorb solver/contact/rig mismatches.
- Match: (1) joint axes, ordering, rest pose, and `actuator_forcerange` / PD gains (`kp`, `kd`); (2) `20 ms` policy cadence + `action_filter = 0.4` + `obs_mean`/`obs_std`/`obs_clip`; (3) `51`-point local heightfield feelers sampled in body-local heading frame. Expect to fine-tune briefly on the target solver if contact restitution/friction behavior diverges markedly.

### Measured vs `[EST]` Mid-Tier PC Performance Budgets
- **Measured on Apple Silicon (`M5 Pro` / `M6`):**
  - `check-attention-handoff.mjs` (1,000 walkers, 5 Hz JS single-thread on M6): **`1.31 ms/tick`** (vs 200 ms budget at 5 Hz).
  - `export-lod-26.mjs` (all 26 bodies, WASM MuJoCo): all 26 `lowFrames = 0`, `crowd-walk-26.bin = 1.18 MiB`, `promotion-26.bin = 111.7 KiB`.
  - From `MID_TIER_PC_OPTIMIZATION.md` (measured M5 Pro C benchmarks): `mj_ray` vs 500 boxes `1,593 ns/probe` vs lazy `32×32 @ 5 cm` multi-layer cache `1.22 ns/probe` (**1,306× faster**); 9-chunk blast rebuild `114 µs` C; 10k staggered 5 Hz brains native C SoA 8-wide `0.0623 ms/f` (`0.2855 ms/f` with 100% active attention/recall/renewal).
- **`[EST]` Mid-tier PC (6C/12T i5-12400F / R5 5600 class, 4 sim workers, 60 FPS, from `MID_TIER_PC_OPTIMIZATION.md`):**
  - `32 T0 + 1k–10k crowd`: **`1.30–1.66 ms` peak / `1.11–1.41 ms` amort.**
  - `48 T0 + 10k crowd`: **`1.85–2.37 ms` peak / `1.56–2.01 ms` amort.**
  - `64 T0 + 10k crowd`: **`2.40–3.08 ms` peak / `2.02–2.60 ms` amort.**

---

## 8. Verification Summary (All Passed)

| Check | Result |
|---|---|
| `web/scripts/verify-engine-export.mjs ../engine_export` | **PASS** — 26 bodies, 17 loco + 2 pursuit, `maxFp32SelfTest: 2.98e-7`, `maxInt8Exp2P3Err: 0.03557`, `liteGatedCount: 13`, 28 brains / 75,329 params, 0 `.pt` |
| `engine_sdk/` `make clean && make test` | **PASS (5/5)** — INT8w 38/38 (`worst=0.02690/0.03557`, `4.77 us/z` Lite 1T NEON), brains 26/26 (`max_err=5.72e-6`), heightfield (`15.81 us` 64z×51p), 10k horde (`1.02–1.58 ms/f` 1T, `drift=0.0`), C++17 compat |
| `web/scripts/check-attention-handoff.mjs ../engine_export` | **PASS** — `parityMaxErr: 2.97e-8`, 844 promo / 813 demo, 568 live switches, `maxSwitchDrift: 0`, `1.31 ms/tick` |
| `train/zfast/check_env.py` (`office_worker`, `one_arm`, `lanky_stalker`, `legless`, `bloated_giant`) | **9/9 OK** — `max |obs| <= 3.22e-6`, `max |qpos| <= 8.65e-7` |
| `terrain_parity.mjs` + `train/terrain_parity.py` (5 Cast-1 + `cast2_ball`) | **6/6 OK** — first 60 ticks: obs `<= 6.3e-6`, qpos `<= 2.8e-6 m` (`cast2_ball`: `2.1e-6` / `2.4e-7 m`) |
| `web/tests/ground_reach.mjs` (WASM MuJoCo, `mixed 0.8 20`) | `office_worker` 25%/45% (15s/30s, 0% down <3s); `bloated_giant` 0%/15% (15s/30s, 10% down <3s) |
| `npm --prefix web run build` | **PASS** (`23 controllers`, `tsc --noEmit && vite build`) |
| `npm --prefix web test` | **PASS** (incl. `autopilot.mjs` 27/27 `ok`) |
| `npm --prefix web run test:hunt` | **PASS** (all checks incl. `contact-run`, `rush`, `hunt-cast`) |
| `web/public/crowd-walk.bin` & `evidence/promotion/promotion.bin` | Untouched (`git diff --stat` empty) |
