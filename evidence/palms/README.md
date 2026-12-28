# Teenager on broken inclines

These are experiments with the original hoodie teenager, rig 5. The character still has full left arm strength, 10% right arm strength and completely slack arms when upright far from the target. It can trip, stall, or fall. All subsequent research here uses this rig. Earlier unselected logs from the initial apparatus checks have been retained.

## Live fixtures

| Launch | Terrain | Measured result |
| --- | --- | --- |
| `?ramp=bank` | 49.1 cm over 1.30 m, three sloped faces, two lips, steepest face 37.3° | 0.905 s of braced contact. A 1.48 s stun precedes recovery. Upright on deck at 8.220 s and a left-hand hit at 8.775 s. |
| `?ramp=advance` | 23.571 cm over 1.14 m, steepest face 23.7°, 70.35 cm side stone | 1.045 s of braced contact and no stun. One left-hand plant at 4.330–4.590 s accompanies 21.9 cm forward and 10.2 cm upward pelvis travel, 1.26 cm palm slip. Upright on deck at 4.790 s and a right-hand hit at 6.055 s. |

Both are selected successes. Append `&bare` for a matched start on the same geometry with shoulder and elbow actions from the original neural network. Neither control gets onto the deck at these launches. The offline `raw` ablation removes every correction. Removing just the pressure response from Advance leads to a retreat and a later successful retry, with first contact delayed by 1.625 s.

The live JSON contains collision box poses, surface profiles for sensing, initial conditions and learned matrices. The worker runs a fresh solver. No sampled actions, trajectories or hand attachments are used.

## What counts as a plant

MuJoCo runs at 200 Hz. At each step, contact forces on the actual hand capsule are projected vertically in world space. A plant requires a surface normal with upward component at least 0.30, 6–350% of body weight supported, tangential slip below 0.48 m/s, simultaneous loaded foot or shin, a clear head and pelvis and less than 10% vertical trunk load. A vertical wall brush, player touch or hand on the floor cannot score. Consecutive 25 ms bouts on one hand count toward the live plant total. The display gives the longest single continuous plant and the largest pelvis rise during one plant. Aggregate durations count a simultaneous two-hand brace only once.

The `active` measure excludes the original model's stun interval. The more restrictive `motor` measure also requires more than 1 N·m of absolute shoulder and elbow actuator torque on the supporting arm. Advance has 1.035 s and 190.93 N·s under this test. This separates a powered plant from a purely passive catch. Forces and work are observations. They do not prove the hand alone caused a particular displacement.

The early Bank checkpoint keeps the original platform observation, which changes from floor to deck when the root crosses the lip. A later curriculum uses `reference: "soles"` to smooth the vertical position of currently loaded sole contacts into the local floor estimate. This changes the neural observation without changing physical height, strength or collision geometry.

## Transfer and limitations

The 32 new Bank starts in `teen-transfer.json` vary x by ±10 cm, y by ±12 cm and yaw by ±0.045 rad. Twenty-three made sustained unstunned palm contact. None completed the climb. Advance also has weak transfer. In `advance-transfer.json`, 26 of 36 fresh starts produced a sustained unstunned palm, 2 stood on the deck, and none did both. Extra tests with altered speed, launch, stone and face heights found 2 assisted finishes in 36 trials. These tests use at least 50 ms of continuous unstunned contact and 8 N·s total upward impulse for the arm metric, with 0.4 s of upright deck loading and an upright finish for completion.

The identical Advance matrices also crossed a different five-face, 45.4 cm bank on a selected launch in `teen-switch.json`. One 135 ms powered plant accompanied 10.55 cm upward and 6.05 cm forward travel. The original gait crossed this particular course too. Additional pressure training in `teen-switch-press.json` produced a 215 ms plant with 58.9 N·s, 6.2 mm slip and 7.49 cm of rise. Fresh launches on the five-face course still rarely combine a useful hand plant with a successful finish.

## Reproduction

Run from `web/`. The parity test compares every control tick, both sets of poses and velocities, deck and palm telemetry, and original actuator bounds for both live fixtures and controls.

```sh
node tests/incline.mjs
node training/palms-lab.mjs ../evidence/palms/teen-advance.json
node training/palms-audit.mjs side1/success1 teen-advance 9
node training/palms-audit.mjs teen8/film teen-crawl 11
node training/palms-branch-test.mjs
```

