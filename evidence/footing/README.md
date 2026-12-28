# Learned passes over low bodies

The optional `footing` switch adds a small controller to the eleven-body lab. Each side shares the same set of weights. The controller reads the closest low torso in front, relative foot poses, pressure, the current walking request at the hip and body motion. It filters adjustments to hip flexion and abduction, knee, ankle pitch and trunk pitch. The original action filter, joint ranges, torque limits and muscle force curves still apply. It has no clock, identity, pass detector or reference motion and cannot write to the physics state.

Training used mirrored perturbations and elite averaging, evaluating each candidate against the same set of randomized conditions in each generation. Both the lower body and the walker ran their original controllers in one MuJoCo solve. The early curriculum rewarded weight bearing and passing the torso. Later stages paid more for sustained upright travel and penalized falls and high actuator power. A crawler can move and change direction. It never serves as a fixed obstacle.

## Measurements

A paired pass starts behind the moving crawler and requires shin or foot contact bearing at least 13% of the upper walker's weight on the torso at four or more 50 Hz samples. It also requires a peak of 25%, at least 0.03 body-weight seconds of impulse, a central crossing, over 43 cm of forward progress, and an upright finish beyond the lower body's centre of mass. The paired curriculum uses its longitudinal axis for progress. The production arena uses its existing detector and the bearing to the moving player at first support.

A stricter paired landing (`kept`) needs 0.6 s of continuous balance after passing, at least 0.08 s with a foot bearing over 13% body weight on the floor, another 28 cm of progress and an upright end. In the arena the separately reported `steady` count uses continuous balance for 0.6 s and at least 19 cm of displacement over the first 1.2 s. A brief pass can still end in a fall. Power is the mean sampled sum of absolute motor work rates divided by body mass in W/kg. The rendering pipeline is inactive during these measurements.

## Reproduction

Run from `web/` with the lab assets synced. Choose fresh experiment names for training reruns so that the saved search logs remain distinct. The logs and checkpoint names below are from the original run.

```sh
GENS=28 node training/footing-search.mjs seek
node training/footing-select.mjs seek
BALANCE=1 SEED=48765 CAUTION=1.15 SCALE=.40 REAL=.20 IDS=6,8,6,8,8,9,1,5,7,6 GENS=32 DURATION=4.1 REPS=10 POP=18 node training/footing-search.mjs steady ../evidence/footing/seek/selected.json
N=88 IDS=8,6,8,6,8,5,7,9,1,2 INTERVAL=5 SEED=618682 node training/footing-select.mjs steady
LANDING=1 SEED=499995 CAUTION=1.05 SCALE=.25 REAL=.26 IDS=8,8,6,8,8,6,1,2,5,9 GENS=30 DURATION=4.6 REPS=10 POP=15 node training/footing-search.mjs landing ../evidence/footing/steady/selected.json
KEPT=1 N=99 IDS=8,6,8,5,2,8,6,9,1 INTERVAL=6 DURATION=4.65 SEED=624973 node training/footing-select.mjs landing
GENS=4 REPS=4 POP=7 TRIALS=12 DURATION=7.8 GROUP=1,4,5,6,8 SEED=82935 node training/footing-arena.mjs cross ../evidence/footing/landing/selected.json ../evidence/footing/steady/selected.json
```

The 55-weight (`seek`) and 80-weight (`steady`) searches took 4,032 and 5,760 physical pair episodes respectively. The 120-weight `landing` search added 4,500. A five-body pilot (`cross`) compared policies under autonomous pursuit, then an independent full-arena search used the better early transfer controller (`steady`) as its starting point. The final 120 weights in `web/src/footing.ts` match `yard/selected.json`. This checkpoint was chosen on 18 eleven-body validation runs after eight generations of seven candidates on four new seeds each.

