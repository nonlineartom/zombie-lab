# Compact walking policy

The six-body trial below was the first pass. The [specialist extension](specialists.md) adds four more bodies to the optional compact tier.

Use [lite/round5.json](lite/round5.json) through [StudentSelector](../../web/src/student.ts). The six standard bodies share a 117 → 176 → 128 → 26 ELU network. The five specialists retain their own controllers. Falls, body contacts, recovery, rough terrain, excessive tilt, rapid rotation and close pursuit select the original policy. Stable walkers enter the compact tier at 3 m and return to the original inside 2.2 m. The gap between distances limits repeated switching. Missing, incompatible and failed checkpoints fall back to the original.

The trainer pruned correlated hidden units, refitted remaining connections, then learned from 811,008 physical states over six rounds. The original controller supplied the targets. Later rounds used the student’s own actions to visit and correct unfamiliar states. All controllers retain the existing torque limits, strength, body geometry and step rates. The experiment leaves the original policies unchanged.

## Matched trials

Each condition used ten deterministic seeds on each of six bodies with the browser simulator in Node. Counts indicate passes. A pursuit can fail the time limit even if the body eventually reaches the player.

| Condition | Full | Hybrid | Compact only |
|---|---:|---:|---:|
| Walk for 9 s without falling, at least 1.5 m progress | 60/60 | 60/60 | 60/60 |
| Mean walking speed | 0.489 m/s | 0.484 m/s | 0.484 m/s |
| P1, catch a stationary player on time | 55/60 | 54/60 | 55/60 |
| C1, recover from a walking bump without falling | 59/60 | 60/60 | 55/60 |
| Rise from the floor within 20 s, hold for 0.25 s | 59/60 | 59/60 | 59/60 |
| Median successful rise | 5.50 s | 5.50 s | 5.67 s |

In [paired rollouts](lite-solo.json) the hybrid used the small model for 99% of walking decisions, 72% of stationary pursuit decisions and 2% of floor-recovery decisions. The hybrid retained a similar walk, with a one-trial difference on stationary pursuit. The compact-only version was more prone to falling at contact. Use the hybrid. In [the 128 × 80 test](micro-solo.json) the even smaller hybrid lost two bump passes and one pursuit pass relative to the selected hybrid.

[Separate moving-player tests](lite-chase.json) used ten more seeds per body. Catching a moving player after turns and a sprint passed 39/60 times on the original and 40/60 on the hybrid. Returning after a running charge passed 56/60 and 59/60 respectively. The counts show comparable performance in these trials. The differences are too small to establish a general advantage.

## CPU cost and limits

On the local Apple M5 Pro with Node 26 and WebAssembly SIMD, median inference cost for one body fell from 24.23 to 7.03 µs (3.45×). Parameter count fell from 150,554 to 46,778. The smaller network adds about 305 KiB of JSON alongside the full network. Keeping the full controller available costs extra memory.

With 11 walking bodies in open parallel lanes, six eligible for compression, the [two paired repeats](lite-select.txt) averaged 2.06 ms per 20 ms control interval for the original and 1.90 ms for the hybrid, including four MuJoCo steps. This suggests about 8% less total time in these conditions. Collisions and rendering have separate costs. Actual savings depend on the proportion of eligible bodies, machine and load. These measurements exclude rendering and do not predict a midrange PC’s frame rate.

## Reproduce

Run from the project root. Default training writes a new copy to the lite folder. Pick another name to preserve these snapshots.

```sh
cd train
.venv/bin/python -u student_distill.py --name reproduction
cd ../web
node tests/studentSelector.mjs ../evidence/student/lite/round5.json
node tests/student.mjs ../evidence/student/lite/round5.json 10 ../evidence/student/repeat.json teacher,hybrid,student 4317
TASKS=P2,C2 node tests/student.mjs ../evidence/student/lite/round5.json 10 ../evidence/student/repeat-chase.json teacher,hybrid 6273
```