The branch test checks that restoring a physically reached state before the first relevant sensory input exactly reproduces full episodes. This only accelerates offline search. The audit always starts at time zero. The training folders include `init.json` with settings, original weights and random seeds. `palms-learn.mjs` evolves inherited terrain, pressure or balance matrices with common starts, mirrored mutations and an archive of distinct physically supported outcomes. `palms-see.mjs` explores wider local surface sensing under varied starts. Fitness includes sustained loaded contact, low slip, forward and upward progress and a standing finish.

## New launch tests

The five-face path rises 42.6 cm over 2.47 m. A wider, 144-parameter arm and trunk policy in `teen-five.json` can keep a powered left-hand brace for 310 ms (4.975–5.285 s). The pelvis advances 14.0 cm and gains 11.86 cm during the plant. Its paired original-arm control fails. The entirely original gait crosses that launch without using either hand. The separate `teen-five-live.json` reproduces this take using the same live worker class.

A held-out test uses seeds in the upper half of the 32-bit range. Neither the training launches nor model-selection starts use those seeds. Each policy sees identical starts and terrain, runs from time zero for 9 s, and is checked for solver instability, external force and actuator bound violations. The unchanged gait and the learned methods all receive the same measured sole-height estimate.

* A **completion** requires at least 0.4 s total upright load-bearing contact on the deck and an upright finish.
* A **powered brace** requires a continuous 50 ms planted with actual arm motor torque plus at least 8 N·s of powered hand impulse before the first upright deck sample.
* A **supported completion** requires both. A stalled grasp contributes nothing to this endpoint.
* **Rising** also requires at least 2 cm forward and 1 cm upward travel from the start of one powered plant. **Recovery** uses the low point of that same unbroken plant as the reference instead. These stricter measures distinguish braking from upward motion.

### Broad2

For `broad2-holdout.json` the selection panel was kept separate from the test launches. The shape stratum perturbs the bank height, speed, target position and stone. The path stratum transfers to a different five-slope bank, keeping the starting gap and stone height relative to the deck. Each stratum has 128 fresh starts.

| Stratum | Supported, learned | Supported, original | Total, learned | Total, original |
| --- | ---: | ---: | ---: | ---: |
| Switch | 64 | 0 | 110 | 114 |
| Switch with shape changes | 19 | 1 | 87 | 106 |
| Path | 4 | 1 | 51 | 76 |

Replacing the learned shoulder and elbow commands with the original ones on Switch produced 0 supported and 116 total completions. All 64 learned supported completions also contacted the target. The median longest powered plant was 110 ms and median powered impulse was 20.68 N·s. These plants generally took weight during settling. Only 9 qualified as a recovery and none met the stricter rising threshold. This is a bracing result. Broad2 reduces overall completion particularly under geometry shifts.

```sh
node training/palms-suite.mjs broad2-holdout '{"source":"broad-switch","model":"broad2/best","seed":676512762,"count":128,"seconds":9,"tests":["launch","shape","path"],"pilot":false}'
```

### Broad3

A second search used six learned biases on the same side-surface sensors and prioritised staying upright. The actuator limits are unchanged. Each row of `broad3-holdout.json` again has 128 unseen launches. The comparator restores only the original arm outputs while retaining the learned trunk changes.

| Path bank | Completion, learned | Original gait | Original arm outputs | Powered brace plus completion, learned |
| --- | ---: | ---: | ---: | ---: |
| New starts | 89 | 65 | 66 | 2 |
| New starts and shape changes | 87 | 77 | 70 | 1 |

On the first row the learned controls converted 28 original failures into completions and lost 4 original successes. On the second they converted 23 and lost 13. Across both, 176 of 256 traversals completed versus 142 original, with 86 geometric falls versus 123. The learned arms mainly improved clearance. Just three of these 176 finishes included a powered brace lasting 50 ms with at least 8 N·s upward impulse before the deck.

```sh
node training/palms-suite.mjs broad3-holdout '{"source":"teen-five","model":"broad3/best","seed":741591048,"count":128,"seconds":9,"tests":["launch","shape"],"pilot":false}'
node training/palms-summary.mjs broad3-holdout
```

### Local policy selection

