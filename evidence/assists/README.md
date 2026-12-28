# Learned load sharing at the 2.90 m platform

These controllers were trained offline. They leave the lab defaults, phase-one networks, torque curves, joint ranges, contact constraints and solver unchanged. The reference is the original 459-coefficient platform policy in [launch.json](launch.json), copied from the live build before later platform experiments. All rigid bodies move under the regular 200 Hz MuJoCo solver. Policies run at 50 Hz.

## Pressure experiment in the viewer

The [Pressure view](http://localhost:4173/horde.html?platform&pressure&seed=85318111&view=close&who=8) runs the production eleven-body platform reset with the 264 [joint1 weights](joint1/center.json). The upper controller adjusts the step and the body's response to elevated foot pressure. It learned from pairs and trios. Public viewer weights were checked against training weights and replayed twice on the worker's normal constructor path.

- At [seed 85318111](natural-align/public-85318111.json), the stalker's left foot loads the crawler's pelvis and chest. Peak supported lift is 16.67 cm. The lab detects 0.46 s continuously at 50 Hz. The stricter 200 Hz audit finds 62 unbroken loaded samples from 3.520 to 3.825 s, or 0.310 s, and 0.560 s in total. The player remains 2.09 m away at the closest supported pose. This seed came from the geometric screen below.
- At [seed 38235177](transfer-check/public-38235177.json), the stalker's pelvis presses on the builder's upper arm, reaching 11.61 cm above resting height. The [200 Hz audit](transfer-check/field-audit.json) finds a burst of 17 consecutive qualifying samples, or 85 ms, around 7.8 s. This was an unrestricted start.
- At [seed 1018670](blind/verified.jsonl), the stalker rises 8.76 cm on the nurse. The longest continuous load with low floor support is 90 ms.

There were **no new player hits** in these tests. A high foot placement, a supported rise and a hand strike are separate outcomes.

| Eleven-body starts | Frozen platform lifts | Viewer pressure lifts | Viewer holds at 50 Hz |
| --- | ---: | ---: | ---: |
| [First 48](transfer-check/summary.json), 8 s, [same reference seeds](check-field/summary.json) | 0 | 1 | 0 |
| [Another 192](blind/summary.json), 9.5 s | 0 | 1 | 0 |
| [96 naturally aligned starts](natural-align/summary.json), 8 s | 1 | 3 | 2 |

Across 240 unrestricted starts the viewer pressure policy produced two brief lifts. The bracing policy produced one, including [zero in the first 48](first-brace/summary.json). This is too sparse to establish a reliable improvement across starting conditions. The separate geometry screen accepted 96 of 48,803 untouched draws before simulation based only on the initial relationship of the stalker, crawler and target. The [selection code](../../web/training/assist-strata.mjs) specifies the limits. No spawn point is altered. The evaluator verifies all eleven coordinates against the actual reset. Keep this sample separate from estimates of ordinary play.

## Learning to respond from below

The [Brace view](http://localhost:4173/horde.html?platform&brace&seed=32389902&view=close&who=8) uses [408 coefficients](brace1/center.json). It freezes the entire upper policy and adds a second 144-coefficient network. Every body can read compression from above through the solved leg and pelvis contacts. The new network uses that signal, hand pressure, body angle, relative hand positions, motion and target bearing. It adjusts the same existing motor targets as the upper policy, including the arms and trunk of the crawler. It has no designated supporter and no access to the score. The lab uses the original platform as its base. The elevation experiments below remain offline.

The [public replay of seed 32389902](confirm-aligned/public-32389902.json) includes two distinct supporters. Both previous controllers failed to lift on this reset. The public controller repeated identically over two 12 s runs with the worker’s touch schedule enabled.

- At 3.56 s, the stalker’s left foot loads the crawler’s chest and its pelvis reaches 16.14 cm above nominal standing height.
- The nurse’s left upper arm carries part of the load at the stalker’s pelvis from 3.715 through 3.920 s. The [force audit](confirm-aligned/dual-audit.json) finds 42 consecutive qualifying samples on the nurse.
- At 15 [solver samples](confirm-aligned/dual-steps.jsonl), both bodies simultaneously carry more than 10% of the stalker’s weight each. Five are consecutive, from 3.740 to 3.760 s. Total time elevated with less than 8% of body weight from world surfaces is 0.505 s. The maximum positive mechanical power is 14.21 W/kg.
- The closest supported gap is still 1.42 m. The walker falls back. No player strike occurred.

The [same-seed comparison](confirm-aligned/counterfactual.json) checks that both physical simulations start identically and first diverge when the learned pressure response receives a real sensor reading. This example came from the second aligned sample. Its placement uses every unmodified production coordinate.

The most sustained [controlled pair](brace-check/long-audit.json) uses seed 74042973 and the wider floor placement. The crawler's chest and left upper arm take most of the load. The stalker rises 15.67 cm and bears on the crawler for 210 consecutive solver samples from 2.805 through 3.850 s, or 1.05 s. The [counterfactual test](brace-check/counterfactual.json) replays the two controllers from the same floor start in independent simulations. Every pose was identical through 122 decisions. At 2.440 s the crawler first sensed compression and was the only body to change its motor command. The walker responded to the changed physical state on the next decision. The same start with the viewer policy alone never crossed the lift threshold. Positive mechanical peaks were 16.12 W/kg on the walker and [14.07 W/kg on the crawler](brace-check/lower-audit.json). This illustrates a learned interaction at a distance from the player.

| Same 244 controlled pair starts | Lifted | Held for 0.20 s at 50 Hz | Held for 0.20 s at 200 Hz | Longest strict hold |
| --- | ---: | ---: | ---: | ---: |
| [Viewer controller](joint-check/summary.json) | 32 | 11 | 4 | 0.515 s |
| [Compression from above](brace-check/summary.json) | 34 | 13 | 9 | 1.050 s |

The contact audit replays [all 32 viewer successes](joint-check/verified-work.jsonl) and [all 34 compression successes](brace-check/verified.jsonl) from reset. Its stricter continuous duration requires upright posture and over 8.5 cm of elevation, one supporter carrying over 10% of the walker's weight, and less than 8% of its weight from the world on every 5 ms solve. A missed substep breaks the streak. Do not substitute the sampled lab duration for this measure.

On the [same 96 geometrically screened eleven-body starts](natural-brace/summary.json), the compression prototype yielded six lifts and three holds at 50 Hz. It also lost both previously observed unrestricted lifts on [direct replay](examples/summary.json). A second [128 aligned starts](confirm-aligned/summary.json) from 70,159 independent draws yielded six compression lifts, two pressure lifts and zero reference lifts. Three compression starts held continuously at 200 Hz, versus zero for either alternative. On the [unrestricted 192](blind-brace/summary.json), compression lifted once, when the stalker rose 14.17 cm on the giant. This differs from the lone pressure success on the same starts. This small sample of successes cannot establish a general win.

## Independent pair check

For an additional [320 starts](confirm-pair/summary.json), each attempt lasted 4.5 s. An [elevation response](rise1/center.json) uses the lab's existing local feedback network, admitted when a body's pelvis rises beyond 6.5 cm. This was trained separately from the contact response. The [combined experiment](confirm-rise/summary.json) used both checkpoints without further tuning.

| Controller | Lifts | Holds at 50 Hz | Holds at 200 Hz | Longest at 200 Hz |
| --- | ---: | ---: | ---: | ---: |
| Original platform | 0 | 0 | 0 | — |
| Viewer pressure | 32 | 14 | 4 | 0.540 s |
| Pressure and compression | 42 | 21 | 8 | 0.730 s |
| Pressure and elevation | 32 | 14 | 6 | 0.545 s |
| Pressure, compression and elevation | 42 | 20 | 11 | 0.825 s |

The combined policy gained nine strict holds and lost two relative to the viewer on identical starts. No tested pressure policy hit the player. The highest observed positive motor peak among the combined policy's 42 lifted starts was 19.85 W/kg. Time spent upright averaged 92.38% for the combination versus 94.10% for the original platform. The controlled pair is useful for examining muscle response to balance and load. Reliable formation of this situation in unrestricted crowds remains unsolved.

## Effort

The existing 50 Hz lab metric sums absolute motor power using post-step joint velocity. The additional audit reports positive mechanical power using each actuator's velocity at force evaluation, recorded at 200 Hz. This distinction matters during impacts. A contact impulse can abruptly change joint velocity after the motor torque has been evaluated. The latter metric is under `workRate` in the audit JSON. The field examples have peaks of 13.87 W/kg, 12.80 W/kg and 14.96 W/kg respectively. Across the 32 successful viewer pairs, the median of the positive peaks is 16.51 W/kg and the maximum is 20.52 W/kg. The largest rolling 100 ms mean is 19.12 W/kg. Replaying the [same starts using the previous pressure policy](joint-check/verified-ref.jsonl) yields a median peak of 16.52 and maximum of 20.01 W/kg. These are impact-rich trajectories. The isolated phase-one rise benchmark is a separate measurement.

A [combined report](summary.json) checks matching initial poses and exact seed coverage for every counted lift. Recalculate it with `node training/assist-report.mjs` from `web/`.

## What counts

An upright walker's pelvis must rise more than 8.5 cm above nominal standing height while bearing load on another body. The solver must find a contact more than 12 cm above the ground, with upward normal component over 0.35 and upward force greater than 10% of the walker's weight. The permitted upper parts are a foot, shin, thigh or pelvis. The lower parts are a head, upper arm, chest, pelvis, thigh or shin. The recent impulse must exceed or equal 0.034 body-weight seconds in the 0.20 s window used by the lab. The held count requires at least ten consecutive qualifying 50 Hz samples on the same individual. A run can contribute at most one success to each count. Estimated gaps are for training only. A player strike requires an actual hand collision with positive normal force on the elevated target, sampled at 200 Hz.

The pressure policy uses each foot's own touch readings, its height, the two recent loads, body motion and the player's position. A shared bilateral layer adjusts existing motor requests. There are no prescribed poses or waypoints. The search rewards novel combinations of supported height, duration and proximity. It compares perturbations on exactly the same starts in each generation. The first training stage varies the regular learned footing controller. The second learns the response to elevated pressure. Each training branch starts from an actual rollout immediately before pressure appears. The trainer tests bit-for-bit replay of every branch in its bank before fitting. The measurement runs start from the normal reset and advance without branching.

## Initial transfer checks

The first paired test used 260 previously unseen floor starts with the lanky stalker behind a live crawler. The target was 30 cm back from the edge. Initial positions and facing varied. Of those starts, 94 used larger lateral offsets and headings. This is a controlled approach designed to create useful opportunities. The trainer checked every reset for inter-body and wall penetration before the first physics step.

| Policy | Lifted starts | Holds of 0.20 s or longer | Best lift | Longest hold |
| --- | ---: | ---: | ---: | ---: |
| Frozen platform | 0 | 0 | — | — |
| Existing footing | 2 | 0 | 10.9 cm | 0.06 s |
| Relearned footing | 6 | 0 | 11.3 cm | 0.14 s |
| Relearned footing and pressure | 19 | 8 | 18.0 cm | 0.40 s |
| Pressure alone | 0 | 0 | — | — |

See the [trial design](held-pair/design.json) and [paired summary](held-pair/summary.json) for effort and time spent upright. The reference and complete pressure policy showed upright fractions of 94.35% and 93.83%. Mean sampled absolute power of the walker changed from 5.68 to 6.05 W/kg. The [longest example](held-pair/long-audit.json) stayed elevated for 80 consecutive solver steps with under 8% body weight on world surfaces. Right-foot contact carried most of the load. The earlier audit's 23.48 W/kg positive peak uses the post-step joint velocity and is subject to the impact limitation above.

The [three-body test](check-trio/summary.json) added a moving one-armed walker behind the pair. One of 88 pressure-policy starts lifted versus none for the reference. The [dense test](check-dense/summary.json) shuffled four bodies using the lab's compact placement. Three of 72 lifted versus none, all still far from the player. In the [regular eleven-body test](check-field/summary.json) no policy lifted on the first 48 fresh starts over eight seconds. No new player strike occurred on those tests. The original [known hit](smoke/summary.json) at seed 22133 reproduced for the reference and disappeared when adding pressure feedback. Keep the original lab controller for replay.

## Reproducing the first experiment

Run from `web/` with the current lab assets. Set new output names for reruns to preserve existing evidence. Four isolated processes are the maximum.

```sh
SEED=103055 SCALE=.36 POP=21 REPS=8 GENS=65 DURATION=3.25 WIDE=.22 node training/assist-learn.mjs foot1
BASE=launch N=120 node training/assist-select.mjs foot1
SEED=87192 BASE=launch POP=21 N=220 REPS=4 GENS=80 DEPTH=40 node training/assist-pressure.mjs pressure1 ../evidence/assists/foot1/selected-launch.json
N=260 SEED=7443411 STAGES=line,line,wide CAST=8,4 DURATION=4.4 node training/assist-compare.mjs held-pair '-,foot,foot1/center,pressure1/center,bare/pressure1/center'
N=88 SEED=740371 STAGES=three CAST=8,4,6 DURATION=4.8 node training/assist-compare.mjs check-trio '-,pressure1/center'
N=72 SEED=740372 STAGES=dense CAST=8,4,6,10 DURATION=5.3 node training/assist-compare.mjs check-dense '-,pressure1/center'
N=48 SEED=405976 DURATION=8 node training/assist-compare.mjs check-field '-,foot,foot1/center,pressure1/center,bare/pressure1/center'
N=1 PLAIN=1 SEED=22133 DURATION=11 node training/assist-compare.mjs smoke '-,foot1/center,pressure1/center,bare/pressure1/center'
node training/assist-audit.mjs held-pair pressure1/center long
```

The archived design files include the exact weights and initial seeds for each measurement. The 50 Hz consecutive-duration measure was tightened after training the initial footing layer, so retraining its optimizer may choose a different path. Reuse the recorded checkpoint to replay the measured candidate.

## Reproducing the second experiment

The joint run optimizes the pressure and approach layers together. The compression run freezes the joint checkpoint before extending it.

```sh
JOINT=1 THREE=.22 WIDE=.34 REAR=6,5 SEED=124811 SCALE=.17 POP=15 REPS=12 GENS=54 DURATION=2.80 node training/assist-learn.mjs joint1 ../evidence/assists/pressure1/center.json
N=384 SEED=903885 BRACE=1 SCALE=.34 DEPTH=45 POP=17 REPS=3 GENS=74 node training/assist-pressure.mjs brace1 ../evidence/assists/joint1/center.json
N=244 SEED=517623 STAGES=line,line,wide CAST=8,4 DURATION=4.4 node training/assist-compare.mjs joint-check 'pressure1/center,joint1/center'
N=244 SEED=517623 STAGES=line,line,wide CAST=8,4 DURATION=4.4 node training/assist-compare.mjs brace-check 'brace1/center,brace1/high'
N=192 SEED=535680 DURATION=9.5 node training/assist-compare.mjs blind 'joint1/center,-'
N=96 ALIGNED=1 SEED=19168930 DURATION=8 node training/assist-compare.mjs natural-align 'joint1/center,-'
N=96 ALIGNED=1 SEED=19168930 DURATION=8 node training/assist-compare.mjs natural-brace 'brace1/center'
node training/assist-audit.mjs joint-check joint1/center all
node training/assist-audit.mjs joint-check joint1/center all pressure1/center
node training/assist-audit.mjs brace-check brace1/center all
node training/assist-audit.mjs brace-check brace1/center long 1
node training/assist-counterfactual.mjs
node training/assist-counterfactual.mjs 32389902 field all 8
N=128 ALIGNED=1 SEED=6772340 DURATION=8 node training/assist-compare.mjs confirm-aligned '-,joint1/center,brace1/center'
TRACE=1 node training/assist-audit.mjs confirm-aligned brace1/center 32389902 8
PUBLIC=1 node training/assist-replay.mjs 85318111
PUBLIC=1 node training/assist-replay.mjs 38235177
PUBLIC=1 node training/assist-replay.mjs 32389902 brace1/center
```

For a camera that needs the bind pose, call `env.world` before `env.setup`. Both methods refer to the same simulation.

```js
import {readFile} from 'node:fs/promises'
import {lab} from './training/assist-lab.mjs'
const env = await lab()
const ids = [8, 4]
const binding = (await env.world(ids, 'wide')).binding()
const {weights} = JSON.parse(await readFile('../evidence/assists/brace1/center.json', 'utf8'))
const h = await env.setup({ids, stage:'wide', seed:74042973, base:'launch', weights})
// Advance with h.tick() and read h.frame() at 50 Hz. Dispose with await env.close().
```

## Further training and validation runs

The lower-body pressure, additional arm response and elevation runs were compared on the same 244 starts. The arm-only variant produced 25 lifts and the direct leg-reaction variant failed to improve the original 48 unrestricted starts. Neither variant is enabled by the lab toggles. The elevation checkpoint is an optional set of platform weights. Use it with the corresponding 264-coefficient or 408-coefficient pressure policy.

```sh
SEED=719954 REACTION=.19 BARE=1 CAST=0,1,2,3,4,5,6,7,8,9,10 STAGES=field SCALE=.38 N=128 SEARCH=7.2 POP=15 REPS=2 DEPTH=30 GENS=76 node training/assist-pressure.mjs reaction1 ../evidence/assists/pressure1/center.json
N=48 SEED=405976 DURATION=8 node training/assist-compare.mjs transfer-check 'reaction1/center,joint1/center'
SEED=148405 ARMS=1 SCALE=.56 N=452 POP=17 REPS=3 DEPTH=48 GENS=70 node training/assist-pressure.mjs arms1 ../evidence/assists/joint1/center.json
SEED=651373 RISE=.065 N=560 SCALE=.5 POP=19 REPS=3 DEPTH=35 GENS=92 node training/assist-pressure.mjs rise1 ../evidence/assists/joint1/center.json
N=244 SEED=517623 STAGES=line,line,wide CAST=8,4 DURATION=4.4 BASE=rise1/center node training/assist-compare.mjs rise-check 'joint1/center'
N=192 SEED=535680 DURATION=9.5 node training/assist-compare.mjs blind-brace 'brace1/center'
N=320 SEED=948828 STAGES=line,line,wide CAST=8,4 DURATION=4.5 node training/assist-compare.mjs confirm-pair '-,joint1/center,brace1/center'
N=320 SEED=948828 STAGES=line,line,wide CAST=8,4 DURATION=4.5 BASE=rise1/center node training/assist-compare.mjs confirm-rise 'joint1/center,brace1/center'
```

For each directory, `assist-audit.mjs DIRECTORY MODEL all` reruns every lifted start and writes JSON lines to stdout. The report reads archived audit files so it can compare controllers on identical floor starts without repeating the physics. It rejects missing audits and mismatched initial poses. Among these experiments, only pressure and bracing are public viewer variants.

## Post-evaluation searches on two difficult starts

These follow-up runs optimize particular observed trajectories. Exclude them from every estimate of performance on unseen starts. No extra network from this section is in either public toggle. The optimizer adds a shared native `LoadPolicy` layer for one's own change in elevation or a nearby body’s elevation. No layer receives the seed, an actor identity or elapsed time. Every selected example below was then rolled from its original reset without restoring simulation state.

- At seed 89344232 the initial uncontrolled opportunity on the giant gave a 14.17 cm lift. An [additional response to neighbours](giant2-direct/audit.json) increased the supported rise to 28.00 cm. A [further response on the walker](giant3-direct/audit.json) reached 30.37 cm, but the walker tipped forward. The interval with over 10% body weight on the giant and less than 8% world support lasted at most 100 ms continuously. The closest supported player gap remained 81.59 cm.
- At seed 38235177 the original viewer pressure held only briefly on the builder. A [second learned layer](builder2-best/audit.json) redirected weight onto the office worker and the teenager through their joint dynamics. The walker spent 0.90 s elevated with less than 8% world support and reached a 20.76 cm supported rise. Another [long-duration candidate](builder2-long/audit.json) moved between three supports in sequence. The builder’s upper arm took load first, followed by the teenager’s shin and the office worker’s upper arm.

The `supportReach` audit field measures the shortest shoulder-to-player distance minus arm span during upright, elevated load-bearing. Arm span is the sum of shoulder-to-elbow and elbow-to-wrist lengths plus the farthest point of the hand capsule. This grants a hypothetical straight arm unconstrained by joint angles and obstacles. A positive bound means straightening that arm on its own would still leave a gap at that observed shoulder position. The `pushOffReach` field extends the calculation to equally high or rising poses for up to 0.20 s after support.

```sh
SEED=550183 GATE=.026 DEPTH=37 POP=20 GENS=120 node training/assist-probe.mjs giant1 brace1/center
SEED=184903 SOCIAL=1 GATE=.026 DEPTH=37 POP=16 GENS=72 node training/assist-probe.mjs giant2 brace1/center
SEED=481026 START=89344232 GATE=.032 DEPTH=45 STOP=6.2 POP=20 GENS=105 REACH=1 node training/assist-probe.mjs giant3 brace1/center giant2/high
SEED=118837 START=38235177 GATE=.03 DEPTH=47 STOP=8.2 POP=16 GENS=80 node training/assist-probe.mjs builder1 joint1/center
SEED=838141 START=38235177 GATE=.033 DEPTH=54 STOP=8.2 POP=20 GENS=115 SOCIAL=1 CARRY=1 node training/assist-probe.mjs builder2 joint1/center builder1/best
SEED=126906 START=38235177 GATE=.100 DEPTH=61 STOP=8.6 POP=16 GENS=100 SOCIAL=1 CARRY=1 node training/assist-probe.mjs builder3 joint1/center builder2/near
SEEDS=38235177 DURATION=10 BASE=builder2/best node training/assist-compare.mjs builder2-best 'joint1/center'
node training/assist-audit.mjs builder2-best joint1/center high
```

## Sustained support in the complete horde

The final search started with the lower body response from `builder3/long` and varied only its last learned layer. It rewarded continuous loading measured at every 5 ms solver step, with the same world-support limit as the independent audit. This was optimized on **seed 38235177**. The runs below use unaltered eleven-body placement and are demonstrations on the training start. They are excluded from the unrestricted results.

| Platform weights | Continuous support | Elevated time with low world support | Peak rise | Closest supported gap |
| --- | ---: | ---: | ---: | ---: |
| [Film candidate](duration/film.json) | 1.315 s | 2.695 s | 23.14 cm | 27.94 cm |
| [Longest candidate](duration/long.json) | 1.475 s | 2.265 s | 24.42 cm | 29.22 cm |

The [film audit](duration-film/audit.json) records the stalker’s left foot carrying load on the office worker’s right upper arm and the shin bearing on the chest. The office worker supports the stalker for 263 consecutive samples from 7.595 through 8.905 s. The [longest audit](duration-long/audit.json) records 295 consecutive samples through 9.065 s. Neither made hand contact. Even a fully straightened arm would have remained at least 21.95 cm short in the film candidate’s observed supported poses. The [worker-path test](duration/film-replay.json) repeated identically for two 12 s rollouts with the normal sensor schedule.

Use the selected platform weights together with `web/public/pressure.json`. Keep the pressure weights fixed. The camera can follow actor 8 from about 6.8 through 10.5 s.

```sh
SEED=664815 START=38235177 GATE=.100 DEPTH=78 STOP=8.6 POP=12 GENS=58 TAIL=1 STRICT=1 node training/assist-probe.mjs duration joint1/center builder3/long
PUBLIC=1 node training/assist-replay.mjs 38235177 joint1/center 12 duration/film
SEEDS=38235177 DURATION=12 BASE=duration/film node training/assist-compare.mjs duration-film joint1/center
TRACE=1 node training/assist-audit.mjs duration-film joint1/center 38235177 8
```

The frozen film checkpoint is generation 28. The last checkpoint gives the longest consecutive load. Use the archived film weights to reproduce that intermediate trajectory.

## CPU timing

The [local timing sample](overhead.json) uses five interleaved eight-second starts on an Apple M5 Pro, with the browser worker’s normal sensor schedule in Node and no rendering. The timer surrounds the additional feedback for all eleven bodies. Pressure used a median 0.065 ms per decision or 3.25 ms per simulated second. Bracing used 0.133 ms per decision or 6.64 ms per simulated second. These direct costs exclude the phase-one motor networks, the base platform policy and the solver. Contact patterns differ between controllers, so subtracting whole-run elapsed times is a poor way to estimate these small costs. Reproduce with `node training/assist-overhead.mjs`.
