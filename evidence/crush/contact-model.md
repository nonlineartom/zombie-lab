# Crowd contact model and checks

The distant actors use a positional contact solver and measured body poses. Nearby actors run the articulated MuJoCo solver. Both can cross a low fallen body. A body on the floor retains its horizontal position under the weight of walkers and other falling actors. The reduced model estimates balance, step height and load. It does not compute full joint forces for the distant actors.

## One simulation update

1. `crowdFlow.ts` steers along the shared route field. Walkers anticipate other moving actors, yield to an actor trying to rise and slow when crossing a body. The route and density calculations omit grounded bodies. The accepted forward displacement advances the walk cycle, with a smaller contribution from sidesteps.
2. `crowdContacts.ts` builds candidate pairs in 1.5 m cells, then projects positions and closing velocities in alternating order. Occupied cells near unresolved contacts get extra iterations. The player, walls and physical rigs keep their positions. The largest rest radius is 645 mm for the giant. Two giants and the 205 mm search margin fit in one cell width. A wall blocking radial movement allows tangential travel while preserving hard clearance.
3. `contacts.impact` is peak closing speed in m/s. Its normal points away from the aggressor. `compression` is maximum penetration in metres. A compression normal is used when there is no positive impact. The two peaks may come from different contacts. `knockdowns.ts` combines shocks and sustained pressure with each rig's stance and stability. No event times or target falls are prescribed.
4. After impact, horizontal push stops. A prone body keeps its footprint until 36% of its rise. It must first have 140 ms of clearance from walking feet, nearby physical bodies and any upper layer. A nearby physical actor can delay the next stage of recovery. Waiting can last for the rest of a crowded scene.
5. `stepOver.ts` samples the current and anticipated shoe positions over the body. The leg and hip corrections are in metres relative to the current walk pose. Step limits are 400 or 480 mm by rig. Crawlers cannot step up. A physical actor can supply its own surface query through `NearGround.height`, otherwise the solver uses the projected capsule. [Foot and skin measurements](grounding.md) cover the separate render check.

## Bodies landing on bodies

Several fixed roots can close around a collapsing actor. A purely planar solution sometimes moved it more than a metre in one tick. `crowdRelief.ts` checks for horizontal displacement above 400 mm, unresolved overlap above 0.8 mm with a prone or physical body, or more than 20 mm of compression between proxies. It searches within 355 mm of the preceding position. If no candidate satisfies the minimum clearance, the ordinary solver result stands. The search radius is not a global speed limit.

A falling actor can load a body already at rest. The lower body remains fixed and cannot rise while supporting the upper one. The solver interpolates five measured core capsules on each rig. It samples five points along each capsule and checks the lower body's skin surface. Their vertical clearance sets the upper root offset. Two layers are supported. This estimates vertical support without simulating a pile of articulated ragdolls. Regenerate the 0.1 mm endpoint samples with `node scripts/bake-contact-core.mjs` after changing the underlying bodies or fall poses.

- `supportBase[i]` identifies the lower proxy, or −1. A candidate pair can have zero lift when their projected disks intersect while their actual cores remain clear.
- `z[i]` is the additional root elevation in metres, separate from the walking hip correction. On a grounded actor, `floorHeight[i]` already includes that elevation. Height queries add the elevation once, only within the actual body surface.
- `edgeStep[i]` permits an otherwise blocked walker to use a low patch at the edge of a tall body for that substep. Both shoes must clear the local surface within the walker's reach.
- Under severe pressure, `radius[i]` can use less of the arm sweep than `restRadius[i]`. Rig-specific minimum widths protect the core. Neighbouring actors can yield up to 85 mm each. A final pressure-chain adjustment permits up to 8 mm per upright neighbour. The full envelope returns before the next substep. The visible meshes keep their original scale.

## Recorded replay

