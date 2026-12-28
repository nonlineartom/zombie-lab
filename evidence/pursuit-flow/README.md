# District pilot measurements

The complete test description and comparison are in [the defense report](../defense/README.md#crowd-aware-movement).

## Files

- `paired.json` contains 24 controlled, 22-second trials. Every pair uses the same seed and options. Only the observation of the proxy crowd is disabled on the comparison side. The trial runs a chase camera and the worker's live solver, handoff pool, fitted turns, compact policy, defense, head attention and footing.
- `paired-summary.json` aggregates the paired trials by population.
- `crowd.json` and `crowd-summary.json` provide a second check with the basic Crowd preset. Seeds 7 and 827 ran for 18 seconds at each population, with combat, head attention and footing disabled. The same chase camera and handoff policy were used.
- `first.json`, `second.json`, `third.json`, `calibration.json` and `tempered.json` are development runs. Early versions either slowed in dense traffic or kept forcing disks aside. The last iteration ties steering urgency to current physical proximity and limits the predicted speed when surrounded.
- `pinch-before.json` preserves the initial failed regression. The 6,000-body run with seed 90 pinned disk 4525 against the container at 20.44, 20.48 and 20.50 seconds. The worst overlap with the player cylinder was 5.62 mm. `wall-capture.json` reproduces it under the earlier clearance strategy.
- `safety.json` checks the pilot's additional shoulder room near obstacles, including the same seed. No player-cylinder penetration above 1 mm was observed. The [separate wall recheck](../travel/wall-fixed.json) also recorded zero overlap frames with the updated disk solver and the earlier pilot clearance strategy.

Each trace row contains elapsed seconds, player x and y, cumulative distance, cumulative frames pressing into the crowd, successful escapes, physical contact count and cumulative damage. Measurements use metres, seconds and milliseconds for CPU durations.

The CPU probes call the two steering variants on identical observations 16 times per half second. Probe order alternates. The first two seconds are excluded. The paired CPU values report trial medians averaged over all traces. The actual simulation uses no probe state. Packet transfer and rendering are excluded.

## Commands from web/

```sh
node tests/pursuit-flow.mjs
node --no-wasm-tier-up tests/pursuit-flow-yard.mjs
node tests/pursuit-flow-summary.mjs
node --no-wasm-tier-up tests/pursuit-flow-yard.mjs crowd 7,827 1000,6000 18 both crowd
node tests/pursuit-flow-summary.mjs crowd
WALL_REPRO=1 node --no-wasm-tier-up tests/pursuit-flow-yard.mjs wall-recheck 90 6000 22 aware
```

The last command removes the pilot's extra wall clearance so the solver's collision fallback can be checked separately. Player motion still comes from the physical drive. The attack controller is unchanged. To test the basic Crowd preset with combat, attention and footing disabled, append `both crowd` after an explicit name, seed list, size list and duration.
