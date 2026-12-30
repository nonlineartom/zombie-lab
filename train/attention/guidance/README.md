# Choosing a local sound path

The [large district test](../profiles/README.md#transfer-to-the-whole-district)
found a problem with widespread signals. Walkers near the original
sighting can turn away while many more distant walkers move closer.
This offline experiment asks which proposed disturbance would take
pressure off a location without drawing the rest of the district inward.

[Ranking results](#ranking-24-trails-in-a-new-district) · [Cautious setting](#reducing-unintended-movement) · [Rebuild](#rebuild)

## Compare actual routes

[Download the district viewer](https://github.com/nonlineartom/zombie-lab/raw/refs/heads/research/crowd-attention/evidence/hunt/attention/guidance/District_trails.html)
and open it in a modern browser. It contains 144 measured routes, the
first three test layouts at each crowd size. Start **58002** makes the
trade-off especially visible. Compare the trained and cautious advisers,
then pick any point on the chart to inspect a different route. Start
**58001** shows both advisers picking the same path.

For a new layout run the [command-line experiment](choose.mjs) at the
repository root with Node 26. It writes JSON to standard output.

```sh
node train/attention/guidance/choose.mjs --walkers 6000 --seed 58002 --cost 3 --measure
node train/attention/guidance/choose.mjs --walkers 1000 --seed 773004 --mix 3,2,1,2,3 --signals body --measure
node train/attention/guidance/choose.mjs --help
```

The first command selects trail 4, with 72 physical diversions and 8
initially unsighted walkers drawn inward. For new experiments, supply
`--paths proposals.json` with an array of trail objects or use the seeded
set of 24. Add `--all` to print the full ranking. A nonpositive best score
recommends silence. `--measure` still tests the best available path against
silence so the prediction can be checked. Profile weights follow the
[attention order](../profiles/README.md#try-the-controller). The adviser
was fitted with balanced profiles and directional calls. Alternative
mixes and sensing modes are exploratory.

Rebuild the recording with `node train/attention/guidance/district.mjs`
or add `--verify` to compare the output without rewriting the file.
Each route must reproduce its saved score and both counts before export.

## What the model sees

[TrailAdvisor](../../../web/src/trailAdvisor.ts) is a read-only tool for
experiments. It ranks candidate paths over an observed district snapshot.
It has no access to future observations and does not steer any walker.
No player action, event or new game mechanic is required.

For each candidate [encodePath](../../../web/src/attentionPath.ts)
computes 26 features per walker within its radius plus 7 m of the segment.
These include current local perception, pressure, motion, susceptibility
and three samples of level, distance and radial bearing along the proposed
path. Features are relative to a reference location. The experiment uses
the district centre as both reference and original visible stimulus.

A 26 → 48 → 32 → 3 network predicts three quantities for each walker,
using shared weights everywhere. Its targets are change in distance from
the reference at 8 s, magnitude of any inward change at 8 s, and whether
the [physical diversion test](../profiles/README.md#validation-plan)
passes at 6.4 s. Pooling predictions by addition makes the result
independent of the ordering of walkers, up to numerical roundoff.

The score adds the predicted change in metres for walkers with direct
sight at cue onset, then subtracts every predicted inward metre for
everyone else. It never rewards pulling an uninvolved walker closer.
The value of silence is zero. The score reflects a design preference for dispersing this group.

```ts
const advisor = new TrailAdvisor(checkpoint)
const ranked = advisor.rank(flow, {x: 0, y: 0}, proposedTrails)
const preferred = ranked.find(row => row.value > 0)
```

Use an attention-enabled reduced district. Each trail supplies
`{x, y, endX, endY, radius, level}` in metres and relative intensity.
Use `clearTrail` to exclude blocked segments. The fit covers 11 pulses
at 0.4 s intervals over 4 seconds, level 0.98, radii 10, 14, 19 or 26 m,
and paths moving generally outwards for 7.5–11.5 m. The training starts
are two seconds into standard district movement. Different timing, prior
events, body mixtures or geometry require separate validation.

## Paired training and test

[Collection](collect.mjs) pairs each proposal with silence from the same
initial state. It cycles all three [attention fits](../profiles/README.md),
four crowd sizes (320, 480, 640, 800) and twelve paths per start. Local
labels and an error on the pooled score train the [model](fit.py) together.
No oracle decision is used as a target.

| Partition | Starts | Paths | Walker observations |
| --- | --- | ---: | ---: |
| Training | 48001–48256 | 3,072 | 794,490 |
| Development | 48257–48320 | 768 | 194,834 |

The [checkpoint](../../../evidence/hunt/attention/guidance/advisor.json)
includes development errors and parity examples. The per-path score
correlation on development was 0.861. The held-out evaluation uses larger
crowds. It measures all walkers, including those outside the feature
window, with 24 eligible candidates and a silent run for each start.

- Compare mean over candidates, maximum expected exposure of the sighted
  group, a geometric rule, the trained ranking and the best measured
  candidate after simulating every possible choice. Only the last has
  information about future outcomes.
- The geometric rule weights outward bearing by estimated sound level at
  three points along each path. It includes only negative terms for
  initially unsighted walkers. Both rules use the same occlusion test.
- Test starts are 57001–57096 for 1,000 walkers and 58001–58036 for 6,000.
  Report paired differences with the whole start as the resampling unit.

## Ranking 24 trails in a new district

The [frozen model](https://github.com/nonlineartom/zombie-lab/commit/b65f11f3f1611e2b87d7d04fffc6ff96e6e83171)
ranked 24 possible paths before any disturbance. The evaluation ran every
candidate and silence in 132 separate layouts, for 3,300 simulations.
These are per-layout means. Higher scores indicate greater total movement
away from the reference among the sighted group after deducting the
inward movement of all other walkers.

| Walkers | Selection | Score in metres at 8 s | Physically diverted at 6.4 s | Others drawn inward at least 0.5 m at 8 s |
| ---: | --- | ---: | ---: | ---: |
| 1,000 | Uniform random, expectation | 18.7 | 23.0 | 28.4 |
| 1,000 | Most exposure | −17.7 | 21.7 | 57.6 |
| 1,000 | Geometric rule | 52.4 | 19.2 | 7.4 |
| 1,000 | Trained ranking | 95.1 | 35.9 | 15.9 |
| 1,000 | Best measured score | 103.7 | 37.8 | 14.6 |
| 6,000 | Uniform random, expectation | 28.9 | 32.8 | 36.4 |
| 6,000 | Most exposure | 3.7 | 33.3 | 70.0 |
| 6,000 | Geometric rule | 86.8 | 36.1 | 14.6 |
| 6,000 | Trained ranking | 131.1 | 53.7 | 23.2 |
| 6,000 | Best measured score | 137.9 | 53.9 | 18.1 |

The adviser selected a positive-scoring trail in 95 of 96 smaller and
36 of 36 larger starts. On the 6,000-walker tests its advantage over
the geometric rule was 17.6 physical diversions (paired 95% interval
10.2–26.0) at the cost of 8.6 additional arrivals at least half a metre
closer (0.8–17.9). This motivated a second experiment.

[Results and paired intervals](../../../evidence/hunt/attention/guidance/summary.json)
· [All 3,168 candidates](../../../evidence/hunt/attention/guidance/candidates.csv)

## Reducing unintended movement

After exploring doubled and quadrupled costs on the first results, we
picked a threefold penalty and tested it on fresh layouts. Use
`advisor.rank(flow, reference, proposals, 3)` for this setting. The weights
are unchanged. It subtracts three times the predicted inward metres when
choosing a path. Reported scores still use a common one-to-one cost.

These trials use 120 starts at 1,000 and 72 at 6,000, equally distributed
across (0, 0), (−4, 1) and (2, −3) m. All methods select from the same
24 paths. For this comparison each method must select a path. Identical
choices reuse the same measured outcome.

| Walkers | Selector | Diverted | Diverted with sight at onset | Others drawn inward at least 0.5 m |
| ---: | --- | ---: | ---: | ---: |
| 1,000 | Geometric | 20.1 | 15.2 | 7.7 |
| 1,000 | Standard | 37.6 | 29.1 | 16.2 |
| 1,000 | Cautious | 27.2 | 22.9 | 6.6 |
| 6,000 | Geometric | 33.9 | 27.5 | 10.0 |
| 6,000 | Standard | 54.9 | 45.0 | 22.5 |
| 6,000 | Cautious | 43.0 | 38.0 | 8.8 |

With 6,000 walkers the cautious adviser averaged 9.1 more diversions
than the geometric rule (3.7–14.7). The difference in other walkers
drawn inward was −1.2 (−5.3 to +2.9), too uncertain to call an improvement
on that rule. Compared with the standard adviser, the cautious setting
drew 13.7 fewer bystanders inward (9.1–19.0) and gave up 11.9 diversions
(7.9–16.4). The results favour a local effect over simply maximising
the number that react. They apply to synthetic point estimates,
the tested district and short horizons.

[Fresh test with location breakdown](../../../evidence/hunt/attention/guidance/fresh.json)
· [Per-layout choices and outcomes](../../../evidence/hunt/attention/guidance/fresh.csv)

Intervals in both comparisons use 10,000 paired resamples of whole starts,
stratified by location for the fresh test. They are descriptive intervals
for the fixed fit. CSV proposal indices are zero-based in the deterministic
order from [paths](world.mjs). Values are metres summed across walkers.
`net` is change in distance across everyone. `outside` counts initially
unsighted walkers pulled at least half a metre closer. A physical
diversion requires at least 1 m gain toward the endpoint and 0.5 m loss
toward the reference relative to silence.

## Rebuild

Use the [training environment](../profiles/README.md#rebuild-the-networks)
and NumPy 2.5.5. Run from the repository root. Shards can run independently.
The archived results used four shards for both stages.

```sh
for i in 0 1 2 3
do
  node train/attention/guidance/collect.mjs scratch/guidance/train "$i"
done
python train/attention/guidance/fit.py scratch/guidance/train scratch/guidance/model
for i in 0 1 2 3
do
  node train/attention/guidance/evaluate.mjs scratch/guidance/held "$i" 4 scratch/guidance/model/advisor.json
done
python train/attention/guidance/report.py scratch/guidance/held scratch/guidance/results
for i in 0 1 2 3
do
  node train/attention/guidance/careful.mjs scratch/guidance/fresh "$i"
done
python train/attention/guidance/careful.py scratch/guidance/fresh scratch/guidance/results
```
