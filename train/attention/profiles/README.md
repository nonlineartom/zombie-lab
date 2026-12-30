# Five ways to respond to a disturbance

These are experimental crowd models. The browser loads none of these weights
by default. Each walker retains a separate pursuit role.

[Results](#what-changed-in-the-crowd) · [Integration](#try-the-controller) · [Validation](#validation-plan) · [Reproduce](#reproduce-the-comparison) · [District](#transfer-to-the-whole-district) · [40-second follow-up](#how-long-a-diversion-lasts)

[Download the offline replay](https://github.com/nonlineartom/zombie-lab/raw/refs/heads/research/crowd-attention/evidence/hunt/attention/profiles/Five_profiles.html)
and open it in a modern browser. On start **92002**, compare **Only
Instigators hear** (12 of 48 diverted) with **Instigators muted** (4 of 48).
In **One moving trail**, select any individual and rotate the profiles.
The grey dot shows where the same walker was in silence. The six starts
are consecutive from 92001, cycling the three fits. The replay begins
paused at the measurement. No simulation or network access is needed.

Rebuild with `node train/attention/profiles/replay.mjs`. Append `--verify`
to compare against the archived file. The [generator](replay.mjs) embeds
120 recordings in the [offline viewer](replay.html).

## Rebuild the networks

Run from the repository root. The recorded fits used Python 3.12, PyTorch
2.16.0 on two CPU threads on the M6 Mac mini and Node 26 for verification.

```sh
python train/attention/profiles/memory.py scratch/profiles
python train/attention/profiles/fit.py scratch/profiles
node train/attention/profiles/weights.mjs scratch/profiles
node train/attention/profiles/weights.mjs
```

The three seeds are 661, 947 and 1511. Each [checkpoint](../../../evidence/hunt/attention/profiles)
contains both sets of weights, feature order, synthetic holdout errors and
PyTorch examples for [TypeScript parity](../../../web/src/attentionModel.ts).

[Memory training](memory.py) generates 560,000 forty-step sound histories per
fit. A 12-unit GRU sees pulses, level, motion between readings, turn consistency
and explicit negative inspections. It estimates credibility, novelty, recency,
rejection and coherent motion. Movement is more common among worthwhile
sources (76%) than false ones (14%). Both can move, vanish or stay still.
Only inspected false sources give explicit negative feedback in training.

[Value training](fit.py) draws ten contexts from each of 384,000 fresh histories
per fit. A shared 17 → 40 → 24 → 10 network estimates the payoff of changing
focus and the value of signalling a direction. Each personality gets both
estimates in the same circumstances. The objective includes a sampled
source lifetime, travel delay, opportunity cost of abandoning sight,
novelty, peer interest and independent corroboration. These are designed
preferences and synthetic outcomes. No observed human reactions or game
telemetry were used. The sensor model never receives the real source class,
the true position of an unseen target, a world clock or a named cue type.

## Try the controller

Attach to a reduced district crowd with local sensing enabled. Pass a parsed
checkpoint to the [entry point](../../../web/src/crowdAttention.ts). The
[trial](trial.mjs) shows a complete example using the real solver.

```ts
const attention = attachAttention(flow, checkpoint, seed, {
  mix: 'balanced', signals: 'call', variation: 0.15
})
// Send one observation at its event time. Reuse its key for later readings.
attention.emit({key: 1, x: 4, y: 8, level: 0.9, radius: 24})
flow.step(0.05, targetX, targetY)
```

- A balanced draw shuffles one of each profile per five persistent identities.
  A named profile or five nonnegative weights change the mix. The weights
  follow the order Obsessive, Impulsive, Social, Suspicious, Instigator.
  `attention.assign(id, 'social')` edits one persistent id. Omit the profile
  to restore its draw. A deterministic secondary preference contributes up
  to 15% by default. Set `variation: 0` for pure heads. Existing pursuit roles,
  locomotion and solver randomness are independent.
- Supply a positive 31-bit track key, metres and a level in (0, 1].
  `emit` is a synthetic sensor. Level falls linearly to zero at the radius.
  Blocked paths retain 32% and levels below 0.12 are inaudible. Each
  listener localises with its own seeded error. Pass an optional
  `(id, slot) => boolean` audience or bypass that sensor with
  `attention.hear(slot, {key, x, y, level})` for an existing local estimate.
- An optional positive `origin` identifies an independent sensor. Two fresh
  tracks must be within 1.5 m and come from different known origins to
  support each other. Repeats, aliases from one sensor and peer interest
  cannot qualify. Only use `attention.reject(slot, key)` for a locally
  confirmed empty site. A simulated inspection is an explicit input.
- Each walker holds three tracks, coalescing readings of one key between
  5 Hz decisions. Stale slots are displaced first. A gap over 2.4 seconds
  frees that memory. A replaced body inherits its own profile and starts
  with cleared observations. Articulated bodies have no attention state.
- `attention.focus[slot]` is 0 for the original steering, a positive local
  key for a direct observation or −1 for a peer turn. The largest positive
  learned advantage wins. No alternate focus means the existing district
  behaviour runs. Neither sight memory nor the normal close reflex changes.
- A directional call is a synthetic communication channel with learned
  intensity and a 30° sector. It carries no world position or track id.
  Unobstructed neighbours within 3 m see earlier decisions. They can follow
  a local maximum on a 6 m bearing. Only direct investigators signal.
  `signals: 'body'` substitutes the caller’s facing for the sector and keeps
  the learned intensity. `signals: 'off'` suppresses the new channel.
  Set `attention.muted[slot] = 1` to silence just one caller.

Run `node train/attention/profiles/check.mjs` to check the export, identities,
history, blocked signals, sight isolation, deterministic replay and silence.

## Validation plan

The first fit at [c06f072](https://github.com/nonlineartom/zombie-lab/commit/c06f072a53716186e0e72409873e0f71c649c70f)
produced nearly uniform first responses in eight pilot starts. A wider
urgency range, a lower novelty payoff and a higher cost of abandoning an
ongoing choice gave more varied commitments. Development used starts
6510–6517 and 6600–6611. Freeze all three fits before comparing them on
starts 92001–92128. Score the same 48 bodies with silence, moving, fixed
and shuffled cues, weaker sound, two sources, lost credibility, competing
tracks, selective hearing, muted callers, a nearer target and a crossing
target. Rotate profiles through every body on the moving track. Resample
whole starts with all bodies, rotations and fits together.

Measure physical diversion against a matching silent run. A walker must be
at least 1 m closer to the sound endpoint **and** 0.5 m farther from the
original target at 6.4 s. Sustained interest requires six consecutive 5 Hz
observations of the same alternate focus. Test each direction in a split
separately, also requiring 0.75 m of lateral change on that side. Keep
decisions, displacements, hearing and later recovery separate.

Check transfer to 1,000 and 6,000 reduced walkers with district obstacles.
Time the complete headless simulation including sensing and motion. Do not
infer browser frame rates or articulated performance from those runs.

## What changed in the crowd

The [frozen controller](https://github.com/nonlineartom/zombie-lab/commit/ce5cfd06c98f30ddab25441bb99efa8a733cc763)
was evaluated on 128 fresh starts, the same starts for all three fits.
Each of 10,368 runs lasted 12 seconds in the reduced district solver.
In the open formation the 48 walkers begin facing the original target
13 m east of centre. Eleven observations at 0.4 s intervals from 2 to 6 s
trace a moving source 8–10 m across the formation, about 7 m to one side.
The formation, movement path, hearing errors and side vary with the seed.

| Cue | Physically diverted at 6.4 s | Mean extra distance from target at 12 s |
| --- | ---: | ---: |
| Moving trail | 31.0% | 1.01 m |
| Same trail with the new signals off | 17.9% | 0.56 m |
| Same trail at lower level | 20.7% | 0.67 m |
| Endpoint repeated | 10.2% | 0.28 m |
| Same positions in scrambled order | 1.5% | 0.05 m |
| Moving trail corroborated by an independent sensor | 44.7% | 1.49 m |
| Moving trail with the target at 8 m | 13.9% | 0.21 m |
| Moving trail with target crossing toward it | 12.6% | 0.12 m |

The moving trail led the repeated point by 20.8 percentage points (paired
95% interval 19.6–22.0). For the moving trail, 29.0% both selected a cue
and met the displacement thresholds. The remaining 2.0% moved enough
through crowd interaction alone. All walkers had dropped the alternate
focus by 12 s in this case. The extra distance measures the detour.

Two equally loud trails on opposite sides sent at least three walkers
toward **each** side in 96.6% of runs (93.8–98.7%). Both groups formed
in the same solver. When the second source began 1.8 s later, 44.7%
of Impulsive walkers considered both, yet only 2.9% met the physical
test for the second side at 8.2 s. A change of attention can be brief.

### Same bodies, different responses

In five rotations of the moving trial, every identity carried each
attention profile once. Its pursuit role and starting pose stayed fixed.
All other walkers rotated too, so the results include changes in neighbours.

| Profile | Switched by 2.2 s | Held for at least 1 s | Physically diverted |
| --- | ---: | ---: | ---: |
| Obsessive | 0.0% | 3.4% | 6.2% |
| Impulsive | 74.0% | 86.0% | 46.1% |
| Social | 10.5% | 89.4% | 46.7% |
| Suspicious | 0.0% | 0.8% | 5.2% |
| Instigator | 50.5% | 94.9% | 51.4% |

The Impulsive first response ranged from 73.4% to 75.0% across the four
pursuit roles. The Obsessive first response was zero for all four.
For Suspicious walkers, two tracks from one sensor produced 1.1%
sustained turns. Declaring a genuinely independent origin for the second
reading raised this to 75.4%. The simulation supplies that provenance.
The model cannot establish independence from raw audio.

### Who hears whom

Only the 9 or 10 Instigators heard each pulse in this test.
The other walkers received no acoustic position. With directional calls,
8.8% of all nonlisteners diverted. With the same callers muted, 1.2%
did (difference 7.6 percentage points, 6.8–8.4). Using the caller’s
body facing reduced the rate to 4.5%. Scrambling the trail left a small
0.3 percentage point effect of calls on nonlisteners.

Among Social walkers in this test, 28.4% diverted with the calls, 1.1%
with muted callers and 1.0% when the same listeners were assigned
Impulsive profiles instead. Only the muted comparison isolates transmission.
The reassignment also changes how the original listeners move.

When a repeated point was explicitly reported empty to each walker at 3.6 s,
the share of decisions still following it during 4.4–6.4 s dropped from
7.1% to zero. After three seconds of silence the same key could elicit
interest again. This is a controlled test of negative observations and
bounded memory. An external sensor must supply the inspection.

[Summary, role breakdown and paired intervals](../../../evidence/hunt/attention/profiles/summary.json)
· [Per-start numerators and denominators](../../../evidence/hunt/attention/profiles/pairs.csv)

The intervals use 10,000 paired bootstrap resamples of whole starts,
conditional on the trained models and synthetic cue environment. They
describe these starts. They do not measure uncertainty in the training
prior. The earlier [48-walker study](../README.md) uses different hearing,
objectives and starts. Its headline percentage is not a matched baseline.

### Reproduce the comparison

```sh
for fit in 661 947 1511
do
  node train/attention/profiles/study.mjs "$fit" scratch/profiles/held
done
python train/attention/profiles/report.py scratch/profiles/held scratch/profiles/report
cmp scratch/profiles/report/summary.json evidence/hunt/attention/profiles/summary.json
cmp scratch/profiles/report/pairs.csv evidence/hunt/attention/profiles/pairs.csv
```

The report used NumPy 2.5.5. The [study](study.mjs) records full per-start
group totals locally. The [report](report.py) exports compact paired data.
Columns ending in `.sum` and `.n` give each interval metric's numerator
and denominator. For a difference, subtract the ratios of the two totals.

## Transfer to the whole district

[Timing and counts](../../../evidence/hunt/attention/profiles/district.json) cover
108 complete 12 s runs. Use the standard patch spawn, all eight district
obstacles and a stationary reference at the centre. A trail starts at
(4, 4) m and runs east to (14, 4) m with radius 26 m. A second trail,
when present, reflects it through the centre. A 500 m radius stress test
delivers both trails to everyone. At 6.4 s the distance test uses the
endpoint with the larger gain. Silent and disabled runs match exactly at
the three checkpoints.

| Walkers | Trails | Heard at least once | Chose a turn | Physically diverted | Mean change in distance at 12 s | Step p50 / p95 |
| ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 1,000 | Disabled | 0 | 0 | 0 | 0 m | 0.88 / 0.95 ms |
| 1,000 | Attached, silent | 0 | 0 | 0 | 0 m | 0.88 / 0.93 ms |
| 1,000 | One | 340 | 214 | 14 | 0.00 m | 1.10 / 1.16 ms |
| 1,000 | Two | 529 | 379 | 22 | −0.10 m | 1.30 / 1.41 ms |
| 1,000 | Two everywhere | 1,000 | 874 | 28 | −1.05 m | 2.26 / 2.43 ms |
| 6,000 | Disabled | 0 | 0 | 0 | 0 m | 5.75 / 5.91 ms |
| 6,000 | Attached, silent | 0 | 0 | 0 | 0 m | 5.82 / 6.08 ms |
| 6,000 | One | 528 | 324 | 13 | −0.01 m | 6.19 / 6.38 ms |
| 6,000 | Two | 834 | 580 | 31 | −0.05 m | 6.50 / 6.72 ms |
| 6,000 | Two everywhere | 6,000 | 5,554 | 33 | −3.00 m | 14.33 / 15.05 ms |

Only about 266 of 6,000 walkers had direct sight at 2 s. A central signal
could divert some of them and simultaneously **bring the wider district
closer**. The stress test demonstrates the cost of broadcasting everywhere.
A high response count alone makes a misleading optimisation objective.

Counts are means rounded to walkers. The one and two local trails each
use six starts × three fits. Disabled, quiet and stress arms each use six
starts, rotating fits where needed. Times average the per-run percentiles
of 88 active 50 ms steps, including pulse delivery, on one Node 26.10
process on the Apple M6. Machine load affects timing. No rendering or
articulated simulation is included.

```sh
node train/attention/profiles/district.mjs scratch/profiles/district
```

## How long a diversion lasts

A second test ran 6,048 matched crowds for 40 seconds. Starts 73001–73096
are separate from the earlier comparison. Each start used all three fits,
seven sound conditions and three sight conditions. The original sighting
starts 13 m east of the formation. It either stays there or moves 9.6 m
across the formation from 4 to 10 s, away from the sound side. The third
condition repeats exactly that crossing behind a screen. Each comparison
uses its own silent run with the same geometry and original motion.

| Signal | Observations | What happens after 6 s |
| --- | ---: | --- |
| Short burst | 11 | No more sound |
| Repeated endpoint | 31 | The last point repeats every 0.4 s |
| Continuing trail | 31 | The source keeps moving another 16–20 m |
| Handoffs | 31 | Same path as the continuing trail with fresh track keys at 6.4 and 10.4 s |
| Stretched burst | 11 | Same eleven locations as the short burst spaced over 12 s |
| Spaced trail | 11 | Same long path over 12 s with 1.2 s between observations |

All cues begin at 2 s and stop by 14 s. The first four arms are identical
through the 6.4 s checkpoint. Reassigning keys tests an association
assumption. It does not change level or geometry. The 1.2 s interval is
longer than the nominal pulse periods seen in training. The extended
sequences also exceed the eight-second GRU training horizon.

The table shows **extra metres per walker from the original stimulus
relative to silence**. At 16.8 s no walker still selected a disturbance
in any condition. The remaining gap measures the effect of where walkers
had moved and what they could sense after the trail ended.

| Signal | Stationary at 16.8 s | Stationary at 40 s | Crossing at 40 s | Screened crossing at 40 s |
| --- | ---: | ---: | ---: | ---: |
| Short burst | 0.49 | 0.02 | 0.08 | 0.36 |
| Repeated endpoint | 3.06 | 0.12 | 0.71 | 2.28 |
| Continuing trail | 5.81 | 0.46 | 1.27 | 4.85 |
| Handoffs | 5.65 | 0.44 | 1.25 | 4.33 |
| Spaced trail | 1.64 | 0.14 | 0.50 | 1.70 |
| Stretched burst | 0.59 | 0.02 | 0.25 | 0.76 |

With the screened crossing, **38.8%** of the walkers were within 5 m at
40 s after a continuing trail. In matched silence it was **83.6%**. The
difference was −44.9 percentage points (paired 95% interval −46.5 to
−43.4). The extra distance of 4.85 m (4.37–5.39) outlasted the last pulse
by 26 seconds. On the same crossing without the screen the gap was 1.27 m.
The screen changes both sight and routing, and can muffle sound. These
measurements do not isolate any one of those mechanisms.

A continuing trail beat repeating the endpoint by 2.57 m at 40 s in the
screened case (2.17–3.02). Changing track keys partway through the same
motion reduced the gap by 0.52 m (0.26–0.81). Keeping a consistent track
helps here. With a stationary, visible stimulus, most of the effect
wore off by 40 s. The results give no evidence of permanent redirection.

Spacing the same eleven locations over 12 s instead of 4 s traded
immediate impact for a later detour. In the screened crossing the extra
distance at 6.4 s fell from 0.94 m to 0.19 m. At 16.8 s it rose from
1.39 m to 3.12 m. By 40 s the advantage of stretching that sequence
was only 0.41 m (0.35–0.46). Slower timing also changes the apparent
speed of the source. With uninterrupted sight and a stationary stimulus
the difference at 40 s was indistinguishable from zero.

[Time series and paired intervals](../../../evidence/hunt/attention/profiles/duration.json)
· [Per-start contrasts](../../../evidence/hunt/attention/profiles/duration.csv)

`seen`, `active` and `memory` give the fractions with direct sight, a
non-default focus and nonzero visual confidence. `meanRange` and
`extraMetres` are metres per walker. `twoBehind` and `fiveBehind` give
the fractions at least 2 or 5 m farther from the original stimulus than
in silence. `withinFive` is the fraction within 5 m of it. `withinDelta`
subtracts the matched silent fraction. Interval entries are mean, lower
and upper bounds from 10,000 paired start resamples.

```sh
for fit in 661 947 1511
do
  node train/attention/profiles/duration.mjs scratch/profiles/duration "$fit"
done
python train/attention/profiles/duration.py scratch/profiles/duration scratch/profiles/report
```
