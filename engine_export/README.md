# Zombie Lab `engine_export/` — 26-Body Engine Integration Package

Self-contained, hash-verified export produced on branch `train/engine-26-terrain` for integrating all **26 Zombie Lab bodies**, **19 50 Hz locomotion/pursuit policies**, **28 portable 5 Hz / contact / attention brains** (incl. morphology-conditioned `window_net_v2` + packed `brains/brains.zbrn`), and **26-body LOD pose & promotion banks** into a custom destructible-environment survival game engine.

> Zero `.pt` checkpoints are stored inside `engine_export/`. Full integration guide, before/after tables, and backend trade-offs live in [`../docs/ENGINE_INTEGRATION.md`](../docs/ENGINE_INTEGRATION.md).

---

## Directory Layout

| Path | Size | Contents |
|---|---:|---|
| `manifest.json` | ~20 KB | Master index: `bodies` (26-element array), `policies` (19 keyed entries), `brains`, `lod`, `reskin_base`, `pursuit_split`, and SHA-256 `files` map. |
| `bodies/` | 528 KB | All 26 `*.xml` + `*.json` body rigs plus `characters.json` (53 files). XML SHA-256s match `policy.meta.model_sha256`. |
| `policies/<id>/policy.json` | 16 MB | 19 FP32 v2 policy bundles (17 locomotion + 2 pursuit: `hunt_dash`, `hunt_rush11`). Each verified `selfTest() < 2e-4` (observed max `2.98e-7`). |
| `policies_int8w/<id>/` | 3.5 MB | Per-row symmetric INT8-weight (`zlab-int8w-v1`) quantization of all 19 teacher policies (`100–173.5 KB` each, `max_err(exp2_p3) <= 0.02690`). |
| `policies_lite/<id>/` | 7.5 MB | Terrain-DAgger distilled student MLPs (`144,112`–`208,144`) in FP32 (`policy.json`) + `zlab-int8w-v1` (`35.5–71.5 KB` each). **13/19 passed strict `dr=0` gates** (20/26 bodies); 6/19 route to `policies_int8w/`. |
| `brains/` | 2.0 MB | 28 portable brains (`75,329` params, incl. `window_net_v2` `7,749`p) + zero-JSON mmap-ready `brains.zbrn` (`ZBRN0001`, 29 entries, `296.89 KB FP32`) from `main` + Phase 2 (25 brains) + `research/crowd-attention` (3 brains; `TrailAdvisor` excluded). |
| `lod/` | 1.3 MB | `crowd-walk-26.bin` (`1,236,496 B`), `promotion-26.bin` (`114,332 B`), `gait-loops-26.json` — all 26 bodies `lowFrames === 0`. |

