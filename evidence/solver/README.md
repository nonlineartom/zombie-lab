# Near-body solver experiment

**Keep MuJoCo Newton for every physical actor.** The safe saving here is to calculate touch-site observations on the final step before each policy decision. The worker uses `scheduledTouch`. Direct `Horde` construction keeps native sampling by default.

Every 20 ms, the controller needs the instantaneous site readings from the fourth 5 ms integrator step. `TouchSchedule` turns off the sensor readout only for steps one through three. Actuator limits, contacts, constraint solving, force queries, hits and climb checks still run 200 times per second. There is no change in solver settings, articulation, model geometry, agents or contacts.

The switch only applies to scalar, instantaneous touch sensors without history, plugins, noise, delays or periodic sampling. The original flags are preserved through interrupted ticks. If a future controller reads `sensordata` during the first three steps, leave this option off until that consumer is audited.

## Timing

Single-threaded MuJoCo 4.2.0 WebAssembly, Node 26.0.0, Apple M5 Pro, macOS. These are local CPU estimates for the physical pool. They exclude rendering, distant movement, promotions, network loading and startup. The total district count selects the layout. Each measured world has 11 distinct rigs, with six or twelve extra standard walkers for 17 or 23 physical actors.

Two warmed-up worlds advance side by side. Each gets the same four seeds (42, 713, 27, 81), zero requested player motion and 16 seconds per seed. Bodies can still push the player. Execution order flips after each ten-tick block. Each block ends with exact comparisons of poses, velocities, touch, warm starts and control. CPU uses thread time. Wall percentiles include interruptions and garbage collection. Approach covers seconds 0–2 and packed covers seconds 11–16. “All” includes the intervening pursuit.

| Actors | Window | Mean CPU ms, native → scheduled | CPU saved | Median wall ms | p95 wall ms |
|---:|---|---:|---:|---:|---:|
| 11 | Approach | 2.02 → 1.95 | 3.25% | 2.08 → 2.01 | 2.57 → 2.49 |
| 11 | Packed | 3.25 → 3.19 | 1.89% | 3.32 → 3.24 | 4.77 → 4.46 |
| 11 | All | 2.77 → 2.70 | 2.30% | 2.83 → 2.76 | 4.16 → 4.06 |
| 17 | Approach | 2.92 → 2.84 | 2.65% | 3.02 → 2.95 | 3.65 → 3.43 |
| 17 | Packed | 5.23 → 5.11 | 2.27% | 5.17 → 5.10 | 7.76 → 7.36 |
| 17 | All | 4.14 → 4.04 | 2.57% | 4.19 → 4.09 | 6.67 → 6.56 |
| 23 | Approach | 3.84 → 3.72 | 2.96% | 3.97 → 3.85 | 4.89 → 4.54 |
| 23 | Packed | 7.13 → 6.94 | 2.72% | 7.24 → 7.10 | 9.33 → 9.05 |
| 23 | All | 5.51 → 5.34 | 3.02% | 5.52 → 5.29 | 8.34 → 8.20 |

Mean CPU improved in all 12 seeded runs. Of 9,600 ticks per mode, one native and two scheduled ticks exceeded 20 ms wall time. A separate early crossover using a step wrapper (`crossover.jsonl`) found 1.7%, 2.3% and 3.0% CPU savings respectively. The table uses the integrated `scheduledTouch` option (`crossover-worker.jsonl`).

Each row measures a complete 50 Hz Horde.tick. Four solver steps fit into that 20 ms budget. Mobile combat has different controller costs and generally fewer simultaneous contacts. Neither these figures nor the 20 ms deadline establish a frame rate for another machine.

## Trajectory audit

The worker option matched all **165,738,000 checked values** byte for byte over 24,000 physics steps. The eight cases cover stationary-input district runs at 11, 17 and 23 actors, yard, contact, mobile combat, trained lift and platform pressure. They include 882,000 decision touch readings, 150,247 force-bearing inter-body contacts, 41,292 player contact samples, 34 falls and 3 recoveries. Solver warnings were zero. Lift seed 22133 retained its supported player touch at 9.46 s. The pressure case at the same seed had no player touch in 12 s in either mode.

The audit compares positions, velocities, acceleration, solver warm starts, constraint forces, control, actuator limits, actuator force and velocity, applied force and generalized momentum at every physics step. It compares all touch values, combat events, student and platform statistics at each policy boundary. Momentum here is the mass matrix used in the solve multiplied by the resulting velocity. For the maximum body momentum we use the translational root components. A fall requires five consecutive low-head observations. Recovery requires twelve consecutive upright observations. The crawler is excluded from walking and posture statistics. Body penetration and normal impulse use force-bearing contacts between different dynamic roots, including the player.

