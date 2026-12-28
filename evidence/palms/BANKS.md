# Teenager climbing on Banks

This follow-up uses the same 52.6 cm five-face bank, elevated side stone and hoodie teenager as the earlier Load2 demonstration. The total horizontal run is 2.69 m. The fourth face rises 13.2 cm over 52 cm. The original 200 Hz physics, 50 Hz gait control, measured sole-height estimate, reaction to falling, joint strengths and motor limits are unchanged. The launch from the earlier demonstration was excluded from training.

## Evaluation

Every final test starts from reset, runs for nine simulated seconds and uses a seed from the upper half of the 32-bit range. Training and selection use the lower half. The same launch, target and terrain are supplied to all controls. One group varies the launch by ±10 cm along the approach, ±12 cm laterally and ±0.045 rad in heading. A second also varies the vertical terrain scale by ±4%, the speed factor by ±0.055, the target lateral position by ±8 cm, and the side stone's position and height by up to 2.5, 2.8 and 3.2 cm before scaling.

A completion requires at least 0.4 seconds of upright deck loading and an upright finish. A clean completion additionally requires zero stun, no recorded fall and less than 50 ms of trunk load. In the table below every hand measure also requires a clean completion. All plant metrics stop at the first upright deck load.

* Support requires a continuous 50 ms powered plant and 8 N·s of upward impulse. A qualifying hand needs at least 6% body weight, supporting arm torque above 1 N·m, low slip, concurrent leg support and clearance under the body.
* Substantial support raises the minimum plant to 120 ms and the impulse to 20 N·s. It also requires at least 3 J of positive shoulder and elbow work.
* A loaded rise requires support plus at least 2 cm forward and 1 cm upward pelvis travel simultaneously from the start of a continuous powered plant.
* A substantial rise combines substantial support, a loaded rise and a peak upward displacement of 2 cm within a powered plant. A stricter test asks for 4 cm forward and 2 cm up simultaneously.

The aggregate tests use maximum continuous duration and total powered impulse and work. A separate replay checks how often these thresholds occur on a single continuous plant. Pressure and work document what occurred while moving. They do not establish that the hand alone moved the body. Paired ablations keep each start fixed to measure the effect of removing specific learned controls.

## Learning procedure

The controller selects an approach once at the first locally sensed side surface. The inputs are body-relative surface samples, measured loads, joint and body state and the relative target position. The chosen shared arm and trunk correction then runs on current observations. A separate bilateral response can adjust existing motor actions after measured palm pressure. The live model contains trees and weight arrays. It has no level labels, start IDs, action sequences, motion clips, support anchors or clock inputs.

1. The initial 384-approach comparison evaluated ten possibilities from identical naturally reached observations. Every candidate kept the same Load2 pressure response. The empty approach in this comparison still has that response. Load2 yielded 135 finishes and 24 clean supported finishes. Broad1 alone yielded 104 finishes and 61 clean supported finishes. The two alternatives exposed a trade-off between accepting weight and preserving upright balance.
2. Forty generations of paired perturbations to Broad1 sought stronger rises. The 72-start validation panel retained the original. The final search centre and a candidate from the most successful individual training trial entered the next comparison as alternative weights. An exact duplicate of Broad1 was replaced by the arithmetic mean of that learned layer and the learned Broad3 arm-only layer.
3. The second comparison covered 1,152 new starts, with shape and speed variation on 22% of cases. Three channels scored completion, powered support and rise. Subtracting the mean across alternatives on each launch gave the trees relative benefits to predict. Four-fold cross-validation selected the calibration and depth. The two calibrations give different weight to completing safely and carrying weight while moving.
4. The pressure search used one third successful load-bearing approaches, one third failed load-bearing approaches and one third fresh launches in the main batch. A separate 112-start panel evaluated changes against the frozen Load2 response. None of the 40 generations improved that panel's score. All finalists retained the original Load2 pressure weights. No pressure correction can act before its measured force threshold is crossed.
5. A separate 240-launch lower-half panel selected the candidate before any final holdout was evaluated. The compact pilot won with 87 completions, 85 clean, 20 clean supported and 7 substantial. Load2 yielded 80 completions, 80 clean, 13 clean supported and 1 substantial. These numbers guided model choice. The two larger models are secondary comparisons in the final evaluation.