`palms-choices.mjs` evaluates multiple learned residuals from exactly the same, naturally reached side-surface observation. `palms-forest.mjs` fits short regression trees to the differences in their rollout returns. In the live implementation the selector runs once at the first raised shoulder. It observes relative terrain, target and body positions, joint motion and loads. The selected policy continues to sense and modulate motor actions every tick. No future physics, level identifiers, launch seeds, reward signals or global coordinates are provided to the selector.

```sh
node training/palms-choices.mjs local-cues '{"count":1440,"models":["raw","broad2/best","broad3/best","broad1/best","edge1/best","broad3/best:arms"],"profiles":["path","path","switch","switch","banks","scallop"],"seed":714016,"seconds":8.6}'
node training/palms-forest.mjs local-cues choice1 '{"all":true}'
node training/palms-suite.mjs choice1-holdout '{"source":"teen-five","model":"choice1","seed":882990114,"count":128,"seconds":9,"tests":["launch","switch","shape","banks","scallop"],"pilot":false,"others":["broad3/best"]}'
```

The frozen selector used 24 trees, up to eight decisions per tree, trained on 1,440 random launches with six available residuals. The comparison below then ran on **640 different starts**, each simulated with four control variants. The five groups contain 128 starts each. The first four columns give completions. The final two require both a completion and a powered pre-deck brace.

| Group | Selector | Original | Original arm actions | Clearance only (Broad3) | Selector with brace | Original with brace |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Path | 103 | 85 | 82 | 102 | 2 | 1 |
| Switch | 111 | 111 | 110 | 106 | 53 | 1 |
| Path with altered geometry | 89 | 68 | 65 | 88 | 4 | 0 |
| Banks | 49 | 26 | 24 | 44 | 6 | 3 |
| Scallop | 56 | 52 | 52 | 56 | 0 | 0 |
| Total | **408** | **342** | **333** | **396** | **65** | **5** |

The selector turned 91 original failures into completions and lost 25 original successes. Of 317 launches both completed, the median difference in first deck time was 35 ms later with the selector. Geometric falls dropped from 283 to 224. A completion and a physical player contact occurred together on 401 selector trials versus 338 original trials.

Actual ascent during loading is still rare. Of the 65 supported completions, 53 were on Switch. The median longest powered plant lasted 95 ms, carrying 20.48 N·s. The typical pelvis motion integrated across powered support moved 7.0 cm forward while settling 0.79 cm. Five runs met the low-point recovery criterion. One met the stricter rising criterion, as did one original trial. The principal gains so far are in arm clearance, weight acceptance and balance.

### Selected held-out examples

Both demonstrations contain the identical full selector. The displayed hand is the left hand in each case. The contrast between the two examples is intentional. The statistics above include the full set of failures and successes.

| Live JSON | Recorded row | Contact and outcome |
| --- | --- | --- |
| `transfer.json` | Switch, zero-based row 17, seed 4067118522 | 4.770–4.975 s. One 205 ms powered brace carries 49.23 N·s with 1.25 cm slip, 10.17 cm travel and 0.73 cm net rise. No stumble. First deck load at 5.315 s and a right-hand hit at 5.925 s. Both controls crossed with no powered plant. |
| `transfer-rise.json` | Banks, zero-based row 80, seed 3039513396 | 4.810–4.965 s brake, then 5.060–5.150 s lift with 3.98 cm forward, 2.63 cm upward travel and 1.7 mm slip. The original 1.48 s stun follows a stumble. The actor recovers to the deck at 8.145 s, contacts the target with the left forearm at 8.800 s and ends upright. Neither control reached the deck. |

Run from `web/` to reproduce and check the worker fixtures. The last test reuses each world across new launches, then returns to its selected seed. Exact per-tick agreement with independent training, zero external loads, fresh controller state and finite simulation results are required. Passing the stability test does not imply that every new launch reaches the deck.

```sh
node training/palms-summary.mjs choice1-holdout
node training/palms-transfer-fixtures.mjs --check
node tests/incline-transfer.mjs
```

## Training a response to measured palm pressure

Load1 keeps the frozen Choice1 selector and its local controls. Its additional 320 weights and one pressure threshold were learned from matched physical rollouts. Above the learned threshold of 1.67% of body weight, the bilateral residual can adjust shoulders, elbows, trunk and legs. Its input includes a decaying pressure trace, measured sole forces, joint motion and nearby surface heights. No input specifies a time, route or desired hand position. A light touch can trigger a response but the stricter powered-brace test still applies to all reported results.

