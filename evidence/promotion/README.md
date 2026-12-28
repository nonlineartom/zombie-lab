# Proximity handoff trial

Open [1,000 bodies with a forward-facing first-person camera](http://localhost:4173/horde.html?crowd=1000&seed=7&view=eyes&forward&handoff) while the local web server is running. The player is on autopilot. The close camera can also send frustum data. Wide views, missing camera information and a followed character prevent the corresponding exchanges.

The full solver always contains eleven bodies. Six ordinary walking rigs can give their solver slot to a closer member of the same rig. The five specialists stay physical. The other bodies run the flow field, avoidance and disk separation at 30 Hz. They display distance-driven samples of their trained walk. They cannot physically bite, support weight, or climb while represented by disks. There is no new reinforcement learning in this experiment.

## How it works

Every 0.2 s, test whether a stable walker at least 5.5 m away could give its slot to a same-rig walker 2.6–6 m from the player and at least 2.1 m closer. Both positions must be outside both camera samples by at least 1.8 m, and both must have clear space. Skip falling, stunned, recovering or contacting bodies. Test an incoming pose against the actual collision geometry in an isolated MuJoCo scratch world, then reject it if there is foreign contact or invalid floor support.

Each individual retains its identity, horizontal pelvis location and direction. The departing walker's body becomes a disk using the nearest measured stride posture. The incoming body's root matches the disk's interpolated sway, including its lateral offset. The nearest measured pose, joint velocities and filtered actions initialise the controller. Thereafter the solver and fresh neural decisions control it. A three-second hold prevents rapid reassignment. The renderer checks identity before interpolation.

This opt-in mode changes the simulation as a function of the camera. Comparing seeds across views requires care. The normal first-person view often points straight at the lagging physical walkers, so visual safety can prevent all handoffs. The forward-facing camera exposes more valid opportunities. The handoff rate is an observation, never a target. A packed crowd, a different aspect ratio, a different frame cadence or an abrupt turn may change which exchanges are possible. A sudden camera cut during a queued batch remains a risk. No crossfade or on-screen replacement is attempted.

## Player contact, head control and footing

Open [1,000 bodies with all three interaction layers](http://localhost:4173/horde.html?crowd=1000&seed=27&view=eyes&forward&handoff&fight&attention&footing). The guard pins any physical walker involved in an attack, grip, collision, active defense, recent hit, recovery, loaded foot or active climb response. Each incoming walker gets a temperament determined by its stable identity and seed. Only its own hand, head and foot controller histories are reset. The player's damage, defense and cooldowns, and the other walkers' state, survive the exchange.

In the [autopilot and paired defense trials](./combat.json), seed 27 promoted Hoodie Premium #892 at 24.0 s. Its hand did 5 damage at 31.165 s. The same zombie registered a load-bearing grip at 31.245 s. An eight-second control with no camera produced no transfers and an identical early hit sequence. The [3,000-body run](./combat-3000.json) recorded two transfers, four damaging hand contacts and no solver warnings.

The three paired shoulder-camera trials used seed 1 and identical player movement. Teenager #940 gained its physical slot at 3.6 s. Its first hand hit at 4.925 s did 6 damage in every run. In the defense trials the test player pressed the requested control on sensed contact after the first exchange. These are test inputs. The live player still uses Q for parry and E for shove.

| Input | Subsequent interaction with #940 | Total damage in 8 s |
|---|---|---:|
| None | Mouth impact for 24 at 4.98 s, then a hand hit for 7 | 53 |
| Parry | Blocked the mouth impact, later took 3 hand damage | 25 |
| Shove | Repelled the attacker at 4.96 s | 22 |

All three totals include 16 damage from a different zombie before the exchange. The paired tests exercise a particular encounter. They do not establish a general success rate for defense. The combat checks clone and compare peer state at every exchange, so their CPU measurements include test work. The separate timing sweep below runs with those checks disabled.

## Measurements

The [raw CPU runs](./runs.json) use an Apple M5 Pro, Node v26.0.0 and the WebAssembly solver in a single sequential process per run. Each run lasts 20 simulated seconds at 50 control decisions per second. Timings exclude the first second. The test uses a moving 16:9 THREE camera. The main sweep sends a two-tick-old camera every three ticks and checks visibility separately against the current camera. CPU timings exclude WebGL drawing, browser scheduling and message delivery.

Per 20 ms control interval, with autopilot, seed 7 and forward-facing eyes. All timings are in milliseconds.

| Bodies | Swaps | Full solver mean | Flow + selection mean | Flow + selection p95 | Pack both tiers mean | Display copy mean | Extra packet bytes |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 100 | 1 | 2.144 | 0.068 | 0.238 | 0.024 | 0.003 | 1,468 |
| 500 | 0 | 2.264 | 0.214 | 0.565 | 0.027 | 0.003 | 7,868 |
| 1000 | 1 | 2.463 | 0.424 | 1.033 | 0.038 | 0.004 | 15,868 |
| 3000 | 0 | 2.526 | 1.181 | 2.502 | 0.055 | 0.006 | 47,868 |
| 6000 | 1 | 2.577 | 2.737 | 5.336 | 0.068 | 0.006 | 95,868 |

Across 220 simulated seconds the suite recorded eight distinct exchanges and one repeat. At 1,000 bodies, forward views for seeds 7 and 10 each produced one exchange. Seed 1 produced none. The standard eyes view and the no-camera control produced none and finished with identical player state. The moving shoulder trial recorded four. The 100-body run promoted a Builder at 10.6 s. The 6,000-body run did so at 12.2 s.

Every exchanged body was outside the independently tested display frustum at the switch. The earliest subsequent appearance of either body was 260 ms later. All entrants were upright after one second. The largest first 20 ms horizontal displacement was 2.52 cm. Reconstructed pelvis locations before and after the transfer agreed within 0.001 mm horizontally. This measures root continuity only. The limbs adopt the closest sampled gait posture while off screen. The minimum clearance between the candidate and other disks was 1.12 cm. Other positions and velocities were bit-exact across the commit. Both MuJoCo worlds recorded zero warnings.

The largest observed exchange frame cost 3.096 ms at 1,000 and 6.421 ms at 6,000, including flow and selection. The peak measured scratch arena use was 157,424 bytes.

The packet column includes the extra four Float32 arrays and eleven Uint32 identities per decision. Existing articulated poses are additional. The scratch world's arena reserves 4 MiB. Its model and data buffers add 1,048,338 bytes. The controller state bank adds 53,460 bytes. The worker now handles both disk simulation and selection. The main thread copies the resulting packet for rendering.

The [guard checks](./guards.json) repeat the same seed with and without rejection probes and compare every position, joint velocity, disk packet and identity. They cover follow lock, visible endpoints, player contact, support, falls, stun, recovery, cooldown, overlapping disks, mismatched rigs, reversed heading and actual player and wall collision. They also check the mode restrictions, invalid packet length and incompatible bank header.

## Reproduce

Run from the project's `web/` folder. Rebuild both walk files together if the rig, physics, learned weights or phase selection changes.

```sh
node scripts/sample-walks.mjs
node tests/promotion-bank.mjs public/promotion.bin
```

The bank generator compares all 100 sampled body-position frames against the renderer's walk source within 0.01 mm before writing. A matching generated bank is included in [this folder](./promotion.bin).

```sh
node tests/promotion-guards.mjs
node tests/promotion-suite.mjs
node tests/promotion-combat.mjs
COMBINED=1 node tests/promotion.mjs 3000 20 10 forward 2 3
EXPECT_SWAP=1 node tests/promotion.mjs 1000 20 7 forward 2 3
```

The suite runs 11 cases in sequence and writes `../evidence/promotion/runs.json`. The single-run arguments select total count, duration in seconds, seed, camera, camera age in ticks and request batch size. The `outclose` case uses a constant player drive of (+2.3, +0.2) m/s to exercise the moving shoulder lens. All other cases use autopilot. No test drives a zombie along a path or forces a successful exchange.
