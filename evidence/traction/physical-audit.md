# Foot traction on the 23 articulated characters

The [original worker](before.tgz) reproduced the same 41.60076 m player path and 35 proxy falls as the other seed 8 baseline. The 65 s close-view run had 500 characters, including 23 in MuJoCo, one of them legless. It used the pilot, combat, defense, attention, footing, travel, specialists, waves and swarm. There were no camera handoffs.

**Keep the current floor contact settings for now.** None of 1,847 moving floor stances accumulated more than 50 mm of net slip. Most drifted about 5 mm. Changing the floor solver has little scope to address visible long-distance skating.

| Stock support | Loaded time across feet | Stances | Median net drift | p95 net drift |
| --- | ---: | ---: | ---: | ---: |
| Floor | 720.40 s | 1,847 | 5.42 mm | 11.09 mm |
| Floor under crowd pressure | 74.28 s | 354 | 5.75 mm | 14.84 mm |
| Another articulated body | 4.76 s | 24 | 8.74 mm | 18.90 mm |
| Settled proxy support | 1.96 s | 12 | 9.18 mm | 26.27 mm |

Body and proxy support samples are scarce. Their high percentiles describe individual events in this run. The pressure row is a subset of the floor row.

## How the measurement works

Every 5 ms the test remembers each loaded contact point in the local coordinates of both colliders. It measures the relative displacement of those two material points after the impulse, projected into the original tangent plane. Rolling along a capsule, a moving body underneath and pre-impact velocity have different effects. For example, on articulated supports the mean speed in ground coordinates was 303 mm/s and mean relative slip was 153 mm/s. The stock floor result was 44 mm/s after the impulse versus 73 mm/s before it.

Contacts are grouped by foot and surface, weighted by vertical force. A moving stance needs an upright actor traveling above 0.25 m/s and support of at least 15% of body weight. Percentiles of net drift use contiguous intervals lasting at least 50 ms. The integrated slip vector permits forward and backward movements to cancel. The accumulated path length is reported separately. Pressure is a horizontal contact force from other articulated actors totaling at least 10% of body weight in the past 80 ms. A stance counts as pressured if at least one quarter of its samples meet the threshold.

| Floor load on a moving foot | Mean slip | p95 speed | At friction limit |
| --- | ---: | ---: | ---: |
| Under 15% of body weight | 129 mm/s | 366 mm/s | 71.3% |
| 15% to 40% | 85 mm/s | 317 mm/s | 27.4% |
| 40% to 90% | 29 mm/s | 74 mm/s | 3.3% |
| 90% and above | 51 mm/s | 184 mm/s | 2.2% |

Speed statistics and limit shares are weighted by vertical impulse. The stock floor uses a three-dimensional pyramidal contact, sliding friction coefficient 1.0 and a 10 ms reference time. Only 3.0% of loaded moving floor impulse was at the friction limit, rising to 7.7% under pressure. Weak toe-off and scuffing contacts account for many high speeds.

## One-seed comparisons

| Variant | Median stance duration | Median drift | p95 drift | p95 with pressure |
| --- | ---: | ---: | ---: | ---: |
| [Stock](physical-original-baseline-8-65.json) | 430 ms | 5.42 mm | 11.09 mm | 14.84 mm |
| [Shoe friction 1.35](physical-original-grip-8-65.json) | 375 ms | 4.64 mm | 12.34 mm | 16.17 mm |
| [Higher shoe impedance](physical-original-sole-8-65.json) | 255 ms | 2.28 mm | 6.61 mm | 7.19 mm |
| [Moderate shoe impedance](physical-original-mild-8-65.json) | 345 ms | 3.21 mm | 8.53 mm | 9.99 mm |
| [Moderate impedance on floor pairs only](physical-original-floor-8-65.json) | 300 ms | 3.07 mm | 8.61 mm | 9.75 mm |
| [Two no-slip iterations](physical-original-noslip-8-65.json) | 370 ms | 2.25 mm | 9.30 mm | 12.08 mm |
| [Elliptic cone, impedance ratio 4](physical-original-elliptic-8-65.json) | 425 ms | 1.83 mm | 5.82 mm | 7.75 mm |

