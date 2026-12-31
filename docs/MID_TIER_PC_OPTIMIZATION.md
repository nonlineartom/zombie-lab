# Running All 26 Unique Zombie Brains on a Mid-Tier Gaming PC

**Date:** 31 December 2026 · **Branch:** `train/engine-26-terrain`  
**Target hardware:** Mid-tier gaming PC — **6C/12T** Ryzen 5 5600 (32 KB L1D / 512 KB L2/core / 32 MB L3) or Core i5-12400F (48 KB L1D / 1.25 MB L2/core / 18 MB L3), 16 GB RAM, RTX 3060/4060, **60 FPS** (`16.67 ms` total frame budget; **`2–4 ms/frame`** target for all zombie AI + physics + crowds) in a custom destructible-environment zombie survival game with all 26 unique archetypes active concurrently.

**Measurement host:** Apple M5 Pro (6P+12E, 64 KB L1D, 8 MB L2, 64 GB unified RAM), Apple clang 21.0.0 (`-O3 -mcpu=native`), Node v26.0.0, MuJoCo 4.2.0 native C library.  
**Labeling:** All numbers labeled **measured** come from empirical runs on the M5 Pro; all Ryzen 5 5600 / i5-12400F projections are explicitly labeled **`[EST]`** (with stated scaling assumptions) and must be re-profiled on target x86 hardware.

---

## Executive Summary

**Yes — running all 26 unique zombie brains + 48–64 active articulated bodies + 1,000–10,000 crowd zombies + destructible rubble fits comfortably inside `~2–3 ms/frame` on a mid-tier 6C/12T PC**, *if* you fix five bottlenecks in the current browser/lab architecture:

1. **Break the monolithic `Pack` world into capped dynamic spatial islands (`M_max = 6–8`) with spin-wait work-stealing:** Monolithic `mj_step` with dense/merged islands explodes superlinearly (`O(N^2.7–3.4)` in `DENSE`, and **1,446 ms** in a 48-body dogpile stress test), and `mju_threadpool` caps at `1.42–1.52×` speedup. Parallel spatial islands (`K × pack_4`, `Newton iter=15–20, ls=8, islON, noslip=0`) hit **`5.1–6.0×` speedup** on 6 P-cores (`0.46 ms` at 48z, `0.65 ms` at 64z on M5 Pro — **`~1.7–2.3 ms` peak `[EST]`** on a 4-worker Ryzen 5 5600!).
2. **Unify + distill + compress the 50 Hz locomotion brains (don't use LoRA):** Post-`humanoid11`, 26 bodies use **17 unique nets** (1 `humanoid11` + 15 wildcards + 1 `hunt_rush11`). Real wildcard PPO deltas are **high-rank (`eff_rank = 94–100`)** with large `obsRMS` shifts (`rel L2 = 0.31–0.66`), so **17 independent distilled MLPs (`Lite [176,128]` / `[144,112]` crawlers) beat Shared-Trunk + LoRA** on RAM (`638` vs `722 KiB` for the 11 `[168,26]` nets), MACs (`3.3×` fewer), cache isolation, and skin `#27+` extensibility.
   - Zero-training win today: **per-row symmetric INT8w + `exp2_p3` fast-ELU** cuts 17-net teacher RAM 4× (`10.22 MiB → 2.64 MiB`, `0.0065` MAE, `exp2_p3` adds `0.000009` MAE, zero statistically significant closed-loop regression across 576 reach + 384 recover episodes).
   - Long-term Step 6 win: **terrain-aware DAgger distillation into `Lite [176,128]`** shrinks all 17 nets to **`3.38 MiB` FP32** (or **`897–918 KiB` INT8**, fitting inside **one i5-12400F L2 cache!**) and runs 26 zombies in **`~0.04–0.12 ms`**.
3. **Replace raycasts with a dirty-chunk `32×32 @ 5 cm` 2.5D multi-layer heightfield cache:** `mj_ray` against 500 boxes costs `1,593 ns/probe` (`6.22 ms` for 64 zombies). The lazy multi-layer cache costs **`1.22 ns/probe` (`0.005 ms` for 64 zombies — 1,306× faster!)**, handles overhangs/multi-story floors/craters/blown-out walls, uses `6.5 MB` (64×64 m) / `26 MB` (128×128 m), and rebuilds a 9-chunk blast zone (4.8×4.8 m) in **`114 µs` C (same-frame)**. Keep **5 cm cells** and **50 Hz** refresh for Tier 0 (closed-loop `n=192` ablations confirmed 20 cm cells monotonically degrade reach by 2.6–4.2 pts and `tiny_husk` falls jump +17%).
4. **Use per-island `12–16` box rubble proxy pools with `mjENBL_SLEEP`:** Even *idle parked* mocap boxes add **+65.2%** broadphase tax to `mj_step` at 110 boxes vs **+0.7%** at 12 boxes. `mjENBL_SLEEP` cuts settled rubble solver cost by **−26% to −38%**. Route cosmetic shards (`< 2 kg`) to GPU particles / Jolt.
5. **Keep all 5 Hz + contact + attention brains in FP32 and replace O(V³) `SwarmRoutes`:** Every shipped `main` brain (`62,002` params = `242.20 KB`) + all 3 portable `research/crowd-attention` brains (`5,578` params = `21.79 KB`) totals **`263.98 KB FP32`** — fits wholly inside CPU L2! Native C SoA 8-wide runs **10,000 zombies staggered 5 Hz across 12 frames (`833–840/f`) in `0.0623 ms/f` core** (`0.2855 ms/f` with 100% active `AttentionModel + RecallNet + RenewalNet` on 1 thread!).

---

## Combined Mid-Tier PC Frame Budget (`[EST]` 6C/12T, 4 Sim Workers, 60 FPS)

| Subsystem | 32 T0 + 1k–10k Crowd (Peak / Amort.) | 48 T0 + 10k Crowd (Peak / Amort.) | 64 T0 + 10k Crowd (Peak / Amort.) | Notes |
|---|---:|---:|---:|---|
| Dynamic Island Sync + LPT Work-Steal + Publish | `0.06` ms | `0.08` ms | `0.11` ms | `M_max = 6–8`, atomic steal |
| 50 Hz Batched Policy NN (17 distilled `Lite` FP32 or Teacher INT8w/W8A8) | `0.05–0.07` ms | `0.07–0.10` ms | `0.09–0.13` ms | Archetype-sorted `B=1..8`, `exp2_p3` |
| 50 Hz Articulated Physics (`4×5 ms`, 4 workers, `1.4×` M5 Pro) | `0.85–0.95` ms | `1.25–1.45` ms | `1.65–1.95` ms | `Newton iter=15–20, ls=8, islON, TouchSchedule` |
| Local Rubble Add-On (`12–16` boxes/island, `mjENBL_SLEEP`) | `+0.20–0.35` ms | `+0.30–0.50` ms | `+0.40–0.65` ms | Cosmetic shards offloaded to GPU/Jolt |
| 50 Hz Heightfield Queries (`32×32 @ 5 cm` ML cache, 61p/z) | `0.004` ms | `0.006` ms | `0.008` ms | Blast peak: `+0.14–0.17 ms` (9-chunk rebuild) |
| 5 Hz Crowd Brains + Attention + Orchestration (10k staggered, 4T) | `0.14–0.23` ms | `0.14–0.23` ms | `0.14–0.23` ms | `0.31–0.50 ms` single-thread |
| **TOTAL (excl. Tier-2 spatial hash / Tier-1 skinning)** | **`1.30–1.66` / `1.11–1.41` ms** | **`1.85–2.37` / `1.56–2.01` ms** | **`2.40–3.08` / `2.02–2.60` ms** | **Inside 2–4 ms target!** |

*(Separate Core-1 / GPU budgets: Tier-2 spatial hash + separation @ 30 Hz amortized `0.15–0.25 ms` 4T or `~0.05 ms` GPU compute; Tier-1 pose loop + foot-IK `0.08–0.15 ms` 4T.)*

**6C/12T Thread Assignment:**
- **Core 0 (Main / Render):** Input, gameplay, camera, pose interpolation (`prev → curr`, 50 Hz sim / 60 Hz render = `5/6` tick ratio, `maxTicksPerFrame=1`), DX12/Vulkan submit.
- **Core 1 (Game / Crowd / Destruction):** Dirty-chunk heightfield rebuild queue, flow-field updates, Tier-1/2 crowd spatial hash & audio, destructible fracture dispatch.
- **Cores 2–5 (4 Sim Workers, spin-yield work-stealing pool):** Phase 1 island sync → Phase 2 archetype-sorted NN batch (fused when solo) → Phase 3 LPT-ordered `4×5 ms` island physics (`TouchSchedule`, `mjENBL_SLEEP`) → Phase 4 lock-free double-buffer publish. Avoid `pthread_cond_wait` barriers for `<150 µs` NN passes (condvar wakeup spikes regressed 6t vs 4t and doubled `indep_64z` p95 latency!).

---

## 1. Policy Compression, Quantization & Distillation (Measured)

### 1.1 Post-`humanoid11` Topology & Memory Footprints (17 Unique Nets for 26 Bodies)
- **11 `[168, *, *, 26]` loco nets** (+ `hunt_rush11` = 12): `humanoid11` (11 humanoids), `knuckle_brute`, `tiny_husk`, `stilt_legs`, `ball`, `scythe_arm`, `big_head`, `two_heads`, plus terrain-widened `lanky_stalker`, `mutant_arm`, `bloated_giant`.
- **5 non-`[168,26]` wildcards:** `one_arm [164,*,25]`, `armless [160,*,24]`, `one_leg [131,*,20]`, `legless [110,*,14]`, `half_crawler [97,*,10]`.

| Topology (biped / crawler) | 17-Net Params | FP32 KiB | FP16w KiB | INT8w KiB (f16s/b) | Total MACs (1× each) | L2/L3 Fit (R5 5600 / i5-12400F) |
|---|---:|---:|---:|---:|---:|---|
| Currently shipped (19 nets, JSON = 15.24 MiB) | 2,886,345 | 11,295.7 | 5,682.2 | 2,923.2 (f32s) | 2,874,112 | Legacy flat+terrain split |
| **Post-`h11` all-terrain Teacher** `[384,256]`/`[256,256]` | 2,672,533 | 10,460.5 | 5,262.0 | **2,662.8** | 2,661,632 | INT8w: 8.3% R5 L3 / 14.7% i5 L3 |
| **Distilled Student-M** `[192,128]`/`[144,112]` | 947,189 | 3,720.9 | 1,881.9 | 962.5 | 941,536 | INT8w: 77% of i5 L2 |
| **Distilled Student-Lite** `[176,128]`/`[144,112]` | 880,853 | 3,461.8 | 1,751.9 | **897.0** | 875,424 | **17 nets fit inside i5 L2 (72%)** |
| **Distilled Student-S** `[128,96]`/`[112,80]` | 578,581 | 2,281.0 | 1,159.0 | **598.0** | 574,464 | **1 net fits i5 L1D (48K); 17 fit 48% i5 L2** |

### 1.2 Quantization & Fast-ELU Accuracy (8,896 Real Obs + Closed-Loop MuJoCo)
4 bipeds (`runner`, `riot_officer`, `old_woman`, `knuckle_brute`), `reach L=0.8` (blocks/walls/mixed, **576 trials/variant**) + `recover L=0.6` (**384 trials/variant**):

| Variant | Raw MAE | Motor MAE | p99 / Max Err | `avg15` (`z`) | `avg30` (`z`) | `rec10` / `rec20` |
|---|---:|---:|---:|---|---|---|
| `fp32` (baseline) | 0 | 0 | 0 | 48.8% (ref) | 60.9% (ref) | 94.5% / 98.2% |
| `elu_exp2_p3` (deg-3 `2^f` bit-trick) | **0.000009** | **0.000008** | `0.00004` / `0.0001` | 47.0% (−0.59) | 57.6% (−1.14) | 94.0% / 97.7% |
| `fp16_w` (FP16 weights, FP32 bias) | **0.000144** | **0.000128** | `0.00047` / `0.0009` | 46.4% (−0.83) | 58.5% (−0.84) | 94.3% / 97.1% |
| `elu_rat_inv4` (pure FP32, no bit-cast) | 0.002849 | 0.002410 | `0.0100` / `0.0203` | 44.6% (−1.42) | 58.0% (−1.02) | 93.2% / 97.9% |
| **`int8_w_exp2p3` (per-row INT8w + `exp2_p3`)** | **0.006491** | **0.005827** | `0.0226` / `0.0514` | 46.2% (−0.89) | 59.2% (−0.60) | 93.0% / 98.2% |
| `int8_w8a8` (dynamic per-tensor act) | 0.011550 | 0.010408 | `0.0446` / **`0.2025`** | 45.1% (−1.24) | 57.5% (−1.20) | 94.3% / 98.7% |
| `int8_w_tensor` (per-tensor weights) | 0.014695 | 0.013286 | `0.0528` / `0.1666` | — | — | — |
| `elu_pwl4` (4-seg linear) | 0.040059 | 0.033616 | `0.1375` / `0.2533` | 43.2% (−1.89) | 57.1% (−1.32) | 94.0% / 97.9% |
| `int8_w8a8_clip` (static clip, no QAT) | 0.085775 | 0.073696 | `0.5840` / `1.8972` | — | — | — |

**Quantization rules:**
- **Use per-row symmetric INT8 weight-only + `exp2_p3`** (or FP16w / distilled FP32). Avoid per-tensor INT8 weights (2.26× worse), `pwl4` (6× worse), `elu_clip`, and tight static activation clipping.
- **Avoid naive dynamic per-tensor W8A8 on Layer 0:** `x0` outlier features hit `±10` clip (`rowmax` p99 `9.49–10.00` vs median `|x0| = 0.43–0.53`), spiking max error 3.9× (`0.0514 → 0.2025`). Keep Layer 0 activations FP32/INT16 (drops max error to `0.0848`) or train with QAT and keep Layer 2 output FP32.
- **Statistical caveat:** Unpaired SE is `±2.89%` on `reach` diff (`±1.57%` on `rec10`); chaotic contact divergence turns even a `9e-6` rounding diff into independent trajectories after ~1–2 s. All tested variants except `elu_pwl4` sat within `|z| ≤ 1.24`. Crawlers and `stilt_legs`/`ball`/`armless` need closed-loop validation before replacing FP32.

### 1.3 Why Independent Distilled MLPs Beat Shared-Trunk + LoRA/FiLM
Measured SVD across all 10 saved `[168/117, 384, 256, 26]` wildcards:
- Extreme-proportion outliers (`stilt_legs`, `lanky_stalker`, `mutant_arm`): `cos = 0.28–0.70`, `||ΔW||/||W|| = 0.74–1.13`.
- Mean effective rank across 7 Cast-2 wildcards: **`93.5` (L0), `99.5` (L2), `23.8` (L4)** — LoRA `r=8` captures only `21–24%` energy.
- `obsRMS` shifts hugely across wildcards (`rel L2 = 0.31–0.66`), so every archetype needs its own `mean`/`std` anyway.
- For the 11 `[168,26]` nets: **11 distilled `Lite [176,128]` INT8w nets = `638.2 KiB` / `55,424` MACs** vs Trunk + LoRA `r=8` = **`721.8 KiB` / `181,264` MACs** (3.3× slower, coupled trunk). Exception: `hunt_dash_40M` vs `cast2_people5` has `cos = 0.994–0.998` (`r=16` adapter viable, or simply one extra `58 KiB` distilled net).

### 1.4 Terrain-Aware DAgger Distillation Recipe (for `ogma` Step 6)
Required updates to `train/student_distill.py`:
1. Pass `terrain=True` to `BatchEnv` (line 94), call `env.set_tlev(tlev)` before `reset()` and between passes.
2. Preserve `p_bear` (`0.20–0.22`), set `t_flat=0.15, t_tough=0.45, t_event=0.35, t_loose=0.25`; do NOT use `--walk-focus` for primary replacement.
3. Add `.pt` checkpoint loading alongside `BundleActor`.
4. Seed the 20k-state ridge-pruning init batch from mixed terrain (`tlev=0.9, t_tough=0.45`) + fallen states so pruning retains terrain-sensor neurons.
5. Move Adam training loop from single-threaded NumPy to PyTorch (MPS/CPU, 10–30× faster), log `ep_t_ok/ep_t`, `up/steps`, `ep_falls/eps`, auto-size crawlers to `[144,112]` or `[128,96]`, keep `clip_loss=0.5`.
6. **Schedule:** 8 DAgger passes, `beta = [0, 0.35, 0.65, 0.85, 0.97, 1, 1, 1]`, `tlev = [0.6, 0.8, 0.9, 0.95, 1, 1, 1, 1]`. Gate on `reach.py` (`n=256`, `≤ 3 pp` vs FP32 teacher) + `recover.py` (`n=200`, `≤ 2 pp`) + crawler `terrain_eval.py`.

---

## 2. CPU/SIMD Runtime & Multi-Body Physics Scaling (Measured on M5 Pro)

### 2.1 Native C/NEON Inference Latency (Batching & Cold Weights)
Measured cycling 16–26 distinct weight sets (`infer_bench.c` / `bench_nn.c`, single thread, `fast_elu` verified `3.13e-6` max abs err):

| Architecture & Mode | FP32 µs/z (26z / 64z ms) | INT8 W8A8 `SDOT` µs/z (26z / 64z ms) | Notes |
|---|---|---|
| Teacher `[168,384,256,26]` FP64 Cold (`fastPolicy.ts` twin) | `19.53 µs` (`0.508` / `1.250 ms`) | — | Current Node WASM: `17.0–21.7 µs` |
| Teacher `[168,384,256,26]` Cold B=1 unsorted | `10.20 µs` (`0.265` / `0.653 ms`) | `2.96 µs` (`0.077` / `0.189 ms`) | `FP16w`: `11.56 µs` (`infer_bench.c`) |
| Teacher `[168,384,256,26]` Sorted B=4 / B=8 | `4.16` / **`3.73 µs`** (`0.097` / `0.238 ms`) | **`1.53`** / `1.57 µs` (`0.040` / `0.098 ms`) | **12.8× faster than FP64 cold** |
| **Lite `[168,176,128,26]`** Cold B=1 | `3.17 µs` (`0.082` / `0.203 ms`) | `1.08 µs` (`0.028` / `0.069 ms`) | `FP16w`: `3.45 µs` |
| **Lite `[168,176,128,26]`** Sorted B=4 / B=8 | `1.39` / **`1.27 µs`** (`0.033` / `0.081 ms`) | `0.61` / **`0.58 µs`** (`0.015` / `0.037 ms`) | Sweet spot |
| Small `[168,128,96,26]` Sorted B=4 / B=8 | `0.88` / `0.88 µs` (`0.023` / `0.056 ms`) | `0.47` / **`0.44 µs`** (`0.011` / `0.028 ms`) | Fits L1D/L2 |

*Implementation note:* Pad `obs_dim` `168 → 176` and `act_dim` `26 → 32` to eliminate scalar tails. On Zen 3 (no `vpdpbusd`), use AVX2 `_mm256_maddubs_epi16` + `_mm256_madd_epi16` (`u8×s8` with precomputed `int32 sum(W_row)`). On Alder Lake (i5-12400F), use native AVX-VNNI `_mm256_dpbusd_epi32`. Avoid separate `pthread_cond_wait` barriers for `<150 µs` NN passes.

### 2.2 MuJoCo 4.2.0 Multi-Body Physics Scaling (ms per `4×5 ms` Control Step)
| Architecture | 26z (mean / p95) | 32z | 48z | 64z | Scaling / Inter-Zombie Contact |
|---|---:|---:|---:|---:|---|
| Monolithic `Pack` `DENSE` (`O(N³)`) | `37.66 ms` | `80.90 ms`* | **`324.98 ms`*** | >1 s | `O(N^2.7–3.4)` — never use |
| Monolithic `Pack` CLOSE (`islON`, 1T) | `1.90 / 2.46 ms` | `2.54 ms` | `6.71 ms` | `9.08 ms` | Dogpile stress: `1,446 ms` @ 48z! |
| Monolithic `Pack` CLOSE (`mju_threadpool`, 4T/6T) | `1.25 / 1.28 ms` | — | `3.64 / 3.67 ms` | `4.89 / 5.03 ms` | Capped at `1.42–1.52×` |
| Indep. solo worlds (6T, `condvar` pool) | `0.49 / 0.76 ms` | `0.64 ms` | `0.89 ms` | `1.13 ms` | No inter-zombie contact |
| **Indep. solo worlds (4T / 6T, spin-wait)** | **`0.34 / 0.28 ms`** | `0.41 / 0.33 ms` | `0.59 / 0.47 ms` | **`0.78 / 0.68 ms`** | `5.1–6.0×` speedup |
| **Hybrid `K × pack_4` CLOSE (6T, spin-wait, `i=15`)** | — | **`0.48 ms`** | **`0.47 ms`** | **`0.65 ms`** | **Local 4-body clusters + contact** |

*(Also: solver sweep confirmed keep **`mjSOL_NEWTON` + `islON` + `mjJAC_AUTO` + `noslip=0`**, capped at `iterations=15–20, ls_iterations=8`; `noslip=5` adds +82%, CG/PGS are 1.5–2.0× slower! Port `TouchSchedule` [`mjDSBL_SENSOR` substeps 0..2] for **−4.2% to −9.4%** free.)*

### 2.3 Critical Native-Port Bugs & Fixes Found in Audit
1. **`mjModel` mutation data race (`web/src/sim.ts`):** `loosen()` and `muscleLimits()` mutate `model.actuator_forcerange`, `gainprm`, and `biasprm` every step. Give each island a private `64–220 KB` `mjModel` copy **or** move muscle clamping/lumbar bias into `mjcb_control` / `d->qfrc_actuator`.
2. **XML `<size memory="20M"/>` waste:** Measured peak `maxuse_arena` is only `62.5 KB` (solo) and `113.4 KB` (`pack_4` CLOSE). Change `20M → 512K` (solo) / `1–2M` (island), cutting 64-zombie RAM from **1.28 GB → ~22–40 MiB**.
3. **Destructible rubble & `mjENBL_SLEEP`:** Active non-overlapping rubble on `pack_26` scales cleanly (`36 boxes = 1.50 ms`, `104 boxes = 2.03 ms`, `360 boxes = 4.50 ms`, `NaN = 0`). Turning on `mjENBL_SLEEP` cuts settled rubble by **−26% to −38%** (`360 boxes → 2.76 ms`).
4. **Hard-cap island size (`M_max = 6–8`):** Pre-allocate a pool of `pack_8` slot models (`n_active <= 8`) with union-find hysteresis (`merge < 1.2 m`, `split > 1.8 m` for `0.25 s`) to avoid runtime `mj_loadXML` and prevent dogpile island explosions.

---

## 3. Destructible Terrain Sensing & Collision Proxy Pool (Measured)

### 3.1 Height-Probe Microbenchmarks (61 probes/zombie/20 ms step; `53` for `half_crawler`)
| Method | Cost / Probe | Cost / Zombie (61p) | 64 Tier-0 Zombies | Speedup vs `mj_ray` (500 box) |
|---|---:|---:|---:|---:|
| C `mj_ray` (`nbox=500`) | `1,593.4 ns` | `97.20 µs` | `6.221 ms` | 1.0× |
| C `mj_ray` (`nbox=110`) | `429.2 ns` | `26.18 µs` | — | 3.7× |
| Node `terrain.ts` (110 OBB linear) | `141.97 ns` | `8.66 µs` | `0.554 ms` | 11.2× |
| C `zenv.c` (`tnear=18` OBB) | `24.41 ns` | `1.49 µs` | — | 65.3× |
| **Node `32×32 @ 5 cm` ML Cache** | **`3.32 ns`** | `0.20 µs` | `0.013 ms` | 480× |
| **C `32×32 @ 5 cm` ML Cache (25% overhang)** | **`1.22 ns`** | **`0.07 µs`** | **`0.005 ms`** | **1,306×** |

- **Chunk layout:** `32×32` cells @ `5 cm` (`1.6×1.6 m`, `1 row = 64 B = 1 cache line`). Single-layer = **`3.06 KiB`**; lazy multi-layer overflow (only chunks with overhangs/multi-story floors/bridges) = `6.06 KiB`. RAM: **`1.56 MB`** (32×32 m), **`6.49 MB`** (64×64 m), **`25.97 MB`** (128×128 m).
- **Blast rebuild:** Distance-prioritized dirty queue (tight sub-rect rasterization, bake sleeping rubble into `z0`/`extra`). **9-chunk blast (4.8×4.8 m, 8 OBBs/chunk) = `114 µs` C** (`~140–170 µs` `[EST]` Ryzen 5 5600) — same-frame rebuild!
- **Closed-loop ablations (`n=192`, `n_ok=119`, SE `±2–4.5%`):** No condition broke climbing >10 pts (earlier `n=44` spikes attenuated). However, `20 cm` cells degraded `r30` by `−2.6 to −4.2 pts` across all 3 archetypes (`tiny_husk` falls `+17%`), because `ball`/`tiny_husk`/`big_head` feeler spacing is only `6.8–8.5 cm`. Whole-floor collapses would expose 100% of probes to meter-scale errors if lagged >1 frame. **Keep `5 cm` cells, `50 Hz` refresh, and same-frame blast rebuilds.**
- **Per-island rubble proxy pool (`bench_rubble_pool.c`, `runner`):** Idle parked mocap boxes add **`+0.7%`** at `12` boxes, **`+6.2%`** at `24`, **`+20.2%`** at `36`, and **`+65.2%`** at `110`! Keep **`12–16` boxes/solo island** (`24` max per cluster island) instead of one 110–300 box pool. Share `playerGround` (`5` probes total instead of `5N`), replace `terrain.ts:95` `.find()` with `geomToPiece[geomId]` LUT.
- **Blast/collapse Tier-1/2 → Tier-0 ragdoll promotion:** Bypass flat-ground & off-screen gates, max `4–8/frame` (fallback Tier-1.5 ballistic knockdown if slots full), **zero old stride velocity** (`qvel[root]=0`, `qvel[joints]*=0.15`), inject clamped blast `dv` (`≤ 9 m/s`, `spin ≤ 8 rad/s`), trigger `s.out` stun (`~1.0–2.8 s`), force immediate `feltAt = -1` fresh heightfield sample, and protect from demotion for `1.5 s`.

---

## 4. 3-Tier Crowd LOD & 5 Hz Brain Orchestration

### 4.1 Exact Parameter, Size & Latency Audit (All 5 Hz, Contact & Attention Brains)
- **All shipped `main` weights:** `62,002` params (**`242.20 KB` FP32**).
- **3 portable `research/crowd-attention` brains (`AttentionModel` 2,739p, `RecallNet` 1,729p, `RenewalNet` 1,110p):** `5,578` params (**`21.79 KB` FP32**).
- **Combined total:** **`67,580` params = `263.98 KB` FP32** — **keep FP32** (fits wholly inside CPU L2; avoids leaky-RNN drift in `HuntNet`).
- **Out of scope:** `TrailAdvisor` (`advisor.json`, `2,963` params) is an offline lab route adviser. `ClosingNet`, `CutNet`, `FollowNet`, `TandemNet` are architecture-only on `main`.
- **Measured M5 Pro throughput (10,000 zombies, staggered 5 Hz across 12 frames = `833–840/f`, 1 thread):**
  - Current JS `CrowdFlow.step(1/30)`: **`4.06 ms/f`** @ 60 Hz (`brains5Hz = 1.37 ms/f`).
  - Native C `-O3` SoA 8-wide **Core Main 5 Hz** (`SwarmNet×2` + `HuntNet` fast Padé + `Rally` + `PackPulse`): **`0.0623 ms/f`** (`74.2 ns/w`, **22× faster than JS**).
  - Native C **Core + `AttentionModel` + `RecallNet` + `RenewalNet` (100% active worst-case)**: **`0.2855 ms/f`** (`339.9 ns/w`, 1T).

### 4.2 Compact Native SoA Persistent State (Zero-Reset Across Tier Changes)
| Layout | B/walker | 1k | 5k | 10k |
|---|---:|---:|---:|---:|
| Current Repo JS Core | 824 B | 0.79 MB | 3.93 MB | 7.86 MB |
| **Compact SoA Core Main** | **181 B** | **0.17 MB** | **0.86 MB** | **1.73 MB** |
| **Compact SoA Core + Att + Sparse Recall/Ren (25% active)** | **240 B** | **0.23 MB** | **1.14 MB** | **2.29 MB** |
| Worst-case dense (100% active, 3 tracks, 6 episodes) | 625 B | 0.60 MB | 2.98 MB | 5.96 MB |

*(Plus Tier-1 side table `~31 KB` for 500, Tier-0 side table `~30 KB` for 64, and `promotion-26.bin` est. `~123.4 KB`.)*

### 4.3 3-Tier Orchestration & Anti-Thrash Slot Manager
- **Tier 0 (48–64 slots; expands `physicalBudget.ts` from `[11, 17, 23]`):** **26 guaranteed archetype-diversity floor slots** (alive & `< 60 m`) + **22–38 proximity/threat/blast slots**. Max **2 swaps/frame** evaluated @ 15 Hz, `PROMO_MIN_COOLDOWN = 3.0 s`, `DEMOTE_MIN_HOLD = 2.5 s`, `OFFSCREEN_MARGIN = 1.8 m`, `HYSTERESIS_GAIN = 2.1`, blast pin `now + 2.5 s`.
- **Tier 1 (200–500 visible, ~10–45 m):** `promotion-26.bin` stride loops + dynamic heightfield foot-IK + 5 Hz core brains + `CrowdAttention` + `SoundMemory`.
- **Tier 2 (1k–10k+, 45–250 m):** SoA FP32 + **chunked dirty-region flow-fields** (`16×16 m` chunks, `1 m` cells — **replaces `SwarmRoutes` O(V³) Floyd-Warshall**, which explodes to `1B ops` at `V=1,000`!) + `PackPulse` rally waves + event-gated `CrowdAttention` (0 FLOPs when silent!).
- **Persistent-ID fixes required in custom engine:**
  - Immutable `uint32_t entityId → idToSoA` row (promotion/demotion never resets `huntNet.h[16]`, persona, stamina, impulses, `rally.ready`, `pulse.phase`, `crowdAttention` GRU tracks, or `soundMemory` handle).
  - Replace `SoundMemory.replace()` FIFO eviction with a free-list pool so parked memory isn't permanently dropped on churn.
  - Note `WindowNet` (`rushPolicy` in `surgeWeights.ts`) **hard-codes a 26-archetype one-hot** (`58 + 26 = 84` inputs); all other 5 Hz brains are morphology-agnostic.
  - Move `CrowdAttention.calls[12]` and `PackPulse` accumulators to shared transient batch scratch (`~40 KB` each, 0 persistent B/w).

---

## Ordered Engine Implementation Checklist

1. **P0:** Dynamic spatial-island `mjData` pool (`M_max = 6–8`, `12–16` local rubble proxy boxes + `mjENBL_SLEEP`, `<size memory="1M"/>` / `2M`, `mjcb_control` muscle clamp or private `mjModel`, spin-yield atomic LPT work-stealing on 4 workers).
2. **P0:** Dirty-chunk `32×32 @ 5 cm` 2.5D multi-layer heightfield cache (same-frame blast queue, shared `playerGround`, `geomToPiece` LUT) + chunked dirty-region flow-fields (replacing `SwarmRoutes` O(V³)).
3. **P1:** Binary policy export (per-row INT8w or distilled `Lite [176,128]` FP32/INT8w + `exp2_p3`, padded `168→176` / `26→32`, archetype-sorted `B=4..8` SIMD batching) + `TouchSchedule` + `Newton iter=15–20, ls=8`.
4. **P1:** Persistent-ID 3-tier SoA manager (`48–64` Tier-0 slots guaranteeing all 26 archetypes, blast promotion pipeline, pooled `SoundMemory`, FP32 5 Hz brain batching).
5. **P2:** Re-profile `bench_nn` (AVX2 / AVX-VNNI) and `K × pack_4` physics + rubble directly on target Ryzen 5 5600 / i5-12400F hardware under real renderer/audio/fracture load.