[Current measurements](constraints.jsonl), [same fitted radii before vertical support](prior-support/constraints.jsonl) and [original controller](old-all.jsonl) use the player and eleven physical roots from `evidence/travel/actors-holdout.f32`. Counts include those eleven actors. Seeds 2051, 3204 and 4417 each run for 900 ticks at 30 Hz. An independent checker uses 2 m bins after every step. Pair counts count each unordered pair once per tick, so a single passage can contribute many observations.

| Total actors | Original pair overlaps >1 mm | Before support | Current | Current permitted oversteps | Max grounded drift |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 1,000 | 578,349 | 0 | 0 | 5,779 | 0 mm |
| 6,000 | 2,311,553 | 10 | 0 | 13,964 | 0 mm |

The original used smaller disks. Current checks use loaded radii and exclude eligible oversteps and explicit vertical support. The closest starting gaps across both sizes were 90 mm between proxies, 100 mm from a wall, 1.225 m from a physical root and 6.675 m from the player. Grounded bodies can be crossed by physical roots. No loaded wall, player or physical-root violation exceeded 1 mm. All 24 [paired wall fixtures](../travel/wall.json) passed, including the 110 mm travel budget.

| Total actors | Largest shift before → after | Ticks moving >400 mm | Ticks moving >170 mm |
| ---: | ---: | ---: | ---: |
| 1,000 | 1,150 → 398 mm | 4 → 0 | 20 → 37 |
| 6,000 | 1,000 → 355 mm | 6 → 0 | 28 → 24 |

Shorter sudden movements remain, especially in the 1,000-actor scene. In that scene 482 actor updates had support above 20 mm, peaking at 410 mm. At 6,000 there were 21 support candidates, none above 20 mm, and six edge oversteps. In the [controlled two-body test](stepover.json), an upper body loaded its support for 56 updates above 20 mm, reached 274 mm of lift and cleared the lower body during recovery. The direct walk across a 350 mm body slowed from 0.98 to 0.78 m/s, with peak sole lifts of 322 and 388 mm.

The following counts use the full resting envelopes even when the solver gave up some arm clearance. Each count uses a 1 mm threshold, with maximum depth in parentheses. These counts exclude permitted oversteps and explicit vertical support.

| Actors | Reduced-radius updates | Pair | Physical root | Player |
| ---: | ---: | ---: | ---: | ---: |
| 1,000 | 83 of 2,670,300 | 35 (108 mm) | 178 (195 mm) | 23 (195 mm) |
| 6,000 | 51 of 16,170,300 | 55 (234 mm) | 47 (149 mm) | 13 (71 mm) |

## Independent pose check

[Before support](core-reference.jsonl) and [after support](core-layered.jsonl) reconstruct the actual blended 3D capsule endpoints from the gait and fall recordings at 5 Hz over the same 90 seconds. The test uses measured gait distances. Counts are pair observations over 40 mm of penetration in the 989 distant actors. The near rigs, legs and clothing require separate checks.

| Controller | Core | Upright core | Core over 100 mm | Worst core | Arm against core | Arm against arm |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | 31,873 | 31,873 | 11,225 | 362 mm | 61,548 | 27,048 |
| Fitted radii before support | 64 | 39 | 4 | 151 mm | 1,381 | 1,905 |
| With support | 67 | 50 | 3 | 112 mm | 1,222 | 2,005 |

Core intersections over 40 mm fell by 99.8% against the original. Relative to the fitted controller, maximum core depth and arm-to-core counts improved while total core and arm-to-arm counts increased. These checks still allow visible contacts and cannot rule out clipping between sampled frames.

## Stepping off a rising physical actor

The three live runs each use 1,000 actors, including 23 real MuJoCo slots, for 36 seconds. A second check runs after each of the 1,080 contact solves, before any off-screen identity exchange. The earlier live runs had six shifts over 400 mm. Each time, a physical body rose through its step threshold while a walker was already on top.

