# Zombie Lab C11 Engine SDK (`engine_sdk/`)

Zero-dependency, C11 / C++17-compatible (`extern "C"`), allocation-free-per-tick runtime SDK for dropping all **26 Zombie Lab bodies**, **19 50 Hz locomotion/pursuit policies**, **27+ portable 5 Hz / contact / attention brains**, **51-point destructible heightfield feelers**, and a **10,000-zombie Tier-0/1/2 Horde Director** directly into a custom survival game engine.

Compiles cleanly under `-std=c11 -O3 -Wall -Wextra -Werror` with zero external libraries beyond `-lm` (and optional `#ifdef __ARM_NEON` / `#ifdef __AVX2__` SIMD paths).

## Modules

| Header / Source | Purpose | Measured M6 Single-Thread Result |
|---|---|---|
| [`include/zlab_int8w.h`](include/zlab_int8w.h) / `src/zlab_int8w.c` | `ZINT8W01` (+ self-describing `ZINT8W02`) per-row symmetric INT8w MLP runner with `elu_exp2_p3` (NEON / AVX2 / scalar) | All **38/38** Teacher & Lite bundles pass (`worst=0.02690` / `0.03732`); `~8.2–9.6 us/z` Lite (`-O3`, unpinned) |
| [`include/zlab_brains.h`](include/zlab_brains.h) / `src/zlab_brains.c` | Zero-JSON mmap-ready `brains.zbrn` (`ZBRN0001`) loader + FP32 runners for all 27 brains (incl. `CrowdAttention`, `RecallNet`, `RenewalNet`, `WindowNetV2` ready) | All **25/25** runnable brains pass (`max_err=5.72e-6`) |
| [`include/zlab_heightfield.h`](include/zlab_heightfield.h) / `src/zlab_heightfield.c` | Dirty-chunk `32x32 @ 5 cm` 2.5D multi-layer heightfield cache (4 vertical layers/cell for overhangs, craters, blown walls) + exact `Lab.feel()` 51-feeler twin | `16` chunks rebuilt in **`85.0 us`**; `64z x 51p` in **`9.27 us`** (`2.59 ns/probe`) |
| [`include/zlab_crowd.h`](include/zlab_crowd.h) / `src/zlab_crowd.c` | `crowd-walk-26.bin` / `promotion-26.bin` loaders, dynamic `1.0 m` Dijkstra flow field, spatial hash, persistent-ID Tier-0/1/2 Horde Director (`SwarmNet` + `HuntNet` + `CrowdAttention` + `RecallNet` + `RenewalNet` + `TrafficNet`) | **10,000 zombies** (128x128 m city): **`1.07–1.28 ms/f`** (1T), wall-breach flow rebuild **`0.50 ms`**, `7,272` tier switches, **`drift=0.0`** |

## Quick Build & Verify

```bash
cd engine_sdk
make test           # builds libzlab_sdk.a + libzlab_brains.dylib + runs all 4 suites
# Or with CMake:
cmake -B build -DCMAKE_BUILD_TYPE=Release && cmake --build build
```

## Notes for Engine Integration

- **Zero JSON at runtime:** pack brains via `(cd web && node scripts/pack-brains-bin.mjs ../engine_export)` -> `engine_export/brains/brains.zbrn` (`266.05 KB`).
- **Two `zlab_int8w` load modes:** `zlab_int8w_load_dir(net, dir)` reads layer dims from `policy.int8w.json` alongside `weights.int8w.bin` (no JSON library); `zlab_int8w_load_mem(net, buf, sz, dims, n_layers)` loads directly from memory (pass `NULL, 0` for `ZINT8W02`).
- **Persistent-ID memory:** keep `zlab_agent_t` outside the Tier-0 physics slot pool so `att_h[12]`, `recall_emb[12]`, `renew_emb[10]`, and `hunt_mem[16]` survive every Tier-2 <-> Tier-1 <-> Tier-0 switch with zero drift.
- **Physics backend agnostic:** pair `zlab_heightfield` + `zlab_int8w` + `zlab_crowd` with `libmujoco` (zero sim-to-sim gap) or any custom rigid/articulated solver matching the joint order and PD gains in `engine_export/bodies/*.xml`.
