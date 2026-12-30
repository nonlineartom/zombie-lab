# Crowd attention research

[Research changelog](CHANGELOG.md) · [Project index](../../docs/README.md) · [Original sound study](#when-a-crowd-changes-its-mind)

The district crowd can weigh competing disturbances while it still sees
the original target. Each walker keeps its pursuit role and gains its own
susceptibility to distraction. A personal history can dampen interest in
false alarms. An optional second model lets familiar sounds excite a few
walkers enough to draw in their neighbours. These are opt-in models for the
reduced crowd. The default viewer and articulated simulation are unchanged.

| Question | Try it | Measurements |
| --- | --- | --- |
| Who stops following a false alarm and who keeps calling? | [Download The sixth alarm](https://github.com/nonlineartom/zombie-lab/raw/d68871f8fe8359bf462cfbb4b8d8bc3046d06623/evidence/hunt/attention/habituation/Repeat_memory.html) | [Matched histories](habituation/README.md#matched-comparisons) · [What one caller changes](habituation/README.md#how-much-can-one-voice-change) |
| Does a familiar sound move the same people every time? | [Try different histories](habituation/README.md#try-a-different-history) | [Six alarms without resets](habituation/README.md#six-alarms-without-resetting) · [District placement](habituation/README.md#where-the-sound-travels) |
| Why did this walker turn? | [Download Five ways to turn](https://github.com/nonlineartom/zombie-lab/raw/9bcca961e05ab6001d1003e21347b7a96f0a269b/evidence/hunt/attention/profiles/Five_profiles.html) | [Five profiles, 10,368 runs](profiles/README.md#what-changed-in-the-crowd) |
| How long does the change last? | [40-second follow-up](profiles/README.md#how-long-a-diversion-lasts) | [Time series with a matched silent control](../../evidence/hunt/attention/profiles/duration.json) |
| Can a disturbance draw in the outskirts? | [Compare local and widespread signals](profiles/README.md#transfer-to-the-whole-district) | [108 runs with obstacles](../../evidence/hunt/attention/profiles/district.json) |
| Which sound path redirects a local group? | [Download Moving a district](https://github.com/nonlineartom/zombie-lab/raw/9bcca961e05ab6001d1003e21347b7a96f0a269b/evidence/hunt/attention/guidance/District_trails.html) | [3,168 measured paths](guidance/README.md#ranking-24-trails-in-a-new-district) · [192 fresh comparisons](guidance/README.md#reducing-unintended-movement) |
| How do I run my own trial? | [Inputs and commands](guidance/README.md#compare-actual-routes) | [Integration](profiles/README.md#try-the-controller) · [Attention weights](../../evidence/hunt/attention/profiles/) · [Path weights](../../evidence/hunt/attention/guidance/advisor.json) |

Open the downloaded pages in a modern browser. In **The sixth alarm**,
follow #33 in Pack 01 with persistent callers enabled and muted. Both
versions have the same five earlier encounters and three empty checks.
The **Five ways to turn** replay follows 48
individuals through competing sounds, calls and silence. The district
view compares 24 routes in the same recorded crowd, up to 6,000 walkers.

## Quick check

Use Node 26 at the repository root on `research/crowd-attention`. The
archived weights are included. No new training is needed for these checks.

```sh
node train/attention/habituation/check.mjs
node train/attention/habituation/probe.mjs --seed 82030 --id 21
node train/attention/profiles/check.mjs
node train/attention/guidance/check.mjs
node train/attention/guidance/choose.mjs --walkers 6000 --seed 58002 --cost 3 --measure
```

The [walker](../../web/src/crowdAttention.ts) receives local estimates,
sight memory and nearby calls. The optional [adviser](../../web/src/trailAdvisor.ts)
can inspect a district snapshot and rank proposed disturbances offline.
Its forecasts never enter an individual's observations. The studies use
synthetic signals. Results depend on the cue timing, source assumptions,
district geometry and evaluation horizon.

## When a crowd changes its mind


This is a headless experiment against the district crowd at 1c37a78. It adds a
learned choice between a recent acoustic track and the original visual track.
The experiment runs in its own Node process. It leaves the district defaults,
articulated bodies, browser, gameplay and deployed weights alone.

[Direct sound](#paired-test) · [Social transmission](#how-an-unheard-cue-spreads) · [Cautious observers](#how-much-excitement-to-pass-on) · [Reproduction](#reproduce-on-the-training-host)

## Why a new decision was needed

Run `node train/attention/hearing.mjs`. After the observer loses sight of the
target, a group to its north supplies footsteps at strength 0.875. At 5.8 s the
observer has 0.033 confidence in the old sighting. [Swarm.choose](../../web/src/swarm.ts)
still passes zero sound to the wave model. At 6.0 s the memory expires and the
full reading arrives. This probe holds poses fixed to isolate the input gate.

The [pursuit trainer](../hunt/train.py) also builds its forward direction from
the current target during visual dropout and pays for closing the gap. Its
outputs modulate steering, effort and calls around a supplied destination.
More of that objective would keep the same assumption about attention.

## Learning signal

[fit.py](fit.py) learns the expected value of investigating one anonymous source.
Each example simulates a possible approach with a random delay, distance, speed,
expiry time and chance of finding anything there. A real source still present
at arrival pays a positive reward discounted by travel time and individual
urgency. An empty or expired source pays zero. No sample tells the network
which way to turn. The same 22 → 32 → 16 → 1 network scores both candidates.

The input includes visual confirmation, evidence of emptiness, a sound flag,
estimated range, local crowding, nominal speed, urgency and up to five recent
displacements with validity bits. The displacements come from six noisy
observations spanning two seconds. They carry no source identity. The scorer
gets no global coordinates, episode time or true source class.

This is a synthetic prior. Coherent motion is more common among real sources
(74%) than false alarms (16%). Some genuine sources stand still. Some false
ones move. The model learns that assumption from outcomes. This experiment
cannot establish which prior is appropriate for a particular fictional infection.

## Paired test

[study.mjs](study.mjs) invokes the existing learned district steering, pace,
personas, interaction forces and falls. An instance-local adapter offers a
second destination to each walker at its regular 5 Hz decisions. It temporarily
substitutes the higher-valued track for one steering calculation and restores
the original sight memory before further observations are shared. A tie keeps
the old destination. The district's existing close-range tracking stays active.

The sound is a sequence of noisy position estimates. This version assumes
every walker hears the sequence and considers a point within 1.4 m empty. It
has no acoustic propagation or raw audio model. Walking velocities, local
crowding and gaze vary. Each crowd starts in an open 8 × 6 array and sees the
visual source. Both walker traits and the source path vary by seed. Half the
runs are reflected. All 48 walkers in a given trial share a physical space.

- Each case has 80 paired starts and three independently trained scorers.
  Within each comparison the initial state, identities and random streams match.
- The first two seconds have no external cue. Eleven observations arrive at
  0.4 s intervals from 2.0 to 6.0 s. The last reading expires at 6.4 s.
- At 6.4 s compare each walker against itself in silence. Count it as diverted
  if it is at least 1 m closer to the sound endpoint **and** at least 0.5 m
  farther from the original target. This measures actual displacement.
- Separately record the walkers that chose sound with sight, kept sight at all
  steering decisions, held a visible switch for a full second, changed focus
  repeatedly and remained farther from the target at 11 s.
- The [per-start counts](../../evidence/hunt/attention/paired) retain all seeds.
  [report.py](report.py) resamples whole starts in pairs, keeping the three fits
  together. Intervals describe variation over starts conditional on these fits.
  Individual walkers within a crowd are correlated.

| Target at cue onset, relative to the grid centre | Moving trail | Fixed source | Shuffled path |
| --- | ---: | ---: | ---: |
| 8 m | 7.9% | 5.2% | 0.4% |
| 10.5 m | 19.1% | 11.4% | 2.8% |
| 13 m | 34.3% | 22.7% | 9.1% |
| 13 m then crossing towards the sound side at 1.1 m/s | 14.1% | 10.1% | 2.6% |
| 13 m then crossing away at 1.1 m/s | 47.3% | 32.5% | 19.0% |

The distance is from the initial grid centre. The moving and shuffled arms use
the same nominal positions and finish at the same place. Fixed repeats only
the endpoint. The moving-source sequence covers 8–10 m. These figures describe
one open formation, the specified cue geometry and the reference scoring rule.

At 13 m against the stationary source, 3,946 of 11,520 walker observations
met the diversion criterion. Of those, 3,945 picked sound at least once while
still seeing the target and 2,348 kept sight on every sampled decision. Masking
the history while retaining the latest moving point cut diversion to 14.8%
(a paired drop of 19.4 percentage points, 95% bootstrap interval 18.4–20.4).
Zeroing only the scorer's local occupancy feature gave 32.5%.

When the original target moved across towards the sound side, 76.4% followed
sound for at least a second while seeing it, yet only 14.1% met the displacement
test. The two paths overlap. When it crossed away the corresponding values were
66.4% and 47.3%. Attention and physical separation need separate measures.

The [summary](../../evidence/hunt/attention/summary.json) includes results by fit.
The replay example uses fit 862 and start 25744, the pair with the lowest
sum of squared deviations from the nine stationary condition means.

## How an unheard cue spreads

A second model tests whether a zombie can imitate a neighbour's turn without
receiving the sound. Across 96 starts, only 12 of 48 walkers receive acoustic
observations. The other 36 keep their usual local steering, calls and contact
responses. We vary the additional information used by those 36.

| Additional observer | Diverted among the 36 | Share | Mean per crowd | Extra distance from the target in silence |
| --- | ---: | ---: | ---: | ---: |
| Off | 18 / 3,456 | 0.52% | 0.19 | Reference |
| Body heading and velocity | 198 / 3,456 | 5.73% | 2.06 | 8.9 cm |
| Intended heading and velocity | 592 / 3,456 | 17.13% | 6.17 | 9.0 cm |

Of the 592 indirect diversions in the last row, 568 still had a sighting at
the measurement. The 95% paired bootstrap interval for the gain over ordinary
steering is 5.32 to 6.65 walkers per crowd. These are **indirect displacements**.
Physical jostling and changes in other walkers also contribute. The same
test with the twelve listeners together at the edge nearest the cue gave 5.16
indirect diversions per crowd. See the [summary](../../evidence/hunt/attention/groups.json)
and [all nine cases](../../evidence/hunt/attention/social).

### What the neighbours know

[The sampler](sample.mjs) asks the source scorer what turn each non-listener
would have chosen if it could hear the sound. Only the training label uses
that information. The [observer](observe.py) sees its own estimated range and
the closest twelve walkers within three metres. A shared network encodes
relative position, velocity and heading in the local steering frame. Averages
and maxima over neighbours feed a signed turn predictor. Mirroring the input
reverses the turn and changing the neighbour order leaves it unchanged.

- **Pose** uses simulated body orientation.
- **Plan** substitutes the previous decision cycle's intended direction of
  travel, rounded to 30 degrees. This is a synthetic proxy for an observable
  turn of the head. We have no measurement of actual head motion here. An
  integration would need to expose this signal or train on observed motion.
- Neither version passes source coordinates, reception status or a cue timer
  into the observer. The extra network runs in silence too. Each version is
  compared with its own matched silent run. With zero receivers we verified
  identical recorded tracks and sight flags with the cue present and absent.

The [test harness](social.mjs) alternates the three source scorers across
seeds 82000–82095. Each scorer runs on 32 starts. All conditions use the
same seed assignments. Direct listeners are a random subset fixed for each
trial, except in the contiguous group test. This deliberately simplifies
audibility, and the open test grid has no occluding geometry.

### How much excitement to pass on

The intended heading model also amplified disordered sound. We collected a
second batch of observations with that model influencing the walkers, then
trained a fresh observer on both batches. A third fit added silence, shuffled
cues and crossing targets. The following comparison uses 96 new starts,
95300–95395, with the same 12 of 48 reception protocol.

| Observer | Moving trail | Repeated point | Shuffled trail | Extra target distance in silence |
| --- | ---: | ---: | ---: | ---: |
| Ordinary steering | 0.14 | 0.26 | 0.05 | Reference |
| First fit | 6.71 | 9.78 | 5.76 | 7.9 cm |
| Refit | 2.63 | 3.93 | 1.01 | 3.9 cm |
| Cautious | 1.63 | 2.27 | 0.46 | 1.6 cm |

The first three columns count **indirect** diversions per crowd. A repeated
point is available at its final location for longer. Comparing it with a
moving trail also changes the approach geometry. Direct and indirect responses
can rank the cues differently. [Feedback comparison](../../evidence/hunt/attention/feedback.json)
and [paired observations](../../evidence/hunt/attention/feedback) include the
two crossing directions. Each fit trades sensitivity for quieter pursuit.

These are alternative trained observers. We have yet to test heterogeneous
assignments, measured head turns, multiple independent sound sources,
long-lived false leads or the full 6,000-walker district. No observer is
enabled in the browser.

### Repeat the social tests

The [social experiment](social.mjs) uses the saved weights by default.
`--only quarter --runs 2` selects a quick smoke test. Node verifies the
exported tensors against Python examples and checks mirrors, permutations
and the zero-receiver control. Keep intermediate datasets in scratch.

```sh
node train/attention/social.mjs --out scratch/social-runs
node train/attention/social.mjs --feedback --out scratch/feedback-runs
train/.venv/bin/python train/attention/groups.py scratch/social-runs \
  --check evidence/hunt/attention/groups.json
train/.venv/bin/python train/attention/groups.py scratch/feedback-runs \
  --check evidence/hunt/attention/feedback.json
node train/attention/traces.mjs scratch/attention-traces.json
```

[traces.mjs](traces.mjs) emits centimetre coordinates every 0.2 seconds and
the IDs counted by the displacement tests. The social example is start 82069.
It minimises the combined squared deviations from the six direct and indirect
count means for the three observer settings. The highlighted identities are
determined at 6.4 seconds and kept the same on both sides of the comparison.

To retrain the four observers, use a new folder. The first two training sets
each contain 540,841 decision examples. The two extra batches contain 540,766
and 540,803 examples. All four networks start from seed 645.

```sh
mkdir -p scratch/peer-fit
dir=scratch/peer-fit
for feature in pose plan; do
  node train/attention/sample.mjs "$dir/$feature.bin" 336 "$feature"
  train/.venv/bin/python train/attention/observe.py "$dir/$feature.bin" "$dir/$feature.json"
done
node train/attention/sample.mjs "$dir/feedback.bin" 336 plan "$dir/plan.json"
node train/attention/sample.mjs "$dir/extra.bin" 336 plan "$dir/plan.json" extra
cat "$dir/plan.bin" "$dir/feedback.bin" > "$dir/combined.bin"
train/.venv/bin/python train/attention/observe.py "$dir/combined.bin" "$dir/refit.json"
cat "$dir/combined.bin" "$dir/extra.bin" > "$dir/expanded.bin"
train/.venv/bin/python train/attention/observe.py "$dir/expanded.bin" "$dir/cautious.json" --steps 4800
cp evidence/hunt/attention/score-*.json "$dir/"
node train/attention/social.mjs --folder "$dir" --out scratch/peer-comparison
```

## Reproduce on the training host

Use the repository's locked Python environment, PyTorch 2.16.0 on CPU and
Node 26.10.0. Commands run from the repository root. All output folders must
be fresh. The first three commands use the checked-in weights and data.

```sh
node train/attention/hearing.mjs
node train/attention/check.mjs
train/.venv/bin/python train/attention/report.py evidence/hunt/attention/paired \
  --check evidence/hunt/attention/summary.json

train/.venv/bin/python train/attention/fit.py scratch/attention-fit
node train/attention/study.mjs --weights scratch/attention-fit --out scratch/attention-pairs
train/.venv/bin/python train/attention/report.py scratch/attention-pairs \
  --check evidence/hunt/attention/summary.json
```

Each fit uses 3,200 updates × 640 synthetic outcomes. The stored weights include
three Python-to-JavaScript parity fixtures. The reference check also verifies
that a constant score exactly recovers the trajectory without external sound.
A different numeric backend can change the retrained results. Use a new output
folder and the archived weights for a direct comparison without refitting.
