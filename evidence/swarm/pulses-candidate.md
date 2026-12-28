# Which response keeps both runners and a later rush?

**[Wake](pulses-wake.ts) with pack-a gave the best balance of sprinting and later arrivals in these tests.** It averaged 87 sprinting walkers, including 39 running in isolation and 18 participating in running trios. Eight of nine starts produced another rush at 4 m, with a mean qualifying gap of 2.83 s. Fixed outputs for two types of walker reproduced most gains. The strongest evidence for learned adaptation concerns local steering.

The [frozen sources and harness](pulses-source.tar.gz) reproduce this experiment. The later game integration kept additional tracking fields and enforced a 24 m hearing cutoff. These figures describe the isolated snapshot before that integration.

Wake keeps the listener's evidence accumulation. The pack network can now adjust how strongly footsteps, room to move and crowd density influence the decision to run. Nearby movement affects how quickly a walker commits. Cohesion, alignment and running effort also get more weight. With all secondary weights zero, the changes cancel. All six original zero-weight runs reproduced the zero-weight listener results.

## Nine paired starts

| Secondary model on Wake | Returns at 4 / 6 / 10 m | Qualifying 4 m gap | Arrivals after 30 s | Late 2 s peak | Runners | Isolated | In running trios | 10 m arrivals |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| Zero | 9 / 9 / 9 | 2.99 s | 63.2 | 16.8 | 64.8 | 27.6 | 8.8 | 353 |
| Pack-a, generation 80 | 8 / 8 / 9 | 2.83 s | 55.8 | 15.8 | 87.1 | 39.0 | 17.8 | 388 |
| Pack-b, generation 72 | 8 / 9 / 9 | 2.60 s | 55.0 | 16.4 | 80.8 | 27.0 | 15.6 | 390 |

The [stationary protocol](pulses-results.md) gives the counts and crossing rules. Results use six [development starts](pulses-candidates.jsonl) and three [additional starts](pulses-fresh.jsonl) with seeds 4331, 8893 and 9127. Averaged gaps include only cases with a qualifying return. Pack-a had a return at 4 and 6 m on all original starts but missed both on 9127. Seed 81 is a particularly clear example, with a 5.23 s gap at 4 m followed by a peak of 16 people in two seconds within the next eight. Its busiest two seconds overall had 19 crossings and started at 30.83 s.

On the original six, two alternative implementations in the archive gave 75.0 and 84.8 runners with pack-b. Both produced returns at 4 and 6 m in five runs. Wake with pack-a gave 88.3 runners and six returns at each distance. This selection used the development seeds. The three additional starts are reported separately to show how it transferred.

## How much came from responding to current observations?

Zeroing the network cut the number of runners. A stricter [fixed-output check](pulses-fixed.jsonl) shows how much a simple response can explain. For each checkpoint, each of its five outputs was averaged separately for walkers with and without sprint capability, using seeds 7, 19 and 81. The fixed copy used these two constant sets of values on six other starts. It retained the same sensory rules, energy limits, gait and steering.

| Wake on the six other seeds | Returns at 4 m | Late arrivals | Runners | Running-trio members | 10 m arrivals |
|---|---:|---:|---:|---:|---:|
| Zero | 6/6 | 59.7 | 68.0 | 11.0 | 338 |
| Pack-a | 5/6 | 52.3 | 85.0 | 17.0 | 370 |
| Fixed pack-a means | 5/6 | 52.3 | 83.3 | 15.5 | 370 |
| Pack-b | 5/6 | 51.3 | 79.0 | 14.2 | 375 |
| Fixed pack-b means | 5/6 | 52.2 | 80.5 | 16.8 | 371 |

The networks did react to context. On seeds 121, 171 and 221, replacing a single decision with the corresponding fixed means changed the raw cohesion and alignment vector by at least 0.05 in 35.1% of the sampled pack-a decisions and 8.2% of pack-b decisions. The observer sampled one decision in sixteen and kept walkers with a current sighting, report or sound. This is an intermediate steering term before wall clearance and normalization. The fixed averages recovered most aggregate gains. The results support an effect on local movement, with limited evidence that the trained networks specifically learned the timing of waves.

## Reproduction

Extract [the complete frozen test source](pulses-source.tar.gz) in an empty folder and follow its README. To run Wake with the original primary policy and checkpoints, use Node 26 from the extraction directory.

```sh
mkdir wake
cp -R web/src wake/src
cp alternative/wake.ts wake/src/swarmWaves.ts
node --no-wasm-tier-up web/tests/swarm-pulses.mjs --source=wake/src --model=zero,pack-a,pack-b --seeds=7,19,81,121,171,221,4331,8893,9127 > wake.jsonl
node web/tests/swarm-pulses.mjs --summary=wake.jsonl
```

The source snapshot is for reduced-worker testing. It contains no changes to the game checkout. The public candidate file needs the other worker modules beside it and the intended secondary weights enabled.
