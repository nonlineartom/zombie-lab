# Choosing a local sound path

The [large district test](../profiles/README.md#transfer-to-the-whole-district)
found a problem with widespread signals. Walkers near the original
sighting can turn away while many more distant walkers move closer.
This offline experiment asks which proposed disturbance would take
pressure off a location without drawing the rest of the district inward.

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
```
