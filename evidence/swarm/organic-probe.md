# Can a pack arrive in waves at a stationary player?

**An advance group and a later rush appeared on all 12 tested starts with the listener variant.** The same starts with the original pack-a movement yielded zero qualifying returns. The clearest explanation is that scouts reached the target before the rest of the crowd accumulated enough evidence to commit. This is one renewed rush around a stationary target. The experiment did not demonstrate repeated cycles after the target was surrounded.

The [isolated source and replay harness](organic-probe.tar.gz) include `src/listeners.ts` and `src/compact.ts` as alternative implementations of the snapshot's SwarmWaves class. The [63 per-seed records](organic-probe.jsonl) include complete one-second entry counts. No game files were changed for the probe.

## Nine matched seeds

| Condition | Return at 4 m | First arrivals, 5–55 s | Peak in 2 s | First arrivals, 30–55 s | Later peak in 2 s | Sprinting walkers | First arrivals at 10 m |
|---|---:|---:|---:|---:|---:|---:|---:|
| Original pack-a | 2/9 | 101 | 18.4 | 4.1 | 1.7 | 72.4 | 539 |
| Compact layout, original responses | 0/9 | 105.7 | 23.3 | 3.0 | 1.7 | 73.0 | 537 |
| Compact, cautious approach | 9/9 | 102.2 | 17.9 | 62.4 | 17.8 | 45.8 | 346 |
| Strong response to local movement | 7/9 | 104.9 | 15.9 | 37.3 | 12.0 | 73.4 | 423 |
| **Listeners** | **9/9** | **104.1** | **17.7** | **60.1** | **17.0** | **69.1** | **376** |

Seeds 7, 19, 81, 121, 171, 221, 353, 521 and 701. Counts are seed means. The first six also ran with the original placement and zero secondary weights (1/6 returns) and with the cautious response on original starts (6/6). Reset fingerprints matched within the original and compact layout families. The latter changed patch sampling and temperament dispersion.

At 4 m the listener variant averaged a **2.90 s qualifying gap** followed by a peak of 10.9 in 2 s. Compact averaged 3.59 s followed by 14.3. Seed 7 was unusually clear with listeners, at 5.43 s followed by 24. Seed 81 showed a shorter 1.60 s pause followed by eight. At 6 and 10 m, listeners delivered qualifying returns in 8/9 and 9/9 runs.

The first nine seeds informed several design iterations. Three further seeds, 877, 919 and 997, checked listeners against the same new starting positions with original movement. Listeners gave 3/3 qualifying returns at 4 m with gaps of 2.63, 3.70 and 3.73 s. Original movement gave 0/3. Mean sprinting walkers were 69.7 in each condition. At 30–55 s there were 65.3 versus 2.7 first arrivals.

## What changed

The compact layout uses small, spaced, curved clusters. Only the two existing rigs with sprint support can be scouts. A separate random stream increases running aptitude while preserving starting coordinates. Existing pack-a outputs still influence motion. The new choice to commit uses local sight, remembered reports, footsteps and nearby movement, with separate activation and disengagement thresholds. Isolated scouts can investigate loud movement in open space. Other walkers keep searching weak cues. No release time, assigned route, group leader or new player position input is used.

In an isolated sensor check, a walker with fixed temperament needed 23.4 s of continuous direct evidence, 7.8 s when nearby walkers were moving the same way, or 13.2 s of strong footstep evidence with nearby movement. A scout responded to sight on the first 0.2 s decision. No evidence, or alternating 5 s of sight and 20 s without, never triggered commitment over 300 s. Long hesitation in clear sight is a visible design risk.

At 20 s there were 17.7 walkers within 4 m with listeners versus 83.3 for original pack-a. By 55 s the counts were 102.6 and 99.2. The later rush partly reflects unused space during the slower opening. The 10 m gate lost 30% of its first arrivals. The share crossing in nearby trios rose from 52.4% to 60.0% at 10 m, but fell from 41.6% to 28.7% at 4 m. The cautious variant gives particularly distinct gaps, while the listener variant retains nearly the original number of sprinting walkers.

## Measurement

- These runs use 6,000 reduced walkers at 30 Hz for 55 s in a 148 m lot, stationary player at the origin, regular barriers, contacts, gait and knockdowns. There are no replacement slots, moving near disks, removals or new spawns. This differs from a rendered 23-physical plus 5,977-reduced run. Pack-a uses the 189 values saved at generation 80.
- Each walker counts once at each gate when first inside without knockdown. Starting insiders are excluded. A return requires at least five previous arrivals, a gap of at least 1.5 s between crossings, then five or more arrivals in a two-second window within the next eight seconds. Report the longest such gap and the strongest following window. Terminal silence cannot qualify. A second measure using fixed bins found a two-second interval with ≤1 arrival after the first five followed later by ≥5 in two seconds for 8/9 listener runs, 9/9 compact and 0/9 original.
- Sprint counts require a sprint blend over 0.5, speed at least 1.35 m/s and inward component at least 1 m/s at a one-second sample 4–35 m from the player. A trio here requires all pairs to start within 3 m and cross within 2 s and 30°. Unlike the moving-pilot test, many first crossings occur before 10 s, so no 10 s checkpoint is used.
- Extract the archive into an isolated directory. With Node 26, use `node --no-wasm-tier-up bench.mjs listeners 7,19,81` or `node reaction.mjs listeners`. Run `node summarize.mjs organic-probe.jsonl 7,19,81,121,171,221,353,521,701` for the main table and `node summarize.mjs organic-probe.jsonl 877,919,997` for the independent checks.