Total package size: **~31 MB** (FP32 + INT8w + Lite tracks combined; active mixed INT8w/Lite runtime footprint for all 19 nets is **`1.69 MiB` (`1,773,056 B`)** using each body's `recommended_runtime_track`).

---

## Loading `manifest.json`

- `manifest.bodies` is an **Array of 26 objects**: `{ id, cast, archetype, crawler, locomotion_policy, pursuit_policy, recommended_runtime_track, xml_sha256, obs_dim, act_dim, terrain, feeble, reskin_compatible }`.
- `manifest.pursuit_split`:
  - `cast2_people5` (5 Cast-2 people) → `hunt_dash` (`policy_id: "hunt_dash"`, `assist_level === 0`, `speed_cmd: 1.82`).
  - `engine_humanoid11` (6 Cast-1 humanoids + future skins) → `hunt_rush11` (`policy_id: "hunt_rush11"`, `assist_level === 0`, `speed_cmd: 1.82`).
- `manifest.reskin_base`: `"engine_humanoid11"` (universal humanoid base for skin `#27+`; tested zero-shot via `train/reskin_probe.py`).
- `recommended_runtime_track`: `"policies_lite"` for the 13 gated Lite nets (covering 20/26 bodies), `"policies_int8w"` for the 6 fallback nets (`engine_mutant_arm`, `engine_lanky_stalker`, `engine_bloated_giant`, `engine_knuckle_brute`, `cast2_tiny_husk`, `cast2_ball`).

---

## Binary Formats

### 1. `zlab-int8w-v1` (`policy.int8w.json` + `weights.int8w.bin`)
Little-endian binary blob paired with JSON metadata (`layers[]`, `parity`, `test_vectors`, `context`, `weights_sha256`):
- Bytes `0..7`: ASCII magic `"ZINT8W01"`
- Bytes `8..11`: `uint32 n_obs`
- Bytes `12..15`: `uint32 n_layers`
- Bytes `16..19`: `float32 obs_clip`
- Bytes `20 .. 20 + 4*n_obs - 1`: `float32 obs_mean[n_obs]`
- Next `4*n_obs` bytes: `float32 obs_std[n_obs]`
- Per layer (aligned to 4 bytes, offsets given in `layers[i]`):
  - `w_i8_offset`: `int8 weight[out][in]` row-major (`w_q * scale_f16[row]`)
  - `scale_f16_offset`: `float16 scale[out]` (2-byte aligned)
  - `bias_f16_offset`: `float16 bias[out]`
- Hidden activation: `elu_exp2_p3` (polynomial `exp2(floor(x*log2(e))) * p3(frac) - 1` clamped at `-18.0` to `-1.0`; `0.000009` MAE vs exact ELU). Output layer is linear.

### 2. `lod/crowd-walk-26.bin`
Little-endian `Float32Array`:
- Header `[1, totalBodies, samples=120, dt]`
- Followed by `samples` frames, each of length `totalBodies * 7`: `pos[totalBodies * 3]` then quaternion `rot[totalBodies * 4]` (body 0 is world identity `[0,0,0]`, `[1,0,0,0]`).

### 3. `lod/promotion-26.bin`
Little-endian `Float32Array`:
- Header `[86, 2, 26]`
- Followed sequentially by 26 rig blocks: `[idLen, ...idCharCodes, qSize, nAct, frames, distance, nominal, ...traces]`.

### 4. `lod/gait-loops-26.json`
`{ version: 1, bodyCount: 26, totalLinks, samples: 120, dt, crawlers: ["legless","one_leg","half_crawler"], loops: [...] }` where every entry carries `{ id, policy, crawler, bodyCount, qSize, nAct, travelM, start, end, frames, seconds, distanceM, dx, dy, nominalSpeed, bearingRad, seamCost, lowFrames }`.

### 5. `brains/index.json`
Lists all 28 brains (`75,329` params, packed alongside metadata into `brains/brains.zbrn` `296.89 KB FP32`), source branch (`main` / `train/engine-26-terrain` / `research/crowd-attention`), cadence (`50Hz`, `5Hz`, `1.25Hz`, `0.5Hz`, `contact`, `1x/approach`, `1x/episode`), tier, SHA-256 digest, and parity vectors per runnable brain (`window_net_v2`: 32 vectors incl. 6 synthetic unseen skins). `TrailAdvisor` is excluded as an offline lab planning aid.

---

## Reproducing & Verifying

Run from repo root or `web/`:

```bash
# 1. Re-export 28 portable brains and pack brains.zbrn
(cd web && node scripts/export-brains.mjs ../engine_export)
(cd web && node scripts/pack-brains-bin.mjs ../engine_export)

# 2. Re-export 26-body LOD & promotion banks from engine_export/policies/
(cd web && node scripts/export-lod-26.mjs ../engine_export)

# 3. Rebuild manifest.json with fresh SHA-256 digests
(cd web && node scripts/build-engine-manifest.mjs ../engine_export ../train/runs/lite_gates.json)

# 4. Validate every SHA-256, policy selfTest, Rush binding, ZINT8W01 header, brain & LOD bank
(cd web && node scripts/verify-engine-export.mjs ../engine_export)

# 5. Validate persistent-ID Tier-1 <-> Tier-0 attention state continuity (1,000 walkers)
(cd web && node scripts/check-attention-handoff.mjs ../engine_export)
```