The training search selected generation 32 on a separate 60-start panel. The following evaluation uses 384 fresh starts, nine seconds each. Each cell gives **upright completions / completions with a powered brace / completions with a loaded rise**. The middle and final counts are subsets of the first.

| 128 trials per row | Load1 | Choice1 | Original gait | Original arm actions |
| --- | ---: | ---: | ---: | ---: |
| Switch | 119 / 84 / 27 | 117 / 62 / 1 | 122 / 0 / 0 | 113 / 0 / 0 |
| Switch with shape changes | 102 / 40 / 8 | 103 / 29 / 0 | 104 / 0 / 0 | 103 / 1 / 0 |
| Path | 98 / 0 / 0 | 96 / 0 / 0 | 78 / 2 / 0 | 72 / 1 / 0 |
| Total | **319 / 124 / 35** | **316 / 91 / 1** | **304 / 2 / 0** | **288 / 2 / 0** |

Relative to Choice1, the new response converted 6 failures and lost 3 previous completions. Across the 313 shared completions, the median first deck contact was 15 ms later. The main gain lies in the frequency of upward movement during actual support. It remains concentrated on Switch, where the left hand can reach the elevated stone beside the walking surface. The unchanged gait still completes slightly more Switch launches.

One example is Switch row 120 of `load1-holdout.json`, seed 3251383448. The powered left palm takes 34.92 N·s over 240 ms at 4.885–5.125 s, slipping 1.62 cm. The pelvis moves 10.41 cm forward and rises 3.37 cm in that interval. The actor stays upright, loads the deck at 5.375 s and contacts the target at 5.785 s. Without the pressure response on that seed the hand takes 18.36 N·s over 105 ms, with 0.70 cm peak rise. The original gait also finishes this launch, without a powered plant.

```sh
node training/palms-combine.mjs broad-switch choice1 choice-switch
node training/palms-see.mjs load1 '{"source":"choice-switch","pressure":true,"warm":"zero","fixed":true,"publicLaunch":true,"quick":true,"objective":"pressUp","knobs":"all","reps":12,"refine":8,"panel":60,"check":8,"pop":16,"gens":48,"seconds":8.6,"elite":0.12,"sigma":0.069,"noise":0.25,"carry":0.28,"threshold":0.015,"seed":429065}'
node training/palms-suite.mjs load1-holdout '{"source":"choice-switch","model":"load1/best","seed":151740317,"count":128,"seconds":9,"tests":["launch","shape","path"],"pilot":false,"others":["choice1"]}'
node training/palms-summary.mjs load1-holdout
node training/palms-combine.mjs choice-switch load1/best load1-transfer 3251383448
node training/palms-audit.mjs load1-transfer load1-transfer 9
node training/palms-export.mjs load1-transfer ../../evidence/palms/load1-transfer-live.json
node training/palms-parity.mjs load1-transfer
```

### Load2

This continues the pressure search from Load1. It varies geometry on 24% of training starts and samples Path on 20%. The reward places more weight on moving forward and up during a continuous powered plant. The frozen selector is unchanged. Generation 32 was selected on a fresh training panel with a pressure threshold of 1.61% of body weight.

All five policies were run on each of the 640 new launches in `load2-holdout.json`. Entries again give **completions / supported completions / loaded rises**. The strata differ from the original Choice1 test, so comparisons use only paired results from this run.

| 128 per row | Load2 | Load1 | Choice1 | Original gait | Original arm actions |
| --- | ---: | ---: | ---: | ---: | ---: |
| Switch | 117 / 69 / 26 | 119 / 70 / 19 | 116 / 53 / 0 | 114 / 0 / 0 | 114 / 0 / 0 |
| Switch with shape changes | 107 / 34 / 9 | 108 / 35 / 3 | 107 / 28 / 1 | 106 / 0 / 0 | 105 / 1 / 0 |
| Path | 95 / 2 / 0 | 93 / 1 / 0 | 92 / 0 / 0 | 77 / 0 / 0 | 75 / 0 / 0 |
| Banks | 43 / 9 / 1 | 45 / 11 / 2 | 46 / 6 / 0 | 19 / 5 / 0 | 23 / 1 / 0 |
| Scallop | 70 / 1 / 0 | 70 / 1 / 0 | 70 / 1 / 0 | 63 / 0 / 0 | 57 / 0 / 0 |
| Total | **432 / 115 / 36** | **435 / 118 / 24** | **431 / 88 / 1** | **379 / 5 / 0** | **374 / 2 / 0** |

