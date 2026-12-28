# Two learned running strides for the reduced crowd

The hoodie teenager and premium hoodie each have one continuous MuJoCo stride in [sprint.bin](../../web/public/sprint.bin). The controller runs off-line. The crowd renderer consumes the solved world transforms and aligns them to the existing walk. These strides add no per-zombie neural inference.

| Measured in the source simulation | Teen #5 | Premium #1 |
| --- | ---: | ---: |
| Speed | 2.031 m/s | 1.927 m/s |
| Full stride | 1.625 m in 800 ms | 1.464 m in 760 ms |
| Both feet off the floor on successive steps | 45 and 50 ms | 20 and 40 ms |
| Peak clearance under the lower sole in those flights | 12.9 and 15.0 mm | 11.5 and 14.7 mm |
| Maximum left and right swing height | 165 and 118 mm | 112 and 81 mm |
| Lowest pelvis height as a fraction of standing height | 78.2% | 75.3% |
| Peak normal force in body weights | 3.42 | 3.23 |
| RMS body displacement across the raw seam, after removing travel | 68.6 mm | 46.2 mm |

The [measurement report](report.json) includes every short zero-load sample. The table counts sustained flights with both soles clear by at least 9 mm at the peak and zero reported support for at least 20 ms. The full geometry of each foot includes two capsules. Floor contacts are queried at 200 Hz. No hands, knees or other body parts supply support in these intervals. A low, forward lean is visible, and the head briefly falls below the lab's standing-height test. The renderer smooths the residual seam independently. Rendered samples and blends can differ from these source measurements.

## Reproduction

From the web directory, run `node --no-wasm-tier-up training/sprint-export.mjs --check`. This reloads [the learned parameters](published.json), resets the original rig, rolls it forward from rest, verifies both complete trial records, and compares the binary bank and stride constants byte for byte. The teen's existing walk spans two strides per phase revolution, so its TypeScript constant is twice the measured distance.

The trials use the deployment rig and frozen walk network with its own authored traits, muscle limits, actuator filtering and contact solver. A small bilateral feedback layer learns from velocity, balance, joint motion and foot loading. A second layer activates at higher speed. A radial basis layer refines the motor outputs from proprioceptive observations. The speed request is deliberately above the walk network's training range. Neither limb targets nor a touchdown timetable are supplied. The search scores speed, alternating unsupported intervals, power, posture and agreement between recurring stances. A local sensitivity fit improves the selected weights. The exported 50 Hz samples include the real endpoint, with no edits to solved limbs or root motion.

## Scope

These clips are for the reduced renderer. The original selected sprint policies accelerate into a loss of balance if left in continuous control beyond the recorded window. On the uncapped continuation, the lab detects head height below half the standing value 0.74 seconds after the teen clip and 0.48 seconds after the premium clip. A new control policy would require independent tests on turns, impacts and terrain before promotion to live physics.

## Recovery experiment

An additional [feedback policy](recovery.json) was trained separately. A linear classifier identifies states preceding the fall from body orientation, velocity, joint angles and foot positions. It blends a second learned motor residual with the original controller. No playback frame index or timing cue is passed to the classifier.

Run `node --no-wasm-tier-up training/sprint-balance.mjs --verify` for the [measured continuations](continuation.json). Only the far wall was moved from x = 12 m to x = 36 m. The original unassisted trials reproduced exactly on that floor. Starting from rest, the teenager reproduced every exported pose, then covered 18.744 m forward in another 10.4 s. Premium needed the classifier to take over 0.20 s before the recorded endpoint and covered 14.650 m over its next 10.4 s. Both stayed on their feet. The recovery is a return to fast stepping, and the renderer still uses the original unaltered sprints. These are deterministic training trials on level ground.
