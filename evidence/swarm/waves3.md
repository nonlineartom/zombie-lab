# V3 pack network evaluation

## Trained pack-a compared with zero weights

**The trained network brought more walkers in faster. Clearer waves were inconsistent.** In all six comparisons, more walkers reached 4, 6 and 10 m. All six also had more knockdowns. The share arriving in strict trios improved at 4 m in four of the six runs. That share fell on average at 6 and 10 m. There were no empty one-second intervals at 4 m with pack-a.

| Measure | Zero | Pack-a | Seeds that increased |
|---|---:|---:|---:|
| First arrivals at 4 m | 278.8 | 297.3 | 6/6 |
| Arrivals in trios at 4 m | 105.5 | 121.2 | 5/6 |
| Trio share at 4 m | 37.7% | 40.6% | 4/6 |
| First arrivals at 6 m | 408.2 | 451.8 | 6/6 |
| Arrivals in trios at 6 m | 212.8 | 225.8 | 4/6 |
| Trio share at 6 m | 51.6% | 49.6% | 2/6 |
| First arrivals at 10 m | 671.0 | 772.5 | 6/6 |
| Arrivals in trios at 10 m | 404.0 | 443.0 | 5/6 |
| Trio share at 10 m | 59.7% | 57.0% | 1/6 |
| Sustained fast approaches | 39.2 | 75.3 | 6/6 |
| Knockdowns in 55 s | 64.7 | 92.3 | 6/6 |

The trained checkpoint raised mean two-second peak-to-average arrival rate at 4 m from 2.00 to 2.13. The two fastest pilot displacements were 3.15 m at 23–25 s and 2.77 m at 43–45 s. **Each pack-a run's busiest 4 m bin was one of these same two windows.** Together they accounted for 350 of 1,784 crossings (19.6%), compared with 315 of 1,673 (18.8%) for zero weights. Almost every crosser also gained 2 m by its own movement. Timing still depended heavily on this one pilot trajectory.

| Gate | Residual CV, zero | Residual CV, pack-a | Pack-a after equalizing counts | Mean longest gap, zero | Mean longest gap, pack-a |
|---|---:|---:|---:|---:|---:|
| Moving 4 m | .207 | .226 | .236 | 1.13 s | 1.18 s |
| Moving 6 m | .310 | .214 | .225 | 0.97 s | 0.78 s |
| Moving 10 m | .316 | .224 | .233 | 0.63 s | 0.63 s |
| Fixed 10 m | .322 | .312 | .316 | 0.72 s | 1.08 s |

Residual CV measures between-seed variation after removing the shared timing profile. The adjusted column uses the expected variance after matching counts per seed by random subsampling. Mean inward travel in the 4–32 m band rose from 0.380 to 0.403 m/s, while near-stationary samples rose from 8.32% to 9.19%. The mean count inside 4 m rose from 58.3 to 59.2. Isolated fast walkers rose from 11.5 to 13.8. The increase in falls was 43%, larger than any proportional increase in first arrivals.

### Selection and individual results

The training job evaluated 104 generations. Its best saved checkpoint was generation 80 with a development score of 17.222, selected on 20 shorter 20 Hz scenarios. Generation 104 scored 16.757. The six seeds here were fixed before importing the weights, outside the training and development seed ranges. The first three had already been used to check V2. The same 55 s pilot path was used in every case, so these results do not establish generalization to novel pilot behaviour.

| Seed | 4 m arrivals | Longest 4 m gap, s | Trio share at 4 m | Change, points | 6 m arrivals | Trio share at 6 m | 10 m arrivals | Trio share at 10 m | Fast approaches | Falls |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 7 | 257 | 1.13 | 36.6% | +2.7 | 381 | 42.8% | 643 | 54.3% | 65 | 81 |
| 19 | 325 | 1.40 | 35.7% | −6.4 | 474 | 54.4% | 803 | 58.0% | 73 | 95 |
| 81 | 279 | 0.77 | 33.7% | −3.6 | 442 | 38.2% | 743 | 50.6% | 89 | 80 |
| 121 | 301 | 0.87 | 47.2% | +7.5 | 492 | 56.3% | 841 | 63.1% | 113 | 111 |
| 171 | 296 | 1.30 | 44.9% | +11.0 | 422 | 51.9% | 749 | 53.3% | 45 | 88 |
| 221 | 326 | 1.60 | 45.4% | +6.3 | 500 | 53.8% | 856 | 62.7% | 67 | 99 |

The first three seeds' mean 4 m trio share dropped from 37.7% to 35.3%. The fresh seeds improved from 37.6% to 45.8%. Seed 171 showed the most favourable change, while 19 showed the largest reduction. A single selected example can give a very different impression from the average.

