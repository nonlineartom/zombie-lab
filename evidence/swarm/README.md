# Zombie Lab · Swarm

**[Wild crowds, waves and trained variations](wildcards.md)** · [Open the live 6,000-body draw](http://localhost:4173/horde.html?crowd=6000&seed=81&view=track&fight&attention&footing&travel&defend&specialists&swarm&waves&near=23&strain=draw&zoom=1.75&tilt=.68&pulse) · [Check footing under pressure](../traction/README.md)

The following comparison uses the earlier even start. Its links pin that layout with `uniform` to preserve the original question.

[Watch the live swarm](http://localhost:4173/horde.html?crowd=6000&near=23&seed=7&swarm&uniform&signals&view=wide&zoom=.88&handoff&forward&travel&fight&defend&attention&footing&specialists) · [Watch its movement](http://localhost:4173/horde.html?crowd=6000&near=23&seed=7&swarm&uniform&paths&view=wide&zoom=.88&handoff&forward&travel&fight&defend&attention&footing&specialists) · [Compare the original chase](http://localhost:4173/horde.html?crowd=6000&near=23&seed=7&direct&paths&view=wide&zoom=.88&handoff&forward&travel&fight&defend&attention&footing&specialists)

[Comparison film](../mobile/6000-Swarm-Comparison.mp4) · [Sighting wave and fly-in](../mobile/6000-Swarm-Signals.mp4) · [All Phase 2 experiments](../../docs/PHASE_2_EXPERIMENTS.md)

Press **R** to see how the chase starts. At 40 ms just 443 crowd walkers have spotted the player in seed 7. By two seconds 766 have a direct observation and 3,547 have a recent report or memory. The remaining 1,664 are still searching. The counts refer to the 5,977 reduced walkers. The other 23 have their own full-body simulation and pursuit controller.

| Control | What to watch |
| --- | --- |
| F · Signals | Gold marks a sighting at the last observation. Teal marks a relayed or remembered position. Gray walkers have no usable report. |
| P · Arcs | Teal marks a left approach and gold a right approach. Both gain ground at least 30° off the original bearing to the player. Trails come from recorded positions over the previous 2.4 seconds. |
| Direct chase or Swarm | Run the other controller on this seed. The live player reacts to the group and may take another route. |
| 4, 3, N | Wide shot, player's view, new random start. WASD steers the player. Shift runs. Q parries. E shoves. |
| I, B | Inspect timings and change the physical population, or inspect the gait tiers. |

Arcs uses about a second of history, ignores moves under 12 cm and requires an initial distance above 4 m. A walker can show an arc while avoiding an obstacle or making room for a neighbour. The stricter measurements below require a clear approach, longer range and agreement across multiple walkers.

## What runs in the worker

1. [Local sensing](flock.md) uses heading, individual sight range of 18–23 m, walls and neighbourhoods of 3 m. A report can move one hop on a new decision. It retains its original timestamp and expires after six seconds. Nearby walkers tend to share a preferred side, with individual variation. Without a sighting they explore.
2. The [189-parameter policy](../../web/src/swarmNet.ts) runs at 5 Hz per walker in staggered batches. Its 18 inputs include recent movement, the estimated velocity of the target, local pressure, alignment, avoidance and three previous outputs. Eight hidden units drive five outputs. They change the flank offset, prediction horizon, lateral steering, weight given to neighbours and pace. The same weights serve everyone.
3. [Route guidance](routes.md) uses a shared 32-corner graph around eight obstacles. It updates route costs from local crowding four times a second. Each walker queries it with its own estimate of where the player is heading. A wall cuts off a predicted run. The graph and visibility tests are engineered. The neural network learns how to use an estimate and respond to nearby movement. It has no map input, actor assignment, movie timeline or access to future observations.
4. [Movement and contact](../crush/contact-model.md) run at 30 Hz for the reduced crowd. Walkers can be knocked down, stepped on and crossed. The 23 articulated walkers tick at 50 Hz with four physics steps per tick. A sighting, an arrival and a damaging contact are distinct events.

## Training on the M6 mini

A local Node job used eight worker threads and no external service. Mirrored random perturbations played the same conditions. The [trainer](../../web/training/swarm-learn.mjs) updates a shared policy from ranked returns. The [arena](../../web/training/swarm-arena.mjs) varies escape style, heading, crowd size and obstacle layout. The reward includes progress, predicting a moving player's path, approaching from both sides, local alignment, coverage and diversity of approaches. It penalizes congestion, reversals and falls.

| Run | Starting point | Generations | Chosen | Episodes including evaluation | Elapsed |
| --- | --- | ---: | ---: | ---: | ---: |
| [A](flock-a.log) | Random initialization, 128–512 walkers in training | 176 | 160 | 11,552 | 79 s |
| [B](flock-b.log) | A, includes crowds up to 5,989 | 88 | 80 | 4,484 | 218 s |
| [C](flock-c.log) | A, extra rewards for access and avoiding compression | 112 | 96 | 8,384 | 394 s |

The exported policy is [A, generation 160](flock-a.json). We kept its combination of flanking, coverage, live arrivals and fewer deep overlaps than B. C had the fewest deep overlaps. The objective changed for C, so the raw scores are not comparable. The first two trainings preceded a correction that removed exact close-range tracking after the last sighting around a corner. All comparisons below include that correction. These traces were used to choose between policies. The six later live seeds were reserved for a separate check.

## Three matched routes at 6,000

This [paired replay](flock-a-fixed.jsonl) holds the player and eleven near walkers fixed and simulates the other 5,989. Each row averages three 30-second runs at seeds 2051, 3204 and 4417. The [test definitions](baseline.md) describe the geometry, grouping and scoring rules. That page also retains the earlier scores before the corner fix.

| Policy | Straight | Grouped flank | Inward m/s | Detours in 6 s | Coverage | Toward future side m/s | Entered 2.25 m |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Direct chase | 60.82% | 2.97% | 0.340 | 6.76% | 87.03% | 0.005 | 113.0 |
| Same senses and routing, zero weights | 52.65% | 7.08% | 0.345 | 6.67% | 87.41% | 0.037 | 110.3 |
| **A** | **39.72%** | **21.26%** | 0.369 | 8.29% | 89.12% | 0.093 | 107.7 |
| [B](flock-b-fixed.jsonl) | 40.26% | 20.73% | 0.375 | 8.57% | 86.02% | 0.101 | 109.7 |
| [C](flock-c-fixed.jsonl) | 40.96% | 19.73% | 0.375 | 8.31% | 86.55% | 0.090 | 107.0 |

Straight means within 15° of the player. Grouped flanking requires at least five connected neighbours moving inward on the same side between 30° and 90° off that bearing, with similar headings. Both measures use one-second movement samples at 9–45 m with clear approaches. The test scores each sample again in the next second. A single walker can therefore contribute many times.

[Holding pace constant](decisions.md) preserved 21.00% grouped flanking. With all five raw outputs held at their other-trace averages it fell to 14.48%. The learned steering contributed beyond a general preference for speed. Only the scorer uses the future player trajectory.

Direct chase and A recorded 103 and 106 falls respectively. Settled walkers had no measured horizontal drift. Complete crossings went from 26 to 20. Sampled pelvis, chest and head overlaps deeper than 4 cm went from 361 to 313 and deeper than 10 cm from 73 to 25. These are pair samples at 5 Hz. Limbs can still pass through other bodies. The [additional stress test](decisions.md#contact-checks-and-reproduction) documents a separate grounded-pair overlap when only the pace output varies.

## Independent live escapes

In these [end-to-end runs](../../web/tests/swarm-world.mjs) all 6,000 walkers and the pilot respond to each other. The camera is absent and the 23 physical slots stay fixed, as in the wide view. The table sums distinct standing crowd walkers inside 2.25 m, sampled ten times a second. It also gives mean distance travelled by the player. The same start can produce different player paths.

| Starts | Direct entries | A entries | Direct player travel | A player travel |
| --- | ---: | ---: | ---: | ---: |
| 7, 19, 81 · 38 s | 258 | 292 | 24.12 m | 25.51 m |
| 32, 53, 91, 161, 509, 1009 · 24 s | 330 | 338 | 15.74 m | 16.24 m |

On the six fresh starts, three had more entries, one tied and two had fewer. Total measured damage fell from 271 to 239. The clearest gain is the way groups approach. We cannot claim more catches. Each run checked for physics warnings and settled drift, then repeated the first six seconds to verify the motion and sighting data. See [seed 7](world-flock-a-7-6000.jsonl), [its original chase](world-direct-7-6000.jsonl) and the matching `world-*` reports alongside them.

## Reproduction

Run from `web` with the existing lab assets and a Node version that can strip TypeScript. The training jobs write under `web/results`. Use distinct names in a shared training folder. The export check reads the saved champion and the full log in this evidence directory.

```sh
node training/swarm-learn.mjs flock-a '{"threads":8,"iters":176,"pairs":16,"seed":19877811,"lr":0.043,"sigma":0.188}'
node training/swarm-learn.mjs flock-b '{"threads":8,"iters":88,"pairs":8,"seed":48123012,"prior":"flock-a","lr":0.022,"sigma":0.125,"large":true}'
node training/swarm-learn.mjs flock-c '{"threads":8,"iters":112,"pairs":12,"seed":823661,"prior":"flock-a","lr":0.026,"sigma":0.138,"large":true,"ingress":true}'
node training/swarm-export.mjs --check
node --no-wasm-tier-up tests/swarm-routes.mjs --stress --profile
node --no-wasm-tier-up tests/swarm-flock.mjs --bench
SWARM_CAPSULES=1 node --no-wasm-tier-up tests/swarm-behaviour.mjs all 6000 30
node --no-wasm-tier-up tests/swarm-decisions.mjs
node --no-wasm-tier-up tests/swarm-world.mjs swarm 32 24 6000
node --no-wasm-tier-up tests/swarm-world.mjs direct 32 24 6000
```

The model runs locally from [exported weights](../../web/src/swarmWeights.ts). No connection to the training machine is required.
