# When a crowd changes its mind

This is a headless experiment against the district crowd at 1c37a78. It adds a
learned choice between a recent acoustic track and the original visual track.
The experiment runs in its own Node process. It leaves the district defaults,
articulated bodies, browser, gameplay and deployed weights alone.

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
The archived example uses fit 862 and start 25744, the pair with the lowest
sum of squared deviations from the nine stationary condition means.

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