Load2 rescued 72 failures of the original gait and lost 19 original successes. Of 432 successful climbs, 427 also produced target contact. Compared to Choice1 alone, pressure converted 13 failures and lost 12 successes. It mainly changes how the actor uses the hand. The 36 loaded rises include 35 on Switch and its variants. In 34 of those 36 the original gait also crossed. A majority of the 115 powered finishes still involve more braking than elevation, with median signed pelvis motion across all loaded intervals of −0.61 cm. This is limited evidence of transfer to steeper slopes.

The `transfer-load.json` fixture reproduces unaltered Switch row 52, seed 3583823439. The left hand presses the stone for 200 ms at 4.815–5.015 s, with 37.16 N·s upward impulse and 1.31 cm of slip. The measured contact interval includes 7.48 cm net forward motion and 3.38 cm net rise. Its paired Choice1 control reaches a peak rise of 0.08 cm in a 45 ms powered plant. The unchanged gait also completes this launch, without a powered plant. The Load2 run first loads the deck at 5.370 s and hits with its left hand at 5.825 s.

```sh
node training/palms-see.mjs load2 '{"source":"choice-switch","pressure":true,"warm":"load1/best","fixed":true,"publicLaunch":true,"quick":true,"objective":"sustain","knobs":"all","reps":12,"refine":8,"panel":60,"check":8,"pop":16,"gens":40,"seconds":8.6,"elite":0.12,"sigma":0.057,"noise":0.24,"carry":0.21,"alter":0.24,"courses":["switch","switch","switch","switch","path"],"seed":329084}'
node training/palms-suite.mjs load2-holdout '{"source":"choice-switch","model":"load2/best","seed":665255516,"count":128,"seconds":9,"tests":["launch","shape","path","banks","scallop"],"pilot":false,"others":["choice1","load1/best"]}'
node training/palms-summary.mjs load2-holdout
node training/palms-holdout-parity.mjs load2-holdout 1
node training/palms-transfer-fixtures.mjs --check
node training/palms-audit.mjs transfer-load transfer-load-check 9
node tests/incline-transfer.mjs
```

The holdout parity test compares the first start in each stratum on the live and offline implementations for the trained, original and original-arm policies, 27,000 solver steps per implementation. The default fixture test separately checks three original launches, three additional starts per fixture, and the original launches repeated after reuse, with and without learned arm actions. That adds 54,000 solver steps per implementation. Another control for the Load2 demonstration removes only the pressure response. Positions and velocities must match exactly until measured palm pressure first crosses the learned threshold. Its powered plant and first deck load must match the saved Choice1 control.

### Path-specific check

This experiment freezes the Load2 pressure response and trains a single approach policy from Broad1 on Path. It tests whether changing the approach can produce more loaded rises on the steeper fourth face. It leaves the three public transfer fixtures untouched.

The generation-32 checkpoint completed 71 of 96 fresh trials versus 70 for Load2, 50 for the original gait and 46 with original arm actions. The Path-specific policy rescued 24 original failures and lost 3 original successes. Only two of its completions had powered support. One recovered at least 1 cm from its low point, and neither met the loaded-rise criterion. The original-arm control recorded one such rise. The Path retraining appears to favour clearance and balance again. The evidence does not support switching the live pressure fixture to this variant.

```sh
node training/palms-see.mjs press-path '{"source":"teen-five","withPressure":"load2/best","warm":"broad1/best","fixed":true,"publicLaunch":true,"quick":true,"objective":"sustain","knobs":"all","reps":12,"refine":8,"panel":60,"check":8,"pop":16,"gens":48,"seconds":8.6,"elite":0.12,"sigma":0.116,"noise":0.25,"carry":0.22,"alter":0.16,"seed":2244031}'
node training/palms-suite.mjs press-path-holdout '{"source":"teen-five","model":"press-path/best","seed":64728310,"count":96,"seconds":9,"tests":["launch"],"pilot":false,"others":["load2/best"]}'
node training/palms-summary.mjs press-path-holdout
node training/palms-holdout-parity.mjs press-path-holdout 1
```
