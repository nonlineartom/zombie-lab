# Does Flock A react to the scene?

The learned outputs do more than raise walking speed. **With the pace output fixed, almost all the change in coordinated flanking remained.** Replacing the four steering outputs with constants gave a much weaker response to the player's direction. These tests do not establish more successful attacks.

## What was held fixed

The [diagnostic](../../web/tests/swarm-decisions.mjs) loads [Flock A generation 160](flock-a.json) explicitly. It runs the [same six-thousand-actor benchmark](baseline.md) on traces 2051, 3204 and 4417 with the measured stride lengths. Each of the 5,989 crowd walkers still runs its own sensors, steering, traffic routing, walking policy and contacts. Eleven near tracks and the player path are recorded inputs. The full-model motion, coordination, pressure and contact summaries reproduce the [post-fix comparison](flock-a-fixed.jsonl).

Each control replaces selected raw network outputs with their measured means on the **other two traces**, before sign mirroring, smoothing, the sight and distance gates, and conversion to movement. For example, the raw pace constant varied between 0.903 and 0.905. A constant output still lets the rest of the simulation react to moving targets, obstacles and neighbours. All runs start from the same positions and headings for each seed. No intervention changes a position or assigns a walker a route.

## Behaviour on the same three traces

| Active outputs | Straight | Grouped | Radial m/s | Future side m/s | Coverage | Entries | Ahead |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| All five | 39.72% | 21.26% | 0.369 | 0.0927 | 89.12% | 107.7 | 62.7 |
| Four steering outputs only | 39.79% | 21.00% | 0.368 | 0.0900 | 87.65% | 112.0 | 67.3 |
| Only lateral steering | 40.24% | 20.43% | 0.369 | 0.0785 | 87.50% | 111.0 | 67.0 |
| All five at their means | 45.67% | 14.48% | 0.371 | 0.0468 | 86.64% | 112.3 | 61.0 |

Allowing lateral steering alone to adapt retained most of the difference in grouping, with a smaller gain in motion toward the player's future side. The other four outputs still set nonzero defaults. The new learned policy improves on strong biases already present in its own mean action. The [zero-output control](flock-a-fixed.jsonl) with the same sensing and navigation reached 7.08% grouping, compared with 14.48% using mean actions.

Values are equally weighted means across three 30-second runs. Straight counts moving samples within 15° of the current player. Grouped requires at least five connected same-side movers. Future side measures lateral movement toward the side the player takes over the following 1.5 s. The scorer alone sees the future. Entries count distinct walkers coming within 2.25 m. An entry ahead also requires motion and an approach into the player's forward sector.

The full policy had more coordinated flanking, fewer straight headings, more motion toward the player's future side and greater sector coverage than the all-mean control on **all three traces**. It did not consistently put more walkers in front of the player. Counting one-second samples as independent experiments would overstate the evidence. The independent comparisons are the three paths.

## Which outputs change?

The 2,687,697 actual network evaluations include 21.2% with direct sight, 74.1% with visual memory or relayed information, and 4.8% searching. Raw values are in the controller's local coordinate system and range from −1 to +1.

| Output | Mean | SD | Positive | Direct sight | Memory or relay | Search |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Flank | 0.209 | 0.123 | 94.0% | 0.099 | 0.229 | 0.386 |
| Lead | 0.514 | 0.320 | 90.7% | 0.706 | 0.467 | 0.385 |
| Lateral | −0.273 | 0.362 | 21.1% | 0.001 | −0.396 | 0.424 |
| Social weighting | 0.551 | 0.202 | 97.9% | 0.518 | 0.574 | 0.336 |
| Pace | 0.904 | 0.171 | 99.0% | 0.936 | 0.920 | 0.522 |

The pace signal is strongly biased upward. Its magnitude exceeds 0.95 in 49.8% of samples. Those are raw outputs. A walker at full confidence with room to move maps the average pace action to roughly 1.11 times its gait request. Pressure, reach, contacts and uncertainty still affect speed. Flank and lateral get mirrored by a local side preference. A positive flank output does not imply a common world-space left or right turn. Lead is rescaled to 0–1 and gated by confidence.

For direct sightings with a transverse velocity input above 0.2 in magnitude, the mean lateral action was **+0.178** when the player moved toward the preferred side and **−0.171** in the opposite direction. There were 106,448 and 117,508 decisions respectively. Flipping only this input on an independent copy of the network, while preserving every other input including prior actions, gave the following mean absolute differences.

| Sign reversal in a copied observation | Samples | Flank | Lead | Lateral | Social | Pace |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Player transverse velocity | 9,721 | 0.037 | 0.059 | 0.296 | 0.151 | 0.018 |
| Player radial velocity | 9,603 | 0.066 | 0.072 | 0.198 | 0.074 | 0.011 |
| Neighbour lateral alignment and avoidance | 116,856 | 0.039 | 0.142 | 0.256 | 0.047 | 0.051 |
| Three prior actions | 116,856 | 0.044 | 0.090 | 0.143 | 0.100 | 0.104 |

The probe samples every 23rd decision. Both player probes require direct sight and at least 0.2 magnitude for the affected input. These are sensitivity checks. A modified observation can be physically unlikely, and probe outputs never feed the live simulation.

The network has **no direct wall geometry input**. The visibility graph handles detours and the perception system handles occlusion. Steering can respond indirectly through sensory confidence, local traffic and the motion of nearby walkers. The evidence supports learned coordination inside that system. Autonomous global path planning, explicit teams and improved capture rates remain unproven.

## Contact checks and reproduction

The four rows in the table passed all proxy checks. No settled body drifted and the solved proxy overlap stayed below 1 mm at the sampled instants. This does not mean that every rendered torso cleared its neighbours. The three runs yielded 313, 375, 267 and 379 sampled core overlaps over 4 cm respectively, in table order.

A separate stress test held all four steering outputs fixed while allowing only pace to vary. Seed 3204 breached the rigid proxy limit, reaching **18.54 mm** with 30 pair samples over 1 mm. One pair accounted for all 30 samples. Proxy 929 settled next to 1361 at 27.067 s. Both were grounded and fixed through the remaining 89 ticks. The overlap is between their planar proxies and does not imply visible torso penetration. This run is excluded from the ordinary comparison. The diagnostic preserves that failure, including a nonzero exit status, when called with `--stress`.

Run from `web`.

```sh
node --no-wasm-tier-up tests/swarm-decisions.mjs
```
