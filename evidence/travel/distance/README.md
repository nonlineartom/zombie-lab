# Exact crowd movement acceleration

[Gameplay code](../../../web/src/crowdFlow.ts) takes an optional fifth constructor argument. `new CrowdFlow(count, seed, district, learned, true)` enables both optimizations. The original constructor behavior remains available by passing `false`. The feature works with either steering model.

The player, physical slots and distant disks keep their previous update rates. The distant layer still predicts motion, steers, integrates velocity, resolves contacts twice and advances stride phase each tick. A camera cut cannot expose a delayed orientation update.

## Measurements

[Paired results](paired.json) are from an Apple M5 Pro running Node 26.0.0. Each count includes 11 near exclusions. Three 30 s autopilot recordings at 30 Hz used the same physical player and near-body positions for both variants. Measurement order alternated every tick. Each column combines 2,430 ticks after discarding the first three seconds per recording. Values measure elapsed time to step the distant crowd, including route updates, learned steering, collision checks and clearance. Physical simulation, rendering, array comparison and metric collection are outside these timings.

| Total | Original mean | Accelerated mean | Mean saving | Original p95 | Accelerated p95 |
|---|---:|---:|---:|---:|---:|
| 1,000 | 0.612 ms | 0.456 ms | 25.5% | 0.942 ms | 0.785 ms |
| 6,000 | 4.458 ms | 3.221 ms | 27.8% | 5.446 ms | 4.217 ms |

The 6,000-body difference is 1.24 ms per update, or roughly 37 ms of elapsed work per real-time second at 30 Hz. Host load and runtime affect these numbers. A whole-scene frame limit requires timing the renderer, physics and workers together.

**All 8,100 paired updates were byte-identical.** The comparison covers position, velocity, orientation, speed, stride phase, steering, random state and movement traits. It includes the three autopilot traces, rapid player reversals every half second and the earlier steering model at both sizes. Four 1,000-body trajectory hashes also matched the [recordings made before this change](../clearance-holdout.json). Another 1,248 comparisons covered contacts straddling grid boundaries, coincident disks, nonstandard radii, moving exclusions, changing slot counts, adoption, restarts and variable frame intervals.

| Three learned autopilot traces combined | 1,000 | 6,000 |
|---|---:|---:|
| Distinct proxies entering 3 m, summed over trials | 784 | 885 |
| Near-body overlaps exceeding 1 cm, all pair-ticks | 16 | 164 |
| Largest near overlap | 8.86 cm | 51.05 cm |
| Minimum player collision gap | 20.0 cm | 20.0 cm |

These numbers are identical across both variants. The 6,000-body trial still has a rare deep jam in seed 3204. A near overlap counts a proxy intersecting a near exclusion disk for a tick. It does not measure skin penetration or damage.

## Pilot and handoff checks

[Independent MuJoCo runs](handoff.json) used real controllers, combat, student selection, autopilot feedback and camera-based handoff checks. Each of four scenarios was run twice, once per variant. Both variants produced the same hashes of all solver coordinates and velocities and all proxy trajectories and slot identities. The test also compares the handoff records, including their positions, times and actors.

| Input | Bodies | Duration | Camera cuts | Handoffs |
|---|---:|---:|---:|---:|
| Autopilot | 1,000 | 22 s | 36 | 0 |
| Autopilot | 6,000 | 22 s | 36 | 0 |
| Full-speed player reversals | 1,000 | 16 s | 3 | 2 |
| Full-speed player reversals | 6,000 | 16 s | 3 | 2 |

The autopilot trials turned the camera by 135° every 0.6 s. The separate stress trials supplied opposing player inputs every four seconds. These tests exercise camera frustum logic without drawing images. No zombie positions or paths were prescribed.

## Why it preserves motion

1. Each substep fills a 72 × 72 byte grid with the expanded bounds of physical slots, the player and obstacles. A proxy outside these cells can bypass those tests only if it is also inside the world boundary and the correction speed limit would leave it unchanged. One shared grid costs 5,184 bytes per active flow.
2. The linked-list collision scan skips adjacent rows or columns a disk cannot touch. Earlier disks may already have been pushed beyond their original cells, so the algorithm tracks their maximum outward extent. The mask yields candidate cells in the original order. Any displacement of the current disk restores all remaining cells. Both paths use identical contact arithmetic.
3. The earlier predictive pass and the learned steering model keep running for every actor. Additional directional caching yielded only about 1–2% in a short prototype and was left out.

## Reproduction

From `web/`, with the lab's existing local assets and Node 26, run the following.

```sh
node tests/flow-distance.mjs
node --no-wasm-tier-up tests/flow-distance.mjs --handoff
node_modules/.bin/tsc --noEmit
```

The first command uses the supplied 30 Hz traces. The second creates independent MuJoCo worlds and compares their trajectories. Runtime changes can alter timings and the physical controller trajectories.
