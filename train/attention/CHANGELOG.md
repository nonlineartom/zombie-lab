# Crowd research changelog

[Study index](README.md) · [Main project changelog](../../CHANGELOG.md)

The entries here apply to `research/crowd-attention`. All weights are opt-in.
The linked commits preserve individual experiments and their limitations.

## 30 December 2026

### Repeated alarms and personal history

- [Compared six uninterrupted alarms and three district paths](https://github.com/nonlineartom/zombie-lab/commit/e774b3a495ecd179d1dbb8019cce9a2260c6550d).
  See [the paired movement measurements](habituation/README.md#where-the-sound-travels)
  for the difference between sustaining interest and moving away.
- [Added a command to compare individual responses](https://github.com/nonlineartom/zombie-lab/commit/8da5d60344f56e009b7df6d423bd22c476a82460)
  and checked that two listeners can choose opposite sounds at the same site.
- [Isolated one caller and recorded The sixth alarm](https://github.com/nonlineartom/zombie-lab/commit/d68871f8fe8359bf462cfbb4b8d8bc3046d06623).
  A single persistent caller gained a sustained response from at least
  one other walker in 111 of 192 moving-sound comparisons.
- [Compared identical starting positions](https://github.com/nonlineartom/zombie-lab/commit/fd61037d9bacb078e036d6f6a3efb7e3d986a291).
  For a stationary false alarm, the average response changed by just
  half a percentage point even though 61% of first followers dropped out.
- [Trained a renewal model](https://github.com/nonlineartom/zombie-lab/commit/2e86a8852265feea6027de6abe6a2f4928b4085f)
  alongside [personal recall](https://github.com/nonlineartom/zombie-lab/commit/b12bed823a5f5342084c4c228999c1ed7e65b15e).
  [Individual history](https://github.com/nonlineartom/zombie-lab/commit/06526ad2ebe3d7f0462523fa2a349db401287863)
  follows a walker's identity across slot changes. Both models are optional.

### Following the crowd after silence

- [Compared 40-second detours](profiles/README.md#how-long-a-diversion-lasts)
  across 6,048 new trials. When the original sighting crossed behind a
  screen, 38.8% were within 5 m after a continuing trail, compared with
  83.6% in the matching silent trial. The final pulse came 26 seconds
  before that measurement. With uninterrupted sight the separation faded.

### Choosing a disturbance

- [Added a command and offline district comparison](https://github.com/nonlineartom/zombie-lab/commit/9bcca961e05ab6001d1003e21347b7a96f0a269b)
  with 144 precomputed routes. Run [a new layout](guidance/README.md#compare-actual-routes)
  or inspect the measured results on the six included starts.
- [Compared all 3,168 candidates and checked a cautious setting](https://github.com/nonlineartom/zombie-lab/commit/821a5a5bedba1bd78e12bbe3b9bd8e17c10e9691)
  on 192 additional layouts. In 6,000-walker crowds the more cautious
  setting reduced the average number drawn inward from 22.5 to 8.8 and
  reduced physical diversions from 54.9 to 43.0.
- [Trained a path adviser](https://github.com/nonlineartom/zombie-lab/commit/b65f11f3f1611e2b87d7d04fffc6ff96e6e83171)
  from matched trajectories. Its score penalises inward movement by
  walkers that had no sight at cue onset.

### Individual attention

- [Added a replay](https://github.com/nonlineartom/zombie-lab/commit/f0fbca62a01e5e76028016531abb72aeccb45328)
  with 120 recordings across six starts. It includes a silent control,
  muted and active callers, profile rotations and competing tracks.
- [Measured 1,000 and 6,000 walkers](https://github.com/nonlineartom/zombie-lab/commit/a1333d6d7175c32789f9384e38adcdd4b922ace7)
  with district obstacles. Broadcasting near the centre could draw
  distant groups inward even while nearby walkers changed course.
- [Measured five profiles](https://github.com/nonlineartom/zombie-lab/commit/01f9395ef53c7a1c53bd56a4abddff22031bcb41)
  across 10,368 runs. A moving trail diverted 31.0% of the open formation.
  The same points in scrambled order diverted 1.5%.
- [Integrated the revised fits](https://github.com/nonlineartom/zombie-lab/commit/ce5cfd06c98f30ddab25441bb99efa8a733cc763)
  as an optional controller with three local memories, independent sensor
  support and short-range calls. The [first fit](https://github.com/nonlineartom/zombie-lab/commit/c06f072a53716186e0e72409873e0f71c649c70f)
  had overly uniform responses in the pilot.

### Original experiments

- [Measured social transmission](https://github.com/nonlineartom/zombie-lab/commit/84ac9dfc616b7749f2c3ee29ee4e9593e329d4c2)
  from body facing and intended direction and compared false turns.
- [Tested anonymous sound tracks](https://github.com/nonlineartom/zombie-lab/commit/a028d5a4f4cb8cac952a43d47874c85851a38432)
  with a headless adapter. Keep these measurements tied to the earlier
  sensor assumptions and seeds.