Offline branching only avoids recomputing physical prefixes before a candidate can act. Training comparisons may stop early after falling or after a successful finish and target contact. The final scores and single-plant audits use full-length replays from the original starting floor.

### Selected checkpoint

`banks-candidate.json` contains the selected pilot's 24 trees and five candidate approach layers along with the unchanged pressure weights. Each tree makes at most six comparisons when a side surface first comes into range. The candidate layers came from Broad3, Broad1, Edge1, Broad3 with its trunk output removed, and the preceding Path experiment. All were fitted using the teenager. The serialized policy is about 31 KiB.

The final controls restore the unmodified gait, restore the original arm actions only, remove the post-contact pressure correction only, or use the complete earlier Load2 policy. The measured sole-height estimate, physical bank, starting pose, target, limits and rig are always matched.

## First independent test

The following totals cover 384 new starts on the original bank and 384 with geometry and approach changes. The substantial and rising columns use the aggregate thresholds defined above.

| Controller | Finished | Clean | Clean support | Substantial | Loaded rise | Substantial rise |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Compact selector | 289 | 285 | 79 | 25 | 9 | 2 |
| Earlier Load2 | 291 | 288 | 39 | 5 | 3 | 2 |
| Original gait | 176 | 169 | 11 | 2 | 0 | 0 |
| Original arm actions | 193 | 184 | 16 | 5 | 0 | 0 |
| No pressure response | 272 | 264 | 49 | 7 | 0 | 0 |
| Larger safety selector | 302 | 298 | 52 | 19 | 4 | 1 |
| Larger support selector | 290 | 287 | 70 | 24 | 5 | 1 |

Compared to Load2, the compact selector gained 59 completions and lost 61, with 66 new clean supported finishes and 26 lost. Substantial support improved on 24 starts and regressed on 4. The difference in loaded rises was smaller, with 7 gained and 1 lost. Those figures do not establish an improvement in large rises.

Of the 79 clean supported runs, 77 also made physical target contact. There were 48 clean supported climbs on unchanged Banks and 31 with shape changes. In 8 of the 79, all four primary controls failed to finish. Most of this behaviour involves taking weight and recovering. The median powered contact interval total was 175 ms with 23.57 N·s, 7.25 cm of integrated forward travel and 2.08 cm of settling. Only 14 of these 79 had positive net vertical motion summed across the powered intervals.

The single-plant replay rechecked each clean supported outcome with 200 Hz measurements. Requiring duration, impulse, motor work and motion on one uninterrupted hand reduced the compact selector's support, substantial support, rise and substantial rise totals to **72, 15, 7 and 1**. Load2 recorded **34, 5, 2 and 2**. The rise threshold of four centimetres forward and two upward within one substantial plant was reached once by the compact selector and twice by Load2.

### Selected replays

These fixtures use the compact policy and an entire measured launch, including the perturbed collision geometry. The indices are zero-based rows of the shape group in `banks-holdout.json`. Replays illustrate a mechanism and were chosen after evaluation.

| File | Row and seed | Evidence |
| --- | --- | --- |
| `banks-brace.json` | 245, 3006850351 | A left plant from 5.520 to 5.790 s carries 57.78 N·s, with 15.43 J of positive arm work and 7.7 mm of slip. The pelvis advances 6.71 cm and rises 5.95 cm in that plant. First deck load at 7.885 s and left-hand hit at 8.495 s. Raw, original arms and no-pressure fail. Load2 crosses earlier by clearing the stone without a powered plant. Summing all supported intervals gives negative vertical travel despite the individual lift. |
| `banks-lift.json` | 73, 2955210149 | A left plant from 4.925 to 5.240 s carries 92.70 N·s. The pelvis rises 8.42 cm while moving back 7.49 cm. This is a vertical recovery. All four primary controls fail the nine-second test. First deck load at 8.525 s and left-hand hit at 8.935 s. |
| `banks-recovery.json` | 108, 4034338233 | 835 ms of powered contact in several bouts carries 135.44 N·s. Braking and balance recovery precede the climb. All six comparison policies fail. First deck load at 8.235 s and left-hand hit at 8.715 s. |

