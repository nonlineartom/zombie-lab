# Stationary gate validation

The [follow-up candidate comparison](pulses-candidate.md) includes a variant that retained more late arrivals and sprinting walkers together. The tables here describe the original snapshots.

**The worker variant produced more runners and smaller late waves than the listener variant.** With pack-b at 4 m, the busiest two-second window began at 21.3 s on average for the worker variant and 31.3 s for listeners. There were about 24 more walkers inside that circle at 20 s with the worker variant. Both ended near 104. This is a test of how a crowd fills space around a stationary player. It does not establish repeated wave cycles once the space fills.

## First arrivals at 4 m

| Response and secondary weights | Renewed rushes | Fixed-bin check | Gap, s | Following peak | First arrivals, 5–55 s | First arrivals, 30–55 s | Late peak in 2 s |
|---|---:|---:|---:|---:|---:|---:|---:|
| Worker, zero | 5/6 | 2/6 | 2.55 | 11.2 | 104.2 | 37.7 | 14.2 |
| Worker, pack-a | 5/6 | 2/6 | 2.01 | 14.2 | 104.0 | 16.2 | 6.5 |
| Worker, pack-b | 4/6 | 2/6 | 2.10 | 14.0 | 104.7 | 11.8 | 4.8 |
| Listeners, zero | 6/6 | 5/6 | 3.34 | 8.3 | 104.3 | 63.7 | 17.2 |
| Listeners, pack-a | 6/6 | 5/6 | 2.92 | 11.8 | 104.2 | 58.8 | 17.2 |
| Listeners, pack-b | 6/6 | 6/6 | 2.89 | 8.3 | 105.8 | 59.3 | 16.7 |

A renewed rush needs five prior arrivals, at least 1.5 s without a new crossing, then five or more arrivals in a two-second window within the next eight seconds. Gap and following peak average only qualifying runs, using the longest qualifying gap in each. A separate check looks for a fixed two-second bin with at most one arrival after the first five, followed by a bin with five or more. Terminal silence never qualifies. Counts include each reduced walker once at each gate on first entry while upright. Walkers initially inside that gate are excluded.

The number of runs with a renewed rush was unchanged when the pack-a weights were zeroed. On the worker variant, pack-b increased sprinting and cut late arrivals even further. Seeds 7 and 19 showed no qualifying return at 4 m with the worker and pack-b. With listeners and pack-b all six seeds passed both timing checks at all four gates. The response rules alone produced much of the timing pattern.

## Running and throughput

| Response and secondary weights | Runners | Isolated | With a peer | In a running trio | Sustained | First entries at 6 m | First entries at 10 m |
|---|---:|---:|---:|---:|---:|---:|---:|
| Worker, zero | 71.0 | 22.5 | 40.8 | 10.8 | 56.8 | 214.7 | 401.5 |
| Worker, pack-a | 79.3 | 21.5 | 44.0 | 12.0 | 67.3 | 214.5 | 466.3 |
| Worker, pack-b | 89.2 | 18.3 | 52.3 | 17.3 | 74.8 | 215.5 | 484.0 |
| Listeners, zero | 62.3 | 28.8 | 28.0 | 7.3 | 53.5 | 209.3 | 347.0 |
| Listeners, pack-a | 66.0 | 29.7 | 34.2 | 5.7 | 56.0 | 209.5 | 365.5 |
| Listeners, pack-b | 64.3 | 27.2 | 30.0 | 8.3 | 54.7 | 210.8 | 367.2 |

These are unweighted means for seeds 7, 19, 81, 121, 171 and 221. Each runner counts once per category. Categories can overlap over time. At each one-second sample, runners must be between 4 and 35 m, free of knockdown, have sprint blend over 0.5, speed at least 1.35 m/s and inward velocity at least 1 m/s. Isolation requires at least 1.8 m centre clearance from everyone. Peers and trios require simultaneous sprinting, mutual distance at most 4 m and directions within 45°. Sustained runners qualify at consecutive samples.

Arrival trios are a different measure. Every pair must start within 3 m and cross within two seconds and 30° bearing. At 4 m the worker variant with pack-b had 39.9% of first arrivals in trios versus 30.7% for listeners. At 10 m the corresponding shares were 56.1% and 59.2%. The per-seed JSON also counts members of arrival trios with at least one runner recorded in the two seconds before its crossing.

## Reproducing the comparison

Each 55 s test ran the worker's reduced controller with 6,000 walkers on the 148 m district at 30 Hz. It used measured strides, planar contacts, knockdowns, flock-a steering, a player at the origin and no near physics slots, camera or promotions. The worker source was frozen on 28 December 2026 at 16:40 UTC. The listener copy changed only swarmWaves.ts. The reset fingerprints include rig, position, phase, yaw, radius, drive and running aptitude. All variants use the same starts. The active web tree changed after the snapshot.

From `web/`, run a new comparison against the checked-out controller once the checkpoint is in `evidence/swarm/pack-b.json`.

```sh
node tests/swarm-pulses.mjs --check
node --no-wasm-tier-up tests/swarm-pulses.mjs --model=zero,pack-a,pack-b > ../evidence/swarm/pulses-new.jsonl
node tests/swarm-pulses.mjs --summary=../evidence/swarm/pulses-new.jsonl
```

Use `--seeds=7,19,81` for a shorter run or omit `--model` to use the bundled weights. Rows go to stdout and the summary to stderr. The summary command accepts a comma-separated list of result files and rejects mismatches in the world, base steering or starting conditions.

To match the recorded controls, extract [the frozen sources](pulses-source.tar.gz) into a separate folder. Pass `--source=/absolute/path/to/extracted/web/src` to the test in the active checkout. For the listener variant copy the extracted source directory to a new temporary folder and replace only its swarmWaves.ts with the extracted alternative/swarmWaves.ts. This keeps both source sets isolated. The test continues reading explicit checkpoints relative to its own location.
