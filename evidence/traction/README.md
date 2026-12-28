# Footing and pressure

[Open the active 6,000-body trial](http://localhost:4173/horde.html?crowd=6000&seed=81&view=track&fight&attention&footing&travel&defend&specialists&swarm&waves&near=23&strain=draw&zoom=1.75&tilt=.68&pulse) · [Foot placement](../mobile/500-Office-Footwork.mp4) · [Contact relay](../mobile/6000-Pressure-Relay.mp4) · [Wild crowd findings](../swarm/wildcards.md)

## Where the sliding came from

A reduced walker could be separated from its neighbours without taking a corresponding step. Part of that correction was also becoming velocity on the next frame. Around a pile, an actor could lose its clearance to cross one body merely by shifting weight onto another. The first body would become an obstacle in the middle of the stride. Articulated actors have a different problem. The [independent floor audit](physical-audit.md) measured a median of 5.42 mm of net sole drift over 1,847 moving floor stances on the original floor. It did not support making the floor stickier across the board.

- [Movement](../../web/src/crowdFlow.ts) separates the planned stride from contact correction. Lateral and backwards motion have more resistance in a jam. A wall or a body can stop a step immediately. Only a small bounded portion of excess displacement survives into the next velocity. Steps follow measured travel, including sidesteps and retreats.
- [Rendering](../../web/src/groundStride.ts) uses the loaded skin and phase to hold a stance shoe near its world contact. It releases the foot as the leg runs out of reach. The [controlled display test](sprint-ship.log) measured mean low-sole motion falling from 8.47 to 1.36 mm per lateral sample, 14.07 to 1.07 mm while retreating, and 5.97 to 1.70 mm under a shove. These are controlled comparisons, not whole-scene averages.
- [Collision handling](../../web/src/crowdContacts.ts) remembers every articulated tread under a step, separately from the body currently carrying the most weight. Rigs normally clear 40 or 48 cm, with no step-up for a crawler. A walker already crossing has at most another 10.5 cm to dismount. A new walker gets no extra height. A new body occupying the same slot gets no old tread permission.
- [Step placement](../../web/src/stepOver.ts) checks the actual heel, midfoot and toe during a loaded roll. A rising physical body can take weight even as the centre of the shoe lifts. [Falling bodies](../../web/src/nearFalls.ts) can carry support across multiple physical torsos. [Crowd relief](../../web/src/crowdRelief.ts) rechecks a walker's clearance if a new stack becomes too high after the normal horizontal pass.
- The [contact observer](../../web/src/shoveChain.ts) sees closing speeds before projection. An after-the-fact overlap correction cannot itself trigger another recorded shove. It shares the training detector and writes only observation data.

## Does a translating actor actually take a step?

The [test](../../web/tests/crowd-traction.mjs) checks non-overlapping windows of ten 30 Hz updates for upright reduced walkers. It excludes crawlers and transitions into or out of a fall. A frozen gait means more than 55 mm of net travel with under 10 mm of gait advance. The second check flags more than 90 mm of travel with stride advance below 35% of it. The pilot, player interactions, 23 physical actors and navigation remain active.

| Scene | Earlier frozen windows | Current frozen windows | Current under-stepping windows | Total current windows |
| --- | ---: | ---: | ---: | ---: |
| [500 Packs, 65 s](release-8-65-500-packs-check.json) | [593](ref-8-65-500.json) | 0 | 0 | 84,411 |
| [1,000 direct, 50 s](release-7-50-1000-direct-check.json) | [1,451](ref-7-50-1000-direct.json) | 0 | 0 | 131,235 |
| [6,000 Packs, 46 s](release-7-46-6000-packs-check.json) | [533](ref-7-46-6000.json) | 0 | 0 | 749,097 |
| [6,000 Fever, 46 s](release-81-46-6000-fever-check.json) | New model | 0 | 0 | 748,544 |

The starting conditions match by scene. Different contacts change the route, number of falls and eligible windows. Zero in this table does not mean every foot is motionless throughout stance. The strict movement test and the visual shoe test answer different questions.

## Live contact audit

The [worker test](../../web/tests/crowd-live-contacts.mjs) checks district boundaries, the player, articulated actors and reduced-body pairs. It independently tracks the previous surfaces and actor identities to reject invalid access to a high tread. It also tests the measured vertical gap when a reduced walker falls onto a physical actor. Valid supported steps and stacks are allowed. The reduced crowd uses collision shapes, so limb and clothing intersections can still occur.

| Scene | Seed | Seconds | Peak single step | Steps over 170 mm |
| --- | ---: | ---: | ---: | ---: |
| [1,000 Stampede, exchanges](touch-full12-0.json) | 7 | 78 | 153 mm | 0 |
| [1,000 Stampede](touch-full12-1.json) | 8 | 72 | 103 mm | 0 |
| [6,000 Fever](touch-full12-2.json) | 7 | 67 | 180 mm | 1 |
| [6,000 Fever](touch-full12-3.json) | 81 | 78 | 340 mm | 3 |
| [6,000 Wild mix](touch-full12-4.json) | 7 | 62 | 152 mm | 0 |
| [6,000 Wild draw](touch-roller-0.json) | 81 | 88 | 106 mm | 0 |
| [6,000 #75](touch-roller-1.json) | 221 | 55 | 172 mm | 1 |
| [1,000 Wild draw, exchanges](touch-roller-2.json) | 7 | 80 | 301 mm | 1 |
| [1,000 #66, exchanges](touch-roller-3.json) | 81 | 70 | 91 mm | 0 |

Across 650 simulated seconds, the audits found zero forbidden overlaps above 1 mm and no horizontal movement by already settled reduced bodies. Six movements exceeded 170 mm in a single update. A short pop is still possible under pressure. These cases were used during development, so they are regression tests. In the open Wild draw scene, the [earlier 662 mm ejection](draw-1.trace) at 42.24 s and a [later 1.17 m ejection](handoff2-0.trace) at 70 s no longer appear in the final 88 s run.

## Live timings

The [six completed runs](../swarm/runtime-1080.jsonl) used Chrome with Metal on an Apple M5 Pro at 1920 × 1080. The [benchmark](../../web/scripts/bench-horde.mjs) allowed 2 s to warm up, then measured 78 s per run with the in-app lab also open. Each run used 23 articulated bodies and a 50 Hz worker. The yard trials used seed 7. All 5,977 reduced walkers stayed in view during the three 6,000-body yard runs. The 1,000-body yard run peaked at 977. Track followed the pilot on seed 81 with about 892 of the 5,977 reduced walkers visible on average.

| View | FPS | Simulated s | Frame p95 ms | Worker ms | Crowd ms | Worker second half ms | Ticks >20 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 6,000 Packs, yard | 60.0 | 78.06 | 16.8 | 9.50 | 3.19 | 11.38 | 10 |
| 6,000 Wild draw, yard | 60.0 | 78.06 | 16.7 | 8.76 | 3.35 | 9.05 | 0 |
| 6,000 Fever, yard | 60.0 | 78.08 | 16.7 | 9.16 | 4.32 | 10.35 | 9 |
| 1,000 Fever, yard | 60.0 | 78.00 | 16.7 | 5.87 | 0.87 | 6.92 | 1 |
| 6,000 Wild draw, track with Trails | 60.0 | 78.04 | 16.7 | 7.96 | 3.25 | 8.63 | 2 |
| 6,000 Wild draw, track | 60.0 | 78.02 | 16.7 | 7.91 | 3.21 | 8.51 | 2 |

Worker time is the mean cost per simulation tick and includes the crowd column. Frame intervals measure submissions. GPU execution time was not measured. All six runs advanced in real time with zero repeated presentation times. Trails had the same frame rate and 95th percentile frame interval as the plain tracking view. The first 6,000-body Fever attempt timed out before sending results. A fresh Chrome profile completed the repeat. One successful measurement per configuration gives a local reference only. Slower hardware and longer sustained pileups need their own timings.

To rerun a configuration from `web/`, copy the `query` field from its JSON line as a single quoted argument to `node scripts/bench-horde.mjs`. The default browser path is the macOS Chrome installation.

## Repeating a check

Run from `web/` with the current local motion banks. The second case takes longer because it audits every 30 Hz state across all 6,000 actors. Remove `fixed` to permit off-camera exchanges. Use `trace` for a local record of failing contact neighbourhoods.

```sh
node --no-wasm-tier-up tests/crowd-traction.mjs 8 65 500 packs check
node --no-wasm-tier-up tests/crowd-live-contacts.mjs 81 88 6000 23 strain=draw fixed strict
node tests/crowd-stepover.mjs
node tests/crowd-physical-fall.mjs
node tests/crowd-contact-relief.mjs
node tests/shove-chain.mjs
node tests/sprint-render.mjs
```

[Latest Phase 2 regression log](../siege/phase2.log) · [Earlier contact fixes](contact-fixes.md) · [Promotion and defense](combat-findings.md)

