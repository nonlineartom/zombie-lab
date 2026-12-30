# Remembering a repeated disturbance

[Download The sixth alarm](https://github.com/nonlineartom/zombie-lab/raw/refs/heads/research/crowd-attention/evidence/hunt/attention/habituation/Repeat_memory.html) · [Same walkers, different histories](#matched-comparisons) · [One caller](#how-much-can-one-voice-change)

Research only. These weights extend the [five attention profiles](../profiles/) with a personal acoustic history. They do not alter the default scene or pursuit roles.

## What changes with repetition

The same sound can lose one group and recruit another. In a controlled stationary test, 17.5% held attention on first exposure and 17.0% after five empty checks. Of the original followers, 61% dropped out. Newcomers took nearly all their places. This is the result with **both** models enabled.

The first model, **recall**, estimates the value of investigating again. The optional **renewal** model estimates whether the sound will recur. For some individuals, familiarity itself is exciting. A Social walker can expect an empty site and still act on a neighbour's call. Neither model changes its weights during a run. What changes is the experience available to each walker.

- [Change the history from the command line](#try-a-different-history) or [attach the networks](#opting-in).
- [Follow the same 48 walkers without resetting](#six-alarms-without-resetting) and [test a different part of the district](#where-the-sound-travels).
- [Read the trial counts and checkpoints](../../../evidence/hunt/attention/habituation/README.md).

## Try a different history

From the repository root on `research/crowd-attention`, run [the paired probe](probe.mjs) with Node 26. It uses archived weights and prints both counts and the ids that changed their response. Each call runs four matched crowds. The first has no prior history, the second has the requested history, the third mutes only persistent callers after the same history and the fourth gives the silent route for measuring detours.

```sh
node train/attention/habituation/probe.mjs --seed 82030 --id 21
node train/attention/habituation/probe.mjs --seed 82030 --id 22
node train/attention/habituation/probe.mjs --history 5 --shape fixed --reports unchecked
node train/attention/habituation/probe.mjs --history 5 --gap 180 --sound similar
node train/attention/habituation/probe.mjs --history 5 --sound novel --json
node train/attention/habituation/probe.mjs --help
```

On 82030, walker 21 is an Instigator that gives up after empty checks. Walker 22 is Social and still takes the detour, but stops holding the choice when persistent callers fall quiet. Both give the sound a similar negative forecast. For a reliable comparison, keep the same seed and fit when changing the history. These matched starts are separate from the uninterrupted replay.

## Fit and verify

Run from the repository root with the training Python environment (PyTorch, CPU) and Node 26.

```sh
python train/attention/habituation/fit.py scratch/recall
node train/attention/habituation/weights.mjs scratch/recall
node train/attention/habituation/weights.mjs
```

The first check reads the new fit. The second reads the [archived checkpoints](../../../evidence/hunt/attention/habituation/) and checks every TypeScript output against PyTorch fixtures. Training used seeds 317, 593 and 883 with 6,500 batches of 640 histories each. Each fit is scored on the same 32,768 held-out synthetic histories. The checkpoint stores the held-out error per output, a constant predictor and a control that swaps histories between listeners.

## What is learned

Each query is compared with up to six previous encounters. A shared network encodes differences in sound, estimated location and elapsed time alongside the listener's own outcome (empty, confirmed or unchecked). It sums those embeddings and estimates the probability that the new source is unrelated, worthwhile or empty. Another head estimates how much to rely on past experience given nearby calls, social affinity and fresh independent support. The actor receives signed adjustments to its investigation margin and call strength.

The simulator supplies the training assumptions. Repeating background is more common than repeating useful evidence. Sources can change during silence, and a local inspection is imperfect. The mean lifetime after a relevant encounter is 48 seconds. A shared excursion carries some value for social listeners. These are choices in the synthetic objective. There is no human behaviour dataset, audio classifier or online weight update. Each individual's sensitivity scales how much the prediction matters. Identifiers, true source correspondence and future outcomes are unavailable to inference.

## Opting in

```ts
import {attachAttention} from './crowdAttention.ts';
import {attachRecall} from './soundMemory.ts';

const a = attachAttention(flow, attentionWeights, seed);
const memory = attachRecall(a, recallWeights, seed);
a.hear(slot, {key: 17, x, y, level: .85, signature: [.23, .74, .31]});
```

Use the real flow clock. Deliver a stable positive track key within a burst. A signature is a normalised triple of tone, roughness and cadence. Omit it when unavailable and the estimate relies more on place and time. The optional synthetic sensor `a.emit` accepts the same triple. Do not encode unique source IDs into the signature.

Call `a.reject(slot, 17)` when this walker has evidence that the site is empty, or `a.confirm(slot, 17)` for a verified find. Leave unchecked encounters alone. Feedback needs a live local track and conflicting outcomes are refused. Repeated pulses keep their original comparison. Overlapping reports with the same signature within 1.2 m share an encounter. Once matched, a second key can keep moving with it. A source qualifies for recall after more than 2.4 s of silence. The model sees up to six past encounters, with an outer storage window of 240 s. Local calls still convey only a bearing and strength. A second-hand turn creates no acoustic record or further call.

Each id has a deterministic sensitivity independent of role and profile. The mixed draw has three equally likely ranges, persistent (0–.055), gradual (.27–.52) and quick (.85–1). These describe how strongly walkers use what they have seen. They are experimental distributions, not extra movement rules. Set `memory.assign(id, value)` to override sensitivity, or omit the value to return to the draw. In the recall-only model zero leaves the original policy in control. Passing `{plasticity: .96}` at attachment applies a common sensitivity. The most recent scores, comparison counts and signed corrections are available as `expected`, `comparisons` and `adjustment` indexed by live track slot.

[The isolation check](check.mjs) gives two listeners different results for the same two sounds at one location. Each chooses the sound that previously paid off for that listener. A third listener receives the same signals without a history and gets no recall adjustment.

A flow reset clears past observations. A new slot owner gets its own history. The detached identity cache holds at most a second cast (minimum 24) in departure order. Configure memory before the first reading. Each caller provides its own estimate, inspection and optional signature.

## Excitement at a familiar sound

A second optional [network](sensitisation.py) learns how likely a related sound is to recur soon. The more recent matching encounters in the generator, the higher the chance of another burst. This prediction is separate from a judgement of whether it will lead to a find. The pair encoder uses only differences in sound, place and time. A second head estimates the benefit of a recurring stimulus from the current level, motion coherence, recency, inspection evidence and nearby calls.

```ts
import {RenewalNet} from './renewalNet.ts';

// Use this form at attachment to enable both models.
const memory = attachRecall(a, recallWeights, seed, {
  renewal: new RenewalNet(renewalWeights),
  excitement: 1,
  joining: 1
});
memory.setMotivation(1, 0); // Keep intrinsic excitement, remove extra reward for joining.
```

The reward for familiarity is a design choice. A skewed random draw concentrates this preference among a few walkers who discount past failures. The extra incentive to join is proportional to an actual aligned call and the listener's social affinity. A walker can therefore expect the site to be empty and still follow its neighbours. `excitement` and `joining` are common multipliers in [0, 1]. Setting both to zero recovers the recall-only controller. With this model attached, zero plasticity alone still permits excitement.

All three renewal fits used 4,800 batches of 640 examples. The same holdout and shuffled-history *procedure* is applied to a separate set of 32,768 histories. The output is an approximation. At full inspection the tested response retained 9.9–10.6% of its initial incentive. The complete controller dropped the direct track within 0.4 s in all 60 induced rejection tests. These stress tests give every walker the report at once, which is deliberately different from local inspection during free movement.

```sh
python train/attention/habituation/sensitisation.py scratch/recall
node train/attention/habituation/check.mjs
node train/attention/habituation/rejection.mjs
```

## Matched comparisons

The [matched trials](matched.mjs) test the same 48 walkers at the same initial poses against the same competing sighting. Histories are supplied before the test. Previous encounters start eight seconds apart and the last one ends four seconds before the query. All walkers get their own local reading. An empty-site report for everyone is a controlled intervention, not a claim that everyone could reach the site. The [continuous trials](loop.mjs) instead require individual proximity and sight.

Each history and test uses a fresh association key. The test sound has 11 pulses spaced 0.4 s apart, at a fixed point or moving towards the same endpoint. A separate silent control starts from the same poses, roles and solver state. Each model variant covers 128 layouts × 3 fit pairs × 2 trajectories × 29 conditions, including silence. This is 22,272 runs per variant. Replaying these conditions for the [identity counts](changes.mjs) does not increase the number of independent samples.

**Held attention** means the same nonzero focus at six consecutive 5 Hz samples, spanning a second. A choice can be a direct track or a peer bearing. **Detour** means at least 1 m closer to the endpoint and 0.5 m farther from the original target than the same walker in silence, 4.4 s after onset. **Both** requires that walker to meet both tests. This filters out some physical displacement by neighbours. It does not establish a motive by itself.

| Test history | Recall only, moving | Both models, moving | Recall only, fixed | Both models, fixed |
| --- | ---: | ---: | ---: | ---: |
| No prior exposure | 54.7% | 54.7% | 17.5% | 17.5% |
| One empty check | 24.5% | 31.9% | 3.4% | 8.8% |
| Five exposures, no checks | 24.3% | 39.2% | 3.4% | 18.3% |
| Five empty checks | 19.4% | 34.7% | 3.1% | 17.0% |
| Five empty checks, similar signature | 19.7% | 35.1% | 3.1% | 17.3% |
| Five empty checks, different signature | 54.7% | 54.7% | 17.5% | 17.5% |
| Five empty checks, 180 s quiet | 54.2% | 54.2% | 16.4% | 16.4% |
| Three empty checks then two finds | 62.9% | 72.4% | 33.7% | 48.6% |

These are held-attention rates. With both models, a familiar moving sound still held 74.8% of persistent walkers, 20.2% of gradual learners and 9.6% of quick learners after five empty checks. Changing only the track keys made no difference to the final positions. Moving the previous sound 14 m away reduced the effect of familiarity on a fixed test sound. A result at a new site depends on the balance of distrust and excitement.

### The same total can hide different followers

For the fixed cue with both models, 3,226 of 18,432 walker observations held attention at first exposure and 3,132 after five empty checks. Only 1,250 appeared in both sets. Of the first followers, 1,976 dropped out (61.3%). A further 1,882 joined, including 1,646 persistent walkers. The result is an exchange of individuals even with very similar overall rates. Observations repeat the same identities across the three fits.

### When a sceptic follows

In the mixed formation with five empty checks and both models, 48.2% of quick learners with a Social profile held the moving sound. Muting only persistent callers reduced that to 3.8%. The paired difference was 44.4 percentage points (95% layout bootstrap interval 39.5 to 49.7). Requiring both a choice and a detour reduced those rates to 18.6% and 1.2%. Everyone could still hear the sound directly.

In a separate stress test, only Instigators were assigned low sensitivity and only those walkers heard the last sound. Among the other Social walkers, 68.9% held a peer bearing and 26.8% also made the detour. Neither occurred with those Instigators muted. A peer bearing carries no acoustic signature, source coordinates or verified outcome. Walkers cannot infer a familiar false alarm from a direction alone.

[Recall measurements](../../../evidence/hunt/attention/habituation/matched.json) · [Both models](../../../evidence/hunt/attention/habituation/matched-both.json) · [Paired identity changes](../../../evidence/hunt/attention/habituation/changes.json)

### How long distrust can last

[The long-history check](soak.mjs) repeats the same locally verified false alarm 100 times, eight seconds apart. Across all three fits the estimate after 100 repetitions was identical to the estimate after six (−0.89 to −0.88). Six verified finds for that sound then brought it to +0.88 to +0.96. Six unrelated sounds instead displaced the old evidence and left the original estimate within 0.001 of zero. This is a controlled network test with unchanged observations. Motion, noise, elapsed time and ongoing calls can still change an individual's decisions in a running crowd.

```sh
node train/attention/habituation/soak.mjs
node train/attention/habituation/probe-check.mjs
```

## Reproducing the matched comparisons

Use the same environment as the training run. Separate output directories keep the two variants distinct. `report.py` pools counts over walkers and resamples whole layouts 4,096 times, keeping each layout's fits, identities and treatments together. Percentile intervals describe variation across layouts conditional on these three fits. The files include the separate fit effects.

```sh
lab=train/attention/habituation
for s in 317 593 883; do
  for path in moving fixed; do
    node "$lab/matched.mjs" scratch/recall "$s" 128 "$path" recall
    node "$lab/matched.mjs" scratch/both "$s" 128 "$path" both
  done
  node "$lab/changes.mjs" scratch/both "$s"
done
python "$lab/report.py" scratch/recall scratch/results --matched
python "$lab/report.py" scratch/both scratch/results --matched --changes --both
```

In the JSON, `pooled` gives rates or per-walker means with `n` observations. `held`, `diverted` and `committed` correspond to the three tests above. `called` counts walkers emitting over 0.2 strength at least once. `paired` entries distinguish gained and lost responses by id. `changes.json` also includes raw counts for the paired transitions.

## How much can one voice change?

[One-caller tests](individual.mjs) start 64 additional 48-walker formations per fit and sound path. Every arm uses the same five encounters. Among persistent walkers, the one with the greatest total sampled call strength over those five encounters is selected before the sixth. That individual's movement and hearing remain enabled. Exclude it from its own audience.

On the moving path, allowing just that individual to call instead of muting every call produced at least one extra sustained response in **111 of 192** paired runs. There were 170 gained and zero lost responses. For the stricter combination of a sustained choice and a detour, there was a gain in 25 runs, with 26 gains and 9 losses across individuals. The single caller is capable of recruiting a neighbour, with a smaller and less consistent effect on that neighbour's route.

| Intervention on the last sound | Mean net extra sustained choices among 47 others, moving | Fixed |
| --- | ---: | ---: |
| One previously loud caller versus none | 0.89 | 0.09 |
| All versus muting that caller | 0.99 | 0.19 |
| All versus muting one random persistent walker | 0.23 | 0.01 |

[Individual measurements](../../../evidence/hunt/attention/habituation/individual.json) include per-layout gains and losses averaged over starts and fits. `any` and `anyMoved` are fractions of runs with at least one gain. A run can have both a gain and a loss. The call intervention measures the whole subsequent interaction including movement and secondary responses. It cannot identify a chain of direct transmissions.

## Watch the same individual

Open **The sixth alarm** locally in a recent browser. Select a body on either recording or choose its id. The first two moving examples illustrate social recruitment. Packs 03 and 04 use consecutive starts. Pack 01, walker #33, is a quick-learning Social walker. It checked three empty sites. At 45.6 s its estimated return is −0.89 on both sides. With persistent callers active it holds attention and meets the detour test. Muting those callers removes both effects. Choose **One caller vs no callers** to compare the effect of a single persistent voice. Pack 03 has three more sustained choices in the single-caller arm.

The [replay generator](replay.mjs) checks every position and observed decision through 42 s for equality across arms. The file contains eight recorded scenarios, each with the same first five alarms and eleven alternatives for the sixth. The first five use actual movement and local feedback. The pages need no server or network connection.

```sh
lab=train/attention/habituation
for s in 317 593 883; do
  node "$lab/individual.mjs" scratch/both "$s"
done
python "$lab/report.py" scratch/both scratch/results --individual
node "$lab/replay.mjs" --verify
```

## Six alarms without resetting

The [uninterrupted study](loop.mjs) uses six four-second sounds beginning at 2, 10, 18, 26, 34 and 42 s. A gap of four seconds separates the last pulse of each sound from the next onset. During the first five, only walkers within 2.25 m of an empty endpoint, with a clear line of sight and a live local track, can check it. Other listeners retain an unchecked observation. The sixth sound has no supplied outcome during scoring.

We compare arms only after verifying the first five rounds and the sixth starting poses and velocities match. One arm skips the last sound for the physical reference. The others change the sound signature, disable history or mute persistent callers on that last encounter. With both models, we also remove the extra excitement, the extra social reward or both on the last encounter only. Muting suppresses outgoing directional calls while leaving hearing, ordinary movement and contact enabled.

The open formation starts with 48 walkers. All 48 hear each sound. With both models the moving cue held 52.6%, 29.1%, 20.3%, 20.6%, 21.0% and 20.6% over the six alarms. By the sixth, persistent walkers were still at 43.9%, gradual learners at 10.1% and quick learners at 7.2%. The fixed cue fell from 15.4% to 2.1%. These are different conditions from the identical-pose test. Walkers converge on the original sighting, so successive sounds compete with a different view, distance and neighbourhood.

Among quick learners with a Social profile the sixth moving cue held 39.2%, falling to 0.2% with persistent walkers muted (paired difference 39.0 percentage points, 95% layout interval 31.1 to 46.8). This is a subset of the quick learners. For the entire open crowd, 5.4% both held the choice and made the detour at 46.4 s, falling to 3.9% when muted. The difference between a decision and a detour matters.

The district uses the stock obstacles and spawns, a 26 m hearing radius, and a reference at the origin. Its moving sound travels from (4, 4) to (14, 4) in metres. The fixed version stays at the endpoint. Walkers enter and leave earshot. A long interruption can split one broadcast into multiple locally heard bouts. `prior` identifies walkers that heard all five earlier broadcasts. `split` counts where more bouts than broadcasts are available in memory at the start of the sixth sound. A cue heard only via neighbours creates no direct memory.

| Crowd and sound | Held with recall only throughout | Held with both models | Quick Social, calls on → persistent callers muted | Held and detoured at 46.4 s with both models | Held and detoured at 50.4 s with both models |
| --- | ---: | ---: | ---: | ---: | ---: |
| 48, moving | 3.2% | 20.6% | 39.2% → 0.2% | 5.44% | 5.82% |
| 48, fixed | 0.01% | 2.1% | 0.9% → 0.0% | 1.27% | 1.30% |
| 1,000, moving | 20.7% | 31.0% | 68.1% → 22.4% | 0.72% | 1.38% |
| 1,000, fixed | 2.3% | 7.8% | 13.5% → 0.9% | 2.12% | 1.92% |
| 6,000, moving | 9.5% | 12.3% | 27.1% → 15.2% | 0.03% | 0.08% |
| 6,000, fixed | 2.2% | 4.4% | 10.3% → 1.6% | 0.07% | 0.10% |

The sixth-alarm tests use the whole cast as denominator apart from the named Social subset. A walker may enter hearing range for the first time on the final alarm. Both physical columns require sustained attention during the sixth alarm, with the physical criterion checked separately at each time. Staying interested by itself does not mean the walker can get through its neighbours or that the source draws it outwards.

[Recall only](../../../evidence/hunt/attention/habituation/continuous.json) · [Both models and final-alarm interventions](../../../evidence/hunt/attention/habituation/continuous-both.json)

## Where the sound travels

On the central moving path the 6,000-walker district showed many choices and little outward displacement. We repeated all six sounds on two parallel routes farther out. Each route used the same eight layouts, three paired fits, 10 m travel, four-second duration, 26 m radius and 0.98 starting level. The source always moved in the positive x direction at y = 4 m. The changing neighbourhood and its history are part of the comparison. This comparison therefore mixes memory with placement.

| Path, x in metres | Heard on alarm 6 | Held | Held and detoured at 50.4 s | Of these, heard all five earlier alarms | Held and detoured with persistent callers muted | At least 1 m inward, all calls |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 4 → 14 | 1,766.3 | 735.7 | 5.0 | 0.2 | 3.6 | 13.3 |
| 16 → 26 | 1,473.8 | 617.9 | 243.8 | 136.8 | 218.3 | 37.5 |
| 28 → 38 | 1,007.8 | 617.4 | 371.2 | 215.7 | 355.1 | 29.3 |

These are mean walker counts per run. The two outer routes held almost the same number, but the farther route produced about 127 more sustained detours at the later check. On that route 216 of the 371 had heard all five earlier sounds. Muting persistent callers on the last sound reduced the total by 16.1 walkers (95% layout interval 12.8 to 19.2). Each route can also draw other walkers inward. [Counts, matched intervals and all 72 layout and fit comparisons](../../../evidence/hunt/attention/habituation/placement.json).

### Reproduce the uninterrupted runs

These longer studies use 64 open layouts, 12 district layouts at 1,000 walkers and 8 at 6,000, each with three fits and both sound paths. The first command group produces 2,520 recall-only and 4,032 two-model trials. In a paired comparison a change applies only on the sixth alarm. A separate run with the renewal model absent throughout has a different first five encounters. Use the `recallOnly` arm within the two-model study to remove excitement and extra joining reward on the last sound from the same prior state.

```sh
lab=train/attention/habituation
for s in 317 593 883; do
  for type in recall both; do
    node "$lab/loop.mjs" "scratch/$type" "$s" 64 48 86100 "$type"
    node "$lab/loop.mjs" "scratch/$type" "$s" 12 1000 88200 "$type"
    node "$lab/loop.mjs" "scratch/$type" "$s" 8 6000 89200 "$type"
  done
  for offset in 0 12 24; do
    node "$lab/place.mjs" scratch/both "$s" "$offset"
  done
done
python "$lab/report.py" scratch/recall scratch/results --loop 48 1000 6000
python "$lab/report.py" scratch/both scratch/results --loop 48 1000 6000 --both --place
node "$lab/check-results.mjs"
```

The placement run checks the centre route against the earlier recorded counts. All comparisons use synthetic sound readings in the reduced district, fixed simulation steps and the same three paired fits. They do not estimate real hearing thresholds or guarantee a specific diversion on a new map.
