# Zombie Lab · Phase 2

[Current handover](../HANDOVER_4.md) · [Training, tests and filming](PHASE_2_RECIPE_BOOK.md)

Both Aftershock exports are in Git. The individual development clips linked below live in the original Mac's media library. Use the live links to run the experiments on a fresh checkout.

Run `npm --prefix web run preview` from the project root to serve the current build. Select the experiment name under **Zombie Lab** to switch scenes. The [original yard guide](PHASE_2_HORDE.md) covers the cameras and the rollout history.

**Aftershock** · [One-minute film for phones](../evidence/mobile/Zombie-Lab-Aftershock-Phone.mp4) · [Full resolution](../evidence/mobile/Zombie-Lab-Aftershock.mp4) · [Shot list and export](../evidence/showcase/README.md)

## What to try

| Scene | What to watch |
| --- | --- |
| [Regain footing](http://localhost:4173/horde.html?platform&siege&rigs=23&mixed&dense&brace&seed=20197917&strain=tangle&view=track&pan=-1.61&look=-.65,.25&tilt=.13&zoom=.49&clutch&replant&loads&supports&loop) | The teenager steps on a shin, changes supports, braces with a hand and regains footing. **J** switches the cutaway. Compare **Hand catch** on this start. |
| [Flow sprint from the film](http://localhost:4173/horde.html?platform&siege&surge&field&drive&pace&style=flow&rigs=23&seed=31107686&strain=cell42&view=close&who=5&pan=-.46&tilt=.76&zoom=1.22&loads&loop) · [Steer through](http://localhost:4173/horde.html?platform&siege&surge&field&drive&pace&style=steer&rigs=23&seed=31274193&strain=cell42&view=close&who=5&pan=-.39&tilt=.55&zoom=1.15&loads&loop) | **G** toggles continuous sprint effort. With it off, hold **Shift** for a burst. **R** repeats the start. Switch running policies to compare them on the same layout. |
| [Stampede at the wall](http://localhost:4173/horde.html?platform&siege&brace&dense&rigs=23&seed=4471590&strain=stampede&view=track&pan=.22&tilt=.53&zoom=.95&loop&loads) | **M** compares 28 crowd settings. **V** shows contacts, **N** draws a new start and **L** toggles looping. |
| [Wild draw · 6,000](http://localhost:4173/horde.html?crowd=6000&seed=81&view=track&fight&attention&footing&travel&defend&specialists&swarm&waves&near=23&strain=draw&zoom=1.75&tilt=.68&pulse) | Neighbourhoods inherit different movement from 19 evolved networks. Press **V** for the paths and any linked shoves. **R** repeats this start. **N** samples another. |
| [Fever · 6,000](http://localhost:4173/horde.html?crowd=6000&seed=81&view=track&fight&attention&footing&travel&defend&specialists&swarm&waves&near=23&strain=fever&zoom=1.75&tilt=.68&pulse) | Watch the colours of the packs at contact. The strongest of four learned responses sets the colour. The movement blends all four. Set **Signal** to zero and repeat the start to isolate the influence of neighbours. |
| [Packs · 6,000](http://localhost:4173/horde.html?crowd=6000&near=23&seed=7&swarm&waves&view=wide&zoom=.93&travel&fight&defend&attention&footing&specialists) | The player draws separated groups, individual runners and later arrivals. Choose **Even start** for the older layout. |
| [Swarm · even start · 6,000](http://localhost:4173/horde.html?crowd=6000&near=23&seed=7&swarm&uniform&signals&view=wide&zoom=.88&handoff&forward&travel&fight&defend&attention&footing&specialists) | F shows local reports. P shows actual movement to either side. Try **Direct chase** on the same start. R repeats it and N draws a new start. |
| [Eleven in pursuit](http://localhost:4173/horde.html?fight&defend&attention&footing&variety&student&seed=972&view=close) | The player picks an escape direction. Click a zombie to follow it. Hold WASD to steer, Shift to run, Q to parry, E to shove. |
| [1,000 in the district](http://localhost:4173/horde.html?crowd=1000&near=23&seed=7&view=track&handoff&forward&fight&defend&attention&travel&footing&specialists) | Key 4 shows the yard, 3 shows the player's view. B displays network tiers. Use I to change how many bodies get articulated physics. |
| [Step cam](http://localhost:4173/horde.html?crowd=1000&near=23&seed=7&view=track&forward&travel&fight&defend&attention&footing&specialists&watch=pair) | Wait for a walker to encounter a fall. Toggle **Isolate** to see the surrounding pressure. J toggles the camera. Both modes keep the whole crowd running. |
| [Pile of five](http://localhost:4173/horde.html?ramp=hands) · [Pile of three](http://localhost:4173/horde.html?ramp=three) · [55 cm](http://localhost:4173/horde.html?ramp=push) | Only the teenager has active motors. Try **Original gait** and **Remove pile**. R repeats the approach. N changes the starting position and direction. |
| [2.05 m reach](http://localhost:4173/horde.html?ramp=boost) | The teenager loads two resting bodies and touches the player's ankle collider. Switch to **Remove pile** or **Original gait** with the same start. |
| [Double brace](http://localhost:4173/horde.html?ramp=steady) · [Backstep](http://localhost:4173/horde.html?ramp=catch) | The teenager takes weight on a raised block on two variants of the bank. The second trial includes a backwards step to recover. |
| [High brace](http://localhost:4173/horde.html?ramp=hold) · [Palm push](http://localhost:4173/horde.html?ramp=load) · [Five slopes](http://localhost:4173/horde.html?ramp=five) | Look for a hand taking weight before the feet make the top. **Disable trained arms** preserves the start and the rest of the trained policy. |
| [Eleven moving](http://localhost:4173/horde.html?ramp=live&focus) · [Keep balance](http://localhost:4173/horde.html?ramp=balance&focus) | Watch the teenager transfer weight between the crawler and the mutant. All eleven still have powered joints. Toggle the cutaway to see them all. |
| [6,000 · direct chase](http://localhost:4173/horde.html?crowd=6000&near=23&seed=7&direct&view=wide&handoff&forward&fight&defend&attention&travel&footing&specialists) | Full yard performance trial with 23 articulated walkers. Use I for timing and B for the controller view. |
| [Original 2.90 m experiment](http://localhost:4173/horde.html?platform&lift&seed=22133&view=close&who=8&pan=.41&tilt=-.125&zoom=1.05) | Historical eleven-body trial with a supported reach by the stalker. New climbing training uses the teenager. |

**Phone clips** · [1,000 at 50 fps](../evidence/mobile/Zombie-Lab-1000-Step-Over.mp4) · [Office worker stepping over a body](../evidence/mobile/Office-Worker-Stepover.mp4) · [One fallen body landing on another](../evidence/mobile/Thousand-Pileup.mp4) · [Teenager arm comparison](../evidence/mobile/Teenager-Backstep.mp4) · [Two hand plants](../evidence/mobile/Teenager-Double-Brace.mp4) · [2.05 m reach](../evidence/mobile/Teenager-High-Reach.mp4) · [6,000 fly-in](../evidence/mobile/6000-District.mp4)

[Swarm comparison](../evidence/mobile/6000-Swarm-Comparison.mp4) · [How sightings spread](../evidence/mobile/6000-Swarm-Signals.mp4) · [Transfer between walkers](../evidence/mobile/Teenager-Load-Transfer.mp4) · [Balancing](../evidence/mobile/Teenager-Keep-Balance.mp4) · [Hand contact](../evidence/mobile/Teenager-Regrip.mp4)

## High platform and sprints

The [28 crowd settings](../evidence/siege/pack-comparison.md) ran on 12 layouts for each of six combinations of motor policy and roster. The 2,016 runs used the same 2.90 m wall. Some crowds formed chains of five bodies supporting one another. Nobody reached the player or stood on the deck. The ankle touch in the film comes from the separate 2.05 m trial with resting bodies.

[Two steps and a hand catch](../evidence/mobile/Two-Steps-and-a-Hand-Catch.mp4) · [Regaining footing](../evidence/mobile/Catch-and-Replant.mp4)

In the Tangle trial at seed 20197917, the teenager's hips rose 33.3 cm above standing height with a loaded foot. This is a selected example. To test transfer, we sampled 12 other eleven-body layouts where a crawler started just ahead of him. Across all 28 settings, his foot carried weight on another body in 28 of 336 [standard runs](../evidence/siege/trail-standard.jsonl) and 30 of 336 [Regain footing runs](../evidence/siege/trail-replant.jsonl). In both groups his highest supported rise was 5.7 cm. The larger rise remains sensitive to the starting positions.

In the [run-up trials](../evidence/surge/comparison.md), Flow passed the most bodies on average. Steer kept the teenager upright more often, though he still fell in 78.5% of the runs. In the [336 matched pairs starting inside the pack](../evidence/surge/platform-28.md), sprinting nearly doubled the average number of neighbours knocked sideways, from 0.64 to 1.20. Four-body chains became less common. The two behaviours compete for stable footing.

## Wild crowds and footing

[Play the same start with two trained packs](../evidence/mobile/1000-Bursts-v-Push.mp4) · [Three linked shoves](../evidence/mobile/6000-Pressure-Relay.mp4) · [Wild draw](../evidence/mobile/6000-Wild-Draw.mp4) · [Office worker footwork](../evidence/mobile/500-Office-Footwork.mp4)

The **Crowd behaviour** menu keeps the start seed and camera. Try **#42 · Bursts** and **#66 · Push** first. On 12 fresh paired starts, #42 had the higher stop-to-run rate on every start. #66 scored higher on forward shoves every time and produced more falls. The [training notes](../evidence/swarm/wildcards.md) include the selection panel, independent checks and reproduction commands. The [contact report](../evidence/traction/README.md) covers the foot plants, step-offs and remaining pressure corrections.

At 6,000, the default is **Packs**. The larger 148 m yard is used when waves are enabled at 3,000 or more unless `compact` is specified. At smaller sizes use `swarm&waves`. Adding `strain=fever`, `strain=draw` or `strain=cell75` enables the corresponding trial. Use `swarm&uniform` for the earlier 100 m ring.

## What the original swarm learned

A [shared model](../evidence/swarm/README.md) now controls the 5,977 reduced walkers in the largest scene. The 23 articulated walkers continue to use the close pursuit and contact controllers. At smaller populations, choose **Swarm** to try it. The original chase is available through **Direct chase** or the `direct` query parameter.

On three matched 30-second player paths, coordinated flanking rose from 2.97% to 21.26% of moving samples. Straight approaches fell from 60.82% to 39.72%. The [steering experiment](../evidence/swarm/decisions.md) kept the pace output constant and still measured 21.00% flanking. More varied approaches did not consistently put more walkers within 2.25 m of the player.

## How to interpret the climbing results

Every new climbing policy controls the hoodie teenager, rig 5. Trials run from their initial conditions with the original joint limits, contact solver, motor limits and loss of strength after a fall. The policy can change motor commands from local observations. It has no time-coded actions, limb anchors or upward forces. Training rewards progress, weight-bearing contact, rising with a planted hand, reaching the player and standing on the top. Some searches retain a variety of support and movement patterns alongside the highest scores.

### Uneven inclines

The pressure controller takes the measured load on each palm, the sole loads, body state and local terrain as input. The five groups in the [paired pressure test](../evidence/palms/README.md#load2) each use 128 previously unseen starts. A loaded rise needs a powered plant with at least 2 cm of forward movement and 1 cm of upward movement in the same plant.

| Controller | Upright finishes | Finishes with powered support | Finishes with a loaded rise |
| --- | ---: | ---: | ---: |
| Original gait | 379 | 5 | 0 |
| Trained approach without the new pressure response | 431 | 88 | 1 |
| Approach plus learned pressure response | 432 | 115 | 36 |

The approach improved balance. Pressure changed the way the teenager used his arms. Of the 36 loaded rises, 35 occurred on one profile and its variants. The original gait also finished 34 of those 36 starts.

The high brace is the exception worth examining. It comes from Banks row 19, seed 2647960592. The longest continuous powered contact lasted 270 ms. Summed across the approach, powered contacts delivered 161 N·s upward. The best loaded rise was 4.5 cm. He first stood on the 52.6 cm deck at 8.415 s. He reached the player at 9.285 s in the [extended live trial](../evidence/reach/brace-browser.jsonl), outside the nine-second training test. The original walk, the original arm actions and the pressure-disabled policy all missed the upright finish.

A [second training series](../evidence/palms/BANKS.md) tested the teenager on 768 new starts split between the original bank and altered geometry. The smaller learned selector chose an arm and trunk response from the local surface and body state. Clean finishes with powered hand support rose from 39 with Load2 to 79. Total finishes were 291 and 289 respectively. Only 9 of the latter included a loaded rise. On a further 512 starts the compact selector produced 42 clean supported finishes versus 31 with Load2, at the expense of 24 fewer finishes overall.

The double brace and backstep were selected after evaluation. The double brace included two individual plants with simultaneous forward progress and gain in height. Across every powered interval combined, the pelvis descended. In the backstep he rose 8.4 cm while yielding 7.5 cm backwards, regained his footing and reached the player at 8.935 s. Four comparisons all missed the upright finish through 12 s, including one that only disabled the pressure feedback. The [worker replay](../evidence/reach/steady-browser.jsonl) reproduces both launches and both arm controls.

The [wrist check](../evidence/gaze/stone.md) compares the drawn palms against the uneven surface. These visual adjustments have no effect on the measured forces.

### Moving supports

The [eleven-body test](../evidence/reach/ACTIVE.md) leaves every motor active. At seed 2231284 the teenager bore weight on two other walkers through different feet for a combined 750 ms. Further training extended the longest uninterrupted support from 1.23 to 2.35 s. He fell before twelve seconds and missed the 2.90 m platform. These are selected runs. None of 160 fresh starts reproduced a supported gain over 8.5 cm.

The [body-pile fixtures](../evidence/reach/README.md) start with movable, gravity-settled rigs. Their motor gains and limits are zero. They can shift or roll. Three distinct bodies took foot load in each selected trial. The teenager stumbled and recovered on all three. Removing the bodies stopped all three ascents.

The start matters. With 96 small perturbations per fixture, the teenager held the top for at least 0.4 s in 6, 0 and 1 cases for the 48, 51 and 55 cm trials respectively. A [second paired test](../evidence/reach/spread48.json) changes the approach by up to 10 cm along X, 12 cm along Y and 0.045 radians. Two of 48 new starts succeeded at 48 cm, compared with zero for the original gait. Neither policy completed the [51 cm](../evidence/reach/spread51.json) or [55 cm](../evidence/reach/spread55.json) trials. These are selected examples of what the physical system can do. They are still sensitive to approach.

Only the 48 cm example needs all four tested conditions. The 51 cm example can also succeed with the original arm actions. The 55 cm example can succeed with no palm readings. On a separate 96-start set, two further training runs on the 48 cm pile failed to improve generalisation.

The [2.05 m reach](../evidence/reach/README.md#a-205-m-reach) uses a different test. The teenager remains standing below the ledge. His right foot carries 67% of his weight on the nurse at the first left-hand contact at 4.980 s. He also loaded the office worker on approach. Total simultaneous support and contact was 65 ms. Removing either body prevents this hit. All 96 new starts missed.

The earlier high platform recorded a right-hand hit at 9.44 s, 3.05 m above ground. The upper actor's thigh took weight on the teenager's head after a foot pressed on a different zombie's shin. The [audit](../evidence/platform/verify-lift5.txt) found nine solver samples with simultaneous load and player contact. [Solo controls](../evidence/platform/hold5-solo.jsonl) produced no hits in 165 runs. The result did not repeat on [90 new group starts](../evidence/platform/hold5-general.jsonl).

## Contact, attention and the eleven-body yard

* An [81-coefficient controller](../evidence/interaction/README.md) trained over 6,336 encounters modulates speed and joint requests. Closing speed and a measured impulse through a hand or the front of the lower head gate damage. Grip requires contact. Repeated resting contact cannot drain health by itself.
* The [defence policy](../evidence/defense/README.md) chooses whether to parry or shove. Q gives a 220 ms parry window and E a 240 ms shove. Manual presses take precedence. In 32 paired yard trials, total damage fell from 507 to 73. In 16 full-chase trials, it fell from 201 to 74. Reaching zero health leaves the experiment running.
* [Speed and strength variation](../evidence/individual/README.md) broadens the spread of speeds within a rig. [Footing](../evidence/footing/README.md) learns how to cross a low moving body. Success in fully articulated contacts is rarer than the crossings in the reduced crowd.
* [Gaze and head control](../evidence/gaze/README.md) use the player's position. The detailed skin limits drawn elbows to 0–140° and wrist bend to 70°. The [rig check](../evidence/gaze/ankles.log) compares simulated joints to the actual GLB bones and weighted shoe vertices. Over the first four seconds of seed 31 the office worker's left and right shoe axes moved 27.7° and 36.2° relative to the shins. Each shoe and its toes move together.

The [latest 1080p trials](../evidence/traction/README.md#live-timings) kept 6,000 zombies in the yard at 60 fps on the M5 Pro with 23 articulated slots. Wild draw averaged 8.76 ms per worker tick and Fever averaged 9.16 ms. Both ran at real time across 78 s. Trails had no measurable effect on frame rate in the tracking view.

## What a thousand zombies cost

In the phone clip the district has 23 articulated slots and 977 reduced walkers. Each reduced walker steers and resolves contacts locally, then samples shared joint motion and places its feet relative to the measured support surface. Low bodies become supports. The floor contact model holds their horizontal position through loading and the initial part of recovery. It can support one fallen body on another. The [contact model](../evidence/crush/contact-model.md) explains how this differs from a fully articulated pile.

Near the player the lab can promote a compatible walker by exchanging it with a matching body off camera. The wide and tracking cameras pause exchanges to avoid visible jumps. [Compact walking networks](../evidence/student/README.md) and [four further specialists](../evidence/student/specialists.md) reduce inference cost. A controller returns to full capacity at close range or when it loses stability. The stalker's original network is retained because the smaller one proved less stable.

The [1080p Chrome measurements](../evidence/crush/district-1080.jsonl) are local Mac results. At 1,000 actors the worker averaged about 3.2 ms per 20 ms simulation tick with 11 physical bodies and 5.6 ms with 23. With 23 bodies, physics took about 4.0 ms and the neural networks 0.39 ms. Both short runs displayed 60 fps. For a mid-range machine, start with 500–1,000 and 11 physical slots. Test a sustained crush with **I** open. Check simulated seconds per real second as well as displayed fps.

A [78 s wide shot at 1080p](../evidence/crush/buffered-repeat.jsonl) kept the full crowd in view. At 1,000, the worker averaged 6.29 ms including 0.45 ms for the networks, 4.39 ms for the articulated bodies and 0.94 ms for the crowd. All 3,900 simulation ticks finished within 20 ms. Render frames arrived at 60 fps with no repeated simulation frames. The [tracked run](../evidence/crush/sustained-contacts.jsonl) averaged 5.89 ms.

With the original direct chase at 6,000, the two wide runs advanced [77.86](../evidence/crush/buffered.jsonl) and [77.78](../evidence/crush/buffered-repeat.jsonl) simulated seconds in 78.014 s of real time. At 60 fps, 18 and 31 out of 4,681 frames respectively repeated the current simulation pose. Of the two runs, 227 and 384 worker ticks exceeded 20 ms. Larger autopilot crowds buffer two additional frames to absorb bursts of contact work. Manual input clears the time adjustment. The films use a fixed simulation step and separate offline encoding. They cannot establish real-time speed.

In the [three crossing tests](../evidence/crush/stable7.json), [seed 19](../evidence/crush/stable19.json) and [seed 81](../evidence/crush/stable81.json), the crowd produced 88 knockdowns. Once settled, the reduced bodies registered zero horizontal drift. A [separate pose test](../evidence/crush/shipping-fit.jsonl) counted 31,873 sampled core overlaps deeper than 4 cm in the older implementation and 67 with the new contacts. That is a count of overlapping pair samples over three 30-second runs. An overlap can last multiple samples.

Remaining limitations include occasional limb clipping, sliding under strong pressure and brief loss of sole contact. In the [mesh audit](../evidence/crush/grounding.md) sustained slides over 10 cm dropped from 131 to 64. Both feet cleared the support by more than 7.5 cm in 5.05% of observations, up from 4.85%.

## Repeat the checks

Run these commands from `web` with the project dependencies and lab assets in place.

```sh
npx tsc --noEmit
npm test
npm run test:horde
npm run test:phase2
node training/palms-transfer-fixtures.mjs --check
node scripts/export-specialists.mjs --check
node scripts/export-teen.mjs --check
node scripts/export-active.mjs --check
node scripts/export-active.mjs --balance --check
node training/swarm-export.mjs --check
node training/swarm-export.mjs --model=pack-a --check
node training/wild-export.mjs --check
node training/variant-export.mjs --check
node tests/swarm-archive.mjs --summary
npx vite build
node --no-wasm-tier-up tests/live-ramps.mjs live live-bare balance balance-bare
node --no-wasm-tier-up tests/live-ramps.mjs hands walk hands-bare three base51 three-bare push base55 push-bare boost base205 boost-bare hold hold-bare steady steady-bare catch catch-bare
```

The browser comparison runs the actual worker and checks all body positions and quaternions against the trainer, then repeats each reset. To render a clean MP4 on this Mac with Chrome and ffmpeg installed, run the following from `web`.

```sh
node scripts/film-horde.mjs ../evidence/mobile/my-crowd.mp4 'crowd=1000&near=23&seed=7&view=track&handoff&forward&fight&defend&attention&footing&travel&specialists&flyin&sweep&frames=1000&zoom=.494&tilt=.063&pan=-.78&hd&fps50'
```