The current solver allows that walker to step off while the same support remains available. It can use up to 105 mm of additional rise, capped at 530 mm total. The extra horizontal correction is limited to 2.8 m/s. The model still rejects new arrivals above 400 or 480 mm. Neither actor gets an artificial impact from this correction. In a controlled approach the previous support lasted 11 ticks at 446 mm and seven ticks at 511 mm, with steps no longer than 110 mm. In the crowd a walker sometimes stayed on a rising support for up to 63 ticks.

| Seed | Earlier → current largest shift | Earlier → current unwanted proxy pair overlaps | Earlier → current unwanted physical root overlaps | Crossings of proxy / physical bodies |
| ---: | ---: | ---: | ---: | ---: |
| [7](live-stepping-7.json) | 671 → 391 mm | 6 → 0 | 11 → 0 | 7 / 1 |
| [19](live-stepping-19.json) | 817 → 373 mm | 3 → 0 | 0 → 0 | 6 / 4 |
| [81](live-stepping-81.json) | 681 → 362 mm | 0 → 0 | 0 → 0 | 4 / 1 |

The earlier measurements are [7](live7.json), [19](live19.json) and [81](live81.json). All three current runs measured 0 mm of floor drift, no unwanted loaded-radius overlaps above 1 mm and no horizontal shifts above 400 mm. These samples still contained 73 horizontal shifts over 170 mm. The checks permit an existing foot to finish stepping off a rising physical actor.

[Seed 7](stable7.json), [seed 19](stable19.json) and [seed 81](stable81.json) record passages and physical contacts. A complete passage must change sides, travel over 650 mm and lift at least one shoe above 160 mm. Across all three runs, horizontal movement during ground contact and the first 35% of recovery was zero. In the [seed 81 clip](layer-915.mp4), actor 915 landed on 663 at 29.64 seconds and reached 242 mm additional elevation at 31.10 seconds.

## CPU cost of neighbour caching

[First run](reuse-concurrent.jsonl) and [repeat](reuse.jsonl) compare the same fast controller with and without reuse of the predictor's neighbour lists. When an actor changes bins, grows its radius or travels more than 164.15 mm from its prediction, both affected neighbourhoods are scanned again. Each run agreed byte for byte on the compared typed arrays and contact ordering at all 5,400 ticks. The test also checks resets, adoption and a physical actor changing between prone and upright.

| Actors | Extra cache bytes | Rows reused | Reduction in mean CPU time | Median per step | 95th percentile |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 1,000 | 56,744 | 89.2% | 3.4% | 0.91–1.11 ms | 2.17–7.70 ms |
| 6,000 | 316,744 | 88.0% | 7.3% | 5.74–7.32 ms | 8.89–41.41 ms |

These are single-thread Node 26.0.0 wall times on an Apple M5 Pro, excluding 90 warmup ticks. Ranges cover both repeats of the three cached seeds. The table compares the pooled means. All twelve paired medians improved, while three of the twelve paired means regressed. Other jobs ran concurrently and caused large timing spikes. The 6,000-actor runs sometimes exceeded a 33 ms simulation budget. The timing covers the crowd update only. Rendering, MuJoCo, audit work and browser overhead are separate.

## Rebuilding contacts in sustained crowds

An earlier [browser run](sustained.jsonl) held 60 rendered frames/s but advanced only 70.08 simulated seconds in 78.01 wall seconds. The 6,000-actor pursuit slowed most after 40 seconds. A [Node profile](late-before.json) of seed 7 found an average of 16.28 full contact rebuilds per 30 Hz crowd update in seconds 40–70. A few tightly packed actors triggered repeated scans across the district.

With at least 3,000 distant actors, `CrowdConstraints.refocus` now revisits unresolved cells and actors that moved after the preceding focus. At this stage the balance observer has run, all radii and step classifications are fixed, and the physical roots stay in place. New unresolved contacts therefore require a moving endpoint. The first focus may follow several sweeps, so the change check starts from its actual positions. Subsequent rebuilds use their own reference positions.