## Why keep the original solver?

The Newton ceiling is 50 iterations with tolerance 1e-8 and a 20-iteration line search. Most islands converge much earlier. The heaviest merged island drives the expensive tail. Each row below uses seed 42, the first two seconds and the final five seconds of an 18-second district run.

| Actors | Contacts per step, approach → packed | Iterations per island, approach → packed | Packed p95 per island | Packed peak in a step, p95 / max |
|---:|---:|---:|---:|---:|
| 11 | 35 → 57 | 2.72 → 4.75 | 9 | 10 / 12 |
| 17 | 51 → 83 | 2.78 → 4.57 | 9 | 10 / 12 |
| 23 | 67 → 115 | 2.79 → 4.30 | 10 | 11 / 13 |

MuJoCo reports iteration statistics for up to 20 islands. At 23 actors the approach mean covers 8,000 of 9,599 islands. All packed islands were observed.

We cloned each live integration state after applying controls and muscle limits every eleventh substep and advanced every tested variant from that state. Each budget had 328 matched samples, including 91 packed. These are **one-step** medians for 23 packed bodies. The speed error is the maximum root velocity-vector difference across bodies for each matched state. Player impulse difference uses the change in generalized momentum. Clock noise affects individual timing ratios.

| Variant | Step time / Newton | p95 root error (m/s) | Worst root error (m/s) | Worst player difference (N·s) |
|---|---:|---:|---:|---:|
| Skip an unused touch readout | 0.929 | 0 | 0 | 0 |
| Newton cap 6 | 0.925 | 0.022 | 0.080 | 0.127 |
| Newton cap 3 | 0.848 | 0.202 | 2.285 | 1.137 |
| Newton tolerance 1e-2 | 0.930 | 0.022 | 0.063 | 0.176 |
| Newton line search cap 2 | 0.913 | 1.900 | 21.101 | 30.587 |
| Conjugate gradient cap 12 | 0.693 | 0.209 | 0.518 | 2.099 |
| Conjugate gradient cap 28 | 0.956 | 0.037 | 0.075 | 0.120 |
| Conjugate gradient cap 50 | 1.244 | 0.001 | 0.002 | 0.004 |

Disabling midphase coincided with unchanged velocities here but was slower. Disabling islands was slower too. Details for all variants are in the three `sweep-full-*.json` files.

## Conjugate gradient stress test

Each solver ran 13 matched starts totalling 40,800 physical steps. CG12 saved 27–30% of packed 23-body physics CPU in the final five seconds of two stationary-input runs. In the two mobile 23-body combat runs the same window cost 9–10% more. Times here cover player drive, muscle limits and one solver step. Later trajectories diverge, so workload also changes.

| Outcome | Newton | CG12 |
|---|---:|---:|
| Mean upright across scenarios | 91.4% | 88.1% |
| Mean metres walked across scenarios | 7.59 | 7.74 |
| Falls / recoveries | 61 / 6 | 80 / 16 |
| Force-bearing inter-body contact samples | 268,021 | 210,233 |
| Worst body penetration | 25.6 mm | 102.1 mm |
| Peak normal impulse | 67.4 N·s | 75.6 N·s |
| Supported player touch in lift seed 22133 | 9.46 s | None in 12 s |
| Solver warnings | 0 | 0 |

The lift lost its measured supported touch with CG12. Its p95 body penetration rose from 1.82 to 5.73 mm. Zero warnings leave these gameplay differences undetected. Counts are descriptive for the tested trajectories, with a single trained lift case. There is no population-level estimate of climb probability here.

## Reproduction

From `web/` with the existing assets in place, run these sequentially.

```sh
node tests/solver-guards.mjs
node tests/solver-parity.mjs > ../evidence/solver/parity-worker.jsonl
node tests/solver-crossover.mjs > ../evidence/solver/crossover-worker.jsonl
for n in 11 17 23
do
  node tests/solver-sweep.mjs "$n" 42 11 18 > "../evidence/solver/sweep-full-$n.json"
done
node tests/solver-cg.mjs > ../evidence/solver/cg.jsonl
node tests/solver-summary.mjs > ../evidence/solver/summary.json
```

Each run reads local controller assets. Regenerate the paired audits together after retraining. The summary checks matched Newton controls against the trajectory audit.