Extending these same physical trials to 12 seconds changes several control outcomes. The actor with the compact selector remains upright on deck in all three. All four primary controls still fail on `banks-lift`. On `banks-brace`, the original gait and no-pressure controls recover late. On `banks-recovery`, the original gait, original arms and earlier Load2 eventually reach the deck. All counts above use the original nine-second horizon.

## Second independent test

A follow-up asked whether more weight on rising during a plant would improve transfer. The fit used the four shared alternatives Broad3, Broad1, Edge1 and Broad3 arms-only across the 1,536 original lower-half training observations. The movement channel gives extra credit for motion during a substantial powered plant. The controller uses 40 trees with at most eight comparisons per tree. It shares the same Load2 pressure response.

The next table uses 512 different launches, half with shape changes. Both selectors faced the exact same starts. The restored arms and no-pressure rows in this table refer to the new rise-weighted selector.

| Controller | Finished | Clean | Clean support | Substantial | Loaded rise | Substantial rise |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Rise-weighted | 187 | 184 | 51 | 20 | 4 | 3 |
| Compact | 172 | 169 | 42 | 17 | 8 | 4 |
| Earlier Load2 | 196 | 191 | 31 | 4 | 3 | 0 |
| Original gait | 111 | 107 | 3 | 1 | 0 | 0 |
| Original arm actions | 125 | 120 | 14 | 2 | 0 | 0 |
| No pressure response | 166 | 164 | 31 | 6 | 1 | 0 |

Requiring all thresholds on the same unbroken hand plant gave the following counts out of 512.

| Controller | Clean support | Substantial | Loaded rise | Substantial rise | ≥4 cm forward and ≥2 cm up on substantial plant |
| --- | ---: | ---: | ---: | ---: | ---: |
| Rise-weighted | 45 | 11 | 4 | 1 | 1 |
| Compact | 37 | 10 | 6 | 3 | 3 |
| Earlier Load2 | 29 | 2 | 1 | 0 | 0 |

For showing actual loaded rises I would use the compact policy. It is about a quarter of the larger model's serialized size and produced several sustained single-plant rises. For completion with general hand support, the rise-weighted policy performed better on this second set. On the 256 shape changes alone its 100 total finishes fell short of Load2's 113. The compact policy finished 89. The small number of simultaneous strong rises leaves their relative frequency uncertain.

### Additional verified launches

* **`banks-steady.json`** uses the compact selector on altered row 137, seed 2346457700. Two left-hand plants show a distinct upward motion during real support. From 6.100 to 6.420 s the hand carries 78.33 N·s, receives 6.15 J of positive arm work and slips 6.1 mm. The pelvis advances 4.72 cm, reaches 5.18 cm peak rise and ends 4.32 cm higher. From 6.630 to 6.820 s it advances 4.51 cm and rises 2.20 cm under 27.19 N·s. The full approach includes earlier settling. Net signed motion summed across all 935 ms of powered support is downward by 10.35 cm. First standing deck load occurs at 8.005 s, with a left-hand hit at 8.655 s. The matched original gait, original-arm and no-pressure controls all fail even at 12 s. Load2 crosses.
* **`banks-press.json`** uses the rise-weighted selector on unaltered row 236, seed 3150839913. The 5.345–5.585 s left plant carries 67.44 N·s with 15.94 J and 8 mm slip. Pelvis motion is 4.48 cm forward and 4.86 cm upward. Raw, Load2 and no pressure miss the nine-second criterion. Original-arm actions succeed. First standing load occurs at 6.795 s and the hit at 7.615 s.
* **`banks-tall.json`** uses the rise-weighted selector on altered row 196, seed 2567405217. The left plant from 6.315 to 6.585 s carries 74.01 N·s and accompanies 12.80 cm rise and 5.85 cm advance. Positive arm work on that particular plant is only 1.27 J, below the single-plant substantial threshold. Original-arm and no-pressure controls fail through 12 s, while raw and Load2 cross. First standing load at 8.225 s precedes a left-hand hit at 10.640 s, outside the original evaluation horizon.

## Reproduction

Run in `web/`. The names below are the files in `evidence/palms/`. Four CPU workers are used for simulation.