These runs share the start, then diverge in collisions, falls and stance lengths. Stiffening the shoes shortened stances and raised p95 instantaneous slip. The elliptic cone preserved stance duration and reduced drift, but affects every contact in the world. In these sequential runs, the elliptic solver and no-slip iterations cost about 4.0 and 4.9 ms of CPU per 20 ms control tick, compared with 3.5 ms for stock. This measures the physics step only. Treat timings as indicative.

## Narrow exception for the crawler's back

The crawler's pelvis, abdomen and chest have priority 1 and friction 0.35 for sliding across the floor. The same priority makes those surfaces unusually slippery for anyone stepping on them. Across the 57 supported, moving foot samples on that torso, the stock interaction was at the friction limit for 96.9% of the vertical impulse.

The [optional helper](../../web/src/crawlerTraction.ts) supplies explicit shoe and crawler contact pairs to the merged Pack. It changes no existing geometry, floor contact, player contact or limb property. With 22 biped rigs, four sole capsules each and three crawler surfaces it supplies 264 pairs. Use `withCrawlerTraction(members)` on the transient crowd Pack input only. A coefficient of zero returns the original members without new pairs.

| Crawler coefficient | Mean slip on identical input states | Mean slip in independent 65 s chase | Loaded crawler time in independent chase |
| --- | ---: | ---: | ---: |
| [0.35](physical-original-crawler35-8-65.json) | 488 mm/s | 488 mm/s | 0.285 s |
| 0.60 | 288 mm/s | — | — |
| [0.80](physical-original-crawler80-8-65.json) | 233 mm/s | 116 mm/s | 0.585 s |
| [1.00](physical-original-crawler-8-65.json) | 210 mm/s | 109 mm/s | 0.885 s |

The matched test saves the full integration state including the warm start before each solve. It restores motor parameters, controls and solver flags and re-solves contacts against the same material points. Replaying at the original friction produced identical joint positions. Increasing friction to 0.8 cut immediate slip by 52% on the original loaded samples. Later actor paths differ in the independent runs. The 0.8 value captures most of the improvement without making the crawler as grippy as the floor.

| Replayed 65 s run | Moving crawler samples | Stock slip | Slip with 0.8 | Added CPU per 5 ms solve |
| --- | ---: | ---: | ---: | ---: |
| [Seed 7](physical-original-baseline-7-65.json) | 0 | — | — | 9.13 µs |
| [Seed 8](physical-original-baseline-8-65.json) | 57 | 488 mm/s | 233 mm/s | 9.35 µs |
| [Seed 9](physical-original-baseline-9-65.json) | 28 | 381 mm/s | 227 mm/s | 5.38 µs |

The paired timing test alternates solve order, discards warm-up, and times the native solver on 1,414 identical starting states per seed. The 4,242 paired measurements imply 0.032 ms extra CPU per 50 Hz tick on this machine, about 0.8% of native solver time. Only two of three runs included loaded shoe contact on the crawler. Consecutive samples in each encounter are correlated. This supports the narrow contact change, with limited evidence on its frequency.

## Reproduction

From the web directory and using the archived TypeScript worker, run the following. The replay checks that all original geometry friction, priority, dimension, solver parameters, geometry transforms and collision masks match. The new pair references are limited to torso and shoe geometry. The paired timing path checks every repeated stock solve against the original joint coordinates.

```sh
node --no-wasm-tier-up tests/articulated-traction.mjs 65 baseline 8 --snapshot --matched --paired-time --write
node --no-wasm-tier-up tests/articulated-traction.mjs 65 crawler35 8 --snapshot --write
node --no-wasm-tier-up tests/articulated-traction.mjs 65 crawler80 8 --snapshot --write
node --no-wasm-tier-up tests/articulated-traction.mjs 65 crawler 8 --snapshot --write
```

Use the first command with seed 7 or 9 to repeat the other paired comparisons. The remaining one-seed modes are `grip`, `sole`, `mild`, `floor`, `noslip` and `elliptic`. All recordings are numeric summaries. The test never opens or modifies the active browser.