```sh
GENS=8 REPS=4 POP=7 TRIALS=18 DURATION=11.5 SEED=94352 SCALE=.055 node training/footing-arena.mjs yard ../evidence/footing/steady/selected.json ../evidence/footing/landing/selected.json
node tests/footing.mjs

DURATION=4.6 node training/footing-eval.mjs - 781 48 > /tmp/pair-base.jsonl
DURATION=4.6 node training/footing-eval.mjs live 781 48 > /tmp/pair-live.jsonl
node training/footing-compare.mjs /tmp/pair-{base,live}.jsonl
seeds=$(cat ../evidence/footing/final-seeds.csv)
node training/footing-yard.mjs - "$seeds" 17 > /tmp/chase-base.jsonl
node training/footing-yard.mjs live "$seeds" 17 > /tmp/chase-live.jsonl
node training/footing-compare.mjs /tmp/chase-{base,live}.jsonl
node training/footing-report.mjs /tmp/chase-live.jsonl
```

## Trial results

Each paired set uses the same 48 unseen starting conditions across all ten walkers. All agents physically simulated in one shared world per trial. The first two stages of evaluation below were used to compare the isolated model with the arena model. A separate random eleven-body test used the frozen arena model.

| 480 paired trials, 4.6 s each | Passes | Continued walking through end | Mean power (W/kg) | Mean peak (W/kg) |
| --- | ---: | ---: | ---: | ---: |
| Original | 6 | 0 | 5.35 | 19.10 |
| Pair specialist | 38 | 7 | 5.66 | 19.46 |
| Arena controller | 32 | 5 | 5.61 | 19.26 |

For a more varied test, 600 fresh approaches included each body's usual speed, lurch and pause pattern with wider starting offsets and crawler headings. The live controller passed 31 times compared with two originally. Only one retained the landing until the end, compared with zero originally. Mean power rose from 4.81 to 5.11 W/kg in these close approaches. Use `REAL=1 DURATION=5.2 node training/footing-eval.mjs live 8144 60` and compare against `-` in place of `live`.

The 96 eleven-body chases on seeds 1001–1096, each lasting 12 s, had no complete passes with the original or the pair specialist. The arena controller made three, two with at least 0.6 s of continued upright motion. All three came from just two seeds. On an earlier 48 development runs the original made two and the arena controller made none. The behavior remains rare.

### Fresh eleven-body test after freezing the model

Each of 128 new 32-bit seeds in `final-seeds.csv` ran for 17 simulated seconds with the same autopilot and actors. Both conditions retained the original force and speed limits. The baseline disables the new layer entirely. Mean power includes all eleven pursuers, sampled at 50 Hz.

| Controller | Crossings | Upright fraction | Distinct pursuers reaching player | Mean power (W/kg) | Mean peak (W/kg) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Original | 0 | 82.88% | 1.39 | 5.33 | 23.28 |
| Arena controller | 5 | 84.44% | 1.52 | 5.34 | 22.87 |

Three crossings used the crawler as support. A nurse passed over a fallen office worker and the tall stalker passed over a builder. The upper actor lost balance within 0.58 s in all five events. This is evidence of transfer to a moving crowd, with too few passes to establish repeatability. The larger increase in isolated paired trials should not be extrapolated to a full chase.

### Cost

The live layer has 120 scalar weights shared across left and right legs. It processes the small articulated group only. Its neighbor scan scales quadratically with the number of articulated bodies. It should stay out of the large background crowd.

On this arm64 Mac under Node v26.0.0, a microbenchmark measured 0.0101 ms on average across all eleven actors at each 50 Hz decision, including copying actions. The same loop with the layer disabled took 0.0006 ms. A full simulation tick averaged 2.79 ms. This is local timing under concurrent training, outside a browser and without rendering. Run `node training/footing-bench.mjs` to repeat. It samples the changing physical state of seed 1019 with two independent copies of the layer. The main world retains its own controller, which advances exactly once per tick.

Separate integration checks combined learned footing, head control and the compact locomotion policy with player combat, then with the 1,000-character crowd configuration. Each ran eleven articulated actors for 6.3 s with finite controls and poses and no solver warnings. Rendering and the distant population were outside those physics-only checks.

### Platform

A separate platform check used generation 105 of the platform controller, saved in `platform-frozen.json`. All versions failed to touch the player or register an elevated supported stance in twelve 11 s runs (seeds 581–592). The closest gaps across those runs were 0.85 m original, 0.81 m pair specialist and 0.82 m arena. Passing over a low torso has not solved the 2.9 m wall. Reproduce using `MODE=platform CHECKPOINT=../evidence/footing/platform-frozen.json node training/footing-yard.mjs live 581..592 11`.