The observations are in `waves3-pack-a-original.jsonl` and `waves3-pack-a-fresh.jsonl`. The source, steering, pilot, gait and starting fingerprints matched their controls. The imported `pack-a.json` SHA-256 began `2887d8e0917dbed4`. The float32 pack weights before and after each replay matched `211bdf75c361ce415294`.

## Control with 189 zero weights

Six 148 m district runs used the [same prerecorded input and crossing definitions](waves.md) as the earlier evaluation. The first three seeds were reused from V2 and the next three are new here. The 5,977 reduced walkers used the V3 placement, hearing, social responses and individual running logic in every case. The flock-a steering network stayed active. Zeroing the second network leaves V3's default movement rules intact.

At 4 m, the two sets of seeds produced a similar share of walkers in trios despite differences in total arrivals. From seconds 15–55 there was only one empty one-second interval at 4 m across all six runs. Most local arrivals were continuous. The spontaneous gaps in the earlier V2 example with seed 81 did not carry over after the layout changed.

| Seed | 4 m arrivals | Longest 4 m gap, s | Trio share at 4 m | 6 m arrivals | Trio share at 6 m | 10 m arrivals | Trio share at 10 m | Fast approaches | Falls |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 7 | 242 | 1.13 | 33.9% | 333 | 46.2% | 507 | 55.8% | 32 | 61 |
| 19 | 290 | 1.17 | 42.1% | 406 | 53.0% | 639 | 63.7% | 41 | 59 |
| 81 | 247 | 1.37 | 37.2% | 377 | 49.9% | 662 | 57.9% | 38 | 49 |
| 121 | 300 | 0.87 | 39.7% | 478 | 60.0% | 779 | 64.6% | 64 | 75 |
| 171 | 277 | 0.87 | 33.9% | 367 | 46.3% | 603 | 53.7% | 28 | 67 |
| 221 | 317 | 1.40 | 39.1% | 488 | 53.9% | 836 | 62.7% | 32 | 77 |
| Mean | 278.8 | 1.13 | 37.7% | 408.2 | 51.6% | 671.0 | 59.7% | 39.2 | 64.7 |

A strict trio consists of three walkers who were each within 3 m of both companions at reset and at 10 s, who all crossed within 2 s and 30° of one another, and who had each gained at least 2 m by their own movement. Each qualifying individual counts once. The 4 m group share was 37.73% for seeds 7/19/81 and 37.57% for 121/171/221. Residual CV across six seeds reached .207, .310 and .316 at the three distances. At a 10 m circle fixed at the origin, the trio share was 31.1% and residual CV was .322.

The clearance at reset was at least 4.6 cm between distant bodies, 10.2 cm to structures and 40.9 cm to a recorded near disk. In the common interior, 44.8% of sampled locations were 2 m clear of reduced walker centres. During the opening, 11.5 walkers per seed gained at least 1.2 m in a second of isolated movement. Sustained fast approaches in the table require that speed for two consecutive seconds and allow neighbours. Falls are knockdown events during the full 55 s.

For the 40 one-second intervals after 15 s, non-knocked-down walkers ending between 4 and 32 m from the target averaged 0.380 m/s of inward progress. A mean 8.32% of their sampled intervals had less than 10 cm of net movement. About 0.003% showed a solver compression signal over 6 cm at the sample instant. This signal is intermittent and cannot assess worst-case visible clipping. An average of 58.3 reduced walkers were within 4 m at each observation.

### Reproduction and checks

Run from `web/` on the V3 checkout. Keep the prerecorded pilot. The second row uses three fresh seeds.

```sh
PACK_MODEL=zero node --no-wasm-tier-up tests/swarm-waves.mjs organic --half=74 --seeds=7,19,81
PACK_MODEL=zero node --no-wasm-tier-up tests/swarm-waves.mjs organic --half=74 --seeds=121,171,221
```

The files `waves3-zero-original.jsonl` and `waves3-zero-fresh.jsonl` store these results. To compare a trained checkpoint, set `PACK_MODEL=pack-a` with its JSON in this directory. The harness writes only to the in-memory second network after reset. With no override it uses the built-in weights. Use `comparePacks(control,candidate)` in `tests/swarm-waves.mjs` on the parsed arrays to check the per-seed layout, cast, recorded route, stride, steering and checkpoint fingerprints before interpreting results.

SHA-256 prefixes for the control are `fd026835ff9e91f3` for swarmWaves.ts, `576d2161e995b682` for swarmHearing.ts and `628e15180ff0433f` for swarm.ts. The in-memory zero checkpoint was `dfae75e86c3e349de212`, steering `7fdbf2f772abbafe23a5` and combined replay plus gait data `c74db9f67b31f6accf55`.