Each rebuild keeps the same 1.5 m bins, one extra ring around the active cells and all neighbourhoods around low bodies. It reinserts actors in ascending ID order, preserving the order of the original linked lists. All low-body contacts remain available for the later occupancy and support checks. If the active region is empty, a full pass restores the complete lists. At 5,977 distant actors the scratch arrays use 94,839 bytes.

The [updated profile](late-after.json) averaged 3.93 full rebuilds and 12.37 local rebuilds per late update. Both runs averaged 55.21 sweeps. The profiles diagnose call counts and ran under different machine loads. Use the paired timings below to compare cost.

The [first comparison](late-comparison.json) and [repeat](late-repeat.json) alternated execution order every tick. The source was a [70 s capture](late-inputs.json) of the player and all 23 physical roots, including their actual contact surfaces. The wide view had no handoffs. Times are milliseconds per crowd update on Node 26.0.0, with the original full rebuild first. The original and current solvers use the same gait, balance, stepping and physical inputs.

| 6,000 actors | Mean at 0–40 s | Mean at 40–70 s | Median at 40–70 s | 95th percentile at 40–70 s |
| --- | ---: | ---: | ---: | ---: |
| First run | 6.70 → 6.62 | 21.56 → 16.96 | 12.82 → 12.85 | 72.95 → 35.29 |
| Repeat | 6.72 → 6.66 | 20.47 → 16.33 | 12.37 → 12.25 | 70.67 → 36.09 |

Pooled mean time fell 20.8% over seconds 40–70 and 14.9% over the full replay. The gains were concentrated in pressure spikes. Some late ticks still exceeded 33 ms. These timings exclude loading, serialization, comparison work, live MuJoCo solving and rendering.

Every one of the 2,100 updates in each run agreed byte for byte on the compared simulation arrays, including contacts, supports and foot placement. The ordered pair, wall, resting and physical-root rows also matched. The replay digest agreed with the original simulation. [Six shorter holdouts](rebuild-equivalence.jsonl) covered 5,400 more updates across 1,000 and 6,000 actors. A [threshold test](late-boundary.json) covered 2,100 updates with 3,000 proxies, 23 recorded physical slots, seed 19 for the proxies and neighbour caching disabled.

## Reproduction

Run in `web/` with Node 26. The `probe` option permits comparisons to report failed clearances without ending the run.

```sh
node tests/travel-wall.mjs
node tests/crowd-stepover.mjs
for seed in 2051 3204 4417; do
  CROWD_SEED=$seed node tests/crowd-constraints.mjs 1000,6000 900
  CROWD_SEED=$seed node tests/crowd-constraints.mjs 1000,6000 900 prior probe
  CROWD_SEED=$seed node tests/crowd-constraints.mjs 1000,6000 900 previous probe
done
node tests/crowd-reuse.mjs 1000,6000 900 2051,3204,4417
node tests/crowd-pose-overlap.mjs 1000 30 5
for seed in 7 19 81; do
  node --no-wasm-tier-up tests/crowd-live-contacts.mjs "$seed" 36 1000 23 strict
  node --no-wasm-tier-up tests/crowd-crossings.mjs "$seed" 36
done
```

For the sustained comparison, save the local replay in the system temporary directory. The capture is about 9 MB. The profiler accepts `prior` to run the [archived solver](prior-speed/crowdContacts.ts).

```sh
recording="${TMPDIR:-/tmp}/late-contacts.gz"
node --no-wasm-tier-up tests/contact-capture.mjs "$recording" 70 6000 7 23
node tests/contact-late.mjs "$recording" prior profile
node tests/contact-late.mjs "$recording" profile
node tests/contact-late.mjs "$recording" compare
CONTACT_COUNT=3023 CONTACT_SEED=19 node tests/contact-late.mjs "$recording" compare uncached
node tests/crowd-reuse.mjs 1000,6000 900 2051,3204,4417 contacts
```