With the same frozen platform policy and dense starts, one of 24 additional trials (seed 736) registered the tall walker rising 8.6 cm above standing pelvis height on the crawler. The gap was still 1.63 m at that instant. The baseline registered no such supported rises. Neither reached the player. Reproduce using `DENSE=1 MODE=platform CHECKPOINT=../evidence/footing/platform-frozen.json node training/footing-yard.mjs live 717..740 14`.

## Recordings

- `comparison-802.mp4` shows the same paired starting conditions at half speed with the original walking controller on the left and the live arena controller on the right. Both crossed the crawler. The original lost balance after 0.32 s. With the live layer the walker took 0.64 s of foot support on the crawler, regained the floor and continued another 1.97 m.
- `paired-783.mp4` is an isolated trial of the pair specialist. At half speed, it shows the tall walker crossing the moving crawler, regaining the floor and continuing another 1.85 m. It is a favorable sample. The training floor is flat. For display, the whole group shares one fixed origin in the flat area of the yard.
- `twice-1019.mp4` is an eleven-body run using the arena controller. The teenager passed over the crawler at 3.86 s, then lost balance 0.72 s later. The tall walker passed over the same crawler at 8.64 s and lost balance after 0.30 s. The clip starts at simulation time 1.56 s.
- `nurse-over-worker.mp4` shows a different pair during an eleven-body chase. The office worker fell as the group crowded the ramp. The nurse briefly used the worker for support while crossing at 13.4 s, then lost balance after 0.22 s. Playback is at half speed.

```sh
COMPARE=1 ZOOM=.84 PAN=-.62 TILT=.02 node training/footing-film.mjs ../evidence/footing/comparison-802.mp4 802 8 live
node training/footing-film.mjs ../evidence/footing/paired-783.mp4 783 8 ../evidence/footing/landing/selected.json
node scripts/film-horde.mjs ../evidence/footing/twice-1019.mp4 'node&footing&seed=1019&start=1.56&view=close&who=4&pan=-0.03&tilt=0.36&zoom=1.10&frames=222'
node scripts/film-horde.mjs ../evidence/footing/nurse-over-worker.mp4 'node&footing&seed=1851345005&start=11.44&view=close&who=2&pan=-1.10&tilt=.53&zoom=.94&slow&frames=160'
```

## Further experiments

The `recover` and `preserve` searches added a second set of 120 feedback weights that activates on recent foot pressure above ground. The first used 3,120 training episodes. The second used 3,432 and smaller perturbations, with a successful previous landing included in each batch. To obtain enough supporting contacts, the training set came from running the live controller on 1,890 pairs and sampling 316 of the near passes for training. Another 112 near passes were kept separate for validation. These enriched sets do not estimate natural pass frequency.

On the broader 480 paired approaches the two alternatives yielded 38 and 32 crossings respectively. Only one and two retained a stable landing, compared with five using the live controller. The first alternative reached eight crossings in the 128 full chases but only one maintained 0.6 s of upright motion. The simpler 120-weight arena controller remains live. No additional weights run in the browser.

```sh
bank=../evidence/footing/recover-bank.jsonl
DURATION=4.6 IDS=8,6,5,2,1,7,9 node training/footing-eval.mjs ../evidence/footing/yard/selected.json 3231000 190 > "$bank"
REAL=1 DURATION=4.6 IDS=8,6,5,2,1,7,9 node training/footing-eval.mjs ../evidence/footing/yard/selected.json 3231200 80 >> "$bank"
RECOVER="$bank" SEED=92288 SCALE=.34 DURATION=4.6 POP=13 REPS=10 GENS=24 node training/footing-search.mjs recover ../evidence/footing/yard/selected.json
RECOVER="$bank" KEPT=1 INTERVAL=6 DURATION=4.6 node training/footing-select.mjs recover
RECOVER="$bank" PRESERVE=1 SEED=96255 SCALE=.105 DURATION=4.6 POP=13 REPS=12 GENS=22 CAUTION=1.30 node training/footing-search.mjs preserve ../evidence/footing/yard/selected.json
RECOVER="$bank" PRESERVE=1 KEPT=1 INTERVAL=5 DURATION=4.6 node training/footing-select.mjs preserve
```
