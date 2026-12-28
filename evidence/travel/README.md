# Distant movement and clearance

Use **Learned turns** in the crowd lab, or [open a 1,000-body trial](http://localhost:4173/horde.html?crowd=1000&seed=7&view=eyes&forward&travel&handoff). Omitting `travel` preserves the original flow. The flag is separate from physical policy selection and optional slot handoffs.

## What runs

- [travel.ts](../../web/src/travel.ts) uses 10 fitted coefficients per rig, plus its nominal and maximum request speeds. The recurrent state is the existing heading and planar velocity. Each update predicts a change in heading and momentum, with asymmetric drift, turning lag and turn-dependent speed. All 11 rows ship inline. No training traces, extra per-actor state or neural inference are required by this predictor.
- [CrowdFlow](../../web/src/crowdFlow.ts) supplies the route, steering, speed request and congestion. When following a grid waypoint behind an obstruction, it offsets the request by the learned drift. This fixes a reproducible case of the giant getting pinned against an outer grid corner. Within 3 m of the player the original short-range pursuit and facing take over. The animation still samples the existing solved gait by distance walked.
- Clearance is a separate geometric safeguard. Between two closing surfaces, a disk yields progressively with the owners' speed and proximity. One small buffer stores three doubles per near owner and the player, 288 bytes for 11 near slots. There is no new buffer per distant disk. Corrections are speed limited, with hard player and wall constraints taking priority. If a wall blocks the radial correction, the disk slides along its face toward the wider gait margin. No forces or states are written to physical actors.
- This is a flat-ground approximation. It cannot simulate articulated falls, climbing, grabbing, impact or ragdoll interactions. Those require the near tier. A crowded proxy can still brush an exclusion disk, and two distant proxies can overlap under heavy pressure.

## Identification and independent walking trials

[Samples](sample.json) cover 1,760 independent 8 s episodes. Each actor ran in its own MuJoCo world under its original policy, with normal trait settings, filtered motor requests, muscle limits and recovery noise. The physical player stayed 42 m away. Seeded observations varied heading, target distance and speed across steady, curving, surging, sharply turning and stop/restart requests. Each solver interval used the normal 50 Hz controller and 200 Hz physics. Every 100 ms the sampler recorded requested speed, direction X/Y, target distance, actual pelvis X/Y, pelvis yaw and posture. The binary is little-endian float32 in rig, episode, sample, field order. There are no authored root or joint trajectories.

For each rig, 100 whole episodes train the predictor, 20 select the model and 40 test the frozen result. Optimization rolls predictions forward from rest without replacing them with ground truth. The loss uses position, a 0.6 s displacement window and facing, ending the fit at the first loss of posture. The [10-coefficient fit](fit.json) reduced mean validation loss from 0.47044 to 0.40707 against the nested six-coefficient model. Both estimators use the same circular mean pelvis yaw offset from the rendered gait for heading comparisons.

[Held-out results](test.json) include all 440 episodes, even the 23 with a posture failure. Scores compare free steering at 30 Hz on the same requests, without obstacles or other walkers. Each row averages absolute errors or Euclidean distances.

| Measurement | Original steering | Learned turns |
|---|---:|---:|
| Mean position error | 0.668 m | 0.246 m |
| Mean position error, posture held throughout | 0.631 m | 0.215 m |
| Mean endpoint error at 8 s | 1.192 m | 0.459 m |
| 95th percentile endpoint error | 2.682 m | 1.653 m |
| Speed error over 0.6 s | 0.125 m/s | 0.083 m/s |
| Velocity vector error over 0.6 s | 0.262 m/s | 0.159 m/s |
| Mean pelvis heading error | 16.23° | 11.76° |
| Heading error on hard turns | 30.86° | 17.40° |
| Mismatch to the translation removed from the rendered gait | 0.079 m/s | 0.049 m/s |

The learned model improved mean path error in 419 of 440 episodes and for every rig on average. The lanky stalker still averaged 0.705 m path error. Prone crawler yaw is a noisy measure and still averaged about 35° error. The gait mismatch measures disk velocity against the baked loop's translation at the chosen stride rate. Contact-point sliding was not measured. The mismatch improved for six of 11 rigs and increased for the nurse, crawler, teenager, one-arm and giant.

## Clearance and navigation

[Controller tests](detours.json) cover all 11 rigs, eight seeds each and two successive directions around a wall. All 176 legs succeeded in each steering mode. Tests also check rotational symmetry, varying step times, speed bounds, coasting to rest and restart determinism.

The clearance tests use the actual autopilot and 11 near actors' positions from the physical district at 30 Hz. Each trace is replayed through 989 distant disks. Five development seeds and two deliberately pinched fixed-ring tests are in [clearance.json](clearance.json). [Three additional seeds](clearance-holdout.json) were reserved for the frozen change. The two earlier paths were also checked against [pre-change hashes](clearance-before.json) of every frame's X/Y, yaw, stride phase, speed and X/Y velocity on four original trials. All eight hashes matched.

| Three held-out 30 s traces | Original | Learned movement alone | Learned with clearance |
|---|---:|---:|---:|
| Unique proxies entering 3 m, summed across trials | 795 | 814 | 784 |
| Near disk overlaps exceeding 1 cm, all samples | 4,231 | 3,489 | 16 |
| Largest near overlap | 53.77 cm | 53.12 cm | 8.86 cm |
| Largest single step | 51.70 cm | 62.60 cm | 11.00 cm |
| RMS change of displacement, mean across trials | 5.32 mm | 5.07 mm | 3.46 mm |
| Direction reversals per 1,000 nearby updates | 0.953 | 0.791 | 0.522 |

An overlap sample counts one disk pair on one 30 Hz update. These are geometry checks, not injury events. The jitter measure is the RMS second difference of position within 6 m of the player or within 20 cm of a near exclusion. A reversal requires two consecutive moves over 5 mm with a direction change over 120°. Clearance reduced large overlaps by 99.5% versus learned movement alone, at a 3.7% cost in arrivals. The limits are empirical. Peak near overlap still reached 11.4 cm on development traces and 17.8 cm on the moving-target ring stress test.

A 6,000-body [seed 90 reproduction](wall-original.json) had three frames of more than 1 mm of physical player penetration. The [rerun](wall-fixed.json) had zero, although the route also changed. [The direct regression](wall.json) independently sets each original clipped position against each of four wall orientations. In all 12 matched cases the original mode still clips and the new mode clears the player on the first update with at most 11.01 cm displacement. The full gait margin follows over several updates.

## Flow cost

[Paired measurements](crowd.json) are from Node 26.0.0 on an Apple M5 Pro. Each count includes 11 stationary near exclusions. The distant steering, routing, density updates, collision handling and stride advancement run at 30 Hz in the eight-obstacle district. There are three 30 s runs per size, one stationary target and two moving through a tight ring. Run order rotates every tick and the first 60 ticks are excluded from timing. These numbers exclude rendering, neural inference and the rigid solver. They cannot predict whole-scene FPS on another machine.

| Total bodies | Original mean | Movement alone | Movement and clearance | Mean of final per-run p95s |
|---|---:|---:|---:|---:|
| 1,000 | 0.677 ms | 0.714 ms | 0.739 ms | 1.093 ms |
| 6,000 | 4.546 ms | 4.800 ms | 4.864 ms | 5.645 ms |

The clearance step cost another 0.024 and 0.064 ms per tick on average. Timing variation from other workloads can be larger. [An earlier run](crowd-before.json) used the original steering and movement alone.

| District check | 1,000 original | 1,000 final | 6,000 original | 6,000 final |
|---|---:|---:|---:|---:|
| Arrivals inside 3 m, two moving runs combined | 764 | 767 | 975 | 947 |
| Arrivals inside 3 m, stationary target | 59 | 52 | 69 | 60 |
| Mean number within 3 m | 43.2 | 39.4 | 56.1 | 51.4 |
| Mean gain toward the center | 11.16 m | 11.44 m | 12.58 m | 13.20 m |
| Proxy pairs over 1 cm deep per 1,000 proxy samples | 85.1 | 51.4 | 56.3 | 45.9 |
| Largest sampled proxy-pair penetration | 19.3 cm | 14.3 cm | 29.0 cm | 24.5 cm |
| Near pairs over 1 cm deep per 1,000 proxy samples | 1.56 | 0.00 | 0.42 | 0.03 |

Arrivals count distinct proxies at every step. The district benchmark measures density and overlaps every half second, so brief contacts can go unobserved. The 1,000-body clearance replay above measures every update. The ring deliberately creates conflicting constraints. Peak values are useful for spotting residual artifacts even when frequent overlaps have been reduced.

## Reproduction

Run in `web/` with the existing local assets and Node 26. The first sampling and fitting commands regenerate diagnostic data and the delimited coefficient block in `src/travel.ts`. To check the frozen model alone start with the third command. The clearance tests can use the supplied trace files directly.

```sh
JOBS=3 node training/travel-sample.mjs
node training/travel-fit.mjs
node training/travel-fit.mjs --test
node tests/travel.mjs
node tests/travel-wall.mjs
node training/travel-trace.mjs
node training/travel-trace.mjs --holdout
node tests/travel-clearance.mjs
node tests/travel-clearance.mjs --holdout
node tests/travel-crowd.mjs
WALL_REPRO=1 node --no-wasm-tier-up tests/pursuit-flow-yard.mjs ../travel/wall-fixed 90 6000 22 aware
node_modules/.bin/tsc --noEmit
```

The pre-change hash records depend on the supplied physical traces and JS numerical behavior. A future controller change can alter freshly generated traces. Timing measurements depend on host load.
