# Changelog

[Project index](docs/README.md) · [Detailed status](STATUS.md) · [Commit history](https://github.com/nonlineartom/zombie-lab/commits/main/)

These dated milestones describe `main`. [Research in progress](docs/README.md#research-outside-main)
has separate models and measurements. See the [crowd research changelog](https://github.com/nonlineartom/zombie-lab/blob/46b0bd7040310cc7db37c0c89d2c1295c3c68ac5/train/attention/CHANGELOG.md)
for experimental weights, trials and replays. Dates group related work across commits.

## 30 December 2026

**Crowd behaviour**

- Added local responses to [rally calls](evidence/hunt/rally.json) and
  [Wild groups](https://github.com/nonlineartom/zombie-lab/commit/5a08ce1cc8c97d0eafca8838b17152a34d05572a) with shared tendencies and individual variation.
- Added [Cover](https://github.com/nonlineartom/zombie-lab/commit/473053e8b18e3c098cdcdf65f1856e516c73a351) for searches after losing sight and [Adaptive assignments](https://github.com/nonlineartom/zombie-lab/commit/7785a8b509021a0b1356e3b02aa6e4064cff0627) for four-body ambushes. Both are optional.
- Added [neighbour motion forecasts](evidence/hunt/traffic.json) to the full cast and a
  [terrain pursuit policy](https://github.com/nonlineartom/zombie-lab/commit/da6a59346d7cc4d444b17479072ec7bf4df58d5d) for five more bodies.
- Added optional [Surges](docs/HUNT.md#choosing-when-to-join). In the full cast, shared timing increased nearby rushes but also increased falls relative to ordinary pursuit. Full-cast Surges are off by default.

**Evidence and reproducibility**

- Linked [the repeated sound study](docs/README.md#research-outside-main)
  and **The sixth alarm** replay. Personal sound memories and the optional
  excitement model remain on the research branch.
- Indexed the [attention and sound-path experiments](docs/README.md#research-outside-main)
  with pinned results and two offline recordings. The default district
  behaviour and model selection on `main` remain unchanged.
- Added [matched role draws](evidence/hunt/Eight_draws.html) and
  [the contact audit](evidence/hunt/windows/attacks.json) across 9,600 timing chases.
  The two alternative Clever timing models remain [replay comparisons](docs/README.md#models-checkpoints-and-training).
- Saved [pursuit checkpoints and export checks](docs/HUNT_TRAINING.md#run-a-second-experiment)
  for both flat and uneven ground. The [pack study](https://github.com/nonlineartom/zombie-lab/commit/1c37a7815bd95a216bf7f7bb471ba9c43f1adcb3) records the tested revision.
- Added a [project index](docs/README.md) linking runtime models, training, research and historical notes.

## 29 December 2026

- Expanded from eleven to 26 fitted bodies. The second cast trained on
  [broken and moving ground](docs/SECOND_CAST.md). The [master lab](https://github.com/nonlineartom/zombie-lab/commit/da2a7d4901a64d7409ed1611e0300cf2ecb4d6be) brought the cast and terrain together.
- Introduced [four pursuit personalities](docs/HUNT.md#four-ways-to-hunt),
  a [shared recurrent policy](https://github.com/nonlineartom/zombie-lab/commit/1f2d80b684bf6af56556fd9d3e2a82bdea6f35f9) and calls between the physical and reduced crowds.
- Added a [faster flat-ground gait](https://github.com/nonlineartom/zombie-lab/commit/ea647265fb09e7c387583d1879b91e3fca20b624) for six compatible bodies.

## 28 December 2026

- Recorded the [Phase 2 baseline](https://github.com/nonlineartom/zombie-lab/commit/a690a8ef6583386d4f9ba516bdf71df4017f5e99) covering the eleven-body yard,
  district crowds up to 6,000, local contacts and climbing experiments.
- Added [reproduction and verification instructions](docs/PHASE_2_HORDE.md#rebuild-and-verify).
  The [first cast results](docs/ACCEPTANCE_RESULTS.md) preserve the earlier movement tests.
