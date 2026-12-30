# Repeated sound evidence

[Study and reproduction steps](../../../../train/attention/habituation/README.md) · [Research index](../../../../train/attention/README.md) · [Download The sixth alarm](https://github.com/nonlineartom/zombie-lab/raw/refs/heads/research/crowd-attention/evidence/hunt/attention/habituation/Repeat_memory.html)

## Checkpoints

Both checkpoint families are specific to this study. Pair each with its original local attention model. The physical pursuit roles, local sensing and solver remain unchanged.

| Recall | Optional renewal | Earlier attention model |
| --- | --- | --- |
| [317](recall-317.json) | [317](renewal-317.json) | [661](../profiles/profiles-661.json) |
| [593](recall-593.json) | [593](renewal-593.json) | [947](../profiles/profiles-947.json) |
| [883](recall-883.json) | [883](renewal-883.json) | [1511](../profiles/profiles-1511.json) |

Each checkpoint contains its schema, features, weights, held-out metrics and 25 PyTorch examples. `mse`, `constant` and `scrambled` use the order in `outputs`. The constant uses the holdout mean. The scrambled control supplies another listener's history with the same current context. The TypeScript checks cover 450 scalar outputs across both sets. Maximum absolute error was below 0.000001. Training and rerunning on the same M6 Mini reproduced all six files byte for byte with Python 3.12.15 and PyTorch 2.16.0. The study scripts used Node 26.10.0. Results can vary on other software or hardware.

## Measurements

Run `node train/attention/habituation/check-results.mjs` from the repo root to cross-check the archived results, identity counts, call interventions and district measurements.

| File | What it contains |
| --- | --- |
| [matched.json](matched.json) · [matched-both.json](matched-both.json) | Identical poses with different histories, sound signatures, gaps and call treatments. The second file includes renewal. |
| [changes.json](changes.json) | Paired identity counts, including who stopped and who started following. The same layouts are used again. |
| [continuous.json](continuous.json) · [continuous-both.json](continuous-both.json) | Six alarms without resetting positions, from 48 to 6,000 walkers. A separate silent sixth alarm supplies the movement reference. |
| [individual.json](individual.json) | Call strength on alarms 1–5 selects a single persistent caller before alarm 6. Includes a random persistent caller comparison. |
| [placement.json](placement.json) | Three paths in the 6,000-walker district, each repeated six times. Includes per-run means, raw counts for each fit and layout, and inward movement. |
| [Repeat_memory.html](Repeat_memory.html) | Standalone playback. Choose a walker and a sixth-alarm comparison. The first five encounters are shared across the comparison. |

`pooled` gives per-observation means, conditional on the named group, with the denominator in `n`. The same bodies occur across interventions. `contrasts` are paired differences in proportions, with 95% percentile intervals from 4,096 whole-layout resamples and the effects for each fit. `trials` counts simulation runs, including controls. Runs from repeated layouts are not independent observations. For `changes` use the raw `counts` to follow identities across conditions. In `individual`, `single`, `remove` and `random` have one observation per layout and fit, so their gains and losses are counts per run.

- `held` is a sustained choice during the first 4.4 seconds of the test sound.
- `diverted` requires a 1 m gain towards the endpoint and 0.5 m additional separation from the reference sighting at 4.4 seconds, relative to silence.
- `committed` requires both in the same walker. `laterCommitted` rechecks the physical criterion four seconds later for walkers that held the initial choice. These may be different walkers from the ones meeting the earlier physical criterion.
- `inward` and `outward` in the placement test count changes of at least 1 m towards or away from the centre relative to silence. These measures do not require a sustained choice.
