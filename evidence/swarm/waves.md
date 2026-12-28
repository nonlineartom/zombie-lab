# Do packs arrive together?

## V2 paired replays

The 148 m layout delivered more distinct packs than a control with identical starting distances. At the 4 m gate, 39% of arrivals crossed in close trios against 12% with the starting angles randomized. All three seeds showed this direction. Changing the movement settings alone barely changed the trio share at 4 m. The clearest movement effect was faster individuals in openings.

The evidence for long breaks between waves is weaker. The 148 m lot averaged one empty second per 40 s at 4 m, entirely from seed 81. Its longest pause was 3.1 s. Seeds 7 and 19 had pauses of at most 1.03 and 1.13 s. The pilot can also sweep into a group. The evidence covers one pilot path and three crowd seeds.

### Starting distribution and approach

| Lot and condition | Walkers per 5 m square | Variance / mean | Empty squares of 208 | Area clear by 2 m | Lone starts | Sustained fast approaches | Isolated P99, m/s |
|---|---:|---:|---:|---:|---:|---:|---:|
| 100 m ring | 20.18 | 0.22 | 0 | 0% | 0 | 0.3 | Insufficient |
| 100 m, new locations | 16.31 | 4.32 | 3.7 | 7.4% | 31.7 | 6.3 | 1.19 |
| 100 m, full V2 | 16.31 | 4.32 | 3.7 | 7.4% | 31.7 | 54.3 | 1.31 |
| 148 m, new locations | 6.34 | 10.99 | 74.7 | 49.8% | 45.3 | 4.7 | 1.13 |
| 148 m, shuffled angles | 6.49 | 1.49 | 1.7 | 5.3% | 120.3 | 53.7 | 1.16 |
| 148 m, full V2 | 6.34 | 10.99 | 74.7 | 49.8% | 45.3 | 22.0 | 1.47 |

The table uses common open ground. All tests cover 208 complete squares with centres 11.1–44.4 m from the origin and clear of structures. Clear area uses 5,109 one-metre sample sites in the open 11–45 m annulus at least 2 m from any reduced walker centre. Across the wider usable 148 m lot, 43.7% of sites had that clearance. All runs passed reset separation tests. V2's smallest observed surface gaps were 4.6 cm between reduced walkers, 10.2 cm to structures and 24.5 cm to the recorded near bodies.

Opening movement measures use walkers initially 11–44 m out, away from structures. For 13 one-second intervals ending at seconds 3–15, approach measures distance gained toward the player's position at the interval end, holding that position fixed. A sustained fast approach needs at least 1.2 m/s for two consecutive intervals. Isolation requires 1.8 m centre clearance from other reduced walkers at both endpoints. Lone starts check only time zero. On average, 3.3 full V2 walkers per 148 m run crossed the 1.2 m/s threshold during an isolated interval, up from 1.7 with locations alone. The ring produced only five isolated intervals in one seed.

### First crossings

| Lot and condition | 4 m arrivals | Longest gap, s | Seconds with ≤2 | 4 m residual CV | 6 m residual CV | 10 m residual CV | Strict trios at 4 m | Strict trios at 10 m |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 100 m ring | 307 | 1.06 | 2.0 | .124 | .130 | .090 | 72.3% | 87.3% |
| 100 m, new locations | 294 | 0.98 | 2.7 | .214 | .181 | .167 | 69.8% | 83.5% |
| 100 m, full V2 | 291 | 1.28 | 3.3 | .200 | .158 | .164 | 67.7% | 81.3% |
| 148 m, new locations | 245 | 1.22 | 4.7 | .367 | .309 | .336 | 39.0% | 53.6% |
| 148 m, shuffled angles | 269 | 0.88 | 2.3 | .224 | .228 | .273 | 12.0% | 22.7% |
| 148 m, full V2 | 233 | 1.76 | 6.3 | .354 | .421 | .394 | 38.7% | 59.7% |

These are unweighted seed means except residual CV, which compares all three seeds. Each walker gets one first crossing at each radius while free of knockdown. Walkers already inside at reset and those arriving before 15 s are excluded. The window is 15 s inclusive to 55 s exclusive. The 4 m maximum gap includes the window edges.

A trio requires every pair to be within 3 m at both reset and 10 s, cross within 2 s of each other and have arrival bearings within 30°. All three need 2 m of net approach from their own movement. The percentage counts each qualifying walker once, divided by all first arrivals. This measures continuity at checkpoints. Dense starts naturally make the test easier. A high percentage alone cannot establish coordination.

Residual CV normalizes each seed's two-second counts to its own mean, removes the profile common to the three replays, and takes the square root of the mean across bins of the sample variance across seeds. It describes seed-to-seed variation. Raw 4 m CV was similar for the original ring (.486) and 148 m V2 (.484). The 6 m comparison of 148 m V2 against shuffled angles still yields .421 against .261 after equalizing each seed pair's counts by expected random subsampling variance. For a stationary measuring circle at the origin with the same moving pilot, 10 m trio shares were 34.1% against 6.0%, yet residual CV went the other way (.276 against .355). The player's path matters.

### Protocol and reproduction

- Crowd seeds 7, 19 and 81, with 5,977 reduced walkers at 30 Hz, gait measurements, knockdowns and flock-a generation 160. The same 23 recorded near collision disks and moving target play in every test. No promotions, camera controls or feedback to the pilot. This isolates the far crowd and does not benchmark a live 6,000-body render.
- Locations-only copies the new starting coordinates into the old flow before the first decision. Full V2 also changes movement traits, initialization and pace. The angular control rotates each of the 5,977 V2 starts while preserving each radius from the origin to within 0.00001 m, rig and traits. Clearance checks reject invalid rotations. Different angles can change visibility and access to obstacles.
- The V2 snapshot of `src/swarmWaves.ts` has SHA-256 prefix `8f964120027b2350`. Its first wide-lot anchor retries 40 times and uses the last draw. Later code may differ. The reference `waves-pilot.f32` has SHA-256 prefix `83d95b4c40727a22`. It contains 1,651 little-endian float32 rows of player xy followed by 23 near xy pairs. A MuJoCo pilot with seed 3913 travelled 45.86 m in 55 s without far-crowd sensing.
- Under `web/`, run `node --no-wasm-tier-up tests/swarm-waves.mjs organic --half=74` for three JSON lines using the checked-out code and saved track. Use `placed` for locations only or `scatter` for randomized angles. Use `--half=50` for the 100 m lot and `ring` for its original control. Add `--layout` to omit motion. The optional `pilot` command replaces the track and changes the experiment.
- The test exports `measureWaves(seed, mode, layoutOnly, half)` with modes `false`, `'placed'`, `true` and `'scatter'`. Pass one condition's parsed rows to `summarizeWaves` and two matched sets to `equalCounts(a,b,'m6')`. Files named `waves-baseline-100.jsonl`, `waves-locations-*.jsonl`, `waves-full-*.jsonl` and `waves-scatter-148.jsonl` hold the V2 observations.
