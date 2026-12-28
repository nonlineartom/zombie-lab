# Zombie Lab · Phase 2 handover

**28 December 2026 · Local Git baseline `a690a8ef6583` on `main`**

The lab now has a playable pursuit with all eleven characters, crowds of up to 6,000, contact and defence experiments, and a separate high-platform lab with up to 47 fully powered bodies. **The largest open problem is repeatable climbing on moving supports.** The teenager has made two loaded steps and caught himself on another zombie. The 2.90 m deck remains out of reach in the new matched crowd trials.

[Recipe book](docs/PHASE_2_RECIPE_BOOK.md) · [Live experiments and measurements](docs/PHASE_2_EXPERIMENTS.md) · [Fresh checkout results](evidence/handover/README.md) · [One-minute film](evidence/mobile/Zombie-Lab-Aftershock-Phone.mp4) · [Full-resolution film](evidence/mobile/Zombie-Lab-Aftershock.mp4) · [Previous handover](HANDOVER_3.md)

## Take over in five minutes

1. The working project is `/Users/tom/CLAUDE/zombies`. Run `git status -sb` here first. There was no earlier Git repository. The first commit captures the working simulation, models, experiments and film. It has no remote. The follow-up documentation commit adds the guide and verification command.
2. Check [the running lab](http://localhost:4173/horde.html?fight&defend&attention&footing&variety&student&seed=972&view=close) before starting a server. The preview on port 4173 serves `web/dist`. Keep the user's browser open. A preview survives a source edit with the old code until the next build and reload.
3. For a clean checkout, run the commands below at the repository root. The browser app needs Node and npm. The optional native trainer also needs Python and a compiler. See [setup and recovery](docs/PHASE_2_RECIPE_BOOK.md#1-start-and-recover-the-lab).
4. Watch the three scenes below. Repeat each with **R** before **N** changes the start. Share short phone clips when behaviour changes. Keep progress messages brief.

```sh
git status -sb
npm --prefix web ci
npm --prefix web run build
npm --prefix web run verify:handover
npm --prefix web run preview
```

| Open | Watch | Change one thing |
| --- | --- | --- |
| [Wild draw, 6,000](http://localhost:4173/horde.html?crowd=6000&near=23&seed=81&swarm&waves&strain=draw&fight&defend&travel&attention&footing&specialists&view=track&pulse) | Separate packs, runners between waves, local pressure when the player cuts across a group | Pick **#42 · Bursts**, then **#66 · Push** with the same seed. Watch the new approach the pilot chooses. |
| [Regain footing, 23](http://localhost:4173/horde.html?platform&siege&rigs=23&mixed&dense&brace&seed=20197917&strain=tangle&view=track&pan=-1.61&look=-.65,.25&tilt=.13&zoom=.49&clutch&replant&loads&supports&loop) | Around 8.5 s the teenager's left shoe bears weight on a shin. The other foot and then a hand find support. | **J** reveals the rest of the crowd. Compare Hand catch, then Normal. **M** opens the pack results. |
| [Steer through, 23](http://localhost:4173/horde.html?platform&siege&surge&field&drive&pace&style=steer&rigs=23&seed=31274193&strain=cell42&view=close&who=5&pan=-.39&tilt=.55&zoom=1.15&loads&loop) | The teenager stays upright and passes five bodies in this selected run. | **G**, then **R** for a matched walk. With sprint off, hold **Shift** for a burst. |

## What counts as progress

- **Use the hoodie teenager** (`hoodie_teen`, zero-based full-roster slot 5) for new climbing and sprint work. `hoodie_premium` is the adult. Slot 8 is the stalker in the eleven-body roster. Read the rig ID again when constructing a smaller roster.
- **Keep the physical trials live.** Seed the initial state, then let the controller request motor actions and the contact solver move the bodies. Record actual impulses, support durations and posture. Avoid keyframes, hidden lift, magnetic grips, moving the target, dropping bodies into place mid-run or selecting a move from the clock. A motor request, an overlapping mesh and a load-bearing contact are three different observations.
- **Keep representation clear.** The district uses cheaper motion and contact approximations outside the physical pool. Its falls and crossings demonstrate crowd behaviour. Test hand strength, stepping and climbing in the articulated scenes. The old `.zlr` recordings and the film are useful references. The live trials below run from reset.
- **Reward novelty with physical checks.** Count new support routes, changing which foot takes weight, regrips, recovery and forward progress. Reject penetrations at reset, solver warnings, unstable launches, external forces and results that vanish when replayed from standing. A chain of five can lie almost flat.
- **Tell Tom what repeated.** Label a selected seed, a training example and a held-out result separately. Include the denominator, duration and baseline. Save the raw rows and a short, unobstructed clip. Use the same camera and initial positions for comparisons.

## Results worth keeping

### Climbing, in order of difficulty

| Experiment | Best observation | What still failed |
| --- | --- | --- |
| [Resting pile](evidence/reach/README.md) | The teenager loaded three bodies in selected 48, 51 and 55 cm ascents. The other rigs are gravity-settled, mobile and unpowered. | With small start perturbations, 6, 0 and 1 of 96 held the top for at least 0.4 s. Removing the pile stopped the selected ascents. |
| [Uneven banks](evidence/palms/BANKS.md) | On 768 fresh starts the compact selector increased clean, hand-supported finishes from 39 to 79. The selected backstep rose 8.4 cm while yielding 7.5 cm horizontally. | Total finishes changed from 291 to 289. Only nine of those 289 included a loaded rise. Measure the gain while a palm is actually loaded. |
| [Ankle reach, 2.05 m](evidence/reach/README.md#a-205-m-reach) | At 4.980 s a foot on the nurse carried 67% of body weight. Support and hand contact with the player overlapped for 65 ms. This is the reach shown in the film. | He remained below the lip. Removing either resting body prevented the hit. All 96 fresh starts missed. |
| [Eleven active rigs](evidence/reach/ACTIVE.md) | Seed 2231284 gave 0.75 s combined support on two different bodies. Further training extended continuous support from 1.23 to 2.35 s. | He fell before 12 s. None of 160 new starts cleared the 8.5 cm supported-rise test. |
| [Historical 2.90 m test](evidence/platform/verify-lift5.txt) | The stalker's right hand touched at 9.44 s in seed 22133. His thigh took weight on the teenager. Nine 200 Hz samples had both contact and support. | No hits in [165 solo trials](evidence/platform/hold5-solo.jsonl) or [90 new group starts](evidence/platform/hold5-general.jsonl). Keep as a reference only. |
| [Powered packs at 2.90 m](evidence/siege/pack-comparison.md) | 28 crowd settings × 12 layouts × six motor and roster combinations. Brace with foot feedback produced 162 four-or-more chains and three qualifying rises in 336 runs on the standard roster. Best rise was 16.3 cm. | **Zero player hits and zero deck arrivals in 2,016 runs.** Only 24 distinct starting configurations across the two rosters. The panel excludes the trained teenager and sprint. |

**Which pack to study first.** On the standard 23, Stampede produced a chain of at least four in 10 of 12 Brace runs. With foot feedback, #59 · Roam led that measure in 11 of 12. In the five-crawler roster, Wild draw led Brace with 9 of 12. Tangle and Stampede tied at 7 of 12 when foot feedback was enabled. These rankings measure simultaneous support. For the next climb, score retained height as well.

**The strongest new sequence** uses Tangle, mixed 23, seed 20197917. The teenager loads the farmer's right shin, changes support to the mutant and catches himself on the mutant's chest. [Hand catch](evidence/siege/palm-audit.jsonl) held a hand contact continuously for 0.55 s. [Regain footing](evidence/siege/replant-check.jsonl) reached 33.27 cm above his own standing hip height at 8.485 s. It retained a 0.49 s hand interval and regained foot support. The player was still out of reach. The [Group lift trace](evidence/siege/group-trace.jsonl) is a separate run.

**Transfer is the bottleneck.** On [18 new mixed layouts across ten settings](evidence/siege/hand-holdout.jsonl), eight of 180 runs showed a loaded sole for the teenager and none produced a positive loaded hip rise. A separate comparison deliberately selected eleven-body layouts with a crawler just ahead. Across 12 such starts and 28 settings, [standard](evidence/siege/trail-standard.jsonl) gave 28 loaded-foot trials and [Regain footing](evidence/siege/trail-replant.jsonl) gave 30. Both peaked at 5.7 cm. These results argue for broader practice approaching a support before adding more layers to the one good start.

### Running into a pack

[Paired sprint report](evidence/surge/comparison.md) · [Starting inside a pack](evidence/surge/platform-28.md)

The four run-up profiles used the same 24 layouts and six crowd settings for nine seconds, with 23 powered bodies. The measurements below are per run. A fall counts even when he recovers.

| Profile | Peak forward m/s | Metres advanced | Passed | Moved sideways | Fell |
| --- | ---: | ---: | ---: | ---: | ---: |
| Walk | 1.08 | 3.27 | 0.33 | 0.19 | 23.6% |
| Sprint | 2.13 | 5.29 | 1.90 | 1.01 | 93.1% |
| Tuck through | 1.83 | 5.86 | 2.54 | 0.97 | 90.3% |
| Flow | 2.11 | 6.10 | 2.72 | 1.10 | 91.0% |
| Steer | 2.09 | 5.98 | 2.44 | 0.85 | 78.5% |

Use Flow to show the greatest average displacement and Steer to study balance. The same-start sprint and walk must share a reset fingerprint. The pass count requires contact and at least 18 cm clearance at the finish. A sideways event requires an upright recipient at first contact and 22 cm of lateral movement within 0.85 s. The recipient's own movement contributes. The report also gives actual impulse and the motion of the same six initial neighbours.

Starting inside the mixed pack changes the task. With Transfer active, 336 pairs ran for 15 seconds. Flow increased sideways events from 0.64 to 1.20 per run, reduced four-body chains from 102 to 83 and reduced runs staying upright from 59 to 27. Neither arm hit the player. A burst can break the support the next climber would have used.

### Pursuit, contact and animation

The player chooses a route and escape direction. WASD temporarily takes control. In a fight, **Q** opens a 220 ms parry and **E** a 240 ms shove. The [close interaction model](evidence/interaction/README.md) adjusts speed and joints. Damage needs closing motion and an impulse through a hand or the front of the lower head. A hand resting on the player cannot drain health by itself. The [defence comparison](evidence/defense/README.md) measured a drop from 507 to 73 total damage over 32 paired yard trials, and from 201 to 74 in 16 full chases. Zero health leaves the lab running.

[Individual traits](evidence/individual/README.md) vary strength and pace within a rig. [Footing](evidence/footing/README.md) covers approaching a low, moving body. A contact event, a sustained latch and a scored impact have separate conditions. Check the impact record before changing damage to match the image.

The [gaze work](evidence/gaze/README.md) separates head motion from the direction of the eyes. The drawn elbow is limited to 0–140° and the wrist to 70°. These are display constraints. The joint solver supplies forces. The [office-worker ankle check](evidence/gaze/ankles.log) measured 27.7° and 36.2° of shoe motion relative to the shins over four seconds of seed 31. The toe and shoe move together. For a suspected frozen joint, compare the simulated angle, the rendered bone and the weighted vertices in that order.

### Swarm, pressure and cost

- [Route and flock trials](evidence/swarm/README.md) measured coordinated flanking rising from 2.97% to 21.26% of moving samples on three matched paths. Encounters within 2.25 m did not consistently increase. Keep pursuit success and visual variety as separate scores.
- [Waves](evidence/swarm/waves.md) change starting groups and how neighbours activate. The shared [18 → 8 → 5 network](web/src/swarmNet.ts) has 189 weights. It receives local observations and action history. [Wild draw](evidence/swarm/wildcards.md) picks among 19 evolved variants by neighbourhood. Fever blends four experts. On 12 fresh paired layouts #42 restarted more often and #66 pushed forward more often every time.
- [Contact and traction](evidence/traction/README.md) separate intended travel, contact correction and the visible stance foot. Fallen walkers can support crossing walkers. Support memory persists while transferring from one body to the next. Verify the core volumes and actual shoe clearance in a close camera. In [three older/newer comparisons](evidence/crush/shipping-fit.jsonl), sampled core overlaps deeper than 4 cm fell from 31,873 to 67. One pair can contribute many samples. Occasional limb clipping, skating under high pressure and floating soles remain visible.
- [Compact nets](evidence/student/README.md) take stable walking at distance. Ordinary rigs and the crawler switch outward at 3 m and back inside 2.2 m. The [other compact specialists](evidence/student/specialists.md) have one extra metre of margin. A new contact keeps the full network for another 20 decisions. The stalker retains its full policy. The distance test uses the actual player even when a waypoint feeds locomotion.
- At 6,000 with `near=23` there are **23 articulated slots and 5,977 reduced agents**. Reduced agents use shared gait samples, their own steering, body volumes and local fall and support logic. `handoff` can exchange a compatible off-camera body. Camera and visibility guards can suppress exchanges. The 47-body test is a separate fully articulated platform scene.

| Recorded configuration | What was measured |
| --- | --- |
| [1,000, 1080p](evidence/crush/district-1080.jsonl) | About 3.2 ms per 20 ms worker tick with 11 physical bodies and 5.6 ms with 23. In the latter trial the articulated solver took about 4.0 ms and networks 0.39 ms. |
| [1,000, 78-second wide view](evidence/crush/buffered-repeat.jsonl) | Mean 6.29 ms per tick. No tick missed the 20 ms budget. |
| [6,000, 78-second tracking views](evidence/traction/README.md#live-timings) | On the M5 Pro, 23 articulated slots, Wild draw averaged 8.76 ms and Fever 9.16 ms at real time and 60 displayed fps. |

For an unmeasured mid-range computer, begin with 500–1,000 and 11 physical slots. Measure dense contact, frame time tails, repeated poses and simulated time per wall second. The hardware limit is still unknown. Offline captures run on a fixed simulation clock.

## Where to change things

All TypeScript paths in this table are under [web/src](web/src). The browser loads generated assets from `web/public/lab` and runtime weights alongside that directory. Change model sources and use the appropriate exporter. A hand edit in `web/dist` disappears at the next build.

| Responsibility | Start here | Important boundary |
| --- | --- | --- |
| Scene selection and controls | `horde.ts`, `climbRuns.ts`, `roster.ts`, `packCard.ts` | The same key has different meanings in solo, crowd and platform modes. Query flags are often tested by presence. Omit a disabled flag. |
| Clock, physics and player | `horde.worker.ts`, `hordeWorld.ts`, `pack.ts`, `sim.ts`, `autopilot.ts` | The worker owns simulation. Four 5 ms physics substeps per 20 ms decision. Rendering samples snapshots. |
| Walking and contact | `traits.ts`, `student.ts`, `fastPolicy.ts`, `interaction.ts`, `defense.ts`, `footing.ts` | Keep the C trainer, Python reference and TypeScript walking implementation aligned. A teacher change can disable its student. |
| Crowd direction | `swarmRoutes.ts`, `swarmHearing.ts`, `swarmFlock.ts`, `swarmWaves.ts`, `wildCrowd.ts`, `packIntent.ts` | The platform reuses intent as bearing and speed inputs. The district's reduced movement solver stays outside the physical pile. |
| Crowding and falls | `crowdFlow.ts`, `crowdContacts.ts`, `crowdRelief.ts`, `stepOver.ts`, `nearFalls.ts`, `shoveChain.ts` | Keep low bodies planted. Measure pre-correction approach speeds for shove events. |
| Representation and drawing | `physicalBudget.ts`, `promotion.ts`, `massRenderer.ts`, `groundStride.ts`, `stepIK.ts`, `skin.ts`, `gaze.ts` | Check visibility before a swap. Separate physical displacement from a planted shoe or a gaze adjustment. |
| Climbing | `bodyRamp.ts`, `incline.ts`, `activeClimb.ts`, `platform.ts`, `bodyStack.ts`, `handSupport.ts`, `loadPolicy.ts` | Identify the actor carrying a load, the body part and the direction of force. Distinguish a foot-supported hip rise, a hand touch and a deck landing. |
| Sprint | `teenSurge.ts`, `trafficReflex.ts`, `surgeMeter.ts` | Effort changes the motor requests. `surgeMeter` observes real contacts. Preserve the same runner slot and neighbours in controls. |
| Presentation | `hordeView.ts`, `cinema.ts`, `measure.ts`, `flowClock.ts` | The cinema lens and collection hooks are development paths. Benchmark real time with the measurement harness. |

### Checkpoints and model ownership

[Asset sync](web/scripts/sync-assets.mjs) reads `model/bodies/*.json` for the fitted GLB path relative to `train/`. It rebuilds `web/public/lab`, omits `HIDDEN` bundles and sets the default from `bundles/current/policy.json`. The baseline contains 12 visible policies, six hidden entries and eleven fitted render rigs. The original mannequin is outside the eleven. [Character settings](model/characters.json) are a good first stop for a change in stance, lean or personality.

| Active bundle in `bundles/` | Checkpoint under `train/runs/keep/` | Training steps |
| --- | --- | ---: |
| `family_preview` | `final2_40M.pt` | 40,212,480 |
| `one_arm_preview` | `one_arm_0650.pt` | 70,189,056 |
| `mutant_arm_preview` | `mutant_arm_0610.pt` | 10,027,008 |
| `lanky_stalker_preview` | `lanky_stalker_0650.pt` | 60,162,048 |
| `legless_preview` | `legless_0430.pt` | 75,694,080 |
| `bloated_giant_preview` | `giant_g7.pt` | 30,081,024 |

The family covers office worker, nurse, builder, hoodie teenager, farmer and adult hoodie. `family_0610.pt` belongs to `earlier_set`, and `hands_first_50M.pt` to `hands_first`. All eight bundle checkpoints match their saved training copies. The optional [handover check](web/scripts/check-handover.mjs) compares these, the model XML digests, the fitted rigs, exported policies, results and built public files. It checks the December baseline. Update its expectations deliberately when accepting a replacement.

The smaller Phase 2 controllers modify motor requests, direction or attention. Train them with [web/training](web/training). Full locomotion PPO uses [train/zfast](train/zfast). The [overnight recipe book](docs/PHASE_1_RECIPE_BOOK.md) and [training log](NIGHT_LOG.md) retain the initial development history.

## Verification and next experiments

- Fast reproduction from a clean checkout uses `npm --prefix web run build` and `npm --prefix web run verify:handover`. The latter reads saved experiments. For live runs use `npm test`, `npm run test:horde` and `npm run test:phase2` inside `web`. The [Phase 2 suite](web/tests/phase2.mjs) has 60 checks.
- The saved [worker comparisons](evidence/siege/shipped.jsonl) cover 33 starts and their resets. Each has 751 frames including frame zero. All 66 matched Node on transforms and load records. [The recipe book](docs/PHASE_2_RECIPE_BOOK.md#9-verify-the-release) includes the full list. Native training parity is a separate check.
- Keep the source, saved weights, test inputs, losses as well as wins, final films and shot list together. Intermediate encodes, old phone clips, full training runs, private settings, local caches, installation folders and third-party motion-study footage stay local. See [the exclusions](.gitignore). The two Aftershock exports are available in Git. Some historical report links to other clips require Tom's original disk.

### Recommended next pass

1. **Learn the approach.** Use the teenager. Vary the approach angle, gap, speed and support posture before first contact. Begin with short, stable supports. Increase their mobility gradually. Use the current 20197917 sequence as a regression case. Partition new starts by layout before training so six crowd variants of one layout cannot straddle training and test.
2. **Measure the failure stage.** Keep counts of approaches, a loaded foot, fresh support on another body, a loaded palm, sustained upward movement during load, upright recovery, player contact and deck arrival. Reward new successful paths through those events. Penalise falls, excessive flight and net loss of height. Keep full-run controls with the new motor layer off, the pressure input off and the same start.
3. **Work on sprint recovery independently.** Start with Steer for balance and Flow for pass rate. Report post-contact upright time and actual side impulse. Use both crowded and walk controls before combining sprint and climb. The current results show how often running destroys the base.
4. **Inspect a failure before promoting.** Use the contact cutaway, then the unaltered wide view, then a clean phone clip. Rerun from reset in the shipped browser and compare a fresh panel. Preserve the older weights until the review is complete.
