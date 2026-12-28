# Eyes and neck control

The [close encounter](compare-contact.mp4) and [yard chase](compare.mp4) compare the original neck control on the left with the learned control on the right. Two separate simulations start from matching conditions with the same seed. Each includes all eleven pursuers, with the others hidden for inspection. Each pair replays the first 3.12 seconds. The close encounter uses the combat model and starts the eleven bodies in a ring 1.63 to 1.89 metres from the pilot. The chase uses standard start positions and locomotion. Both columns have the new eyes.

The [calibration clip](target.mp4) checks eye movement at a known target with the head fixed. The orange marker represents the input for this diagnostic only. The [chase close-ups](closeups.mp4) show unmodified neck control in the shared solver. Each camera stays attached to one face so the eyes are easy to inspect.

## Eye fit

The premium hoodie has authored eye nodes. The other ten original GLBs have painted sclerae or painted pupils. Each extra pair uses a single 512-triangle surface in the `Head` bone's frame. In the bind pose, the runtime projects individually measured lid margins onto that rig's skin. The shader positions the two irises independently on the corneas, with coloured fibre, vein, corneal haze, catchlight and lid shading. The original texture and GLBs stay untouched. Surface placement is calibrated for these exports and must be checked again if the models are replaced. The reduced crowd meshes retain their baked faces at distance.

The head can fall faster than an eye can move. The eyes stay inside their sockets even in a sudden turn. Outside the field of regard, they roll toward the player as far as possible. A face looking at the floor or turned away will lose eye contact. `metrics.json` records the alignment of the actual eye nodes with the player in 225 frames from seed 8. The reported field is conservative at the limits.

## Simulator

The optional `attention` query parameter enables a small trained residual over each original actor's three neck motor requests. It samples the player direction in the skull frame, body motion and the original character traits. Its outputs pass through the usual controller filter, asymmetric torque and joint limits. It has no direct control of body motion or contact forces. Knocked-out and fallen walkers keep the original actor. There is no authored head animation. A weak neck cannot support the head indefinitely under a forward load.

The offline reward credits player visibility, head motion, staying up and closing distance. A second round includes hand and mouth impacts and grips. The final search runs in a full 11-rig yard and learns when to cede control to the original actor. The exported checkpoint is [team/latest.json](team/latest.json). It has 33 motor coefficients and nine coefficients for weighting the original motor requests. Recovery and walking policies keep their original weights.

## Measurements

Seed 8 in the shared yard gave 2,475 head samples per trial, with the actual eye nodes measured on the posed skins. Both eyes could aim at the player in [410 samples before](metrics.json) and [653 after](metrics-attention.json). In every such sample the larger of the two angular errors stayed below 1°. The following larger evaluation estimates the eye line using the head collider and socket limits. Its denominator includes fallen and turned-away frames. Neither test checks for objects occluding the player.

| Matched single-body trials | Original | Learned |
| --- | ---: | ---: |
| Player within gaze limits during 88 approaches | 33.7% | 43.7% |
| Closing speed in those trials | 0.359 m/s | 0.359 m/s |
| Player within gaze limits in 88 close encounters | 67.9% | 78.1% |
| Total hand impacts / mouth impacts / grips | 204 / 10 / 141 | 199 / 19 / 159 |
| Mean damage per close encounter | 12.25 | 13.18 |
| Standing at 13 s in 80 knockdowns | 77 | 77 |
| Mean time to regain stance among those who did | 5.65 s | 5.65 s |

The [individual trials](paired3.jsonl) use eight starts per body in each test. Repeating the evaluation with the exported weights reproduced all 256 paired records byte for byte. The [per-character report](paired-verified.txt) excludes unsuccessful get-ups from mean recovery time. The crawler is excluded from get-ups. Visibility measurements skip the first 0.3 seconds. Closing speed measures the reduction in distance at closest approach divided by total time. The builder's usable gaze increased from 29% to 53% of approach time, the mutant's from 74% to nearly 100%. The office worker's remained low at 5% on approach, improving from 39% to 76% at close range. Roll variation was similar across the cast, with more variation in pitch during approach.

| Full yard with 11 bodies, 18 matched starts over 14 s | Original | Learned |
| --- | ---: | ---: |
| Player within gaze limits, chase | 20.2% | 27.3% |
| Player within gaze limits, combat | 20.1% | 26.2% |
| Distinct pursuers reaching the player, chase total | 28 | 26 |
| Distinct pursuers reaching the player, combat total | 31 | 30 |
| Pursuers reaching the top of the ramp, chase / combat | 44 / 49 | 42 / 42 |
| Mean speed, chase / combat | 0.523 / 0.530 m/s | 0.522 / 0.519 m/s |
| Falls / regained stance, combat | 100 / 31 | 113 / 41 |
| Combat damage / grips | 315 / 12 | 256 / 20 |

The [first six seeds](yard3.jsonl) and [twelve additional starts](yard-check.jsonl) improved gaze in 34 of 36 paired trials. These are short, variable physical simulations. Reaching the player requires contact. The close-range improvements did not consistently transfer to crowd combat. Keep the learned mode optional while testing longer chases and larger samples. The visual eye fit runs independently.

## Runtime cost

The [local checks](checks.txt) measured 2,000 samples after a 400-iteration warm-up in Node. Eleven eye updates took a median of 0.025 ms per frame. Eleven neck updates took a median of 0.010 ms per control tick. Both benchmarks use fixed body poses and exclude solver, rendering and loading costs. The fitted corneas add ten draws and 5,120 triangles across this full-detail cast. The original premium eye geometry is unchanged. The checks verify pupil direction in the shader inputs as well as the rotations of the eye nodes.

## Reproduce from the web directory

```sh
npx tsc --noEmit
node tests/gaze.mjs
node tests/eyes.mjs
node tests/skin.mjs
node tests/attention.mjs
node tests/gaze-sheet.mjs target
node tests/gaze-sheet.mjs film
node tests/gaze-sheet.mjs solver attention
node tests/gaze-sheet.mjs compare
node tests/gaze-sheet.mjs compare contact
```

The WebGL evidence scripts run a temporary local server, an isolated headless Chrome profile and FFmpeg. They work entirely on the included assets. For Chrome outside its usual macOS location, set the `CHROME` variable.

```sh
GENS=38 POP=14 REPS=11 node training/attention-search.mjs repeat1
GENS=28 POP=14 REPS=11 LEN=4.25 SEED=87761 CONTACT=1 SCALE=.73 node training/attention-search.mjs repeat2 ../evidence/gaze/repeat1/latest.json
GENS=12 LEN=10 POP=10 REPS=2 node training/attention-team.mjs repeat3 ../evidence/gaze/repeat2/latest.json
node training/attention-eval.mjs ../evidence/gaze/repeat3/latest.json 8 repeat
node training/attention-yard.mjs 7,8,27,81,181,367,316,444,552,612,831,991,1024,5021,8072,8041,1274,932 14 ../evidence/gaze/repeat3/latest.json
```

`training/attention-export.mjs` copies a selected checkpoint's coefficients into `src/attention.ts`. The original policies, rig files and character settings are separate.
