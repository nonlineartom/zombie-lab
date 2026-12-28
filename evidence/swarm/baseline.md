# District movement test

Run from `web`. The [test](../../web/tests/swarm-behaviour.mjs) needs the project gait, fall and [held-out motion traces](../travel/actors-holdout.json).

```sh
SWARM_CAPSULES=1 node --no-wasm-tier-up tests/swarm-behaviour.mjs all 6000 30 2051,3204,4417
```

Each trial has 5,989 simulated crowd walkers, 11 recorded articulated tracks and the recorded player. The eight district obstacles, 30 Hz timestep, walking policy, contacts and spawn locations are shared. Every recording lasts 30 seconds. This isolates the crowd’s response to identical player movement. It cannot show whether a live player would escape or how many frames the renderer would sustain.

* **Base** uses the original shared field and faces the crowd roughly toward the player at spawn.
* **Neutral** uses local perception, random initial headings, social signals and traffic-aware pathfinding. The network weights are zero. Its neutral actions still produce some interception and social steering.
* **Swarm** enables the exported weights on that same system. Compare with Neutral to isolate the contribution of the learned decisions. The test rotates run order by seed.

A separate visibility check gives two groups of 22 walkers different hidden player paths for four seconds. Their accepted positions and headings must match at every tick behind the wall. Taking away the wall must produce a difference.

## Reading the numbers

* A motion sample covers one whole second. Skip the first two seconds. Use upright walkers with a clear straight path to the player after expanding each wall by that walker’s radius. At 9–45 m, count any displacement of 12 cm or more as moving. Straight means within 15° of the player’s position at the start of that second. Report stalled and outward motion separately. Radial progress includes stalls.
* Same-side pairs start within 2 m of one another, move forward and bear 30–90° to the same side. Groups need at least five connected movers. Each adjacent pair must also have heading cosine at least 0.8. A walker can join a group only once per sample. Group size measures coordinated direction, without proving communication. The late subset uses the second half of each run and reports a separate 9–18 m band inside the shortest sensing range.
* A detour starts with a blocked ray at 6–35 m. Six seconds later the actor must have moved over 80 cm, gained over 35 cm radially and found a clear route to the **original** player point. The actor must still be upright. Moving the player into view cannot score a detour. Far approaches and long barriers can need more than one window.
* Sector coverage counts the share of twelve 30° sectors with an upright walker inside 3.5 m after eight seconds. An entry counts the first time a walker gets within 2.25 m. An entry ahead additionally needs a moving player, over 10 cm of walker displacement in the preceding half second and a forward cosine above 0.35. This describes pressure and position. It does not establish a hit.
* Lead is signed lateral speed toward the side the player actually takes over the following 1.5 s. The scorer evaluates this only at 5–16 m with over 60 cm lateral player travel. A perfect beeline scores zero. Future positions enter only the audit.
* The 10 Hz contact audit measures walls, rigid proxy disks and near-body clearances. Compression of a resting radius is separate. A crossing requires over 65 cm travel, a change to the opposite side of a prone support and over 16 cm shoe lift during one continuous contact. Every tick checks the horizontal drift of settled bodies.
* `SWARM_CAPSULES=1` uses the actual gait stride lengths and samples interpolated pelvis, chest and head capsules at 5 Hz. Count each actor pair once per sampled frame above 4 cm penetration. An extended overlap counts multiple times. This geometry check does not cover arms, clothing, or the eleven recorded bodies. At 1,000 actors Base reproduces the [reference counts](../crush/shipping-fit.jsonl) of 36, 3 and 28. Omitting this option uses approximate stride lengths and can change contact outcomes.
* Timing covers only the crowd step after two seconds of warm-up. All geometry checks and scoring run outside the timer. Node timing depends on concurrent work and excludes articulated simulation, browser communication and rendering.

## First exported network

[Matched nine runs](flock-a-holdout.jsonl) with `flock-a` generation 160, taken before the corner tracking fix. Percentages, rates and per-run counts are equally weighted means across three seeds. The lower table totals events and pair samples across the three runs. These results describe the first export. Rebuilding the weights, sensing, pathfinding or close-range tracking can change them.

| Mean per 30 s run | Base | Neutral | Flock A |
| --- | ---: | ---: | ---: |
| Straight movement | 60.82% | 52.62% | 39.77% |
| Movers in groups of at least five on the same flank | 2.97% | 6.99% | 21.12% |
| Adjacent mover pairs on the same flank | 1.68% | 4.04% | 12.90% |
| Late straight movement at 9–18 m | 45.74% | 38.86% | 20.88% |
| Radial progress on clear approaches | 0.340 m/s | 0.346 m/s | 0.369 m/s |
| Motion toward future player side | 0.005 m/s | 0.037 m/s | 0.094 m/s |
| Successful six-second detour windows | 6.76% | 6.64% | 8.31% |
| Stalled walkers | 10.39% | 9.07% | 8.72% |
| Movers heading away | 0.23% | 0.59% | 1.24% |
| Sector coverage | 87.03% | 86.63% | 88.83% |
| Distinct walkers entering 2.25 m | 113 | 108.3 | 107 |
| First entries ahead of the moving player | 60.7 | 62.3 | 61.7 |
| Mean crowd step | 4.50 ms | 5.52 ms | 5.74 ms |
| 95th percentile crowd step | 6.28 ms | 7.54 ms | 7.82 ms |

| Total across three seeds | Base | Neutral | Flock A |
| --- | ---: | ---: | ---: |
| Knockdowns | 103 | 88 | 103 |
| Completed crossings of settled bodies | 26 | 17 | 20 |
| Core overlaps deeper than 4 cm | 361 | 268 | 302 |
| Same, both actors upright | 255 | 182 | 269 |
| Core overlaps deeper than 10 cm | 73 | 74 | 30 |

The exported model increased group movement, radial progress and detour completion on all three seeds relative to both controls. It also produced more motion away from the player. Improved directional coverage did not translate into consistently more entries ahead of the player. Reduced crossing counts can reflect changed opportunities as well as actual difficulty. No settled body moved horizontally on any run. No sampled solved proxy overlap exceeded 1 mm. Visible core clipping remains possible even with separated proxy disks.

The test now also compares hidden paths just after the observer loses sight at a corner. The first version still used the target’s exact yaw direction between sight samples. At the 3 m transition, both the facing and gait decision have to respect occlusion.
