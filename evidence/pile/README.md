# Walking up a pile of sleeping zombies

Each trial has one live lanky stalker pursuing a stationary target on the deck. All other zombies have free roots, articulated joints and zero motor output. They settle for 1.6 simulated seconds from the listed initial poses under normal gravity before the approach starts. They can roll, compress and slide during the run. A solid box, the ground and the arena boundaries are the only static collision shapes. No lift forces, root edits, scripted steps, prescribed contact sequence or extra strength are used.

## Replays

These are selected outcomes, including a failure. The conditions for each entry are in the named JSON file. All times below are seconds of simulation in an eight-second test. "On top" requires hips over the deck, upright head and pelvis and at least 10% of body weight borne by a foot at the top surface. The contact column is the first positive-force collision with the player, which can also happen during a fall.

| File stem | Box | Sleepers | On top from | Time loaded on top | Contact | Upright at 8 s |
| --- | ---: | ---: | ---: | ---: | --- | --- |
| low-1977272317 | 35 cm | 3 | 4.690 | 3.315 | Head 5.470 | Yes |
| low-3114436873 | 35 cm | 3 | 4.370 | 3.625 | Head 4.870 | Yes |
| low-2563786481 | 35 cm | 3 | 3.465 | 4.540 | Head 3.905 | Yes |
| low-46 | 46 cm | 3 | 4.135 | 3.870 | Head 4.650 | Yes |
| wide-46 | 46 cm | 5 | 3.780 | 4.225 | Head 4.495 | Yes |
| low-48 | 48 cm | 3 | 3.830 | 4.110 | Right hand 4.695 | Yes |
| step-high | 60 cm | 3 | — | 0 | Head 4.255 | No |

The paired empty tests preserve the same box, player, initial approach, speed request, seed and controller. Each loses its footing and records zero upright loaded time on top. In low-46, the two upper sleepers take foot loads for 0.765 and 0.475 seconds. An upper sleeper loads the underlying nurse at the same time for 0.765 and 0.470 seconds respectively. These intervals can overlap. The lower contact includes the upper sleeper's own weight. The live walker never dips below the trainer's upright threshold during that take.

## Reproduction

Run from the web directory in the same checkout and Node environment used to train. This lab uses the project's MuJoCo WASM, character bundles and ordinary torque and speed limits. Example commands for the 46 cm run follow.

```sh
node --no-wasm-tier-up training/pile.mjs
node --no-wasm-tier-up training/pile.mjs "$(cat ../evidence/pile/wide-46.json)"
node --no-wasm-tier-up training/pile-audit.mjs ../evidence/pile/low-46.json
node --no-wasm-tier-up scripts/film-horde.mjs ../evidence/pile/replay.mp4 'node&platform&pile=low-46&frames=200'
node --no-wasm-tier-up scripts/film-horde.mjs ../evidence/pile/empty.mp4 'node&platform&pile=low-46-empty&frames=200'
```

The audit prints the pile and the empty control as separate JSON lines and checks the torque limits, passive motor output, solver warnings and any directly applied forces. These checks are saved in each `*.audit.jsonl`. It measures actual solved world-vertical forces at 200 Hz. The faster 50 Hz screening statistics in the search logs are provisional. A foot hitting the lip can produce a positive `deckSteps` count even when ascent fails. For a success check `loadedOnTopSeconds`, `standing` and the support records together. Tiny numerical changes can alter the motion. Preserve input precision.

## What was selected

Each run starts with one original neural locomotion controller. The saved options choose one existing feedback layer, either footing, pressure or brace. Commanded speed is clamped to the trained range. Ground height for the trained observation is estimated from recent load-weighted foot contacts. The estimate never moves a joint. No new network was trained in this experiment. The pose lists in `training/pile.mjs` give roster index, root x, y, z, yaw, pitch and optional axial roll in degrees. A 2.3 mm graze between neighbouring hands in the three-body starting arrangement is resolved during pre-settling. The active walker starts separately on clear ground. Stock friction and damping are retained in the replays above.

The first 100 randomized starts on the 35 cm layout produced three selected climbs. The higher takes came from local searches around promising approaches, with many failed trials. These examples establish that the contacts can support a climb in reset conditions. They do not estimate the chance of a chance pile forming, or the general success rate during a chase. New attempts can be generated with `training/pile-seeds.mjs` and `training/pile-refine.mjs`. The latter varies only initial conditions and the choice of existing feedback layer. The optional ridge search ranks the shapes left by gravity using downward rays offline. Those rays never enter the agent or the simulation.