For the quick regression, run `node --no-wasm-tier-up tests/incline-banks.mjs`. It uses one process to check the `steady` and `catch` assets, replay both through 12 seconds, verify 9,600 live solver steps against offline results, and inspect the actual powered left-hand contacts. The matched controls use the same compact policy as the exported fixture, including on the second test where the main experimental policy was different.

```sh
node training/palms-bank-sample.mjs banks-local '{"count":384,"seed":644750,"alter":0.18}'
node training/palms-see.mjs banks-approach '{"source":"broad-banks","withPressure":"load2/best","warm":"broad1/best","fixed":true,"publicLaunch":true,"quick":true,"objective":"sustain","knobs":"all","reps":12,"refine":8,"panel":72,"check":8,"pop":16,"gens":40,"seconds":9,"elite":0.12,"sigma":0.062,"noise":0.2,"carry":0.25,"alter":0.14,"seed":46532019}'
node training/palms-bank-fit.mjs banks-local banks-pilot '{"menu":[2,3,4,5,8],"trees":24}'
node training/palms-bank-sample.mjs banks-varied '{"count":1152,"seed":2054401,"alter":0.22,"extra":["press-path/best","banks-approach/best","banks-approach/center","banks-approach/film"]}'
node training/palms-bank-fit.mjs banks-varied banks-model '{"menu":[2,3,4,5,6,7,8,9],"trees":32,"safety":1.02}'
node training/palms-bank-pressure.mjs banks-pressure banks-model '{"seed":750848,"gens":40,"panel":112,"check":8,"sigma":0.055}'
node training/palms-bank-fit.mjs banks-varied banks-carry '{"menu":[2,3,4,5,6,7,8,9],"trees":32,"safety":1.01,"support":true}'
node training/palms-bank-race.mjs banks-candidate '{"seed":857231,"count":240}'
node training/palms-suite.mjs banks-holdout '{"source":"broad-banks","model":"banks-candidate","seed":1023947,"count":384,"seconds":9,"tests":["launch","shape"],"pilot":false,"others":["load2/best","banks-candidate-no-pressure","banks-model","banks-carry"]}'
node training/palms-bank-check.mjs
node training/palms-bank-report.mjs banks-holdout
node training/palms-holdout-parity.mjs banks-holdout 2
node training/palms-bank-contacts.mjs banks-holdout
node training/palms-bank-select.mjs banks-holdout shape 245 banks-brace
node training/palms-bank-select.mjs banks-holdout shape 73 banks-lift
node training/palms-bank-select.mjs banks-holdout shape 108 banks-recovery
node training/palms-bank-extend.mjs banks-brace banks-lift banks-recovery
node training/palms-bank-fit.mjs banks-varied banks-rise '{"additional":"banks-local","menu":[2,3,4,5],"focus":true,"safety":0.975,"trees":40,"features":19,"shapes":[[5,28],[6,15],[8,9],[7,20]],"seed":3084117}'
node training/palms-suite.mjs banks-fresh '{"source":"broad-banks","model":"banks-rise","seed":61435144,"count":256,"seconds":9,"tests":["launch","shape"],"pilot":false,"others":["load2/best","banks-rise-no-pressure","banks-candidate"]}'
node training/palms-bank-check.mjs banks-fresh
node training/palms-bank-report.mjs banks-fresh
node training/palms-holdout-parity.mjs banks-fresh 2
node training/palms-bank-contacts.mjs banks-fresh 'learned,load2/best,banks-candidate'
node training/palms-bank-select.mjs banks-fresh shape 137 banks-steady banks-candidate
node training/palms-bank-select.mjs banks-fresh launch 236 banks-press
node training/palms-bank-select.mjs banks-fresh shape 196 banks-tall
node training/palms-bank-extend.mjs banks-steady banks-press banks-tall
```

For a live fixture run `node training/palms-export.mjs banks-steady ../public/your-name.json` and pass the resulting config to the existing `Incline` constructor. Keep the stored unsigned seed for an exact replay. The test suite also verifies two starts per stratum for each of the trained, original and restored-arm variants in the live worker class against the offline simulation at every control tick. The two evaluations add up to 43,200 live solver steps for this parity check alone.
