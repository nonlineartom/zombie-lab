# The teenager on a pile of resting bodies

In the body-ramp trials the hoodie teenager is the only powered walker. The separate eleven-body search keeps the other ten walkers active with their pre-existing policies. The earlier stalker experiments are archived. Some of the five resting bodies use that tall mesh. All their motor gains and forces are zero throughout the drop and the climb.

[48 cm, five bodies](http://localhost:4173/horde.html?ramp=hands) · [51 cm, three bodies](http://localhost:4173/horde.html?ramp=three) · [55 cm, five bodies](http://localhost:4173/horde.html?ramp=push)

The browser runs the simulation from the initial conditions. R replays the same launch. N varies the approach. Original gait and Remove pile are matched controls that preserve the start. The game runs at half speed by default on this page. All times in the results below are simulated seconds.

## What was learned

[HandSupport](../../web/src/handSupport.ts) adds 210 shared weights to the original motor controller. Each side reads 21 features including estimated sole height, local speed and tilt, hand and foot positions, pressure on both hands, and distance to the target. The outputs modify shoulder, elbow, spine, hip, knee and ankle actions. The original simulator still applies strength, reaction delay, effort and joint limits. The walker receives no desired foot coordinates, actor ID, time in episode, route or sequence of poses.

[Evolutionary search](../../web/training/ledge-train.mjs) retains high scoring approaches and a second collection of varied outcomes, indexed by measured progress, vertical gain and length of support. Some children descend from a varied outcome even if it scored below the best. Scoring includes loaded contact, support from more bodies, upright progress and time on the deck. The `push` objective also rewards travel and rise during powered contact. A candidate is restarted from rest to verify its result.

Before release the bodies settle under gravity for 1.6 s. The browser and trainer preserve their velocities and free joints. They can roll or yield to the walker. The program rejects initial inter-body penetration deeper than 4 mm. These trials contain no invisible stairs, hand targets, root adjustments or added pulling forces.

## What the sensors measured

| Selected run | Feet loaded on different bodies | Longest powered plant | Hip rise during a plant | Positive arm work during support | Longest upright hold |
| --- | ---: | ---: | ---: | ---: | ---: |
| [48 cm](first-teen-controls.json) | 3 | 285 ms | 9.0 cm | 51.0 J | 3.810 s |
| [51 cm](mount51-controls.json) | 3 | 345 ms | 8.6 cm | 53.2 J | 3.000 s |
| [55 cm](grasp55-controls.json) | 3 | 250 ms | 6.0 cm | 46.5 J | 3.955 s |

Each of these starts includes a stumble and the original 1.48 s loss of strength before recovery. Time on the deck requires the pelvis within its footprint, head and pelvis above the posture thresholds, an upright torso and a real foot carrying at least 10% body weight on the top. Reaching the player during a fall is recorded separately. A body counts as used when a foot receives over 10% body weight from it above 7 cm, while the walker is upright.

The HUD's longest palm contact can include passive support. The stricter [200 Hz audit](../../web/training/ledge.mjs) excludes stun, low posture and appreciable torso load. It requires more than 9.5% body weight on the deck through the hands, over 7% on the measured hand and active torque in that arm. The continuous plant restarts when contact shifts over 5 cm. Rise is maximum hip elevation gained during a plant. Arm work sums positive actuator power while supported. Leg effort can contribute to the rise.

## Counterfactuals and repeatability

| Longest upright hold in seconds | Full correction | Original gait | Original arm commands | No palm readings | Bare box |
| --- | ---: | ---: | ---: | ---: | ---: |
| 48 cm | 3.810 | 0 | 0 | 0 | 0 |
| 51 cm | 3.000 | 0 | 3.420 | 0 | 0 |
| 55 cm | 3.955 | 0 | 0 | 3.890 | 0 |

Removing the pile stopped all three. The 51 cm run can succeed with original arm commands and the 55 cm run can succeed without palm readings. Only the selected 48 cm case failed all four controls. A single successful demonstration does not establish a general skill.

Each run also received 96 perturbations. Twenty-four trials each used independent X and Y jitter within ±0.2 mm, ±2 mm, ±2 cm and ±6 cm, with yaw jitter bounded by 0.37 times the displacement amplitude in metres, in radians. Requiring 0.4 s upright, the three controllers scored **6, 0 and 1 out of 96**, respectively. A [57 cm experimental run](high57-controls.json) scored zero on this transfer test and is excluded from the browser controls. The [incline curriculum](../palms/README.md) separately tests generalisation to different ground profiles.

## A 2.05 m reach

[Live experiment](http://localhost:4173/horde.html?ramp=boost) · [Two camera angles](../mobile/Teenager-High-Reach.mp4) · [Contact trace and controls](teen205-audit.json) · [Browser resets](boost-browser.jsonl)

In the selected run the teenager stays upright and loads the office worker, then the nurse. His left hand touches the player at 4.980 s. At that instant the right foot carries 67% of his weight through the nurse at 15.3 cm above ground, with zero load on the ground. The pelvis is 14.7 cm above its resting height. The gold circle in the detail view shows the bottom of the player's physics cylinder, 15 cm above the deck. It extends beyond the visible boots. The green ring identifies support.

The [independent contact measurement](../../web/training/reach-load.mjs) checks both forces in the same solver substep. It records 13 such steps with a combined impulse of 4.40 N·s. The longest continuous interval was 50 ms, with 65 ms total. He stays below the ledge. The result is a brief hit, with no latch or ascent. The highest 20 ms average positive motor power was 14.50 W/kg. No stun, fall, excess motor force or applied external force was detected.

He missed in six paired runs with the same approach. They retained the original gait, restored arm outputs only, removed both bodies, made the learned reach accessible from the floor with both bodies removed, or removed either body separately. On **96 new approaches** using the browser's N distribution he loaded both bodies 77 times and never hit the player. None of the 96 original-gait or 96 ungated bare-ledge controls hit either. Details are in `teen205-new-0.json` through `teen205-new-5.json`. The best fresh gap estimate was 20.6 cm.

A separate attempt to generalise the five-body 48 cm ascent used the [family search](../../web/training/ledge-family.mjs) and 96 new paired launches. The original walk and the published weights each succeeded once, on different starts. Both new sets of weights failed every launch. The lab retains the previously published weights. The six shards are named `family-check-0.json` through `family-check-5.json`.

## Reproduce

Run the following from `web/` to verify the high reach. The search below uses fresh output names and preserves the archived checkpoints. The public `teen205.json` experiment checkpoint is a copy of `edge205-3.json` in this evidence directory.

```sh
node --no-wasm-tier-up tests/teen-boost.mjs
node scripts/export-teen.mjs --check
node --no-wasm-tier-up training/teen-boost.mjs again-stand-knee-pressure '{"shape":"knee","policy":"pressure","count":166,"height":2.05,"rng":3778562,"seconds":6.5}'
node --no-wasm-tier-up training/ledge-train.mjs again-hook1 again-stand-knee-pressure '{"goal":"high","gate":0.061,"range":0.938,"seed":9453,"n":720,"roll":1.41,"amp":1}'
node --no-wasm-tier-up training/ledge-train.mjs again-catch205-1 again-hook1 '{"goal":"high","gate":0.061,"range":0.938,"seed":478747,"n":790,"roll":1.69,"amp":0.46,"init":true}'
node --no-wasm-tier-up training/ledge-train.mjs again-edge205-3 again-catch205-1 '{"goal":"loaded","gate":0.061,"range":0.938,"seed":18386,"n":940,"roll":1.72,"amp":0.039,"init":true}'
node --no-wasm-tier-up training/boost-audit.mjs again-edge205-3
for shard in 0 1 2 3 4 5
do
  node --no-wasm-tier-up training/boost-audit.mjs again-edge205-3 "{\"count\":96,\"every\":6,\"from\":$shard,\"seconds\":8}"
done
```


Run these commands from `web/`. Each saved take retains the training source, seed, objective and search budget. The 48 cm, 51 cm and 55 cm candidates first appeared at search iterations 30, 104 and 809 respectively. The stored weights suffice for all verification and control runs.

```sh
for trial in first-teen mount51 grasp55 high57
do
  node --no-wasm-tier-up training/ledge-audit.mjs "$trial"
  for shard in 0 1 2
  do
    node --no-wasm-tier-up training/ledge-audit.mjs "$trial" 32 "$shard"
  done
done
node tests/teen-results.mjs
node scripts/export-teen.mjs
node --no-wasm-tier-up tests/teen-hands.mjs
npx vite build
node --no-wasm-tier-up tests/live-ramps.mjs hands walk hands-bare three base51 three-bare push base55 push-bare
```

To repeat the 51 cm search independently, retain the published run and write to a fresh name.

```sh
node --no-wasm-tier-up training/ledge-train.mjs repeat51 highland51 '{"goal":"push","range":2.23,"gate":-0.03,"roll":5.49,"recover":3.52,"seed":7584884,"amp":0.51,"n":550}'
```
