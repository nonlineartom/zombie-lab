# What a walker can perceive

[SwarmFlock](../../web/src/swarmFlock.ts) supplies noisy local observations to the learned group policy. It controls neither motion nor collision response.

* A walker can detect the player at 18–23 m depending on its sensitivity, within about 108° of its heading in either direction. It can pick up close movement behind it within 3 m. A segment hitting a hard obstacle blocks both kinds of observation. This conservative 2D model treats the low barriers as opaque and ignores occlusion by other walkers.
* The sighting has a slowly changing position error of up to 2.6% of range per axis. Consecutive direct observations produce a smoothed velocity estimate, limited to 4 m/s.
* Only standing peers within 3 m with a clear line between them can pass on a report. They can share the observation from their **previous** decision. Repetition preserves its original time and costs confidence at every hop. A report expires at the first sample 6 s or more after detection. Falling or changing to another walker immediately clears memory.
* When the trail goes cold, a walker uses a local search heading. A seeded random field, its own preferences and observed motion of neighbours give it a direction to explore. A group can turn together, disperse at a wall or drift apart. Independent local pressure estimates reflect available space and closing velocity. Nearby walkers react to one another's pressure gradients.
* A staggered pass refreshes each decision every 0.2 s. The first pass fills every observation. The local grid is rebuilt on each simulation tick using 3 m cells. The module allocates its working arrays at construction.

## Checks

Run `node --no-wasm-tier-up tests/swarm-flock.mjs --bench` from `web`. It covers blocked perception, observing two different hidden player trajectories with identical results, delayed relay, loops losing their signal, noisy velocity estimates, handoffs, pressure and reproducibility.

A separate integration test put 64 active reduced walkers behind a wall and compared two different player trajectories on the other side. Their goals, positions and orientations matched exactly on every tick for 4.8 s.

The table isolates information flow. The test freezes 5,977 walkers at the district's randomized starting positions and headings for seed 7. The simulated target moves in a 1 m radius circle. Each row counts the most recent direct reports and all walkers above 0.05 confidence, including those direct reports.

| Seconds from first observation | Direct | Aware |
| ---: | ---: | ---: |
| 0 | 438 | 438 |
| 0.5 | 434 | 1,471 |
| 1 | 438 | 2,280 |
| 2 | 429 | 4,289 |
| 3 | 439 | 5,770 |
| 4 | 436 | 5,872 |

In nine separate starting layouts, after 40 ticks, 82.5–86.4% of pairs within 2.24 m agreed on their preferred side of approach. The range was 49.4–51.4% for pairs at least 20 m apart. The mean dot product of search headings was 0.66–0.72 locally and within 0.013 of zero for distant pairs. Each layout uses the first 240 walkers as anchors and compares each with higher-indexed peers. These measurements concern the sensory inputs. The learned policy and available routes decide whether those preferences turn into movement.

On this Mac the isolated warm sensing pass at 50 Hz averaged 0.50 ms per tick with a 95th percentile of 0.68 ms over 1,000 samples. This omits routing, the neural network, contacts, the initial observation pass and rendering.

## Late crowd cost

The live district updates the reduced crowd at 30 Hz. A second benchmark ran the original linked lists and the packed implementation side by side on the same inputs from the live chase, alternating their execution order. Timings include only sensing. Each cell stores its positions contiguously in descending actor order. A range check collects candidates before reading their other state. The extra scratch space at 5,977 walkers is about 93 KiB.

| Chase | Sampled updates | Mean before | Mean packed | 95th percentile before | 95th percentile packed |
| --- | ---: | ---: | ---: | ---: | ---: |
| Seed 7, 6,000 walkers, 2–60 s | 1,740 | 1.730 ms | 1.162 ms | 2.321 ms | 1.567 ms |
| Seed 7, 6,000 walkers, 50–60 s | 300 | 2.026 ms | 1.336 ms | 2.464 ms | 1.672 ms |
| Seed 19, 1,000 walkers, 2–12 s | 300 | 0.152 ms | 0.126 ms | 0.232 ms | 0.173 ms |
| Seed 81, 1,000 walkers, 2–12 s | 300 | 0.153 ms | 0.121 ms | 0.233 ms | 0.163 ms |

All sensory outputs and persistent memory matched byte for byte on all 2,520 updates, including the warmup. The regression test also checks the cell order, complete exclusion of floored walkers and reinsertion on recovery. The 34% reduction during the last ten seconds applies to sensing alone.
